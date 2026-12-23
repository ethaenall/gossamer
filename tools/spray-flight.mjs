// Launch one parcel at a real crest. Leave all subsequent transfers to the solver.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bytes = readFileSync('public/ocean.wasm');
const rows = [];
for (const [size, offset] of [
  [128, 0],
  [192, 7],
  [320, -6],
]) {
  const {
    instance: { exports: w },
  } = await WebAssembly.instantiate(bytes);
  assert.equal(w.init_spray(size, 4, offset, 16, 1), 1);
  const h = new Int32Array(w.memory.buffer, w.heights(), size * size);
  for (let i = 0; i < 150; i++) w.step();
  const cell = h.reduce((best, v, i) => (v > h[best] ? i : best), 0);
  const ticket = w.launch(cell, 1024);
  assert.notEqual(ticket, 0n);
  let flightTicks = null;
  for (let i = 0; i <= 240; i++) {
    if (i) w.step();
    const air = w.airborne();
    assert.ok(air === 1024n || air === 0n);
    assert.equal(BigInt(h.reduce((a, b) => a + b, 0)) + air, 0n);
    if (air === 0n) {
      flightTicks ??= i;
      assert.equal(w.land(cell, ticket), 0, 'landed ticket still valid');
    } else assert.equal(flightTicks, null, 'packet reappeared');
  }
  rows.push({ size, offset, cell, flightTicks, airborne: Number(w.airborne()) });
}
console.table(rows);
if (process.argv.includes('--strict')) {
  assert.ok(
    rows.every((r) => r.flightTicks >= 2 && r.flightTicks <= 240),
    'Expected a real flight and automatic re-entry within two seconds',
  );
}
