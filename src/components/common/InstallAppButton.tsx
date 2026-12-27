import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, X, MonitorSmartphone } from 'lucide-react';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { isNativeApp } from '../../native/push';

/** Botón visible de instalación PWA (PC y móvil web). Si el navegador aún
 *  no ofreció el prompt nativo, muestra cómo instalarlo desde su menú. */
export const InstallAppButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstalled, canPrompt, installApp } = usePwaInstall();
  const [help, setHelp] = useState(false);
  if (isInstalled || isNativeApp()) return null;

  const onClick = async () => {
    if (canPrompt) {
      const ok = await installApp();
      if (!ok) setHelp(true);
    } else setHelp(true);
  };

  return (
    <>
      <button type="button" onClick={onClick} title="Instalar DotaScope como aplicación" aria-label="Instalar DotaScope como aplicación"
        className={compact
          ? 'flex items-center justify-center w-[42px] h-[42px] rounded-xl bg-[#D6AD55]/15 hover:bg-[#D6AD55]/25 border border-[#D6AD55]/40 text-[#ECCA7D] transition'
          : 'flex w-full items-center gap-3 px-3.5 py-2 rounded-lg text-[13px] font-semibold min-h-[38px] bg-[#D6AD55]/12 border border-[#D6AD55]/35 text-[#ECCA7D] hover:bg-[#D6AD55]/20 transition'}>
        <Download className="w-[18px] h-[18px] flex-shrink-0" />
        {!compact && <span className="hidden lg:inline truncate">Instalar app</span>}
      </button>
      {help && createPortal(
        <div role="dialog" aria-modal="true" aria-label="Instalar DotaScope" data-swipe-block-open
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 p-3" onClick={() => setHelp(false)}>
          <div className="w-full max-w-md rounded-2xl border border-[#D6AD55]/30 bg-[#14100B] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="flex items-center gap-2 text-base font-black text-[#ECCA7D]">
                <MonitorSmartphone className="w-5 h-5" /> Instalar DotaScope
              </h3>
              <button type="button" onClick={() => setHelp(false)} aria-label="Cerrar" className="rounded-lg p-1.5 text-white/50 hover:bg-white/[0.06]"><X className="w-5 h-5" /></button>
            </div>
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-white/75">
              <li><b className="text-white">Chrome / Edge (PC):</b> icono de instalar en la barra de direcciones, o menú ⋮ → «Instalar DotaScope».</li>
              <li><b className="text-white">Chrome (Android):</b> menú ⋮ → «Instalar aplicación» / «Añadir a pantalla de inicio».</li>
              <li><b className="text-white">Safari (iPhone):</b> Compartir → «Añadir a pantalla de inicio».</li>
            </ul>
            <p className="mt-3 text-xs text-white/45">Si no aparece la opción, recarga la página una vez y vuelve a tocar Instalar app: el navegador ofrece la instalación tras detectar la app.</p>
          </div>
        </div>, document.body)}
    </>
  );
};
export default InstallAppButton;
