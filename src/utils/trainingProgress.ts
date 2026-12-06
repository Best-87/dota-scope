import type { RecentMatch } from '../api/types';
import { didWin } from './formatting';

export type TrainingMetricType =
  | 'max_avg_deaths'
  | 'min_avg_gpm'
  | 'min_avg_kda'
  | 'min_avg_cs_min';

export type TrainingGoalStatus = 'active' | 'achieved' | 'missed';

export interface TrainingGoal {
  id: string;
  accountId: number;
  title: string;
  metric: TrainingMetricType;
  targetValue: number;
  baselineValue: number | null;
  targetGames: number;
  createdAtSec: number;
  baselineMatchId: number;
  note?: string;
}

export interface TrainingGoalEvaluation {
  goal: TrainingGoal;
  evaluatedGames: number;
  validMetricGames: number;
  currentValue: number | null;
  progressPct: number;
  status: TrainingGoalStatus;
  statusLabel: string;
}

export interface TrainingGoalSuggestion {
  key: string;
  title: string;
  metric: TrainingMetricType;
  targetValue: number;
  baselineValue: number;
  targetGames: number;
  rationale: string;
}

export interface PeriodSummary {
  days: 7 | 14 | 30 | 60;
  matchesCount: number;
  wins: number;
  losses: number;
  winrate: number | null;
  avgGpm: number | null;
  avgXpm: number | null;
  avgKda: number | null;
  avgDeaths: number | null;
  trend: 'improving' | 'stable' | 'declining' | 'insufficient_data';
  trendReason: string;
  topHero: {
    heroId: number;
    games: number;
    wins: number;
    winrate: number;
  } | null;
}

export interface WeeklyProgressPoint {
  weekKey: string;
  weekLabel: string;
  games: number;
  wins: number;
  winrate: number;
  avgGpm: number | null;
  avgXpm: number | null;
  avgKda: number;
}

const STORAGE_PREFIX = 'dotascope_training_goals_v1_';

export const METRIC_META: Record<
  TrainingMetricType,
  { label: string; unit: string; comparator: '<=' | '>='; decimals: number }
> = {
  max_avg_deaths: { label: 'Muertes / partida', unit: '', comparator: '<=', decimals: 1 },
  min_avg_gpm: { label: 'GPM promedio', unit: 'GPM', comparator: '>=', decimals: 0 },
  min_avg_kda: { label: 'KDA promedio', unit: 'KDA', comparator: '>=', decimals: 2 },
  min_avg_cs_min: { label: 'CS / minuto', unit: 'CS/m', comparator: '>=', decimals: 1 },
};

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function extractMatchMetric(m: RecentMatch, metric: TrainingMetricType): number | null {
  if (metric === 'max_avg_deaths') {
    return typeof m.deaths === 'number' && Number.isFinite(m.deaths) ? m.deaths : null;
  }
  if (metric === 'min_avg_gpm') {
    return typeof m.gold_per_min === 'number' && Number.isFinite(m.gold_per_min)
      ? m.gold_per_min
      : null;
  }
  if (metric === 'min_avg_kda') {
    if (
      typeof m.kills !== 'number' ||
      typeof m.deaths !== 'number' ||
      typeof m.assists !== 'number'
    ) {
      return null;
    }
    return (m.kills + m.assists) / Math.max(1, m.deaths);
  }
  if (metric === 'min_avg_cs_min') {
    if (
      typeof m.last_hits !== 'number' ||
      typeof m.duration !== 'number' ||
      m.duration <= 60
    ) {
      return null;
    }
    return (m.last_hits * 60) / m.duration;
  }
  return null;
}

export function loadTrainingGoals(accountId: number): TrainingGoal[] {
  if (!accountId || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${accountId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTrainingGoals(accountId: number, goals: TrainingGoal[]): void {
  if (!accountId || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${accountId}`, JSON.stringify(goals));
  } catch {
    /* noop */
  }
}

/**
 * Detecta sugerencias de objetivos basadas en muestra mínima real (>= 8 partidas)
 * sin afirmar causalidad garantizada.
 */
export function detectTrainingGoalSuggestions(
  matches: RecentMatch[]
): TrainingGoalSuggestion[] {
  if (matches.length < 8) return [];

  const suggestions: TrainingGoalSuggestion[] = [];
  const sample = matches.slice(0, Math.min(30, matches.length));
  const losses = sample.filter((m) => !didWin(m.player_slot, m.radiant_win));

  // 1. Exceso de muertes promedio
  const deathVals = sample
    .map((m) => extractMatchMetric(m, 'max_avg_deaths'))
    .filter((v): v is number => v !== null);
  const lossDeathVals = losses
    .map((m) => extractMatchMetric(m, 'max_avg_deaths'))
    .filter((v): v is number => v !== null);

  if (deathVals.length >= 8) {
    const avgDeaths = deathVals.reduce((s, x) => s + x, 0) / deathVals.length;
    const avgLossDeaths =
      lossDeathVals.length >= 3
        ? lossDeathVals.reduce((s, x) => s + x, 0) / lossDeathVals.length
        : avgDeaths;

    if (avgDeaths >= 6.8 || avgLossDeaths >= 8.5) {
      const target = Number(Math.max(4.5, Math.min(6.5, avgDeaths - 1.2)).toFixed(1));
      suggestions.push({
        key: 'reduce_deaths',
        title: `Reducir muertes promedio a <= ${target}/partida`,
        metric: 'max_avg_deaths',
        targetValue: target,
        baselineValue: Number(avgDeaths.toFixed(1)),
        targetGames: 10,
        rationale: `Promedio observado de ${avgDeaths.toFixed(1)} muertes en las últimas ${deathVals.length} partidas (${avgLossDeaths.toFixed(1)} en derrotas). Reducir exposición suele correlacionar con mayor continuidad de juego.`,
      });
    }
  }

  // 2. Caída o margen de mejora en GPM reciente vs bloque previo
  const gpmVals = sample
    .map((m) => extractMatchMetric(m, 'min_avg_gpm'))
    .filter((v): v is number => v !== null);
  if (gpmVals.length >= 10) {
    const half = Math.floor(gpmVals.length / 2);
    const recentGpm = gpmVals.slice(0, half).reduce((s, x) => s + x, 0) / half;
    const prevGpm = gpmVals.slice(half).reduce((s, x) => s + x, 0) / (gpmVals.length - half);
    if (recentGpm < prevGpm - 20 || recentGpm < 450) {
      const target = Math.round(Math.max(recentGpm + 35, prevGpm));
      suggestions.push({
        key: 'boost_gpm',
        title: `Sostener >= ${target} GPM promedio`,
        metric: 'min_avg_gpm',
        targetValue: target,
        baselineValue: Math.round(recentGpm),
        targetGames: 10,
        rationale: `Tu bloque reciente promedia ${Math.round(recentGpm)} GPM (bloque previo: ${Math.round(prevGpm)} GPM). Medir GPM posterior ayuda a evaluar consistencia de farmeo según el rol que juegues.`,
      });
    }
  }

  // 3. KDA o CS/min
  const kdaVals = sample
    .map((m) => extractMatchMetric(m, 'min_avg_kda'))
    .filter((v): v is number => v !== null);
  if (kdaVals.length >= 8) {
    const avgKda = kdaVals.reduce((s, x) => s + x, 0) / kdaVals.length;
    if (avgKda < 2.6) {
      const target = Number(Math.min(3.5, avgKda + 0.5).toFixed(2));
      suggestions.push({
        key: 'improve_kda',
        title: `Alcanzar KDA promedio >= ${target}`,
        metric: 'min_avg_kda',
        targetValue: target,
        baselineValue: Number(avgKda.toFixed(2)),
        targetGames: 10,
        rationale: `KDA medio observado de ${avgKda.toFixed(2)} en ${kdaVals.length} partidas. Evaluar peleas con ventaja numérica puede mejorar este indicador.`,
      });
    }
  }

  const csVals = sample
    .map((m) => extractMatchMetric(m, 'min_avg_cs_min'))
    .filter((v): v is number => v !== null);
  if (csVals.length >= 8 && suggestions.length < 2) {
    const avgCs = csVals.reduce((s, x) => s + x, 0) / csVals.length;
    const target = Number((avgCs + 0.6).toFixed(1));
    suggestions.push({
      key: 'cs_min',
      title: `Superar ${target} CS/min promedio`,
      metric: 'min_avg_cs_min',
      targetValue: target,
      baselineValue: Number(avgCs.toFixed(1)),
      targetGames: 10,
      rationale: `Ritmo actual observado de ${avgCs.toFixed(1)} CS/min. Útil especialmente si juegas posiciones core (Pos 1–3).`,
    });
  }

  return suggestions.slice(0, 3);
}

/**
 * Evalúa el progreso de un objetivo usando solo partidas jugadas DESPUÉS de crearlo.
 */
export function evaluateTrainingGoal(
  goal: TrainingGoal,
  matches: RecentMatch[]
): TrainingGoalEvaluation {
  const subsequent = matches
    .filter((m) => m.match_id > goal.baselineMatchId || m.start_time > goal.createdAtSec)
    .sort((a, b) => a.match_id - b.match_id)
    .slice(0, goal.targetGames);

  const meta = METRIC_META[goal.metric];
  const validValues = subsequent
    .map((m) => extractMatchMetric(m, goal.metric))
    .filter((v): v is number => v !== null);

  const evaluatedGames = subsequent.length;
  const currentValue =
    validValues.length > 0
      ? roundTo(
          validValues.reduce((s, x) => s + x, 0) / validValues.length,
          meta.decimals
        )
      : null;

  const progressPct = Math.min(100, Math.round((evaluatedGames / Math.max(1, goal.targetGames)) * 100));

  let status: TrainingGoalStatus = 'active';
  let statusLabel = `En curso (${evaluatedGames}/${goal.targetGames} partidas)`;

  if (evaluatedGames >= goal.targetGames && currentValue !== null) {
    const passed =
      meta.comparator === '<='
        ? currentValue <= goal.targetValue
        : currentValue >= goal.targetValue;
    status = passed ? 'achieved' : 'missed';
    statusLabel = passed ? 'Cumplido en ventana' : 'No alcanzado en ventana';
  }

  return {
    goal,
    evaluatedGames,
    validMetricGames: validValues.length,
    currentValue,
    progressPct,
    status,
    statusLabel,
  };
}

/**
 * Resume el progreso histórico para ventanas de 7, 14, 30 y 60 días.
 */
export function computeHistoricalPeriod(
  matches: RecentMatch[],
  days: 7 | 14 | 30 | 60,
  nowSec = Math.floor(Date.now() / 1000)
): PeriodSummary {
  const cutoff = nowSec - days * 86_400;
  const inWindow = matches.filter((m) => m.start_time >= cutoff);

  if (inWindow.length === 0) {
    return {
      days,
      matchesCount: 0,
      wins: 0,
      losses: 0,
      winrate: null,
      avgGpm: null,
      avgXpm: null,
      avgKda: null,
      avgDeaths: null,
      trend: 'insufficient_data',
      trendReason: `Sin partidas registradas en los últimos ${days} días.`,
      topHero: null,
    };
  }

  let wins = 0;
  let totalK = 0;
  let totalD = 0;
  let totalA = 0;
  let gpmSum = 0;
  let gpmCount = 0;
  let xpmSum = 0;
  let xpmCount = 0;
  const heroMap = new Map<number, { games: number; wins: number }>();

  for (const m of inWindow) {
    const won = didWin(m.player_slot, m.radiant_win);
    if (won) wins++;
    totalK += m.kills || 0;
    totalD += m.deaths || 0;
    totalA += m.assists || 0;
    if (typeof m.gold_per_min === 'number' && Number.isFinite(m.gold_per_min)) {
      gpmSum += m.gold_per_min;
      gpmCount++;
    }
    if (typeof m.xp_per_min === 'number' && Number.isFinite(m.xp_per_min)) {
      xpmSum += m.xp_per_min;
      xpmCount++;
    }
    const prev = heroMap.get(m.hero_id) || { games: 0, wins: 0 };
    prev.games++;
    if (won) prev.wins++;
    heroMap.set(m.hero_id, prev);
  }

  const losses = inWindow.length - wins;
  const winrate = Math.round((wins / inWindow.length) * 100);
  const avgGpm = gpmCount > 0 ? Math.round(gpmSum / gpmCount) : null;
  const avgXpm = xpmCount > 0 ? Math.round(xpmSum / xpmCount) : null;
  const avgKda = Number(((totalK + totalA) / Math.max(1, totalD)).toFixed(2));
  const avgDeaths = Number((totalD / inWindow.length).toFixed(1));

  // Héroe más efectivo con muestra mínima >= 3 partidas
  const topHeroEntry = Array.from(heroMap.entries())
    .filter(([, s]) => s.games >= 3)
    .map(([heroId, s]) => ({
      heroId,
      games: s.games,
      wins: s.wins,
      winrate: Math.round((s.wins / s.games) * 100),
    }))
    .sort((a, b) => b.winrate - a.winrate || b.games - a.games)[0] ?? null;

  // Tendencia comparando mitad reciente vs mitad anterior dentro de la ventana (requiere >= 6 partidas)
  let trend: PeriodSummary['trend'] = 'insufficient_data';
  let trendReason = `Muestra de ${inWindow.length} partidas (< 6 necesarias para comparar tendencia).`;

  if (inWindow.length >= 6) {
    const sortedNewest = [...inWindow].sort((a, b) => b.start_time - a.start_time);
    const half = Math.floor(sortedNewest.length / 2);
    const recentHalf = sortedNewest.slice(0, half);
    const olderHalf = sortedNewest.slice(half);
    const wrRecent =
      (recentHalf.filter((m) => didWin(m.player_slot, m.radiant_win)).length / recentHalf.length) *
      100;
    const wrOlder =
      (olderHalf.filter((m) => didWin(m.player_slot, m.radiant_win)).length / olderHalf.length) *
      100;
    const delta = Math.round(wrRecent - wrOlder);
    if (delta >= 8) {
      trend = 'improving';
      trendReason = `Subió +${delta} pts de victorias (${Math.round(wrRecent)}% reciente vs ${Math.round(wrOlder)}% previo en la ventana).`;
    } else if (delta <= -8) {
      trend = 'declining';
      trendReason = `Bajó ${delta} pts de victorias (${Math.round(wrRecent)}% reciente vs ${Math.round(wrOlder)}% previo en la ventana).`;
    } else {
      trend = 'stable';
      trendReason = `Rendimiento estable (${Math.round(wrRecent)}% vs ${Math.round(wrOlder)}% en la ventana).`;
    }
  }

  return {
    days,
    matchesCount: inWindow.length,
    wins,
    losses,
    winrate,
    avgGpm,
    avgXpm,
    avgKda,
    avgDeaths,
    trend,
    trendReason,
    topHero: topHeroEntry,
  };
}

/**
 * Agrupa partidas cronológicamente por semanas calendario (lunes como inicio de semana)
 * para graficar evolución de GPM, XPM, KDA y WR%.
 */
export function computeWeeklyProgress(matches: RecentMatch[]): WeeklyProgressPoint[] {
  if (matches.length === 0) return [];

  const buckets = new Map<
    string,
    {
      weekStartSec: number;
      games: number;
      wins: number;
      kills: number;
      deaths: number;
      assists: number;
      gpmSum: number;
      gpmCount: number;
      xpmSum: number;
      xpmCount: number;
    }
  >();

  for (const m of matches) {
    if (!m.start_time || !Number.isFinite(m.start_time)) continue;
    const d = new Date(m.start_time * 1000);
    const utcDay = d.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = (utcDay + 6) % 7;
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diffToMon));
    const weekKey = monday.toISOString().slice(0, 10);

    let bucket = buckets.get(weekKey);
    if (!bucket) {
      bucket = {
        weekStartSec: Math.floor(monday.getTime() / 1000),
        games: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
        gpmSum: 0,
        gpmCount: 0,
        xpmSum: 0,
        xpmCount: 0,
      };
      buckets.set(weekKey, bucket);
    }

    bucket.games++;
    if (didWin(m.player_slot, m.radiant_win)) bucket.wins++;
    bucket.kills += m.kills || 0;
    bucket.deaths += m.deaths || 0;
    bucket.assists += m.assists || 0;
    if (typeof m.gold_per_min === 'number' && Number.isFinite(m.gold_per_min)) {
      bucket.gpmSum += m.gold_per_min;
      bucket.gpmCount++;
    }
    if (typeof m.xp_per_min === 'number' && Number.isFinite(m.xp_per_min)) {
      bucket.xpmSum += m.xp_per_min;
      bucket.xpmCount++;
    }
  }

  return Array.from(buckets.entries())
    .sort(([, a], [, b]) => a.weekStartSec - b.weekStartSec)
    .map(([weekKey, b]) => {
      const [, month, day] = weekKey.split('-');
      return {
        weekKey,
        weekLabel: `Sem ${day}/${month}`,
        games: b.games,
        wins: b.wins,
        winrate: Math.round((b.wins / b.games) * 100),
        avgGpm: b.gpmCount > 0 ? Math.round(b.gpmSum / b.gpmCount) : null,
        avgXpm: b.xpmCount > 0 ? Math.round(b.xpmSum / b.xpmCount) : null,
        avgKda: Number(((b.kills + b.assists) / Math.max(1, b.deaths)).toFixed(2)),
      };
    });
}
