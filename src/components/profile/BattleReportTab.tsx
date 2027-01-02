import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CustomSelect } from '../common/CustomSelect';
import {
  Award,
  Clock,
  Flame,
  Shield,
  Swords,
  Trophy,
  TrendingUp,
  MapPin,
  BarChart3,
  Sparkles,
  ExternalLink,
  Skull,
  ArrowUp,
} from 'lucide-react';
import type { HeroConstant, RecentMatch } from '../../api/types';
import {
  formatDuration,
  formatExactDate,
  resolveHeroFullBodyUrl,
  resolveHeroPortraitUrl,
} from '../../utils/formatting';
import {
  calculateMatchStreaks,
  filterMatches,
  getBattleReportHighlights,
  getGeneralStats,
  getHeroStats,
  getLaneStats,
  type MatchModeFilter,
  type MatchRecordEntry,
} from '../../utils/matchAnalytics';
import { pickPeriodWithMatches } from '../../utils/periodFallback';
import { useStratzMatches } from '../../hooks/useStratzMatches';
import { aggregateLanes, aggregatePositions, laneLabel, stratzByMatchId } from '../../utils/stratzSnapshot';

interface BattleReportTabProps {
  accountId?: number;
  matches: RecentMatch[];
  heroes: Record<number, HeroConstant>;
}

type ReportTab = 'hero' | 'role' | 'general' | 'highlights' | 'analysis' | 'summary';
type ReportWindow = 30 | 60 | 90 | 180 | 'all';

const REPORT_TABS: { id: ReportTab; label: string }[] = [
  { id: 'highlights', label: 'HIGHLIGHTS' },
  { id: 'hero', label: 'HERO' },
  { id: 'role', label: 'ROLE' },
  { id: 'general', label: 'GENERAL' },
  { id: 'analysis', label: 'ANALYSIS' },
  { id: 'summary', label: 'SUMMARY' },
];

export default function BattleReportTab({ accountId, matches, heroes }: BattleReportTabProps) {
  const stratz = useStratzMatches(accountId ?? null);
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ReportTab>('highlights');
  // Sin elección manual: 30 días, y si no hay partidas se amplía solo
  // (90/180/todo) para mostrar información en vez de una pantalla vacía.
  const [chosenWindow, setChosenWindow] = useState<ReportWindow | null>(null);
  const autoPeriod = useMemo(() => pickPeriodWithMatches(matches), [matches]);
  const windowDays: ReportWindow = chosenWindow ?? (autoPeriod === null ? 'all' : autoPeriod);
  const autoExpanded = chosenWindow === null && windowDays !== 30;
  const [mode, setMode] = useState<MatchModeFilter>('all');
  const [minHeroGames, setMinHeroGames] = useState<number>(3);

  const filteredMatches = useMemo(
    () => filterMatches(matches, { mode, windowDays }),
    [matches, windowDays, mode]
  );

  const dateRange = useMemo(() => {
    if (filteredMatches.length === 0) return null;
    const sorted = [...filteredMatches].sort((a, b) => a.start_time - b.start_time);
    return {
      start: formatExactDate(sorted[0].start_time),
      end: formatExactDate(sorted[sorted.length - 1].start_time),
    };
  }, [filteredMatches]);

  const stratzReal = useMemo(() => {
    const map = stratzByMatchId(stratz.matches);
    const covered = filteredMatches.filter((m) => map.get(m.match_id)?.position);
    if (!covered.length || !stratz.matches) return null;
    const sample = stratz.matches.filter((m) => filteredMatches.some((f) => f.match_id === m.matchId));
    return { covered: covered.length, total: filteredMatches.length, lanes: aggregateLanes(sample), positions: aggregatePositions(sample) };
  }, [stratz.matches, filteredMatches]);
  const analytics = useMemo(() => {
    if (filteredMatches.length === 0) return null;
    const general = getGeneralStats(filteredMatches);
    const streaks = calculateMatchStreaks(filteredMatches);
    const heroList = getHeroStats(filteredMatches);
    const lanes = getLaneStats(filteredMatches);
    const highlights = getBattleReportHighlights(filteredMatches);
    return { general, streaks, heroList, lanes, highlights };
  }, [filteredMatches]);

  const openMatch = (matchId: number) => navigate(`/match/${matchId}`);

  const renderRecordCard = (
    label: string,
    entry: MatchRecordEntry | null,
    formatter: (v: number) => string = (v) => v.toLocaleString('es-ES')
  ) => {
    if (!entry) {
      return (
        <div className="df-card rounded-xl p-3.5 flex flex-col justify-between min-h-[88px] lg:min-h-[92px]">
          <span className="text-[11px] font-semibold text-[#B3AA9C]">
            {label}
          </span>
          <span className="text-lg font-black font-mono text-slate-600 mt-1">N/D</span>
          <span className="text-[10px] text-slate-600">Sin datos</span>
        </div>
      );
    }
    const heroName = heroes[entry.heroId]?.localized_name ?? `Héroe ${entry.heroId}`;
    const img = resolveHeroPortraitUrl(heroes, entry.heroId);
    return (
      <button
        type="button"
        onClick={() => openMatch(entry.matchId)}
        className="text-left df-card hover:border-[#D6AD55]/55 rounded-xl p-3.5 transition group flex flex-col justify-between min-h-[88px] lg:min-h-[92px]"
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-[11px] font-semibold text-[#E3C078]">
            {label}
          </span>
          <ExternalLink className="w-3 h-3 text-slate-600 group-hover:text-amber-400 transition" />
        </div>
        <div className="text-xl font-black font-mono text-white mt-1">
          {formatter(entry.value)}
        </div>
        <div className="flex items-center gap-2 mt-2">
          {img && (
            <img src={img} alt={heroName} className="w-10 h-10 rounded-md object-cover object-top border border-[#D6AD55]/30 flex-shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-200 truncate">{heroName}</div>
            <div className="text-[10px] font-mono text-slate-500">
              <span className={entry.won ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                {entry.won ? 'Victoria' : 'Derrota'}
              </span>{' '}
              · {formatExactDate(entry.startTime)}
            </div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* Valve-inspired Battle Report Header + Global Filters */}
      <div className="df-hero-banner space-y-4">
        {(() => {
          const topHero = analytics?.heroList?.length
            ? [...analytics.heroList].sort((a, b) => b.games - a.games)[0]
            : null;
          const art = topHero
            ? resolveHeroFullBodyUrl(heroes, topHero.heroId) || resolveHeroPortraitUrl(heroes, topHero.heroId)
            : null;
          return art ? <img src={art} alt="" aria-hidden="true" className="df-banner-art" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null;
        })()}
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="df-page-title">
                Battle Report – {activeTab === 'highlights' ? 'Highlights' : REPORT_TABS.find((t) => t.id === activeTab)?.label}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#D6AD55]/15 text-[#D6AD55] border border-[#D6AD55]/35">
                {filteredMatches.length} partidas
              </span>
            </div>
            <p className="df-page-sub">
              Tus mejores y peores registros del periodo
              {dateRange ? ` · ${dateRange.start} — ${dateRange.end}` : ''}
              {autoExpanded ? ` · Sin partidas en 30 días: mostrando ${windowDays === 'all' ? 'todo el historial' : `los últimos ${windowDays} días`}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <CustomSelect ariaLabel="Modo" value={mode} onChange={(v)=>setMode(v as MatchModeFilter)} options={[{value:'all',label:'Todos'},{value:'ranked',label:'Ranked'},{value:'turbo',label:'Turbo'},{value:'standard',label:'Estándar'}]} className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D6AD55]/35 bg-[#14100B]/70 backdrop-blur text-xs font-semibold text-[#EDE6D6]" />
            <CustomSelect ariaLabel="Periodo" value={windowDays} onChange={(v)=>setChosenWindow(v as ReportWindow)} options={[{value:30,label:'30d'},{value:60,label:'60d'},{value:90,label:'90d'},{value:180,label:'180d'},{value:'all',label:'Todo'}]} className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D6AD55]/35 bg-[#14100B]/70 backdrop-blur text-xs font-semibold text-[#EDE6D6]" />
          </div>
        </div>

        <div className="relative z-10">
          <CustomSelect ariaLabel="Secciones del Battle Report" value={activeTab} onChange={(v)=>setActiveTab(v as ReportTab)} options={REPORT_TABS.map((tab)=>({value:tab.id,label:tab.label}))} className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[#D6AD55]/35 bg-[#14100B]/70 backdrop-blur text-sm font-semibold text-[#EDE6D6] shadow-sm" />
        </div>
      </div>

      {!analytics ? (
        <div className="df-card rounded-2xl p-8 text-center text-sm text-[#A6A09A]">
          No hay partidas registradas para este filtro en el historial cargado.
        </div>
      ) : (
        <>
          {/* ================= 1. HIGHLIGHTS (DEFAULT) ================= */}
          {activeTab === 'highlights' && (
            <div className="space-y-5">
              {/* Fila KPI de la referencia: corta / larga / promedio / rachas */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
                {renderRecordCard('Partida más corta', analytics.highlights.shortestMatch, formatDuration)}
                {renderRecordCard('Partida más larga', analytics.highlights.longestMatch, formatDuration)}
                <div className="df-card rounded-xl p-3.5 flex flex-col justify-between min-h-[88px] lg:min-h-[92px]">
                  <span className="text-[11px] font-semibold text-[#B3AA9C]">Duración promedio</span>
                  <div className="flex items-center gap-2 mt-1">
                    <Clock className="w-6 h-6 text-[#D6AD55]" aria-hidden="true" />
                    <span className="text-xl font-black font-mono text-white">
                      {formatDuration(analytics.highlights.avgDuration)}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-[#A6A09A]">
                    {analytics.highlights.totalMatches} partidas
                  </span>
                </div>
                <div className="df-card rounded-xl p-3.5 flex flex-col justify-between min-h-[88px] lg:min-h-[92px]">
                  <span className="text-[11px] font-semibold text-[#B3AA9C]">Mejor racha</span>
                  <div className="flex items-center gap-2 mt-1">
                    <Trophy className="w-6 h-6 text-[#D6AD55]" aria-hidden="true" />
                    <span className="text-xl font-black font-mono text-white">
                      {analytics.highlights.bestWinStreak}V
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400">Victorias seguidas</span>
                </div>
                <div className="df-card rounded-xl p-3.5 flex flex-col justify-between min-h-[88px] lg:min-h-[92px] col-span-2 md:col-span-1">
                  <span className="text-[11px] font-semibold text-[#B3AA9C]">Peor racha</span>
                  <div className="flex items-center gap-2 mt-1">
                    <Skull className="w-6 h-6 text-rose-400" aria-hidden="true" />
                    <span className="text-xl font-black font-mono text-white">
                      {analytics.highlights.worstLossStreak}D
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-rose-400">Derrotas seguidas</span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* BLOQUE B — RADIANT VS DIRE */}
                <div className="df-card rounded-2xl p-4 space-y-3 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="df-section-title text-[15px]">
                      Radiant vs Dire
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      Dif: {analytics.highlights.sideDiffPct >= 0 ? '+' : ''}
                      {analytics.highlights.sideDiffPct}%
                    </span>
                  </div>

                  <div className="flex items-center justify-around gap-4 py-2">
                    {/* Donut SVG */}
                    <div className="relative w-28 h-28 lg:w-32 lg:h-32 flex-shrink-0">
                      <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
                        <circle
                          cx="18"
                          cy="18"
                          r="14"
                          fill="none"
                          stroke="#ef4444"
                          strokeWidth="4.5"
                        />
                        <circle
                          cx="18"
                          cy="18"
                          r="14"
                          fill="none"
                          stroke="#10b981"
                          strokeWidth="4.5"
                          strokeDasharray={`${
                            analytics.highlights.totalMatches > 0
                              ? (analytics.highlights.radiant.total /
                                  analytics.highlights.totalMatches) *
                                87.96
                              : 44
                          } 87.96`}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-lg font-black text-white font-mono">
                          {analytics.general.winrate}%
                        </span>
                        <span className="text-[9px] text-slate-400 uppercase">WR Global</span>
                      </div>
                    </div>

                    <div className="space-y-2.5 flex-1 text-xs font-mono">
                      <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-2.5">
                        <div className="flex justify-between font-bold text-emerald-300">
                          <span className="inline-flex items-center gap-1"><ArrowUp className="w-3.5 h-3.5" /> Radiant</span>
                          <span>{analytics.highlights.radiant.winrate}%</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {analytics.highlights.radiant.wins}V - {analytics.highlights.radiant.losses}D
                        </div>
                      </div>
                      <div className="bg-rose-500/10 border border-rose-500/25 rounded-xl p-2.5">
                        <div className="flex justify-between font-bold text-rose-300">
                          <span className="inline-flex items-center gap-1"><Skull className="w-3.5 h-3.5" /> Dire</span>
                          <span>{analytics.highlights.dire.winrate}%</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {analytics.highlights.dire.wins}V - {analytics.highlights.dire.losses}D
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* BLOQUE C — ROLES JUGADOS */}
                <div className="df-card rounded-2xl p-4 space-y-3">
                  <h3 className="df-section-title text-[15px]">Líneas jugadas</h3>
                  {analytics.highlights.lanes.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      Sin datos de línea fiables en estas partidas.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {analytics.highlights.lanes.map((lane) => {
                        const pct = Math.round(
                          (lane.games / analytics.highlights.totalMatches) * 100
                        );
                        return (
                          <div key={lane.laneRole} className="space-y-1">
                            <div className="flex justify-between text-xs font-mono">
                              <span className="text-slate-200 font-semibold">{lane.label}</span>
                              <span className="text-slate-400">
                                {lane.wins}V-{lane.losses}D ({pct}%) ·{' '}
                                <strong
                                  className={lane.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'}
                                >
                                  {lane.winrate}%
                                </strong>
                              </span>
                            </div>
                            <div className="h-2.5 rounded-sm bg-[#241d15] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  'bg-[#5B8DD9]'
                                }`}
                                style={{ width: `${Math.max(6, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* BLOQUE D — GAME RECORDS */}
              <div className="df-card rounded-2xl p-4 space-y-3">
                <div className="df-section-title text-[15px] flex items-center gap-2">
                  <Trophy className="w-4 h-4" /> Game Records
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <div className="bg-[#0d0b09] border border-[#D6AD55]/18 rounded-xl p-3">
                    <div className="text-[10px] text-slate-500 uppercase">Partidas</div>
                    <div className="text-xl font-black font-mono text-white mt-0.5">
                      {analytics.highlights.totalMatches}
                    </div>
                  </div>
                  <div className="bg-[#0d0b09] border border-[#D6AD55]/18 rounded-xl p-3">
                    <div className="text-[10px] text-slate-500 uppercase">Héroes Usados</div>
                    <div className="text-xl font-black font-mono text-[#E3C078] mt-0.5">
                      {analytics.highlights.uniqueHeroes}
                    </div>
                  </div>
                  <div className="bg-[#0d0b09] border border-[#D6AD55]/18 rounded-xl p-3">
                    <div className="text-[10px] text-slate-500 uppercase">Mejor Racha</div>
                    <div className="text-xl font-black font-mono text-emerald-400 mt-0.5">
                      {analytics.highlights.bestWinStreak}
                    </div>
                  </div>
                  <div className="bg-[#0d0b09] border border-[#D6AD55]/18 rounded-xl p-3">
                    <div className="text-[10px] text-slate-500 uppercase">Peor Racha</div>
                    <div className="text-xl font-black font-mono text-rose-400 mt-0.5">
                      {analytics.highlights.worstLossStreak}
                    </div>
                  </div>
                  <div className="bg-[#0d0b09] border border-[#D6AD55]/18 rounded-xl p-3">
                    <div className="text-[10px] text-slate-500 uppercase">Mejor Línea</div>
                    <div className="text-sm font-black text-amber-300 mt-1 truncate">
                      {analytics.highlights.bestLane
                        ? `${analytics.highlights.bestLane.label} (${analytics.highlights.bestLane.winrate}%)`
                        : 'N/D'}
                    </div>
                  </div>
                </div>
              </div>

              {/* BLOQUE E — HERO RECORDS */}
              <div className="df-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="df-section-title text-[15px] flex items-center gap-2">
                    <Swords className="w-4 h-4" /> Hero Records (Máximos en 1 Partida)
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Pulsa una tarjeta para abrir la partida
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {renderRecordCard('Máx. Daño a Héroes', analytics.highlights.records.maxHeroDamage)}
                  {renderRecordCard('Máx. Curación', analytics.highlights.records.maxHeroHealing)}
                  {renderRecordCard('Máx. Kills', analytics.highlights.records.maxKills)}
                  {renderRecordCard('Mayor GPM', analytics.highlights.records.maxGpm)}
                  {renderRecordCard('Mayor XPM', analytics.highlights.records.maxXpm)}
                  {renderRecordCard('Máx. Muertes', analytics.highlights.records.maxDeaths)}
                  {renderRecordCard('Máx. Last Hits', analytics.highlights.records.maxLastHits)}
                  {renderRecordCard('Máx. Asistencias', analytics.highlights.records.maxAssists)}
                </div>
              </div>

              {/* BLOQUE F — MAP OBJECTIVES */}
              <div className="df-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="df-section-title text-[15px] flex items-center gap-2">
                    <MapPin className="w-4 h-4" /> Map Objectives
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Las métricas de wards/Roshan/runas requieren partidas parseadas (N/D en historial rápido)
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {renderRecordCard('Máx. Daño a Torres', analytics.highlights.records.maxTowerDamage)}
                  {['Roshan', 'Campamentos', 'Observer Wards', 'Sentry Wards', 'Runas'].map((m) => (
                    <div
                      key={m}
                      className="df-card rounded-xl p-3.5 flex flex-col justify-between min-h-[88px] lg:min-h-[92px]"
                    >
                      <span className="text-[11px] font-semibold text-[#B3AA9C]">
                        {m}
                      </span>
                      <span className="text-lg font-black font-mono text-slate-600 mt-1">N/D</span>
                      <span className="text-[10px] text-slate-600">Requiere parseo</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================= 2. HERO ================= */}
          {activeTab === 'hero' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2 df-card rounded-2xl p-4">
                <span className="text-sm font-black text-white">Rendimiento por Héroe en el Periodo</span>
                <label className="flex items-center gap-2 text-xs text-slate-400 font-mono">
                  Mín. partidas:
                  <CustomSelect value={minHeroGames} onChange={(v) => setMinHeroGames(Number(v))} options={[...[1, 2, 3, 5, 10].map((n) => ({ value: n, label: `${n}+` }))]} className="bg-[#090b10] border border-white/10 rounded-lg px-2 py-1 text-white" />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 lg:gap-3">
                {analytics.heroList
                  .filter((h) => h.games >= minHeroGames)
                  .sort((a, b) => b.games - a.games || b.winrate - a.winrate)
                  .map((h) => {
                    const img = resolveHeroPortraitUrl(heroes, h.heroId);
                    const name = heroes[h.heroId]?.localized_name ?? `Héroe ${h.heroId}`;
                    return (
                      <div
                        key={h.heroId}
                        className="flex items-center gap-2 lg:gap-3 df-card rounded-lg px-2 py-1.5 lg:p-3.5"
                      >
                        {img && (
                          <img src={img} alt={name} className="w-10 h-7 lg:w-14 lg:h-9 rounded-lg object-cover shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] lg:text-sm leading-tight font-bold text-white truncate">{name}</div>
                          <div className="text-xs font-mono text-slate-400 leading-tight">
                            {h.games}P · {h.wins}V-{h.losses}D · KDA {h.kda}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 leading-tight">
                            GPM {h.avgGpm ?? 'N/D'} · XPM {h.avgXpm ?? 'N/D'}
                          </div>
                        </div>
                        <div
                          className={`text-base font-black font-mono ${
                            h.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {h.winrate}%
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* ================= 3. ROLE ================= */}
          {activeTab === 'role' && (
            <div className="df-card rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-black text-white uppercase tracking-wider">
                Comparativa por Línea / Rol
              </h3>
              {stratzReal ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-[#A6A09A]">Posición y línea reales STRATZ {stratz.live ? 'en vivo' : '(snapshot fechado)'} en {stratzReal.covered} de {stratzReal.total} partidas; reemplaza la inferencia OpenDota en esas partidas.</p>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {stratzReal.positions.map((x) => (<span key={x.position} className="px-2 py-1 rounded-full bg-[#D6AD55]/12 border border-[#D6AD55]/30 text-[#ECCA7D]">Pos {x.position}: {x.wins}V–{x.games-x.wins}D · {x.winrate}%</span>))}
                    {stratzReal.lanes.map((x) => (<span key={x.lane} className="px-2 py-1 rounded-full bg-white/[0.06] border border-white/10 text-slate-300">Línea {laneLabel(x.lane)}: {x.wins}V–{x.games-x.wins}D</span>))}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-[#A6A09A]">Líneas inferidas de OpenDota. Pega tu token STRATZ en Más para posición real.</p>
              )}
              {analytics.lanes.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No hay datos de línea disponibles en estas partidas.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {analytics.lanes.map((lane) => (
                    <div
                      key={lane.laneRole}
                      className="bg-[#0d0b09] border border-[#D6AD55]/18 rounded-xl p-4 space-y-2"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-white">{lane.label}</span>
                        <span
                          className={`text-sm font-black font-mono ${
                            lane.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {lane.winrate}% WR
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-400">
                        {lane.games} partidas · {lane.wins}V - {lane.losses}D
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= 4. GENERAL ================= */}
          {activeTab === 'general' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="df-card rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">Partidas</div>
                <div className="text-2xl font-black font-mono text-white mt-1">
                  {analytics.general.total}
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  {analytics.general.wins}V · {analytics.general.losses}D
                </div>
              </div>
              <div className="df-card rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">Winrate</div>
                <div
                  className={`text-2xl font-black font-mono mt-1 ${
                    analytics.general.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {analytics.general.winrate}%
                </div>
              </div>
              <div className="df-card rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">KDA Medio</div>
                <div className="text-2xl font-black font-mono text-[#E3C078] mt-1">
                  {analytics.general.avgKda}
                </div>
              </div>
              <div className="df-card rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">GPM Medio</div>
                <div className="text-2xl font-black font-mono text-amber-300 mt-1">
                  {analytics.general.avgGpm ?? 'N/D'}
                </div>
              </div>
              <div className="df-card rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">XPM Medio</div>
                <div className="text-2xl font-black font-mono text-[#E3C078] mt-1">
                  {analytics.general.avgXpm ?? 'N/D'}
                </div>
              </div>
              <div className="df-card rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">Duración Media</div>
                <div className="text-2xl font-black font-mono text-white mt-1">
                  {formatDuration(analytics.general.avgDuration)}
                </div>
              </div>
            </div>
          )}

          {/* ================= 5. ANALYSIS ================= */}
          {activeTab === 'analysis' && (
            <div className="df-card rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-white">
                <BarChart3 className="w-4 h-4 text-red-400" />
                Diagnóstico Profundo
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Para ver los gráficos avanzados de <strong>RoleAnalysis</strong>,{' '}
                <strong>FarmAnalysis</strong>, <strong>TrendsChart</strong>,{' '}
                <strong>MultiMatchPatterns</strong>, <strong>MatchupStats</strong> y{' '}
                <strong>RankComparison</strong> sin duplicar componentes, utiliza la pestaña{' '}
                <strong className="text-white">Análisis Pro</strong> del Perfil.
              </p>
            </div>
          )}

          {/* ================= 6. SUMMARY ================= */}
          {activeTab === 'summary' && (
            <div className="df-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-black text-amber-300">
                <Sparkles className="w-4 h-4" /> Resumen del Periodo
              </div>
              {analytics.general.total < 5 ? (
                <p className="text-xs text-slate-400">
                  Muestra insuficiente ({analytics.general.total} partidas). Se necesitan al menos 5 partidas para extraer conclusiones fiables.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-[#0d0b09] border border-[#D6AD55]/18 rounded-xl p-4 space-y-1">
                    <div className="text-emerald-400 font-bold uppercase">Principal Fortaleza</div>
                    <p className="text-slate-300">
                      {analytics.highlights.bestLane
                        ? `Tu mejor rendimiento está en ${analytics.highlights.bestLane.label} con ${analytics.highlights.bestLane.winrate}% WR en ${analytics.highlights.bestLane.games} partidas.`
                        : `Winrate global del ${analytics.general.winrate}% con KDA medio de ${analytics.general.avgKda}.`}
                    </p>
                  </div>
                  <div className="bg-[#0d0b09] border border-[#D6AD55]/18 rounded-xl p-4 space-y-1">
                    <div className="text-amber-400 font-bold uppercase">Tendencia y Bando</div>
                    <p className="text-slate-300">
                      Mejor racha: {analytics.highlights.bestWinStreak}V · Peor racha:{' '}
                      {analytics.highlights.worstLossStreak}D · Radiant{' '}
                      {analytics.highlights.radiant.winrate}% vs Dire{' '}
                      {analytics.highlights.dire.winrate}%.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
