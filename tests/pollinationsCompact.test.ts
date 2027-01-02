import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCompactPrompt, buildPrompt } from '../src/hooks/useGeminiAnalysis.ts';

// Pollinations gratuito corta el JSON a 1.500 tokens y devuelve 422 si
// queda truncado: el prompt debe ser corto y pedir arrays breves.
test('prompt Pollinations compacto anti-422', () => {
  const match: any = { match_id: 1, radiant_win: false, duration: 2400, radiant_score: 35, dire_score: 34 };
  const autopsy: any = {
    targetTeamIsRadiant: true, isVictory: false, hasParsedTelemetry: true,
    teamScores: { laning: 86, vision: 91, economy: 40, teamfight: 55, objectives: 20 },
    roles: { 1: { heroId: 32, score: 40, positionName: 'HC', grade: 'D', metrics: [], criticalMistakes: [], keyStrengths: [] }, 2: { heroId: 76, score: 95, positionName: 'Mid', grade: 'S', metrics: [], criticalMistakes: [], keyStrengths: [] } },
    findings: Array.from({ length: 12 }, (_, i) => ({ title: `F${i}`, description: 'x'.repeat(200), severity: 'warning', category: 'economy' })),
    tippingPoint: { minute: 31, goldSwing: 9553 },
  };
  const compact = buildCompactPrompt(match, autopsy, { 32: 'Riki', 76: 'Necrophos' });
  assert.ok(compact.length < 2600, `compacto demasiado largo: ${compact.length}`);
  assert.ok(compact.includes('knownFacts 3'));
  assert.ok(compact.includes('Quiebre min 31'));
  assert.ok(buildPrompt(match, autopsy, {}).length > compact.length);
});
