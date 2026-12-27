import React, { useEffect, useState } from 'react';
// @ts-ignore raw markdown import
import changelogRaw from '../../../CHANGELOG.md?raw';
import { parseChangelog } from '../../utils/changelog';
import { applyOtaUpdate, dismissOtaUpdate, onOtaStatus, type OtaStatus } from '../../native/ota';
import { APP_VERSION } from '../../version';

/**
 * Cambios recientes en Más. Aquí decide el usuario si actualiza:
 * sin banner flotante; el aviso llega por barra de estado y bandeja.
 */
export const RecentChanges: React.FC = () => {
  const entries = parseChangelog(changelogRaw as string, 6);
  const [ota, setOta] = useState<OtaStatus | null>(null);
  useEffect(() => onOtaStatus(setOta), []);
  const available = ota?.state === 'available' ? ota : null;
  const downloading = ota?.state === 'downloading';
  const newVersion = available ? (available.latest.appVersion || available.version) : null;
  return (
    <section id="cambios-recientes" className="scroll-mt-4 rounded-2xl border border-[#D6AD55]/25 bg-[#171310]/95 p-4">
      <div className="text-[11px] font-black uppercase tracking-widest text-[#ECCA7D]">Cambios recientes</div>
      {(available || downloading) && (
        <div className="mt-3 rounded-xl border border-[#D6AD55]/40 bg-[#171208] p-4">
          <p className="text-sm font-bold text-[#D6AD55]">✨ Actualización disponible{newVersion ? ` · v${newVersion}` : ''}</p>
          <p className="mt-1 text-xs text-white/60">Estás en la v{APP_VERSION}. Actualiza cuando quieras; no se aplica sola.</p>
          {available && (available.latest.changelog ?? []).length > 0 && (
            <ul className="mt-2 space-y-1">
              {(available.latest.changelog ?? []).map((n, i) => (
                <li key={i} className="flex gap-1.5 text-[13px] leading-relaxed text-white/75">
                  <span className="shrink-0 text-[#D6AD55]">•</span><span>{n}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void applyOtaUpdate()} disabled={downloading}
              className="flex-1 rounded-lg bg-[#D6AD55] py-2.5 text-sm font-bold text-black disabled:opacity-60">
              {downloading ? 'Actualizando…' : `Actualizar${newVersion ? ` a v${newVersion}` : ''}`}
            </button>
            <button type="button" onClick={dismissOtaUpdate} disabled={downloading}
              className="flex-1 rounded-lg border border-white/15 py-2.5 text-sm font-semibold text-white/70 disabled:opacity-60">
              Más tarde
            </button>
          </div>
        </div>
      )}
      <div className="mt-3 space-y-4">
        {entries.map((e) => (
          <div key={e.version}>
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-black text-white">v{e.version}</span>
              <span className="text-[11px] text-white/40">{e.date}</span>
            </div>
            <ul className="mt-1 space-y-1">
              {e.notes.map((n, i) => (
                <li key={i} className="flex gap-1.5 text-[13px] leading-relaxed text-white/70">
                  <span className="text-[#D6AD55]">•</span><span>{n}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
};
export default RecentChanges;
