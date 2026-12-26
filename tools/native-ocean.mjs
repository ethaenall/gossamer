import { compileNative } from './compile-native.mjs';
// Run the same grid in a native Rattle process, then compare all columns
// against the checked-arithmetic WebAssembly implementation.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { ocean } from '../ocean/model.js';
assert.ok(process.env.RATTLE_SOURCE, 'Set RATTLE_SOURCE to the macOS port.');
const dir = resolve('.build/ocean-native');
const root = resolve(process.env.RATTLE_SOURCE);
mkdirSync(dir, { recursive: true });
const input = ['rules.rt', 'sweep.rt']
  .map((f) => '.build/verification/' + f)
  .concat('ocean/sea.rt')
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');
writeFileSync(
  dir + '/basin.rt',
  '#![dialect(Rust)]\n' +
    input +
    '\n' +
    `
fn main() {
    let mut sea = Sea::new(192, 4.0, 0.0, 16.0);
    for _ in 0..240 {
        sea.advance();
    }
    for h in sea.h { println!("{}", h); }
}
`,
);
compileNative(root, 'basin', dir + '/basin.rt', dir + '/basin');
const native = execFileSync(dir + '/basin', { encoding: 'utf8' })
  .trim()
  .split('\n')
  .map(Number);
const sea = await ocean(readFileSync('public/ocean.wasm'));
sea.reset(192);
sea.advance(240);
assert.equal(native.length, sea.field.length);
for (let i = 0; i < native.length; i++) assert.equal(native[i], sea.field[i], 'Cell ' + i);
console.log('All ' + native.length + ' cells match native Rattle after 240 ticks.');
