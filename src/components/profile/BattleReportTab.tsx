import { useMemo, useState } from 'react';
import { Award, Clock, Flame, Shield, Swords, Trophy } from 'lucide-react';
import type { HeroConstant, RecentMatch } from '../../api/types';
import {
  didWin,
  formatDuration,
  resolveHeroFullBodyUrl,
  resolveHeroPortraitUrl,
} from '../../utils/formatting';

interface BattleReportTabProps {
  matches: RecentMatch[];
  heroes: Record<number, HeroConstant>;
}

type ReportWindow = 30 | 60 | 90 | 'all';
type ReportMode = 'all' | 'ranked' | 'turbo';

const LANE_LABELS: Record<number, string> = {
  1: 'Safe Lane',
  2: 'Mid Lane',
  3: 'Offlane',
  4: 'Roaming / Jungla',
};

export default function BattleReportTab({ matches, heroes }: BattleReportTabProps) {
  const [windowDays, setWindowDays] = useState<ReportWindow>(30);
  const [mode, setMode] = useState<ReportMode>('all');

  const filteredMatches = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    const cutoff = windowDays === 'all' ? 0 : now - windowDays * 86400;

    return matches.filter((m) => {
      if (cutoff > 0 && m.start_time < cutoff) return false;
      if (mode === 'turbo') return m.game_mode === 23;
      if (mode === 'ranked') return m.lobby_type === 7 && m.game_mode !== 23;
      return true;
    });
  }, [matches, windowDays, mode]);

  const report = useMemo(() => {
    const total = filteredMatches.length;
    if (total === 0) {
      return null;
    }

    let wins = 0;
    let totalKills = 0;
    let totalDeaths = 0;
    let totalAssists = 0;
    let totalDuration = 0;
    let gpmSum = 0;
    let gpmCount = 0;
    let xpmSum = 0;
    let xpmCount = 0;

    let bestWinStreak = 0;
    let currentWinStreak = 0;

    const heroMap = new Map<
      number,
      {
        heroId: number;
        games: number;
        wins: number;
        kills: number;
        deaths: number;
        assists: number;
        gpmSum: number;
        gpmCount: number;
        xpmSum: number;
        xpmCount: number;
      }
    >();

    const laneMap = new Map<number, { laneRole: number; games: number; wins: number }>();

    // Chronological order for streak calculation
    const chronological = [...filteredMatches].sort((a, b) => a.start_time - b.start_time);
    for (const m of chronological) {
      const won = didWin(m.player_slot, m.radiant_win);
      if (won) {
        currentWinStreak++;
        if (currentWinStreak > bestWinStreak) bestWinStreak = currentWinStreak;
      } else {
        currentWinStreak = 0;
      }
    }

    for (const m of filteredMatches) {
      const won = didWin(m.player_slot, m.radiant_win);
      if (won) wins++;

      totalKills += m.kills ?? 0;
      totalDeaths += m.deaths ?? 0;
      totalAssists += m.assists ?? 0;
      totalDuration += m.duration ?? 0;

      if (typeof m.gold_per_min === 'number' && m.gold_per_min > 0) {
        gpmSum += m.gold_per_min;
        gpmCount++;
      }
      if (typeof m.xp_per_min === 'number' && m.xp_per_min > 0) {
        xpmSum += m.xp_per_min;
        xpmCount++;
      }

      const h = heroMap.get(m.hero_id) ?? {
        heroId: m.hero_id,
        games: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
        gpmSum: 0,
        gpmCount: 0,
        xpmSum: 0,
        xpmCount: 0,
      };
      h.games++;
      if (won) h.wins++;
      h.kills += m.kills ?? 0;
      h.deaths += m.deaths ?? 0;
      h.assists += m.assists ?? 0;
      if (typeof m.gold_per_min === 'number' && m.gold_per_min > 0) {
        h.gpmSum += m.gold_per_min;
        h.gpmCount++;
      }
      if (typeof m.xp_per_min === 'number' && m.xp_per_min > 0) {
        h.xpmSum += m.xp_per_min;
        h.xpmCount++;
      }
      heroMap.set(m.hero_id, h);

      if (typeof m.lane_role === 'number' && m.lane_role >= 1 && m.lane_role <= 4) {
        const l = laneMap.get(m.lane_role) ?? { laneRole: m.lane_role, games: 0, wins: 0 };
        l.games++;
        if (won) l.wins++;
        laneMap.set(m.lane_role, l);
      }
    }

    const losses = total - wins;
    const wr = Math.round((wins / total) * 100);
    const avgKda = ((totalKills + totalAssists) / Math.max(1, totalDeaths)).toFixed(2);
    const avgGpm = gpmCount > 0 ? Math.round(gpmSum / gpmCount) : null;
    const avgXpm = xpmCount > 0 ? Math.round(xpmSum / xpmCount) : null;
    const avgDuration = Math.round(totalDuration / total);

    const heroList = Array.from(heroMap.values()).map((h) => ({
      ...h,
      wr: Math.round((h.wins / h.games) * 100),
      kda: ((h.kills + h.assists) / Math.max(1, h.deaths)).toFixed(2),
      avgGpm: h.gpmCount > 0 ? Math.round(h.gpmSum / h.gpmCount) : null,
      avgXpm: h.xpmCount > 0 ? Math.round(h.xpmSum / h.xpmCount) : null,
    }));

    const topHeroes = [...heroList]
      .sort((a, b) => b.games - a.games || b.wr - a.wr)
      .slice(0, 6);

    const mvpCandidates = heroList.filter((h) => h.games >= 3);
    const mvpHero =
      (mvpCandidates.length > 0 ? mvpCandidates : heroList).sort(
        (a, b) => b.wr - a.wr || b.games - a.games
      )[0] ?? null;

    const lanes = Array.from(laneMap.values())
      .map((l) => ({
        ...l,
        label: LANE_LABELS[l.laneRole] ?? `Línea ${l.laneRole}`,
        wr: Math.round((l.wins / l.games) * 100),
      }))
      .sort((a, b) => b.games - a.games);

    return {
      total,
      wins,
      losses,
      wr,
      avgKda,
      avgGpm,
      avgXpm,
      avgDuration,
      bestWinStreak,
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
                        report.mvpHero.wr >= 50
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {report.mvpHero.wr}% WR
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
                              className={lane.wr >= 50 ? 'text-emerald-400' : 'text-rose-400'}
                            >
                              {lane.wr}% WR
                            </strong>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              lane.wr >= 50 ? 'bg-emerald-500' : 'bg-rose-500'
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
                        h.wr >= 50 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {h.wr}%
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
