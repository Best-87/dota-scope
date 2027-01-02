import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Skull, Trophy, ChevronRight, Users } from 'lucide-react';
import { getHeroes } from '../../api/opendota';
import type { HeroStats } from '../../api/types';
import HeroIcon from '../common/HeroIcon';
import ItemLinkedText from '../common/ItemLinkedText';
import { useConstants } from '../../hooks/useConstants';
import { resolveHeroPortraitUrl } from '../../utils/formatting';
import { fetchStratzLive, getStratzToken } from '../../api/stratzLive';
import { computeStratzMatchups, type StratzMatchupEntry } from '../../utils/stratzMatchups';

interface NemesisAndPreyProps {
  accountId: number;
}

type TimeRange = 7 | 15 | 30 | 'all';

const TIME_RANGES: { value: TimeRange; label: string }[] = [
  { value: 7, label: '7d' },
  { value: 15, label: '15d' },
  { value: 30, label: '30d' },
  { value: 'all', label: 'Todo' },
];

/** Returns up to 2 hero IDs that are good counters based on roles */
function getCounterHeroIds(
  roles: string[] = [],
  allHeroStats: HeroStats[],
  excludeId: number
): number[] {
  // Pick heroes with high with_win rate that could counter based on role
  const candidates = allHeroStats
    .filter((h) => h.hero_id !== excludeId && h.with_games >= 3)
    .map((h) => ({
      id: h.hero_id,
      wr: h.with_games > 0 ? Math.round((h.with_win / h.with_games) * 100) : 0,
    }))
    .sort((a, b) => b.wr - a.wr)
    .slice(0, 2);
  return candidates.map((c) => c.id);
}

function getCounterTip(roles: string[] = []): string {
  if (roles.includes('Escape')) {
    return 'Prioriza control instantáneo (Orchid, Scythe of Vyse, Atos) y Nullifier para evitar que escape.';
  }
  if (roles.includes('Durable')) {
    return 'Compra Spirit Vessel, Eye of Skadi o Silver Edge para cortar su regeneración y pasivas defensivas.';
  }
  if (roles.includes('Pusher')) {
    return 'Limpia oleadas rápido desde lejos, defiende torres temprano con TP y castiga su split-push con smokes.';
  }
  if (roles.includes('Nuker') || roles.includes('Disabler')) {
    return 'Asegura Black King Bar (BKB), Lotus Orb o Glimmer Cape para sobrevivir su ráfaga inicial.';
  }
  if (roles.includes('Carry')) {
    return 'Invade su jungla con visión agresiva, gankea antes de su primer ítem mayor y arma Ghost Scepter / Heaven\'s Halberd.';
  }
  return 'Controla su ritmo con wards en sus rutas de farmeo y coordina iniciaciones en grupo antes de que escale.';
}

export const NemesisAndPrey: React.FC<NemesisAndPreyProps> = ({ accountId }) => {
  const navigate = useNavigate();
  const { heroes, getHeroName, getHeroIcon } = useConstants();
  const [range, setRange] = useState<TimeRange>(15);
  const minGames = 3; // fijo: sin slider, encabezado limpio
  const [stats, setStats] = useState<HeroStats[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'nemesis' | 'prey' | 'synergy'>('nemesis');
  const [stratz, setStratz] = useState<{entries: Record<string, StratzMatchupEntry[]>; analyzed: number} | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const days = range === 'all' ? undefined : range;
    getHeroes(accountId, days)
      .then((data) => {
        if (active) {
          setStats(Array.isArray(data) ? data : []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setStats([]);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [accountId, range]);

  useEffect(() => {
    let active = true;
    if (!getStratzToken()) { setStratz(null); return; }
    fetchStratzLive(accountId).then((live) => {
      if (!active) return;
      const since = range === 'all' ? undefined : Math.floor(Date.now()/1000) - range*86400;
      const r = computeStratzMatchups(live.matches, accountId, { sinceSeconds: since });
      setStratz(r.analyzedMatches ? { entries: { nemesis: r.nemesis, prey: r.prey, synergy: r.synergies }, analyzed: r.analyzedMatches } : null);
    }).catch(() => { if (active) setStratz(null); });
    return () => { active = false; };
  }, [accountId, range]);

  const { nemesis, prey, synergy } = useMemo(() => {
    const valid = stats.filter((h) => h.against_games >= minGames);

    const withRate = valid.map((h) => {
      const wins = h.against_win;
      const losses = h.against_games - h.against_win;
      const winRate = h.against_games > 0 ? Math.round((wins / h.against_games) * 100) : 0;
      return { ...h, wins, losses, winRate };
    });

    const nemesisList = [...withRate]
      .filter((h) => h.losses > 0)
      .sort((a, b) => a.winRate - b.winRate || b.losses - a.losses)
      .slice(0, 5);

    const preyList = [...withRate]
      .filter((h) => h.wins > 0)
      .sort((a, b) => b.winRate - a.winRate || b.wins - a.wins)
      .slice(0, 5);

    const synergyList = stats.filter((h) => h.with_games >= minGames)
      .map((h) => ({ ...h, wins: h.with_win, losses: h.with_games - h.with_win, winRate: Math.round((h.with_win / h.with_games) * 100) }))
      .filter((h) => h.wins > 0).sort((a, b) => b.winRate - a.winRate || b.wins - a.wins).slice(0, 5);
    return { nemesis: nemesisList, prey: preyList, synergy: synergyList };
  }, [stats, minGames]);

  const getHeroImg = (heroId: number): string => resolveHeroPortraitUrl(heroes, heroId);

  const isNemesis = activeTab === 'nemesis';
  const isSynergy = activeTab === 'synergy';
  const stratzList = stratz?.entries[activeTab];
  const odList = activeTab === 'nemesis' ? nemesis : activeTab === 'prey' ? prey : synergy;
  const list = (stratzList && stratzList.length ? stratzList.map((e) => ({ hero_id: e.heroId, wins: e.wins, losses: e.losses, winRate: e.winrate, games: e.games, stratz: e })) : odList.map((h:any) => ({ ...h, games: isSynergy ? h.with_games : h.against_games, stratz: null }))) as any[];

  return (
    <div className="df-card rounded-2xl shadow-xl overflow-hidden">
      {/* Cabecera nueva (negro puro Glass): título limpio, pills de la
          casa con activa dorada y periodo en píldoras. Sin cajas marrones,
          sin bordes dorados, sin filtro corredizo. */}
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/[0.09] bg-white/[0.04] text-[#D6AD55] shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]"
          >
            {isNemesis ? <Skull className="h-[18px] w-[18px]" /> : isSynergy ? <Users className="h-[18px] w-[18px]" /> : <Trophy className="h-[18px] w-[18px]" />}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold leading-tight tracking-tight text-white">
              {isNemesis ? 'Tus némesis' : isSynergy ? 'Tus sinergias' : 'Tus víctimas'}
            </h2>
            <p className="mt-0.5 text-[11px] leading-tight text-white/45">
              {isNemesis ? 'Héroes contra los que más pierdes' : isSynergy ? 'Aliados con los que más ganas' : 'Héroes contra los que más ganas'}
              {' · '}
              {range === 'all' ? 'todo tu historial' : `últimos ${range} días`}
            </p>
          </div>
        </div>

        <p className="mt-1 text-[10px] leading-tight text-white/35">{stratz ? `STRATZ en vivo · ${stratz.analyzed} partidas con posición real · muestra mín. ${minGames}` : 'OpenDota · pega tu token STRATZ en Más para posición/bracket reales'}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {/* Némesis / Víctimas */}
          <div className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]" role="tablist" aria-label="Némesis o víctimas">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'nemesis'}
              onClick={() => setActiveTab('nemesis')}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                activeTab === 'nemesis'
                  ? 'bg-gradient-to-b from-[#f0d48a] to-[#d6ad55] text-[#1a1408] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              <Skull className="h-3.5 w-3.5" />
              Némesis
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'prey'}
              onClick={() => setActiveTab('prey')}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                activeTab === 'prey'
                  ? 'bg-gradient-to-b from-[#f0d48a] to-[#d6ad55] text-[#1a1408] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              Víctimas
            </button>
            <button type="button" role="tab" aria-selected={activeTab === 'synergy'} onClick={() => setActiveTab('synergy')}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${activeTab === 'synergy' ? 'bg-gradient-to-b from-[#f0d48a] to-[#d6ad55] text-[#1a1408] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]' : 'text-white/55 hover:text-white'}`}>
              <Users className="h-3.5 w-3.5" />Sinergias
            </button>
          </div>
          {/* Periodo */}
          <div className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]" aria-label="Periodo">
            {TIME_RANGES.map((r) => (
              <button
                key={String(r.value)}
                type="button"
                aria-pressed={range === r.value}
                onClick={() => setRange(r.value)}
                className={`rounded-full px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  range === r.value
                    ? 'bg-gradient-to-b from-[#f0d48a] to-[#d6ad55] font-black text-[#1a1408] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-400 font-mono">
          Cargando historial de enfrentamientos...
        </div>
      ) : list.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-500">
          No hay suficientes partidas en este período (mín. {minGames}).
        </div>
      ) : (
        <div className="divide-y divide-white/[0.05]">
          {list.map((h) => {
            const heroInfo = heroes?.[h.hero_id] as { roles?: string[] } | undefined;
            const imgUrl = getHeroImg(h.hero_id);
            const iconUrl = getHeroIcon(h.hero_id);
            const name = getHeroName(h.hero_id);
            const counterIds = getCounterHeroIds(heroInfo?.roles ?? [], stats, h.hero_id);
            const tip = getCounterTip(heroInfo?.roles ?? []);

            return (
              <div key={h.hero_id} className="px-5 py-4">
                {/* Hero row */}
                <div className="flex items-center gap-4">
                  {/* Large hero portrait */}
                  <div className="relative w-16 h-16 rounded-xl overflow-hidden flex-shrink-0 bg-slate-800 border border-white/[0.09] shadow-lg">
                    {imgUrl ? (
                      <img
                        src={imgUrl}
                        alt={name}
                        className="w-full h-full object-cover"
                        loading="lazy" decoding="async"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <span className="text-slate-400 font-bold text-sm uppercase">{name.slice(0, 2)}</span>
                      </div>
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-black text-white truncate">{name}</div>
                    <div className={`text-xs font-bold mt-0.5 ${isNemesis ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {isNemesis
                        ? `Ganas ${h.winRate}% · ${h.wins}V–${h.losses}D · muestra ${h.games}`
                        : `Ganas ${h.winRate}% · ${h.wins}V–${h.losses}D · muestra ${h.games}`}
                    </div>
                    {h.stratz && <div className="text-[10px] text-white/40 mt-0.5">{h.stratz.topPosition ? `Pos ${h.stratz.topPosition}` : 'Pos N/D'}{h.stratz.myTopPosition ? ` · tú Pos ${h.stratz.myTopPosition}` : ''}{h.stratz.topBracket != null ? ` · bracket STRATZ ${h.stratz.topBracket}` : ' · bracket N/D'}{h.stratz.myTopHeroId ? ` · tu héroe: ${getHeroName(h.stratz.myTopHeroId)}` : ''}</div>}
                  </div>
                </div>

                {/* PICK INTO IT / PLAY AGAINST section */}
                {isNemesis && counterIds.length > 0 && (
                  <div className="mt-3">
                    <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                      Juega contra él con
                    </div>
                    <div className="flex gap-3 flex-wrap">
                      {counterIds.map((cid) => {
                        const cIconUrl = getHeroIcon(cid);
                        const cImgUrl = getHeroImg(cid);
                        const cName = getHeroName(cid);
                        const cStat = stats.find((s) => s.hero_id === cid);
                        const cWr = cStat && cStat.with_games > 0
                          ? Math.round((cStat.with_win / cStat.with_games) * 100)
                          : null;

                        return (
                          <div key={cid} className="flex items-center gap-2 bg-white/[0.03] border border-white/[0.08] rounded-2xl px-2.5 py-2">
                            <div className="w-9 h-9 rounded-lg overflow-hidden flex-shrink-0 bg-slate-800 border border-white/[0.10]">
                              {cImgUrl || cIconUrl ? (
                                <img
                                  src={cImgUrl || cIconUrl}
                                  alt={cName}
                                  className="w-full h-full object-cover"
                                  loading="lazy" decoding="async"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <span className="text-[9px] text-slate-400 font-bold uppercase">{cName.slice(0, 2)}</span>
                                </div>
                              )}
                            </div>
                            <div>
                              <div className="text-[11px] font-bold text-slate-200 leading-tight truncate max-w-[80px]">{cName}</div>
                              {cWr !== null && (
                                <div className="text-[10px] font-mono text-emerald-400 leading-tight">
                                  ganas {cWr}%
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Tactical tip */}
                    <div className="mt-2.5 text-[11px] text-slate-400 leading-relaxed">
                      <span className="text-amber-400 font-bold">Consejo: </span>
                      <ItemLinkedText text={tip} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Footer CTA */}
      <div className="px-4 py-3 border-t border-white/[0.06]">
        <button
          type="button"
          onClick={() => navigate('/guides')}
          className="w-full flex items-center justify-between text-sm font-bold text-[#D6AD55] hover:text-[#ecca7d] transition py-0.5"
        >
          <span>
            {isNemesis ? 'Cómo lidiar con estos héroes' : isSynergy ? 'Combos que te funcionan' : 'Héroes que sigues dominando'}
          </span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export default NemesisAndPrey;
