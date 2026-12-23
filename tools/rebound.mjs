// A passive tank, released from rest, should not throw a dry sphere
// higher than its release point. This is a necessary check, not a proof.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ocean } from '../ocean/model.js';

const bytes = readFileSync('public/ocean.wasm');
const rows = [];
for (const [size, x, density] of [
  [128, 0, 0.25],
  [192, 6, 0.25],
  [320, -6, 0.5],
]) {
  const sea = await ocean(bytes);
  sea.reset(size, 4, x, 16, density);
  const release = sea.y;
  let bottom = release,
    rebound = -Infinity,
    crest = 0;
  for (let tick = 1; tick <= 720; tick++) {
    sea.advance();
    const { max, residual } = sea.measure();
    assert.equal(residual, 0, 'water ledger at tick ' + tick);
    assert.ok(Number.isFinite(sea.y));
    bottom = Math.min(bottom, sea.y);
    if (bottom < 0) rebound = Math.max(rebound, sea.y);
    crest = Math.max(crest, max);
  }
  assert.ok(crest > 0.1 && bottom < 0 && rebound > 0, 'need a wave, dive and resurfacing');
  rows.push({ size, x, density, release, bottom, rebound, excess: rebound - release, crest });
}
console.table(rows);
if (process.argv.includes('--strict')) {
  assert.ok(
    rows.every((r) => r.excess <= 0.05),
    'Rebound exceeded release by over 0.05 scene units',
  );
}
