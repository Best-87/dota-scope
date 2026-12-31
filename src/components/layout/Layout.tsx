import React, { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import Header from './Header';
import Sidebar from './Sidebar';
import MobileNav from './MobileNav';
import { usePlayerContext } from '../../context/PlayerContext';
import { prefetchRoute } from '../../utils/routePrefetch';
import { NotificationToast } from '../notifications/NotificationToast';
import {
  resolveDragDirection,
  resolveKeyboardDirection,
  resolveSwipeDirection,
  sectionForRoute,
  sectionPath,
  SwipeNavGate,
  swipeTargetSection,
} from '../../utils/swipeNav';

/** True when the touch started somewhere a horizontal swipe must not hijack. */
function isSwipeBlockedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  if (
    target.closest(
      'input, select, textarea, button, a, [data-no-swipe], [role="dialog"], [aria-modal="true"], [role="slider"], [contenteditable="true"], .recharts-wrapper, canvas'
    )
  ) {
    return true;
  }
  // Horizontally scrollable ancestor (tables, carousels, chart strips)
  let el: Element | null = target;
  while (el && el !== document.body) {
    if (el instanceof HTMLElement && el.scrollWidth > el.clientWidth + 4) {
      const overflowX = getComputedStyle(el).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') return true;
    }
    el = el.parentElement;
  }
  // A modal/sheet/search panel is open somewhere on screen
  if (document.querySelector('[role="dialog"], [aria-modal="true"], [data-swipe-block-open]')) {
    return true;
  }
  return false;
}

export const Layout: React.FC = () => {
  const { accountId: routeAccountId } = useParams<{ accountId?: string }>();
  const { accountId, setAccountId } = usePlayerContext();
  const location = useLocation();
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);
  const touchStartRef = useRef<{ x: number; y: number; blocked: boolean } | null>(null);


  useEffect(() => {
    const key = 'dotascope-scroll:' + location.pathname + location.search;
    const saved = sessionStorage.getItem(key);
    // Cambio de apartado instantáneo y limpio: sin posición guardada se
    // entra arriba del todo en el mismo frame, sin arrastrar el scroll
    // del apartado anterior (eso mezclaba pantallas al navegar).
    window.scrollTo(0, saved ? Number(saved) || 0 : 0);
    // Guardar scroll como mucho cada 250 ms: escribir en sessionStorage
    // en cada frame de scroll compite con el pintado en WebView.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = undefined; sessionStorage.setItem(key, String(window.scrollY)); }, 250);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); if (timer) clearTimeout(timer); };
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (routeAccountId) {
      const num = Number(routeAccountId);
      if (!isNaN(num) && num !== accountId) {
        setAccountId(num);
      }
    }
  }, [routeAccountId, accountId, setAccountId]);

  // Latest routing values for the swipe handler, which is registered once.
  // Re-registering listeners on every route change (the previous approach)
  // let one real-device gesture be processed again after navigating, and
  // the synthetic click fired after touchend could land on a link in the
  // newly rendered section — together skipping sections (Perfil -> Héroes).
  const swipeStateRef = useRef({ location, routeAccountId, accountId, navigate });
  swipeStateRef.current = { location, routeAccountId, accountId, navigate };
  const swipeGateRef = useRef<SwipeNavGate | null>(null);
  if (!swipeGateRef.current) swipeGateRef.current = new SwipeNavGate();

  // Section navigation gestures: mobile touch swipe, desktop mouse drag
  // and desktop arrow keys — all in the order Perfil <-> Historial <->
  // Battle Report <-> Mis Héroes <-> Análisis Pro (see utils/swipeNav).
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const gate = swipeGateRef.current!;
    const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

    const navigateSection = (direction: 'next' | 'prev') => {
      const { location: loc, routeAccountId: rid, accountId: aid, navigate: nav } =
        swipeStateRef.current;
      const tab = new URLSearchParams(loc.search).get('tab');
      const current = sectionForRoute(loc.pathname, tab);
      const target = swipeTargetSection(current, direction);
      const id = rid ? Number(rid) : aid;
      if (!target || !id || isNaN(id)) return;
      // Exactly one navigation per gesture: duplicate event delivery or a
      // second handler pass within the lock window is dropped.
      if (!gate.tryAcquire(Date.now())) return;
      nav(sectionPath(target, id));
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        touchStartRef.current = null;
        return;
      }
      const t = e.touches[0];
      touchStartRef.current = {
        x: t.clientX,
        y: t.clientY,
        blocked: isSwipeBlockedTarget(e.target),
      };
    };

    const onTouchEnd = (e: TouchEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null; // gesture consumed, whatever happens
      if (!start || start.blocked || isDesktop()) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const direction = resolveSwipeDirection(t.clientX - start.x, t.clientY - start.y);
      if (direction) navigateSection(direction);
    };

    const onTouchCancel = () => {
      touchStartRef.current = null;
    };

    // Desktop: horizontal mouse drag on non-interactive content.
    let dragStart: { x: number; y: number; blocked: boolean } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !isDesktop()) return;
      dragStart = { x: e.clientX, y: e.clientY, blocked: isSwipeBlockedTarget(e.target) };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragStart || dragStart.blocked) return;
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      // Clear horizontal drag: stop text selection from fighting the gesture.
      if (Math.abs(dx) > 12 && Math.abs(dx) > 1.8 * Math.abs(dy)) {
        main.style.userSelect = 'none';
        window.getSelection()?.removeAllRanges();
      }
    };
    const endDrag = (e: PointerEvent) => {
      const start = dragStart;
      dragStart = null;
      main.style.userSelect = '';
      if (!start || start.blocked || !isDesktop()) return;
      const direction = resolveDragDirection(e.clientX - start.x, e.clientY - start.y);
      if (direction) navigateSection(direction);
    };
    const onPointerCancel = () => {
      dragStart = null;
      main.style.userSelect = '';
    };

    // Desktop: arrow keys, unless typing or a panel/modal is open.
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isDesktop()) return;
      const target = e.target as Element | null;
      const typing = !!target?.closest?.('input, textarea, select, [contenteditable="true"]');
      if (document.querySelector('[role="dialog"], [aria-modal="true"], [data-swipe-block-open]')) return;
      const direction = resolveKeyboardDirection(e.key, {
        typing,
        modifier: e.ctrlKey || e.metaKey || e.altKey,
      });
      if (direction) navigateSection(direction);
    };

    // Suppress the synthetic click fired after touchend / drag release:
    // after navigating it can land on a link/button of the new section and
    // jump again. Only clicks inside the lock window are swallowed.
    const onClickCapture = (e: MouseEvent) => {
      if (gate.isLocked(Date.now())) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onPrefetch = (e: Event) => { const a = (e.target as Element)?.closest?.('a[href]'); if (a) prefetchRoute(a.getAttribute('href') || ''); };
    document.addEventListener('mouseover', onPrefetch, { passive: true });
    document.addEventListener('touchstart', onPrefetch, { passive: true });
    main.addEventListener('touchstart', onTouchStart, { passive: true });
    main.addEventListener('touchend', onTouchEnd, { passive: true });
    main.addEventListener('touchcancel', onTouchCancel, { passive: true });
    main.addEventListener('pointerdown', onPointerDown);
    main.addEventListener('pointermove', onPointerMove);
    main.addEventListener('pointerup', endDrag);
    main.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('keydown', onKeyDown);
    // Document-level: the click-through target may sit outside <main>
    // (bottom nav, header) in the newly rendered section.
    document.addEventListener('click', onClickCapture, { capture: true });
    return () => {
      document.removeEventListener('mouseover', onPrefetch);
      document.removeEventListener('touchstart', onPrefetch);
      main.removeEventListener('touchstart', onTouchStart);
      main.removeEventListener('touchend', onTouchEnd);
      main.removeEventListener('touchcancel', onTouchCancel);
      main.removeEventListener('pointerdown', onPointerDown);
      main.removeEventListener('pointermove', onPointerMove);
      main.removeEventListener('pointerup', endDrag);
      main.removeEventListener('pointercancel', onPointerCancel);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('click', onClickCapture, { capture: true });
    };
  }, []);

  return (
    <div className="min-h-screen text-white flex selection:bg-[#D6AD55]/30 selection:text-white relative">
      {/* Resplandor ambiental: un degradado radial sin filtro blur;
          los tres blur-[140px] fijos anteriores repintaban en cada scroll. */}
      <div aria-hidden="true" className="fixed inset-x-0 top-0 h-[420px] pointer-events-none -z-10" style={{ background: 'radial-gradient(560px 380px at 85% -5%, rgba(214,173,85,0.12), transparent 65%)' }} />

      <NotificationToast />
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 w-full">
        <Header />
        <main
          ref={mainRef}
          className="flex-1 w-full max-w-[1500px] mx-auto p-2 sm:p-5 lg:p-6 overflow-x-hidden pb-[92px] sm:pb-10"
        >
          <div key={location.pathname} className="df-page-enter">
            <Outlet />
          </div>
        </main>
      </div>
      <MobileNav />
    </div>
  );
};

export default Layout;
