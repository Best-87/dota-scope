import React, { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';

interface DeleteProfileButtonProps {
  personaname: string;
  onConfirm: () => void;
}

/**
 * Papelera discreta para eliminar un perfil guardado, con confirmación
 * en dos toques (¿Eliminar? Sí/No) para evitar borrados accidentales.
 * No navega: detiene la propagación para no abrir el perfil al tocarla.
 */
export const DeleteProfileButton: React.FC<DeleteProfileButtonProps> = ({
  personaname,
  onConfirm,
}) => {
  const [confirming, setConfirming] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  }, []);

  const stop = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  if (!confirming) {
    return (
      <button
        type="button"
        aria-label={`Eliminar perfil ${personaname}`}
        title={`Eliminar perfil ${personaname}`}
        onClick={(e) => {
          stop(e);
          setConfirming(true);
          if (timerRef.current) window.clearTimeout(timerRef.current);
          timerRef.current = window.setTimeout(() => setConfirming(false), 4000);
        }}
        className="flex items-center justify-center w-10 h-10 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition flex-shrink-0"
      >
        <Trash2 className="w-4 h-4" />
      </button>
    );
  }

  return (
    <span
      className="flex items-center gap-1 flex-shrink-0"
      onClick={stop}
      role="group"
      aria-label={`Confirmar eliminar perfil ${personaname}`}
    >
      <span className="text-[11px] font-bold text-rose-300 whitespace-nowrap">¿Eliminar?</span>
      <button
        type="button"
        aria-label={`Sí, eliminar perfil ${personaname}`}
        onClick={(e) => {
          stop(e);
          setConfirming(false);
          onConfirm();
        }}
        className="flex items-center justify-center min-w-10 h-10 px-2 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-black transition"
      >
        Sí
      </button>
      <button
        type="button"
        aria-label="No eliminar"
        onClick={(e) => {
          stop(e);
          setConfirming(false);
        }}
        className="flex items-center justify-center min-w-10 h-10 px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 text-xs font-bold transition"
      >
        No
      </button>
    </span>
  );
};

export default DeleteProfileButton;
