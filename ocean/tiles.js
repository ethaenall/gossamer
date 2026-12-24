// The candidate owns one Wasm instance. The driver owns the frame.
export async function candidate(bytes, size, offset) {
  if (!Number.isInteger(size) || size < 64 || size > 1024 || size % 64 !== 0 ||
      !Number.isFinite(offset) || Math.abs(offset) > 12)
    throw RangeError('Expected a multiple of 64 up to 1024 and an offset in [-12, 12]');
  const {
    instance: { exports: w },
  } = await WebAssembly.instantiate(bytes);
  if (!w.init_tiles(size, offset)) throw RangeError('Unsupported adaptive grid');
  const cells = size * size;
  return {
    advance(out) {
      if (!(out instanceof Int32Array) || out.length !== cells)
        throw RangeError('Expected a full height grid');
      const address = w.step_tiles();
      out.set(new Int32Array(w.memory.buffer, address, cells / 2));
      for (let start = 0; start < cells / 2; start += size)
        out.copyWithin(cells - size - start, start, start + size);
    },
    get activeCells() {
      return w.active_cells();
    },
    get stateBytes() {
      return w.memory.buffer.byteLength;
    },
  };
}
