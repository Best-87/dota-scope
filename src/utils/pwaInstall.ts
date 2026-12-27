/** Lógica pura del flujo de instalación PWA (testeable sin navegador). */

export type InstallState =
  | 'installed'    // ya instalada (standalone o detectada vía getInstalledRelatedApps)
  | 'ready'        // Chrome ya entregó beforeinstallprompt: un clic abre el diálogo nativo
  | 'waiting'      // Chromium, pero el prompt aún no llega (engagement ~30 s + interacción)
  | 'unavailable'  // Chromium y el prompt no llegó tras la espera (ya instalada, descartado antes o sin cumplir heurística)
  | 'unsupported'; // navegador sin beforeinstallprompt (Safari/iOS, Firefox)

/** ¿Este navegador puede disparar beforeinstallprompt? Solo Chromium no-iOS. */
export function supportsInstallPrompt(userAgent: string): boolean {
  const ua = userAgent || '';
  // iOS: ningún navegador soporta beforeinstallprompt (todos usan WebKit).
  if (/iPhone|iPad|iPod/i.test(ua)) return false;
  if (/CriOS|FxiOS|EdgiOS/i.test(ua)) return false;
  return /Chrome\/|Chromium\/|Edg\/|OPR\/|SamsungBrowser\//i.test(ua);
}

export interface InstallStateInput {
  isStandalone: boolean;
  detectedInstalled: boolean;
  hasPrompt: boolean;
  supportsPrompt: boolean;
  waitTimedOut: boolean;
}

export function resolveInstallState(input: InstallStateInput): InstallState {
  if (input.isStandalone || input.detectedInstalled) return 'installed';
  if (input.hasPrompt) return 'ready';
  if (!input.supportsPrompt) return 'unsupported';
  return input.waitTimedOut ? 'unavailable' : 'waiting';
}

/** Ventana de activación transitoria tras el clic: si el prompt llega dentro
 *  de este margen, se puede abrir el diálogo nativo sin un segundo clic. */
export const PENDING_INSTALL_WINDOW_MS = 4000;

export function shouldAutoPrompt(pendingClickedAt: number | null, now: number): boolean {
  return pendingClickedAt !== null && now - pendingClickedAt <= PENDING_INSTALL_WINDOW_MS;
}
