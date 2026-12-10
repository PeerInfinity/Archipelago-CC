# Cloud report: rules-l73-spear-witness

**Questions.**
- **A.** Do the L73 rows that let a Ghost Spear holder through without the Dark Suit match the real game?
- **B.** From the real L72 arrival at tile (11,1), do `r0c11 → r6c17` (`Has(Dark Suit)`) and `r0c11 → r9c14` (`And(ARM, Dark Suit)`) match the game?

**Setup.**
- **Base:** `origin/main` = `a377185acff131fd6d2e87b1fa93df568b0267b2`. It contains `17c9a97a18` (K-b′).
- **Game page:** `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'` (`frontend/modules/seedlingDemo/watchWasm.js:162`).
- **How each tape was played:** one fresh headless page per tape (`tools/wl.mjs`, box lock held). Each tape was staged from the fresh page's own slot array (`inventorySlotsFor`). The equip slot recorded in every played tape is 0, the only arm held.
- **Bar:**
  - **GAME YES:** at least one line with 0 hits and 0 contact ticks, ending in the destination component, on 2 fresh pages.
  - **GAME NO:** at least 4 distinct lines, each with a contact, plus the body that made it.
- **Evidence:** `CC/docs/cloud-reports/rules-l73-spear-witness-evidence/`, cited as `E/`. The answer table is generated into `E/summary/table.txt`.
- **Scope:** report only. Nothing was changed in rules, presets, the atlas, the solver, levelRun or `CONTACT_FIDELITY`. No CI dispatch, no vitest run, no submodule pointer moved.

## Answer

| Row | Dir | Holding (arms; plus the boot's non-arm items) | GAME | Lines / ticks / hits | Verdict |
|---|---|---|---|---|---|
| L73 r0c4↔r1c6 | both | **Ghost Spear only** | **YES / YES** | 4+4 lines × 2 pages; 25 t; 0 hits, 0 ct | EQUAL |
| L73 r0c4↔r2c3 | both | Ghost Spear only | **YES / YES** | 4+3 lines; 25 / 25 t; 0 / 0 | EQUAL |
| L73 r0c4↔r2c5 | both | Ghost Spear only | **YES / YES** | 3+3; 25 / 25 t; 0 / 0 | EQUAL |
| L73 r0c4↔r4c4 | both | Ghost Spear only | **YES / YES** | 3+3; 112 / 226 t; 0 / 0 | EQUAL (spear arm) |
| L73 r1c6↔r2c5 | both | Ghost Spear only | **YES / YES** | 3+3; 25 / 25 t | EQUAL |
| L73 r2c3↔r2c5 | both | Ghost Spear only | **YES / YES** | 3+3; 25 / 25 t | EQUAL |
| L73 r2c3↔r4c4 | both | Ghost Spear only | **YES / YES** | 3+3; 72 / 128 t | EQUAL |
| L73 r2c5↔r4c4 | both | Ghost Spear only | **YES / YES** | 4+3; 113 / 226 t | EQUAL |
| L73 r3c7↔r4c4 | both | Ghost Spear only | **YES / YES** | 3+3; 25 / 107 t | EQUAL |
| L73 r3c7↔r5c7 | both | Ghost Spear only | **YES / YES** | 3+3; 25 / 39 t | EQUAL |
| L73 r4c4↔r5c7 | both | Ghost Spear only | **YES / YES** | 3+3; 25 / 64 t | EQUAL |
| L73 r5c7↔r8c2 | both | Ghost Spear only | **YES / YES** | 3+3; 89 / 25 t | EQUAL |
| L73 (all 24 directions above) | — | controls: Dark Suit + Ghost Spear; Sword ×1 only | **YES on all 48** | 2–4 lines each × 2 pages, 0 hits, 0 ct | controls pass |
| L73 r0c4→r4c4 | → | Dark Suit + Wand; Dark Suit + Shield ×2 (the rule's `And(Dark Suit, ARM)` arm) | **UNWITNESSED** | 8 + 8 lines, all stopped at the rock (4,3) with 0 contacts; 0 of 738 / 198 lines model-clean | likely RULE LOOSER on the direct row (source below), no reachability effect |
| **L72 r0c11→r6c17** | → | **Dark Suit only**, boot = the real landing (11,1) | **NO** | 8 rule-producer-lane lines + 5 hand-authored lines; all 13 hit by LavaRunner (first hit at t133–261); 0 of 18 + 0 of 120 lines model-clean | **RULE LOOSER** |
| **L72 r0c11→r9c14** | → | Dark Suit + Ghost Spear | **NO** | 16 + 8 lines (east lane + the producer's own west crossing); 18 contacts, all LavaRunner | **RULE LOOSER** |
| L72 r0c11→r9c14 | → | Dark Suit + Sword ×1 | **NO** | 14 + 8 lines; 22 contacts (LavaRunner 20; Bulb 2, both on lines that drifted onto the door and met L73's bulb) | **RULE LOOSER** |
| L72 r0c11→r9c14 | → | Dark Suit + Wand | **NO** | 8 lines, 8 contacts (LavaRunner) | **RULE LOOSER** |
| L72 r0c11→r9c14 | → | Dark Suit + Shield ×2 | **NO** | 8 lines, 6 contacts (LavaRunner) | **RULE LOOSER** |

**The L72 door tile (B, task 3).** Leaving the landing (11,1) by "up" puts the player in L73 within 7 ticks, on 2/2 fresh pages. "Right, then up" reaches row 0 at x ≈ 210 and stays in L72 (2/2 pages).

- So the game does **not** let a player step onto (11,0) and walk along row 0.
- It **does** let a Dark-Suit holder reach row 0 east of the door, by first stepping onto the lava at (12,1).
- That route is the one the LavaRunner closes.

### What the A verdicts rest on

- **Holdings in every A tape** (`E/rows/L73.*/ghostspear/*.tape.json`, `seam.items`): `hasSpear` true; `hasDarkSuit`, `hasSword`, `hasDarkSword`, `hasGhostSword`, `hasWand`, `hasFireWand`, `hasShield`, `hasDarkShield` and `hasFire` all false. The non-arm items from the survey step-195 boot are kept: `canSwim`, `hasFeather`, `hasTorch`. There is no L72 or L73 persistence (the rock at (4,3) is in place).
- **Boots:** no GAME YES line boots on a door tile. `tools/table.py` checks this and prints 0 warnings.
- **Controls:** both controls pass every direction, so none of these gates is about the suit.
- **Sword on the two rock passages** (r0c4→r4c4, r2c5→r4c4): the first search was UNWITNESSED, with every line stuck at the rock. The auto-arm only swings at chasers. The re-run uses `BREAK_PRESS=1`, which presses primary when a walk is blocked; it is generic and names no tile. The re-run is GAME YES on both: 52 t and 160 t, 2 lines × 2 pages each.

## §1 Census (task 1)

- **Tool:** `E/tools/census.py`, which evaluates every exit and location rule of L72 and L73 at 10 holdings.
- **Outputs:** `E/census/seedling_playthrough-AP_1.txt`, `seedling_er-AP_1.txt`, `seedling_playthrough_maze-AP_1.txt` and `seedling_playthrough-AP_14089154938208861744.txt`.
- **The arms agree:** all four exports have identical truth columns on L72 and L73.
- **No locations:** neither level has a location rule.

**The witness set for A** is every L73 direction that `{Ghost Spear}` satisfies and `{}` does not: 24 directions on 12 passages.

- **No row has the spear as its only arm.** The Sword ×1 satisfies all 24.
- **Narrower rules:**
  - Three passages admit only Sword or Ghost Spear without the suit: r2c3↔r4c4 `Any(Dark Suit, Sword, Ghost Spear)`, r2c5↔r4c4 `Any(Sword, Ghost Spear)`, r0c4↔r4c4 `Or(And(Dark Suit, ARM), Sword, Ghost Spear)`.
  - The other nine are `ARM = Any(Sword, Ghost Spear, Wand, Shield×2)`, or (r5c7↔r8c2) ARM ∪ Dark Suit.

**Hazards per passage** (`E/tools/hazards.mjs`, output `E/geo/L73-hazards.txt`). The lane is the spear holder's BFS lane; the tile types come from the level layer, where 17 = LAVA. The tile-type grid is printed at the bottom of `E/geo/L73-hazards.txt`.

| Passage | Spear lane | Lava tiles crossed | Bodies within 48 px of the lane |
|---|---|---|---|
| r0c4–r1c6 | 4,1 > 5,1[ARM] > 6,1 | 0 | breakablerock@64,48 (25), lavarunner@32,24 (40) |
| r0c4–r2c3 | 4,1 > 4,2[ARM] > 3,2 | 0 | rock (11), lavarunner (29), bulb@80,80 (41) |
| r0c4–r2c5 | 4,1 > 5,1[ARM] > 5,2 | 0 | rock (25), lavarunner (40), bulb (41) |
| r0c4–r4c4 | 4,1 > 4,2[ARM] > **4,3[Sword\|Spear]** > 4,4 | 0 | **rock (11)**, bulb (11), lavarunner (40) |
| r1c6–r2c5 | 6,1 > 5,1 > 5,2 | 0 | rock (25), bulb (41) |
| r2c3–r2c5 | 3,2 > 4,2 > 5,2 | 0 | rock (11), lavarunner (29), bulb (41) |
| r2c3–r4c4 | 3,2 > 4,2 > **4,3** > 4,4 | 0 | **rock (11)**, bulb (11), lavarunner (29) |
| r2c5–r4c4 | 5,2 > 4,2 > **4,3** > 4,4 | 0 | **rock (11)**, bulb (11), lavarunner (43) |
| r3c7–r4c4 | 7,3 > 7,4[ARM] > 6,4 | 0 | bulb (25) |
| r3c7–r5c7 | 7,3 > 7,4 > 7,5 | 0 | bulb (41) |
| r4c4–r5c7 | 6,4 > 7,4 > 7,5 | 0 | bulb (25) |
| r5c7–r8c2 | 3,7 > 2,7[ARM] > 2,8 | 0 | bulb (47) |

**What the hazards show:**

- **No Ghost-Spear lane crosses lava.** Every lava tile in L73 is gated on `hasDarkSuit` in the grid, and the spear lanes avoid all of them. So the suit is never what a spear-only crossing lacks.
- **The bodies** are lavarunner@32,24, which sits on lava at (2,1), and bulb@80,80.
- **The narrow gate is a rock, not a body.** It is the `[Sword|Spear]` cell (4,3), which holds **breakablerock@64,48**, tag 0, type 0.
  - A slash and a stab both call `genericHit`, which calls `BreakableRock.hit(hasGhostSword ? 1 : 0)` (`vendor/seedling/src/Player.as:1072-1093`). A type-0 rock breaks on either (`Puzzlements/BreakableRock.as:56-66`).
  - `WandShot.as` never references `BreakableRock`, and the Dark Suit does not break it.
  - So `Any(Sword, Ghost Spear)` on (4,3) is exactly the game's rock rule.
- **In the YES runs:** lavarunner@32,24 was killed in the r2c5→r4c4 and r4c4→r0c4/r2c3/r2c5 lines, and the bulb in the r4c4-source lines. The other spear lines walked past both (`E/rows/L73.*/ghostspear/*.game*.json.gz`).

## §2 B: L72 from the real landing (task 3)

**The boot.** L73's `teleporter@32,144` has `to=72 playerx=176 playery=16`. In L72, `Player(_x,_y)` adds half a tile (`Player.as:373-375`), so the player's centre is (184,24) on tile (11,1). Every B tape boots there.

**The door tile.**
- **Geometry:** L72's `teleporter@176,0` (`to=73`) has a 16×16 box over tile (11,0) (`Teleporter.as:39-45`). The player's box is 4×5 around its centre (`normalHitbox = Rectangle(2,2,4,5)`, `Player.as:295,432`).
- **When it fires:** `Teleporter.update` fires `new Game(to, …)` the first tick the player overlaps the box after not overlapping it (`Teleporter.as:88-106`). The arrival overlap is latched once by `check()` on the world's first update (`Game.as:870-878`, `Teleporter.as:66-72`).
- **At this landing:** the arrival does not overlap the box at all (y 22–27 against 0–16). So any centre y below 18 with x in 174–194 sends the player back to L73.
- **On the game** (`E/rows/L72.door/play.txt`, 2 pages each):

| Tape | Result |
|---|---|
| `door.up30`, `door.up8.right40` | end in L73 |
| `door.upright40` | ends in L73, and is then hit by the L73 bulb |
| `door.right14.up20.right20` | stays in L72 at (209.8, 14.3), i.e. row 0 east of the door |
| `door.stand60` | stays at (184,24) |

- **The maze world's 66-cell route** starts from (11,0). No arrival stands there, and no walk crosses it.
- **The real route** to row 0 and column 15/18 goes through lava (12,1). That tile is K-gated in the grid, by the LavaRunner `[Dark Suit & ARM]`.

**Why the Dark Suit alone fails.**
- **Speeds:** the player walks lava at 0.45 px/t (`dMSwater`, `Player.as:78,86`). The LavaRunner swims lava at 1 px/t and walks at 1.5 (`Enemies/LavaRunner.as:16-17`). It chases inside `runRange = 80` (`Enemies/Bob.as:21,58-63`).
- **On the game:** lavarunner@136,88 reaches every suit-only line, both the producer-style lanes and the hand lines that stay on row 0 and come down column 17/18 (`E/rows/L72.r0c11-r6c17-hand/`).
- **The model's reason:** in the model trace it starts moving around t35 even for a still player. It is knocked toward the player (its `hits` turns 1 with no player attack) and then out-swims them.
- **Contact with the suit:** it still hurts. `Player.hit` damages the player and only hits back at the enemy (`Player.as:1374-1395`). So a suit-only player reaches r6c17 only by taking hits, which is GAME NO under this bar.

**r9c14 with the Dark Suit and one arm.**
- **Lanes searched:** the shortest (east) lane and, with `LANE=crossing`, the producer's own west crossing (10,1) > (9,1) > … > (14,9).
- **Model:** 0 clean lines out of 294 / 294 / 1122 / 294 (east) and 510 (west) per holding.
- **Game, east lane:** every contact is lavarunner@136,88 at t133–173, around (224–238, 22–67).
- **Game, west lane:** the lines survive about 730–770 ticks, then lavarunner@80,216 hits at around (126,150), tile (7,9) on the crossing. That is the same body as the item-less "only neck" NO in rules-arrival-chase-witness.
- **Runs without contact:** the east-lane ones (2 per holding, all on the −4 offset) stop at tile (14,8), one tile short of the destination. The two west-lane ones stop at (125.8, 152.1), tile (7,9), on the crossing where the others were hit. None reached the destination.
- **No auto-arm line killed either runner before contact.**

## §3 Fix sketches (task 4; not wired)

**1. L72 r0c11→r6c17 (`Has(Dark Suit)`): exclude the door tile from walking.**
- **The rule:** a tile under a transition primitive's box that is not also an arrival tile can't be walked through. Stepping on it is "leave by that door" and nothing else. Stairs and teleporters share one class, so the box rule is the same for both.
- **What it's derived from:** `out_*` entrance tiles minus `in_*` entrance tiles, from the atlas exits.
- **How:** apply it in the producer's grid before components and crossings are found, so the analyzer sees the door as an exit sink, not a corridor.
- **Effect on this row:** r0c11 becomes {(11,1)}. Every crossing out of it starts with (10,1), (12,1) or (11,2), which carry ARM or (12,1)'s `[Dark Suit & ARM]`. So r6c17 would be priced like r0c11's other rows: at least `And(Dark Suit, ARM)`.
- **Scan for other rows** (`E/tools/doorcorridor.mjs`, output `E/geo/doorcorridor.txt`). It lists every crossing whose only contact with its source component is a non-landing door tile:
  - L16 r3c7→r6c8;
  - L72 r0c11→r6c17;
  - L73 r0c4→r4c4 (its `And(Dark Suit, ARM)` arm) and r0c4→r8c2;
  - L74 r8c1→r8c18;
  - L78 r0c16→r0c2, r0c16→r4c2, r0c2→r3c12, r0c2→r5c12.
- **Which rows would actually move:** every one of these except L72 r6c17 already carries ARM or a flag, or has a sibling route. So the sketch would make **L72 r0c11→r6c17** stricter, and drop the door-only arm of L73 r0c4→r4c4 and r0c4→r8c2. The scan says nothing beyond that: whether each of the other rows actually moves depends on the crossings left after re-pricing.
- **What the sketch does not settle:** the B witness also finds `And(Dark Suit, ARM)` GAME NO from the landing, so the door rule alone would leave r6c17 and r9c14 LOOSER.

**2. L72 r0c11→r9c14 (`And(ARM, Dark Suit)`) and, by the same mechanism, r6c17 after fix 1.**
- **The pattern:** the source sub-region's only arrival tile is inside a LavaRunner's pursuit field. The runner is twice as fast in lava as the holder, and no arm kills it before contact.
- **A general stricter term:** price the arrival, not the component. Use the production chaser port to run the naked/armed walk from each real `in_*` landing, as `rules-k-too-strict-witness`'s exposure D* does. If no arrival walk of a row clears every chaser under the holding, the row gets no direct rule (`False_`). AP then has to compose it through a sub-region that does clear.
  - On this base, r0c11→r2c10 is naked GAME YES (25–38 t, from the K-too-strict report). So the composite r0c11→r2c10→… stays available.
- **Inputs:** class data (the LavaRunner's speeds, `runRange`), the grid and the landings. No level literals.
- **Rows it would likely move:** the other direct r0c11 rows (→r10c8, r11c11, r11c6, r16c0, r5c4, r9c10, r9c12, all `And(Dark Suit, ARM)`). They leave the same landing past the same runner. Unwitnessed here.

**3. L73 r0c4→r4c4, Dark Suit + Wand / Shield ×2 (UNWITNESSED).**
- **Why the arm can't be walked:** the suit arm's crossing (3,0) > (2,0) > … touches r0c4 only at the door (4,0). The tile (3,1) is a wall, so (3,0) is reached only from (4,0). The rock at (4,3) needs Sword or Spear.
- **On the game:** all 16 lines stopped at y ≈ 45, above the rock.
- **Fix:** fix 1 removes this arm. The row becomes `Any(Sword, Ghost Spear)`.
- **Reachability:** unchanged. A Dark Suit + Wand holder still reaches r4c4 through r0c4→r2c3 (ARM) and then r2c3→r4c4 (Dark Suit, via lava (2,2)…(2,5)).

## §4 Route impact (task 5)

**Seed-1 route** (`node scripts/procgen/survey-seedling-route.mjs --derive-only --through=end`, `E/route/derive-only-end.log`):

- **L72/L73 appear on leg 11.5 only:** L72 r16c0 > r11c6 > r11c11 > r6c17 > r5c4 > r2c10 > r0c11, then L73 r8c2 > r5c7 > r4c4 > r0c4, then L74.
- **Holdings entering that leg:** Progressive Sword, Ghost Spear, Wand, Progressive Shield ×1, Fire, Light, keys and others. **No Dark Suit**; it comes at 12.1.
- **The rows it uses:**
  - L73 r8c2→r5c7, r5c7→r4c4 and r4c4→r0c4, which are EQUAL here (GAME YES with the spear alone and with the sword alone);
  - L72 r0c11→L73 (`True`).
- **Neither RULE LOOSER row** (L72 r0c11→r6c17, r0c11→r9c14) **is on the seed-1 route.**

**Seed reachability** (`E/tools/reach.mjs`, outputs in `E/route/`): AP's sphere sweep on the committed AP_1 rules of `seedling_playthrough_maze`, `seedling_playthrough` and `seedling_er`.

| Patch (not wired) | Location / region sphere moves | Reachable locations | Closures: without the 4 arms; also without the suit; Spear-only; Sword-only |
|---|---|---|---|
| r0c11→r6c17 = `And(Dark Suit, ARM)` | 0 / 0 on all three | 92 → 92 | no region or location lost |
| r0c11→r6c17 **and** r0c11→r9c14 = `False_` (upper bound) | 0 / 0 on all three | 92 → 92 | no region or location lost |

- **The ER arm's beatability path** never needs either LOOSER row: dropping both changes no sphere. L72 has no location, and r6c17 and r9c14 hold no exit out of the level.
- **They still matter:** they are LOOSER regions that a fill or ER generator would treat as reachable, so they would matter to a world that put something there.

## §5 Limits

- **NO is not a proof.** A GAME NO means every played line contacted. The search covered the auto-arm families g and s (waits 0/30/90, offsets ±4, two tolerances), the producer's own crossing for r9c14, and hand-authored suit-only lines. A human waiting out the LavaRunner's knock-back, or tanking one hit with the suit (hits max 3), could do what these lines don't. The latter is outside this bar.
- **Arrivals are static boots** from the step-195 staging, holdings overwritten, as in the earlier slices.
- **L73 r0c4→r4c4 with Dark Suit + Wand / Shield ×2** is UNWITNESSED: no line ever contacted anything, so the GAME NO bar can't be met. The source reason is in §3.3.
- **Pruned evidence:** model-only tapes were deleted to keep the evidence at 12 MB. Every played tape, with its meta, is kept next to its gzipped game run(s). The hand sword-rock lines from the first attempt were model-only (the bulb hit them) and were superseded by `BREAK_PRESS`, so they are not kept.

## Reproduce

Run from `E/`. The dev server must be on :8000, and the game plays take the box lock.

```bash
python3 tools/census.py ../../../../frontend/presets/seedling_er/AP_1/AP_1_rules.json 72,73
node tools/hazards.mjs 73 r0c4-r1c6 r0c4-r2c3 r0c4-r2c5 r0c4-r4c4 r1c6-r2c5 r2c3-r2c5 r2c3-r4c4 r2c5-r4c4 r3c7-r4c4 r3c7-r5c7 r4c4-r5c7 r5c7-r8c2
python3 tools/armdrive.py 73 r2c5-r4c4 ghostspear                      # one A direction: model search -> lines x 2 fresh pages
BREAK_PRESS=1 AVOID_LINKS=1 python3 tools/armdrive.py 73 r2c5-r4c4 sword1 --sfx=-break
AVOID_LINKS=1 python3 tools/armdrive.py 72 r0c11-r6c17 naked --suit=1 --boots=11,1 --fam=g
AVOID_LINKS=1 LANE=crossing python3 tools/armdrive.py 72 r0c11-r9c14 sword1 --suit=1 --boots=11,1 --sfx=-west
node tools/wl.mjs --play=rows/L72.door --tapes=door.up30,door.right14.up20.right20 --repeat=2
node tools/doorcorridor.mjs
node tools/reach.mjs ../../../../frontend/presets/seedling_er/AP_1/AP_1_rules.json route/patch-B-both-false.json
python3 tools/table.py                                                   # the answer table, off the committed runs
```

- **Batch drivers:** `tools/batch{A..E}.sh`; their logs are in `E/summary/`.
- **Changes from the copied tools** (`rules-k-too-strict-witness`):
  - the wand hook is replaced by the base's own `SEEDLING_WAND_SHOT_CHASER_HIT=1`, because the hook's anchor moved;
  - `AVOID_LINKS`, `LANE=crossing` and `BREAK_PRESS` are new;
  - `--first` defaults to 3.
- **History repo:** earlier reports and tools were read from a read-only clone of `PeerInfinity/Archipelago-CC-history`; nothing was pushed there.
