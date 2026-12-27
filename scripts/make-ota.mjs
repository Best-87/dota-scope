// Genera el bundle OTA para la APK: dist/ota/bundle-<version>.zip + latest.json
// Se publica con GitHub Pages; la APK chequea ota/latest.json al abrir.
// Sin dependencias: ZIP con deflate (zlib) y CRC32 propios.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const root = resolve(process.cwd());
const dist = join(root, 'dist');
if (!existsSync(join(dist, 'index.html'))) {
  console.error('[ota] dist/index.html no existe; corre vite build primero');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const sha = (process.env.GITHUB_SHA || process.env.OTA_SHA || '').slice(0, 7);
const version = process.env.OTA_VERSION || (sha ? `${pkg.version}-${sha}` : `${pkg.version}-${Date.now().toString(36)}`);
const baseUrl = process.env.OTA_BASE_URL || 'https://best-87.github.io/dota-scope/ota';

// Changelog: entrada más reciente de CHANGELOG.md (## x.y.z — fecha + bullets).
// Si no hay, cae al mensaje de commit / genérico para que latest.json nunca
// publique una actualización sin decir qué trae.
function latestChangelog() {
  try {
    const md = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
    const m = md.match(/^##\s+(\d+\.\d+\.\d+)(?:\s*[—-]\s*(.+))?\s*$([\s\S]*?)(?=^##\s+|(?![\s\S]))/m);
    if (m) {
      const notes = [...m[3].matchAll(/^[-*]\s+(.+)$/gm)].map((x) => x[1].trim()).filter(Boolean).slice(0, 8);
      if (notes.length) return { appVersion: m[1], releaseDate: (m[2] || '').trim() || undefined, changelog: notes };
    }
  } catch { /* sin CHANGELOG */ }
  const msg = (process.env.OTA_CHANGELOG || process.env.GITHUB_COMMIT_MESSAGE || '').trim();
  return { appVersion: pkg.version, changelog: msg ? [msg.split('\n')[0]] : ['Mejoras y correcciones de DotaScope.'] };
}
const release = latestChangelog();

// CRC32
const table = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  table[n] = c;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const rel = relative(dist, p).split(sep).join('/');
    if (rel === 'ota' || rel.startsWith('ota/')) continue; // no recursión
    if (statSync(p).isDirectory()) out.push(...listFiles(p));
    else out.push(p);
  }
  return out;
}

const files = listFiles(dist).sort();
const chunks = [];
const central = [];
let offset = 0;
for (const file of files) {
  const name = relative(dist, file).split(sep).join('/');
  const data = readFileSync(file);
  const compressed = deflateRawSync(data, { level: 9 });
  const useDeflate = compressed.length < data.length;
  const body = useDeflate ? compressed : data;
  const crc = crc32(data);
  const nameBuf = Buffer.from(name, 'utf8');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6); // UTF-8
  local.writeUInt16LE(useDeflate ? 8 : 0, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  chunks.push(local, nameBuf, body);

  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0);
  cen.writeUInt16LE(20, 4);
  cen.writeUInt16LE(20, 6);
  cen.writeUInt16LE(0x0800, 8);
  cen.writeUInt16LE(useDeflate ? 8 : 0, 10);
  cen.writeUInt32LE(crc, 16);
  cen.writeUInt32LE(body.length, 20);
  cen.writeUInt32LE(data.length, 24);
  cen.writeUInt16LE(nameBuf.length, 28);
  cen.writeUInt32LE(offset, 42);
  central.push(cen, nameBuf);
  offset += local.length + nameBuf.length + body.length;
}
const centralBuf = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralBuf.length, 12);
end.writeUInt32LE(offset, 16);
const zip = Buffer.concat([...chunks, centralBuf, end]);

const otaDir = join(dist, 'ota');
mkdirSync(otaDir, { recursive: true });
const zipName = `bundle-${version}.zip`;
writeFileSync(join(otaDir, zipName), zip);
const checksum = createHash('sha256').update(zip).digest('hex');
const latest = {
  version,
  appVersion: release.appVersion,
  ...(release.releaseDate ? { releaseDate: release.releaseDate } : {}),
  changelog: release.changelog,
  url: `${baseUrl}/${zipName}`,
  checksum,
  builtAt: new Date().toISOString(),
};
writeFileSync(join(otaDir, 'latest.json'), JSON.stringify(latest, null, 2) + '\n');
console.log(`[ota] ${zipName} ${(zip.length / 1024).toFixed(0)} KB, ${files.length} archivos, version ${version}, app ${release.appVersion}, ${release.changelog.length} notas`);
