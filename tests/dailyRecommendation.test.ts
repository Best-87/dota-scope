import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyRecommendation,
  dailyRecommendationTag,
  isDailyRecommendationDue,
  saoPauloDateKey,
} from '../src/utils/dailyRecommendation.ts';
import { DEFAULT_NOTIFICATION_PREFS, shouldSendNotificationByPrefs, resolveNotificationRoute } from '../src/utils/notifications.ts';
// @ts-expect-error worker JS sin tipos
import { buildDailyRecommendation as workerRec, dailyDue } from '../worker/src/index.js';

const nowSec = Math.floor(Date.UTC(2026, 11, 27, 21, 0) / 1000); // 18:00 SP
const m = (hero_id: number, daysAgo: number, won: boolean) => ({
  hero_id, start_time: nowSec - daysAgo * 86400, won,
});
const name = (id: number) => (id === 43 ? 'Death Prophet' : `Héroe ${id}`);

test('héroe caliente >=65% en 30 días genera recomendación', () => {
  const matches = [m(43, 1, true), m(43, 2, true), m(43, 3, true), m(43, 4, true), m(43, 5, false), m(1, 1, true)];
  const rec = buildDailyRecommendation(matches, name, nowSec);
  assert.equal(rec?.kind, 'hot_hero');
  assert.match(rec!.body, /Death Prophet.*80% en 5 partidas/);
});

test('sin partidas en 30 días: héroe caliente busca más atrás y etiqueta el periodo', () => {
  const matches = [m(43, 40, true), m(43, 41, true), m(43, 42, true), m(43, 43, true), m(43, 44, false)];
  const rec = buildDailyRecommendation(matches, name, nowSec);
  assert.equal(rec?.kind, 'hot_hero');
  assert.match(rec!.body, /Death Prophet.*80% en 5 partidas \(90 días\)/);
});

test('3 derrotas seguidas con un héroe: evitar', () => {
  const matches = [m(43, 0, false), m(43, 1, false), m(43, 2, false), m(1, 0, true)];
  const rec = buildDailyRecommendation(matches, name, nowSec);
  assert.equal(rec?.kind, 'avoid_hero');
});

test('sin señal útil: silencio', () => {
  const matches = [m(43, 1, true), m(1, 2, false), m(2, 3, true), m(3, 4, false)];
  assert.equal(buildDailyRecommendation(matches, name, nowSec), null);
});

test('due: hora SP elegida y una vez al día', () => {
  const at18SP = new Date(Date.UTC(2026, 11, 27, 21, 0));
  assert.equal(saoPauloDateKey(at18SP), '2026-12-27');
  assert.equal(isDailyRecommendationDue(at18SP, '18:00', null), true);
  assert.equal(isDailyRecommendationDue(at18SP, '18:00', '2026-12-27'), false);
  assert.equal(isDailyRecommendationDue(new Date(Date.UTC(2026, 11, 27, 20, 0)), '18:00', null), false);
  assert.equal(dailyRecommendationTag(at18SP), 'daily_recommendation_2026-12-27');
});

test('preferencia y ruta a Picks', () => {
  assert.equal(DEFAULT_NOTIFICATION_PREFS.dailyRecommendation, true);
  assert.equal(DEFAULT_NOTIFICATION_PREFS.dailyRecommendationTime, '18:00');
  assert.equal(shouldSendNotificationByPrefs('daily_recommendation_2026-12-27', DEFAULT_NOTIFICATION_PREFS), true);
  assert.equal(shouldSendNotificationByPrefs('daily_recommendation_2026-12-27', { ...DEFAULT_NOTIFICATION_PREFS, dailyRecommendation: false }), false);
  assert.equal(resolveNotificationRoute({
    id: '1', accountId: 123, title: 't', body: 'b', tag: 'daily_recommendation_2026-12-27', timestamp: 0, read: false,
  }), '/profile/123?picks=1');
});

test('worker: misma señal y due', () => {
  const wm = (hero_id: number, daysAgo: number, won: boolean) => ({
    hero_id, start_time: nowSec - daysAgo * 86400, player_slot: 0, radiant_win: won,
  });
  const rec = workerRec([wm(43, 1, true), wm(43, 2, true), wm(43, 3, true), wm(43, 4, true), wm(43, 5, false)], nowSec);
  assert.equal(rec?.kind, 'hot_hero');
  assert.match(rec.body, /Death Prophet/);
  assert.equal(dailyDue(new Date(Date.UTC(2026, 11, 27, 21, 0)), '18:00', null), true);
  assert.equal(dailyDue(new Date(Date.UTC(2026, 11, 27, 21, 0)), '18:00', '2026-12-27'), false);
});
