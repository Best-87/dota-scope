import type { HeroItemPopularity, ItemConstant, MatchPlayer, PurchaseEvent } from '../api/types';
import { formatDuration } from './formatting';

export type MatchTimeStage = 'early' | 'mid' | 'late';

export const STAGE_META: Record<
  MatchTimeStage,
  { label: string; shortLabel: string; rangeLabel: string; minSec: number; maxSec: number }
> = {
  early: {
    label: 'Juego Temprano (Early)',
    shortLabel: 'Early',
    rangeLabel: '0:00 – 15:00',
    minSec: -Infinity,
    maxSec: 900,
  },
  mid: {
    label: 'Juego Medio (Mid)',
    shortLabel: 'Mid',
    rangeLabel: '15:01 – 32:00',
    minSec: 900,
    maxSec: 1920,
  },
  late: {
    label: 'Juego Tardío (Late)',
    shortLabel: 'Late',
    rangeLabel: '32:01+',
    minSec: 1920,
    maxSec: Infinity,
  },
};

export function classifyTimeStage(timeSec: number): MatchTimeStage {
  if (timeSec <= 900) return 'early';
  if (timeSec <= 1920) return 'mid';
  return 'late';
}

export const EXCLUDED_CONSUMABLES = new Set([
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

/**
 * Mapa base de mejoras/consumos frecuentes cuando `items` constants no incluye el vínculo
 * o el objeto se consume sin quedar en los 6 slots finales.
 */
const KNOWN_UPGRADES: Record<string, string[]> = {
  boots: ['power_treads', 'phase_boots', 'arcane_boots', 'tranquil_boots', 'travel_boots', 'travel_boots_2', 'guardian_greaves', 'boots_of_bearing'],
  arcane_boots: ['guardian_greaves'],
  tranquil_boots: ['boots_of_bearing'],
  travel_boots: ['travel_boots_2'],
  magic_stick: ['magic_wand'],
  blink: ['overwhelming_blink', 'swift_blink', 'arcane_blink'],
  force_staff: ['hurricane_pike'],
  dragon_lance: ['hurricane_pike'],
  invis_sword: ['silver_edge'],
  maelstrom: ['mjollnir', 'gungir'],
  rod_of_atos: ['gungir'],
  diffusal_blade: ['disperser'],
  ghost: ['ethereal_blade'],
  aether_lens: ['ethereal_blade'],
  vanguard: ['crimson_guard', 'abyssal_blade'],
  mekansm: ['guardian_greaves'],
  urn_of_shadows: ['spirit_vessel'],
  orchid: ['bloodthorn'],
  basher: ['abyssal_blade'],
  phylactery: ['angels_demise'],
  ultimate_scepter: ['ultimate_scepter_2'],
  kaya: ['kaya_and_sange', 'yasha_and_kaya', 'bloodstone', 'ethereal_blade'],
  yasha: ['manta', 'sange_and_yasha', 'yasha_and_kaya'],
  sange: ['sange_and_yasha', 'kaya_and_sange', 'heaven_halberd'],
  veil_of_discord: ['shivas_guard'],
};

const CONSUMABLE_PERMANENT_ITEMS = new Set(['aghanims_shard', 'ultimate_scepter_2', 'moon_shard']);

export type PopularItemStatus =
  | 'bought_in_stage'
  | 'bought_in_stage_upgraded'
  | 'bought_in_stage_sold'
  | 'bought_other_stage'
  | 'final_inventory_unparsed'
  | 'not_acquired';

export interface AnalyzedPopularItem {
  key: string;
  name: string;
  popularityCount: number;
  status: PopularItemStatus;
  boughtTime: number | null;
  actualStage: MatchTimeStage | null;
  upgradedIntoKey: string | null;
  statusText: string;
}

export interface StagePopularityComparison {
  stage: MatchTimeStage;
  label: string;
  rangeLabel: string;
  items: AnalyzedPopularItem[];
}

export interface TimelinePurchaseItem extends PurchaseEvent {
  stage: MatchTimeStage;
  inFinalInventory: boolean;
  fate: 'final' | 'upgraded' | 'consumed' | 'sold_or_absent' | 'unknown';
}

export interface PlayerItemComparisonResult {
  hasPurchaseLog: boolean;
  matchStageReached: MatchTimeStage;
  timelinePurchases: TimelinePurchaseItem[];
  stages: StagePopularityComparison[];
}

function buildUpgradeLookup(items?: Record<string, ItemConstant>): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  const addLink = (comp: string, target: string) => {
    let set = map.get(comp);
    if (!set) {
      set = new Set<string>();
      map.set(comp, set);
    }
    set.add(target);
  };

  for (const [comp, targets] of Object.entries(KNOWN_UPGRADES)) {
    for (const t of targets) addLink(comp, t);
  }

  if (items) {
    for (const [targetKey, meta] of Object.entries(items)) {
      if (Array.isArray(meta?.components)) {
        for (const comp of meta.components) {
          addLink(comp, targetKey);
        }
      }
    }
  }

  return map;
}

/**
 * Construye mapa id -> key y extrae inventario final del jugador.
 */
export function getFinalInventoryKeys(
  player: MatchPlayer | undefined,
  itemIdToKey: Map<number, string>
): Set<string> {
  const finalSet = new Set<string>();
  if (!player) return finalSet;

  const slotIds = [
    player.item_0,
    player.item_1,
    player.item_2,
    player.item_3,
    player.item_4,
    player.item_5,
    player.backpack_0,
    player.backpack_1,
    player.backpack_2,
    player.item_neutral,
  ];
  for (const id of slotIds) {
    if (typeof id === 'number' && id > 0) {
      const key = itemIdToKey.get(id);
      if (key) finalSet.add(key);
    }
  }
  return finalSet;
}

/**
 * Analiza las compras reales del jugador y las compara temporalmente contra
 * la popularidad de objetos de OpenDota, sin confundir inventario final con etapa temprana.
 */
export function analyzePlayerItems(options: {
  player: MatchPlayer | undefined;
  matchDurationSec: number;
  popularity: HeroItemPopularity | null;
  items?: Record<string, ItemConstant>;
  getItemName?: (key: string) => string;
}): PlayerItemComparisonResult {
  const { player, matchDurationSec, popularity, items, getItemName } = options;
  const resolveName = (key: string) =>
    (getItemName ? getItemName(key) : '') || items?.[key]?.dname || key;

  const itemIdToKey = new Map<number, string>();
  if (items) {
    for (const [key, val] of Object.entries(items)) {
      if (val && typeof val.id === 'number') {
        itemIdToKey.set(val.id, key);
      }
    }
  }

  const purchaseLog = Array.isArray(player?.purchase_log) ? player.purchase_log : [];
  const hasPurchaseLog = purchaseLog.length > 0;
  const finalKeys = getFinalInventoryKeys(player, itemIdToKey);
  const upgradeMap = buildUpgradeLookup(items);
  const matchStageReached = classifyTimeStage(matchDurationSec);

  const earliestByKey = new Map<string, number>();
  for (const p of purchaseLog) {
    const prev = earliestByKey.get(p.key);
    if (prev === undefined || p.time < prev) {
      earliestByKey.set(p.key, p.time);
    }
  }

  const findUpgradeTarget = (baseKey: string): string | null => {
    const candidates = upgradeMap.get(baseKey);
    if (!candidates) return null;
    for (const target of candidates) {
      if (finalKeys.has(target) || earliestByKey.has(target)) {
        return target;
      }
    }
    return null;
  };

  // Enriquecer timeline real de compras (sin consumibles básicos)
  const timelinePurchases: TimelinePurchaseItem[] = purchaseLog
    .filter((p) => !EXCLUDED_CONSUMABLES.has(p.key) && !p.key.startsWith('recipe_'))
    .map((p) => {
      const inFinal = finalKeys.has(p.key);
      let fate: TimelinePurchaseItem['fate'] = 'unknown';
      if (inFinal) {
        fate = 'final';
      } else if (CONSUMABLE_PERMANENT_ITEMS.has(p.key)) {
        fate = 'consumed';
      } else if (findUpgradeTarget(p.key)) {
        fate = 'upgraded';
      } else if (finalKeys.size > 0) {
        fate = 'sold_or_absent';
      }
      return {
        ...p,
        stage: classifyTimeStage(p.time),
        inFinalInventory: inFinal,
        fate,
      };
    });

  if (!popularity) {
    return {
      hasPurchaseLog,
      matchStageReached,
      timelinePurchases,
      stages: [],
    };
  }

  const extractStage = (
    stage: MatchTimeStage,
    bucket: Record<string, number> | undefined,
    minCost: number
  ): StagePopularityComparison | null => {
    if (!bucket) return null;

    const candidates = Object.entries(bucket)
      .map(([idStr, count]) => {
        const id = Number(idStr);
        const key = itemIdToKey.get(id) || '';
        const meta = key ? items?.[key] : undefined;
        const cost = meta?.cost ?? 0;
        return {
          key,
          id,
          name: key ? resolveName(key) : `Item #${id}`,
          cost,
          count,
        };
      })
      .filter(
        (c) =>
          c.key &&
          !EXCLUDED_CONSUMABLES.has(c.key) &&
          !c.key.startsWith('recipe_') &&
          (c.cost === 0 || c.cost >= minCost)
      )
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    if (candidates.length === 0) return null;

    const analyzed: AnalyzedPopularItem[] = candidates.map((c) => {
      const boughtTime = earliestByKey.get(c.key) ?? null;
      const upgradedIntoKey = findUpgradeTarget(c.key);

      if (hasPurchaseLog) {
        if (boughtTime !== null) {
          const actualStage = classifyTimeStage(boughtTime);
          if (actualStage === stage) {
            if (finalKeys.has(c.key) || CONSUMABLE_PERMANENT_ITEMS.has(c.key)) {
              return {
                key: c.key,
                name: c.name,
                popularityCount: c.count,
                status: 'bought_in_stage',
                boughtTime,
                actualStage,
                upgradedIntoKey: null,
                statusText: formatDuration(boughtTime),
              };
            }
            if (upgradedIntoKey) {
              return {
                key: c.key,
                name: c.name,
                popularityCount: c.count,
                status: 'bought_in_stage_upgraded',
                boughtTime,
                actualStage,
                upgradedIntoKey,
                statusText: `${formatDuration(boughtTime)} · mejorado a ${resolveName(upgradedIntoKey)}`,
              };
            }
            return {
              key: c.key,
              name: c.name,
              popularityCount: c.count,
              status: 'bought_in_stage_sold',
              boughtTime,
              actualStage,
              upgradedIntoKey: null,
              statusText: `${formatDuration(boughtTime)} · luego vendido/ausente`,
            };
          }

          // Comprado en OTRA etapa real: NO atribuir a esta etapa
          return {
            key: c.key,
            name: c.name,
            popularityCount: c.count,
            status: 'bought_other_stage',
            boughtTime,
            actualStage,
            upgradedIntoKey,
            statusText: `Comprado en ${STAGE_META[actualStage].shortLabel} (${formatDuration(boughtTime)})`,
          };
        }

        // No comprado directamente: si tampoco fue mejorado o comprado
        return {
          key: c.key,
          name: c.name,
          popularityCount: c.count,
          status: 'not_acquired',
          boughtTime: null,
          actualStage: null,
          upgradedIntoKey: null,
          statusText: 'No comprado',
        };
      }

      // Partida SIN purchase_log (sin parsear): nunca asumir etapa temprana desde inventario final
      if (finalKeys.has(c.key) || (upgradedIntoKey && finalKeys.has(upgradedIntoKey))) {
        return {
          key: c.key,
          name: c.name,
          popularityCount: c.count,
          status: 'final_inventory_unparsed',
          boughtTime: null,
          actualStage: null,
          upgradedIntoKey,
          statusText: 'En inventario final (hora desconocida)',
        };
      }

      return {
        key: c.key,
        name: c.name,
        popularityCount: c.count,
        status: 'not_acquired',
        boughtTime: null,
        actualStage: null,
        upgradedIntoKey: null,
        statusText: 'Ausente en inventario final',
      };
    });

    return {
      stage,
      label: STAGE_META[stage].label,
      rangeLabel: STAGE_META[stage].rangeLabel,
      items: analyzed,
    };
  };

  const stages = [
    extractStage('early', popularity.early_game_items, 400),
    extractStage('mid', popularity.mid_game_items, 1000),
    extractStage('late', popularity.late_game_items, 1500),
  ].filter((s): s is StagePopularityComparison => s !== null);

  return {
    hasPurchaseLog,
    matchStageReached,
    timelinePurchases,
    stages,
  };
}
