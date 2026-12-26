// Retain the strongest vertical water contact per sampled physics tick.
// The default window spans two seconds of the 120 Hz solver clock.
export function contactHistory(windowTicks = 240) {
  if (!Number.isSafeInteger(windowTicks) || windowTicks <= 0)
    throw new RangeError('Expected a positive tick count');
  const ring = new Array(windowTicks);
  let latest = -1;

  function clear() {
    ring.fill(undefined);
    latest = -1;
  }

  function record(tick, sample) {
    if (!Number.isSafeInteger(tick) || tick < 0 || (sample !== null && sample.tick !== tick))
      throw new RangeError('Expected a contact from the current tick');
    if (tick < latest) clear();
    latest = tick;
    // A missing contact leaves a gap. An observed zero impulse is a real value.
    const other = sample?.other ?? null;
    const water = sample?.water ?? null;
    const reaction = sample?.reaction ?? null;
    const net = sample === null ? null : water + reaction;
    ring[tick % windowTicks] = { tick, other, water, reaction, net };
  }

  function snapshot() {
    const rows = [];
    for (let tick = Math.max(0, latest - windowTicks + 1); tick <= latest; tick++) {
      const row = ring[tick % windowTicks];
      if (row?.tick === tick) rows.push({ ...row });
    }
    return rows;
  }

  return { clear, record, snapshot };
}
