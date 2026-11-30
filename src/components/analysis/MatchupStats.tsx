import React, { useState, useEffect, useMemo } from 'react';
import { Swords, ShieldCheck, ShieldAlert, Loader2 } from 'lucide-react';
import type { RecentMatch, HeroMatchup } from '../../api/types';
import { getHeroMatchups } from '../../api/opendota';
import { useConstants } from '../../hooks/useConstants';
import HeroIcon from '../common/HeroIcon';

interface MatchupStatsProps {
  matches: RecentMatch[];
}

const MIN_SAMPLE_GAMES = 30;

export const MatchupStats: React.FC<MatchupStatsProps> = ({ matches }) => {
  const { getHeroName } = useConstants();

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

  useEffect(() => {
    if (selectedHeroId === null && topHeroes.length > 0) {
      setSelectedHeroId(topHeroes[0].heroId);
    }
  }, [topHeroes, selectedHeroId]);

  useEffect(() => {
    if (!selectedHeroId) return;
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
  }, [selectedHeroId]);

  const { favorable, unfavorable } = useMemo(() => {
    const valid = matchups
      .filter((m) => m.games_played >= MIN_SAMPLE_GAMES)
      .map((m) => ({
        ...m,
        winrate: Number(((m.wins / m.games_played) * 100).toFixed(1)),
      }));

    return {
      favorable: [...valid].sort((a, b) => b.winrate - a.winrate || b.games_played - a.games_played).slice(0, 6),
      unfavorable: [...valid].sort((a, b) => a.winrate - b.winrate || b.games_played - a.games_played).slice(0, 6),
    };
  }, [matchups]);

  if (topHeroes.length === 0) {
    return (
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-8 text-center text-sm text-gray-400">
        No hay suficientes partidas recientes para seleccionar héroes.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Selector de héroe */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Swords className="w-4 h-4 text-red-400" />
              Estadísticas de Enfrentamientos (Matchups)
            </h2>
            <p className="text-xs text-gray-400">
              Selecciona uno de tus héroes más jugados para ver sus enfrentamientos globales reales en OpenDota (mínimo {MIN_SAMPLE_GAMES} partidas por muestra).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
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
      </div>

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
              <p className="text-xs text-gray-500">No hay muestras suficientes (&ge;{MIN_SAMPLE_GAMES} partidas).</p>
            ) : (
              <div className="space-y-2">
                {favorable.map((m) => (
                  <div key={m.hero_id} className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2">
                    <div className="flex items-center gap-2.5">
                      <HeroIcon heroId={m.hero_id} size="sm" />
                      <div>
                        <span className="text-xs font-bold text-gray-200 block">vs {getHeroName(m.hero_id)}</span>
                        <span className="text-[10px] text-gray-500">{m.games_played.toLocaleString()} partidas</span>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-bold text-emerald-400">{m.winrate}% WR</span>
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
              <p className="text-xs text-gray-500">No hay muestras suficientes (&ge;{MIN_SAMPLE_GAMES} partidas).</p>
            ) : (
              <div className="space-y-2">
                {unfavorable.map((m) => (
                  <div key={m.hero_id} className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2">
                    <div className="flex items-center gap-2.5">
                      <HeroIcon heroId={m.hero_id} size="sm" />
                      <div>
                        <span className="text-xs font-bold text-gray-200 block">vs {getHeroName(m.hero_id)}</span>
                        <span className="text-[10px] text-gray-500">{m.games_played.toLocaleString()} partidas</span>
                      </div>
                    </div>
                    <span className="text-xs font-mono font-bold text-rose-400">{m.winrate}% WR</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MatchupStats;
