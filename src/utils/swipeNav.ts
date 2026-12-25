/**
 * Swipe navigation between the main sections on mobile.
 * Order: Perfil -> Historial -> Battle Report -> Mis Héroes -> Análisis Pro.
 * Swipe left = next section, swipe right = previous; clamped at both ends.
 */

export type SwipeSectionId = 'perfil' | 'historial' | 'battlereport' | 'heroes' | 'analisis';

export const SWIPE_SECTION_ORDER: SwipeSectionId[] = [
  'perfil',
  'historial',
  'battlereport',
  'heroes',
  'analisis',
];

export const SWIPE_MIN_DISTANCE_PX = 70;
export const SWIPE_DOMINANCE_RATIO = 1.8;

/** Which swipe section a route belongs to, or null when swipe nav doesn't apply. */
export function sectionForRoute(pathname: string, tab: string | null): SwipeSectionId | null {
  if (/^\/profile\/\d+$/.test(pathname)) {
    if (tab === 'history') return 'historial';
    if (tab === 'battlereport') return 'battlereport';
    if (tab === 'analysis') return 'analisis';
    return 'perfil';
  }
  if (/^\/heroes\/\d+$/.test(pathname)) return 'heroes';
  if (/^\/analysis\/\d+$/.test(pathname)) return 'analisis';
  return null;
}

export function sectionPath(section: SwipeSectionId, accountId: number): string {
  switch (section) {
    case 'perfil':
      return `/profile/${accountId}`;
    case 'historial':
      return `/profile/${accountId}?tab=history`;
    case 'battlereport':
      return `/profile/${accountId}?tab=battlereport`;
    case 'heroes':
      return `/heroes/${accountId}`;
    case 'analisis':
      return `/profile/${accountId}?tab=analysis`;
  }
}

/**
 * Resolve a touch delta into a swipe direction.
 * Returns 'next' for swipe-left, 'prev' for swipe-right, null when the
 * gesture is too short or not dominantly horizontal (e.g. vertical scroll).
 */
export function resolveSwipeDirection(dx: number, dy: number): 'next' | 'prev' | null {
  if (Math.abs(dx) < SWIPE_MIN_DISTANCE_PX) return null;
  if (Math.abs(dx) <= SWIPE_DOMINANCE_RATIO * Math.abs(dy)) return null;
  return dx < 0 ? 'next' : 'prev';
}

/** Target section for a swipe from `current`, or null when clamped / unknown. */
export function swipeTargetSection(
  current: SwipeSectionId | null,
  direction: 'next' | 'prev' | null
): SwipeSectionId | null {
  if (!current || !direction) return null;
  const idx = SWIPE_SECTION_ORDER.indexOf(current);
  const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
  if (nextIdx < 0 || nextIdx >= SWIPE_SECTION_ORDER.length) return null;
  return SWIPE_SECTION_ORDER[nextIdx];
}
