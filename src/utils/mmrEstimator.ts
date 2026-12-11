import type { Player, RecentMatch } from '../api/types';
import { RANK_NAMES } from './constants';

export const MMR_UPDATED_EVENT = 'dotascope:mmr-updated';
const MANUAL_MMR_STORAGE_PREFIX = 'dotascope_manual_mmr_';

export interface MmrRange {
  min: number;
  /** null cuando el límite superior es abierto (Immortal 5,620+) */
  max: number | null;
  tier: number;
  stars: number;
  label: string;
}

export type MmrSource =
  | 'manual_exact'
  | 'legacy_official'
  | 'medal_refined'
  | 'ranked_lobbies'
  | 'computed_opendota'
  | 'unavailable';

export type MmrConfidence = 'exact' | 'high' | 'medium' | 'low' | 'none';

export interface MmrSignals {
  manualMmr: number | null;
  manualUpdatedAt: number | null;
  legacyOfficialMmr: number | null;
  rankTier: number | null;
  leaderboardRank: number | null;
  medalRange: MmrRange | null;
  computedMmr: number | null;
  computedMmrTurbo: number | null;
  computedMmrConsistentWithMedal: boolean | null;
  rankedLobbySampleSize: number;
  rankedLobbyMmr: number | null;
}

export interface MmrResolution {
  mmr: number | null;
  isExact: boolean;
  isFloorOnly: boolean;
  displayValue: string;
  shortLabel: string;
  source: MmrSource;
  sourceLabel: string;
  confidence: MmrConfidence;
  confidenceLabel: string;
  medalRange: MmrRange | null;
  signals: MmrSignals;
  limitationNote: string;
}

export interface ManualMmrRecord {
  mmr: number;
  updatedAt: number;
}

const HERALD_TO_ANCIENT_BASE: Record<number, number> = {
  1: 0,    // Herald: 0 - 769
  2: 770,  // Guardian: 770 - 1539
  3: 1540, // Crusader: 1540 - 2309
  4: 2310, // Archon: 2310 - 3079
  5: 3080, // Legend: 3080 - 3849
  6: 3850, // Ancient: 3850 - 4619
};

function formatMedalLabel(tier: number, stars: number): string {
  if (tier >= 8) return 'Immortal';
  const name = RANK_NAMES[tier - 1] ?? 'Unknown';
  return stars > 0 ? `${name} ${stars}` : name;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Devuelve el rango oficial aproximado de MMR (escala Valve / Glicko-2) para un `rank_tier`.
 * - Herald a Ancient: 154 MMR por estrella (770 MMR por medalla).
 * - Divine (tier 7): 200 MMR por estrella (4,620 a 5,619 MMR).
 * - Immortal (tier 8): 5,620+ MMR sin techo fijo público.
 */
export function getMedalMmrRange(rankTier?: number | null): MmrRange | null {
  if (!rankTier || !Number.isFinite(rankTier) || rankTier < 10) {
    return null;
  }

  const tier = Math.floor(rankTier / 10);
  if (tier < 1) return null;

  if (tier >= 8) {
    return {
      min: 5620,
      max: null,
      tier: 8,
      stars: 0,
      label: 'Immortal',
    };
  }

  const rawStars = Math.round(rankTier % 10);
  const stars = clamp(rawStars === 0 ? 1 : rawStars, 1, 5);

  if (tier === 7) {
    // Divine usa pasos de 200 MMR por estrella hasta 5,620 (Immortal)
    const min = 4620 + (stars - 1) * 200;
    return {
      min,
      max: min + 199,
      tier,
      stars,
      label: formatMedalLabel(tier, stars),
    };
  }

  const tierBase = HERALD_TO_ANCIENT_BASE[tier];
  if (tierBase === undefined) return null;

  const min = tierBase + (stars - 1) * 154;
  return {
    min,
    max: min + 153,
    tier,
    stars,
    label: formatMedalLabel(tier, stars),
  };
}

/**
 * Punto medio oficial del rango de la medalla (o 5,620 como piso para Immortal).
 */
export function estimateMmrFromRankTier(rankTier?: number | null): number | null {
  const range = getMedalMmrRange(rankTier);
  if (!range) return null;
  if (range.max === null) return range.min;
  return Math.round((range.min + range.max) / 2);
}

/**
 * Estima el MMR reciente a partir de las últimas partidas Ranked (`lobby_type === 7`)
 * con `average_rank` disponible, ponderando más las partidas más recientes.
 */
export function computeRankedLobbyMmr(matches?: RecentMatch[] | null): {
  mmr: number | null;
  sampleSize: number;
  allImmortalLobbies: boolean;
} {
  if (!Array.isArray(matches) || matches.length === 0) {
    return { mmr: null, sampleSize: 0, allImmortalLobbies: false };
  }

  const recentRanked = [...matches]
    .filter(
      (m) =>
        m.lobby_type === 7 &&
        typeof m.average_rank === 'number' &&
        Number.isFinite(m.average_rank) &&
        m.average_rank >= 10
    )
    .sort((a, b) => (b.start_time || 0) - (a.start_time || 0))
    .slice(0, 15);

  if (recentRanked.length === 0) {
    return { mmr: null, sampleSize: 0, allImmortalLobbies: false };
  }

  let weightedSum = 0;
  let weightTotal = 0;
  let immortalCount = 0;

  recentRanked.forEach((m, idx) => {
    const est = estimateMmrFromRankTier(m.average_rank);
    if (est === null) return;
    if ((m.average_rank ?? 0) >= 80) immortalCount++;
    const weight = recentRanked.length - idx;
    weightedSum += est * weight;
    weightTotal += weight;
  });

  if (weightTotal === 0) {
    return { mmr: null, sampleSize: 0, allImmortalLobbies: false };
  }

  return {
    mmr: Math.round(weightedSum / weightTotal),
    sampleSize: recentRanked.length,
    allImmortalLobbies: immortalCount === recentRanked.length,
  };
}

export function getManualMmrRecord(accountId?: number | null): ManualMmrRecord | null {
  if (!accountId || !Number.isFinite(accountId) || typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(`${MANUAL_MMR_STORAGE_PREFIX}${accountId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ManualMmrRecord>;
    if (
      typeof parsed.mmr === 'number' &&
      Number.isFinite(parsed.mmr) &&
      parsed.mmr > 0 &&
      parsed.mmr <= 20000
    ) {
      return {
        mmr: Math.round(parsed.mmr),
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function loadManualMmr(accountId?: number | null): number | null {
  return getManualMmrRecord(accountId)?.mmr ?? null;
}

export function saveManualMmr(accountId: number, mmr: number): ManualMmrRecord | null {
  if (!accountId || !Number.isFinite(mmr) || mmr <= 0 || mmr > 20000) {
    return null;
  }
  const record: ManualMmrRecord = {
    mmr: Math.round(mmr),
    updatedAt: Date.now(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        `${MANUAL_MMR_STORAGE_PREFIX}${accountId}`,
        JSON.stringify(record)
      );
      window.dispatchEvent(new CustomEvent(MMR_UPDATED_EVENT, { detail: { accountId } }));
    } catch {
      // Ignore storage errors
    }
  }
  return record;
}

export function clearManualMmr(accountId: number): void {
  if (!accountId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${MANUAL_MMR_STORAGE_PREFIX}${accountId}`);
    window.dispatchEvent(new CustomEvent(MMR_UPDATED_EVENT, { detail: { accountId } }));
  } catch {
    // Ignore storage errors
  }
}

export interface ResolvePlayerMmrInput {
  player: Player | null | undefined;
  matches?: RecentMatch[] | null;
  manualMmrRecord?: ManualMmrRecord | null;
}

const PUBLIC_API_LIMITATION =
  'Valve no expone el MMR numérico exacto en APIs públicas (ni siquiera con historial público): sólo publica medalla/estrellas (rank_tier) y puesto Immortal.';

/**
 * Resuelve el MMR de un jugador combinando todas las fuentes reales de OpenDota
 * con validación de coherencia y separación estricta entre valor exacto y estimado.
 */
export function resolvePlayerMmr({
  player,
  matches,
  manualMmrRecord,
}: ResolvePlayerMmrInput): MmrResolution {
  const rankTier =
    typeof player?.rank_tier === 'number' && Number.isFinite(player.rank_tier) && player.rank_tier > 0
      ? player.rank_tier
      : null;

  const leaderboardRank =
    typeof player?.leaderboard_rank === 'number' &&
    Number.isFinite(player.leaderboard_rank) &&
    player.leaderboard_rank > 0
      ? player.leaderboard_rank
      : null;

  const medalRange = getMedalMmrRange(rankTier);

  const rawLegacy =
    player?.solo_competitive_rank && Number.isFinite(player.solo_competitive_rank) && player.solo_competitive_rank > 0
      ? Math.round(player.solo_competitive_rank)
      : player?.competitive_rank && Number.isFinite(player.competitive_rank) && player.competitive_rank > 0
        ? Math.round(player.competitive_rank)
        : null;

  const rawComputed =
    typeof player?.computed_mmr === 'number' && Number.isFinite(player.computed_mmr) && player.computed_mmr > 0
      ? Math.round(player.computed_mmr)
      : typeof player?.mmr_estimate?.estimate === 'number' &&
          Number.isFinite(player.mmr_estimate.estimate) &&
          player.mmr_estimate.estimate > 0
        ? Math.round(player.mmr_estimate.estimate)
        : null;

  const rawComputedTurbo =
    typeof player?.computed_mmr_turbo === 'number' &&
    Number.isFinite(player.computed_mmr_turbo) &&
    player.computed_mmr_turbo > 0
      ? Math.round(player.computed_mmr_turbo)
      : null;

  const lobbyEst = computeRankedLobbyMmr(matches);

  let computedMmrConsistentWithMedal: boolean | null = null;
  if (medalRange && rawComputed !== null) {
    computedMmrConsistentWithMedal =
      medalRange.max === null
        ? rawComputed >= medalRange.min
        : rawComputed >= medalRange.min - 250 && rawComputed <= medalRange.max + 250;
  }

  const manualMmr =
    manualMmrRecord &&
    Number.isFinite(manualMmrRecord.mmr) &&
    manualMmrRecord.mmr > 0 &&
    manualMmrRecord.mmr <= 20000
      ? Math.round(manualMmrRecord.mmr)
      : null;

  const signals: MmrSignals = {
    manualMmr,
    manualUpdatedAt: manualMmr !== null ? manualMmrRecord?.updatedAt ?? null : null,
    legacyOfficialMmr: rawLegacy,
    rankTier,
    leaderboardRank,
    medalRange,
    computedMmr: rawComputed,
    computedMmrTurbo: rawComputedTurbo,
    computedMmrConsistentWithMedal,
    rankedLobbySampleSize: lobbyEst.sampleSize,
    rankedLobbyMmr: lobbyEst.mmr,
  };

  // 1. MMR exacto confirmado manualmente desde el cliente de Dota 2
  if (manualMmr !== null) {
    const formatted = manualMmr.toLocaleString();
    return {
      mmr: manualMmr,
      isExact: true,
      isFloorOnly: false,
      displayValue: formatted,
      shortLabel: `MMR ${formatted}`,
      source: 'manual_exact',
      sourceLabel: 'MMR exacto confirmado (cliente Dota 2)',
      confidence: 'exact',
      confidenceLabel: 'Exacto',
      medalRange,
      signals,
      limitationNote:
        'Valor numérico exacto guardado manualmente desde tu cliente de Dota 2 para este perfil.',
    };
  }

  // 2. MMR público legado de OpenDota (solo cuentas antiguas sin actualizar)
  if (rawLegacy !== null) {
    const formatted = rawLegacy.toLocaleString();
    return {
      mmr: rawLegacy,
      isExact: true,
      isFloorOnly: false,
      displayValue: formatted,
      shortLabel: `MMR ${formatted}`,
      source: 'legacy_official',
      sourceLabel: 'Registro oficial legado de OpenDota',
      confidence: 'exact',
      confidenceLabel: 'Oficial legado',
      medalRange,
      signals,
      limitationNote:
        'Valor proveniente del campo clásico solo_competitive_rank/competitive_rank (puede no reflejar cambios recientes tras el paso a medallas).',
    };
  }

  // 3. Medalla oficial Valve (rank_tier) combinada con señales coherentes
  if (medalRange) {
    // Caso Immortal: sin techo numérico oficial
    if (medalRange.max === null) {
      if (computedMmrConsistentWithMedal && rawComputed !== null) {
        const formatted = rawComputed.toLocaleString();
        return {
          mmr: rawComputed,
          isExact: false,
          isFloorOnly: false,
          displayValue: `~${formatted}`,
          shortLabel: leaderboardRank ? `MMR ~${formatted} (#${leaderboardRank})` : `MMR ~${formatted}`,
          source: 'medal_refined',
          sourceLabel: 'Inmortal oficial + computed_mmr coherente',
          confidence: 'medium',
          confidenceLabel: 'Estimación media',
          medalRange,
          signals,
          limitationNote: `${PUBLIC_API_LIMITATION} En Inmortal el MMR real puede superar ampliamente los 5,620.`,
        };
      }

      return {
        mmr: medalRange.min,
        isExact: false,
        isFloorOnly: true,
        displayValue: '5,620+',
        shortLabel: leaderboardRank ? `MMR 5,620+ (#${leaderboardRank})` : 'MMR 5,620+',
        source: 'medal_refined',
        sourceLabel: 'Medalla oficial Immortal (piso mínimo)',
        confidence: 'medium',
        confidenceLabel: 'Piso oficial (5,620+)',
        medalRange,
        signals,
        limitationNote: `${PUBLIC_API_LIMITATION} En Inmortal no existe techo público; ingresa tu MMR del cliente si quieres ver el número exacto.`,
      };
    }

    // Herald a Divine: conocemos el intervalo exacto de estrellas [min, max]
    const midpoint = (medalRange.min + medalRange.max) / 2;
    let weightedSum = midpoint * 0.4;
    let totalWeight = 0.4;
    const usedSignals: string[] = [`Medalla ${medalRange.label}`];

    if (computedMmrConsistentWithMedal && rawComputed !== null) {
      const boundedComputed = clamp(rawComputed, medalRange.min, medalRange.max);
      weightedSum += boundedComputed * 0.35;
      totalWeight += 0.35;
      usedSignals.push('computed_mmr OpenDota');
    }

    if (
      lobbyEst.mmr !== null &&
      lobbyEst.sampleSize >= 3 &&
      lobbyEst.mmr >= medalRange.min - 400 &&
      lobbyEst.mmr <= medalRange.max + 400
    ) {
      const boundedLobby = clamp(lobbyEst.mmr, medalRange.min, medalRange.max);
      weightedSum += boundedLobby * 0.25;
      totalWeight += 0.25;
      usedSignals.push(`${lobbyEst.sampleSize} lobbies Ranked`);
    }

    const refinedMmr = clamp(
      Math.round(weightedSum / totalWeight),
      medalRange.min,
      medalRange.max
    );
    const formatted = refinedMmr.toLocaleString();

    return {
      mmr: refinedMmr,
      isExact: false,
      isFloorOnly: false,
      displayValue: `~${formatted}`,
      shortLabel: `MMR ~${formatted}`,
      source: 'medal_refined',
      sourceLabel: usedSignals.join(' + '),
      confidence: 'high',
      confidenceLabel: 'Alta (rango medalla)',
      medalRange,
      signals,
      limitationNote: `${PUBLIC_API_LIMITATION} Rango exacto de ${medalRange.label}: ${medalRange.min.toLocaleString()}–${medalRange.max.toLocaleString()} MMR.`,
    };
  }

  // 4. Sin rank_tier en perfil, pero con lobbies Ranked recientes
  if (lobbyEst.mmr !== null) {
    const formatted = lobbyEst.mmr.toLocaleString();
    return {
      mmr: lobbyEst.mmr,
      isExact: false,
      isFloorOnly: lobbyEst.allImmortalLobbies,
      displayValue: lobbyEst.allImmortalLobbies ? '5,620+' : `~${formatted}`,
      shortLabel: lobbyEst.allImmortalLobbies ? 'MMR 5,620+' : `MMR ~${formatted}`,
      source: 'ranked_lobbies',
      sourceLabel: `Promedio de ${lobbyEst.sampleSize} lobbies Ranked recientes`,
      confidence: lobbyEst.sampleSize >= 5 ? 'medium' : 'low',
      confidenceLabel: lobbyEst.sampleSize >= 5 ? 'Estimación media' : 'Estimación baja',
      medalRange: null,
      signals,
      limitationNote:
        'OpenDota no tiene rank_tier sincronizado aún; el cálculo usa el rango medio de tus partidas Ranked recientes.',
    };
  }

  // 5. Último recurso: computed_mmr suelto de OpenDota sin medalla ni lobbies
  if (rawComputed !== null) {
    const formatted = rawComputed.toLocaleString();
    return {
      mmr: rawComputed,
      isExact: false,
      isFloorOnly: false,
      displayValue: `~${formatted}`,
      shortLabel: `MMR ~${formatted}`,
      source: 'computed_opendota',
      sourceLabel: 'Estimación interna de OpenDota (computed_mmr)',
      confidence: 'low',
      confidenceLabel: 'Estimación baja',
      medalRange: null,
      signals,
      limitationNote:
        'Calculado internamente por OpenDota a partir de emparejamientos públicos; puede diferir del MMR oficial de Valve.',
    };
  }

  // 6. Sin datos
  return {
    mmr: null,
    isExact: false,
    isFloorOnly: false,
    displayValue: 'N/D',
    shortLabel: 'Sin MMR público',
    source: 'unavailable',
    sourceLabel: 'Sin datos de rango ni computed_mmr en OpenDota',
    confidence: 'none',
    confidenceLabel: 'Sin datos',
    medalRange: null,
    signals,
    limitationNote: `${PUBLIC_API_LIMITATION} Sincroniza el perfil o ingresa manualmente tu MMR del cliente.`,
  };
}
