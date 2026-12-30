# GitHub Actions Workflows

This document describes the GitHub Actions workflows used for testing and CI/CD in this repository.

## Quick Reference

| Workflow | Trigger | Purpose | Results Branch |
|----------|---------|---------|----------------|
| [Test ALTTP Spoiler](#test-alttp-spoiler) | Push/PR/Manual | ALTTP spoiler and regression tests | N/A |
| [Multiclient — nightly full sweep](#multiclient-on-push-adventure--nightly-full-sweep) | Schedule/Manual | Every default template generated at seed 1 and played by two clients on one slot; a drift signal at `main` | N/A (pushes nothing) |
| [Seedling staircase shuffle — sample check](#seedling-staircase-shuffle--sample-check) | Schedule/`js-land/**` push (what the check reads only)/Manual | A sample of shuffled Seedling seeds, generated and checked; at `main` a drift signal | N/A (pushes nothing) |
| [Test All Sequential](#test-all-sequential) | Manual | Comprehensive sequential testing | `test-results-original` / `test-results-worldgen` / `test-results-apworld` |
| [Test Spoiler Fuzz](#test-spoiler-fuzz) | Manual | Fuzz testing for spoiler generation | `test-results-spoiler-fuzz` / `test-results-spoiler-fuzz-apworlds` |
| [Test UT Fuzz](#test-ut-fuzz) | Manual | Universal Tracker fuzz testing | `test-results-ut-fuzz-{mode}` / `test-results-ut-fuzz-apworlds-{mode}` |
| [Test Multiworld UT Fuzz](#test-multiworld-ut-fuzz) | Manual | Multiworld assembly UT testing | `test-results-multiworld-ut-fuzz` |
| [Test World Generator](#test-world-generator) | Manual | World generator consistency testing | `test-results-world-generator` / `test-results-world-generator-canonical` / `test-results-world-generator-random` |
| [Cloudberry end-to-end](#cloudberry-end-to-end) | None — LOCAL only (workflow deleted 2026-12-01) | The Cloudberry substrate's gates, run on your machine with your own build ZIP | N/A |
| [Upstream Rules Add-on](#upstream-rules-add-on) | Push (add-on/exporter paths only)/Manual | The packed add-on generates rooms on PRISTINE upstream Archipelago (0.6.8 tag, 0.6.9 main) and each slot's slot_data is checked | N/A |
| [Upstream Rules Add-on spoiler row](#upstream-rules-add-on) | Manual | Spoiler tests of nine presets after the add-on's strips, with controls | N/A |

## Upstream Rules Add-on

`upstream-rules-addon.yml` checks out upstream Archipelago at each pinned ref (the `0.6.8` tag, and upstream main
`3745641196`, whose `Utils.__version__` is 0.6.9; add the `0.6.9` tag when upstream cuts it), installs its
requirements, holds `apworlds/upstream_rules_addon.apworld` equal to a fresh pack (`pack_upstream_rules_addon.py
--check`), then runs `scripts/test/upstream_rules_addon_pristine.py`: eleven generated rooms (present, ER, race, over
cap, disabled, excluded, editor strip level, absent, and three modified copies of the apworld: broken, no handlers,
degraded). Every generation must exit 0. `upstream-rules-addon-spoiler-row.yml` (MANUAL only, the maintainer 2026-11-16:
`gh workflow run upstream-rules-addon-spoiler-row.yml -R PeerInfinity/Archipelago-CC --ref <branch>`) runs
`scripts/test/upstream_rules_addon_spoiler_row.py`: the stripped documents' spoiler tests, about 6 minutes. Run it
after a change to the strip list, the presets or the client's logic. Neither deploys or writes anything. Host guide:
[docs/json/features/upstream-rules-addon.md](../../docs/json/features/upstream-rules-addon.md).

## Push-run policy (the two heavy push workflows)

`unittests.yml` (the upstream Python matrix, Windows and macOS legs included) and `unittests_frontend.yml`
(vitest, the headless gates, the browser shards) run on pushes to every branch. Two fork rules limit that
(2026-10-10, after CI queued behind the account's ~40-concurrent-job cap):

- **A newer push to the same branch cancels the older run** of either workflow (`concurrency`). This applies
  only to pushes to refs other than `main`: `main`, pull requests and `workflow_dispatch` runs never cancel or
  queue. So an intermediate head of a branch can end `cancelled` — read CI at the branch's last head.
- **`unittests.yml` skips its matrix on a branch push whose changes pytest never reads** (frontend JS, non-Python
  `scripts/procgen/`, prose; `test_json/` is a pytest folder and runs it). Its first job, *Python tests needed?*, decides with
  `scripts/test/python-tests-needed.py` (pinned by `test/test_python_tests_needed.py`). `main` and pull requests
  always run the matrix, and so does any push whose changed-file list cannot be read.

## Checks moved off push (2026-10-21, the user's ruling; each keeps a manual or scheduled home)

| Check | Was | Now | Run it |
|---|---|---|---|
| CodeQL (`codeql-analysis.yml`) | push to `main` + PRs + weekly | weekly cron (Mon 08:44 UTC) + dispatch | `gh workflow run codeql-analysis.yml -R PeerInfinity/Archipelago-CC` |
| Python Windows 3.11 / Windows 3.13 / macOS 3.13 legs (`unittests.yml`) | every matrix run | pull requests + a `full_matrix` dispatch; pushes run the Linux legs and hosting | `gh workflow run unittests.yml -R PeerInfinity/Archipelago-CC --ref <branch> -f full_matrix=true` |
| `gate: seedling-wasm-ship` (JSUT browser shard) | every push | its own shard, in the matrix only when a pushed path hits its filter (`@ci-paths` in the gate + `scripts/procgen/ciPathFilter.js`'s derived inputs), and on every dispatch | `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref <branch>` |
| test-substrates `apworld` batch (`test-templates.yml`) | every main push | only when a pushed path hits its `pushPaths` or the derived import closure of its rows (`list-test-batches.js --on-push --changed=`) | `gh workflow run test-substrates-manual.yml -R PeerInfinity/Archipelago-CC --ref <branch> -f batch=apworld` |
| `identity: empty pairs c3/c6`, `carved pairs c4`; the `solve-seedling-*` chain `--check`s | headless/browser arms | the box (their instruments declare `@ci-box`) | `node scripts/procgen/standing-values.mjs --write --key='<row key>'` |
| 89 `producer: plan-seedling-* --check` arms, `identity: generated set` | headless/browser arms | deleted as duplicates: the gating `Producer --checks` job and `gate: seedling-generated-set` run the same commands | — |

## Checks moved off the slice push (2026-11-02, the maintainer's ruling, CI manual-only P1–P6)

A **slice push** is a push to any branch other than `main` and `js-land/**` (the landing train). Each check below
still runs at the train, so `main` never takes a head it has not passed.

| Check | Was | Now | Run it on a slice |
|---|---|---|---|
| P1/P2/P3/P5: the train Vitest tier (`*.train.test.js`, `vitest.train.config.js`): the Seedling hammer/fidelity behaviour pins, `seedlingGenCapacity`, the maze certifier's scripted sample, `hammerGhostKillRung`, `hammerChooserPair`; since 2026-11-17 (⚖ the maintainer, "Train tier + nightly") also two CLI checks wrapped beside their scripts in `scripts/procgen/`: the wallflyer no-hit cross-check (`derive-seedling-wallflyer-nohit.train.test.js`, `--check --quick`) and the Seedling map extractor's `--check` (`extract-seedling-map.train.test.js`), which the nightly runs too | slow tier or default tier, every push | the `Train-tier Vitest (shard k/5)` (⚖ the maintainer 2026-12-13, Refresh + 5 shards; was k/3) jobs (serial inside; split longest-first by `scripts/test/trainShardPlan.js` off `scripts/test/train-shard-costs.json`): js-land/** pushes, a main push whose SHA has no earlier run that passed every shard, and a `train` or `train_only` dispatch. `hammerEscapeGenerated.slow` stays on push as the solver smoke row; `hammerEscapeExact`, `hammerBk2Combat` and `fidelityCorpseBump2` moved here from the slow tier on 2026-11-08 | Train shards only: `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref <branch> -f train_only=true`. With the default tier, slow tier and gates too: `... -f train=true` |
| P4: `gate: seedling-wasm-ship` | any push that hit its `@ci-paths` or derived import closure | on a slice push, only its declared globs (`flashPanel/**`, the recompiler page, `vendor/seedling`) and its own file (`@ci-paths-slice declared`); always on main, js-land/**, PRs and every dispatch | `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref <branch>` |
| P6: Python ubuntu 3.12 / 3.13 legs (`unittests.yml`) | every matrix run | main, js-land/**, PRs and every dispatch; a slice push runs 3.11.2 + hosting | `gh workflow run unittests.yml -R PeerInfinity/Archipelago-CC --ref <branch>` |

A `train_only` run concludes `success` with its suite and gate jobs skipped. The main-push guard (`Same SHA already green?`, `ciSummary.decideAlreadyGreen`) counts only a run whose suite jobs ran and passed, so a train-only success never lets a main push skip the suite or the gates; its train shards do count toward `train_green`, once a run with a passed suite exists at that SHA.

**Train-tier shards** (moved from `CLAUDE.md`). CI runs the train tier as five serial jobs, `Train-tier Vitest (shard k/5)` in `unittests_frontend.yml` (⚖ the maintainer 2026-11-08; the name deliberately does NOT match `/JavaScript Unit Tests/`, so `ci-vitest-summary.mjs`'s suite row is the same with them present or skipped). The files are split longest-first off `scripts/test/train-shard-costs.json` (`scripts/test/trainShardPlan.js`); a new `*.train.test.js` needs no row to run: with none it takes the lightest shard, and the job warns. The tier holds the solverBot hammer/fidelity pins, the generator capacity pin, the scripted `deriveLevelWorldLogic` sample and two CLI checks in `scripts/procgen/*.train.test.js` (the wallflyer no-hit cross-check and `extract-seedling-map.mjs --check`, which the nightly's `Seedling train checks` job also runs); `hammerEscapeGenerated.slow.test.js` stays in the slow tier as the on-push smoke row. `-f train=true` runs the shards together with everything else.

## Running Workflows Manually

All test workflows can be triggered manually from the GitHub Actions tab:

1. Go to **Actions** tab in the repository
2. Select the workflow from the left sidebar
3. Click **Run workflow** button
4. Configure inputs if needed
5. Click **Run workflow** to start

---

## Test Workflows

### Test ALTTP Spoiler

**File:** `test-templates.yml`

**Triggers:** Push to main, Pull requests, Manual

**Purpose:** CI workflow for testing ALTTP template changes. Runs on every PR/push that modifies templates or test scripts.

**Tests:**
- ALTTP template generation and spoiler test
- Regression tests (the ES-module boot, then the bundled boot)
- Substrate tests: one parallel matrix job per ON-PUSH batch of `frontend/modules/tests/testBatches.js` (every batch not marked `manual: true`, listed by `scripts/test/list-test-batches.js --on-push`; a batch with `pushPaths` — `apworld` — only when a pushed path hits its filter), each followed by its budget-headroom check (`scripts/test/check-batch-headroom.js`)
- The multiclient spec for Adventure seed 1 (job `Multiclient — Adventure seed 1 (two clients)`; § Multiclient below)

---

### Multiclient: on push (Adventure) + nightly full sweep

⚖ the maintainer 2026-12-02 (slice sdc-multiclient-guard, "On push + nightly"). The multiclient spec (`test_json/e2e/multiclient.spec.js`) starts a real MultiServer and opens two pages on one slot: client 1 checks every location, and client 2 must receive each one from the server. Until this slice it ran only in `test-all-sequential.yml`'s dispatch, which tests `origin/main` via `test-results-original`, never the dispatched branch. So the 2026-11-18 break (an ID-less goal that client 2 waited for forever; fixed by sdc-multiclient-stall) went unseen until a hand run.

- **On push — `test-templates.yml` job `multiclient-adventure`.** Adventure seed 1 alone, off the committed preset (nothing generated). It has the workflow's triggers and path filters (push to `main`, PRs, dispatch; a TT dispatch at a slice tip runs it). The job is red when either client fails, and uploads `multiclient-adventure-logs` on failure. It writes no branch. The step prints its own seconds to the job summary: measured 2026-12-02, 17 s for the test and about 1 min for the job, so it never sets TT's wall-clock (the substrate batches run 3–7 min).
- **Nightly — `test-multiclient-nightly.yml`.** `schedule` `23 11 * * *` (03:23 PST / 04:23 PDT, after the substrate nightly) and `workflow_dispatch` (at the ref dispatched on; only a run at `main` is the nightly). `test-all-templates.py --multiclient --test-only --exclude-pattern WorldGen` with the default exclude list: every template plays its COMMITTED seed-1 preset (so it measures the client and server, not `Generate.py`), sharded 4 ways (`--every-nth 4 --skip-first k`, the same split as test-all-sequential's leg). Each shard uploads `multiclient-split-<k>` (its results JSON) and `multiclient-output-split-<k>` (`test_results/multiclient/`: every game's client 1 and client 2 result JSON, with their logs and a stall's named missing locations; sdc-multiclient-osrs), so a red is diagnosable from the run. The `Nightly summary` job (`scripts/test/multiclient-sweep-summary.js`) writes one row per game to the job summary and uploads `multiclient-nightly-summary` (30 days: `{runId, sha, ref, red, shards, games: [{template, game, pass, reason, client1, client2, seconds, shard}]}`). A game whose preset has no committed `.archipelago` is a SKIP, listed, not red (one on 2026-12-02, `celeste_open_world`). Measured 2026-12-02: 76 games, each shard 6.7–7.6 min against its 60 min cap. The `*_worldgen` templates are excluded: they are test-all-sequential's separate `worldgen` roster and drive the same client path. A missing shard file is red by name. `contents: read`: it pushes nothing and never touches `test-results-original`.
- **A mystery case on a real server — `test_json/e2e/mysteryServer.spec.js`.** A two-player game of The Last Tide and APQuest is generated in a player's copy of the folder (`scripts/test/player_folder.py`), hosted on a MultiServer, joined by slot name only, and played to its goal by the Playback Bot. Red when the slot's game is not found, the case does not load from the server's data, the goal is not reached, a check the game made was never sent, or a location is sent twice. It is a step of the `multiclient-adventure` job and of the nightly's shard 1 (a red there is the shard job's own; it is not a row of the summary). By hand: `npx playwright test test_json/e2e/mysteryServer.spec.js`.
- **A room joined again — `test_json/e2e/rejoinServer.spec.js`.** A maze world beside APQuest, hosted on a MultiServer. The player records a walk, saves Loops, checks a location that holds the other player's item, reloads and joins again. Red when the recording or the save is not found: the same room then had another fingerprint. A step of the `multiclient-adventure` job. By hand: `npx playwright test test_json/e2e/rejoinServer.spec.js`.
- **A room with a password — `test_json/e2e/passwordServer.spec.js`.** The Last Tide alone on a MultiServer started with `--password`, opened from the mystery guide's link. Red when the Console does not come to the front and ask, when anything is sent before a password is typed, when a wrong password is not named or does not reach the server as typed, when the right one does not log in, or when a check then does not arrive. It reads the server's log, which quotes a refused login with its password: only the test's own two passwords are ever in it. It is a step of the `multiclient-adventure` job, not of the nightly. By hand: `npx playwright test test_json/e2e/passwordServer.spec.js`.
- **Excluded from the nightly: `Seedling Playthrough.yaml`** (⚖ the maintainer 2026-12-03, slice sdc-nightly-skip-seedling, "Skip it in the nightly"). Seedling can't finish a single-client playthrough yet, and the two-client test needs both pages to reach every location, so it could only be red (2026-12-03: client 1 4/92, client 2 0/92). **Put it back once seedling_playthrough's single-client playthrough passes**: delete the workflow-level `NIGHTLY_EXCLUDED_TEMPLATE` / `NIGHTLY_EXCLUDED_REASON` env. Both jobs read that env, so it is the one source. The sweep passes it as a second `--exclude-pattern` (the flag is repeatable; a file matching any pattern is dropped). The pattern is the full filename, so `Seedling.yaml` stays in. The summary lists it as an `EXCLUDED` row with the reason (`pass: null` in the JSON, never red), and goes red by name if the template is played anyway. A local `--multiclient` run still plays it.
- **Slot name** (sdc-client-cleanups). Both pages connect to `TEST_PLAYER_NAME`, else the preset rules doc's `player_names["1"]`, else `Player1` (`scripts/test/multiclientSlotName.js`; the spec logs the name and its source). Until 2026-12-02 the spec hardcoded `Player1`, so a preset with another slot name got InvalidSlot. Of the committed seed-1 presets only `alttp_vanilla` (`VanillaPlando`) has one, and it has no template, so it is off both rosters. Run it by hand with `TEST_GAME=alttp_vanilla npx playwright test test_json/e2e/multiclient.spec.js -g "multiclient timer test"`, with the dev server up.

**⛔ The nightly is a SIGNAL, NEVER EVIDENCE**, the same as the substrate nightly: a result at `main` is not landing evidence for any SHA. A per-game red is a note to that game's owner. The on-push job IS a gate (it runs in TT at the tip).

**Morning pickup:**

```bash
id=$(gh run list -R PeerInfinity/Archipelago-CC -w test-multiclient-nightly.yml -b main -e schedule -L 1 --json databaseId -q '.[0].databaseId'); d=$(mktemp -d); gh run download "$id" -R PeerInfinity/Archipelago-CC -n multiclient-nightly-summary -D "$d" && jq '{runId, sha, red, shards, red_games: [.games[] | select(.pass|not) | {template, reason}]}' "$d/multiclient-nightly-summary.json"
```

---

### Substrate tests — manual batches

**File:** `test-substrates-manual.yml` (was `test-substrates-bot-walks.yml`)

**Triggers:** Manual (`workflow_dispatch`; the user ruled the bot walks manual-only on 2026-09-27, and the noiz2sa and runner rows on 2026-10-09), plus `workflow_call` from the nightly below. Never push or pull_request.

**Purpose:** The MANUAL batches of `npm test -- --mode=test-substrates` (`manual: true` in `frontend/modules/tests/testBatches.js`), which `test-templates.yml` never runs. The `batch` input names one manual batch or a path-filtered on-push batch (`apworld`), or `all` (the default) runs every manual batch as parallel jobs; any other on-push batch name is refused. One smoke row per manual substrate still runs on push (its config `batch` field). The LOCAL-ONLY `cloudberry` and `cloudberry-walks` batches (they play your own build: § Cloudberry end-to-end) are neither in `all` nor accepted by name (`list-test-batches.js --ci-manual` / `--dispatchable`).

### Substrate tests — nightly manual batches

**File:** `test-substrates-nightly.yml`

**Triggers:** `schedule` `37 10 * * *` (10:37 UTC = 02:37 PST; 03:37 Pacific during PDT; either hour is deep in the night, before the day's push gates, so the cron is not shifted for DST), and `workflow_dispatch` (at the ref dispatched on; only a run at `main` is the nightly).

**Purpose:** ⚖ the maintainer 2026-11-11 (option C). One run a night of every manual batch at `main`, as a drift signal. It calls `test-substrates-manual.yml` with `batch=all` (`workflow_call`), so the batch list, setup and per-batch headroom check are that file's. Its own `Nightly summary` job writes the job summary (per batch: PASSED/total, failing rows, NEVER STARTED / CUT OFF, the headroom verdict, the job's conclusion) and uploads `nightly-manual-summary.json` (artifact `nightly-manual-summary`, 30 days: `{runId, sha, ref, red, redBatches, batches: {<batch>: {result, passed, total, failing, neverStarted, cutOff, headroom, job}}}`, written by `scripts/test/nightly-manual-summary.js`). The run is red when any batch is red.

**The Seedling train checks** (⚖ the maintainer 2026-11-17, "Train tier + nightly"): a sibling job, `Seedling train checks`, runs the two train-tier files `scripts/procgen/derive-seedling-wallflyer-nohit.train.test.js` (the wallflyer no-hit derivation against `seedlingNoHitDirectionalGates.json`, `--quick`) and `scripts/procgen/extract-seedling-map.train.test.js` (`seedling-map.json` against `vendor/seedling` at its pin): the same files the train shards run, so one definition serves both homes. It does not block or change the batch call. Its conclusion is `checks` in the JSON and one line under the table, and a red there makes the run red. To run the checks alone (minutes): `gh workflow run test-substrates-nightly.yml -R PeerInfinity/Archipelago-CC --ref <branch> -f only=seedling-checks`; that skips the batch call. A red no-hit check is a question for the rules owner, never a reason to edit the table to match. A red extractor check means the root artifact drifted from the pinned source; re-recording it is the maintainer's call.

**The maze hand-rule check** (lab slice F7 `lab-maze-hand-rules`; ⚖ the maintainer 9696ab76 Q5 (a): costly rules accuracy goes behind a flag, plus a check that runs it): a sibling job, `Maze hand-rule check`, runs `node scripts/procgen/verify-hand-rules.mjs --fixtures`: every committed hand-rule room (`frontend/modules/mazeRoom/mazeHandRule.fixtures.js`) through the export's own path (`deriveExportAtlasOf`) with no time budget and no trusted stamp, each verdict against its `expect`. It needs no `npm ci`, only the `shared` submodule; it takes seconds (15 min cap) and writes its `hand rules: …` and `fixtures: k/n met` lines, plus any `MISMATCH` line, to its job summary. Its conclusion is `handRules` in the JSON and one line under the table; a red there makes the run red, and blocks neither the batches nor the train checks. The CLI is named `verify-`, not `check-`, so `gateRoster.isGateFile` keeps it off the per-push gate roster (`scripts/procgen/verifyHandRules.test.js` pins that; its default-tier rows run only the smallest fixture). To run it alone: `gh workflow run test-substrates-nightly.yml -R PeerInfinity/Archipelago-CC --ref <branch> -f only=hand-rules` (skips the batches and the train checks; `only=seedling-checks` skips this job in turn, and the summary reads the skipped one as `not run`, never red). A red means the export's verdict on a committed hand-rule room moved; the `MISMATCH` line names the room and both verdicts.

**The bundled playback-bot and maze-lab legs** (one batch until 2026-12-29; slice `lab-maze-bundled-door`; ⚖ the maintainer 2026-12-13, Q2 "Add a bundled nightly run"): a sibling job, `manual-bundled`, calls `test-substrates-manual.yml` with `bundled=true` for `playback-bot` and for `maze-lab`, so each batch runs once a night on the BUNDLED boot (what a deployed site serves) as well as on push unbundled. A leg's job is `… <batch> batch (bundled boot)` and its artifact `test-results-<batch>-bundled`. The summary grades each as its own row, `<batch> (bundled)` (`nightly-manual-summary.js --bundled-batches='["playback-bot","maze-lab"]'`: the newest BUNDLED results file of that artifact, and that job's conclusion), so a red there names the bundled leg and makes the run red. It is a signal like the rest, and blocks no other job. It is skipped with the batch call under any `only=` alone-option. On demand: `gh workflow run test-substrates-manual.yml -R PeerInfinity/Archipelago-CC --ref <branch> -f batch=playback-bot -f bundled=true`.

Its own concurrency group means a second nightly waits behind the first.

**⛔ A SIGNAL, NEVER EVIDENCE.** A nightly result at `main` is never landing evidence for any SHA, `main`'s next head included. A red is a note to the owner of the batch (via js-17 or the planner that reads it in the morning). Nothing is posted outside CI.

**Morning pickup** (the newest scheduled run, its verdict, then its JSON):

```bash
id=$(gh run list -R PeerInfinity/Archipelago-CC -w test-substrates-nightly.yml -b main -e schedule -L 1 --json databaseId -q '.[0].databaseId'); d=$(mktemp -d); gh run download "$id" -R PeerInfinity/Archipelago-CC -n nightly-manual-summary -D "$d" && jq '{runId, sha, red, redBatches, checks: .checks.conclusion, handRules: .handRules.conclusion, batches: (.batches | map_values({result, passed, total, failing}))}' "$d/nightly-manual-summary.json"
```

### Seedling staircase shuffle — sample check

**File:** `seedling-shuffle-sample.yml`

⚖ the maintainer 2026-12-22 ("Sample in CI"): "A set of shuffled seeds is generated and checked every night and whenever the rules change. A rare layout outside the sample could still have a problem nobody has seen." Nothing checks a seed when it is loaded, so this sample is the guard. The check is `scripts/procgen/sweep-seedling-apworld-shuffle.mjs`: per seed it generates the world with the shuffle on, then checks the layout, every rule against the JS recompile of the same layout, and that the seed can be finished; the certified ones also go through the whole-game maze certifier. It needs no browser and no wasm.

| Trigger | Seeds | Certified |
|---|---|---|
| Nightly at `main`, `schedule` `9 12 * * *` (12:09 UTC = 04:09 PST / 05:09 PDT, after the two other nightlies) | 12, from `2 + 12 × run number`, so no two nights share a seed | the first 3 |
| Push to `js-land/**` when a path the check reads moved | 2 to 5, always | seed 2 |
| `workflow_dispatch` (`seeds`, `first`, `certify`; an empty `first` is the nightly's formula) | yours | yours |

- **When the rules change** means the landing train: every change reaches `main` through one. A slice push doesn't run it; a slice that wants the answer early dispatches it by hand. A direct push to `main` is seen by the nightly only.
- **The path list** comes from a trace of what the check opened (one seed, one shard of the certifier), as folder globs. The workflow's comment names what is left out on purpose. A new folder the check starts to read has to be added by hand; until then only the nightly sees a change there.
- **Reading a run.** The job is red exactly when the script exits non-zero. The job summary has one line per seed with the command to repeat it, the problems of a red seed, and the command to run the whole sample again in CI. Each seed's files, the results JSON and the log are in the artifact `seedling-shuffle-sample` (30 days).
- **Excused by name.** The certifier's known, stricter-side rows are excused by the script. The summary prints the names and marks one that is not in the workflow's `KNOWN_EXCUSED` list as **NEW**: not red, but a question for the rules owner. Drop a name from that list once the script no longer needs it.
- **Cost.** Measured 2026-12-22 (run 51213180014, the push sample): 124 s for the check, under 3 min for the job. From its per-seed times the nightly's 12 seeds should take about 6 min; the cap is 60 min.
- Re-running a red night (`gh run rerun`) keeps its seeds. By dispatch: `gh workflow run seedling-shuffle-sample.yml -R PeerInfinity/Archipelago-CC --ref <branch> -f seeds=12 -f first=<n> -f certify=3`.

The nightly is a signal, never landing evidence, like the two other nightlies.

### Bulk runs (B1, convention; ⚖ the maintainer 2026-12-23)

Small sweeps, route surveys and probes run at any time. A full divergence sweep starts at any hour when no tests are queued, one before/after pair at a time, on the JS planner's go, so that it does not hold the runners that push gates wait on. **Exempt, run now:** (1) anything a landing train dispatches; (2) gate runs at a slice tip (`train_only`, `full_matrix`, TT); (3) a re-measure that a queued packet is waiting on. It is a convention, with no enforcement; it replaced the 20:00–21:30 Pacific window of 2026-11-21. The nightly above is not a B1 dispatch: its cron fires on its own in the night (02:37 PST / 03:37 PDT), and it is a signal, never evidence.

---

### Cloudberry end-to-end

**No workflow** — `cloudberry-e2e.yml` was DELETED on 2026-12-01 (slice cloudberry-drag-in-zip; ⚖ the maintainer, Q3 "C: e2e
manual-only, run locally with your own ZIP"). It downloaded the hosted Cloudberry site at test time; the panel now
plays the build the user gives it (a ZIP from the fork's `scripts/build_wasm_zip.sh`), nothing assumes a hosted
site, and nothing of the game may enter the repository or CI. So the Cloudberry gates run on your machine, with
your own build:

```
npm test -- --mode=test-substrates --batch=cloudberry --cloudberry-zip=<your build ZIP>         # the rows
npm test -- --mode=test-substrates --batch=cloudberry-walks --cloudberry-zip=<your build ZIP>   # the tutorial walks
node scripts/setup/fetch-cloudberry-site.mjs --zip <your build ZIP>                        # unpack it for the instruments
node scripts/procgen/check-cloudberry-sphere.mjs --port <port>        # (+ --check, --double-jump, --physics)
node scripts/procgen/check-cloudberry-embed.mjs --port <port>
```

Without `--cloudberry-zip` either batch is REFUSED by name before it starts (`scripts/test/cloudberryTestZip.js`).
Both are LOCAL-ONLY: `test-substrates-manual.yml` does not run it (not in `all`, not by name) and the nightly
does not grade it (`list-test-batches.js --ci-manual`). On push, only its no-build smoke row
(`cloudberry-no-build-state`, in `fast`) runs. The Cloudberry deploy rule's "main's Cloudberry e2e passes first" is
therefore a manual local run at main with a ZIP: `docs/json/developer/procgen/cloudberry.md` § Deploying.

### Test All Sequential

**File:** `test-all-sequential.yml`

**Triggers:** Manual only

**Purpose:** Comprehensive testing with extensive configuration options.

**Inputs:**
| Input | Type | Default | Description |
|-------|------|---------|-------------|
| `spoiler_mode` | choice | `10-seeds` | `single-seed` or `10-seeds` |
| `start_seed` | number | `1` | Starting seed number |
| `delete_existing_results` | boolean | `true` | Clean results before testing |
| `test_generation_consistency` | boolean | `true` | Verify deterministic generation |
| `retest_failures` | choice | `2-times` | Retry count for failures |
| `spoiler_tests` | choice | `both` | `skip`, `minimal-only`, `full-only`, `both` |
| `enable_multiclient` | boolean | `true` | Run multiclient tests |
| `enable_multiworld` | boolean | `true` | Run multiworld tests |
| `multiworld_parallelization` | choice | `parallel-10-jobs` | Parallelization strategy |
| `template_type` | choice | `original` | `original`, `worldgen`, or `apworld` |

**What turns a run red.** The test script exits 0 however many games fail their test, so a green run does not mean that
every game passed: read the results file on the results branch. In an `apworld` run, each combine job ends with
`scripts/test/check-apworld-results.py`, after the results are pushed. It fails the run, by name, for every allowlisted
game that was not installed and every installed game without a result row. Games on the template exclude list are
printed with their reason and do not fail it. With `delete_existing_results` unticked the run starts from older results,
and an old row can hide a game that is missing now: `combine-multiworld-single`, the job that then keeps old rows,
prints a warning.

---

## Fuzz Testing Workflows

### Test Spoiler Fuzz

**File:** `test-spoiler-fuzz.yml`

**Triggers:** Manual only

**Purpose:** Fuzz testing for spoiler log generation across all games.

**Inputs:**
| Input | Type | Default | Description |
|-------|------|---------|-------------|
| `runs_per_game` | number | `10` | Fuzz iterations per game |
| `generation_timeout` | number | `300` | Seed generation timeout (seconds) |
| `test_timeout` | number | `120` | Spoiler test timeout (seconds) |
| `seed` | number | `1` | Random seed for reproducibility |
| `delete_existing_results` | boolean | `true` | Clean results before testing |
| `debug_mode` | boolean | `false` | Test only Adventure/Clique |
| `test_apworlds` | boolean | `false` | Test APWorlds instead of bundled |
| `spoiler_mode` | choice | `minimal-spoilers` | Spoiler detail level |

---

### Test UT Fuzz

**File:** `test-ut-fuzz.yml`

**Triggers:** Manual only

**Purpose:** Fuzz testing for Universal Tracker integration.

**Which code it tests.** A dispatch at `main` syncs the results branch
`test-results-ut-fuzz-{mode}` from `origin/main` and tests that. A dispatch at any
other ref (`gh workflow run test-ut-fuzz.yml --ref <branch> …`) tests the DISPATCHED
commit, in a results branch of its own, `test-results-ut-fuzz-{mode}-<ref>` (the ref
with characters outside `A-Za-z0-9._-` turned into `-`), so a slice's gate run never
tests main's code or writes main's results. `test-ut-fuzz-single-game.yml`'s
`update_main_results` follows the same naming. The per-ref branches are bot results:
delete them once the slice has landed.

**Inputs:**
| Input | Type | Default | Description |
|-------|------|---------|-------------|
| `runs_per_game` | number | `10` | Fuzz iterations per game |
| `jobs` | number | `4` | Parallel jobs per runner |
| `timeout` | number | `60` | Generation timeout (seconds) |
| `seed` | number | `1` | Random seed |
| `delete_existing_results` | boolean | `true` | Clean results |
| `debug_mode` | boolean | `false` | Debug mode (Adventure only) |
| `test_original_ut` | boolean | `false` | Test original UT version |
| `prefer_native_ut` | boolean | `false` | Prefer native UT support |
| `test_apworlds` | boolean | `false` | Test APWorlds |

---

### Test Multiworld UT Fuzz

**File:** `test-multiworld-ut-fuzz.yml`

**Triggers:** Manual only

**Purpose:** Test Universal Tracker with multiworld assembly.

**Inputs:**
| Input | Type | Default | Description |
|-------|------|---------|-------------|
| `runs_per_test` | number | `3` | Runs per game addition |
| `seed` | number | `1` | Base random seed |
| `max_players` | number | `10` | Maximum players |
| `clean_start` | boolean | `true` | Clean before starting |
| `debug_mode` | boolean | `false` | Debug mode |

---

### Test World Generator

**File:** `test-world-generator.yml`

**Triggers:** Manual only

**Purpose:** Test world generator consistency.

**Inputs:**
| Input | Type | Default | Description |
|-------|------|---------|-------------|
| `seed` | number | `1` | Seed for testing |
| `test_mode` | choice | `both` | `canonical`, `random`, or `both` |
| `delete_existing_results` | boolean | `true` | Clean results |
| `debug_mode` | boolean | `false` | Debug mode (Adventure only) |

---

## Other Workflows

### Build & Deploy

| Workflow | File | Purpose |
|----------|------|---------|
| Build | `build.yml` | Build validation |
| Deploy GH Pages | `deploy-gh-pages.yml` | Deploy to GitHub Pages |
| Generate Presets | `generate-presets.yml` | Generate preset files |
| Docker | `docker.yml` | Docker image builds |
| Release | `release.yml` | Release automation |

### Code Quality

| Workflow | File | Purpose |
|----------|------|---------|
| JavaScript Unit Tests | `unittests_frontend.yml` | Parallel jobs: `JavaScript Unit Tests (Vitest shard k/N)` + `JavaScript Unit Tests (slow Vitest shard k/4)` (⚖ the maintainer 2026-12-13, "Maybe 4"; was one `slow Vitest` job) (`test:unit` + `test:unit:slow` via `scripts/test/run-slow-shard.mjs`, longest-first off `scripts/test/slow-shard-costs.json` — `ciSummary.js` finds the suite rows by those names, and a pre-2026-12-13 run's single slow job still reads), `Train-tier Vitest (shard k/5)` (⚖ the maintainer 2026-12-13, Refresh + 5 shards; was k/3) (`scripts/test/run-train-shard.mjs`; js-land/** train pushes, main and `-f train=true` / `-f train_only=true` dispatch only — ⚖ the maintainer 2026-11-02, 2026-11-08; the name stays outside the suite's), `Headless procgen gates` (`ci-gates.mjs`), and the browser gate shard matrix |
| CodeQL Analysis | `codeql-analysis.yml` | Security analysis (weekly + dispatch; no push trigger since 2026-10-21) |
| Strict Type Check | `strict-type-check.yml` | TypeScript type checking |
| Scan Build | `scan-build.yml` | Static analysis |

### Utilities

| Workflow | File | Purpose |
|----------|------|---------|
| Analyze Modified Files | `analyze-modified-files.yml` | Change analysis |
| Label Pull Requests | `label-pull-requests.yml` | Auto-labeling |
| CTest | `ctest.yml` | C++ testing |

---

## Result Branches

Each workflow mode saves results to a dedicated branch to prevent concurrent runs from overwriting each other:

| Branch | Workflow | Content |
|--------|----------|---------|
| `test-results-original` | Test All Sequential (original) | Spoiler/multiclient/multiworld results |
| `test-results-worldgen` | Test All Sequential (worldgen) | Spoiler/multiclient/multiworld results (worldgen) |
| `test-results-apworld` | Test All Sequential (apworld) | Spoiler/multiclient/multiworld results (apworld) |
| `test-results-spoiler-fuzz` | Test Spoiler Fuzz (bundled) | Spoiler fuzz results |
| `test-results-spoiler-fuzz-apworlds` | Test Spoiler Fuzz (apworlds) | Spoiler fuzz results (apworld) |
| `test-results-ut-fuzz-{mode}` | Test UT Fuzz (bundled) | UT fuzz results (mode = original, original-seeded, worldgen, pickle, hybrid) |
| `test-results-ut-fuzz-apworlds-{mode}` | Test UT Fuzz (apworlds) | UT fuzz results (apworld) |
| `test-results-multiworld-ut-fuzz` | Test Multiworld UT Fuzz | Multiworld UT fuzz results |
| `test-results-world-generator` | Test World Generator (both) | World generator results |
| `test-results-world-generator-canonical` | Test World Generator (canonical) | Canonical world generator results |
| `test-results-world-generator-random` | Test World Generator (random) | Random world generator results |

---

## Common Patterns

### Parallelization
Most test workflows split work across 10 parallel runners for faster execution.

### Caching
Workflows cache:
- Python virtual environments
- Node.js dependencies
- Playwright browsers

### APWorld Support
Several workflows support testing with APWorlds via the `test_apworlds` input.

### Debug Mode
Most workflows have a `debug_mode` option that tests only Adventure.yaml for quick iteration.
