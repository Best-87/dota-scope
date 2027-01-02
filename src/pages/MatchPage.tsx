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


  const TAB_GUIDE: Record<typeof activeTab, { title: string; how: string; source: string; next: string }> = {
    scoreboard: { title: '1 · Marcador General', how: 'Compara K/D/A, economía, daño, ítems y wards de los 10. Tu fila y el MVP van resaltados; toca un rol para reasignarlo si OpenDota lo infirió mal.', source: 'OpenDota · benchmarks = percentil vs héroe', next: 'Sigue en Fase de Líneas para ver de dónde salió la ventaja.' },
    laning: { title: '2 · Fase de Líneas', how: 'Minuto 10 exacto: oro, XP, nivel y enfrentamiento por carril. Verde/dorado = ventaja de tu equipo; la diferencia, no el total, manda.', source: 'OpenDota parseada · STRATZ posición/línea si cubre la partida', next: 'Cruza con Patrimonio para ver si la ventaja se mantuvo.' },
    gold_xp: { title: '3 · Patrimonio & Oro', how: 'Curvas de ventaja y patrimonio por jugador. Busca el quiebre: el minuto donde la curva cambia de signo o se despega.', source: 'OpenDota radiant_gold_adv / xp_adv por minuto', next: 'El Diagnóstico cruza ese quiebre con objetivos y peleas.' },
    wards: { title: '4 · Mapa de Wards', how: 'Observer = visión, Sentry = true sight. Filtra por equipo y tiempo; una zona sin wards antes de una pelea es una señal, no una prueba.', source: 'OpenDota obs_log / sen_log · solo parseada', next: 'Compara con Mapa de Posición: ¿jugaron donde veían?' },
    position: { title: '5 · Mapa de Posición', how: 'Densidad de presencia por zona. Dorado = mucho tiempo ahí; revisa si tu core farmeó seguro o expuesto.', source: 'OpenDota lane_pos · solo parseada', next: 'Ítems: ¿el timing llegó antes o después del quiebre?' },
    items: { title: '6 · Timings de Ítems', how: 'Cuándo compró cada uno y build final. Un ítem clave 3+ min tarde vs popularidad explica peleas perdidas.', source: 'OpenDota purchase_log + itemPopularity', next: 'Diagnóstico: todo junto, con hechos e hipótesis separados.' },
    autopsy: { title: '7 · Diagnóstico Táctico', how: 'Resumen, quiebre, evidencia, auditoría 1–5, factores y coach. Hecho = dato; hipótesis = lectura. Nunca se mezclan.', source: 'OpenDota + STRATZ + coach BOT AI/Pollinations/Gemini', next: 'Videos & Guías: recursos según las áreas débiles detectadas.' },
    learning: { title: '8 · Videos & Guías IA', how: 'Recursos elegidos por las áreas a mejorar de esta partida, con relevancia y consejo clave. Regenera si cambias de foco.', source: 'Curaduría IA sobre el diagnóstico · YouTube/Liquipedia', next: 'Vuelve al Marcador y verifica el dato que originó cada consejo.' },
  };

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

  if (!matchId || isNaN(matchId)) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-400 mb-4">ID de partida no válido.</p>
        <button
          onClick={() => navigate(-1)}
          className="px-4 py-2 bg-[#D6AD55] rounded-lg text-black text-white font-medium text-sm"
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
        {takeaways.length > 0 && (
          <ul className="space-y-1.5">
            {takeaways.map((t, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-gray-200">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#d6ad55] shrink-0" /><span>{t}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-[11px] text-[#A6A09A] px-1">Fuentes: OpenDota {match.radiant_gold_adv?.length ? '· parseada' : '· sin parsear (N/D declarado)'} · STRATZ posición/línea en vivo o snapshot cuando la partida está cubierta · Coach BOT AI / Pollinations / Gemini en Diagnóstico. Hecho ≠ hipótesis.</p>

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
        { value: 'scoreboard', label: '1 · Marcador General' },
        { value: 'laning', label: '2 · Fase de Líneas' },
        { value: 'gold_xp', label: '3 · Patrimonio & Oro' },
        { value: 'wards', label: '4 · Mapa de Wards' },
        ...(hasPositionData ? [{ value: 'position', label: '5 · Mapa de Posición' }] : []),
        { value: 'items', label: '6 · Timings de Ítems' },
        { value: 'autopsy', label: '7 · Diagnóstico Táctico' },
        { value: 'learning', label: '8 · Videos & Guías IA' },
      ]} />
      <div className="hidden lg:flex items-center gap-2 border-b border-[#D6AD55]/18 pb-3 overflow-x-auto scrollbar-thin">

        <button
          onClick={() => setActiveTab('scoreboard')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'scoreboard'
              ? 'bg-[#D6AD55] text-black border border-[#D6AD55] shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Marcador General</span>
        </button>


        <button
          onClick={() => setActiveTab('laning')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'laning'
              ? 'bg-[#D6AD55] text-black border border-[#D6AD55] shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <Compass className="w-4 h-4 text-[#D6AD55]" />
          <span>Fase de Líneas</span>
        </button>


        <button
          onClick={() => setActiveTab('gold_xp')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'gold_xp'
              ? 'bg-[#D6AD55] text-black border border-[#D6AD55] shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <Coins className="w-4 h-4 text-[#D6AD55]" />
          <span>Patrimonio & Oro</span>
        </button>


        <button
          onClick={() => setActiveTab('wards')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'wards'
              ? 'bg-[#D6AD55] text-black border border-[#D6AD55] shadow'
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
                ? 'bg-[#D6AD55] text-black border border-[#D6AD55] shadow'
                : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
            }`}
          >
            <MapPin className="w-4 h-4 text-[#D6AD55]" />
            <span>Mapa de Posición</span>
          </button>
        )}


        <button
          onClick={() => setActiveTab('items')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'items'
              ? 'bg-[#D6AD55] text-black border border-[#D6AD55] shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Timings de Items</span>
        </button>
      </div>


        <button
          onClick={() => setActiveTab('autopsy')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'autopsy'
              ? 'bg-[#D6AD55] text-black border border-[#D6AD55] shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <Flame className="w-4 h-4 text-[#D6AD55]" />
          <span>Diagnóstico Táctico</span>
        </button>


        <button
          onClick={() => setActiveTab('learning')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition shrink-0 ${
            activeTab === 'learning'
              ? 'bg-[#D6AD55] text-black border border-[#D6AD55] shadow'
              : 'text-gray-400 hover:text-gray-200 hover:bg-slate-900/60'
          }`}
        >
          <PlayCircle className="w-4 h-4 text-[#D6AD55]" />
          <span>Videos & Guías IA</span>
        </button>
      </div>

      <section className="df-card p-3 sm:p-4 border border-[#D6AD55]/25" aria-label="Guía de lectura">
        <div className="flex items-baseline justify-between gap-2 flex-wrap">
          <h2 className="text-sm sm:text-base font-black text-[#D6AD55]">{TAB_GUIDE[activeTab].title}</h2>
          <span className="text-[10px] uppercase tracking-wider text-[#A6A09A]">{TAB_GUIDE[activeTab].source}</span>
        </div>
        <p className="text-xs sm:text-sm text-gray-200 mt-1"><strong className="text-white">Cómo leerlo:</strong> {TAB_GUIDE[activeTab].how}</p>
        <p className="text-[11px] text-[#A6A09A] mt-1">→ {TAB_GUIDE[activeTab].next}</p>
      </section>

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
