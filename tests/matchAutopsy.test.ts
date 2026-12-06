import test from 'node:test';
import assert from 'node:assert/strict';
import type { MatchDetail, MatchPlayer } from '../src/api/types.ts';
import { analyzeMatchLoss } from '../src/utils/matchAutopsy.ts';

function makePlayer(overrides: Partial<MatchPlayer>): MatchPlayer {
  return {
    match_id: 9500,
    player_slot: 0,
    radiant_win: false,
    duration: 2100,
    game_mode: 22,
    lobby_type: 7,
    hero_id: 1,
    start_time: 1700000000,
    kills: 6,
    deaths: 4,
    assists: 10,
    item_0: 0,
    item_1: 0,
    item_2: 0,
    item_3: 0,
    item_4: 0,
    item_5: 0,
    net_worth: 16000,
    last_hits: 220,
    denies: 12,
    gold_per_min: 550,
    xp_per_min: 600,
    hero_damage: 18000,
    tower_damage: 2500,
    hero_healing: 0,
    ...overrides,
  };
}

function makeBaseMatch(overrides?: Partial<MatchDetail>): MatchDetail {
  const radiant: MatchPlayer[] = [
    // Pos 1 Carry (hero 1 = Anti-Mage — NOT in HEROES_BKB_OPTIONAL, let's check: use hero 8 Juggernaut/Sven? Actually hero 18 Sven or 44 PA!)
    makePlayer({
      player_slot: 0,
      hero_id: 44, // Phantom Assassin
      lane: 1,
      lane_role: 1,
      net_worth: 21000,
      gold_per_min: 610,
      last_hits: 280,
      tower_damage: 2600,
      hero_damage: 24000,
      kills: 8,
      deaths: 4,
      assists: 9,
      item_0: 145, // Battle Fury
      item_1: 168, // Desolator
    }),
    // Pos 2 Mid (hero 11 Shadow Fiend)
    makePlayer({
      player_slot: 1,
      hero_id: 11,
      lane: 2,
      lane_role: 2,
      net_worth: 18500,
      gold_per_min: 540,
      last_hits: 240,
      tower_damage: 1800,
      hero_damage: 26000,
      kills: 9,
      deaths: 5,
      assists: 10,
    }),
    // Pos 3 Offlane (hero 2 Axe — initiator)
    makePlayer({
      player_slot: 2,
      hero_id: 2,
      lane: 3,
      lane_role: 3,
      net_worth: 14500,
      gold_per_min: 430,
      last_hits: 170,
      tower_damage: 900,
      hero_damage: 19000,
      kills: 5,
      deaths: 6,
      assists: 14,
      item_0: 1, // Blink
      item_1: 127, // Blade Mail
    }),
    // Pos 4 Soft Support (hero 9 Mirana)
    makePlayer({
      player_slot: 3,
      hero_id: 9,
      lane: 3,
      lane_role: 3,
      net_worth: 9000,
      gold_per_min: 310,
      last_hits: 65,
      tower_damage: 400,
      hero_damage: 13000,
      kills: 3,
      deaths: 6,
      assists: 18,
    }),
    // Pos 5 Hard Support (hero 5 Crystal Maiden)
    makePlayer({
      player_slot: 4,
      hero_id: 5,
      lane: 1,
      lane_role: 1,
      net_worth: 5200,
      gold_per_min: 230,
      last_hits: 35,
      tower_damage: 150,
      hero_damage: 9500,
      kills: 2,
      deaths: 7,
      assists: 17,
    }),
  ];

  // Low-CC Dire lineup by default (heroes not in HEROES_HIGH_CONTROL_OR_BURST)
  const dire: MatchPlayer[] = [
    makePlayer({ player_slot: 128, hero_id: 8, lane: 1, lane_role: 1, net_worth: 22000, gold_per_min: 620 }),
    makePlayer({ player_slot: 129, hero_id: 47, lane: 2, lane_role: 2, net_worth: 19000, gold_per_min: 550 }),
    makePlayer({ player_slot: 130, hero_id: 96, lane: 3, lane_role: 3, net_worth: 16000, gold_per_min: 470 }),
    makePlayer({ player_slot: 131, hero_id: 37, lane: 3, lane_role: 3, net_worth: 11000, gold_per_min: 340 }),
    makePlayer({ player_slot: 132, hero_id: 50, lane: 1, lane_role: 1, net_worth: 9500, gold_per_min: 290 }),
  ];

  return {
    match_id: 9500,
    duration: 2100, // 35 minutes (>= 28 min)
    start_time: 1700000000,
    radiant_win: false,
    radiant_score: 27,
    dire_score: 30,
    game_mode: 22,
    lobby_type: 7,
    patch: 56,
    players: [...radiant, ...dire],
    ...overrides,
  };
}

test('Pos 1 sin BKB frente a draft rival sin presión alta de CC no genera penalización automática de BKB', () => {
  const match = makeBaseMatch();
  const result = analyzeMatchLoss(match, null, undefined, true);
  const pos1 = result.roles[1];
  assert.ok(pos1);
  assert.equal(pos1.isHeuristic, true);
  assert.ok(pos1.scoreFactors.length >= 3);

  const bkbFinding = result.findings.find((f) => f.title.includes('sin BKB'));
  assert.equal(bkbFinding, undefined);
});

test('Pos 1 sin BKB frente a >= 2 héroes rivales de control genera diagnóstico estructurado Fact vs Regla vs Interpretación', () => {
  const match = makeBaseMatch();
  // Lion (26) + Enigma (33) + Storm Spirit (17) in enemy team
  match.players[5] = makePlayer({ player_slot: 128, hero_id: 26, lane: 1, lane_role: 1 });
  match.players[6] = makePlayer({ player_slot: 129, hero_id: 17, lane: 2, lane_role: 2 });
  match.players[7] = makePlayer({ player_slot: 130, hero_id: 33, lane: 3, lane_role: 3 });

  const result = analyzeMatchLoss(match, null, undefined, true);
  const bkbFinding = result.findings.find((f) => f.title.includes('sin BKB'));
  assert.ok(bkbFinding, 'Debe generar advertencia contextual frente a alto CC rival');
  assert.ok(bkbFinding.diagnostic, 'El diagnóstico debe incluir desglose estructurado');
  assert.ok(bkbFinding.diagnostic.observedFact.includes('Black King Bar'));
  assert.ok(bkbFinding.diagnostic.ruleApplied.includes('>= 2 controles'));
  assert.ok(bkbFinding.diagnostic.interpretation.length > 10);
});

test('Pos 1 con Manta Style frente a alto CC rival obtiene acierto de alternativa defensiva sin penalización de BKB', () => {
  const match = makeBaseMatch();
  match.players[0].item_2 = 147; // Manta Style
  match.players[5] = makePlayer({ player_slot: 128, hero_id: 26, lane: 1, lane_role: 1 });
  match.players[6] = makePlayer({ player_slot: 129, hero_id: 17, lane: 2, lane_role: 2 });

  const result = analyzeMatchLoss(match, null, undefined, true);
  const bkbFinding = result.findings.find((f) => f.title.includes('sin BKB'));
  assert.equal(bkbFinding, undefined);
  assert.ok(result.roles[1]?.keyStrengths.some((s) => s.includes('alternativo')));
});

test('Diferencia dato ausente (tower_damage undefined -> N/D, objectives null) vs cero confirmado', () => {
  const matchMissing = makeBaseMatch();
  matchMissing.players = matchMissing.players.map((p) => {
    const copy = { ...p };
    delete copy.tower_damage;
    return copy;
  });

  const resMissing = analyzeMatchLoss(matchMissing, null, undefined, true);
  assert.equal(resMissing.teamScores.objectives, null);
  assert.equal(resMissing.teamScores.vision, null);
  const towerMetric = resMissing.roles[1]?.metrics.find((m) => m.label === 'Daño Torres');
  assert.equal(towerMetric?.value, 'N/D');
  assert.equal(towerMetric?.status, 'unknown');
  assert.equal(resMissing.findings.some((f) => f.category === 'objectives'), false);

  const matchZeroTower = makeBaseMatch();
  matchZeroTower.players[0].tower_damage = 0; // Pos 1 confirmed 0 while team summed 3250
  const resZero = analyzeMatchLoss(matchZeroTower, null, undefined, true);
  assert.notEqual(resZero.teamScores.objectives, null);
  const zeroFinding = resZero.findings.find((f) => f.title.includes('sin participación en daño a torres'));
  assert.ok(zeroFinding);
  assert.equal(resZero.roles[1]?.metrics.find((m) => m.label === 'Daño Torres')?.value, '0');
});

test('Pos 5 con < 6,000 net worth en 35 min no es penalizado por no tener Glimmer/Force Staff', () => {
  const match = makeBaseMatch();
  // Crystal Maiden (slot 4) has 5,200 NW and no Force/Glimmer
  const result = analyzeMatchLoss(match, null, undefined, true);
  const saveFinding = result.findings.find((f) => f.title.includes('salvación'));
  assert.equal(saveFinding, undefined);
});

test('Tipping point separa dato observado e interpretación sin afirmar Roshan o peleas no registradas', () => {
  const match = makeBaseMatch({
    radiant_gold_adv: [0, 200, 500, 900, 1200, 1800, 2400, 3100, 3600, 4200, 4500, 1000, -900, -1500],
  });
  const result = analyzeMatchLoss(match, null, undefined, true);
  assert.ok(result.tippingPoint, 'Debe detectar caída económica > 3000 oro');
  assert.ok(result.tippingPoint.observedFact);
  assert.ok(result.tippingPoint.interpretation?.includes('no registran'));
  assert.equal(result.tippingPoint.description.includes('entregó el control total'), false);
});
