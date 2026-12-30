export const NOTIFICATION_ICON = 'icons/icon-192.png';
export const NOTIFICATION_BADGE = 'icons/badge-96.png';

/** Tap en aviso de actualización: abre Más directo en «Cambios recientes». */
export const MAS_CHANGES_ROUTE = '/hub?mas=cambios';

export type NotifPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export interface DotaNotification {
  id: string;
  accountId?: number | null;
  title: string;
  body: string;
  icon?: string;
  tag?: string;
  data?: Record<string, unknown>;
  timestamp: number;
  read: boolean;
}

export interface NotificationPreferences {
  newMatches: boolean;
  parsedReplays: boolean;
  systemUpdates: boolean;
  rankChanges: boolean;
  vibration: boolean;
  sound: boolean;
  dailyRecommendation: boolean;
  dailyRecommendationTime: string; // HH:mm America/Sao_Paulo
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  newMatches: true,
  parsedReplays: true,
  systemUpdates: true,
  rankChanges: true,
  vibration: true,
  sound: true,
  dailyRecommendation: true,
  dailyRecommendationTime: '18:00',
};

const PREFS_STORAGE_KEY = 'dotascope_notif_prefs';

export function loadNotificationPreferences(): NotificationPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_NOTIFICATION_PREFS };
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      newMatches: typeof parsed.newMatches === 'boolean' ? parsed.newMatches : true,
      parsedReplays: typeof parsed.parsedReplays === 'boolean' ? parsed.parsedReplays : true,
      systemUpdates: typeof parsed.systemUpdates === 'boolean' ? parsed.systemUpdates : true,
      rankChanges: typeof parsed.rankChanges === 'boolean' ? parsed.rankChanges : true,
      vibration: typeof parsed.vibration === 'boolean' ? parsed.vibration : true,
      sound: typeof parsed.sound === 'boolean' ? parsed.sound : true,
      dailyRecommendation: typeof parsed.dailyRecommendation === 'boolean' ? parsed.dailyRecommendation : true,
      dailyRecommendationTime: typeof parsed.dailyRecommendationTime === 'string' && /^\d{1,2}:\d{2}$/.test(parsed.dailyRecommendationTime) ? parsed.dailyRecommendationTime : '18:00',
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPreferences(prefs: NotificationPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Determina si una notificación debe emitirse según las preferencias activas del usuario.
 * Las notificaciones de prueba (`tag === 'test'`) siempre se permiten.
 */
export function shouldSendNotificationByPrefs(
  tag: string | undefined,
  prefs: NotificationPreferences
): boolean {
  const t = tag ?? '';
  if (t === 'test') return true;
  if (t.includes('new_match')) return prefs.newMatches;
  if (t.includes('rank_change')) return prefs.rankChanges;
  if (t.includes('parsed') || t.includes('parse_requested')) return prefs.parsedReplays;
  if (t.includes('daily_recommendation')) return prefs.dailyRecommendation;
  if (t.includes('update') || t.includes('goal') || t.includes('system')) {
    return prefs.systemUpdates;
  }
  return true;
}

/**
 * Clave persistente de deduplicación: partida + cuenta. La misma partida de
 * un amigo y la tuya son avisos distintos; la misma partida+cuenta, nunca
 * dos veces (reabrir, cambiar de cuenta o actualizar OTA no la revive).
 */
export function notificationDedupeKey(
  tag: string | undefined,
  accountId?: number | null,
  data?: Record<string, unknown>,
): string | undefined {
  const t = tag?.trim();
  if (!t || t === 'test' || t.startsWith('test_')) return undefined;
  const matchId = Number(data?.matchId) || Number(/(?:new_match|parsed)_(\d+)/.exec(t)?.[1]);
  const acct = Number(data?.accountId) || accountId || 0;
  if (Number.isFinite(matchId) && matchId > 0 && /^(new_match|parsed)_/.test(t))
    return `${t.split('_').slice(0, t.startsWith('new_match') ? 2 : 1).join('_')}_${matchId}:${acct}`;
  return acct ? `${t}:${acct}` : t;
}

function sameNotification(a: DotaNotification, b: DotaNotification): boolean {
  if (a.id === b.id) return true;
  const ka = notificationDedupeKey(a.tag, a.accountId, a.data);
  const kb = notificationDedupeKey(b.tag, b.accountId, b.data);
  return Boolean(ka && kb && ka === kb);
}

/**
 * Fusiona en la bandeja deduplicando por partida+cuenta. Si ya existía, la
 * fila se actualiza (título/cuerpo/datos) pero conserva su timestamp, su
 * estado leído y su id: nunca vuelve a aparecer como "ahora" ni duplicada.
 * (30/12: la partida de Silencer de ayer reaparecía como nueva.)
 */
export function mergeNotificationWithDedup(
  existing: DotaNotification[],
  incoming: DotaNotification,
  maxStored = 50
): DotaNotification[] {
  const prior = existing.find((item) => sameNotification(item, incoming));
  const merged: DotaNotification = prior
    ? { ...incoming, id: prior.id, timestamp: prior.timestamp, read: prior.read }
    : incoming;
  const filtered = existing.filter((item) => !sameNotification(item, incoming));
  // La fila actualizada conserva su posición temporal: ordenar por timestamp.
  return [merged, ...filtered]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, maxStored);
}

/** Limpia duplicados ya guardados (bug anterior), quedándose con la fila más antigua. */
export function dedupeStoredNotifications(list: DotaNotification[]): DotaNotification[] {
  const out: DotaNotification[] = [];
  for (const item of [...list].sort((a, b) => a.timestamp - b.timestamp)) {
    if (!out.some((kept) => sameNotification(kept, item))) out.push(item);
  }
  return out.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * Única fuente de verdad para resolver la ruta interna al hacer click en un toast o alerta.
 */
export function resolveNotificationRoute(notif: DotaNotification): string | null {
  if ((notif.tag ?? '').startsWith('ota_update_')) return MAS_CHANGES_ROUTE;
  const customRoute = notif.data?.route;
  if (typeof customRoute === 'string' && customRoute.startsWith('/')) {
    return customRoute;
  }

  const matchId = notif.data?.matchId;
  if (typeof matchId === 'number' || typeof matchId === 'string') {
    const numId = Number(matchId);
    if (Number.isFinite(numId) && numId > 0) {
      return `/match/${numId}`;
    }
  }

  const t = notif.tag ?? '';
  const accountId = notif.data?.accountId ?? notif.accountId;
  if (typeof accountId === 'number' && Number.isFinite(accountId) && accountId > 0) {
    if (t.includes('daily_recommendation')) return `/profile/${accountId}?picks=1`;
    if (t.includes('profile') || t.includes('goal') || t.includes('rank_change')) {
      return `/profile/${accountId}`;
    }
    if (t.includes('dashboard') || t.includes('test')) {
      return `/dashboard/${accountId}`;
    }
  }

  return null;
}

/** Ruta desde datos FCM/local (strings) para tap en frío o caliente. */
export function routeFromNotificationData(data: Record<string, unknown> | undefined | null): string | null {
  if (!data) return null;
  if (typeof data.tag === 'string' && data.tag.startsWith('ota_update_')) return MAS_CHANGES_ROUTE;
  if (typeof data.route === 'string' && data.route.startsWith('/')) return data.route;
  const matchId = Number(data.matchId);
  if (Number.isFinite(matchId) && matchId > 0) return `/match/${matchId}`;
  const accountId = Number(data.accountId);
  if (Number.isFinite(accountId) && accountId > 0) return `/dashboard/${accountId}`;
  return null;
}
/** ID entero estable por tag: mismo aviso reemplaza, distintos no colisionan. */
export function notificationIdForTag(tag: string | undefined, now = Date.now()): number {
  if (!tag || tag === 'test') return Math.floor(now / 1000) % 2147483647;
  let h = 2166136261;
  for (let i = 0; i < tag.length; i++) { h ^= tag.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 2147483646 + 1;
}

/** Tag estable compartido por parseo manual, poller local y FCM. */
export function canonicalNotificationTag(tag: string | undefined, data?: Record<string, unknown>): string | undefined {
  const matchId = Number(data?.matchId);
  if (tag?.startsWith('parsed_') && Number.isFinite(matchId) && matchId > 0) return `parsed_${matchId}`;
  if (tag?.startsWith('new_match_') && Number.isFinite(matchId) && matchId > 0) return `new_match_${matchId}`;
  return tag;
}
/**
 * En la APK con FCM registrado, el aviso de sistema de partida nueva lo emite
 * el Worker (app abierta o cerrada); el poller local solo deja la fila en la
 * campana. Sin esto, el FCM en segundo plano no pasa por el ledger local y al
 * abrir la app el poller emitía un segundo aviso de la misma partida.
 */
export function newMatchInboxOnly(native: boolean, hasFcmToken: boolean): boolean {
  return native && hasFcmToken;
}
/**
 * Siembra el ledger desde la bandeja ya guardada (actualizar OTA/APK no
 * debe revivir avisos viejos: 30/12 la partida de Silencer de XTM del 29/12
 * seguía apareciendo como nueva porque el ledger nunca se sembró desde el
 * inbox preexistente). Filas legacy sin matchId en data se reconocen por el
 * tag new_match_<id>/parsed_<id>; sin cuenta conocida se siembra también la
 * clave comodín :0 para bloquear cualquier ruta que la re-emita.
 */
export function seedLedgerFromNotifications(
  ledger: Record<string, number>,
  list: DotaNotification[],
): Record<string, number> {
  const out = { ...ledger };
  for (const item of list) {
    const key = notificationDedupeKey(item.tag, item.accountId, item.data);
    if (!key) continue;
    const ts = Number(item.timestamp) || Date.now();
    if (!out[key] || ts < out[key]) out[key] = ts;
    const m = /^(new_match|parsed)_(\d+):/.exec(key);
    if (m) {
      const wild = `${m[1]}_${m[2]}:0`;
      if (!out[wild] || ts < out[wild]) out[wild] = ts;
    }
  }
  return out;
}

export const NOTIFICATION_DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;
export function shouldEmitNotification(ledger: Record<string, number>, tag: string | undefined, now = Date.now()): boolean {
  if (!tag || tag === 'test' || tag.startsWith('test_')) return true;
  const last = ledger[tag];
  if (!last) {
    // Comodín sembrado desde una fila legacy sin cuenta: esa partida ya se
    // notificó, ninguna ruta (poller/FCM/SW) la vuelve a emitir.
    const m = /^(new_match|parsed)_(\d+):/.exec(tag);
    if (m && ledger[`${m[1]}_${m[2]}:0`]) return false;
    return true;
  }
  // Partida ya notificada (clave partida+cuenta): nunca otra vez, aunque
  // pasen días. El ledger se poda a 30 días en claimNotification.
  if (/^(new_match|parsed)_/.test(tag)) return false;
  return now - last >= NOTIFICATION_DEDUPE_WINDOW_MS;
}
/** Garantiza el nombre del perfil en el cuerpo, sin duplicarlo. */
export function withProfileName(body: string, profileName?: string | null): string {
  const name = profileName?.trim();
  if (!name || body.includes(name)) return body;
  return `${name} · ${body}`;
}

export interface MatchNotificationFields {
  profileName?: string | null;
  heroName?: string | null;
  kills?: number | null;
  deaths?: number | null;
  assists?: number | null;
  player_slot?: number | null;
  radiant_win?: boolean | null;
  start_time?: number | null;
}
export function formatMatchNotificationTime(startTimeSec?: number | null): string {
  if (!startTimeSec) return '';
  return new Intl.DateTimeFormat('es', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(startTimeSec * 1000));
}
/** Cuerpo único de aviso de partida: perfil, héroe, K/D/A, resultado y horario SP. */
export function formatMatchNotificationBody(fields: MatchNotificationFields, suffix = 'Toca para ver el análisis.'): string {
  const result = fields.radiant_win === undefined || fields.radiant_win === null || fields.player_slot === undefined || fields.player_slot === null
    ? '' : ((fields.player_slot < 128) === fields.radiant_win ? 'Victoria' : 'Derrota');
  const kda = [fields.kills, fields.deaths, fields.assists].every((v) => Number.isFinite(v))
    ? `K/D/A ${fields.kills}/${fields.deaths}/${fields.assists}` : '';
  const parts = [fields.profileName?.trim(), fields.heroName?.trim(), kda,
    result, formatMatchNotificationTime(fields.start_time)].filter(Boolean);
  return `${parts.join(' · ')} · ${suffix}`;
}
