import test from 'node:test';
import assert from 'node:assert/strict';
import { stratzByMatchId, aggregatePositions } from '../src/utils/stratzSnapshot.ts';
test('stratzByMatchId indexa y tolera null', () => {
  assert.equal(stratzByMatchId(null).size, 0);
  const m = stratzByMatchId([{ matchId: 1, start: 0, win: true, heroId: 2, position: 4, lane: 'OFF_LANE', mates: [] }]);
  assert.equal(m.get(1)?.position, 4);
});
test('aggregatePositions usa posición real', () => {
  const s = aggregatePositions([{ matchId:1,start:0,win:true,heroId:2,position:4,lane:'OFF_LANE',mates:[] }]);
  assert.equal(s[0].position,4); assert.equal(s[0].winrate,100);
});
