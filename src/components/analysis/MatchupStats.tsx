import React, { useState, useEffect, useMemo } from 'react';
import { Swords, ShieldCheck, ShieldAlert, Loader2, Database } from 'lucide-react';
import type { RecentMatch, HeroMatchup } from '../../api/types';
import { getHeroMatchups } from '../../api/opendota';
import { useConstants } from '../../hooks/useConstants';
import { usePlayerContext } from '../../context/PlayerContext';
import HeroIcon from '../common/HeroIcon';
import { MobileTabSelect } from '../common/CustomSelect';
import { getAllCachedMatchesFromDb } from '../../utils/matchCacheDb';
import { computePersonalMatchups } from '../../utils/personalMatchups';
import { POSITION_LABELS, type DotaPosition } from '../../utils/positionDetector';

interface MatchupStatsProps {
  matches: RecentMatch[];
}

const MIN_GLOBAL_SAMPLE_GAMES = 30;
const MIN_PERSONAL_SAMPLE_GAMES = 5;

export const MatchupStats: React.FC<MatchupStatsProps> = ({ matches }) => {
  const { getHeroName } = useConstants();
  const { accountId } = usePlayerContext();

  const [mode, setMode] = useState<'global' | 'personal'>('global');
  const [personalPosFilter, setPersonalPosFilter] = useState<DotaPosition | 'all'>('all');
  const [personalHeroOnly, setPersonalHeroOnly] = useState<boolean>(false);

  // Top played heroes by the user in the current match window
  const topHeroes = useMemo(() => {
    const counts = new Map<number, number>();
    for (const m of matches) {
      counts.set(m.hero_id, (counts.get(m.hero_id) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([heroId, games]) => ({ heroId, games }));
  }, [matches]);

  const [selectedHeroId, setSelectedHeroId] = useState<number | null>(null);
  const [matchups, setMatchups] = useState<HeroMatchup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cachedMatches, setCachedMatches] = useState<Awaited<ReturnType<typeof getAllCachedMatchesFromDb>>>([]);
  const [loadingCache, setLoadingCache] = useState(false);

  useEffect(() => {
    if (selectedHeroId === null && topHeroes.length > 0) {
      setSelectedHeroId(topHeroes[0].heroId);
    }
  }, [topHeroes, selectedHeroId]);

  useEffect(() => {
    if (mode !== 'global' || !selectedHeroId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    getHeroMatchups(selectedHeroId)
      .then((data) => {
        if (!cancelled) {
          setMatchups(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al cargar enfrentamientos');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, selectedHeroId]);

  useEffect(() => {
    if (mode !== 'personal') return;
    let cancelled = false;
    setLoadingCache(true);
    getAllCachedMatchesFromDb()
      .then((list) => {
        if (!cancelled) setCachedMatches(list);
      })
      .finally(() => {
        if (!cancelled) setLoadingCache(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const { favorable, unfavorable } = useMemo(() => {
    const valid = matchups
      .filter((m) => m.games_played >= MIN_GLOBAL_SAMPLE_GAMES)
      .map((m) => ({
        ...m,
        winrate: Number(((m.wins / m.games_played) * 100).toFixed(1)),
      }));

    return {
      favorable: [...valid]
        .sort((a, b) => b.winrate - a.winrate || b.games_played - a.games_played)
        .slice(0, 6),
      unfavorable: [...valid]
        .sort((a, b) => a.winrate - b.winrate || b.games_played - a.games_played)
        .slice(0, 6),
    };
  }, [matchups]);

  const personalResult = useMemo(() => {
    if (!accountId) {
      return {
        analyzedMatches: 0,
        totalEncounters: 0,
        favorable: [],
        unfavorable: [],
        allQualified: [],
        minSampleGames: MIN_PERSONAL_SAMPLE_GAMES,
      };
    }
    return computePersonalMatchups({
      detailedMatches: cachedMatches,
      accountId,
      myHeroId: personalHeroOnly ? selectedHeroId : null,
      positionFilter: personalPosFilter,
      minSampleGames: MIN_PERSONAL_SAMPLE_GAMES,
    });
  }, [cachedMatches, accountId, personalHeroOnly, selectedHeroId, personalPosFilter]);

  if (topHeroes.length === 0 && mode === 'global') {
    return (
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-8 text-center text-sm text-gray-400">
        No hay suficientes partidas recientes para seleccionar héroes.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Selector de modo + héroe */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Swords className="w-4 h-4 text-red-400" />
              Estadísticas de Enfrentamientos (Matchups)
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {mode === 'global'
                ? `Enfrentamientos globales reales en OpenDota (mínimo ${MIN_GLOBAL_SAMPLE_GAMES} partidas por muestra).`
                : `Historial personal contra héroes rivales basado en partidas detalladas cacheadas (mínimo ${MIN_PERSONAL_SAMPLE_GAMES} encuentros).`}
            </p>
          </div>

          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl text-xs font-semibold w-fit">
            <button
              type="button"
              onClick={() => setMode('global')}
              className={`px-3 py-1.5 rounded-lg transition ${
                mode === 'global'
                  ? 'bg-red-600 text-white font-bold shadow-sm'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Globales (OpenDota)
            </button>
            <button
              type="button"
              onClick={() => setMode('personal')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                mode === 'personal'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              Personales
            </button>
          </div>
        </div>

        {(mode === 'global' || personalHeroOnly) && topHeroes.length > 0 && (
          <>
          <MobileTabSelect ariaLabel="Héroe" value={selectedHeroId ?? topHeroes[0].heroId} onChange={(v) => setSelectedHeroId(Number(v))} options={topHeroes.map(({ heroId, games }) => ({ value: heroId, label: `${getHeroName(heroId)} · ${games} partidas` }))} />
          <div className="hidden lg:flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
            {topHeroes.map(({ heroId, games }) => {
              const active = selectedHeroId === heroId;
              return (
                <button
                  key={heroId}
                  type="button"
                  onClick={() => setSelectedHeroId(heroId)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition flex-shrink-0 cursor-pointer ${
                    active
                      ? 'bg-red-600/20 border-red-500 text-white shadow-sm'
                      : 'bg-slate-950/70 border-slate-800 text-gray-400 hover:text-white hover:border-slate-700'
                  }`}
                >
                  <HeroIcon heroId={heroId} size="sm" />
                  <div className="text-left">
                    <div className="font-bold">{getHeroName(heroId)}</div>
                    <div className="text-[10px] text-gray-500">{games} partidas</div>
                  </div>
                </button>
              );
            })}
          </div>
          </>
        )}

        {mode === 'personal' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-800/80 text-xs">
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 p-1 rounded-xl flex-wrap">
              <button
                type="button"
                onClick={() => setPersonalPosFilter('all')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  personalPosFilter === 'all'
                    ? 'bg-slate-800 text-white font-bold'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                Todos los roles
              </button>
              {([1, 2, 3, 4, 5] as DotaPosition[]).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setPersonalPosFilter(pos)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    personalPosFilter === pos
                      ? 'bg-slate-800 text-white font-bold'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Pos {pos} · {POSITION_LABELS[pos].shortName}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-gray-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={personalHeroOnly}
                onChange={(e) => setPersonalHeroOnly(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 accent-amber-500"
              />
              <span>Filtrar por héroe seleccionado</span>
            </label>
          </div>
        )}
      </div>

      {mode === 'global' && (
        <>
          {loading && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-gray-400">
              <Loader2 className="w-4 h-4 animate-spin text-red-400" />
              <span>Cargando enfrentamientos reales desde OpenDota...</span>
            </div>
          )}

          {error && !loading && (
            <div className="bg-rose-950/20 border border-rose-500/30 rounded-2xl p-5 text-xs text-rose-300">
              No se pudieron cargar los enfrentamientos: {error}
            </div>
          )}

          {!loading && !error && selectedHeroId && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Favorables */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Enfrentamientos Favorables ({getHeroName(selectedHeroId)})
                </h3>
                {favorable.length === 0 ? (
                  <p className="text-xs text-gray-500">
                    No hay muestras suficientes (&ge;{MIN_GLOBAL_SAMPLE_GAMES} partidas).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {favorable.map((m) => (
                      <div
                        key={m.hero_id}
                        className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2"
                      >
                        <div className="flex items-center gap-2.5">
                          <HeroIcon heroId={m.hero_id} size="sm" />
                          <div>
                            <span className="text-xs font-bold text-gray-200 block">
                              vs {getHeroName(m.hero_id)}
                            </span>
                            <span className="text-[10px] text-gray-500">
                              {m.games_played.toLocaleString()} partidas
                            </span>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-bold text-emerald-400">
                          {m.winrate}% WR
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Desfavorables */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                  Enfrentamientos Desfavorables ({getHeroName(selectedHeroId)})
                </h3>
                {unfavorable.length === 0 ? (
                  <p className="text-xs text-gray-500">
                    No hay muestras suficientes (&ge;{MIN_GLOBAL_SAMPLE_GAMES} partidas).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {unfavorable.map((m) => (
                      <div
                        key={m.hero_id}
                        className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2"
                      >
                        <div className="flex items-center gap-2.5">
                          <HeroIcon heroId={m.hero_id} size="sm" />
                          <div>
                            <span className="text-xs font-bold text-gray-200 block">
                              vs {getHeroName(m.hero_id)}
                            </span>
                            <span className="text-[10px] text-gray-500">
                              {m.games_played.toLocaleString()} partidas
                            </span>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-bold text-rose-400">
                          {m.winrate}% WR
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {mode === 'personal' && (
        <>
          {loadingCache ? (
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-gray-400">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Analizando partidas guardadas en caché local...</span>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-slate-900/60 border border-slate-800 rounded-xl px-4 py-3 text-xs text-gray-300 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Partidas detalladas analizadas en IndexedDB:{' '}
                  <strong className="text-white">{personalResult.analyzedMatches}</strong> · Rivales
                  distintos observados: <strong>{personalResult.totalEncounters}</strong>
                </span>
                <span className="text-[11px] font-mono text-gray-500">
                  Muestra mínima exigida: {MIN_PERSONAL_SAMPLE_GAMES} partidas vs mismo rival
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    Tus Mejores Matchups Personales
                  </h3>
                  {personalResult.favorable.length === 0 ? (
                    <p className="text-xs text-gray-500 leading-relaxed">
                      Aún no hay ningún héroe enemigo con al menos {MIN_PERSONAL_SAMPLE_GAMES}{' '}
                      encuentros cacheados en este filtro. Abre el detalle de más partidas para
                      acumular historial verificado en IndexedDB.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {personalResult.favorable.map((m) => (
                        <div
                          key={m.enemyHeroId}
                          className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5">
                            <HeroIcon heroId={m.enemyHeroId} size="sm" />
                            <div>
                              <span className="text-xs font-bold text-gray-200 block">
                                vs {getHeroName(m.enemyHeroId)}
                              </span>
                              <span className="text-[10px] text-gray-500">
                                {m.wins}V - {m.losses}D ({m.games} partidas) · KDA {m.avgKda}
                              </span>
                            </div>
                          </div>
                          <span className="text-xs font-mono font-bold text-emerald-400">
                            {m.winrate}% WR
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-400" />
                    Tus Matchups Más Difíciles
                  </h3>
                  {personalResult.unfavorable.length === 0 ? (
                    <p className="text-xs text-gray-500 leading-relaxed">
                      Se necesitan al menos {MIN_PERSONAL_SAMPLE_GAMES} partidas cacheadas contra
                      un mismo héroe rival para mostrar estadísticas personales sin ruido muestral.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {personalResult.unfavorable.map((m) => (
                        <div
                          key={m.enemyHeroId}
                          className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2"
                        >
                          <div className="flex items-center gap-2.5">
                            <HeroIcon heroId={m.enemyHeroId} size="sm" />
                            <div>
                              <span className="text-xs font-bold text-gray-200 block">
                                vs {getHeroName(m.enemyHeroId)}
                              </span>
                              <span className="text-[10px] text-gray-500">
                                {m.wins}V - {m.losses}D ({m.games} partidas) · KDA {m.avgKda}
                              </span>
                            </div>
                          </div>
                          <span className="text-xs font-mono font-bold text-rose-400">
                            {m.winrate}% WR
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default MatchupStats;
