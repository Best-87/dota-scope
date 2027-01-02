import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { CustomSelect } from '../components/common/CustomSelect';
import {
  Shield,
  Search,
  Filter,
  ArrowUpDown,
  TrendingUp,
  Percent,
  LayoutGrid,
  Table2,
} from 'lucide-react';
import { usePlayer } from '../hooks/usePlayer';
import { useConstants } from '../hooks/useConstants';
import HeroIcon from '../components/common/HeroIcon';
import Loading from '../components/common/Loading';
import type { HeroStats } from '../api/types';
import { resolveHeroPortraitUrl } from '../utils/formatting';
import { heroCardPath } from '../utils/heroCard';

export const HeroesPage: React.FC = () => {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const accountId = routeAccountId ? Number(routeAccountId) : null;

  const { heroes, loading, error } = usePlayer(accountId, ['heroes']);
  const { getHeroName, heroes: heroConstants } = useConstants();

  const [searchTerm, setSearchTerm] = useState('');
  const [minGames, setMinGames] = useState<number>(1);
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'games' | 'winrate' | 'win'>('games');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  const filteredAndSortedHeroes = useMemo(() => {
    return heroes
      .filter((h: HeroStats) => {
        if (h.games < minGames) return false;
        const heroId = Number(h.hero_id);
        const name = getHeroName(heroId).toLowerCase();
        if (searchTerm && !name.includes(searchTerm.toLowerCase())) return false;

        // Role filter based on heroConstants
        if (roleFilter !== 'all') {
          const constant = heroConstants[heroId];
          if (!constant || !constant.roles?.includes(roleFilter)) return false;
        }

        return true;
      })
      .sort((a: HeroStats, b: HeroStats) => {
        const wrA = a.games > 0 ? a.win / a.games : 0;
        const wrB = b.games > 0 ? b.win / b.games : 0;

        if (sortBy === 'winrate') return wrB - wrA;
        if (sortBy === 'win') return b.win - a.win;
        return b.games - a.games; // default games
      });
  }, [heroes, minGames, searchTerm, roleFilter, sortBy, getHeroName, heroConstants]);

  if (loading && heroes.length === 0) {
    return <Loading message="Cargando estadísticas de héroes..." size="lg" />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-3">
        <div>
          <h1 className="df-page-title">Mis Héroes</h1>
          <p className="df-page-sub">Tu rendimiento con cada héroe</p>
        </div>

        <div className="text-xs text-[#B3AA9C] font-mono bg-[#0d0b09] border border-[#D6AD55]/30 px-3.5 py-2 rounded-lg">
          Mostrando <strong className="text-[#D6AD55]">{filteredAndSortedHeroes.length}</strong> héroes
        </div>
      </div>

      {/* Control Bar: Filters & Search */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar héroe..."
            className="df-input w-full pl-9 pr-3 py-2"
          />
          <Search className="w-4 h-4 text-[#A99B7E] absolute left-3 top-3" />
        </div>

        {/* Min Games Filter */}
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <span className="sr-only">Mínimo de partidas</span>
          <CustomSelect value={minGames} onChange={(v) => setMinGames(Number(v))} options={[{ value: 1, label: "Mín. 1 partida" }, { value: 5, label: "Mín. 5 partidas" }, { value: 10, label: "Mín. 10 partidas" }, { value: 20, label: "Mín. 20 partidas" }]} className="df-select px-3 py-2" />
        </div>

        {/* Role Filter */}
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <span className="sr-only">Rol</span>
          <CustomSelect value={roleFilter} onChange={(v) => setRoleFilter(v)} options={[{ value: "all", label: "Todos los roles" }, { value: "Carry", label: "Carry" }, { value: "Support", label: "Support" }, { value: "Nuker", label: "Nuker" }, { value: "Disabler", label: "Disabler" }, { value: "Initiator", label: "Initiator" }, { value: "Durable", label: "Durable / Tank" }, { value: "Escape", label: "Escape" }, { value: "Pusher", label: "Pusher" }]} className="df-select px-3 py-2" />
        </div>

        {/* Sort By */}
        <div className="df-tabbar ml-auto">
          <button
            onClick={() => setSortBy('games')}
            className={`df-tab ${
              sortBy === 'games' ? 'df-tab-active' : ''
            }`}
          >
            Partidas
          </button>
          <button
            onClick={() => setSortBy('winrate')}
            className={`df-tab ${
              sortBy === 'winrate' ? 'df-tab-active' : ''
            }`}
          >
            Winrate %
          </button>
          <button
            onClick={() => setSortBy('win')}
            className={`df-tab ${
              sortBy === 'win' ? 'df-tab-active' : ''
            }`}
          >
            Victorias
          </button>

          <div className="flex items-center gap-0.5 ml-1">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                viewMode === 'cards' ? 'bg-[#D6AD55] text-[#090A0D] font-black' : 'text-slate-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Tarjetas</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                viewMode === 'table' ? 'bg-[#D6AD55] text-[#090A0D] font-black' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Tabla</span>
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'cards' ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2 sm:gap-4">
          {filteredAndSortedHeroes.map((hero: HeroStats) => {
            const heroId = Number(hero.hero_id);
            const heroName = getHeroName(heroId);
            const wr = hero.games > 0 ? ((hero.win / hero.games) * 100).toFixed(1) : '0.0';
            const wrNum = Number(wr);
            const losses = hero.games - hero.win;
            const artUrl = resolveHeroPortraitUrl(heroConstants, heroId);

            return (
              <div
                key={heroId}
                role="link" tabIndex={0} aria-label={`Ver tarjeta de ${heroName}`}
                onClick={() => navigate(heroCardPath(heroId))}
                onKeyDown={(e) => { if (e.key === 'Enter') navigate(heroCardPath(heroId)); }}
                className="df-card overflow-hidden hover:border-[#D6AD55]/60 hover:-translate-y-0.5 transition-all group flex flex-col cursor-pointer"
              >
                <div className="relative h-16 sm:h-28 lg:h-auto lg:aspect-[16/9] overflow-hidden bg-[radial-gradient(circle_at_50%_20%,rgba(214,173,85,0.22),transparent_65%),linear-gradient(180deg,#241c12,#0d0b09)]">
                  {artUrl && (
                    <img
                      src={artUrl}
                      alt={heroName}
                      className="w-full h-full object-cover object-[center_18%] group-hover:scale-105 transition-transform duration-300"
                      loading="lazy" decoding="async"
                    />
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#100d0a]/80 to-transparent pointer-events-none" />
                </div>

                <div className="p-2 sm:p-4 pt-1 sm:pt-2 text-center space-y-0.5 sm:space-y-1 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-display text-[13px] sm:text-[15px] font-bold text-[#F4F0E8] truncate">
                      {heroName}
                    </h3>
                    <div className="text-lg lg:text-[26px] font-black font-mono text-[#F4F0E8] mt-0.5 leading-none">
                      {wr}%
                    </div>
                    <div className="text-[11px] sm:text-xs font-mono text-[#D8D0BF] mt-1">
                      {hero.games} Partidas
                    </div>
                    <div className="text-[11px] font-mono text-[#A6A09A] mt-0.5">
                      {hero.win}V · {losses}D
                    </div>
                  </div>

                  <div className="pt-1.5 lg:pt-3">
                    <div className="h-1.5 rounded-full bg-[#090A0D] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          wrNum >= 50 ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.max(6, wrNum)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
      /* Heroes Table */
      <div className="df-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="df-table min-w-[700px]">
            <thead>
              <tr className="bg-[#0d0b09]/70">
                <th className="py-3.5 pl-4">Héroe</th>
                <th className="py-3.5 text-center">Partidas</th>
                <th className="py-3.5 w-60">Winrate %</th>
                <th className="py-3.5 text-center">Victorias / Derrotas</th>
                <th className="py-3.5 text-right pr-4">Roles Principales</th>
              </tr>
            </thead>
            <tbody >
              {filteredAndSortedHeroes.map((hero: HeroStats) => {
                const heroId = Number(hero.hero_id);
                const heroName = getHeroName(heroId);
                const winRate = hero.games > 0 ? ((hero.win / hero.games) * 100).toFixed(1) : '0.0';
                const isHighWinrate = Number(winRate) >= 55;
                const isLowWinrate = Number(winRate) < 45;
                const heroMeta = heroConstants[heroId];

                return (
                  <tr key={heroId} >
                    {/* Hero Info */}
                    <td className="py-3.5 pl-4">
                      <div className="flex items-center gap-3">
                        <HeroIcon heroId={heroId} size="md" />
                        <div>
                          <div className="font-bold text-sm text-gray-200">{heroName}</div>
                          <div className="text-[11px] text-gray-500 capitalize">
                            {heroMeta?.primary_attr === 'str'
                              ? 'Fuerza'
                              : heroMeta?.primary_attr === 'agi'
                              ? 'Agilidad'
                              : heroMeta?.primary_attr === 'int'
                              ? 'Inteligencia'
                              : 'Universal'}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Games */}
                    <td className="py-3.5 text-center font-mono font-bold text-gray-200">
                      {hero.games}
                    </td>

                    {/* Winrate Bar */}
                    <td className="py-3.5">
                      <div className="space-y-1">
                        <div className="flex justify-between items-baseline text-xs font-mono">
                          <span
                            className={`font-bold ${
                              isHighWinrate
                                ? 'text-emerald-400'
                                : isLowWinrate
                                ? 'text-rose-400'
                                : 'text-gray-300'
                            }`}
                          >
                            {winRate}%
                          </span>
                        </div>
                        <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden flex">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              isHighWinrate
                                ? 'bg-emerald-500'
                                : isLowWinrate
                                ? 'bg-rose-500'
                                : 'bg-[#D6AD55]'
                            }`}
                            style={{ width: `${winRate}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* W/L */}
                    <td className="py-3.5 text-center font-mono">
                      <span className="text-emerald-400 font-semibold">{hero.win}V</span>
                      <span className="text-gray-500 mx-1">-</span>
                      <span className="text-rose-400 font-semibold">{hero.games - hero.win}D</span>
                    </td>

                    {/* Roles tags */}
                    <td className="py-3.5 text-right pr-4">
                      <div className="flex items-center justify-end gap-1 flex-wrap">
                        {heroMeta?.roles?.slice(0, 3).map((r: string) => (
                          <span
                            key={r}
                            className="text-[10px] px-2 py-0.5 rounded bg-[#241d15] border border-[#D6AD55]/20 text-[#C9BFA9]"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </div>
  );
};

export default HeroesPage;
