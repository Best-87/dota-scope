/**
 * Compartir la tarjeta de Última Partida como imagen (PNG), no como texto
 * con enlace localhost. Canvas sin dependencias; el arte del héroe se carga
 * vía proxy con CORS (el CDN de Valve solo permite dota2.com) y si falla,
 * la tarjeta se dibuja igual sin arte. Enlace siempre público.
 */
export const PUBLIC_BASE_URL = 'https://best-87.github.io/dota-scope/';

export function publicMatchUrl(matchId: number): string {
  return `${PUBLIC_BASE_URL}#/match/${matchId}`;
}

export interface MatchCardData {
  matchId: number;
  heroName: string;
  won: boolean;
  modeLabel: string;
  headline: string;
  summary: string;
  kills: number;
  deaths: number;
  assists: number;
  durationLabel: string;
  gpm?: number | null;
  xpm?: number | null;
  /** MVP/JMV de la partida según detectMatchMvp (matchAnalytics); sin dato, se omite. */
  isMvp?: boolean;
  dateLabel: string;
  heroArtUrl?: string | null;
  profileName?: string | null;
}

function validPerMin(v?: number | null): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

export function shareMatchText(data: MatchCardData): string {
  const farm = [
    validPerMin(data.gpm) ? `GPM ${Math.round(data.gpm)}` : '',
    validPerMin(data.xpm) ? `XPM ${Math.round(data.xpm)}` : '',
  ].filter(Boolean).join(' · ');
  const mvp = data.isMvp ? ' · MVP' : '';
  return `DotaScope — ${data.heroName} (${data.won ? 'Victoria' : 'Derrota'} ${data.kills}/${data.deaths}/${data.assists}${farm ? ` · ${farm}` : ''}${mvp}) en #${data.matchId} ${publicMatchUrl(data.matchId)}`;
}

export type ShareMode = 'native' | 'file' | 'text' | 'download' | 'needs-apk';
export function chooseShareMode(opts: {
  canShareFiles: boolean;
  hasShare: boolean;
}): ShareMode {
  if (opts.canShareFiles) return 'file';
  if (opts.hasShare) return 'text';
  return 'download';
}

/**
 * ¿El error es «el plugin nativo no existe en este APK»? Pasa cuando la OTA
 * nueva corre sobre un APK viejo sin ShareCard: hay que avisar de que hace
 * falta actualizar la app, no copiar texto en silencio.
 */
export function isSharePluginMissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; message?: unknown };
  if (e.code === 'UNIMPLEMENTED' || e.code === 'SHARE_PLUGIN_MISSING') return true;
  const msg = String(e.message || '');
  return /not implemented|unimplemented|plugin.*(not found|not available|missing)|ShareCard/i.test(msg)
    && /not|missing|unimplemented/i.test(msg);
}

export interface NativeShareImageOpts {
  fileName: string;
  text: string;
  title: string;
}

export interface ShareDeps {
  /** true dentro del APK (Capacitor). En nativo manda el plugin ShareCard. */
  native?: boolean;
  /** Abre el selector nativo con la foto (src/native/shareCard.ts). */
  nativeShareImage?: (blob: Blob, opts: NativeShareImageOpts) => Promise<void>;
  copyText?: (text: string) => Promise<void>;
  /** Inyectable para tests; por defecto genera el PNG en canvas. */
  generatePng?: (data: MatchCardData) => Promise<Blob>;
}

/** Líneas de texto de la tarjeta (testeable sin canvas). */
export function matchCardLines(data: MatchCardData): string[] {
  return [
    `ÚLTIMA PARTIDA · ${data.dateLabel}`,
    `${data.won ? 'VICTORIA' : 'DERROTA'}${data.isMvp ? '  ★ MVP' : ''}  ${data.heroName}  ${data.modeLabel}`,
    data.headline,
    data.summary,
    `BAJAS ${data.kills} · MUERTES ${data.deaths} · ASISTENCIAS ${data.assists}${validPerMin(data.gpm) ? ` · GPM ${Math.round(data.gpm)}` : ''}${validPerMin(data.xpm) ? ` · XPM ${Math.round(data.xpm)}` : ''} · DURACIÓN ${data.durationLabel}`,
    `DotaScope · ${publicMatchUrl(data.matchId)}`,
  ].filter(Boolean);
}

type Ctx = CanvasRenderingContext2D;

function wrapText(ctx: Ctx, text: string, maxWidth: number, maxLines: number): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = trial;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Dibuja la tarjeta 1080×1080 (legible en WhatsApp) en el contexto dado. */
export function drawMatchCard(
  ctx: Ctx,
  data: MatchCardData,
  heroArt: CanvasImageSource | null = null,
  size = 1080,
): void {
  const accent = data.won ? '#34d399' : '#fb7185';
  const gold = '#D6AD55';
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, data.won ? '#1a1a12' : '#221210');
  grad.addColorStop(0.55, '#14110c');
  grad.addColorStop(1, '#0d0b09');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = data.won ? 'rgba(214,173,85,0.55)' : 'rgba(244,63,94,0.45)';
  ctx.lineWidth = 3;
  roundRect(ctx, 24, 24, size - 48, size - 48, 36);
  ctx.stroke();

  const left = 72;
  ctx.textBaseline = 'alphabetic';
  // Cabecera
  ctx.fillStyle = '#a8a29e';
  ctx.font = '600 30px system-ui, sans-serif';
  ctx.fillText(`ÚLTIMA PARTIDA · ${data.dateLabel.toUpperCase()}`, left, 110);
  if (data.profileName) {
    ctx.fillStyle = gold;
    ctx.font = '700 30px system-ui, sans-serif';
    const name = data.profileName;
    ctx.fillText(name, size - left - ctx.measureText(name).width, 110);
  }

  // Arte del héroe a la derecha
  if (heroArt) {
    try {
      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.drawImage(heroArt, size - 470, 170, 400, 520);
      ctx.restore();
    } catch {
      // degradación elegante: sin arte
    }
  }

  // Pill resultado + héroe + modo
  const pillText = data.won ? 'VICTORIA' : 'DERROTA';
  ctx.font = '800 30px system-ui, sans-serif';
  const pillW = ctx.measureText(pillText).width + 44;
  ctx.fillStyle = data.won ? 'rgba(16,185,129,0.20)' : 'rgba(244,63,94,0.20)';
  roundRect(ctx, left, 160, pillW, 54, 27);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillText(pillText, left + 22, 197);

  // Distintivo MVP (JMV): pill dorada junto al resultado, solo si lo fue.
  if (data.isMvp) {
    const mvpText = '★ MVP';
    ctx.font = '800 30px system-ui, sans-serif';
    const mvpW = ctx.measureText(mvpText).width + 44;
    const mvpX = left + pillW + 16;
    ctx.fillStyle = 'rgba(214,173,85,0.22)';
    roundRect(ctx, mvpX, 160, mvpW, 54, 27);
    ctx.fill();
    ctx.strokeStyle = 'rgba(214,173,85,0.65)';
    ctx.lineWidth = 2;
    roundRect(ctx, mvpX, 160, mvpW, 54, 27);
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(mvpText, mvpX + 22, 197);
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px system-ui, sans-serif';
  const heroLines = wrapText(ctx, data.heroName, 560, 2);
  heroLines.forEach((line, i) => ctx.fillText(line, left, 285 + i * 60));
  let y = 285 + heroLines.length * 60 + 6;
  ctx.fillStyle = '#d6d3d1';
  ctx.font = '600 32px system-ui, sans-serif';
  ctx.fillText(data.modeLabel, left, y);
  y += 78;

  // Titular y resumen
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 76px system-ui, sans-serif';
  const headLines = wrapText(ctx, data.headline, 600, 2);
  headLines.forEach((line) => {
    ctx.fillText(line, left, y);
    y += 84;
  });
  y += 8;
  ctx.fillStyle = 'rgba(226,232,240,0.92)';
  ctx.font = '400 36px system-ui, sans-serif';
  wrapText(ctx, data.summary, 600, 4).forEach((line) => {
    ctx.fillText(line, left, y);
    y += 48;
  });

  // Stats
  const statsY = size - 250;
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, statsY - 64);
  ctx.lineTo(size - left, statsY - 64);
  ctx.stroke();
  const stats: Array<[string, string, string]> = [
    ['BAJAS', String(data.kills), '#ffffff'],
    ['MUERTES', String(data.deaths), '#fb7185'],
    ['ASISTENCIAS', String(data.assists), '#ffffff'],
    ...(validPerMin(data.gpm) ? [['GPM', String(Math.round(data.gpm)), '#fbbf24'] as [string, string, string]] : []),
    ...(validPerMin(data.xpm) ? [['XPM', String(Math.round(data.xpm)), '#38bdf8'] as [string, string, string]] : []),
    ['DURACIÓN', data.durationLabel, '#f5f5f4'],
  ];
  const colW = (size - left * 2) / stats.length;
  const compact = stats.length > 4;
  stats.forEach(([label, value, color], i) => {
    const x = left + i * colW;
    ctx.fillStyle = '#78716c';
    ctx.font = `700 ${compact ? 22 : 26}px system-ui, sans-serif`;
    ctx.fillText(label, x, statsY);
    ctx.fillStyle = color;
    ctx.font = `900 ${compact ? 52 : 62}px system-ui, sans-serif`;
    ctx.fillText(value, x, statsY + 72);
  });

  // Pie: marca + enlace público
  ctx.fillStyle = gold;
  ctx.font = '900 36px system-ui, sans-serif';
  ctx.fillText('DotaScope', left, size - 72);
  ctx.fillStyle = '#a8a29e';
  ctx.font = '500 28px system-ui, sans-serif';
  const url = publicMatchUrl(data.matchId);
  ctx.fillText(url, left + ctx.measureText('DotaScope  ').width + 40, size - 72);
}

function loadImage(url: string, timeoutMs = 2000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * URL del arte optimizada para la tarjeta: el render se dibuja a 400px de
 * ancho, así que pedir 800px PNG al proxy era descargar ~628 KB para nada;
 * 480px WebP son ~43 KB (medido 2026-12-30) sin pérdida visible.
 */
export function heroArtProxyUrl(url: string): string {
  return `https://images.weserv.nl/?url=${encodeURIComponent(url.replace(/^https?:\/\//, ''))}&w=480&output=webp&q=85`;
}

// Caché del arte por URL: se precarga al mostrar la tarjeta (antes del tap)
// y compartir reutiliza la misma promesa en vez de esperar la red.
const heroArtCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadHeroArt(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  let cached = heroArtCache.get(url);
  if (!cached) {
    // El CDN de Valve solo permite CORS a dota2.com: proxy con CORS abierto
    // y, en paralelo, intento directo; gana el primero que cargue y el
    // timeout corto degrada a tarjeta sin arte en vez de colgar el tap.
    // (Antes eran dos esperas secuenciales de 4,5 s: hasta 9 s.)
    cached = new Promise((resolve) => {
      let settled = false;
      const done = (img: HTMLImageElement | null) => {
        if (settled) return;
        settled = true;
        resolve(img);
      };
      loadImage(heroArtProxyUrl(url)).then((img) => { if (img) done(img); });
      loadImage(url).then((img) => { if (img) done(img); });
      setTimeout(() => done(null), 2000);
    });
    heroArtCache.set(url, cached);
  }
  return cached;
}

/** Precarga el arte del héroe al mostrar la tarjeta, antes de tocar compartir. */
export function preloadMatchCardArt(url?: string | null): void {
  if (url) void loadHeroArt(url);
}

async function renderMatchCardPng(data: MatchCardData): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas no disponible');
  const art = await loadHeroArt(data.heroArtUrl);
  drawMatchCard(ctx, data, art, 1080);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('no se pudo generar la imagen'))),
      'image/png',
    );
  });
}

// PNG pre-generado por contenido de la tarjeta: la UI lo calienta en
// segundo plano al mostrar Última Partida y el tap solo abre el selector.
const cardPngCache = new Map<string, Promise<Blob>>();

function cardCacheKey(data: MatchCardData): string {
  return JSON.stringify(data);
}

export function generateMatchCardPng(data: MatchCardData): Promise<Blob> {
  const key = cardCacheKey(data);
  let cached = cardPngCache.get(key);
  if (!cached) {
    cached = renderMatchCardPng(data);
    cardPngCache.set(key, cached);
    // Un fallo no debe envenenar la caché: el próximo tap reintenta.
    cached.catch(() => cardPngCache.delete(key));
    // Solo importa la tarjeta visible; no acumular PNGs de partidas viejas.
    if (cardPngCache.size > 3) {
      const oldest = cardPngCache.keys().next().value;
      if (oldest && oldest !== key) cardPngCache.delete(oldest);
    }
  }
  return cached;
}

/**
 * Calienta la imagen en segundo plano (arte + canvas + PNG) para que tocar
 * compartir abra el selector casi al instante. Silencioso si falla.
 */
const prewarmScheduled = new Set<string>();

export function prewarmMatchCard(data: MatchCardData): void {
  const key = cardCacheKey(data);
  if (cardPngCache.has(key) || prewarmScheduled.has(key)) return;
  prewarmScheduled.add(key);
  // Fuera del camino crítico de pintado: la tarjeta se ve primero y la
  // imagen se prepara justo después, sin competir con el render.
  setTimeout(() => {
    prewarmScheduled.delete(key);
    void generateMatchCardPng(data).catch(() => { /* el tap reintentará */ });
  }, 350);
}

/**
 * Comparte la tarjeta como imagen.
 * - APK (nativo): plugin ShareCard abre el selector de Android con la foto
 *   (el WebView no expone navigator.share). Si el APK es viejo y no trae el
 *   plugin, devuelve 'needs-apk' tras copiar el texto como último recurso,
 *   para que la UI avise de que hay que actualizar la app.
 * - Web/PC: Web Share con archivo; si no, texto con enlace público; en
 *   último caso descargar el PNG y copiar el texto.
 * Los fallos reales lanzan (la UI muestra feedback); solo la cancelación
 * del usuario (AbortError) es silenciosa, y eso lo decide la UI.
 */
export async function shareMatchCard(data: MatchCardData, deps: ShareDeps = {}): Promise<ShareMode> {
  const text = shareMatchText(data);
  const url = publicMatchUrl(data.matchId);
  const title = `Partida #${data.matchId}`;
  const fileName = `dotascope-partida-${data.matchId}.png`;
  const generate = deps.generatePng || generateMatchCardPng;

  if (deps.native) {
    const blob = await generate(data);
    if (!deps.nativeShareImage) {
      await copyShareText(text, deps);
      return 'needs-apk';
    }
    try {
      await deps.nativeShareImage(blob, { fileName, text, title });
      return 'native';
    } catch (err) {
      if (isSharePluginMissingError(err)) {
        await copyShareText(text, deps);
        return 'needs-apk';
      }
      throw err;
    }
  }

  const blob = await generate(data).catch(() => null);
  const file = blob ? new File([blob], fileName, { type: 'image/png' }) : null;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const canShareFiles = Boolean(
    file && nav?.canShare && nav.canShare({ files: [file] } as ShareData),
  );
  const mode = chooseShareMode({ canShareFiles, hasShare: Boolean(nav?.share) });
  if (mode === 'file' && file && nav?.share) {
    await nav.share({ files: [file], text, title } as ShareData);
    return 'file';
  }
  if (mode === 'text' && nav?.share) {
    await nav.share({ title, text, url });
    return 'text';
  }
  if (blob) {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  }
  await copyShareText(text, deps);
  return 'download';
}

async function copyShareText(text: string, deps: ShareDeps): Promise<void> {
  try {
    if (deps.copyText) {
      await deps.copyText(text);
    } else if (typeof navigator !== 'undefined') {
      await navigator.clipboard?.writeText(text);
    }
  } catch { /* copiar es el último recurso; el modo ya lo declara */ }
}
