# Cloud report: rules-credit-checked

**Done.** An event and its credits are now checked together, in both directions, on every path that can check a location. The
event's item is counted once. No rule, preset, atlas, sidecar or table changed.

- Base: `origin/rules-near-side-fixes-land` = `0956a04c86a29422a6fe2a8652e43150242f40d5` (`origin/main` was
  `5eb2f3267710313a637be3c74512b0d104253293`, already inside it; nothing was merged).
- Branch `claude/credit-event-location-check-2b70ct`:
  - `c0b07ce0`: the tie, its tests, one line in the state-management guide.
  - `ebc17915`: campaign-frontier `sources`.
  - `dc905477`: evidence only. Then this report.
- **Last code commit: `ebc17915c3781d396abcf8e6e664f6f7af262e6b`.** Land that one, together with rules-near-side-fixes.
- **You still owe two CI dispatches** (refused here with HTTP 403): the train tier and `test-templates.yml`. See §7.
- Evidence: `CC/docs/cloud-reports/rules-credit-checked-evidence/` (`tools/`, `runs/`, `shots/`).

## 1. Answer table: every check path

**The single place:** `StateManager.checkedLocations`. It is now always a `TiedCheckedSet`
(`frontend/modules/stateManager/core/creditTies.js`). Adding a name also adds every place tied to it, and the property's setter
wraps any set that replaces it. There was no single function that every check went through: ten places write that set. So the tie
is in the set itself. The ties are built from `credit_of` when the rules load, for any game.

All tests are in `core/creditTies.test.js`.

| Check path | How it reaches the tie | Test |
|---|---|---|
| Real-game panel's collector (live flag, load, reconcile) | `checkLocation(event, true, true)` → `add` | "one forced check of …"; "the game's own flag … checks the pair" (both committed presets) |
| Maze runtime (`createObstacleEventCollector`) | the same call → `add` | "the maze's collector checks the pair …" |
| Click in the Locations panel, the maps or the Spoiler Checklist; the Loops queue; the bot | `user:locationCheck` → `checkLocation(name)`, not forced → `add` | "one unforced check (a click) …" |
| Batch check | `batchCheckLocations` → `add` | "a batch of checks …" |
| Collected on reach (an event with no `event_kind`) | `computeReachableRegions` → `add` | "collected on reach …" |
| Server sync, the whole list (connect) | `applyRuntimeState` replaces the set → setter | "the server's checked list …" |
| Server sync, news of one check | `applyRuntimeState` → `add`, or a forced `checkLocation` | the same row |
| Connect that names opened things (`offline.events`) | `beginKeptItems` / `takeOfflineInLogic` → `add` | "a connect that names the opened things …", "… learned things" |
| Loaded save (JSON) | `applyRuntimeState` replaces the set → setter | "a loaded save naming only …" |
| Rules reload that carries its state on | `restoreCarry` → `add` | "the same world loaded again …" |
| Re-derive after a reset (index 0, `/sync`) | the set stays; the items are added again, once per event | "a re-derive after a reset …" |
| The collector's own re-derive | `checkLocation` → `already_checked` | "the game's own flag …" |
| Spoiler replay in the worker (Run Full Test) | `checkLocation` → `add`; the credit's step adds nothing | "the spoiler replay …" |
| Spoiler replay on the page (Step) | the same, after a fix (§4) | `spoilerTest/eventProcessor.creditTies.test.js` |

`uncheckLocation` exists on the proxy, but the worker has no handler for it, so there is no un-check path.

## 2. What a player would notice

- **Collecting the event checks both lines.** Before, the credit stayed "Available" for ever. With *Show Checked* off (the
  default), both lines now leave the Locations panel.
- **The map tile turns grey.** Before, it stayed green after the event was collected, because the credit's square is drawn on
  top of its event's square.
- **The Spoiler Checklist's current sphere moves on.** Before, it stuck at sphere 8.3, L60's credit, for the rest of the game.
  This was not in the brief: with everything but the credits checked, the base reads `8.3, not complete` and the tip reads
  `16.2, complete` (`runs/current-sphere-*.txt`).
- **Clicking a credit that is in logic checks its event too**, even when the event itself is not in logic. That is the reverse
  direction the brief asks for. The item is then held once, and the game's own flag adds nothing later.

## 3. Measurements in the browser

`tools/credit-panels.mjs`, on `seedling_playthrough` AP_1 and `seedling_playthrough_maze` AP_1. Both presets, and both pairs (L60
and L101), gave the same readings. Raw output: `runs/panels-base.txt` and `runs/panels-after.txt`.
Base = `0956a04c`, tip = `ebc17915`, both clean trees.

| Point | Event card | Credit card, base | Credit card, tip | Map tile, base | Map tile, tip |
|---|---|---|---|---|---|
| At load, not reachable | "Unknown", grey `#333` | the same | the same | red | red |
| Reachable | "Available", green | the same | the same | green | green |
| Event collected | "Checked", black | **"Available", green** | **"Checked", black** | **green** (grey event under a green credit) | **grey** |

- **How each point was set up:** the probe adds every real item and checks every other `game_state` event, then collects the event
  with the runtime collectors' own call. It does not play the game. The flag → collector → state manager chain is covered by the
  unit rows, not by a tape: UNWITNESSED on the wasm game.
- **The panel header has no counts.** The only number there is the column count. The state manager's checked total goes from 42
  to 44 at the base and from 42 to 46 at the tip, when both events are collected.
- **"Unknown" for a location out of reach** is the panel's existing wording, the same for every location.
- **Screenshots:** `shots/<base|after>-<preset>-<L60|L101>-flag-0-<locations|map>-<1-load|2-reachable|3-event-collected>.png`.
  The clearest pairs are `…_maze-L60-flag-0-map-3-event-collected.png` and `…playthrough-L60-flag-0-locations-3-event-collected.png`.
  In the map shots the location is the **diamond** in the middle; the green cell beside it is an exit and stays green.
  The panel shots have *Show Checked* switched on.

## 4. The spoiler test

| Run | Base | Tip |
|---|---|---|
| `--game=seedling_playthrough --seed=1` | PASS, 95 of 95 events | PASS |
| `--game=seedling_playthrough_maze --seed=1` (reads the sphere log inside its rules) | PASS, 95 of 95 | PASS |
| Step button through the whole log (`tools/step-replay.mjs`) | 95 steps, passed | 95 steps, passed |

`seedling_er` has no sphere log, so the spoiler test does not cover it.

- **The two credit steps are 8.3 and 15.1, not 7.5 and 14.7.** At 7.5 and 14.7 the credits only become accessible. The log
  collects them at 8.3 and 15.1. The earlier report has the same slip.
- **How they are treated:** the event was checked at 6.3 (L60) and 14.1 (L101), so the credit's step finds its place checked and
  adds nothing. The replay compares accessible locations and regions. It does not compare checked state or item counts.
- **The tie broke the Step button, and that is fixed.** Step replays on the page, where a refused check is an error, so it stopped
  at 8.3 (`runs/step-replay-tie-only.txt`). `eventProcessor.js` now passes a tied place that is already checked. An ordinary
  location checked twice is still an error.

## 5. The item count

- **Archipelago's side holds 2** after both are collected: the log adds one copy at each step, and `max_count` is 2.
- **The frontend now holds 1.** At the base it held 2 if both places were checked, and 1 in normal play.
- **Nothing depends on the difference.** In the four presets one rule names either item: the exit `level_60__r5c9 → level_60__r5c0`,
  which asks for one copy (`runs/count-census.txt`). No rule names L101's. The replay does not compare counts, and the bounded
  tests pass.
- **A limit to know about:** a future rule that asked for two copies of a credited event's item would be met in Archipelago and
  never here. This is written in `creditTies.js`.
- **Four places could have counted twice** and do not: a second check, the re-derive, the connect that names learned things, and
  the carry over a rules reload. Each has a test.
- **Id-bearing credits:** the tie marks places locally and sends nothing to a server. Today's credits have no id, so there is
  nothing to send. A credit with a server id would need its own look.

## 6. campaign-frontier

- Only the playthrough rules md5 was stale: `61aaba39…` → `57487f8f…`. It was set by hand, because the producer has no source-only
  refresh. The map and sphere-order md5s already matched. `--write-frontier` was not run.
- `census-seedling-campaign.mjs --check-frontier --no-write`: `sources` FAIL → PASS, exit 1 → 0. Two rows SKIP, before and after,
  because the CI survey cache is not here.
- `regen-seedling.mjs` (check): every step OK (`runs/regen-check.txt`).

| Reader in CI | What it reads | Gates? |
|---|---|---|
| `scripts/procgen/recordingRoute.test.js` (JavaScript Unit Tests) | `recordingRoute` (path, md5, derivedAt, routeSteps) and `coverage.recorded`; not `sources` | yes |
| `frontend/modules/seedlingDemo/campaignChain.test.js` (same workflow) | chain, segments, arrivals, next step, coverage; not `sources` | yes |
| `seedling-survey.yml` | the whole file, `sources` included, through `--check-frontier` | no: its result is reported, not a red job |

So no gating CI job reads `sources`, which is why the stale value stayed green.

## 7. Gates

- **Mutants** (`tools/mutants.py`, `runs/mutants.txt`): 8 of 8 red. They include dropping the tie, each single direction, tying single
  adds but not replaced sets, and each of the double-count guards.
- **Bounded vitest at the final code:** 228 files, 5157 tests, all green (`runs/vitest-bounded.txt`). These are every default-tier
  file that names the state manager or a touched file, plus the plans-path guards.
- **`node --check`** on every touched file: clean.
- **CI at `ebc17915`:** both runs green.
  - JavaScript Unit Tests, run `50913652438`: 38866 passed, 7 skipped, 0 failed; the slow tier 871 passed; the procgen and
    browser gates passed. The train tier is skipped on a branch push.
  - unittests, run `50913652436`: success.
- **Browser regression mode, run here:** 66 of 66 passed (`runs/regression-after.log`). It is not `test-templates.yml`.
- **Owed by the planner** (dispatch refused, HTTP 403 "Resource not accessible by integration"):
  - `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/credit-event-location-check-2b70ct -f train_only=true`
  - `gh workflow run test-templates.yml -R PeerInfinity/Archipelago-CC --ref claude/credit-event-location-check-2b70ct`
- No personal-info override was used. No submodule pointer moved. The game itself was not run, so no `WASM_PAGE` is quoted.
