import React, { lazy, Suspense, useCallback } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import Layout from './components/layout/Layout';
import ProfilePage from './pages/ProfilePage';
import { usePlayerContext } from './context/PlayerContext';
import Loading from './components/common/Loading';
import { usePushNotifications } from './hooks/usePushNotifications';
import { useMatchPoller } from './hooks/useMatchPoller';
import type { RecentMatch } from './api/types';
import { getHeroNameById } from './utils/constants';
import { getRankName } from './utils/formatting';
import { loadManualParses, forgetManualParse } from './utils/manualParse';
import { getMatch } from './api/opendota';
import { formatMatchNotificationBody, newMatchInboxOnly } from './utils/notifications';
import { getStoredFcmToken, isNativeApp } from './native/push';

// Lazy-load heavier routes to make initial bundle tiny & startup instant
const HeroesPage = lazy(() => import('./pages/HeroesPage'));
const AnalysisPage = lazy(() => import('./pages/AnalysisPage'));
const MatchPage = lazy(() => import('./pages/MatchPage'));
const LegendPage = lazy(() => import('./pages/LegendPage'));
const GuidesPage = lazy(() => import('./pages/GuidesPage'));
const HeroEncyclopediaPage = lazy(() => import('./pages/HeroEncyclopediaPage'));
const ItemsDatabasePage = lazy(() => import('./pages/ItemsDatabasePage'));
const DraftPage = lazy(() => import('./pages/DraftPage'));
const MetaPage = lazy(() => import('./pages/MetaPage'));
const HubPage = lazy(() => import('./pages/HubPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const DashboardRedirect: React.FC = () => {
  const { accountId } = useParams<{ accountId: string }>();
  if (accountId) {
    return <Navigate to={`/profile/${accountId}`} replace />;
  }
  return <Navigate to="/search" replace />;
};

const RootRedirect: React.FC = () => {
  const { accountId } = usePlayerContext();
  if (accountId) {
    return <Navigate to={`/profile/${accountId}`} replace />;
  }
  return <Navigate to="/search" replace />;
};

// ─── Match Notification Provider ────────────────────────────────────────────
// Polls for new/parsed matches and fires in-app push notifications.

const MatchNotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { accountId, player, playerHistory } = usePlayerContext();
  const { sendNotification, setCurrentAccountId } = usePushNotifications();
  const profileName = (player as any)?.profile?.personaname || playerHistory.find((h) => h.accountId === accountId)?.personaname || null;

  // Sync active player with notifications system
  React.useEffect(() => {
    setCurrentAccountId(accountId);
  }, [accountId, setCurrentAccountId]);

  const onNewMatch = useCallback((match: RecentMatch) => {
    const heroName = getHeroNameById(match.hero_id);
    sendNotification(
      `⚔️ Nueva Partida: ${heroName}`,
      formatMatchNotificationBody({ profileName, heroName, ...match }),
      { tag: `new_match_${match.match_id}`, accountId, profileName, data: { matchId: match.match_id },
        inboxOnly: newMatchInboxOnly(isNativeApp(), Boolean(getStoredFcmToken())) }
    );
  }, [sendNotification, accountId, profileName]);

  const onMatchParsed = useCallback((match: RecentMatch) => {
    const heroName = getHeroNameById(match.hero_id);
    sendNotification(
      `🔬 Análisis Listo: ${heroName}`,
      formatMatchNotificationBody({ profileName, heroName, ...match }, 'Análisis listo. Toca para verla.'),
      { tag: `parsed_${match.match_id}`, accountId, profileName, data: { matchId: match.match_id } }
    );
  }, [sendNotification, accountId, profileName]);

  const onRankChange = useCallback((previous: number, current: number) => {
    const up = current > previous;
    sendNotification(
      up ? `🏅 ¡Subiste de rango: ${getRankName(current)}!` : `🏅 Cambio de rango: ${getRankName(current)}`,
      `Tu medalla pasó de ${getRankName(previous)} a ${getRankName(current)}.`,
      { tag: `rank_change_${current}`, accountId, profileName, data: { accountId } }
    );
  }, [sendNotification, accountId, profileName]);

  // Parseos manuales pendientes: vigilar aunque cambie de pantalla/reabra.
  React.useEffect(() => {
    let stop = false;
    const check = async () => {
      for (const pending of loadManualParses()) {
        if (stop) return;
        try {
          const detail = await getMatch(pending.matchId);
          if (detail && typeof detail.version === 'number' && detail.version > 0) {
            forgetManualParse(pending.matchId);
            const acct = pending.accountId ?? accountId;
            const me = detail.players?.find((pl) => String(pl.account_id) === String(acct));
            sendNotification('🔬 ¡Análisis listo!',
              formatMatchNotificationBody({ profileName: me?.personaname || profileName, heroName: me ? getHeroNameById(me.hero_id) : null,
                kills: me?.kills, deaths: me?.deaths, assists: me?.assists, player_slot: me?.player_slot,
                radiant_win: detail.radiant_win, start_time: detail.start_time }, 'Análisis listo. Toca para verla.'),
              { tag: `parsed_${pending.matchId}`, accountId: acct, profileName: me?.personaname || profileName, data: { matchId: pending.matchId }, force: true });
          }
        } catch {}
      }
    };
    void check();
    const t = setInterval(() => void check(), 30000);
    return () => { stop = true; clearInterval(t); };
  }, [sendNotification, accountId, profileName]);

  useMatchPoller({
    accountId,
    enabled: Boolean(accountId),
    intervalMs: 150 * 1000, // Fase 1: menos OpenDota; push servidor cubre app cerrada
    onNewMatch,
    onMatchParsed,
    onRankChange,
  });

  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <>
    <Routes>
      <Route path="/" element={
        <MatchNotificationProvider>
          <Layout />
        </MatchNotificationProvider>
      }>
        {/* Default route: dashboard if user selected, otherwise search */}
        <Route index element={<RootRedirect />} />

        {/* Search Page */}
        <Route path="search" element={<Suspense fallback={<Loading message="Cargando búsqueda..." size="md" />}><SearchPage /></Suspense>} />

        {/* Legacy Dashboard route -> redirect to Profile */}
        <Route path="dashboard/:accountId" element={<DashboardRedirect />} />

        {/* Heroes Performance Page */}
        <Route path="heroes/:accountId" element={
          <Suspense fallback={<Loading message="Cargando estadísticas de héroes..." size="lg" />}>
            <HeroesPage />
          </Suspense>
        } />

        {/* Profile Page (default home view + Análisis Pro) */}
        <Route path="profile/:accountId" element={<ProfilePage />} />

        {/* Advanced Analysis Page */}
        <Route path="analysis/:accountId" element={
          <Suspense fallback={<Loading message="Cargando análisis táctico de roles..." size="lg" />}>
            <AnalysisPage />
          </Suspense>
        } />

        {/* Match Detail Page */}
        <Route path="match/:matchId" element={
          <Suspense fallback={<Loading message="Cargando telemetría de la partida..." size="lg" />}>
            <MatchPage />
          </Suspense>
        } />

        {/* Legend / Glossary Page */}
        <Route path="legend" element={
          <Suspense fallback={<Loading message="Cargando glosario..." size="md" />}>
            <LegendPage />
          </Suspense>
        } />

        {/* Guides & Learning Page */}
        <Route path="guides" element={
          <Suspense fallback={<Loading message="Cargando guías y recursos..." size="md" />}>
            <GuidesPage />
          </Suspense>
        } />

        {/* ── NEW: Dota 2 Helper Features ── */}
        <Route path="hero-encyclopedia" element={
          <Suspense fallback={<Loading message="Cargando enciclopedia de héroes..." size="lg" />}>
            <HeroEncyclopediaPage />
          </Suspense>
        } />
        <Route path="encyclopedia" element={<Navigate to="/hero-encyclopedia" replace />} />

        <Route path="items" element={
          <Suspense fallback={<Loading message="Cargando base de datos de ítems..." size="lg" />}>
            <ItemsDatabasePage />
          </Suspense>
        } />

        <Route path="draft" element={
          <Suspense fallback={<Loading message="Cargando asistente de draft..." size="lg" />}>
            <DraftPage />
          </Suspense>
        } />

        <Route path="meta" element={
          <Suspense fallback={<Loading message="Cargando meta actual..." size="lg" />}>
            <MetaPage />
          </Suspense>
        } />
        <Route path="hub" element={
          <Suspense fallback={<Loading message="Cargando Dota 2 Hub..." size="lg" />}>
            <HubPage />
          </Suspense>
        } />

        {/* Catch-all redirect */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </>
  );
};

export default App;
