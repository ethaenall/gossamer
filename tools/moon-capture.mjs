// Capture a run of the offline build. No simulation frames ship inside it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
const frames = [];
try {
  const p = await browser.newPage({ viewport: { width: 840, height: 510 }, offline: true });
  await p.goto(pathToFileURL('dist/Moonfall.html').href + '?inspect');
  await p.waitForFunction(() => window.lab);
  mkdirSync('.build/moon-frames', { recursive: true });
  for (let tick = 0; tick <= 344; tick += 4) {
    const data = await p.evaluate((t) => {
      lab.advance(t - lab.sea.tick);
      return document.getElementById('sea').toDataURL().split(',')[1];
    }, tick);
    const f = '.build/moon-frames/' + tick + '.png';
    writeFileSync(f, Buffer.from(data, 'base64'));
    frames.push(f);
  }
} finally {
  await browser.close();
}
execFileSync(
  'img2webp',
  [
    '-loop',
    '0',
    '-lossy',
    '-q',
    '63',
    '-m',
    '3',
    '-d',
    '66',
    ...frames,
    '-o',
    'docs/art/moonfall.webp',
  ],
  { stdio: 'inherit' },
);
execFileSync('cwebp', ['-quiet', '-q', '90', frames[34], '-o', 'docs/art/moonfall-still.webp']);
