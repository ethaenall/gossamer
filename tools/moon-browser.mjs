import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { cpus } from 'node:os';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const file = 'dist/Moonfall.html';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
const report = {
  cpu: cpus()[0].model,
  browser: browser.version(),
  html: createHash('sha256').update(readFileSync(file)).digest('hex'),
  runs: [],
};
try {
  for (const phone of [false, true]) {
    const viewport = phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
    const page = await browser.newPage({
      viewport,
      isMobile: phone,
      hasTouch: phone,
      deviceScaleFactor: phone ? 2 : 1,
      offline: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const press = async (id) =>
      phone ? page.locator('#' + id).tap() : page.locator('#' + id).click();
    const shot = (name) =>
      page.screenshot({
        path: '.build/' + (phone ? 'phone-' : 'desktop-') + 'moon-' + name + '.png',
      });
    await page.goto(pathToFileURL(file).href + '?inspect');
    await page.waitForFunction(() => window.lab !== undefined);
    await shot('ready');
    if (!phone) {
      const canvas = page.locator('#sea');
      await page.keyboard.press('Tab');
      assert.ok(await canvas.evaluate((c) => c === document.activeElement));
      const before = await canvas.screenshot();
      await page.keyboard.press('ArrowRight');
      const after = await canvas.screenshot();
      assert.ok(!before.equals(after), 'ArrowRight should orbit the paused view');
      await page.keyboard.press('ArrowLeft');
      assert.ok(before.equals(await canvas.screenshot()), 'Left should undo the orbit');
      assert.equal(await page.evaluate(() => lab.sea.tick), 0);
      await page.keyboard.press('Tab');
      assert.ok(await page.locator('#check').evaluate((el) => el === document.activeElement));
    }
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    for (const size of phone ? [256] : [256, 512, 1024]) {
      await page.selectOption('#grid', String(size));
      await press('run');
      const stats = await page.evaluate(async () => {
        const { sea } = lab;
        const samples = [];
        const frame = () => new Promise(requestAnimationFrame);
        while (sea.tick < 30) await frame();
        const start = await frame(),
          tick = sea.tick;
        let now = start,
          peak = 0;
        while (sea.tick < 240) {
          const next = await frame();
          samples.push(next - now);
          now = next;
          if (now - start > 45000) throw Error('Physics stopped advancing');
          const s = lab.snapshot();
          if (s.residual !== 0) throw Error('Nonzero water residual');
          peak = Math.max(peak, s.max);
        }
        const elapsed = (now - start) / 1000;
        const canvas = document.querySelector('canvas');
        return {
          size: lab.snapshot().size,
          buffer: [canvas.width, canvas.height],
          frames: samples.length,
          from: tick,
          to: sea.tick,
          fps: samples.length / elapsed,
          ticksPerSecond: (sea.tick - tick) / elapsed,
          p95Ms: samples.sort((a, b) => a - b)[Math.ceil(0.95 * samples.length) - 1],
          peak,
          webAssemblyBytes: sea.bytes,
        };
      });
      assert.equal(stats.size, size);
      assert.ok(stats.peak > 1);
      report.runs.push({ phone, ...stats });
      console.log(
        phone ? 'Touch' : 'Desktop',
        stats.size,
        stats.fps.toFixed(1),
        'fps',
        stats.ticksPerSecond.toFixed(1),
        'ticks/s',
        stats.p95Ms.toFixed(1),
        'ms p95',
      );
      await press('run');
      const tick = await page.evaluate(() => lab.sea.tick);
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => lab.sea.tick), tick);
      await press('check');
      assert.equal(await page.locator('#sum').innerText(), '0');
      const pending = page.waitForEvent('download');
      await press('save');
      const snapshot = JSON.parse(readFileSync(await (await pending).path(), 'utf8'));
      assert.equal(snapshot.tick, tick);
      assert.equal(snapshot.waterCells, size * size);
      assert.equal(snapshot.residual, 0);
      await press('check');
      await press('reset');
      assert.equal(await page.evaluate(() => lab.sea.tick), 0);
    }
    await page.selectOption('#grid', '256');
    await page.locator('#radius').press('ArrowRight');
    await page.locator('#offset').press('ArrowLeft');
    assert.deepEqual(
      await page.evaluate(() => [lab.snapshot().radius, lab.snapshot().offset]),
      [4.25, -0.5],
    );
    await page.evaluate(() => lab.advance(150));
    await shot('entry');
    await page.evaluate(() => lab.advance(40));
    await shot('rebound');
    await press('check');
    await shot('proof');
    await press('check');
    await page.evaluate(() => lab.advance(525));
    await press('run');
    await page.waitForFunction(() => lab.sea.tick === 720);
    assert.equal(await page.locator('#run').innerText(), 'Replay');
    await press('run');
    await page.waitForFunction(() => lab.sea.tick > 0 && lab.sea.tick < 100);
    assert.deepEqual(errors, []);
    await page.close();
  }
  writeFileSync('.build/moon-browser.json', JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser.close();
}
