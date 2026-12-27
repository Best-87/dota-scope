// Sonido propio de DotaScope en web/PC: misma marimba suave que la APK
// (Sol4 -> Do5, ataque redondo), generada con WebAudio, volumen modesto.
export const NOTIFICATION_SOUND_URL = 'sounds/dotascope_marimba.wav';
export const NOTIFICATION_SOUND_NOTES = [
  { frequency: 392, at: 0 },
  { frequency: 523.25, at: 0.22 },
] as const;

export function shouldPlayNotificationSound(opts: {
  native: boolean;
  soundEnabled: boolean;
  silent?: boolean;
}): boolean {
  return !opts.native && opts.soundEnabled && !opts.silent;
}

let audioContext: AudioContext | null = null;
let lastPlayedAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  return audioContext;
}

/** Desbloquea el audio en la primera interacción (política autoplay). */
export function unlockNotificationSound(): () => void {
  if (typeof window === 'undefined') return () => {};
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => {});
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}

export function playNotificationSound(force = false): boolean {
  if (!force) {
    try {
      const pref = JSON.parse(localStorage.getItem('dotascope_sound_preference') || 'null');
      if (pref?.mode === 'silent' || pref?.mode === 'system') return false;
    } catch { /* marimba por defecto */ }
  }
  const ctx = getAudioContext();
  if (!ctx) return false;
  const nowMs = Date.now();
  if (nowMs - lastPlayedAt < 1500) return false; // anti-duplicado
  lastPlayedAt = nowMs;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
    if ((ctx.state as string) !== 'running') return false;
  }
  try {
    const start = ctx.currentTime + 0.01;
    const master = ctx.createGain();
    master.gain.value = 0.3; // volumen modesto
    master.connect(ctx.destination);
    for (const note of NOTIFICATION_SOUND_NOTES) {
      const t0 = start + note.at;
      const harmonics: Array<[number, number]> = [[1, 0.6], [2, 0.12], [4, 0.03]];
      for (const [mult, amp] of harmonics) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = note.frequency * mult;
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(amp, t0 + 0.022);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.0);
        osc.connect(gain).connect(master);
        osc.start(t0);
        osc.stop(t0 + 1.1);
      }
    }
    return true;
  } catch {
    return false;
  }
}
