import { registerPlugin } from '@capacitor/core';
import { isNativeApp } from './push';

// Preferencia de sonido de notificación elegida por el usuario en la APK:
// marimba DotaScope (defecto), sonido por defecto del sistema, silencio, o
// cualquier sonido del teléfono elegido con el selector nativo de Android.
// Cada elección usa su propio canal (Android no deja cambiar el sonido de un
// canal ya creado) y el channelId se registra en Firestore para que el push
// con la app cerrada suene igual.

export type SoundMode = 'marimba' | 'system' | 'silent' | 'custom';
export interface SoundPreference {
  mode: SoundMode;
  uri?: string;
  title?: string;
  channelId: string;
}

const KEY = 'dotascope_sound_preference';
export const MARIMBA_CHANNEL = 'dotascope_alerts_v4';
export const SYSTEM_CHANNEL = 'dotascope_system_v1';
export const SILENT_CHANNEL = 'dotascope_silent_v1';

interface SoundPickerPlugin {
  pick(opts: { existingUri?: string }): Promise<{
    cancelled: boolean; silent?: boolean; uri?: string; title?: string; isDefault?: boolean;
  }>;
  createChannel(opts: { id: string; name: string; uri?: string; silent?: boolean }): Promise<void>;
}
const SoundPicker = registerPlugin<SoundPickerPlugin>('SoundPicker');

/** Hash corto estable para el id de canal de un sonido personalizado. */
export function channelIdForUri(uri: string): string {
  let h = 5381;
  for (let i = 0; i < uri.length; i++) h = ((h << 5) + h + uri.charCodeAt(i)) >>> 0;
  return `dotascope_custom_${h.toString(36)}`;
}

export function preferenceFor(mode: SoundMode, uri?: string, title?: string): SoundPreference {
  if (mode === 'custom' && uri) return { mode, uri, title: title || 'Sonido del teléfono', channelId: channelIdForUri(uri) };
  if (mode === 'system') return { mode, channelId: SYSTEM_CHANNEL };
  if (mode === 'silent') return { mode, channelId: SILENT_CHANNEL };
  return { mode: 'marimba', channelId: MARIMBA_CHANNEL };
}

export function loadSoundPreference(): SoundPreference {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && ['marimba', 'system', 'silent', 'custom'].includes(raw.mode)) {
      return preferenceFor(raw.mode, raw.uri, raw.title);
    }
  } catch { /* defecto */ }
  return preferenceFor('marimba');
}

export function saveSoundPreference(pref: SoundPreference): void {
  try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch { /* sin storage */ }
  try { window.dispatchEvent(new CustomEvent('dotascope-sound-changed', { detail: pref })); } catch { /* noop */ }
}

/** Crea en Android el canal de la preferencia (la marimba la crea LocalNotifications). */
export async function ensureSoundChannel(pref = loadSoundPreference()): Promise<void> {
  if (!isNativeApp() || pref.mode === 'marimba') return;
  await SoundPicker.createChannel({
    id: pref.channelId,
    name: 'Alertas DotaScope',
    uri: pref.mode === 'custom' ? pref.uri : undefined,
    silent: pref.mode === 'silent',
  }).catch(() => {});
}

/** Abre el selector nativo de sonidos del teléfono. Devuelve la nueva
 *  preferencia ya guardada, o null si el usuario canceló / no es APK. */
export async function pickPhoneSound(): Promise<SoundPreference | null> {
  if (!isNativeApp()) return null;
  const current = loadSoundPreference();
  const result = await SoundPicker.pick({ existingUri: current.uri }).catch(() => null);
  if (!result || result.cancelled) return null;
  const pref = result.silent
    ? preferenceFor('silent')
    : result.isDefault
      ? preferenceFor('system')
      : preferenceFor('custom', result.uri, result.title);
  saveSoundPreference(pref);
  await ensureSoundChannel(pref);
  return pref;
}

export async function setSoundMode(mode: SoundMode): Promise<SoundPreference> {
  const pref = preferenceFor(mode);
  saveSoundPreference(pref);
  await ensureSoundChannel(pref);
  return pref;
}
