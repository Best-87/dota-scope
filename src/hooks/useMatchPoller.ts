import { useEffect, useRef, useCallback } from 'react';
import { getPlayer, getRecentMatches } from '../api/opendota';
import type { RecentMatch } from '../api/types';
import { advanceWatermark, watermarkFor } from '../utils/notificationWatermark';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MatchPollerOptions {
  accountId: number | null;
  enabled: boolean;
  intervalMs?: number; // default 1 min
  onNewMatch: (match: RecentMatch) => void;
  onMatchParsed: (match: RecentMatch) => void;
  onRankChange?: (previous: number, current: number) => void;
}

export interface PollerCallbacks {
  onNewMatch: (match: RecentMatch) => void;
  onMatchParsed: (match: RecentMatch) => void;
  onRankChange?: (previous: number, current: number) => void;
}

const POLL_PREFIX = 'dotascope_poller_state_u_';

// A1: una sola instancia de poller por cuenta en toda la app.
const activePollers = new Map<number, symbol>();

export interface PollerState {
  lastMatchId: number | null;
  lastChecked: number;
  knownParsed: number[]; // match IDs already seen as parsed
  notifiedMatchIds?: number[]; // partidas ya avisadas como nuevas (persistente)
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
    if (s.notifiedMatchIds) s.notifiedMatchIds = s.notifiedMatchIds.slice(-100);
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

// ─── Motor del poller con generación por cuenta ─────────────────────────────
//
// Carrera corregida: si el usuario cambia de cuenta con una petición en
// vuelo, la ejecución antigua conserva la identidad (accountId + generación)
// con la que empezó. Antes de tocar estado, guardar o ejecutar callbacks se
// comprueba que esa generación sigue siendo la activa; si no, el resultado se
// descarta en silencio. Cambiar de cuenta incrementa la generación e invalida
// todo lo anterior, incluido un A→B→A (la segunda A es otra generación).
// El anti-solape es por generación: una petición pendiente de A no bloquea
// el sondeo de B, y el finally de A no libera el candado de B.
// No se cancela ninguna solicitud compartida: el dedupe de opendota.ts sigue
// intacto para otros consumidores; la protección vive solo aquí.

export interface PollerDeps {
  fetchRecent: (accountId: number) => Promise<RecentMatch[]>;
  fetchRankTier: (accountId: number) => Promise<number | null>;
  loadState: (accountId: number | null) => PollerState;
  saveState: (accountId: number | null, s: PollerState) => void;
  syncSw: (accountId: number | null, s: PollerState) => void;
  /** Marca de agua por cuenta: ninguna partida <= marca se propone como nueva. */
  getWatermark?: (accountId: number) => number;
  advanceWatermark?: (accountId: number, matchId: number) => void;
  now: () => number;
  isVisible: () => boolean;
  isOnline: () => boolean;
  setIntervalFn: (fn: () => void, ms: number) => unknown;
  clearIntervalFn: (id: unknown) => void;
  setTimeoutFn: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn: (id: unknown) => void;
  random: () => number;
}

interface Execution {
  accountId: number;
  generation: number;
  state: PollerState;
  callbacks: PollerCallbacks;
}

export class MatchPollerEngine {
  private deps: PollerDeps;
  private accountId: number | null = null;
  private generation = 0;
  private state: PollerState = { lastMatchId: null, lastChecked: 0, knownParsed: [] };
  private callbacks: PollerCallbacks = {
    onNewMatch: () => {},
    onMatchParsed: () => {},
  };
  private inFlight: { generation: number } | null = null;
  private failures = 0;
  private nextAllowedAt = 0;
  private timer: unknown = null;
  private catchupTimer: unknown = null;
  private startedGeneration = -1;

  constructor(deps: PollerDeps) {
    this.deps = deps;
  }

  get currentAccountId(): number | null {
    return this.accountId;
  }

  get currentGeneration(): number {
    return this.generation;
  }

  get currentState(): PollerState {
    return this.state;
  }

  /** Cambiar de cuenta invalida cualquier ejecución anterior en vuelo. */
  setAccount(accountId: number | null): void {
    if (accountId === this.accountId) return;
    this.accountId = accountId;
    this.generation += 1;
    this.state = this.deps.loadState(accountId);
    this.failures = 0;
    this.nextAllowedAt = 0;
    // El candado anti-solape pertenecía a la generación anterior: la cuenta
    // nueva puede sondear aunque la petición antigua siga pendiente. El
    // finally de la antigua solo libera si el candado sigue siendo suyo.
    this.inFlight = null;
  }

  setCallbacks(callbacks: PollerCallbacks): void {
    this.callbacks = callbacks;
  }

  private capture(): Execution | null {
    if (!this.accountId) return null;
    return {
      accountId: this.accountId,
      generation: this.generation,
      state: this.state,
      callbacks: this.callbacks,
    };
  }

  private isCurrent(exec: Execution): boolean {
    return exec.generation === this.generation && exec.accountId === this.accountId;
  }

  async poll(force = false): Promise<void> {
    const exec = this.capture();
    if (!exec) return;
    if (this.inFlight && this.inFlight.generation === exec.generation) return; // sin solapes
    if (!this.deps.isVisible()) return;
    if (!this.deps.isOnline()) return;
    if (!force && this.deps.now() < this.nextAllowedAt) return; // backoff
    const lock = { generation: exec.generation };
    this.inFlight = lock;
    try {
      const matches = await this.deps.fetchRecent(exec.accountId);
      if (!this.isCurrent(exec)) return; // cuenta cambió: descartar sin tocar nada
      this.failures = 0;
      this.nextAllowedAt = 0;
      if (!Array.isArray(matches) || matches.length === 0) return;

      const state = exec.state;
      const newest = matches[0];
      const now = this.deps.now();

      const fresh = (m: RecentMatch) => {
        const ended = ((m.start_time || 0) + (m.duration || 0)) * 1000;
        return ended > 0 && now - ended < 24 * 60 * 60 * 1000;
      };
      if (!state.baselineAt) {
        // Sin línea base sembrada: sembrar en silencio, nunca avisar históricas.
        state.baselineAt = now;
        state.lastMatchId = newest.match_id;
        state.notifiedMatchIds = matches.slice(0, 10).map((m) => m.match_id);
        matches.slice(0, 10).forEach((m) => {
          if ((m.version ?? 0) > 0 && !state.knownParsed.includes(m.match_id)) state.knownParsed.push(m.match_id);
        });
        state.lastChecked = now;
        this.deps.saveState(exec.accountId, state);
        this.deps.advanceWatermark?.(exec.accountId, newest.match_id);
        this.deps.syncSw(exec.accountId, state);
        return;
      }
      // Emisiones de este ciclo: se marca y se PERSISTE el estado antes de
      // cualquier callback. Antes el guardado iba tras el await de rango;
      // cerrar la app o cambiar de cuenta en ese hueco perdía la marca y la
      // partida volvía como nueva al reabrir (Silencer 29/12, otra vez el
      // 30/12 tras OTA/APK nuevo).
      const emitNew: RecentMatch[] = [];
      const emitParsed: RecentMatch[] = [];
      // Marca de agua: sembrada desde bandejas/poller/ledger. Una partida
      // en o por debajo de la marca nunca se propone como nueva, aunque el
      // estado del poller vaya por detrás (perfil de amigo sin abrir) y el
      // aviso original hubiera llegado por FCM sin fila local. Si aparecen
      // varias de golpe solo alerta la más reciente (si es fresca); las
      // intermedias se absorben en silencio en la marca.
      const watermark = Math.max(
        state.lastMatchId ?? 0,
        this.deps.getWatermark?.(exec.accountId) ?? 0,
      );
      if (newest.match_id > watermark) {
        state.notifiedMatchIds = state.notifiedMatchIds || [];
        const candidates = matches
          .filter((m) => m.match_id > watermark)
          .sort((a, b) => b.match_id - a.match_id);
        candidates.forEach((m, index) => {
          if (!state.notifiedMatchIds!.includes(m.match_id)) {
            state.notifiedMatchIds!.push(m.match_id);
          }
          if (index === 0 && fresh(m)) emitNew.push(m);
        });
      }
      matches.slice(0, 10).forEach((m) => {
        const isParsed = typeof m.version === 'number' && m.version > 0;
        if (isParsed && !state.knownParsed.includes(m.match_id)) {
          state.knownParsed.push(m.match_id);
          if (fresh(m)) emitParsed.push(m);
        }
      });
      state.lastMatchId = Math.max(state.lastMatchId ?? 0, newest.match_id);
      state.lastChecked = now;
      this.deps.saveState(exec.accountId, state);
      // La marca avanza y se persiste ANTES de cualquier callback.
      this.deps.advanceWatermark?.(exec.accountId, newest.match_id);
      this.deps.syncSw(exec.accountId, state);
      if (this.isCurrent(exec)) {
        emitNew.forEach((m) => exec.callbacks.onNewMatch(m));
        emitParsed.forEach((m) => exec.callbacks.onMatchParsed(m));
      }

      // Cambio de rango: solo tras partida nueva o cada 30 min.
      const hadNew = emitNew.length > 0;
      if (hadNew || now - (state.lastRankCheckAt || 0) > 30 * 60 * 1000) try {
        state.lastRankCheckAt = now;
        const rank = await this.deps.fetchRankTier(exec.accountId);
        if (!this.isCurrent(exec)) return; // cambió durante el rango: no guardar ni avisar
        if (rank !== null) {
          if (state.lastRankTier != null && rank !== state.lastRankTier) {
            exec.callbacks.onRankChange?.(state.lastRankTier, rank);
          }
          state.lastRankTier = rank;
        }
      } catch {
        // Sin dato de rango en este ciclo
      }

      if (!this.isCurrent(exec)) return;
      // Monótono: una respuesta vieja/cacheada no retrocede el marcador y
      // re-detecta como nueva una partida de ayer.
      state.lastMatchId = Math.max(state.lastMatchId ?? 0, newest.match_id);
      state.lastChecked = this.deps.now();
      this.deps.saveState(exec.accountId, state);
      this.deps.syncSw(exec.accountId, state);
    } catch {
      // El backoff solo aplica si la ejecución sigue siendo la cuenta activa:
      // un fallo de A no debe frenar el poller de B.
      if (!this.isCurrent(exec)) return;
      this.failures += 1;
      const backoff = Math.min(10 * 60_000, 150_000 * Math.pow(2, this.failures - 1));
      this.nextAllowedAt = this.deps.now() + backoff + Math.round(this.deps.random() * 5_000);
    } finally {
      if (this.inFlight === lock) this.inFlight = null;
    }
  }

  /** Bootstrap + intervalo para la cuenta activa. Idempotente por generación. */
  async start(intervalMs: number): Promise<void> {
    const exec = this.capture();
    if (!exec || this.startedGeneration === exec.generation) return;
    this.startedGeneration = exec.generation;
    const state = exec.state;

    if (state.lastMatchId === null) {
      // Primera vez para esta cuenta: sembrar sin alertas retroactivas.
      try {
        const matches = await this.deps.fetchRecent(exec.accountId);
        if (!this.isCurrent(exec) || !Array.isArray(matches)) return;
        state.lastMatchId = matches[0]?.match_id ?? null;
        state.notifiedMatchIds = matches.slice(0, 10).map((m) => m.match_id);
        matches.slice(0, 10).forEach((m) => {
          const isParsed = typeof m.version === 'number' && m.version > 0;
          if (isParsed && !state.knownParsed.includes(m.match_id)) {
            state.knownParsed.push(m.match_id);
          }
        });
        state.baselineAt = this.deps.now();
        state.lastChecked = this.deps.now();
        this.deps.saveState(exec.accountId, state);
        if (state.lastMatchId) this.deps.advanceWatermark?.(exec.accountId, state.lastMatchId);
        this.deps.syncSw(exec.accountId, state);
      } catch {
        // Ignore bootstrap network failure
      }
    } else {
      // Recurrente: sincronizar SW. Catch-up solo si venció el intervalo
      // completo (150 s): abrir la app no dispara petición innecesaria.
      this.deps.syncSw(exec.accountId, state);
      if (this.deps.now() - (state.lastChecked || 0) >= intervalMs) {
        this.catchupTimer = this.deps.setTimeoutFn(() => {
          if (this.isCurrent(exec)) void this.poll();
        }, 2000);
      }
    }

    if (this.isCurrent(exec)) {
      this.timer = this.deps.setIntervalFn(() => {
        void this.poll();
      }, intervalMs);
    }
  }

  handleVisibility(intervalMs: number): void {
    // Volver a la pestaña no adelanta el ciclo: solo si venció entero.
    if (!this.deps.isVisible()) return;
    const elapsed = this.deps.now() - this.state.lastChecked;
    if (elapsed >= intervalMs) {
      void this.poll();
    }
  }

  stop(): void {
    // Invalidar ejecuciones en vuelo también al detener (desmontaje/cambio).
    this.generation += 1;
    this.inFlight = null;
    this.startedGeneration = -1;
    if (this.timer !== null) {
      this.deps.clearIntervalFn(this.timer);
      this.timer = null;
    }
    if (this.catchupTimer !== null) {
      this.deps.clearTimeoutFn(this.catchupTimer);
      this.catchupTimer = null;
    }
  }
}

function defaultDeps(): PollerDeps {
  return {
    fetchRecent: (accountId) => getRecentMatches(accountId, { awaitFresh: true, source: 'poller' }),
    fetchRankTier: async (accountId) => {
      // Tras partida nueva o cada 30 min el rango se pide fresco de verdad.
      const player = await getPlayer(accountId, true);
      return typeof player.rank_tier === 'number' && player.rank_tier > 0 ? player.rank_tier : null;
    },
    loadState,
    saveState,
    syncSw: syncPollerStateToSw,
    getWatermark: (accountId) => watermarkFor(accountId),
    advanceWatermark: (accountId, matchId) => { advanceWatermark(accountId, matchId); },
    now: () => Date.now(),
    isVisible: () =>
      typeof document === 'undefined' || document.visibilityState === 'visible',
    isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    setIntervalFn: (fn, ms) => setInterval(fn, ms),
    clearIntervalFn: (id) => clearInterval(id as ReturnType<typeof setInterval>),
    setTimeoutFn: (fn, ms) => setTimeout(fn, ms),
    clearTimeoutFn: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    random: () => Math.random(),
  };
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
  const engineRef = useRef<MatchPollerEngine | null>(null);
  if (!engineRef.current) engineRef.current = new MatchPollerEngine(defaultDeps());
  const engine = engineRef.current;

  // La identidad de cuenta manda: cambiarla invalida ejecuciones anteriores.
  useEffect(() => {
    engine.setAccount(accountId);
  }, [engine, accountId]);

  useEffect(() => {
    engine.setCallbacks({ onNewMatch, onMatchParsed, onRankChange });
  }, [engine, onNewMatch, onMatchParsed, onRankChange]);

  const poll = useCallback(
    (force = false) => engine.poll(force),
    [engine],
  );

  useEffect(() => {
    if (!enabled || !accountId) {
      engine.stop();
      return;
    }

    const token = Symbol('poller');
    if (activePollers.has(accountId)) return; // ya hay poller para esta cuenta
    activePollers.set(accountId, token);

    engine.setAccount(accountId);
    void engine.start(intervalMs);

    const handleVisibilityChange = () => engine.handleVisibility(intervalMs);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      engine.stop();
      if (activePollers.get(accountId) === token) activePollers.delete(accountId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [engine, enabled, accountId, intervalMs]);

  return { poll };
}

export default useMatchPoller;
