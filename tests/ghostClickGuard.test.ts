import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GHOST_CLICK_SHIELD_MS, shouldAbsorbGhostClick } from '../src/utils/ghostClickGuard.ts';

test('click sintético inmediato tras elegir opción se absorbe', () => {
  assert.equal(shouldAbsorbGhostClick(1000, 1000), true);
  assert.equal(shouldAbsorbGhostClick(1000, 1000 + GHOST_CLICK_SHIELD_MS - 1), true);
});

test('click legítimo posterior no se absorbe', () => {
  assert.equal(shouldAbsorbGhostClick(1000, 1000 + GHOST_CLICK_SHIELD_MS), false);
  assert.equal(shouldAbsorbGhostClick(null, 1000), false);
});

test('CustomSelect monta escudo anti-ghost-click al elegir opción', () => {
  const src = readFileSync('src/components/common/CustomSelect.tsx', 'utf8');
  assert.match(src, /setShield\(true\)/);
  assert.match(src, /fixed inset-0 z-\[95\]/);
  assert.match(src, /e\.stopPropagation\(\);\s*\n\s*onChange\(o\.value\)/);
});
