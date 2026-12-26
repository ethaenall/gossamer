# Inside Catch the Spill

[Download the offline demo](https://github.com/ethaenall/gossamer/raw/refs/heads/main/docs/Gossamer.zip) · [Back to Gossamer](../README.md)

## One time step

The [solver](../solver/world.rt) advances all three materials at 120 Hz. Water enters in rings around a central particle, seven particles every four ticks. Starting them a particle diameter apart keeps the source from injecting a burst of energy. Each tick has four parts.

1. Advance the particles under gravity. Move the nozzle, pins, and comb toward the current input.
2. Constrain the sheet along its weave and diagonals. Constrain each strand along its length and across short bends.
3. Look for nearby points in a uniform 3D grid. Insert each point after querying its neighbors so each pair enters the contact list once.
4. Alternate link and contact projections. Both sides of a contact move according to their inverse masses. A fixed support takes the reaction at a pin. The displacement left at the end of the step determines velocity for the next one.

Water uses short-range repulsion, cohesion, and tangential drag. The [surface shader](../src/water.js) smooths particle depths in screen space, then uses the surface normal to refract the scene and reflect the studio lights. Twelve simulated guides drive 96 visible fibers. The cloth’s texture stays attached to its rest coordinates.

This is a small position-based model. The sheet has no self-collision. It approximates liquid behavior without solving an incompressible pressure field. Wetness darkens the fabric. There is no absorption model. The simulation removes drops that fall below the scene or leave its bounds. At 1,200 active drops it recycles slots. The stats panel counts these separately.

## When a drop crosses a moving face

The point constraints can miss a drop passing through the middle of a stretched
triangle. [The grid search](../solver/world.rt) covers both halves of each cloth
square from the old positions to the end of the link and point projections. A drop is stored at
its predicted end, so the search extends the swept box by the radius (0.062)
and the farthest a drop moved along each axis. A second box test checks that
particular drop's path.

[The contact test](../solver/contact.rt) follows straight paths over that tick.
In the drop's frame, find the closest point on the triangle. If that point is
outside the sphere, its normal gives a separating plane. Advance until the first
vertex could reach that plane at the sphere. A fast corner can make this bound
very short. The solver can also use a turning plane, checking a quadratic bound
at each vertex. If 256 advances leave time unresolved, check the radius
equations for the vertices, edge lines and plane. Split each polynomial at
its derivative roots and test the finite triangle at the candidates. This
fallback also handles a face that separates at the start and comes back.
For an initial overlap, split at the starting distance too. A short dip
below that distance can occur between two radius crossings.

Each drop keeps the first contact needing a reaction. A separating overlap
with no inward correction does not hide a later impact. Check clearance
at both the original point and the final closest point. A face can rotate
into the drop while its original contact point stays still.
When a graze needs no initial impulse, check later radius crossings on the
same triangle before attributing a final overlap to the graze. Another
corner can enter and leave the sphere before the tick ends. A face can
also pivot into the drop after sliding along an edge at exactly one
radius. When normal speed vanishes, compare the open intervals on
both sides to date the entry before comparing competing contacts.

Compare times in double precision. Times within 1e-14 ticks keep grid order.
A shallow approach amplifies distance error. For times up to 1e-8 ticks
apart, also treat them as simultaneous if either triangle is within 1e-15
scene units of the radius at the other impact time.
Project each tied contact in grid order, using the remaining gap. Even
parallel faces can move at different speeds after a simultaneous impact.
The closest point on a collapsed face comes from its edges. If several
vertices or edges coincide at impact, use the one approaching fastest.
For a coincident start with no normal motion, orient the largest normal
component toward the positive axis so both halves of a flat sheet agree.
Measure depth relative to the drop before rounding the impulse. Cancel the
inward displacement at the point of impact even if the drop has moved over
a shared edge. To correct any remaining penetration, find the closest point
again. The triangle's winding carries the incoming side through rotation,
unless the face collapses or contact is tangent to the face. When a turning
edge leaves the drop over the interior and the old normal gives no side,
push toward the nearer side of the plane.
The inverse mass of each vertex enters with the square
of its barycentric weight. The two smaller weights get integer shares rounded
toward zero. The largest gets the remainder. A pin's support takes its share.
The inspector reports the sum of all three reactions. Up to seven more
projection passes revisit the contacts together. If a drop has moved over
a shared edge, follow closer triangles for up to eight edges on each pass.
Several faces at a vertex or a collapsed triangle can have the same
distance. Explore these branches breadth first. The eight rings contain
at most 108 neighbors. Keep the original constraint until a closer face
is found. Carry winding onto an open neighbor only if the center
crossed that finite face. If the drop went around a rim instead, a
nearby wall can still push the drop away on its current side. Keep the
original constraint if the center crossed the first finite face and
finished on the wrong side. Test the triangle at roots of the moving
plane's signed volume. If the face folds, a sign change at zero area
can reverse its winding without a crossing. Track crossings on the
open intervals on either side of the collapse. Cancel a common linear
factor in the moving normal before checking the volume. This also finds
a crossing at the instant the triangle shrinks to a line. When the closest
point is inside the face but the retained winding points through it,
use the nearer side unless the center crossed the finite triangle.
The same rule applies after a collapse or when a rotating edge
passes underneath a drop that first touched the rim. A center that
crossed the triangle and one that went around its tip can have the
same position after the first correction. Record the finite crossing
before moving the drop. Retain the incoming side if the first projection
leaves the drop on the wrong side of a turning face, even when the
unsigned gap exceeds one radius. If the face collapsed during
the tick, use the side established by the crossing relative to the
reopened face. Its winding at first contact may no longer apply.
For an adjacent wall crossed after the first impact, keep both contacts
even when their closest points coincide at a vertex or the floor
projection stays in the first triangle. Check all three edges for
crossings even if the closest floor point ends on another edge. For a
same-side overlap at an exposed tip, push radially from that tip. Alternate the two
projections up to 14 times locally, keeping each side while its face
stays open. Correcting either constraint can reopen the other.
For a rotating segment, check for a center crossing using squared
distance, even when the final gap is less than a radius. Two finite
crossings restore the original side. The moving line's cross product
is quadratic, so its derivatives at two distinct roots are opposite.
Repeated observations of one root count only once. If an open face
closes at the end of the tick, remove the terminal zero of its normal
and count finite crossings on the open face. For a segment, save the
crossing direction before projecting, just as for an open face. Count each corrected
drop once, even when several passes move it.

Run `node --test tests/swept-cloth.test.mjs` after `npm run kernel`. The regular
suite includes the stretched sheet, the nearby miss and a seeded comparison
with the [independent reference](../tools/swept-cloth.mjs). The test checks
the hit time, weights and normal. The search uses floating-point tolerances.
Very close grazes can be sensitive to rounding.

A drop can meet a second face after its first impact, or be pushed into
one. Sweep each corrected path again, up to five more times, and keep the
drop clear of every face it has met. Later contacts only keep the drop
clear where it ends, since its straight path can pass beside a rim. A
tightly folded sheet can still have unresolved contacts after the last
pass. Of 775,991 drops that met a random fold, two ended behind a face
and 300 ended more than 0.001 inside the radius.

## Measurements

The recorded profile, timings and controlled pours below describe the earlier release before swept cloth contacts. Run the commands below to measure the current build.

Run `npm run profile` to repeat the benchmark. It builds the standalone demo three times, checks that the files are identical and opens it offline in three fresh Chrome processes. This command needs Google Chrome and macOS or Linux with `ps`. Each report stays in `.build/profiles/` with a timestamp. Run `npm run card` to turn the latest report into a shareable PNG.

[Share the benchmark image](art/performance.png) · [Inspect all three runs and the build hash](profile.json)

### How much memory does it use?

| Measurement | Result |
| --- | ---: |
| Solver’s WebAssembly buffer | 3.38 MiB |
| Chrome with a blank tab, median | 628.31 MiB |
| Chrome running Gossamer, highest sample | 742.84 MiB |
| Build tools, highest sample | 344.88 MiB |

The solver buffer is the size of WebAssembly’s linear memory. The browser totals include Chrome’s renderer, GPU process and other helpers. These figures overlap. Do not add them together.

The monitor samples resident memory for each process in the dedicated Chrome or build process tree. It waits 100 ms between Chrome polls and 20 ms between build polls. Brief peaks can fall between samples, and multiple processes can count the same shared page. Each blank-tab baseline uses the median of five readings before navigation.

### How fast does it start?

| Trial | Build | First moving frame | Peak Chrome RSS | Physics updates/s |
| --- | ---: | ---: | ---: | ---: |
| 1 | 2.08 s | 244 ms | 742.84 MiB | 120 |
| 2 | 2.28 s | 231 ms | 740.83 MiB | 120 |
| 3 | 2.66 s | 240 ms | 736.30 MiB | 120 |

The build clock starts when Node launches the production build and ends when the standalone HTML is ready. Each run checks AnTT from source, generates the rules, recompiles the solver and bundles the web app. Installed dependencies and warm OS caches are allowed. Toolchain installation, dependency downloads, the independent native contract check and ZIP compression are separate. `npm run build` also prints each stage and writes `.build/build.json`.

First motion runs from local file navigation to submission of the first draw with new simulation steps after initialization. It excludes launching Chrome, downloading the ZIP and display latency. The live panel's **First scene** shows the earlier initial draw. **Save stats** downloads the current timing window, both startup markers, inputs and scene counts as JSON. With reduced motion enabled, first motion waits for Play.

### How well does it run?

In the [profile](../tools/profile.mjs), each 1280 × 800 run pours for eight simulated seconds, lifts the corner, pulls the hair out of the water and releases it. The last three seconds supply the frame and update rates. The [separate control test](../tools/browser.mjs) exercises actual pointer, keyboard and touch controls and verifies the exported stats. Both used headless Chrome 159.0.8154.113 and Metal on an Apple M5 Pro with 1,200 water particles, 1,073 cloth vertices and 12 hair guides of 41 points each.

| Layout | Render buffer | Frames/s | Median frame | p95 frame | Mean physics/frame |
| --- | --- | ---: | ---: | ---: | ---: |
| Desktop | 1280 × 800 | 60.0 | 16.7 ms | 16.8 ms | 2.79 ms |
| Emulated touch, 390 × 844 | 702 × 1519 | 60.0 | 16.7 ms | 16.7 ms | 2.75 ms |

Each row covers the last 181 frame intervals of the control test. The solver ran about two physics steps per displayed frame. The touch run used the same Mac GPU. Physical phone performance is unmeasured.

For a separate CPU measurement, `npm run bench` timed two simulation steps plus the position copy, excluding rendering. In Node v22.23.1 on the same Mac, 600 samples after 300 warm-up steps took **3.47 ms median and 7.89 ms p95**.

### Controlled pours

`npm test` starts each case with the same seed and 135 settling ticks. The nozzle stays fixed for 672 ticks (5.6 seconds), emitting 1,176 particles. The controlled inputs change at tick 192. None of these runs recycled particles.

| Input | Particles out of bounds | Mean water x below y = 0.6 | Water–hair contacts |
| --- | ---: | ---: | ---: |
| Leave the corner down | 187 | 0.449 | 11,832 |
| Lift the corner | 0 | −0.139 | 17,359 |
| Lift the corner and pull the hair | 0 | −0.101 | 1,305 |

The x coordinate is in scene units at the final tick. The water–hair column counts point pairs on the first projection of each of the final 149 ticks. The live water–cloth count also includes one per drop corrected by a swept face in that tick. The change in x measures the water's response to the hair. With the corner up, the cloth’s mean height was −0.068 with water and −0.028 dry. Counts only include drops that crossed the simulation bounds by the cutoff. Some drops were still in flight.

## Verification

### What Open Rattle does in this build

Click **Open Rattle** to pause on a real water contact. The ring marks the midpoint at the strongest vertical normal correction in that tick. The two readings come from the solver before inverse mass scaling, in units of 2⁻²⁴. Try **Reverse one sign**. Only the comparison changes. The simulation stays frozen. Close the panel to return to the previous playback state.

**Recorded impulses** covers the last two seconds of live physics. The top track shows water and the lower track shows the cloth or hair reaction on the same scale. Positive values go up. A short stroke across the line is a measured zero. Blank ticks have no contact. The cursor starts at the largest recorded water impulse by magnitude. Drag or use the arrow keys to read another tick. The ring and **Reverse one sign** stay on the current collision. The history does not store past positions.

**Save stats** includes `contactHistory` with up to 240 rows in tick order. Each row gives the tick, the other material, both signed values and their net. Quiet ticks have `null` in all four reading fields. Pausing adds no ticks. Reset clears the recording and excludes the setup ticks.

1. [Contact.antt](../proofs/Contact.antt) defines six small expression trees and an interpreter over mathematical integers. It proves cancellation, including a drop and three rounded cloth shares, transfer, exact integer bounds, ideal mass weighting for the three moving material pairs, grid and mesh bounds, and two water accounting identities.
2. Every build runs Open Rattle’s `antt check --no-cache`. Then `antt nf` evaluates the tuple of six expressions. [The translator](../tools/laws.mjs) accepts only the listed constructors and checks every output body against [the contracted Rattle implementation](../rattle/src/main.rt). The six functions in `.build/verification/rules.rt` go into both the browser solver and the native replay.
3. The [Rattle crate](../rattle/) separately states the preconditions and results on machine integers. [Its proofs](../rattle/proofs/Lib.antt) answer 45 compiler obligations, including intermediate overflow, casts, caller preconditions and return values. The native example combines one impulse exchange, the last legal indices and a full water pool. Its exit status must be zero.
4. The [ocean crate](../rattle/ocean/) holds the loop over all faces of the wave tank with its contract. The builds compile the same file with the contract lines removed. A library alone gets no verdict from Rattle, so [a small program](../rattle/tank/src/main.rt) sweeps a 2 by 2 tank and relies on that contract. [What it proves](ocean.md#what-is-proved-about-the-sweep) lists the limits.

The standalone AnTT check admitted 29 declarations with zero rejections or holes. That count includes definitions. Its trusted base includes AnTT and the native natural-number extension. The normalizer can reuse a local cache. The browser also trusts the translator, Rust compiler and WebAssembly engine. The float integrator, detection, quantization, caller behavior and display remain outside these proofs. The ledger checks the actual count at runtime.

### Run the checks

Start in the Gossamer root with Git, Node 22.12+, rustup and a native toolchain installed.

```sh
rustup target add wasm32-unknown-unknown
npm ci
npm run setup:proof
npm run proof
npm test
```

Setup fetches [the pinned Open Rattle source](https://github.com/openrattleorg/rattle/tree/b6352c5a055c1876b436618c859d4ed9afc05c61/antt) and builds AnTT in `.build/` with nightly-2026-08-15. For an existing build, set `OPENRATTLE` to its checkout root and `ANTT` to the absolute checker path. The proof command also verifies that a reversed reaction, a missing cloth share, grid stride 49 and missed recycling each fail their corresponding theorem.

Three more checks break the ocean model. One lets a face reach a cell past the tank, one pushes at both cells and one computes the push and pull from different inputs. In each case AnTT must give a counterexample at the induction step of `conserved`.

### Bazel on x86-64 Linux

Run these commands from the Gossamer root after the proof setup above. Set `RATTLE_SOURCE` to the absolute path of a [built Open Rattle checkout](https://github.com/openrattleorg/rattle/tree/23f51cad19b15dcdd2945e4dd970b7e03238c72c/rattle#building-from-source) containing `rattle/build/rattle`. Leave `OPENRATTLE` and `ANTT` unset to keep using the pinned checker. The [external module](../rattle/MODULE.bazel) uses the compiler in `RATTLE_SOURCE`.

```sh
export RATTLE_SOURCE=/absolute/path/to/openrattle
(
  cd rattle &&
  bazel build --override_module=rattle="$RATTLE_SOURCE/rattle" //:spill //tank &&
  bazel-bin/spill &&
  bazel-bin/tank/tank
)
```

This was tested on Ubuntu 24.04 x86-64 with Open Rattle 23f51ca and Bazel 9.3.1. The build ran the contracts, theorem, typing and verdict steps for the crate and `core`. The same 45 answers in [Lib.antt](../rattle/proofs/Lib.antt) discharged the compiler's obligations, and `bazel-bin/spill` exited with zero. Removing a field from Lib.antt or adding an unknown one fails the theorem step, so the count matches the macOS driver. A cold build took about ten minutes. `//tank` also checks the [ocean crate](../rattle/ocean/) and passed the same steps on the same versions. With `--jobs=2` on 4 vCPUs the whole build took about 22 minutes, nearly all of it for `core`.

### Native replay on x86-64 Linux

Keep `RATTLE_SOURCE` set as above and run both replays from the Gossamer root. If you have both compiler layouts, the replay scripts look for `build/rattle` before `rattle/build/rattle`. The Bazel build checks the contracted crate on Linux. `npm run contracts` uses the macOS driver.

```sh
npm run kernel
RATTLE_TARGET=x86_64-linux node tools/native.mjs
RATTLE_TARGET=x86_64-linux npm run native:ocean
```

With Open Rattle 23f51ca, native Rattle, native Rust and WebAssembly agreed on 1,022 emitted drops, one spill and checksum `1345620686669035751`, the same as on Apple Silicon. All 36,864 ocean cells matched after 240 ticks.

### Native replay on Apple Silicon

Set `RATTLE_SOURCE` to a built [xymoxy/rattle checkout](https://github.com/xymoxy/rattle/tree/0f74a55966aeb0c240383eca8dea049dc22af361) and `PYTHON` to Python 3.10 or newer. This separate macOS port runs `npm run contracts` through the compiler’s theorem and verdict passes on the small crate. The native checks cover the intermediate program, with the Apple Silicon backend trusted.

Run `npm run native` for the contract check followed by the [full scene replay](../tools/native.mjs). The latter uses the Rust dialect with `--no-fallback --unproved`. Native Rattle, native Rust and WebAssembly agreed on 1,022 emitted drops, one spill and checksum `1345620686669035751` over 720 ticks of packed positions and wetness or speed values. This checks one sequence.

### Repeat the browser run

`npm run browser` needs local Google Chrome with WebGL 2 and floating-point render targets. It checks the offline file, desktop input and touch emulation. Results and screenshots go in `.build/`. Run `node tools/bundle.mjs --zip` after building to refresh the download with Python 3. To refresh the README animation, run `node tools/capture.mjs` with Chrome and the WebP command-line tools installed. Each captured frame advances the live solver six ticks.
