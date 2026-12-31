import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearOpenDotaCache,
  configureOpenDotaClientForTests,
  getPlayer,
  onCacheRevalidated,
  playerProfileCacheKey,
  refreshPlayerProfile,
  resetDirectAccessStats,
} from '../src/api/opendota.ts';
import {
  HISTORY_AVATAR_TTL_MS,
  OPENDOTA_REFRESH_MIN_INTERVAL_MS,
  PRO_AVATAR_TTL_MS,
  parseProAvatars,
  resetAvatarRefreshStateForTests,
  shouldPostOpenDotaRefresh,
  staleHistoryAccountIds,
  staleProAvatarIds,
} from '../src/utils/avatarRefresh.ts';
import { resetLegacyMigrationForTests } from '../src/utils/directAccess.ts';

// Avatares viejos: el refresco manual conecta con el POST de OpenDota
// (limitado por cuenta), la revalidación SWR avisa a la pantalla y las
// fotos pro/historial caducan. Navegación normal: 0 llamadas extra.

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
  resetAvatarRefreshStateForTests();
  clearOpenDotaCache();
  configureOpenDotaClientForTests(
    { minSpacingMs: 0, maxConcurrent: 8, nowFn: () => now, sleepFn: async (ms) => { now += ms; } },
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

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};

test('límite del POST: por cuenta y con intervalo mínimo', () => {
  assert.equal(shouldPostOpenDotaRefresh(null, now), true);
  assert.equal(shouldPostOpenDotaRefresh(now, now), false);
  assert.equal(shouldPostOpenDotaRefresh(now, now + OPENDOTA_REFRESH_MIN_INTERVAL_MS - 1), false);
  assert.equal(shouldPostOpenDotaRefresh(now, now + OPENDOTA_REFRESH_MIN_INTERVAL_MS), true);
});

test('avatares pro: formato viejo sin fecha vence; vigente no pide red', () => {
  const legacy = parseProAvatars(JSON.stringify({ 111: 'https://img/vieja.jpg' }));
  assert.deepEqual(legacy[111], { url: 'https://img/vieja.jpg', fetchedAt: 0 });
  assert.deepEqual(staleProAvatarIds([111, 222], legacy, now), [111, 222]);

  const fresh = { 111: { url: 'https://img/nueva.jpg', fetchedAt: now } };
  assert.deepEqual(staleProAvatarIds([111], fresh, now + PRO_AVATAR_TTL_MS - 1), []);
  assert.deepEqual(staleProAvatarIds([111], fresh, now + PRO_AVATAR_TTL_MS), [111]);
  assert.deepEqual(parseProAvatars('no-json'), {});
  assert.deepEqual(parseProAvatars(null), {});
});

test('historial: TTL manda avatarUpdatedAt y excluye la cuenta en pantalla', () => {
  const entries = [
    { accountId: 1, lastSeen: now - HISTORY_AVATAR_TTL_MS - 1 },
    { accountId: 2, lastSeen: now - HISTORY_AVATAR_TTL_MS - 1, avatarUpdatedAt: now },
    { accountId: 3, lastSeen: now },
    { accountId: 4, lastSeen: now - HISTORY_AVATAR_TTL_MS - 1 },
  ];
  assert.deepEqual(staleHistoryAccountIds(entries, now, 4), [1]);
  assert.deepEqual(staleHistoryAccountIds(entries, now, null), [1, 4]);
});

test('refresco manual: POST a OpenDota y re-lectura con la foto actual', async () => {
  let avatar = 'https://img/vieja.jpg';
  const calls = setup((url, init) => {
    if (url.includes('/refresh-player/') || url.endsWith('/refresh')) {
      // OpenDota actualiza desde Steam al recibir el POST.
      avatar = 'https://img/nueva.jpg';
      return json({ ok: true });
    }
    const id = Number(url.match(/players\/(\d+)/)?.[1] ?? 0);
    return json({ profile: { account_id: id, personaname: `P${id}`, avatarfull: avatar }, rank_tier: 50 });
  });
  try {
    const before = await getPlayer(123);
    assert.equal(before.profile.avatarfull, 'https://img/vieja.jpg');

    const result = await refreshPlayerProfile(123);
    assert.equal(result.postedRefresh, true);
    assert.equal(result.throttled, false);
    assert.equal(result.player.profile.avatarfull, 'https://img/nueva.jpg');
    // Orden: primero el POST, después la re-lectura del perfil.
    const postIdx = calls.findIndex((c) => c.startsWith('POST') && c.includes('/refresh-player/123'));
    const getAfterIdx = calls.findIndex((c, i) => i > postIdx && c.endsWith('/players/123'));
    assert.ok(postIdx >= 0 && getAfterIdx > postIdx, calls.join(' | '));
  } finally { globalThis.fetch = originalFetch; }
});

test('refresco manual repetido: sin segundo POST dentro del límite, otra cuenta sí', async () => {
  const calls = setup((url) => {
    if (url.includes('/refresh-player/') || url.endsWith('/refresh')) return json({ ok: true });
    const id = Number(url.match(/players\/(\d+)/)?.[1] ?? 0);
    return json({ profile: { account_id: id, personaname: `P${id}`, avatarfull: 'https://img/a.jpg' } });
  });
  try {
    await refreshPlayerProfile(123);
    const second = await refreshPlayerProfile(123);
    assert.equal(second.postedRefresh, false);
    assert.equal(second.throttled, true);
    assert.equal(calls.filter((c) => c.startsWith('POST')).length, 1);
    // La re-lectura forzada sigue saliendo aunque el POST esté limitado.
    assert.ok(calls.filter((c) => c.endsWith('/players/123')).length >= 2);

    // Aislamiento: el límite de 123 no bloquea el POST de 1234.
    const other = await refreshPlayerProfile(1234);
    assert.equal(other.postedRefresh, true);
    assert.equal(calls.filter((c) => c.startsWith('POST')).length, 2);

    // Pasado el intervalo, la misma cuenta puede volver a pedir el POST.
    now += OPENDOTA_REFRESH_MIN_INTERVAL_MS;
    const third = await refreshPlayerProfile(123);
    assert.equal(third.postedRefresh, true);
    assert.equal(calls.filter((c) => c.startsWith('POST')).length, 3);
  } finally { globalThis.fetch = originalFetch; }
});

test('doble toque simultáneo: un solo POST compartido', async () => {
  const calls = setup((url) => {
    if (url.includes('/refresh-player/') || url.endsWith('/refresh')) return json({ ok: true });
    return json({ profile: { account_id: 123, personaname: 'P123', avatarfull: 'https://img/a.jpg' } });
  });
  try {
    const [a, b] = await Promise.all([refreshPlayerProfile(123), refreshPlayerProfile(123)]);
    assert.equal(a.player.profile.avatarfull, 'https://img/a.jpg');
    assert.equal(b.player.profile.avatarfull, 'https://img/a.jpg');
    assert.equal(calls.filter((c) => c.startsWith('POST')).length, 1);
    // Una sola secuencia compartida: lectura inicial + sondeos de propagación.
    assert.ok(calls.filter((c) => c.endsWith('/players/123')).length >= 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('POST fallido: igual re-lee el perfil y no deja la pantalla vacía', async () => {
  const calls = setup((url) => {
    if (url.includes('/refresh-player/') || url.endsWith('/refresh')) return json({ error: 'boom' }, 500);
    return json({ profile: { account_id: 123, personaname: 'P123', avatarfull: 'https://img/a.jpg' } });
  });
  try {
    const result = await refreshPlayerProfile(123);
    assert.equal(result.postedRefresh, false);
    assert.equal(result.player.profile.avatarfull, 'https://img/a.jpg');
    assert.ok(calls.some((c) => c.endsWith('/players/123')));
    // Un POST rechazado (403 por Origin / proxy caído) NO bloquea el
    // próximo intento: antes marcaba el límite y la foto vieja quedaba
    // 10 minutos sin poder reintentarse.
    const second = await refreshPlayerProfile(123);
    assert.equal(second.throttled, false);
    assert.ok(calls.filter((c) => c.startsWith('POST')).length > 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('SWR: la revalidación de fondo avisa y la foto nueva llega a pantalla', async () => {
  let avatar = 'https://img/vieja.jpg';
  const calls = setup((url) => {
    const id = Number(url.match(/players\/(\d+)/)?.[1] ?? 0);
    return json({ profile: { account_id: id, personaname: `P${id}`, avatarfull: avatar } });
  });
  const notified: Array<{ key: string; avatar: string }> = [];
  const unsubscribe = onCacheRevalidated((key, data) => {
    notified.push({ key, avatar: (data as any)?.profile?.avatarfull ?? '' });
  });
  try {
    const first = await getPlayer(123);
    assert.equal(first.profile.avatarfull, 'https://img/vieja.jpg');
    assert.equal(calls.length, 1);

    // Navegación normal dentro de vigencia: 0 llamadas extra.
    await getPlayer(123);
    await getPlayer(123);
    assert.equal(calls.length, 1);
    assert.equal(notified.length, 0);

    // Vence la vigencia (15 min) pero sigue en ventana SWR (60 min):
    // se sirve lo guardado al instante y revalida una sola vez de fondo.
    avatar = 'https://img/nueva.jpg';
    now += 16 * 60_000;
    const stale = await getPlayer(123);
    assert.equal(stale.profile.avatarfull, 'https://img/vieja.jpg');
    await flush();

    assert.equal(calls.length, 2); // una sola revalidación
    assert.deepEqual(notified, [
      { key: playerProfileCacheKey(123), avatar: 'https://img/nueva.jpg' },
    ]);

    // La pantalla re-lee de la caché ya fresca: foto nueva, 0 red extra.
    const updated = await getPlayer(123);
    assert.equal(updated.profile.avatarfull, 'https://img/nueva.jpg');
    assert.equal(calls.length, 2);
  } finally {
    unsubscribe();
    globalThis.fetch = originalFetch;
  }
});

test('SWR con red caída: el fallback obsoleto no se anuncia como dato nuevo', async () => {
  let down = false;
  const calls = setup((url) => {
    if (down) return json({ error: 'down' }, 500);
    const id = Number(url.match(/players\/(\d+)/)?.[1] ?? 0);
    return json({ profile: { account_id: id, personaname: `P${id}`, avatarfull: 'https://img/a.jpg' } });
  });
  const notified: string[] = [];
  const unsubscribe = onCacheRevalidated((key) => notified.push(key));
  try {
    await getPlayer(123);
    down = true;
    now += 16 * 60_000;
    const stale = await getPlayer(123);
    assert.equal(stale.profile.avatarfull, 'https://img/a.jpg');
    await flush();
    assert.ok(calls.length > 1); // intentó revalidar
    assert.deepEqual(notified, []); // pero no anunció dato nuevo
  } finally {
    unsubscribe();
    globalThis.fetch = originalFetch;
  }
});

test('propagación: la foto tarda segundos y la re-lectura con backoff la caza', async () => {
  let reads = 0;
  const calls = setup((url) => {
    if (url.includes('/refresh-player/')) return json({ ok: true });
    reads++;
    // OpenDota encola el refresco: las primeras lecturas aún dan la vieja.
    const avatar = reads >= 3 ? 'https://img/nueva.jpg' : 'https://img/vieja.jpg';
    return json({ profile: { account_id: 123, personaname: 'P123', avatarfull: avatar } });
  });
  try {
    const result = await refreshPlayerProfile(123);
    assert.equal(result.postedRefresh, true);
    assert.equal(result.avatarChanged, true);
    assert.equal(result.player.profile.avatarfull, 'https://img/nueva.jpg');
    assert.ok(reads >= 3, calls.join(' | '));
  } finally { globalThis.fetch = originalFetch; }
});

test('proxy del Worker: POST sin Origin a OpenDota, origen y freno', async () => {
  const { handleRequest } = await import('../worker-api/src/index.js');
  const upstreamCalls: Array<{ url: string; init: any }> = [];
  const fetchFn = async (url: string, init: any) => {
    upstreamCalls.push({ url: String(url), init });
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const mk = (origin: string) => new Request('https://dotascope-api.example/refresh-player/1242630127', {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '1.2.3.4' },
  });
  const ok = await handleRequest(mk('https://best-87.github.io'), fetchFn as any);
  assert.equal(ok.status, 200);
  assert.equal(upstreamCalls.length, 1);
  assert.equal(upstreamCalls[0].url, 'https://api.opendota.com/api/players/1242630127/refresh');
  assert.equal(upstreamCalls[0].init.method, 'POST');
  assert.equal(upstreamCalls[0].init.headers.Origin, undefined);
  // Mismo IP+cuenta dentro de la ventana: frenado, sin golpear OpenDota.
  const again = await handleRequest(mk('https://best-87.github.io'), fetchFn as any);
  assert.equal(again.status, 429);
  assert.equal(upstreamCalls.length, 1);
  // Origen ajeno: rechazado sin llamar upstream.
  const evil = await handleRequest(mk('https://evil.example'), fetchFn as any);
  assert.equal(evil.status, 403);
  assert.equal(upstreamCalls.length, 1);
});

test('propagación: el nombre nuevo se caza aunque la foto no cambie', async () => {
  let reads = 0;
  setup((url) => {
    if (url.includes('/refresh-player/')) return json({ ok: true });
    reads++;
    const personaname = reads >= 3 ? 'NombreNuevo' : 'NombreViejo';
    return json({ profile: { account_id: 123, personaname, avatarfull: 'https://img/misma.jpg' } });
  });
  try {
    const result = await refreshPlayerProfile(123);
    assert.equal(result.nameChanged, true);
    assert.equal(result.avatarChanged, false);
    assert.equal(result.player.profile.personaname, 'NombreNuevo');
    assert.ok(reads >= 3);
  } finally { globalThis.fetch = originalFetch; }
});

test('nombre nuevo: POST 429 vía proxy, identidad Steam lo trae en el mismo refresco', async () => {
  // Caso real 647960812: Steam "Puesto a dedo", OpenDota "@B3st87",
  // proxy 502 upstreamStatus 429. Sin respaldo, refrescar no cambiaba nada.
  setup((url) => {
    if (url.includes('/refresh-player/')) return json({ ok: false, upstreamStatus: 429 }, 502);
    if (url.includes('/steam-profile/')) return json({ ok: true, personaname: 'Puesto a dedo', avatarfull: 'https://img/nueva.jpg' });
    if (url.endsWith('/refresh')) return json({ error: 'Invalid Origin header' }, 403);
    return json({ profile: { account_id: 647960812, personaname: '@B3st87', avatarfull: 'https://img/vieja.jpg' } });
  });
  try {
    const result = await refreshPlayerProfile(647960812);
    assert.equal(result.postedRefresh, false);
    assert.equal(result.nameChanged, true);
    assert.equal(result.player.profile.personaname, 'Puesto a dedo');
    // La identidad guardada manda en lecturas siguientes aunque OpenDota
    // siga devolviendo el nombre viejo (header/historial/panel leen de aquí).
    const again = await getPlayer(647960812, true);
    assert.equal(again.profile.personaname, 'Puesto a dedo');
    assert.equal(again.personaname, 'Puesto a dedo');
  } finally { globalThis.fetch = originalFetch; }
});

test('worker steam-profile: lee XML público de Steam sin Origin ajeno', async () => {
  const { handleRequest } = await import('../worker-api/src/index.js');
  const calls: string[] = [];
  const fetchFn = async (url: string) => {
    calls.push(String(url));
    return new Response('<profile><steamID><![CDATA[Puesto a dedo]]></steamID><avatarFull><![CDATA[https://img/full.jpg]]></avatarFull></profile>', { status: 200 });
  };
  const mk = (origin: string) => new Request('https://dotascope-api.example/steam-profile/647960812', {
    headers: { Origin: origin, 'CF-Connecting-IP': '5.6.7.8' },
  });
  const ok = await handleRequest(mk('https://localhost'), fetchFn as any);
  assert.equal(ok.status, 200);
  const body = await ok.json() as any;
  assert.equal(body.personaname, 'Puesto a dedo');
  assert.equal(body.avatarfull, 'https://img/full.jpg');
  assert.equal(calls[0], 'https://steamcommunity.com/profiles/76561198608226540/?xml=1');
  const evil = await handleRequest(mk('https://evil.example'), fetchFn as any);
  assert.equal(evil.status, 403);
  assert.equal(calls.length, 1);
});
