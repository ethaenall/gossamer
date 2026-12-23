// Check the contracted Rattle code independently of the browser translation.
// The Apple Silicon port runs Rattle's theorem and verdict passes at MIR level.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { generate } from './proof.mjs';

assert.ok(process.env.RATTLE_SOURCE, 'Set RATTLE_SOURCE to the macOS port. See docs/solver.md.');
const root = resolve(process.env.RATTLE_SOURCE);
const driver = root + '/rattle/bootstrap/macos/prove_macos.py';
assert.ok(existsSync(driver), 'Missing macOS proof driver');
const python = process.env.PYTHON ?? 'python3';
execFileSync(python, ['-c', 'import sys; assert sys.version_info >= (3,10), "Use Python 3.10+"']);
generate();
const work = resolve('.build/contracts');
mkdirSync(work, { recursive: true });
const binary = work + '/spill';
execFileSync(
  python,
  [
    driver,
    '--work',
    work,
    '--logic-cache',
    resolve('.build/logic-cache'),
    '--crate-name',
    'spill',
    '-j',
    '3',
    '--proof',
    'Lib.antt=' + resolve('rattle/proofs/Lib.antt'),
    resolve('rattle/src/main.rt'),
    binary,
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      PYTHONDONTWRITEBYTECODE: '1',
      ANTT_CACHE_DIR: resolve('.build/contract-cache'),
    },
  },
);
execFileSync(binary, { stdio: 'inherit' });
console.log('Contracted Rattle example exited with zero residual.');
