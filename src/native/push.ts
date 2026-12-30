import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { App } from '@capacitor/app';
import { storePendingNotificationRoute } from '../utils/notificationTap';

export const FCM_TOKEN_KEY = 'dotascope_fcm_token';

export interface NativePushPayload {
  title: string;
  body: string;
  data: Record<string, string>;
}

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export function getStoredFcmToken(): string | null {
  try {
    return localStorage.getItem(FCM_TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Pide permiso (Android 13+) y registra el dispositivo en FCM. */
export async function registerNativePush(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (!isNativeApp()) return 'unsupported';
  try {
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') return 'denied';
    await PushNotifications.register();
    return 'granted';
  } catch {
    return 'denied';
  }
}

/**
 * Escucha token, notificaciones en primer plano y toques.
 * Devuelve función de limpieza. No-op fuera de la APK.
 */
export async function initNativePush(handlers: {
  onToken: (token: string) => void;
  onForeground: (payload: NativePushPayload) => void;
  onTap: (payload: NativePushPayload) => void;
}): Promise<() => void> {
  if (!isNativeApp()) return () => {};
  const handles = await Promise.all([
    PushNotifications.addListener('registration', (token) => {
      try {
        localStorage.setItem(FCM_TOKEN_KEY, token.value);
      } catch {
        // ignore
      }
      handlers.onToken(token.value);
    }),
    PushNotifications.addListener('registrationError', () => {}),
    PushNotifications.addListener('pushNotificationReceived', (notification) => {
      handlers.onForeground({
        title: notification.title ?? 'DotaScope',
        body: notification.body ?? '',
        data: (notification.data ?? {}) as Record<string, string>,
      });
    }),
    PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      const n = action.notification;
      handlers.onTap({
        title: n.title ?? 'DotaScope',
        body: n.body ?? '',
        data: (n.data ?? {}) as Record<string, string>,
      });
    }),
  ]);
  // Si ya había permiso, registrar de una para refrescar el token.
  const perm = await PushNotifications.checkPermissions().catch(() => null);
  if (perm?.receive === 'granted') {
    await PushNotifications.register().catch(() => {});
  }
  // Al volver a la app, refrescar token FCM (rotaciones/reinstalaciones):
  // con la app cerrada el push lo entrega FCM, sin servicio en primer plano.
  const resume = await App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      void PushNotifications.register().catch(() => {});
      // Tap en caliente cuya entrega JS se perdió: la captura nativa del
      // intent (onNewIntent) sigue en preferencias; consumirla ahora.
      void import('./notificationTapNative')
        .then((m) => m.consumeNativeNotificationTap())
        .catch(() => {});
    }
  }).catch(() => null);
  return () => {
    handles.forEach((h) => void h.remove());
    if (resume) void resume.remove();
  };
}

let earlyTapStarted = false;
/**
 * Listener de tap lo antes posible (main.tsx, antes de renderizar): en frío
 * el evento puede llegar antes de que NotificationContext monte su listener.
 * Guarda la ruta pendiente; el router la consume al montar. La entrega
 * doble con initNativePush se deduplica en storePendingNotificationRoute.
 */
export function initEarlyPushTap(): void {
  if (!isNativeApp() || earlyTapStarted) return;
  earlyTapStarted = true;
  void PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    storePendingNotificationRoute((action.notification.data ?? {}) as Record<string, string>);
  }).catch(() => { earlyTapStarted = false; });
}
