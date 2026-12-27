import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeviceDocument,
  deviceDocumentUrl,
  tokenHash,
} from '../src/native/deviceRegistry';

test('tokenHash es sha256 hex estable', async () => {
  const a = await tokenHash('token-de-prueba');
  const b = await tokenHash('token-de-prueba');
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, await tokenHash('otro-token'));
});

test('documento Firestore con campos tipados', () => {
  const doc = buildDeviceDocument('abc123', 86745912, new Date('2026-12-26T23:00:00Z'));
  assert.equal(doc.fields.token.stringValue, 'abc123');
  assert.equal(doc.fields.steamId.stringValue, '86745912');
  assert.equal(doc.fields.platform.stringValue, 'android');
  assert.equal(doc.fields.updatedAt.timestampValue, '2026-12-26T23:00:00.000Z');
});

test('URL del documento en el proyecto correcto', () => {
  const url = deviceDocumentUrl('deadbeef');
  assert.ok(url.includes('projects/dotascope-56879/databases/(default)/documents/devices/deadbeef'));
});

import { channelIdForUri, preferenceFor } from '../src/native/soundPreference';
test('canal por sonido elegido', () => {
  assert.equal(preferenceFor('marimba').channelId, 'dotascope_alerts_v4');
  assert.equal(preferenceFor('system').channelId, 'dotascope_system_v1');
  assert.equal(preferenceFor('silent').channelId, 'dotascope_silent_v1');
  const a = channelIdForUri('content://media/internal/audio/media/10');
  assert.equal(a, channelIdForUri('content://media/internal/audio/media/10'));
  assert.notEqual(a, channelIdForUri('content://media/internal/audio/media/11'));
  assert.match(a, /^dotascope_custom_[a-z0-9]+$/);
  const doc = buildDeviceDocument('abc123', 86745912, new Date(), a);
  assert.equal(doc.fields.channelId.stringValue, a);
});
