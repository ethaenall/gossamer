# Contributing to Gossamer

[Pick a starter PR](https://github.com/ethaenall/gossamer/pulls?q=is%3Apr+is%3Aopen+label%3A%22help+wanted%22) and read the comments before you start. Say which part you want to take. If someone is already doing the chart, for example, you can work on the row selector in the same draft.

## Your first change

[Draft #7](https://github.com/ethaenall/gossamer/pull/7) has a comparison tool and two tests. You can work on the Markdown output with Node 22.12+ alone.

1. [Fork Gossamer](https://github.com/ethaenall/gossamer/fork), then clone **your fork**.
2. From the repo root, fetch the starter code and run its tests.

   ```sh
   git fetch https://github.com/ethaenall/gossamer.git refs/heads/drafts/scale-report
   git switch -c work/markdown-table FETCH_HEAD
   node --test tests/compare-scale.test.mjs
   node tools/compare-scale.mjs docs/ocean-scale.json docs/ocean-scale.json
   ```

3. Add the Markdown option, test it, commit, and run `git push -u origin work/markdown-table`.
4. On GitHub, choose **ethaenall/gossamer** as the base repo and **drafts/scale-report** as the base branch. Link #7 and paste your table. The diff should contain just your contribution.

Every starter PR lists its own branch and commands. For an independent change or a draft that has already merged, branch from the latest `main` and target `main`. If a draft closed without merging, check the discussion before continuing.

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

Run `npm run check` for the proofs, simulation tests and both offline builds. It also checks that AnTT rejects deliberately broken contact and ocean rules. The browser tests are separate. With Chrome installed, run `npm run browser:moon` or `npm run browser` for desktop and touch emulation. For a draft created before these combined checks, follow the commands in its description.

## What helps a reviewer

- **UI** — Include the steps you tried, a desktop capture and a phone layout. Identify emulation or a physical device.
- **Physics** — Give the scene settings and a repeatable test. A zero volume residual can still hide a wave in the wrong place.
- **Performance** — Keep a copy of the baseline JSON before rerunning. Use the same machine, grid, timestep and inputs. Separate render FPS from solver ticks per second.
- **Proofs** — State what the checker establishes and what relies on runtime tests. Show a counterexample when practical.

Keep your diff focused. The offline ZIPs, benchmark snapshots and README recordings are release artifacts. Leave them for the release build unless you’re working on those files. Check screenshots and logs for personal information before posting.
