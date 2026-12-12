**This file is the agents' manual.** It is the instruction file for the Claude Code sessions that develop this
repository: workflow rules, test commands and the traps they keep hitting. It is written for those sessions, not as
project documentation. For people, start with the [README](README.md), [CONTRIBUTING.md](CONTRIBUTING.md) and the
[glossary](docs/GLOSSARY.md). Paths outside the repository (the maintainer's machine) are listed in CONTRIBUTING.md
§ *Paths outside this repository*.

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
| Regression test | `npm test --mode=test-regression` |
| Check if dev server is running | `ss -ltn \| grep ":8000"` (or `pgrep -af "[h]ttp.server"` — note the brackets) |
| Start dev server | `python scripts/serve-nocache.py 8000` (only if not already running) — no stale cached merge halves |
| Test against ANOTHER server (a worktree) | `npm test -- --port=8123 …` or `TEST_PORT=8123` — one variable moves the page URL, Playwright's probe, the health check and the Python drivers (`scripts/test/testServer.js` / `test_utils.test_port()`); no port is hardcoded in the harness |
| Test the BUNDLED boot (what a deployed site serves) | `npm test -- --bundled …` — runs `npm run build` first (under the box lock; `--no-build` reuses `frontend/dist/bundle.js`) and drives `?bundled=true` instead of the ES modules. The results JSON is stamped `flavour`; `compare-runs.js` refuses to diff a bundled run against an unbundled one. Detail: `docs/json/developer/guides/testing-pipeline.md` § *The bundled boot* |
| `npm test` TAKES THE BOX LOCK | `scripts/test/run-tests.js` takes `~/.cache/seedling-box/lock.json` (kind `browser`, name `npm test <mode>[ batch=][ test=]`) before Playwright starts. A held box → it refuses by name, exit 1; `npm test -- --wait-for-box=<sec> …` queues instead. Under a holder that exported its token it passes through. The results JSON records `frozen` (the head it ran at) and `treeMoved`; `compare-runs.js` warns on a moved tree |
| Refuse commits under a FOREIGN box lock | `git config --worktree core.hooksPath scripts/git-hooks` in each clone/worktree (⚠ `--worktree`: plain `git config` in a worktree writes the SHARED config and installs it on every tree). The pre-commit hook refuses when a live lock names THIS tree and you are not its holder; a lock on another tree does not refuse. Override: `BOX_LOCK_COMMIT_ANYWAY=1 git commit …` |
| New worktree for a slice | `scripts/dev/new-worktree.sh <name> [<base>=origin/main]` (`--dry-run`, `--with-wasm`, `--help`) — worktree + branch, submodules except the wasm builds, submodule identity, `npm ci`, the hook, then step 6: the getting-started guide's steps 3–4 in the worktree (`Players/Templates` + a `minimal-spoilers` `host.yaml` — the recipe the committed presets were generated under, so a regenerated preset matches them — so the `Generate.py` gates run there) with the primary's venv ACTIVATED, not copied; prints `python -m http.server <port>` and `npm test -- --port=<port>` on a free port. Creation only |
| Remove worktrees/branches (cleanup round) | `scripts/dev/remove-worktree.py <manifest>.approved.json` — removal ONLY from an approved manifest (the survey session writes it beside its survey record, in the gitignored plans directory; schema in the script's docstring, example `test/data/remove-worktree/example.approved.json`). **Dry run by default**: per-item OK/SKIP verdicts, the manifest's sha256 and the GO line. ⛔ **Sessions never run `--go`**: the maintainer types it, `! python3 scripts/dev/remove-worktree.py --go --manifest-sha256=<sha256 the dry run printed> <manifest>`, from the primary tree (an edited manifest, or a script that differs from origin/main, refuses). Every item is re-measured just before it is acted on; a change is a SKIP; exit 0 only with no SKIP. Log: `~/.cache/worktree-cleanup/<manifest-stem>-<UTC>.log`. `new-worktree.sh` stays creation-only |
| Stop dev server | `ss -ltnp \| grep ":8000"` → read `pid=NNN` → `kill NNN`. ⛔ NOT `pkill` in any form: a PreToolUse hook refuses every pattern kill, brackets or no brackets |

## Important Gotchas
- **Path in Generate.py**: Use `"Templates/[GameName].yaml"` NOT `"Players/Templates/[GameName].yaml"` - the latter will fail
- **Name formats differ**: Template files use title case with spaces (`A Link to the Past.yaml`), but preset directories use lowercase identifiers (`alttp`)
- **Don't modify**: Original Archipelago code files or original world files in `worlds/`
- **⛔ NO PERSONAL INFO IN TRACKED FILES** (⚖ the maintainer 2026-12-12). Write "the maintainer", never the maintainer's first name, in code, comments, docs, test titles, JSON data and commit messages; a ruling citation reads `⚖ the maintainer <date>`. Paths are repo-relative or `~/…`, never an absolute home path (`/home/<user>`, `C:\Users\<user>`, `/mnt/c/Users/<user>`). A guard outside the repo checks this on the maintainer's laptop (path: CONTRIBUTING.md § *Paths outside this repository*); cloud sessions cannot run it, so for them this rule is the only check (their branches are cleaned when they are merged). The guard's patterns never enter the repo.
- **Commit directly to `main`**: This project commits directly to `main` — do NOT create a feature branch before committing (ignore any default "branch first" guidance). Commit each completed step/phase separately as you go.
- **PUSH BY DEFAULT** (user ruling 2026-07-19; this retired the older "only push when asked" rule, which this file carried until 2026-09-04). Push without asking once **all** of these hold: the gate battery for that work is green; it is a branch on a fork we own; nothing downstream consumes it yet (no gitlink pinning it, no open PR built on it, nobody else's work based on it); and the push triggers no deploy/release/publish. ⛑ The property that makes a push recoverable is that **nothing downstream has consumed it yet** — evaluate that per push rather than asking every time.
  - **GITLINK BUMPS JOIN PUSH BY DEFAULT** (user ruling 2026-09-13: *"I don't remember encountering a situation where I don't want the gitlink bump"* → *"I agree. Please make that update."*). Bump the outer pointer without asking once **both** mechanical preconditions hold and are MEASURED: (1) the submodule commit is an ancestor of the submodule remote's default branch (`git -C <path> fetch && git -C <path> merge-base --is-ancestor <sha> origin/<default>`) — a dangling gitlink breaks every clone and CI checkout; (2) the submodule push itself met the push-by-default tests above. The bump commit names what moved and why. **ONE standing exception, still ASK FIRST: `frontend/modules/flashPanel/wasm`** (the Seedling binaries; its pointer is pinned by the headless CI gate, so a bump there is a pins re-record, not a pointer move).
  - **STILL ASK FIRST for:** a force-push or any history rewrite; the wasm-submodule gitlink bump (above); a **deploy-triggering branch** (concretely, omsi-loops `static.yml` deploys to GitHub Pages on push to `dmchurch`); and the **first publication of anything that might not be meant to be public** — these repos are public, so DISCLOSURE is the non-undoable part: a force-push drops the ref, but the commit stays reachable by SHA and may be cached, forked or indexed.
  - ⚠ **A clean tree does not mean you are done.** Wrap-up slipped three times in three consecutive sessions (2026-07-20), each on a different leg: the record written but uncommitted; committed but not pushed ("no push was asked" — main-branch docs commits are exactly the push-by-default case); and the record never written at all, where a clean tree *looked* like a complete wrap-up. Check all three: the record is WRITTEN, committed, and pushed — `git status -sb` shows a clean tree **and** no `[ahead N]`.
- **Seed 1 always produces**: `AP_14089154938208861744`
- **Dev server**: Check whether one is already running on port 8000 (`ss -ltn | grep ":8000"` or `pgrep -af "[h]ttp.server"`) before starting a new instance — the user typically keeps a long-running server up, and starting a duplicate either fails to bind or strands an extra process
- **`pgrep -f` MATCHES ITS OWN SHELL — a finished job reads as still running.** Commands run here are wrapped in `/bin/bash -c '... eval "<your command>" ...'`, so *every pattern you type* is in the wrapper's own `/proc/<pid>/cmdline`. `pgrep -f "foo"` hits even when nothing called `foo` exists (measured: 2 — the wrapper plus the `$(...)` subshell). Always a *false positive*: it never says "done" when a job is live; it says "running" forever after it finished.
  - **IN A WAIT LOOP, DO NOT USE `pgrep` AT ALL.** Capture the PID at launch (`nohup cmd & echo $!`) and poll `kill -0 <pid>`. This is the only form immune to the trap. A `pgrep` wait loop that self-matches spins until you kill it.
  - **Anywhere else, bracket EVERY pattern on the line** — `[h]ttp.server`, not `http.server` (verified 0 hits vs 2). ⚠ **One unbracketed pattern anywhere re-arms the trap for the whole line**, including a *different* name in a second `pgrep`:
    ```bash
    # SPINS FOREVER — the 2nd pattern matches this very shell, so the loop never exits
    until ! pgrep -f "[b]ench.mjs" && ! pgrep -f "checkout -q HEAD"; do sleep 10; done
    ```
    Checking "did I bracket it?" is not enough; the check is "did I bracket **all of them**?"
  - **⛔ `pkill`/`killall` ARE REFUSED OUTRIGHT — bracketing is not the answer any more.** A `PreToolUse(Bash)` hook on the maintainer's machine (path: CONTRIBUTING.md § *Paths outside this repository*) denies every pattern kill, every `xargs … kill`, and any `kill` fed from a `ps`/`pgrep` harvest — brackets included, because a bracketed pattern still matches by pattern. It exists because pattern kills SIGTERMed live Claude sessions twice (seven sessions on 2026-08-11; a live session at rc=143 plus batches of siblings inside 30 ms on 2026-08-16).
    **Kill by a PID you can point at instead:**
    ```bash
    p=$(ss -ltnp | grep ":8000" | grep -oE 'pid=[0-9]+' | head -1 | cut -d= -f2)
    kill "$p"                      # a literal PID: allowed, and it cannot hit a sibling
    ```
    ⛑ The old advice here was *"bracket it, and restart in two commands because a restart one-liner kills itself"* — measured then and true then (plain form → exit **144**, the rest of the line never running). It is now moot: the pattern form does not run at all, and the PID form has no wrapper to SIGTERM, so a restart one-liner is fine again. **What survives is the `pgrep` half above** — that is a miscount, not a kill, and it is still live.
    If you genuinely have no PID to point at, append `# PATTERN-KILL-OK` to override the guard; if it fired on the word as *text* (an `echo`, a `grep`, a comment, a heredoc) that is a bug in the guard — its regression net is the hook's test file (path: CONTRIBUTING.md § *Paths outside this repository*).
  - For a listing, `ps -eo pid,cmd | grep -v eval` and read the output rather than counting it.
- **Killing a wrapper does NOT kill its children.** `kill <wrapper-pid>` leaves the `sleep`/`node`/`npx` it spawned running (exit **143/144** = the wrapper died, not the job). After any kill: **list** the strays — `pgrep -af "^sleep"`, or `ps -eo pid,ppid,cmd | awk '$2==<wrapper-pid>'` — then **read the PIDs off that output and `kill <pid> <pid>`**. Both listings pass the guard, and so does the whole thing on one line (`pgrep -af "^sleep"; kill 111 222` — measured). ⛔ **Do NOT discharge the "and kill those too" step by piping the listing into `xargs kill` or wrapping it in `$(…)`** — `kill $(pgrep …)`, `pgrep … | xargs kill` and `for p in $(pgrep …); do kill $p; done` are all denied by the guard above, and they are the whole reason it exists: the match set is whatever happened to contain the string, siblings included.
- **In `rm`/`rmdir`, guard every variable (`"${S:?}"/"${p:?}"`) or use a literal path:** an unguarded variable path stops the session on a permission prompt (Claude Code's built-in check, not a classifier; ⚖ the maintainer 2026-11-09).

- **⛔ `grep` SILENTLY SKIPS NUL-BEARING FILES — use `grep -a` (NOT `LC_ALL=C`).** The outer repo's TRACKED text is now NUL-free and guarded: slice `n-ap1-nul-strip` (2026-11-29) replaced the nine stray NULs in four sources (each a string-literal separator) with the `'\0'` escape, and `scripts/test/noNulBytesInTrackedText.test.js` (default vitest tier, nothing allow-listed) fails naming any tracked `.js/.mjs/.cjs/.py/.html/.ts/.json/.md/.yaml/.yml/.css/.sh/.txt` file that gains one. **`grep -a` / `rg -a` stays the rule for everything else**: submodule contents, untracked files, CI artifacts and downloads are outside that guard and can still carry NULs.
  grep classifies those files as binary and suppresses its output: the match is there, you get no output, no error, and **exit 1** — a silent false negative that reads exactly like "not found". Measured 2026-09-15 on `frontend/modules/regionMarkingTool/regionMarkingToolUI.js` (then NUL-bearing; since the strip it no longer reproduces there, but the behaviour is the same on any NUL-bearing file), searching a string that IS present on line 59:
  ```bash
  grep -c "export class" frontend/modules/regionMarkingTool/regionMarkingToolUI.js           # no output, exit 1
  LC_ALL=C grep -c "export class" frontend/modules/regionMarkingTool/regionMarkingToolUI.js  # no output, exit 1  ⛔ does NOT help
  grep -ac "export class" frontend/modules/regionMarkingTool/regionMarkingToolUI.js          # 1, exit 0          ✅
  rg -c "export class" frontend/modules/regionMarkingTool/                                   # lists 2 OTHER files, exit 0  ⛔ the NUL file is silently absent
  rg -ac "export class" frontend/modules/regionMarkingTool/                                  # lists all 3                  ✅
  ```
  ⚠ **`LC_ALL=C` is a folk remedy that does not work** — it was the advice in `CC/docs/cleanup-backlog.md` until 2026-09-04, and it was measured failing. The cause is NUL bytes, not emoji or multibyte UTF-8 (that same file has 1,375 non-ASCII bytes, which are harmless on their own). ⚠ **`rg` over a DIRECTORY skips the file too** (naming the file explicitly does match) — and its exit stays 0 when other files matched, so the omission hides inside a green result. **Use `grep -a` or `rg -a`.** A sweep that reports "zero hits" (or a count) over these trees without `-a` has not measured anything.

- **Submodule paths**: there are ELEVEN git submodules (authoritative list: `.gitmodules`): `frontend/modules/shared/`, `frontend/modules/textAdventureEngine/`, `frontend/modules/journey-to-ascension/`, `frontend/modules/omsi-loops/`, `frontend/modules/cavernous-ii/`, `frontend/modules/mystery-clue-game/` (the mystery clue game, `PeerInfinity/mystery-clue-game`, branch `main`, framed by the Mystery Game panel — `mysteryArchipelago/mysteryPin.test.js` holds its `cases/custom-house-fire/rules.json` equal to the committed mystery world's `slot_data.mystery`, so moving it past a case-version change is a world rebuild, not a pointer bump), `frontend/modules/bulletml-dodge/` (Noiz2sa, `PeerInfinity/bulletml-dodge`, for the `noiz2sa` substrate), `frontend/modules/flashPanel/wasm/` (the SWFRecomp Seedling builds, `PeerInfinity/seedling-wasm`), `frontend/modules/swfRecompilerPanel/browser/` (SWFRecomp-CC's built in-browser recompiler page, `PeerInfinity/swfrecomp-browser`, latest release only, ~5 MB — driven by the SWF Recompiler panel; `check-seedling-source-pin.mjs` row (iv) holds only that its `release.json` `source.commit` names the full SWFRecomp-CC commit the release was built from; it need NOT equal the wasm builds' `source.recompiler`, which each build names in `builds.json` (row (iv-r)) — ⚖ the maintainer 2026-11-30, slice pin-row-iv-relax: so moving it to another stamped release is a pointer bump, and moving the wasm build forces no re-release), `frontend/modules/nesRom/engine/` (the NES maze engine RELEASE, `PeerInfinity/ap-nes-maze-engine`, `branch = release`: an orphan branch of built files only, `engine.nes` + `engine.layout.json` + `release.json`, one commit per engine `main` commit, written by that repo's CI after its differential; `nesRom/romImage.js` writes a world into it and refuses an `engine.layout.json` it does not know, `KNOWN_ENGINE_LAYOUTS`, so a pointer bump to a new engine version is a converter change too) and `vendor/seedling/` (the Seedling AS3 source, `PeerInfinity/Seedling`, pinned at the default build's source commit — `check-seedling-source-pin.mjs` holds the two together; a pin move there is a rebuild question, not a pointer bump). Edits to files under these paths land in the *submodule*, not the outer repo — the outer `git status` only flags them as "modified content." To verify which side a change lives on, run `git -C <path> status`. To land such a change: commit inside the submodule (using the outer repo's git identity), then bump the submodule pointer in a separate outer-repo commit.

---

# Detailed Reference

## Key Concepts: World Generation vs Seed Generation

| Concept | Purpose | Tool | Creates |
|---------|---------|------|---------|
| **World Generation** | Create Python world package from JSON rules | `world_generator/` | `worlds/{gamename}/` directory |
| **Seed Generation** | Run the randomizer to create a playable game | `Generate.py` | `.archipelago`, `_rules.json`, `_Spoiler.txt` |

**World Generation** converts a JSON rules file into a complete Archipelago world package (Python code). This is the *infrastructure* that defines how a game works with Archipelago.

**Seed Generation** uses an existing world to create a randomized playable game instance for a specific seed number.

## World Generation

Creates a Python world package from JSON rules. Used to bootstrap new worlds or recreate worlds from exported rules.

**Command:**
```
python -m world_generator frontend/presets/[gamename]/AP_[SEED_ID]/AP_[SEED_ID]_rules.json
```

**Common options:**
```
python -m world_generator rules.json --dry-run                    # preview without writing
python -m world_generator rules.json --game-name "New Name"       # rename game display name
python -m world_generator rules.json -o worlds/custom/ --force    # specify output, overwrite
python -m world_generator rules.json --canonical-seed 1            # enable seed=1 canonical placement
```

**Creating `_worldgen` worlds:**

To create a world with the `_worldgen` suffix (avoiding conflicts with original worlds), use both `-o` and `--game-name`:
```
python -m world_generator frontend/presets/[gamename]/AP_[SEED_ID]/AP_[SEED_ID]_rules.json \
    -o worlds/[gamename]_worldgen \
    --game-name "[GameName] WorldGen" \
    --force \
    --canonical-seed 1
```

Example for TUNIC:
```
python -m world_generator frontend/presets/tunic/AP_14089154938208861744/AP_14089154938208861744_rules.json \
    -o worlds/tunic_worldgen \
    --game-name "TUNIC WorldGen" \
    --force \
    --canonical-seed 1
```

Note: `-o` controls the output directory, `--game-name` sets the display name, `--canonical-seed 1` enables deterministic placement for seed 1. These match the convention used by `test-world-generator.py`.

**Input:**
- JSON rules file (exported from an existing world via seed generation)

**Output (in `worlds/{game_directory}/`):**
- `__init__.py` - Main world class (uses `RuleWorldMixin`)
- `Items.py` - Item definitions and classifications
- `Locations.py` - Location definitions with region assignments
- `Regions.py` - Region structure and entrance connections
- `Rules.py` - Access rules using Rule Builder syntax
- `Options.py` - Game options
- `_worldgen_settings.json` - Generation metadata

**WorldGen worlds** use the `_worldgen` suffix (e.g., `alttp_worldgen/`) and inherit from `RuleWorldMixin` for Rule Builder support.

**After generating**, create a template YAML:
```
python -c "from Options import generate_yaml_templates; generate_yaml_templates('Players/Templates')"
```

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

- **⛔ A `pytest` run DIRTIES THE TREE, including a TRACKED file.** `python -m pytest test/` generates an APQuest
  seed as a side effect. Measured 2026-09-09 at `a6dd8a0360` on the smallest run that does it,
  `python -m pytest test/programs/test_generate.py` (6 passed, 1.5 s): it creates the untracked
  `frontend/presets/apquest/AP_07758176404715800194/` (4 files) **and edits the tracked
  `frontend/presets/preset_files.json`** — `git diff --numstat` = **17 insertions, 1 deletion**. The seed id is
  deterministic (the same one D1 saw on 2026-09-08), so it is recognisable. **Revert BOTH before staging**
  — `git checkout -- frontend/presets/preset_files.json` and `rm -rf` the new `apquest/AP_*` dir — and say in
  the record that the dirt was the test run's: a slice that stages by path and then reads `git status` will
  otherwise see changes it did not make, and the next reader will attribute them to the slice.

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
The in-app runner races the whole roster against one wall-clock budget
(`AUTO_START_TIMEOUT_MS` in `frontend/modules/tests/testLogic.js`).
`test-substrates` outgrew it, so run it in batches instead:
```
npm test -- --mode=test-substrates --batch=fast          # everything no other batch claims (+ the smoke rows)
npm test -- --mode=test-substrates --batch=seedling-js   # the Seedling JS runtime rows
npm test -- --mode=test-substrates --batch=seedling-js-solver  # the Seedling JS solver rows (split from seedling-js)
npm test -- --mode=test-substrates --batch=seedling-lab   # the Seedling Lab rows on the JS runtime (split from seedling-js)
npm test -- --mode=test-substrates --batch=seedling-wasm # the Seedling wasm (and Flash) runtime rows (WebGPU)
npm test -- --mode=test-substrates --batch=playback-bot  # the Playback Bot rows (generated worlds played to the end, Loop mode too)
npm test -- --mode=test-substrates --batch=incremental   # the omsi, JtA and mana-depletion-flag rows (split from fast; bundled on push too)
npm test -- --mode=test-substrates --batch=apworld       # the apworld editor rows only (on push only when its pushPaths hit)
npm test -- --mode=test-substrates --batch=bot-walks     # MANUAL: the real-time bot legs only
npm test -- --mode=test-substrates --batch=noiz2sa       # MANUAL: the noiz2sa substrate rows
npm test -- --mode=test-substrates --batch=cloudberry --cloudberry-zip=<your build ZIP>    # MANUAL, LOCAL ONLY: the Cloudberry rows, playing YOUR build (the fork's scripts/build_wasm_zip.sh); refused by name without the flag; no CI job runs it
npm test -- --mode=test-substrates --batch=cloudberry-walks --cloudberry-zip=<your build ZIP>    # MANUAL, LOCAL ONLY: the two Cloudberry tutorial walks, same build, same refusal
npm test -- --mode=test-substrates --batch=tutorials     # MANUAL: the Tutorial panel rows + one walk row per tutorial (but procgen's, the tracker's and Seedling's)
npm test -- --mode=test-substrates --batch=tutorials-procgen  # MANUAL: the procgen tutorials' walk rows
npm test -- --mode=test-substrates --batch=tutorials-procgen-loops  # MANUAL: the procgen loop-mode tutorials' walk rows (WebGPU)
npm test -- --mode=test-substrates --batch=tutorials-tracker  # MANUAL: the tracker tutorials' walk rows
npm test -- --mode=test-substrates --batch=tutorials-seedling  # MANUAL: the Seedling tutorials' walk rows (WebGPU)
npm test -- --mode=test-substrates --batch=tutorials-seedling-whole-game  # MANUAL: the Seedling whole-game tutorial's walk row alone (WebGPU)
npm test -- --mode=test-substrates --batch=feature-checks  # MANUAL: the feature checks' walk rows (Tutorial panel walks that test a feature, not tutorials)
npm test -- --mode=test-substrates --batch=seedling-wasm-solve-ahead  # MANUAL: the two wasm solve-ahead rows (WebGPU; the nightly runs them)
```
⛔ **No roster counts or durations are quoted here on purpose** — they go stale
silently and then get trusted. To derive today's numbers, read
`frontend/test-configs/playwright_tests_config-substrates.json` (note
`defaultEnabledState`, and that a test counts only if its own `enabled` says so)
and group by `category`; each batch's `categories` in `testBatches.js` say which it
claims, and `fast` takes the rest. The authoritative number is a run.

**On push vs manual.** A batch marked `manual: true` never runs on push. CI reads
the on-push list off the module (`node scripts/test/list-test-batches.js --on-push`)
and runs each as its own PARALLEL job in `test-templates.yml`, so one batch's red
cannot skip another; `test-substrates-manual.yml` (`workflow_dispatch`, input
`batch` = one manual batch or `all`) runs the manual ones. **Smoke rows:** one row
of a manual substrate may carry `"batch": "fast"` in the substrates config, so a
shared-code change that breaks that substrate's boot is still caught on push.
`testBatches.js` accepts that override ONLY for a manual category's row moving to an
on-push batch, and at most one per manual batch; deleting the line drops it.
A batch with `pushPaths` in `testBatches.js` (today `apworld`) is on push but runs
only when a pushed path hits its globs or the derived import closure of its rows
(`list-test-batches.js --on-push --changed=`); `test-substrates-manual.yml` takes it
by name (`-f batch=apworld`). Its `bundled` input (`-f bundled=true`) runs the picked
batch on the bundled boot and then takes ANY batch by name — the manual bundled
`seedling-js`/`apworld` legs (⚖ user, 2026-10-24); only `fast` runs bundled on push.

**Nightly + after hours (⚖ the maintainer 2026-11-11).** `test-substrates-nightly.yml` runs
every manual batch at `main` once a night (cron `37 10 * * *` = 02:37 PST / 03:37 PDT)
by calling `test-substrates-manual.yml` with `batch=all`, plus the two Seedling
train checks (`-f only=seedling-checks` runs those alone). It is a drift SIGNAL, never
landing evidence for any SHA. A red is a note to the owner, read off the run's summary
and its `nightly-manual-summary` artifact (morning pickup one-liner:
`.github/workflows/README.md` § *Substrate tests — nightly manual batches*). **B1:** by
convention, bulk harvests and exploratory sweeps are dispatched 20:00–21:30 Pacific (⚖ the maintainer
2026-11-21: the laptop is in standby from ~21:30, so a later dispatch never goes out; the runs go on overnight in CI).
Exempt: anything a landing train dispatches; gate runs at a slice tip (`train_only`,
`full_matrix`, TT); a re-measure that a queued packet is waiting on.

**Multiclient (⚖ the maintainer 2026-12-02, "On push + nightly").** The multiclient spec
(`test_json/e2e/multiclient.spec.js`: a real MultiServer, two pages on one slot; client 2
must receive every check client 1 sends) runs in two places. (1) **Gate:** `test-templates.yml`
job `multiclient-adventure`, Adventure seed 1 off the committed preset, on that workflow's
triggers (so a TT dispatch at a slice tip runs it). (2) **Signal:** `test-multiclient-nightly.yml`
(cron `23 11 * * *`), the full `test-all-templates.py --multiclient --test-only` sweep at `main` (the
committed presets) in 4 shards, with a per-game job summary and a `multiclient-nightly-summary` artifact. It pushes
nothing and is never landing evidence. ⛔ `test-all-sequential.yml`'s multiclient leg
tests `origin/main` (it force-syncs `test-results-original`), never the dispatched branch.
Detail: `.github/workflows/README.md` § *Multiclient*.

**Budget headroom.** After each CI batch, `node scripts/test/check-batch-headroom.js
--mode=test-substrates --batch=<b>` grades the newest results file of that batch:
it FAILS on NEVER STARTED / CUT OFF rows or a span over the budget, and WARNS when
the span passes `HEADROOM_WARN_FRACTION` of it — split the batch then, before it
drops its tail. Runnable locally against any results on disk (no `--batch` = every
batch's newest run).

Batches select whole **categories** (the smoke rows are the one per-row exception) and live in `frontend/modules/tests/testBatches.js`.
`fast` is the default batch: it absorbs every category no other batch claims, so
a new test category still *runs* even if nobody classified it. Omitting `--batch`
runs the whole roster — which for `test-substrates` currently exceeds the budget.

A run that blows the budget no longer reports green: it prints
`IN-APP RUN DID NOT FINISH ITS ROSTER`, naming the cause, the test cut off
mid-flight, and the ones that never started, then fails. Results are stamped with
their batch so `compare-runs.js` never diffs a `fast` run against a full one.
`TEST_AUTO_START_TIMEOUT_MS=<ms> npm test …` shrinks the budget for one run (→ the
page's `?autoStartTimeoutMs=`) — drive the budget expiry in minutes, not ten.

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
it ran N times; a `--test` row takes WebGPU from its batch, so a wasm row needs no flag). Detail: `docs/json/developer/guides/testing-pipeline.md`.

A poll that times out reports why, so a red run does not need a rerun to
attribute:
- `STUCK` — the poll ran its expected iterations; the condition really never
  became true. **This one is a real defect.**
- `STARVED` — the page did not get scheduled (app work on the main thread, or
  machine load). Re-run solo before believing it.
- `FRAME-STARVED` — the poll's timers ran on schedule, but the page got no
  animation frame for over half the window, so a rAF-driven condition (the
  Loops queue's `_processFrame`, a substrate's frame loop) never had its
  chance. Unlike `STARVED`, the page WAS scheduled; the compositor/GPU was not
  delivering frames. Look at the PREDECESSOR row first (a renderer still
  holding the GPU — Ruffle's `wgpu-webgl` did this), then re-run the row solo.
- `CHECK-BOUND` — the condition function itself ate the poll budget; fix the
  check, not the code under test.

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

**The train tier** (`*.train.test.js`, `vitest.train.config.js`; ⚖ the maintainer 2026-11-02,
CI manual-only P1–P5) holds the solverBot hammer/fidelity pins, the generator
capacity pin and the scripted `deriveLevelWorldLogic` sample — heavy rows moved off
the slice push — plus two CLI checks in `scripts/procgen/*.train.test.js` (⚖ the maintainer
2026-11-17): the wallflyer no-hit cross-check and `extract-seedling-map.mjs --check`,
which the nightly's `Seedling train checks` job also runs. CI runs it as three serial jobs, `Train-tier Vitest (shard k/3)` in
`unittests_frontend.yml` (⚖ the maintainer 2026-11-08; the name deliberately does NOT match
`/JavaScript Unit Tests/`, so `ci-vitest-summary.mjs`'s suite row is the same with them
present or skipped). The files are split longest-first off
`scripts/test/train-shard-costs.json` (`scripts/test/trainShardPlan.js`); a new
`*.train.test.js` needs no row to run: with none it takes the lightest shard, and the
job warns. It runs on a `js-land/**` push, on a main push whose SHA has no run that
passed every shard, and on a dispatch:
`gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref <branch> -f train_only=true`
runs the train shards alone (default tier, slow tier and every gate skip), and `-f train=true`
runs them with everything else.
⛔ A `train_only` run concludes `success` with its suite skipped, and is never "already
green": the main-push guard (`ciSummary.decideAlreadyGreen`) counts only a run whose suite
jobs ran and passed, so such a slice still needs its push run at the SHA.
⚖ A packet whose slice touches solverBot, the hammer, fidelity, a generator or
`tileStep` quotes a DISPATCHED train-tier run at its tip (`train_only`, or `train`); a slice
push alone never runs it. `hammerEscapeGenerated.slow.test.js` stays in the slow tier as
the on-push smoke row. Two more checks left the slice push in the same ruling (P4, P6): the
`seedling-wasm-ship` browser gate's import closure (`@ci-paths-slice declared` — a
slice push runs it only for its declared paths) and `unittests.yml`'s ubuntu
3.12/3.13 legs; both still run on `js-land/**`, main, PRs and dispatch. Detail:
`.github/workflows/README.md` § *Checks moved off the slice push*.

The tiers exist because the slow suites are synchronous and CPU-bound: they pass
alone but flake with `STACK_TRACE_ERROR` under the default run's parallelism,
because vitest's `testTimeout` cannot interrupt synchronous work. `test:unit:slow`
sets `fileParallelism: false` so each file gets the whole CPU.

⚠ **`vitest.slow.config.js` excludes nothing beyond vitest's defaults** since the
runner substrate was deleted (Cloudberry P4b, 2026-11-02): its runnerDemo exclusion
(⚖ user 2026-08-20, ahead of a runner redesign that was then cancelled for
Cloudberry) went with its subject. Any future exclusion there must carry its reason
in the file — a silent one is how a suite stops gating without anybody noticing.

⛔ **⚖ RULING 52 (user, 2026-08-25): do NOT run the local unfiltered vitest.**
- Pre-push check = `npx vitest run <the test paths you touched>`, bounded.
- The SUITE number comes from CI at the pushed SHA, never from a local run:
  `node scripts/procgen/ci-vitest-summary.mjs <sha> [--wait]`.
- Any standing `suite: vitest (unfiltered)` row is QUOTED from CI, not measured
  here.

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
| Planning docs | [CC/docs/plans/](CC/docs/plans/README.md) |

## Notes
- For frontend debugging, `console.log` is easier than configuring the logging system
- If the environment isn't set up, read `CC/cloud-setup.md` first
