// Registro automático de dispositivos para push (Firestore REST, sin SDK).
// La APK escribe devices/{sha256(token:steamId)} (un documento por perfil registrado) = {token, steamId, platform, updatedAt}
// y el cron de GitHub Actions lee la colección con la cuenta de servicio.
// Así compartir la APK no requiere tocar secretos: cada amigo se registra solo.
export const FIRESTORE_PROJECT_ID = 'dotascope-56879';
// Clave pública de cliente (la misma de google-services.json, no es secreta).
export const FIREBASE_API_KEY = 'AIzaSyDuGfLrYPkOgFYJ2trfOk9oXdcyZwu2S2s';

const REGISTRY_KEY = 'dotascope_device_registered_v3';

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

export function buildDeviceDocument(token: string, steamId: number, now = new Date()) {
  return {
    fields: {
      token: { stringValue: token },
      steamId: { stringValue: String(steamId) },
      platform: { stringValue: 'android' },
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
export async function registerDevice(token: string, steamId: number): Promise<boolean> {
  if (!token || !Number.isFinite(steamId) || steamId <= 0) {
    setStatus({ state: 'error', message: 'Falta token o Steam ID', at: Date.now() });
    return false;
  }
  try {
    setStatus({ state: 'registering' });
    const hash = await tokenHash(`${token}:${steamId}`);
    const marker = `${hash}:${steamId}`;
    const markers = new Set((localStorage.getItem(REGISTRY_KEY) || '').split(',').filter(Boolean));
    if (markers.has(marker)) {
      setStatus({ state: 'registered', at: Date.now() });
      return true;
    }
    const res = await fetch(deviceDocumentUrl(hash), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildDeviceDocument(token, steamId)),
    });
    if (!res.ok) {
      let detail = '';
      try {
        const data = (await res.json()) as { error?: { status?: string; message?: string } };
        detail = data.error?.status || data.error?.message || '';
      } catch { /* sin detalle */ }
      setStatus({ state: 'error', message: `Firestore ${res.status}${detail ? ` ${detail}` : ''}`, at: Date.now() });
      return false;
    }
    markers.add(marker); localStorage.setItem(REGISTRY_KEY, [...markers].slice(-20).join(','));
    setStatus({ state: 'registered', at: Date.now() });
    return true;
  } catch (err) {
    setStatus({ state: 'error', message: err instanceof Error ? err.message : 'Error de red', at: Date.now() });
    return false;
  }
}
