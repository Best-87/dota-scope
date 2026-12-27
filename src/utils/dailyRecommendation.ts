// Recomendación diaria de DotaScope: una sola notificación al día, a la hora
// elegida (America/Sao_Paulo), y solo si hay una señal realmente útil.
// Sin señal -> silencio. Nunca avisar por rutina.

export interface DailyMatchSignal {
  hero_id: number;
  start_time: number; // segundos epoch
  won: boolean;
  game_mode?: number;
  lobby_type?: number;
}

export interface DailyRecommendation {
  kind: 'hot_hero' | 'avoid_hero' | 'losing_streak' | 'hot_streak';
  heroId: number | null;
  title: string;
  body: string;
}

const DAY = 86400;

/** Fecha (YYYY-MM-DD) en America/Sao_Paulo para un instante dado. */
export function saoPauloDateKey(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

/** Minutos desde medianoche en America/Sao_Paulo. */
export function saoPauloMinutes(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === 'hour')?.value || 0) % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  return h * 60 + m;
}

export function parseDailyTime(time: string | undefined): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((time || '').trim());
  if (!m) return 18 * 60;
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return h * 60 + min;
}

/** ¿Toca revisar/enviar hoy? Pasó la hora elegida y aún no se envió hoy. */
export function isDailyRecommendationDue(
  now: Date,
  time: string | undefined,
  lastSentDateKey: string | null | undefined,
): boolean {
  if (lastSentDateKey === saoPauloDateKey(now)) return false;
  return saoPauloMinutes(now) >= parseDailyTime(time);
}

export function dailyRecommendationTag(now = new Date()): string {
  return `daily_recommendation_${saoPauloDateKey(now)}`;
}

/**
 * Señal útil a partir de partidas recientes (más nueva primero).
 * Prioridad: héroe en racha perdedora (evitar) > héroe caliente (jugar) >
 * racha general. Sin señal fuerte devuelve null.
 */
export function buildDailyRecommendation(
  matches: DailyMatchSignal[],
  heroName: (heroId: number) => string,
  nowSec = Math.floor(Date.now() / 1000),
): DailyRecommendation | null {
  const clean = (matches || [])
    .filter((m) => m && m.hero_id > 0 && m.game_mode !== 19 && m.lobby_type !== 12)
    .sort((a, b) => b.start_time - a.start_time);
  if (clean.length < 3) return null;

  const last30 = clean.filter((m) => nowSec - m.start_time <= 30 * DAY);
  const byHero = new Map<number, { games: number; wins: number; recent: boolean[] }>();
  for (const m of last30) {
    const e = byHero.get(m.hero_id) ?? { games: 0, wins: 0, recent: [] };
    e.games++;
    if (m.won) e.wins++;
    e.recent.push(m.won);
    byHero.set(m.hero_id, e);
  }

  // 1) Evitar: 3+ derrotas seguidas con el mismo héroe en los últimos 7 días.
  for (const [heroId, e] of byHero) {
    const lastPlayed = clean.find((m) => m.hero_id === heroId);
    if (!lastPlayed || nowSec - lastPlayed.start_time > 7 * DAY) continue;
    let streak = 0;
    for (const won of e.recent) { if (!won) streak++; else break; }
    if (streak >= 3) {
      const name = heroName(heroId);
      return {
        kind: 'avoid_hero', heroId,
        title: '🎯 Recomendación de DotaScope',
        body: `Evita ${name} hoy: ${streak} derrotas seguidas con ese héroe. Toca para ver tus Picks de Hoy.`,
      };
    }
  }

  // 2) Héroe caliente: >=5 partidas y >=65% de victorias. Sin señal en
  // 30 días se busca más atrás (90/180/todo) y el aviso etiqueta el periodo.
  for (const windowDays of [30, 90, 180, null] as const) {
    const inWindow = windowDays === null
      ? clean
      : clean.filter((m) => nowSec - m.start_time <= windowDays * DAY);
    const stats = new Map<number, { games: number; wins: number }>();
    for (const m of inWindow) {
      const e = stats.get(m.hero_id) ?? { games: 0, wins: 0 };
      e.games++;
      if (m.won) e.wins++;
      stats.set(m.hero_id, e);
    }
    let best: { heroId: number; games: number; wr: number } | null = null;
    for (const [heroId, e] of stats) {
      if (e.games < 5) continue;
      const wr = Math.round((e.wins / e.games) * 100);
      if (wr >= 65 && (!best || wr > best.wr || (wr === best.wr && e.games > best.games))) {
        best = { heroId, games: e.games, wr };
      }
    }
    if (best) {
      const name = heroName(best.heroId);
      const period = windowDays === null ? 'todo tu historial' : `${windowDays} días`;
      return {
        kind: 'hot_hero', heroId: best.heroId,
        title: '🎯 Recomendación de DotaScope',
        body: `Hoy juega ${name}: vas ${best.wr}% en ${best.games} partidas (${period}). Toca para ver tus Picks de Hoy.`,
      };
    }
  }

  // 3) Racha general: 3+ derrotas seguidas o 4+ victorias seguidas recientes.
  let streak = 0;
  const firstWon = clean[0].won;
  for (const m of clean) { if (m.won === firstWon) streak++; else break; }
  if (!firstWon && streak >= 3 && nowSec - clean[0].start_time <= 3 * DAY) {
    return {
      kind: 'losing_streak', heroId: null,
      title: '🎯 Recomendación de DotaScope',
      body: `Llevas ${streak} derrotas seguidas. Hoy mejor un héroe cómodo de tu pool. Toca para ver tus Picks de Hoy.`,
    };
  }
  if (firstWon && streak >= 4 && nowSec - clean[0].start_time <= 3 * DAY) {
    return {
      kind: 'hot_streak', heroId: null,
      title: '🎯 Recomendación de DotaScope',
      body: `¡${streak} victorias seguidas! Sigue con tus Picks de Hoy. Toca para verlos.`,
    };
  }
  return null;
}
