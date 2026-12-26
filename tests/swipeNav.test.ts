import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveDragDirection,
  resolveKeyboardDirection,
  resolveSwipeDirection,
  SwipeNavGate,
  SWIPE_NAV_LOCK_MS,
  sectionForRoute,
  sectionPath,
  swipeTargetSection,
} from '../src/utils/swipeNav.ts';

test('swipe left goes next, swipe right goes prev', () => {
  assert.equal(resolveSwipeDirection(-120, 10), 'next');
  assert.equal(resolveSwipeDirection(120, -10), 'prev');
});

test('short or vertical-dominant gestures are ignored', () => {
  assert.equal(resolveSwipeDirection(-40, 0), null);
  assert.equal(resolveSwipeDirection(-100, 80), null); // scroll diagonal
  assert.equal(resolveSwipeDirection(0, -200), null); // vertical scroll
});

test('section order Perfil -> Historial -> Battle -> Héroes -> Análisis, clamped', () => {
  assert.equal(swipeTargetSection('perfil', 'next'), 'historial');
  assert.equal(swipeTargetSection('historial', 'next'), 'battlereport');
  assert.equal(swipeTargetSection('battlereport', 'next'), 'heroes');
  assert.equal(swipeTargetSection('heroes', 'next'), 'analisis');
  assert.equal(swipeTargetSection('analisis', 'next'), null);
  assert.equal(swipeTargetSection('perfil', 'prev'), null);
  assert.equal(swipeTargetSection('analisis', 'prev'), 'heroes');
  assert.equal(swipeTargetSection(null, 'next'), null);
});

test('routes map to sections and back', () => {
  assert.equal(sectionForRoute('/profile/123', null), 'perfil');
  assert.equal(sectionForRoute('/profile/123', 'history'), 'historial');
  assert.equal(sectionForRoute('/profile/123', 'battlereport'), 'battlereport');
  assert.equal(sectionForRoute('/profile/123', 'analysis'), 'analisis');
  assert.equal(sectionForRoute('/heroes/123', null), 'heroes');
  assert.equal(sectionForRoute('/analysis/123', null), 'analisis');
  assert.equal(sectionForRoute('/hub', null), null);
  assert.equal(sectionForRoute('/match/999', null), null);
  assert.equal(sectionPath('historial', 123), '/profile/123?tab=history');
  assert.equal(sectionPath('heroes', 123), '/heroes/123');
});

test('gate: one navigation per gesture, lock drops duplicates, then frees', () => {
  const gate = new SwipeNavGate();
  assert.equal(gate.tryAcquire(1000), true); // the real swipe
  assert.equal(gate.tryAcquire(1000), false); // duplicate touchend, same instant
  assert.equal(gate.tryAcquire(1100), false); // second handler pass / click-through era
  assert.equal(gate.isLocked(1500), true);
  assert.equal(gate.tryAcquire(1000 + SWIPE_NAV_LOCK_MS - 1), false);
  assert.equal(gate.isLocked(1000 + SWIPE_NAV_LOCK_MS), false);
  assert.equal(gate.tryAcquire(1000 + SWIPE_NAV_LOCK_MS), true); // deliberate second swipe
  assert.equal(gate.tryAcquire(1000 + SWIPE_NAV_LOCK_MS + 50), false);
});

test('desktop drag: longer threshold, horizontal dominance', () => {
  assert.equal(resolveDragDirection(-140, 20), 'next');
  assert.equal(resolveDragDirection(140, -20), 'prev');
  assert.equal(resolveDragDirection(-80, 0), null); // below drag threshold
  assert.equal(resolveDragDirection(-120, 90), null); // diagonal / text selection
  assert.equal(resolveDragDirection(0, 160), null);
});

test('desktop arrow keys navigate unless typing or modified', () => {
  assert.equal(resolveKeyboardDirection('ArrowRight'), 'next');
  assert.equal(resolveKeyboardDirection('ArrowLeft'), 'prev');
  assert.equal(resolveKeyboardDirection('ArrowRight', { typing: true }), null);
  assert.equal(resolveKeyboardDirection('ArrowLeft', { modifier: true }), null);
  assert.equal(resolveKeyboardDirection('ArrowUp'), null);
  assert.equal(resolveKeyboardDirection('a'), null);
});
