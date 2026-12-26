import test from 'node:test';
import assert from 'node:assert/strict';
import { contactPlot } from '../src/contact-plot.js';

const quiet = (tick) => ({ tick, other: null, water: null, reaction: null });

test('quiet time, missing samples and a real zero occupy distinct columns', () => {
  assert.equal(contactPlot([]), null);
  const still = contactPlot([quiet(8), quiet(10)]);
  assert.equal(still.selected, 10);
  assert.deepEqual(still.paths, { Water: '', Cloth: '', Hair: '' });

  const zero = { tick: 9, other: 'Hair', water: 0, reaction: 0 };
  const plot = contactPlot([quiet(8), zero, quiet(11)]);
  assert.equal(plot.selected, 9);
  assert.equal(plot.paths.Water, 'M321 33v6');
  assert.equal(plot.paths.Hair, 'M321 113v6');
  assert.equal(plot.paths.Cloth, '');
  assert.equal(contactPlot([zero]).x(9), 480);
});

test('water selects the earliest peak and both tracks share the larger scale', () => {
  const rows = [
    { tick: 24, other: 'Cloth', water: -5, reaction: 20 },
    { tick: 25, other: 'Hair', water: 10, reaction: -10 },
    { tick: 26, other: 'Cloth', water: -10, reaction: -5 },
  ];
  const saved = structuredClone(rows);
  const plot = contactPlot(rows);
  assert.equal(plot.selected, 25);
  assert.deepEqual(plot.paths, {
    Water: 'M2 36v8M480 36v-16M958 36v16',
    Cloth: 'M2 116v-32M958 116v8',
    Hair: 'M480 116v16',
  });
  assert.deepEqual(rows, saved);
});

test('two seconds keep 240 distinct columns and both endpoints', () => {
  const rows = Array.from({ length: 240 }, (_, i) => ({
    tick: 1130 + i,
    other: i % 2 ? 'Cloth' : 'Hair',
    water: i + 1,
    reaction: -i - 1,
  }));
  const plot = contactPlot(rows);
  assert.equal(plot.selected, 1369);
  for (const [i, row] of rows.entries()) {
    const x = 2 + i * 4;
    assert.equal(plot.x(row.tick), x);
    assert.ok(plot.paths.Water.includes('M' + x + ' 36v-'));
    assert.ok(plot.paths[row.other].includes('M' + x + ' 116v'));
  }
});
