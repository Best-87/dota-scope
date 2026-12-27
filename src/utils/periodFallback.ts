// Periodo con respaldo progresivo: si un jugador no tiene partidas (o no
// hay información útil) en 30 días, se busca más atrás — 90, 180 y todo el
// historial — en vez de mostrar secciones vacías. El periodo realmente
// usado siempre se etiqueta en la interfaz; nunca se inventan datos.

/** Ventanas en días; `null` = todo el historial. */
export type PeriodDays = 30 | 90 | 180 | null;

export const PERIOD_WINDOWS: PeriodDays[] = [30, 90, 180, null];

const DAY = 86400;

export function periodLabel(days: PeriodDays): string {
  return days === null ? 'Todo el historial' : `${days} días`;
}

export function periodShortLabel(days: PeriodDays): string {
  return days === null ? 'Todo' : `${days}d`;
}

/** ¿La partida entra en la ventana? `null` acepta todo. */
export function inPeriod(startTimeSec: number, days: PeriodDays, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (days === null) return true;
  return nowSec - startTimeSec <= days * DAY;
}

/**
 * Primera ventana (30 → 90 → 180 → todo) con al menos `minMatches`
 * partidas. Si ni todo el historial alcanza, devuelve `null` (todo).
 */
export function pickPeriodWithMatches(
  matches: { start_time: number }[],
  nowSec = Math.floor(Date.now() / 1000),
  minMatches = 1,
): PeriodDays {
  for (const days of PERIOD_WINDOWS) {
    const count = matches.filter((m) => inPeriod(m.start_time, days, nowSec)).length;
    if (count >= minMatches) return days;
  }
  return null;
}

/** ¿Hay héroes con suficientes partidas para mostrar Picks/Pool? */
export function hasUsableHeroStats(
  heroes: { games: number }[],
  minGames = 3,
): boolean {
  return (heroes || []).some((h) => h.games >= minGames);
}

/**
 * Pide héroes por ventana progresiva hasta encontrar información útil
 * (algún héroe con >= minGames partidas). Devuelve los datos y el periodo
 * realmente usado para poder etiquetarlo.
 */
export async function fetchHeroesWithFallback<T extends { games: number }>(
  fetchWindow: (days: PeriodDays) => Promise<T[]>,
  minGames = 3,
): Promise<{ heroes: T[]; periodDays: PeriodDays }> {
  let last: { heroes: T[]; periodDays: PeriodDays } = { heroes: [], periodDays: null };
  for (const days of PERIOD_WINDOWS) {
    const heroes = await fetchWindow(days);
    last = { heroes: Array.isArray(heroes) ? heroes : [], periodDays: days };
    if (hasUsableHeroStats(last.heroes, minGames)) return last;
  }
  return last;
}
