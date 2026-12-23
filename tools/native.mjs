// Compare the full shared solver in native Rattle and rustc. Rattle's
// --unproved mode is for execution. npm run proof checks the contact law.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
assert.ok(process.env.RATTLE_SOURCE, 'Set RATTLE_SOURCE to the native Rattle tree. See docs/solver.md.');
const root = resolve(process.env.RATTLE_SOURCE);
const work = resolve('.build/native');
mkdirSync(work, { recursive: true });
let code = ['world', 'contact'].map((n) => readFileSync('solver/' + n + '.rt', 'utf8')).join('\n');
code = readFileSync('.build/verification/rules.rt', 'utf8') + '\n' + code;
code += '\n' + readFileSync('solver/replay.rs', 'utf8');
writeFileSync(work + '/spill.rt', '#![dialect(Rust)]\n' + code);
writeFileSync(work + '/spill.rs', code);
const libs = [
  'core',
  'os,core',
  'global,core',
  'access,core,os',
  'alloc,core,global',
  'heap,core,os,access,alloc',
  'std,core,os,access,heap,global,alloc',
];
const deps = libs.map((spec) => {
  const name = spec.split(',')[0];
  return name + '=library/' + name + '/src/lib.rt' + spec.slice(name.length);
});
execFileSync(
  root + '/build/rattle',
  [
    'build',
    '--unproved',
    '--target',
    'arm64-macos',
    '-O3',
    '--whole-program',
    '--no-fallback',
    '--threads',
    '2',
    '--crate-name',
    'spill',
    '--output',
    work + '/rattle',
    '--library-crates',
    libs.map((v) => v.split(',')[0]).join(','),
    ...deps,
    'spill=' + work + '/spill.rt,core,os,std',
  ],
  {
    cwd: root + '/rattle',
    stdio: 'inherit',
    env: { ...process.env, ANTT_CACHE_DIR: resolve('.build/native-cache') },
  },
);
execFileSync('rustc', ['--edition=2021', '-O', work + '/spill.rs', '-o', work + '/rust'], {
  stdio: 'inherit',
});
const results = ['rattle', 'rust'].map((name) => execFileSync(work + '/' + name, { encoding: 'utf8' }));
assert.equal(results[0], results[1]);
console.log('Native Rattle and Rust replay agree. ' + results[0].trim());
// Compare every packed position and wetness/speed lane in the browser path.
const { load } = await import('../src/sim.js');
const s = await load(readFileSync('public/solver.wasm'));
let hash = 0n;
for (let t = 0; t < 720; t++) {
  Object.assign(s.input, { flow: t < 135 ? 0 : 210, lift: +(t >= 360), comb: +(t >= 540) });
  s.tick();
  const view = s.read();
  const words = new Uint32Array(view.buffer, view.byteOffset, view.length);
  for (const word of words) hash = BigInt.asUintN(64, hash * 1099511628211n) ^ BigInt(word);
}
assert.equal([s.w.stat(5), s.w.stat(6), hash].join(' '), results[0].trim());
console.log('The browser kernel matched all 720 ticks of the native replay checksum.');
