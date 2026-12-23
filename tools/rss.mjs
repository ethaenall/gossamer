import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);

// Only retain memory totals for our own subprocess tree. RSS can count the
// same shared page more than once. It is not a measure of private memory.
export function treeBytes(table, root) {
  const children = new Map(),
    rss = new Map();
  for (const line of table.trim().split('\n')) {
    const [pid, parent, kib] = line.trim().split(/\s+/).map(Number);
    if (!Number.isInteger(kib) || kib < 0) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(pid);
    rss.set(pid, kib * 1024);
  }
  if (!rss.has(root)) return null;
  let bytes = 0;
  const tree = new Set([root]);
  for (const pid of tree) {
    bytes += rss.get(pid);
    for (const child of children.get(pid) ?? []) tree.add(child);
  }
  return bytes;
}
export async function memory(pid) {
  const { stdout } = await run('ps', ['-axo', 'pid=,ppid=,rss='], { maxBuffer: 8 * 1024 * 1024 });
  return treeBytes(stdout, pid);
}
export function monitor(pid, intervalMs) {
  let timer,
    stopped = false,
    error,
    pending;
  const points = [];
  function sample() {
    pending = memory(pid)
      .then((bytes) => {
        if (bytes !== null) points.push(bytes);
        if (!stopped) timer = setTimeout(sample, intervalMs);
      })
      .catch((e) => {
        error = e;
      });
  }
  sample();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await pending;
    if (error) throw error;
    if (points.length < 2) throw Error('Not enough process memory samples.');
    return { peakRssBytes: Math.max(...points), samples: points.length, pollDelayMs: intervalMs };
  };
}
