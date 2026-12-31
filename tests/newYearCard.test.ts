import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewYearWindow, shouldShowNewYearCard } from '../src/utils/newYearCard';

test('ventana de fin de año: 31 dic y primeros días de enero sí', () => {
  assert.equal(isNewYearWindow(new Date(2026, 11, 31, 8, 0)), true);
  assert.equal(isNewYearWindow(new Date(2027, 0, 1, 0, 30)), true);
  assert.equal(isNewYearWindow(new Date(2027, 0, 7, 23, 0)), true);
});

test('fuera de ventana no se muestra', () => {
  assert.equal(isNewYearWindow(new Date(2026, 11, 30, 23, 59)), false);
  assert.equal(isNewYearWindow(new Date(2027, 0, 8, 0, 0)), false);
  assert.equal(shouldShowNewYearCard(new Date(2027, 1, 1), null), false);
});

test('una sola vez por dispositivo: con marca de visto no reaparece', () => {
  assert.equal(shouldShowNewYearCard(new Date(2026, 11, 31, 12, 0), null), true);
  assert.equal(shouldShowNewYearCard(new Date(2026, 11, 31, 12, 0), '2026-12-31T12:00:00.000Z'), false);
  assert.equal(shouldShowNewYearCard(new Date(2027, 0, 2, 12, 0), 'visto'), false);
});
