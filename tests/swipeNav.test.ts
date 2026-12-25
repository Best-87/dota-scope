import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveSwipeDirection,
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
