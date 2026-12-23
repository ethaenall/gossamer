# Follow the wave with a finer grid

Solve only the parts of the tank that need fine cells. Start with the impact crater. Follow the outgoing ring across tile boundaries and through the first reflection.

![The coarse grid produces a shallower trough in the middle of the crater. The difference near the center is 0.35 scene units.](adaptive-profile.svg)

The orange line comes from the starter, which uses half the resolution in each dimension everywhere. It gets the water total right and misses the shape. The plot shows the 64 middle cells along row 256 on a 512² grid at tick 180. At the sample just right of center the two heights differ by 0.35 scene units.

## Run it

After [setup](../README.md#build-from-source), run

```sh
npm run test:ocean
node tools/adaptive.mjs
node tools/adaptive-profile.mjs
node tools/adaptive.mjs --strict
```

The two scripts write `.build/adaptive.json` and `.build/adaptive-profile.svg`. Save a baseline before rerunning them. The last command exits with an error until both scenes meet the targets. The starter misses both shape checks on each grid.

## What to change

Implement `candidate` in [ocean/refinement.js](../ocean/refinement.js). The driver gives it a kernel, grid size and impact offset. Each call to `advance(out)` moves the simulation by 1/120 second and fills the supplied signed 32-bit height grid. Report the solver's allocated bytes in `stateBytes`. The reference and its future frames stay private to the driver.

A coarse cell covers four fine cells. [The block helpers](../ocean/refinement.js) preserve their exact sum using an integer mean and a remainder from 0 to 3. They do not preserve slope or flux. Carry residuals as tiles change resolution. When a fine tile takes two substeps against one coarse neighbor, reconcile the transfers on their common edge before advancing the next coarse step.

Use the checked Open Rattle transfer rules in [sea.rt](../ocean/sea.rt). Document where the coarse and fine updates share a transfer. Add a case in which a crest crosses a tile boundary, then returns over that boundary from the other side. Show the count of active fine cells over time.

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
