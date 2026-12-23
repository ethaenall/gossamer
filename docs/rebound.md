# Where did the extra height come from?

Release a sphere from rest at y = 11 over still water. At a quarter of the water density it dives, surfaces and flies up to y = 16.86 on a 128² grid. All 720 water totals are exact. Something paid for that second jump.

After the [build setup](../README.md#build-from-source), run

```sh
npm run test:ocean
node tools/rebound.mjs
node tools/rebound.mjs --strict
```

The last command exits with an error on this starter. It checks the center at every tick after a dive, for three combinations of density, offset and grid size. The 0.05 tolerance is an engineering target in scene units. Passing this test alone cannot establish energy conservation.

## How to reproduce the kick

The fifth argument to `sea.reset(128, 4, 0, 16, 0.25)` opts into the experiment. It gives the ratio of sphere density to water density, from 0.1 to 4. Use a radius of at least 1. Omit the ratio to replay the original impact. The browser controls still use the original path.

In [sea.rt](../ocean/sea.rt), `immersion` samples vertical chords of the sphere and clips them to the water height in each column. The solver divides the submerged volume by the sampled sphere volume, then multiplies by gravity and divides by the density ratio. The resulting upward acceleration changes the sphere's next position. Gravity follows the original analytic curve.

The water still sees the old moving pressure patch, computed from the height of the sphere above the **mean** surface. The upward force samples the **moving** surface. These two calculations have no common work budget. Open Rattle checks the signed height transfers between columns. The body force sits outside that proof.

## What to change

Derive the force on the body and the work done on the wave from one coupling rule. Account for gravity, damping and rounding separately. Include a trace of the energy terms during entry and exit, and show that changing the size of a substep improves or bounds the error. Keep the live-surface and density tests. A height clamp, a scripted bounce or damping tuned independently for each test would hide the issue.

Make all three strict cases pass and add an off-center case of your own. Include a control with the water at rest and a fully submerged sphere at density ratio 1. In the deep-water approximation, buoyancy should balance gravity there. Compare the original prescribed replay before and after.
