import React from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Compass,
  Flame,
  GraduationCap,
  Shield,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { usePlayerContext } from '../context/PlayerContext';
import RecentChanges from '../components/common/RecentChanges';
import StratzTokenSettings from '../components/common/StratzTokenSettings';

const HUB_ITEMS = [
  {
    to: '/encyclopedia',
    title: 'Enciclopedia',
    description: 'Héroes, ítems y más',
    icon: Shield,
    accent: 'text-[#D6AD55]',
  },
  {
    to: '/draft',
    title: 'Draft Inteligente',
    description: 'Construye mejores comps',
    icon: Compass,
    accent: 'text-[#D6AD55]',
  },
  {
    to: '/guides',
    title: 'Guías',
    description: 'Aprende estrategias',
    icon: GraduationCap,
    accent: 'text-[#D6AD55]',
  },
  {
    to: '/meta',
    title: 'Meta Actual',
    description: 'Lo más jugado',
    icon: Flame,
    accent: 'text-[#D6AD55]',
  },
  {
    to: '/legend',
    title: 'Glosario',
    description: 'Términos de Dota',
    icon: BookOpen,
    accent: 'text-[#D6AD55]',
  },
];

export const HubPage: React.FC = () => {
  const { accountId } = usePlayerContext();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="df-page-title">Dota 2 Hub</h1>
        <p className="df-page-sub">Herramientas y recursos para mejorar tu juego</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {HUB_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="df-card p-4 lg:p-6 min-h-[118px] lg:min-h-[124px] flex flex-col items-center justify-center text-center gap-2 lg:gap-3 hover:border-[#D6AD55]/60 hover:-translate-y-0.5 transition-all group last:col-span-2 lg:last:col-span-1"
            >
              <div className="w-11 h-11 lg:w-12 lg:h-12 rounded-full bg-[#D6AD55]/10 border border-[#D6AD55]/35 flex items-center justify-center group-hover:border-[#D6AD55]/70 group-hover:shadow-[0_0_20px_rgba(214,173,85,0.25)] transition">
                <Icon className={`w-6 h-6 lg:w-7 lg:h-7 ${item.accent}`} />
              </div>
              <div>
                <h2 className="font-display text-sm sm:text-[15px] font-bold text-[#F4F0E8] group-hover:text-[#ECCA7D] transition">
                  {item.title}
                </h2>
                <p className="text-xs text-[#A6A09A] mt-1">{item.description}</p>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="df-hero-banner !min-h-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <img
          src="https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/nevermore.png"
          alt=""
          aria-hidden="true"
          className="df-banner-art"
          loading="lazy" decoding="async"
          onError={(e) => { e.currentTarget.style.display = 'none'; }}
        />
        <div className="relative z-10 flex items-center gap-4">
          <div className="w-10 h-10 lg:w-12 lg:h-12 rounded-xl bg-[#D6AD55]/15 border border-[#D6AD55]/40 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-6 h-6 text-[#D6AD55]" />
          </div>
          <div>
            <h3 className="df-section-title text-base sm:text-lg">
              Mejora tu juego con DotaScope
            </h3>
            <p className="text-xs text-[#A6A09A] mt-0.5">
              Analiza, aprende y evoluciona en cada partida
            </p>
          </div>
        </div>
        <Link
          to={accountId ? `/analysis/${accountId}` : '/search'}
          className="df-btn-gold relative z-10 inline-flex items-center justify-center gap-2 px-5 py-2.5 flex-shrink-0"
        >
          <span>Explorar más</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* En PC los cambios recientes viven en el Hub (en móvil, en Más). */}
      <div className="hidden sm:block max-w-3xl space-y-4">
        <StratzTokenSettings />
        <RecentChanges />
      </div>
    </div>
  );
};

export default HubPage;
