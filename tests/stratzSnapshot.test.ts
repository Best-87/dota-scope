import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregatePositions,
  aggregateLanes,
  duoStats,
  laneLabel,
  stratzMatchesFor,
  type StratzMatch,
} from '../src/utils/stratzSnapshot.ts';

const m = (over: Partial<StratzMatch>): StratzMatch => ({
  matchId: 1, start: 0, win: true, heroId: 81, position: 3, lane: 'OFF_LANE', mates: [], ...over,
});

test('aggregatePositions: winrate, top hero, ignora posición nula', () => {
  const stats = aggregatePositions([
    m({}), m({ win: false }), m({ position: 4, heroId: 68 }), m({ position: null }),
  ]);
  const pos3 = stats.find((s) => s.position === 3)!;
  assert.equal(pos3.games, 2);
  assert.equal(pos3.winrate, 50);
  assert.equal(pos3.topHeroId, 81);
  assert.equal(stats.length, 2);
});

test('aggregateLanes y duoStats', () => {
  const matches = [m({ mates: ['1697509855'] }), m({ win: false, mates: ['1697509855'] })];
  assert.deepEqual(aggregateLanes(matches), [{ lane: 'OFF_LANE', games: 2, wins: 1 }]);
  assert.deepEqual(duoStats(matches), [{ mate: '1697509855', games: 2, wins: 1 }]);
  assert.equal(laneLabel('SAFE_LANE'), 'Safe');
});

test('snapshot real: cuentas del clan con posición válida, desconocida null', () => {
  for (const acc of [1242630127, 1697509855, 647960812]) {
    const matches = stratzMatchesFor(acc);
    assert.ok(matches && matches.length > 0, `cuenta ${acc}`);
    for (const match of matches!) {
      assert.ok(match.position === null || (match.position >= 1 && match.position <= 5));
    }
  }
  assert.equal(stratzMatchesFor(999999999), null);
});
