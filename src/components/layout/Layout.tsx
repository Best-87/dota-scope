import React, { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import Header from './Header';
import Sidebar from './Sidebar';
import MobileNav from './MobileNav';
import { usePlayerContext } from '../../context/PlayerContext';
import { NotificationToast } from '../notifications/NotificationToast';
import {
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
      'input, select, textarea, button, a, [data-no-swipe], [role="dialog"], [aria-modal="true"]'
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

  // Mobile swipe between sections: Perfil <-> Historial <-> Battle Report
  // <-> Mis Héroes <-> Análisis Pro (see utils/swipeNav).
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const gate = swipeGateRef.current!;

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
      if (!start || start.blocked) return;
      if (!window.matchMedia('(max-width: 1023px)').matches) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const direction = resolveSwipeDirection(t.clientX - start.x, t.clientY - start.y);
      if (!direction) return;
      const { location: loc, routeAccountId: rid, accountId: aid, navigate: nav } =
        swipeStateRef.current;
      const tab = new URLSearchParams(loc.search).get('tab');
      const current = sectionForRoute(loc.pathname, tab);
      const target = swipeTargetSection(current, direction);
      const id = rid ? Number(rid) : aid;
      if (!target || !id || isNaN(id)) return;
      // Exactly one navigation per gesture: duplicate touchend delivery or
      // a second handler pass within the lock window is dropped.
      if (!gate.tryAcquire(Date.now())) return;
      nav(sectionPath(target, id));
    };

    const onTouchCancel = () => {
      touchStartRef.current = null;
    };

    // Suppress the synthetic click the browser fires after touchend: after
    // navigating it can land on a link/button of the new section and jump
    // again. Only clicks inside the lock window are swallowed.
    const onClickCapture = (e: MouseEvent) => {
      if (gate.isLocked(Date.now())) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    main.addEventListener('touchstart', onTouchStart, { passive: true });
    main.addEventListener('touchend', onTouchEnd, { passive: true });
    main.addEventListener('touchcancel', onTouchCancel, { passive: true });
    // Document-level: the click-through target may sit outside <main>
    // (bottom nav, header) in the newly rendered section.
    document.addEventListener('click', onClickCapture, { capture: true });
    return () => {
      main.removeEventListener('touchstart', onTouchStart);
      main.removeEventListener('touchend', onTouchEnd);
      main.removeEventListener('touchcancel', onTouchCancel);
      document.removeEventListener('click', onClickCapture, { capture: true });
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#0A0908] text-[#F4F0E8] flex selection:bg-[#D6AD55]/30 selection:text-[#F4F0E8] relative">
      {/* Background ambient lighting - Dark Fantasy */}
      <div className="fixed top-0 left-1/4 w-[520px] max-w-[90vw] h-[340px] bg-[#8F6B30]/10 rounded-full blur-[140px] pointer-events-none -z-10" />
      <div className="fixed top-1/3 right-10 w-[420px] max-w-[90vw] h-[320px] bg-[#D6AD55]/5 rounded-full blur-[150px] pointer-events-none -z-10" />
      <div className="fixed bottom-10 left-1/3 w-[560px] max-w-[90vw] h-[280px] bg-[#1D1B19]/40 rounded-full blur-[150px] pointer-events-none -z-10" />

      <NotificationToast />
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 w-full">
        <Header />
        <main
          ref={mainRef}
          className="flex-1 w-full max-w-[1500px] mx-auto p-3 sm:p-5 lg:p-8 overflow-x-hidden pb-[76px] sm:pb-10"
        >
          <div key={`${location.pathname}${location.search}`} className="df-page-enter">
            <Outlet />
          </div>
        </main>
      </div>
      <MobileNav />
    </div>
  );
};

export default Layout;
