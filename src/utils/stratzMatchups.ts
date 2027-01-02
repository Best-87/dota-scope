import type { StratzMatch } from './stratzSnapshot';

/**
 * Némesis, víctimas y sinergias calculados desde partidas STRATZ
 * (en vivo con token personal: los 10 jugadores con posición real).
 * Es tu historial personal cruzado con posición/bracket STRATZ,
 * no una tabla global inventada: cada fila declara muestra y winrate.
 */
export interface StratzMatchupEntry {
  heroId: number;
  games: number;
  wins: number;
  losses: number;
  winrate: number;
  /** Posición real más frecuente de ese héroe en la muestra. */
  topPosition: number | null;
  /** Tu posición real más frecuente en esos cruces. */
  myTopPosition: number | null;
  /** Bracket STRATZ más frecuente (número crudo de STRATZ). */
  topBracket: number | null;
  /** Tu héroe más frecuente en esos cruces. */
  myTopHeroId: number | null;
}
export interface StratzMatchupsResult {
  analyzedMatches: number;
  nemesis: StratzMatchupEntry[];
  prey: StratzMatchupEntry[];
  synergies: StratzMatchupEntry[];
  minSampleGames: number;
}
function mode(m: Map<number, number>): number | null {
  let best: number | null = null; let n = 0;
  for (const [k, v] of m) if (v > n) { best = k; n = v; }
  return best;
}
export function computeStratzMatchups(matches: StratzMatch[], accountId: number, opts: { minSampleGames?: number; sinceSeconds?: number } = {}): StratzMatchupsResult {
  const min = opts.minSampleGames ?? 3;
  const acc = { enemy: new Map(), ally: new Map() } as Record<string, Map<number, any>>;
  let analyzed = 0;
  const seen = new Set<number>();
  for (const match of matches || []) {
    if (!match?.players?.length || seen.has(match.matchId)) continue;
    if (opts.sinceSeconds && match.start < opts.sinceSeconds) continue;
    const me = match.players.find((p) => p.accountId === accountId);
    if (!me) continue;
    seen.add(match.matchId); analyzed++;
    for (const p of match.players) {
      if (p.accountId === accountId || !p.heroId) continue;
      const bucket = p.isRadiant === me.isRadiant ? acc.ally : acc.enemy;
      const e = bucket.get(p.heroId) ?? { games: 0, wins: 0, pos: new Map(), myPos: new Map(), bracket: new Map(), myHero: new Map() };
      e.games++; if (match.win) e.wins++;
      if (p.position) e.pos.set(p.position, (e.pos.get(p.position) ?? 0) + 1);
      if (me.position) e.myPos.set(me.position, (e.myPos.get(me.position) ?? 0) + 1);
      if (typeof match.bracket === 'number') e.bracket.set(match.bracket, (e.bracket.get(match.bracket) ?? 0) + 1);
      e.myHero.set(me.heroId, (e.myHero.get(me.heroId) ?? 0) + 1);
      bucket.set(p.heroId, e);
    }
  }
  const entries = (m: Map<number, any>): StratzMatchupEntry[] => [...m.entries()]
    .filter(([, e]) => e.games >= min)
    .map(([heroId, e]) => ({ heroId, games: e.games, wins: e.wins, losses: e.games - e.wins,
      winrate: Math.round((e.wins / e.games) * 100), topPosition: mode(e.pos),
      myTopPosition: mode(e.myPos), topBracket: mode(e.bracket), myTopHeroId: mode(e.myHero) }));
  const enemy = entries(acc.enemy);
  return { analyzedMatches: analyzed, minSampleGames: min,
    nemesis: [...enemy].filter(e=>e.losses>0).sort((a,b)=>a.winrate-b.winrate||b.games-a.games).slice(0,5),
    prey: [...enemy].filter(e=>e.wins>0).sort((a,b)=>b.winrate-a.winrate||b.games-a.games).slice(0,5),
    synergies: entries(acc.ally).filter(e=>e.wins>0).sort((a,b)=>b.winrate-a.winrate||b.games-a.games).slice(0,5) };
}
