/**
 * Aviso de cierre de año 2026: se muestra una sola vez por dispositivo
 * al abrir la app, dentro de la ventana de fin de año. Lógica pura y
 * testeable; el modal solo pinta y guarda la marca al cerrar.
 */
export const NEW_YEAR_SEEN_KEY = 'dotascope_cierre_2026_visto_v1';

/** Ventana local: 31 dic 2026 00:00 → 7 ene 2027 23:59:59. */
export function isNewYearWindow(now: Date): boolean {
  const start = new Date(2026, 11, 31, 0, 0, 0, 0).getTime();
  const end = new Date(2027, 0, 7, 23, 59, 59, 999).getTime();
  const t = now.getTime();
  return t >= start && t <= end;
}

export function shouldShowNewYearCard(now: Date, seenValue: string | null): boolean {
  if (seenValue) return false;
  return isNewYearWindow(now);
}
