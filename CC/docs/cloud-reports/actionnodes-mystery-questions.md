# AN-MYST-3: a mystery's other questions are real checks, and a failed page solve ends the bot's run (as-built)

Session `actionnodes-mystery-questions` (Opus), 2026-11-28, for planner `concept-library-content-planning-7`. Branch
`an-myst3`, built on `an-myst2`'s tip `4e40bb6e60` (AN-MYST-2, licensed and queued, not on main yet). Code commit
`a1fa7aec0e`; the main merge and this report follow (§ 11).

## 1. Robert's rulings, and the planner's

- **The pool decision (2026-11-28, ~23:27Z):** "Real item + hidden marker (Recommended)". The option: "Each question is
  a normal check holding a pool item, so it sends a real item into the multiworld. A separate automatic "Solved:
  <question>" event under the same rule is what `requires` tests. Cost: the item fill has to count question locations
  too."
- **The launch (~23:27Z):** "AN-MYST-3 (Recommended)": "Build your mystery-question choice, plus a real 'failed' state
  when the page's solve fails (today the bot waits, showing a named reason)."
- **Standing** (`an-mystery-goal-decisions`): the page's questions, the final one included, are the location checks;
  Q5 "Full: papers + requires (Recommended)".
- **The planner's phase-A rulings:**
  - W = (c): vitest plus in-page fixtures, no new preset. The Same Monday stays byte-identical. The real 2-question
    visits case is page-side work and Robert's to ask for; the planner takes it to the next replan.
  - R: R1 + R2 in playback-bot, ×8 each, plus `an-mystery-goal-by-page` ×8. R1's two halves are named apart, so a red
    says which half died.
  - U: in the glue, `stop()` also ends the page's request when `isSolving()`.
  - Runner `failed`: approved as scoped. `withPageGlue` is the only producer, and a waiting `unreachable` stays
    non-final. The runner header quotes both the 2026-10-11 line and Robert's launch word.
  - An added pin: every evaluator that can see a kind-less `Solved:` event must auto-collect it. Use a vitest on the
    synthetic three-question case. If an evaluator differs, STOP; don't add a kind.
  - A question the page solves unasked (a prerequisite) is accepted, and the glue must not ask it again. Pinned.

## 2. The answers, quoted

**mystery-template-forms** (the page's owner; read at page main a98988b, "clean, nothing local"):
1. *"IN FLIGHT: nothing, on the solver, the bridge or export-visits."* The visits.json shape: `questions: [{id, ways:
   [{papers, requires}]}]` and `goal: {question, papers, ways}`. *"`requires` in a way is the question's own (not
   transitive), papers are that way's own (not folded in)."*
2. *"NON-GOAL: yes, the same. The page has no notion of goal in this path."* On REQUIRES: *"it does not refuse. It
   solves what the asked question rests on first (and what that rests on), by the way lacking fewest papers, and sends
   questionSolved for each of them before the asked one … So your "Solved: <q>" events may arrive for questions you did
   not ask for: accept them."* A missing paper is `waiting`, not a failure.
3. *"FORCED FAILURE: use an unknown id. It answers at once, touches nothing: `{question: 'q.x', state: 'failed',
   solved: [...], failed: {move: null, why: 'no question q.x in this case'}}`."*
4. *"COMMITTED CASE: none fits. Only cases/miniatures/same-monday and same-monday-typed have a visits.json, each with one
   question (q.who, requires []). custom-house-fire has 25 questions and real `requires` but it is an earned-papers case
   (rules.json, no visits, no visits.json). A visits case with two questions and a `requires` would be a new case or
   fixture on this side; that is the user's to ask for."* I told them the planner will ask, so Robert is asked once.
5. *"Not tested by me: any of this against your host (only the stand-in host here …)."*

**mystery-planning-archipelago-2** (the host's owner; read at main 4abdde5449, game at 24cbc121ee):
1. *"IN FLIGHT. I have one slice open: mystery-loop-done-race @8e22339614 … It touches only
   frontend/modules/tests/testCases/mysteryPlaybackBotTests.js … That fixes js-25's loop-mode 6/8 flake."* This slice
   doesn't touch that file.
2. *"handleQuestionSolved makes no goal-only assumption."* There are three conditions: a question with no location is
   only logged; a block with a regionId drops a check unless `inOfficeNow` holds (the page re-sends it); an
   already-checked question is skipped.
   *"One at a time, yes. Wait for each to end (done, failed or stopped) before asking the next."* The controller holds
   one walk and one `next`, and a second request that names a question while the reader runs gets *"failed: 'the
   careful reader is at work on another request'"*. The controller ignores that status, so it reaches no one. *"Have
   the glue re-read checked locations before each ask, and expect an already-solved ask to come back `done` at once."*
3. *"FORCED FAILURE … the row's world data must map a location to a question id the case doesn't have."* Accepted
   forms: (a) the real page with that id in the row's own world data, (b) a row-published `failed` status, labelled.
   *"I would not accept stubbing the controller."* This slice uses (a).

## 3. The format

No new graph field: `mystery.questions` already declares every question. The validator (`actionGraph.js`) changes in
three ways:
- The `mystery-pool-decision-pending` refusal is gone, from the validator and from `questionsOf`.
- A declared question other than the goal counts as a check of the pool (`nonGoalMysteryQuestionIdsOf`). A graph whose
  pool is short of those checks needs a `filler`, as for check nodes (`item-pool-short`).
- Every question's `Solved: <name>` (`mysterySolvedNameOf`) is claimed in the world's one name space.

`mysteryCaseLogic.js` adds `mystery-requires-loop`: a question every way of which waits on a question that waits on it.
`solvedRequiredOf` names the questions some way requires.

## 4. The compiled shape

**The synthetic case** (`fixtures/mysteryQuestionCases.js` `threeQuestionCase`, over The Same Monday's graph with
generic names and one filler boon *A loose note*):
- QA needs the office paper;
- QB needs the inn paper and QA;
- QG, the goal, needs the watchman paper and QB.

Its Case region compiles to (seed 1):

| Location | Id | Holds | Rule |
|---|---|---|---|
| Question A | 40000004 | *A loose note* (pool) | `Has(The harbour office)` |
| Solved: Question A | — (event) | `Solved: Question A`, locked | the same |
| Question B | 40000005 | *The night watchman* (pool, progression) | `Has(At the Ship inn) & Has(Solved: Question A)` |
| Solved: Question B | — (event) | `Solved: Question B`, locked | the same |
| Question G | 40000006 | `Victory`, locked | `Has(The night watchman) & Has(Solved: Question B)` |

- The event locations copy the knowledge events' shape: no AP id, `locked`, `event: true`, item type `None`, and an
  items-table entry `{id: null, groups: ['Event'], event: true, classification: progression}`. They do NOT take the
  knowledge events' `event_kind: substrate_state`, which exists precisely so that a knowledge event is NOT collected on
  reach. With no kind, `stateManager/core/eventKinds.js` auto-collects it (its fail-closed default).
- The Case payload's question entry gains `solved_event` for a required question; `slot_data.mystery.locations` lists
  every question. The proof report's target gains `solved_event`, and its rule text names the events.
- The sphere log: 0.1 inn, 1.1 watchman, 2.1 chandler, **3.1 Solved: Question A**, **4.1 Question B**, **4.2 Solved:
  Question B**, **5.1 Question G**. Question A holds a filler, so it is not an advancement pick. Question B's item is
  the watchman paper the goal needs: a question's check really brings what the world needs next.
- The rule kinds are exactly The Same Monday's (`And`, `Has`, `Or`, `True_`): no new rule kind (pinned).

**The real world.** The Same Monday has only the goal question, so it compiles byte-identical (`action-nodes-compile
--check` 3/3). No preset moved, and `preset_files.json` is unchanged.

## 5. The fill change

- `itemPoolOf` pads the filler to node checks + non-goal questions.
- `assumedFill`'s slots are the check nodes, then the non-goal questions keyed by their LOCATION name (so a world
  without any draws exactly as before). A question slot is in logic once `questionsSolvableUnder(model, held)` holds:
  some way's papers are held and its required questions are solvable, to a fixed point. The growth loop collects a
  placed question slot the same way.
- The proof report's `placements` and A6 sphere walk include question slots. `placementsFromRules` reads a question
  location's item back (keyed by location name), and `playToGoal` and `playLiveToGoal` deliver it on the page's solve,
  to a fixed point, with the boost applied at once.
- The planner: once every check is taken, the plan is `page` for ANY open question, the goal first (`plan.question`
  says which). Before, it was the goal only, but another question's check may hold what the goal still needs.

## 6. The bot: the glue, the runner's terminal kind, and the reader after Victory

**The glue** (`mysteryPageGlue.js`):
- One request at a time. While a question is `asking`, no other is asked.
- `requires` order is part of "ready": the required questions' locations are checked.
- A question the page solved unasked (on the way to another) is read from the checked locations at every plan, so it
  is never asked.
- `stop()` also ends the page's request when the mystery module says one is in flight (`isSolving`). That fixes
  AN-MYST-2's defect 3, the visible reader running on after Victory.

**The terminal kind** `failed`:
- `withPageGlue` (`actionNodesLibrary.js`, now exported) is its only producer. It turns a waiting plan (`unreachable`)
  with a named glue failure into `{kind: 'failed', waitedAs, reason: 'the mystery page failed on "<location>": <why>',
  pageFailure}`.
- A plan that still has work keeps its kind, and a wait without a failure stays `unreachable`.

**The consumers of the plan's kind, each checked:**

| Consumer | Reads | Change |
|---|---|---|
| `loopModeRunner._runLoop` | `done` / `unreachable` / path kinds | New branch: `failed` → status `failed — <reason>`, `stop()`, `deps.onFailed(plan)`. Not `done` (no `onFinished`), not a retry. Header quotes the 2026-10-11 ruling and Robert's launch word. |
| `loopModeRunner._continuation` | `done` / `unreachable` end the loop | `failed` ends the loop too; the next plan reports it. |
| `playbackBotUI` | `onFinished` | New `onFailed`: the bot goes inactive and re-renders, then hands off to the panel's reporter. |
| `playbackBotPanel` | — | New `onFailed` dep: publishes `playbackBot:loopRunFailed {reason, substrate, loops, pageFailure?}` (registered publisher; `LOOP_RUN_FAILED_EVENT`). |
| `actionLiveSim` | `done` / `unreachable` in its continuation | Guards `failed` (it never sees it: no glue there). |
| `substrateLoopPlanner` | passes the plan through | Doc line only. |
| `loopDriver` / `planNextLoop` | produce `done` / `unreachable` | None: they never produce `failed`. |
| The rows and tutorials that poll `startsWith('finished')`, and the `/^(error\|blocked)/` guards | the status text | None: `failed — …` never matches `finished`. |

`mystery-playback-bot-loop-mode` has no ActionNodes loopBot, so neither the glue nor `failed` runs there.

**A defect my rows found (fixed):** the controller (`mysteryPlaybackController.js`) read the page's `failed` only as a
string. The page sends `failed: {move, why}` (docs/case-format.md), so every page failure was named only *"the mystery
page's careful reader failed"*. It now keeps `failed.why` (a string is still read). One new controller pin covers it,
and mpa-2 has been told.

## 7. The rows and the roster delta

**In-app** (category Playback Bot, batch `playback-bot`, manual 0, fast +0). Both rows use fixtures compiled in the page
(`fixtures/mysteryQuestionCases.js`) and the REAL page, at `botSolvePace` instant, set and restored. The page's saves
are taken and put back.
- `an-mystery-question-by-page`. The fixture: The Same Monday with the case's real question (q.who) declared NON-goal,
  plus a fixture goal (`q.fixture-goal`, *The fixture goal question*) that requires it.
  - *non-goal half*: the bot asks the page for q.who by name. The page's questionSolved checks its location, which
    brings its pool item and its `Solved:` event. ⛔ The goal is never asked before q.who's check (ask #3, check #2),
    and the state lists q.who as solved.
  - *forced-failure half*: the bot asks for the fixture goal and the page answers `failed` (*"no question
    q.fixture-goal in this case"*). The run ENDS: status `failed — the mystery page failed on "The fixture goal
    question": the mystery page's careful reader failed: no question q.fixture-goal in this case`.
    `playbackBot:loopRunFailed` fires once, not as finished. The question is asked once only, stays unchecked, and
    there's no Victory.
  - ⛔ Both halves: no question location is checked without the page's questionSolved (a snapshot watcher).
- `an-mystery-solve-failed-ends-run`. The fixture goal alone, needing nothing. It is asked at once and failed at once,
  and once the visits are done the run ends failed by name, with the same checks as the forced-failure half.

**Vitest:**
- `actionMysteryLink.test.js`: the refusal pins become the positive pool-decision pins on the synthetic case:
  - accepted, and `item-pool-short` without the filler;
  - the shape;
  - `requires` = Has(Solved:), with no new rule kind;
  - the pool counts the question locations;
  - the sphere order;
  - both play paths in `requires` order, receiving each question's item;
  - unknown and circular `requires` refused by name;
  - ⛓ the evaluator pin.
- `mysteryPageGlue.test.js` +6:
  - the runtime reads `requires`;
  - ⛔ a requires-blocked question is never asked;
  - two ready questions are asked one at a time;
  - a prerequisite the page solved unasked is never asked;
  - the stop with `isSolving`;
  - `withPageGlue` kinds.
- `loopModeRunner.test.js` +1 (failed is terminal by name; the wait stays non-final), `playbackBotUI.test.js` +1,
  `mysteryPlaybackController.test.js` +1.

**The evaluator pin.**
- The JS StateManager (loaded with the compiled synthetic rules) holds `Solved: Question A` 0 with the inn paper alone.
  It holds 1 once the office paper arrives, with QB then reachable; QG stays unreachable without the watchman.
- The forward simulator's sphere log puts each event after its question's papers.
- `eventKinds.autoCollectsEvent` is true for the event.
- No Python evaluator reads compiled ActionNodes rules (grep: none), so there is nothing to pin there. No evaluator
  treats a kind-less event differently.

## 8. Item 5 and the follow-ups

- **The world (W = c):** no new preset. A real-page walk where "the goal follows a non-goal question" needs a visits
  case with two questions and a `requires`, which is new page-side work (mystery-template-forms) and Robert's to ask
  for. The planner takes it to the next replan. That case is THE follow-up that makes it a real-page walk; until then
  the goal-follows path is pinned in vitest (both play paths on the synthetic case).
- **The visible reader after Victory:** fixed in the glue (§ 6).
- A failure on a question while the goal's papers are still missing (plan kind `wait`, not `unreachable`) does not end
  the run. It isn't exercised by any world today; I'm naming it only.

## 9. Preset re-record

None. `action-nodes-compile --check`: 3/3 byte-identical. The Same Monday spoiler test (seed 1) PASSED with sourceName
`./presets/action_nodes_same_monday/AP_1/AP_1_rules.json` (urlOverride).

## 10. Proofs (local, port 8130, this worktree's server)

- `an-mystery-question-by-page` PASSED 3.7 s, `an-mystery-solve-failed-ends-run` 1.6 s, `an-mystery-goal-by-page` 3.0 s.
- All 34 enabled `an-*` / mystery rows (the 32 of AN-MYST-2's STOP gate, plus the 2 new): 34/34 PASSED, including
  `mystery-playback-bot-loop-mode` (once) and the walk `feature-check-an-mystery-same-monday`.
- `ci-producer-checks`: 100 run, 0 red, 1 skipped, 0 known-red.
- `check-sidecar-fields`: ALL PASS, 2462 entries.
- `generate-procgen-reference --check`: match, after regenerating the docs index.
- `check-procgen-docs`: ALL CHECKS PASSED.
- Gitlinks 0. engineMd5 `6c8cd75145bdf58d2eed7d7cc9e6b512` (42 files), closure ∩ diff = ∅.
- Bounded vitest (ruling 52), over `actionNodes/`, `mysteryArchipelago/`, `playbackBot/`, `procgenDocs/`, `tutorials/`,
  `tests/`, `procgenCore/`, `packStructure/` and `eventKinds.test.js`: 133 files, 3774 tests, green.
- No walk moved, so there are no screenshots. The glue's stop change runs at the walk's end, and the walk passed.

## 11. CI

**At the code commit `a1fa7aec0e`** (the planner's ruling: the rates and feature-checks run here, since the merge SHA
may be hours away and a rate is a property of the code):

| Gate | SHA | Run | Result |
|---|---|---|---|
| JavaScript Unit Tests (JSUT) | `a1fa7aec0e` | 46204421861 (push) | success |
| Python unit tests (ut) | `c58364a01f` (report .md only) | 46204682700 (push) | success (the a1fa run 46204421719 was cancelled by that push) |
| Test templates (TT) | `a1fa7aec0e` | 46204540351 | success, every job (playback-bot included, so `mystery-playback-bot-loop-mode` was green in it) |
| feature-checks (manual) | `a1fa7aec0e` | 46204665319 | success |
| ×8 `an-mystery-question-by-page` | `a1fa7aec0e` | 46204657788 (job 141164450599) | **Rate: 8/8** |
| ×8 `an-mystery-solve-failed-ends-run` | `a1fa7aec0e` | 46204659718 (job 141164457355) | **Rate: 8/8** |
| ×8 `an-mystery-goal-by-page` | `a1fa7aec0e` | 46204662385 (job 141164465585) | **Rate: 8/8** |

**Headroom** (`check-batch-headroom.js` in the TT jobs, against the median of 3 main TT runs 46204467142 @`bebfa0249f`,
46197238748 @`5d3e3f288c` and 46182763139 @`4abdde5449`):

| Batch | Tip | Main (3 runs) | Median | Line |
|---|---|---|---|---|
| fast | 54% | 57 / 56 / 57 | 57% | 60% |
| bundled fast | 53% | 57 / 56 / 57 | 57% | 60% |
| playback-bot | 39% | 42 / 39 / 41 | 41% | 60% |

The two new rows are in playback-bot; it is within main's own spread.

**At the final tip** (after the one merge of main ⊇ AN-MYST-2): pending.
