import React, { useEffect, useState } from 'react';
import { onOtaStatus, applyOtaUpdate, dismissOtaUpdate, type OtaStatus } from '../../native/ota';

/** Aviso de actualización OTA: el usuario decide cuándo actualizar. */
const OtaBanner: React.FC = () => {
  const [status, setStatus] = useState<OtaStatus | null>(null);
  useEffect(() => onOtaStatus(setStatus), []);
  if (!status || (status.state !== 'available' && status.state !== 'downloading')) return null;
  const downloading = status.state === 'downloading';
  return (
    <div className="fixed left-3 right-3 bottom-20 lg:bottom-6 lg:left-auto lg:right-6 lg:w-96 z-[90] rounded-2xl border border-[#D6AD55]/50 bg-[#14100B]/95 backdrop-blur-xl p-4 shadow-2xl">
      <p className="text-sm font-bold text-[#D6AD55]">✨ Actualización disponible</p>
      <p className="text-xs text-white/70 mt-1">
        Hay una versión nueva de DotaScope ({status.version}). Actualiza cuando quieras; no se aplica sola.
      </p>
      <div className="flex gap-2 mt-3">
        <button
          onClick={() => void applyOtaUpdate()}
          disabled={downloading}
          className="flex-1 rounded-xl bg-[#D6AD55] text-black text-sm font-bold py-2.5 disabled:opacity-60"
        >
          {downloading ? 'Actualizando…' : 'Actualizar ahora'}
        </button>
        <button
          onClick={dismissOtaUpdate}
          disabled={downloading}
          className="flex-1 rounded-xl border border-white/20 text-white/80 text-sm font-semibold py-2.5 disabled:opacity-60"
        >
          Más tarde
        </button>
      </div>
    </div>
  );
};

export default OtaBanner;
