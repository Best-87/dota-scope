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
          ? 'bg-red-600/20 text-red-400 border border-red-500/30'
          : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Análisis de Rendimiento Avanzado
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Desglose táctico de roles, eficiencia de oro, patrones de victoria y percentil competitivo (
            {modeFilter === 'all'
              ? `${matches.length} partidas analizadas`
              : `${filteredMatches.length} de ${matches.length} partidas analizadas`}
            {isOfflineCache ? ` · caché offline ${cachedAt ? formatTimeAgo(cachedAt) : ''}` : ''})
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-[#141416] border border-[#D6AD55]/20 p-1 rounded-xl text-xs font-semibold">
            <Filter className="w-3.5 h-3.5 text-slate-500 ml-1.5 mr-0.5" />
            {MODE_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                onClick={() => setModeFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg transition ${
                  modeFilter === opt.id
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-[#141416] border border-[#D6AD55]/20 p-1 rounded-xl text-xs font-semibold">
            {[20, 50, 100, 200].map((lim) => (
              <button
                key={lim}
                type="button"
                onClick={() => setMatchLimit(lim)}
                className={`px-2.5 py-1 rounded-lg transition ${
                  matchLimit === lim
                    ? 'bg-[#D6AD55] text-[#090A0D] font-black font-bold shadow-sm'
                    : 'text-gray-400 hover:text-white'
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-gray-300 hover:text-white transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${matchesLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3 overflow-x-auto scrollbar-thin">
        {TAB_BUTTON('roles', <Compass className="w-4 h-4" />, 'Líneas & Roles')}
        {TAB_BUTTON('farm', <Coins className="w-4 h-4" />, 'Progresión de Farm')}
        {TAB_BUTTON('trends', <TrendingUp className="w-4 h-4" />, 'Tendencias')}
        {TAB_BUTTON('patterns', <Target className="w-4 h-4" />, 'Patrones & Progreso')}
        {TAB_BUTTON('matchups', <Swords className="w-4 h-4" />, 'Matchups')}
        {TAB_BUTTON('rankings', <Trophy className="w-4 h-4" />, 'Percentil Global')}
      </div>

      {/* Tab Contents */}
      {noFilteredMatches ? (
        <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-8 text-center space-y-3">
          <Filter className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-300">
            No hay partidas recientes que coincidan con el filtro seleccionado.
          </p>
          <button
            type="button"
            onClick={() => setModeFilter('all')}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition"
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
