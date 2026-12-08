# seedling-hammer-pit-pin: the pit target pin (CI) and PIT_LANDING_PICK's source sub-region guard

Slice `seedling-hammer-pit-pin` (Opus, cloud). Planner: `seedling-hammer-phase-planning-24`. ⚖ The user approved it
on 2026-12-08: *"CI pin now, channel later (Recommended)"*.

## 1. SHAs

- Start: `hammer-stack-off7` @ `b5d6861e74e464a3a9e49f85b17391e443429dc8`
- Branch: `claude/seedling-pit-pin-ci-mpblus`
- Head: this report's commit. The code head is `d29bb042`. There are five code commits on the base:
  `b644c4e3` (the pin and helpers), `18dc6fc8` (the guard and producers), `bb507b19` (slow rows), `5fa38bda` (the survey
  rebuild fix, the lab and the producer row), and `d29bb042` (the doc and regenerated files).
- No planner follow-up arrived during the session.

## 2. The answer first

- **Switch:** no new one. The guard lives inside `PIT_LANDING_PICK` (`SEEDLING_PIT_LANDING_PICK`, OFF). With the switch
  OFF, behaviour is byte-identical: acceptance md5 `391322d681b7aa0229d94b3f6906d024` at the base and at head.
- **The pin** (`frontend/modules/seedlingDemo/pitLandingTargetPin.test.js`, default tier, 18 ms) is green on every
  committed world. It finds four pit-bearing rules files by data, each with 38 pit exits over 12 levels and one AP
  target per source level. An on-disk mutant (one L16 exit retargeted) turns exactly that file's row red, and the
  failure names the level, the exits and the targets. The failure text and `seedling-bot.md` § *The pit transport*
  both say that pits entering ER scope (the APWorld's GER included) is the trigger to build the channel.
- **The source guard is built, switch ON only.** A sibling tile is tried only if its AP pit exit leaves from the same
  source sub-region, level and target as the goal's exit. The solver has no sub-region data, so both producers write
  `goal.pitSiblings` when the switch is ON:
  - the survey, from its AP rules;
  - the page's main-thread mapper, from the playback map's `pitExits`, read through `pageSolverEnvSwitchOn`.

  A goal without the field gets no sibling, which is the stricter choice.
- **Solved/hitless with the switch ON:**
  - Survey step 24: 311 t, 0 hits, pick (14,3) = `out_pit_9_2`.
  - Survey step 141: 291 t, 0 hits, pick (14,3).
  - Both are unchanged from before the guard. Step 24's walk tape is byte-identical (md5 `79b907f1…`) to the base
    run with the switch ON.
- **The one thing to know first:** on today's worlds the guard moves nothing.
  - L84 is the only level whose pit exits leave from more than one sub-region (three).
  - L84 is a pass-through: the arrival lands in the pit block and falls on the next tick. Its landings in L85 are
    clear, so the rung is never asked there.
  - The guard does drop 5 of the 8 L84 siblings on every L84 goal (for example survey step 190), but nothing was
    going to use them.
- **Over the brief's site budget, and why.** The page producer took three one-line edits, not one. The brief's
  "~2 producer call sites" budget is therefore exceeded by one line on the page side, plus a one-line edit to the
  divergence lab so the sweep keeps its ON behaviour (§ 4, § 9). I built it rather than stopping, because each site is
  a one-line call into one shared pure helper. The planner may still rule it out.

## 3. The reproduction (measured)

**The AP data.** I used `pitExitRows`, a read of the data alone: sidecar `out_pit_*` rows, joined by exit name to the
AP region that owns them.

| Rules file | Pit exits | Levels | Multi-exit levels: exits → targets / source sub-regions |
|---|---|---|---|
| `seedling_playthrough/AP_14089154938208861744` | 38 | 12 | L16 7→1/1, L32 2→1/1, L40 12→1/1, **L84 9→1/3** |
| `seedling_playthrough/AP_1` | 38 | 12 | same |
| `seedling_er/AP_1` | 38 | 12 | same |
| `seedling_playthrough_maze/AP_1` | 38 | 12 | same |

- The maze preset uses a different sidecar shape: one payload per level, with `atlas_exit_id` and `{x, y}` fields. In
  that shape the payload key is **not** the source sub-region, and a lookup by payload key alone gives 28 misses. The
  join by exit name handles both shapes: 0 misses, and 0 disagreements with the sidecars' own `targetRegion`.
- No other committed rules file (221 of 225) carries a pit exit.

**Option (a), data the solver already has, is ruled out (measured):**
- `run.world` has no region tiling. `rg -a "atlas|subRegion|sub-region"` over `solverBot.js` gives 5 hits, none of them
  a tiling.
- The atlas sub-region partition (`flashPanel/atlases/seedling-subregion-partition.json`) marks all nine L84 pit
  tiles `.` (rows `AA...`, `.....`, `....B`, `C....`, `.....`). Pits are crossing material, so the partition cannot
  answer for a pit tile.
- The partition has no entry for the maze atlas `seedling-c315befb`.
- The solve worker never loads the partition.

**Option (b) is what was built.** One defect turned up on the way and is now fixed: the survey's `solveOneStep`
rebuilds reach-pit goals as `{kind, pit}` and dropped the new field. With the switch ON, step 24 went from **311 t / 0
hits (base) to 273 t / 1 hit** at head; the debug read showed an empty allow-set at the rung. Fixed in `5fa38bda`;
after the fix, step 24 is 311 t / 0 hits again.

## 4. Design and change; OFF identity

- **`pitLandingPick.js`** gets new pure functions:
  - `pitExitRows(rules, player)` returns rows `{name, pit, level, source, target, tiles}`. A null `source` or `target`
    means the name has no owner, has more than one owner, or its sidecar `targetRegion` disagrees with the region exit.
  - `pitSiblingTiles(rows, exitName)`: the tiles of the exits with the same source, level and target. It returns `[]`
    when the exit does not resolve.
  - `pitSiblingAllow(goal)`: no field gives an empty set.
  - `pitLandingPickMapperOn` (main thread), `pitExitsField` and `pitSiblingsField`.
  - `pitLandingSiblings` takes an optional `allow`, applied before the `maxSiblings` cut, and counts what it drops in
    the new instrument `PIT_LANDING_PICK_COUNTS.sourceRefused`.
- **`solverBot.js`:** one call site changed. `execReachPitLandingPick` passes `pitSiblingAllow(goal)`. The import line
  also gained `pitSiblingAllow`. There are no other hunks.

**Producers.** Every one writes the field only when the switch is ON.

| Thread / tool | Site | What |
|---|---|---|
| Node (survey) | `survey-seedling-route.mjs`, the reach-pit push | `pitSiblings` from `apRules` + `v.exitOut.name` |
| Node (survey) | `solveOneStep`'s goal rebuild | carries `pitSiblings` (the defect in § 3) |
| Page, MAIN thread | `realRoomPlaybackMap` | `...pitExitsField(rawRules, player)`, both arms |
| Page, MAIN thread | `resolveSeedlingAtlasGoal`, exit branch | `...pitSiblingsField(atlas.pitExits, name)` |
| Page, MAIN thread | `jsRuntimeSolver.solverGoalFor`, pit branch | copies `goal.pitSiblings` onto the reach-pit |
| Page (divergence lab) | `seedlingDivergenceLab.js` `resolveGoal` | the controller's field, for exit legs it builds itself |

**Thread:** the decision runs inside `solveSegment` (the solve worker, or node). The main-thread mapper reads the
switch through `pageSolverEnvSwitchOn('SEEDLING_PIT_LANDING_PICK')`, YETI-TALK's pattern, so one URL entry turns on
both sides.

**OFF identity:**
- `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` gives
  `391322d681b7aa0229d94b3f6906d024` at the base, after the guard, and at the code head. The expected value was the
  same.
- With the switch OFF, no producer adds a key. The producer row checks this with `'pitExits' in map === false` and
  goals `toEqual` the old shape.

## 5. Rows and bounded vitest runs

| File | Tier | Result |
|---|---|---|
| `pitLandingTargetPin.test.js` (new) | default | 7 passed: not vacuous; 4 per-file rows; mutant (retarget in a copy → 1 split naming level, exit, `__MUTANT`, "2 target(s)"); mutant (sidecar `targetRegion` disagreeing → `UNRESOLVED`) |
| `pitLandingPick.test.js` (+5 rows) | default | 10 passed: rows + allow-tiles on a crafted 3×3 block split over three sub-regions, in both sidecar shapes; unresolved target → no sibling; rung filter keeps 3, refuses 5, and no field refuses all 8 (`sourceRefused` 5 then 13); the mapper switch read via URL scope or the switch |
| `pitLandingPickProducers.test.js` (new) | default | 4 passed: for each committed per-region pit world, the page producer with the switch ON produces `pitSiblings` from one source only, with the goal's own tile included; OFF there is no field |
| `pitLandingPick.slow.test.js` (+2 rows, 2 edited) | slow | 5 passed in 100 s, listed below |

The five slow rows:
- OFF hit at the landing.
- ON with the seed-1 rules' field: (14,4) picked, the same 6 tried, `sourceRefused` 0.
- ON with **no field**: tried 0, key-for-key OFF, `sourceRefused` 6.
- ON with a **crafted split**, `pitSiblings` limited to the top row: only (13,3) and (14,3) are tried, (14,3) is picked,
  4 are refused, and the replay is hitless.
- ON with a clear goal pit: identical to OFF.

**Bounded runs** (by path only):
- The four files above, plus `solverEnvChannel.test.js`, `jsRuntimeSolverTalkClearGoal.test.js`,
  `flashPanel/seedlingVanillaArmMap.test.js`, `scripts/procgen/seedlingDivergenceSolverEnv.test.js` and
  `scripts/procgen/surveyPreset.test.js`: 8 files, **98 passed**. The slow file is separate: 5 passed.
- `npx vitest run frontend/modules/procgenDocs/`: 8 files, **498 passed**.

**Regenerated and checked:**
- `census-seedling-solver-surface.mjs --write`: no change, 382 rows, `--check` GREEN.
- `generate-procgen-reference.mjs`: word counts only, `--check` ALL MATCH.
- `generate-docs-index.mjs`: current.

## 6. Page play / game witness

None. No page play and no wasm walk were run. The page path is covered by the producer row (node, the real
`realRoomPlaybackMap` → `resolveSeedlingAtlasGoal` → `solverGoalFor`). The worker request path (structured clone of
the goal) was not exercised on a live page.

The survey's ON walks for steps 24 and 141 are the same plans the l16-pit slice game-witnessed (0 hits twice each).
Step 24's walk tape is byte-identical to the base run with the switch ON.

## 7. Census: which seed-1 divergence-sweep legs the change can move

**Survey, switch ON (model):**

| Step | Goal | Allowed / same-destination siblings | Result |
|---|---|---|---|
| 24 (full) | L16 (12,3) `out_pit_7_2` | 7 tiles / 6, `sourceRefused` 0 | SOLVED 311 t, 0 hits, pick (14,3) = `out_pit_9_2`; tried: (13,3) ok, (12,4) hit, (13,4) ok, (14,3) ok, (14,4) ok, (13,5) look-ahead hit |
| 141 (route-only) | same | same | SOLVED 291 t, 0 hits, pick (14,3) |
| 190 (full), OFF | L84 (3,1) `out_pit_4_3` | — | SOLVED 100 t, 0 hits, ends L85 |
| 190, ON | same | 4 tiles (r2c4) / 8, **5 refused** (r0c0 ×3, r3c0 ×2) | SOLVED 100 t, 0 hits: the landing is clear, so the rung is not asked |

**The L84 sweep legs, by key.** There are four in `seedling-divergence-legs.mjs`'s list (896 legs), all from one
arrival:
- `level_84__r2c4 <- in_pit_L83_2_2 -> exit:out_pit_4_3`
- `level_84__r2c4 <- in_pit_L83_2_2 -> exit:out_pit_3_4`
- `level_84__r2c4 <- in_pit_L83_2_2 -> exit:out_pit_4_4`
- `level_84__r2c4 <- in_pit_L83_2_2 -> exit:out_pit_4_5`

**How they were measured.** The real sweep is a page run, and I did not run it. Instead, the survey's own step-190
staging (the same `83 ⇓ 84` pit arrival) was solved with its goal swapped to each of the four goal tiles, with the
switch OFF and ON, using a temporary in-memory override that has since been reverted.

**Result:** **all 8 solves give SOLVED 100 t, 0 hits, ending in L85**, and the rung is never asked (no landing hit).
On each, the guard leaves 3 r2c4 siblings and refuses 5. The goal tile does not change the plan, because L84 is a
pass-through.

**Which legs the change can move:**
- **On today's worlds, none.**
- A sweep leg moves only if both of these hold:
  - its goal's landing is hit, so the rung is asked;
  - without the guard, the pick would have come from another source sub-region or target.
- Only L84 has more than one source. Its four legs never ask the rung. Every other multi-pit level (L16, L32, L40) has
  one source and one target, so the allowed set equals the old sibling set: the L16 legs the l16-pit slice found
  moving still move, as steps 24 and 141 show.

## 8. What the brief got wrong (measured)

- **"(b) … from both producers (survey `hopEdge`, page `seedlingPlaybackController` → `solverGoalFor`)".** Two more
  places build or rebuild these goals and drop extra fields:
  - the survey's `solveOneStep` goal map. That was a real defect: step 24 went to 273 t / 1 hit until the field rode
    along.
  - the divergence lab's `resolveGoal`, which builds exit goals without the controller.

  On the page, the producer also needs the playback map builder (`realRoomPlaybackMap`), because the exit resolve has
  only sidecar payloads, and in the per-level sidecar shape those do not name the source.
- **"(a) does `run.world` / the level data carry the atlas region tiling?"** No. Even the atlas partition, which does
  exist (on the page), marks pit tiles `.`, so it could not answer for a pit tile anyway (§ 3).
- **"Rows: steps 24/141 still pick `out_pit_9_2`."** Measured and true: (14,3) on both. The slow row's witness
  (`r9-solve-15` booted at L16 (232,88)) picks (14,4). That is unchanged by this slice; it is a different staging.

## 9. Residue / hand-overs

- **`seedling-divergence-bare.mjs`** (the node bare pass) builds exit goals itself (`:108`) and writes no
  `pitSiblings`. With the switch ON it therefore refuses every sibling, which is stricter and identical to OFF on pit
  legs. If the bare pass is to measure `PIT_LANDING_PICK`, it needs `pitSiblingsField(pitExitRows(rules), name)`.
  That is one line, but it needs the rules, and its dump carries none today. Not done here.
- **Any other caller** of `solveSegment` that hands a reach-pit goal (tests, probes, tapes, `fidelity*.js`) gets no
  sibling with the switch ON. This is by design (stricter), but it means PIT_LANDING_PICK ON now does something only
  for the survey, the page and the lab.
- **Site budget (§ 2):** the planner may prefer to cut the lab line, or the page side. Both are one-line removals; OFF
  is unaffected either way.
- **The target channel itself** (`seedling-hammer-pit-guard.md` § 4) is still not built, as approved. The pin is the
  tripwire for it. The allow-set already requires the same target, so the channel would only need the producers to
  stop seeing a single target per level.
- **Not run:** no page play, no wasm walk, no sweep run. CI's vitest suite at this SHA has not been quoted.
- **Created and removed:** a scratch git worktree of the base (for the base step-24 run), removed. The temporary debug
  lines (`PITDBG`, `PITGOAL`) were reverted before any commit. The survey's `.cache/seedling-survey/` views are
  gitignored.
