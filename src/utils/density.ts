export type Density = 'compact' | 'normal';
export const DENSITY_KEY = 'dotascope_density';
export function parseDensity(v: string | null): Density { return v === 'normal' ? 'normal' : 'compact'; }
export function getDensity(): Density { try { return parseDensity(localStorage.getItem(DENSITY_KEY)); } catch { return 'compact'; } }
export function applyDensity(d: Density): Density {
  document.documentElement.classList.toggle('density-compact', d === 'compact');
  document.documentElement.dataset.density = d;
  try { localStorage.setItem(DENSITY_KEY, d); } catch {}
  return d;
}
export function initDensity(): Density { return applyDensity(getDensity()); }
