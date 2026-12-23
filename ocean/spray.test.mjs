import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bytes = readFileSync('public/ocean.wasm');

async function setup(capacity) {
  const {
    instance: { exports: w },
  } = await WebAssembly.instantiate(bytes);
  assert.equal(w.init_spray(96, 4, 0, 16, capacity), 1);
  return { w, h: new Int32Array(w.memory.buffer, w.heights(), 96 * 96) };
}

test('two launches compete for the same crest and a full pool refuses to overwrite', async () => {
  const { w, h } = await setup(2);
  h[10] = 80;
  h[11] = -80;
  for (const qty of [-1, 0, 81]) assert.equal(w.launch(10, qty), 0n);
  assert.equal(w.launch(h.length, 1), 0n);
  const a = w.launch(10, 50);
  assert.notEqual(a, 0n);
  assert.equal(w.launch(10, 31), 0n);
  const b = w.launch(10, 29);
  assert.notEqual(b, 0n);
  assert.equal(w.launch(10, 1), 0n);
  assert.equal(h[10], 1);
  assert.equal(w.airborne(), 79n);
  assert.equal(w.land(h.length, a), 0);
  assert.equal(w.land(11, a), 1);
  const c = w.launch(10, 1);
  assert.notEqual(c, 0n);
  assert.equal(w.land(11, a), 0);
  assert.equal(w.land(11, 0n), 0);
  assert.equal(w.land(11, c), 1);
  assert.equal(w.land(11, b), 1);
  assert.equal(w.airborne(), 0n);
  assert.ok(h.every((v) => v === 0));
});

test('landing overflow keeps a packet live and tickets expire at reset', async () => {
  const { w, h } = await setup(1);
  h[1] = 23;
  h[2] = 2147483647;
  const old = w.launch(1, 23);
  assert.equal(w.land(2, old), 0);
  assert.equal(h[2], 2147483647);
  assert.equal(w.airborne(), 23n);
  for (const capacity of [0, 8001]) assert.equal(w.init_spray(96, 4, 0, 16, capacity), 0);
  assert.equal(w.airborne(), 23n);
  assert.equal(w.init_spray(96, 4, 0, 16, 1), 1);
  assert.equal(w.airborne(), 0n);
  const after = new Int32Array(w.memory.buffer, w.heights(), h.length);
  after[1] = 23;
  const fresh = w.launch(1, 23);
  assert.equal(w.land(2, old), 0);
  assert.equal(w.land(2, fresh), 1);
  assert.equal(after[2], 23);
  assert.equal(w.init(96, 4, 0, 16), 1);
  assert.equal(w.airborne(), 0n);
});

test('a live off-center impact pays for all 8000 slots and credits each landing once', async () => {
  const { w } = await setup(1);
  assert.equal(w.init_spray(128, 4, -6, 16, 8000), 1);
  const h = new Int32Array(w.memory.buffer, w.heights(), 128 * 128);
  for (let i = 0; i < 150; i++) w.step();
  const original = h.slice();
  const crests = [];
  for (let i = 0; i < h.length; i++) if (h[i] > 6553) crests.push(i);
  assert.ok(crests.length > 100);
  const expected = original.slice();
  const flights = [];
  let total = 0n;
  for (let i = 0; i < 8000; i++) {
    const source = crests[i % crests.length],
      amount = 1 + (i % 13);
    const ticket = w.launch(source, amount);
    assert.notEqual(ticket, 0n);
    expected[source] -= amount;
    total += BigInt(amount);
    flights.push({ ticket, dest: (source + 11) % h.length, amount });
  }
  assert.equal(w.airborne(), total);
  assert.equal(w.launch(crests[0], 1), 0n);
  assert.deepEqual(h, expected);
  assert.equal(BigInt(h.reduce((a, b) => a + b, 0)) + total, 0n);
  for (const { ticket, dest, amount } of flights.reverse()) {
    assert.equal(w.land(dest, ticket), 1);
    assert.equal(w.land(dest, ticket), 0);
    expected[dest] += amount;
  }
  assert.equal(w.airborne(), 0n);
  assert.deepEqual(h, expected);
  assert.notDeepEqual(h, original);
  for (let i = 0; i < 120; i++) w.step();
  assert.equal(
    h.reduce((a, b) => a + b, 0),
    0,
  );
});
