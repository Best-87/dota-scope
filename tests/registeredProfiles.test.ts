import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeRegisteredProfileIds } from '../src/native/deviceRegistry.ts';

test('todos los perfiles del historial quedan registrados, sin duplicados', () => {
  assert.deepEqual(mergeRegisteredProfileIds(1, [2, 3, 1], [3, 4]), [1, 2, 3, 4]);
  assert.deepEqual(mergeRegisteredProfileIds(null, [2], []), [2]);
  assert.deepEqual(mergeRegisteredProfileIds(0, [-1, Number.NaN], []), []);
});
