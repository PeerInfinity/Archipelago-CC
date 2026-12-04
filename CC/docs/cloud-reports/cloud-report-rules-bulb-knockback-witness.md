# Cloud report: rules-bulb-knockback-witness (REPORT ONLY): can the player control where L74's Bulb dies?

- **Base:** `origin/main` = `d7b7f9e0ee2f2164ceb20e4e72042c58d3880b8d` (3c602f965d is an ancestor).
- **Build:** `seedling_bot_ap_p4h`, the base's default (`frontend/modules/seedlingDemo/watchWasm.js:162` `WASM_PAGE`). Headless logic-only channel (`assertLogicOnlyChannel`), the delivered AP level set loaded on model and game alike.
- **Branch:** `claude/l74-bulb-death-control-o84qlg`.
- **Changes:** none to rules, presets, atlas, tables, solver, `levelRun`, `CONTACT_FIDELITY` or submodule pointers. Evidence and tools only: [`rules-bulb-knockback-witness-evidence/`](rules-bulb-knockback-witness-evidence/).

## Answer: yes, the player controls it, and r2c2 → r8c1 is GAME YES without the Dark Suit

Question: `level_74__r2c2 -> level_74__r8c1` (today `Or(Shield×2, Sword, Spear, Wand)`, no suit). YES = every page ended in L75 at (72,24) with `hits` 0 and `hits_timer` = `drown_timer` = 0 on every poll (0 contacts). Every GAME row is 2 fresh pages, identical.

| Holdings | Best line(s) | GAME | Overturns the earlier NO? | Build word |
|---|---|---|---|---|
| **route** (step-195 staging: Sword ×2, Spear, Wand, Fire, Shield ×1, no suit) | `b-bulldoze-w.route-prefix`: the route's own Darkshield prefix, then walk down column 4 holding **left** and walk west: Shield ×1 shoves the Bulb into the (2,8) lava, where it **drowns** (no lava written) | **YES** (365 t; Bulb `X` at (35.8,131.7)) | **YES** | **LEAVE** |
| route, no Shield (`route-noshield`, same prefix) | `a.route-noshield.p10{0,4}…T13.W40.n0`: **moving lure, no item used** after the prefix; the Bulb is left alive at (54,90) in r2c2 | **YES** ×2 lines (615 t) | **YES** | **LEAVE** |
| shield2 (Dark Shield + Shield ×1, Fire) | `b-bulldoze-w.b44.shield2` (the dark-shield bump kills it on (1,7) after the player passed) | **YES** (89 t) | (new holdings) | **LEAVE** |
| sword (Sword ×2) + Shield ×1, Fire | `b-bulldoze-w.b44.sword` (drowns in (0,7)) | **YES** | (new) | **LEAVE** |
| sword1 (Sword ×1) + Shield ×1, Fire | `b-bulldoze-w.b44.sword1` | **YES** | (new) | **LEAVE** |
| spear + Shield ×1, Fire | `b-bulldoze-w.b44.spear` | **YES** | (new) | **LEAVE** |
| wand + Shield ×1, Fire | `b-bulldoze-w.b44.wand` | **YES** | (new) | **LEAVE** |
| none (Shield ×1 + Fire, no arm) | `b-bulldoze-w.b44.none` | **YES** | (new) | LEAVE (row stricter: it asks an arm) |
| shieldonly (Shield ×1, no arm, no Fire) | `b-bulldoze-w.b44.shieldonly` | **YES** | (new) | LEAVE (row stricter) |
| **sword-noshield** (Sword ×2, Fire, no Shield) | moving lure `a.…T23.W0.n30`, `a.…T13.W40.n0`; lure-then-kill off the choke `c.…T33.r22/r28`, `c.…T34.r14`, `c.…T13.r22` (lava on (3,4), (4,4), (3,5), (2,3)) | **YES** ×6 lines | (new) | **LEAVE** |
| **sword1-noshield** (Sword ×1, Fire) | `a.…T13.W40.n0`, `a.…T23.W0.n30`; `c.…T32.r28`, `c.…T13.r22/r28` (boot (64,48)) | **YES** ×5 lines | (new) | **LEAVE** |
| **spear-noshield** | `a.…T13.W40.n0`, `a.…T23.W0.n30`; `c.…T13.r28`, `c.…T32.r22`, `c.…T13.r22` | **YES** ×5 lines | (new) | **LEAVE** |
| wand-noshield | The Bulb part is item-free (the `route-noshield` lure). The full leg from a staged boot is **UNWITNESSED**: the model refuses a wand shot on any chaser (the r2c2 LavaRunner first), and the two wand-on-Bulb game attempts were GAME NO | Bulb: YES via the lure; full leg UNWITNESSED | n/a | LEAVE (the Bulb adds nothing; the LavaRunner is Rule K's term) |
| none-noshield (Fire only) / **naked** | Model 0/576 lure lines each, all stopped by the r2c2 **LavaRunner** before the Bulb. `b-bulldoze-w.b44.naked` is GAME NO (first contact t33). Fire attempts `f1`/`f2` are GAME NO (Fire does not hold the Bulb off) | **NO** (LavaRunner) | n/a (the row refuses them too) | LEAVE (row already refuses) |

**Per holdings: does this OVERTURN the earlier "GAME NO without the Dark Suit"?** That NO is the L74 witness's exit-leg tape set, `exitleg/play.log` in `rules-l74-darkshield-witness-evidence`: `exit-route-after-darkshield`, `exit-route-sword-swing`, `exit-route-sword-swing-always`, `exit-route-lure-kill-44`, `exit-route-lure-kill-43` (5 lines × 2 pages, route holdings, the route's Sword, no knockback, no moving lure).
- **route: OVERTURNED.** The same holdings, from the same prefix, is GAME YES by the shield shove (`b-bulldoze-w.route-prefix`). It is also YES with the Shield removed and no item used (`a.route-noshield.*`). The old lines failed because of how they walked. `exit-route-after-darkshield` walked down column 4 with the shield facing **down**, so the Bulb touched the player's side (t323). The `sword-swing` lines killed it **in** the corridor. The `lure-kill` lines stood still, which leaves it pinned (`Bob.as:59` pursuit is straight-line).
- Every other holdings in the table is new; no earlier tape covered it.

**Build verdict: LEAVE.** No holdings needs the Dark Suit. Every holdings the row admits (Shield ×2, Sword, Spear, Wand, each with or without Shield ×1) has a clean line. The one exception is wand-noshield, where the gap is the LavaRunner, not the Bulb. **P2's `arm & Dark Suit` gate on this side is contradicted by the game.** Do not build it for L74 as it stands. Extend the lure classifier first (§5). Under the extended classifier, this side is FREE.

## 1. Mechanics from the source

All paths are under `vendor/seedling/src/`.

| Fact | Source |
|---|---|
| **Bulb**: `Bulb extends Bob`, `moveSpeed 0.65`, `hitsMax 1`, hitbox 12×12 centred (`setHitbox(12,12,6,6)`) | `Enemies/Bulb.as:12,27,29-30` |
| **Pursuit**: within `runRange 80` of the player (`FP.distance`, no line-of-sight test; it is commented out), `v` steps ±`moveSpeed` per axis toward the straight-line vector to the player, renormalised to `moveSpeed` unless it was already faster (`pushed`). There is no pathing. Walls stop the axis move (`moveX`/`moveY`, `Mobile.as:86-117`; solids `Solid,Tree,Rock,Rope,ShieldBoss` + `Enemy`, `Mobile.as:17`, `Bob.as:39`). It stops only when the player leaves the 80 px range | `Enemies/Bob.as:21,55-76` |
| **Weapon hit → death, no knockback**: `Enemy.hit` adds `d`; if `hits >= hitsMax` it calls `startDeath` and does **not** call `knockback`. Only a non-killing hit knocks back | `Enemies/Enemy.as:141-181` (`:158-167`) |
| Sword: force 5, damage 1 (Dark Sword 2; Ghost Sword 2 as "Spear"). **Kills the Bulb (1 ≥ 1), no knockback** | `Player.as:113-116,924` |
| Spear: force 7, damage 2: **kills, no knockback** | `Player.as:144-145,989` |
| Wand shot: force 3, damage **0.5** (1 for the Fire Wand). The first shot **knocks back 3** and sets the Bulb's `hitsTimer` 30. The second shot kills | `Projectiles/WandShot.as:24,29,53-58,116`; `Player.as:994-1001` |
| **Bulb i-frames**: `hitPlayer` (the Bulb's contact damage) runs only while `hitsTimer <= 0`, so for 30 ticks after a non-killing hit the Bulb cannot hurt the player | `Enemies/Enemy.as:211-221` |
| Fire: force 0.325 **per frame of contact**, damage 0. The Bulb is not `hitByFire`, so Fire only knocks back (`hit` → `knockback`), and its pursuit re-steers 0.65 per tick | `Player.as:178-179,1014-1032`; `Enemy.as:38,151-174` |
| **Shield bump (Shield ×1)**: each tick the player **moves** (`v.length > 0`) with the shield box overlapping an enemy, `knockback(shieldForce = 5, playerPoint)`. No damage and no `hitsTimer`. Dark Shield: `hit(5, p, 0.5, "Shield")`, so the first bump knocks back and the second kills (`hitByDarkStuff` skips the i-frame gate) | `Player.as:240-242,529-530,1691-1709`; `Enemy.as:147,157` |
| The shield box follows facing: down/up = 7×7 at (x±2, y±3) only when `v.x == 0`; **side = 3×7 at x ± 4 whenever `v.x ≠ 0`**. The player box is 4×5 (`normalHitbox`). So a side shield reaches about 3 px further than the body | `Player.as:57,240-241,295,1182-1256` |
| Knockback: `v += f·(cos a, sin a)`, `a` from the hitter's point to the body. Then friction −0.25 per tick (`Mobile.as:14,73-84`), plus the Bob's ±0.65 per tick re-steer. One shield bump moves the Bulb about 15 px. A held-in shove repeats every tick | `Enemies/Enemy.as:247-255` |
| **Lava kills the Bulb without writing lava**: `Enemy.update` reads the **nearest** tile to its centre (`getState`, `nearestToPoint`). Lava 17 with `dieInLava` (default true) sets `destroy`, which fades it out with no "drop" anim | `Enemies/Enemy.as:40,68-89,131-139`; `Mobile.as:60-71` |
| **A kill writes lava under the corpse**: on `hits >= hitsMax` it plays "drop", walks to the centre of the tile under it (`floor(x/16)+0.5`), and at the end of "drop" sets `tile.t = 17` on the tile at its point | `Enemies/Bulb.as:35-44,58-62,70-81` |
| The player's lava contact: `hit(null,0,null,0)` plus `drownTimer` (`hits_timer`/`drown_timer` on the game) | `Player.as:1446-1480` |

**So the answers are:**

- **What knocks it back, and how far:** the Shield ×1 bump (5, repeated each tick held), one wand shot (3), and Fire (0.325 per frame). Sword, Spear and the second wand shot kill without knockback. Shield ×2 knocks back once (0.5 damage), then kills.
- **Can a knocked-back Bulb enter lava and drown?** Yes. Its centre's nearest tile decides it, and drowning writes nothing. Witnessed: shoved into (2,8) at t317, and into (0,7) on the boot-(4,4) lines.
- **Can its death tile be off the corridor's choke cells?** Yes. Its straight-line pursuit follows a player who stands on the corridor's east edge (x ≈ 77) out of the pin, up into r2c2's open cells. Killed there, its lava lands on (2,3), (3,3), (3,4), (4,4), (3,5) or (2,4), none of them a cut vertex of the passage. Witnessed as GAME YES.
- **Pursuit and hitsMax:** `runRange 80`, straight line, no pathing; it stops only out of range. `hitsMax 1`.

## 2. The model search (production engine, closed loop)

The tool is `tools/kb.mjs`. It drives `createRunForStaging` (`levelRun`) tick by tick; there is no hand stepper. A line is a step program: drive to a pixel, hold keys, wait until a Bulb/player condition, strike, or equip. The model's contact count is `playerHits` (lava included, source `lava`) plus a non-zero drown timer.

**Starts.**
- `prefix: route`: the L74 witness's `solve/route` Darkshield line (236 t from the r8c18 arrival; the route's Sword kills both LavaRunners). It is replayed under `route` or under `route-noshield`. With the Shield removed, the prefix replays identically (end (56.61,39.40), both LavaRunners dead, 0 shield bumps), so the shield played no part in it.
- `boot (64,64)`: a staged boot; the player lands on (72,72) = tile (4,4) inside r2c2. The r2c2 LavaRunner is alive at its spawn and the Bulb at (3,7). Armed holdings strike the LavaRunner first with their own arm. `boot (64,48)` (player on (4,3)) is used for sword1-noshield, whose two-hit LavaRunner kill is clean only from there (2 of 175 strike variants, `search/…boot64-48`).
- **Slot trap:** every tape's equips use the fresh page's slot array (`inventorySlotsFor(staging.seam.items)`), and the game's `botStatus.inventory_slots`, read at the first poll, matched it wherever it was already filled (`[0,1,2,3]` route, `[1,3]` spear, `[1,2]` wand, `[0,1]` sword; the play loop kept the first poll's array, which was sometimes still empty, recorded as `[]`).

**Families and coverage** (`tools/srch.mjs`; per holdings, tallies in `search/*.srch.log.gz`, `zcat … | tail -1`):

| Family | Space | Holdings | Model clean |
|---|---|---|---|
| (b) **shield shove** into lava | 1 line (walk down column 4 holding left, then west, then the door) from the route prefix and from boot (64,64) | route; shield2, sword, sword1, spear, wand, none, shieldonly, naked | **9 / 10** (only `naked` fails: no shield) |
| (a) **moving lure**, no kill | pull cell P ∈ {(77,88),(77,96),(77,100),(77,104)} × release {Bulb x>69, x>70.5, y<116, y<112} × retreat cell T ∈ the 12 open non-choke cells of r2c2 × wait {0, 40 t, until ≤30 px} = **576** per holdings; then the BFS exit (1,9) | route-noshield; sword-, sword1-, spear-, wand-, none-noshield; naked | route-noshield **15**/576; sword-noshield 7; sword1-noshield 7 (boot 64,48; 0 from 64,64: LavaRunner); spear-noshield 7; wand-, none-noshield and naked **0**: every one stopped by the r2c2 LavaRunner (wand: the model refuses the wand-on-chaser hit) |
| (c) **lure, then kill off the choke** | P × release × T × reach {14, 22, 28} = **576**; then the BFS exit around the lava tile the kill wrote | sword-, sword1-, spear-noshield | 108, 106, 72 |
| (d) **wand knockback** (shoot the climbing Bulb, pass during its 30-tick i-frames) | 3 timings | route-noshield | **model refuses** (`wandShotChaserBodies` OFF): game only |
| (d) **Fire knockback** | 2 timings | route-noshield | model NO (hit at t126/t132) |

The CHOKE set is the corridor's cut vertices: (4,5), (4,6), (4,7), (3,7), (2,7), (1,7), (1,8). It and the open cells come from the L74 report's grid (`Dungeon7/3.oel`; Igneous only, crumble cells excluded).

## 3. Game

`tools/kb.mjs --play`: one fresh page per tape, 2 pages per tape, `seedling_bot_ap_p4h`, box lock taken. Rows: `game/play1.log`, `game/play2.log`; per page `game/<tape>.game{1,2}.json` (contacts, 2-tick samples of the player and the Bulb, the drained ticks).

| Tape | Family / holdings | Ticks | GAME (2 pages, identical) | Bulb |
|---|---|---|---|---|
| `b-bulldoze-w.route-prefix` | (b) route | 365 | **YES**: L75 (72,24), 0 hits, 0 contacts | `X` (drowned) at (35.8,131.7) = (2,8), t326–327 |
| `b-bulldoze-w.b44.{route,sword,sword1,spear,wand,none,shieldonly}` | (b) | 89 | **YES** ×7 | `X` at (14.9,119.0) = (0,7) |
| `b-bulldoze-w.b44.shield2` | (b) Dark Shield | 89 | **YES** | killed by the second dark bump on (1,7) after the player passed; last seen (24.2,120.1) at t87 |
| `b-bulldoze-w.b44.naked` | (b) no shield | 714 | **NO**: first contact t33 at (67,109), 2 hits, ends in L74 | alive |
| `a.sword-noshield.p100Xg70.5.T13.W40.n0`, `…p104Xg69.T23.W0.n30` | (a) | 363, 355 | **YES** ×2 | alive at (54,90) = (3,5) |
| `c.sword-noshield.p104Xg69.T33.r22` / `.r28`, `…p100Xg70.5.T34.r14`, `…p104Xg69.T13.r22` | (c) | 380 / 360 / 359 / 474 | **YES** ×4 | lava on (3,4), (4,4), (3,5), (2,3) |
| `a.sword1-noshield.p100Xg70.5.T13.W40.n0`, `…p100Yl116.T23.W0.n30` | (a) | 448, 449 | **YES** ×2 | alive (54,90) |
| `c.sword1-noshield.p100Xg70.5.T32.r28`, `…p104Xg70.5.T13.r22` / `.r28` | (c) | 533 / 542 / 525 | **YES** ×3 | lava off the choke |
| `a.spear-noshield.p100Xg70.5.T13.W40.n0`, `…p104Xg69.T23.W0.n30` | (a) | 363, 355 | **YES** ×2 | alive (54,90) |
| `c.spear-noshield.p100Xg70.5.T13.r28`, `…T32.r22`, `…p104Xg69.T13.r22` | (c) | 444 / 465 / 474 | **YES** ×3 | lava off the choke |
| `a.route-noshield.p100Xg70.5.T13.W40.n0`, `…p104Xg70.5.T13.W40.n0` | (a) **no item after the prefix** | 615 | **YES** ×2 | alive (54,90) |
| `w1a` / `w1b` / `w1c.wand-pass.route-noshield` | (d) wand, model refuses | 521–537 | **NO** ×3: first contact t376 / t363 / t364 (Bulb, player at (71,125) / (76,103) / (76,102)) | alive |
| `f1` / `f2.fire.route-noshield` | (d) Fire | 553 / 581 | **NO** ×2: first contact t393 at (66,125) / t413 at (77,125), the Bulb | alive |

Every model-clean tape that was played was GAME YES, with the Bulb at the model's position.

## 4. Verdict

`r2c2 → r8c1` without the Dark Suit is **GAME YES** for every holdings that holds an AP arm, with or without Shield ×1. The Bulb itself needs **nothing**. A moving lure frees it with no item (`a.route-noshield.*`): stand on the corridor's east edge until it unpins, retreat to an open cell of r2c2, wait, and walk out ahead of it (0.8 vs 0.65 px/tick). Shield ×1 also frees it by shoving it into the natural lava, and an arm can kill it off the choke.

**The condition is general, not a one-room accident.** It follows from class data plus the grid:
- the Bulb's straight-line pursuit (`Bob.as:55-76`) leaves a pinned body free to follow a player who stands where the pursuit vector clears the wall corner;
- the body is slower than the player (0.65 < 0.8, `Player.as:73`);
- the player's side has open, non-cut cells within reach to park it in;
- the corridor has natural lava beside its cut cells ((2,8) and (0,7)) for a shove.

What is left on this row is the **r2c2 LavaRunner** (walk 1.5, `hitsMax 2`, swims lava, `LavaRunner.as:17-18,38-41`). That is exactly the `Or(arms)` term Rule K stamps. The holdings it stops (no arm) are the ones the row already refuses.

## 5. Sketch: extend P2's lure classifier (`bottleneckEngineLure`, `k-b-prime-d.patch`). Not wired.

P2 runs only **standing** lures (the player still for 600 ticks) and classifies drown / killed / reach / other-hit / pin. A side is FREE if some lure drowns the body or leaves it off every cut vertex. Standing lures pin the Bulb in L74's corridor, which is why P2 gated it. Add two lure kinds. Both are engine runs (`createRunForStaging`), and all their parameters come from class data and the analyzer grid:

1. **Moving lure (no item).** For a resting cut cell q, a side X, and each player cell P in X within `runRange` of q (`Bob.runRange`):
   - stand on P until the body leaves q (the engine says when);
   - walk the open-graph path to a retreat cell T in X that is not a cut vertex;
   - then walk X's exit path through q's passage (the BFS over the open, unconditioned cells, as `srch.mjs` does).

   X is FREE, with condition `True`, if some (P, T, wait) run reaches the far side with 0 player hits. It needs the class's `moveSpeed` to be below the player's walk speed, or the exit run fails by itself; the engine decides. Cost: about |P|×|T|×4 runs per side (L74: 576 runs, about 8 s).
2. **Shove lure (Shield ×1).** Walk from X into q holding the direction that faces the body, with the side shield (`Player.shieldBump`, already in `levelRun`'s `shieldBumpNow`). X is FREE under `Has('Progressive Shield', 1)` if the body ends on a tile it dies in (`ENEMY_CLASSES[tag].terrain`, `Enemy.as:69-89`) or off every cut vertex, and the player reaches the far side clean.
3. (Optional) **Kill off the choke**: after a moving lure, strike on T. The condition is the kill arm, and the death tile lands on T. It is never needed where (1) already frees the side.

The classifier takes the **weakest** condition among the kinds that free X: `True` beats `Has(Shield,1)` beats the arm. A side with no freeing lure keeps P2's `allOf(arm, deathTile condition)`. For L74, both sides of the corridor come out FREE (the r8c1 side by drowning, as P2 already found; the r2c2 side by (1)). So **K-b′ + D stamps nothing at L74**, and `r2c2 -> r8c1` keeps `Or(arms)` from Rule K. P2's other K-b′ catches (L40 ×4, L54, L98; `rules-bulb-gate-witness` § c) would need the same moving-lure pass before any stamp. Under scope (i) (bodies with `dropDeath` only), L74 was the only one, so P2 as scoped would change no row.

**Consequence for step 195.** The survey's refusal (`no walkable tile path … (4,6) to (1,8)`) is the planner predicting the Bulb's death lava on (3,7) after a corridor kill. The game passes this leg with the route's own holdings (`b-bulldoze-w.route-prefix`, and `a.route-noshield.*` with no item). The refusal is a **solver/planner** gap (it does not plan a lure or a shove), not a rule that is too loose.

## Reproduce

```
git checkout claude/l74-bulb-death-control-o84qlg && bash scripts/cloud/session_bootstrap.sh --seedling
E=CC/docs/cloud-reports/rules-bulb-knockback-witness-evidence
node $E/tools/kb.mjs --model=$E/model --lines=$E/tools/lines-bulldoze.json        # family (b), every holdings
node $E/tools/kb.mjs --model=$E/model --lines=$E/tools/lines-wand-fire.json       # family (d) (wand tail is blind: game only)
node $E/tools/srch.mjs --fam=all --hold=sword-noshield --out=<dir>               # (a) + (c); --boot=64,48 --lr=24,4 for sword1-noshield
node $E/tools/srch.mjs --fam=a --hold=route-noshield --out=<dir>                 # (a) with no item, from the route prefix
node $E/tools/kb.mjs --play=$E/model --tapes=<name,…> --repeat=2                 # GAME (box lock; dev server on 8000)
```

`tools/ref-bulb.mjs` and `tools/ref-l74.mjs` are the two earlier slices' tools, copied for reference. `staging/` holds the step-195 boot and the route's Darkshield prefix tape.

## Deliver

- Report: `CC/docs/cloud-reports/cloud-report-rules-bulb-knockback-witness.md`. Evidence: `CC/docs/cloud-reports/rules-bulb-knockback-witness-evidence/` (`tools/`, `staging/`, `model/` tapes + model logs, `search/` tallies, `game/` rows and per-page JSON).
- **Answer:**
  - The player controls the Bulb's fate: a shield shove drowns it in the natural lava (no lava written), a moving lure parks it alive in r2c2, or an arm kills it on an open cell.
  - `r2c2 -> r8c1` without the suit is GAME YES for every armed holdings, with or without Shield ×1. This **overturns** the earlier exit-leg NO for the route holdings.
  - Build word: **LEAVE** for every holdings. Do not build P2's L74 gate; extend the lure classifier first (§5).
- UNWITNESSED: wand-noshield's full leg (the model refuses wand-on-chaser; the Bulb part is item-free).
- Nothing changed in rules, presets, atlas, tables, solver, `levelRun`, `CONTACT_FIDELITY` or submodule pointers. No CI was dispatched. The unfiltered vitest was not run (no test file was touched).
