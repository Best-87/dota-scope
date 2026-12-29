/**
 * "Lectura del pick" y comparador de héroes (ideas adoptadas de Dota Forge).
 *
 * Lógica pura, sin red: todo se calcula con datos reales ya pedidos por la
 * app (matchups de OpenDota cacheados por A1, pool personal del jugador y
 * heroStats global). Si falta muestra, se dice; nunca se inventa un %.
 */

export interface MatchupRow {
  enemyId: number;
  enemyName: string;
  /** Partidas de la muestra; 0 si no hay dato. */
  games: number;
  /** % de victoria del héroe candidato contra ese enemigo; null sin muestra. */
  winRate: number | null;
}

export interface PersonalPoolStat {
  games: number;
  winRate: number;
}

export interface PickReadInput {
  heroName: string;
  rows: MatchupRow[];
  personal?: PersonalPoolStat | null;
  /** Roles que el equipo necesita y este héroe cubre (ej. "Iniciación"). */
  coveredRoles?: string[];
}

export interface PickRead {
  /** Nota 1.0–10.0, o null si no hay datos suficientes para puntuar. */
  score: number | null;
  bullets: string[];
  /** Promedio ponderado de winrate contra enemigos con muestra, o null. */
  avgWinRate: number | null;
  sampledEnemies: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Nota /10 del pick:
 * - base 5.0
 * - matchups: promedio ponderado por raíz de partidas; cada punto de
 *   winrate sobre 50 suma 0.30 (tope ±2.5)
 * - punto débil: algún enemigo con <45% y muestra ≥30 resta 0.7
 * - pool personal (≥3 partidas): cada punto sobre 50 suma 0.08 (tope ±1.5),
 *   más hasta +0.5 de confianza si el winrate personal es ≥50%
 * - roles cubiertos que el equipo necesita: +0.3 c/u, tope +0.9
 */
export function computePickRead(input: PickReadInput): PickRead {
  const sampled = input.rows.filter((r) => r.winRate !== null && r.games > 0);
  const personal = input.personal && input.personal.games >= 3 ? input.personal : null;
  const covered = input.coveredRoles ?? [];

  let avgWinRate: number | null = null;
  if (sampled.length > 0) {
    let weightSum = 0;
    let acc = 0;
    for (const r of sampled) {
      const w = Math.sqrt(r.games);
      weightSum += w;
      acc += (r.winRate as number) * w;
    }
    avgWinRate = round1(acc / weightSum);
  }

  const bullets: string[] = [];

  if (sampled.length > 0) {
    const best = [...sampled].sort((a, b) => (b.winRate as number) - (a.winRate as number))[0];
    const worst = [...sampled].sort((a, b) => (a.winRate as number) - (b.winRate as number))[0];
    if ((best.winRate as number) >= 52) {
      bullets.push(
        `Gana el ${best.winRate}% contra ${best.enemyName} en ${best.games} partidas.`
      );
    }
    if ((worst.winRate as number) < 45 && worst.games >= 30) {
      bullets.push(
        `Punto débil: solo ${worst.winRate}% contra ${worst.enemyName} (${worst.games} partidas).`
      );
    } else if (sampled.length >= 2 && (worst.winRate as number) >= 48) {
      bullets.push(`Sin punto débil claro contra los ${sampled.length} enemigos con muestra.`);
    }
    if (bullets.length === 0 && avgWinRate !== null) {
      bullets.push(
        `Promedio ${avgWinRate}% contra los enemigos con muestra (${sampled.length} de ${input.rows.length}).`
      );
    }
  } else if (input.rows.length > 0) {
    bullets.push('Sin muestra suficiente de matchups contra estos enemigos todavía.');
  }

  if (personal) {
    bullets.push(
      `Con ${input.heroName} tú ganas el ${personal.winRate}% en ${personal.games} partidas (90 días).`
    );
  }
  if (covered.length > 0 && bullets.length < 3) {
    bullets.push(`Cubre lo que le falta a tu equipo: ${covered.slice(0, 2).join(', ')}.`);
  }
  if (bullets.length === 0) {
    bullets.push('Añade enemigos al draft para ver la lectura con datos reales.');
  }

  if (avgWinRate === null && !personal) {
    return { score: null, bullets: bullets.slice(0, 3), avgWinRate, sampledEnemies: sampled.length };
  }

  let score = 5;
  if (avgWinRate !== null) score += clamp((avgWinRate - 50) * 0.3, -2.5, 2.5);
  const hasWeakPoint = sampled.some((r) => (r.winRate as number) < 45 && r.games >= 30);
  if (hasWeakPoint) score -= 0.7;
  if (personal) {
    score += clamp((personal.winRate - 50) * 0.08, -1.5, 1.5);
    if (personal.winRate >= 50) score += (Math.min(personal.games, 30) / 30) * 0.5;
  }
  score += Math.min(covered.length, 3) * 0.3;

  return {
    score: round1(clamp(score, 1, 10)),
    bullets: bullets.slice(0, 3),
    avgWinRate,
    sampledEnemies: sampled.length,
  };
}

/* =========================================================================
   Comparador de dos héroes
   ========================================================================= */

export type CompareLane = 'safe' | 'mid' | 'offlane';
export type ComparePlan = 'balanced' | 'fast' | 'late';

export interface HeroCompareStat {
  id: number;
  name: string;
  roles: string[];
  /** Winrate global % desde heroStats; null si no hay dato. */
  winRate: number | null;
  /** Partidas totales (picks) desde heroStats; null si no hay dato. */
  picks: number | null;
}

export interface HeroCompareResult {
  /** id del héroe recomendado, o null si empate / sin datos. */
  winnerId: number | null;
  verdict: string;
  points: Array<{ label: string; detail: string; winnerId: number | null }>;
}

const LANE_ROLES: Record<CompareLane, string[]> = {
  safe: ['Carry', 'Escape'],
  mid: ['Nuker', 'Disabler', 'Escape'],
  offlane: ['Durable', 'Initiator', 'Disabler'],
};
const PLAN_ROLES: Record<ComparePlan, string[]> = {
  balanced: [],
  fast: ['Pusher', 'Nuker', 'Initiator'],
  late: ['Carry', 'Durable'],
};
export const LANE_LABELS: Record<CompareLane, string> = {
  safe: 'Safe lane',
  mid: 'Mid',
  offlane: 'Offlane',
};
export const PLAN_LABELS: Record<ComparePlan, string> = {
  balanced: 'Equilibrado',
  fast: 'Terminar rápido',
  late: 'Ir a late',
};

function roleFit(hero: HeroCompareStat, wanted: string[]): number {
  return wanted.filter((r) => hero.roles.includes(r)).length;
}

/**
 * Veredicto por puntos con datos reales: winrate global, popularidad,
 * matchup directo (si hay muestra) y encaje de roles con línea/plan.
 * Cada punto declara su ganador; sin dato, el punto se declara sin muestra.
 */
export function compareHeroes(
  a: HeroCompareStat,
  b: HeroCompareStat,
  lane: CompareLane,
  plan: ComparePlan,
  directMatchup?: { games: number; aWinRate: number } | null
): HeroCompareResult {
  const points: HeroCompareResult['points'] = [];
  let aPoints = 0;
  let bPoints = 0;
  const award = (winnerId: number | null) => {
    if (winnerId === a.id) aPoints += 1;
    else if (winnerId === b.id) bPoints += 1;
  };

  // 1. Winrate global
  if (a.winRate !== null && b.winRate !== null) {
    const winner = Math.abs(a.winRate - b.winRate) < 0.3 ? null : a.winRate > b.winRate ? a.id : b.id;
    award(winner);
    points.push({
      label: 'Winrate global',
      detail: `${a.name} ${a.winRate}% · ${b.name} ${b.winRate}%`,
      winnerId: winner,
    });
  } else {
    points.push({ label: 'Winrate global', detail: 'Sin datos suficientes de heroStats.', winnerId: null });
  }

  // 2. Matchup directo
  if (directMatchup && directMatchup.games >= 15) {
    const winner =
      Math.abs(directMatchup.aWinRate - 50) < 1.5 ? null : directMatchup.aWinRate > 50 ? a.id : b.id;
    award(winner);
    points.push({
      label: 'Enfrentamiento directo',
      detail: `${a.name} gana el ${directMatchup.aWinRate}% contra ${b.name} en ${directMatchup.games} partidas.`,
      winnerId: winner,
    });
  } else {
    points.push({
      label: 'Enfrentamiento directo',
      detail: 'Sin muestra suficiente entre estos dos héroes.',
      winnerId: null,
    });
  }

  // 3. Encaje con la línea
  const laneA = roleFit(a, LANE_ROLES[lane]);
  const laneB = roleFit(b, LANE_ROLES[lane]);
  const laneWinner = laneA === laneB ? null : laneA > laneB ? a.id : b.id;
  award(laneWinner);
  points.push({
    label: `Encaje en ${LANE_LABELS[lane]}`,
    detail:
      laneWinner === null
        ? 'Ambos encajan parecido por roles.'
        : `${laneWinner === a.id ? a.name : b.name} cubre más roles de esta línea.`,
    winnerId: laneWinner,
  });

  // 4. Plan de partida (o popularidad si el plan es equilibrado)
  if (plan !== 'balanced') {
    const planA = roleFit(a, PLAN_ROLES[plan]);
    const planB = roleFit(b, PLAN_ROLES[plan]);
    const planWinner = planA === planB ? null : planA > planB ? a.id : b.id;
    award(planWinner);
    points.push({
      label: `Plan: ${PLAN_LABELS[plan]}`,
      detail:
        planWinner === null
          ? 'Ninguno destaca por roles para este plan.'
          : `${planWinner === a.id ? a.name : b.name} encaja mejor con este plan.`,
      winnerId: planWinner,
    });
  } else if (a.picks !== null && b.picks !== null && a.picks > 0 && b.picks > 0) {
    const ratio = Math.max(a.picks, b.picks) / Math.min(a.picks, b.picks);
    const winner = ratio < 1.2 ? null : a.picks > b.picks ? a.id : b.id;
    award(winner);
    points.push({
      label: 'Popularidad en el meta',
      detail: `${a.name} ${a.picks.toLocaleString('es')} picks · ${b.name} ${b.picks.toLocaleString('es')} picks`,
      winnerId: winner,
    });
  } else {
    points.push({ label: 'Popularidad en el meta', detail: 'Sin datos suficientes de picks.', winnerId: null });
  }

  const total = points.length;
  if (aPoints === bPoints) {
    return {
      winnerId: null,
      verdict: `Empate ${aPoints}–${bPoints} de ${total} puntos: elige el que mejor dominas.`,
      points,
    };
  }
  const winner = aPoints > bPoints ? a : b;
  const winnerPoints = Math.max(aPoints, bPoints);
  return {
    winnerId: winner.id,
    verdict: `Pickea ${winner.name}: va por delante en ${winnerPoints} de ${total} puntos.`,
    points,
  };
}

/** Estado de visibilidad de la tarjeta "Lectura del pick" en el Draft.
 * La tarjeta se muestra siempre bajo el tablero; este estado decide si
 * lleva lectura completa o un vacío instructivo con el motivo. */
export type PickReadVisibility =
  | { kind: 'ready' }
  | { kind: 'empty'; title: string; detail: string };

export function pickReadVisibility(input: {
  enemyCount: number;
  allyCount: number;
  candidateCount: number;
}): PickReadVisibility {
  if (input.enemyCount === 0) {
    return {
      kind: 'empty',
      title: 'Añade enemigos y te leo el mejor pick',
      detail:
        'Elige los héroes rivales en el tablero y aquí verás la nota /10 del pick recomendado, con tu winrate personal y el cara a cara contra cada enemigo.',
    };
  }
  if (input.candidateCount === 0 && input.allyCount >= 5) {
    return {
      kind: 'empty',
      title: 'Tu equipo ya está completo',
      detail:
        'Los 5 slots aliados están ocupados, así que no hay pick que recomendar. Libera un slot y te leo la mejor opción contra estos enemigos.',
    };
  }
  if (input.candidateCount === 0) {
    return {
      kind: 'empty',
      title: 'Sin candidatos para leer todavía',
      detail:
        'Tu alineación ya neutraliza a los enemigos o aún no cargaron los datos de counters y tu pool personal. Añade otro enemigo o espera unos segundos y la lectura aparecerá aquí.',
    };
  }
  return { kind: 'ready' };
}
