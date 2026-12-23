# Follow one drop back into the tank

Build this branch with `npm run build:moon` and open `dist/Moonfall.html`.
Pause as the ring spreads. Select **Open Rattle** and compare **Surface change**
with **Airborne water**. A negative surface sum is water in flight. Adding the two
gives **Total change**, which should stay at zero. The JSON snapshot includes both
numbers, the total and the live packet count.

After [build setup](../README.md#build-from-source), run

```sh
npm run proof
npm run test:ocean
node tools/spray-flight.mjs --strict
rustc --edition=2021 --test ocean/browser.rs -o .build/spray-test
.build/spray-test
```

The trace takes 1,024 units from the tallest crest at tick 150 on each of three grids.
One unit raises one column by 1/65,536 of a scene unit. Multiply by the cell area
for volume. Compare totals within the same grid size.

## From crest to contact

The browser samples crests on the 120 Hz solver clock. Each successful launch
takes 64 units. The draw call only reads live positions. A long flight can outlast
the six-second scene and still counts at the final frame.

A packet starts at the column center at its height just before withdrawal.
Its vertical velocity is the last substep's net inflow divided by the step length,
in scene units per second. On each horizontal axis the mean of the two face fluxes
gives the outgoing speed after multiplying by cell width and dividing by the step
length and the assumed water depth. The depth is wave speed squared over gravity.

[The solver](../ocean/spray.rt) evaluates a ballistic arc from the launch record
and reflects it at the walls. Within each wave substep the four face flows
give the change in each column. Interpolate those heights linearly in time
and bilinearly in space. Split the arc wherever it passes a column center
on either axis. Within one piece the two horizontal coordinates are linear,
so the gap between the packet and the moving water is at most cubic.

Keep contact time in wave steps through the deposit, including retries.
For interpolation, split each displacement into whole cells and a remainder
before dividing by the cell width. This keeps a flight of 8.7 cells from
losing precision by subtracting 8 from its rounded length. At a column
center, divide the remaining distance by the horizontal speed. Keep
the rounding error in that time when checking contact. A very sharp
crest can touch the arc between two representable times. Even if the
first height comparison looks decisive, use that extra precision for
any center cut with a nonzero time residual. Near the end of a step,
a rapidly receding column can otherwise appear too high.

An interpolated height cannot exceed the largest integer column.
If both ends of the remaining arc are above this limit with room for
roundoff, skip the remaining cuts. Gravity bends the path above the
chord joining the two heights. For many fast flights, compute tighter
bounds once before any credits. The largest frozen head bounds all
starting heights because pressure is nonnegative. The largest final
height bounds the other end. Each column stays below the line joining
these bounds, as does any weighted average of the columns. Equality
still needs a contact check. A packet that clears both bounds can still
land if another packet raises the surface at the end of the step.

A remote crest can prevent this shortcut for a whole stack of drops.
For repeated fast paths, bound only the columns along that path. Split
the horizontal travel into slices of at most eight cells. From a slice
midpoint each coordinate can move at most four cells, even after
reflection. Include six columns on either side of the midpoint patch’s
first column to cover interpolation and rounding. Reuse these maxima
only with the same source, birth step and horizontal velocity, and
discard them before any credits.

The solver checks the endpoints and any interior minimum, then bisects the
first descending interval that goes from dry to wet. Starting at the preceding
dry maximum, if present, keeps an earlier graze out of that search.
If a dip stays within the zero tolerance through a column boundary,
retain its unrounded entry time until the packet emerges or a later
sample confirms immersion. A positive gap separates two dips even
when it is smaller than the tolerance. At a nonbinary center cut the
compensated time can still leave an error of order epsilon squared.
Treat a residual within that smaller bound as a tie. A later touch from
below must not move the first return to the next column.
If the packet follows the surface for a whole patch, the cubic is
zero at both ends and two interior points. Keep the first contact
through that patch. A subsequent dry separation cancels it. If the
packet stays on the surface to the step boundary, credit the first touch.
When the gap and its first two derivatives vanish together, a small error in
height can move the crossing enough to change which cells receive water.
For that case the solver reconstructs the cubic from four interior samples,
carrying the rounding errors, and uses the repeated root directly.
A repeated root at a column center belongs to the patch that starts
there when the new patch immediately sends the packet under water.
A touch that remains dry on both sides within a substep lets the drop keep flying. Contact from above
exactly at a substep boundary counts on that step. This catches a rising crest even
if the packet would be clear again by the end of the substep. All packets
see the same wave before any credits are applied. If those credits reach
another packet, that packet lands at the same substep boundary. Check
the lowest clearances first to return a stack from one column in one pass.
Credits at different positions may take further passes. After two passes
with at least 128 survivors, keep a waiting list by patch. A credit
can affect another 2×2 patch one column away, or two after correcting
a rounded index at a center. Recheck nearby packets in the same pass
and gap order as a full scan. If a packet already had its turn, it waits
until the next pass. The lists and queue fit in the original packet limit
because each waiting packet can only be in one place at a time.

The contact time is an estimate for this interpolated surface. Opposing
slopes can nearly cancel. At endpoints and minima the solver treats a
gap within 16 double-precision epsilons of the scale of the terms as zero.
The solver recomputes uncertain signs with the rounding errors of sums
and products carried along. Long flights amplify the error in the two
cell fractions. The total distance before reflection determines when to
recompute a sign. The corrected remainder and cell index move together
at a boundary. For the zero tolerance, weight each column by its actual
contribution. A large credit to a column with zero weight cannot catch
a neighboring packet. Fit the cubic and bisect with the unrounded gap.
Applying the tolerance before fitting can erase a wet interval when
both samples are close to zero and the minimum lies between them.
The bound itself varies along the path. A receding column can make it
shrink so quickly that the lowest point looks like a graze but a later
sample is clearly wet. In that case check the minimum of the gap plus
its bound. This is another cubic on the patch. Use a wet sample from
that check to bracket the first crossing of the original gap. An
interior dip entirely inside the tolerance counts as a graze. Use the
unrounded peak to separate it from any subsequent descent.

The model tracks water volume. It does not transfer the packet's momentum back into
the flow. If the next wave step would overflow an integer column, both
sides of that face transfer use the same reduced amount. The stored flux
records what actually moved.

## Which columns get the water?

Clamp the contact to the outer column centers and round the two fractions of a
cell to the nearest 1/256. Let `x` and `z` be these fractions as integers from 0
to 256. For a packet of `q` units, define

```text
share(q, w) = floor((q × w + 128) / 256)
south = share(q, z)              north = q − south
SE = share(south, x)            SW = south − SE
NE = share(north, x)            NW = north − NE
```

For example, at the middle of a square, five units give three to the south row
and two to the north. The four credits in NW, NE, SW, SE order are 1, 1, 1, 2.
Ties favor the higher coordinate. Apply the following rounding only when
crediting water. On each axis, take the larger of the grid
width and the distance traveled before folding the path at the walls, in cells.
Multiply that length by four times double-precision machine epsilon. Within
this tolerance of a 1/512 grid point, take that point to avoid losing a tie
or a column center to rounding. At a wall the two columns away from the wall
get zero. At a corner one column gets everything.

[Spray.antt](../proofs/Spray.antt) proves over integers that the four credits sum
to the packet, that valid shares are nonnegative and that the opposite shares
vanish at each edge. It also checks launch and return accounting and competing
withdrawals. The proof command tries dropping the southeast credit and spending
the original crest twice. Both must fail. The coordinate conversion, agreement
of Rust with the model and ownership of tickets are checked separately.

## Checking the flight

[The trace](../tools/spray-flight.mjs) debits a second tank by hand and never
launches a packet there. It reconstructs the four face flows at the crest from
the second tank's heights and the moving pressure footprint. It checks their
net inflow against each substep's height change and compares all three launch
velocities exactly. It then follows the reconstructed arc in JavaScript
against the second tank's heights. The reference bounds the highest water
in each swept rectangle before subdividing it in time, with the earlier
half first. These three paths stay inside the walls. The trace compares
time, position and all columns.
Each JSON line gives the takeoff point and
velocity, the substep and frequency, the solver and reference times since
launch in seconds, the observed contact point and the observed `[cell, units]` credits.

[Runtime tests](../ocean/spray.test.mjs) cover a rising crest, walls, corners,
overflow and reusing slots. They also run the three strict flights and
the Rust tests. Those check analytic landing times, a crest
between dry samples, a crossing between 1/64-step samples, reflected ties,
walls, overflow in each column and a stack of
8,000 packets. [Frame tests](../ocean/spray-rate.test.mjs) compare
the full field and packed positions every four ticks while drawing samples every
two or four ticks. With Chrome installed, `npm run browser:moon` checks the
desktop and emulated touch layouts, including the exported ledger.

## WebAssembly interface

- `init_spray(n, radius, x, gravity, capacity)` enables 1 to 8,000 slots. Reset
  invalidates old tickets. Take the height view after initialization.
- `launch(cell, units)` returns an opaque i64 ticket (a BigInt in JavaScript).
  A bad request or full pool returns `0n` without moving water.
- `step()` advances one tick. The trace can also call `substep()` for one of
  the `ceil(n / 256)` wave steps per tick.
- `airborne()` sums the live amounts. `spray_positions()` returns a pointer to
  `spray_count()` packed xyz triples of f32 values. Read them before the next
  call or reset. `takeoff(ticket, axis)` reads one live velocity component.
- `landing(ticket, field)` reports x, y, z or seconds since launch (fields 0 to 3)
  after a successful automatic landing. Reusing the slot clears this record.
- `land(cell, ticket)` manually returns a packet once. An invalid destination
  or overflow leaves it live. A manual credit can intercept another packet
  that has already flown. Newly issued tickets can still be returned manually
  in any order before time advances. An automatic landing checks all four sums before
  writing any of them and retries the same contact point on overflow.
