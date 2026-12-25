import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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

export const HeroesPage: React.FC = () => {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const accountId = routeAccountId ? Number(routeAccountId) : null;

  const { heroes, loading, error } = usePlayer(accountId);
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
      <div className="bg-gradient-to-r from-[#171311] via-[#1c1612] to-[#141416] border border-[#D6AD55]/30 rounded-2xl p-5 shadow-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-[#D6AD55]" />
            <h1 className="text-2xl font-black text-[#F4F0E8] tracking-tight uppercase">
              Mis Héroes
            </h1>
          </div>
          <p className="text-xs text-[#A6A09A] mt-1">
            Tu rendimiento detallado con cada héroe en el historial
          </p>
        </div>

        <div className="text-xs text-[#A6A09A] font-mono bg-[#090A0D] border border-[#D6AD55]/25 px-3.5 py-1.5 rounded-xl">
          Mostrando <strong className="text-[#D6AD55]">{filteredAndSortedHeroes.length}</strong> héroes
        </div>
      </div>

      {/* Control Bar: Filters & Search */}
      <div className="df-card rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar héroe..."
            className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:border-red-500"
          />
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
        </div>

        {/* Min Games Filter */}
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <span>Min. Partidas:</span>
          <select
            value={minGames}
            onChange={(e) => setMinGames(Number(e.target.value))}
            className="bg-slate-950 border border-slate-700/80 rounded-xl px-2.5 py-1.5 text-xs text-gray-200 focus:outline-none focus:border-red-500"
          >
            <option value={1}>1+ partidas</option>
            <option value={5}>5+ partidas</option>
            <option value={10}>10+ partidas</option>
            <option value={20}>20+ partidas</option>
          </select>
        </div>

        {/* Role Filter */}
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <span>Rol:</span>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700/80 rounded-xl px-2.5 py-1.5 text-xs text-gray-200 focus:outline-none focus:border-red-500"
          >
            <option value="all">Todos los roles</option>
            <option value="Carry">Carry</option>
            <option value="Support">Support</option>
            <option value="Nuker">Nuker</option>
            <option value="Disabler">Disabler</option>
            <option value="Initiator">Initiator</option>
            <option value="Durable">Durable / Tank</option>
            <option value="Escape">Escape</option>
            <option value="Pusher">Pusher</option>
          </select>
        </div>

        {/* Sort By */}
        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
          <button
            onClick={() => setSortBy('games')}
            className={`px-3 py-1.5 rounded-lg font-medium transition ${
              sortBy === 'games' ? 'bg-slate-800 text-white shadow-sm' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Partidas
          </button>
          <button
            onClick={() => setSortBy('winrate')}
            className={`px-3 py-1.5 rounded-lg font-medium transition ${
              sortBy === 'winrate' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Winrate %
          </button>
          <button
            onClick={() => setSortBy('win')}
            className={`px-3 py-1.5 rounded-lg font-medium transition ${
              sortBy === 'win' ? 'bg-slate-800 text-white' : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Victorias
          </button>

          <div className="flex items-center gap-0.5 bg-[#090A0D] p-1 rounded-xl border border-[#D6AD55]/20 ml-2">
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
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
                className="df-card rounded-2xl overflow-hidden hover:border-[#D6AD55]/50 transition group flex flex-col"
              >
                <div className="relative h-44 bg-[#090A0D] overflow-hidden">
                  {artUrl && (
                    <img
                      src={artUrl}
                      alt={heroName}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#141416] via-[#141416]/25 to-transparent" />
                </div>

                <div className="p-4 pt-2 text-center space-y-1.5 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-black text-[#D6AD55] truncate">
                      {heroName}
                    </h3>
                    <div className="text-2xl font-black font-mono text-[#F4F0E8] mt-1">
                      {wr}%
                    </div>
                    <div className="text-xs font-mono text-emerald-400 mt-0.5">
                      {hero.games} Partidas
                    </div>
                    <div className="text-[11px] font-mono text-[#A6A09A] mt-0.5">
                      {hero.win}V · {losses}D
                    </div>
                  </div>

                  <div className="pt-3">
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
          <table className="w-full text-left text-xs border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b border-slate-800/80 text-[11px] font-semibold text-gray-400 uppercase tracking-wider bg-slate-950/40">
                <th className="py-3.5 pl-4">Héroe</th>
                <th className="py-3.5 text-center">Partidas</th>
                <th className="py-3.5 w-60">Winrate %</th>
                <th className="py-3.5 text-center">Victorias / Derrotas</th>
                <th className="py-3.5 text-right pr-4">Roles Principales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {filteredAndSortedHeroes.map((hero: HeroStats) => {
                const heroId = Number(hero.hero_id);
                const heroName = getHeroName(heroId);
                const winRate = hero.games > 0 ? ((hero.win / hero.games) * 100).toFixed(1) : '0.0';
                const isHighWinrate = Number(winRate) >= 55;
                const isLowWinrate = Number(winRate) < 45;
                const heroMeta = heroConstants[heroId];

                return (
                  <tr key={heroId} className="hover:bg-slate-800/40 transition">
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
                                : 'bg-sky-500'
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
                            className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-gray-400"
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
