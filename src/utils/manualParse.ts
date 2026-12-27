// Parseos pedidos a mano: se recuerdan hasta completar, aunque el usuario
// cambie de pantalla o cierre y reabra la app. Al completar, notificación
// inmediata sin restricción de antigüedad ni línea base.
const KEY = 'dotascope_manual_parses';
export interface ManualParse { matchId: number; accountId: number | null; requestedAt: number }
export function loadManualParses(): ManualParse[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function rememberManualParse(matchId: number, accountId: number | null): void {
  try {
    const list = loadManualParses().filter((m) => m.matchId !== matchId);
    list.push({ matchId, accountId, requestedAt: Date.now() });
    localStorage.setItem(KEY, JSON.stringify(list.slice(-20)));
  } catch {}
}
export function forgetManualParse(matchId: number): void {
  try { localStorage.setItem(KEY, JSON.stringify(loadManualParses().filter((m) => m.matchId !== matchId))); } catch {}
}
