import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, X, CheckCheck, Trash2, Settings2 } from 'lucide-react';
import {
  resolveNotificationRoute,
  usePushNotifications,
  type DotaNotification,
} from '../../hooks/usePushNotifications';
import { formatTimeAgo } from '../../utils/formatting';
import { getOtaStatus, onOtaStatus, applyOtaUpdate, dismissOtaUpdate, type OtaStatus } from '../../native/ota';
import { APP_VERSION } from '../../version';
import { applyDensity, getDensity, type Density } from '../../utils/density';
import { loadSoundPreference, pickPhoneSound, restoreSoundPreference, setSoundMode, type SoundPreference } from '../../native/soundPreference';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function notifColor(n: DotaNotification): string {
  const t = n.tag ?? '';
  if (t.includes('new_match')) return 'text-emerald-400';
  if (t.includes('parsed')) return 'text-[#D6AD55]';
  if (t.includes('parse_requested')) return 'text-amber-300';
  if (t.includes('update')) return 'text-amber-400';
  return 'text-white/80';
}

function notifIcon(n: DotaNotification): string {
  const t = n.tag ?? '';
  if (t.includes('new_match')) return '⚔️';
  if (t.includes('parsed')) return '🔬';
  if (t.includes('parse_requested')) return '⏳';
  if (t.includes('update')) return '🔄';
  if (t.includes('rank_change')) return '🏅';
  if (t.includes('daily_recommendation')) return '🎯';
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
      className={`group flex items-start gap-3 px-3 py-2.5 rounded-lg cursor-pointer transition hover:bg-white/[0.04] ${
        notif.read ? 'opacity-65' : 'bg-white/[0.03] border border-[#D6AD55]/15'
      }`}
    >
      <span className="text-lg shrink-0 leading-none mt-0.5">{notifIcon(notif)}</span>
      <div className="flex-1 min-w-0">
        <p className={`text-xs font-bold truncate flex items-center gap-1.5 ${notifColor(notif)}`}>
          <span className="truncate">{notif.title}</span>
          {route && <span className="shrink-0 text-white/35 text-[10px]">→ ver</span>}
        </p>
        <p className="text-xs text-white/75 leading-relaxed mt-0.5 line-clamp-2">{notif.body}</p>
        <p className="text-[10px] text-white/35 mt-1">{formatTimeAgo(notif.timestamp)}</p>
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
          className="p-1 rounded text-white/35 hover:text-rose-300 hover:bg-white/[0.05] sm:opacity-0 sm:group-hover:opacity-100 transition"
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
    updatePreference,
    requestPermission,
    markRead,
    markAllRead,
    removeNotification,
    clearAll,
  } = usePushNotifications();

  const [open, setOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [density, setDensity] = useState<Density>(() => getDensity());
  const [ota, setOta] = useState<OtaStatus>(getOtaStatus());
  const [soundPref, setSoundPref] = useState<SoundPreference>(() => loadSoundPreference());
  useEffect(() => onOtaStatus(setOta), []);
  const [soundError, setSoundError] = useState(false);
  useEffect(() => { if (open) void restoreSoundPreference().then(setSoundPref); }, [open]);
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
          <BellRing className="w-4.5 h-4.5 text-[#D6AD55] animate-[wiggle_1s_ease-in-out]" />
        ) : (
          <Bell className="w-4.5 h-4.5 text-white/60" />
        )}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {open && (
        <div className="fixed left-3 right-3 top-[64px] z-50 flex max-h-[calc(100dvh-84px)] flex-col rounded-2xl bg-[#100D09]/[0.98] backdrop-blur-xl border border-[#D6AD55]/25 shadow-2xl shadow-black/70 overflow-hidden sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-80 sm:max-h-[70dvh]">
          {/* Header */}
          <div className="flex items-center justify-between px-3.5 py-3 border-b border-white/[0.06]">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-[#D6AD55] shrink-0" />
              <span className="text-sm font-bold text-white truncate">Notificaciones</span>
              {currentAccountId && (
                <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-[10px] text-white/40 font-mono hidden sm:inline">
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
                    ? 'text-[#D6AD55] bg-white/[0.06]'
                    : 'text-white/45 hover:text-[#D6AD55] hover:bg-white/[0.05]'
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
                  className="p-1.5 rounded-lg text-white/45 hover:text-[#D6AD55] hover:bg-white/[0.05] transition"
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
                  className="p-1.5 rounded-lg text-white/45 hover:text-rose-300 hover:bg-white/[0.05] transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar panel"
                className="p-1.5 rounded-lg text-white/45 hover:text-white hover:bg-white/[0.05] transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {(permission === 'default' || permission === 'denied') && (
            <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
              <span className="text-[11px] text-white/60">
                {permission === 'default' ? 'Activa los avisos de tus partidas' : 'Avisos bloqueados en ajustes'}
              </span>
              {permission === 'default' && (
                <button type="button" onClick={requestPermission}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-[#D6AD55] text-black text-[11px] font-bold">
                  Activar
                </button>
              )}
            </div>
          )}

          {isNativeApp && ota.state === 'available' && (
            <div className="mx-3 mt-3 rounded-xl border border-[#D6AD55]/40 bg-[#171208] p-3">
              <p className="text-[11px] font-bold text-[#D6AD55]">✨ v{ota.latest.appVersion || ota.version} disponible</p>
              {(ota.latest.changelog ?? []).length > 0 && (
                <ul className="mt-1.5 space-y-1">
                  {(ota.latest.changelog ?? []).map((n, i) => (
                    <li key={i} className="text-[11px] text-white/75 leading-relaxed flex gap-1.5">
                      <span className="text-[#D6AD55] shrink-0">•</span><span>{n}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2 mt-2.5">
                <button type="button" onClick={() => void applyOtaUpdate()}
                  className="flex-1 rounded-lg bg-[#D6AD55] text-black text-[11px] font-bold py-1.5">Actualizar ahora</button>
                <button type="button" onClick={dismissOtaUpdate}
                  className="flex-1 rounded-lg border border-white/15 text-white/70 text-[11px] font-semibold py-1.5">Más tarde</button>
              </div>
            </div>
          )}

          {/* Collapsible Notification Preferences */}
          {showPrefs && (
            <div className="px-3.5 py-3 bg-black/25 border-b border-white/[0.06] space-y-2.5 text-xs">
              <div className="text-[10px] uppercase tracking-wider text-[#D6AD55]/80 font-bold">
                Filtros de Alertas
              </div>
              <label className="flex items-center justify-between text-white/75 cursor-pointer">
                <span>Partidas nuevas</span>
                <input
                  type="checkbox"
                  checked={preferences.newMatches}
                  onChange={(e) => updatePreference('newMatches', e.target.checked)}
                  className="accent-[#D6AD55] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-white/75 cursor-pointer">
                <span>Análisis listos</span>
                <input
                  type="checkbox"
                  checked={preferences.parsedReplays}
                  onChange={(e) => updatePreference('parsedReplays', e.target.checked)}
                  className="accent-[#D6AD55] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-white/75 cursor-pointer">
                <span>Cambios de rango</span>
                <input
                  type="checkbox"
                  checked={preferences.rankChanges}
                  onChange={(e) => updatePreference('rankChanges', e.target.checked)}
                  className="accent-[#D6AD55] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-white/75 cursor-pointer">
                <span>Actualizaciones y metas</span>
                <input
                  type="checkbox"
                  checked={preferences.systemUpdates}
                  onChange={(e) => updatePreference('systemUpdates', e.target.checked)}
                  className="accent-[#D6AD55] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-white/75 cursor-pointer">
                <span>Recomendación diaria</span>
                <input
                  type="checkbox"
                  checked={preferences.dailyRecommendation}
                  onChange={(e) => updatePreference('dailyRecommendation', e.target.checked)}
                  className="accent-[#D6AD55] w-4 h-4"
                />
              </label>
              {preferences.dailyRecommendation && (
                <label className="flex items-center justify-between text-white/75">
                  <span>Hora del aviso</span>
                  <input
                    type="time"
                    value={preferences.dailyRecommendationTime}
                    onChange={(e) => e.target.value && updatePreference('dailyRecommendationTime', e.target.value)}
                    className="rounded-lg bg-black/40 border border-white/15 text-white/85 px-2 py-1 text-xs [color-scheme:dark]"
                  />
                </label>
              )}
              <label className="flex items-center justify-between text-white/75 cursor-pointer">
                <span>Sonido</span>
                <input
                  type="checkbox"
                  checked={preferences.sound}
                  onChange={(e) => updatePreference('sound', e.target.checked)}
                  className="accent-[#D6AD55] w-4 h-4"
                />
              </label>
              {isNativeApp && (
                <div className="pt-1">
                  <div className="flex items-center justify-between text-white/75">
                    <span>Sonido de aviso</span>
                    <span className="text-[11px] text-[#D6AD55] truncate max-w-[150px]">
                      {soundPref.mode === 'custom' ? soundPref.title : soundPref.mode === 'system' ? 'Del sistema' : soundPref.mode === 'silent' ? 'Silencio' : 'Marimba DotaScope'}
                    </span>
                  </div>
                  <div className="flex gap-1.5 mt-2">
                    <button type="button" onClick={() => void pickPhoneSound().then((r) => { setSoundError(!r); if (r) setSoundPref(r); })}
                      className="flex-1 rounded-lg bg-[#D6AD55] text-black text-[11px] font-bold py-1.5">Elegir del teléfono</button>
                    <button type="button" onClick={() => void setSoundMode('marimba').then(setSoundPref)}
                      className="rounded-lg border border-white/15 text-white/70 text-[11px] font-semibold px-2 py-1.5">Marimba</button>
                    <button type="button" onClick={() => void setSoundMode('system').then(setSoundPref)}
                      className="rounded-lg border border-white/15 text-white/70 text-[11px] font-semibold px-2 py-1.5">Sistema</button>
                    <button type="button" onClick={() => void setSoundMode('silent').then(setSoundPref)}
                      className="rounded-lg border border-white/15 text-white/70 text-[11px] font-semibold px-2 py-1.5">Silencio</button>
                  </div>
                  {soundError && <p className="text-[11px] text-rose-300 mt-1.5">No se guardó el sonido. Instala la APK más nueva e inténtalo otra vez.</p>}
                </div>
              )}
              <div className="flex items-center justify-between text-white/75">
                <span>Densidad</span>
                <div className="flex gap-1.5">
                  {(['compact','normal'] as Density[]).map(d => (
                    <button key={d} type="button" onClick={() => setDensity(applyDensity(d))}
                      className={density===d ? 'rounded-lg bg-[#D6AD55] text-black text-[11px] font-bold px-2.5 py-1.5' : 'rounded-lg border border-white/15 text-white/70 text-[11px] font-semibold px-2.5 py-1.5'}>
                      {d==='compact' ? 'Compacta' : 'Normal'}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center justify-between text-white/75 cursor-pointer">
                <span>Vibración</span>
                <input
                  type="checkbox"
                  checked={preferences.vibration}
                  onChange={(e) => updatePreference('vibration', e.target.checked)}
                  className="accent-[#D6AD55] w-4 h-4"
                />
              </label>
            </div>
          )}

          {/* Notifications List */}
          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin space-y-1 p-2">
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <span className="flex items-center justify-center w-11 h-11 rounded-full border border-[#D6AD55]/20 bg-[#D6AD55]/[0.06]">
                  <Bell className="w-5 h-5 text-[#D6AD55]/70" />
                </span>
                <p className="text-sm font-semibold text-white/70 mt-3">Sin notificaciones</p>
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

          <div className="px-3.5 py-2 border-t border-white/[0.06] flex items-center justify-between">
            <span className="text-[10px] text-white/35 font-medium">DotaScope v{APP_VERSION}</span>
            {isNativeApp && ota.state === 'downloading' && (
              <span className="text-[10px] text-[#D6AD55]">Actualizando…</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationPanel;
