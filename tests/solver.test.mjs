import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../src/sim.js';

const bytes = readFileSync('public/solver.wasm');
async function pour({ lift = 0, comb = 0, flow = 210 } = {}) {
  const s = await load(bytes);
  s.settle();
  s.input.flow = flow;
  s.tick(192);
  s.input.lift = lift;
  s.input.comb = comb;
  const hits = [0, 0, 0];
  for (let i = 0; i < 480; i++) {
    s.tick();
    if (i > 330) for (let j = 0; j < 3; j++) hits[j] += s.w.stat(7 + j);
  }
  const p = s.read();
  let center = 0,
    clothY = 0,
    water = 0;
  for (let i = 0; i < s.cloth; i++) clothY += p[4 * i + 1] / s.cloth;
  for (let i = s.start; i < s.start + s.count; i++) {
    if (p[4 * i + 1] < 0.6) {
      center += p[4 * i];
      water++;
    }
  }
  assert.equal(s.w.stat(12), 0, 'no recycling in these comparisons');
  return { hits, lost: s.w.stat(6), x: center / Math.max(1, water), clothY };
}

test('lifting the low corner catches the spill in a matched pour', async () => {
  const low = await pour(),
    high = await pour({ lift: 1 });
  assert.ok(low.lost > 50 && high.lost < low.lost / 2);
  assert.ok(low.x - high.x > 0.2, 'water must change direction');
  assert.ok(
    low.hits.every((n) => n > 0),
    'all material pairs must interact',
  );
  const pulled = await pour({ lift: 1, comb: 1 });
  assert.ok(pulled.hits[1] < high.hits[1] / 2, 'the comb clears water/hair contacts');
  assert.ok(Math.abs(high.x - pulled.x) > 0.01, 'hair moves the water');
  const dry = await pour({ lift: 1, flow: 0 });
  assert.ok(high.clothY < dry.clothY - 0.015, 'water weighs the sheet down');
  console.table({ low, high, pulled, dry });
});

test('reset reproduces the same state and stops the source when requested', async () => {
  const s = await load(bytes);
  s.settle();
  s.tick(80);
  const expected = s.read().slice();
  s.input.flow = 0;
  const emitted = s.w.stat(5);
  s.tick(64);
  assert.equal(s.w.stat(5), emitted);
  s.reset();
  s.settle();
  s.tick(80);
  assert.deepEqual(s.read(), expected);
});

test('moving nozzle, grab, comb, and tension remain finite under load', async () => {
  const s = await load(bytes);
  s.settle();
  for (let i = 0; i < 16; i++) {
    Object.assign(s.input, {
      lift: i % 2,
      comb: i % 3 ? 1 : 0,
      tension: i % 2,
      x: Math.cos(i),
      z: Math.sin(i),
    });
    s.w.grab(i % 4 === 0 ? 536 : s.start, 1.2, 1.65, 1);
    s.tick(72);
    assert.ok(s.read().every((x) => Number.isFinite(x) && Math.abs(x) < 6));
    assert.ok(s.count <= s.capacity);
    assert.equal(s.w.stat(5), s.count + s.w.stat(6) + s.w.stat(12));
  }
});

test('inspection reads exact live reactions and accounts for recycled drops', async () => {
  const s = await load(bytes);
  s.settle();
  assert.equal(s.contact(), null);
  const kinds = new Set();
  s.input.lift = 1;
  for (let i = 0; i < 900; i++) {
    if (i === 400) s.input.comb = 1;
    s.tick();
    const pair = s.contact();
    if (pair) {
      kinds.add(pair.other);
      assert.equal(pair.water, pair.normal + pair.drag);
      assert.equal(pair.water + pair.reaction, 0);
      assert.notEqual(pair.water + pair.normal - pair.drag, 0);
      assert.ok(pair.point.every(Number.isFinite));
    }
    assert.equal(s.w.stat(13), s.count);
  }
  assert.deepEqual(kinds, new Set(['Cloth', 'Hair']));
  assert.ok(s.w.stat(12) > 0);
});
