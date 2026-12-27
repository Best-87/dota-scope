import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore worker es JS plano
import { matchBody, formatMatchTime, heroName, dedupeDevicesByToken } from '../worker/src/index.js';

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
