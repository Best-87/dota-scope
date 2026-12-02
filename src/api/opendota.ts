import type {
  HeroConstant,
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
const MAX_RETRIES = 2;

/**
 * Custom error class for OpenDota API errors.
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

/**
 * Concurrency-limited request pool.
 * Allows up to MAX_CONCURRENT requests in parallel, with a small delay between
 * batches to stay within OpenDota's free-tier rate limits (~60 req/min).
 */
const MAX_CONCURRENT = 5;
const MIN_REQUEST_SPACING_MS = 120;

class RequestPool {
  private active = 0;
  private queue: Array<() => void> = [];
  private lastLaunchAt = 0;

  public enqueue<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const execute = () => {
        const now = Date.now();
        const waitMs = Math.max(0, this.lastLaunchAt + MIN_REQUEST_SPACING_MS - now);
        if (waitMs > 0) {
          setTimeout(execute, waitMs);
          return;
        }
        this.lastLaunchAt = Date.now();
        this.active++;
        fn()
          .then(resolve)
          .catch(reject)
          .finally(() => {
            this.active--;
            if (this.queue.length > 0) {
              const next = this.queue.shift();
              if (next) next();
            }
          });
      };

      if (this.active < MAX_CONCURRENT) {
        execute();
      } else {
        this.queue.push(execute);
      }
    });
  }
}

const requestQueue = new RequestPool();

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

/**
 * Internal fetch wrapper with rate limiting queue, 429 retry handling, and error typing.
 */
async function fetchWithRetry<T>(
  url: string,
  options?: RequestInit,
  attempt: number = 0
): Promise<T> {
  return requestQueue.enqueue(async () => {
    let response: Response;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
      response = await fetch(url, {
        ...options,
        signal: options?.signal || controller.signal,
      });
    } catch (networkError) {
      clearTimeout(timeoutId);
      throw new OpenDotaApiError(
        networkError instanceof Error
          ? networkError.message
          : 'Network request failed',
        0,
        'NetworkError',
        url
      );
    }
    clearTimeout(timeoutId);

    // Handle 429 Rate Limiting
    if (response.status === 429) {
      if (attempt < MAX_RETRIES) {
        let waitMs = Math.pow(2, attempt + 1) * 1000;
        const retryAfterHeader = response.headers.get('Retry-After');
        if (retryAfterHeader) {
          const parsedSeconds = parseInt(retryAfterHeader, 10);
          if (!Number.isNaN(parsedSeconds) && parsedSeconds > 0) {
            waitMs = parsedSeconds * 1000;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        return fetchWithRetry<T>(url, options, attempt + 1);
      }
      throw new OpenDotaApiError(
        'Rate limit exceeded (429 Too Many Requests). Please try again shortly.',
        429,
        'Too Many Requests',
        url
      );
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

      const message =
        typeof errorBody === 'object' && errorBody !== null && 'error' in errorBody
          ? String((errorBody as { error: unknown }).error)
          : `OpenDota API request failed with status ${response.status}: ${response.statusText}`;

      throw new OpenDotaApiError(
        message,
        response.status,
        response.statusText,
        url,
        errorBody
      );
    }

    const data = (await response.json()) as T;
    return data;
  });
}

// In-memory caches for static constant data
let heroConstantsCache: Record<number, HeroConstant> | null = null;
let itemConstantsCache: Record<string, ItemConstant> | null = null;

/**
 * Searches for players by persona name or vanity query.
 */
export async function searchPlayers(query: string): Promise<SearchResult[]> {
  const qs = buildQueryString({ q: query });
  return fetchWithRetry<SearchResult[]>(`${BASE_URL}/search${qs}`);
}

/**
 * Fetches player profile information.
 */
export async function getPlayer(accountId: number): Promise<Player> {
  const data = await fetchWithRetry<Player>(`${BASE_URL}/players/${accountId}`);
  return {
    ...data,
    account_id: data.profile?.account_id ?? data.account_id ?? accountId,
    personaname: data.profile?.personaname ?? data.personaname ?? '',
    avatarfull: data.profile?.avatarfull ?? data.avatarfull ?? '',
  };
}

/**
 * Fetches win/loss summary for a player.
 */
export async function getWinLoss(
  accountId: number,
  params?: MatchQueryParams
): Promise<WinLoss> {
  const qs = buildQueryString(params as Record<string, unknown>);
  return fetchWithRetry<WinLoss>(`${BASE_URL}/players/${accountId}/wl${qs}`);
}

/**
 * Fetches recent matches for a player (up to 20 matches).
 */
export async function getRecentMatches(
  accountId: number
): Promise<RecentMatch[]> {
  return fetchWithRetry<RecentMatch[]>(
    `${BASE_URL}/players/${accountId}/recentMatches`
  );
}

/**
 * Fetches matches for a player with optional filters.
 */
export async function getMatches(
  accountId: number,
  params?: MatchQueryParams
): Promise<RecentMatch[]> {
  const qs = buildQueryString(params as Record<string, unknown>);
  return fetchWithRetry<RecentMatch[]>(
    `${BASE_URL}/players/${accountId}/matches${qs}`
  );
}

/**
 * Fetches hero performance stats for a player.
 */
export async function getHeroes(accountId: number, dateDays?: number): Promise<HeroStats[]> {
  const qs = dateDays ? `?date=${dateDays}` : '';
  return fetchWithRetry<HeroStats[]>(
    `${BASE_URL}/players/${accountId}/heroes${qs}`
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
    `${BASE_URL}/players/${accountId}/totals${qs}`
  );
}

/**
 * Fetches match count breakdowns by category (game mode, lane, lobby type, etc.).
 * @param accountId  - OpenDota account ID.
 * @param params     - Optional filters: `limit` (number of recent matches) or `date` (days ago).
 */
export async function getCounts(
  accountId: number,
  params?: { limit?: number; date?: number }
): Promise<PlayerCount> {
  const qs = buildQueryString(params);
  return fetchWithRetry<PlayerCount>(
    `${BASE_URL}/players/${accountId}/counts${qs}`
  );
}

/**
 * Fetches player hero rankings.
 */
export async function getRankings(accountId: number): Promise<HeroRanking[]> {
  return fetchWithRetry<HeroRanking[]>(
    `${BASE_URL}/players/${accountId}/rankings`
  );
}

/**
 * Fetches player ward placement heatmap coordinates.
 */
export async function getWardMap(accountId: number): Promise<WardMap> {
  return fetchWithRetry<WardMap>(
    `${BASE_URL}/players/${accountId}/wardmap`
  );
}

/**
 * Fetches full details for a specific match.
 */
export async function getMatch(matchId: number): Promise<MatchDetail> {
  return fetchWithRetry<MatchDetail>(`${BASE_URL}/matches/${matchId}`);
}

/**
 * Requests OpenDota to parse a match replay.
 */
export async function requestParse(
  matchId: number
): Promise<ParseResponse> {
  return fetchWithRetry<ParseResponse>(`${BASE_URL}/request/${matchId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

/**
 * Fetches hero constants. Caches result in memory.
 */
export async function getHeroConstants(): Promise<Record<number, HeroConstant>> {
  if (heroConstantsCache) {
    return heroConstantsCache;
  }

  const raw = await fetchWithRetry<Record<string, HeroConstant>>(
    `${BASE_URL}/constants/heroes`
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
    `${BASE_URL}/constants/items`
  );

  itemConstantsCache = data;
  return data;
}

const heroMatchupsCache = new Map<number, { hero_id: number; games_played: number; wins: number }[]>();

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
    `${BASE_URL}/heroes/${heroId}/matchups`
  );

  heroMatchupsCache.set(heroId, data);
  return data;
}

const heroItemPopularityCache = new Map<number, import('./types').HeroItemPopularity>();

/**
 * Fetches popular items per game stage from OpenDota (/heroes/{hero_id}/itemPopularity).
 * Caches results in memory per heroId.
 */
export async function getHeroItemPopularity(
  heroId: number
): Promise<import('./types').HeroItemPopularity> {
  const cached = heroItemPopularityCache.get(heroId);
  if (cached) {
    return cached;
  }

  const data = await fetchWithRetry<import('./types').HeroItemPopularity>(
    `${BASE_URL}/heroes/${heroId}/itemPopularity`
  );

  heroItemPopularityCache.set(heroId, data);
  return data;
}

