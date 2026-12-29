/** Ventana en la que un click sintético posterior a elegir una opción de un
 *  desplegable debe absorberse en vez de caer sobre el elemento de debajo. */
export const GHOST_CLICK_SHIELD_MS = 400;

export function shouldAbsorbGhostClick(selectedAt: number | null, now: number): boolean {
  if (selectedAt === null) return false;
  const elapsed = now - selectedAt;
  return elapsed >= 0 && elapsed < GHOST_CLICK_SHIELD_MS;
}
