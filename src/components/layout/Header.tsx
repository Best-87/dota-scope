import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Search, User, X, Download, Clock, RefreshCcw } from 'lucide-react';
import { usePlayerContext } from '../../context/PlayerContext';
import { parsePlayerId } from '../../utils/steamId';
import { usePwaUpdate } from '../../hooks/usePwaUpdate';
import { NotificationPanel } from '../notifications/NotificationPanel';
import InstallAppButton from '../common/InstallAppButton';
import DeleteProfileButton from '../profile/DeleteProfileButton';
import { Capacitor } from '@capacitor/core';
import { onOtaStatus, applyOtaUpdate, type OtaStatus } from '../../native/ota';
import { getRankMedalIcons, getRankName } from '../../utils/formatting';

export const Header: React.FC = () => {
  const navigate = useNavigate();
  const { player, accountId, setAccountId, playerHistory, removeProfile } = usePlayerContext();
  const { isUpdateAvailable, updateApp, dismissUpdate, isUpdating } = usePwaUpdate();
  const [searchInput, setSearchInput] = useState('');
  // Search lives behind the person-search icon button (mobile and desktop)
  // and expands into a panel under the header, instead of a permanent row.
  const [searchOpen, setSearchOpen] = useState(false);
  const [removedName, setRemovedName] = useState<string | null>(null);
  const [ota, setOta] = useState<OtaStatus | null>(null);
  useEffect(() => onOtaStatus(setOta), []);
  const otaAvailable = ota?.state === 'available' ? ota : null;
  const otaDownloading = ota?.state === 'downloading';
  const headerRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const location = useLocation();
  const isNative = Capacitor.isNativePlatform();
  const rankName = getRankName(player?.rank_tier ?? null);
  const rankMedal = getRankMedalIcons(player?.rank_tier ?? null);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  // Navigating (e.g. selecting a result) collapses the search panel.
  useEffect(() => {
    setSearchOpen(false);
  }, [location.pathname, location.search]);

  // Close the search panel on outside click / Escape.
  useEffect(() => {
    if (!searchOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSearchOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [searchOpen]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchInput.trim();
    if (!query) return;

    const parsedId = parsePlayerId(query);
    if (parsedId && !isNaN(Number(parsedId))) {
      const numId = Number(parsedId);
      setAccountId(numId);
      navigate(`/profile/${numId}`);
    } else {
      navigate(`/search?q=${encodeURIComponent(query)}`);
    }
    setSearchInput('');
    setSearchOpen(false);
  };

  const handleSelectHistory = (id: number) => {
    setAccountId(id);
    setSearchOpen(false);
    navigate(`/profile/${id}`);
  };


  // History entries excluding current player
  const otherHistory = playerHistory.filter((h) => h.accountId !== accountId);

  return (
    <header ref={headerRef} className="sticky top-0 z-30 bg-[#0B0A08] border-b border-[#D6AD55]/22 px-2.5 lg:px-6 py-1.5 lg:py-2 transition-all shadow-lg shadow-black/50">
      <div className={`${isNative ? 'max-w-[1500px] mx-auto' : 'max-w-none'} flex flex-wrap items-center justify-between gap-x-2 gap-y-2 sm:gap-4`}>
        {/* Brand / Logo - High Polish Gaming Logo */}
        <Link
          to={accountId ? `/profile/${accountId}` : '/search'}
          className="flex lg:hidden items-center gap-2 group flex-shrink-0"
        >
          <div className="relative">
            <div className="absolute -inset-1 bg-gradient-to-r from-red-600 to-amber-500 rounded-xl blur opacity-30 group-hover:opacity-60 transition duration-300" />
            <img
              src="./icons/icon.svg"
              alt="DotaScope"
              className="relative w-7 h-7 lg:w-8 lg:h-8 rounded-lg border border-white/10 shadow-lg group-hover:scale-105 transition-transform"
            />
          </div>
          <div className="flex flex-col">
            <span className="font-extrabold text-sm lg:text-base tracking-wider text-white flex items-center gap-1 leading-none font-sans">
              DOTA<span className="bg-gradient-to-r from-red-500 via-amber-500 to-amber-400 bg-clip-text text-transparent">SCOPE</span>
            </span>
            <span className="text-[9.5px] font-bold text-amber-500/80 tracking-[0.2em] uppercase font-mono mt-0.5 flex items-center gap-1">
              PRO ANALYTICS
            </span>
          </div>
        </Link>

        {/* Search panel — expandable at every width, toggled by the
            person-search icon button (no permanent bar / player chip). */}
        {(<form
          onSubmit={handleSearch}
          {...(searchOpen ? { 'data-swipe-block-open': true } : {})}
          className={`${searchOpen ? 'flex' : 'hidden'} flex-col gap-2 order-3 basis-full min-w-0`}
        >
          <div className="flex gap-2">
          <div className="relative group flex-1 min-w-0">
            <input
              ref={searchInputRef}
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearchOpen(false);
              }}
              placeholder="Buscar Steam ID o Nombre de Pro Player..."
              className="w-full df-input pl-9 pr-4 py-2 text-xs sm:text-sm transition-all shadow-inner"
            />
            <Search className="w-4 h-4 text-slate-400 group-focus-within:text-amber-400 absolute left-3 top-2.5 pointer-events-none transition-colors" />
          </div>
          <button
            type="submit"
            className="df-btn-gold flex items-center justify-center gap-2 px-4 lg:px-6 py-2.5 text-[13px] font-black uppercase tracking-wide whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            Buscar / Cambiar jugador
          </button>
          </div>
          {otherHistory.length > 0 && (
            <div className="rounded-xl border border-[#D6AD55]/25 bg-[#14100C] overflow-hidden lg:max-w-xl">
              <div className="px-3.5 py-2 border-b border-white/[0.08] flex items-center gap-1.5 text-[11px] text-amber-400/90 font-bold uppercase tracking-wider">
                <Clock className="w-3.5 h-3.5" />
                Historial reciente
              </div>
              {removedName && (
                <div className="px-3.5 py-2 text-[11px] font-bold text-rose-300 bg-rose-500/10 border-b border-white/[0.08]" role="status">
                  Perfil {removedName} eliminado de este dispositivo.
                </div>
              )}
              {otherHistory.map((entry) => (
                <div
                  key={entry.accountId}
                  className="w-full flex items-center gap-1 pr-1.5 hover:bg-white/[0.06] transition min-h-[44px]"
                >
                <button
                  type="button"
                  onClick={() => handleSelectHistory(entry.accountId)}
                  className="flex-1 min-w-0 flex items-center gap-3 px-3.5 py-2.5 transition text-left min-h-[44px]"
                >
                  {entry.avatarfull ? (
                    <img
                      src={entry.avatarfull}
                      alt={entry.personaname}
                      className="w-8 h-8 rounded-lg object-cover border border-white/10 flex-shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-slate-500 flex-shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-slate-200 truncate">{entry.personaname}</div>
                    <div className="text-[10px] text-slate-500 font-mono">ID: {entry.accountId}</div>
                  </div>
                </button>
                <DeleteProfileButton
                  personaname={entry.personaname}
                  onConfirm={() => {
                    removeProfile(entry.accountId);
                    setRemovedName(entry.personaname);
                  }}
                />
                </div>
              ))}
            </div>
          )}
        </form>)}

        {/* Player Profile / Status & Actions */}
        <div className="flex items-center gap-2 lg:gap-3 flex-shrink-0 ml-auto">
          {/* Actualizar siempre a la vista cuando hay versión nueva */}
          {(otaAvailable || otaDownloading) && (
            <button
              type="button"
              onClick={() => void applyOtaUpdate()}
              disabled={otaDownloading}
              title={otaAvailable ? `Actualizar a v${otaAvailable.latest.appVersion || otaAvailable.version}` : 'Actualizando…'}
              aria-label="Actualizar DotaScope"
              className="flex h-[42px] items-center gap-1.5 rounded-full border border-white/40 bg-gradient-to-b from-[#f0d48a] to-[#d6ad55] px-3 text-[11px] font-black text-[#1a1408] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] transition disabled:opacity-60"
            >
              <RefreshCcw className={`w-3.5 h-3.5 ${otaDownloading ? 'animate-spin' : ''}`} />
              {otaDownloading ? 'Actualizando…' : `Actualizar${otaAvailable?.latest.appVersion ? ` v${otaAvailable.latest.appVersion}` : ''}`}
            </button>
          )}

          {/* Notification Bell */}
          <NotificationPanel />

          {/* PWA Update Button */}
          {isUpdateAvailable && !isNative && (
            <span className="flex items-center gap-1.5">
              <button
                onClick={updateApp}
                disabled={isUpdating}
                className="flex h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#D6AD55]/60 bg-[#D6AD55] px-3 text-xs font-black text-black transition disabled:opacity-60"
                title="Nueva versión disponible: actualizar ahora" aria-label="Actualizar ahora"
              >
                <RefreshCcw className={`w-4 h-4 ${isUpdating ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{isUpdating ? 'Actualizando…' : 'Actualizar'}</span>
              </button>
              <button
                onClick={dismissUpdate}
                disabled={isUpdating}
                className="flex h-[42px] items-center justify-center rounded-xl border border-white/15 px-2.5 text-xs font-semibold text-white/70 transition disabled:opacity-60"
                title="Posponer la actualización" aria-label="Más tarde"
              >
                Más tarde
              </button>
            </span>
          )}

          <InstallAppButton compact />

          {isNative ? (
                    <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label={searchOpen ? 'Cerrar búsqueda' : `Buscar / cambiar jugador (perfil actual: ${player?.profile?.personaname || accountId || 'ninguno'})`}
            aria-expanded={searchOpen}
            title={player?.profile?.personaname ? `Perfil actual: ${player.profile.personaname} · Buscar / cambiar jugador` : 'Buscar / cambiar jugador'}
            className={`relative flex items-center justify-center w-[42px] h-[42px] rounded-xl border transition overflow-visible ${
              searchOpen
                ? 'bg-[#D6AD55]/20 border-[#D6AD55]/70 text-[#ECCA7D]'
                : 'bg-[#171310] border-[#D6AD55]/35 text-slate-300 hover:text-amber-300 hover:border-[#D6AD55]/65'
            }`}
          >
            {searchOpen ? (
              <X className="w-5 h-5" />
            ) : player?.profile?.avatarfull ? (
              <>
                <img src={player.profile.avatarfull} alt={player.profile.personaname || 'Perfil actual'} className="w-full h-full rounded-[10px] object-cover ring-1 ring-white/25" />
                <span className="absolute -bottom-1 -right-1 flex items-center justify-center w-[18px] h-[18px] rounded-full bg-[#D6AD55] text-slate-950 border border-[#0B0A08]">
                  <Search className="w-3 h-3" strokeWidth={3} />
                </span>
              </>
            ) : (
              <Search className="w-5 h-5" />
            )}
          </button>
          ) : (
            <>
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label={searchOpen ? 'Cerrar búsqueda' : 'Buscar / cambiar jugador'}
              aria-expanded={searchOpen}
              title="Buscar / cambiar jugador"
              className={`flex items-center justify-center w-[42px] h-[42px] rounded-xl border transition flex-shrink-0 ${
                searchOpen
                  ? 'bg-[#D6AD55]/20 border-[#D6AD55]/70 text-[#ECCA7D]'
                  : 'bg-[#171310] border-[#D6AD55]/35 text-slate-300 hover:text-amber-300 hover:border-[#D6AD55]/65'
              }`}
            >
              {searchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
            </button>
            <Link
              to={accountId ? `/profile/${accountId}` : '/search'}
              aria-label={`Perfil actual: ${player?.profile?.personaname || accountId || 'ninguno'}, rango ${rankName}`}
              title={player?.profile?.personaname ? `Perfil actual: ${player.profile.personaname} · ${rankName}` : `Perfil actual · ${rankName}`}
              className="flex items-center gap-2 h-[42px] max-w-[230px] rounded-xl border border-[#D6AD55]/35 bg-[#171310] px-1.5 pr-3 text-slate-200 hover:border-[#D6AD55]/65 transition"
            >
              {player?.profile?.avatarfull ? (
                <img src={player.profile.avatarfull} alt={player.profile.personaname || 'Perfil actual'} className="w-8 h-8 rounded-[9px] object-cover flex-shrink-0 ring-1 ring-white/25" />
              ) : (
                <span className="flex items-center justify-center w-8 h-8 rounded-[9px] bg-[#D6AD55]/15 text-[#ECCA7D] flex-shrink-0"><User className="w-4 h-4" /></span>
              )}
              <span className="hidden sm:flex min-w-0 flex-col leading-tight">
                <span className="text-xs font-bold truncate">{player?.profile?.personaname || accountId || 'Sin perfil'}</span>
                <span className="text-[10px] font-extrabold text-[#D6AD55] truncate">{rankName}</span>
              </span>
              <span className="relative ml-auto flex items-center justify-center w-8 h-8 flex-shrink-0" title={rankName} aria-label={`Rango: ${rankName}`}>
                <img src={rankMedal.iconUrl} alt="" aria-hidden="true" className="w-8 h-8 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]" />
                {rankMedal.starUrl && <img src={rankMedal.starUrl} alt="" aria-hidden="true" className="absolute inset-0 m-auto w-8 h-8 object-contain pointer-events-none" />}
              </span>
            </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
