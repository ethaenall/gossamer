import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { height, sweep } from '../tools/swept-cloth.mjs';

const face = [
  [0, 0, 0],
  [0, 0, 2],
  [2, 0, 0],
];
function checkTime(result, t) {
  assert.equal(result.kind, 'hit');
  assert.ok(result.lo <= t && t <= result.hi && result.hi - result.lo < 1e-6);
}

test('first contact follows relative motion, including when only the face moves', () => {
  const drop0 = [0.4, 1, 0.4];
  const raised = face.map(([x, y, z]) => [x, y + 2, z]);
  checkTime(sweep({ drop0, drop1: drop0, face0: face, face1: raised }, 0.25), 0.375);
  checkTime(sweep({ drop0, drop1: [0.4, -1, 0.4], face0: face, face1: face }, 0.25), 0.375);
});

test('one moving vertex tilts the face through a stationary sphere', () => {
  // Plane y = t*z. The inside projection reaches the radius at t = 1/2.
  const center = [0.4, 0.5, 0.5];
  const tilt = [face[0], [0, 2, 2], face[2]];
  const path = { drop0: center, drop1: center, face0: face, face1: tilt };
  checkTime(sweep(path, 0.25 / Math.hypot(1, 0.5)), 0.5);
});

test('edge and collapsed vertex contacts use the finite sphere radius', () => {
  const path = { drop0: [-0.3, 1, 0.5], drop1: [-0.3, -1, 0.5], face0: face, face1: face };
  checkTime(sweep(path, 0.5), 0.3); // 3-4-5 triangle in the edge-normal plane
  assert.equal(sweep(path, 0.2999).kind, 'miss');
  const point = Array(3).fill([0, 0, 0.5]);
  checkTime(sweep({ ...path, face0: point, face1: point }, 0.5), 0.3);
});

test.before(() => {
  execFileSync('rustc', [
    '--edition=2021',
    '-O',
    'tests/swept-cloth.rs',
    '-o',
    '.build/swept-cloth',
  ]);
});

function run(...args) {
  return execFileSync('.build/swept-cloth', args, { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

test('the rising sheet catches the crossing drop and leaves the near miss alone', (t) => {
  const [hit, clear] = run();
  const radius = 0.062; // half the water-water contact gap, zero-thickness cloth
  const first = sweep(hit, radius);
  assert.equal(first.kind, 'hit');
  assert.ok(first.hi - first.lo < 1e-6);
  assert.ok(hit.impact >= first.lo - 1e-6 && hit.impact <= first.hi + 1e-6);
  assert.ok(height(hit.drop0, hit.face0) > radius);
  assert.ok(height(hit.drop1, hit.face1) < -radius);
  // Even swept vertex tests with the larger pair gap miss the crossing.
  for (let i = 0; i < 3; i++) {
    const face0 = Array(3).fill(hit.face0[i]);
    const face1 = Array(3).fill(hit.face1[i]);
    assert.equal(sweep({ ...hit, face0, face1 }, 0.144).kind, 'miss');
  }
  assert.equal(sweep(clear, radius).kind, 'miss');
  assert.ok(clear.impact > 1);
  assert.deepEqual(clear.actualDrop, clear.drop1);
  assert.deepEqual(clear.actualFace, clear.face1);

  const final = height(hit.actualDrop, hit.actualFace);
  t.diagnostic(
    `First touch in [${first.lo}, ${first.hi}] ticks. Coupled signed height ${final.toFixed(6)} (target >= ${radius}).`,
  );
  assert.ok(final >= radius - 1e-4, 'Drop crossed the sheet or ended embedded in it');
  assert.ok(
    hit.actualFace.some((p, i) => p[1] < hit.face1[i][1] - 1e-6),
    'Cloth did not receive a downward reaction',
  );
});

test('first face, shared edge, turning face and pinned reaction', () => {
  execFileSync('.build/swept-cloth', ['--contacts']);
});

test('seeded solver sweeps agree with the moving triangle oracle', (t) => {
  const radius = Math.fround(0.062);
  const paths = run('--sweeps');
  assert.equal(paths.length, 16 * 8);
  let hits = 0;
  let worst = 0;
  for (const [i, path] of paths.entries()) {
    const label = `seed 11, case ${i} (${path.name})`;
    const first = sweep(path, radius);
    assert.equal(first.kind, path.name.startsWith('clear') ? 'miss' : 'hit', label);
    if (first.kind === 'miss') {
      assert.equal(path.hit, null, label);
      continue;
    }
    assert.ok(path.hit, label);
    hits++;
    const { time, weights, normal } = path.hit;
    const error = Math.max(0, first.lo - time, time - first.hi);
    worst = Math.max(worst, error);
    assert.ok(first.hi - first.lo < 2e-6, label);
    assert.ok(time >= 0 && time <= 1 && error < 1.5e-4, `${label} off by ${error} ticks`);

    // At the reported time the weighted cloth point plus one radius along
    // the contact normal should reconstruct the center of the moving drop.
    assert.ok(weights.every((w) => w >= -1e-6), label);
    assert.ok(Math.abs(weights.reduce((a, b) => a + b) - 1) < 1e-6, label);
    assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-5, label);
    const mix = (a, b) => a + time * (b - a);
    const residual = path.drop0.map((p, axis) => {
      const foot = weights.reduce(
        (s, w, j) => s + w * mix(path.face0[j][axis], path.face1[j][axis]),
        0,
      );
      return mix(p, path.drop1[axis]) - foot - radius * normal[axis];
    });
    assert.ok(Math.hypot(...residual) < 2e-5, label);
  }
  assert.equal(hits, 96);
  t.diagnostic(`${hits} hits, ${paths.length - hits} misses. Worst time error was ${worst} ticks.`);
});
