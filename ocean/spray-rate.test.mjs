import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ocean } from './model.js';

const bytes = readFileSync('public/ocean.wasm');
const scene = [128, 4, -3.5, 16];

function sample(sea) {
  const { surface, airborne, packets, residual } = sea.measure();
  assert.equal(sea.field.length, scene[0] ** 2);
  assert.equal(surface, sea.field.reduce((a, b) => a + b, 0));
  assert.equal(airborne, packets * 64);
  assert.equal(surface + airborne, 0);
  assert.equal(residual, 0);
  const xyz = sea.spray;
  assert.equal(xyz.length, packets * 3);
  assert.ok(xyz.every(Number.isFinite));
  return { surface, airborne, packets, xyz };
}

test('30 and 60 fps see the same water and live spray at every shared frame', async () => {
  const slow = await ocean(bytes, { spray: true });
  const fast = await ocean(bytes, { spray: true });
  slow.reset(...scene);
  fast.reset(...scene);
  let peak = 0;
  for (let tick = 4; tick <= 720; tick += 4) {
    fast.advance(2);
    sample(fast);
    fast.advance(2);
    slow.advance(4);
    assert.equal(slow.tick, tick);
    assert.equal(fast.tick, tick);
    const frame = sample(slow);
    assert.deepEqual(sample(fast), frame);
    assert.deepEqual(fast.field, slow.field);
    peak = Math.max(peak, frame.packets);
  }
  assert.ok(peak > 0 && slow.measure().packets < peak, 'need takeoffs and landings');
});

test('paused reads and replay preserve the spray drawn at impact', async () => {
  const sea = await ocean(bytes, { spray: true });
  sea.reset(...scene);
  sea.advance(192);
  const field = sea.field.slice();
  const xyz = sea.spray.slice();
  const totals = sea.measure();
  assert.ok(totals.airborne > 0 && xyz.length > 0);
  assert.ok(xyz.some((p, i) => i % 3 === 1 && p > 0.65));
  for (let i = 0; i < 3; i++) {
    sea.advance(0);
    assert.deepEqual(sea.measure(), totals);
    assert.deepEqual(sea.spray, xyz);
    assert.deepEqual(sea.field, field);
  }
  sea.reset(...scene);
  assert.equal(sea.spray.length, 0);
  assert.equal(sea.measure().airborne, 0);
  sea.advance(192);
  assert.deepEqual(sea.measure(), totals);
  assert.deepEqual(sea.spray, xyz);
  assert.deepEqual(sea.field, field);
});

test('invalid grid sizes leave the live tank and its packets unchanged', async () => {
  for (const spray of [false, true]) {
    const sea = await ocean(bytes, { spray });
    sea.reset(...scene);
    sea.advance(192);
    const field = sea.field.slice();
    const xyz = sea.spray.slice();
    const totals = sea.measure();
    if (spray) assert.ok(totals.airborne > 0);
    for (const size of [128.5, 2 ** 32 + 128, 128 - 2 ** 32, NaN, Infinity, 63, 1025]) {
      assert.throws(() => sea.reset(size), RangeError);
      assert.equal(sea.tick, 192);
      assert.deepEqual(sea.field, field);
      assert.deepEqual(sea.spray, xyz);
      assert.deepEqual(sea.measure(), totals);
    }
  }
});

test('a fully negative surface reports both extrema while the water is in flight', async () => {
  const sea = await ocean(bytes, { spray: true });
  sea.reset(64, 4, 0, 16);
  sea.advance(192);
  const { airborne } = sea.measure();
  assert.ok(airborne >= sea.field.length);
  // Redistribute the surface deficit without changing either ledger.
  sea.field.fill(-1);
  sea.field[0] -= airborne - sea.field.length;
  const { max, min, residual } = sea.measure();
  assert.equal(residual, 0);
  assert.equal(max, -1 / 65536);
  assert.equal(min, sea.field[0] / 65536);
});
