import React, { useEffect, useMemo, useState } from 'react';
import { Scale } from 'lucide-react';
import { CustomSelect } from './CustomSelect';
import { getHeroMatchups, getHeroStats } from '../../api/opendota';
import {
  compareHeroes,
  type CompareLane,
  type ComparePlan,
  type HeroCompareStat,
} from '../../utils/pickRead';

export interface CompareHeroOption {
  id: number;
  name: string;
  img: string;
  roles: string[];
}

interface RawStat {
  id: number;
  [key: string]: unknown;
}

/** Winrate/picks globales sumando brackets 1–8 de heroStats (datos reales). */
function globalStat(raw: RawStat | undefined): { winRate: number | null; picks: number | null } {
  if (!raw) return { winRate: null, picks: null };
  let picks = 0;
  let wins = 0;
  for (let bracket = 1; bracket <= 8; bracket += 1) {
    picks += Number(raw[`${bracket}_pick`]) || 0;
    wins += Number(raw[`${bracket}_win`]) || 0;
  }
  if (picks <= 0) return { winRate: null, picks: null };
  return { winRate: Math.round((wins / picks) * 1000) / 10, picks };
}

/**
 * Comparador de dos héroes con veredicto. Reutiliza heroStats y matchups
 * ya cacheados por A1; selectores desplegables dark/gold de la casa.
 */
export const HeroCompare: React.FC<{ heroes: CompareHeroOption[] }> = ({ heroes }) => {
  const sorted = useMemo(
    () => [...heroes].sort((x, y) => x.name.localeCompare(y.name, 'es')),
    [heroes]
  );
  const [aId, setAId] = useState<number>(sorted[0]?.id ?? 0);
  const [bId, setBId] = useState<number>(sorted[1]?.id ?? 0);
  const [lane, setLane] = useState<CompareLane>('safe');
  const [plan, setPlan] = useState<ComparePlan>('balanced');
  const [stats, setStats] = useState<Record<number, RawStat>>({});
  const [direct, setDirect] = useState<{ games: number; aWinRate: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (sorted.length > 0 && !sorted.some((h) => h.id === aId)) setAId(sorted[0].id);
    if (sorted.length > 1 && !sorted.some((h) => h.id === bId)) setBId(sorted[1].id);
    // Solo al llegar la lista de héroes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted.length]);

  useEffect(() => {
    let active = true;
    getHeroStats<RawStat>()
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        const map: Record<number, RawStat> = {};
        for (const raw of list) map[raw.id] = raw;
        setStats(map);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!aId || !bId || aId === bId) {
      setDirect(null);
      return;
    }
    let active = true;
    setLoading(true);
    getHeroMatchups(aId)
      .then((list) => {
        if (!active) return;
        const row = Array.isArray(list) ? list.find((m) => m.hero_id === bId) : undefined;
        setDirect(
          row && row.games_played > 0
            ? {
                games: row.games_played,
                aWinRate: Math.round((row.wins / row.games_played) * 1000) / 10,
              }
            : null
        );
      })
      .catch(() => {
        if (active) setDirect(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [aId, bId]);

  const heroA = sorted.find((h) => h.id === aId);
  const heroB = sorted.find((h) => h.id === bId);

  const result = useMemo(() => {
    if (!heroA || !heroB || heroA.id === heroB.id) return null;
    const toStat = (h: CompareHeroOption): HeroCompareStat => ({
      id: h.id,
      name: h.name,
      roles: h.roles,
      ...globalStat(stats[h.id]),
    });
    return compareHeroes(toStat(heroA), toStat(heroB), lane, plan, direct);
  }, [heroA, heroB, stats, lane, plan, direct]);

  const options = sorted.map((h) => ({ value: h.id, label: h.name }));
  const selectClass =
    'w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-gray-200';

  return (
    <div className="bg-gradient-to-b from-amber-950/30 via-slate-900/90 to-slate-950 border border-amber-500/30 rounded-3xl p-5 shadow-xl">
      <h3 className="text-base font-bold text-white flex items-center gap-2">
        <Scale className="w-5 h-5 text-amber-400" />
        Comparar héroes
      </h3>
      <p className="text-xs text-gray-400 mt-0.5">
        Veredicto con winrate global, enfrentamiento directo y encaje por roles. Datos de OpenDota.
      </p>

      <div className="grid grid-cols-2 gap-3 mt-4">
        <div>
          <div className="text-[11px] font-bold text-gray-400 mb-1">Héroe A</div>
          <CustomSelect value={aId} onChange={setAId} options={options} className={selectClass} ariaLabel="Héroe A" />
        </div>
        <div>
          <div className="text-[11px] font-bold text-gray-400 mb-1">Héroe B</div>
          <CustomSelect value={bId} onChange={setBId} options={options} className={selectClass} ariaLabel="Héroe B" />
        </div>
        <div>
          <div className="text-[11px] font-bold text-gray-400 mb-1">Línea</div>
          <CustomSelect
            value={lane}
            onChange={(v) => setLane(v as CompareLane)}
            options={[
              { value: 'safe', label: 'Safe lane' },
              { value: 'mid', label: 'Mid' },
              { value: 'offlane', label: 'Offlane' },
            ]}
            className={selectClass}
            ariaLabel="Línea"
          />
        </div>
        <div>
          <div className="text-[11px] font-bold text-gray-400 mb-1">Plan de partida</div>
          <CustomSelect
            value={plan}
            onChange={(v) => setPlan(v as ComparePlan)}
            options={[
              { value: 'balanced', label: 'Equilibrado' },
              { value: 'fast', label: 'Terminar rápido' },
              { value: 'late', label: 'Ir a late' },
            ]}
            className={selectClass}
            ariaLabel="Plan de partida"
          />
        </div>
      </div>

      {heroA && heroB && heroA.id !== heroB.id && (
        <div className="flex items-center justify-center gap-4 mt-4">
          {[heroA, heroB].map((h) => (
            <div key={h.id} className="text-center">
              <img
                src={h.img}
                alt={h.name}
                className={`w-16 h-16 rounded-2xl object-cover border ${
                  result?.winnerId === h.id ? 'border-amber-400' : 'border-slate-700'
                }`}
              />
              <div className="text-xs font-bold text-white mt-1 max-w-[96px] truncate">{h.name}</div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <p className="text-xs text-rose-300 mt-4">
          No se pudieron cargar las estadísticas globales; el veredicto puede quedar sin datos.
        </p>
      )}
      {heroA && heroB && heroA.id === heroB.id ? (
        <p className="text-xs text-gray-400 mt-4 text-center">Elige dos héroes distintos para comparar.</p>
      ) : result ? (
        <div className="mt-4">
          <div className="text-sm font-extrabold text-amber-300 text-center">
            {loading ? 'Cargando enfrentamiento…' : result.verdict}
          </div>
          <div className="mt-3 space-y-2">
            {result.points.map((p) => (
              <div
                key={p.label}
                className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-slate-950/70 border border-slate-800"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-gray-200">{p.label}</div>
                  <div className="text-[11px] text-gray-400 leading-relaxed">{p.detail}</div>
                </div>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border flex-shrink-0 ${
                    p.winnerId === null
                      ? 'text-gray-400 border-slate-700'
                      : 'text-amber-300 border-amber-500/40 bg-amber-500/10'
                  }`}
                >
                  {p.winnerId === null
                    ? 'empate'
                    : p.winnerId === heroA?.id
                      ? heroA.name
                      : heroB?.name}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
