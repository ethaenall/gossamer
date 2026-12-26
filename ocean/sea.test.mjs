import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ocean } from './model.js';
const bytes = readFileSync('public/ocean.wasm');

test('no impact leaves the tank at rest, and invalid inputs are rejected', async () => {
  const s = await ocean(bytes);
  s.reset(96, 0);
  s.advance(300);
  assert.deepEqual(s.measure(), { max: 0, min: 0, residual: 0 });
  for (const args of [[0], [1025], [192, 7], [192, 1, NaN], [128, 2, 0, -1]])
    assert.throws(() => s.reset(...args), RangeError);
});
test('volume stays exact through entry, rebound, reflection and recycling the grid', async () => {
  const s = await ocean(bytes);
  for (const [n, r, x, g] of [
    [96, 4, 0, 16],
    [192, 6, 12, 8],
    [320, 2, -6, 32],
  ]) {
    s.reset(n, r, x, g);
    let trough = 0,
      crest = 0;
    for (let j = 0; j < 450; j++) {
      s.advance();
      const m = s.measure();
      assert.equal(m.residual, 0);
      crest = Math.max(crest, m.max);
      trough = Math.min(trough, m.min);
      if (s.y >= r) assert.equal(m.max, 0);
    }
    assert.ok(crest > 0.1 && trough < -0.1);
  }
});
test('a centered strike is symmetric and sends the first crest outward', async () => {
  const s = await ocean(bytes);
  s.reset(192);
  const peak = () => {
    const row = s.field.slice(192 * 96 + 96, 192 * 97);
    return row.indexOf(Math.max(...row));
  };
  s.advance(144);
  const early = peak();
  assert.ok(early > 0);
  for (let j = 0; j < 192; j++)
    for (let i = 0; i < 192; i++) {
      assert.equal(s.field[j * 192 + i], s.field[i * 192 + j]);
      assert.equal(s.field[j * 192 + i], s.field[j * 192 + 191 - i]);
    }
  s.advance(36);
  assert.ok(peak() > early + 6);
  const reference = s.field.slice();
  s.reset(192);
  s.advance(180);
  assert.deepEqual(s.field, reference);
});
test('an overflow stops the tank between two transfers, never halfway through one', async () => {
  const s = await ocean(bytes);
  s.reset(64, 0);
  const full = 2 ** 31 - 1;
  const cell = 32 * 64 + 31;
  s.field[cell] = 1e8;
  s.advance(); // Water now runs from this cell into the next one.
  s.field.fill(0);
  // The next cell can't take any more. Neither can the one behind it, so it stays full until then.
  for (const i of [cell, cell + 1, cell + 1 - 64]) s.field[i] = full;
  assert.throws(() => s.advance(), WebAssembly.RuntimeError);
  assert.notEqual(s.field[cell], full); // Other transfers had already happened.
  assert.equal(s.field[cell + 1], full);
  assert.equal(s.measure().residual, 3 * full);
});

test('skipping quiet faces agrees with the full contracted sweep after every tick', async () => {
  const fast = await ocean(bytes);
  const full = await ocean(bytes, { reference: true });
  for (const args of [[96, 4, 6, 16], [257, 2, -5, 32]]) {
    fast.reset(...args);
    full.reset(...args);
    for (let tick = 1; tick <= 300; tick++) {
      fast.advance();
      full.advance();
      assert.deepEqual(fast.field, full.field, args[0] + ' grid at tick ' + tick);
    }
  }
});

test('a rejected combination of solver modes preserves the live tank', async () => {
  await assert.rejects(ocean(bytes, { reference: true, spray: true }), RangeError);
  for (const mode of [{ spray: true }, { reference: true }]) {
    const sea = await ocean(bytes, mode);
    sea.reset(96);
    sea.advance(150);
    const before = sea.field.slice();
    assert.throws(() => sea.reset(128, 4, 0, 16, 0.25), RangeError);
    assert.equal(sea.tick, 150);
    assert.deepEqual(sea.field, before);
  }
});
