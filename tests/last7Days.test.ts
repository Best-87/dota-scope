import test from 'node:test';
import assert from 'node:assert/strict';
import type { RecentMatch } from '../src/api/types.ts';
import { aggregateLast7Days, aggregatePeriod, bucketSpanDays } from '../src/utils/last7Days.ts';

const NOW = new Date(2026, 11, 25, 20, 0, 0); // viernes 25/12/2026 local

function match(daysAgo: number, won: boolean, heroId = 1, hour = 12, gameMode = 22, lobbyType = 7): RecentMatch {
  const d = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - daysAgo, hour);
  return {
    match_id: Math.random(),
    player_slot: 0, // Radiant
    radiant_win: won,
    duration: 2100,
    game_mode: gameMode,
    lobby_type: lobbyType,
    hero_id: heroId,
    start_time: Math.floor(d.getTime() / 1000),
    kills: 1,
    deaths: 1,
    assists: 1,
    xp_per_min: 500,
    gold_per_min: 400,
    hero_damage: 10000,
    tower_damage: 1000,
    hero_healing: 0,
    last_hits: 100,
  };
}

test('aggregates W-L, daily bars (today last) and delta vs previous week', () => {
  const matches = [
    match(0, true), match(0, true), match(0, false), // hoy: 2-1
    match(3, false), match(3, false), // hace 3 días: 0-2
    match(6, true), // borde de ventana: 1-0
    match(7, true), match(8, true), match(9, false), // semana anterior: 2-1
    match(20, true), // fuera de ambas ventanas
  ];
  const s = aggregateLast7Days(matches, NOW);
  assert.equal(s.wins, 3);
  assert.equal(s.losses, 3);
  assert.equal(s.winRate, 50);
  assert.equal(s.days.length, 7);
  assert.deepEqual([s.days[6].wins, s.days[6].losses], [2, 1]);
  assert.deepEqual([s.days[3].wins, s.days[3].losses], [0, 2]);
  assert.deepEqual([s.days[0].wins, s.days[0].losses], [1, 0]);
  assert.equal(s.days[6].label, 'V'); // viernes
  assert.equal(s.deltaPts, -17); // 50% vs 67%
});

test('best/worst hero need min games; worst only when struggling', () => {
  const matches = [
    match(0, true, 10), match(1, true, 10), match(2, true, 10), match(2, false, 10), // 3-1
    match(0, false, 20), match(1, false, 20), match(2, false, 20), match(3, true, 20), // 1-3
    match(0, true, 30), match(0, true, 30), // 2-0 pero <3 partidas
  ];
  const s = aggregateLast7Days(matches, NOW);
  assert.equal(s.bestHero?.heroId, 10);
  assert.equal(s.worstHero?.heroId, 20);
});

test('no prior-week data hides delta; empty input is graceful', () => {
  const s = aggregateLast7Days([match(0, true)], NOW);
  assert.equal(s.deltaPts, null);
  const empty = aggregateLast7Days([], NOW);
  assert.equal(empty.total, 0);
  assert.equal(empty.bestHero, null);
  assert.equal(empty.worstHero, null);
});

test('mode filter: ranked excludes turbo/unranked, turbo only game_mode 23', () => {
  const matches = [
    match(0, true, 1, 12, 22, 7), // ranked win
    match(0, false, 1, 13, 22, 7), // ranked loss
    match(0, true, 1, 14, 23, 0), // turbo win
    match(1, true, 1, 12, 22, 0), // unranked win
    match(8, false, 1, 12, 22, 7), // prev week ranked loss
    match(8, true, 1, 13, 23, 0), // prev week turbo win
  ];
  const all = aggregatePeriod(matches, { days: 7, mode: 'all', now: NOW });
  assert.deepEqual([all.wins, all.losses], [3, 1]);
  const ranked = aggregatePeriod(matches, { days: 7, mode: 'ranked', now: NOW });
  assert.deepEqual([ranked.wins, ranked.losses], [1, 1]);
  assert.equal(ranked.deltaPts, 50); // 50% vs 0% prev ranked
  const turbo = aggregatePeriod(matches, { days: 7, mode: 'turbo', now: NOW });
  assert.deepEqual([turbo.wins, turbo.losses], [1, 0]);
  assert.equal(turbo.deltaPts, 0); // 100% vs 100% prev turbo
});

test('range: 14d daily bars, 21d/30d grouped in 3-day buckets, delta vs prior period', () => {
  assert.equal(bucketSpanDays(7), 1);
  assert.equal(bucketSpanDays(14), 1);
  assert.equal(bucketSpanDays(21), 3);
  assert.equal(bucketSpanDays(30), 3);
  const matches = [
    match(0, true), match(13, false), // inside 14d
    match(14, true), match(20, true), // previous 14d
    match(29, false), // inside 30d only
    match(45, true), // previous 30d
  ];
  const d14 = aggregatePeriod(matches, { days: 14, mode: 'all', now: NOW });
  assert.equal(d14.days.length, 14);
  assert.deepEqual([d14.wins, d14.losses], [1, 1]);
  assert.equal(d14.deltaPts, -50); // 50% vs 100%
  assert.equal(d14.days[13].label, '25'); // day of month, today last
  const d21 = aggregatePeriod(matches, { days: 21, mode: 'all', now: NOW });
  assert.equal(d21.days.length, 7);
  assert.equal(d21.days[0].spanDays, 3);
  assert.deepEqual([d21.wins, d21.losses], [3, 1]);
  const d30 = aggregatePeriod(matches, { days: 30, mode: 'all', now: NOW });
  assert.equal(d30.days.length, 10);
  assert.deepEqual([d30.wins, d30.losses], [3, 2]);
  assert.equal(d30.deltaPts, -40); // 60% vs 100%
  assert.match(d30.days[9].label, /^\d{2}\/\d{2}$/);
  // grouped bucket sums its 3 days: today is in the last bucket
  assert.equal(d30.days[9].wins, 1);
});

test('hero rows respect mode+range selection', () => {
  const matches = [
    // hero 10: ranked 3-0 inside 7d
    match(0, true, 10), match(1, true, 10), match(2, true, 10),
    // hero 20: turbo 0-3 inside 7d, ranked 3-0 at 10 days ago
    match(0, false, 20, 12, 23, 0), match(1, false, 20, 12, 23, 0), match(2, false, 20, 12, 23, 0),
    match(10, true, 20), match(11, true, 20), match(12, true, 20),
  ];
  const ranked7 = aggregatePeriod(matches, { days: 7, mode: 'ranked', now: NOW });
  assert.equal(ranked7.bestHero?.heroId, 10);
  assert.equal(ranked7.worstHero, null);
  const all14 = aggregatePeriod(matches, { days: 14, mode: 'all', now: NOW });
  assert.equal(all14.bestHero?.heroId, 10); // 3-0 beats 3-3
  const turbo7 = aggregatePeriod(matches, { days: 7, mode: 'turbo', now: NOW });
  assert.equal(turbo7.total, 3);
  assert.equal(turbo7.bestHero?.heroId, 20);
});

test('evento Circo (game_mode 19 / lobby 12) fuera de estadísticas', async () => {
  const { isEventMatch, excludeEventMatches, filterMatches, getGeneralStats } = await import('../src/utils/matchAnalytics.ts');
  const circus = match(0, true, 30, 1, 19, 12);
  const normal = match(0, false, 5, 1, 22, 7);
  assert.equal(isEventMatch(circus), true);
  assert.equal(isEventMatch(normal), false);
  assert.deepEqual(excludeEventMatches([circus, normal]), [normal]);
  assert.deepEqual(filterMatches([circus, normal], { mode: 'all' }), [normal]);
  assert.equal(getGeneralStats([circus, normal]).total, 1);
});
