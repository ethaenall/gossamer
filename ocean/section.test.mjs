import test from 'node:test';
import assert from 'node:assert/strict';
import { section } from './section.js';

test('a row uses signed scene units and keeps its own copy', () => {
  const field = new Int32Array(16);
  field.set([-98304, 1, 32768, 32768], 4);
  const line = section(field, 1);
  field.fill(0);
  assert.deepEqual([...line.heights], [-1.5, 1 / 65536, 0.5, 0.5]);
  assert.equal(line.crest, 2);
  assert.equal(line.trough, 0);
  assert.equal(line.z, -6);
  assert.equal(line.x0, -18);
  assert.equal(line.x0 + 3 * line.dx, 18);
});

test('the two middle rows straddle zero and edge cells sit half a step inside the walls', () => {
  for (const n of [96, 192, 256, 384, 512, 768, 1024]) {
    const field = new Int32Array(n * n);
    const { dx } = section(field, 0);
    assert.equal(section(field, n / 2 - 1).z, -dx / 2);
    assert.equal(section(field, n / 2).z, dx / 2);
    assert.equal(section(field, n - 1).z, 24 - dx / 2);
  }
});

test('rejects invalid fields and rows before sampling', () => {
  assert.throws(() => section(new Int32Array(3), 0), TypeError);
  assert.throws(() => section(new Uint32Array(4), 0), TypeError);
  for (const row of [-1, 0.5, 2, NaN]) {
    assert.throws(() => section(new Int32Array(4), row), RangeError);
  }
});
