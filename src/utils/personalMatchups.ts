import type { MatchDetail } from '../api/types';
import { didWin, isRadiant } from './formatting';
import { detectTeamPositions, type DotaPosition } from './positionDetector';

export interface PersonalMatchupEntry {
  enemyHeroId: number;
  games: number;
  wins: number;
  losses: number;
  winrate: number;
  avgKda: number;
}

export interface PersonalMatchupsResult {
  analyzedMatches: number;
  totalEncounters: number;
  favorable: PersonalMatchupEntry[];
  unfavorable: PersonalMatchupEntry[];
  allQualified: PersonalMatchupEntry[];
  minSampleGames: number;
}

/**
 * Calcula estadísticas de enfrentamientos personales contra héroes enemigos
 * usando partidas detalladas cacheadas (IndexedDB / localStorage) y detección
 * unificada de posiciones (`detectTeamPositions`).
 * Exige una muestra mínima (`>= 5` partidas por defecto) para evitar ruido.
 */
export function computePersonalMatchups(options: {
  detailedMatches: MatchDetail[];
  accountId: number;
  myHeroId?: number | null;
  positionFilter?: DotaPosition | 'all';
  minSampleGames?: number;
}): PersonalMatchupsResult {
  const {
    detailedMatches,
    accountId,
    myHeroId = null,
    positionFilter = 'all',
    minSampleGames = 5,
  } = options;

  const acc = new Map<
    number,
    { games: number; wins: number; kills: number; deaths: number; assists: number }
  >();
  const seenMatchIds = new Set<number>();
  let analyzedMatches = 0;

  for (const match of detailedMatches) {
    if (!match?.match_id || !Array.isArray(match.players) || seenMatchIds.has(match.match_id)) {
      continue;
    }
    seenMatchIds.add(match.match_id);

    const me = match.players.find((p) => p.account_id === accountId);
    if (!me) continue;
    if (myHeroId && me.hero_id !== myHeroId) continue;

    const myRadiant = isRadiant(me.player_slot);
    if (positionFilter !== 'all') {
      const teamPlayers = match.players.filter((p) => isRadiant(p.player_slot) === myRadiant);
      const posMap = detectTeamPositions(teamPlayers);
      let myPos: DotaPosition | null = null;
      posMap.forEach((info, pos) => {
        if (info.player.player_slot === me.player_slot) {
          myPos = pos;
        }
      });
      if (myPos !== positionFilter) continue;
    }

    analyzedMatches++;
    const won = didWin(me.player_slot, match.radiant_win);
    const enemies = match.players.filter((p) => isRadiant(p.player_slot) !== myRadiant);

    for (const enemy of enemies) {
      if (!enemy.hero_id || enemy.hero_id <= 0) continue;
      const cur = acc.get(enemy.hero_id) || {
        games: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
      };
      cur.games++;
      if (won) cur.wins++;
      cur.kills += me.kills || 0;
      cur.deaths += me.deaths || 0;
      cur.assists += me.assists || 0;
      acc.set(enemy.hero_id, cur);
    }
  }

  const allEntries: PersonalMatchupEntry[] = Array.from(acc.entries()).map(([enemyHeroId, s]) => ({
    enemyHeroId,
    games: s.games,
    wins: s.wins,
    losses: s.games - s.wins,
    winrate: Number(((s.wins / s.games) * 100).toFixed(1)),
    avgKda: Number(((s.kills + s.assists) / Math.max(1, s.deaths)).toFixed(2)),
  }));

  const allQualified = allEntries.filter((e) => e.games >= minSampleGames);
  const favorable = [...allQualified]
    .sort((a, b) => b.winrate - a.winrate || b.games - a.games)
    .slice(0, 6);
  const unfavorable = [...allQualified]
    .sort((a, b) => a.winrate - b.winrate || b.games - a.games)
    .slice(0, 6);

  return {
    analyzedMatches,
    totalEncounters: acc.size,
    favorable,
    unfavorable,
    allQualified,
    minSampleGames,
  };
}
