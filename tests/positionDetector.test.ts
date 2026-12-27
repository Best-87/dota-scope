import test from 'node:test';
import assert from 'node:assert/strict';
import type { MatchPlayer, RecentMatch } from '../src/api/types.ts';
import {
  detectTeamPositions,
  detectSoloMatchPosition,
  setPlayerManualPosition,
} from '../src/utils/positionDetector.ts';
import { getLaningRoles } from '../src/utils/opendotaLaning.ts';
import { assignPositionsDetailed } from '../src/utils/matchAutopsy.ts';

function makePlayer(overrides: Partial<MatchPlayer>): MatchPlayer {
  return {
    match_id: 9001,
    player_slot: 0,
    radiant_win: true,
    duration: 2100,
    game_mode: 22,
    lobby_type: 7,
    hero_id: 1,
    start_time: 1700000000,
    kills: 5,
    deaths: 3,
    assists: 8,
    item_0: 0,
    item_1: 0,
    item_2: 0,
    item_3: 0,
    item_4: 0,
    item_5: 0,
    net_worth: 12000,
    last_hits: 150,
    denies: 8,
    gold_per_min: 450,
    xp_per_min: 500,
    hero_damage: 15000,
    tower_damage: 2000,
    hero_healing: 0,
    ...overrides,
  };
}

function makeSoloMatch(overrides: Partial<RecentMatch>): RecentMatch {
  return {
    match_id: 9002,
    player_slot: 0,
    radiant_win: true,
    duration: 2100,
    game_mode: 22,
    lobby_type: 7,
    hero_id: 1,
    start_time: 1700000000,
    kills: 4,
    deaths: 4,
    assists: 10,
    ...overrides,
  };
}

test('Carry y Hard Support compartiendo Safe Lane en Radiant (incluye lh_t@10)', () => {
  const team = [
    makePlayer({ player_slot: 0, hero_id: 8, lane: 1, lane_role: 1, last_hits: 280, gold_per_min: 620, net_worth: 22000, lh_t: [0, 3, 7, 12, 18, 25, 33, 40, 48, 56, 65] }), // Juggernaut Carry
    makePlayer({ player_slot: 1, hero_id: 5, lane: 1, lane_role: 1, last_hits: 32, gold_per_min: 260, net_worth: 8000, lh_t: [0, 0, 1, 1, 2, 2, 3, 4, 4, 5, 6] }),    // Crystal Maiden Pos 5
    makePlayer({ player_slot: 2, hero_id: 17, lane: 2, lane_role: 2, last_hits: 230, gold_per_min: 560, net_worth: 19500 }), // Storm Mid
    makePlayer({ player_slot: 3, hero_id: 129, lane: 3, lane_role: 3, last_hits: 175, gold_per_min: 460, net_worth: 15500 }), // Mars Offlane
    makePlayer({ player_slot: 4, hero_id: 123, lane: 3, lane_role: 3, last_hits: 48, gold_per_min: 315, net_worth: 10500 }),  // Hoodwink Pos 4
  ];

  const roles = detectTeamPositions(team);
  assert.equal(roles.get(1)?.player.player_slot, 0);
  assert.equal(roles.get(1)?.confidence, 'high');
  assert.equal(roles.get(5)?.player.player_slot, 1);
  assert.equal(roles.get(5)?.confidence, 'high');
  assert.equal(roles.get(2)?.player.player_slot, 2);
  assert.equal(roles.get(3)?.player.player_slot, 3);
  assert.equal(roles.get(4)?.player.player_slot, 4);
});

test('Offlaner y Soft Support compartiendo Offlane en Dire (Safe=3, Off=1)', () => {
  const direTeam = [
    makePlayer({ player_slot: 128, hero_id: 44, lane: 3, lane_role: 1, last_hits: 310, gold_per_min: 650, net_worth: 24000 }), // PA Dire Safe Pos 1
    makePlayer({ player_slot: 129, hero_id: 26, lane: 3, lane_role: 1, last_hits: 28, gold_per_min: 255, net_worth: 7500 }),   // Lion Dire Safe Pos 5
    makePlayer({ player_slot: 130, hero_id: 74, lane: 2, lane_role: 2, last_hits: 220, gold_per_min: 550, net_worth: 19000 }), // Invoker Mid
    makePlayer({ player_slot: 131, hero_id: 96, lane: 1, lane_role: 3, last_hits: 185, gold_per_min: 470, net_worth: 16500 }), // Centaur Dire Off Pos 3
    makePlayer({ player_slot: 132, hero_id: 86, lane: 1, lane_role: 3, last_hits: 42, gold_per_min: 310, net_worth: 9800 }),   // Rubick Dire Off Pos 4
  ];

  const roles = detectTeamPositions(direTeam);
  assert.equal(roles.get(1)?.player.player_slot, 128);
  assert.equal(roles.get(5)?.player.player_slot, 129);
  assert.equal(roles.get(2)?.player.player_slot, 130);
  assert.equal(roles.get(3)?.player.player_slot, 131);
  assert.equal(roles.get(4)?.player.player_slot, 132);
});

test('Héroes flexibles (NP Carry, Windranger Mid, Pudge Pos 5, Mirana Pos 4)', () => {
  // Nature's Prophet (53, arquetipo 3) jugando Pos 1 en Safe Lane frente a Pudge (14, arquetipo 4) jugando Pos 5
  const team = [
    makePlayer({ player_slot: 0, hero_id: 53, lane: 1, lane_role: 1, last_hits: 320, gold_per_min: 690, net_worth: 26000 }), // NP Pos 1
    makePlayer({ player_slot: 1, hero_id: 14, lane: 1, lane_role: 1, last_hits: 35, gold_per_min: 270, net_worth: 8500 }),   // Pudge Pos 5
    makePlayer({ player_slot: 2, hero_id: 21, lane: 2, lane_role: 2, last_hits: 210, gold_per_min: 540, net_worth: 18500 }), // Windranger Pos 2
    makePlayer({ player_slot: 3, hero_id: 2, lane: 3, lane_role: 3, last_hits: 170, gold_per_min: 460, net_worth: 15000 }),  // Axe Pos 3
    makePlayer({ player_slot: 4, hero_id: 9, lane: 3, lane_role: 3, is_roaming: true, last_hits: 55, gold_per_min: 330, net_worth: 11000 }), // Mirana Pos 4 roamer
  ];

  const roles = detectTeamPositions(team);
  assert.equal(roles.get(1)?.player.hero_id, 53);
  assert.equal(roles.get(5)?.player.hero_id, 14);
  assert.equal(roles.get(2)?.player.hero_id, 21);
  assert.equal(roles.get(3)?.player.hero_id, 2);
  assert.equal(roles.get(4)?.player.hero_id, 9);

  // En historial individual (RecentMatch), Pudge con lane_role=1 y bajo farm es Pos 5 (no Pos 1!)
  const soloPudge5 = detectSoloMatchPosition(
    makeSoloMatch({ hero_id: 14, player_slot: 0, lane: 1, lane_role: 1, last_hits: 34, gold_per_min: 270, duration: 2100 })
  );
  assert.equal(soloPudge5.position, 5);
  assert.equal(soloPudge5.confidence, 'high');

  // NP con lane_role=1 y alto farm es Pos 1
  const soloNp1 = detectSoloMatchPosition(
    makeSoloMatch({ hero_id: 53, player_slot: 0, lane: 1, lane_role: 1, last_hits: 300, gold_per_min: 660, duration: 2100 })
  );
  assert.equal(soloNp1.position, 1);
  assert.equal(soloNp1.confidence, 'high');

  // Windranger en Mid es Pos 2
  const soloWr2 = detectSoloMatchPosition(
    makeSoloMatch({ hero_id: 21, player_slot: 0, lane: 2, lane_role: 2, last_hits: 210, gold_per_min: 540, duration: 2100 })
  );
  assert.equal(soloWr2.position, 2);
});

test('Partidas sin datos de línea marcan confianza baja/media y isEstimated=true; sin datos suficientes devuelve indeterminada', () => {
  // Equipo sin lane ni lane_role, solo distribución de farm
  const unparsedTeam = [
    makePlayer({ player_slot: 0, hero_id: 9, last_hits: 300, gold_per_min: 610, net_worth: 22000 }), // Mirana carry por farm
    makePlayer({ player_slot: 1, hero_id: 11, last_hits: 240, gold_per_min: 550, net_worth: 19000 }),
    makePlayer({ player_slot: 2, hero_id: 29, last_hits: 150, gold_per_min: 420, net_worth: 14000 }),
    makePlayer({ player_slot: 3, hero_id: 7, last_hits: 60, gold_per_min: 310, net_worth: 9500 }),
    makePlayer({ player_slot: 4, hero_id: 30, last_hits: 25, gold_per_min: 240, net_worth: 7000 }),
  ];

  const roles = detectTeamPositions(unparsedTeam);
  assert.equal(roles.get(1)?.player.hero_id, 9);
  assert.equal(roles.get(1)?.isEstimated, true);
  assert.notEqual(roles.get(1)?.confidence, 'high');
  assert.equal(roles.get(5)?.player.hero_id, 30);

  // Solo match con lane_role=1 pero SIN last_hits ni gold_per_min → indeterminada (null)
  const ambiguousSafe = detectSoloMatchPosition(
    makeSoloMatch({ hero_id: 9, lane_role: 1 })
  );
  assert.equal(ambiguousSafe.position, null);
  assert.equal(ambiguousSafe.confidence, 'unknown');

  // Solo match sin lane ni farm → indeterminada (null)
  const noTelemetry = detectSoloMatchPosition(
    makeSoloMatch({ hero_id: 14 })
  );
  assert.equal(noTelemetry.position, null);
  assert.equal(noTelemetry.confidence, 'unknown');
});

test('Asignaciones manuales tienen prioridad máxima sobre telemetría y datos inconsistentes', () => {
  const team = [
    makePlayer({ player_slot: 0, hero_id: 8, lane: 1, lane_role: 1, last_hits: 250, gold_per_min: 580 }),
    makePlayer({ player_slot: 1, hero_id: 5, lane: 1, lane_role: 1, last_hits: 30, gold_per_min: 250 }),
    makePlayer({ player_slot: 2, hero_id: 17, lane: 2, lane_role: 2, last_hits: 200, gold_per_min: 520 }),
    makePlayer({ player_slot: 3, hero_id: 2, lane: 3, lane_role: 3, last_hits: 160, gold_per_min: 440 }),
    makePlayer({ player_slot: 4, hero_id: 86, lane: 3, lane_role: 3, last_hits: 40, gold_per_min: 300 }),
  ];

  const overrides = { 1: 1, 5: 0 } as Record<1 | 2 | 3 | 4 | 5, number>;
  const roles = detectTeamPositions(team, overrides);
  assert.equal(roles.get(1)?.player.player_slot, 1);
  assert.equal(roles.get(1)?.isManualOverride, true);
  assert.equal(roles.get(1)?.confidence, 'high');
  assert.equal(roles.get(5)?.player.player_slot, 0);
  assert.equal(roles.get(5)?.isManualOverride, true);
});

test('Datos completamente vacíos o inconsistentes no generan asignaciones inventadas', () => {
  const emptyStatsTeam = [0, 1, 2, 3, 4].map((slot) =>
    makePlayer({
      player_slot: slot,
      hero_id: slot + 1,
      last_hits: 0,
      gold_per_min: 0,
      net_worth: 0,
    })
  );

  const roles = detectTeamPositions(emptyStatsTeam);
  assert.equal(roles.size, 0);
});

test('Consistencia exacta entre detectTeamPositions, getLaningRoles y assignPositionsDetailed', () => {
  const team = [
    makePlayer({ player_slot: 0, hero_id: 1, lane: 1, lane_role: 1, last_hits: 290, gold_per_min: 640, net_worth: 23000 }),
    makePlayer({ player_slot: 1, hero_id: 5, lane: 1, lane_role: 1, last_hits: 25, gold_per_min: 245, net_worth: 7200 }),
    makePlayer({ player_slot: 2, hero_id: 74, lane: 2, lane_role: 2, last_hits: 210, gold_per_min: 545, net_worth: 19200 }),
    makePlayer({ player_slot: 3, hero_id: 129, lane: 3, lane_role: 3, last_hits: 170, gold_per_min: 455, net_worth: 15800 }),
    makePlayer({ player_slot: 4, hero_id: 100, lane: 3, lane_role: 3, is_roaming: true, last_hits: 35, gold_per_min: 300, net_worth: 9500 }),
  ];

  const direct = detectTeamPositions(team);
  const autopsyRoles = assignPositionsDetailed(team);
  const laningRoles = getLaningRoles(team, true);

  assert.equal(autopsyRoles.get(1)?.player.player_slot, direct.get(1)?.player.player_slot);
  assert.equal(autopsyRoles.get(2)?.player.player_slot, direct.get(2)?.player.player_slot);
  assert.equal(autopsyRoles.get(3)?.player.player_slot, direct.get(3)?.player.player_slot);
  assert.equal(autopsyRoles.get(4)?.player.player_slot, direct.get(4)?.player.player_slot);
  assert.equal(autopsyRoles.get(5)?.player.player_slot, direct.get(5)?.player.player_slot);

  assert.equal(laningRoles.carry?.player_slot, direct.get(1)?.player.player_slot);
  assert.equal(laningRoles.midlane?.player_slot, direct.get(2)?.player.player_slot);
  assert.equal(laningRoles.offlane?.player_slot, direct.get(3)?.player.player_slot);
  assert.equal(laningRoles.softSupport?.player_slot, direct.get(4)?.player.player_slot);
  assert.equal(laningRoles.hardSupport?.player_slot, direct.get(5)?.player.player_slot);
});

test('setPlayerManualPosition intercambia roles sin colisiones y se sincroniza con getLaningRoles', () => {
  const team = [
    makePlayer({ player_slot: 0, hero_id: 1, lane: 1, lane_role: 1, last_hits: 290, gold_per_min: 640, net_worth: 23000 }),
    makePlayer({ player_slot: 1, hero_id: 5, lane: 1, lane_role: 1, last_hits: 25, gold_per_min: 245, net_worth: 7200 }),
    makePlayer({ player_slot: 2, hero_id: 74, lane: 2, lane_role: 2, last_hits: 210, gold_per_min: 545, net_worth: 19200 }),
    makePlayer({ player_slot: 3, hero_id: 129, lane: 3, lane_role: 3, last_hits: 170, gold_per_min: 455, net_worth: 15800 }),
    makePlayer({ player_slot: 4, hero_id: 100, lane: 3, lane_role: 3, is_roaming: true, last_hits: 35, gold_per_min: 300, net_worth: 9500 }),
  ];

  // Reasignar slot 0 (era Pos 1) a Pos 3 (era slot 3) -> deben intercambiarse limpiamente
  const overrides = setPlayerManualPosition(team, undefined, 0, 3);
  assert.equal(overrides[3], 0);
  assert.equal(overrides[1], 3);

  const detected = detectTeamPositions(team, overrides);
  const laning = getLaningRoles(team, true, overrides);
  assert.equal(detected.get(3)?.player.player_slot, 0);
  assert.equal(detected.get(3)?.isManualOverride, true);
  assert.equal(detected.get(1)?.player.player_slot, 3);
  assert.equal(laning.offlane?.player_slot, 0);
  assert.equal(laning.carry?.player_slot, 3);
});

test('heroPositionLabel: Silencer/Invoker jugados mid no salen Carry', async () => {
  const { heroPositionLabel } = await import('../src/utils/positionDetector.ts');
  const mid = (hero_id: number) => makeSoloMatch({ hero_id, lane: 2, lane_role: 2, last_hits: 220, gold_per_min: 550 });
  assert.equal(heroPositionLabel(75, [mid(75), mid(75), mid(75)]), 'Mid');
  assert.equal(heroPositionLabel(74, [mid(74), mid(74)]), 'Mid');
  // Sin partidas: rol principal competitivo, nunca el atributo Carry de OpenDota
  assert.equal(heroPositionLabel(74), 'Mid');
  assert.equal(heroPositionLabel(75), 'Pos 5');
  assert.equal(heroPositionLabel(1), 'Carry');
  assert.equal(heroPositionLabel(7), 'Pos 4');
});
