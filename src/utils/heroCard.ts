import type { StratzMatch } from './stratzSnapshot';
export const heroCardPath=(id:number)=>`/hero-encyclopedia?hero=${Math.trunc(id)}`;
export const itemCardPath=(key:string)=>`/items?item=${encodeURIComponent(key)}`;
export interface HeroPersonalStratz{games:number;wins:number;positions:{position:number;games:number;wins:number}[];brackets:{bracket:number;games:number;wins:number}[]}
export function aggregateHeroStratz(matches:StratzMatch[]|null,heroId:number):HeroPersonalStratz{
 const mine=(matches||[]).filter(m=>m.heroId===heroId);
 const pos=new Map<number,{position:number;games:number;wins:number}>();
 const br=new Map<number,{bracket:number;games:number;wins:number}>();
 for(const m of mine){
  if(m.position){const e=pos.get(m.position)??{position:m.position,games:0,wins:0};e.games++;if(m.win)e.wins++;pos.set(m.position,e)}
  if(m.bracket!=null){const e=br.get(m.bracket)??{bracket:m.bracket,games:0,wins:0};e.games++;if(m.win)e.wins++;br.set(m.bracket,e)}
 }
 return{games:mine.length,wins:mine.filter(m=>m.win).length,positions:[...pos.values()].sort((a,b)=>b.games-a.games),brackets:[...br.values()].sort((a,b)=>b.games-a.games)};
}
export function phaseSample(items?:Record<string,number>|null){return Object.values(items||{}).reduce((a,b)=>a+(Number(b)||0),0)}
