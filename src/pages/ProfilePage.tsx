import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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
} from 'lucide-react';
import { usePlayer } from '../hooks/usePlayer';
import { usePlayerContext } from '../context/PlayerContext';
import { useMatches } from '../hooks/useMatches';
import BattleReportTab from '../components/profile/BattleReportTab';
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

export const ProfilePage: React.FC = () => {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const accountId = routeAccountId ? Number(routeAccountId) : null;

  const [mainTab, setMainTab] = useState<'profile' | 'history' | 'battlereport' | 'analysis'>('profile');
  const { player } = usePlayerContext();
  const { winLoss, heroes: playerHeroes, rankings, loading: playerLoading } = usePlayer(accountId);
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

  const chartData = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    const cutoff = now - chartDays * 86400;
    const recent = matches.filter((m) => {
      if (m.start_time < cutoff) return false;
      if (chartMode === 'turbo') return m.game_mode === 23;
      if (chartMode === 'ranked') return m.lobby_type === 7 && m.game_mode !== 23;
      return true;
    });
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
    const filtered = matches.filter((m) => {
      if (streakMode === 'turbo') return m.game_mode === 23;
      if (streakMode === 'ranked') return m.lobby_type === 7 && m.game_mode !== 23;
      return true;
    });
    const last20 = filtered.slice(0, 20);
    const pills = last20.map((m) => didWin(m.player_slot, m.radiant_win));
    const wins = pills.filter(Boolean).length;
    const losses = pills.length - wins;
    const wr = pills.length > 0 ? Math.round((wins / pills.length) * 100) : 0;

    let consecutiveLosses = 0;
    for (const won of pills) {
      if (!won) consecutiveLosses++;
      else break;
    }

    let winRun = 0;
    for (const won of pills) {
      if (won) winRun++;
      else break;
    }

    return {
      pills,
      wins,
      losses,
      wr,
      winRun,
      consecutiveLosses,
      tilt: consecutiveLosses >= 5,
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
    <div className="space-y-6">
      {/* Top-level Hoy / Historial / Análisis Pro Switcher */}
      <div className="flex items-center gap-1.5 bg-[#0b0e16] p-1.5 rounded-2xl border border-white/[0.08] w-fit flex-wrap">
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
          <span>Hoy</span>
        </button>
        <button
          type="button"
          onClick={() => setMainTab('history')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            mainTab === 'history'
              ? 'bg-sky-500 text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Historial</span>
        </button>
        <button
          type="button"
          onClick={() => setMainTab('battlereport')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
            mainTab === 'battlereport'
              ? 'bg-emerald-500 text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Battle Report</span>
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
      ) : mainTab === 'battlereport' ? (
        <BattleReportTab matches={matches} heroes={heroes} />
      ) : mainTab === 'history' ? (
        <ProfileHistoryTab
          accountId={accountId}
          player={player}
          rankings={rankings}
          heroes={playerHeroes}
          matches={matches}
          matchesLoading={matchesLoading}
          loadingMore={loadingMore}
          hasMore={hasMore}
          onLoadMore={loadMore}
        />
      ) : (
        <div className="space-y-6">
          {/* Player Summary Card with Official Rank Medal */}
          {(() => {
            const medal = getRankMedalIcons(player?.rank_tier ?? null);
            return (
              <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-5 shadow-xl">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {player?.profile?.avatarfull && (
                      <img
                        src={player.profile.avatarfull}
                        alt={player.profile.personaname}
                        className="w-14 h-14 rounded-full border border-white/15 object-cover flex-shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h1 className="text-lg sm:text-xl font-black text-white tracking-tight truncate">
                        {player?.profile?.personaname || `Jugador #${accountId}`}
                      </h1>
                      <p className="text-xs sm:text-sm font-bold text-amber-400 truncate">
                        {getRankName(player?.rank_tier ?? null)}
                        {player?.leaderboard_rank ? ` · Top #${player.leaderboard_rank}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Official Valve Rank Medal Emblem */}
                  <div
                    className="relative w-14 h-14 flex-shrink-0 flex items-center justify-center"
                    title={getRankName(player?.rank_tier ?? null)}
                  >
                    <img
                      src={medal.iconUrl}
                      alt={getRankName(player?.rank_tier ?? null)}
                      className="w-12 h-12 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]"
                    />
                    {medal.starUrl && (
                      <img
                        src={medal.starUrl}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 m-auto w-12 h-12 object-contain pointer-events-none"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4 pt-4 mt-4 border-t border-white/[0.06]">
                  <div>
                    <div className={`text-lg font-black font-mono ${Number(overallWr) >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {overallWr}%
                    </div>
                    <div className="text-[11px] text-slate-400">Victorias %</div>
                  </div>
                  <div>
                    <div className="text-lg font-black font-mono text-white">{totalMatches}</div>
                    <div className="text-[11px] text-slate-400">Partidas</div>
                  </div>
                  <div>
                    <div className="text-lg font-black font-mono text-slate-100">
                      {winLoss?.win || 0}-{winLoss?.lose || 0}
                    </div>
                    <div className="text-[11px] text-slate-400">W-L</div>
                  </div>
                </div>
              </div>
            );
          })()}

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
                className={`relative overflow-hidden rounded-2xl p-5 shadow-xl border ${
                  lastMatchWon
                    ? 'bg-gradient-to-br from-[#11211d] via-[#0d151b] to-[#0a0d14] border-emerald-500/25'
                    : 'bg-gradient-to-br from-[#23131e] via-[#13121c] to-[#0b0d14] border-rose-500/25'
                }`}
              >
                {/* Header: ÚLTIMA PARTIDA · AYER HH:mm · NUEVA */}
                <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 uppercase tracking-wider mb-3 flex-wrap">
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
                  <div className="space-y-2 flex-1 min-w-0">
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
                    </div>

                    <h2 className="text-2xl font-black text-white tracking-tight leading-tight">
                      {headline}
                    </h2>

                    {summaryText && (
                      <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed max-w-md">
                        {summaryText}
                      </p>
                    )}
                  </div>

                  {/* Floating Unobstructed Full-Body Hero Render */}
                  <div className="relative flex-shrink-0 w-32 h-36 sm:w-48 sm:h-48 flex items-center justify-center">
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
                <div className="grid grid-cols-4 gap-3 pt-4 mt-2 border-t border-white/[0.06]">
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Bajas</div>
                    <div className="text-lg font-black font-mono text-white">{lastMatch.kills}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Muertes</div>
                    <div className="text-lg font-black font-mono text-rose-400">{lastMatch.deaths}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Asistencias</div>
                    <div className="text-lg font-black font-mono text-white">{lastMatch.assists}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Duración</div>
                    <div className="text-lg font-black font-mono text-slate-100">
                      {formatDuration(lastMatch.duration)}
                    </div>
                  </div>
                </div>

                {/* Primary CTA + Share */}
                <div className="mt-4 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigate(`/match/${lastMatch.match_id}`)}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-sm transition shadow-md"
                  >
                    <span>{lastMatchWon ? 'Ver análisis de la victoria' : 'Ver por qué perdiste'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleShareMatch}
                    title="Compartir partida"
                    aria-label="Compartir partida"
                    className="w-11 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 flex items-center justify-center transition flex-shrink-0"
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
          <div className="bg-gradient-to-r from-amber-500/10 via-[#111520] to-[#0c0f16] border border-amber-500/25 rounded-2xl px-5 py-3.5 flex items-center justify-between">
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
              <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-5 shadow-xl space-y-5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-sky-400" />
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
                  <div className="bg-[#090c12]/80 border border-emerald-500/20 rounded-xl p-3.5 space-y-2.5">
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
                          <div key={h.hero_id} className="flex items-center gap-2 bg-[#0e121a] border border-white/[0.06] rounded-lg px-2 py-1" title={getHeroName(h.hero_id)}>
                            <HeroIcon heroId={h.hero_id} size="sm" />
                            <span className="text-xs font-mono font-bold text-emerald-300">{h.wr}%</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#090c12]/80 border border-amber-500/20 rounded-xl p-3.5 space-y-2.5">
                    <div className="text-[11px] font-black text-amber-400 uppercase tracking-wider">
                      Practicar Más (45–54% WR)
                    </div>
                    {heroPool.practice.length === 0 ? (
                      <p className="text-[11px] text-slate-500">Sin héroes en este rango (mín. 3 partidas).</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {heroPool.practice.map((h) => (
                          <div key={h.hero_id} className="flex items-center gap-2 bg-[#0e121a] border border-white/[0.06] rounded-lg px-2 py-1" title={getHeroName(h.hero_id)}>
                            <HeroIcon heroId={h.hero_id} size="sm" />
                            <span className="text-xs font-mono font-bold text-amber-300">{h.wr}%</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#090c12]/80 border border-rose-500/20 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-black text-rose-400 uppercase tracking-wider">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Evitar por Ahora (&lt;45% WR)</span>
                    </div>
                    {heroPool.avoid.length === 0 ? (
                      <p className="text-[11px] text-slate-500">Sin héroes en este rango (mín. 3 partidas).</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {heroPool.avoid.map((h) => (
                          <div key={h.hero_id} className="flex items-center gap-2 bg-[#0e121a] border border-white/[0.06] rounded-lg px-2 py-1" title={getHeroName(h.hero_id)}>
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

          {/* Activity Chart — Dota Plus style */}
          <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-5 shadow-xl">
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
                <div className="flex items-center gap-0.5 bg-[#090b10] p-1 rounded-xl border border-white/[0.08]">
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

                <div className="flex items-center gap-0.5 bg-[#090b10] p-1 rounded-xl border border-white/[0.08]">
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
            <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-black text-white tracking-tight">Racha de Resultados</h2>
                  <div className="flex items-center gap-0.5 bg-[#090b10] p-1 rounded-xl border border-white/[0.08]">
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
          <NemesisAndPrey accountId={accountId} />

          {/* Rendimiento por Rol */}
          {rolePerf.length > 0 && (
            <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-red-400" />
                  <h2 className="text-base font-black text-white tracking-tight">Rendimiento por Rol</h2>
                  <span className="text-xs text-slate-500 font-mono">(mín. 3 partidas)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMainTab('analysis')}
                  className="text-[11px] font-bold text-red-400 hover:text-red-300 transition"
                >
                  Detalle en Análisis Pro →
                </button>
              </div>
              <div className="space-y-2">
                {rolePerf.map((r) => {
                  const barW = Math.max(4, r.wr);
                  return (
                    <div key={r.role} className="flex items-center gap-3">
                      <div className="w-36 flex-shrink-0 text-xs font-semibold text-slate-300 truncate">{r.label}</div>
                      <div className="flex-1 relative h-5 bg-slate-900 rounded-full overflow-hidden">
                        <div
                          className={`absolute left-0 top-0 h-full rounded-full transition-all ${r.wr >= 55 ? 'bg-emerald-500' : r.wr >= 45 ? 'bg-amber-500' : 'bg-rose-500'}`}
                          style={{ width: `${barW}%` }}
                        />
                        <span className="absolute inset-0 flex items-center justify-center text-[11px] font-black font-mono text-white drop-shadow">
                          {r.wr}%
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-400 w-24 text-right flex-shrink-0">
                        {r.wins}V-{r.games - r.wins}D · {r.avgKda}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Top Héroes con KDA / GPM / XPM */}
          {topHeroesExtended.length > 0 && (
            <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-400" />
                <h2 className="text-base font-black text-white tracking-tight">Top Héroes — Métricas Medias</h2>
                <span className="text-xs text-slate-500 font-mono">(partidas recientes)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-500 uppercase tracking-wider border-b border-white/[0.06]">
                      <th className="text-left pb-2 font-bold">Héroe</th>
                      <th className="text-center pb-2 font-bold">Partidas</th>
                      <th className="text-center pb-2 font-bold">WR%</th>
                      <th className="text-center pb-2 font-bold">KDA</th>
                      <th className="text-center pb-2 font-bold">GPM</th>
                      <th className="text-center pb-2 font-bold">XPM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {topHeroesExtended.map((h) => (
                      <tr key={h.heroId} className="hover:bg-white/[0.02] transition">
                        <td className="py-2 pr-2">
                          <div className="flex items-center gap-2">
                            <HeroIcon heroId={h.heroId} size="sm" />
                            <span className="font-semibold text-slate-200 truncate max-w-[90px]">{getHeroName(h.heroId)}</span>
                          </div>
                        </td>
                        <td className="py-2 text-center font-mono text-slate-300">{h.games}</td>
                        <td className={`py-2 text-center font-mono font-bold ${h.wr >= 55 ? 'text-emerald-400' : h.wr >= 45 ? 'text-amber-400' : 'text-rose-400'}`}>
                          {h.wr}%
                        </td>
                        <td className="py-2 text-center font-mono text-slate-300">{h.avgKda}</td>
                        <td className="py-2 text-center font-mono text-amber-300">{h.avgGpm ?? 'N/D'}</td>
                        <td className="py-2 text-center font-mono text-sky-300">{h.avgXpm ?? 'N/D'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Previous Recent Matches (excludes lastMatch already highlighted at the top) */}
          {matches.length > 1 && (
            <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-slate-400" />
                  <h2 className="text-base font-black text-white tracking-tight">Partidas anteriores recientes</h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/dashboard/${accountId}`)}
                  className="text-[11px] font-bold text-amber-400 hover:text-amber-300 transition"
                >
                  Historial completo →
                </button>
              </div>
              <div className="divide-y divide-white/[0.05]">
                {matches.slice(1, 4).map((m) => {
                  const won = didWin(m.player_slot, m.radiant_win);
                  return (
                    <button
                      key={m.match_id}
                      type="button"
                      onClick={() => navigate(`/match/${m.match_id}`)}
                      className="w-full py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] rounded-xl px-2 -mx-2 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <HeroIcon heroId={m.hero_id} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] font-black ${won ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {won ? 'V' : 'D'}
                            </span>
                            <span className="text-xs font-bold text-white truncate">{getHeroName(m.hero_id)}</span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {formatDuration(m.duration)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-xs font-mono font-bold text-slate-300">
                          {m.kills}/{m.deaths}/{m.assists}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ProfilePage;
