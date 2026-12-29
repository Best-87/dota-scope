// Medición A1 (acceso directo a OpenDota): sesión guionizada reproducible.
//
// Método: se importa el cliente real (src/api/opendota.ts, empaquetado con
// esbuild) con fetch y localStorage simulados y un reloj virtual. Cada fase
// reproduce las llamadas que hacen los consumidores reales (Perfil, Picks,
// Némesis, Historial, detalle, poller, vigilante de parseo) y cuenta las
// peticiones HTTP reales que salen, por clase: global / jugador / partida /
// parseo. El poller se cuenta aparte en su fase. Sin red real.
//
// Uso: node scripts/measure-direct-access.mjs
import { build } from '../node_modules/esbuild/lib/main.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = join(mkdtempSync(join(tmpdir(), 'a1-measure-')), 'opendota.mjs');
await build({
  entryPoints: [new URL('../src/api/opendota.ts', import.meta.url).pathname],
  bundle: true, platform: 'node', format: 'esm', outfile: out,
});
const api = await import(pathToFileURL(out).href);

// ── Reloj virtual + localStorage simulado ───────────────────────────────────
let now = Date.UTC(2026, 11, 28, 12, 0, 0);
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
api.configureOpenDotaClientForTests(
  { minSpacingMs: 1, maxConcurrent: 8, nowFn: () => now, sleepFn: async (ms) => { now += ms; } },
  { nowFn: () => now, sleepFn: async (ms) => { now += ms; }, jitterFn: () => 0 },
);

// ── fetch simulado con contadores por clase ─────────────────────────────────
const counters = { global: 0, jugador: 0, partida: 0, parseo: 0, total: 0 };
const urls = [];
function classify(url) {
  if (url.includes('/request/')) return 'parseo';
  if (url.includes('/matches/')) return 'partida';
  if (url.includes('/players/') || url.includes('/search')) return 'jugador';
  return 'global';
}
const matchRow = (i) => ({
  match_id: 8000 - i, player_slot: 0, radiant_win: true, hero_id: 1,
  start_time: Math.floor(now / 1000) - i * 3600, duration: 1800, game_mode: 22,
  lobby_type: 7, version: 21, kills: 5, deaths: 2, assists: 9,
});
globalThis.fetch = async (input) => {
  const url = String(input);
  counters[classify(url)]++; counters.total++; urls.push(url);
  const u = new URL(url);
  const json = (data) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
  if (u.pathname.endsWith('/constants/heroes')) return json({ 1: { id: 1, localized_name: 'Anti-Mage' } });
  if (u.pathname.endsWith('/constants/items')) return json({ blink: { id: 1, dname: 'Blink Dagger' } });
  if (u.pathname.endsWith('/constants/patch')) return json([{ name: '7.39' }]);
  if (u.pathname.endsWith('/heroStats')) return json([{ id: 1 }]);
  if (u.pathname.includes('/request/')) return json({ attempts: 1 });
  if (u.pathname.includes('/matches/')) {
    const id = Number(u.pathname.split('/').pop());
    return json({ match_id: id, version: id === 9001 ? 0 : 21, duration: 1800, radiant_win: true, players: [] });
  }
  const playerMatch = u.pathname.match(/\/players\/(\d+)(\/(\w+))?/);
  if (playerMatch) {
    const accountId = Number(playerMatch[1]); const sub = playerMatch[3];
    if (!sub) return json({ profile: { account_id: accountId, personaname: `P${accountId}`, avatarfull: '' }, rank_tier: 55 });
    if (sub === 'wl') return json({ win: 10, lose: 5 });
    if (sub === 'heroes') return json([{ hero_id: 1, games: 10, win: 6, with_games: 4, with_win: 2, against_games: 5, against_win: 3 }]);
    if (sub === 'rankings') return json([]);
    if (sub === 'counts') return json({});
    if (sub === 'recentMatches') return json(Array.from({ length: 20 }, (_, i) => matchRow(i)));
    if (sub === 'matches') {
      const limit = Number(u.searchParams.get('limit') || 20);
      const offset = Number(u.searchParams.get('offset') || 0);
      return json(Array.from({ length: limit }, (_, i) => matchRow(offset + i)));
    }
  }
  return json({});
};

// ── Consumidores modelados ──────────────────────────────────────────────────
// Constantes como useConstants: si hay copia local vigente (legada o
// unificada) no sale red; si no, pide héroes+ítems y guarda copia local.
async function loadConstants() {
  for (const key of ['dotascope_constants_unified_v2', 'dotascope_constants_cache_v1']) {
    try {
      const raw = store.get(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const ts = parsed.fetchedAt ?? parsed.timestamp ?? 0;
      if (now - ts < 24 * 3600_000) return;
    } catch { /* seguir */ }
  }
  await Promise.all([api.getHeroConstants(), api.getItemConstants()]);
  if (!store.has('dotascope_constants_unified_v2')) {
    store.set('dotascope_constants_cache_v1', JSON.stringify({ heroes: {}, items: {}, timestamp: now }));
  }
}
// Detalle última partida como ProfilePage: caché local parseada vigente o red.
async function loadLatestDetail(matchId) {
  try {
    const raw = store.get('dotascope_match_cache_v1');
    const entry = raw ? JSON.parse(raw).items?.[String(matchId)] : null;
    if (entry && now - entry.savedAt < 7 * 24 * 3600_000 && entry.data?.version > 0) return entry.data;
  } catch { /* seguir */ }
  const detail = await api.getMatch(matchId);
  if (detail?.version > 0) {
    store.set('dotascope_match_cache_v1', JSON.stringify({
      order: [matchId], items: { [String(matchId)]: { data: detail, savedAt: now } },
    }));
  }
  return detail;
}
// Perfil completo: PlayerContext + usePlayer(wl,héroes todo,rankings,counts)
// + useMatches(200) + Picks héroes 30d + Némesis héroes 15d + constantes +
// detalle de la última partida.
async function loadProfile(accountId) {
  await loadConstants();
  await Promise.all([
    api.getPlayer(accountId), api.getWinLoss(accountId), api.getHeroes(accountId),
    api.getRankings(accountId), api.getCounts(accountId),
    api.getMatches(accountId, { limit: 200 }),
    api.getHeroes(accountId, 30), api.getHeroes(accountId, 15),
  ]);
  await loadLatestDetail(8000);
}
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

const phases = [];
async function phase(name, fn) {
  const before = { ...counters }; const urlBefore = urls.length;
  await fn(); await flush();
  const delta = Object.fromEntries(Object.keys(counters).map((k) => [k, counters[k] - before[k]]));
  phases.push({ fase: name, ...delta, urls: urls.slice(urlBefore).map((u) => u.replace('https://api.opendota.com/api', '')) });
}

const A = 111111; const B = 222222;
await phase('A fria perfil cuenta A', () => loadProfile(A));
now += 30_000;
await phase('B recurrente misma sesion +30s', () => loadProfile(A));
now += 10 * 60_000; api.clearOpenDotaCache(); // reapertura: memoria fuera, localStorage queda
await phase('C reapertura +10min (memoria limpia)', () => loadProfile(A));
await phase('D navegacion heroes/analisis/historial/detalle/meta', async () => {
  await api.getHeroes(A);                              // HeroesPage todo
  await api.getMatches(A, { limit: 100 });             // Análisis
  await api.getRankings(A);                            // Análisis rankings
  await api.getRecentMatches(A);                       // Historial reciente
  await api.getMatches(A, { limit: 20, offset: 20 });  // Historial loadMore
  await loadLatestDetail(8000);                        // detalle misma partida
  await api.getHeroStats();                            // Meta
  await api.getPatchConstants();                       // Meta patch
});
await phase('E ventanas heroes 7/15/30/todo/15/30/todo', async () => {
  for (const d of [7, 15, 30, undefined, 15, 30, undefined]) await api.getHeroes(A, d);
});
now += 180_000;
await phase('F poller 10min (4 ciclos 150s + 2 catch-up visibilidad)', async () => {
  for (let i = 0; i < 4; i++) {
    await api.getRecentMatches(A, { awaitFresh: true, source: 'poller' });
    if (i < 2) { now += 30_000; await api.getRecentMatches(A, { awaitFresh: true, source: 'poller' }); now += 120_000; }
    else now += 150_000;
  }
});
await phase('G vigilante parseo 60s (detalle+job cada 6s, sin parsear)', async () => {
  for (let i = 0; i < 10; i++) {
    await api.getMatch(9001);
    await api.getParseJobStatus(12345);
    now += 6_000;
  }
});
await phase('H cambio a cuenta B (perfil) y vuelta a A', async () => {
  await loadProfile(B);
  await loadProfile(A);
});

console.log(JSON.stringify({ phases, total: counters }, null, 2));
