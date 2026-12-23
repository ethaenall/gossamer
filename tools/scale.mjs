import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { createHash } from 'node:crypto';
import { ocean } from '../ocean/model.js';
import assert from 'node:assert/strict';
const bytes = readFileSync('public/ocean.wasm');
const results = [];
for (const n of [96, 192, 256, 384, 512, 768, 1024]) {
  const sea = await ocean(bytes);
  sea.reset(n);
  sea.advance(90);
  const costs = [];
  let crest = 0;
  for (let k = 0; k < 180; k++) {
    const start = performance.now();
    sea.advance();
    costs.push(performance.now() - start);
    if (k % 15 === 14) {
      const { residual, max } = sea.measure();
      assert.equal(residual, 0);
      crest = Math.max(max, crest);
    }
  }
  assert.ok(crest > 0);
  costs.sort((a, b) => a - b);
  const rows = {
    n,
    cells: n * n,
    substeps: Math.ceil(n / 256),
    medianMs: costs[89],
    p95Ms: costs[170],
    wasmMiB: sea.bytes / 1048576,
    peakSampledCrest: crest,
    residual: sea.measure().residual,
  };
  console.log(n, rows.medianMs.toFixed(3), rows.p95Ms.toFixed(3), rows.wasmMiB, crest);
  results.push(rows);
}
writeFileSync(
  '.build/ocean-scale.json',
  JSON.stringify(
    {
      cpu: cpus()[0].model,
      node: process.version,
      module: createHash('sha256').update(bytes).digest('hex'),
      warmUp: 90,
      samples: 180,
      ticksPerSecond: 120,
      radius: 4,
      gravity: 16,
      results,
    },
    null,
    2,
  ) + '\n',
);
