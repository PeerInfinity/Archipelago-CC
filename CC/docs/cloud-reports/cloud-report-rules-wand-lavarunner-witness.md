# Cloud report: rules-wand-lavarunner-witness

**Question:** does the Wand on its own get a player past a LavaRunner? Rule K charges a chaser leash cut with
`Or(Has('Progressive Shield', 2), HasAny('Progressive Sword', 'Ghost Spear', 'Wand'))`.

- **Base:** `dfcee4a2eb2e05e97e78994fe5faee8c55041caa` (origin/main at slice start).
- **Game page:** `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'` (`frontend/modules/seedlingDemo/watchWasm.js:162`).
- **Runs:** every game run used a fresh page per tape, with the slot array from that page's `inventorySlotsFor`.
- **Evidence:** `CC/docs/cloud-reports/rules-wand-lavarunner-witness-evidence/`, cited below as `E/`.
- **Scope:** report only. No rule, preset, atlas, table, solver or `CONTACT_FIDELITY` change was made.

## Lead

**L74 r2c2 → r8c1 (onward to L75) with Wand only: GAME YES. No LOOSER finding.**

- **Result:** 5 distinct Wand-only lines, each on 2 fresh p4h pages, all reach L75 (72,24) with 0 hits and 0 contact ticks.
- **Control:** the same inputs with no Wand are GAME NO on 2 pages (Bulb contact at t90).

**But the Wand does not do what Rule K's rationale assumes.** It does not kill or repel the LavaRunner.

- The LavaRunner pins itself on a wall corner.
- One wand shot puts the **Bulb** into its 30-tick harmless window (`Enemy.as:211-221`), and the player walks past it.
- In two of the five lines the LavaRunner is never hit at all.

So the Wand disjunct is honest at L74 r2c2, but for a reason that depends on the geometry. Elsewhere it is **UNWITNESSED**:

- No Wand-only **kill** of a LavaRunner was found in game or model, in any geometry tried.
- 0 clean out of more than 19,000 model lines and 39 game lines.
- The best result was 3 landed hits of the 4 needed.

## Answer table

| # | Question | Verdict | Run ids / tapes (`E/`) | Ticks | Hits | Source |
|---|---|---|---|---|---|---|
| §2 | L74 r2c2 → L75, Wand + Fire, no Shield, no Dark Suit, opening shot on LR | **GAME YES** ×2 pages | `l74/p.wand-noshield.w0.y100.b10-26.x66.{tape,game1,game2}.json` | 141 | 0 / 0 contact ticks; LR hit t10 (h0.5) | `Enemy.as:141-181,211-221` |
| §2 | same, column x72 | **GAME YES** ×2 | `l74/p.wand-noshield.w0.y100.b10-26.x72.*` | 146 | 0 / 0; LR hit t11 | ″ |
| §2 | same, no opening shot (LR never hit) | **GAME YES** ×2 | `l74/p.wand-noshield.noopen.w0.y100.b10-26.x72.*` | 142 | 0 / 0; LR never hit | ″ |
| §2 | **Wand alone** (slots `[2]`, no Fire), no opening shot | **GAME YES** ×2 | `l74/p.wandonly.noopen.w0.y96.b10-26.x66.*` | 153 | 0 / 0; LR never hit | ″ |
| §2 | Wand alone, opening shot | **GAME YES** ×2 | `l74/p.wandonly.w0.y100.b10-26.x66.*` | 141 | 0 / 0; LR hit t11 | ″ |
| §2 ctl | same inputs as the row above, **no Wand** | **GAME NO** ×2 | `l74/ctl.naked.p.noopen.y96.x66.*` | contact t90 at (66,109), Bulb | hits 2 | `Bulb`/`Enemy.hitPlayer` |
| §2 | L74 open-room **kill** of the r2c2 LR (Wand, Wand + Fire) | **UNWITNESSED** (no kill found) | game: `game-a/` (9 lines), `search/b2/` (30 lines); model: `search/logs/lure-{a,k,f}.log.gz` | all contacted by t96 | ≤3 landed of 4 | `WandShot.as:24,29,53-58`; `Enemy.as:24,141-181` |
| §3 | census of Rule K Wand-admitting rows on LavaRunner levels | 164 rows, 8 levels, 22 LavaRunners (table below) | `census/census.txt`, `census/atlas-k-{on,off}.json` | – | – | producer `stampChaserGuards` |
| §4 | L74 r8c18 → r2c2 (inbound) | **UNWITNESSED** | `l74in/`, `search/logs/lure-i-*.log.gz` | – | contact (LR@208,96, t71) | – |
| §4 | L74 r1c7 → r2c2 (route's row in) | **UNWITNESSED** | `search/logs/lure-r-*.log.gz` (648 model lines) | – | lava / LR@24,56 | – |
| §4 | L75 (route's next level) | **UNWITNESSED** | – (production solver refuses even with route holdings: lavachain@96,32) | – | – | – |
| §4 | kill search, L72 ×2, L74, L77, L78, L80 LavaRunners | **UNWITNESSED** (0 clean; see §4) | `search/kill/`, `search/logs/kt-*.log.gz` | – | 0–1 landed | – |
| §5 | does the census need re-pricing? | **not shown either way**: L74 r2c2 is honest; nothing else is witnessed YES or NO | – | – | – | – |

No row is GAME NO, so there is no LOOSER defect to report. The §5 sketch is offered as conditional guidance only.

## §1 Mechanics from the source

| Fact | Value | Source |
|---|---|---|
| WandShot knockback force | 3 | `vendor/seedling/src/Projectiles/WandShot.as:24` |
| WandShot damage | 0.5 (Fire Wand: 1) | `WandShot.as:29`, `:53-58` |
| Shot travel | 3 px/tick (`wandSpeed 3`), life gives ≈48 px (3 tiles) | `Player.as:167`; `WandShot.as:66` |
| Shot hits | the first `Enemy` it overlaps (3×3 box), via `Enemy.hit(force, point, damage, "Wand")` | `WandShot.as:112-124` |
| Spawn | player x ± 16 (`sprWand.width`), along `direction`; fires at `wandEnd`, which the game shows to be 7 ticks after the press | `Player.as:994-1001,1056-1059` |
| Press cadence | ≥ 8 ticks (`if (!wanding)`) | `Player.as:1593-1601` |
| Shot direction | the facing at `wandEnd`, which comes from the previous tick's velocity. The player can move while wanding, so a retreat during the animation fires backwards | `Player.as:1620-1645` |
| Enemy.hit | gated on `hitsTimer<=0`. It adds `hits += d` and sets `hitsTimer = 30`. At `hits>=hitsMax` the enemy dies; otherwise it takes `knockback(f,p)` | `Enemy.as:24,141-181,247-255` |
| Harmless window | `hitPlayer` only acts while `hitsTimer<=0`, so a non-killing hit makes the enemy harmless for **30 ticks** | `Enemy.as:211-221` |
| Kill explosion | a wand kill spawns `Explosion(..., max(w,h), 1)`. Its radius is int(12×0.65)=7 px, and it hits the **player** within 7 px | `Enemy.as:204-205`; `Explosion.as:19,40,56-60` |
| LavaRunner | extends Bob; `hitsMax 2`; `normalSpeed 1.5`, `swimSpeed 1`; `dieInLava=false`; 12×12; solids include `Enemy` and `LavaBoss`; swims tiles 1/17 | `Enemies/LavaRunner.as:17,18,39,41,43,84-93` |
| Pursuit | Bob: `runRange 80`, straight-line sign-step chase with no pathing, so it **pins on wall corners** | `Enemies/Bob.as:21,55-76` |

**What follows from these:**

- **Shots to kill.** A LavaRunner takes 2 / 0.5 = **4 Wand hits**, or **2** with Fire Wand. The route holds plain Wand + Fire (the separate "Fire Wand Fusion" item is what makes damage 1).
- **Time to kill.** The 30-tick i-frames set a floor of ≥ 90 ticks between the first and the fourth landed hit.
- **Does knockback keep it off the player?** Mostly no:
  - On the game, the LavaRunner's effective land speed is ≈1.15–1.25 px/t, at least the player's ≈1.17 per axis.
  - Force 3 knockback sets it back only a few px.
  - Per 30-tick window it closes ≈12–21 px on a player who keeps a firing line.
  - The 30-tick harmless window after each hit is the only protection. It ends before the next hit can land, unless the player stands still and shoots, and standing still lets the LavaRunner close.
- **The kill itself can hurt.** The final hit also detonates a 7 px explosion that hits the player.

## §2 L74 r2c2 → L75

**Staging:**

- **Boot:** the route's step-195 boot (`E/staging/survey-step-195-boot.json`, from the l74-darkshield witness), at r2c2 (64,64).
- **Holdings:** replaced with `wand-noshield` (Wand + Fire) or `wandonly` (Wand), with no Shield, no Dark Suit and no Sword.
- **Equip:** the Wand at t0, from the fresh page's slot array.

**The mechanism.** It is the same on all 5 GAME YES lines (traces: `node E/tools/show.mjs <game.json>`, `python3 E/tools/summ.py`):

1. The player walks down column 4/4.5 (x66 or x72).
2. The r2c2 LavaRunner's straight-line pursuit pins it on the corner of the (3,6) wall at ≈(67,90), then (54,89).
3. One wand shot hits the Bulb (Bulb `hits 0.5`, `hitsTimer 30`) at about t75–83.
4. The player passes the Bulb during its harmless window: row 7 west, then (1,8), then the door.
5. The Bulb (speed 0.65) trails behind, and in the corridor it blocks the LavaRunner.

The opening shot at the LavaRunner (t10–11 in three of the lines) is not needed: the two `noopen` lines never hit it.

**The control fails.** The same inputs with no Wand (`ctl.naked`) are GAME NO on both pages: the Bulb meets the player at (66,109) at t90.

**Open-room kill attempts.** These are the shape Rule K's rationale has in mind, a duel at r2c2. All failed:

| Where | Lines | Result |
|---|---|---|
| Game, grid A | 9 | contact |
| Game, b2 | 30 | contact |
| Model with the wand-on-chaser hook, family a (lure + auto-wand) | 13,824 | contact by t96 |
| Model, family k (kite) | 3,072 | contact |
| Model, family f (flee) | 576 | contact |

No line landed more than 3 hits.

**Model pass family p** (the mechanism above): 48/1,800 clean for wand-noshield and 48/1,800 clean for wandonly. 13 of these use an opening shot and 36 do not. The game rows above were drawn from these.

**Model hook check.** The hook (`E/tools/wand-hit-hooks.mjs`) adds `Enemy.hit` on chasers, which levelRun refuses today. On `b2.down.up.p28` it was checked against the game: the same positions, the same hit tick, and contact within ±1 tick.

## §3 Census

**How it was derived:**

- Built from the producer (`make-seedling-playthrough-rules.mjs`, `buildPlaythroughAtlas` → `stampChaserGuards`) twice: once as is, and once with `stampChaserGuards` stubbed to stamp nothing (`E/tools/k-off-hooks.mjs`, loader hook, `K_OFF=1`).
- `E/tools/census-dump.mjs` dumps both atlases.
- `E/tools/census-table.py` keeps every internal-exit row in a guarded level whose rule carries the arm `Or(Shield×2, Sword, Ghost Spear, Wand)` (shown as ARM).

**Findings:**

- **Guards.** There are 22 guards, all `lavarunner` with hitsMax 2: L72 ×3, L73 ×1, L74 ×2, L75 ×2, L77 ×2, L78 ×5, L80 ×4, L99 ×3. No other chaser class is guarded.
- **Rows.** 164 rows carry the arm, and all 164 differ from the K-off build, so each one is Rule K's doing.
- **Presets.** Both `seedling_playthrough_maze/AP_1` and `seedling_er/AP_1` rules files carry the same count (342) of K-shaped rule nodes.

| Level | LavaRunners (spawn) | Rows | Rule shapes (count) | Route uses it Wand-only? | GAME |
|---|---|---|---|---|---|
| 72 | @80,216 @136,88 @216,240 | 50 | And(Dark Suit, ARM) 37 · ARM 12 · Or(Dark Suit, ARM…) 1 | no (Sword held) | UNWITNESSED |
| 73 | @32,24 | 13 | ARM 8 · And(Dark Suit, ARM) 3 · 2 Or-forms | no | UNWITNESSED |
| 74 | @24,56 @208,96 | 9 | And(Dark Suit, ARM) 5 · ARM 4 | no | **r2c2→r8c1 GAME YES** (§2); r8c18→r2c2 and r1c7→r2c2 UNWITNESSED |
| 75 | @8,112 @104,64 | 16 | And(Dark Suit, ARM) 9 · ARM 7 | no | UNWITNESSED (solver refuses on lavachain) |
| 77 | @80,272 @112,256 | 6 | Or(And(DS,ARM), And(Or(DS,Spear),ARM)) 3 · And(DS,ARM) 2 · ARM 1 | no | UNWITNESSED |
| 78 | @192,144 @144,72 @96,32 @56,120 @112,136 | 58 | And(DS,ARM) 21 · And(ARM, Or(DS,Spear)) 18 · Or-forms 12 · ARM 7 | no | UNWITNESSED |
| 80 | @80,32 @0,96 @120,208 @0,144 | 6 | And(DS,ARM) 4 · ARM 1 · Or(DS, ARM…) 1 | no | UNWITNESSED |
| 99 | @192,64 @160,32 @176,64 | 6 | ARM 5 · Or(ARM…, DS) 1 | no | UNWITNESSED |

The per-row pairs are in `E/census/census.txt`. The L74 pairs are r1c7→{r2c11, r2c2, r8c1}, r2c11→{r2c2, r8c1, r8c18}, r2c2→{r8c1, r8c18} and r8c1→r8c18.

**Route column.** The derive-only route (l74-darkshield evidence, `staging/survey-derive-only.out.txt`, legs 11.5 and 12.1) lists Progressive Sword among the items held from its early legs. So **no route crossing depends on the Wand disjunct**: the Wand-only question matters only for other fills, which the rules admit.

## §4 Samples

The brief asked for up to 4 more distinct geometries taped on the game. **None reached a game tape**, because no model line passed to hand to the game.

| Sample | What was tried | Outcome |
|---|---|---|
| L74 r8c18 → r2c2 (inbound, LR@208,96) | production solver; 400 waypoint lines (model + hook); the route's own inputs re-staged under Wand-only | solver refuses (chaser danger). 0/400: the LR meets the player in the row-7 strip at t71. The retape makes contact |
| L74 r1c7 → r2c2 (the route's row in, over the crumble chain) | 324 lines × {wandonly, naked}: three crumble paths, then the §2 exit | 0 clean: most land in lava, because the crumble timing is not modelled by the staged boot. 24–48 lines meet LR@24,56 at t57–58 |
| L75 rows r0c4→r3c3→r11c3→r13c3 | production solver, Wand-only and route holdings | refuses even with route holdings (lavachain@96,32 in the danger map). Nothing to tape |
| Kill search per LavaRunner (`E/tools/killtest.mjs`): L72@136,88, L72@80,216, L74@208,96, L77@80,272, L78@144,72, L80@0,144 | 576 lines each: boots on open cells 40–72 px from the spawn (crumble tile 31 excluded), a wand-timing grid × 4/8 flee directions | **0 clean for every body.** The landed-hit histogram is all 0 except L74@208,96 (97 lines with 1 hit) |

**A correction made during the slice.** The first L72@136,88 run reported 192 "kill-clean" lines with 0 landed hits.

- **Cause:** those boots sat beside the L73 door. The player left the level in 24–31 ticks, and the verdict counted a LavaRunner it could no longer find as killed.
- **Fix:** `killOnly` now requires a recorded wand kill.
- **Re-run:** 0/576 (`search/logs/kt-72-136,88.fixed.log.gz`). The false tapes were discarded.

**Weight of these samples.** They are **not** GAME NO. A model search that finds nothing is not a game refusal, and the brief's bar for GAME NO (≥ 4 distinct game lines with contacts, plus the source reason) was met only for the open-room **kill** at L74 r2c2 (39 game lines). That kill is not needed for the row, because the pass works.

## §5 What makes the Wand sufficient, and the model gap

**What made it sufficient at L74 r2c2:**

1. The LavaRunner's pursuit has no pathing (`Bob.as:55-76`), so a wall corner between it and the player's lane pins it.
2. The only other chaser on the lane (the Bulb) can be shot once into its 30-tick harmless window (`Enemy.as:211-221`) and passed, because a corridor is narrower than the Bulb's detour.

Neither step kills anything, and neither depends on Wand damage. **Any** item that lands one `Enemy.hit` on the Bulb would do. Rule K's own rationale ("a kill arm cuts the leash") does not describe this pass.

**The model gap is a SOLVER gap only.**

- `CONTACT_FIDELITY.wandShotChaserBodies` is now true, so a WandShot stops on a chaser's body.
- levelRun then **refuses** the event (`applyWandShotToBoss`, `frontend/modules/seedlingDemo/levelRun.js` ≈10965-10999, "not a BossTotem") instead of applying `Enemy.hit`.
- So the production solver cannot author the §2 pass, and it refuses every Wand-only chaser crossing. That is the reason §4 had no model lines to promote.
- `E/tools/wand-hit-hooks.mjs` is a test-only stand-in for the missing branch. It applies `hits += d`, `hitsTimer 30`, knockback and the kill. It omits the kill explosion, which the tools check as ≤ 7 px.
- It matched the game on the trace it was checked against. It is **not** wired, and it is not proposed as the fix.

**Re-pricing sketch, conditional, NOT wired.** It applies only if a later witness turns any census row GAME NO. All quantities come from the enemy class and the map, with no level literals.

- **Kill arm:** an arm `w` admits a chaser `c` only when it can kill `c` before contact.
  - `n = ceil(c.hitsMax / dmg(w))` hits, spaced by `c.hitsTimerMax`.
  - Price the duel as `(n − 1) × hitsTimerMax` ticks of standoff.
  - Require a kite lane on the delivered grid at least `(n − 1) × hitsTimerMax × max(0, speed(c) − speed(player)) + reach(w)` long, plus the explosion radius `int(0.65 × max(w,h))` for a wand kill.
  - For a LavaRunner and plain Wand: n = 4 and ≥ 90 ticks with no speed margin. This needs a kite lane the census levels do not obviously have, so the Wand would drop out of the kill arm. With Fire Wand: n = 2 and 30 ticks, which is much closer.
- **Pass arm (separate):** `Has(any i-frame-inducing weapon)` for a cut whose blocker is a **non-chasing-geometry** body: a body that the leash's own straight-line pursuit pins on a wall corner, given the grid and the body's spawn.
  - L74 r2c2 is an instance. A corner-pin classifier over `playthroughGridFor` would derive it.
- **Do nothing (the honest current default):** keep K as is. Today's census has one GAME YES and no GAME NO.

## Reproduce

```bash
# census (K-on vs K-off build)
node E/tools/census-dump.mjs E/census/atlas-k-on.json
K_OFF=1 node --import ./E/tools/k-off-register.mjs E/tools/census-dump.mjs E/census/atlas-k-off.json
python3 E/tools/census-table.py E/census
# play an L74 tape on fresh p4h pages (dev server up; takes the box lock)
node E/tools/wl.mjs --play=E/l74 --tapes=p.wandonly.noopen.w0.y96.b10-26.x66 --repeat=2 --goal=75
# model searches (wand-on-chaser hook)
WAND_CHASER_HIT=1 node --import ./E/tools/wand-hit-register.mjs E/tools/lure.mjs --fam=p --hold=wandonly --out=<dir>
WAND_CHASER_HIT=1 node --import ./E/tools/wand-hit-register.mjs E/tools/killtest.mjs --bodies=74:208,96 --hold=wandonly --out=<dir>
```

**Notes:**

- The earlier reports (bulb-knockback, l74-darkshield) were read from a read-only clone of the public history repository. Nothing was pushed there.
- No CI dispatch was made.
- No vitest was run.
