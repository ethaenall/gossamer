export async function ocean(bytes) {
  const {
    instance: { exports: w },
  } = await WebAssembly.instantiate(bytes);
  let n, field, tick;
  return {
    reset(size = 192, radius = 4, x = 0, gravity = 16, density) {
      const ok =
        density === undefined
          ? w.init(size, radius, x, gravity)
          : w.init_floating(size, radius, x, gravity, density);
      if (!ok) throw RangeError('Unsupported ocean setup');
      n = size;
      field = new Int32Array(w.memory.buffer, w.heights(), n * n);
      tick = 0;
    },
    advance(count = 1) {
      for (let i = 0; i < count; i++) w.step();
      tick += count;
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
      let max = 0,
        min = 0,
        residual = 0;
      for (let i = 0; i < field.length; i++) {
        if (field[i] > max) max = field[i];
        if (field[i] < min) min = field[i];
        residual += field[i];
      }
      return { max: max / 65536, min: min / 65536, residual };
    },
  };
}
