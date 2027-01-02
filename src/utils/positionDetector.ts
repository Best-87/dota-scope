import type { MatchPlayer, RecentMatch } from '../api/types';
import { isRadiant } from './formatting';

export type DotaPosition = 1 | 2 | 3 | 4 | 5;
export type PositionConfidence = 'high' | 'medium' | 'low' | 'unknown';

export interface AssignedPositionInfo {
  player: MatchPlayer;
  confidence: PositionConfidence;
  reason: string;
  isManualOverride: boolean;
  isEstimated: boolean;
}

export interface SoloMatchPositionInfo {
  position: DotaPosition | null;
  confidence: PositionConfidence;
  reason: string;
  isEstimated: boolean;
}

export const POSITION_LABELS: Record<DotaPosition, { name: string; shortName: string; color: string }> = {
  1: { name: 'Carry (Pos 1)', shortName: 'Carry', color: '#f59e0b' },
  2: { name: 'Midlane (Pos 2)', shortName: 'Mid', color: '#3b82f6' },
  3: { name: 'Offlane (Pos 3)', shortName: 'Offlane', color: '#ef4444' },
  4: { name: 'Soft Support (Pos 4)', shortName: 'Pos 4', color: '#a855f7' },
  5: { name: 'Hard Support (Pos 5)', shortName: 'Pos 5', color: '#10b981' },
};

/**
 * Tendencia competitiva base por héroe.
 * Se utiliza ÚNICAMENTE como desempate suave cuando la telemetría de línea/farm es ambigua;
 * nunca anula evidencia real de línea o distribución económica.
 */
export const HERO_PRIMARY_ROLE: Record<number, DotaPosition> = {
  // Pos 1 (Hard Carries / Safe Lane Core)
  1: 1,   // Anti-Mage
  4: 1,   // Bloodseeker
  6: 1,   // Drow Ranger
  8: 1,   // Juggernaut
  10: 1,  // Morphling
  12: 1,  // Phantom Lancer
  18: 1,  // Sven
  32: 1,  // Riki
  35: 1,  // Sniper
  41: 1,  // Faceless Void
  42: 1,  // Wraith King
  44: 1,  // Phantom Assassin
  48: 1,  // Luna
  54: 1,  // Lifestealer
  56: 1,  // Clinkz
  63: 1,  // Weaver
  67: 1,  // Spectre
  70: 1,  // Ursa
  72: 1,  // Gyrocopter
  73: 1,  // Alchemist
  77: 1,  // Lycan
  80: 1,  // Lone Druid
  81: 1,  // Chaos Knight
  89: 1,  // Naga Siren
  93: 1,  // Slark
  94: 1,  // Medusa
  95: 1,  // Troll Warlord
  109: 1, // Terrorblade
  113: 1, // Arc Warden
  114: 1, // Monkey King
  138: 1, // Muerta
  145: 1, // Kez

  // Pos 2 (Midlaners / Tempo Cores)
  11: 2,  // Shadow Fiend
  13: 2,  // Puck
  15: 2,  // Razor
  17: 2,  // Storm Spirit
  22: 2,  // Zeus
  23: 2,  // Kunkka
  25: 2,  // Lina
  34: 2,  // Tinker
  36: 2,  // Necrophos
  39: 2,  // Queen of Pain
  45: 2,  // Pugna
  46: 2,  // Templar Assassin
  47: 2,  // Viper
  49: 2,  // Dragon Knight
  52: 2,  // Leshrac
  59: 2,  // Huskar
  65: 2,  // Batrider
  74: 2,  // Invoker
  76: 2,  // Outworld Destroyer
  82: 2,  // Meepo
  106: 2, // Ember Spirit
  120: 2, // Pangolier
  126: 2, // Void Spirit

  // Pos 3 (Offlaners / Initiators / Durable Cores)
  2: 3,   // Axe
  16: 3,  // Sand King
  28: 3,  // Slardar
  29: 3,  // Tidehunter
  33: 3,  // Enigma
  38: 3,  // Beastmaster
  43: 3,  // Death Prophet
  53: 3,  // Nature's Prophet
  55: 3,  // Dark Seer
  60: 3,  // Night Stalker
  61: 3,  // Broodmother
  69: 3,  // Doom
  71: 3,  // Spirit Breaker
  78: 3,  // Brewmaster
  92: 3,  // Visage
  96: 3,  // Centaur Warrunner
  97: 3,  // Magnus
  98: 3,  // Timbersaw
  99: 3,  // Bristleback
  103: 3, // Elder Titan
  104: 3, // Legion Commander
  108: 3, // Underlord
  129: 3, // Mars
  135: 3, // Dawnbreaker
  137: 3, // Primal Beast

  // Pos 4 (Soft Supports / Roamers / Utility)
  7: 4,   // Earthshaker
  9: 4,   // Mirana
  14: 4,  // Pudge
  19: 4,  // Tiny
  20: 4,  // Vengeful Spirit
  21: 4,  // Windranger
  40: 4,  // Venomancer
  51: 4,  // Clockwerk
  62: 4,  // Bounty Hunter
  86: 4,  // Rubick
  88: 4,  // Nyx Assassin
  100: 4, // Tusk
  105: 4, // Techies
  107: 4, // Earth Spirit
  110: 4, // Phoenix
  119: 4, // Dark Willow
  123: 4, // Hoodwink
  131: 4, // Ringmaster
  136: 4, // Marci
  155: 4, // Largo

  // Pos 5 (Hard Supports / Safe Lane Support)
  3: 5,   // Bane
  5: 5,   // Crystal Maiden
  26: 5,  // Lion
  27: 5,  // Shadow Shaman
  30: 5,  // Witch Doctor
  31: 5,  // Lich
  37: 5,  // Warlock
  50: 5,  // Dazzle
  57: 5,  // Omniknight
  58: 5,  // Enchantress
  64: 5,  // Jakiro
  66: 5,  // Chen
  68: 5,  // Ancient Apparition
  75: 5,  // Silencer
  79: 5,  // Shadow Demon
  83: 5,  // Treant Protector
  84: 5,  // Ogre Magi
  85: 5,  // Undying
  87: 5,  // Disruptor
  90: 5,  // Keeper of the Light
  91: 5,  // Io
  101: 5, // Skywrath Mage
  102: 5, // Abaddon
  111: 5, // Oracle
  112: 5, // Winter Wyvern
  121: 5, // Grimstroke
  128: 5, // Snapfire
};

function getEarlyLh10(p: MatchPlayer): number | null {
  if (!Array.isArray(p.lh_t) || p.lh_t.length === 0) return null;
  const idx = Math.min(10, p.lh_t.length - 1);
  return typeof p.lh_t[idx] === 'number' ? p.lh_t[idx] : null;
}

function getEarlyGold10(p: MatchPlayer): number | null {
  if (!Array.isArray(p.gold_t) || p.gold_t.length === 0) return null;
  const idx = Math.min(10, p.gold_t.length - 1);
  return typeof p.gold_t[idx] === 'number' ? p.gold_t[idx] : null;
}

function overallFarmScore(p: MatchPlayer): number {
  return (p.last_hits ?? 0) * 1.4 + (p.gold_per_min ?? 0) * 0.45 + (p.net_worth ?? 0) * 0.01;
}

/**
 * Puntaje combinado de prioridad de farm en fase de líneas.
 * Prioriza lh_t@10 / gold_t@10 si existen (evita confundir un Pos 4 que farmea en late con un core),
 * combinado con recursos globales de la partida.
 */
function laneCoreScore(p: MatchPlayer): number {
  const roamPenalty = p.is_roaming ? -2000 : 0;
  const lh10 = getEarlyLh10(p);
  const g10 = getEarlyGold10(p);
  const overall = overallFarmScore(p);

  if (lh10 !== null || g10 !== null) {
    const early = (lh10 ?? 0) * 4.5 + (g10 ?? 0) * 0.025;
    return roamPenalty + early * 0.7 + overall * 0.3;
  }
  return roamPenalty + overall;
}

function playerHasAnyFarm(p: MatchPlayer): boolean {
  return (p.last_hits ?? 0) > 0 || (p.gold_per_min ?? 0) > 0 || (p.net_worth ?? 0) > 0;
}

function playerHasLaneSignal(p: MatchPlayer): boolean {
  return (
    (typeof p.lane === 'number' && p.lane >= 1 && p.lane <= 4) ||
    (typeof p.lane_role === 'number' && p.lane_role >= 1 && p.lane_role <= 4)
  );
}

/**
 * Detector único de posiciones (Pos 1–5) para un equipo completo (hasta 5 jugadores).
 *
 * Jerarquía estricta de evidencias:
 * 1. Override manual del usuario (`customOverrides`).
 * 2. Telemetría de línea (`lane`, `lane_role`, `is_roaming`) + distribución real de farm (`lh_t@10`, `last_hits`, `gpm`, `net_worth`).
 * 3. Distribución económica cuando no hay datos de línea (siempre marcada como estimada y confianza baja/media).
 * 4. Si faltan tanto datos de línea como de recursos, NO inventa asignaciones arbitrarias.
 */
export interface ExternalPositionEvidence {
  overrides?: Partial<Record<DotaPosition, number>>;
  /** Fuente declarada, p. ej. 'STRATZ en vivo' o 'STRATZ (snapshot fechado)'. */
  sourceLabel: string;
}

export function detectTeamPositions(
  teamPlayers: readonly MatchPlayer[],
  customOverrides?: Partial<Record<DotaPosition, number>>,
  externalEvidence?: ExternalPositionEvidence
): Map<DotaPosition, AssignedPositionInfo> {
  const assigned = new Map<DotaPosition, AssignedPositionInfo>();
  if (teamPlayers.length === 0) return assigned;

  const unassigned = [...teamPlayers];

  const setAssigned = (
    pos: DotaPosition,
    player: MatchPlayer,
    confidence: PositionConfidence,
    reason: string,
    isManualOverride = false,
    isEstimated = false
  ) => {
    assigned.set(pos, {
      player,
      confidence,
      reason,
      isManualOverride,
      isEstimated,
    });
  };

  const removePlayer = (slot: number): MatchPlayer | null => {
    const idx = unassigned.findIndex((p) => p.player_slot === slot);
    if (idx === -1) return null;
    return unassigned.splice(idx, 1)[0];
  };

  // 0. Asignaciones manuales explícitas (máxima prioridad)
  if (customOverrides) {
    for (const [posStr, playerSlot] of Object.entries(customOverrides)) {
      const pos = Number(posStr) as DotaPosition;
      if (pos < 1 || pos > 5 || typeof playerSlot !== 'number') continue;
      const found = removePlayer(playerSlot);
      if (found) {
        setAssigned(pos, found, 'high', 'Asignado manualmente por el usuario', true, false);
      }
    }
  }

  // 0b. Evidencia externa real (STRATZ): tras el override manual, antes de inferir.
  if (externalEvidence?.overrides) {
    for (const [posStr, playerSlot] of Object.entries(externalEvidence.overrides)) {
      const pos = Number(posStr) as DotaPosition;
      if (pos < 1 || pos > 5 || typeof playerSlot !== 'number' || assigned.has(pos)) continue;
      const found = removePlayer(playerSlot);
      if (found) {
        setAssigned(pos, found, 'high', `Posición real ${externalEvidence.sourceLabel}, cruzada por match_id`, false, false);
      }
    }
  }

  if (unassigned.length === 0) return assigned;

  const hasLaneData = teamPlayers.some(playerHasLaneSignal);
  const hasAnyFarm = teamPlayers.some(playerHasAnyFarm);

  // Si no hay ni datos de línea ni datos de farm, evitar clasificaciones inventadas
  if (!hasLaneData && !hasAnyFarm) {
    return assigned;
  }

  const isRad = isRadiant(teamPlayers[0].player_slot);
  const safeLaneNumber = isRad ? 1 : 3;
  const offLaneNumber = isRad ? 3 : 1;

  const matchesPhysicalLane = (p: MatchPlayer, physicalLane: number, opendotaLaneRole: number): boolean => {
    if (typeof p.lane === 'number' && p.lane >= 1 && p.lane <= 3) {
      return p.lane === physicalLane;
    }
    return p.lane_role === opendotaLaneRole;
  };

  // Helper de comparación con micro desempate por arquetipo solo si hay virtual empate económico
  const sortForCoreLane = (list: MatchPlayer[], preferredPos: DotaPosition) =>
    [...list].sort((a, b) => {
      const diff = laneCoreScore(b) - laneCoreScore(a);
      if (Math.abs(diff) > 20) return diff;
      const aTie = HERO_PRIMARY_ROLE[a.hero_id] === preferredPos ? 1 : 0;
      const bTie = HERO_PRIMARY_ROLE[b.hero_id] === preferredPos ? 1 : 0;
      return bTie - aTie;
    });

  if (hasLaneData) {
    // ── A. Midlane (Pos 2) ──
    if (!assigned.has(2)) {
      const midCandidates = sortForCoreLane(
        unassigned.filter((p) => matchesPhysicalLane(p, 2, 2) && !p.is_roaming),
        2
      );
      if (midCandidates.length > 0) {
        const picked = removePlayer(midCandidates[0].player_slot)!;
        const lh = getEarlyLh10(picked) ?? picked.last_hits ?? 0;
        const soloMid = midCandidates.length === 1;
        const clearLead =
          midCandidates.length > 1 && laneCoreScore(midCandidates[0]) > laneCoreScore(midCandidates[1]) * 1.25;
        const conf: PositionConfidence =
          (soloMid || clearLead) && (lh >= 15 || (picked.gold_per_min ?? 0) >= 350) ? 'high' : 'medium';
        setAssigned(2, picked, conf, 'Carril central (Mid) confirmado por telemetría de línea', false, false);
      }
    }

    // ── B. Safe Lane (Pos 1 Carry + Pos 5 Hard Support) ──
    const safeLaneCandidates = sortForCoreLane(
      unassigned.filter((p) => matchesPhysicalLane(p, safeLaneNumber, 1) && !p.is_roaming),
      1
    );

    if (!assigned.has(1) && safeLaneCandidates.length > 0) {
      const topSafe = removePlayer(safeLaneCandidates[0].player_slot)!;
      const secondSafe = safeLaneCandidates[1];
      const clearLead = secondSafe
        ? laneCoreScore(topSafe) > Math.max(1, laneCoreScore(secondSafe)) * 1.2
        : (topSafe.last_hits ?? 0) >= 25 || (topSafe.gold_per_min ?? 0) >= 380;
      const conf: PositionConfidence = clearLead ? 'high' : 'medium';
      setAssigned(
        1,
        topSafe,
        conf,
        secondSafe
          ? 'Línea segura con mayor prioridad de farm frente a su compañero de línea'
          : 'Línea segura con perfil de farm core',
        false,
        conf !== 'high'
      );
    }

    if (!assigned.has(5)) {
      // El de MENOR farm restante en Safe Lane es el Hard Support (Pos 5), incluso en trilanes
      const remainingSafe = unassigned
        .filter((p) => matchesPhysicalLane(p, safeLaneNumber, 1) && !p.is_roaming)
        .sort((a, b) => laneCoreScore(a) - laneCoreScore(b));

      if (remainingSafe.length > 0) {
        const pos5 = removePlayer(remainingSafe[0].player_slot)!;
        const pos1 = assigned.get(1)?.player;
        const clearSupportGap = pos1
          ? laneCoreScore(pos1) > Math.max(1, laneCoreScore(pos5)) * 1.3
          : (pos5.last_hits ?? 0) < 60;
        const conf: PositionConfidence = clearSupportGap ? 'high' : 'medium';
        setAssigned(
          5,
          pos5,
          conf,
          'Línea segura compartida con menor prioridad de farm (Hard Support)',
          false,
          conf !== 'high'
        );
      }
    }

    // ── C. Offlane (Pos 3 Offlaner + Pos 4 Soft Support) ──
    const offLaneCandidates = sortForCoreLane(
      unassigned.filter((p) => matchesPhysicalLane(p, offLaneNumber, 3) && !p.is_roaming),
      3
    );

    if (!assigned.has(3) && offLaneCandidates.length > 0) {
      const topOff = removePlayer(offLaneCandidates[0].player_slot)!;
      const secondOff = offLaneCandidates[1];
      const clearLead = secondOff
        ? laneCoreScore(topOff) > Math.max(1, laneCoreScore(secondOff)) * 1.2
        : (topOff.last_hits ?? 0) >= 20 || (topOff.gold_per_min ?? 0) >= 350;
      const conf: PositionConfidence = clearLead ? 'high' : 'medium';
      setAssigned(
        3,
        topOff,
        conf,
        secondOff
          ? 'Offlane con mayor prioridad de farm frente a su compañero de línea'
          : 'Offlane con perfil de farm core',
        false,
        conf !== 'high'
      );
    }

    if (!assigned.has(4)) {
      const roamer = unassigned.find((p) => p.is_roaming || p.lane_role === 4);
      if (roamer) {
        const picked = removePlayer(roamer.player_slot)!;
        setAssigned(4, picked, 'high', 'Roamer / soporte móvil detectado en telemetría', false, false);
      } else {
        const remainingOff = unassigned
          .filter((p) => matchesPhysicalLane(p, offLaneNumber, 3))
          .sort((a, b) => laneCoreScore(a) - laneCoreScore(b));
        if (remainingOff.length > 0) {
          const pos4 = removePlayer(remainingOff[0].player_slot)!;
          const pos3 = assigned.get(3)?.player;
          const clearGap = pos3 ? laneCoreScore(pos3) > Math.max(1, laneCoreScore(pos4)) * 1.25 : true;
          const conf: PositionConfidence = clearGap ? 'high' : 'medium';
          setAssigned(
            4,
            pos4,
            conf,
            'Offlane compartida con menor prioridad de farm (Soft Support)',
            false,
            conf !== 'high'
          );
        }
      }
    }
  }

  // ── D. Completar posiciones restantes SOLO con evidencia económica real ──
  if (unassigned.length > 0 && hasAnyFarm) {
    // 1. Completar cores faltantes por orden económico (Pos 1 -> Pos 2 -> Pos 3)
    const missingCores: DotaPosition[] = ([1, 2, 3] as DotaPosition[]).filter((pos) => !assigned.has(pos));
    if (missingCores.length > 0) {
      const sortedByFarm = [...unassigned].sort((a, b) => overallFarmScore(b) - overallFarmScore(a));
      // Desambiguación suave entre cores cuando faltan datos de carril y el farm está muy parejo
      const chosenForCores = sortedByFarm.slice(0, missingCores.length);
      const remainingMissing = [...missingCores];

      // Asignar primero si el farm es claramente distinto o si coincide con arquetipo dentro de banda cercana
      for (const candidate of chosenForCores) {
        if (!playerHasAnyFarm(candidate)) continue;
        const archetype = HERO_PRIMARY_ROLE[candidate.hero_id];
        let targetPos = remainingMissing[0];
        if (archetype && remainingMissing.includes(archetype)) {
          // Solo usar arquetipo para intercambiar Pos 1/2/3 si los recursos están dentro del 20%
          const candidateScore = overallFarmScore(candidate);
          const topScore = overallFarmScore(chosenForCores[0]);
          if (topScore === 0 || candidateScore >= topScore * 0.8) {
            targetPos = archetype;
          }
        }
        const posIdx = remainingMissing.indexOf(targetPos);
        if (posIdx !== -1) remainingMissing.splice(posIdx, 1);
        const removed = removePlayer(candidate.player_slot);
        if (removed) {
          setAssigned(
            targetPos,
            removed,
            hasLaneData ? 'low' : 'medium',
            hasLaneData
              ? 'Posición estimada por distribución económica (sin registro exacto en carril)'
              : 'Posición estimada por jerarquía de farm (partida sin datos de línea)',
            false,
            true
          );
        }
      }
    }

    // 2. Completar Pos 5 (menor farm) y Pos 4 (soporte restante)
    if (!assigned.has(5) && unassigned.length > 0) {
      const sortedLow = [...unassigned].sort((a, b) => overallFarmScore(a) - overallFarmScore(b));
      const candidate = sortedLow[0];
      if (playerHasAnyFarm(candidate) || hasLaneData) {
        const picked = removePlayer(candidate.player_slot)!;
        setAssigned(
          5,
          picked,
          'low',
          'Estimado como Hard Support por menor volumen de farm restante',
          false,
          true
        );
      }
    }

    if (!assigned.has(4) && unassigned.length > 0) {
      const sortedLow = [...unassigned].sort((a, b) => overallFarmScore(a) - overallFarmScore(b));
      const candidate = sortedLow[0];
      if (playerHasAnyFarm(candidate) || hasLaneData) {
        const picked = removePlayer(candidate.player_slot)!;
        setAssigned(
          4,
          picked,
          'low',
          'Estimado como Soft Support por distribución de recursos restante',
          false,
          true
        );
      }
    }
  }

  return assigned;
}

/**
 * Helper compatible con llamadas que solo necesitan el mapa simple Map<DotaPosition, MatchPlayer>.
 */
export function assignPositions(
  teamPlayers: readonly MatchPlayer[],
  customOverrides?: Partial<Record<DotaPosition, number>>,
  externalEvidence?: ExternalPositionEvidence
): Map<DotaPosition, MatchPlayer> {
  const detailed = detectTeamPositions(teamPlayers, customOverrides, externalEvidence);
  const simple = new Map<DotaPosition, MatchPlayer>();
  detailed.forEach((info, pos) => {
    simple.set(pos, info.player);
  });
  return simple;
}

/**
 * Detector único de posición para un registro histórico individual (`RecentMatch`, sin compañeros de equipo).
 *
 * IMPORTANTE:
 * - No confunde línea (`lane` / `lane_role`) con rol económico (un Pos 5 tiene `lane_role = 1` en OpenDota).
 * - Para héroes flexibles o datos incompletos, exige señales económicas mínimas antes de asignar Pos 1 vs 5 o Pos 3 vs 4.
 * - Devuelve `position: null` y `confidence: 'unknown'` cuando no hay evidencia suficiente.
 */
export function detectSoloMatchPosition(match: RecentMatch): SoloMatchPositionInfo {
  const radiant = isRadiant(match.player_slot);
  const safeLaneNum = radiant ? 1 : 3;
  const offLaneNum = radiant ? 3 : 1;

  const lane = typeof match.lane === 'number' && match.lane >= 1 && match.lane <= 4 ? match.lane : null;
  const laneRole =
    typeof match.lane_role === 'number' && match.lane_role >= 1 && match.lane_role <= 4 ? match.lane_role : null;
  const isRoaming = Boolean(match.is_roaming);

  const hasLh = typeof match.last_hits === 'number';
  const hasGpm = typeof match.gold_per_min === 'number' && match.gold_per_min > 0;
  const hasFarm = hasLh || hasGpm;
  const duration = match.duration > 0 ? match.duration : 1800;
  const csPerMin = hasLh ? ((match.last_hits as number) * 60) / duration : null;
  const gpm = hasGpm ? (match.gold_per_min as number) : null;

  // Clasificación económica orientativa basada en métricas observables
  const isClearSupportFarm =
    (csPerMin !== null && csPerMin < 2.6 && (gpm === null || gpm < 390)) ||
    (gpm !== null && gpm < 330 && (csPerMin === null || csPerMin < 3.2));

  const isClearCoreFarm =
    (csPerMin !== null && csPerMin >= 4.2) ||
    (gpm !== null && gpm >= 440 && (csPerMin === null || csPerMin >= 3.2));

  // 1. Roaming explícito
  if (isRoaming || laneRole === 4) {
    if (csPerMin !== null && csPerMin >= 5.8 && gpm !== null && gpm >= 520) {
      return {
        position: 1,
        confidence: 'low',
        reason: 'Marcado como jungla/roam con volumen de farm de núcleo',
        isEstimated: true,
      };
    }
    return {
      position: 4,
      confidence: lane !== null || laneRole === 4 ? 'high' : 'medium',
      reason: isRoaming ? 'Roamer confirmado por telemetría (is_roaming)' : 'Asignado a jungla/roaming (lane_role 4)',
      isEstimated: false,
    };
  }

  // 2. Midlane (lane === 2 o lane_role === 2)
  if (lane === 2 || laneRole === 2) {
    if (isClearSupportFarm && csPerMin !== null && csPerMin < 2.2) {
      return {
        position: 4,
        confidence: 'low',
        reason: 'Carril central con métricas muy bajas de farm (posible soporte rotando)',
        isEstimated: true,
      };
    }
    return {
      position: 2,
      confidence: hasFarm ? 'high' : 'medium',
      reason: 'Carril central (Mid) registrado en telemetría de OpenDota',
      isEstimated: !hasFarm,
    };
  }

  // 3. Safe Lane (Pos 1 Carry vs Pos 5 Hard Support)
  if (lane === safeLaneNum || laneRole === 1) {
    if (!hasFarm) {
      return {
        position: null,
        confidence: 'unknown',
        reason: 'Línea segura sin datos de farm (imposible distinguir Carry Pos 1 de Hard Support Pos 5)',
        isEstimated: true,
      };
    }
    if (isClearSupportFarm) {
      return {
        position: 5,
        confidence: 'high',
        reason: 'Línea segura con farm de soporte (Hard Support Pos 5)',
        isEstimated: false,
      };
    }
    if (isClearCoreFarm) {
      return {
        position: 1,
        confidence: 'high',
        reason: 'Línea segura con farm de núcleo (Carry Pos 1)',
        isEstimated: false,
      };
    }
    // Franja intermedia (ej. 2.6–4.1 CS/min en partida difícil) → desempate suave marcado como baja confianza
    const primary = HERO_PRIMARY_ROLE[match.hero_id];
    const fallbackPos: DotaPosition = primary === 5 || primary === 4 ? 5 : 1;
    return {
      position: fallbackPos,
      confidence: 'low',
      reason: 'Línea segura con farm intermedio; posición estimada',
      isEstimated: true,
    };
  }

  // 4. Offlane (Pos 3 Offlaner vs Pos 4 Soft Support)
  if (lane === offLaneNum || laneRole === 3) {
    if (!hasFarm) {
      return {
        position: null,
        confidence: 'unknown',
        reason: 'Línea difícil sin datos de farm (imposible distinguir Offlaner Pos 3 de Soft Support Pos 4)',
        isEstimated: true,
      };
    }
    if (isClearSupportFarm) {
      return {
        position: 4,
        confidence: 'high',
        reason: 'Offlane con farm de soporte (Soft Support Pos 4)',
        isEstimated: false,
      };
    }
    if (isClearCoreFarm) {
      return {
        position: 3,
        confidence: 'high',
        reason: 'Offlane con farm de núcleo (Offlaner Pos 3)',
        isEstimated: false,
      };
    }
    const primary = HERO_PRIMARY_ROLE[match.hero_id];
    const fallbackPos: DotaPosition = primary === 4 || primary === 5 ? 4 : 3;
    return {
      position: fallbackPos,
      confidence: 'low',
      reason: 'Offlane con farm intermedio; posición estimada',
      isEstimated: true,
    };
  }

  // 5. Sin datos de línea (lane y lane_role ausentes)
  if (!hasFarm) {
    return {
      position: null,
      confidence: 'unknown',
      reason: 'Sin telemetría de línea ni métricas de farm suficientes',
      isEstimated: true,
    };
  }

  // Sin telemetría de carril pero con GPM/CS observados: distinguir solo casos claros, nunca afirmar alta confianza
  if ((csPerMin !== null && csPerMin >= 6.2) || (gpm !== null && gpm >= 560 && (csPerMin === null || csPerMin >= 4.5))) {
    return {
      position: 1,
      confidence: 'low',
      reason: 'Estimado como Carry por alto ritmo de farm (sin datos de carril)',
      isEstimated: true,
    };
  }

  if (isClearSupportFarm) {
    const primary = HERO_PRIMARY_ROLE[match.hero_id];
    return {
      position: primary === 4 ? 4 : 5,
      confidence: 'low',
      reason: 'Estimado como soporte por bajo farm (sin datos de carril)',
      isEstimated: true,
    };
  }

  const primary = HERO_PRIMARY_ROLE[match.hero_id];
  if (primary === 2 || primary === 3 || primary === 1) {
    return {
      position: primary,
      confidence: 'low',
      reason: 'Posición estimada por ritmo económico y tendencia del héroe (sin datos de línea)',
      isEstimated: true,
    };
  }

  return {
    position: null,
    confidence: 'unknown',
    reason: 'Evidencia insuficiente sin datos de línea para clasificar héroe flexible',
    isEstimated: true,
  };
}

export interface TeamRoleOverrides {
  radiant?: Partial<Record<DotaPosition, number>>;
  dire?: Partial<Record<DotaPosition, number>>;
}

const ROLE_OVERRIDE_STORAGE_PREFIX = 'dotascope_role_overrides_v1_';

export function loadManualRoleOverrides(matchId: number | null | undefined): TeamRoleOverrides {
  if (!matchId || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${ROLE_OVERRIDE_STORAGE_PREFIX}${matchId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as TeamRoleOverrides;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveManualRoleOverrides(
  matchId: number | null | undefined,
  overrides: TeamRoleOverrides
): void {
  if (!matchId || typeof localStorage === 'undefined') return;
  try {
    const hasRadiant = Boolean(overrides.radiant && Object.keys(overrides.radiant).length > 0);
    const hasDire = Boolean(overrides.dire && Object.keys(overrides.dire).length > 0);
    if (!hasRadiant && !hasDire) {
      localStorage.removeItem(`${ROLE_OVERRIDE_STORAGE_PREFIX}${matchId}`);
      return;
    }
    localStorage.setItem(`${ROLE_OVERRIDE_STORAGE_PREFIX}${matchId}`, JSON.stringify(overrides));
  } catch {
    /* noop */
  }
}

export function clearManualRoleOverrides(matchId: number | null | undefined): void {
  if (!matchId || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(`${ROLE_OVERRIDE_STORAGE_PREFIX}${matchId}`);
  } catch {
    /* noop */
  }
}

/**
 * Cambia manualmente la posición de un jugador en su equipo intercambiando de forma
 * limpia con el ocupante previo de la posición destino para evitar colisiones de slot.
 */
export function setPlayerManualPosition(
  teamPlayers: readonly MatchPlayer[],
  currentTeamOverrides: Partial<Record<DotaPosition, number>> | undefined,
  playerSlot: number,
  newPos: DotaPosition
): Partial<Record<DotaPosition, number>> {
  const currentMap = detectTeamPositions(teamPlayers, currentTeamOverrides);

  let oldPos: DotaPosition | null = null;
  let occupantAtTarget: number | undefined;

  for (const [pos, info] of currentMap.entries()) {
    if (info.player.player_slot === playerSlot) {
      oldPos = pos;
    }
    if (pos === newPos) {
      occupantAtTarget = info.player.player_slot;
    }
  }

  const next: Partial<Record<DotaPosition, number>> = { ...(currentTeamOverrides || {}) };
  // Limpiar si playerSlot estaba asignado en otra posición override previa
  for (const pos of [1, 2, 3, 4, 5] as DotaPosition[]) {
    if (next[pos] === playerSlot && pos !== newPos) {
      delete next[pos];
    }
  }

  next[newPos] = playerSlot;
  if (
    oldPos !== null &&
    oldPos !== newPos &&
    occupantAtTarget !== undefined &&
    occupantAtTarget !== playerSlot
  ) {
    next[oldPos] = occupantAtTarget;
  }

  return next;
}

/**
 * Etiqueta de posición para un héroe en Picks/Pool/Meta.
 * Nunca usar `roles[0]` de OpenDota: es un atributo (Carry/Nuker/Support),
 * no la línea jugada — por eso Silencer e Invoker salían "Carry".
 * Prioridad: posición real mayoritaria en las partidas del jugador;
 * respaldo: rol principal competitivo del héroe (HERO_PRIMARY_ROLE).
 */
export function heroPositionLabel(
  heroId: number,
  matches?: readonly RecentMatch[]
): string {
  if (matches && matches.length > 0) {
    const counts = new Map<DotaPosition, number>();
    for (const m of matches) {
      if (m.hero_id !== heroId) continue;
      const pos = detectSoloMatchPosition(m).position;
      if (pos) counts.set(pos, (counts.get(pos) ?? 0) + 1);
    }
    let best: DotaPosition | null = null;
    let bestCount = 0;
    for (const [pos, count] of counts) {
      if (count > bestCount) { best = pos; bestCount = count; }
    }
    if (best) return POSITION_LABELS[best].shortName;
  }
  const primary = HERO_PRIMARY_ROLE[heroId];
  return primary ? POSITION_LABELS[primary].shortName : '—';
}
