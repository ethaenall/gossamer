# Moonfall · Ocean impact

A sphere falls into a square ocean. Can a wave cross a million cells without creating a single unit of water?

[Water solver](../ocean/sea.rt) · [Open Rattle proof](../proofs/Ocean.antt) · [Machine-readable results](ocean-scale.json)

## Run the experiment

Follow [the build setup](../README.md#build-from-source) through `npm run setup:proof`. Run `npm run test:ocean` for still water, symmetry, rebound, conservation, outward motion and deterministic reset. Run `npm run scale` to write a new `.build/ocean-scale.json`. For native comparison on Apple Silicon set [RATTLE_SOURCE](solver.md#native-replay-on-apple-silicon) and run `npm run native:ocean`.

Open **Section** to see one row of the tank. The dashed line marks still water. The scale follows the larger of the crest and trough magnitudes, with a minimum of one scene unit. Both labels show the leftmost cell when heights tie. Pause to hold the trace, then drag **Tank row** or use the arrow keys to sample another z coordinate. Changing the grid resets the drop and chooses the row containing your last selection.

Try a radius of 4 on the 192² grid. At 1.20 seconds the middle row has a trough at x = −0.125. Set the offset to 6 and repeat to move it to x = 5.875.

## What moves

The moon starts 11 units above the mean surface and falls under constant acceleration. Its intersection with the surface sets a smooth pressure footprint. Water moves between neighboring columns according to pressure and the flow retained from the previous substep. Waves propagate into the surrounding water, rebound at the center and reflect from the walls.

Each face receives two signed integers. One comes from the height gradient and the other from the damped flow. The same AnTT-generated `push` and `pull` functions that exchange a contact impulse in Catch the Spill now move height between columns. One height unit is 1/65,536 of a scene unit. Every column covers the same area.

[AnTT](../proofs/Ocean.antt) proves that the sum of the heights stays the same for any starting heights and any list of transfers between cells in the tank. The model follows [`transfer` in sea.rt](../ocean/sea.rt). It adds `pull` to cell `i`, then `push` to cell `j`. The cells may coincide and the list may repeat or skip faces. The ocean passes the slope and inertia without clamping them. The proof uses `balance`, which holds for all mathematical integers and needs no bound on either input.

The build generates `push` and `pull` from the terms in the proof. The rest of the model is handwritten. We rely on reading the two face loops to check that the indices stay in the tank. The proof takes the integer inputs as given and leaves the float calculations unchecked.

The WebAssembly build checks indices and integer overflow. It converts the results of `push` and `pull` to 32-bit integers with `i32::try_from`. A trap on the second write can leave the first write in place, so conservation applies to ticks that complete. Tests separately sum the actual heights. Neither the proof nor a zero sum establishes that all the right faces were visited or that wave heights are physically accurate.

This is a linear wave tank in scene units. The browser uses a prescribed impact. The [rebound experiment](rebound.md) lets the fluid act back on the sphere. A single height per column cannot represent breaking water, rock fracture, vaporization or planetary gravity.

## Solver budget

These measurements predate the spray changes. Widening the temporary pressure field adds four bytes per column, or 4 MiB at 1,024². The earlier run used an Apple M5 Pro with Node 22.23.1 and the WebAssembly solver. The grid spans 48 units, wave speed is 10, radius is 4 and acceleration is 16. Each 120 Hz tick gets **8.33 ms**. Finer grids need more substeps to keep wave travel below half a cell per substep.

| Grid | Water cells | Substeps | Median tick | p95 tick | Wasm memory |
| --- | ---: | ---: | ---: | ---: | ---: |
| 96² | 9,216 | 1 | 0.055 ms | 0.081 ms | 1.25 MiB |
| 192² | 36,864 | 1 | 0.218 ms | 0.305 ms | 1.81 MiB |
| 256² | 65,536 | 1 | 0.402 ms | 0.533 ms | 2.31 MiB |
| 384² | 147,456 | 2 | 1.981 ms | 2.438 ms | 3.56 MiB |
| 512² | 262,144 | 2 | 3.635 ms | 4.363 ms | 5.31 MiB |
| 768² | 589,824 | 3 | 12.452 ms | 14.401 ms | 10.31 MiB |
| 1,024² | 1,048,576 | 4 | 27.564 ms | 33.059 ms | 17.31 MiB |

Each size started in a fresh module. The [benchmark](../tools/scale.mjs) timed 180 ticks after 90 warm-up ticks. Volume checks ran every 15 ticks outside the clock. All sampled sums were zero. Memory means WebAssembly linear memory. Timing excludes rendering, browser UI and GPU uploads. In a separate 192² replay all 36,864 final heights matched native Rattle after 240 ticks.

## Help reach the next size

Try tiling the face loops or removing a full-grid copy. Compare the same scenario at 512² and 768², include the CPU and toolchain, and attach the JSON. Keep the fixed timestep, exact ledger and replay tests. The next target is p95 below 8.33 ms at 768² on the same machine.

## Play Moonfall

[Download the offline demo](Moonfall.zip?raw=true), unzip it and open `Moonfall.html` in a WebGL 2 browser. Choose the moon radius, horizontal offset and grid size, then press **Drop moon**. Drag to orbit, scroll to zoom, or pause and look into the cavity. In a new build, Tab to the ocean and use the arrow keys to orbit and + or − to zoom. Home restores the view at the current instant. An impact runs for six simulated seconds. Changing any slider or the grid resets the scene.


The **Open Rattle** panel adds the signed change in the surface to the water still in flight. **Save run data** writes a local JSON snapshot. An empty timing field means the scene has yet to complete a sampling window. WebAssembly memory can stay at its high-water mark after reducing the grid in the same session.

The renderer reads the live height field into a texture. It draws at most 384 vertices per side across the tank, regardless of solver size. Outside the tank, the horizon is scenery. Wind ripples affect lighting. [Spray](spray.md) takes water from sampled crests and returns it on contact. The solver benchmark runs with spray disabled.

### Rendered runs

The figures and HTML hash below predate the live packet solver and its position uploads.

The [browser test](../tools/moon-browser.mjs) opens the offline build in headless Chrome 159 on the same M5 Pro. It samples animation frame intervals from just after tick 30 through tick 240, checks the height sum on every sampled frame and tests pause, reset, replay, sliders and JSON export. These are single runs. The touch test uses the Mac GPU and a phone-sized viewport. [Raw measurements and HTML hash](moon-browser.json)

| Layout | Grid | Frames/s | Physics ticks/s | p95 frame interval |
| --- | ---: | ---: | ---: | ---: |
| Desktop 1280 × 800 | 256² | 60.0 | 120.0 | 16.8 ms |
| Desktop 1280 × 800 | 512² | 60.0 | 119.4 | 16.7 ms |
| Desktop 1280 × 800 | 1,024² | 27.9 | 27.9 | 50.0 ms |
| Touch emulation 390 × 844 | 256² | 60.0 | 119.4 | 16.8 ms |

At 768² and above, the demo advances at most one physics tick per frame to keep the controls responsive. The clock slows under load. The solver budget table measures the unrestricted kernel separately.

Use `npm run browser:moon` with Google Chrome installed to repeat the render test. Use `npm run build:moon -- --zip` with Python 3 to rebuild the download, then `node tools/moon-capture.mjs` with Chrome and WebP tools for the README. The preview plays four ticks every 66 ms.
