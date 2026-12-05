# Seedling fidelity WANDCHASERHIT (wave 74): `wandShotChaserHit`

Session `seedling-fidelity-wandchaserhit` (planner `seedling-fidelity-planning-32`, wave 74).
⚖ GO: Robert, 2026-12-05T20:59:51.151Z (*"Wand-vs-chaser model half (Recommended)"*), and the launch GO.

| | |
|---|---|
| start (base) | `e2c3fc08808f08ab65389b285edefab667068214` (W69 DEADFRAME2 re-merged onto main `176ef1c2ae`) |
| head | this report's commit (the last); the last CODE head is `3ba41309` (§ CI) |
| harness branch | `claude/wandshot-chaser-hit-6gtvdw` (local `seedling-fidelity-wandchaserhit`) |
| verdict | **PASS**: one key, default OFF, byte-identical OFF. ON, every witness matches the game at every sampled tick, and rules-15's L74 r2c2 → L75 pass runs hitless on the model |

## The one thing to know first

**ON, the model can now play rules-15's §2 pass: L74 r2c2 → L75 with the Wand alone and 0 hits.** All 5 lines match the
game on 2 pages each. What makes it pass is the **Bulb's** 30-tick harmless window, not any LavaRunner kill. The chaser
contact gate already read `hitsTimer` (`chaserContactNow` → `enemyHitPlayerFires`), so a hit that lands opens the
window with no further work.

**The solver does not author this pass yet.** Teaching it to time a shot at the Bulb is hammer's half (§ For hammer).
A Wand **kill** is modelled only for the Bulb, whose `startDeath` is empty. A Wand kill of any other class
(Bob, BobSoldier, Flyer, Jellyfish, LavaRunner, Puncher) stays **refused by name**: its `dieEffects("Wand")` Explosion
is not placed.

## Counts at the head

| | base | head |
|---|---|---|
| `CONTACT_FIDELITY` keys | 160 | **161** |
| ON by default | 128 | **128** |
| last key | `blockPressesFallRockButtonSameFrame` | **`wandShotChaserHit`** (OFF) |
| `SOLVER_ENV_NAMES` | 276 | **277** (`SEEDLING_WAND_SHOT_CHASER_HIT`, sorted, unique) |

## D1: the witnesses, the census, the map

### The game (AS3, read)

- `WandShot.update` (`WandShot.as:82-110`) runs `moveX(v.x)` then `moveY(v.y)` against `solids` = [`"Solid"`, `"Enemy"`]
  (`:69`). The first blocker goes to `checkEntity` (`:112-124`). For an `Enemy`, that calls
  `hit(force 3, new Point(x, y), damage, "Wand")`: the **shot's** own point after its stopped move, with damage 0.5
  (1 for the Fire Wand Fusion, `:53-58`). Then `play("die")`, which is **outside** both arms: the shot is spent whatever
  the body does.
- `Enemy.hit` (`Enemy.as:141-181`) is gated on `(hitsTimer <= 0 || hitByDarkStuff) && !Game.freezeObjects && canHit`,
  then `hits < hitsMax`. It does `hits += d` and `hitsTimer = 30`. At `hitsMax` it calls `startDeath(t)`; otherwise
  `knockback(f, p)`, which is `v += f·(cos a, sin a)` with `a = atan2(y − p.y, x − p.x)`, gated on
  `p && !destroy && currentAnim != "die"` (`:247-255`).
- `hitPlayer` acts only while `hitsTimer <= 0` (`:211-221`): **the harmless window**.
- `startDeath`:
  - `Bulb.startDeath` is **empty** (`Bulb.as:65-68`). Its next update sees `hits >= hitsMax` and plays "drop"; "drop"
    ends in a lava tile and "die"; "die" ends in `FP.world.remove`.
  - `Bob`, `Jellyfish` and `Puncher` play "die" and call `dieEffects(t)`; `BobSoldier`, through `Enemy.startDeath`,
    sets `destroy` and calls `dieEffects(t)`.
  - For "Wand", `dieEffects` adds `Explosion(x, y, ["Player", "Enemy"], max(width, height), 1)` (`Enemy.as:204-205`).
- `Explosion` (`Projectiles/Explosion.as`): `sprExplosion.angle = Rng.cos() * 360` (`:39`). That draw is **cosmetic**:
  only the sprite reads it, and split runs keep it off the gameplay stream. But `added()` hits the **player**
  (force 4, damage 1) and **every Enemy** (force 4, damage 1, `t = ""`) within `int(0.65·max(w, h))` px. Those hits
  are gameplay, and this run does not place them (§ The kill).

### The witnesses (p4h, a fresh page per tape, two pages each, the slot array from `inventorySlotsFor`)

**How they are compared.** A game sample matches when some model tick within one of its label carries the same `hits`
and `hitsTimer` and lies within **0.15 px**. The player row must match within **0.02 px** at the label.

Two measured facts about the game's sampler explain the ±1:
- the game's body rows lead its player row by one tick (measured OFF, before any hit: model t8 LavaRunner
  (39.9, 65.1) = game t7);
- the sampler skips and repeats labels (labels 0,1,3,5,…,13,14,15,…; the two pages label the same frame differently).

The fixtures are `frontend/modules/seedlingDemo/fixtures/wandchaserhit-witness/*.json`: the tape, both pages' samples,
the provenance and a note. The rows are in `fidelityWandChaserHit.test.js`.

| shape | witness | game (both pages) | model OFF | model ON |
|---|---|---|---|---|
| **(a)** one non-killing hit on the Bulb | `l74-wandonly-x66` (rules-15 `p.wandonly.w0.y100.b10-26.x66`) | Bulb h0.5 at t75, `hitsTimer` 29 → 0, shoved west/north; L75 (72,24), 0 hits | throws at t10 (the LavaRunner, the shipped words) | `t75 bulb@48,112 hit h0.5 ht30`, knockback Δv (−1.7170, −2.4600) from the shot's point; window ends t105; every sample matched; L75, 0 hits |
| **(b)** the opening shot on the LavaRunner | same line, t10 (also `l74-wand-noshield-x66/x72`) | LR h0.5 ht28 at label 11, (41.8, 62.4) | throws at t10 | `t10 lavarunner@24,56 hit h0.5 ht30`, Δv (−2.3574, −1.8555); position (42.23, 65.09) → (41.36, 62.92) at the hit, back in its pursuit by t13; matched |
| **(c)** a shot inside the `hitsTimer` | `lr-iframes-k9/k14/k20` (new) | the second shot dies on the LR; `hits` stays 0.5, `hitsTimer` runs on; 0 hits | throws at t10 | t19/t22/t28: `refused` (`i-frames — hitsTimer 21/18/12 > 0`), no knockback, `spentWithoutDamage` true; matched |
| **(d)** a shot under a ceremony freeze | not reached on a game page | n/a | n/a | **derived from source**: `Enemy.hit`'s gate carries `!Game.freezeObjects`; the run passes `frozen: ceremony !== null` to `enemyHit`, which refuses (`frozen — …`); the shot still dies |
| **(e)** the kill: Bulb (hitsMax 1, two plain shots 30+ ticks apart) | `bulb-kill-left18-right`, `bulb-kill-up14-down` (new) | kill shot t110 / t106; "drop" at label 111, "die" 137, gone 164 (page 2: 163); **no Explosion** in any sample; 0 hits | throws at t10 | `t110 bulb KILL h1`, `chaserKills` `111 bulb@48,112 wand`; drop/die/removal on the game's ticks (removal t164); matched |
| (e) the kill: LavaRunner / any other class | not reached | rules-15: 0 kills in >19,000 model and 39 game lines; this slice: a greedy stand-and-shoot search (20 lines) landed none | n/a | **refused by name** (the Explosion). Unreached on the model too: no model line lands the killing shot |
| **(f)** the §2 pass end to end | all five rules-15 lines | GAME YES on 2 pages each (re-played here for `p.wandonly.w0.y100.b10-26.x66`: GAME YES ×2) | throws at the first chaser hit | L75 (72,24), 0 hits, every sample on both pages matched (82–118 samples a page) |
| control | `l74-control-naked` | Bulb contact, 2 hits | 2 hits | identical to OFF (no shot meets a chaser) |

**The model is not late.** At first sight the model's LavaRunner `hitsTimer` read one above the game's. That gap was
the sampler's body lead (above): with the bodies aligned at label + 1, the hit tick, `hits`, `hitsTimer` and position
are the game's.

### The census (every level of the extract; `bridgedChaserTags()` at the base)

| class | bodies | levels | hitsMax | knockback | death | wand kill ON |
|---|---|---|---|---|---|---|
| Bob | 42 | L4, L5×3, L6×2, L14×6, L16×7, L17×3, L22, L25×2, L40×12, L65, L91×3, L92 | 3 | yes | `startDeath` "die" (25 t) + Explosion | **refused** |
| Puncher | 6 | L12, L26×2, L40×2, L53 | 3 | **no** (empty override) | "die" (31 t) + Explosion | **refused** |
| BobSoldier | 3 | L28, L30, L40 | 3 | yes | `Enemy.startDeath` (destroy) + Explosion | **refused** |
| Jellyfish | 21 | L45, L53×3, L54×3, L60×2, L63×2, L92, L98×3, L100×4, L104, L105 | 3 | yes | "die" (35 t) + Explosion | **refused** |
| LavaRunner | 27 | L71×5, L72×3, L73, L74×2, L75×2, L77×2, L78×5, L80×4, L99×3 | 2 | yes | "die" (19 t) + Explosion | **refused** |
| Bulb | 3 | L73, L74, L77 | 1 | yes | **drop death, no Explosion** (54 t) | **staged** (witnessed) |
| Flyer | 7 | L100, L101×3, L103, L105×2 | 3 | yes (contact-less: `hitPlayer` empty) | "die" (13 t) + Explosion | **refused** |

Every class's **non-killing** hit is staged ON (`enemyHit`, then the knockback where the class has one). A landed hit
on a body that is terrain-destroyed or falling into a pit is refused by name. It is unwitnessed: `Enemy.hit` has no
`destroy` gate.

### The map: readers a wand hit now feeds

| reader | reads | ON |
|---|---|---|
| `chaserContactNow` → `enemyHitPlayerFires` (`levelRun.js` ≈15204) | `hitsTimer`, `dieAnim` | **the harmless window was already modelled** for chaser contact; a wand hit now opens it. This is the §2 mechanism |
| `stepChasersNow` (≈14534) | `v` (the shove decays through the chase), `hitsTimer` (`hitUpdate`, behind `onScreen`), `bulbPhase` | as for the sword |
| chaser forecast (≈9695) | clones `...c, v: {...c.v}` from the live roster, so `hits`, `hitsTimer` and `v` carry in | ⚠ it does **not** step an in-flight WandShot (hammer's, below) |
| `arrowBodiesNow`, the press arm, `strikeIframeLapse`'s `spent` | `hits`, `hitsTimer`, `dying` | the wand's hit is one more writer of the same fields |
| `wandShotBlockerAt` / `chaserRectsNow` (≈5380) | position until `removed` | a dying body stays a stop (the game: in the type list until removed). A second shot meets `hits >= hitsMax` and is spent |
| `assertNoCeremonyBesideLiveChaser` (≈15251) | `hitsTimer > 0`, `dying` | ⚠ a ceremony started within 30 ticks of a wand hit on a chaser now **refuses** (as after a sword hit), unless `ceremonyShove` steps it |
| the Puncher's punch gate (≈14701), `shakeBandMootNow` | `hitsTimer` | as for the sword |

## D2: the key

`wandShotChaserHit` is LAST in `CONTACT_FIDELITY`, default **OFF**. Its doc block in `contactFidelity.js` cites the
witnesses and the source. Env: `SEEDLING_WAND_SHOT_CHASER_HIT=0|1`, added to `SOLVER_ENV_NAMES`.

- **ON** (`levelRun.applyWandShotToBoss` → `applyWandShotToChaser`). A shot that stopped on a bridged chaser (not a
  BossTotem, not behind `noclip || noDamage`) takes `enemyHit(c, {d: event.damage, f: event.force, t: 'Wand', frozen})`.
  - The knockback angle is measured from the **shot's** `(x, y)`, for a class whose `knockback` is not empty and only
    when `!destroy` and not in "die".
  - A Bulb kill goes through `stageChaserKill(c, 'wand', …)`: the drop death, with `chaserKills` `by: 'wand'`.
  - Any other class's kill throws by name: `wandChaserKillStaging(tag)`, a pure export, gives the reason.
  - The event is amended (`chaser`, `landed`, `killed`, `spentWithoutDamage`, `refusedAt`, `hits`, `hitsTimer`), and
    `run.wandChaserHits` (the twin of `wandEnemyBodyHits`) records every meeting.
- **OFF:** the shipped throw, with its words unchanged. `wandChaserHits` stays empty.

**Key-order pins:** 33 test files moved to the new last key: 31 `slice(indexOf(…) + 1)`/`slice(-N)` lists
(`fidelityFreezeSpanUpdates` `slice(-14)` → `-15`, `fidelityNestedRockCeremony` `slice(-13)` → `-14`), the two
wave-filter lists (`fidelityCeremony126`, `fidelityFrozenPress` W39) and `contactFidelity.test.js`'s default row.

**Rows** (`fidelityWandChaserHit.test.js`, fast, 28 rows; `fidelityWandChaserHit.slow.test.js`, 2 rows):
- the key's placement and its env name;
- each of the 10 chaser-meeting witnesses OFF: the shipped throw;
- each witness ON: every game sample on both pages matched, and 0 hits;
- the control, ON = OFF;
- (a)(b) the hit rows, the knockback and the window's end;
- (c) the refused hits;
- (e) the Bulb kill's staging, with the game's phase ticks and no Explosion;
- the §2 lines with the base's last four OFF keys ON (`wandShotTrapBodies`, `freezeFramesStepResponders`,
  `pulserDeadFrameUpdate`, `blockPressesFallRockButtonSameFrame`);
- `noDamage`: ON = OFF;
- the census pin (the Bulb staged; the other six refused, by name);
- slow: every committed tape ON vs OFF, alone and beside the last four.

**Mutants** (each predicted, applied to a copy, then restored; `levelRun.js` was clean against the commit after each):

| mutant | prediction | result |
|---|---|---|
| knockback from the PLAYER's point (the sword's) | every witness with a landed shove reds; the game picks the shot's point | **13 red**: all 10 chaser-meeting witness ON rows, (a)(b), (c), the last-four composition |
| no `hitsTimer` gate (`c.hitsTimer = 0` before `enemyHit`) | the (c) lines land a second hit | **4 red**: the three `lr-iframes-*` ON rows and (c) |
| no kill staging (the Bulb never drops) | the Bulb-kill lines and (e) red | **3 red**: both `bulb-kill-*` ON rows and (e) |

## D3: the ON measurement

- **Byte-inertia OFF:** `git diff --name-only <base> HEAD | grep -aE 'fixtures/|golden|tapes/'` lists only the 11 new
  `fixtures/wandchaserhit-witness/*.json` files.
- **`batch-seedling-acceptance.mjs | md5sum`:** base `391322d681b7aa0229d94b3f6906d024`, head OFF `391322d6…`, head ON
  (`SEEDLING_WAND_SHOT_CHASER_HIT=1`) `391322d6…`. No seed moves.
- **Every committed tape** (322: `fixtures/tapes/*.json` and `fixtures/**/*.tape.json`), OFF vs ON: **0 movers**, both
  alone and beside the last four OFF keys. No committed tape fires a wand shot that meets a chaser; OFF any such shot
  throws.
- **The ON test sweep:** see § The ON test sweep.
- **The hit gate (hitless → hit):** no tape moves, and the acceptance batch does not move. On the witnesses, ON never
  takes a hit that the game does not. The Explosion risk is closed by the refusal: no non-Bulb wand kill is ever
  modelled ON.
- **The keyed ON-arm sweep, named for the planner:** `SEEDLING_WAND_SHOT_CHASER_HIT=1` (or `contact_fidelity=` + `wandShotChaserHit`)
  over the 78 survey legs that hold the Wand in a level with a bridged chaser. They come from
  `seedling-divergence-legs.mjs --presets=seedling_playthrough --carry-route-flags --stage-edge-events` at the base
  (896 legs). Shards = min(10, 78) = **10**. The ids:
  `102,113,124,135,146,157,168,180,182,573–594,599–602,606–608,707–721,730–741,879,882–893`.
  - By level: L12 ×9, L63, L71 ×20, L72 ×2, L73 ×2, L74 ×4, L75 ×2, L77 ×2, L78 ×2, L80 ×4, L98 ×6, L99 ×3, L100 ×2,
    L101 ×7, L103 ×4, L104 ×4, L105 ×4.
  - Whether a leg's route **fires** at a chaser is not counted: that needs the solve. The solver does not aim at
    chasers today (hammer's), so the prediction is: only legs where the walk already threw on a chaser stop move.

## For hammer (the timing half)

- **The env name:** `SEEDLING_WAND_SHOT_CHASER_HIT=1`.
- **What the solver must author for the §2 pass:** a WandShot whose 3×3 box meets the **Bulb** while its `hitsTimer`
  is 0. The press is 7 ticks before the shot leaves (`Player.as:994-1001`), with the facing of the tick before. Then
  the player must pass the Bulb inside the 30-tick window that follows.
  - The geometry (rules-15 §2): column x66 or x72 down to y≈100–106, the shot at the Bulb at ≈(66,118), then row 7
    west to (1,8) and the door.
  - The LavaRunner pins itself on the (3,6) corner with no help.
- **The forecast gap:** the chaser forecast clones live `hits`/`hitsTimer`/`v` but does not step an **in-flight**
  WandShot. A shot fired before a forecast starts lands in the walk and not in the forecast. An arm that plans the shot
  needs either to fire it before the forecast's window opens or to step `stepWandShot` in the forecast.
- **The ceremony refusal:** a pickup within 30 ticks of a wand hit on a chaser refuses
  (`assertNoCeremonyBesideLiveChaser`).
- **A first ON solve to read:** `spearPressGateWait.test.js`'s L63 witness, run with `SPEAR_PRESS_GATE_WAIT` and this
  key both ON, solves (497 ticks, `modelHits {hits: 1}`). OFF it throws on `jellyfish@160,64`. Whether that hit is a
  Jellyfish contact that the wand hit's window should have prevented is not traced.
- **Rows to build on:** `fidelityWandChaserHit.test.js`; `l74-wandonly-x66` and `l74-wandonly-noopen-x66` are the
  Wand-alone tapes (game GAME YES), and `run.wandChaserHits` is the ledger.

## What the brief got wrong (measured)

- **"Fire Wand on a LavaRunner (2 hits)":** the model refuses the Fire Wand Fusion item by name (`weaponForPress`, item
  5; `Inventory.addItemsFromSave` replaces items 1 and 2 with it). So a damage-1 shot is not reachable on this run,
  and modelling it is a weapon slice, not this key. A **plain** Wand kills the **Bulb** (hitsMax 1) in two shots, and
  that kill is what this slice witnessed and staged.
- **"`applyWandShotToBoss` (≈`levelRun.js:10970`)":** it was at 10970 at the base, as stated.
- **The model's `hitsTimer` looked one tick late:** that was the game sampler's body lead, not the model (§ The
  witnesses).

## Residue (named, interim)

- A Wand **kill** of Bob, BobSoldier, Flyer, Jellyfish, LavaRunner or Puncher is refused by name (the Explosion's hits
  on the player and on every Enemy within int(0.65·max(w, h)) px are not placed). Their levels are in the census table.
- A landed hit on a terrain-destroyed or pit-falling chaser is refused by name (unwitnessed).
- (d) the freeze is derived from the source, not witnessed on a page.
- The Fire Wand Fusion (damage 1, a 5×5 box) is outside this run (`weaponForPress`).

## The ON test sweep

`SEEDLING_WAND_SHOT_CHASER_HIT=1` over the 305 test files that import the seedlingDemo model (`onlist.txt`, built off
the import closure of `levelRun.js`/`contactFidelity.js`). The test files are bounded: `npx vitest run <paths> --maxWorkers=3`;
the slow and train files run one at a time under their own configs.

- **Fast tier, 268 files:** 265 pass. 7071 of 7074 tests pass; 3 are red, classified by file:row:
  - `contactFidelity.test.js` › *the shipped defaults: all three ON*: **env artifact**. The row reads
    `CONTACT_FIDELITY` after the env override, so `wandShotChaserHit` reads `true`. It is green OFF.
  - `fidelityDeadFrame2.test.js` › *the keys ship OFF, appended last in this order*: **a real pin I had missed**, red
    OFF too. It slices the keys after `wandShotEnemyBodies` and compares them to its own three; my array-form pin sweep
    did not match that shape. Fixed at `3ba41309`: the pin appends `wandShotChaserHit`; it is the only slice-form pin
    that names the tail (the five sibling files using `indexOf`/`slice` pass OFF, 165/165).
  - `spearPressGateWait.test.js` › *ON: the verb waits 2 idle ticks …*: **a real, explained mover**, and the one row that
    shows the key's purpose. The row runs its own `SPEAR_PRESS_GATE_WAIT` ON; its walk to route step 2 fires the
    still-selected wand at `jellyfish@160,64`, and OFF that shot throws (the row pins exactly that throw). With this
    key ON as well, the shot lands (the Jellyfish takes the hit, no kill), the walk goes on, and the L63
    reach-exit `(0,96)` **solves**: a 497-tick plan, verbs `kill, shove, walk`, `modelHits {hits: 1, deaths: 0}`,
    the gate asked 4×. This is a **refusal turning into a plan**, not a hitless leg turning into a hit-taking one: OFF
    there is no plan at all. Where on the route that 1 hit is taken is **not traced here** (hammer's, below). The row stays
    as it is (it pins OFF-this-key behaviour); hammer owns the solver, so no row is moved here.
- **Slow + train tiers, 37 files:** **37/37 green** ON (`actionNodesTownScale`, `braidRegime2`, both
  `deriveLevelWorldLogic` slows, `fidelityCorpseBump2`, `fidelityDeadFrame2.slow`, `fidelityL40Bk2Solver`,
  `fidelityL40Latch`, `fidelityWandChaserHit.slow`, `fidelityWandEnemyBodies.slow`, `fidelityWandTrapBodies.slow`,
  every `hammer*.train`, `strategySwitchEscape`, `strategySwitchGrade`, `walkBladeArm`).

## Gates

| gate | result |
|---|---|
| `fidelityWandChaserHit.test.js` | 28/28 |
| bounded gate set, base → head (57 files) | 1559 → 1588 pass, 0 red |
| the ON sweep | above: 3 red rows, each classified (1 env artifact, 1 missed pin fixed, 1 explained mover) |
| `check-procgen-docs` | PASS |
| `generate-procgen-reference --check` | PASS |
| constants census `--check` | PASS |
| `measure-seedling-solver-surface --check` | GREEN after `--write` (only moved lines plus the `wandChaserHits` getter); `seedlingSolverSurface.test.js` 36/36 |
| `ci-producer-checks.mjs --jobs=2` | 100 run: 99 green, **1 red** (`action-nodes-compile`: *the mystery case export … is missing (is the submodule checked out?)*, the `mystery-clue-game` submodule is not checked out in this container; environmental, not this slice), 1 skipped (`plan-seedling-r7-ends-meet`, a browser arm) |
| `solve-seedling-{r8-battery,r8-d2-chain,r8-l18,r8-tail,r9-l3,r9-campaign}.mjs --check` | 6/6 *all checks green* |
| mutants | 3 of 3 killed (§ D2) |
| acceptance md5 | unchanged OFF and ON |
| committed tapes | 0 movers |

## CI

- **The last CODE head: `3ba41309`** (it touches `frontend/**`). Its `JavaScript Unit Tests` push run is green:
  `suite: vitest (unfiltered) 1616/32842 (32842 passed | 0 skipped | 0 failed)`, `slow battery 48/484 (484 passed)`.
- The earlier draft `f402a26f`'s run was cancelled by the later pushes. It carried the stale surface table and the
  missed DeadFrame2 pin, both fixed by `9428b378`/`3ba41309`.
- **For the planner:** `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/wandshot-chaser-hit-6gtvdw -f train_only=true`
  at `3ba41309`. It is not dispatched from here (403). Locally, the 37 slow/train files are green ON (above).
