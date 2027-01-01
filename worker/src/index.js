// DotaScope push checker — Cloudflare Worker (cron cada 1 minuto).
// Misma lógica que scripts/push-check.mjs: lee dispositivos de Firestore,
// revisa OpenDota por jugador y manda FCM (partida nueva / análisis listo /
// cambio de rango). Estado por jugador en KV (binding PUSH_STATE).
// Secreto requerido: FIREBASE_SERVICE_ACCOUNT (JSON completo de la cuenta
// ADMIN_TOKEN protege POST /run y POST /test (Bearer). Sin él, 401.
// de servicio). STEAM_API_KEY (gratuita) = fuente principal de partidas;
// sin ella se usa OpenDota (limitado por IP). Fallback: STEAM_ACCOUNT_ID + FCM_TOKENS.

const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlStr = (s) => b64url(new TextEncoder().encode(s));

function parseServiceAccount(raw) {
  if (!raw) return {};
  let value = raw.trim();
  // Dashboard pastes sometimes wrap/escape the JSON (quoted string, \n literals).
  for (let i = 0; i < 3; i++) {
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed === 'string') { value = parsed.trim(); continue; }
      if (parsed && typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      return parsed || {};
    } catch {
      // Try unescaping a JSON string pasted without proper quoting.
      const unescaped = value.replace(/\\"/g, '"').replace(/\\n/g, '\n');
      if (unescaped !== value) { value = unescaped; continue; }
      // Last resort: phone pastes often truncate/mangle JSON. Extract fields.
      const field = (name) => {
        const m = value.match(new RegExp(`"${name}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`));
        if (!m) return null;
        try { return JSON.parse(`"${m[1]}"`); } catch { return m[1].replace(/\\n/g, '\n'); }
      };
      const extracted = {
        project_id: field('project_id'),
        client_email: field('client_email'),
        private_key: field('private_key'),
      };
      if (extracted.project_id && extracted.client_email && extracted.private_key) return extracted;
      const missing = Object.entries(extracted).filter(([, v]) => !v).map(([k]) => k).join(', ');
      throw new Error(`FIREBASE_SERVICE_ACCOUNT no es JSON válido (faltan: ${missing || 'formato'})`);
    }
  }
  throw new Error('FIREBASE_SERVICE_ACCOUNT no es JSON válido');
}

function safeError(err) {
  // Never echo secret material; keep only a short diagnostic.
  return String(err?.message || err || 'error desconocido')
    .replace(/-----BEGIN[\s\S]*?-----END[^-]*-----/g, '[redacted]')
    .replace(/"private_key"\s*:\s*"[^"]*"/g, '"private_key":"[redacted]"')
    .slice(0, 500);
}

async function importKey(pem) {
  const normalized = String(pem).replace(/\\n/g, '\n');
  const body = normalized.replace(/-----BEGIN PRIVATE KEY-----/, '').replace(/-----END PRIVATE KEY-----/, '').replace(/[^A-Za-z0-9+/=]/g, '');
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}

const oauthCache = new Map(); // scope -> {token, exp} reutilizado en el isolate
async function getAccessToken(sa, scope) {
  const cached = oauthCache.get(scope);
  if (cached && cached.exp - 60 > Date.now() / 1000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64urlStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64urlStr(JSON.stringify({
    iss: sa.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }))}`;
  const key = await importKey(sa.private_key);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  });
  if (!res.ok) throw new Error(`OAuth ${res.status}: ${await res.text()}`);
  const data = await res.json();
  oauthCache.set(scope, { token: data.access_token, exp: now + (data.expires_in || 3600) });
  return data.access_token;
}

async function listDevices(sa, token) {
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;
  const devices = [];
  let pageToken = '';
  do {
    const res = await fetch(`${base}/devices?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
      { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Firestore ${res.status}: ${await res.text()}`);
    const data = await res.json();
    for (const doc of data.documents || []) {
      const t = doc.fields?.token?.stringValue;
      const steamId = Number(doc.fields?.steamId?.integerValue ?? doc.fields?.steamId?.stringValue);
      const updatedAt = Date.parse(doc.fields?.updatedAt?.timestampValue || doc.updateTime || '') || 0;
      const channelId = doc.fields?.channelId?.stringValue;
      const dailyRecommendation = doc.fields?.dailyRecommendation?.booleanValue;
      const dailyRecommendationTime = doc.fields?.dailyRecommendationTime?.stringValue;
      if (t && steamId > 0) devices.push({ name: doc.name, token: t, steamId: String(steamId), updatedAt, dailyRecommendation, dailyRecommendationTime, channelId: /^[a-z0-9_]{3,64}$/.test(channelId || '') ? channelId : 'dotascope_alerts_v4' });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return devices;
}

const diag = { lastSent: null, fcmErrors: [], cleanedTokens: 0 };
/** Un dispositivo por token: gana el registro más reciente (canal vigente). */
export function dedupeDevicesByToken(devices) {
  const sorted = [...devices].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const byToken = new Map();
  for (const d of sorted) if (!byToken.has(d.token)) byToken.set(d.token, d);
  return [...byToken.values()];
}
/**
 * Notificación Android del payload FCM. SIN click_action a propósito:
 * 'FCM_PLUGIN_ACTIVITY' es la acción del plugin Cordova; en Capacitor
 * ninguna activity la declaraba y el tap no resolvía a nada (ni abría la
 * app, reportado 2027-01-01). Sin click_action, FCM abre la activity
 * launcher y copia data a los extras, donde NotificationTapPlugin y el
 * listener JS ya capturan matchId/accountId/route.
 */
export function buildFcmAndroidNotification(device, data) {
  return { icon: 'ic_stat_icon', color: '#D6AD55', channel_id: device.channelId || 'dotascope_alerts_v4',
    tag: data.tag || 'dotascope', ...(device.channelId && device.channelId !== 'dotascope_alerts_v4' ? {} : { sound: 'dotascope_marimba' }),
    default_vibrate_timings: true, visibility: 'PUBLIC' };
}
async function sendPush(sa, token, devices, title, body, data, fsToken = null, allDevices = devices) {
  const uniqueDevices = dedupeDevicesByToken(devices);
  for (const device of uniqueDevices) {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: {
        token: device.token,
        notification: { title, body },
        data,
        android: { priority: 'high', ttl: '86400s', collapse_key: data.tag || 'dotascope',
          notification: buildFcmAndroidNotification(device, data) },
      } }),
    });
    if (res.ok) {
      diag.lastSent = { at: new Date().toISOString(), tag: data.tag || null, title };
    } else {
      const text = await res.text();
      console.log(`FCM ${res.status}`, text.slice(0, 300));
      diag.fcmErrors.push({ at: new Date().toISOString(), status: res.status, tag: data.tag || null, error: text.slice(0, 300) });
      // INVALID_ARGUMENT puede ser payload, no token muerto: solo borrar UNREGISTERED.
      // Borrar TODOS los documentos con ese token (duplicados por perfil) y con
      // el token OAuth de Firestore: el de mensajería no tiene permiso datastore.
      if (/UNREGISTERED/.test(text) && fsToken) {
        for (const dup of allDevices.filter((d) => d.token === device.token && d.name)) {
          const del = await fetch(`https://firestore.googleapis.com/v1/${dup.name}`,
            { method: 'DELETE', headers: { Authorization: `Bearer ${fsToken}` } }).catch(() => null);
          if (del?.ok) diag.cleanedTokens++;
        }
      }
    }
  }
}


const HERO_NAMES = {"1":"Anti-Mage","2":"Axe","3":"Bane","4":"Bloodseeker","5":"Crystal Maiden","6":"Drow Ranger","7":"Earthshaker","8":"Juggernaut","9":"Mirana","10":"Morphling","11":"Shadow Fiend","12":"Phantom Lancer","13":"Puck","14":"Pudge","15":"Razor","16":"Sand King","17":"Storm Spirit","18":"Sven","19":"Tiny","20":"Vengeful Spirit","21":"Windranger","22":"Zeus","23":"Kunkka","25":"Lina","26":"Lion","27":"Shadow Shaman","28":"Slardar","29":"Tidehunter","30":"Witch Doctor","31":"Lich","32":"Riki","33":"Enigma","34":"Tinker","35":"Sniper","36":"Necrophos","37":"Warlock","38":"Beastmaster","39":"Queen of Pain","40":"Venomancer","41":"Faceless Void","42":"Wraith King","43":"Death Prophet","44":"Phantom Assassin","45":"Pugna","46":"Templar Assassin","47":"Viper","48":"Luna","49":"Dragon Knight","50":"Dazzle","51":"Clockwerk","52":"Leshrac","53":"Nature's Prophet","54":"Lifestealer","55":"Dark Seer","56":"Clinkz","57":"Omniknight","58":"Enchantress","59":"Huskar","60":"Night Stalker","61":"Broodmother","62":"Bounty Hunter","63":"Weaver","64":"Jakiro","65":"Batrider","66":"Chen","67":"Spectre","68":"Ancient Apparition","69":"Doom","70":"Ursa","71":"Spirit Breaker","72":"Gyrocopter","73":"Alchemist","74":"Invoker","75":"Silencer","76":"Outworld Destroyer","77":"Lycan","78":"Brewmaster","79":"Shadow Demon","80":"Lone Druid","81":"Chaos Knight","82":"Meepo","83":"Treant Protector","84":"Ogre Magi","85":"Undying","86":"Rubick","87":"Disruptor","88":"Nyx Assassin","89":"Naga Siren","90":"Keeper of the Light","91":"Io","92":"Visage","93":"Slark","94":"Medusa","95":"Troll Warlord","96":"Centaur Warrunner","97":"Magnus","98":"Timbersaw","99":"Bristleback","100":"Tusk","101":"Skywrath Mage","102":"Abaddon","103":"Elder Titan","104":"Legion Commander","105":"Techies","106":"Ember Spirit","107":"Earth Spirit","108":"Underlord","109":"Terrorblade","110":"Phoenix","111":"Oracle","112":"Winter Wyvern","113":"Arc Warden","114":"Monkey King","119":"Dark Willow","120":"Pangolier","121":"Grimstroke","123":"Hoodwink","126":"Void Spirit","128":"Snapfire","129":"Mars","131":"Ringmaster","135":"Dawnbreaker","136":"Marci","137":"Primal Beast","138":"Muerta","145":"Kez","155":"Largo"};
export function heroName(id) { return HERO_NAMES[String(id)] || `Héroe #${id}`; }
export function formatMatchTime(startTimeSec) {
  if (!startTimeSec) return '';
  return new Intl.DateTimeFormat('es', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(startTimeSec * 1000));
}
export function hasMatchStats(m) {
  return [m?.kills, m?.deaths, m?.assists].every((v) => Number.isFinite(v)) && typeof m?.radiant_win === 'boolean';
}
export function matchBody(playerName, m, suffix) {
  const won = (m.player_slot < 128) === m.radiant_win;
  const kda = [m.kills, m.deaths, m.assists].every((v) => Number.isFinite(v))
    ? `K/D/A ${m.kills}/${m.deaths}/${m.assists}` : '';
  const parts = [playerName, heroName(m.hero_id), kda,
    typeof m.radiant_win !== 'boolean' ? '' : (won ? 'Victoria' : 'Derrota'), formatMatchTime(m.start_time)].filter(Boolean);
  return `${parts.join(' · ')} · ${suffix}`;
}
// Si Steam aún no da el detalle (KDA/resultado) de la partida nueva, el aviso
// se difiere: completitud primero. Ventana por tiempo (60 min) con backoff
// de detalle (cada minuto al principio, luego cada 5) y fallback a OpenDota
// para esa partida concreta. Solo tras agotar la ventana se avisa limpio,
// sin placeholders, antes que perder el aviso. (30/12: XTM/Chaos Knight
// salió sin KDA a los ~14 min porque el tope era 10 intentos y nunca se
// intentó OpenDota, que sí tenía el detalle completo.)
export const MAX_DETAIL_ATTEMPTS = 10; // compat: intentos cada minuto antes del backoff
export const DETAIL_WINDOW_MS = 60 * 60 * 1000;
export function planNewMatchAlert(prev, latest, now = Date.now()) {
  // Marca de agua del servidor: una partida en o por debajo de la ya
  // notificada nunca alerta, aunque el historial de Steam venga atrasado
  // o el estado vaya adelantado (antes: !== dejaba pasar una menor).
  if (!latest || !prev?.lastMatchId || latest.match_id <= prev.lastMatchId) return { action: 'none', attempts: 0, pendingSince: null };
  const samePending = prev.pendingMatchId === latest.match_id;
  const attempts = samePending ? (prev.pendingAttempts || 0) : 0;
  const pendingSince = samePending && prev.pendingSince ? prev.pendingSince : now;
  if (!hasMatchStats(latest) && now - pendingSince < DETAIL_WINDOW_MS)
    return { action: 'defer', attempts: attempts + 1, pendingSince };
  return { action: 'alert', attempts, pendingSince: null };
}
/** Backoff del detalle: cada minuto los primeros intentos, luego cada 5. */
export function shouldFetchMatchDetail(prev, matchId) {
  const attempts = prev?.pendingMatchId === matchId ? (prev.pendingAttempts || 0) : 0;
  return attempts < MAX_DETAIL_ATTEMPTS || attempts % 5 === 0;
}
/** OpenDota solo para la partida pendiente y espaciado: cuota compartida. */
export function shouldTryOpenDotaFallback(prev, latest) {
  if (!latest || prev?.pendingMatchId !== latest.match_id) return false;
  const attempts = prev.pendingAttempts || 0;
  return attempts >= 3 && (attempts === 3 || attempts % 5 === 0);
}
/** Fusiona KDA/resultado de OpenDota recentMatches en la partida pendiente. */
export function mergeOpenDotaStats(latest, odMatches) {
  const od = (odMatches || []).find((m) => Number(m.match_id) === Number(latest.match_id));
  if (!od) return false;
  for (const k of ['kills', 'deaths', 'assists', 'radiant_win', 'player_slot', 'hero_id', 'duration', 'game_mode'])
    if (od[k] !== undefined && od[k] !== null) latest[k] = od[k];
  return hasMatchStats(latest);
}

// Steam Web API (clave gratuita): fuente principal de partidas nuevas.
// OpenDota limita por IP compartida de Cloudflare (429); Steam limita por clave.
export async function fetchSteam(env, accountId, prev) {
  const key = env.STEAM_API_KEY;
  const histRes = await fetch(`https://api.steampowered.com/IDOTA2Match_570/GetMatchHistory/v1/?key=${encodeURIComponent(key)}&account_id=${accountId}&matches_requested=10`);
  if (!histRes.ok) throw new Error(`Steam history=${histRes.status}`);
  const hist = (await histRes.json())?.result;
  if (hist?.status !== 1) throw new Error(`Steam history status=${hist?.status} ${hist?.statusDetail || ''}`);
  const raw = hist.matches || [];
  const matches = [];
  let detailError = null;
  // Detalle solo para la partida que se va a avisar: la pendiente o la
  // primera nueva no-Circo. Antes era el primer elemento crudo: si era
  // Circo u otra, la pendiente nunca recibía detalle.
  const targetId = prev?.pendingMatchId
    ?? raw.find((rm) => rm.lobby_type !== 12 && prev?.lastMatchId && rm.match_id > prev.lastMatchId)?.match_id
    ?? null;
  for (const rm of raw.slice(0, 10)) {
    const me = (rm.players || []).find((pl) => String(pl.account_id) === String(accountId));
    const base = { match_id: rm.match_id, start_time: rm.start_time, lobby_type: rm.lobby_type,
      player_slot: me?.player_slot ?? 0, hero_id: me?.hero_id ?? 0 };
    if (prev?.baselineAt && prev.lastMatchId && rm.match_id === targetId && shouldFetchMatchDetail(prev, rm.match_id)) {
      try {
        const dRes = await fetch(`https://api.steampowered.com/IDOTA2Match_570/GetMatchDetails/v1/?key=${encodeURIComponent(key)}&match_id=${rm.match_id}`);
        if (!dRes.ok) {
          detailError = `steam_detail_http_${dRes.status}`;
        } else {
          const d = (await dRes.json())?.result || {};
          if (!Array.isArray(d.players) || !d.players.length) {
            detailError = 'steam_detail_empty';
          } else {
            // account_id puede venir anonimizado: fallback por player_slot
            // (único en la partida), reforzado con el héroe del historial.
            const dm = d.players.find((pl) => String(pl.account_id) === String(accountId))
              || d.players.find((pl) => pl.player_slot === base.player_slot && pl.hero_id === base.hero_id)
              || d.players.find((pl) => pl.player_slot === base.player_slot)
              || null;
            Object.assign(base, { duration: d.duration, game_mode: d.game_mode, radiant_win: d.radiant_win });
            if (dm) Object.assign(base, { kills: dm.kills, deaths: dm.deaths, assists: dm.assists,
              hero_id: dm.hero_id ?? base.hero_id, player_slot: dm.player_slot ?? base.player_slot });
            else detailError = 'steam_detail_player_not_found';
          }
        }
      } catch (err) {
        detailError = `steam_detail_error:${String(err?.message || err).slice(0, 80)}`;
      }
    }
    matches.push(base);
  }
  let playerName = prev?.playerName || null;
  if (!playerName || /^ID /.test(playerName)) {
    const steam64 = (BigInt(accountId) + 76561197960265728n).toString();
    const sRes = await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(key)}&steamids=${steam64}`);
    if (sRes.ok) playerName = (await sRes.json())?.response?.players?.[0]?.personaname || playerName;
  }
  return { matches, playerName: playerName || `ID ${accountId}`, rankTier: prev?.rankTier ?? null, source: 'steam', detailError };
}

async function fetchOpenDota(env, accountId, prev) {
  const odHeaders = { headers: { 'User-Agent': 'DotaScope-Push/1.8 (+https://best-87.github.io/dota-scope/)', Accept: 'application/json' } };
  const apiKey = env?.OPENDOTA_API_KEY ? `?api_key=${encodeURIComponent(env.OPENDOTA_API_KEY)}` : '';
  const matchesRes = await fetch(`https://api.opendota.com/api/players/${accountId}/recentMatches${apiKey}`, odHeaders);
  if (!matchesRes.ok) {
    const err = new Error(`OpenDota matches=${matchesRes.status}`);
    err.retryAfterSec = Number(matchesRes.headers.get('retry-after')) || 0;
    throw err;
  }
  const list = await matchesRes.json();
  let player = null;
  if (!prev?._rankAt || Date.now() - prev._rankAt > 30 * 60 * 1000) {
    const playerRes = await fetch(`https://api.opendota.com/api/players/${accountId}${apiKey}`, odHeaders);
    if (playerRes.ok) player = await playerRes.json();
  }
  return { matches: Array.isArray(list) ? list : [], player,
    playerName: player?.profile?.personaname || prev?.playerName || `ID ${accountId}`,
    rankTier: player?.rank_tier ?? prev?.rankTier ?? null, source: 'opendota' };
}

// Recomendación diaria (app cerrada): misma señal que la app, una vez al día
// a la hora elegida (America/Sao_Paulo), solo si hay señal útil.
export function saoPauloParts(now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return { dateKey: `${parts.year}-${parts.month}-${parts.day}`, minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute) };
}
export function dailyDue(now, time, lastSentKey) {
  const { dateKey, minutes } = saoPauloParts(now);
  if (lastSentKey === dateKey) return false;
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(time || '18:00'));
  const target = m ? Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]) : 18 * 60;
  return minutes >= target;
}
export function buildDailyRecommendation(matches, nowSec = Math.floor(Date.now() / 1000)) {
  const clean = (matches || []).filter((m) => m && m.hero_id > 0 && m.game_mode !== 19 && m.lobby_type !== 12 && m.radiant_win !== undefined)
    .sort((a, b) => b.start_time - a.start_time);
  if (clean.length < 3) return null;
  const won = (m) => (m.player_slot < 128) === m.radiant_win;
  const byHero = new Map();
  for (const m of clean.filter((x) => nowSec - x.start_time <= 30 * 86400)) {
    const e = byHero.get(m.hero_id) || { games: 0, wins: 0, recent: [] };
    e.games++; if (won(m)) e.wins++; e.recent.push(won(m)); byHero.set(m.hero_id, e);
  }
  for (const [heroId, e] of byHero) {
    const last = clean.find((m) => m.hero_id === heroId);
    if (!last || nowSec - last.start_time > 7 * 86400) continue;
    let streak = 0; for (const w of e.recent) { if (!w) streak++; else break; }
    if (streak >= 3) return { kind: 'avoid_hero', heroId, body: `Evita ${heroName(heroId)} hoy: ${streak} derrotas seguidas con ese héroe. Toca para ver tus Picks de Hoy.` };
  }
  // Héroe caliente: sin señal en 30 días se busca más atrás (90/180/todo).
  for (const windowDays of [30, 90, 180, null]) {
    const inWindow = windowDays === null ? clean : clean.filter((x) => nowSec - x.start_time <= windowDays * 86400);
    const stats = new Map();
    for (const m of inWindow) {
      const e = stats.get(m.hero_id) || { games: 0, wins: 0 };
      e.games++; if (won(m)) e.wins++; stats.set(m.hero_id, e);
    }
    let best = null;
    for (const [heroId, e] of stats) {
      if (e.games < 5) continue;
      const wr = Math.round((e.wins / e.games) * 100);
      if (wr >= 65 && (!best || wr > best.wr)) best = { heroId, games: e.games, wr };
    }
    if (best) {
      const period = windowDays === null ? 'todo tu historial' : `${windowDays} días`;
      return { kind: 'hot_hero', heroId: best.heroId, body: `Hoy juega ${heroName(best.heroId)}: vas ${best.wr}% en ${best.games} partidas (${period}). Toca para ver tus Picks de Hoy.` };
    }
  }
  let streak = 0; const firstWon = won(clean[0]);
  for (const m of clean) { if (won(m) === firstWon) streak++; else break; }
  if (!firstWon && streak >= 3 && nowSec - clean[0].start_time <= 3 * 86400)
    return { kind: 'losing_streak', heroId: null, body: `Llevas ${streak} derrotas seguidas. Hoy mejor un héroe cómodo de tu pool. Toca para ver tus Picks de Hoy.` };
  if (firstWon && streak >= 4 && nowSec - clean[0].start_time <= 3 * 86400)
    return { kind: 'hot_streak', heroId: null, body: `¡${streak} victorias seguidas! Sigue con tus Picks de Hoy. Toca para verlos.` };
  return null;
}

export async function checkAccount(sa, token, accountId, devices, prev, env, fsToken = null, allDevices = devices) {
  let fetched;
  try {
    fetched = env?.STEAM_API_KEY ? await fetchSteam(env, accountId, prev) : await fetchOpenDota(env, accountId, prev);
  } catch (err) {
    if (env?.STEAM_API_KEY) {
      try { fetched = await fetchOpenDota(env, accountId, prev); }
      catch { return { ...(prev || {}), _error: safeError(err), _source: 'steam' }; }
    } else {
      return { ...(prev || {}), _error: safeError(err), _retryAfterSec: err.retryAfterSec || 0, _source: 'opendota' };
    }
  }
  const { player, playerName, rankTier, source } = fetched;
  const list = fetched.matches;
  let detailError = fetched.detailError || null;
  // Fallback OpenDota para la partida pendiente: Steam responde el historial
  // pero no el detalle; OpenDota recentMatches ya trae KDA/resultado.
  const pendingLatest = list.filter((m) => m.game_mode !== 19 && m.lobby_type !== 12)[0] ?? null;
  if (source === 'steam' && pendingLatest && !hasMatchStats(pendingLatest) && shouldTryOpenDotaFallback(prev, pendingLatest)) {
    try {
      const od = await fetchOpenDota(env, accountId, { ...prev, _rankAt: Date.now() });
      if (mergeOpenDotaStats(pendingLatest, od.matches)) detailError = null;
      else detailError = `${detailError || 'steam_detail_missing'}+opendota_sin_stats`;
    } catch (err) {
      detailError = `${detailError || 'steam_detail_missing'}+opendota_${safeError(err).slice(0, 60)}`;
    }
  }
  const matches = list.filter((m) => m.game_mode !== 19 && m.lobby_type !== 12);
  const latest = matches[0] ?? null;
  // Steam no indica parseo: conservar el estado conocido de OpenDota.
  const parsedIds = source === 'steam' ? (prev?.knownParsed || []) : matches.slice(0, 10).filter((m) => m.version > 0).map((m) => m.match_id);
  const unparsedIds = source === 'steam' ? (prev?.knownUnparsed || []) : matches.slice(0, 10).filter((m) => !(m.version > 0)).map((m) => m.match_id);
  const next = { lastMatchId: Math.max(prev?.lastMatchId ?? 0, latest?.match_id ?? 0) || null, rankTier, knownParsed: parsedIds, knownUnparsed: unparsedIds,
    baselineAt: prev?.baselineAt || Date.now(), playerName, _rankAt: player ? Date.now() : (prev?._rankAt || 0),
    pendingMatchId: prev?.pendingMatchId ?? null, pendingAttempts: prev?.pendingAttempts || 0,
    pendingSince: prev?.pendingSince ?? null, pendingDetailError: detailError };
  // Sin línea base sembrada (p. ej. OpenDota 429 en los primeros chequeos):
  // sembrar en silencio. Nunca avisar partidas históricas.
  if (!prev?.baselineAt) return { ...next, _baseline: true };
  const fresh = (m) => { const ended = ((m.start_time || 0) + (m.duration || 0)) * 1000;
    return ended > 0 && Date.now() - ended < 24 * 60 * 60 * 1000; };
  const alerts = [];
  const plan = latest && fresh(latest) ? planNewMatchAlert(prev, latest) : { action: 'none', attempts: 0 };
  if (plan.action === 'defer') {
    // No avanzar lastMatchId: la próxima corrida reintenta GetMatchDetails.
    return { ...next, lastMatchId: prev.lastMatchId, pendingMatchId: latest.match_id,
      pendingAttempts: plan.attempts, pendingSince: plan.pendingSince, _alerts: [], _source: source };
  }
  if (plan.action === 'alert') {
    next.pendingMatchId = null; next.pendingAttempts = 0; next.pendingSince = null;
    const won = (latest.player_slot < 128) === latest.radiant_win;
    const title = typeof latest.radiant_win !== 'boolean' ? '⚔️ Partida finalizada'
      : won ? '⚔️ ¡Victoria registrada!' : '⚔️ Derrota registrada';
    alerts.push({ title,
      body: matchBody(playerName, latest, 'Toca para ver el análisis.'),
      data: { tag: `new_match_${latest.match_id}`, profileName: playerName, matchId: String(latest.match_id), accountId: String(accountId), route: `/match/${latest.match_id}` } });
  }
  if (prev.knownParsed) {
    for (const m of matches.slice(0, 10)) {
      // Transición sin-parsear -> parseada (incluye parseo manual de partida
      // vieja): avisar siempre. Solo lo nunca visto exige frescura 24h.
      const wasUnparsed = (prev.knownUnparsed || []).includes(m.match_id);
      if (m.version > 0 && (wasUnparsed || fresh(m)) && !prev.knownParsed.includes(m.match_id)) {
        alerts.push({ title: '🔬 ¡Análisis listo!', body: matchBody(playerName, m, 'Análisis listo. Toca para verla.'),
          data: { tag: `parsed_${m.match_id}`, profileName: playerName, matchId: String(m.match_id), accountId: String(accountId), route: `/match/${m.match_id}` } });
      }
    }
  }
  if (rankTier && prev.rankTier && rankTier !== prev.rankTier) {
    alerts.push({ title: '🏅 ¡Cambio de rango!', body: `La medalla de ${playerName} cambió. Toca para ver su perfil.`,
      data: { tag: `rank_change_${rankTier}`, profileName: playerName, accountId: String(accountId), route: `/profile/${accountId}` } });
  }
  for (const a of [...new Map(alerts.map((x) => [x.data.tag, x])).values()]) await sendPush(sa, token, devices, a.title, a.body, a.data, fsToken, allDevices);
  return { ...next, _alerts: alerts.map((a) => a.data.tag), _source: source };
}

async function run(env) {
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  if (!sa.project_id || !sa.client_email || !sa.private_key) {
    console.log('Falta FIREBASE_SERVICE_ACCOUNT'); return { ok: false, reason: 'sin credenciales' };
  }
  const byAccount = new Map();
  let firestoreError = null;
  let deviceCount = 0;
  let fsToken = null;
  let allDevices = [];
  try {
    fsToken = await getAccessToken(sa, 'https://www.googleapis.com/auth/datastore');
    const all = await listDevices(sa, fsToken);
    allDevices = all;
    // Limpieza: mismo token registrado para varios perfiles (antes, ver un
    // perfil ajeno registraba el dispositivo) -> queda el más reciente.
    // Registros abandonados (>14 días sin actualizar) se borran.
    // Varios perfiles por dispositivo están permitidos (amigos): solo se
    // limpian registros abandonados, nunca por compartir token.
    const byToken = new Map(all.map((d) => [`${d.token}:${d.steamId}`, d]));
    for (const d of all) {
      const stale = d.updatedAt && Date.now() - d.updatedAt > 14 * 24 * 60 * 60 * 1000;
      if (stale && d.name) {
        await fetch(`https://firestore.googleapis.com/v1/${d.name}`,
          { method: 'DELETE', headers: { Authorization: `Bearer ${fsToken}` } }).catch(() => {});
      }
    }
    for (const d of byToken.values()) {
      if (d.updatedAt && Date.now() - d.updatedAt > 14 * 24 * 60 * 60 * 1000) continue;
      deviceCount++;
      if (!byAccount.has(d.steamId)) byAccount.set(d.steamId, []);
      byAccount.get(d.steamId).push(d);
    }
  } catch (err) { firestoreError = safeError(err); console.log('Firestore no disponible:', firestoreError); }
  if (byAccount.size === 0 && env.STEAM_ACCOUNT_ID && env.FCM_TOKENS) {
    byAccount.set(String(env.STEAM_ACCOUNT_ID),
      env.FCM_TOKENS.split(',').map((t) => t.trim()).filter(Boolean).map((token) => ({ name: null, token })));
  }
  if (byAccount.size === 0) return { ok: true, devices: deviceCount, ...(firestoreError ? { firestoreError } : {}) };
  const token = await getAccessToken(sa, 'https://www.googleapis.com/auth/firebase.messaging');
  const rawState = (await env.PUSH_STATE.get('state')) || '{"accounts":{}}';
  const state = JSON.parse(rawState);
  const rawDiag = (await env.PUSH_STATE.get('diag')) || '{}';
  const prevDiagEarly = JSON.parse(rawDiag);
  if (!env.STEAM_API_KEY && Date.now() < (prevDiagEarly.gateUntil || 0)) { // con clave Steam el gate de OpenDota no aplica
    return { ok: true, players: byAccount.size, devices: deviceCount,
      diagnostics: { ...prevDiagEarly, gatedUntil: new Date(prevDiagEarly.gateUntil).toISOString() } };
  }
  const accountsDiag = {};
  // OpenDota limita por IP y Cloudflare comparte IPs: 1 cuenta por corrida,
  // rotando. Con OPENDOTA_API_KEY el límite es por clave y se revisan todas.
  const entries = [...byAccount.entries()];
  const startIdx = entries.length ? (prevDiagEarly.rrIndex || 0) % entries.length : 0;
  const toCheck = (env.STEAM_API_KEY || env.OPENDOTA_API_KEY) ? entries : [entries[startIdx]].filter(Boolean);
  for (const [accountId, devices] of toCheck) {
    try {
      const next = await checkAccount(sa, token, accountId, devices, state.accounts[accountId], env, fsToken, allDevices);
      if (next) {
        const { _alerts, _baseline, _error, _retryAfterSec, _source, ...clean } = next;
        if (!_error || clean.lastMatchId) state.accounts[accountId] = { ...clean, dailyRecSentKey: state.accounts[accountId]?.dailyRecSentKey };
        accountsDiag[accountId] = { lastMatchId: clean.lastMatchId, rankTier: clean.rankTier,
          pendingMatchId: clean.pendingMatchId || null, pendingAttempts: clean.pendingAttempts || 0,
          pendingDetailError: clean.pendingDetailError || null,
          knownParsed: (clean.knownParsed || []).length, knownUnparsed: (clean.knownUnparsed || []).length, baseline: !!_baseline, source: _source || null, alertsSent: _alerts || [], ...(_error ? { error: _error } : {}) };
      }
    } catch (err) { console.log(`Error ${accountId}:`, err.message); accountsDiag[accountId] = { error: safeError(err) }; }
  }
  // Recomendación diaria por FCM (app cerrada): solo perfiles con la
  // preferencia activa registrada, una vez al día a su hora (SP).
  const dailyDiag = {};
  for (const [accountId, devices] of entries) {
    const opted = devices.filter((d) => d.dailyRecommendation === true);
    if (!opted.length) continue;
    const time = opted[0].dailyRecommendationTime || '18:00';
    const lastKey = state.accounts[accountId]?.dailyRecSentKey || null;
    if (!dailyDue(new Date(), time, lastKey)) continue;
    try {
      let matches = [];
      if (env.STEAM_API_KEY) {
        const histRes = await fetch(`https://api.steampowered.com/IDOTA2Match_570/GetMatchHistory/v1/?key=${encodeURIComponent(env.STEAM_API_KEY)}&account_id=${accountId}&matches_requested=50`);
        const hist = histRes.ok ? (await histRes.json())?.result : null;
        for (const rm of (hist?.matches || []).slice(0, 30)) {
          const me = (rm.players || []).find((pl) => String(pl.account_id) === String(accountId));
          if (!me) continue;
          const dRes = await fetch(`https://api.steampowered.com/IDOTA2Match_570/GetMatchDetails/v1/?key=${encodeURIComponent(env.STEAM_API_KEY)}&match_id=${rm.match_id}`);
          if (!dRes.ok) continue;
          const d = (await dRes.json())?.result || {};
          matches.push({ hero_id: me.hero_id, start_time: rm.start_time, player_slot: me.player_slot, radiant_win: d.radiant_win, game_mode: d.game_mode, lobby_type: rm.lobby_type });
        }
      } else {
        const fetched = await fetchOpenDota(env, accountId, state.accounts[accountId]);
        matches = fetched.matches;
      }
      const rec = buildDailyRecommendation(matches);
      const { dateKey } = saoPauloParts(new Date());
      state.accounts[accountId] = { ...(state.accounts[accountId] || {}), dailyRecSentKey: dateKey };
      dailyDiag[accountId] = rec ? rec.kind : 'sin_senal';
      if (rec) {
        const playerName = state.accounts[accountId]?.playerName;
        const body = playerName && !/^ID /.test(playerName) ? `${playerName} · ${rec.body}` : rec.body;
        await sendPush(sa, token, opted, '🎯 Recomendación de DotaScope', body,
          { tag: `daily_recommendation_${dateKey}`, accountId: String(accountId), route: `/profile/${accountId}?picks=1` }, fsToken, allDevices);
      }
    } catch (err) { dailyDiag[accountId] = safeError(err); }
  }
  const prevDiag = prevDiagEarly;
  const had429 = Object.values(accountsDiag).some((a) => /429/.test(a.error || ''));
  const backoffMin = had429 ? Math.min(30, 5 * 2 ** (prevDiag.backoffStreak || 0)) : 0;
  const diagnostics = {
    lastCheck: new Date().toISOString(),
    rrIndex: startIdx + 1,
    backoffStreak: had429 ? (prevDiag.backoffStreak || 0) + 1 : 0,
    apiKeyConfigured: !!env.OPENDOTA_API_KEY, steamKeyConfigured: !!env.STEAM_API_KEY,
    gateUntil: Date.now() + ((had429 && !env.STEAM_API_KEY) ? backoffMin * 60 * 1000 : ((env.STEAM_API_KEY || env.OPENDOTA_API_KEY) ? 60 * 1000 : 3 * 60 * 1000)),
    accounts: accountsDiag,
    dailyRecommendation: dailyDiag,
    lastSent: diag.lastSent || prevDiag.lastSent || null,
    fcmErrors: [...(prevDiag.fcmErrors || []), ...diag.fcmErrors].slice(-5),
  };
  // KV: escribir solo si cambió; diag muestreado (15 min) o ante error/alerta.
  const newState = JSON.stringify(state);
  if (newState !== rawState) await env.PUSH_STATE.put('state', newState);
  const diagDue = had429 || Object.keys(dailyDiag).length > 0 ||
    diagnostics.fcmErrors.length !== (prevDiag.fcmErrors || []).length ||
    Date.now() - Date.parse(prevDiag.lastCheck || 0) > 15 * 60 * 1000;
  if (diagDue) await env.PUSH_STATE.put('diag', JSON.stringify(diagnostics));
  return { ok: true, players: byAccount.size, devices: deviceCount, diagnostics, ...(firestoreError ? { firestoreError } : {}) };
}

// Comparación en tiempo constante del Bearer admin.
export function isAdmin(request, env) {
  const expected = env?.ADMIN_TOKEN || '';
  const got = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!expected || got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env).catch((err) => console.log('run error:', safeError(err))));
  },
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname === '/run' || url.pathname === '/test') {
        if (request.method !== 'POST' || !isAdmin(request, env))
          return Response.json({ ok: false, error: 'no autorizado' }, { status: 401 });
      }
      if (url.pathname === '/run') {
        const r = await run(env);
        // Sin diagnósticos por cuenta hacia fuera.
        return Response.json({ ok: r.ok, players: r.players ?? null, devices: r.devices ?? null });
      }
      if (url.pathname === '/test') {
        // Push de prueba al dispositivo registrado de un Steam ID (máx 1/min).
        const body = await request.json().catch(() => ({}));
        const steamId = String(body.steamId || '');
        if (!steamId) return Response.json({ ok: false, error: 'steamId requerido' }, { status: 400 });
        const last = Number(await env.PUSH_STATE.get(`test:${steamId}`)) || 0;
        if (Date.now() - last < 60000) return Response.json({ ok: false, error: 'espera 1 minuto entre pruebas' }, { status: 429 });
        await env.PUSH_STATE.put(`test:${steamId}`, String(Date.now()));
        const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
        const fsToken = await getAccessToken(sa, 'https://www.googleapis.com/auth/datastore');
        const all = await listDevices(sa, fsToken);
        const devices = dedupeDevicesByToken(all.filter((d) => d.steamId === steamId));
        if (!devices.length) return Response.json({ ok: false, error: 'sin dispositivos para ese Steam ID' });
        const token = await getAccessToken(sa, 'https://www.googleapis.com/auth/firebase.messaging');
        diag.lastSent = null; diag.fcmErrors = []; diag.cleanedTokens = 0;
        await sendPush(sa, token, devices, '🔔 DotaScope — prueba',
          'Si ves esto, las notificaciones funcionan. Toca para abrir tu perfil.',
          { tag: `test_${Date.now()}`, accountId: steamId, route: `/profile/${steamId}` }, fsToken, all);
        return Response.json({ ok: !diag.fcmErrors.length, devices: devices.length,
          cleanedTokens: diag.cleanedTokens, lastSent: diag.lastSent });
      }
      return Response.json({ ok: true, service: 'dotascope-push' });
    } catch (err) {
      console.log('fetch error:', safeError(err));
      return Response.json({ ok: false, error: safeError(err) }, { status: 500 });
    }
  },
};
