import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ocean } from './model.js';

const bytes = readFileSync('public/ocean.wasm');

test('integrated chords recover a sphere cap under a flat surface', async () => {
  const s = await ocean(bytes);
  s.reset(256, 4, 5, 16, 0.25);
  for (const depth of [0, 1, 2, 4, 6, 7, 8]) {
    s.field.fill((s.y - 4 + depth) * 65536);
    const fraction = (depth ** 2 * (12 - depth)) / (4 * 4 ** 3);
    assert.ok(Math.abs(s.immersion - fraction) < 0.002, 'cap depth ' + depth);
  }
});

test('equal water totals under and away from the sphere produce different motion', async () => {
  const a = await ocean(bytes),
    b = await ocean(bytes);
  for (const s of [a, b]) {
    s.reset(128, 4, 0, 16, 0.25);
    s.advance(112);
  }
  // Raise a patch under A and one well outside B. Pay for each from the same corner.
  for (let i = 60; i < 68; i++) {
    for (let j = 60; j < 68; j++) {
      a.field[i * 128 + j] += 2 * 65536;
      b.field[i * 128 + j - 40] += 2 * 65536;
      for (const s of [a, b]) s.field[(i - 60) * 128 + j - 60] -= 2 * 65536;
    }
  }
  assert.ok(a.immersion > b.immersion);
  a.advance(4);
  b.advance(4);
  assert.ok(a.y > b.y);
  for (const s of [a, b]) assert.equal(s.measure().residual, 0);
});

test('the first bounce in a still tank stays below release', async () => {
  const s = await ocean(bytes);
  s.reset(128, 4, 0, 16, 0.25);
  const release = s.y;
  let low = release,
    high = -Infinity;
  // On the starter the center reached 16.86 at tick 440.
  for (let i = 0; i < 480; i++) {
    s.advance();
    low = Math.min(low, s.y);
    if (low < 0) high = Math.max(high, s.y);
  }
  assert.ok(low < 0 && high > 0, 'the center must dive and resurface');
  assert.ok(high <= release + 0.05, 'rebound ' + high);
});

test('density affects both sides after entry and reset restores the prescribed path', async () => {
  const light = await ocean(bytes),
    dense = await ocean(bytes);
  light.reset(128, 4, -3, 16, 0.25);
  dense.reset(128, 4, -3, 16, 2);
  light.advance(110);
  dense.advance(110);
  assert.equal(light.y, dense.y);
  assert.equal(light.immersion, 0);
  light.advance(65);
  dense.advance(65);
  assert.ok(light.y > dense.y);
  assert.notDeepEqual(light.field, dense.field);
  light.reset(128, 4, -3, 16);
  light.advance(180);
  assert.ok(Math.abs(light.y + 7) < 0.001);
  for (const d of [0, -1, 5, NaN, Infinity]) {
    assert.throws(() => light.reset(128, 4, 0, 16, d), RangeError);
  }
  assert.throws(() => light.reset(128, 0, 0, 16, 1), RangeError);
  assert.equal(light.tick, 180);
});
