import React, { useEffect, useRef, useMemo, useState } from 'react';
import { MapPin, Info } from 'lucide-react';
import type { MatchDetail, MatchPlayer } from '../../api/types';
import { isRadiant } from '../../utils/formatting';
import { useConstants } from '../../hooks/useConstants';
import HeroIcon from '../common/HeroIcon';

interface PositionHeatmapProps {
  match: MatchDetail;
  focusAccountId?: number | null;
  minimapSrc?: string;
}

// ─── Calibración de coordenadas (idéntica a WardMap.tsx) ──────────────────
// OpenDota lane_pos usa formato { [xCoord]: { [yCoord]: count } } en celdas 64..192.
const INSET_LEFT = 0.0907;
const INSET_RIGHT = 0.0852;
const INSET_TOP = 0.0743;
const INSET_BOTTOM = 0.1016;

function cellToFrac(x: number, y: number): { fx: number; fy: number } {
  let cellX = x;
  let cellY = y;

  // Si viniera en unidades del mundo (-8192..8192), convertir a celdas 64..192
  if (Math.abs(x) > 256 || Math.abs(y) > 256) {
    cellX = x / 128 + 128;
    cellY = y / 128 + 128;
  }

  const playW = 1 - INSET_LEFT - INSET_RIGHT;
  const playH = 1 - INSET_TOP - INSET_BOTTOM;

  const normX = (cellX - 64) / 128;
  const normY = (192 - cellY) / 128; // Y invertida: en pantalla arriba es 0

  return {
    fx: Math.max(0.01, Math.min(0.99, INSET_LEFT + normX * playW)),
    fy: Math.max(0.01, Math.min(0.99, INSET_TOP + normY * playH)),
  };
}

// ─── Parseo de lane_pos ────────────────────────────────────────────────────
interface HeatPoint {
  fx: number;
  fy: number;
  count: number;
}

function parseLanePos(lanePos: Record<string, Record<string, number>>): HeatPoint[] {
  const points: HeatPoint[] = [];
  for (const [xStr, yMap] of Object.entries(lanePos)) {
    const cellX = Number(xStr);
    if (!Number.isFinite(cellX) || !yMap || typeof yMap !== 'object') continue;
    for (const [yStr, count] of Object.entries(yMap)) {
      const cellY = Number(yStr);
      if (!Number.isFinite(cellY) || typeof count !== 'number' || count <= 0) continue;
      const { fx, fy } = cellToFrac(cellX, cellY);
      points.push({ fx, fy, count });
    }
  }
  return points;
}

// ─── Dibujado de heatmap en canvas ────────────────────────────────────────
const CANVAS_SIZE = 512;
const BLOB_RADIUS = 20;

function drawHeatmap(canvas: HTMLCanvasElement, points: HeatPoint[], maxCount: number) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);
  if (points.length === 0 || maxCount <= 0) return;

  const sqrtMax = Math.sqrt(maxCount);
  ctx.globalCompositeOperation = 'lighter';

  for (const pt of points) {
    const cx = pt.fx * w;
    const cy = pt.fy * h;
    // Escala raíz cuadrada para que las rutas de movimiento sean visibles junto a zonas estáticas
    const intensity = Math.min(1, Math.sqrt(pt.count) / sqrtMax);

    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, BLOB_RADIUS);
    gradient.addColorStop(0, `rgba(255,255,255,${0.45 * intensity})`);
    gradient.addColorStop(0.5, `rgba(255,255,255,${0.2 * intensity})`);
    gradient.addColorStop(1, 'rgba(255,255,255,0)');

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cx, cy, BLOB_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalCompositeOperation = 'source-over';

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Paleta de calor: azul → cian → verde → amarillo → rojo
  const palette: [number, number, number, number][] = [
    [0, 0, 0, 0],
    [30, 64, 220, 110],
    [0, 200, 255, 165],
    [34, 211, 94, 195],
    [250, 204, 21, 220],
    [239, 68, 68, 240],
  ];

  const colorAt = (t: number): [number, number, number, number] => {
    const clamped = Math.max(0, Math.min(1, t));
    const scaled = clamped * (palette.length - 1);
    const lo = Math.floor(scaled);
    const hi = Math.min(palette.length - 1, lo + 1);
    const frac = scaled - lo;
    const a = palette[lo];
    const b = palette[hi];
    return [
      a[0] + (b[0] - a[0]) * frac,
      a[1] + (b[1] - a[1]) * frac,
      a[2] + (b[2] - a[2]) * frac,
      a[3] + (b[3] - a[3]) * frac,
    ];
  };

  for (let i = 0; i < data.length; i += 4) {
    const val = data[i] / 255;
    if (val < 0.02) {
      data[i + 3] = 0;
      continue;
    }
    const [r, g, b, a] = colorAt(val);
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }

  ctx.putImageData(imgData, 0, 0);
}

// ─── Componente principal ──────────────────────────────────────────────────
export const PositionHeatmap: React.FC<PositionHeatmapProps> = ({
  match,
  focusAccountId,
  minimapSrc = './minimap.png',
}) => {
  const { getHeroName } = useConstants();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const playersWithPos = useMemo(() => {
    return (match.players || []).filter(
      (p) => p.lane_pos && Object.keys(p.lane_pos).length > 0
    );
  }, [match.players]);

  const defaultSlot = useMemo(() => {
    if (focusAccountId) {
      const focused = playersWithPos.find((p) => p.account_id === focusAccountId);
      if (focused) return focused.player_slot;
    }
    return playersWithPos[0]?.player_slot ?? match.players?.[0]?.player_slot ?? 0;
  }, [playersWithPos, focusAccountId, match.players]);

  const [selectedSlot, setSelectedSlot] = useState<number>(defaultSlot);

  // Sincronizar cuando cambie la partida o el jugador focalizado
  useEffect(() => {
    setSelectedSlot(defaultSlot);
  }, [defaultSlot]);

  const selectedPlayer: MatchPlayer | undefined = useMemo(() => {
    return (match.players || []).find((p) => p.player_slot === selectedSlot) ?? playersWithPos[0];
  }, [match.players, selectedSlot, playersWithPos]);

  const { points, maxCount, totalTicks } = useMemo(() => {
    if (!selectedPlayer?.lane_pos || Object.keys(selectedPlayer.lane_pos).length === 0) {
      return { points: [], maxCount: 1, totalTicks: 0 };
    }
    const pts = parseLanePos(selectedPlayer.lane_pos);
    const max = pts.reduce((m, p) => Math.max(m, p.count), 1);
    const total = pts.reduce((s, p) => s + p.count, 0);
    return { points: pts, maxCount: max, totalTicks: total };
  }, [selectedPlayer]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;
    drawHeatmap(canvas, points, maxCount);
  }, [points, maxCount]);

  if (playersWithPos.length === 0) {
    return (
      <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-8 text-center space-y-3">
        <MapPin className="w-10 h-10 mx-auto text-slate-600" />
        <p className="text-sm font-semibold text-slate-400">
          Sin datos de posición disponibles para esta partida
        </p>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          La telemetría de posicionamiento (<span className="font-mono">lane_pos</span>) solo está disponible en partidas completamente parseadas.
        </p>
      </div>
    );
  }

  const radiantPlayers = (match.players || []).filter((p) => isRadiant(p.player_slot));
  const direPlayers = (match.players || []).filter((p) => !isRadiant(p.player_slot));
  const heroName = selectedPlayer ? getHeroName(selectedPlayer.hero_id) : 'Jugador';

  const renderPlayerButton = (p: MatchPlayer) => {
    const hasPos = Boolean(p.lane_pos && Object.keys(p.lane_pos).length > 0);
    const isSelected = selectedPlayer?.player_slot === p.player_slot;
    const isFocus = Boolean(focusAccountId && p.account_id === focusAccountId);
    const rad = isRadiant(p.player_slot);

    return (
      <button
        key={p.player_slot}
        type="button"
        disabled={!hasPos}
        onClick={() => setSelectedSlot(p.player_slot)}
        title={getHeroName(p.hero_id)}
        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition ${
          isSelected
            ? rad
              ? 'bg-emerald-500/20 border-emerald-500/50 text-white font-bold shadow'
              : 'bg-rose-500/20 border-rose-500/50 text-white font-bold shadow'
            : hasPos
              ? 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
              : 'bg-slate-950/30 border-slate-800/40 text-slate-600 opacity-50 cursor-not-allowed'
        }`}
      >
        <HeroIcon heroId={p.hero_id} size="sm" />
        <span className="truncate max-w-[90px]">{getHeroName(p.hero_id)}</span>
        {isFocus && (
          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
            Tú
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-6 shadow-xl space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-sky-400" />
            <h3 className="text-base font-bold text-white tracking-tight">
              Mapa de Posición en Líneas — {heroName}
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Densidad de presencia durante la fase de líneas ·{' '}
            <span className="font-mono text-slate-300">
              {totalTicks.toLocaleString('es-ES')} muestras registradas
            </span>
          </p>
        </div>

        {/* Leyenda de color */}
        <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
          <span>Poco</span>
          <div
            className="w-24 h-2.5 rounded-full border border-white/10"
            style={{
              background:
                'linear-gradient(to right, #1e40dc, #00c8ff, #22d35e, #facc15, #ef4444)',
            }}
          />
          <span>Mucho</span>
        </div>
      </div>

      {/* Selector de jugadores */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-950/50 p-3 rounded-xl border border-slate-800/80">
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
            Radiant
          </div>
          <div className="flex flex-wrap gap-1.5">{radiantPlayers.map(renderPlayerButton)}</div>
        </div>
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
            Dire
          </div>
          <div className="flex flex-wrap gap-1.5">{direPlayers.map(renderPlayerButton)}</div>
        </div>
      </div>

      {/* Mapa y panel lateral */}
      <div className="flex flex-col lg:flex-row items-center justify-center gap-6">
        <div className="relative w-full max-w-[420px] aspect-square flex-shrink-0 rounded-2xl overflow-hidden border-2 border-slate-700 bg-slate-950 shadow-2xl">
          <img
            src={minimapSrc}
            alt="Minimapa de Dota 2"
            className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
            loading="lazy" decoding="async"
          />
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />
        </div>

        {/* Panel de información lateral */}
        <div className="flex-1 space-y-4 max-w-sm w-full">
          <div className="bg-slate-950/60 rounded-xl p-4 border border-slate-800 space-y-3">
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              Interpretación
            </h4>
            <div className="space-y-2.5 text-xs text-slate-400 leading-relaxed">
              <div className="flex items-start gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 flex-shrink-0 mt-1" />
                <span>
                  Zona <strong className="text-slate-200">roja/amarilla</strong>: posición principal donde pasaste más tiempo en fase de líneas.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 flex-shrink-0 mt-1" />
                <span>
                  Zona <strong className="text-slate-200">verde/cian</strong>: rotaciones frecuentes, pulls o disputas de runas.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500 flex-shrink-0 mt-1" />
                <span>
                  Zona <strong className="text-slate-200">azul</strong>: presencia ocasional o desplazamientos puntuales.
                </span>
              </div>
            </div>
          </div>

          <div className="bg-sky-500/5 border border-sky-500/20 rounded-xl p-3.5 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-sky-400 flex-shrink-0 mt-0.5" />
            <p className="text-[11px] text-sky-300/80 leading-relaxed">
              OpenDota registra <span className="font-mono">lane_pos</span> a partir de la repetición parseada durante la etapa temprana (aprox. primeros 10 minutos), útil para detectar rotaciones tardías o posicionamiento pasivo en línea.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PositionHeatmap;
