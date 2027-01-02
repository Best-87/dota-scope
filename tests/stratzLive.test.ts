import test from 'node:test';
import assert from 'node:assert/strict';

// localStorage/window mínimos para el módulo bajo Node.
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
(globalThis as any).window = { dispatchEvent: () => true };

const {
  parsePosition,
  parseStratzMatches,
  buildStratzQuery,
  fetchStratzLive,
  saveStratzToken,
  clearStratzToken,
  StratzLiveError,
} = await import('../src/api/stratzLive.ts');

test('parsePosition y parseStratzMatches: win, mates del clan mismo equipo', () => {
  assert.equal(parsePosition('POSITION_4'), 4);
  assert.equal(parsePosition(null), null);
  const matches = parseStratzMatches(
    [
      {
        id: 1, startDateTime: 100, didRadiantWin: true,
        players: [
          { steamAccountId: 1242630127, heroId: 68, position: 'POSITION_4', lane: 'OFF_LANE', isRadiant: true },
          { steamAccountId: 1697509855, heroId: 74, position: 'POSITION_2', lane: 'MID_LANE', isRadiant: true },
          { steamAccountId: 647960812, heroId: 1, position: 'POSITION_1', lane: 'SAFE_LANE', isRadiant: false },
        ],
      },
      { id: 2, startDateTime: 200, didRadiantWin: true, players: [] },
    ],
    1242630127,
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].win, true);
  assert.equal(matches[0].position, 4);
  assert.deepEqual(matches[0].mates, ['1697509855']);
  assert.match(buildStratzQuery(1242630127), /steamAccountId: 1242630127/);
});

test('fetchStratzLive: sin token no llama; con token cachea por cuenta', async () => {
  clearStratzToken();
  await assert.rejects(() => fetchStratzLive(1242630127), StratzLiveError);
  saveStratzToken('token-personal-de-prueba');
  let calls = 0;
  const fetchFn = async (_url: any, init: any) => {
    calls++;
    assert.equal(init.headers['User-Agent'], 'STRATZ_API');
    assert.match(init.headers.Authorization, /^Bearer /);
    if (String(init.body).includes('guild(id:')) {
      return { ok: true, status: 200, json: async () => ({ data: { guild: { id: 575276, name: 'UCI-KING', tag: 'UKING', memberCount: 49, rank: 31 } } }) } as any;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          player: {
            guildMember: { guildId: 575276 },
            matches: [
              {
                id: 9, startDateTime: 300, didRadiantWin: false,
                players: [
                  { steamAccountId: 1242630127, heroId: 68, position: 'POSITION_3', lane: 'OFF_LANE', isRadiant: true },
                ],
              },
            ],
          },
        },
      }),
    } as any;
  };
  const first = await fetchStratzLive(1242630127, { fetchFn: fetchFn as any, now: 1000 });
  assert.equal(first.guildId, 575276);
  assert.equal(first.guild?.tag, 'UKING');
  assert.equal(first.matches[0].win, false);
  const second = await fetchStratzLive(1242630127, { fetchFn: fetchFn as any, now: 2000 });
  assert.equal(calls, 2, 'jugador + guild; segunda vez sale de caché');
  assert.equal(second.fetchedAt, 1000);
  // Otra cuenta no comparte caché.
  await fetchStratzLive(1697509855, { fetchFn: fetchFn as any, now: 3000 });
  assert.equal(calls, 4, 'cuenta nueva + su guild, sin compartir caché');
  clearStratzToken();
});

test('fetchStratzLive: 403 se declara y no inventa datos', async () => {
  saveStratzToken('token-personal-de-prueba');
  const fetchFn = async () => ({ ok: false, status: 403, json: async () => ({}) }) as any;
  await assert.rejects(
    () => fetchStratzLive(999, { fetchFn: fetchFn as any, force: true }),
    (e: any) => e instanceof StratzLiveError && e.status === 403,
  );
  clearStratzToken();
});
