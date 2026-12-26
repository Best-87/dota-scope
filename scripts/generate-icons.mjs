// Genera los iconos DotaScope (oscuro/dorado) y el badge monocromo de la
// barra de estado. Sin dependencias: codificador PNG propio (zlib de Node)
// y render por distancia con supersampling. Se ejecuta en cada build para
// que los PNG publicados siempre coincidan con el tema de la app.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'icons');
mkdirSync(outDir, { recursive: true });

// ─── PNG encoder ──────────────────────────────────────────────────────────────
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ─── Dibujo: mira/scope dorada sobre fondo oscuro ─────────────────────────────
// Coordenadas normalizadas -1..1. Devuelve [r,g,b,a] 0..1.
const GOLD = [0.84, 0.68, 0.33];
const GOLD_LIGHT = [0.95, 0.82, 0.49];
const BG = [0.04, 0.035, 0.03];

function scopeMask(x, y, scale) {
  const px = x / scale, py = y / scale;
  const d = Math.hypot(px, py);
  // Anillo exterior e interior
  let m = Math.abs(d - 0.62) < 0.055 || Math.abs(d - 0.40) < 0.028 ? 1 : 0;
  // Cruceta: ticks cardinales entre anillos y hacia afuera
  const ax = Math.abs(px), ay = Math.abs(py);
  if ((ax < 0.035 && ay > 0.44 && ay < 0.80) || (ay < 0.035 && ax > 0.44 && ax < 0.80)) m = 1;
  // Rombo central
  if (ax + ay < 0.17) m = 1;
  return m;
}

function render(size, mode) {
  const SS = 3;
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const nx = ((x + (sx + 0.5) / SS) / size) * 2 - 1;
          const ny = ((y + (sy + 0.5) / SS) / size) * 2 - 1;
          let pr = 0, pg = 0, pb = 0, pa = 0;
          if (mode === 'badge') {
            // Monocromo blanco sobre transparente: Android lo tiñe en la barra.
            if (scopeMask(nx, ny, 1.18)) { pr = pg = pb = 1; pa = 1; }
          } else if (mode === 'foreground') {
            // Foreground adaptativo: transparente, mira dentro de la zona segura.
            if (scopeMask(nx, ny, 0.72)) {
              const t = Math.min(1, Math.max(0, (0.7 - ny) / 1.4));
              pr = GOLD[0] + (GOLD_LIGHT[0] - GOLD[0]) * t;
              pg = GOLD[1] + (GOLD_LIGHT[1] - GOLD[1]) * t;
              pb = GOLD[2] + (GOLD_LIGHT[2] - GOLD[2]) * t;
              pa = 1;
            }
          } else {
            const maskable = mode === 'maskable' || mode === 'round';
            const corner = 0.22;
            const qx = Math.max(Math.abs(nx) - (1 - corner), 0);
            const qy = Math.max(Math.abs(ny) - (1 - corner), 0);
            const inside = mode === 'round' ? Math.hypot(nx, ny) <= 1 : maskable || Math.hypot(qx, qy) <= corner;
            if (inside) {
              // Fondo oscuro con leve viñeta cálida
              const glow = Math.max(0, 1 - Math.hypot(nx, ny)) * 0.05;
              pr = BG[0] + glow; pg = BG[1] + glow * 0.8; pb = BG[2]; pa = 1;
              // Borde dorado fino (solo icono normal)
              if (!maskable) {
                const bx = Math.max(Math.abs(nx) - (1 - corner), 0);
                const by = Math.max(Math.abs(ny) - (1 - corner), 0);
                const edge = corner - Math.hypot(bx, by);
                const straight = 1 - Math.max(Math.abs(nx), Math.abs(ny));
                if (Math.min(edge, straight) < 0.035) { [pr, pg, pb] = GOLD; }
              }
              if (scopeMask(nx, ny, maskable ? 0.78 : 0.92)) {
                const t = Math.min(1, Math.max(0, (0.7 - ny) / 1.4));
                pr = GOLD[0] + (GOLD_LIGHT[0] - GOLD[0]) * t;
                pg = GOLD[1] + (GOLD_LIGHT[1] - GOLD[1]) * t;
                pb = GOLD[2] + (GOLD_LIGHT[2] - GOLD[2]) * t;
              }
            }
          }
          r += pr * pa; g += pg * pa; b += pb * pa; a += pa;
        }
      }
      const n = SS * SS;
      const i = (y * size + x) * 4;
      rgba[i] = Math.round((a > 0 ? r / a : 0) * 255);
      rgba[i + 1] = Math.round((a > 0 ? g / a : 0) * 255);
      rgba[i + 2] = Math.round((a > 0 ? b / a : 0) * 255);
      rgba[i + 3] = Math.round((a / n) * 255);
    }
  }
  return encodePng(size, rgba);
}

const files = [
  ['icon-192.png', 192, 'icon'],
  ['icon-512.png', 512, 'icon'],
  ['icon-maskable-192.png', 192, 'maskable'],
  ['icon-maskable-512.png', 512, 'maskable'],
  ['apple-touch-icon.png', 180, 'maskable'],
  ['badge-72.png', 72, 'badge'],
  ['badge-96.png', 96, 'badge'],
  ['badge-128.png', 128, 'badge'],
];
for (const [name, size, mode] of files) {
  writeFileSync(path.join(outDir, name), render(size, mode));
  console.log('[icons]', name, size);
}

// ─── Android launcher icons (todas las densidades) ───────────────────────────
// Se generan en cada build (CI corre `npm run build` antes de Gradle), así
// los PNG no necesitan subirse como binarios al repo.
const densities = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
];
for (const [density, legacy, fg] of densities) {
  const dir = path.join(root, 'android', 'app', 'src', 'main', 'res', `mipmap-${density}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'ic_launcher.png'), render(legacy, 'maskable'));
  writeFileSync(path.join(dir, 'ic_launcher_round.png'), render(legacy, 'round'));
  writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), render(fg, 'foreground'));
  console.log('[icons] android', density, legacy, fg);
}
// Icono grande para notificaciones locales.
const drawableDir = path.join(root, 'android', 'app', 'src', 'main', 'res', 'drawable-xxxhdpi');
mkdirSync(drawableDir, { recursive: true });
writeFileSync(path.join(drawableDir, 'ic_notification_large.png'), render(192, 'maskable'));
console.log('[icons] android notification large 192');
