import { readFileSync } from 'node:fs';
import { cpus, platform, arch } from 'node:os';
import { load } from '../src/sim.js';
const s = await load(readFileSync('public/solver.wasm'));
s.settle();
s.tick(300);
const cost = [];
let peak = 0;
for (let i = 0; i < 600; i++) {
  s.input.lift = +(i >= 90 && i < 510);
  s.input.comb = +(i >= 280 && i < 450);
  const start = performance.now();
  s.tick(2);
  s.read();
  cost.push(performance.now() - start);
  peak = Math.max(peak, s.count);
}
cost.sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      mode: 'WebAssembly, 2 ticks plus positions, no GPU or UI',
      host: cpus()[0].model,
      os: platform() + ' ' + arch(),
      node: process.version,
      frames: cost.length,
      peak,
      cloth: s.cloth,
      guides: s.strands,
      pointsPerGuide: s.points,
      medianMs: cost[300],
      p95Ms: cost[570],
    },
    null,
    2,
  ),
);
