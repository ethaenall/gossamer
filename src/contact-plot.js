// Both tracks use the same scale. One column per tick in a 240-tick window.
// Each command starts a new stroke, so quiet ticks cannot join their neighbors.
export function contactPlot(rows) {
  if (!rows.length) return null;
  const first = rows[0].tick;
  const last = rows.at(-1).tick;
  const x = (tick) =>
    first === last ? 480 : 2 + Math.round((956 * (tick - first)) / (last - first));
  let peak;
  let scale = 1;
  for (const row of rows) {
    if (row.water === null) continue;
    if (!peak || Math.abs(row.water) > Math.abs(peak.water)) peak = row;
    scale = Math.max(scale, Math.abs(row.water), Math.abs(row.reaction));
  }

  const paths = { Water: '', Cloth: '', Hair: '' };
  function bar(tick, center, value) {
    if (value === 0) return 'M' + x(tick) + ' ' + (center - 3) + 'v6';
    const height = Math.max(3, Math.round((32 * Math.abs(value)) / scale));
    return 'M' + x(tick) + ' ' + center + 'v' + -Math.sign(value) * height;
  }
  for (const { tick, water, other, reaction } of rows) {
    if (water === null) continue;
    paths.Water += bar(tick, 36, water);
    paths[other] += bar(tick, 116, reaction);
  }
  return { first, last, selected: peak?.tick ?? last, x, paths };
}
