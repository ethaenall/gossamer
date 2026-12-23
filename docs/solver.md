# Inside Catch the Spill

[Download the offline demo](https://github.com/ethaenall/gossamer/raw/refs/heads/main/docs/Gossamer.zip) · [Back to Gossamer](../README.md)

## One time step

The [solver](../solver/world.rt) advances all three materials at 120 Hz. Water enters in rings around a central particle, seven particles every four ticks. Starting them a particle diameter apart keeps the source from injecting a burst of energy. Each tick has four parts.

1. Advance the particles under gravity. Move the nozzle, pins, and comb toward the current input.
2. Constrain the sheet along its weave and diagonals. Constrain each strand along its length and across short bends.
3. Look for nearby points in a uniform 3D grid. Insert each point after querying its neighbors so each pair enters the contact list once.
4. Alternate link and contact projections. Both sides of a contact move according to their inverse masses. A fixed support takes the reaction at a pin. The displacement left at the end of the step determines velocity for the next one.

Water uses short-range repulsion, cohesion, and tangential drag. The [surface shader](../src/water.js) smooths particle depths in screen space, then uses the surface normal to refract the scene and reflect the studio lights. Twelve simulated guides drive 96 visible fibers. The cloth’s texture stays attached to its rest coordinates.

This is a small position-based model. It can leak through overstretched cloth, and the sheet has no self-collision. It approximates liquid behavior without solving an incompressible pressure field. Wetness darkens the fabric. There is no absorption model. The simulation removes drops that fall below the scene or leave its bounds. At 1,200 active drops it recycles slots. The stats panel counts these separately.

## Measurements

Run `npm run profile` to repeat the benchmark. It builds the standalone demo three times, checks that the files are identical and opens it offline in three fresh Chrome processes. This command needs Google Chrome and macOS or Linux with `ps`. Each report stays in `.build/profiles/` with a timestamp. Run `npm run card` to turn the latest report into a shareable PNG.

[Share the benchmark image](art/performance.png) · [Inspect all three runs and the build hash](profile.json)

### How much memory does it use?

| Measurement | Result |
| --- | ---: |
| Solver’s WebAssembly buffer | 3.38 MiB |
| Chrome with a blank tab, median | 626.67 MiB |
| Chrome running Gossamer, highest sample | 734.84 MiB |
| Build tools, highest sample | 365.48 MiB |

The solver buffer is the size of WebAssembly’s linear memory. The browser totals include Chrome’s renderer, GPU process and other helpers. These figures overlap. Do not add them together.

The monitor samples resident memory for each process in the dedicated Chrome or build process tree. It waits 100 ms between Chrome polls and 20 ms between build polls. Brief peaks can fall between samples, and multiple processes can count the same shared page. Each blank-tab baseline uses the median of five readings before navigation.

### How fast does it start?

| Trial | Build | First moving frame | Peak Chrome RSS | Physics updates/s |
| --- | ---: | ---: | ---: | ---: |
| 1 | 1.74 s | 417 ms | 734.84 MiB | 120 |
| 2 | 1.96 s | 457 ms | 734.23 MiB | 120 |
| 3 | 2.27 s | 443 ms | 734.50 MiB | 120 |

The build clock starts when Node launches the production build and ends when the standalone HTML is ready. Each run recompiles the solver and bundles the web app. Installed dependencies and warm OS caches are allowed. Toolchain installation, dependency downloads, proof checking and ZIP compression are separate. `npm run build` also prints each stage and writes `.build/build.json`.

First motion runs from local file navigation to submission of the first draw with new simulation steps after initialization. It excludes launching Chrome, downloading the ZIP and display latency. The live panel's **First scene** shows the earlier initial draw. **Save stats** downloads the current timing window, both startup markers, inputs and scene counts as JSON. With reduced motion enabled, first motion waits for Play.

### How well does it run?

In the [profile](../tools/profile.mjs), each 1280 × 800 run pours for eight simulated seconds, lifts the corner, pulls the hair out of the water and releases it. The last three seconds supply the frame and update rates. The [separate control test](../tools/browser.mjs) exercises actual pointer, keyboard and touch controls and verifies the exported stats. Both used headless Chrome 159.0.8154.113 and Metal on an Apple M5 Pro with 1,200 water particles, 1,073 cloth vertices and 12 hair guides of 41 points each.

| Layout | Render buffer | Frames/s | Median frame | p95 frame | Mean physics/frame |
| --- | --- | ---: | ---: | ---: | ---: |
| Desktop | 1280 × 800 | 30.0 | 33.3 ms | 33.4 ms | 9.72 ms |
| Emulated touch, 390 × 844 | 702 × 1519 | 30.0 | 33.3 ms | 33.4 ms | 9.88 ms |

Each row covers the last 91 frame intervals of the control test. The solver ran about four physics steps per displayed frame. The touch run used the same Mac GPU. Physical phone performance is unmeasured.

For a separate CPU measurement, `npm run bench` timed two simulation steps plus the position copy, excluding rendering. In Node v22.23.1 on the same Mac, 600 samples after 300 warm-up steps took **3.51 ms median and 4.87 ms p95**.

### Controlled pours

`npm test` starts each case with the same seed and 135 settling ticks. The nozzle stays fixed for 672 ticks (5.6 seconds), emitting 1,176 particles. The controlled inputs change at tick 192. None of these runs recycled particles.

| Input | Particles out of bounds | Mean water x below y = 0.6 | Water–hair contacts |
| --- | ---: | ---: | ---: |
| Leave the corner down | 187 | 0.449 | 11,832 |
| Lift the corner | 0 | −0.139 | 17,359 |
| Lift the corner and pull the hair | 0 | −0.101 | 1,305 |

The x coordinate is in scene units at the final tick. Contacts count point pairs on the first projection of each of the final 149 ticks. The change in x measures the water's response to the hair. With the corner up, the cloth’s mean height was −0.068 with water and −0.028 dry. Counts only include drops that crossed the simulation bounds by the cutoff. Some drops were still in flight.

## Verification

The solver files use Rattle's Rust dialect. The browser build uses `rustc` to compile the same bodies to WebAssembly. OpenRattle’s AnTT checks the integer exchange in [contact.rt](../solver/contact.rt). The native replay uses a separate macOS Rattle compiler.

### OpenRattle contact proof

With Git, Node, rustup and a native build toolchain available, run from the repository root in a POSIX shell.

```sh
npm run setup:proof
npm run proof
```

Setup fetches the [pinned OpenRattle source](https://github.com/openrattleorg/rattle/tree/b6352c5a055c1876b436618c859d4ed9afc05c61/antt) and builds AnTT inside `.build/`. Its Rust toolchain file selects nightly-2026-08-15. If you already have a build, skip setup and set `OPENRATTLE` to the checkout root and `ANTT` to the absolute checker path.

[The bridge](../tools/proof.mjs) accepts only short addition and subtraction expressions over the two scalar arguments and zero. It extracts the bodies of `push` and `pull`, inserts them in [the AnTT template](../proofs/Contact.antt), and runs `antt check --no-cache`. The generated module is in `.build/verification/src/Contact.antt`.

For normal and drag components n and d, the updates are n + d and −n − d. AnTT checked that they cancel, that the pair’s sum stays unchanged, and that inputs bounded by 8,388,607 produce components bounded by 16,777,214. The run admitted six declarations with zero rejections or holes. Reversing the sign of the normal reaction failed the balance check.

The proof assumes the checker, its native natural-number extension and the extraction step. It covers the signed integer pair before conversion back to floating point. Contact detection, quantization, the inverse-mass weighting, floating-point updates, the compilers and physical accuracy remain outside that proof.

### Native replay on Apple Silicon

Set `RATTLE_SOURCE` to a built [xymoxy/rattle checkout](https://github.com/xymoxy/rattle/tree/0f74a55966aeb0c240383eca8dea049dc22af361) with `build/rattle` and `rattle/library` present. Run `npm run native` after installing the WebAssembly target.

[The replay](../tools/native.mjs) uses the native compiler's Rust dialect with `--no-fallback --unproved`. It hashes every packed position and wetness or speed value over 720 steps. Native Rattle, native Rust, and WebAssembly all returned 1,022 emitted particles, one out of bounds, and the same 64-bit checksum (`1345620686669035751`). This is a regression check of one input sequence.

### Repeat the browser run

`npm run browser` needs local Google Chrome with WebGL 2 and floating-point render targets. It checks the offline file, desktop input and touch emulation. Results and screenshots go in `.build/`. Run `node tools/bundle.mjs --zip` after building to refresh the download with Python 3. To refresh the README animation, run `node tools/capture.mjs` with Chrome and the WebP command-line tools installed. Each captured frame advances the live solver six ticks.
