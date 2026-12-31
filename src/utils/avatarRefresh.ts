// Refresco de avatares: la foto viene de OpenDota (profile.avatarfull) y
// OpenDota solo la actualiza desde Steam cuando se le pide el POST
// /players/{id}/refresh. Este módulo concentra las reglas puras y
// testeables para no quemar llamadas:
// - Límite de frecuencia del POST por cuenta (persistido + memoria).
// - TTL de los avatares pro de Buscar (antes: sin caducidad, foto eterna).
// - TTL de la foto guardada en el historial de perfiles.
// La navegación normal no pide nada extra: solo se refresca lo vencido.

/** Mínimo entre dos POST /refresh a OpenDota para la misma cuenta. */
export const OPENDOTA_REFRESH_MIN_INTERVAL_MS = 10 * 60_000;
/** Caducidad de la foto cacheada de los jugadores pro en Buscar. */
export const PRO_AVATAR_TTL_MS = 24 * 60 * 60_000;
/** Caducidad de la foto guardada en el historial de perfiles. */
export const HISTORY_AVATAR_TTL_MS = 24 * 60 * 60_000;

function storage(): Storage | null {
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

// ─── Límite de frecuencia del POST /refresh, por cuenta ─────────────────────

export const REFRESH_POST_STORAGE_KEY = 'dotascope_opendota_refresh_v1';

// Respaldo en memoria: el límite vale aunque el storage falle o se limpie
// a mitad de sesión.
const lastRefreshPostMemory = new Map<number, number>();

export function shouldPostOpenDotaRefresh(
  lastPostedAt: number | null | undefined,
  nowMs: number,
  minIntervalMs: number = OPENDOTA_REFRESH_MIN_INTERVAL_MS
): boolean {
  if (!lastPostedAt || !Number.isFinite(lastPostedAt)) return true;
  return nowMs - lastPostedAt >= minIntervalMs;
}

function readRefreshPostRecord(): Record<string, number> {
  try {
    const raw = storage()?.getItem(REFRESH_POST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/** Último POST /refresh de ESA cuenta (nunca el de otra). */
export function readLastRefreshPostAt(accountId: number): number | null {
  const fromMemory = lastRefreshPostMemory.get(accountId);
  const fromStorage = readRefreshPostRecord()[String(accountId)];
  const candidates = [fromMemory, fromStorage].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  );
  return candidates.length ? Math.max(...candidates) : null;
}

/**
 * Registra el intento de POST de una cuenta. Se marca al intentarlo (no
 * solo si sale bien): si OpenDota responde 429/5xx, tampoco se le golpea
 * de nuevo hasta que pase el intervalo. Las marcas vencidas se podan.
 */
export function markRefreshPostAt(accountId: number, nowMs: number): void {
  lastRefreshPostMemory.set(accountId, nowMs);
  try {
    const record = readRefreshPostRecord();
    record[String(accountId)] = nowMs;
    for (const [k, v] of Object.entries(record)) {
      if (nowMs - v >= OPENDOTA_REFRESH_MIN_INTERVAL_MS && k !== String(accountId)) {
        delete record[k];
      }
    }
    storage()?.setItem(REFRESH_POST_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Sin storage queda el respaldo en memoria de la sesión.
  }
}

export function resetAvatarRefreshStateForTests(): void {
  lastRefreshPostMemory.clear();
  identityMemory.clear();
}

// ─── Identidad Steam (nombre/foto) como respaldo ───────────────────────────
// Demostrado 2026-12-31 (cuenta 647960812): Steam ya tenía el nombre nuevo
// ("Puesto a dedo") y OpenDota el viejo ("@B3st87"); el POST /refresh vía
// proxy devolvía 502 upstreamStatus 429 (cuota de la IP compartida de
// Cloudflare agotada), así que refrescar no cambiaba nada y el nombre viejo
// quedaba cacheado como fresco. El Worker lee la identidad pública de Steam
// del lado servidor y la app la guarda por cuenta: manda sobre el dato viejo
// de OpenDota hasta que OpenDota propague o venza el respaldo.
export const STEAM_IDENTITY_STORAGE_KEY = 'dotascope_steam_identity_v1';
export const STEAM_IDENTITY_TTL_MS = 7 * 24 * 60 * 60_000;

export interface SteamIdentity {
  personaname: string;
  avatarfull: string;
  fetchedAt: number;
}

const identityMemory = new Map<number, SteamIdentity>();

function readIdentityRecord(): Record<string, SteamIdentity> {
  try {
    const raw = storage()?.getItem(STEAM_IDENTITY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, SteamIdentity> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const e = v as SteamIdentity;
      if (e && typeof e.personaname === 'string' && typeof e.fetchedAt === 'number') {
        out[k] = { personaname: e.personaname, avatarfull: typeof e.avatarfull === 'string' ? e.avatarfull : '', fetchedAt: e.fetchedAt };
      }
    }
    return out;
  } catch { return {}; }
}

export function saveSteamIdentity(accountId: number, identity: SteamIdentity): void {
  identityMemory.set(accountId, identity);
  try {
    const record = readIdentityRecord();
    record[String(accountId)] = identity;
    for (const [k, v] of Object.entries(record)) {
      if (identity.fetchedAt - v.fetchedAt >= STEAM_IDENTITY_TTL_MS && k !== String(accountId)) delete record[k];
    }
    storage()?.setItem(STEAM_IDENTITY_STORAGE_KEY, JSON.stringify(record));
  } catch { /* memoria de sesión */ }
}

export function readSteamIdentity(accountId: number, nowMs: number): SteamIdentity | null {
  const candidates = [identityMemory.get(accountId), readIdentityRecord()[String(accountId)]]
    .filter((v): v is SteamIdentity => !!v && typeof v.fetchedAt === 'number');
  if (!candidates.length) return null;
  const latest = candidates.reduce((a, b) => (b.fetchedAt > a.fetchedAt ? b : a));
  return nowMs - latest.fetchedAt < STEAM_IDENTITY_TTL_MS ? latest : null;
}

// ─── Avatares pro de Buscar, con caducidad ──────────────────────────────────

export const PRO_AVATAR_CACHE_KEY = 'dotascope_pro_avatars_v1';

export interface ProAvatarEntry {
  url: string;
  /** Cuándo se obtuvo de la red de verdad; 0 = formato viejo sin fecha. */
  fetchedAt: number;
}

/**
 * Parsea la caché de avatares pro. El formato v1 original era
 * {id: url} sin fecha: esas fotos se tratan como vencidas (fetchedAt 0)
 * para refrescarlas una vez y guardarlas ya con fecha.
 */
export function parseProAvatars(raw: string | null): Record<number, ProAvatarEntry> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<number, ProAvatarEntry> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const id = Number(k);
      if (!Number.isInteger(id) || id <= 0) continue;
      if (typeof v === 'string' && v) {
        out[id] = { url: v, fetchedAt: 0 };
      } else if (
        v && typeof v === 'object'
        && typeof (v as ProAvatarEntry).url === 'string' && (v as ProAvatarEntry).url
      ) {
        const fetchedAt = (v as ProAvatarEntry).fetchedAt;
        out[id] = {
          url: (v as ProAvatarEntry).url,
          fetchedAt: typeof fetchedAt === 'number' && Number.isFinite(fetchedAt) ? fetchedAt : 0,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function loadProAvatars(): Record<number, ProAvatarEntry> {
  try {
    return parseProAvatars(storage()?.getItem(PRO_AVATAR_CACHE_KEY) ?? null);
  } catch {
    return {};
  }
}

export function saveProAvatars(cache: Record<number, ProAvatarEntry>): void {
  try {
    storage()?.setItem(PRO_AVATAR_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Cuota llena: la foto sigue en memoria durante la sesión.
  }
}

export function proAvatarNeedsRefresh(
  entry: ProAvatarEntry | undefined,
  nowMs: number,
  ttlMs: number = PRO_AVATAR_TTL_MS
): boolean {
  if (!entry || !entry.url) return true;
  return nowMs - entry.fetchedAt >= ttlMs;
}

/** Ids pro cuya foto falta o venció; los vigentes no piden red. */
export function staleProAvatarIds(
  ids: number[],
  cache: Record<number, ProAvatarEntry>,
  nowMs: number
): number[] {
  return ids.filter((id) => proAvatarNeedsRefresh(cache[id], nowMs));
}

// ─── Historial de perfiles: foto con caducidad ──────────────────────────────

export interface HistoryAvatarLike {
  accountId: number;
  lastSeen: number;
  /** Cuándo se refrescó la foto por última vez; manda sobre lastSeen. */
  avatarUpdatedAt?: number;
}

export function historyAvatarNeedsRefresh(
  entry: HistoryAvatarLike,
  nowMs: number,
  ttlMs: number = HISTORY_AVATAR_TTL_MS
): boolean {
  const base = entry.avatarUpdatedAt ?? entry.lastSeen;
  if (!base || !Number.isFinite(base)) return true;
  return nowMs - base >= ttlMs;
}

/**
 * Cuentas del historial con la foto vencida. `excludeAccountId` deja fuera
 * la cuenta en pantalla: esa ya se carga por la ruta normal del perfil.
 */
export function staleHistoryAccountIds(
  entries: HistoryAvatarLike[],
  nowMs: number,
  excludeAccountId?: number | null
): number[] {
  return entries
    .filter((e) => e.accountId !== excludeAccountId && historyAvatarNeedsRefresh(e, nowMs))
    .map((e) => e.accountId);
}
