// A fixed horizontal scale of 10 SVG units per scene unit. Leave space
// above and below the trace for the two extrema, including a flat tank.
export function trace({ x0, dx, heights, crest, trough }) {
  const limit = Math.max(1, Math.abs(heights[crest]), Math.abs(heights[trough]));
  const point = (i) => ({
    x: (x0 + i * dx + 24) * 10,
    y: 80 - (68 * heights[i]) / limit,
  });
  const points = Array.from(heights, (_, i) => {
    const { x, y } = point(i);
    return x.toFixed(3) + ',' + y.toFixed(3);
  });
  const mark = (i) => ({
    ...point(i),
    label: signed(heights[i]) + ' at x ' + signed(x0 + i * dx),
  });
  return { limit, points: points.join(' '), crest: mark(crest), trough: mark(trough) };
}

export function signed(value) {
  // A single solver unit is about 0.000015 scene units.
  const places = value !== 0 && Math.abs(value) < 0.0005 ? 6 : 3;
  return (value > 0 ? '+' : '') + value.toFixed(places);
}
