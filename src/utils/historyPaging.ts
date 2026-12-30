// Historial: 20 partidas por página, tanto al abrir como al cargar más.
// Renderizar menos filas = entrada más rápida al apartado y scroll ligero;
// el resto sigue a un toque en «Cargar más».
export const HISTORY_PAGE_SIZE = 20;

export function nextVisibleCount(current: number, total: number): number {
  return Math.min(total, Math.max(current, 0) + HISTORY_PAGE_SIZE);
}
