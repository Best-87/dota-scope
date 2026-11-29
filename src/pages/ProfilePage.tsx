import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { User, TrendingUp, Calendar, Flame, ShieldAlert } from 'lucide-react';
import { usePlayer } from '../hooks/usePlayer';
import { usePlayerContext } from '../context/PlayerContext';
import { useMatches } from '../hooks/useMatches';
import { getHeroes } from '../api/opendota';
import type { HeroStats } from '../api/types';
import { didWin, getRankName } from '../utils/formatting';
import HeroIcon from '../components/common/HeroIcon';
import Loading from '../components/common/Loading';
import NemesisAndPrey from '../components/dashboard/NemesisAndPrey';
import AnalysisPage from './AnalysisPage';
import { useConstants } from '../hooks/useConstants';

export const ProfilePage: React.FC = () => {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const accountId = routeAccountId ? Number(routeAccountId) : null;

  const [mainTab, setMainTab] = useState<'profile' | 'analysis'>('profile');
  const { player } = usePlayerContext();
  const { winLoss, loading: playerLoading } = usePlayer(accountId);
  const matchFilters = useMemo(() => ({ limit: 50 }), []);
  const { matches } = useMatches(accountId, matchFilters);
  const { getHeroName } = useConstants();
  const [recentHeroes, setRecentHeroes] = useState<HeroStats[]>([]);

  useEffect(() => {
    if (!accountId) return;
    let active = true;
    getHeroes(accountId, 30)
      .then((data) => {
        if (active) setRecentHeroes(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (active) setRecentHeroes([]);
      });
    return () => {
      active = false;
    };
  }, [accountId]);

  const [chartDays, setChartDays] = useState<7 | 14 | 21 | 30>(7);

  const chartData = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    const cutoff = now - chartDays * 86400;
    const recent = matches.filter((m) => m.start_time >= cutoff);
    let wins = 0;
    let losses = 0;

    const daysMap: { label: string; wins: number; losses: number }[] = [];
    for (let i = chartDays - 1; i >= 0; i--) {
      const d = new Date((now - i * 86400) * 1000);
      // For 7 days: show weekday letter; for longer ranges: show DD/MM
      const dayLabel =
        chartDays === 7
          ? d.toLocaleDateString('es-ES', { weekday: 'narrow' }).toUpperCase()
          : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      daysMap.push({ label: dayLabel, wins: 0, losses: 0 });
    }

    for (const m of recent) {
      const won = didWin(m.player_slot, m.radiant_win);
      if (won) wins++;
      else losses++;

      const daysAgo = Math.min(chartDays - 1, Math.max(0, Math.floor((now - m.start_time) / 86400)));
      const idx = chartDays - 1 - daysAgo;
      if (daysMap[idx]) {
        if (won) daysMap[idx].wins++;
        else daysMap[idx].losses++;
      }
    }

    const total = wins + losses;
    const wr = total > 0 ? Math.round((wins / total) * 100) : 0;
    const maxDay = Math.max(1, ...daysMap.map((d) => d.wins + d.losses));
    return { wins, losses, total, wr, daysMap, maxDay };
  }, [matches, chartDays]);

  const heroPool = useMemo(() => {
    const valid = recentHeroes
      .filter((h) => h.games >= 3)
      .map((h) => ({
        ...h,
        wr: Math.round((h.win / h.games) * 100),
      }));

    return {
      keep: valid.filter((h) => h.wr >= 55).sort((a, b) => b.wr - a.wr).slice(0, 6),
      practice: valid.filter((h) => h.wr >= 45 && h.wr < 55).sort((a, b) => b.games - a.games).slice(0, 6),
      avoid: valid.filter((h) => h.wr < 45).sort((a, b) => a.wr - b.wr).slice(0, 6),
    };
  }, [recentHeroes]);

  if (!accountId || isNaN(accountId)) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-400 mb-4">No se ha especificado un jugador válido.</p>
        <button
          onClick={() => navigate('/search')}
          className="px-4 py-2 bg-red-600 hover:bg-red-500 rounded-lg text-white font-medium text-sm transition"
        >
          Ir a Búsqueda
        </button>
      </div>
    );
  }

  if (playerLoading && !player) {
    return <Loading message="Cargando perfil..." size="lg" />;
  }

  const totalMatches = (winLoss?.win || 0) + (winLoss?.lose || 0);
  const overallWr = totalMatches > 0 ? (((winLoss?.win || 0) / totalMatches) * 100).toFixed(1) : '0.0';

  return (
    <div className="space-y-6">
      {/* Top-level Perfil / Análisis Pro Switcher */}
      <div className="flex items-center gap-2 bg-[#0b0e16] p-1.5 rounded-2xl border border-white/[0.08] w-fit">
        <button
          type="button"
          onClick={() => setMainTab('profile')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            mainTab === 'profile'
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <User className="w-4 h-4" />
          <span>Perfil</span>
        </button>
        <button
          type="button"
          onClick={() => setMainTab('analysis')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            mainTab === 'analysis'
              ? 'bg-red-600 text-white shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>Análisis Pro</span>
        </button>
      </div>

      {mainTab === 'analysis' ? (
        <AnalysisPage />
      ) : (
        <div className="space-y-6">
          {/* Player Summary Card */}
          <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-5 shadow-xl">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-4">
                {player?.profile?.avatarfull && (
                  <img
                    src={player.profile.avatarfull}
                    alt={player.profile.personaname}
                    className="w-14 h-14 rounded-2xl border border-amber-500/30 object-cover"
                  />
                )}
                <div>
                  <h1 className="text-xl font-black text-white tracking-tight">
                    {player?.profile?.personaname || `Jugador #${accountId}`}
                  </h1>
                  <p className="text-xs font-mono text-amber-400 font-bold">
                    {getRankName(player?.rank_tier ?? null)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-6 text-center">
                <div>
                  <div className={`text-lg font-black font-mono ${Number(overallWr) >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {overallWr}%
                  </div>
                  <div className="text-[11px] text-slate-400">Win Rate</div>
                </div>
                <div>
                  <div className="text-lg font-black font-mono text-white">{totalMatches}</div>
                  <div className="text-[11px] text-slate-400">Partidas</div>
                </div>
                <div>
                  <div className="text-lg font-black font-mono text-slate-200">
                    {winLoss?.win || 0}-{winLoss?.lose || 0}
                  </div>
                  <div className="text-[11px] text-slate-400">W-L</div>
                </div>
              </div>
            </div>
          </div>

          {/* Activity Chart Card */}
          <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-6 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <Calendar className="w-4 h-4 text-amber-400" />
                <div>
                  <span className="text-sm font-bold text-white">Últimos {chartDays} días</span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-sm font-black font-mono text-emerald-400">{chartData.wins}V</span>
                    <span className="text-slate-500 font-bold text-xs">–</span>
                    <span className="text-sm font-black font-mono text-rose-400">{chartData.losses}D</span>
                    <span className="text-xs font-mono text-slate-400">({chartData.wr}% WR)</span>
                  </div>
                </div>
              </div>

              {/* Range selector */}
              <div className="flex items-center gap-1 bg-[#090b10] p-1 rounded-xl border border-white/[0.08] text-xs font-semibold">
                {([7, 14, 21, 30] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setChartDays(d)}
                    className={`px-2.5 py-1.5 rounded-lg transition-all ${
                      chartDays === d
                        ? 'bg-amber-500 text-slate-950 font-black shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>

            {/* Bar chart */}
            <div
              className="flex items-end gap-1 overflow-x-auto pb-1"
              style={{ height: '100px' }}
            >
              {chartData.daysMap.map((day, idx) => {
                const total = day.wins + day.losses;
                const hPct = total > 0 ? Math.max(20, Math.round((total / chartData.maxDay) * 100)) : 6;
                const winPct = total > 0 ? Math.round((day.wins / total) * 100) : 0;
                const barW = chartDays <= 7 ? 'min-w-[32px]' : chartDays <= 14 ? 'min-w-[22px]' : 'min-w-[14px]';
                return (
                  <div key={idx} className={`flex flex-col items-center gap-1 flex-1 ${barW} h-full justify-end`}>
                    <div
                      className="w-full rounded-md overflow-hidden bg-slate-800/50 flex flex-col-reverse relative"
                      style={{ height: `${hPct}%` }}
                      title={`${day.label}: ${day.wins}V – ${day.losses}D`}
                    >
                      {total > 0 && (
                        <>
                          {/* Win segment (bottom in flex-col-reverse = top visually) */}
                          <div
                            className="bg-emerald-500/85 w-full flex items-center justify-center transition-all"
                            style={{ height: `${winPct}%` }}
                          >
                            {day.wins > 0 && hPct >= 25 && winPct >= 25 && (
                              <span className="text-[9px] font-black text-white leading-none select-none">
                                {day.wins}
                              </span>
                            )}
                          </div>
                          {/* Loss segment */}
                          <div
                            className="bg-rose-500/85 w-full flex items-center justify-center"
                            style={{ height: `${100 - winPct}%` }}
                          >
                            {day.losses > 0 && hPct >= 25 && (100 - winPct) >= 25 && (
                              <span className="text-[9px] font-black text-white leading-none select-none">
                                {day.losses}
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                    <span className={`font-mono text-slate-400 leading-none ${chartDays <= 7 ? 'text-[10px]' : 'text-[8px]'}`}>
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex items-center gap-4 mt-3 text-[11px] font-mono text-slate-400">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/85 inline-block" />Victoria</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500/85 inline-block" />Derrota</span>
            </div>
          </div>

          {/* Matchups: Nemesis & Prey */}
          <NemesisAndPrey accountId={accountId} />

          {/* Personal Hero Pool (30 days) */}
          <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-6 shadow-xl space-y-5">
            <div className="flex items-center gap-2">
              <Flame className="w-5 h-5 text-amber-400" />
              <h2 className="text-lg font-black text-white tracking-tight">
                Pool de Héroes Personal (Últimos 30 días)
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Keep Playing */}
              <div className="bg-[#090c12]/80 border border-emerald-500/20 rounded-xl p-4 space-y-3">
                <div className="text-xs font-black text-emerald-400 uppercase tracking-wider">
                  Seguir Jugando (≥55% WR)
                </div>
                {heroPool.keep.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin héroes en este rango (mín. 3 partidas).</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {heroPool.keep.map((h) => (
                      <div key={h.hero_id} className="flex items-center gap-2 bg-[#0e121a] border border-white/[0.06] rounded-lg px-2.5 py-1.5" title={getHeroName(h.hero_id)}>
                        <HeroIcon heroId={h.hero_id} size="sm" />
                        <span className="text-xs font-mono font-bold text-emerald-300">{h.wr}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Practice More */}
              <div className="bg-[#090c12]/80 border border-amber-500/20 rounded-xl p-4 space-y-3">
                <div className="text-xs font-black text-amber-400 uppercase tracking-wider">
                  Practicar Más (45–54% WR)
                </div>
                {heroPool.practice.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin héroes en este rango (mín. 3 partidas).</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {heroPool.practice.map((h) => (
                      <div key={h.hero_id} className="flex items-center gap-2 bg-[#0e121a] border border-white/[0.06] rounded-lg px-2.5 py-1.5" title={getHeroName(h.hero_id)}>
                        <HeroIcon heroId={h.hero_id} size="sm" />
                        <span className="text-xs font-mono font-bold text-amber-300">{h.wr}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Avoid For Now */}
              <div className="bg-[#090c12]/80 border border-rose-500/20 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-black text-rose-400 uppercase tracking-wider">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Evitar por Ahora (&lt;45% WR)</span>
                </div>
                {heroPool.avoid.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin héroes en este rango (mín. 3 partidas).</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {heroPool.avoid.map((h) => (
                      <div key={h.hero_id} className="flex items-center gap-2 bg-[#0e121a] border border-white/[0.06] rounded-lg px-2.5 py-1.5" title={getHeroName(h.hero_id)}>
                        <HeroIcon heroId={h.hero_id} size="sm" />
                        <span className="text-xs font-mono font-bold text-rose-300">{h.wr}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProfilePage;
