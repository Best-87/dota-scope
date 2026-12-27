import { useEffect, useState } from 'react';
import {
  resolveInstallState,
  shouldAutoPrompt,
  supportsInstallPrompt,
  type InstallState,
} from '../utils/pwaInstall';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type WindowWithPrompt = Window & {
  __dotascopeInstallPrompt?: BeforeInstallPromptEvent | null;
};

/**
 * Store singleton del prompt de instalación.
 *
 * Antes cada botón (cabecera, barra lateral, Más) tenía su propio estado:
 * uno podía consumir el prompt y los demás quedaban con un evento muerto, o
 * el clic llegaba antes de que Chrome disparara `beforeinstallprompt`
 * (exige ~30 s de engagement + interacción) y se mostraba la explicación.
 *
 * Ahora: un solo estado compartido, el clic en «Instalar app» queda
 * pendiente y si el prompt llega dentro de la ventana de activación del
 * clic, el diálogo nativo se abre solo; si llega después, el botón queda
 * listo para un clic directo. La explicación solo aparece si el navegador
 * no soporta el prompt o Chrome no lo ofrece tras la espera.
 */

// Chrome pide ~30 s de permanencia + interacción antes de ofrecer el
// prompt; damos margen antes de considerar que no lo va a ofrecer.
const WAIT_TIMEOUT_MS = 45_000;

let promptEvent: BeforeInstallPromptEvent | null = null;
let detectedInstalled = false;
let waitTimedOut = false;
let pendingClickedAt: number | null = null;
let prompting = false;
let initialized = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

async function runPrompt(): Promise<boolean> {
  const evt = promptEvent;
  if (!evt || prompting) return false;
  prompting = true;
  pendingClickedAt = null;
  try {
    // prompt() debe llamarse de forma síncrona dentro del gesto del usuario.
    const shown = evt.prompt();
    await shown;
    const choice = await evt.userChoice;
    if (choice.outcome === 'accepted') detectedInstalled = true;
    return choice.outcome === 'accepted';
  } catch (err) {
    // NotAllowedError (sin gesto vigente) o InvalidStateError (evento ya
    // consumido): no es un error del usuario; el botón vuelve a esperar
    // un prompt nuevo en vez de mostrar instrucciones.
    console.warn('[PWA] prompt no disponible:', err);
    return false;
  } finally {
    prompting = false;
    if (promptEvent === evt) {
      promptEvent = null;
      (window as WindowWithPrompt).__dotascopeInstallPrompt = null;
    }
    notify();
  }
}

function capturePrompt(evt: BeforeInstallPromptEvent) {
  promptEvent = evt;
  waitTimedOut = false;
  notify();
  // El usuario ya tocó «Instalar app» y el gesto sigue vigente: abrir el
  // diálogo nativo sin pedirle un segundo clic.
  if (shouldAutoPrompt(pendingClickedAt, Date.now())) {
    void runPrompt();
  }
}

function init() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const stored = (window as WindowWithPrompt).__dotascopeInstallPrompt;
  if (stored) promptEvent = stored;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    capturePrompt(e as BeforeInstallPromptEvent);
  });
  window.addEventListener('dotascope-install-available', () => {
    const p = (window as WindowWithPrompt).__dotascopeInstallPrompt;
    if (p && p !== promptEvent) capturePrompt(p);
  });
  const onInstalled = () => {
    detectedInstalled = true;
    promptEvent = null;
    pendingClickedAt = null;
    notify();
  };
  window.addEventListener('appinstalled', onInstalled);
  window.addEventListener('dotascope-installed', onInstalled);

  // ¿La PWA ya está instalada aunque estemos en una pestaña? Chrome no
  // dispara beforeinstallprompt en ese caso; se detecta con
  // getInstalledRelatedApps + related_applications (webapp) en el manifest.
  const nav = window.navigator as Navigator & {
    getInstalledRelatedApps?: () => Promise<Array<{ platform?: string }>>;
  };
  if (typeof nav.getInstalledRelatedApps === 'function') {
    const check = () => {
      nav.getInstalledRelatedApps!()
        .then((apps) => {
          if (apps && apps.length > 0 && !detectedInstalled) {
            detectedInstalled = true;
            notify();
          }
        })
        .catch(() => { /* no soportado en este navegador */ });
    };
    if (document.readyState === 'complete') check();
    else window.addEventListener('load', check, { once: true });
  }

  // Si Chrome no ofrece el prompt tras la espera de engagement, recién
  // ahí el botón pasa a mostrar cómo instalar desde el menú.
  const startedAt = performance.now();
  const armTimeout = () => {
    const elapsed = performance.now() - startedAt;
    const remaining = WAIT_TIMEOUT_MS - elapsed;
    if (remaining <= 0) {
      if (!promptEvent && !waitTimedOut) {
        waitTimedOut = true;
        notify();
      }
      return;
    }
    window.setTimeout(armTimeout, remaining);
  };
  armTimeout();
}

export function usePwaInstall() {
  const [, setTick] = useState(0);

  useEffect(() => {
    init();
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    fn();
    return () => {
      listeners.delete(fn);
    };
  }, []);

  const state: InstallState = resolveInstallState({
    isStandalone: typeof window !== 'undefined' && isStandalone(),
    detectedInstalled,
    hasPrompt: !!promptEvent,
    supportsPrompt: typeof navigator !== 'undefined' && supportsInstallPrompt(navigator.userAgent),
    waitTimedOut,
  });

  /**
   * Clic en «Instalar app». Si el prompt ya está capturado, abre el
   * diálogo nativo de inmediato. Si aún no, deja la intención pendiente:
   * cuando Chrome lo entregue (dentro de la ventana del gesto) se abre
   * solo; si tarda más, el botón queda en estado listo.
   */
  const installApp = (): Promise<boolean> => {
    init();
    // Leer también el global por si el evento llegó entre renders.
    if (!promptEvent) {
      const stored = (window as WindowWithPrompt).__dotascopeInstallPrompt;
      if (stored) promptEvent = stored;
    }
    if (promptEvent) return runPrompt();
    pendingClickedAt = Date.now();
    notify();
    return Promise.resolve(false);
  };

  return {
    state,
    isInstalled: state === 'installed',
    isInstallable: state === 'ready',
    canPrompt: state === 'ready',
    isWaiting: state === 'waiting' && pendingClickedAt !== null,
    installApp,
  };
}
