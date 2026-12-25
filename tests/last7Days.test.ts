import test from 'node:test';
import assert from 'node:assert/strict';
import type { RecentMatch } from '../src/api/types.ts';
import { aggregateLast7Days } from '../src/utils/last7Days.ts';

const NOW = new Date(2026, 11, 25, 20, 0, 0); // viernes 25/12/2026 local

function match(daysAgo: number, won: boolean, heroId = 1, hour = 12): RecentMatch {
  const d = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - daysAgo, hour);
  return {
    match_id: Math.random(),
    player_slot: 0, // Radiant
    radiant_win: won,
    duration: 2100,
    game_mode: 22,
    lobby_type: 7,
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
