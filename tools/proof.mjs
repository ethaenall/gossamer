// Both production and development compile the checker's normal form.
// A failed proof stops before rustc runs, even if there is an earlier build.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { lower } from './laws.mjs';

const home = resolve(process.env.OPENRATTLE ?? '.build/openrattle', 'antt');
const lib = resolve(home, 'lib');
const bin = process.env.ANTT ?? resolve(home, 'target/debug/antt');
const dir = resolve('.build/verification');
const source = readFileSync('proofs/Contact.antt', 'utf8');
const crate = readFileSync('rattle/src/main.rt', 'utf8');
const file = 'src/Contact.antt';
const check = ['check', '--no-cache', '-j', '2', 'src'];

function antt(cwd, args) {
  const out = spawnSync(bin, args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      ANTT_NO_PROJECT_YAML: '1',
      ANTT_CACHE_DIR: resolve('.build/antt-cache'),
    },
  });
  if (out.error) throw out.error;
  return { status: out.status, log: out.stdout + out.stderr, output: out.stdout.trim() };
}

function project(cwd, input) {
  mkdirSync(cwd + '/src', { recursive: true });
  writeFileSync(cwd + '/src/Lib.antt', 'pub mod Contact\npub mod Ocean\n');
  writeFileSync(cwd + '/src/Ocean.antt', readFileSync('proofs/Ocean.antt'));
  writeFileSync(
    cwd + '/antt-project.json',
    JSON.stringify({
      name: 'gossamer',
      mounts: { std: relative(cwd, lib), native: relative(cwd, lib + '/native') },
      'native-extensions': ['nat'],
    }),
  );
  writeFileSync(cwd + '/' + file, input);
}

export function generate() {
  if (!existsSync(bin) || !existsSync(lib))
    throw Error('Open Rattle is required. Run npm run setup:proof or set OPENRATTLE and ANTT.');
  assert.doesNotMatch(source, /\b(axiom|sorry)\b/);
  project(dir, source);
  const ok = antt(dir, check);
  if (ok.status !== 0) throw Error(ok.log);
  const summary = ok.log.match(
    /Contact\.antt: 26 declaration\(s\) admitted, 0 rejected, 0 with holes$/m,
  );
  assert.ok(summary, ok.log);
  assert.match(ok.log, /Ocean.antt: 3 declaration\(s\) admitted, 0 rejected, 0 with holes/);
  // Normalization may reuse dependencies locally. The independent proof check
  // above always checks all source modules from scratch, including dependencies.
  const nf = antt(dir, ['nf', '-j', '2', file, 'rules']);
  if (nf.status !== 0) throw Error(nf.log);
  const code = lower(nf.output, crate);
  writeFileSync(dir + '/rules.rt', code);
  console.log('Open Rattle · ' + summary[0] + ' · six rules emitted');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  generate();
  for (const [goal, before, after] of [
    ['balance', 'pull = sub (sub (num 0) x) y', 'pull = sub x y'],
    ['grid', 'cell = add x (mul 48', 'cell = add x (mul 49'],
    ['water', 'remaining = sub (sub x y) z', 'remaining = sub x y'],
  ]) {
    const bad = source.replace(before, after);
    assert.notEqual(bad, source);
    const temp = dir + '/negative/' + goal;
    project(temp, bad);
    const fail = antt(temp, check);
    assert.ok(fail.status === 1 && fail.log.includes(goal), fail.log);
    console.log('AnTT rejected the broken ' + goal + ' rule.');
  }

  // Lose the last share. For a one-unit impulse split into thirds, both rounded shares are zero.
  const bad = source.replace(/^last_share j a b = j - a - b$/m, 'last_share j a b = 𝟘');
  assert.notEqual(bad, source);
  const temp = dir + '/negative/face';
  project(temp, bad);
  const fail = antt(temp, check);
  assert.equal(fail.status, 1, fail.log);
  const refusal = fail.log
    .split(/\r?\n(?=\S)/)
    .find((line) => /Contact\.antt:\d+:\d+: TacticRefused: in `face_reaction`: `omega`:/.test(line));
  assert.ok(refusal?.includes(' fails, at '), fail.log);
  assert.doesNotMatch(refusal, /gave up|met a bound of its own/);
  assert.match(fail.log, /Contact\.antt: 25 declaration\(s\) admitted, 1 rejected, 0 with holes$/m);
  console.log('AnTT rejected a cloth reaction that lost the last share.');
}
