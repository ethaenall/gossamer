// Launch one parcel at a real crest. Leave all subsequent transfers to the solver.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bytes = readFileSync('public/ocean.wasm');
const Q = 65536;
const gravity = 16;
const radius = 4;
const amount = 1024;

// These three traces land before a reflection. The rectangle bound
// below needs monotone horizontal motion on each axis.
function interior(x) {
  assert.ok(Math.abs(x) < 24, 'the reference path reached a wall');
  return x;
}

// Use the documented tie band in units of 1/512 cell.
function snap(size, u) {
  const units = u * 512;
  const boundary = Math.round(units);
  return Math.abs(units - boundary) <= 2048 * Number.EPSILON * size ? boundary / 512 : u;
}
for (const sign of [-1, 1]) {
  const tie = 1 / 512;
  const delta = sign * 320 * Number.EPSILON;
  assert.equal(snap(320, tie + 3 * delta), tie);
  assert.equal(snap(320, tie + 5 * delta), tie + 5 * delta);
}

function patch(size, [x, , z]) {
  const grid = (v) => Math.max(0, Math.min(size - 1, ((v + 24) * size) / 48 - 0.5));
  return area(size, grid(x), grid(z));
}

function deposit(size, point) {
  const { u, v } = patch(size, point);
  return area(size, snap(size, u), snap(size, v));
}

function area(size, u, v) {
  const west = Math.floor(u);
  const east = Math.ceil(u);
  const north = Math.floor(v) * size;
  const south = Math.ceil(v) * size;
  return {
    u, v,
    cells: [north + west, north + east, south + west, south + east],
    fx: u - west,
    fz: v - Math.floor(v),
  };
}

function level(h, { cells, fx, fz }) {
  const [a, b, c, d] = cells.map((i) => h[i]);
  return ((1 - fz) * ((1 - fx) * a + fx * b) + fz * ((1 - fx) * c + fx * d)) / Q;
}

// Compare every changed column, including the absence of credits outside the patch.
function checkDeposit(h, water, { cells, fx, fz }) {
  const east = Math.round(256 * fx) / 256;
  const south = Math.round((amount * Math.round(256 * fz)) / 256);
  const north = amount - south;
  const ne = Math.round(north * east);
  const se = Math.round(south * east);
  const parts = [north - ne, ne, south - se, se];
  const expected = new Map();
  cells.forEach((cell, i) => {
    if (parts[i]) expected.set(cell, (expected.get(cell) ?? 0) + parts[i]);
  });
  const credits = new Map();
  for (let i = 0; i < h.length; i++) {
    if (h[i] !== water[i]) credits.set(i, h[i] - water[i]);
  }
  assert.deepEqual(credits, expected, 'landing cells or amounts differ');
  return [...credits];
}

// The reference sees only the two height fields. Bound the surface over
// the entire rectangle swept between two samples. In each grid square its
// maximum is at a corner of that rectangle or a cut at a column center,
// at one of the two times. The arc has its minimum at a time endpoint.
function crossing(before, after, size, at, step, hz) {
  const seconds = (s) => (step - 1 + s) / hz;
  const position = (s) => at(seconds(s));
  const levelAt = (s, a) => (1 - s) * level(before, a) + s * level(after, a);
  function cuts(a, b) {
    const result = [a, b];
    for (let i = Math.floor(Math.min(a, b)) + 1; i < Math.max(a, b); i++) result.push(i);
    return result;
  }
  let visits = 0;
  function find(lo, hi, left, right) {
    assert.ok(++visits < 10000, 'unresolved reference interval');
    const a = patch(size, left);
    const b = patch(size, right);
    if (left[1] < levelAt(lo, a)) return seconds(lo);
    let top = -Infinity;
    for (const u of cuts(a.u, b.u)) {
      for (const v of cuts(a.v, b.v)) {
        const corner = area(size, u, v);
        top = Math.max(top, levelAt(lo, corner), levelAt(hi, corner));
      }
    }
    if (Math.min(left[1], right[1]) > top) return null;
    // Even a tiny delay can put a westbound tie outside the snap band.
    if (hi - lo <= Number.EPSILON) {
      const gap = right[1] - levelAt(hi, b);
      return gap < 0 || (hi === 1 && gap === 0) ? seconds(hi) : null;
    }
    const mid = (lo + hi) / 2;
    const center = position(mid);
    return find(lo, mid, left, center) ?? find(mid, hi, center, right);
  }
  return find(0, 1, position(0), position(1));
}

// A drop just west of a weight tie ends slightly above a steep slope.
// Rounding its horizontal position here would invent an endpoint hit.
{
  const h = new Int32Array(96 * 96);
  h[48 * 96 + 49] = 4096 * Q;
  const at = (t) => [0.25 + 1 / 1024 - 2 ** -45, 9 - t * t, 0.25];
  assert.equal(crossing(h, h, 96, at, 1, 1), null, 'clear of the unrounded slope');
}

// A horizontal trip of one cell on each axis. All 65 uniformly spaced
// samples miss the wet interval (129/256, 131/256) of a wave step.
{
  const h = new Int32Array(96 * 96);
  const c = 48 * 96 + 48;
  h[c + 1] = h[c + 96] = 33280;
  h[c + 97] = 992;
  const at = (t) => [0.25 + 60 * t, 16899 / Q - 7.03125 * t * t, 0.25 + 60 * t];
  const t = crossing(h, h, 96, at, 1, 120);
  assert.ok(Math.abs(t * 120 - 129 / 256) < 1e-10);
}

// After s steps the drop has fallen 36*s² height units. At s = 16/3
// it has moved west 4097/512 cells. The half weight rounds east.
{
  const water = new Int32Array(96 * 96);
  const credited = water.slice();
  credited[48 * 96 + 40] = amount;
  const vx = (-60 * 3 * 4097) / 8192;
  const at = (t) => [0.25 + vx * t, amount / Q - 0.5 * 15.8203125 * t * t, 0.25];
  const t = crossing(water, water, 96, at, 6, 120);
  assert.ok(Math.abs(t - 2 / 45) < 1e-9);
  checkDeposit(credited, water, deposit(96, at(t)));
}

// Replay only the four faces of this interior crest. Count all flows inward.
// The three traces stay far below the overflow limits.
function crestVelocity(twin, water, size, cell, offset, steps) {
  assert.ok(cell >= size && cell < water.length - size && cell % size && cell % size < size - 1);
  const f = Math.fround;
  const square = (x) => f(x * x);
  const hz = 120 * steps;
  const dt = f(1 / hz);
  const dx = f(48 / size);
  const gain = square(f(f(10 * dt) / dx));
  const keep = f(1 - f(f(0.48) * dt));
  const center = (i) => f(f((0.5 - size / 2) * dx) + f(i * dx));
  const cells = [cell, cell - 1, cell + 1, cell - size, cell + size];
  const flow = new Int32Array(4);
  const term = (value, factor) => Math.trunc(f(f(value) * factor));
  for (let step = 1; step <= 150 * steps; step++) {
    // Pressure at the new time acts on the old heights.
    const t = f(step * dt);
    const y = f(11 - f(f(0.5 * gravity * t) * t));
    const cap = f(square(radius) - square(y));
    const head = cells.map((k) => {
      const x = f(center(k % size) - offset);
      const z = center(Math.floor(k / size));
      const u = f(Math.max(0, f(f(cap - square(x)) - square(z))) / square(radius));
      return water[k] + Math.trunc(f(f(f(Q * 2.2 * radius) * u) * u));
    });
    // Truncate the pressure and inertia terms separately, toward zero.
    for (let i = 0; i < 4; i++) {
      flow[i] = term(head[i + 1] - head[0], gain) + term(flow[i], keep);
    }
    const before = water[cell];
    twin.substep();
    assert.equal(water[cell] - before, flow.reduce((a, b) => a + b), 'crest inflow differs');
  }
  const [west, east, north, south] = flow;
  const scale = f(f(0.5 * dx * gravity) / f(Q * 100 * dt));
  const speed = (sum) => f(f(sum) * scale);
  return [speed(west - east), f(f(west + east + north + south) * (hz / Q)), speed(north - south)];
}

const rows = [];
for (const [size, offset] of [
  [128, 0],
  [192, 7],
  [320, -6],
]) {
  const w = (await WebAssembly.instantiate(bytes)).instance.exports;
  const twin = (await WebAssembly.instantiate(bytes)).instance.exports;
  assert.equal(w.init_spray(size, radius, offset, gravity, 1), 1);
  assert.equal(twin.init(size, radius, offset, gravity), 1);
  const h = new Int32Array(w.memory.buffer, w.heights(), size * size);
  const water = new Int32Array(twin.memory.buffer, twin.heights(), size * size);
  const steps = Math.ceil(size / 256);
  const hz = 120 * steps;
  for (let i = 0; i < 150; i++) w.step();
  const cell = h.reduce((best, v, i) => (v > h[best] ? i : best), 0);

  // The twin gets the same debit by hand but never launches a packet.
  const velocity = crestVelocity(twin, water, size, cell, offset, steps);
  assert.deepEqual(h, water, 'pre-launch heights differ');

  const center = (i) => ((i + 0.5) * 48) / size - 24;
  const from = [center(cell % size), water[cell] / Q, center(Math.floor(cell / size))];
  water[cell] -= amount;
  const ticket = w.launch(cell, amount);
  assert.notEqual(ticket, 0n);
  assert.deepEqual([0, 1, 2].map((axis) => w.takeoff(ticket, axis)), velocity, 'takeoff differs');
  const [vx, vy, vz] = velocity;
  assert.ok(Math.hypot(vx, vz) > 0, 'expected horizontal motion');

  const at = (t) => [
    interior(from[0] + vx * t),
    from[1] + vy * t - 0.5 * gravity * t * t,
    interior(from[2] + vz * t),
  ];

  const previous = new Int32Array(water.length);
  let flightTicks = null;
  for (let k = 0; k <= 240 * steps; k++) {
    if (k) {
      if (steps === 1) w.step();
      else w.substep(); // Observe the deposit before the next substep redistributes it.
    }
    const air = w.airborne();
    assert.ok(air === 1024n || air === 0n);
    assert.equal(BigInt(h.reduce((a, b) => a + b, 0)) + air, 0n);
    if (flightTicks === null) {
      previous.set(water);
      if (k) twin.substep();
      const seconds = k ? crossing(previous, water, size, at, k, hz) : null;
      if (seconds === null) {
        const p = at(k / hz);
        assert.equal(air, 1024n, 'landed above the moving surface');
        assert.deepEqual(h, water, 'water changed in flight');
        assert.equal(w.spray_count(), 1);
        const live = new Float32Array(w.memory.buffer, w.spray_positions(), 3);
        assert.ok(p.every((v, i) => Math.abs(live[i] - v) < 2e-6), 'trajectory differs');
      } else {
        assert.equal(air, 0n, 'missed the first crossing of the moving surface');
        const hit = [0, 1, 2].map((axis) => w.landing(ticket, axis));
        const observed = w.landing(ticket, 3);
        assert.ok(Math.abs(observed - seconds) < 1e-9, 'contact time differs');
        assert.ok(at(seconds).every((v, i) => Math.abs(hit[i] - v) < 1e-8), 'hit differs');
        const credits = checkDeposit(h, water, deposit(size, at(seconds)));
        console.log(JSON.stringify({
          size, cell, from, velocity, substep: k, hz, seconds: observed,
          referenceSeconds: seconds, hit, credits,
        }));
      }
    }
    if (air === 0n) {
      flightTicks ??= Math.ceil(k / steps);
      assert.equal(w.spray_count(), 0);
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
