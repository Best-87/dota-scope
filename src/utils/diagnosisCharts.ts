import type { MatchDetail, MatchPlayer } from '../api/types';

/** Agregaciones puras del Diagnóstico v2. Solo hechos de OpenDota;
 *  lo que falta (sin parsear) devuelve vacío/N/D, nunca se inventa. */

export const isRadiant = (p: MatchPlayer) => p.player_slot < 128;
export const teamOf = (m: MatchDetail, radiant: boolean) =>
  (m.players || []).filter((p) => isRadiant(p) === radiant);
export const sumBy = (ps: MatchPlayer[], f: (p: MatchPlayer) => number | undefined) =>
  ps.reduce((a, p) => a + (f(p) || 0), 0);

export interface AdvPoint { min: number; oro: number | null; xp: number | null }
export function advantageSeries(m: MatchDetail, targetRadiant: boolean): AdvPoint[] {
  const gold = Array.isArray(m.radiant_gold_adv) ? m.radiant_gold_adv : [];
  const xp = Array.isArray(m.radiant_xp_adv) ? m.radiant_xp_adv : [];
  const n = Math.max(gold.length, xp.length);
  const s = targetRadiant ? 1 : -1;
  return Array.from({ length: n }, (_, i) => ({
    min: i,
    oro: typeof gold[i] === 'number' ? gold[i] * s : null,
    xp: typeof xp[i] === 'number' ? xp[i] * s : null,
  }));
}

export interface VisionBucket { tramo: string; obsEquipo: number; senEquipo: number; obsRival: number; senRival: number }
/** Wards colocados por tramo de 10 min desde obs_log/sen_log (parseada). */
export function visionBuckets(m: MatchDetail, targetRadiant: boolean): VisionBucket[] {
  const mins = Math.max(10, Math.ceil((m.duration || 0) / 60));
  const buckets: VisionBucket[] = [];
  for (let start = 0; start < mins; start += 10) {
    buckets.push({ tramo: `${start}–${Math.min(start + 10, mins)}`, obsEquipo: 0, senEquipo: 0, obsRival: 0, senRival: 0 });
  }
  const add = (ps: MatchPlayer[], obsKey: 'obsEquipo' | 'obsRival', senKey: 'senEquipo' | 'senRival') => {
    for (const p of ps) {
      for (const e of p.obs_log || []) { const b = buckets[Math.floor(Math.max(0, e.time) / 600)]; if (b) b[obsKey]++; }
      for (const e of p.sen_log || []) { const b = buckets[Math.floor(Math.max(0, e.time) / 600)]; if (b) b[senKey]++; }
    }
  };
  add(teamOf(m, targetRadiant), 'obsEquipo', 'senEquipo');
  add(teamOf(m, !targetRadiant), 'obsRival', 'senRival');
  return buckets.some((b) => b.obsEquipo + b.senEquipo + b.obsRival + b.senRival > 0) ? buckets : [];
}

export interface Checkpoint { min: number; oroEquipo: number | null; oroRival: number | null; xpEquipo: number | null; xpRival: number | null; lhEquipo: number | null; lhRival: number | null }
/** Oro/XP/LH acumulados del equipo en minutos clave (gold_t/xp_t/lh_t). */
export function checkpoints(m: MatchDetail, targetRadiant: boolean): Checkpoint[] {
  const at = (ps: MatchPlayer[], key: 'gold_t' | 'xp_t' | 'lh_t', min: number) => {
    const vals = ps.map((p) => p[key]?.[min]).filter((v): v is number => typeof v === 'number');
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };
  const team = teamOf(m, targetRadiant), rival = teamOf(m, !targetRadiant);
  return [10, 20, 30].filter((min) => min * 60 <= (m.duration || 0) + 60).map((min) => ({
    min,
    oroEquipo: at(team, 'gold_t', min), oroRival: at(rival, 'gold_t', min),
    xpEquipo: at(team, 'xp_t', min), xpRival: at(rival, 'xp_t', min),
    lhEquipo: at(team, 'lh_t', min), lhRival: at(rival, 'lh_t', min),
  })).filter((c) => c.oroEquipo !== null || c.xpEquipo !== null);
}

export interface ObjectiveEvent { time: number; label: string; team: 'equipo' | 'rival' | null }
const OBJECTIVE_LABELS: Record<string, string> = {
  CHAT_MESSAGE_ROSHAN_KILL: 'Roshan',
  CHAT_MESSAGE_AEGIS: 'Aegis recogida',
  CHAT_MESSAGE_AEGIS_STOLEN: 'Aegis robada',
  CHAT_MESSAGE_FIRSTBLOOD: 'First blood',
  building_kill: 'Estructura destruida',
  CHAT_MESSAGE_TOWER_KILL: 'Torre destruida',
  CHAT_MESSAGE_BARRACKS_KILL: 'Barracas destruidas',
};
/** Objetivos con hora (objectives de OpenDota, solo parseada). team 2=Radiant, 3=Dire. */
export function objectiveEvents(m: MatchDetail, targetRadiant: boolean): ObjectiveEvent[] {
  return (m.objectives || [])
    .filter((o) => typeof o?.time === 'number' && o?.type)
    .map((o) => ({
      time: o.time,
      label: (OBJECTIVE_LABELS[o.type] || o.type) + (o.key ? ` · ${String(o.key).replace(/^npc_dota_/, '')}` : ''),
      team: o.team === 2 || o.team === 3 ? (((o.team === 2) === targetRadiant) ? 'equipo' as const : 'rival' as const) : null,
    }))
    .sort((a, b) => a.time - b.time);
}

export interface TeamfightSummary { start: number; end: number; deaths: number; goldEquipo: number; goldRival: number; xpEquipo: number; xpRival: number }
/** Peleas (teamfights parseada). players va en orden de slot: 0–4 Radiant, 5–9 Dire. */
export function teamfightSummaries(m: MatchDetail, targetRadiant: boolean): TeamfightSummary[] {
  return (m.teamfights || []).filter((t) => typeof t?.start === 'number').map((t) => {
    const ps = t.players || [];
    const rad = ps.slice(0, 5), dire = ps.slice(5, 10);
    const [eq, rv] = targetRadiant ? [rad, dire] : [dire, rad];
    const sum = (arr: typeof ps, k: 'gold_delta' | 'xp_delta') => arr.reduce((a, p) => a + (p?.[k] || 0), 0);
    return {
      start: t.start, end: t.end ?? t.start, deaths: t.deaths ?? ps.reduce((a, p) => a + (p?.deaths || 0), 0),
      goldEquipo: sum(eq, 'gold_delta'), goldRival: sum(rv, 'gold_delta'),
      xpEquipo: sum(eq, 'xp_delta'), xpRival: sum(rv, 'xp_delta'),
    };
  }).sort((a, b) => a.start - b.start);
}

export const BENCHMARK_LABELS: Record<string, string> = {
  gold_per_min: 'GPM', xp_per_min: 'XPM', kills_per_min: 'Kills/min',
  last_hits_per_min: 'LH/min', hero_damage_per_min: 'Daño héroe/min',
  tower_damage_per_min: 'Daño torres/min', hero_healing_per_min: 'Curación/min',
  stuns_per_min: 'Stuns/min', lhten: 'LH min 10',
};
export function benchmarkRows(p: MatchPlayer | undefined) {
  if (!p?.benchmarks) return [];
  return Object.entries(BENCHMARK_LABELS)
    .filter(([k]) => typeof p.benchmarks?.[k]?.pct === 'number')
    .map(([k, label]) => ({ label, raw: p.benchmarks![k].raw, pct: Math.round(p.benchmarks![k].pct * 100) }));
}

export const fmtTime = (sec: number) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.floor(Math.max(0, sec) % 60)).padStart(2, '0')}`;
