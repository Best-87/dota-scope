import type { RecentMatch } from '../api/types';
import { didWin } from './formatting';
import { filterMatches, type MatchModeFilter } from './matchAnalytics';

export type ChartMode = Extract<MatchModeFilter, 'all' | 'ranked' | 'turbo'>;
export type ChartDays = 7 | 14 | 21 | 30;

export interface DayRecord {
  /** Local calendar date (midnight) this bar starts at. */
  date: Date;
  /** Bar label: weekday initial (7d), day of month (14d) or dd/mm (21d/30d). */
  label: string;
  wins: number;
  losses: number;
  /** Calendar days covered by this bar (1 for daily, 3 for grouped). */
  spanDays: number;
}

export interface HeroRecord {
  heroId: number;
  wins: number;
  losses: number;
  games: number;
}

export interface PeriodSummary {
  wins: number;
  losses: number;
  total: number;
  /** Win rate 0-100, rounded. */
  winRate: number;
  /** Win-rate delta in points vs the previous equal-length period; null without prior data. */
  deltaPts: number | null;
  /** Bars, oldest first, today in the last bar. */
  days: DayRecord[];
  maxDayTotal: number;
  bestHero: HeroRecord | null;
  worstHero: HeroRecord | null;
}

export type Last7DaysSummary = PeriodSummary;

const DAY_LABELS = ['D', 'L', 'M', 'X', 'J', 'V', 'S']; // index = Date.getDay()
const DAY_MS = 86400000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Days grouped per bar so the chart stays readable at every range. */
export function bucketSpanDays(days: ChartDays): number {
  return days <= 14 ? 1 : 3;
}

function bucketLabel(date: Date, days: ChartDays): string {
  if (days === 7) return DAY_LABELS[date.getDay()];
  if (days === 14) return String(date.getDate());
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export interface AggregatePeriodOptions {
  days?: ChartDays;
  mode?: ChartMode;
  now?: Date;
  minHeroGames?: number;
}

/**
 * Aggregate the last `days` calendar days (today included) plus the previous
 * equal-length period for the delta, from already-loaded recent matches,
 * filtered by mode with the same semantics as the desktop chart / Racha de
 * Resultados (filterMatches). No fake data: heroes need at least
 * `minHeroGames` games in the window to be highlighted.
 */
export function aggregatePeriod(
  matches: RecentMatch[],
  options: AggregatePeriodOptions = {}
): PeriodSummary {
  const days = options.days ?? 7;
  const mode = options.mode ?? 'all';
  const now = options.now ?? new Date();
  const minHeroGames = options.minHeroGames ?? 3;

  const today = startOfDay(now);
  const windowStart = addDays(today, -(days - 1));
  const prevStart = addDays(windowStart, -days);
  const span = bucketSpanDays(days);
  const bucketCount = Math.ceil(days / span);

  const buckets: DayRecord[] = Array.from({ length: bucketCount }, (_, i) => {
    const date = addDays(windowStart, i * span);
    return { date, label: bucketLabel(date, days), wins: 0, losses: 0, spanDays: span };
  });

  let wins = 0;
  let losses = 0;
  let prevWins = 0;
  let prevLosses = 0;
  const heroes = new Map<number, HeroRecord>();

  for (const m of filterMatches(matches, { mode })) {
    const playedAt = new Date(m.start_time * 1000);
    if (playedAt >= windowStart) {
      const won = didWin(m.player_slot, m.radiant_win);
      if (won) wins++;
      else losses++;
      const dayOffset = Math.round((startOfDay(playedAt).getTime() - windowStart.getTime()) / DAY_MS);
      const bucketIdx = Math.min(bucketCount - 1, Math.max(0, Math.floor(dayOffset / span)));
      if (won) buckets[bucketIdx].wins++;
      else buckets[bucketIdx].losses++;

      const rec = heroes.get(m.hero_id) ?? { heroId: m.hero_id, wins: 0, losses: 0, games: 0 };
      if (won) rec.wins++;
      else rec.losses++;
      rec.games++;
      heroes.set(m.hero_id, rec);
    } else if (playedAt >= prevStart) {
      if (didWin(m.player_slot, m.radiant_win)) prevWins++;
      else prevLosses++;
    }
  }

  const total = wins + losses;
  const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;
  const prevTotal = prevWins + prevLosses;
  const deltaPts =
    prevTotal > 0 && total > 0
      ? Math.round((wins / total - prevWins / prevTotal) * 100)
      : null;

  const eligible = [...heroes.values()].filter((h) => h.games >= minHeroGames);
  const byWr = [...eligible].sort(
    (a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games
  );
  const bestHero = byWr[0] ?? null;
  const worstCandidate = byWr.length > 1 ? byWr[byWr.length - 1] : null;
  // Only flag a "bench" hero when it is actually struggling and not the best.
  const worstHero =
    worstCandidate && worstCandidate.heroId !== bestHero?.heroId && worstCandidate.wins / worstCandidate.games < 0.5
      ? worstCandidate
      : null;

  return {
    wins,
    losses,
    total,
    winRate,
    deltaPts,
    days: buckets,
    maxDayTotal: Math.max(1, ...buckets.map((d) => d.wins + d.losses)),
    bestHero,
    worstHero,
  };
}

/** Back-compat wrapper: last 7 days, all modes. */
export function aggregateLast7Days(
  matches: RecentMatch[],
  now: Date = new Date(),
  minHeroGames = 3
): Last7DaysSummary {
  return aggregatePeriod(matches, { days: 7, mode: 'all', now, minHeroGames });
}
