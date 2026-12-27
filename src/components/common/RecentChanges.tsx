import React, { useEffect, useState } from 'react';
import { Sparkles, Bug, ChevronDown, Download, Check, Globe, Smartphone, Layers } from 'lucide-react';
// @ts-ignore raw markdown import
import changelogRaw from '../../../CHANGELOG.md?raw';
import { parseChangelog, categorizeNotes, type ChangeEntry, type ChangeNote, type ChangePlatform } from '../../utils/changelog';
import { applyOtaUpdate, dismissOtaUpdate, onOtaStatus, type OtaStatus } from '../../native/ota';
import { APP_VERSION } from '../../version';


const PLATFORM_STYLE: Record<ChangePlatform, { label: string; cls: string; Icon: typeof Globe }> = {
  Web: { label: 'Web', cls: 'bg-white/10 text-white/85 border-white/20', Icon: Globe },
  Android: { label: 'Android', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30', Icon: Smartphone },
  Ambas: { label: 'Ambas', cls: 'bg-[#D6AD55]/15 text-[#ECCA7D] border-[#D6AD55]/35', Icon: Layers },
};

export const PlatformBadge: React.FC<{ platform: ChangePlatform }> = ({ platform }) => {
  const { label, cls, Icon } = PLATFORM_STYLE[platform];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${cls}`}>
      <Icon size={11} /> {label}
    </span>
  );
};

const Category: React.FC<{ title: string; notes: ChangeNote[]; fix?: boolean }> = ({ title, notes, fix }) => {
  const [all, setAll] = useState(false);
  if (!notes.length) return null;
  const shown = all ? notes : notes.slice(0, 5);
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#100D0A]">
      <div className="flex items-center gap-2.5 bg-white/[0.04] px-3.5 py-2.5">
        <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${fix ? 'bg-[#D6AD55]/20 text-[#ECCA7D]' : 'bg-[#D6AD55] text-black'}`}>
          {fix ? <Bug size={15} /> : <Sparkles size={15} />}
        </span>
        <span className="flex-1 text-sm font-bold text-white">{title}</span>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-white/70">{notes.length}</span>
      </div>
      <ul className="divide-y divide-white/[0.06]">
        {shown.map((n, i) => (
          <li key={i} className="flex gap-2.5 px-3.5 py-2.5 text-[13px] leading-relaxed text-white/75">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#D6AD55]" />
            <span className="min-w-0 flex-1"><PlatformBadge platform={n.platform} /> <span className="align-middle">{n.text}</span></span>
          </li>
        ))}
      </ul>
      {notes.length > 5 && (
        <button type="button" onClick={() => setAll(!all)} className="flex w-full items-center gap-1.5 border-t border-white/[0.06] px-3.5 py-2.5 text-[13px] font-semibold text-[#ECCA7D]">
          {all ? 'Mostrar menos' : `Mostrar todo (${notes.length})`}
          <ChevronDown size={15} className={`transition-transform ${all ? 'rotate-180' : ''}`} />
        </button>
      )}
    </div>
  );
};

const VersionBlock: React.FC<{ entry: Omit<ChangeEntry, 'notes'> & { notes: Array<string | ChangeNote> }; installed?: boolean; isNew?: boolean; defaultOpen?: boolean }> = ({ entry, installed, isNew, defaultOpen }) => {
  const [open, setOpen] = useState(!!defaultOpen);
  const { novedades, correcciones } = categorizeNotes(entry.notes as Array<string | ChangeNote>);
  const summary = [novedades.length && `${novedades.length} novedad${novedades.length > 1 ? 'es' : ''}`, correcciones.length && `${correcciones.length} corrección${correcciones.length > 1 ? 'es' : ''}`].filter(Boolean).join(' · ');
  return (
    <div className="relative pl-7">
      <span className={`absolute left-0 top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 ${installed ? 'border-emerald-400 bg-emerald-400/20' : isNew ? 'border-[#D6AD55] bg-[#D6AD55]' : 'border-white/30 bg-[#171310]'}`} />
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-left">
        <span className="text-[15px] font-black text-white">v{entry.version}</span>
        {installed && <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-emerald-300"><Check size={11} /> Instalada</span>}
        {isNew && <span className="rounded-full bg-[#D6AD55] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-black">Nueva</span>}
        <ChevronDown size={17} className={`ml-auto shrink-0 text-white/50 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <p className="mt-0.5 text-[11px] text-white/45">{entry.date}{summary ? ` · ${summary}` : ''}</p>
      {open && (
        <div className="mt-2.5 space-y-2.5">
          <Category title="Novedades" notes={novedades} />
          <Category title="Correcciones" notes={correcciones} fix />
        </div>
      )}
    </div>
  );
};

/** Cambios recientes en Más, estilo timeline: aquí decide el usuario si actualiza. */
export const RecentChanges: React.FC = () => {
  const entries = parseChangelog(changelogRaw as string, 8);
  const [ota, setOta] = useState<OtaStatus | null>(null);
  useEffect(() => onOtaStatus(setOta), []);
  const available = ota?.state === 'available' ? ota : null;
  const downloading = ota?.state === 'downloading';
  const newVersion = available ? (available.latest.appVersion || available.version) : null;
  const newNotes = available?.latest.changelog ?? [];
  const cats = categorizeNotes(newNotes);
  return (
    <section id="cambios-recientes" className="scroll-mt-4 rounded-2xl border border-[#D6AD55]/25 bg-[#171310]/95 p-4">
      <div className="text-[11px] font-black uppercase tracking-widest text-[#ECCA7D]">Cambios recientes</div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-white/45">
        <span>Cada nota indica su plataforma:</span>
        <PlatformBadge platform="Web" /><PlatformBadge platform="Android" /><PlatformBadge platform="Ambas" />
      </div>

      {(available || downloading) && newVersion && (
        <div className="mt-3 rounded-2xl border border-[#D6AD55]/30 bg-[#100D0A] p-4 text-center">
          <div className="flex items-center justify-center gap-2.5">
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white/70">v{APP_VERSION}</span>
            <span className="text-[#D6AD55]">→</span>
            <span className="rounded-full bg-[#D6AD55] px-3 py-1 text-xs font-black text-black">v{newVersion}</span>
          </div>
          <p className="mt-3 text-[15px] font-black text-white">1 nueva versión</p>
          <div className="mt-2.5 flex flex-wrap justify-center gap-2">
            {cats.novedades.length > 0 && <span className="flex items-center gap-1.5 rounded-full bg-[#D6AD55] px-3 py-1.5 text-xs font-bold text-black"><Sparkles size={13} /> {cats.novedades.length} novedad{cats.novedades.length > 1 ? 'es' : ''}</span>}
            {cats.correcciones.length > 0 && <span className="flex items-center gap-1.5 rounded-full bg-[#D6AD55]/20 px-3 py-1.5 text-xs font-bold text-[#ECCA7D]"><Bug size={13} /> {cats.correcciones.length} corrección{cats.correcciones.length > 1 ? 'es' : ''}</span>}
          </div>
        </div>
      )}

      <div className="relative mt-4 space-y-5 before:absolute before:bottom-2 before:left-[6px] before:top-2 before:w-px before:bg-white/10">
        {(available || downloading) && newVersion && (
          <VersionBlock entry={{ version: newVersion, date: 'Disponible ahora', notes: newNotes }} isNew defaultOpen />
        )}
        {entries.map((e, i) => (
          <React.Fragment key={e.version}>
            {i === 1 && <p className="pl-7 text-[11px] font-black uppercase tracking-widest text-white/35">Versiones anteriores</p>}
            <VersionBlock entry={e} installed={e.version === APP_VERSION} defaultOpen={i === 0 && !available} />
          </React.Fragment>
        ))}
      </div>

      {(available || downloading) && (
        <div className="mt-5 space-y-2">
          <button type="button" onClick={() => void applyOtaUpdate()} disabled={downloading}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#D6AD55] py-3.5 text-sm font-black text-black disabled:opacity-60">
            <Download size={17} /> {downloading ? 'Actualizando…' : `Actualizar a v${newVersion}`}
          </button>
          <button type="button" onClick={dismissOtaUpdate} disabled={downloading}
            className="w-full rounded-full border border-white/15 py-2.5 text-sm font-semibold text-white/70 disabled:opacity-60">
            Más tarde
          </button>
        </div>
      )}
    </section>
  );
};
export default RecentChanges;
