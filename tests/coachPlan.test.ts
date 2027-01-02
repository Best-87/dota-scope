import test from 'node:test'; import assert from 'node:assert/strict';
import { buildCoachPlan } from '../src/utils/coachPlan.ts';
test('plan nace de hallazgos, no plantilla', () => {
  const plan = buildCoachPlan({ tippingPoint:{minute:23,goldSwing:-3000,description:'swing',observedFact:'-3000 oro min 23',confidence:'high',severity:'major'}, findings:[{category:'vision',severity:'danger',title:'Sin visión',description:'2 wards',diagnostic:{observedFact:'2 wards en 40 min',ruleApplied:'x',interpretation:'Compra wards antes de Roshan',context:'',confidence:'high'}}], recommendations:['Objetivo tras pelea'] } as any, 'Chaos Knight');
  assert.match(plan[0].fact,/3000/); assert.match(plan[1].action,/wards/); assert.equal(plan[0].kind,'hecho');
});
