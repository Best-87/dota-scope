import { useEffect, useState } from 'react';
import { stratzMatchesFor, type StratzMatch } from '../utils/stratzSnapshot';
import { fetchStratzLive, getStratzToken, readStratzCache, STRATZ_TOKEN_EVENT } from '../api/stratzLive';

export interface StratzSource { matches: StratzMatch[] | null; live: boolean; fetchedAt: number | null; }

/** STRATZ en vivo (token personal) o snapshot fechado; null = solo OpenDota. */
export function useStratzMatches(accountId: number | null): StratzSource {
  const [state, setState] = useState<StratzSource>(() => {
    if (!accountId) return { matches: null, live: false, fetchedAt: null };
    const c = readStratzCache(accountId);
    if (c?.matches?.length) return { matches: c.matches, live: true, fetchedAt: c.fetchedAt };
    const s = stratzMatchesFor(accountId);
    return { matches: s, live: false, fetchedAt: null };
  });
  useEffect(() => {
    if (!accountId) return;
    const load = async () => {
      const c = readStratzCache(accountId);
      if (c?.matches?.length) setState({ matches: c.matches, live: true, fetchedAt: c.fetchedAt });
      else setState({ matches: stratzMatchesFor(accountId), live: false, fetchedAt: null });
      if (!getStratzToken()) return;
      try { const d = await fetchStratzLive(accountId); if (d.matches.length) setState({ matches: d.matches, live: true, fetchedAt: d.fetchedAt }); } catch { /* fallback declarado en UI */ }
    };
    void load();
    const on = () => void load();
    window.addEventListener(STRATZ_TOKEN_EVENT, on);
    return () => window.removeEventListener(STRATZ_TOKEN_EVENT, on);
  }, [accountId]);
  return state;
}

