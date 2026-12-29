import { useEffect, useRef, useCallback } from 'react';
import { getPlayer, getRecentMatches } from '../api/opendota';
import type { RecentMatch } from '../api/types';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MatchPollerOptions {
  accountId: number | null;
  enabled: boolean;
  intervalMs?: number; // default 1 min
  onNewMatch: (match: RecentMatch) => void;
  onMatchParsed: (match: RecentMatch) => void;
  onRankChange?: (previous: number, current: number) => void;
}

const POLL_PREFIX = 'dotascope_poller_state_u_';

// A1: una sola instancia de poller por cuenta en toda la app.
const activePollers = new Map<number, symbol>();

interface PollerState {
  lastMatchId: number | null;
  lastChecked: number;
  knownParsed: number[]; // match IDs already seen as parsed
  lastRankTier?: number | null;
  lastRankCheckAt?: number;
  baselineAt?: number;
}

function loadState(accountId: number | null): PollerState {
  try {
    const key = accountId ? `${POLL_PREFIX}${accountId}` : `${POLL_PREFIX}guest`;
    const raw = localStorage.getItem(key);
    if (!raw) return { lastMatchId: null, lastChecked: 0, knownParsed: [] };
    return JSON.parse(raw) as PollerState;
  } catch {
    return { lastMatchId: null, lastChecked: 0, knownParsed: [] };
  }
}

function saveState(accountId: number | null, s: PollerState) {
  try {
    const key = accountId ? `${POLL_PREFIX}${accountId}` : `${POLL_PREFIX}guest`;
    s.knownParsed = s.knownParsed.slice(-50);
    localStorage.setItem(key, JSON.stringify(s));
  } catch {
    // Ignore
  }
}

function syncPollerStateToSw(accountId: number | null, s: PollerState): void {
  if (!accountId || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const msg = {
    type: 'SYNC_POLLER_STATE',
    accountId,
    lastMatchId: s.lastMatchId,
    knownParsed: s.knownParsed.slice(-50),
  };
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage(msg);
  } else {
    navigator.serviceWorker.ready
      .then((reg) => reg.active?.postMessage(msg))
      .catch(() => {});
  }
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useMatchPoller({
  accountId,
  enabled,
  intervalMs = 60 * 1000,
  onNewMatch,
  onMatchParsed,
  onRankChange,
}: MatchPollerOptions) {
  const stateRef = useRef<PollerState>(loadState(accountId));
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const catchupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onNewMatchRef = useRef(onNewMatch);
  const onMatchParsedRef = useRef(onMatchParsed);
  const onRankChangeRef = useRef(onRankChange);
  const initialized = useRef(false);
  const inFlightRef = useRef(false);
  const failuresRef = useRef(0);
  const nextAllowedAtRef = useRef(0);

  // Reload state whenever accountId changes
  useEffect(() => {
    stateRef.current = loadState(accountId);
  }, [accountId]);

  useEffect(() => {
    onNewMatchRef.current = onNewMatch;
  }, [onNewMatch]);

  useEffect(() => {
    onMatchParsedRef.current = onMatchParsed;
  }, [onMatchParsed]);

  useEffect(() => {
    onRankChangeRef.current = onRankChange;
  }, [onRankChange]);

  const poll = useCallback(async (force = false) => {
    if (!accountId || inFlightRef.current) return; // sin solapes
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (!force && Date.now() < nextAllowedAtRef.current) return; // backoff
    inFlightRef.current = true;
    try {
      const matches = await getRecentMatches(accountId, { awaitFresh: true, source: 'poller' });
      failuresRef.current = 0;
      nextAllowedAtRef.current = 0;
      if (!Array.isArray(matches) || matches.length === 0) return;

      const state = stateRef.current;
      const newest = matches[0];

      const fresh = (m: RecentMatch) => {
        const ended = ((m.start_time || 0) + (m.duration || 0)) * 1000;
        return ended > 0 && Date.now() - ended < 24 * 60 * 60 * 1000;
      };
      if (!state.baselineAt) {
        // Sin línea base sembrada (p. ej. falló la primera carga): sembrar
        // en silencio, nunca avisar partidas históricas.
        state.baselineAt = Date.now();
        state.lastMatchId = newest.match_id;
        matches.slice(0, 10).forEach((m) => {
          if ((m.version ?? 0) > 0 && !state.knownParsed.includes(m.match_id)) state.knownParsed.push(m.match_id);
        });
        state.lastChecked = Date.now();
        saveState(accountId, state);
        syncPollerStateToSw(accountId, state);
        return;
      }
      if (state.lastMatchId !== null && newest.match_id > state.lastMatchId) {
        matches.filter((m) => m.match_id > (state.lastMatchId ?? 0) && fresh(m))
          .forEach((m) => onNewMatchRef.current(m));
      }

      // Detect newly parsed matches (version > 0 means parsed by OpenDota)
      matches.slice(0, 10).forEach((m) => {
        const isParsed = typeof m.version === 'number' && m.version > 0;
        if (isParsed && !state.knownParsed.includes(m.match_id)) {
          state.knownParsed.push(m.match_id);
          if (fresh(m)) onMatchParsedRef.current(m);
        }
      });

      // Cambio de rango: solo tras partida nueva o cada 30 min.
      const hadNew = state.lastMatchId !== null && newest.match_id > state.lastMatchId;
      if (hadNew || Date.now() - (state.lastRankCheckAt || 0) > 30 * 60 * 1000) try {
        state.lastRankCheckAt = Date.now();
        // Tras partida nueva o cada 30 min el rango se pide fresco de verdad.
        const player = await getPlayer(accountId, true);
        const rank = typeof player.rank_tier === 'number' && player.rank_tier > 0 ? player.rank_tier : null;
        if (rank !== null) {
          if (state.lastRankTier != null && rank !== state.lastRankTier) {
            onRankChangeRef.current?.(state.lastRankTier, rank);
          }
          state.lastRankTier = rank;
        }
      } catch {
        // Sin dato de rango en este ciclo
      }

      state.lastMatchId = newest.match_id;
      state.lastChecked = Date.now();
      saveState(accountId, state);
      syncPollerStateToSw(accountId, state);
    } catch {
      // Backoff exponencial con jitter ante 429/5xx/red: no insistir cada
      // ciclo si OpenDota está caído o limitando.
      failuresRef.current++;
      const backoff = Math.min(10 * 60_000, 150_000 * Math.pow(2, failuresRef.current - 1));
      nextAllowedAtRef.current = Date.now() + backoff + Math.round(Math.random() * 5_000);
    } finally {
      inFlightRef.current = false;
    }
  }, [accountId]);

  useEffect(() => {
    if (!enabled || !accountId) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (catchupTimerRef.current) {
        clearTimeout(catchupTimerRef.current);
        catchupTimerRef.current = null;
      }
      initialized.current = false;
      return;
    }

    const token = Symbol('poller');
    if (activePollers.has(accountId)) return; // ya hay poller para esta cuenta
    activePollers.set(accountId, token);

    let cancelled = false;
    initialized.current = false;

    const bootstrapAndStart = async () => {
      if (initialized.current || cancelled) return;
      initialized.current = true;
      const state = stateRef.current;

      if (state.lastMatchId === null) {
        // Primera vez para esta cuenta: sembrar estado sin disparar alertas retroactivas
        try {
          const matches = await getRecentMatches(accountId, { awaitFresh: true, source: 'poller' });
          if (cancelled || !Array.isArray(matches)) return;
          state.lastMatchId = matches[0]?.match_id ?? null;
          matches.slice(0, 10).forEach((m) => {
            const isParsed = typeof m.version === 'number' && m.version > 0;
            if (isParsed && !state.knownParsed.includes(m.match_id)) {
              state.knownParsed.push(m.match_id);
            }
          });
          state.baselineAt = Date.now();
          state.lastChecked = Date.now();
          saveState(accountId, state);
          syncPollerStateToSw(accountId, state);
        } catch {
          // Ignore bootstrap network failure
        }
      } else {
        // Usuario recurrente: sincronizar SW de inmediato. Catch-up solo si
        // ya venció el intervalo completo (150 s): abrir la app no debe
        // disparar una petición innecesaria si el último ciclo fue reciente.
        syncPollerStateToSw(accountId, state);
        if (Date.now() - (state.lastChecked || 0) >= intervalMs) {
          catchupTimerRef.current = setTimeout(() => {
            if (!cancelled) void poll();
          }, 2000);
        }
      }

      if (!cancelled) {
        timerRef.current = setInterval(() => {
          void poll();
        }, intervalMs);
      }
    };

    void bootstrapAndStart();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // Volver a la pestaña no adelanta el ciclo: solo si venció entero.
        const elapsed = Date.now() - stateRef.current.lastChecked;
        if (elapsed >= intervalMs) {
          void poll();
        }
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      cancelled = true;
      initialized.current = false;
      if (activePollers.get(accountId) === token) activePollers.delete(accountId);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (catchupTimerRef.current) {
        clearTimeout(catchupTimerRef.current);
        catchupTimerRef.current = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [enabled, accountId, intervalMs, poll]);

  return { poll };
}

export default useMatchPoller;
