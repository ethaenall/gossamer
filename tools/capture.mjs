import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] });
try {
  const p = await b.newPage({ viewport: { width: 880, height: 584 }, reducedMotion: 'reduce' });
  p.on('pageerror', (e) => console.error(e));
  await p.goto(pathToFileURL('dist/Gossamer.html').href + '?inspect');
  await p.waitForFunction(() => !!window.lab);
  mkdirSync('.build/preview-frames', { recursive: true });
  for (let i = 0; i < 144; i++) {
    const data = await p.evaluate((i) => {
      const { sim, scene, draw } = lab;
      if (i === 0) {
        sim.reset();
        sim.settle();
        sim.tick(62);
        scene.orbit(72, 13);
        scene.magnify(-74);
      }
      sim.input.lift = +(i >= 37 && i < 117);
      sim.input.comb = +(i >= 65 && i < 98);
      sim.input.flow = i >= 120 ? 0 : 210;
      sim.input.x = 0.06 + 0.36 * Math.sin(i * 0.052);
      sim.tick(6);
      scene.orbit(-0.99, 0.18 * Math.cos(i * 0.04));
      draw();
      return document.getElementById('view').toDataURL().split(',')[1];
    }, i);
    writeFileSync(
      '.build/preview-frames/' + String(i).padStart(3, '0') + '.png',
      Buffer.from(data, 'base64'),
    );
  }
} finally {
  await b.close();
}

const frames = Array.from(
  { length: 144 },
  (_, i) => '.build/preview-frames/' + String(i).padStart(3, '0') + '.png',
);
execFileSync(
  'img2webp',
  ['-loop', '0', '-lossy', '-q', '68', '-m', '4', '-d', '50', ...frames, '-o', 'docs/art/catch.webp'],
  { stdio: 'inherit' },
);
execFileSync('cwebp', ['-quiet', '-q', '90', frames[24], '-o', 'docs/art/still.webp']);
