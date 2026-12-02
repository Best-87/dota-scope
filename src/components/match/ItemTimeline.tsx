import React, { useState, useEffect, useMemo } from 'react';
import { ShoppingBag, Clock, Layers, CheckCircle2, Loader2 } from 'lucide-react';
import type { MatchDetail, HeroItemPopularity } from '../../api/types';
import { getHeroItemPopularity } from '../../api/opendota';
import ItemIcon from '../common/ItemIcon';
import HeroIcon from '../common/HeroIcon';
import { formatDuration, isRadiant } from '../../utils/formatting';
import { useConstants } from '../../hooks/useConstants';

interface ItemTimelineProps {
  match: MatchDetail;
  focusAccountId?: number | null;
}

const EXCLUDED_CONSUMABLES = new Set([
  'tango',
  'clarity',
  'flask',
  'faerie_fire',
  'enchanted_mango',
  'branches',
  'tpscroll',
  'smoke_of_deceit',
  'dust',
  'ward_observer',
  'ward_sentry',
  'ward_dispenser',
  'blood_grenade',
  'famango',
  'recipe',
]);

interface PopularStageItem {
  key: string;
  name: string;
  count: number;
  boughtTime: number | null;
  inFinalInventory: boolean;
}

export const ItemTimeline: React.FC<ItemTimelineProps> = ({ match, focusAccountId }) => {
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
  const purchaseLog = useMemo(() => selectedPlayer?.purchase_log || [], [selectedPlayer]);

  // Filter out minor consumables to highlight impactful items
  const filteredPurchases = useMemo(() => {
    return purchaseLog.filter((item) => !EXCLUDED_CONSUMABLES.has(item.key));
  }, [purchaseLog]);

  // Lookup map: item.id -> item key string (e.g., 1 -> 'blink')
  const itemIdToKey = useMemo(() => {
    const map = new Map<number, string>();
    if (!items) return map;
    for (const [key, val] of Object.entries(items)) {
      if (val && typeof val.id === 'number') {
        map.set(val.id, key);
      }
    }
    return map;
  }, [items]);

  // Fetch popular items from OpenDota for selected player's hero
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

  // Map player's bought item keys -> earliest purchase time & final inventory set
  const { earliestPurchaseByKey, finalInventoryKeys } = useMemo(() => {
    const timeMap = new Map<string, number>();
    for (const p of purchaseLog) {
      const prev = timeMap.get(p.key);
      if (prev === undefined || p.time < prev) {
        timeMap.set(p.key, p.time);
      }
    }

    const finalSet = new Set<string>();
    if (selectedPlayer) {
      const slotIds = [
        selectedPlayer.item_0,
        selectedPlayer.item_1,
        selectedPlayer.item_2,
        selectedPlayer.item_3,
        selectedPlayer.item_4,
        selectedPlayer.item_5,
        selectedPlayer.backpack_0,
        selectedPlayer.backpack_1,
        selectedPlayer.backpack_2,
        selectedPlayer.item_neutral,
      ];
      for (const id of slotIds) {
        if (typeof id === 'number' && id > 0) {
          const key = itemIdToKey.get(id);
          if (key) finalSet.add(key);
        }
      }
    }

    return { earliestPurchaseByKey: timeMap, finalInventoryKeys: finalSet };
  }, [purchaseLog, selectedPlayer, itemIdToKey]);

  // Build comparison stages (Early, Mid, Late)
  const popularityStages = useMemo(() => {
    if (!popularity) return [];

    const extractTop = (bucket?: Record<string, number>, minCost = 400): PopularStageItem[] => {
      if (!bucket) return [];
      return Object.entries(bucket)
        .map(([idStr, count]) => {
          const id = Number(idStr);
          const key = itemIdToKey.get(id) || '';
          const itemMeta = key ? items?.[key] : undefined;
          const cost = itemMeta?.cost ?? 0;
          return {
            key,
            name: (key ? getItemName(key) : '') || itemMeta?.dname || `Item #${id}`,
            cost,
            count,
            boughtTime: key ? (earliestPurchaseByKey.get(key) ?? null) : null,
            inFinalInventory: key ? finalInventoryKeys.has(key) : false,
          };
        })
        .filter(
          (entry) =>
            entry.key &&
            !EXCLUDED_CONSUMABLES.has(entry.key) &&
            !entry.key.startsWith('recipe_') &&
            (entry.cost === 0 || entry.cost >= minCost)
        )
        .sort((a, b) => b.count - a.count)
        .slice(0, 6);
    };

    return [
      { id: 'early', label: 'Juego Temprano (Early)', items: extractTop(popularity.early_game_items, 400) },
      { id: 'mid', label: 'Juego Medio (Mid)', items: extractTop(popularity.mid_game_items, 1000) },
      { id: 'late', label: 'Juego Tardío (Late)', items: extractTop(popularity.late_game_items, 1500) },
    ].filter((s) => s.items.length > 0);
  }, [popularity, itemIdToKey, items, getItemName, earliestPurchaseByKey, finalInventoryKeys]);

  return (
    <div className="space-y-6">
      {/* ── Línea de tiempo de compras ── */}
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
              Selecciona un jugador para ver cuándo completó cada objeto importante y compararlo con builds populares
            </p>
          </div>
        </div>

        {/* Player picker tabs */}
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
        {filteredPurchases.length === 0 ? (
          <div className="text-center py-10 text-gray-500 text-sm">
            No hay registros de compras detalladas para este jugador en la repetición.
          </div>
        ) : (
          <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-800">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {filteredPurchases.map((purchase, idx) => {
                const name = getItemName(purchase.key);

                return (
                  <div
                    key={`${purchase.key}-${purchase.time}-${idx}`}
                    className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3 flex items-center gap-3 hover:border-slate-700 transition"
                  >
                    <ItemIcon itemKey={purchase.key} size="md" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-gray-200 truncate" title={name}>
                        {name || purchase.key}
                      </div>
                      <div className="text-[11px] font-mono text-amber-400 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3 text-gray-500" />
                        {formatDuration(purchase.time)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── Comparativa vs Builds Populares (OpenDota) ── */}
      {selectedPlayer && (
        <div className="bg-slate-900/80 border border-slate-800/90 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-sky-400" />
                <h3 className="text-base font-bold text-white tracking-tight">
                  Comparativa vs. Ítems Populares — {getHeroName(selectedPlayer.hero_id)}
                </h3>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                Los objetos más elegidos por jugadores de este héroe en OpenDota por etapa vs. tu compra en la partida
              </p>
            </div>
          </div>

          {popLoading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-xs text-gray-400">
              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              <span>Consultando builds populares en OpenDota...</span>
            </div>
          ) : popError || popularityStages.length === 0 ? (
            <div className="text-xs text-gray-500 text-center py-6">
              No se pudieron cargar las referencias de ítems populares para este héroe en este momento.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {popularityStages.map((stage) => (
                <div
                  key={stage.id}
                  className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-4 space-y-3"
                >
                  <h4 className="text-xs font-bold uppercase tracking-wider text-sky-300 border-b border-slate-800 pb-2">
                    {stage.label}
                  </h4>
                  <div className="space-y-2">
                    {stage.items.map((item) => {
                      const acquired = item.boughtTime !== null || item.inFinalInventory;
                      return (
                        <div
                          key={item.key}
                          className={`flex items-center justify-between gap-2 p-2 rounded-lg border ${
                            acquired
                              ? 'bg-emerald-950/20 border-emerald-500/30'
                              : 'bg-slate-900/50 border-slate-800/60 opacity-75'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ItemIcon itemKey={item.key} size="sm" />
                            <span className="text-xs font-medium text-gray-200 truncate" title={item.name}>
                              {item.name}
                            </span>
                          </div>
                          <div className="flex-shrink-0 text-right">
                            {item.boughtTime !== null ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-400">
                                <CheckCircle2 className="w-3 h-3" />
                                {formatDuration(item.boughtTime)}
                              </span>
                            ) : item.inFinalInventory ? (
                              <span className="text-[10px] font-mono font-semibold text-emerald-400">
                                En inventario
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono text-gray-500">
                                No comprado
                              </span>
                            )}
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
