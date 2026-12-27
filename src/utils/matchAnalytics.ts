import type { MatchDetail, RecentMatch } from '../api/types';
import { calculateKDA, didWin, isRadiant } from './formatting';

export type MatchModeFilter = 'all' | 'standard' | 'ranked' | 'turbo';

export interface MatchFilterOptions {
  mode?: MatchModeFilter;
  windowDays?: number | 'all';
  nowSec?: number;
}

export interface GeneralMatchStats {
  total: number;
  wins: number;
  losses: number;
  winrate: number;
  kills: number;
  deaths: number;
  assists: number;
  avgKda: number;
  avgGpm: number | null;
  avgXpm: number | null;
  avgDuration: number;
}

export interface HeroMatchAggregation {
  heroId: number;
  games: number;
  wins: number;
  losses: number;
  winrate: number;
  kills: number;
  deaths: number;
  assists: number;
  kda: number;
  avgGpm: number | null;
  avgXpm: number | null;
}

export interface LaneMatchAggregation {
  laneRole: number;
  label: string;
  games: number;
  wins: number;
  losses: number;
  winrate: number;
}

export interface MatchStreakStats {
  pills: boolean[];
  wins: number;
  losses: number;
  winrate: number;
  winRun: number;
  consecutiveLosses: number;
  bestWinStreak: number;
  tilt: boolean;
}

const NON_STANDARD_GAME_MODES = new Set([7, 9, 10, 11, 15, 18, 19, 20, 21, 23, 24]);
const NON_STANDARD_LOBBY_TYPES = new Set([1, 3, 4, 8]);

export const LANE_ROLE_LABELS: Record<number, string> = {
  1: 'Safe Lane',
  2: 'Mid Lane',
  3: 'Offlane',
  4: 'Roaming / Jungla',
};

/** Eventos (Circo de la Locura y similares): game_mode 19 / lobby 12.
 *  Se muestran etiquetados en el historial, fuera de toda estadística. */
export function isEventMatch(m: { game_mode?: number; lobby_type?: number }): boolean {
  return m.game_mode === 19 || m.lobby_type === 12;
}
export function excludeEventMatches<T extends { game_mode?: number; lobby_type?: number }>(matches: T[]): T[] {
  return matches.filter((m) => !isEventMatch(m));
}

export function filterMatches(
  matches: RecentMatch[],
  filters: MatchFilterOptions = {}
): RecentMatch[] {
  const { mode = 'all', windowDays = 'all', nowSec = Math.floor(Date.now() / 1000) } = filters;
  const cutoff = windowDays === 'all' ? 0 : nowSec - windowDays * 86400;

  return matches.filter((m) => {
    if (isEventMatch(m)) return false;
    if (cutoff > 0 && m.start_time < cutoff) return false;
    if (mode === 'turbo') return m.game_mode === 23;
    if (mode === 'ranked') return m.lobby_type === 7 && m.game_mode !== 23;
    if (mode === 'standard') {
      return !NON_STANDARD_GAME_MODES.has(m.game_mode) && !NON_STANDARD_LOBBY_TYPES.has(m.lobby_type);
    }
    return true;
  });
}

export function getGeneralStats(input: RecentMatch[]): GeneralMatchStats {
  const matches = excludeEventMatches(input);
  const total = matches.length;
  if (total === 0) {
    return {
      total: 0,
      wins: 0,
      losses: 0,
      winrate: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      avgKda: 0,
      avgGpm: null,
      avgXpm: null,
      avgDuration: 0,
    };
  }

  let wins = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let totalDuration = 0;
  let gpmSum = 0;
  let gpmCount = 0;
  let xpmSum = 0;
  let xpmCount = 0;

  for (const m of matches) {
    if (didWin(m.player_slot, m.radiant_win)) wins++;
    kills += m.kills ?? 0;
    deaths += m.deaths ?? 0;
    assists += m.assists ?? 0;
    totalDuration += m.duration ?? 0;

    if (typeof m.gold_per_min === 'number' && m.gold_per_min > 0) {
      gpmSum += m.gold_per_min;
      gpmCount++;
    }
    if (typeof m.xp_per_min === 'number' && m.xp_per_min > 0) {
      xpmSum += m.xp_per_min;
      xpmCount++;
    }
  }

  const losses = total - wins;
  return {
    total,
    wins,
    losses,
    winrate: Math.round((wins / total) * 100),
    kills,
    deaths,
    assists,
    avgKda: Number(calculateKDA(kills, deaths, assists).toFixed(2)),
    avgGpm: gpmCount > 0 ? Math.round(gpmSum / gpmCount) : null,
    avgXpm: xpmCount > 0 ? Math.round(xpmSum / xpmCount) : null,
    avgDuration: Math.round(totalDuration / total),
  };
}

export function getHeroStats(matches: RecentMatch[]): HeroMatchAggregation[] {
  const heroMap = new Map<
    number,
    {
      heroId: number;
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
    const won = didWin(m.player_slot, m.radiant_win);
    const h = heroMap.get(m.hero_id) ?? {
      heroId: m.hero_id,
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

    h.games++;
    if (won) h.wins++;
    h.kills += m.kills ?? 0;
    h.deaths += m.deaths ?? 0;
    h.assists += m.assists ?? 0;

    if (typeof m.gold_per_min === 'number' && m.gold_per_min > 0) {
      h.gpmSum += m.gold_per_min;
      h.gpmCount++;
    }
    if (typeof m.xp_per_min === 'number' && m.xp_per_min > 0) {
      h.xpmSum += m.xp_per_min;
      h.xpmCount++;
    }

    heroMap.set(m.hero_id, h);
  }

  return Array.from(heroMap.values()).map((h) => ({
    heroId: h.heroId,
    games: h.games,
    wins: h.wins,
    losses: h.games - h.wins,
    winrate: Math.round((h.wins / h.games) * 100),
    kills: h.kills,
    deaths: h.deaths,
    assists: h.assists,
    kda: Number(calculateKDA(h.kills, h.deaths, h.assists).toFixed(2)),
    avgGpm: h.gpmCount > 0 ? Math.round(h.gpmSum / h.gpmCount) : null,
    avgXpm: h.xpmCount > 0 ? Math.round(h.xpmSum / h.xpmCount) : null,
  }));
}

export function getLaneStats(matches: RecentMatch[]): LaneMatchAggregation[] {
  const laneMap = new Map<number, { laneRole: number; games: number; wins: number }>();

  for (const m of matches) {
    if (typeof m.lane_role !== 'number' || m.lane_role < 1 || m.lane_role > 4) continue;
    const won = didWin(m.player_slot, m.radiant_win);
    const l = laneMap.get(m.lane_role) ?? { laneRole: m.lane_role, games: 0, wins: 0 };
    l.games++;
    if (won) l.wins++;
    laneMap.set(m.lane_role, l);
  }

  return Array.from(laneMap.values())
    .map((l) => ({
      laneRole: l.laneRole,
      label: LANE_ROLE_LABELS[l.laneRole] ?? `Línea ${l.laneRole}`,
      games: l.games,
      wins: l.wins,
      losses: l.games - l.wins,
      winrate: Math.round((l.wins / l.games) * 100),
    }))
    .sort((a, b) => b.games - a.games);
}

export function calculateMatchStreaks(
  matches: RecentMatch[],
  recentCount = 20
): MatchStreakStats {
  const recent = matches.slice(0, recentCount);
  const pills = recent.map((m) => didWin(m.player_slot, m.radiant_win));
  const wins = pills.filter(Boolean).length;
  const losses = pills.length - wins;
  const winrate = pills.length > 0 ? Math.round((wins / pills.length) * 100) : 0;

  let consecutiveLosses = 0;
  for (const won of pills) {
    if (!won) consecutiveLosses++;
    else break;
  }

  let winRun = 0;
  for (const won of pills) {
    if (won) winRun++;
    else break;
  }

  let bestWinStreak = 0;
  let currentWinStreak = 0;
  const chronological = [...matches].sort((a, b) => a.start_time - b.start_time);
  for (const m of chronological) {
    if (didWin(m.player_slot, m.radiant_win)) {
      currentWinStreak++;
      if (currentWinStreak > bestWinStreak) bestWinStreak = currentWinStreak;
    } else {
      currentWinStreak = 0;
    }
  }

  return {
    pills,
    wins,
    losses,
    winrate,
    winRun,
    consecutiveLosses,
    bestWinStreak,
    tilt: consecutiveLosses >= 5,
  };
}

export interface MatchRecordEntry {
  value: number;
  matchId: number;
  heroId: number;
  won: boolean;
  startTime: number;
}

export interface BattleReportHighlights {
  totalMatches: number;
  uniqueHeroes: number;
  avgDuration: number;
  shortestMatch: MatchRecordEntry | null;
  longestMatch: MatchRecordEntry | null;
  bestWinStreak: number;
  worstLossStreak: number;
  radiant: { wins: number; losses: number; total: number; winrate: number };
  dire: { wins: number; losses: number; total: number; winrate: number };
  sideDiffPct: number;
  lanes: LaneMatchAggregation[];
  bestLane: LaneMatchAggregation | null;
  records: {
    maxHeroDamage: MatchRecordEntry | null;
    maxHeroHealing: MatchRecordEntry | null;
    maxKills: MatchRecordEntry | null;
    maxGpm: MatchRecordEntry | null;
    maxXpm: MatchRecordEntry | null;
    maxDeaths: MatchRecordEntry | null;
    maxLastHits: MatchRecordEntry | null;
    maxAssists: MatchRecordEntry | null;
    maxTowerDamage: MatchRecordEntry | null;
  };
}

function pickMaxRecord(
  matches: RecentMatch[],
  getter: (m: RecentMatch) => number | null | undefined
): MatchRecordEntry | null {
  let best: MatchRecordEntry | null = null;
  for (const m of matches) {
    const val = getter(m);
    if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) continue;
    if (!best || val > best.value) {
      best = {
        value: val,
        matchId: m.match_id,
        heroId: m.hero_id,
        won: didWin(m.player_slot, m.radiant_win),
        startTime: m.start_time,
      };
    }
  }
  return best;
}

export function getBattleReportHighlights(matches: RecentMatch[]): BattleReportHighlights {
  const totalMatches = matches.length;
  const heroSet = new Set<number>();
  let totalDuration = 0;
  let shortestMatch: MatchRecordEntry | null = null;
  let longestMatch: MatchRecordEntry | null = null;

  let radWins = 0;
  let radLosses = 0;
  let direWins = 0;
  let direLosses = 0;

  let bestWinStreak = 0;
  let curWin = 0;
  let worstLossStreak = 0;
  let curLoss = 0;

  const chronological = [...matches].sort((a, b) => a.start_time - b.start_time);
  for (const m of chronological) {
    const won = didWin(m.player_slot, m.radiant_win);
    if (won) {
      curWin++;
      curLoss = 0;
      if (curWin > bestWinStreak) bestWinStreak = curWin;
    } else {
      curLoss++;
      curWin = 0;
      if (curLoss > worstLossStreak) worstLossStreak = curLoss;
    }
  }

  for (const m of matches) {
    heroSet.add(m.hero_id);
    const won = didWin(m.player_slot, m.radiant_win);
    const rad = isRadiant(m.player_slot);
    if (rad) {
      if (won) radWins++;
      else radLosses++;
    } else {
      if (won) direWins++;
      else direLosses++;
    }

    if (typeof m.duration === 'number' && m.duration > 0) {
      totalDuration += m.duration;
      const entry: MatchRecordEntry = {
        value: m.duration,
        matchId: m.match_id,
        heroId: m.hero_id,
        won,
        startTime: m.start_time,
      };
      if (!shortestMatch || m.duration < shortestMatch.value) shortestMatch = entry;
      if (!longestMatch || m.duration > longestMatch.value) longestMatch = entry;
    }
  }

  const radTotal = radWins + radLosses;
  const direTotal = direWins + direLosses;
  const radWr = radTotal > 0 ? Math.round((radWins / radTotal) * 100) : 0;
  const direWr = direTotal > 0 ? Math.round((direWins / direTotal) * 100) : 0;
  const lanes = getLaneStats(matches);
  const bestLane =
    [...lanes].filter((l) => l.games >= 3).sort((a, b) => b.winrate - a.winrate || b.games - a.games)[0] ??
    lanes[0] ??
    null;

  return {
    totalMatches,
    uniqueHeroes: heroSet.size,
    avgDuration: totalMatches > 0 ? Math.round(totalDuration / totalMatches) : 0,
    shortestMatch,
    longestMatch,
    bestWinStreak,
    worstLossStreak,
    radiant: { wins: radWins, losses: radLosses, total: radTotal, winrate: radWr },
    dire: { wins: direWins, losses: direLosses, total: direTotal, winrate: direWr },
    sideDiffPct: radWr - direWr,
    lanes,
    bestLane,
    records: {
      maxHeroDamage: pickMaxRecord(matches, (m) => m.hero_damage),
      maxHeroHealing: pickMaxRecord(matches, (m) => m.hero_healing),
      maxKills: pickMaxRecord(matches, (m) => m.kills),
      maxGpm: pickMaxRecord(matches, (m) => m.gold_per_min),
      maxXpm: pickMaxRecord(matches, (m) => m.xp_per_min),
      maxDeaths: pickMaxRecord(matches, (m) => m.deaths),
      maxLastHits: pickMaxRecord(matches, (m) => m.last_hits),
      maxAssists: pickMaxRecord(matches, (m) => m.assists),
      maxTowerDamage: pickMaxRecord(matches, (m) => m.tower_damage),
    },
  };
}

export interface MatchMvpResult {
  player_slot: number;
  account_id?: number | null;
  hero_id: number;
  personaname?: string;
  kills: number;
  deaths: number;
  assists: number;
  kda: number;
  gold_per_min: number;
  hero_damage: number;
  score: number;
}

/**
 * Determina el MVP heurístico de una partida completa (`MatchDetail`)
 * priorizando al equipo ganador mediante KDA, participación en kills, GPM, daño y curación.
 */
export function detectMatchMvp(match: MatchDetail | null | undefined): MatchMvpResult | null {
  if (!match || !Array.isArray(match.players) || match.players.length === 0) {
    return null;
  }

  const winningPlayers = match.players.filter(
    (p) => isRadiant(p.player_slot) === Boolean(match.radiant_win)
  );
  const candidates = winningPlayers.length > 0 ? winningPlayers : match.players;

  const teamKills = Math.max(
    1,
    candidates.reduce((sum, p) => sum + (p.kills ?? 0), 0)
  );

  let best: MatchMvpResult | null = null;

  for (const p of candidates) {
    const kills = p.kills ?? 0;
    const deaths = p.deaths ?? 0;
    const assists = p.assists ?? 0;
    const kda = Number(calculateKDA(kills, deaths, assists).toFixed(2));
    const gpm = p.gold_per_min ?? 0;
    const heroDmg = p.hero_damage ?? 0;
    const towerDmg = p.tower_damage ?? 0;
    const healing = p.hero_healing ?? 0;
    const killParticipation = (kills + assists) / teamKills;

    const score =
      kda * 14 +
      killParticipation * 40 +
      gpm * 0.04 +
      heroDmg * 0.0008 +
      towerDmg * 0.0012 +
      healing * 0.001;

    if (!best || score > best.score) {
      best = {
        player_slot: p.player_slot,
        account_id: p.account_id,
        hero_id: p.hero_id,
        personaname: p.personaname,
        kills,
        deaths,
        assists,
        kda,
        gold_per_min: gpm,
        hero_damage: heroDmg,
        score: Number(score.toFixed(2)),
      };
    }
  }

  return best;
}
