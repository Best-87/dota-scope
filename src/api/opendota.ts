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

const BASE_URL = 'https://api.opendota.com/api';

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
  ttlMs?: number;
  skipCache?: boolean;
  /** Dato global idéntico para todos: intentar primero la API compartida. */
  sharedGlobal?: boolean;
}

// Caché de respuestas cortas (endpoints repetitivos) y deduplicación GET en vuelo
const shortResponseCache = new Map<string, { expiresAt: number; data: unknown }>();
const inFlightGets = new Map<string, Promise<unknown>>();

// Cachés en memoria de constantes y estadísticas agregadas por héroe
let heroConstantsCache: Record<number, HeroConstant> | null = null;
let itemConstantsCache: Record<string, ItemConstant> | null = null;
let abilitiesCache: Record<string, unknown> | null = null;
let heroAbilitiesCache: Record<string, unknown> | null = null;
let itemIdsCache: Record<string, string> | null = null;
let patchConstantsCache: Array<{ name: string; date?: string; id?: number }> | null = null;
const heroMatchupsCache = new Map<number, { hero_id: number; games_played: number; wins: number }[]>();
const heroItemPopularityCache = new Map<number, HeroItemPopularity>();

export function clearOpenDotaCache(): void {
  shortResponseCache.clear();
  inFlightGets.clear();
  heroConstantsCache = null;
  itemConstantsCache = null;
  abilitiesCache = null;
  heroAbilitiesCache = null;
  itemIdsCache = null;
  patchConstantsCache = null;
  heroMatchupsCache.clear();
  heroItemPopularityCache.clear();
}

export function invalidateMatchCache(matchId: number): void {
  shortResponseCache.delete(`${BASE_URL}/matches/${matchId}`);
}

export function invalidatePlayerCache(accountId: number): void {
  shortResponseCache.delete(`${BASE_URL}/players/${accountId}`);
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

/**
 * Ejecuta una única petición HTTP a través del RequestPool (sin mantener slot durante reintentos).
 */
async function executeSingleAttempt<T>(
  url: string,
  options?: RequestInit
): Promise<{ ok: true; data: T } | { ok: false; retryAfterMs: number | null; status: 429 }> {
  return requestQueue.enqueue(async () => {
    let response: Response;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), clientRuntime.timeoutMs);

    try {
      response = await fetch(url, {
        ...options,
        signal: options?.signal || controller.signal,
      });
    } catch (networkError) {
      clearTimeout(timeoutId);
      const isAbort =
        networkError instanceof Error && networkError.name === 'AbortError';
      const friendly = isAbort
        ? 'Tiempo de espera agotado al consultar OpenDota. Inténtalo de nuevo en unos segundos.'
        : 'No se pudo conectar con OpenDota API. Verifica tu conexión a internet o reintenta más tarde.';
      throw new OpenDotaApiError(
        friendly,
        0,
        isAbort ? 'TimeoutError' : 'NetworkError',
        url
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (response.status === 429) {
      const retryAfterMs = parseRetryAfterMs(
        response.headers.get('Retry-After'),
        clientRuntime.nowFn()
      );
      return { ok: false as const, retryAfterMs, status: 429 as const };
    }

    if (!response.ok) {
      let errorBody: unknown;
      try {
        errorBody = await response.json();
      } catch {
        try {
          errorBody = await response.text();
        } catch {
          errorBody = null;
        }
      }

      const apiDetail =
        typeof errorBody === 'object' && errorBody !== null && 'error' in errorBody
          ? String((errorBody as { error: unknown }).error)
          : undefined;

      throw new OpenDotaApiError(
        buildFriendlyHttpMessage(response.status, response.statusText, apiDetail),
        response.status,
        response.statusText,
        url,
        errorBody
      );
    }

    const data = (await response.json()) as T;
    return { ok: true as const, data };
  });
}

/**
 * Wrapper con caché TTL opcional, deduplicación GET en vuelo y reintentos 429 FUERA del slot de concurrencia
 * para evitar deadlocks cuando varias peticiones reciben 429 simultáneamente.
 */
async function fetchWithRetry<T>(
  url: string,
  options?: RequestInit,
  config?: FetchConfig
): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const ttlMs = config?.ttlMs ?? 0;

  if (isGet && ttlMs > 0 && !config?.skipCache) {
    const cached = shortResponseCache.get(url);
    if (cached && cached.expiresAt > clientRuntime.nowFn()) {
      return cached.data as T;
    }
  }

  const canDedupe = isGet && !options?.signal && !config?.skipCache;
  if (canDedupe) {
    const existing = inFlightGets.get(url);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const run = (async (): Promise<T> => {
    // Etapa 1: datos globales primero por la API con caché compartida.
    // Cualquier fallo (red, timeout, 429/5xx) cae a OpenDota directo,
    // exactamente como en la Fase 1. skipCache = refresco manual: directo.
    const sharedBase = config?.sharedGlobal && isGet && !config?.skipCache
      ? getSharedGlobalApiBase()
      : '';
    if (sharedBase && url.startsWith(BASE_URL)) {
      sharedGlobalStats.apiAttempts++;
      try {
        const apiResponse = await fetch(`${sharedBase}${url.slice(BASE_URL.length)}`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8_000),
        });
        if (!apiResponse.ok) throw new Error(`shared api ${apiResponse.status}`);
        const data = (await apiResponse.json()) as T;
        sharedGlobalStats.apiSuccess++;
        if (ttlMs > 0) {
          shortResponseCache.set(url, { expiresAt: clientRuntime.nowFn() + ttlMs, data });
        }
        return data;
      } catch {
        sharedGlobalStats.fallbacks++;
      }
    }

    for (let attempt = 0; attempt <= clientRuntime.maxRetries; attempt++) {
      const outcome = await executeSingleAttempt<T>(url, options);
      if (outcome.ok) {
        if (isGet && ttlMs > 0) {
          if (shortResponseCache.size >= 200) { const oldest = shortResponseCache.keys().next().value; if (oldest) shortResponseCache.delete(oldest); }
          shortResponseCache.set(url, {
            expiresAt: clientRuntime.nowFn() + ttlMs,
            data: outcome.data,
          });
        }
        return outcome.data;
      }

      // HTTP 429: liberar slot ya ocurrió antes de volver aquí; esperar cooldown global + backoff
      if (attempt < clientRuntime.maxRetries) {
        const expBackoff =
          clientRuntime.baseBackoffMs * Math.pow(2, attempt) +
          Math.round(clientRuntime.jitterFn() * 350);
        const waitMs = outcome.retryAfterMs ?? expBackoff;
        requestQueue.setGlobalCooldown(waitMs);
        await clientRuntime.sleepFn(waitMs);
        continue;
      }
    }

    throw new OpenDotaApiError(
      'Límite de peticiones de OpenDota alcanzado (429). Espera unos segundos antes de reintentar.',
      429,
      'Too Many Requests',
      url
    );
  })();

  if (canDedupe) {
    inFlightGets.set(url, run as Promise<unknown>);
    const cleanup = () => {
      if (inFlightGets.get(url) === run) {
        inFlightGets.delete(url);
      }
    };
    run.then(cleanup, cleanup);
  }

  return run;
}

/**
 * Searches for players by persona name or vanity query.
 */
export async function searchPlayers(query: string): Promise<SearchResult[]> {
  const qs = buildQueryString({ q: query });
  return fetchWithRetry<SearchResult[]>(`${BASE_URL}/search${qs}`, undefined, { ttlMs: 30_000 });
}

/**
 * Fetches player profile information.
 */
export async function getPlayer(accountId: number, forceRefresh = false): Promise<Player> {
  const data = await fetchWithRetry<Player>(`${BASE_URL}/players/${accountId}`, undefined, {
    ttlMs: 5 * 60_000,
    skipCache: forceRefresh,
  });
  return {
    ...data,
    account_id: data.profile?.account_id ?? data.account_id ?? accountId,
    personaname: data.profile?.personaname ?? data.personaname ?? '',
    avatarfull: data.profile?.avatarfull ?? data.avatarfull ?? '',
  };
}

/**
 * Triggers OpenDota to refresh a player's Steam profile, medal (rank_tier), and recent matches
 * via POST /players/{account_id}/refresh, then invalidates the local GET cache.
 */
export async function refreshOpenDotaPlayer(accountId: number): Promise<void> {
  invalidatePlayerCache(accountId);
  await fetchWithRetry<unknown>(`${BASE_URL}/players/${accountId}/refresh`, {
    method: 'POST',
  });
}

/**
 * Fetches win/loss summary for a player.
 */
export async function getWinLoss(
  accountId: number,
  params?: MatchQueryParams
): Promise<WinLoss> {
  const qs = buildQueryString(params as Record<string, unknown>);
  return fetchWithRetry<WinLoss>(`${BASE_URL}/players/${accountId}/wl${qs}`, undefined, {
    ttlMs: 5 * 60_000,
  });
}

/**
 * Fetches recent matches for a player (up to 20 matches).
 */
export async function getRecentMatches(accountId: number): Promise<RecentMatch[]> {
  return fetchWithRetry<RecentMatch[]>(
    `${BASE_URL}/players/${accountId}/recentMatches`,
    undefined,
    { ttlMs: 60_000 }
  );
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

/**
 * Fetches matches for a player with optional filters.
 * Incluye proyección de GPM/XPM/carril/daño por defecto porque OpenDota /players/{id}/matches los omite sin `project`.
 */
export async function getMatches(
  accountId: number,
  params?: MatchQueryParams
): Promise<RecentMatch[]> {
  const effectiveParams: Record<string, unknown> = {
    significant: 0,
    ...(params as Record<string, unknown>),
    project: params?.project ?? DEFAULT_MATCH_PROJECTION,
  };
  const qs = buildQueryString(effectiveParams);
  return fetchWithRetry<RecentMatch[]>(
    `${BASE_URL}/players/${accountId}/matches${qs}`,
    undefined,
    { ttlMs: 60_000 }
  );
}

/**
 * Fetches hero performance stats for a player.
 */
export async function getHeroes(accountId: number, dateDays?: number): Promise<HeroStats[]> {
  const qs = dateDays ? `?date=${dateDays}` : '';
  return fetchWithRetry<HeroStats[]>(
    `${BASE_URL}/players/${accountId}/heroes${qs}`,
    undefined,
    { ttlMs: 5 * 60_000 }
  );
}

/**
 * Fetches player totals (kills, deaths, assists, gpm, xpm, etc.).
 */
export async function getTotals(
  accountId: number,
  params?: MatchQueryParams
): Promise<PlayerTotal[]> {
  const qs = buildQueryString(params as Record<string, unknown>);
  return fetchWithRetry<PlayerTotal[]>(
    `${BASE_URL}/players/${accountId}/totals${qs}`,
    undefined,
    { ttlMs: 5 * 60_000 }
  );
}

/**
 * Fetches match count breakdowns by category (game mode, lane, lobby type, etc.).
 */
export async function getCounts(
  accountId: number,
  params?: { limit?: number; date?: number }
): Promise<PlayerCount> {
  const qs = buildQueryString(params);
  return fetchWithRetry<PlayerCount>(
    `${BASE_URL}/players/${accountId}/counts${qs}`,
    undefined,
    { ttlMs: 5 * 60_000 }
  );
}

/**
 * Fetches player hero rankings.
 */
export async function getRankings(accountId: number): Promise<HeroRanking[]> {
  return fetchWithRetry<HeroRanking[]>(
    `${BASE_URL}/players/${accountId}/rankings`,
    undefined,
    { ttlMs: 15 * 60_000 }
  );
}

/**
 * Fetches historical rank tier/medal changes for a player.
 */
export async function getPlayerRatings(
  accountId: number
): Promise<Array<{ account_id: number; match_id: number; rank_tier: number; time: number }>> {
  return fetchWithRetry<Array<{ account_id: number; match_id: number; rank_tier: number; time: number }>>(
    `${BASE_URL}/players/${accountId}/ratings`,
    undefined,
    { ttlMs: 15 * 60_000 }
  );
}

/**
 * Fetches player ward placement heatmap coordinates.
 */
export async function getWardMap(accountId: number): Promise<WardMap> {
  return fetchWithRetry<WardMap>(
    `${BASE_URL}/players/${accountId}/wardmap`,
    undefined,
    { ttlMs: 15 * 60_000 }
  );
}

/**
 * Fetches full details for a specific match.
 * Usa skipCache por defecto para no servir copias sin parsear durante polling; las peticiones simultáneas se deduplican.
 */
export async function getMatch(matchId: number): Promise<MatchDetail> {
  return fetchWithRetry<MatchDetail>(`${BASE_URL}/matches/${matchId}`);
}

/**
 * Requests OpenDota to parse a match replay.
 */
export async function requestParse(matchId: number): Promise<ParseResponse> {
  invalidateMatchCache(matchId);
  return fetchWithRetry<ParseResponse>(`${BASE_URL}/request/${matchId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

/**
 * Checks status of an OpenDota replay parse job (/request/{jobId}).
 */
export async function getParseJobStatus(
  jobId: number | string
): Promise<{ attempts?: number } | null> {
  return fetchWithRetry<{ attempts?: number } | null>(
    `${BASE_URL}/request/${jobId}`,
    undefined,
    { skipCache: true }
  );
}

/**
 * Fetches public hero stats (/heroStats) with 5 min TTL.
 */
export async function getHeroStats<T = Record<string, unknown>>(
  forceRefresh = false
): Promise<T[]> {
  return fetchWithRetry<T[]>(`${BASE_URL}/heroStats`, undefined, {
    ttlMs: 5 * 60_000,
    skipCache: forceRefresh,
    sharedGlobal: true,
  });
}

/**
 * Fetches patch constants (/constants/patch).
 */
export async function getPatchConstants(): Promise<
  Array<{ name: string; date?: string; id?: number }>
> {
  if (patchConstantsCache) return patchConstantsCache;
  const data = await fetchWithRetry<Array<{ name: string; date?: string; id?: number }>>(
    `${BASE_URL}/constants/patch`,
    undefined,
    { sharedGlobal: true }
  );
  patchConstantsCache = data;
  return data;
}

/**
 * Fetches hero constants. Caches result in memory.
 */
export async function getHeroConstants(): Promise<Record<number, HeroConstant>> {
  if (heroConstantsCache) {
    return heroConstantsCache;
  }

  const raw = await fetchWithRetry<Record<string, HeroConstant>>(
    `${BASE_URL}/constants/heroes`,
    undefined,
    { sharedGlobal: true }
  );

  const parsed: Record<number, HeroConstant> = {};
  for (const [key, value] of Object.entries(raw)) {
    const heroId = Number(key);
    if (!Number.isNaN(heroId)) {
      parsed[heroId] = value;
    }
  }

  heroConstantsCache = parsed;
  return parsed;
}

/**
 * Fetches item constants. Caches result in memory.
 */
export async function getItemConstants(): Promise<Record<string, ItemConstant>> {
  if (itemConstantsCache) {
    return itemConstantsCache;
  }

  const data = await fetchWithRetry<Record<string, ItemConstant>>(
    `${BASE_URL}/constants/items`,
    undefined,
    { sharedGlobal: true }
  );

  itemConstantsCache = data;
  return data;
}

/**
 * Fetches ability constants (/constants/abilities).
 */
export async function getAbilityConstants<T = Record<string, unknown>>(): Promise<T> {
  if (abilitiesCache) {
    return abilitiesCache as T;
  }
  const data = await fetchWithRetry<T>(`${BASE_URL}/constants/abilities`, undefined, { sharedGlobal: true });
  abilitiesCache = data as Record<string, unknown>;
  return data;
}

/**
 * Fetches hero abilities constants (/constants/hero_abilities).
 */
export async function getHeroAbilityConstants<T = Record<string, unknown>>(): Promise<T> {
  if (heroAbilitiesCache) {
    return heroAbilitiesCache as T;
  }
  const data = await fetchWithRetry<T>(`${BASE_URL}/constants/hero_abilities`, undefined, { sharedGlobal: true });
  heroAbilitiesCache = data as Record<string, unknown>;
  return data;
}

/**
 * Fetches numeric item ID mapping (/constants/item_ids).
 */
export async function getItemIdsConstants(): Promise<Record<string, string>> {
  if (itemIdsCache) {
    return itemIdsCache;
  }
  const data = await fetchWithRetry<Record<string, string>>(
    `${BASE_URL}/constants/item_ids`,
    undefined,
    { sharedGlobal: true }
  );
  itemIdsCache = data;
  return data;
}

/**
 * Fetches hero matchup statistics from OpenDota (/heroes/{hero_id}/matchups).
 * Caches results in memory per heroId.
 */
export async function getHeroMatchups(
  heroId: number
): Promise<{ hero_id: number; games_played: number; wins: number }[]> {
  const cached = heroMatchupsCache.get(heroId);
  if (cached) {
    return cached;
  }

  const data = await fetchWithRetry<{ hero_id: number; games_played: number; wins: number }[]>(
    `${BASE_URL}/heroes/${heroId}/matchups`,
    undefined,
    { sharedGlobal: true }
  );

  heroMatchupsCache.set(heroId, data);
  return data;
}

/**
 * Fetches popular items per game stage from OpenDota (/heroes/{hero_id}/itemPopularity).
 * Caches results in memory per heroId.
 */
export async function getHeroItemPopularity(
  heroId: number
): Promise<HeroItemPopularity> {
  const cached = heroItemPopularityCache.get(heroId);
  if (cached) {
    return cached;
  }

  const data = await fetchWithRetry<HeroItemPopularity>(
    `${BASE_URL}/heroes/${heroId}/itemPopularity`,
    undefined,
    { sharedGlobal: true }
  );

  heroItemPopularityCache.set(heroId, data);
  return data;
}

/** Fetches hero lore constants (/constants/hero_lore). */
export async function getHeroLoreConstants(): Promise<Record<string, string>> {
  return fetchWithRetry<Record<string, string>>(`${BASE_URL}/constants/hero_lore`, undefined, { ttlMs: 24 * 60 * 60_000, sharedGlobal: true });
}

/** Fetches numeric ability ID mapping (/constants/ability_ids). */
export async function getAbilityIdsConstants(): Promise<Record<string, string>> {
  return fetchWithRetry<Record<string, string>>(`${BASE_URL}/constants/ability_ids`, undefined, { ttlMs: 24 * 60 * 60_000, sharedGlobal: true });
}
