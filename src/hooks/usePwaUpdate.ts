import { useState, useEffect, useCallback, useRef } from 'react';

const DISMISS_KEY = 'dotascope_pwa_update_dismissed_at';
const DISMISS_MS = 24 * 60 * 60 * 1000;

/**
 * Actualización web/PWA: el usuario decide.
 * - Detecta el service worker en espera y solo lo anuncia.
 * - Nada se activa ni se recarga solo: ni al detectar, ni al volver a la
 *   pestaña, ni cuando el SW nuevo se activa por otra vía.
 * - «Actualizar» activa el SW en espera y recarga una vez.
 * - «Más tarde» pospone el aviso 24 h.
 */
export function usePwaUpdate() {
  const [isUpdateAvailable, setIsUpdateAvailable] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const userRequestedRef = useRef(false);
  const reloadingRef = useRef(false);

  const dismissedRecently = () => {
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return at > 0 && Date.now() - at < DISMISS_MS;
    } catch { return false; }
  };

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let registration: ServiceWorkerRegistration | null = null;
    let interval: ReturnType<typeof setInterval> | null = null;

    const announce = (worker: ServiceWorker) => {
      setWaitingWorker(worker);
      if (!dismissedRecently()) setIsUpdateAvailable(true);
    };
    const trackWaiting = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting && navigator.serviceWorker.controller) announce(reg.waiting);
    };
    const onUpdateFound = () => {
      const installing = registration?.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          announce(installing);
        }
      });
    };
    // Solo recargar si el usuario pulsó «Actualizar».
    const onControllerChange = () => {
      if (!userRequestedRef.current || reloadingRef.current) return;
      reloadingRef.current = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    const check = () => { registration?.update().catch(() => {}); };
    const onVisibility = () => { if (document.visibilityState === 'visible') check(); };

    navigator.serviceWorker.ready.then((reg) => {
      registration = reg;
      trackWaiting(reg);
      reg.addEventListener('updatefound', onUpdateFound);
      check();
      interval = setInterval(check, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('online', check);
    }).catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', check);
      if (interval) clearInterval(interval);
    };
  }, []);

  const updateApp = useCallback(async () => {
    userRequestedRef.current = true;
    setIsUpdating(true);
    try { localStorage.removeItem(DISMISS_KEY); } catch { /* ignore */ }
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      // Si el SW no toma el control en unos segundos, recargar igual:
      // la navegación es network-first y trae la versión nueva.
      setTimeout(() => {
        if (!reloadingRef.current) { reloadingRef.current = true; window.location.reload(); }
      }, 3000);
    } else {
      window.location.reload();
    }
  }, [waitingWorker]);

  const dismissUpdate = useCallback(() => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
    setIsUpdateAvailable(false);
  }, []);

  return { isUpdateAvailable, updateApp, dismissUpdate, isUpdating };
}
