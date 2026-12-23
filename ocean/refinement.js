import { ocean } from './model.js';

// A 2x2 block carries four times the area of a fine cell. Keep the
// remainder in fine-cell units so a trough cannot round away water.
export function restrict(fine) {
  const n = Math.sqrt(fine.length) / 2;
  if (!(fine instanceof Int32Array) || !Number.isInteger(n) || !n)
    throw RangeError('Expected an even square grid');
  const mean = new Int32Array(n * n);
  const remainder = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        a = 4 * j * n + 2 * i;
      // Number represents sums of four i32 values exactly. A shift would wrap.
      const sum = fine[a] + fine[a + 1] + fine[a + 2 * n] + fine[a + 2 * n + 1];
      mean[k] = Math.floor(sum / 4);
      remainder[k] = sum - 4 * mean[k];
    }
  }
  return { mean, remainder };
}

// Deterministic block reconstruction. It preserves volume but loses slopes.
export function expand(out, mean, remainder) {
  const n = Math.sqrt(mean.length);
  if (
    !(mean instanceof Int32Array) ||
    !(out instanceof Int32Array) ||
    !Number.isInteger(n) ||
    !n ||
    out.length !== 4 * mean.length ||
    (remainder !== undefined &&
      (!(remainder instanceof Uint8Array) || remainder.length !== mean.length))
  ) {
    throw RangeError('Incompatible grid sizes');
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        a = 4 * j * n + 2 * i,
        h = mean[k],
        r = remainder?.[k] ?? 0;
      if (r > 3 || (r && h === 2147483647)) throw RangeError('Invalid block remainder');
      out[a] = h + (r > 0);
      out[a + 1] = h + (r > 1);
      out[a + 2 * n] = h + (r > 2);
      out[a + 2 * n + 1] = h;
    }
  }
}

// Replace this baseline with adaptive tiles. The driver owns the output.
// Do not keep a pointer to a frame, the reference, or a future input.
export async function candidate(bytes, size, offset) {
  const sea = await ocean(bytes);
  sea.reset(size / 2, 4, offset, 16);
  return {
    advance(out) {
      sea.advance();
      expand(out, sea.field);
    },
    get stateBytes() {
      return sea.bytes;
    },
  };
}
