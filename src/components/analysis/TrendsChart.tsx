import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  ReferenceLine,
} from 'recharts';
import { TrendingUp, Medal } from 'lucide-react';
import type { RecentMatch } from '../../api/types';
import { didWin, calculateKDA, getRankName } from '../../utils/formatting';
import { useConstants } from '../../hooks/useConstants';

interface TrendsChartProps {
  matches: RecentMatch[];
}

/** Convierte average_rank a número de medalla (1-8) y subnivel (1-5) */
function decodeRank(averageRank: number): { tier: number; stars: number; label: string } {
  const tier = Math.min(8, Math.max(1, Math.floor(averageRank / 10)));
  const stars = Math.min(5, Math.max(1, averageRank % 10));
  const tierNames: Record<number, string> = {
    1: 'Heraldo',
    2: 'Guardián',
    3: 'Cruzado',
    4: 'Arconte',
    5: 'Leyenda',
    6: 'Anciano',
    7: 'Divino',
    8: 'Inmortal',
  };
  return { tier, stars, label: `${tierNames[tier] ?? 'Desconocido'} ${stars === 0 ? '' : stars}`.trim() };
}

/** Color de medalla por tier */
function tierColor(tier: number): string {
  const colors: Record<number, string> = {
    1: '#9ca3af', // Heraldo — gris
    2: '#6b7280', // Guardián — gris oscuro
    3: '#a16207', // Cruzado — marrón
    4: '#6d7cba', // Arconte — índigo
    5: '#3b82f6', // Leyenda — azul
    6: '#8b5cf6', // Anciano — violeta
    7: '#f59e0b', // Divino — ámbar
    8: '#e11d48', // Inmortal — rojo
  };
  return colors[tier] ?? '#94a3b8';
}

export const TrendsChart: React.FC<TrendsChartProps> = ({ matches }) => {
  const { getHeroName } = useConstants();

  // Reverse matches so they read chronologically
  const chronological = useMemo(() => [...matches].reverse(), [matches]);

  // Calculate rolling winrate & cumulative stats
  const chartData = useMemo(() => {
    let cumulativeWins = 0;
    return chronological.map((m, idx) => {
      const won = didWin(m.player_slot, m.radiant_win);
      if (won) cumulativeWins += 1;
      const gameNum = idx + 1;
      const rollingWinrate = Number(((cumulativeWins / gameNum) * 100).toFixed(1));
      const kda = calculateKDA(m.kills, m.deaths, m.assists);
      return {
        game: `#${gameNum}`,
        hero: getHeroName(m.hero_id),
        won,
        kda,
        rollingWinrate,
        kills: m.kills,
        deaths: m.deaths,
        assists: m.assists,
      };
    });
  }, [chronological, getHeroName]);

  // Curva de rango: partidas con average_rank válido
  const rankData = useMemo(() => {
    const withRank = chronological.filter(
      (m) => typeof m.average_rank === 'number' && m.average_rank > 0
    );
    if (withRank.length < 3) return [];
    return withRank.map((m, idx) => {
      const rank = decodeRank(m.average_rank as number);
      const date = new Date(m.start_time * 1000).toLocaleDateString('es-ES', {
        day: '2-digit',
        month: '2-digit',
      });
      return {
        idx: idx + 1,
        date,
        rankValue: (rank.tier - 1) * 5 + rank.stars, // 1–40 escala continua
        tier: rank.tier,
        label: rank.label,
        hero: getHeroName(m.hero_id),
        won: didWin(m.player_slot, m.radiant_win),
      };
    });
  }, [chronological, getHeroName]);

  // Medalla dominante en los datos de rango
  const dominantTier = useMemo(() => {
    if (rankData.length === 0) return null;
    const counts: Record<number, number> = {};
    for (const d of rankData) {
      counts[d.tier] = (counts[d.tier] ?? 0) + 1;
    }
    return Number(Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]);
  }, [rankData]);

  return (
    <div className="space-y-6">
      {/* ── Gráfico 1: Winrate acumulado & KDA ── */}
      <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-6 shadow-xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
              <h3 className="text-base font-bold text-white tracking-tight">
                Tendencia de Winrate y Rendimiento KDA
              </h3>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              Evolución acumulativa a lo largo de las últimas {matches.length} partidas jugadas
            </p>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis dataKey="game" stroke="#64748b" fontSize={12} tickLine={false} />
              <YAxis
                yAxisId="winrate"
                stroke="#22c55e"
                fontSize={12}
                tickLine={false}
                axisLine={false}
                unit="%"
                domain={[0, 100]}
              />
              <YAxis
                yAxisId="kda"
                orientation="right"
                stroke="#a855f7"
                fontSize={12}
                tickLine={false}
                axisLine={false}
                domain={[0, 'auto']}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const data = payload[0].payload;
                    return (
                      <div className="bg-slate-950 border border-slate-700/80 p-3 rounded-xl shadow-xl text-xs font-mono">
                        <div className="font-bold text-white mb-1">
                          Partida {data.game} — {data.hero} ({data.won ? 'Victoria' : 'Derrota'})
                        </div>
                        <div className="text-emerald-400">
                          Winrate Acumulado: {data.rollingWinrate}%
                        </div>
                        <div className="text-purple-400">
                          KDA de la partida: {data.kda} ({data.kills}/{data.deaths}/{data.assists})
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
              <ReferenceLine yAxisId="winrate" y={50} stroke="#475569" strokeDasharray="3 3" />
              <Line
                yAxisId="winrate"
                type="monotone"
                dataKey="rollingWinrate"
                name="Winrate % Acumulado"
                stroke="#22c55e"
                strokeWidth={3}
                dot={{ r: 3, fill: '#22c55e' }}
              />
              <Line
                yAxisId="kda"
                type="monotone"
                dataKey="kda"
                name="Ratio KDA Partida"
                stroke="#a855f7"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={{ r: 2, fill: '#a855f7' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Gráfico 2: Curva de Rango Estimado ── */}
      <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-6 shadow-xl space-y-4">
        <div className="flex items-center gap-2">
          <Medal className="w-5 h-5 text-amber-400" />
          <h3 className="text-base font-bold text-white tracking-tight">
            Curva de Rango Estimado
          </h3>
        </div>

        {rankData.length < 3 ? (
          <div className="text-xs text-slate-500 py-6 text-center">
            Se necesitan al menos 3 partidas con datos de rango disponibles.
            <br />
            <span className="text-slate-600">
              (El campo <span className="font-mono">average_rank</span> sólo aparece en partidas ranqueadas con
              telemetría publicada)
            </span>
          </div>
        ) : (
          <>
            {/* Medalla dominante */}
            {dominantTier !== null && (
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="text-slate-500">Rango predominante:</span>
                <span
                  className="font-bold px-2 py-0.5 rounded-md border"
                  style={{ color: tierColor(dominantTier), borderColor: tierColor(dominantTier) + '55' }}
                >
                  {getRankName(dominantTier * 10)}
                </span>
              </div>
            )}

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={rankData} margin={{ top: 8, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="date"
                    stroke="#64748b"
                    fontSize={11}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    domain={['auto', 'auto']}
                    tickFormatter={(v: number) => {
                      const t = Math.ceil(v / 5);
                      const tiers: Record<number, string> = {
                        1: 'Her', 2: 'Grd', 3: 'Crd', 4: 'Arc',
                        5: 'Ley', 6: 'Anc', 7: 'Div', 8: 'Inm',
                      };
                      return tiers[t] ?? '';
                    }}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const d = payload[0].payload;
                        return (
                          <div className="bg-slate-950 border border-slate-700/80 p-3 rounded-xl shadow-xl text-xs font-mono">
                            <div className="font-bold text-white mb-1">{d.date} — {d.hero}</div>
                            <div style={{ color: tierColor(d.tier) }}>
                              Rango promedio lobby: {d.label}
                            </div>
                            <div className={d.won ? 'text-emerald-400' : 'text-rose-400'}>
                              {d.won ? 'Victoria' : 'Derrota'}
                            </div>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="rankValue"
                    name="Rango de lobby"
                    stroke={dominantTier !== null ? tierColor(dominantTier) : '#f59e0b'}
                    strokeWidth={2.5}
                    dot={(props: { cx: number; cy: number; payload: { won: boolean } }) => (
                      <circle
                        key={`dot-${props.cx}-${props.cy}`}
                        cx={props.cx}
                        cy={props.cy}
                        r={3}
                        fill={props.payload.won ? '#22c55e' : '#f43f5e'}
                        stroke="none"
                      />
                    )}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Leyenda */}
            <div className="flex items-center gap-4 text-[11px] font-mono text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                Victoria
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                Derrota
              </span>
              <span className="ml-auto text-slate-600">
                Puntos = rango promedio del lobby (OpenDota)
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default TrendsChart;
