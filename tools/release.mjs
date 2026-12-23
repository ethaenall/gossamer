// Keep build measurements out of the app so identical inputs still produce
// identical downloads. The separate profile command measures RAM externally.
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const start = performance.now();
const { proofMs } = await import('./build.mjs');
const kernel = performance.now();
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
execFileSync(process.execPath, [vite, 'build', '--base=./'], { stdio: 'inherit' });
const web = performance.now();
await import('./bundle.mjs');
const end = performance.now();
const stats = {
  proofMs,
  kernelMs: kernel - start - proofMs,
  webMs: web - kernel,
  packMs: end - web,
  totalMs: end - start,
  htmlBytes: statSync('dist/Gossamer.html').size,
  wasmBytes: statSync('public/solver.wasm').size,
};
mkdirSync('.build', { recursive: true });
writeFileSync('.build/build.json', JSON.stringify(stats, null, 2) + '\n');
console.log(
  'Built in ' +
    (stats.totalMs / 1000).toFixed(2) +
    ' s · ' +
    Math.round(stats.proofMs) +
    ' ms Open Rattle · ' +
    Math.round(stats.kernelMs) +
    ' ms solver · ' +
    Math.round(stats.webMs) +
    ' ms web · ' +
    Math.round(stats.packMs) +
    ' ms packaging · ' +
    (stats.htmlBytes / 1024).toFixed(1) +
    ' KiB offline',
);
