import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  Calendar,
  ChevronRight,
  CheckCircle2,
  Swords,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { RecentMatch } from '../../api/types';
import { requestParse } from '../../api/opendota';
import { watchParse } from '../../utils/parseCoordinator';
import HeroIcon from '../common/HeroIcon';
import KDABadge from '../common/KDABadge';
import {
  formatDuration,
  formatMatchDateTime,
  formatTimeAgo,
  formatMatchTypeLabel,
  getGameModeName,
  getLobbyTypeName,
  didWin,
  isRadiant,
} from '../../utils/formatting';
import { useConstants } from '../../hooks/useConstants';
import { getCachedMatchFromDb } from '../../utils/matchCacheDb';
import { detectMatchMvp } from '../../utils/matchAnalytics';
import { useNotifications } from '../../context/NotificationContext';
import { rememberManualParse } from '../../utils/manualParse';
import { formatMatchNotificationBody } from '../../utils/notifications';
import { HISTORY_PAGE_SIZE, nextVisibleCount } from '../../utils/historyPaging';

interface RecentMatchesProps {
  matches: RecentMatch[];
  loading?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  loadingMore?: boolean;
}

export const RecentMatches: React.FC<RecentMatchesProps> = ({
  matches,
  loading = false,
  hasMore = false,
  onLoadMore,
  loadingMore = false,
}) => {
  const navigate = useNavigate();
  const { getHeroName } = useConstants();
  const { sendNotification, currentAccountId } = useNotifications();
  const [filter, setFilter] = useState<'all' | 'win' | 'loss'>('all');
  // Historial: 20 partidas al abrir y de 20 en 20 con «Cargar más»,
  // en móvil y PC. Menos filas montadas = entrada y scroll más ligeros.
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);
  const [isCardLayout, setIsCardLayout] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  useEffect(() => {
    // matchMedia solo avisa al cruzar el breakpoint, no en cada resize.
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsCardLayout(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const pageSize = HISTORY_PAGE_SIZE;
  const [parseStates, setParseStates] = useState<
    Record<number, 'idle' | 'requesting' | 'polling' | 'parsed' | 'error'>
  >({});
  const [jmvMatchIds, setJmvMatchIds] = useState<Record<number, boolean>>({});
  const parseUnsubRef = useRef<Record<number, () => void>>({});

  useEffect(() => {
    const unsubs = parseUnsubRef.current;
    return () => {
      Object.values(unsubs).forEach((unsub) => unsub());
    };
  }, []);

  useEffect(() => {
    let active = true;
    const checkCachedJmv = async () => {
      const next: Record<number, boolean> = {};
      await Promise.all(
        matches.slice(0, HISTORY_PAGE_SIZE).map(async (m) => {
          try {
            const cached = await getCachedMatchFromDb(m.match_id);
            if (cached?.data && detectMatchMvp(cached.data)?.player_slot === m.player_slot) {
              next[m.match_id] = true;
            }
          } catch {
            // ignore cache read errors
          }
        })
      );
      if (active) setJmvMatchIds(next);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (matches.length > 0) {
      // Defer the IndexedDB scan so first paint of the list is not competing.
      timer = setTimeout(() => void checkCachedJmv(), 250);
    }
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [matches]);

  const handleRequestParse = async (matchId: number) => {
    const current = parseStates[matchId];
    if (current === 'requesting' || current === 'polling' || current === 'parsed') return;

    setParseStates((prev) => ({ ...prev, [matchId]: 'requesting' }));
    try {
      rememberManualParse(matchId, currentAccountId);
      const parseResponse = await requestParse(matchId);
      setParseStates((prev) => ({ ...prev, [matchId]: 'polling' }));

      // A1: un solo vigilante por partida, compartido con detalle y App.
      parseUnsubRef.current[matchId] = watchParse(matchId, {
        accountId: currentAccountId,
        jobId: parseResponse?.job?.jobId ?? null,
        persistent: true,
        onParsed: (detail) => {
          delete parseUnsubRef.current[matchId];
          setParseStates((prev) => ({ ...prev, [matchId]: 'parsed' }));
          // Parseo manual: avisar siempre, sin restricción de antigüedad.
          const me = detail.players?.find((pl) => String(pl.account_id) === String(currentAccountId));
          const row = matches.find((m) => m.match_id === matchId);
          sendNotification('🔬 ¡Análisis listo!',
            formatMatchNotificationBody({ profileName: me?.personaname, heroName: getHeroName(me?.hero_id ?? row?.hero_id ?? 0),
              kills: me?.kills ?? row?.kills, deaths: me?.deaths ?? row?.deaths, assists: me?.assists ?? row?.assists,
              player_slot: me?.player_slot ?? row?.player_slot, radiant_win: detail.radiant_win, start_time: detail.start_time },
              'Análisis listo. Toca para verla.'),
            { tag: `parsed_${matchId}`, accountId: currentAccountId, profileName: me?.personaname, data: { matchId }, force: true });
        },
        onTimeout: () => {
          delete parseUnsubRef.current[matchId];
          setParseStates((prev) => ({ ...prev, [matchId]: 'idle' }));
        },
      });
    } catch {
      setParseStates((prev) => ({ ...prev, [matchId]: 'error' }));
    }
  };

  const renderParseButton = (matchId: number, isParsed: boolean) => {
    if (isParsed) return null;
    const status = parseStates[matchId] || 'idle';
    const isBusy = status === 'requesting' || status === 'polling';

    return (
      <button
        type="button"
        onClick={(e) => {
          // Parsear no navega: la tarjeta entera abre la partida.
          e.stopPropagation();
          void handleRequestParse(matchId);
        }}
        disabled={isBusy}
        title="Solicitar parseo de replay a OpenDota"
        className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg border transition-all ${
          status === 'error'
            ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
            : isBusy
            ? 'bg-[#D6AD55]/15 border-[#D6AD55]/35 text-[#ECCA7D] cursor-wait'
            : 'bg-[#D6AD55]/10 hover:bg-[#D6AD55]/20 border-[#D6AD55]/35 hover:border-[#D6AD55]/60 text-[#ECCA7D]'
        }`}
      >
        {isBusy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Sparkles className="w-3.5 h-3.5" />
        )}
        <span>
          {status === 'requesting'
            ? 'Enviando...'
            : status === 'polling'
            ? 'Parseando...'
            : status === 'error'
            ? 'Reintentar'
            : 'Parsear'}
        </span>
      </button>
    );
  };

  const filteredMatches = useMemo(
    () =>
      matches.filter((m) => {
        const won = didWin(m.player_slot, m.radiant_win);
        if (filter === 'win') return won;
        if (filter === 'loss') return !won;
        return true;
      }),
    [matches, filter]
  );
  const visibleMatches = filteredMatches.slice(0, visibleCount);
  const hasHiddenMatches = visibleMatches.length < filteredMatches.length;

  const changeFilter = (next: 'all' | 'win' | 'loss') => {
    setFilter(next);
    setVisibleCount(pageSize);
  };

  return (
    <div className="df-card p-3 sm:p-6 shadow-xl transition-all duration-300">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 lg:gap-4 mb-2.5 lg:mb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-[#D6AD55]/12 border border-[#D6AD55]/35">
            <Swords className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="df-section-title text-lg">Partidas Recientes</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-white/[0.06] text-amber-300 font-mono font-bold border border-white/10">
                {matches.length}
              </span>
            </div>
            <span className="text-[11px] text-slate-400 font-mono">Historial competitivo y métricas de impacto</span>
          </div>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-1 bg-[#090A0D] p-1.5 rounded-xl border border-[#D6AD55]/25 text-xs font-semibold">
          <button
            onClick={() => changeFilter('all')}
            className={`px-3 py-2 lg:px-3.5 lg:py-1.5 rounded-lg transition-all ${
              filter === 'all'
                ? 'bg-[#D6AD55] text-[#090A0D] font-black shadow-sm'
                : 'text-[#A6A09A] hover:text-[#F4F0E8]'
            }`}
          >
            Todas
          </button>
          <button
            onClick={() => changeFilter('win')}
            className={`px-3 py-2 lg:px-3.5 lg:py-1.5 rounded-lg transition-all ${
              filter === 'win'
                ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 font-bold'
                : 'text-[#A6A09A] hover:text-emerald-400'
            }`}
          >
            Victorias
          </button>
          <button
            onClick={() => changeFilter('loss')}
            className={`px-3 py-2 lg:px-3.5 lg:py-1.5 rounded-lg transition-all ${
              filter === 'loss'
                ? 'bg-rose-500/25 text-rose-300 border border-rose-500/40 font-bold'
                : 'text-[#A6A09A] hover:text-rose-400'
            }`}
          >
            Derrotas
          </button>
        </div>
      </div>

      {filteredMatches.length === 0 ? (
        <div className="text-center py-12 text-slate-500 font-medium">
          No se encontraron partidas con el filtro seleccionado.
        </div>
      ) : (
        <>
          {/* Mobile Card View (< md) — only this list mounts on phones */}
          {isCardLayout && (
          <div className="space-y-2">
            {visibleMatches.map((match) => {
              const won = didWin(match.player_slot, match.radiant_win);
              const radiant = isRadiant(match.player_slot);
              const heroName = getHeroName(match.hero_id);
              const isParsed =
                Boolean(match.version != null && match.version > 0) ||
                parseStates[match.match_id] === 'parsed';

              return (
                <div
                  key={match.match_id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Abrir partida con ${heroName}`}
                  onClick={() => navigate(`/match/${match.match_id}`)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      navigate(`/match/${match.match_id}`);
                    }
                  }}
                  className={`df-match-card bg-white/[0.04] border rounded-2xl px-3 py-2.5 space-y-2 transition cursor-pointer ${
                    won ? 'border-emerald-500/25 hover:border-emerald-500/45' : 'border-rose-500/25 hover:border-rose-500/45'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <HeroIcon heroId={match.hero_id} size="sm" />
                      <div className="min-w-0">
                        <div className="font-bold text-[13px] leading-tight text-slate-100 truncate flex items-center gap-1.5">
                          <span className="truncate">{heroName}</span>
                          {jmvMatchIds[match.match_id] && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 font-black text-[9px] tracking-wider flex-shrink-0">
                              ★ JMV
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] leading-snug text-slate-400 flex items-center gap-x-1.5 gap-y-0.5 font-mono flex-wrap">
                          <span className={radiant ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                            {radiant ? 'Radiant' : 'Dire'}
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1 text-slate-300 whitespace-nowrap">
                            <Calendar className="w-3 h-3 text-amber-500/80" />
                            {formatMatchDateTime(match.start_time)}
                          </span>
                          <span>•</span>
                          {/* Tipo de partida en cabecera: visible siempre,
                              ningún botón lo tapa ni lo trunca. */}
                          <span className="font-semibold text-amber-200/90 whitespace-nowrap">
                            {formatMatchTypeLabel(match.game_mode, match.lobby_type)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {isParsed && (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                          title="Partida analizada"
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          <span>Parseada</span>
                        </span>
                      )}
                      <span
                        className={`${won ? 'df-pill-win' : 'df-pill-loss'} flex-shrink-0`}
                      >
                        {won ? 'Victoria' : 'Derrota'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-md bg-[#171310] border border-white/[0.04] px-2.5 py-1.5">
                    <span className="text-[11.5px] font-mono whitespace-nowrap">
                      <span className="font-bold text-slate-100">{match.kills}/{match.deaths}/{match.assists}</span>
                      <span className="text-slate-500"> KDA · </span>
                      <span className="font-bold text-amber-400">{match.gold_per_min}</span>
                      <span className="text-sky-300">/{match.xp_per_min}</span>
                      <span className="text-slate-500"> · {formatDuration(match.duration)}</span>
                    </span>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {renderParseButton(match.match_id, isParsed)}
                      <ChevronRight className="w-4 h-4 text-amber-500/70" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          )}

          {/* Desktop Table View (>= md) — only this list mounts on larger screens */}
          {!isCardLayout && (
          <div className="overflow-x-auto -mx-4 px-4 sm:-mx-6 sm:px-6" data-no-swipe>
            <table className="df-table min-w-[760px]">
              <thead>
                <tr className="bg-[#0d0b09]/70">
                  <th>Resultado / Héroe</th>
                  <th>Modo</th>
                  <th className="text-center">Duración</th>
                  <th>KDA</th>
                  <th className="text-right">GPM / XPM</th>
                  <th className="text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {visibleMatches.map((match) => {
                  const won = didWin(match.player_slot, match.radiant_win);
                  const radiant = isRadiant(match.player_slot);
                  const heroName = getHeroName(match.hero_id);
                  const isParsed =
                    Boolean(match.version != null && match.version > 0) ||
                    parseStates[match.match_id] === 'parsed';

                  return (
                    <tr
                      key={match.match_id}
                      className="group cursor-pointer df-match-row"
                      onClick={() => navigate(`/match/${match.match_id}`)}
                      title={`Abrir partida con ${heroName}`}
                    >
                      {/* Hero & Result */}
                      <td>
                        <div className="flex items-center gap-3.5">
                          <div
                            className={`w-1.5 self-stretch rounded-full ${
                              won ? 'bg-emerald-500 shadow-sm shadow-emerald-500/50' : 'bg-rose-500 shadow-sm shadow-rose-500/50'
                            }`}
                          />
                          <HeroIcon heroId={match.hero_id} size="md" />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm text-slate-100 group-hover:text-amber-300 transition-colors">
                                {heroName}
                              </span>
                              <span
                                className={won ? 'df-pill-win' : 'df-pill-loss'}
                              >
                                {won ? 'Victoria' : 'Derrota'}
                              </span>
                              {jmvMatchIds[match.match_id] && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 font-black text-[9px] tracking-wider">
                                  ★ JMV
                                </span>
                              )}
                              {Boolean(match.version != null && match.version > 0) && (
                                <span
                                  className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                  title="Partida analizada"
                                >
                                  <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400" />
                                  <span>Parseada</span>
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5 font-mono">
                              <span className={radiant ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                                {radiant ? 'Radiant' : 'Dire'}
                              </span>
                              <span>•</span>
                              <span className="flex items-center gap-1 text-slate-300">
                                <Calendar className="w-3 h-3 text-amber-500/80" />
                                {formatMatchDateTime(match.start_time)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Mode & Lobby */}
                      <td>
                        <div className="text-xs font-bold text-slate-200">
                          {getGameModeName(match.game_mode)}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {getLobbyTypeName(match.lobby_type)}
                        </div>
                      </td>

                      {/* Duration */}
                      <td className="text-center">
                        <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-slate-200 bg-[#0d0b09] px-2.5 py-1 rounded-lg border border-[#D6AD55]/20">
                          <Clock className="w-3.5 h-3.5 text-amber-500/80" />
                          {formatDuration(match.duration)}
                        </div>
                      </td>

                      {/* KDA */}
                      <td>
                        <KDABadge
                          kills={match.kills}
                          deaths={match.deaths}
                          assists={match.assists}
                        />
                      </td>

                      {/* GPM / XPM */}
                      <td className="text-right">
                        <div className="font-mono text-xs text-amber-400 font-bold">
                          {match.gold_per_min}{' '}
                          <span className="text-[10px] font-normal text-slate-500">GPM</span>
                        </div>
                        <div className="font-mono text-[11px] text-cyan-400 font-bold">
                          {match.xp_per_min}{' '}
                          <span className="text-[10px] font-normal text-slate-500">XPM</span>
                        </div>
                      </td>

                      {/* Action */}
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {renderParseButton(match.match_id, isParsed)}
                          <ChevronRight className="w-4 h-4 text-amber-500/70" aria-hidden="true" />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          )}

          {/* Reveal more already-loaded matches */}
          {hasHiddenMatches && (
            <div className="mt-5 pt-4 border-t border-[#D6AD55]/18 text-center">
              <button
                onClick={() => setVisibleCount((c) => nextVisibleCount(c, filteredMatches.length))}
                className="px-6 py-2.5 min-h-[44px] rounded-xl bg-[#171310] hover:bg-[#201912] border border-[#D6AD55]/35 hover:border-[#D6AD55]/65 text-[#E3C078] font-bold text-xs transition-all shadow-md inline-flex items-center gap-2 cursor-pointer"
              >
                <span>
                  Cargar más ({visibleMatches.length} de {filteredMatches.length})
                </span>
                <ChevronRight className="w-4 h-4 text-amber-400" />
              </button>
            </div>
          )}

          {/* Load More Button (fetch older matches from OpenDota) */}
          {!hasHiddenMatches && hasMore && onLoadMore && (
            <div className="mt-5 pt-4 border-t border-[#D6AD55]/18 text-center">
              <button
                onClick={onLoadMore}
                disabled={loadingMore}
                className="px-6 py-2.5 rounded-xl bg-[#171310] hover:bg-[#201912] border border-[#D6AD55]/35 hover:border-[#D6AD55]/65 text-[#E3C078] font-bold text-xs transition-all shadow-md inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loadingMore ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
                    <span>Cargando partidas...</span>
                  </>
                ) : (
                  <>
                    <span>Cargar más partidas</span>
                    <ChevronRight className="w-4 h-4 text-amber-400" />
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default RecentMatches;
