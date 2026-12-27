// Servidor push DotaScope: corre en GitHub Actions (cron */15).
// Lee los dispositivos registrados en Firestore (colección devices, escritos
// por la APK automáticamente), agrupa por Steam ID, revisa OpenDota por jugador
// y manda FCM HTTP v1 si hay partida nueva, análisis listo o cambio de rango.
// Fallback: si Firestore está vacío/no responde, usa secretos FCM_TOKENS +
// STEAM_ACCOUNT_ID como antes. Estado por jugador en PUSH_STATE_FILE.
import { createSign } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const stateFile = process.env.PUSH_STATE_FILE || '.push-state.json';
const envAccountId = process.env.STEAM_ACCOUNT_ID;
const envTokens = (process.env.FCM_TOKENS || '').split(',').map((t) => t.trim()).filter(Boolean);
function annotate(level, title, message) {
  const esc = (v) => String(v ?? '').replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  console.log(`::${level} title=${esc(title)}::${esc(message)}`);
}

let serviceAccount = {};
try {
  serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
} catch (err) {
  annotate('error', 'Push check: FIREBASE_SERVICE_ACCOUNT inválido', err.message);
  process.exit(0);
}

if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
  annotate('warning', 'Push check sin credenciales Firebase', 'Falta FIREBASE_SERVICE_ACCOUNT completo; nada que hacer.');
  process.exit(0);
}

async function getAccessToken(scope) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(JSON.stringify({
    iss: serviceAccount.client_email,
    scope,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const jwt = `${header}.${claim}.${signer.sign(serviceAccount.private_key, 'base64url')}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!res.ok) throw new Error(`OAuth ${res.status}: ${await res.text()}`);
  return (await res.json()).access_token;
}

const firestoreBase =
  `https://firestore.googleapis.com/v1/projects/${serviceAccount.project_id}` +
  '/databases/(default)/documents';

/** Dispositivos de Firestore: [{name, token, steamId}] */
async function listDevices(accessToken) {
  const devices = [];
  let pageToken = '';
  do {
    const url = `${firestoreBase}/devices?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new Error(`Firestore list ${res.status}: ${await res.text()}`);
    const data = await res.json();
    for (const doc of data.documents || []) {
      const token = doc.fields?.token?.stringValue;
      const steamId = Number(doc.fields?.steamId?.integerValue ?? doc.fields?.steamId?.stringValue);
      if (token && Number.isFinite(steamId) && steamId > 0) {
        const channelId = doc.fields?.channelId?.stringValue;
        devices.push({ name: doc.name, token, steamId: String(steamId), updatedAt: Date.parse(doc.fields?.updatedAt?.timestampValue || doc.updateTime || '') || 0, channelId: /^[a-z0-9_]{3,64}$/.test(channelId || '') ? channelId : 'dotascope_alerts_v4' });
      }
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return devices;
}

async function deleteDevice(accessToken, name) {
  await fetch(`https://firestore.googleapis.com/v1/${name}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  }).catch(() => {});
}

/** Envía a los tokens de un jugador; limpia de Firestore los tokens muertos. */
async function sendPush(accessToken, devices, title, body, data, firestoreToken = null, allDevices = devices) {
  const byToken = new Map();
  for (const d of [...devices].sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))) if (!byToken.has(d.token)) byToken.set(d.token, d);
  const unique = [...byToken.values()];
  for (const device of unique) {
    let res;
    try {
      res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${serviceAccount.project_id}/messages:send`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: device.token,
            notification: { title, body },
            data,
            android: { priority: 'high', ttl: '86400s', collapse_key: data.tag || 'dotascope', notification: { icon: 'ic_stat_icon', color: '#D6AD55', channel_id: device.channelId || 'dotascope_alerts_v4', tag: data.tag || 'dotascope', ...(device.channelId && device.channelId !== 'dotascope_alerts_v4' ? {} : { sound: 'dotascope_marimba' }), default_vibrate_timings: true, visibility: 'PUBLIC', click_action: 'FCM_PLUGIN_ACTIVITY' } },
          },
        }),
      }
      );
    } catch (err) {
      annotate('error', 'Push check: FCM no respondió', err.message);
      continue;
    }
    console.log(`FCM ${res.status} ${title}`);
    if (!res.ok) {
      const text = await res.text();
      annotate('error', `Push check: FCM ${res.status}`, text.slice(0, 500));
      if (/UNREGISTERED/.test(text) && firestoreToken) {
        console.log('Token muerto: borro todos sus documentos de Firestore.');
        for (const dup of allDevices.filter((d) => d.token === device.token && d.name)) {
          await deleteDevice(firestoreToken, dup.name);
        }
      }
    }
  }
}

function loadState() {
  if (!existsSync(stateFile)) return { accounts: {} };
  try {
    const parsed = JSON.parse(readFileSync(stateFile, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.accounts) return parsed;
    // Formato viejo (un solo jugador): migrar bajo la cuenta del secreto.
    if (parsed && envAccountId) return { accounts: { [envAccountId]: parsed } };
  } catch {
    // estado corrupto: línea base nueva
  }
  return { accounts: {} };
}

async function checkAccount(accessToken, accountId, devices, prev, firestoreToken = null, allDevices = devices) {
  let matches;
  let player;
  try {
    const [matchesRes, playerRes] = await Promise.all([
      fetch(`https://api.opendota.com/api/players/${accountId}/recentMatches`),
      fetch(`https://api.opendota.com/api/players/${accountId}`),
    ]);
    if (!matchesRes.ok || !playerRes.ok) {
      annotate('warning', 'Push check: OpenDota no respondió', `${accountId}: ${matchesRes.status}/${playerRes.status}`);
      return prev ?? null;
    }
    matches = await matchesRes.json();
    player = await playerRes.json();
  } catch (err) {
    annotate('warning', 'Push check: error consultando OpenDota', `${accountId}: ${err.message}`);
    return prev ?? null;
  }
  const list = Array.isArray(matches) ? matches : [];
  const latest = list[0] ?? null;
  const rankTier = player?.rank_tier ?? null;
  const parsedIds = list
    .slice(0, 10)
    .filter((m) => typeof m.version === 'number' && m.version > 0)
    .map((m) => m.match_id);
  const next = { lastMatchId: latest?.match_id ?? null, rankTier, knownParsed: parsedIds, baselineAt: prev?.baselineAt || Date.now() };
  const fresh = (m) => { const e=((m.start_time||0)+(m.duration||0))*1000; return e>0 && Date.now()-e < 24*60*60*1000; };
  console.log('Diagnóstico push:', {
    accountId,
    devices: devices.length,
    latestMatch: latest?.match_id ?? null,
    parsedIds,
    state: prev ? 'previo' : 'línea base',
  });
  if (!prev?.baselineAt) {
    console.log(`Primera corrida para ${accountId}: línea base sin notificar.`);
    return next;
  }

  const alerts = [];
  if (latest && fresh(latest) && prev.lastMatchId && latest.match_id !== prev.lastMatchId) {
    const won = (latest.player_slot < 128) === latest.radiant_win;
    alerts.push({
      title: won ? '⚔️ ¡Victoria registrada!' : '⚔️ Partida finalizada',
      body: `${player?.profile?.personaname || `ID ${accountId}`} · K/D/A ${latest.kills}/${latest.deaths}/${latest.assists} · Toca para ver el análisis.`,
      data: {
        tag: `new_match_${latest.match_id}`, profileName: player?.profile?.personaname || `ID ${accountId}`,
        matchId: String(latest.match_id),
        accountId: String(accountId),
        route: `/match/${latest.match_id}`,
      },
    });
  }
  if (prev.knownParsed) {
    for (const m of list.slice(0, 10)) {
      if (typeof m.version === 'number' && m.version > 0 && fresh(m) && !prev.knownParsed.includes(m.match_id)) {
        alerts.push({
          title: '🔬 ¡Análisis listo!',
          body: `${player?.profile?.personaname || `ID ${accountId}`} · La partida #${m.match_id} ya fue parseada. Toca para verla.`,
          data: {
            tag: `parsed_${m.match_id}`, profileName: player?.profile?.personaname || `ID ${accountId}`,
            matchId: String(m.match_id),
            accountId: String(accountId),
            route: `/match/${m.match_id}`,
          },
        });
      }
    }
  }
  if (rankTier && prev.rankTier && rankTier !== prev.rankTier) {
    alerts.push({
      title: '🏅 ¡Cambio de rango!',
      body: `La medalla de ${player?.profile?.personaname || `ID ${accountId}`} cambió. Toca para ver su perfil.`,
      data: { tag: `rank_change_${rankTier}`, profileName: player?.profile?.personaname || `ID ${accountId}`, accountId: String(accountId), route: `/profile/${accountId}` },
    });
  }
  for (const a of [...new Map(alerts.map((x) => [x.data.tag, x])).values()]) await sendPush(accessToken, devices, a.title, a.body, a.data, firestoreToken, allDevices);
  if (!alerts.length) console.log(`Sin novedades para ${accountId}.`);
  return next;
}

// Firestore y FCM usan tokens OAuth separados: si el scope datastore es
// rechazado (API no habilitada, permisos o base en modo incompatible), el
// fallback de secretos sigue funcionando con el token de mensajería.
const byAccount = new Map();
let firestoreToken = null;
let allDevices = [];
try {
  firestoreToken = await getAccessToken('https://www.googleapis.com/auth/datastore');
  try {
    const devices = await listDevices(firestoreToken);
    allDevices = devices;
    for (const d of devices) {
      if (!byAccount.has(d.steamId)) byAccount.set(d.steamId, []);
      byAccount.get(d.steamId).push(d);
    }
    console.log(`Firestore: ${devices.length} dispositivo(s), ${byAccount.size} jugador(es).`);
  } catch (err) {
    annotate('warning', 'Push check: Firestore no disponible, uso fallback', err.message);
    byAccount.clear();
  }
} catch (err) {
  annotate('warning', 'Push check: OAuth Firestore falló, uso fallback', err.message);
}
if (byAccount.size === 0 && envAccountId && envTokens.length) {
  byAccount.set(String(envAccountId), envTokens.map((token) => ({ name: null, token })));
  console.log('Fallback: secretos FCM_TOKENS + STEAM_ACCOUNT_ID.');
}
if (byAccount.size === 0) {
  annotate('warning', 'Push check sin dispositivos', 'Sin dispositivos en Firestore ni fallback de secretos; nada que hacer.');
  process.exit(0);
}

let accessToken;
try {
  accessToken = await getAccessToken('https://www.googleapis.com/auth/firebase.messaging');
} catch (err) {
  annotate('error', 'Push check: OAuth FCM falló', err.message);
  process.exit(0);
}

const state = loadState();
for (const [accountId, devices] of byAccount) {
  try {
    const next = await checkAccount(accessToken, accountId, devices, state.accounts[accountId], firestoreToken, allDevices);
    if (next) state.accounts[accountId] = next;
  } catch (err) {
    annotate('error', 'Push check: error por jugador', `${accountId}: ${err.message}`);
  }
}
try {
  writeFileSync(stateFile, JSON.stringify(state));
} catch (err) {
  annotate('warning', 'Push check: no pude guardar estado', err.message);
}
