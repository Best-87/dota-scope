import React, { useState } from 'react';
import { getStratzToken, saveStratzToken, clearStratzToken } from '../../api/stratzLive';

/**
 * Token personal de STRATZ (uso personal): se pega aquí, vive solo en
 * este dispositivo y la app llama directo a STRATZ desde tu IP.
 */
export const StratzTokenSettings: React.FC = () => {
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState<boolean>(() => !!getStratzToken());
  const [msg, setMsg] = useState('');

  const save = () => {
    if (!value.trim()) return;
    saveStratzToken(value);
    setValue('');
    setSaved(true);
    setMsg('Token guardado en este dispositivo. Abre tu Perfil: la tarjeta STRATZ ya va en vivo.');
  };
  const remove = () => {
    clearStratzToken();
    setSaved(false);
    setMsg('Token borrado de este dispositivo.');
  };

  return (
    <section className="df-card rounded-2xl p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-black text-[#ECCA7D]">STRATZ en vivo · tu token</h3>
        <span className={`text-[10px] font-bold uppercase tracking-wider rounded-md px-1.5 py-0.5 border ${saved ? 'text-emerald-300 border-emerald-400/40' : 'text-[#A6A09A] border-white/15'}`}>
          {saved ? 'Activo' : 'Sin token'}
        </span>
      </div>
      <p className="text-xs text-[#A6A09A] leading-snug">
        Pega tu token gratuito de stratz.com/api. Queda solo en este dispositivo, nunca se
        comparte ni sale de tu teléfono: la app consulta STRATZ directo desde tu IP y tu
        posición real se actualiza sola en Perfil.
      </p>
      <div className="flex gap-2">
        <input
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={saved ? 'Pegar token nuevo para reemplazar' : 'Pegar token de STRATZ'}
          autoComplete="off"
          className="flex-1 min-w-0 rounded-xl bg-black/60 border border-white/15 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 outline-none focus:border-[#D6AD55]/60"
        />
        <button type="button" onClick={save} disabled={!value.trim()} className="df-btn-gold px-4 py-2 text-sm disabled:opacity-40">
          Guardar
        </button>
        {saved && (
          <button type="button" onClick={remove} className="px-3 py-2 text-sm rounded-xl border border-white/15 text-slate-300">
            Borrar
          </button>
        )}
      </div>
      {msg && <p className="text-xs text-emerald-300">{msg}</p>}
    </section>
  );
};

export default StratzTokenSettings;
