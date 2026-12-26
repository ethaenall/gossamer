// Float64 test oracle for a sphere and a linearly deforming triangle. Times
// are fractions of a tick. This deliberately favors clear bounds over speed.
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u];
const mix = (a, b, t) => a.map((x, i) => x + t * (b[i] - x));

export function height(p, [a, b, c]) {
  const n = cross(sub(b, a), sub(c, a));
  return dot(sub(p, a), n) / Math.hypot(...n);
}

function segmentDistance(p, a, b) {
  const edge = sub(b, a);
  const length2 = dot(edge, edge);
  const t = length2 ? Math.min(1, Math.max(0, dot(sub(p, a), edge) / length2)) : 0;
  return Math.hypot(...sub(p, mix(a, b, t)));
}

function distance(p, [a, b, c]) {
  const ab = sub(b, a),
    ac = sub(c, a),
    ap = sub(p, a);
  const n = cross(ab, ac);
  const area2 = dot(n, n);
  const u = dot(cross(ap, ac), n);
  const v = dot(cross(ab, ap), n);
  if (area2 > 0 && u >= 0 && v >= 0 && u + v <= area2) {
    return Math.abs(dot(ap, n)) / Math.sqrt(area2);
  }
  // Also handles a face collapsed to a segment or a single point.
  return Math.min(segmentDistance(p, a, b), segmentDistance(p, b, c), segmentDistance(p, c, a));
}

export function sweep({ drop0, drop1, face0, face1 }, radius) {
  // In the drop's frame, each material point is a convex combination of
  // the three vertex paths. None can move faster than the fastest vertex,
  // so even the minimum distance changes by at most speed * dt.
  const start = face0.map((p) => sub(p, drop0));
  const end = face1.map((p) => sub(p, drop1));
  const speed = Math.max(...start.map((p, i) => Math.hypot(...sub(end[i], p))));
  const at = (t) =>
    distance(
      [0, 0, 0],
      start.map((p, i) => mix(p, end[i], t)),
    );
  if (at(0) <= radius) return { kind: 'hit', lo: 0, hi: 0 };

  // Visit earlier intervals first. Keep the first unpruned leaf as a
  // lower bound even if contact is only witnessed in a later interval.
  let lo, hi;
  let budget = 8192;
  function visit(a, b) {
    if (hi !== undefined) return;
    if (--budget < 0) {
      lo ??= a;
      return;
    }
    const t = (a + b) / 2;
    if (at(t) > radius + (speed * (b - a)) / 2 + 1e-12) return;
    if (b - a <= 2 ** -22) {
      lo ??= a;
      hi = [a, t, b].find((u) => at(u) <= radius);
      return;
    }
    visit(a, t);
    visit(t, b);
  }
  visit(0, 1);
  if (hi !== undefined) return { kind: 'hit', lo, hi };
  // A grazing contact below the time resolution is not a certified miss.
  return lo === undefined ? { kind: 'miss' } : { kind: 'unresolved', lo };
}
