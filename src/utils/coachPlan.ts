import type { MatchAutopsyResult } from './matchAutopsy';
export interface CoachAction { title: string; fact: string; action: string; kind: 'hecho'|'hipótesis'; }
/** Plan determinístico: cada acción nace de un hallazgo real de esta partida. */
export function buildCoachPlan(a: MatchAutopsyResult, heroName: string): CoachAction[] {
  const out: CoachAction[] = [];
  if (a.tippingPoint) out.push({ title: `Min ${a.tippingPoint.minute}: punto de quiebre`, fact: a.tippingPoint.observedFact || a.tippingPoint.description, action: `En la próxima partida con ${heroName}, antes de ese minuto revisa mapa y oro: si el swing se repite, no pelees sin visión ni objetivo a cambio.`, kind: a.tippingPoint.confidence === 'high' ? 'hecho' : 'hipótesis' });
  const sev = { danger: 0, warning: 1, info: 2 } as const;
  for (const f of [...a.findings].sort((x,y)=>sev[x.severity]-sev[y.severity]).slice(0,4)) {
    out.push({ title: f.title, fact: f.diagnostic?.observedFact || f.description, action: f.diagnostic?.interpretation || a.recommendations[out.length] || 'Corrige este punto antes que cualquier otro en la próxima partida.', kind: f.diagnostic?.confidence === 'high' ? 'hecho' : 'hipótesis' });
  }
  for (const r of a.recommendations) { if (out.length>=5) break; if (!out.some(o=>o.action===r)) out.push({ title:'Siguiente ajuste', fact:'Recomendación del motor de reglas para esta partida.', action:r, kind:'hipótesis' }); }
  return out.slice(0,5);
}
