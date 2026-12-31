// Registro automático de dispositivos para push (Firestore REST, sin SDK).
// La APK escribe devices/{sha256(token:steamId)} (un documento por perfil registrado) = {token, steamId, platform, updatedAt}
// y el cron de GitHub Actions lee la colección con la cuenta de servicio.
// Así compartir la APK no requiere tocar secretos: cada amigo se registra solo.
export const FIRESTORE_PROJECT_ID = 'dotascope-56879';
// Clave pública de cliente (la misma de google-services.json, no es secreta).
export const FIREBASE_API_KEY = 'AIzaSyDuGfLrYPkOgFYJ2trfOk9oXdcyZwu2S2s';

const REGISTRY_KEY = 'dotascope_device_registered_v4';
import { loadSoundPreference } from './soundPreference';
import { loadNotificationPreferences } from '../utils/notifications';
const PROFILES_KEY = 'dotascope_registered_profiles';
const REFRESH_KEY = 'dotascope_registry_refreshed_at';
/** Perfiles (propio + amigos agregados) que deben recibir notificaciones en este dispositivo. */
export function loadRegisteredProfiles(): number[] { try { const v=JSON.parse(localStorage.getItem(PROFILES_KEY)||'[]'); return Array.isArray(v)?v.filter((n)=>Number.isFinite(n)&&n>0):[]; } catch { return []; } }
function rememberProfile(steamId:number){ try{ const list=loadRegisteredProfiles(); if(!list.includes(steamId)){list.push(steamId); localStorage.setItem(PROFILES_KEY, JSON.stringify(list.slice(-20)));} }catch{} }

export type DeviceRegistrationStatus =
  | { state: 'idle' }
  | { state: 'registering' }
  | { state: 'registered'; at: number }
  | { state: 'error'; message: string; at: number };

let status: DeviceRegistrationStatus = { state: 'idle' };
const listeners = new Set<(s: DeviceRegistrationStatus) => void>();
function setStatus(next: DeviceRegistrationStatus) {
  status = next;
  listeners.forEach((fn) => fn(status));
}
export function getDeviceRegistrationStatus(): DeviceRegistrationStatus { return status; }
export function onDeviceRegistrationStatus(fn: (s: DeviceRegistrationStatus) => void): () => void {
  listeners.add(fn);
  fn(status);
  return () => { listeners.delete(fn); };
}

export async function tokenHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function buildDeviceDocument(token: string, steamId: number, now = new Date(), channelId = loadSoundPreference().channelId, ownProfile = true) {
  return {
    fields: {
      token: { stringValue: token },
      steamId: { stringValue: String(steamId) },
      platform: { stringValue: 'android' },
      channelId: { stringValue: channelId },
      dailyRecommendation: { booleanValue: ownProfile && loadNotificationPreferences().dailyRecommendation },
      dailyRecommendationTime: { stringValue: loadNotificationPreferences().dailyRecommendationTime },
      updatedAt: { timestampValue: now.toISOString() },
    },
  };
}

export function deviceDocumentUrl(hash: string): string {
  return (
    `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}` +
    `/databases/(default)/documents/devices/${hash}?key=${FIREBASE_API_KEY}`
  );
}

/**
 * Registra (o actualiza) este dispositivo en Firestore.
 * Idempotente: si token+steamId ya se registraron en esta instalación, no repite.
 * Devuelve true si quedó registrado (ahora o antes).
 */
export async function registerDevice(token: string, steamId: number, force = false, ownProfile = true): Promise<boolean> {
  rememberProfile(steamId);
  if (!token || !Number.isFinite(steamId) || steamId <= 0) {
    setStatus({ state: 'error', message: 'Falta token o Steam ID', at: Date.now() });
    return false;
  }
  try {
    setStatus({ state: 'registering' });
    const hash = await tokenHash(`${token}:${steamId}`);
    const prefs = loadNotificationPreferences();
    const marker = `${hash}:${steamId}:${loadSoundPreference().channelId}:${prefs.dailyRecommendation}:${prefs.dailyRecommendationTime}`;
    const markers = new Set((localStorage.getItem(REGISTRY_KEY) || '').split(',').filter(Boolean));
    if (!force && markers.has(marker)) {
      setStatus({ state: 'registered', at: Date.now() });
      return true;
    }
    let channelRegistered = true;
    let res = await fetch(deviceDocumentUrl(hash), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildDeviceDocument(token, steamId, new Date(), loadSoundPreference().channelId, ownProfile)),
    });
    if (res.status === 403) {
      // Reglas Firestore aún sin channelId: registrar sin el campo (el push
      // usa el canal por defecto) hasta que se publiquen las reglas nuevas.
      channelRegistered = false;
      const legacy = buildDeviceDocument(token, steamId, new Date(), loadSoundPreference().channelId, ownProfile) as { fields: Record<string, unknown> };
      delete legacy.fields.channelId;
      delete legacy.fields.dailyRecommendation;
      delete legacy.fields.dailyRecommendationTime;
      res = await fetch(deviceDocumentUrl(hash), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(legacy),
      });
    }
    if (!res.ok) {
      let detail = '';
      try {
        const data = (await res.json()) as { error?: { status?: string; message?: string } };
        detail = data.error?.status || data.error?.message || '';
      } catch { /* sin detalle */ }
      setStatus({ state: 'error', message: `Firestore ${res.status}${detail ? ` ${detail}` : ''}`, at: Date.now() });
      return false;
    }
    // Si Firestore rechazó channelId (reglas viejas), no marcar como hecho:
    // el próximo registro reintenta con el canal elegido.
    if (channelRegistered) { markers.add(marker); localStorage.setItem(REGISTRY_KEY, [...markers].slice(-20).join(',')); }
    setStatus({ state: 'registered', at: Date.now() });
    return true;
  } catch (err) {
    setStatus({ state: 'error', message: err instanceof Error ? err.message : 'Error de red', at: Date.now() });
    return false;
  }
}

/**
 * Desregistra un perfil de este dispositivo al eliminarlo de la app:
 * sale de la lista local de perfiles registrados (ya no se re-registra
 * solo) y su documento en Firestore se marca vencido (updatedAt en el
 * pasado), porque las reglas no permiten borrarlo desde el cliente.
 * El Worker ignora registros vencidos (>14 días) y los borra en su
 * siguiente pasada, así que deja de avisar de ese perfil en este
 * dispositivo. Devuelve true si Firestore aceptó la marca de vencido;
 * false si no había token (web) o la red/reglas lo rechazaron (en ese
 * caso el registro deja de refrescarse y vence solo a los 14 días).
 */
export async function forgetRegisteredProfile(steamId: number): Promise<boolean> {
  try {
    const list = loadRegisteredProfiles().filter((id) => id !== steamId);
    localStorage.setItem(PROFILES_KEY, JSON.stringify(list));
    const markers = (localStorage.getItem(REGISTRY_KEY) || '')
      .split(',')
      .filter((m) => m && !m.includes(`:${steamId}:`));
    localStorage.setItem(REGISTRY_KEY, markers.join(','));
  } catch { /* almacenamiento no disponible: igual se intenta Firestore */ }
  let token: string | null = null;
  try { token = localStorage.getItem('dotascope_fcm_token'); } catch { /* web */ }
  if (!token || !Number.isFinite(steamId) || steamId <= 0) return false;
  try {
    const hash = await tokenHash(`${token}:${steamId}`);
    const expired = buildDeviceDocument(
      token,
      steamId,
      new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      loadSoundPreference().channelId,
      false
    );
    const res = await fetch(deviceDocumentUrl(hash), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(expired),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Re-registra TODOS los perfiles guardados (propio + amigos) con el token
 *  actual. Así, si el token rota o pasan días, ningún amigo queda sin avisos
 *  ni su registro vence por antigüedad. Refresco forzado máx. 1 vez/día. */
/** Une activo + historial + ya registrados, sin duplicados ni inválidos. */
export function mergeRegisteredProfileIds(current: number | null | undefined, historyIds: number[], registered: number[]): number[] {
  return [...new Set([current, ...historyIds, ...registered].filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0))].slice(0, 20);
}

export async function registerAllProfiles(token: string, currentSteamId?: number | null, forceAll = false, historyIds: number[] = []): Promise<void> {
  // Todo perfil del historial queda registrado para push en este
  // dispositivo, no solo el activo: partida nueva de cualquiera avisa
  // también con la app cerrada. El eliminado sale del historial y
  // forgetRegisteredProfile lo desregistra.
  for (const id of mergeRegisteredProfileIds(currentSteamId, historyIds, [])) rememberProfile(id);
  const profiles = loadRegisteredProfiles();
  if (!token || !profiles.length) return;
  let force = false;
  try {
    const last = Number(localStorage.getItem(REFRESH_KEY) || 0);
    force = forceAll || Date.now() - last > 24 * 60 * 60 * 1000;
    if (force) localStorage.setItem(REFRESH_KEY, String(Date.now()));
  } catch {}
  for (const steamId of profiles) await registerDevice(token, steamId, force, steamId === currentSteamId);
}
