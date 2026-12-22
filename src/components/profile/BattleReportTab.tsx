import { useMemo, useState } from 'react';
import { Award, Clock, Flame, Shield, Swords, Trophy } from 'lucide-react';
import type { HeroConstant, RecentMatch } from '../../api/types';
import {
  formatDuration,
  resolveHeroFullBodyUrl,
  resolveHeroPortraitUrl,
} from '../../utils/formatting';
import {
  calculateMatchStreaks,
  filterMatches,
  getGeneralStats,
  getHeroStats,
  getLaneStats,
  type MatchModeFilter,
} from '../../utils/matchAnalytics';

interface BattleReportTabProps {
  matches: RecentMatch[];
  heroes: Record<number, HeroConstant>;
}

type ReportWindow = 30 | 60 | 90 | 'all';
type ReportMode = Extract<MatchModeFilter, 'all' | 'ranked' | 'turbo'>;

export default function BattleReportTab({ matches, heroes }: BattleReportTabProps) {
  const [windowDays, setWindowDays] = useState<ReportWindow>(30);
  const [mode, setMode] = useState<ReportMode>('all');

  const filteredMatches = useMemo(
    () => filterMatches(matches, { mode, windowDays }),
    [matches, windowDays, mode]
  );

  const report = useMemo(() => {
    if (filteredMatches.length === 0) {
      return null;
    }

    const general = getGeneralStats(filteredMatches);
    const streaks = calculateMatchStreaks(filteredMatches);
    const heroList = getHeroStats(filteredMatches);
    const lanes = getLaneStats(filteredMatches);

    const topHeroes = [...heroList]
      .sort((a, b) => b.games - a.games || b.winrate - a.winrate)
      .slice(0, 6);

    const mvpCandidates = heroList.filter((h) => h.games >= 3);
    const mvpHero =
      (mvpCandidates.length > 0 ? mvpCandidates : heroList).sort(
        (a, b) => b.winrate - a.winrate || b.games - a.games
      )[0] ?? null;

    return {
      total: general.total,
      wins: general.wins,
      losses: general.losses,
      wr: general.winrate,
      avgKda: general.avgKda.toFixed(2),
      avgGpm: general.avgGpm,
      avgXpm: general.avgXpm,
      avgDuration: general.avgDuration,
      bestWinStreak: streaks.bestWinStreak,
      topHeroes,
      mvpHero,
      lanes,
    };
  }, [filteredMatches]);

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="bg-gradient-to-r from-[#121724] via-[#151b2b] to-[#111520] border border-amber-500/25 rounded-2xl p-5 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-400" />
            <h2 className="text-lg font-black text-white tracking-tight">Battle Report</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Dota Plus Style
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Resumen periódico de rendimiento, héroe destacado y distribución por líneas.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-0.5 bg-[#090b10] p-1 rounded-xl border border-white/[0.08]">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'ranked', label: 'Ranked' },
                { id: 'turbo', label: 'Turbo' },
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
                { id: 'all', label: 'Todas' },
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

      {!report ? (
        <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-8 text-center text-sm text-slate-400">
          No hay partidas registradas para este filtro en las últimas 200 partidas.
        </div>
      ) : (
        <>
          {/* Highlights Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-4">
              <div className="text-[11px] text-slate-400 font-semibold uppercase">Partidas</div>
              <div className="text-2xl font-black text-white font-mono mt-1">{report.total}</div>
              <div className="text-[11px] font-mono mt-1">
                <span className="text-emerald-400">{report.wins}V</span> ·{' '}
                <span className="text-rose-400">{report.losses}D</span>
              </div>
            </div>

            <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-4">
              <div className="text-[11px] text-slate-400 font-semibold uppercase">Winrate</div>
              <div
                className={`text-2xl font-black font-mono mt-1 ${
                  report.wr >= 50 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {report.wr}%
              </div>
              <div className="text-[11px] text-slate-500 mt-1">En el periodo</div>
            </div>

            <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-4">
              <div className="text-[11px] text-slate-400 font-semibold uppercase flex items-center gap-1">
                <Swords className="w-3 h-3 text-sky-400" /> KDA Medio
              </div>
              <div className="text-2xl font-black text-sky-300 font-mono mt-1">{report.avgKda}</div>
              <div className="text-[11px] text-slate-500 mt-1">Ratio global</div>
            </div>

            <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-4">
              <div className="text-[11px] text-slate-400 font-semibold uppercase">GPM / XPM</div>
              <div className="text-xl font-black text-amber-300 font-mono mt-1">
                {report.avgGpm ?? 'N/D'} <span className="text-slate-600">/</span>{' '}
                {report.avgXpm ?? 'N/D'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Promedio</div>
            </div>

            <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-4">
              <div className="text-[11px] text-slate-400 font-semibold uppercase flex items-center gap-1">
                <Flame className="w-3 h-3 text-orange-400" /> Mejor Racha
              </div>
              <div className="text-2xl font-black text-orange-300 font-mono mt-1">
                {report.bestWinStreak}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Victorias seguidas</div>
            </div>

            <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-4">
              <div className="text-[11px] text-slate-400 font-semibold uppercase flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-400" /> Duración
              </div>
              <div className="text-2xl font-black text-white font-mono mt-1">
                {formatDuration(report.avgDuration)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Media por partida</div>
            </div>
          </div>

          {/* MVP Hero + Lane Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {report.mvpHero && (
              <div className="bg-gradient-to-br from-[#141a29] to-[#0c1018] border border-amber-500/25 rounded-2xl p-5 shadow-xl flex items-center justify-between gap-4 overflow-hidden relative">
                <div className="space-y-2 z-10">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-400">
                    <Trophy className="w-4 h-4" />
                    Héroe Destacado
                  </div>
                  <h3 className="text-2xl font-black text-white">
                    {heroes[report.mvpHero.heroId]?.localized_name ?? `Héroe ${report.mvpHero.heroId}`}
                  </h3>
                  <div className="flex flex-wrap gap-2 text-xs font-mono">
                    <span className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-slate-200">
                      {report.mvpHero.games} partidas
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-lg font-bold ${
                        report.mvpHero.winrate >= 50
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {report.mvpHero.winrate}% WR
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300">
                      {report.mvpHero.kda} KDA
                    </span>
                  </div>
                  {(report.mvpHero.avgGpm !== null || report.mvpHero.avgXpm !== null) && (
                    <div className="text-xs text-slate-400 font-mono">
                      GPM {report.mvpHero.avgGpm ?? 'N/D'} · XPM {report.mvpHero.avgXpm ?? 'N/D'}
                    </div>
                  )}
                </div>

                {resolveHeroFullBodyUrl(heroes, report.mvpHero.heroId) && (
                  <img
                    src={resolveHeroFullBodyUrl(heroes, report.mvpHero.heroId)}
                    alt={heroes[report.mvpHero.heroId]?.localized_name ?? `Héroe ${report.mvpHero.heroId}`}
                    className="w-36 h-36 object-contain drop-shadow-[0_8px_24px_rgba(245,158,11,0.25)] flex-shrink-0"
                    loading="lazy"
                  />
                )}
              </div>
            )}

            {/* Lane Distribution */}
            <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-5 shadow-xl space-y-3">
              <div className="flex items-center gap-2 text-sm font-black text-white">
                <Shield className="w-4 h-4 text-sky-400" />
                Rendimiento por Línea
              </div>
              {report.lanes.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No hay datos de línea disponibles en estas partidas.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {report.lanes.map((lane) => {
                    const pct = Math.round((lane.games / report.total) * 100);
                    return (
                      <div key={lane.laneRole} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="text-slate-200 font-semibold">{lane.label}</span>
                          <span className="text-slate-400">
                            {lane.games} partidas ({pct}%) ·{' '}
                            <strong
                              className={lane.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'}
                            >
                              {lane.winrate}% WR
                            </strong>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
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

          {/* Top Heroes */}
          <div className="bg-[#111520]/90 border border-white/[0.08] rounded-2xl p-5 shadow-xl space-y-3">
            <h3 className="text-sm font-black text-white">Top Héroes del Periodo</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {report.topHeroes.map((h) => {
                const img = resolveHeroPortraitUrl(heroes, h.heroId);
                const name = heroes[h.heroId]?.localized_name ?? `Héroe ${h.heroId}`;
                return (
                  <div
                    key={h.heroId}
                    className="flex items-center gap-3 bg-[#0c0f16] border border-white/[0.06] rounded-xl p-3"
                  >
                    {img && (
                      <img
                        src={img}
                        alt={name}
                        className="w-12 h-8 rounded-lg object-cover flex-shrink-0"
                        loading="lazy"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white truncate">{name}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {h.games}P · {h.wins}V-{h.games - h.wins}D · KDA {h.kda}
                      </div>
                    </div>
                    <div
                      className={`text-sm font-black font-mono ${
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
        </>
      )}
    </div>
  );
}
