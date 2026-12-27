import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOtaUpdateAvailable, otaUpdateInboxContent, parseOtaLatest, shouldNotifyOtaUpdate } from '../src/native/ota.ts';

test('parseOtaLatest acepta latest.json válido', () => {
  const latest = parseOtaLatest({
    version: '1.0.0-abc1234',
    url: 'https://best-87.github.io/dota-scope/ota/bundle-1.0.0-abc1234.zip',
    checksum: 'deadbeef',
    builtAt: '2026-12-26T00:00:00.000Z',
  });
  assert.equal(latest?.version, '1.0.0-abc1234');
  assert.equal(latest?.checksum, 'deadbeef');
});

test('parseOtaLatest rechaza datos inválidos o http', () => {
  assert.equal(parseOtaLatest(null), null);
  assert.equal(parseOtaLatest({ version: '1', url: 'http://x/y.zip' }), null);
  assert.equal(parseOtaLatest({ url: 'https://x/y.zip' }), null);
  assert.equal(parseOtaLatest({ version: ' ', url: 'https://x/y.zip' }), null);
});

test('isOtaUpdateAvailable compara contra versión activa', () => {
  const latest = { version: '1.0.0-abc1234', url: 'https://x/y.zip' };
  assert.equal(isOtaUpdateAvailable(latest, 'builtin'), true);
  assert.equal(isOtaUpdateAvailable(latest, '1.0.0-abc1234'), false);
});

test('parseOtaLatest incluye appVersion y changelog saneado', () => {
  const latest = parseOtaLatest({
    version: '1.8.0-abc1234', appVersion: '1.8.0', releaseDate: '2026-12-26',
    changelog: ['  Nota uno  ', '', 42, 'Nota dos'],
    url: 'https://best-87.github.io/dota-scope/ota/bundle-1.8.0-abc1234.zip',
  });
  assert.equal(latest?.appVersion, '1.8.0');
  assert.deepEqual(latest?.changelog, ['Nota uno', 'Nota dos']);
  const str = parseOtaLatest({ version: '1.8.0-x', changelog: 'Solo una nota', url: 'https://x/y.zip' });
  assert.deepEqual(str?.changelog, ['Solo una nota']);
});

test('shouldNotifyOtaUpdate: una vez por versión y respeta preferencias', () => {
  const latest = { version: '1.8.0-abc', appVersion: '1.8.0', url: 'https://x/y.zip' };
  assert.equal(shouldNotifyOtaUpdate(latest, null), true);
  assert.equal(shouldNotifyOtaUpdate(latest, '1.8.0-abc'), false);
  assert.equal(shouldNotifyOtaUpdate(latest, '1.7.0-xyz'), true);
  assert.equal(shouldNotifyOtaUpdate(latest, null, false), false);
});

test('otaUpdateInboxContent: fila de bandeja con versión, resumen y tag único', () => {
  const latest = { version: '1.8.31-abc', appVersion: '1.8.31', changelog: ['Cambios recientes en Más.'], url: 'https://x/y.zip' };
  const c = otaUpdateInboxContent(latest);
  assert.equal(c.title, '✨ DotaScope v1.8.31 disponible');
  assert.match(c.body, /Cambios recientes en Más\./);
  assert.match(c.body, /Toca para ver qué cambia en Más/);
  assert.equal(c.tag, 'ota_update_1.8.31-abc');
  const bare = otaUpdateInboxContent({ version: '1.8.31-abc', url: 'https://x/y.zip' });
  assert.match(bare.body, /Mejoras y correcciones/);
});
