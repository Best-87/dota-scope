import { useState, useEffect, useCallback } from 'react';
import { getWinLoss, getHeroes, getTotals, getRankings, getCounts } from '../api/opendota';
import type { WinLoss, HeroStats, PlayerTotal, HeroRanking, PlayerCount } from '../api/types';

export interface UsePlayerResult {
  winLoss: WinLoss | null;
  heroes: HeroStats[];
  totals: PlayerTotal[];
  rankings: HeroRanking[];
  counts: PlayerCount | null;
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

export type PlayerField = 'winLoss' | 'heroes' | 'totals' | 'rankings' | 'counts';
const ALL_FIELDS: PlayerField[] = ['winLoss', 'heroes', 'totals', 'rankings', 'counts'];

export const usePlayer = (accountId: number | null | undefined, fields: PlayerField[] = ALL_FIELDS): UsePlayerResult => {
  const fieldsKey = fields.join(',');
  const [winLoss, setWinLoss] = useState<WinLoss | null>(null);
  const [heroes, setHeroes] = useState<HeroStats[]>([]);
  const [totals, setTotals] = useState<PlayerTotal[]>([]);
  const [rankings, setRankings] = useState<HeroRanking[]>([]);
  const [counts, setCounts] = useState<PlayerCount | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<Error | null>(null);

  const fetchPlayerData = useCallback(async (id: number, isCancelled?: () => boolean) => {
    setLoading(true);
    setError(null);
    try {
      const want = new Set(fieldsKey.split(','));
      const skip = <T,>(v: T) => Promise.resolve(v);
      const [wlRes, heroesRes, totalsRes, rankingsRes, countsRes] = await Promise.allSettled([
        want.has('winLoss') ? getWinLoss(id) : skip(null),
        want.has('heroes') ? getHeroes(id) : skip([] as HeroStats[]),
        want.has('totals') ? getTotals(id) : skip([] as PlayerTotal[]),
        want.has('rankings') ? getRankings(id) : skip([] as HeroRanking[]),
        want.has('counts') ? getCounts(id) : skip(null),
      ]);

      if (isCancelled?.()) return;

      setWinLoss(wlRes.status === 'fulfilled' && wlRes.value ? wlRes.value : null);
      setHeroes(heroesRes.status === 'fulfilled' && Array.isArray(heroesRes.value) ? heroesRes.value : []);
      setTotals(totalsRes.status === 'fulfilled' && Array.isArray(totalsRes.value) ? totalsRes.value : []);
      setRankings(rankingsRes.status === 'fulfilled' && Array.isArray(rankingsRes.value) ? rankingsRes.value : []);
      setCounts(countsRes.status === 'fulfilled' && countsRes.value ? countsRes.value : null);

      // Only set error if every single request failed
      const allFailed = [wlRes, heroesRes, totalsRes, rankingsRes, countsRes].every((r) => r.status === 'rejected');
      if (allFailed) {
        setError(new Error('No se pudieron obtener las estadísticas del jugador'));
      }
    } catch (err: unknown) {
      if (isCancelled?.()) return;
      const formattedError =
        err instanceof Error ? err : new Error(String(err) || 'Failed to fetch player stats');
      setError(formattedError);
    } finally {
      if (!isCancelled?.()) {
        setLoading(false);
      }
    }
  }, [fieldsKey]);

  useEffect(() => {
    let cancelled = false;

    if (!accountId || accountId <= 0) {
      setWinLoss(null);
      setHeroes([]);
      setTotals([]);
      setRankings([]);
      setCounts(null);
      setLoading(false);
      setError(null);
      return;
    }

    fetchPlayerData(accountId, () => cancelled);

    return () => {
      cancelled = true;
    };
  }, [accountId, fetchPlayerData]);

  const refetch = useCallback(async () => {
    if (accountId && accountId > 0) {
      await fetchPlayerData(accountId);
    }
  }, [accountId, fetchPlayerData]);

  return {
    winLoss,
    heroes,
    totals,
    rankings,
    counts,
    loading,
    error,
    refetch,
  };
};

export default usePlayer;
