// Run a full rebuild and open the result in a dedicated offline Chrome.
// No user browser, user profile, or network connection participates.
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, platform, arch } from 'node:os';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { memory, monitor } from './rss.mjs';
import { mib } from '../src/metrics.js';

const builds = [],
  runs = [];
const median = (arr) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
const hash = () => createHash('sha256').update(readFileSync('dist/Gossamer.html')).digest('hex');
const stamp = new Date().toISOString();
const machine = {
  cpu: cpus()[0].model,
  os: platform(),
  arch: arch(),
  node: process.version,
  rust: execFileSync('rustc', ['--version'], { encoding: 'utf8' }).trim(),
};
if (!['darwin', 'linux'].includes(platform())) throw Error('RAM sampling needs macOS or Linux ps.');
const repetitions = 3;
for (let i = 0; i < repetitions; i++) {
  const start = performance.now();
  const child = spawn(process.execPath, ['tools/release.mjs'], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const done = monitor(child.pid, 20);
  const [code] = await once(child, 'exit');
  const wallMs = performance.now() - start;
  const rss = await done();
  assert.equal(code, 0, 'Build failed');
  const row = {
    ...JSON.parse(readFileSync('.build/build.json', 'utf8')),
    wallMs,
    ...rss,
    sha256: hash(),
  };
  builds.push(row);
  console.log(
    'Build ' +
      (i + 1) +
      '   ' +
      (wallMs / 1000).toFixed(3) +
      ' s · ' +
      mib(rss.peakRssBytes) +
      ' peak tree RSS',
  );
}
assert.equal(new Set(builds.map((x) => x.sha256)).size, 1, 'Output changed between builds');
for (let i = 0; i < repetitions; i++) {
  const server = await chromium.launchServer({
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu'],
  });
  let stop;
  try {
    const pid = server.process().pid;
    const b = await chromium.connect(server.wsEndpoint());
    const page = await b.newPage({
      viewport: { width: 1280, height: 800 },
      offline: true,
      reducedMotion: 'no-preference',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const baseline = [];
    for (let k = 0; k < 5; k++) {
      await page.waitForTimeout(100);
      const bytes = await memory(pid);
      assert.ok(bytes > 0);
      baseline.push(bytes);
    }
    stop = monitor(pid, 100);
    await page.goto(pathToFileURL('dist/Gossamer.html').href + '?inspect');
    await page.waitForFunction(() => window.lab?.snapshot().startup.firstMotionMs > 0, null, {
      timeout: 15000,
    });
    // Run the same actions at the same fixed-step counts at every display rate.
    await page.evaluate(async () => {
      const sim = lab.sim;
      const t = sim.w.stat(10);
      const deadline = performance.now() + 30000;
      const until = async (seconds) => {
        while (sim.w.stat(10) - t < seconds * 120) {
          if (performance.now() > deadline) throw Error('Timed out waiting for the physics clock.');
          await new Promise(requestAnimationFrame);
        }
      };
      await until(1.6);
      sim.input.lift = 1;
      lab.sync();
      await until(4);
      sim.input.comb = 1;
      lab.sync();
      await until(6.5);
      sim.input.comb = 0;
      lab.sync();
      await until(8);
    });
    const snapshot = await page.evaluate(() => ({ ...lab.snapshot(), gpu: lab.scene.gpu }));
    const rss = await stop();
    stop = null;
    assert.deepEqual(errors, []);
    assert.ok(snapshot.timing.frames >= 30 && snapshot.scene.water > 1000);
    const row = { browser: b.version(), ...snapshot, blankRssBytes: median(baseline), ...rss };
    runs.push(row);
    console.log(
      'Run ' +
        (i + 1) +
        '   ' +
        Math.round(row.startup.firstMotionMs) +
        ' ms to motion · ' +
        row.timing.fps.toFixed(1) +
        ' fps · ' +
        mib(row.peakRssBytes) +
        ' peak browser RSS',
    );
    await b.close();
  } finally {
    try {
      if (stop) await stop();
    } finally {
      await server.close();
    }
  }
}
const summary = {
  buildMs: median(builds.map((x) => x.wallMs)),
  buildPeakBytes: Math.max(...builds.map((x) => x.peakRssBytes)),
  htmlBytes: builds[0].htmlBytes,
  wasmBytes: builds[0].wasmBytes,
  firstMotionMs: median(runs.map((x) => x.startup.firstMotionMs)),
  solverBytes: Math.max(...runs.map((x) => x.webAssemblyBytes)),
  blankBytes: median(runs.map((x) => x.blankRssBytes)),
  browserPeakBytes: Math.max(...runs.map((x) => x.peakRssBytes)),
  fps: median(runs.map((x) => x.timing.fps)),
  updates: median(runs.map((x) => x.timing.updatesPerSecond)),
  p95Ms: median(runs.map((x) => x.timing.p95Ms)),
};
const report = { stamp, machine, summary, builds, runs };
const dir = '.build/profiles';
mkdirSync(dir, { recursive: true });
const filename = dir + '/' + stamp.replaceAll(':', '-') + '.json';
const json = JSON.stringify(report, null, 2) + '\n';
writeFileSync(filename, json);
writeFileSync(dir + '/latest.json', json);
console.log(
  '\n' +
    (summary.buildMs / 1000).toFixed(2) +
    ' s to build · ' +
    Math.round(summary.firstMotionMs) +
    ' ms to motion · ' +
    Math.round(summary.updates) +
    ' physics updates/s · ' +
    (summary.htmlBytes / 1024).toFixed(1) +
    ' KiB offline\n' +
    mib(summary.solverBytes) +
    ' solver buffer · ' +
    mib(summary.browserPeakBytes) +
    ' peak Chrome · ' +
    mib(summary.buildPeakBytes) +
    ' peak build\nSaved ' +
    filename,
);
