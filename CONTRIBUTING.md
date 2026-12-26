# Contributing to Gossamer

The [original experiments](README.md#run-the-experiments) are now on `main`. Start from the latest `main` for a new test, scene or optimization. If you pick up an open draft, check the discussion and follow its branch instructions.

## Your first change

[Fork Gossamer](https://github.com/ethaenall/gossamer/fork), clone your fork and make a branch. You can try the comparison tool with Node 22.12+ alone.

```sh
git switch -c work/scale-report
node --test tests/compare-scale.test.mjs
node tools/compare-scale.mjs --markdown docs/ocean-scale.json docs/ocean-scale.json
```

Comparing the file to itself should give zero change at every size. To report an optimization, compare two runs with matching settings on the same machine. Open your PR against `ethaenall/gossamer` and include the commands you ran.

## AI use

AI-assisted contributions are welcome. In your PR description, give the **model and version**, the **reasoning effort** you selected and what the model helped with. One line per model is enough.

> GPT-5.4 · High · Helped write a test for two drops leaving the same wave crest.

Use `Auto` if your tool chose a model or setting automatically. Write `not shown` for anything it hides. If you didn't use AI, write `None`. Keep prompts and chat logs private.

## Run the simulations

Follow [Build from source](README.md#build-from-source). The first setup downloads a pinned Open Rattle checkout and builds AnTT locally. On later runs, `npm run dev` rebuilds both WebAssembly modules. Open the address printed by Vite for Catch the Spill, or add `/moonfall.html` for Moonfall.

| Area | Files to start with | Check |
| --- | --- | --- |
| Moonfall | [Wave tank](ocean/sea.rt), [sweep](rattle/ocean/src/lib.rt), [controls](ocean/moon.js), [renderer](ocean/view.js) | `npm run test:ocean` |
| Catch the Spill | [World](solver/world.rt), [contacts](solver/contact.rt), [inspector](src/contact.js) | `npm test` |
| Open Rattle | [Contact](proofs/Contact.antt), [Ocean](proofs/Ocean.antt), [contracts](rattle/src/main.rt), [ocean sweep](rattle/ocean/src/lib.rt) | `npm run proof` and [the Bazel build](docs/solver.md#bazel-on-x86-64-linux) |
| Performance | [Scale experiment](tools/scale.mjs), [build and memory](tools/profile.mjs) | `npm run scale` or `npm run profile` |

Run `npm run check` for the proofs, simulation tests and both offline builds. It also checks that AnTT rejects deliberately broken contact, ocean, tile and spray rules. The Rattle sweep contract requires the separate Linux Bazel check linked above. The browser tests are separate. With Chrome installed, run `npm run browser:moon` or `npm run browser` for desktop and touch emulation. For a draft created before these combined checks, follow the commands in its description.

## What helps a reviewer

- **UI** — Include the steps you tried, a desktop capture and a phone layout. Identify emulation or a physical device.
- **Physics** — Give the scene settings and a repeatable test. A zero volume residual can still hide a wave in the wrong place.
- **Performance** — Keep a copy of the baseline JSON before rerunning. Use the same machine, grid, timestep and inputs. Separate render FPS from solver ticks per second.
- **Proofs** — State what the checker establishes and what relies on runtime tests. Show a counterexample when practical.

Keep your diff focused. The offline ZIPs, benchmark snapshots and README recordings are release artifacts. Leave them for the release build unless you’re working on those files. Check screenshots and logs for personal information before posting.
