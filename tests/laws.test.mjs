import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lower, sweep } from '../tools/laws.mjs';

test('normal form translation fails closed on drift, unbound terms and extra code', () => {
  const code = readFileSync('rattle/src/main.rt', 'utf8');
  const nf =
    '(add x y, sub (sub (num 0) x) y, add x (mul 48 (add y (mul 48 z))), add x (mul 37 y), add (add (num 1073) (mul 41 x)) y, sub (sub x y) z)';
  assert.equal(lower(nf, code), readFileSync('.build/verification/rules.rt', 'utf8'));
  assert.throws(() => lower(nf, code.replace('n + d', 'n - d')), /disagree/);
  assert.throws(() => lower(nf.replace('x y', 'x z'), code), /Unbound/);
  assert.throws(() => lower(nf + ';', code), /Trailing/);
  assert.throws(() => lower(nf.replace('add', 'call'), code), /Unknown/);
});

test('the ocean build gets the proved sweep, line for line, and nothing else', () => {
  const crate = readFileSync('rattle/src/main.rt', 'utf8');
  const proved = readFileSync('rattle/ocean/src/lib.rt', 'utf8');
  const built = readFileSync('.build/verification/sweep.rt', 'utf8');
  assert.equal(sweep(proved, crate), built);
  // Every line comes from the proved file in the same order.
  const lines = proved.split('\n');
  let at = 0;
  for (const line of built.split('\n').filter(Boolean)) {
    at = lines.indexOf(line, at) + 1;
    assert.ok(at > 0, line);
  }
  // Every other line is a comment, a contract, an import for one, or the shared pair.
  const body = proved.slice(proved.indexOf('#[inline(always)]\nfn transfer('));
  const kept = body
    .split('\n')
    .filter((line) => line && !/^\/\/|^    (requires|ensures) /.test(line));
  assert.deepEqual(built.split('\n').filter(Boolean), kept);
  for (const [before, after, error] of [
    ['    n + d\n', '    n - d\n', /disagree on push/],
    ['    (0 - n) - d\n', '    (0 - n) + d\n', /disagree on pull/],
    ['#![dialect(Rust)]\n', '', /Rust dialect/],
    ['pub fn sweep(', 'fn extra() {}\n\npub fn sweep(', /Unexpected ocean functions/],
    ['    for j in 0..n {\n', '    for j in 0..n invariant { x } {\n', /Unexpected text/],
    ['    ensures kept {', '    ensures kept\n    {', /Unexpected text/],
  ]) {
    const bad = proved.replace(before, after);
    assert.notEqual(bad, proved, before);
    assert.throws(() => sweep(bad, crate), error);
  }
});
