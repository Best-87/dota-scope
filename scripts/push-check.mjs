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
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');

if (!serviceAccount.project_id) {
  console.log('Falta FIREBASE_SERVICE_ACCOUNT; nada que hacer.');
  process.exit(0);
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(JSON.stringify({
    iss: serviceAccount.client_email,
    scope:
      'https://www.googleapis.com/auth/firebase.messaging ' +
      'https://www.googleapis.com/auth/datastore',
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
    const url = `${firestoreBase}/devices?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new Error(`Firestore list ${res.status}: ${await res.text()}`);
    const data = await res.json();
    for (const doc of data.documents || []) {
      const token = doc.fields?.token?.stringValue;
      const steamId = Number(doc.fields?.steamId?.integerValue);
      if (token && Number.isFinite(steamId) && steamId > 0) {
        devices.push({ name: doc.name, token, steamId: String(steamId) });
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
async function sendPush(accessToken, devices, title, body, data) {
  for (const device of devices) {
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${serviceAccount.project_id}/messages:send`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: device.token,
            notification: { title, body },
            data,
            android: { priority: 'high', notification: { icon: 'ic_stat_icon', color: '#D6AD55' } },
          },
        }),
      }
    );
    console.log(`FCM ${res.status} ${title}`);
    if (!res.ok) {
      const text = await res.text();
      console.log(text);
      if (device.name && /UNREGISTERED|INVALID_ARGUMENT/.test(text)) {
        console.log('Token muerto: lo borro de Firestore.');
        await deleteDevice(accessToken, device.name);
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

async function checkAccount(accessToken, accountId, devices, prev) {
  const [matchesRes, playerRes] = await Promise.all([
    fetch(`https://api.opendota.com/api/players/${accountId}/recentMatches`),
    fetch(`https://api.opendota.com/api/players/${accountId}`),
  ]);
  if (!matchesRes.ok || !playerRes.ok) {
    console.log(`OpenDota no respondió para ${accountId} (${matchesRes.status}/${playerRes.status}).`);
    return prev ?? null;
  }
  const matches = await matchesRes.json();
  const player = await playerRes.json();
  const list = Array.isArray(matches) ? matches : [];
  const latest = list[0] ?? null;
  const rankTier = player?.rank_tier ?? null;
  const parsedIds = list
    .slice(0, 10)
    .filter((m) => typeof m.version === 'number' && m.version > 0)
    .map((m) => m.match_id);
  const next = { lastMatchId: latest?.match_id ?? null, rankTier, knownParsed: parsedIds };
  console.log('Diagnóstico push:', {
    accountId,
    devices: devices.length,
    latestMatch: latest?.match_id ?? null,
    parsedIds,
    state: prev ? 'previo' : 'línea base',
  });
  if (!prev) {
    console.log(`Primera corrida para ${accountId}: línea base sin notificar.`);
    return next;
  }

  const alerts = [];
  if (latest && prev.lastMatchId && latest.match_id !== prev.lastMatchId) {
    const won = (latest.player_slot < 128) === latest.radiant_win;
    alerts.push({
      title: won ? '⚔️ ¡Victoria registrada!' : '⚔️ Partida finalizada',
      body: `K/D/A ${latest.kills}/${latest.deaths}/${latest.assists} · Toca para ver el análisis.`,
      data: {
        tag: `new_match_${latest.match_id}`,
        matchId: String(latest.match_id),
        accountId: String(accountId),
        route: `/match/${latest.match_id}`,
      },
    });
  }
  if (prev.knownParsed) {
    for (const m of list.slice(0, 10)) {
      if (typeof m.version === 'number' && m.version > 0 && !prev.knownParsed.includes(m.match_id)) {
        alerts.push({
          title: '🔬 ¡Análisis listo!',
          body: `La partida #${m.match_id} ya fue parseada. Toca para verla.`,
          data: {
            tag: `parsed_${m.match_id}`,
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
      body: 'Tu medalla cambió. Toca para ver tu perfil.',
      data: { tag: 'rank_change', accountId: String(accountId), route: `/profile/${accountId}` },
    });
  }
  for (const a of alerts) await sendPush(accessToken, devices, a.title, a.body, a.data);
  if (!alerts.length) console.log(`Sin novedades para ${accountId}.`);
  return next;
}

const accessToken = await getAccessToken();

// Agrupar dispositivos por Steam ID (Firestore manda; secretos = fallback).
const byAccount = new Map();
try {
  const devices = await listDevices(accessToken);
  for (const d of devices) {
    if (!byAccount.has(d.steamId)) byAccount.set(d.steamId, []);
    byAccount.get(d.steamId).push(d);
  }
  console.log(`Firestore: ${devices.length} dispositivo(s), ${byAccount.size} jugador(es).`);
} catch (err) {
  console.log('Firestore no disponible, uso fallback de secretos:', err.message);
}
if (byAccount.size === 0 && envAccountId && envTokens.length) {
  byAccount.set(String(envAccountId), envTokens.map((token) => ({ name: null, token })));
  console.log('Fallback: secretos FCM_TOKENS + STEAM_ACCOUNT_ID.');
}
if (byAccount.size === 0) {
  console.log('Sin dispositivos registrados ni fallback; nada que hacer.');
  process.exit(0);
}

const state = loadState();
for (const [accountId, devices] of byAccount) {
  const next = await checkAccount(accessToken, accountId, devices, state.accounts[accountId]);
  if (next) state.accounts[accountId] = next;
}
writeFileSync(stateFile, JSON.stringify(state));
