# seedling-hammer-wba-verbhold — the walk blade arm keeps a pending verb's item (the L40Bk2 (r))

Slice `seedling-hammer-wba-verbhold` (Opus, cloud). Planner: `seedling-hammer-phase-planning-27`. ⚖ The maintainer
approved the slice on 2026-12-13 (*"Scope the fix slice (Recommended)"*). No planner follow-up arrived during the
slice.

## 1. Start SHA, head, branch

- Start: `origin/hammer-harvest/wbarm-pins` @ `ac529f75c0` (the WBA flip branch `5b62294334` + the wbarm-pins pins).
- Branch: `claude/seedling-wba-verbhold-fix-4xh5lm`.
- Head: the commit that carries this report. The code head is `420dbcf7`.
- Commits, one per step:
  - `758aece4`: the switch, OFF;
  - `6d39dc11`: the rows and the solver-surface census;
  - `c0bbc12d`: the flip, ON by default;
  - `0aa2b8fe`: retitle `fidelityL40Latch.train.test.js`;
  - `420dbcf7`: retitle `fidelityL40Bk2.train.test.js`.

## 2. The answer first

- **The one thing to know first:** the (r) is not a re-select cost or a mispriced slot. The arm selects the sword on
  the corpse weigh's walk to bump 2's stance. The weigh still needs the Fire for that bump. Two sword swings make the
  walk 3 ticks shorter, the bump lands 5 ticks early, and the whole plan shifts. Four ticks early, the chooser skips
  the bait of `bob@192,480`, the bob hits twice, and the run falls into L43.
- **The switch:** `WALK_BLADE_ARM_VERB_HOLD`.
  - Env: `SEEDLING_WALK_BLADE_ARM_VERB_HOLD`, in `SOLVER_ENV_NAMES`. Wrapper: `withWalkBladeArmVerbHold`. File:
    `walkBladeArm.js`.
  - It landed OFF (`758aece4`) and was flipped ON by default (`c0bbc12d`, `!== '0'`, `_DEFAULT = true`, docblock
    line "⚖ the maintainer 2026-12-13").
- **The result** (the pocket boot, `l40Bk2Solve(l40Bk2PocketBoot(), { weighHypothesisChain: true })`):

  | arm | verdict | ticks | replay hits | deaths |
  |---|---|---|---|---|
  | WBA ON, hold OFF | REFUSED (in L43) | 3702 | 2 (`bob@192,480` t3650, t3680) | 0 |
  | WBA OFF | SOLVED | 4692 | 0 | 0 |
  | WBA ON, hold ON (the new defaults) | SOLVED | 4692 | 0 | 0 |

  - With the hold ON, the plan's inputs and equips equal WBA OFF's, so the plan is again the game-recorded
    `l40bk2-pocket-shipped`.
  - `fidelityL40Bk2` › "AFTER (the shipped defaults)" is **GREEN**: 4692 t, hitless, no worse than the OFF row.
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024`. Measured at the base, at the OFF commit, at
  the flip's default, and at the flip with `=0`. The flip does not move the acceptance batch.

## 3. The reproduction (measured)

The probes were scratch scripts (untracked, deleted). They solve from the pocket boot, then fold the plan or refused
prefix onto the boot and replay it on a fresh run (`runTape` with the atlas level source) to count hits. A temporary
`console.error` in `walkTo` logged each walk's tick, selected weapon and `what`; it was reverted before the first
commit.

- **Measured at the base:**
  - WBA ON: REFUSED at 3702 t, *"no corridor for goal collect-placement toward (168,680) in level 43 … A\* start tile
    (4,18) … not walkable"*. The replay hits `bob@192,480` at t3650 and t3680, and crosses to L43 at t3702. 74
    equips; the one `WALK_BLADE_ARM_COUNTS` row is `{t:247, level:40, from:'fire', slot:0}`.
  - WBA OFF: SOLVED, 4692 t, 0 hits, 0 deaths, 72 equips, no arm row.
- **The decision point.**
  - The walk at t247 is `… -> weigh -> corpse bump 2 stance (488,424)` (15 strike bodies in the room).
  - This is `execCorpseWeigh`. It selected the Fire (slot 1) at t133 for its bumps. It keeps the Fire through the
    walk to each bump stance, and restores the sword only after the last bump.
  - OFF, the walk keeps the Fire. ON, the walk arm selects the sword (slot 0). After the walk, the verb re-selects
    the Fire itself at t263 (its `primaryWeapon !== 'fire'` check).
- **Why that costs the solve** (keys and positions, ON | OFF):
  - The first divergent tick is **t249**. Both walks press `primary` at t247: OFF it is a Fire press, ON a sword swing.
    ON swings again at t249; OFF does not.
  - The player's y on the walk up: t250 435.32 | 437.32, t255 427.57 | 431.57. The ON walk ends at t260, OFF at t263.
  - The bump press: **t263 | t268**. The corpse starts gliding at t270 | t274 and rests at y 392 in both. The sword
    is restored at t377 | t382.
  - From t379 the keys are OFF's shifted by **4 ticks**, for t379–408. After that the plans part.
  - At about t3400 the chooser differs. OFF walks to `bait (bob@192,480) stance` at t3407, then `kill
    (puncher@128,624)` at t3642. ON goes straight to `kill (puncher@128,624) stance (168,680)` at t3399. The bob
    hits it at t3650 and t3680, and the run crosses into L43 at t3702. There the next corridor's start tile is a wall,
    so the solve refuses.
  - **So:**
    - It is not a re-select tick: the re-select costs no tick, because an equip is a field.
    - It is not a mispriced slot at t247: the corpse oscillates in place (y 408 / 407.5) until each run's bump,
      ON and OFF.
    - It is the arm taking a pending verb's item. The verb's timing moves, and the chain diverges into a 30(c) part
      4 ticks later. The walk certified at t3399 drove into two bob hits.
    - That 30(c) part is reachable only on the shifted timeline. OFF, and with the hold ON, the solver baits the bob
      first.

## 4. Design + change, OFF identity

- **The rule (ON):**
  - A verb that selected an item and walks on before its next use passes `walkTo` the slot it still needs
    (`opts.verbHold`).
  - `walkTo` pushes that slot onto a stack (`verbHolds`) for the walk and every walk nested in it. The slot is
    popped in `finally` when the walk returns or throws.
  - `walkBladeArmEquip` keeps a selection the stack holds (`walkBladeArmHeld`) and counts a
    `WALK_BLADE_ARM_VERB_HOLD_COUNTS` row `{t, level, held, slot}`.
- **"Still needed" comes from the plan, not an item list.**
  - The corpse weigh passes the hold only on the walk to a bump's stance. That walk exists only because another
    bump, a Fire press, is pending; the hold is the Fire's slot in the run's own slot array.
  - The hold ends when the verb returns. So a selection left by a finished verb (the L65 → L68 arrival with the wand
    selected) still arms the blade.
  - The WBA rule reads only the hold and the selected slot: no level, no coordinate, no Seedling constant.
- **Which verbs pass a hold:** only `execCorpseWeigh`'s stance walks.
  - The other Fire users (`runFire` for a block, BURN, the arena burn) select the Fire, press, and restore it with no
    walk in between, so the walk arm never sees their item.
  - Over the 50 captured requests (§7), the only arm rows at the new defaults are two `from:'wand'` rows at t0. Those
    are selections a finished verb left, not a pending use.
- **Thread:** read inside `solveSegment` (solverBot's `walkTo`), so the page's SOLVE WORKER and node. No main-thread
  mapper reads it. The page's worker has no `process`, so the switch is ON there by default, as WBA is.
- **Hunks in `solverBot.js`:**
  - one import;
  - the hold check in `walkBladeArmEquip`;
  - the `verbHolds` stack and a new `walkTo` wrapper (the old body is the `walkToArmed` binding, unchanged);
  - the `verbHold` option on the corpse weigh's stance walk.
- **OFF identity:**
  - OFF, nothing is pushed or read. The corpse walk's option is added only when the switch is ON.
  - md5: base `391322d681b7aa0229d94b3f6906d024`; switch OFF (`758aece4`) the same; flip default (ON) the same; flip
    with `=0` the same.
- **Generated surfaces:**
  - `census-seedling-solver-surface --write` (382 rows; `solverBot.js` gains sites), then `--check` GREEN.
  - `generate-procgen-reference --check` all match. `generate-docs-index --check` current.
  - No docs under `docs/json/developer/procgen/` were edited.

## 5. Rows + bounded vitest runs

**New rows:**

- `walkBladeArm.test.js` (default tier), 5 rows:
  - the switch ships ON, and its env name is in the table;
  - `withWalkBladeArmVerbHold` restores, also on a throw;
  - the instrument resets;
  - `verbHoldSlot` (pure);
  - `walkBladeArmHeld` (pure), including a nested hold and the L65-shaped case of an unheld selection.
- `hammerWbaVerbHold.train.test.js` (train tier, the pocket boot as the witness, WBA ON), 3 rows:
  - hold OFF: arm row t247 from Fire, REFUSED 3702 t in L43, replay hits `bob@192,480` t3650 and t3680;
  - the control, WBA OFF: SOLVED 4692 t, hitless;
  - hold ON: hold row `{t:247, level:40, held:'fire'}`, no arm row, SOLVED 4692 t, 0 hits, 0 deaths. Inputs and
    equips equal the control's.
  - Each solve takes about 30 s, and the file 103–131 s.
  - The file has no row in `scripts/test/train-shard-costs.json`, so the train plan gives it the lightest shard and
    warns. Adding a measured cost is the train's call.

**Bounded runs.** All were run at the flip head's content, by path, one file at a time with `--maxWorkers=1` (slow and
train under their configs). The files are every one the wbarm-pins slice touched, plus mine:

| tier | files | result |
|---|---|---|
| default (one run of the five) | walkBladeArm, pressWaitHitRefused, hammerModelLimit, spearPressGateWait, hammerLatchWeigh | **47/47** |
| default | fidelityCorpseBump | 19/19 |
| default | fidelityTurretCircle | 18/18 |
| slow | fidelityWandTrapBodies | 3/3 |
| slow | fidelityWandEnemyBodies | 4/4 |
| train | hammerWbaVerbHold (new) | 3/3 (131 s) |
| train | walkBladeArm | 2/2 |
| train | fidelityL40Latch (retitled) | 5/5 |
| train | **fidelityL40Bk2** (retitled; the (r) row) | **3/3**: the AFTER row is green |
| train | fidelityCorpseBump2 | 3/3 |
| train | hammerSouthDoor | 4/4 |
| train | hammerL98L99 | 7/7 |
| train | hammerEntry37Wall | 3/3 |
| train | hammerPocketBurn | 4/4 |
| train | hammerBk2Combat | 4/4 |
| train | hammerTurretApproach | 3/3 |
| train | hammerApproachOrder | 7/7 |

All 19 files are green: **(e) 0, (p) 0, (r) 0**. No row needed re-recording. wbarm-pins' (r) row is fixed by the flip.

No unfiltered vitest was run locally (Ruling 52). The suite number comes from CI at the pushed SHA.
`lintGateLabels.test.js` is 14/14 with the new titles.

## 6. Page play / game witness

None was made. Two game witnesses apply:

- **`l40bk2-pocket-shipped`:** the committed game recording, 0 px, never hit. At the new defaults it is again the
  solver's plan, input for input and equip for equip (`fidelityL40Bk2` AFTER row, green). No new recording is needed
  for it.
- **`l40latch-orbit-shipped`:** with the hold ON, the TRUE shipped defaults' latch plan is again this recording:
  4144 t, inputs and equips equal. The hold keeps the Fire at t1119, and there is no arm row. The wbarm-pins "COVERAGE
  LOST" note on that row no longer holds at these defaults.

## 7. Census

**Scope.** The switch can move a solve only where the walk arm would fire while a verb's pending use holds the
selection. In code, that is only `execCorpseWeigh`'s bump-stance walks, with the blade held and strike bodies in the
room.

**Measured over every committed captured page request.** That is 50 fixtures (`fixtures/**/*request*.json.gz`), each
solved by `solveAnytime` at the shipped defaults with the hold ON:

- A hold row appears on exactly **two**, the L40 Boss Key 2 legs:
  - `level_40__r32c36 <- in_L39_144_0 ~> level_40__r23c29 -> location:Level 040 - Boss Key 2` (fixture leg873):
    - hold rows at t707 (two passes);
    - the answer does not move: the dashless pass's plan, `535a61951b01`, 4491 t, hitless, both ON and OFF;
    - the hold acts only in the full pass, whose plan is not the one shipped.
  - `level_40__r32c36 <- in_L43_176_464 ~> level_40__r23c29 -> location:Level 040 - Boss Key 2` (fixture leg874):
    - hold rows at t730 and t559;
    - hold OFF: the full pass, `14287cedbaf6`, 4327 t, hitless (the wbarm-pins value);
    - hold ON: `a9ccf0f57ae7`, 4308 t, hitless. That digest equals the plan with WBA OFF, so the hold returns this
      leg to its pre-WBA plan.
- The two `step189-lavarunner` L71 requests carry WBA rows `{t:0, from:'wand'}`, but no hold. The wand was left by a
  finished verb, so the arm still fires, as intended.
- The other 46 requests show no arm row and no hold row.

**Fixture stagings, not route legs:** the L40 pocket boot (the (r)) and the L40 latch boot (hold row t1119; it
restores the `l40latch-orbit-shipped` plan).

**Expected for the planner's sweeps:** movers only on the two L40 Boss Key 2 legs above, each to its WBA-OFF plan or
unmoved. I did not run the full sweeps.

## 8. What the brief got wrong (measured)

- *"The walk arm selects the sword away from Fire, which a pending weigh/burn still needs."* Right, but the verb is
  the corpse weigh (bump 2 of `iceturret@472,400`'s corpse onto `button@480,384`), not a burn. And the cost is not a
  failed re-select: the verb re-selects the Fire itself at t263. The cost is that the sword walk is 3 ticks faster,
  which moves the bump 5 ticks and the whole chain after it (§3).
- *"Fidelity-34's two requested retitles … If the new switch makes the latch/control rows runnable under true shipped
  defaults again, say so."* It does, for both:
  - latch: 4144 t, equal to `l40latch-orbit-shipped`;
  - Bk2 control (true defaults minus `CHOOSER_CUT` alone): 2650 t, inputs, equips and refusal equal to
    `l40bk2-pocket-chain`.
  - I made the retitles as asked and kept the `withWalkBladeArm(false)` wraps. The measured numbers are in each row's
    comment. Dropping a wrap, which would restore the "shipped defaults" title and coverage, is fidelity's call per
    file.
- The md5 was not expected to move, and it did not: `391322d6…` at every point.

## 9. Residue / hand-overs

- **To fidelity:**
  - `fidelityL40Latch` and `fidelityL40Bk2`'s control can drop their WBA wraps at the new defaults (§8).
  - The wbarm-pins hand-over for a new `l40latch-orbit-shipped` recording is moot at these defaults.
  - The other game-tape follow-ups from wbarm-pins §9 (`corpsebump-l40-t2-holder`, `turretcircle-l40-t2-holder-sword`,
    `corpsebump2-walk-press`) were not re-measured here. Their rows are WBA-OFF BEFORE pins and stay green.
- **To the planner:**
  - Run the full sweeps (flip / flip=0 / main pin). The expected movers are in §7.
  - The new train file has no shard-cost row.
- **The 30(c) part this slice routed around:** on the shifted timeline, the certified walk to the puncher kill
  stance at t3399 drove into two `bob@192,480` hits. The hold avoids that timeline; it does not fix that walk's
  certificate. A row for it would use the hold-OFF arm (`hammerWbaVerbHold` › hold OFF) as its witness.
- **Model files:** none touched. Nothing under `contactFidelity.js`, `levelRun.js`, `dangerMap.js`, `botDriverV*.js`
  or `flashPanel/*`.
