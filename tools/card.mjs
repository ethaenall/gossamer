// A shareable benchmark tied to the exact HTML that was measured.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { mib } from '../src/metrics.js';

const source = '.build/profiles/latest.json';
const raw = readFileSync(source, 'utf8');
const report = JSON.parse(raw);
const sha = createHash('sha256').update(readFileSync('dist/Gossamer.html')).digest('hex');
assert.equal(report.builds[0].sha256, sha, 'Demo has changed. Run npm run profile first.');
const snap = process.argv.includes('--snapshot');
const dest = snap ? 'docs/art/performance.png' : '.build/profiles/performance.png';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 810 },
    offline: true,
    reducedMotion: 'reduce',
  });
  await page.goto(pathToFileURL('dist/Gossamer.html').href + '?inspect');
  await page.waitForFunction(() => window.lab?.paused === true);
  const m = report.summary,
    run = report.runs[0];
  await page.evaluate(
    ({ hardware, stats, updates, frames, screen }) => {
      const { sim, draw, scene } = lab;
      sim.tick(205);
      sim.input.lift = 0.55;
      sim.tick(42);
      scene.orbit(-18, 18);
      draw();
      const photo = document.getElementById('view').toDataURL();
      // Typeset the measured numbers over a new capture from this build.
      const card = document.createElement('canvas');
      card.width = 1440;
      card.height = 810;
      const ctx = card.getContext('2d');
      const image = new Image();
      image.src = photo;
      return image.decode().then(() => {
        ctx.fillStyle = '#041116';
        ctx.fillRect(0, 0, 1440, 810);
        ctx.drawImage(image, 404, -18, 1080, 608);
        const gradient = ctx.createLinearGradient(403, 0, 720, 0);
        gradient.addColorStop(0, '#041116');
        gradient.addColorStop(1, '#04111600');
        ctx.fillStyle = gradient;
        ctx.fillRect(403, 0, 317, 602);
        const fade = ctx.createLinearGradient(0, 495, 0, 583);
        fade.addColorStop(0, '#04111600');
        fade.addColorStop(1, '#041116');
        ctx.fillStyle = fade;
        ctx.fillRect(0, 495, 1440, 110);
        const text = (value, x, y, font, color = '#f8efd8', maxWidth = 1440) => {
          ctx.font = font;
          ctx.fillStyle = color;
          ctx.fillText(value, x, y, maxWidth);
        };
        const muted = '#b4cacc',
          mint = '#8ce4d9';
        text('Gossamer', 64, 113, 'italic 88px Georgia,serif');
        text('Water, cloth and hair in real time', 70, 171, '32px Arial', muted);
        text(updates, 62, 362, 'bold 160px Arial', mint);
        text('physics updates per second', 70, 418, 'bold 35px Arial');
        text(frames + ' fps   /   ' + screen, 71, 471, '27px Arial', muted);
        ctx.fillStyle = '#365057';
        ctx.fillRect(70, 557, 1300, 2);
        for (const [i, [number, label]] of stats.entries()) {
          const x = 70 + 335 * i;
          text(number, x, 640, 'bold 53px Arial', '#f8efd8', 300);
          text(label, x, 687, '29px Arial', muted);
        }
        text(hardware, 70, 766, '23px Arial', muted, 950);
        ctx.textAlign = 'right';
        text('github.com/ethaenall/gossamer', 1370, 766, '23px Arial', mint);
        document.body.replaceChildren(card);
      });
    },
    {
      updates: String(Math.round(m.updates)),
      frames: String(Math.round(m.fps)),
      screen: run.resolution.join(' × '),
      stats: [
        [(m.buildMs / 1000).toFixed(2) + ' s', 'Build time'],
        [Math.round(m.firstMotionMs) + ' ms', 'First motion'],
        [Math.round(m.htmlBytes / 1024) + ' KiB', 'Offline file'],
        [mib(m.solverBytes), 'Solver memory'],
      ],
      hardware:
        report.machine.cpu +
        '   ·   Chrome ' +
        run.browser.split('.')[0] +
        '   ·   Median times, 3 runs   ·   Dependencies installed',
    },
  );
  await page.screenshot({ path: dest });
  if (snap) writeFileSync('docs/profile.json', raw);
  console.log('Saved ' + dest);
} finally {
  await browser.close();
}
