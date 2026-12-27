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
  savePreference(opts: { mode: SoundMode; uri?: string; title?: string }): Promise<void>;
  getPreference(): Promise<{ mode?: string | null; uri?: string | null; title?: string | null }>;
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

export function parseStoredPreference(raw: unknown): SoundPreference | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { mode?: unknown; uri?: unknown; title?: unknown };
  if (!['marimba', 'system', 'silent', 'custom'].includes(String(r.mode))) return null;
  if (r.mode === 'custom' && !(typeof r.uri === 'string' && r.uri)) return null;
  return preferenceFor(r.mode as SoundMode,
    typeof r.uri === 'string' ? r.uri : undefined,
    typeof r.title === 'string' ? r.title : undefined);
}

export function loadSoundPreference(): SoundPreference {
  try {
    const parsed = parseStoredPreference(JSON.parse(localStorage.getItem(KEY) || 'null'));
    if (parsed) return parsed;
  } catch { /* defecto */ }
  return preferenceFor('marimba');
}

/** Restaura la preferencia desde el respaldo nativo (SharedPreferences) si
 *  localStorage se perdió. Devuelve la preferencia vigente. */
export async function restoreSoundPreference(): Promise<SoundPreference> {
  const current = loadSoundPreference();
  if (!isNativeApp()) return current;
  try {
    if (localStorage.getItem(KEY)) return current;
    const native = await SoundPicker.getPreference();
    const restored = parseStoredPreference(native);
    if (restored) {
      try { localStorage.setItem(KEY, JSON.stringify(restored)); } catch { /* noop */ }
      await ensureSoundChannel(restored);
      try { window.dispatchEvent(new CustomEvent('dotascope-sound-changed', { detail: restored })); } catch { /* noop */ }
      return restored;
    }
  } catch { /* APK vieja sin respaldo */ }
  return current;
}

export function saveSoundPreference(pref: SoundPreference): void {
  try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch { /* sin storage */ }
  if (isNativeApp()) void SoundPicker.savePreference({ mode: pref.mode, uri: pref.uri, title: pref.title }).catch(() => {});
  try { window.dispatchEvent(new CustomEvent('dotascope-sound-changed', { detail: pref })); } catch { /* noop */ }
}

/** Crea en Android el canal de la preferencia (la marimba la crea LocalNotifications). */
export async function ensureSoundChannel(pref = loadSoundPreference()): Promise<boolean> {
  if (!isNativeApp() || pref.mode === 'marimba') return true;
  try {
    await SoundPicker.createChannel({
      id: pref.channelId,
      name: 'Alertas DotaScope',
      uri: pref.mode === 'custom' ? pref.uri : undefined,
      silent: pref.mode === 'silent',
    });
    return true;
  } catch { return false; }
}

/** Abre el selector nativo de sonidos del teléfono. Devuelve la nueva
 *  preferencia ya guardada, o null si el usuario canceló / no es APK. */
export async function pickPhoneSound(): Promise<SoundPreference | null> {
  if (!isNativeApp()) return null;
  const current = loadSoundPreference();
  const result = await SoundPicker.pick({ existingUri: current.uri }).catch(() => null);
  if (!result || result.cancelled) return null;
  if (!result.silent && !result.isDefault && !result.uri) return null;
  const pref = result.silent
    ? preferenceFor('silent')
    : result.isDefault
      ? preferenceFor('system')
      : preferenceFor('custom', result.uri, result.title);
  await ensureSoundChannel(pref);
  saveSoundPreference(pref);
  return loadSoundPreference();
}

export async function setSoundMode(mode: SoundMode): Promise<SoundPreference> {
  const pref = preferenceFor(mode);
  await ensureSoundChannel(pref);
  saveSoundPreference(pref);
  return loadSoundPreference();
}
