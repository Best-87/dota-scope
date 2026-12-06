import React, { useEffect, useMemo, useState } from 'react';
import {
  Target,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  Award,
  Clock,
  ShieldAlert,
  CheckCircle2,
  Plus,
  Trash2,
} from 'lucide-react';
import type { RecentMatch } from '../../api/types';
import { didWin } from '../../utils/formatting';
import HeroIcon from '../common/HeroIcon';
import { useConstants } from '../../hooks/useConstants';
import { usePlayerContext } from '../../context/PlayerContext';
import {
  METRIC_META,
  detectTrainingGoalSuggestions,
  evaluateTrainingGoal,
  loadTrainingGoals,
  saveTrainingGoals,
  type TrainingGoal,
  type TrainingGoalSuggestion,
} from '../../utils/trainingProgress';

interface MultiMatchPatternsProps {
  matches: RecentMatch[];
}

interface PeriodStats {
  count: number;
  winrate: number;
  avgKda: number;
  avgDeaths: number;
  avgGpm: number;
  avgXpm: number;
}

function calcPeriodStats(list: RecentMatch[]): PeriodStats {
  if (list.length === 0) {
    return { count: 0, winrate: 0, avgKda: 0, avgDeaths: 0, avgGpm: 0, avgXpm: 0 };
  }
  let wins = 0;
  let totalK = 0;
  let totalD = 0;
  let totalA = 0;
  let totalGpm = 0;
  let totalXpm = 0;
  let gpmCount = 0;
  let xpmCount = 0;

  for (const m of list) {
    if (didWin(m.player_slot, m.radiant_win)) wins++;
    totalK += m.kills || 0;
    totalD += m.deaths || 0;
    totalA += m.assists || 0;
    if (typeof m.gold_per_min === 'number') {
      totalGpm += m.gold_per_min;
      gpmCount++;
    }
    if (typeof m.xp_per_min === 'number') {
      totalXpm += m.xp_per_min;
      xpmCount++;
    }
  }

  return {
    count: list.length,
    winrate: Math.round((wins / list.length) * 100),
    avgKda: Number(((totalK + totalA) / Math.max(1, totalD)).toFixed(2)),
    avgDeaths: Number((totalD / list.length).toFixed(1)),
    avgGpm: gpmCount > 0 ? Math.round(totalGpm / gpmCount) : 0,
    avgXpm: xpmCount > 0 ? Math.round(totalXpm / xpmCount) : 0,
  };
}

export const MultiMatchPatterns: React.FC<MultiMatchPatternsProps> = ({ matches }) => {
  const { getHeroName } = useConstants();
  const { accountId } = usePlayerContext();
  const effectiveAccountId = accountId ?? 0;

  const [savedGoals, setSavedGoals] = useState<TrainingGoal[]>(() =>
    effectiveAccountId ? loadTrainingGoals(effectiveAccountId) : []
  );

  useEffect(() => {
    setSavedGoals(effectiveAccountId ? loadTrainingGoals(effectiveAccountId) : []);
  }, [effectiveAccountId]);

  const suggestions = useMemo(() => detectTrainingGoalSuggestions(matches), [matches]);

  const evaluatedGoals = useMemo(
    () => savedGoals.map((g) => evaluateTrainingGoal(g, matches)),
    [savedGoals, matches]
  );

  const handleActivateSuggestion = (s: TrainingGoalSuggestion) => {
    if (!effectiveAccountId) return;
    if (savedGoals.some((g) => g.metric === s.metric && g.targetValue === s.targetValue)) return;
    const latestMatch = matches[0];
    const nextGoal: TrainingGoal = {
      id: `${s.key}_${Date.now()}`,
      accountId: effectiveAccountId,
      title: s.title,
      metric: s.metric,
      targetValue: s.targetValue,
      baselineValue: s.baselineValue,
      targetGames: s.targetGames,
      createdAtSec: latestMatch?.start_time ?? Math.floor(Date.now() / 1000),
      baselineMatchId: latestMatch?.match_id ?? 0,
      note: s.rationale,
    };
    const next = [nextGoal, ...savedGoals];
    setSavedGoals(next);
    saveTrainingGoals(effectiveAccountId, next);
  };

  const handleRemoveGoal = (id: string) => {
    if (!effectiveAccountId) return;
    const next = savedGoals.filter((g) => g.id !== id);
    setSavedGoals(next);
    saveTrainingGoals(effectiveAccountId, next);
  };

  const analysis = useMemo(() => {
    if (matches.length < 4) return null;

    // Matches come sorted newest first from OpenDota
    const half = Math.floor(matches.length / 2);
    const recentMatches = matches.slice(0, half);
    const previousMatches = matches.slice(half);

    const recentStats = calcPeriodStats(recentMatches);
    const previousStats = calcPeriodStats(previousMatches);

    const winsList = matches.filter((m) => didWin(m.player_slot, m.radiant_win));
    const lossesList = matches.filter((m) => !didWin(m.player_slot, m.radiant_win));
    const winStats = calcPeriodStats(winsList);
    const lossStats = calcPeriodStats(lossesList);

    // Duration buckets
    const buckets = [
      { label: 'Partidas Cortas (<30m)', list: matches.filter((m) => m.duration < 1800) },
      { label: 'Juego Medio (30-45m)', list: matches.filter((m) => m.duration >= 1800 && m.duration <= 2700) },
      { label: 'Late Game (>45m)', list: matches.filter((m) => m.duration > 2700) },
    ].map((b) => ({
      label: b.label,
      ...calcPeriodStats(b.list),
    }));

    // Hero effectiveness (min 3 matches to avoid small-sample noise)
    const heroMap = new Map<number, { wins: number; games: number; deaths: number; kills: number; assists: number }>();
    for (const m of matches) {
      const cur = heroMap.get(m.hero_id) || { wins: 0, games: 0, deaths: 0, kills: 0, assists: 0 };
      cur.games++;
      if (didWin(m.player_slot, m.radiant_win)) cur.wins++;
      cur.deaths += m.deaths || 0;
      cur.kills += m.kills || 0;
      cur.assists += m.assists || 0;
      heroMap.set(m.hero_id, cur);
    }

    const qualifiedHeroes = Array.from(heroMap.entries())
      .filter(([, s]) => s.games >= 3)
      .map(([heroId, s]) => ({
        heroId,
        games: s.games,
        wins: s.wins,
        winrate: Math.round((s.wins / s.games) * 100),
        kda: Number(((s.kills + s.assists) / Math.max(1, s.deaths)).toFixed(2)),
      }));

    const bestHeroes = [...qualifiedHeroes].sort((a, b) => b.winrate - a.winrate || b.games - a.games).slice(0, 4);
    const worstHeroes = [...qualifiedHeroes].sort((a, b) => a.winrate - b.winrate || b.games - a.games).slice(0, 4);

    // Training goals grounded in observed data
    const goals: { title: string; metric: string; target: string; severity: 'high' | 'medium' | 'good' }[] = [];

    if (lossStats.count > 0 && lossStats.avgDeaths >= 8) {
      goals.push({
        title: 'Reducir muertes en partidas desfavorables',
        metric: `Promedio actual en derrotas: ${lossStats.avgDeaths} muertes/partida (vs ${winStats.avgDeaths} en victorias).`,
        target: 'Objetivo próximas 10 partidas: mantener las muertes por debajo de 6.5 en derrotas.',
        severity: 'high',
      });
    }

    if (recentStats.avgGpm > 0 && previousStats.avgGpm > 0 && recentStats.avgGpm < previousStats.avgGpm - 20) {
      goals.push({
        title: 'Recuperar eficiencia de farmeo (GPM)',
        metric: `GPM reciente: ${recentStats.avgGpm} (bajó desde ${previousStats.avgGpm} en el bloque anterior).`,
        target: `Objetivo próximas 10 partidas: volver a superar ${previousStats.avgGpm} GPM promedio.`,
        severity: 'medium',
      });
    }

    const weakBucket = buckets.filter((b) => b.count >= 3).sort((a, b) => a.winrate - b.winrate)[0];
    if (weakBucket && weakBucket.winrate < 45) {
      goals.push({
        title: `Mejorar toma de decisiones en ${weakBucket.label}`,
        metric: `Victorias: ${weakBucket.winrate}% en ${weakBucket.count} partidas de esta duración.`,
        target: 'Objetivo: revisar los puntos de quiebre en partidas de esta duración antes de iniciar la siguiente.',
        severity: 'medium',
      });
    }

    if (goals.length === 0) {
      goals.push({
        title: 'Consolidar consistencia competitiva',
        metric: `Victorias recientes: ${recentStats.winrate}% | KDA: ${recentStats.avgKda} | Muertes: ${recentStats.avgDeaths}/partida.`,
        target: 'Objetivo: mantener la disciplina de posicionamiento y priorizar objetivos tras cada pelea ganada.',
        severity: 'good',
      });
    }

    return {
      recentStats,
      previousStats,
      winStats,
      lossStats,
      buckets,
      bestHeroes,
      worstHeroes,
      goals,
    };
  }, [matches]);

  if (!analysis) {
    return (
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-8 text-center text-sm text-gray-400">
        Se necesitan al menos 4 partidas para detectar patrones estadísticos y evolución entre periodos.
      </div>
    );
  }

  const { recentStats, previousStats, winStats, lossStats, buckets, bestHeroes, worstHeroes, goals } = analysis;

  const renderDelta = (current: number, prev: number, suffix = '', invertGood = false) => {
    const diff = Number((current - prev).toFixed(2));
    if (Math.abs(diff) < 0.05) {
      return <span className="inline-flex items-center gap-0.5 text-xs text-gray-400 font-mono"><Minus className="w-3 h-3" /> 0{suffix}</span>;
    }
    const isPositive = diff > 0;
    const isGood = invertGood ? !isPositive : isPositive;
    return (
      <span className={`inline-flex items-center gap-0.5 text-xs font-mono font-bold ${isGood ? 'text-emerald-400' : 'text-rose-400'}`}>
        {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
        {isPositive ? '+' : ''}{diff}{suffix}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Evolución Comparativa (Mitad reciente vs Mitad anterior) */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-red-400" />
              Evolución Individual ({recentStats.count} recientes vs {previousStats.count} anteriores)
            </h2>
            <p className="text-xs text-gray-400">Comparación directa entre la mitad más reciente y la mitad anterior del periodo seleccionado.</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3">
            <div className="text-[11px] text-gray-400">Victorias %</div>
            <div className="text-xl font-black text-white font-mono mt-0.5">{recentStats.winrate}%</div>
            <div className="mt-1">{renderDelta(recentStats.winrate, previousStats.winrate, '%')}</div>
          </div>
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3">
            <div className="text-[11px] text-gray-400">KDA Promedio</div>
            <div className="text-xl font-black text-white font-mono mt-0.5">{recentStats.avgKda}</div>
            <div className="mt-1">{renderDelta(recentStats.avgKda, previousStats.avgKda)}</div>
          </div>
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3">
            <div className="text-[11px] text-gray-400">Muertes / Partida</div>
            <div className="text-xl font-black text-white font-mono mt-0.5">{recentStats.avgDeaths}</div>
            <div className="mt-1">{renderDelta(recentStats.avgDeaths, previousStats.avgDeaths, '', true)}</div>
          </div>
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3">
            <div className="text-[11px] text-gray-400">GPM Promedio</div>
            <div className="text-xl font-black text-white font-mono mt-0.5">{recentStats.avgGpm || 'N/D'}</div>
            <div className="mt-1">{recentStats.avgGpm && previousStats.avgGpm ? renderDelta(recentStats.avgGpm, previousStats.avgGpm) : null}</div>
          </div>
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3">
            <div className="text-[11px] text-gray-400">XPM Promedio</div>
            <div className="text-xl font-black text-white font-mono mt-0.5">{recentStats.avgXpm || 'N/D'}</div>
            <div className="mt-1">{recentStats.avgXpm && previousStats.avgXpm ? renderDelta(recentStats.avgXpm, previousStats.avgXpm) : null}</div>
          </div>
        </div>
      </div>

      {/* 2. Victorias vs Derrotas + Duración */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            Brecha: Victorias ({winStats.count}) vs Derrotas ({lossStats.count})
          </h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3.5 py-2.5">
              <span className="text-gray-400">Muertes promedio</span>
              <div className="font-mono font-bold">
                <span className="text-emerald-400">{winStats.avgDeaths}</span>
                <span className="text-gray-600 mx-2">vs</span>
                <span className="text-rose-400">{lossStats.avgDeaths}</span>
              </div>
            </div>
            <div className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3.5 py-2.5">
              <span className="text-gray-400">KDA promedio</span>
              <div className="font-mono font-bold">
                <span className="text-emerald-400">{winStats.avgKda}</span>
                <span className="text-gray-600 mx-2">vs</span>
                <span className="text-rose-400">{lossStats.avgKda}</span>
              </div>
            </div>
            <div className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3.5 py-2.5">
              <span className="text-gray-400">GPM promedio</span>
              <div className="font-mono font-bold">
                <span className="text-emerald-400">{winStats.avgGpm || 'N/D'}</span>
                <span className="text-gray-600 mx-2">vs</span>
                <span className="text-rose-400">{lossStats.avgGpm || 'N/D'}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-400" />
            Rendimiento por Duración de Partida
          </h3>
          <div className="space-y-2.5 text-xs">
            {buckets.map((b) => (
              <div key={b.label} className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3.5 py-2.5">
                <div>
                  <span className="text-gray-200 font-semibold block">{b.label}</span>
                  <span className="text-[11px] text-gray-500">{b.count} partidas</span>
                </div>
                <div className="text-right font-mono">
                  <span className={`font-bold ${b.count === 0 ? 'text-gray-500' : b.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {b.count > 0 ? `${b.winrate}% WR` : 'Sin datos'}
                  </span>
                  {b.count > 0 && <span className="block text-[10px] text-gray-500">KDA {b.avgKda}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Héroes más efectivos vs menor rendimiento (mínimo 3 partidas) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-400" />
            Héroes Más Efectivos (mín. 3 partidas)
          </h3>
          {bestHeroes.length === 0 ? (
            <p className="text-xs text-gray-500">No hay héroes con al menos 3 partidas en este rango.</p>
          ) : (
            <div className="space-y-2">
              {bestHeroes.map((h) => (
                <div key={h.heroId} className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2">
                  <div className="flex items-center gap-2.5">
                    <HeroIcon heroId={h.heroId} size="sm" />
                    <div>
                      <span className="text-xs font-bold text-gray-200 block">{getHeroName(h.heroId)}</span>
                      <span className="text-[10px] text-gray-500">{h.wins}V - {h.games - h.wins}D ({h.games} partidas)</span>
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <span className="text-xs font-bold text-emerald-400">{h.winrate}%</span>
                    <span className="block text-[10px] text-gray-500">KDA {h.kda}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400" />
            Héroes con Menor Rendimiento (mín. 3 partidas)
          </h3>
          {worstHeroes.length === 0 ? (
            <p className="text-xs text-gray-500">No hay héroes con al menos 3 partidas en este rango.</p>
          ) : (
            <div className="space-y-2">
              {worstHeroes.map((h) => (
                <div key={h.heroId} className="flex items-center justify-between bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2">
                  <div className="flex items-center gap-2.5">
                    <HeroIcon heroId={h.heroId} size="sm" />
                    <div>
                      <span className="text-xs font-bold text-gray-200 block">{getHeroName(h.heroId)}</span>
                      <span className="text-[10px] text-gray-500">{h.wins}V - {h.games - h.wins}D ({h.games} partidas)</span>
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <span className={`text-xs font-bold ${h.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>{h.winrate}%</span>
                    <span className="block text-[10px] text-gray-500">KDA {h.kda}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. Objetivos de Entrenamiento Persistentes (NF-01) */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Target className="w-4 h-4 text-red-400" />
              Objetivos de Entrenamiento (Seguimiento Persistente)
            </h3>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Los objetivos activos se guardan localmente y miden métricas reales en tus próximas partidas (correlación estadística, no garantía causal).
            </p>
          </div>
          <span className="text-[11px] font-mono text-gray-500">
            {evaluatedGoals.length} activo(s)/histórico(s)
          </span>
        </div>

        {/* Objetivos guardados con seguimiento partida a partida */}
        {evaluatedGoals.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {evaluatedGoals.map((ev) => {
              const meta = METRIC_META[ev.goal.metric];
              const badgeCls =
                ev.status === 'achieved'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : ev.status === 'missed'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : 'bg-sky-500/20 text-sky-300 border-sky-500/40';
              return (
                <div
                  key={ev.goal.id}
                  className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        {ev.status === 'achieved' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                        )}
                        <span className="truncate">{ev.goal.title}</span>
                      </div>
                      <span className={`inline-block mt-1 text-[10px] font-mono px-2 py-0.5 rounded border ${badgeCls}`}>
                        {ev.statusLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveGoal(ev.goal.id)}
                      title="Eliminar objetivo"
                      className="p-1.5 rounded-lg text-gray-500 hover:text-rose-400 hover:bg-slate-800/80 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        ev.status === 'achieved'
                          ? 'bg-emerald-400'
                          : ev.status === 'missed'
                            ? 'bg-rose-400'
                            : 'bg-sky-400'
                      }`}
                      style={{ width: `${ev.progressPct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono text-gray-400">
                    <span>
                      Base: {ev.goal.baselineValue !== null ? ev.goal.baselineValue : 'N/D'}{' '}
                      {meta.unit}
                    </span>
                    <span>
                      Actual:{' '}
                      <strong className="text-white">
                        {ev.currentValue !== null ? `${ev.currentValue} ${meta.unit}`.trim() : 'Sin nuevas partidas'}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Sugerencias detectadas para activar seguimiento */}
        {suggestions.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
              Sugerencias detectadas (mín. 8 partidas)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {suggestions.map((s) => {
                const alreadySaved = savedGoals.some(
                  (g) => g.metric === s.metric && g.targetValue === s.targetValue
                );
                return (
                  <div
                    key={s.key}
                    className="rounded-xl p-4 border border-amber-500/25 bg-amber-950/15 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-white">{s.title}</div>
                      <div className="text-xs text-gray-300 leading-relaxed">{s.rationale}</div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadySaved || !effectiveAccountId}
                      onClick={() => handleActivateSuggestion(s)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-45 border border-amber-500/40 text-amber-200 text-xs font-semibold transition w-fit"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{alreadySaved ? 'Ya en seguimiento' : 'Activar seguimiento (10 partidas)'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Referencias rápidas del bloque */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {goals.map((g, i) => (
            <div
              key={i}
              className={`rounded-xl p-4 border space-y-1.5 ${
                g.severity === 'high'
                  ? 'bg-rose-950/20 border-rose-500/30'
                  : g.severity === 'medium'
                    ? 'bg-amber-950/20 border-amber-500/30'
                    : 'bg-emerald-950/20 border-emerald-500/30'
              }`}
            >
              <div className="text-xs font-bold text-white">{g.title}</div>
              <div className="text-xs text-gray-300">{g.metric}</div>
              <div className="text-[11px] font-semibold text-amber-300 pt-1">{g.target}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default MultiMatchPatterns;
