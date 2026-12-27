import test from 'node:test';import assert from 'node:assert/strict';import {parseChangelog} from '../src/utils/changelog.ts';
test('parse changelog',()=>{assert.deepEqual(parseChangelog('## 1.2 — 2026-01-01\n\n- Uno\n- Dos\n'),[{version:'1.2',date:'2026-01-01',notes:['Uno','Dos']}])});
import {categorizeNotes} from '../src/utils/changelog.ts';
test('categorize',()=>{const c=categorizeNotes(['Nueva sección','Corregida la campana']);assert.equal(c.novedades.length,1);assert.equal(c.correcciones.length,1)});
