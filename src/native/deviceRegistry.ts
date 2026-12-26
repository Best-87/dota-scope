// Registro automático de dispositivos para push (Firestore REST, sin SDK).
// La APK escribe devices/{sha256(token)} = {token, steamId, platform, updatedAt}
// y el cron de GitHub Actions lee la colección con la cuenta de servicio.
// Así compartir la APK no requiere tocar secretos: cada amigo se registra solo.
export const FIRESTORE_PROJECT_ID = 'dotascope-56879';
// Clave pública de cliente (la misma de google-services.json, no es secreta).
export const FIREBASE_API_KEY = '<redacted>';

const REGISTRY_KEY = 'dotascope_device_registered';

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
      steamId: { integerValue: String(steamId) },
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
  if (!token || !Number.isFinite(steamId) || steamId <= 0) return false;
  try {
    const hash = await tokenHash(token);
    const marker = `${hash}:${steamId}`;
    if (localStorage.getItem(REGISTRY_KEY) === marker) return true;
    const res = await fetch(deviceDocumentUrl(hash), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildDeviceDocument(token, steamId)),
    });
    if (!res.ok) return false;
    localStorage.setItem(REGISTRY_KEY, marker);
    return true;
  } catch {
    return false;
  }
}
