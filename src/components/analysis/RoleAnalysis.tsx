import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { Shield, Target, Award, Compass, Star, Info } from 'lucide-react';
import type { RecentMatch } from '../../api/types';
import { didWin, calculateKDA } from '../../utils/formatting';
import { detectSoloMatchPosition, type DotaPosition } from '../../utils/positionDetector';
import { useStratzMatches } from '../../hooks/useStratzMatches';
import { stratzByMatchId } from '../../utils/stratzSnapshot';

interface RoleAnalysisProps {
  matches: RecentMatch[];
  accountId?: number | null;
}

type PositionKey = DotaPosition;

interface PositionData {
  name: string;
  shortName: string;
  color: string;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  gpm: number;
  gpmGames: number;
  xpm: number;
  xpmGames: number;
  lh: number;
  lhGames: number;
  estimatedGames: number;
}

const POSITION_META: Record<PositionKey, { name: string; shortName: string; color: string }> = {
  1: { name: 'Carry (Pos 1)', shortName: 'Carry', color: '#f59e0b' },
  2: { name: 'Mid (Pos 2)', shortName: 'Mid', color: '#3b82f6' },
  3: { name: 'Offlaner (Pos 3)', shortName: 'Offlane', color: '#ef4444' },
  4: { name: 'Ap. Fuerte (Pos 4)', shortName: 'Pos 4', color: '#8b5cf6' },
  5: { name: 'Apoyo (Pos 5)', shortName: 'Pos 5', color: '#22c55e' },
};

export const RoleAnalysis: React.FC<RoleAnalysisProps> = ({ matches, accountId }) => {
  const stratz = useStratzMatches(accountId ?? null);
  const stratzMap = React.useMemo(() => stratzByMatchId(stratz.matches), [stratz.matches]);
  // ── Use single source of truth for match position inference ─────────────────
  const { roleStats, unknownCount, estimatedCount, stratzCovered } = React.useMemo(() => {
    const roles: Record<PositionKey, PositionData> = {
      1: { ...POSITION_META[1], games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, gpm: 0, gpmGames: 0, xpm: 0, xpmGames: 0, lh: 0, lhGames: 0, estimatedGames: 0 },
      2: { ...POSITION_META[2], games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, gpm: 0, gpmGames: 0, xpm: 0, xpmGames: 0, lh: 0, lhGames: 0, estimatedGames: 0 },
      3: { ...POSITION_META[3], games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, gpm: 0, gpmGames: 0, xpm: 0, xpmGames: 0, lh: 0, lhGames: 0, estimatedGames: 0 },
      4: { ...POSITION_META[4], games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, gpm: 0, gpmGames: 0, xpm: 0, xpmGames: 0, lh: 0, lhGames: 0, estimatedGames: 0 },
      5: { ...POSITION_META[5], games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, gpm: 0, gpmGames: 0, xpm: 0, xpmGames: 0, lh: 0, lhGames: 0, estimatedGames: 0 },
    };

    let unknown = 0;
    let estimated = 0;

    let stratzCovered = 0;
    for (const m of matches) {
      const real = stratzMap.get(m.match_id);
      const detected = real?.position
        ? { position: real.position as DotaPosition, isEstimated: false, confidence: 'high' as const }
        : detectSoloMatchPosition(m);
      if (real?.position) stratzCovered += 1;
      if (detected.position === null) {
        unknown += 1;
        continue;
      }
      if (detected.isEstimated || detected.confidence === 'low') {
        estimated += 1;
      }

      const target = roles[detected.position];
      target.games += 1;
      if (detected.isEstimated || detected.confidence === 'low') {
        target.estimatedGames += 1;
      }
      if (didWin(m.player_slot, m.radiant_win)) {
        target.wins += 1;
      }
      target.kills += m.kills || 0;
      target.deaths += m.deaths || 0;
      target.assists += m.assists || 0;
      if (typeof m.gold_per_min === 'number' && m.gold_per_min > 0) {
        target.gpm += m.gold_per_min;
        target.gpmGames += 1;
      }
      if (typeof m.xp_per_min === 'number' && m.xp_per_min > 0) {
        target.xpm += m.xp_per_min;
        target.xpmGames += 1;
      }
      if (typeof m.last_hits === 'number') {
        target.lh += m.last_hits;
        target.lhGames += 1;
      }
    }

    const stats = (Object.keys(roles) as unknown as PositionKey[]).map((id) => {
      const data = roles[id as PositionKey];
      const winrate = data.games > 0 ? Number(((data.wins / data.games) * 100).toFixed(1)) : 0;
      const kda = calculateKDA(data.kills, data.deaths, data.assists);
      const avgGpm = data.gpmGames > 0 ? Math.round(data.gpm / data.gpmGames) : 0;
      const avgXpm = data.xpmGames > 0 ? Math.round(data.xpm / data.xpmGames) : 0;
      const avgLh = data.lhGames > 0 ? Math.round(data.lh / data.lhGames) : 0;
      return {
        id: Number(id) as PositionKey,
        name: data.name,
        shortName: data.shortName,
        color: data.color,
        games: data.games,
        wins: data.wins,
        winrate,
        kda,
        avgGpm,
        avgXpm,
        avgLh,
        estimatedGames: data.estimatedGames,
      };
    });

    return { roleStats: stats, unknownCount: unknown, estimatedCount: estimated, stratzCovered };
  }, [matches, stratzMap]);

  // Only show positions with at least 1 game (filter empty ones in chart)
  const activeRoles = roleStats.filter((r) => r.games > 0);
  const chartData = activeRoles.map((r) => ({
    name: r.shortName,
    winrate: r.winrate,
    games: r.games,
    kda: r.kda,
    color: r.color,
  }));

  // Most played position
  const mainRole = activeRoles.length > 0
    ? activeRoles.reduce((a, b) => (b.games > a.games ? b : a))
    : null;

  return (
    <div className="space-y-6">
      {stratzCovered > 0 && (
        <p className="text-[11px] text-[#A6A09A]">Posición real STRATZ {stratz.live ? 'en vivo' : '(snapshot fechado)'} en {stratzCovered} de {matches.length} partidas; el resto, inferencia OpenDota declarada.</p>
      )}
      {(unknownCount > 0 || estimatedCount > 0) && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-slate-900/80 border border-slate-700/80 text-xs text-gray-300">
          <Info className="w-4 h-4 text-sky-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {unknownCount > 0 && (
              <p>
                <strong className="text-white">{unknownCount}</strong> partida{unknownCount > 1 ? 's' : ''} marcada{unknownCount > 1 ? 's' : ''} como{' '}
                <strong className="text-sky-300">posición indeterminada</strong> por falta de telemetría de línea/farm en el historial (no se asignan arbitrariamente).
              </p>
            )}
            {estimatedCount > 0 && (
              <p className="text-gray-400">
                {estimatedCount} partida{estimatedCount > 1 ? 's' : ''} clasificada{estimatedCount > 1 ? 's' : ''} de forma estimada (baja certeza o sin carril explícito).
              </p>
            )}
          </div>
        </div>
      )}

      {/* Main role badge */}
      {mainRole && mainRole.games > 0 && (
        <div
          className="flex items-center gap-3 p-4 rounded-2xl border"
          style={{
            background: `${mainRole.color}12`,
            borderColor: `${mainRole.color}30`,
          }}
        >
          <Star className="w-5 h-5" style={{ color: mainRole.color }} />
          <div>
            <div className="text-xs text-gray-400 uppercase tracking-wider font-semibold">
              Rol Principal
            </div>
            <div className="font-bold text-white">
              {mainRole.name}{' '}
              <span className="text-sm font-normal text-gray-400">
                — {mainRole.games} partidas · {mainRole.winrate}% WR
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Cards per position */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {roleStats.map((r) => {
          const isHigh = r.winrate >= 50;
          const isEmpty = r.games === 0;

          return (
            <div
              key={r.id}
              className={`bg-slate-900/80 border rounded-2xl p-4 shadow-xl relative overflow-hidden transition ${
                isEmpty ? 'opacity-40' : ''
              }`}
              style={{ borderColor: isEmpty ? '#1e293b' : `${r.color}30` }}
            >
              {/* Position number badge */}
              <div
                className="absolute top-3 right-3 w-6 h-6 rounded-full flex items-center justify-center text-xs font-black"
                style={{
                  background: `${r.color}20`,
                  color: r.color,
                  border: `1px solid ${r.color}50`,
                }}
              >
                {r.id}
              </div>

              <div className="mb-2 pr-8">
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block leading-tight">
                  {r.shortName}
                </span>
                <span className="text-[10px] text-gray-600 font-mono">{r.games} partidas</span>
              </div>

              <div className="flex items-baseline gap-1.5 mb-2">
                <span
                  className={`text-2xl font-black font-mono ${
                    isEmpty ? 'text-gray-600' : isHigh ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {isEmpty ? '—' : `${r.winrate}%`}
                </span>
                {!isEmpty && <span className="text-[10px] text-gray-500">WR</span>}
              </div>

              {/* Progress bar */}
              {!isEmpty && (
                <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden mb-3">
                  <div
                    className={`h-full rounded-full ${isHigh ? 'bg-emerald-500' : 'bg-rose-500'}`}
                    style={{ width: `${r.winrate}%` }}
                  />
                </div>
              )}

              {!isEmpty && (
                <div className="grid grid-cols-2 gap-1.5 text-xs font-mono pt-2 border-t border-slate-800">
                  <div>
                    <span className="text-gray-500 block text-[10px]">KDA</span>
                    <span className="text-gray-200 font-semibold">{r.kda}</span>
                  </div>
                  <div>
                    <span className="text-gray-500 block text-[10px]">GPM</span>
                    <span className="font-semibold" style={{ color: r.color }}>{r.avgGpm}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bar chart comparison */}
      {chartData.length > 0 && (
        <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-6 shadow-xl">
          <h3 className="text-base font-bold text-white tracking-tight mb-6">
            Comparativa de Victorias % por Posición
          </h3>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" stroke="#64748b" fontSize={12} tickLine={false} />
                <YAxis
                  stroke="#64748b"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  unit="%"
                  domain={[0, 100]}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="bg-slate-950 border border-slate-700/80 p-3 rounded-xl shadow-xl text-xs font-mono">
                          <div className="font-bold text-white mb-1">{data.name}</div>
                          <div className="text-emerald-400">Victorias: {data.winrate}%</div>
                          <div className="text-gray-400">Partidas: {data.games}</div>
                          <div className="text-sky-400">KDA: {data.kda}</div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="winrate" radius={[6, 6, 0, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={entry.winrate >= 50 ? '#22c55e' : '#ef4444'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Per-position detail table */}
      {activeRoles.length > 0 && (
        <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-4 shadow-xl">
          <h3 className="text-sm font-bold text-gray-300 uppercase tracking-wider mb-4">
            Estadísticas Detalladas por Posición
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-mono">
              <thead>
                <tr className="text-gray-500 text-[10px] uppercase tracking-wider">
                  <th className="text-left pb-2 pr-3">Posición</th>
                  <th className="text-right pb-2 px-2">Partidas</th>
                  <th className="text-right pb-2 px-2">WR %</th>
                  <th className="text-right pb-2 px-2">KDA</th>
                  <th className="text-right pb-2 px-2">GPM</th>
                  <th className="text-right pb-2 px-2">XPM</th>
                  <th className="text-right pb-2 pl-2">LH Prom</th>
                </tr>
              </thead>
              <tbody>
                {activeRoles
                  .sort((a, b) => b.games - a.games)
                  .map((r) => (
                    <tr key={r.id} className="border-t border-slate-800/60">
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-black flex-shrink-0"
                            style={{
                              background: `${r.color}20`,
                              color: r.color,
                              border: `1px solid ${r.color}50`,
                            }}
                          >
                            {r.id}
                          </span>
                          <span className="text-gray-300 font-semibold">{r.shortName}</span>
                        </div>
                      </td>
                      <td className="text-right px-2 text-gray-400">{r.games}</td>
                      <td className={`text-right px-2 font-bold ${r.winrate >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {r.winrate}%
                      </td>
                      <td className="text-right px-2 text-sky-400">{r.kda}</td>
                      <td className="text-right px-2 text-amber-400">{r.avgGpm}</td>
                      <td className="text-right px-2 text-violet-400">{r.avgXpm}</td>
                      <td className="text-right pl-2 text-gray-400">{r.avgLh}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoleAnalysis;
