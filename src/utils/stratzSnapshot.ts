import snapshot from '../data/stratzSnapshot.json';

export interface StratzMatchPlayer {
  accountId: number;
  heroId: number;
  position: number | null;
  lane: string | null;
  isRadiant: boolean;
}

export interface StratzMatch {
  matchId: number;
  start: number;
  win: boolean;
  heroId: number;
  position: number | null;
  lane: string | null;
  mates: string[];
  /** Los 10 jugadores cuando viene de STRATZ en vivo; el snapshot solo trae al foco. */
  players?: StratzMatchPlayer[];
  /** Bracket crudo de STRATZ (en vivo); el snapshot no lo trae. */
  bracket?: number | null;
}

interface StratzSnapshot {
  source: string;
  generatedAt: string;
  note: string;
  accounts: Record<string, { sample: number; matches: StratzMatch[] }>;
}

const data = snapshot as StratzSnapshot;

export const STRATZ_GENERATED_AT = data.generatedAt;
export const STRATZ_NOTE = data.note;

export function stratzMatchesFor(accountId: number): StratzMatch[] | null {
  return data.accounts[String(accountId)]?.matches ?? null;
}

export interface PositionStat {
  position: number;
  games: number;
  wins: number;
  winrate: number;
  topHeroId: number | null;
  topHeroGames: number;
}

export function aggregatePositions(matches: StratzMatch[]): PositionStat[] {
  const byPos = new Map<number, { games: number; wins: number; heroes: Map<number, number> }>();
  for (const m of matches) {
    if (!m.position || m.position < 1 || m.position > 5) continue;
    const e = byPos.get(m.position) ?? { games: 0, wins: 0, heroes: new Map() };
    e.games++;
    if (m.win) e.wins++;
    e.heroes.set(m.heroId, (e.heroes.get(m.heroId) ?? 0) + 1);
    byPos.set(m.position, e);
  }
  return [...byPos.entries()]
    .map(([position, e]) => {
      const top = [...e.heroes.entries()].sort((a, b) => b[1] - a[1])[0];
      return {
        position,
        games: e.games,
        wins: e.wins,
        winrate: e.games ? Math.round((e.wins / e.games) * 100) : 0,
        topHeroId: top ? top[0] : null,
        topHeroGames: top ? top[1] : 0,
      };
    })
    .sort((a, b) => b.games - a.games);
}

export function laneLabel(lane: string | null): string {
  if (lane === 'SAFE_LANE') return 'Safe';
  if (lane === 'MID_LANE') return 'Mid';
  if (lane === 'OFF_LANE') return 'Off';
  if (lane === 'JUNGLE') return 'Jungla';
  return '—';
}

export function aggregateLanes(matches: StratzMatch[]): { lane: string; games: number; wins: number }[] {
  const by = new Map<string, { games: number; wins: number }>();
  for (const m of matches) {
    if (!m.lane) continue;
    const e = by.get(m.lane) ?? { games: 0, wins: 0 };
    e.games++;
    if (m.win) e.wins++;
    by.set(m.lane, e);
  }
  return [...by.entries()].map(([lane, e]) => ({ lane, ...e })).sort((a, b) => b.games - a.games);
}

export function duoStats(matches: StratzMatch[]): { mate: string; games: number; wins: number }[] {
  const by = new Map<string, { games: number; wins: number }>();
  for (const m of matches) {
    for (const mate of m.mates) {
      const e = by.get(mate) ?? { games: 0, wins: 0 };
      e.games++;
      if (m.win) e.wins++;
      by.set(mate, e);
    }
  }
  return [...by.entries()].map(([mate, e]) => ({ mate, ...e })).sort((a, b) => b.games - a.games);
}

/** Posición/línea real por match_id para cruzar con partidas OpenDota. */
export function stratzByMatchId(matches: StratzMatch[] | null): Map<number, StratzMatch> {
  return new Map((matches || []).map((m) => [m.matchId, m]));
}
