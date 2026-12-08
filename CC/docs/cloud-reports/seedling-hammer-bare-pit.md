# seedling-hammer-bare-pit: the node bare pass as a `pitSiblings` producer

Slice `seedling-hammer-bare-pit` (Opus, cloud). Planner: `seedling-hammer-phase-planning-24`. ⚖ The user approved it
on 2026-12-08: *"Survey pit siblings (Recommended)"*. The planner reads "plain survey pass" as the node bare pass,
`scripts/procgen/seedling-divergence-bare.mjs`.

## 1. SHAs

- Start: `hammer-stack-off7` @ `2ed5df5475e32ec90f248fb326ee503505df3c25`.
- Branch: `claude/seedling-pit-siblings-bare-yzrtui`.
- Head: this report's commit. The code head is `4306c566`, three commits on the base:
  - `0cda051f`: the helper, the bare pass and the survey call site;
  - `5110e6e8`: the rows;
  - `4306c566`: the doc line and the regenerated files.
- No planner follow-up arrived during the session.

## 2. The answer first

- **Switch:** no new one. The change lives inside `PIT_LANDING_PICK` (`SEEDLING_PIT_LANDING_PICK`, OFF). With the
  switch ON, the bare pass's exit goals now carry `goal.pitSiblings`. The tiles come from the AP rules of the leg's own
  `preset`, through one shared helper (`pitSiblingsFromRules`) that the survey now calls too.
- **OFF is byte-identical:**
  - Acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at both the base and the head.
  - The bare pass's OFF output over the whole seedling_playthrough list (896 legs) is identical at base and head,
    except for `ms`.
- **Solved/hitless, bare pass, switch ON vs OFF:**
  - Pit legs (58): 11 solved and 47 refused OFF; 10 solved and 48 refused ON.
  - Whole list: 520 solved OFF, 519 ON.
  - Exactly **one** leg moves, and it moves **the wrong way**:
    `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_3`. OFF it solves in 232 t with 0 deaths
    (the landing takes a hit). ON it refuses.
- **The one thing to know first:** the move is a solver defect that this producer exposes, not a defect in the
  producer.
  - The rung (`execReachPitLandingPick`, `solverBot.js:38521`) tries siblings, and its `attempt` catches only
    `SolverRefusal` (`:38580`).
  - The 5th sibling, (14,4), dies on botDriverV2's dwell check. That check throws a `BotDriverV2Error`
    (`botDriverV2.js:123` / `:2213`), so the error escapes the rung and the whole leg refuses. The goal's own solve
    should have stood instead.
  - Until the solver fixes this, `PIT_LANDING_PICK` ON is a regression on this leg. Hand-over in § 9.
- **Steps 24/141's legs do not move in the bare pass**, against the brief's expectation. The bare pass has no inventory,
  and every L16 `out_pit_7_2` leg refuses at the combat ladder before the pit (§ 7, § 8).

## 3. The reproduction (measured)

Setup:
- Legs list: `node scripts/procgen/seedling-divergence-legs.mjs --presets=seedling_playthrough`. It has 896 legs; 686
  have exit goals, and 58 of those have an `out_pit_*` goal. Every pit leg's `preset` is `seedling_playthrough`.
- **Dump:** none of the page's. No wasm build is staged in this container (`flashPanel/wasm` holds only
  `LICENSE`/`README.md`/`builds.json`), so the probe's `--dump` cannot run. Every run here uses the empty dump
  `{entries:[], events:[], refused:[]}`, which stages from the atlas records (`indexLevels(seedling-map.json)`). That
  is the same staging `seedlingDivergenceRopeRock.test.js` drives the bare pass with. Location legs therefore come out
  `unresolved` (197), which does not touch exit legs.

At the base, over the 58 pit legs, with the switch OFF and then ON:

| Run | Solved | Refused | Rows identical to OFF (`ms` stripped) |
|---|---|---|---|
| base OFF | 11 | 47 | — |
| base ON | 11 | 47 | **58 / 58** |

- The defect is confirmed: with the switch ON the bare pass writes no `pitSiblings`. `pitSiblingAllow` is then empty,
  so the rung returns before `asked`, and the bare pass cannot measure the switch at all.
- The 47 refusals are the bare pass being inventory-less: combat ladder exhausted (26), bait chains (8), breakable
  rock (4), button stance (3), arena forecast (2), no corridor (2), and other. They happen before the pit, so the rung
  is never reached on them.

## 4. Design and change; OFF identity

**Where the rules come from: the leg's own preset.**
- Each leg row carries `preset`. That is the rules file `seedling-divergence-legs.mjs` built the leg (and its AP exit
  name `goal.name`) from: `frontend/presets/<preset>/AP_1/AP_1_rules.json`, now exported as `legRulesPath`.
- The bare pass reads that file only when the switch is ON and the leg is an exit leg.
- Why not a dump field:
  - The dump is written by a page run (`probe-seedling-divergence-sweep.mjs --dump`), which needs the wasm build.
  - Dumps already on disk would lack the field.
  - The probe's page fetches the same `seedling_playthrough/AP_1` rules anyway.
  - The preset is the honest source: the exit name being resolved comes from that very file.
- A leg with no `preset` gets no field, which is the stricter choice.

**Changes** (no solver change; `solverBot.js` untouched):

| File | Change |
|---|---|
| `seedlingDemo/pitLandingPick.js` | new `pitSiblingsFromRules(rules, exitName, player='1')`. ON it returns `pitSiblingsField(pitExitRows(rules, player), exitName)`; OFF it returns `{}`. It reads `PIT_LANDING_PICK.enabled`, the node/worker read. |
| `scripts/procgen/survey-seedling-route.mjs` | the reach-pit push calls the helper instead of its inline `pitSiblingTiles(pitExitRows(...))`. The two are equivalent (same switch, same `v.exitOut` guard). |
| `scripts/procgen/seedling-divergence-bare.mjs` | new exported `legRulesPath`, and `bareExitGoal(leg, rulesOf)`, the exit goal plus the helper's field when ON. One call site in `oneLeg`. When the field is present (ON only), the row also carries `pitSiblings: <count>`. |
| `docs/json/developer/procgen/seedling-bot.md` | § *The pit transport* names the bare pass as a producer; regenerated `README.md`/`architecture.md` word counts, `docsIndex.js`, `instruments.js` (a new `citedBy`). |

**Thread:** node only. The bare pass is a node CLI, one process per leg, and the solve runs in-process through
`createInPlaceProduceService`. No page or main-thread read is involved.

**OFF identity:**
- `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` gives
  `391322d681b7aa0229d94b3f6906d024` at the base (measured in a scratch worktree, since removed) and at the head.
- **Bare pass OFF, base vs head, the whole seedling_playthrough list:** 896/896 rows identical (`ms` stripped), with
  tallies `{"refused":166,"solved":520,"unresolved":197,"skipped":13}` on both. The base side ran the base's own
  `seedling-divergence-bare.mjs` (`git show 2ed5df5475:…`) against the head's modules. At that point the head's modules
  differed from the base only by the one added export in `pitLandingPick.js`.
- No OFF row has a `pitSiblings` key: 0 hits in the head's OFF output.

## 5. Rows and bounded vitest runs

`frontend/modules/seedlingDemo/pitLandingPickProducers.test.js` (default tier) gained a `describe` with 5 rows: 4 → 9
in the file.
- **One row per committed per-region pit world** (3: `seedling_er/AP_1`, `seedling_playthrough/AP_1`,
  `seedling_playthrough/AP_14089154938208861744`; found by data, the same `WORLDS` as the page row). For every pit exit
  of the world:
  - OFF: `bareExitGoal` is the four-field goal, and the rules loader is never called.
  - ON: the loader is called once, with the world's preset. The goal equals `{...base, pitSiblings: <the survey's helper
    on the same rules>}`. Its `pitSiblings` equal the page producer's (`realRoomPlaybackMap` →
    `resolveSeedlingAtlasGoal`) and contain the exit's own tile.
- A leg with no preset gets no field ON. The helper returns `{}` OFF.
- `legRulesPath(REPO, 'seedling_playthrough')` parses to the same rules as the committed world.
- **Mutant:** making the bare pass emit `pitSiblings: []` turns the 3 per-world rows red. It was reverted with
  `git checkout`; nothing was committed.

**Bounded runs** (by path only):
- `pitLandingPickProducers`, `pitLandingPick`, `pitLandingTargetPin`, `solverEnvChannel`, and in `scripts/procgen/`,
  `seedlingDivergenceSweep`, `seedlingDivergenceSolverEnv` and `surveyPreset`: 7 files, **91 passed**.
- `npx vitest run frontend/modules/procgenDocs/`: 8 files, **498 passed**.

**Regenerated and checked:**
- `census-seedling-solver-surface.mjs --write`: 382 rows, no diff, `--check` GREEN.
- `generate-procgen-reference.mjs`: `--check` ALL MATCH (the diff is word counts and one `citedBy`).
- `generate-docs-index.mjs`: written.
- `check-procgen-help.mjs`: ALL PASS.

## 6. Page play / game witness

None. No page play, no wasm walk and no sweep page run were done: no wasm build is staged here. Everything in § 7 is the
node bare pass.

## 7. Census: which seed-1 divergence-sweep legs the change can move

**The bare pass, head, switch ON vs OFF, by key.**

Over the whole list (896 legs): **895 identical, 1 moved**. The rung's counters (`PIT_LANDING_PICK_COUNTS`), read with a
scratch copy of `oneLeg` on every pit leg, show:
- OFF: `asked` 0 on all 58.
- ON: `asked` 0 on 57.
- ON: `asked` 1 on one leg, the mover. `sourceRefused` is 0 everywhere the rung ran.

| Leg (key) | OFF | ON | Rung (ON) |
|---|---|---|---|
| `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_3` | SOLVED 232 t, end L17 (120,56), deaths 0; the landing bills a hit | REFUSED: `reach-pit (14,4)->L17 -> bait (bob@208,32) stance -> bait (bob@192,80): the dwell's condition … is ALREADY TRUE before a tick is spent` | asked 1, tried 5, picked 0, `rows` [] (no note was written: the 5th attempt threw out of the rung) |

**Why it moves.**
- The goal is (12,4) and the source guard allows 7 tiles.
- The siblings are tried in the rung's fixed order: (12,3), (13,4), (13,3), (13,5), (14,4), (14,3).
- The 5th, (14,4), is refused by botDriverV2's dwell check. That check throws a `BotDriverV2Error`, which is not a
  `SolverRefusal`, so `attempt`'s catch undoes the attempt and re-throws it.
- The same refusal shows OFF on the leg whose goal *is* (14,4) (`… -> exit:out_pit_9_3`, REFUSED with the same dwell
  message). That leg has the same arrival.

**Why nothing else moves:**
- **L16, the other 13 legs:** 12 refuse before the pit, at the combat ladder or a bait chain, OFF and ON alike.
  `… in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_8_4` solves (217 t) with a clear landing, so the rung is not asked.
- **L84's 4 legs** (`level_84__r2c4 <- in_pit_L83_2_2 -> exit:out_pit_{4_3,3_4,4_4,4_5}`): SOLVED 100 t, 0 deaths, end
  L85, OFF and ON. The landing is clear, so the rung is not asked. This is the same as pit-pin's survey staging: the
  guard allows 4 tiles there (r2c4), and nothing asks.
- **The other solved pit legs**, all clear landings, `asked` 0:
  - L12 `out_pit_5_5` ×2;
  - L70 `out_pit_3_8`;
  - L83 `out_pit_2_2`;
  - L110 `out_pit_3_2`, a chained fall that ends in L2.
- **Door and other exit legs:** the exit goal gets `pitSiblings: []` (the name is not a pit row), but `solverGoalFor`
  copies the field only onto a reach-pit, so the solver goal is unchanged. Measured: the 628 non-pit exit legs are
  identical ON and OFF.
- **The page sweep's legs** (the real `probe-seedling-divergence-sweep.mjs`, with inventory staging) were not run here.
  On those, any pit leg whose landing is hit can ask the rung, and the same `BotDriverV2Error` escape can hit any of
  them whose sibling route meets a vanished bait body.

## 8. What the brief got wrong (measured)

- **"Expect steps 24/141's legs to move."** Not in the bare pass. Steps 24/141 are survey stagings (with the route's
  inventory) of L16 (12,3), `out_pit_7_2`. The bare pass is inventory-less, and both of its `out_pit_7_2` legs refuse
  OFF before the pit:
  - `… in_L15_144_16 ~> level_16__r1c1 -> exit:out_pit_7_2`: a bait chain;
  - `… in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_2`: a bait chain, ending at the combat ladder.

  The rung is never asked on either. The one L16 leg that does reach a hit landing moves the other way (§ 7).
- **"the rules (its dump carries none today)".** True, but the cheapest honest source turned out to need no dump change:
  the leg rows already name their `preset`, the file the goal's AP exit name was read from.
- **"OFF output identical (diff … on the seedling_playthrough preset)".** Done over the whole list, not only the pit
  legs. One caveat: it was done on the empty-dump staging, because the page's dump cannot be made without a wasm build
  (§ 3).

## 9. Residue / hand-overs

- **Hand-over (solver, `solverBot.js`; not done here, since this brief allows no solver change):**
  - `execReachPitLandingPick`'s `attempt` (`solverBot.js:38577-38585`) re-throws every error that is not a
    `SolverRefusal`. A sibling attempt that dies with `BotDriverV2Error` (and probably `SolverBotError` too) therefore
    kills the solve, instead of counting as a failed try (`row.ok = false`) with the goal's own attempt standing.
  - The catch also resets `goalPlanExtra`/`goalRides` before re-throwing. Even in the caught case, the own attempt's
    values are not restored by `undo()`; worth a look in the same fix.
  - Witness row: `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_3` on the bare pass with the empty
    dump. OFF it solves in 232 t; ON it refuses. The expected value after the fix is SOLVED, either the own 232 t or a
    hitless sibling.
  - Until then, flipping `PIT_LANDING_PICK` ON regresses this leg.
- **Not run:** the page sweep (no wasm build here), any wasm walk, the slow/train tiers. CI's vitest suite at the head
  has not been quoted.
- **Created and removed:**
  - a scratch git worktree of the base (for the base acceptance md5), with symlinked submodules, removed and pruned;
  - a stray log `/full-head-off.log` from a mistyped background command (an empty `$S`), removed;
  - scratch copies of the bare pass (base copy, probe copy) and every jsonl, which live in the session scratchpad only;
  - the on-disk mutant (§ 5), reverted.
