import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-ignore: el Worker es JS plano, sin tipos.
import { buildFcmAndroidNotification } from '../worker/src/index.js';

// 2027-01-01: el push llegaba con la app cerrada pero tocarlo ni abría la
// app. Causa: click_action 'FCM_PLUGIN_ACTIVITY' (Cordova) sin ninguna
// activity que lo declarara en Capacitor; el tap no resolvía a nada.
test('payload FCM sin click_action: FCM abre la launcher con data en extras', () => {
  const n = buildFcmAndroidNotification({ channelId: 'dotascope_alerts_v4' }, { tag: 'new_match_1' });
  assert.equal('click_action' in n, false);
  assert.equal(n.channel_id, 'dotascope_alerts_v4');
  assert.equal(n.tag, 'new_match_1');
  assert.equal(n.sound, 'dotascope_marimba');
});

test('canal personalizado conserva canal y no fuerza sonido marimba', () => {
  const n = buildFcmAndroidNotification({ channelId: 'dotascope_custom_x' }, { tag: 'new_match_2' });
  assert.equal(n.channel_id, 'dotascope_custom_x');
  assert.equal('sound' in n, false);
  assert.equal('click_action' in n, false);
});

test('ningún emisor vuelve a mandar click_action Cordova', () => {
  for (const path of ['worker/src/index.js', 'scripts/push-check.mjs']) {
    const src = readFileSync(path, 'utf8');
    assert.equal(src.includes("click_action: 'FCM_PLUGIN_ACTIVITY'"), false, path);
    assert.equal(src.includes('click_action:"FCM_PLUGIN_ACTIVITY"'), false, path);
  }
});

test('MainActivity declara FCM_PLUGIN_ACTIVITY para avisos ya entregados', () => {
  const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
  assert.match(manifest, /<action android:name="FCM_PLUGIN_ACTIVITY" \/>/);
  assert.match(manifest, /android\.intent\.category\.LAUNCHER/);
});
