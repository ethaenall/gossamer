// The 48-unit tank stores signed heights in units of 2^-16 (see sea.rt).
// Capture one row by value so a paused trace survives the next solver tick.
export function section(field, row) {
  const n = Math.sqrt(field.length);
  if (!(field instanceof Int32Array) || !Number.isInteger(n) || !n)
    throw new TypeError('Expected a square grid of signed heights');
  if (!Number.isInteger(row) || row < 0 || row >= n)
    throw new RangeError('Row outside the water grid');

  const dx = 48 / n;
  const x0 = (0.5 - n / 2) * dx;
  const heights = new Float64Array(n);
  let crest = 0;
  let trough = 0;
  for (let i = 0; i < n; i++) {
    heights[i] = field[row * n + i] / 65536;
    if (heights[i] > heights[crest]) crest = i;
    if (heights[i] < heights[trough]) trough = i;
  }
  // Column i is centered at x0 + i * dx. Ties select the leftmost cell.
  return { row, z: x0 + row * dx, x0, dx, heights, crest, trough };
}
