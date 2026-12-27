import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveInstallState, shouldAutoPrompt, supportsInstallPrompt } from '../src/utils/pwaInstall.ts';

const CHROME_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const EDGE_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A566B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.39 Mobile Safari/537.36';
const SAFARI_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const CHROME_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const FIREFOX_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';

test('solo Chromium no-iOS soporta beforeinstallprompt', () => {
  assert.equal(supportsInstallPrompt(CHROME_PC), true);
  assert.equal(supportsInstallPrompt(EDGE_PC), true);
  assert.equal(supportsInstallPrompt(CHROME_ANDROID), true);
  assert.equal(supportsInstallPrompt(SAFARI_IOS), false);
  assert.equal(supportsInstallPrompt(CHROME_IOS), false);
  assert.equal(supportsInstallPrompt(FIREFOX_PC), false);
  assert.equal(supportsInstallPrompt(''), false);
});

const base = { isStandalone: false, detectedInstalled: false, hasPrompt: false, supportsPrompt: true, waitTimedOut: false };

test('con prompt capturado el botón instala directo, sin explicación', () => {
  assert.equal(resolveInstallState({ ...base, hasPrompt: true }), 'ready');
});

test('sin prompt aún en Chrome se espera, no se explica', () => {
  assert.equal(resolveInstallState(base), 'waiting');
});

test('tras la espera sin prompt recién se ofrece la vía del menú', () => {
  assert.equal(resolveInstallState({ ...base, waitTimedOut: true }), 'unavailable');
});

test('navegador sin prompt nativo es unsupported desde el inicio', () => {
  assert.equal(resolveInstallState({ ...base, supportsPrompt: false }), 'unsupported');
});

test('ya instalada gana sobre todo lo demás', () => {
  assert.equal(resolveInstallState({ ...base, isStandalone: true, hasPrompt: true }), 'installed');
  assert.equal(resolveInstallState({ ...base, detectedInstalled: true }), 'installed');
});

test('clic pendiente abre el diálogo solo si el prompt llega dentro de la ventana del gesto', () => {
  assert.equal(shouldAutoPrompt(1000, 2000), true);
  assert.equal(shouldAutoPrompt(1000, 5000), true);
  assert.equal(shouldAutoPrompt(1000, 5001), false);
  assert.equal(shouldAutoPrompt(null, 2000), false);
});
