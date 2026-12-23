import test from 'node:test';
import assert from 'node:assert/strict';
import { treeBytes } from '../tools/rss.mjs';
import { summarize, mib } from '../src/metrics.js';

test('RSS includes nested workers once and skips unrelated processes', () => {
  const table = ' 31 12 32\n 12 7 160\n  7 1 80\n 20 1 900\n 13 7 24\n';
  assert.equal(treeBytes(table, 7), 296 * 1024);
  assert.equal(treeBytes(table, 12), 192 * 1024);
  assert.equal(treeBytes(table, 3), null);
  assert.equal(mib(1572864), '1.50 MiB');
});

test('display rate and simulation speed are independent', () => {
  const frames = Array.from({ length: 29 }, () => ({ ms: 1000 / 30, cost: 5, steps: 4 }));
  frames.push({ ms: 1000 / 30, cost: 5, steps: 4 });
  const stats = summarize(frames, 1 / 120);
  assert.equal(Math.round(stats.fps), 30);
  assert.equal(Math.round(stats.updatesPerSecond), 120);
  assert.equal(stats.physicsMs, 5);
  assert.ok(Math.abs(stats.speed - 1) < 1e-9);
  frames[0].ms = 400;
  assert.ok(summarize(frames, 1 / 120).speed < 0.8);
  assert.equal(summarize([], 1 / 120), null);
});

test('timing window includes stalls and uses nearest rank for p95', () => {
  const frames = Array.from({ length: 20 }, (_, i) => ({ ms: i + 1, steps: 1, cost: 1 }));
  frames[19].ms = 80;
  const stats = summarize(frames, 1 / 120);
  assert.equal(stats.medianMs, 10);
  assert.equal(stats.p95Ms, 19);
  assert.equal(stats.elapsedMs, 270);
});
