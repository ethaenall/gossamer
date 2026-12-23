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
const spray = readFileSync('proofs/Spray.antt', 'utf8');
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

function project(cwd, input, packets = spray) {
  mkdirSync(cwd + '/src', { recursive: true });
  writeFileSync(cwd + '/src/Lib.antt', 'pub mod Contact\npub mod Ocean\npub mod Spray\n');
  writeFileSync(cwd + '/src/Spray.antt', packets);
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
  assert.doesNotMatch(spray, /\b(axiom|sorry)\b/);
  project(dir, source);
  const ok = antt(dir, check);
  if (ok.status !== 0) throw Error(ok.log);
  const summary = ok.log.match(
    /Contact.antt: \d+ declaration\(s\) admitted, 0 rejected, 0 with holes/,
  );
  assert.ok(summary, ok.log);
  assert.match(ok.log, /Ocean.antt: 3 declaration\(s\) admitted, 0 rejected, 0 with holes/);
  const packets = ok.log.match(
    /Spray\.antt: 13 declaration\(s\) admitted, 0 rejected, 0 with holes$/m,
  );
  assert.ok(packets, ok.log);
  console.log('Open Rattle · ' + packets[0]);
  // Normalization may reuse dependencies locally. The independent proof check
  // above always checks all source modules from scratch, including dependencies.
  const nf = antt(dir, ['nf', '-j', '2', file, 'rules']);
  if (nf.status !== 0) throw Error(nf.log);
  const code = lower(nf.output, crate);
  writeFileSync(dir + '/rules.rt', code);
  console.log('Open Rattle · ' + summary[0] + ' · six rules emitted');
}

// A parse error or an exhausted solver must not count as a counterexample.
function expectCounterexample(goal, broken) {
  assert.notEqual(broken, spray);
  const temp = dir + '/negative/' + goal;
  project(temp, source, broken);
  const { status, log } = antt(temp, check);
  assert.equal(status, 1, log);
  const refusal = log.split(/\r?\n(?=\S)/).find((line) => {
    const match = line.match(/Spray\.antt:\d+:\d+: TacticRefused: in `([^`]+)`: `omega`:/);
    return match?.[1] === goal;
  });
  assert.ok(refusal?.includes(' fails, at '), log);
  assert.doesNotMatch(refusal, /gave up|met a bound of its own/);
  assert.match(log, /Spray\.antt: 12 declaration\(s\) admitted, 1 rejected, 0 with holes$/m);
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
  const bad = spray.replace('q ≤ h + debit p', 'q ≤ h');
  expectCounterexample('compete', bad);
  console.log('AnTT rejected two withdrawals against the same starting height.');

  // Forget SE. At fx = fz = 256 this drops the entire packet.
  const missing = spray.replace(
    /^    \(north - ne, ne, south - se, se\)$/m,
    '    (north - ne, ne, south - se, 𝟘)',
  );
  expectCounterexample('deposited', missing);
  console.log('AnTT rejected a landing that dropped the southeast credit.');
}
