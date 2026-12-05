# Cloud report: rules-k-wand-rows-witness

**Question:** can a Wand-only player get past each Rule K LavaRunner guard? Rule K charges a chaser's leash cut with
`ARM = Or(Has('Progressive Shield', 2), HasAny('Progressive Sword', 'Ghost Spear', 'Wand'))`.

- **Base:** `ec4603435b8ec1c010d7e711c15b3d31d4c192ed` (`git rev-parse origin/main` at slice start; rule K + (b) is on it).
- **Game page:** `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'` (`frontend/modules/seedlingDemo/watchWasm.js:162`).
- **Game runs:** one fresh p4h page per tape, staged from the fresh page's slot array (`inventorySlotsFor`).
- **Holdings:** `wandonly` = Wand and nothing else (no Fire, no Shield ×1, no Sword or Spear, no Dark Suit). The no-Wand control is `naked`.
- **Boot:** the route's step-195 boot (`E/staging/survey-step-195-boot.json`, copied from the previous slice), moved to each row's level and tile.
- **Evidence:** `CC/docs/cloud-reports/rules-k-wand-rows-witness-evidence/`, cited below as `E/`.
- **Scope:** report only. No rule, preset, atlas, table, solver, levelRun or `CONTACT_FIDELITY` change was made. No CI dispatch, no vitest.

## Lead

**Four GAME NO rows (Rule K admits the Wand; the game refuses a Wand-only player).**

1. **L77 r15c6 ↔ r18c6 (`ARM`): GAME NO, LOOSER.**
   - **The two arrivals tried:** r18c6 is the L78 door landing, and for a Wand-only player it is the only way into r15c6 (r15c6's other rows need Dark Suit or Ghost Spear).
   - **Game lines:** 0 clean of 501 Wand game lines from either arrival, against the both-direction row.
   - **Cause:** both LavaRunners (@80,272 and @112,256) spawn in the lava beside the 1-wide corridor x = 6. Both reach the corridor within 11–12 ticks of a stand. One Wand hit shields one body for 30 ticks (`Enemy.as:211-221`), and the other one hits.
2. **L78 r8c10 → r8c8 (`ARM`): GAME NO, LOOSER.**
   - **Game lines:** 0 clean of 963 Wand game lines. That is 103 from the r8c10 tiles, and 860 walking through from r5c12 / r6c11, the only Wand-reachable ways in.
   - **Cause:** LavaRunners @112,136 and @192,144 reach the lane in 11 and 16 ticks.
   - **Best line:** 3 Wand hits landed on one LavaRunner of the 4 needed.
3. **L74 r2c11 → r8c18 (`ARM`): GAME NO from the r1c7 / r2c2 side, LOOSER.**
   - **Game lines:** 4 distinct Wand game lines from that side's arrival (10,3), all contacted by LavaRunner@208,96 at t36–67. The model has 0 clean of 2,196 lines.
   - **The other side:** from the r8c18 side (arrive and step back to the door) it is trivially YES.
4. **L80 r8c4 → r9c5 (`ARM`): GAME NO, but not because of the LavaRunner.**
   - **What happens:** LavaTrap@80,96 pulls a player on (5,8) north into the pit (5,7), and the room restarts. This happens with or without the Wand.
   - **Game lines:** 0 clean of 218 Wand lines on the game (8 rowline lines, plus 210 that fire up or right at the trap first). The 4 naked controls also fail. The model says clean (658/690) because it cannot place a LavaTrap.
   - **This is a rule T finding:** `playthroughTrapTongues.get(80)` is `{"traps": [], "sealed": []}`.

**What the LOOSER rows put at stake.** None of the four rows puts a location behind the Wand. L77 and L78 have no locations; r15c6, r8c10 and r8c8 are Wand-only dead ends; L74's r8c18 is the L73 door, which is reachable from the L73 side anyway. They are LOOSER **edges**: a fill holding only the Wand is admitted to cross them, and the game refuses.

**The other rows.** The other 12 sampled rows are GAME YES or UNWITNESSED, with no further NO.

- **10 rows are GAME YES for the Wand, but the no-Wand control also passes** (Rule K is stricter than the game there; I name it as a LOOSEN candidate only and do not propose it):
  - L72 r0c11→r2c10 and r11c11→r11c6;
  - L73 r0c4→r2c3 and r3c7→r4c4;
  - L74 r1c7→r2c11, r1c7→r2c2 and r8c18→r2c11;
  - L75 r11c3→r13c3 and r3c3→r11c3;
  - L78 r0c16→r3c12;
  - L99 r2c7→r8c10.
- **Only L74 r2c2→r8c1 needs the Wand.** It is GAME YES with the Wand and GAME NO without it (the previous slice's Bulb i-frame pass, found again from a different arrival).
- **L72 r10c8→r11c6 is UNWITNESSED.** The source sub-region is the one tile (8,10) under the LavaChain hub @128,160. A player booted there cannot move, on the model or on the game.

**Generalisation.** The brief's geometry classes (CORNER-PIN / OPEN-KITE / LAVA / MIXED) do **not** predict the verdict: L78 r8c10→r8c8 is CORNER-PIN by its own cut guard, and it is NO. What separates the two-body NO rows from every YES row in the sample is a count:

- **The criterion, C2:** at least 2 LavaRunners reach the lane within `hitsTimer` (30 ticks) of a fresh stand.
- **What it would move:** dropping the Wand from the arm on C2 rows would TIGHTEN **16 of 165 rows** (L78 ×13, L72 ×1, L74 ×1, L77 ×1), with no LOOSEN.
- **What it leaves:** the single-body L74 r2c11→r8c18 NO (§4).

## Answer table (per row)

- **Geometry:** the classifier's class for the guard whose K cut the crossing meets (§1).
- **Reach ≤ 30t:** the LavaRunners of the level whose fresh-stand contact on a lane cell comes within 30 ticks.
- **Shape:** the row's rule in the census's notation.
- **GAME:** the verdict with the Wand.
- **Control:** the same inputs with no Wand (retape), plus the naked search's lines.

| # | Level | Pair (direction witnessed) | Guard (cut) · geometry | Reach ≤ 30t | Shape | GAME (Wand) | Control (no Wand) | Evidence (`E/rows/…`) |
|---|---|---|---|---|---|---|---|---|
| 1 | 72 | r0c11 → r2c10 | @136,88 · LAVA | 1 (@136,88 t21) | ARM | **GAME YES** 4 lines × 2 pages | **passes** (retape 4/4, naked 3 lines × 2) | `L72.r0c11-r2c10/` |
| 2 | 72 | r10c8 → r11c6 | @136,88 · CORNER-PIN | 1 | ARM | **UNWITNESSED**: the player cannot move from (8,10) (LavaChain hub @128,160) on the game (4 lines, 474–771 ticks, end (136,168)) or the model | – | `L72.r10c8-r11c6/` |
| 3 | 72 | r11c11 → r11c6 | @80,216 · @216,240 · MIXED | 1 (@80,216 t18; @216,240 t65) | ARM | **GAME YES** 3 lines × 2 | **passes** (retape 3/4) | `L72.r11c11-r11c6/` |
| 4 | 73 | r0c4 → r2c3 | @32,24 · CORNER-PIN | 0 | ARM | **GAME YES** 4 × 2 | **passes** (retape 4/4, naked 3 × 2) | `L73.r0c4-r2c3/` |
| 5 | 73 | r3c7 → r4c4 | @32,24 · CORNER-PIN | 0 | ARM | **GAME YES** 4 × 2 | **passes** | `L73.r3c7-r4c4/` |
| 6 | 74 | r1c7 → r2c11 | @208,96 · OPEN-KITE | 1 (t20) | ARM | **GAME YES** 4 × 2 | **passes** | `L74.r1c7-r2c11/` |
| 7 | 74 | r1c7 → r2c2 | @24,56 · OPEN-KITE | 1 (t29) | ARM | **GAME YES** 4 × 2 | **passes** | `L74.r1c7-r2c2/` |
| 8 | 74 | r2c2 → r8c1 | @24,56 · CORNER-PIN | 0 | ARM | **GAME YES** 4 × 2 (boot (4,3), the r2c11 / r8c18 arrival) | **GAME NO** 4/4 (Bulb, `Enemy.as:211-221`) | `L74.r2c2-r8c1/` |
| 9 | 74 | **r2c11 → r8c18** | @208,96 · LAVA | 1 (t43) | ARM | **GAME NO**: 4 distinct lines from (10,3), contact LR@208,96 at t36–67; model 0/2,196 | GAME NO (4/4) | `L74.r2c11-r8c18/{wandonly-nofound,extra}/` |
| 10 | 74 | r8c18 → r2c11 | @208,96 · LAVA | 1 | ARM | **GAME YES** 4 × 2 | **passes** | `L74.r8c18-r2c11/` |
| 11 | 75 | r11c3 → r13c3 | @8,112 · LAVA | 0 (t95) | ARM | **GAME YES** 4 × 2 | **passes** | `L75.r11c3-r13c3/` |
| 12 | 75 | r3c3 → r11c3 | @104,64 · CORNER-PIN | 0 (@8,112 t44) | ARM | **GAME YES** 4 lines × 2 (3 blind Wand lines + the naked line staged Wand-only; 8/8 pages) | **passes** (naked line × 2) | `L75.r3c3-r11c3/{wand-confirm,naked-clean,blind}/` |
| 13 | 77 | **r15c6 → r18c6** | @80,272 · @112,256 · MIXED | **2** (t11, t12) | ARM | **GAME NO**: 120 game lines from r15c6 (blind), contacts at (6,15)/(6,16) t12–34 | GAME NO (4/4) | `L77.r15c6-r18c6/` |
| 13b | 77 | **r18c6 → r15c6** (the same row, from the L78 landing) | same | 2 | ARM | **GAME NO**: 381 game lines, contacts at (6,17)–(6,19) t13–38 (mostly t29–30) | GAME NO (4/4) | `L77.r18c6-r15c6/` |
| 14 | 78 | r0c16 → r3c12 | @144,72 · OPEN-KITE (@192,144 OUT) | 0 (t40) | ARM | **GAME YES** 4 × 2 | **passes** | `L78.r0c16-r3c12/` |
| 15 | 78 | **r8c10 → r8c8** | @56,120 · CORNER-PIN | **2** (@112,136 t11, @192,144 t16) | ARM | **GAME NO**: 103 game lines from r8c10 + 860 through from r5c12 / r6c11; contacts t14–32 | GAME NO (4 + 4) | `L78.r8c10-r8c8/{blind,blind-via,ctl-via}/` |
| 16 | 80 | **r8c4 → r9c5** | @120,208 · MIXED | 0 (t72) | ARM | **GAME NO, not K**: 218 Wand lines (8 + 210 trap-aimed); LavaTrap@80,96 reels the player into the pit (5,7) at t11–19 and the room restarts | GAME NO (4/4) | `L80.r8c4-r9c5/{probe,blind-up,blind-right}/` |
| 17 | 99 | r2c7 → r8c10 | @160,32 · CORNER-PIN | 1 (@176,64 t27; @192,64 t62) | ARM | **GAME YES** 4 × 2 | **passes** | `L99.r2c7-r8c10/` |

**Notes on the table:**

- **Rows sampled:** 17, plus one direction pair. Every level has at least one row, and every geometry class present has at least one: CORNER-PIN 7, OPEN-KITE 2, LAVA 4, MIXED 4.
- **Shape:** every row is shape `ARM`, so the Dark Suit is never held.
- **Meaning of GAME YES:** at least one line (the table gives the count) is clean on 2 fresh pages: 0 hits, 0 contact ticks, ending in a destination tile (or through its door).
- **Meaning of GAME NO:** at least 4 distinct game lines, every one with a contact (or, at L80, a room restart), plus the reason from the source.
- **Directions:** every atlas row is bidirectional. The table names the direction witnessed, and 13 / 13b gives both directions of the L77 row.

## §1 Classification of the 22 guards (task 1)

**Tool:** `E/tools/classify.mjs` (output `E/classify/classify.txt`, `classify.json.gz`). It works from code, with no level literal:

1. The producer's atlas (`buildPlaythroughAtlas`), then `analyzeRegion(region, playthroughGridFor(level), playthroughAnalyzerOptionsFor(level))`, give each row's component tiles and crossing tiles.
2. A row's guards are the K guards whose `cut` meets the crossing.
3. Every non-lethal crossing tile, plus the component tiles within 2 cells of it, is **stand-tested on the production model** (`createRunForStaging`; `chasers.chaserStep` is Bob's straight-line sign-step pursuit, `Bob.as:55-76`, and LavaRunner swims per `LavaRunner.as:17-18,84-93`).
4. The stand test boots the player with no arm on that tile and holds still for 240 ticks.

**Cell verdicts, then row and guard classes:**

| Cell verdict | Meaning |
|---|---|
| REACH-FLOOR | The guard's body hits the player and was never on lava |
| REACH-LAVA | The guard's body hits the player after swimming |
| PINNED | The body chased (moved ≥ 4 px) but never touched the player |
| OUT | The body never moved |

| Class | Rule |
|---|---|
| CORNER-PIN | No reach, at least one PINNED |
| OPEN-KITE | Every reach is REACH-FLOOR |
| LAVA | Every reach is REACH-LAVA |
| MIXED | Anything else |

**Per guard**, as the count of rows (of the 169 exit entries) in each class:

| Guard | Classes over its rows |
|---|---|
| L72 @80,216 | MIXED 15 · LAVA 8 · CORNER-PIN 6 · OUT 6 |
| L72 @136,88 | CORNER-PIN 19 · MIXED 13 · LAVA 12 |
| L72 @216,240 | LAVA 9 · MIXED 5 · OUT 2 |
| L73 @32,24 | CORNER-PIN 9 · MIXED 2 · OUT 1 |
| L74 @24,56 | CORNER-PIN 4 · OPEN-KITE 3 |
| L74 @208,96 | OPEN-KITE 3 · OUT 2 · LAVA 1 |
| L75 @8,112 | MIXED 6 · LAVA 5 |
| L75 @104,64 | MIXED 7 · CORNER-PIN 6 |
| L77 @80,272 | MIXED 5 · CORNER-PIN 1 |
| L77 @112,256 | MIXED 5 · LAVA 1 |
| L78 @192,144 | MIXED 27 · CORNER-PIN 14 · LAVA 2 · OUT 1 |
| L78 @144,72 | MIXED 23 · OPEN-KITE 17 · CORNER-PIN 13 · OUT 2 |
| L78 @96,32 | CORNER-PIN 31 · MIXED 15 |
| L78 @56,120 | CORNER-PIN 21 · LAVA 9 · MIXED 4 |
| L78 @112,136 | CORNER-PIN 27 · MIXED 13 · LAVA 5 · OUT 1 |
| L80 @80,32 | LAVA 1 |
| L80 @0,96 | MIXED 1 |
| L80 @120,208 | MIXED 3 · LAVA 2 |
| L80 @0,144 | (no row's crossing meets its cut) |
| L99 @192,64 | MIXED 2 · CORNER-PIN 1 |
| L99 @160,32 | CORNER-PIN 5 |
| L99 @176,64 | MIXED 3 |

**What this shows:**

- **Classes are per crossing, not per guard.** Most guards are MIXED over their rows, so one guard can pin on one lane and reach another.
- **All four classes occur.** By row: MIXED 117 · CORNER-PIN 28 · LAVA 16 · OPEN-KITE 3 · OUT 1, plus 4 rows whose crossing meets no cut (the census's `Or(Dark Suit, …)` forms).
- **Row count on this base.** The classifier sees 169 internal-exit entries carrying the arm: 165 distinct pairs and 4 duplicate entries. The pairs are the previous census's 164 plus L80 r13c3→r14c2, which is new since that census's base `dfcee4a`.

## §2 How the rows were witnessed (task 3)

**Arrivals.** A row starts at its **source sub-region's entry points**:

- its door landings (`in_*` exits);
- its item-location tiles;
- its tiles 4-adjacent to another crossing (arrival from a neighbour), excluding arrival from the row's own destination.

`E/tools/rowline.mjs` (`ENTRIES` in each `rows/*/wandonly.log.gz`) computes them. Where a source has no other way in for a Wand-only holder, the row was also run **through** from the neighbour that admits the Wand (`--via`: L78 r5c12 / r6c11) or in the reverse direction from the door (L77 r18c6).

**Lines.**

- **Lane:** a BFS lane over the cells a Wand holder may enter (open, axe-arc and gated cells whose conditions `{hasWand}` meets; lethality is the grid's).
- **Family g:** go, with a wait of 0 / 30 / 90 ticks at the boot, a lateral offset of ±4 px and two tolerances.
- **Family s:** stand-and-shoot at every lane cell for 20 / 60 / 150 ticks, until a shot lands, then go.
- **Auto-wand:** fires at any lined-up live chaser (`primary`, stand 4, face 2: the shot leaves at +7, `Player.as:994-1001,1056-1059`), either ahead-only or in any direction.

**Model, then game.** The model runs under the previous slice's wand-on-chaser hook (`E/tools/wand-hit-hooks.mjs`: `Enemy.hit` on a chaser, which levelRun refuses today). `E/tools/rowdrive.py` plays up to 4 diverse model-clean lines on 2 fresh pages each. When there is none, it plays the 4 lines that got furthest. It then re-stages every played line with no Wand (`retape.mjs`) and plays it, and runs the naked search.

**Blind game search.** On L75, L77 and L78 (and L80), levelRun **refuses** any WandShot ("would collide with … Enemy-typed bod(ies) this run cannot place": LavaTrap, Grenade). So the model cannot search the Wand there. `E/tools/blind.mjs` instead takes the naked model lanes and inserts 1–2 shot bursts every 3 ticks, aimed at the nearest chaser (or, `--aim`, at the L80 trap). The **game** judges every line, with no model validation.

| Set | Game lines | YES |
|---|---|---|
| L77 r15c6 → r18c6 | 120 | 0 |
| L77 r18c6 → r15c6 | 381 | 0 |
| L78 r8c10 → r8c8 | 103 | 0 |
| L78 r8c10 → r8c8, via r5c12 / r6c11 | 860 | 0 |
| L75 r3c3 → r11c3 | 219 | 3 (confirmed on a 2nd page) |
| L80 r8c4 → r9c5, aimed up | 105 | 0 |
| L80 r8c4 → r9c5, aimed right | 105 | 0 |

**Contact attribution.** `E/tools/contacts.py` takes the nearest body at each first contact. On L74, L77 and L78 every contact is a LavaRunner. The most any Wand line landed on one LavaRunner was `hits 1.5`, which is 3 of the 4 hits that kill it (`hitsMax 2`, wand damage 0.5, `Enemy.as:24,141-181`; `WandShot.as:29`).

## §3 The GAME NO rows, with the deciding source

**L77 r15c6 ↔ r18c6.**

- **Geometry:** the corridor (6,15)–(6,19) is one tile wide, between lava pools. LavaRunner@80,272 (cell (5,17)) and @112,256 (cell (7,16)) spawn beside it.
- **Speeds:** on lava they swim at 0.75 px/t against the player's 0.45 on lava (measured by the guard module), and they come out onto the corridor's floor.
- **Timing:** the stand test reaches the lane in 11 and 12 ticks.
- **Why the Wand cannot cover it:**
  - one landed shot makes **one** body harmless for 30 ticks (`Enemy.as:211-221`);
  - the next press is ≥ 8 ticks later (`Player.as:1593-1601`), and the shot leaves 7 ticks after its press;
  - so two bodies flanking a 64 px corridor are never both harmless across a ≈ 55-tick walk (4 tiles at ≈ 1.17 px/t);
  - a kill needs 4 hits spaced ≥ 30 ticks per body.
- **The landing itself:** on the r18c6 landing a still player is hit at t29–30 (381 lines), so a Wand-only player can only arrive and leave at once. This agrees with rules-k-exempt-fix's "arrive-and-leave at (6,19) GAME YES".

**L78 r8c10 → r8c8.**

- **The pull:** r8c10 is 2 tiles, (10,8) and (11,8), between LavaRunner@112,136 (cell (7,8)) and @192,144 (cell (12,9)). They reach the lane in 11 and 16 ticks. The cut's own guard @56,120 is pinned (so CORNER-PIN), but the other two are not on its cut.
- **The approaches** r5c12 and r6c11 are inside the same pulls: 860 through-lines meet a LavaRunner at (11,5)–(13,7) before reaching r8c10.
- **Shared reason:** the same two-body arithmetic as L77.

**L74 r2c11 → r8c18 (from (10,3)).**

- **Geometry:** the lane runs from (10,3) east and down to the (18,7)–(18,8) door strip, past LavaRunner@208,96 (cell (13,6)).
- **What happens:** the body swims the lava along the lane and meets the player at (12–13,4) or (13,5) at t36–67. Wand hits make it harmless for 30 ticks (`Enemy.as:211-221`), but the lane's exposure is longer than one window, and a re-shot needs it lined up on an axis again.
- **Single body:** this is one body, so it is not a C2 row.

**L80 r8c4 → r9c5 (not a K defect).**

- **Grid:** the lane cell (5,8) is K-gated `ARM`. (5,7) above it is a `sink` cell labelled `pit`.
- **Game trace** (`E/rows/L80.r8c4-r9c5/probe/*.game1.json.gz`, which logs LavaTraps):
  - LavaTrap@80,96 (body at (88,104)) is in `anim: chomp` from t11;
  - the player's y climbs 136 → 120 while the input is `down`;
  - at t19 the player is back at the boot (72,136), and `hits` stays 0.
- **Shooting the trap does not help:** 210 Wand lines that shoot at it first (up or right, 1 burst every 2 ticks) also fail.
- **The census misses it:** the T census lists no trap on L80, and the model cannot place a LavaTrap, so it calls the walk clean (658/690).
- **Status:** this is outside K and is reported as an incidental LOOSER for rule T's census.

## §4 Generalisation (task 4)

**The brief's classes do not predict the verdict:**

| Class | YES rows | NO rows |
|---|---|---|
| CORNER-PIN | L73 ×2, L74 r2c2→r8c1, L75 r3c3→r11c3, L99 | L78 r8c10→r8c8 |
| LAVA | L72 r0c11, L74 r8c18→r2c11, L75 r11c3 | L74 r2c11→r8c18 |
| MIXED | L72 r11c11, L78 r0c16 | L77 |

A class describes the cut's guard on its crossing. What decides the row is how many bodies reach the lane, how fast, and how long the exposure lasts.

**The control matters more than the class.**

- **The no-Wand control passes on 11 of the 13 rows** that are GAME YES (counting row 13b as part of the L77 row). This is the pursuit race that `seedlingChaserPursuitGuard.js` leaves unwired ("(c) … and the race are NOT wired … strict at the contact margin").
- **Only L74 r2c2→r8c1 needs an arm**, and the Wand is enough there through the i-frame pass, not a kill.
- **L72 r11c11→r11c6** is the other row whose control does not fully pass (retape 3/4).

**The predictor that fits the sample is C2:** at least 2 distinct LavaRunners reach a lane cell within `hitsTimerMax` = 30 ticks of a fresh stand.

| Row | Bodies within 30 ticks | Verdict |
|---|---|---|
| L77 | 2 (11, 12) | NO |
| L78 r8c10 | 2 (11, 16) | NO |
| L72 r11c11 | 1 (18; the other at 65) | YES |
| L99 | 1 (27; the other at 62) | YES |
| every other YES row | ≤ 1 | YES |

The one miss is L74 r2c11→r8c18: a single body (t43) whose NO comes from a long exposure, which the stand test does not measure.

## §5 Re-pricing sketch (NOT wired; TIGHTEN only)

**All quantities are from the class and the map.** There is no level literal.

- **Kill arm** (as in the previous report §5): `n = ceil(hitsMax / dmg(w))` hits spaced by `hitsTimerMax`.
  - For a LavaRunner, Wand n = 4, so ≥ 90 ticks.
  - No sampled lane gives that, and no Wand kill was seen in this slice either (best: 3 hits landed).
  - The Wand is therefore **not a kill arm** for a LavaRunner.
- **Pass arm for the Wand:** admit the Wand on a K cut only when **at most one** chaser reaches the row's lane within `hitsTimerMax` (C2 false).
  - **Inputs:** the stand-test reach is `classify.mjs`'s `reachAll` (the production chaser port on `playthroughGridFor`). `hitsTimerMax` is `Enemy.as`. One body per landed shot is `Enemy.hit`.
  - **Rows moved:** C2 is true on **16 of 165 rows**, which would TIGHTEN those rows by dropping the Wand disjunct (`E/tools/reprice.py --rows`):
    - **L77:** r15c6→r18c6;
    - **L72:** r11c6→r5c4;
    - **L74:** r2c11→r2c2;
    - **L78 (13):** r0c2→r6c9, r0c2→r8c10, r3c9→r8c10, r3c9→r8c8, r4c2→r8c10, r5c12→r8c8, r5c6→r8c10, r5c6→r8c8, r6c11→r8c8, r6c9→r8c10, r6c9→r8c8, r8c10→r8c8, r8c8→r6c9.
  - **Shapes moved:** `ARM` 2, `And(Dark Suit, ARM)` 9, `And(ARM, Or(Dark Suit, Ghost Spear))` 3, `Or(And(DS, ARM), And(ARM, Or(DS, Spear)))` 2.
  - **No LOOSEN:** the sketch only removes a disjunct.
- **Not covered by C2:** single-body long-exposure rows like L74 r2c11→r8c18. A sound general form would price the lane's exposure (lane tiles inside the body's reach ÷ the player's speed) against `hitsTimerMax − 7` (the shot delay) per landed shot. That needs the lane length per row, which the analyzer's crossing tiles give, but I did not compute or check it.
- **Will C2 over-tighten?** On the sample, C2 moves none of the GAME YES rows. Its And(Dark Suit, …) rows are stand-tested without the suit, so the suit's swim crossings may be judged too strictly. That is the safe side, and it is untested.
- **Separately, for T (outside K):** the L80 LavaTrap@80,96 reel into the (5,7) pit should be in the T census. Its absence (`traps: []`) is worth its own slice.

## §6 Limits

- **Arrivals are static boots** with the level freshly loaded (LavaRunners at spawn). A player arriving mid-chase from a neighbouring guarded row is not modelled, except through the L78 `--via` lines and the L77 reverse direction.
- **"Reached the destination" means the player's centre is in any destination tile.** For a large destination (L74 r2c11, 19 tiles) this is the analyzer's sub-region semantics, and it can be met at the destination's edge (row 10).
- **Blind lines are not model-validated.** The 3 L75 Wand YES lines were confirmed on a second page. Every NO count is per line, on 1 page.
- **The Sword and Ghost Spear disjuncts were not witnessed.** For L77 and L78, whether any arm passes is open.

## Reproduce

```bash
E=CC/docs/cloud-reports/rules-k-wand-rows-witness-evidence; cd $E
node tools/classify.mjs /tmp/classify.json                     # guards' classes + reachAll (≈ 20 s)
python3 tools/rowdrive.py 77 r15c6-r18c6                       # model search -> game (2 pages) -> no-Wand control (dev server on 8000; takes the box lock)
WAND_CHASER_HIT=1 node --import ./tools/wand-hit-register.mjs tools/rowline.mjs --level=78 --pair=r8c10-r8c8 --via=r5c12 --hold=naked --fam=g --out=/tmp/n --write=all
node tools/blind.mjs --level=78 --pair=r8c10-r8c8 --base=/tmp/n --out=/tmp/b --two=1
node tools/wl.mjs --play=/tmp/b --tapes=ALL --repeat=1 --par=3
tar xzf rows/L77.r18c6-r15c6/blind/tapes.tar.gz -C /tmp/x     # the committed blind tapes, replayable with wl.mjs
python3 tools/table.py; python3 tools/reprice.py --rows; python3 tools/contacts.py rows/L78.r8c10-r8c8/blind-via
```

**Notes:**

- **History repo:** the previous report and its tools were read from a read-only clone of the public history repository @a072bf0. Nothing was pushed there.
- **Other branches:** no CI dispatch was made, and no tracked file outside the evidence directory and this report was changed.
