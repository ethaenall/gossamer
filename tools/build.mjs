import { generate } from './proof.mjs';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const start = performance.now();
generate();
export const proofMs = performance.now() - start;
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
    'solver/browser.rs',
    '-o',
    'public/solver.wasm',
  ],
  { stdio: 'inherit' },
);
