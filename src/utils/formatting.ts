/**
 * Formatting and game calculation utilities for DotaScope.
 */

import { GAME_MODES, LANE_ROLES, LOBBY_TYPES, OPENDOTA_CDN, RANK_NAMES, getHeroImageUrl } from './constants';

/**
 * Formats match duration in seconds to "MM:SS" or "H:MM:SS".
 * Example: 2535 -> "42:15", 3725 -> "1:02:05"
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }

  const totalSecs = Math.floor(seconds);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  const paddedSecs = secs.toString().padStart(2, '0');

  if (hrs > 0) {
    const paddedMins = mins.toString().padStart(2, '0');
    return `${hrs}:${paddedMins}:${paddedSecs}`;
  }

  return `${mins}:${paddedSecs}`;
}

/**
 * Formats a UNIX timestamp (seconds or milliseconds) into an exact localized date and time.
 * Example: "24 nov 2026, 17:35" or "24/11/2026 • 17:35"
 */
export function formatMatchDateTime(timestamp: number): string {
  if (!timestamp || Number.isNaN(timestamp)) {
    return 'Fecha desconocida';
  }

  const ms = timestamp < 1e11 ? timestamp * 1000 : timestamp;
  const date = new Date(ms);

  return date.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * Formats a UNIX timestamp into exact date only (e.g., "24 nov 2026").
 */
export function formatExactDate(timestamp: number): string {
  if (!timestamp || Number.isNaN(timestamp)) {
    return 'Fecha desconocida';
  }

  const ms = timestamp < 1e11 ? timestamp * 1000 : timestamp;
  const date = new Date(ms);

  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Formats a UNIX timestamp into exact time only (e.g., "17:35").
 */
export function formatExactTime(timestamp: number): string {
  if (!timestamp || Number.isNaN(timestamp)) {
    return '--:--';
  }

  const ms = timestamp < 1e11 ? timestamp * 1000 : timestamp;
  const date = new Date(ms);

  return date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * Formats a UNIX timestamp (seconds or milliseconds) into relative time.
 * Example: "just now", "45 minutes ago", "2 hours ago", "3 days ago", "1 month ago"
 */
export function formatTimeAgo(timestamp: number): string {
  if (!timestamp || Number.isNaN(timestamp)) {
    return 'Desconocido';
  }

  // OpenDota match start_time is in seconds; check if < 10^11 to convert to ms
  const ms = timestamp < 1e11 ? timestamp * 1000 : timestamp;
  const elapsedSeconds = Math.floor((Date.now() - ms) / 1000);

  if (elapsedSeconds < 60) {
    return 'justo ahora';
  }

  const minutes = Math.floor(elapsedSeconds / 60);
  if (minutes < 60) {
    return minutes === 1 ? 'hace 1 minuto' : `hace ${minutes} minutos`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return hours === 1 ? 'hace 1 hora' : `hace ${hours} horas`;
  }

  const days = Math.floor(hours / 24);
  if (days < 30) {
    return days === 1 ? 'hace 1 día' : `hace ${days} días`;
  }

  const months = Math.floor(days / 30);
  if (months < 12) {
    return months === 1 ? 'hace 1 mes' : `hace ${months} meses`;
  }

  const years = Math.floor(days / 365);
  return years === 1 ? 'hace 1 año' : `hace ${years} años`;
}

/**
 * Formats kills, deaths, and assists as a slash-delimited string.
 * Example: formatKDA(12, 3, 8) -> "12/3/8"
 */
export function formatKDA(
  kills: number = 0,
  deaths: number = 0,
  assists: number = 0
): string {
  const k = Number.isFinite(kills) ? kills : 0;
  const d = Number.isFinite(deaths) ? deaths : 0;
  const a = Number.isFinite(assists) ? assists : 0;
  return `${k}/${d}/${a}`;
}

/**
 * Calculates Kill-Death-Assist ratio.
 * Formula: (kills + assists) / max(deaths, 1) rounded to 2 decimal places.
 */
export function calculateKDA(
  kills: number = 0,
  deaths: number = 0,
  assists: number = 0
): number {
  const k = Number.isFinite(kills) ? kills : 0;
  const d = Math.max(Number.isFinite(deaths) ? deaths : 0, 1);
  const a = Number.isFinite(assists) ? assists : 0;
  return Number(((k + a) / d).toFixed(2));
}

/**
 * Converts a Dota 2 rank tier number into human-readable medal and stars.
 * Example: 63 -> "Ancient 3", 80 -> "Immortal", null/0 -> "Unranked"
 */
export function getRankName(rankTier?: number | null): string {
  if (!rankTier || rankTier <= 0) {
    return 'Unranked';
  }

  const tier = Math.floor(rankTier / 10);
  const stars = rankTier % 10;

  if (tier >= 8) {
    return 'Immortal';
  }

  const medalName = RANK_NAMES[tier - 1];
  if (!medalName) {
    return 'Unknown';
  }

  return stars > 0 ? `${medalName} ${stars}` : medalName;
}

/**
 * Returns human-readable game mode name.
 * Example: 22 -> "Ranked All Pick", 23 -> "Turbo"
 */
export function getGameModeName(gameMode: number): string {
  return GAME_MODES[gameMode] || `Game Mode ${gameMode}`;
}

/**
 * Returns human-readable lobby type name.
 * Example: 7 -> "Ranked", 0 -> "Normal"
 */
export function getLobbyTypeName(lobbyType: number): string {
  return LOBBY_TYPES[lobbyType] || `Lobby ${lobbyType}`;
}

/**
 * Etiqueta compacta del tipo de partida para cabeceras de tarjeta:
 * modo siempre, y lobby solo cuando aporta algo no redundante
 * (Battle Cup, Practice…), nunca "Ranked All Pick · Ranked" ni "Turbo · Normal".
 */
export function formatMatchTypeLabel(gameMode: number, lobbyType: number): string {
  const mode = getGameModeName(gameMode);
  const lobby = getLobbyTypeName(lobbyType);
  if (mode === 'Unknown') return lobby;
  if (lobby === 'Normal' || lobby === 'Ranked' || lobby === mode || mode.includes(lobby)) {
    return mode;
  }
  return `${mode} · ${lobby}`;
}

/**
 * Returns human-readable lane role name.
 * Example: 1 -> "Safe Lane", 2 -> "Mid Lane", 3 -> "Off Lane", 4 -> "Jungle"
 */
export function getLaneRoleName(laneRole: number): string {
  return LANE_ROLES[laneRole] || 'Unknown';
}

/**
 * Determines whether a player slot belongs to Radiant.
 * Radiant slots: 0-4 (player_slot < 128)
 * Dire slots: 128-132 (player_slot >= 128)
 */
export function isRadiant(playerSlot: number): boolean {
  return (playerSlot & 128) === 0;
}

/**
 * Determines whether the player won the match.
 * Compares the player's team against match radiant_win.
 */
export function didWin(playerSlot: number, radiantWin: boolean): boolean {
  return isRadiant(playerSlot) === Boolean(radiantWin);
}

/**
 * Resolves full Steam CDN portrait URL for a hero given OpenDota hero constants map.
 */
export function resolveHeroPortraitUrl(
  heroes: Record<number, { img?: string; icon?: string } | undefined> | null | undefined,
  heroId: number
): string {
  const hero = heroes?.[heroId];
  if (!hero) return '';
  return getHeroImageUrl(hero.img || hero.icon || '');
}

/**
 * Resolves Valve's official full-body hero render (1440x1440 transparent PNG) from OpenDota constants.
 */
export function resolveHeroFullBodyUrl(
  heroes: Record<number, { name?: string; img?: string; icon?: string } | undefined> | null | undefined,
  heroId: number
): string {
  const hero = heroes?.[heroId];
  if (!hero) return '';

  let heroKey = '';
  if (typeof hero.name === 'string' && hero.name.startsWith('npc_dota_hero_')) {
    heroKey = hero.name.replace(/^npc_dota_hero_/, '');
  } else if (typeof hero.img === 'string') {
    const match = hero.img.match(/\/heroes\/([^/?]+)\./);
    if (match) heroKey = match[1];
  }

  if (!heroKey) return '';
  return `${OPENDOTA_CDN}/apps/dota2/videos/dota_react/heroes/renders/${heroKey}.png`;
}

/**
 * Formats a match timestamp as "HOY HH:mm", "AYER HH:mm", or "15 DIC HH:mm" in Spanish.
 */
export function formatRelativeDayTime(timestamp: number): string {
  if (!timestamp || Number.isNaN(timestamp)) return '';
  const ms = timestamp < 1e11 ? timestamp * 1000 : timestamp;
  const target = new Date(ms);
  const timeStr = target.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / 86400000);

  if (dayDiff === 0) return `HOY ${timeStr}`;
  if (dayDiff === 1) return `AYER ${timeStr}`;

  const datePart = target
    .toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })
    .replace('.', '')
    .toUpperCase();
  return `${datePart} ${timeStr}`;
}

/**
 * Resolves OpenDota rank medal and star overlay icon URLs for a Valve rank_tier.
 */
export function getRankMedalIcons(rankTier?: number | null): {
  iconUrl: string;
  starUrl: string | null;
} {
  if (!rankTier || !Number.isFinite(rankTier) || rankTier <= 0) {
    return {
      iconUrl: 'https://www.opendota.com/assets/images/dota2/rank_icons/rank_icon_0.png',
      starUrl: null,
    };
  }
  const tier = Math.min(8, Math.max(1, Math.floor(rankTier / 10)));
  const stars = rankTier % 10;
  return {
    iconUrl: `https://www.opendota.com/assets/images/dota2/rank_icons/rank_icon_${tier}.png`,
    starUrl:
      tier <= 7 && stars >= 1 && stars <= 5
        ? `https://www.opendota.com/assets/images/dota2/rank_icons/rank_star_${stars}.png`
        : null,
  };
}

/**
 * Counts how many of the 11 team towers remain standing from a Dota 2 tower_status bitmask.
 */
export function countStandingTowers(bitmask?: number | null): number | null {
  if (typeof bitmask !== 'number' || !Number.isFinite(bitmask) || bitmask < 0) return null;
  let bits = Math.floor(bitmask) & 0x7ff;
  let standing = 0;
  while (bits > 0) {
    standing += bits & 1;
    bits >>= 1;
  }
  return standing;
}
