# Cloud report — `rules-l5-water-arrival`: can a player without Swim get back out of level 5's water?

Slice `rules-l5-water-arrival` (Opus, cloud, REPORT ONLY). Base `origin/main` = `2abf3412b7ff280651622ae3cf077e1c1236578a`
(contains `e0f37502be`). Game: `seedling_bot_ap_p4h/game.html` (the WASM_PAGE `seedling_playthrough` AP_1 names; wasm
submodule at `51e1e57a0e`), the app page with `?rules=./presets/seedling_playthrough/AP_1/AP_1_rules.json`, the app's
own delivery of the level set, headless logic-only. Every arm on **2 fresh pages**; `noDamage: false`; items granted as
the AP item. Probe run: **292 PASS, 0 FAIL, 0 boot retries** (`probe-run.log`). No rule, preset, atlas or table changed.

## Answer table

| # | Question | Verdict | Evidence (both pages identical) |
|---|---|---|---|
| 1 | Today's room: does a bare player who lands in the water (16,32) get back to L12? | **GAME YES**, with no tile change | `up@today`: in L12 at **t8**, 0 deaths, 0 hits, `dead_frames` 40 (boot + crossing) |
| 1a | idle | **endless loop**: drowns, respawns on the same water tile, forever. No health lost, no game over | `idle@today`: deaths t31, 62, 93, 124, 155, 186; game `checkpoint_at_load` = L5 (16,32) **at t186**; `dead_frames` 140 = 20 (boot) + 6 × 20; `hits` 0; ends in L5 (24,40) |
| 1b | up held from the first tick | **GAME YES** | L5→L12 at t8 |
| 1c | down, then up | **GAME YES** after 1 death | down t0–19, then dies at t31 (respawn jump to (24,40)), up → L12 at **t39** |
| 1d | left, right, down, up in turn (40 ticks each) | **GAME YES** after 4 deaths | jumps t31, t62, t93, t124 (each to (24,40)); L12 at **t132** |
| 1e | The REAL arrival (walk down onto L12's `stairsdown@96,240`) | **GAME YES**: the boot stands for the arrival, respawn point included | `cross-from-L12@today`: L12→L5 at t6, landing (24,40) = the boot's tick 0; deaths at t37/68/99 (respawn (24,40)); up → L12 at **t111**; `dead_frames` 120 = 20 + 20 + 3×20 + 20 |
| 2 | Candidate A, floor at (1,2): does the player walk up onto the stairs and leave? | **GAME YES**; no step-off is needed | `up@A`: L12 at **t7**; `idle@A`: no death (`dead_frames` 20 = boot only), 0 hits |
| 3 | Candidate B, floor at (1,2) and (2,2) | Exit **GAME YES**, but **REJECTED**: it opens a bare route from the L4 side to L12 | `up@B` t7; `right-back-up@B` L12 at t55; **`bare-L4-corner@B`: a bare player from the L4 landing reaches L12 at t61** (the same tape drowns at t75 in today's room, in A and in C) |
| 4 | Candidate C, floor at (2,1) and (1,2) | **Not needed**: A already works. Measured anyway: exit GAME YES (t7), and the same new-route profile as A | `up@C`, `upright-back@C` t7 |
| 4a | New cells for a bare player or one with the Feather | **today: none · A: none · B: the L4 side ↔ the stairs (both ways) · C: none** | model search `reach/` (24 runs × 3 328–16 640 programs); B witnessed on the game (row 3) |
| 4b | New cells with the Sword dash | **A and C: the arrival side → (1,4) and on to the whole room** (new). From the L4 side the dash already reaches the L12 stairs **today** (pre-existing) | `sword-dash-down@A`/`@C`: dash down from the arrival floor, alive on (1,4) at t14 (y 63.35), 2 Bob hits, no death. `@today`: drowns at t31. The pre-existing L4-side dash: **UNWITNESSED** on the game (model only, `reach/today-sword-L4.json`) |
| 4c | Does the arrow trap at (1,1), or anything else, hit the player at the arrival? | **GAME NO**, in every arm | `hits` 0 in every bare arm on every variant. The traps (tset 0) fire only from `button@48,48`, which the arrival never touches. Hits come only from `bob@16,64` (a chaser) in `sword-dash-down@A/C` |
| 4d | With Swim, does the normal way through L5 still work? | **GAME YES** on today, A, B and C, both directions | `swim-to-L4`: L5→L4 at t119 (today) / t123 (A, B, C); `swim-from-L4`: L5→L12 at t143 (today) / t130 (A, B, C); 0 hits, 0 deaths |
| 5 | Smallest change that works | **No tile change**: today's room already lets a bare player back out. The rules can drop Swim from `level_12 → level_5__r1c1`. If the maintainer still wants floor, **A** is the smallest one that works (one cell), at the cost of a Sword-only crossing (4b). **B** must not ship | below |

Model ↔ game: **every one of the 54 streams MATCHES the model tick for tick**. The exceptions are `idle@A` and
`idle@B`, where the model STOPS at t183 at the room's kill lock (see *Side effect*); there the stream matches t0–t182.

## Geometry (re-checked against `seedling-map.json`)

L5 is 7 × 8 tiles. The brief's rows 0–4 are correct. Rows 5–6 are floor (tx 80/96) and row 7 holds `teleporter@48,112` → L6 under
`lock@48,112` (tset −1, a kill lock). The room also holds **three `bob` chasers**, at (16,64), (16,80) and (48,80), which the brief
did not list. L12's `stairsdown@96,240` → L5 (16,32) and L5's `stairsup@16,16` → L12 (96,224) were both read back from the
**delivered** set on every page (`l12_stairs_to_l5`, `l5_door_back` in each witness): AP_1 does not move them.

```
   0 1 2 3 4 5 6        # wall (tx 48)  _ floor (96)  . floor (80)  ~ water (32)
0  # # # # # # #        S stairs: (1,1) → L12, (5,1) → L4
1  # S # # # S #        B button (3,3); arrow traps (tset 0) at (1,1) (5,1) (2,3) (4,3)
2  # ~ # # # _ #        b bob (chaser) at (1,4) (1,5) (3,5)
3  # ~ ~ B . _ #        T teleporter → L6, under a kill lock
4  # b _ # . . #
5  # b _ b . . #
6  # . . . . . #
7  # # # T # # #
```

## Why today's room already lets the player out (source)

- **Water without Swim drowns, but not at once.** `Player.as:1446-1485` (`checkDrowning`): on water (`state` 1) without
  `canSwim`, the first contact sets `drownTimer = drownTimerMax` (10, `Player.as:312`) and every later tick takes 1 off it. At 0 it sets
  `drowning = true`, and from then on `drown()` (`Player.as:1431-1444`) runs the spiral and calls `die()` when it ends. The game measures
  **t31** from the first contact to the respawn.
- **The player can move in water** at the water speed (`Player.as:78` `dMSwater`; 0.7–1.3 px/tick in the stream above).
- **The door is 7 px away.** The arrival's player is at (24,40) (attribute + 8), its box `Player.as:295` (2,2,4,5) is
  [22,26)×[38,43), and the stairs' box is 16×16 at (16,16) (`Teleporter.as:45`): [16,32)×[16,32). **The arrival does not overlap the
  stairs**, so `Teleporter.as:89-117`'s `playerTouching` latch never holds the door and no step-off is needed. Rising until y < 34
  fires it: the game does so at **t8** (y 40 → 33.0 at t7), two ticks before the drown starts.
- **A death puts the player back on the arrival.** `Player.as:1487-1491` `die()` → `Game.as:2031-2034` `restartLevel()` =
  `new Game(level, playerPosition.x, playerPosition.y)`, and `playerPosition` is the constructor's `_playerx/_playery`
  (`Game.as:673-677`), which is the arrival (16,32) itself. The game's own readout says so: `checkpoint_at_load` = L5 (16,32), the same
  for every death. So every life is a fresh 10-tick window at the same spot, and holding up during any of them leaves (1c: t39, 1d: t132).
  The loop is endless but never fatal: `hits` stays 0, nothing takes a heart.

So the logic's assumption, "they can turn round and go back up", is **true in the game today**. The only cost is a drown cycle for
a player who does not press up within ~7 ticks.

## Candidates

| | cells (tx 96, the neighbours' floor) | set id the page mounted (control) | exit (bare) | new routes |
|---|---|---|---|---|
| today | — | `seedling-ap-record-cf2f9f98` | t8 (in water) | — |
| **A** | (1,2) | `seedling-ap-record-6bda623e` | **t7, dry** | Sword dash: arrival → (1,4) |
| B | (1,2), (2,2) | `seedling-ap-record-b2c8d83b` | t7; right-back-up t55 | **bare** L4 side ↔ stairs; Sword the same |
| C | (1,2), (2,1) | `seedling-ap-record-76e16691` | t7 | Sword dash: arrival → (1,4) (as A) |

Control on every page: the page was served the scratch copy of the table (Playwright route on
`modules/seedlingDemo/seedlingSetPatches.js`; the copies are in `scratch-table/`). The read-back delivered set's L5 had to hold exactly
the variant's tx at (1,2), (2,2) and (2,1) (today's 32/48/48 where untouched), and `botLevelSet().mounted` had to equal that set's id.
All 54 pages passed both checks. The four set ids are distinct.

**B's new route, how it works** (`pictures/bare-L4-corner@B.svg`): from the button tile (3,3) the player holds up-left. Its state point
(`Player.as:677-689`, `checkOffsetY` 1) crosses only the corner of the water cell (2,3) before it reaches (2,2), which is now floor. That is
about 7 px of water, well inside the 10-tick window (up-left held from t40; L12 at t61, no death). In today's room and in A, (2,2) is wall and the same tape drowns
at t75.

**The Sword dash in A/C** (`Player.as:784-790`: a second `primary` within `slashTimerMax` 20 ticks → `knockback(2, …)` along the
motion): from the new floor at (1,2) only ONE water cell, (1,3), lies between the player and the floor at (1,4). The dash crosses it
(y 40 → 63.35 by t14). In today's room the arrival is itself water, so there are two cells to cross and the same tape drowns at t31.
The rules price `level_5__r1c1 → level_5__r1c5` at Swim, so after A the rules would be **stricter than the game** for a Sword holder.
That is safe (the logic never claims more than the game allows), but it is a route the rules do not price.

**Pre-existing, found on the way (model only):** in today's room the Sword dash already crosses from (1,4) up the water column to the L12
stairs (`reach/today-sword-L4.json`: `[["down",12],["up",28]] +dash`, L12 at t47). The rules price `r1c5 → r1c1` at Swim, so they are
again stricter than the game. Not witnessed on the game here.

**Side effect in A/B, model only:** a player standing on the dry arrival lets the three bobs chase into the water. The model shows them
dying there (terrain deaths) and stops at **t183**, the third death, which opens the kill lock `lock@48,112` (flag {5,0}, the L6
teleporter). The game's `persistence_cleared` readout at t200 shows no {5,0} write (the lock's own alpha steps run past the tape's
end), so this is **UNWITNESSED**. The rules already price `level_5__r1c5 → level_6` free, so it changes no logic. In today's room the drown
cycle rebuilds the room every 31 ticks, so the bobs never get there.

### Reach search (model, `tools/reach.mjs`, `reach/*.json`)
The search runs per landing (`--seed=arrival` = the water arrival, `--seed=L4` = the L4 stairs landing) and per inventory. Dry cells
reached are flood-filled. From every reached cell next to water it tries every 1-segment program (8 directions × 2..48 ticks) and every
2-segment program (8×8 × 4..32 × 4..28 ticks), each followed by 30 idle ticks; `sword` adds the dash keying. A run that ends alive on dry
ground adds that cell. Each run starts a fresh life, so a water crossing is **over**-approximated. The bobs are removed for the search,
so their knockback is a crossing vector it does not explore.

| variant | bare / Feather from the arrival | bare / Feather from L4 | Sword from the arrival | Sword from L4 |
|---|---|---|---|---|
| today | exit L12 only (cells: none) | 20 dry cells, exits L4, L6 (locked) | exit L12 only | 20 cells + **L12** (pre-existing) |
| A | (1,1), (1,2), L12 | same 20, no L12 | **whole room** + L4, L6 | 20 + (1,1), (1,2), L12 |
| B | **whole room** + L4, L6 | **20 + (1,1), (1,2), (2,2), L12** | whole room | same |
| C | (1,1), (1,2), (2,1), L12 | same 20, no L12 | **whole room** + L4, L6 | 20 + (1,1), (1,2), (2,1), L12 |

The Feather changes nothing anywhere (L5 has no waterfall; `Player.as:1557`). With Swim, every cell is reachable on every variant,
and the normal route was witnessed on the game (4d).

## Smallest change that works

**No tile.** The game already returns a bare player from the water arrival to L12 (rows 1, 1b–1e, 2/2 pages each). The rules can
follow the game instead:

```
today's rules (AP_1)                                   sketch
level_12__r13c6 -> level_5__r1c1   Has Progressive Swim   ->  True_  (the arrival can always turn round)
level_5__r1c1  -> level_12__r13c6  True_                  (unchanged)
level_5__r1c1 <-> level_5__r1c5    Has Progressive Swim   (unchanged)
```

Sketch of a general rule (derived, not an L5 literal): an arrival that lands on a hazard which kills only after `drownTimerMax` ticks
(`Player.as:312`) is not a trap when (a) a death respawns at that same arrival (`Game.restartLevel` → `playerPosition`, the arrival's
own `playerx/playery`), so every life starts there, and (b) the door back is reachable from it within the window at the hazard's move
speed (`Player.as:78`). In that case the arrival edge needs no hazard item, and the region holds only the way back until the hazard item
is held. The rules generator would measure (b) with the solver from the arrival, as these arms do. No candidate cell is needed for that.

**If the maintainer still wants floor under the stairs** (no drowning at all, no timing), the smallest that works is **A**, one cell:

```
   0 1 2 3 4 5 6
0  # # # # # # #
1  # S # # # S #
2  # _ # # # _ #     (1,2): water tx 32 → floor tx 96   (row `l5-arrival-floor`)
3  # ~ ~ B . _ #
4  # b _ # . . #
```

Rules with A: the arrival needs no Swim (as above, now without even a drown). `level_5__r1c1 ↔ level_5__r1c5` stays Swim for a bare
player, but **a Sword holder can now cross from the arrival** (4b): the rules either keep Swim (stricter than the game, safe) or add
`| Progressive Sword` once the generator models the dash crossing. ⚠ The arrival cell joins the stairs' dry region, so
`level_5__r1c1` may re-key on regeneration (as `level_37__r9c36` → `r8c36` did).

**B (the maintainer's wording) must not ship:** (2,2) gives a bare player a water-corner crossing from the button tile, which merges
`r1c5` and `r1c1` without Swim, both ways (GAME YES, row 3). **C** adds nothing over A: A does not need somewhere else to step, because
the arrival never overlaps the stairs.

### Committed files a tile change (A) would touch, as the L3 and L37 tiles did
- `frontend/modules/seedlingDemo/seedlingSetPatches.js`: `SET_PATCH_IDS.l5ArrivalFloor = 'l5-arrival-floor'`; the row
  `tileRow('l5-arrival-floor', 5, 'tiles', 1, 2, [32, 0], [96, 0], …)`; it joins `SEEDLING_SET_PATCHES`; header edit 18. Tests:
  `seedlingSetPatches.test.js`, `seedlingEditorE1.test.js` (the shape of `c2bcc51a`, `75099d8c`).
- The delivered set id moves **`seedling-ap-record-cf2f9f98` → `seedling-ap-record-6bda623e`** (measured here). Tracked carriers
  of the current id: `frontend/modules/flashPanel/fixtures/seedling-checkpoint-l69-record.json` (`cp.set`, and its `mountKeySha256`),
  `frontend/modules/seedlingDemo/fixtures/bobiframe-witness/l40-chest-l39-s5222-{default,walls}.game.json`,
  `fixtures/l25apitem-witness/oracle.json`, and the seven `fixtures/leveltiles-witness/*.json`.
- The rules regeneration, as `77082916` (L3 + L37): `frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json`,
  `seedling_er/AP_1/AP_1_rules.json`, `seedling_playthrough_maze/AP_1/AP_1_rules.json`, the `AP_14089154938208861744` rules /
  sphere log / `.archipelago`; `frontend/modules/flashPanel/atlases/{seedling-playthrough.json, seedling-playthrough-derived-rules.json,
  seedling-subregion-partition.json, atlas_files.json}`; `worlds/seedling_playthrough/{Regions.py, Rules.py, _worldgen_rules.json,
  _worldgen_sidecars.json, _worldgen_region_atlas.json}`; `scripts/procgen/seedling-derived-rules-expected*.json`,
  `scripts/procgen/fixtures/divergence-door-leg-keys.json`; and the pins in `seedlingMountKeyLevelSet.test.js`,
  `tileArrival.test.js`, `levelSetExporter.test.js`, `vanillaOverlay.test.js` and `seedlingAtlasDoorCensus.test.js`.
- A game witness in the shape of `probe-seedling-leveltiles.mjs` / `fidelityLevelTiles.js` (this slice's `probe.mjs` arms
  `up@A`, `swim-*@A`, `sword-dash-down@A`, `bare-L4-corner@A` are that roster).

## Evidence (`CC/docs/cloud-reports/rules-l5-water-arrival-evidence/`)
- `tools/l5arms.mjs`: the arms and the candidate rows. They are derived from the atlas: the arrival is L12's stairs' `playerx/playery`, the
  door back is L5's `stairsup` → 12, the cells are the arrival, its right-hand neighbour and the door's right-hand neighbour. Also the scratch-table builder.
- `tools/probe.mjs`: the game witness. `node …/tools/probe.mjs --out=<dir> [--only=<arm@cand>] [--pages=2]`. It takes the box lock and
  needs a dev server on 8000.
- `tools/model-arms.mjs` (every arm on the model), `tools/reach.mjs` (the search), `tools/plot.mjs` (pictures).
- `probe-run.log`: the full run (PASS/FAIL rows, `ROW` and `VERDICT` lines). `witness/<arm@cand>#<page>.json`: each page's stream,
  set id, read-back cells, the status readouts (`hits`, `dead_frames`, `drown_timer`, `checkpoint`, `checkpoint_at_load`) and the model
  comparison. The tapes are inside each witness (`tape`). All are hand-authored: the solver refuses the Swim routes (its combat ladder
  exhausts on the `bob@16,64` leash) and the other arms are fixed holds.
- `reach/<variant>-<inv>-<seed>.json`: the 24 searches, each cell with the program that reached it.
- `pictures/<arm@cand>.svg`: **plots of page 1's drained positions over the variant's L5 grid, not rendered frames** (the probe's
  channel is headless logic-only, with no pixels). New floor is green, respawns are red rings, the last L5 tick before a crossing is a green ring.
- `scratch-table/seedlingSetPatches.<variant>.js.txt`: the exact table text each page was served.

Not done: the history repo was not read (the brief's facts sufficed); no CI dispatch; the bobs' kill lock in A/B and the
pre-existing Sword crossing in today's room were not witnessed on the game. Checks run: `node --check` on every tool, and the bounded
plans-path guard tests (2 passed). Personal-info override: not used.
