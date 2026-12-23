// A deliberately tiny bridge. Reject anything except linear +/- expressions
// over the two argument names and zero, including extra Rust statements.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, relative } from 'node:path';
import assert from 'node:assert/strict';

const home = resolve(process.env.OPENRATTLE ?? '.build/openrattle', 'antt');
const lib = resolve(home, 'lib');
const dir = resolve('.build/verification');
mkdirSync(dir + '/src', { recursive: true });
const bin = process.env.ANTT ?? resolve(home, 'target/debug/antt');
if (!existsSync(bin) || !existsSync(lib)) {
  throw Error('Run npm run setup:proof or set OPENRATTLE and ANTT as described in docs/solver.md.');
}
writeFileSync(dir + '/src/Lib.antt', 'pub mod Contact\n');
writeFileSync(
  dir + '/antt-project.json',
  JSON.stringify({
    name: 'gossamer',
    mounts: { std: relative(dir, lib), native: relative(dir, lib + '/native') },
    'native-extensions': ['nat'],
  }),
);
const source = readFileSync('solver/contact.rt', 'utf8');
function translate(name) {
  const re = new RegExp('^fn ' + name + '\\(normal: i64, drag: i64\\) -> i64 \\{([^}]+)\\}', 'gm');
  const matches = [...source.matchAll(re)];
  assert.equal(matches.length, 1);
  const body = matches[0][1].trim();
  assert.match(body, /^(normal|drag|0)( [+-] (normal|drag|0)){1,2}$/);
  return body.replaceAll('0', '𝟘');
}
const text = readFileSync('proofs/Contact.antt', 'utf8')
  .replace('PUSH_BODY', translate('push'))
  .replace('PULL_BODY', translate('pull'));
function check(input) {
  writeFileSync(dir + '/src/Contact.antt', input);
  const out = spawnSync(bin, ['check', '--no-cache', '-j', '2', 'src'], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, ANTT_NO_PROJECT_YAML: '1' },
  });
  if (out.error) throw out.error;
  return { status: out.status, log: out.stdout + out.stderr };
}
const ok = check(text);
console.log(ok.log);
assert.equal(ok.status, 0);
assert.match(ok.log, /Contact.antt: 6 declaration\(s\) admitted, 0 rejected, 0 with holes/);
assert.doesNotMatch(text, /\b(axiom|sorry)\b/);
try {
  const bad = check(
    text.replace('pull normal drag = ' + translate('pull'), 'pull normal drag = normal - drag'),
  );
  assert.ok(bad.status !== 0 && /balance/.test(bad.log), bad.log);
  console.log('Negative control passed. Reversing the normal reaction failed balance.');
} finally {
  writeFileSync(dir + '/src/Contact.antt', text);
}
