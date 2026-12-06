import test from 'node:test';
import assert from 'node:assert/strict';
import type { MatchDetail, MatchPlayer } from '../src/api/types.ts';
import { analyzeMatchLoss } from '../src/utils/matchAutopsy.ts';
import {
  buildPrompt,
  generateLocalCoachAnalysis,
  parseAiJson,
} from '../src/hooks/useGeminiAnalysis.ts';
import {
  GEMINI_DEFAULT_KEY,
  clearGeminiKey,
  getStoredGeminiKey,
  isValidGeminiKeyFormat,
  saveGeminiKey,
} from '../src/config/ai.ts';

function makePlayer(overrides: Partial<MatchPlayer>): MatchPlayer {
  return {
    match_id: 9600,
    player_slot: 0,
    radiant_win: false,
    duration: 2100,
    game_mode: 22,
    lobby_type: 7,
    hero_id: 1,
    start_time: 1700000000,
    kills: 4,
    deaths: 6,
    assists: 8,
    item_0: 0,
    item_1: 0,
    item_2: 0,
    item_3: 0,
    item_4: 0,
    item_5: 0,
    net_worth: 13000,
    last_hits: 180,
    denies: 10,
    gold_per_min: 460,
    xp_per_min: 510,
    hero_damage: 14000,
    tower_damage: 1200,
    hero_healing: 0,
    ...overrides,
  };
}

function makeTestMatch(overrides?: Partial<MatchDetail>): MatchDetail {
  const radiant: MatchPlayer[] = [
    makePlayer({ player_slot: 0, hero_id: 44, lane: 1, lane_role: 1, net_worth: 18000, gold_per_min: 520, last_hits: 230 }),
    makePlayer({ player_slot: 1, hero_id: 11, lane: 2, lane_role: 2, net_worth: 16000, gold_per_min: 480, last_hits: 210 }),
    makePlayer({ player_slot: 2, hero_id: 2, lane: 3, lane_role: 3, net_worth: 12000, gold_per_min: 390, last_hits: 140 }),
    makePlayer({ player_slot: 3, hero_id: 9, lane: 3, lane_role: 3, net_worth: 8000, gold_per_min: 280, last_hits: 55 }),
    makePlayer({ player_slot: 4, hero_id: 5, lane: 1, lane_role: 1, net_worth: 4800, gold_per_min: 210, last_hits: 30 }),
  ];
  const dire: MatchPlayer[] = [
    makePlayer({ player_slot: 128, hero_id: 26, lane: 1, lane_role: 1, net_worth: 22000, gold_per_min: 610 }),
    makePlayer({ player_slot: 129, hero_id: 17, lane: 2, lane_role: 2, net_worth: 20000, gold_per_min: 580 }),
    makePlayer({ player_slot: 130, hero_id: 33, lane: 3, lane_role: 3, net_worth: 16000, gold_per_min: 470 }),
    makePlayer({ player_slot: 131, hero_id: 37, lane: 3, lane_role: 3, net_worth: 11000, gold_per_min: 340 }),
    makePlayer({ player_slot: 132, hero_id: 50, lane: 1, lane_role: 1, net_worth: 9500, gold_per_min: 290 }),
  ];

  return {
    match_id: 9600,
    duration: 2100,
    start_time: 1700000000,
    radiant_win: false,
    radiant_score: 20,
    dire_score: 34,
    game_mode: 22,
    lobby_type: 7,
    patch: 56,
    radiant_gold_adv: [0, 300, 700, 1200, 1900, 2600, 3400, 4100, 4600, 4800, 1100, -1400, -2500],
    players: [...radiant, ...dire],
    ...overrides,
  };
}

const HERO_NAMES: Record<number, string> = {
  44: 'Phantom Assassin',
  11: 'Shadow Fiend',
  2: 'Axe',
  9: 'Mirana',
  5: 'Crystal Maiden',
};

test('generateLocalCoachAnalysis separa hechos de hipótesis y evita causalidad falsa ante caídas de oro', () => {
  const match = makeTestMatch();
  const autopsy = analyzeMatchLoss(match, null, undefined, true);
  const analysis = generateLocalCoachAnalysis(match, autopsy, HERO_NAMES);

  assert.equal(analysis.providerType, 'local');
  assert.ok(analysis.knownFacts && analysis.knownFacts.length >= 2);
  assert.ok(analysis.hypotheses && analysis.hypotheses.length >= 1);
  assert.equal(analysis.summary.includes('otorgó control total'), false);
  assert.ok(analysis.summary.includes('no confirman si estuvo ligado a Roshan'));
  assert.ok(analysis.hypotheses.some((h) => h.includes('no permite confirmar')));
});

test('generateLocalCoachAnalysis maneja partidas sin parsear ni tower_damage sin imprimir null/100', () => {
  const match = makeTestMatch({ radiant_gold_adv: undefined });
  match.players = match.players.map((p) => {
    const copy = { ...p };
    delete copy.tower_damage;
    return copy;
  });

  const autopsy = analyzeMatchLoss(match, null, undefined, true);
  const analysis = generateLocalCoachAnalysis(match, autopsy, HERO_NAMES);

  const combined = JSON.stringify(analysis);
  assert.equal(combined.includes('null/100'), false);
  assert.ok(analysis.limitations && analysis.limitations.some((l) => l.includes('sin parsear')));
  assert.ok(analysis.limitations.some((l) => l.includes('tower_damage')));
  assert.ok(analysis.generalTips.some((t) => t.includes('Visión no evaluable')));
});

test('buildPrompt incluye límites de telemetría y prohibición explícita de inventar peleas o causalidad', () => {
  const match = makeTestMatch();
  const autopsy = analyzeMatchLoss(match, null, undefined, true);
  const prompt = buildPrompt(match, autopsy, HERO_NAMES);

  assert.ok(prompt.includes('NO (solo resumen sin parsear'));
  assert.ok(prompt.includes('NO inventes peleas grupales, Roshan'));
  assert.ok(prompt.includes('PROHIBIDO afirmar causalidad'));
  assert.ok(prompt.includes('knownFacts'));
});

test('parseAiJson limpia bloques markdown y preserva tipo de proveedor', () => {
  const raw = '```json\n{"summary":"Hecho: prueba","knownFacts":["A"],"hypotheses":["B"],"limitations":[],"keyMoments":["K1"],"perRoleAdvice":[],"generalTips":["G1"]}\n```';
  const parsed = parseAiJson(raw, 'Gemini AI (gemini-2.5-flash)', 'gemini');
  assert.equal(parsed.providerType, 'gemini');
  assert.equal(parsed.summary, 'Hecho: prueba');
  assert.deepEqual(parsed.knownFacts, ['A']);
  assert.deepEqual(parsed.hypotheses, ['B']);
});

test('src/config/ai no embebe claves en GEMINI_DEFAULT_KEY y valida formato BYOK', () => {
  assert.equal(GEMINI_DEFAULT_KEY, '');
  assert.equal(isValidGeminiKeyFormat('AIzaSyFakeKeyForFormatCheck123456'), true);
  assert.equal(isValidGeminiKeyFormat('not-a-valid-key'), false);
  assert.doesNotThrow(() => {
    saveGeminiKey('AIzaSyTest');
    getStoredGeminiKey();
    clearGeminiKey();
  });
});
