// Plot the same 64 center-row samples on both grids, outside the timed run.
import { readFileSync, writeFileSync } from 'node:fs';
import { ocean } from '../ocean/model.js';
import { candidate } from '../ocean/refinement.js';

const kernel = readFileSync('public/ocean.wasm');
const dense = await ocean(kernel);
dense.reset(512);
dense.advance(180);
const trial = await candidate(kernel, 512, 0);
const out = new Int32Array(512 ** 2);
for (let t = 0; t < 180; t++) trial.advance(out);
const row = (field) =>
  Array.from(field.subarray(256 * 512 + 224, 256 * 512 + 288), (h) => h / 65536);
const a = row(dense.field),
  b = row(out);
const x = (i) => 80 + (i + 0.5) * 12;
const y = (h) => +(108 + (-1.5 - h) * 160).toFixed(2);
const line = (heights) => heights.map((h, i) => x(i) + ',' + y(h)).join(' ');
const grid = [-1.5, -2, -2.5, -3]
  .map(
    (h) =>
      '<path stroke="#29414a" d="M80 ' +
      y(h) +
      'h768"/><text x="65" y="' +
      (y(h) + 6) +
      '" text-anchor="end">' +
      h.toFixed(1) +
      '</text>',
  )
  .join('\n');
const ticks = [-3, -2, -1, 0, 1, 2, 3]
  .map((k) => '<text x="' + (464 + 128 * k) + '" y="380" text-anchor="middle">' + k + '</text>')
  .join('\n');
const delta = Math.abs(a[32] - b[32]).toFixed(2);
writeFileSync(
  '.build/adaptive-profile.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 896 428" width="896" height="428" role="img" aria-labelledby="title desc">
<title id="title">Crater profile at 1.5 seconds</title>
<desc id="desc">Height along the middle row. The two grids differ by ${delta} scene units at the first sample right of center.</desc>
<rect width="896" height="428" fill="#091d26" rx="16"/>
<g font-family="system-ui,sans-serif" fill="#b7cbd1" font-size="17">
<text x="34" y="44" fill="#f6f2e4" font-size="27" font-weight="600">The crater at 1.50 s</text>
<text x="35" y="74">Height relative to still water</text>
<path d="M478 37h34" stroke="#62e8dd" stroke-width="4"/><text x="522" y="43" fill="#e1f8f5">512² reference</text>
<path d="M686 37h34" stroke="#ffb579" stroke-width="4"/><text x="730" y="43" fill="#ffe1c6">Candidate</text>
${grid}
${ticks}
<polyline points="${line(b)}" stroke="#ffb579" stroke-width="3" fill="none"/>
<polyline points="${line(a)}" stroke="#62e8dd" stroke-width="3.5" fill="none"/>
<path d="M470 ${y(a[32])} V${y(b[32])}" stroke="#f6f2e4" stroke-dasharray="4 3" stroke-width="2"/>
<text x="481" y="${(y(a[32]) + y(b[32])) / 2 + 5}" fill="#fff7e6" font-weight="600">${delta}</text>
<text x="464" y="410" text-anchor="middle">Distance from impact along x</text>
</g></svg>\n`,
);
