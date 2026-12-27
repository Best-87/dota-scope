import { LocalNotifications } from '@capacitor/local-notifications';
import { isNativeApp } from './push';
import { notificationIdForTag } from '../utils/notifications';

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
      id: 'dotascope_alerts_v2',
      name: 'Alertas DotaScope',
      description: 'Nuevas partidas, análisis listos y cambios de rango',
      importance: 5,
      visibility: 1,
      vibration: true,
      sound: 'dotascope_chime.wav',
    }).catch(() => {});

    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() / 1000) % 2147483647,
          title: 'DotaScope — Notificación de prueba 🔔',
          body: 'Así se verán los avisos de nuevas partidas y cambios de rango.',
          channelId: 'dotascope_alerts_v2',
          smallIcon: 'ic_stat_icon',
          largeIcon: 'ic_notification_large',
          iconColor: '#D6AD55', sound: 'dotascope_chime.wav',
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
export async function scheduleNativeNotification(title: string, body: string, tag?: string, data?: Record<string, unknown>): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await LocalNotifications.createChannel({ id:'dotascope_alerts_v2', name:'Alertas DotaScope', description:'Nuevas partidas, análisis listos y cambios de rango', importance:5, visibility:1, vibration:true, sound:'dotascope_chime.wav' }).catch(()=>{});
    await LocalNotifications.schedule({ notifications:[{ id: notificationIdForTag(tag), title, body, channelId:'dotascope_alerts_v2', smallIcon:'ic_stat_icon', largeIcon:'ic_notification_large', iconColor:'#D6AD55', sound:'dotascope_chime.wav', schedule:{ at:new Date(Date.now()+500), allowWhileIdle:true }, extra:{ tag, route: typeof data?.route==='string'?data.route:undefined, matchId: data?.matchId!=null?String(data.matchId):undefined, accountId: data?.accountId!=null?String(data.accountId):undefined } }] });
  } catch {}
}

/** Toque en notificación local (barra de estado) -> abre la partida. */
export async function initLocalNotificationTap(onTap:(data:Record<string,string>)=>void):Promise<()=>void>{
 if(!isNativeApp()) return ()=>{};
 const h=await LocalNotifications.addListener('localNotificationActionPerformed',(a)=>{
   const e=(a.notification.extra??{}) as Record<string,string>; onTap(e);
 }).catch(()=>null);
 return ()=>{ if(h) void h.remove(); };
}
export async function ensureNotificationChannel():Promise<void>{
 if(!isNativeApp()) return;
 await LocalNotifications.createChannel({id:'dotascope_alerts_v2',name:'Alertas DotaScope',description:'Nuevas partidas, análisis listos y cambios de rango',importance:5,visibility:1,vibration:true,sound:'dotascope_chime.wav'}).catch(()=>{});
}
