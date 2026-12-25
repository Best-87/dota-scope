import type { RecentMatch } from '../api/types';
import { didWin } from './formatting';

export interface DayRecord {
  /** Local calendar date (midnight) this bar represents. */
  date: Date;
  /** Spanish weekday initial: L M X J V S D */
  label: string;
  wins: number;
  losses: number;
}

export interface HeroRecord {
  heroId: number;
  wins: number;
  losses: number;
  games: number;
}

export interface Last7DaysSummary {
  wins: number;
  losses: number;
  total: number;
  /** Win rate 0-100, rounded. */
  winRate: number;
  /** Win-rate delta in points vs the previous 7 days; null without prior data. */
  deltaPts: number | null;
  /** 7 days, oldest first, today last. */
  days: DayRecord[];
  maxDayTotal: number;
  bestHero: HeroRecord | null;
  worstHero: HeroRecord | null;
}

const DAY_LABELS = ['D', 'L', 'M', 'X', 'J', 'V', 'S']; // index = Date.getDay()

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Aggregate the last 7 calendar days (today included) plus the previous 7
 * for the delta, from already-loaded recent matches. No fake data: heroes
 * need at least `minHeroGames` games in the window to be highlighted.
 */
export function aggregateLast7Days(
  matches: RecentMatch[],
  now: Date = new Date(),
  minHeroGames = 3
): Last7DaysSummary {
  const today = startOfDay(now);
  const windowStart = new Date(today.getTime() - 6 * 86400000);
  const prevStart = new Date(today.getTime() - 13 * 86400000);

  const days: DayRecord[] = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(windowStart.getTime() + i * 86400000);
    return { date, label: DAY_LABELS[date.getDay()], wins: 0, losses: 0 };
  });

  let wins = 0;
  let losses = 0;
  let prevWins = 0;
  let prevLosses = 0;
  const heroes = new Map<number, HeroRecord>();

  for (const m of matches) {
    const playedAt = new Date(m.start_time * 1000);
    if (playedAt >= windowStart) {
      const won = didWin(m.player_slot, m.radiant_win);
      if (won) wins++;
      else losses++;
      const dayIdx = Math.min(
        6,
        Math.max(0, Math.floor((startOfDay(playedAt).getTime() - windowStart.getTime()) / 86400000))
      );
      if (won) days[dayIdx].wins++;
      else days[dayIdx].losses++;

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
    days,
    maxDayTotal: Math.max(1, ...days.map((d) => d.wins + d.losses)),
    bestHero,
    worstHero,
  };
}
