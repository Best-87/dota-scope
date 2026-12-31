/**
 * Aviso de cierre de año 2026: se muestra en cada apertura fría de la app
 * dentro de la ventana de fin de año, hasta que una actualización lo
 * retire. Sin marca de una-sola-vez: cerrar solo cierra esa vez.
 * Lógica pura y testeable.
 */
/** Clave legacy de una-sola-vez (v1.8.77): ya no oculta nada, se limpia. */
export const NEW_YEAR_SEEN_KEY = 'dotascope_cierre_2026_visto_v1';

/** Ventana local: 31 dic 2026 00:00 → 7 ene 2027 23:59:59. */
export function isNewYearWindow(now: Date): boolean {
  const start = new Date(2026, 11, 31, 0, 0, 0, 0).getTime();
  const end = new Date(2027, 0, 7, 23, 59, 59, 999).getTime();
  const t = now.getTime();
  return t >= start && t <= end;
}

/** Cada apertura fría dentro de la ventana muestra la tarjeta. */
export function shouldShowNewYearCard(now: Date): boolean {
  return isNewYearWindow(now);
}

/**
 * Solo un tap de notificación de partida FRESCO (<10 min, la misma
 * caducidad que consume la ruta pendiente) aplaza la tarjeta a la
 * próxima apertura; una ruta vieja guardada no la bloquea nunca.
 */
export function hasFreshPendingRoute(raw: string | null, now: Date): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { at?: unknown };
    const at = Number(parsed?.at);
    return Number.isFinite(at) && now.getTime() - at < 10 * 60 * 1000;
  } catch {
    return false;
  }
}
