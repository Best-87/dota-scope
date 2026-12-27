import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { APP_VERSION } from '../../version';
import {
  Shield,
  User,
  Search,
  BookOpen,
  GraduationCap,
  Sword,
  Package,
  Users,
  BarChart3,
  Compass,
  History,
  Award,
  Sparkles,
} from 'lucide-react';
import { usePlayerContext } from '../../context/PlayerContext';
import InstallAppButton from '../common/InstallAppButton';

export const Sidebar: React.FC = () => {
  const { accountId: paramAccountId } = useParams<{ accountId?: string }>();
  const { accountId: contextAccountId } = usePlayerContext();
  const location = useLocation();

  const activeId = paramAccountId || contextAccountId;
  const tab = new URLSearchParams(location.search).get('tab');
  const onProfile = activeId ? location.pathname === `/profile/${activeId}` : false;

  // Primary navigation mirrors the reference screens; every extra route the
  // app already had stays reachable in the secondary section below.
  const primary = [
    {
      to: activeId ? `/profile/${activeId}` : '/search',
      label: 'Perfil',
      icon: User,
      disabled: !activeId,
      active: onProfile && (!tab || tab === 'profile'),
    },
    {
      to: activeId ? `/profile/${activeId}?tab=history` : '/search',
      label: 'Historial',
      icon: History,
      disabled: !activeId,
      active: onProfile && tab === 'history',
    },
    {
      to: activeId ? `/profile/${activeId}?tab=battlereport` : '/search',
      label: 'Battle Report',
      icon: Award,
      disabled: !activeId,
      active: onProfile && tab === 'battlereport',
    },
    {
      to: activeId ? `/heroes/${activeId}` : '/search',
      label: 'Mis Héroes',
      icon: Shield,
      disabled: !activeId,
      active: activeId ? location.pathname === `/heroes/${activeId}` : false,
    },
    {
      to: activeId ? `/profile/${activeId}?tab=analysis` : '/search',
      label: 'Análisis Pro',
      icon: BarChart3,
      disabled: !activeId,
      active: onProfile && (tab === 'analysis') ||
        (activeId ? location.pathname === `/analysis/${activeId}` : false),
    },
    {
      to: '/hub',
      label: 'Dota 2 Hub',
      icon: Compass,
      disabled: false,
      active: location.pathname === '/hub',
    },
  ];

  const secondary = [
    { to: '/hero-encyclopedia', label: 'Enciclopedia Héroes', icon: Sword },
    { to: '/items', label: 'Base de Ítems', icon: Package },
    { to: '/draft', label: 'Asistente de Draft', icon: Users },
    { to: '/meta', label: 'Meta & Tier List', icon: BarChart3 },
    { to: '/guides', label: 'Guías Tácticas', icon: GraduationCap },
    { to: '/legend', label: 'Glosario & Leyenda', icon: BookOpen },
  ];

  const itemClass = (active: boolean, disabled: boolean) =>
    `flex items-center gap-3 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-all duration-200 group relative min-h-[38px] ${
      disabled
        ? 'text-[#A6A09A]/35 cursor-not-allowed opacity-40 pointer-events-none'
        : active
          ? 'bg-gradient-to-r from-[#D6AD55]/28 via-[#D6AD55]/14 to-transparent text-[#ECCA7D] border border-[#D6AD55]/35 shadow-[inset_2px_0_0_#D6AD55] font-bold'
          : 'text-[#C9BFA9] hover:text-[#FFF3D6] hover:bg-[#D6AD55]/[0.07] border border-transparent'
    }`;

  return (
    <aside className="hidden sm:flex w-[68px] lg:w-56 bg-[#0B0A08]/97 border-r border-[#D6AD55]/22 flex-col py-4 px-2.5 lg:px-3.5 flex-shrink-0 sticky top-0 h-screen overflow-y-auto">
      {/* Brand */}
      <Link
        to={activeId ? `/profile/${activeId}` : '/search'}
        className="flex flex-col items-center lg:items-start gap-2 px-1.5 pb-4 mb-3 border-b border-[#D6AD55]/15 group"
        title="DotaScope"
      >
        <img
          src="./icons/icon.svg"
          alt="DotaScope"
          className="w-10 h-10 rounded-lg border border-[#D6AD55]/35 shadow-[0_0_18px_rgba(214,173,85,0.18)] group-hover:scale-105 transition-transform"
        />
        <span className="hidden lg:block font-display font-bold text-[17px] tracking-wide text-[#F4F0E8] leading-none">
          Dota<span className="text-[#D6AD55]">Scope</span>
        </span>
      </Link>

      <nav className="space-y-1" aria-label="Principal">
        {primary.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              to={item.to}
              aria-current={item.active ? 'page' : undefined}
              className={itemClass(item.active, item.disabled)}
              title={item.label}
            >
              <Icon className={`w-[18px] h-[18px] flex-shrink-0 ${item.active ? 'text-[#ECCA7D]' : 'text-[#A99B7E] group-hover:text-[#ECCA7D]'}`} />
              <span className="hidden lg:inline truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-5">
        <div className="hidden lg:block px-3.5 pb-2 text-[10px] font-extrabold text-[#8F6B30] uppercase tracking-[0.2em]">
          Herramientas
        </div>
        <nav className="space-y-0.5" aria-label="Herramientas">
          {secondary.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.label}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`${itemClass(active, false)} py-2 text-xs lg:text-[12.5px]`}
                title={item.label}
              >
                <Icon className="w-4 h-4 flex-shrink-0 text-[#A99B7E] group-hover:text-[#ECCA7D]" />
                <span className="hidden lg:inline truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto pt-5">
        <p className="hidden lg:block px-3.5 pb-2.5 text-[10px] leading-relaxed text-[#8F6B30] font-semibold">
          Usa las flechas ← → o arrastra para cambiar de apartado
        </p>
        <Link to="/hub?mas=cambios" className={itemClass(location.search.includes('mas=cambios'), false)} title="Cambios recientes">
          <Sparkles className="w-[18px] h-[18px] flex-shrink-0 text-[#A99B7E] group-hover:text-[#ECCA7D]" />
          <span className="hidden lg:inline truncate">Cambios recientes</span>
        </Link>
        <p className="hidden lg:block px-3.5 pt-2.5 pb-2.5 text-[10px] text-white/35 font-medium">DotaScope v{APP_VERSION}</p>
        <div className="pb-1.5"><InstallAppButton /></div>
        <Link
          to="/search"
          className={itemClass(location.pathname === '/search', false)}
          title="Cambiar Jugador"
        >
          <Search className="w-[18px] h-[18px] flex-shrink-0 text-[#A99B7E] group-hover:text-[#ECCA7D]" />
          <span className="hidden lg:inline truncate">Cambiar Jugador</span>
        </Link>
      </div>
    </aside>
  );
};

export default Sidebar;
