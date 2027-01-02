import test from 'node:test';
import assert from 'node:assert/strict';
const { computeStratzMatchups } = await import('../src/utils/stratzMatchups.ts');
const mk = (id:number, win:boolean, enemy:number, ally:number) => ({ matchId:id, start:1000+id, win, heroId:68, position:4, lane:'OFF_LANE', mates:[], bracket:2,
  players:[{accountId:1,heroId:68,position:4,lane:'OFF_LANE',isRadiant:true},{accountId:2,heroId:ally,position:2,lane:'MID_LANE',isRadiant:true},{accountId:3,heroId:enemy,position:1,lane:'SAFE_LANE',isRadiant:false}] });
test('némesis/sinergia STRATZ con muestra, posición y bracket', () => {
  const r = computeStratzMatchups([mk(1,false,10,20),mk(2,false,10,20),mk(3,true,10,20),mk(4,true,11,21)], 1);
  assert.equal(r.analyzedMatches,4);
  assert.equal(r.nemesis[0].heroId,10); assert.equal(r.nemesis[0].games,3); assert.equal(r.nemesis[0].winrate,33);
  assert.equal(r.nemesis[0].topPosition,1); assert.equal(r.nemesis[0].myTopPosition,4); assert.equal(r.nemesis[0].topBracket,2);
  assert.equal(r.synergies[0].heroId,20); assert.equal(r.synergies[0].wins,1);
  assert.equal(r.prey.length,1);
});
test('sin jugadores STRATZ no inventa', () => {
  const r = computeStratzMatchups([{matchId:1,start:1,win:true,heroId:1,position:1,lane:null,mates:[]}],1);
  assert.equal(r.analyzedMatches,0); assert.deepEqual(r.nemesis,[]);
});
