import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Search, User, UserSearch, X, RefreshCw, Download, Clock, ChevronDown, RefreshCcw, Sparkles } from 'lucide-react';
import { usePlayerContext } from '../../context/PlayerContext';
import { parsePlayerId } from '../../utils/steamId';
import { getRankName } from '../../utils/formatting';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { usePwaUpdate } from '../../hooks/usePwaUpdate';
import { NotificationPanel } from '../notifications/NotificationPanel';

export const Header: React.FC = () => {
  const navigate = useNavigate();
  const { player, accountId, loading, setAccountId, refetchPlayer, playerHistory } = usePlayerContext();
  const { isInstallable, installApp } = usePwaInstall();
  const { isUpdateAvailable, updateApp, isUpdating } = usePwaUpdate();
  const [searchInput, setSearchInput] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  // Mobile (<lg): search lives behind the person-search icon button and
  // expands into a panel under the header, instead of a permanent row.
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const historyRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const location = useLocation();

  useEffect(() => {
    if (mobileSearchOpen) searchInputRef.current?.focus();
  }, [mobileSearchOpen]);

  // Navigating (e.g. selecting a result) collapses the mobile search panel.
  useEffect(() => {
    setMobileSearchOpen(false);
  }, [location.pathname]);

  // Close history dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (historyRef.current && !historyRef.current.contains(e.target as Node)) {
        setHistoryOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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
    setMobileSearchOpen(false);
  };

  const handleSelectHistory = (id: number) => {
    setAccountId(id);
    setHistoryOpen(false);
    setMobileSearchOpen(false);
    navigate(`/profile/${id}`);
  };

  const rankName = player?.rank_tier ? getRankName(player.rank_tier) : null;
  const personaname = player?.profile?.personaname || player?.personaname;
  const avatar = player?.profile?.avatarfull || player?.avatarfull;

  // History entries excluding current player
  const otherHistory = playerHistory.filter((h) => h.accountId !== accountId);

  return (
    <header className="sticky top-0 z-30 bg-[#0B0A08]/94 backdrop-blur-xl border-b border-[#D6AD55]/22 px-3 lg:px-7 py-2 lg:py-3 transition-all shadow-lg shadow-black/50">
      <div className="max-w-[1500px] mx-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-2 sm:gap-4">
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
              className="relative w-8 h-8 rounded-lg border border-white/10 shadow-lg group-hover:scale-105 transition-transform"
            />
          </div>
          <div className="flex flex-col">
            <span className="font-extrabold text-base tracking-wider text-white flex items-center gap-1 leading-none font-sans">
              DOTA<span className="bg-gradient-to-r from-red-500 via-amber-500 to-amber-400 bg-clip-text text-transparent">SCOPE</span>
            </span>
            <span className="text-[9.5px] font-bold text-amber-500/80 tracking-[0.2em] uppercase font-mono mt-0.5 flex items-center gap-1">
              PRO ANALYTICS
            </span>
          </div>
        </Link>

        {/* Global Search Bar — permanent on desktop; on mobile it is the
            expandable panel toggled by the person-search icon button. */}
        <form
          onSubmit={handleSearch}
          {...(mobileSearchOpen ? { 'data-swipe-block-open': true } : {})}
          className={`${mobileSearchOpen ? 'flex' : 'hidden'} lg:flex flex-col gap-2 order-3 basis-full lg:order-none lg:basis-auto lg:flex-1 min-w-0 lg:max-w-lg`}
        >
          <div className="relative group">
            <input
              ref={searchInputRef}
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setMobileSearchOpen(false);
              }}
              placeholder="Buscar Steam ID o Nombre de Pro Player..."
              className="w-full df-input pl-9 pr-4 py-2 text-xs sm:text-sm transition-all shadow-inner"
            />
            <Search className="w-4 h-4 text-slate-400 group-focus-within:text-amber-400 absolute left-3 top-2.5 pointer-events-none transition-colors" />
          </div>
          {/* Mobile expanded panel: full-width submit + recent players
              (the history that used to live in the header player chip). */}
          <button
            type="submit"
            className="lg:hidden w-full df-btn-gold flex items-center justify-center gap-2 py-2.5 text-[13px] font-black uppercase tracking-wide"
          >
            <UserSearch className="w-4 h-4" />
            Buscar / Cambiar jugador
          </button>
          {otherHistory.length > 0 && (
            <div className="lg:hidden rounded-xl border border-[#D6AD55]/25 bg-[#14100C] overflow-hidden">
              <div className="px-3.5 py-2 border-b border-white/[0.08] flex items-center gap-1.5 text-[11px] text-amber-400/90 font-bold uppercase tracking-wider">
                <Clock className="w-3.5 h-3.5" />
                Historial reciente
              </div>
              {otherHistory.map((entry) => (
                <button
                  key={entry.accountId}
                  type="button"
                  onClick={() => handleSelectHistory(entry.accountId)}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/[0.06] transition text-left min-h-[44px]"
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
              ))}
            </div>
          )}
        </form>

        {/* Player Profile / Status & Actions */}
        <div className="flex items-center gap-2 lg:gap-3 flex-shrink-0">
          {/* Notification Bell */}
          <NotificationPanel />

          {/* PWA Update Button */}
          {isUpdateAvailable && (
            <button
              onClick={updateApp}
              disabled={isUpdating}
              className="flex items-center justify-center gap-1.5 w-[42px] h-[42px] lg:w-auto lg:h-auto lg:px-3 lg:py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition shadow-sm animate-pulse"
              title="Nueva versión disponible"
            >
              <RefreshCcw className={`w-3.5 h-3.5 ${isUpdating ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">{isUpdating ? 'Actualizando...' : 'Actualizar App'}</span>
            </button>
          )}

          {/* PWA Install Button */}
          {isInstallable && !isUpdateAvailable && (
            <button
              onClick={installApp}
              className="flex items-center justify-center gap-1.5 w-[42px] h-[42px] lg:w-auto lg:h-auto lg:px-3 lg:py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold transition shadow-sm"
              title="Instalar DotaScope"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Instalar</span>
            </button>
          )}

          {/* Mobile search / change-player toggle (example: person-search
              icon that becomes an X while the panel is expanded) */}
          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            aria-label={mobileSearchOpen ? 'Cerrar búsqueda' : 'Buscar / cambiar jugador'}
            aria-expanded={mobileSearchOpen}
            title="Buscar / cambiar jugador"
            className={`lg:hidden flex items-center justify-center w-[42px] h-[42px] rounded-xl border transition ${
              mobileSearchOpen
                ? 'bg-[#D6AD55]/20 border-[#D6AD55]/70 text-[#ECCA7D]'
                : 'bg-[#171310] border-[#D6AD55]/35 text-slate-300 hover:text-amber-300 hover:border-[#D6AD55]/65'
            }`}
          >
            {mobileSearchOpen ? <X className="w-5 h-5" /> : <UserSearch className="w-5 h-5" />}
          </button>

          {accountId && player ? (
            <div className="flex items-center gap-2" ref={historyRef}>
              {/* Refresh button */}
              <button
                onClick={() => refetchPlayer()}
                disabled={loading}
                title="Actualizar datos"
                aria-label="Actualizar datos"
                className="flex items-center justify-center w-[42px] h-[42px] lg:w-auto lg:h-auto lg:p-2 rounded-xl bg-[#171310] lg:bg-transparent text-slate-300 lg:text-slate-400 hover:text-amber-400 hover:bg-white/[0.05] border border-[#D6AD55]/35 lg:border-transparent hover:border-[#D6AD55]/65 lg:hover:border-white/10 transition"
              >
                <RefreshCw className={`w-5 h-5 lg:w-4 lg:h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
              </button>

              {/* Player card with gold edge — desktop only; on mobile the
                  profile card below already shows the player, and recent
                  players live in the expanded search panel. */}
              <div className="relative hidden lg:block">
                <button
                  onClick={() => setHistoryOpen((v) => !v)}
                  className="flex items-center gap-2 lg:gap-2.5 bg-[#171310] hover:bg-[#201912] border border-[#D6AD55]/35 hover:border-[#D6AD55]/65 rounded-xl p-1 pr-2.5 lg:p-1.5 lg:pr-3 transition shadow-sm group"
                >
                  <div className="relative">
                    {avatar ? (
                      <img
                        src={avatar}
                        alt={personaname || 'Player'}
                        className="w-7 h-7 rounded-lg object-cover border border-amber-500/40 shadow-sm"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-lg bg-slate-800 flex items-center justify-center text-slate-400">
                        <User className="w-4 h-4" />
                      </div>
                    )}
                    <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-[#0a0d14]" />
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="text-xs font-bold text-slate-100 max-w-[86px] lg:max-w-[110px] truncate leading-tight group-hover:text-amber-300 transition-colors">
                      {personaname || `ID ${accountId}`}
                    </span>
                    {rankName && (
                      <span className="text-[10px] font-semibold text-amber-400/90 leading-tight">
                        {rankName}
                        {player?.leaderboard_rank ? ` · #${player.leaderboard_rank}` : ''}
                      </span>
                    )}
                  </div>
                  {otherHistory.length > 0 && (
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-500 group-hover:text-amber-400 transition-transform ${historyOpen ? 'rotate-180' : ''}`}
                    />
                  )}
                </button>

                {/* History dropdown */}
                {historyOpen && otherHistory.length > 0 && (
                  <div className="absolute right-0 top-full mt-2 w-60 bg-[#14100C] border border-[#D6AD55]/30 rounded-2xl shadow-2xl overflow-hidden z-50 backdrop-blur-2xl">
                    <div className="px-3.5 py-2.5 border-b border-white/[0.08] bg-white/[0.02]">
                      <div className="flex items-center gap-1.5 text-xs text-amber-400/90 font-bold uppercase tracking-wider">
                        <Clock className="w-3.5 h-3.5" />
                        Historial reciente
                      </div>
                    </div>
                    <div className="py-1.5">
                      {otherHistory.map((entry) => (
                        <button
                          key={entry.accountId}
                          onClick={() => handleSelectHistory(entry.accountId)}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/[0.06] transition text-left group"
                        >
                          {entry.avatarfull ? (
                            <img
                              src={entry.avatarfull}
                              alt={entry.personaname}
                              className="w-8 h-8 rounded-lg object-cover border border-white/10 group-hover:border-amber-500/50 flex-shrink-0 transition"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-slate-500 flex-shrink-0">
                              <User className="w-4 h-4" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-bold text-slate-200 group-hover:text-amber-300 truncate transition-colors">
                              {entry.personaname}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              ID: {entry.accountId}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                    <div className="px-3.5 py-2.5 border-t border-white/[0.08] bg-white/[0.02]">
                      <Link
                        to="/search"
                        onClick={() => setHistoryOpen(false)}
                        className="block w-full text-center text-xs text-amber-400 hover:text-amber-300 font-bold transition"
                      >
                        Buscar otro jugador →
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <Link
              to="/search"
              className="hidden lg:flex text-xs px-3.5 py-2 rounded-xl df-btn-gold font-bold transition shadow-lg shadow-red-950/50 items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-200" />
              <span className="hidden min-[430px]:inline">Seleccionar Jugador</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
