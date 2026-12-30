import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearOpenDotaCache,
  configureOpenDotaClientForTests,
  getCounts,
  getHeroes,
  getMatch,
  getMatchMeta,
  getMatches,
  getPlayer,
  getRankings,
  getRecentMatches,
  getTotals,
  getWardMap,
  getWinLoss,
  invalidatePlayerCache,
  refreshOpenDotaPlayer,
  resetDirectAccessStats,
} from '../src/api/opendota.ts';
import { playerCacheKey, resetLegacyMigrationForTests } from '../src/utils/directAccess.ts';

// Revisión PR #20: invalidación completa por cuenta, aislamiento exacto
// (123 no toca a 1234), refresco manual perezoso y fallback obsoleto de
// getMatch identificado como tal.

let now = 1_000_000_000;
let store = new Map<string, string>();
const originalFetch = globalThis.fetch;

function setup(handler: (url: string, init?: any) => Response | Promise<Response>) {
  now = 1_000_000_000;
  store = new Map();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  resetLegacyMigrationForTests();
  resetDirectAccessStats();
  clearOpenDotaCache();
  configureOpenDotaClientForTests(
    { minSpacingMs: 1, maxConcurrent: 8, nowFn: () => now, sleepFn: async (ms) => { now += ms; } },
    { nowFn: () => now, sleepFn: async (ms) => { now += ms; }, jitterFn: () => 0, baseBackoffMs: 100 }
  );
  const calls: string[] = [];
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input);
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    return handler(url, init);
  }) as typeof fetch;
  return calls;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

function playerHandler(url: string) {
  const id = Number(url.match(/players\/(\d+)/)?.[1] ?? 0);
  if (url.endsWith('/refresh')) return json({ ok: true });
  if (url.includes('/heroes')) return json([{ hero_id: id, games: 1, win: 1 }]);
  if (url.includes('/wl')) return json({ win: id, lose: 1 });
  if (url.includes('/totals')) return json([{ field: 'kills', n: id, sum: 1 }]);
  if (url.includes('/counts')) return json({ game_mode: {} });
  if (url.includes('/rankings')) return json([{ hero_id: id, score: 1 }]);
  if (url.includes('/wardmap')) return json({ obs: {}, sen: {} });
  if (url.includes('/matches') || url.includes('/recentMatches')) {
    return json([{ match_id: 7000 + id, hero_id: 1, start_time: 1_700_000_000, duration: 1800, version: 21, kills: 1, deaths: 1, assists: 1 }]);
  }
  return json({ profile: { account_id: id, personaname: `P${id}` }, rank_tier: 50 });
}

async function seedAccount(id: number) {
  await getPlayer(id);
  await getHeroes(id); await getHeroes(id, 30);
  await getWinLoss(id);
  await getTotals(id);
  await getCounts(id);
  await getRankings(id);
  await getWardMap(id);
  await getRecentMatches(id);
  await getMatches(id, { hero_id: 5 } as any); // lista filtrada
}

test('invalidación completa: borra memoria y persistencia de todos los recursos de la cuenta', async () => {
  const calls = setup(playerHandler);
  try {
    await seedAccount(123);
    const persistedBefore = [...store.keys()].filter((k) => k.startsWith('dotascope_player_v2:123:'));
    assert.ok(persistedBefore.length >= 9, `recursos persistidos: ${persistedBefore.join(',')}`);
    const callsBefore = calls.length;

    invalidatePlayerCache(123);
    assert.equal(calls.length, callsBefore); // invalidar no pide nada
    assert.deepEqual([...store.keys()].filter((k) => k.startsWith('dotascope_player_v2:123:')), []);

    // Todo se re-pide una vez en su próxima lectura (memoria también limpia)
    await seedAccount(123);
    assert.equal(calls.length - callsBefore, callsBefore);
  } finally { globalThis.fetch = originalFetch; }
});

test('aislamiento al invalidar: 123 no toca a 1234 ni a otra cuenta', async () => {
  const calls = setup(playerHandler);
  try {
    await seedAccount(123);
    await seedAccount(1234);
    const callsBefore = calls.length;

    invalidatePlayerCache(123);
    assert.ok([...store.keys()].some((k) => k.startsWith('dotascope_player_v2:1234:')));
    assert.ok(![...store.keys()].some((k) => k.startsWith('dotascope_player_v2:123:')));

    // 1234 sigue sirviendo de caché: 0 red
    await seedAccount(1234);
    assert.equal(calls.length, callsBefore);
    // 123 sí re-pide
    await getPlayer(123);
    assert.equal(calls.length, callsBefore + 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('refreshOpenDotaPlayer: POST ok invalida todo; POST fallido conserva la caché', async () => {
  let failRefresh = false;
  const calls = setup((url) => {
    if ((url.includes('/refresh-player/') || url.endsWith('/refresh')) && failRefresh) return json({ error: 'boom' }, 500);
    return playerHandler(url);
  });
  try {
    await seedAccount(123);
    await refreshOpenDotaPlayer(123);
    assert.ok(calls.some((c) => c.startsWith('POST') && c.includes('/refresh-player/123')));
    assert.deepEqual([...store.keys()].filter((k) => k.startsWith('dotascope_player_v2:123:')), []);

    await seedAccount(123);
    const callsBefore = calls.length;
    failRefresh = true;
    await assert.rejects(() => refreshOpenDotaPlayer(123));
    assert.ok([...store.keys()].some((k) => k === playerCacheKey(123, 'player')));
    await getPlayer(123); // sigue en caché, sin red nueva de perfil
    assert.equal(calls.filter((c) => c.endsWith('/players/123')).length,
      calls.slice(0, callsBefore).filter((c) => c.endsWith('/players/123')).length);
  } finally { globalThis.fetch = originalFetch; }
});

test('refresco manual de perfil: dependientes se re-piden una vez, lentos esperan TTL', async () => {
  const calls = setup(playerHandler);
  try {
    await seedAccount(123);
    const callsBefore = calls.length;

    await getPlayer(123, true); // refresco manual
    assert.equal(calls.length, callsBefore + 1); // solo el perfil, nada por adelantado

    // Dependientes de partidas: una re-petición cada uno, deduplicada
    await Promise.all([getHeroes(123), getHeroes(123), getWinLoss(123), getRecentMatches(123)]);
    await getTotals(123); await getCounts(123);
    const dependentCalls = calls.slice(callsBefore + 1);
    assert.equal(dependentCalls.filter((c) => c.includes('/heroes')).length, 1);
    assert.equal(dependentCalls.filter((c) => c.includes('/wl')).length, 1);
    assert.equal(dependentCalls.filter((c) => c.includes('/matches') || c.includes('/recentMatches')).length, 1);

    // Lentos: rankings/wardmap siguen en caché
    await getRankings(123); await getWardMap(123);
    assert.equal(calls.filter((c) => c.includes('/rankings')).length, 1);
    assert.equal(calls.filter((c) => c.includes('/wardmap')).length, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('getMatch forzado con fallo: fallback obsoleto identificado, sin rejuvenecer', async () => {
  let fail = false;
  const calls = setup(() => (fail
    ? json({ error: 'down' }, 500)
    : json({ match_id: 4242, version: 21, duration: 1800, players: [] })));
  try {
    const fresh = await getMatch(4242);
    assert.equal(fresh.match_id, 4242);
    const fetchedAt = getMatchMeta(4242)!.fetchedAt;
    assert.equal(getMatchMeta(4242)!.stale, false);

    now += 60_000;
    fail = true;
    const fallback = await getMatch(4242, { force: true });
    assert.equal(fallback.match_id, 4242);
    const meta = getMatchMeta(4242)!;
    assert.equal(meta.stale, true);
    assert.equal(meta.source, 'offline-fallback');
    assert.equal(meta.fetchedAt, fetchedAt); // fecha real, no la del intento
    assert.ok(calls.length > 1); // sí intentó la red antes del fallback
  } finally { globalThis.fetch = originalFetch; }
});
