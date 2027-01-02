import React, { useEffect, useMemo, useState } from 'react';
import {
  stratzMatchesFor,
  aggregatePositions,
  aggregateLanes,
  duoStats,
  laneLabel,
  STRATZ_GENERATED_AT,
  type StratzMatch,
} from '../../utils/stratzSnapshot';
import {
  fetchStratzLive,
  getStratzToken,
  readStratzCache,
  STRATZ_TOKEN_EVENT,
  StratzLiveError,
} from '../../api/stratzLive';

const POS_NAMES: Record<number, string> = {
  1: 'Carry',
  2: 'Mid',
  3: 'Offlane',
  4: 'Pos 4',
  5: 'Pos 5',
};

/**
 * Posición real 1–5 y línea de STRATZ.
 * Con token personal en el dispositivo: en vivo desde tu IP, caché 6 h.
 * Sin token o con error (403/429): snapshot fechado; cuentas fuera del
 * snapshot sin token ven cómo activarlo. Fallback OpenDota intacto.
 */
export const StratzPositionCard: React.FC<{
  accountId: number;
  getHeroName: (heroId: number) => string;
}> = ({ accountId, getHeroName }) => {
  const snapshot = useMemo(() => stratzMatchesFor(accountId), [accountId]);
  const [live, setLive] = useState<{ matches: StratzMatch[]; fetchedAt: number; guildId: number | null; guild?: { name: string | null; tag: string | null; memberCount: number | null; rank: number | null } | null } | null>(
    () => readStratzCache(accountId),
  );
  const [hasToken, setHasToken] = useState<boolean>(() => !!getStratzToken());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = React.useCallback(
    async (force = false) => {
      if (!getStratzToken()) return;
      setLoading(true);
      try {
        const data = await fetchStratzLive(accountId, { force });
        setLive(data);
        setError('');
      } catch (e) {
        setError(e instanceof StratzLiveError ? e.message : 'STRATZ no respondió; muestro el último dato guardado');
      } finally {
        setLoading(false);
      }
    },
    [accountId],
  );

  useEffect(() => {
    setLive(readStratzCache(accountId));
    setHasToken(!!getStratzToken());
    setError('');
    void load(false);
    const onToken = () => {
      setHasToken(!!getStratzToken());
      void load(true);
    };
    window.addEventListener(STRATZ_TOKEN_EVENT, onToken);
    return () => window.removeEventListener(STRATZ_TOKEN_EVENT, onToken);
  }, [accountId, load]);

  const matches = live?.matches?.length ? live.matches : snapshot;
  const positions = useMemo(() => (matches ? aggregatePositions(matches) : []), [matches]);
  const lanes = useMemo(() => (matches ? aggregateLanes(matches) : []), [matches]);
  const duos = useMemo(() => (matches ? duoStats(matches) : []), [matches]);

  if (!matches || positions.length === 0) {
    if (hasToken) {
      return (
        <section className="order-4 df-card rounded-2xl p-3 lg:p-5 shadow-xl space-y-1.5">
          <h2 className="df-section-title">Posición real · STRATZ</h2>
          <p className="text-xs text-[#A6A09A]">
            {loading ? 'Consultando STRATZ en vivo desde tu dispositivo…' : error || 'STRATZ aún no trae partidas con posición para esta cuenta.'}
          </p>
        </section>
      );
    }
    return (
      <section className="order-4 df-card rounded-2xl p-3 lg:p-5 shadow-xl space-y-1.5">
        <h2 className="df-section-title">Posición real · STRATZ</h2>
        <p className="text-xs text-[#A6A09A]">
          Actívalo en Más → «STRATZ en vivo · tu token» con tu token gratuito de stratz.com/api
          y tu rol 1–5 y línea se actualizan solos, sin inferir.
        </p>
      </section>
    );
  }

  const isLive = !!live?.matches?.length;
  const date = new Date(isLive ? live!.fetchedAt : STRATZ_GENERATED_AT).toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  const best = [...positions].filter((p) => p.games >= 5).sort((a, b) => b.winrate - a.winrate)[0];
  return (
    <section className="order-4 df-card rounded-2xl p-3 lg:p-5 shadow-xl space-y-2.5 lg:space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="df-section-title">Posición real · STRATZ</h2>
        <span className="flex items-center gap-1.5">
          <span className={`text-[10px] font-bold uppercase tracking-wider rounded-md px-1.5 py-0.5 border ${isLive ? 'text-emerald-300 border-emerald-400/40' : 'text-[#D6AD55] border-[#D6AD55]/30'}`}>
            {isLive ? `En vivo · ${date}` : `Snapshot ${date}`}
          </span>
          {hasToken && (
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={loading}
              className="text-[11px] font-bold text-[#ECCA7D] border border-[#D6AD55]/40 rounded-md px-2 py-0.5 disabled:opacity-40"
            >
              {loading ? '…' : 'Actualizar'}
            </button>
          )}
        </span>
      </div>
      <p className="text-xs text-[#A6A09A]">
        Últimas {matches.length} partidas con posición real 1–5 y línea, sin inferir.
        {best ? ` Tu mejor rol: Pos ${best.position} ${POS_NAMES[best.position]} (${best.winrate}% en ${best.games}).` : ''}
        {isLive && live?.guild ? ` Guild ${live.guild.name || ''}${live.guild.tag ? ` [${live.guild.tag}]` : ''}${live.guild.memberCount ? ` · ${live.guild.memberCount} miembros` : ''}${live.guild.rank ? ` · rango ${live.guild.rank}` : ''}.` : isLive && live?.guildId ? ` Guild STRATZ #${live.guildId}.` : ''}
      </p>
      {error && <p className="text-[11px] text-amber-300">{error}. Sigo mostrando el último dato guardado.</p>}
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
        {isLive
          ? 'Datos STRATZ en vivo con tu token personal, guardado solo en este dispositivo; caché de 6 h.'
          : 'Datos STRATZ (snapshot fechado). Pega tu token en Más para verlo en vivo; sin token, la app usa la inferencia de OpenDota como siempre.'}
      </p>
    </section>
  );
};

export default StratzPositionCard;
