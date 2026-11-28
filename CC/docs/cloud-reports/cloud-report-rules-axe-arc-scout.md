# Cloud report — `rules-axe-arc-scout`: which exits does a SpinningAxe's spin direction block, and what general rule prices them?

Slice `rules-axe-arc-scout` (REPORT ONLY). Planner: `seedling-rules-planning-13`. Base `origin/main` **231ac906e21e2bd6cf03190839249e426d5e7fd8**.
Branch `claude/spinningaxe-exit-blocking-rules-llai6f`. No rule, preset, atlas, table, solver or submodule-pointer change is committed.
Evidence: `CC/docs/cloud-reports/rules-axe-arc-scout-evidence/` (tools, census, tapes, game results, the scratch delta).

## Answer table

| # | crossing (census transit) | AP_1 rows today | the game | verdict |
|---|---|---|---|---|
| 1 | **L75 `spinningaxe@80,144` (rate −6), UP** (r13c3/r11c3/r11c5 side → r3c3/r0c4 side; the whole-game entry 39 stop) | a weapon-only chain r11c5→r10c6→r8c6→r8c4→r3c3 (`W`) | walking: 0 of 60 stalls × 2 corridors hitless; 0 of 3,600 two-stall members; **dashing: 0 of 360**. 4 tapes on the game, each hit at the model's own tick (t63, t68, …) | **GAME NO** → costs **Dark Suit** (the lava detour) |
| 1′ | L75, DOWN (the reverse) | `W` | tape `axe-l75-3_7-to-5_11-s19-c0-yes`: **0 hits, 125 ticks**, ends at tile (5,11) on the game | **GAME YES** (unchanged) |
| 2 | **L61 `spinningaxe@160,80` (rate 7), WEST** (12,6)→(8,6): the L63 door's pocket → the room | inside one region `r0c7` (free) | walking: 0 of 51 hitless; 4 tapes on the game, first hits at t40/44/46/86 = the model. **Dashing: 13 of 51 hitless** (chain every 8 ticks) | **GAME NO at walk speed; GAME YES dashing** (0 hits, 79 t) → costs **the sword** |
| 2′ | L61 axe B, EAST | free | `axe-l61-7_6-to-12_6-s13-c0-yes`: **0 hits, 81 ticks** | **GAME YES** (unchanged) |
| 3 | **L71 `spinningaxe@256,144` (rate 7), out of the L72-door pocket** (17,7)→(17,11) | inside one region `r0c6` (free) | walking: 0 of 51 on each of 4 corridors; 6 tapes on the game, first hits t47/51/56/59/47/47 = the model. **Dashing: 10 of 51 hitless** | **GAME NO at walk speed; GAME YES dashing** (0 hits, 33 t) → costs **Dark Suit \| the sword** |
| 3′ | L71, into the pocket (to the L72 door) | free | `axe-l71-18_11-to-18_8-s27-c0-yes`: **0 hits, 92 ticks** | **GAME YES** (unchanged) |
| 4 | L48, L61 axe A, L63 (second transit), L101, L103 | unchanged | every direction has a hitless member on the model (the committed solver witnesses `axe-l48-reach-l49`, `axe-l61-reach-l62/63`, recorded game-equal at 0 px, walk three of them) | **no change** |
| 5 | L54 `spinningaxe@128,432` (rate −2); L63 first transit (6,6)↔(7,7) | unchanged | the walker never reaches the end of L54's corridor either way (geometry, not the blade: `crossed 0`); L63's dies on a shake-band refusal after its hits | **UNWITNESSED** (walker failure; not gated) |
| 6 | L98 (two axes) | — | the zone separates nothing | no transit |

**No row loosens.** The one edge whose printed rule shrinks (`level_75__r3c3 -> level_75__r11c3`, `(Dark Suit & W)` → `W`) was already `W` in effect via the chain through the arc; only its spelling changes. Seed 1 under vanilla placement: **89/89 locations in 16 spheres, no location changes sphere** (`scratch-ap1-sweep.txt`).

Dash rows (the brief's "at dash speed"), model, every stall × chain periods 8/12/20 (`dash-check.log`):

| crossing | walk | dash | game |
|---|---|---|---|
| L75 up | 0/60 | **0/360** (2 corridors × 3 chains × 60) | **GAME NO**: 4 dash tapes `axe-l75-3_11-to-3_8-s{0,15,30,45}-e12-c0-dash-no`, first hits t57/66/69/73 = the model |
| L61 axe B west | 0/51 | 13/51 (chain 8), 9/51 (12), 1/51 (20) | **GAME YES**: `axe-l61-13_6-to-8_6-s38-e8-c0-dash-yes`, 0 hits, 79 t, ends x 139.8 (tile 8,6) |
| L71 pocket exit | 0/51 ×4 corridors | 10/51 (chain 8) on corridor 0 | **GAME YES**: `axe-l71-18_7-to-17_11-s0-e8-c0-dash-yes`, 0 hits, 33 t, ends (279.2,187.4) (tile 17,11) |

## 1. SOURCE — the model (`vendor/seedling/src/Puzzlements/SpinningAxe.as`, read only)

- **Placement.** `Game.as:2358` adds one `SpinningAxe(x, y, rate, colortype)` per map object, unconditionally (no tag, no persistence). The ctor puts the entity at the tile CENTRE (`:36`, `_x + Tile.w/2`), with an 8×8 `"Solid"` hitbox (`:42-43`): the hub is a wall.
- **The blade.** `update()` (`:48-63`): `sprSpinningAxe.angle += spinRate` (`:52`, the entity's OWN counter from 0 at the ctor); `a = −angle·π/180` (`:54`); `collideLine("Player", hub, hub + 32·(cos a, sin a))` (`:55`, `length = 32`, `:19`), else `collideRect("Player", hub ± 6)` (`:58`, `endRectSide = 12`, `:20`); `hitPlayer` (`:60`, force 5, damage 1, `:23-24`).
- **The sign.** Screen y grows downward, so the blade's on-screen angle `atan2(dy, dx)` is `a = −rate·u` degrees after `u` updates. **A positive rate turns the blade counter-clockwise on screen; a negative rate clockwise.** (`spinningAxe.axeLine` transcribes this verbatim; `probe-seedling-axe-phase.mjs` measured the update count on the game.)
- **Rate range in the data:** −6, −5, −2, −2, 4, 5, 5, 5, 6, 7, 7 (11 axes). |rate| 2–7 ⇒ a revolution every 51–180 updates.
- **Colour type** (`:28-35`) picks the sprite only (0 grey, 1 red). It changes nothing else.
- **It never stops and cannot be killed.** `update` has no condition; the class has no `hit` and is not an `Enemy`. **No item absorbs it:** `Player.hit(null, …)` (`Player.as:1374-1401`) is gated only by `hitsTimer`/`hitsMax`; the Dark Suit's retaliation needs an `Enemy` (`:1384`, `e && hasDarkSuit`), and the axe passes `null`. The shield is a separate entity, not of type `"Player"`, so the blade's `collideLine("Player")` ignores it.

**What "travel in the direction the axe blocks" means geometrically.** In the blade's rotating frame, a hitless crossing never crosses the blade line. Over a corridor with signed angular sweep Δθ about the hub, taking T updates, the player's angle relative to the blade changes by Δθ − ω·T (ω = −rate °/update). WITH the spin the two terms cancel, so an entry timed into the gap rides it through. AGAINST the spin they add, |Δθ| + |ω|·T, and a long crossing (L75 up: 243° + 6°×~100 updates) must meet the blade. Measured over all 58 certified corridors (`census.log`): **every corridor against the spin with |Δθ| ≥ 90° has 0 hitless members at walk speed** (L48 90°/127°, L61 127°×3, L71 90–153°, L75 243°/270°, L101 90°). Every against-corridor of ≤ 53° has some (L61 53° 12/72, L63 37° 25/72, L101 53° 10/72). Every with-corridor has some, except the two walker failures in row 5. The shortest corridor is not always the one that passes: L48's first corridor each way is against, and the with-corridor round the hub's other side is the one the solver's committed witness walks.

## 2. CENSUS — every axe, every transit (`tools/axe-census.mjs` → `census.json`, `census.log`)

Method, run on the producer's OWN finished grid (`playthroughGridFor`), with no level literal:
- **Z, the sweep zone:** passable cells (hub cell excluded) where none of five samples of the player's entity point is out of reach (`spinningAxe.axeCanReach(axe, playerBoxAt(...))`): cells nobody can wait on.
- **Safe components:** passable cells outside Z, under the NO-LAVA item set (every engine flag but `hasDarkSuit`; keys/events permissive).
- **A transit** is two safe components touching one Z component and joined by nothing else. **Bypass** = the flag that joins them without Z.
- **Closure (Yen-style):** per direction, corridors through Z are certified one by one (each failed corridor spawns one ban-set per step) until one passes or none is left (budget 8).
- **The certificate:** a lead-in from the nearest fully-safe cell, a doorstep stall s = 0 … period−1, then a greedy cell-centre walk at the engine's walk speed (`dMS` 0.8, `Player.as:73`), on `levelRun` with the axe billed (`CONTACT_FIDELITY.spinningAxePlayerHit`, ON). This is the axePricedCrossing certificate's family. Staging: the committed L75 axe witness's items (no Dark Suit), `rng.split` true.

| level | axe | rate | colour | zone | transits | direction verdicts |
|---|---|---|---|---|---|---|
| 48 | 208,224 | 6 | 0 | 8 | 1 | both PASSABLE (each via the with-corridor; the first corridor each way, against, is 0/60) |
| 54 | 128,432 | −2 | 0 | 8 | 1 | both BLOCKED by the walker (never reaches the end): UNWITNESSED |
| 61 | 64,144 | 5 | 1 | 7 | 3 | all PASSABLE |
| 61 | 160,80 | 7 | 1 | 4 | 1 | east PASSABLE · **west BLOCKED (walk)** |
| 63 | 128,80 | 5 | 0 | 2 | 2 | (6,6)↔(7,7) walker refused: UNWITNESSED · (10,6)↔(9,7) both PASSABLE |
| 71 | 256,144 | 7 | 1 | 4 | 1 | into the L72 pocket PASSABLE · **out of it BLOCKED (walk)**, bypass Dark Suit |
| 75 | 80,144 | −6 | 1 | 7 | 1 | down PASSABLE · **up BLOCKED (walk and dash)**, bypass Dark Suit |
| 98 | 96,64 / 128,64 | 4 / −2 | 1 / 0 | 7 / 7 | 0 | — |
| 101 | 80,224 | −5 | 0 | 8 | 3 | all PASSABLE |
| 103 | 112,144 | 5 | 0 | 8 | 1 | both PASSABLE (each by the with-corridor round the other side) |

**AP_1 rows that become STRICTER** (the scratch regeneration, §3; full list `scratch-ap1-delta.txt`, W = the chaser-guard weapon arm `Progressive Sword | Ghost Spear | Wand | Progressive Shield×2`):
- **L75** (55 lines): the in-arc sub-regions `r8c4`, `r8c6`, `r10c4`, `r10c6` dissolve. Every way from the south side (`r13c3`, `r11c3`, `r11c5`) to the north side (`r3c3`, `r0c4`, hence the L74 door) is now `Dark Suit & W` (the analyzer's own lava edge, already in AP_1). Before, it was `W` through the arc. North → south stays `W` (`r3c3 -> r11c3/r11c5`).
- **L61**: new `r5c10`, `r6c12` (the L63 door at 224,96 now lands in `r6c12`). `r0c7 -> r6c12` stays `True`; `r6c12/r5c10 -> r0c7` now cost `Progressive Sword` (the dash), where both were one free region before.
- **L71**: new `r6c16` (the L72 door's pocket). `r0c6 -> r6c16` stays `True`; `r6c16 -> r0c6` now costs `Dark Suit | Progressive Sword`.
- **Rows that change the other way only: none** (the L75 `r3c3 -> r11c3` spelling above is not a loosening in effect).

## 3. RULE SKETCH (not wired) — `tools/axe-arc-gates.mjs`; scratch run `scratch-producer.patch`

**The rule** (general; it reads the map's axes, the ctor's constants, the producer's grid and the engine):
1. Z, the transits and the closure as in §2.
2. Per direction: **blocked** when no certified corridor has a hitless member at walk speed. It is gated only when the REVERSE direction passes, so the direction is what decides it. Both-blocked rows (L54, L63's first transit) are reported, not gated, because the walker family is not exhaustive there.
3. The gate: each step u→v of every certified-blocked corridor sets `v.enter[d]` (`regionAtlasAnalyzer.stepCost`, `:207-233`: the one-step entry gate), except a step some passable corridor of the same axe takes the same way. An `open` cell becomes `directional`, because `findComponents` floods only `open` cells (`:142,150`). Without that, nothing splits: the first scratch run showed it.
4. The cost: `null` (never), unless the direction has a hitless member under the sword's dash chain (`Player.as:782-789`: a second sword press within `slashTimerMax` 20 ticks is `knockback(2)` along the walk). Then the cost is `hasSword | hasGhostSword`. The analyzer finds any lava/water detour itself (lava cells already cost `hasDarkSuit`).

**Where it sits.** It wraps `baseGridFor` (`make-seedling-playthrough-rules.mjs:562`), so it stamps AFTER the encounter locks, rule K (`stampChaserGuards`) and rule T (`stampTrapTongues`), and every consumer of the grid (analyzer, entry gate, maze) reads the same cells. In the producer the certificate runs in-process (`createRunForStaging` + the walker, deterministic). The scratch reads it from `census.json` and `tapes-dash/index.json`.

**Effect, measured on a scratch copy** (`scripts/procgen/_scratch_axe_rules.mjs` writing to the scratchpad; NOT committed, only its patch):
- **AP_1:** 307 → 306 regions (+`level_61__r5c10`, `level_61__r6c12`, `level_71__r6c16`; −4 L75 in-arc regions), 1166 → 1122 exits, 0 unwired. Derived-rule table: 99 elements overridden, `composed ≠ table: 0`, **no table row orphaned**.
- **Seed 1 / AP_1 beatability:** vanilla placement sweep, **89/89 locations, 16 spheres, identical spheres** (`tools/ap-sweep.py`).
- **ER (`seedling_er`): UNWITNESSED.** Its hooks rebuild the atlas through the real producer and refuse an atlas-id mismatch (`the producer built seedling-4586de3a, the committed atlas is seedling-5afd7860`), so it cannot be pointed at a scratch atlas. Every door the rule touches is a teleporter (L61↔L63, L71↔L72, L75↔L74/L71), and ER shuffles stairs only, so no shuffled exit changes. Its reach over the new one-way pockets needs the rule wired on a branch.
- **Wiring needs:** the maze preset (`make-seedling-playthrough-maze.mjs`) and so the derived-rule table's inputs (Guard 3) move, which means a `seedling-probe.yml` table dispatch. ⚠ A sketch WITHOUT closure (shortest corridor only) also split L103 and orphaned four table rows (`level_102__r5c3 -> level_103` …). Closure is load-bearing.

**Does the solver price the same direction?** Yes, for walking. The solver prices the blade at its exact update count (`dangerMap.hazardDanger`, measured by `probe-seedling-axe-phase.mjs`), and its DODGE rung is the same doorstep-stall family plus bent corridors. Its refusal of L75 up (`10274690e672`, dashless pass) is this report's GAME NO. The four committed solver witnesses (`plan-seedling-axe-witness.mjs`) all cross in census-PASSABLE directions: L48 north up column 14 (with); L61 row 10 east and row 8 west (with); L61 axe B east (with); and L71→L76, which never enters the L72 pocket (replays in `census.log`'s method). **Dash:** the solver's dash pricing is AXETIMING's arm on a pass that may dash. Whether it finds the L61/L71 sword crossings is **UNWITNESSED** (no captured dash-pass request for those legs).

## 4. Verdict table — every affected row

| row | direction | verdict | evidence |
|---|---|---|---|
| L75 south → north (r11c5 … → r3c3/r0c4/L74) | against, 243°/270° | **GAME NO** (walk + dash) | walk: `axe-l75-3_11-to-3_8-s{0,15,30,45}-c0-no`, `-s0-c1-no` (first hits t63/68/74/75/20, game = model); dash: `…-s{0,15,30,45}-e12-c0-dash-no` (t57/66/69/73) |
| L75 north → south | with | **GAME YES** | `axe-l75-3_7-to-5_11-s19-c0-yes`: 0 hits, 125 t |
| L61 axe B west (L63 pocket → room) | against, 127° | **GAME NO walking; GAME YES dashing** (Sword) | walk: `axe-l61-13_6-to-8_6-s{0,12,25,38}-c0-no` (first hits t40/44/46/86, game = model); dash: `axe-l61-13_6-to-8_6-s38-e8-c0-dash-yes` 0 hits, 79 t |
| L61 axe B east | with | **GAME YES** | `axe-l61-7_6-to-12_6-s13-c0-yes`: 0 hits, 81 t |
| L71 pocket → room | against, 90–153° (4 corridors) | **GAME NO walking; GAME YES dashing** (Sword; Dark Suit is the other way round) | walk: `axe-l71-18_7-to-17_11-s{0,12,25,38}-c0-no`, `-c1-no`, `axe-l71-18_7-to-16_11-s0-c2-no` (first hits t47/51/56/59/47/47); dash: `axe-l71-18_7-to-17_11-s0-e8-c0-dash-yes` 0 hits, 33 t |
| L71 room → pocket | with | **GAME YES** | `axe-l71-18_11-to-18_8-s27-c0-yes`: 0 hits, 92 t |
| L75 north via lava (Dark Suit) | — | UNWITNESSED on the game | the analyzer's existing lava edge `r13c3 -> r0c4 (Dark Suit & W)` |
| L54, L63 (6,6)↔(7,7) | both | UNWITNESSED | walker failures (row 5) |

**24 tapes on the game (18 walk, 6 dash): every one agrees with the model.** The 5 clean tapes take 0 hits. On all 19 blocked tapes the game's first hit falls on the model's first spinning-axe hit tick, exactly. (`game-results.json`, `game-results-dash.json`.)

⚠ **What "≥ 4 distinct lines" is here.** L61 axe B's zone has ONE corridor west, so its four NO tapes are four entry phases of it (stalls 0/12/25/38 of 51). L71's NO tapes cover 3 corridors and 4 phases; L75's cover 2 corridors and 4 phases, walking and dashing. The model's exhaustive member counts are what close each family: every stall of every certified corridor, plus 3,600 two-stall members for L75.

Game protocol: `tools/play-tapes.mjs`, headless wasm `seedling_bot_ap_p4g`, ONE FRESH PAGE PER TAPE, the delivered level set, the logic-only channel asserted. `game-results.json` holds the per-5-tick samples. The game's `hits` field is CURRENT damage (it regenerates), so a NO is read off `firstHitSeenAt`, the first tick the count rose. A NO tape replays the walker's closed-loop keys, so after its first hit the game and model may part; the first hit decides. Every tape stages no equips (the §3.2 slot trap does not apply). The dash uses `primary` slot 0, the sword on a fresh page and in the model alike.

## Reproduce
```
node CC/docs/cloud-reports/rules-axe-arc-scout-evidence/tools/axe-census.mjs --json=…/census.json   # ~40 s
node …/tools/dash-check.mjs                     # the dash family
node …/tools/emit-witness-tapes.mjs; node …/tools/emit-dash-tapes.mjs
SEEDLING_PORT=8000 node …/tools/play-tapes.mjs [--dir=tapes-dash] [--out=…]   # box lock; dev server
# scratch rules: apply scratch-producer.patch / scratch-table.patch to copies named as in the patch headers, then
python3 …/tools/delta-ap1.py <committed AP_1> <scratch AP_1>; python3 …/tools/ap-sweep.py <committed> --diff <scratch>
```
