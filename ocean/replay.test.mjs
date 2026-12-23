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
