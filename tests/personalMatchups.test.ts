import test from 'node:test';
import assert from 'node:assert/strict';
import type { MatchDetail, MatchPlayer } from '../src/api/types.ts';
import { computePersonalMatchups } from '../src/utils/personalMatchups.ts';
import {
  getCachedMatchFromDb,
  getLocalCachedMatch,
  saveCachedMatchToDb,
  saveLocalCachedMatch,
} from '../src/utils/matchCacheDb.ts';

function makePlayer(overrides: Partial<MatchPlayer>): MatchPlayer {
  return {
    match_id: 1,
    player_slot: 0,
    radiant_win: true,
    duration: 2100,
    game_mode: 22,
    lobby_type: 7,
    hero_id: 44,
    start_time: 1_700_000_000,
    kills: 8,
    deaths: 3,
    assists: 10,
    item_0: 0,
    item_1: 0,
    item_2: 0,
    item_3: 0,
    item_4: 0,
    item_5: 0,
    net_worth: 18000,
    last_hits: 220,
    denies: 10,
    gold_per_min: 580,
    xp_per_min: 640,
    hero_damage: 20000,
    tower_damage: 3000,
    hero_healing: 0,
    ...overrides,
  };
}

function makeDetailedMatch(
  matchId: number,
  radiantWin: boolean,
  enemyCarryHeroId: number,
  myHeroId = 44,
  myPos: 1 | 5 = 1
): MatchDetail {
  const radiant: MatchPlayer[] = [
    makePlayer({
      match_id: matchId,
      player_slot: 0,
      account_id: 999,
      hero_id: myHeroId,
      lane: 1,
      lane_role: 1,
      net_worth: myPos === 1 ? 22000 : 6000,
      gold_per_min: myPos === 1 ? 610 : 240,
      last_hits: myPos === 1 ? 260 : 30,
    }),
    makePlayer({ match_id: matchId, player_slot: 1, hero_id: 11, lane: 2, lane_role: 2, net_worth: 19000 }),
    makePlayer({ match_id: matchId, player_slot: 2, hero_id: 2, lane: 3, lane_role: 3, net_worth: 15000 }),
    makePlayer({ match_id: matchId, player_slot: 3, hero_id: 9, lane: 3, lane_role: 3, net_worth: 10000 }),
    makePlayer({
      match_id: matchId,
      player_slot: 4,
      hero_id: 5,
      lane: 1,
      lane_role: 1,
      net_worth: myPos === 1 ? 6500 : 21000,
      gold_per_min: myPos === 1 ? 250 : 600,
      last_hits: myPos === 1 ? 35 : 250,
    }),
  ];
  const dire: MatchPlayer[] = [
    makePlayer({ match_id: matchId, player_slot: 128, hero_id: enemyCarryHeroId, lane: 1, lane_role: 1 }),
    makePlayer({ match_id: matchId, player_slot: 129, hero_id: 17, lane: 2, lane_role: 2 }),
    makePlayer({ match_id: matchId, player_slot: 130, hero_id: 29, lane: 3, lane_role: 3 }),
    makePlayer({ match_id: matchId, player_slot: 131, hero_id: 26, lane: 3, lane_role: 3 }),
    makePlayer({ match_id: matchId, player_slot: 132, hero_id: 50, lane: 1, lane_role: 1 }),
  ];

  return {
    match_id: matchId,
    duration: 2100,
    start_time: 1_700_000_000 + matchId * 100,
    radiant_win: radiantWin,
    radiant_score: radiantWin ? 35 : 18,
    dire_score: radiantWin ? 18 : 35,
    game_mode: 22,
    lobby_type: 7,
    version: 22,
    players: [...radiant, ...dire],
  };
}

test('computePersonalMatchups exige >=5 encuentros y filtra por posición usando detectTeamPositions', () => {
  // 5 partidas como Pos 1 contra Axe/Enemy Carry #18 (Sven) -> 4V/1D = 80% WR
  // 2 partidas contra Medusa (#94) -> descartada por muestra < 5
  // 1 partida como Pos 5 contra Sven (#18) -> excluida al filtrar Pos 1
  const detailedMatches: MatchDetail[] = [
    makeDetailedMatch(101, true, 18, 44, 1),
    makeDetailedMatch(102, true, 18, 44, 1),
    makeDetailedMatch(103, true, 18, 44, 1),
    makeDetailedMatch(104, true, 18, 44, 1),
    makeDetailedMatch(105, false, 18, 44, 1),
    makeDetailedMatch(106, false, 94, 44, 1),
    makeDetailedMatch(107, false, 94, 44, 1),
    makeDetailedMatch(108, false, 18, 5, 5), // Pos 5 -> no entra en filtro Pos 1
  ];

  const pos1Only = computePersonalMatchups({
    detailedMatches: [...detailedMatches, detailedMatches[0]], // incluye duplicado de match_id
    accountId: 999,
    positionFilter: 1,
    minSampleGames: 5,
  });

  assert.equal(pos1Only.analyzedMatches, 7, 'Debe deduplicar por match_id y excluir partida Pos 5');
  const vsSven = pos1Only.allQualified.find((e) => e.enemyHeroId === 18);
  assert.ok(vsSven);
  assert.equal(vsSven.games, 5);
  assert.equal(vsSven.winrate, 80);

  // Medusa solo aparece 2 veces -> no debe aparecer en allQualified con minSampleGames=5
  assert.equal(
    pos1Only.allQualified.some((e) => e.enemyHeroId === 94),
    false
  );
});

test('matchCacheDb maneja entornos sin indexedDB/localStorage y TTL de 7 días sin errores', async () => {
  const sample = makeDetailedMatch(777, true, 18, 44, 1);
  await assert.doesNotReject(async () => {
    await saveCachedMatchToDb(sample);
    await getCachedMatchFromDb(777);
  });

  // Simular localStorage en memoria para validar caché LRU y expiración de 7 días
  const mem = new Map<string, string>();
  const origLs = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
  };

  try {
    const t0 = 1_700_000_000_000;
    saveLocalCachedMatch(sample, t0);
    assert.equal(getLocalCachedMatch(777, t0 + 1000)?.data.match_id, 777);
    // Expirado tras > 7 días
    assert.equal(getLocalCachedMatch(777, t0 + 8 * 24 * 60 * 60 * 1000), null);
  } finally {
    (globalThis as { localStorage?: unknown }).localStorage = origLs;
  }
});
