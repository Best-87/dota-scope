import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerOverlayClose, handleOverlayBack, overlayBackDepth } from '../src/utils/overlayBack.ts';

test('atrás sin capa abierta no se consume', () => {
  assert.equal(handleOverlayBack(), false);
});

test('atrás cierra la capa superior (Notificaciones sobre Más) y luego la siguiente', () => {
  const closed: string[] = [];
  const offMas = registerOverlayClose(() => closed.push('mas'));
  const offNotif = registerOverlayClose(() => closed.push('notif'));
  assert.equal(overlayBackDepth(), 2);
  assert.equal(handleOverlayBack(), true);
  assert.deepEqual(closed, ['notif']);
  offNotif();
  assert.equal(handleOverlayBack(), true);
  assert.deepEqual(closed, ['notif', 'mas']);
  offMas();
  assert.equal(handleOverlayBack(), false);
});
