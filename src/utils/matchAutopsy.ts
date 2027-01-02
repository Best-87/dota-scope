import type { MatchDetail, MatchPlayer } from '../api/types';
import { didWin, isRadiant } from './formatting';
import {
  HERO_PRIMARY_ROLE,
  detectTeamPositions,
  assignPositions,
  type DotaPosition,
  type PositionConfidence,
  type AssignedPositionInfo,
  type TeamRoleOverrides,
} from './positionDetector';

export {
  HERO_PRIMARY_ROLE,
  detectTeamPositions as assignPositionsDetailed,
  assignPositions,
  type DotaPosition,
  type PositionConfidence,
  type AssignedPositionInfo,
};

export interface DiagnosticEntry {
  observedFact: string;
  ruleApplied: string;
  interpretation: string;
  context: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface RoleEvaluation {
  position: DotaPosition;
  positionName: string;
  positionConfidence?: PositionConfidence;
  positionReason?: string;
  isManualOverride?: boolean;
  isHeuristic: boolean;
  scoreFactors: string[];
  heroId: number;
  playerName: string;
  playerSlot: number;
  accountId?: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
  score: number; // 0 - 100 (puntuación heurística orientativa)
  summary: string;
  metrics: {
    label: string;
    value: string | number;
    benchmark: string;
    status: 'good' | 'average' | 'poor' | 'unknown';
  }[];
  criticalMistakes: string[];
  keyStrengths: string[];
  structuredDiagnostics?: DiagnosticEntry[];
}

export interface Finding {
  category: 'vision' | 'laning' | 'farming' | 'fighting' | 'items' | 'objectives' | 'macro';
  severity: 'danger' | 'warning' | 'info';
  title: string;
  description: string;
  timestamp?: string;
  culpritHeroId?: number;
  position?: DotaPosition;
  diagnostic?: DiagnosticEntry;
}

export interface TippingPoint {
  minute: number;
  goldSwing: number;
  description: string;
  observedFact?: string;
  interpretation?: string;
  confidence?: 'high' | 'medium' | 'low';
  severity: 'critical' | 'major' | 'moderate';
}

export interface MatchAutopsyResult {
  isVictory: boolean;
  targetPlayer: MatchPlayer | null;
  targetTeamIsRadiant: boolean;
  hasParsedTelemetry: boolean;
  tippingPoint: TippingPoint | null;
  executiveSummary: string[];
  roles: Partial<Record<DotaPosition, RoleEvaluation>>;
  findings: Finding[];
  recommendations: string[];
  teamScores: {
    laning: number;
    vision: number | null;
    economy: number;
    teamfight: number;
    objectives: number | null;
    overall: number;
  };
}

// IDs estándar de ítems en OpenDota
const ITEM_IDS = {
  BLINK: 1,
  OVERWHELMING_BLINK: 600,
  SWIFT_BLINK: 603,
  ARCANE_BLINK: 604,
  BKB: 116,
  FORCE_STAFF: 102,
  GLIMMER_CAPE: 254,
  GHOST_SCEPTER: 37,
  EUL: 100,
  PIPE: 90,
  CRIMSON_GUARD: 242,
  BLADE_MAIL: 127,
  LOTUS_ORB: 226,
  SPIRIT_VESSEL: 267,
  MEKANSM: 79,
  GREAVES: 231,
  HURRICANE_PIKE: 263,
  AEON_DISK: 256,
  SOLAR_CREST: 229,
  VLADMIR: 81,
  LINKEN: 123,
  MANTA: 147,
  SATANIC: 156,
  SANGE_AND_YASHA: 154,
  SHIVAS_GUARD: 119,
  ASSAULT_CUIRASS: 112,
  HEAVENS_HALBERD: 210,
  AGHANIMS_SCEPTER: 108,
  AGHANIMS_SHARD: 609,
  HOLY_LOCKET: 269,
  ETERNAL_SHROUD: 692,
  BOOTS_OF_BEARING: 931,
  HARPOON: 939,
  PAVISE: 1128,
};

const DEFENSIVE_SAVE_ITEMS = new Set([
  ITEM_IDS.FORCE_STAFF,
  ITEM_IDS.GLIMMER_CAPE,
  ITEM_IDS.GHOST_SCEPTER,
  ITEM_IDS.EUL,
  ITEM_IDS.LOTUS_ORB,
  ITEM_IDS.HURRICANE_PIKE,
  ITEM_IDS.AEON_DISK,
  ITEM_IDS.SOLAR_CREST,
  ITEM_IDS.MEKANSM,
  ITEM_IDS.GREAVES,
  ITEM_IDS.VLADMIR,
  ITEM_IDS.BOOTS_OF_BEARING,
  ITEM_IDS.PAVISE,
  ITEM_IDS.HOLY_LOCKET,
  ITEM_IDS.PIPE,
]);

const SUPPORT_UTILITY_EXTENDED = new Set([
  ...DEFENSIVE_SAVE_ITEMS,
  ITEM_IDS.BLINK,
  ITEM_IDS.SPIRIT_VESSEL,
  ITEM_IDS.AGHANIMS_SCEPTER,
  ITEM_IDS.AGHANIMS_SHARD,
]);

const CARRY_DEFENSIVE_ALTS = new Set([
  ITEM_IDS.LINKEN,
  ITEM_IDS.MANTA,
  ITEM_IDS.SATANIC,
  ITEM_IDS.LOTUS_ORB,
  ITEM_IDS.AEON_DISK,
  ITEM_IDS.HURRICANE_PIKE,
  ITEM_IDS.SANGE_AND_YASHA,
]);

const OFF_TEAM_UTILITY_ITEMS = new Set([
  ITEM_IDS.PIPE,
  ITEM_IDS.CRIMSON_GUARD,
  ITEM_IDS.GREAVES,
  ITEM_IDS.LOTUS_ORB,
  ITEM_IDS.BLADE_MAIL,
  ITEM_IDS.VLADMIR,
  ITEM_IDS.SHIVAS_GUARD,
  ITEM_IDS.ASSAULT_CUIRASS,
  ITEM_IDS.HEAVENS_HALBERD,
  ITEM_IDS.ETERNAL_SHROUD,
  ITEM_IDS.BOOTS_OF_BEARING,
  ITEM_IDS.SOLAR_CREST,
]);

const OFF_INIT_ITEMS = new Set([
  ITEM_IDS.BLINK,
  ITEM_IDS.OVERWHELMING_BLINK,
  ITEM_IDS.FORCE_STAFF,
  ITEM_IDS.HARPOON,
  ITEM_IDS.EUL,
  ITEM_IDS.BKB,
]);

const HEROES_BKB_OPTIONAL = new Set([
  12, // Phantom Lancer
  61, // Broodmother
  67, // Spectre
  80, // Lone Druid
  89, // Naga Siren
  94, // Medusa
]);

const HEROES_TOWER_DAMAGE_IRRELEVANT = new Set([
  12, // Phantom Lancer
  67, // Spectre
  94, // Medusa
]);

const HEROES_OFFLANE_NON_AURA = new Set([
  15,  // Razor
  47,  // Viper
  53,  // Nature's Prophet
  60,  // Night Stalker
  61,  // Broodmother
  92,  // Visage
  98,  // Timbersaw
  99,  // Bristleback
  135, // Dawnbreaker
]);

const HEROES_TEMPO_CORES = new Set([
  13,  // Puck
  17,  // Storm Spirit
  19,  // Tiny
  22,  // Zeus
  23,  // Kunkka
  32,  // Riki
  60,  // Night Stalker
  71,  // Spirit Breaker
  93,  // Slark
  106, // Ember Spirit
  114, // Monkey King
  120, // Pangolier
  126, // Void Spirit
  136, // Marci
]);

const HEROES_BUILT_IN_SAVE = new Set([
  50,  // Dazzle
  57,  // Omniknight
  91,  // Io
  102, // Abaddon
  111, // Oracle
]);

// Héroes enemigos cuya presencia incrementa fuertemente la necesidad de inmunidad a hechizos/control
const HEROES_HIGH_CONTROL_OR_BURST = new Set([
  2,   // Axe
  3,   // Bane
  7,   // Earthshaker
  13,  // Puck
  14,  // Pudge
  16,  // Sand King
  17,  // Storm Spirit
  22,  // Zeus
  25,  // Lina
  26,  // Lion
  27,  // Shadow Shaman
  29,  // Tidehunter
  33,  // Enigma
  41,  // Faceless Void
  64,  // Jakiro
  65,  // Batrider
  74,  // Invoker
  76,  // Outworld Destroyer
  86,  // Rubick
  87,  // Disruptor
  97,  // Magnus
  101, // Skywrath Mage
  104, // Legion Commander
  121, // Grimstroke
  129, // Mars
]);

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function getGrade(score: number): 'S' | 'A' | 'B' | 'C' | 'D' | 'F' {
  if (score >= 88) return 'S';
  if (score >= 75) return 'A';
  if (score >= 62) return 'B';
  if (score >= 48) return 'C';
  if (score >= 35) return 'D';
  return 'F';
}

const getPlayerItems = (p: MatchPlayer) => [
  p.item_0,
  p.item_1,
  p.item_2,
  p.item_3,
  p.item_4,
  p.item_5,
];

function playerBoughtKey(p: MatchPlayer, keys: string[]): boolean {
  if (!Array.isArray(p.purchase_log)) return false;
  return p.purchase_log.some((e) => keys.includes(e.key));
}

/**
 * Evalúa si la composición enemiga ejerce presión real de control o ráfaga mágica.
 */
function assessEnemyControlPressure(
  enemyPlayers: MatchPlayer[],
  hasParsedTelemetry: boolean
): { highPressure: boolean; stunsSum: number | null; ccHeroCount: number } {
  const ccHeroCount = enemyPlayers.filter((e) => HEROES_HIGH_CONTROL_OR_BURST.has(e.hero_id)).length;
  const parsedStuns = enemyPlayers.map((e) => numOrNull(e.stuns)).filter((v): v is number => v !== null);
  const stunsSum = parsedStuns.length > 0 ? parsedStuns.reduce((s, x) => s + x, 0) : null;

  if (hasParsedTelemetry && stunsSum !== null) {
    return {
      highPressure: stunsSum >= 25 || ccHeroCount >= 2,
      stunsSum,
      ccHeroCount,
    };
  }
  return {
    highPressure: ccHeroCount >= 2,
    stunsSum,
    ccHeroCount,
  };
}

/**
 * Motor heurístico de análisis post-partida.
 * Distingue estrictamente hechos observados, reglas aplicadas e interpretaciones contextuales,
 * y diferencia valores 0 confirmados de datos ausentes/no parseados.
 */
export function analyzeMatchLoss(
  match: MatchDetail,
  focusAccountId?: number | null,
  customRoleOverrides?: Partial<Record<DotaPosition, number>>,
  forceTeamIsRadiant?: boolean,
  externalRoleOverrides?: TeamRoleOverrides,
  externalSourceLabel = 'STRATZ'
): MatchAutopsyResult {
  const players = match.players || [];
  const durationMins = Math.max(1, Math.round(match.duration / 60));
  const radiantWon = Boolean(match.radiant_win);

  let focusPlayer =
    players.find((p) => focusAccountId && p.account_id === focusAccountId) || null;

  let targetTeamIsRadiant = false;
  if (forceTeamIsRadiant !== undefined) {
    targetTeamIsRadiant = forceTeamIsRadiant;
    if (focusPlayer && isRadiant(focusPlayer.player_slot) !== targetTeamIsRadiant) {
      focusPlayer = null;
    }
  } else if (focusPlayer) {
    targetTeamIsRadiant = isRadiant(focusPlayer.player_slot);
  } else {
    targetTeamIsRadiant = !radiantWon;
    focusPlayer =
      players
        .filter((p) => isRadiant(p.player_slot) === targetTeamIsRadiant)
        .sort((a, b) => (b.net_worth || 0) - (a.net_worth || 0))[0] || null;
  }

  const isVictory = targetTeamIsRadiant === radiantWon;

  const teamPlayers = players.filter((p) => isRadiant(p.player_slot) === targetTeamIsRadiant);
  const enemyPlayers = players.filter((p) => isRadiant(p.player_slot) !== targetTeamIsRadiant);

  const teamKills = teamPlayers.reduce((acc, p) => acc + (p.kills || 0), 0);
  const teamHeroDmgValues = teamPlayers.map((p) => numOrNull(p.hero_damage)).filter((v): v is number => v !== null);
  const teamHeroDmg = teamHeroDmgValues.length > 0 ? Math.max(1, teamHeroDmgValues.reduce((a, b) => a + b, 0)) : null;

  const teamTowerValues = teamPlayers.map((p) => numOrNull(p.tower_damage)).filter((v): v is number => v !== null);
  const enemyTowerValues = enemyPlayers.map((p) => numOrNull(p.tower_damage)).filter((v): v is number => v !== null);
  const teamTowerDmg = teamTowerValues.length > 0 ? teamTowerValues.reduce((a, b) => a + b, 0) : null;
  const enemyTowerDmg = enemyTowerValues.length > 0 ? enemyTowerValues.reduce((a, b) => a + b, 0) : null;

  const hasParsedTelemetry =
    (typeof match.version === 'number' && match.version > 0) ||
    teamPlayers.some((p) => p.obs_placed !== undefined && p.stuns !== undefined);

  // Única fuente de verdad para asignación de posiciones (Pos 1..5)
  const posDetailedMap = detectTeamPositions(teamPlayers, customRoleOverrides, { overrides: targetTeamIsRadiant ? externalRoleOverrides?.radiant : externalRoleOverrides?.dire, sourceLabel: externalSourceLabel });
  const posMap = new Map<DotaPosition, MatchPlayer>();
  posDetailedMap.forEach((info, pos) => posMap.set(pos, info.player));
  const enemyPosMap = assignPositions(enemyPlayers, undefined, { overrides: targetTeamIsRadiant ? externalRoleOverrides?.dire : externalRoleOverrides?.radiant, sourceLabel: externalSourceLabel });

  const enemyControl = assessEnemyControlPressure(enemyPlayers, hasParsedTelemetry);
  const teamHasAllyAura = teamPlayers.some((tp) =>
    getPlayerItems(tp).some((it) => OFF_TEAM_UTILITY_ITEMS.has(it))
  );

  const findings: Finding[] = [];
  const recommendations: string[] = [];
  const executiveSummary: string[] = [];

  // --------------------------------------------------------------------------
  // 1. TIPPING POINT (solo basado en radiant_gold_adv observable)
  // --------------------------------------------------------------------------
  let tippingPoint: TippingPoint | null = null;
  const goldAdv = match.radiant_gold_adv || [];

  if (goldAdv.length > 3) {
    let maxSwing = 0;
    let swingMinute = 0;
    let leadingAdvBeforeSwing = 0;

    for (let i = 3; i < goldAdv.length; i++) {
      const startAdv = targetTeamIsRadiant ? goldAdv[i - 3] : -goldAdv[i - 3];
      const endAdv = targetTeamIsRadiant ? goldAdv[i] : -goldAdv[i];
      const drop = startAdv - endAdv;

      if (drop > maxSwing) {
        maxSwing = drop;
        swingMinute = i;
        leadingAdvBeforeSwing = startAdv;
      }
    }

    if (maxSwing >= 3000) {
      const severity = maxSwing >= 6000 ? 'critical' : maxSwing >= 4200 ? 'major' : 'moderate';
      const hadAdv = leadingAdvBeforeSwing > 800;
      const startMinute = Math.max(0, swingMinute - 3);

      const observedFact = hadAdv
        ? `Entre los minutos ${startMinute}:00 y ${swingMinute}:00 la ventaja de oro del equipo descendió en ${Math.round(
            maxSwing
          ).toLocaleString()} (desde +${Math.round(leadingAdvBeforeSwing).toLocaleString()}).`
        : `Entre los minutos ${startMinute}:00 y ${swingMinute}:00 el rival amplió su ventaja neta en ${Math.round(
            maxSwing
          ).toLocaleString()} de oro.`;

      const interpretation =
        'Los datos disponibles de ventaja de oro no registran si la causa exacta fue una pelea grupal, Roshan o caída de estructuras, aunque un cambio abrupto en 3 minutos suele correlacionar con alguno de esos eventos.';

      const desc = `${observedFact} ${interpretation}`;
      const conf: 'high' | 'medium' | 'low' = hasParsedTelemetry ? 'medium' : 'low';

      tippingPoint = {
        minute: swingMinute,
        goldSwing: Math.round(maxSwing),
        description: desc,
        observedFact,
        interpretation,
        confidence: conf,
        severity,
      };

      findings.push({
        category: 'macro',
        severity: 'danger',
        title: `Variación Económica Brusca (Minuto ${swingMinute}:00)`,
        description: desc,
        timestamp: `${swingMinute}:00`,
        diagnostic: {
          observedFact,
          ruleApplied: 'Variación negativa >= 3,000 de oro en ventana de 3 minutos (radiant_gold_adv).',
          interpretation,
          context: `Duración ${durationMins}m · ${hasParsedTelemetry ? 'Telemetría parseada' : 'Solo resumen sin replay'}`,
          confidence: conf,
        },
      });
    }
  }

  // --------------------------------------------------------------------------
  // 2. EVALUACIÓN CONTEXTUAL POR POSICIÓN (1 A 5)
  // --------------------------------------------------------------------------
  const roles: Partial<Record<DotaPosition, RoleEvaluation>> = {};

  const getKP = (p: MatchPlayer) =>
    teamKills > 0 ? Math.round(((p.kills + p.assists) / teamKills) * 100) : 0;

  const baseContext = (posInfo?: AssignedPositionInfo) =>
    `${durationMins}m · ${hasParsedTelemetry ? 'parseada' : 'sin parsear'} · Posición: ${posInfo?.confidence ?? 'unknown'}`;

  // --- POSITION 1: CARRY ---
  const p1 = posMap.get(1);
  const enemyP1 = enemyPosMap.get(1);
  if (p1) {
    const p1Info = posDetailedMap.get(1);
    const lh = numOrNull(p1.last_hits);
    const gpm = numOrNull(p1.gold_per_min);
    const dmg = numOrNull(p1.hero_damage);
    const towerDmg = numOrNull(p1.tower_damage);
    const csPerMin = lh !== null ? Number((lh / durationMins).toFixed(1)) : null;

    const items = getPlayerItems(p1);
    const hasBkb = items.includes(ITEM_IDS.BKB) || playerBoughtKey(p1, ['black_king_bar']);
    const hasDefensiveAlt = items.some((it) => CARRY_DEFENSIVE_ALTS.has(it));
    const kp = getKP(p1);
    const kdaRatio = (p1.kills + p1.assists) / Math.max(1, p1.deaths);
    const dmgShare = dmg !== null && teamHeroDmg !== null ? Math.round((dmg / teamHeroDmg) * 100) : null;

    const isTempoCarry = HEROES_TEMPO_CORES.has(p1.hero_id);
    const csTarget = durationMins < 24 ? (isTempoCarry ? 5.2 : 6.2) : isTempoCarry ? 6.2 : 7.5;
    const gpmBenchmark = durationMins < 24 ? 480 : durationMins > 40 ? 630 : 570;

    const mistakes: string[] = [];
    const strengths: string[] = [];
    const diagnostics: DiagnosticEntry[] = [];
    const scoreFactors: string[] = [];

    // Pesos equilibrados sobre dimensiones observables
    const farmComponent =
      csPerMin !== null && gpm !== null
        ? Math.min(100, Math.max(15, Math.round((csPerMin / csTarget) * 55 + (gpm / gpmBenchmark) * 45)))
        : gpm !== null
          ? Math.min(100, Math.max(15, Math.round((gpm / gpmBenchmark) * 100)))
          : 55;
    const combatComponent =
      dmgShare !== null
        ? Math.min(100, Math.max(15, Math.round((dmgShare / 25) * 50 + (kdaRatio / 3.0) * 50)))
        : Math.min(100, Math.max(15, Math.round((kdaRatio / 3.0) * 100)));
    const survivalComponent = Math.min(100, Math.max(15, 100 - p1.deaths * 5.5));
    const objComponent =
      towerDmg !== null
        ? Math.min(100, Math.max(20, Math.round((towerDmg / 2500) * 100)))
        : null;

    const weights: Array<{ val: number; w: number }> = [
      { val: farmComponent, w: 0.35 },
      { val: combatComponent, w: 0.35 },
      { val: survivalComponent, w: 0.20 },
    ];
    if (objComponent !== null) weights.push({ val: objComponent, w: 0.10 });
    const weightSum = weights.reduce((s, x) => s + x.w, 0);
    let score = Math.round(weights.reduce((s, x) => s + x.val * x.w, 0) / weightSum);

    scoreFactors.push(`Economía/Farm: ${farmComponent}/100`);
    scoreFactors.push(`Combate/KDA: ${combatComponent}/100`);
    scoreFactors.push(`Supervivencia: ${survivalComponent}/100`);
    if (objComponent !== null) scoreFactors.push(`Presión torres: ${objComponent}/100`);

    if (csPerMin !== null && lh !== null) {
      if (csPerMin < csTarget * 0.62 && durationMins > 18) {
        const fact = `Registró ${csPerMin} CS/min (${lh} Last Hits en ${durationMins} min).`;
        const interp = `Está por debajo de la referencia contextual (~${csTarget} CS/min), lo que suele limitar la velocidad de escalado salvo que el equipo haya jugado a ritmo de peleas tempranas.`;
        mistakes.push(`${fact} (Referencia: ${csTarget} CS/min).`);
        diagnostics.push({
          observedFact: fact,
          ruleApplied: `CS/min < ${Number((csTarget * 0.62).toFixed(1))} en partida > 18m para Pos 1.`,
          interpretation: interp,
          context: baseContext(p1Info),
          confidence: p1Info?.confidence === 'high' ? 'high' : 'medium',
        });
        findings.push({
          category: 'farming',
          severity: 'warning',
          title: 'Pos 1 con CS/min por debajo de referencia',
          description: `${fact} ${interp}`,
          culpritHeroId: p1.hero_id,
          position: 1,
          diagnostic: diagnostics[diagnostics.length - 1],
        });
        recommendations.push('Pos 1: Evaluar rutas entre línea segura y campamentos cercanos para acelerar el ritmo de creeps por minuto.');
      } else if (csPerMin >= csTarget * 0.9) {
        strengths.push(`Sólido ritmo de farmeo: ${csPerMin} CS/min (${lh} Last Hits).`);
      }
    }

    if (p1.deaths >= 10) {
      const fact = `Acumuló ${p1.deaths} muertes en ${durationMins} minutos.`;
      const interp = 'Un volumen alto de muertes reduce tiempo activo de farm y suele conceder recompensas de racha al rival.';
      mistakes.push(fact);
      diagnostics.push({
        observedFact: fact,
        ruleApplied: 'Muertes >= 10 en rol Pos 1.',
        interpretation: interp,
        context: baseContext(p1Info),
        confidence: 'medium',
      });
      findings.push({
        category: 'fighting',
        severity: 'danger',
        title: 'Pos 1 con alto número de muertes',
        description: `${fact} ${interp}`,
        culpritHeroId: p1.hero_id,
        position: 1,
        diagnostic: diagnostics[diagnostics.length - 1],
      });
    } else if (p1.deaths <= 3 && durationMins >= 20) {
      strengths.push(`Baja exposición: solo ${p1.deaths} muertes en ${durationMins} minutos.`);
    }

    // Regla contextual de BKB: considera héroe, presión rival de CC/burst y alternativas defensivas
    if (!hasBkb && durationMins >= 28 && !HEROES_BKB_OPTIONAL.has(p1.hero_id)) {
      if (hasDefensiveAlt) {
        strengths.push('Optó por ítem defensivo alternativo (Linken/Manta/Lotus/Satanic) en lugar de BKB.');
      } else if (enemyControl.highPressure) {
        const fact = `No compró Black King Bar en una partida de ${durationMins} min frente a ${enemyControl.ccHeroCount} héroes rivales de control/ráfaga.`;
        const interp = 'Aunque la decisión depende de cada escaramuza, ante alta presión de control suele evaluarse BKB para sostener daño continuo en teamfights.';
        score = Math.max(15, score - 3);
        scoreFactors.push('Ajuste contextual BKB: -3');
        mistakes.push(fact);
        const diag: DiagnosticEntry = {
          observedFact: fact,
          ruleApplied: 'Sin BKB ni alternativa defensiva frente a composición enemiga con >= 2 controles/burst en partida >= 28m.',
          interpretation: interp,
          context: `${baseContext(p1Info)} · Héroes CC/burst rival: ${enemyControl.ccHeroCount}`,
          confidence: 'medium',
        };
        diagnostics.push(diag);
        findings.push({
          category: 'items',
          severity: 'warning',
          title: 'Pos 1 sin BKB frente a control rival',
          description: `${fact} ${interp}`,
          culpritHeroId: p1.hero_id,
          position: 1,
          diagnostic: diag,
        });
        recommendations.push('Pos 1: Valorar BKB o alternativa defensiva (Manta/Linken/Satanic) cuando la composición enemiga concentra múltiples incapacitaciones.');
      }
    }

    // Daño a torres: diferencia dato ausente vs 0 confirmado, y contexto de equipo encerrado
    if (towerDmg !== null) {
      if (towerDmg === 0 && durationMins > 20 && !HEROES_TOWER_DAMAGE_IRRELEVANT.has(p1.hero_id)) {
        if (teamTowerDmg !== null && teamTowerDmg < 600) {
          const fact = `Registró 0 de daño a torres, en un equipo que sumó apenas ${teamTowerDmg} de daño total a estructuras.`;
          diagnostics.push({
            observedFact: fact,
            ruleApplied: 'Tower damage = 0 con presión estructural de equipo < 600.',
            interpretation: 'El equipo completo no consiguió ventanas de asedio; no indica necesariamente fallo individual en el Pos 1.',
            context: baseContext(p1Info),
            confidence: 'low',
          });
        } else {
          const fact = `Registró 0 de daño a estructuras enemigas mientras el resto del equipo sumó ${(teamTowerDmg ?? 0).toLocaleString()}.`;
          const interp = 'Pudo estar enfocado en cazar héroes o defender, pero conviene convertir peleas ganadas en presión a torres.';
          mistakes.push('0 de daño a estructuras enemigas pese a que el equipo logró avanzar.');
          const diag: DiagnosticEntry = {
            observedFact: fact,
            ruleApplied: 'Tower damage = 0 confirmado con daño de equipo >= 600 en partida > 20m.',
            interpretation: interp,
            context: baseContext(p1Info),
            confidence: 'medium',
          };
          diagnostics.push(diag);
          findings.push({
            category: 'objectives',
            severity: 'warning',
            title: 'Pos 1 sin participación en daño a torres',
            description: `${fact} ${interp}`,
            culpritHeroId: p1.hero_id,
            position: 1,
            diagnostic: diag,
          });
        }
      } else if (towerDmg >= 3000) {
        strengths.push(`Gran presión a estructuras: ${towerDmg.toLocaleString()} de daño a torres.`);
      }
    }

    if (enemyP1 && p1.net_worth > 0 && enemyP1.net_worth > 0 && p1.net_worth < enemyP1.net_worth * 0.7) {
      mistakes.push(`Diferencia neta frente al Carry rival (${(p1.net_worth / 1000).toFixed(1)}k vs ${(enemyP1.net_worth / 1000).toFixed(1)}k).`);
    }

    score = Math.max(15, Math.min(99, score));
    const gpmAvgThreshold = Math.round(gpmBenchmark * 0.78);
    roles[1] = {
      position: 1,
      positionName: 'Hard Carry (HC / Pos 1)',
      positionConfidence: p1Info?.confidence,
      positionReason: p1Info?.reason,
      isManualOverride: p1Info?.isManualOverride,
      isHeuristic: true,
      scoreFactors,
      heroId: p1.hero_id,
      playerName: p1.personaname || 'Carry (HC)',
      playerSlot: p1.player_slot,
      accountId: p1.account_id,
      grade: getGrade(score),
      score,
      summary: mistakes.length > 0 ? mistakes[0] : 'Desempeño equilibrado en farmeo y presencia de combate.',
      metrics: [
        {
          label: 'CS / Min',
          value: csPerMin ?? 'N/D',
          benchmark: `${csTarget}+`,
          status: csPerMin === null ? 'unknown' : csPerMin >= csTarget * 0.9 ? 'good' : csPerMin >= csTarget * 0.65 ? 'average' : 'poor',
        },
        {
          label: 'GPM',
          value: gpm ?? 'N/D',
          benchmark: `${gpmBenchmark}+`,
          status: gpm === null ? 'unknown' : gpm >= gpmBenchmark ? 'good' : gpm >= gpmAvgThreshold ? 'average' : 'poor',
        },
        {
          label: 'KDA',
          value: `${p1.kills}/${p1.deaths}/${p1.assists}`,
          benchmark: '3.0+',
          status: kdaRatio >= 3.0 || p1.deaths <= 5 ? 'good' : kdaRatio >= 2.0 ? 'average' : 'poor',
        },
        {
          label: 'Daño Torres',
          value: towerDmg !== null ? towerDmg.toLocaleString() : 'N/D',
          benchmark: '3,000+',
          status: towerDmg === null ? 'unknown' : towerDmg >= 3000 ? 'good' : towerDmg >= 1000 ? 'average' : 'poor',
        },
      ],
      criticalMistakes: mistakes,
      keyStrengths: strengths,
      structuredDiagnostics: diagnostics,
    };
  }

  // --- POSITION 2: MIDLANER ---
  const p2 = posMap.get(2);
  const enemyP2 = enemyPosMap.get(2);
  if (p2) {
    const p2Info = posDetailedMap.get(2);
    const kp = getKP(p2);
    const kdaRatio = (p2.kills + p2.assists) / Math.max(1, p2.deaths);
    const lh = numOrNull(p2.last_hits);
    const gpm = numOrNull(p2.gold_per_min);
    const dmg = numOrNull(p2.hero_damage);
    const denies = numOrNull(p2.denies);
    const dmgShare = dmg !== null && teamHeroDmg !== null ? Math.round((dmg / teamHeroDmg) * 100) : null;
    const csPerMin = lh !== null ? Number((lh / durationMins).toFixed(1)) : null;

    const mistakes: string[] = [];
    const strengths: string[] = [];
    const diagnostics: DiagnosticEntry[] = [];
    const scoreFactors: string[] = [];

    const isTempoMid = HEROES_TEMPO_CORES.has(p2.hero_id);
    const midGpmBench = durationMins < 24 ? 420 : isTempoMid ? 470 : 520;
    const midCsBench = isTempoMid ? 5.0 : 6.0;

    const tempoScore =
      dmgShare !== null
        ? Math.min(100, Math.max(15, Math.round((kp / 55) * 55 + (dmgShare / 25) * 45)))
        : Math.min(100, Math.max(15, Math.round((kp / 55) * 100)));
    const combatScore = Math.min(100, Math.max(15, Math.round((kdaRatio / 3.0) * 60 + (p2.kills / Math.max(1, teamKills * 0.25)) * 40)));
    const laningScore =
      csPerMin !== null && gpm !== null
        ? Math.min(100, Math.max(15, Math.round((csPerMin / midCsBench) * 50 + (gpm / midGpmBench) * 50)))
        : gpm !== null
          ? Math.min(100, Math.max(15, Math.round((gpm / midGpmBench) * 100)))
          : 55;
    const survivalScore = Math.min(100, Math.max(15, 100 - p2.deaths * 6.5));

    let score = Math.round(tempoScore * 0.35 + combatScore * 0.35 + laningScore * 0.20 + survivalScore * 0.10);
    scoreFactors.push(`Tempo/Participación: ${tempoScore}/100`);
    scoreFactors.push(`Combate/KDA: ${combatScore}/100`);
    scoreFactors.push(`Línea/Economía: ${laningScore}/100`);
    scoreFactors.push(`Supervivencia: ${survivalScore}/100`);

    if (p2.deaths <= 6 && durationMins > 20) {
      strengths.push(`Posicionamiento disciplinado: solo ${p2.deaths} muertes en ${durationMins} minutos.`);
    } else if (p2.deaths >= 10) {
      const fact = `Acumuló ${p2.deaths} muertes en ${durationMins}m.`;
      const interp = 'Un midlaner con muertes reiteradas pierde tiempo de presencia y control del mapa en fase media.';
      mistakes.push(fact);
      const diag: DiagnosticEntry = {
        observedFact: fact,
        ruleApplied: 'Muertes >= 10 en Pos 2.',
        interpretation: interp,
        context: baseContext(p2Info),
        confidence: 'medium',
      };
      diagnostics.push(diag);
      findings.push({
        category: 'fighting',
        severity: 'danger',
        title: 'Pos 2 (Midlaner) con muertes reiteradas',
        description: `${fact} ${interp}`,
        culpritHeroId: p2.hero_id,
        position: 2,
        diagnostic: diag,
      });
    }

    if (denies !== null && denies >= 12) {
      strengths.push(`Buen control de oleada en línea con ${denies} denies.`);
    }

    if (kp < 38 && durationMins > 20 && teamKills >= 5) {
      const fact = `Participación en bajas del ${kp}% (${p2.kills} kills + ${p2.assists} asistencias de ${teamKills} bajas del equipo).`;
      const interp = 'Indica baja intervención en peleas del equipo, aunque puede responder a una estrategia enfocada en split-push o defensa.';
      mistakes.push(`Baja participación en peleas: ${kp}% KP.`);
      const diag: DiagnosticEntry = {
        observedFact: fact,
        ruleApplied: 'Kill Participation < 38% en partida > 20m con >= 5 bajas de equipo.',
        interpretation: interp,
        context: baseContext(p2Info),
        confidence: 'medium',
      };
      diagnostics.push(diag);
      findings.push({
        category: 'fighting',
        severity: 'warning',
        title: 'Pos 2 con baja participación en escaramuzas',
        description: `${fact} ${interp}`,
        culpritHeroId: p2.hero_id,
        position: 2,
        diagnostic: diag,
      });
    } else if (kp >= 55) {
      strengths.push(`Participación activa en combate: ${kp}% de Kill Participation.`);
    }

    if (gpm !== null && gpm < midGpmBench * 0.78 && durationMins > 20) {
      const fact = `Cerró con ${gpm} GPM (referencia contextual ~${midGpmBench} GPM).`;
      diagnostics.push({
        observedFact: fact,
        ruleApplied: `GPM < ${Math.round(midGpmBench * 0.78)} en partida > 20m.`,
        interpretation: 'Economía comprimida para carril central; puede reflejar presión intensa o falta de farm entre rotaciones.',
        context: baseContext(p2Info),
        confidence: 'medium',
      });
      findings.push({
        category: 'farming',
        severity: 'warning',
        title: 'Pos 2 (Mid) con GPM inferior a la referencia',
        description: fact,
        culpritHeroId: p2.hero_id,
        position: 2,
        diagnostic: diagnostics[diagnostics.length - 1],
      });
    }

    if (enemyP2 && p2.net_worth > 0 && enemyP2.net_worth > 0 && p2.net_worth < enemyP2.net_worth * 0.75) {
      mistakes.push(`Desventaja neta frente al Mid rival (${(p2.net_worth / 1000).toFixed(1)}k vs ${(enemyP2.net_worth / 1000).toFixed(1)}k).`);
    }

    score = Math.max(15, Math.min(99, score));
    roles[2] = {
      position: 2,
      positionName: 'Midlaner (Medio / Pos 2)',
      positionConfidence: p2Info?.confidence,
      positionReason: p2Info?.reason,
      isManualOverride: p2Info?.isManualOverride,
      isHeuristic: true,
      scoreFactors,
      heroId: p2.hero_id,
      playerName: p2.personaname || 'Midlaner',
      playerSlot: p2.player_slot,
      accountId: p2.account_id,
      grade: getGrade(score),
      score,
      summary: mistakes.length > 0 ? mistakes[0] : 'Control de carril central y rotaciones consistentes.',
      metrics: [
        { label: 'Participación', value: `${kp}%`, benchmark: '50%+', status: kp >= 50 ? 'good' : kp >= 38 ? 'average' : 'poor' },
        {
          label: 'Daño Héroe',
          value: dmg !== null ? dmg.toLocaleString() : 'N/D',
          benchmark: '16,000+',
          status: dmg === null ? 'unknown' : dmg >= 16000 ? 'good' : dmg >= 10000 ? 'average' : 'poor',
        },
        {
          label: 'Denies Línea',
          value: denies !== null ? denies : 'N/D',
          benchmark: '10+',
          status: denies === null ? 'unknown' : denies >= 10 ? 'good' : 'average',
        },
        { label: 'KDA', value: `${p2.kills}/${p2.deaths}/${p2.assists}`, benchmark: '3.0+', status: kdaRatio >= 3.0 || p2.deaths <= 6 ? 'good' : 'poor' },
      ],
      criticalMistakes: mistakes,
      keyStrengths: strengths,
      structuredDiagnostics: diagnostics,
    };
  }

  // --- POSITION 3: OFFLANER ---
  const p3 = posMap.get(3);
  if (p3) {
    const p3Info = posDetailedMap.get(3);
    const items = getPlayerItems(p3);
    const hasTeamUtility = items.some((it) => OFF_TEAM_UTILITY_ITEMS.has(it));
    const hasInitiation = items.some((it) => OFF_INIT_ITEMS.has(it));
    const kp = getKP(p3);
    const kdaRatio = (p3.kills + p3.assists) / Math.max(1, p3.deaths);
    const dmg = numOrNull(p3.hero_damage);
    const towerDmg = numOrNull(p3.tower_damage);

    const mistakes: string[] = [];
    const strengths: string[] = [];
    const diagnostics: DiagnosticEntry[] = [];
    const scoreFactors: string[] = [];

    const isNonAuraHero = HEROES_OFFLANE_NON_AURA.has(p3.hero_id);
    const combatScore = Math.min(100, Math.max(15, Math.round((kp / 50) * 55 + (kdaRatio / 2.5) * 45)));

    // Escala gradual sin castigo binario extremo: valora utilidad, iniciación, combate y cobertura aliada
    let utilityScore = 62;
    if (isNonAuraHero) {
      utilityScore = Math.min(100, Math.max(30, combatScore));
    } else {
      utilityScore = 45;
      if (hasTeamUtility) utilityScore += 28;
      if (hasInitiation) utilityScore += 27;
      if (!hasTeamUtility && teamHasAllyAura) utilityScore += 10; // Otro aliado ya cubrió auras
      if (!hasTeamUtility && !hasInitiation && durationMins < 24) utilityScore += 15; // Partida muy corta
      utilityScore = Math.min(100, utilityScore);
    }

    const dmgRatio = dmg !== null && teamHeroDmg !== null ? dmg / Math.max(1, teamHeroDmg * 0.22) : null;
    const pressureScore =
      towerDmg !== null && dmgRatio !== null
        ? Math.min(100, Math.max(15, Math.round((towerDmg / 1500) * 50 + dmgRatio * 50)))
        : dmgRatio !== null
          ? Math.min(100, Math.max(15, Math.round(dmgRatio * 100)))
          : 55;
    const deathScore = Math.min(100, Math.max(15, 100 - p3.deaths * 5.5));

    // Pesos equilibrados (ningún check binario de ítems domina el score)
    let score = Math.round(combatScore * 0.35 + utilityScore * 0.25 + pressureScore * 0.25 + deathScore * 0.15);
    scoreFactors.push(`Combate/KP: ${combatScore}/100`);
    scoreFactors.push(`Utilidad/Iniciación: ${utilityScore}/100`);
    scoreFactors.push(`Presión/Daño: ${pressureScore}/100`);
    scoreFactors.push(`Supervivencia: ${deathScore}/100`);

    if (hasTeamUtility && hasInitiation) {
      strengths.push('Combinó herramientas de iniciación/movilidad con mitigación o aura de equipo.');
    } else if (!isNonAuraHero && !hasTeamUtility && !hasInitiation && durationMins > 26 && p3.net_worth >= 7500) {
      const fact = `En ${durationMins} min (${(p3.net_worth / 1000).toFixed(1)}k NW) no registró ítems de iniciación ni auras defensivas estándar.`;
      const interp = teamHasAllyAura
        ? 'Otro compañero cubrió auras defensivas, aunque una herramienta de iniciación (ej. Blink) suele ampliar las opciones del offlaner.'
        : 'Ningún jugador del equipo armó Pipe/Crimson/Greaves/Lotus; un ítem de mitigación grupal suele ser valioso en peleas 5v5.';
      mistakes.push(fact);
      const diag: DiagnosticEntry = {
        observedFact: fact,
        ruleApplied: 'Pos 3 sin ítem de utilidad de equipo ni iniciación en partida > 26m y >= 7.5k NW.',
        interpretation: interp,
        context: `${baseContext(p3Info)} · Auras aliadas: ${teamHasAllyAura ? 'Sí' : 'No'}`,
        confidence: 'medium',
      };
      diagnostics.push(diag);
      findings.push({
        category: 'items',
        severity: teamHasAllyAura ? 'info' : 'warning',
        title: 'Pos 3 sin auras ni herramienta de iniciación',
        description: `${fact} ${interp}`,
        culpritHeroId: p3.hero_id,
        position: 3,
        diagnostic: diag,
      });
    }

    if (p3.deaths >= 11) {
      mistakes.push(`Murió ${p3.deaths} veces en primera línea.`);
    }

    if (towerDmg !== null && towerDmg >= 1000) {
      strengths.push(`Aportó presión directa a torres: ${towerDmg.toLocaleString()} de daño a estructuras.`);
    }

    score = Math.max(15, Math.min(99, score));
    roles[3] = {
      position: 3,
      positionName: 'Offlaner (Lateral / Pos 3)',
      positionConfidence: p3Info?.confidence,
      positionReason: p3Info?.reason,
      isManualOverride: p3Info?.isManualOverride,
      isHeuristic: true,
      scoreFactors,
      heroId: p3.hero_id,
      playerName: p3.personaname || 'Offlaner (Lateral)',
      playerSlot: p3.player_slot,
      accountId: p3.account_id,
      grade: getGrade(score),
      score,
      summary: mistakes.length > 0 ? mistakes[0] : 'Presencia sólida en primera línea e impacto en peleas.',
      metrics: [
        { label: 'Participación', value: `${kp}%`, benchmark: '50%+', status: kp >= 50 ? 'good' : kp >= 38 ? 'average' : 'poor' },
        {
          label: 'Daño Héroe',
          value: dmg !== null ? dmg.toLocaleString() : 'N/D',
          benchmark: '14,000+',
          status: dmg === null ? 'unknown' : dmg >= 14000 ? 'good' : 'average',
        },
        {
          label: isNonAuraHero ? 'Combate' : 'Utilidad/Inic.',
          value: isNonAuraHero ? `${kp}% KP` : hasTeamUtility && hasInitiation ? 'Ambos' : hasTeamUtility || hasInitiation ? 'Parcial' : 'Sin',
          benchmark: isNonAuraHero ? '50%+ KP' : 'Contextual',
          status: isNonAuraHero ? (kp >= 45 ? 'good' : 'average') : hasTeamUtility || hasInitiation ? 'good' : 'average',
        },
        {
          label: 'Daño Torres',
          value: towerDmg !== null ? towerDmg.toLocaleString() : 'N/D',
          benchmark: '1,000+',
          status: towerDmg === null ? 'unknown' : towerDmg >= 1000 ? 'good' : 'average',
        },
      ],
      criticalMistakes: mistakes,
      keyStrengths: strengths,
      structuredDiagnostics: diagnostics,
    };
  }

  // --- POSITION 4: SOFT SUPPORT ---
  const p4 = posMap.get(4);
  if (p4) {
    const p4Info = posDetailedMap.get(4);
    const kp = getKP(p4);
    const items = getPlayerItems(p4);
    const hasUtility = items.some((it) => SUPPORT_UTILITY_EXTENDED.has(it));
    const kdaRatio = (p4.kills + p4.assists) / Math.max(1, p4.deaths);
    const dmg = numOrNull(p4.hero_damage);
    const dmgShare = dmg !== null && teamHeroDmg !== null ? Math.round((dmg / teamHeroDmg) * 100) : null;

    const mistakes: string[] = [];
    const strengths: string[] = [];
    const diagnostics: DiagnosticEntry[] = [];
    const scoreFactors: string[] = [];

    const combatScore = Math.min(100, Math.max(15, Math.round((kp / 55) * 55 + (kdaRatio / 2.5) * 45)));
    const damageScore =
      dmgShare !== null
        ? Math.min(100, Math.max(15, Math.round((dmgShare / 18) * 60 + (p4.assists / Math.max(8, teamKills * 0.35)) * 40)))
        : Math.min(100, Math.max(15, Math.round((p4.assists / Math.max(8, teamKills * 0.35)) * 100)));
    const utilScore = hasUtility ? 92 : p4.net_worth < 6000 || durationMins < 24 ? 65 : 52;
    const deathScore = Math.min(100, Math.max(15, 100 - p4.deaths * 5.5));

    let score = Math.round(combatScore * 0.40 + damageScore * 0.30 + utilScore * 0.15 + deathScore * 0.15);
    scoreFactors.push(`Presencia/KP: ${combatScore}/100`);
    scoreFactors.push(`Asistencias/Daño: ${damageScore}/100`);
    scoreFactors.push(`Utilidad: ${utilScore}/100`);
    scoreFactors.push(`Supervivencia: ${deathScore}/100`);

    if (dmgShare !== null && dmgShare >= 22) {
      strengths.push(`Alto aporte ofensivo para soporte: ${dmgShare}% del daño del equipo.`);
    }
    if (p4.deaths >= 10) {
      mistakes.push(`Murió ${p4.deaths} veces en ${durationMins}m.`);
    } else if (p4.deaths <= 5) {
      strengths.push(`Buen posicionamiento defensivo: solo ${p4.deaths} muertes.`);
    }
    if (kp < 40 && durationMins > 20 && teamKills >= 5) {
      mistakes.push(`Participación moderada-baja en escaramuzas (${kp}% KP).`);
    }

    score = Math.max(15, Math.min(99, score));
    roles[4] = {
      position: 4,
      positionName: 'Soft Support (Soporte 4)',
      positionConfidence: p4Info?.confidence,
      positionReason: p4Info?.reason,
      isManualOverride: p4Info?.isManualOverride,
      isHeuristic: true,
      scoreFactors,
      heroId: p4.hero_id,
      playerName: p4.personaname || 'Support 4',
      playerSlot: p4.player_slot,
      accountId: p4.account_id,
      grade: getGrade(score),
      score,
      summary: mistakes.length > 0 ? mistakes[0] : 'Buen impacto de combate y utilidad de mapa.',
      metrics: [
        { label: 'Participación', value: `${kp}%`, benchmark: '50%+', status: kp >= 50 ? 'good' : kp >= 38 ? 'average' : 'poor' },
        {
          label: 'Daño Héroe',
          value: dmg !== null ? dmg.toLocaleString() : 'N/D',
          benchmark: '12,000+',
          status: dmg === null ? 'unknown' : dmg >= 12000 ? 'good' : 'average',
        },
        { label: 'Asistencias', value: p4.assists, benchmark: '12+', status: p4.assists >= 12 ? 'good' : 'average' },
        { label: 'Utilidad', value: hasUtility ? 'Sí' : 'No', benchmark: 'Contextual', status: hasUtility ? 'good' : 'average' },
      ],
      criticalMistakes: mistakes,
      keyStrengths: strengths,
      structuredDiagnostics: diagnostics,
    };
  }

  // --- POSITION 5: HARD SUPPORT ---
  const p5 = posMap.get(5);
  if (p5) {
    const p5Info = posDetailedMap.get(5);
    const items = getPlayerItems(p5);
    const hasSaveItem = items.some((it) => SUPPORT_UTILITY_EXTENDED.has(it));
    const kp = getKP(p5);
    const kdaRatio = (p5.kills + p5.assists) / Math.max(1, p5.deaths);

    const mistakes: string[] = [];
    const strengths: string[] = [];
    const diagnostics: DiagnosticEntry[] = [];
    const scoreFactors: string[] = [];

    const obs = numOrNull(p5.obs_placed);
    const sen = numOrNull(p5.sen_placed);
    const expectedPos5Obs = Math.max(5, Math.round((durationMins / 40) * 11));

    const saveScore = hasSaveItem ? 90 : HEROES_BUILT_IN_SAVE.has(p5.hero_id) ? 75 : p5.net_worth < 6000 || durationMins < 26 ? 62 : 48;
    const combatScore = Math.min(100, Math.max(15, Math.round((kp / 45) * 60 + (kdaRatio / 2.0) * 40)));
    const deathScore = Math.min(100, Math.max(15, 100 - p5.deaths * 5.0));

    let score = 60;
    if (obs !== null) {
      const senScore = sen !== null ? (sen / 8) * 35 : 18;
      const visionScore = Math.min(100, Math.max(15, Math.round((obs / expectedPos5Obs) * 65 + senScore)));
      score = Math.round(visionScore * 0.35 + saveScore * 0.25 + combatScore * 0.25 + deathScore * 0.15);
      scoreFactors.push(`Visión: ${visionScore}/100`);

      if (obs < expectedPos5Obs && durationMins > 20) {
        const fact = `Colocó ${obs} Observer Wards en ${durationMins} min (referencia ~${expectedPos5Obs}).`;
        const interp = 'Una cobertura reducida de visión dificulta anticipar rotaciones, aunque otros aliados o el deward rival también influyen.';
        mistakes.push(fact);
        const diag: DiagnosticEntry = {
          observedFact: fact,
          ruleApplied: `obs_placed < ${expectedPos5Obs} en partida > 20m (telemetría parseada).`,
          interpretation: interp,
          context: baseContext(p5Info),
          confidence: 'medium',
        };
        diagnostics.push(diag);
        findings.push({
          category: 'vision',
          severity: obs <= 2 ? 'danger' : 'warning',
          title: 'Pos 5 con baja colocación de Observers',
          description: `${fact} ${interp}`,
          culpritHeroId: p5.hero_id,
          position: 5,
          diagnostic: diag,
        });
      } else if (obs >= expectedPos5Obs) {
        strengths.push(`Buena cobertura de visión con ${obs} Observers${sen !== null ? ` y ${sen} Sentries` : ''}.`);
      }
    } else {
      score = Math.round(saveScore * 0.30 + combatScore * 0.45 + deathScore * 0.25);
      scoreFactors.push('Visión: N/D (sin parsear)');
    }

    scoreFactors.push(`Utilidad/Salvación: ${saveScore}/100`);
    scoreFactors.push(`Participación/KP: ${combatScore}/100`);
    scoreFactors.push(`Supervivencia: ${deathScore}/100`);

    if (hasSaveItem) {
      strengths.push('Adquirió ítems de utilidad o salvación para proteger a sus núcleos.');
    } else if (HEROES_BUILT_IN_SAVE.has(p5.hero_id)) {
      strengths.push('Héroe con herramientas de salvación/curación integradas en su kit.');
    } else if (durationMins > 26 && p5.net_worth >= 6000) {
      const fact = `En ${durationMins} min (${(p5.net_worth / 1000).toFixed(1)}k NW) no completó ítem clásico de salvación/utilidad (Force Staff, Glimmer, Eul, Lotus, Pavise).`;
      const interp = 'Dependiendo del draft rival, un ítem de reposicionamiento o mitigación suele dar margen de supervivencia a los cores.';
      mistakes.push(fact);
      const diag: DiagnosticEntry = {
        observedFact: fact,
        ruleApplied: 'Pos 5 sin ítem de utilidad/rescate en partida > 26m y >= 6k NW.',
        interpretation: interp,
        context: baseContext(p5Info),
        confidence: 'medium',
      };
      diagnostics.push(diag);
      findings.push({
        category: 'items',
        severity: 'warning',
        title: 'Pos 5 sin herramienta adicional de salvación',
        description: `${fact} ${interp}`,
        culpritHeroId: p5.hero_id,
        position: 5,
        diagnostic: diag,
      });
    }

    if (p5.deaths >= 12) {
      mistakes.push(`Registró ${p5.deaths} muertes en ${durationMins}m.`);
      findings.push({
        category: 'fighting',
        severity: 'warning',
        title: 'Pos 5 con muertes elevadas',
        description: `${p5.deaths} muertes pueden reflejar iniciaciones difíciles de evitar o exposición al colocar visión.`,
        culpritHeroId: p5.hero_id,
        position: 5,
      });
    }

    score = Math.max(15, Math.min(99, score));
    roles[5] = {
      position: 5,
      positionName: 'Hard Support (Soporte 5)',
      positionConfidence: p5Info?.confidence,
      positionReason: p5Info?.reason,
      isManualOverride: p5Info?.isManualOverride,
      isHeuristic: true,
      scoreFactors,
      heroId: p5.hero_id,
      playerName: p5.personaname || 'Support 5',
      playerSlot: p5.player_slot,
      accountId: p5.account_id,
      grade: getGrade(score),
      score,
      summary: mistakes.length > 0 ? mistakes[0] : 'Protección de cores y soporte efectivo.',
      metrics: [
        { label: 'Participación', value: `${kp}%`, benchmark: '45%+', status: kp >= 45 ? 'good' : kp >= 32 ? 'average' : 'poor' },
        { label: 'Asistencias', value: p5.assists, benchmark: '14+', status: p5.assists >= 14 ? 'good' : 'average' },
        { label: 'Utilidad/Save', value: hasSaveItem ? 'Sí' : 'No', benchmark: 'Contextual', status: hasSaveItem ? 'good' : 'average' },
        { label: 'Muertes', value: p5.deaths, benchmark: '< 8', status: p5.deaths <= 7 ? 'good' : p5.deaths <= 10 ? 'average' : 'poor' },
      ],
      criticalMistakes: mistakes,
      keyStrengths: strengths,
      structuredDiagnostics: diagnostics,
    };
  }

  // --------------------------------------------------------------------------
  // 3. HALLAZGOS MACRO DE EQUIPO (solo cuando los datos existen realmente)
  // --------------------------------------------------------------------------
  const teamDeniesArr = teamPlayers.map((p) => numOrNull(p.denies)).filter((v): v is number => v !== null);
  const enemyDeniesArr = enemyPlayers.map((p) => numOrNull(p.denies)).filter((v): v is number => v !== null);
  if (teamDeniesArr.length === teamPlayers.length && teamPlayers.length > 0 && durationMins > 15) {
    const totalDenies = teamDeniesArr.reduce((a, b) => a + b, 0);
    const enemyDenies = enemyDeniesArr.reduce((a, b) => a + b, 0);
    if (totalDenies < 15) {
      findings.push({
        category: 'laning',
        severity: totalDenies < 8 ? 'danger' : 'warning',
        title: 'Control de oleada limitado (Pocos Denies)',
        description: `El equipo sumó ${totalDenies} denies confirmados (vs ${enemyDenies} del rival).`,
      });
    } else if (totalDenies >= 25) {
      findings.push({
        category: 'laning',
        severity: 'info',
        title: 'Buen control de denies en fase de líneas',
        description: `El equipo acumuló ${totalDenies} denies (vs ${enemyDenies} del rival).`,
      });
    }
  }

  // Telemetría minuto 10 (solo si todos o la mayoría tienen gold_t[10])
  const teamGold10Arr = teamPlayers.map((p) => p.gold_t?.[10]).filter((v): v is number => typeof v === 'number');
  const enemyGold10Arr = enemyPlayers.map((p) => p.gold_t?.[10]).filter((v): v is number => typeof v === 'number');
  if (teamGold10Arr.length >= 4 && enemyGold10Arr.length >= 4) {
    const teamGold10 = teamGold10Arr.reduce((a, b) => a + b, 0);
    const enemyGold10 = enemyGold10Arr.reduce((a, b) => a + b, 0);
    const diff10 = teamGold10 - enemyGold10;
    if (diff10 <= -2000) {
      findings.push({
        category: 'laning',
        severity: 'danger',
        title: 'Desventaja temprana al minuto 10',
        description: `Al minuto 10 el equipo registraba ${Math.abs(diff10).toLocaleString()} menos de oro (${teamGold10.toLocaleString()} vs ${enemyGold10.toLocaleString()}).`,
      });
    } else if (diff10 >= 2000) {
      findings.push({
        category: 'laning',
        severity: 'info',
        title: 'Ventaja sólida al minuto 10',
        description: `Al minuto 10 el equipo sumaba +${diff10.toLocaleString()} de oro (${teamGold10.toLocaleString()} vs ${enemyGold10.toLocaleString()}).`,
      });
    }
  }

  const teamGpmArr = teamPlayers.map((p) => numOrNull(p.gold_per_min)).filter((v): v is number => v !== null && v > 0);
  const enemyGpmArr = enemyPlayers.map((p) => numOrNull(p.gold_per_min)).filter((v): v is number => v !== null && v > 0);
  if (teamGpmArr.length > 0 && enemyGpmArr.length > 0) {
    const teamAvgGpm = Math.round(teamGpmArr.reduce((a, b) => a + b, 0) / teamGpmArr.length);
    const enemyAvgGpm = Math.round(enemyGpmArr.reduce((a, b) => a + b, 0) / enemyGpmArr.length);
    if (teamAvgGpm < enemyAvgGpm - 50) {
      findings.push({
        category: 'farming',
        severity: 'warning',
        title: 'Ritmo de economía inferior al rival',
        description: `El GPM promedio observado del equipo fue ${teamAvgGpm} frente a ${enemyAvgGpm} del rival (-${enemyAvgGpm - teamAvgGpm} GPM).`,
      });
    } else if (teamAvgGpm >= enemyAvgGpm + 50) {
      findings.push({
        category: 'farming',
        severity: 'info',
        title: 'Superioridad de farmeo y economía',
        description: `El equipo promedió ${teamAvgGpm} GPM frente a ${enemyAvgGpm} GPM del rival (+${teamAvgGpm - enemyAvgGpm} GPM).`,
      });
    }
  }

  if (teamTowerDmg !== null && enemyTowerDmg !== null) {
    if ((teamTowerDmg < 2500 && durationMins > 25) || (teamTowerDmg < enemyTowerDmg * 0.55 && durationMins > 20)) {
      findings.push({
        category: 'objectives',
        severity: 'danger',
        title: 'Bajo daño a estructuras',
        description: `El equipo registró ${teamTowerDmg.toLocaleString()} de daño a torres frente a ${enemyTowerDmg.toLocaleString()} del rival.`,
      });
      recommendations.push(
        'Objetivos: Tras ganar escaramuzas clave con ventaja numérica, priorizar presión inmediata a torres cercanas.'
      );
    } else if (teamTowerDmg >= Math.max(5000, enemyTowerDmg * 1.3)) {
      findings.push({
        category: 'objectives',
        severity: 'info',
        title: 'Buena conversión de ventaja en objetivos',
        description: `El equipo acumuló ${teamTowerDmg.toLocaleString()} de daño a estructuras (vs ${enemyTowerDmg.toLocaleString()} del rival).`,
      });
    }
  }

  if (hasParsedTelemetry) {
    const allObsLogs = teamPlayers
      .flatMap((p) => p.obs_log || [])
      .map((w) => w.time)
      .sort((a, b) => a - b);

    if (allObsLogs.length > 1) {
      let maxGap = 0;
      let gapStart = 0;
      for (let i = 1; i < allObsLogs.length; i++) {
        const gap = allObsLogs[i] - allObsLogs[i - 1];
        if (gap > maxGap) {
          maxGap = gap;
          gapStart = allObsLogs[i - 1];
        }
      }
      if (maxGap >= 450) {
        const minStart = Math.round(gapStart / 60);
        findings.push({
          category: 'vision',
          severity: 'danger',
          title: `Intervalo sin colocación de Observers (desde min ${minStart}:00)`,
          description: `Según obs_log, transcurrieron ${Math.round(maxGap / 60)} minutos sin colocar nuevos Observer Wards en el mapa.`,
          timestamp: `${minStart}:00`,
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // 4. RESUMEN EJECUTIVO
  // --------------------------------------------------------------------------
  if (findings.some((f) => f.category === 'macro') && tippingPoint) {
    executiveSummary.push(
      `Variación económica brusca en el minuto ${tippingPoint.minute}:00 (-${tippingPoint.goldSwing.toLocaleString()} de oro en 3 min).`
    );
  }
  if (findings.some((f) => f.position === 1 && (f.severity === 'danger' || f.severity === 'warning'))) {
    executiveSummary.push('Pos 1 presentó alertas en ritmo de escalado, supervivencia o participación en estructuras según su contexto.');
  }
  if (findings.some((f) => f.position === 2 && (f.severity === 'danger' || f.severity === 'warning'))) {
    executiveSummary.push('Pos 2 registró señales de baja presencia en peleas o economía ajustada respecto a su referencia.');
  }
  if (findings.some((f) => f.position === 3 && (f.severity === 'danger' || f.severity === 'warning'))) {
    executiveSummary.push('Pos 3 mostró carencias de utilidad grupal o exceso de bajas en primera línea.');
  }
  if (findings.some((f) => (f.position === 4 || f.position === 5) && (f.severity === 'danger' || f.severity === 'warning'))) {
    executiveSummary.push('Los soportes reflejaron oportunidades de mejora en cobertura de visión o ítems defensivos.');
  }

  if (executiveSummary.length === 0) {
    if (isVictory) {
      executiveSummary.push('Desempeño colectivo consistente según las métricas observables de la partida.');
    } else {
      executiveSummary.push('No se detectaron anomalías individuales graves; el resultado estuvo ligado a la diferencia global en peleas y presión de mapa.');
    }
  }

  const uniqueRecommendations = Array.from(new Set(recommendations));

  // --------------------------------------------------------------------------
  // 5. TEAM SCORES (renormalizados sobre dimensiones realmente disponibles)
  // --------------------------------------------------------------------------
  const weightedAvg = (pairs: Array<{ score: number | undefined; w: number }>, fallback = 50): number => {
    const valid = pairs.filter((x): x is { score: number; w: number } => typeof x.score === 'number');
    if (valid.length === 0) return fallback;
    const totalW = valid.reduce((s, x) => s + x.w, 0);
    return Math.round(valid.reduce((s, x) => s + x.score * x.w, 0) / totalW);
  };

  const laningScore = weightedAvg([
    { score: roles[1]?.score, w: 0.30 },
    { score: roles[2]?.score, w: 0.30 },
    { score: roles[3]?.score, w: 0.20 },
    { score: roles[4]?.score, w: 0.10 },
    { score: roles[5]?.score, w: 0.10 },
  ]);

  const visionScore = hasParsedTelemetry
    ? weightedAvg([
        { score: roles[5]?.score, w: 0.7 },
        { score: roles[4]?.score, w: 0.3 },
      ])
    : null;

  const economyScore = weightedAvg([
    { score: roles[1]?.score, w: 0.45 },
    { score: roles[2]?.score, w: 0.30 },
    { score: roles[3]?.score, w: 0.15 },
    { score: roles[4]?.score, w: 0.05 },
    { score: roles[5]?.score, w: 0.05 },
  ]);

  // Incluye los 5 roles en teamfightScore (antes excluía Pos 1 y Pos 5)
  const teamfightScore = weightedAvg([
    { score: roles[1]?.score, w: 0.20 },
    { score: roles[2]?.score, w: 0.25 },
    { score: roles[3]?.score, w: 0.25 },
    { score: roles[4]?.score, w: 0.15 },
    { score: roles[5]?.score, w: 0.15 },
  ]);

  const objectivesScore =
    teamTowerDmg !== null && enemyTowerDmg !== null
      ? Math.min(100, Math.max(15, Math.round((teamTowerDmg / Math.max(5000, enemyTowerDmg)) * 100)))
      : null;

  // Overall renormalizado dinámicamente sin inventar valores por dimensiones null
  const overallPairs: Array<{ val: number; w: number }> = [
    { val: laningScore, w: 0.25 },
    { val: economyScore, w: 0.25 },
    { val: teamfightScore, w: 0.25 },
  ];
  if (visionScore !== null) overallPairs.push({ val: visionScore, w: 0.15 });
  if (objectivesScore !== null) overallPairs.push({ val: objectivesScore, w: 0.10 });
  const totalOverallW = overallPairs.reduce((s, x) => s + x.w, 0);
  const overall = Math.round(overallPairs.reduce((s, x) => s + x.val * x.w, 0) / totalOverallW);

  return {
    isVictory,
    targetPlayer: focusPlayer,
    targetTeamIsRadiant,
    hasParsedTelemetry,
    tippingPoint,
    executiveSummary,
    roles,
    findings,
    recommendations: uniqueRecommendations,
    teamScores: {
      laning: laningScore,
      vision: visionScore,
      economy: economyScore,
      teamfight: teamfightScore,
      objectives: objectivesScore,
      overall,
    },
  };
}
