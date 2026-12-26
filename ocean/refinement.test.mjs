import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ocean } from './model.js';
import { restrict, expand, candidate } from './refinement.js';

const kernel = readFileSync('public/ocean.wasm');
const sum = (v) => v.reduce((a, b) => a + b, 0);

test('signed block sums stay exact across negative fractions and i32 extremes', () => {
  const lo = -2147483648,
    hi = 2147483647;
  for (const cells of [
    [lo, lo, lo, lo],
    [hi, hi, hi, hi],
    [lo, hi, lo, hi],
    [0, 0, 0, -1],
    [0, 2, 1, 3],
    [1, 0, 0, 0],
  ]) {
    const { mean, remainder } = restrict(Int32Array.from(cells));
    assert.equal(4 * mean[0] + remainder[0], sum(cells));
    const out = new Int32Array(4);
    expand(out, mean, remainder);
    assert.equal(sum(out), sum(cells));
    assert.ok(Math.max(...out) - Math.min(...out) <= 1);
  }
  assert.throws(() => restrict(new Int32Array(9)), RangeError);
  assert.throws(() => expand(new Int32Array(4), Int32Array.of(hi), Uint8Array.of(1)), RangeError);
});

test('a live trough keeps every 2x2 total when coarsened repeatedly', async () => {
  const sea = await ocean(kernel);
  sea.reset(192, 4, 6, 16);
  sea.advance(150);
  const { mean, remainder } = restrict(sea.field);
  assert.ok(sum(mean) < 0, 'rounding down without a remainder loses volume');
  const out = new Int32Array(sea.field.length);
  expand(out, mean, remainder);
  for (let j = 0; j < 192; j += 2)
    for (let i = 0; i < 192; i += 2) {
      const k = j * 192 + i;
      const total = (a) => a[k] + a[k + 1] + a[k + 192] + a[k + 193];
      assert.equal(total(out), total(sea.field), 'block ' + k);
    }
  assert.deepEqual(restrict(out), { mean, remainder });
  assert.equal(sum(out), 0);
  assert.notDeepEqual(out, sea.field, 'volume alone cannot guarantee shape');
});

test('the trial solver emits a nontrivial 512² frame with zero total every tick', async () => {
  const trial = await candidate(kernel, 512, -4);
  const out = new Int32Array(512 * 512);
  for (let tick = 1; tick <= 180; tick++) {
    out.fill(2147483647);
    trial.advance(out);
    let total = 0;
    for (const value of out) total += value;
    assert.equal(total, 0, 'tick ' + tick);
  }
  assert.ok(out.some((h) => h > 6553) && out.some((h) => h < -6553));
  assert.ok(trial.stateBytes > 0);
});
