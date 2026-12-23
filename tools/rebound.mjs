// A passive tank, released from rest, should not throw a dry sphere
// higher than its release point. This is a necessary check, not a proof.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ocean } from '../ocean/model.js';

const bytes = readFileSync('public/ocean.wasm');
const rows = [];
for (const [size, x, density] of [
  [128, 0, 0.25],
  [192, 6, 0.25],
  [320, -6, 0.5],
  [256, 3.3, 0.25], // 17.6 cells off center
]) {
  const sea = await ocean(bytes);
  sea.reset(size, 4, x, 16, density);
  const release = sea.y;
  let bottom = release,
    rebound = -Infinity,
    crest = 0;
  for (let tick = 1; tick <= 720; tick++) {
    sea.advance();
    assert.equal(sea.field.length, size * size);
    const { max, residual } = sea.measure();
    assert.equal(residual, 0, 'water ledger at tick ' + tick);
    assert.ok(Number.isFinite(sea.y));
    bottom = Math.min(bottom, sea.y);
    if (bottom < 0) rebound = Math.max(rebound, sea.y);
    crest = Math.max(crest, max);
  }
  assert.ok(crest > 0.1 && bottom < 0 && rebound > 0, 'need a wave, dive and resurfacing');
  rows.push({ size, x, density, release, bottom, rebound, excess: rebound - release, crest });
}
console.table(rows);
if (process.argv.includes('--strict')) {
  assert.ok(
    rows.every((r) => r.excess <= 0.05),
    'Rebound exceeded release by over 0.05 scene units',
  );

  // Prescribed path, no density. Compare the whole fields from draft #6.
  for (const [size, x, tick, expected] of [
    [192, 0, 144, '812f08683c484b5a449fbaf937c96fd5e5b9655526cee841f592bea6b5807f32'],
    [384, 5, 192, '3fe189f58561d00419a60fb11211036c09520698cc91ed8b28f6b8ac922c5f9e'],
    [512, -6, 240, '64575df9013163832c44601578ea84858d7a3341a9feefd9a709843dc1cd7029'],
  ]) {
    const sea = await ocean(bytes);
    sea.reset(size, 4, x, 16);
    sea.advance(tick);
    assert.equal(sea.measure().residual, 0);
    assert.equal(createHash('sha256').update(sea.field).digest('hex'), expected);
  }
  console.log('All three prescribed height fields match.');
}

if (process.argv.includes('--energy')) {
  // Read the private face fluxes without adding diagnostics to the browser.
  const binary = '.build/rebound';
  execFileSync(
    'rustc',
    ['--edition=2021', '-O', '-Coverflow-checks=yes', 'tools/rebound.rs', '-o', binary],
    { stdio: 'inherit' },
  );
  for (const { size, x, density, rebound } of rows) {
    execFileSync(binary, [size, x, density, rebound].map(String), { stdio: 'inherit' });
  }
}
