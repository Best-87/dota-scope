import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error worker JS sin tipos
import { handleRequest, matchRoute } from '../worker-api/src/index.js';
import {
  clearOpenDotaCache,
  configureSharedGlobalApi,
  getHeroStats,
  resetSharedGlobalStats,
  sharedGlobalStats,
} from '../src/api/opendota';

const okJson = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });

test('allowlist: solo rutas globales de la Etapa 1', () => {
  assert.ok(matchRoute('/constants/heroes'));
  assert.ok(matchRoute('/constants/hero_lore'));
  assert.ok(matchRoute('/heroStats'));
  assert.ok(matchRoute('/heroes/1/matchups'));
  assert.ok(matchRoute('/heroes/145/itemPopularity'));
  assert.equal(matchRoute('/players/123'), null);
  assert.equal(matchRoute('/constants/secret'), null);
  assert.equal(matchRoute('/heroes/abc/matchups'), null);
  assert.equal(matchRoute('/proxy'), null);
});

test('worker: TTL constantes 24h+SWR 7d, meta 6h+SWR 24h, sin transformar', async () => {
  const upstream = async () => okJson({ a: 1 });
  const c = await handleRequest(new Request('https://api.test/constants/items?x=1'), upstream);
  assert.equal(c.status, 200);
  assert.match(c.headers.get('Cache-Control'), /max-age=86400, stale-while-revalidate=604800/);
  assert.deepEqual(await c.json(), { a: 1 });

  const m = await handleRequest(new Request('https://api.test/heroStats'), upstream);
  assert.match(m.headers.get('Cache-Control'), /max-age=21600, stale-while-revalidate=86400/);
});

test('worker: ruta fuera de allowlist 404 y método no GET 405', async () => {
  const upstream = async () => okJson({});
  assert.equal((await handleRequest(new Request('https://api.test/players/1'), upstream)).status, 404);
  assert.equal(
    (await handleRequest(new Request('https://api.test/heroStats', { method: 'POST' }), upstream)).status,
    405
  );
});

test('worker: 429 upstream = caché negativa corta; CORS solo orígenes conocidos', async () => {
  const upstream = async () => new Response('{}', { status: 429 });
  const res = await handleRequest(
    new Request('https://api.test/heroStats', { headers: { Origin: 'https://best-87.github.io' } }),
    upstream
  );
  assert.equal(res.status, 429);
  assert.match(res.headers.get('Cache-Control'), /max-age=30/);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://best-87.github.io');

  const evil = await handleRequest(
    new Request('https://api.test/heroStats', { headers: { Origin: 'https://evil.example' } }),
    async () => okJson([])
  );
  assert.equal(evil.headers.get('Access-Control-Allow-Origin'), null);
});

test('frontend: éxito vía API compartida, misma respuesta, sin tocar OpenDota', async () => {
  clearOpenDotaCache(); resetSharedGlobalStats();
  configureSharedGlobalApi('https://dotascope-api.example.workers.dev');
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => { calls.push(String(url)); return okJson([{ id: 1 }]); }) as typeof fetch;
  try {
    assert.deepEqual(await getHeroStats(), [{ id: 1 }]);
  } finally { globalThis.fetch = original; configureSharedGlobalApi(null); }
  assert.deepEqual(calls, ['https://dotascope-api.example.workers.dev/heroStats']);
  assert.deepEqual({ ...sharedGlobalStats }, { apiAttempts: 1, apiSuccess: 1, fallbacks: 0 });
});

test('frontend: fallo de la API cae a OpenDota directo (fallback Fase 1)', async () => {
  clearOpenDotaCache(); resetSharedGlobalStats();
  configureSharedGlobalApi('https://dotascope-api.example.workers.dev');
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    calls.push(String(url));
    if (String(url).includes('workers.dev')) return new Response('{}', { status: 502 });
    return okJson([{ id: 2 }]);
  }) as typeof fetch;
  try {
    assert.deepEqual(await getHeroStats(), [{ id: 2 }]);
  } finally { globalThis.fetch = original; configureSharedGlobalApi(null); }
  assert.equal(calls.length, 2);
  assert.match(calls[1], /api\.opendota\.com\/api\/heroStats/);
  assert.equal(sharedGlobalStats.fallbacks, 1);
});

test('frontend: flag apagado = comportamiento Fase 1, cero llamadas a la API', async () => {
  clearOpenDotaCache(); resetSharedGlobalStats();
  configureSharedGlobalApi(null);
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => { calls.push(String(url)); return okJson([]); }) as typeof fetch;
  try { await getHeroStats(); } finally { globalThis.fetch = original; }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /api\.opendota\.com/);
  assert.equal(sharedGlobalStats.apiAttempts, 0);
});
