# Cloud report: rules-bulb-gate-witness (witnesses + Phase 0 census for the Bulb gate, K-b′ + D)

Base `origin/main` = `d7b7f9e0ee2f2164ceb20e4e72042c58d3880b8d`. Every game row was played on the default build `seedling_bot_ap_p4h`. Each row is 2 fresh pages unless stated otherwise. This slice changes no rule, preset, atlas or table. The prototype is kept only as a patch: [`k-b-prime-d.patch`](rules-bulb-gate-witness-evidence/k-b-prime-d.patch). Evidence is in [`rules-bulb-gate-witness-evidence/`](rules-bulb-gate-witness-evidence/).

## ⚠ Read first

1. **No prototype variant LOOSENS any row.** Neither the edge diff nor the closure diff finds a LOOSEN, on either arm.
2. **Variant P1 (occupancy on the resting cells) OVER-TIGHTENS, and the game contradicts it.** P1 makes L75 → Darkshield and L75 → L73 (through L74) need the Dark Suit. On the game, L75 → Darkshield is **GAME YES without the suit** on every arm, 7 arms plus route plus a no-shield corridor line, 0 hits each. **Do not build P1.**
3. **Both variants tighten an UNWITNESSED, USED level: L40.** The general cut-vertex/pin test also catches four non-Bulb bodies there: bob@736,752, bob@736,800, bob@192,480 and puncher@128,624. These are pin-only charges, with no death tile. Closure moves:
   - **22 pairs on AP_1 and 30 on ER**, all TIGHTEN, and only in states that hold no arm;
   - the L40 Chest and Totem Part 160,640, and the L39/L19 exits.

   The survey uses L40 on legs 6.3–11.2, but the route holds the Sword there, so no seed-1 sphere moves. Nobody has witnessed those gates on the game. Either the build scopes K-b′ to bodies with a `dropDeath` tile, or it owes L40 witnesses first.
4. **The one witnessed, intended tighten is a USED row.** It is `level_74__r2c2 -> level_74__r8c1` (step 195's exit to L75), which becomes `Dark Suit & arms`. The survey under P2 re-routes leg 12.1 via L73 → L72 → L71. **A walk re-check is owed** (see § Build sketch).
5. **The current reverse row `level_74__r8c1 -> level_74__r2c2` is STRICTER than the game, not looser.** The game passes it with no arm and no suit, because the Bulb drowns itself in the (2,8) lava. This conflicts with `rules-k-exempt-entry`'s "L75 → Darkshield GAME NO 4/4". My lines and tapes are in `solve/l74-rev.*` and `author/l74-rev-corridor.nakedM.*`.

## (a) Per-passage answer table

Arm key:
- `route` = the step-195 staging's own holdings (Sword ×2, Spear, Shield ×1, Fire, no suit).
- `<arm>` keeps the route's non-arm items, including Shield ×1 and Fire.
- `none` = no arm. `bare` = no arm and no Fire. `naked` = no arm, no Fire, no Shield.
- `+ds`/`-ds` = with/without the Dark Suit.

YES means every page finished at the goal with 0 hits and 0 contacts.

| Passage | AP row(s) today | With the suit (+ds) | Without the suit (−ds) | Verdict vs row |
|---|---|---|---|---|
| **L74 r8c1 → r2c2 + Darkshield** (from the L75 arrival, boot (16,128)) | `r8c1 -> r2c2 = Or(Sword, Spear, Wand, Shield×2)` | **GAME YES**: spear, sword, sword1, wand, none, bare. shield2+ds: solver refused (LavaRunner bait, not the Bulb) | **GAME YES**: route, shield2, spear, sword, sword1, wand, none, bare. The Bulb drowns in the (2,8) lava (`Bulb(36,128)X`, gone by t81–84), and drowning writes no lava (`Enemy.as:84-89`, `destroy`, no drop). `naked-ds`: the corridor line `author/l74-rev-corridor.nakedM` crosses (1,7)→(4,6) and the Bulb drowns at t83. The Darkshield itself is refused by a LavaRunner, not the Bulb | Row is **stricter** than the game (it needs an arm, the game needs none) |
| L74 r2c2 → r8c1 → L75 (the step-195 exit) | `r2c2 -> r8c1 = Or(arms)` | GAME YES with ds+wand (`rules-l74-darkshield-witness`, `exitleg/exit-ds-wand-solver`) | **GAME NO**: 5 lines × 2 pages (same report) | Row is **looser** than the game: the known defect K-b′+D fixes |
| **L73 fwd** (L72 arrival (32,128) → L74 door (64,0)) | `r8c2→r5c7 = DS ∣ arms`; `r5c7→r4c4 = arms`; `r4c4→r0c4 = (DS & arms) ∣ Sword ∣ Spear` | **GAME YES**: shield2, spear, sword, sword1, wand, none, bare | **GAME YES**: route, sword, sword1. spear, wand, shield2, none and bare were solver-refused: the Bulb hits during the 23-tick Fire rock-break wait at rock (4,3). **UNWITNESSED: spear-ds**, which the row admits | Row is equal to or stricter than the game on every witnessed arm; spear-ds is open |
| **L73 rev** (L74 arrival (64,16) → L72 door (32,144)) | `r0c4→r4c4 = (DS & arms) ∣ Sword ∣ Spear`; `r4c4→r5c7 = arms`; `r5c7→r8c2 = DS ∣ arms` | **GAME YES**: shield2, spear, sword, sword1, wand, none, bare | **GAME YES**: route, shield2, spear, sword, sword1, wand, none. bare-ds was refused (it cannot break the rock: rock, not Bulb) | Row is **stricter** (wand-ds, shield2-ds and none-ds pass on the game) |
| **L77 fwd** (L76 arrival (16,32) → L78 door (96,304)) | `r2c0→r15c6 = (DS & arms) ∣ ((DS ∣ Spear) & arms)`; `r15c6→r18c6 = arms` | **GAME YES**: shield2, spear, sword, sword1, wand, none. The Bulb drowns at (86,96) | Solver refused on every arm including route, by the **LavaTrap (96,192)**, not the Bulb | The Bulb does not gate it |
| **L77 r2c0 internal, south** (door (0,2) → row 10; the Bulb's own passage) | none (one region, r2c0) | n/a | **GAME YES**: shield2, spear, sword, sword1, wand, none, bare. bare/none use the Shield ×1 knockback into lava (5,6); the swords kill it (`author/l77-s.*Mds`). `naked-ds`: no clean model line, **UNWITNESSED** | Matches "free" |
| **L77 r2c0 internal, north** (staged at (64,160) → L76 door (0,32)) | none (r2c0) | **GAME YES**: shield2, spear, sword, sword1, wand, none, bare | **GAME YES**: route, shield2, spear, sword, sword1, wand, none, bare | Matches "free" |
| **L77 rev** (L78 arrival (96,288) → L76 door (0,32)) | `r18c6→r2c0 = DS & arms` | **GAME YES**: shield2, spear, sword, sword1, wand, none | not attempted: the row needs the suit, and the blocker is the LavaTrap | n/a |

Geometry (`tools/geom.mjs`, `kb-census.P2.txt`):

- **L74**: the Bulb (48,112) spawns on a cut vertex, (3,7), of the corridor between r2c2 and r8c1. A weapon kill writes lava (17) on (3,7)/(4,7), which seals the corridor for a suitless player. The (2,8) lava is natural.
- **L73**: the Bulb (80,80) is **not** on a cut vertex. Its kill lava has a way around.
- **L77**: the Bulb (80,72) sits in a 3×2 room. The cut vertices near it are (5,3) and (7,5), but the Bulb's resting cell is not one of them. Its pursuit ends in lava (5,6) (the drowns at (86,96)).

So only L74's Bulb sits where its death lava cuts a passage. The other two Bulbs are, correctly, not charged.

Game rows: `solve/l74-rev.play.log`, `solve/batch2.play.log` (106 rows), `author/author.play.log`. Summarise them with `node tools/summarize.mjs <log>…`.

## (b) Persistence verdict: the death lava lasts only the VISIT

**Source.** Every way back into a room builds a `new Game`: Teleporter, death `restartLevel()` (`Game.as:2031-2033`), menu Restart (`Game.as:1350`, `new Game(level,…,true)`) and the fallthroughs at `Game.as:1322/1339/1355`. The constructor calls `loadLevelIndex(level)` (`Game.as:842`), which calls `loadLevelXML` (`Game.as:2546`). That rebuilds every `Tile` from the OEL (`Game.as:2123+`) and re-adds the Bulb unconditionally, with no tag (`Game.as:2288`). The lava write is `tile.t = 17` on a live `Tile` in `Bulb.endAnim` "drop" (`Bulb.as:74-80`), so it is not in the XML. The save (`Main.as`, `SharedObject` `SAVE_FILE.data`) stores items, keys, totem/seal parts, flags, level and position. It has no tile field: `grep -c tile Main.as` = 0. So a save/reload also rebuilds the room from the XML.

**Tape** (`persist/`, 2 fresh pages each, identical). In all three, the sword kills the Bulb at (40,120). The corpse holds still t51–84, and at **t67** lava is written under it on tile (2,7).

| Tape | What happens | (2,7) afterwards |
|---|---|---|
| `persist-control` | The player stands on (2,7) at the kill: drowning contact t67–96 (`drown_timer` 10 → 0.5), death, restart at t97 to (24,136); the Bulb respawns at (55,121) | n/a (control: the kill **does** write lava) |
| `persist-death` | Same death and **restart** at t97; the Bulb respawns at (56,120) at t98, then drowns in the (2,8) lava (`X`); the player then walks (24,136) → (75,124) | crosses (2,7) t347–360: **0 contacts** → the lava is gone |
| `persist-reentry` | Kill while standing on (1,7); out to L75 at t86 (door), step off 4 px, back to L74 at t105; the Bulb respawns at (54,121), then drowns | crosses (2,7) t276–289: **0 contacts** → the lava is gone |

Not taped: the menu Restart and a save/reload. The harness has no menu or save driver. Both reach the same `new Game` → `loadLevelXML` path, so the verdict rests on the source for those two.

**Consequence for D.** The death tile is a within-visit fact. The charge it adds belongs on the passages the player must cross **after** the kill, in the same visit. It does not belong to the level for good. Every re-entry respawns the Bulb, so the gate is re-priced per visit, and a stateless AP rule is the right shape.

## (c) Phase 0 census: K-b′ + D prototype

**Prototype** (`k-b-prime-d.patch`, applied only in a scratch worktree at the base). It touches two files, neither in the engine closure:

- `scripts/procgen/seedlingChaserPursuitGuard.js`:
  - `cutVertices` (iterative Tarjan over the unconditioned open cells);
  - `bottleneckVerdict`;
  - `bottleneckCharge`;
  - `stampBottlenecks`;
  - a hook in `stampChaserGuards` behind `BULB_PROTO`.
- `scripts/procgen/make-seedling-playthrough-rules.mjs`: passes `level`, plus `bottleneckEngineLure`, which drives real engine lures through `createRunForStaging`.

Two variants:

- **P1**: `stampOccupancy` on the body's resting cells.
- **P2**: directional `enter[dir]` gates, only on the sides where no lure frees the corridor. A side is free if some lure there ends with the body drowned, or resting off every cut vertex.

The charge is `allOf(arm, tileSemantics(CHASERS[tag].dropDeath.becomes).condition)`, which for the Bulb is `arm & hasDarkSuit`. Bodies with no `dropDeath` get the arm alone.

**Hashes.**

- `engineMd5 8626ed2f79ca3dd501c2df8e0777e469` (42 files) **before and after**. The prototype touches no closure file (`--print-engine-closure` in both trees).
- The playthrough atlas moves:
  - atlas id `seedling-ba68d248` → `seedling-90c1211b` (P2) / `seedling-5f97af00` (P1);
  - file md5 `d1850e3d…` → `02f608f0…` (P2) / `27a64d46…` (P1).
- I did **not** measure `payloadMd5` after the change. The maze step refuses (`the sub-region partition has no entry for "seedling-90c1211b"`) until the partition step re-runs. The base is `0fa571c9cb23f62d8159a14f04e7c413`. The maze payloads derive from the moved atlas, so expect it to move, the derived-rule table to go stale, and a probe refresh to be owed.
- The census producers ran with **no** derived-rule table, for base and prototype alike. I checked that base-without-table is semantically identical to the committed presets (0 moved).

**Edge-level diff** (`tools/rulediff.mjs`), both variants, both arms: **2 rows moved, both TIGHTEN, 0 LOOSEN.**

- P2: +61 / −17 rows from re-partition (69/17 for P1 ER).
- The added and removed rows are region splits in L40, L54, L74 and L98, so the edge diff alone is confounded.
- I therefore also diffed the **closure** (`tools/closurediff.mjs`): for every item state over a level's items, what each node that exists in both files reaches (other-level neighbours and the level's locations).

| Level / pair | Arm | P2 | P1 | Old → new | Witness | Current route (survey `--through=end --derive-only` at base; seed-1 sphere) |
|---|---|---|---|---|---|---|
| **EXIT `level_74__r2c2 -> level_74__r8c1`** | AP_1 + ER | TIGHTEN | TIGHTEN | `Or(Sword, Spear, Wand, Shield×2)` → `Dark Suit & Or(…)` | **WITNESSED**: GAME NO without the suit (5 lines × 2 pages), GAME YES with the suit + Wand (`rules-l74-darkshield-witness` § The exit leg) | **USED**: step 195 / leg 12.1 (`level_74__r2c2 > level_74__r8c1 > level_75…`). Under P2 the survey re-routes leg 12.1 via L74 → L73 → L72 → L71 → L76 (`census/survey-derive-only-P2.out.txt`). Walk re-check owed. Seed-1 spheres: unchanged |
| EXIT `level_74__r8c1 -> level_74__r2c2` (edge) | AP_1 + ER | TIGHTEN | TIGHTEN | same | edge only. Under P2 the passage survives through the new region r7c2 (`r8c1→r7c2 = arms`, `r7c2→r2c2 = True`), so the closure is unchanged. Game: YES with no suit, consistent | UNUSED (the route never enters L74 from L75) |
| closure L74: {L73, r8c18, r1c7, r2c11, r2c2} → L75 | AP_1 + ER | TIGHTEN (5 pairs, 22 states) | TIGHTEN (5) | arms → arms & suit | **WITNESSED** (row above) | **USED**: step 195 |
| closure L74: **L75 → Darkshield, L75 → L73, r8c1 → L73** | AP_1 + ER | unchanged | **TIGHTEN (4 pairs)** | arms → arms & suit | **CONTRADICTED**: GAME YES without the suit (§ a, row 1) | UNUSED |
| closure **L40** (Chest, Totem Part 160,640, exits to L39/L19/L43 from L39, L41, L42, L43 and the L40 regions) | AP_1: 22 pairs; ER: 30 | TIGHTEN | TIGHTEN | reachable with ∅ / Shield×1 / Fire → needs an arm | **UNWITNESSED** (four pin-only bodies: 3 bobs, 1 puncher) | **USED**: legs 6.3, 6.4, 6.5, 7.1<flag:L40:12, 7.1, 7.2, 8.1, 8.2, 9.1<flag:L40:7, 9.1, 9.2, 10.1, 11.2. The route holds the Sword from before 6.3, so its state is never in the tightened set. The P2 survey walks the same rooms under renamed regions (r26c13 → r35c20/r48c46/r51c46/r39c9). Seed-1 spheres unchanged. By the planner's rule a walk re-check is still owed |
| closure L54 (jellyfish@136,360) | both | 0 moved | 0 moved | re-partition only (new r20c6) | n/a | not on a moved pair |
| closure L98 (jellyfish@56,48) | both | 0 moved | 0 moved | re-partition only (`level_98` → r3c3/r2c4) | n/a | legs 13.4/13.5 walk `level_98__r3c3`, same rooms |

Seed-1 sphere sweep (`tools/spheres.mjs`), base → P2 and base → P1, AP_1 and ER: **0 locations change sphere**, 92/92 collected. The ER producer's own draw is unchanged too: 50 placements, 46 exits moved, draws 1, 93 sphere states.

K-b′ census, P2 (`census/kb-census.P2.txt`): 68 bodies examined, 7 spawn on a cut vertex.

| Body | deathTile | Gates |
|---|---|---|
| L40 bob@736,752 | none | arm-only |
| L40 bob@736,800 | none | arm-only |
| L40 bob@192,480 | none | arm-only |
| L40 puncher@128,624 | none | arm-only |
| L54 jellyfish@136,360 | none | arm-only |
| L74 bulb@48,112 | 17 (lava) | `arm & suit`: entering (3,7) W and (4,7) S from the r2c2 side is gated; the r8c1 side is FREE (drown lures) |
| L98 jellyfish@56,48 | none | arm-only |

The L73 and L77 Bulbs are `cut=false`.

## Build sketch (general, no level literals)

- **Where `deathTile` lives.** It is already data: `CHASERS[tag].dropDeath.becomes` (`chasers.js:377-392`; for the Bulb, `17`). Its price is `SEM.tileSemantics(becomes).condition` (17 → `flag('hasDarkSuit')`). No new table is needed. Read both through the existing modules, so the gate follows the atlas and the semantics if either moves.
- **Cut vertex / pin test.**
  1. Build the graph over the room's unconditioned `open` cells and take its articulation points (Tarjan).
  2. A body is a candidate only if its spawn cell is one of them.
  3. Run **engine lures**: one `createRunForStaging` per open cell within `runRange + 16` of the spawn, the player standing still for 600 ticks. Classify each outcome as drown / killed / reach / other-hit / pin / left.
  4. A side of a resting cut vertex is FREE if some lure on that side drowns the body or leaves it off every cut vertex. Otherwise stamp `enter[dir]` on that side with `allOf(arm, deathTileCondition)`.

  The hand-rolled straight-line stepper I tried first let L74's Bulb leave its corridor, which contradicts the game. The engine lures reproduce the game's pin. Use the engine.
- **Scope decision for the build.** Unrestricted, the test also catches pin-only bodies with no death tile (L40 ×4, L54, L98). Two options:
  - **(i)** restrict it to bodies whose `dropDeath.becomes` is set. That is the Bulb gate as briefed, and moves only L74.
  - **(ii)** keep the general pin rule, after first witnessing L40's four gates on the game. They are USED by the route.

  I recommend (i) for this build.
- **Step 195.** Today the walk collects the Darkshield and leaves through the r8c1 door to L75 without the suit. Under P2 that exit needs the suit (correctly, GAME NO), so the survey's leg 12.1 becomes L74 → L73 → L72 → L71 → L76 → … → L79 (Darksuit). The L73 reverse leg with the route's holdings is GAME YES (`l73-rev.route`, 0 hits). The walk owes a re-check of step 195's new exit goal (the L73 door) and of the re-planned L73/L72/L71 visits. Alternatively, it can defer L75 until after the Dark Suit.
- **Not P1.** Occupancy on the resting cells over-tightens the reverse row, which the game passes with no arm and no suit. Use directional, drown-aware P2.

## Tools and evidence

All of these are in `rules-bulb-gate-witness-evidence/`.

- `tools/bulb.mjs`: per-arm solve, closed-loop authoring and fresh-page play. It takes the box lock and writes one ROW per page.
- `tools/lines.json`: the authored lines.
- `tools/search77.mjs`: the L77 southward line search.
- `tools/trace.mjs`: replays a tape on the model.
- `tools/geom.mjs` and `tools/rows.mjs`: geometry and rows per level.
- `tools/rulediff.mjs`, `tools/closurediff.mjs` and `tools/spheres.mjs`: edge diff, closure diff and sphere sweep.
- `tools/summarize.mjs`: summarises the ROW logs.
- `tools/kb-census.mjs` and `tools/census-run.sh`: the census drivers, which run in a scratch worktree with the patch applied.
- `tools/ref/` and `tools/l74ref/`: copied from the L74 report's tools.
- Tapes and game JSON: `solve/`, `author/`, `persist/`.
- Census outputs: `census/`.
- Staging copies: `staging/`.

## § Deliver

- Report: `CC/docs/cloud-reports/cloud-report-rules-bulb-gate-witness.md`. Evidence: `CC/docs/cloud-reports/rules-bulb-gate-witness-evidence/`. Patch, not applied: `…/k-b-prime-d.patch`.
- (a) L74 reverse: GAME YES on every arm without the suit, so the current row is stricter. L73 and L77: the Bulb never blocks a passage, and no row is looser. UNWITNESSED: L73 spear-ds and L77-south naked-ds.
- (b) The death lava lasts the visit only: source plus tapes for death-restart and re-entry; source only for menu Restart and save/reload.
- (c) P2 vs P1:
  - **P2**: edge-level 2 TIGHTEN rows (L74 r2c2↔r8c1); closure L74 → L75 needs the suit (WITNESSED, USED at step 195, walk re-check owed). It also moves L40 (UNWITNESSED, USED, route state unaffected).
  - **P1** additionally over-tightens L75 → Darkshield, which the game contradicts.
  - 0 LOOSEN; 0 sphere moves.
  - engineMd5 unchanged; payloadMd5 not measured (maze step needs the partition re-run).
- No rule, preset, atlas, table, submodule or upstream file changed. No CI was dispatched. The unfiltered vitest was not run (no test file was touched).
