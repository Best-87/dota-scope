// DotaScope API — Fase 2 Etapa 1: SOLO datos globales idénticos para todos.
// Worker separado del de push (dotascope-push2), sin secretos, sin KV/D1.
// La caché compartida la da Workers Cache ([cache] enabled en wrangler.toml):
// en HIT este código no se ejecuta; aquí solo se fijan Cache-Control/SWR.
// Respuestas JSON de OpenDota sin transformar. Ante 429/5xx upstream se
// devuelve ese estado con caché negativa corta y el frontend cae a directo.

const UPSTREAM = 'https://api.opendota.com/api';
const UPSTREAM_TIMEOUT_MS = 8_000;

const CONSTANT_NAMES = new Set([
  'heroes', 'items', 'abilities', 'hero_abilities',
  'item_ids', 'patch', 'hero_lore', 'ability_ids',
]);

const TTL = {
  constants: { maxAge: 86_400, swr: 604_800 }, // 24h + SWR 7d
  meta: { maxAge: 21_600, swr: 86_400 },       // 6h + SWR 24h
  negative: { maxAge: 30, swr: 0 },
};

const ALLOWED_ORIGINS = new Set([
  'https://best-87.github.io',
  'https://raw.githack.com',
  'capacitor://localhost',
  'ionic://localhost',
  'http://localhost',
  'https://localhost',
]);

// Freno blando por IP dentro del isolate (aproximado, no global). El binding
// de rate limiting de Workers no está documentado para el plan Free; el freno
// real contra abuso es la allowlist + la caché (un HIT no llega a OpenDota).
const RATE_LIMIT_PER_MIN = 120;
const rateBuckets = new Map();

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const headers = { Vary: 'Origin' };
  if (ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Expose-Headers'] = 'X-DotaScope-Cache, Cf-Cache-Status';
  }
  return headers;
}

/** Devuelve { upstreamPath, ttl, tag } si la ruta está en la allowlist. */
export function matchRoute(pathname) {
  const constMatch = pathname.match(/^\/constants\/([a-z_]+)$/);
  if (constMatch && CONSTANT_NAMES.has(constMatch[1])) {
    return { upstreamPath: pathname, ttl: TTL.constants, tag: 'constants' };
  }
  if (pathname === '/heroStats') {
    return { upstreamPath: pathname, ttl: TTL.meta, tag: 'meta' };
  }
  const heroMatch = pathname.match(/^\/heroes\/(\d{1,4})\/(matchups|itemPopularity)$/);
  if (heroMatch) {
    return { upstreamPath: pathname, ttl: TTL.meta, tag: 'meta' };
  }
  return null;
}

function rateLimited(ip, now = Date.now(), limit = RATE_LIMIT_PER_MIN, windowMs = 60_000) {
  const windowStart = now - windowMs;
  const hits = (rateBuckets.get(ip) || []).filter((t) => t > windowStart);
  hits.push(now);
  rateBuckets.set(ip, hits);
  if (rateBuckets.size > 5_000) rateBuckets.clear();
  return hits.length > limit;
}

export async function handleRequest(request, fetchFn = fetch) {
  const url = new URL(request.url);
  const cors = corsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (url.pathname === '/health') {
    return Response.json(
      { ok: true, service: 'dotascope-api', stage: 'fase2-etapa1-globales' },
      { headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }
  // Proxy del POST /players/{id}/refresh de OpenDota. Demostrado 2026-12-30:
  // OpenDota rechaza ese POST desde el navegador con 403 "Invalid Origin
  // header" (github.io, raw.githack y localhost), pero lo acepta sin Origin
  // (200) y el avatar se actualiza en segundos. Este Worker lo pide del
  // lado servidor, sin Origin, con allowlist de origen y freno por
  // IP+cuenta. No es la Etapa 1 de datos globales: SHARED_GLOBAL_API_BASE
  // sigue vacío y ningún dato personal pasa por caché compartida.
  const refreshMatch = url.pathname.match(/^\/refresh-player\/(\d{1,12})$/);
  if (refreshMatch) {
    if (request.method !== 'POST') {
      return Response.json({ ok: false, error: 'method_not_allowed' },
        { status: 405, headers: { ...cors, 'Cache-Control': 'no-store' } });
    }
    const origin = request.headers.get('Origin') || '';
    if (!ALLOWED_ORIGINS.has(origin)) {
      return Response.json({ ok: false, error: 'origin_not_allowed' },
        { status: 403, headers: { ...cors, 'Cache-Control': 'no-store' } });
    }
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (rateLimited(`${ip}:refresh:${refreshMatch[1]}`, Date.now(), 1, 5 * 60_000)) {
      return Response.json({ ok: false, error: 'rate_limited' },
        { status: 429, headers: { ...cors, 'Cache-Control': 'no-store', 'Retry-After': '300' } });
    }
    let upstream;
    try {
      upstream = await fetchFn(`${UPSTREAM}/players/${refreshMatch[1]}/refresh`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch {
      return Response.json({ ok: false, error: 'upstream_unreachable' },
        { status: 502, headers: { ...cors, 'Cache-Control': 'no-store' } });
    }
    return Response.json(
      { ok: upstream.ok, upstreamStatus: upstream.status },
      { status: upstream.ok ? 200 : 502, headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }
  // Identidad pública de Steam (nombre/foto). Demostrado 2026-12-31: el
  // POST /refresh vía este Worker puede recibir 429 de OpenDota por la
  // cuota de la IP compartida de Cloudflare, y el nombre nuevo de Steam
  // nunca llegaba a la app. Steam no tiene CORS para el navegador, pero
  // del lado servidor su XML público sí se puede leer; sin caché
  // compartida y solo nombre/foto públicos.
  const steamMatch = url.pathname.match(/^\/steam-profile\/(\d{1,12})$/);
  if (steamMatch) {
    if (request.method !== 'GET') {
      return Response.json({ ok: false, error: 'method_not_allowed' },
        { status: 405, headers: { ...cors, 'Cache-Control': 'no-store' } });
    }
    const origin = request.headers.get('Origin') || '';
    if (!ALLOWED_ORIGINS.has(origin)) {
      return Response.json({ ok: false, error: 'origin_not_allowed' },
        { status: 403, headers: { ...cors, 'Cache-Control': 'no-store' } });
    }
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (rateLimited(`${ip}:steam-profile`, Date.now(), 30, 60_000)) {
      return Response.json({ ok: false, error: 'rate_limited' },
        { status: 429, headers: { ...cors, 'Cache-Control': 'no-store', 'Retry-After': '60' } });
    }
    const steam64 = (76561197960265728n + BigInt(steamMatch[1])).toString();
    let upstream;
    try {
      upstream = await fetchFn(`https://steamcommunity.com/profiles/${steam64}/?xml=1`, {
        headers: { Accept: 'text/xml' },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch {
      return Response.json({ ok: false, error: 'upstream_unreachable' },
        { status: 502, headers: { ...cors, 'Cache-Control': 'no-store' } });
    }
    if (!upstream.ok) {
      return Response.json({ ok: false, upstreamStatus: upstream.status },
        { status: 502, headers: { ...cors, 'Cache-Control': 'no-store' } });
    }
    const xml = await upstream.text();
    const pick = (tag) => {
      const m = xml.match(new RegExp(`<${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`));
      return m ? m[1].trim() : '';
    };
    const personaname = pick('steamID');
    if (!personaname) {
      return Response.json({ ok: false, error: 'profile_not_public' },
        { status: 404, headers: { ...cors, 'Cache-Control': 'no-store' } });
    }
    return Response.json(
      { ok: true, accountId: Number(steamMatch[1]), personaname, avatarfull: pick('avatarFull') },
      { headers: { ...cors, 'Cache-Control': 'no-store' } }
    );
  }
  if (request.method !== 'GET') {
    return Response.json({ ok: false, error: 'method_not_allowed' },
      { status: 405, headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  const route = matchRoute(url.pathname);
  if (!route) {
    return Response.json({ ok: false, error: 'not_found' },
      { status: 404, headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (rateLimited(ip)) {
    return Response.json({ ok: false, error: 'rate_limited' },
      { status: 429, headers: { ...cors, 'Cache-Control': 'no-store', 'Retry-After': '60' } });
  }

  // Query normalizada: estos endpoints no necesitan parámetros; se descartan
  // todos para que variantes equivalentes compartan una sola clave de caché.
  const upstreamUrl = `${UPSTREAM}${route.upstreamPath}`;
  let upstream;
  try {
    upstream = await fetchFn(upstreamUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return Response.json({ ok: false, error: 'upstream_unreachable' }, {
      status: 502,
      headers: {
        ...cors,
        'Cache-Control': `public, max-age=${TTL.negative.maxAge}`,
        'X-DotaScope-Cache': 'NEGATIVE',
      },
    });
  }

  if (!upstream.ok) {
    // Caché negativa corta: no martillar OpenDota si está en 429/5xx.
    // Si había una copia stale, Workers Cache la sirve por SWR antes de
    // llegar aquí; si no, el frontend recibe el error y cae a directo.
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: {
        ...cors,
        'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
        'Cache-Control': `public, max-age=${TTL.negative.maxAge}`,
        'X-DotaScope-Cache': 'NEGATIVE',
      },
    });
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      ...cors,
      'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
      'Cache-Control': `public, max-age=${route.ttl.maxAge}, stale-while-revalidate=${route.ttl.swr}`,
      'Cache-Tag': `dotascope-${route.tag}`,
      'X-DotaScope-Cache': 'MISS-UPSTREAM',
    },
  });
}

export default {
  fetch(request) {
    return handleRequest(request);
  },
};
