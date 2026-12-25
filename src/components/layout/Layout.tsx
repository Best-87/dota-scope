import React, { useEffect } from 'react';
import { Outlet, useParams } from 'react-router-dom';
import Header from './Header';
import Sidebar from './Sidebar';
import MobileNav from './MobileNav';
import { usePlayerContext } from '../../context/PlayerContext';
import { NotificationToast } from '../notifications/NotificationToast';

export const Layout: React.FC = () => {
  const { accountId: routeAccountId } = useParams<{ accountId?: string }>();
  const { accountId, setAccountId } = usePlayerContext();

  useEffect(() => {
    if (routeAccountId) {
      const num = Number(routeAccountId);
      if (!isNaN(num) && num !== accountId) {
        setAccountId(num);
      }
    }
  }, [routeAccountId, accountId, setAccountId]);

  return (
    <div className="min-h-screen bg-[#090A0D] text-[#F4F0E8] flex flex-col selection:bg-[#D6AD55]/30 selection:text-[#F4F0E8] relative overflow-hidden">
      {/* Background ambient lighting - Dark Fantasy */}
      <div className="fixed top-0 left-1/4 w-[520px] h-[340px] bg-[#8F6B30]/10 rounded-full blur-[140px] pointer-events-none -z-10" />
      <div className="fixed top-1/3 right-10 w-[420px] h-[320px] bg-[#D6AD55]/5 rounded-full blur-[150px] pointer-events-none -z-10" />
      <div className="fixed bottom-10 left-1/3 w-[560px] h-[280px] bg-[#1D1B19]/40 rounded-full blur-[150px] pointer-events-none -z-10" />

      <NotificationToast />
      <Header />
      <div className="flex-1 flex w-full max-w-[1680px] mx-auto">
        <Sidebar />
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 overflow-x-hidden pb-24 sm:pb-10">
          <Outlet />
        </main>
      </div>
      <MobileNav />
    </div>
  );
};

export default Layout;
