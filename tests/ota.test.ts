import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOtaUpdateAvailable, parseOtaLatest } from '../src/native/ota.ts';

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
