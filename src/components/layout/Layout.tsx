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

  // Mobile swipe between sections: Perfil <-> Historial <-> Battle Report
  // <-> Mis Héroes <-> Análisis Pro (see utils/swipeNav).
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;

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
      touchStartRef.current = null;
      if (!start || start.blocked) return;
      if (!window.matchMedia('(max-width: 1023px)').matches) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const direction = resolveSwipeDirection(t.clientX - start.x, t.clientY - start.y);
      const tab = new URLSearchParams(location.search).get('tab');
      const current = sectionForRoute(location.pathname, tab);
      const target = swipeTargetSection(current, direction);
      const id = routeAccountId ? Number(routeAccountId) : accountId;
      if (target && id && !isNaN(id)) {
        navigate(sectionPath(target, id));
      }
    };

    main.addEventListener('touchstart', onTouchStart, { passive: true });
    main.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      main.removeEventListener('touchstart', onTouchStart);
      main.removeEventListener('touchend', onTouchEnd);
    };
  }, [location.pathname, location.search, routeAccountId, accountId, navigate]);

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
