// Lower the six closed Expr trees printed by Open Rattle's "antt nf".
// The only possible output is arithmetic with known arguments and u32 literals.
// Each body must also match the implementation with contracts in the Rattle crate.
import assert from 'node:assert/strict';

const functions = [
  ['push', 'nd', 'i64'],
  ['pull', 'nd', 'i64'],
  ['cell_index', 'xyz', 'u32'],
  ['cloth_index', 'ij', 'u32'],
  ['hair_index', 'sp', 'u32'],
  ['remaining', 'edr', 'u32'],
];

export function lower(normalForm, crate) {
  const tokens = normalForm.match(/[a-z]+|[0-9]+|[^\s]/g) ?? [];
  let index = 0;
  const expect = (token) => assert.equal(tokens[index++], token, 'Unexpected AnTT normal form');
  function literal() {
    const n = tokens[index++];
    assert.ok(/^(0|[1-9][0-9]*)$/.test(n) && Number(n) <= 0xffffffff, 'Bad literal');
    return n;
  }
  function expr(args, depth = 0) {
    assert.ok(depth < 16, 'Unexpected expression depth');
    const next = () => expr(args, depth + 1);
    const token = tokens[index++];
    switch (token) {
      case '(': {
        const value = next();
        expect(')');
        return value;
      }
      case 'num':
        return literal();
      case 'mul':
        return '(' + literal() + ' * ' + next() + ')';
      case 'add':
        return '(' + next() + ' + ' + next() + ')';
      case 'sub':
        return '(' + next() + ' - ' + next() + ')';
      case 'x':
      case 'y':
      case 'z': {
        const arg = args['xyz'.indexOf(token)];
        assert.ok(arg, 'Unbound parameter');
        return arg;
      }
      default:
        throw Error('Unknown AnTT expression constructor: ' + token);
    }
  }

  expect('(');
  const lines = functions.map(([name, args, type], i) => {
    if (i) expect(',');
    const signature =
      'fn ' + name + '(' + [...args].map((a) => a + ': ' + type).join(', ') + ') -> ' + type;
    const tree = expr(args);
    const body = tree.startsWith('(') ? tree.slice(1, -1) : tree;
    const parts = crate.split('\n' + signature + '\n');
    assert.equal(parts.length, 2, 'Missing or duplicate Rattle function ' + name);
    const match = parts[1].match(
      /^(?:    (?:requires|ensures) \{ [^{}\n]+ \}\n)+\{\n    ([^\n]+)\n\}/,
    );
    assert.equal(match?.[1], body, 'Rattle and AnTT disagree on ' + name);
    return signature + ' { ' + body + ' }';
  });
  expect(')');
  assert.equal(index, tokens.length, 'Trailing AnTT output');
  return lines.join('\n') + '\n';
}

// Take the ocean's proved sweep for the builds. Only whole contract lines and
// imports for contracts are dropped, so every other line is the proved text.
export function sweep(ocean, crate) {
  const part = (text, name) => {
    const found = text.match(new RegExp('^(?:pub )?fn ' + name + '\\([^]*?^}\\n', 'gm'));
    assert.equal(found?.length, 1, 'Missing or duplicate Rattle function ' + name);
    return found[0];
  };
  const names = [...ocean.matchAll(/\bfn\s+(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(names, ['push', 'pull', 'transfer', 'sweep'], 'Unexpected ocean functions');
  let code = ocean;
  for (const name of ['push', 'pull']) {
    assert.equal(part(ocean, name), part(crate, name), 'The two crates disagree on ' + name);
    code = code.replace(part(ocean, name), '');
  }
  assert.ok(code.startsWith('#![dialect(Rust)]\n'), 'The ocean must use the Rust dialect');
  code = code
    .slice(code.indexOf('\n') + 1)
    .replace(/^ghost \{ from [^{}\n]+ use [^{}\n]+ \};\n/gm, '')
    .replace(/^    (?:requires|ensures) \w+ \{ [^{}\n]+ \}\n/gm, '')
    .replace(/^\/\/.*\n/gm, '')
    .trim();
  // Anything else that only the proof would read stops the build.
  assert.doesNotMatch(
    code,
    /\b(?:requires|ensures|panics_only_if|invariant|ghost|unsafe|macro_rules|cfg)\b|[^\x00-\x7f]/,
    'Unexpected text in the ocean crate',
  );
  return code.replace(/\n{2,}/g, '\n\n') + '\n';
}
