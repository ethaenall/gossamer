# Follow the wave with a finer grid

Solve only the parts of the tank that need fine cells. Start with the impact crater. Follow the outgoing ring across tile boundaries and through the first reflection.

![The coarse grid produces a shallower trough in the middle of the crater. The difference near the center is 0.35 scene units.](adaptive-profile.svg)

The orange line comes from the starter, which uses half the resolution in each dimension everywhere. It gets the water total right and misses the shape. The plot shows the 64 middle cells along row 256 on a 512² grid at tick 180. At the sample just right of center the two heights differ by 0.35 scene units.

The current benchmark compares tiles to the full contracted sweep. The recorded runs below used the original dense sweep. Both must match the frozen reference hashes. The interactive demo runs the spray solver.

## Run it

After [setup](../README.md#build-from-source), run

```sh
npm run test:ocean
node tools/adaptive.mjs
node tools/adaptive-profile.mjs
node tools/adaptive.mjs --strict
```

The two scripts write `.build/adaptive.json` and `.build/adaptive-profile.svg`. Save a baseline before rerunning them. The last command exits with an error if either scene misses a target. Pass `--extra` to also record a 1,024² drop at x = −7.25. Its metrics appear under `extra`, separate from the two scored runs.

## How the tiles follow the wave

[The candidate](../ocean/tiles.js) accepts multiples of 64 from 64 to 1,024 and horizontal offsets from −12 to 12. It advances 1/120 s and writes the full signed height field into the caller's array. The driver records `activeCells[tick - 1]` after every tick, including warmup. This counts all fine cells on the full grid. The solver computes half that many directly.

Both scored grids have exact reflection symmetry in z. On other grids a rounded cell width can make the dense pressure samples differ slightly across the center. The adaptive solver still mirrors the northern rows there. The water starts at rest and the pressure is centered at z = 0. Mirrored rows have the same heads and eastward rates. Southward rates change sign on reflection, including after truncation toward zero, so the central face stays at zero. [The kernel](../ocean/adaptive.rt) computes northern rows. The JS wrapper mirrors the reconstructed rows into the output. Four northern arrays reserve space for heights, east and south rates, and frozen heads. The last doubles as output scratch. The reported Wasm capacity includes the tile mask and spare slots.

Each `advance()` creates one temporary JS `Int32Array` view over the northern rows, or 432 views per scene. Each view shares the existing Wasm buffer. Its creation is timed. The storage figures exclude the engine-dependent size of the JS view objects. The solver uses no additional backing buffers or GPU memory.

Every tick starts by choosing a fixed mask of 32×32 tiles. Protect the full pressure footprint. Elsewhere, refine if a mean height or face rate exceeds 1,536 in magnitude, measured in fine integer units. Return to coarse only after four ticks with all fine heights and face rates at most 1,024 in magnitude. Below 256², multiply both thresholds by the grid width in cells divided by 256. The time step stays fixed as cells get wider. Earlier refinement reduces the delay when a wave enters a coarse block. The gap between the thresholds keeps small oscillations from flipping the mask each tick. A coarse 2×2 block stores its signed total. On promotion or output, divide by four rounding down and give a unit to each of the first few cells according to the remainder. Retain both rates on each outer edge. Initialize each newly active internal rate by averaging the two opposite outer rates toward zero.

## Where the water goes

Each cell owns its east and south faces. Skip walls and inactive internal faces. Read the frozen heads for the current substep. A coarse pair updates its momentum once over twice the fine time and distance, then applies that rate on both substeps. A final unpaired substep uses half the pressure increment. Refresh the heads between substeps, including the intermediate coarse totals.

At a mixed boundary, `seam` replaces the coarse face. It evaluates both half-faces every fine substep. Their centers are 1½ fine widths apart in the normal direction. Sample the coarse mean a quarter coarse cell either way along the edge, using the smaller consistent slope or a one-sided slope at tile ends. This avoids pushing water across a seam when a linear ramp runs parallel to it. Each lane credits its fine cell with a signed `push`. The coarse total takes `pull` of those same two amounts. Every input to the generated rules and every stored rate stays within ±8,388,607 by runtime checks. Coarse totals start a tick within ±6,144 and can receive at most eight lanes per substep for at most four substeps. Even this bound fits in a signed 32-bit slot.

[Ocean.antt](../proofs/Ocean.antt) proves that all four signed exchanges over a pair leave the three volumes' sum unchanged, and that splitting a signed total preserves it. Run `npm run proof` to also try dropping one debit and one remainder unit. The proofs concern the integer rules. Runtime tests check face coverage, tile changes, the clocks and a crest crossing a seam and returning after reflection. The regular tests track active tiles through reflection and compare the reconstructed frames and probe arrivals against the dense solver on both scored grids. After `npm run test:ocean`, run `.build/tile-tests --ignored` to compare all-fine output to every reference frame on both scored grids.

## How to score a run

[The driver](../tools/adaptive.mjs) runs 432 ticks at radius 4 and gravity 16. The 512² drop is centered. The 1,024² drop is offset by 8 toward the right wall. The full grids have fixed final hashes. Keep the original timestep, forcing and reference paths.

| Check | Target on both grids |
| --- | --- |
| Sum of all heights | Exactly zero on every tick |
| Sum of absolute differences divided by sum of absolute reference heights | At most 2% at ticks 144, 180, 240, 336 and 432 |
| Largest absolute difference at any cell | At most 0.10 scene units at each checkpoint |
| First height above 0.10 at a probe 12 units right of impact | Within one tick of the reference |
| p95 time per tick | At most 60% of the full grid on the same machine |
| Peak solver storage | At most 75% of the full grid |

The clocks include copying or reconstructing the entire frame. They exclude rendering and validation. The first 90 ticks warm up both solvers. The driver switches their timing order each tick. Count all WebAssembly memory and any extra solver buffers. Exclude the equal output arrays owned by the driver. Report any temporary allocations or GPU memory separately. These numbers measure solver storage, not full process RAM.

On an Apple M5 Pro with Node 22.23.1, the median of three p95 readings on the 1,024² run was 24.92 ms for the full grid and 3.81 ms for the half-resolution starter. The starter used 5.31 MiB versus 17.31 MiB. Both waves reached the probe at tick 232. The worst relative error was 4.30%. Include three JSON reports, a profile and a new impact offset with your patch.

## Adaptive results on Linux

The [first](adaptive/adaptive-1.json), [second](adaptive/adaptive-2.json) and [third](adaptive/adaptive-3.json) reports include each tick's active cell count and the extra drop at x = −7.25. Each run used `node tools/adaptive.mjs --strict --extra` with Node 22.24.0 on the same Intel Xeon Platinum 8581C at 2.10 GHz, x86-64 Ubuntu 24.04.5. The reports record the digest of the measured binary. Times below are the medians of the three p95 measurements in milliseconds. Storage includes the full WebAssembly allocation. There is no GPU solver storage.

| Grid and x | Dense p95 | Adaptive p95 | Dense MiB | Adaptive MiB | Worst relative L1 | Largest error | Arrival tick for both |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 512², 0 | 9.65 | 4.37 | 5.31 | 3.38 | 0.448% | 0.02021 | 233 |
| 1,024², +8 | 74.49 | 31.12 | 17.31 | 9.38 | 0.537% | 0.01880 | 232 |
| 1,024², −7.25 | 75.21 | 31.76 | 17.31 | 9.38 | 0.560% | 0.02869 | 233 |

The starter on the same machine reached 7.11% and 4.30% relative error on the two scored grids. At tick 180, its central sample missed by 0.35 scene units. With adaptive tiles the two profiles coincide at the resolution of the plot.

![Adaptive and dense heights agree along the 64 central samples of row 256 at tick 180.](adaptive/adaptive-profile.svg)
