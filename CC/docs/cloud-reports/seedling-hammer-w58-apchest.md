# seedling-hammer-w58-apchest: the solver's three W58 AP-chest hand-overs (planner `seedling-hammer-phase-planning-20`)

## 1. SHAs

| | |
|---|---|
| Start (base) | `612f6794cbdbd0d2abdcb329961e2fb8ec1f0ff7` (`fidelity-scratch/w58-on-chest-a`: W58 `ce838c703a` merged onto chest A `86480fc0b7`, on main `e2403ea6b4`) |
| Fix commit | `fcb1f1da` (the executor, the CHESTSEAL arm, the text, and the rows). Its message carries `Planner: dispatch probe` |
| Census commit | `ec294988` (`census-seedling-solver-surface --write`) |
| Head | this report's commit |
| Branch | `claude/seedling-hammer-w58-apchest-fw95ql` |

The commits are self-contained: no merges, and no edits to W58's or chest A's files. They touch only `botDriverV2.js`
(`runChest` plus two new functions), `solverBot.js` (two new functions, one `export` keyword, two call sites), one new
test file and the census JSON.

## 2. The answer first

- **No switch.** The guard is the data: every new branch fires only on a `world.chests` row with `apChest: true`. No
  world on main has such a row. Acceptance md5 `391322d681b7aa0229d94b3f6906d024` is the same in four places: main
  `e2403ea6b4` without the fix, main with the fix (cherry-picked), the base, and the head (§4).
- **The result.** Both W58 witnesses now SOLVE on p4h: `l25-below` and `l11-below`, booted 16 px further south, with
  goal `collect-placement` at the chest. Each takes 21 ticks. The chest opens on the approach at t=19, and the AP take
  is banked as `{level, tag 0, by apitem@x,y, t 19}`. There are 0 player hits, no SealPiece, no `chestOpens` row, and
  the cell is clear. At the base, both throw *"opened at tick 1 but its SealPiece was never collected in 400 ticks"*.
- **The one thing to know first.** The W58 rows in `fidelityApChest.test.js` (6) and `fidelityL25ApItem.test.js` (4)
  are RED **at the base itself**, before this slice touches anything. They are the same 10 rows by name. The wasm
  manifest's `role: default` row is now `seedling_bot_ap_p4h` (P2, train 260), and those rows assume a p4g default.
  This is a re-merge question for fidelity and the planner, not this slice's (§8, §9).

## 3. The reproduction (measured, base `612f6794`)

- **JS, W58's repro.**
  - Setup: `AP_CHEST_PLANS` `l25-below` and `l11-below`, boot `y + 16`, `solveStaging(stagingFromTape(…))`.
    `createRunForStaging(…, deliveredSource, { capabilities: <p4h manifest row>, scratchPersistence: true })`.
    `solveSegment` with goal `collect-placement` at (96,96) or (32,48).
  - The world row is `{"id":"chest@96,96","persistTag":0,"apChest":true,"apItemId":"apitem@96,96"}`.
  - Both legs THROW `solverBot(l25-below) chest (96,96): chest@96,96 opened at tick 1 but its SealPiece was never
    collected in 400 ticks`, and the L11 leg throws the same.
  - After the throw: `earnedClears = [{level:25, tag:0, by:"apitem@96,96", t:19}]`, `chestOpens = []`, and
    `openChests ∋ chest@96,96`. So the open was correct and happened at t=19, on the approach. The *"tick 1"* in the
    text is the fallback `?? i`, because an AP open writes no `chestOpens` row to take `t` from.
- **Wasm, fidelity-30's battery 46693312365**, job `probe-seedling-wasm-vanilla-map` (142806640231, log read with
  `gh api`):
  - **D**: `solverBot(wasm-location-86) chest (48,16): chest@48,16 opened at tick 1 but its SealPiece was never
    collected in 400 ticks` (the FAIL).
  - **V**: the walk ends at `solverBot(wasm-location-11) chest (32,48): chest@32,48 opened at tick 1 but its
    SealPiece was never collected in 400 ticks`. This **confirms** that the V-arm refusal at Level 011 - Chest has
    the same cause: the text is identical, with a different chest.
- **What the model does after an AP open.** L11, `l11-below`'s keys for 6 ticks, then nothing, 90 ticks, recorded
  per tick:
  - **AP (p4h):**
    - The chest opens on tick 6. From tick 6, `plannerObstacleAt` at the cell's centre is null and `openChests` holds
      the id.
    - Both stay that way through the fade's end (tick 65) and after it, to tick 90.
    - The static `proximity-hazard:chest@32,48` volume is present on every tick, before and after the open.
    - `sealPiece` stays null and `sealCollections` stays 0.
  - **Vanilla (atlas):**
    - The same open on tick 6, the same passable cell and the same volume.
    - `sealPiece` is live from tick 6, and `sealCollections` reaches 1 by tick 21.
  - So the vanilla verb's 60-tick stand exists for the SealPiece in flight ("collect it in motion"). For an AP chest,
    nothing the model holds changes across the fade, so **the AP analogue is to finish at the open**.

## 4. Design + change, and OFF identity

**1. The executor** (`botDriverV2.runChest`; this slice's one licensed `botDriverV*` function, kept local):
- `const apChest = target.apChest === true`. For an AP chest:
  - `openedAt` is read from the `earnedClears` row `by` the chest's `apItemId` at its level and tag (new
    `apChestTakeRow`), not from `chestOpens`.
  - The wait `break`s on the first tick the chest is open.
- Then `return apChestOpened(…)` (new). Its effect set matches the vanilla verb's, as an exact set, with the AP take
  in place of the `chestOpens` row:
  - `chestLegOpened` exact: the leg opened only this chest.
  - The AP take row is present.
  - `chestOpens` holds **no** row for it: that ledger is the seal slots.
  - The cell is clear (`plannerObstacleAt`).
- The record carries `apTake: {by, level, tag, t}` in place of `collectedAt`/`deadFrames`. Each failure is a named
  `fail`.
- The vanilla path is untouched below the new line.
- The verb's NEVER OPENED refusal still fires first for an AP chest that never opens.

**2. The CHESTSEAL arm** (`solverBot.js`):
- New `chestSealRemovedFor(run, chest)` =
  `CONTACT_FIDELITY.chestSealRemoval && run.chestsSealRemoved === true && chest?.apChest !== true`.
- It is used at both sites: `senseContacts`' volume exemption (per chest) and the `collect-placement` `seal-removed`
  arm.
- An AP chest has no `checkBySeal()`. The model already agrees: `stepChests` skips it, and `openChestIdsNow` keeps it
  shut.
- Without an `apChest` row, the helper is the old expression.

**3. The text:**
- `resolveCollectStrategy`'s `collect` rejection calls the new `apChestCollectRejection(placement, chest)` when
  `chest.apChest === true`. It names `APChest.open()` as the collect, says the open is the AP check, and says it
  spawns nothing.
- The vanilla text is byte-identical.
- `resolveCollectStrategy` is now exported, so a row can read the real resolution.

No level id, coordinate or Seedling constant is in the logic.

**Guard: the data, not an env switch.** The licence is measured. `botDriverV2.js` and `solverBot.js` are identical
between `e2403ea6b4` and the base (`git diff --stat` empty), so the fix commit applies to main unchanged.
`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`, run in a scratch worktree with
`shared`, `vendor/seedling` and `flashPanel/wasm` initialised:

| tree | md5 |
|---|---|
| main `e2403ea6b4` | `391322d681b7aa0229d94b3f6906d024` |
| main `e2403ea6b4` + `fcb1f1da` (cherry-pick -n) | `391322d681b7aa0229d94b3f6906d024` |
| base `612f6794` | `391322d681b7aa0229d94b3f6906d024` |
| head (`ec294988`, primary tree) | `391322d681b7aa0229d94b3f6906d024` |

The vanilla control rows below are the per-path half of this. In each, the vanilla chest under the same keys and the
same 16-seal save gives the pre-slice record shape and text.

The decisions run in the solver and executor, on whatever thread runs `solveSegment` (the worker or node). No page
main-thread mapper reads a new switch, because there is none.

## 5. Rows + bounded vitest

**`hammerW58ApChest.test.js` (new, 8 rows):**
- Hand-over 1, the AP executor: two rows, `l25-below` and `l11-below` (+16 px, p4h). Each row checks:
  - The record `apTake` (`by apitem@x,y`).
  - `openedAt === apTake.t`.
  - No `collectedAt` and no `deadFrames`.
  - `ticks ≤ 1`.
  - `earnedClears` is exactly the take.
  - `chestOpens = []`, `sealCollections = []`, no SealPiece and 0 hits.
- Hand-over 1, vanilla control: the same leg on the atlas opens, collects its SealPiece (`collectedAt` an integer,
  `deadFrames > 0`) and stands the fade (`ticks > 60`), with `chestOpens` = that chest.
- Hand-over 2, `chestsSealRemoved`:
  - A 16-seal save on p4h: `run.chestsSealRemoved` is true, `chestSealRemovedFor(apChest)` is false, the chest is not
    in `openChests`, and the solve opens it through the verb (`apTake`, no `seal-removed` arm).
  - The vanilla control: the same save, a vanilla chest, gives `seal-removed` in 0 ticks.
  - Below 16 seals: false for both kinds.
- Hand-over 3, the text: the AP chest's rejection names `APChest.open()` IS the collect and "spawns nothing", and not
  the vanilla claim. The vanilla text is unchanged, byte for byte.

**RED at base.** I ran the same file with the base's two sources restored. A shim exported the two new names with
their base semantics: `resolveCollectStrategy` export-only, and `chestSealRemovedFor` = the old expression. Result:
**4 failed / 4 passed**. The four AP rows (both executor rows, the 16-seal AP row, the AP text row) were RED. The four
controls were green. At head: **8/8 green**.

**Bounded vitest at head.** The files are every `*.test.js` that `grep -arlE
"runChest|execChest|chestsSealRemoved|resolveCollectStrategy|chestSealRemovedFor|apChestCollectRejection"` finds,
plus the chest, CHESTSEAL and AP-chest neighbours and the census test. **14 files, 514 tests: 504 passed, 10 failed.**

| file | tests | result |
|---|---|---|
| hammerW58ApChest | 8 | ✓ |
| fidelityChestSeal | 7 | ✓ |
| hammerChestIncidental | 12 | ✓ |
| jsRuntimeLiveDelivery | 20 | ✓ |
| procgenChestGoal | 12 | ✓ |
| botDriverV2 | 136 | ✓ |
| chest | 24 | ✓ |
| sealCeremony | 20 | ✓ |
| solverBot | 102 | ✓ |
| solverBotLethalPit | 4 | ✓ |
| r8Acceptance | 95 | ✓ |
| scripts/procgen/seedlingSolverSurface | 36 | ✓ |
| fidelityApChest | 28 | 6 ✗ (**base's own**) |
| fidelityL25ApItem | 10 | 4 ✗ (**base's own**) |

The 10 reds are the same 10 rows by name at the base `612f6794` (both files run in the scratch worktree: 10 failed /
28 passed). The first one: `p4h declares apchest; p4g (the manifest's default row) does not` → `expected true to be
false`. The manifest's default row is `seedling_bot_ap_p4h`.

**Regenerate + `--check`:**
- `census-seedling-solver-surface.mjs --write` gives 375 rows: `botDriverV2.js` site counts +1/+2 and line moves.
  `--check` is GREEN.
- `generate-procgen-reference.mjs` and `generate-docs-index.mjs` produced no diff. `generate-procgen-reference
  --check` reports all modules matching.
- No docs edit under `docs/json/developer/procgen/`, so no procgenDocs pins are owed.

## 6. Page play / game witness

None recorded here: the wasm probe needs CI, and I cannot dispatch it (403). `fcb1f1da`'s message carries
`Planner: dispatch probe`. The probe to dispatch is the `Seedling wasm probe (manual)` battery,
`probe-seedling-wasm-vanilla-map`, at the pushed head. Predicted from the JS rows:
- D's first door-only target (`Level 086 - Chest`) and V's `Level 011 - Chest` no longer refuse on the SealPiece wait.
- Whatever refuses next is a new, named first refusal.

The game-side truth of the open itself (tick, AP take, no SealPiece) is W58's p4h witness (ALL CHECKS PASSED, 0 px).
This slice changes only what the bot does after the open.

## 7. Census: the seed-1 divergence-sweep legs this can move

- **On main (`e2403ea6b4`) and on any train without W58's model: none.** No `apChest` row exists, and the md5 is
  identical (§4).
- **On a train carrying W58 + chest A (p4h):** the 16 ledger chests are AP chests (L11, L12, L15, L17, L25, L36, L38,
  L40, L46, L48, L63, L71, L80, L86, L90, L98). From `seedling-divergence-legs.mjs` (909 legs, by KEY):
  - **Location legs whose goal is one of those chests (35).** These are the legs the executor fix moves, from the
    SealPiece refusal to a finish at the open:
    - `level_11__r4c2 <- in_L10_48_16 -> location:Level 011 - Chest` and `… -> location:L11 flag 0: chest@32,48 cleared`
    - `level_12__r42c28 <- in_L83_32_64 -> location:Level 012 - Chest`
    - `level_17 <- {in_pit_L16_7_2, in_pit_L16_8_2, in_pit_L16_9_2, in_pit_L16_7_3, in_pit_L16_8_3, in_pit_L16_9_3,
      in_pit_L16_8_4, in_L16_112_64} -> location:Level 017 - Chest` (8)
    - `level_25__r7c6 <- in_L28_96_0 -> location:Level 025 - Chest` and `… -> location:L25 flag 0: chest@96,96 cleared`
    - `level_36 <- {in_L12_168_368, in_light_boss_exit_L69_112_96} -> location:Level 036 - Chest`
    - `level_38__r8c9 <- in_L37_288_0 -> location:Level 038 - Chest` and `… -> location:L38 flag 1: chest@144,112
      cleared`. L38's AP chest sits under a Cover; see W58's STOP.
    - `level_40__r26c13 <- {in_L39_144_0, in_L43_176_464} -> location:Level 040 - Chest`
    - `level_71__r0c6 <- {in_L72_0_256, in_L75_64_224, in_L76_0_80, in_L80_32_0} -> location:Level 071 - Chest`
    - `level_86 <- in_L0_160_272 -> location:Level 086 - Chest`
    - `level_90 <- in_L89_256_0 -> location:Level 090 - Chest`
    - `level_98 <- {in_L93_112_80, in_L99_112_112} -> location:Level 098 - Chest`
    - `level_15__r6c8 <- {in_L14_32_64 ~> level_15__r1c5, in_L16_16_64 ~> level_15__r1c9} -> location:Level 015 - Chest`
    - `level_46__r1c26 <- {in_L45_112_0 ~> level_46__r0c11, in_L47_240_464 ~> level_46__r0c11, in_L58_80_16 ~>
      level_46__r6c24} -> location:Level 046 - Chest`
    - `level_48__r11c9 <- in_L47_216_112 ~> level_48__r18c7 ~> level_48__r2c10 -> location:Level 048 - Chest`
    - `level_63__r6c15 <- in_L65_128_0 ~> level_63__r6c9 -> location:Level 063 - Chest`
    - `level_80__r6c5 <- in_L71_224_304 ~> level_80__r0c2 -> location:Level 080 - Chest`
  - **Exit legs on those 16 levels whose route meets an AP chest as a door obstacle** (`resolveChestStrategy` →
    `execChest` → `runChest`). The same executor change applies, but which of the 259 other legs on these levels
    cross a chest is only known by running them. Not enumerated here.
  - **The CHESTSEAL arm.** It moves only legs where the save holds all sixteen seal parts and the goal or contacts
    meet an AP chest. As an upper bound, 49 legs on these levels have ≥16 `Seal` items in their sphere inventory.
    The route's `Seal` items go up to 23, so whether a leg's staged `seal_parts` reaches 16 is the staging's
    question.
    - Before the fix, such a leg got the `seal-removed` record for a chest that is still Solid.
    - After the fix, it opens the chest.

## 8. What the brief got wrong (measured)

- "the chest executor (the collect-verb wait in `botDriverV2.js` ~5320–5370)": right file and region (the wait is at
  ~5300–5345 on the base). W58's report calls it a `solverBot.js` hand-over, and the brief is the accurate one.
- "`chestsSealRemoved` at ~6509 and ~34976 on main": on the base these are `solverBot.js:6746` (`senseContacts`) and
  `:37885` (the `seal-removed` arm). `resolveCollectStrategy`'s text is at `:9389`, not ~9003. Only line drift.
- "the fade/stand wait … must also have a correct AP-chest analogue": measured (§3). The analogue is **no stand**.
  Nothing the model holds changes across an AP chest's fade.
- "Bounded vitest: … every existing test file that names the chest executor": `grep -arl` finds 4 existing files plus
  the new one. I widened the list to the chest and AP-chest neighbours (§5). Two of them are RED **at the base**
  (10 rows). The brief's base is not green on W58's own rows, because P2 moved the manifest default to p4h after W58
  was written.
- Expected acceptance md5 `391322d681b7aa0229d94b3f6906d024`: correct at main, base and head.

## 9. Residue / hand-overs

- **Fidelity / planner (re-merge), base RED:** at `612f6794`, 6 rows of `fidelityApChest.test.js` and 4 of
  `fidelityL25ApItem.test.js` fail because the manifest's `role: default` row is now `seedling_bot_ap_p4h`. These
  rows assume a p4g default: "p4g (the manifest's default row) does not", the "same record whether the build is named
  or not" rows, the `setModelBuildDefault` restore, and L25APITEM's apitem take. Not this slice's files.
- **Planner:** dispatch the wasm probe (`probe-seedling-wasm-vanilla-map`, plus the battery as you see fit) at the
  head. I cannot dispatch (403).
- **`procgenOracle.isChestCollect`:** it certifies a `chest` record only by `collectedAt` or `seal-removed`. An AP
  chest's record carries `apTake` instead, so a procgen world with an AP chest would not certify it. No procgen world
  has one today, and the file is outside this brief. If one ever does, the fix is to accept `apTake`.
- **W58's STOP (Cover/APChest same-frame order) is unchanged.** It is the model's. The executor reads whatever tick the
  model opens on.
- **Follow-ups:** none received from `seedling-hammer-phase-planning-20` during this session.
