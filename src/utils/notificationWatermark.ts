import type { DotaNotification } from './notifications';

/**
 * Marca de agua por cuenta: matchId máximo ya conocido/notificado.
 *
 * PR #26/#28 reforzaron el ledger, pero la fuente seguía proponiendo
 * partidas viejas: el poller emitía todo lo > lastMatchId de las últimas
 * 24 h, y si el aviso original llegó por FCM con la app cerrada (sin fila
 * ni reclamo local) no había nada que sembrar y la partida revivía como
 * "ahora" (Silencer de XTM, 29/12, otra vez el 30/12 tras v1.8.61).
 *
 * La marca se siembra al cargar desde las bandejas de todas las cuentas, el
 * estado del poller y el ledger, y solo avanza. Ninguna ruta emite como
 * nueva una partida por debajo de la marca de su cuenta; en la igualdad
 * decide el ledger (la marca sembrada desde el propio poller coincide con
 * la partida que está a punto de avisar por primera vez). Las parseadas
 * quedan fuera: un parseo manual de partida vieja debe avisar siempre.
 */
export const WATERMARK_PREFIX = 'dotascope_notified_watermark_u_';
const NOTIF_STORE_PREFIX = 'dotascope_notifications_u_';
const POLL_PREFIX = 'dotascope_poller_state_u_';
const DEDUPE_LEDGER_KEY = 'dotascope_notification_dedupe_v1';
export const FRESH_WINDOW_MS = 24 * 60 * 60 * 1000;

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** matchId de una fila new_match (data o tag); null si no es partida nueva. */
export function newMatchIdOf(item: Pick<DotaNotification, 'tag' | 'data'>): number | null {
  const tag = item.tag ?? '';
  if (!tag.startsWith('new_match_')) return null;
  const id = Number(item.data?.matchId) || Number(/new_match_(\d+)/.exec(tag)?.[1]);
  return Number.isFinite(id) && id > 0 ? id : null;
}

function accountFromKey(key: string, prefix: string): number {
  const suffix = key.slice(prefix.length);
  const id = Number(suffix);
  return Number.isFinite(id) && id > 0 ? id : 0; // guest/legacy -> comodín 0
}

/**
 * Siembra marcas desde bandejas (todas las cuentas), estado del poller y
 * ledger. Devuelve el mapa cuenta -> matchId máximo y lo persiste.
 */
export function seedWatermarks(storage: StorageLike | null = defaultStorage()): Record<number, number> {
  const marks: Record<number, number> = {};
  if (!storage) return marks;
  const raise = (accountId: number, matchId: unknown) => {
    const id = Number(matchId);
    if (!Number.isFinite(id) || id <= 0) return;
    if (!marks[accountId] || id > marks[accountId]) marks[accountId] = id;
  };
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key) continue;
      if (key.startsWith(WATERMARK_PREFIX)) {
        raise(accountFromKey(key, WATERMARK_PREFIX), storage.getItem(key));
      } else if (key.startsWith(NOTIF_STORE_PREFIX)) {
        const inboxAccount = accountFromKey(key, NOTIF_STORE_PREFIX);
        try {
          const list = JSON.parse(storage.getItem(key) || '[]') as DotaNotification[];
          if (Array.isArray(list)) {
            for (const item of list) {
              const matchId = newMatchIdOf(item);
              if (matchId) raise(Number(item.accountId) || inboxAccount, matchId);
            }
          }
        } catch {}
      } else if (key.startsWith(POLL_PREFIX)) {
        const accountId = accountFromKey(key, POLL_PREFIX);
        try {
          const state = JSON.parse(storage.getItem(key) || '{}');
          raise(accountId, state?.lastMatchId);
          for (const id of state?.notifiedMatchIds ?? []) raise(accountId, id);
        } catch {}
      } else if (key === DEDUPE_LEDGER_KEY) {
        try {
          const ledger = JSON.parse(storage.getItem(key) || '{}') as Record<string, number>;
          for (const ledgerKey of Object.keys(ledger)) {
            const m = /^new_match_(\d+):(\d+)$/.exec(ledgerKey);
            if (m) raise(Number(m[2]), Number(m[1]));
          }
        } catch {}
      }
    }
    for (const [accountId, matchId] of Object.entries(marks)) {
      try {
        storage.setItem(`${WATERMARK_PREFIX}${accountId}`, String(matchId));
      } catch {}
    }
  } catch {}
  return marks;
}

export function watermarkFor(
  accountId: number | null | undefined,
  storage: StorageLike | null = defaultStorage(),
): number {
  const marks = seedWatermarks(storage);
  const acct = Number(accountId) || 0;
  return Math.max(marks[acct] ?? 0, marks[0] ?? 0);
}

/** Avanza la marca de la cuenta (nunca retrocede) y la persiste. */
export function advanceWatermark(
  accountId: number | null | undefined,
  matchId: number,
  storage: StorageLike | null = defaultStorage(),
): number {
  const acct = Number(accountId) || 0;
  const current = watermarkFor(acct, storage);
  const next = Math.max(current, Number(matchId) || 0);
  if (storage && next > 0) {
    try {
      storage.setItem(`${WATERMARK_PREFIX}${acct}`, String(next));
    } catch {}
  }
  return next;
}

/**
 * ¿Puede esta partida emitirse como nueva para la cuenta?
 * Por debajo de la marca, nunca. En la igualdad decide el ledger (primera
 * emisión legítima sembrada desde el poller). Por encima, sí, y al
 * reclamarla la marca avanza hasta ella.
 */
export function isBelowWatermark(watermark: number, matchId: number): boolean {
  return Number.isFinite(matchId) && matchId > 0 && matchId < watermark;
}

export interface InboxSnapshot {
  accountId: number;
  list: DotaNotification[];
}

/**
 * Limpieza única entre bandejas: la misma partida (mismo tipo de aviso)
 * guardada bajo dos cuentas colapsa a la fila más antigua, con su fecha
 * real; si ya no es fresca queda leída. Nunca "ahora".
 */
export function collapseDuplicatesAcrossInboxes(
  inboxes: InboxSnapshot[],
  now = Date.now(),
): { inboxes: InboxSnapshot[]; changed: boolean } {
  const seen = new Map<string, { accountId: number; item: DotaNotification }>();
  // Primero la fila más antigua de cada partida entre todas las bandejas.
  const all = inboxes
    .flatMap((box) => box.list.map((item) => ({ accountId: box.accountId, item })))
    .sort((a, b) => a.item.timestamp - b.item.timestamp);
  for (const entry of all) {
    const matchId = newMatchIdOf(entry.item) ?? parsedMatchIdOf(entry.item);
    if (!matchId) continue;
    const kind = (entry.item.tag ?? '').startsWith('parsed_') ? 'parsed' : 'new_match';
    const key = `${kind}_${matchId}`;
    if (!seen.has(key)) seen.set(key, entry);
  }
  let changed = false;
  const cleaned = inboxes.map((box) => {
    const list = box.list
      .filter((item) => {
        const matchId = newMatchIdOf(item) ?? parsedMatchIdOf(item);
        if (!matchId) return true;
        const kind = (item.tag ?? '').startsWith('parsed_') ? 'parsed' : 'new_match';
        const keeper = seen.get(`${kind}_${matchId}`);
        const keep = keeper?.item.id === item.id && keeper?.accountId === box.accountId;
        if (!keep) changed = true;
        return keep;
      })
      .map((item) => {
        if (!item.read && now - item.timestamp >= FRESH_WINDOW_MS) {
          changed = true;
          return { ...item, read: true };
        }
        return item;
      })
      .sort((a, b) => b.timestamp - a.timestamp);
    return { accountId: box.accountId, list };
  });
  return { inboxes: cleaned, changed };
}

function parsedMatchIdOf(item: Pick<DotaNotification, 'tag' | 'data'>): number | null {
  const tag = item.tag ?? '';
  if (!tag.startsWith('parsed_')) return null;
  const id = Number(item.data?.matchId) || Number(/parsed_(\d+)/.exec(tag)?.[1]);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/** Aplica la limpieza entre bandejas sobre el almacenamiento real. */
export function cleanupAllInboxes(
  storage: StorageLike | null = defaultStorage(),
  now = Date.now(),
): boolean {
  if (!storage) return false;
  try {
    const inboxes: InboxSnapshot[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !key.startsWith(NOTIF_STORE_PREFIX)) continue;
      try {
        const list = JSON.parse(storage.getItem(key) || '[]');
        if (Array.isArray(list)) inboxes.push({ accountId: accountFromKey(key, NOTIF_STORE_PREFIX), list });
      } catch {}
    }
    const { inboxes: cleaned, changed } = collapseDuplicatesAcrossInboxes(inboxes, now);
    if (changed) {
      for (const box of cleaned) {
        try {
          storage.setItem(
            `${NOTIF_STORE_PREFIX}${box.accountId || 'guest'}`,
            JSON.stringify(box.list.slice(0, 50)),
          );
        } catch {}
      }
    }
    seedWatermarks(storage);
    return changed;
  } catch {
    return false;
  }
}
