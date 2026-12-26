import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { ocean } from '../ocean/model.js';
import { candidate } from '../ocean/refinement.js';

const kernel = readFileSync('public/ocean.wasm');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const frames = [144, 180, 240, 336, 432];
const warmup = 90;
// Freeze the dense reference, including the right-wall reflection.
const cases = [
  [512, 0, '29ed5241da35ee3860a48259983678dcf16b46372fd80ac08bd873b426e31680'],
  [1024, 8, '41957d250b3af91b1bb9a0abbdc930f0da9df54fe23e988852bedbc32b9d5148'],
];
const q = 65536;

function metrics(expected, actual) {
  let scale = 0,
    error = 0,
    peak = 0;
  for (let i = 0; i < expected.length; i++) {
    const d = Math.abs(expected[i] - actual[i]);
    scale += Math.abs(expected[i]);
    error += d;
    peak = Math.max(peak, d);
  }
  assert.ok(scale > 0, 'reference has no waves');
  return { relativeL1: error / scale, maxError: peak / q };
}
function timed(sim) {
  const before = performance.now();
  sim.model.advance(sim.frame);
  const elapsed = performance.now() - before;
  if (sim.tick++ >= warmup) sim.ms.push(elapsed);
}
function sample(sim, probe) {
  const field = sim.frame;
  let total = 0;
  for (let i = 0; i < field.length; i++) total += field[i];
  assert.equal(total, 0, 'volume at tick ' + sim.tick);
  if (field[probe] > 0.1 * q) sim.arrival ??= sim.tick;
  const bytes = sim.model.stateBytes;
  assert.ok(Number.isSafeInteger(bytes) && bytes > 0, 'missing solver memory');
  sim.peakBytes = Math.max(sim.peakBytes, bytes);
}
function stats(sim) {
  sim.ms.sort((a, b) => a - b);
  const percentile = (p) => sim.ms[Math.ceil(p * sim.ms.length) - 1];
  return {
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    stateBytes: sim.peakBytes,
    arrival: sim.arrival,
  };
}
function run(model, size) {
  return {
    model,
    frame: new Int32Array(size * size),
    tick: 0,
    ms: [],
    peakBytes: 0,
    arrival: null,
  };
}

async function compare(size, offset, expectedHash) {
  const dense = await ocean(kernel, { reference: true });
  dense.reset(size, 4, offset, 16);
  const reference = run(
    {
      advance(out) {
        dense.advance();
        out.set(dense.field);
      },
      get stateBytes() {
        return dense.bytes;
      },
    },
    size,
  );
  const trial = run(await candidate(Uint8Array.from(kernel), size, offset), size);
  // First crossing 12 scene units to the right of the impact.
  const probe = size * (size / 2) + Math.floor(size * (0.5 + (offset + 12) / 48));
  const checks = [];
  const activeCells = new Array(frames.at(-1));
  for (let tick = 1; tick <= frames.at(-1); tick++) {
    // Alternate who runs first. Include frame reconstruction in both clocks.
    if (tick % 2) {
      timed(reference);
      timed(trial);
    } else {
      timed(trial);
      timed(reference);
    }
    sample(reference, probe);
    sample(trial, probe);
    const count = trial.model.activeCells;
    assert.ok(Number.isSafeInteger(count) && count >= 0 && count <= size * size);
    activeCells[tick - 1] = count;
    if (frames.includes(tick))
      checks.push({
        tick,
        ...metrics(reference.frame, trial.frame),
        referenceHash: digest(reference.frame),
      });
  }
  assert.equal(checks.at(-1).referenceHash, expectedHash, 'dense reference changed');
  assert.ok(reference.arrival !== null, 'reference missed the probe');
  const full = stats(reference),
    test = stats(trial);
  const summary = {
    size,
    offset,
    p95Ratio: test.p95Ms / full.p95Ms,
    memoryRatio: test.stateBytes / full.stateBytes,
    worstL1: Math.max(...checks.map((x) => x.relativeL1)),
    maxError: Math.max(...checks.map((x) => x.maxError)),
    arrivalDelta: test.arrival === null ? null : test.arrival - full.arrival,
  };
  return { full, test, checks, summary, activeCells };
}
const results = [];
for (const args of cases) {
  const result = await compare(...args);
  results.push(result);
  console.table({ dense: result.full, candidate: result.test });
  console.log(result.summary);
}
// An optional off-center drop beyond the two scored runs.
let extra;
if (process.argv.includes('--extra')) {
  extra = await compare(
    1024,
    -7.25,
    '97a20399128d440dded88be55e4c00f0a39151d43ea296a584554a24d7543a6c',
  );
  console.log('Additional offset', extra.summary);
}
writeFileSync(
  '.build/adaptive.json',
  JSON.stringify(
    {
      baseline: 'full contracted sweep',
      cpu: cpus()[0].model,
      node: process.version,
      wasm: digest(kernel),
      warmup,
      ticks: frames.at(-1),
      radius: 4,
      gravity: 16,
      results,
      extra,
    },
    null,
    2,
  ) + '\n',
);

if (process.argv.includes('--strict')) {
  const failures = [];
  for (const { summary: s } of results) {
    if (s.worstL1 > 0.02) failures.push(s.size + '² relative L1 above 2%');
    if (s.maxError > 0.1) failures.push(s.size + '² single-cell error above 0.1');
    if (s.arrivalDelta === null || Math.abs(s.arrivalDelta) > 1)
      failures.push(s.size + '² missed arrival by more than one tick');
    if (s.p95Ratio > 0.6) failures.push(s.size + '² p95 above 60% of dense time');
    if (s.memoryRatio > 0.75) failures.push(s.size + '² state above 75% of dense memory');
  }
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
