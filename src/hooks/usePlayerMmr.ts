import { useState, useEffect, useMemo, useCallback } from 'react';
import type { Player, RecentMatch } from '../api/types';
import {
  clearManualMmr,
  getManualMmrRecord,
  MMR_UPDATED_EVENT,
  resolvePlayerMmr,
  saveManualMmr,
  type ManualMmrRecord,
  type MmrResolution,
} from '../utils/mmrEstimator';

export interface UsePlayerMmrResult {
  resolution: MmrResolution;
  saveExactMmr: (mmr: number) => boolean;
  resetExactMmr: () => void;
}

/**
 * Resuelve y sincroniza el estado del MMR entre Header, Dashboard y Perfil
 * cuando el usuario actualiza manualmente su MMR o cambian los datos del jugador.
 */
export function usePlayerMmr(
  accountId: number | null | undefined,
  player: Player | null | undefined,
  matches?: RecentMatch[] | null
): UsePlayerMmrResult {
  const [manualRecord, setManualRecord] = useState<ManualMmrRecord | null>(() =>
    getManualMmrRecord(accountId)
  );

  useEffect(() => {
    setManualRecord(getManualMmrRecord(accountId));
  }, [accountId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ accountId?: number }>;
      if (!custom.detail?.accountId || custom.detail.accountId === accountId) {
        setManualRecord(getManualMmrRecord(accountId));
      }
    };
    window.addEventListener(MMR_UPDATED_EVENT, handler);
    return () => window.removeEventListener(MMR_UPDATED_EVENT, handler);
  }, [accountId]);

  const saveExactMmr = useCallback(
    (mmr: number) => {
      if (!accountId) return false;
      const saved = saveManualMmr(accountId, mmr);
      if (saved) {
        setManualRecord(saved);
        return true;
      }
      return false;
    },
    [accountId]
  );

  const resetExactMmr = useCallback(() => {
    if (!accountId) return;
    clearManualMmr(accountId);
    setManualRecord(null);
  }, [accountId]);

  const resolution = useMemo(
    () =>
      resolvePlayerMmr({
        player,
        matches,
        manualMmrRecord: manualRecord,
      }),
    [player, matches, manualRecord]
  );

  return { resolution, saveExactMmr, resetExactMmr };
}
