import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearOpenDotaCache,
  configureOpenDotaClientForTests,
  directAccessStats,
  directCacheStats,
  getHeroConstants,
  getHeroes,
  getItemConstants,
  getMatch,
  getMatches,
  getPlayer,
  getRecentMatches,
  getServedMeta,
  resetDirectAccessStats,
} from '../src/api/opendota.ts';
import {
  getUnifiedConstantsMeta,
  playerCacheKey,
  resetLegacyMigrationForTests,
} from '../src/utils/directAccess.ts';
import {
  configureParseCoordinatorForTests,
  isWatchingParse,
  resetParseCoordinatorForTests,
  watchParse,
  watchedParseCount,
} from '../src/utils/parseCoordinator.ts';

// A1: acceso directo optimizado. Reloj virtual + localStorage simulado +
// fetch contado: cada assert de red es verificable, nada inventado.

let now = 1_000_000_000;
let store = new Map<string, string>();
const originalFetch = globalThis.fetch;

function setup(handler: (url: string) => Response | Promise<Response>) {
  now = 1_000_000_000;
  store = new Map();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  resetLegacyMigrationForTests();
  resetDirectAccessStats();
  configureOpenDotaClientForTests(
    { minSpacingMs: 1, maxConcurrent: 8, nowFn: () => now, sleepFn: async (ms) => { now += ms; } },
    { nowFn: () => now, sleepFn: async (ms) => { now += ms; }, jitterFn: () => 0, baseBackoffMs: 100 }
  );
  const calls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    calls.push(url);
    return handler(url);
  }) as typeof fetch;
  return calls;
}

const json = (data: unknown, status = 200, headers?: Record<string, string>) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const matchRow = (i: number) => ({
  match_id: 8000 - i, player_slot: 0, radiant_win: true, hero_id: 1,
  start_time: 1_700_000_000 - i * 3600, duration: 1800, version: 21,
  kills: 1, deaths: 1, assists: 1,
});

test('A1 héroes: ventanas todo/30/15 compartidas y persistentes por cuenta', async () => {
  const calls = setup(() => json([{ hero_id: 1, games: 10, win: 6 }]));
  try {
    await Promise.all([getHeroes(111), getHeroes(111, 30), getHeroes(111, 15)]);
    assert.equal(calls.length, 3); // tres ventanas distintas, una vez cada una
    // Consumidores repetidos (Perfil/Picks/Némesis/Héroes) y cambio de ventana
    await getHeroes(111); await getHeroes(111, 30); await getHeroes(111, 15);
    await getHeroes(111, 15); await getHeroes(111);
    assert.equal(calls.length, 3);
    // Cerrar/abrir dentro de la vigencia: persistencia por cuenta, 0 red
    clearOpenDotaCache();
    await getHeroes(111); await getHeroes(111, 30); await getHeroes(111, 15);
    assert.equal(calls.length, 3);
    assert.ok(store.has(playerCacheKey(111, 'heroes:all')!));
    assert.equal(directAccessStats.jugador, 3);
  } finally { globalThis.fetch = originalFetch; }
});

test('A1 aislamiento: dos cuentas nunca comparten ni se leen entre sí', async () => {
  const calls = setup((url) => {
    const id = Number(url.match(/players\/(\d+)/)?.[1]);
    return json([{ hero_id: id, games: 1, win: 1 }]);
  });
  try {
    const a = await getHeroes(111);
    const b = await getHeroes(222);
    assert.equal(a[0].hero_id, 111);
    assert.equal(b[0].hero_id, 222);
    assert.equal(calls.length, 2);
    clearOpenDotaCache(); // reapertura
    assert.equal((await getHeroes(111))[0].hero_id, 111);
    assert.equal((await getHeroes(222))[0].hero_id, 222);
    assert.equal(calls.length, 2); // cada una desde su propia copia
    // Payload manipulado con otra cuenta dentro de la clave: no se sirve
    const key = playerCacheKey(111, 'heroes:all')!;
    const tampered = JSON.parse(store.get(key)!);
    tampered.accountId = 222;
    tampered.data = [{ hero_id: 222, games: 9, win: 9 }];
    store.set(key, JSON.stringify(tampered));
    clearOpenDotaCache();
    assert.equal((await getHeroes(111))[0].hero_id, 111);
    assert.equal(calls.length, 3); // fue a red en vez de servir datos de B
  } finally { globalThis.fetch = originalFetch; }
});

test('A1 lista unificada: 200 sirve a 100/20/recientes/loadMore sin red extra', async () => {
  const calls = setup((url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/recentMatches')) return json(Array.from({ length: 20 }, (_, i) => matchRow(i)));
    const limit = Number(u.searchParams.get('limit') || 20);
    const offset = Number(u.searchParams.get('offset') || 0);
    return json(Array.from({ length: limit }, (_, i) => matchRow(offset + i)));
  });
  try {
    const profile = await getMatches(111, { limit: 200 });
    assert.equal(profile.length, 200);
    assert.equal((await getMatches(111, { limit: 100 })).length, 100);
    assert.equal((await getRecentMatches(111)).length, 20);
    const page2 = await getMatches(111, { limit: 20, offset: 20 });
    assert.equal(page2[0].match_id, 7980);
    assert.equal(calls.length, 1);
    // Reapertura dentro de la vigencia: lista persistida por cuenta
    clearOpenDotaCache();
    assert.equal((await getMatches(111, { limit: 100 })).length, 100);
    assert.equal(calls.length, 1);
    // Poller tras vencer la vigencia: pide fresco y cuenta como poller
    now += 61_000;
    await getRecentMatches(111, { awaitFresh: true, source: 'poller' });
    assert.equal(calls.length, 2);
    assert.equal(directAccessStats.poller, 1);
    // La fusión conserva la cola de 200 tras refrescar recientes
    assert.equal((await getMatches(111, { limit: 200 })).length, 200);
    assert.equal(calls.length, 2);
  } finally { globalThis.fetch = originalFetch; }
});

test('A1 constantes: una copia, un reloj, migración de las tres legadas', async () => {
  const calls = setup((url) =>
    url.includes('/constants/heroes') ? json({ 1: { id: 1, localized_name: 'Anti-Mage' } }) : json({ blink: { id: 1 } }));
  try {
    const legacyTs = now - 60_000;
    store.set('dotascope_constants_cache_v1', JSON.stringify({
      heroes: { 1: { id: 1, localized_name: 'Anti-Mage' } }, items: { blink: { id: 1 } }, timestamp: legacyTs,
    }));
    store.set('dotascope_encyclopedia_heroes_constants', JSON.stringify({
      timestamp: legacyTs, data: { 1: { id: 1, localized_name: 'Anti-Mage' } },
    }));
    store.set('dotascope_items_database_cache_v3', JSON.stringify({
      timestamp: legacyTs, items: { blink: { id: 1 } },
    }));
    const heroes = await getHeroConstants();
    const items = await getItemConstants();
    assert.equal(heroes[1].localized_name, 'Anti-Mage');
    assert.ok(items.blink);
    assert.equal(calls.length, 0); // migradas, sin red
    assert.equal(store.has('dotascope_constants_cache_v1'), false);
    assert.equal(store.has('dotascope_encyclopedia_heroes_constants'), false);
    assert.equal(store.has('dotascope_items_database_cache_v3'), false);
    const meta = getUnifiedConstantsMeta();
    assert.ok(meta);
    assert.equal(meta!.fetchedAt, legacyTs); // nunca se rejuvenece un dato
    assert.equal(meta!.expiresAt, legacyTs + 24 * 3600_000); // un solo reloj
    assert.deepEqual([...meta!.parts].sort(), ['heroes', 'items']);
  } finally { globalThis.fetch = originalFetch; }
});

test('A1 detalle: parseado no se re-solicita; sin parsear TTL corto', async () => {
  const calls = setup((url) => {
    const id = Number(url.split('/').pop());
    return json({ match_id: id, version: id === 9001 ? 0 : 21, players: [] });
  });
  try {
    await getMatch(8000); await getMatch(8000); await getMatch(8000);
    assert.equal(calls.length, 1);
    clearOpenDotaCache(); // reapertura: copia persistida parseada
    await getMatch(8000);
    assert.equal(calls.length, 1);
    // Sin parsear: ticks cada 6 s dentro de 15 s no salen a red
    await getMatch(9001);
    now += 6_000; await getMatch(9001);
    now += 6_000; await getMatch(9001);
    assert.equal(calls.filter((u) => u.includes('9001')).length, 1);
    now += 6_000; await getMatch(9001); // venció el TTL corto
    assert.equal(calls.filter((u) => u.includes('9001')).length, 2);
    assert.equal(directAccessStats.partida, 3);
  } finally { globalThis.fetch = originalFetch; }
});

test('A1 SWR seguro: obsoleto marcado con fecha real y revalidación única', async () => {
  let version = 1;
  const calls = setup(() => json([{ hero_id: version, games: 1, win: 1 }]));
  try {
    await getHeroes(111);
    const fetchedAt = getServedMeta('https://api.opendota.com/api/players/111/heroes')!.fetchedAt;
    now += 6 * 60_000; // venció fresh (5 min), dentro de SWR
    version = 2;
    const stale = await getHeroes(111);
    assert.equal(stale[0].hero_id, 1); // obsoleto al instante
    const meta = getServedMeta('https://api.opendota.com/api/players/111/heroes')!;
    assert.equal(meta.stale, true);
    assert.equal(meta.fetchedAt, fetchedAt); // no se presenta como nuevo
    await flush();
    assert.equal(calls.length, 2); // una revalidación
    const fresh = await getHeroes(111);
    assert.equal(fresh[0].hero_id, 2);
    assert.equal(getServedMeta('https://api.opendota.com/api/players/111/heroes')!.stale, false);
    assert.equal(directCacheStats.staleServed, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('A1 offline/5xx: reintenta con backoff y sirve copia obsoleta marcada', async () => {
  let mode: 'ok' | '500' | 'down' = 'ok';
  const calls = setup(() => {
    if (mode === '500') return json({ error: 'boom' }, 503);
    if (mode === 'down') throw new TypeError('fetch failed');
    return json({ profile: { account_id: 111, personaname: 'A', avatarfull: '' }, rank_tier: 55 });
  });
  try {
    await getPlayer(111);
    now += 20 * 60_000; // venció fresh, dentro de SWR: revalidación fallará
    mode = '500';
    const stale = await getPlayer(111);
    assert.equal(stale.personaname, 'A');
    await flush();
    assert.ok(calls.length >= 3, `5xx debió reintentar (calls=${calls.length})`);
    // Más allá de SWR y sin red: respaldo offline con fecha real
    now += 2 * 60 * 60_000;
    mode = 'down';
    const offline = await getPlayer(111);
    assert.equal(offline.personaname, 'A');
    const meta = getServedMeta('https://api.opendota.com/api/players/111')!;
    assert.equal(meta.stale, true);
    assert.equal(meta.source, 'offline-fallback');
    assert.ok(directCacheStats.offlineFallbacks >= 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('A1 429: backoff, Retry-After y caché negativa sin golpear de nuevo', async () => {
  const calls = setup(() => json({ error: 'rate limit' }, 429, { 'Retry-After': '2' }));
  try {
    await assert.rejects(() => getHeroes(111), /429/);
    const attempts = calls.length;
    assert.ok(attempts >= 2, 'debió reintentar con backoff');
    // Inmediatamente después: caché negativa, 0 peticiones nuevas
    await assert.rejects(() => getHeroes(111), /429/);
    assert.equal(calls.length, attempts);
    assert.ok(directCacheStats.negativeHits >= 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('A1 coordinador de parseo: un vigilante, backoff y aviso una vez', async () => {
  setup(() => json({}));
  const timers: Array<{ fn: () => void; ms: number }> = [];
  let checks = 0;
  let parsedNotifications = 0;
  configureParseCoordinatorForTests({
    fetchMatch: async (matchId) => {
      checks++;
      return { match_id: matchId, version: checks >= 3 ? 21 : 0, players: [] } as any;
    },
    fetchJobStatus: async () => ({ attempts: 1 }),
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length as any; },
    clearTimer: () => {},
  });
  try {
    // Tres consumidores de la misma partida: un solo vigilante
    watchParse(9001, { onParsed: () => parsedNotifications++ });
    watchParse(9001, { onParsed: () => parsedNotifications++ });
    watchParse(9001, { key: 'manual-parse', persistent: true, onParsed: () => parsedNotifications++ });
    // Re-sync de App con la misma clave reemplaza, no duplica
    watchParse(9001, { key: 'manual-parse', persistent: true, onParsed: () => parsedNotifications++ });
    assert.equal(watchedParseCount(), 1);
    assert.equal(timers.length, 1);
    assert.equal(timers[0].ms, 6_000);
    timers.shift()!.fn(); await flush();
    assert.equal(timers[0].ms, 9_000); // backoff x1.5
    timers.shift()!.fn(); await flush();
    assert.equal(timers[0].ms, 13_500);
    timers.shift()!.fn(); await flush();
    assert.equal(checks, 3); // una cadena de peticiones, no tres
    assert.equal(parsedNotifications, 3); // un aviso por suscriptor, sin duplicar el keyed
    assert.equal(isWatchingParse(9001), false);
  } finally {
    resetParseCoordinatorForTests();
    globalThis.fetch = originalFetch;
  }
});
