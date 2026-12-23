import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compare } from '../tools/compare-scale.mjs';

const baseline = JSON.parse(readFileSync('docs/ocean-scale.json', 'utf8'));
test('match grids by size and report shorter ticks as a negative time change', () => {
  const trial = structuredClone(baseline);
  trial.results[0].p95Ms /= 2;
  trial.results.reverse();
  const rows = compare(baseline, trial);
  assert.equal(rows[0].grid, '96²');
  assert.equal(rows[0].changePercent, -50);
  assert.equal(rows.at(-1).changePercent, 0);
});

test('refuse comparisons that hide missing cases, different inputs or lost water', () => {
  const trial = structuredClone(baseline);
  assert.throws(() => compare(baseline, { ...trial, radius: 2 }), /radius/);
  trial.results.at(-1).residual = 1;
  assert.throws(() => compare(baseline, trial), /water sum/);
  trial.results.pop();
  assert.throws(() => compare(baseline, trial), /grid sets/);
});
