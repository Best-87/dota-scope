import type { MatchDetail, RecentMatch } from '../api/types';

export const MATCH_CACHE_KEY = 'dotascope_match_cache_v1';
export const MATCH_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOCAL_CACHE_MAX = 8;
const IDB_NAME = 'dotascope_cache_db';
const IDB_VERSION = 1;
const STORE_MATCHES = 'matches';
const STORE_PLAYER_LISTS = 'player_lists';
const IDB_MAX_MATCHES = 80;

export interface CachedMatchRecord {
  match_id: number;
  data: MatchDetail;
  savedAt: number;
  isParsed: boolean;
}

export interface CachedPlayerListRecord {
  accountId: number;
  matches: RecentMatch[];
  savedAt: number;
}

interface LocalMatchCacheStore {
  order: number[];
  items: Record<string, { data: MatchDetail; savedAt: number }>;
}

function readLocalStore(): LocalMatchCacheStore {
  if (typeof localStorage === 'undefined') return { order: [], items: {} };
  try {
    const raw = localStorage.getItem(MATCH_CACHE_KEY);
    if (!raw) return { order: [], items: {} };
    const parsed = JSON.parse(raw) as LocalMatchCacheStore;
    if (!Array.isArray(parsed?.order) || !parsed?.items) return { order: [], items: {} };
    return parsed;
  } catch {
    return { order: [], items: {} };
  }
}

export function getLocalCachedMatch(
  id: number,
  nowMs = Date.now(),
  requireParsed = true
): { data: MatchDetail; savedAt: number } | null {
  const store = readLocalStore();
  const entry = store.items[String(id)];
  if (!entry) return null;
  if (nowMs - entry.savedAt > MATCH_CACHE_TTL_MS) return null;
  const isParsed = typeof entry.data?.version === 'number' && entry.data.version > 0;
  if (requireParsed && !isParsed) return null;
  return entry;
}

export function saveLocalCachedMatch(data: MatchDetail, nowMs = Date.now()): void {
  if (!data?.match_id || typeof localStorage === 'undefined') return;
  if (typeof data.version !== 'number' || data.version <= 0) return;

  try {
    const store = readLocalStore();
    const key = String(data.match_id);
    store.order = store.order.filter((x) => x !== data.match_id);
    store.order.push(data.match_id);
    store.items[key] = { data, savedAt: nowMs };

    while (store.order.length > LOCAL_CACHE_MAX) {
      const oldest = store.order.shift();
      if (oldest !== undefined) {
        delete store.items[String(oldest)];
      }
    }

    localStorage.setItem(MATCH_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Ignorar errores de cuota de almacenamiento
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_MATCHES)) {
          const store = db.createObjectStore(STORE_MATCHES, { keyPath: 'match_id' });
          store.createIndex('savedAt', 'savedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_PLAYER_LISTS)) {
          db.createObjectStore(STORE_PLAYER_LISTS, { keyPath: 'accountId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function getCachedMatchFromDb(
  id: number,
  options?: { requireParsed?: boolean; nowMs?: number }
): Promise<{ data: MatchDetail; savedAt: number; source: 'indexeddb' | 'localstorage' } | null> {
  const requireParsed = options?.requireParsed ?? true;
  const nowMs = options?.nowMs ?? Date.now();

  const db = await openCacheDb();
  if (db) {
    try {
      const rec = await new Promise<CachedMatchRecord | undefined>((resolve) => {
        const tx = db.transaction(STORE_MATCHES, 'readonly');
        const store = tx.objectStore(STORE_MATCHES);
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result as CachedMatchRecord | undefined);
        req.onerror = () => resolve(undefined);
      });

      if (rec && nowMs - rec.savedAt <= MATCH_CACHE_TTL_MS) {
        if (!requireParsed || rec.isParsed) {
          return { data: rec.data, savedAt: rec.savedAt, source: 'indexeddb' };
        }
      }
    } catch {
      // Continuar al fallback de localStorage
    }
  }

  const localEntry = getLocalCachedMatch(id, nowMs, requireParsed);
  if (localEntry) {
    return { ...localEntry, source: 'localstorage' };
  }
  return null;
}

export async function saveCachedMatchToDb(
  data: MatchDetail,
  nowMs = Date.now()
): Promise<void> {
  if (!data?.match_id) return;
  const isParsed = typeof data.version === 'number' && data.version > 0;

  if (isParsed) {
    saveLocalCachedMatch(data, nowMs);
  }

  const db = await openCacheDb();
  if (!db) return;

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MATCHES, 'readwrite');
      const store = tx.objectStore(STORE_MATCHES);
      const record: CachedMatchRecord = {
        match_id: data.match_id,
        data,
        savedAt: nowMs,
        isParsed,
      };
      store.put(record);

      // Podar entradas antiguas o expiradas si supera IDB_MAX_MATCHES
      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const all = (allReq.result as CachedMatchRecord[]) || [];
        const expired = all.filter((r) => nowMs - r.savedAt > MATCH_CACHE_TTL_MS);
        for (const e of expired) {
          store.delete(e.match_id);
        }
        const active = all
          .filter((r) => nowMs - r.savedAt <= MATCH_CACHE_TTL_MS)
          .sort((a, b) => a.savedAt - b.savedAt);
        while (active.length > IDB_MAX_MATCHES) {
          const oldest = active.shift();
          if (oldest) store.delete(oldest.match_id);
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignorar errores de IndexedDB
  }
}

export async function getAllCachedMatchesFromDb(
  nowMs = Date.now()
): Promise<MatchDetail[]> {
  const byId = new Map<number, MatchDetail>();

  const db = await openCacheDb();
  if (db) {
    try {
      const recs = await new Promise<CachedMatchRecord[]>((resolve) => {
        const tx = db.transaction(STORE_MATCHES, 'readonly');
        const store = tx.objectStore(STORE_MATCHES);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as CachedMatchRecord[]) || []);
        req.onerror = () => resolve([]);
      });
      for (const rec of recs) {
        if (rec?.data?.match_id && nowMs - rec.savedAt <= MATCH_CACHE_TTL_MS) {
          byId.set(rec.data.match_id, rec.data);
        }
      }
    } catch {
      // Fallback a localStorage
    }
  }

  const localStore = readLocalStore();
  for (const item of Object.values(localStore.items)) {
    if (item?.data?.match_id && nowMs - item.savedAt <= MATCH_CACHE_TTL_MS) {
      if (!byId.has(item.data.match_id)) {
        byId.set(item.data.match_id, item.data);
      }
    }
  }

  return Array.from(byId.values()).sort((a, b) => (b.match_id || 0) - (a.match_id || 0));
}

export async function saveCachedPlayerMatches(
  accountId: number,
  matches: RecentMatch[],
  nowMs = Date.now()
): Promise<void> {
  if (!accountId || !Array.isArray(matches) || matches.length === 0) return;
  const trimmed = matches.slice(0, 50);

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(
        `dotascope_player_recent_${accountId}`,
        JSON.stringify({ accountId, matches: trimmed.slice(0, 20), savedAt: nowMs })
      );
    } catch {
      /* noop */
    }
  }

  const db = await openCacheDb();
  if (!db) return;

  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_PLAYER_LISTS, 'readwrite');
      const store = tx.objectStore(STORE_PLAYER_LISTS);
      store.put({ accountId, matches: trimmed, savedAt: nowMs } satisfies CachedPlayerListRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* noop */
  }
}

export async function getCachedPlayerMatches(
  accountId: number,
  nowMs = Date.now()
): Promise<CachedPlayerListRecord | null> {
  if (!accountId) return null;

  const db = await openCacheDb();
  if (db) {
    try {
      const rec = await new Promise<CachedPlayerListRecord | undefined>((resolve) => {
        const tx = db.transaction(STORE_PLAYER_LISTS, 'readonly');
        const store = tx.objectStore(STORE_PLAYER_LISTS);
        const req = store.get(accountId);
        req.onsuccess = () => resolve(req.result as CachedPlayerListRecord | undefined);
        req.onerror = () => resolve(undefined);
      });
      if (rec && Array.isArray(rec.matches) && nowMs - rec.savedAt <= MATCH_CACHE_TTL_MS) {
        return rec;
      }
    } catch {
      /* noop */
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(`dotascope_player_recent_${accountId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CachedPlayerListRecord;
        if (parsed && Array.isArray(parsed.matches) && nowMs - parsed.savedAt <= MATCH_CACHE_TTL_MS) {
          return parsed;
        }
      }
    } catch {
      /* noop */
    }
  }

  return null;
}
