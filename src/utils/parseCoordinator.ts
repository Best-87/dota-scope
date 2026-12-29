// A1 — Coordinador único de vigilantes de parseo.
//
// Antes había tres vigilantes independientes por la misma partida (detalle
// cada 6 s + job, lista cada 5 s y App cada 30 s), cada uno golpeando
// OpenDota por su cuenta. Ahora hay UN solo temporizador por matchId,
// compartido por todos los suscriptores, con backoff progresivo, sin
// solapes y sin duplicar la notificación de "parseo listo": el coordinador
// avisa una vez a cada suscriptor y olvida el parseo manual persistido.

import { getMatch, getParseJobStatus } from '../api/opendota';
import type { MatchDetail } from '../api/types';
import { forgetManualParse, loadManualParses } from './manualParse';

export interface ParseWatchOptions {
  accountId?: number | null;
  jobId?: number | string | null;
  /** Primera espera; luego crece con backoff hasta el tope. */
  initialDelayMs?: number;
  maxDelayMs?: number;
  maxAttempts?: number;
  onParsed?: (detail: MatchDetail) => void;
  onStatus?: (status: string) => void;
  onTimeout?: () => void;
  /** Sigue vigilando aunque no queden suscriptores (parseos manuales). */
  persistent?: boolean;
  /** Clave de suscriptor único: re-suscribir con la misma clave reemplaza
   *  la anterior en vez de duplicar avisos (p. ej. el sync de App). */
  key?: string;
}

interface Entry {
  matchId: number;
  accountId: number | null;
  jobId: number | string | null;
  subscribers: Set<ParseWatchOptions>;
  keyedSubscribers: Map<string, ParseWatchOptions>;
  persistent: boolean;
  attempts: number;
  delayMs: number;
  maxDelayMs: number;
  maxAttempts: number;
  timer: ReturnType<typeof setTimeout> | null;
  checking: boolean;
  done: boolean;
}

const entries = new Map<number, Entry>();

// Inyectables para tests (reloj/temporizadores/red simulados).
export interface ParseCoordinatorDeps {
  fetchMatch: (matchId: number) => Promise<MatchDetail>;
  fetchJobStatus: (jobId: number | string) => Promise<{ attempts?: number } | null>;
  setTimer: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer: (t: ReturnType<typeof setTimeout>) => void;
}

let deps: ParseCoordinatorDeps = {
  fetchMatch: (matchId) => getMatch(matchId, { force: true, source: 'parseo' }),
  fetchJobStatus: (jobId) => getParseJobStatus(jobId),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (t) => clearTimeout(t),
};

export function configureParseCoordinatorForTests(overrides: Partial<ParseCoordinatorDeps>): void {
  deps = { ...deps, ...overrides };
}

export function resetParseCoordinatorForTests(): void {
  for (const entry of entries.values()) {
    if (entry.timer) deps.clearTimer(entry.timer);
  }
  entries.clear();
}

/** ¿Hay ya un vigilante (único) para esta partida? */
export function isWatchingParse(matchId: number): boolean {
  return entries.has(matchId);
}

export function watchedParseCount(): number {
  return entries.size;
}

function schedule(entry: Entry): void {
  if (entry.done || entry.timer) return;
  entry.timer = deps.setTimer(() => {
    entry.timer = null;
    void check(entry);
  }, entry.delayMs);
  // Backoff progresivo con tope: 6 s → 9 s → 13,5 s → … → 30 s.
  entry.delayMs = Math.min(entry.maxDelayMs, Math.round(entry.delayMs * 1.5));
}

async function check(entry: Entry): Promise<void> {
  if (entry.done || entry.checking) return; // sin solapes
  entry.checking = true;
  entry.attempts++;
  try {
    if (entry.jobId != null) {
      try {
        const job = await deps.fetchJobStatus(entry.jobId);
        if (job?.attempts) {
          entry.subscribers.forEach((s) => s.onStatus?.(`En cola de OpenDota (intento ${job.attempts})...`));
        }
      } catch { /* el estado del job es solo informativo */ }
    }
    const detail = await deps.fetchMatch(entry.matchId);
    if (detail && typeof detail.version === 'number' && detail.version > 0) {
      entry.done = true;
      entries.delete(entry.matchId);
      forgetManualParse(entry.matchId);
      entry.subscribers.forEach((s) => s.onParsed?.(detail));
      entry.subscribers.clear();
      return;
    }
  } catch {
    // Glitch de red/429: el backoff ya espacia el siguiente intento.
  } finally {
    entry.checking = false;
  }
  if (entry.done) return;
  if (entry.attempts >= entry.maxAttempts) {
    entry.done = true;
    entries.delete(entry.matchId);
    entry.subscribers.forEach((s) => s.onTimeout?.());
    entry.subscribers.clear();
    return;
  }
  schedule(entry);
}

/**
 * Vigila una partida hasta que esté parseada. Si ya hay vigilante para ese
 * matchId, se suma como suscriptor sin crear otro temporizador ni otra
 * cadena de peticiones. Devuelve la función para dejar de escuchar; el
 * vigilante se apaga cuando no quedan suscriptores ni es persistente.
 */
export function watchParse(matchId: number, options: ParseWatchOptions = {}): () => void {
  let entry = entries.get(matchId);
  if (!entry) {
    entry = {
      matchId,
      accountId: options.accountId ?? null,
      jobId: options.jobId ?? null,
      subscribers: new Set(),
      keyedSubscribers: new Map(),
      persistent: Boolean(options.persistent),
      attempts: 0,
      delayMs: options.initialDelayMs ?? 6_000,
      maxDelayMs: options.maxDelayMs ?? 30_000,
      maxAttempts: options.maxAttempts ?? 80,
      timer: null,
      checking: false,
      done: false,
    };
    entries.set(matchId, entry);
    schedule(entry);
  } else {
    if (options.jobId != null && entry.jobId == null) entry.jobId = options.jobId;
    if (options.persistent) entry.persistent = true;
    if (options.accountId != null && entry.accountId == null) entry.accountId = options.accountId;
  }
  if (options.key) {
    const previous = entry.keyedSubscribers.get(options.key);
    if (previous) entry.subscribers.delete(previous);
    entry.keyedSubscribers.set(options.key, options);
  }
  entry.subscribers.add(options);
  return () => {
    entry!.subscribers.delete(options);
    if (options.key && entry!.keyedSubscribers.get(options.key) === options) {
      entry!.keyedSubscribers.delete(options.key);
    }
    if (entry!.subscribers.size === 0 && !entry!.persistent && !entry!.done) {
      if (entry!.timer) deps.clearTimer(entry!.timer);
      entries.delete(matchId);
    }
  };
}

/**
 * Reanuda la vigilancia de los parseos manuales persistidos (cerrar/abrir,
 * cambiar de pantalla). Persistentes: siguen aunque nadie esté suscrito a
 * esa pantalla; comparten el mismo vigilante único por partida.
 */
export function syncManualParseWatches(
  onParsed: (matchId: number, accountId: number | null, detail: MatchDetail) => void
): void {
  for (const pending of loadManualParses()) {
    watchParse(pending.matchId, {
      accountId: pending.accountId,
      persistent: true,
      key: 'manual-parse',
      initialDelayMs: 1_000,
      onParsed: (detail) => onParsed(pending.matchId, pending.accountId, detail),
    });
  }
}
