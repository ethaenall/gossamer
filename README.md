<picture>
  <img src="docs/art/gossamer.webp" alt="Gossamer — water splashing across teal fabric and copper hair" width="100%">
</picture>

**Water, cloth, and hair in one real-time simulation.** Grab the low corner before the water spills.

[**Download the demo**](https://github.com/ethaenall/gossamer/raw/refs/heads/main/docs/Gossamer.zip) · [Build from source](#build-from-source) · [Solver and benchmarks](docs/solver.md)

Unzip it and open `Gossamer.html` in a WebGL 2 browser. It runs offline. If you have reduced motion turned on, press Play.

## Milestone 1. Catch the spill

1. Drag the brass nozzle over the hair.
2. Lift the marked corner as the water starts to pool.
3. Hit **Pull hair** and watch where the stream goes. Lower the corner to empty the sheet.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/art/still.webp">
  <img src="docs/art/catch.webp" alt="A live solver run. Water pools as the corner rises, splashes off the lifted strands, then spills as the corner drops." width="100%">
</picture>

*Captured from the simulation. The demo computes the motion as you play.*

Grab anywhere on the cloth to make a fold. Drag the background to orbit, scroll to zoom, or click the frame rate to see live memory and timing. **Save stats** exports a snapshot to your device. **Space** pauses, **R** resets, and **H** hides the controls.

## Vision

If you bake the cloth first, water can follow every wrinkle in it. It can’t make a new one.

I wanted to grab a corner just as the water started to spill and see if I could catch it. If the fabric felt too stiff, I wanted to change the tension and try again without waiting for another bake.

Hair makes that harder. The current pulls the strands along, and those same strands can split the stream. That changes where the water collects and how the cloth sags.

Gossamer solves those contacts in the same time step. The first rule I checked with [OpenRattle](https://github.com/openrattleorg/rattle) was whether a water particle and a strand get equal and opposite impulses.

![Equal and opposite impulses at a single contact. The water receives minus J and the hair receives plus J.](docs/art/contact.svg)

[The proof](proofs/Contact.antt) covers the integer arithmetic for that exchange. The [simulation tests](tests/solver.test.mjs) check what happens to the whole scene.

## Did it catch the spill?

In two identical 5.6-second pours, **187 particles left the scene with the corner down. When I lifted it after 1.6 seconds, none did.** Neither run reached the recycling limit.

## How fast is it?

The whole demo fits in one **539 KiB** file. On an Apple M5 Pro, the first moving frame took **443 ms** from opening the file in Chrome. As the water hit the cloth and hair, the solver ran **120 physics updates per second** at **30 frames per second**.

[![Gossamer on an Apple M5 Pro. 120 physics updates per second at 30 fps. Median build time 1.96 seconds with dependencies installed, 443 ms to first motion, 3.38 MiB of WebAssembly memory.](docs/art/performance.png)](docs/solver.md#measurements)

The 3.38 MiB figure covers the solver’s WebAssembly buffer. The highest RAM reading for Chrome was **735 MiB** across its processes, including the browser itself. A blank tab in a fresh session measured **627 MiB**. Build tools peaked at **365 MiB**.

[See the measurements](docs/solver.md#measurements) · [Download the image](https://github.com/ethaenall/gossamer/raw/refs/heads/main/docs/art/performance.png) · [Raw results](docs/profile.json)

## Build from source

With Node 22.12+ and Rust installed, run these commands from the repo root.

```sh
rustup target add wasm32-unknown-unknown
npm ci
npm run dev
```

`npm run build` creates the standalone HTML file. Run `npm run profile` to measure your machine and `npm run card` to save a shareable image. Use `npm test` to repeat the pours or [check the contact proof and native replay](docs/solver.md#verification).

[Apache 2.0](LICENSE) · [Suggest a harder scene](https://github.com/ethaenall/gossamer/issues/new)
