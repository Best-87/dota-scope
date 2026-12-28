import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore worker es JS plano
import { matchBody, formatMatchTime, heroName, dedupeDevicesByToken, isAdmin, fetchSteam, planNewMatchAlert, MAX_DETAIL_ATTEMPTS } from '../worker/src/index.js';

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

test('captura 28/12: sin detalle Steam no se avisa incompleto, se difiere y reintenta', () => {
  const prev = { baselineAt: 1, lastMatchId: 100, playerName: 'KUB4_BR' };
  const incomplete = { match_id: 101, hero_id: 68, player_slot: 128, start_time: 1798400000 };
  assert.deepEqual(planNewMatchAlert(prev, incomplete), { action: 'defer', attempts: 1 });
  assert.deepEqual(planNewMatchAlert({ ...prev, pendingMatchId: 101, pendingAttempts: 1 }, incomplete),
    { action: 'defer', attempts: 2 });
  // Con detalle completo avisa una sola vez; ya avisada, nunca más.
  const complete = { ...incomplete, kills: 2, deaths: 5, assists: 10, radiant_win: true };
  assert.equal(planNewMatchAlert({ ...prev, pendingMatchId: 101, pendingAttempts: 2 }, complete).action, 'alert');
  assert.equal(planNewMatchAlert({ ...prev, lastMatchId: 101 }, complete).action, 'none');
  // Si el detalle nunca llega, tras el máximo se avisa igual (sin placeholders).
  assert.equal(planNewMatchAlert({ ...prev, pendingMatchId: 101, pendingAttempts: MAX_DETAIL_ATTEMPTS }, incomplete).action, 'alert');
});

test('matchBody nunca muestra K/D/A -/-/- ni resultado inventado', () => {
  const body = matchBody('KUB4_BR', { hero_id: 68, player_slot: 128, start_time: 1798400000 }, 'Toca para ver el análisis.');
  assert.doesNotMatch(body, /-\/-\/-/);
  assert.doesNotMatch(body, /Victoria|Derrota/);
  assert.match(body, /^KUB4_BR · Ancient Apparition · \d{2}\/\d{2},? \d{2}:\d{2} · Toca/);
});
