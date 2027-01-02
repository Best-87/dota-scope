import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { CustomSelect, MobileTabSelect } from '../common/CustomSelect';
import ItemLinkedText from '../common/ItemLinkedText';
import {
  AlertTriangle,
  Flame,
  Eye,
  ShieldAlert,
  Crosshair,
  Lightbulb,
  CheckCircle2,
  Clock,
  Compass,
  Coins,
  Castle,
  Users,
  TrendingDown,
  Sparkles,
  Zap,
  HelpCircle,
  BookOpen,
  Brain,
  ChevronRight,
  Award,
  RefreshCcw,
  Settings2,
} from 'lucide-react';
import {
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import type { MatchDetail } from '../../api/types';
import {
  analyzeMatchLoss,
  type Finding,
  type DotaPosition,
  type RoleEvaluation,
} from '../../utils/matchAutopsy';
import HeroIcon from '../common/HeroIcon';
import { buildCoachPlan } from '../../utils/coachPlan';
import { useStratzMatches } from '../../hooks/useStratzMatches';
import { Area, ReferenceLine, ComposedChart, Line } from 'recharts';
import { advantageSeries, benchmarkRows, checkpoints, fmtTime, individualAudit, objectiveEvents, sumBy, tacticalFactors, teamfightSummaries, teamOf, visionBuckets } from '../../utils/diagnosisCharts';
import { laneLabel } from '../../utils/stratzSnapshot';
import type { MatchPlayer } from '../../api/types';
import { useConstants } from '../../hooks/useConstants';
import { useGeminiAnalysis } from '../../hooks/useGeminiAnalysis';
import { clearGeminiKey, getStoredGeminiKey, saveGeminiKey } from '../../config/ai';
import {
  type TeamRoleOverrides,
} from '../../utils/positionDetector';

interface MatchAutopsyProps {
  match: MatchDetail;
  focusAccountId?: number | null;
  onSelectTab?: (tab: 'scoreboard' | 'autopsy' | 'laning' | 'learning' | 'gold_xp' | 'wards' | 'items') => void;
  roleOverrides?: TeamRoleOverrides;
  onChangePlayerRole?: (teamIsRadiant: boolean, playerSlot: number, newPos: DotaPosition) => void;
  onResetRoles?: (teamIsRadiant: boolean) => void;
}

function buildRadarData(ts: {
  laning: number;
  vision: number | null;
  economy: number;
  teamfight: number;
  objectives: number | null;
}) {
  return [
    { subject: 'Líneas', score: ts.laning, missing: false },
    { subject: 'Visión', score: ts.vision ?? 0, missing: ts.vision === null },
    { subject: 'Economía', score: ts.economy, missing: false },
    { subject: 'Teamfight', score: ts.teamfight, missing: false },
    { subject: 'Objetivos', score: ts.objectives ?? 0, missing: ts.objectives === null },
  ];
}

function metricColor(status: 'good' | 'average' | 'poor' | 'bad' | 'unknown') {
  if (status === 'good') return '#34d399';
  if (status === 'average') return '#fbbf24';
  if (status === 'unknown') return '#64748b';
  return '#f87171';
}

export const MatchAutopsy: React.FC<MatchAutopsyProps> = ({
  match,
  focusAccountId,
  onSelectTab,
  roleOverrides,
  onChangePlayerRole,
  onResetRoles,
}) => {
  const { getHeroName, heroes } = useConstants();
  const [teamFilter, setTeamFilter] = useState<'auto' | 'radiant' | 'dire'>('auto');
  const [showLegend, setShowLegend] = useState(false);
  const [selectedRole, setSelectedRole] = useState<DotaPosition>(1);
  const [filterCategory, setFilterCategory] = useState('all');
  const [showKeySettings, setShowKeySettings] = useState(false);
  const [coachMode, setCoachMode] = useState<'botai'|'pollinations'|'gemini'>(() => { try { return (localStorage.getItem('dotascope_coach_mode') as any) || 'botai'; } catch { return 'botai'; } });
  const chooseCoach = (m: typeof coachMode) => { setCoachMode(m); try { localStorage.setItem('dotascope_coach_mode', m); } catch {} if (m !== 'botai') { analyzedRef.current=''; setTimeout(()=>analyze(match, autopsy, heroNameMap),100); } };
  const [keyInput, setKeyInput] = useState('');
  const analyzedRef = useRef<string>(''); // track which match+team was analyzed

  const { status: aiStatus, analysis: aiAnalysis, error: aiError, analyze, reset: resetAi } = useGeminiAnalysis();
  const stratz = useStratzMatches(focusAccountId ?? null);
  const stratzThisMatch = stratz.matches?.find((m) => m.matchId === match.match_id) ?? null;

  // Hero name map for Gemini prompt
  const heroNameMap = React.useMemo(() => {
    const m: Record<number, string> = {};
    if (heroes) Object.values(heroes).forEach((h) => { m[h.id] = h.localized_name; });
    return m;
  }, [heroes]);

  const autopsy = React.useMemo(() => {
    const forceTeam = teamFilter === 'radiant' ? true : teamFilter === 'dire' ? false : undefined;
    const isRadTarget =
      forceTeam !== undefined
        ? forceTeam
        : (() => {
            const p = match.players?.find((x) => focusAccountId && x.account_id === focusAccountId);
            if (p) return p.player_slot < 128;
            return !match.radiant_win;
          })();
    const teamOverrides = isRadTarget ? roleOverrides?.radiant : roleOverrides?.dire;
    return analyzeMatchLoss(match, focusAccountId, teamOverrides, forceTeam);
  }, [match, focusAccountId, teamFilter, roleOverrides]);

  const { isVictory, tippingPoint, findings, recommendations, roles, teamScores, targetTeamIsRadiant } = autopsy;

  // Auto-trigger Gemini when autopsy is ready (once per match+team combo)
  useEffect(() => {
    const key = `${match.match_id}-${targetTeamIsRadiant}`;
    if (analyzedRef.current === key) return;
    analyzedRef.current = key;
    // Small delay so UI renders first
    if (coachMode !== 'botai') { const t=setTimeout(()=>analyze(match, autopsy, heroNameMap),800); return ()=>clearTimeout(t); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.match_id, targetTeamIsRadiant]);

  const filteredFindings = findings.filter((f) =>
    filterCategory === 'all' ? true : f.category === filterCategory
  );
  const availablePositions = ([1, 2, 3, 4, 5] as DotaPosition[]).filter((pos) => Boolean(roles[pos]));
  const activeRoleEval = roles[selectedRole] ?? (availablePositions[0] ? roles[availablePositions[0]] : undefined);
  const radarData = buildRadarData(teamScores);

  const barData = activeRoleEval?.metrics.map((m) => ({
    name: m.label.length > 16 ? m.label.slice(0, 15) + '…' : m.label,
    fullLabel: m.label,
    value: m.status === 'unknown' ? 0 : (parseFloat(String(m.value)) || 0),
    displayValue: m.value,
    benchmark: m.status === 'unknown' ? 0 : (parseFloat(String(m.benchmark)) || 0),
    displayBenchmark: m.benchmark,
    status: m.status,
  })) ?? [];

  const getGradeBadge = (grade: RoleEvaluation['grade']) => ({
    S: 'bg-amber-400 text-slate-950 shadow-[0_0_12px_#f59e0b]',
    A: 'bg-emerald-500 text-white shadow-[0_0_10px_#10b981]',
    B: 'bg-sky-500 text-white',
    C: 'bg-indigo-500 text-white',
    D: 'bg-orange-500 text-white',
    F: 'bg-rose-600 text-white animate-pulse',
  }[grade] ?? 'bg-slate-700 text-white');

  const getCategoryIcon = (cat: Finding['category']) => {
    const m: Record<string, React.ReactNode> = {
      vision: <Eye className="w-4 h-4 text-amber-400" />,
      laning: <Compass className="w-4 h-4 text-sky-400" />,
      farming: <Coins className="w-4 h-4 text-emerald-400" />,
      items: <ShieldAlert className="w-4 h-4 text-purple-400" />,
      objectives: <Castle className="w-4 h-4 text-rose-400" />,
      macro: <Flame className="w-4 h-4 text-red-500" />,
    };
    return m[cat] ?? <Crosshair className="w-4 h-4 text-red-400" />;
  };

  const handleSaveKey = () => {
    saveGeminiKey(keyInput.trim());
    setShowKeySettings(false);
    resetAi();
    analyzedRef.current = '';
    setTimeout(() => analyze(match, autopsy, heroNameMap, keyInput.trim()), 200);
  };

  const handleClearKey = () => {
    clearGeminiKey();
    setKeyInput('');
    setShowKeySettings(false);
    resetAi();
    analyzedRef.current = '';
    setTimeout(() => analyze(match, autopsy, heroNameMap), 200);
  };

  const handleRetryAi = () => {
    resetAi();
    analyzedRef.current = '';
    analyze(match, autopsy, heroNameMap);
  };

  return (
    <div className="space-y-4">
      {/* ── Header Banner ── */}
      <div className={`border rounded-2xl p-4 sm:p-5 shadow-xl bg-black/85 ${isVictory ? 'border-emerald-500/30' : 'border-rose-500/40'}`}>
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <span className={`text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${isVictory ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border-rose-500/30'}`}>
                {isVictory ? 'Auditoría de Victoria' : 'Autopsia Táctica Integral'}
              </span>

              <div className="flex items-center gap-1 bg-[#0d0b09]/80 p-0.5 rounded-lg border border-[#D6AD55]/18 ml-1">
                <button type="button" onClick={() => setTeamFilter('radiant')}
                  className={`text-[11px] font-bold px-2 py-0.5 rounded transition ${targetTeamIsRadiant ? 'bg-emerald-500 text-slate-950 font-black' : 'text-gray-400 hover:text-white'}`}>
                  Radiant {match.radiant_win ? '🏆' : '💀'}
                </button>
                <button type="button" onClick={() => setTeamFilter('dire')}
                  className={`text-[11px] font-bold px-2 py-0.5 rounded transition ${!targetTeamIsRadiant ? 'bg-rose-600 text-white font-black' : 'text-gray-400 hover:text-white'}`}>
                  Dire {!match.radiant_win ? '🏆' : '💀'}
                </button>
              </div>

              <button type="button" onClick={() => setShowLegend((p) => !p)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold border transition ml-1 ${showLegend ? 'bg-amber-500/25 text-amber-300 border-amber-500/50' : 'bg-[#0d0b09]/80 text-gray-300 border-[#D6AD55]/18 hover:text-white hover:bg-slate-800'}`}>
                <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
                {showLegend ? 'Ocultar' : '📖 Leyenda'}
              </button>
            </div>

            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              {isVictory ? 'Qué salió bien y qué pulir' : 'Por qué se perdió'}
            </h2>

            <div className="flex flex-wrap gap-1.5 mt-3 text-[11px] font-bold">
              <span className="px-2 py-1 rounded-full bg-[#D6AD55] text-black">Diagnóstico reorganizado · preview</span>
              <span className="px-2 py-1 rounded-full border border-[#D6AD55]/40 text-[#ECCA7D]">OpenDota {autopsy.hasParsedTelemetry ? '· parseada' : '· sin parsear'}</span>
              <span className="px-2 py-1 rounded-full border border-[#D6AD55]/40 text-[#ECCA7D]">STRATZ {stratzThisMatch ? (stratz.live ? '· en vivo' : '· snapshot') + ` · pos ${stratzThisMatch.position ?? '—'} · ${laneLabel(stratzThisMatch.lane)}` : '· sin esta partida'}</span>
              <span className="px-2 py-1 rounded-full border border-white/15 text-[#A6A09A]">Objetivos {match.objectives?.length || 'N/D'} · Peleas {match.teamfights?.length || 'N/D'}</span>
            </div>
            <p className="text-[11px] text-[#A6A09A] mt-2">Hecho = dato observado de la fuente citada. Hipótesis = interpretación; la causa de un quiebre no la confirma la curva sola. Lo que falte sin parsear se declara N/D, no se inventa.</p>
            <nav className="flex flex-wrap gap-1.5 mt-3 text-[11px] font-bold" aria-label="Secciones del diagnóstico">
              {[['#diag-resumen','1 Resumen'],['#diag-quiebre','2 Quiebre'],['#diag-evidencia','3 Evidencia'],['#diag-auditoria','4 Auditoría'],['#diag-factores','5 Factores'],['#diag-coach','6 Coach']].map(([href,label]) => (
                <a key={href} href={href} className="px-2.5 py-1 rounded-full border border-[#D6AD55]/30 text-[#ECCA7D] hover:bg-[#D6AD55]/15 transition">{label}</a>
              ))}
            </nav>
          </div>

        </div>
      </div>



      {/* ── 1 · Resumen del equipo: radar + índices ── */}
      <section id="diag-resumen" className="bg-black/80 border border-[#D6AD55]/25 rounded-2xl p-4 shadow-xl">
        <div className="flex justify-between gap-2 flex-wrap mb-2">
          <h3 className="text-base font-bold text-white tracking-tight">1 · Resumen del equipo</h3>
          <span className="text-[10px] text-[#A6A09A]">Índices heurísticos 0–100 · OpenDota · N/D declarado</span>
        </div>
        <div className="grid sm:grid-cols-2 gap-4 items-center">
          <div className="flex flex-col items-center">
            <div className="w-full h-44">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} margin={{ top: 4, right: 20, bottom: 4, left: 20 }}>
                  <PolarGrid stroke="#334155" />
                  <PolarAngleAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 600 }} />
                  <Radar name="Equipo" dataKey="score" stroke={isVictory ? '#34d399' : '#f87171'} fill={isVictory ? '#34d399' : '#f87171'} fillOpacity={0.25} strokeWidth={2} />
                  <Tooltip content={({ payload }) => {
                    if (!payload?.length) return null;
                    const d = payload[0].payload as { subject: string; score: number; missing?: boolean };
                    const color = d.missing ? '#94a3b8' : d.score >= 75 ? '#34d399' : d.score >= 50 ? '#fbbf24' : '#f87171';
                    return (
                      <div className="bg-[#0d0b09] border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono">
                        <span className="text-gray-400">{d.subject}: </span>
                        <span style={{ color }}>{d.missing ? 'N/D (sin dato)' : `${d.score}/100`}</span>
                      </div>
                    );
                  }} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
            <span className="text-[10px] font-mono text-gray-500 text-center">
              {autopsy.hasParsedTelemetry ? 'Con telemetría parseada' : 'Estimación sin replay (Visión N/D)'}
            </span>
          </div>

          <div className="space-y-2">
            {([['Líneas', teamScores.laning], ['Visión', teamScores.vision], ['Economía', teamScores.economy], ['Peleas', teamScores.teamfight], ['Objetivos', teamScores.objectives]] as const).map(([label, v]) => (
              <div key={label} className="text-xs">
                <div className="flex justify-between"><span className="text-[#F4F0E8] font-bold">{label}</span><span className="font-mono text-[#ECCA7D]">{v ?? 'N/D'}{v != null ? '/100' : ''}</span></div>
                <div className="h-2 rounded bg-white/10 mt-0.5 overflow-hidden"><div className={`h-full rounded ${v == null ? 'bg-gray-600' : v >= 75 ? 'bg-emerald-400' : v >= 50 ? 'bg-[#D6AD55]' : 'bg-rose-400'}`} style={{ width: `${v ?? 0}%` }} /></div>
              </div>
            ))}
            <p className="text-[10px] text-[#A6A09A]">El radar y las barras dicen lo mismo: la forma se ve en el radar, el número exacto en la barra.</p>
          </div>
        </div>
      </section>

      {/* ── Legend (collapsible) ── */}
      {showLegend && (
        <div className="bg-slate-900/95 border-2 border-amber-500/30 rounded-2xl p-4 sm:p-5 shadow-2xl space-y-5">
          <div className="flex items-center justify-between border-b border-[#D6AD55]/18 pb-3">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-bold text-white">Leyenda de Evaluación Táctica</h3>
            </div>
            <button onClick={() => setShowLegend(false)} className="text-xs font-semibold text-gray-400 hover:text-white px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 transition">Cerrar ✕</button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
            {[
              { g: 'S', range: '88–100', cls: 'bg-amber-400 text-slate-950 shadow-[0_0_8px_#f59e0b]', desc: 'Impecable' },
              { g: 'A', range: '75–87', cls: 'bg-emerald-500 text-white', desc: 'Muy bueno' },
              { g: 'B', range: '62–74', cls: 'bg-sky-500 text-white', desc: 'Aceptable' },
              { g: 'C', range: '48–61', cls: 'bg-indigo-500 text-white', desc: 'Deficiente' },
              { g: 'D', range: '35–47', cls: 'bg-orange-500 text-white', desc: 'Crítico' },
              { g: 'F', range: '<35', cls: 'bg-rose-600 text-white', desc: 'Colapso' },
            ].map(({ g, range, cls, desc }) => (
              <div key={g} className="bg-[#0d0b09]/70 border border-[#D6AD55]/18 rounded-xl p-2.5 flex items-center gap-2">
                <span className={`w-7 h-7 rounded-lg font-black flex items-center justify-center font-mono text-sm flex-shrink-0 ${cls}`}>{g}</span>
                <div><div className="font-bold text-gray-200">{range}</div><div className="text-gray-500 text-[10px]">{desc}</div></div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-[11px]">
            {[
              { k: 'Líneas', v: 'Rendimiento en laning phase (si hay telemetría)' },
              { k: 'Visión', v: 'Wards colocados (N/D si falta parseo)' },
              { k: 'Economía', v: 'GPM/XPM contextual al rol y duración' },
              { k: 'Teamfight', v: 'KDA y participación en kills' },
              { k: 'Objetivos', v: 'Daño a torres registrado (N/D si ausente)' },
            ].map(({ k, v }) => (
              <div key={k} className="bg-[#0d0b09]/70 border border-[#D6AD55]/18 rounded-xl p-2.5">
                <div className="font-bold text-gray-200 mb-0.5">{k}</div>
                <div className="text-gray-500 leading-relaxed">{v}</div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-gray-400 italic">
            Nota: Las puntuaciones y letras (S–F) son índices heurísticos orientativos basados en métricas disponibles, no mediciones científicas absolutas.
          </p>
        </div>
      )}

      {/* ── 2 · Punto de quiebre ── */}
      {tippingPoint && (
        <section id="diag-quiebre" className="bg-gradient-to-r from-rose-950/60 via-black to-black border border-rose-500/50 rounded-2xl p-4 sm:p-5 shadow-2xl">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center flex-shrink-0">
              <Flame className="w-6 h-6 text-rose-400 animate-pulse" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="text-xs font-black uppercase tracking-wider text-rose-400 bg-rose-500/20 px-2 py-0.5 rounded">2 · Punto de Quiebre Económico</span>
                <span className="text-xs font-mono text-gray-400 flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-gray-500" /> Minuto {tippingPoint.minute}:00</span>
                {tippingPoint.confidence && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-gray-300">
                    Confianza: {tippingPoint.confidence === 'high' ? 'alta' : tippingPoint.confidence === 'medium' ? 'media' : 'baja'}
                  </span>
                )}
              </div>
              <h3 className="text-base font-bold text-white tracking-tight">El momento que inclinó la economía</h3>
              {tippingPoint.observedFact ? (
                <div className="mt-2 space-y-1 text-sm">
                  <p className="text-gray-200">
                    <span className="text-xs font-bold uppercase tracking-wider text-sky-400 mr-1.5">Dato observado:</span>
                    {tippingPoint.observedFact}
                  </p>
                  {tippingPoint.interpretation && (
                    <details><summary className="cursor-pointer text-xs font-bold text-[#d6ad55]">Interpretación</summary>
                    <p className="text-gray-400 text-xs leading-relaxed mt-1">{tippingPoint.interpretation}</p></details>
                  )}
                </div>
              ) : (
                <p className="text-sm text-gray-300 mt-2 leading-relaxed">{tippingPoint.description}</p>
              )}
              <div className="mt-3 flex items-center gap-2 text-xs font-mono text-rose-300">
                <span>Variación neta:</span>
                <strong className="text-rose-400">-{tippingPoint.goldSwing.toLocaleString()} Oro</strong>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── 3 · Evidencia de la partida (OpenDota/STRATZ) ── */}
      {(() => {
        const team = teamOf(match, targetTeamIsRadiant);
        const rival = teamOf(match, !targetTeamIsRadiant);
        const adv = advantageSeries(match, targetTeamIsRadiant);
        const vision = visionBuckets(match, targetTeamIsRadiant);
        const checks = checkpoints(match, targetTeamIsRadiant);
        const objectives = objectiveEvents(match, targetTeamIsRadiant);
        const fights = teamfightSummaries(match, targetTeamIsRadiant);
        const focusPlayer = match.players?.find((p) => focusAccountId && p.account_id === focusAccountId);
        const benches = benchmarkRows(focusPlayer);
        const cmpRows: Array<[string, number, number]> = [
          ['Daño a héroes', sumBy(team, (p) => p.hero_damage), sumBy(rival, (p) => p.hero_damage)],
          ['Daño a torres', sumBy(team, (p) => p.tower_damage), sumBy(rival, (p) => p.tower_damage)],
          ['Curación', sumBy(team, (p) => p.hero_healing), sumBy(rival, (p) => p.hero_healing)],
          ['Patrimonio neto', sumBy(team, (p) => p.net_worth), sumBy(rival, (p) => p.net_worth)],
          ['Last hits', sumBy(team, (p) => p.last_hits), sumBy(rival, (p) => p.last_hits)],
          ['Denies', sumBy(team, (p) => p.denies), sumBy(rival, (p) => p.denies)],
          ['Observer wards', sumBy(team, (p) => p.obs_placed), sumBy(rival, (p) => p.obs_placed)],
          ['Sentry wards', sumBy(team, (p) => p.sen_placed), sumBy(rival, (p) => p.sen_placed)],
          ['Camps stackeados', sumBy(team, (p) => p.camps_stacked), sumBy(rival, (p) => p.camps_stacked)],
          ['Stuns (s)', Math.round(sumBy(team, (p) => p.stuns)), Math.round(sumBy(rival, (p) => p.stuns))],
        ];
        const keyHeroes: Array<[string, MatchPlayer | undefined, string]> = [
          ['Más daño a héroes', [...(match.players || [])].sort((a, b) => (b.hero_damage || 0) - (a.hero_damage || 0))[0], ''],
          ['Más daño a torres', [...(match.players || [])].sort((a, b) => (b.tower_damage || 0) - (a.tower_damage || 0))[0], ''],
          ['Más visión (wards)', [...(match.players || [])].sort((a, b) => ((b.obs_placed || 0) + (b.sen_placed || 0)) - ((a.obs_placed || 0) + (a.sen_placed || 0)))[0], ''],
          ['Mayor patrimonio', [...(match.players || [])].sort((a, b) => (b.net_worth || 0) - (a.net_worth || 0))[0], ''],
        ].map(([label, p]) => [label, p, p ? (label.startsWith('Más daño a héroes') ? `${(p.hero_damage || 0).toLocaleString()} daño` : label.startsWith('Más daño a torres') ? `${(p.tower_damage || 0).toLocaleString()} a torres` : label.startsWith('Más visión') ? `${(p.obs_placed || 0) + (p.sen_placed || 0)} wards` : `${(p.net_worth || 0).toLocaleString()} NW`) : ''] as [string, MatchPlayer | undefined, string]);
        const maxHeroDmg = Math.max(1, ...(match.players || []).map((p) => p.hero_damage || 0));
        const title = (t: string, src: string) => (
          <div className="flex justify-between gap-2 text-xs"><strong className="text-[#F4F0E8]">{t}</strong><span className="text-[#A6A09A] text-right">{src}</span></div>
        );
        return (
      <section id="diag-evidencia" className="bg-black/80 border border-[#D6AD55]/25 rounded-2xl p-4 shadow-xl space-y-4">
        <div className="flex justify-between gap-2 flex-wrap"><h3 className="text-base font-bold text-white tracking-tight">3 · Evidencia de la partida</h3><span className="text-[10px] text-[#A6A09A]">Curva, equipo vs rival, jugadores, visión, objetivos · hecho ≠ hipótesis</span></div>
        {adv.length > 2 ? (
          <div>
            {title('Ventaja de oro y XP por minuto', 'OpenDota · hecho · dorado oro, blanco XP')}
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={adv} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#2a2418" strokeDasharray="3 3" />
                  <XAxis dataKey="min" stroke="#A6A09A" fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis stroke="#A6A09A" fontSize={10} tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                  <Tooltip contentStyle={{ background: '#0d0b09', border: '1px solid #D6AD55', borderRadius: 10, fontSize: 12 }} formatter={(v: any, name: any) => [`${Number(v).toLocaleString()}`, name === 'oro' ? 'Ventaja oro' : 'Ventaja XP']} labelFormatter={(m: any) => `Minuto ${m}`} />
                  <ReferenceLine y={0} stroke="#D6AD55" strokeDasharray="4 4" />
                  {tippingPoint && <ReferenceLine x={tippingPoint.minute} stroke="#f87171" label={{ value: 'quiebre', fill: '#f87171', fontSize: 10, position: 'insideTopRight' }} />}
                  <Area type="monotone" dataKey="oro" stroke="#D6AD55" fill="#D6AD55" fillOpacity={0.22} strokeWidth={2} connectNulls />
                  <Line type="monotone" dataKey="xp" stroke="#F4F0E8" strokeWidth={1.5} strokeDasharray="5 3" dot={false} connectNulls />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : <p className="text-xs text-[#A6A09A]">Sin serie oro/XP: partida sin parsear en OpenDota. Solicita el parseo para ver el gráfico.</p>}

        <div className="space-y-1.5">
          {title('Tu equipo vs rival', 'OpenDota · dorado izquierda equipo, rojo derecha rival, centro = empate visual')}
          {cmpRows.map(([label, a, b]) => { const max = Math.max(a, b, 1); return (
            <div key={label} className="text-xs">
              <div className="flex justify-between"><span className="text-[#F4F0E8] font-bold">{label}</span><span className="text-[#A6A09A]">{a.toLocaleString()} vs {b.toLocaleString()}</span></div>
              <div className="flex items-center mt-0.5" role="img" aria-label={`${label}: equipo ${a.toLocaleString()}, rival ${b.toLocaleString()}`}><div className="flex-1 flex justify-end"><div className="h-2 rounded-l bg-[#D6AD55]" style={{ width: `${(a / max) * 100}%` }} /></div><div className="w-px h-3 bg-white/40" /><div className="flex-1"><div className="h-2 rounded-r bg-rose-500/70" style={{ width: `${(b / max) * 100}%` }} /></div></div>
            </div>); })}
        </div>

        <div>
          {title('Jugadores: daño, economía y rol', stratzThisMatch ? 'OpenDota + STRATZ pos/línea de tu cuenta' : 'OpenDota')}
          <div className="overflow-x-auto mt-1"><table className="w-full min-w-[560px] text-[11px] text-[#F4F0E8]">
            <thead><tr className="text-[#A6A09A] text-left"><th className="py-1 pr-2">Héroe</th><th className="pr-2">K/D/A</th><th className="pr-2">GPM/XPM</th><th className="pr-2">NW</th><th className="pr-2 w-[34%]">Daño héroe</th><th>Torres</th></tr></thead>
            <tbody>{[...team, ...rival].map((p) => (
              <tr key={p.player_slot} className={`border-t border-white/5 ${focusPlayer && p.player_slot === focusPlayer.player_slot ? 'bg-[#D6AD55]/10' : ''}`}>
                <td className="py-1 pr-2 font-bold">{getHeroName(p.hero_id)}{(p.player_slot < 128) === targetTeamIsRadiant ? '' : ' · rival'}{focusPlayer && p.player_slot === focusPlayer.player_slot && stratzThisMatch ? ` · pos ${stratzThisMatch.position ?? '—'} ${laneLabel(stratzThisMatch.lane)}` : ''}</td>
                <td className="pr-2">{p.kills}/{p.deaths}/{p.assists}</td>
                <td className="pr-2">{p.gold_per_min}/{p.xp_per_min}</td>
                <td className="pr-2">{(p.net_worth || 0).toLocaleString()}</td>
                <td className="pr-2"><div className="flex items-center gap-1"><div className="h-2 rounded bg-[#D6AD55]" style={{ width: `${((p.hero_damage || 0) / maxHeroDmg) * 70}%` }} /><span>{(p.hero_damage || 0).toLocaleString()}</span></div></td>
                <td>{(p.tower_damage || 0).toLocaleString()}</td>
              </tr>))}</tbody>
          </table></div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {keyHeroes.map(([label, p, val]) => (
            <div key={label} className="bg-[#0d0b09] border border-[#D6AD55]/20 rounded-xl p-2 text-xs">
              <div className="text-[10px] uppercase tracking-wide text-[#A6A09A]">{label}</div>
              <div className="font-black text-[#F4F0E8]">{p ? getHeroName(p.hero_id) : 'N/D'}</div>
              <div className="text-[#ECCA7D]">{val}</div>
            </div>))}
        </div>

        {vision.length ? (
          <div>
            {title('Visión por tramo de 10 min', 'OpenDota obs_log/sen_log · parseada')}
            <div className="h-32 w-full"><ResponsiveContainer width="100%" height="100%">
              <BarChart data={vision} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#2a2418" strokeDasharray="3 3" />
                <XAxis dataKey="tramo" stroke="#A6A09A" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis stroke="#A6A09A" fontSize={10} tickLine={false} axisLine={false} width={28} allowDecimals={false} />
                <Tooltip contentStyle={{ background: '#0d0b09', border: '1px solid #D6AD55', borderRadius: 10, fontSize: 12 }} />
                <Bar dataKey="obsEquipo" name="Obs equipo" stackId="eq" fill="#D6AD55" />
                <Bar dataKey="senEquipo" name="Sen equipo" stackId="eq" fill="#ECCA7D" />
                <Bar dataKey="obsRival" name="Obs rival" stackId="rv" fill="#f87171" />
                <Bar dataKey="senRival" name="Sen rival" stackId="rv" fill="#fb923c" />
              </BarChart>
            </ResponsiveContainer></div>
          </div>
        ) : <p className="text-xs text-[#A6A09A]">Visión por tiempo N/D: sin obs_log/sen_log (partida sin parsear). Arriba sí ves wards totales si OpenDota los trae.</p>}

        {checks.length > 0 && (
          <div>
            {title('Checkpoints de economía', 'OpenDota gold_t/xp_t/lh_t · equipo vs rival')}
            <div className="overflow-x-auto mt-1"><table className="w-full min-w-[480px] text-[11px] text-[#F4F0E8]">
              <thead><tr className="text-[#A6A09A] text-left"><th className="py-1 pr-2">Min</th><th className="pr-2">Oro acumulado</th><th className="pr-2">XP acumulada</th><th>Last hits</th></tr></thead>
              <tbody>{checks.map((c) => (
                <tr key={c.min} className="border-t border-white/5"><td className="py-1 pr-2 font-bold">{c.min}</td>
                  <td className="pr-2">{c.oroEquipo?.toLocaleString() ?? 'N/D'} vs {c.oroRival?.toLocaleString() ?? 'N/D'}</td>
                  <td className="pr-2">{c.xpEquipo?.toLocaleString() ?? 'N/D'} vs {c.xpRival?.toLocaleString() ?? 'N/D'}</td>
                  <td>{c.lhEquipo ?? 'N/D'} vs {c.lhRival ?? 'N/D'}</td></tr>))}</tbody>
            </table></div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            {title('Línea de tiempo de objetivos', objectives.length ? 'OpenDota objectives · parseada' : 'N/D sin parsear')}
            {objectives.length ? <ul className="mt-1 space-y-1 text-xs text-[#F4F0E8] max-h-44 overflow-y-auto pr-1">
              {objectives.map((o, i) => <li key={i} className="flex justify-between gap-2 border-b border-white/5 pb-1"><span><strong className="text-[#ECCA7D]">{fmtTime(o.time)}</strong> {o.label}</span><span className={o.team === 'equipo' ? 'text-[#D6AD55]' : 'text-rose-300'}>{o.team ?? ''}</span></li>)}
            </ul> : <p className="text-xs text-[#A6A09A] mt-1">Sin objectives: Roshan/torres con hora solo existen en partida parseada.</p>}
          </div>
          <div>
            {title('Peleas de equipo', fights.length ? 'OpenDota teamfights · parseada' : 'N/D sin parsear')}
            {fights.length ? <ul className="mt-1 space-y-1 text-xs text-[#F4F0E8] max-h-44 overflow-y-auto pr-1">
              {fights.map((f, i) => <li key={i} className="border-b border-white/5 pb-1"><strong className="text-[#ECCA7D]">{fmtTime(f.start)}–{fmtTime(f.end)}</strong> · {f.deaths} muertes · oro {f.goldEquipo.toLocaleString()} vs {f.goldRival.toLocaleString()} · XP {f.xpEquipo.toLocaleString()} vs {f.xpRival.toLocaleString()}</li>)}
            </ul> : <p className="text-xs text-[#A6A09A] mt-1">Sin teamfights: solo existen en partida parseada.</p>}
          </div>
        </div>

        {benches.length > 0 && focusPlayer && (
          <div>
            {title(`Benchmarks de ${getHeroName(focusPlayer.hero_id)} (percentil vs héroe)`, 'OpenDota benchmarks')}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mt-1">
              {benches.map((b) => (
                <div key={b.label} className="bg-[#0d0b09] border border-[#D6AD55]/20 rounded-xl p-2 text-xs">
                  <div className="flex justify-between"><span className="text-[#A6A09A]">{b.label}</span><strong className="text-[#F4F0E8]">p{b.pct}</strong></div>
                  <div className="h-1.5 rounded bg-white/10 mt-1"><div className="h-full rounded bg-[#D6AD55]" style={{ width: `${b.pct}%` }} /></div>
                  <div className="text-[#A6A09A] mt-0.5">{typeof b.raw === 'number' ? b.raw.toLocaleString(undefined, { maximumFractionDigits: 1 }) : b.raw}</div>
                </div>))}
            </div>
          </div>
        )}
      </section>
        );
      })()}

      {/* ── 4 · Auditoría individual ── */}
      <section id="diag-auditoria" className="bg-black/80 border border-[#D6AD55]/25 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-red-500" />
            <h3 className="text-lg font-bold text-white tracking-tight">4 · Auditoría Individual (Roles 1–5)</h3>
          </div>
          {onResetRoles &&
            Boolean(
              (targetTeamIsRadiant ? roleOverrides?.radiant : roleOverrides?.dire) &&
                Object.keys(
                  (targetTeamIsRadiant ? roleOverrides?.radiant : roleOverrides?.dire) || {}
                ).length > 0
            ) && (
              <button
                type="button"
                onClick={() => onResetRoles(targetTeamIsRadiant)}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-950/50 hover:bg-blue-900/50 border border-blue-500/30 text-blue-300 transition"
              >
                Restaurar roles automáticos
              </button>
            )}
        </div>

        {availablePositions.length === 0 ? (
          <div className="bg-[#0d0b09]/70 border border-[#D6AD55]/18 rounded-xl p-4 text-xs text-gray-400">
            Posiciones indeterminadas por falta de datos de jugadores en esta partida.
          </div>
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {([1, 2, 3, 4, 5] as DotaPosition[]).map((pos) => {
            const role = roles[pos];
            if (!role) return null;
            const isSelected = activeRoleEval?.position === pos;
            const labels: Record<DotaPosition, string> = { 1: 'HC · Carry', 2: 'Mid · Medio', 3: 'Offlane', 4: 'Soft Support', 5: 'Hard Support' };
            return (
              <button key={pos} type="button" onClick={() => setSelectedRole(pos)}
                className={`p-3 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer ${isSelected ? 'bg-[#D6AD55]/15 border-[#D6AD55] ring-2 ring-[#D6AD55]/50 shadow-xl scale-[1.02]' : 'bg-[#0d0b09]/70 border-[#D6AD55]/18 hover:border-slate-700 hover:bg-slate-900/40'}`}>
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <span className="text-[11px] font-bold text-gray-300 font-mono block">POS {pos}</span>
                    <span className="text-[10px] text-red-400 font-semibold block">{labels[pos]}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {role.positionConfidence && role.positionConfidence !== 'high' && (
                      <span
                        className={`text-[9px] font-mono font-bold px-1 py-0.5 rounded ${role.positionConfidence === 'medium' ? 'bg-amber-900/50 text-amber-400' : 'bg-rose-900/50 text-rose-400'}`}
                        title={role.positionReason || 'Confianza de posición baja'}
                      >
                        {role.positionConfidence === 'medium' ? '~Pos' : '?Pos'}
                      </span>
                    )}
                    <span className={`text-xs font-mono font-black ${role.score >= 75 ? 'text-emerald-400' : role.score >= 50 ? 'text-amber-400' : 'text-rose-400'}`}>
                      {role.score}<span className="text-[9px] text-gray-500 font-normal">/100</span>
                    </span>
                    <span className={`w-6 h-6 rounded-md font-black text-xs flex items-center justify-center font-mono ${getGradeBadge(role.grade)}`}>{role.grade}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <HeroIcon heroId={role.heroId} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-gray-200 truncate">{getHeroName(role.heroId)}</div>
                    <div className="text-[10px] text-gray-500 truncate">{role.playerName}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        )}


        {/* Role Detail */}
        {activeRoleEval && (
          <div className="bg-[#0d0b09]/80 border border-[#D6AD55]/18/80 rounded-2xl p-5 space-y-5">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-[#D6AD55]/18 pb-4">
              <div className="flex items-center gap-3.5 flex-1 min-w-0">
                <HeroIcon heroId={activeRoleEval.heroId} size="lg" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-800 text-red-400 font-mono">Posición {activeRoleEval.position}</span>
                    {activeRoleEval.isManualOverride && (
                      <span className="text-xs px-2 py-0.5 rounded bg-blue-900/50 text-blue-400 font-mono">Manual</span>
                    )}
                    {activeRoleEval.positionConfidence && activeRoleEval.positionConfidence !== 'high' && !activeRoleEval.isManualOverride && (
                      <span className={`text-xs px-2 py-0.5 rounded font-mono ${activeRoleEval.positionConfidence === 'medium' ? 'bg-amber-900/50 text-amber-400' : 'bg-rose-900/50 text-rose-400'}`}>
                        {activeRoleEval.positionConfidence === 'medium' ? 'Confianza media' : 'Confianza baja'}
                      </span>
                    )}
                    <h4 className="text-base font-bold text-white">{activeRoleEval.positionName} — {getHeroName(activeRoleEval.heroId)}</h4>
                  </div>
                  <div className="text-xs text-gray-400 mt-1 flex items-center gap-1.5 flex-wrap">
                    <span>Jugador:</span>
                    {activeRoleEval.accountId ? (
                      <Link
                        to={`/dashboard/${activeRoleEval.accountId}`}
                        className="text-red-400 hover:text-red-300 font-bold underline transition"
                      >
                        {activeRoleEval.playerName}
                      </Link>
                    ) : (
                      <strong className="text-gray-200">{activeRoleEval.playerName}</strong>
                    )}
                    {onChangePlayerRole && (
                      <label className="inline-flex items-center gap-1.5 ml-2 text-[11px] text-gray-400">
                        <span>Reasignar rol:</span>
                        <CustomSelect value={activeRoleEval.position} onChange={(v) => {
                            const nextPos = Number(v) as DotaPosition;
                            onChangePlayerRole(targetTeamIsRadiant, activeRoleEval.playerSlot, nextPos);
                            setSelectedRole(nextPos);
                          }} options={[{ value: 1, label: "Pos 1 · Carry" }, { value: 2, label: "Pos 2 · Mid" }, { value: 3, label: "Pos 3 · Offlane" }, { value: 4, label: "Pos 4 · Soft Supp" }, { value: 5, label: "Pos 5 · Hard Supp" }]} className="bg-slate-900 border border-slate-700 rounded-md px-1.5 py-0.5 text-[11px] font-mono text-white outline-none focus:border-blue-500" />
                      </label>
                    )}
                  </div>
                  {activeRoleEval.positionReason && (
                    <div className="text-[10px] text-gray-500 mt-0.5 italic">
                      Asignación: {activeRoleEval.positionReason}
                    </div>
                  )}

                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <span className="text-[11px] text-gray-400 block">
                    {activeRoleEval.isHeuristic ? 'Índice heurístico' : 'Puntaje orientativo'}
                  </span>
                  <span className="text-xl sm:text-2xl font-black font-mono text-white">{activeRoleEval.score}<span className="text-xs text-gray-500 font-normal"> /100</span></span>
                  <span
                    className="block text-[10px] font-mono text-gray-500"
                    title="Margen estimado según disponibilidad de replay parseado y certeza de rol"
                  >
                    {!autopsy.hasParsedTelemetry
                      ? '±18 pts (sin parsear)'
                      : activeRoleEval.positionConfidence === 'low'
                        ? '±15 pts (rol inferido)'
                        : activeRoleEval.positionConfidence === 'medium'
                          ? '±12 pts'
                          : '±8 pts'}
                  </span>
                </div>
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-black text-2xl font-mono shadow-xl ${getGradeBadge(activeRoleEval.grade)}`}>{activeRoleEval.grade}</div>
              </div>
            </div>

            {activeRoleEval.scoreFactors && activeRoleEval.scoreFactors.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-gray-500 font-semibold mr-1">Factores del índice:</span>
                {activeRoleEval.scoreFactors.map((factor, idx) => (
                  <span key={idx} className="px-2 py-0.5 rounded-md bg-slate-900 border border-[#D6AD55]/18 text-gray-300 font-mono">
                    {factor}
                  </span>
                ))}
              </div>
            )}

            {(() => { const ap = match.players?.find((p) => p.player_slot === activeRoleEval.playerSlot); const isFocus = !!focusAccountId && ap?.account_id === focusAccountId; const rows = individualAudit(match, ap, isFocus && stratzThisMatch ? { position: stratzThisMatch.position ?? null, lane: laneLabel(stratzThisMatch.lane), live: !!stratz.live } : null); return (
              <div className="rounded-2xl border border-[#D6AD55]/25 bg-black/40 p-3 space-y-2">
                <div className="flex justify-between gap-2 flex-wrap"><strong className="text-sm text-[#F4F0E8]">Auditoría renovada · evidencia</strong><span className="text-[10px] text-[#A6A09A]">OpenDota + STRATZ · hecho ≠ hipótesis · N/D declarado</span></div>
                {rows.map((r) => (<div key={r.label} className="grid grid-cols-[110px_1fr_auto] gap-2 items-center text-[11px]"><span className="text-gray-400 font-bold">{r.label}</span><span><span className="block h-2 rounded bg-white/10 overflow-hidden"><span className={`block h-full ${r.status==='good'?'bg-emerald-400':r.status==='poor'?'bg-rose-400':r.status==='nd'?'bg-gray-600':'bg-[#D6AD55]'}`} style={{width:`${r.pct??0}%`}} /></span><span className="text-gray-400">{r.detail} · {r.source} · {r.kind}</span></span><strong className="text-[#ECCA7D] font-mono">{r.value}</strong></div>))}
              </div>); })()}

            <details><summary className="cursor-pointer text-sm font-bold text-[#d6ad55] py-1">Detalle del rol: métricas, alertas y aciertos</summary><div className="space-y-4 mt-2">
            {/* BarChart */}
            {barData.length > 0 && (
              <div>
                <h5 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">Métricas vs. Referencia Contextual</h5>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barData} layout="vertical" margin={{ top: 0, right: 70, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                      <XAxis type="number" domain={[0, 'dataMax']} stroke="#475569" fontSize={10} tickLine={false} axisLine={false} />
                      <YAxis type="category" dataKey="name" stroke="#475569" fontSize={10} tickLine={false} axisLine={false} width={95} />
                      <Tooltip content={({ payload }) => {
                        if (!payload?.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="bg-[#0d0b09] border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono space-y-1">
                            <div className="text-gray-300 font-bold">{d.fullLabel}</div>
                            <div><span className="text-gray-400">Valor: </span><span style={{ color: metricColor(d.status) }}>{d.displayValue}</span></div>
                            <div><span className="text-gray-400">Ref.: </span><span className="text-gray-300">{d.displayBenchmark}</span></div>
                          </div>
                        );
                      }} />
                      <Bar dataKey="benchmark" fill="#334155" radius={[0, 3, 3, 0]} barSize={7} />
                      <Bar dataKey="value" barSize={7} radius={[0, 3, 3, 0]}>
                        {barData.map((e, i) => <Cell key={i} fill={metricColor(e.status)} fillOpacity={0.9} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex items-center flex-wrap gap-4 text-[10px] text-gray-500 font-mono mt-1">
                  <span className="flex items-center gap-1"><span className="w-3 h-1.5 rounded bg-slate-600 inline-block" /> Ref.</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-1.5 rounded bg-emerald-400 inline-block" /> Bueno</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-1.5 rounded bg-amber-400 inline-block" /> Regular</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-1.5 rounded bg-rose-400 inline-block" /> Bajo</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-1.5 rounded bg-slate-500 inline-block" /> N/D (sin dato)</span>
                </div>
              </div>
            )}

            {/* Fallos, diagnósticos y aciertos */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="bg-rose-950/20 border border-rose-500/30 rounded-xl p-4 space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-rose-400 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Diagnósticos y Alertas</span>
                {activeRoleEval.structuredDiagnostics && activeRoleEval.structuredDiagnostics.length > 0 ? (
                  <ul className="space-y-2.5 text-xs text-gray-300">
                    {activeRoleEval.structuredDiagnostics.map((d, i) => (
                      <li key={i} className="bg-[#0d0b09]/60 border border-[#D6AD55]/18/80 rounded-lg p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-gray-400">
                          <span>{d.ruleApplied}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-gray-300">
                            Confianza: {d.confidence === 'high' ? 'alta' : d.confidence === 'medium' ? 'media' : 'baja'}
                          </span>
                        </div>
                        <div><strong className="text-sky-300">Dato:</strong> {d.observedFact}</div>
                        <div><strong className="text-amber-300">Lectura:</strong> {d.interpretation}</div>
                        <div className="text-[11px] text-gray-500"><strong>Contexto:</strong> {d.context}</div>
                      </li>
                    ))}
                  </ul>
                ) : (() => {
                  const roleFindings = findings.filter(f => f.position === activeRoleEval.position);
                  return roleFindings.length === 0 ? (
                    <p className="text-xs text-gray-400 italic">No se detectaron alertas críticas con los datos disponibles.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-gray-300">
                      {roleFindings.map((f, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-rose-400 font-bold">•</span>
                          <span>{f.title}: {f.description}</span>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </div>
              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-4 space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Aciertos</span>
                {activeRoleEval.keyStrengths.length === 0
                  ? <p className="text-xs text-gray-400 italic">No se registraron hitos destacables.</p>
                  : <ul className="space-y-1.5 text-xs text-gray-300">{activeRoleEval.keyStrengths.map((s, i) => <li key={i} className="flex items-start gap-2"><span className="text-emerald-400 font-bold">•</span><span>{s}</span></li>)}</ul>}
              </div>
            </div>
            </div></details>
          </div>
        )}
      </section>

      {/* ── 5 · Factores tácticos ── */}
      <section id="diag-factores" className="bg-black/80 border border-[#D6AD55]/25 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[#D6AD55]/18 pb-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
            <h3 className="text-base font-bold text-white">5 · Factores Tácticos y Errores ({filteredFindings.length})</h3>
          </div>
          <MobileTabSelect ariaLabel="Categoría del desglose táctico" value={filterCategory} onChange={(v) => setFilterCategory(v)} options={['all', 'macro', 'vision', 'laning', 'farming', 'items', 'objectives'].map((cat) => ({ value: cat, label: cat === 'all' ? 'Todos' : cat[0].toUpperCase() + cat.slice(1) }))} />
          <div className="hidden lg:flex items-center gap-1 bg-[#0d0b09] p-1 rounded-xl border border-[#D6AD55]/18 text-xs overflow-x-auto">
            {['all', 'macro', 'vision', 'laning', 'farming', 'items', 'objectives'].map((cat) => (
              <button key={cat} onClick={() => setFilterCategory(cat)}
                className={`px-2.5 py-1 rounded-lg capitalize transition whitespace-nowrap ${filterCategory === cat ? 'bg-slate-800 text-white shadow' : 'text-gray-400 hover:text-gray-200'}`}>
                {cat === 'all' ? 'Todos' : cat}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-[#D6AD55]/25 bg-black/40 p-3 space-y-2">
          <div className="flex justify-between gap-2 flex-wrap"><strong className="text-sm text-[#F4F0E8]">Factores tácticos · datos reales</strong><span className="text-[10px] text-[#A6A09A]">Equipo vs rival · OpenDota/STRATZ · N/D si sin parsear</span></div>
          {tacticalFactors(match, targetTeamIsRadiant).map((f) => (<div key={f.label} className="grid grid-cols-[110px_1fr_auto] gap-2 items-center text-[11px]"><span className="text-gray-400 font-bold">{f.label}</span><span><span className="flex h-2 rounded overflow-hidden bg-rose-400/50"><span className="bg-[#D6AD55] h-full" style={{width:`${f.pct??0}%`}} /></span><span className="text-gray-400">{f.lectura} · {f.source} · {f.kind}</span></span><strong className="text-[#ECCA7D] font-mono">{f.equipo} vs {f.rival}</strong></div>))}
        </div>
        {filteredFindings.length === 0
          ? <div className="text-center py-8 text-gray-400 text-sm">No hay observaciones en esta categoría.</div>
          : <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredFindings.slice(0, 4).map((f, idx) => (
                <div key={idx} className={`rounded-xl p-4 border flex flex-col justify-between ${f.severity === 'danger' ? 'bg-rose-950/20 border-rose-500/30' : 'bg-amber-950/20 border-amber-500/30'}`}>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">{getCategoryIcon(f.category)}<span className={`text-xs font-bold uppercase tracking-wider ${f.severity === 'danger' ? 'text-rose-400' : 'text-amber-400'}`}>{f.category}</span></div>
                      {f.timestamp && <span className="text-[11px] font-mono text-gray-400 flex items-center gap-1"><Clock className="w-3 h-3 text-gray-500" />{f.timestamp}</span>}
                    </div>
                    <h4 className="text-sm font-bold text-gray-100">{f.title}</h4>
                    <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">{f.description}</p>
                    {f.diagnostic && (<details className="mt-2.5 pt-2 border-t border-[#D6AD55]/18/60 text-[11px] text-gray-400"><summary className="cursor-pointer font-bold text-[#d6ad55]">Dato y regla</summary><div className="space-y-1 mt-1">
                        <div><span className="text-sky-300 font-semibold">Dato observado:</span> {f.diagnostic.observedFact}</div>
                        <div><span className="text-amber-300 font-semibold">Interpretación:</span> {f.diagnostic.interpretation}</div>
                        <div className="text-[10px] text-gray-500 font-mono">
                          Regla: {f.diagnostic.ruleApplied} · Confianza: {f.diagnostic.confidence}
                        </div>
                      </div></details>
                    )}
                  </div>
                  {f.culpritHeroId && (
                    <div className="flex items-center gap-2 mt-3 pt-3 border-t border-[#D6AD55]/18/60">
                      <HeroIcon heroId={f.culpritHeroId} size="sm" />
                      <span className="text-xs text-gray-300 font-medium">{getHeroName(f.culpritHeroId)}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>}
        {filteredFindings.length > 4 && (
          <details><summary className="cursor-pointer text-sm font-bold text-[#d6ad55] py-1">Ver {filteredFindings.length - 4} observaciones más</summary>
          <ul className="mt-2 space-y-1.5 text-sm text-gray-300">
            {filteredFindings.slice(4).map((f, i) => <li key={i}><strong className="text-gray-100">{f.title}.</strong> {f.description}</li>)}
          </ul></details>
        )}
      </section>

      {/* ── 6 · Coach ── */}
      <section id="diag-coach" className="bg-black/80 border border-[#D6AD55]/25 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
        {/* Section header */}
        <div className="flex items-center justify-between border-b border-[#D6AD55]/18 pb-4 flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-5 h-5 text-amber-400" />
            <h3 className="text-base font-bold text-white tracking-tight">6 · Plan de Acción del Coach</h3>
            {/* AI badge */}
            <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${aiStatus === 'done' ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30' : aiStatus === 'loading' ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 animate-pulse' : aiStatus === 'error' ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-slate-800 text-gray-500 border-slate-700'}`}>
              <Brain className="w-3 h-3" />
              {aiStatus === 'done' ? (aiAnalysis?.provider || 'IA activa') : aiStatus === 'loading' ? 'Coach IA pensando…' : aiStatus === 'error' ? 'IA no disponible' : 'IA cargando…'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {aiStatus === 'error' && (
              <button onClick={handleRetryAi} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-gray-300 hover:text-white text-xs font-semibold transition">
                <RefreshCcw className="w-3.5 h-3.5" /> Reintentar IA
              </button>
            )}
            <button onClick={() => setShowKeySettings((p) => !p)} title="Configurar API Key de Gemini"
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-gray-400 hover:text-white transition">
              <Settings2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex gap-1.5 flex-wrap">{([['botai','BOT AI · datos reales'],['pollinations','Pollinations'],['gemini','Gemini']] as const).map(([m,label])=>(<button key={m} onClick={()=>chooseCoach(m)} className={`px-3 py-1.5 rounded-full text-xs font-bold border ${coachMode===m?'bg-[#D6AD55] text-black border-[#D6AD55]':'text-[#ECCA7D] border-[#D6AD55]/40'}`}>{label}</button>))}</div>
        {coachMode === 'botai' && (() => { const hero = autopsy.targetPlayer ? getHeroName(autopsy.targetPlayer.hero_id) : 'tu héroe'; const plan = buildCoachPlan(autopsy, hero); return (
          <div className="space-y-2">
            <p className="text-[11px] text-[#A6A09A]">Motor propio DotaScope con datos reales OpenDota de esta partida. Hecho = dato observado; hipótesis = interpretación declarada.</p>
            {plan.map((a,i)=>(<div key={i} className="bg-[#0d0b09]/60 border border-[#D6AD55]/25 rounded-xl p-3 space-y-1"><div className="flex justify-between gap-2"><strong className="text-sm text-[#F4F0E8]">{i+1}. {a.title}</strong><span className="text-[10px] font-bold uppercase text-[#ECCA7D]">{a.kind}</span></div><p className="text-xs text-gray-300"><b>Dato:</b> {a.fact}</p><p className="text-xs text-gray-200"><b>Acción:</b> {a.action}</p></div>))}
            {aiStatus !== 'done' && aiStatus !== 'loading' && <button onClick={handleRetryAi} className="text-xs font-bold text-[#ECCA7D] border border-[#D6AD55]/40 rounded-lg px-3 py-1.5">Pedir segunda opinión IA (opcional)</button>}
          </div>); })()}
        {/* API Key settings (collapsible) */}
        {showKeySettings && (
          <div className="bg-[#0d0b09]/80 border border-indigo-500/20 rounded-xl p-4 space-y-3">
            <p className="text-xs text-indigo-300 font-semibold flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5" /> Proveedor de IA (BYOK local)
            </p>
            <p className="text-[11px] text-gray-400">
              Por defecto se intenta Pollinations IA gratuita y, si falla, se activa el Coach Local por reglas. Si deseas usar tu propia clave de Google AI Studio (inicia con <code className="text-amber-400">AIza...</code>), se guarda solo en tu navegador (<code className="text-gray-300">localStorage</code>).
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Pegar Google AI Studio Key (opcional)..."
                className="flex-1 min-w-0 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 outline-none focus:border-indigo-500 font-mono"
                onKeyDown={(e) => { if (e.key === 'Enter' && keyInput.trim()) handleSaveKey(); }}
              />
              <button onClick={handleSaveKey} disabled={!keyInput.trim()}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm font-semibold transition flex-shrink-0">
                Guardar
              </button>
              {Boolean(getStoredGeminiKey()) && (
                <button type="button" onClick={handleClearKey}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 text-xs font-semibold transition flex-shrink-0">
                  Borrar key
                </button>
              )}
            </div>
          </div>
        )}

        {/* ── AI Result: integrated into coach section ── */}
        {aiStatus === 'loading' && (
          <div className="flex items-center gap-3 py-4 text-sm text-indigo-300">
            <Zap className="w-5 h-5 animate-pulse text-indigo-400" />
            <span>El Coach IA está analizando la telemetría de la partida…</span>
          </div>
        )}

        {aiStatus === 'error' && (
          <div className="bg-rose-950/20 border border-rose-500/20 rounded-xl p-4 text-xs text-rose-300 space-y-1">
            <p className="font-semibold">⚠️ No se pudo completar el análisis IA</p>
            <p className="text-rose-400/70 font-mono">{aiError}</p>
            <p className="text-gray-400">Se muestran las recomendaciones automáticas del sistema.</p>
          </div>
        )}

        {/* Soft warning: external AI unavailable, local engine active */}
        {aiStatus === 'done' && aiError && (
          <div className="bg-amber-950/20 border border-amber-500/20 rounded-xl px-4 py-2.5 text-[11px] text-amber-400/80 flex items-start gap-2">
            <span className="mt-0.5 flex-shrink-0">⚡</span>
            <span>{aiError}</span>
          </div>
        )}

        {/* ── AI Results: structured coach analysis ── */}
        {aiStatus === 'done' && aiAnalysis && (
          <>
            {/* AI Summary banner */}
            <div className={`rounded-xl p-4 space-y-3 border ${
              aiAnalysis.providerType === 'local'
                ? 'bg-slate-900/60 border-amber-500/30'
                : aiAnalysis.providerType === 'gemini'
                  ? 'bg-emerald-950/20 border-emerald-500/25'
                  : 'bg-indigo-950/30 border-indigo-500/20'
            }`}>
              <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${
                  aiAnalysis.providerType === 'local'
                    ? 'text-amber-400'
                    : aiAnalysis.providerType === 'gemini'
                      ? 'text-emerald-400'
                      : 'text-indigo-400'
                }`}>
                  {aiAnalysis.providerType !== 'local' && <Sparkles className="w-3.5 h-3.5" />}
                  {aiAnalysis.provider ? aiAnalysis.provider : 'Análisis Coach'}
                </div>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                  aiAnalysis.providerType === 'local'
                    ? 'bg-amber-950/50 text-amber-300 border-amber-500/30'
                    : aiAnalysis.providerType === 'gemini'
                      ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/30'
                      : 'bg-indigo-950/60 text-indigo-300 border-indigo-500/30'
                }`}>
                  {aiAnalysis.providerType === 'local'
                    ? 'Motor Local · Reglas Determinísticas'
                    : aiAnalysis.providerType === 'gemini'
                      ? 'Proveedor Gemini · BYOK'
                      : 'Proveedor Pollinations · IA Externa'}
                </span>
              </div>
              <p className="text-sm text-gray-300 leading-relaxed">{aiAnalysis.summary}</p>

              {(aiAnalysis.knownFacts?.length || aiAnalysis.hypotheses?.length || aiAnalysis.limitations?.length) ? (
                <details className="pt-2 border-t border-[#D6AD55]/18/70"><summary className="cursor-pointer text-xs font-bold text-[#d6ad55]">Hechos, hipótesis y límites</summary>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 text-xs">
                  {aiAnalysis.knownFacts && aiAnalysis.knownFacts.length > 0 && (
                    <div className="bg-[#0d0b09]/60 border border-sky-500/20 rounded-lg p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">Qué se sabe (Hechos)</div>
                      <ul className="space-y-1 text-gray-300">
                        {aiAnalysis.knownFacts.map((item, idx) => <li key={idx}>• {item}</li>)}
                      </ul>
                    </div>
                  )}
                  {aiAnalysis.hypotheses && aiAnalysis.hypotheses.length > 0 && (
                    <div className="bg-[#0d0b09]/60 border border-amber-500/20 rounded-lg p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">Qué se interpreta (Hipótesis)</div>
                      <ul className="space-y-1 text-gray-300">
                        {aiAnalysis.hypotheses.map((item, idx) => <li key={idx}>• {item}</li>)}
                      </ul>
                    </div>
                  )}
                  {aiAnalysis.limitations && aiAnalysis.limitations.length > 0 && (
                    <div className="bg-[#0d0b09]/60 border border-slate-700 rounded-lg p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Qué no se puede confirmar</div>
                      <ul className="space-y-1 text-gray-400">
                        {aiAnalysis.limitations.map((item, idx) => <li key={idx}>• {item}</li>)}
                      </ul>
                    </div>
                  )}
                </div></details>
              ) : null}
            </div>

            {/* Key Moments (IA) */}
            {aiAnalysis.keyMoments && aiAnalysis.keyMoments.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-3 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5" /> Momentos Decisivos
                </h4>
                <div className="space-y-2">
                  {aiAnalysis.keyMoments.slice(0, 3).map((m, i) => (
                    <div key={i} className="flex items-start gap-2.5 text-sm text-gray-300">
                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 font-bold text-xs flex items-center justify-center flex-shrink-0 mt-0.5">{i + 1}</span>
                      <span>{m}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Per-role AI advice */}
            {aiAnalysis.perRoleAdvice && aiAnalysis.perRoleAdvice.length > 0 && (
              <details><summary className="cursor-pointer text-sm font-bold text-[#d6ad55] py-1">Consejos por rol y tips</summary><div className="space-y-4 mt-2">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-3 flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5" /> Consejos Personalizados por Rol
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {aiAnalysis.perRoleAdvice.map((item, i) => (
                    <div key={i} className="bg-[#0d0b09]/60 border border-[#D6AD55]/18 rounded-xl p-3 space-y-1.5">
                      <div className="text-xs font-bold text-red-400 font-mono">{item.role}</div>
                      <p className="text-[11px] text-gray-300 leading-relaxed"><ItemLinkedText text={item.advice} /></p>
                    </div>
                  ))}
                </div>
              </div>

            {/* General Tips (IA) */}
            {aiAnalysis.generalTips && aiAnalysis.generalTips.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400 mb-3 flex items-center gap-1.5">
                  <Lightbulb className="w-3.5 h-3.5" /> Tips Generales del Coach
                </h4>
                <div className="space-y-2">
                  {aiAnalysis.generalTips.map((tip, i) => (
                    <div key={i} className="flex items-start gap-3 bg-sky-950/20 border border-sky-500/20 rounded-xl px-4 py-2.5">
                      <ChevronRight className="w-4 h-4 text-sky-400 flex-shrink-0 mt-0.5" />
                      <p className="text-xs sm:text-sm text-gray-300 leading-relaxed"><ItemLinkedText text={tip} /></p>
                    </div>
                  ))}
                </div>
              </div>
            )}

              </div></details>
            )}
            <p className="text-[11px] text-gray-600 italic pt-1">
              * Análisis generado por {aiAnalysis.provider || 'Coach Táctico'} basado en datos reales de la partida.
            </p>
          </>
        )}

        {/* Fallback: rule-based recommendations cuando IA no está lista */}
        {(!aiAnalysis || aiStatus !== 'done') && (
          <div className="space-y-3">
            {recommendations.slice(0, 3).map((rec, idx) => (
              <div key={idx} className="bg-[#0d0b09]/60 border border-[#D6AD55]/18/80 rounded-xl p-4 flex items-start gap-3 hover:border-slate-700 transition">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">{rec}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default MatchAutopsy;
