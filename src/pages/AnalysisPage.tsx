import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Compass,
  Coins,
  TrendingUp,
  Trophy,
  RefreshCw,
  Target,
  Swords,
  Filter,
} from 'lucide-react';
import { useMatches } from '../hooks/useMatches';
import { usePlayer } from '../hooks/usePlayer';
import RoleAnalysis from '../components/analysis/RoleAnalysis';
import FarmAnalysis from '../components/analysis/FarmAnalysis';
import TrendsChart from '../components/analysis/TrendsChart';
import RankComparison from '../components/analysis/RankComparison';
import MultiMatchPatterns from '../components/analysis/MultiMatchPatterns';
import MatchupStats from '../components/analysis/MatchupStats';
import Loading from '../components/common/Loading';
import { formatTimeAgo } from '../utils/formatting';

import { filterMatches, type MatchModeFilter } from '../utils/matchAnalytics';
import type { HeroRanking, RecentMatch } from '../api/types';

type GameModeFilter = MatchModeFilter;

const MODE_FILTER_OPTIONS: { id: GameModeFilter; label: string; title: string }[] = [
  { id: 'all', label: 'Todas', title: 'Incluir todos los modos de juego' },
  { id: 'standard', label: 'Estándar', title: 'Excluir Turbo, Ability Draft, Eventos y Custom' },
  { id: 'ranked', label: 'Ranked', title: 'Solo partidas clasificatorias (Ranked)' },
  { id: 'turbo', label: 'Turbo', title: 'Solo partidas Turbo' },
];

interface AnalysisPageProps {
  initialMatches?: RecentMatch[];
  initialRankings?: HeroRanking[];
}

export const AnalysisPage: React.FC<AnalysisPageProps> = ({
  initialMatches,
  initialRankings,
}) => {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const accountId = routeAccountId ? Number(routeAccountId) : null;

  const [matchLimit, setMatchLimit] = useState<number>(100);
  const [modeFilter, setModeFilter] = useState<GameModeFilter>('all');
  const [forceFetch, setForceFetch] = useState<boolean>(false);

  const canReuseInitialMatches =
    !forceFetch && Array.isArray(initialMatches) && initialMatches.length >= matchLimit;

  const matchFilters = useMemo(() => ({ limit: matchLimit }), [matchLimit]);
  const {
    matches: fetchedMatches,
    loading: fetchedMatchesLoading,
    refetch: refetchMatches,
    isOfflineCache,
    cachedAt,
  } = useMatches(canReuseInitialMatches ? null : accountId, matchFilters);
  const { rankings: fetchedRankings } = usePlayer(initialRankings ? null : accountId);

  const matches = canReuseInitialMatches ? initialMatches.slice(0, matchLimit) : fetchedMatches;
  const matchesLoading = canReuseInitialMatches ? false : fetchedMatchesLoading;
  const rankings = initialRankings ?? fetchedRankings;
  const refetch = () => {
    setForceFetch(true);
    refetchMatches();
  };

  const [activeTab, setActiveTab] = useState<'roles' | 'farm' | 'trends' | 'patterns' | 'matchups' | 'rankings'>('roles');

  const filteredMatches = useMemo(
    () => filterMatches(matches, { mode: modeFilter }),
    [matches, modeFilter]
  );

  if (!accountId || isNaN(accountId)) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-400 mb-4">No se ha especificado un jugador válido.</p>
        <button
          onClick={() => navigate('/')}
          className="px-4 py-2 bg-red-600 hover:bg-red-500 rounded-lg text-white font-medium text-sm transition"
        >
          Ir a Búsqueda
        </button>
      </div>
    );
  }

  if (matchesLoading && matches.length === 0) {
    return <Loading message="Cargando análisis avanzado..." size="lg" />;
  }

  const TAB_BUTTON = (
    id: typeof activeTab,
    icon: React.ReactNode,
    label: string
  ) => (
    <button
      onClick={() => setActiveTab(id)}
      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition flex-shrink-0 ${
        activeTab === id
          ? 'bg-[#D6AD55]/20 text-[#D6AD55] border border-[#D6AD55]/40'
          : 'text-[#A6A09A] hover:text-[#F4F0E8] hover:bg-[#141416]'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );

  const noFilteredMatches = activeTab !== 'rankings' && matches.length > 0 && filteredMatches.length === 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-gradient-to-r from-[#171311] via-[#1c1612] to-[#141416] border border-[#D6AD55]/30 rounded-2xl p-5 shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-[#F4F0E8] tracking-tight uppercase">
            Análisis Pro
          </h1>
          <p className="text-xs text-[#A6A09A] mt-1 font-mono">
            Roles, farmeo, tendencias, patrones y matchups (
            {modeFilter === 'all'
              ? `${matches.length} partidas`
              : `${filteredMatches.length} de ${matches.length} partidas`}
            {isOfflineCache ? ` · caché offline ${cachedAt ? formatTimeAgo(cachedAt) : ''}` : ''})
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-[#090A0D] border border-[#D6AD55]/20 p-1 rounded-xl text-xs font-semibold">
            <Filter className="w-3.5 h-3.5 text-[#8F6B30] ml-1.5 mr-0.5" />
            {MODE_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                onClick={() => setModeFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg transition ${
                  modeFilter === opt.id
                    ? 'bg-[#D6AD55] text-[#090A0D] font-black shadow-sm'
                    : 'text-[#A6A09A] hover:text-[#F4F0E8]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-[#090A0D] border border-[#D6AD55]/20 p-1 rounded-xl text-xs font-semibold">
            {[20, 50, 100, 200].map((lim) => (
              <button
                key={lim}
                type="button"
                onClick={() => setMatchLimit(lim)}
                className={`px-2.5 py-1 rounded-lg transition ${
                  matchLimit === lim
                    ? 'bg-[#D6AD55] text-[#090A0D] font-black shadow-sm'
                    : 'text-[#A6A09A] hover:text-[#F4F0E8]'
                }`}
              >
                {lim}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={matchesLoading}
            title="Actualizar partidas"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#090A0D] hover:bg-[#1D1B19] border border-[#D6AD55]/25 text-xs font-semibold text-[#F4F0E8] transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${matchesLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#D6AD55]/20 pb-3 overflow-x-auto scrollbar-thin">
        {TAB_BUTTON('roles', <Compass className="w-4 h-4" />, 'Líneas & Roles')}
        {TAB_BUTTON('farm', <Coins className="w-4 h-4" />, 'Progresión de Farm')}
        {TAB_BUTTON('trends', <TrendingUp className="w-4 h-4" />, 'Tendencias')}
        {TAB_BUTTON('patterns', <Target className="w-4 h-4" />, 'Patrones & Progreso')}
        {TAB_BUTTON('matchups', <Swords className="w-4 h-4" />, 'Matchups')}
        {TAB_BUTTON('rankings', <Trophy className="w-4 h-4" />, 'Percentil Global')}
      </div>

      {/* Tab Contents */}
      {noFilteredMatches ? (
        <div className="df-card rounded-2xl p-8 text-center space-y-3">
          <Filter className="w-8 h-8 text-[#8F6B30] mx-auto" />
          <p className="text-sm font-semibold text-[#F4F0E8]">
            No hay partidas recientes que coincidan con el filtro seleccionado.
          </p>
          <button
            type="button"
            onClick={() => setModeFilter('all')}
            className="px-4 py-2 rounded-xl bg-[#D6AD55] hover:bg-[#c59c45] text-[#090A0D] font-black text-xs transition"
          >
            Mostrar todas las partidas
          </button>
        </div>
      ) : (
        <>
          {activeTab === 'roles' && <RoleAnalysis matches={filteredMatches} />}
          {activeTab === 'farm' && <FarmAnalysis matches={filteredMatches} />}
          {activeTab === 'trends' && <TrendsChart matches={filteredMatches} />}
          {activeTab === 'patterns' && <MultiMatchPatterns matches={filteredMatches} />}
          {activeTab === 'matchups' && <MatchupStats matches={filteredMatches} />}
          {activeTab === 'rankings' && <RankComparison rankings={rankings} />}
        </>
      )}
    </div>
  );
};

export default AnalysisPage;
