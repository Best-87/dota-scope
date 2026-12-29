import { Browser } from '@capacitor/browser';
import { App } from '@capacitor/app';
import { isNativeApp } from './push';
import { toAccountId } from '../utils/steamId';

const STEAM_OPENID_URL = 'https://steamcommunity.com/openid/login';
// Steam/Akamai bloquea el login dentro del WebView. En la APK se abre en el
// navegador del sistema y vuelve por la web de producción, que redirige al
// deep link dotascope://auth para reabrir la app con el ID.
const PRODUCTION_RETURN_URL = 'https://best-87.github.io/dota-scope/?native=1';

export const STEAM_RETURN_ERROR =
  'Steam volvió sin un ID válido y no se pudo iniciar sesión. Inténtalo de nuevo o entra con tu ID.';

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

/** Extrae el accountId de Dota desde el retorno OpenID de Steam. */
export function extractSteamAccountId(url: string): number | null {
  try {
    const encoded = url.match(
      /openid\.claimed_id=https%3A%2F%2Fsteamcommunity\.com%2Fopenid%2Fid%2F(\d+)/i
    );
    if (encoded) {
      const id = Number(toAccountId(encoded[1]));
      return Number.isFinite(id) && id > 0 ? id : null;
    }
    const claimedId = new URL(url).searchParams.get('openid.claimed_id');
    const idMatch = claimedId?.match(/\/id\/(\d+)$/);
    if (idMatch) {
      const id = Number(toAccountId(idMatch[1]));
      return Number.isFinite(id) && id > 0 ? id : null;
    }
  } catch {
    // URL ilegible: se trata como retorno sin ID válido.
  }
  return null;
}

export function isSteamReturnUrl(url: string): boolean {
  return url.startsWith('dotascope://auth');
}

export interface SteamReturnHandlers {
  onLogin: (accountId: number) => void;
  onError: (message: string) => void;
}

/**
 * Procesa retornos de Steam una sola vez por URL exacta: el mismo retorno
 * puede llegar por appUrlOpen y por getLaunchUrl, y no debe loguear dos
 * veces ni navegar dos veces. Un retorno sin ID válido avisa, no se pierde
 * en silencio.
 */
export function createSteamReturnProcessor(handlers: SteamReturnHandlers) {
  const seen = new Set<string>();
  return {
    handle(url: string): boolean {
      if (!isSteamReturnUrl(url) || seen.has(url)) return false;
      seen.add(url);
      const accountId = extractSteamAccountId(url);
      if (accountId) handlers.onLogin(accountId);
      else handlers.onError(STEAM_RETURN_ERROR);
      return true;
    },
  };
}

export interface NativeSteamReturnDeps {
  isNative: () => boolean;
  addUrlOpenListener: (
    handler: (event: { url: string }) => void
  ) => Promise<{ remove: () => Promise<void> }>;
  getLaunchUrl: () => Promise<{ url: string } | undefined>;
}

const defaultDeps: NativeSteamReturnDeps = {
  isNative: isNativeApp,
  addUrlOpenListener: (handler) => App.addListener('appUrlOpen', handler),
  getLaunchUrl: () => App.getLaunchUrl(),
};

/**
 * Listener GLOBAL del retorno de Steam: se registra una vez en App, no en
 * una pantalla. Cubre app en segundo plano (appUrlOpen, con cualquier
 * pantalla montada) y cold start (getLaunchUrl cuando el deep link abre la
 * app cerrada). No-op en web: ahí el retorno OpenID lo maneja SearchPage.
 */
export async function initNativeSteamReturn(
  handlers: SteamReturnHandlers,
  deps: NativeSteamReturnDeps = defaultDeps
): Promise<() => void> {
  if (!deps.isNative()) return () => {};
  const processor = createSteamReturnProcessor(handlers);
  const handle = await deps.addUrlOpenListener(({ url }) => {
    processor.handle(url);
  });
  try {
    const launch = await deps.getLaunchUrl();
    if (launch?.url) processor.handle(launch.url);
  } catch {
    // Sin launchUrl el listener sigue cubriendo el retorno en caliente.
  }
  return () => void handle.remove();
}
