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
  accountIdFromPlayerProfileKey,
  getPlayer,
  getServedMeta,
  onCacheRevalidated,
  playerProfileCacheKey,
  refreshPlayerProfile,
} from '../api/opendota';
import { staleHistoryAccountIds } from '../utils/avatarRefresh';
import { planProfileRemoval, type ProfileRemovalPlan } from '../utils/profileRemoval';
import { forgetRegisteredProfile } from '../native/deviceRegistry';
import type { Player } from '../api/types';

// ─── Player History ────────────────────────────────────────────────────────────
export interface PlayerHistoryEntry {
  accountId: number;
  personaname: string;
  avatarfull: string;
  lastSeen: number; // Unix timestamp ms
  /** Cuándo se refrescó la foto guardada; manda para el TTL del avatar. */
  avatarUpdatedAt?: number;
}

const STORAGE_KEY = 'dotascope_account_id';
const OWN_STORAGE_KEY = 'dotascope_own_account_id';
const HISTORY_KEY = 'dota_player_history';
const MAX_HISTORY = 5;

function loadHistory(): PlayerHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as PlayerHistoryEntry[];
  } catch {
    return [];
  }
}

function saveHistory(history: PlayerHistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // Ignore storage errors
  }
}

function addToHistory(
  history: PlayerHistoryEntry[],
  entry: PlayerHistoryEntry
): PlayerHistoryEntry[] {
  // Remove existing entry for same account, push newest to front
  const filtered = history.filter((h) => h.accountId !== entry.accountId);
  const updated = [entry, ...filtered].slice(0, MAX_HISTORY);
  return updated;
}

/** Actualiza foto/nombre de una entrada sin reordenar ni fingir una visita. */
function updateHistoryAvatar(
  history: PlayerHistoryEntry[],
  accountId: number,
  personaname: string,
  avatarfull: string,
  avatarUpdatedAt: number
): PlayerHistoryEntry[] {
  let changed = false;
  const updated = history.map((h) => {
    if (h.accountId !== accountId) return h;
    if (h.personaname === personaname && h.avatarfull === avatarfull
      && h.avatarUpdatedAt === avatarUpdatedAt) return h;
    changed = true;
    return { ...h, personaname, avatarfull, avatarUpdatedAt };
  });
  return changed ? updated : history;
}

function profileFields(data: Player, accountId: number): { personaname: string; avatarfull: string } {
  return {
    personaname:
      (data as any)?.profile?.personaname || (data as any)?.personaname || `ID ${accountId}`,
    avatarfull:
      (data as any)?.profile?.avatarfull || (data as any)?.avatarfull || '',
  };
}

// ─── Context Shape ─────────────────────────────────────────────────────────────
export interface PlayerContextValue {
  accountId: number | null;
  account_id: number | null;
  player: Player | null;
  loading: boolean;
  error: Error | null;
  setAccountId: (id: number) => void;
  ownAccountId: number | null;
  setOwnAccountId: (id: number) => void;
  refetchPlayer: () => Promise<void>;
  refreshPlayer: () => Promise<void>;
  // History
  playerHistory: PlayerHistoryEntry[];
  clearHistory: () => void;
  /** Elimina un perfil guardado (solo local/registro del dispositivo). */
  removeProfile: (id: number) => ProfileRemovalPlan<PlayerHistoryEntry>;
}

export const PlayerContext = createContext<PlayerContextValue | undefined>(undefined);

export interface PlayerProviderProps {
  children: ReactNode;
  initialAccountId?: number;
}

export const PlayerProvider: React.FC<PlayerProviderProps> = ({
  children,
  initialAccountId,
}) => {
  const [accountId, setAccountIdState] = useState<number | null>(() => {
    if (initialAccountId !== undefined && initialAccountId !== null) {
      return initialAccountId;
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && !isNaN(Number(saved))) {
        return Number(saved);
      }
    } catch {
      // Ignore storage errors
    }
    return null;
  });

  const [ownAccountId, setOwnAccountIdState] = useState<number | null>(() => {
    try {
      const own = localStorage.getItem(OWN_STORAGE_KEY);
      if (own && !isNaN(Number(own))) return Number(own);
      // Migración: la cuenta guardada antes de separar propio/visto era la del
      // usuario; desde ahora ver otro perfil ya no la pisa.
      const legacy = localStorage.getItem(STORAGE_KEY);
      if (legacy && !isNaN(Number(legacy))) {
        localStorage.setItem(OWN_STORAGE_KEY, legacy);
        return Number(legacy);
      }
    } catch {}
    return null;
  });
  const [player, setPlayer] = useState<Player | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<Error | null>(null);
  const [playerHistory, setPlayerHistory] = useState<PlayerHistoryEntry[]>(() => loadHistory());

  // Cuenta vigente para trabajo asíncrono: una respuesta de la cuenta
  // anterior jamás pisa la pantalla de la cuenta nueva.
  const accountIdRef = useRef<number | null>(accountId);
  accountIdRef.current = accountId;

  const setAccountId = useCallback((id: number) => {
    setAccountIdState(id);
    try {
      localStorage.setItem(STORAGE_KEY, String(id));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setOwnAccountId = useCallback((id: number) => {
    setOwnAccountIdState(id);
    setAccountId(id);
    try { localStorage.setItem(OWN_STORAGE_KEY, String(id)); } catch {}
  }, [setAccountId]);

  const clearHistory = useCallback(() => {
    setPlayerHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  /**
   * Elimina un perfil de la lista guardada y desregistra sus avisos en
   * este dispositivo. No borra nada en Steam/OpenDota. Si era el perfil
   * activo, pasa al propio o al más reciente que quede; si no queda
   * ninguno, la app vuelve a Buscar (accountId null). Si era el propio,
   * deja de serlo para no resucitar como cuenta principal.
   */
  const removeProfile = useCallback((id: number): ProfileRemovalPlan<PlayerHistoryEntry> => {
    const plan = planProfileRemoval(playerHistory, id, accountIdRef.current, ownAccountId);
    setPlayerHistory(plan.history);
    saveHistory(plan.history);
    void forgetRegisteredProfile(id);
    if (plan.wasOwn) {
      setOwnAccountIdState(null);
      try { localStorage.removeItem(OWN_STORAGE_KEY); } catch {}
    }
    if (plan.wasActive) {
      if (plan.nextAccountId) {
        setAccountId(plan.nextAccountId);
      } else {
        setAccountIdState(null);
        setPlayer(null);
        try { localStorage.removeItem(STORAGE_KEY); } catch {}
      }
    }
    return plan;
  }, [playerHistory, ownAccountId, setAccountId]);

  /**
   * Aplica un perfil recién leído: pantalla (si es la cuenta vigente) e
   * historial. Si el dato servido era obsoleto (SWR), la foto guardada no
   * se rejuvenece: conserva su fecha real hasta que llegue la revalidación.
   */
  const applyPlayer = useCallback((
    data: Player,
    forAccountId: number,
    touchHistory: boolean,
    avatarFresh = true
  ) => {
    const { personaname, avatarfull } = profileFields(data, forAccountId);
    const now = Date.now();
    if (accountIdRef.current === forAccountId) {
      setPlayer(data);
    }
    setPlayerHistory((prev) => {
      const previous = prev.find((h) => h.accountId === forAccountId);
      const avatarUpdatedAt = avatarFresh
        ? now
        : (previous?.avatarUpdatedAt ?? previous?.lastSeen ?? now);
      const updated = touchHistory
        ? addToHistory(prev, {
            accountId: forAccountId,
            personaname,
            avatarfull,
            lastSeen: now,
            avatarUpdatedAt,
          })
        : updateHistoryAvatar(prev, forAccountId, personaname, avatarfull, avatarUpdatedAt);
      if (updated !== prev) saveHistory(updated);
      return updated;
    });
  }, []);

  /**
   * Refresco manual: POST a OpenDota (con límite por cuenta) para que
   * actualice la foto desde Steam y re-lectura del perfil. Sin esto, el
   * refresco solo saltaba la caché local y OpenDota devolvía la foto vieja.
   */
  const refetchPlayer = useCallback(async () => {
    const forAccountId = accountIdRef.current;
    if (!forAccountId) {
      setPlayer(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { player: data } = await refreshPlayerProfile(forAccountId);
      if (accountIdRef.current === forAccountId) {
        applyPlayer(data, forAccountId, true);
      }
    } catch (err: unknown) {
      if (accountIdRef.current === forAccountId) {
        const formattedError =
          err instanceof Error ? err : new Error(String(err) || 'Failed to fetch player profile');
        setError(formattedError);
        // No vaciar la pantalla: si ya había perfil, se queda el último bueno.
        setPlayer((prev) => prev);
      }
    } finally {
      if (accountIdRef.current === forAccountId) {
        setLoading(false);
      }
    }
  }, [applyPlayer]);

  useEffect(() => {
    let active = true;

    if (!accountId) {
      setPlayer(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    getPlayer(accountId)
      .then((data) => {
        if (active) {
          const servedStale = getServedMeta(playerProfileCacheKey(accountId))?.stale === true;
          applyPlayer(data, accountId, true, !servedStale);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          const formattedError =
            err instanceof Error ? err : new Error(String(err) || 'Failed to fetch player profile');
          setError(formattedError);
          setPlayer(null);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [accountId, applyPlayer]);

  // Revalidación SWR: cuando el dato nuevo llega de fondo, la pantalla se
  // actualiza sola (foto incluida) sin esperar a la próxima navegación.
  // La re-lectura sale de la caché ya fresca: 0 llamadas extra.
  useEffect(() => {
    return onCacheRevalidated((key) => {
      const revalidatedAccountId = accountIdFromPlayerProfileKey(key);
      if (!revalidatedAccountId) return;
      void getPlayer(revalidatedAccountId)
        .then((data) => {
          // Solo foto/nombre del historial si no es la cuenta en pantalla;
          // applyPlayer ya protege la pantalla por cuenta vigente.
          applyPlayer(data, revalidatedAccountId, accountIdRef.current === revalidatedAccountId);
        })
        .catch(() => { /* la revalidación ya trajo el dato; sin ruido */ });
    });
  }, [applyPlayer]);

  // TTL del historial: la foto guardada caduca; solo las entradas vencidas
  // (y nunca la cuenta en pantalla, que ya carga por su ruta) se refrescan,
  // una vez por sesión y cuenta. Historial vigente = 0 llamadas extra.
  const historyRefreshAttemptedRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    const staleIds = staleHistoryAccountIds(playerHistory, Date.now(), accountId)
      .filter((id) => !historyRefreshAttemptedRef.current.has(id));
    if (!staleIds.length) return;
    for (const id of staleIds) {
      historyRefreshAttemptedRef.current.add(id);
      void getPlayer(id)
        .then((data) => {
          // Si se sirvió obsoleto (SWR), no rejuvenecer la foto: el aviso
          // de revalidación la actualizará cuando llegue el dato nuevo.
          const meta = getServedMeta(playerProfileCacheKey(id));
          if (meta?.stale) return;
          const { personaname, avatarfull } = profileFields(data, id);
          setPlayerHistory((prev) => {
            const updated = updateHistoryAvatar(prev, id, personaname, avatarfull, Date.now());
            if (updated !== prev) saveHistory(updated);
            return updated;
          });
        })
        .catch(() => { /* foto vieja hasta la próxima sesión */ });
    }
  }, [playerHistory, accountId]);

  const value = useMemo<PlayerContextValue>(
    () => ({
      accountId,
      account_id: accountId,
      player,
      loading,
      error,
      setAccountId,
      ownAccountId,
      setOwnAccountId,
      refetchPlayer,
      refreshPlayer: refetchPlayer,
      playerHistory,
      clearHistory,
      removeProfile,
    }),
    [accountId, player, loading, error, setAccountId, ownAccountId, setOwnAccountId, refetchPlayer, playerHistory, clearHistory, removeProfile]
  );

  return (
    <PlayerContext.Provider value={value}>
      {children}
    </PlayerContext.Provider>
  );
};

export const usePlayerContext = (): PlayerContextValue => {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayerContext must be used within a PlayerProvider');
  }
  return context;
};

export default PlayerContext;
