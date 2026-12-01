# The Playback Bot's planned path on the Region Graph (slice bot-plan-path)

⚖ **The user, 2026-11-30T02:26:21.441Z:** *"I want to update the playback bot so that it stores a queue of the actions it
currently has planned to reach its next goal, of either reaching a location check or an unexplored exit. I want to update
the region graph to mark the planned path on the region graph. We already have something like this set up for Loop mode.
I want to also be able to display the playback bot's planned path outside of Loop mode."*
⚖ **2026-11-30T02:39:23.575Z:** order "Quick wins first" (this is item 3, after the defaults and the discovery bot).

Branch `bot-plan-path`, cut at origin/main `d78f5780df` (train 255-r2: bot-discovery-mode, bot-jta-bundled-red and
region-graph-defaults-autolayout all on it). Planner: archipelago-cc-23. Reviewer / landing queue: js-26.
Shots and their measurements: [`plan-path-shots/`](plan-path-shots/) (`measurements.json`, and the script `shots.mjs`).

## What changed

**The bot's plan** (`frontend/modules/playbackBot/botPlan.js`, pure; wired in `playbackBotUI.js`). The bot holds its
current plan as plain data, read through `bot.getPlan()` (a copy; `null` = no plan):

```
{ source: 'discovery' | 'sphere', currentRegion, reason,
  goal: {kind: 'location', region, location} | {kind: 'exit', region, exit, to: string|null},
  path: Entry[] }
```

`path` uses Loop mode's own entry shape: `{type: 'regionMove', sourceRegion, destinationRegion, exitUsed,
instanceNumber}` for each hop still to take, then, for a location goal, `{type: 'locationCheck', locationName,
sourceRegion, goal: true}`. For an exit goal, its last regionMove is the goal (`goal: true`). An exit whose destination
the bot does not know has `destinationRegion: null, destinationKnown: false`. Nothing reads where that exit really leads.

| When | The plan |
|---|---|
| the bot chooses a goal (every replan) | replaced whole |
| a hop lands (`onRegionMove`, the head's exit or destination) | its head is dropped and `currentRegion` follows (it **shrinks hop by hop**) |
| the goal exit itself lands / the goal check lands while not walking | `null` (done) |
| Stop, Reset (a new world resets the bot), finished, an error stop, a target-source change, discovery mode turned off | `null` |

**The event** `playbackBot:planUpdated`, published by `playbackBot` (registered in `playbackBot/index.js`) **only when
the plan changes** (compared by content). The payload is the plan, or `{source, currentRegion, reason: '', goal: null,
path: []}` when it clears. The public function `playbackBot.getPlan` lets a Region Graph panel mounted later read the
current plan. The event is listed in `docs/json/developer/modules/regionGraph.md` (Events Subscribed To). There is no
separate event census in the repo: registration plus the module docs is how events are declared.

**Which sources plan** (scope 4, the planner's GO: yes, display-only):

- `discovery`: the plan comes from `planDiscoveryGoal` (its hops, plus the goal).
- `sphere` ("Sphere log, in order"): the route `_planRoute` **already computed** to choose its next exit, published after
  the choice. There is no new pathfinding, and the walk's choices and publishes are byte-identical (see Proof). A route
  whose next step is a RESTART or an obstacle BREAK step shows the goal with no hops: those steps are not walks.
- `reachable` (the timer) and Manual walk-to: no plan. Loop mode: `loopModeRunner` publishes none. The bot's walk there
  is the Loops queue, which the graph already draws through `gameState:pathUpdated`.

**The Region Graph** (`frontend/modules/regionGraph/botPlanLayer.js`) draws the plan in its own classes. Loop mode's
`in-path` / `path-single` / `path-multiple` are never read or written.

| Class | On | Look |
|---|---|---|
| `bot-plan` | each region on the plan (incl. the bot's own) | magenta `#ff4dd2` **ring outside the node** (an `outline`: width 4, offset 2, 0.85). Nothing inside the node changes: a map-look cell's art stays clean |
| `bot-plan` | each planned hop's edge | dashed magenta line, width 4, with a magenta halo (5 / 0.55) |
| `bot-plan-goal` | the goal's region (location goal) / the goal exit's destination (known) / the region an unknown goal exit leaves | thicker, opaque ring (width 7, offset 2), ` ◎` after the label |
| `bot-plan-goal` | an exit goal's own edge (known destination) | width 5, halo 7 / 0.75 |
| `bot-plan-unknown` | the region a `???` exit leaves | ` → ???` after the label; **nothing beyond it is marked** |

**Beside Loop mode's path.** Both paths can be on screen together. A region on both keeps Loop's purple border and
`(n)` count inside the magenta ring. An edge on both keeps Loop's **solid purple line** (`edge.in-path.bot-plan`
restores it), and the magenta halo runs round it. Outside Loop mode the purple path is the gameState path (the walk so
far), and the magenta one is where the bot is going next. See
[`loop-mode-both-paths-staged.png`](plan-path-shots/loop-mode-both-paths-staged.png) and
[`adventure-part-way.png`](plan-path-shots/adventure-part-way.png).

**Labels.** The suffix is a label style **bypass** holding the literal string. Two simpler forms were measured in the
browser and failed:
- A stylesheet rule (`label: data(botPlanLabel)`) loses to the zoom-based label visibility, which appends
  `node.region { label }` rules after every stylesheet rule.
- A `data(…)` mapper inside a bypass resolved to the base label.

The bypass is refreshed whenever a label is rewritten (Loop's path update, a snapshot, the zoom label pass), and removed
when the mark goes. Under the **map node look** (the new default, `merged` + "Region map cells"), the look hides labels
with a `text-opacity: 0` bypass. A marked map node shows the suffix alone (`→ ??? ◎`), with the look's 0 lifted while
it is marked and restored on clear. The plan redraws after the map look on a rebuild and after a look change.

**A ring OUTSIDE the node, never over the art** (archipelago-cc-23's fix before landing). The first tip marked nodes
with an underlay halo. The map look draws the room art on a canvas UNDER Cytoscape's and makes the map node's body
transparent, so the underlay was drawn over the art and tinted the whole cell. Node marks are now `outline` rings
(Cytoscape 3.33.1), drawn outside the node's bounds only. The vitest pin holds that node marks carry no `underlay-*` or
`background-*` property.
**Pixel pin** (`plan-path-shots/measurements.json` → `seedling.pixelPin` / `phone.pixelPin`): real screenshots of the
marked seedling_playthrough cell at the map look, with the plan drawn and with the toggle off.

| point | Δ, desktop | Δ, 390 px phone |
|---|---|---|
| cell art, a quarter in from the corner | **0** (`[48,149,30]` both) | **0** |
| bottom middle of the cell | **0** | **0** |
| a 24-px strip across the cell's right edge (the control) | **210** | **210** |

The art's pixels are untouched and the ring is there. (Sampling Cytoscape's own layer canvases in page read all-zero
even on node borders, so the pin uses page screenshots.) The Adventure graph look still reads: see
`adventure-part-way.png`.

**The colour is measured, not assumed** (the planner's edit 2). The proposed amber `#f0932b` was checked against every
`#rrggbb` used by the Region Graph, the Region Map and discovery styling (saturation > 0.3, lightness 0.2–0.85), by hue
distance:

| candidate | hue | nearest colours in use |
|---|---|---|
| `#f0932b` amber | 32° | `#ffb37f` Region Map "up" link **7°**, `#c9a227` mixed-locations node **14°**, `#8a701a` **14°** |
| `#00cec9` cyan | 179° | `#4fc3f7` the Region Map's own **path outline 20°** |
| `#e84393` pink | 331° | `#a84444` inaccessible 29° |
| **`#ff4dd2` magenta (chosen)** | 315° | the dim reds (`#a84444`, `#7a3030`, `#6b2e2e`) **45°**, and far lighter than them |

Amber would sit on the gold "mixed" node as a ring of nearly the same hue. Magenta is at least 45° from every
colour in use, and 67° from Loop's purple `#6c5ce7`. The shots show it reading over the map-look cells (Seedling,
desktop and phone) and over the plain graph.

**Work only where it is seen** (the planner's edit 1, learned from the defaults slice):
- A hidden Region Graph panel only **stores** the last plan (and counts a deferral). It draws once on the next show,
  after the hidden-work flush, or when the toggle goes back on.
- An empty payload with nothing drawn does nothing at all.
- A rebuild redraws a held plan.
- The `settings:changed` handler returns early for the toggle's key, so the toggle never triggers a rebuild.

**The toggle:** setting `moduleSettings.regionGraph.showBotPlan`, declared in the Region Graph's settings schema
(`SHOW_BOT_PLAN_SCHEMA`, `type: boolean, default: true`; the schema's default is the only default). Its checkbox is
**"Show the Playback Bot's planned path"**, in the graph's Controls under *Use grid positions*. Off clears the marks but
keeps the plan; on draws it again.

User docs: `docs/json/user/modules/regionGraph.md` (the colour table, the checkbox) and
`docs/json/user/modules/playbackBot.md` (*The planned path*).

## Proof

### Vitest (frozen fixtures)

`frontend/modules/playbackBot/botPlan.test.js`, 13 rows. The pure helpers, then headless whole runs on Adventure seed 1
(`testkit/adventureWorld.js`):
- discovery: **61 plan events, 13 shrinks** (a plan followed by itself minus its head, in the region the head led to),
  **34 distinct goals**. The first plan is `Menu --GameStart--> ???`. No two consecutive payloads are equal, and the
  last is the empty payload with `getPlan() === null`.
- stop, reset (the panel resets the bot on a new world) and a source change each clear the plan.
- determinism: the same run twice gives identical plan events.
- **display only:** the discovery run with the plan sink and without it publishes identical actions, goals and status.
  The same holds for the sphere run, where each plan ends in its goal's check and its first hop is an exit the walk
  then takes.

`frontend/modules/regionGraph/botPlanLayer.test.js`, 14 rows, on a frozen copy of Adventure seed 1's regions
(`fixtures/bot-plan/adventure.regions.json`), through the panel's own builder on a headless Cytoscape:
- the exact marks for a two-hop location goal and for a known exit goal.
- **the `???` case:** the graph data knows `Menu --GameStart--> Overworld` (the edge is drawn), yet only `Menu` is
  marked and no marked element or label names `Overworld`. Two regions deep, `CreditsRoomFarSide` is never marked
  either.
- **Loop mode's path is pinned** (`fixtures/bot-plan/loop-path.pin.json`: Loop's classes and labels for a 4-move path,
  `Overworld (2)` etc.). They are identical with no plan, with a plan overlapping it (1 shared edge), after Loop's path
  is redrawn under the plan, and after the plan clears, when the whole element set is byte-identical to Loop alone.
  **Before / after:** the same pin passes at the base `d78f5780df`, run in a throwaway worktree with only the new files
  copied in.
- a hidden panel makes **0** `cy.batch` / `cy.elements` calls for two plans and draws once on show (a second show does
  nothing); an empty payload with nothing drawn makes 0 calls; the toggle; a rebuild redraws; the map look (suffix
  alone, the `text-opacity` bypass lifted and restored); the merged view (frozen seedling_playthrough: a plan through
  group nodes marks no self-loop); determinism.

Bounded run (⚖ 52): `npx vitest run frontend/modules/playbackBot/ frontend/modules/regionGraph/ <every test importing a
touched file, the storage / docs / testCases censuses> --maxWorkers=3` → **73 files, 1239 tests, 0 failed** at the code
tip.

### In-app

New row **`playback-bot-plan-path-adventure`** (category *Playback Bot* → batch `playback-bot`, on push). This is an
**enrolment of one row**. Setup: Adventure in direct play, loop mode off, discovery mode on (walk-to-reveal, session
overrides set and cleared by the row), the discovery source, the Region Graph on screen. The bot is stepped until the
run has shown a `???` plan and a 2+-hop plan and the bot is mid-route. Then the row checks:
- at **every** `playbackBot:planUpdated` (39 events, 23 with a goal), the graph's marks equal what the ruling says the
  plan marks: **0 mismatches**, and **0 peeks** (no unknown destination's real region marked).
- the plan is held part-way and drawn; **Stop** leaves no plan and **no mark**.
- with **the toggle off** a plan is held and nothing is drawn; back on, it is drawn again.

Local: unbundled **PASSED 6.8–7.0 s**, bundled **PASSED 10.6 s**.

### CI at the tip

**Re-tip after the ring fix: code tip `f5d5e16376`** (the report commit after it changes only `CC/docs/playback-bot/`):

- **JSUT** (run 46486247281): 1507 / 31145, 0 failed. This is the same +2 / +28 as below; the ring fix adds assertions
  inside an existing row. **unittests** (46486247214): success.
- **TT ×2**, every job success in both: run 46486244280 and run 46486330808. **playback-bot on the bundled boot**
  (46486249434): success, 25 / 25. Unbundled playback-bot is in both TT runs: 25 / 25 each. Locally,
  `playback-bot-plan-path-adventure` PASSED 6.9 s at this tip.
- Spans (`check-batch-headroom.js`, every one HEADROOM OK), against main's last-3 medians:

| batch | main median | tip samples | Δ |
|---|---|---|---|
| fast | 338.5 | **344.8 / 338.6** | +6.3 / +0.1 (all four tip samples, both tips: 359.4 / 346.8 / 344.8 / 338.6, median 345.8, +7.3) |
| fast, bundled | 335.2 | 338.1 / 347.0 | +2.9 / +11.8 |
| playback-bot | 238.9 | 220.1 / 223.3 | −18.8 / −15.6 |
| playback-bot, bundled | — | 224.0 | — |
| seedling-js (51-row roster: main d78 338.9) | 310.8 | 337.7 / 325.8 | −1.2 / −13.1 vs the same roster |

- `test_region_graph_click_default` in-batch: fast **7.5 / 7.3 s**, fast-bundled 5.4 / 6.5 s (main's newest in-batch:
  8.1 s; repeat=8 solo below: tip 4.0 vs main 4.4). `playback-bot-plan-path-adventure`: 6.2 s in all three runs.
- origin/main has since moved to `ccb37d1543` (train 257, AN-MYST-2). `git merge-tree` of the tip onto it is **clean**.
  The only file both sides touch is the substrates config, and it merges without conflict.

**First tip, `dd69c72ec2`** (superseded by the re-tip; kept for the record):

- **JSUT** (run 46478638815, every job green): suite **1507 files / 31145 tests, 0 failed**, slow battery 41 / 469. Main
  `d78f5780df` (run 46454161284) has 1505 / 31117, so **+2 files / +28 tests**, all mine, from the per-file diff of the
  shard logs: `botPlan.test.js` +13, `botPlanLayer.test.js` +14, and `regionView/nodeSelectedRetired.test.js` 42 → 43
  (it adds one row per Region Graph source file: `botPlanLayer.js` is new).
- **unittests** (run 46478639008): success.
- **TT**, dispatched at the tip (run 46478657156, read job by job), every job success: ALTTP spoiler & regression, fast,
  fast (bundled boot), seedling-js, seedling-js-solver, seedling-wasm, playback-bot, apworld, on-push resolver.
  Re-sampled once (run 46480718313): every job success again.
- **`playback-bot` on the bundled boot** (manual, run 46478662737): success, 25 passed / 0 failed. Both boots of
  `playback-bot` are green: the bundled JtA rows fixed on this main stay green.
- **`tutorials-tracker`** (manual, run 46478666812): success, 9 / 9.

**Timing guard** (span from `check-batch-headroom.js` on each results artifact; main = the last 3 main TT runs
46467691446 / 46420900177 / 46406633120):

| batch | main spans (median) | tip, sample 1 / re-sample | Δ vs median | headroom |
|---|---|---|---|---|
| playback-bot | 210.6 / 238.9 / 245.6 (**238.9**) | 226.0 / 240.3 | −12.9 / +1.4 | OK 38–40 % |
| playback-bot, bundled | (no main TT leg) | 241.7 | — | OK 40 % |
| fast | 341.2 / 317.6 / 338.5 (**338.5**) | 359.4 / 346.8 | +20.9 / +8.3 | OK 58–60 % |
| fast, bundled | 335.2 / 339.1 / 327.5 (**335.2**) | 346.7 / 351.1 | +11.5 / +15.9 | OK 58–59 % |
| seedling-js | 338.9 / 310.8 / 306.6 (**310.8**) | 334.8 / 335.0 | +24.0 / +24.2 → **−4.1 vs the same roster** | OK 56 % |
| tutorials-tracker | — | 45.1 | — | OK 8 % |

- **seedling-js: the +24 s is main's roster, not this slice.** The newest main (`d78f5780df`, train 255) added a 51st
  seedling-js row (`seedling-js-runtime-bot-discovery-first-goals`). The two older mains in the median ran 50 rows
  (310.8 / 306.6 s; three earlier mains with 49 rows: 324.3 / 308.6 / 310.5). Against the same 51-row main (338.9 s) the
  tip is **−4.1 s**. Per row, no seedling-js row moved more than +1.3 s against main's medians.
- **The one row over +5 s:** `test_region_graph_click_default` (defined in
  `frontend/modules/tests/testCases/regionGraphPanelTests.js`), in the fast batch: 10.5 / 8.9 s vs main's 3-median
  4.8 s. Main's own newest sample is already 8.1 s, which is the open +3.5 s follow-up. **Attribution by repeat=8 (solo,
  CI):** tip median **4.0 s** (3.9–4.2, run 46480722884) vs main median **4.4 s** (4.3–5.0, run 46480727399): Δ
  **−0.4 s ≤ 0.5 s = noise**. A local A/B, 3 runs each, gave base 12.0 / 12.6 / 9.7 vs tip 13.9 / 10.2 / 12.0 (median Δ
  0.0). The in-batch reading is that row's variance, not this slice's cost.
- **The added row's own cost:** `playback-bot-plan-path-adventure` 6.2 / 6.4 s in CI (local 6.8–7.0 unbundled, 10.6
  bundled). It is the playback-bot batch's only new row. Every other playback-bot row is within +3.0 s of main's
  median, and the batch's sum of rows moved −12.1 / +2.3 s.

### Shots ([`plan-path-shots/`](plan-path-shots/))

| Shot | What it shows |
|---|---|
| [adventure-part-way.png](plan-path-shots/adventure-part-way.png) | Adventure, discovery source, 21 steps in: the plan `Overworld → BlackCastle → ???` (goal: the untaken `BlackCastleVaultEntrance`). Overworld has the ring; BlackCastle has the thick ring and `→ ??? ◎`; the hop's edge keeps the walk's purple line inside the magenta halo. The grey `?` neighbours are the discovery placeholders: the vault is not marked |
| [adventure-after-stop.png](plan-path-shots/adventure-after-stop.png) | the same graph after Stop: no magenta left |
| [seedling-first-goal.png](plan-path-shots/seedling-first-goal.png) | seedling_playthrough at the new defaults (merged, Region map cells), discovery source: the first real goal, an untaken exit of `level_0` to `???`. The ring sits outside the map cell; the cell's art is untouched (the pixel pin below) and shows `→ ??? ◎` |
| [phone-390-seedling.png](plan-path-shots/phone-390-seedling.png) | the same at 390 × 844 (`scrollWidth` 390 = `innerWidth`: no horizontal scroll) |
| [loop-mode-both-paths-staged.png](plan-path-shots/loop-mode-both-paths-staged.png) | **STAGED.** Loop mode on, a 4-move Loops queue (purple), and a plan published on the bot's event (magenta) overlapping it on Overworld–BlackCastle. The real bot never draws both in Loop mode: discovery does not play Loop mode, and the Loop runner's plan IS the purple path. Measured: 3 purple edges, 1 shared edge with both classes |

## Re-merge onto origin/main `19d09110af` (train 259-r2: AN-MYST-3 + ai-disclosure)

The slice was re-gated on a merge, `9c44ca0272`. Its diff against `19d09110af` is the same as the slice's own diff
against `d78f5780df`: 28 files, +3480 / −3. For every file both sides touched, the +/- lines hash identically.

**The one conflict** was `frontend/modules/playbackBot/index.js`, in two hunks. In both, each side only adds lines.
The fix keeps both sides, main's lines first:

| Hunk | This slice (HEAD) | AN-MYST-3 (origin/main) | Result |
|---|---|---|---|
| imports | `import { PLAN_UPDATED_EVENT } from './botPlan.js';` | `import { LOOP_RUN_FAILED_EVENT } from './loopModeRunner.js';` | both, AN-MYST-3's first |
| `register()`, after `registerEventBusPublisher('playback:command')` | the `⛓ BOT PLAN` comment, `registerEventBusPublisher(PLAN_UPDATED_EVENT)`, `registerPublicFunction?.('playbackBot', 'getPlan', …)` | the `AN-MYST-3` comment, `registerEventBusPublisher(LOOP_RUN_FAILED_EVENT)` | both, AN-MYST-3's block first |

**Auto-merged files:**
- `playbackBotUI.js`: AN-MYST-3 adds the loop runner's `onFailed`.
- `playbackBotPanel.js`: AN-MYST-3 adds the `LOOP_RUN_FAILED_EVENT` import and the `onFailed` dep.
- The substrates config: AN-MYST-3 adds 22 lines of rows.

Each file carries this slice's lines byte-identically. Main's changes run on the loop runner's failure path, which
never touches the plan.

| Gate at `9c44ca0272` | Result |
|---|---|
| Bounded vitest (playbackBot/, regionGraph/ + 5 importers, `--maxWorkers=3`) | 42 files, **687 / 687** |
| `node --check` playbackBotTests.js | ok |
| playback-bot, local, ES / bundled | **27 / 27** each (plan-path row 7.2 s / 6.8 s) |
| JSUT (push run 46538977546) | **1508 / 31188**, 0 failed; slow 41 / 469 |
| TT dispatch 46538975008 | every job green: spoilers, fast, fast (bundled), seedling-js, seedling-js-solver, seedling-wasm, playback-bot, apworld |
| playback-bot bundled (manual 46538991838) | green |
| tutorials-tracker (manual 46538982425) | green |
| unittests (push 46538977593) | green |

A plain `-f batch=playback-bot` dispatch to the manual workflow (46538978683) is refused by name. playback-bot is an
on-push batch, so TT runs its ES boot. That refusal is not a test result.

**Headroom.** Main's figure is the median of its last 3 TT runs (`19d09110af`, `ccb37d1543`, `d78f5780df`):

| Batch | Main median | Merge | Δ |
|---|---|---|---|
| fast (ES) | 345.2 s | 325.9 s (54%) | −19.3 s |
| fast (bundled) | 335.2 s | 358.7 s → re-sample **325.0 s** (54%) | +23.5 s → **−10.2 s** |
| playback-bot | 220.2 s | 226.9 s (38%) | +6.7 s |

The first bundled fast span was over +20 s. The one re-sample (the same job re-run) came in under main's median, so
the +23.5 s was runner noise.

## Final merge onto origin/main `e2403ea6b4` (train 262: pull-disc)

This is the one merge for train 263, `acca2cdc56`. It takes in trains 260 (P2), 261 (AN-MYST-4) and 262 (pull-disc)
and has **no conflicts**. The 259 resolution of `playbackBot/index.js` above stands.

Against `e2403ea6b4`, the diff is the same 28 files as at `d94400952a` against `19d09110af`, and every file's +/- lines
hash identically. The report section above adds 46 lines (+3526 / −3).

Main changed only one of these 28 files since 259: the substrates config, where AN-MYST-4's rows sit beside this
slice's row. It auto-merged and parses.

After `git submodule update`, every submodule matches main's pins. P2 moved the wasm, browser and vendor/seedling pins,
and AN-MYST-4 moved mystery-clue-game. This slice changes none of them.

| Gate at the merge | Result |
|---|---|
| Bounded vitest (playbackBot/, regionGraph/ + 5 importers, `--maxWorkers=3`) | 42 files, **687 / 687** |
| `node --check` playbackBotTests.js | ok |
| playback-bot, local, ES / bundled | **28 / 28** each (plan-path row 6.6 s / 6.7 s) |

JSUT, unittests and TT run at the pushed tip, which includes this report commit. Their run ids and headSha are in the
packet.

## Gates

- Ancestry: origin/main `e2403ea6b4` = `git merge-base HEAD origin/main` at the merge `acca2cdc56`. **0 gitlinks** in
  the diff (28 files).
- Closure ∩ diff = **∅**. The closure comes from `node scripts/procgen/seedlingDerivedRuleTable.js
  --print-engine-closure` at the merge: 42 files, engineMd5 `8626ed2f79ca3dd501c2df8e0777e469`. It moved from 259's
  `6c8cd751` through main's own changes, not this slice's. engineMd5 at the merge = origin/main's: the 17 outer files
  have the same blobs on both, and the 25 `shared/` files sit behind the same gitlink `25e70347b5`, checked out clean.
- Lab-owned `procgenCore/mapCamera.js`, `regionLayout.js`, `regionLayoutResolve.js`: not touched. `shared/` (submodule):
  not touched. `mapLookLayer.js` gains one read-only export (`MAP_SCRATCH_KEY`).
- No tracked file cites the gitignored plans directory; nothing under `CC/docs/cloud-reports/`, root `cloud-report-*` or
  `fuzz_output/`.

## Notes for later

- The Region Map does not draw the plan (out of scope; the event and `getPlan` are ready for it).
- An exit goal with a **known** destination marks that destination as the goal node. An unknown one marks the region it
  leaves, with `→ ???`.
- Location nodes appear only on hover / zoom. When one is drawn, a location goal also marks it and its edge (the
  in-app row compares region marks only).
