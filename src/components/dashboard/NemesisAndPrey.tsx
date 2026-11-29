import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Skull, Trophy, Calendar, ChevronRight } from 'lucide-react';
import { getHeroes } from '../../api/opendota';
import type { HeroStats } from '../../api/types';
import HeroIcon from '../common/HeroIcon';
import { useConstants } from '../../hooks/useConstants';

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
  const [minGames, setMinGames] = useState<number>(3);
  const [stats, setStats] = useState<HeroStats[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'nemesis' | 'prey'>('nemesis');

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

  const { nemesis, prey } = useMemo(() => {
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

    return { nemesis: nemesisList, prey: preyList };
  }, [stats, minGames]);

  /** Get full image (portrait) URL for a hero */
  function getHeroImg(heroId: number): string {
    const hero = heroes?.[heroId] as { img?: string; icon?: string } | undefined;
    if (!hero) return '';
    const path = hero.img || hero.icon || '';
    if (!path) return '';
    if (path.startsWith('http')) return path;
    const clean = path.startsWith('/') ? path : `/${path}`;
    return `https://cdn.cloudflare.steamstatic.com${clean}`;
  }

  const list = activeTab === 'nemesis' ? nemesis : prey;
  const isNemesis = activeTab === 'nemesis';

  return (
    <div className="bg-gradient-to-b from-[#111520]/90 to-[#0c0f16]/95 border border-white/[0.08] rounded-2xl shadow-xl overflow-hidden">
      {/* Header */}
      <div className="px-5 pt-5 pb-4 border-b border-white/[0.06]">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-black text-white tracking-tight">
              {isNemesis ? 'Tus némesis' : 'Tus víctimas'}
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Últimos {range === 'all' ? 'todos los tiempos' : `${range} días`}
              {' · héroes contra los que '}
              {isNemesis ? 'más pierdes' : 'más ganas'}
            </p>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Min games slider */}
            <div className="flex items-center gap-2 bg-[#090b10] px-3 py-1.5 rounded-xl border border-white/[0.08]">
              <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                Mín: <strong className="text-amber-400">{minGames}</strong>
              </span>
              <input
                type="range"
                min={1}
                max={20}
                value={minGames}
                onChange={(e) => setMinGames(Number(e.target.value))}
                className="w-20 accent-amber-500 cursor-pointer"
                aria-label="Mínimo de partidas"
              />
            </div>

            {/* Time range */}
            <div className="flex items-center gap-0.5 bg-[#090b10] p-1 rounded-xl border border-white/[0.08]">
              <Calendar className="w-3.5 h-3.5 text-slate-400 mx-1.5" />
              {TIME_RANGES.map((r) => (
                <button
                  key={String(r.value)}
                  type="button"
                  onClick={() => setRange(r.value)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    range === r.value
                      ? 'bg-amber-500 text-slate-950 font-black shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Tab switcher */}
        <div className="flex gap-1 mt-4 bg-[#090b10] p-1 rounded-xl border border-white/[0.08] w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('nemesis')}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'nemesis'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Skull className="w-3.5 h-3.5" />
            Némesis
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('prey')}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'prey'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            Víctimas
          </button>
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
                  <div className="relative w-16 h-16 rounded-xl overflow-hidden flex-shrink-0 bg-slate-800 border border-white/[0.08] shadow-lg">
                    {imgUrl ? (
                      <img
                        src={imgUrl}
                        alt={name}
                        className="w-full h-full object-cover"
                        loading="lazy"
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
                        ? `Ganas ${h.winRate}% · ${h.wins}/${h.against_games} partidas`
                        : `Ganas ${h.winRate}% · ${h.wins}/${h.against_games} partidas`}
                    </div>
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
                          <div key={cid} className="flex items-center gap-2 bg-[#0d1018] border border-white/[0.07] rounded-xl px-2.5 py-2">
                            <div className="w-9 h-9 rounded-lg overflow-hidden flex-shrink-0 bg-slate-800 border border-white/[0.1]">
                              {cImgUrl || cIconUrl ? (
                                <img
                                  src={cImgUrl || cIconUrl}
                                  alt={cName}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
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
                      {tip}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Footer CTA */}
      <div className="px-5 py-3 border-t border-white/[0.06] bg-[#0d1018]/60">
        <button
          type="button"
          onClick={() => navigate('/guides')}
          className="w-full flex items-center justify-between text-sm font-bold text-amber-400 hover:text-amber-300 transition py-0.5"
        >
          <span>
            {isNemesis ? 'Cómo lidiar con estos héroes' : 'Héroes que sigues dominando'}
          </span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export default NemesisAndPrey;
