import React from 'react';
import { NavLink, useParams } from 'react-router-dom';
import {
  LayoutDashboard,
  Shield,
  User,
  Search,
  Sparkles,
  BookOpen,
  GraduationCap,
  Sword,
  Package,
  Users,
  BarChart3,
  Compass,
} from 'lucide-react';
import { usePlayerContext } from '../../context/PlayerContext';

export const Sidebar: React.FC = () => {
  const { accountId: paramAccountId } = useParams<{ accountId?: string }>();
  const { accountId: contextAccountId } = usePlayerContext();

  const activeId = paramAccountId || contextAccountId;

  // ── NAV SECTIONS ─────────────────────────────────────────────────────────────
  const sections = [
    {
      label: 'Jugador',
      items: [
        { to: activeId ? `/profile/${activeId}` : '/search', label: 'Perfil', icon: User, disabled: !activeId },
        { to: activeId ? `/heroes/${activeId}` : '/search', label: 'Mis Héroes', icon: Shield, disabled: !activeId },
        { to: '/hub', label: 'Dota 2 Hub', icon: Compass, disabled: false },
        { to: '/search', label: 'Cambiar Jugador', icon: Search, disabled: false },
      ],
    },
    {
      label: 'Dota 2 Hub',
      items: [
        { to: '/hero-encyclopedia', label: 'Enciclopedia Héroes', icon: Sword, disabled: false },
        { to: '/items', label: 'Base de Ítems', icon: Package, disabled: false },
        { to: '/draft', label: 'Asistente de Draft', icon: Users, disabled: false },
        { to: '/meta', label: 'Meta & Tier List', icon: BarChart3, disabled: false },
      ],
    },
    {
      label: 'Recursos',
      items: [
        { to: '/guides', label: 'Guías Tácticas', icon: GraduationCap, disabled: false },
        { to: '/legend', label: 'Glosario & Leyenda', icon: BookOpen, disabled: false },
      ],
    },
  ];

  return (
    <aside className="hidden sm:flex w-16 md:w-64 bg-[#090A0D] border-r border-[#D6AD55]/15 flex-col py-5 px-2 md:px-3.5 flex-shrink-0 min-h-[calc(100vh-61px)]">
      <div className="space-y-6 flex-1 overflow-y-auto pr-0.5">
        {sections.map((section) => (
          <div key={section.label}>
            {/* Section label */}
            <div className="hidden md:flex items-center gap-2 px-3 py-1 text-[10px] font-extrabold text-[#8F6B30] uppercase tracking-[0.18em] mb-1.5 font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D6AD55]/70" />
              <span>{section.label}</span>
            </div>

            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.label}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-xs md:text-sm font-semibold transition-all duration-200 group relative ${
                        item.disabled
                          ? 'text-[#A6A09A]/35 cursor-not-allowed opacity-35 pointer-events-none'
                          : isActive && item.to !== '/'
                          ? 'bg-gradient-to-r from-[#D6AD55]/20 via-[#8F6B30]/10 to-transparent text-[#D6AD55] border-l-2 border-[#D6AD55] shadow-sm font-bold pl-3'
                          : 'text-[#A6A09A] hover:text-[#F4F0E8] hover:bg-[#141416]'
                      }`
                    }
                    title={item.label}
                  >
                    <Icon className="w-4 h-4 md:w-4.5 md:h-4.5 flex-shrink-0 transition-transform group-hover:scale-110" />
                    <span className="hidden md:inline truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Footer badge with gold glow */}
      <div className="mt-auto hidden md:block p-3.5 rounded-2xl bg-gradient-to-b from-amber-950/20 to-black/60 border border-amber-500/20 text-xs shadow-lg">
        <div className="flex items-center gap-2 text-amber-400 font-bold mb-1">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
          <span className="tracking-wide">DOTA 2 PRO ENGINE</span>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Telemetría avanzada sincronizada con OpenDota y Valve.
        </p>
      </div>
    </aside>
  );
};

export default Sidebar;
