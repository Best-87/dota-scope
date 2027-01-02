import type { StratzMatch } from '../utils/stratzSnapshot';

/**
 * STRATZ en tiempo real, uso personal (BYOK).
 * El token lo introduce el usuario en Más y vive solo en localStorage
 * de su dispositivo: nunca en el repo, el bundle ni un servidor.
 * La app llama directo a api.stratz.com desde su IP (el token gratuito
 * admite 2 IPs/15 min; un servidor con IPs rotativas daría 403).
 * Sin token o con error, la UI cae al snapshot fechado / OpenDota.
 */

export const STRATZ_TOKEN_KEY = 'dotascope_stratz_token_v1';
const CACHE_PREFIX = 'dotascope_stratz_live_v3:';
export const STRATZ_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const STRATZ_TOKEN_EVENT = 'dotascope-stratz-token-changed';

/** Cuentas del clan para detectar dúos en vivo. */
export const CLAN_ACCOUNT_IDS = ['1242630127', '1697509855', '647960812'];

export function getStratzToken(): string {
  try {
    return (localStorage.getItem(STRATZ_TOKEN_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveStratzToken(token: string): void {
  try {
    const t = token.trim();
    if (t) localStorage.setItem(STRATZ_TOKEN_KEY, t);
    else localStorage.removeItem(STRATZ_TOKEN_KEY);
    window.dispatchEvent(new Event(STRATZ_TOKEN_EVENT));
  } catch {
    /* noop */
  }
}

export function clearStratzToken(): void {
  saveStratzToken('');
}

export interface StratzGuild {
  id: number;
  name: string | null;
  tag: string | null;
  memberCount: number | null;
  rank: number | null;
}

export interface StratzLiveData {
  fetchedAt: number;
  guildId: number | null;
  guild?: StratzGuild | null;
  matches: StratzMatch[];
}

interface RawPlayer {
  steamAccountId: number;
  heroId: number;
  position: string | null;
  lane: string | null;
  isRadiant: boolean;
}
interface RawMatch {
  id: number;
  startDateTime: number;
  didRadiantWin: boolean;
  bracket?: number | null;
  players: RawPlayer[];
}

export function parsePosition(value: string | null | undefined): number | null {
  const m = /^POSITION_([1-5])$/.exec(value || '');
  return m ? Number(m[1]) : null;
}

/** Convierte la respuesta GraphQL cruda al formato de la tarjeta. */
export function parseStratzMatches(
  raw: RawMatch[],
  accountId: number,
  clanIds: string[] = CLAN_ACCOUNT_IDS,
): StratzMatch[] {
  const out: StratzMatch[] = [];
  for (const match of raw || []) {
    const me = (match.players || []).find((p) => p.steamAccountId === accountId);
    if (!me) continue;
    const mates = (match.players || [])
      .filter(
        (p) =>
          p.steamAccountId !== accountId &&
          p.isRadiant === me.isRadiant &&
          clanIds.includes(String(p.steamAccountId)),
      )
      .map((p) => String(p.steamAccountId));
    out.push({
      matchId: match.id,
      start: match.startDateTime,
      win: me.isRadiant === match.didRadiantWin,
      heroId: me.heroId,
      position: parsePosition(me.position),
      lane: me.lane ?? null,
      mates,
      bracket: match.bracket ?? null,
      players: (match.players || []).map((p) => ({
        accountId: p.steamAccountId,
        heroId: p.heroId,
        position: parsePosition(p.position),
        lane: p.lane ?? null,
        isRadiant: p.isRadiant,
      })),
    });
  }
  return out;
}

export function buildStratzQuery(accountId: number, take = 100): string {
  const id = Math.trunc(accountId);
  const n = Math.min(100, Math.max(1, Math.trunc(take)));
  return `{ player(steamAccountId: ${id}) { guildMember { guildId } matches(request: { take: ${n} }) { id startDateTime didRadiantWin bracket players { steamAccountId heroId position lane isRadiant } } } }`;
}

export function readStratzCache(accountId: number): StratzLiveData | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + accountId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StratzLiveData;
    if (!parsed || !Array.isArray(parsed.matches) || typeof parsed.fetchedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStratzCache(accountId: number, data: StratzLiveData): void {
  try {
    localStorage.setItem(CACHE_PREFIX + accountId, JSON.stringify(data));
  } catch {
    /* best-effort */
  }
}

export class StratzLiveError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Una sola llamada GraphQL por cuenta, cacheada 6 h en el dispositivo.
 * force=true salta la caché (botón Actualizar de la tarjeta).
 */
export async function fetchStratzLive(
  accountId: number,
  opts: { force?: boolean; fetchFn?: typeof fetch; now?: number } = {},
): Promise<StratzLiveData> {
  const token = getStratzToken();
  if (!token) throw new StratzLiveError(0, 'Sin token STRATZ en este dispositivo');
  const now = opts.now ?? Date.now();
  if (!opts.force) {
    const cached = readStratzCache(accountId);
    if (cached && now - cached.fetchedAt < STRATZ_CACHE_TTL_MS) return cached;
  }
  const doFetch = opts.fetchFn ?? fetch;
  const res = await doFetch('https://api.stratz.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'STRATZ_API',
    },
    body: JSON.stringify({ query: buildStratzQuery(accountId) }),
  });
  if (!res.ok) {
    throw new StratzLiveError(
      res.status,
      res.status === 403
        ? 'STRATZ limitó por IP (2 IPs/15 min); prueba en unos minutos'
        : res.status === 429
          ? 'STRATZ limitó por ritmo; prueba en unos minutos'
          : `STRATZ respondió ${res.status}`,
    );
  }
  const json = (await res.json()) as {
    data?: { player?: { guildMember?: { guildId?: number } | null; matches?: RawMatch[] } };
    errors?: { message: string }[];
  };
  if (json.errors?.length) throw new StratzLiveError(200, json.errors[0].message);
  const player = json.data?.player;
  const guildId = player?.guildMember?.guildId ?? null;
  let guild: StratzGuild | null = null;
  if (guildId) {
    try {
      const gRes = await doFetch('https://api.stratz.com/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'STRATZ_API',
        },
        body: JSON.stringify({
          query: `{ guild(id: ${Math.trunc(guildId)}) { id name tag memberCount rank } }`,
        }),
      });
      if (gRes.ok) {
        const gJson = (await gRes.json()) as { data?: { guild?: StratzGuild } };
        guild = gJson.data?.guild ?? null;
      }
    } catch {
      guild = null; // el guild es extra; la posición ya llegó
    }
  }
  const data: StratzLiveData = {
    fetchedAt: now,
    guildId,
    guild,
    matches: parseStratzMatches(player?.matches || [], accountId),
  };
  writeStratzCache(accountId, data);
  return data;
}
