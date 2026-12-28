import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore worker es JS plano
import { matchBody, formatMatchTime, heroName, dedupeDevicesByToken, isAdmin, fetchSteam } from '../worker/src/index.js';

test('matchBody incluye perfil, héroe, KDA, resultado y horario SP', () => {
  const body = matchBody('Amigo', { hero_id: 14, kills: 10, deaths: 2, assists: 8, player_slot: 0, radiant_win: true, start_time: 1798312736 }, 'Toca para ver el análisis.');
  assert.match(body, /^Amigo · Pudge · K\/D\/A 10\/2\/8 · Victoria · \d{2}\/\d{2},? \d{2}:\d{2} · Toca/);
});
test('heroName y formatMatchTime', () => {
  assert.equal(heroName(1), 'Anti-Mage');
  assert.match(formatMatchTime(1798312736), /\d{2}\/\d{2}/);
});

test('dedupe por token gana el registro más reciente (canal vigente)', () => {
  const out = dedupeDevicesByToken([
    { token: 'a', channelId: 'dotascope_alerts_v4', updatedAt: 100 },
    { token: 'a', channelId: 'dotascope_custom_x', updatedAt: 200 },
    { token: 'b', channelId: 'dotascope_alerts_v4', updatedAt: 50 },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out.find((d) => d.token === 'a')?.channelId, 'dotascope_custom_x');
});

test('isAdmin exige Bearer ADMIN_TOKEN exacto', () => {
  const req = (h?: string) => new Request('https://x/run', { method: 'POST', headers: h ? { authorization: h } : {} });
  assert.equal(isAdmin(req(), { ADMIN_TOKEN: 'secreto' }), false);
  assert.equal(isAdmin(req('Bearer malo'), { ADMIN_TOKEN: 'secreto' }), false);
  assert.equal(isAdmin(req('Bearer secreto'), { ADMIN_TOKEN: 'secreto' }), true);
  assert.equal(isAdmin(req('Bearer secreto'), {}), false);
});

test('fetchSteam: 1 llamada sin novedad, detalle solo con partida nueva', async () => {
  const calls: string[] = [];
  const orig = globalThis.fetch;
  // @ts-ignore mock
  globalThis.fetch = async (url: string) => {
    calls.push(String(url));
    const body = String(url).includes('GetMatchDetails')
      ? { result: { duration: 1800, game_mode: 22, radiant_win: true, players: [{ account_id: 123, kills: 5, deaths: 1, assists: 9, hero_id: 14, player_slot: 0 }] } }
      : { result: { status: 1, matches: [{ match_id: 999, start_time: 1798312736, lobby_type: 7, players: [{ account_id: 123, hero_id: 14, player_slot: 0 }] }] } };
    return { ok: true, json: async () => body };
  };
  try {
    const env = { STEAM_API_KEY: 'k' };
    const prev = { baselineAt: 1, lastMatchId: 999, playerName: 'Amigo' };
    await fetchSteam(env, '123', prev);
    assert.equal(calls.length, 1);
    calls.length = 0;
    const out = await fetchSteam(env, '123', { ...prev, lastMatchId: 998 });
    assert.equal(calls.length, 2);
    assert.equal(out.matches[0].kills, 5);
  } finally { globalThis.fetch = orig; }
});
