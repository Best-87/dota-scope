import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, X, CheckCheck, Trash2, Settings2 } from 'lucide-react';
import {
  resolveNotificationRoute,
  usePushNotifications,
  type DotaNotification,
} from '../../hooks/usePushNotifications';
import { formatTimeAgo } from '../../utils/formatting';
import { checkForOtaUpdate, getOtaStatus, onOtaStatus, type OtaStatus } from '../../native/ota';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function notifColor(n: DotaNotification): string {
  const t = n.tag ?? '';
  if (t.includes('new_match')) return 'text-emerald-400';
  if (t.includes('parsed')) return 'text-sky-400';
  if (t.includes('parse_requested')) return 'text-amber-300';
  if (t.includes('update')) return 'text-amber-400';
  return 'text-slate-300';
}

function notifIcon(n: DotaNotification): string {
  const t = n.tag ?? '';
  if (t.includes('new_match')) return '⚔️';
  if (t.includes('parsed')) return '🔬';
  if (t.includes('parse_requested')) return '⏳';
  if (t.includes('update')) return '🔄';
  if (t.includes('rank_change')) return '🏅';
  if (t.includes('test')) return '🔔';
  return '🔔';
}

// ─── NotificationItem ─────────────────────────────────────────────────────────

const NotificationItem: React.FC<{
  notif: DotaNotification;
  onClick: () => void;
  onRemove: () => void;
}> = ({ notif, onClick, onRemove }) => {
  const route = resolveNotificationRoute(notif);
  return (
    <div
      onClick={onClick}
      className={`group flex items-start gap-3 px-3 py-2.5 rounded-lg cursor-pointer transition hover:bg-slate-800/60 ${
        notif.read ? 'opacity-65' : 'bg-slate-900/80 border border-slate-800'
      }`}
    >
      <span className="text-lg shrink-0 leading-none mt-0.5">{notifIcon(notif)}</span>
      <div className="flex-1 min-w-0">
        <p className={`text-xs font-bold truncate flex items-center gap-1.5 ${notifColor(notif)}`}>
          <span className="truncate">{notif.title}</span>
          {route && <span className="shrink-0 text-gray-500 text-[10px]">→ ver</span>}
        </p>
        <p className="text-xs text-gray-300 leading-relaxed mt-0.5 line-clamp-2">{notif.body}</p>
        <p className="text-[10px] text-gray-500 mt-1">{formatTimeAgo(notif.timestamp)}</p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
        {!notif.read && <span className="w-2 h-2 rounded-full bg-red-500" />}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          title="Eliminar notificación"
          aria-label="Eliminar notificación"
          className="p-1 rounded text-gray-500 hover:text-rose-400 hover:bg-slate-800 sm:opacity-0 sm:group-hover:opacity-100 transition"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};

// ─── NotificationPanel ────────────────────────────────────────────────────────

export const NotificationPanel: React.FC = () => {
  const navigate = useNavigate();
  const {
    permission,
    preferences,
    notifications,
    unreadCount,
    currentAccountId,
    isNativeApp,
    nativeToken,
    updatePreference,
    requestPermission,
    markRead,
    markAllRead,
    removeNotification,
    clearAll,
    testNotification,
  } = usePushNotifications();

  const [open, setOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [testFeedback, setTestFeedback] = useState<string | null>(null);
  const [tokenCopied, setTokenCopied] = useState(false);
  const [ota, setOta] = useState<OtaStatus>(getOtaStatus());
  useEffect(() => onOtaStatus(setOta), []);
  const panelRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleNotifClick = (notif: DotaNotification) => {
    markRead(notif.id);
    const route = resolveNotificationRoute(notif);
    if (route) {
      setOpen(false);
      navigate(route);
    }
  };

  return (
    <div className="relative" ref={panelRef}>
      {/* Bell Button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex items-center justify-center w-[42px] h-[42px] rounded-xl bg-[#171310] hover:bg-[#201912] border border-[#D6AD55]/35 hover:border-[#D6AD55]/65 transition"
        title="Notificaciones"
        aria-label="Notificaciones"
        aria-expanded={open}
      >
        {unreadCount > 0 ? (
          <BellRing className="w-4.5 h-4.5 text-amber-400 animate-[wiggle_1s_ease-in-out]" />
        ) : (
          <Bell className="w-4.5 h-4.5 text-gray-400" />
        )}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {open && (
        <div className="absolute right-0 top-11 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-slate-950 border border-slate-800 shadow-2xl shadow-black/60 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="text-sm font-bold text-white truncate">Notificaciones</span>
              {currentAccountId && (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-gray-400 font-mono hidden sm:inline">
                  #{currentAccountId}
                </span>
              )}
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-400 text-[10px] font-bold shrink-0">
                  {unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowPrefs((v) => !v)}
                title="Configurar alertas"
                aria-label="Configurar alertas"
                className={`p-1.5 rounded-lg transition ${
                  showPrefs
                    ? 'text-amber-400 bg-slate-800'
                    : 'text-gray-400 hover:text-amber-300 hover:bg-slate-800'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  title="Marcar todas como leídas"
                  aria-label="Marcar todas como leídas"
                  className="p-1.5 rounded-lg text-gray-400 hover:text-sky-400 hover:bg-slate-800 transition"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={clearAll}
                  title="Borrar todas"
                  aria-label="Borrar todas"
                  className="p-1.5 rounded-lg text-gray-400 hover:text-red-400 hover:bg-slate-800 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar panel"
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Permission & Action Banner */}
          <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
            {permission === 'default' && (
              <button
                type="button"
                onClick={requestPermission}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold transition"
              >
                Activar Push
              </button>
            )}
            {permission === 'granted' && (
              <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Push activo
              </span>
            )}
            {permission === 'denied' && (
              <span
                className="text-[11px] text-rose-400 font-semibold"
                title="Permite las notificaciones desde los ajustes del sitio en tu navegador"
              >
                Push bloqueado — actívalo en ajustes del sitio
              </span>
            )}
            {permission === 'unsupported' && (
              <span
                className="text-[11px] text-slate-400 font-medium"
                title="En iOS instala la app en pantalla de inicio o usa navegador con Web Push en HTTPS"
              >
                Sólo alertas in-app
              </span>
            )}
            <button
              type="button"
              onClick={async () => {
                const perm = await testNotification();
                setTestFeedback(
                  perm === 'granted'
                    ? 'Llega en 3s: sal de la app y mira tu barra 🔔'
                    : perm === 'denied'
                      ? 'Bloqueadas: actívalas en Ajustes del sitio → Notificaciones'
                      : 'Este navegador no soporta notificaciones del sistema'
                );
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-gray-300 hover:text-white text-xs font-medium transition ml-auto"
            >
              Probar notificación
            </button>
          </div>

          {isNativeApp && (
            <div className="px-4 py-2 bg-slate-900 border-b border-slate-800 flex items-center gap-2">
              <span className="text-[10px] text-gray-400 font-mono truncate flex-1">
                {nativeToken ? `Push registrado automáticamente · token ${nativeToken.slice(0, 12)}…` : 'Activa Push para registrar este dispositivo'}
              </span>
              {nativeToken && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(nativeToken); try{localStorage.setItem('dotascope_fcm_token_copied',nativeToken)}catch{}
                      setTokenCopied(true);
                      setTimeout(() => setTokenCopied(false), 2000);
                    } catch {
                      setTokenCopied(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold transition shrink-0"
                >
                  {tokenCopied ? '¡Copiado!' : 'Copiar token'}
                </button>
              )}
            </div>
          )}


          {isNativeApp && (
            <div className="px-4 py-2 bg-slate-900 border-b border-slate-800 flex items-center gap-2">
              <span className="text-[10px] text-gray-400 font-mono truncate flex-1">
                {ota.state === 'ready'
                  ? `Actualización ${ota.version} lista: reinicia la app`
                  : ota.state === 'downloading'
                    ? `Descargando actualización ${ota.version}…`
                    : ota.state === 'checking'
                      ? 'Buscando actualización…'
                      : ota.state === 'error'
                        ? `OTA: ${ota.message}`
                        : `Versión web ${ota.currentVersion} · al día`}
              </span>
              <button
                type="button"
                disabled={ota.state === 'checking' || ota.state === 'downloading'}
                onClick={() => void checkForOtaUpdate(true)}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold transition shrink-0 disabled:opacity-50"
              >
                Buscar actualización
              </button>
            </div>
          )}

          {testFeedback && (
            <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 text-[11px] text-amber-200">
              {testFeedback}
            </div>
          )}

          {/* Collapsible Notification Preferences */}
          {showPrefs && (
            <div className="px-4 py-3 bg-[#090d16] border-b border-slate-800 space-y-2 text-xs">
              <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                Filtros de Alertas
              </div>
              <label className="flex items-center justify-between text-slate-300 cursor-pointer">
                <span>Nuevas partidas finalizadas</span>
                <input
                  type="checkbox"
                  checked={preferences.newMatches}
                  onChange={(e) => updatePreference('newMatches', e.target.checked)}
                  className="accent-amber-500"
                />
              </label>
              <label className="flex items-center justify-between text-slate-300 cursor-pointer">
                <span>Repeticiones parseadas</span>
                <input
                  type="checkbox"
                  checked={preferences.parsedReplays}
                  onChange={(e) => updatePreference('parsedReplays', e.target.checked)}
                  className="accent-amber-500"
                />
              </label>
              <label className="flex items-center justify-between text-slate-300 cursor-pointer">
                <span>Cambios de rango / medalla</span>
                <input
                  type="checkbox"
                  checked={preferences.rankChanges}
                  onChange={(e) => updatePreference('rankChanges', e.target.checked)}
                  className="accent-amber-500"
                />
              </label>
              <label className="flex items-center justify-between text-slate-300 cursor-pointer">
                <span>Avisos de metas y sistema</span>
                <input
                  type="checkbox"
                  checked={preferences.systemUpdates}
                  onChange={(e) => updatePreference('systemUpdates', e.target.checked)}
                  className="accent-amber-500"
                />
              </label>
              <label className="flex items-center justify-between text-slate-300 cursor-pointer">
                <span>Vibración en móvil</span>
                <input
                  type="checkbox"
                  checked={preferences.vibration}
                  onChange={(e) => updatePreference('vibration', e.target.checked)}
                  className="accent-amber-500"
                />
              </label>
            </div>
          )}

          {/* Notifications List */}
          <div className="max-h-80 overflow-y-auto scrollbar-thin space-y-1 p-2">
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Bell className="w-8 h-8 text-slate-700 mb-3" />
                <p className="text-sm text-gray-500">Sin notificaciones para este jugador</p>
                <p className="text-[11px] text-gray-500 mt-2 max-w-[240px] leading-relaxed">
                  Con la app instalada y el permiso activo, los avisos llegan a tu barra de
                  notificaciones mientras la app o su sincronización en segundo plano estén activas.
                </p>
                <p className="text-xs text-gray-600 mt-1 max-w-[220px]">
                  {currentAccountId
                    ? `Monitoreando partidas y análisis del jugador #${currentAccountId}.`
                    : 'Selecciona un jugador para ver sus alertas de partida.'}
                </p>
              </div>
            ) : (
              notifications.map((n) => (
                <NotificationItem
                  key={n.id}
                  notif={n}
                  onClick={() => handleNotifClick(n)}
                  onRemove={() => removeNotification(n.id)}
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationPanel;
