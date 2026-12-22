import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

interface BattleReportTabProps {
  matches: RecentMatch[];
  heroes: Record<number, HeroConstant>;
}

type ReportTab = 'hero' | 'role' | 'general' | 'highlights' | 'analysis' | 'summary';
type ReportWindow = 30 | 60 | 90 | 'all';

const REPORT_TABS: { id: ReportTab; label: string }[] = [
  { id: 'hero', label: 'HERO' },
  { id: 'role', label: 'ROLE' },
  { id: 'general', label: 'GENERAL' },
  { id: 'highlights', label: 'HIGHLIGHTS' },
  { id: 'analysis', label: 'ANALYSIS' },
  { id: 'summary', label: 'SUMMARY' },
];

export default function BattleReportTab({ matches, heroes }: BattleReportTabProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ReportTab>('highlights');
  const [windowDays, setWindowDays] = useState<ReportWindow>(30);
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
        <div className="bg-[#0e1118] border border-white/[0.06] rounded-xl p-3 flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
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
        className="text-left bg-[#0e1118] hover:bg-[#141925] border border-white/[0.07] hover:border-amber-500/40 rounded-xl p-3 transition group flex flex-col justify-between"
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400/90">
            {label}
          </span>
          <ExternalLink className="w-3 h-3 text-slate-600 group-hover:text-amber-400 transition" />
        </div>
        <div className="text-xl font-black font-mono text-white mt-1">
          {formatter(entry.value)}
        </div>
        <div className="flex items-center gap-2 mt-2">
          {img && (
            <img src={img} alt={heroName} className="w-7 h-4 rounded object-cover flex-shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-200 truncate">{heroName}</div>
            <div className="text-[10px] font-mono text-slate-500">
              <span className={entry.won ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                {entry.won ? 'V' : 'D'}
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
      <div className="bg-gradient-to-r from-[#171311] via-[#1c1612] to-[#12141c] border border-amber-500/30 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <Award className="w-5 h-5 text-amber-400" />
              <h2 className="text-xl font-black tracking-wide text-amber-100 uppercase">
                Battle Report
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">
                {filteredMatches.length} partidas
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              {dateRange
                ? `Periodo: ${dateRange.start} — ${dateRange.end}`
                : 'Sin partidas en el periodo seleccionado'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-0.5 bg-[#090b10] p-1 rounded-xl border border-white/[0.08]">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'ranked', label: 'Ranked' },
                  { id: 'turbo', label: 'Turbo' },
                  { id: 'standard', label: 'Estándar' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    mode === m.id
                      ? 'bg-sky-500 text-slate-950 font-black shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 bg-[#090b10] p-1 rounded-xl border border-white/[0.08]">
              {(
                [
                  { id: 30, label: '30d' },
                  { id: 60, label: '60d' },
                  { id: 90, label: '90d' },
                  { id: 'all', label: 'Todo' },
                ] as const
              ).map((w) => (
                <button
                  key={String(w.id)}
                  type="button"
                  onClick={() => setWindowDays(w.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    windowDays === w.id
                      ? 'bg-amber-500 text-slate-950 font-black shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 6-Tab Valve Navigation */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 border-t border-white/[0.08] pt-3">
          {REPORT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black tracking-wider uppercase transition whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {!analytics ? (
        <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-8 text-center text-sm text-slate-400">
          No hay partidas registradas para este filtro en el historial cargado.
        </div>
      ) : (
        <>
          {/* ================= 1. HIGHLIGHTS (DEFAULT) ================= */}
          {activeTab === 'highlights' && (
            <div className="space-y-5">
              {/* Top Row: A (Duration/Streaks) + B (Radiant vs Dire) + C (Roles) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* BLOQUE A — RÉCORDS Y DURACIÓN */}
                <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
                    <Clock className="w-4 h-4" /> Duración y Rachas
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-[#0b0e14] rounded-xl p-2.5 border border-white/[0.05]">
                      <div className="text-[10px] text-slate-500 uppercase">Media</div>
                      <div className="text-sm font-black font-mono text-white mt-0.5">
                        {formatDuration(analytics.highlights.avgDuration)}
                      </div>
                    </div>
                    <div className="bg-[#0b0e14] rounded-xl p-2.5 border border-white/[0.05]">
                      <div className="text-[10px] text-emerald-400 uppercase">Mejor Racha</div>
                      <div className="text-sm font-black font-mono text-emerald-300 mt-0.5">
                        {analytics.highlights.bestWinStreak}V
                      </div>
                    </div>
                    <div className="bg-[#0b0e14] rounded-xl p-2.5 border border-white/[0.05]">
                      <div className="text-[10px] text-rose-400 uppercase">Peor Racha</div>
                      <div className="text-sm font-black font-mono text-rose-300 mt-0.5">
                        {analytics.highlights.worstLossStreak}D
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {renderRecordCard('Más Corta', analytics.highlights.shortestMatch, formatDuration)}
                    {renderRecordCard('Más Larga', analytics.highlights.longestMatch, formatDuration)}
                  </div>
                </div>

                {/* BLOQUE B — RADIANT VS DIRE */}
                <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4 space-y-3 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-amber-400">
                      Radiant vs Dire
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      Dif: {analytics.highlights.sideDiffPct >= 0 ? '+' : ''}
                      {analytics.highlights.sideDiffPct}%
                    </span>
                  </div>

                  <div className="flex items-center justify-around gap-4 py-2">
                    {/* Donut SVG */}
                    <div className="relative w-28 h-28 flex-shrink-0">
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
                        <span className="text-xs font-black text-white font-mono">
                          {analytics.general.winrate}%
                        </span>
                        <span className="text-[9px] text-slate-400 uppercase">Global</span>
                      </div>
                    </div>

                    <div className="space-y-2.5 flex-1 text-xs font-mono">
                      <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-2.5">
                        <div className="flex justify-between font-bold text-emerald-300">
                          <span>RADIANT</span>
                          <span>{analytics.highlights.radiant.winrate}%</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {analytics.highlights.radiant.wins}V - {analytics.highlights.radiant.losses}D
                        </div>
                      </div>
                      <div className="bg-rose-500/10 border border-rose-500/25 rounded-xl p-2.5">
                        <div className="flex justify-between font-bold text-rose-300">
                          <span>DIRE</span>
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
                <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
                    <Shield className="w-4 h-4" /> Líneas Jugadas
                  </div>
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
                            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  lane.winrate >= 50 ? 'bg-emerald-500' : 'bg-rose-500'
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
              <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
                  <Trophy className="w-4 h-4" /> Game Records
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <div className="bg-[#0b0e14] border border-white/[0.06] rounded-xl p-3">
                    <div className="text-[10px] text-slate-500 uppercase">Partidas</div>
                    <div className="text-xl font-black font-mono text-white mt-0.5">
                      {analytics.highlights.totalMatches}
                    </div>
                  </div>
                  <div className="bg-[#0b0e14] border border-white/[0.06] rounded-xl p-3">
                    <div className="text-[10px] text-slate-500 uppercase">Héroes Usados</div>
                    <div className="text-xl font-black font-mono text-sky-300 mt-0.5">
                      {analytics.highlights.uniqueHeroes}
                    </div>
                  </div>
                  <div className="bg-[#0b0e14] border border-white/[0.06] rounded-xl p-3">
                    <div className="text-[10px] text-slate-500 uppercase">Mejor Racha</div>
                    <div className="text-xl font-black font-mono text-emerald-400 mt-0.5">
                      {analytics.highlights.bestWinStreak}
                    </div>
                  </div>
                  <div className="bg-[#0b0e14] border border-white/[0.06] rounded-xl p-3">
                    <div className="text-[10px] text-slate-500 uppercase">Peor Racha</div>
                    <div className="text-xl font-black font-mono text-rose-400 mt-0.5">
                      {analytics.highlights.worstLossStreak}
                    </div>
                  </div>
                  <div className="bg-[#0b0e14] border border-white/[0.06] rounded-xl p-3">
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
              <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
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
              <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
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
                      className="bg-[#0e1118] border border-white/[0.06] rounded-xl p-3 flex flex-col justify-between"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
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
              <div className="flex items-center justify-between flex-wrap gap-2 bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4">
                <span className="text-sm font-black text-white">Rendimiento por Héroe en el Periodo</span>
                <label className="flex items-center gap-2 text-xs text-slate-400 font-mono">
                  Mín. partidas:
                  <select
                    value={minHeroGames}
                    onChange={(e) => setMinHeroGames(Number(e.target.value))}
                    className="bg-[#090b10] border border-white/10 rounded-lg px-2 py-1 text-white"
                  >
                    {[1, 2, 3, 5, 10].map((n) => (
                      <option key={n} value={n}>
                        {n}+
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {analytics.heroList
                  .filter((h) => h.games >= minHeroGames)
                  .sort((a, b) => b.games - a.games || b.winrate - a.winrate)
                  .map((h) => {
                    const img = resolveHeroPortraitUrl(heroes, h.heroId);
                    const name = heroes[h.heroId]?.localized_name ?? `Héroe ${h.heroId}`;
                    return (
                      <div
                        key={h.heroId}
                        className="flex items-center gap-3 bg-[#111520]/95 border border-white/[0.08] rounded-xl p-3.5"
                      >
                        {img && (
                          <img src={img} alt={name} className="w-14 h-9 rounded-lg object-cover" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-white truncate">{name}</div>
                          <div className="text-xs font-mono text-slate-400">
                            {h.games}P · {h.wins}V-{h.losses}D · KDA {h.kda}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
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
            <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-black text-white uppercase tracking-wider">
                Comparativa por Línea / Rol
              </h3>
              {analytics.lanes.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No hay datos de línea disponibles en estas partidas.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {analytics.lanes.map((lane) => (
                    <div
                      key={lane.laneRole}
                      className="bg-[#0b0e14] border border-white/[0.06] rounded-xl p-4 space-y-2"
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
              <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">Partidas</div>
                <div className="text-2xl font-black font-mono text-white mt-1">
                  {analytics.general.total}
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  {analytics.general.wins}V · {analytics.general.losses}D
                </div>
              </div>
              <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">Winrate</div>
                <div
                  className={`text-2xl font-black font-mono mt-1 ${
                    analytics.general.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {analytics.general.winrate}%
                </div>
              </div>
              <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">KDA Medio</div>
                <div className="text-2xl font-black font-mono text-sky-300 mt-1">
                  {analytics.general.avgKda}
                </div>
              </div>
              <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">GPM Medio</div>
                <div className="text-2xl font-black font-mono text-amber-300 mt-1">
                  {analytics.general.avgGpm ?? 'N/D'}
                </div>
              </div>
              <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">XPM Medio</div>
                <div className="text-2xl font-black font-mono text-indigo-300 mt-1">
                  {analytics.general.avgXpm ?? 'N/D'}
                </div>
              </div>
              <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-4">
                <div className="text-[11px] text-slate-400 uppercase">Duración Media</div>
                <div className="text-2xl font-black font-mono text-white mt-1">
                  {formatDuration(analytics.general.avgDuration)}
                </div>
              </div>
            </div>
          )}

          {/* ================= 5. ANALYSIS ================= */}
          {activeTab === 'analysis' && (
            <div className="bg-[#111520]/95 border border-white/[0.08] rounded-2xl p-6 space-y-3">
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
            <div className="bg-[#111520]/95 border border-amber-500/25 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-black text-amber-300">
                <Sparkles className="w-4 h-4" /> Resumen del Periodo
              </div>
              {analytics.general.total < 5 ? (
                <p className="text-xs text-slate-400">
                  Muestra insuficiente ({analytics.general.total} partidas). Se necesitan al menos 5 partidas para extraer conclusiones fiables.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-[#0b0e14] border border-white/[0.06] rounded-xl p-4 space-y-1">
                    <div className="text-emerald-400 font-bold uppercase">Principal Fortaleza</div>
                    <p className="text-slate-300">
                      {analytics.highlights.bestLane
                        ? `Tu mejor rendimiento está en ${analytics.highlights.bestLane.label} con ${analytics.highlights.bestLane.winrate}% WR en ${analytics.highlights.bestLane.games} partidas.`
                        : `Winrate global del ${analytics.general.winrate}% con KDA medio de ${analytics.general.avgKda}.`}
                    </p>
                  </div>
                  <div className="bg-[#0b0e14] border border-white/[0.06] rounded-xl p-4 space-y-1">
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
