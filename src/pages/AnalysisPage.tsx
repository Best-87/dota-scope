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
import { CustomSelect, MobileTabSelect } from '../components/common/CustomSelect';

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
      role="tab"
      aria-selected={activeTab === id}
      className={`df-tab flex-shrink-0 ${activeTab === id ? 'df-tab-active' : ''}`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );

  const noFilteredMatches = activeTab !== 'rankings' && matches.length > 0 && filteredMatches.length === 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="df-page-title">Análisis Pro</h1>
          <p className="df-page-sub">Descubre el porqué de tus resultados</p>
          <p className="text-[11px] text-[#9A917F] mt-1.5 font-mono">
            Roles, farmeo, tendencias, patrones y matchups (
            {modeFilter === 'all'
              ? `${matches.length} partidas`
              : `${filteredMatches.length} de ${matches.length} partidas`}
            {isOfflineCache ? ` · caché offline ${cachedAt ? formatTimeAgo(cachedAt) : ''}` : ''})
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <CustomSelect ariaLabel="Modo" value={modeFilter} onChange={(v)=>setModeFilter(v as GameModeFilter)} options={MODE_FILTER_OPTIONS.map((o)=>({value:o.id,label:o.label}))} className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D6AD55]/35 bg-[#14100B]/70 backdrop-blur text-xs font-semibold text-[#EDE6D6]" />
          <CustomSelect ariaLabel="Cantidad de partidas" value={matchLimit} onChange={(v)=>setMatchLimit(Number(v))} options={[20,50,100,200].map((lim)=>({value:lim,label:`${lim} partidas`}))} className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D6AD55]/35 bg-[#14100B]/70 backdrop-blur text-xs font-semibold text-[#EDE6D6]" />
          <button type="button" onClick={() => refetch()} disabled={matchesLoading} title="Actualizar partidas" className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl bg-[#14100B]/70 hover:bg-[#1D1B19] border border-[#D6AD55]/35 text-xs font-semibold text-[#F4F0E8] transition disabled:opacity-50">
            <RefreshCw className={`w-3.5 h-3.5 ${matchesLoading ? 'animate-spin' : ''}`} /><span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <MobileTabSelect ariaLabel="Secciones de análisis" value={activeTab} onChange={(v)=>setActiveTab(v as typeof activeTab)} options={[{value:'roles',label:'Líneas & Roles'},{value:'farm',label:'Progresión de Farm'},{value:'trends',label:'Tendencias'},{value:'patterns',label:'Patrones & Progreso'},{value:'matchups',label:'Matchups'},{value:'rankings',label:'Percentil Global'}]} />
      <div className="hidden lg:flex df-tabbar w-fit max-w-full" role="tablist" aria-label="Secciones de análisis">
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
            className="df-btn-gold px-4 py-2"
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
