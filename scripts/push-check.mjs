// Servidor push DotaScope: corre en GitHub Actions (cron */15).
// Revisa OpenDota y manda FCM HTTP v1 si hay partida nueva o cambio de rango.
// Secrets/env: FIREBASE_SERVICE_ACCOUNT (JSON), FCM_TOKENS (separados por coma),
// STEAM_ACCOUNT_ID (ID32). Estado en PUSH_STATE_FILE (default .push-state.json).
import { createSign } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const stateFile = process.env.PUSH_STATE_FILE || '.push-state.json';
const accountId = process.env.STEAM_ACCOUNT_ID;
const tokens = (process.env.FCM_TOKENS || '').split(',').map((t) => t.trim()).filter(Boolean);
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');

if (!accountId || tokens.length === 0 || !serviceAccount.project_id) {
  console.log('Faltan STEAM_ACCOUNT_ID, FCM_TOKENS o FIREBASE_SERVICE_ACCOUNT; nada que hacer.');
  process.exit(0);
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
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
  if (!res.ok) throw new Error(`OAuth FCM ${res.status}: ${await res.text()}`);
  return (await res.json()).access_token;
}

async function sendPush(accessToken, title, body, data) {
  for (const token of tokens) {
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${serviceAccount.project_id}/messages:send`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title, body },
            data,
            android: { priority: 'high', notification: { icon: 'ic_stat_icon', color: '#D6AD55' } },
          },
        }),
      }
    );
    console.log(`FCM ${res.status} ${title}`);
    if (!res.ok) console.log(await res.text());
  }
}

const [matchesRes, playerRes] = await Promise.all([
  fetch(`https://api.opendota.com/api/players/${accountId}/recentMatches`),
  fetch(`https://api.opendota.com/api/players/${accountId}`),
]);
if (!matchesRes.ok || !playerRes.ok) {
  console.log(`OpenDota no respondió (${matchesRes.status}/${playerRes.status}); reintenta el cron.`);
  process.exit(0);
}
const matches = await matchesRes.json();
const player = await playerRes.json();
const latest = Array.isArray(matches) ? matches[0] : null;
const rankTier = player?.rank_tier ?? null;

const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : null;
const parsedIds = (Array.isArray(matches)?matches:[]).slice(0,10).filter(m=>typeof m.version==='number'&&m.version>0).map(m=>m.match_id);
const next = { lastMatchId: latest?.match_id ?? null, rankTier, knownParsed: parsedIds };
console.log('Diagnóstico push:', { accountId, tokens: tokens.length, latestMatch: latest?.match_id ?? null, parsedIds, state: state ? 'previo' : 'línea base' });

if (!state) {
  console.log('Primera corrida: guardo línea base sin notificar.', next);
  writeFileSync(stateFile, JSON.stringify(next));
  process.exit(0);
}

const alerts = [];
if (latest && state.lastMatchId && latest.match_id !== state.lastMatchId) {
  const won = (latest.player_slot < 128) === latest.radiant_win;
  alerts.push({
    title: won ? '⚔️ ¡Victoria registrada!' : '⚔️ Partida finalizada',
    body: `K/D/A ${latest.kills}/${latest.deaths}/${latest.assists} · Toca para ver el análisis.`,
    data: { tag: `new_match_${latest.match_id}`, matchId: String(latest.match_id), accountId: String(accountId), route: `/match/${latest.match_id}` },
  });
}
for (const m of (Array.isArray(matches)?matches:[]).slice(0,10)) {
  if (typeof m.version==='number' && m.version>0 && !(state.knownParsed||[]).includes(m.match_id) && state.knownParsed) {
    alerts.push({ title:'🔬 ¡Análisis listo!', body:`La partida #${m.match_id} ya fue parseada. Toca para verla.`, data:{ tag:`parsed_${m.match_id}`, matchId:String(m.match_id), accountId:String(accountId), route:`/match/${m.match_id}` } });
  }
}
if (rankTier && state.rankTier && rankTier !== state.rankTier) {
  alerts.push({
    title: '🏅 ¡Cambio de rango!',
    body: 'Tu medalla cambió. Toca para ver tu perfil.',
    data: { tag: 'rank_change', accountId: String(accountId), route: `/profile/${accountId}` },
  });
}

if (alerts.length) {
  const accessToken = await getAccessToken();
  for (const a of alerts) await sendPush(accessToken, a.title, a.body, a.data);
} else {
  console.log('Sin novedades.', next);
}
writeFileSync(stateFile, JSON.stringify(next));
