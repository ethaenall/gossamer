export const sprayCapacity = 8000;

export async function ocean(bytes, { spray = false, reference = false } = {}) {
  if (reference && spray) throw RangeError('The reference sweep requires a closed surface');
  const {
    instance: { exports: w },
  } = await WebAssembly.instantiate(bytes);
  let n, field, tick, offset, seed;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  // Sample the original spray footprint once per solver tick. Each accepted
  // launch lowers a column by 1/1024 of a scene unit, even between frames.
  function emit() {
    if (tick < 80 || tick > 365) return;
    for (let i = 0; i < 680; i++) {
      const theta = random() * 2 * Math.PI;
      const d = random() * 10;
      const x = offset + d * Math.cos(theta),
        z = d * Math.sin(theta);
      const cell = Math.floor((z / 48 + 0.5) * n) * n + Math.floor((x / 48 + 0.5) * n);
      const height = field[cell] / 65536;
      if (height < 0.65 || random() > height * 0.46) continue;
      // At this height there are always 64 units available. A full pool
      // refuses new spray without debiting the crest or replacing a packet.
      if (w.launch(cell, 64) === 0n) break;
    }
  }

  return {
    reset(size = 192, radius = 4, x = 0, gravity = 16, density) {
      // WebAssembly would truncate a fractional or wrapped grid size,
      // leaving the JS height view out of step with the solver.
      if (!Number.isInteger(size) || size < 64 || size > 1024) {
        throw RangeError('Unsupported ocean setup');
      }
      if ((spray || reference) && density !== undefined) throw RangeError('Floating bodies require the standard solver');
      let ok;
      if (spray) ok = w.init_spray(size, radius, x, gravity, sprayCapacity);
      else if (reference) ok = w.init_reference(size, radius, x, gravity);
      else if (density !== undefined) ok = w.init_floating(size, radius, x, gravity, density);
      else ok = w.init(size, radius, x, gravity);
      if (!ok) throw RangeError('Unsupported ocean setup');
      n = size;
      field = new Int32Array(w.memory.buffer, w.heights(), n * n);
      offset = Math.fround(x);
      seed = 421;
      tick = 0;
    },
    advance(count = 1) {
      for (let i = 0; i < count; i++) {
        w.step();
        tick++;
        if (spray) emit();
      }
    },
    get spray() {
      const count = spray ? w.spray_count() : 0;
      if (!count) return new Float32Array();
      return new Float32Array(w.memory.buffer, w.spray_positions(), count * 3);
    },
    get field() {
      return field;
    },
    get tick() {
      return tick;
    },
    get y() {
      return w.moon();
    },
    get immersion() {
      return w.immersion();
    },
    get bytes() {
      return w.memory.buffer.byteLength;
    },
    measure() {
      let max = field[0],
        min = field[0],
        surface = 0;
      for (let i = 0; i < field.length; i++) {
        if (field[i] > max) max = field[i];
        if (field[i] < min) min = field[i];
        surface += field[i];
      }
      const levels = { max: max / 65536, min: min / 65536 };
      if (!spray) return { ...levels, residual: surface };
      // Even 8,000 full i32 packets fit exactly in a JS integer.
      const airborne = Number(w.airborne());
      return { ...levels, surface, airborne, packets: w.spray_count(), residual: surface + airborne };
    },
  };
}
