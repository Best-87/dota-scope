import { registerPlugin } from '@capacitor/core';
import { isNativeApp } from './push';
import { storePendingNotificationRoute } from '../utils/notificationTap';

/**
 * Red de seguridad del tap en la APK: MainActivity captura los extras del
 * intent (FCM/local, frío y caliente) en preferencias nativas y este
 * plugin los entrega a JS. El listener JS se registra de forma asíncrona y
 * en frío el evento puede perderse; con esto la ruta pendiente se guarda
 * igual y el router la consume aplicando la cuenta del aviso.
 * Requiere APK con NotificationTapPlugin (versionCode 16+); en un APK
 * viejo la llamada rechaza y se sigue con el listener habitual.
 */
interface NotificationTapPlugin {
  consumePendingTap(): Promise<{ data?: Record<string, string>; at?: number }>;
}
const NotificationTap = registerPlugin<NotificationTapPlugin>('NotificationTap');

/** Consume el tap capturado en nativo y lo guarda como ruta pendiente. */
export async function consumeNativeNotificationTap(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const { data } = await NotificationTap.consumePendingTap();
    if (!data || (!data.matchId && !data.route)) return false;
    return storePendingNotificationRoute(data);
  } catch {
    return false; // APK sin el plugin: manda el listener JS
  }
}
