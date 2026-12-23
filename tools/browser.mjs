// Exercises the downloadable file offline, including actual touch input.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu'],
});
const results = [];
mkdirSync('.build', { recursive: true });
try {
  for (const phone of [false, true]) {
    const size = phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
    const page = await browser.newPage({
      viewport: size,
      hasTouch: phone,
      isMobile: phone,
      deviceScaleFactor: phone ? 2 : 1,
      offline: true,
      reducedMotion: 'no-preference',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const run = (expr) => page.evaluate(expr);
    const ready = () =>
      page.waitForFunction(
        () =>
          window.lab !== undefined ||
          document.getElementById('loading').textContent.includes('Couldn'),
      );
    const wait = (condition) => page.waitForFunction(condition, null, { timeout: 4500 });
    const press = async (id) => {
      const el = page.locator('#' + id);
      if (phone) await el.tap({ timeout: 3000 });
      else await el.click({ timeout: 3000 });
    };
    const capture = (name) =>
      page.screenshot({ path: '.build/' + (phone ? 'phone-' : 'desktop-') + name + '.png' });
    await page.goto(pathToFileURL('dist/Gossamer.html').href + '?inspect');
    await ready();
    assert.deepEqual(errors, []);
    await wait(() => lab.sim.count > 300);
    await capture('initial');
    await press('inspect');
    assert.ok(await run(() => lab.paused && lab.sim.contact() !== null));
    assert.equal(await page.locator('#net').innerText(), '0');
    await capture('contact');
    const original = await run(() => lab.sim.contact());
    await press('flip');
    assert.notEqual(await page.locator('#net').innerText(), '0');
    assert.deepEqual(await run(() => lab.sim.contact()), original);
    await press('flip');
    assert.equal(await page.locator('#net').innerText(), '0');
    await press('close');
    await wait(() => !lab.paused);
    const p0 = await run(() => lab.scene.handle());
    await press('handle');
    await wait(() => lab.sim.input.lift === 1 && lab.sim.read()[(lab.sim.cloth - 1) * 4 + 1] > 1.5);
    assert.ok((await run(() => lab.scene.handle()[1])) < p0[1] - 50);
    await press('comb');
    await wait(() => lab.sim.input.comb === 1 && lab.sim.read()[(lab.sim.cloth + 25) * 4 + 2] < -1);
    await capture('lifted');
    await press('pour');
    const total = await run(() => lab.sim.w.stat(5));
    await page.waitForTimeout(200);
    assert.equal(await run(() => lab.sim.w.stat(5)), total);
    await press('pause');
    const tick = await run(() => lab.sim.w.stat(10));
    await page.waitForTimeout(120);
    assert.equal(await run(() => lab.sim.w.stat(10)), tick);
    await press('reset');
    assert.deepEqual(
      await run(() => [lab.sim.input.lift, lab.sim.input.comb, lab.sim.input.flow]),
      [0, 0, 210],
    );
    await press('pause');
    if (!phone) {
      const xy = await run(() => lab.scene.spout());
      await page.mouse.move(...xy);
      await page.mouse.down();
      await page.mouse.move(xy[0] + 80, xy[1] + 12, { steps: 8 });
      await page.mouse.up();
      assert.ok(await run(() => lab.sim.input.x > 0.25));
      const down = await run(() => lab.scene.hit({ clientX: 470, clientY: 340 }));
      assert.ok(Number.isInteger(down));
      const y0 = await run(
        () => lab.sim.read()[lab.scene.hit({ clientX: 470, clientY: 340 }) * 4 + 1],
      );
      await page.mouse.move(470, 340);
      await page.mouse.down();
      await page.mouse.move(471, 290, { steps: 6 });
      await page.waitForTimeout(230);
      const y1 = await page.evaluate((index) => lab.sim.read()[index * 4 + 1], down);
      assert.ok(y1 > y0 + 0.12, 'grabbing the fabric should lift it');
      await page.mouse.up();
    }
    await press('tension');
    await page.locator('#tension').press('ArrowRight');
    assert.ok(await run(() => lab.sim.input.tension !== 0.5));
    await press('reset');
    await wait(() => lab.sim.count > 300);
    await run(() => {
      lab.samples.length = 0;
    });
    const before = await run(() => ({ ticks: lab.sim.w.stat(10), time: performance.now() }));
    await page.waitForTimeout(1700);
    await press('handle');
    await page.waitForTimeout(1600);
    await press('comb');
    await page.waitForTimeout(1600);
    await press('comb');
    await page.waitForTimeout(1200);
    const stats = await run(() => {
      const { timing, startup, webAssemblyBytes } = lab.snapshot();
      return {
        gpu: lab.scene.gpu,
        particles: lab.sim.count,
        frames: timing.frames,
        ms: timing.elapsedMs,
        fps: timing.fps,
        p50: timing.medianMs,
        p95: timing.p95Ms,
        physics: timing.physicsMs,
        updates: timing.updatesPerSecond,
        ...startup,
        webAssemblyBytes,
        ticks: lab.sim.w.stat(10),
        time: performance.now(),
        resolution: [view.width, view.height],
      };
    });
    stats.simRate = (stats.ticks - before.ticks) / 120 / ((stats.time - before.time) * 0.001);
    delete stats.time;
    results.push({ phone, ...size, ...stats, browser: browser.version() });
    console.log(results.at(-1));
    await press('metrics');
    await capture('stats');
    assert.ok(stats.firstSceneMs > 0 && stats.firstMotionMs >= stats.firstSceneMs);
    assert.equal(
      await page.locator('#wasm').innerText(),
      (stats.webAssemblyBytes / 1048576).toFixed(2) + ' MiB',
    );
    const pending = page.waitForEvent('download', { timeout: 5000 });
    await press('save');
    const file = await pending;
    const report = JSON.parse(readFileSync(await file.path(), 'utf8'));
    assert.equal(report.webAssemblyBytes, stats.webAssemblyBytes);
    assert.equal(report.startup.firstMotionMs, stats.firstMotionMs);
    assert.ok(report.timing.updatesPerSecond > 0);
    assert.ok(report.scene.water > 500);
    await page.locator('#stats summary').click();
    await capture('details');
    assert.ok(await page.locator('#stats').evaluate((el) => el.scrollWidth <= el.clientWidth));
    await press('metrics');
    assert.deepEqual(errors, []);
    assert.ok(stats.frames > 1 && stats.particles > 500);
    await page.close();
  }
  writeFileSync('.build/results.json', JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
