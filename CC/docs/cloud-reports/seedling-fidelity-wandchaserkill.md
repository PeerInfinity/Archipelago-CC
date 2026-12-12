# Seedling fidelity WANDCHASERKILL (wave 75): the wand kill of a non-Bulb chaser

Session `seedling-fidelity-wandchaserkill`, planner `seedling-fidelity-planning-33`, 2026-12-09.

| | |
|---|---|
| start (base) | `3d33a4bd314e398e21c8ca17ee390d7cfc500d9e`, the W72b harvest tip |
| last code head | `39c8e0c91e87d3f1695e90cd23b9efa34bcc5d53` |
| harness branch | `claude/wand-kill-chaser-classes-wlcuzy` (the report commit sits on top of that head) |
| verdict | **PASS**: all six classes witnessed and closed. Nothing is left refused by name. |

The base, measured: 165 `CONTACT_FIDELITY` keys, 128 ON, last key `wandKillBlastBodies`, 281 `SOLVER_ENV_NAMES`.
The head adds one key, giving 166 keys (still 128 ON), last key `wandShotChaserKill`, and 282 `SOLVER_ENV_NAMES`.

## D1: the census

### The game's death path, per class (AS3 read)

What all six share:
- `Enemy.hit` (Enemy.as:141-181) reaches `startDeath` when `hits >= hitsMax`.
- `dieEffects("Wand")` (Enemy.as:~200) adds `new Explosion(x + _xoff, y + _yoff, ["Player","Enemy"], max(width, height), 1)`.
- `Explosion` takes **int** x, y and r, and stores `radius *= 0.65` as an int.
- `added()` tests the prefilter square, then the disc about the origin. It calls `Player.hit(null, 4, p, 1)` and `Enemy.hit(4, p, 1)`.
- `sprExplosion.angle = Rng.cos()*360` is the only RNG draw. It is cosmetic and is not modelled.

**Drops:** none. `dropCoins()` is commented out in every `removed()`, so no RNG draw moves a drop.

| class | `startDeath` | hitbox (w×h, offset) | blast radius `int(0.65·max)` | class-specific death behaviour |
|---|---|---|---|---|
| Bob | own: `play("die")` + `dieEffects` | 8×8 | 5 | death frames, then `destroy` and removal |
| BobSoldier | **`Enemy.startDeath`**: `destroy = true` at the blow, then `dieEffects` | 8×8 (oy 2) | 5 | no die anim. Its sword keeps swinging until removal (`BobSoldier.update` has no destroy gate); no shell, no spawn |
| Flyer | inherits Bob's | 10×8 (oy 12) | 6 | **drifts on its `v`** while dying |
| Jellyfish | own: `play("die")` + `dieEffects` | 12×12 | 7 | state frozen in "die" |
| LavaRunner | inherits Bob's | 12×12 | 7 | `hitsMax 2`, so a wand blow (3) kills it outright from 1.5 hits |
| Puncher | own: `play("die")` + `dieEffects` | 12×12 (oy 4) | 7 | — |

No class splits, spawns, drops or leaves a shell.

### Placements

Every class is placed in the campaign. The levels that hold a bridged chaser are:
L4-6, L12, L14, L16, L17, L22, L25, L26, L28, L30, L40, L45, L53, L54, L60, L63, L65, L71-75, L77, L78, L80, L91, L92, L98-101 and L103-105.

The Wand is reachable before most of these. The witnesses are staged instead (below), as wave 69 did.

### The witnesses

All were taken on p4g, one fresh page per shape. Each runs on the stripped L38 (the teleporters and `lightalpha` kept) with the chaser staged through `botLoadLevels`, under its own `set_id`, and the game runs it unmodified.

The probe is `scripts/procgen/probe-seedling-wandchaserkill.mjs` and the shapes are in `scripts/procgen/wandChaserKillShapes.js`. The fixtures are in `frontend/modules/seedlingDemo/fixtures/wandchaserkill-witness/`.

**Every fixture matches the model at every sampled tick**: the player exactly; the chaser's `hits` and `hits_timer`; the shots; and the bodies, to 1e-6 at m or m+1.

| witness | kill tick | "die" from | destroy | removed | blast (centre, r) | player hits | GAP? |
|---|---|---|---|---|---|---|---|
| bob-kill | t180 | t180 | t204 | t215 | (77,40) r5 | 0 | NO GAP |
| bobsoldier-kill | t266 | — (destroy at the blow) | t266 | t276 | r5 | 0 | NO GAP |
| flyer-kill | t302 | t302 | t314 | t326 | r6 | 0 | NO GAP |
| jellyfish-kill | t266 | t266 | t300 | t311 | r7 | 0 | NO GAP |
| lavarunner-kill | t252 | t252 | t270 | t281 | r7 | 0 | NO GAP |
| puncher-kill | t251 | t251 | t281 | t292 | r7 | 0 | NO GAP |
| **puncher-blast** (the player half) | t231 | t231 | — | — | (49,40) r7, player at (42,40), 7.0 px away | **1** (`hit@231`, i-frames 20) | NO GAP |
| puncher-blast-late (its control: one tick later) | t231 | — | — | — | — | 0 | NO GAP |

Every class takes one wand blow (3) on top of earlier sword hits, or two wand blows.

**The player half.** It is witnessed on the Puncher, through a walk-in on the kill tick itself. Contact is gated on "die", as wave 73 taught.
- The model's `playerHits` is `[{t: 232, source: 'wandKillBlast'}]` (the queue drains at `ticksCompleted + 1`), and `hits` +1 with `hitsTimer` 20.
- The late control, one tick later, takes no hit.
- Bob and BobSoldier (r5) can't hold the player inside the disc with your own shot. The shot spawns about 15 px ahead, so the overlap needs at least 10 px.
- For the Jellyfish, LavaRunner and Flyer, the model search found no stance.
- The player half runs through the **same** `drainWandKillBlastsNow` → `applyPlayerHit({source:'wandKillBlast'})` for every class. Only the radius and centre differ, and those are pinned per class by the numbers rows.

**The Enemy half: DERIVED, not witnessed.**
- Bob, Jellyfish, Puncher and LavaRunner push "Enemy" onto their solids, so no Enemy origin can sit within their radius: the half-widths sum to 9 or more, against a radius of 7 or less.
- Only the BobSoldier (no Enemy solid) and the Flyer (no solids) can overlap a body. Searches staging a sandtrap, a turret or a drill beside them found no stance: an earlier shot hit the neighbour, or the neighbour changed the path.
- `Explosion.added()` does not depend on its source, and wave 73's arms are witnessed, so the Enemy half composes through `wandKillBlastBodiesNow` unchanged.

### The map (read)

- `wandChaserKillStaging(tag)` returns `'drop'` for the Bulb (empty `startDeath`). Every other class throws wave 74's refusal by name.
- `hasDropDeath` and `CHASERS[tag].as3` give the death staging. `stageChaserKill(c, by, cause, extra)` is the shared death staging for every chaser kill.
- `applyWandShotToBoss` → `applyWandShotToChaser` is wave 74's wand-vs-chaser arm.
- Wave 71: `pendingWandKillBlasts`, drained by `drainWandKillBlastsNow()` in `updateLists()`. Its player half is `applyPlayerHit({source:'wandKillBlast', …})`.
- Wave 73: under `wandKillBlastBodies`, `wandKillBlastBodiesNow` → `hitByWandKillBlast`. A chaser *neighbour* returns false, which gives wave 71's `Refused by name (WANDKILL)`.
- Readers of a chaser's hits and death: `run.entities('chasers')`, the chaser `die`/`destroy` state, and the solver's forecast views (`previewWandShot`). The forecast views were read only; none was edited.

## D2: the key, the rows, the mutants

### `wandShotChaserKill` (default OFF; the LAST key)

The doc block in `contactFidelity.js` gives: the game (AS3 cites above), the measured witnesses, what ON does, REQUIRES, how it composes with `wandKillBlastBodies`, the refusals, OFF, and the env name `SEEDLING_WAND_SHOT_CHASER_KILL` (`'1'`/`'0'`). The env name sits sorted and unique in `SOLVER_ENV_NAMES`.

**ON** (with `wandShotChaserHit` AND `wandShotKill` ON), for a class in `WAND_CHASER_KILL_STAGED` (`bob`, `bobsoldier`, `flyer`, `jellyfish`, `lavarunner`, `puncher`):
1. Wave 74's refusal is skipped, and the class's kill is staged through the shared `stageChaserKill(c, 'wand', 'a wand kill', {shot})`. The death frames, `destroy` and removal fall on the game's ticks. BobSoldier is `destroy`-at-the-blow, the Flyer drifts.
2. `queueWandChaserKillBlast(s, c)` pushes ONE entry onto wave 71's `pendingWandKillBlasts`. It holds `{t: ticksCompleted+1, x: int(c.x), y: int(c.y), radius: int(max(w,h)·0.65)}`, using the chaser's own hitbox from `chaserBoxAt`.
   - The game's `x+_xoff` is the class's registration origin, which is what `c.x` and `c.y` are.
   - It also logs `wandKills` the way wave 71 does.
   - **No second Explosion exists:** wave 71's `drainWandKillBlastsNow` applies the player half through the same `applyPlayerHit` call.

**REQUIRES** (pinned on `bob-kill`):
- this key OFF: wave 74's refusal, word for word;
- `wandShotKill` OFF: the same refusal;
- `wandShotChaserHit` OFF: the shipped "…and it is not a BossTotem…" throw.

**How it composes with `wandKillBlastBodies`:**
- The blast goes on wave 71's queue, so under `wandKillBlastBodies` wave 73's `wandKillBlastBodiesNow` takes its Enemy half (`Enemy.hit(4, p, 1)` on non-chaser neighbours, no chain).
- A chaser neighbour inside the disc stays wave 71's `Refused by name (WANDKILL)`.
- With `wandKillBlastBodies` OFF, wave 71's second-body refusal stands.
- Pinned: every witness passes ON with every queued (default-OFF) key, `wandKillBlastBodies` included, and the slow file runs every tape with the three arms plus `wandKillBlastBodies`.

**OFF is byte-identical.** The refusal stays word for word, and every OFF row asserts it.

### The rows

`frontend/modules/seedlingDemo/fidelityWandChaserKill.test.js` (fast tier, 37 rows, all green):
- the key row (last, OFF, env sorted and unique);
- the three REQUIRES rows;
- the recorded-shapes row;
- per witness:
  - ON = the game at every sample, with `chaserKills` by `'wand'` and one blast;
  - OFF = wave 74's refusal (the LavaRunner's names hits 1.5 + 0.5 → 2);
  - ON beside every queued key = the game;
- the per-kill numbers rows: the ticks; the blast at the int point with radius `int(0.65·max(w,h))`; no player hit;
- the radii row;
- puncher-blast's player-half row and its late control;
- **the census row**: `WAND_CHASER_KILL_STAGED` equals the bridged tags minus the Bulb (`'drop'`). It is the ON counterpart of wave 74's census row, which keeps its OFF meaning and was not edited. **None are left refused.**

`fidelityWandChaserKill.slow.test.js` (slow tier, 3 rows, green, 116 s): every committed tape, ON vs OFF. ON means three arms: the key alone; the key with `wandShotChaserHit`, `wandShotKill` and `wandKillBlastBodies`; and the key beside every queued key. **Movers: none, in all three.**

Key-order pins, moved by one at the end:
- 36 files: `'wandKillBlastBodies']` → `'wandKillBlastBodies', 'wandShotChaserKill']`;
- `fidelityFreezeSpanUpdates`: `slice(-19)` → `-20`;
- `fidelityNestedRockCeremony`: `slice(-18)` → `-19`;
- the `contactFidelity.test.js` defaults object;
- `fidelityWandKillBlast.test.js`: `at(-1)` became "the keys after `wandKillBlastBodies` are exactly `['wandShotChaserKill']`".

### The mutants (each predicted, broken in place, restored; `git diff --quiet` checked after each)

| mutant | prediction | red |
|---|---|---|
| M1: drop the chaser kill's Explosion (no push) | the ON rows, the numbers rows, the player half and its control | **17**, exactly as predicted |
| M2: drop its player half (in the wand drain) | puncher-blast ON, its queued row, the player-half row | **3**, as predicted |
| M3: stage every class as the Bulb's drop-death | every kill row, plus the OFF refusal rows (the refusal is lifted) | **34** |

## D3: the ON measurement

**Byte-inertia OFF.** `git diff --name-only --diff-filter=MD 3d33a4bd31 HEAD | grep -aE 'fixtures/|golden|tapes/'` is **EMPTY**. Added files:
- the 8 witness fixtures (`fixtures/wandchaserkill-witness/{bob,bobsoldier,flyer,jellyfish,lavarunner,puncher}-kill.json`, `puncher-blast.json`, `puncher-blast-late.json`);
- the probe and the shapes module;
- the two test files.

**`batch-seedling-acceptance.mjs | md5sum`:**

| arm | md5 |
|---|---|
| base OFF | `391322d681b7aa0229d94b3f6906d024` (the standing value) |
| base, every queued key ON (`SEEDLING_CONTACT_FIDELITY=all`) | `0b7c9b0be09eacb5b163157504b0f7b0` |
| head OFF | `391322d681b7aa0229d94b3f6906d024` |
| head, key + `wandShotChaserHit` + `wandShotKill` ON | `391322d681b7aa0229d94b3f6906d024` |
| head, every queued key ON | `0b7c9b0be09eacb5b163157504b0f7b0` |

**No seed moved.**

**Committed tapes OFF vs ON:** no field moves on any tape, under any of the three ON arms (the slow file).

**ON movers.** The sweep covered the 43 fast files that name the D3 subject words, run with the key, its two requirements and `wandKillBlastBodies` ON. Three rows went red. The same three are red **without** this key, and with only the key and its two requirements, only the first two are. **None is this slice's.**

| file:row | class |
|---|---|
| `contactFidelity.test.js:126` "the shipped defaults: all three ON" | OFF-contract (an env-sensitive defaults pin) |
| `fidelityWandEnemyBodies.test.js:304` "ON: a hit that KILLS refuses by name" | OFF-contract of `wandShotKill` (the required key lifts that refusal) |
| `fidelityWandKill.test.js:223` "a SECOND body inside the disc is refused by name" | OFF-contract of `wandKillBlastBodies` |

Slow files that name the words, run one at a time with the same four keys ON, are all green:
- `fidelityWandChaserHit.slow` (2/2);
- `fidelityWandChaserKill.slow` (3/3);
- `fidelityWandKill.slow` (3/3);
- `fidelityWandKillBlast.slow` (3/3).

No `.train.` file names them.

**The hit gate.** No tape or route takes a hit ON that it doesn't take OFF:
- the tapes don't move;
- the acceptance md5 doesn't move;
- the only ON-added hit is the staged puncher-blast witness.

**The named keyed sweep.** `wandShotChaserKill`, shards = min(10, legs). I can't count the legs: this container has no survey cache. The levels it covers are those holding a bridged non-Bulb chaser: L4-6, L12, L14, L16, L17, L22, L25, L26, L28, L30, L40, L45, L53, L54, L60, L63, L65, L71-75, L77, L78, L80, L91, L92, L98-101 and L103-105.

### Gates

Bounded vitest (`--maxWorkers=3`) over 60 files: `contactFidelity*`, `levelRun*`, `levelWorld*`, `chasers*`, `oneSpelling`, `fidelityWandChaserHit*`, `fidelityWandKill*`, `fidelityWandKillBlast*`, every key-order pin file, `r8Acceptance`, `tapeEnvelope`, `solverDeadline`, `decisionTrace`, `lintGateLabels`, `seedlingConstantsCensus`, `seedlingSolverSurface` and `boxLock`.

- **BEFORE** (a base worktree, 59 files present): 58 files green. `boxLock.test.js` failed 10 rows. That is environmental: the worktree's submodule was a plain copy, so git porcelain read as dirty there.
- **AFTER** (the head): 60/60 files, all green. Two fixes were needed first: the new probe joined `boxLock.test.js`'s import-door list, and the constants census was rewritten for one new structural literal (`ticksCompleted + 1` in `queueWandChaserKillBlast`). After that, `--check` shows 0 new, 0 moved, PASS, and `--profile-rows` shows no change.

Other gates:
- `census-seedling-solver-surface --check`: GREEN after `--write`. The diff was 71 line-number shifts in `levelRun.js`, with no row change.
- `generate-procgen-reference.mjs --check`: all match after a regen (the instruments count went from 569 to 570).
- `check-procgen-docs.mjs`: ALL CHECKS PASSED.
- `solve-seedling-{r8-battery,r8-d2-chain,r8-l18,r8-tail,r9-l3,r9-campaign}.mjs --check`: all six green.
- `ci-producer-checks.mjs --jobs=3`: 100 run, **1 red**. The red is `action-nodes-compile`, which refused because `frontend/modules/mystery-clue-game` isn't initialised in this container. That is environmental, and the tree stayed clean.
- For the planner: `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/wand-kill-chaser-classes-wlcuzy -f train_only=true`. I can't dispatch it (403).

**CI `JavaScript Unit Tests` at `39c8e0c9` (run 48359658907): GREEN.** The three shards passed 545/11644, 544/11169 and 544/10484, so the unfiltered suite is 1633 files / 33297 passed, 0 failed. The slow battery is 53/498, 0 failed.

## What the brief got wrong (measured)

- **"The BobSoldier's shell?"** There is none. BobSoldier uses `Enemy.startDeath`: `destroy` is set at the blow, with no die animation and no shell. Its sword still swings until removal.
- **"Does a chaser's `dieEffects` drop an item?"** No. `dropCoins()` is commented out in every `removed()`, so no RNG draw moves a drop.
- **The Enemy half "where a neighbour fits inside the disc"** fits for only two classes. Four of the six push "Enemy" solids that keep every neighbour's origin outside the radius. For the other two, BobSoldier and Flyer, no stance was found. The Enemy half is derived (see above), not witnessed.

## Hand-overs

- **To hammer (`seedling-hammer-phase-planning-24`), read-only note.** With this key ON, a wand kill of these six classes no longer throws. `previewWandShot` and the forecast views read a chaser's death the same way they read the Bulb's, and no view was edited. Whether the solver should now *choose* wand kills of these classes, and accept the kill blast's player-half risk on the kill tick, is the solver's call. The relevant rows are the puncher-blast pair.

## Residue

- **No class is left refused by name.** All six are witnessed and closed under the key.
- The player half is witnessed on the Puncher only. For the other five it runs through the same drain; Bob and BobSoldier can't be placed in it with your own shot.
- The Enemy half is derived, not witnessed.
- A chaser *neighbour* in any wand-kill disc stays wave 71's `Refused by name (WANDKILL)`, which this slice did not touch.
- The keyed sweep's leg count waits on a survey cache.
