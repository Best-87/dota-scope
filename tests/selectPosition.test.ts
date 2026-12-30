import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSelectPanelPosition } from '../src/utils/selectPosition.ts';

const phone = { width: 390, height: 844 };

test('abre pegado bajo el botón cuando cabe (caso Battle Report 60d)', () => {
  const pos = computeSelectPanelPosition({ left: 150, top: 250, bottom: 292, width: 110 }, phone, 4);
  assert.equal(pos.top, 298);
  assert.equal(pos.bottom, undefined);
  assert.equal(pos.left, 150);
  assert.equal(pos.width, 190);
});

test('hace flip hacia arriba si no cabe abajo y arriba hay más sitio', () => {
  const pos = computeSelectPanelPosition({ left: 20, top: 760, bottom: 802, width: 200 }, phone, 4);
  assert.equal(pos.top, undefined);
  assert.equal(pos.bottom, phone.height - 760 + 6);
});

test('clampa horizontalmente para no salirse de la pantalla', () => {
  const pos = computeSelectPanelPosition({ left: 330, top: 100, bottom: 142, width: 120 }, phone, 3);
  assert.ok(pos.left + pos.width <= phone.width - 8);
  assert.ok(pos.left >= 8);
});

test('respeta el ancho del botón si es mayor que el mínimo', () => {
  const pos = computeSelectPanelPosition({ left: 16, top: 100, bottom: 148, width: 358 }, phone, 2);
  assert.equal(pos.width, 358);
  assert.equal(pos.left, 16);
});
