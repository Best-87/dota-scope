import test from 'node:test';import assert from 'node:assert/strict';
import {heroCardPath,itemCardPath,aggregateHeroStratz,phaseSample} from '../src/utils/heroCard.ts';
test('rutas tarjeta heroe e item',()=>{assert.equal(heroCardPath(1),'/hero-encyclopedia?hero=1');assert.equal(itemCardPath('black king bar'),'/items?item=black%20king%20bar')});
test('stratz personal por heroe posicion bracket',()=>{const r=aggregateHeroStratz([{matchId:1,start:0,win:true,heroId:1,position:4,lane:'OFF_LANE',mates:[],bracket:5},{matchId:2,start:0,win:false,heroId:1,position:4,lane:'OFF_LANE',mates:[],bracket:5},{matchId:3,start:0,win:true,heroId:2,position:2,lane:'MID_LANE',mates:[],bracket:6}],1);assert.deepEqual(r,{games:2,wins:1,positions:[{position:4,games:2,wins:1}],brackets:[{bracket:5,games:2,wins:1}]})});
test('muestra fase builds',()=>assert.equal(phaseSample({a:3,b:4}),7));
