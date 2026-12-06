import test from 'node:test';
import assert from 'node:assert/strict';
import type { HeroItemPopularity, ItemConstant, MatchPlayer } from '../src/api/types.ts';
import {
  analyzePlayerItems,
  classifyTimeStage,
} from '../src/utils/itemComparison.ts';

const MOCK_ITEMS: Record<string, ItemConstant> = {
  boots: { id: 29, dname: 'Boots of Speed', cost: 500, cd: false, mc: false, img: '' },
  power_treads: { id: 63, dname: 'Power Treads', cost: 1400, cd: false, mc: false, img: '', components: ['boots', 'gloves', 'belt_of_strength'] },
  blink: { id: 1, dname: 'Blink Dagger', cost: 2250, cd: 15, mc: false, img: '' },
  black_king_bar: { id: 116, dname: 'Black King Bar', cost: 4050, cd: 95, mc: 50, img: '' },
  hand_of_midas: { id: 65, dname: 'Hand of Midas', cost: 2200, cd: 100, mc: false, img: '' },
  overwhelming_blink: { id: 600, dname: 'Overwhelming Blink', cost: 6800, cd: 15, mc: false, img: '', components: ['blink', 'reaver'] },
  aghanims_shard: { id: 609, dname: "Aghanim's Shard", cost: 1400, cd: false, mc: false, img: '' },
};

const MOCK_POPULARITY: HeroItemPopularity = {
  early_game_items: {
    '29': 5000,  // boots
    '63': 4500,  // power_treads
    '1': 3800,   // blink
    '65': 1500,  // hand_of_midas
  },
  mid_game_items: {
    '116': 4200, // black_king_bar
  },
  late_game_items: {
    '600': 1200, // overwhelming_blink
  },
};

function makePlayer(overrides: Partial<MatchPlayer>): MatchPlayer {
  return {
    match_id: 9500,
    player_slot: 0,
    radiant_win: true,
    duration: 2700,
    game_mode: 22,
    lobby_type: 7,
    hero_id: 2,
    start_time: 1700000000,
    kills: 8,
    deaths: 4,
    assists: 12,
    item_0: 63,  // power_treads
    item_1: 116, // black_king_bar
    item_2: 600, // overwhelming_blink
    item_3: 0,
    item_4: 0,
    item_5: 0,
    net_worth: 21000,
    last_hits: 220,
    denies: 10,
    gold_per_min: 520,
    xp_per_min: 580,
    hero_damage: 25000,
    tower_damage: 3000,
    hero_healing: 0,
    ...overrides,
  };
}

test('classifyTimeStage separa Early (<=15m), Mid (15-32m) y Late (>32m)', () => {
  assert.equal(classifyTimeStage(300), 'early');
  assert.equal(classifyTimeStage(900), 'early');
  assert.equal(classifyTimeStage(901), 'mid');
  assert.equal(classifyTimeStage(1920), 'mid');
  assert.equal(classifyTimeStage(1921), 'late');
});

test('No atribuye a Early un objeto comprado en Mid o Late, y detecta mejoras/ventas', () => {
  const player = makePlayer({
    purchase_log: [
      { time: 240, key: 'boots' },         // Early → mejorado a power_treads
      { time: 600, key: 'power_treads' },  // Early → presente en inventario final
      { time: 720, key: 'hand_of_midas' }, // Early → luego vendido (ausente en item_0..5)
      { time: 2040, key: 'blink' },        // Minute 34:00 (Late!) aunque esté en early_game_items
      { time: 1500, key: 'black_king_bar' }, // Minute 25:00 (Mid)
      { time: 2500, key: 'overwhelming_blink' }, // Late
    ],
  });

  const result = analyzePlayerItems({
    player,
    matchDurationSec: 2700,
    popularity: MOCK_POPULARITY,
    items: MOCK_ITEMS,
  });

  assert.equal(result.hasPurchaseLog, true);

  const early = result.stages.find((s) => s.stage === 'early')!;
  const boots = early.items.find((i) => i.key === 'boots')!;
  const treads = early.items.find((i) => i.key === 'power_treads')!;
  const midas = early.items.find((i) => i.key === 'hand_of_midas')!;
  const blinkInEarly = early.items.find((i) => i.key === 'blink')!;

  assert.equal(boots.status, 'bought_in_stage_upgraded');
  assert.equal(treads.status, 'bought_in_stage');
  assert.equal(midas.status, 'bought_in_stage_sold');

  // Blink comprado al min 34:00 (Late) NO debe aparecer como bought_in_stage en Early!
  assert.equal(blinkInEarly.status, 'bought_other_stage');
  assert.equal(blinkInEarly.actualStage, 'late');
  assert.match(blinkInEarly.statusText, /Late/);

  const mid = result.stages.find((s) => s.stage === 'mid')!;
  const bkb = mid.items.find((i) => i.key === 'black_king_bar')!;
  assert.equal(bkb.status, 'bought_in_stage');
});

test('Partida sin purchase_log marca final_inventory_unparsed sin atribuir etapa temporal', () => {
  const player = makePlayer({
    purchase_log: undefined,
    item_0: 63,  // power_treads
    item_1: 116, // black_king_bar
    item_2: 0,
  });

  const result = analyzePlayerItems({
    player,
    matchDurationSec: 2400,
    popularity: MOCK_POPULARITY,
    items: MOCK_ITEMS,
  });

  assert.equal(result.hasPurchaseLog, false);
  const early = result.stages.find((s) => s.stage === 'early')!;
  const treads = early.items.find((i) => i.key === 'power_treads')!;
  assert.equal(treads.status, 'final_inventory_unparsed');
  assert.equal(treads.boughtTime, null);
});

test('timelinePurchases distingue final, upgraded, consumed y sold_or_absent', () => {
  const player = makePlayer({
    item_0: 63, // power_treads
    item_1: 0,
    item_2: 0,
    purchase_log: [
      { time: 200, key: 'boots' },
      { time: 580, key: 'power_treads' },
      { time: 700, key: 'hand_of_midas' },
      { time: 1300, key: 'aghanims_shard' },
    ],
  });

  const result = analyzePlayerItems({
    player,
    matchDurationSec: 2400,
    popularity: null,
    items: MOCK_ITEMS,
  });

  const byKey = new Map(result.timelinePurchases.map((p) => [p.key, p]));
  assert.equal(byKey.get('boots')?.fate, 'upgraded');
  assert.equal(byKey.get('power_treads')?.fate, 'final');
  assert.equal(byKey.get('hand_of_midas')?.fate, 'sold_or_absent');
  assert.equal(byKey.get('aghanims_shard')?.fate, 'consumed');
});
