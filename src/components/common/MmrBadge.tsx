import React, { useState, useEffect } from 'react';
import {
  Zap,
  CheckCircle2,
  ChevronDown,
  RefreshCw,
  Edit3,
  RotateCcw,
  Info,
  Trophy,
} from 'lucide-react';
import type { MmrResolution } from '../../utils/mmrEstimator';
import { refreshOpenDotaPlayer } from '../../api/opendota';

interface MmrBadgeProps {
  accountId: number | null;
  resolution: MmrResolution;
  /** Compact inline pill for Dashboard header; false/undefined = full interactive panel toggle for Profile */
  compact?: boolean;
  onSaveExactMmr?: (mmr: number) => boolean;
  onResetExactMmr?: () => void;
  onSynced?: () => Promise<void>;
}

export const MmrBadge: React.FC<MmrBadgeProps> = ({
  accountId,
  resolution,
  compact = false,
  onSaveExactMmr,
  onResetExactMmr,
  onSynced,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [manualInput, setManualInput] = useState(
    resolution.signals.manualMmr ? String(resolution.signals.manualMmr) : ''
  );
  const [inputError, setInputError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    setManualInput(resolution.signals.manualMmr ? String(resolution.signals.manualMmr) : '');
    setInputError(null);
    setSyncMessage(null);
  }, [accountId, resolution.signals.manualMmr]);

  const badgeTone = resolution.isExact
    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:border-emerald-400/60'
    : resolution.mmr !== null
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/35 hover:border-amber-400/60'
      : 'bg-slate-800/70 text-slate-400 border-white/10 hover:border-white/20';

  const pillContent = (
    <>
      {resolution.isExact ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
      ) : (
        <Zap className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
      )}
      <span>MMR: {resolution.displayValue}</span>
      {resolution.isExact && (
        <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 font-bold">
          Exacto
        </span>
      )}
      {!resolution.isExact && resolution.mmr !== null && (
        <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200/90 font-bold">
          Est.
        </span>
      )}
      {resolution.signals.leaderboardRank && (
        <span className="text-[10px] font-bold text-rose-300 border-l border-white/15 pl-1.5 ml-0.5 inline-flex items-center gap-0.5">
          <Trophy className="w-3 h-3 text-rose-400" />#{resolution.signals.leaderboardRank}
        </span>
      )}
    </>
  );

  if (compact) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-xs font-mono font-bold px-2.5 py-1 rounded-lg border shadow-sm ${badgeTone}`}
        title={`${resolution.sourceLabel} — ${resolution.limitationNote}`}
      >
        {pillContent}
      </span>
    );
  }

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveExactMmr) return;
    const parsed = Number(manualInput.trim());
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 20000) {
      setInputError('Ingresa un número válido entre 1 y 20,000 MMR.');
      return;
    }
    setInputError(null);
    const ok = onSaveExactMmr(Math.round(parsed));
    if (ok) {
      setSyncMessage('MMR exacto guardado para este jugador.');
    }
  };

  const handleResetManual = () => {
    if (!onResetExactMmr) return;
    onResetExactMmr();
    setManualInput('');
    setInputError(null);
    setSyncMessage('Se restauró el cálculo automático desde OpenDota.');
  };

  const handleSyncOpenDota = async () => {
    if (!accountId || syncing) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      await refreshOpenDotaPlayer(accountId);
      if (onSynced) {
        await onSynced();
      }
      setSyncMessage(
        'Solicitud enviada a OpenDota. Si tu medalla cambió recientemente en Steam, puede tardar unos segundos en reflejarse.'
      );
    } catch (err) {
      setSyncMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo sincronizar con OpenDota en este momento.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const { signals, medalRange } = resolution;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 text-xs font-mono font-bold px-2.5 py-1 rounded-lg border shadow-sm transition ${badgeTone}`}
          title="Ver detalle de fuentes de MMR y calibración"
        >
          {pillContent}
          <ChevronDown
            className={`w-3.5 h-3.5 opacity-80 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </button>

        {medalRange && !resolution.isExact && (
          <span className="text-[11px] font-mono text-slate-400">
            Rango {medalRange.label}:{' '}
            <strong className="text-slate-200">
              {medalRange.max !== null
                ? `${medalRange.min.toLocaleString()}–${medalRange.max.toLocaleString()}`
                : `${medalRange.min.toLocaleString()}+`}
            </strong>
          </span>
        )}
      </div>

      {expanded && (
        <div className="bg-[#090c13]/95 border border-white/[0.08] rounded-xl p-4 space-y-3.5 text-xs">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                Origen y precisión del MMR
              </div>
              <p className="text-slate-200 font-semibold mt-0.5">
                {resolution.sourceLabel}{' '}
                <span className="text-slate-400 font-normal">({resolution.confidenceLabel})</span>
              </p>
            </div>

            {accountId && (
              <button
                type="button"
                onClick={handleSyncOpenDota}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 font-semibold transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'Sincronizando...' : 'Sincronizar OpenDota'}</span>
              </button>
            )}
          </div>

          {/* Señales reales observadas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="bg-white/[0.02] border border-white/[0.05] rounded-lg p-2.5">
              <div className="text-[10px] text-slate-400 uppercase font-mono">Medalla Oficial (Valve)</div>
              <div className="text-slate-100 font-bold font-mono mt-0.5">
                {medalRange
                  ? medalRange.max !== null
                    ? `${medalRange.label} (${medalRange.min.toLocaleString()}–${medalRange.max.toLocaleString()})`
                    : `${medalRange.label} (5,620+)${signals.leaderboardRank ? ` #${signals.leaderboardRank}` : ''}`
                  : 'Sin medalla sincronizada'}
              </div>
            </div>

            <div className="bg-white/[0.02] border border-white/[0.05] rounded-lg p-2.5">
              <div className="text-[10px] text-slate-400 uppercase font-mono">Lobbies Ranked Recientes</div>
              <div className="text-slate-100 font-bold font-mono mt-0.5">
                {signals.rankedLobbyMmr !== null
                  ? `~${signals.rankedLobbyMmr.toLocaleString()} (${signals.rankedLobbySampleSize} partidas)`
                  : 'Sin muestra Ranked reciente'}
              </div>
            </div>

            <div className="bg-white/[0.02] border border-white/[0.05] rounded-lg p-2.5">
              <div className="text-[10px] text-slate-400 uppercase font-mono">OpenDota computed_mmr</div>
              <div className="text-slate-100 font-bold font-mono mt-0.5">
                {signals.computedMmr !== null ? (
                  <>
                    ~{signals.computedMmr.toLocaleString()}
                    {signals.computedMmrConsistentWithMedal === false && (
                      <span className="ml-1.5 text-[10px] text-amber-400 font-normal">
                        (diverge de medalla)
                      </span>
                    )}
                  </>
                ) : (
                  'No disponible'
                )}
              </div>
            </div>

            <div className="bg-white/[0.02] border border-white/[0.05] rounded-lg p-2.5">
              <div className="text-[10px] text-slate-400 uppercase font-mono">MMR Turbo (OpenDota)</div>
              <div className="text-slate-100 font-bold font-mono mt-0.5">
                {signals.computedMmrTurbo !== null
                  ? `~${signals.computedMmrTurbo.toLocaleString()} (sólo Turbo)`
                  : 'No disponible'}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 text-[11px] text-slate-400 bg-slate-900/70 border border-white/[0.05] rounded-lg p-2.5">
            <Info className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
            <span>{resolution.limitationNote}</span>
          </div>

          {/* Calibración manual opcional del número exacto visible en el cliente Dota 2 */}
          {onSaveExactMmr && (
            <form onSubmit={handleSaveManual} className="pt-1 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-[11px] text-slate-300 font-semibold flex items-center gap-1.5">
                  <Edit3 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>¿Ves tu MMR exacto dentro de Dota 2? Fíjalo aquí:</span>
                </label>
                {signals.manualUpdatedAt && (
                  <span className="text-[10px] text-slate-500 font-mono">
                    Actualizado: {new Date(signals.manualUpdatedAt).toLocaleDateString('es-ES')}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="number"
                  min={1}
                  max={20000}
                  step={1}
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Ej. 4215"
                  className="w-32 bg-[#0f1420] border border-white/15 focus:border-emerald-500/60 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white placeholder-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 text-white font-bold text-xs transition"
                >
                  Guardar exacto
                </button>
                {signals.manualMmr !== null && onResetExactMmr && (
                  <button
                    type="button"
                    onClick={handleResetManual}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-300 text-xs transition"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Volver a automático</span>
                  </button>
                )}
              </div>

              {inputError && <p className="text-[11px] text-rose-400">{inputError}</p>}
            </form>
          )}

          {syncMessage && <p className="text-[11px] text-amber-300">{syncMessage}</p>}
        </div>
      )}
    </div>
  );
};

export default MmrBadge;
