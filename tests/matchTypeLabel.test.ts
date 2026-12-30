import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMatchTypeLabel } from '../src/utils/formatting.ts';

test('tipo de partida visible sin redundancia de lobby', () => {
  assert.equal(formatMatchTypeLabel(22, 7), 'Ranked All Pick');
  assert.equal(formatMatchTypeLabel(23, 0), 'Turbo');
  assert.equal(formatMatchTypeLabel(1, 0), 'All Pick');
  assert.equal(formatMatchTypeLabel(19, 12), 'Evento · Circo');
});

test('lobby que aporta se muestra junto al modo', () => {
  assert.equal(formatMatchTypeLabel(1, 9), 'All Pick · Battle Cup');
  assert.equal(formatMatchTypeLabel(1, 1), 'All Pick · Practice');
});

test('modo desconocido cae al lobby', () => {
  assert.equal(formatMatchTypeLabel(0, 0), 'Normal');
});
