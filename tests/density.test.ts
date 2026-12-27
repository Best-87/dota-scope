import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDensity } from '../src/utils/density.ts';
test('density defaults compact', () => { assert.equal(parseDensity(null), 'compact'); assert.equal(parseDensity('compact'), 'compact'); assert.equal(parseDensity('normal'), 'normal'); assert.equal(parseDensity('x'), 'compact'); });
