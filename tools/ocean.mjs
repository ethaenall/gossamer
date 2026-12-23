import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { generate } from './proof.mjs';
if (process.argv.includes('--both')) await import('./build.mjs');
else generate();
mkdirSync('public', { recursive: true });
execFileSync(
  'rustc',
  [
    '--edition=2021',
    '--crate-type=cdylib',
    '--target=wasm32-unknown-unknown',
    '-Copt-level=3',
    '-Cpanic=abort',
    '-Cstrip=symbols',
    '-Ccodegen-units=1',
    '-Coverflow-checks=yes',
    'ocean/browser.rs',
    '-o',
    'public/ocean.wasm',
  ],
  { stdio: 'inherit' },
);
