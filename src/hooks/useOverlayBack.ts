import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { registerOverlayClose, handleOverlayBack } from '../utils/overlayBack';

let listenerReady = false;

/** Un solo listener nativo: atrás cierra la capa abierta; sin capa, historial o salir. */
function ensureBackListener() {
  if (listenerReady || !Capacitor.isNativePlatform()) return;
  listenerReady = true;
  void App.addListener('backButton', ({ canGoBack }) => {
    if (handleOverlayBack()) return;
    if (canGoBack) window.history.back();
    else void App.exitApp();
  });
}

/** Mientras `open`, el botón atrás de Android (y Escape en web) cierra esta capa. */
export function useOverlayBack(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    ensureBackListener();
    return registerOverlayClose(() => closeRef.current());
  }, [open ]);
}
