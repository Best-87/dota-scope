import test from 'node:test';
import assert from 'node:assert/strict';
import { compareHeroes, computePickRead, pickReadVisibility } from '../src/utils/pickRead.ts';

test('lectura del pick: nota alta con matchups favorables y pool personal', () => {
  const read = computePickRead({
    heroName: 'Juggernaut',
    rows: [
      { enemyId: 1, enemyName: 'Invoker', games: 74, winRate: 56 },
      { enemyId: 2, enemyName: 'Lion', games: 120, winRate: 53 },
    ],
    personal: { games: 20, winRate: 58 },
    coveredRoles: ['Carry'],
  });
  assert.ok(read.score !== null && read.score >= 7.5, `score=${read.score}`);
  assert.ok(read.bullets.some((b) => b.includes('Invoker')));
  assert.ok(read.bullets.some((b) => b.includes('tú ganas el 58%')));
  assert.equal(read.sampledEnemies, 2);
});

test('lectura del pick: punto débil baja la nota y se declara', () => {
  const read = computePickRead({
    heroName: 'Anti-Mage',
    rows: [
      { enemyId: 1, enemyName: 'Bloodseeker', games: 90, winRate: 41 },
      { enemyId: 2, enemyName: 'Zeus', games: 60, winRate: 50 },
    ],
  });
  assert.ok(read.score !== null && read.score < 5, `score=${read.score}`);
  assert.ok(read.bullets.some((b) => b.includes('Punto débil')));
});

test('lectura del pick: sin muestra no inventa nota ni porcentaje', () => {
  const read = computePickRead({
    heroName: 'Pudge',
    rows: [{ enemyId: 1, enemyName: 'Zeus', games: 0, winRate: null }],
  });
  assert.equal(read.score, null);
  assert.equal(read.avgWinRate, null);
  assert.ok(read.bullets[0].includes('Sin muestra'));
});

test('lectura del pick: pool con menos de 3 partidas no puntúa', () => {
  const read = computePickRead({
    heroName: 'Axe',
    rows: [],
    personal: { games: 2, winRate: 100 },
  });
  assert.equal(read.score, null);
});

test('comparador: veredicto por puntos con matchup directo', () => {
  const result = compareHeroes(
    { id: 8, name: 'Juggernaut', roles: ['Carry', 'Pusher', 'Escape'], winRate: 52.1, picks: 900000 },
    { id: 44, name: 'Phantom Assassin', roles: ['Carry', 'Escape'], winRate: 50.4, picks: 700000 },
    'safe',
    'fast',
    { games: 200, aWinRate: 54 }
  );
  assert.equal(result.winnerId, 8);
  assert.ok(result.verdict.includes('Juggernaut'));
  assert.equal(result.points.length, 4);
});

test('comparador: sin datos declara empate y sin muestra', () => {
  const result = compareHeroes(
    { id: 1, name: 'Anti-Mage', roles: ['Carry'], winRate: null, picks: null },
    { id: 2, name: 'Axe', roles: ['Initiator'], winRate: null, picks: null },
    'mid',
    'balanced',
    null
  );
  assert.ok(result.points.some((p) => p.detail.includes('Sin datos')));
  assert.ok(result.points.some((p) => p.detail.includes('Sin muestra')));
});

test('visibilidad: sin enemigos la tarjeta muestra vacío instructivo', () => {
  const v = pickReadVisibility({ enemyCount: 0, allyCount: 0, candidateCount: 0 });
  assert.equal(v.kind, 'empty');
  if (v.kind === 'empty') assert.ok(v.title.includes('Añade enemigos'));
});

test('visibilidad: enemigos sin candidatos explica el motivo, no desaparece', () => {
  const v = pickReadVisibility({ enemyCount: 3, allyCount: 2, candidateCount: 0 });
  assert.equal(v.kind, 'empty');
  if (v.kind === 'empty') assert.ok(v.title.includes('Sin candidatos'));
});

test('visibilidad: equipo completo sin candidatos lo declara', () => {
  const v = pickReadVisibility({ enemyCount: 5, allyCount: 5, candidateCount: 0 });
  assert.equal(v.kind, 'empty');
  if (v.kind === 'empty') assert.ok(v.title.includes('completo'));
});

test('visibilidad: con enemigos y candidatos la lectura se muestra', () => {
  const v = pickReadVisibility({ enemyCount: 2, allyCount: 1, candidateCount: 3 });
  assert.equal(v.kind, 'ready');
});
