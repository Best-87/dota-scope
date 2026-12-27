// Genera el sonido propio de notificación (campana oscura/dorada, 0.9s)
// en android res/raw durante el build: sin binarios en el repo.
import { mkdirSync, writeFileSync } from 'node:fs';
const sr = 44100, dur = 0.9, n = Math.floor(sr * dur);
const data = Buffer.alloc(44 + n * 2);
data.write('RIFF', 0); data.writeUInt32LE(36 + n * 2, 4); data.write('WAVEfmt ', 8);
data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
data.writeUInt32LE(sr, 24); data.writeUInt32LE(sr * 2, 28); data.writeUInt16LE(2, 32);
data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(n * 2, 40);
// Dos notas tipo campana: La4 -> Mi5 con armónicos y caída exponencial.
const notes = [{ f: 440, t: 0 }, { f: 659.25, t: 0.16 }];
for (let i = 0; i < n; i++) {
  const t = i / sr; let v = 0;
  for (const note of notes) {
    const lt = t - note.t; if (lt < 0) continue;
    const env = Math.exp(-lt * 6) * Math.min(1, lt * 80);
    v += env * (0.55 * Math.sin(2 * Math.PI * note.f * lt)
      + 0.22 * Math.sin(2 * Math.PI * note.f * 2 * lt)
      + 0.08 * Math.sin(2 * Math.PI * note.f * 3.01 * lt));
  }
  const s = Math.max(-1, Math.min(1, v * 0.8));
  data.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
}
mkdirSync('android/app/src/main/res/raw', { recursive: true });
writeFileSync('android/app/src/main/res/raw/dotascope_chime.wav', data);
mkdirSync('public/sounds', { recursive: true });
writeFileSync('public/sounds/dotascope_chime.wav', data);
console.log('[sound] dotascope_chime.wav', data.length, 'bytes');
