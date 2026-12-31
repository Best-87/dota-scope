import type {
  HeroConstant,
  HeroItemPopularity,
  HeroRanking,
  HeroStats,
  ItemConstant,
  MatchDetail,
  MatchQueryParams,
  ParseResponse,
  Player,
  PlayerCount,
  PlayerTotal,
  RecentMatch,
  SearchResult,
  WardMap,
  WinLoss,
} from './types';
import {
  classifyDirectUrl,
  directAccessStats,
  directCacheStats,
  getServedMeta,
  globalCacheKey,
  playerCacheKey,
  readPersisted,
  readUnifiedConstant,
  removePersistedForAccount,
  deleteServedMeta,
  setServedMeta,
  clearServedMeta,
  writePersisted,
  writeUnifiedConstant,
  CONSTANTS_STALE_MS,
  CONSTANTS_TTL_MS,
  type ConstantPart,
  type DirectAccessClass,
  type PersistedEntry,
} from '../utils/directAccess';
import { getCachedMatchFromDb, saveCachedMatchToDb } from '../utils/matchCacheDb';
import {
  markRefreshPostAt,
  readLastRefreshPostAt,
  readSteamIdentity,
  saveSteamIdentity,
  shouldPostOpenDotaRefresh,
} from '../utils/avatarRefresh';

export {
  directAccessStats,
  directCacheStats,
  resetDirectAccessStats,
  getServedMeta,
} from '../utils/directAccess';
export type { DirectAccessClass, ServedMeta } from '../utils/directAccess';

const BASE_URL = 'https://api.opendota.com/api';

// Proxy del POST /players/{id}/refresh en el Worker propio dotascope-api.
// Demostrado 2026-12-30 con datos reales: OpenDota rechaza ese POST desde
// el navegador con 403 "Invalid Origin header" (github.io, raw.githack,
// localhost), pero lo acepta sin Origin (200) y el avatar nuevo aparece
// en segundos (<9 s medido en XTM). Sin este proxy, el botón Refrescar
// nunca actualizaba la foto. No activa la Etapa 1 de datos globales:
// SHARED_GLOBAL_API_BASE sigue vacío.
export const REFRESH_PROXY_BASE = 'https://dotascope-api.rzamoraconde87.workers.dev';

// Fase 2 Etapa 1: datos globales vía Worker API con caché compartida.
// Vacío = desactivado (todo directo a OpenDota, comportamiento Fase 1).
// Se activa poniendo la URL del Worker dotascope-api tras desplegarlo y
// verificar HIT; rollback = volver a vacío. Override de prueba sin build:
// localStorage 'dotascope_shared_api_base'.
export const SHARED_GLOBAL_API_BASE = '';
const SHARED_API_STORAGE_KEY = 'dotascope_shared_api_base';
let sharedGlobalApiOverride: string | null = null;

export function configureSharedGlobalApi(base: string | null): void {
  sharedGlobalApiOverride = base ? base.replace(/\/$/, '') : null;
}

export function getSharedGlobalApiBase(): string {
  if (sharedGlobalApiOverride) return sharedGlobalApiOverride;
  try {
    const stored = globalThis.localStorage?.getItem(SHARED_API_STORAGE_KEY);
    if (stored) return stored.replace(/\/$/, '');
  } catch { /* sin storage */ }
  return SHARED_GLOBAL_API_BASE;
}

/** Contadores para medir la puerta de la Etapa 1: API vs fallback directo. */
export const sharedGlobalStats = { apiAttempts: 0, apiSuccess: 0, fallbacks: 0 };
export function resetSharedGlobalStats(): void {
  sharedGlobalStats.apiAttempts = 0;
  sharedGlobalStats.apiSuccess = 0;
  sharedGlobalStats.fallbacks = 0;
}
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Error tipado para respuestas y fallos de OpenDota API.
 */
export class OpenDotaApiError extends Error {
  public status: number;
  public statusText: string;
  public url: string;
  public data?: unknown;

  constructor(
    message: string,
    status: number,
    statusText: string,
    url: string,
    data?: unknown
  ) {
    super(message);
    this.name = 'OpenDotaApiError';
    this.status = status;
    this.statusText = statusText;
    this.url = url;
    this.data = data;
    Object.setPrototypeOf(this, OpenDotaApiError.prototype);
  }
}

export interface RequestPoolOptions {
  maxConcurrent?: number;
  maxPerWindow?: number;
  windowMs?: number;
  minSpacingMs?: number;
  nowFn?: () => number;
  sleepFn?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));

/**
 * Pool de peticiones con:
 * - Límite real por ventana deslizante (55 req / 60s, margen bajo el límite gratuito de 60/min)
 * - Concurrencia máxima limitada
 * - Espaciado mínimo entre lanzamientos
 * - Cooldown global compartido cuando OpenDota responde HTTP 429
 */
export class RequestPool {
  private readonly maxConcurrent: number;
  private readonly maxPerWindow: number;
  private readonly windowMs: number;
  private readonly minSpacingMs: number;
  private readonly nowFn: () => number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  private active = 0;
  private lastLaunchAt = 0;
  private cooldownUntil = 0;
  private windowTimestamps: number[] = [];
  private queue: Array<{
    fn: () => Promise<unknown>;
    resolve: (v: unknown) => void;
    reject: (err: unknown) => void;
  }> = [];
  private pumping = false;
  private pumpScheduled = false;

  constructor(options: RequestPoolOptions = {}) {
    this.maxConcurrent = options.maxConcurrent ?? 4;
    this.maxPerWindow = options.maxPerWindow ?? 55;
    this.windowMs = options.windowMs ?? 60_000;
    this.minSpacingMs = options.minSpacingMs ?? 250;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.sleepFn = options.sleepFn ?? defaultSleep;
  }

  public setGlobalCooldown(waitMs: number): void {
    const target = this.nowFn() + Math.max(0, waitMs);
    if (target > this.cooldownUntil) {
      this.cooldownUntil = target;
    }
  }

  public getStats(): {
    active: number;
    queued: number;
    windowCount: number;
    cooldownRemainingMs: number;
  } {
    const now = this.nowFn();
    this.pruneWindow(now);
    return {
      active: this.active,
      queued: this.queue.length,
      windowCount: this.windowTimestamps.length,
      cooldownRemainingMs: Math.max(0, this.cooldownUntil - now),
    };
  }

  public clearState(): void {
    this.lastLaunchAt = 0;
    this.cooldownUntil = 0;
    this.windowTimestamps = [];
  }

  private pruneWindow(now: number): void {
    const cutoff = now - this.windowMs;
    while (this.windowTimestamps.length > 0 && this.windowTimestamps[0] <= cutoff) {
      this.windowTimestamps.shift();
    }
  }

  private nextDelayMs(now: number): number {
    this.pruneWindow(now);
    let waitMs = 0;

    if (this.cooldownUntil > now) {
      waitMs = Math.max(waitMs, this.cooldownUntil - now);
    }
    if (this.lastLaunchAt > 0) {
      waitMs = Math.max(waitMs, this.lastLaunchAt + this.minSpacingMs - now);
    }
    if (this.windowTimestamps.length >= this.maxPerWindow && this.windowTimestamps.length > 0) {
      const oldestExpiry = this.windowTimestamps[0] + this.windowMs - now + 10;
      waitMs = Math.max(waitMs, oldestExpiry);
    }

    return waitMs;
  }

  private schedulePump(): void {
    if (this.pumping || this.pumpScheduled) return;
    this.pumpScheduled = true;
    queueMicrotask(() => {
      this.pumpScheduled = false;
      void this.pump();
    });
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;

    try {
      while (this.queue.length > 0 && this.active < this.maxConcurrent) {
        const now = this.nowFn();
        const waitMs = this.nextDelayMs(now);
        if (waitMs > 0) {
          await this.sleepFn(waitMs);
          continue;
        }

        const item = this.queue.shift();
        if (!item) break;

        const launchTime = this.nowFn();
        this.lastLaunchAt = launchTime;
        this.windowTimestamps.push(launchTime);
        this.active++;

        item
          .fn()
          .then(item.resolve, item.reject)
          .finally(() => {
            this.active--;
            this.schedulePump();
          });
      }
    } finally {
      this.pumping = false;
    }

    if (this.queue.length > 0 && this.active < this.maxConcurrent) {
      this.schedulePump();
    }
  }

  public enqueue<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        fn: fn as () => Promise<unknown>,
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      this.schedulePump();
    });
  }
}

let requestQueue = new RequestPool();

interface FetchClientRuntime {
  maxRetries: number;
  timeoutMs: number;
  baseBackoffMs: number;
  nowFn: () => number;
  sleepFn: (ms: number) => Promise<void>;
  jitterFn: () => number;
}

let clientRuntime: FetchClientRuntime = {
  maxRetries: DEFAULT_MAX_RETRIES,
  timeoutMs: DEFAULT_TIMEOUT_MS,
  baseBackoffMs: 1500,
  nowFn: () => Date.now(),
  sleepFn: defaultSleep,
  jitterFn: () => Math.random(),
};

/**
 * Permite configurar el limitador en tests unitarios con reloj/sleep simulados.
 */
export function configureOpenDotaClientForTests(
  poolOptions?: RequestPoolOptions,
  runtimeOverrides?: Partial<FetchClientRuntime>
): RequestPool {
  requestQueue = new RequestPool(poolOptions);
  clientRuntime = {
    maxRetries: runtimeOverrides?.maxRetries ?? DEFAULT_MAX_RETRIES,
    timeoutMs: runtimeOverrides?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    baseBackoffMs: runtimeOverrides?.baseBackoffMs ?? 1500,
    nowFn: runtimeOverrides?.nowFn ?? poolOptions?.nowFn ?? (() => Date.now()),
    sleepFn: runtimeOverrides?.sleepFn ?? poolOptions?.sleepFn ?? defaultSleep,
    jitterFn: runtimeOverrides?.jitterFn ?? (() => Math.random()),
  };
  clearOpenDotaCache();
  return requestQueue;
}

export function getOpenDotaPoolStats() {
  return requestQueue.getStats();
}

/**
 * Parsea la cabecera Retry-After (segundos enteros o HTTP-date) a milisegundos.
 */
export function parseRetryAfterMs(headerValue: string | null, nowMs = Date.now()): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(60_000, Math.max(500, seconds * 1000));
    }
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diff = parsedDate - nowMs;
    return Math.min(60_000, Math.max(500, diff));
  }

  return null;
}

/**
 * Serializes query parameters into a query string.
 */
function buildQueryString(params?: Record<string, unknown>): string {
  if (!params) return '';

  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;

    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null) {
          searchParams.append(key, String(item));
        }
      }
    } else {
      searchParams.append(key, String(value));
    }
  }

  const query = searchParams.toString();
  return query ? `?${query}` : '';
}

interface FetchConfig {
  /** Vigencia (fresh): dentro de este plazo no sale red. */
  ttlMs?: number;
  /** Ventana SWR tras vencer: se sirve obsoleto marcado como tal y se
   *  revalida una sola vez en segundo plano. */
  staleMs?: number;
  /** Refresco manual: salta fresh/SWR y va a red (pero actualiza la caché). */
  skipCache?: boolean;
  /** Dato global idéntico para todos: intentar primero la API compartida. */
  sharedGlobal?: boolean;
  /** Clave de caché lógica (por defecto la URL). Permite unificar listas. */
  cacheKey?: string;
  /** Persistencia local; la clave de jugador incluye siempre el accountId. */
  persistKey?: string | null;
  persistAccountId?: number | null;
  /** Clase del contador; por defecto se clasifica por URL. */
  counterClass?: DirectAccessClass;
  /** Transforma la respuesta antes de cachear (p. ej. fusionar listas). */
  transform?: (raw: unknown, previous: unknown) => unknown;
  /** TTL dinámico según el dato (detalle parseado largo, sin parsear corto). */
  ttlForData?: (data: unknown) => { ttlMs: number; staleMs: number };
  /** No servir SWR: si venció, esperar a la red (poller/parseo). */
  awaitFresh?: boolean;
  /** Un solo intento, sin reintentos (POST /refresh: no quemar llamadas). */
  noRetry?: boolean;
}

interface CacheEntry {
  data: unknown;
  fetchedAt: number;
  expiresAt: number;
  staleUntil: number;
}

// ─── Aviso de revalidación SWR ───────────────────────────────────────────────
// Cuando una revalidación de fondo trae dato NUEVO de la red, quien esté en
// pantalla se entera y puede actualizarse (antes la foto/dato nuevo quedaba
// en caché hasta la próxima navegación). Solo se avisa con dato real de red:
// un fallback obsoleto por 429/5xx/red caída no dispara el aviso.
export type CacheRevalidatedListener = (key: string, data: unknown) => void;
const cacheRevalidatedListeners = new Set<CacheRevalidatedListener>();

export function onCacheRevalidated(listener: CacheRevalidatedListener): () => void {
  cacheRevalidatedListeners.add(listener);
  return () => { cacheRevalidatedListeners.delete(listener); };
}

function notifyCacheRevalidated(key: string, data: unknown): void {
  // Solo dato fresco de red; el fallback obsoleto se marca como tal.
  const meta = getServedMeta(key);
  if (!meta || meta.stale || meta.source !== 'network') return;
  for (const listener of [...cacheRevalidatedListeners]) {
    try { listener(key, data); } catch { /* un oyente roto no rompe la caché */ }
  }
}

/** Clave de caché del perfil de una cuenta (la URL, como en fetchWithRetry). */
export function playerProfileCacheKey(accountId: number): string {
  return `${BASE_URL}/players/${accountId}`;
}

/** Cuenta dueña de una clave de perfil, o null si la clave es de otra cosa. */
export function accountIdFromPlayerProfileKey(key: string): number | null {
  const match = key.match(/\/players\/(\d+)$/);
  if (!match || key !== playerProfileCacheKey(Number(match[1]))) return null;
  return Number(match[1]);
}

// Caché unificada A1: memoria + persistencia local por cuenta, deduplicación
// en vuelo y caché negativa corta tras agotar reintentos por 429.
const responseCache = new Map<string, CacheEntry>();
const inFlightGets = new Map<string, Promise<unknown>>();
const negativeUntil = new Map<string, number>();

// Constantes y agregados por héroe: memoria con TTL (la persistencia de
// constantes vive en la copia unificada de directAccess).
let heroConstantsCache: { data: Record<number, HeroConstant>; expiresAt: number } | null = null;
let itemConstantsCache: { data: Record<string, ItemConstant>; expiresAt: number } | null = null;

export function clearOpenDotaCache(): void {
  // Solo memoria (simula cerrar/reabrir): la persistencia local queda.
  responseCache.clear();
  inFlightGets.clear();
  negativeUntil.clear();
  heroConstantsCache = null;
  itemConstantsCache = null;
  clearServedMeta();
}

export function invalidateMatchCache(matchId: number): void {
  responseCache.delete(matchCacheKey(matchId));
  negativeUntil.delete(matchCacheKey(matchId));
}

// Época de invalidación por cuenta: una petición lanzada antes de invalidar
// puede terminar después, pero su respuesta ya no se guarda (no repuebla la
// caché con datos anteriores al refresco).
const accountCacheEpoch = new Map<number, number>();
function epochOf(accountId: number | null | undefined): number {
  return accountId ? (accountCacheEpoch.get(accountId) ?? 0) : 0;
}

// Recursos que derivan de las partidas del jugador: si el perfil se fuerza
// (refresco manual o partida nueva), estos quedan invalidados y se re-piden
// perezosamente en su próxima lectura, una sola vez y deduplicados.
// rankings/ratings/wardmap cambian despacio: esperan a su TTL/SWR.
const MATCH_DERIVED_RESOURCES = new Set([
  'wl', 'heroes', 'totals', 'counts', 'matches', 'recentMatches',
]);
const SLOW_RESOURCES = new Set(['player', 'rankings', 'ratings', 'wardmap']);

function accountKeyResource(key: string, accountId: number): string | null {
  if (key === `matches-list:${accountId}`) return 'matches_list';
  const base = `${BASE_URL}/players/${accountId}`;
  if (key === base) return 'player';
  // Segmento exacto: /players/123/ nunca coincide con /players/1234...
  if (!key.startsWith(`${base}/`)) return null;
  return key.slice(base.length + 1).split(/[/?]/)[0] || null;
}

/**
 * Invalidación de la caché de UNA cuenta (memoria, negativa, metadatos y
 * persistencia local). Nunca toca otra cuenta: las claves se comparan con
 * el accountId como segmento exacto, así 123 no invalida a 1234.
 * - Sin opciones: completa (perfil, héroes, wl, totals, counts, rankings,
 *   ratings, wardmap, lista y listas filtradas de partidas).
 * - `onlyMatchDerived`: solo los dependientes de partidas; perfil y
 *   recursos lentos se conservan hasta su TTL.
 * No lanza ninguna petición: lo invalidado se re-pide en su próxima lectura.
 */
export function invalidatePlayerCache(
  accountId: number,
  opts?: { onlyMatchDerived?: boolean }
): void {
  if (!Number.isInteger(accountId) || accountId <= 0) return;
  accountCacheEpoch.set(accountId, epochOf(accountId) + 1);
  for (const map of [responseCache, negativeUntil, inFlightGets] as const) {
    for (const key of [...map.keys()]) {
      const resource = accountKeyResource(key, accountId);
      if (!resource) continue;
      if (opts?.onlyMatchDerived && SLOW_RESOURCES.has(resource)) continue;
      map.delete(key);
      deleteServedMeta(key);
    }
  }
  if (opts?.onlyMatchDerived) {
    // La lista unificada y las filtradas también derivan de partidas.
    removePersistedForAccount(accountId, SLOW_RESOURCES);
  } else {
    removePersistedForAccount(accountId);
  }
}

function matchCacheKey(matchId: number): string {
  return `match-detail:${matchId}`;
}

function buildFriendlyHttpMessage(status: number, statusText: string, apiErrorDetail?: string): string {
  if (status === 429) {
    return 'Límite de peticiones de OpenDota alcanzado (429). Reintenta en unos segundos.';
  }
  if (status === 404) {
    return 'No se encontró el recurso solicitado en OpenDota (404).';
  }
  if (status >= 500) {
    return `El servidor de OpenDota respondió con un error temporal (${status}). Reintenta en breve.`;
  }
  return apiErrorDetail
    ? `OpenDota API (${status}): ${apiErrorDetail}`
    : `Error en petición a OpenDota (${status} ${statusText}).`;
}

type AttemptOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; retryable: true; status: number; retryAfterMs: number | null; error: OpenDotaApiError };

/**
 * Ejecuta una única petición HTTP a través del RequestPool (sin mantener
 * slot durante reintentos). Cuenta cada intento real por clase. 429, 5xx y
 * fallos de red/timeout se devuelven como reintentables; el resto lanza.
 */
async function executeSingleAttempt<T>(
  url: string,
  options: RequestInit | undefined,
  counterClass: DirectAccessClass
): Promise<AttemptOutcome<T>> {
  return requestQueue.enqueue(async () => {
    directAccessStats[counterClass]++;
    let response: Response;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), clientRuntime.timeoutMs);
    try {
      response = await fetch(url, {
        ...options,
        signal: options?.signal || controller.signal,
      });
    } catch (networkError) {
      const isAbort = networkError instanceof Error && networkError.name === 'AbortError';
      const friendly = isAbort
        ? 'Tiempo de espera agotado al consultar OpenDota. Inténtalo de nuevo en unos segundos.'
        : 'No se pudo conectar con OpenDota API. Verifica tu conexión a internet o reintenta más tarde.';
      return {
        ok: false as const, retryable: true as const, status: 0, retryAfterMs: null,
        error: new OpenDotaApiError(friendly, 0, isAbort ? 'TimeoutError' : 'NetworkError', url),
      };
    } finally {
      clearTimeout(timeoutId);
    }

    if (response.status === 429 || response.status >= 500) {
      const retryAfterMs = parseRetryAfterMs(
        response.headers.get('Retry-After'),
        clientRuntime.nowFn()
      );
      return {
        ok: false as const, retryable: true as const, status: response.status, retryAfterMs,
        error: new OpenDotaApiError(
          buildFriendlyHttpMessage(response.status, response.statusText),
          response.status, response.statusText, url
        ),
      };
    }

    if (!response.ok) {
      let errorBody: unknown;
      try { errorBody = await response.json(); } catch {
        try { errorBody = await response.text(); } catch { errorBody = null; }
      }
      const apiDetail =
        typeof errorBody === 'object' && errorBody !== null && 'error' in errorBody
          ? String((errorBody as { error: unknown }).error)
          : undefined;
      throw new OpenDotaApiError(
        buildFriendlyHttpMessage(response.status, response.statusText, apiDetail),
        response.status, response.statusText, url, errorBody
      );
    }

    const data = (await response.json()) as T;
    return { ok: true as const, data };
  });
}

function readCacheEntry(key: string, config?: FetchConfig): { entry: CacheEntry; source: 'memory' | 'persisted' } | null {
  const mem = responseCache.get(key);
  if (mem) return { entry: mem, source: 'memory' };
  if (config?.persistKey) {
    const persisted = readPersisted(config.persistKey, config.persistAccountId ?? null);
    if (persisted) {
      const entry: CacheEntry = {
        data: persisted.data,
        fetchedAt: persisted.fetchedAt,
        expiresAt: persisted.expiresAt,
        staleUntil: persisted.staleUntil,
      };
      responseCache.set(key, entry);
      return { entry, source: 'persisted' };
    }
  }
  return null;
}

function storeCacheEntry(key: string, data: unknown, config: FetchConfig | undefined, fetchedAt: number, epochAtStart?: number): CacheEntry {
  const dynamic = config?.ttlForData?.(data);
  const ttlMs = dynamic?.ttlMs ?? config?.ttlMs ?? 0;
  const staleMs = dynamic?.staleMs ?? config?.staleMs ?? 0;
  const entry: CacheEntry = {
    data,
    fetchedAt,
    expiresAt: fetchedAt + ttlMs,
    staleUntil: fetchedAt + ttlMs + staleMs,
  };
  // Si la cuenta se invalidó mientras la petición volaba, no repoblar.
  const superseded = epochAtStart !== undefined
    && epochAtStart !== epochOf(config?.persistAccountId);
  if (!superseded && (ttlMs > 0 || staleMs > 0)) {
    if (responseCache.size >= 300 && !responseCache.has(key)) {
      const oldest = responseCache.keys().next().value;
      if (oldest) responseCache.delete(oldest);
    }
    responseCache.set(key, entry);
    if (config?.persistKey) {
      const persisted: PersistedEntry<unknown> = {
        v: 2,
        accountId: config.persistAccountId ?? null,
        fetchedAt: entry.fetchedAt,
        expiresAt: entry.expiresAt,
        staleUntil: entry.staleUntil,
        data,
      };
      writePersisted(config.persistKey, persisted);
    }
  }
  setServedMeta(key, { fetchedAt, stale: false, source: 'network' });
  return entry;
}

/**
 * Cliente directo A1: caché fresh/SWR con persistencia por cuenta,
 * deduplicación en vuelo, reintentos con backoff+jitter ante 429/5xx/red,
 * cooldown global ante 429, caché negativa corta y respaldo offline.
 * Un dato obsoleto se sirve marcado como obsoleto con su fetchedAt real;
 * nunca se le pone fecha nueva sin una respuesta real de la red.
 */
async function fetchWithRetry<T>(
  url: string,
  options?: RequestInit,
  config?: FetchConfig
): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const key = config?.cacheKey ?? url;
  const counterClass = config?.counterClass ?? classifyDirectUrl(url);
  const epochAtStart = epochOf(config?.persistAccountId);
  const now = clientRuntime.nowFn();

  const cached = isGet ? readCacheEntry(key, config) : null;
  if (isGet && cached && !config?.skipCache) {
    if (now < cached.entry.expiresAt) {
      directCacheStats.freshHits++;
      setServedMeta(key, { fetchedAt: cached.entry.fetchedAt, stale: false, source: cached.source });
      return cached.entry.data as T;
    }
    if (!config?.awaitFresh && now < cached.entry.staleUntil) {
      // SWR seguro: obsoleto al instante (marcado obsoleto) + una sola
      // revalidación de fondo compartida por todos los consumidores.
      directCacheStats.staleServed++;
      setServedMeta(key, { fetchedAt: cached.entry.fetchedAt, stale: true, source: 'stale-swr' });
      if (!inFlightGets.has(key)) {
        directCacheStats.revalidations++;
        const revalidate = runNetwork<T>(url, options, config, key, counterClass, cached.entry, epochAtStart);
        inFlightGets.set(key, revalidate as Promise<unknown>);
        const cleanup = () => { if (inFlightGets.get(key) === revalidate) inFlightGets.delete(key); };
        revalidate.then(
          (data) => { cleanup(); notifyCacheRevalidated(key, data); },
          () => { directCacheStats.revalidationFailures++; cleanup(); }
        );
      } else {
        directCacheStats.deduped++;
      }
      return cached.entry.data as T;
    }
  }

  const canDedupe = isGet && !options?.signal;
  if (canDedupe) {
    const existing = inFlightGets.get(key);
    if (existing) {
      directCacheStats.deduped++;
      return existing as Promise<T>;
    }
  }

  // Caché negativa: tras agotar reintentos por 429 no se golpea la API de
  // nuevo durante la ventana; se sirve la copia guardada si existe.
  if (isGet && !config?.skipCache) {
    const until = negativeUntil.get(key) ?? 0;
    if (until > now) {
      directCacheStats.negativeHits++;
      if (cached) {
        directCacheStats.offlineFallbacks++;
        setServedMeta(key, { fetchedAt: cached.entry.fetchedAt, stale: true, source: 'offline-fallback' });
        return cached.entry.data as T;
      }
      throw new OpenDotaApiError(
        'Límite de peticiones de OpenDota alcanzado (429). Espera unos segundos antes de reintentar.',
        429, 'Too Many Requests', url
      );
    }
  }

  const run = runNetwork<T>(url, options, config, key, counterClass, cached?.entry ?? null, epochAtStart);
  if (canDedupe) {
    inFlightGets.set(key, run as Promise<unknown>);
    const cleanup = () => { if (inFlightGets.get(key) === run) inFlightGets.delete(key); };
    run.then(cleanup, cleanup);
  }
  return run;
}

async function runNetwork<T>(
  url: string,
  options: RequestInit | undefined,
  config: FetchConfig | undefined,
  key: string,
  counterClass: DirectAccessClass,
  fallbackEntry: CacheEntry | null,
  epochAtStart?: number
): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const isGet = method === 'GET';

  // Etapa 1 (flag apagado en A1): datos globales por la API compartida solo
  // si SHARED_GLOBAL_API_BASE se activa en el futuro; cualquier fallo cae a
  // OpenDota directo. A1 no lo activa ni lo consume.
  const sharedBase = config?.sharedGlobal && isGet && !config?.skipCache
    ? getSharedGlobalApiBase()
    : '';
  if (sharedBase && url.startsWith(BASE_URL)) {
    sharedGlobalStats.apiAttempts++;
    directAccessStats.global++;
    try {
      const apiResponse = await fetch(`${sharedBase}${url.slice(BASE_URL.length)}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8_000),
      });
      if (!apiResponse.ok) throw new Error(`shared api ${apiResponse.status}`);
      const raw = (await apiResponse.json()) as T;
      sharedGlobalStats.apiSuccess++;
      const data = (config?.transform ? config.transform(raw, fallbackEntry?.data) : raw) as T;
      storeCacheEntry(key, data, config, clientRuntime.nowFn(), epochAtStart);
      negativeUntil.delete(key);
      return data;
    } catch {
      sharedGlobalStats.fallbacks++;
    }
  }

  let lastError: OpenDotaApiError | null = null;
  for (let attempt = 0; attempt <= clientRuntime.maxRetries; attempt++) {
    const outcome = await executeSingleAttempt<T>(url, options, counterClass);
    if (outcome.ok) {
      const data = (config?.transform
        ? config.transform(outcome.data, fallbackEntry?.data)
        : outcome.data) as T;
      if (isGet) storeCacheEntry(key, data, config, clientRuntime.nowFn(), epochAtStart);
      negativeUntil.delete(key);
      return data;
    }

    lastError = outcome.error;
    // Red/timeout: un solo reintento (no colgar la UI 30s); 429/5xx: hasta
    // maxRetries con backoff exponencial + jitter y Retry-After si viene.
    const maxAttemptsForStatus = config?.noRetry
      ? 0
      : outcome.status === 0 ? 1 : clientRuntime.maxRetries;
    if (attempt < maxAttemptsForStatus) {
      const expBackoff =
        clientRuntime.baseBackoffMs * Math.pow(2, attempt) +
        Math.round(clientRuntime.jitterFn() * 350);
      const waitMs = outcome.retryAfterMs ?? expBackoff;
      if (outcome.status === 429) requestQueue.setGlobalCooldown(waitMs);
      await clientRuntime.sleepFn(waitMs);
      continue;
    }
    if (outcome.status === 429) {
      const waitMs = outcome.retryAfterMs ?? clientRuntime.baseBackoffMs * Math.pow(2, attempt);
      negativeUntil.set(key, clientRuntime.nowFn() + Math.min(60_000, Math.max(1_000, waitMs)));
    }
    break;
  }

  // Offline / 429 / 5xx persistente: servir la copia guardada marcada como
  // obsoleta con su fecha real, en vez de dejar la pantalla vacía.
  if (isGet && fallbackEntry && lastError && (lastError.status === 0 || lastError.status === 429 || lastError.status >= 500)) {
    directCacheStats.offlineFallbacks++;
    setServedMeta(key, { fetchedAt: fallbackEntry.fetchedAt, stale: true, source: 'offline-fallback' });
    return fallbackEntry.data as T;
  }
  throw lastError ?? new OpenDotaApiError('Error en petición a OpenDota.', 0, 'NetworkError', url);
}

// ─── TTL A1 por recurso ──────────────────────────────────────────────────────
// fresh = sin red; stale = SWR (obsoleto marcado + revalidación única).
const TTL = {
  player: { ttlMs: 15 * 60_000, staleMs: 60 * 60_000 },
  playerStats: { ttlMs: 5 * 60_000, staleMs: 60 * 60_000 },   // wl/heroes/totals/counts
  rankings: { ttlMs: 30 * 60_000, staleMs: 2 * 60 * 60_000 },
  ratingsWard: { ttlMs: 15 * 60_000, staleMs: 2 * 60 * 60_000 },
  matchList: { ttlMs: 60_000, staleMs: 15 * 60_000 },
  heroStats: { ttlMs: 30 * 60_000, staleMs: 6 * 60 * 60_000 },
  heroAggregate: { ttlMs: 6 * 60 * 60_000, staleMs: 24 * 60 * 60_000 },
  constants: { ttlMs: CONSTANTS_TTL_MS, staleMs: CONSTANTS_STALE_MS },
  matchParsed: { ttlMs: 7 * 24 * 60 * 60_000, staleMs: 7 * 24 * 60 * 60_000 },
  matchUnparsed: { ttlMs: 15_000, staleMs: 0 },
  parseJob: { ttlMs: 10_000, staleMs: 0 },
} as const;

function playerPersist(accountId: number, resource: string): Partial<FetchConfig> {
  return { persistKey: playerCacheKey(accountId, resource), persistAccountId: accountId };
}

/** Searches for players by persona name or vanity query. Sin persistencia. */
export async function searchPlayers(query: string): Promise<SearchResult[]> {
  const qs = buildQueryString({ q: query });
  return fetchWithRetry<SearchResult[]>(`${BASE_URL}/search${qs}`, undefined, { ttlMs: 30_000 });
}

/**
 * Fetches player profile information. Persistido por cuenta (15 min fresh /
 * 60 min SWR); el refresco manual y el poller tras partida nueva fuerzan red.
 */
export async function getPlayer(accountId: number, forceRefresh = false): Promise<Player> {
  if (forceRefresh) {
    // Refresco manual (o partida nueva vía poller): los dependientes de
    // partidas quedan invalidados y se re-piden perezosamente en su próxima
    // lectura, una vez y deduplicados; nada se pide por adelantado.
    // rankings/ratings/wardmap esperan a su TTL/SWR.
    invalidatePlayerCache(accountId, { onlyMatchDerived: true });
  }
  const data = await fetchWithRetry<Player>(`${BASE_URL}/players/${accountId}`, undefined, {
    ...TTL.player,
    skipCache: forceRefresh,
    ...playerPersist(accountId, 'player'),
  });
  return applySteamIdentity({
    ...data,
    account_id: data.profile?.account_id ?? data.account_id ?? accountId,
    personaname: data.profile?.personaname ?? data.personaname ?? '',
    avatarfull: data.profile?.avatarfull ?? data.avatarfull ?? '',
  }, accountId);
}

/** La identidad pública de Steam guardada manda sobre nombre/foto viejos de OpenDota. */
function applySteamIdentity(player: Player, accountId: number): Player {
  const identity = readSteamIdentity(accountId, clientRuntime.nowFn());
  if (!identity) return player;
  return {
    ...player,
    personaname: identity.personaname || player.personaname,
    avatarfull: identity.avatarfull || player.avatarfull,
    profile: player.profile
      ? { ...player.profile, personaname: identity.personaname || player.profile.personaname, avatarfull: identity.avatarfull || player.profile.avatarfull }
      : player.profile,
  };
}

/** Lee nombre/foto públicos de Steam vía el Worker propio (sin cuota OpenDota). */
async function fetchSteamIdentity(accountId: number): Promise<boolean> {
  try {
    const res = await fetch(`${REFRESH_PROXY_BASE}/steam-profile/${accountId}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return false;
    const data = await res.json() as { personaname?: unknown; avatarfull?: unknown };
    const personaname = typeof data.personaname === 'string' ? data.personaname.trim() : '';
    if (!personaname) return false;
    saveSteamIdentity(accountId, {
      personaname,
      avatarfull: typeof data.avatarfull === 'string' ? data.avatarfull : '',
      fetchedAt: clientRuntime.nowFn(),
    });
    return true;
  } catch { return false; }
}

/**
 * Pide a OpenDota que refresque el jugador (POST /players/{id}/refresh) y,
 * solo si el POST tuvo éxito, invalida COMPLETA la caché local de esa
 * cuenta: perfil, héroes, wl, totals, counts, rankings, ratings, wardmap,
 * lista unificada y listas filtradas, en memoria y persistencia.
 * Si el POST falla, la caché se conserva intacta y el error se propaga.
 * Nada se re-pide por adelantado: cada recurso se refresca en su próxima
 * lectura, deduplicado. Otras cuentas no se tocan.
 */
export async function refreshOpenDotaPlayer(accountId: number): Promise<void> {
  // Primero el proxy del Worker propio (sin Origin: OpenDota lo acepta).
  // Si el proxy aún no está desplegado o falla, se intenta el POST directo
  // como último recurso; su 403 por Origin se propaga como error.
  try {
    const res = await fetch(`${REFRESH_PROXY_BASE}/refresh-player/${accountId}`, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      invalidatePlayerCache(accountId);
      return;
    }
    throw new Error(`refresh proxy ${res.status}`);
  } catch (proxyError) {
    try {
      await fetchWithRetry<unknown>(`${BASE_URL}/players/${accountId}/refresh`, {
        method: 'POST',
      }, { noRetry: true });
    } catch {
      throw proxyError instanceof Error ? proxyError : new Error('refresh failed');
    }
    invalidatePlayerCache(accountId);
  }
}

export interface RefreshPlayerProfileResult {
  player: Player;
  /** true si salió el POST /refresh a OpenDota en esta llamada. */
  postedRefresh: boolean;
  /** true si el POST se saltó por el límite de frecuencia de la cuenta. */
  throttled: boolean;
  /** true si la foto cambió durante la espera de propagación. */
  avatarChanged: boolean;
  /** true si el nombre (personaname) cambió durante la propagación. */
  nameChanged: boolean;
}

// Un solo refresco manual en vuelo por cuenta: doble toque = un POST.
const refreshProfileInFlight = new Map<number, Promise<RefreshPlayerProfileResult>>();

/**
 * Refresco manual del perfil, conectado de verdad con OpenDota:
 * 1. POST /players/{id}/refresh para que OpenDota actualice la foto y los
 *    datos desde Steam (sin esto, re-leer el perfil devuelve la foto vieja
 *    que OpenDota tenga guardada). Con límite de frecuencia POR CUENTA
 *    (ver avatarRefresh) para no quemar llamadas tocando refrescar.
 * 2. Re-lectura forzada del perfil y devolución para actualizar pantalla.
 * Si el POST falla (429/5xx/red) igual se re-lee el perfil: la pantalla se
 * queda con lo último que OpenDota tenga, nunca vacía por un POST caído.
 * Si el POST está limitado por frecuencia, la re-lectura forzada sigue
 * trayendo lo más nuevo que OpenDota ya tenga.
 */
export function refreshPlayerProfile(accountId: number): Promise<RefreshPlayerProfileResult> {
  const existing = refreshProfileInFlight.get(accountId);
  if (existing) return existing;

  const run = (async (): Promise<RefreshPlayerProfileResult> => {
    const now = clientRuntime.nowFn();
    const mayPost = shouldPostOpenDotaRefresh(readLastRefreshPostAt(accountId), now);
    let postedRefresh = false;
    if (mayPost) {
      try {
        await refreshOpenDotaPlayer(accountId);
        postedRefresh = true;
        // Solo un POST aceptado cuenta para el límite: si fue rechazado
        // (403 por Origin, proxy caído), no bloquear el próximo intento
        // durante 10 minutos como pasaba antes.
        markRefreshPostAt(accountId, clientRuntime.nowFn());
      } catch {
        // Se sigue a la re-lectura; el fallo del POST no deja pantalla vacía.
      }
    }
    // OpenDota encola el refresco: la foto nueva tarda unos segundos en
    // aparecer (<9 s medido). Re-leer una sola vez al instante devolvía
    // la vieja y la dejaba cacheada como fresca. Se re-lee con backoff
    // hasta que la foto cambie o se agote la ventana (~26 s); cada
    // lectura sale forzada pero sin invalidar dependientes otra vez.
    const avatarOf = (pl: Player) => pl.profile?.avatarfull ?? pl.avatarfull ?? '';
    const nameOf = (pl: Player) => pl.profile?.personaname ?? pl.personaname ?? '';
    let player = await getPlayer(accountId, true);
    const initialAvatar = avatarOf(player);
    const initialName = nameOf(player);
    let avatarChanged = false;
    let nameChanged = false;
    if (postedRefresh) {
      for (const delayMs of [2_000, 4_000, 8_000, 12_000]) {
        await clientRuntime.sleepFn(delayMs);
        const next = await fetchWithRetry<Player>(`${BASE_URL}/players/${accountId}`, undefined, {
          ...TTL.player,
          skipCache: true,
          ...playerPersist(accountId, 'player'),
        }).then((data) => ({
          ...data,
          account_id: data.profile?.account_id ?? data.account_id ?? accountId,
          personaname: data.profile?.personaname ?? data.personaname ?? '',
          avatarfull: data.profile?.avatarfull ?? data.avatarfull ?? '',
        })).catch(() => null);
        if (!next) break;
        player = next;
        // Nombre y foto propagan juntos desde Steam: cualquiera de los
        // dos cambios cierra la espera (antes solo la foto, y un cambio
        // de nombre solo tardaba toda la ventana en verse).
        if (avatarOf(player) !== initialAvatar) avatarChanged = true;
        if (nameOf(player) !== initialName) nameChanged = true;
        if (avatarChanged || nameChanged) break;
      }
    }
    // Respaldo Steam: si el POST falló (429 de la IP compartida) o OpenDota
    // aún no propagó, la identidad pública de Steam trae nombre/foto nuevos
    // en el mismo refresco, sin que el usuario tenga que insistir.
    const beforeName = nameOf(player);
    const beforeAvatar = avatarOf(player);
    if (await fetchSteamIdentity(accountId)) {
      player = applySteamIdentity(player, accountId);
      if (nameOf(player) !== beforeName) nameChanged = true;
      if (avatarOf(player) !== beforeAvatar) avatarChanged = true;
    }
    return { player, postedRefresh, throttled: !mayPost, avatarChanged, nameChanged };
  })();

  refreshProfileInFlight.set(accountId, run);
  const cleanup = () => {
    if (refreshProfileInFlight.get(accountId) === run) refreshProfileInFlight.delete(accountId);
  };
  run.then(cleanup, cleanup);
  return run;
}

function paramsResource(base: string, params?: MatchQueryParams): string {
  const qs = buildQueryString(params as Record<string, unknown>);
  return qs ? `${base}${qs}` : base;
}

/** Fetches win/loss summary for a player. */
export async function getWinLoss(
  accountId: number,
  params?: MatchQueryParams
): Promise<WinLoss> {
  const qs = buildQueryString(params as Record<string, unknown>);
  return fetchWithRetry<WinLoss>(`${BASE_URL}/players/${accountId}/wl${qs}`, undefined, {
    ...TTL.playerStats,
    ...playerPersist(accountId, paramsResource('wl', params)),
  });
}

// ─── Lista de partidas unificada ─────────────────────────────────────────────
// Una sola lista por cuenta (la mayor pedida, hasta 200) sirve a Perfil
// (200), Análisis (100/50/20), Historial (20 + loadMore por offset) y al
// poller (recientes), siempre que los parámetros sean compatibles (sin
// filtros). Las respuestas parciales se fusionan por match_id sin perder
// la cola ya conocida. Persistida separada por accountId.

interface MatchListEntry {
  list: RecentMatch[];
  limit: number;      // mayor ventana conocida
  complete: boolean;  // la API devolvió menos que el límite: es todo
}

function matchListKey(accountId: number): string {
  return `matches-list:${accountId}`;
}

export function getMatchListMeta(accountId: number) {
  return getServedMeta(matchListKey(accountId));
}

function mergeMatchLists(previous: unknown, rawList: RecentMatch[], fetchedLimit: number): MatchListEntry {
  const prev = (previous && typeof previous === 'object' && Array.isArray((previous as MatchListEntry).list))
    ? previous as MatchListEntry
    : null;
  const byId = new Map<number, RecentMatch>();
  for (const m of rawList) if (m?.match_id) byId.set(m.match_id, m);
  if (prev) {
    for (const m of prev.list) if (m?.match_id && !byId.has(m.match_id)) byId.set(m.match_id, m);
  }
  const list = [...byId.values()]
    .sort((a, b) => (b.start_time - a.start_time) || (b.match_id - a.match_id))
    .slice(0, 200);
  return {
    list,
    limit: Math.max(fetchedLimit, prev?.limit ?? 0),
    complete: (prev?.complete ?? false) || rawList.length < fetchedLimit,
  };
}

async function fetchMatchList(
  accountId: number,
  need: { limit: number; offset: number },
  opts?: { awaitFresh?: boolean; force?: boolean; counterClass?: DirectAccessClass; recentEndpoint?: boolean }
): Promise<RecentMatch[]> {
  const key = matchListKey(accountId);
  const config: FetchConfig = {
    ...TTL.matchList,
    cacheKey: key,
    ...playerPersist(accountId, 'matches_list'),
    counterClass: opts?.counterClass,
    awaitFresh: opts?.awaitFresh,
  };
  const existing = readCacheEntry(key, config)?.entry.data as MatchListEntry | undefined;
  const canServe = Boolean(existing)
    && (existing!.list.length >= need.offset + need.limit
      || (existing!.complete && need.offset <= existing!.list.length));

  if (existing && canServe && !opts?.force) {
    // fresh/SWR lo resuelve fetchWithRetry con la URL de la ventana conocida;
    // si está vigente no sale red y si venció revalida esa misma ventana.
    const fetchLimit = Math.max(existing.limit, need.offset + need.limit);
    const entry = await fetchWithRetry<MatchListEntry>(
      `${BASE_URL}/players/${accountId}/matches${buildQueryString({
        significant: 0, limit: fetchLimit, offset: 0, project: DEFAULT_MATCH_PROJECTION,
      })}`,
      undefined,
      { ...config, transform: (raw, prev) => mergeMatchLists(prev, Array.isArray(raw) ? raw as RecentMatch[] : [], fetchLimit) }
    );
    return entry.list.slice(need.offset, need.offset + need.limit);
  }

  // No hay lista suficiente: pedir exactamente la ventana necesaria (o las
  // recientes para el poller cuando aún no hay lista mayor).
  if (opts?.recentEndpoint && !existing) {
    const entry = await fetchWithRetry<MatchListEntry>(
      `${BASE_URL}/players/${accountId}/recentMatches`,
      undefined,
      {
        ...config,
        skipCache: opts?.force,
        transform: (raw, prev) => mergeMatchLists(prev, Array.isArray(raw) ? raw as RecentMatch[] : [], 20),
      }
    );
    return entry.list.slice(need.offset, need.offset + need.limit);
  }
  const fetchLimit = Math.max(need.offset + need.limit, existing?.limit ?? 0);
  const entry = await fetchWithRetry<MatchListEntry>(
    `${BASE_URL}/players/${accountId}/matches${buildQueryString({
      significant: 0, limit: fetchLimit, offset: 0, project: DEFAULT_MATCH_PROJECTION,
    })}`,
    undefined,
    {
      ...config,
      skipCache: opts?.force || Boolean(existing && !canServe),
      transform: (raw, prev) => mergeMatchLists(prev, Array.isArray(raw) ? raw as RecentMatch[] : [], fetchLimit),
    }
  );
  return entry.list.slice(need.offset, need.offset + need.limit);
}

export interface RecentMatchesOptions {
  /** Poller: si venció la vigencia, esperar dato nuevo (no servir SWR). */
  awaitFresh?: boolean;
  force?: boolean;
  source?: 'poller';
}

/** Fetches recent matches (20), reutilizando la lista unificada si sirve. */
export async function getRecentMatches(
  accountId: number,
  opts?: RecentMatchesOptions
): Promise<RecentMatch[]> {
  return fetchMatchList(accountId, { limit: 20, offset: 0 }, {
    awaitFresh: opts?.awaitFresh,
    force: opts?.force,
    counterClass: opts?.source === 'poller' ? 'poller' : undefined,
    recentEndpoint: true,
  });
}

const DEFAULT_MATCH_PROJECTION = [
  'hero_id',
  'start_time',
  'duration',
  'game_mode',
  'lobby_type',
  'version',
  'kills',
  'deaths',
  'assists',
  'average_rank',
  'leaver_status',
  'party_size',
  'gold_per_min',
  'xp_per_min',
  'last_hits',
  'lane',
  'lane_role',
  'is_roaming',
  'hero_damage',
  'tower_damage',
  'hero_healing',
];

function isCompatibleMatchParams(params?: MatchQueryParams): boolean {
  if (!params) return true;
  const allowed = new Set(['limit', 'offset', 'significant', 'project']);
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (v === undefined || v === null) continue;
    if (!allowed.has(k)) return false;
    if (k === 'significant' && v !== 0) return false;
    if (k === 'project') {
      const proj = Array.isArray(v) ? v : [v];
      if (JSON.stringify(proj) !== JSON.stringify(DEFAULT_MATCH_PROJECTION)) return false;
    }
  }
  return true;
}

/**
 * Fetches matches for a player with optional filters. Sin filtros reutiliza
 * la lista unificada por cuenta; con filtros usa su propia caché por URL.
 * Incluye proyección de GPM/XPM/carril/daño por defecto porque OpenDota
 * /players/{id}/matches los omite sin `project`.
 */
export async function getMatches(
  accountId: number,
  params?: MatchQueryParams,
  opts?: { force?: boolean }
): Promise<RecentMatch[]> {
  if (isCompatibleMatchParams(params)) {
    return fetchMatchList(accountId, {
      limit: params?.limit ?? 20,
      offset: params?.offset ?? 0,
    }, { force: opts?.force });
  }
  const effectiveParams: Record<string, unknown> = {
    significant: 0,
    ...(params as Record<string, unknown>),
    project: params?.project ?? DEFAULT_MATCH_PROJECTION,
  };
  const qs = buildQueryString(effectiveParams);
  return fetchWithRetry<RecentMatch[]>(
    `${BASE_URL}/players/${accountId}/matches${qs}`,
    undefined,
    {
      ...TTL.matchList,
      skipCache: opts?.force,
      ...playerPersist(accountId, `matches_filtered${qs}`),
    }
  );
}

/**
 * Fetches hero performance stats for a player. Cada ventana (todo/30/15/7…)
 * tiene una sola copia compartida por todos los consumidores (Perfil,
 * Picks, Némesis, Héroes, Draft), persistida por cuenta: cambiar de
 * ventana y volver dentro de la vigencia no sale a red.
 */
export async function getHeroes(accountId: number, dateDays?: number): Promise<HeroStats[]> {
  const qs = dateDays ? `?date=${dateDays}` : '';
  return fetchWithRetry<HeroStats[]>(
    `${BASE_URL}/players/${accountId}/heroes${qs}`,
    undefined,
    {
      ...TTL.playerStats,
      ...playerPersist(accountId, `heroes:${dateDays ?? 'all'}`),
    }
  );
}

/** Fetches player totals (kills, deaths, assists, gpm, xpm, etc.). */
export async function getTotals(
  accountId: number,
  params?: MatchQueryParams
): Promise<PlayerTotal[]> {
  const qs = buildQueryString(params as Record<string, unknown>);
  return fetchWithRetry<PlayerTotal[]>(
    `${BASE_URL}/players/${accountId}/totals${qs}`,
    undefined,
    { ...TTL.playerStats, ...playerPersist(accountId, paramsResource('totals', params)) }
  );
}

/** Fetches match count breakdowns by category (game mode, lane, lobby type, etc.). */
export async function getCounts(
  accountId: number,
  params?: { limit?: number; date?: number }
): Promise<PlayerCount> {
  const qs = buildQueryString(params);
  return fetchWithRetry<PlayerCount>(
    `${BASE_URL}/players/${accountId}/counts${qs}`,
    undefined,
    { ...TTL.playerStats, ...playerPersist(accountId, paramsResource('counts', params as MatchQueryParams)) }
  );
}

/** Fetches player hero rankings. */
export async function getRankings(accountId: number): Promise<HeroRanking[]> {
  return fetchWithRetry<HeroRanking[]>(
    `${BASE_URL}/players/${accountId}/rankings`,
    undefined,
    { ...TTL.rankings, ...playerPersist(accountId, 'rankings') }
  );
}

/** Fetches historical rank tier/medal changes for a player. */
export async function getPlayerRatings(
  accountId: number
): Promise<Array<{ account_id: number; match_id: number; rank_tier: number; time: number }>> {
  return fetchWithRetry<Array<{ account_id: number; match_id: number; rank_tier: number; time: number }>>(
    `${BASE_URL}/players/${accountId}/ratings`,
    undefined,
    { ...TTL.ratingsWard, ...playerPersist(accountId, 'ratings') }
  );
}

/** Fetches player ward placement heatmap coordinates. */
export async function getWardMap(accountId: number): Promise<WardMap> {
  return fetchWithRetry<WardMap>(
    `${BASE_URL}/players/${accountId}/wardmap`,
    undefined,
    { ...TTL.ratingsWard, ...playerPersist(accountId, 'wardmap') }
  );
}

/** Metadatos del último detalle servido: fetchedAt real y si es obsoleto. */
export function getMatchMeta(matchId: number) {
  return getServedMeta(matchCacheKey(matchId));
}

export interface MatchDetailOptions {
  /** Refresco manual / vigilante de parseo: saltar la copia vigente. */
  force?: boolean;
  source?: 'parseo';
}

/**
 * Fetches full details for a specific match. Detalle parseado: vigencia
 * larga (7 días, también desde IndexedDB/localStorage) y no se re-solicita.
 * Sin parsear: vigencia corta (15 s) para no golpear la API en cada tick.
 * Con `force` y fallo de OpenDota (429/5xx/red) se devuelve intencionalmente
 * la copia guardada como respaldo, identificada como obsoleta en
 * getServedMeta(`match-detail:{id}`) con su fetchedAt real.
 */
export async function getMatch(matchId: number, opts?: MatchDetailOptions): Promise<MatchDetail> {
  const key = matchCacheKey(matchId);
  if (!opts?.force) {
    const mem = responseCache.get(key);
    if (mem && clientRuntime.nowFn() < mem.expiresAt) {
      directCacheStats.freshHits++;
      setServedMeta(key, { fetchedAt: mem.fetchedAt, stale: false, source: 'memory' });
      return mem.data as MatchDetail;
    }
    // Copia persistida parseada vigente (IndexedDB/localStorage): 0 red.
    try {
      const cached = await getCachedMatchFromDb(matchId, { requireParsed: true, nowMs: clientRuntime.nowFn() });
      if (cached) {
        const entry: CacheEntry = {
          data: cached.data,
          fetchedAt: cached.savedAt,
          expiresAt: cached.savedAt + TTL.matchParsed.ttlMs,
          staleUntil: cached.savedAt + TTL.matchParsed.ttlMs + TTL.matchParsed.staleMs,
        };
        responseCache.set(key, entry);
        directCacheStats.freshHits++;
        setServedMeta(key, { fetchedAt: cached.savedAt, stale: false, source: 'persisted' });
        return cached.data;
      }
    } catch { /* seguir a red */ }
  }
  let detail: MatchDetail;
  try {
    detail = await fetchWithRetry<MatchDetail>(`${BASE_URL}/matches/${matchId}`, undefined, {
      cacheKey: key,
      skipCache: opts?.force,
      awaitFresh: true,
      counterClass: opts?.source === 'parseo' ? 'parseo' : 'partida',
      ttlForData: (data) => {
        const parsed = typeof (data as MatchDetail)?.version === 'number' && (data as MatchDetail).version! > 0;
        return parsed ? TTL.matchParsed : TTL.matchUnparsed;
      },
    });
  } catch (err) {
    // Refresco forzado y OpenDota falla (429/5xx/red) sin copia en memoria:
    // intencionalmente se sirve la copia persistida como respaldo, marcada
    // obsoleta con su fecha real (getServedMeta: stale=true,
    // source='offline-fallback'), nunca como recién actualizada.
    if (opts?.force) {
      try {
        const cached = await getCachedMatchFromDb(matchId, { requireParsed: true, nowMs: clientRuntime.nowFn() });
        if (cached) {
          directCacheStats.offlineFallbacks++;
          setServedMeta(key, { fetchedAt: cached.savedAt, stale: true, source: 'offline-fallback' });
          return cached.data;
        }
      } catch { /* sin respaldo: propagar el error original */ }
    }
    throw err;
  }
  const meta = getServedMeta(key);
  const servedStaleFallback = meta?.stale === true && meta.source === 'offline-fallback';
  if (detail?.match_id && !servedStaleFallback) {
    // Persistir solo datos realmente obtenidos de la red, con su fecha de
    // obtención. Un fallback obsoleto jamás se re-guarda con fecha nueva.
    void saveCachedMatchToDb(detail, clientRuntime.nowFn()).catch(() => {});
  }
  return detail;
}

/** Requests OpenDota to parse a match replay. */
export async function requestParse(matchId: number): Promise<ParseResponse> {
  invalidateMatchCache(matchId);
  return fetchWithRetry<ParseResponse>(`${BASE_URL}/request/${matchId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  }, { counterClass: 'parseo' });
}

/** Checks status of an OpenDota replay parse job (/request/{jobId}). */
export async function getParseJobStatus(
  jobId: number | string
): Promise<{ attempts?: number } | null> {
  return fetchWithRetry<{ attempts?: number } | null>(
    `${BASE_URL}/request/${jobId}`,
    undefined,
    { ...TTL.parseJob, counterClass: 'parseo' }
  );
}

/** Fetches public hero stats (/heroStats): global, persistido con SWR. */
export async function getHeroStats<T = Record<string, unknown>>(
  forceRefresh = false
): Promise<T[]> {
  return fetchWithRetry<T[]>(`${BASE_URL}/heroStats`, undefined, {
    ...TTL.heroStats,
    skipCache: forceRefresh,
    sharedGlobal: true,
    cacheKey: 'global:heroStats',
    persistKey: globalCacheKey('heroStats'),
    persistAccountId: null,
  });
}

// ─── Constantes globales: una copia local, un reloj ──────────────────────────
// Todas las constantes viven en la copia unificada (directAccess) con una
// sola expiración; memoria + esa copia sirven a useConstants, Enciclopedia
// e Ítems sin duplicar. Vencida: SWR (obsoleta marcada + revalidación).

async function getConstant<T>(part: ConstantPart, path: string, opts?: { force?: boolean }): Promise<T> {
  const now = clientRuntime.nowFn();
  const hit = opts?.force ? null : readUnifiedConstant<T>(part, now);
  if (hit && !hit.stale) {
    directCacheStats.freshHits++;
    setServedMeta(`constants:${part}`, { fetchedAt: hit.fetchedAt, stale: false, source: 'persisted' });
    return hit.data;
  }
  const fetchFresh = async (): Promise<T> => {
    const data = await fetchWithRetry<T>(`${BASE_URL}${path}`, undefined, {
      ...TTL.constants,
      cacheKey: `constants:${part}`,
      sharedGlobal: true,
      awaitFresh: true,
      skipCache: opts?.force,
    });
    writeUnifiedConstant(part, data, clientRuntime.nowFn());
    return data;
  };
  if (hit && now < hit.staleUntil) {
    directCacheStats.staleServed++;
    setServedMeta(`constants:${part}`, { fetchedAt: hit.fetchedAt, stale: true, source: 'stale-swr' });
    const key = `constants:${part}`;
    if (!inFlightGets.has(key)) {
      directCacheStats.revalidations++;
      const revalidate = fetchFresh();
      inFlightGets.set(key, revalidate as Promise<unknown>);
      const cleanup = () => { if (inFlightGets.get(key) === revalidate) inFlightGets.delete(key); };
      revalidate.then(
        (data) => { cleanup(); notifyCacheRevalidated(key, data); },
        () => { directCacheStats.revalidationFailures++; cleanup(); }
      );
    } else {
      directCacheStats.deduped++;
    }
    return hit.data;
  }
  try {
    return await fetchFresh();
  } catch (err) {
    // Offline con copia aunque sea vieja: servirla marcada obsoleta.
    if (hit) {
      directCacheStats.offlineFallbacks++;
      setServedMeta(`constants:${part}`, { fetchedAt: hit.fetchedAt, stale: true, source: 'offline-fallback' });
      return hit.data;
    }
    throw err;
  }
}

/** Fetches patch constants (/constants/patch). */
export async function getPatchConstants(): Promise<
  Array<{ name: string; date?: string; id?: number }>
> {
  return getConstant('patch', '/constants/patch');
}

/** Fetches hero constants (copia unificada; memoria con la misma expiración). */
export async function getHeroConstants(opts?: { force?: boolean }): Promise<Record<number, HeroConstant>> {
  const now = clientRuntime.nowFn();
  if (!opts?.force && heroConstantsCache && now < heroConstantsCache.expiresAt) {
    directCacheStats.freshHits++;
    return heroConstantsCache.data;
  }
  const raw = await getConstant<Record<string, HeroConstant>>('heroes', '/constants/heroes', opts);
  const parsed: Record<number, HeroConstant> = {};
  for (const [key, value] of Object.entries(raw)) {
    const heroId = Number(key);
    if (!Number.isNaN(heroId)) parsed[heroId] = value;
  }
  const meta = getServedMeta('constants:heroes');
  heroConstantsCache = {
    data: parsed,
    expiresAt: (meta?.fetchedAt ?? now) + CONSTANTS_TTL_MS,
  };
  return parsed;
}

/** Fetches item constants (copia unificada). */
export async function getItemConstants(opts?: { force?: boolean }): Promise<Record<string, ItemConstant>> {
  const now = clientRuntime.nowFn();
  if (!opts?.force && itemConstantsCache && now < itemConstantsCache.expiresAt) {
    directCacheStats.freshHits++;
    return itemConstantsCache.data;
  }
  const data = await getConstant<Record<string, ItemConstant>>('items', '/constants/items', opts);
  const meta = getServedMeta('constants:items');
  itemConstantsCache = {
    data,
    expiresAt: (meta?.fetchedAt ?? now) + CONSTANTS_TTL_MS,
  };
  return data;
}

/** Fetches ability constants (/constants/abilities). */
export async function getAbilityConstants<T = Record<string, unknown>>(): Promise<T> {
  return getConstant<T>('abilities', '/constants/abilities');
}

/** Fetches hero abilities constants (/constants/hero_abilities). */
export async function getHeroAbilityConstants<T = Record<string, unknown>>(): Promise<T> {
  return getConstant<T>('hero_abilities', '/constants/hero_abilities');
}

/** Fetches numeric item ID mapping (/constants/item_ids). */
export async function getItemIdsConstants(): Promise<Record<string, string>> {
  return getConstant<Record<string, string>>('item_ids', '/constants/item_ids');
}

/**
 * Fetches hero matchup statistics (/heroes/{hero_id}/matchups).
 * Global: memoria con TTL 6h + SWR (antes: para siempre en memoria).
 */
export async function getHeroMatchups(
  heroId: number
): Promise<{ hero_id: number; games_played: number; wins: number }[]> {
  return fetchWithRetry<{ hero_id: number; games_played: number; wins: number }[]>(
    `${BASE_URL}/heroes/${heroId}/matchups`,
    undefined,
    { ...TTL.heroAggregate, sharedGlobal: true }
  );
}

/** Fetches popular items per game stage (/heroes/{hero_id}/itemPopularity). */
export async function getHeroItemPopularity(
  heroId: number
): Promise<HeroItemPopularity> {
  return fetchWithRetry<HeroItemPopularity>(
    `${BASE_URL}/heroes/${heroId}/itemPopularity`,
    undefined,
    { ...TTL.heroAggregate, sharedGlobal: true }
  );
}

/** Fetches hero lore constants (/constants/hero_lore). */
export async function getHeroLoreConstants(): Promise<Record<string, string>> {
  return getConstant<Record<string, string>>('hero_lore', '/constants/hero_lore');
}

/** Fetches numeric ability ID mapping (/constants/ability_ids). */
export async function getAbilityIdsConstants(): Promise<Record<string, string>> {
  return getConstant<Record<string, string>>('ability_ids', '/constants/ability_ids');
}
