import { Browser } from '@capacitor/browser';
import { App } from '@capacitor/app';
import { isNativeApp } from './push';

const STEAM_OPENID_URL = 'https://steamcommunity.com/openid/login';
// Steam/Akamai bloquea el login dentro del WebView. En la APK se abre en el
// navegador del sistema y vuelve por la web de producción, que redirige al
// deep link dotascope://auth para reabrir la app con el ID.
const PRODUCTION_RETURN_URL = 'https://best-87.github.io/dota-scope/?native=1';

export function getNativeSteamLoginUrl(): string {
  const params = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': PRODUCTION_RETURN_URL,
    'openid.realm': 'https://best-87.github.io',
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });
  return `${STEAM_OPENID_URL}?${params.toString()}`;
}

export async function openNativeSteamLogin(): Promise<boolean> {
  if (!isNativeApp()) return false;
  await Browser.open({ url: getNativeSteamLoginUrl() });
  return true;
}

/** Escucha el deep link de vuelta dotascope://auth?... No-op en web. */
export async function onNativeSteamReturn(
  handler: (url: string) => void
): Promise<() => void> {
  if (!isNativeApp()) return () => {};
  const handle = await App.addListener('appUrlOpen', ({ url }) => {
    if (url.startsWith('dotascope://auth')) handler(url);
  });
  return () => void handle.remove();
}
