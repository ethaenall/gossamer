// Use one definition for the panel, the downloaded snapshot and the CLI run.
// These are frame intervals, not time spent waiting on the GPU.
export function summarize(samples, stepSeconds) {
  if (!samples.length) return null;
  const intervals = samples.map((row) => row.ms).sort((a, b) => a - b);
  const sum = (key) => samples.reduce((s, row) => s + row[key], 0);
  const elapsedMs = sum('ms');
  const hz = (sum('steps') * 1000) / elapsedMs;
  const quantile = (q) => intervals[Math.ceil(q * samples.length) - 1];
  return {
    frames: samples.length,
    elapsedMs,
    fps: (samples.length * 1000) / elapsedMs,
    medianMs: quantile(0.5),
    p95Ms: quantile(0.95),
    physicsMs: sum('cost') / samples.length,
    updatesPerSecond: hz,
    speed: hz * stepSeconds,
  };
}
export const mib = (bytes) => (bytes / 1048576).toFixed(2) + ' MiB';
