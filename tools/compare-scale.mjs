// Usage: node tools/compare-scale.mjs BEFORE.json AFTER.json
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function index(report) {
  if (!Array.isArray(report.results) || report.results.length === 0) throw Error('No grid results');
  const rows = new Map();
  for (const { n, p95Ms, residual } of report.results) {
    if (!Number.isInteger(n) || n <= 0 || rows.has(n)) throw Error('Invalid or repeated grid');
    if (residual !== 0) throw Error('Check the water sum at ' + n);
    if (!Number.isFinite(p95Ms) || p95Ms <= 0) throw Error('Invalid p95 at ' + n);
    rows.set(n, p95Ms);
  }
  return rows;
}

export function compare(before, after) {
  for (const key of ['cpu', 'node', 'warmUp', 'samples', 'ticksPerSecond', 'radius', 'gravity']) {
    if (before[key] == null || before[key] !== after[key]) throw Error('Check run setting ' + key);
  }
  const a = index(before);
  const b = index(after);
  if (a.size !== b.size || [...a.keys()].some((n) => !b.has(n))) throw Error('Different grid sets');
  return [...a.keys()].sort((x, y) => x - y).map((n) => ({
    grid: n + '²',
    beforeMs: a.get(n),
    afterMs: b.get(n),
    changePercent: ((b.get(n) - a.get(n)) / a.get(n)) * 100,
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = process.argv.slice(2);
  if (paths.length !== 2) throw Error('Usage: node tools/compare-scale.mjs BEFORE.json AFTER.json');
  const rows = compare(...paths.map((path) => JSON.parse(readFileSync(path, 'utf8'))));
  console.table(rows.map(({ grid, beforeMs, afterMs, changePercent }) => ({
    grid,
    'before p95': beforeMs.toFixed(3) + ' ms',
    'after p95': afterMs.toFixed(3) + ' ms',
    'time change': changePercent.toFixed(1) + '%',
  })));
}
