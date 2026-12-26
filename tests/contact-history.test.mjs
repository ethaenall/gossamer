import test from 'node:test';
import assert from 'node:assert/strict';
import { contactHistory } from '../src/contact-history.js';

test('a quiet tick differs from an observed contact with zero net impulse', () => {
  const history = contactHistory();
  history.record(20, null);
  history.record(21, { tick: 21, other: 'Hair', water: -5, reaction: 5 });
  history.record(22, { tick: 22, other: 'Cloth', water: 12, reaction: -11 });
  assert.deepEqual(history.snapshot(), [
    { tick: 20, other: null, water: null, reaction: null, net: null },
    { tick: 21, other: 'Hair', water: -5, reaction: 5, net: 0 },
    { tick: 22, other: 'Cloth', water: 12, reaction: -11, net: 1 },
  ]);
});

test('ticks bound the window across pauses, skipped samples, wraparound and reset', () => {
  const history = contactHistory(3);
  const ticks = () => history.snapshot().map((row) => row.tick);
  for (const tick of [18, 19, 20, 21, 21]) history.record(tick, null);
  assert.deepEqual(ticks(), [19, 20, 21]);
  history.record(23, null);
  assert.deepEqual(ticks(), [21, 23]);
  history.record(1, null);
  history.record(20, null);
  assert.deepEqual(ticks(), [20]);
  history.clear();
  assert.deepEqual(ticks(), []);
});

test('the inspector can change a comparison without changing the recording', () => {
  const history = contactHistory();
  const pair = { tick: 7, other: 'Hair', water: 10, reaction: -10 };
  history.record(7, pair);
  pair.reaction = 10;
  history.snapshot()[0].reaction = 20;
  assert.equal(history.snapshot()[0].reaction, -10);
  assert.throws(() => history.record(8, pair), RangeError);
  assert.throws(() => contactHistory(0), RangeError);
});
