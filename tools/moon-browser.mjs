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
    const canvas = page.locator('#sea');
    // A key is drawn on the next frame. Slow machines can take a screenshot first.
    // Leave out the controls: Chrome may redraw a few of their pixels differently.
    const view = async () => {
      await page.evaluate(() => new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(done));
      }));
      return canvas.screenshot({ style: 'header, footer { visibility: hidden; }' });
    };
    if (!phone) {
      await page.keyboard.press('Tab');
      assert.ok(await canvas.evaluate((c) => c === document.activeElement));
      const before = await view();
      await page.keyboard.press('ArrowRight');
      const after = await view();
      assert.ok(!before.equals(after), 'ArrowRight should orbit the paused view');
      await page.keyboard.press('ArrowLeft');
      assert.ok(before.equals(await view()), 'Left should undo the orbit');
      assert.equal(await page.evaluate(() => lab.sea.tick), 0);
      await page.keyboard.press('Tab');
      assert.ok(await page.locator('#sliceToggle').evaluate((el) => el === document.activeElement));
      await page.keyboard.press('Tab');
      assert.ok(await page.locator('#check').evaluate((el) => el === document.activeElement));
      await canvas.press('ArrowRight');
      await canvas.press('Shift+Equal');
      const adjusted = await view();
      for (const [id, key, value] of [['radius', 'ArrowRight', '4.25'], ['offset', 'ArrowLeft', '-0.5']]) {
        const slider = page.locator('#' + id);
        const initial = await slider.inputValue();
        await slider.press(key);
        assert.equal(await slider.inputValue(), value);
        // Undo the setting without sending a second, opposite key to the camera.
        await slider.fill(initial);
        await canvas.focus();
        assert.ok(adjusted.equals(await view()), id + ' must leave the camera alone');
      }
      await canvas.press('Home');
      assert.ok(before.equals(await view()));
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
          peak = 0,
          peakPackets = 0;
        while (sea.tick < 240) {
          const next = await frame();
          samples.push(next - now);
          now = next;
          if (now - start > 45000) throw Error('Physics stopped advancing');
          const s = lab.snapshot();
          if (s.residual !== 0 || s.surface + s.airborne !== 0) throw Error('Nonzero water residual');
          peak = Math.max(peak, s.max);
          peakPackets = Math.max(peakPackets, s.packets);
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
          peakPackets,
          webAssemblyBytes: sea.bytes,
        };
      });
      assert.equal(stats.size, size);
      assert.ok(stats.peak > 1);
      assert.ok(stats.peakPackets > 0);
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
      assert.equal(snapshot.surface + snapshot.airborne, 0);
      assert.equal(await page.locator('#surface').innerText(), String(snapshot.surface));
      assert.equal(await page.locator('#airborne').innerText(), String(snapshot.airborne));
      assert.equal(await page.evaluate(() => lab.sea.spray.length), 3 * snapshot.packets);
      await press('check');
      await press('reset');
      assert.equal(await page.evaluate(() => lab.sea.tick), 0);
    }
    // Open after each drop at the same tick. A previous field must
    // never supply the next crater's row, even on the same grid.
    const slice = page.locator('#sliceRow');
    const trace = page.locator('#sliceTrace');
    assert.ok(await page.locator('#slicePanel').isHidden());
    await page.selectOption('#grid', '192');
    for (const offset of [0, 6]) {
      await page.locator('#offset').fill(String(offset));
      await page.evaluate(() => lab.advance(144));
      await press('sliceToggle');
      assert.equal(await slice.inputValue(), '96');
      assert.equal(await page.locator('#slicePosition').innerText(), 'Row 96 · z +0.125');
      const trough = offset ? '+5.875' : '-0.125';
      assert.equal(await page.locator('#sliceTrough').innerText(), '-5.143 at x ' + trough);
      const x = await page.locator('#troughPoint').evaluate((el) => el.cx.baseVal.value);
      assert.equal(x, 10 * (24 + Number(trough)));
      const points = await trace.getAttribute('points');
      assert.equal(points.split(' ').length, 192);
      await shot('section-' + offset);
      await page.waitForTimeout(100);
      assert.equal(await trace.getAttribute('points'), points);
      await press('sliceToggle');
    }
    await press('sliceToggle');
    const crater = await trace.getAttribute('points');
    await press('run');
    await page.waitForFunction(() => lab.sea.tick >= 150);
    await press('run');
    const paused = await page.evaluate(() => lab.sea.tick);
    const held = await trace.getAttribute('points');
    assert.notEqual(held, crater);
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => lab.sea.tick), paused);
    assert.equal(await trace.getAttribute('points'), held);
    await press('run');
    await page.waitForFunction((tick) => lab.sea.tick > tick + 6, paused);
    await press('run');
    const resumed = await trace.getAttribute('points');
    assert.notEqual(resumed, held);
    const stopped = await page.evaluate(() => lab.sea.tick);
    if (phone) {
      const { width, height } = await slice.boundingBox();
      await slice.tap({ position: { x: width * 0.25, y: height / 2 } });
    } else {
      await slice.press('Home');
    }
    const chosen = Number(await slice.inputValue());
    assert.ok(chosen < 96);
    assert.notEqual(await trace.getAttribute('points'), resumed);
    const position = page.locator('#slicePosition');
    assert.equal(await position.innerText(), 'Row ' + chosen + ' · z ' + (chosen * 0.25 - 23.875).toFixed(3));
    assert.equal(await page.evaluate(() => lab.sea.tick), stopped);
    await slice.press('End');
    await slice.press('ArrowLeft');
    // Two neighboring cells share one coarse row. Keep the original choice.
    for (const [size, expected, z] of [[96, 95, '+23.750'], [192, 190, '+23.625']]) {
      await page.selectOption('#grid', String(size));
      assert.equal(await slice.inputValue(), String(expected));
      assert.equal(await position.innerText(), 'Row ' + expected + ' · z ' + z);
      assert.equal(await page.locator('#sliceScale').innerText(), 'Scale ±1.000');
      const flat = (await trace.getAttribute('points')).split(' ');
      assert.equal(flat.length, size);
      assert.ok(flat.every((p) => p.endsWith(',80.000')));
      for (const key of ['Crest', 'Trough'])
        assert.equal(await page.locator('#slice' + key).innerText(), '0.000 at x ' + (24 / size - 24).toFixed(3));
    }
    // Escape moves the focus only if the panel had it. Space then still
    // plays and pauses.
    await page.locator('#offset').focus();
    await page.keyboard.press('Escape');
    for (const label of ['Pause', 'Resume']) {
      await page.keyboard.press('Space');
      if (label === 'Pause') await page.waitForFunction(() => lab.sea.tick > 0);
      assert.equal(await page.locator('#run').innerText(), label);
      assert.ok(await page.locator('#slicePanel').isHidden());
    }
    await press('sliceToggle');
    await slice.focus();
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#slicePanel').isHidden());
    assert.equal(await page.evaluate(() => document.activeElement.id), 'sliceToggle');
    await page.locator('#offset').fill('0');
    await page.selectOption('#grid', '256');
    await page.locator('#radius').press('ArrowRight');
    await page.locator('#offset').press('ArrowLeft');
    assert.deepEqual(
      await page.evaluate(() => [lab.snapshot().radius, lab.snapshot().offset]),
      [4.25, -0.5],
    );
    await page.evaluate(() => {
      lab.advance(0); // Draw the new moon position before the first spray step.
      lab.advance(150);
    });
    await shot('entry');

    // Check the camera on a paused impact. Resetting the simulation cannot
    // restore this frame, even if it happens to restore the initial view.
    await canvas.focus();
    const pausedImpact = await page.evaluate(() => lab.snapshot());
    assert.equal(pausedImpact.tick, 150);
    const original = await view();
    await page.keyboard.press('Shift+Equal');
    const closer = await view();
    assert.ok(!original.equals(closer), 'Plus should zoom in');
    await page.keyboard.press('ArrowUp');
    assert.ok(!closer.equals(await view()), 'ArrowUp should raise the camera');
    await page.keyboard.press('ArrowRight');
    await shot('camera');
    await page.keyboard.press('Home');
    assert.ok(original.equals(await view()), 'Home should restore the impact view');
    await shot('home');
    await page.keyboard.press('Minus');
    const farther = await view();
    assert.ok(!original.equals(farther) && !closer.equals(farther), 'Minus should zoom out');
    await page.keyboard.press('Home');
    for (const [deltaY, reference] of [[-100, closer], [100, farther]]) {
      await canvas.evaluate((el, deltaY) => {
        el.dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true }));
      }, deltaY);
      assert.ok(reference.equals(await view()), 'Match wheel direction ' + deltaY);
      await page.keyboard.press('Home');
    }
    await page.keyboard.press('ArrowUp');
    const adjusted = await view();
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
      for (const key of ['+', '-', 'Home']) {
        const allowed = await canvas.evaluate((el, [modifier, key]) =>
          el.dispatchEvent(new KeyboardEvent('keydown', {
            key, [modifier]: true, cancelable: true, bubbles: true,
          })), [modifier, key]);
        assert.ok(allowed && adjusted.equals(await view()), modifier + ' ' + key);
      }
    }
    await page.keyboard.press('Home');
    assert.deepEqual(await page.evaluate(() => lab.snapshot()), pausedImpact);

    // Pressing a button takes the focus from the ocean, and the keyboard help with it.
    // A button that moves then can miss the click.
    const dock = () => page.locator('.dock').boundingBox();
    for (const [width, height] of [[390, 844], [320, 640], [640, 320], [1280, 560]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction((width) => innerWidth === width, width);
      await canvas.focus();
      assert.ok(await page.locator('.hint span').isVisible());
      const focused = await dock();
      await canvas.blur();
      assert.deepEqual(await dock(), focused, `Controls moved at ${width}×${height}`);
    }
    await page.setViewportSize(viewport);
    // Draw the same impact at 60 and 30 fps on the 120 Hz solver clock.
    const [fast, slow] = await page.evaluate(() => {
      function frames(stride) {
        const readings = [];
        for (let t = stride; t <= 40; t += stride) {
          lab.advance(stride);
          if (t % 4 === 0) {
            const { tick, surface, airborne, packets } = lab.snapshot();
            readings.push([tick, surface, airborne, packets]);
          }
        }
        return readings;
      }
      const first = frames(2);
      document.getElementById('reset').click();
      lab.advance(150);
      return [first, frames(4)];
    });
    assert.deepEqual(fast, slow);
    // Check the canvas itself. Hiding just the live positions should
    // change this paused frame, and restoring them should restore it.
    const drawn = await page.evaluate(() => {
      const { sea } = lab;
      const frame = () => {
        lab.advance(0);
        return document.querySelector('canvas').toDataURL();
      };
      const visible = frame();
      const spray = Object.getOwnPropertyDescriptor(sea, 'spray');
      Object.defineProperty(sea, 'spray', { get: () => new Float32Array() });
      const hidden = frame();
      Object.defineProperty(sea, 'spray', spray);
      return visible !== hidden && visible === frame();
    });
    assert.ok(drawn, 'live spray must be visible in the paused frame');
    await shot('rebound');
    await press('check');
    assert.ok((await page.evaluate(() => lab.snapshot().airborne)) > 0);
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
