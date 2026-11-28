# AN-MYST-2: the mystery case's question is the world's goal, and the Playback Bot plays to Victory through the page (as-built)

Session `actionnodes-mystery-goal` (Opus), 2026-11-27/28, for planner `concept-library-content-planning-6`. Branch
`an-myst2` on main `4abdde5449` (which holds T232 mystery-placement, T234 AN-MYST-1 and T240 with mystery-bot-page and
mystery-save-key). Code commit `a849058332`, walk + docs + screenshots `9470343ab9`, then this report.

## 1. Robert's rulings, and the planner's

- **The launch (2026-11-27):** "One slice, goal + solver + walk (Recommended)".
- **The goal design (2026-11-26):**
  - Q1 "Page questions only (Recommended)";
  - Q2: "The mystery game already has its own automated solver. I want to set up the playback bot to use that.";
  - Q4 "Visible, with controls";
  - Q5 "Full: papers + requires (Recommended)";
  - Q6 "Load + bot plays to Victory (Recommended)".
- **The planner's rulings during this slice:**
  - ASK 1 YES: a Case region with an `action_nodes` sidecar, payload kind `case`, not Menu.
  - ASK 2 was ruled, then WITHDRAWN (see Q-C below).
  - ASK 3, ASK 4 and ASK 5 were withdrawn once mystery-bot-page's work was known (§ 2).
  - The hook was approved with mpa-2's two changes, plus "the wait keys on the question actually sent".
  - Q-A YES: the `botSolvePace` setting.
  - Q-B YES: an optional `loopBot.onStop`.
  - Q-C was NOT OK. The planner's ruling: "a graph whose mystery block declares any non-goal question, or any `requires`, is REFUSED … There's no partial support." See § 10.
- **The base.** The slice parked for a WSL restart and resumed on main `4abdde5449`, the first main holding all three
  trains.

## 2. The answers, quoted

**mystery-template-forms** (the page's owner; read at page main a98988b):
1. *"IN FLIGHT: nothing."* Six commits since 35bb7fe bear on us: 7d34080 (a host with no server), f175ce5
   (`question`, `instant`), *"0ab1a32 (the reader works in a frame that is not drawn: at your pin it fails with "could
   not be read / gate held" whenever the frame is hidden behind another panel)"*, ddd2a1c, c37bf3a and 24cbc12. *"Build
   against 24cbc12 or later."*
2. *"CONNECTED: the page tests only `st.connected` (truthy) and `st.version` … From 7d34080 … `connected: false` with
   `game` beginning `offline:` is treated as connected … the save key is derived from `game` … list in `solved` every
   question your local checks hold."*
3. *"TIMING: dropped, silently. The handler is set only after the first connected state and the page's load … Safe
   today: send, and if no `mystery:autoSolveStatus` comes within about a second, send again … a repeat WITH `question`
   while it runs is answered `failed`."*
4. *"send `story` … `fast`: the first status is always `running`, never `done` first … `instant` … is `fast` with no
   strip at all … Moves are made through the page's own controls, so it takes page time."*
5. *"STOP: confirmed … A click in the host page never reaches it … `{story, stop: true}` ends it with `stopped`."*

**mystery-planning-archipelago-2** (the host's owner):
- On the collision: *"mystery-placement (TRAIN 232 …) moves the pin 35bb7fe → 7d34080. mystery-bot-page … moves it to
  24cbc12 — exactly your target … Suggest you do NOT move the pin yourself."* And: *"mystery-bot-page already has one
  [driver] … A second driver would race it on the same page … Please extend this controller for AN-linked worlds rather
  than add a parallel sender."*
- On the hook: *"(1)–(3) YES, with two changes. (a) solveQuestion shares the ONE walk slot with walkTo … return `false`
  + `lastRefusal` on a refusal like walkTo … (b) `walk.regionId` drives `walking()` → … inOffice … make sure your
  lock/inOffice reading for AN worlds is what you want."* *"Keep my controller tests and the 9 mystery rows as your
  STOP gate."*
- On the game id: *"Robert ruled 2026-11-27 (this session): "Yes, its own slice" — I give each world its own offline
  save name, for every world (AN included)."* That slice landed as mystery-save-key (on main at the base). The Same
  Monday's offline game is `offline::<worldFingerprintOf>:1`: today `offline::194884ac1baeedc2:1`, which moved with the
  re-record. No row asserts the literal.

**The pin.** This slice moves no pin. It is `24cbc121ee` at the base, which contains 0ab1a32 and 7d34080 (both
`merge-base --is-ancestor` measured). same-monday's `visits.json` is still `f778f1b06ee9`.

## 3. The format

**The graph** (`graphs/same-monday.json`): the `mystery` block loses `goal: {node, question}` and gains
`questions: {<question id>: {name}}` plus `goal: <question id>`. The `question` node (kind `goal`) is gone. The validator
(`actionGraph.js`) changes in four ways:
- "no goal node iff `mystery.goal` is set" (`GOAL_NOT_ONE`, the message names the question);
- a question's name is claimed in the world's one name space;
- a node named `Case` is refused;
- a declared question other than the goal is refused as `mystery-pool-decision-pending`.

No other format addition. **Not in the graph:** the rules. They come from the case's export.

**The case logic** (new `actionNodes/mysteryCaseLogic.js`):
- `caseLogicOf(visits)` reads `<case>/visits.json` in either shape: `questions: [{id, ways: [{papers, requires}]}]`, or
  the earlier flat `goal.papers` (each set a way with no `requires`). Lists come back sorted.
- `questionsOf(graph, logic)` maps it through `mystery.papers`. It refuses by name:
  - `mystery-logic-missing`;
  - `mystery-other-goal`;
  - `mystery-undeclared-question`;
  - `mystery-question-without-ways`;
  - `mystery-unmapped-paper`;
  - `mystery-unknown-requires`;
  - `mystery-pool-decision-pending` (any `requires`, any non-goal question).
- The compiler stays pure. The CLI's `caseLogicForGraph` (`action-nodes-compile.mjs`) reads the export at the pinned
  submodule and passes `caseLogic` in. `--check` and the roster test do the same.

## 4. The compiled world (The Same Monday)

**Regions** (7 → 8; the region count drops none, since `question` became `Case`):
- `Menu`, the five visits and `monday`;
- `Case`, reached by a new exit `Menu -> Case` (True).
- The `monday -> question` and `question -> monday` exits are gone.

**Locations.** The five visits are unchanged. `Case` holds one location, *Who took the chart from the harbour office?*
(the name from the graph, cleared by mystery-planning in AN-TIME-4). It holds `Victory`, locked. Its location id is
unchanged: the same name set, allocated by sorted name.

**The rule, from the export's ways:**
- Export: `questions: [{id: "q.who", ways: [{papers: ["inn", "office", "watch"], requires: []}]}]`.
- Mapped through `mystery.papers` (paper-inn → *At the Ship inn*, and so on):
  `Has(At the Ship inn) & Has(The harbour office) & Has(The night watchman)`.
- `actionMysteryLink.test.js` pins the world's rule equal to the export's ways.
- The progression set adds every paper a question needs. Here that changes nothing: the three were progression already.

**The rest of the world:**
- The Case sidecar is `{node_id: "Case", kind: "case", time 0, limit 1, empty requires/results/after, story, questions:
  [{question, location, goal, ways: [{items, requires}]}], exits: []}`.
- `slot_data.mystery.locations = {"Who took the chart from the harbour office?": "q.who"}`.
  `MYSTERY_QUESTION_LOCATIONS_PENDING` is gone.
- `action_nodes[p].goal` is the goal's REGION: the goal node's id, or `Case`. Nothing reads it as a node. A first draft
  wrote `null` and a `mystery_case` key, but the rules schema refused both, so I kept the shape. Only the schema's
  description changed.
- `loop_costs`: `Case` is entered for 0 and has no action.
- The sphere log reaches the goal at sphere 4.1, after 0.1 office, 1.1 watch, 2.1 pilot and 3.1 chandler (A6). The
  placements are byte-identical to before. The proof report's target for the question is
  `{question, kind: "goal", rule, checked_by: "the mystery page (mystery:questionSolved)"}`.

## 5. The goalIndex sites and the payload readers

**"Goal = a location":**
- `actionModel.js`:
  - `buildActionModel(graph, {questions})`; `goalIndex` −1;
  - `questions`/`goalQuestion` (from `questionsPartOf`, shared with the runtime);
  - `questionReady`, `goalIsQuestion`.
- `actionNodesRuntime.js`:
  - `runtimeModelOf` reads the questions from the Case payload (item names back to boon ids through `boosts`) and keeps
    it out of `nodeIds`;
  - `runtime.payloads` holds the node payloads only, so the node card, states, overlay and perform never see `Case`.
- `actionPlanner.js`:
  - `planLoop` takes `opts.solved`. It is DONE once the goal question is solved. Once every check is taken it plans
    `page` when the papers are held, else `wait`.
  - The goal-node branches are guarded.
  - `playToGoal` solves a question the moment its papers are held, "as the page would".
- `actionLoopBot.js`: `solved` is read from the checked locations. A `page` plan goes back as kind `unreachable`
  (`planKind: 'page'`, key `page`), so the runner retries it.
- `actionLiveSim.js`: the page solves after each perform (a check like any other). The goal location is the question's.
- `action-nodes-play.mjs`: the pure model gets the questions from the export.

**Payload readers (grep -a):**
- `runtimeModelOf` and `loadWorld` filter the case payload.
- `actionNodesLibrary.js`:
  - `apLocationNamesOf` names the question locations;
  - the sidecar-field `kind` enum adds `case`;
  - new descriptors for `story` and `questions`.
- `deserializeActionNode` is generic (`node_id: "Case"`).
- `nodeCard.js` / `nodeCardOverlay.js` read `runtime.payloads`, which is filtered.
- `packStructure/actionNodesAssembly.js` reads no payload kind.
- `placementsFromRules` walks `model.nodeIds` only.
- `check-sidecar-fields`: ALL PASS, 2462 entries (action_nodes 37), with no `action_nodes` warning.

**Who reads a plan's `unreachable`** (the planner's condition: a wait must not read as a dead end):
- `loopModeRunner._runLoop` retries it with "waiting: …", every `RETRY_MS` (1 s).
- `loopModeRunner._continuation` ends the loop.
- `actionLiveSim` ends the loop's continuation.
- `actionNodesLibrary`'s own "no world" wait.
- `loopDriver` returns its own `unreachable` for non-substrate worlds only.
- No give-up or survey reader exists.

## 6. The bot hook and its state handling

- **One driver** (mystery-bot-page's controller, `mysteryArchipelago/mysteryPlaybackController.js`):
  - `walkTo`'s location branch is factored into `begin()`.
  - The new `solveQuestion({story, question, location?, regionId?, instant?, onEnd?})` has no region check.
  - It shares the one walk slot: `next` is queued, the latest wins, and a replaced request is told `replaced`.
  - It has the same contract: false + `lastRefusal` (new `NO_QUESTION`).
  - Its caller hears `done`, `failed` (with the reason the bot also gets as `playback:walkFailed`), `stopped` or
    `replaced`.
  - `inFlight()` is added.
  - `walkTo`'s own behaviour is unchanged: the 15 controller tests and the 9 mystery rows pass.
- **The module** (`mysteryArchipelago/index.js`) adds:
  - public `solveQuestion`, `isSolving`, `stopSolving` and `getBotSolvePace`;
  - the setting `botSolvePace` (`visible` | `instant`, default visible), declared in the schema and re-read on
    `settings:changed`;
  - `BOT_SOLVE_PACE_SETTING` lives in `mysteryPage.js`.
  - Q-A: in Loop mode the bot's Instant IS Play (`playbackBotUI.instant`), so the pace is a setting, not the bot's
    toggle.
- **The glue** (new `actionNodes/mysteryPageGlue.js`) is installed by `actionNodes/index.js` (`getModuleFunction`).
  It is called by the registry entry's `loopBot.planLoop` after every plan (`withPageGlue`), not by the pure planner.
  - For every question that is unchecked and has a way held, it asks once.
  - Each entry is keyed on the request object it SENT, so a late word for a replaced request is ignored.
  - States: `asking` → `answered` (page `done`) → deleted once the location is checked.
  - Failures are named: `failed` (the controller's reason); "never finished" or "said done but the check never
    arrived" after `PAGE_GLUE_CAP_MS` (120 s); "could not be asked"; "the Mystery Game module is not loaded".
  - A `stopped` or `replaced` request is asked again at the next plan.
  - A failed question is not asked again: the plan's reason becomes `the mystery page failed on "<location>": <reason> —
    the bot is waiting`, which the runner shows as its status. ⚑ Follow-up: the runner has no terminal kind besides
    `done`, so a failed page solve leaves the bot waiting, named. It asks the page nothing more.
  - `actionNodes.getPageSolveStatus` reads it for the rows and the walk.
- **The stop** (Q-B):
  - `substrateLoopPlannerOf` hands on an entry's optional `loopBot.onStop`.
  - `LoopModeRunner.stop()` calls it last, only when it was running, in a try/catch that logs.
  - The AN entry's `onStop` → `glue.stop()` → `mysteryArchipelago.stopSolving` → the page gets `{story, question, stop:
    true}`, only if a request is in flight.
  - When the bot FINISHES, the question is already checked and nothing is stopped. At the visible pace the page's
    reader goes on to its own end (seen in the shots: `running`, no `done` before the picture).
- **Lock.** An AN world's mystery block is the slot's. Its states carry no `lock` or `inOffice` (pinned in
  `mysteryActionNodesBridge.test.js`), so `walking()`'s region id not flipping `inOffice` is correct (mpa-2's (b)).

## 7. The walk

Feature check `an-mystery-same-monday` (`tutorials/content/checks/anMysterySameMonday.js`), walk row
`feature-check-an-mystery-same-monday` (category Feature checks, batch `feature-checks`, manual). Its steps:
1. `load`: sets `botSolvePace` visible for the session (restored after) and loads the preset.
2. `loop-mode`: the Loops tab, Loop mode on.
3. `open-page`: the Mystery Game tab; the page starts on an `offline:` state.
4. `bot-plays`: Play, then back to the page. Done when the bot has asked for a question at the visible pace and the
   page says `running` for it.
5. `victory`: the page's `questionSolved` for the asked question, Victory in the inventory, bot "finished".

Its guards:
- A `questionSolved` before the bot asked fails by name. That is a timeline saved by an earlier run; the prose says
  "OK starts a fresh one".
- A bot error, or a page-solve failure, fails by name.
- Nothing is named in the walk: the question is whatever the bot asks for.

Locally (port 8131) it PASSED in 62 s.

## 8. The preset re-record

- Recipe: `node scripts/procgen/action-nodes-compile.mjs` (the derived roster), the same as
  `action-nodes-compile.mjs frontend/modules/actionNodes/graphs/same-monday.json -o
  frontend/presets/action_nodes_same_monday/AP_1/AP_1_rules.json --seed 1`. It filled on attempt 1, with
  minimal-spoilers host settings.
- Diff: +46/−81, sha256 `30280ff275f3` → `aa900e96f7ba`. Only `action_nodes_same_monday` moved.
  `action-nodes-compile --check`: 3/3 byte-identical.
- The spoiler test (`--game=action_nodes_same_monday --seed=1`) PASSED, with sourceName
  `./presets/action_nodes_same_monday/AP_1/AP_1_rules.json` (urlOverride). Victory is in the embedded sphere log
  (sphere 4.1). The one 404 is `AP_1_sphere_log.jsonl`, absent by design: the log is embedded.

## 9. Roster delta (base `4abdde5449` → tip)

- **In-app rows:**
  - `an-mystery-goal-pending` → `an-mystery-goal-by-page`. It is renamed and rewritten as the goal's positive row (same
    category Playback Bot, batch playback-bot). Before: a stand-in page; `questionSolved` checked nothing; the goal NODE
    checked the goal. After: the REAL page, `botSolvePace` instant (set and restored); the bot plays 3 loops; the goal
    is checked only after the page's `questionSolved` (a snapshot watcher fails it otherwise); Victory held; the page's
    statuses running → done; `solved` lists `q.who`. The page's `-world-ap-` saves are taken at start and put back.
  - New: `feature-check-an-mystery-same-monday` (feature-checks).
  - The enabled count is +1 (the new walk row). fast: +0 rows. playback-bot: ±0.
  - No other row changed status: the 32 AN + mystery rows ran green locally, § 11.
- **Vitest:**
  - new `mysteryPageGlue.test.js` (11, including the negative: a paper missing → nothing asked, the question unchecked);
  - `actionMysteryLink.test.js` rewritten (18);
  - `mysteryActionNodesBridge.test.js`: PENDING → the positive check, plus "another story checks nothing" and "no
    lock/inOffice";
  - `mysteryPlaybackController.test.js` +4 (solveQuestion);
  - `loopModeRunner.test.js` +1 (onStop);
  - `substrateLoopPlanner.test.js` +1;
  - `actionGraphCompiler.test.js` compiles with the case logic.
- Docs link census 459 → 461 (doc 345 → 347).
- Sidecar entries unchanged (2462). preset_files.json is unchanged: no new preset.

## 10. Non-goal questions: an open decision (for Robert, via the planner)

Today a case with a question other than the goal, or a way that `requires` another question, is refused
(`mystery-pool-decision-pending`). What such a question's location would hold is the open "pool decision" (§ 9.2 of the
AN-MYST-1 report). The Same Monday doesn't exercise it. The reader already keeps `requires` in the export's shape, so the
data is ready. Two candidate shapes:

**(A) A locked token** (my Q-C). Each non-goal question's location holds a locked progression item, `Solved:
<question>`, never in the pool or the fill, and `requires` becomes `has("Solved: <q>")`.
- For: "solved" is held only once the page has really solved q; no event locations; no host change.
- Against (the planner's reason, from Robert's intent): solving that question sends nothing into the multiworld. A
  check that can only hold its own token is not a real check.

**(B) An auto-collected event plus a pool slot.** Each non-goal question is a real check holding a pool item (the
graph's filler makes up the pool), and a separate event location `Solved: <q>`, under the question's rule, is collected
automatically for `requires`.
- For: every page question is a real location check that brings an item.
- Against: the event is "solvable", not "solved". That is logic-equivalent, since the page itself enforces the order.
  The fill must also count question locations: today it fills node checks only.

## 11. Proofs

**Local in-app runs** (port 8131, this worktree's server):
- `an-mystery-goal-by-page` + `an-mystery-bridge-papers-loop`: 2/2 PASSED. The goal row took 2.6 s with 3 loops; the
  bot asked `{"story":"same-monday","question":"q.who","instant":true}`; statuses were running, done.
- All 32 enabled `an-*` / `mystery-*` / mystery feature-check / tutorial rows (the mystery STOP-gate rows included:
  `mystery-bridge-round-trip`, `mystery-real-page-handshake`, `mystery-region-office-and-street`,
  `mystery-real-page-lock`, `mystery-playback-bot-plays-the-case`, `mystery-playback-bot-loop-mode`,
  `mystery-spiral-office-played`, `feature-check-mystery-local-play`, `tutorial-walk-mystery-multiworld`): 32/32
  PASSED.
- **The playbackBot rows.** No playbackBot file changed except `loopModeRunner.js` (the `onStop` call, after every
  existing step of `stop()`) and `substrateLoopPlanner.js` (it hands `onStop` on). The whole playback-bot batch runs in
  TT at the tip (§ 12).

**Screenshots** (`actionnodes-mystery-goal-shots/`, from `shots.mjs`; no stand-in: no server, the app answers the page
offline). Inside the page, everything except the reader's strip controls and its cursor is blurred, so no story text is
in the repo.
- `1-page-solving-the-goal-question.png`: loop 3, the page's careful reader solving the question at the visible pace
  ("Solving · the careful reader", Pause / Step / 1× / Stop). The Console reads Checked 5/6.
- `2-victory.png`: Checked 6/6 and Victory held; the bot "finished — 3 loops". The last state was `{papers: 5, solved:
  ["q.who"], loop: 3, game: "offline::194884ac1baeedc2:1"}`.

**Gates:**
- `ci-producer-checks`: 100 run, 0 red, 1 skipped, 0 known-red.
- `check-sidecar-fields`: ALL PASS, 2462 entries.
- `generate-procgen-reference --check`: all 7 modules and 5 regions match (after a regen).
- `check-procgen-docs`: ALL CHECKS PASSED.
- `action-nodes-compile --check`: 3/3.
- Gitlinks 0. engineMd5 `6c8cd75145bdf58d2eed7d7cc9e6b512` (42 files), and closure ∩ diff = ∅ (46 files changed, none
  in the closure).
- Bounded vitest (ruling 52), over `actionNodes/`, `mysteryArchipelago/`, `playbackBot/`, `procgenDocs/`, `tutorials/`,
  `procgenCore/`, `tests/`, `packStructure/`, `regionGraph/actionNodesTwoWayEdges` and `discovery/revealCore`: 134
  files, 3765 tests, all green.
- `train_only` was not dispatched: no solverBot, hammer, fidelity, tile-step or procgen generator file is touched (the
  AN compiler is not one of the train tier's subjects).

## 12. CI at the code tip `9470343ab9` and the final tip `c737f8aba6`

`c737f8aba6` changes only the workflow: the Producer `--checks` job also inits the `mystery-clue-game` submodule, because `action-nodes-compile --check` reads the case export. The planner granted this. So the gates on the code are the ones at `9470343ab9`; JSUT was re-run at `c737f8aba6`.

| Gate | SHA | Run | Result |
|---|---|---|---|
| Python unit tests (ut) | `9470343ab9` | 46186400525 | success |
| JavaScript Unit Tests (JSUT) | `9470343ab9` | 46186400626 push, 46186425505 dispatch | failure: the Producer `--checks` job only (no `mystery-clue-game` submodule) → fixed in `c737f8aba6` |
| **JSUT** | **`c737f8aba6`** | **46189291577** push | **success** |
| Test templates (TT) | `9470343ab9` | 46186427886 | failure: one row, `mystery-playback-bot-loop-mode` (playback-bot), a pre-existing flake (below) |
| feature-checks (manual) | `9470343ab9` | 46186430384 | success |
| ×8 `an-mystery-goal-by-page` | `9470343ab9` | 46186434702 | success, 8/8 |
| ×8 `feature-check-an-mystery-same-monday` | `9470343ab9` | 46186432558 | success, 8/8 |
| ×8 `mystery-playback-bot-loop-mode` | `9470343ab9` (tip) | 46189217622 | **Rate: 6/8** |
| ×8 `mystery-playback-bot-loop-mode` | `4abdde5449` (main base) | 46189219659 | **Rate: 6/8** |

The `mystery-playback-bot-loop-mode` red ("the page said done to each it was not stopped on") is the same rate at main as at the tip, 6/8 each. So it is a pre-existing flake, not this slice's. This follows the planner's ruling: main below 8/8 is pre-existing. The row has no ActionNodes loopBot, so the new `onStop` hook never runs there.

train_only was not dispatched: no solverBot, hammer, fidelity, generator or `tileStep` file is touched.

**Headroom** (`check-batch-headroom.js`, TT 46186427886 vs the median of 3 main TT runs 46182763139 / 46175549352 / 46168267392):

| Batch | Tip | Main median | Line |
|---|---|---|---|
| fast | 57% | 57% | 60% |
| bundled fast | 55% | 55% | 60% |
| playback-bot | 40% | 35% | 60% |

fast and bundled did not move and are under the line. playback-bot is +5 points: the `an-mystery-goal-by-page` row now plays the real page to Victory.
