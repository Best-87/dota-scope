import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { usePlayerContext } from '../../context/PlayerContext';
import { Bell, BellRing, ChevronLeft, CheckCheck, Trash2, Settings2, X } from 'lucide-react';
import {
  resolveNotificationRoute,
  usePushNotifications,
  type DotaNotification,
} from '../../hooks/usePushNotifications';
import { getOtaStatus, onOtaStatus, checkForOtaUpdate, type OtaStatus } from '../../native/ota';
import { APP_VERSION } from '../../version';
import { applyDensity, getDensity, type Density } from '../../utils/density';
import { loadSoundPreference, pickPhoneSound, restoreSoundPreference, setSoundMode, type SoundPreference } from '../../native/soundPreference';
import HERO_NAME_MAP from '../../utils/heroMap.json';
import { useOverlayBack } from '../../hooks/useOverlayBack';
import { applyOtaUpdate } from '../../native/ota';
import { Download } from 'lucide-react';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function notifIcon(n: DotaNotification): string {
  const t = n.tag ?? '';
  if (t.includes('new_match')) return '⚔️';
  if (t.includes('parsed')) return '🔬';
  if (t.includes('parse_requested')) return '⏳';
  if (t.includes('update')) return '✨';
  if (t.includes('rank_change')) return '🏅';
  if (t.includes('daily_recommendation')) return '🎯';
  return '🔔';
}

/** Tiempo relativo corto estilo iFood: 5min · 2h · 6d */
function shortTimeAgo(timestamp: number): string {
  const ms = timestamp < 1e11 ? timestamp * 1000 : timestamp;
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return 'ahora';
  if (s < 3600) return `${Math.floor(s / 60)}min`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

const HERO_KEY_EXCEPTIONS: Record<string, string> = {
  'Shadow Fiend': 'nevermore', 'Windranger': 'windrunner', 'Zeus': 'zuus',
  'Necrophos': 'necrolyte', 'Queen of Pain': 'queenofpain', 'Wraith King': 'skeleton_king',
  'Clockwerk': 'rattletrap', "Nature's Prophet": 'furion', 'Lifestealer': 'life_stealer',
  'Outworld Destroyer': 'obsidian_destroyer', 'Treant Protector': 'treant',
  'Io': 'wisp', 'Centaur Warrunner': 'centaur', 'Magnus': 'magnataur',
  'Timbersaw': 'shredder', 'Underlord': 'abyssal_underlord', 'Vengeful Spirit': 'vengefulspirit',
};

/** Imagen del héroe mencionado en la notificación, si se puede identificar. */
function heroImageFor(n: DotaNotification): string | null {
  const text = `${n.title} ${n.body}`;
  for (const name of Object.values(HERO_NAME_MAP as Record<string, string>)) {
    if (text.includes(name)) {
      const key = HERO_KEY_EXCEPTIONS[name] ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      return `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/${key}.png`;
    }
  }
  return null;
}

// ─── Toggle estilo iFood, dorado DotaScope ────────────────────────────────────

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative h-[22px] w-[40px] shrink-0 rounded-full border transition-all duration-200 ${checked ? 'bg-[#D6AD55]/90 border-[#ECCA7D]/60 shadow-[0_0_10px_rgba(214,173,85,0.25)]' : 'bg-white/[0.08] border-white/15'}`}
  >
    <span className={`absolute top-[2px] h-4 w-4 rounded-full shadow transition-all duration-200 ${checked ? 'left-[21px] bg-[#171208]' : 'left-[3px] bg-white/70'}`} />
  </button>
);

const PrefRow: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-2.5 min-h-[40px]">
    <span className="text-sm text-white/85 leading-snug">{label}</span>
    <Toggle checked={checked} onChange={onChange} label={label} />
  </div>
);

const Section: React.FC<{ title: string; desc?: string; children: React.ReactNode }> = ({ title, desc, children }) => (
  <section className="mx-3 mt-3 rounded-3xl border border-white/10 bg-white/[0.04] px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
    <h3 className="text-[14px] font-bold text-white tracking-wide">{title}</h3>
    {desc && <p className="mt-1 text-sm leading-relaxed text-white/50">{desc}</p>}
    <div className="mt-1 divide-y divide-white/[0.05]">{children}</div>
  </section>
);

// ─── NotificationItem: fila estilo iFood ──────────────────────────────────────

const NotificationItem: React.FC<{
  notif: DotaNotification;
  onClick: () => void;
  onRemove: () => void;
}> = ({ notif, onClick, onRemove }) => {
  const img = heroImageFor(notif);
  const [imgOk, setImgOk] = useState(true);
  return (
    <div
      onClick={onClick}
      className={`group relative flex cursor-pointer items-start gap-3 overflow-hidden rounded-3xl border px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition active:scale-[0.99] ${
        notif.read ? 'border-white/10 bg-white/[0.04]' : 'border-[#D6AD55]/35 bg-[#D6AD55]/[0.08]'
      }`}
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black text-xl">
        {img && imgOk ? (
          <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" onError={() => setImgOk(false)} />
        ) : (
          notifIcon(notif)
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-[13.5px] leading-snug ${notif.read ? 'font-semibold text-white/75' : 'font-bold text-white'}`}>
          {notif.title}
        </p>
        <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-relaxed text-white/55">{notif.body}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-[13px] text-white/45">{shortTimeAgo(notif.timestamp)}</span>
        {!notif.read && <span className="h-2 w-2 rounded-full bg-[#D6AD55]" />}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          title="Eliminar notificación"
          aria-label="Eliminar notificación"
          className="rounded p-1 text-white/35 transition hover:bg-white/[0.06] hover:text-rose-300 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

// ─── NotificationPanel: pantalla completa estilo iFood ────────────────────────

export const NotificationPanel: React.FC = () => {
  const navigate = useNavigate();
  const { setAccountId } = usePlayerContext();
  const {
    permission, preferences, notifications, unreadCount, isNativeApp,
    updatePreference, requestPermission, markRead, markAllRead, removeNotification, clearAll,
  } = usePushNotifications();

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'list' | 'settings'>('list');
  const [density, setDensity] = useState<Density>(() => getDensity());
  const [ota, setOta] = useState<OtaStatus>(getOtaStatus());
  const [soundPref, setSoundPref] = useState<SoundPreference>(() => loadSoundPreference());
  const [soundError, setSoundError] = useState(false);
  useEffect(() => onOtaStatus(setOta), []);
  useEffect(() => { if (open) void restoreSoundPreference().then(setSoundPref); }, [open]);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', handler); document.removeEventListener('keydown', esc); };
  }, [open]);

  const handleNotifClick = (notif: DotaNotification) => {
    markRead(notif.id);
    const route = resolveNotificationRoute(notif);
    if (route) {
      setOpen(false);
      if ((notif.tag ?? '').startsWith('ota_update_')) {
        void checkForOtaUpdate(true);
        navigate(route);
        try { window.dispatchEvent(new Event('dotascope-open-mas-changes')); } catch {}
      } else {
        // Navegación directa aplicando la cuenta del aviso (p. ej. partida
        // de un amigo). La ruta pendiente queda solo para el arranque en
        // frío: la indirección por evento perdía el tap.
        const acct = Number((notif.data as any)?.accountId ?? notif.accountId);
        if (Number.isFinite(acct) && acct > 0) setAccountId(acct);
        navigate(route);
      }
    }
  };

  const close = () => { setOpen(false); setView('list'); };
  // Atrás de Android: de ajustes vuelve a la lista; de la lista cierra el panel.
  useOverlayBack(open, () => { if (view === 'settings') setView('list'); else close(); });

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        className="relative flex h-[42px] w-[42px] items-center justify-center rounded-full border border-white/15 bg-black/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition hover:border-[#D6AD55]/65"
        title="Notificaciones"
        aria-label="Notificaciones"
        aria-expanded={open}
      >
        {unreadCount > 0 ? (
          <BellRing className="h-[18px] w-[18px] text-[#D6AD55]" />
        ) : (
          <Bell className="h-[18px] w-[18px] text-white/60" />
        )}
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold leading-none text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && createPortal(
        <div ref={panelRef} role="dialog" aria-modal="true" aria-label="Notificaciones" className="fixed inset-0 z-[80] flex flex-col bg-black sm:inset-auto sm:right-4 lg:right-6 sm:top-[64px] sm:h-[min(82dvh,720px)] sm:w-[430px] lg:w-[460px] sm:overflow-hidden sm:rounded-[28px] sm:border sm:border-white/15 sm:bg-black/85 sm:backdrop-blur-md sm:shadow-2xl sm:shadow-black/70">
          {/* Cabecera estilo iFood: atrás + título centrado */}
          <div className="relative flex items-center justify-center border-b border-white/10 bg-black/70 px-4 py-3 backdrop-blur-md">
            <button
              type="button"
              onClick={() => (view === 'settings' ? setView('list') : close())}
              aria-label="Volver"
              className="absolute left-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-[#ECCA7D] transition"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <h2 className="text-[16px] font-bold tracking-tight text-white">
              {view === 'settings' ? 'Gestionar notificaciones' : 'Notificaciones'}
            </h2>
            <div className="absolute right-3 flex items-center gap-1">
              {view === 'list' && unreadCount > 0 && (
                <button type="button" onClick={markAllRead} title="Marcar todas como leídas" aria-label="Marcar todas como leídas"
                  className="rounded-lg p-1.5 text-white/45 transition hover:bg-white/[0.05] hover:text-[#D6AD55]">
                  <CheckCheck className="h-5 w-5" />
                </button>
              )}
              {view === 'list' && notifications.length > 0 && (
                <button type="button" onClick={clearAll} title="Borrar todas" aria-label="Borrar todas"
                  className="rounded-lg p-1.5 text-white/45 transition hover:bg-white/[0.05] hover:text-rose-300">
                  <Trash2 className="h-5 w-5" />
                </button>
              )}
              {view === 'list' && (
                <button type="button" onClick={() => setView('settings')} title="Gestionar notificaciones" aria-label="Gestionar notificaciones"
                  className="rounded-lg p-1.5 text-white/45 transition hover:bg-white/[0.05] hover:text-[#D6AD55]">
                  <Settings2 className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            {view === 'settings' ? (
              <>
                <Section title="Comunicaciones de partidas" desc={isNativeApp ? "Avisos de tus partidas y de los perfiles que sigues, también con la app cerrada." : "Avisos de tus partidas y de los perfiles que sigues, con DotaScope abierto en el navegador."}>
                  <PrefRow label="Partidas nuevas" checked={preferences.newMatches} onChange={(v) => updatePreference('newMatches', v)} />
                  <PrefRow label="Análisis listos" checked={preferences.parsedReplays} onChange={(v) => updatePreference('parsedReplays', v)} />
                  <PrefRow label="Cambios de rango" checked={preferences.rankChanges} onChange={(v) => updatePreference('rankChanges', v)} />
                </Section>
                <Section title="Recomendaciones y novedades" desc="Un aviso al día, solo si hay algo útil: héroe caliente o racha a evitar.">
                  <PrefRow label="Recomendación diaria" checked={preferences.dailyRecommendation} onChange={(v) => updatePreference('dailyRecommendation', v)} />
                  {preferences.dailyRecommendation && (
                    <div className="flex items-center justify-between gap-3 py-3">
                      <span className="text-[15px] text-white/90">Hora del aviso</span>
                      <input type="time" value={preferences.dailyRecommendationTime}
                        onChange={(e) => e.target.value && updatePreference('dailyRecommendationTime', e.target.value)}
                        className="rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-sm text-white/85 [color-scheme:dark]" />
                    </div>
                  )}
                  <PrefRow label="Actualizaciones y metas" checked={preferences.systemUpdates} onChange={(v) => updatePreference('systemUpdates', v)} />
                </Section>
                <Section title="Sonido y apariencia">
                  <PrefRow label="Sonido" checked={preferences.sound} onChange={(v) => updatePreference('sound', v)} />
                  {isNativeApp && <PrefRow label="Vibración" checked={preferences.vibration} onChange={(v) => updatePreference('vibration', v)} />}
                  {!isNativeApp && (
                    <div className="py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[15px] text-white/90">Sonido de aviso</span>
                        <span className="text-sm text-[#D6AD55]">{soundPref.mode === 'silent' ? 'Silencio' : soundPref.mode === 'system' ? 'Del sistema' : 'Marimba DotaScope'}</span>
                      </div>
                      <div className="mt-3 flex gap-1.5">
                        <button type="button" onClick={() => void setSoundMode('marimba').then(setSoundPref)}
                          className="flex-1 rounded-lg bg-[#D6AD55] py-2 text-[13px] font-bold text-black">Marimba</button>
                        <button type="button" onClick={() => void setSoundMode('system').then(setSoundPref)}
                          className="rounded-lg border border-white/15 px-2.5 py-2 text-[13px] font-semibold text-white/70">Sistema</button>
                        <button type="button" onClick={() => void setSoundMode('silent').then(setSoundPref)}
                          className="rounded-lg border border-white/15 px-2.5 py-2 text-[13px] font-semibold text-white/70">Silencio</button>
                        <button type="button" onClick={() => { void import('../../utils/notificationSound').then((m) => m.playNotificationSound(true)); }}
                          className="rounded-lg border border-[#D6AD55]/40 px-2.5 py-2 text-[13px] font-semibold text-[#ECCA7D]">Probar</button>
                      </div>
                    </div>
                  )}
                  {isNativeApp && (
                    <div className="py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[15px] text-white/90">Sonido de aviso</span>
                        <span className="max-w-[170px] truncate text-sm text-[#D6AD55]">
                          {soundPref.mode === 'custom' ? soundPref.title : soundPref.mode === 'system' ? 'Del sistema' : soundPref.mode === 'silent' ? 'Silencio' : 'Marimba DotaScope'}
                        </span>
                      </div>
                      <div className="mt-3 flex gap-1.5">
                        <button type="button" onClick={() => void pickPhoneSound().then((r) => { setSoundError(!r); if (r) setSoundPref(r); })}
                          className="flex-1 rounded-lg bg-[#D6AD55] py-2 text-[13px] font-bold text-black">Elegir del teléfono</button>
                        <button type="button" onClick={() => void setSoundMode('marimba').then(setSoundPref)}
                          className="rounded-lg border border-white/15 px-2.5 py-2 text-[13px] font-semibold text-white/70">Marimba</button>
                        <button type="button" onClick={() => void setSoundMode('system').then(setSoundPref)}
                          className="rounded-lg border border-white/15 px-2.5 py-2 text-[13px] font-semibold text-white/70">Sistema</button>
                        <button type="button" onClick={() => void setSoundMode('silent').then(setSoundPref)}
                          className="rounded-lg border border-white/15 px-2.5 py-2 text-[13px] font-semibold text-white/70">Silencio</button>
                      </div>
                      {soundError && <p className="mt-2 text-[13px] text-rose-300">No se guardó el sonido. Instala la APK más nueva e inténtalo otra vez.</p>}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 py-3">
                    <span className="text-[15px] text-white/90">Densidad</span>
                    <div className="flex gap-1.5">
                      {(['compact', 'normal'] as Density[]).map((d) => (
                        <button key={d} type="button" onClick={() => setDensity(applyDensity(d))}
                          className={density === d
                            ? 'rounded-lg bg-[#D6AD55] px-3 py-2 text-[13px] font-bold text-black'
                            : 'rounded-lg border border-white/15 px-3 py-2 text-[13px] font-semibold text-white/70'}>
                          {d === 'compact' ? 'Compacta' : 'Normal'}
                        </button>
                      ))}
                    </div>
                  </div>
                </Section>
                <p className="px-5 py-4 text-center text-xs text-white/35">DotaScope v{APP_VERSION}</p>
              </>
            ) : (
              <>
                {(ota.state === 'available' || ota.state === 'downloading') && (
                  <div className="mx-3 mt-3 rounded-3xl border border-[#D6AD55]/40 bg-[#D6AD55]/[0.08] px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]">
                    <p className="text-[13.5px] font-bold text-white">✨ Actualización disponible{ota.state === 'available' && ota.latest.appVersion ? ` · v${ota.latest.appVersion}` : ''}</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-white/55">Estás en la v{APP_VERSION}. Actualiza cuando quieras; no se aplica sola.</p>
                    <button type="button" onClick={() => void applyOtaUpdate()} disabled={ota.state === 'downloading'}
                      className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-full border border-white/40 bg-gradient-to-b from-[#f0d48a] to-[#d6ad55] py-2.5 text-[13px] font-black text-[#1a1408] disabled:opacity-60">
                      <Download className="h-4 w-4" /> {ota.state === 'downloading' ? 'Actualizando…' : 'Actualizar ahora'}
                    </button>
                  </div>
                )}

                {(permission === 'default' || permission === 'denied') && (
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3.5">
                    <span className="text-sm text-white/65">
                      {permission === 'default' ? (isNativeApp ? 'Activa los avisos de tus partidas' : 'Activa los avisos de Windows') : (isNativeApp ? 'Avisos bloqueados en ajustes' : 'Avisos de Windows bloqueados en el navegador')}
                    </span>
                    {permission === 'default' && (
                      <button type="button" onClick={requestPermission}
                        className="shrink-0 rounded-lg bg-[#D6AD55] px-3 py-1.5 text-[13px] font-bold text-black">Activar</button>
                    )}
                  </div>
                )}

                {notifications.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[#D6AD55]/20 bg-[#D6AD55]/[0.06]">
                      <Bell className="h-6 w-6 text-[#D6AD55]/70" />
                    </span>
                    <p className="mt-4 text-[15px] font-semibold text-white/70">Sin notificaciones</p>
                  </div>
                ) : (
                  <div className="space-y-2 px-3 py-3">
                    {notifications.map((n) => (
                      <NotificationItem key={n.id} notif={n}
                        onClick={() => handleNotifClick(n)}
                        onRemove={() => removeNotification(n.id)} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.07] px-5 py-2.5">
            <span className="text-xs font-medium text-white/35">DotaScope v{APP_VERSION}</span>
            {isNativeApp && ota.state === 'downloading' && <span className="text-xs text-[#D6AD55]">Actualizando…</span>}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default NotificationPanel;
