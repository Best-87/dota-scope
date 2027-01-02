import { useState, useCallback, useRef } from 'react';
import type { MatchDetail } from '../api/types';
import type { MatchAutopsyResult as AutopsyResult } from '../utils/matchAutopsy';
import { getStoredGeminiKey, isValidGeminiKeyFormat } from '../config/ai';

// ─── Types ────────────────────────────────────────────────────────────────────

export type AiProviderType = 'gemini' | 'pollinations' | 'local';

export interface GeminiAnalysis {
  summary: string;
  knownFacts?: string[];
  hypotheses?: string[];
  limitations?: string[];
  keyMoments: string[];
  perRoleAdvice: { role: string; advice: string }[];
  generalTips: string[];
  provider?: string;
  providerType?: AiProviderType;
}

export type AiStatus = 'idle' | 'loading' | 'done' | 'error';

// ─── Prompt builder ───────────────────────────────────────────────────────────

export function buildPrompt(
  match: MatchDetail,
  autopsy: AutopsyResult,
  heroNames: Record<number, string>
): string {
  const winner = match.radiant_win ? 'Radiant' : 'Dire';
  const dur = `${Math.floor(match.duration / 60)}m ${match.duration % 60}s`;
  const team = autopsy.targetTeamIsRadiant ? 'Radiant' : 'Dire';
  const teamWon = autopsy.targetTeamIsRadiant === match.radiant_win;

  const roles = ([1, 2, 3, 4, 5] as const)
    .map((p) => {
      const r = autopsy.roles[p];
      if (!r) return null;
      const hero = heroNames[r.heroId] || `Hero#${r.heroId}`;
      const metrics = r.metrics
        .map((m) => `${m.label}=${m.value}(ref:${m.benchmark},${m.status})`)
        .join(' | ');
      const mistakes = r.criticalMistakes.join('; ') || 'ninguno registrado';
      const strengths = r.keyStrengths.join('; ') || 'ninguno registrado';
      const factors = r.scoreFactors?.join(', ') || '';
      return `Pos${p} [${r.positionName}] ${hero} — Confianza pos:${r.positionConfidence ?? 'unknown'} | Índice heurístico:${r.score}/100 (${r.grade}) [${factors}]\n  Métricas: ${metrics}\n  Observaciones: ${mistakes}\n  Fortalezas: ${strengths}`;
    })
    .filter(Boolean)
    .join('\n\n');

  const findings =
    autopsy.findings
      .slice(0, 10)
      .map((f) => `- [${f.severity}][${f.category}] ${f.title}: ${f.description}`)
      .join('\n') || '- Sin alertas críticas registradas con los datos actuales.';

  const tipping = autopsy.tippingPoint
    ? `Variación económica máxima: minuto ${autopsy.tippingPoint.minute}:00 (variación neta de -${autopsy.tippingPoint.goldSwing.toLocaleString()} oro). Dato observado: ${autopsy.tippingPoint.observedFact || autopsy.tippingPoint.description}. NOTA: La serie radiant_gold_adv no registra qué pelea u objetivo ocurrió exactamente en ese minuto.`
    : 'No se registró una variación abrupta >= 3,000 oro en ventana de 3 minutos.';

  return `Eres un analista estadístico y coach de Dota 2. Responde SIEMPRE en español con rigor factual.

PARTIDA ANALIZADA:
Match ID: ${match.match_id} | Ganador: ${winner} | Duración: ${dur}
Equipo analizado: ${team} → ${teamWon ? 'VICTORIA' : 'DERROTA'}
Telemetría parseada disponible: ${autopsy.hasParsedTelemetry ? 'SÍ (replay parseado)' : 'NO (solo resumen sin parsear; visión, timings de compra y series minuto a minuto pueden faltar)'}
Marcador: Radiant ${match.radiant_score} — Dire ${match.dire_score}
Puntajes de equipo (heurísticos): Líneas=${autopsy.teamScores.laning}/100, Visión=${autopsy.teamScores.vision ?? 'N/D'}, Economía=${autopsy.teamScores.economy}/100, Peleas=${autopsy.teamScores.teamfight}/100, Objetivos=${autopsy.teamScores.objectives ?? 'N/D'}

EVALUACIÓN POR ROL (datos reales observados):
${roles || 'Posiciones indeterminadas por falta de datos suficientes.'}

OBSERVACIONES TÁCTICAS:
${findings}

ECONOMÍA POR MINUTO:
${tipping}

REGLAS OBLIGATORIAS DE FIDELIDAD:
1. Usa EXCLUSIVAMENTE datos presentes arriba. NO inventes peleas grupales, Roshan, smokes, torres ni movimientos no registrados.
2. Separa explícitamente HECHOS OBSERVADOS de HIPÓTESIS interpretativas y LIMITACIONES de datos.
3. PROHIBIDO afirmar causalidad cuando solo haya correlación temporal o caída económica (por ejemplo, si solo hay variación de oro, indica que no se puede confirmar si fue por Roshan o una pelea).
4. Si la telemetría no está parseada o la confianza de posición es baja/media, menciónalo como limitación y evita afirmar certezas absolutas.
5. No des consejos genéricos inconexos con los héroes y métricas reales de la partida.

Responde ÚNICAMENTE en formato JSON válido (sin markdown alrededor):
{
  "summary": "Síntesis de 3 oraciones separando hechos observados e hipótesis prudentes.",
  "knownFacts": ["Hecho verificado 1 con cifras exactas", "Hecho verificado 2"],
  "hypotheses": ["Hipótesis razonable 1 explicando que no es certeza", "Hipótesis 2"],
  "limitations": ["Limitación de telemetría o datos faltantes si aplica"],
  "keyMoments": ["Momento observado con precisión factual"],
  "perRoleAdvice": [
    {"role": "Pos 1 · HC", "advice": "Recomendación específica basada solo en sus datos reales."}
  ],
  "generalTips": ["Recomendación de equipo anclada en los datos reales"]
}`;
}

// ─── Helpers: Parser ──────────────────────────────────────────────────────────

export function parseAiJson(
  rawText: string,
  providerName: string,
  providerType: AiProviderType
): GeminiAnalysis {
  let clean = rawText.trim();
  clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  const startIdx = clean.indexOf('{');
  const endIdx = clean.lastIndexOf('}');
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    clean = clean.substring(startIdx, endIdx + 1);
  }

  const parsed = JSON.parse(clean);

  return {
    summary: parsed.summary || 'Análisis táctico completado.',
    knownFacts: Array.isArray(parsed.knownFacts) ? parsed.knownFacts : undefined,
    hypotheses: Array.isArray(parsed.hypotheses) ? parsed.hypotheses : undefined,
    limitations: Array.isArray(parsed.limitations) ? parsed.limitations : undefined,
    keyMoments: Array.isArray(parsed.keyMoments) ? parsed.keyMoments : [],
    perRoleAdvice: Array.isArray(parsed.perRoleAdvice) ? parsed.perRoleAdvice : [],
    generalTips: Array.isArray(parsed.generalTips) ? parsed.generalTips : [],
    provider: providerName,
    providerType,
  };
}

// ─── Local Tactical Coach Generator (Zero external network dependencies) ─────

export function generateLocalCoachAnalysis(
  match: MatchDetail,
  autopsy: AutopsyResult,
  heroNames: Record<number, string>
): GeminiAnalysis {
  const { isVictory, tippingPoint, roles, teamScores, findings, hasParsedTelemetry } = autopsy;
  const teamLabel = autopsy.targetTeamIsRadiant ? 'Radiant' : 'Dire';
  const durationMin = Math.floor(match.duration / 60);

  const knownFacts: string[] = [
    `${teamLabel} ${isVictory ? 'ganó' : 'perdió'} en ${durationMin} min (${match.radiant_score}–${match.dire_score} en kills totales).`,
    `Índices de equipo disponibles: Líneas ${teamScores.laning}/100, Economía ${teamScores.economy}/100, Peleas ${teamScores.teamfight}/100${teamScores.objectives !== null ? `, Objetivos ${teamScores.objectives}/100` : ''}.`,
  ];

  const limitations: string[] = [];
  if (!hasParsedTelemetry) {
    limitations.push(
      'Partida sin parsear en OpenDota: faltan datos exactos de Observer/Sentry colocados, timings de compra (purchase_log) y registros detallados de líneas.'
    );
  }
  if (teamScores.objectives === null) {
    limitations.push('No hay registro completo de daño a estructuras (tower_damage) para evaluar presión a torres.');
  }

  const lowConfRoles = ([1, 2, 3, 4, 5] as const)
    .map((p) => roles[p])
    .filter((r) => r && r.positionConfidence && r.positionConfidence !== 'high');
  if (lowConfRoles.length > 0) {
    limitations.push(
      `${lowConfRoles.length} rol(es) tienen asignación estimada (confianza ${lowConfRoles.some((r) => r?.positionConfidence === 'low') ? 'baja/media' : 'media'}) por falta de datos completos de línea.`
    );
  }

  const hypotheses: string[] = [];

  // 1. Synthesize factual summary + cautious tipping-point framing
  let summary = '';
  if (tippingPoint) {
    const startMinute = Math.max(0, tippingPoint.minute - 3);
    const swingFact =
      tippingPoint.observedFact ||
      `Entre los minutos ${startMinute}:00 y ${tippingPoint.minute}:00 se registró una oscilación neta de -${tippingPoint.goldSwing.toLocaleString()} de oro.`;
    knownFacts.push(swingFact);
    hypotheses.push(
      `La caída de ${tippingPoint.goldSwing.toLocaleString()} oro alrededor del minuto ${tippingPoint.minute}:00 pudo coincidir con una pelea desfavorable, pérdida de objetivos o Roshan, pero la serie de oro por sí sola no permite confirmar cuál fue la causa exacta.`
    );

    if (isVictory) {
      summary = `Hecho observado: ${teamLabel} cerró la victoria en ${durationMin} minutos (Economía ${teamScores.economy}/100). Pese a una variación negativa de ${tippingPoint.goldSwing.toLocaleString()} de oro entre los min ${startMinute}:00 y ${tippingPoint.minute}:00, el equipo recuperó margen suficiente para ganar; las causas concretas de cada giro requieren revisar el replay.`;
    } else {
      summary = `Hecho observado: ${teamLabel} cayó en ${durationMin} minutos. Entre los minutos ${startMinute}:00 y ${tippingPoint.minute}:00 se registró una caída de ${tippingPoint.goldSwing.toLocaleString()} de oro. Hipótesis: ese tramo pudo inclinar el ritmo hacia el rival, aunque los datos disponibles no confirman si estuvo ligado a Roshan, una pelea grupal o caída de torres.`;
    }
  } else {
    const dimensionEntries = [
      { key: 'laning', label: 'la fase de líneas', val: teamScores.laning },
      { key: 'economy', label: 'el ritmo económico', val: teamScores.economy },
      { key: 'teamfight', label: 'la participación y bajas en peleas', val: teamScores.teamfight },
      ...(teamScores.objectives !== null
        ? [{ key: 'objectives', label: 'el daño a estructuras', val: teamScores.objectives }]
        : []),
    ].sort((a, b) => a.val - b.val);

    const weakest = dimensionEntries[0];
    if (isVictory) {
      summary = `Hecho observado: ${teamLabel} obtuvo la victoria en ${durationMin} min con índices orientativos de Economía ${teamScores.economy}/100 y Peleas ${teamScores.teamfight}/100. No se detectaron oscilaciones abruptas >= 3,000 oro en ventanas de 3 minutos.`;
      if (weakest && weakest.val < 65) {
        hypotheses.push(
          `Aunque la partida terminó en victoria, la dimensión con menor puntaje relativo fue ${weakest.label} (${weakest.val}/100), un área revisable en el replay.`
        );
      }
    } else {
      summary = `Hecho observado: ${teamLabel} perdió en ${durationMin} min. La dimensión heurística más baja registrada fue ${weakest.label} (${weakest.val}/100), sin picos registrados de cambio de ventaja >= 3,000 oro en 3 minutos. Hipótesis: la desventaja probablemente se acumuló de forma gradual.`;
      hypotheses.push(
        `El déficit sostenido en ${weakest.label} sugiere revisar secuencias de farmeo y decisiones de escaramuza en el replay completo.`
      );
    }
  }

  // 2. Key Moments (strictly anchored in recorded observations)
  const keyMoments: string[] = [];
  if (tippingPoint) {
    const factPart = tippingPoint.observedFact || tippingPoint.description;
    keyMoments.push(
      `[Dato observado · Min ${tippingPoint.minute}:00] ${factPart} (No se confirma el evento exacto sin eventos de combate parseados).`
    );
  }
  findings
    .filter((f) => f.severity === 'danger')
    .slice(0, 2)
    .forEach((df) => {
      const factPrefix = df.diagnostic?.observedFact || df.description;
      keyMoments.push(`${df.timestamp ? `[Min ${df.timestamp}] ` : ''}${df.title}: ${factPrefix}`);
    });

  if (keyMoments.length === 0) {
    keyMoments.push(
      `Índices globales observados: Líneas ${teamScores.laning}/100 · Economía ${teamScores.economy}/100 · Peleas ${teamScores.teamfight}/100 · Objetivos ${
        teamScores.objectives !== null ? `${teamScores.objectives}/100` : 'N/D'
      }.`
    );
  }

  // 3. Per Role Advice grounded strictly in each role's actual data
  const posLabels: Record<number, string> = {
    1: 'Pos 1 · HC',
    2: 'Pos 2 · Mid',
    3: 'Pos 3 · Offlane',
    4: 'Pos 4 · Soft Support',
    5: 'Pos 5 · Hard Support',
  };

  const perRoleAdvice = ([1, 2, 3, 4, 5] as const).map((pos) => {
    const r = roles[pos];
    const label = posLabels[pos];
    if (!r) {
      return {
        role: label,
        advice: 'Sin datos suficientes para asignar con fiabilidad este rol en la partida.',
      };
    }
    const hName = heroNames[r.heroId] || `Héroe #${r.heroId}`;
    const confNote =
      r.positionConfidence && r.positionConfidence !== 'high'
        ? ` [Rol estimado · confianza ${r.positionConfidence === 'medium' ? 'media' : 'baja'}]`
        : '';

    const primaryDiag = r.structuredDiagnostics?.[0];
    if (primaryDiag) {
      return {
        role: `${label} (${hName})${confNote}`,
        advice: `Dato: ${primaryDiag.observedFact} Lectura: ${primaryDiag.interpretation}`,
      };
    }

    if (r.criticalMistakes.length > 0) {
      return {
        role: `${label} (${hName})${confNote}`,
        advice: `Dato observado: ${r.criticalMistakes[0]} (índice heurístico ${r.score}/100). Conviene contrastar este registro con el replay antes de concluir fallo individual.`,
      };
    }

    const firstMetric = r.metrics.find((m) => m.status !== 'unknown');
    if (r.keyStrengths.length > 0) {
      return {
        role: `${label} (${hName})${confNote}`,
        advice: `Registro destacado (${r.score}/100): ${r.keyStrengths[0]}${
          firstMetric ? ` (${firstMetric.label}: ${firstMetric.value}).` : ''
        }`,
      };
    }

    return {
      role: `${label} (${hName})${confNote}`,
      advice: `Desempeño dentro de parámetros esperados (${r.score}/100)${
        firstMetric ? ` con ${firstMetric.label}: ${firstMetric.value}` : ''
      }. No se detectaron anomalías graves con los datos actuales.`,
    };
  });

  // 4. General Tips strictly reflecting available vs missing telemetry
  const generalTips: string[] = [];
  if (teamScores.vision === null) {
    generalTips.push(
      'Visión no evaluable: la partida no tiene telemetría parseada (obs_placed/sen_placed ausentes). Solicita el parseo en OpenDota antes de extraer conclusiones sobre wards.'
    );
  } else if (teamScores.vision < 50) {
    generalTips.push(
      `Control de visión bajo (${teamScores.vision}/100 según registros de wards): revisar zonas y tiempos de colocación de Observers y Sentries.`
    );
  } else {
    generalTips.push(
      `Cobertura de visión registrada aceptable (${teamScores.vision}/100 según conteo de wards).`
    );
  }

  if (teamScores.objectives === null) {
    generalTips.push(
      'Presión a estructuras no registrada: faltan valores válidos de tower_damage en la respuesta.'
    );
  } else if (teamScores.objectives < 55) {
    generalTips.push(
      `Bajo daño neto a estructuras (${teamScores.objectives}/100): revisar ventanas tras escaramuzas donde el equipo pudiera haber convertido ventaja en torres.`
    );
  } else {
    generalTips.push(
      `Presión a objetivos registrada: índice ${teamScores.objectives}/100 frente al daño estructural rival.`
    );
  }

  if (teamScores.economy < 55) {
    generalTips.push(
      `Índice económico de equipo bajo (${teamScores.economy}/100): contrastar la distribución de GPM/CS entre los 3 cores para ver dónde se perdió eficiencia.`
    );
  } else {
    generalTips.push(
      `Ritmo económico de equipo sostenido (${teamScores.economy}/100). Mantener vigilancia sobre pérdidas de ventaja en ventanas cortas.`
    );
  }

  return {
    summary,
    knownFacts,
    hypotheses,
    limitations,
    keyMoments,
    perRoleAdvice,
    generalTips,
    provider: 'Coach Táctico Local (Reglas)',
    providerType: 'local',
  };
}


/**
 * Prompt compacto para Pollinations: su API gratuita corta la respuesta
 * JSON a 1.500 tokens y devuelve 422 si el JSON queda truncado
 * (doc oficial APIDOCS). El prompt completo pedía arrays largos y
 * provocaba ese 422. Aquí: pocos datos, arrays cortos, salida breve.
 */
export function buildCompactPrompt(match: MatchDetail, autopsy: AutopsyResult, heroNames: Record<number,string>): string {
  const team = autopsy.targetTeamIsRadiant ? 'Radiant' : 'Dire';
  const roles = ([1,2,3,4,5] as const).map((pos)=>{ const r=autopsy.roles[pos]; return r?`Pos${pos} ${heroNames[r.heroId]||r.heroId} ${r.score}/100`:null; }).filter(Boolean).join(', ');
  const findings = autopsy.findings.slice(0,4).map((f)=>`- ${f.title}: ${f.description}`).join('\n');
  const tip = autopsy.tippingPoint ? `Quiebre min ${autopsy.tippingPoint.minute}: -${autopsy.tippingPoint.goldSwing} oro (causa no confirmada).` : 'Sin quiebre brusco de oro.';
  return `Coach Dota 2. Español. Solo datos dados, hechos vs hipótesis, no inventes eventos. Respuesta MUY breve.
Partida ${match.match_id}: ${team} ${autopsy.isVictory?'ganó':'perdió'} ${match.radiant_score}-${match.dire_score}, ${Math.floor(match.duration/60)}min. Parseada: ${autopsy.hasParsedTelemetry?'sí':'no'}.
Índices: Líneas ${autopsy.teamScores.laning}, Visión ${autopsy.teamScores.vision ?? 'N/D'}, Economía ${autopsy.teamScores.economy}, Peleas ${autopsy.teamScores.teamfight}, Objetivos ${autopsy.teamScores.objectives ?? 'N/D'}.
Roles: ${roles}
${tip}
Observaciones:\n${findings}
JSON válido, máximo: summary 2 frases, knownFacts 3, hypotheses 2, limitations 2, keyMoments 3, perRoleAdvice 5 (1 frase), generalTips 3.
{"summary":"","knownFacts":[],"hypotheses":[],"limitations":[],"keyMoments":[],"perRoleAdvice":[{"role":"","advice":""}],"generalTips":[]}`;
}

// ─── Provider: Pollinations AI (via internal proxy or direct) ─────────────────

async function callPollinationsAi(prompt: string, signal: AbortSignal): Promise<GeminiAnalysis> {
  const payload = {
    messages: [
      {
        role: 'system',
        content:
          'Eres un analista estadístico profesional de Dota 2. Responde ÚNICAMENTE con código JSON válido respetando el esquema pedido, separando hechos observados de hipótesis sin inventar eventos.',
      },
      {
        role: 'user',
        content: prompt,
      },
    ],
    jsonMode: true,
    model: 'openai',
  };

  // Try local proxy only in Vite dev mode to avoid 404s in production (GitHub Pages)
  const urls = import.meta.env.DEV
    ? ['/api/ai-text/', 'https://text.pollinations.ai/']
    : ['https://text.pollinations.ai/'];
  let lastErr: Error | null = null;

  for (const url of urls) {
    if (signal.aborted) break;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        const detail = body.slice(0, 160);
        if (response.status === 422) throw new Error('Pollinations 422: respuesta JSON cortada por límite de tokens; reintentando más corto');
        if (response.status === 402) throw new Error('Pollinations 402: límite gratuito diario alcanzado en esta red');
        if (response.status === 413) throw new Error('Pollinations 413: prompt demasiado largo');
        throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
      }

      const raw = await response.text();
      return parseAiJson(raw, 'Pollinations AI', 'pollinations');
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastErr || new Error('No se pudo conectar al servicio externo de IA');
}

// ─── Provider: Gemini API (BYOK: user-supplied Google AI Studio key only) ─────

async function callGeminiApi(
  prompt: string,
  apiKey: string,
  signal: AbortSignal
): Promise<GeminiAnalysis> {
  const CANDIDATE_MODELS = ['gemini-2.5-flash', 'gemini-1.5-flash'];
  let lastError: Error | null = null;

  for (const model of CANDIDATE_MODELS) {
    if (signal.aborted) break;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 1600,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        const body = await res.text();
        throw new Error(`${res.status}: ${body.slice(0, 100)}`);
      }

      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      if (!raw) throw new Error('Respuesta vacía');

      return parseAiJson(raw, `Gemini AI (${model})`, 'gemini');
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError || new Error('No se pudo conectar con Gemini');
}

// ─── Main Hook ────────────────────────────────────────────────────────────────

export function useGeminiAnalysis() {
  const [status, setStatus] = useState<AiStatus>('idle');
  const [analysis, setAnalysis] = useState<GeminiAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const analyze = useCallback(
    async (
      match: MatchDetail,
      autopsy: AutopsyResult,
      heroNames: Record<number, string>,
      customKey?: string
    ) => {
      abortRef.current?.abort();
      abortRef.current = new AbortController();
      const signal = abortRef.current.signal;

      setStatus('loading');
      setAnalysis(null);
      setError(null);

      const prompt = buildPrompt(match, autopsy, heroNames);
      const key = customKey?.trim() || getStoredGeminiKey();
      const isGoogleKey = isValidGeminiKeyFormat(key);

      const externalErrors: string[] = [];

      // 1. Try Gemini only if user explicitly configured a personal Google AI Studio key
      if (isGoogleKey) {
        try {
          const result = await callGeminiApi(prompt, key, signal);
          if (!signal.aborted) {
            setAnalysis(result);
            setStatus('done');
            return;
          }
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AbortError') return;
          const msg = err instanceof Error ? err.message : String(err);
          externalErrors.push(`Gemini: ${msg}`);
          console.warn('Gemini falló, probando proveedor secundario...', err);
        }
      }

      // 2. Try Pollinations AI (via Vite proxy or direct)
      try {
        let result: GeminiAnalysis;
        try {
          result = await callPollinationsAi(buildCompactPrompt(match, autopsy, heroNames), signal);
        } catch (e) {
          if (e instanceof Error && e.message.includes('422')) {
            result = await callPollinationsAi(buildCompactPrompt(match, autopsy, heroNames).slice(0, 2200), signal);
          } else throw e;
        }
        if (!signal.aborted) {
          setAnalysis(result);
          setStatus('done');
          return;
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : String(err);
        externalErrors.push(`Pollinations: ${msg}`);
        console.warn('Pollinations AI falló, activando Coach Táctico Local...', err);
      }

      // 3. Resilient Local Engine: Always succeeds with factual vs hypothesis separation
      if (!signal.aborted) {
        const localResult = generateLocalCoachAnalysis(match, autopsy, heroNames);
        setAnalysis(localResult);
        setStatus('done');
        if (externalErrors.length > 0) {
          setError(
            `IA externa no disponible (${externalErrors.join(' | ')}). Usando motor local determinístico.`
          );
        }
      }
    },
    []
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setStatus('idle');
    setAnalysis(null);
    setError(null);
  }, []);

  return { status, analysis, error, analyze, reset };
}
