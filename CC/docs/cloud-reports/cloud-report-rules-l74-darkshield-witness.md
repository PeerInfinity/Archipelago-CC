# Cloud report — `rules-l74-darkshield-witness` (REPORT ONLY)

**Question.** Can the GAME go from L74 r8c18 (the L73 landing) to r2c2 (the Darkshield) holding the Dark Suit and one arm, with 0 hits?

- **Base:** `origin/main` = `d7b7f9e0ee2f2164ceb20e4e72042c58d3880b8d` (carries train 297, the axe arc; 3c602f965d is an ancestor).
- **Build:** `seedling_bot_ap_p4h`, the base's default (`frontend/modules/seedlingDemo/watchWasm.js:162` `WASM_PAGE`). The directory is `p4h`; there is no `p4h_rc1` on this base.
- **Channel:** headless logic-only (`assertLogicOnlyChannel`). The delivered AP level set (`fidelityL25ApItem.l25Sets(R).delivered`) is loaded on both the model and the game.
- **Branch:** `claude/l74-darkshield-witness-9vpcaz`.
- **Changes:** none to rules, presets, atlas, solver, `CONTACT_FIDELITY` or submodules. This slice adds evidence and tools only.

## Answer table

"0 contacts" means `botStatus.hits_timer` and `drown_timer` read 0 on every poll. A 0-damage lava touch shows up there even though it does not change `hits`.

| # | Question | Verdict | Evidence (game, p4h) |
|---|---|---|---|
| Q2/3 | r8c18 → r2c2 + Darkshield, **Dark Suit + Shield ×2** | **GAME YES** | `solve/ds-shield2`: 322 ticks, 0 hits, flag 74:0 cleared, 2 pages identical; plus 1 page in `contacts/` with 0 contacts |
| Q2/3 | … **Dark Suit + Ghost Spear** | **GAME YES** | `solve/ds-spear`: 322 ticks, 0 hits, 74:0, 2+1 pages, 0 contacts |
| Q2/3 | … **Dark Suit + Sword** (route holds both swords) | **GAME YES** | `solve/ds-sword`: 461 ticks, 0 hits, 74:0, 2+1 pages, 0 contacts |
| Q2/3 | … **Dark Suit + Sword ×1** (Progressive Sword 1 only) | **GAME YES** | `solve/ds-sword1`: 467 ticks, 0 hits, 74:0, 2+1 pages, 0 contacts |
| Q2/3 | … **Dark Suit + Wand** | **GAME YES** | `solve/ds-wand`: 322 ticks, 0 hits, 74:0, 2+1 pages, 0 contacts |
| ctl | … **Dark Suit, no arm** (Fire kept / no Fire) | **GAME YES** | `solve/ds-none`, `solve/ds-bare`: 322 ticks, 0 hits, 74:0, 2+1 pages, 0 contacts. **No arm is needed.** |
| ctl | … **the route's own holdings at step 195 (no Dark Suit)** | **GAME YES** | `solve/route`: 236 ticks, 0 hits, 74:0, 2+1 pages, 0 contacts |
| Q4a | reverse r2c2 → r8c18 (to the L73 door), per arm, Dark Suit | **GAME YES ×7** (shield2, spear, sword, sword1, wand, none, bare) | `author/q4-r2c2-r8c18-*` and `q4-back-ds-shield2-from-ds-bare`: 332/457/463 ticks, 0 hits, end L73, 2+1 pages, 0 contacts |
| Q4b | r8c18 → r1c7, `Has('Dark Suit')` alone (no arm, no Fire) | **GAME YES** | `author/q4-r8c18-r1c7-ds-bare`: 236 ticks, ends on (8,1), 0 hits, 2+1 pages, 0 contacts. The no-suit route line also crosses r1c7's (8,2) and (7,2) at t127–132 |
| **extra** | **r2c2 → r8c1 → L75 door without the Dark Suit** (the leg the survey actually refuses; AP: `Or(Shield×2, Sword, Spear, Wand)`, **no suit**) | **GAME NO** | 5 distinct lines × 2 pages, all identical: every line meets the Bulb or the lava its death leaves (table § The exit leg) |
| extra | r2c2 → r8c1 → L75, **Dark Suit + Wand** | **GAME YES** | `exitleg/exit-ds-wand-solver`: 579 ticks, ends L75 (72,24), 0 contacts, 2 pages |

**Verdict on the asked row.** `level_74__r8c18 -> level_74__r2c2 = And(Or(Shield×2, Sword, Spear, Wand), Has('Dark Suit'))` is **not looser** than the game. It is stricter: the game does this move with no arm, and also without the suit. It needs no fix under the "never looser" ruling.

**The looser row is a different one.** The row the step-195 refusal actually exercises is `level_74__r2c2 -> level_74__r8c1 = Or(Shield×2, Sword, Spear, Wand)`, which has no Dark Suit term (`worlds/seedling_playthrough/Rules.py:2865-2868`; `frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json:16725`). On the game this move is GAME NO without the suit and GAME YES with it.

## The premise, re-measured

`node scripts/procgen/survey-seedling-route.mjs --through=end --step=195` on this base gives:

- the boot `L74@288,128` (tile 18,8 = r8c18);
- the goals: collect the Darkshield @48,32, then reach-exit `teleporter@16,144` → L75;
- verdict `REFUSED` (output: `staging/survey-step-195.out.txt`; boot: `staging/survey-step-195-boot.json`).

The refusal names tiles **(4,6) → (1,8)**, i.e. r2c2 → r8c1. That is the exit leg after the pickup, not r8c18 → r2c2:

> `no corridor for goal reach-exit toward (24,136) in level 74. Obstacle: pickup:darkshield (darkshield@48,32). Strategy 'collect' failed to apply. Planner said: no walkable tile path in level 74 from tile (4,6) to (1,8). The two are in different connected components …`

Every solve with the **Darkshield goal alone** succeeds, under the route's holdings and every arm (`solve/solve.log`). The same two goals on the delivered set refuse identically for the route (from (4,6) to (1,9), `exit/solve.log`) and solve with Dark Suit + Wand.

**The route holds no Dark Suit at step 195.** The `--derive-only` route (`staging/survey-derive-only.out.txt:548`) collects the Darksuit at step 201 (L79), after L74. Leg 11.5 walks `level_74__r8c18 > r2c11 > r1c7 > r2c2`, priced with arms only.

Step 195's staged items (`staging/survey-step-195-boot.json` `seam.items`):

- **true:** `hasSword`, `hasDarkSword`, `hasShield`, `hasFire`, `hasWand`, `hasSpear`, `canSwim`, `hasFeather`, `hasTorch`;
- **false:** `hasDarkShield`, `hasDarkSuit`.

**Per-arm staging.** Each arm keeps the route's non-arm items, sets the five arm flags to exactly that arm, and adds `hasDarkSuit` (`tools/l74.mjs` `ARMS`/`stagingFor`). Every tape boots that staging on a fresh page, landing at (288,128) like the L73 → L74 arrival. Nothing is coerced: `noDamage: false`, `noHazards: []`.

## Q1 — the geometry, from the source

L74 is `Dungeon7_3` = `vendor/seedling/assets/levels/Dungeon7/3.oel`, 20×10 tiles. Tile codes are mapped at `Game.as:2120-2210` (`tx/16` → `Tile.t`) and typed at `Tile.as:24-27` (`types[]`):

| OEL `tx` | `Tile.t` | Name (`Tile.as:28-66`) | `type` | Effect |
|---|---|---|---|---|
| 272 | 15 | Dark Stone | **Solid** | wall |
| 288 | 16 | Igneous Stone | Tile | floor |
| 304 | 17 | Lava | Tile | without the suit: `hit(null,0,null,0)` plus a 10-tick drown, then death (`Player.as:1446-1480`, `:312`). With the suit: floor |
| 608 | 31 | Igneous-to-Lava | Tile | crumbles to Lava 8 ticks after the player comes near, then a frame every 8 ticks (`Tile.as:83,390-424`, `t = 17` at `:422`) |

The grid (`~~` lava, `Ig` igneous, `Dk` dark stone wall, `cr` igneous-to-lava):

```
     0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17 18 19
 0  ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~
 1  ~~ ~~ ~~ Dk Dk ~~ ~~ cr cr cr ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~      r1c7 = A: (7..9,1),(7,2),(8,2)
 2  ~~ ~~ Ig Ig Dk cr cr cr cr cr cr cr ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~      r2c2 = B (Darkshield (3,2))
 3  ~~ Ig Ig Ig Ig cr cr ~~ ~~ cr cr cr cr Ig ~~ ~~ ~~ ~~ ~~ ~~      r2c11 = C
 4  ~~ Ig Ig Ig Ig Ig ~~ ~~ ~~ ~~ ~~ cr Ig Ig ~~ ~~ ~~ ~~ ~~ ~~
 5  ~~ ~~ Dk Ig Ig Dk ~~ ~~ ~~ ~~ ~~ Ig Ig Ig Ig ~~ ~~ ~~ ~~ ~~
 6  ~~ ~~ Dk Dk Ig Dk ~~ ~~ ~~ ~~ ~~ ~~ Ig Ig Ig ~~ ~~ ~~ ~~ ~~
 7  ~~ Ig Ig Ig Ig Dk ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ Ig Ig Ig Ig cr ~~      Bulb @48,112 = tile (3,7)
 8  ~~ Ig ~~ Dk Dk ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ Dk Ig ~~      r8c1 = D (1,8),(1,9); r8c18 = E (18,8),(18,9)
 9  ~~ Ig ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ Ig ~~
```

The sub-regions come from `seedling-subregion-partition.json` (`seedling-71fd35e4` / `level_74`).

**Bodies** (`3.oel` objects; loaded at `Game.as:2287-2288`):

- two `lavarunner` at @24,56 (in r2c2) and @208,96 (in r2c11). LavaRunner is a Bob that swims lava: walk 1.5, swim 1, `hitsMax 2` (`LavaRunner.as:11,17-18,41`);
- one `bulb` @48,112, a Bob with speed 0.65 and `hitsMax 1` (`Bulb.as:12,29-30`);
- `button@288,128` (tset 0, the landing tile) and `fallrock@288,144` (tset 0, tag 2);
- `lightpole@48,24`, `teleporter@288,144` → L73 and `teleporter@16,144` → L75;
- `darkshield@48,32` (tag 0; the delivered set's check, cleared as flag 74:0 on the game).

There is no pixelmask, water, lock or pull disc in L74.

**What separates r8c18 from r2c2.** There are no walls between them, only lava, so the two answers depend on the suit:

- **With the suit:** lava is floor and the room is one open field. Only 12 Dark Stone tiles are solid (`planner/ds-wand-at-boot.txt`: 1 component).
- **Without the suit:** the only lava-free line is the Igneous + crumble chain r8c18 → (18,7) crumble → row 7 (r2c11) → (13..14,5) → crumble row 3/2 (r1c7) → (5..6,2..3) crumble → r2c2. It is one-shot: the crumble tiles become lava behind the walker. The LavaRunners are the arm terms Rule K charges (below).

**No item is needed to cross.** The game crosses with no arm (suit only), and also with no suit (route holdings, `solve/route`: the sword kills both LavaRunners on the way, 27 `primary` presses).

## Q2/Q3 — per arm

The solver (`twoPassSolve`, the survey's own loop, on the delivered source) solved every arm. No arm needed hand-authoring for the forward move. The node solves are deterministic: re-solving reproduced every tape byte for byte.

Game end equals model end exactly on every row (for example `(55.0902, 40.1358)` on the 322-tick lines). The suit lines walk the east lava up and west along row 3. In the game samples (`solve/ds-bare.game1.json`), the east LavaRunner trails about 30–40 px behind and never closes before the pickup at t322. The Sword lines take a longer route with 2 presses.

| Arm | Ticks | Hits | Contacts | 74:0 | Pages | Tape |
|---|---|---|---|---|---|---|
| ds-shield2 | 322 | 0 | 0 | ✓ | 3 | `solve/ds-shield2.tape.json` |
| ds-spear | 322 | 0 | 0 | ✓ | 3 | `solve/ds-spear.tape.json` |
| ds-sword | 461 | 0 | 0 | ✓ | 3 | `solve/ds-sword.tape.json` |
| ds-sword1 | 467 | 0 | 0 | ✓ | 3 | `solve/ds-sword1.tape.json` |
| ds-wand | 322 | 0 | 0 | ✓ | 3 | `solve/ds-wand.tape.json` |
| ds-none / ds-bare | 322 | 0 | 0 | ✓ | 3 each | `solve/ds-none`, `solve/ds-bare` |
| route (no suit) | 236 | 0 | 0 | ✓ | 3 | `solve/route.tape.json` |

The game rows are in `solve/play.log` (`<arm>.game{1,2}.json`) and `contacts/play.log` (`<arm>.game1.json`).

## Q4 — the record

**Q4a, reverse r2c2 → r8c18, all GAME YES.**

- **Staging:** a boot inside r2c2 at (48,64) = tile (3,4), with the Darkshield left in place; the goal is `teleporter@288,144` (r8c18). This is a staged boot, not an arrival.
- **Solved:** spear, sword, sword1, wand, none and bare (`back/solve.log`).
- **Shield ×2:** the solver refused by strategy ("bait … the dwell was HIT"). The ds-bare reverse line was replayed under the shield2 staging instead (`q4-back-ds-shield2-from-ds-bare`, hand-supplied, same inputs).
- **Result:** every line ends in L73 at (72,24) with 0 hits and 0 contacts on 3 pages.
- **Without the suit:** the route's reverse refused in the solver (a LavaRunner kill dwell HIT). It is not witnessed, and the brief did not ask for it.

**Q4b, r8c18 → r1c7 with the suit alone (no arm, no Fire): GAME YES.**

- **The line:** the ds-bare solve up to crumble (9,3), then hand-authored north to (9,2), (9,1) and (8,1), plus 5 ticks of standing.
- **Result:** 236 ticks, 0 hits, 0 contacts, on 3 pages.
- **Caveat:** in the model, standing about 40 ticks lets the east LavaRunner reach the player (t259). The row prices arrival, not residence.

## The exit leg: r2c2 → r8c1 without the suit is GAME NO

**Source reason.** There are three parts:

1. **The corridor is one tile wide.** r2c2 joins r8c1 only through the single-file corridor (4,5) → (4,6) → (4,7) → (3,7) → (2,7) → (1,7) → (1,8). It is walled by Dark Stone (3,6), (2,6), (5,5..7), (3,8) and (4,8), with lava (0,7) and (2,8). The Bulb spawns inside it, on (3,7).
2. **The Bulb cannot be lured out.** It is a Bob: it pursues the player in a straight line within `runRange` 80, with no pathing (`Bob.as:21,59`). From the corridor it pins against Dark Stone (3,6). On the game it stays at (61,118) and (67,118) for 600 ticks while the player waits at (4,3) or (5,4). Game positions equal model positions (`lure/lure-probe-43.game1.json`, `lure-probe-54.game1.json`).
3. **Killing it turns its own tile into lava** (`Bulb.as:74-79`: at the end of `drop`, `tile.t = 17`). Wherever it dies, the tile is in the corridor, so the corridor becomes lava. Without the suit, that lava is a hit plus a drown (`Player.as:1460-1468`).

So without the suit, the player either touches the Bulb or touches lava.

**Five distinct lines, 2 fresh pages each, identical** (`exitleg/play.log`):

| Line | First contact (game) | Outcome |
|---|---|---|
| `exit-route-after-darkshield` (walk past, no kill) | t323 Bulb at (77,121), hits 1 | 3 hits, death; respawn at r8c18 |
| `exit-route-sword-swing` (kill it, walk 3 px north of row 7's centre) | t330 lava at (53,119), drown_timer 10 | drowns, respawn |
| `exit-route-sword-swing-always` (kill, walk centre) | t330 lava at (47,123), drown_timer 10 | reaches L75 **through** 49 contact ticks |
| `exit-route-lure-kill-44` (wait at (4,4), then pass) | t1245 Bulb at (75,118), hits 1 | reaches L75 with a hit |
| `exit-route-lure-kill-43` (wait at (4,3), then pass) | t1244 Bulb at (78,117), hits 1 | reaches L75 with 2 hits |
| control `exit-ds-wand-solver` (Dark Suit + Wand) | none | L75 (72,24), 0 contacts, 579 ticks |

These no-suit lines use the route's Sword (slot 0). Spear and Wand variants were not run: replaying the route prefix under other slot arrays trips the slot-order trap. The source reason does not depend on the arm, because any kill writes the lava.

The same corridor also carries `level_74__r8c1 -> level_74__r2c2` (`Rules.py:2905-2908`, arms only). The earlier report `rules-k-exempt-entry` measured L74 (1,8) → Darkshield GAME NO 4/4, cited in `scripts/procgen/seedlingChaserPursuitGuard.js` § EXEMPT ENTRY. I did not witness it again here.

## Q5 — why the planner splits, and the general re-pricing

**Why the tile planner calls it two components.** It is lethal terrain, not water, a pixelmask or a teleporter volume.

- At boot, the planner sees ONE component, with or without the suit (`planner/route-at-boot.txt`).
- After the route's pickup line it is still one: r2c2 and (1,8) are in component B, and `planWaypoints` to (24,136) answers `(56,88) (72,88) (72,120) (24,120) (24,136)` (`planner/route-after-darkshield.txt`).
- After the Bulb dies in the corridor, (3,7) reads `lethal-terrain` and B splits from D. `planWaypoints` then answers exactly the survey's refusal (`planner/route-after-bulb-killed.txt`: `no walkable tile path … from tile (4,7) to (1,8)`).

The planner's message lists "water, a pixelmask or a teleporter volume", but here the separator is the lava the Bulb's death writes. In this case the planner is right and the game agrees (GAME NO without the suit).

**Which producer derives these rows.**

- `scripts/procgen/make-seedling-playthrough-rules.mjs` builds the analyzer grid (`frontend/modules/procgenPipeline/regionAtlasAnalyzer.js` over `frontend/modules/flashPanel/seedlingSemantics.js`):
  - Lava 17 is `gated` on `hasDarkSuit` (`seedlingSemantics.js:220`);
  - Igneous-to-Lava 31 is ruled open by `IGNEOUS_IS_FREE` (`seedlingPlaythroughOverlay.js:1485`);
  - **enemies are `open`**: `bulb: { kind: 'open' }` (`seedlingSemantics.js:513`).
- The arm term `Or(Shield×2, Sword, Spear, Wand)` (`KILL_ARM_CONDITION`, `seedlingPlaythroughOverlay.js:499`) is **Rule K** (`seedlingChaserPursuitGuard.js`, stamped at `make-seedling-playthrough-rules.mjs:674-703`). It charges the kill arm on a chaser's leash cut. Its term (b) keeps only bodies faster than the player. The Bulb (0.65 px/tick < the player's ≈1.17) is filtered out, so **no rule prices the Bulb at all**.
- The weapon on `r2c2 -> r8c1` is the r2c2 LavaRunner's leash, not the Bulb. So the row asks for an arm but never for the suit the Bulb's death makes necessary.

**Sketch of a general re-pricing (not wired).** Two gaps, both derivable from class data plus the grid, with no level literal:

1. **(K-b′) A body parked in a bottleneck is a gate whatever its speed.** Term (b) assumes the player can outrun the body by going around it. That is false where the body's own flood region (`FCG.bodyRegion`) holds an articulation cell of the player graph and the passage is narrower than player box + body box (here 16 px vs 12 + the player). There the player must pass THROUGH the body.
   - Proposed rule: keep the body in K's cut whenever its spawn cell, or a cell its straight-line pursuit pins it to, is a cut vertex. The pin is measurable with `chasers.chaserStep` against the solids, as the lure probes show.
2. **(D) Death-written terrain.** A class whose death writes a tile type should carry that type as data. For the Bulb this is `deathTile: 17`, cited `Bulb.as:74-79`, in `combat.js ENEMY_CLASSES` / `chasers.js` next to the existing `bulb` rows (`chasers.js:377`, which already model `dropDeath`).
   - Where K (or K-b′) charges such a body's kill arm, the charge becomes `And(kill arm, condition(deathTile))`: the analyzer's own occupancy condition for that tile type, `hasDarkSuit` for lava. The cell is crossed after the kill, standing on what the kill left. Use the composition K already uses with T (`stampOccupancy`, an AND of the two).
   - For L74 this re-prices `r2c2 -> r8c1` (and `r8c1 -> r2c2`) to `And(Or(Shield×2, Sword, Spear, Wand), Has('Dark Suit'))`, the same shape as `r1c7 -> r8c1` and matching the game (YES with suit + wand, NO without the suit).
   - The delivered map holds three Bulbs, all in Dungeon 7: `Dungeon7/2.oel`, `3.oel`, `6.oel`. Each of the other two needs its own game check before any such row moves.

**What the re-pricing does to the route.** Leg 11.5 (Darkshield) stays as it is. The route can no longer leave L74 by r8c1 before the Dark Suit (step 201), so step 195's exit goal moves: either back out through L73, or the L75 leg is deferred until after the suit. The refusal at step 195 is then the solver agreeing with the game, not "the bot fails where the game allows".

## Reproduce

```
git checkout claude/l74-darkshield-witness-9vpcaz && bash scripts/cloud/session_bootstrap.sh --seedling
E=CC/docs/cloud-reports/rules-l74-darkshield-witness-evidence
node scripts/procgen/survey-seedling-route.mjs --through=end --step=195          # the step's own staging + refusal
node $E/tools/l74.mjs --solve=<dir> [--goal=darkshield|back|exit] [--arm=…]      # model solves per arm
node $E/tools/l74.mjs --author=<dir> [--line=…]                                  # the hand-authored lines (Q4b, exit leg, lure)
node $E/tools/l74.mjs --play=<dir> --arm=<names> --repeat=2                      # GAME rows (takes the box lock; dev server on 8000)
node $E/tools/plannergrid.mjs route [--after=<tape>] [--until-bulb-lava] [--aim=x,y]   # the planner's L74
node $E/tools/path.mjs <tape>…                                                   # a tape's tiles on the model
```

Reused tools from the history (`git show 7f4a06d1^:…`) are in `$E/tools/ref/`: the L40 `witness.mjs`, `reach.mjs` and `solve-control.mjs`, and the hammer `legwitness.mjs`.

## Deliver

- Commits on `claude/l74-darkshield-witness-9vpcaz`:
  - `23fbaa04`: tools and staging;
  - `f997dcfe`: tapes, game rows and planner grids;
  - this report, as the last commit.
- Evidence: `CC/docs/cloud-reports/rules-l74-darkshield-witness-evidence/` (1.6 MB).
- **Nothing changed** in rules, presets, atlas, solver, `CONTACT_FIDELITY` or submodule pointers. No CI was dispatched.
- **For the planner:**
  - The asked row is stricter than the game, so it stays.
  - The looser row is `level_74__r2c2 -> level_74__r8c1` (and likely its reverse). It needs the suit; the general fix is K-b′ + D above.
  - The other two Dungeon 7 Bulbs should be checked before wiring.
