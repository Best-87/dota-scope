import React, { lazy, Suspense, useCallback } from 'react';
import { Routes, Route, Navigate, useNavigate, useParams } from 'react-router-dom';
import Layout from './components/layout/Layout';
import ProfilePage from './pages/ProfilePage';
import { usePlayerContext } from './context/PlayerContext';
import Loading from './components/common/Loading';
import { usePushNotifications } from './hooks/usePushNotifications';
import { useMatchPoller } from './hooks/useMatchPoller';
import type { RecentMatch } from './api/types';
import { getHeroNameById } from './utils/constants';
import { getRankName } from './utils/formatting';
import { syncManualParseWatches } from './utils/parseCoordinator';
import { formatMatchNotificationBody, newMatchInboxOnly } from './utils/notifications';
import { getStoredFcmToken, isNativeApp } from './native/push';
import { initNativeSteamReturn } from './native/steamLogin';
import { consumePendingNotificationRoute, PENDING_ROUTE_EVENT } from './utils/notificationTap';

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
// Tarjeta de cierre 2026 al abrir: chunk diferido, una vez por dispositivo.
const NewYearCardModal = lazy(() => import('./components/common/NewYearCardModal'));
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

const ProfileMatchPoller: React.FC<{
  accountId: number;
  profileName: string | null;
  isActive: boolean;
  staggerMs: number;
  sendNotification: ReturnType<typeof usePushNotifications>['sendNotification'];
}> = ({ accountId, profileName, isActive, staggerMs, sendNotification }) => {
  const [enabled, setEnabled] = React.useState(staggerMs === 0);
  React.useEffect(() => {
    if (staggerMs === 0) return;
    const t = setTimeout(() => setEnabled(true), staggerMs);
    return () => clearTimeout(t);
  }, [staggerMs]);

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
    if (!isActive) return;
    const heroName = getHeroNameById(match.hero_id);
    sendNotification(
      `🔬 Análisis Listo: ${heroName}`,
      formatMatchNotificationBody({ profileName, heroName, ...match }, 'Análisis listo. Toca para verla.'),
      { tag: `parsed_${match.match_id}`, accountId, profileName, data: { matchId: match.match_id } }
    );
  }, [sendNotification, accountId, profileName, isActive]);

  const onRankChange = useCallback((previous: number, current: number) => {
    if (!isActive) return;
    const up = current > previous;
    sendNotification(
      up ? `🏅 ¡Subiste de rango: ${getRankName(current)}!` : `🏅 Cambio de rango: ${getRankName(current)}`,
      `Tu medalla pasó de ${getRankName(previous)} a ${getRankName(current)}.`,
      { tag: `rank_change_${current}`, accountId, profileName, data: { accountId } }
    );
  }, [sendNotification, accountId, profileName, isActive]);

  useMatchPoller({
    accountId,
    enabled,
    intervalMs: isActive ? 150 * 1000 : 300 * 1000,
    onNewMatch,
    onMatchParsed,
    onRankChange,
  });
  return null;
};

const MatchNotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { accountId, player, playerHistory } = usePlayerContext();
  const { sendNotification, setCurrentAccountId } = usePushNotifications();
  const profileName = (player as any)?.profile?.personaname || playerHistory.find((h) => h.accountId === accountId)?.personaname || null;

  // Sync active player with notifications system
  React.useEffect(() => {
    setCurrentAccountId(accountId);
  }, [accountId, setCurrentAccountId]);

  // Parseos manuales pendientes: un solo vigilante coordinado por partida,
  // aunque cambie de pantalla o cierre y reabra la app.
  React.useEffect(() => {
    syncManualParseWatches((matchId, pendingAccountId, detail) => {
      const acct = pendingAccountId ?? accountId;
      const me = detail.players?.find((pl) => String(pl.account_id) === String(acct));
      sendNotification('🔬 ¡Análisis listo!',
        formatMatchNotificationBody({ profileName: me?.personaname || profileName, heroName: me ? getHeroNameById(me.hero_id) : null,
          kills: me?.kills, deaths: me?.deaths, assists: me?.assists, player_slot: me?.player_slot,
          radiant_win: detail.radiant_win, start_time: detail.start_time }, 'Análisis listo. Toca para verla.'),
        { tag: `parsed_${matchId}`, accountId: acct, profileName: me?.personaname || profileName, data: { matchId }, force: true });
    });
  }, [sendNotification, accountId, profileName]);

  // Partida nueva de CUALQUIER perfil del historial, no solo el activo:
  // un poller por perfil (historial máx. 5), activo cada 150 s y el
  // resto cada 300 s para no multiplicar llamadas a OpenDota. Marca de
  // agua y dedupe son por cuenta: sin duplicados. Con la app cerrada
  // avisa el Worker, porque todos quedan registrados en Firestore.
  const watched = React.useMemo(() => {
    const ids = new Map<number, string | null>();
    for (const h of playerHistory) ids.set(h.accountId, h.personaname || null);
    if (accountId && !ids.has(accountId)) ids.set(accountId, profileName);
    return [...ids.entries()].slice(0, 5);
  }, [playerHistory, accountId, profileName]);

  return (
    <>
      {watched.map(([id, name], i) => (
        <ProfileMatchPoller
          key={id}
          accountId={id}
          profileName={id === accountId ? profileName : name}
          isActive={id === accountId}
          staggerMs={i * 15_000}
          sendNotification={sendNotification}
        />
      ))}
      {children}
    </>
  );
};

// ─── Steam Login Return (global) ─────────────────────────────────────────────
// El retorno del login de Steam en la APK se escucha aquí, una sola vez y con
// cualquier pantalla montada, incluido el cold start por deep link. Antes
// vivía en SearchPage y el evento se perdía si esa pantalla no estaba abierta.
const SteamReturnProvider: React.FC = () => {
  const navigate = useNavigate();
  const { setOwnAccountId } = usePlayerContext();
  const [steamError, setSteamError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cleanup = () => {};
    let cancelled = false;
    void initNativeSteamReturn({
      onLogin: (accountId) => {
        setSteamError(null);
        setOwnAccountId(accountId);
        navigate(`/profile/${accountId}`);
      },
      onError: (message) => {
        setSteamError(message);
        navigate('/search');
      },
    }).then((fn) => {
      if (cancelled) fn();
      else cleanup = fn;
    });
    return () => {
      cancelled = true;
      cleanup();
    };
    // Solo al montar: el procesador deduplica retornos repetidos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!steamError) return null;
  return (
    <div className="fixed inset-x-4 bottom-24 sm:bottom-6 z-[90] mx-auto max-w-md rounded-2xl border border-red-500/40 bg-[#1a0f14]/95 px-4 py-3 shadow-2xl backdrop-blur">
      <p className="text-sm font-semibold text-red-200">{steamError}</p>
      <button
        type="button"
        onClick={() => setSteamError(null)}
        className="mt-2 text-xs font-black uppercase tracking-widest text-amber-300 hover:text-amber-200"
      >
        Entendido
      </button>
    </div>
  );
};


// ─── Tap de notificación (frío y caliente) ─────────────────────────────────
// Consume la ruta pendiente guardada por el listener temprano/FCM/local,
// aplica el accountId del aviso (amigo XTM con otra cuenta activa) y navega
// a esa partida concreta. Antes nadie consumía la ruta y el tap se perdía.
const NotificationRouteProvider: React.FC = () => {
  const navigate = useNavigate();
  const { setAccountId } = usePlayerContext();
  React.useEffect(() => {
    const consume = () => {
      const pending = consumePendingNotificationRoute();
      if (!pending) return;
      if (pending.accountId) setAccountId(pending.accountId);
      navigate(pending.route);
    };
    consume();
    window.addEventListener(PENDING_ROUTE_EVENT, consume);
    return () => window.removeEventListener(PENDING_ROUTE_EVENT, consume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
};

export const App: React.FC = () => {
  return (
    <>
    <SteamReturnProvider />
    <NotificationRouteProvider />
    <Suspense fallback={null}><NewYearCardModal /></Suspense>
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
