import type { MatchPlayer } from '../api/types';
import type { DotaPosition, TeamRoleOverrides } from './positionDetector';
import type { StratzMatch } from './stratzSnapshot';

export interface StratzMatchRoles {
  overrides: TeamRoleOverrides;
  /** Jugadores de la partida con posición real STRATZ (0–10). */
  covered: number;
  total: number;
  focusPosition: number | null;
  focusLane: string | null;
}

/**
 * Cruza la partida STRATZ (por match_id) con los jugadores OpenDota.
 * En vivo trae los 10; el snapshot solo al jugador foco. Empareja por
 * account_id y, si OpenDota lo trae anónimo, por héroe+equipo (único).
 * Posiciones duplicadas en un equipo se descartan: no se inventa.
 */
export function stratzMatchRoles(
  players: readonly MatchPlayer[] | undefined,
  stratz: StratzMatch | null | undefined,
  focusAccountId?: number | null,
): StratzMatchRoles {
  const total = players?.length ?? 0;
  const empty: StratzMatchRoles = { overrides: {}, covered: 0, total, focusPosition: null, focusLane: null };
  if (!players?.length || !stratz) return empty;

  const entries = stratz.players?.length
    ? stratz.players
    : focusAccountId
      ? [{ accountId: focusAccountId, heroId: stratz.heroId, position: stratz.position, lane: stratz.lane, isRadiant: players.find((p) => p.account_id === focusAccountId)?.player_slot !== undefined ? (players.find((p) => p.account_id === focusAccountId)!.player_slot < 128) : true }]
      : [];

  const radiant: Partial<Record<DotaPosition, number>> = {};
  const dire: Partial<Record<DotaPosition, number>> = {};
  const usedSlots = new Set<number>();
  let covered = 0;
  let focusPosition: number | null = null;
  let focusLane: string | null = null;

  for (const e of entries) {
    if (!e.position || e.position < 1 || e.position > 5) continue;
    const player =
      players.find((p) => p.account_id === e.accountId && !usedSlots.has(p.player_slot)) ??
      players.find((p) => p.hero_id === e.heroId && (p.player_slot < 128) === e.isRadiant && !usedSlots.has(p.player_slot));
    if (!player) continue;
    const team = player.player_slot < 128 ? radiant : dire;
    const pos = e.position as DotaPosition;
    if (team[pos] !== undefined) continue;
    team[pos] = player.player_slot;
    usedSlots.add(player.player_slot);
    covered++;
    if (focusAccountId && player.account_id === focusAccountId) {
      focusPosition = e.position;
      focusLane = e.lane;
    }
  }
  if (focusPosition === null && stratz.position) {
    focusPosition = stratz.position;
    focusLane = stratz.lane;
  }
  return {
    overrides: {
      ...(Object.keys(radiant).length ? { radiant } : {}),
      ...(Object.keys(dire).length ? { dire } : {}),
    },
    covered,
    total,
    focusPosition,
    focusLane,
  };
}
