import React, { useEffect, useState } from 'react';
import { onOtaStatus, applyOtaUpdate, dismissOtaUpdate, type OtaStatus } from '../../native/ota';
import { APP_VERSION } from '../../version';

/** Aviso de actualización OTA: versión + qué cambia; el usuario decide. */
const OtaBanner: React.FC = () => {
  const [status, setStatus] = useState<OtaStatus | null>(null);
  useEffect(() => onOtaStatus(setStatus), []);
  if (!status || (status.state !== 'available' && status.state !== 'downloading')) return null;
  const downloading = status.state === 'downloading';
  const latest = status.latest;
  const newVersion = latest?.appVersion || status.version;
  const notes = latest?.changelog ?? [];
  return (
    <div className="fixed left-3 right-3 bottom-20 lg:bottom-6 lg:left-auto lg:right-6 lg:w-96 z-[90] rounded-2xl border border-[#D6AD55]/50 bg-[#14100B]/95 backdrop-blur-xl p-4 shadow-2xl max-h-[70dvh] overflow-y-auto">
      <p className="text-sm font-bold text-[#D6AD55]">✨ Actualización disponible · v{newVersion}</p>
      <p className="text-xs text-white/60 mt-1">
        Estás en la v{APP_VERSION}. Actualiza cuando quieras; no se aplica sola.
      </p>
      {notes.length > 0 && (
        <div className="mt-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-white/50">Qué cambia</p>
          <ul className="mt-1 space-y-1">
            {notes.map((n, i) => (
              <li key={i} className="text-xs text-white/80 leading-relaxed flex gap-1.5">
                <span className="text-[#D6AD55] shrink-0">•</span><span>{n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex gap-2 mt-3">
        <button onClick={() => void applyOtaUpdate()} disabled={downloading}
          className="flex-1 rounded-xl bg-[#D6AD55] text-black text-sm font-bold py-2.5 disabled:opacity-60">
          {downloading ? 'Actualizando…' : `Actualizar a v${newVersion}`}
        </button>
        <button onClick={dismissOtaUpdate} disabled={downloading}
          className="flex-1 rounded-xl border border-white/20 text-white/80 text-sm font-semibold py-2.5 disabled:opacity-60">
          Más tarde
        </button>
      </div>
    </div>
  );
};
export default OtaBanner;
