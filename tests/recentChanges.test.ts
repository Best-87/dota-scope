import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChangelog, categorizeNotes, parseChangeNote } from '../src/utils/changelog.ts';

test('parse changelog con plataforma', () => {
  assert.deepEqual(
    parseChangelog('## 1.2 — 2026-01-01\n\n- [Web] Uno\n- [Android] Dos\n- [Ambas] Tres\n- Sin etiqueta\n'),
    [{ version: '1.2', date: '2026-01-01', notes: [
      { text: 'Uno', platform: 'Web' },
      { text: 'Dos', platform: 'Android' },
      { text: 'Tres', platform: 'Ambas' },
      { text: 'Sin etiqueta', platform: 'Ambas' },
    ] }],
  );
});

test('categorize conserva plataforma', () => {
  const c = categorizeNotes(['[Ambas] Nueva sección', '[Android] Corregida la campana']);
  assert.equal(c.novedades[0].platform, 'Ambas');
  assert.equal(c.correcciones[0].platform, 'Android');
  assert.equal(parseChangeNote('[web] minúsculas').platform, 'Web');
});
