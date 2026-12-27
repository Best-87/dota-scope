import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchHeroesWithFallback,
  hasUsableHeroStats,
  periodLabel,
  pickPeriodWithMatches,
} from '../src/utils/periodFallback.ts';

const nowSec = Math.floor(Date.UTC(2026, 11, 27) / 1000);
const matchDaysAgo = (d: number) => ({ start_time: nowSec - d * 86400 });

test('con partidas en 30 días se queda en 30', () => {
  assert.equal(pickPeriodWithMatches([matchDaysAgo(5)], nowSec), 30);
});

test('sin partidas en 30 días amplía a 90, 180 y todo', () => {
  assert.equal(pickPeriodWithMatches([matchDaysAgo(45)], nowSec), 90);
  assert.equal(pickPeriodWithMatches([matchDaysAgo(120)], nowSec), 180);
  assert.equal(pickPeriodWithMatches([matchDaysAgo(400)], nowSec), null);
  assert.equal(pickPeriodWithMatches([], nowSec), null);
});

test('etiquetas de periodo', () => {
  assert.equal(periodLabel(30), '30 días');
  assert.equal(periodLabel(90), '90 días');
  assert.equal(periodLabel(null), 'Todo el historial');
});

test('héroes útiles requieren mínimo de partidas', () => {
  assert.equal(hasUsableHeroStats([{ games: 2 }]), false);
  assert.equal(hasUsableHeroStats([{ games: 3 }]), true);
  assert.equal(hasUsableHeroStats([]), false);
});

test('fetch progresivo: 30 vacío, encuentra en 90 y lo etiqueta', async () => {
  const calls: (number | null)[] = [];
  const { heroes, periodDays } = await fetchHeroesWithFallback(async (days) => {
    calls.push(days);
    return days === 30 ? [{ games: 1 }] : [{ games: 5 }];
  });
  assert.deepEqual(calls, [30, 90]);
  assert.equal(periodDays, 90);
  assert.equal(heroes[0].games, 5);
});

test('fetch progresivo: sin datos en ningún periodo devuelve todo', async () => {
  const { heroes, periodDays } = await fetchHeroesWithFallback(async () => []);
  assert.deepEqual(heroes, []);
  assert.equal(periodDays, null);
});
