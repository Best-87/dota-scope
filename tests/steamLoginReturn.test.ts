import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSteamReturnProcessor,
  extractSteamAccountId,
  initNativeSteamReturn,
  STEAM_RETURN_ERROR,
  type NativeSteamReturnDeps,
} from '../src/native/steamLogin.ts';

// Retorno del login de Steam en la APK: el deep link dotascope://auth debe
// loguear con la app en segundo plano, en cold start y con cualquier
// pantalla montada; sin ID válido avisa; nunca procesa dos veces.

const ACCOUNT_ID = 1697509855;
const STEAM64 = (76561197960265728n + BigInt(ACCOUNT_ID)).toString();
const RETURN_URL =
  'dotascope://auth?native=1&openid.mode=id_res&openid.claimed_id=' +
  encodeURIComponent(`https://steamcommunity.com/openid/id/${STEAM64}`);

function fakeDeps(overrides: Partial<NativeSteamReturnDeps> = {}) {
  let listener: ((event: { url: string }) => void) | null = null;
  let removed = false;
  const deps: NativeSteamReturnDeps = {
    isNative: () => true,
    addUrlOpenListener: async (handler) => {
      listener = handler;
      return {
        remove: async () => {
          removed = true;
        },
      };
    },
    getLaunchUrl: async () => undefined,
    ...overrides,
  };
  return {
    deps,
    emit: (url: string) => listener?.({ url }),
    wasRemoved: () => removed,
    hasListener: () => listener !== null,
  };
}

test('extrae el accountId del retorno OpenID codificado y sin codificar', () => {
  assert.equal(extractSteamAccountId(RETURN_URL), ACCOUNT_ID);
  assert.equal(
    extractSteamAccountId(
      `https://best-87.github.io/dota-scope/?openid.claimed_id=https://steamcommunity.com/openid/id/${STEAM64}`
    ),
    ACCOUNT_ID
  );
  assert.equal(extractSteamAccountId('dotascope://auth?openid.mode=cancel'), null);
});

test('retorno con la app en segundo plano loguea vía appUrlOpen', async () => {
  const logins: number[] = [];
  const errors: string[] = [];
  const fake = fakeDeps();
  const cleanup = await initNativeSteamReturn(
    { onLogin: (id) => logins.push(id), onError: (m) => errors.push(m) },
    fake.deps
  );
  fake.emit(RETURN_URL);
  assert.deepEqual(logins, [ACCOUNT_ID]);
  assert.deepEqual(errors, []);
  cleanup();
  assert.equal(fake.wasRemoved(), true);
});

test('cold start: getLaunchUrl loguea aunque appUrlOpen nunca dispare', async () => {
  const logins: number[] = [];
  const fake = fakeDeps({ getLaunchUrl: async () => ({ url: RETURN_URL }) });
  await initNativeSteamReturn(
    { onLogin: (id) => logins.push(id), onError: () => {} },
    fake.deps
  );
  assert.deepEqual(logins, [ACCOUNT_ID]);
});

test('el mismo retorno por launchUrl y appUrlOpen se procesa una sola vez', async () => {
  const logins: number[] = [];
  const fake = fakeDeps({ getLaunchUrl: async () => ({ url: RETURN_URL }) });
  await initNativeSteamReturn(
    { onLogin: (id) => logins.push(id), onError: () => {} },
    fake.deps
  );
  fake.emit(RETURN_URL);
  fake.emit(RETURN_URL);
  assert.deepEqual(logins, [ACCOUNT_ID]);
});

test('retorno sin ID válido muestra error y no loguea', async () => {
  const logins: number[] = [];
  const errors: string[] = [];
  const fake = fakeDeps();
  await initNativeSteamReturn(
    { onLogin: (id) => logins.push(id), onError: (m) => errors.push(m) },
    fake.deps
  );
  fake.emit('dotascope://auth?openid.mode=cancel');
  assert.deepEqual(logins, []);
  assert.deepEqual(errors, [STEAM_RETURN_ERROR]);
});

test('URLs ajenas al login se ignoran sin error', () => {
  const logins: number[] = [];
  const errors: string[] = [];
  const processor = createSteamReturnProcessor({
    onLogin: (id) => logins.push(id),
    onError: (m) => errors.push(m),
  });
  assert.equal(processor.handle('dotascope://match/123'), false);
  assert.equal(processor.handle('https://example.com/?openid.claimed_id=x'), false);
  assert.deepEqual(logins, []);
  assert.deepEqual(errors, []);
});

test('en web es no-op: sin listener y sin tocar el flujo OpenID del navegador', async () => {
  const fake = fakeDeps({ isNative: () => false });
  const cleanup = await initNativeSteamReturn(
    { onLogin: () => assert.fail('no debe loguear'), onError: () => assert.fail('sin error') },
    fake.deps
  );
  assert.equal(fake.hasListener(), false);
  cleanup();
});

test('si getLaunchUrl falla, el listener en caliente sigue funcionando', async () => {
  const logins: number[] = [];
  const fake = fakeDeps({
    getLaunchUrl: async () => {
      throw new Error('sin launch url');
    },
  });
  await initNativeSteamReturn(
    { onLogin: (id) => logins.push(id), onError: () => {} },
    fake.deps
  );
  fake.emit(RETURN_URL);
  assert.deepEqual(logins, [ACCOUNT_ID]);
});
