import React, { useState, useEffect, useMemo } from 'react';
import {
  ShoppingBag,
  Clock,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Info,
  Loader2,
} from 'lucide-react';
import type { MatchDetail, HeroItemPopularity } from '../../api/types';
import { getHeroItemPopularity } from '../../api/opendota';
import ItemIcon from '../common/ItemIcon';
import HeroIcon from '../common/HeroIcon';
import { formatDuration, isRadiant } from '../../utils/formatting';
import { useConstants } from '../../hooks/useConstants';
import { analyzePlayerItems, STAGE_META, type PopularItemStatus } from '../../utils/itemComparison';
import {
  detectTeamPositions,
  POSITION_LABELS,
  type TeamRoleOverrides,
} from '../../utils/positionDetector';

interface ItemTimelineProps {
  match: MatchDetail;
  focusAccountId?: number | null;
  roleOverrides?: TeamRoleOverrides;
  stratzRoleOverrides?: TeamRoleOverrides;
  stratzSourceLabel?: string;
}

const FATE_BADGE: Record<string, { text: string; className: string } | null> = {
  upgraded: { text: 'Mejorado', className: 'text-sky-300 bg-sky-500/15' },
  consumed: { text: 'Consumido', className: 'text-purple-300 bg-purple-500/15' },
  sold_or_absent: { text: 'Vendido', className: 'text-slate-400 bg-slate-800' },
  final: null,
  unknown: null,
};

function getPopularStatusBadge(status: PopularItemStatus) {
  switch (status) {
    case 'bought_in_stage':
    case 'bought_in_stage_upgraded':
      return {
        container: 'bg-emerald-950/20 border-emerald-500/30',
        textClass: 'text-emerald-400',
        showCheck: true,
      };
    case 'bought_in_stage_sold':
      return {
        container: 'bg-amber-950/20 border-amber-500/30',
        textClass: 'text-amber-300',
        showCheck: true,
      };
    case 'bought_other_stage':
      return {
        container: 'bg-sky-950/20 border-sky-500/30',
        textClass: 'text-sky-300',
        showCheck: false,
      };
    case 'final_inventory_unparsed':
      return {
        container: 'bg-amber-950/15 border-amber-500/25',
        textClass: 'text-amber-300',
        showCheck: false,
      };
    default:
      return {
        container: 'bg-slate-900/50 border-slate-800/60 opacity-75',
        textClass: 'text-gray-500',
        showCheck: false,
      };
  }
}

export const ItemTimeline: React.FC<ItemTimelineProps> = ({
  match,
  focusAccountId,
  roleOverrides,
  stratzRoleOverrides,
  stratzSourceLabel = 'STRATZ',
}) => {
  const { getHeroName, getItemName, items } = useConstants();

  const defaultSlot = useMemo(() => {
    if (focusAccountId && match.players) {
      const found = match.players.find((p) => p.account_id === focusAccountId);
      if (found) return found.player_slot;
    }
    return match.players && match.players.length > 0 ? match.players[0].player_slot : 0;
  }, [match.players, focusAccountId]);

  const [selectedSlot, setSelectedSlot] = useState<number>(defaultSlot);

  useEffect(() => {
    setSelectedSlot(defaultSlot);
  }, [defaultSlot]);

  const selectedPlayer = match.players?.find((p) => p.player_slot === selectedSlot);

  // Posición detectada con la fuente única de verdad para contextualizar la comparativa
  const selectedPositionInfo = useMemo(() => {
    if (!selectedPlayer || !match.players) return null;
    const isRad = isRadiant(selectedPlayer.player_slot);
    const team = match.players.filter((p) => isRadiant(p.player_slot) === isRad);
    const teamOverrides = isRad ? roleOverrides?.radiant : roleOverrides?.dire;
    const detected = detectTeamPositions(team, teamOverrides, { overrides: isRad ? stratzRoleOverrides?.radiant : stratzRoleOverrides?.dire, sourceLabel: stratzSourceLabel });
    for (const [pos, info] of detected.entries()) {
      if (info.player.player_slot === selectedPlayer.player_slot) {
        return { pos, info };
      }
    }
    return null;
  }, [selectedPlayer, match.players, roleOverrides, stratzRoleOverrides, stratzSourceLabel]);

  const [popularity, setPopularity] = useState<HeroItemPopularity | null>(null);
  const [popLoading, setPopLoading] = useState(false);
  const [popError, setPopError] = useState(false);

  const selectedHeroId = selectedPlayer?.hero_id;

  useEffect(() => {
    if (!selectedHeroId) {
      setPopularity(null);
      return;
    }
    let cancelled = false;
    setPopLoading(true);
    setPopError(false);

    getHeroItemPopularity(selectedHeroId)
      .then((data) => {
        if (!cancelled) setPopularity(data);
      })
      .catch(() => {
        if (!cancelled) {
          setPopularity(null);
          setPopError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setPopLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedHeroId]);

  const comparison = useMemo(() => {
    return analyzePlayerItems({
      player: selectedPlayer,
      matchDurationSec: match.duration,
      popularity,
      items,
      getItemName,
    });
  }, [selectedPlayer, match.duration, popularity, items, getItemName]);

  return (
    <div className="space-y-6">
      {/* ── Línea de tiempo real de compras ── */}
      <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-bold text-white tracking-tight">
                Línea de Tiempo de Ítems
              </h3>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              Secuencia real de compras registradas en la repetición y estado respecto al inventario final
            </p>
          </div>
        </div>

        {/* Selector de jugador */}
        <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-6 scrollbar-thin">
          {match.players?.map((p) => {
            const isRad = isRadiant(p.player_slot);
            const isSelected = p.player_slot === selectedSlot;
            const isFocus = Boolean(focusAccountId && p.account_id === focusAccountId);

            return (
              <button
                key={p.player_slot}
                onClick={() => setSelectedSlot(p.player_slot)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition flex-shrink-0 ${
                  isSelected
                    ? isRad
                      ? 'bg-emerald-500/20 border-emerald-500 text-white shadow'
                      : 'bg-rose-500/20 border-rose-500 text-white shadow'
                    : 'bg-slate-950/60 border-slate-800 text-gray-400 hover:text-gray-200'
                }`}
              >
                <HeroIcon heroId={p.hero_id} size="sm" />
                <span>{getHeroName(p.hero_id)}</span>
                {isFocus && (
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Tú
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Purchases timeline */}
        {comparison.timelinePurchases.length === 0 ? (
          <div className="text-center py-10 text-gray-500 text-sm">
            No hay registros temporales de compras (<span className="font-mono">purchase_log</span>) para este jugador porque la partida no ha sido parseada.
          </div>
        ) : (
          <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-800">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {comparison.timelinePurchases.map((purchase, idx) => {
                const name = getItemName(purchase.key);
                const fateBadge = FATE_BADGE[purchase.fate];

                return (
                  <div
                    key={`${purchase.key}-${purchase.time}-${idx}`}
                    className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3 flex items-center gap-3 hover:border-slate-700 transition"
                  >
                    <ItemIcon itemKey={purchase.key} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-gray-200 truncate" title={name}>
                        {name || purchase.key}
                      </div>
                      <div className="text-[11px] font-mono text-amber-400 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3 text-gray-500" />
                        {formatDuration(purchase.time)}
                        <span className="text-[9px] text-gray-500 ml-1">
                          · {STAGE_META[purchase.stage].shortLabel}
                        </span>
                      </div>
                      {fateBadge && (
                        <span className={`inline-block mt-1 text-[9px] font-mono font-semibold px-1.5 py-0.2 rounded ${fateBadge.className}`}>
                          {fateBadge.text}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── Comparativa temporal vs. Popularidad agregada de OpenDota ── */}
      {selectedPlayer && (
        <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <Layers className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-bold text-white tracking-tight">
                  Popularidad de Ítems por Etapa — {getHeroName(selectedPlayer.hero_id)}
                </h3>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                Compara tus compras reales en cada ventana temporal contra los ítems más frecuentes en OpenDota (popularidad agregada, no indica efectividad garantizada).
              </p>
            </div>

            {/* Metadatos de contexto real de la partida */}
            <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
              {selectedPositionInfo && (
                <span className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-amber-300">
                  {selectedPositionInfo.info.isEstimated ? '~' : ''}
                  {POSITION_LABELS[selectedPositionInfo.pos].name}
                </span>
              )}
              <span className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-gray-300">
                Duración: {formatDuration(match.duration)}
              </span>
              {typeof match.patch === 'number' && (
                <span className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-gray-400">
                  Parche ID #{match.patch}
                </span>
              )}
            </div>
          </div>

          {/* Aviso si la partida NO tiene purchase_log */}
          {!comparison.hasPurchaseLog && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30 text-xs text-amber-300">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-400" />
              <div>
                <p className="font-bold">Comparación temporal incompleta (partida sin parsear)</p>
                <p className="text-amber-400/80 mt-0.5">
                  Sin <span className="font-mono">purchase_log</span> no es posible saber en qué minuto se compró cada objeto. Solo se indica si aparece en tu inventario final de cierre de partida.
                </p>
              </div>
            </div>
          )}

          {/* Limitación explícita del endpoint /itemPopularity */}
          <div className="flex items-start gap-2 p-3 rounded-xl bg-sky-500/5 border border-sky-500/20 text-[11px] text-sky-300/80">
            <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-sky-400" />
            <span>
              <strong>Limitación de OpenDota:</strong> el endpoint público <span className="font-mono">/itemPopularity</span> agrega frecuencias globales del héroe sin separar por posición exacta (core vs soporte), parche ni número de partidas de muestra. Úsalo como referencia orientativa de popularidad, no como build obligatoria.
            </span>
          </div>

          {popLoading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-xs text-gray-400">
              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              <span>Consultando popularidad de ítems en OpenDota...</span>
            </div>
          ) : popError || comparison.stages.length === 0 ? (
            <div className="text-xs text-gray-500 text-center py-6">
              No se pudieron cargar las referencias de popularidad de ítems para este héroe en este momento.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {comparison.stages.map((stage) => (
                <div
                  key={stage.stage}
                  className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-sky-300">
                      {stage.label}
                    </h4>
                    <span className="text-[10px] font-mono text-gray-500">{stage.rangeLabel}</span>
                  </div>
                  <div className="space-y-2">
                    {stage.items.map((item) => {
                      const style = getPopularStatusBadge(item.status);
                      return (
                        <div
                          key={item.key}
                          className={`flex items-center justify-between gap-2 p-2 rounded-lg border ${style.container}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ItemIcon itemKey={item.key} size="sm" />
                            <div className="min-w-0">
                              <span className="text-xs font-medium text-gray-200 truncate block" title={item.name}>
                                {item.name}
                              </span>
                              <span className="text-[9px] font-mono text-gray-500">
                                {item.popularityCount.toLocaleString('es-ES')} registros
                              </span>
                            </div>
                          </div>
                          <div className="flex-shrink-0 text-right max-w-[130px]">
                            <span className={`inline-flex items-center gap-1 text-[10px] font-mono font-semibold ${style.textClass}`}>
                              {style.showCheck && <CheckCircle2 className="w-3 h-3 flex-shrink-0" />}
                              <span className="truncate" title={item.statusText}>{item.statusText}</span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ItemTimeline;
