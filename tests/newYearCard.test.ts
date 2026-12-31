import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasFreshPendingRoute, isNewYearWindow, shouldShowNewYearCard } from '../src/utils/newYearCard';
import { CIERRE_2026_IMG } from '../src/assets/cierre2026';

test('la imagen es un data URI válido (sin prefijo salía rota)', () => {
  assert.ok(CIERRE_2026_IMG.startsWith('data:image/jpeg;base64,/9j/'));
});

test('ventana de fin de año: 31 dic y primeros días de enero sí', () => {
  assert.equal(isNewYearWindow(new Date(2026, 11, 31, 8, 0)), true);
  assert.equal(isNewYearWindow(new Date(2027, 0, 1, 0, 30)), true);
  assert.equal(isNewYearWindow(new Date(2027, 0, 7, 23, 0)), true);
});

test('fuera de ventana no se muestra', () => {
  assert.equal(isNewYearWindow(new Date(2026, 11, 30, 23, 59)), false);
  assert.equal(isNewYearWindow(new Date(2027, 0, 8, 0, 0)), false);
  assert.equal(shouldShowNewYearCard(new Date(2027, 1, 1)), false);
});

test('cada apertura dentro de la ventana la muestra, sin marca que la oculte', () => {
  assert.equal(shouldShowNewYearCard(new Date(2026, 11, 31, 12, 0)), true);
  assert.equal(shouldShowNewYearCard(new Date(2026, 11, 31, 23, 59)), true);
  assert.equal(shouldShowNewYearCard(new Date(2027, 0, 2, 12, 0)), true);
});

test('solo un tap de partida fresco aplaza; ruta vieja no bloquea', () => {
  const now = new Date(2026, 11, 31, 12, 0);
  assert.equal(hasFreshPendingRoute(JSON.stringify({ route: '/match/1', at: now.getTime() - 60_000 }), now), true);
  assert.equal(hasFreshPendingRoute(JSON.stringify({ route: '/match/1', at: now.getTime() - 60 * 60_000 }), now), false);
  assert.equal(hasFreshPendingRoute(null, now), false);
  assert.equal(hasFreshPendingRoute('basura', now), false);
});
