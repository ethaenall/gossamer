export const defaults = { flow: 210, lift: 0, comb: 0, tension: 0.5, x: 0.06, z: -0.04 };
export const step = 1 / 120;
export class Simulation {
  constructor(wasm) {
    this.w = wasm;
    this.nx = wasm.stat(0);
    this.nz = wasm.stat(1);
    this.cloth = this.nx * this.nz;
    this.strands = wasm.stat(2);
    this.points = wasm.stat(3);
    this.start = this.cloth + this.strands * this.points;
    this.capacity = wasm.stat(11);
    this.input = { ...defaults };
  }
  reset() {
    this.w.reset();
    Object.assign(this.input, defaults);
  }
  tick(n = 1) {
    const { flow, lift, comb, tension, x, z } = this.input;
    for (let i = 0; i < n; i++) this.w.tick(flow, lift, comb, tension, x, z);
  }
  get count() {
    return this.w.stat(4) - this.start;
  }
  contact() {
    const c = this.w.contact;
    if (!c(0)) return null;
    return {
      tick: this.w.stat(10),
      other: c(4) === 0 ? 'Cloth' : 'Hair',
      normal: c(0),
      drag: c(1),
      water: c(2),
      reaction: c(3),
      point: [c(5), c(6), c(7)],
    };
  }
  read() {
    const addr = this.w.read();
    return new Float32Array(this.w.memory.buffer, addr, this.w.stat(4) * 4);
  }
  settle() {
    const f = this.input.flow;
    this.input.flow = 0;
    this.tick(135);
    this.input.flow = f;
  }
}
export async function load(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  return new Simulation(instance.exports);
}
