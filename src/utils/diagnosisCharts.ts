import type { MatchDetail, MatchPlayer } from '../api/types';

/** Agregaciones puras del Diagnóstico v2. Solo hechos de OpenDota;
 *  lo que falta (sin parsear) devuelve vacío/N/D, nunca se inventa. */

export const isRadiant = (p: MatchPlayer) => p.player_slot < 128;
export const teamOf = (m: MatchDetail, radiant: boolean) =>
  (m.players || []).filter((p) => isRadiant(p) === radiant);
export const sumBy = (ps: MatchPlayer[], f: (p: MatchPlayer) => number | undefined) =>
  ps.reduce((a, p) => a + (f(p) || 0), 0);

export interface AdvPoint { min: number; oro: number | null; xp: number | null }
export function advantageSeries(m: MatchDetail, targetRadiant: boolean): AdvPoint[] {
  const gold = Array.isArray(m.radiant_gold_adv) ? m.radiant_gold_adv : [];
  const xp = Array.isArray(m.radiant_xp_adv) ? m.radiant_xp_adv : [];
  const n = Math.max(gold.length, xp.length);
  const s = targetRadiant ? 1 : -1;
  return Array.from({ length: n }, (_, i) => ({
    min: i,
    oro: typeof gold[i] === 'number' ? gold[i] * s : null,
    xp: typeof xp[i] === 'number' ? xp[i] * s : null,
  }));
}

export interface VisionBucket { tramo: string; obsEquipo: number; senEquipo: number; obsRival: number; senRival: number }
/** Wards colocados por tramo de 10 min desde obs_log/sen_log (parseada). */
export function visionBuckets(m: MatchDetail, targetRadiant: boolean): VisionBucket[] {
  const mins = Math.max(10, Math.ceil((m.duration || 0) / 60));
  const buckets: VisionBucket[] = [];
  for (let start = 0; start < mins; start += 10) {
    buckets.push({ tramo: `${start}–${Math.min(start + 10, mins)}`, obsEquipo: 0, senEquipo: 0, obsRival: 0, senRival: 0 });
  }
  const add = (ps: MatchPlayer[], obsKey: 'obsEquipo' | 'obsRival', senKey: 'senEquipo' | 'senRival') => {
    for (const p of ps) {
      for (const e of p.obs_log || []) { const b = buckets[Math.floor(Math.max(0, e.time) / 600)]; if (b) b[obsKey]++; }
      for (const e of p.sen_log || []) { const b = buckets[Math.floor(Math.max(0, e.time) / 600)]; if (b) b[senKey]++; }
    }
  };
  add(teamOf(m, targetRadiant), 'obsEquipo', 'senEquipo');
  add(teamOf(m, !targetRadiant), 'obsRival', 'senRival');
  return buckets.some((b) => b.obsEquipo + b.senEquipo + b.obsRival + b.senRival > 0) ? buckets : [];
}

export interface Checkpoint { min: number; oroEquipo: number | null; oroRival: number | null; xpEquipo: number | null; xpRival: number | null; lhEquipo: number | null; lhRival: number | null }
/** Oro/XP/LH acumulados del equipo en minutos clave (gold_t/xp_t/lh_t). */
export function checkpoints(m: MatchDetail, targetRadiant: boolean): Checkpoint[] {
  const at = (ps: MatchPlayer[], key: 'gold_t' | 'xp_t' | 'lh_t', min: number) => {
    const vals = ps.map((p) => p[key]?.[min]).filter((v): v is number => typeof v === 'number');
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };
  const team = teamOf(m, targetRadiant), rival = teamOf(m, !targetRadiant);
  return [10, 20, 30].filter((min) => min * 60 <= (m.duration || 0) + 60).map((min) => ({
    min,
    oroEquipo: at(team, 'gold_t', min), oroRival: at(rival, 'gold_t', min),
    xpEquipo: at(team, 'xp_t', min), xpRival: at(rival, 'xp_t', min),
    lhEquipo: at(team, 'lh_t', min), lhRival: at(rival, 'lh_t', min),
  })).filter((c) => c.oroEquipo !== null || c.xpEquipo !== null);
}

export interface ObjectiveEvent { time: number; label: string; team: 'equipo' | 'rival' | null }
const OBJECTIVE_LABELS: Record<string, string> = {
  CHAT_MESSAGE_ROSHAN_KILL: 'Roshan',
  CHAT_MESSAGE_AEGIS: 'Aegis recogida',
  CHAT_MESSAGE_AEGIS_STOLEN: 'Aegis robada',
  CHAT_MESSAGE_FIRSTBLOOD: 'First blood',
  building_kill: 'Estructura destruida',
  CHAT_MESSAGE_TOWER_KILL: 'Torre destruida',
  CHAT_MESSAGE_BARRACKS_KILL: 'Barracas destruidas',
};
/** Objetivos con hora (objectives de OpenDota, solo parseada). team 2=Radiant, 3=Dire. */
export function objectiveEvents(m: MatchDetail, targetRadiant: boolean): ObjectiveEvent[] {
  return (m.objectives || [])
    .filter((o) => typeof o?.time === 'number' && o?.type)
    .map((o) => ({
      time: o.time,
      label: (OBJECTIVE_LABELS[o.type] || o.type) + (o.key ? ` · ${String(o.key).replace(/^npc_dota_/, '')}` : ''),
      team: o.team === 2 || o.team === 3 ? (((o.team === 2) === targetRadiant) ? 'equipo' as const : 'rival' as const) : null,
    }))
    .sort((a, b) => a.time - b.time);
}

export interface TeamfightSummary { start: number; end: number; deaths: number; goldEquipo: number; goldRival: number; xpEquipo: number; xpRival: number }
/** Peleas (teamfights parseada). players va en orden de slot: 0–4 Radiant, 5–9 Dire. */
export function teamfightSummaries(m: MatchDetail, targetRadiant: boolean): TeamfightSummary[] {
  return (m.teamfights || []).filter((t) => typeof t?.start === 'number').map((t) => {
    const ps = t.players || [];
    const rad = ps.slice(0, 5), dire = ps.slice(5, 10);
    const [eq, rv] = targetRadiant ? [rad, dire] : [dire, rad];
    const sum = (arr: typeof ps, k: 'gold_delta' | 'xp_delta') => arr.reduce((a, p) => a + (p?.[k] || 0), 0);
    return {
      start: t.start, end: t.end ?? t.start, deaths: t.deaths ?? ps.reduce((a, p) => a + (p?.deaths || 0), 0),
      goldEquipo: sum(eq, 'gold_delta'), goldRival: sum(rv, 'gold_delta'),
      xpEquipo: sum(eq, 'xp_delta'), xpRival: sum(rv, 'xp_delta'),
    };
  }).sort((a, b) => a.start - b.start);
}

export const BENCHMARK_LABELS: Record<string, string> = {
  gold_per_min: 'GPM', xp_per_min: 'XPM', kills_per_min: 'Kills/min',
  last_hits_per_min: 'LH/min', hero_damage_per_min: 'Daño héroe/min',
  tower_damage_per_min: 'Daño torres/min', hero_healing_per_min: 'Curación/min',
  stuns_per_min: 'Stuns/min', lhten: 'LH min 10',
};
export function benchmarkRows(p: MatchPlayer | undefined) {
  if (!p?.benchmarks) return [];
  return Object.entries(BENCHMARK_LABELS)
    .filter(([k]) => typeof p.benchmarks?.[k]?.pct === 'number')
    .map(([k, label]) => ({ label, raw: p.benchmarks![k].raw, pct: Math.round(p.benchmarks![k].pct * 100) }));
}

export const fmtTime = (sec: number) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.floor(Math.max(0, sec) % 60)).padStart(2, '0')}`;

export interface EvidenceRow { label: string; value: string; detail: string; pct: number | null; status: 'good'|'average'|'poor'|'nd'; source: string; kind: 'hecho'|'hipótesis' }
const share = (v:number,t:number)=> t>0? Math.round(v/t*100):null;
const st = (pct:number|null,good:number,avg:number):EvidenceRow['status']=> pct===null?'nd':pct>=good?'good':pct>=avg?'average':'poor';
/** Auditoría individual renovada: evidencia real del jugador elegido. */
export function individualAudit(m:MatchDetail,p:MatchPlayer|undefined,stratz:{position:number|null;lane:string|null;live:boolean}|null):EvidenceRow[] {
  if(!p) return [{label:'Jugador',value:'N/D',detail:'Sin jugador en los datos OpenDota de esta partida',pct:null,status:'nd',source:'OpenDota',kind:'hecho'}];
  const team=teamOf(m,isRadiant(p)); const mins=Math.max(1,(m.duration||0)/60);
  const kpDenom=team.reduce((a,x)=>a+(x.kills||0),0); const kp=kpDenom?Math.round(((p.kills||0)+(p.assists||0))/kpDenom*100):null;
  const dmgShare=share(p.hero_damage||0,sumBy(team,x=>x.hero_damage));
  const nwShare=share(p.net_worth||0,sumBy(team,x=>x.net_worth));
  const obs=p.obs_placed ?? p.obs_log?.length; const sen=p.sen_placed ?? p.sen_log?.length;
  const lh10=p.lh_t?.[10]; const gold10=p.gold_t?.[10];
  const rows:EvidenceRow[]=[
    {label:'Posición / línea',value:stratz?`Pos ${stratz.position??'—'} · ${stratz.lane??'—'}`:'N/D STRATZ',detail:stratz?'Posición real de esta partida, sin inferir':'STRATZ solo cubre tu cuenta en esta vista; rol mostrado = inferencia OpenDota',pct:stratz?100:null,status:stratz?'good':'nd',source:stratz?`STRATZ ${stratz.live?'en vivo':'snapshot'}`:'STRATZ',kind:'hecho'},
    {label:'Participación en kills',value:kp===null?'N/D':`${kp}%`,detail:`${p.kills}/${p.deaths}/${p.assists} · equipo ${kpDenom} kills`,pct:kp,status:st(kp,60,40),source:'OpenDota',kind:'hecho'},
    {label:'Daño a héroes',value:(p.hero_damage||0).toLocaleString('es'),detail:dmgShare===null?'N/D participación del equipo':`${dmgShare}% del daño de tu equipo · ${Math.round((p.hero_damage||0)/mins)}/min`,pct:dmgShare,status:st(dmgShare,25,15),source:'OpenDota',kind:'hecho'},
    {label:'Economía',value:`${p.gold_per_min??'N/D'} GPM`,detail:`NW ${(p.net_worth||0).toLocaleString('es')}${nwShare===null?'':` · ${nwShare}% del equipo`} · ${p.xp_per_min??'N/D'} XPM`,pct:nwShare,status:st(nwShare,25,15),source:'OpenDota',kind:'hecho'},
    {label:'Línea min 10',value:lh10===undefined?'N/D':`${lh10} LH`,detail:gold10===undefined?'Sin serie parseada gold_t/lh_t':`Oro acumulado min 10: ${gold10.toLocaleString('es')} · denies totales ${p.denies??'N/D'}`,pct:lh10===undefined?null:Math.min(100,Math.round(lh10/80*100)),status:lh10===undefined?'nd':st(Math.round(lh10/80*100),70,45),source:'OpenDota parseada',kind:'hecho'},
    {label:'Visión',value:obs===undefined&&sen===undefined?'N/D':`${obs??0} obs · ${sen??0} sen`,detail:obs===undefined&&sen===undefined?'Sin obs/sen en datos (sin parsear o no registrado)':`Stacks ${p.camps_stacked??'N/D'} · stuns ${typeof p.stuns==='number'?p.stuns.toFixed(1)+'s':'N/D'}`,pct:obs===undefined&&sen===undefined?null:Math.min(100,((obs||0)+(sen||0))*5),status:obs===undefined&&sen===undefined?'nd':st(Math.min(100,((obs||0)+(sen||0))*5),60,30),source:'OpenDota',kind:'hecho'},
    {label:'Objetivos',value:(p.tower_damage||0).toLocaleString('es'),detail:`Daño a torres · curación ${(p.hero_healing||0).toLocaleString('es')}`,pct:share(p.tower_damage||0,sumBy(team,x=>x.tower_damage)),status:st(share(p.tower_damage||0,sumBy(team,x=>x.tower_damage)),25,10),source:'OpenDota',kind:'hecho'},
  ];
  for(const b of benchmarkRows(p).slice(0,4)) rows.push({label:`Benchmark ${b.label}`,value:`P${b.pct}`,detail:`Percentil vs héroe (raw ${typeof b.raw==='number'?Math.round(b.raw*10)/10:b.raw})`,pct:b.pct,status:st(b.pct,70,40),source:'OpenDota benchmarks',kind:'hecho'});
  if(!benchmarkRows(p).length) rows.push({label:'Benchmarks',value:'N/D',detail:'OpenDota no devolvió percentiles para este jugador',pct:null,status:'nd',source:'OpenDota',kind:'hecho'});
  return rows;
}
export interface TacticalFactor { label:string; equipo:string; rival:string; pct:number|null; status:EvidenceRow['status']; lectura:string; source:string; kind:'hecho'|'hipótesis' }
/** Factores tácticos con datos reales equipo vs rival. */
export function tacticalFactors(m:MatchDetail,targetRadiant:boolean):TacticalFactor[] {
  const t=teamOf(m,targetRadiant),r=teamOf(m,!targetRadiant);
  const cmp=(label:string,f:(p:MatchPlayer)=>number|undefined,lectura:string,source='OpenDota'):TacticalFactor=>{
    const a=sumBy(t,f),b=sumBy(r,f); const pct=a+b>0?Math.round(a/(a+b)*100):null;
    return {label,equipo:a.toLocaleString('es'),rival:b.toLocaleString('es'),pct,status:pct===null?'nd':pct>=55?'good':pct>=45?'average':'poor',lectura,source,kind:'hecho'};
  };
  const adv=advantageSeries(m,targetRadiant); const last=[...adv].reverse().find(x=>x.oro!==null);
  const fights=teamfightSummaries(m,targetRadiant); const objs=objectiveEvents(m,targetRadiant);
  const rows:TacticalFactor[]=[
    cmp('Daño a héroes',p=>p.hero_damage,'Cuota del daño total de la partida'),
    cmp('Daño a torres',p=>p.tower_damage,'Presión real sobre estructuras'),
    cmp('Patrimonio neto',p=>p.net_worth,'Economía final acumulada'),
    cmp('Last hits',p=>p.last_hits,'Farm total del equipo'),
    cmp('Denies',p=>p.denies,'Control de línea acumulado'),
    cmp('Observer wards',p=>p.obs_placed ?? p.obs_log?.length,'Visión ofensiva colocada'),
    cmp('Sentry wards',p=>p.sen_placed ?? p.sen_log?.length,'Deswarding / visión defensiva'),
    cmp('Curación',p=>p.hero_healing,'Sustain en peleas'),
    cmp('Stuns (s)',p=>p.stuns,'Control aplicado'),
    {label:'Ventaja de oro final',equipo:last?.oro===null||!last?'N/D':`${last.oro>0?'+':''}${last.oro.toLocaleString('es')}`,rival:last?.xp===null||!last?'XP N/D':`XP ${last.xp>0?'+':''}${last.xp.toLocaleString('es')}`,pct:last?.oro==null?null:last.oro>=0?65:35,status:last?.oro==null?'nd':last.oro>=0?'good':'poor',lectura:'Serie radiant_gold_adv/xp_adv orientada a tu equipo',source:'OpenDota parseada',kind:'hecho'},
    {label:'Teamfights',equipo:fights.length?`${fights.length} peleas`:'N/D',rival:fights.length?`${fights.reduce((a,f)=>a+f.deaths,0)} muertes`:'sin parsear',pct:fights.length?Math.min(100,fights.length*12):null,status:fights.length?'average':'nd',lectura:fights.length?'Detalle por pelea en diagnóstico; oro/XP por equipo allí':'N/D: teamfights solo existe parseada',source:'OpenDota parseada',kind:'hecho'},
    {label:'Objetivos con hora',equipo:objs.length?`${objs.filter(o=>o.team==='equipo').length} tuyos`:'N/D',rival:objs.length?`${objs.filter(o=>o.team==='rival').length} rival`:'sin parsear',pct:objs.length?Math.round(objs.filter(o=>o.team==='equipo').length/Math.max(1,objs.filter(o=>o.team).length)*100):null,status:objs.length?st(Math.round(objs.filter(o=>o.team==='equipo').length/Math.max(1,objs.filter(o=>o.team).length)*100),55,45):'nd',lectura:objs.length?'Roshan/Aegis/torres/barracas con timestamp':'N/D: objectives solo existe parseada',source:'OpenDota parseada',kind:'hecho'},
  ];
  return rows;
}
