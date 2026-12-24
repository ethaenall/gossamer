// Regression snapshots for changes to the face sweeps in sea.rt. Feed the
// little-endian WebAssembly bytes directly into the digest, including all
// interior cells. A correct total alone cannot catch a wave shifted one cell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ocean } from './model.js';

const kernel = readFileSync('public/ocean.wasm');
const cases = [
  // Grid, impact offset, tick, SHA-256 of the signed fixed-point height field.
  [192, 0, 144, '812f08683c484b5a449fbaf937c96fd5e5b9655526cee841f592bea6b5807f32'],
  [384, 5, 192, '3fe189f58561d00419a60fb11211036c09520698cc91ed8b28f6b8ac922c5f9e'],
  [512, -6, 240, '64575df9013163832c44601578ea84858d7a3341a9feefd9a709843dc1cd7029'],
  [768, 0, 270, 'a43a94a1dc30511941a1afa282900601a424895bbe86a175f174c3ef6f49650d'],
];

for (const [size, offset, tick, expected] of cases) {
  test(`height replay at ${size}², offset ${offset}, tick ${tick}`, async () => {
    const sea = await ocean(kernel);
    sea.reset(size, 4, offset, 16);
    sea.advance(tick);
    assert.equal(sea.measure().residual, 0);
    assert.equal(sea.field.length, size * size);
    assert.equal(createHash('sha256').update(sea.field).digest('hex'), expected);
  });
}

test('flat heads retain momentum on the first and last faces', async () => {
  const sea = await ocean(kernel);
  const n = 256;
  for (const sign of [-1, 1]) {
    sea.reset(n, 0);
    // The two outgoing rates at each corner have magnitude 19.
    const last = n * n - 1;
    sea.field[0] = sign * 100;
    sea.field[last] = -sign * 100;
    sea.advance();
    sea.field.fill(0);
    sea.advance();
    // Inertia still moves 18 units per face with no pressure difference.
    const expected = new Int32Array(n * n);
    expected[0] = -sign * 36;
    expected[1] = expected[n] = sign * 18;
    expected[last] = sign * 36;
    expected[last - 1] = expected[last - n] = -sign * 18;
    assert.deepEqual(sea.field, expected);
  }
});
