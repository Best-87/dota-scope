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

/** Desktop mouse-drag adaptation: a longer, clearly horizontal drag. */
export const DRAG_MIN_DISTANCE_PX = 90;

export function resolveDragDirection(dx: number, dy: number): 'next' | 'prev' | null {
  if (Math.abs(dx) < DRAG_MIN_DISTANCE_PX) return null;
  if (Math.abs(dx) <= SWIPE_DOMINANCE_RATIO * Math.abs(dy)) return null;
  return dx < 0 ? 'next' : 'prev';
}

/**
 * Desktop arrow-key adaptation: ArrowRight = next section, ArrowLeft =
 * previous. Ignored while typing in a field or with modifier keys held
 * (browser/OS shortcuts keep working).
 */
export function resolveKeyboardDirection(
  key: string,
  opts: { typing?: boolean; modifier?: boolean } = {}
): 'next' | 'prev' | null {
  if (opts.typing || opts.modifier) return null;
  if (key === 'ArrowRight') return 'next';
  if (key === 'ArrowLeft') return 'prev';
  return null;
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

/**
 * After a swipe navigates, ignore further swipe navigation (and the
 * synthetic click the browser fires after touchend) for this long. On real
 * devices one gesture could otherwise be processed more than once — e.g.
 * duplicate touchend delivery, or the post-touch click landing on a link in
 * the newly rendered section — skipping sections (Perfil -> Mis Héroes).
 */
export const SWIPE_NAV_LOCK_MS = 700;

/**
 * Single-navigation gate for swipe gestures: the first acquire() wins,
 * further acquires within the lock window are rejected. A deliberate second
 * swipe after the lock expires works normally.
 */
export class SwipeNavGate {
  private lastNavAt = -Infinity;

  constructor(private readonly lockMs: number = SWIPE_NAV_LOCK_MS) {}

  /** True (and starts the lock) when this gesture may navigate. */
  tryAcquire(now: number): boolean {
    if (now - this.lastNavAt < this.lockMs) return false;
    this.lastNavAt = now;
    return true;
  }

  /** True while the post-navigation lock is active (e.g. suppress clicks). */
  isLocked(now: number): boolean {
    return now - this.lastNavAt < this.lockMs;
  }
}
