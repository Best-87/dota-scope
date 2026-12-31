import React from 'react';
import { X } from 'lucide-react';
import { CIERRE_2026_IMG } from '../../assets/cierre2026';
import { NEW_YEAR_SEEN_KEY, shouldShowNewYearCard } from '../../utils/newYearCard';
import { registerOverlayClose } from '../../utils/overlayBack';
import { PENDING_ROUTE_KEY } from '../../utils/notificationTap';

/**
 * Tarjeta de cierre 2026 al abrir la app: una sola vez por dispositivo,
 * Glass negro acorde al tema. No bloquea el tap de una notificación: si
 * hay una ruta de partida pendiente, no se muestra en esta apertura (y
 * no se marca vista, sale en la próxima). Atrás cierra, como Más.
 */
const NewYearCardModal: React.FC = () => {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (localStorage.getItem(PENDING_ROUTE_KEY)) return;
        if (shouldShowNewYearCard(new Date(), localStorage.getItem(NEW_YEAR_SEEN_KEY))) {
          setOpen(true);
        }
      } catch {
        // sin almacenamiento: no insistir
      }
    }, 700);
    return () => clearTimeout(t);
  }, []);

  const close = React.useCallback(() => {
    try {
      localStorage.setItem(NEW_YEAR_SEEN_KEY, new Date().toISOString());
    } catch {}
    setOpen(false);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const unregister = registerOverlayClose(close);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unregister();
      window.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cierre de año 2026 de DotaScope"
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
      onClick={close}
    >
      <div
        className="relative w-full max-w-sm overflow-hidden rounded-[28px] border border-white/10 bg-black shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={close}
          aria-label="Cerrar"
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white backdrop-blur"
        >
          <X size={18} />
        </button>
        <img
          src={CIERRE_2026_IMG}
          alt="Cierre 2026 de DotaScope y Cuba Libre GG: avisos de cualquier perfil, tarjeta Última Partida con MVP, nombre y foto directo de Steam. ¡Feliz Año Nuevo!"
          className="block aspect-[4/5] w-full object-cover"
        />
        <div className="bg-black p-4">
          <button
            type="button"
            onClick={close}
            className="w-full rounded-full bg-gradient-to-b from-amber-300 to-amber-500 py-3 text-sm font-black uppercase tracking-widest text-black"
          >
            ¡Feliz Año Nuevo! 🎆
          </button>
        </div>
      </div>
    </div>
  );
};

export default NewYearCardModal;
