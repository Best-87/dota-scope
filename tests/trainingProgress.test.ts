import test from 'node:test';
import assert from 'node:assert/strict';
import type { RecentMatch } from '../src/api/types.ts';
import {
  computeHistoricalPeriod,
  computeWeeklyProgress,
  detectTrainingGoalSuggestions,
  evaluateTrainingGoal,
  type TrainingGoal,
} from '../src/utils/trainingProgress.ts';

function makeMatch(overrides: Partial<RecentMatch>): RecentMatch {
  return {
    match_id: 1000,
    player_slot: 0,
    radiant_win: true,
    duration: 2100,
    game_mode: 22,
    lobby_type: 7,
    hero_id: 1,
    start_time: 1_700_000_000,
    kills: 6,
    deaths: 4,
    assists: 10,
    gold_per_min: 540,
    xp_per_min: 620,
    hero_damage: 18000,
    tower_damage: 2500,
    hero_healing: 0,
    last_hits: 210,
    ...overrides,
  };
}

test('detectTrainingGoalSuggestions exige muestra mínima (>=8) y detecta exceso de muertes o caída de GPM', () => {
  const smallSample = [makeMatch({ match_id: 1 }), makeMatch({ match_id: 2 })];
  assert.equal(detectTrainingGoalSuggestions(smallSample).length, 0);

  const highDeathMatches: RecentMatch[] = Array.from({ length: 12 }, (_, idx) =>
    makeMatch({
      match_id: 2000 + idx,
      deaths: idx % 2 === 0 ? 10 : 8,
      radiant_win: idx < 4,
      gold_per_min: idx < 6 ? 390 : 480, // bloque reciente bajó de 480 a 390
    })
  );

  const suggestions = detectTrainingGoalSuggestions(highDeathMatches);
  assert.ok(suggestions.some((s) => s.metric === 'max_avg_deaths'));
  assert.ok(suggestions.some((s) => s.metric === 'min_avg_gpm'));
});

test('evaluateTrainingGoal mide progreso solo en partidas posteriores y clasifica active, achieved y missed', () => {
  const goal: TrainingGoal = {
    id: 'g1',
    accountId: 123,
    title: 'Reducir muertes <= 6.5',
    metric: 'max_avg_deaths',
    targetValue: 6.5,
    baselineValue: 8.5,
    targetGames: 4,
    createdAtSec: 1_700_000_000,
    baselineMatchId: 5000,
  };

  // Partidas previas no deben contarse
  const preMatches = [
    makeMatch({ match_id: 4998, start_time: 1_699_990_000, deaths: 15 }),
    makeMatch({ match_id: 4999, start_time: 1_699_995_000, deaths: 15 }),
  ];

  // 2 partidas posteriores -> active (50%)
  const inProgress = evaluateTrainingGoal(goal, [
    ...preMatches,
    makeMatch({ match_id: 5001, start_time: 1_700_005_000, deaths: 4 }),
    makeMatch({ match_id: 5002, start_time: 1_700_010_000, deaths: 5 }),
  ]);
  assert.equal(inProgress.status, 'active');
  assert.equal(inProgress.evaluatedGames, 2);
  assert.equal(inProgress.currentValue, 4.5);
  assert.equal(inProgress.progressPct, 50);

  // 4 partidas posteriores cumpliendo objetivo -> achieved
  const achieved = evaluateTrainingGoal(goal, [
    ...preMatches,
    makeMatch({ match_id: 5001, start_time: 1_700_005_000, deaths: 4 }),
    makeMatch({ match_id: 5002, start_time: 1_700_010_000, deaths: 5 }),
    makeMatch({ match_id: 5003, start_time: 1_700_015_000, deaths: 6 }),
    makeMatch({ match_id: 5004, start_time: 1_700_020_000, deaths: 5 }),
  ]);
  assert.equal(achieved.status, 'achieved');
  assert.equal(achieved.currentValue, 5);

  // 4 partidas posteriores sin cumplir -> missed
  const missed = evaluateTrainingGoal(goal, [
    makeMatch({ match_id: 5001, start_time: 1_700_005_000, deaths: 9 }),
    makeMatch({ match_id: 5002, start_time: 1_700_010_000, deaths: 8 }),
    makeMatch({ match_id: 5003, start_time: 1_700_015_000, deaths: 9 }),
    makeMatch({ match_id: 5004, start_time: 1_700_020_000, deaths: 7 }),
  ]);
  assert.equal(missed.status, 'missed');
  assert.equal(missed.currentValue, 8.3);
});

test('computeHistoricalPeriod resume ventanas 7/14/30/60d, tendencia y respeta ausencia de GPM sin volverlo 0', () => {
  const nowSec = 1_700_000_000 + 40 * 86_400; // 40 días después del inicio
  const recentWinStart = nowSec - 2 * 86_400;
  const oldLossStart = nowSec - 25 * 86_400;

  const matches: RecentMatch[] = [
    // 4 victorias en últimos 7 días (sin gold_per_min en 1 de ellas -> undefined)
    makeMatch({ match_id: 10, start_time: recentWinStart, hero_id: 44, radiant_win: true, gold_per_min: 600 }),
    makeMatch({ match_id: 9, start_time: recentWinStart - 3600, hero_id: 44, radiant_win: true, gold_per_min: 700 }),
    makeMatch({ match_id: 8, start_time: recentWinStart - 7200, hero_id: 44, radiant_win: true, gold_per_min: 650 }),
    makeMatch({ match_id: 7, start_time: recentWinStart - 10800, hero_id: 8, radiant_win: true, gold_per_min: undefined as unknown as number }),
    // 4 derrotas hace 25 días (solo entran en 30d y 60d)
    makeMatch({ match_id: 4, start_time: oldLossStart, hero_id: 11, radiant_win: false, gold_per_min: 400 }),
    makeMatch({ match_id: 3, start_time: oldLossStart - 3600, hero_id: 11, radiant_win: false, gold_per_min: 420 }),
    makeMatch({ match_id: 2, start_time: oldLossStart - 7200, hero_id: 11, radiant_win: false, gold_per_min: 430 }),
    makeMatch({ match_id: 1, start_time: oldLossStart - 10800, hero_id: 2, radiant_win: false, gold_per_min: 350 }),
  ];

  const p7 = computeHistoricalPeriod(matches, 7, nowSec);
  assert.equal(p7.matchesCount, 4);
  assert.equal(p7.winrate, 100);
  assert.equal(p7.avgGpm, 650); // promedio solo de 3 con dato (600+700+650)/3
  assert.equal(p7.trend, 'insufficient_data'); // < 6 partidas
  assert.equal(p7.topHero?.heroId, 44);
  assert.equal(p7.topHero?.winrate, 100);

  const p30 = computeHistoricalPeriod(matches, 30, nowSec);
  assert.equal(p30.matchesCount, 8);
  assert.equal(p30.winrate, 50);
  assert.equal(p30.trend, 'improving'); // 100% reciente vs 0% anterior
});

test('computeWeeklyProgress agrupa cronológicamente por semanas y preserva null si falta GPM/XPM', () => {
  const week1 = Date.UTC(2026, 10, 2, 12, 0, 0) / 1000;
  const week2 = Date.UTC(2026, 10, 9, 12, 0, 0) / 1000;

  const weekly = computeWeeklyProgress([
    makeMatch({ match_id: 2, start_time: week2, radiant_win: false, gold_per_min: undefined as unknown as number, xp_per_min: undefined as unknown as number }),
    makeMatch({ match_id: 1, start_time: week1, radiant_win: true, gold_per_min: 620, xp_per_min: 710 }),
  ]);

  assert.equal(weekly.length, 2);
  assert.equal(weekly[0].avgGpm, 620);
  assert.equal(weekly[0].winrate, 100);
  assert.equal(weekly[1].avgGpm, null);
  assert.equal(weekly[1].avgXpm, null);
  assert.equal(weekly[1].winrate, 0);
});
