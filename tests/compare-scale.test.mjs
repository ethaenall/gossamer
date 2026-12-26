import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

test('print a pasteable Markdown table with signed changes in grid order', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'scale report '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const save = (name, results) => {
    const path = join(dir, name + '.json');
    const rows = results.map(([n, p95Ms]) => ({ n, p95Ms, residual: 0 }));
    writeFileSync(path, JSON.stringify({ ...baseline, results: rows }));
    return name + '.json';
  };
  const before = save('--before', [[256, 5], [1024, 100], [96, 2], [512, 0.1], [192, 4]]);
  const after = save('after', [[192, 5], [512, 0.1004], [256, 5], [96, 1], [1024, 99.96]]);
  const run = (...args) =>
    execFileSync(process.execPath, [join(process.cwd(), 'tools/compare-scale.mjs'), ...args], {
      cwd: dir,
      encoding: 'utf8',
      stdio: 'pipe',
    });
  const table = run('--markdown', before, after);
  assert.equal(table, `| Grid | Before p95 (ms) | After p95 (ms) | Time change |
| ---: | ---: | ---: | ---: |
| 96² | 2.000 | 1.000 | -50.0% |
| 192² | 4.000 | 5.000 | +25.0% |
| 256² | 5.000 | 5.000 | 0% |
| 512² | 0.100 | 0.100 | +0.4% |
| 1024² | 100.000 | 99.960 | 0% |
`);
  assert.equal(run(before, '--markdown', after), table);
  assert.equal(run(before, after, '--markdown'), table);
  assert.match(run(before, after), /before p95/);
  assert.throws(() => run('--markdown', '--markdown', after), /Usage:/);
});
