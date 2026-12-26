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
    // Observe the kernel after each tick independently of the recording.
    // Leave the later timing experiment uninstrumented.
    await run(() => {
      const sim = lab.sim;
      const advance = sim.tick;
      window.observed = [];
      sim.tick = function (...args) {
        advance.apply(this, args);
        const tick = this.w.stat(10);
        const sample = this.contact();
        const { other, water, reaction } = sample ?? { other: null, water: null, reaction: null };
        observed.push({ tick, other, water, reaction, net: sample ? water + reaction : null });
      };
    });
    await wait(() => lab.sim.count > 300 && observed.length >= 12);
    await capture('initial');
    const history = () => run(() => lab.snapshot().contactHistory);
    await press('pause');
    const recorded = await history();
    assert.ok(recorded?.length, 'Expected live contact ticks');
    const observedRows = await run(() => {
      delete lab.sim.tick;
      return observed.slice(-240);
    });
    assert.deepEqual(recorded.slice(-observedRows.length), observedRows);
    const current = await run(() => lab.sim.w.stat(10));
    await press('inspect');
    assert.ok(await run(() => lab.paused && lab.sim.contact() !== null));
    assert.equal(await page.locator('#net').innerText(), '0');
    const original = await run(() => lab.sim.contact());
    const { tick, water, reaction, other } = original;
    assert.equal(tick, current);
    assert.deepEqual(recorded.at(-1), { tick, water, reaction, other, net: 0 });
    for (const [i, row] of recorded.entries()) {
      assert.equal(row.tick, recorded[0].tick + i);
      assert.equal(row.net, row.other === null ? null : 0);
    }
    const slider = page.locator('#historyTick');
    const value = page.locator('#historyValue');
    assert.ok(await slider.isVisible());
    assert.ok(await page.locator('#inspector').evaluate((el) => el.scrollWidth <= el.clientWidth));
    const contacts = recorded.filter((row) => row.water !== null);
    const peak = contacts.reduce((a, b) => (Math.abs(a.water) >= Math.abs(b.water) ? a : b));
    assert.equal(await slider.inputValue(), String(peak.tick));
    assert.ok((await value.innerText()).includes(peak.other));
    await slider.scrollIntoViewIfNeeded();
    await capture('contact');
    await slider.press('Home');
    assert.equal(await slider.inputValue(), String(recorded[0].tick));
    if (phone) {
      await slider.tap();
      assert.ok(Number(await slider.inputValue()) > recorded[0].tick);
    }
    await slider.press('End');
    assert.equal(await slider.inputValue(), String(current));
    await slider.press('ArrowLeft');
    assert.equal(await slider.inputValue(), String(current - 1));
    const selected = await value.innerText();
    assert.equal(await slider.getAttribute('aria-valuetext'), selected);
    await press('flip');
    assert.notEqual(await page.locator('#net').innerText(), '0');
    assert.deepEqual(await run(() => lab.sim.contact()), original);
    assert.deepEqual(await history(), recorded);
    assert.equal(await value.innerText(), selected);
    // Close with the sign still reversed, then save exactly this frozen window.
    await press('close');
    assert.ok(await run(() => lab.paused));
    await press('metrics');
    const download = page.waitForEvent('download', { timeout: 5000 });
    await press('save');
    const fileAfterFlip = await download;
    const afterFlip = JSON.parse(readFileSync(await fileAfterFlip.path(), 'utf8'));
    assert.deepEqual(afterFlip.contactHistory, recorded);
    assert.equal(await run(() => lab.sim.w.stat(10)), current);
    await press('metrics');
    await press('inspect');
    assert.equal(await page.locator('#net').innerText(), '0');
    await press('flip');
    await press('flip');
    assert.equal(await page.locator('#net').innerText(), '0');
    await press('close');
    await press('pause');
    await wait(() => !lab.paused);
    const p0 = await run(() => lab.scene.handle());
    await press('handle');
    await wait(() => lab.sim.input.lift === 1 && lab.sim.read()[(lab.sim.cloth - 1) * 4 + 1] > 1.5);
    assert.ok((await run(() => lab.scene.handle()[1])) < p0[1] - 50);
    await press('comb');
    await wait(() => lab.sim.input.comb === 1 && lab.sim.read()[(lab.sim.cloth + 25) * 4 + 2] < -1);
    await capture('lifted');
    await press('inspect');
    assert.ok(await run(() => lab.paused));
    await press('close');
    await wait(() => !lab.paused);
    await press('pour');
    const total = await run(() => lab.sim.w.stat(5));
    await page.waitForTimeout(200);
    assert.equal(await run(() => lab.sim.w.stat(5)), total);
    await press('pause');
    const pausedTick = await run(() => lab.sim.w.stat(10));
    const pausedRows = await history();
    await page.waitForTimeout(120);
    assert.equal(await run(() => lab.sim.w.stat(10)), pausedTick);
    assert.deepEqual(await history(), pausedRows);
    await press('reset');
    assert.deepEqual(await history(), []);
    const warmup = await run(() => lab.sim.w.stat(10));
    assert.equal(recorded.length, Math.min(240, current - warmup));
    await press('inspect');
    assert.ok(await page.locator('#history').isHidden());
    await press('close');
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
