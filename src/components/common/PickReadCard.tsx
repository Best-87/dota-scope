import React, { useState } from 'react';
import { Sparkles, ChevronDown, ChevronUp, Trophy } from 'lucide-react';
import type { MatchupRow, PickRead } from '../../utils/pickRead';

export interface PickReadCandidate {
  id: number;
  name: string;
  img: string;
}

interface Props {
  hero: PickReadCandidate;
  read: PickRead;
  rows: MatchupRow[];
  candidates: PickReadCandidate[];
  onSelectCandidate: (id: number) => void;
  onPick?: () => void;
  canPick: boolean;
  teamLabel: string;
}

/**
 * Tarjeta "Lectura del pick": nota /10, viñetas en llano y head-to-head
 * por enemigo. Dark/gold compacta, sin llamadas nuevas: los datos llegan
 * ya calculados desde el Draft (matchups cacheados por A1 + pool personal).
 */
export const PickReadCard: React.FC<Props> = ({
  hero,
  read,
  rows,
  candidates,
  onSelectCandidate,
  onPick,
  canPick,
  teamLabel,
}) => {
  const [showHeadToHead, setShowHeadToHead] = useState(true);
  const score = read.score;
  const scoreColor =
    score === null
      ? 'text-gray-400 border-slate-700 bg-slate-900'
      : score >= 7.5
        ? 'text-emerald-300 border-emerald-500/50 bg-emerald-950/60'
        : score >= 5.5
          ? 'text-amber-300 border-amber-500/50 bg-amber-950/60'
          : 'text-rose-300 border-rose-500/50 bg-rose-950/60';

  return (
    <div className="bg-gradient-to-b from-amber-950/30 via-slate-900/90 to-slate-950 border border-amber-500/30 rounded-3xl p-5 shadow-xl">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-400" />
          Lectura del pick
          <span className="text-[10px] font-extrabold uppercase tracking-wide bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded-md">
            Nuevo
          </span>
        </h3>
        <span className="text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-xl">
          Datos reales de OpenDota
        </span>
      </div>

      {candidates.length > 1 && (
        <div className="flex gap-1.5 flex-wrap mt-3">
          {candidates.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectCandidate(c.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                c.id === hero.id
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-950/80 text-gray-300 border-slate-700 hover:border-amber-500/50'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-4 mt-4">
        <img
          src={hero.img}
          alt={hero.name}
          className="w-16 h-16 rounded-2xl object-cover border border-amber-500/40 flex-shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="text-lg font-extrabold text-white truncate">{hero.name}</div>
          <div className="text-[11px] text-gray-400">
            {read.sampledEnemies > 0
              ? `Matchups contra ${read.sampledEnemies} enemigo${read.sampledEnemies !== 1 ? 's' : ''} con muestra`
              : 'Sin muestra de matchups todavía'}
          </div>
        </div>
        <div className={`text-center px-3 py-2 rounded-2xl border flex-shrink-0 ${scoreColor}`}>
          <div className="text-2xl font-black leading-none">
            {score === null ? '—' : score.toFixed(1)}
          </div>
          <div className="text-[10px] font-mono mt-0.5">/ 10</div>
        </div>
      </div>

      <ul className="mt-4 space-y-1.5">
        {read.bullets.map((b, i) => (
          <li key={i} className="text-xs text-gray-200 flex gap-2 leading-relaxed">
            <span className="text-amber-400 font-bold flex-shrink-0">•</span>
            <span>{b}</span>
          </li>
        ))}
      </ul>

      {rows.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => setShowHeadToHead((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold text-gray-200"
          >
            <span className="flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              Contra cada enemigo
            </span>
            {showHeadToHead ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showHeadToHead && (
            <div className="mt-3 space-y-2.5">
              {rows.map((row) => (
                <div key={row.enemyId}>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-gray-300 font-semibold truncate pr-2">
                      vs {row.enemyName}
                    </span>
                    <span className="font-mono text-gray-400 flex-shrink-0">
                      {row.winRate === null
                        ? 'sin muestra'
                        : `${row.winRate}% · ${row.games} partidas`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    {row.winRate !== null && (
                      <div
                        className={`h-full rounded-full ${
                          row.winRate >= 52
                            ? 'bg-emerald-500'
                            : row.winRate >= 48
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, row.winRate))}%` }}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {canPick && onPick && (
        <button
          type="button"
          onClick={onPick}
          className="mt-4 w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition"
        >
          + Elegir {hero.name} en {teamLabel}
        </button>
      )}
    </div>
  );
};

/** Estado vacío instructivo: la tarjeta existe siempre bajo el tablero,
 * aunque todavía no haya lectura que mostrar. */
export const PickReadEmptyCard: React.FC<{ title: string; detail: string }> = ({
  title,
  detail,
}) => (
  <div className="bg-gradient-to-b from-amber-950/30 via-slate-900/90 to-slate-950 border border-amber-500/30 rounded-3xl p-5 shadow-xl">
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <h3 className="text-base font-bold text-white flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-amber-400" />
        Lectura del pick
        <span className="text-[10px] font-extrabold uppercase tracking-wide bg-amber-500 text-slate-950 px-1.5 py-0.5 rounded-md">
          Nuevo
        </span>
      </h3>
      <span className="text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-xl">
        ¿Qué pickeo ahora?
      </span>
    </div>
    <p className="mt-3 text-sm font-bold text-amber-200">{title}</p>
    <p className="mt-1 text-xs text-gray-400 leading-relaxed">{detail}</p>
  </div>
);
