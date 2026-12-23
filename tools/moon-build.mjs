import { build } from 'vite';
import { resolve } from 'node:path';
import { mkdirSync, statSync } from 'node:fs';
const start = performance.now();
await import('./ocean.mjs');
await build({
  base: './',
  build: {
    outDir: '.build/moonfall',
    emptyOutDir: true,
    rollupOptions: { input: resolve('moonfall.html') },
  },
});
mkdirSync('dist', { recursive: true });
process.argv.push('--moonfall');
await import('./bundle.mjs');
console.log(
  'Moonfall · ' +
    Math.round(statSync('dist/Moonfall.html').size / 1024) +
    ' KiB · ' +
    ((performance.now() - start) / 1000).toFixed(2) +
    ' s including AnTT',
);
