import { LocalNotifications } from '@capacitor/local-notifications';
import { isNativeApp } from './push';

/**
 * Notificación de prueba nativa (APK): se programa para dentro de 3 segundos
 * así el usuario puede salir de la app y verla llegar en la barra de estado
 * con el icono de DotaScope, igual que un push real.
 */
export async function scheduleNativeTestNotification(): Promise<
  'granted' | 'denied' | 'unsupported'
> {
  if (!isNativeApp()) return 'unsupported';
  try {
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display === 'prompt' || perm.display === 'prompt-with-rationale') {
      perm = await LocalNotifications.requestPermissions();
    }
    if (perm.display !== 'granted') return 'denied';

    await LocalNotifications.createChannel({
      id: 'dotascope_alerts',
      name: 'Alertas DotaScope',
      description: 'Nuevas partidas, análisis listos y cambios de rango',
      importance: 5,
      visibility: 1,
      vibration: true,
    }).catch(() => {});

    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() / 1000) % 2147483647,
          title: 'DotaScope — Notificación de prueba 🔔',
          body: 'Así se verán los avisos de nuevas partidas y cambios de rango.',
          channelId: 'dotascope_alerts',
          smallIcon: 'ic_stat_icon',
          largeIcon: 'ic_notification_large',
          iconColor: '#D6AD55',
          schedule: {
            at: new Date(Date.now() + 3000),
            allowWhileIdle: true,
          },
          extra: { tag: 'test' },
        },
      ],
    });
    return 'granted';
  } catch {
    return 'denied';
  }
}

/** Notificación local inmediata (partida nueva/parseada/rango) en la APK. */
export async function scheduleNativeNotification(title: string, body: string, tag?: string): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await LocalNotifications.createChannel({ id:'dotascope_alerts', name:'Alertas DotaScope', description:'Nuevas partidas, análisis listos y cambios de rango', importance:5, visibility:1, vibration:true }).catch(()=>{});
    await LocalNotifications.schedule({ notifications:[{ id: Math.floor(Date.now()/1000)%2147483647, title, body, channelId:'dotascope_alerts', smallIcon:'ic_stat_icon', largeIcon:'ic_notification_large', iconColor:'#D6AD55', schedule:{ at:new Date(Date.now()+500), allowWhileIdle:true }, extra:{ tag } }] });
  } catch {}
}
