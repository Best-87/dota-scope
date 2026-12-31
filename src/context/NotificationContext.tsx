import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import {
  loadNotificationPreferences,
  NOTIFICATION_BADGE,
  NOTIFICATION_ICON,
  mergeNotificationWithDedup, dedupeStoredNotifications, notificationDedupeKey, seedLedgerFromNotifications, canonicalNotificationTag, shouldEmitNotification, withProfileName,
  resolveNotificationRoute,
  saveNotificationPreferences,
  shouldSendNotificationByPrefs,
  type DotaNotification,
  type NotifPermission,
  type NotificationPreferences,
} from '../utils/notifications';
import { getStoredFcmToken, initNativePush, isNativeApp, registerNativePush } from '../native/push';
import { storePendingNotificationRoute } from '../utils/notificationTap';
import { advanceWatermark, cleanupAllInboxes, isBelowWatermark, seedWatermarks, watermarkFor } from '../utils/notificationWatermark';
import { ensureNotificationChannel, initLocalNotificationTap, scheduleNativeNotification, scheduleNativeTestNotification } from '../native/localTest';
import { registerAllProfiles } from '../native/deviceRegistry';
import { restoreSoundPreference } from '../native/soundPreference';
import { checkForOtaUpdate, onOtaStatus, otaUpdateInboxContent, shouldNotifyOtaUpdate } from '../native/ota';
import { playNotificationSound, shouldPlayNotificationSound, unlockNotificationSound, NOTIFICATION_SOUND_URL } from '../utils/notificationSound';
import { buildDailyRecommendation, dailyRecommendationTag, isDailyRecommendationDue, saoPauloDateKey } from '../utils/dailyRecommendation';
import { getRecentMatches } from '../api/opendota';
import { didWin } from '../utils/formatting';
import { getHeroNameById } from '../utils/constants';

export type { NotifPermission, DotaNotification, NotificationPreferences };
export { resolveNotificationRoute };

export interface NotificationContextValue {
  permission: NotifPermission;
  preferences: NotificationPreferences;
  notifications: DotaNotification[];
  unreadCount: number;
  activeToast: DotaNotification | null;
  currentAccountId: number | null;
  isNativeApp: boolean;
  nativeToken: string | null;
  setCurrentAccountId: (id: number | null) => void;
  updatePreference: <K extends keyof NotificationPreferences>(
    key: K,
    value: NotificationPreferences[K]
  ) => void;
  requestPermission: () => Promise<NotifPermission>;
  sendNotification: (
    title: string,
    body: string,
    options?: {
      accountId?: number | null;
      icon?: string;
      tag?: string;
      data?: Record<string, unknown>;
      silent?: boolean;
      fromPush?: boolean;
      force?: boolean;
      inboxOnly?: boolean;
      suppressToast?: boolean;
      profileName?: string | null;
    }
  ) => void;
  dismissToast: () => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  removeNotification: (id: string) => void;
  clearAll: () => void;
  testNotification: () => Promise<NotifPermission>;
}

const NOTIF_STORE_PREFIX = 'dotascope_notifications_u_';
const MAX_STORED = 50;
const DEDUPE_LEDGER_KEY = 'dotascope_notification_dedupe_v1';
function loadDedupeLedger(): Record<string, number> {
  try { const v = JSON.parse(localStorage.getItem(DEDUPE_LEDGER_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function claimNotification(tag: string | undefined, accountId?: number | null, data?: Record<string, unknown>): boolean {
  const key = notificationDedupeKey(tag, accountId, data);
  if (!key) return true;
  seedLedgerFromAllInboxes();
  // Marca de agua por cuenta (todas las rutas: poller, FCM en primer plano,
  // SW): una partida nueva por debajo de la marca nunca se emite, aunque no
  // quedara fila ni reclamo local del aviso original. En la igualdad decide
  // el ledger; por encima, reclamarla hace avanzar la marca. Las parseadas
  // quedan fuera (parseo manual de partida vieja avisa siempre).
  const newMatch = /^new_match_(\d+):/.exec(key);
  if (newMatch) {
    const matchId = Number(newMatch[1]);
    if (isBelowWatermark(watermarkFor(accountId), matchId)) return false;
  }
  const now = Date.now(); const ledger = loadDedupeLedger();
  if (!shouldEmitNotification(ledger, key, now)) return false;
  if (newMatch) advanceWatermark(accountId, Number(newMatch[1]));
  ledger[key] = now;
  for (const [k, ts] of Object.entries(ledger)) if (now - Number(ts) > 30 * 24 * 60 * 60 * 1000) delete ledger[k];
  try { localStorage.setItem(DEDUPE_LEDGER_KEY, JSON.stringify(ledger)); } catch {}
  return true;
}
function profileNameFor(accountId: number | null, explicit?: string | null, data?: Record<string, unknown>): string | null {
  if (explicit?.trim()) return explicit.trim();
  if (typeof data?.profileName === 'string' && data.profileName.trim()) return data.profileName.trim();
  try {
    const history = JSON.parse(localStorage.getItem('dota_player_history') || '[]');
    const found = Array.isArray(history) ? history.find((h: any) => Number(h.accountId) === Number(accountId)) : null;
    if (found?.personaname) return String(found.personaname);
  } catch {}
  return accountId ? `ID ${accountId}` : null;
}

function getStorageKey(accountId: number | null): string {
  return accountId ? `${NOTIF_STORE_PREFIX}${accountId}` : `${NOTIF_STORE_PREFIX}guest`;
}

function seedLedgerFromAllInboxes(): void {
  try {
    let ledger = loadDedupeLedger();
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(NOTIF_STORE_PREFIX)) continue;
      const parsed = JSON.parse(localStorage.getItem(k) || '[]');
      if (Array.isArray(parsed)) ledger = seedLedgerFromNotifications(ledger, parsed as DotaNotification[]);
    }
    localStorage.setItem(DEDUPE_LEDGER_KEY, JSON.stringify(ledger));
  } catch {}
}

function loadStored(accountId: number | null): DotaNotification[] {
  // Limpieza única entre bandejas + siembra de marcas al cargar: duplicados
  // de la misma partida bajo dos cuentas colapsan a la fila más antigua con
  // su fecha real (leída si ya no es fresca), nunca "ahora".
  cleanupAllInboxes();
  seedWatermarks();
  try {
    const raw = localStorage.getItem(getStorageKey(accountId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const deduped = dedupeStoredNotifications(parsed as DotaNotification[]);
    // Persistir la limpieza y sembrar el ledger desde lo ya guardado: una
    // fila vieja (Silencer 29/12) nunca vuelve como nueva tras OTA/APK.
    if (deduped.length !== parsed.length) saveStored(accountId, deduped);
    const ledger = seedLedgerFromNotifications(loadDedupeLedger(), deduped);
    try { localStorage.setItem(DEDUPE_LEDGER_KEY, JSON.stringify(ledger)); } catch {}
    return deduped;
  } catch {
    return [];
  }
}

function saveStored(accountId: number | null, notifs: DotaNotification[]) {
  try {
    localStorage.setItem(getStorageKey(accountId), JSON.stringify(notifs.slice(0, MAX_STORED)));
  } catch {
    // Ignore storage quota errors
  }
}

export const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentAccountId, setCurrentAccountId] = useState<number | null>(() => {
    try {
      const stored = localStorage.getItem('dotascope_account_id');
      return stored ? Number(stored) : null;
    } catch {
      return null;
    }
  });

  const [nativeToken, setNativeToken] = useState<string | null>(() => getStoredFcmToken());
  const [permission, setPermission] = useState<NotifPermission>(() => {
    if (isNativeApp()) return getStoredFcmToken() ? 'granted' : 'default';
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission as NotifPermission;
  });

  const [preferences, setPreferences] = useState<NotificationPreferences>(() =>
    loadNotificationPreferences()
  );

  const [notifications, setNotifications] = useState<DotaNotification[]>(() =>
    loadStored(currentAccountId)
  );
  const [activeToast, setActiveToast] = useState<DotaNotification | null>(null);
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleToastDismiss = useCallback((id: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setActiveToast((current) => (current?.id === id ? null : current));
      toastTimerRef.current = null;
    }, 6500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // PC/web: desbloquear audio en la primera interacción (autoplay policy)
  useEffect(() => {
    if (isNativeApp()) return;
    return unlockNotificationSound();
  }, []);

  // Sincronizar permiso nativo en vivo si el usuario lo cambia desde ajustes del navegador
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('permissions' in navigator)) return;
    let statusObj: PermissionStatus | null = null;
    let cancelled = false;

    const handleChange = () => {
      if (!cancelled && typeof window !== 'undefined' && 'Notification' in window) {
        setPermission(Notification.permission as NotifPermission);
      }
    };

    navigator.permissions
      .query({ name: 'notifications' as PermissionName })
      .then((status) => {
        if (cancelled) return;
        statusObj = status;
        status.addEventListener('change', handleChange);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (statusObj) {
        statusObj.removeEventListener('change', handleChange);
      }
    };
  }, []);

  // Cargar notificaciones del jugador activo y avisar al Service Worker
  useEffect(() => {
    setNotifications(loadStored(currentAccountId));

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const msg = { type: 'SET_ACTIVE_ACCOUNT', accountId: currentAccountId };
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage(msg);
      } else {
        navigator.serviceWorker.ready
          .then((reg) => reg.active?.postMessage(msg))
          .catch(() => {});
      }
    }
  }, [currentAccountId]);

  // Escuchar alertas generadas por el Service Worker en segundo plano para registrarlas en bandeja
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        payload?: {
          accountId?: number | null;
          title?: string;
          body?: string;
          tag?: string;
          data?: Record<string, unknown>;
          timestamp?: number;
        };
      } | null;

      if (!data || data.type !== 'SW_NOTIFICATION_EMITTED' || !data.payload) return;

      const p = data.payload;
      const targetUser = p.accountId !== undefined ? p.accountId : currentAccountId;
      const incoming: DotaNotification = {
        id: `sw-${p.timestamp || Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        accountId: targetUser,
        title: p.title || 'DotaScope',
        body: p.body || '',
        icon: NOTIFICATION_ICON,
        tag: p.tag,
        data: p.data,
        timestamp: p.timestamp || Date.now(),
        read: false,
      };

      // La ruta SW también pasa por el ledger: sin esto re-emitía partidas
      // ya notificadas y la fila volvía como "ahora".
      if (!claimNotification(canonicalNotificationTag(p.tag, p.data), targetUser, p.data)) return;
      const existing = loadStored(targetUser ?? null);
      const updated = mergeNotificationWithDedup(existing, incoming, MAX_STORED);
      saveStored(targetUser ?? null, updated);

      if (targetUser === currentAccountId || (!targetUser && !currentAccountId)) {
        setNotifications(updated);
        if (shouldPlayNotificationSound({ native: isNativeApp(), soundEnabled: preferencesRef.current.sound })) {
          playNotificationSound();
        }
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, [currentAccountId]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const updatePreference = useCallback(
    <K extends keyof NotificationPreferences>(key: K, value: NotificationPreferences[K]) => {
      setPreferences((prev) => {
        const next = { ...prev, [key]: value };
        saveNotificationPreferences(next);
        return next;
      });
    },
    []
  );

  const requestPermission = useCallback(async (): Promise<NotifPermission> => {
    if (isNativeApp()) {
      const result = await registerNativePush();
      setPermission(result);
      return result;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'granted') {
      setPermission('granted');
      return 'granted';
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result as NotifPermission);
      if (result === 'granted' && 'serviceWorker' in navigator) {
        // Confirmación inmediata estilo Windows/Android: toast nativo con
        // icono, badge, sonido del sistema y acciones.
        const reg = await navigator.serviceWorker.ready.catch(() => null);
        const base = `${window.location.origin}${window.location.pathname}`;
        await reg?.showNotification('🔔 DotaScope — avisos activados', {
          body: 'Recibirás tus partidas, análisis y actualizaciones aquí.',
          icon: new URL('icons/icon-512.png', base).href,
          badge: new URL('icons/badge-96.png', base).href,
          tag: 'dotascope_permission_granted',
          renotify: true,
          silent: false,
          lang: 'es',
          dir: 'auto',
          timestamp: Date.now(),
          data: { url: `${base}#/hub?mas=cambios` },
          actions: [
            { action: 'open', title: 'Abrir DotaScope' },
            { action: 'dismiss', title: 'Cerrar' },
          ],
        } as NotificationOptions).catch(() => {});
      }
      return result as NotifPermission;
    } catch {
      return 'denied';
    }
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setActiveToast(null);
  }, []);

  const sendNotification = useCallback(
    (
      title: string,
      body: string,
      options?: {
        accountId?: number | null;
        icon?: string;
        tag?: string;
        data?: Record<string, unknown>;
        silent?: boolean;
        fromPush?: boolean;
        force?: boolean;
        inboxOnly?: boolean;
        suppressToast?: boolean;
        profileName?: string | null;
      }
    ) => {
      if (!options?.force && !shouldSendNotificationByPrefs(options?.tag, preferences)) {
        return;
      }

      const targetUser = options?.accountId !== undefined ? options.accountId : currentAccountId;
      const tag = canonicalNotificationTag(options?.tag, options?.data);
      const profileName = options?.inboxOnly || options?.suppressToast ? null : profileNameFor(targetUser, options?.profileName, options?.data);
      body = withProfileName(body, profileName);
      // force salta preferencias, nunca el dedupe: manual/poller/FCM comparten
      // clave partida+cuenta, también inboxOnly (fila en campana). Una partida
      // ya notificada no vuelve a emitirse ni a re-marcarse como nueva.
      if (!claimNotification(tag, targetUser, options?.data)) return;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const notif: DotaNotification = {
        id,
        accountId: targetUser,
        title,
        body,
        icon: options?.icon ?? NOTIFICATION_ICON,
        tag,
        data: { ...(options?.data || {}), profileName: profileName ?? undefined },
        timestamp: Date.now(),
        read: false,
      };

      // Dedupe: poller local y FCM pueden detectar lo mismo; un solo aviso.
      const existing = loadStored(targetUser);
      // 1. Guardar en bandeja deduplicando por tag semántico
      const updated = mergeNotificationWithDedup(existing, notif, MAX_STORED);
      saveStored(targetUser, updated);

      if (targetUser === currentAccountId || (!targetUser && !currentAccountId)) {
        setNotifications(updated);
        // En la APK el aviso es la notificación del sistema; sin toast duplicado.
        if (!options?.inboxOnly && !options?.suppressToast && !isNativeApp()) { setActiveToast(notif); scheduleToastDismiss(notif.id); }
      }

      // 2a. PC/web: campana propia si la pestaña está abierta
      const willShowNativeWeb = !options?.inboxOnly && !isNativeApp() && typeof Notification !== 'undefined' && Notification.permission === 'granted';
      const playChime = !willShowNativeWeb && !options?.inboxOnly && shouldPlayNotificationSound({ native: isNativeApp(), soundEnabled: preferences.sound, silent: options?.silent });
      if (playChime) playNotificationSound();

      // 2. Vibración en móvil sólo si la preferencia está activa
      if (!options?.inboxOnly && preferences.vibration && !options?.silent && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([180, 80, 180]);
        } catch {
          // Ignore
        }
      }

      // 3a. En la APK: notificación local nativa (parseada/nueva/rango)
      if (!options?.inboxOnly && isNativeApp()) void scheduleNativeNotification(title, body, tag, { ...(options?.data||{}), accountId: targetUser ?? undefined });
      // 3. Notificación nativa del sistema (Service Worker o Web Notification fallback)
      const resolvedRoute = resolveNotificationRoute(notif);
      const appBase =
        typeof window !== 'undefined'
          ? `${window.location.origin}${window.location.pathname}`
          : './';
      const targetHash = resolvedRoute ? `#${resolvedRoute}` : targetUser ? `#/dashboard/${targetUser}` : '#/';
      const targetUrl = `${appBase}${targetHash}`;

      const swData = {
        url: targetUrl,
        matchId: options?.data?.matchId,
        accountId: targetUser,
        ...(options?.data || {}),
      };

      const assetUrl = (rel: string) =>
        typeof window !== 'undefined' ? new URL(rel, appBase).href : rel;
      if (!options?.inboxOnly && !isNativeApp() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.ready
          .then((reg) => {
            if (reg.showNotification && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              reg.showNotification(title, {
                body,
                icon: assetUrl(notif.icon ?? NOTIFICATION_ICON),
                badge: assetUrl(NOTIFICATION_BADGE),
                vibrate: preferences.vibration && !options?.silent ? [200, 100, 200] : undefined,
                actions: [{ action: 'open', title: 'Abrir DotaScope' }, { action: 'dismiss', title: 'Cerrar' }],
                image: notif.icon && notif.icon !== NOTIFICATION_ICON ? assetUrl(notif.icon) : undefined,
                lang: 'es',
                dir: 'auto',
                tag: tag || `dota_${targetUser || 'general'}_${Date.now()}`,
                renotify: true,
                requireInteraction: false,
                silent: (options?.silent ?? false) || !preferences.sound,
                sound: assetUrl(NOTIFICATION_SOUND_URL),
                data: swData,
                timestamp: Date.now(),
              } as NotificationOptions);
            }
          })
          .catch(() => {});
      } else if (
        !options?.inboxOnly &&
        !isNativeApp() &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          const n = new Notification(title, {
            body,
            icon: assetUrl(notif.icon ?? NOTIFICATION_ICON),
            tag,
            silent: (options?.silent ?? false) || !preferences.sound,
            lang: 'es',
            dir: 'auto',
            data: swData,
          });
          n.onclick = () => {
            window.focus();
            if (resolvedRoute) {
              window.location.hash = `#${resolvedRoute}`;
            }
          };
          setTimeout(() => n.close(), 10000);
        } catch {
          // Ignore
        }
      }
    },
    [currentAccountId, preferences, scheduleToastDismiss]
  );

  const sendNotificationRef = useRef(sendNotification);
  sendNotificationRef.current = sendNotification;

  // Actualización: fila en NOTIFICACIONES una sola vez por versión y perfil.
  // Android avisa por la barra de estado (ota.ts) y aquí solo va la fila;
  // web además muestra la notificación del navegador, sin toast flotante
  // duplicado. El tap abre «Cambios recientes» (resolveNotificationRoute).
  useEffect(() => onOtaStatus((ota) => {
    if (ota.state !== 'available' || ota.dismissed) return;
    if (!preferencesRef.current.systemUpdates) return;
    const key = `dotascope_ota_inbox_${currentAccountId ?? 'guest'}`;
    let stored: string | null = null;
    try { stored = localStorage.getItem(key); } catch {}
    if (!shouldNotifyOtaUpdate(ota.latest, stored, true)) return;
    const content = otaUpdateInboxContent(ota.latest);
    sendNotificationRef.current(content.title, content.body, {
      tag: content.tag,
      accountId: currentAccountId,
      inboxOnly: isNativeApp(),
      suppressToast: true,
      data: { route: '/hub?mas=cambios' },
    });
    try { localStorage.setItem(key, ota.latest.version); } catch {}
  }), [currentAccountId, preferences.systemUpdates]);

  // Recomendación diaria: una vez al día a la hora elegida (SP), solo con
  // señal útil. Con la app abierta se revisa cada minuto; con la app cerrada
  // la manda el worker por FCM (preferencia registrada en Firestore).
  useEffect(() => {
    if (!currentAccountId || !preferences.dailyRecommendation) return;
    let cancelled = false;
    const check = async () => {
      const key = `dotascope_daily_rec_sent_${currentAccountId}`;
      let last: string | null = null;
      try { last = localStorage.getItem(key); } catch {}
      if (!isDailyRecommendationDue(new Date(), preferences.dailyRecommendationTime, last)) return;
      try {
        const recent = await getRecentMatches(currentAccountId);
        if (cancelled) return;
        const rec = buildDailyRecommendation(
          (recent || []).map((m) => ({
            hero_id: m.hero_id, start_time: m.start_time,
            won: didWin(m.player_slot, m.radiant_win),
            game_mode: m.game_mode, lobby_type: m.lobby_type,
          })),
          getHeroNameById,
        );
        // Marcar el día aunque no haya señal: no reintentar ni avisar por rutina.
        try { localStorage.setItem(key, saoPauloDateKey()); } catch {}
        if (!rec) return;
        sendNotificationRef.current(rec.title, rec.body, {
          tag: dailyRecommendationTag(),
          accountId: currentAccountId,
          data: { route: `/profile/${currentAccountId}?picks=1`, accountId: currentAccountId },
        });
      } catch { /* sin datos hoy: silencio */ }
    };
    void check();
    const id = setInterval(() => void check(), 60_000);
    const onVis = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelled = true; clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [currentAccountId, preferences.dailyRecommendation, preferences.dailyRecommendationTime]);

  // Avisar al registro de dispositivos cuando cambia la recomendación diaria
  // para que el worker sepa hora/activación con la app cerrada.
  useEffect(() => {
    try { window.dispatchEvent(new Event('dotascope-daily-rec-changed')); } catch {}
  }, [preferences.dailyRecommendation, preferences.dailyRecommendationTime]);

  // APK (Capacitor/FCM): token, primer plano y toque que abre la partida.
  useEffect(() => {
    if (!isNativeApp()) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    // El router consume la ruta pendiente (App/NotificationRouteProvider),
    // aplicando el accountId del aviso antes de navegar. Sin hash a mano.
    const openRoute = (data: Record<string, string>) => {
      storePendingNotificationRoute(data);
    };
    void restoreSoundPreference().then(() => ensureNotificationChannel());
    let cleanupLocal: (() => void) | undefined;
    void initLocalNotificationTap((data) => { if ((data.tag || '').startsWith('ota_update_')) { void checkForOtaUpdate(true); openRoute(data); try { window.dispatchEvent(new Event('dotascope-open-mas-changes')); } catch {} return; } openRoute(data); }).then((fn)=>{ if(cancelled) fn(); else cleanupLocal=fn; });
    void initNativePush({
      onToken: (token) => {
        setNativeToken(token);
        setPermission('granted');
      },
      onForeground: ({ title, body, data }) => {
        sendNotificationRef.current(title, body, {
          tag: data.tag || 'push',
          accountId: data.accountId ? Number(data.accountId) : undefined,
          profileName: data.profileName || null,
          fromPush: true,
          data: { ...data, matchId: data.matchId ? Number(data.matchId) : undefined },
        });
      },
      onTap: ({ data }) => openRoute(data),
    }).then((fn) => {
      if (cancelled) fn();
      else cleanup = fn;
    });
    return () => {
      cancelled = true;
      cleanup?.();
      cleanupLocal?.();
    };
  }, []);

  // Registro automático en Firestore: token + Steam ID, sin tocar secretos.
  // Se repite solo si cambia el token (reinstalación) o el jugador activo.
  useEffect(() => {
    if (!isNativeApp() || !nativeToken || !currentAccountId) return;
    const historyIds = (): number[] => {
      try {
        const raw = JSON.parse(localStorage.getItem('dota_player_history') || '[]');
        return Array.isArray(raw) ? raw.map((h: any) => Number(h?.accountId)).filter((n: number) => Number.isFinite(n) && n > 0) : [];
      } catch { return []; }
    };
    void registerAllProfiles(nativeToken, currentAccountId, false, historyIds());
    const onSound = () => { void registerAllProfiles(nativeToken, currentAccountId, true, historyIds()); };
    window.addEventListener('dotascope-sound-changed', onSound);
    window.addEventListener('dotascope-daily-rec-changed', onSound);
    return () => { window.removeEventListener('dotascope-sound-changed', onSound); window.removeEventListener('dotascope-daily-rec-changed', onSound); };
  }, [nativeToken, currentAccountId]);

  const markRead = useCallback(
    (id: string) => {
      setNotifications((prev) => {
        const updated = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        saveStored(currentAccountId, updated);
        return updated;
      });
    },
    [currentAccountId]
  );

  const markAllRead = useCallback(() => {
    setNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, read: true }));
      saveStored(currentAccountId, updated);
      return updated;
    });
  }, [currentAccountId]);

  const removeNotification = useCallback(
    (id: string) => {
      setNotifications((prev) => {
        const updated = prev.filter((n) => n.id !== id);
        saveStored(currentAccountId, updated);
        return updated;
      });
      setActiveToast((curr) => (curr?.id === id ? null : curr));
    },
    [currentAccountId]
  );

  const clearAll = useCallback(() => {
    setNotifications([]);
    saveStored(currentAccountId, []);
    dismissToast();
  }, [currentAccountId, dismissToast]);

  const testNotification = useCallback(async (): Promise<NotifPermission> => {
    if (isNativeApp()) {
      const perm = await scheduleNativeTestNotification();
      if (perm === 'granted') setPermission('granted');
      sendNotification(
        'DotaScope — Notificación de prueba',
        perm === 'granted'
          ? 'Llega en 3 segundos: sal de la app y mira tu barra de notificaciones.'
          : 'Sin permiso del sistema solo verás alertas dentro de la app. Actívalas en Ajustes → Apps → DotaScope → Notificaciones.',
        { tag: 'test', accountId: currentAccountId, silent: true }
      );
      return perm === 'unsupported' ? 'unsupported' : perm;
    }
    const perm = await requestPermission();
    sendNotification(
      'DotaScope — Notificaciones activas',
      perm === 'granted'
        ? 'Así se verán los avisos de nuevas partidas, análisis listos y cambios de rango.'
        : 'Sin permiso del sistema solo verás alertas dentro de la app. Actívalas en los ajustes del sitio.',
      { tag: 'test', accountId: currentAccountId }
    );
    return perm;
  }, [sendNotification, currentAccountId, requestPermission]);

  const value = useMemo(
    () => ({
      permission,
      preferences,
      notifications,
      unreadCount,
      activeToast,
      currentAccountId,
      isNativeApp: isNativeApp(),
      nativeToken,
      setCurrentAccountId,
      updatePreference,
      requestPermission,
      sendNotification,
      dismissToast,
      markRead,
      markAllRead,
      removeNotification,
      clearAll,
      testNotification,
    }),
    [
      permission,
      preferences,
      notifications,
      unreadCount,
      activeToast,
      currentAccountId,
      nativeToken,
      updatePreference,
      requestPermission,
      sendNotification,
      dismissToast,
      markRead,
      markAllRead,
      removeNotification,
      clearAll,
      testNotification,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}

export default NotificationContext;
