import { useState, useEffect, useCallback, useRef } from 'react';
import { getMatch, getParseJobStatus, requestParse as apiRequestParse } from '../api/opendota';
import type { MatchDetail } from '../api/types';
import { useNotifications } from '../context/NotificationContext';
import { getCachedMatchFromDb, saveCachedMatchToDb } from '../utils/matchCacheDb';
import { rememberManualParse, forgetManualParse } from '../utils/manualParse';
import { formatMatchNotificationBody } from '../utils/notifications';
import { getHeroNameById } from '../utils/constants';

export type MatchCacheSource = 'network' | 'indexeddb' | 'localstorage' | 'offline_fallback' | null;

export interface UseMatchDetailResult {
  match: MatchDetail | null;
  loading: boolean;
  error: Error | null;
  requestParse: () => Promise<void>;
  parseRequested: boolean;
  isParsing: boolean;
  parseElapsedSeconds: number;
  parseJobStatus: string | null;
  parseError: Error | null;
  refetch: () => Promise<void>;
  cacheSource: MatchCacheSource;
  cachedAt: number | null;
}

export const useMatchDetail = (
  matchId: number | string | null | undefined
): UseMatchDetailResult => {
  const [match, setMatch] = useState<MatchDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<Error | null>(null);
  const [parseRequested, setParseRequested] = useState<boolean>(false);
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [parseElapsedSeconds, setParseElapsedSeconds] = useState<number>(0);
  const [parseJobStatus, setParseJobStatus] = useState<string | null>(null);
  const [parseError, setParseError] = useState<Error | null>(null);
  const [cacheSource, setCacheSource] = useState<MatchCacheSource>(null);
  const [cachedAt, setCachedAt] = useState<number | null>(null);

  const { sendNotification, requestPermission, permission, currentAccountId } = useNotifications();
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const numericId = matchId ? Number(matchId) : null;
  const isValidId = numericId !== null && !isNaN(numericId) && numericId > 0;

  const fetchMatch = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getMatch(id);
      if (data) {
        void saveCachedMatchToDb(data);
        setCacheSource('network');
        setCachedAt(null);
      }
      setMatch(data ?? null);
    } catch (err: unknown) {
      const offlineCopy = await getCachedMatchFromDb(id, { requireParsed: false });
      if (offlineCopy) {
        setMatch(offlineCopy.data);
        setCacheSource('offline_fallback');
        setCachedAt(offlineCopy.savedAt);
        setError(null);
      } else {
        const formattedError =
          err instanceof Error ? err : new Error(String(err) || 'Failed to fetch match details');
        setError(formattedError);
        setMatch(null);
        setCacheSource(null);
        setCachedAt(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const clearPollers = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (elapsedTimerRef.current) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }, []);

  // Cleanup poll timer on unmount or matchId change
  useEffect(() => {
    return () => {
      clearPollers();
    };
  }, [matchId, clearPollers]);

  // Initial fetch (uses IndexedDB / localStorage 7-day cache if parsed; falls back offline)
  useEffect(() => {
    let active = true;
    clearPollers();

    setParseRequested(false);
    setIsParsing(false);
    setParseError(null);
    setParseElapsedSeconds(0);
    setParseJobStatus(null);

    if (!isValidId || numericId === null) {
      setMatch(null);
      setLoading(false);
      setError(null);
      setCacheSource(null);
      setCachedAt(null);
      return;
    }

    setLoading(true);
    setError(null);

    (async () => {
      const cached = await getCachedMatchFromDb(numericId, { requireParsed: true });
      if (!active) return;

      if (cached) {
        setMatch(cached.data);
        setCacheSource(cached.source);
        setCachedAt(cached.savedAt);
        setLoading(false);
        setError(null);
        return;
      }

      try {
        const data = await getMatch(numericId);
        if (!active) return;
        if (data) {
          void saveCachedMatchToDb(data);
        }
        setMatch(data ?? null);
        setCacheSource('network');
        setCachedAt(null);
        setLoading(false);
      } catch (err: unknown) {
        if (!active) return;
        const offlineCopy = await getCachedMatchFromDb(numericId, { requireParsed: false });
        if (!active) return;
        if (offlineCopy) {
          setMatch(offlineCopy.data);
          setCacheSource('offline_fallback');
          setCachedAt(offlineCopy.savedAt);
          setError(null);
        } else {
          const formattedError =
            err instanceof Error ? err : new Error(String(err) || 'Failed to fetch match details');
          setError(formattedError);
          setMatch(null);
          setCacheSource(null);
          setCachedAt(null);
        }
        setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [isValidId, numericId, clearPollers]);

  const requestParse = useCallback(async () => {
    if (!isValidId || numericId === null || isParsing) {
      return;
    }

    if (permission === 'default') {
      requestPermission().catch(() => {});
    }

    setIsParsing(true);
    setParseError(null);
    setParseElapsedSeconds(0);
    setParseJobStatus('Enviando solicitud a OpenDota...');

    try {
      rememberManualParse(numericId, currentAccountId);
      const parseResponse = await apiRequestParse(numericId);
      const jobId = parseResponse?.job?.jobId;
      setParseRequested(true);
      setParseJobStatus('En cola en OpenDota (1 a 4 minutos aprox.)...');

      sendNotification(
        '⏳ Análisis Solicitado',
        `OpenDota está analizando la repetición de la partida #${numericId}. Suele tardar entre 1 y 4 minutos en descargarse de Valve y procesarse.`,
        { tag: `parse_requested_${numericId}`, data: { matchId: numericId } }
      );

      clearPollers();

      const startTime = Date.now();
      elapsedTimerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        setParseElapsedSeconds(elapsed);
      }, 1000);

      let attempts = 0;
      const maxAttempts = 80;

      pollTimerRef.current = setInterval(async () => {
        attempts++;
        if (attempts > maxAttempts) {
          clearPollers();
          setParseJobStatus('El parseo tardó más de lo habitual. Puedes recargar o volver más tarde.');
          return;
        }

        try {
          if (jobId) {
            try {
              const jobData = await getParseJobStatus(jobId);
              if (jobData === null) {
                setParseJobStatus('Procesando repetición...');
              } else if (jobData && jobData.attempts) {
                setParseJobStatus(`En cola de OpenDota (intento ${jobData.attempts})...`);
              }
            } catch {
              // Ignore job poll failure
            }
          }

          const updated = await getMatch(numericId);
          const hasParsedData =
            typeof updated?.version === 'number' && updated.version > 0;

          if (hasParsedData && updated) {
            clearPollers();
            void saveCachedMatchToDb(updated);
            setMatch(updated);
            setCacheSource('network');
            setCachedAt(null);
            setParseRequested(false);
            setParseJobStatus('¡Completado con éxito!'); forgetManualParse(numericId);
            const me = updated.players?.find((pl) => String(pl.account_id) === String(currentAccountId));
            sendNotification(
              '🎉 ¡Partida Analizada con Éxito!',
              formatMatchNotificationBody({ profileName: me?.personaname, heroName: me ? getHeroNameById(me.hero_id) : null,
                kills: me?.kills, deaths: me?.deaths, assists: me?.assists, player_slot: me?.player_slot,
                radiant_win: updated.radiant_win, start_time: updated.start_time }, 'Análisis listo. Toca para verla.'),
              { tag: `parsed_${numericId}`, accountId: currentAccountId, profileName: me?.personaname, data: { matchId: numericId }, force: true }
            );
          }
        } catch {
          // Ignore network glitch during poll
        }
      }, 6000);
    } catch (err: unknown) {
      const formattedError =
        err instanceof Error ? err : new Error(String(err) || 'Failed to request match replay parse');
      setParseError(formattedError);
      clearPollers();
    } finally {
      setIsParsing(false);
    }
  }, [isValidId, numericId, isParsing, permission, requestPermission, sendNotification, clearPollers, currentAccountId]);

  const refetch = useCallback(async () => {
    if (isValidId && numericId !== null) {
      await fetchMatch(numericId);
    }
  }, [isValidId, numericId, fetchMatch]);

  return {
    match,
    loading,
    error,
    requestParse,
    parseRequested,
    isParsing,
    parseElapsedSeconds,
    parseJobStatus,
    parseError,
    refetch,
    cacheSource,
    cachedAt,
  };
};

export default useMatchDetail;
