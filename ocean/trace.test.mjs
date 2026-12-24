import test from 'node:test';
import assert from 'node:assert/strict';
import { trace } from './trace.js';
import { section } from './section.js';

function plot(values) {
  const field = new Int32Array(16);
  field.set(values.map((v) => v * 65536), 4);
  return trace(section(field, 1));
}

test('a section keeps the zero line and both labels on a flat tank', () => {
  const line = plot([0, 0, 0, 0]);
  assert.equal(line.limit, 1);
  assert.equal(line.points, '60.000,80.000 180.000,80.000 300.000,80.000 420.000,80.000');
  assert.deepEqual(line.crest, { x: 60, y: 80, label: '0.000 at x -18.000' });
  assert.deepEqual(line.crest, line.trough);
});

test('a deeper trough sets the scale for both signs', () => {
  const line = plot([-4, 2, 0, 2]);
  assert.equal(line.limit, 4);
  assert.deepEqual(line.crest, { x: 180, y: 46, label: '+2.000 at x -6.000' });
  assert.deepEqual(line.trough, { x: 60, y: 148, label: '-4.000 at x -18.000' });
  assert.equal(line.points, '60.000,148.000 180.000,46.000 300.000,80.000 420.000,46.000');
});

test('the row extrema can both be below or above zero', () => {
  const low = plot([-2, -2, -1, -3]);
  assert.equal(low.crest.label, '-1.000 at x +6.000');
  assert.equal(low.trough.label, '-3.000 at x +18.000');
  const high = plot([4, 2, 1, 1]);
  assert.equal(high.trough.label, '+1.000 at x +6.000');
  assert.equal(high.crest.y, 12);
});

test('a single solver unit on either side of still water keeps its sign', () => {
  const line = plot([-1 / 65536, 0, 1 / 65536, 0]);
  assert.equal(line.crest.label, '+0.000015 at x +6.000');
  assert.equal(line.trough.label, '-0.000015 at x -18.000');
});
