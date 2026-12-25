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
    accent: 'text-emerald-400',
  },
  {
    to: '/guides',
    title: 'Guías',
    description: 'Aprende estrategias',
    icon: GraduationCap,
    accent: 'text-sky-400',
  },
  {
    to: '/meta',
    title: 'Meta Actual',
    description: 'Lo más jugado',
    icon: Flame,
    accent: 'text-amber-400',
  },
  {
    to: '/legend',
    title: 'Glosario',
    description: 'Términos de Dota',
    icon: BookOpen,
    accent: 'text-rose-400',
  },
];

export const HubPage: React.FC = () => {
  const { accountId } = usePlayerContext();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-[#F4F0E8] tracking-tight">
          Dota 2 Hub
        </h1>
        <p className="text-xs sm:text-sm text-[#A6A09A] mt-1">
          Herramientas y recursos para mejorar tu juego
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {HUB_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="df-card rounded-2xl p-5 flex flex-col items-center text-center gap-3 hover:border-[#D6AD55]/50 hover:-translate-y-0.5 transition-all group"
            >
              <div className="w-12 h-12 rounded-xl bg-[#1D1B19] border border-[#D6AD55]/25 flex items-center justify-center group-hover:border-[#D6AD55]/60 transition">
                <Icon className={`w-6 h-6 ${item.accent}`} />
              </div>
              <div>
                <h2 className="text-sm font-black text-[#F4F0E8] group-hover:text-[#D6AD55] transition">
                  {item.title}
                </h2>
                <p className="text-xs text-[#A6A09A] mt-1">{item.description}</p>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="df-card-elevated rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#D6AD55]/15 border border-[#D6AD55]/40 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-6 h-6 text-[#D6AD55]" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black text-[#F4F0E8]">
              Mejora tu juego con DotaScope
            </h3>
            <p className="text-xs text-[#A6A09A] mt-0.5">
              Analiza, aprende y evoluciona en cada partida
            </p>
          </div>
        </div>
        <Link
          to={accountId ? `/analysis/${accountId}` : '/search'}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#D6AD55] hover:bg-[#c59c45] text-[#090A0D] text-xs font-black uppercase tracking-wider transition flex-shrink-0"
        >
          <span>Explorar más</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
};

export default HubPage;
