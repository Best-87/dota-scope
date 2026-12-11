import test from 'node:test';
import assert from 'node:assert/strict';
import type { Player, RecentMatch } from '../src/api/types.ts';
import {
  computeRankedLobbyMmr,
  estimateMmrFromRankTier,
  getMedalMmrRange,
  resolvePlayerMmr,
} from '../src/utils/mmrEstimator.ts';
import { estimateMmrFromRank } from '../src/utils/formatting.ts';

function makePlayer(overrides: Partial<Player> = {}): Player {
  return {
    account_id: 123456,
    rank_tier: null,
    leaderboard_rank: null,
    ...overrides,
  };
}

function makeMatch(overrides: Partial<RecentMatch> = {}): RecentMatch {
  return {
    match_id: 9001,
    player_slot: 0,
    radiant_win: true,
    duration: 2100,
    game_mode: 22,
    lobby_type: 7,
    hero_id: 1,
    start_time: 1_750_000_000,
    kills: 5,
    deaths: 3,
    assists: 10,
    gold_per_min: 550,
    xp_per_min: 620,
    hero_damage: 18000,
    tower_damage: 3000,
    hero_healing: 0,
    last_hits: 220,
    ...overrides,
  };
}

test('getMedalMmrRange usa pasos exactos de 154 (Herald-Ancient) y 200 (Divine)', () => {
  const herald1 = getMedalMmrRange(11);
  assert.deepEqual(herald1, { min: 0, max: 153, tier: 1, stars: 1, label: 'Herald 1' });

  const legend3 = getMedalMmrRange(53);
  assert.deepEqual(legend3, { min: 3388, max: 3541, tier: 5, stars: 3, label: 'Legend 3' });

  // Bug corregido: Divine debe usar pasos de 200 MMR por estrella (4620..5619)
  const divine1 = getMedalMmrRange(71);
  assert.deepEqual(divine1, { min: 4620, max: 4819, tier: 7, stars: 1, label: 'Divine 1' });

  const divine5 = getMedalMmrRange(75);
  assert.deepEqual(divine5, { min: 5420, max: 5619, tier: 7, stars: 5, label: 'Divine 5' });
  assert.equal(estimateMmrFromRankTier(75), 5520);
  assert.equal(estimateMmrFromRank(75), 5520);

  const immortal = getMedalMmrRange(80);
  assert.deepEqual(immortal, { min: 5620, max: null, tier: 8, stars: 0, label: 'Immortal' });

  assert.equal(getMedalMmrRange(null), null);
  assert.equal(getMedalMmrRange(0), null);
});

test('resolvePlayerMmr rechaza computed_mmr divergente en Immortal (caso real #577)', () => {
  const res = resolvePlayerMmr({
    player: makePlayer({
      rank_tier: 80,
      leaderboard_rank: 577,
      computed_mmr: 4633.5303,
      computed_mmr_turbo: 3954.7236,
    }),
  });

  assert.equal(res.isExact, false);
  assert.equal(res.isFloorOnly, true);
  assert.equal(res.mmr, 5620);
  assert.equal(res.displayValue, '5,620+');
  assert.equal(res.signals.computedMmrConsistentWithMedal, false);
  assert.equal(res.signals.leaderboardRank, 577);
  assert.equal(res.signals.computedMmrTurbo, 3955);
});

test('resolvePlayerMmr refina dentro del intervalo de la medalla con señales coherentes', () => {
  // Ancient 3 -> [4158, 4311], midpoint ~4235
  const rankedMatches = [
    makeMatch({ match_id: 1, start_time: 1000, lobby_type: 7, average_rank: 65 }), // Ancient 5
    makeMatch({ match_id: 2, start_time: 900, lobby_type: 7, average_rank: 64 }),  // Ancient 4
    makeMatch({ match_id: 3, start_time: 800, lobby_type: 7, average_rank: 64 }),
  ];

  const res = resolvePlayerMmr({
    player: makePlayer({
      rank_tier: 63,
      computed_mmr: 4290,
    }),
    matches: rankedMatches,
  });

  assert.equal(res.source, 'medal_refined');
  assert.equal(res.confidence, 'high');
  assert.equal(res.isExact, false);
  assert.equal(res.signals.computedMmrConsistentWithMedal, true);
  assert.ok(res.mmr !== null && res.mmr >= 4158 && res.mmr <= 4311);
  // Debe acercarse a la parte alta de Ancient 3 (por encima del punto medio 4235)
  assert.ok(res.mmr > 4235);
});

test('computeRankedLobbyMmr filtra sólo lobby_type === 7 y respeta orden temporal', () => {
  const mixedMatches = [
    makeMatch({ match_id: 1, start_time: 100, lobby_type: 0, average_rank: 21 }), // Normal -> ignorar
    makeMatch({ match_id: 2, start_time: 200, lobby_type: 7, average_rank: 55 }), // Legend 5 más reciente
    makeMatch({ match_id: 3, start_time: 150, lobby_type: 7, average_rank: 51 }), // Legend 1 anterior
  ];

  const est = computeRankedLobbyMmr(mixedMatches);
  assert.equal(est.sampleSize, 2);
  assert.ok(est.mmr !== null);
  // Legend 5 est (~3773) peso 2, Legend 1 (~3157) peso 1 => ~3568
  assert.ok(est.mmr > 3500 && est.mmr < 3650);
});

test('resolvePlayerMmr cae a ranked_lobbies, computed_opendota o unavailable según datos reales', () => {
  const lobbiesOnly = resolvePlayerMmr({
    player: makePlayer({ rank_tier: null }),
    matches: [
      makeMatch({ match_id: 1, lobby_type: 7, average_rank: 43 }),
      makeMatch({ match_id: 2, lobby_type: 7, average_rank: 43 }),
      makeMatch({ match_id: 3, lobby_type: 7, average_rank: 43 }),
      makeMatch({ match_id: 4, lobby_type: 7, average_rank: 43 }),
      makeMatch({ match_id: 5, lobby_type: 7, average_rank: 43 }),
    ],
  });
  assert.equal(lobbiesOnly.source, 'ranked_lobbies');
  assert.equal(lobbiesOnly.confidence, 'medium');
  assert.ok(lobbiesOnly.mmr !== null && lobbiesOnly.mmr >= 2618 && lobbiesOnly.mmr <= 2771);

  const computedOnly = resolvePlayerMmr({
    player: makePlayer({ rank_tier: null, computed_mmr: 3120.4 }),
  });
  assert.equal(computedOnly.source, 'computed_opendota');
  assert.equal(computedOnly.confidence, 'low');
  assert.equal(computedOnly.mmr, 3120);

  const empty = resolvePlayerMmr({ player: makePlayer() });
  assert.equal(empty.source, 'unavailable');
  assert.equal(empty.mmr, null);
  assert.equal(empty.displayValue, 'N/D');
});

test('resolvePlayerMmr prioriza MMR exacto manual o legado sin marcar estimados como exactos', () => {
  const manual = resolvePlayerMmr({
    player: makePlayer({ rank_tier: 63, computed_mmr: 4100 }),
    manualMmrRecord: { mmr: 4287, updatedAt: 1_750_000_000_000 },
  });
  assert.equal(manual.isExact, true);
  assert.equal(manual.source, 'manual_exact');
  assert.equal(manual.mmr, 4287);

  const legacy = resolvePlayerMmr({
    player: makePlayer({ rank_tier: 63, solo_competitive_rank: 4512 }),
  });
  assert.equal(legacy.isExact, true);
  assert.equal(legacy.source, 'legacy_official');
  assert.equal(legacy.mmr, 4512);
});
