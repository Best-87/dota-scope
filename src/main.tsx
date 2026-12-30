import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { PlayerProvider } from './context/PlayerContext'
import { NotificationProvider } from './context/NotificationContext'
import './index.css'
import { initDensity } from './utils/density'
initDensity();
import { initOta } from './native/ota'
import { Capacitor } from '@capacitor/core'
import { initEarlyPushTap } from './native/push'
import { consumeNativeNotificationTap } from './native/notificationTapNative'

// Tap de notificación en frío: escuchar antes de renderizar para no perderlo,
// y consumir la captura nativa del intent (red de seguridad si el evento JS
// se perdió antes de que el listener existiera).
initEarlyPushTap();
void consumeNativeNotificationTap();

// Retorno Steam iniciado en APK: la web vuelve a la raíz (SearchPage no está
// montada ahí), así que redirigimos al deep link antes de renderizar.
if (window.location.search.includes('native=1') && window.location.search.includes('openid.')) {
  window.location.replace(`dotascope://auth${window.location.search}`);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <NotificationProvider>
        <PlayerProvider>
          <App />
        </PlayerProvider>
      </NotificationProvider>
    </HashRouter>
  </React.StrictMode>,
)

// OTA (solo APK): confirma bundle sano y busca actualización web.
void initOta();

// Register PWA Service Worker with auto-update & Periodic Background Sync
if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  void (async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      console.log('[PWA] Service Worker registrado:', reg.scope);
      reg.update();

      // Register Periodic Background Sync if supported (Android Chrome/Edge/PWA)
      if ('periodicSync' in reg) {
        try {
          const status = await (navigator as any).permissions.query({
            name: 'periodic-background-sync',
          });
          if (status.state === 'granted') {
            await (reg as any).periodicSync.register('check-dota-matches', {
              minInterval: 10 * 60 * 1000, // 10 minutes minimum
            });
            console.log('[PWA] Periodic Background Sync registrado');
          }
        } catch {
          // Ignored if not permitted by user browser settings
        }
      }

      // Sync active player to Service Worker for background notifications
      const storedId = localStorage.getItem('dotascope_account_id');
      if (storedId) {
        const readyReg = await navigator.serviceWorker.ready;
        readyReg.active?.postMessage({
          type: 'SET_ACTIVE_ACCOUNT',
          accountId: Number(storedId),
        });
      }
    } catch (err) {
      console.warn('[PWA] Error al registrar Service Worker:', err);
    }
  })();
}
