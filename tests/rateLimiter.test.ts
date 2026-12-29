import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OpenDotaApiError,
  RequestPool,
  configureOpenDotaClientForTests,
  getMatch,
  getMatches,
  getPlayer,
  parseRetryAfterMs,
} from '../src/api/opendota.ts';

test('parseRetryAfterMs interpreta segundos enteros y HTTP-date correctamente', () => {
  const now = Date.UTC(2026, 11, 6, 1, 0, 0);
  assert.equal(parseRetryAfterMs('5', now), 5000);
  assert.equal(parseRetryAfterMs('0', now), 500); // mínimo 500ms
  assert.equal(parseRetryAfterMs('120', now), 60_000); // tope 60s
  assert.equal(parseRetryAfterMs('Wed, 06 Dec 2026 01:00:12 GMT', now), 12_000);
  assert.equal(parseRetryAfterMs(null, now), null);
  assert.equal(parseRetryAfterMs('invalid-header', now), null);
});

test('RequestPool limita concurrencia, espaciado y ventana deslizante sin exceder maxPerWindow', async () => {
  let virtualNow = 10_000;
  const sleepCalls: number[] = [];
  const launchTimes: number[] = [];
  let currentInFlight = 0;
  let maxObservedConcurrent = 0;

  const pool = new RequestPool({
    maxConcurrent: 2,
    maxPerWindow: 4,
    windowMs: 60_000,
    minSpacingMs: 250,
    nowFn: () => virtualNow,
    sleepFn: async (ms: number) => {
      sleepCalls.push(ms);
      virtualNow += ms;
    },
  });

  const tasks = Array.from({ length: 6 }, () =>
    pool.enqueue(async () => {
      launchTimes.push(virtualNow);
      currentInFlight++;
      maxObservedConcurrent = Math.max(maxObservedConcurrent, currentInFlight);
      await Promise.resolve();
      currentInFlight--;
      return true;
    })
  );

  await Promise.all(tasks);

  assert.equal(launchTimes.length, 6);
  assert.ok(maxObservedConcurrent <= 2, `Concurrencia excedida: ${maxObservedConcurrent}`);
  // Primeras 4 separadas por >=250ms; la 5ta espera a que venza la ventana de 60s
  for (let i = 1; i < launchTimes.length; i++) {
    assert.ok(
      launchTimes[i] - launchTimes[i - 1] >= 250,
      `Espaciado insuficiente entre #${i - 1} y #${i}: ${launchTimes[i] - launchTimes[i - 1]}ms`
    );
  }
  assert.ok(
    launchTimes[4] - launchTimes[0] >= 60_000,
    `Debió esperar expiración de ventana deslizante (diff=${launchTimes[4] - launchTimes[0]})`
  );
  assert.ok(sleepCalls.some((ms) => ms > 50_000));
});

test('Maneja múltiples HTTP 429 simultáneos sin deadlock, respeta Retry-After y aplica backoff progresivo', async () => {
  let virtualNow = 50_000;
  const recordedSleeps: number[] = [];
  const originalFetch = globalThis.fetch;

  configureOpenDotaClientForTests(
    {
      maxConcurrent: 2,
      maxPerWindow: 50,
      windowMs: 60_000,
      minSpacingMs: 50,
      nowFn: () => virtualNow,
      sleepFn: async (ms: number) => {
        recordedSleeps.push(ms);
        virtualNow += ms;
      },
    },
    {
      maxRetries: 2,
      baseBackoffMs: 1000,
      jitterFn: () => 0,
      nowFn: () => virtualNow,
      sleepFn: async (ms: number) => {
        recordedSleeps.push(ms);
        virtualNow += ms;
      },
    }
  );

  let matchAttempts = 0;
  let playerAttempts = 0;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/matches/1001')) {
      matchAttempts++;
      if (matchAttempts === 1) {
        return new Response(JSON.stringify({ error: 'rate limit' }), {
          status: 429,
          headers: { 'Retry-After': '3' },
        });
      }
      return new Response(JSON.stringify({ match_id: 1001, duration: 1800, players: [] }), {
        status: 200,
      });
    }
    if (url.includes('/matches/1002')) {
      playerAttempts++;
      if (playerAttempts <= 2) {
        return new Response(JSON.stringify({ error: 'rate limit' }), { status: 429 });
      }
      return new Response(JSON.stringify({ match_id: 1002, duration: 1900, players: [] }), {
        status: 200,
      });
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  try {
    // Ambos superan maxConcurrent=2 y reciben 429 simultáneos -> cero deadlock
    const [m1, m2] = await Promise.all([getMatch(1001), getMatch(1002)]);
    assert.equal(m1.match_id, 1001);
    assert.equal(m2.match_id, 1002);
    assert.equal(matchAttempts, 2);
    assert.equal(playerAttempts, 3);
    assert.ok(recordedSleeps.includes(3000), 'Debe respetar Retry-After: 3 (3000ms)');
    assert.ok(
      recordedSleeps.includes(1000) && recordedSleeps.includes(2000),
      'Debe aplicar backoff progresivo (1000ms -> 2000ms) cuando falta Retry-After'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Agotar reintentos en HTTP 429 persistente lanza OpenDotaApiError comprensible en español', async () => {
  let virtualNow = 100_000;
  const originalFetch = globalThis.fetch;

  configureOpenDotaClientForTests(
    {
      maxConcurrent: 2,
      maxPerWindow: 50,
      windowMs: 60_000,
      minSpacingMs: 10,
      nowFn: () => virtualNow,
      sleepFn: async (ms: number) => {
        virtualNow += ms;
      },
    },
    {
      maxRetries: 1,
      baseBackoffMs: 200,
      jitterFn: () => 0,
      nowFn: () => virtualNow,
      sleepFn: async (ms: number) => {
        virtualNow += ms;
      },
    }
  );

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: 'rate limit' }), { status: 429 })) as typeof fetch;

  try {
    await assert.rejects(
      () => getMatch(5555),
      (err: unknown) => {
        assert.ok(err instanceof OpenDotaApiError);
        assert.equal(err.status, 429);
        assert.ok(err.message.includes('429'));
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Deduplica peticiones GET simultáneas en vuelo y reutiliza caché TTL corta', async () => {
  let virtualNow = 200_000;
  const originalFetch = globalThis.fetch;

  configureOpenDotaClientForTests(
    {
      maxConcurrent: 4,
      maxPerWindow: 50,
      windowMs: 60_000,
      minSpacingMs: 10,
      nowFn: () => virtualNow,
      sleepFn: async (ms: number) => {
        virtualNow += ms;
      },
    },
    {
      nowFn: () => virtualNow,
      sleepFn: async (ms: number) => {
        virtualNow += ms;
      },
    }
  );

  let fetchCalls = 0;
  globalThis.fetch = (async () => {
    fetchCalls++;
    await Promise.resolve();
    return new Response(
      JSON.stringify({
        profile: { account_id: 777, personaname: 'DendiTest', avatarfull: '' },
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  try {
    const [a, b, c] = await Promise.all([getPlayer(777), getPlayer(777), getPlayer(777)]);
    assert.equal(a.personaname, 'DendiTest');
    assert.equal(b.account_id, 777);
    assert.equal(c.account_id, 777);
    assert.equal(fetchCalls, 1, '3 llamadas simultáneas deben generar 1 único fetch');

    // Dentro de la vigencia A1 del perfil (15 min) no vuelve a llamar a fetch
    virtualNow += 5000;
    await getPlayer(777);
    assert.equal(fetchCalls, 1);
    virtualNow += 5 * 60_000;
    await getPlayer(777);
    assert.equal(fetchCalls, 1);

    // Vencida la vigencia: SWR sirve la copia y revalida una vez en fondo
    virtualNow += 11 * 60_000;
    await getPlayer(777);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    assert.equal(fetchCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('getMatches incluye proyección de gold_per_min y xp_per_min por defecto', async () => {
  let virtualNow = 300_000;
  const originalFetch = globalThis.fetch;

  configureOpenDotaClientForTests(
    {
      maxConcurrent: 4,
      maxPerWindow: 50,
      windowMs: 60_000,
      minSpacingMs: 10,
      nowFn: () => virtualNow,
      sleepFn: async (ms: number) => {
        virtualNow += ms;
      },
    },
    {
      nowFn: () => virtualNow,
      sleepFn: async (ms: number) => {
        virtualNow += ms;
      },
    }
  );

  let capturedUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    capturedUrl = String(input);
    return new Response(JSON.stringify([{ match_id: 1, gold_per_min: 620, xp_per_min: 710 }]), {
      status: 200,
    });
  }) as typeof fetch;

  try {
    const list = await getMatches(888, { limit: 50 });
    assert.equal(list[0].gold_per_min, 620);
    assert.ok(capturedUrl.includes('project=gold_per_min'));
    assert.ok(capturedUrl.includes('project=xp_per_min'));
    assert.ok(capturedUrl.includes('project=lane_role'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
