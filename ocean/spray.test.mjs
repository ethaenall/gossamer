import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bytes = readFileSync('public/ocean.wasm');

test('analytic spray contacts and rounding in the native kernel', () => {
  const binary = '.build/spray-test';
  execFileSync('rustc', ['--edition=2021', '--test', 'ocean/browser.rs', '-o', binary]);
  execFileSync(binary);
});

test('three crest flights return to the moving surface in the expected cells', () => {
  execFileSync(process.execPath, ['tools/spray-flight.mjs', '--strict']);
});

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

test('a rising crest intercepts a drop well above the mean level', async () => {
  const { w, h } = await setup(1);
  const twin = await setup(1);
  const cell = 48 * 96 + 48;
  h[cell] = 2048;
  h[cell + 1] = 12000;
  h[0] = -14048;
  twin.h.set(h);
  twin.h[cell] -= 512;
  const ticket = w.launch(cell, 512);
  assert.notEqual(ticket, 0n);
  assert.equal(w.takeoff(ticket, 1), 0);

  // Same debit, same initial wave. Only the first tank has a falling drop.
  for (let i = 1; i <= 2; i++) {
    w.step();
    twin.w.step();
    const drop = 2048 - 0.5 * 16 * (i / 120) ** 2 * 65536;
    assert.ok(drop > 0);
    if (i === 1) {
      assert.ok(twin.h[cell] < drop);
      assert.equal(w.airborne(), 512n);
    } else {
      assert.ok(twin.h[cell] > drop);
      assert.equal(w.airborne(), 0n);
      twin.h[cell] += 512;
      assert.equal(w.land(cell, ticket), 0);
    }
    assert.deepEqual(h, twin.h);
  }
});

test('automatic returns at walls and corners credit just the launch column', async () => {
  for (const cell of [0, 95, 95 * 96, 96 * 96 - 1, 47, 48 * 96, 48 * 96 + 95, 95 * 96 + 47]) {
    const { w, h } = await setup(1);
    const twin = await setup(1);
    h[cell] = 129;
    h[48 * 96 + 48] = -129;
    twin.h.set(h);
    twin.h[cell] = 0;
    const ticket = w.launch(cell, 129);
    assert.notEqual(ticket, 0n);
    for (let i = 1; i <= 2; i++) {
      w.step();
      twin.w.step();
      if (i === 2) twin.h[cell] += 129;
      assert.deepEqual(h, twin.h);
      assert.equal(w.airborne(), i === 1 ? 129n : 0n);
    }
    assert.ok(Number.isNaN(w.takeoff(ticket, 0)));
  }
});

test('takeoff uses the two face flows on each axis and their net inflow', async () => {
  const { w, h } = await setup(1);
  const c = 48 * 96 + 48;
  h[c] = 1000;
  h[c - 1] = 1400;
  h[c + 1] = 800;
  h[c - 96] = 700;
  h[c + 96] = 1200;
  h[0] = -5100;
  // Gain 1/36, truncation toward zero. W, E, N, S flows are 11, 5, -8, -5.
  w.step();
  assert.equal(h[c], 1003);
  const ticket = w.launch(c, 100);
  const expected = [16 * 4.8, 3 * 120, -13 * 4.8];
  expected.forEach((v, i) => assert.ok(Math.abs(w.takeoff(ticket, i) * 65536 - v) < 0.0001));
});

test('a fast packet meets the crest between two dry endpoints', async () => {
  const { w, h } = await setup(1);
  const c = 48 * 96 + 48;
  // Deliberately steep. Equal west and east flow carries the drop four
  // cells in a tick. The intervening ridge stays higher than the drop.
  h[c] = h[c - 96] = h[c + 96] = 100000000;
  h[c - 1] = 158982400;
  h[c + 1] = 41017600;
  h[c + 2] = 200000000;
  h[0] = -700000000;
  w.step();
  const y = h[c];
  const ticket = w.launch(c, 1024);
  assert.ok(Math.abs(w.takeoff(ticket, 0) - 240) < 0.001);
  assert.equal(w.takeoff(ticket, 1), 0);
  assert.ok(h[c + 2] > y);
  w.step();
  assert.ok(h[c + 2] - 1024 > y && h[c + 4] < y - 1024);
  assert.equal(w.airborne(), 0n);
  assert.equal(h.reduce((sum, v) => sum + v, 0), 0);
});

test('an overflowing automatic return keeps the ticket and retries the same patch', async () => {
  const { w, h } = await setup(1);
  const cell = 48 * 96 + 48;
  h[cell] = 1024;
  const ticket = w.launch(cell, 1024);
  h.fill(2147483647);
  w.step();
  assert.equal(w.airborne(), 1024n);
  assert.ok(h.every((v) => v === 2147483647));
  h.fill(0);
  w.step();
  assert.equal(w.airborne(), 0n);
  assert.equal(h[cell], 1024);
  assert.equal(w.land(cell, ticket), 0);
});

test('residual inward flow after a near-limit landing cannot overflow the grid', async () => {
  const { w, h } = await setup(1);
  const c = 48 * 96 + 48;
  h.fill(2147483647);
  h[c] -= 16;
  const total = h.reduce((sum, v) => sum + v, 0);
  assert.notEqual(w.launch(c, 64), 0n);
  for (let i = 1; i <= 5; i++) {
    w.step();
    assert.equal(h.reduce((sum, v) => sum + v, 0) + Number(w.airborne()), total);
    if (i >= 2) assert.equal(w.airborne(), 0n);
  }
});

test('a landing can catch a second packet at the same substep boundary', async () => {
  const { w, h } = await setup(2);
  h[200] = 64;
  const high = w.launch(200, 32);
  const low = w.launch(200, 32);
  w.step();
  assert.equal(h[200], 64);
  assert.equal(w.airborne(), 0n);
  assert.equal(w.spray_count(), 0);
  assert.equal(w.landing(high, 3), 1 / 120);
  assert.ok(w.landing(low, 3) < 1 / 120);
  assert.equal(w.land(200, high), 0);
  assert.notEqual(w.launch(200, 1), 0n);
  assert.ok(Number.isNaN(w.landing(high, 3)));
});

test('a two-substep tick follows the same flight and landing as two separate wave steps', async () => {
  const field = (w) => new Int32Array(w.memory.buffer, w.heights(), 257 * 257);
  for (const amount of [192, 256]) {
    const [a, b] = await Promise.all([setup(1), setup(1)]);
    for (const { w } of [a, b]) {
      assert.equal(w.init_spray(257, 0, 0, 16, 1), 1);
      field(w)[900] = amount;
      assert.notEqual(w.launch(900, amount), 0n);
    }
    for (let tick = 1; tick <= 4; tick++) {
      a.w.step();
      b.w.substep();
      if (tick === 3) {
        // Only the smaller packet returns during substep five.
        assert.equal(b.w.airborne(), amount === 192 ? 0n : 256n);
        assert.equal(field(b.w)[900], amount === 192 ? 192 : 0);
      }
      b.w.substep();
      assert.deepEqual(field(a.w), field(b.w));
      assert.equal(a.w.airborne(), b.w.airborne());
      assert.equal(a.w.airborne(), tick < 3 ? BigInt(amount) : 0n);
      if (tick === 3) {
        for (const offset of [-257, -1, 1, 257]) {
          assert.equal(field(a.w)[900 + offset] > 0, amount === 192);
        }
      }
    }
  }
});

test('face flows give the correct horizontal speeds at 240 wave steps per second', async () => {
  const { w } = await setup(1);
  const n = 384;
  assert.equal(w.init_spray(n, 0, 0, 16, 1), 1);
  const h = new Int32Array(w.memory.buffer, w.heights(), n * n);
  const c = n * 192 + 192;
  h[c] = 1000;
  h[c - 1] = 1400;
  h[c + 1] = 800;
  h[c - n] = 700;
  h[c + n] = 1200;
  h[0] = -5100;
  // Gain 1/9. W, E, N, S flows are 44, 22, -33, -22. The depth
  // is 100/16 and each column is 1/8 wide.
  w.substep();
  assert.equal(h[c], 1011);
  const ticket = w.launch(c, 100);
  const expected = [66 * 2.4, 11 * 240, -55 * 2.4];
  expected.forEach((v, i) => assert.ok(Math.abs(w.takeoff(ticket, i) * 65536 - v) < 0.0001));
});

test('a manual return catches a lower packet before the next withdrawal', async () => {
  const { w, h } = await setup(2);
  h[200] = 128;
  const high = w.launch(200, 64);
  const low = w.launch(200, 64);
  w.step();
  assert.equal(w.airborne(), 128n);
  assert.equal(w.land(200, high), 1);
  assert.equal(w.landing(low, 3), 1 / 120);
  assert.equal(h[200], 128);
  assert.equal(w.airborne(), 0n);
  assert.notEqual(w.launch(200, 64), 0n);
  assert.equal(h[200], 64);
});
