# seedling-hammer-pit-rung: a sibling that throws is a failed try

Slice `seedling-hammer-pit-rung` (Opus, cloud). Planner: `seedling-hammer-phase-planning-25`. ⚖ The user approved the
slice on 2026-12-09: *"(a) Pit rung fix (Recommended)"*. The approach was to measure first and keep the change behind
the switch, OFF.

## 1. SHAs

- Start: `hammer-stack-off7` @ `1fb6afad47`.
- Branch: `claude/seedling-pit-rung-catch-wy8t7s`.
- Head: this report's commit. The code head is `b44c23d0`, four commits on the base:
  - `afbaea4f`: the fix (`solverBot.js`);
  - `657fb8f7`: the rows;
  - `894d3475`: the doc line and the regenerated files;
  - `b44c23d0`: the slow row moved under `frontend/`.
- No planner follow-up arrived during the session.

## 2. The answer first

- **Switch:** no new one. The fix lives inside `PIT_LANDING_PICK` (`SEEDLING_PIT_LANDING_PICK`, OFF), in the rung's
  `attempt` (`execReachPitLandingPick`), which runs only with the switch ON.
  - OFF is byte-identical: acceptance md5 `391322d681b7aa0229d94b3f6906d024` at the base and at the head.
- **The witness leg** `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_3`, bare pass, empty dump:

  | Run | Result |
  |---|---|
  | OFF (base = head) | SOLVED 232 t; the landing is hit (`bob@96,32` at t220) |
  | ON, base | REFUSED: the 5th sibling (14,4) threw `BotDriverV2Error` ("dwell … ALREADY TRUE") out of the rung |
  | ON, head | **SOLVED 217 t, 0 hits**, via the hitless sibling **(13,5)** |

  (13,5) is picked because it is the only acceptable sibling: its landing is clear and it joins the goal's landing.
  Its 60-tick idle look-ahead does bill one hit (`settleHits: 1`). `pickPitLanding` ranks a clear look-ahead first,
  but no sibling has one here, so the pick follows the rung's existing order. That order is not this slice's change.
- **Census** (bare pass, all 58 pit legs, ON vs OFF at head): **0 regressions**. 57/58 rows are identical; the one
  mover is the witness (232 t with a hit → 217 t with none). Survey steps 24 and 141 with the switch ON are unchanged:
  311 t / 0 h and 291 t / 0 h.
- **The one thing to know first:** there were two defects in the same catch, not one.
  - Only `SolverRefusal` was caught. This is the brief's defect.
  - A throw *after* `row.ok = joined` (the look-ahead's fork, `rewind.replay` / `f.advance`) left `row.ok === true`.
    A sibling whose look-ahead threw was therefore still picked and re-driven (measured by injection, § 3).
  - The fix sets `row.ok = false` on every caught throw.

## 3. The reproduction (measured)

**The witness, bare pass** (`seedling-divergence-bare.mjs --keys=<witness>`, empty dump
`{entries:[],events:[],refused:[]}`, legs from `seedling-divergence-legs.mjs --presets=seedling_playthrough`: 896 legs,
58 of them pit legs):
- OFF: `solved`, 232 t, end L17 (120,56), deaths 0 (8.4 s).
- ON at base: `refused`, `refusalKind: refusal`. The message is `reach-pit (14,4)->L17 -> bait (bob@208,32) stance ->
  bait (bob@192,80): the dwell's condition (bob@192,80 has left the world …) is ALREADY TRUE …` (62 s). This is
  `botDriverV2.js:2213` → `fail` → `BotDriverV2Error` (`:116`, `:123`).

**The rung's note at head, ON** (an in-process probe of the same request path; `PIT_LANDING_PICK_COUNTS` asked 1,
tried 6, picked 1):

| Sibling | ok | Why |
|---|---|---|
| (12,3) | false | `SolverRefusal`: the combat ladder is exhausted |
| (13,4) | false | `SolverRefusal`: the combat ladder is exhausted (corner stance) |
| (13,3) | false | `SolverRefusal`: the combat ladder is exhausted |
| (13,5) | **true** | 217 t, 0 hits, joined, `settleHits` 1 → picked |
| (14,4) | false | **`error: BotDriverV2Error`**: the dwell, as above |
| (14,3) | false | `SolverRefusal`: the combat ladder is exhausted |

Replaying the picked plan from the staging gives 0 player hits and ends in L17 (136,72). The OFF plan's replay gives
`[220, 17, bob@96,32]`.

**Which error classes a sibling attempt can throw out of the rung** (a row for each one reached):

| Class | Reached? | How |
|---|---|---|
| `SolverRefusal` (incl. `PendingDeclaration`) | yes, naturally | 4 of the witness's siblings |
| `BotDriverV2Error` | yes, naturally | the witness's (14,4) |
| `BotDriverV2Error` after `row.ok = joined` | yes, injected | the test's `forkRun` throws on its 2nd call, the sibling's look-ahead fork. **Base behaviour:** the row stays `ok: true` and the sibling is picked anyway. Measured on r9-solve-15 L16 with one sibling (13,3): the plan was the sibling's 246 t, not the own 171 t |
| `TypeError` (injected at the same point) | yes, injected | propagates out of `solveSegment`, before and after the fix |
| `SolverBotError`, `PhysicsV2Error`, `ModelLimit` | not reached on these legs | `fail()` in `execReachPit` (the corner step's preview checks), the model's step/fall, `levelRun`'s model limits. Classifier rows only |
| `AncestorCrossing` | not reached | a control signal owned by its crossing frame. Not caught |

A throw from `rewind.to(t0)` sits outside the attempt's `try` (a replay of an already-solved tape). It propagates as
before: injected at call 1 or 3 (`BotDriverV2Error` or `TypeError`), it threw out of the solve at both base and head.
That is a defect path, not a sibling's failure, so it was left alone.

## 4. Design and change; OFF identity

`solverBot.js` gets one new exported function and one changed site; the hunks are local:
- **`pitSiblingTryFailure(e)`**, new, next to `nameModelLimit`. It returns the class name, or `null` for anything that
  must propagate:
  - `SolverRefusal` (its subclasses too): the solver's named refusal;
  - `BotDriverV2Error`: the driver's refusals;
  - `SolverBotError`: the solver's `fail()`, an invariant of *this attempt's* preview/run (or a coded budget);
  - `PhysicsV2Error`, `ModelLimit`: the model's "cannot step / cannot model" for the sibling's route.

  Why these: the goal's own attempt has already **solved**, so a sibling that the solver, the driver or the model
  cannot do is a sibling not taken. It is never a reason to lose the leg. `TypeError`, `ReferenceError`, `RangeError`,
  `SyntaxError`, a plain `Error`, any other module's error class and `AncestorCrossing` all propagate: a defect, or a
  signal that belongs to another frame. The list is the solver's own vocabulary; `exitAfterGoal` (`:37665`) already
  catches the same three solver/driver classes.
- **`attempt`'s catch**:
  - It uses the classifier instead of `instanceof SolverRefusal`.
  - It sets `row.ok = false` on every caught throw.
  - It adds `row.error = <class>` when the class is not `SolverRefusal`, so refusal rows keep their old shape.
  - `goalPlanExtra` / `goalRides` are snapshotted when the attempt starts, and both the catch and `undo()` restore them.
    Before, the catch reset them to a fresh `{}` / `new Set()`.
- **Thread:** the worker and node (the rung runs inside `solveSegment`). No main-thread read was added; the switch is
  read where it was before.

**OFF identity:**
- Acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at base (measured in this session) and at head.
- Bare pass, 58 pit legs, base OFF vs head OFF: 58/58 rows identical, `ms` stripped.

## 5. Rows and bounded vitest runs

| File | Tier | Rows | Time |
|---|---|---|---|
| `frontend/modules/seedlingDemo/pitLandingPickCatch.test.js` | default | 4 | ~80 s |
| `scripts/procgen/seedlingPitRungWitness.test.js` (helper `scripts/procgen/seedlingPitRungWitnessRows.js`) | default | 2 | ~80 s |
| `frontend/modules/seedlingDemo/pitRungWitness.slow.test.js` | slow | 1 | ~150 s |

`pitLandingPickCatch.test.js`:
- The classifier: the five named classes, `PendingDeclaration` read as a refusal.
- The classifier: `TypeError`, `ReferenceError`, `RangeError`, `SyntaxError`, a plain `Error`, `AncestorCrossing`, a
  string and `undefined` all give `null`.
- r9-solve-15 in L16, with the source guard narrowed to one sibling: a `BotDriverV2Error` in the sibling's look-ahead
  fork. The own plan is key for key OFF's, the note row is `{ok:false, joined:true, error:'BotDriverV2Error'}`, and the
  counts are asked/tried/picked = 1/1/0.
- The same point with a `TypeError`: it throws out of the solve.

`seedlingPitRungWitness.test.js`:
- OFF: 232 t, hit `[220, 17, bob@96,32]`, no note.
- ON: 217 t, 0 hits, pick (13,5), the tried classes as in § 3.

`pitRungWitness.slow.test.js`:
- The witness with the guard narrowed to `[[12,4],[14,4]]`. Only (14,4) is tried and it throws a `BotDriverV2Error`;
  the own plan's md5 equals OFF's.
- It is in the slow tier because that one sibling's route costs ~2.5 min. It sits under `frontend/` because
  `vitest.slow.config.js` includes `frontend/**` only.

**Mutant:** the catch reverted to `e instanceof SolverRefusal ? … : null` turns the injected `BotDriverV2Error` row and
the witness ON row red (2 failed, 4 passed). It was reverted with `git checkout`; nothing was committed.

**Bounded runs, by path only:**
- The three new files: 6 + 1 passed.
- `pitLandingPick`, `pitLandingPickProducers`, `pitLandingTargetPin` and `solverEnvChannel`: 4 files, 38 passed.
- `frontend/modules/procgenDocs/`: 8 files, 498 passed.

**Regenerated:**
- `census-seedling-solver-surface.mjs --write`: 382 rows, two site counts moved (the new `instanceof` reads),
  `--check` GREEN.
- `generate-procgen-reference.mjs`: ALL MATCH.
- `generate-docs-index.mjs`: written, no change.
- `check-procgen-help.mjs`: ALL PASS.
- Doc: one paragraph in `seedling-bot.md` § *The pit transport*.

## 6. Page play / game witness

None. No wasm build is staged here, so there is no page or wasm walk. Everything here is the node bare pass and the
survey (model).

## 7. Census: which seed-1 divergence-sweep legs the change can move

- **The bare pass, the 58 pit legs, head ON vs head OFF:** 57 identical, 1 moved (the witness, 232 t with a hit →
  217 t without). Tallies: OFF 11 solved / 47 refused; ON 11 / 47. At base ON the tally was 10 / 48, the witness
  refused.
- **Head ON vs base ON:** 57 identical; the witness goes from refused to solved.
- **Why nothing else moves:** the rung is asked only when the goal's own landing is hit. On the bare pass that happens
  only on the witness; the other legs refuse before the pit or land clear (the bare-pit report, § 7).
- **What can move on the page sweep** (with inventory, not run here): any ON pit leg whose landing is hit and whose
  sibling route throws a non-refusal solver/driver/model error. Before the fix such a leg refused; after it, the leg
  keeps its own plan or takes a hitless sibling. A leg whose sibling's look-ahead fork throws no longer picks that
  sibling.
- **The survey with the switch ON:** step 24 is SOLVED 311 t, 0 h; step 141 (route-only) is SOLVED 291 t, 0 h. Both
  equal pit-pin's numbers. The survey's rows carry no `landingPick`, so the picked tile was not re-read.

## 8. What the brief got wrong (measured)

- **"`undo()` does not restore the goal's own values".** True of the code, but harmless in value on every path:
  - `execReachPit` resets `goalPlanExtra = {}` / `goalRides = new Set()` when it completes, and the own attempt always
    completes before any sibling runs.
  - So the values the old catch wrote were equal to the own attempt's values. Only the object identity differed.
  - The fix now restores the exact objects. This changes no measured row: ON head vs base, the 57 legs the throw does
    not touch are identical.
- **"name every error class … with a row for each that you can reach".** `SolverBotError`, `PhysicsV2Error` and
  `ModelLimit` were not reached on the witness or the r9 staging. They have classifier rows only (§ 3).
- **Not in the brief:** the `row.ok` leak after `joined` (§ 2). It is a second defect in the same catch, and it is fixed
  by the same change.

## 9. Residue / hand-overs

- **The pick policy:** on the witness the only acceptable sibling, (13,5), lands clear but its 60-tick look-ahead is
  hit. `pickPitLanding` still takes it over the goal's own hit landing. This is the rung's existing design (clear
  landing over hit landing); whether a look-ahead hit should disqualify a sibling is for the planner.
- **Cost:** a sibling attempt can be expensive. The witness ON costs ~56 s against 8 s OFF, and (14,4) alone ~2.5 min
  in the slow row. The rung has no per-sibling budget, which matters if the switch is ever ON in the page.
- **`rewind.to`** throws outside the attempt's `try` and still propagates. That is correct for a defect; noted only.
- **Not run:** the page sweep, wasm walks, the train tier, CI's vitest suite at the head (not quoted).
- **Created and removed:**
  - a scratch base worktree (`git worktree add` in the scratchpad, with symlinked submodules), removed and pruned;
  - the on-disk mutant, reverted;
  - the census jsonl files and probe scripts, which live in the session scratchpad only.
- `botDriverV2.js`, fidelity's model files and the gitlinks are untouched.
