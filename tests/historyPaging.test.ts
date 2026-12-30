import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HISTORY_PAGE_SIZE, nextVisibleCount } from '../src/utils/historyPaging';

test('historial abre con 20 partidas', () => {
  assert.equal(HISTORY_PAGE_SIZE, 20);
});

test('cargar más suma de 20 en 20 sin pasarse del total', () => {
  assert.equal(nextVisibleCount(20, 200), 40);
  assert.equal(nextVisibleCount(180, 200), 200);
  assert.equal(nextVisibleCount(195, 200), 200);
  assert.equal(nextVisibleCount(20, 12), 12);
});
