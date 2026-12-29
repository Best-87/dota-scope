// A1 — Acceso directo optimizado a OpenDota (sin backend de datos personales).
//
// Piezas puras y testeables de la capa de caché directa:
// - Contadores verificables de peticiones reales por clase.
// - Persistencia local separada por accountId (nunca mezclada entre cuentas).
// - Constantes globales en UNA sola copia local con UN solo reloj de
//   expiración (antes: tres copias con tres relojes).
// - Metadatos de lo servido (fresco/obsoleto y cuándo se obtuvo de verdad),
//   para que un dato obsoleto jamás se presente como recién actualizado.

export type DirectAccessClass = 'global' | 'jugador' | 'partida' | 'poller' | 'parseo';

/** Peticiones HTTP reales que salieron, por clase. Incluye reintentos. */
export const directAccessStats: Record<DirectAccessClass, number> = {
  global: 0, jugador: 0, partida: 0, poller: 0, parseo: 0,
};

/** Qué hizo la caché en vez de salir a red (o al revalidar). */
export const directCacheStats = {
  freshHits: 0,          // servido vigente, 0 red
  staleServed: 0,        // servido obsoleto (SWR) mientras revalida
  deduped: 0,            // llamadas que compartieron una petición en vuelo
  revalidations: 0,      // revalidaciones de fondo lanzadas
  revalidationFailures: 0,
  offlineFallbacks: 0,   // red caída/429/5xx: se sirvió la copia guardada
  negativeHits: 0,       // 429 reciente: no se volvió a golpear la API
};

export function resetDirectAccessStats(): void {
  (Object.keys(directAccessStats) as DirectAccessClass[]).forEach((k) => { directAccessStats[k] = 0; });
  (Object.keys(directCacheStats) as Array<keyof typeof directCacheStats>).forEach((k) => { directCacheStats[k] = 0; });
}

export function classifyDirectUrl(url: string): DirectAccessClass {
  if (url.includes('/request/')) return 'parseo';
  if (url.includes('/matches/')) return 'partida';
  if (url.includes('/players/') || url.includes('/search')) return 'jugador';
  return 'global';
}

// ─── Persistencia local ──────────────────────────────────────────────────────

export interface PersistedEntry<T> {
  v: 2;
  /** Cuenta dueña del dato; null solo para datos globales idénticos para todos. */
  accountId: number | null;
  fetchedAt: number;   // cuándo se obtuvo de la red de verdad
  expiresAt: number;   // fin de vigencia (fresh)
  staleUntil: number;  // fin de la ventana SWR
  data: T;
}

function storage(): Storage | null {
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Clave de persistencia de un recurso de jugador. Incluye siempre el
 * accountId: dos cuentas jamás comparten clave ni se leen entre sí.
 */
export function playerCacheKey(accountId: number, resource: string): string | null {
  if (!Number.isInteger(accountId) || accountId <= 0) return null;
  return `dotascope_player_v2:${accountId}:${resource}`;
}

export function globalCacheKey(resource: string): string {
  return `dotascope_global_v2:${resource}`;
}

export function readPersisted<T>(key: string | null, expectedAccountId: number | null): PersistedEntry<T> | null {
  if (!key) return null;
  const ls = storage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedEntry<T>;
    if (!parsed || parsed.v !== 2 || typeof parsed.fetchedAt !== 'number'
      || typeof parsed.expiresAt !== 'number' || typeof parsed.staleUntil !== 'number'
      || !('data' in parsed)) {
      return null;
    }
    // Aislamiento: si el payload no es de la cuenta de la clave, no se sirve.
    if (parsed.accountId !== expectedAccountId) {
      try { ls.removeItem(key); } catch { /* noop */ }
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writePersisted<T>(key: string | null, entry: PersistedEntry<T>): boolean {
  if (!key) return false;
  const ls = storage();
  if (!ls) return false;
  try {
    ls.setItem(key, JSON.stringify(entry));
    return true;
  } catch {
    // Cuota llena: la caché en memoria sigue funcionando; no romper la app.
    return false;
  }
}

export function removePersisted(key: string | null): void {
  if (!key) return;
  try { storage()?.removeItem(key); } catch { /* noop */ }
}

/**
 * Borra TODOS los recursos persistidos de una cuenta y devuelve las claves
 * eliminadas. El prefijo incluye el accountId completo seguido de ':', así
 * que la cuenta 123 jamás borra claves de la 1234 (ni al revés).
 * `keepResources` conserva recursos concretos (p. ej. el perfil cuando solo
 * se invalidan los dependientes). Nunca toca datos globales ni de otra cuenta.
 */
export function removePersistedForAccount(
  accountId: number,
  keepResources?: ReadonlySet<string>
): string[] {
  if (!Number.isInteger(accountId) || accountId <= 0) return [];
  const ls = storage();
  if (!ls || typeof ls.key !== 'function' || typeof ls.length !== 'number') return [];
  const prefix = `dotascope_player_v2:${accountId}:`;
  const removed: string[] = [];
  try {
    const keys: string[] = [];
    for (let i = 0; i < ls.length; i++) {
      const key = ls.key(i);
      if (key) keys.push(key);
    }
    for (const key of keys) {
      if (!key.startsWith(prefix)) continue;
      const resource = key.slice(prefix.length);
      if (keepResources?.has(resource)) continue;
      try { ls.removeItem(key); removed.push(key); } catch { /* noop */ }
    }
  } catch { /* storage no disponible: la memoria ya se invalidó aparte */ }
  return removed;
}

// ─── Constantes globales: una copia, un reloj ────────────────────────────────

export const UNIFIED_CONSTANTS_KEY = 'dotascope_constants_unified_v2';
export const CONSTANTS_TTL_MS = 24 * 60 * 60_000;
export const CONSTANTS_STALE_MS = 7 * 24 * 60 * 60_000;

export type ConstantPart =
  | 'heroes' | 'items' | 'abilities' | 'hero_abilities'
  | 'item_ids' | 'patch' | 'hero_lore' | 'ability_ids';

interface UnifiedConstants {
  v: 2;
  fetchedAt: number;   // reloj único de todo el almacén
  expiresAt: number;
  staleUntil: number;
  parts: Partial<Record<ConstantPart, unknown>>;
}

function readUnified(): UnifiedConstants | null {
  const ls = storage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(UNIFIED_CONSTANTS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UnifiedConstants;
    if (!parsed || parsed.v !== 2 || typeof parsed.fetchedAt !== 'number' || !parsed.parts) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeUnified(store: UnifiedConstants): boolean {
  const ls = storage();
  if (!ls) return false;
  try {
    ls.setItem(UNIFIED_CONSTANTS_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export interface ConstantHit<T> {
  data: T;
  fetchedAt: number;
  expiresAt: number;
  staleUntil: number;
  stale: boolean;
}

export function readUnifiedConstant<T>(part: ConstantPart, nowMs: number): ConstantHit<T> | null {
  migrateLegacyConstants(nowMs);
  const store = readUnified();
  if (!store || !(part in store.parts)) return null;
  return {
    data: store.parts[part] as T,
    fetchedAt: store.fetchedAt,
    expiresAt: store.expiresAt,
    staleUntil: store.staleUntil,
    stale: nowMs >= store.expiresAt,
  };
}

/**
 * Guarda una parte. El reloj es único: si el almacén estaba vigente, añadir
 * una parte no alarga la expiración de las demás; si estaba vencido, la
 * parte recién obtenida reinicia el reloj de todo el almacén (las
 * constantes cambian juntas con cada parche).
 */
export function writeUnifiedConstant(part: ConstantPart, data: unknown, nowMs: number): void {
  const existing = readUnified();
  if (existing && nowMs < existing.expiresAt) {
    existing.parts[part] = data;
    writeUnified(existing);
    return;
  }
  const store: UnifiedConstants = {
    v: 2,
    fetchedAt: nowMs,
    expiresAt: nowMs + CONSTANTS_TTL_MS,
    staleUntil: nowMs + CONSTANTS_TTL_MS + CONSTANTS_STALE_MS,
    parts: { ...(existing?.parts ?? {}), [part]: data },
  };
  writeUnified(store);
}

export function getUnifiedConstantsMeta(): { fetchedAt: number; expiresAt: number; parts: ConstantPart[] } | null {
  const store = readUnified();
  if (!store) return null;
  return {
    fetchedAt: store.fetchedAt,
    expiresAt: store.expiresAt,
    parts: Object.keys(store.parts) as ConstantPart[],
  };
}

// Copias locales legadas (las tres que A1 unifica). Se importan una vez a la
// copia unificada conservando su timestamp real y se borran; nunca se les
// pone fecha nueva a datos viejos.
const LEGACY_CONSTANT_KEYS: Array<{ key: string; parts: (parsed: any) => Array<[ConstantPart, unknown, number]> }> = [
  {
    key: 'dotascope_constants_cache_v1',
    parts: (p) => [
      ...(p?.heroes ? [['heroes', p.heroes, p.timestamp] as [ConstantPart, unknown, number]] : []),
      ...(p?.items ? [['items', p.items, p.timestamp] as [ConstantPart, unknown, number]] : []),
    ],
  },
  {
    key: 'dotascope_items_database_cache_v3',
    parts: (p) => (p?.items ? [['items', p.items, p.timestamp] as [ConstantPart, unknown, number]] : []),
  },
  ...(['heroes_constants', 'abilities_constants', 'hero_abilities_constants', 'items_constants', 'item_ids_constants'] as const).map((suffix) => ({
    key: `dotascope_encyclopedia_${suffix}`,
    parts: (p: any): Array<[ConstantPart, unknown, number]> => {
      if (!p || !('data' in p)) return [];
      const part = suffix.replace('_constants', '') as ConstantPart;
      return [[part, p.data, p.timestamp]];
    },
  })),
];

let legacyMigrated = false;
export function migrateLegacyConstants(nowMs: number): void {
  if (legacyMigrated) return;
  const ls = storage();
  if (!ls) return;
  legacyMigrated = true;
  try {
    const found: Array<[ConstantPart, unknown, number]> = [];
    const legacyKeysPresent: string[] = [];
    for (const legacy of LEGACY_CONSTANT_KEYS) {
      const raw = ls.getItem(legacy.key);
      if (!raw) continue;
      legacyKeysPresent.push(legacy.key);
      try {
        for (const entry of legacy.parts(JSON.parse(raw))) {
          if (typeof entry[2] === 'number') found.push(entry);
        }
      } catch { /* copia corrupta: se borra igual */ }
    }
    if (legacyKeysPresent.length === 0) return;

    const existing = readUnified();
    // Por parte gana la copia legada más reciente; el reloj único arranca en
    // el timestamp más antiguo de lo importado (nunca se rejuvenece un dato).
    const byPart = new Map<ConstantPart, [unknown, number]>();
    for (const [part, data, ts] of found) {
      const prev = byPart.get(part);
      if (!prev || ts > prev[1]) byPart.set(part, [data, ts]);
    }
    let persisted = true;
    if (byPart.size > 0 && !existing) {
      const oldest = Math.min(...[...byPart.values()].map(([, ts]) => ts));
      const parts: Partial<Record<ConstantPart, unknown>> = {};
      for (const [part, [data]] of byPart) parts[part] = data;
      persisted = writeUnified({
        v: 2,
        fetchedAt: oldest,
        expiresAt: oldest + CONSTANTS_TTL_MS,
        staleUntil: oldest + CONSTANTS_TTL_MS + CONSTANTS_STALE_MS,
        parts,
      });
    } else if (byPart.size > 0 && existing) {
      for (const [part, [data]] of byPart) {
        if (!(part in existing.parts)) existing.parts[part] = data;
      }
      persisted = writeUnified(existing);
    }
    // Solo se borran las copias legadas si la unificada quedó guardada
    // (o si no había nada aprovechable); si no, quedan como respaldo offline.
    if (persisted) {
      for (const key of legacyKeysPresent) {
        try { ls.removeItem(key); } catch { /* noop */ }
      }
    }
    void nowMs;
  } catch {
    /* migración best-effort */
  }
}

/** Solo tests: permite re-ejecutar la migración con otro localStorage. */
export function resetLegacyMigrationForTests(): void {
  legacyMigrated = false;
}

// ─── Metadatos de lo servido ─────────────────────────────────────────────────

export interface ServedMeta {
  fetchedAt: number;
  stale: boolean;
  source: 'network' | 'memory' | 'persisted' | 'stale-swr' | 'offline-fallback';
}

const servedMeta = new Map<string, ServedMeta>();

export function setServedMeta(key: string, meta: ServedMeta): void {
  servedMeta.set(key, meta);
  if (servedMeta.size > 300) {
    const oldest = servedMeta.keys().next().value;
    if (oldest) servedMeta.delete(oldest);
  }
}

/** Cuándo se obtuvo de verdad el último dato servido para esta clave. */
export function getServedMeta(key: string): ServedMeta | null {
  return servedMeta.get(key) ?? null;
}

export function clearServedMeta(): void {
  servedMeta.clear();
}

export function deleteServedMeta(key: string): void {
  servedMeta.delete(key);
}
