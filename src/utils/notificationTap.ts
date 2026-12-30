import { routeFromNotificationData } from './notifications';

/**
 * Tap de notificación (FCM/local) en frío y en caliente.
 *
 * Antes: el listener se registraba tarde (useEffect de NotificationContext)
 * y openRoute guardaba `dotascope_pending_route` en sessionStorage sin que
 * nadie lo consumiera: en frío el tap se perdía y la partida no abría.
 *
 * Ahora: un listener temprano (main.tsx, antes de renderizar) guarda la
 * ruta pendiente con su accountId, y el router la consume al montar y en
 * cada tap en caliente. La entrega doble (listener temprano + el de
 * NotificationContext) se deduplica por tag/ruta en una ventana corta.
 */
export const PENDING_ROUTE_KEY = 'dotascope_pending_route_v2';
export const LEGACY_PENDING_ROUTE_KEY = 'dotascope_pending_route';
export const PENDING_ROUTE_EVENT = 'dotascope-pending-route';
export const HANDLED_ROUTE_KEY = 'dotascope_handled_route_v1';
const DEDUPE_WINDOW_MS = 15_000;
const MAX_AGE_MS = 10 * 60 * 1000;

export interface PendingNotificationRoute {
  route: string;
  accountId: number | null;
  tag: string | null;
  at: number;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function pendingFromNotificationData(
  data: Record<string, unknown> | undefined | null,
  now = Date.now(),
): PendingNotificationRoute | null {
  const route = routeFromNotificationData(data);
  if (!route) return null;
  const accountId = Number(data?.accountId);
  return {
    route,
    accountId: Number.isFinite(accountId) && accountId > 0 ? accountId : null,
    tag: typeof data?.tag === 'string' ? data.tag : null,
    at: now,
  };
}

function readPending(storage: StorageLike): PendingNotificationRoute | null {
  try {
    const raw = storage.getItem(PENDING_ROUTE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingNotificationRoute;
    if (!parsed || typeof parsed.route !== 'string' || !parsed.route.startsWith('/')) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Guarda el tap; devuelve false si es la entrega duplicada del mismo aviso. */
export function storePendingNotificationRoute(
  data: Record<string, unknown> | undefined | null,
  now = Date.now(),
  storage: StorageLike | null = defaultStorage(),
): boolean {
  const pending = pendingFromNotificationData(data, now);
  if (!pending || !storage) return false;
  // Doble entrega (listener JS + captura nativa del intent): si ese tap ya
  // se consumió hace segundos, no se vuelve a guardar ni a navegar.
  try {
    const handled = JSON.parse(storage.getItem(HANDLED_ROUTE_KEY) || 'null') as PendingNotificationRoute | null;
    if (
      handled &&
      now - handled.at < DEDUPE_WINDOW_MS &&
      handled.route === pending.route &&
      (handled.tag === pending.tag || !handled.tag || !pending.tag)
    ) {
      return false;
    }
  } catch {}
  const existing = readPending(storage);
  if (
    existing &&
    now - existing.at < DEDUPE_WINDOW_MS &&
    existing.route === pending.route &&
    (existing.tag === pending.tag || !existing.tag || !pending.tag)
  ) {
    return false;
  }
  try {
    storage.setItem(PENDING_ROUTE_KEY, JSON.stringify(pending));
  } catch {
    return false;
  }
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(PENDING_ROUTE_EVENT));
  } catch {
    // sin ventana (tests): el consumo al montar basta
  }
  return true;
}

/** Guarda una ruta ya resuelta (campana/toast) con su cuenta en foco. */
export function storePendingRouteDirect(
  route: string,
  accountId?: number | null,
  tag?: string | null,
  now = Date.now(),
  storage: StorageLike | null = defaultStorage(),
): boolean {
  return storePendingNotificationRoute(
    { route, accountId: accountId ?? undefined, tag: tag ?? undefined },
    now,
    storage,
  );
}

/** Consume (y limpia) la ruta pendiente; también la clave legacy. */
export function consumePendingNotificationRoute(
  now = Date.now(),
  storage: StorageLike | null = defaultStorage(),
  legacyStorage: StorageLike | null = (() => {
    try {
      return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch {
      return null;
    }
  })(),
): PendingNotificationRoute | null {
  let pending: PendingNotificationRoute | null = null;
  if (storage) {
    pending = readPending(storage);
    try {
      storage.removeItem(PENDING_ROUTE_KEY);
    } catch {}
  }
  if (!pending && legacyStorage) {
    try {
      const legacy = legacyStorage.getItem(LEGACY_PENDING_ROUTE_KEY);
      legacyStorage.removeItem(LEGACY_PENDING_ROUTE_KEY);
      if (legacy && legacy.startsWith('/')) {
        pending = { route: legacy, accountId: null, tag: null, at: now };
      }
    } catch {}
  } else if (legacyStorage) {
    try {
      legacyStorage.removeItem(LEGACY_PENDING_ROUTE_KEY);
    } catch {}
  }
  if (!pending) return null;
  if (now - pending.at > MAX_AGE_MS) return null; // tap viejo ya atendido
  if (storage) {
    try {
      storage.setItem(HANDLED_ROUTE_KEY, JSON.stringify({ ...pending, at: now }));
    } catch {}
  }
  return pending;
}
