# Where did the extra height come from?

On [the starter](https://github.com/ethaenall/gossamer/pull/10), a sphere released
from rest at y = 11 rebounded to 16.86 on a 128² grid. Every water total was zero.
The water felt a smooth pressure patch moving through the mean plane. The sphere
felt the volume of its chords under the moving surface. Those forces let both
sides gain energy in the same passage.

After [build setup](../README.md#build-from-source), run

```sh
npm run test:ocean
node tools/rebound.mjs --strict --energy
```

The fifth argument to `sea.reset(128, 4, 0, 16, 0.25)` opts into the experiment.
It gives the sphere's density relative to water, from 0.1 to 4. Use a radius of
at least 1. Omit the ratio for the prescribed impact used by the browser.

`--strict` checks four WebAssembly drops over 720 ticks each, including one
17.6 cells off center. Each must make a wave, dive and resurface. After the
center goes below zero it must stay within 0.05 of the release height or lower.
The tool also compares the prescribed height fields with all three hashes from
[draft #6](https://github.com/ethaenall/gossamer/pull/6).

## One potential for both forces

In [sea.rt](../ocean/sea.rt), let `h` be a column's signed water height in
scene units. For a sphere of radius `r`, a column at horizontal distance `s`
from its axis sees the same patch as in the prescribed demo.

```text
t = max(0, r² − y² − s²) / r²
P(y) = 2.2 r t²
head = h + P(y)
```

Let `w` be the length of the sphere's chord below the mean plane in this
column. The work against still-water buoyancy is `B(y)`, with `B' = −w` and
`B = 0` above the water. In units of water weight per unit height per column,
the shared potential is

```text
U = Σ [B(y) + head²/2]
∂U/∂h = head
−∂U/∂y = Σ [w + (8.8 y / r) t head]
```

The first derivative drives the face transfers. The second gives the lift.
Divide it by the density ratio times the sum of full chord lengths, then
subtract 1 for gravity and multiply by the scene's acceleration. Both kicks
use the same heights and sphere position. The sphere and water then drift
with half-step velocities. Starting from rest takes half a kick on the sphere.
The initial wave force is zero in these drops.

This keeps the demo's pressure approximation. A wave affects the force only
where the sphere intersects the mean plane. Its contribution changes sign
as the center passes through that plane and can pull the sphere down.
`sea.immersion` still measures the geometric wet fraction under the live surface.
There is no hull contact or drag on a fully submerged body.

## Reading the energy trace

`--energy` builds [a native Rust probe](../tools/rebound.rs) around the same
solver and generated rules so it can see the face fluxes. It checks the
rebound against WebAssembly at the same tick times. The trace follows the
first descent, bottom, upward crossing of the mean plane (`exit`), apex and
end of the run. The sphere can still be partly wet at the apex.

Energies are divided by the sphere's weight. Gravity contributes `y`, and
body kinetic energy uses the speed centered between kicks, `v²/(2g)`. The
other two columns use `M = density × sum of full chords`. Here `F−` and `F+`
are the face fluxes just before and after a kick, in scene units.

```text
wave    = [Σ h² + Σ F− F+ / gain] / (2 M)
coupled = [Σ B + Σ (head² − h²) / 2] / M
```

The flux product pairs the two half steps around the sampled height.
For each face, split the change in flux into the ideal pressure kick
`gain × (head[i] − head[j])`, damping `(keep − 1) F−` and the remainder
from the two rounded products. For either correction `c`, the work booked
to the interval ending here is `c F− / (2 gain M)`. The next interval
gets `c F+ / (2 gain M)`. This split follows by differencing the flux
products at consecutive samples, which share a half-step flux.

`patch work` tracks the rounding of the pressure separately. For each
column let δ be the stored patch minus the smooth patch evaluated in
double precision. The change in `head²/2` due to this rounding is the
average of the two stored heads times the change in δ. Sum over the
columns and divide by M.

`error` is the sum of the four energy terms minus the release height and
the accumulated work of damping, flux rounding and patch rounding. It
includes time stepping and body arithmetic. The probe checks a peak
absolute error below 0.02 in these scenes both before and after deducting
patch work. It halves the step on the 128² drop and checks
that the peak falls by at least half. Flux rounding can grow as the step
shrinks, so the probe reports it separately.

Finally, a sphere at rest at y = −6, density 1, must stay there in flat water
for 720 ticks. Nearby densities 0.98 and 1.02 must rise and sink at the
expected accelerations over the first second. These are numerical checks.
The Open Rattle proof covers signed transfers between columns.
