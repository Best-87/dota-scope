import test from 'node:test';
import assert from 'node:assert/strict';
import { stratzMatchRoles } from '../src/utils/stratzMatchRoles.ts';
import { detectTeamPositions } from '../src/utils/positionDetector.ts';

const player = (slot: number, account: number | null, hero: number): any => ({
  player_slot: slot, account_id: account, hero_id: hero,
  kills: 1, deaths: 1, assists: 1, gold_per_min: 400, last_hits: 100, net_worth: 10000,
  lane: 1, lane_role: 1,
});

test('STRATZ en vivo: 10 jugadores cruzados por account_id, anónimo por héroe+equipo', () => {
  const players = [player(0, 111, 1), player(1, null, 2), player(128, 333, 3)];
  const stratz: any = {
    matchId: 9, start: 1, win: true, heroId: 1, position: 4, lane: 'OFF_LANE', mates: [],
    players: [
      { accountId: 111, heroId: 1, position: 4, lane: 'OFF_LANE', isRadiant: true },
      { accountId: 222, heroId: 2, position: 2, lane: 'MID_LANE', isRadiant: true },
      { accountId: 333, heroId: 3, position: 1, lane: 'SAFE_LANE', isRadiant: false },
      { accountId: 444, heroId: 4, position: 1, lane: 'SAFE_LANE', isRadiant: true },
    ],
  };
  const r = stratzMatchRoles(players, stratz, 111);
  assert.equal(r.covered, 3);
  assert.equal(r.overrides.radiant?.[4], 0);
  assert.equal(r.overrides.radiant?.[2], 1);
  assert.equal(r.overrides.dire?.[1], 128);
  assert.equal(r.focusPosition, 4);
  assert.equal(r.focusLane, 'OFF_LANE');
});

test('snapshot sin players: solo el foco; sin STRATZ, cero cobertura', () => {
  const players = [player(0, 111, 1), player(1, 222, 2)];
  const snap: any = { matchId: 9, start: 1, win: true, heroId: 1, position: 3, lane: 'OFF_LANE', mates: [] };
  const r = stratzMatchRoles(players, snap, 111);
  assert.equal(r.covered, 1);
  assert.equal(r.overrides.radiant?.[3], 0);
  assert.equal(stratzMatchRoles(players, null, 111).covered, 0);
});

test('jerarquía: manual manda sobre STRATZ, STRATZ sobre inferencia', () => {
  const team = [player(0, 111, 1), player(1, 222, 2), player(2, 333, 3), player(3, 444, 4), player(4, 555, 5)];
  const external = { overrides: { 4: 0 } as any, sourceLabel: 'STRATZ en vivo' };
  const withStratz = detectTeamPositions(team, undefined, external);
  assert.equal(withStratz.get(4)?.player.player_slot, 0);
  assert.match(withStratz.get(4)?.reason || '', /STRATZ en vivo/);
  assert.equal(withStratz.get(4)?.isManualOverride, false);
  const manual = detectTeamPositions(team, { 3: 0 } as any, external);
  assert.equal(manual.get(3)?.player.player_slot, 0);
  assert.equal(manual.get(3)?.isManualOverride, true);
  assert.notEqual(manual.get(4)?.player.player_slot, 0);
});
