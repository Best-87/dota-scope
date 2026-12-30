import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore worker es JS plano
import { matchBody, formatMatchTime, heroName, dedupeDevicesByToken, isAdmin, fetchSteam, planNewMatchAlert, MAX_DETAIL_ATTEMPTS, DETAIL_WINDOW_MS, mergeOpenDotaStats, shouldTryOpenDotaFallback, checkAccount } from '../worker/src/index.js';

test('matchBody incluye perfil, héroe, KDA, resultado y horario SP', () => {
  const body = matchBody('Amigo', { hero_id: 14, kills: 10, deaths: 2, assists: 8, player_slot: 0, radiant_win: true, start_time: 1798312736 }, 'Toca para ver el análisis.');
  assert.match(body, /^Amigo · Pudge · K\/D\/A 10\/2\/8 · Victoria · \d{2}\/\d{2},? \d{2}:\d{2} · Toca/);
});
test('heroName y formatMatchTime', () => {
  assert.equal(heroName(1), 'Anti-Mage');
  assert.match(formatMatchTime(1798312736), /\d{2}\/\d{2}/);
});

test('dedupe por token gana el registro más reciente (canal vigente)', () => {
  const out = dedupeDevicesByToken([
    { token: 'a', channelId: 'dotascope_alerts_v4', updatedAt: 100 },
    { token: 'a', channelId: 'dotascope_custom_x', updatedAt: 200 },
    { token: 'b', channelId: 'dotascope_alerts_v4', updatedAt: 50 },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out.find((d) => d.token === 'a')?.channelId, 'dotascope_custom_x');
});

test('isAdmin exige Bearer ADMIN_TOKEN exacto', () => {
  const req = (h?: string) => new Request('https://x/run', { method: 'POST', headers: h ? { authorization: h } : {} });
  assert.equal(isAdmin(req(), { ADMIN_TOKEN: 'secreto' }), false);
  assert.equal(isAdmin(req('Bearer malo'), { ADMIN_TOKEN: 'secreto' }), false);
  assert.equal(isAdmin(req('Bearer secreto'), { ADMIN_TOKEN: 'secreto' }), true);
  assert.equal(isAdmin(req('Bearer secreto'), {}), false);
});

test('fetchSteam: 1 llamada sin novedad, detalle solo con partida nueva', async () => {
  const calls: string[] = [];
  const orig = globalThis.fetch;
  // @ts-ignore mock
  globalThis.fetch = async (url: string) => {
    calls.push(String(url));
    const body = String(url).includes('GetMatchDetails')
      ? { result: { duration: 1800, game_mode: 22, radiant_win: true, players: [{ account_id: 123, kills: 5, deaths: 1, assists: 9, hero_id: 14, player_slot: 0 }] } }
      : { result: { status: 1, matches: [{ match_id: 999, start_time: 1798312736, lobby_type: 7, players: [{ account_id: 123, hero_id: 14, player_slot: 0 }] }] } };
    return { ok: true, json: async () => body };
  };
  try {
    const env = { STEAM_API_KEY: 'k' };
    const prev = { baselineAt: 1, lastMatchId: 999, playerName: 'Amigo' };
    await fetchSteam(env, '123', prev);
    assert.equal(calls.length, 1);
    calls.length = 0;
    const out = await fetchSteam(env, '123', { ...prev, lastMatchId: 998 });
    assert.equal(calls.length, 2);
    assert.equal(out.matches[0].kills, 5);
  } finally { globalThis.fetch = orig; }
});

test('captura 28/12: sin detalle Steam no se avisa incompleto, se difiere y reintenta', () => {
  const prev = { baselineAt: 1, lastMatchId: 100, playerName: 'KUB4_BR' };
  const incomplete = { match_id: 101, hero_id: 68, player_slot: 128, start_time: 1798400000 };
  const t0 = 1_798_400_000_000;
  assert.deepEqual(planNewMatchAlert(prev, incomplete, t0), { action: 'defer', attempts: 1, pendingSince: t0 });
  assert.deepEqual(planNewMatchAlert({ ...prev, pendingMatchId: 101, pendingAttempts: 1, pendingSince: t0 }, incomplete, t0 + 60_000),
    { action: 'defer', attempts: 2, pendingSince: t0 });
  // Con detalle completo avisa una sola vez; ya avisada, nunca más.
  const complete = { ...incomplete, kills: 2, deaths: 5, assists: 10, radiant_win: true };
  assert.equal(planNewMatchAlert({ ...prev, pendingMatchId: 101, pendingAttempts: 2 }, complete).action, 'alert');
  assert.equal(planNewMatchAlert({ ...prev, lastMatchId: 101 }, complete).action, 'none');
  // 30/12 XTM: a los 14 min sin detalle ya NO se avisa incompleto (antes el
  // tope de 10 intentos lo enviaba sin KDA); la ventana es de 60 min.
  assert.equal(planNewMatchAlert({ ...prev, pendingMatchId: 101, pendingAttempts: MAX_DETAIL_ATTEMPTS, pendingSince: t0 }, incomplete, t0 + 14 * 60_000).action, 'defer');
  // Si el detalle nunca llega, tras la ventana larga se avisa igual (sin placeholders).
  assert.equal(planNewMatchAlert({ ...prev, pendingMatchId: 101, pendingAttempts: 30, pendingSince: t0 }, incomplete, t0 + DETAIL_WINDOW_MS + 1).action, 'alert');
});

test('matchBody nunca muestra K/D/A -/-/- ni resultado inventado', () => {
  const body = matchBody('KUB4_BR', { hero_id: 68, player_slot: 128, start_time: 1798400000 }, 'Toca para ver el análisis.');
  assert.doesNotMatch(body, /-\/-\/-/);
  assert.doesNotMatch(body, /Victoria|Derrota/);
  assert.match(body, /^KUB4_BR · Ancient Apparition · \d{2}\/\d{2},? \d{2}:\d{2} · Toca/);
});

test('fallback OpenDota completa la partida pendiente de XTM antes de avisar', () => {
  const latest: any = { match_id: 9180132184, hero_id: 81, player_slot: 4, start_time: 1798633260 };
  const prev = { pendingMatchId: 9180132184, pendingAttempts: 3 };
  assert.equal(shouldTryOpenDotaFallback(prev, latest), true);
  assert.equal(shouldTryOpenDotaFallback({ ...prev, pendingAttempts: 1 }, latest), false);
  const ok = mergeOpenDotaStats(latest, [
    { match_id: 9180132184, kills: 8, deaths: 13, assists: 2, radiant_win: false, player_slot: 4, hero_id: 81, duration: 2122, game_mode: 22 },
  ]);
  assert.equal(ok, true);
  const body = matchBody('XTM', latest, 'Toca para ver el análisis.');
  assert.match(body, /^XTM · Chaos Knight · K\/D\/A 8\/13\/2 · Derrota · /);
});

test('checkAccount: Steam sin detalle + OpenDota con stats = un aviso completo', async () => {
  const orig = globalThis.fetch;
  const sent: any[] = [];
  const nowSec = Math.floor(Date.now() / 1000);
  // @ts-ignore mock
  globalThis.fetch = async (url: string, opts?: any) => {
    const u = String(url);
    if (u.includes('fcm.googleapis.com')) { sent.push(JSON.parse(opts.body)); return { ok: true, text: async () => '' }; }
    if (u.includes('GetMatchDetails')) return { ok: false, status: 500, json: async () => ({}) };
    if (u.includes('GetMatchHistory')) return { ok: true, json: async () => ({ result: { status: 1, matches: [
      { match_id: 9180132184, start_time: nowSec - 3600, lobby_type: 7, players: [{ account_id: 1697509855, hero_id: 81, player_slot: 4 }] },
    ] } }) };
    if (u.includes('api.opendota.com')) return { ok: true, json: async () => [
      { match_id: 9180132184, kills: 8, deaths: 13, assists: 2, radiant_win: false, player_slot: 4, hero_id: 81, duration: 2122, game_mode: 22, start_time: nowSec - 3600 },
    ] };
    throw new Error('url inesperada ' + u);
  };
  try {
    const prev = { baselineAt: 1, lastMatchId: 111, playerName: 'XTM', pendingMatchId: 9180132184,
      pendingAttempts: 3, pendingSince: Date.now() - 4 * 60_000, knownParsed: [], knownUnparsed: [] };
    const out: any = await checkAccount({ project_id: 'p' }, 'tok', '1697509855',
      [{ token: 'dev1', channelId: 'dotascope_custom_x' }], prev, { STEAM_API_KEY: 'k' });
    assert.equal(sent.length, 1);
    assert.match(sent[0].message.notification.body, /XTM · Chaos Knight · K\/D\/A 8\/13\/2 · Derrota/);
    assert.equal(sent[0].message.data.route, '/match/9180132184');
    assert.equal(sent[0].message.data.accountId, '1697509855');
    assert.equal(out.pendingMatchId, null);
  } finally { globalThis.fetch = orig; }
});

test('fetchSteam: detalle para la pendiente aunque la primera sea Circo; jugador por player_slot', async () => {
  const orig = globalThis.fetch;
  const calls: string[] = [];
  // @ts-ignore mock
  globalThis.fetch = async (url: string) => {
    calls.push(String(url));
    if (String(url).includes('GetMatchDetails')) return { ok: true, json: async () => ({ result: {
      duration: 2122, game_mode: 22, radiant_win: false,
      players: [{ account_id: 4294967295, kills: 8, deaths: 13, assists: 2, hero_id: 81, player_slot: 4 }],
    } }) };
    return { ok: true, json: async () => ({ result: { status: 1, matches: [
      { match_id: 555, start_time: 1798630000, lobby_type: 12, players: [{ account_id: 1697509855, hero_id: 14, player_slot: 0 }] },
      { match_id: 9180132184, start_time: 1798633260, lobby_type: 7, players: [{ account_id: 1697509855, hero_id: 81, player_slot: 4 }] },
    ] } }) };
  };
  try {
    const out: any = await fetchSteam({ STEAM_API_KEY: 'k' }, '1697509855',
      { baselineAt: 1, lastMatchId: 111, playerName: 'XTM', pendingMatchId: 9180132184, pendingAttempts: 1 });
    const m = out.matches.find((x: any) => x.match_id === 9180132184);
    assert.equal(m.kills, 8); assert.equal(m.deaths, 13); assert.equal(m.radiant_win, false);
    assert.equal(calls.filter((c) => c.includes('match_id=9180132184')).length, 1);
    assert.equal(calls.filter((c) => c.includes('match_id=555')).length, 0);
  } finally { globalThis.fetch = orig; }
});
