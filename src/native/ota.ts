import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { APP_VERSION } from '../version';

/**
 * OTA auto-hospedado (Capgo en modo manual).
 * La APK chequea latest.json en GitHub Pages al abrir, descarga el bundle
 * web nuevo y lo deja listo para el próximo reinicio/background.
 * Si un bundle nuevo no llama notifyAppReady(), Capgo hace rollback solo.
 * En web es no-op.
 */
export const OTA_LATEST_URL = 'https://best-87.github.io/dota-scope/ota/latest.json';
const ATTEMPTED_KEY = 'dotascope_ota_attempted';
const STATUS_KEY = 'dotascope_ota_status';
const DISMISSED_KEY = 'dotascope_ota_dismissed';
const DISMISS_MS = 24*60*60*1000;
const NOTIFIED_KEY = 'dotascope_ota_notified_version';

export interface OtaLatest {
  version: string;
  /** Número de versión visible (semver), ej. 1.8.0. */
  appVersion?: string;
  releaseDate?: string;
  /** Qué cambios trae la actualización. */
  changelog?: string[];
  url: string;
  checksum?: string;
  builtAt?: string;
}

export type OtaStatus =
  | { state: 'idle'; currentVersion: string }
  | { state: 'checking'; currentVersion: string }
  | { state: 'up-to-date'; currentVersion: string }
  | { state: 'available'; currentVersion: string; version: string; latest: OtaLatest; dismissed?: boolean }
  | { state: 'downloading'; currentVersion: string; version: string; latest?: OtaLatest }
  | { state: 'ready'; currentVersion: string; version: string }
  | { state: 'error'; currentVersion: string; message: string };

let status: OtaStatus = { state: 'idle', currentVersion: '—' };
const listeners = new Set<(s: OtaStatus) => void>();

function setStatus(next: OtaStatus) {
  status = next;
  try {
    localStorage.setItem(STATUS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  listeners.forEach((fn) => fn(next));
}

export function getOtaStatus(): OtaStatus {
  return status;
}

export function onOtaStatus(fn: (s: OtaStatus) => void): () => void {
  listeners.add(fn);
  fn(status);
  return () => listeners.delete(fn);
}

export function parseOtaLatest(data: unknown): OtaLatest | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (typeof d.version !== 'string' || !d.version.trim()) return null;
  if (typeof d.url !== 'string' || !d.url.startsWith('https://')) return null;
  const changelog = Array.isArray(d.changelog)
    ? d.changelog.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 300)).slice(0, 8)
    : typeof d.changelog === 'string' && d.changelog.trim()
      ? [d.changelog.trim().slice(0, 300)]
      : undefined;
  return {
    version: d.version.trim(),
    appVersion: typeof d.appVersion === 'string' && d.appVersion.trim() ? d.appVersion.trim() : undefined,
    releaseDate: typeof d.releaseDate === 'string' && d.releaseDate.trim() ? d.releaseDate.trim() : undefined,
    changelog: changelog?.length ? changelog : undefined,
    url: d.url,
    checksum: typeof d.checksum === 'string' ? d.checksum : undefined,
    builtAt: typeof d.builtAt === 'string' ? d.builtAt : undefined,
  };
}

/** Aviso en barra de estado: una sola vez por versión y respeta el filtro de avisos del sistema. */
export function shouldNotifyOtaUpdate(latest: OtaLatest, notifiedVersion: string | null, systemUpdates = true): boolean {
  return systemUpdates && notifiedVersion !== latest.version;
}

/** Contenido de la fila de actualización en la bandeja NOTIFICACIONES. */
export function otaUpdateInboxContent(latest: OtaLatest): { title: string; body: string; tag: string } {
  const v = latest.appVersion || latest.version;
  const summary = latest.changelog?.[0] || 'Mejoras y correcciones de DotaScope.';
  return {
    title: `✨ DotaScope v${v} disponible`,
    body: `${summary} Toca para ver qué cambia en Más y decidir cuándo actualizar.`,
    tag: `ota_update_${latest.version}`,
  };
}

async function notifyOtaInStatusBar(latest: OtaLatest): Promise<void> {
  try {
    let systemUpdates = true;
    try {
      const prefs = JSON.parse(localStorage.getItem('dotascope_notif_prefs') || 'null');
      if (prefs && typeof prefs.systemUpdates === 'boolean') systemUpdates = prefs.systemUpdates;
    } catch { /* ignore */ }
    let notified: string | null = null;
    try { notified = localStorage.getItem(NOTIFIED_KEY); } catch { /* ignore */ }
    if (!shouldNotifyOtaUpdate(latest, notified, systemUpdates)) return;
    const { scheduleNativeNotification } = await import('./localTest');
    const content = otaUpdateInboxContent(latest);
    const delivered = await scheduleNativeNotification(
      content.title,
      content.body,
      content.tag,
      { route: '/hub?mas=cambios' },
    );
    // Solo marcar como avisada si Android la aceptó; si no, reintentar en el próximo chequeo.
    if (delivered) { try { localStorage.setItem(NOTIFIED_KEY, latest.version); } catch { /* ignore */ } }
  } catch { /* el banner in-app sigue siendo la vía principal */ }
}

/** Hay actualización si la versión publicada difiere de la activa. */
export function isOtaUpdateAvailable(latest: OtaLatest, currentVersion: string): boolean {
  return latest.version !== currentVersion;
}

async function currentVersion(): Promise<string> {
  try {
    const cur = await CapacitorUpdater.current();
    return cur.bundle?.version || cur.native || 'builtin';
  } catch {
    return 'builtin';
  }
}

/**
 * Chequea y, si hay bundle nuevo, lo descarga y lo deja como próximo.
 * manual=true aplica de inmediato (reload); automático espera reinicio.
 */
export async function checkForOtaUpdate(manual = false): Promise<OtaStatus> {
  if (!Capacitor.isNativePlatform()) {
    // Web/PC: mismo aviso que en móvil. Si Pages publica una versión más
    // nueva que la cargada, banner con changelog; actualizar = recargar.
    try {
      const res = await fetch(`${OTA_LATEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return status;
      const latest = parseOtaLatest(await res.json());
      if (!latest?.appVersion || latest.appVersion === APP_VERSION) {
        setStatus({ state: 'up-to-date', currentVersion: APP_VERSION });
        return status;
      }
      try {
        const dismissed = JSON.parse(localStorage.getItem(DISMISSED_KEY) || 'null');
        if (!manual && dismissed?.version === latest.version && Date.now() - dismissed.at < DISMISS_MS) {
          // «Más tarde» silencia el aviso, pero el botón Actualizar queda visible.
          setStatus({ state: 'available', currentVersion: APP_VERSION, version: latest.version, latest, dismissed: true });
          return status;
        }
      } catch { /* ignore */ }
      setStatus({ state: 'available', currentVersion: APP_VERSION, version: latest.version, latest });
    } catch { /* sin red: silencio en web */ }
    return status;
  }
  const current = await currentVersion();
  setStatus({ state: 'checking', currentVersion: current });
  try {
    const res = await fetch(`${OTA_LATEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const latest = parseOtaLatest(await res.json());
    if (!latest) throw new Error('latest.json inválido');
    if (!isOtaUpdateAvailable(latest, current)) {
      setStatus({ state: 'up-to-date', currentVersion: current });
      return status;
    }
    // Anti-loop: si este bundle ya se intentó y hubo rollback, no reintentar
    // solo; el chequeo manual sí puede forzarlo.
    let attempted: string | null = null;
    try {
      attempted = localStorage.getItem(ATTEMPTED_KEY);
    } catch {
      // ignore
    }
    if (!manual && attempted === latest.version && current === 'builtin') {
      setStatus({ state: 'error', currentVersion: current, message: 'Actualización anterior revertida; se reintentará con la próxima versión' });
      return status;
    }
    // No forzar: avisar y que el usuario decida. Si ya pospuso esta versión
    // hace menos de 24 h, no molestar; después recordar de nuevo.
    try {
      const dismissed = JSON.parse(localStorage.getItem(DISMISSED_KEY) || 'null');
      if (!manual && dismissed?.version === latest.version && Date.now() - dismissed.at < DISMISS_MS) {
        setStatus({ state: 'available', currentVersion: current, version: latest.version, latest, dismissed: true });
        return status;
      }
    } catch { /* ignore */ }
    setStatus({ state: 'available', currentVersion: current, version: latest.version, latest });
    void notifyOtaInStatusBar(latest);
    return status;
  } catch (err) {
    setStatus({
      state: 'error',
      currentVersion: current,
      message: err instanceof Error ? err.message : 'Error al buscar actualización',
    });
    return status;
  }
}

/** Llamar al arrancar la APK: confirma bundle sano + chequeo OTA. */
export async function initOta(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    setStatus({ state: 'idle', currentVersion: APP_VERSION });
    void checkForOtaUpdate(false);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkForOtaUpdate(false); });
    setInterval(() => void checkForOtaUpdate(false), 30 * 60 * 1000);
    return;
  }
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // Si falla, Capgo puede hacer rollback; no bloquear el arranque.
  }
  const current = await currentVersion();
  setStatus({ state: 'idle', currentVersion: current });
  void checkForOtaUpdate(false);
  // Automático también al volver a la app y cada 30 min si queda abierta.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkForOtaUpdate(false); });
  setInterval(() => void checkForOtaUpdate(false), 30 * 60 * 1000);
}

/** El usuario aceptó: descargar y aplicar (recarga). */
export async function applyOtaUpdate(): Promise<void> {
  if (status.state !== 'available') return;
  const { latest, currentVersion } = status;
  if (!Capacitor.isNativePlatform()) { window.location.reload(); return; }
  setStatus({ state: 'downloading', currentVersion, version: latest.version, latest });
  try {
    const bundle = await CapacitorUpdater.download({ url: latest.url, version: latest.version, checksum: latest.checksum });
    try { localStorage.setItem(ATTEMPTED_KEY, latest.version); localStorage.removeItem(DISMISSED_KEY); } catch { /* ignore */ }
    setStatus({ state: 'ready', currentVersion, version: latest.version });
    await CapacitorUpdater.set({ id: bundle.id });
  } catch (err) {
    setStatus({ state: 'error', currentVersion, message: err instanceof Error ? err.message : 'Error al actualizar' });
  }
}

/** El usuario pospuso: recordar en 24 h o con la próxima versión. */
export function dismissOtaUpdate(): void {
  if (status.state !== 'available') return;
  try { localStorage.setItem(DISMISSED_KEY, JSON.stringify({ version: status.version, at: Date.now() })); } catch { /* ignore */ }
  // Posponer no esconde el botón: queda visible en la cabecera y en Más.
  setStatus({ ...status, dismissed: true });
}
