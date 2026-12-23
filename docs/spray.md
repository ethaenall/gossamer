# Make the splash part of the water budget

The current renderer throws up to 8,000 points along ballistic arcs. When a slot wraps around, the old point disappears. Give those points real water and the same trick would drain the tank.

This experiment adds a bounded pool of water packets in WebAssembly. The tests launch and land them by hand. The browser still draws the original visual spray.

## Run the handoff

After the [build setup](../README.md#build-from-source), run

```sh
npm run proof
npm run test:ocean
node tools/spray-flight.mjs
node tools/spray-flight.mjs --strict
```

The last command fails here. It launches a packet at the tallest crest after 150 ticks. Even after another 240 ticks all 1,024 units are still airborne. A contributor needs to give the packet a trajectory and find its first return to the moving water.

## What the solver guarantees today

One unit is 1/65,536 of a column's height, multiplied by the area of one cell to get volume. Compare totals within one grid size. Every tick should satisfy `sum(column changes) + airborne = 0`.

- `init_spray(n, radius, x, gravity, capacity)` enables 1 to 8,000 slots. Take the height view after initialization. Reset invalidates every outstanding ticket.
- `launch(index, units)` debits a positive crest, then returns an opaque WebAssembly i64 ticket (a BigInt in JS). A request that would overdraw the column or overwrite a live packet returns `0n` without moving water.
- `land(index, ticket)` credits the destination once. A bad destination or integer overflow leaves the packet in flight. The ticket expires on success.
- `airborne()` sums all live packet amounts, independently of the grid.

[Spray.antt](../proofs/Spray.antt) checks the signed exchange over mathematical integers and the available balance when two packets leave the same crest. With a starting height of 80, a first withdrawal of 50 leaves 30. A second withdrawal of 31 must fail. The proof command also tries the broken rule that checks both requests against 80.

[The runtime tests](../ocean/spray.test.mjs) cover slot reuse, stale tickets, overflow and individual columns after 8,000 launches and landings. The proof assumes valid amounts. It says nothing about slot ownership, hit detection or which column gets the water.

## What to build

Advance each flight on the solver clock. Record the first downward crossing of the moving surface. Split the packet between the four receiving columns with a deterministic integer remainder. Prove the split preserves the packet total in AnTT and test it at cell edges, corners and walls. Cover a rising crest that intercepts a drop before it reaches the mean surface.

Run the strict check and include a trace with takeoff position, velocity, time of contact, receiving cells and exact amounts. Check the trajectory against an independent reference. Adjust the renderer to read the simulation state so pause, replay and changing frame rate leave the ledger alone.
