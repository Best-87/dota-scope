import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ExternalLink, HeartPulse, Share2, TrendingDown, TrendingUp, Trophy, X } from 'lucide-react';
import type { MatchDetail, MatchPlayer } from '../../api/types';
import { useConstants } from '../../hooks/useConstants';
import { formatDuration, formatRelativeDayTime, getRankName, isRadiant, resolveHeroFullBodyUrl } from '../../utils/formatting';
import HeroIcon from '../common/HeroIcon';
import { getAbilityIdsConstants } from '../../api/opendota';

const k = (v?: number | null) => (v == null ? 'N/A' : v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(Math.round(v)));
const BENCH_LABELS: Record<string, string> = {
  gold_per_min: 'Oro por minuto', xp_per_min: 'XP por minuto', kills_per_min: 'Asesinatos por minuto',
  last_hits_per_min: 'Last hits por minuto', hero_damage_per_min: 'Daño a héroes por minuto',
  hero_healing_per_min: 'Curación por minuto', tower_damage: 'Daño a torres', stuns_per_min: 'Aturdimientos por minuto',
  lhten: 'Last hits a los 10 min',
};

interface Reason { title: string; body: string; pct?: number; pctLabel?: string }

export const MatchHeroAnalysis: React.FC<{ match: MatchDetail; focusAccountId?: number | null; heroNames: Record<number, string> }> = ({ match, focusAccountId, heroNames }) => {
  const navigate = useNavigate();
  const { heroes, items } = useConstants() as any;
  const itemIds = useMemo(() => { const m: Record<number, string> = {}; Object.entries(items || {}).forEach(([key, it]: any) => { if (it?.id) m[it.id] = key; }); return m; }, [items]);
  const [shareOpen, setShareOpen] = useState(false);
  const [openPlayer, setOpenPlayer] = useState<number | null>(null);
  const [abilityIds, setAbilityIds] = useState<Record<string, string>>({});
  React.useEffect(() => { getAbilityIdsConstants().then(setAbilityIds).catch(() => {}); }, []);

  const focus: MatchPlayer | undefined = match.players?.find((p) => focusAccountId && p.account_id === focusAccountId) || match.players?.[0];
  const focusRadiant = focus ? isRadiant(focus.player_slot) : true;
  const won = focusRadiant === match.radiant_win;
  const heroName = focus ? heroNames[focus.hero_id] || 'Héroe' : 'Héroe';
  const sign = focusRadiant ? 1 : -1;
  const goldAdv = match.radiant_gold_adv || [];
  const teamAdv = goldAdv.map((v) => v * sign);
  const avgRank = (match as any).average_rank ?? focus?.average_rank ?? null;

  const reasons = useMemo<Reason[]>(() => {
    if (!focus) return [];
    const out: Reason[] = [];
    const at10 = teamAdv[10] ?? teamAdv[Math.min(10, teamAdv.length - 1)];
    if (at10 != null && teamAdv.length > 1) {
      const kept = Math.sign(teamAdv[teamAdv.length - 1]) === Math.sign(at10) && at10 !== 0;
      out.push({
        title: at10 >= 0 ? 'Ganaron la fase de líneas' : 'Perdieron la fase de líneas',
        body: `Tu equipo estaba ${Math.abs(at10 / 1000).toFixed(1)}k de oro ${at10 >= 0 ? 'arriba' : 'abajo'} al minuto 10${kept ? ' y mantuvo la ventaja' : ''}.`,
      });
    }
    const deathsPerMin = focus.deaths / Math.max(1, match.duration / 60);
    const bench = Object.entries(focus.benchmarks || {}).filter(([key]) => BENCH_LABELS[key]).sort((a, b) => b[1].pct - a[1].pct)[0];
    if (bench) {
      out.push({
        title: bench[1].pct >= 0.5 ? 'Difícil de matar' : 'A mejorar',
        body: `${deathsPerMin.toFixed(2)} muertes por minuto · ${BENCH_LABELS[bench[0]]}: mejor que el ${Math.round(bench[1].pct * 100)}% de los jugadores de ${heroName}.`,
        pct: bench[1].pct, pctLabel: `${Math.round(bench[1].pct * 100)}%`,
      });
    } else {
      out.push({ title: deathsPerMin < 0.2 ? 'Difícil de matar' : 'Muertes por minuto', body: `${deathsPerMin.toFixed(2)} muertes por minuto en ${formatDuration(match.duration)}.` });
    }
    const team = (match.players || []).filter((p) => isRadiant(p.player_slot) === focusRadiant);
    const teamDmg = team.reduce((a, p) => a + (p.hero_damage || 0), 0);
    if (teamDmg > 0) out.push({ title: 'Impacto en peleas', body: `Hiciste el ${Math.round(((focus.hero_damage || 0) / teamDmg) * 100)}% del daño a héroes de tu equipo (${k(focus.hero_damage)}).` });
    if ((focus.tower_damage || 0) > 0) out.push({ title: 'Presión a estructuras', body: `${k(focus.tower_damage)} de daño a torres y edificios.` });
    return out.slice(0, 4);
  }, [focus, match, teamAdv, heroName, focusRadiant]);

  const mvp = useMemo(() => {
    const ps = match.players || [];
    if (!ps.length) return null;
    return [...ps].sort((a, b) => ((b.kills + b.assists) / (b.deaths + 1) + (b.hero_damage || 0) / 20000) - ((a.kills + a.assists) / (a.deaths + 1) + (a.hero_damage || 0) / 20000))[0];
  }, [match]);

  if (!focus) return null;
  const maxAdv = Math.max(1000, ...teamAdv.map((v) => Math.abs(v)));
  const W = 100, H = 30, mid = H / 2;
  const pts = teamAdv.map((v, i) => `${(i / Math.max(1, teamAdv.length - 1)) * W},${mid - (v / maxAdv) * (mid - 2)}`).join(' ');
  const at10x = teamAdv.length > 10 ? (10 / (teamAdv.length - 1)) * W : 0;
  const objectives = (match.objectives || []).filter((o) => o.time > 0 && o.time <= match.duration);
  const barracks = objectives.filter((o) => o.type === 'building_kill' && /rax/.test(o.key || ''));
  const roshans = objectives.filter((o) => /ROSHAN/.test(o.type));
  const itemIdsOf = (p: MatchPlayer) => [p.item_0, p.item_1, p.item_2, p.item_3, p.item_4, p.item_5, p.item_neutral].filter(Boolean) as number[];
  const itemImg = (id: number) => {
    const key = itemIds[id];
    const it = key ? items?.[key] : null;
    return it?.img ? `https://cdn.cloudflare.steamstatic.com${it.img}` : key ? `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/items/${key}.png` : '';
  };
  const share = async () => {
    const text = `DotaScope · ${won ? 'VICTORIA' : 'DERROTA'} · ${heroName} ${focus.kills}/${focus.deaths}/${focus.assists} · ${formatDuration(match.duration)}${reasons[0] ? ` · ${reasons[0].title}` : ''}`;
    try { if (navigator.share) await navigator.share({ title: 'DotaScope', text, url: window.location.href }); else await navigator.clipboard.writeText(`${text} ${window.location.href}`); } catch { /* cancelado */ }
    setShareOpen(false);
  };
  const teamSection = (radiant: boolean) => {
    const ps = (match.players || []).filter((p) => isRadiant(p.player_slot) === radiant);
    const maxDmg = Math.max(1, ...(match.players || []).map((p) => p.hero_damage || 0));
    return (
      <div className="space-y-1.5">
        <h3 className={`text-sm font-black ${radiant ? 'text-emerald-400' : 'text-rose-400'}`}>{radiant ? 'Radiant' : 'Dire'}</h3>
        {ps.map((p) => {
          const open = openPlayer === p.player_slot;
          return (
            <div key={p.player_slot} className="rounded-xl bg-black/30 border border-[#d6ad55]/15 overflow-hidden">
              <button onClick={() => setOpenPlayer(open ? null : p.player_slot)} className="w-full flex items-center gap-2.5 px-3 py-2 text-left">
                <span className={`w-1 self-stretch rounded ${radiant ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                <HeroIcon heroId={p.hero_id} size="sm" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-white truncate">{p.personaname || heroNames[p.hero_id] || 'Jugador'}{p.account_id === focusAccountId ? ' · Tú' : ''}</span>
                  <span className="block text-[11px] text-gray-400">DMG {k(p.hero_damage)} · Recibido {k(p.damage_taken)}</span>
                  <span className="block h-1 mt-1 rounded bg-white/10"><span className={`block h-1 rounded ${radiant ? 'bg-emerald-400' : 'bg-rose-400'}`} style={{ width: `${((p.hero_damage || 0) / maxDmg) * 100}%` }} /></span>
                </span>
                <ChevronDown className={`w-4 h-4 text-gray-400 transition ${open ? 'rotate-180' : ''}`} />
              </button>
              {open && (
                <div className="px-3 pb-3 pt-1 text-xs text-gray-300 space-y-2 border-t border-white/5">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono">
                    <span>K/D/A {p.kills}/{p.deaths}/{p.assists}</span><span>GPM {p.gold_per_min ?? '—'}</span><span>XPM {p.xp_per_min ?? '—'}</span>
                    <span>Patrimonio {k(p.net_worth)}</span><span>Torres {k(p.tower_damage)}</span><span>Curación {k(p.hero_healing)}</span>
                  </div>
                  <div className="flex gap-1.5 flex-wrap">{itemIdsOf(p).map((id, i) => itemImg(id) ? <img key={i} src={itemImg(id)} alt="" className="w-9 h-7 rounded object-cover border border-[#d6ad55]/25" loading="lazy" /> : null)}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-black text-white">Detalles de la partida</h2>
        <p className="text-xs text-gray-400 font-mono">Partida {match.match_id}</p>
      </div>
      {/* Cabecera héroe del jugador */}
      <section className="relative overflow-hidden rounded-3xl border border-[#d6ad55]/30 bg-gradient-to-br from-[#171208] via-black to-[#0a0908] min-h-[170px]">
        <img src={resolveHeroFullBodyUrl(heroes, focus.hero_id)} alt={heroName} className="absolute right-0 bottom-0 h-[190px] sm:h-[230px] object-contain opacity-95 pointer-events-none" loading="lazy" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/40 to-transparent" />
        <div className="relative p-5 sm:p-6">
          <span className={`text-[11px] font-black tracking-[0.2em] ${won ? 'text-emerald-400' : 'text-rose-400'}`}>{won ? 'VICTORIA' : 'DERROTA'}</span>
          <h2 className="text-2xl sm:text-3xl font-black text-white mt-1">{heroName}</h2>
          <div className="text-3xl sm:text-4xl font-black text-white font-mono mt-2">{focus.kills} / {focus.deaths} / {focus.assists}</div>
          <p className="text-sm text-gray-300 mt-2">{formatDuration(match.duration)} · {formatRelativeDayTime(match.start_time)}{avgRank ? <> · Rango promedio<br />{getRankName(Math.round(avgRank))}</> : null}</p>
        </div>
      </section>

      {/* Por qué ganaste/perdiste */}
      <section className="rounded-3xl border border-[#d6ad55]/25 bg-[#100d08] p-5 space-y-4">
        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="text-xl font-black text-white">{won ? 'Por qué ganaste' : 'Por qué perdiste'}</h2>
          {reasons[0] && <span className={`px-3 py-1 rounded-full text-xs font-bold border ${won ? 'text-emerald-300 border-emerald-400/50 bg-emerald-400/10' : 'text-rose-300 border-rose-400/50 bg-rose-400/10'}`}>{reasons[0].title}</span>}
          <button onClick={() => setShareOpen(true)} aria-label="Compartir partida" className="ml-auto p-2 rounded-xl border border-[#d6ad55]/30 text-[#e8c15a] hover:bg-[#d6ad55]/10"><Share2 className="w-5 h-5" /></button>
        </div>
        <p className="text-sm text-gray-400">{goldAdv.length > 1 ? 'Desde la repetición parseada' : 'Partida sin parsear: sin gráfico de oro'}</p>
        {teamAdv.length > 1 && (
          <div>
            <div className="relative">
              {teamAdv[10] != null && <span className="absolute -top-1 text-[11px] font-bold text-white bg-black/70 border border-white/15 rounded px-1.5 py-0.5" style={{ left: `${Math.min(78, at10x)}%` }}>{teamAdv[10] >= 0 ? '+' : ''}{(teamAdv[10] / 1000).toFixed(1)}k · 10'</span>}
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-28" preserveAspectRatio="none" aria-label="Ventaja de oro de tu equipo">
                <polygon points={`0,${mid} ${pts} ${W},${mid}`} fill={won ? 'rgba(52,211,153,0.25)' : 'rgba(251,113,133,0.22)'} />
                <line x1="0" y1={mid} x2={W} y2={mid} stroke="rgba(255,255,255,0.18)" strokeWidth="0.3" />
                <polyline points={pts} fill="none" stroke="#f5f0e1" strokeWidth="0.7" />
                {barracks.map((o, i) => { const x = (o.time / match.duration) * W; return <g key={`b${i}`}><line x1={x} y1="4" x2={x} y2={H - 4} stroke="rgba(52,211,153,0.5)" strokeWidth="0.3" strokeDasharray="1 1" /><rect x={x - 1.2} y={H - 4} width="2.4" height="2.4" rx="0.5" fill="#34d399" /></g>; })}
                {roshans.map((o, i) => { const x = (o.time / match.duration) * W; return <g key={`r${i}`}><line x1={x} y1="4" x2={x} y2={H - 4} stroke="rgba(232,193,90,0.6)" strokeWidth="0.3" strokeDasharray="1 1" /><rect x={x - 1.1} y={H - 4} width="2.2" height="2.2" fill="#e8c15a" transform={`rotate(45 ${x} ${H - 2.9})`} /></g>; })}
              </svg>
            </div>
            <div className="flex justify-between text-[11px] text-gray-400 font-mono"><span>0'</span><span>{Math.round(match.duration / 120)}'</span><span>{Math.round(match.duration / 60)}'</span></div>
            <div className="flex gap-5 text-xs text-gray-300 mt-2">
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />Barracas tomadas</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rotate-45 bg-[#e8c15a]" />Tu equipo tomó Roshan</span>
            </div>
          </div>
        )}
        <div className="divide-y divide-white/5">
          {reasons.map((r, i) => (
            <div key={i} className="flex gap-3 py-3.5">
              <span className="w-9 h-9 shrink-0 rounded-xl border border-emerald-400/40 bg-emerald-400/10 text-emerald-300 font-black flex items-center justify-center">{i + 1}</span>
              <div className="flex-1 min-w-0">
                <h3 className="font-black text-white flex items-center gap-2">{i === 0 ? (won ? <TrendingUp className="w-4 h-4 text-emerald-400" /> : <TrendingDown className="w-4 h-4 text-rose-400" />) : <HeartPulse className="w-4 h-4 text-emerald-400" />}{r.title}</h3>
                <p className="text-sm text-gray-300 mt-0.5">{r.body}</p>
                {r.pct != null && (
                  <div className="mt-2">
                    <div className="relative h-1.5 rounded bg-white/10">
                      <div className="absolute inset-y-0 left-0 rounded bg-emerald-400" style={{ width: `${Math.round(r.pct * 100)}%` }} />
                      <span className="absolute -top-1 bottom-[-4px] w-px bg-white/50" style={{ left: '50%' }} />
                    </div>
                    <div className="flex justify-between text-[11px] text-gray-400 mt-1"><span>Peor</span><span>promedio</span><span>Mejor</span></div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-500">Calculado desde los datos de OpenDota con reglas fijas, sin adivinar.</p>
      </section>

      {/* Detalles de tu partida */}
      <section className="space-y-3">
        <h2 className="text-xl font-black text-white">Detalles de tu partida</h2>
        <div className="grid grid-cols-3 gap-2.5">
          {[
            ['Bando', focusRadiant ? 'Radiant' : 'Dire', focusRadiant ? 'text-emerald-400' : 'text-rose-400'],
            ['GPM', String(focus.gold_per_min ?? '—'), 'text-amber-400'],
            ['XPM', String(focus.xp_per_min ?? '—'), 'text-sky-300'],
            ['Patrimonio', k(focus.net_worth), 'text-white'],
            ['Daño héroes', k(focus.hero_damage), 'text-white'],
            ['Daño recibido', k(focus.damage_taken), 'text-white'],
          ].map(([l, v, c]) => (
            <div key={l} className="rounded-2xl bg-[#14110c] border border-[#d6ad55]/15 px-3.5 py-3">
              <div className="text-[11px] text-gray-400">{l}</div>
              <div className={`text-lg font-black font-mono ${c}`}>{v}</div>
            </div>
          ))}
        </div>
        <div className="rounded-3xl bg-[#100d08] border border-[#d6ad55]/20 p-4 space-y-3">
          <h3 className="font-black text-white">Build de ítems</h3>
          <div className="flex flex-wrap gap-2">{itemIdsOf(focus).map((id, i) => itemImg(id) ? <img key={i} src={itemImg(id)} alt="" className="w-12 h-9 rounded-lg object-cover border border-[#d6ad55]/25" loading="lazy" /> : null)}</div>
          {(focus.ability_upgrades_arr?.length || 0) > 0 && (
            <>
              <h3 className="font-black text-white pt-1">Build de habilidades</h3>
              <div className="flex flex-wrap gap-1.5">{focus.ability_upgrades_arr!.slice(0, 25).map((abId, i) => { const key = abilityIds[String(abId)]; return (
                <span key={i} className="text-center">
                  {key ? <img src={`https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/abilities/${key}.png`} alt="" className="w-9 h-9 rounded-md object-cover border border-[#d6ad55]/25" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }} /> : <span className="w-9 h-9 rounded-md bg-black/50 border border-[#d6ad55]/25 flex items-center justify-center text-[#e8c15a] text-xs">?</span>}
                  <span className="block text-[10px] font-mono text-gray-400 mt-0.5">{i + 1}</span>
                </span>); })}</div>
            </>
          )}
        </div>
      </section>

      {/* Impacto + equipos */}
      <section className="space-y-4">
        <h2 className="text-xl font-black text-white">Gráfico de impacto (daño a héroes)</h2>
        <div className="rounded-3xl bg-[#100d08] border border-[#d6ad55]/20 p-4 space-y-1.5">
          {[...(match.players || [])].sort((a, b) => (b.hero_damage || 0) - (a.hero_damage || 0)).map((p) => {
            const maxD = Math.max(1, ...(match.players || []).map((x) => x.hero_damage || 0));
            const rad = isRadiant(p.player_slot);
            return (
              <div key={p.player_slot} className="flex items-center gap-2">
                <HeroIcon heroId={p.hero_id} size="sm" />
                <span className="flex-1 h-2.5 rounded bg-white/5 overflow-hidden"><span className={`block h-full rounded ${rad ? 'bg-emerald-400' : 'bg-rose-400'}`} style={{ width: `${((p.hero_damage || 0) / maxD) * 100}%` }} /></span>
                <span className="w-12 text-right text-[11px] font-mono text-gray-300">{k(p.hero_damage)}</span>
              </div>
            );
          })}
        </div>
        {teamSection(true)}
        {teamSection(false)}
        {mvp && (
          <div className="rounded-3xl border border-[#d6ad55]/40 bg-gradient-to-br from-[#1c1508] to-black p-4">
            <div className="text-xs font-black tracking-wider text-[#e8c15a]">MVP de la partida (estimado)</div>
            <div className="flex items-center gap-3 mt-2">
              <Trophy className="w-6 h-6 text-[#e8c15a]" /><HeroIcon heroId={mvp.hero_id} size="md" />
              <div>
                <div className="font-black text-white">{mvp.personaname || heroNames[mvp.hero_id] || 'Jugador'} <span className="text-gray-400 font-semibold">· {heroNames[mvp.hero_id]}</span></div>
                <div className="text-sm text-gray-300 font-mono">{mvp.kills} / {mvp.deaths} / {mvp.assists}</div>
                <div className="text-[11px] text-gray-400 font-mono">GPM {mvp.gold_per_min ?? '—'} · XPM {mvp.xp_per_min ?? '—'} · Daño héroes {k(mvp.hero_damage)} · Torres {k(mvp.tower_damage)} · Patrimonio {k(mvp.net_worth)}</div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Botones inferiores */}
      <div className="sticky bottom-[76px] lg:bottom-4 z-30 flex gap-2.5">
        <button onClick={() => navigate(`/hero-encyclopedia?hero=${focus.hero_id}`)} className="flex-1 px-4 py-3.5 rounded-2xl bg-[#1a1712] border border-[#d6ad55]/30 text-white font-black text-sm shadow-2xl">Ver detalles del héroe</button>
        <a href={`https://www.opendota.com/matches/${match.match_id}`} target="_blank" rel="noreferrer" className="flex-[1.4] px-4 py-3.5 rounded-2xl bg-[#d6ad55] text-black font-black text-sm shadow-2xl inline-flex items-center justify-center gap-2">Abrir en OpenDota <ExternalLink className="w-4 h-4" /></a>
      </div>

      {shareOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-4" role="dialog" aria-label="Compartir partida">
          <div className="w-full max-w-sm space-y-3">
            <div className="flex items-center justify-between text-white font-black">Compartir esta partida
              <button onClick={() => setShareOpen(false)} aria-label="Cerrar" className="p-1.5 rounded-lg border border-white/20"><X className="w-4 h-4" /></button>
            </div>
            <div className="relative overflow-hidden rounded-3xl border border-[#d6ad55]/40 bg-gradient-to-br from-[#171208] to-black p-5 min-h-[240px]">
              <img src={resolveHeroFullBodyUrl(heroes, focus.hero_id)} alt="" className="absolute right-0 bottom-0 h-56 object-contain opacity-90" />
              <div className="relative">
                <div className="text-[10px] tracking-[0.25em] text-[#e8c15a] font-black">DOTASCOPE</div>
                <div className={`text-4xl font-black mt-2 ${won ? 'text-emerald-400' : 'text-rose-400'}`}>{won ? 'VICTORIA' : 'DERROTA'}</div>
                <div className="text-white font-bold mt-1">{heroName}</div>
                <div className="text-gray-300 text-sm font-mono">K/D/A {focus.kills}/{focus.deaths}/{focus.assists} · {formatDuration(match.duration)}</div>
                {reasons[0] && <><div className="text-[10px] tracking-widest text-gray-400 mt-4">{won ? 'POR QUÉ GANASTE' : 'POR QUÉ PERDISTE'}</div>
                <div className="text-white font-black">{reasons[0].title}</div>
                <p className="text-xs text-gray-300 max-w-[220px]">{reasons[0].body}</p></>}
              </div>
            </div>
            <button onClick={share} className="w-full py-3.5 rounded-2xl bg-[#d6ad55] text-black font-black inline-flex items-center justify-center gap-2"><Share2 className="w-4 h-4" />Compartir</button>
          </div>
        </div>
      )}
    </div>
  );
};
export default MatchHeroAnalysis;
