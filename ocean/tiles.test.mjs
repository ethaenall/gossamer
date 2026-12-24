import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { ocean } from './model.js';
import { candidate } from './refinement.js';

const kernel = readFileSync('public/ocean.wasm');
const invalid = [[0, 0], [96, 0], [1088, 0], [64, NaN], [64, 13]];

test('check every face, block reconstruction and crest passage in Rust', () => {
  const bin = '.build/tile-tests' + (process.platform === 'win32' ? '.exe' : '');
  execFileSync('rustc', [
    '--edition=2021',
    '--test',
    '-O',
    '-Coverflow-checks=yes',
    'ocean/browser.rs',
    '-o',
    bin,
  ]);
  execFileSync(bin, [], { stdio: 'inherit' });
});

test('resetting the same grid reuses its Wasm storage', async () => {
  const { instance: { exports: w } } = await WebAssembly.instantiate(kernel);
  assert.equal(w.init_tiles(1024, 8), 1);
  const bytes = w.memory.buffer.byteLength;
  for (const x of [-7.25, 8, 0]) {
    assert.equal(w.init_tiles(1024, x), 1);
    assert.equal(w.memory.buffer.byteLength, bytes, 'same-size reset grew Wasm memory');
    assert.equal(w.active_cells(), 0);
  }
});

test('a rejected Wasm reset preserves the wave', async () => {
  const { instance: { exports: w } } = await WebAssembly.instantiate(kernel);
  const twin = await candidate(kernel, 128, 8);
  const frame = new Int32Array(128 ** 2);
  assert.equal(w.init_tiles(128, 8), 1);
  const bytes = w.memory.buffer.byteLength;
  for (let i = 0; i < 144; i++) {
    w.step_tiles();
    twin.advance(frame);
  }
  assert.ok(w.active_cells() > 0 && frame.some((h) => h !== 0));
  for (const [n, x] of invalid) {
    const active = w.active_cells();
    assert.equal(w.init_tiles(n, x), 0);
    assert.equal(w.active_cells(), active, 'rejected reset changed the active cells');
    assert.equal(w.memory.buffer.byteLength, bytes);
    const address = w.step_tiles();
    twin.advance(frame);
    const north = new Int32Array(w.memory.buffer, address, frame.length / 2);
    assert.deepEqual(north, frame.subarray(0, north.length));
  }
});

test('reject bad frames before advancing the pressure clock', async () => {
  // Reject fractional and wrapped sizes before Wasm converts them to i32.
  for (const [n, x] of [...invalid, [128.5, 0], [2 ** 32 + 64, 0]])
    await assert.rejects(candidate(kernel, n, x), RangeError);
  const sim = await candidate(kernel, 128, -12);
  const frame = new Int32Array(128 ** 2);
  for (let t = 0; t < 120; t++) {
    assert.throws(() => sim.advance(frame.subarray(1)), RangeError);
    assert.throws(() => sim.advance(new Uint32Array(frame.buffer)), RangeError);
  }
  sim.advance(frame.fill(7));
  assert.ok(frame.every((v) => v === 0));
  assert.equal(sim.activeCells, 0);
});

function checkShape(reference, actual, tick) {
  let norm = 0, error = 0, peak = 0;
  for (let i = 0; i < reference.length; i++) {
    const difference = Math.abs(reference[i] - actual[i]);
    norm += Math.abs(reference[i]);
    error += difference;
    peak = Math.max(peak, difference);
  }
  assert.ok(norm > 0, 'no reference wave at tick ' + tick);
  assert.ok(error / norm <= 0.02, `relative L1 at tick ${tick} was ${error / norm}`);
  assert.ok(peak / 65536 <= 0.1, `peak error at tick ${tick} was ${peak / 65536}`);
}

for (const n of [256, 320, 512, 768, 1024]) {
  test(`fine tiles follow the wave on the ${n} grid`, async () => {
    const offset = n === 512 ? 0 : n === 1024 ? 8 : -5.25;
    const sim = await candidate(kernel, n, offset);
    const frame = new Int32Array(n * n);
    const bytes = sim.stateBytes;
    const scored = n === 512 || n === 1024;
    // At 320 the rounded cell width can make the dense pressure slightly asymmetric.
    const dense = scored || n === 320 ? await ocean(kernel) : null;
    dense?.reset(n, 4, offset, 16);
    if (scored)
      assert.ok(bytes <= 0.75 * dense.bytes,
        `initial state exceeds 75% of dense storage (${bytes} vs ${dense.bytes} bytes)`);
    const probe = n * n / 2 + Math.floor(n * (0.5 + (offset + 12) / 48));
    let impact, arrival, referenceArrival;
    const last = dense ? 432 : 200;
    for (let t = 1; t <= last; t++) {
      const inspect = [112, 120, 180, 200, last].includes(t);
      if (inspect) frame.fill(2147483647);
      sim.advance(frame);
      assert.equal(sim.stateBytes, bytes);
      assert.equal(sim.activeCells % (2 * 32 * 32), 0);
      if (t <= 112) assert.equal(sim.activeCells, 0);
      if (t === 120) impact = sim.activeCells;
      let total = 0;
      for (let i = 0; i < frame.length; i++) total += frame[i];
      assert.equal(total, 0, 'volume at tick ' + t);
      if (dense) {
        dense.advance();
        if (dense.field[probe] > 6553) referenceArrival ??= t;
        if (frame[probe] > 6553) arrival ??= t;
        if ([144, 180, 240, 336, 432].includes(t)) checkShape(dense.field, frame, t);
      }
      if (inspect) {
        for (let j = 0; j < n / 2; j++) {
          const a = j * n, b = (n - j - 1) * n;
          assert.deepEqual(frame.subarray(a, a + n), frame.subarray(b, b + n));
        }
      }
    }
    if (dense) {
      assert.ok(referenceArrival && arrival, 'a crest missed the probe');
      assert.ok(Math.abs(arrival - referenceArrival) <= 1,
        `probe arrival at tick ${arrival}, expected ${referenceArrival} ± 1`);
    }
    assert.ok(impact > 0 && sim.activeCells > impact && sim.activeCells < n * n);
    assert.ok(frame.some((h) => h > 6553) && frame.some((h) => h < -6553));
  });
}
