import React from 'react';
// @ts-ignore raw markdown import
import changelogRaw from '../../../CHANGELOG.md?raw';
import {parseChangelog} from '../../utils/changelog';
export const RecentChanges:React.FC=()=>{const entries=parseChangelog(changelogRaw as string,6);return <section id="cambios-recientes" className="scroll-mt-4 rounded-2xl border border-[#D6AD55]/25 bg-[#171310]/95 p-4">
<div className="text-[11px] font-black uppercase tracking-widest text-[#ECCA7D]">Cambios recientes</div>
<div className="mt-3 space-y-4">{entries.map(e=><div key={e.version}>
<div className="flex items-baseline gap-2"><span className="text-sm font-black text-white">v{e.version}</span><span className="text-[11px] text-white/40">{e.date}</span></div>
<ul className="mt-1 space-y-1">{e.notes.map((n,i)=><li key={i} className="flex gap-1.5 text-[13px] leading-relaxed text-white/70"><span className="text-[#D6AD55]">•</span><span>{n}</span></li>)}</ul>
</div>)}</div></section>};
export default RecentChanges;
