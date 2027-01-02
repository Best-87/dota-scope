import React, { useMemo } from 'react';
import {
  stratzMatchesFor,
  aggregatePositions,
  aggregateLanes,
  duoStats,
  laneLabel,
  STRATZ_GENERATED_AT,
} from '../../utils/stratzSnapshot';

const POS_NAMES: Record<number, string> = {
  1: 'Carry',
  2: 'Mid',
  3: 'Offlane',
  4: 'Pos 4',
  5: 'Pos 5',
};

/**
 * Posición real 1–5 y línea desde snapshot STRATZ fechado.
 * Solo aparece para cuentas incluidas en el snapshot; el resto de
 * perfiles sigue con la inferencia OpenDota de siempre.
 */
export const StratzPositionCard: React.FC<{
  accountId: number;
  getHeroName: (heroId: number) => string;
}> = ({ accountId, getHeroName }) => {
  const matches = useMemo(() => stratzMatchesFor(accountId), [accountId]);
  const positions = useMemo(() => (matches ? aggregatePositions(matches) : []), [matches]);
  const lanes = useMemo(() => (matches ? aggregateLanes(matches) : []), [matches]);
  const duos = useMemo(() => (matches ? duoStats(matches) : []), [matches]);
  if (!matches || positions.length === 0) return null;
  const date = new Date(STRATZ_GENERATED_AT).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const best = [...positions].filter((p) => p.games >= 5).sort((a, b) => b.winrate - a.winrate)[0];
  return (
    <section className="order-4 df-card rounded-2xl p-3 lg:p-5 shadow-xl space-y-2.5 lg:space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="df-section-title">Posición real · STRATZ</h2>
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#D6AD55] border border-[#D6AD55]/30 rounded-md px-1.5 py-0.5">
          Snapshot {date}
        </span>
      </div>
      <p className="text-xs text-[#A6A09A]">
        Últimas {matches.length} partidas con posición real 1–5 y línea, sin inferir.
        {best ? ` Tu mejor rol: Pos ${best.position} ${POS_NAMES[best.position]} (${best.winrate}% en ${best.games}).` : ''}
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {positions.map((p) => (
          <div key={p.position} className="rounded-xl border border-white/[0.06] bg-[#0d0b09]/85 p-2.5">
            <div className="text-[11px] font-bold text-[#ECCA7D]">Pos {p.position} · {POS_NAMES[p.position]}</div>
            <div className={`text-lg font-black font-mono leading-tight ${p.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>{p.winrate}%</div>
            <div className="text-[11px] text-[#A6A09A]">{p.wins}V–{p.games - p.wins}D · {p.games} partidas</div>
            {p.topHeroId ? (
              <div className="text-[11px] text-slate-300 truncate mt-0.5">{getHeroName(p.topHeroId)} ×{p.topHeroGames}</div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {lanes.map((l) => (
          <span key={l.lane} className="px-2 py-1 rounded-full bg-white/[0.06] border border-white/10 text-slate-300">
            Línea {laneLabel(l.lane)}: {l.wins}V–{l.games - l.wins}D
          </span>
        ))}
        {duos.map((d) => (
          <span key={d.mate} className="px-2 py-1 rounded-full bg-[#D6AD55]/12 border border-[#D6AD55]/30 text-[#ECCA7D]">
            Dúo clan: {d.wins}V–{d.games - d.wins}D en {d.games} juntos
          </span>
        ))}
      </div>
      <p className="text-[11px] text-[#A6A09A]">
        Datos STRATZ (snapshot generado por Muse; se refresca pidiéndolo). Si tu cuenta no está en el snapshot, la app usa la inferencia de OpenDota como siempre.
      </p>
    </section>
  );
};

export default StratzPositionCard;
