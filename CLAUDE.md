**This file is the agents' manual:** workflow rules, test commands and the traps the Claude Code sessions developing
this repository keep hitting. For people: [README](README.md), [CONTRIBUTING.md](CONTRIBUTING.md) (incl. § *Paths
outside this repository*) and the [glossary](docs/GLOSSARY.md).

# Quick Reference

## Prerequisites
```
source .venv/bin/activate
```

## Common Commands
| Task | Command |
|------|---------|
| Seed generation | `python Generate.py --weights_file_path "Templates/[GameName].yaml" --multi 1 --seed 1` |
| World generation | `python -m world_generator path/to/rules.json` |
| Test single game | `python scripts/test/test-all-templates.py --include-list "[GameName].yaml"` |
| Spoiler test only | `npm test -- --mode=test-spoilers --game=[gamename] --seed=1` |
| Regression test | `npm test -- --mode=test-regression` |
| Check if dev server is running | `ss -ltn \| grep ":8000"` (or `pgrep -af "[h]ttp.server"` — note the brackets) |
| Start dev server | `python scripts/serve-nocache.py 8000` — only if none is running (the maintainer usually keeps one up; a duplicate fails to bind or strands a process); no stale cached merge halves |
| Test against ANOTHER server (a worktree) | `npm test -- --port=8123 …` or `TEST_PORT=8123` — one variable moves the page URL, Playwright's probe, the health check and the Python drivers (`scripts/test/testServer.js` / `test_utils.test_port()`); no port is hardcoded in the harness |
| Test the BUNDLED boot (what a deployed site serves) | `npm test -- --bundled …` — runs `npm run build` first (under the box lock; `--no-build` reuses `frontend/dist/bundle.js`) and drives `?bundled=true` instead of the ES modules. The results JSON is stamped `flavour`; `compare-runs.js` refuses to diff a bundled run against an unbundled one. Detail: `docs/json/developer/guides/testing-pipeline.md` § *The bundled boot* |
| `npm test` TAKES THE BOX LOCK | `scripts/test/run-tests.js` takes `~/.cache/seedling-box/lock.json` (kind `browser`, name `npm test <mode>[ batch=][ test=]`) before Playwright starts. A held box → it refuses by name, exit 1; `npm test -- --wait-for-box=<sec> …` queues instead. Under a holder that exported its token it passes through. The results JSON records `frozen` (the head it ran at) and `treeMoved`; `compare-runs.js` warns on a moved tree |
| Refuse commits under a FOREIGN box lock | `git config --worktree core.hooksPath scripts/git-hooks` in each clone/worktree (⚠ `--worktree`: plain `git config` in a worktree writes the SHARED config and installs it on every tree). The pre-commit hook refuses when a live lock names THIS tree and you are not its holder; a lock on another tree does not refuse. Override: `BOX_LOCK_COMMIT_ANYWAY=1 git commit …` |
| Personal info in ADDED lines (the same tracked hooks) | `pre-commit` REFUSES a commit whose own added lines hold personal info, and `pre-push` a push that adds any; `pre-merge-commit` only warns. Fix: follow what the refusal prints, then commit or push again. **A member branch is checked and cleaned BEFORE its tip is frozen: never on the train, never by an override.** A push counts every line not on main yet, also one another branch of the fork already has (a cloud branch). Each tree refuses pushes only once it has merged this change. Lines that came in from the other side of a conflicted merge, cherry-pick or revert are not counted. In GENERATED lines it only warns: clean the source and regenerate. Override for one command: `PERSONAL_INFO_GUARD=warn git …` (or `off`); say in the report that you used it. Silent where the guard is not installed (CI, cloud) |
| New worktree for a slice | `scripts/dev/new-worktree.sh <name> [<base>=origin/main]` (`--dry-run`, `--with-wasm`, `--help`) — worktree + branch, submodules except the wasm builds, submodule identity, `npm ci`, the hook, then step 6: the getting-started guide's steps 3–4 in the worktree (`Players/Templates` + a `minimal-spoilers` `host.yaml` — the recipe the committed presets were generated under, so a regenerated preset matches them — so the `Generate.py` gates run there) with the primary's venv ACTIVATED, not copied; prints a dev-server command and `npm test -- --port=<port>` on a free port (serve with `python scripts/serve-nocache.py <port>`, not the printed plain `http.server`). Creation only |
| Remove worktrees/branches | `scripts/dev/remove-worktree.py <manifest>` — dry run only, from an approved manifest (schema in its docstring). ⛔ Sessions never run `--go`; the maintainer types it. `new-worktree.sh` stays creation-only |
| Stop dev server | `ss -ltnp \| grep ":8000"` → read `pid=NNN` → `kill NNN`. ⛔ NOT `pkill` in any form: a PreToolUse hook refuses every pattern kill, brackets or no brackets |

## Important Gotchas
- **The primary checkout LAGS origin/main** (worktree pushes never fast-forward it). Before saying a file or commit is or is not on main: `git fetch`, then `git merge-base --is-ancestor <sha> origin/main` and `git show origin/main:<path>`. Tell subagents the same.
- **Path in Generate.py**: Use `"Templates/[GameName].yaml"` NOT `"Players/Templates/[GameName].yaml"` - the latter will fail
- **Name formats differ**: Template files use title case with spaces (`A Link to the Past.yaml`), but preset directories use lowercase identifiers (`alttp`)
- **Don't modify**: Original Archipelago code files or original world files in `worlds/`
- **⛔ NO PERSONAL INFO IN TRACKED FILES** (⚖ the maintainer 2026-12-12). Write "the maintainer", never the maintainer's first name, in code, comments, docs, test titles, JSON data and commit messages; a ruling citation reads `⚖ the maintainer <date>`. Paths are repo-relative or `~/…`, never an absolute home path (`/home/<user>`, `C:\Users\<user>`, `/mnt/c/Users/<user>`). A guard outside the repo checks this on the maintainer's laptop (path: CONTRIBUTING.md § *Paths outside this repository*); cloud sessions cannot run it, so for them this rule is the only check (their branches are cleaned when they are merged). The guard's patterns never enter the repo.
- **⛔ No tracked file names a path in the gitignored plans/briefs tree** (guard: `scripts/test/no*References.test.js`) — not a comment citation, doc link or tool default (⚖ 2026-10-04); cite the slice name or a tracked doc; scratch output goes to `.cache/`.
- **How work lands — slices in worktrees, main by train only.** A slice works on its own branch in its own worktree (`scripts/dev/new-worktree.sh`, above); there are no PRs. Commit each completed step separately and push the BRANCH. `main` moves only by combined landing train (`js-land/…` gated in CI, then `train: <slice> <sha>`), run by the landing-queue owner (the newest `seedling-js-planning-N` in `ListAgents`): send it a slot request with the CI run ids AT the exact tip SHA; never push `main` yourself. A push to `main` also deploys GitHub Pages (`deploy-gh-pages.yml`). The primary tree has at most ONE owner session.
- **PUSH BY DEFAULT** (user ruling 2026-07-19; this retired the older "only push when asked" rule, which this file carried until 2026-09-04). Push without asking once **all** of these hold: the gate battery for that work is green; it is a branch on a fork we own; nothing downstream consumes it yet (no gitlink pinning it, no open PR built on it, nobody else's work based on it); and the push triggers no deploy/release/publish. ⛑ The property that makes a push recoverable is that **nothing downstream has consumed it yet** — evaluate that per push rather than asking every time. ⚠ GitHub matches `on.push.paths` over the first 300 changed files only: a bigger push (bulk move/delete, big merge) can start NO JavaScript Unit Tests run, with no red. List the runs at the SHA; dispatch `unittests_frontend.yml` by hand if one is missing.
  - **GITLINK BUMPS JOIN PUSH BY DEFAULT** (user ruling 2026-09-13: *"I don't remember encountering a situation where I don't want the gitlink bump"* → *"I agree. Please make that update."*). Bump the outer pointer without asking once **both** mechanical preconditions hold and are MEASURED: (1) the submodule commit is an ancestor of the submodule remote's default branch (`git -C <path> fetch && git -C <path> merge-base --is-ancestor <sha> origin/<default>`) — a dangling gitlink breaks every clone and CI checkout; (2) the submodule push itself met the push-by-default tests above. The bump commit names what moved and why. **ONE standing exception, still ASK FIRST: `frontend/modules/flashPanel/wasm`** (the Seedling binaries; its pointer is pinned by the headless CI gate, so a bump there is a pins re-record, not a pointer move).
  - **STILL ASK FIRST for:** a force-push or any history rewrite; the wasm-submodule gitlink bump (above); a **deploy-triggering branch** (concretely, omsi-loops `static.yml` deploys to GitHub Pages on push to `dmchurch`); and the **first publication of anything that might not be meant to be public** — these repos are public, so DISCLOSURE is the non-undoable part: a force-push drops the ref, but the commit stays reachable by SHA and may be cached, forked or indexed.
  - ⚠ **A clean tree does not mean you are done:** the record is WRITTEN, committed and pushed (a docs-only branch commit is exactly the push-by-default case) — `git status -sb` clean **and** no `[ahead N]`.
- **⛔ Stage by PATH.** Never `git add -A <dir>` or `git commit -a` after a merge: they stage the worktree's OLD submodule checkouts over main's newer gitlinks, silently. Run `git submodule update` right after a merge; before every push, `git diff --raw origin/main HEAD | grep 160000` must be empty unless you meant a bump.
- **⛔ `git stash` is ONE list for every worktree.** On a clean tree `git stash` saves nothing and the next `git stash pop` applies ANOTHER session's stash. Never stash in a worktree; for an A/B use a throwaway `git worktree add --detach <scratch> <sha>` (also the way to cold-verify someone else's branch — never `git checkout` in their worktree).
- **Seed 1 always produces**: `AP_14089154938208861744`
- **`pgrep -f` MATCHES ITS OWN SHELL — a finished job reads as still running.** Commands run wrapped in `/bin/bash -c '... eval "<your command>" ...'`, so every pattern you type is in the wrapper's own cmdline: `pgrep -f "foo"` hits even when nothing called `foo` exists. It never says "done" when a job is live; it says "running" forever after it finished.
  - **IN A WAIT LOOP, DO NOT USE `pgrep` AT ALL.** Capture the PID at launch (`nohup cmd & echo $!`) and poll `kill -0 <pid>`.
  - **Anywhere else, bracket EVERY pattern on the line** — `[h]ttp.server`, not `http.server`. One unbracketed pattern anywhere (even a second `pgrep` of a different name) re-arms the trap for the whole line. For a listing, `ps -eo pid,cmd | grep -v eval` and read it.
  - **⛔ `pkill`/`killall`, `xargs … kill` and any `kill` fed from a `ps`/`pgrep` harvest are REFUSED** by a `PreToolUse(Bash)` hook on the maintainer's machine (path: CONTRIBUTING.md § *Paths outside this repository*), brackets included: pattern kills SIGTERMed live Claude sessions twice. Kill a PID you can point at:
    ```bash
    p=$(ss -ltnp | grep ":8000" | grep -oE 'pid=[0-9]+' | head -1 | cut -d= -f2)
    kill "$p"                      # a literal PID: allowed, and it cannot hit a sibling
    ```
    With genuinely no PID, append `# PATTERN-KILL-OK`; if the guard fires on the word as *text* (an `echo`, a comment, a heredoc), that is a bug in the guard (its test file: same CONTRIBUTING.md §).
- **Killing a wrapper does NOT kill its children** (exit **143/144** = the wrapper died, not the job). List the strays (`pgrep -af "^sleep"`, or `ps -eo pid,ppid,cmd | awk '$2==<wrapper-pid>'`), read the PIDs off the output and `kill <pid> <pid>` (one line is fine). ⛔ Never `kill $(pgrep …)`, `pgrep … | xargs kill` or a `for p in $(pgrep …)` loop — denied, and the reason the guard exists.
- **In `rm`/`rmdir`, guard every variable (`"${S:?}"/"${p:?}"`) or use a literal path:** an unguarded variable path stops the session on a permission prompt (Claude Code's built-in check, not a classifier; ⚖ the maintainer 2026-11-09).
- **⛔ `grep`/`rg` SILENTLY SKIP NUL-bearing files — use `grep -a` / `rg -a`** (not `LC_ALL=C`, which does not help). The match is there, you get no output and exit 1; `rg` over a directory drops the file and still exits 0 when others matched. Tracked outer-repo text is NUL-free and guarded (`scripts/test/noNulBytesInTrackedText.test.js`); submodules, untracked files, CI artifacts and downloads are not. A sweep without `-a` over those has measured nothing.
- **Submodules (11, `.gitmodules`):** `frontend/modules/` `shared`, `textAdventureEngine`, `journey-to-ascension`, `omsi-loops`, `cavernous-ii`, `mystery-clue-game`, `bulletml-dodge`, `flashPanel/wasm`, `swfRecompilerPanel/browser`, `nesRom/engine`, and `vendor/seedling`. An edit under one lands in the SUBMODULE (the outer `git status` shows only "modified content"; check `git -C <path> status`): commit there first, then bump the pointer in a separate outer commit. A submodule clone does NOT inherit the outer repo-local identity: set it there (`new-worktree.sh` does) and check `git log -1 --format='%an <%ae>'` before pushing; scripts set identity with `GIT_AUTHOR_*`/`GIT_COMMITTER_*`, never `git config`. Four pointers are not plain bumps — `mystery-clue-game` (a case-version change is a world rebuild), `nesRom/engine` (a new layout is a converter change), `vendor/seedling` (a rebuild question), `flashPanel/wasm` (ask first): see CONTRIBUTING.md § Submodules.

### Standing design rulings (⚖ the maintainer)
- No backward compatibility for saved state: no migrations or refusal lines for old saves.
- No code that only makes one game's test pass: general fixes, else the game stays excluded.
- Minimise hardcoding: derive; a literal carries its provenance and why nothing derives it.
- In-app test rows SET their own starting state and clean up after themselves.
- Tests pin PROPERTIES (distinct, deterministic, independent recompute), never a literal hash/id/size derived from committed preset bytes. A new committed preset enrols in every test that derives its population from `frontend/presets/`: run the preset sweep before committing it.
- A costly rules-accuracy improvement lands behind an option, default OFF, with a nightly check that keeps it working.
- A design answer that changes player-visible behaviour beyond the licensed option's text goes to the maintainer, not a planner.

### Code traps
- A new `eventBus.publish` needs `registerEventBusPublisher` in the module's `index.js`: the app bus drops an unregistered publish (warn only) while vitest's fake buses deliver it.
- Module code imports `app/core/panelOpener.js`, never `panelManager.js` (its singleton logs to stdout and breaks the procgen CLIs).
- Any edit to a procgen doc owes `node scripts/procgen/generate-procgen-reference.mjs` (the generated docs index is pinned by `frontend/modules/procgenDocs/generated.test.js`); a bounded run over other dirs does not see that pin.
- `gh` against any repo but this one needs `-R owner/repo` (the shell's cwd resets here; a wait loop 404s forever). `gh run view --log` truncates big steps: read the job-logs API.

---

# Detailed Reference

## World generation vs seed generation
**World generation** turns a rules JSON into a world package: `python -m world_generator <rules.json>`. For a `_worldgen` copy beside the original: `-o worlds/<game>_worldgen --game-name "<Game> WorldGen" --force --canonical-seed 1` (the `test-world-generator.py` convention). Then regenerate templates: `python -c "from Options import generate_yaml_templates; generate_yaml_templates('Players/Templates')"`. Options and package layout (`_worldgen_rules.json`, `_worldgen_options.json`, sidecars): [world_generator/README.md](world_generator/README.md). **Seed generation** runs the randomizer on an existing world (next section).

## Seed Generation and Export

**Command:**
```
python Generate.py --weights_file_path "Templates/[GameName].yaml" --multi 1 --seed 1
```

**Input:**
- Template file: `Players/Templates/[GameName].yaml`
- World directory: `worlds/[gamename]/`

**Output:**
- `frontend/presets/[gamename]/AP_[SEED_ID]/AP_[SEED_ID]_rules.json`
- `frontend/presets/[gamename]/AP_[SEED_ID]/AP_[SEED_ID]_sphere_log.jsonl`

## Testing

- **⛔ `python -m pytest test/` DIRTIES THE TREE:** it generates `frontend/presets/apquest/AP_07758176404715800194/`
  and edits the TRACKED `frontend/presets/preset_files.json`. Revert both before staging
  (`git checkout -- frontend/presets/preset_files.json`, remove the new dir) and say in the record the dirt was the test's.

### Main Test Script
`scripts/test/test-all-templates.py` - run with `--help` for all options.

**Common variations:**
```
python scripts/test/test-all-templates.py --include-list "[GameName].yaml" -p          # run post-processing
python scripts/test/test-all-templates.py --include-list "[GameName].yaml" --minimal-spoilers
python scripts/test/test-all-templates.py --include-list "[GameName].yaml" --full-spoilers
python scripts/test/test-all-templates.py --include-list "[GameName].yaml" --multiclient
python scripts/test/test-all-templates.py --seed-range 1-10 -p                          # test multiple seeds
python scripts/test/test-all-templates.py --retest --retest-continue 10 -p              # retest failures
python scripts/test/test-all-templates.py --include-list "Game1.yaml" "Game2.yaml" -p   # test multiple games
```

### Spoiler Test
**Command:** `npm test -- --mode=test-spoilers --game=[gamename] --seed=1`

**Input:**
- `frontend/presets/[gamename]/AP_[SEED_ID]/AP_[SEED_ID]_rules.json`
- `frontend/presets/[gamename]/AP_[SEED_ID]/AP_[SEED_ID]_sphere_log.jsonl`

**Output:**
- `playwright-report.json` (project root)
- `test-results/in-app-tests/test-results-[TIMESTAMP].json` — the most recent
  runs are kept and older ones pruned, so runs can be compared against each
  other. The retention is `KEEP_RUNS` in `test_json/e2e/app.spec.js` (Playwright's
  own cleanup is a different thing, scoped to `test-results/playwright/`).

### Test batches
The in-app runner races the roster against one budget (`AUTO_START_TIMEOUT_MS`, `frontend/modules/tests/testLogic.js`),
so `test-substrates` runs in batches: `npm test -- --mode=test-substrates --batch=<name>`. List them with
`node scripts/test/list-test-batches.js` (`--on-push`, `--manual`); each one's categories and flags (`manual`, `webgpu`,
`pushPaths`) are in `frontend/modules/tests/testBatches.js`, one line each in `testing-pipeline.md`; `fast` takes every
category no batch claims. `cloudberry*` are local-only and need `--cloudberry-zip=<your build ZIP>`. No counts are quoted
here on purpose: read the substrates config or a run. Omitting `--batch` overruns the budget. A run that blows the budget
fails with `IN-APP RUN DID NOT FINISH ITS ROSTER`; `TEST_AUTO_START_TIMEOUT_MS=<ms> npm test …` shrinks the budget for one run.

**CI shape.** On-push batches run as parallel jobs in `test-templates.yml`; manual ones via `test-substrates-manual.yml`
(`-f batch=<b>|all`, `-f bundled=true`). The nightly (`test-substrates-nightly.yml`) and `test-multiclient-nightly.yml`
are SIGNALS, never landing evidence. ⛔ `test-all-sequential.yml`'s multiclient leg tests `origin/main`, never the
dispatched branch. **B1 (⚖ the maintainer 2026-12-23):** small sweeps, route surveys and probes run at any time. A full
divergence sweep starts at any hour when no tests are queued, one before/after pair at a time, on the JS planner's go
(exempt: train dispatches, slice-tip gate runs, a re-measure a queued packet waits on). After a CI batch,
`node scripts/test/check-batch-headroom.js --mode=test-substrates --batch=<b>` fails on cut-off rows and warns near the
budget — split the batch then. Detail: `.github/workflows/README.md` §§ *Substrate tests — nightly manual batches*,
*Multiclient*.

### Reading a run
Any `npm test` mode emits one line per in-app test as it finishes:
```
grep '^\[PROGRESS' <logfile>     # [PROGRESS 24/50] omsi-out-of-mana-loop-reset PASSED 1.5s
```
Use it to tell a run in flight from a stalled one. A red run prints an
`IN-APP TEST(S) FAILED` block naming each failing test and the condition it died
on, before Playwright's own output.
A subscriber that threw inside the event bus fails the run even when every row is
green (zero tolerance): an `IN-APP HANDLER ERRORS` block names the row(s). A flake's
RATE comes from CI, not the box: dispatch `test-substrates-repeat.yml` (`-f test=<id>
-f repeat=8`; its summary's first line is `Rate: k/N passed` — a green job only means
it ran N times; a `--test` row takes WebGPU from its batch, so a wasm row needs no flag).
A timed-out poll names why: `STUCK` = a real defect; `STARVED` / `FRAME-STARVED` = scheduling or GPU (check the
predecessor row, re-run solo); `CHECK-BOUND` = fix the check. Detail: `docs/json/developer/guides/testing-pipeline.md`.

### Comparing two runs
```
node scripts/test/compare-runs.js            # newest two runs
node scripts/test/compare-runs.js --list     # what is on disk
node scripts/test/compare-runs.js <prev> <curr>
```
Prints new failures (with the condition), fixed tests, roster changes, and
duration outliers; exits 1 when the current run has failures the previous did
not. This is the fast answer to "is this red mine?" — it replaces stashing the
change and running a control. The default baseline is the newest earlier run of
the **same mode** (results carry the mode that produced them); comparing a
substrates run against a regression one would report the whole roster as
changed.

### JS unit tests (vitest) — a separate suite from `npm test`

Everything above drives the BROWSER (Playwright + the in-app runner). The
JavaScript unit tests are a different suite entirely, run by vitest, in four
tiers:

```
npm run test:unit          # default tier — the fast one; excludes *.slow, *.train and *.calib
npm run test:unit:slow     # heavy generate-and-test property suites, run SERIALLY
npm run test:unit:train    # the heaviest pins, SERIAL; CI runs them on js-land/** + main pushes and on dispatch only
npm run test:unit:calib    # demoted calibration sweeps, manual only, never in CI
```

The train tier (`*.train.test.js`) never runs on a slice push: it runs on `js-land/**`, on main, and on dispatch —
`gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref <branch> -f train_only=true`. ⛔ A
`train_only` run concludes `success` with its suite skipped: the slice still needs its push run at the SHA. ⚖ A slice
touching solverBot, the hammer, fidelity, a generator or `tileStep` quotes a DISPATCHED train-tier run at its tip. The
slow tier is serial because its suites are synchronous (they flake with `STACK_TRACE_ERROR` in parallel); any exclusion
in `vitest.slow.config.js` carries its reason. Shards, costs, and the other checks moved off the slice push:
`.github/workflows/README.md` § *Checks moved off the slice push*.

⛔ **⚖ RULING 52 (user, 2026-08-25): do NOT run the local unfiltered vitest.**
- Pre-push check = `npx vitest run <the test paths you touched>`, bounded.
- The SUITE number comes from CI at the pushed SHA, never from a local run:
  `node scripts/procgen/ci-vitest-summary.mjs <sha> [--wait]`.
- Any standing `suite: vitest (unfiltered)` row is QUOTED from CI, not measured
  here.
- Local vitest ALWAYS `npx vitest run --maxWorkers=3 <paths>`; a `.slow`/`.train` file runs alone. ONE browser job on
  the box: any script that drives Chrome (not only `npm test`) holds the box lock or waits for it; prefer CI. A
  memory-heavy build (emcc/wasm, big native gcc, the recompiler) runs under `flock /tmp/swfrecomp-cpu.lock … -j4`
  (`EMCC_CORES=4`), one at a time.
- A bounded run misses: a syntax error in `frontend/modules/tests/testCases/*.js` (run `node --check` on every touched
  JS file); the plans-path guard (`npx vitest run scripts/test/no*References.test.js` before any landing); a packed
  apworld (any edit under `worlds/<name>/` of an `apworlds/*.apworld` owes `python scripts/build/pack_apworld.py <name>`
  in the same commit). A derived path list that comes back EMPTY makes `npx vitest run $LIST` the forbidden unfiltered
  run — guard it.

### Configure Spoiler Settings
```
python scripts/setup/update_host_settings.py minimal-spoilers
python scripts/setup/update_host_settings.py full-spoilers
```

## Key Files and Directories

| Purpose | Path |
|---------|------|
| World generator module | `world_generator/` |
| World packages | `worlds/` (original), `worlds/*_worldgen/` (generated) |
| World/game/yaml mapping | `scripts/data/world-mapping.json` |
| Preset files index | `frontend/presets/preset_files.json` |
| Rules schema | `frontend/schema/rules.schema.json` |
| Rule Builder module | `rule_builder/` |
| Seed ID calculator | `scripts/lib/seed_utils.py` |
| Frontend logging / settings | `frontend/settings/settings.json` |

## Documentation

| Topic | Location |
|-------|----------|
| Documentation portal | [docs/json/](docs/json/README.md) |
| Developer docs | [docs/json/developer/](docs/json/developer/README.md) |
| Frontend modules | [docs/json/modules/](docs/json/modules/README.md) |
| Exporter | [exporter/](exporter/README.md) |
| World generator | [world_generator/](world_generator/README.md) |
| Rule Builder | [rule_builder/](rule_builder/README.md) |
| Procgen (pipeline, substrates, playback) | [docs/json/developer/procgen/](docs/json/developer/procgen/README.md) — start with architecture.md; gotchas.md preempts the common confusions |
| Frontend | [frontend/](frontend/README.md) |
| Claude Code | [CC/](CC/README.md) |
| Planning docs | active plans live in the maintainer's local, gitignored plans directory (tracked files never name it — `scripts/test/no*References.test.js`); [CC/docs/plans/](CC/docs/plans/README.md) is the archive of older tracked plans |

## Notes
- For frontend debugging, `console.log` is easier than configuring the logging system
- If the environment isn't set up, read `CC/cloud-setup.md` first
