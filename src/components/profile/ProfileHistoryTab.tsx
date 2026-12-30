import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Trophy, Shield, History } from 'lucide-react';
import { getPlayerRatings } from '../../api/opendota';
import type { HeroRanking, HeroStats, Player, PlayerCount, RecentMatch } from '../../api/types';
import { useConstants } from '../../hooks/useConstants';
import { formatExactDate, formatTimeAgo, getRankName } from '../../utils/formatting';
import HeroIcon from '../common/HeroIcon';
import RecentMatches from '../dashboard/RecentMatches';
import PlayerBreakdownStats from '../dashboard/PlayerBreakdownStats';

interface ProfileHistoryTabProps {
  variant?: 'history'|'analysis'|'records';
  accountId: number;
  player: Player | null;
  rankings: HeroRanking[];
  heroes: HeroStats[];
  counts?: PlayerCount | null;
  countsLoading?: boolean;
  matches: RecentMatch[];
  matchesLoading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
}

export const ProfileHistoryTab: React.FC<ProfileHistoryTabProps> = ({
  accountId,
  player,
  rankings,
  heroes,
  counts = null,
  countsLoading = false,
  matches,
  matchesLoading,
  loadingMore,
  hasMore,
  onLoadMore,
  variant='history',
}) => {
  const { getHeroName } = useConstants();
  const [ratings, setRatings] = useState<
    Array<{ account_id: number; match_id: number; rank_tier: number; time: number }>
  >([]);
  const [ratingsLoading, setRatingsLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setRatingsLoading(true);
    // Defer this secondary request so entering Historial paints the match
    // list first instead of competing with the OpenDota rate-limit queue.
    const timer = setTimeout(() => {
    getPlayerRatings(accountId)
      .then((res) => {
        if (active) setRatings(Array.isArray(res) ? res : []);
      })
      .catch(() => {
        if (active) setRatings([]);
      })
      .finally(() => {
        if (active) setRatingsLoading(false);
      });
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [accountId]);

  const topRankings = useMemo(() => {
    return [...rankings]
      .filter((r) => typeof r.percent_rank === 'number' && r.score > 0)
      .sort((a, b) => b.percent_rank - a.percent_rank || b.score - a.score)
      .slice(0, 3);
  }, [rankings]);

  const mostPlayedHeroes = useMemo(() => {
    return [...heroes]
      .filter((h) => h.games > 0)
      .sort((a, b) => b.games - a.games)
      .slice(0, 6);
  }, [heroes]);

  const steamProfileUrl = player?.profile?.profileurl;

  return (
    <div className="space-y-3 lg:space-y-6">
      {variant==='history' && (<div>
        <h1 className="df-page-title">Historial de Partidas</h1>
        <p className="df-page-sub">Todas tus partidas en un solo lugar</p>
      </div>)}

      {variant==='records' && (<>{/* 1. Historial de Rango */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-amber-400" />
            <h2 className="df-section-title">Historial de Rango</h2>
          </div>
          {steamProfileUrl && (
            <a
              href={steamProfileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D6AD55] hover:text-[#ECCA7D] transition"
            >
              <span>Abrir Perfil de Steam</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="df-card rounded-2xl p-3 lg:p-4 shadow-xl">
          {ratingsLoading ? (
            <p className="text-xs text-slate-500 font-mono">Cargando historial de rango...</p>
          ) : ratings.length === 0 ? (
            <p className="text-xs text-slate-400">Sin historial de rango disponible en OpenDota.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {ratings.slice(-10).reverse().map((r, idx) => (
                <div
                  key={`${r.match_id}-${idx}`}
                  className="px-3 py-1.5 rounded-xl bg-[#0d0b09] border border-[#D6AD55]/20 text-xs font-mono"
                >
                  <span className="font-bold text-amber-300">{getRankName(r.rank_tier)}</span>
                  <span className="text-slate-500 ml-2">{formatExactDate(r.time)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      </>)}
      {variant==='analysis' && (<>{/* 2. Mejores Rankings de Héroes */}
      {topRankings.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <h2 className="df-section-title">Mejores Rankings de Héroes</h2>
          </div>

          <div className="df-card rounded-2xl divide-y divide-white/[0.05] shadow-xl overflow-hidden">
            {topRankings.map((r) => {
              const topPct = Math.max(0.1, (1 - r.percent_rank) * 100).toFixed(1);
              return (
                <div
                  key={r.hero_id}
                  className="px-3 py-2 lg:px-4 lg:py-3 flex items-center gap-2.5 lg:gap-3.5 hover:bg-white/[0.02] transition"
                >
                  <HeroIcon heroId={r.hero_id} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-black text-white truncate">
                      {getHeroName(r.hero_id)}
                    </div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5">
                      Top {topPct}% · Score {r.score.toFixed(1)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Héroes Más Jugados */}
      {mostPlayedHeroes.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#D6AD55]" />
              <h2 className="df-section-title">Héroes Más Jugados</h2>
            </div>
            <Link
              to={`/heroes/${accountId}`}
              className="text-xs font-bold text-amber-400 hover:text-amber-300 transition"
            >
              Ver todos ({heroes.length}) →
            </Link>
          </div>

          <div className="df-card rounded-2xl divide-y divide-white/[0.05] shadow-xl overflow-hidden">
            {mostPlayedHeroes.map((h) => {
              const wr = h.games > 0 ? ((h.win / h.games) * 100).toFixed(1) : '0.0';
              const wrNum = Number(wr);
              return (
                <div
                  key={h.hero_id}
                  className="px-3 py-2 lg:px-4 lg:py-3 flex items-center justify-between gap-2.5 lg:gap-3 hover:bg-white/[0.02] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <HeroIcon heroId={h.hero_id} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-black text-white truncate">
                        {getHeroName(h.hero_id)}
                      </div>
                      <div className="text-xs font-mono text-slate-400 mt-0.5">
                        {h.games} partidas
                        {h.last_played ? ` · ${formatTimeAgo(h.last_played)}` : ''}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`text-sm font-black font-mono flex-shrink-0 ${
                      wrNum >= 55
                        ? 'text-emerald-400'
                        : wrNum >= 48
                          ? 'text-slate-200'
                          : 'text-rose-400'
                    }`}
                  >
                    {wr}%
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <PlayerBreakdownStats counts={counts} loading={countsLoading} accountId={accountId} />

      </>)}
      {variant==='history' && (<>{/* 4. Partidas Recientes */}
      <RecentMatches
        matches={matches}
        loading={matchesLoading}
        hasMore={hasMore}
        onLoadMore={onLoadMore}
        loadingMore={loadingMore}
      /></>)}
    </div>
  );
};

export default ProfileHistoryTab;
