import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Activity,
  TrendingUp,
  Eye,
  ShoppingBag,
  AlertCircle,
  Sparkles,
  CheckCircle2,
  Flame,
  PlayCircle,
  Coins,
  Compass,
  MapPin,
  Database,
  RefreshCw,
  Share2,
  Trophy,
} from 'lucide-react';
import { useMatchDetail } from '../hooks/useMatchDetail';
import { MobileTabSelect } from '../components/common/CustomSelect';
import MatchDetailComponent from '../components/match/MatchDetail';
import GoldXpGraph from '../components/match/GoldXpGraph';
import WardMap from '../components/match/WardMap';
import PositionHeatmap from '../components/match/PositionHeatmap';
import ItemTimeline from '../components/match/ItemTimeline';
import MatchAutopsy from '../components/match/MatchAutopsy';
import ResourceRecommender from '../components/match/ResourceRecommender';
import LaningSection from '../components/match/LaningSection';
import Loading from '../components/common/Loading';
import { usePlayerContext } from '../context/PlayerContext';
import { useConstants } from '../hooks/useConstants';
import { analyzeMatchLoss } from '../utils/matchAutopsy';
import { formatDuration, formatMatchDateTime, formatTimeAgo, getGameModeName, isRadiant } from '../utils/formatting';
import HeroIcon from '../components/common/HeroIcon';
import {
  clearManualRoleOverrides,
  loadManualRoleOverrides,
  saveManualRoleOverrides,
  setPlayerManualPosition,
  type DotaPosition,
  type TeamRoleOverrides,
} from '../utils/positionDetector';

export const MatchPage: React.FC = () => {
  const { matchId: routeMatchId } = useParams<{ matchId: string }>();
  const navigate = useNavigate();
  const { accountId } = usePlayerContext();
  const { heroes } = useConstants();

  const matchId = routeMatchId ? Number(routeMatchId) : null;
  const {
    match,
    loading,
    error,
    requestParse,
    parseRequested,
    isParsing,
    parseElapsedSeconds,
    parseJobStatus,
    parseError,
    refetch,
    cacheSource,
    cachedAt,
  } = useMatchDetail(matchId);

  const [roleOverrides, setRoleOverrides] = useState<TeamRoleOverrides>(() =>
    loadManualRoleOverrides(matchId)
  );

  React.useEffect(() => {
    setRoleOverrides(loadManualRoleOverrides(matchId));
  }, [matchId]);

  const handleChangePlayerRole = React.useCallback(
    (teamIsRadiant: boolean, playerSlot: number, newPos: DotaPosition) => {
      if (!match?.players || !matchId) return;
      const teamPlayers = match.players.filter((p) => isRadiant(p.player_slot) === teamIsRadiant);
      setRoleOverrides((prev) => {
        const teamKey = teamIsRadiant ? 'radiant' : 'dire';
        const updatedTeam = setPlayerManualPosition(teamPlayers, prev[teamKey], playerSlot, newPos);
        const next: TeamRoleOverrides = { ...prev, [teamKey]: updatedTeam };
        saveManualRoleOverrides(matchId, next);
        return next;
      });
    },
    [match?.players, matchId]
  );

  const handleResetRoles = React.useCallback(
    (teamIsRadiant?: boolean) => {
      if (!matchId) return;
      if (teamIsRadiant === undefined) {
        clearManualRoleOverrides(matchId);
        setRoleOverrides({});
        return;
      }
      setRoleOverrides((prev) => {
        const next: TeamRoleOverrides = { ...prev };
        if (teamIsRadiant) delete next.radiant;
        else delete next.dire;
        saveManualRoleOverrides(matchId, next);
        return next;
      });
    },
    [matchId]
  );

  const [activeTab, setActiveTab] = useState<
    'autopsy' | 'laning' | 'learning' | 'scoreboard' | 'gold_xp' | 'wards' | 'position' | 'items'
  >('scoreboard');

  const heroNameMap = useMemo(() => {
    const m: Record<number, string> = {};
    if (heroes) {
      Object.values(heroes).forEach((h) => {
        m[h.id] = h.localized_name;
      });
    }
    return m;
  }, [heroes]);

  const matchAutopsy = useMemo(() => {
    if (!match) return null;
    const focusP = match.players?.find((p) => accountId && p.account_id === accountId);
    const targetRad = focusP ? isRadiant(focusP.player_slot) : !match.radiant_win;
    const teamOverrides = targetRad ? roleOverrides.radiant : roleOverrides.dire;
    return analyzeMatchLoss(match, accountId, teamOverrides);
  }, [match, accountId, roleOverrides]);

  const hasPositionData = useMemo(() => {
    if (!match) return false;
    const isParsed = typeof match.version === 'number' && match.version > 0;
    return Boolean(
      isParsed &&
        match.players?.some((p) => p.lane_pos && Object.keys(p.lane_pos).length > 0)
    );
  }, [match]);

  const focusPlayer = match?.players?.find((pl) => accountId && pl.account_id === accountId);
  const focusIsRadiant = focusPlayer ? isRadiant(focusPlayer.player_slot) : match?.radiant_win;
  const focusWon = match ? focusIsRadiant === match.radiant_win : false;
  const takeaways = (matchAutopsy?.executiveSummary ?? []).slice(0, 3);
  const kpis = focusPlayer ? [
    { label: 'K / D / A', value: `${focusPlayer.kills} / ${focusPlayer.deaths} / ${focusPlayer.assists}` },
    { label: 'GPM', value: String(focusPlayer.gold_per_min ?? '—') },
    { label: 'XPM', value: String(focusPlayer.xp_per_min ?? '—') },
    { label: 'Last hits', value: String(focusPlayer.last_hits ?? '—') },
    { label: 'Patrimonio', value: focusPlayer.net_worth ? `${(focusPlayer.net_worth/1000).toFixed(1)}k` : '—' },
    { label: 'Daño héroes', value: focusPlayer.hero_damage ? `${(focusPlayer.hero_damage/1000).toFixed(1)}k` : '—' },
  ] : [];

  const mvp = match?.players?.length ? [...match.players].sort((a,b)=>((b.kills+b.assists)/(b.deaths+1))-((a.kills+a.assists)/(a.deaths+1)))[0] : null;
  const shareMatch = async () => {
    const text = `DotaScope · ${focusWon?'Victoria':'Derrota'} ${match?.radiant_score}-${match?.dire_score} · Partida ${matchId}`;
    try { if (navigator.share) await navigator.share({title:'DotaScope',text,url:window.location.href}); else await navigator.clipboard.writeText(`${text} ${window.location.href}`); } catch {}
  };
  if (!matchId || isNaN(matchId)) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-400 mb-4">ID de partida no válido.</p>
        <button
          onClick={() => navigate(-1)}
          className="px-4 py-2 bg-red-600 rounded-lg text-white font-medium text-sm"
        >
          Volver
        </button>
      </div>
    );
  }

  if (loading) {
    return <Loading message="Cargando telemetría de la partida..." size="lg" />;
  }

  if (error || !match) {
    return (
      <div className="text-center py-20 space-y-4">
        <AlertCircle className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-xl font-bold text-white">No se pudo cargar la partida</h2>
        <p className="text-gray-400 text-sm max-w-md mx-auto">
          {error?.message || 'Es posible que la partida sea muy antigua o el ID no exista.'}
        </p>
        <button
          onClick={() => navigate(-1)}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm font-semibold transition"
        >
          Volver atrás
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Cache origin status (only when serving a saved copy) */}
      <div className="flex items-center justify-end flex-wrap gap-2 empty:hidden">

        {cacheSource && cacheSource !== 'network' && (
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-lg border ${
                cacheSource === 'offline_fallback'
                  ? 'bg-amber-950/40 text-amber-300 border-amber-500/40'
                  : 'bg-slate-900/90 text-slate-300 border-slate-700'
              }`}
            >
              <Database className="w-3 h-3" />
              {cacheSource === 'offline_fallback'
                ? `Modo offline · copia guardada ${cachedAt ? formatTimeAgo(cachedAt) : ''}`
                : `Caché ${cacheSource === 'indexeddb' ? 'IndexedDB' : 'local'} · ${cachedAt ? formatTimeAgo(cachedAt) : 'guardada'}`}
            </span>
            <button
              type="button"
              onClick={() => refetch()}
              title="Consultar versión fresca en OpenDota"
              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-gray-300 hover:text-white transition"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Refrescar</span>
            </button>
          </div>
        )}
      </div>

      {/* ── Resumen: resultado primero, detalle después ── */}
      <section className="df-card p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-3 sm:gap-4">
          {focusPlayer && <HeroIcon heroId={focusPlayer.hero_id} size="lg" />}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-lg sm:text-2xl font-black tracking-tight ${focusWon ? 'text-emerald-400' : 'text-rose-400'}`}>{focusWon ? 'Victoria' : 'Derrota'}</span>
              <span className="text-base sm:text-xl font-black text-white font-mono">{match.radiant_score} — {match.dire_score}</span>
              <span className="text-xs text-gray-400 font-mono">{formatDuration(match.duration)}</span>
            </div>
            <p className="text-xs text-gray-400 truncate mt-0.5">
              {focusPlayer ? `${heroNameMap[focusPlayer.hero_id] ?? 'Héroe'} · ` : ''}{getGameModeName(match.game_mode)} · {formatMatchDateTime(match.start_time)}
            </p>
          </div>
        </div>
        {kpis.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {kpis.map((k) => (
              <div key={k.label} className="rounded-xl bg-black/30 border border-[#d6ad55]/20 px-2 py-2 text-center">
                <div className="text-sm sm:text-base font-black text-white font-mono truncate">{k.value}</div>
                <div className="text-[10px] uppercase tracking-wider text-[#d6ad55]">{k.label}</div>
              </div>
            ))}
          </div>
        )}
        {takeaways.length > 0 && (<>
          <h2 className="text-base font-black text-[#e8c15a]">{focusWon ? 'Por qué ganaste' : 'Por qué perdiste'}</h2>
          <ul className="space-y-1.5">
            {takeaways.map((t, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-gray-200">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#d6ad55] shrink-0" /><span>{t}</span>
              </li>
            ))}
          </ul></>
        )}
        {match.radiant_gold_adv && match.radiant_gold_adv.length>1 && (
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#d6ad55] mb-1">Ventaja de oro Radiant</div>
            <svg viewBox="0 0 100 24" className="w-full h-14" preserveAspectRatio="none" aria-label="Gráfico de ventaja de oro">
              <polyline fill="none" stroke="#d6ad55" strokeWidth="1.5" points={match.radiant_gold_adv.map((v,i)=>`${(i/(match.radiant_gold_adv!.length-1))*100},${12-Math.max(-11,Math.min(11,v/2000))}`).join(' ')} />
            </svg>
          </div>
        )}
        {mvp && (
          <div className="flex items-center gap-3 rounded-xl bg-black/30 border border-[#d6ad55]/30 px-3 py-2">
            <Trophy className="w-5 h-5 text-[#e8c15a]" /><HeroIcon heroId={mvp.hero_id} size="sm" />
            <div className="text-sm"><b className="text-[#e8c15a]">MVP</b> <span className="text-white font-bold">{mvp.personaname || heroNameMap[mvp.hero_id] || 'Jugador'}</span> <span className="text-gray-400">· {heroNameMap[mvp.hero_id] ?? ''} · K/D/A {mvp.kills}/{mvp.deaths}/{mvp.assists}</span></div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {([['scoreboard','Detalles · Equipos'],['items','Build'],['autopsy','Impacto'],['gold_xp','Gráfico']] as const).map(([v,l])=>(
            <button key={v} onClick={()=>setActiveTab(v)} className="px-3 py-2 rounded-full text-xs font-bold border border-[#d6ad55]/40 text-[#e8c15a] bg-black/30">{l}</button>
          ))}
          <button onClick={shareMatch} className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold bg-[#d6ad55] text-black"><Share2 className="w-3.5 h-3.5" />Compartir</button>
        </div>
      </section>

      {/* ── Parse Banner (visible en todas las tabs si la partida no está parseada) ── */}
      {!match.radiant_gold_adv || match.radiant_gold_adv.length === 0 ? (
        parseRequested ? (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-emerald-300 text-sm">
            <div className="flex items-start sm:items-center gap-3">
              <Sparkles className="w-4 h-4 flex-shrink-0 text-emerald-400 animate-spin mt-0.5 sm:mt-0" />
              <div>
                <div className="font-semibold text-white flex items-center gap-2 flex-wrap">
                  <span>Procesando repetición en OpenDota</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono">
                    {Math.floor(parseElapsedSeconds / 60)}:
                    {(parseElapsedSeconds % 60).toString().padStart(2, '0')} transcurrido
                  </span>
                </div>
                <div className="text-xs text-emerald-300/80 mt-0.5">
                  {parseJobStatus || 'En cola de descarga y análisis de Valve.'}{' '}
                  Tiempo estimado: <strong>1 a 3 minutos</strong>.
                </div>
              </div>
            </div>
            <div className="text-[11px] font-mono text-emerald-400/70 sm:text-right shrink-0">
              Notificación automática al finalizar
            </div>
          </div>
        ) : null
      ) : null}

      {/* Navigation Tabs */}
      <MobileTabSelect ariaLabel="Sección de la partida" value={activeTab} onChange={(v) => setActiveTab(v as typeof activeTab)} options={[
        { value: 'autopsy', label: 'Diagnóstico Táctico' },
        { value: 'laning', label: 'Fase de Líneas' },
        { value: 'learning', label: 'Videos & Guías IA' },
        { value: 'scoreboard', label: 'Marcador General' },
        { value: 'gold_xp', label: 'Patrimonio & Oro' },
        { value: 'wards', label: 'Mapa de Wards' },
        ...(hasPositionData ? [{ value: 'position', label: 'Mapa de Posición' }] : []),
        { value: 'items', label: 'Timings de Items' },
      ]} />
      <div className="hidden lg:flex items-center gap-2 border-b border-[#D6AD55]/18 pb-3 overflow-x-auto scrollbar-thin">
        <button
          onClick={() => setActiveTab('autopsy')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'autopsy'
              ? 'bg-rose-600/20 text-rose-400 border border-rose-500/30 shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <Flame className="w-4 h-4 text-rose-500 animate-pulse" />
          <span>Diagnóstico Táctico</span>
        </button>

        <button
          onClick={() => setActiveTab('laning')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'laning'
              ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <Compass className="w-4 h-4 text-emerald-400" />
          <span>Fase de Líneas</span>
        </button>

        <button
          onClick={() => setActiveTab('learning')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'learning'
              ? 'bg-red-600/20 text-red-400 border border-red-500/30 shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <PlayCircle className="w-4 h-4 text-red-400" />
          <span>Videos & Guías IA</span>
        </button>

        <button
          onClick={() => setActiveTab('scoreboard')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'scoreboard'
              ? 'bg-red-600/20 text-red-400 border border-red-500/30'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Marcador General</span>
        </button>

        <button
          onClick={() => setActiveTab('gold_xp')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'gold_xp'
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <Coins className="w-4 h-4 text-amber-400" />
          <span>Patrimonio & Oro</span>
        </button>

        <button
          onClick={() => setActiveTab('wards')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'wards'
              ? 'bg-red-600/20 text-red-400 border border-red-500/30'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>Mapa de Wards</span>
        </button>

        {hasPositionData && (
          <button
            onClick={() => setActiveTab('position')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
              activeTab === 'position'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow'
                : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
            }`}
          >
            <MapPin className="w-4 h-4 text-sky-400" />
            <span>Mapa de Posición</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab('items')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'items'
              ? 'bg-red-600/20 text-red-400 border border-red-500/30'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Timings de Items</span>
        </button>
      </div>

      {/* Tab Contents */}
      {activeTab === 'autopsy' && (
        <MatchAutopsy
          match={match}
          focusAccountId={accountId}
          onSelectTab={setActiveTab}
          roleOverrides={roleOverrides}
          onChangePlayerRole={handleChangePlayerRole}
          onResetRoles={handleResetRoles}
        />
      )}

      {activeTab === 'laning' && (
        <LaningSection
          match={match}
          focusAccountId={accountId}
          onRequestParse={requestParse}
          parseRequested={parseRequested}
          roleOverrides={roleOverrides}
        />
      )}

      {activeTab === 'learning' && matchAutopsy && (
        <ResourceRecommender
          match={match}
          autopsy={matchAutopsy}
          heroNames={heroNameMap}
        />
      )}

      {activeTab === 'scoreboard' && (
        <MatchDetailComponent
          match={match}
          onRequestParse={requestParse}
          parseRequested={parseRequested}
          isParsing={isParsing}
          parseElapsedSeconds={parseElapsedSeconds}
          parseJobStatus={parseJobStatus}
          roleOverrides={roleOverrides}
          onChangePlayerRole={handleChangePlayerRole}
        />
      )}

      {activeTab === 'gold_xp' && (
        <GoldXpGraph match={match} focusAccountId={accountId} />
      )}

      {activeTab === 'wards' && <WardMap match={match} />}

      {activeTab === 'position' && (
        <PositionHeatmap match={match} focusAccountId={accountId} />
      )}

      {activeTab === 'items' && (
        <ItemTimeline
          match={match}
          focusAccountId={accountId}
          roleOverrides={roleOverrides}
        />
      )}
    </div>
  );
};

export default MatchPage;
