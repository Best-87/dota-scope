import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useParams, useLocation } from 'react-router-dom';
import RecentChanges from '../common/RecentChanges';
import StratzTokenSettings from '../common/StratzTokenSettings';
import InstallAppButton from '../common/InstallAppButton';
import {
  LayoutDashboard,
  Sword,
  Package,
  User,
  MoreHorizontal,
  X,
  Shield,
  Users,
  BarChart3,
  GraduationCap,
  BookOpen,
  ChevronRight,
  Flame,
  History,
  Compass,
  Search,
  Award,
} from 'lucide-react';
import { usePlayerContext } from '../../context/PlayerContext';
import { useOverlayBack } from '../../hooks/useOverlayBack';
import { onOtaStatus, type OtaStatus } from '../../native/ota';
import { ChevronLeft } from 'lucide-react';

export const MobileNav: React.FC = () => {
  const { accountId: paramAccountId } = useParams<{ accountId?: string }>();
  const { accountId: contextAccountId } = usePlayerContext();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [ota, setOta] = useState<OtaStatus | null>(null);
  useEffect(() => onOtaStatus(setOta), []);
  const otaPending = ota?.state === 'available' || ota?.state === 'downloading';
  // Atrás de Android cierra Más y vuelve al apartado anterior.
  useOverlayBack(isOpen, () => setIsOpen(false));
  const sheetRef = useRef<HTMLDivElement>(null);

  const activeId = paramAccountId || contextAccountId;

  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  // Tap en aviso de actualización (?mas=cambios o evento en caliente):
  // abrir Más y bajar directo a «Cambios recientes».
  useEffect(() => {
    const openChanges = () => {
      // PC: sin overlay a pantalla completa; bajar a la sección del Hub.
      if (window.innerWidth >= 640) {
        setTimeout(() => document.getElementById('cambios-recientes')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
        return;
      }
      setIsOpen(true);
      setTimeout(() => document.getElementById('cambios-recientes')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
    };
    if (new URLSearchParams(location.search).get('mas') === 'cambios') openChanges();
    window.addEventListener('dotascope-open-mas-changes', openChanges);
    return () => window.removeEventListener('dotascope-open-mas-changes', openChanges);
  }, [location.search]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  const tab = new URLSearchParams(location.search).get('tab');
  const onProfile = activeId ? location.pathname === `/profile/${activeId}` : false;

  const primaryItems = [
    {
      to: activeId ? `/profile/${activeId}` : '/search',
      label: 'Perfil',
      icon: User,
      disabled: !activeId,
      highlight: true,
      active: onProfile && (!tab || tab === 'profile'),
    },
    {
      to: activeId ? `/profile/${activeId}?tab=history` : '/search',
      label: 'Historial',
      icon: History,
      disabled: !activeId,
      highlight: false,
      active: onProfile && tab === 'history',
    },
    {
      to: activeId ? `/profile/${activeId}?tab=battlereport` : '/search',
      label: 'Battle',
      icon: Award,
      disabled: !activeId,
      highlight: false,
      active: onProfile && tab === 'battlereport',
    },
    {
      to: activeId ? `/heroes/${activeId}` : '/search',
      label: 'Mis Héroes',
      icon: Shield,
      disabled: !activeId,
      highlight: false,
      active: activeId ? location.pathname === `/heroes/${activeId}` : false,
    },
    {
      to: activeId ? `/profile/${activeId}?tab=analysis` : '/search',
      label: 'Análisis',
      icon: BarChart3,
      disabled: !activeId,
      highlight: false,
      active: onProfile && (tab === 'analysis'),
    },
  ];

  const menuSections = [
    {
      title: 'Principal',
      items: [
        {
          to: '/hub',
          label: 'Dota 2 Hub',
          description: 'Herramientas y recursos para mejorar tu juego',
          icon: Compass,
          disabled: false,
        },
        {
          to: '/search',
          label: 'Cambiar Jugador',
          description: 'Buscar otro Steam ID o jugador',
          icon: Search,
          disabled: false,
        },
      ],
    },
    {
      title: 'Dota 2 Hub',
      items: [
        {
          to: '/hero-encyclopedia',
          label: 'Enciclopedia de Héroes',
          description: 'Habilidades, counters y builds de los 124 héroes',
          icon: Sword,
          disabled: false,
        },
        {
          to: '/items',
          label: 'Base de Ítems',
          description: 'Recetas, costos y árboles de componentes',
          icon: Package,
          disabled: false,
        },
        {
          to: '/meta',
          label: 'Meta & Tier List',
          description: 'Picks y winrates más ganadores por medalla',
          icon: BarChart3,
          disabled: false,
        },
      ],
    },
    {
      title: 'Aprender y Tácticas',
      items: [
        {
          to: '/guides',
          label: 'Guías Tácticas',
          description: 'Control de mapa, visión y timing de objetivos',
          icon: GraduationCap,
          disabled: false,
        },
        {
          to: '/legend',
          label: 'Glosario & Leyenda',
          description: 'Definiciones de términos competitivos (GPM, KDA, etc.)',
          icon: BookOpen,
          disabled: false,
        },
      ],
    },
  ];

  const isMoreActive = [
    '/hero-encyclopedia',
    '/items',
    '/meta',
    '/guides',
    '/legend',
    '/hub',
    '/search',
  ].some((path) => path && location.pathname.startsWith(path));

  return (
    <>
      {isOpen && createPortal(
        <div ref={sheetRef} role="dialog" aria-modal="true" aria-label="Centro de Módulos" data-swipe-block-open className="fixed inset-0 z-[80] flex flex-col bg-[#0D0A07]">
          <div className="flex items-center gap-2 px-4 pt-4 pb-2.5 border-b border-white/10 bg-black/70 backdrop-blur-md">
            <button onClick={() => setIsOpen(false)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] border border-white/10 text-[#ECCA7D]" aria-label="Volver"><ChevronLeft className="w-5 h-5" /></button>
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-black text-[#ECCA7D] uppercase tracking-wide">Centro de Módulos</h3>
              <p className="text-xs text-slate-400 mt-0.5">Herramientas y recursos para mejorar tu juego</p>
            </div>
            <button onClick={() => setIsOpen(false)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] border border-white/10 text-slate-300" aria-label="Cerrar"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-4 pb-20">
            {menuSections.map((section) => (
              <div key={section.title}>
                <div className="text-[11px] font-black text-slate-400 uppercase tracking-widest px-1 mb-2">{section.title}</div>
                <div className="grid grid-cols-2 gap-2.5">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink key={item.label} to={item.to} onClick={() => setIsOpen(false)} className={({ isActive }) => `flex flex-col items-center text-center gap-1.5 p-3 rounded-2xl border transition min-h-[104px] justify-center ${isActive ? 'bg-amber-500/15 border-amber-500/40 text-amber-200' : 'bg-[#171310]/95 border-[#D6AD55]/20 text-slate-200'}`}>
                        <div className="w-9 h-9 rounded-full bg-[#0B0A08] border border-[#D6AD55]/35 flex items-center justify-center"><Icon className="w-[18px] h-[18px] text-amber-400" /></div>
                        <div className="text-xs font-black uppercase tracking-wide leading-tight">{item.label}</div>
                        <div className="text-[10.5px] text-slate-400 leading-snug line-clamp-2">{item.description}</div>
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="[&_span]:!inline"><InstallAppButton /></div>
            <StratzTokenSettings />
            <RecentChanges />
          </div>
        </div>, document.body)}

      {/* Fixed Bottom Navigation Bar */}
      <nav className="sm:hidden fixed bottom-3 left-3 right-3 z-40 bg-black/70 backdrop-blur-md border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_14px_30px_-14px_rgba(0,0,0,0.95)] rounded-full p-1">
        <div className="grid grid-cols-6">
          {primaryItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.label}
                to={item.to}
                aria-current={item.active ? 'page' : undefined}
                className={`flex min-w-0 flex-col items-center justify-center gap-0.5 h-[44px] px-0.5 rounded-full text-[9px] leading-none font-bold ${
                  item.disabled
                    ? 'opacity-35 pointer-events-none text-slate-600'
                    : item.active
                    ? 'text-[#1a1408] bg-gradient-to-b from-[#f0d48a] to-[#d6ad55] border border-white/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]'
                    : 'text-[#9a9aa3] hover:text-white border border-transparent'
                }`}
              >
                <Icon className={`w-[18px] h-[18px] shrink-0 ${item.highlight && !item.active ? 'text-[#ecca7d]' : ''}`} />
                <span className="block w-full truncate text-center whitespace-nowrap">{item.label}</span>
              </NavLink>
            );
          })}

          <button
            onClick={() => setIsOpen((prev) => !prev)}
            type="button"
            className={`flex min-w-0 flex-col items-center justify-center gap-0.5 h-[44px] px-0.5 rounded-full text-[9px] leading-none font-bold cursor-pointer ${
              isOpen || isMoreActive
                ? 'text-[#1a1408] bg-gradient-to-b from-[#f0d48a] to-[#d6ad55] border border-white/40'
                : 'text-[#9a9aa3] hover:text-white border border-transparent'
            }`}
            aria-expanded={isOpen}
            aria-label="Más"
          >
            <span className="relative shrink-0">
              <MoreHorizontal className="w-[18px] h-[18px]" />
              {otaPending && <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-red-500 ring-1 ring-black" aria-label="Actualización disponible" />}
            </span>
            <span className="block w-full truncate text-center whitespace-nowrap">Más</span>
          </button>
        </div>
      </nav>
    </>
  );
};

export default MobileNav;
