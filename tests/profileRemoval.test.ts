import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planProfileRemoval } from '../src/utils/profileRemoval';

const history = [
  { accountId: 111, personaname: 'Yo' },
  { accountId: 222, personaname: 'XTM' },
  { accountId: 333, personaname: 'Otro' },
];

test('eliminar un amigo no toca la cuenta activa ni la propia', () => {
  const plan = planProfileRemoval(history, 222, 111, 111);
  assert.deepEqual(plan.history.map((h) => h.accountId), [111, 333]);
  assert.equal(plan.wasActive, false);
  assert.equal(plan.wasOwn, false);
  assert.equal(plan.nextAccountId, 111);
});

test('eliminar el activo siendo otro el propio pasa al propio', () => {
  const plan = planProfileRemoval(history, 222, 222, 111);
  assert.equal(plan.wasActive, true);
  assert.equal(plan.nextAccountId, 111);
});

test('eliminar el propio activo pasa al más reciente que quede', () => {
  const plan = planProfileRemoval(history, 111, 111, 111);
  assert.equal(plan.wasActive, true);
  assert.equal(plan.wasOwn, true);
  assert.equal(plan.nextAccountId, 222);
});

test('eliminar el único perfil deja la app sin cuenta (vuelve a Buscar)', () => {
  const plan = planProfileRemoval([{ accountId: 111 }], 111, 111, 111);
  assert.deepEqual(plan.history, []);
  assert.equal(plan.nextAccountId, null);
});

test('eliminar un perfil que no está no rompe nada', () => {
  const plan = planProfileRemoval(history, 999, 111, 111);
  assert.equal(plan.history.length, 3);
  assert.equal(plan.nextAccountId, 111);
});
