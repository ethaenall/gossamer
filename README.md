<picture>
  <img src="docs/art/gossamer.webp" alt="Gossamer — water splashing across teal fabric and copper hair" width="100%">
</picture>

**Drop a moon into an ocean, or catch a spill with a sheet of cloth.** Both simulations run offline. [Open Rattle](https://github.com/openrattleorg/rattle) checks the math they share.

[**Download Moonfall**](https://github.com/ethaenall/gossamer/raw/refs/heads/main/docs/Moonfall.zip) · [**Download Catch the Spill**](https://github.com/ethaenall/gossamer/raw/refs/heads/main/docs/Gossamer.zip) · [Run the experiments](#run-the-experiments) · [Build from source](#build-from-source)

Unzip either download and open the HTML file in a WebGL 2 browser. These downloads are the previous release. [Build from source](#build-from-source) for live spray, cross-sections, keyboard zoom and the contact timeline.

## Moonfall

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/art/moonfall-still.webp">
  <img src="docs/art/moonfall.webp" alt="A cratered moon falls into the ocean. A ring of water spreads out and a jet shoots up from the center." width="100%">
</picture>

*Half-speed capture of the running simulation.*

Move **Offset** to 6 and press **Drop moon**. The wave reaches one wall first. Pause as the cavity closes, drag to orbit the jet, then select **Open Rattle** to check how much water is still in the tank.

In the downloadable release on an Apple M5 Pro, the 512² grid ran at **60 FPS and 119.4 physics ticks per second**. At 1,048,576 cells it slowed to **27.9 ticks per second**. The moon drives a pressure wave in a closed tank. The model leaves out rock fracture and vaporization.

[How the waves work](docs/ocean.md) · [Scale results](docs/ocean.md#solver-budget) · [Volume proof](proofs/Ocean.antt)

## Run the experiments

[Farouk Umar](https://github.com/papaonlegs) contributed solutions to all ten starter challenges and extended the ocean proofs. After [setup](#build-from-source), run `npm test` to build the solvers and check the replays. Then try any of these experiments.

| Experiment | What to check | Command |
| --- | --- | --- |
| [Moon rebound](docs/rebound.md) | Compare the sphere’s energy at entry and exit | `node tools/rebound.mjs --strict --energy` |
| [Moving cloth](docs/solver.md) | Catch a drop between vertices and leave a near miss alone | `node --test tests/swept-cloth.test.mjs` |
| [Spray](docs/spray.md) | Compare each landing to an independent flight calculation | `node tools/spray-flight.mjs --strict` |
| [Adaptive tiles](docs/adaptive.md) | Compare wave shape, arrival time, memory and speed with the full grid | `node tools/adaptive.mjs --strict` |

In Moonfall, open **Section** to inspect a row through the crater. In Catch the Spill, open **Open Rattle** to inspect two seconds of recorded water contacts. [Contribute a new test or scene](CONTRIBUTING.md).

## Catch the Spill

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

Gossamer solves those contacts in the same time step. Click **Open Rattle** during a pour. The simulation freezes on a real contact. Reverse one sign to see how an extra kick sneaks into the system.

![Equal and opposite impulses at a single contact. The water receives minus J and the hair receives plus J.](docs/art/contact.svg)

[Open Rattle](https://github.com/openrattleorg/rattle) checks the [math](proofs/Contact.antt) behind six functions used by the demo. Every build runs AnTT, then compiles those rules into the solver. [See the contracts, tests and limits of the proof](docs/solver.md#verification).

## Did it catch the spill?

In the downloadable release, I ran two identical 5.6-second pours. **187 particles left the scene with the corner down. When I lifted it after 1.6 seconds, none did.** Neither run reached the recycling limit.

## How fast is Catch the Spill?

In three runs of the downloadable release with the Open Rattle checks enabled, the median build took **2.28 seconds** with dependencies installed. The whole demo fits in one **545 KiB** file. On an Apple M5 Pro, the first moving frame took **240 ms** from opening the file in Chrome. As the water hit the cloth and hair, the solver ran **120 physics updates per second** at **60 frames per second**.

[![Gossamer on an Apple M5 Pro. 120 physics updates per second at 60 fps. Median build time 2.28 seconds including the AnTT check with dependencies installed, 240 ms to first motion, 3.38 MiB of WebAssembly memory.](docs/art/performance.png)](docs/solver.md#measurements)

The 3.38 MiB figure covers the solver’s WebAssembly buffer. The highest RAM reading for Chrome was **743 MiB** across its processes, including the browser itself. A blank tab in a fresh session measured **628 MiB**. Build tools peaked at **345 MiB**.

[See the measurements](docs/solver.md#measurements) · [Download the image](docs/art/performance.png?raw=true) · [Raw results](docs/profile.json)

## Build from source

With Git, Node 22.12+, rustup and a native build toolchain installed, run these commands from the repo root.

```sh
rustup target add wasm32-unknown-unknown
npm ci
npm run setup:proof
npm run dev
```

The dev server opens Catch the Spill at `/` and Moonfall at `/moonfall.html`. Use `npm run build` for the standalone cloth demo or `npm run build:moon` for the ocean. Run `npm run profile` to measure your machine and `npm run card` to save a shareable image. Run `npm run check` to check the proofs, run both test suites and build both demos. You can also [check the contact proof and native replay](docs/solver.md#verification).

[Apache 2.0](LICENSE) · [Contributing](CONTRIBUTING.md)
