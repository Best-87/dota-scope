// DotaScope push checker — Cloudflare Worker (cron cada 1 minuto).
// Misma lógica que scripts/push-check.mjs: lee dispositivos de Firestore,
// revisa OpenDota por jugador y manda FCM (partida nueva / análisis listo /
// cambio de rango). Estado por jugador en KV (binding PUSH_STATE).
// Secreto requerido: FIREBASE_SERVICE_ACCOUNT (JSON completo de la cuenta
// de servicio). Fallback opcional: STEAM_ACCOUNT_ID + FCM_TOKENS.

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

async function getAccessToken(sa, scope) {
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
  return (await res.json()).access_token;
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
      if (t && steamId > 0) devices.push({ name: doc.name, token: t, steamId: String(steamId), updatedAt });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return devices;
}

const diag = { lastSent: null, fcmErrors: [] };
async function sendPush(sa, token, devices, title, body, data) {
  const uniqueDevices = [...new Map(devices.map((d) => [d.token, d])).values()];
  for (const device of uniqueDevices) {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: {
        token: device.token,
        notification: { title, body },
        data,
        android: { priority: 'high', ttl: '86400s', collapse_key: data.tag || 'dotascope',
          notification: { icon: 'ic_stat_icon', color: '#D6AD55', channel_id: 'dotascope_alerts_v3',
            tag: data.tag || 'dotascope', sound: 'dotascope_chime', default_vibrate_timings: true,
            visibility: 'PUBLIC', click_action: 'FCM_PLUGIN_ACTIVITY' } },
      } }),
    });
    if (res.ok) {
      diag.lastSent = { at: new Date().toISOString(), tag: data.tag || null, title };
    } else {
      const text = await res.text();
      console.log(`FCM ${res.status}`, text.slice(0, 300));
      diag.fcmErrors.push({ at: new Date().toISOString(), status: res.status, tag: data.tag || null, error: text.slice(0, 300) });
      // INVALID_ARGUMENT puede ser payload, no token muerto: solo borrar UNREGISTERED.
      if (device.name && /UNREGISTERED/.test(text)) {
        await fetch(`https://firestore.googleapis.com/v1/${device.name}`,
          { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
      }
    }
  }
}

async function checkAccount(sa, token, accountId, devices, prev, env) {
  const odHeaders = { headers: { 'User-Agent': 'DotaScope-Push/1.8 (+https://best-87.github.io/dota-scope/)', Accept: 'application/json' } };
  const apiKey = env?.OPENDOTA_API_KEY ? `?api_key=${encodeURIComponent(env.OPENDOTA_API_KEY)}` : '';
  const matchesRes = await fetch(`https://api.opendota.com/api/players/${accountId}/recentMatches${apiKey}`, odHeaders);
  if (!matchesRes.ok) {
    const retry = Number(matchesRes.headers.get('retry-after')) || 0;
    return { ...(prev || {}), _error: `OpenDota matches=${matchesRes.status}`, _retryAfterSec: retry };
  }
  const list = await matchesRes.json();
  let player = null;
  if (!prev?._rankAt || Date.now() - prev._rankAt > 30 * 60 * 1000) {
    const playerRes = await fetch(`https://api.opendota.com/api/players/${accountId}${apiKey}`, odHeaders);
    if (playerRes.ok) player = await playerRes.json();
  }
  const matches = (Array.isArray(list) ? list : []).filter((m) => m.game_mode !== 19 && m.lobby_type !== 12);
  const latest = matches[0] ?? null;
  const rankTier = player?.rank_tier ?? prev?.rankTier ?? null;
  const playerName = player?.profile?.personaname || prev?.playerName || `ID ${accountId}`;
  const parsedIds = matches.slice(0, 10).filter((m) => m.version > 0).map((m) => m.match_id);
  const unparsedIds = matches.slice(0, 10).filter((m) => !(m.version > 0)).map((m) => m.match_id);
  const next = { lastMatchId: latest?.match_id ?? null, rankTier, knownParsed: parsedIds, knownUnparsed: unparsedIds,
    baselineAt: prev?.baselineAt || Date.now(), playerName, _rankAt: player ? Date.now() : (prev?._rankAt || 0) };
  // Sin línea base sembrada (p. ej. OpenDota 429 en los primeros chequeos):
  // sembrar en silencio. Nunca avisar partidas históricas.
  if (!prev?.baselineAt) return { ...next, _baseline: true };
  const fresh = (m) => { const ended = ((m.start_time || 0) + (m.duration || 0)) * 1000;
    return ended > 0 && Date.now() - ended < 24 * 60 * 60 * 1000; };
  const alerts = [];
  if (latest && fresh(latest) && prev.lastMatchId && latest.match_id !== prev.lastMatchId) {
    const won = (latest.player_slot < 128) === latest.radiant_win;
    alerts.push({ title: won ? '⚔️ ¡Victoria registrada!' : '⚔️ Partida finalizada',
      body: `${playerName} · K/D/A ${latest.kills}/${latest.deaths}/${latest.assists} · Toca para ver el análisis.`,
      data: { tag: `new_match_${latest.match_id}`, profileName: playerName, matchId: String(latest.match_id), accountId: String(accountId), route: `/match/${latest.match_id}` } });
  }
  if (prev.knownParsed) {
    for (const m of matches.slice(0, 10)) {
      // Transición sin-parsear -> parseada (incluye parseo manual de partida
      // vieja): avisar siempre. Solo lo nunca visto exige frescura 24h.
      const wasUnparsed = (prev.knownUnparsed || []).includes(m.match_id);
      if (m.version > 0 && (wasUnparsed || fresh(m)) && !prev.knownParsed.includes(m.match_id)) {
        alerts.push({ title: '🔬 ¡Análisis listo!', body: `${playerName} · La partida #${m.match_id} ya fue parseada. Toca para verla.`,
          data: { tag: `parsed_${m.match_id}`, profileName: playerName, matchId: String(m.match_id), accountId: String(accountId), route: `/match/${m.match_id}` } });
      }
    }
  }
  if (rankTier && prev.rankTier && rankTier !== prev.rankTier) {
    alerts.push({ title: '🏅 ¡Cambio de rango!', body: `La medalla de ${playerName} cambió. Toca para ver su perfil.`,
      data: { tag: `rank_change_${rankTier}`, profileName: playerName, accountId: String(accountId), route: `/profile/${accountId}` } });
  }
  for (const a of [...new Map(alerts.map((x) => [x.data.tag, x])).values()]) await sendPush(sa, token, devices, a.title, a.body, a.data);
  return { ...next, _alerts: alerts.map((a) => a.data.tag) };
}

async function run(env) {
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  if (!sa.project_id || !sa.client_email || !sa.private_key) {
    console.log('Falta FIREBASE_SERVICE_ACCOUNT'); return { ok: false, reason: 'sin credenciales' };
  }
  const byAccount = new Map();
  let firestoreError = null;
  let deviceCount = 0;
  try {
    const fsToken = await getAccessToken(sa, 'https://www.googleapis.com/auth/datastore');
    const all = await listDevices(sa, fsToken);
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
  const state = JSON.parse((await env.PUSH_STATE.get('state')) || '{"accounts":{}}');
  const prevDiagEarly = JSON.parse((await env.PUSH_STATE.get('diag')) || '{}');
  if (Date.now() < (prevDiagEarly.gateUntil || 0)) {
    return { ok: true, players: byAccount.size, devices: deviceCount,
      diagnostics: { ...prevDiagEarly, gatedUntil: new Date(prevDiagEarly.gateUntil).toISOString() } };
  }
  const accountsDiag = {};
  // OpenDota limita por IP y Cloudflare comparte IPs: 1 cuenta por corrida,
  // rotando. Con OPENDOTA_API_KEY el límite es por clave y se revisan todas.
  const entries = [...byAccount.entries()];
  const startIdx = entries.length ? (prevDiagEarly.rrIndex || 0) % entries.length : 0;
  const toCheck = env.OPENDOTA_API_KEY ? entries : [entries[startIdx]].filter(Boolean);
  for (const [accountId, devices] of toCheck) {
    try {
      const next = await checkAccount(sa, token, accountId, devices, state.accounts[accountId], env);
      if (next) {
        const { _alerts, _baseline, _error, _retryAfterSec, ...clean } = next;
        if (!_error || clean.lastMatchId) state.accounts[accountId] = clean;
        accountsDiag[accountId] = { lastMatchId: clean.lastMatchId, rankTier: clean.rankTier,
          knownParsed: (clean.knownParsed || []).length, knownUnparsed: (clean.knownUnparsed || []).length, baseline: !!_baseline, alertsSent: _alerts || [], ...(_error ? { error: _error } : {}) };
      }
    } catch (err) { console.log(`Error ${accountId}:`, err.message); accountsDiag[accountId] = { error: safeError(err) }; }
  }
  const prevDiag = prevDiagEarly;
  const had429 = Object.values(accountsDiag).some((a) => /429/.test(a.error || ''));
  const backoffMin = had429 ? Math.min(30, 5 * 2 ** (prevDiag.backoffStreak || 0)) : 0;
  const diagnostics = {
    lastCheck: new Date().toISOString(),
    rrIndex: startIdx + 1,
    backoffStreak: had429 ? (prevDiag.backoffStreak || 0) + 1 : 0,
    apiKeyConfigured: !!env.OPENDOTA_API_KEY,
    gateUntil: Date.now() + (had429 ? backoffMin * 60 * 1000 : (env.OPENDOTA_API_KEY ? 60 * 1000 : 3 * 60 * 1000)),
    accounts: accountsDiag,
    lastSent: diag.lastSent || prevDiag.lastSent || null,
    fcmErrors: [...(prevDiag.fcmErrors || []), ...diag.fcmErrors].slice(-5),
  };
  await env.PUSH_STATE.put('state', JSON.stringify(state));
  await env.PUSH_STATE.put('diag', JSON.stringify(diagnostics));
  return { ok: true, players: byAccount.size, devices: deviceCount, diagnostics, ...(firestoreError ? { firestoreError } : {}) };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env).catch((err) => console.log('run error:', safeError(err))));
  },
  async fetch(request, env) {
    // GET /health y GET /run (prueba manual)
    try {
      const url = new URL(request.url);
      if (url.pathname === '/run') return Response.json(await run(env));
      if (url.pathname === '/test' && request.method === 'POST') {
        // Push de prueba al dispositivo registrado de un Steam ID (máx 1/min).
        const body = await request.json().catch(() => ({}));
        const steamId = String(body.steamId || '');
        if (!steamId) return Response.json({ ok: false, error: 'steamId requerido' }, { status: 400 });
        const last = Number(await env.PUSH_STATE.get(`test:${steamId}`)) || 0;
        if (Date.now() - last < 60000) return Response.json({ ok: false, error: 'espera 1 minuto entre pruebas' }, { status: 429 });
        await env.PUSH_STATE.put(`test:${steamId}`, String(Date.now()));
        const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
        const fsToken = await getAccessToken(sa, 'https://www.googleapis.com/auth/datastore');
        const devices = (await listDevices(sa, fsToken)).filter((d) => d.steamId === steamId);
        if (!devices.length) return Response.json({ ok: false, error: 'sin dispositivos para ese Steam ID' });
        const token = await getAccessToken(sa, 'https://www.googleapis.com/auth/firebase.messaging');
        diag.lastSent = null; diag.fcmErrors = [];
        await sendPush(sa, token, devices, '🔔 DotaScope — prueba',
          'Si ves esto, las notificaciones funcionan. Toca para abrir tu perfil.',
          { tag: `test_${Date.now()}`, accountId: steamId, route: `/profile/${steamId}` });
        return Response.json({ ok: !diag.fcmErrors.length, devices: devices.length,
          lastSent: diag.lastSent, fcmErrors: diag.fcmErrors });
      }
      return Response.json({ ok: true, service: 'dotascope-push', cron: '*/1 * * * *' });
    } catch (err) {
      console.log('fetch error:', safeError(err));
      return Response.json({ ok: false, error: safeError(err) }, { status: 500 });
    }
  },
};
