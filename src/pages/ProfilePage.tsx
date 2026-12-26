import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  User,
  TrendingUp,
  Flame,
  ShieldAlert,
  ArrowRight,
  Swords,
  History,
  Sparkles,
  AlertTriangle,
  Share2,
  ChevronRight,
  Check,
  Award,
  Trophy,
  Clock,
  Crosshair,
} from 'lucide-react';
import { usePlayer } from '../hooks/usePlayer';
import { usePlayerContext } from '../context/PlayerContext';
import { useMatches } from '../hooks/useMatches';
import BattleReportTab from '../components/profile/BattleReportTab';
import { calculateMatchStreaks, detectMatchMvp, filterMatches } from '../utils/matchAnalytics';
import { getHeroes, getMatch } from '../api/opendota';
import type { HeroStats, MatchDetail } from '../api/types';
import {
  didWin,
  isRadiant,
  getRankName,
  getRankMedalIcons,
  getGameModeName,
  formatDuration,
  formatRelativeDayTime,
  countStandingTowers,
  resolveHeroPortraitUrl,
  resolveHeroFullBodyUrl,
} from '../utils/formatting';
import { getCachedMatchFromDb, saveCachedMatchToDb } from '../utils/matchCacheDb';
import HeroIcon from '../components/common/HeroIcon';
import Loading from '../components/common/Loading';
import NemesisAndPrey from '../components/dashboard/NemesisAndPrey';
import ProfileHistoryTab from '../components/profile/ProfileHistoryTab';
import AnalysisPage from './AnalysisPage';
import { useConstants } from '../hooks/useConstants';
import { detectSoloMatchPosition, POSITION_LABELS } from '../utils/positionDetector';
import { aggregatePeriod } from '../utils/last7Days';

export const ProfilePage: React.FC = () => {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const accountId = routeAccountId ? Number(routeAccountId) : null;

  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [mainTab, setMainTabState] = useState<'profile' | 'history' | 'battlereport' | 'analysis'>(
    tabParam === 'history' || tabParam === 'battlereport' || tabParam === 'analysis' ? tabParam : 'profile'
  );
  const setMainTab = (tab: 'profile' | 'history' | 'battlereport' | 'analysis') => {
    setMainTabState(tab);
    setSearchParams(tab === 'profile' ? {} : { tab }, { replace: true });
  };
  useEffect(() => {
    if (
      (tabParam === 'history' || tabParam === 'battlereport' || tabParam === 'analysis') &&
      tabParam !== mainTab
    ) {
      setMainTabState(tabParam);
    } else if (!tabParam && mainTab !== 'profile') {
      setMainTabState('profile');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam]);
  const { player } = usePlayerContext();
  const { winLoss, heroes: playerHeroes, rankings, counts, loading: playerLoading } = usePlayer(accountId);
  const matchFilters = useMemo(() => ({ limit: 200 }), []);
  const {
    matches,
    loading: matchesLoading,
    loadingMore,
    hasMore,
    loadMore,
  } = useMatches(accountId, matchFilters);
  const { heroes, getHeroName } = useConstants();
  const [recentHeroes, setRecentHeroes] = useState<HeroStats[]>([]);
  const [failedRenderHeroId, setFailedRenderHeroId] = useState<number | null>(null);
  const [lastMatchDetail, setLastMatchDetail] = useState<MatchDetail | null>(null);
  const [shareCopied, setShareCopied] = useState(false);

  const latestMatchId = matches[0]?.match_id ?? null;

  useEffect(() => {
    if (!latestMatchId) {
      setLastMatchDetail(null);
      return;
    }
    let active = true;
    (async () => {
      try {
        const cached = await getCachedMatchFromDb(latestMatchId);
        if (cached && active) {
          setLastMatchDetail(cached.data);
          return;
        }
        const detail = await getMatch(latestMatchId);
        if (active && detail) {
          setLastMatchDetail(detail);
          void saveCachedMatchToDb(detail);
        }
      } catch {
        // Non-blocking: card gracefully uses RecentMatch telemetry
      }
    })();
    return () => {
      active = false;
    };
  }, [latestMatchId]);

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
  const [chartMode, setChartMode] = useState<'all' | 'ranked' | 'turbo'>('all');
  // Mobile "Últimos N días" card shares the desktop chart's mode/range state.
  const period = useMemo(
    () => aggregatePeriod(matches, { days: chartDays, mode: chartMode }),
    [matches, chartDays, chartMode]
  );

  const chartData = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    const recent = filterMatches(matches, { mode: chartMode, windowDays: chartDays, nowSec: now });
    let wins = 0;
    let losses = 0;

    const daysMap: { label: string; wins: number; losses: number }[] = [];
    for (let i = chartDays - 1; i >= 0; i--) {
      const d = new Date((now - i * 86400) * 1000);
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
  }, [matches, chartDays, chartMode]);

  // Daily streak: consecutive days with at least 1 match ending today/yesterday
  const dailyStreak = useMemo(() => {
    if (matches.length === 0) return 0;
    const daySet = new Set(
      matches.map((m) => {
        const d = new Date(m.start_time * 1000);
        return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      })
    );
    let streak = 0;
    const now = new Date();
    for (let i = 0; i < 60; i++) {
      const d = new Date(now.getTime() - i * 86400000);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (daySet.has(key)) {
        streak++;
      } else if (i > 0) {
        break;
      }
    }
    return streak;
  }, [matches]);

  // Today's picks from recentHeroes
  const todaysPicks = useMemo(() => {
    const valid = recentHeroes.filter((h) => h.games >= 3);
    if (valid.length === 0) return [];

    const byWr = [...valid].sort((a, b) => b.win / b.games - a.win / a.games || b.games - a.games);
    const byGames = [...valid].sort((a, b) => b.games - a.games);

    const picks: { hero: HeroStats; tag: string; tagColor: string; desc: string }[] = [];
    const used = new Set<number>();

    if (byWr[0]) {
      const h = byWr[0];
      const wr = Math.round((h.win / h.games) * 100);
      picks.push({
        hero: h,
        tag: 'Pick Seguro',
        tagColor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        desc: `${wr}% de victorias en ${h.games} partidas recientes.`,
      });
      used.add(h.hero_id);
    }

    const comfort = byGames.find((h) => !used.has(h.hero_id)) || byGames[0];
    if (comfort && !used.has(comfort.hero_id)) {
      const wr = Math.round((comfort.win / comfort.games) * 100);
      picks.push({
        hero: comfort,
        tag: 'Pick Cómodo',
        tagColor: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        desc: `${comfort.games} partidas jugadas (${wr}% victorias). Tu héroe más constante.`,
      });
      used.add(comfort.hero_id);
    }

    const third = byWr.find((h) => !used.has(h.hero_id));
    if (third) {
      const wr = Math.round((third.win / third.games) * 100);
      picks.push({
        hero: third,
        tag: 'En Racha',
        tagColor: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        desc: `${wr}% de victorias en tus últimas ${third.games} partidas.`,
      });
    }

    return picks;
  }, [recentHeroes]);

  // Rendimiento por rol usando el detector unificado de posiciones (Pos 1–5)
  const rolePerf = useMemo(() => {
    const acc: Record<number, { wins: number; games: number; kda: number[] }> = {};
    for (const m of matches) {
      const detected = detectSoloMatchPosition(m);
      const role = detected.position;
      if (!role) continue;
      if (!acc[role]) acc[role] = { wins: 0, games: 0, kda: [] };
      if (didWin(m.player_slot, m.radiant_win)) acc[role].wins++;
      acc[role].games++;
      if (m.deaths === 0) {
        acc[role].kda.push(m.kills + m.assists);
      } else {
        acc[role].kda.push((m.kills + m.assists) / m.deaths);
      }
    }
    return Object.entries(acc)
      .filter(([, v]) => v.games >= 3)
      .map(([roleStr, v]) => {
        const role = Number(roleStr) as 1 | 2 | 3 | 4 | 5;
        const wr = Math.round((v.wins / v.games) * 100);
        const avgKda = v.kda.length > 0
          ? (v.kda.reduce((s, x) => s + x, 0) / v.kda.length).toFixed(2)
          : '0.00';
        return { role, label: POSITION_LABELS[role]?.name || `Rol ${role}`, wr, games: v.games, wins: v.wins, avgKda };
      })
      .sort((a, b) => b.games - a.games);
  }, [matches]);

  // Top héroes con métricas medias de GPM, XPM y KDA (desde matches recientes)
  const topHeroesExtended = useMemo(() => {
    const acc: Record<
      number,
      {
        kills: number;
        deaths: number;
        assists: number;
        gpm: number;
        gpmCount: number;
        xpm: number;
        xpmCount: number;
        games: number;
        wins: number;
      }
    > = {};
    for (const m of matches) {
      if (!acc[m.hero_id]) {
        acc[m.hero_id] = {
          kills: 0,
          deaths: 0,
          assists: 0,
          gpm: 0,
          gpmCount: 0,
          xpm: 0,
          xpmCount: 0,
          games: 0,
          wins: 0,
        };
      }
      const e = acc[m.hero_id];
      e.kills += m.kills;
      e.deaths += m.deaths;
      e.assists += m.assists;
      if (typeof m.gold_per_min === 'number' && Number.isFinite(m.gold_per_min)) {
        e.gpm += m.gold_per_min;
        e.gpmCount++;
      }
      if (typeof m.xp_per_min === 'number' && Number.isFinite(m.xp_per_min)) {
        e.xpm += m.xp_per_min;
        e.xpmCount++;
      }
      e.games++;
      if (didWin(m.player_slot, m.radiant_win)) e.wins++;
    }
    return Object.entries(acc)
      .filter(([, v]) => v.games >= 3)
      .map(([heroIdStr, v]) => {
        const heroId = Number(heroIdStr);
        const wr = Math.round((v.wins / v.games) * 100);
        const avgKda = v.deaths === 0
          ? (v.kills + v.assists).toFixed(1)
          : ((v.kills + v.assists) / v.deaths).toFixed(2);
        const avgGpm = v.gpmCount > 0 ? Math.round(v.gpm / v.gpmCount) : null;
        const avgXpm = v.xpmCount > 0 ? Math.round(v.xpm / v.xpmCount) : null;
        return { heroId, wr, games: v.games, wins: v.wins, avgKda, avgGpm, avgXpm };
      })
      .sort((a, b) => b.games - a.games)
      .slice(0, 8);
  }, [matches]);


  const [streakMode, setStreakMode] = useState<'all' | 'ranked' | 'turbo'>('all');

  // Racha de resultados: últimas 20 partidas W/L + balance total + detector de tilt
  const resultStreak = useMemo(() => {
    const filtered = filterMatches(matches, { mode: streakMode });
    const streaks = calculateMatchStreaks(filtered, 20);
    return {
      pills: streaks.pills,
      wins: streaks.wins,
      losses: streaks.losses,
      wr: streaks.winrate,
      winRun: streaks.winRun,
      consecutiveLosses: streaks.consecutiveLosses,
      tilt: streaks.tilt,
    };
  }, [matches, streakMode]);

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

  const getHeroImg = (heroId: number): string => resolveHeroPortraitUrl(heroes, heroId);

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
  const lastMatch = matches[0];
  const lastMatchWon = lastMatch ? didWin(lastMatch.player_slot, lastMatch.radiant_win) : false;

  return (
    <div className="space-y-3.5 lg:space-y-6">
      {/* Top-level Perfil / Historial / Battle Report / Análisis Pro Switcher */}
      <div className="df-tabbar df-profile-tabbar w-full lg:w-fit max-w-full shadow-lg" role="tablist" aria-label="Secciones del perfil">
        {(
          [
            { id: 'profile', label: 'Perfil', icon: User },
            { id: 'history', label: 'Historial', icon: History },
            { id: 'battlereport', label: 'Battle Report', icon: Award },
            { id: 'analysis', label: 'Análisis Pro', icon: TrendingUp },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mainTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMainTab(tab.id)}
              role="tab"
              aria-selected={active}
              className={`df-tab flex-1 lg:flex-none justify-center ${active ? 'df-tab-active' : ''}`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {mainTab === 'analysis' ? (
        <AnalysisPage initialMatches={matches} initialRankings={rankings} />
      ) : mainTab === 'battlereport' ? (
        <BattleReportTab matches={matches} heroes={heroes} />
      ) : mainTab === 'history' ? (
        <ProfileHistoryTab
          accountId={accountId}
          player={player}
          rankings={rankings}
          heroes={playerHeroes}
          counts={counts}
          countsLoading={playerLoading}
          matches={matches}
          matchesLoading={matchesLoading}
          loadingMore={loadingMore}
          hasMore={hasMore}
          onLoadMore={loadMore}
        />
      ) : (
        <div className="flex flex-col gap-3.5 lg:gap-6">
          {/* Player Summary Card with Cinematic Hero Art & Official Rank Medal */}
          {(() => {
            const medal = getRankMedalIcons(player?.rank_tier ?? null);
            const featuredHeroId = lastMatch?.hero_id ?? playerHeroes[0]?.hero_id;
            const featuredArt = featuredHeroId
              ? resolveHeroFullBodyUrl(heroes, featuredHeroId) || resolveHeroPortraitUrl(heroes, featuredHeroId)
              : null;
            const kdaVal =
              matches.length > 0
                ? (
                    matches.reduce((s, m) => s + (m.kills ?? 0) + (m.assists ?? 0), 0) /
                    Math.max(1, matches.reduce((s, m) => s + (m.deaths ?? 0), 0))
                  ).toFixed(2)
                : 'N/D';
            const streakLabel =
              resultStreak.winRun > 0
                ? `${resultStreak.winRun}V`
                : resultStreak.consecutiveLosses > 0
                  ? `${resultStreak.consecutiveLosses}D`
                  : '—';

            const avgDurSec =
              matches.length > 0
                ? Math.round(matches.reduce((s, m) => s + (m.duration ?? 0), 0) / matches.length)
                : 0;

            return (
              <div className="order-1 space-y-2.5 lg:space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h1 className="df-page-title">Perfil</h1>
                    <p className="df-page-sub">Tu rendimiento en Dota 2</p>
                  </div>
                  {/* Mobile only: top tab bar is hidden (bottom nav covers Perfil/Historial/Análisis),
                      so Battle Report gets its own compact entry point here. */}
                  <button
                    type="button"
                    onClick={() => setMainTab('battlereport')}
                    className="lg:hidden inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full border border-[#D6AD55]/60 bg-[#D6AD55]/10 text-[#ECCA7D] text-[11px] font-extrabold uppercase tracking-wide whitespace-nowrap flex-shrink-0 active:bg-[#D6AD55]/20 transition"
                  >
                    <Award className="w-4 h-4" aria-hidden="true" />
                    Battle Report
                  </button>
                </div>

                <div className="df-hero-banner">
                  {featuredArt && (
                    <>
                      <img
                        src={featuredArt}
                        alt=""
                        aria-hidden="true"
                        className="df-banner-art"
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                      <div
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(90deg, rgba(10,9,8,0.96) 30%, rgba(16,13,10,0.72) 62%, rgba(10,9,8,0.12) 100%)',
                        }}
                      />
                    </>
                  )}

                  <div className="relative z-10 flex items-center justify-between gap-3 lg:gap-4">
                    <div className="flex items-center gap-3 lg:gap-4 min-w-0">
                      {player?.profile?.avatarfull && (
                        <img
                          src={player.profile.avatarfull}
                          alt={player.profile.personaname}
                          className="w-14 h-14 lg:w-[78px] lg:h-[78px] rounded-[12px] lg:rounded-[14px] border-2 border-[#D6AD55] object-cover flex-shrink-0 shadow-[0_0_24px_rgba(214,173,85,0.25)]"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-xl lg:text-[28px] font-black text-[#F4F0E8] tracking-tight truncate">
                            {player?.profile?.personaname || `Jugador #${accountId}`}
                          </span>
                          <span className="text-xs lg:text-sm font-mono text-[#A6A09A]">#{accountId}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[13px] lg:text-sm font-extrabold text-[#D6AD55] mt-0.5 lg:mt-1">
                          <span>★ {getRankName(player?.rank_tier ?? null)}</span>
                          {player?.leaderboard_rank ? (
                            <span className="text-xs font-mono text-[#A6A09A]">
                              · Top #{player.leaderboard_rank}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Official Valve Rank Medal Emblem */}
                    <div
                      className="relative w-12 h-12 lg:w-16 lg:h-16 flex-shrink-0 flex items-center justify-center"
                      title={getRankName(player?.rank_tier ?? null)}
                    >
                      <img
                        src={medal.iconUrl}
                        alt={getRankName(player?.rank_tier ?? null)}
                        className="w-11 h-11 lg:w-14 lg:h-14 object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                      />
                      {medal.starUrl && (
                        <img
                          src={medal.starUrl}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 m-auto w-11 h-11 lg:w-14 lg:h-14 object-contain pointer-events-none"
                        />
                      )}
                    </div>
                  </div>

                  <div className="relative z-10 df-kpi-grid-5">
                    <div className="df-kpi-box">
                      <Swords className="df-kpi-icon w-5 h-5" aria-hidden="true" />
                      <div className="df-kpi-val text-[#F4F0E8]">{totalMatches}</div>
                      <div className="df-kpi-lbl">Partidas</div>
                    </div>
                    <div className="df-kpi-box">
                      <Trophy className="df-kpi-icon w-5 h-5" aria-hidden="true" />
                      <div className="df-kpi-val text-[#F4F0E8]">{winLoss?.win || 0}</div>
                      <div className="df-kpi-lbl">Victorias</div>
                    </div>
                    <div className="df-kpi-box">
                      <div className="relative w-[42px] h-[42px] lg:w-14 lg:h-14" role="img" aria-label={`Win rate ${overallWr}%`}>
                        <svg viewBox="0 0 40 40" className="w-full h-full -rotate-90">
                          <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(214,173,85,0.18)" strokeWidth="4" />
                          <circle
                            cx="20" cy="20" r="16" fill="none" stroke="#D6AD55" strokeWidth="4"
                            strokeLinecap="round"
                            strokeDasharray={`${(Math.min(100, Number(overallWr)) / 100) * 100.53} 100.53`}
                          />
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center text-[13px] font-black font-mono text-[#F4F0E8]">
                          {overallWr}%
                        </span>
                      </div>
                      <div className="df-kpi-lbl">Win Rate</div>
                    </div>
                    <div className="df-kpi-box">
                      <Crosshair className="df-kpi-icon w-5 h-5" aria-hidden="true" />
                      <div className="df-kpi-val text-[#F4F0E8]">{kdaVal}</div>
                      <div className="df-kpi-lbl">KDA</div>
                    </div>
                    <div className="df-kpi-box">
                      <Clock className="df-kpi-icon w-5 h-5" aria-hidden="true" />
                      <div className="df-kpi-val text-[#F4F0E8]">
                        {avgDurSec > 0 ? formatDuration(avgDurSec) : 'N/D'}
                      </div>
                      <div className="df-kpi-lbl">Duración prom.</div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Rendimiento por Posición — Prototipo Dark Fantasy */}
          {rolePerf.length > 0 && (
            <div className="order-3 lg:order-2 space-y-3 lg:space-y-4">
              <div className="grid grid-cols-1 xl:grid-cols-[1.55fr_1fr] gap-4 items-stretch">
              <div className="df-card rounded-2xl p-5 sm:p-6 shadow-xl space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#D6AD55]" />
                    <h2 className="df-section-title">
                      Rendimiento por posición
                    </h2>
                    <span className="text-xs text-[#A6A09A] font-mono">(mín. 3 partidas)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMainTab('analysis')}
                    className="text-xs font-bold text-[#D6AD55] hover:text-[#f0cb7a] transition"
                  >
                    Ver análisis completo →
                  </button>
                </div>

                <div className="grid grid-cols-5 gap-1.5 lg:gap-3">
                  {[...rolePerf].sort((a, b) => a.role - b.role).map((r) => (
                    <div
                      key={r.role}
                      className="bg-[#090A0D] border border-[#D6AD55]/20 rounded-xl p-2 lg:p-4 text-center flex flex-col justify-between gap-1 lg:gap-2 hover:border-[#D6AD55]/45 transition min-w-0"
                    >
                      <div
                        className="mx-auto w-7 h-9 lg:w-9 lg:h-11 flex flex-col items-center justify-center rounded-md border font-black leading-none"
                        style={{
                          color: POSITION_LABELS[r.role]?.color || '#D6AD55',
                          borderColor: `${POSITION_LABELS[r.role]?.color || '#D6AD55'}66`,
                          background: `${POSITION_LABELS[r.role]?.color || '#D6AD55'}14`,
                        }}
                        title={r.label}
                      >
                        <span className="text-base">{r.role}</span>
                        <span className="text-[8px] uppercase tracking-wider opacity-80">Pos</span>
                      </div>
                      <div className="text-[9px] lg:text-[11px] font-bold uppercase tracking-wide lg:tracking-wider text-[#A6A09A] truncate">
                        {POSITION_LABELS[r.role]?.shortName || r.label}
                      </div>
                      <div
                        className={`text-base lg:text-2xl font-black font-mono ${
                          r.wr >= 55
                            ? 'text-emerald-400'
                            : r.wr >= 45
                              ? 'text-[#D6AD55]'
                              : 'text-rose-400'
                        }`}
                      >
                        {r.wr}%
                      </div>
                      <div className="text-[9px] lg:text-[11px] font-mono text-[#A6A09A] leading-tight">
                        {r.wins}V-{r.games - r.wins}D · KDA {r.avgKda}
                      </div>
                    </div>
                  ))}
                </div>
              </div>


              {/* Tus héroes más jugados (datos reales de playerHeroes) */}
              <div className="df-card rounded-2xl p-5 sm:p-6 shadow-xl space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="df-section-title">Tus héroes más jugados</h2>
                  <button
                    type="button"
                    onClick={() => navigate(`/heroes/${accountId}`)}
                    className="text-xs font-bold text-[#D6AD55] hover:text-[#ECCA7D] transition whitespace-nowrap"
                  >
                    Ver todos →
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {[...playerHeroes]
                    .filter((h) => h.games > 0)
                    .sort((a, b) => b.games - a.games)
                    .slice(0, 3)
                    .map((h) => {
                      const wr = h.games > 0 ? ((h.win / h.games) * 100).toFixed(1) : '0.0';
                      const art = resolveHeroPortraitUrl(heroes, h.hero_id);
                      return (
                        <div key={h.hero_id} className="text-center min-w-0">
                          <div className="relative h-16 lg:h-24 rounded-lg overflow-hidden border border-[#D6AD55]/30 bg-[#0d0b09]">
                            {art ? (
                              <img src={art} alt={getHeroName(h.hero_id)} className="w-full h-full object-cover object-top" loading="lazy" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <HeroIcon heroId={h.hero_id} size="lg" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                          </div>
                          <div className="text-[11px] font-bold text-[#F4F0E8] truncate mt-1.5">{getHeroName(h.hero_id)}</div>
                          <div className={`text-sm font-black font-mono ${Number(wr) >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>{wr}%</div>
                          <div className="text-[10px] font-mono text-[#A6A09A]">{h.games} partidas</div>
                        </div>
                      );
                    })}
                </div>
              </div>
              </div>

              {/* Recomendación de DotaScope (solo si hay datos reales) */}
              {(() => {
                const best = [...rolePerf].sort((a, b) => b.wr - a.wr || b.games - a.games)[0];
                if (!best) return null;
                return (
                  <div className="df-rec-bar shadow-xl flex-col sm:flex-row sm:items-center">
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider text-[#D6AD55]">
                        Recomendación de DotaScope
                      </div>
                      <p className="text-xs sm:text-sm text-[#F4F0E8]/90 mt-1">
                        Tu mejor rendimiento reciente es en <strong>{best.label}</strong> con{' '}
                        <strong className="text-emerald-400">{best.wr}%</strong> de victorias en{' '}
                        <strong>{best.games}</strong> partidas (KDA {best.avgKda}).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMainTab('analysis')}
                      className="df-btn-gold px-4 py-2.5 flex-shrink-0"
                    >
                      Ver detalles →
                    </button>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Last Match Highlight Card — Screenshot Style with Floating Full-Body Render */}
          {lastMatch && (() => {
            const portraitImg = getHeroImg(lastMatch.hero_id);
            const fullBodyUrl = resolveHeroFullBodyUrl(heroes, lastMatch.hero_id);
            const usingFullBody =
              Boolean(fullBodyUrl) && failedRenderHeroId !== lastMatch.hero_id;
            const showcaseUrl = usingFullBody ? fullBodyUrl : portraitImg;
            const heroName = getHeroName(lastMatch.hero_id);
            const modeLabel = getGameModeName(lastMatch.game_mode)
              .replace('All Pick', 'All Pick')
              .replace('Ranked All Pick', 'Ranked');
            const isRecentMatch =
              Date.now() / 1000 - lastMatch.start_time < 86400;

            // Real team context from MatchDetail when available
            const detailMatched =
              lastMatchDetail && lastMatchDetail.match_id === lastMatch.match_id
                ? lastMatchDetail
                : null;
            const isLastMatchMvp = Boolean(
              detailMatched && detectMatchMvp(detailMatched)?.player_slot === lastMatch.player_slot
            );
            const playerIsRadiant = isRadiant(lastMatch.player_slot);

            let headline = lastMatchWon
              ? lastMatch.kills >= 10
                ? 'Dominio total'
                : 'Victoria sólida'
              : lastMatch.deaths >= 8
                ? 'Demasiadas muertes'
                : 'Derrota ajustada';

            let summaryText = '';
            let enemyHeroes: number[] = [];

            if (detailMatched && Array.isArray(detailMatched.players)) {
              const allies = detailMatched.players.filter(
                (p) => isRadiant(p.player_slot) === playerIsRadiant
              );
              const enemies = detailMatched.players.filter(
                (p) => isRadiant(p.player_slot) !== playerIsRadiant
              );
              enemyHeroes = enemies.map((e) => e.hero_id).filter((id) => id > 0);

              const myScore = playerIsRadiant
                ? detailMatched.radiant_score
                : detailMatched.dire_score;
              const enemyScore = playerIsRadiant
                ? detailMatched.dire_score
                : detailMatched.radiant_score;

              const allyNw = allies.reduce((s, p) => s + (p.net_worth || 0), 0);
              const enemyNw = enemies.reduce((s, p) => s + (p.net_worth || 0), 0);
              const nwDiff = allyNw - enemyNw;

              const myTowersStanding = countStandingTowers(
                playerIsRadiant
                  ? detailMatched.tower_status_radiant
                  : detailMatched.tower_status_dire
              );
              const enemyTowersStanding = countStandingTowers(
                playerIsRadiant
                  ? detailMatched.tower_status_dire
                  : detailMatched.tower_status_radiant
              );

              if (!lastMatchWon && nwDiff <= -15000) {
                headline = 'Superados';
              } else if (lastMatchWon && nwDiff >= 15000) {
                headline = 'Dominio absoluto';
              }

              const nwStr = `${(Math.abs(nwDiff) / 1000).toFixed(1)}k`;
              if (lastMatchWon) {
                const towerPart =
                  enemyTowersStanding !== null
                    ? `; derribaron ${11 - enemyTowersStanding} de 11 torres rivales.`
                    : '.';
                summaryText = `${myScore}–${enemyScore} en bajas y ${nwStr} de ventaja económica al final${towerPart}`;
              } else {
                const towerPart =
                  myTowersStanding !== null
                    ? `; tu equipo perdió ${11 - myTowersStanding} de 11 torres.`
                    : '.';
                summaryText = `${myScore}–${enemyScore} en bajas y ${nwStr} por debajo en valor neto al final${towerPart}`;
              }
            } else {
              const gpmText =
                typeof lastMatch.gold_per_min === 'number' && lastMatch.gold_per_min > 0
                  ? `${lastMatch.gold_per_min} GPM`
                  : null;
              const xpmText =
                typeof lastMatch.xp_per_min === 'number' && lastMatch.xp_per_min > 0
                  ? `${lastMatch.xp_per_min} XPM`
                  : null;
              const parts = [gpmText, xpmText, `${lastMatch.last_hits} LH`].filter(Boolean);
              summaryText = parts.join(' · ');
            }

            const handleShareMatch = async () => {
              const matchUrl = `${window.location.origin}${window.location.pathname}#/match/${lastMatch.match_id}`;
              const text = `DotaScope — ${heroName} (${lastMatchWon ? 'Victoria' : 'Derrota'} ${lastMatch.kills}/${lastMatch.deaths}/${lastMatch.assists}) en #${lastMatch.match_id}`;
              try {
                if (typeof navigator !== 'undefined' && navigator.share) {
                  await navigator.share({ title: `Partida #${lastMatch.match_id}`, text, url: matchUrl });
                  return;
                }
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  await navigator.clipboard.writeText(`${text} ${matchUrl}`);
                  setShareCopied(true);
                  setTimeout(() => setShareCopied(false), 2000);
                }
              } catch {
                // Ignore cancelled native share dialog
              }
            };

            return (
              <div
                className={`order-2 lg:order-3 relative overflow-hidden rounded-2xl p-4 lg:p-5 shadow-xl border ${
                  lastMatchWon
                    ? 'bg-gradient-to-br from-[#1a1a12] via-[#14110c] to-[#0d0b09] border-[#D6AD55]/35'
                    : 'bg-gradient-to-br from-[#221210] via-[#17100d] to-[#0d0b09] border-rose-500/30'
                }`}
              >
                {/* Header: ÚLTIMA PARTIDA · AYER HH:mm · NUEVA */}
                <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 uppercase tracking-wider mb-2 lg:mb-3 flex-wrap">
                  <span>Última partida</span>
                  {lastMatch.start_time > 0 && (
                    <>
                      <span>·</span>
                      <span>{formatRelativeDayTime(lastMatch.start_time)}</span>
                    </>
                  )}
                  {isRecentMatch && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-300 font-bold text-[10px]">
                      NUEVA
                    </span>
                  )}
                </div>

                {/* Main side-by-side row: Left Match Info + Right Floating Full-Body Hero */}
                <div className="flex items-center justify-between gap-2 sm:gap-4">
                  <div className="space-y-1.5 lg:space-y-2 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full font-black text-[10px] tracking-wider ${
                          lastMatchWon
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                        }`}
                      >
                        {lastMatchWon ? 'VICTORIA' : 'DERROTA'}
                      </span>
                      <span className="text-sm font-black text-white truncate">{heroName}</span>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[10px] font-semibold text-slate-300">
                        {modeLabel}
                      </span>
                      {isLastMatchMvp && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 font-black text-[10px] tracking-wider shadow-sm">
                          ★ JMV
                        </span>
                      )}
                    </div>

                    <h2 className="text-[22px] lg:text-2xl font-black text-white tracking-tight leading-tight">
                      {headline}
                    </h2>

                    {summaryText && (
                      <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-md">
                        {summaryText}
                      </p>
                    )}
                  </div>

                  {/* Floating Unobstructed Full-Body Hero Render */}
                  <div className="relative flex-shrink-0 w-24 h-28 lg:w-48 lg:h-48 flex items-center justify-center">
                    <div
                      className={`pointer-events-none absolute inset-4 rounded-full blur-2xl opacity-35 ${
                        lastMatchWon ? 'bg-emerald-500/30' : 'bg-rose-500/30'
                      }`}
                    />
                    {showcaseUrl ? (
                      <img
                        src={showcaseUrl}
                        alt={heroName}
                        onError={() => {
                          if (usingFullBody) {
                            setFailedRenderHeroId(lastMatch.hero_id);
                          }
                        }}
                        className={
                          usingFullBody
                            ? 'relative z-10 max-h-full max-w-full w-auto h-full object-contain object-center drop-shadow-[0_12px_22px_rgba(0,0,0,0.85)]'
                            : 'relative z-10 w-full h-24 sm:h-28 object-cover object-top rounded-xl border border-white/10'
                        }
                      />
                    ) : (
                      <HeroIcon heroId={lastMatch.hero_id} size="xl" />
                    )}
                  </div>
                </div>

                {/* 4-Column Match Stats */}
                <div className="grid grid-cols-4 gap-2 lg:gap-3 pt-3 lg:pt-4 mt-1 lg:mt-2 border-t border-white/[0.06]">
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Bajas</div>
                    <div className="text-base lg:text-lg font-black font-mono text-white">{lastMatch.kills}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Muertes</div>
                    <div className="text-base lg:text-lg font-black font-mono text-rose-400">{lastMatch.deaths}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Asistencias</div>
                    <div className="text-base lg:text-lg font-black font-mono text-white">{lastMatch.assists}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Duración</div>
                    <div className="text-base lg:text-lg font-black font-mono text-slate-100">
                      {formatDuration(lastMatch.duration)}
                    </div>
                  </div>
                </div>

                {/* Primary CTA + Share */}
                <div className="mt-3 lg:mt-4 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigate(`/match/${lastMatch.match_id}`)}
                    className="flex-1 flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-sm transition shadow-md"
                  >
                    <span>{lastMatchWon ? 'Ver análisis de la victoria' : 'Ver por qué perdiste'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleShareMatch}
                    title="Compartir partida"
                    aria-label="Compartir partida"
                    className="w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 flex items-center justify-center transition flex-shrink-0"
                  >
                    {shareCopied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
                  </button>
                </div>

                {/* Opposing Lineup Bar (when real match players are loaded) */}
                {enemyHeroes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => navigate(`/match/${lastMatch.match_id}`)}
                    className="mt-3 w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-black/35 hover:bg-black/50 border border-amber-500/35 transition text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex items-center -space-x-1 flex-shrink-0">
                        {enemyHeroes.slice(0, 5).map((eid, idx) => (
                          <div key={`${eid}-${idx}`} className="ring-1 ring-slate-950 rounded">
                            <HeroIcon heroId={eid} size="sm" />
                          </div>
                        ))}
                      </div>
                      <span className="text-xs font-bold text-slate-100 leading-snug">
                        {lastMatchWon
                          ? 'Ver análisis táctico contra el equipo rival'
                          : 'Cómo lidiar contra el equipo que te ganó'}
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-amber-400 flex-shrink-0" />
                  </button>
                )}
              </div>
            );
          })()}

          {/* Daily Streak Banner */}
          <div className="order-4 bg-gradient-to-r from-[#D6AD55]/12 via-[#171310] to-[#100d0a] border border-[#D6AD55]/30 rounded-2xl px-4 py-2.5 lg:px-5 lg:py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-lg font-black font-mono text-amber-400">{dailyStreak}</span>
              <span className="text-sm font-bold text-slate-200">
                Racha diaria: {dailyStreak} {dailyStreak === 1 ? 'día' : 'días'}
              </span>
            </div>
            <Flame className="w-5 h-5 text-amber-400" />
          </div>

          {/* Unified Today's Picks & Personal Hero Pool (30 days) */}
          {(todaysPicks.length > 0 || heroPool.keep.length > 0 || heroPool.practice.length > 0 || heroPool.avoid.length > 0) && (() => {
            const featuredIds = new Set(todaysPicks.map((p) => p.hero.hero_id));
            const extraKeep = heroPool.keep.filter((h) => !featuredIds.has(h.hero_id));
            return (
              <div className="order-5 df-card rounded-2xl p-4 lg:p-5 shadow-xl space-y-4 lg:space-y-5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#D6AD55]" />
                    <h2 className="text-base font-black text-white tracking-tight">
                      Picks de Hoy &amp; Pool Personal (30 días)
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/heroes/${accountId}`)}
                    className="text-[11px] font-bold text-amber-400 hover:text-amber-300 transition"
                  >
                    Ver todos mis héroes →
                  </button>
                </div>

                {todaysPicks.length > 0 && (
                  <div className="divide-y divide-white/[0.05]">
                    {todaysPicks.map(({ hero, tag, tagColor, desc }) => {
                      const wr = Math.round((hero.win / hero.games) * 100);
                      return (
                        <div
                          key={hero.hero_id}
                          onClick={() => navigate('/draft')}
                          className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.02] rounded-xl px-2 -mx-2 transition"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <HeroIcon heroId={hero.hero_id} size="md" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-black text-white">{getHeroName(hero.hero_id)}</span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${tagColor}`}>
                                  {tag}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 mt-0.5 truncate">{desc}</p>
                            </div>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <div className="text-sm font-black font-mono text-emerald-400">{wr}%</div>
                            <div className="text-[10px] text-slate-500 font-mono">{hero.games}g</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                  <div className="bg-[#0d0b09]/85 border border-emerald-500/20 rounded-xl p-3.5 space-y-2.5">
                    <div className="text-[11px] font-black text-emerald-400 uppercase tracking-wider">
                      {todaysPicks.length > 0 ? 'Otros Fuertes (≥55% WR)' : 'Seguir Jugando (≥55% WR)'}
                    </div>
                    {extraKeep.length === 0 ? (
                      <p className="text-[11px] text-slate-500">
                        {heroPool.keep.length > 0
                          ? 'Tus mejores héroes ya están destacados arriba.'
                          : 'Sin héroes en este rango (mín. 3 partidas).'}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {extraKeep.map((h) => (
                          <div key={h.hero_id} className="flex items-center gap-2 bg-[#171310] border border-white/[0.06] rounded-lg px-2 py-1" title={getHeroName(h.hero_id)}>
                            <HeroIcon heroId={h.hero_id} size="sm" />
                            <span className="text-xs font-mono font-bold text-emerald-300">{h.wr}%</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#0d0b09]/85 border border-amber-500/20 rounded-xl p-3.5 space-y-2.5">
                    <div className="text-[11px] font-black text-amber-400 uppercase tracking-wider">
                      Practicar Más (45–54% WR)
                    </div>
                    {heroPool.practice.length === 0 ? (
                      <p className="text-[11px] text-slate-500">Sin héroes en este rango (mín. 3 partidas).</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {heroPool.practice.map((h) => (
                          <div key={h.hero_id} className="flex items-center gap-2 bg-[#171310] border border-white/[0.06] rounded-lg px-2 py-1" title={getHeroName(h.hero_id)}>
                            <HeroIcon heroId={h.hero_id} size="sm" />
                            <span className="text-xs font-mono font-bold text-amber-300">{h.wr}%</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#0d0b09]/85 border border-rose-500/20 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-black text-rose-400 uppercase tracking-wider">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Evitar por Ahora (&lt;45% WR)</span>
                    </div>
                    {heroPool.avoid.length === 0 ? (
                      <p className="text-[11px] text-slate-500">Sin héroes en este rango (mín. 3 partidas).</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {heroPool.avoid.map((h) => (
                          <div key={h.hero_id} className="flex items-center gap-2 bg-[#171310] border border-white/[0.06] rounded-lg px-2 py-1" title={getHeroName(h.hero_id)}>
                            <HeroIcon heroId={h.hero_id} size="sm" />
                            <span className="text-xs font-mono font-bold text-rose-300">{h.wr}%</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/draft')}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-sm transition"
                >
                  <Swords className="w-4 h-4" />
                  <span>Iniciar Draft ahora</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })()}

          {/* Últimos N días — mobile card (reference style, with the
              desktop chart's Todos/Ranked/Turbo + 7/14/21/30d controls) */}
          <div className="order-6 lg:hidden">
            <h2 className="df-section-title text-lg mb-2.5">Últimos {chartDays} días</h2>
            <div className="df-card rounded-2xl p-4 shadow-xl">
              <div className="flex items-center gap-2 flex-wrap mb-4" data-no-swipe>
                <div className="flex items-center gap-0.5 bg-[#0d0b09] p-1 rounded-xl border border-white/[0.08]">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'ranked', label: 'Ranked' },
                      { id: 'turbo', label: 'Turbo' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setChartMode(mode.id)}
                      aria-pressed={chartMode === mode.id}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        chartMode === mode.id
                          ? 'bg-sky-500 text-slate-950 font-black shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-0.5 bg-[#0d0b09] p-1 rounded-xl border border-white/[0.08]">
                  {([7, 14, 21, 30] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setChartDays(d)}
                      aria-pressed={chartDays === d}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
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

              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-5xl font-black font-mono text-emerald-400 leading-none">{period.wins}</span>
                  <span className="text-3xl font-black text-slate-500 leading-none">–</span>
                  <span className="text-5xl font-black font-mono text-rose-400 leading-none">{period.losses}</span>
                </div>
                <div>
                  <div className="text-base font-black text-white leading-tight">{period.winRate}% de victorias</div>
                  {period.deltaPts !== null && (
                    <div className={`text-sm font-bold leading-tight ${period.deltaPts >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {period.deltaPts >= 0 ? '+' : ''}{period.deltaPts} pts vs {chartDays === 7 ? 'semana anterior' : 'período anterior'}
                    </div>
                  )}
                </div>
              </div>

              {period.total === 0 ? (
                <p className="text-sm text-slate-400 mt-4">
                  Sin partidas {chartMode === 'ranked' ? 'Ranked' : chartMode === 'turbo' ? 'Turbo' : ''} en los últimos {chartDays} días.
                </p>
              ) : (
                <div className={`flex items-end mt-5 ${chartDays <= 7 ? 'gap-2' : 'gap-1'}`} style={{ height: '110px' }} data-no-swipe>
                  {period.days.map((day) => {
                    const total = day.wins + day.losses;
                    const hPct = total > 0 ? Math.max(14, Math.round((total / period.maxDayTotal) * 100)) : 4;
                    const winPct = total > 0 ? Math.round((day.wins / total) * 100) : 0;
                    const startLabel = day.date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
                    const dateLabel = day.spanDays > 1
                      ? `${startLabel} a ${new Date(day.date.getFullYear(), day.date.getMonth(), day.date.getDate() + day.spanDays - 1).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}`
                      : startLabel;
                    return (
                      <div key={day.date.toISOString()} className="flex flex-col items-center gap-1.5 flex-1 h-full justify-end min-w-0">
                        <div
                          className="w-full rounded-lg overflow-hidden flex flex-col"
                          style={{ height: `${hPct}%` }}
                          role="img"
                          aria-label={`${dateLabel}: ${day.wins} victorias, ${day.losses} derrotas`}
                          title={`${dateLabel}: ${day.wins}V – ${day.losses}D`}
                        >
                          {total > 0 ? (
                            <>
                              <div className="w-full bg-rose-500" style={{ height: `${100 - winPct}%` }} />
                              <div className="w-full bg-emerald-500 flex-1" style={{ height: `${winPct}%` }} />
                            </>
                          ) : (
                            <div className="w-full h-full bg-slate-700/50 rounded-full" />
                          )}
                        </div>
                        <span className={`font-mono text-slate-400 font-bold leading-none select-none ${chartDays <= 14 ? 'text-[11px]' : 'text-[9px]'}`}>{day.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {(period.bestHero || period.worstHero) && (
                <div className="mt-4 pt-3 border-t border-white/[0.06] space-y-2.5">
                  {period.bestHero && (
                    <div className="flex items-center gap-3">
                      {resolveHeroPortraitUrl(heroes, period.bestHero.heroId) ? (
                        <img src={resolveHeroPortraitUrl(heroes, period.bestHero.heroId)} alt={getHeroName(period.bestHero.heroId)} loading="lazy" decoding="async" className="w-14 h-9 rounded-lg object-cover border border-emerald-500/30 flex-shrink-0" />
                      ) : (
                        <HeroIcon heroId={period.bestHero.heroId} size="md" />
                      )}
                      <span className="font-bold text-sm text-white truncate flex-1">{getHeroName(period.bestHero.heroId)}</span>
                      <span className="font-mono text-sm text-slate-300">{period.bestHero.wins}–{period.bestHero.losses}</span>
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-black flex-shrink-0">En racha</span>
                    </div>
                  )}
                  {period.worstHero && (
                    <div className="flex items-center gap-3">
                      {resolveHeroPortraitUrl(heroes, period.worstHero.heroId) ? (
                        <img src={resolveHeroPortraitUrl(heroes, period.worstHero.heroId)} alt={getHeroName(period.worstHero.heroId)} loading="lazy" decoding="async" className="w-14 h-9 rounded-lg object-cover border border-rose-500/30 flex-shrink-0" />
                      ) : (
                        <HeroIcon heroId={period.worstHero.heroId} size="md" />
                      )}
                      <span className="font-bold text-sm text-white truncate flex-1">{getHeroName(period.worstHero.heroId)}</span>
                      <span className="font-mono text-sm text-slate-300">{period.worstHero.wins}–{period.worstHero.losses}</span>
                      <span className="px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] font-black flex-shrink-0">A descansar</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Activity Chart — Dota Plus style (desktop) */}
          <div className="order-6 df-card rounded-2xl p-4 lg:p-5 shadow-xl hidden lg:block">
            <div className="flex items-start justify-between gap-3 mb-5 flex-wrap">
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-black font-mono text-emerald-400 leading-none">{chartData.wins}</span>
                  <span className="text-3xl font-black text-slate-500 leading-none">–</span>
                  <span className="text-4xl font-black font-mono text-rose-400 leading-none">{chartData.losses}</span>
                </div>
                <div className="text-xs font-mono mt-1.5">
                  <span className={chartData.wr >= 50 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {chartData.wr}% de victorias
                  </span>
                  <span className="ml-2 text-slate-500">
                    {chartMode === 'ranked' ? '· Ranked ' : chartMode === 'turbo' ? '· Turbo ' : ''}· últimos {chartDays} días
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-0.5 bg-[#0d0b09] p-1 rounded-xl border border-white/[0.08]">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'ranked', label: 'Ranked' },
                      { id: 'turbo', label: 'Turbo' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setChartMode(mode.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                        chartMode === mode.id
                          ? 'bg-sky-500 text-slate-950 font-black shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-0.5 bg-[#0d0b09] p-1 rounded-xl border border-white/[0.08]">
                  {([7, 14, 21, 30] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setChartDays(d)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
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
            </div>

            <div className="flex items-end gap-[4px] overflow-x-auto" style={{ height: '90px' }}>
              {chartData.daysMap.map((day, idx) => {
                const total = day.wins + day.losses;
                const hPct = total > 0 ? Math.max(20, Math.round((total / chartData.maxDay) * 100)) : 5;
                const winPct = total > 0 ? Math.round((day.wins / total) * 100) : 0;
                const lossPct = 100 - winPct;
                const minW = chartDays <= 7 ? 36 : chartDays <= 14 ? 24 : chartDays <= 21 ? 18 : 14;
                return (
                  <div
                    key={idx}
                    className="flex flex-col items-center gap-[4px] flex-1 h-full justify-end"
                    style={{ minWidth: minW }}
                  >
                    <div
                      className="w-full rounded-[6px] overflow-hidden flex flex-col"
                      style={{ height: `${hPct}%` }}
                      title={`${day.label}: ${day.wins}V – ${day.losses}D`}
                    >
                      {total > 0 ? (
                        <>
                          <div className="w-full bg-rose-500" style={{ height: `${lossPct}%` }} />
                          <div className="w-full bg-emerald-500 flex-1" style={{ height: `${winPct}%` }} />
                        </>
                      ) : (
                        <div className="w-full h-full bg-slate-800/40" />
                      )}
                    </div>
                    <span className={`font-mono text-slate-500 leading-none select-none ${chartDays <= 7 ? 'text-[10px]' : chartDays <= 14 ? 'text-[9px]' : 'text-[8px]'}`}>
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-4 mt-3 text-[11px] font-mono text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                Victoria
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                Derrota
              </span>
            </div>
          </div>
          {/* Racha de Resultados (últimas 20 partidas) + Balance V/D + Tilt Detector */}
          {matches.length > 0 && (
            <div className="order-7 df-card rounded-2xl p-4 lg:p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-black text-white tracking-tight">Racha de Resultados</h2>
                  <div className="flex items-center gap-0.5 bg-[#0d0b09] p-1 rounded-xl border border-white/[0.08]">
                    {(
                      [
                        { id: 'all', label: 'Todos' },
                        { id: 'ranked', label: 'Ranked' },
                        { id: 'turbo', label: 'Turbo' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setStreakMode(mode.id)}
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-all ${
                          streakMode === mode.id
                            ? 'bg-sky-500 text-slate-950 font-black shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="text-slate-500">últimas {resultStreak.pills.length} partidas:</span>
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">
                    {resultStreak.wins}V
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 font-bold">
                    {resultStreak.losses}D
                  </span>
                  <span
                    className={`font-bold ${
                      resultStreak.wr >= 50 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    ({resultStreak.wr}%)
                  </span>
                </div>
              </div>

              {resultStreak.pills.length === 0 ? (
                <p className="text-xs text-slate-500 font-mono py-2">
                  No hay partidas {streakMode === 'ranked' ? 'Ranked' : 'Turbo'} en las últimas 200 partidas.
                </p>
              ) : (
                <>
                  {/* Pills V/D */}
              <div className="flex flex-wrap gap-1.5">
                {resultStreak.pills.map((won, i) => (
                  <div
                    key={i}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-black border ${
                      won
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    }`}
                    title={i === 0 ? 'Última partida' : `Hace ${i + 1} partidas`}
                  >
                    {won ? 'V' : 'D'}
                  </div>
                ))}
              </div>

              {/* Contador de racha actual + resumen V/D */}
              <div className="flex items-center justify-between gap-2 flex-wrap text-xs font-mono">
                <div>
                  {resultStreak.consecutiveLosses > 0 ? (
                    <span className="text-rose-400 font-bold">
                      Racha actual: {resultStreak.consecutiveLosses} derrota{resultStreak.consecutiveLosses > 1 ? 's' : ''} consecutiva{resultStreak.consecutiveLosses > 1 ? 's' : ''}
                    </span>
                  ) : resultStreak.winRun > 0 ? (
                    <span className="text-emerald-400 font-bold">
                      Racha actual: {resultStreak.winRun} victoria{resultStreak.winRun > 1 ? 's' : ''} consecutiva{resultStreak.winRun > 1 ? 's' : ''}
                    </span>
                  ) : null}
                </div>
                <span className="text-slate-400">
                  Balance: <strong className="text-emerald-400">{resultStreak.wins} victorias</strong> · <strong className="text-rose-400">{resultStreak.losses} derrotas</strong>
                </span>
              </div>

              {/* Banner de tilt si ≥5 derrotas consecutivas */}
              {resultStreak.tilt && (
                <div className="flex items-start gap-3 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3">
                  <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-black text-amber-300">
                      {resultStreak.consecutiveLosses} derrotas consecutivas
                    </p>
                    <p className="text-xs text-amber-400/70 mt-0.5">
                      Considera tomar un descanso antes de la próxima partida. El tilt empeora el rendimiento.
                    </p>
                  </div>
                </div>
              )}
                </>
              )}
            </div>
          )}

          {/* Matchups: Nemesis & Prey */}
          <div className="order-8"><NemesisAndPrey accountId={accountId} /></div>

        </div>
      )}
    </div>
  );
};

export default ProfilePage;
