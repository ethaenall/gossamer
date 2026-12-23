import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lower } from '../tools/laws.mjs';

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
