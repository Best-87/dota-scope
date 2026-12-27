import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useParams, useLocation } from 'react-router-dom';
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

export const MobileNav: React.FC = () => {
  const { accountId: paramAccountId } = useParams<{ accountId?: string }>();
  const { accountId: contextAccountId } = usePlayerContext();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  const activeId = paramAccountId || contextAccountId;

  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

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
      label: 'Battle Report',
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
      {/* Backdrop overlay */}
      {isOpen && (
        <div
          className="sm:hidden fixed inset-0 z-40 bg-black/80 backdrop-blur-sm transition-opacity"
          aria-hidden="true"
          data-swipe-block-open
        />
      )}

      {/* Drawer Bottom Sheet */}
      <div
        ref={sheetRef}
        className={`sm:hidden fixed left-0 right-0 bottom-0 z-50 bg-[#0E0C0A] border-t border-[#D6AD55]/35 rounded-t-3xl shadow-2xl transition-transform duration-300 ease-out max-h-[85vh] flex flex-col ${
          isOpen ? 'translate-y-0' : 'translate-y-full'
        }`}
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-2.5 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shadow-sm shadow-amber-500/50" />
            <h3 className="text-xs font-black text-amber-300 uppercase tracking-widest font-mono">
              Centro de Módulos
            </h3>
          </div>
          <button
            onClick={() => setIsOpen(false)}
            className="p-1.5 rounded-xl bg-white/[0.05] border border-white/10 text-slate-400 hover:text-white transition"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-3 space-y-4 pb-8">
          {menuSections.map((section) => (
            <div key={section.title}>
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1 mb-2 font-mono">
                {section.title}
              </div>
              <div className="space-y-1.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.label}
                      to={item.to}
                      onClick={() => setIsOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center justify-between p-3 rounded-2xl border transition group ${
                          item.disabled
                            ? 'opacity-35 cursor-not-allowed pointer-events-none border-transparent bg-white/[0.02]'
                            : isActive && item.to !== '/'
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-200 shadow-md'
                            : 'bg-[#171310]/95 hover:bg-[#201912] border-[#D6AD55]/15 text-slate-300'
                        }`
                      }
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#0B0A08] border border-[#D6AD55]/25 flex items-center justify-center flex-shrink-0 group-hover:border-amber-500/40 transition">
                          <Icon className="w-4 h-4 text-amber-400" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            {item.label}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate mt-0.5">
                            {item.description}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-amber-400 transition flex-shrink-0 ml-2" />
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Fixed Bottom Navigation Bar */}
      <nav className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0B0A08]/96 backdrop-blur-xl border-t border-[#D6AD55]/25 py-1 px-1.5 shadow-2xl">
        <div className="flex items-center justify-around max-w-md mx-auto">
          {primaryItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.label}
                to={item.to}
                aria-current={item.active ? 'page' : undefined}
                className={`flex flex-1 flex-col items-center justify-center py-1 px-1 rounded-lg transition text-[9.5px] leading-tight font-bold min-h-[44px] ${
                  item.disabled
                    ? 'opacity-35 pointer-events-none text-slate-600'
                    : item.active
                    ? 'text-[#ECCA7D] bg-[#D6AD55]/16 border border-[#D6AD55]/35 shadow-sm'
                    : 'text-[#B3AA9C] hover:text-white border border-transparent'
                }`}
              >
                <Icon className={`w-[18px] h-[18px] mb-0.5 ${item.highlight ? 'text-amber-400' : ''}`} />
                <span className="text-center">{item.label}</span>
              </NavLink>
            );
          })}

          <button
            onClick={() => setIsOpen((prev) => !prev)}
            type="button"
            className={`flex flex-1 flex-col items-center justify-center py-1.5 px-1 rounded-lg transition text-[10.5px] font-bold cursor-pointer min-h-[48px] ${
              isOpen || isMoreActive
                ? 'text-[#ECCA7D] bg-[#D6AD55]/16 border border-[#D6AD55]/35'
                : 'text-[#B3AA9C] hover:text-white border border-transparent'
            }`}
            aria-expanded={isOpen}
            aria-label="Más"
          >
            <MoreHorizontal className="w-[18px] h-[18px] mb-0.5" />
            <span>Más</span>
          </button>
        </div>
      </nav>
    </>
  );
};

export default MobileNav;
