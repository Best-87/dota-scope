import test from 'node:test';
import assert from 'node:assert/strict';
import { advantageSeries, benchmarkRows, checkpoints, individualAudit, objectiveEvents, tacticalFactors, teamfightSummaries, visionBuckets } from '../src/utils/diagnosisCharts.ts';

const player = (slot: number, extra: object = {}) => ({
  player_slot: slot, hero_id: slot + 1, kills: 1, deaths: 1, assists: 1,
  gold_per_min: 500, xp_per_min: 600, hero_damage: 10000, tower_damage: 1000,
  hero_healing: 0, last_hits: 200, net_worth: 15000, denies: 10,
  item_0: 0, item_1: 0, item_2: 0, item_3: 0, item_4: 0, item_5: 0,
  radiant_win: true, duration: 2400, game_mode: 22, lobby_type: 7, start_time: 0,
  obs_log: [{ time: 120, x: 1, y: 1 }], sen_log: [{ time: 700, x: 1, y: 1 }],
  gold_t: Array.from({ length: 41 }, (_, i) => i * 100),
  xp_t: Array.from({ length: 41 }, (_, i) => i * 120),
  lh_t: Array.from({ length: 41 }, (_, i) => i * 5),
  benchmarks: { gold_per_min: { raw: 550, pct: 0.8 } },
  ...extra,
});
const match: any = {
  match_id: 1, radiant_win: true, duration: 2400, start_time: 0,
  radiant_score: 30, dire_score: 20, game_mode: 22, lobby_type: 7,
  radiant_gold_adv: [0, 500, -300], radiant_xp_adv: [0, 200, 900],
  players: [0, 1, 2, 3, 4, 128, 129, 130, 131, 132].map((s) => player(s)),
  objectives: [
    { time: 1800, type: 'CHAT_MESSAGE_ROSHAN_KILL', team: 2 },
    { time: 900, type: 'building_kill', team: 3, key: 'npc_dota_goodguys_tower1_mid' },
  ],
  teamfights: [{ start: 1500, end: 1540, deaths: 4, players: Array.from({ length: 10 }, (_, i) => ({ deaths: i < 2 ? 1 : 0, gold_delta: i < 5 ? 200 : 50, xp_delta: 100 })) }],
};

test('advantageSeries invierte signo para Dire y une oro+XP', () => {
  const s = advantageSeries(match, false);
  assert.equal(s[1].oro, -500); assert.equal(s[2].xp, -900);
});
test('visionBuckets agrupa wards por tramo y equipo', () => {
  const v = visionBuckets(match, true);
  assert.equal(v[0].obsEquipo, 5); assert.equal(v[1].senEquipo, 5); assert.equal(v[0].obsRival, 5);
});
test('checkpoints suma gold_t/xp_t/lh_t del equipo', () => {
  const c = checkpoints(match, true);
  assert.equal(c[0].min, 10); assert.equal(c[0].oroEquipo, 5000); assert.equal(c[0].lhEquipo, 250);
});
test('objectiveEvents etiqueta Roshan/estructura y equipo', () => {
  const o = objectiveEvents(match, true);
  assert.match(o[1].label, /Roshan/); assert.equal(o[1].team, 'equipo'); assert.equal(o[0].team, 'rival');
});
test('teamfightSummaries suma oro/XP por equipo', () => {
  const f = teamfightSummaries(match, true);
  assert.equal(f[0].goldEquipo, 1000); assert.equal(f[0].goldRival, 250); assert.equal(f[0].deaths, 4);
});
test('sin parsear: vacío declarado, benchmarks con percentil', () => {
  const bare: any = { ...match, objectives: undefined, teamfights: undefined, players: match.players.map((p: any) => ({ ...p, obs_log: undefined, sen_log: undefined })) };
  assert.deepEqual(visionBuckets(bare, true), []);
  assert.deepEqual(objectiveEvents(bare, true), []);
  assert.deepEqual(teamfightSummaries(bare, true), []);
  assert.equal(benchmarkRows(match.players[0])[0].pct, 80);
});

test('individualAudit: STRATZ real, KP, benchmark y N/D sin STRATZ', () => {
  const rows = individualAudit(match, match.players[0], { position: 4, lane: 'Off', live: true });
  assert.match(rows[0].value, /Pos 4/); assert.equal(rows[0].source, 'STRATZ en vivo');
  assert.ok(rows.some((r) => r.label === 'Benchmark GPM' && r.pct === 80));
  const nd = individualAudit(match, match.players[0], null);
  assert.equal(nd[0].status, 'nd');
});
test('tacticalFactors: equipo vs rival y N/D sin parsear', () => {
  const f = tacticalFactors(match, true);
  assert.ok(f.length >= 10); assert.equal(f[0].pct, 50);
  const bare: any = { ...match, objectives: undefined, teamfights: undefined, radiant_gold_adv: undefined, radiant_xp_adv: undefined };
  const g = tacticalFactors(bare, true);
  assert.ok(g.some((x) => x.label === 'Teamfights' && x.equipo === 'N/D'));
});
