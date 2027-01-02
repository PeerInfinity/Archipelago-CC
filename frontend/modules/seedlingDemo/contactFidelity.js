/**
 * seedlingDemo/contactFidelity — the switches for slice `seedling-fidelity-terrain` (planner
 * `seedling-fidelity-planning-3`, wave 6). With all of them false the model is byte-identical to the one before the
 * slice; W2 and W3 ship ON (nothing measured moved); W1 ships ON since fidelity LINEFLIP (it moved a producer, which
 * was re-recorded on the game, and two pins — see `CONTACT_FIDELITY`). Each names the AS3 it transcribes and the game
 * rows that measured it (`probe-seedling-contact-divergence.mjs`, `replay-seedling-contact-capture.mjs`).
 *
 * ⛔ The divergence sweep filed these rows as "terrain": a 1.3–2.7 px jump on both axes. They are not terrain. The
 * held compare read the game's `hits` 0 → 1 at the divergence tick itself on every reproduced row: each one is a
 * CONTACT KNOCKBACK, `Player.hit(e, 3, …)` → `knockback(3, …)`, that one side billed and the other did not.
 */

/**
 * W1 — `World.collideLine` STEPS IN `Number`, NOT `int`.
 *
 *     World.as:411   collideLine(type, fromX:int, fromY:int, toX:int, toY:int, …)
 *     World.as:434   x:Number = fromX, y:Number = fromY …   x += xSign; y += ySign;
 *     World.as:389   collidePoint(type, pX:Number, pY:Number)   →   Entity.collidePoint(x, y, pX:Number, pY:Number)
 *
 * Only the four END POINTS are cast to `int`. The minor axis then advances by a fraction, and every sampled point is
 * tested as the `Number` it is. `crusher.collideLineSolid` truncated each sampled point as well. Against a solid with
 * integer bounds (a tile, a placed entity) the two agree for every non-negative point. Against the PLAYER'S box
 * (fractional bounds) they do not: a wallflyer launched horizontally carries `-4·sin(π)` = −4.9e-16 in `vy`, so its
 * ray's `toY` casts to `y − 1`, and the game's ray falls from y to y − 1 across 160 px where the model's sat at
 * y − 1 from its first step. Measured: L27 `wallflyer@192,48` launches on t13 in the game and t12 in the model
 * (player box bottom 55.65 vs the game's ray at y ≈ 55.8); L25 `wallflyer@48,48` launches a tick LATE (the mirror).
 */
//   → `CONTACT_FIDELITY.collideLinePointsExact`

/**
 * W2 — THE PLAYER'S SWORD HITS A WALLFLYER.
 *
 *     Player.as:99    hitables = ["Enemy", …]           (a WallFlyer is `type = "Enemy"`)
 *     Player.as:917   if (!collideLine("Solid", x, y, v[i].x, v[i].y) || …) genericHit(v[i])
 *     genericHit      `e is Enemy` → e.hit(swordForce 5, Point(x, y), swordDamage, "Sword")
 *     Enemy.as:140    hit(): hits += d; hitsTimer = 30; knockback(f, p)   — WallFlyer.knockback is `v = -v`
 *
 * The model's press census synthesizes live responders for the bridged chasers only, so a slash whose rect
 * covered a wallflyer reached NOTHING: no hit, no i-frame, no reversal — a silent zero, not even the refusal
 * `KILL_ARM_POLICY.WallFlyer` would have raised. Measured: L22 t43 `wallflyer@48,112` and L25 t51
 * `wallflyer@48,48` take `hits_timer` 30 and reverse in the game; the model's fly on, and the model later bills a
 * contact (L22 t52 `wallflyer@64,80`, struck at t46) that the game's i-frame refuses. Flag ON: the run hands the
 * wallflyers to the census as `Enemy`-arm responders (`family: 'wallflyer'`), and the arm runs `slash()`'s two
 * gates (the reach, the line of sight) and then `wallFlyer.hitWallFlyer`. A KILL is refused by name, as the dark
 * suit's retaliation is: the die anim's ledger consequence is not staged for this class.
 */
//   → `CONTACT_FIDELITY.wallFlyerSwordHits`

/**
 * W3 — THE DRILL IS A LIVE BODY (`drill.js`, `Enemies/Drill.as`).
 *
 * The model had no drill: `contactPricing('drill')` is a `mover`, so the run threw only if the player stood in the
 * PLACEMENT and billed nothing anywhere else. Measured: L88 `drill@128,160` hops (120,184) → (104,168) on t47 and
 * its contact knocks the player +2.5 px on t48 (`hits` 0 → 1); the model's player walks on. Flag ON: in a room whose
 * ONLY census enemy is one drill (L88), `levelRun.stepDrillsNow` steps it in its slot and bills its contact through
 * `applyPlayerHit`, a slash reaches it (`Enemy.hit`, an empty knockback), and a kill is refused by name. Any other
 * drill room (L28 with a BobSoldier, L91 with three bobs) is unchanged and stays residue.
 */
//   → `CONTACT_FIDELITY.drillLive`

/**
 * W4 — THE BOBSOLDIER IS A LIVE BODY (slice `seedling-fidelity-bobsoldier`; `bobSoldier.js`, `Enemies/BobSoldier.as`).
 *
 *     BobSoldier.as:72-82    update(): super.update(); if (Game.freezeObjects) return; playerActions(player);
 *                            swordSpinningStep(player); swordHitting();
 *     BobSoldier.as:160-170  swordHitting(): collideLine("Player", x + 8cos(-s), y + 8sin(-s), x + 16cos(-s), …)
 *                            → p.hit(this, 3 * damage, new Point(x, y), damage)
 *
 * TERRAIN's residue: the model had no BobSoldier (`contactPricing('bobsoldier')` a `mover`, priced nowhere), and the
 * game's sword knocked the player at L30 leg 309 t66 and leg 308 t67 (`hits` 0 → 1, the body at (50.8,92.6)). Flag
 * ON: the class is a bridged chaser (`chasers.CHASERS.bobsoldier`, `spinner.MODELLED_ENEMY_CLASSES.BobSoldier`) —
 * walked by `chaserStep`, its body contact billed by `chaserContactNow`, and its sword stepped and billed by
 * `levelRun.bobSoldierSwordNow` — and a kill is staged (`KILL_ARM_POLICY.BobSoldier` modelled: `destroy` at the blow,
 * the fade, a corpse that still swings). OFF: the class is the `mover` it was, byte-identical.
 */
//   → `CONTACT_FIDELITY.bobSoldierLive`

/**
 * W5 — A CHASER'S `Point` ARITHMETIC IS THE RUNTIME'S (slice `seedling-fidelity-bobsoldier`).
 *
 *     Point.length      Math.sqrt(x*x + y*y)                    (FP.distance the same)
 *     Point.normalize   norm = thickness / length; x *= norm; y *= norm      (avm2_globals.c point_normalize)
 *
 * `chasers.js` spelled both the way R9 slice 12e⁗ refuted for the PLAYER (`Math.hypot`, `(x / m) * t`), so every
 * chaser's friction and chase normalise drifted by an ulp on diagonals. Measured on the BobSoldier captures: the
 * game's `vx` at L30 leg 309 t38 is `0.7884788477227912`, the model's `…911`; it grows into a 1-ulp position and a
 * 7e-15 px player knockback at the sword's hit (t66). ON: `playerPhysicsV1.pointLength` / `pointNormalize`, and
 * both captures are bit-exact on the player AND the body at every tick.
 * ⚖ RETIRED as a switch at the wave-8 harvest (user, 2026-10-07): its OFF arm was the second spelling the one-spelling
 * law forbids (`oneSpelling.js`, an empty allow-list), so `chasers.js` always uses the runtime's arithmetic.
 */

/**
 * W6 — A WALLFLYER KILL IS STAGED (slice `seedling-fidelity-wallflyer`; `wallFlyer.js`, `Enemies/WallFlyer.as`).
 *
 *     WallFlyer.as:47-51    startDeath(t): play("die"); dieEffects(t)       — NO `destroy` (Enemy.startDeath is not called)
 *     WallFlyer.as:53-57    update(): super.update(); if (destroy || currentAnim == "die") return;  — no trigger, no relaunch
 *     WallFlyer.as:99-111   endAnim(): the "die" arm sets `destroy`             — `add("die", [5, 6, 7, 8], 10)`
 *     Mobile.as:31-43,60-70 mobileUpdate(): while `!destroy` the body still MOVES; death(): alpha -= 0.1 → FP.world.remove
 *     Enemy.as:211-220      hitPlayer(): gated on `currentAnim != "die"` and `!destroy` — the dying body is harmless
 *
 * W2 refused the killing sword press by name (and R2-swim D1 the dark suit's killing retaliation): survey step 47
 * (L22 → L29) and the JS arc's `level_22 -> level_29__r2c2` stopped there. `wallFlyer.js` already transcribed the die
 * anim, `endAnim`'s `destroy`, `Mobile.death`'s fade and the removal; only the entry was refused. Flag ON: both kills
 * are staged through `levelRun.stageWallFlyerKill`, whose `killLockLedger` is COMPUTED (L22, L25 and L27 hold no
 * `tset == -1` lock, so it is a scanned nil; a room with one that the removal would open refuses by name). The class
 * has no `removed()` and no `setPersistence`: a kill writes nothing, and a re-entered room rebuilds the body.
 * `dieEffects("Sword")` adds a `SlashHit` (an untyped visual Entity that nothing reads). OFF: the refusals, verbatim.
 */
//   → `CONTACT_FIDELITY.wallFlyerKill`

/**
 * W7 — THE MOVING SHIELD TURNS A WALLFLYER (slice `seedling-fidelity-wallflyer`).
 *
 *     Player.as:1691-1708   shieldBump(): if (shieldObj && v.length > 0) shieldObj.collideTypesInto(enemies, …) →
 *                           hasDarkShield && hitsTimer <= 0 ? o.hit(shieldForce, p, darkShieldDamage, "Shield")
 *                                                           : o.knockback(shieldForce, p)
 *     WallFlyer.as:172-176  knockback(): v.x = -v.x; v.y = -v.y          — no `!destroy` / "die" gate
 *
 * `levelRun.shieldBumpNow` (U9-swim) shoved the chasers and the spinners and never asked the wallflyers. MEASURED on
 * the game while witnessing W6 (survey step 47's walk, L22, the shield held since step 40): at t52 `wallflyer@64,80`
 * reverses (+4 → −4) with `hits_timer` 24 and no hit, and back again at t53, as the player's shield box crosses it;
 * the model's flies on. Flag ON: the bump reverses a touched flyer (the dark arm is `hitWallFlyer` with
 * `t: "Shield"`, damage 0.5, and a kill is `stageWallFlyerKill`'s). OFF: the wallflyers are not asked, verbatim.
 */
//   → `CONTACT_FIDELITY.wallFlyerShieldBump`

/**
 * W8 — THE BULB IS A LIVE BODY, AND ITS DEATH WRITES LAVA (slice `seedling-fidelity-bulb`; `bulb.js`,
 * `Enemies/Bulb.as`).
 *
 *     Bulb.as:35-61   update(): "drop"/"die" → slide to the tile centre, mobileUpdate(); else super.update() (Bob's
 *                     chase); then `if (hits >= hitsMax && anim != "drop"/"die") play("drop")`
 *     Bulb.as:63-66   startDeath(): { }                          — the blow sets nothing
 *     Bulb.as:68-86   endAnim(): "drop" → play("die"); collidePoint("Tile", x, y).t = 17;  "die" → FP.world.remove
 *
 * Survey step 160 (L74, the Darkshield) refused on `bulb@48,112` standing on the one-tile floor between the lava
 * pools, as a static `"Enemy"` body (unbridged, `contactPricing` a `mover`), and `KILL_ARM_POLICY.Bulb` refused its
 * kill by name. Flag ON: the class is a bridged chaser (`chasers.CHASERS.bulb`, `spinner.MODELLED_ENEMY_CLASSES.Bulb`)
 * walked by `chaserStep`, its contact billed by `chaserContactNow`, a kill staged as the game runs it (the armed
 * update, "drop", the lava write into the run's per-visit tile overlay, "die", the removal), and the kill arms
 * forecast the lava tile and refuse a kill whose tile the rest of the visit needs. OFF: the class is the `mover` it
 * was and its kill is refused, byte-identical.
 */
//   → `CONTACT_FIDELITY.bulbLive`

/**
 * THE SWITCHES. They are read at CALL time, so a measurement can turn any of them on without editing this file:
 *   - node: `SEEDLING_CONTACT_FIDELITY=all` (or a comma list of the keys) in the environment, read once at import;
 *   - a test: `withContactFidelity({ drillLive: true }, () => …)`, which restores the previous values;
 *   - the browser (⛓ CONTACT HOOK, slice `seedling-js-contact-hook`, the KILLLOCK hook's pattern): the flashPanel
 *     settings `seedlingContact<Key>` (one boolean per key, schema default = `CONTACT_FIDELITY_DEFAULTS`) set the
 *     panel's instance, the JS page reads `?contactFidelity=<keys>|none`, and a solve WORKER (its own module copy)
 *     runs the set an off-default request carries as `contactFidelity` and stamps it on the answer and the plan.
 *     At the defaults nothing is stamped: the request is byte-identical to the one before the hook.
 */
export const CONTACT_FIDELITY = {
    /**
     * ON by default (fidelity LINEFLIP, licensed by the user 2026-10-05: *"Yes: flip + re-record"*). TERRAIN stopped
     * it OFF because it moves three things nothing else does: the `r9-campaign` producer (`r9-solve-18` re-plans
     * 510 → 519 t; re-recorded on the game, and `r9-solve-19`'s declared `seam.time` follows), `solverSpinnerKill`
     * F2 (a lock-less spinner, post-sword (5,5): 241 → 221 t) and `seedlingCanCross`'s L22-from-L25 `cannot` (its
     * cause becomes a corridor stall, not the wallflyer danger). The spinner's hammer and the BobBoss's own
     * `collideLine("Player", …)` rays go through the same function. No committed tape's replay moves.
     * `false` reproduces the BEFORE model (and the old `r9-solve-18` re-plans 510 t).
     */
    collideLinePointsExact: true,
    /** ON by default (fidelity TERRAIN D3): with it on, no committed tape, producer `--check` or bounded pin moved. */
    wallFlyerSwordHits: true,
    /** ON by default (fidelity TERRAIN D3): with it on, no committed tape, producer `--check` or bounded pin moved. */
    drillLive: true,
    /** fidelity BOBSOLDIER W4 — see its paragraph above. */
    bobSoldierLive: true,
    /**
     * fidelity WALLFLYER W6 — see its paragraph above. ON by default: with it on, no committed tape replay (tapeRunner
     * 557 pairs, md5 unchanged), producer `--check` or identity row moved; only the refusal it retires changes.
     */
    wallFlyerKill: true,
    /** fidelity WALLFLYER W7 — see its paragraph above. ON by default, on the same measurement as W6. */
    wallFlyerShieldBump: true,
    /**
     * fidelity STATICLADDER D2 — a `DarkTrap` dies to a lit `LightPole` (`enemyDamage.DARKTRAP_LIGHT_DEATH`):
     * `levelRun.stepDarkTrapsNow` starts the death when the pole's light is within 28 px, the body is harmless from
     * that tick, and "die1"'s end removes it and writes its tag; the danger map stops pricing a dying one and the
     * combat ladder's kill rung gains a LIGHT arm (press the pole). ⚖ OFF by default again (user, 2026-10-10): flipped
     * ON at the wave-10 harvest, then GAME-REFUTED in L65 by wave 11's PUSHBLOCK (step 146's walk lights a pole and the
     * game's `darktrap@144,144` does NOT die — the player takes 2 hits; step 148's walk leaves the game 3 ticks after its
     * light-arm thrust; in L63 the arm's stance misses the pole's core by ~1 px). Evidence:
     * `CC/docs/cloud-reports/seedling-fidelity-pushblock-evidence/lightarm-refuted-l65-*`. OFF until a fix slice
     * re-witnesses L62, L65 and L63 on the game. OFF moves no committed tape (ON never did); survey 115 refuses again.
     * ⛓ fidelity DARKTRAP2 D1: the L65 refutation was NOT the light death — replayed per tick on the game, the pole
     * lights at t50 (t133) and `darktrap@144,144` starts "die1" at t81 (t164), the model's ticks exactly. Both walks
     * left the game at a SWORD press inside the spear's animation (`spearingWindow` below), and step 146's then fell
     * into a pit and rebuilt the room before "die1" ended.
     * ⚖ ON by default since the wave-11 harvest (user, 2026-10-10: "Yes to all", on the slice's measured movers).
     */
    darkTrapLight: true,
    /**
     * fidelity DARKTRAP2 D2 — `spearing` IS UP FOR THE SPEAR'S WHOLE ANIMATION, NOT ONE TICK.
     *
     *     Player.as:410    sprSpear.add("spear", [0..7], 45, true)       — `spearEnd` is the wrap's callback (:1051)
     *     Player.as:781    set slashing: if (… && !spearing) { … }       — a sword press while spearing is GATED
     *     Player.as:815    set spearing: if (… && !slashing) { if (!spearing && _s) play("spear") }
     *
     * 8 frames at 45 × `FP.elapsed` 0.0333 an update wrap on update 6, so `spearing` holds through the press tick + 5
     * (`combatVerbs.SPEAR_ANIM_TICKS`). The model's gate read `swordWindow.pending` — up for ONE tick — so a sword
     * press 3 or 5 ticks after a thrust slashed (and dashed) in the model and did nothing in the game. Measured: L65
     * step 146 (thrust t48, presses t51/t53 → the model's dash moves y 1.88 px at t54) and step 148 (thrust t131,
     * presses t134/t136 → dx −1.88 at t137). ON: the slash gate (press and release) reads the window, a spear press
     * inside a swing, a wand/fire window or its own window is gated (no thrust), and `slashInfo.openUntil.spearing`
     * carries the end tick so `solverBot.previewWalk` ages it like the wand/fire windows.
     */
    // ⚖ ON since the wave-11 harvest (user, 2026-10-10), with darkTrapLight and fallBurnsPress.
    spearingWindow: true,
    /**
     * fidelity DARKTRAP2 D2 — A PRESS DURING A PIT FALL IS LOST. `checkFallingInPit` sets `receiveInput = false` and
     * `Player.input()` returns at its first line (`!receiveInput || frozenTimer > 0 || fallFromCeiling`), so the
     * `useItem` inside it never runs. `playerPhysicsV2.stepV2` already drops the MOVE keys for a fall in flight at the
     * tick's start (`fall ? NO_KEYS : held`); the press path read `acting`, which did not. Measured: step 146's
     * corrected walk, the game's `receive_input` false from t227 and the t230 sword press is lost (the model's dash
     * moved y 1.71 px at t231).
     */
    // ⚖ ON since the wave-11 harvest (user, 2026-10-10), with darkTrapLight and spearingWindow.
    fallBurnsPress: true,
    /**
     * fidelity BULB W8 — see its paragraph above. ⛔ OFF by default: turning it on moves committed artifacts (the
     * measured movers are in `CC/docs/cloud-reports/seedling-fidelity-bulb.md`), and a default flip is the user's
     * licence to give.
     * ⚖ ON by default since the wave-11 harvest (user, 2026-10-10: "Yes to all", on the slice's measured movers).
     */
    bulbLive: true,
    /**
     * fidelity LEASH D2 — A BAIT IS VERIFIED ON THE CHASER FORECAST (`solverBot.BAIT_FORECAST` reads this key, so the
     * page, its solve worker and the divergence sweep's `contact_fidelity=` set it like every switch here). OFF: a
     * bait stance is the straight line's, as it was. ON: each candidate's walk and dwell are previewed on one
     * forecast, a stance is offered only where the body leaves the world (a terrain death read against the CLASS's
     * flags), and the dwell's bound is that removal. Game-measured on L74 (leg 629): `lavarunner@24,56` pins on a wall
     * the straight line ignores. ⛔ OFF by default: ON moves no tape, producer `--check` or identity row, but two
     * bounded rows' refusal wording (the slice report lists them); the flip is the user's licence.
     * ⚖ ON by default since the wave-12 harvest (user, 2026-10-11: "ON at harvest", on the slice's measured movers).
     */
    baitForecast: true,
    /**
     * fidelity FORCEDHIT D2 — A PROVEN-FORCED HIT IS BILLED, NOT REFUSED (`forcedHit.FORCED_HITS` reads this key).
     * ⚖ The user, 2026-10-11 ("Allow forced hits"). OFF: a combat ladder with every rung refused is a refusal, as it
     * was. ON: the ladder first asks the proof — every input sequence over 36 held sets from this state, stepped on
     * the segment's fork, takes a hit within the bound — and then plans the least-damage crossing under the budget
     * (no death, one hit of margin), replays it, and bills the hit in the trace (`verb: 'forced-hit'`). Measured on
     * L73 (leg 622, `lavarunner@72,24`). ⚖ ON by default since the wave-13 harvest (user, 2026-10-11: "ON at
     * harvest"; game witness `forcedhit-l73-622-plan` 0 px, CI sweep 38183630094 done); `SEEDLING_FORCED_HITS=0` opts out.
     */
    forcedHits: true,
    /**
     * fidelity BOMBPUSHER D2 — THE LOBBER IS A LIVE EMITTER (`bombPusher.js`, `Enemies/BombPusher.as`,
     * `Projectiles/Bomb.as`, `Projectiles/Explosion.as`).
     *
     *     BombPusher.as:44-48   shotTime == 0 && FP.distance(x, y, p.x, p.y) <= 256 → play("shoot")
     *     BombPusher.as:52-64   the "shoot" wrap: shotTime = 15; add(new Bomb(x, y, Point(p.x, p.y)))
     *     Bomb.as:100-121       v = (p − pos) / 30; 30 updates onto the aim, the 31st one step past it and remove
     *     Explosion.as:40-66    radius int(24 × 0.65) = 15; Player → hit(null, 4, Point(x, y), 1)
     *
     * The model stepped no emitter, so L40BUTTON's damage-on walks were game-refuted (legs 378/381: the player waits
     * out group 0's fade on `buttonroom@272,208`, 157 px from `bombpusher@112,128`). Measured on the game
     * (`probe-seedling-bombpusher.mjs`, the two `bomb-refuted-*` tapes): one bomb every 46 ticks from the first tick in
     * range, hits at L42 t1064/t1156 and L41 t1153/t1291 (and t1337's kills). ON: `levelRun` steps the lobber
     * (`stepBombPushersNow`), its bombs (`stepBombsNow`) and their Explosions at `updateLists()`
     * (`drainBombBlastsNow`), billed through `applyPlayerHit`; an Explosion that would reach an `"Enemy"` body is
     * refused by name. OFF: the quiet room, byte-identical. ⚖ ON by default since the wave-13 harvest (user,
     * 2026-10-11: "ON at harvest"; L40 legs 378/381 refuse the hold by name — CI sweep 38185191405).
     */
    bombPusherLive: true,
    /**
     * fidelity MOVINGWAIT D2 — A LATCHED WAIT MAY PACE (`solverBot.MOVING_WAIT` reads this key).
     *
     *     ButtonRoom.as:67-69   set activate(a): if (a) { … } — "Can't be reset to false!!", so walking off changes nothing
     *     BombPusher.as:44-62   every bomb is aimed at the player's point at the wrap; Explosion.as:52-56 the 15 px disc
     *
     * A standing player within 256 px of a BombPusher is always hit (the blast lands ≤ 8.5 px past the aim), and on
     * every measured L40BUTTON walk every blast that landed on a walking player missed (BOMBPUSHER § D3). OFF: a hold
     * stands still by contract and one inside a lobber's reach is refused by name (`lobberHoldRefusal`). ON: when the
     * still wait prices a bomb and the hold is LATCHED (`deriveHold`'s `latched`, or `runLatchedWait`'s group), the
     * wait paces an out-and-back cycle from the stance, chosen only when every previewed sample is clean
     * (`planPacedWait`), and returns to the stance bit-exactly at each cycle end.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, WANDHOLD: "Flip both ON" / "Flip ON") turns it ON — MOVINGWAIT's paced hold — with bombBlastBody, WANDHOLD's L40 pair: leg 368 SOLVED, p4g 0 hits 0 px. Measured
     * (CI, main d3346cf784 + WANDHOLD): survey 0 verdict movers; the L38–L41 keyed sweep ×2 and a full sweep per arm: 368
     * failed → done, nothing else beyond known noise legs; probes standard ON green.
     */
    movingWait: true,
    /**
     * fidelity MOVINGWAIT D4 — THE TOTEM SHOT'S EXPLOSION IS AN `int` (`bossTotemFight.BOSS_TOTEM_SHOT.explosionHitRadiusInt`).
     *
     *     BossTotemShot.as:71   new Explosion(x + v.x, y + v.y, hitables, 24, 1)   — the ctor's `_x:int, _y:int`
     *     Explosion.as:22,40    private var radius:int; … radius *= radiusCoeff     — int(24 × 0.65) = 15
     *
     * OFF: the blast at the Number point with r 15.6, as before. ON: the truncated point with r 15. Measured over all
     * 277 committed tapes the runner plays: four shot blasts (`r6-totem-kill`/`-control` t387, at (122|182, 379.05)),
     * the player 58–77 px away; no verdict differs. ⚖ ON since the wave-14 flip, user 2026-10-12 ("Both ON";
     * byte-inert on tapes and sweeps, CI 38284542195).
     */
    totemShotBlastInt: true,
    /**
     * fidelity MOVINGWAIT D4 — A DEATH REBOOT SETTLES THE CAMERA THROUGH THE SHAKE (`levelRun.settleCameraForLoad`).
     *
     *     Player.as:1487    die(): dying = true; (FP.world as Game).restartLevel()   — no fade before the swap
     *     Game.as:538,2007  public static var shake; view(): if (shake > 0) jiggle FP.camera, shake -= 1
     *
     * OFF: every load drains the shake before its settle frames and the camera is exact. ON: a death reboot carries
     * the killing hit's shake into its settle frames as the shake band (⚖ the jiggle's VALUE is never modelled).
     * Measured on the game: BOMBPUSHER's L42 damage walk respawns at t1221 with `shake` 4 and settles at (777, 0)
     * where the drained settle says (776, 0). ⚖ ON since the wave-14 flip, user 2026-10-12 ("Both ON").
     */
    rebootShake: true,
    /**
     * fidelity L74LEG624 D3 — STRIKE_IFRAME_LAPSE: A PRESS IS GATED ON ITS HIT TESTS, NOT ON ITS PRESS TICK.
     *
     *     Enemy.as:140    hit(): if (hitsTimer > 0) return …   — the gate runs on each TEST tick
     *     Player.slash    the rect test runs on every tick `slashing` is up: T+1 … T+SLASH_HIT_TICKS
     *
     * `strikePolicy.strikeCandidates` refused any body whose (one-tick-old) `hitsTimer` read above 0, which is true
     * of the press tick and not of the window: a press whose later tests land at or after the i-frame's lapse damages
     * the body. Measured on L74 (leg 624, `lavarunner@208,96`, hammer C4's witnesses `tape-l74-624-press84`/`-press85`):
     * a press at t84/t85 kills it at t87 with no player hit, game and model at 0 px; the policy's own press goes in
     * at t88 and the body hits the player at t87. ON: a body is admitted when `projectedHitsTimer` at the press's
     * LAST test tick is ≤ 0 (`strikePolicy.iframeLapsesInWindow`); the `owed` rule and `ORDINARY_SWING_PERIOD`'s dash
     * refusal are untouched. OFF: the `hitsTimer > 0` refusal, byte-identical. ⚖ ON since 2026-10-14 (⚖ user, "Flip after DD lands"; fidelity
     * STRIKELAPSE's flip candidate): the two survey steps FLIP14 measured it costing (50, 62) are repaired behind it
     * (`solverBot.collectStandWalk` and its ceremony arm; `levelRun`'s forecast projects a dying body `dying`); it
     * moves strikes roster-wide (FLIP14's re-pins) and the campaign windows 16–30 (FLIP14's re-record).
     * `SEEDLING_STRIKE_IFRAME_LAPSE=0` opts out.
     */
    strikeIframeLapse: true,
    /**
     * fidelity L74LEG624 D2 — FALLROCK_POSTFALL: A CLEARED NON-ARENA `FallRock` IS BUILT AS THE GAME LEAVES IT.
     *
     *     FallRock.as:42-47   if (!Game.checkPersistence(tag)) { y = fallTo; type = "Solid"; _active = true; }
     *
     * `buildLevelWorld` refused a clear list naming a `fallrock` tag ("nothing here builds their fall"), and the page's
     * clear list is the game's live `persistence_cleared`: L74's arrival button drops `fallrock@288,144` (tag 2), so
     * every later build of L74 (a re-entry in the same run, a staged arrival after it) refused a TRUE state. ON: the
     * rock is built fallen — a 16x16 Solid at its cell, `_active` (a publication cannot drop it again), on the run's
     * `fallenRocks` arm (`levelWorld` marks the roster row `postFall`, `levelRun.fallRockStateFor` builds it landed).
     * `FallRockLarge` stays refused outside the arena (L82's `bossrock`). OFF: the refusal, byte-identical.
     * ⚖ ON since the wave-14 flip, user 2026-10-12 ("All three ON"); `SEEDLING_FALLROCK_POSTFALL=0` opts out.
     */
    fallRockPostFall: true,
    /**
     * fidelity L74LEG624 D4 — THE CHASER FORECAST RE-CHOOSES A LAVARUNNER'S SPEED BY TERRAIN, as the live run does.
     *
     *     LavaRunner.as:82-92   after super.update(): switch(getState()) { case 1, 17: swim() (1); default: walk() (1.5) }
     *
     * K2 put the tail in `levelRun.stepChasersNow` and not in `chaserForecastNow`, so a preview's lavarunner kept the
     * speed it was seeded with across lava and water. Measured on L74 leg 624: the detour's certified preview and its
     * drive part at t53 (`lavarunner@208,96`, 243.26 vs 242.2 px); the drive is the game's (0 px). ON: the clone runs
     * the same tail. OFF: as before. ⚖ ON since the wave-14 flip, user 2026-10-12 ("All three ON");
     * `SEEDLING_FORECAST_SPEED_BY_TERRAIN=0` opts out.
     */
    forecastSpeedByTerrain: true,
    /**
     * fidelity L74ARRIVAL — A BUTTON UNDER A ROOM ARRIVAL PRESSES ON THE WORLD'S FIRST LIVE FRAME (`levelRun.advance`).
     *
     *     Button.as:27-39     update(): collideTypesInto(["Player","Enemy","Solid"], x, y, v) … activate = tempCheck
     *     FallRock.as:103-109 fall(): … Game.freezeObjects = true
     *     Game.loadlevel      the Player is added before the buttons and `World.addUpdate` prepends, so on the first
     *                         live frame `Button.update` reads the cell the player was BUILT in, before `Player.update`
     *
     * The model armed a button only from a POST-MOVE box (the end of a tick), so a world's first live frame never
     * pressed one: L74 from the L73 door lands on `button@288,128`, the game freezes on t1 and the model moved on t1
     * and froze on t2 (every leg-624 witness: Δy +0.8/−1.35 at t1–t2). ON: `firstTickInWorld` arms from the arrival
     * box before the pending-fall resolve (a boot, a door arrival, a death or ending reboot). OFF: byte-identical.
     * ON by default; `SEEDLING_ARRIVAL_BUTTON_ARM=0|1` for a node measurement.
     */
    arrivalButtonArm: true,
    /**
     * fidelity UNBILLEDGATE D2 — A SOLVE WHOSE DRIVE TOOK DAMAGE NO PLAN BILLED IS REFUSED (`solverBot.UNBILLED_DAMAGE`
     * reads this key, so the page, its solve worker and the divergence sweep's `contact_fidelity=` set it like every
     * switch here). OFF: `solveSegment` returns success on reaching its goals, whatever the drive took. ON: at success,
     * a `playerHits` row of the segment's own ticks that `forcedHits` did not bill, or any `playerDeaths` row, refuses it
     * with `obstacle.kind: 'unbilled-damage'` (tick, source, hit and death counts). ⛔ OFF by default: ON refuses steps
     * the route survey solves today (the slice report lists them); the flip is the user's licence.
     * `SEEDLING_UNBILLED_DAMAGE_GATE=0|1` for a node measurement.
     */
    unbilledDamageGate: false,
    /**
     * fidelity SMALLGAPS D1 — A BUTTON-DROPPED FALLROCK'S RELEASE STEP LANDS IN THE FROZEN TICK, NOT THE NEXT ONE
     * (`levelRun.advance`'s `pendingButtonFalls` branch).
     *
     *     Bot.as:3201         if (game.blackCover > 0 || Game.freezeObjects) { deadFrames++; return; }   — at the TOP
     *     FallRock.as:91-96   cameraTimer == 0 → Game.freezeObjects = false   — the rock updates BEFORE the Player
     *
     * The press frame is a live tape tick on which the player does not move; every freeze frame after it is DEAD to
     * the tape, and on the last one (the release) the player takes one step under the held keys — before the next
     * observation. So to the tape a button freeze costs the player NOTHING: one step per tick, no stall. The model
     * banked that step in `pendingFreeSteps`, which lands one tick late (the BobBoss rock's measured lesson), so it
     * stood one tick (t1 ON with `arrivalButtonArm`, t2 OFF) where the page's `Bot` reads no stall (leg 624: 136,
     * 135.2, 133.85). ⚠ The p4f chaser witnesses that read "frozen at t1" took their FIRST poll at each tick, 20 dead
     * frames into the 175-frame freeze; the `Bot`'s own observation (`botDrain`) at the same tick is 135.2. ON: the
     * step is taken inside the frozen tick under its held keys (the BobBoss rock's form). OFF: byte-identical.
     * ⚖ ON since the wave-16 harvest (user, 2026-10-14); `SEEDLING_BUTTON_FALL_RELEASE_STEP=0|1` for a node measurement.
     */
    buttonFallReleaseStep: true,
    /**
     * fidelity SMALLGAPS D2 — AN INTERMEDIATE WAYPOINT ON ICE IS PASSED, NOT PARKED ON (the walker:
     * `botDriverV2.waypointReached`, read by `drive` and `solverBot.previewWalk` alike).
     *
     *     Player.as:516-537   onIce → friction = slidingFriction (0.025), moveSpeed = slidingSpeed
     *
     * `hasArrived` asks "within tolerance AND stopped" of every waypoint. On ice a one-tick tap from rest coasts tens
     * of px, so a ±1 px STOP is reachable only by luck: L45 (120,72) limit-cycles x 117.3–122.9 for ~300 t (route
     * step 62 with the strike lapse ON, 748 t vs 386 OFF). ON: a waypoint that is not the walk's last, reached while
     * the player stands on ice, is reached at "within tolerance" whatever the velocity; the walk's final target still
     * needs the stop. OFF: byte-identical. ⚖ ON since the wave-16 harvest (user, 2026-10-14); `SEEDLING_WAYPOINT_SLIDE=0|1` for a node measurement.
     */
    waypointSlide: true,
    /**
     * fidelity SMALLGAPS D3 — A LAVA CHAIN'S ARM HITS THE PLAYER (`levelRun.stepLavaChainsNow`, the `"Player"` arm).
     *
     *     LavaChain.as:21,76-93   hitables = ["Player", "Enemy"]; reach(): … else if (hit is Player)
     *                             (hit as Player).hit(null, force 5, getHitPos → the chain's own point, damage 1)
     *
     * K2PREP transcribed the `"Enemy"` arm and left the player to `dangerMap`'s pricing, so the live run never billed
     * a chain: on L75 (sweep leg 633, `level_75 <- in_L74_16_144 -> exit:out_teleporter_64_224`) the game takes a hit at
     * t162 from `lavachain@80,80` (its west arm, 32–80 × 86–90) and is thrown 4.72 px west where the model walks on.
     * ON: every chain in the room steps its anim (with or without bodies), and an arm that touches the PRE-move player
     * box on an update `reach()` runs bills `applyPlayerHit` from the chain's point; an arm whose anim is unknown (a
     * skipped `Game.time`) touching the player is refused by name. OFF: byte-identical.
     * ⚖ ON since the wave-16 harvest (user, 2026-10-14); `SEEDLING_LAVA_CHAIN_PLAYER_HIT=0|1` for a node measurement.
     */
    lavaChainPlayerHit: true,
    /**
     * fidelity CEREMONYSHOVE D2 — A PICKUP CEREMONY'S PHASE A IS STEPPED FOR THE CHASERS AND THE PLAYER'S OWN LINES
     * (`levelRun.stepCeremonyLumpNow`), not spent as a lump.
     *
     *     Pickup.as:91-108   pick_up(): Game.freezeObjects = true; specialTimer-- … (150 frames, then the text)
     *     Player.as:529-532  addShield(); shieldBump(); checkDrowning(); freezeStep();   ← ABOVE the gated move
     *     Player.as:1697     shieldBump(): if (shieldObj && v.length > 0) … o.knockback(shieldForce, (x, y))
     *     Enemy.as:247       knockback(): v += 5·unit(body − player)            ← no freeze gate
     *     Enemy.update       terrain switch, Mobile.death()'s fade, hitUpdate()  ← no freeze gate (the move is gated)
     *
     * The player's `v` is frozen non-zero, so a body inside the moving shield box is shoved on EVERY dead frame; the
     * game's chasers drain their i-frames and finish a death fade through the same frames, and so does the player's
     * own `hitUpdate`. MEASURED on p4f (`ceremonyshove-l30-*`): the dead frames fall between the observations one and
     * two ticks after the ceremony starts, and they shove 149 times (745.0 px/tick = 149 × 5 on two witnesses).
     * ON: those frames are stepped there (chasers, the shove, the player's i-frame), the dialogue's frozen ticks step
     * the chasers too, and `assertNoCeremonyBesideLiveChaser` stands down for what is now stepped. OFF: byte-identical.
     * ⚖ ON since the wave-16 harvest (user, 2026-10-14); `SEEDLING_CEREMONY_SHOVE=0|1` for a node measurement.
     */
    ceremonyShove: true,
    /**
     * fidelity LAPSECOST D2 — THE FLYER IS STEPPED (`chasers.CHASERS.flyer`, bridged under this key).
     *
     *     Flyer.as:58-69   p = collidePoint("Player", x, y + 10); if (p) play("fall");
     *                      if (fall) { v = 0; if (p && frame == droppedFrame) p.hit(null, dropForce, (x,y), damage); hitUpdate(); }
     *                      else super.update()          — Bob's chase to the player + targetOffset (0,-10), moveSpeed 1
     *     Flyer.as:45,83   solids = new Array(); hitPlayer() {}   — it flies through everything, and contact is harmless
     *
     * OFF the model never stepped a Flyer: the danger map priced it as a static body at its PLACEMENT, so a plan could
     * walk under a flyer that had chased it. MEASURED (sweep leg 773, L105, the lapse ON): `flyer@104,8` hovers above
     * the walk from t96, its "fall" reaches frame 10 at t103 and drops on the player (game `hits` 0 → 2, Δy +0.82), where
     * the model billed nothing. ON: the flyer chases, falls and drops as above (run and forecast), and the danger map
     * prices its drop (timed) instead of a placement. ✅ ON by default (the BeamTower trio flip, 2026-10-18); `SEEDLING_FLYER_LIVE=0|1` for a
     * node measurement.
     */
    // ⚖ ON with `beamTowerDrift` and `beamTowerBeamHit` since planning-9's flip (user "BeamTower trio", 2026-10-18).
    flyerLive: true,
    /**
     * fidelity BEAMTOWER D1 — THE BEAM TOWER'S SOLID DRIFTS WITH ITS `y` (`beamTower.stepBeamTowerFrame`).
     *
     *     BeamTower.as:53-56    if (Game.freezeObjects) return;          — the drift is skipped on a frozen frame
     *     BeamTower.as:100-103  y += 0.3 * Math.sin(Game.worldFrame(100, 2) / 100 * 2 * Math.PI);
     *     BeamTower.as:43-44    setHitbox(16, 32, 8, 24); type = "Solid"; — the box rides on `y`
     *
     * OFF the model held the tower's 16x32 Solid at its placement. Over a 90-update `Game.time` period the drift
     * spans 8.6 px, and where it sits depends on the `Game.time` at the visit's first live update (the staging's seam
     * time). MEASURED (LAPSECOST D2, leg 773 `flyerLive` plan, L105): the game's player holding `left` is blocked at
     * x 66.04 from t205 by `beamtower@48,40`, risen ~4.7 px, where the model walked through. ON: the run steps every
     * tower once per tick in its update slot (`Game.time` = `clock.now()`, no drift on a frozen tick), and the
     * tower's Solid is `liveRectOf`'s `beamTowers` arm. ✅ ON by default (the trio flip, 2026-10-18); `SEEDLING_BEAMTOWER_DRIFT=0|1`.
     */
    beamTowerDrift: true,
    /**
     * fidelity BEAMTOWER D3 — THE BEAM TOWER'S BEAM HITS THE PLAYER IN THE RUN (`levelRun.stepBeamTowersNow`).
     *
     *     BeamTower.as:57-95   if ((frame - 1) % 2 == 1) { rect = getRect(direction);
     *                            p = collideRect("Player", rect…); if (p) { p.hit(null, 5, (x, y), 1); Game.shake = 15; } }
     *
     * OFF the run never billed a beam: only the danger map priced it (`phaseHazardHit`, LADDER2), so a walk the
     * solver did not plan through a beam (an arrival) took the game's hit unmodelled. MEASURED (LAPSECOST residue 3,
     * leg 773's witness): on the first L104 tick after the crossing, `beamtower@16,56`'s UP beam (x 22..26, y 0..53)
     * takes the player at (24, 39.2): `hits` 1, Δy −4.275. ON: the run steps the tower's anim and fires the beam on
     * the player's PRE-move box, inclusively (`Entity.collideRect`), from the tower's pre-drift point; the shake is the
     * `beamTowerBeam` writer. ✅ ON by default (the trio flip, 2026-10-18); `SEEDLING_BEAMTOWER_BEAM_HIT=0|1`.
     */
    beamTowerBeamHit: true,
    /**
     * fidelity SPINNINGAXE D1 — A SPINNING AXE HITS THE PLAYER (`levelRun.stepSpinningAxesNow`).
     *
     *     SpinningAxe.as:48-63   update(): angle += spinRate; p = collideLine("Player", hub → hub + 32·(cos a, sin a))
     *                            || collideRect("Player", hub ± 6, 12×12); hitPlayer(p, a)
     *     SpinningAxe.as:65-76   hitPlayer(): p.hit(null, force 5, the foot of p on the blade 2 updates back, damage 1)
     *
     * Only `dangerMap` priced the axe (`hazards.axeHitsPlayer`, at the visit's update count in transit); the live run
     * never billed it. MEASURED (survey step 163, L75, at `e967758748`): the 366-t plan is hit on the game at t160 at
     * (86.05,132.60) by `spinningaxe@80,144` (rate −6, its blade at update 160 on the pre-move box) and the model walks
     * on. ON: every axe in the room keeps a per-world update counter (restarted at every rebuild: a door, a death, an
     * ending reboot) and bills `applyPlayerHit` from `hitPlayer`'s point when its blade or hub touches the PRE-move
     * box; a count it cannot vouch for (a frozen tick or a non-load dead-frame span in the visit) with the player
     * within the axe's reach is refused by name. OFF: byte-identical. ✅ ON by default since the user's axe flip (2026-10-18, with axeTimingRung + axeGateTransit + spinningAxePlayerHit
     * together);
     * `SEEDLING_SPINNING_AXE_PLAYER_HIT=0|1` for a node measurement.
     */
    spinningAxePlayerHit: true,
    /**
     * fidelity SPINNINGAXE D2 — A PHASE DODGE'S PARTIAL STALL IS RE-PROBED (`solverBot.walkToUnder`).
     *
     * The ladder's phase arm (a lava chain or a beam tower dodged by its clock) keeps a stall whose walk then meets a
     * NON-phase danger as `partial`, drives the stall, and returns the rest of the corridor. The walk executor walked
     * that rest without probing it: survey step 163 (L75, `e967758748`) stalls for `lavachain@96,48` at t0 with
     * `partial: [spinningaxe@80,144]` and is certified into the axe's blade at t160 (the game takes the hit). ON: the
     * rest is probed from the stall's end and a hit climbs the ladder again. OFF: byte-identical. ✅ ON by default since
     * the reprobe + jam flip (with `crusherJamAware`: the re-probe alone refuses L107 at its jammed crusher's lane);
     * `SEEDLING_PARTIAL_DODGE_REPROBE=0|1` for a node measurement.
     */
    partialDodgeReprobe: true,
    /**
     * fidelity L40CONTACT D1 — A LIVE SPINNER IS A WALL TO A CHASER WHOSE `solids` HOLD "Enemy".
     *
     *     Enemy.as:58     type = "Enemy"                        — a Spinner is one, alive, for its whole visit
     *     Bob.as:39       solids.push("Enemy")                  — Bob / Puncher sweep against it (BobSoldier: no)
     *     Game.as:2276,2416  bob added before spinner; World.addUpdate PREPENDS — the spinner moves FIRST each tick
     *
     * OFF the chaser's "Enemy" walls were the static census bodies and the ice turrets only
     * (`levelRun.chaserStaticEnemyBoxesNow`), so a bob walked through a live spinner. MEASURED (hammer CW, staging A's
     * sword prefix, p4f): at t1801 the game stops `bob@736,752` dead at (743.929, 753.416) while `spinner@880,848`
     * crosses it heading south; the model walked it on. ON: the live sweep (`stepChasersNow`) meets every live
     * spinner where this tick's spinner step left it, and the forecast (`chaserForecastNow`) steps its own copy of
     * the spinners beside the chasers (the press's hits on a spinner are not forecast). ⛔ OFF by default (no
     * licence); `SEEDLING_CHASER_SPINNER_WALLS=0|1` for a node measurement.
     * ON since the BOBIFRAME flip (⚖ user 2026-11-11): the game witness `fixtures/bobiframe-witness/` (p4g, 0 px).
     */
    chaserSpinnerWalls: true,
    /**
     * fidelity CORRIDOR D2 — THE WALK'S CORRIDOR PRICES THE LIVE WALLFLYERS AND DRILLS AT THE TICKS IT PASSES THEM.
     *
     *     WallFlyer.as   launches along `decideMotion`'s vector when the player crosses its 48 px trigger ray
     *     Drill.as       hops a tile toward a player within `runRange` 48 whose line of sight is clear
     *
     * Both are PLAYER-COUPLED and the run steps both live, but the danger map had no arm for either: it priced their
     * `.oel` PLACEMENTS (`staticEnemyDanger`), so a walk the corridor probe called clean was hit by a flyer that had
     * launched across it or a drill that had hopped onto it. MEASURED at e967758748 (survey steps 47, 53, 114; sweep
     * legs 262, 265, 283, 302, 696, 698, 703; the game takes each hit at the model's tick). ON: `previewWalk` steps the
     * room's wallflyers and drills against the previewed player (`run.corridorBodyForecast`, the live steppers on
     * clones) and the corridor probe prices each sample's contact (`dangerMap.corridorBodyDanger`), so the walk
     * executor's ladder routes round them or refuses by name. `SEEDLING_CORRIDOR_BODY_PRICING=0|1` for a node
     * measurement. ⛓ CORRIDORFLIP D1 (wave 42): ON on the measurement branch ONLY — ⛔ NOT LICENSED; the planner takes
     * the flip to the user with the slice report's mover table (`seedling-fidelity-corridorflip.md`).
     */
    corridorBodyPricing: true,
    /**
     * fidelity SEALDOOR D2 — THE FINAL DOOR OPENS ON APPROACH, AND THE SOLVER STEPS IT (`solverBot`'s `approach` verb).
     *
     *     FinalDoor.as:47-68   talkedToWatcher = !Game.checkPersistence(0, 114); within `seeDistance` 32 the first
     *                          frame adds a SealController (181 dead frames); the next, with
     *                          `SealController.hasAllSealParts() && talkedToWatcher`, plays "open"
     *     FinalDoor.as:79-88   `animEnd` removes the door; `removed()` clears its tag {113,0}
     *
     * The RUN has stepped the door since R6 slice 6c (`levelRun.stepFinalDoorsNow`, game-recorded as `r6-final-door`
     * and its unspoken-Watcher control), but the solver had no row for `solid:finaldoor`, so a corridor through it
     * refused as an ITEM gate and its clear-tag as `no-verb` (sweep 38926058850: L113 legs 804-806, 811-813, 818-820).
     * ON: `refineStrategy` selects `approach` for the door; the resolver reads both predicates from the run's OWN
     * state (`run.finalDoorGate`: the save's last seal slot, the {114,0} clear) and refuses by name, saying which one
     * fails, when the door cannot open; otherwise it walks into the 32 px circle, holds toward the door through the
     * ceremony and the open, and waits out the 56-tick animation and the one-tick `updateLists` fencepost. ✅ ON by
     * default since the user's flip (2026-10-17: measured under real seal delivery, js §5.86, L113 legs
     * 810/811/817/818/824/825 failed → done on the game); `SEEDLING_SEAL_DOOR_APPROACH=0|1` for a node measurement.
     */
    sealDoorApproach: true,
    /**
     * fidelity ARROWLANE D2 — AN ARMED LANE IS CROSSED, AND THE ARROWS THAT REACH THE WALK ARE BILLED
     * (`arrowLaneCrossing.js`, `solverBot.walkToUnder`).
     *
     *     ArrowTrap.as:31-62   armed: three arrows (x−4, x, x+4), v (0, 5), every 11 updates
     *     Arrow.as:42-58       a Player takes `hit(null, 5, (x, y))`; any hitable stops the arrow
     *
     * ⚖ The user (2026-10-16): "arrows aren't supposed to be dodgeable" — no dodge, gap or timing policy. OFF the
     * danger map priced an ARMED lane at every horizon to the floor, so a walk that started in one (L16's arrival from
     * L17) was refused by the gate and one that ended in one (L16's `stairsdown@112,64`) by AVOID's A*. MEASURED
     * (sweep 38926058850): 17 failing L16 legs. ON: where the crossing is forced (start or aim in a lane, or the lanes
     * separate them), the lanes and their arrows leave the walk's danger questions, the corridor is driven on a fork
     * with the run's own arrows, and the hits are billed as forced hits (`forcedHits` row `arrow-lane`, the forced-hit
     * budget). ⛔ OFF by default (no licence); `SEEDLING_ARROW_LANE_CROSSING=0|1` for a node measurement.
     */
    arrowLaneCrossing: false,
    /**
     * fidelity AXETIMING D2 — THE AXE TIMING RUNG: A SPINNING AXE'S GAP, CROSSED ON ITS CLOCK AT DASH SPEED
     * (`solverBot`'s AXE arm, `axeTimingCrossing`).
     *
     *     SpinningAxe.as:49-63   angle += spinRate each update; collideLine hub→hub+32·(cos a, sin a), the 12×12 hub
     *
     * A point in the blade's reach is swept once a revolution, so a walk is hitless at some phase only if its angle
     * round the hub, relative to the blade's, turns by less than a revolution while it is in reach. MEASURED (sweep
     * 38926058850, legs 529/530; survey 152/183; L61 `spinningaxe@160,80`, rate 7, period 52): the walking corridor
     * turns 8.77 rad in 55 in-reach ticks, so the AXE arm's stalls are hit at every phase; walked with the sword's
     * dash chain it is in reach 19–25 ticks and 17–21 stalls are clean. ON: after the AXE arm's stall search and bent
     * corridors refuse, the rung searches stall × dash-chain phase, certifies the crossing with the probe's own
     * predicate (the danger map's transit blade on the PRE-move box, the question `spinningAxePlayerHit` bills),
     * drives it, and refuses by name if the run billed a hit. OFF: never asked, byte-identical. ✅ ON by default since the user's axe flip (2026-10-18, with axeTimingRung + axeGateTransit + spinningAxePlayerHit
     * together);
     * `SEEDLING_AXE_TIMING_RUNG=0|1` for a node measurement.
     */
    axeTimingRung: true,
    /**
     * fidelity AXETIMING D2b — THE WALK'S DECISION GATE TIMES A SPINNING AXE'S BLADE (`solverBot.axeGateTimed`).
     *
     * The gate a walk opens with asks the WAIT question, where an axe is its whole 32 px disc. MEASURED (sweep
     * 38926058850, leg 497, L54): the player arrives 16 px under `spinningaxe@128,432` (rate −2) and the gate refuses
     * before any corridor is planned, though the blade is far from the player and the goal is the door 8 px below. ON:
     * that gate prices each axe by its exact blade and hub at the walk's first transit sample (the probe's own
     * question); a count the visit clock cannot vouch for keeps the disc. OFF: byte-identical. ✅ ON by default since the user's axe flip (2026-10-18, with axeTimingRung + axeGateTransit + spinningAxePlayerHit
     * together);
     * `SEEDLING_AXE_GATE_TRANSIT=0|1` for a node measurement.
     */
    axeGateTransit: true,
    /**
     * fidelity DASHSTEP D2 — A STATUE'S TALK CIRCLE IS 32 PX, NOT THE NPC DEFAULT 24 (`endingChain.talkRangeOf`).
     *
     *     NPC.as:27        talkRange = 24 (the field's default)
     *     Statue.as:25     talkRange = 32 (the one class that overrides it; `statue1`, `statue2`)
     *     NPC.as:190-226   inRange = FP.distance(x, y, p.x, p.y) <= talkRange; an X release (keys[6], the SWORD key)
     *                      in range opens the dialogue, and `Game.freezeObjects` holds the player from the next update
     *
     * OFF the run's talker arm (`levelRun.stepTalkersNow`) and the strike policy's release guard (`talkGuard`, ⚖
     * ruling 53) tested every placed talker at 24, so a sword press released 24–32 px from a statue froze the player in
     * the game and not in the model. MEASURED (hammer's dash flip, sweep 39005482173 leg 7, L0 `statue2@184,160`): the
     * t99 dash press releases at t100 31.79 px from the statue; the game freezes the player at t102 (x 180.153, vx 2.90
     * unchanged), the model walks on (182.803). ON: the run opens the statue's dialogue there (the capture replays at
     * 0 px), and the guard keeps a planned release outside 32 px. Two statues exist (L0, L87). ✅ ON by default since
     * the user's flip (⚖ "Harvest, then flip it ON", 2026-10-17); `SEEDLING_STATUE_TALK_RANGE=0|1` for a node
     * measurement.
     */
    statueTalkRange: true,
    /**
     * fidelity AXEFORCEDU D2 — A SPINNING AXE'S FORCED U IS CROSSED AND ITS HITS BILLED (`axePricedCrossing.js`,
     * `solverBot`'s ladder after the forced-hit rung).
     *
     *     SpinningAxe.as:49-76   the blade sweeps every point of its reach once a revolution; hitPlayer: force 5, damage 1
     *     Player.as:336          20 i-frames after a hit
     *
     * MEASURED (sweep 39153416627 at `4667f7e353`; legs 603 L71 north, 636 L75 north, 774 L103): each corridor goes
     * round the hub against the blade, so no stall and no dash-chain phase crosses it clean, and the forced-hit rung's
     * input tree cannot reach the blade 47–153 ticks out (*"depth 3 needs 46,656 more fork steps than the budget's
     * 668"*). ON: when the AXE arm's corridor, entered at every phase of the axe (the doorstep stalls `0 … period − 1`,
     * × the dash chain's phases when the pass may dash), is hit in every member — the certificate — the members are
     * driven on forks, the run bills the hits (knockback, i-frames), and the fewest-billed one that reaches the goal
     * alive inside `FORCED_HITS`' budget is walked and billed as a forced hit. OFF: never asked, byte-identical. ⛔ OFF
     * by default (no licence); `SEEDLING_AXE_PRICED_CROSSING=0|1` for a node measurement.
     */
    axePricedCrossing: false,
    /**
     * fidelity WATCHERTALK D2 — THE WATCHER'S EVENT `{114,0}` IS EARNED BY TALKING (`solverBot.refineStrategy` → `talk`).
     *
     *     Watcher.as:40-49   type = "Watcher" — in no solids list, so the clear-tag finds no SOLID at (72,72)
     *     NPC.as:188-239     inRange = FP.distance <= 24 opens the dialogue on proximity (`keyNeeded` false while
     *                        the tag is set); each page is a release of X; `doneTalking()` writes `{114,0}` false
     *
     * OFF a clear-tag goal naming `watcher@72,72` (the AP event "talk to the Watcher") takes the `already-clear` arm,
     * because the Watcher is never in `world.solids`: the survey's L114 step "solves" in 4 ticks with the flag never
     * written (`watcherTalks` empty), and the JS runtime's pre-check (`clearTagVerbOf`) refuses the sweep's legs
     * `no-verb` on `solid:watcher`. ON the clear-tag binds the run's watcher, selects `talk`, walks to a talk stance,
     * pages the dialogue (`execTalk`) and finishes on `watcherTalks` + the `earnedClears` row. OFF: byte-identical.
     * ✅ ON by default since the user's flip (⚖ "Flip watcherTalkVerb", 2026-10-19); `SEEDLING_WATCHER_TALK_VERB=0|1`
     * for a node measurement.
     */
    watcherTalkVerb: true,
    /**
     * seedling-fidelity-housekeep D3 — THE WALKER'S PLANNER SEES A BEAM TOWER'S DRIFT (`botDriverV2.livePerVisitOpts`
     * carries the `beamTowers` family, and `plannerObstacleAt` forwards it on the named-key path).
     *
     *     BeamTower.as:100-103  y += 0.3 * Math.sin(Game.worldFrame(100, 2) / 100 * 2 * Math.PI);  — the Solid rides on `y`
     *
     * `beamTowerDrift` (ON) moves the tower's Solid in the run, and the solver's own plans read it through the run's full
     * bag (`liveBag: run.liveGeometryOpts()`). The walker's do not: `livePerVisitOpts` builds no `beamTowers` key, and
     * `plannerObstacleAt`'s named-key path forwards eight families only (`R8_NORMALIZE_LIVE_BATCH.plannerDropsSixFamilies`
     * lists `beamTowers` as dropped) — so the walker (`jsRuntimeWalker`), `synthesizeLegs` and the verbs' mid-leg probes
     * plan against the tower's PLACEMENT while the run walks into its drifted Solid. ON: both carry the run's drifted
     * rects (`liveGeometryOpts().beamTowers`). ⛔ OFF by default (no licence; measured movers in the housekeep report);
     * `SEEDLING_WALKER_BEAM_TOWERS=0|1` for a node measurement, and the sweep's `contact_fidelity` input for CI.
     */
    walkerBeamTowers: false,
    /**
     * fidelity BOMBBLAST D2/D3 — A BOMB'S EXPLOSION LANDS ON A BODY (`levelRun.drainBombBlastsNow`'s `"Enemy"` arm,
     * and the walk's chaser forecast).
     *
     *     Bomb.as:16            hitables = ["Player", "Enemy", "ShieldBoss"]
     *     Bomb.as:62            removed(): add(new Explosion(x, y, hitables, 24))   — int x, y; radius int(24 × 0.65) = 15
     *     Explosion.as:47-66    collideRectInto each type (the square), then FP.distance(origin, origin) <= 15:
     *                           Enemy → (c as Enemy).hit(4, new Point(x, y), 1)    — t "", force 4, damage 1
     *     Enemy.as:141-181      the five gates; a landed non-killing hit arms 30 i-frames and knocks back (atan2 from
     *                           the blast point, both components WHOLE); the killing hit does not knock back
     *
     * OFF a blast whose disc reached a stepped chaser or a spinner refused BY NAME (seedling-fidelity-bombpusher), and
     * it is reached: hammer BW's bombstand ON solve (leg 381) at t1294 (#10 on `bob@272,112`), and with the strike
     * lapse ON at t1339 (#11 on `spinner@192,160`). MEASURED on the game (`probe-seedling-bomb-blast-body.mjs`, the two
     * `bombblast-*` witnesses): t1294 #10 lands on a Bob (hits 0 → 1, knocked back) AND a Spinner (1 → 2) in one blast;
     * t1340 #11 on a Bob (1 → 2) and the player; t1339 (lapse ON) #11 KILLS a Spinner (2 → 3, no knockback, removed at
     * t1350). ON: the run lands the arm (`bombBlastHitChaser` / `bombBlastHitSpinner`, one `bombEvents` row
     * `what: 'body-hit'` per body) and the walk's chaser forecast steps the same blasts onto its own bodies (D3). A
     * static census body in the square (no stepped state) still refuses by name. OFF: byte-identical.
     * `SEEDLING_BOMB_BLAST_BODY=0|1` for a node measurement.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, WANDHOLD: "Flip both ON" / "Flip ON") turns it ON — the L40 pair with movingWait (WANDHOLD). Measured
     * (CI, main d3346cf784 + WANDHOLD): survey 0 verdict movers; the L38–L41 keyed sweep ×2 and a full sweep per arm: 368
     * failed → done, nothing else beyond known noise legs; probes standard ON green.
     */
    bombBlastBody: true,
    /**
     * fidelity APBOSSES D2 — THE R4 BOSS-REPORT AS3 (`apReportBosses.js`; PeerInfinity/Seedling `r4-boss-report`
     * @ `0eda15f785`, ⚖ user 2026-10-19 Q1–Q3: all seven bosses report, Bob is always fought, every map).
     *
     *     BobBoss.as:31, 188-197        KILLED_TAG 3; no `hasFire` guard; the final death clears {32,3}, then adds
     *                                   `Fire(…, BOSS_DROP_TAG)` only while {32,4} holds
     *     FallRockLarge.as:116-127      the landing adds the boss while {32,3} holds, else the Fire while {32,4}, else
     *                                   nothing (and `playerPosition` only with the boss)
     *     Fire.as:49-55, DarkSword.as:49-58   `removed()` grants NOTHING (the host does) and clears its own slot
     *     Witch.as:46-55                `doneTalking` adds the sword while `hasWand && checkPersistence(1)` in L12
     *
     * ON: the run reads {32,3} {32,4} {12,1} off its persistence (`run.persistenceHeld`), writes them in band, grants
     * neither item, writes no tag −1 slot ({31,29} {11,29}), and the build accepts the three slots as read; the
     * solver's Witch and Bob executors finish on the REPORT, never on the item. The six other bosses are unchanged
     * (their kills already clear their OEL tag). `SEEDLING_AP_REPORT_BOSSES=0|1` for a node measurement.
     *
     * ⛓ fidelity APFLIP (vendor/seedling `ccdf189776`, the p4g wasm) adds, all behind this one switch: the Totem gate
     * (`BossTotem.as:291`, `bossTotem.stepBossTotem`'s `allTotemParts`), the four boss rooms' persistence responses
     * (`levelWorld.AP_BOSS_PERSISTENCE_RESPONSE`, H2), the totem's kill banked, the L32 arena rock's Solid at the
     * entity's own placement (a delivered-set move), and the JS runtime's `bossreport` capability.
     * ⚖ ON (user 2026-10-19, "Launch now; ON in R7 merge"): flipped by APFLIP inside js-7's one combined landing with
     * the p4g gitlink, vendor/seedling `ccdf189776` and the rules arc's R4b; there is no OFF interim on main.
     */
    apReportBosses: true,
    /**
     * fidelity L40GUARD D2 — THE CHASER ARM'S APPROACH STANCE, FOR A BODY THE ROOM HOLDS AWAY FROM THE PLAYER
     * (`solverBot.deriveGuardApproach`, asked only after `deriveKillByChaser`'s two scans priced NOTHING).
     *
     *     BobSoldier.as:30,33   moveSpeed 0.8, runRange 80 — it chases only inside 80 px; no return-to-post
     *     BobSoldier.as:34,114  attackRange 32 — the spin begins at d < 33; the blade is 8..16 px out (:165-166)
     *     Player.as:929-950     getSlashRect — 16 px along the swing, 32 across: a strike lands from a cell the
     *                           blade does not reach (witnessed on the game at d 20.5, `l40guard-diag-strike`)
     *
     * L40's `bobsoldier@880,832` stands in the 16-px pocket under the chest. MEASURED on the game (three witnesses,
     * worst |Δ| 0): it DOES chase once the player is inside 80 px, but the pocket's west wall holds it and it leaves
     * only as `vy` allows, so it never arrives inside the arm's straight-line ceiling — and that ceiling's kill term is
     * `3 × killWindowTicks`, 3 ticks for a class with no die animation, not three landed hits through its i-frames.
     * ON, a scan that priced nothing asks a second question: the cells within the sword's reach of the body (the
     * player walks in, on the body's timing) plus the reachable leash cells, each previewed by the arm's own
     * instrument with a ceiling of the body's travel plus `hits` landed hits at `KILL_PRESS_CADENCE` plus the slack.
     * Its refusal names which of REACH / TIMING / LEASH failed. OFF: never asked, byte-identical.
     * ✅ ON by default since the user's flip (⚖ "Flip all four", 2026-10-19); `SEEDLING_GUARD_APPROACH_STANCE=0|1`
     * for a node measurement.
     */
    guardApproachStance: true,
    /**
     * fidelity L40GUARD D3 — A GOAL TILE INSIDE A LIVE BODY'S DANGER IS REFUSED BY NAME AT DETOUR AND THE FORCED-HIT
     * RUNG (`solverBot.coveredGoalRefusal`), instead of spending a via set whose every candidate ends on that tile
     * (MEASURED by hammer LB on L40 leg 414: DETOUR 3,480 units a pass, `crusher-fork` 2,376, ~98 left if both refuse).
     * OFF: never asked, byte-identical. ✅ ON by default since the user's flip (⚖ "Flip all four", 2026-10-19); 
     * `SEEDLING_COVERED_GOAL_REFUSAL=0|1` for a node measurement.
     */
    coveredGoalRefusal: true,
    /**
     * fidelity L40GUARD D4 (hammer LB hand-over #6) — AN UNCERTAIN SHAKE BAND OVER A BODY THAT STEPS THE SAME ON AND OFF
     * SCREEN IS STEPPED, NOT THROWN (`levelRun.shakeBandMootNow`): at rest (`v` 0), no i-frames, no player overlap, no
     * terrain arm under it, alive and not falling. The jiggle is still not modelled (⚖ 2026-10-10); the band's answer is
     * simply not needed. Any other body under an uncertain band still throws by name. OFF: never asked, byte-identical.
     * ✅ ON by default since the user's flip (⚖ "Flip all four", 2026-10-19); `SEEDLING_SHAKE_BAND_MOOT=0|1` for a node measurement.
     */
    shakeBandMoot: true,
    /**
     * fidelity L40GUARD D4 (hammer LB hand-over #7) — A SWORD SWING AT A SPINNER THROUGH A SOLID MISSES
     * (`levelRun.spinnerSwingBlockedNow`), as `Player.slash`'s `collideLine("Solid")` gate runs it (`Player.as:917`; the
     * drill's and the wallflyer's arms already model it): a `landed: false` press row instead of the LOS assertion's
     * throw. Witnessed on the game (`l40guard-spinner-los`). OFF: the assertion, byte-identical.
     * ✅ ON by default since the user's flip (⚖ "Flip all four", 2026-10-19); `SEEDLING_SPINNER_SWING_LOS=0|1` for a node measurement.
     */
    spinnerSwingLineOfSight: true,
    /**
     * fidelity IGNEOUS D2/D3 — THE IGNEOUS-TO-LAVA TILE (type 31) CRUMBLES (`igneousLava.js`, `levelRun.renderIgneousNow`).
     *
     *     Tile.as:390-433    inside render(), on screen only: the nearest Player within sqrt(512)/2 of the tile's
     *                        centre counts igneousCounter 8 → 0 and breaks on the 9th in-range frame; a breaking tile
     *                        steps igneousFrame every 9 frames and is `t = 17` (LAVA) at the 3rd — player or not
     *     Player.as:713-737  31 → 17 under a standing player is a state CHANGE: `inLava`, the lava death
     *
     * Witnessed on the game (p4g, the five `igneous-*` D1 tapes, sweep leg 649's among them: lava at the t38 render,
     * death t39). ON: the run steps every type-31 tile at the frame's render point and writes lava through the per-visit
     * tile overlay (`withTileWrites`); a dead span or an arrival the run does not step refuses by name; the solver
     * prices the tiles' clocks. OFF: no tile is stepped, byte-identical. `SEEDLING_IGNEOUS_LAVA=0|1` for a node
     * measurement.
     * ⛓ planning-9's flip (⚖ user, 2026-10-21, "Flip igneousLava ON") turns it ON. Measured movers (CI, wave-20 A/B): route
     * survey step 195 (L76) SOLVED 519 → 496 (the OFF walk dies on the game; the ON walk is witnessed at 0 px) and sweep
     * leg 649 failed → done (×2); every other survey step and the other 48 type-31 legs unchanged.
     */
    igneousLava: true,
    /**
     * fidelity LIGHTS (wave 20) — THE L69 LIGHTS FIGHT IS STEPPED (`lightBoss.js`, `levelRun.stepLightsNow`): the intro
     * NPC (an X release within 24 px opens it, the pages freeze the room, its removal spawns the six fliers), the
     * `LightBossController`'s three `worldFrame` patterns and their shots, the six `LightBoss` fliers (their contact and
     * the `LightBossShot`s billed on the player; a sword / spear press hits them, `Enemy.hit`, `hitsMax` 3), the
     * `LightBossTotem` Solid, and `endState()` (the {69,0} report and the exit Teleporter to L36). The solver's
     * `solid:lightbosscontroller` row (`lights`) fights it. OFF: nothing here runs, byte-identical.
     * `SEEDLING_LIGHTS_BOSS_FIGHT=0|1` for a node measurement.
     * ⛓ planning-10's flip (⚖ user, 2026-10-22, "Flip lightsBossFight") turns it ON. Measured movers (CI, A/B at main
     * e2b0f2b63f): the route survey (full) only L69 159 NO-EDGE → SOLVED 826 t (0 hits, hammer LD) and L36 160 NO-ARRIVAL →
     * SOLVED 50; sweep legs 607/608 done ×2 at leg_budget 240 s (OFF failed/unresolved); probes standard green.
     */
    lightsBossFight: true,
    /**
     * seedling-fidelity-bosskills D2 — THE KING OF FIRE (`lavaBoss.js`, L82) IS STEPPED: the 99-update cycle, the
     * LavaRunners (bridged chasers once they land), the LavaBalls and their reflection, the 120-update damage window
     * and the death's report `{82,0}`; the body leaves the solids at its removal; a WandShot flies through it; the
     * `solid:lavaboss` → `lavaboss` strategy executes the fight. OFF: no fight is built, the census body stays the
     * wall it always was, a press on it refuses as before and the strategy refuses by name — byte-identical.
     * ⛓ planning-10's flip (⚖ user, 2026-10-21, "Flip kingOfFireFight") turns it ON. Measured movers (CI, wave-22 A/B
     * at BOSSFORK): the 8 boss sweep legs (505–508, 664–667) done ×2; the route survey (full): L82 199/220 SOLVED.
     */
    kingOfFireFight: true,
    /**
     * seedling-fidelity-bosskills D3 — THE TENTACLED BEAST (`tentacleBeast.js`, L57): the wake, the seeded
     * `Math.random` spawns (the run's declared `rng` stream, as the Owl's), the tentacles' sit window and their
     * `hitRect`, the whirlpools, the death's report `{57,0}` and the mouth Teleporter. OFF: byte-identical.
     * ⛓ planning-10's flip (⚖ user, 2026-10-22, "Flip now, hitless later") turns it ON. Measured movers (CI, A/B at main
     * 3ac4f7751d): the route survey (full) L57 83/114 NO-EDGE → SOLVED 2060 t; L58 84/115 NO-ARRIVAL → REFUSED on the
     * tag-1 teleporter (the Yeti's; the talk goal and PITPORT pending); sweep 492–495 done ×2 (budget 240 s); probes
     * standard 11/11. ⚠ The committed variant may take one swipe (only deaths are rejected): a HITLESS-preference slice
     * is queued (⚖ user).
     */
    tentacleBeastFight: true,
    /**
     * fidelity ROPE (wave 22) — A ROPE IS CUT ON PURPOSE (`solverBot.resolveRopeStrategy` / `execRope`): the solver's
     * `solid:rope` row (`rope`), the PULL rung's swing stance and `execPull` asked by a `clear-tag` on the rope's own
     * tag (`{16,0}` `rope@32,16`, `{28,0}` `rope@160,64`) or by a rope across a frontier corridor (L39's
     * `rope@96,384`). The cut itself is the run's (`levelRun.pullRope`, R5 slice 10), witnessed on the game by
     * rules-2's rope-events game probe (it lands with `rules-rope-events`). OFF: no row, no verb — byte-identical (the survey's L39 steps keep "No
     * strategy row exists"). `SEEDLING_ROPE_CUT_VERB=0|1` for a node measurement.
     * ⛓ planning-9's flip (⚖ user, 2026-10-21, "Yes, flip it") turns it ON, landing as one integration with js rope-goal
     * and rules-2's `rules-rope-events` (which makes the cut an event the logic requires). Measured movers (CI, wave-22
     * A/B): survey L39 steps 73 / 164 change refusal text (REFUSED → REFUSED); the 28 rope-level sweep legs: 0 movers.
     */
    ropeCutVerb: true,
    /**
     * fidelity L1516 D2 — A CHEST'S PROBE LINE STOPS ONE PIXEL SHORT OF `toX` (`chest.chestProbeLine`).
     *
     *     Chest.as:63      collideLine("Player", x-originX+m, …, x-originX+width-2*m, …)   (m = 2)
     *     World.as:442     while (x < toX) collidePoint(…)       World.as:514  the end point: `precision > 1` only
     *
     * So the integer probes are px+2 .. px+11, not px+12. Witnessed on the game (p4g, `l15-chest-line-edge`): the
     * player climbing column 9 under L15 `chest@144,96` at x 157.98 (box left 155.98) touched no probe and STOPPED at
     * y 114.24 under the Solid; the model's px+12 probe opened the chest and walked through it. ON: the line ends at
     * px+11 (the keyLock's transcription). OFF: px+12, byte-identical. `SEEDLING_CHEST_PROBE_LINE_END=0|1` for a node
     * measurement.
     * ⛓ planning-9's flip (⚖ user, 2026-10-21, "Flip chest / pit switches") turns it ON. Measured movers (CI, wave-21
     * A/B): sweep leg 206 failed → done ×2; the route survey (full) and the 236 chest-level legs: 0 movers (crossed↔done noise).
     */
    chestProbeLineEnd: true,
    /**
     * fidelity L1516 D3 — AN ENCLOSED PIT IS ENTERED ACROSS A CORNER (`solverBot.enclosedPitCorners`, the reach-pit
     * executor). `Player.getState` reads one point a tick (`Player.as:679`), so a diagonal step jumps it across the
     * corner a floor cell shares with a pit whose four neighbours are pits (L16's (13,4), sweep leg 206). Witnessed on
     * the game (p4g, `l16-corner-pit-corner` / `-control`, 0 px). ON: the executor walks to a stance in a diagonal floor
     * cell and takes the corner step its preview found. OFF: the plan exemption alone, which cannot reach such a pit
     * (refused by name), byte-identical. `SEEDLING_ENCLOSED_PIT_CORNER=0|1` for a node measurement.
     * ⛓ planning-9's flip (⚖ user, 2026-10-21, "Flip chest / pit switches") turns it ON. Measured movers (CI, wave-21
     * A/B): sweep leg 206 failed → done ×2; the route survey (full) and the 236 chest-level legs: 0 movers (crossed↔done noise).
     */
    enclosedPitCorner: true,
    /**
     * fidelity IGFADE (wave 23) — THE IGNEOUS-TO-LAVA TILES COUNT THE DEAD FRAMES' RENDERS (`levelRun.renderIgneousStepped`).
     *
     *     Engine.as:69-93,155-177  `update(); render();` — a frame the bot counts DEAD still renders
     *     Engine.as:77,242-252     the world swap lands at the END of an update, so that frame's render is the NEW world's
     *     Game.as:880-889          the fade's 20 dead updates skip `super.update()` but run `view()`
     *
     * So a visit's tiles take 1 + `LOAD_FADE_FRAMES` = 21 renders at the arrival before its first live one, and a
     * freeze, a pickup's phase A or a Help renders them once per dead frame at the frozen position. Witnessed on the
     * game (p4g, `igneous-l76-fade-stand` / `-86`, `igneous-l74-phase-a`). ON: those renders are stepped and the two
     * interim refusals (an arrival in range, a dead span while a tile counts) go, except for the spans that move the
     * player, which still refuse by name. OFF: the `igneousLava` interim, byte-identical.
     * `SEEDLING_IGNEOUS_DEAD_FRAMES=0|1` for a node measurement.
     * ⛓ planning-10's flip (⚖ user, 2026-10-21, IGFADE "Harvest + flip ON") turns it ON. Measured movers (CI, wave-23
     * A/B): the route survey (full) 0; the L76 sweep legs ×2: 0 (leg 650 flips with the seam time alone, ON = OFF in a
     * node seam sweep of its captured request).
     */
    igneousDeadFrames: true,
    /**
     * fidelity ROPESTANCE (wave 23) — A ROPE IS CUT BY THE SPEAR AND BY FIRE TOO (`solverBot.ropeCutWeapons`). The game
     * cuts a `RopeStart` from all three weapons through `Player.genericHit` → `RopeStart.hit()` (`Player.as:1095-1097`):
     * the sword's slash (reach gate, LOS waived for a Rope), the spear's 32x5 thrust rect (`spear()`: no reach gate and NO
     * line test at all) and fire's 32x32 area with its 16 px radius cut (`fire()`). The run models all three
     * (`levelRun.pullRope`). ON: with the selected slot NOT the sword, the `rope` verb and the PULL rung derive a spear
     * stance (a facing whose `spearRect` covers the rope) or a fire stance (`auditFire` reaches it, nothing else), and
     * press through the existing executors (`runSpear` / `runFire`), selecting a held weapon's slot when the selected one
     * cannot cut. OFF: a swordless run refuses by name, byte-identical. With the SWORD selected nothing changes either
     * way. `SEEDLING_ROPE_CUT_ANY_WEAPON=0|1` for a node measurement.
     * ⛓ planning-10's flip (⚖ user, 2026-10-21, ROPESTANCE "Harvest + flip ON") turns it ON. Measured movers (CI, wave-23
     * A/B): the route survey (full) 0; the 28 rope-level sweep legs ×2: 0. The L28 Spear from the L25 side still refuses
     * by name on the unstepped-drill INTERIM (`unsteppedDrills`) until fidelity DRILL models mixed-room drills.
     */
    ropeCutAnyWeapon: true,
    /**
     * fidelity DRILL (wave 24) — EVERY DRILL OF A ROOM IS STEPPED, BESIDE ITS OTHER ENEMIES (`levelRun.drillStateFor`).
     * `drillLive` admits a drill only where it is the room's ONE census enemy (L88), because `Drill.solids` adds
     * "Enemy" (`Drill.as:35`) and a lone drill's "Enemy" term meets nothing. The atlas holds two other drill rooms: L28
     * (two drills and a bobsoldier) and L91 (one drill and three bobs), whose drills the model never moved (measured on
     * p4g by ROPESTANCE: `drill@128,96` hopped onto the player at t59, the model saw nothing). ON: those drills are
     * stepped too, in the game's update order (the LAST placement first), and a hop's `collideTypes(solids, …)` reads
     * the "Enemy" bodies at their live positions (the other drills where this tick left them, the chasers where the
     * previous tick did, the static census boxes); a census body the run does not step is refused by name when a hop
     * asks for it. A chaser whose list carries "Enemy" (the bobs) meets the live drills too. `solverBot.unsteppedDrills`
     * (ROPESTANCE's interim) returns none. OFF: byte-identical. `SEEDLING_DRILL_MIXED_ROOMS=0|1` for a node measurement.
     * ⛓ planning-10's flip (⚖ user, 2026-10-21, DRILL "Harvest + flip ON") turns it ON. Measured movers (CI, wave-24
     * A/B): the route survey (full) only step 127 (L88)'s refusal WORDING (REFUSED → REFUSED, now naming the drill); the
     * 19 drill-room sweep legs ×2: 0 verdict movers. The escape cache needs no digest move (hammer's reach analysis; XC
     * verify 0 mismatches on the hammer producers ON).
     */
    drillMixedRooms: true,
    /**
     * fidelity YETI (wave 25) — THE YETI'S `doneTalking()` OPENS L58's TAG-1 TELEPORTER (`levelRun`'s talker arm,
     * `solverBot`'s clear-tag `yeti` arm).
     *
     *     NPCs/Yeti.as:40-50   doneTalking(): super; if (!createdPortal) { createdPortal = true;
     *                          Game.setPersistence(tag, false); Game.setPersistence(1, false); }
     *     Teleporter.as:89-94  update(): checkDeactivated() EVERY frame — a cleared tag opens it in the same visit
     *     NPCs/NPC.as:119-126  check(): a cleared tag REMOVES the NPC — but only when a `Game` is built (a revisit)
     *
     * ON: the talk is run (no longer refused by name): both writes land on the run's ledger at the close (`done` OR
     * `left`, the `talking` setter's two callers), `{58,1}` is applied MID-VISIT (the teleporter re-reads it) and the
     * Yeti's own `{58,0}` is banked for the next build (`NPC.check()`, which also needs the `despawn` response the
     * switch adds for `yeti`); the solver's clear-tag on `{58,1}` / `{58,0}` naming `yeti@56,56` talks it out. OFF:
     * `PLACED_NPC_TALK.yeti` stays REFUSED and every build/run is byte-identical. `SEEDLING_YETI_TALK=0|1` for a node
     * measurement.
     * ⛓ planning-10's flip (⚖ user, 2026-10-22, "Yes, please do the flip") turns it ON. Measured movers (CI, wave-25 A/B):
     * the route survey (full) 0; the L58 sweep leg ×2: 0 (done both arms); probes standard 11/11. Inert on the route until
     * rules-2's Yeti talk goal exists, and L58's door then refuses `unmodelled-pit-teleporter` (a queued model row).
     */
    yetiTalk: true,
    /**
     * fidelity MASKS (wave 25) — THE RUN'S `collideLine("Solid", …)` SAMPLES THE "Solid" PIXELMASKS, AND THE SWING AT A
     * CHASER ASKS IT (`levelRun.collideLineSolid`'s `{masks}`, DRILL's sampler). FlashPunk's `World.collideLine` asks
     * `collidePoint` per sample, and an entity with a `Pixelmask` answers from its opaque pixels: a `CliffSide`, a
     * `Building`, a `TreeLarge`, a `SnowHill` and the `TentacleBeast` body are type "Solid" (an `OpenTree` is NOT: it
     * extends `Tree`, type "Tree" — measured on p4g). ON: the lone drill's trigger (`Drill.as:86`) and the swing's line
     * at a drill, a wallflyer, a tentacle (the beast's by-name interim retires) and in the corridor body forecast sample
     * the masks, as the solver's chaser / drill mirrors do; and the chaser arm of `applyThrust` (bob, jellyfish,
     * bobsoldier, puncher, lavarunner…) gains `Player.slash`'s line (`Player.as:917`), boxes and masks, which it never
     * asked (measured on p4g: `mask-l65-wall`). OFF: byte-identical. `SEEDLING_PIXEL_MASK_SIGHT_LINES=0|1` for a node
     * measurement. NOT here: the spinner family (the hammer arc's forecast and strike line and the executor that must
     * agree with them; L92 holds a spinner beside CliffSides — handed over), the other boss arms (no mask in their rooms),
     * and every "Player"-type line (a spinner's hammer, a wallflyer's ray, the BobBoss swords, a chest's probe), which
     * never meets a mask. No crusher shares a level with a mask (`assertCrusherSolidsBound` still refuses that case).
     * ⛓ planning-10's flip (⚖ user, 2026-10-22, MASKS "Harvest + flip ON") turns it ON. Measured movers (CI, wave-25 A/B
     * on ubuntu-24.04): the route survey (full) 0; the 356 chaser-room sweep legs ×2: 0 settled (a 240 s keyed re-run
     * settled 201/210/387/404/776 as noise or slow); probes standard ON 11/11. seedlingRobust's {sword} L16 plan 878 → 882 t.
     */
    pixelMaskSightLines: true,
    /**
     * fidelity SPEARRECT (wave 25) — THE SPEAR'S TEST AS THE GAME RUNS IT, FOR EVERY SPEAR ARM (`presses.spearHitRect`,
     * `presses.pressRectTouches`). `Player.spear()` (`Player.as:954-992`) collects every hitable under a 32x5 rect
     * whose origin is `int` (`spearX`/`spearY` are `int` getters) with `Entity.collideRect`'s INCLUSIVE edges, calls
     * `genericHit` with NO reach gate and NO line test, and runs again on T+3 and T+5 (`spearDelayMax` 1). The model's
     * spear used the float `spearRect` with strict edges, borrowed `slash()`'s 16 px reach and line of sight in most
     * arms, and tested once (fidelity DRILL and LIGHTS modelled the game's rule for the drills and the fliers alone).
     * ON: `levelRun.applyThrust` tests a spear thrust by the game's rect for every arm, waives the reach and the line
     * for the spear (the hammer arc's static arm keeps its call site — a hand-over), and re-runs the whole thrust on
     * T+3 / T+5 from the live position in the latched direction (DRILL's and LIGHTS' own repeat lists stay empty), and
     * hands `genericHit` the spear's own `spearForce` 7 (every arm passed `swordForce` 5; the tentacle arm the sword's
     * damage too); the solver's spear stances (the block push, `runSpear`, the rope, the light pole, the turret) ask the
     * same rect. Witnessed on p4g at 0 px (`fixtures/spearrect-witness/`: a T+3 hit, a hit past 16 px, a corner touch,
     * a far edge, a truncated origin).
     * OFF: byte-identical. `SEEDLING_SPEAR_GAME_TEST=0|1` for a node measurement.
     * ⛓ planning-10's flip (⚖ user, 2026-10-22, SPEARRECT "Harvest + flip ON") turns it ON. Measured movers (CI, wave-25
     * A/B on ubuntu-24.04): the route survey (full) ON = OFF; the 43 spear-holding sweep legs ×2: 0 settled; probes
     * standard ON/OFF + spearrect green. The press ledger gains the T+3 / T+5 rows (`repeat: 2|4`).
     */
    spearGameTest: true,
    /**
     * fidelity DRILLKILL (wave 26) — THE SOLVER KILLS L28's DRILLS FIRST, THEN CUTS THE ROPE (`solverBot.
     * execDrillKillsFirst`). ⚖ The user (2026-10-22): *"The intended solution is to fight the drills first."* With
     * `drillMixedRooms` every L28 drill is stepped, and the rope cut's stances from the L25/L26 arrivals lie in a drill's
     * 48 px run range: the spear refused from both (`drill@128,96` t59, `drill@80,96` t31), Fire from L26. ON: before a
     * `rope` clear-tag whose stance (or the planned walk to it) gives a live stepped drill its trigger (`runRange`, the
     * masked "Solid" line), the solver kills that drill with a held sword or spear — a pre-stance 56 px out on one axis,
     * a creep until the drill hops (once to 32 px, once to 16 px), a press each time `hitsTimer` runs out (sword 3
     * hits, spear 2: `Enemy.hitsMax` 3, `spearDamage` 2), the removal waited out — and then plans the cut. FIRE CANNOT
     * KILL A DRILL (`Enemy.hit`: `hitByFire` is false and `Drill` never sets it; `fireDamage` 0) — a Fire-only run whose
     * stances a drill covers is refused BY NAME on that. The key also carries one transcription the p4g witnesses found:
     * `endAnim`'s "die" case plays `""` (`drill.stepDrillGraphic`), which the L88 skin golden reads. OFF: byte-identical.
     * `SEEDLING_DRILL_KILL_FIRST=0|1`.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, DRILLKILL "Harvest + flip ON") turns it ON. Measured movers (CI, main
     * 45e27e95e8 + the slice): the route survey (full) ON = OFF; the 8 L28 sweep legs ×2 per arm (240 s): done in all four;
     * probes standard ON green.
     */
    drillKillFirst: true,
    /**
     * fidelity REMBODY (wave 27) — A BODY REMOVED THIS FRAME STILL BLOCKS THE BODIES THAT UPDATE AFTER IT, UNTIL THE FRAME
     * ENDS. `World.remove` (`net/flashpunk/World.as:118-124`) only queues the entity in `_remove`; `World.updateLists`
     * (`:895-911`) takes it out of the type lists after `World.update` has run every entity. So the chaser whose
     * `Mobile.death` fade ends this frame (`FP.world.remove(this)`, `Mobile.as:68`) — or a bulb whose "die" ends — is still
     * an "Enemy" in `collideTypes(solids, …)` for every body stepped after it this frame (`Bob.solids` and
     * `LavaRunner.solids` carry "Enemy": `Bob.as:39`, `LavaRunner.as:43`). ON: `stepChasersNow` and its mirror
     * `chaserForecastNow` keep each body removed in this frame as a sibling wall for the rest of that frame (`removed`
     * is still set at once: every other reader is unchanged). OFF: the body stops blocking at once (byte-identical).
     * Witnessed on p4g (SKINSWING's `skinswing-l71-resite`: t63, three bodies removed, the game's `lavarunner@64,192`
     * held at y 203.303 — ON reproduces it to the end of the tape at 0 px). `SEEDLING_REMOVED_BODY_BLOCKS=0|1` for a node
     * measurement. NOT here (named in the REMBODY report): the other families' removals (drill, wallflyer, turret,
     * spinner, the static bodies) as walls to a mover stepped after them in the same frame.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, REMBODY "Harvest + flip ON") turns it ON. Measured movers (CI, main
     * b749d62c4a + the slice): the route survey (full) ON = OFF; 220 chaser-pair-room sweep legs ×2 per arm: 0 settled;
     * probes standard ON green.
     */
    removedBodyBlocks: true,
    /**
     * ⛓ seedling-fidelity-slowfix D-A (wave 27) — THE LIGHTS VERB'S SORTIE PORTFOLIO (`lightsVerb.execLights`). The verb
     * picks each sortie greedily (the earliest wait that lands, the most hits, the fewest ticks), and its ties fall to the
     * candidate order (`back` before `!back`). The fight's length is chaotic in that choice: across ten arrival clocks
     * (seam.time ±60) the spear solve runs 324..473 t either way and neither order wins on average (MEASURED; the
     * forecast equals the live run at every plan — the forecast is not wrong, the greedy is). At the committed
     * `lights-solve-spear` staging with `spearGameTest` ON the first tie (t165, `left3` back vs not) lands the 494 t fight
     * where OFF's forecast had only the one candidate and ran 361 t.
     * ON: before the fight's first decision the verb ROLLS OUT the whole fight in its own forecast once per tie order
     * (`LIGHTS_VERB.tieOrders`), and executes the shortest (the current order wins a tie) — never longer than the greedy
     * alone, since that greedy is one of the rollouts; each plan is still checked against the live run, as before.
     * A rollout carries the forecast ACROSS plans, which exposed one forecast fault the greedy never reads (it re-clones
     * from the run at every decision): a spear press set the sword's `slashTimer` (20) and `slashing`; `set spearing`
     * sets neither (`Player.as:810-822`), so ON the spear's press leaves both alone. Measured at the committed staging:
     * the spear solve 303 t (rollouts 421 | 239; `lights-solve-spear-portfolio`, recorded on p4g at 0 px), the sword's
     * two rollouts tie (507 | 507) and it plays `lights-solve-sword` unchanged.
     * Two EXACT prunes ride the switch and pay for the second rollout (a sortie that has landed nothing by its last test
     * is rejected either way; the first dodge unhit to the horizon scores Infinity, which nothing beats): the same answers
     * on all twenty perturbed solves, and the portfolio solve costs less than the greedy alone (15 s vs 23-27 s, node).
     * Without them both L69 sweep legs ran out the 90 s leg budget ON (×2, local).
     * OFF: byte-identical. `SEEDLING_LIGHTS_SORTIE_PORTFOLIO=0|1` for a node measurement.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, SLOWFIX "Harvest + flip ON") turns it ON. Measured movers (CI, main
     * b749d62c4a + the slice): survey full ON = OFF; the L69 legs ×2 per arm done (ON 38–85 s vs the 90 s budget —
     * thin headroom); probes standard ON green; the L69 spear solve 494 → 303 t (`lights-solve-spear-portfolio`).
     */
    lightsSortiePortfolio: true,
    /**
     * fidelity HITLESS (wave 27, ⚖ user 2026-10-22 "Flip now, hitless later") — THE TENTACLED BEAST'S FIGHT PREFERS A
     * VARIANT THAT TAKES NO HIT (`solverBot.execTentacleBeast`). The fork (BOSSFORK) committed the FIRST
     * `TENTACLE_BEAST_POLICY_VARIANTS` row that opened the mouth without a death, so a variant that took a swipe
     * could win over a later hitless one. ON: every variant is played on its own fork and the committed one is ranked
     * no hit first, then the fewest hits, then the fewest ticks (the list order breaks a tie); a hit stays ACCEPTABLE
     * when no variant is hitless (the verb's record names how many were tried and each one's hits). Only deaths are
     * refused, as before. OFF: byte-identical (first-without-a-death). `SEEDLING_TENTACLE_HITLESS_FIRST=0|1` for a
     * node measurement.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, HITLESS "Harvest + flip ON") turns it ON. Measured movers (CI, main
     * b749d62c4a + the slice): survey only L57 step 110 SOLVED 2060 → 1389 t; the L57/L58 sweep legs ×2 per arm: 492/493
     * game hits 1 → 0, verdicts equal; probes standard ON green.
     */
    tentacleHitlessFirst: true,
    /**
     * fidelity TIMEDPASS (wave 27) — THE SOLVER WALKS PAST A HOPPING DRILL IT CANNOT KILL (`solverBot.execDrillTimedPass`).
     * ⚖ The user (2026-10-23): *"Keep Fire; timed pass."* L28's rope rule stays Sword | Spear | Fire, and Fire cannot kill
     * a drill (DRILLKILL W0), so Fire alone from the L26 arrival needs a no-hit walk past `drill@80,96` (and
     * `drill@128,96`). `Drill.update` hops one tile toward a player within `runRange` from "sit" (every 15 ticks while
     * awake: "drill" 7 + "undrill" 7 + the "sit" check), and `hitPlayer` is the 10x10 box against the player's 4x5 on every
     * tick — so a pass is a POSITION question at each hop (a player 8-9 px off on an axis is jumped over, landing 7-8 px
     * behind), which a waypoint walk cannot answer. ON: before a `rope` clear-tag whose planned walk wakes a live stepped
     * drill and whose run holds no weapon that kills one (the kill stays first, ⚖ "fight the drills first"), the solver
     * SEARCHES a tick-by-tick walk to one of the cut's stances on the run's own drill forecast (`corridorBodyForecast`,
     * asked with `drillPass`) and the player preview (`previewStepper`), with a standing tail for the cut; certifies it on a
     * fork of the run with the cut itself; and plays it. OFF: byte-identical. `SEEDLING_DRILL_TIMED_PASS=0|1`.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, TIMEDPASS "Harvest + flip ON" — "Keep Fire; timed pass") turns it ON.
     * Measured movers (CI, the DRILLKILL harvest + the slice): survey full ON = OFF; 42 L28 + FallRock-room sweep legs ×2
     * per arm: ends identical; probes standard ON green. Plan movers: Fire alone L28 from L26 REFUSED → SOLVED 132 t;
     * Fire from L25 89 → 70 t.
     */
    drillTimedPass: true,
    /**
     * fidelity PITPORT (wave 26) — A LIVE TELEPORTER STANDING ON A PIT TILE IS AN EXIT THE WALK ENDS ON
     * (`botDriverV2.findExit`, `botDriverV2.plannerObstacleAt`'s pit arm, `solverBot.findExitNamed`).
     *
     *     Teleporter.as:89-118  update(): no fall guard — a live door fires on the first frame the player box overlaps
     *                           it (`!playerTouching`), and the teleporters update BEFORE the player (`addUpdate`
     *                           prepends), so the swap is recorded before `Player.update` reads the tile
     *     Player.as:745-771     checkFallingInPit(): the fall needs 20 frames of fade before its own `FP.world =`
     *                           (or `die()`), and only a fall already in flight could lose the race
     *
     * The pit edge reads the tile under `(x, y + checkOffsetY)`, a point inside the 4x5 box, and a door's 16x16 rect is
     * its own tile (L43, L58, L100: every pit door in the atlas), so on any approach the door's overlap comes no later
     * than the edge, and the door wins. ON: `findExit` admits a LIVE, unlatched door on a pit, and the planner exempts
     * that one pit tile only while it plans to that door (`allowTeleporter`). A SHUT door stays refused (DEACTIVATED)
     * and its pit stays forbidden floor; a run LATCHED on a pit door keeps `unmodelled-pit-teleporter` (the door cannot
     * fire, the pit takes the player). OFF: byte-identical. `SEEDLING_PIT_TELEPORTER_CROSSING=0|1` for a node
     * measurement. Witnessed on p4g: YETI's `talk`/`shut`, and PITPORT's `fixtures/pitdoor-witness/`.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, PITPORT "Harvest + flip, re-pin"; PITLATCH's one latch predicate, js-9's
     * review condition) turns it ON. Measured movers (CI, main 45e27e95e8 + PITPORT): survey verdicts equal (4 refusal
     * wordings advance to the next obstacle); 28 pit-room sweep legs ×2 per arm, 0 movers; probes standard ON: the two
     * arrival-composites pit-door legs cross on p4g (re-pinned `named` → `cross`). PITLATCH: 0 survey / 43-leg sweep movers vs
     * PITPORT ON; the doorless key L58 r1c4 failed → done.
     */
    pitTeleporterCrossing: true,
    /**
     * fidelity WANDHOLD D2 (wave 28) — A COVER'S HOLD MUST OUTLIVE THE WALKER (`solverBot.coverWeighArm`).
     *
     *     Cover.as:37-66    the fade runs while the group is active; the moment it drops, `reset()` makes the Cover
     *                       "Solid" again unless a Solid or the Player is inside it
     *     Button.as:27-46   a plain Button republishes every update: stepping off drops its group
     *
     * OFF a frontier `cover` keeps `hold` whatever its pressers are (the outlive refinement asks only `KILL_LOCK_TAGS`),
     * so guard (iii) hypothesises a cover open behind a plain Button the walker leaves — L39 from L38 (js links-b,
     * `Totem Part 72,40`) then grinds 400 ticks against `cover@112,144` (*"grazing 395 solid(s)"*). ON: a cover with a
     * group whose pressers all republish refines to `weigh`, as a lock does, so guard (iii) derives the weigh and a
     * cover no block reaches is a wall. OFF: byte-identical. `SEEDLING_COVER_WEIGH_REFINE=0|1`.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, WANDHOLD: "Flip both ON" / "Flip ON") turns it ON — L39's 400-tick grind → a named refusal (WANDHOLD). Measured
     * (CI, main d3346cf784 + WANDHOLD): survey 0 verdict movers; the L38–L41 keyed sweep ×2 and a full sweep per arm: 368
     * failed → done, nothing else beyond known noise legs; probes standard ON green.
     */
    coverWeighRefine: true,
    /**
     * fidelity SEARCHGAPS D-A (wave 28) — THE CRUSHER BAIT'S PRESS GOAL (`crusherBait.searchBaitOrdering`). The ordering
     * search's only goal was the AIM reached by crusher moves alone, with the round trip kept. L41's part is behind
     * `wandlock@240,96`, whose button only a block can hold, and the block is behind `cover@112,128`, whose button only the
     * CRUSHER can hold (`r5Totem.L41_PART3`): the search found R5's W,S,E ordering (the crusher parked on
     * `button@248,232`, the round trip kept) and threw it away, because the aim was still shut (sweep leg 871, 102 states).
     * ON: when no ordering reaches the aim, the shortest one whose parks newly HOLD DOWN a presser of a group that is shut
     * now (the round trip kept) is the answer — a PRESS goal, and the frontier re-plans from the room it leaves; and the
     * choreography lookup also reads R5's three L41 chains (`BAIT_CHOREOGRAPHIES_L41`, recorded on the game as
     * `r5-l41-part3`). OFF: byte-identical. `SEEDLING_CRUSHER_BAIT_PRESS_GOAL=0|1` for a node measurement.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, SEARCHGAPS "Harvest + flip both ON") turns it ON — L41's bait keeps R5's ordering and refuses honestly at the fire-block's wandlock. Measured (CI,
     * main d3346cf784 + SEARCHGAPS): survey 0 verdict movers, 6 refusal-text movers; the 23-key sweep ×2: 0 end movers;
     * probes standard ON green.
     */
    crusherBaitPressGoal: true,
    /**
     * fidelity SEARCHGAPS D-B (wave 28) — THE FORCED-HIT PROOF ASKS ONE HITLESS WITNESS FIRST (`forcedHit.hitlessWitness`).
     * The breadth-first proof spent its whole depth-2 level (1,332 forks, each replaying the segment) before it could say
     * "not proven"; one hitless `depthMax`-tick input says the same thing exactly. Measured at sweep leg 908 (L67): 5,328
     * of the request's 640 work units went to that tree, so the location solve ended on the deadline instead of on the
     * room's refusal. ON: the witness is asked first; OFF: byte-identical. `SEEDLING_FORCED_HIT_WITNESS_FIRST=0|1`.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, SEARCHGAPS "Harvest + flip both ON") turns it ON — the forced-hit proof asks one hitless witness first (1 fork vs 1,332). Measured (CI,
     * main d3346cf784 + SEARCHGAPS): survey 0 verdict movers, 6 refusal-text movers; the 23-key sweep ×2: 0 end movers;
     * probes standard ON green.
     */
    forcedHitWitnessFirst: true,
    /**
     * seedling-fidelity-residue D-A (wave 28) — TIMEDPASS's PASS TO THE EXIT (`solverBot.execDrillTimedPassExit`). With
     * `drillTimedPass` ON, Fire alone cuts L28's rope hit-free, but the rope's `FallRock` ceremony releases the drill
     * parked under the stance ONTO it (TIMEDPASS D1), so the walk that follows refuses at its first gate ("the danger map
     * forbids (151.87,55.81) — enemy:drill@128,96"), and from that state every continuation is hit (measured: 81 of 81
     * two-tick key sequences). ON: (1) a `reach-exit` whose planned walk wakes a live stepped drill, in a run that holds no
     * weapon that kills one, is SEARCHED as the pass is — the same beam, on the same forecast, with the goal the CROSSING
     * (the stepper's transition through that teleporter) — certified on a fork, then played; and (2) a pass to a cut's
     * stance whose segment's NEXT goal is a `reach-exit` is certified only when the cut leaves that crossing's pass open
     * (the search tries further stands until one does). OFF: byte-identical. `SEEDLING_DRILL_TIMED_PASS_EXIT=0|1`.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, RESIDUE "Harvest + flip both ON") turns it ON — Fire-only L28 leaves by both doors from L25 (182/134 t, p4g 0 px); from L26 a named refusal. Measured (CI,
     * main d3346cf784 + RESIDUE): survey ON = OFF; the 16 L28/L57/L58 sweep legs ×2: one mover (leg 494's continuation,
     * done both arms); probes standard ON green.
     */
    drillTimedPassExit: true,
    /**
     * seedling-fidelity-residue D-B (wave 28) — A WHIRLPOOL'S DROWN IS A DEATH THE SOLVER SEES, AND ITS PULL IS PRICED
     * (`Puzzlements/Whirlpool.as:61-83`, `Player.as:1431-1444`). A live whirlpool (timer in [dies, live + dies)) writes
     * the player's position on every update the player's box overlaps it within the radius (16): r = int(d), then
     * int(r * 0.999) — one pixel in a tick, plus a 20° turn — and once r <= 1 it calls `Player.drown()` on EVERY update:
     * `drownTimer` −0.5 (mod 10), the spiral `v`, `dying = true` (which skips the player's `super.update()`, so no input
     * and no move), and `die()` on the twentieth call. OFF the model threw a plain `Error` at the first call (bosskills D3)
     * and no planner priced the pull. ON: (1) the call is transcribed — `dying` latched (`state.drown.dying`), the timer,
     * the spiral `v`, and the death (a `playerDeaths` row, source `whirlpool`) on the twentieth; a whirlpool that ends
     * first leaves the player `dying` where it stands, as the game does; (2) a walk that drowns refuses by name
     * (`obstacle: {kind: 'whirlpool', id}`) instead of re-planning from the respawn, and the Tentacled Beast verb's plays
     * count a drown as a death; (3) the danger map prices a live (or growing) whirlpool's pull — `dangerAt`'s
     * `whirlpoolDanger` (the disc inside the box, at the tick's own timer in transit) and a `dangerVolumes` row (its
     * 32x32 box), so the walk's probe and its AVOID / WAIT rungs see it. OFF: byte-identical.
     * `SEEDLING_WHIRLPOOL_DROWN=0|1`.
     * ⛓ planning-11's flip (⚖ user, 2026-10-23, RESIDUE "Harvest + flip both ON") turns it ON — a whirlpool drown is a death the solver sees, its pull priced; L57's exit continuation plans a dodge. Measured (CI,
     * main d3346cf784 + RESIDUE): survey ON = OFF; the 16 L28/L57/L58 sweep legs ×2: one mover (leg 494's continuation,
     * done both arms); probes standard ON green.
     */
    whirlpoolDrown: true,
    /**
     * fidelity FIREPUSH (wave 28) — A `PushableBlockFire` ON THE FRONTIER IS SHOVED BY THE ROOM'S PULSER
     * (`solverBot.resolveFireBlockShove`). `PushableBlockFire.moveTypes` is `["Fire", "Pulse"]` and it has no lean, so
     * `resolveShoveStrategy` resolved the fire family to nothing and the frontier refused *"Strategy 'shove' failed to
     * apply"* (L40's Boss Key 2, legs 869/870: `pushableblockfire@576,576` under the walk block, whose Fire push north
     * stops dead against it). ON: a pulser whose 22 px reach holds the block, whose push (`pulsePushes`) leaves a
     * corridor to the aim, is driven by holding a publisher of its group until the block is at rest on the destination
     * (L40: `button@816,400` → `pulser@592,576` → west into (35,36)). The Fire press is considered and named, not
     * executed. OFF: byte-identical. `SEEDLING_FIRE_BLOCK_PULSE_SHOVE=0|1` for a node measurement.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, FIREPUSH "Flip all 3 ON if A/B clean") turns it ON. Measured (CI,
     * main f9342f25b8 + FIREPUSH): survey ON vs OFF one row (L40 step 67's refusal one link deeper, at
     * `button@816,400`); OFF = main row-for-row.
     */
    fireBlockPulseShove: true,
    /**
     * fidelity FIREPUSH (wave 28) — A FIRE PRESS REACHES AN ICE TURRET WHERE IT IS NOW (`presses.fireRespondersIn`).
     * `fire()`'s candidates are `collideRectInto` against each entity's CURRENT hitbox, and a dead `IceTurret` is a
     * 16x16 corpse that bumps move (`IceTurret.bump`). The audit tested every turret against its CENSUS rect — the
     * live body's 32x32 at its `.oel` cell — so a corpse pushed out of the flame stayed "reached". MEASURED on the game
     * (p4g, `firepush-l40-bosskey2`): `r5-l40-part5`'s second `fire.bumps` press from (488,440) leaves the corpse at
     * (488,407.5) — its box [399.5,415.5) is above the flame's [423.3,455.3) — and the model pushed it on to the t2
     * button. ON: the live rect and origin (`run.entities('turrets')`). OFF: byte-identical.
     * `SEEDLING_FIRE_LIVE_TURRET_REACH=0|1` for a node measurement.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, FIREPUSH "Flip all 3 ON if A/B clean") turns it ON. Measured (CI,
     * main f9342f25b8 + FIREPUSH): survey ON vs OFF one row (L40 step 67's refusal one link deeper, at
     * `button@816,400`); OFF = main row-for-row.
     */
    fireLiveTurretReach: true,
    /**
     * fidelity FIREPUSH (wave 28) — A PULSER READS THE FLAG ITS BUTTON PUBLISHED LAST TICK (`levelRun.stepPulsersNow`).
     * `Game.loadlevel` adds `button` (`Game.as:2341`) and `buttonroom` (`:2342`) BEFORE `pulser` (`:2357`), and
     * `World.addUpdate` prepends, so a Pulser updates BEFORE its publisher: its `activate` on tick T is what the Button
     * wrote on T-1, from the player box the end of T-2 left. The model read the end of T-1 box — ONE TICK EARLY.
     * MEASURED on the game (p4g, `firepush-l40-bosskey2`): the pulse that pushes `pushableblockfire@576,576` west starts
     * its glide at t5100 on the game and t5099 in the model, 0 px everywhere else. ON: the momentary (`pressedGroups`)
     * arm is lagged one tick, carried on the pulser's own state (`pressedLast`, in `stateDigestParts`' `visit` through
     * `pulserStates`); a LATCHED group is read as before. OFF: byte-identical. `SEEDLING_PULSER_PUBLISH_LAG=0|1`.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, FIREPUSH "Flip all 3 ON if A/B clean") turns it ON. Measured (CI,
     * main f9342f25b8 + FIREPUSH): survey ON vs OFF one row (L40 step 67's refusal one link deeper, at
     * `button@816,400`); OFF = main row-for-row.
     */
    pulserPublishLag: true,
    /**
     * fidelity FIREMOVE (wave 29) — THE SOLVER MOVES A `PushableBlockFire` BY FIRE PRESSES (`deriveBlockRoute`'s fire
     * arm) AND A FIRE BLOCK PARKS ON A BUTTON (`deriveWeigh`). `Player.genericHit`'s Fire arm (`Player.as:1125`) is
     * `hit(new Point(x, y), t)`, the absolute arm: one tile away from the player on the axis the `atan2` band admits. The
     * route search had a lean and a spear thrust and no Fire press, `deriveWeigh` skipped the fire family, and the frontier
     * refused *"NO block in this room can reach it"* (L39's opener, L40's t5 holder, L41's wandlock button). ON: one tile
     * per press from the cell on the block's far side, the flame audited to reach nothing else (`presses.auditFire`, the
     * live turret rect when `fireLiveTurretReach` is ON), executed through `runFire`'s `moves` arm; a fire route has its
     * order bound (the shared `MAX_ROUTE_ORDERS`, 48); a fire block already on a button dwells. OFF: byte-identical.
     * `SEEDLING_FIRE_BLOCK_ROUTE=0|1` for a node measurement.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, w29b "Flip all 3 ON") turns it ON (CI A/B: L41 Totem Part 240,144 SOLVED; 871 failed → done).
     */
    fireBlockRoute: true,
    /**
     * fidelity CORPSEBUMP D1 (wave 29) — A PUSHABLE'S GLIDE AND A TURRET CORPSE'S SLIDE STOP ON THE "Enemy" BODIES THE
     * RUN STEPS. `PushableBlock*`'s ctor does `solids.push("Enemy", "Player")` (`PushableBlock.as:28`,
     * `PushableBlockFire.as:31`) and `IceTurret.death()` does the same (`IceTurret.as:148`), so a Bob (`type =
     * "Enemy"`, `Enemy.as:58`) in the corridor stops the glide dead (`moveX`/`moveY` return the body). The block's
     * sweep (`levelRun.pushableCtx`) consulted the spinners only, and the corpse's slide THREW on a chaser. ON: the
     * block's sweep also asks every live bridged chaser (where the previous tick left it: `Game.as:2276-2301` add the
     * chasers before the blocks at `:2382-2384`, and `addUpdate` prepends) and every unremoved ice turret, alive or a
     * corpse (`:2296`, likewise); the corpse's slide asks the spinners (updated first) and the chasers added before it
     * (`bob`, `bobsoldier`, `flyer`, `bulb`), and a `Puncher` (added after it, so read one tick late here) refuses by
     * name within a tick's reach. `botDriverV2.runFire`'s enemy-room refusals narrow to the bodies those sweeps do not
     * see (`run.blockSweepBodyIds`). OFF: byte-identical. `SEEDLING_BLOCK_SWEEP_BODIES=0|1`.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, w29b "Flip all 3 ON") turns it ON (CI A/B: L41 Totem Part 240,144 SOLVED; 871 failed → done).
     */
    blockSweepBodies: true,
    /**
     * fidelity CORPSEBUMP D2 (wave 29) — AN ICE TURRET'S CORPSE IS A WEIGH'S HOLDER (`solverBot.deriveCorpseWeigh`).
     * `IceTurret.bump` moves a corpse one tile away from a Fire press (`IceTurret.as:172-203`), and a corpse on a
     * plain Button presses it for ever (`Button.hitables` holds "Solid" and "Enemy"). `deriveWeigh` asked the pushable
     * roster only, so L40's t2 group (`button@480,384`, the room's holder is `iceturret@472,400`'s corpse) was a wall
     * (guard iii). ON: where no block reaches and none is parked, a turret whose corpse tile shares an axis with the
     * presser is killed (`killIceTurretInPlace`, corpse only) and bumped there press by press (`runFire`'s bump arm),
     * each press audited against the corpse where it will be; then the fade is waited out. Needs `blockSweepBodies` and
     * `fireLiveTurretReach` ON (refused by name otherwise). OFF: byte-identical. `SEEDLING_CORPSE_BUMP_WEIGH=0|1`.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, w29b "Flip all 3 ON") turns it ON (CI A/B: L41 Totem Part 240,144 SOLVED; 871 failed → done).
     */
    corpseBumpWeigh: true,
    /**
     * fidelity MISCRES D1 (wave 29) — REMBODY'S RULE FOR THE NON-CHASER FAMILIES. `World.remove` only queues
     * (`World.as:118-124`) and `updateLists` drains after the frame (`:895-911`), so a DRILL whose `Mobile.death` fade
     * ends in its update (`Drill.as` via `Mobile.as:68`), a WALLFLYER's (`WallFlyer.as`, the same fade) and an ICE TURRET
     * corpse's removal (`IceTurret.as`, `FP.world.remove`) are still in the "Enemy" type list for every body that updates
     * after it in that frame. The model steps those families above the chasers (`advance`: wallflyers, drills, turrets,
     * then chasers — the game's prepend order: `Game.as:2415`, `:2296`, `:2290` added after `:2276-2301`), so ON:
     * `drillWallsNow` (the chasers' wall) and `drillEnemyBodiesTest` (a later drill's hop) keep a drill or wallflyer
     * removed on THIS tick, and `chaserStaticEnemyBoxesNow` an ice turret removed on this tick, for the rest of the
     * tick (`removedTick`, stamped ON only, outside a ceremony). OFF: the body stops blocking at once (byte-identical).
     * ⚠ NO GAME WITNESS: no AP_1 recording has a drill, wallflyer or turret removed beside a later "Enemy" mover
     * sweeping into its box (named in the MISCRES report). `SEEDLING_NON_CHASER_REMOVAL_BLOCKS=0|1`.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, wave 29) turns it ON (CI A/B on main ae411caa60 + the slice).
     */
    nonChaserRemovalBlocks: true,
    /**
     * fidelity MISCRES D1 (wave 29) — THE CHASER FORECAST FADES A CORPSE. `chaserForecastNow` cloned a live corpse
     * (`destroy`) or a body in its "die" (`dying`) and never stepped either on: only a BobSoldier's corpse faded, so
     * every other corpse stayed an "Enemy" sibling wall to the end of the forecast. The game removes it as live does:
     * the "die" Spritemap's end sets `destroy` (`Bob.endAnim`, the graphic half), then `Mobile.death` fades 0.1 a
     * tick on screen and `FP.world.remove`s at alpha <= 0 (`stepChaserEntity`'s destroy branch). ON: the forecast
     * steps both on its clones (the die anim on its own copy), and `removedBodyBlocks` keeps the removal a wall to the
     * end of that forecast tick, as live. OFF: byte-identical. WITNESSED on p4g (SKINSWING's `skinswing-l71-resite`,
     * the forecast taken at t58: OFF it leaves the live run, which is the game at 0 px, by 1.164 px at t64 and
     * 2.742 px at t68; ON it equals it). `SEEDLING_FORECAST_CORPSE_FADE=0|1`.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, wave 29) turns it ON (CI A/B on main ae411caa60 + the slice).
     */
    forecastCorpseFade: true,
    /**
     * fidelity MISCRES D3 (wave 29) — THE PHASE ARM'S FIRST STALL IS THE WALK'S START, IN A ROOM WITH IGNEOUS TILES
     * (`solverBot`'s dodge rung, LADDER2's phase arm). The arm stalls at the doorstep of a lava chain or beam tower and
     * up to 7 offsets earlier (step 4) — 28 samples at most. In L76 that doorstep stands within range of the type-31
     * tile (8,6) by `lavachain@128,64`, and a player in range is what drives the tile's clock (`Tile.as`, IGNEOUS):
     * every stall long enough to shift the chain's phase turns the tile to lava under the stance, so the arm refuses
     * at every arrival clock outside an 18-tick window. MEASURED (leg `level_76 <- in_L77_0_32 -> exit:out_teleporter_0_80`,
     * IGFADE's 650, captured at seam 5603): OFF the room REFUSES on the chain after 11,726 units (the page's 640 /
     * 2,560 budgets run out at `phase-dodge`); with `igneousLava` OFF it solves (184 units); ON this key, a stall at
     * the walk's start (out of the tile's range) is asked right after the doorstep's own and solves in 183 units (727 t).
     * ON: in a room holding a type-31 tile (`run.entities('igneousTiles')`, `igneousLava` ON), `at = 0` is the second
     * stall candidate (the doorstep stays first, so a short doorstep stall that clears is still the answer); every other
     * room is unchanged. OFF: byte-identical. `SEEDLING_PHASE_DODGE_ARRIVAL_STALL=0|1`.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, wave 29) turns it ON (CI A/B on main ae411caa60 + the slice).
     */
    phaseDodgeArrivalStall: true,
    /**
     * fidelity L40RES (wave 29) — A STANCE WALK THAT RE-ENTERS ITS OWN ORDER PASSES TO THE NEXT DOOR ON ITS FRONTIER
     * (`solverBot` walkTo's `STANCE_REENTRY`). MEASURED on L40 from the south (survey step 93, `Totem Part 64,144`):
     * `wandlock@448,432` (group 2) is the frontier door nearest the aim; its opener `button@480,384` is INSIDE the
     * room it shuts. The hold stance (488,392) was derived reachable under the stance hypothesis THROUGH the south door
     * `wandlock@480,560` (group 3, its `buttonroom@880,768` latches), but the walk to it re-identified its own frontier
     * nearest-to-aim and named `wandlock@448,432` again: a refusal with the room's real door untried. ON: before the
     * refusal stands, the walk's frontier is walked on (the L12KEYLINE `nextPastSealedLock` shape) — an order whose
     * stance walk is already in flight, or whose stance IS this walk's aim, is passed over by name. OFF:
     * byte-identical. `SEEDLING_STANCE_REENTRY_NEXT_DOOR=0|1` for a node measurement.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, wave 29) turns it ON (CI A/B on main ae411caa60 + the slice).
     */
    stanceReentryNextDoor: true,
    /**
     * fidelity L40RES (wave 29) — A SPINNER SEES A RESPONDER'S TURN-OFF ONE TICK LATER (`levelRun.spinnerCtx`).
     * `Game.loadlevel` adds the lock family and `cover` (`Game.as:2355-2364`) before `spinner` (`:2416`), and
     * `World.addUpdate` prepends, so a Spinner moves BEFORE them each frame and sweeps a responder Solid on the frame it
     * turns off. The model stepped spinners against the state the previous tick's `stepActivators` left, one tick early.
     * MEASURED on the game (p4g, `l40res-368-s5290`): `spinner@192,160` reflects off `wandlock@208,160` at t1172 and
     * the model's passed it (18.4 px apart by t1196). ON: `activators.openActivatorIdsBeforeLatestStep` (no new run
     * state: a fade responder's `held` names its turn-off step). OFF: byte-identical.
     * `SEEDLING_SPINNER_LOCK_LAG=0|1` for a node measurement.
     * ⛓ planning-12's flip (⚖ user, 2026-10-24, wave 29) turns it ON (CI A/B on main ae411caa60 + the slice).
     */
    spinnerLockLag: true,
    /**
     * fidelity BEAMLANE (wave 29) — A CORRIDOR ALONG A BEAM TOWER'S BAND RIDES THE BAND-TO-BAND LANE AT THE TOWERS'
     * LIVE `y` (`solverBot.beamLaneSteer`, the dodge rung's PHASE arm). The bob `y += 0.3·sin(worldFrame(100, 2)…)`
     * reads `Game.time`, so the arrival clock fixes where the bands sit for the whole visit, and a corridor walked at
     * the tile centre is inside a band at most clocks (L107's rows 7-8, leg 785: 12/61 clocks solved, the rest refused
     * on `beamtower@208,120`'s beam after ten 89x8 stall grids). MEASURED on the game (js `seedling-js-l107-investigate`,
     * CI 40130832484): the lane walk reaches L102 at 61/61 clocks, streams = model. ON: before the stall grid, the arm
     * previews the corridor with its aim steered into the free band-to-band interval at each tick's live tower `y`
     * (`dangerMap.phaseBeamTowerAt`, the timeline `phaseHazardHit` prices), crossing a band only when it does not fire
     * for the crossing; the walk is certified by the same `probeSamples`, and an uncertified lane falls through to the
     * stall grid, its reason named. OFF: byte-identical. `SEEDLING_BEAM_LANE_WALK=0|1`.
     */
    beamLaneWalk: true,
    /**
     * fidelity TURRETCIRCLE D1 (wave 29) — AN ICE TURRET'S BLAST STOPS ON THE PLAYER'S SHIELD. `IceTurretBlast.hitables`
     * is `["Player", "Tree", "Solid", "Shield"]` (`IceTurretBlast.as:17`), and `Player.addShield` adds a `"Shield"`
     * entity whose box `render` places by the facing (`Player.as:1180-1256`; `bobBossFight.playerShieldRect`). A blast
     * that meets that box and not the player is removed with no freeze and no hit; one that meets both still hits.
     * The spit and the lava ball already asked it (`stepSpitsNow`, `stepLavaBallsNow`); `stepBlastsNow` did not, so a
     * shielded player was hit by blasts the game stops. ON: `stepBlastsNow` passes the shield box. OFF: byte-identical.
     * `SEEDLING_ICE_BLAST_SHIELD=0|1`.
     */
    iceBlastShield: true,
    /**
     * fidelity TURRETCIRCLE D2 (wave 29) — THE PLAIN SWORD KILLS AN ICE TURRET ON THE MOVE. ⚖ The user (2026-10-24):
     * *"The way to not get hit is to keep moving while attacking. Keep circling around the turret."* No standing Sword
     * kill is hitless (the third landing follows the turret's next shot; CORPSEBUMP), while a player circling the body
     * on the lanes beside it, swinging on the move, is never where a frozen aim points (game-measured,
     * `turretcircle-l40-sword-circle`, p4g, 0 px). ON: `killForCorpse` with the Sword alone kills by
     * `killIceTurretInPlace`'s `circle` option (`circleKillIceTurret`), tried on a fork per start delay, direction and
     * first corner; none hitless ⇒ refused by name. OFF: byte-identical (the Sword alone refuses as before).
     * `SEEDLING_TURRET_CIRCLE_KILL=0|1`.
     */
    turretCircleKill: true,
    /**
     * fidelity TURRETCIRCLE D3 (wave 29) — AN ICE TURRET'S DEATH STOPS ITS SHOT. `IceTurret.death()`'s first call does
     * `play("dead")` (`IceTurret.as:135-151`), which resets the Spritemap's clock onto a rate-0 animation, so a
     * `startshot` in progress never wraps and `endAnim` never spawns its volley; `death()` runs inside `e.update()`,
     * before that tick's `graphic.update()`. `iceTurret.interceptIceTurretDeath` set `dead` and left the shot's clock
     * running, so a corpse could fire (game-measured: `turretcircle-l40-t2-holder-sword` t70, no blast on the game, three
     * in the model). ON: the corpse's anim is "dead". OFF: byte-identical. `SEEDLING_ICE_TURRET_DEATH_ANIM=0|1`.
     */
    iceTurretDeathAnim: true,
    /**
     * fidelity SHAKEEXACT D1 (wave 31) — A SPLIT RUN'S CAMERA SHAKE IS EXACT. ⚖ The user (2026-10-25, "Exact for
     * split"): under `Rng.split` `view()` jiggles by `shake * Game.shakeJiggle(Game.time, axis) - shake/2` and takes no
     * draw (`Game.as:2004-2011`, AS3 3′c), so where the run knows `Game.time` the camera is a point on every shaking
     * frame. ON: `levelRun.stepCameraNow` (and the chaser / corridor forecasts' own cameras) step `camera.stepCameraSplit`
     * at the exact `Game.time` when the run's `rng.split` is true and its clock counts; the BAND STAYS for a split:false
     * tape (`Rng.cos()` is `Math.random()` there), a run whose clock is null (`gameTimeRefusal`), a camera already a band
     * (it never closes inside a visit), `shakeAcrossLoad`'s fade and the `rebootShake` settle (`levelRun`'s
     * `CAMERA_BAND_KEPT`). OFF: byte-identical. `SEEDLING_SHAKE_EXACT_SPLIT=0|1`.
     */
    shakeExactSplit: true,
    /**
     * fidelity L67BK4 D1 (wave 31) — A SPEAR BLOCK THAT IS THE ONLY HOLDER FOR AN ARMED LANE'S BUTTON IS PARKED ON THE
     * BUTTON, NOT SUNK (`solverBot.laneHolderRoute`, asked by `resolveSpearPushStrategy`).
     *
     *     ArrowTrap.as:31-41   fires while `activate XOR shootDefault`; `Button.update` re-collides
     *                          `["Player","Enemy","Solid"]` every tick and publishes its group (`Button.as:27-39`)
     *
     * L67 (`Dungeon6/8.oel`) is the room built for it: `arrowtrap@48,48 tset 0 shoot 1` stands over `bosskey4` at
     * (48,64), `button@96,112 tset 0` silences it while pressed, and `pushableblockspear@144,112` stands in the only
     * corridor west. OFF the clear-path search took its cheapest route — one thrust W into the pit at (8,7) — and the
     * key's corridor then climbed to an EXHAUSTED ladder on the armed lane (divergence leg `level_67__r3c2 <-
     * in_L59_0_128 ~> level_67__r6c11 -> location:Level 067 - Boss Key 4`, survey step 140). ON: a clear-path route that
     * DESTROYS the block yields to a route that parks it on a button of an armed lane's own group (L67: N W W S W, five
     * thrusts), which empties the same cell; the walk then meets a silent lane. OFF: byte-identical.
     * `SEEDLING_LANE_WEIGH=0|1`.
     */
    laneWeigh: true,
    /**
     * fidelity L67BK4 D2 (wave 31) — THE TOTEM IS FOUGHT, NOT ROUTED AROUND (`solverBot.execTotemBoss`,
     * `bossTotemPolicy.js`).
     *
     *     BossTotem.as:280-330  `type = "Solid"` until it wakes; once `fullyActivated` the player is assigned below it
     *     BossTotem.as:254      `onlyHitBy = "Wand"`, `hitsMax = 5`, `hitsTimerMax = 20`
     *
     * L43's arena (`Dungeon4/Boss.oel`) is one 80 px shaft and `bosstotem@152,168` spans it: the wall before the wake
     * and the clamp after, so the north half (the magical lock, the teleporter to L37) is reached only past the kill.
     * OFF the frontier read *"no strategy row exists for solid:bosstotem"* (13 divergence legs `level_43__r3c8 <-
     * … -> exit:out_teleporter_144_64`). ON: `solid:bosstotem` → `totem`, a verb that plays the R6 witness's cycle
     * (`r6-totem-kill`: a stance west of the laser's fixed band, the wand every 22 ticks, the descent tracked) against
     * the run's own stepped fight on forks, and plays the first variant that kills with no death (hitless first). OFF:
     * no row, byte-identical. `SEEDLING_TOTEM_BOSS_FIGHT=0|1`.
     */
    totemBossFight: true,

    /**
     * ⛓ hammer-owl (⚖ the maintainer 2027-01-01, option A) — THE OWL IS FOUGHT by a prepared plan (`owlRecipes.js`,
     * `solverBot.execOwl`): the verb `owl` for `solid:finalboss` and for the rocklock only his death opens. OFF there is
     * no row, and L112 keeps the frontier's ENCOUNTER-GATE refusal. `SEEDLING_OWL_BOSS_FIGHT=0|1` in a node process.
     */
    owlBossFight: true,
    /**
     * fidelity OWLSHIELD (⚖ the maintainer 2027-01-02, "A": the push and new fight plans, live together) — THE SHIELD PUSHES
     * THE OWL. `Player.shieldBump` (`Player.as:1691-1711`) meets every `"Enemy"` the shield's box touches while the player
     * moves, and `FinalBoss` is one until `startDeath` makes him a Solid. He overrides neither `knockback` nor `hit`:
     *   · the Shield, or the Dark Shield inside his i-frame: `knockback(5, p)`, whole. No freeze, `canHit` or `maxForce` gate;
     *   · the Dark Shield with `hitsTimer <= 0`: `hit(5, p, 0.5, "Shield")` = `finalBossHit`'s `justKnock` arm (`onlyHitBy`
     *     is "Lava"): the same push, clamped to `maxForce` (2 after the first lava hit) and swallowed by a barrage
     *     (`canHit`) or a freeze. No damage, no i-frame, no latch.
     * OFF the Owl stands through the shield: byte-identical. `SEEDLING_OWL_SHIELD_BUMP=0|1`.
     */
    owlShieldBump: true,
    /**
     * fidelity L39SHAFT (wave 31) — **L39's SHAFT, A LICENSED SPECIAL CASE** (⚖ user 2026-10-25: *"move the three blocks
     * into the three inner switches, then stand between them and use fire … For this one, we might need to give the
     * solver a special case, rather than trying to find a general rule"*). L39's three wandlocks (`wandlock@144,64/48/32`)
     * each answer to an outer button under a cover that only ANOTHER block's inner button opens, so the one-block weigh
     * parks one block and refuses three links deeper (*"no REACHABLE stance inside button@144,112"*). ON: a frontier
     * member of `solverBot.L39_SHAFT` (the locks, the covers, the six buttons) refines to `l39shaft`, whose executor
     * parks a fire block on each inner button in the table's order (each by the fire route search), walks to (9,9)
     * between them and fires once (`runFire`'s exact set: all three blocks onto the three outer buttons), then waits out
     * the locks' fade. The game witness: `fidelityL39Shaft.js`. OFF: byte-identical. `SEEDLING_L39_SHAFT_PRESS=0|1`.
     */
    l39ShaftPress: true,
    /**
     * fidelity L39SHAFT D2b (wave 31) — A COLLECT FROM A STANCE ALREADY IN THE PICKUP'S SPAN CLOSES ON ONE AXIS.
     * `runCollect` aims at the pickup's centre; `totempart@72,40` straddles x = 80 under its only free cell, and the line
     * from (88,24) drifts into the wall at (4,1) (`r5Shaft.TOTEM_PART_2.aim` declared it by hand). ON: the solver's
     * collect aims straight along the axis the box does not yet overlap (`solverBot.collectSpanAim`). OFF:
     * byte-identical. `SEEDLING_COLLECT_SPAN_AIM=0|1`.
     */
    collectSpanAim: true,
    /**
     * fidelity L39SHAFT D2c (wave 31) — `Spinner.friction()`'s `Point` arithmetic as the runtime spells it:
     * `v.normalize(Math.max(v.length - f, moveSpeed))` is `sqrt(x*x + y*y)` and a multiply by `t / length`
     * (`playerPhysicsV1.pointNormalize`); `spinner.spinnerFriction` spelled it `Math.hypot` and `(v / len) * t`, which
     * drifts one ulp on a decaying knockback (game-measured: D2's step-66 witness, t637). ON: `spinnerPoint.js`. OFF:
     * byte-identical. `SEEDLING_SPINNER_POINT_EXACT=0|1`.
     */
    spinnerPointExact: true,
    /**
     * fidelity L40BK2 D1 (wave 31) — A WEIGH'S HOLDER IS DERIVED UNDER THE REST OF THE HYPOTHESIS. Guard (iii)
     * (`stanceHypothesis`) asked each `weigh` activator's holder of the world AS IT IS, so a holder that is reachable
     * only once another hypothesised obstacle is discharged was a WALL. L40's Boss Key 2 chain is the measured case
     * (legs 869/870, survey step 67): `wandlock@512,480`/`@448,432` {t 2}'s holder is `iceturret@472,400`'s corpse,
     * whose stance is behind the latched south door `wandlock@480,560`; and `wandlock@800,400` {t 5}'s holder is
     * `pushableblockfire@480,480`, whose Fire route crosses `wandlock@512,480`. ON: the holders a live derivation
     * refuses are asked again under the bag with the hypothesis discharged, to a fixed point, and a hold stance that
     * no candidate reaches otherwise is asked under those admissions; a frontier order that cannot bind yet passes the
     * round to the next door; a refusal carries its `equips`. OFF: byte-identical. `SEEDLING_WEIGH_HYPOTHESIS_CHAIN=0|1`.
     */
    weighHypothesisChain: true,
    /**
     * fidelity L40BK2 D2 (wave 31) ⛓ hammer hand-over 368 — A STRUCK SPINNER IS PRICED WHERE THE STRIKE LEFT IT. The
     * transit probe (`probeSamples` → `dangerDuringTransit` → `spinnerDanger`) read the run's press-blind
     * `spinnerForecast`, so a walk whose own dash struck a spinner was certified against a body the strike had moved
     * (leg 368, seam 5290: 28.31 px at t1222; the game and the model both hit, L40RES). ON: `previewWalk` advances the
     * hammer arc's `spinnerFightForecast` cursor with the walk's presses and each sample's spinners are priced from its
     * row. OFF: byte-identical. `SEEDLING_DASH_SPINNER_FORECAST=0|1`.
     */
    dashSpinnerForecast: true,
    /**
     * fidelity CHESTSEAL (wave 32) — A CHEST `checkBySeal()` REMOVED IS NOT A WALL, AND ITS FLAG IS CLEARED. With all
     * sixteen seal parts held (`SealController.hasAllSealParts()`), `Chest`'s CONSTRUCTOR runs `checkBySeal()`
     * (`Chest.as:35`, `:47-57`): `Game.setPersistence(tag, false)` — the AP check report — and a `remove` that is a
     * no-op before the add; `Chest.check()` then removes the tagged chest on the first `Game.update` (`Game.as:870-877`,
     * which runs under the `blackCover`), and `update`'s own `checkBySeal()` an untagged one. So no player-controlled
     * frame sees it. OFF the model marked it `gone` and left it SOLID (`openChestIdsNow` reads `solid`), the solver bound
     * the chest verb and refused *"NEVER OPENED"*. ON: such a chest is open in `openChests` from the build, its flag is
     * banked like `open()`'s, and a `collect-placement` at it is satisfied (`arm: 'seal-removed'`). OFF:
     * byte-identical. `SEEDLING_CHEST_SEAL_REMOVAL=0|1`.
     * ⛓ THE LIVE HALF (seedling-js-item-live-delivery, ⚖ the maintainer 2026-11-18; no new key): the sixteenth seal can also
     * ARRIVE mid-visit from the host (`levelRun.deliver`). `Chest.update`'s own `checkBySeal()` (`Chest.as:59-61`)
     * then writes the flag on the next frame (banked the same way) and its `FP.world.remove` lands at that frame's
     * `updateLists()` (`Engine.as:69-76`): a wall to the Player that frame, gone from the next (`levelRun`'s
     * `liveSealVisit` / `sealRemovedAt`). No committed tape takes the sixteenth seal mid-visit.
     */
    chestSealRemoval: true,
    /**
     * fidelity L40LATCH D1 (wave 32) — A HOLD'S STILL WAIT IS PRICED AS ITS STANCE WALK'S TAIL. `runHold` stands the
     * player on the presser for the hold's whole bound (a latched `room = -1` ButtonRoom included: the hold waits for
     * the lock's 101-tick fade), but the walk to the hold stance was probed in TRANSIT only. MEASURED on L40's S-door
     * latch (`buttonroom@880,768`, the chest and the tree banked, legs 859/860's chain): `bobsoldier@880,832` walks up
     * the pocket and its sword lands on the still holder (game and model agree, `l40latch-stand`), and the executor
     * refused *"hold tick 93 of 131 MOVED"*. ON: the hold stance walk carries the hold as its tail (L30KEYLOCK's
     * `stand` instrument, `holdStandWalk`), so a body that reaches the holder is a hit on that corridor and the combat
     * ladder climbs (the kill rung's chaser arm: kill first, then hold). OFF: byte-identical. `SEEDLING_HOLD_WAIT_PRICED=0|1`.
     */
    holdWaitPriced: true,
    /**
     * fidelity L40LATCH D1b (wave 32) — A BOBSOLDIER IS KILLED ON THE MOVE, BEHIND ITS BLADE. The kill rung's chaser arm
     * (`deriveKillByChaser`) scans STILL stances (stand and strike), and no stance kills `bobsoldier@880,832` hitless:
     * `BobSoldier.swordHitting` tests its blade (8–16 px off the body) EVERY frame, spinning or resting, and the rest
     * angle is the player's at the spin's end (`swordSpinningStop(ang)`), so a body walking at a still player always
     * meets it blade first. ON: where the scan finds none, the arm plays `orbitKillPolicy` on FORKS — circle the body
     * outside the blade, close in from behind the resting blade, strike, back off — over `ORBIT_KILL.candidates`, and the
     * first hitless kill (the body removed, no hit, no crossing) is played on the live run key for key (TURRETCIRCLE's
     * shape). OFF: byte-identical. `SEEDLING_CHASER_ORBIT_KILL=0|1`.
     */
    chaserOrbitKill: true,
    /**
     * fidelity L32BOB D1 (wave 32) — THE BOB BOSS FORECAST CARRIES THE SWING ALREADY IN FLIGHT. `bobBossForecast` handed
     * the encounter's strike search the boss and the slash STATE but not the run's `swordWindow`, so a solve that starts
     * inside a swing (a continuation whose prefix ends on a press: `Player.slash()` tests on every tick `slashing` is
     * up, five for a swing) forecast none of that swing's remaining tests, and the run landed one the forecast never
     * saw. Measured: `apb-l32-fresh-no-fire`'s staging solved from its own plan's tick 380 (press 376 in flight) — the
     * run lands the 376 swing's T+5 test at t381 (form 1: 1 → 2 hits), the forecast keeps form 1 at 1 and lands its own
     * press at +58; the executor counts 2 landings and declines ("the forecast and the run disagree"). The game agrees
     * with the run (p4g, the tape t370–560 at 0 px: form 1's death flight starts at t426, after the THIRD landing,
     * which needs t381's). ON: the forecast steps the live window with `advance`'s own `swordWindowStep` /
     * `swordWindowReplace` / `swordWindowSchedule` (each thrust at its own scale), and the executor checks the run's
     * landings against every landing the forecast made through its own press's. OFF: byte-identical.
     * `SEEDLING_ENCOUNTER_SWING_IN_FLIGHT=0|1`.
     */
    encounterSwingInFlight: true,
    /**
     * fidelity RULESREF D2 (wave 32) — A CLOSED SPEAR BRIDGE ON THE FRONTIER IS OPENED BY A THRUST
     * (`solverBot.resolveBridgeStrategy` / `execBridge`, through `botDriverV2.runSpear`'s `bridge` arm).
     *
     *     Player.as:1116-1119   genericHit's `e is Tile` arm: `bridgeOpeningTimer--` only under `t == "Spear"`
     *     Tile.as:343-365       a Bridge (`t = 29`) is Solid until its timer has rendered down to 0
     *
     * The model has stepped the bridge since R4 (`bridges.js`); the solver's frontier dropped every `tile:*` blocker
     * as a wall, so L63's `(2,9)` (survey step 161, the corridor to `teleporter@32,304`) and L66's `(7,9)` (step 163,
     * between the L65 arrival and the doorway) had no verb. ON: the frontier names a closed bridge `solid:bridge`, the
     * verb thrusts from a stance one or two tiles behind it, and the block-route search's relaxed proof and goal test
     * count a bridge the run can open as open (`deriveBlockRoute`). OFF: byte-identical. `SEEDLING_SPEAR_BRIDGE_VERB=0|1`.
     */
    spearBridgeVerb: true,
    /**
     * fidelity RULESREF D3 (wave 32) — A DOOR HALF A TILE OFF THE GRID IS NAMED ON THE 8 px LATTICE
     * (`solverBot.identifyAndSelect`'s frontier flood).
     *
     * L66's `teleporter@72,64` is in `building8`'s doorway — the pixel mask's notch is x 72-87, half a tile off the
     * 16 px grid — behind `bosslock@72,64`. Every 16 px node centre beside the walk's component hits the MASK first,
     * so the frontier held only scenery (*"No strategy row exists"*, survey step 163, divergence leg 579 on both arms).
     * ON: a frontier with no actionable entry is flooded again at `FINE_LATTICE` (8 px; nodes at x 76, 84 fit the
     * notch), which names the lock (`keylock`). OFF: byte-identical. `SEEDLING_FINE_FRONTIER_FLOOD=0|1`.
     */
    fineFrontierFlood: true,
    /**
     * fidelity RULESREF D1 (wave 32) — THE WALK'S DECISION GATE TIMES A PUNCHER'S PUNCH (`solverBot.punchTickAt`,
     * `dangerMap.chaserDanger`), as `SWORD_GATE_TIMED` times a BobSoldier's blade.
     *
     *     Puncher.as:111-117, 172-218   the wind-up (`attack` anim) and `attackPlayer`'s box off the body's edge
     *
     * The gate a walk opens with priced a live puncher by `threatPad` 8 while the transit probe that follows prices it
     * by the forecast's punch (U10 D2). L53 (survey step 79): the walk to the rock's stance arrives with
     * `puncher@136,96` 11 px off, and the next gate refused before any corridor was probed, so the ladder's chaser kill
     * rung never ran. ON: that gate prices a body whose one-tick forecast row carries `punch` by the punch and its bare
     * body. OFF: byte-identical. `SEEDLING_PUNCH_GATE_TIMED=0|1`.
     */
    punchGateTimed: true,
    /**
     * fidelity DETERM (c) F1 (wave 33) — A RELEASED `Cover` UNDER A HITABLE KEEPS ITS FADED ALPHA (`activators.js`'
     * inactive arm).
     *
     *     Cover.as:49-67   not `activate`: `collideTypesInto(["Solid","Player"])`; a hit that is not a `Chest` → no
     *                      `reset()` (type AND alpha kept); no hit (or a Chest) → `reset()` (Solid, alpha 1)
     *
     * The model snapped a closed cover's alpha to 1 on every inactive step (`if (!s.open) s.alpha = 1`, the Lock's
     * line), so a cover released mid-fade with an occupant in its cell and pressed again re-faded from 1 (10 steps) where
     * the game resumes from the kept alpha (≈5–6). ON: a cover's inactive step resets only when nothing occupies its
     * cell. The Chest arm is not carried: the one chest under a cover (L38) fills the cell, so nothing else can overlap
     * it while it is closed, and an opened chest is `type = ""` (`Chest.as:77`), no hitable. OFF: byte-identical.
     * `SEEDLING_COVER_HELD_FADE=0|1`.
     */
    coverHeldFade: true,
    /**
     * fidelity DETERM (c) F2 (wave 33) — A `Lock` RE-CLOSES WITH ITS ALPHA AT 0, RESTORED ONE STEP LATER
     * (`activators.js`' inactive arm).
     *
     *     Lock.as:64-97   not `activate`: `if (type == normType) alpha = 1` runs BEFORE `returnToNormal()`, so on the
     *                     re-close step type is still "" and the alpha stays 0; the next step restores it — and if the
     *                     group is active again on that step, `alpha > 0` is false and `turnOff()` re-opens at once
     *
     * The model set alpha 1 on the re-close step, so a lock re-pressed on the very next step took 101 steps to open
     * again, and the drawn alpha was 1 a step early. ON: the re-close keeps the alpha at 0 (a lag re-open is a
     * `turnOff`, and `openActivatorIdsBeforeLatestStep` counts it as the latest step's). Plain fade locks only (a touch
     * responder latches, a BossLock never re-closes). OFF: byte-identical. `SEEDLING_LOCK_RECLOSE_LAG=0|1`.
     */
    lockRecloseLag: true,
    /**
     * fidelity L41TOTEM D1 (wave 33) — THE BAIT SEARCH FLOODS EACH COMPONENT ONCE (`crusherBait.searchBaitOrdering`).
     * A COST key: no model term moves. Each escape of each stance flooded its own safe component under the next
     * configuration, and every non-empty component the search floods ends with its key in `seenStates` (or skipped by
     * `seenRegions`, whose key is already there). So a flood seeded INSIDE a component this search already flooded for
     * that configuration always ends at `continue`. Measured at sweep leg 855 (L41 Totem Part 240,144, request at seam
     * 5280): 68,406 of 68,418 floods were that duplicate, 6.96 s of the search's 9.5 s (node, both passes). ON: such a
     * seed is skipped before its flood, with the same answer, stats and order. OFF: byte-identical.
     * `SEEDLING_BAIT_COMPONENT_MEMO=0|1`.
     */
    baitComponentMemo: true,
    /**
     * fidelity L41TOTEM D1b (wave 33) — THE BAIT ALIGNMENT ASKS EACH POSITION ONCE (`crusherBait.alignmentCandidates`).
     * A COST key: no model term moves. The alignment previews from the chain's stance and never advances the run, so the
     * caller's `safeAt(p)` (`solverBot.execBait`: every live crusher's sight at p) reads only (p.x, p.y). Measured at sweep
     * leg 855: 57,874 of 96,384 asks over L41's six alignments repeated a position already asked in the same call. ON:
     * each answer is kept for the call, keyed on (p.x, p.y). OFF: byte-identical. `SEEDLING_BAIT_ALIGN_SAFE_MEMO=0|1`.
     */
    baitAlignSafeMemo: true,
    /**
     * fidelity L41TOTEM D3 (wave 33) — A BAIT'S IDLE ENDS WHEN THE CRUSHER HAS PARKED (`solverBot.execBait`,
     * `crusherBait.trimParkedTail`). The chain's escape ends in R5's fixed idle span (L41: 160 / 220 / 260 ticks), which
     * outlasts the charge: at sweep leg 855 the player stood still 28, 123 and 85 ticks with the crusher already parked
     * (236 of the plan's 2,505 ticks, ~8 s of the leg's game-paced play). ON: the fork that certifies the chain also
     * records where the trailing streak begins in which every crusher is parked and the player is at rest, and the live
     * chain's last idle span is cut to end there; `runBait` re-checks the cut chain (no contact, parked, at its park).
     * The PLAN moves (shorter); no model term moves. OFF: byte-identical. `SEEDLING_BAIT_PARKED_TAIL=0|1`.
     */
    baitParkedTail: true,
    /**
     * fidelity L100 (wave 33) — A SWING STANCE HALF A TILE OFF THE GRID IS ASKED ON THE 8 px LATTICE
     * (`solverBot.deriveSwingStance`, the `break` and `pull` verbs' stance).
     *
     * L100's `breakablerock@128,144` is the door through the wall column x 128-143, and its near side is an 8 px sliver
     * (x 120-127) between the `cliffside` masks at x 112 and the rock. Every 16 px ring cell on that side is a
     * cell centre x 120 whose 4x5 box meets the mask, so the only cells that put the slash rect on the rock were the
     * far side's (survey step 219, divergence leg 907: *"no REACHABLE stance for a swing at breakablerock@128,144"*).
     * ON: once every 16 px cell has failed, the same pixel window is asked on `FINE_LATTICE` (8 px; nodes at x 124),
     * planned in the world as it is on the 8 px lattice, as `deriveKeylockStance`'s RULESREF arm does. OFF:
     * byte-identical. `SEEDLING_FINE_SWING_STANCE=0|1`.
     */
    fineSwingStance: true,
    /**
     * fidelity L40BK2B D1 (wave 33) — THE ORBIT KILL STEERS TO A POINT THE PLAYER CAN STAND ON. `orbitKillPolicy`
     * aims at a point on a circle round the body and steers straight at it (`chooseHeld`), which is right in an open
     * room (L40's latch pocket) and wrong where the body stands in a notch above a one-tile corridor: MEASURED on L40
     * leg 853 (`<- in_L39_144_0`, OPP ON, seam 5152), `bobsoldier@880,832` is met from the burn stance's walk with
     * the player 144 px off in the x 736 shaft; the ccw candidates pin the player against the shaft wall for the
     * whole 420-tick bound, and the cw ones land one hit, then back off INTO the corridor's floor and stand inside the
     * blade when the spin stops on them (hit at orbit tick 180). ON: each aim is the free point (the player box at it
     * and the straight sweep from the player both clear of Solids, `orbitFreeAim`) nearest the policy's own angle,
     * searched in `ORBIT_FREE_AIM` steps; where none is in sight the policy follows the planner's walk toward the body.
     * The rest of the policy (spin, blade, i-frames, the one strike policy) is unchanged. OFF: byte-identical.
     * `SEEDLING_ORBIT_FREE_AIM=0|1`.
     * ⚖ ON since hammer L40-CHEST, together with `solverBot.CHASER_ORBIT_FIRST` (the maintainer 2026-12-30, "All as
     * recommended.", to: *"the Bot circles this kind of soldier first, and only where there's room to stand"*). Known
     * and accepted: over one cycle of 45 start moments of the shuffled-items game's Level 40 chest, one hit at 5 and
     * no chest at 3; and (the maintainer 2026-12-30, "Yes, go on with the changes.") one route of the survey is lost,
     * see `solverBot.CHASER_ORBIT_FIRST`.
     */
    orbitFreeAim: true,
    /**
     * fidelity L40BK2B D2 (wave 33) — THE STRATEGY BOUND COUNTS DISTINCT APPLICATIONS. `MAX_STRATEGIES_PER_GOAL` (4)
     * is documented as the number of DISTINCT obstacles one goal may clear, and the check counted every application.
     * MEASURED on L40 leg 853 (OPP ON, `orbitFreeAim` ON, seam 5152): Boss Key 2's goal applies shove
     * (`pushableblockfire@576,576`), hold (`wandlock@448,432`), burn (`burnabletree@872,784`) and the same hold again
     * from the far side of the tree, then needs the latch's hold (`wandlock@480,560`) — its fourth distinct obstacle
     * — and was refused as a fifth application. ON: the bound counts distinct `strategy(obstacle)` applications, with
     * `STRATEGY_BOUND_TOTAL` (8) applications in all as the loop's backstop. OFF: byte-identical.
     * `SEEDLING_STRATEGY_BOUND_DISTINCT=0|1`.
     */
    strategyBoundDistinct: false,
    /**
     * seedling-js-inventory-menu (C4 of fidelity-15's W0 ACK) — A C PRESS IS `useItem(Main.secondary)`.
     *
     *     Player.as:1561-1568   input(): `Input.pressed(keys[4])` → useItem(Main.primary);
     *                                    `Input.pressed(keys[5])` → useItem(Main.secondary)
     *
     * The model reads only the X press, so a C press on a live tick was a silent nothing where the game swings the
     * secondary slot (`Main.secondary`, 0 = the first slot, by default the sword). ON: a C press is routed through the
     * X press's own `useItem` arms against `secondary`'s slot, and in the same frame an X press goes first. OFF:
     * byte-identical (no committed tape presses C). `SEEDLING_SECONDARY_USE=0|1`.
     */
    secondaryUse: true,
    /**
     * fidelity LIGHTPOLE D2 (wave 34) — AN IN-ROOM POLE IS LIT BY A SPEAR THRUST FROM ITS OWN ROOM.
     *
     *     Player.as:1083-1088   genericHit: `if (t == "Spear") (e as LightPole).hit()`
     *     LightPole.as:77-84    hit(): `activate = !activate` behind a 25-tick `hitsTimer`
     *     LightPole.as:94-97    set activate → `Game.setPersistence(tag, !activate)`: the flag is written AT the hit
     *
     * The rules place an in-room pole's light as a `clear-tag` event on the pole itself, with no presser
     * (`seedlingObstacleEvents.IN_ROOM_POLE_GATE_KIND`), and the solver had no row: *"no strategy row exists for
     * solid:lightpole"*. ON: `solid:lightpole` → `pole` (`resolvePoleThrustStrategy` / `execPoleThrust`): a stance whose
     * thrust rect (`spearHitRect`) lies on the pole's bob-invariant core in one of the four facings — through a wall
     * where the rect reaches across one — walked to, ONE thrust (a second would toggle the light out), finished on the
     * run's own pole write (`earnedClears`). OFF: no row, byte-identical. `SEEDLING_IN_ROOM_POLE_THRUST=0|1`.
     */
    inRoomPoleThrust: true,
    /**
     * fidelity L12DOORS D1 (wave 34) — A WAND SHOT STOPS ON A LIVE CHASER, AND A ROOM WITH ONE MAY FIRE.
     *
     *     WandShot.as:69     solids.push("Enemy")       the shot's own list (`Mobile.as:17` + "Enemy")
     *     WandShot.as        checkEntity: `_e is Enemy` → hit(…, "Wand")   (a puncher / bob is `type = "Enemy"`)
     *
     * `levelRun.assertWandShotSolidsBound` refused EVERY shot in a room whose press census holds an Enemy-typed body
     * outside the totem / ice-turret / spinner rosters — L12's `puncher@416,256`, ~650 px from the stacked doors at
     * `@32,864` (survey steps 172/203, the solver under the locks: *"cannot place: puncher@416,256"*). The run DOES hold
     * a live box for a bridged chaser while it steps them (`chaserStateFor`, behind `stepChasersNow`'s own
     * `noclip || noDamage` gate). ON: such a chaser counts as placed, and its live box joins the shot's "Enemy" arm
     * (`wandShotBlockerAt`), so a shot that MEETS it stops there and `applyWandShotToBoss` refuses by name, as before.
     * Under `noclip`/`noDamage` (no chaser position) the room still refuses. OFF: byte-identical.
     * `SEEDLING_WAND_SHOT_CHASER_BODIES=0|1`.
     */
    wandShotChaserBodies: true,
    /**
     * fidelity L12DOORS D2 (wave 34) — A DOOR THE 16 px FRONTIER CANNOT SEE, NEARER THE AIM, IS ASKED ON THE 8 px
     * LATTICE (`solverBot.identifyAndSelect`'s frontier flood).
     *
     * `fineFrontierFlood` re-floods at 8 px only when the 16 px frontier has NO actionable entry. L12's stacked doors
     * at `@32,864` (the goal `teleporter@32,848`, survey steps 172/203) are reached through a 13 px cliffside gap no
     * 16 px node fits, and the 16 px frontier always holds some other door (a shield lock, a tree, three bosslocks), so
     * the fine flood never ran and the sealed `bosslock@112,192` refused. ON: when the 8 px flood holds an actionable
     * door the 16 px one lacks, nearer the aim than every 16 px actionable door, the 8 px frontier is asked. OFF:
     * byte-identical. `SEEDLING_FINE_FRONTIER_HIDDEN_DOOR=0|1`.
     */
    fineFrontierHiddenDoor: true,
    /**
     * fidelity L12DOORS D3 (wave 34) — A WAND STANCE THE 8 px LATTICE REACHES (`solverBot.resolveWandStrategy`).
     *
     * The strip under L12's stacked doors (`@32,864`) is reached through a 13 px cliffside gap: `stanceReaches` plans
     * at the run's 16 px lattice and found no corridor to any wand stance under `magicallock@32,864`. ON: a candidate
     * it refuses is asked once more on `FINE_LATTICE` in the world as it is. OFF: byte-identical.
     * `SEEDLING_FINE_WAND_STANCE=0|1`.
     */
    fineWandStance: true,
    /**
     * fidelity TURRETSNAP D1 (wave 35) — A LIVE ICE TURRET PRICED WHERE ITS CONTACT IS TESTED (`dangerMap`).
     *
     * `staticEnemyDanger` and `dangerVolumes` priced a live `IceTurret` at its census box (`contactRect`, the ctor
     * point). The game never tests that box: `input()` snaps a stationary axis 8 px onto `floor(v/16)*16 + 8` in the
     * same update, BEFORE `hitPlayer`, and off screen the update (contact included) does not run at all. L40's
     * `iceturret@472,400` stands at y 416 and is touched at 424 / 423.5 (hammer ICEST measured both halves of the
     * error: a stance inside the snapped body, and a stance walk refused by the unsnapped one). ON: a live turret the
     * run steps is priced at the hull of its rest two-cycle (`iceTurret.iceTurretLiveContactCycle`), and its run
     * position is unchanged. The pole thrust's crowd test (`solverBot.resolvePoleThrustStrategy`, `deriveLightPole`)
     * reads the same box. OFF: byte-identical. `SEEDLING_TURRET_SNAP_PRICING=0|1`.
     */
    turretSnapPricing: true,
    /**
     * fidelity WATERFALL D1 (wave 35) — THE CORRIDOR PLANNER PRICES THE WATERFALL'S PUSH (`botDriverV2.planTilePath`'s
     * step cost, `waterfallCarriesLeg` in its string-pull).
     *
     * `Player.as:1557`: `if (onWaterfall && (!hasFeather || v.y >= 0)) v.y += 0.8`. Only a RISING player holding the
     * Feather is not pushed. Measured in the model (L100, held right from rest): 4 px of waterfall carries the player
     * 11.4 px down, 8 px carries it 63.6 px. ON: a FLAT A* step on an armed waterfall over an open drop costs the carry
     * (`1 + 2 × WATERFALL_CARRY_DEPTH`), and the string-pull keeps no shortcut whose flat or down-diagonal leg crosses
     * one. A rising step stays free with the Feather. OFF: byte-identical. ⚠ FIXED PER PROCESS: hammer XC's cross-pass
     * escape cache keys on the digest, not on this flag — never flip it mid-solve. `SEEDLING_WATERFALL_PUSH_PRICING=0|1`.
     */
    waterfallPushPricing: true,
    /**
     * fidelity L32ROCK D1 (wave 35) — THE BOBBOSS ARENA ROCK'S ARM IS A CLEAR (`levelRun.stepBobBossArenaNow`).
     *
     * `FallRockLarge.fall()` (`FallRockLarge.as:137-143`) writes `setPersistence(tag, false)` on the frame the rock
     * arms (the player above `fallTo - 24`, not falling from the ceiling). The model stepped the arm (`bobBossEvents`'
     * `rock-armed`) but banked no clear, so `liveClears` never reported L32's {32,1}, which the game clears at t9 of
     * `apb-l32-fresh-no-fire`. ON: the arm banks the write as L82's arena rock does (`rockFlags` by `fallrocklarge` +
     * `pendingEarnedClears`). OFF: byte-identical. `SEEDLING_BOB_ARENA_ROCK_CLEAR=0|1`.
     */
    bobArenaRockClear: true,
    /**
     * fidelity REFUSALS D1 (wave 36) — A CHEST PLACEMENT IS PROBED AT ITS BODY (`solverBot.placementBlocker`).
     *
     * `Chest(_x, _y)` is `super(_x + Tile.w/2, _y + Tile.h/2)` + `setHitbox(16, 16, 8, 8)` (`Chest.as:27,30`): the body
     * is the OEL cell itself. `world.chests` rows carry no rect, so the "what else is in this cell" probe stood a player
     * box on the cell's top-left CORNER and named L25's neighbouring `rock2@80,96` (which only touches the chest at
     * x = 96) as the solid the placement is inside. ON: a chest is probed at (x + 8, y + 8). OFF: byte-identical.
     * `SEEDLING_CHEST_BODY_PLACEMENT_PROBE=0|1`.
     */
    chestBodyPlacementProbe: true,
    /**
     * fidelity REFUSALS D2 (wave 36) — A RUN STANDING IN A PIT FALLS OUT WITH NO INPUT (`solverBot` `execReachPit`).
     *
     * A fall can land the player inside a pit of the next level (L84 `fallhole1`: its 3x3 middle is one pit), and
     * `Player.checkFallingInPit` drops it again with nothing pressed. The reach-pit walk planned an A* from that start
     * tile and refused it as unwalkable (survey steps 174/202). ON: a run whose terrain probe overlaps a pit tile that
     * falls to the goal's level is stepped idle until the edge, then coasts. OFF: byte-identical.
     * `SEEDLING_IN_PIT_FALL_OUT=0|1`.
     */
    inPitFallOut: true,
    /**
     * fidelity CORPSEBUMP2 D1 (wave 36) — A CORPSE IS READ AT REST WHERE IT IS PRESSED, NOT WHERE IT WAS BEFORE THE WALK
     * (`solverBot.execCorpseWeigh`).
     *
     *     Player.as   useItem(Main.primary)   an X press with the Fire slot selected IS a Fire press, wherever it
     *                                         comes from — the walk's strike/dash policy (`strikePolicyFor` gates on
     *                                         the INVENTORY's sword, not the selected slot) presses X too
     *     IceTurret.as:172-203  bump          a Fire press near a corpse bumps it one tile away
     *
     * `execCorpseWeigh` read the corpse's tile at rest after a press, walked to the next stance, and pressed toward
     * `at + dir` — but between the read and the press the walk is driven with Fire selected, and a walk press bumps
     * the corpse on (measured: L40's latch chain with CPAIR-3 + `orbitFreeAim` + `turretSnapPricing` OFF, the walk to
     * bump 2's stance pressed `up+primary` on its first tick and the corpse glided (30,25) → (30,24); `runFire` then
     * refused *"ALREADY on (30,24)"* as a `BotDriverV2Error` with no `perTick`; the game, p4g at 0 px, moves it the
     * same way). ON: after each stance walk the corpse is re-read — a walk Fire press younger than its bump window is
     * stood out, and a corpse that is gliding or off the rest cycle it was read on is waited to rest by the press's
     * own rest rule and the loop re-reads it (a bump the walk already made is not made again; a corpse the walk
     * carried past the presser refuses by name); an unmoved corpse costs no tick. A refusal inside `runFire` carries
     * the run's `perTick`. OFF: byte-identical. `SEEDLING_CORPSE_BUMP_REST_READ=0|1`.
     */
    corpseBumpRestRead: true,
    /**
     * fidelity SHIELDBUMP D1 (wave 36, ⚖ hammer-2's licence 2026-10-31) — THE SPINNER FORECASTS STEP THE PLAIN SHIELD
     * BUMP (`levelRun.spinnerForecastWithPress`, `spinnerFightForecast`).
     *
     *     Player.update       `addShield(); shieldBump();` above `super.update()`, after every enemy's update
     *     Player.shieldBump   `if (shieldObj && v.length > 0)` each "Enemy" the box touches: `o.knockback(shieldForce, p)`
     *
     * Both forecasts named `shieldBumpNow` unmodelled for ANY carried shield, so hammer-phase A's `pressEscape` made no
     * claim after the shield. ON, with the PLAIN shield: on every row the forecast is TOLD the player's state (`x`, `y`,
     * `vx`, `vy`, `direction`: a new optional `players` source, the `positions` the press's own tests ask, up to the
     * last of them, or a cursor `advance(state)`), the bump is stepped as the run steps it (`shieldBumpTouches` /
     * `enemyKnockbackV` with `SHIELD_FORCE`, after the bodies' step and before the sword's tests). The bump is reported
     * modelled ONLY on a forecast whose every row was stepped with a state; any other forecast (a row with no state, a
     * zero-row probe, the dark shield) names it as before, in the same words. OFF: byte-identical.
     * `SEEDLING_FORECAST_SHIELD_BUMP=0|1`.
     */
    forecastShieldBump: false,
    /**
     * fidelity L100LATTICE D1 (wave 36) — A WALK TO AN 8 px STANCE PLANS ON THE 8 px LATTICE (`solverBot.walkToUnder`).
     *
     * A stance whose existence was answered on `FINE_LATTICE` (`fineSwingStance`'s fresh cells, `fineWandStance`,
     * `fineFrontierFlood`, the bridge / pole-thrust / light-pole stances the 16 px plan refused) was then WALKED on the
     * run's 16 px lattice, whose plan reaches it only when no 16 px node is near: `nearestGoalNode` otherwise aims at a
     * node up to two cells away and the string-pull's fallback keeps the target as a last segment nothing checks.
     * Measured on survey step 219 (L100): the break stance (124,140) for `breakablerock@128,144` was walked as
     * `… (104,136) (124,140)` through `cliffside0@112,128` and stalled 400 ticks. ON: the walk to such a stance asks
     * the 8 px lattice first (the FRONTIER3 fine walk), and a throw there falls back to the 16 px plan as before.
     * OFF: byte-identical. `SEEDLING_FINE_STANCE_WALK=0|1`.
     */
    fineStanceWalk: true,
    /**
     * fidelity FROZENPRESS D1 (wave 37) — THE WALK'S STRIKE STANDS DOWN ON A TICK WHOSE INPUT THE GAME REFUSES.
     *
     * `Player.input()` returns at its first line while `frozenTimer > 0` (`Player.as:1521`), and an `IceTurretBlast`
     * contact sets it to 15 above the player's `freezeStep` (`IceTurretBlast.as:51-53`, `Player.as:532`): fourteen
     * refused ticks, a `primary` press on any of them LOST (`levelRun`'s `FROZEN_TICK_PRESS`, kept). The opportunistic
     * strike (`strikePolicy.decide`, asked by every run-side walk: `drive`, `runDwell`, `runShove`,
     * `guardedChaserDwell`, `execBreak`, `orbitKillPolicy`) pressed into that span — leg 860 (A5, `forecastShieldBump`
     * + `PRESS_ESCAPE_EXACT` ON) refused at t2119 so. ON: each of those sites hands `decide` the run's
     * `freezeForecast` (`strikeDecideOpts`): the blasts in flight stepped one tick on copies against the tick-top box,
     * and the timer's decrement — exact from the state at scheduling time. On a refused tick the policy takes no aim and
     * no press (an owed aim is dropped). OFF: byte-identical. `SEEDLING_FROZEN_PRESS_FORECAST=0|1`.
     */
    frozenPressForecast: true,
    /**
     * fidelity L105 D1 (wave 37) — A PREVIEW STEPS THE DRIFTING BEAMTOWER SOLID, TICK BY PREVIEWED TICK.
     *
     * `BeamTower.update()` drifts the tower by `y += 0.3·sin(worldFrame(100, 2)/100·2π)` at that frame's `Game.time`
     * (`beamTowerDrift`, ON), and the tower updates BEFORE the player, so the player's sweep on frame k meets the Solid
     * where its k-th update left it. `run.previewStepper()` built its options ONCE, so every previewed tick walked
     * against the Solid as it stood at the preview's start. Measured, sweep leg `level_105 <- in_L104_0_16 ->
     * exit:out_teleporter_80_144` (seam 5689): BEAMLANE's lane walk to (40,24) previewed clean for 413 ticks, and the
     * run, driving those keys, was stopped by `beamtower@48,40`'s risen Solid at x 58.41 from t211, beamed at t243,
     * knocked into `pit@48,0` and died three times. ON: `previewWalk` hands each step its previewed tick, and the stepper
     * swaps the towers' Solids for their forecast at that tick (`beamTowerDrift` alone, from the live `y` and
     * `Game.time`; a ceremony, an unknown `y` or no clock keeps the snapshot). OFF: byte-identical.
     * `SEEDLING_PREVIEW_BEAM_TOWER_DRIFT=0|1`.
     */
    previewBeamTowerDrift: true,
    /**
     * fidelity CEREMONY126 D1 (wave 37b) — THE WALK'S STRIKE STANDS DOWN WHERE A PICKUP'S CEREMONY WOULD SWALLOW ITS
     * THRUST. A placed pickup is touched at a tick's TOP from where the previous tick left the player
     * (`Pickup.update` → `collide("Player")` → `pick_up()`, `Pickups/Pickup.as:78-83`; `levelRun.pickupUnderfoot`), and
     * that tick is the ceremony's first `Game.freezeObjects` frame (`Pickup.as:95`). `Player.update` still calls
     * `slash()` on it (`Player.as:560-563`; only `Mobile.mobileUpdate`'s friction/input/move is gated, `Mobile.as:35-41`)
     * and `genericHit` returns at its first line (`Player.as:1075-1078`): the thrust a press scheduled on the tick
     * before is LOST (`levelRun`'s `FROZEN_TICK_PRESS`, kept — the game's rule). Measured: route-survey step 125 (L64
     * Ghostspear; the brief's "126") refused so at t43/t44. ON: `levelRun.freezeForecast` also carries `pickupGap` (the
     * least Chebyshev gap from the box to a touchable uncollected pickup, `pickupUnderfoot`'s own skips), and
     * `strikePolicy.ceremonyGuard` drops an aim (two ticks of travel) or a press / scheduled press (one tick) whose
     * thrust could land on that first frozen frame — `owed` untouched, as the talk guard. Needs `frozenPressForecast`
     * (it rides `strikeDecideOpts`). OFF: byte-identical (`pickupGap` absent). `SEEDLING_CEREMONY_PRESS_FORECAST=0|1`.
     * ⛓ fidelity CEREMONYEXACT D1 (wave 37c): EXACT, not a bound. The forecast also carries `ceremonyStep`
     * (non-enumerable; `levelRun.ceremonyStepNow`), and the policy asks it with the held sets it is about to send (a
     * press: its keys; an aim: its key, then the press alone) — stepped with the run's own stepper, a refusal only when
     * the ceremony starts on the thrust's tick. Measured at 028da05be1: every one of the bound's stand-downs on L40 legs
     * 368/371 and the L40 kill rung was bound-only; ON they and survey steps 141/183/221/236 equal OFF, step 125 SOLVED.
     * A caller that passes no held sets (3 arguments) keeps CEREMONY126's bound.
     */
    ceremonyPressForecast: true,
    /**
     * fidelity CEREMONY126 D2 (wave 37b) — A COLLECT GOAL'S STANCE WALK ENDS WHEN ITS PICKUP'S CEREMONY STARTS ON IT.
     * The walk to a collect stance can cross the pickup's own rect (L64's Ghostspear: rect [74,86)×[30,34), stance =
     * the placement (72,24) above it, the walk from the south). The touch starts the ceremony (t44 at (72.958,34.784),
     * measured) and the player is frozen while its dialogue waits for X releases (`NPC.talk`, `Input.released`) — but
     * `drive` kept holding movement keys toward the stance for its whole 400-tick budget: *"collect (72,24) stance
     * waypoint 0 (72,24): not reached within 400 ticks; stalled at (72.958,34.784)"*. ON: that walk (`walkTo`'s
     * `ceremonyEnds`, asked only by the collect goal's stance walk) returns as soon as `inCeremony` is up, and the
     * verb (`execCollect` → `runCollect`, whose approach loop already exits on `inCeremony`) pages the ceremony with
     * `ceremonyCadenceStep`. OFF: byte-identical. `SEEDLING_CEREMONY_WALK_HANDOFF=0|1`.
     */
    ceremonyWalkHandoff: true,
    /**
     * fidelity L25APITEM D1 (wave 37d) — A PLAYTHROUGH AP CHEST IS STAGED AS THE `apitem` THE DELIVERY SHIPS. The host
     * rewrites every randomized location of the playthrough into an `<apitem>` (`apPlacementRewriter.rewriteRecordSet`,
     * `seedlingRandomizerWiring`: `vanillaRecordSet` → `buildPlacementTable` → `rewriteRecordSet`), the 16 ledger chests
     * included, so on the game (p4g, the delivered rooms) `Level 025 - Chest` is a NON-SOLID `Pickups/APItem`
     * (`APItem.as:114-115`: `super(_x + Tile.w/2, _y + Tile.h/2, …, false)`, `setHitbox(8, 8, 4, 4)`) taken on OVERLAP
     * from any side (`Pickup.as:78`, `collide("Player", x, y)`), not a `Chest` Solid opened from its bottom line
     * (`Chest.as:63`). The model already builds and takes an apitem exactly (F2: `levelWorld`'s `apitem` row,
     * `solverBot.apItemTakenOnTick`, the `apitem` verb); what it lacked was the ROOM: the route survey staged the
     * UNREWRITTEN map document. ON: the survey's MODEL rooms are `apChestDelivery.deliveredChestDocument(atlas)` — each
     * ledger chest replaced by the rewriter's own `apitem` element (same cell, its vanilla tag) — so a `collect-placement`
     * at the chest resolves strategy `apitem`. A chest that is NOT an AP location (a generated set's door / loot chest,
     * a vanilla-room tape) is untouched: no other reader consults this key. OFF: byte-identical. `SEEDLING_AP_CHEST_ITEM=0|1`.
     */
    apChestItem: true,
    /**
     * fidelity KNOCKBACK376 D1 (wave 37c) — A BROKEN `BreakableRock`'S CELL STAYS SOLID TWO OBSERVATIONS PAST
     * `goneAt`, MEASURED ON THE GAME. `goneAt` is `endAnim`'s update (CLEARTAG witnesses the write there), but the rocks'
     * query reads `ticksCompleted + 1` (the bridges' convention: it frees the cell one update BEFORE `endAnim`; SLOTS
     * D4a fixed the same for the tree) and `endAnim`'s `FP.world.remove` only lands at its update's end
     * (`World.as:118-124`, `Engine.as:69-78`): the game first lets the move into the cell on observation `goneAt + 2`.
     * Leg 376's knocked-back player went through `breakablerock@176,128`'s cell at t1256; the game held it until t1258
     * (`fidelityRockGone.js`: p4g witnesses at 0 px). ON: `brokenRockIds` lags the solid by `ROCK_GONE_FENCEPOST_TICKS`
     * (2); `goneAt`, the write and `rocksBroken` are unchanged. OFF: byte-identical.
     * `SEEDLING_ROCK_GONE_FENCEPOST=0|1`.
     */
    rockGoneFencepost: true,
    /**
     * fidelity DRILLWATER D1 (wave 37e) — A DRILL THAT HOPS ONTO WATER DROWNS. `Drill.as` overrides none of
     * `dieInWater` / `dieInLava` / `canFallInPit` (`Enemy.as:33,39-40`), and `Drill.update` calls `super.update()` first,
     * so `Enemy.update`'s terrain switch (`Enemy.as:62-112`) reads the cell the hop landed on at the drill's NEXT on-screen
     * update: water (1) and lava (17) set `destroy` (the 0.1 `Mobile.death` fade, removed at alpha <= 0); a pit (6)
     * latches `fallInPit` (the centring pull `/10`, `alpha -= 0.05`, `destroy` + `fell` at <= 0; `fallSpinSpeed` is
     * cosmetic RNG, never modelled). A destroyed or falling drill bills no contact (`destroy` gates `hitPlayer`; the
     * descent replaces `super.update()`) and the danger map stops pricing it, but it stays an "Enemy" to another drill's
     * hop until removed. ON: `drill.stepDrill` runs the switch (ctx `tileTypeAt`), `levelRun.stepDrillsNow`'s DRILL D2
     * refusal ("terrain switch … not modelled for a drill") is retired, `drillBodies` carries `fallInPit`/`fell`.
     * Measured: L91's `drill@64,80` is the one shipped drill with a fatal tile in its hop reach (water (40,120), 4 hops).
     * OFF: byte-identical. `SEEDLING_DRILL_TERRAIN_SWITCH=0|1`. ON since the DRILLWATER flip (⚖ user 2026-11-08).
     */
    drillTerrainSwitch: true,
    /**
     * fidelity L39PHANTOM D1 (wave 38) — A SPINNER THE RUN'S ROSTER LOST IS GONE, WHATEVER KILLED IT. The danger map's
     * static ingredient (`dangerMap.staticEnemyDanger` / `dangerVolumes`, through `spinnersTheRunSteps`) skipped a
     * census spinner only while it was in the live roster or had a LANDED press hit (`spinnerPressHits`), so a spinner
     * killed by anything else — a Pulser's ring (`Pulser.as:108-111`, `t: "Pulse"`), a bomb, a dark hit, a ghost swing,
     * water, lava, a pit — was priced as "a static Enemy body at its placement" for the rest of the visit. Measured: L39's
     * `pulser@64,96` kills `spinner@112,88` (game-witnessed at 0 px, `fidelityL39Phantom` /
     * `probe-seedling-l39-pulser-kill.mjs`: destroy t1267, gone from the game's world t1278), and the census leg
     * `level_39__r25c9 <- in_L38_144_0 -> Level 039 - Totem Part 72,40` refuses on that placement. ON: a spinner in
     * `world.spinners` (the roster the visit was built with) and absent from `run.entities('spinnerBodies')` is not priced
     * at its placement; one in its death fade is still in the roster (and still harmful: the live arm prices it); a run
     * with no roster read or a world with no spinner list is priced as OFF. OFF: byte-identical.
     * `SEEDLING_SPINNER_ROSTER_GONE=0|1`. ON since the wave-38 joint flip (⚖ user 2026-11-10).
     */
    spinnerRosterGone: true,
    /**
     * fidelity FIRESPINNER D1 (wave 38) — A FIRE PRESS THAT REACHES A SPINNER KNOCKS IT BACK AND DOES NO DAMAGE.
     * `Player.fire()` dispatches `genericHit(e, "Fire", fireForce 0.325, 0)` ELEVEN times a hit tick for an "Enemy"
     * (`hitables[0]`; `vc` is not cleared between the eleven passes, `Player.as:1022-1033`), and `Enemy.hit`'s
     * `hitByFire || t != "Fire"` is false for a Spinner, so each is `knockback(0.325, player)` and nothing else — no
     * `hits +=`, no `hitsTimer =`, and none at all while `hitsTimer > 0` (unless the dark latch) or under the freeze
     * (`Enemy.as:141-181`, `Player.as:1065-1077`). `FIRE_ARM_POLICY.Spinner` said `modelled`; the dispatch had no arm, and
     * `fireRespondersIn` tested the spinner's `.oel` PLACEMENT, so a press whose flame met the BODY did nothing in the
     * model and a press near the long-vacated cell threw (*"`FIRE_ARM_POLICY` calls Spinner modelled and this dispatch
     * has no arm for it"*). ON: `fireRespondersIn` takes the run's live spinner bodies (`spinners`, the sword census's
     * join: a removed one drops out, type "Enemy", 11 dispatches) and `applyFire`'s Spinner arm calls
     * `spinner.hitSpinner(t: 'Fire')` once per dispatch. Game witness: `fidelityFireSpinner.js` (p4g, 0 px). OFF:
     * byte-identical (the placement test and the throw). `SEEDLING_FIRE_SPINNER_ARM=0|1`. ON since the wave-38 joint flip (⚖ user 2026-11-10).
     */
    fireSpinnerArm: true,
    /**
     * fidelity ROCKFIRE D1 (wave 39) — A FIRE PRESS THAT REACHES A BREAKABLE ROCK BREAKS IT EXACTLY WHEN A SWING WOULD.
     * `Player.genericHit`'s rock arm is `(e as BreakableRock).hit(hasGhostSword ? 1 : 0)` for every `t`
     * (`Player.as:1087-1090`), and `hit` is `if (rockType <= _t) play("break")` (`Puzzlements/BreakableRock.as:57-67`):
     * Fire breaks a rockType-0 rock with or without the Ghost Sword, and a ghost rock (rockType 1) only with it held;
     * `endAnim` writes the rock's persistence flag and removes it. A BreakableRock is `type = "Solid"`
     * (`hitables[6]`): five dispatches a hit tick, of which the first is the whole effect (`Spritemap.play`
     * early-returns). `FIRE_ARM_POLICY.BreakableRock` said `modelled` and `levelRun.applyFire` had no arm, so a Fire
     * press whose flame reached a rock threw (*"`FIRE_ARM_POLICY` calls BreakableRock modelled and this dispatch has no
     * arm for it"*). ON: `applyFire`'s BreakableRock arm calls `hitBreakableRock`, the sword arm's own body (hoisted
     * unchanged: one model of the rock, `breakableRocks.hitRock`, the same `goneAt`/flag/`rockGoneFencepost`
     * handling), on the sword arm's clock, and not at all under the freeze; the census row's type is "Solid". Game
     * witness: `fidelityRockFire.js` (p4g, 0 px: L40's rock with and without the Ghost Sword, L101's ghost rock with
     * and without it). OFF: byte-identical (the throw). `SEEDLING_FIRE_ROCK_ARM=0|1`. ON since the ROCKFIRE flip (⚖ user 2026-11-11).
     */
    fireRockArm: true,
    /**
     * fidelity FIREBREAK D1 (wave 40) — THE SOLVER'S `break` VERB TAKES FIRE WHEN THE RUN HOLDS NO SWORD. The game
     * breaks an ordinary rock (rockType 0) under a Fire press with or without the Ghost Sword (`fireRockArm`, ROCKFIRE:
     * `genericHit` → `BreakableRock.hit(hasGhostSword ? 1 : 0)`, witnessed), and `solverBot.resolveBreakStrategy`
     * refused every run whose selected slot was not the Sword or a modelled Ghost Sword. ON (and `fireRockArm` ON, the
     * model's arm): a run that HOLDS Fire (an inventory read, never a grant) and holds neither the Sword nor the Ghost
     * Sword is resolved to a Fire break — `rockBreaksUnder` first (a ghost rock without the Ghost Sword stays refused by name), then a stance
     * whose flame reaches the rock and NOTHING ELSE (`presses.auditFire`: the 32x32 rect, the 16 px radius cut; the
     * burn verb's candidates and lean; a rock already broken this visit is not there to reach), reachable by
     * `stanceReaches`. `execBreak` settles, leans, re-asks the audit where the walk stopped, selects the Fire's slot
     * (`equip`, restored after), presses once and waits for the run's own `brokenRocks` plus the leg's wait: the
     * sword's `WAIT_AFTER_PRESS_TICKS` moved by the flame's later first test (`FIRE_WINDOW.firstHitTick` 4 against a
     * swing's 1; ROCKFIRE's witness: press + 4 hit, flag `goneAt + 1`, cell `goneAt + 2`). `rockHypothesis` admits a
     * rock for such a run on the same two guards and where some cell's flame reaches it alone (L40's three and L41's
     * two have none, and stay walls). A run that holds the Sword keeps the sword's path whatever slot is
     * selected. Game witness: `fidelityFireBreak.js` (p4g, 0 px, hitless). OFF: byte-identical (the refusal that
     * names the sword). `SEEDLING_FIRE_BREAK_ARM=0|1`. ON since the FIREBREAK flip (⚖ user 2026-11-11).
     */
    fireBreakArm: true,
    /**
     * fidelity FENCEPOST D1 (wave 40) — A SPINNER WHOSE FADE REACHED ZERO LEAVES THE ROSTER ON THE READ THE GAME'S WORLD
     * HAS DROPPED IT BY. `Mobile.death` (`Mobile.as:60-71`) calls `FP.world.remove` on the alpha-zero update, and
     * `Engine.update` (`net/flashpunk/Engine.as:70-78`) is `FP._world.update(); FP._world.updateLists();`: the entity is
     * out of the world, and `Spinner.removed()` has run, at the END of that update, so no read between frames lists it.
     * On that update itself it is still in every type list (`Spinner.update` swings the hammer below `super.update()`
     * with no `destroy` test, `Enemies/Spinner.as:66-76`; a block's sweep still collides with it). `spinner.stepSpinner`
     * sets `removePending` on the alpha-zero step and `removed` at the top of the NEXT step, so every between-ticks read
     * (`run.entities('spinnerBodies')` and its consumers — `dangerMap.spinnerDanger`'s live arm at horizon 0, the
     * solver's kill-end test, the skins —, the press and fire censuses, `spinnerDeaths`) listed the corpse for one
     * observation the game does not (L39PHANTOM D0, `fidelityL39Phantom.isRemovePendingFencepost`: the game's last
     * listed read is t1277, the model's t1278). ON: `levelRun.advance` settles a pending removal at the END of the tick
     * that stepped it (`settleSpinnerRemovalsNow`: `removed: true, removePending: false`), below everything that
     * tick's update reads, so the alpha-zero tick's contact and block sweep still see the body, and runs the removal's
     * own write loop there (`spinnerWrites`, the banked clear, `assertSpinnerRemovalIsDeclared`'s kill-lock
     * declaration) with the values it stamped a tick later — one clock, not two: no read has the body gone and its
     * ledger empty (`solverBot`'s kill verb ends on the roster and then asks `spinnerKillLockOpens`). Nothing stepped
     * changes: every committed tape's observation stream is byte-identical ON and OFF. What moves is a PLAN: a kill
     * verb ends one tick sooner per spinner death. `spinner.js` is not changed (the hammer arc's forecasts step their own copies with it). Game witness: the D0
     * recording `fixtures/l39shaft-witness/l39phantom-pulser-kill.json` (p4g), zero fencepost ticks ON. OFF:
     * byte-identical. `SEEDLING_SPINNER_REMOVE_READ=0|1`.
     */
    spinnerRemoveRead: false,
    /**
     * fidelity ROCKBUTTON D1 (wave 41) — A LANDED FALLROCK IS A SOLID, AND A SOLID HOLDS A BUTTON DOWN. `Button.update`
     * collides `["Player","Enemy","Solid"]` and excludes only a `Cover` (`Puzzlements/Button.as:16,30-39`); a `FallRock`
     * is `type = "Solid"` from the landing (`Scenery/FallRock.as:80`) and from the ctor of every later visit
     * (`:42-47`), and a `FallRockLarge` the same (`Scenery/FallRockLarge.as:50-56,100`). `levelRun.movingSolidsNow()` —
     * the one list `stepActivators` presses buttons with (`pressedGroups` / `presserDown`), holds a lock or cover open
     * with (`occupied`), and `fallRocksArmedBy` / `activatorsNow` read — carried pushed blocks, crushers and ice turrets
     * but no landed rock, so the model read `button@112,240` up under L28's fallen `fallrock@112,240` while the game holds
     * it down and fades `grasslock@176,208` open (hammer ROCK-HOLDER's witness; this slice's D0,
     * `fixtures/rockbutton-witness/`: the lock writes {28,2} at t102 and the walk crosses its tile, 0 hits). ON: every
     * LANDED FallRock / FallRockLarge of the room (`fallenRocksNow()`'s `fallrock` / `fallrocklarge` rows: the per-visit
     * rocks, L32's arena rock, L82's arena rock) joins the list. A Moonrock (`fallenRocksNow`'s third family) is NOT
     * added here: no shipped button lies under one (census in the slice report). AND THE SPAN: `Button` / `Lock` /
     * `Cover` have no `Game.freezeObjects` gate, so through a rope-dropped rock's 181-frame frozen span (which `dropRock`
     * collapses into one tick) they keep updating — ON, `levelRun.spanActivatorFrameNow` steps them on every span frame
     * but the release frame (the pull tick's own end-of-tick step is that one), the rock a Solid from its landing frame
     * (`Game.as:2341,2353`: added after the `Button`, so it updates first). Game-witnessed: L28's rope cut in play opens
     * the lock at t166 (the list alone, no span step: t257; OFF: never). The button- and wand-dropped spans (`dropRocksTogether`) are NOT stepped:
     * unwitnessed, and none of their rocks lands on an activator. OFF: byte-identical.
     * `SEEDLING_FALL_ROCK_HOLDS_BUTTON=0|1`. ON since the ROCKBUTTON flip (⚖ user 2026-11-12).
     */
    fallRockHoldsButton: true,
    /**
     * fidelity CORRIDORFLIP D2 (wave 42) — THE CORRIDOR FORECAST READS ITS FROZEN GEOMETRY ONCE PER BOX.
     *
     * `corridorBodyPricing`'s forecast (`levelRun.corridorBodyForecastNow`) freezes the room's solid/tile context
     * (`spinnerCtx()`) once and steps every wallflyer and drill against it on every previewed tick. A resting
     * wallflyer re-asks `decideMotion`'s four wall probes and its tile every tick, at the same position, against the
     * same frozen context. MEASURED at `a3a5b8182e` (node `--cpu-prof`, the L22 leg `level_22 <- in_L29_0_224`): 62 %
     * of the ON solve is the forecast's `step`, 55 % inside `stepWallFlyer`, most of it `collidesSolid` — the cost the
     * wave-17 CI read named (legs done → DEADLINE at the walk site). ON: the forecast memoises the frozen context's
     * `collides(rect)` by the rect's `x,y,w,h` and `tileTypeAt(x, y)` by the point, for the life of one forecast (a
     * `fork()` shares the cache: the same frozen context). Neither read changes inside a forecast (the run is not
     * advanced while a preview steps it), so every answer is the same one; the drills' "Enemy" half (other drills,
     * chasers) and every line test are NOT memoised. Only reached while the forecast runs (`corridorBodyPricing` ON or
     * the timed pass's `drillPass`). OFF: byte-identical. ⛔ OFF by default (no licence);
     * `SEEDLING_CORRIDOR_FORECAST_MEMO=0|1` for a node measurement.
     */
    corridorForecastMemo: true,
    /**
     * fidelity WALLFLYERCORPSE D2 (wave 45) — A WALLFLYER THE RUN NO LONGER HOLDS LIVE IS NOT PRICED AT ITS PLACEMENT.
     * `dangerMap.staticEnemyDanger` priced every wallflyer at its `.oel` placement box for the whole visit, including
     * one the run had killed (hammer WALLFLYER-GAPS §3: survey step 35, L22 → L29, the kill arm takes
     * `wallflyer@48,112` at t134 and `wallflyer@64,80` at t311, and at t432 the dashless corridor meets the dead
     * @64,80's placement at (81.0,96.7) and the ladder EXHAUSTS; the JS runtime's L22 → L29 refusal is the same ghost).
     * The drills already skip a removed body (`liveDrill?.removed`); wallflyers had no equivalent. The game: a wallflyer
     * touches the player only through `Enemy.hitPlayer`, gated `!destroy && currentAnim != "die" && hitsTimer <= 0`
     * (`Enemies/Enemy.as:211-221`), called from `Enemy.update` only when `!destroy` (`:106-111`); `WallFlyer.startDeath`
     * plays "die" (`Enemies/WallFlyer.as:47-51`) and the anim's `endAnim` sets `destroy` (`:99-110`); `Player.hit` has
     * no other wallflyer caller. So a DYING body (the "die" anim on, then `destroy` while it fades) never hurts, and a
     * removed one is not in the world. ON: a wallflyer whose id has no LIVE row in `run.entities('wallFlyerBodies')`
     * (live = `!destroy && dieAnim === null`, the family's own reading) is skipped, when the family is an array. A LIVE
     * flyer keeps its placement price (the WAIT arm has no other wallflyer price; D1(b) in the slice report).
     * OFF: byte-identical. Shipped OFF (⚖ user 2026-11-15, "OFF key, flip later"); ON since the WALLFLYERCORPSE flip
     * (⚖ user, planning-21's session; licence bound to this flip's SHA). `SEEDLING_WALLFLYER_CORPSE_GONE=0|1`.
     */
    wallFlyerCorpseGone: true,
    /**
     * fidelity DARKSUITSTATIC D2 (wave 46) — THE DARK SUIT RETALIATES INTO A STATIC BODY. `Player.hit` calls
     * `if (e && hasDarkSuit) e.hit(darkSuitForce 1, new Point(x, y), darkSuitDamage 1, "Suit")` inside its own gate
     * (`Player.as:1384-1387`), and `Enemy.hitPlayer` passes the body as `e` (`p.hit(this, 3, …)`, `Enemies/Enemy.as:
     * 211-221`). The static scan (`levelRun.stepContactsNow`) passed no `retaliate`, so every static contact under the
     * suit was refused by name (`playerHit`'s `byEnemy`) — met by hammer at L63 `darktrap@128,272`. D1's census of the
     * scan's classes (`IceTrap`, `SandTrap`, `DarkTrap`, and `Turret` relabelled by `STATIC_SWORD_ARM`), from the AS3:
     * `DarkTrap.hit` is EMPTY (`Enemies/DarkTrap.as:56-59`) and `IceTrap` sets `canHit = false` (`Enemies/IceTrap.as:32`,
     * `Enemy.as:147`) — no effect; `SandTrap` takes `Enemy.hit` (empty `knockback`) on F4's damage row: hits, the
     * 30-tick i-frames that gate its own `hitPlayer`, the `hitByDarkStuff` latch, and a third hit's "die" staged as the
     * sword arm stages it plus the one graphic step `World.update` gives a blow inside the body's own update. `Turret`
     * is NOT declared: its fire gate reads `hitsTimer` after `super.update()` (`Enemies/Turret.as:45-79`) and the model
     * steps that half above the scan, so it stays refused, and the refusal now says why. ON: the scan passes the
     * declared `retaliate`, and the row lands in `playerHits[].retaliation`. OFF: byte-identical.
     * `SEEDLING_DARK_SUIT_STATIC_RETALIATION=0|1`.
     * ⛓ ON by default (⚖ the maintainer 2026-12-24: "All four"); `0` is the old OFF arm.
     */
    darkSuitStaticRetaliation: true,
    /**
     * fidelity L39HIT D2 (wave 47) — A SPINNER FORECAST STEPS THE ROOM'S PULSERS, AND THEIR PULSE HITS ITS BODIES.
     *
     * `Pulser.hit` (`Pulser.as:87-116`) collects every "Enemy" within `radiusHit` 22 and calls `Enemy.hit(force 6,
     * pulser point, damage 1, "Pulse")` (`Enemy.as:141-181`: `hits += 1`, `hitsTimer` 30, an atan2 knockback), and a
     * pulser whose group latched pulses forever. `advance` steps that (`levelRun.stepPulsersNow`'s enemy arm, after the
     * bodies: `Game.as:2357` adds the pulser before `:2416` the spinner, and `World.addUpdate` prepends), but every
     * spinner FORECAST stepped only the bodies, so a body a periodic pulse was about to shove stayed on its old line.
     * MEASURED (L39, the seed-1 whole-game walk's 2864 t dashless plan, rebuilt at seam 30036 and game-witnessed on a
     * fresh p4g page at 0 px): `pulser@64,96` hits `spinner@112,88` at t1317; the walk segment's forecast (cut at t1310)
     * is 5.75 px off from t1318 and ~88 px off at t1522, where the walk took the body's hammer (`Spinner.as:66-76`,
     * `Player.hit`), on the game and in the model alike, with 0 hits billed. ON: `levelRun.spinnerForecast` steps the
     * room's pulsers after the bodies on every row (armed while latched or while a block or body rests on the button;
     * the player's own press counts only for the rows it has already decided, `pulserForecastStepper`'s INTERIM limit) and
     * applies their enemy arm (`hitSpinner`). Such a forecast is reused one tick on only while every pulser is what it
     * expected (`shiftedSpinnerForecast`'s clause 5), else cut fresh: the rows are the same. OFF: byte-identical.
     * ⛔ WHY IT STAYS OFF (measured 2026-12-24): ON ALONE it loses the L39 solve from the shaft witness's t300
     * (`STRIKE_BOUND_EXHAUSTED`, `fidelityPulserForecastStrike.test.js`), so it needs `solverBot.STRIKE_WALK_REACH`, and
     * that switch makes L40's Chest retry about 13 s slower (see there). ⛔ OFF by default
     * (no licence); `SEEDLING_PULSER_FORECAST_PULSE=0|1` for a node measurement.
     */
    pulserForecastPulse: false,
    /**
     * fidelity DARKSUITBOSSES D2 (wave 48) — THE DARK SUIT RETALIATES INTO A BOSS. `Player.hit` calls
     * `if (e && hasDarkSuit) e.hit(darkSuitForce 1, new Point(x, y), darkSuitDamage 1, "Suit")` inside its own gate
     * (`Player.as:1384-1387`). Four boss arms passed `e` and no `retaliate`, so under the suit each was refused by name
     * (`playerHit`'s `byEnemy`). D1's census, from the AS3 (each `e` is the boss itself):
     *   · `shieldBossStab`: `ShieldBoss.hitPlayer` → `p.hit(this, swingForce, …)` on the "stab" frames 5-8
     *     (`Enemies/ShieldBoss.as:105-114`). `ShieldBoss.hit` (`:130-151`) arms first (`if (!activated) { activated = true;
     *     return; }`); armed, the anim is "stab", so it takes the `playedSound`/`startStab(true)` arm, and `startStab`
     *     needs "sit" (`:172`): a no-op. ON: `shieldBossTakesHit(…, t 'Suit')` on the model's row, between the entity
     *     step and its graphic step, as in the game.
     *   · `bobBoss` (body `Enemy.hitPlayer`, swords `BobSoldier.swordHitting`, `Enemies/BobSoldier.as:160-172`):
     *     `BobBoss.hit` (`Enemies/BobBoss.as:163-175`) re-seeds form 2's blades, then `Enemy.hit(0, null, d, "Suit")`:
     *     hits, i-frames, the `hitByDarkStuff` latch, a kill's `destroy` (`bobBossHit`). ON (with the suit): the bill
     *     lands INSIDE `stepBobBossBody` (its `onPlayerHit`), so the re-seed precedes `spin` and the later sword lines
     *     as it does in `BobSoldier.update`.
     *   · `bossBody`: `Enemy.hitPlayer` from `BossTotem.update`'s `super.update()` (`Enemies/BossTotem.as:301`).
     *     `BossTotem.hit` (`:719-725`) → `Enemy.hit`: `onlyHitBy = "Wand"` (`:262`) and `justKnock` false
     *     (`Enemy.as:42`, `:149-180`), and `knockback` is empty (`:727`). A no-op row.
     *   · `owlBody` is NOT declared. `FinalBoss.hit` is `Enemy.hit`; `onlyHitBy = "Lava"` and `justKnock` (`Enemies/
     *     FinalBoss.as:61-62`), so a "Suit" hit is `knockback(1, p)` into `v` inside `super.update()`, and the phase
     *     arms then read `v.length` (`:126-155`). The model bills the contact AFTER `stepFinalBoss`'s arms, so it stays
     *     refused, and the refusal now says why.
     * The row lands in `playerHits[].retaliation`. OFF: byte-identical. `SEEDLING_DARK_SUIT_BOSS_RETALIATION=0|1`.
     * ⛓ ON by default (⚖ the maintainer 2026-12-24: "All four"); `0` is the old OFF arm.
     * Read from the AS3 and not recorded in the game: the Totem Boss once he walks or fires, and the Bob Boss's third
     * form touching with his body (the recordings, `fidelitySuitRecord.js`, have his sword).
     */
    darkSuitBossRetaliation: true,
    /**
     * fidelity OWLSUIT D2 (wave 49) — THE OWL'S BODY CONTACT AT ITS AS3 SLOT, AND HIS "Suit" RETALIATION. `FinalBoss.update`
     * calls `super.update()` (`Enemies/FinalBoss.as:110`) → `Enemy.update` → `mobileUpdate` (friction, the move), then
     * `hitUpdate()` and `hitPlayer()` (`Enemies/Enemy.as:106-111`; `hitPlayer` not overridden: `p.hit(this, 3, new
     * Point(x, y), damage)` behind `!destroy && currentAnim != "die" && hitsTimer <= 0`, `:211-221`), and only THEN the
     * lava test (`FinalBoss.as:116-124`), the `v.length > 4` cap and the phase arms (`:126-182`). The model billed
     * `owlBody` AFTER `stepFinalBoss`'s arms, so four reads were wrong: (1) under the suit, `Player.hit`'s `e.hit(1, new
     * Point(x, y), 1, "Suit")` (`Player.as:1384-1387`) is `Enemy.hit` with `onlyHitBy = "Lava"` and `justKnock`
     * (`FinalBoss.as:61-62`) → `knockback(1, p)` into `v`, which the cap and the walk/coast split `v.length <= moveSpeed`
     * read on the same tick (refused by name before); (2) the player's knockback `p.v`, which the barrage aim reads
     * (`:144`; refused before on a rock-spawn tick); (3) the Owl's `hitsTimer`/`destroy`, which a lava hit on the same
     * tick sets (`:120`) — the late bill skipped a contact the game lands; (4) his point, which the pod snap (`:176-177`)
     * moves. ON: `stepFinalBoss` calls the caller's `onHitPlayer` at that slot; `levelRun` bills there with `retaliate`
     * declared (`owlSuitRetaliation` → `finalBossHit(…, 'Suit')`: the clamp, the `canHit` gate, the `justKnock` shove;
     * no hits, no i-frame), the barrage aim reads the player LIVE, and the rock-spawn refusal is retired (the order is
     * the game's). The row lands in `playerHits[].retaliation` (with the Owl's `v` after the shove). Composes with
     * `darkSuitBossRetaliation`: ON here declares the Owl whatever that key says; OFF here leaves wave 48's refusal
     * (and its D1 text when that key is ON) exactly as it was. OFF: byte-identical. `SEEDLING_OWL_CONTACT_IN_STEP=0|1`.
     * ⛓ ON by default (⚖ the maintainer 2026-12-24: "All four"); `0` is the old OFF arm.
     */
    owlContactInStep: true,
    /**
     * fidelity TURRETSUIT D2 (wave 50) — A TURRET'S BODY CONTACT AT ITS AS3 SLOT, AND ITS "Suit" RETALIATION.
     * `Turret.update` calls `super.update()` FIRST (`Enemies/Turret.as:47`) → `Enemy.update` → `hitUpdate()` and
     * `hitPlayer()` (`Enemies/Enemy.as:106-111`; `p.hit(this, 3, new Point(x, y), damage)` behind `!destroy &&
     * currentAnim != "die" && hitsTimer <= 0`, `:211-221`), and only THEN the "die" return (`Turret.as:48-51`) and the
     * fire gate `else if (hitsTimer <= 0)` (`:64`). Under the suit `Player.hit` calls `e.hit(1, new Point(x, y), 1,
     * "Suit")` (`Player.as:1384-1387`); `Turret` has no `hit` override, so it is `Enemy.hit` (`Enemy.as:141-181`):
     * `hits += 1`, `hitsTimer = 30`, the `hitByDarkStuff` latch, and at `hitsMax` `startDeath` = `play("die")`
     * (`Turret.as:91-95`; `knockback` is empty, `:86-89`). The model billed the turret's contact in the static scan
     * (`STATIC_SWORD_ARM`'s relabel), BELOW `stepShootersNow`, so the fire gate and the "die" return had already read
     * the pre-hit row: wave 46 (DARKSUITSTATIC) left Turret undeclared and refused for that reason. ON: `stepShootersNow`
     * calls the caller's `onHitPlayer` at the top of each turret's turn (after `stepStaticBodiesNow`'s `hitUpdate`, as
     * `Enemy.update` orders it); `levelRun` bills the contact there with `retaliate` declared (`turretSuitHit`:
     * `enemyHit` on F4's row; a third hit stages "die" as the sword arm does, plus its graphic step on the blow's tick),
     * so the fire gate reads `hitsTimer` 30 and a dying turret returns (a shot in the barrel is replaced). The static
     * scan skips the turret (it was billed in its slot), with or without the suit.
     * Composes with `darkSuitStaticRetaliation`: ON here declares the Turret whatever that key says (that key's Turret
     * arm is never reached); OFF here leaves wave 46's refusal exactly as it was. OFF: byte-identical.
     * `SEEDLING_TURRET_SUIT_RETALIATION=0|1`. ⛓ ON by default (⚖ the maintainer 2026-12-24: "All four"); `0` is the old OFF arm.
     * ⛓ fidelity TURRETFREEZE (⚖ the maintainer 2026-12-25: "Yes, repair it now") — A FREEZE THAT STARTS IN THE SAME TICK.
     * With or without the suit, a touch on a tick that a pickup or a dialogue froze HALTED the JS page (`runFrozenTick`
     * refused it). A pickup (`Game.as:2330-2351`) and a texted NPC (`:2389-2406`) update before the turret (`:2295`), so
     * `Player.hit`'s `!Game.freezeObjects` refuses that touch. Now the slot asks the predictions `pickupTickFreeze` and
     * `dialogueFrameFreeze` are built on, for the touch alone (they are keys of their own: aim, `shootTimer` and shots are as
     * they were), and bills nothing on a texted pickup's first tick and a dialogue's frozen ticks. The dialogue's closing
     * tick bills in the slot; a texted pickup's finishing tick bills at the static scan (its release frame). A TEXT-LESS
     * pickup's tick bills once, in the slot: the game refuses the touch on F as well and lands it on F+150, which is the
     * same tick with the player's box unmoved.
     * A button-dropped rock never halted: its branch returns above the turrets' slot. The game's turret may hit on the
     * rock's release frame, the model hits one tick later, with this key at `0` too (`freezeEdgeFrames`' subject).
     * ⚠ Still refused by name: a touch on a tick frozen by `runFrozenTick`'s other callers (the tree cutscene, the Lights
     * intro, the final door, the moonrock, the Owl's intro, the two arenas). None shares a shipped room with a turret
     * (L29, L59, L62, L65); a room edited by hand could hold both.
     */
    turretSuitRetaliation: true,
    /**
     * fidelity PICKUPFREEZE D2 (wave 51) — A PICKUP'S FIRST FRAME FREEZES THE FAMILIES THAT UPDATE AFTER IT.
     * `Game.loadlevel` adds `drill` (`Game.as:2290`), `turret` (`:2295`), `iceturret` (`:2296`) and `beamtower`
     * (`:2297`) BEFORE every placed pickup (`:2330-2351`), and `World.addUpdate` PREPENDS (`net/flashpunk/World.as:937-
     * 947`), so a pickup updates first. On its first frame `Pickup.update` → `pick_up()` sets `Game.freezeObjects =
     * true` for a `special` pickup (`Pickups/Pickup.as:78-95`), and each of the four returns on it before its own
     * update (`Turret.as:48`, `IceTurret.as:58`, `BeamTower.as:54`, `Drill.as:54`; the graphic still steps). The bot
     * gates at frame START (`Bot.as:3201`), so the model's collecting tick T stands for frames F..F+150: F (the touch),
     * the 149 frames `specialTimer` runs out on, and F+150, where a TEXT-LESS pickup's `pick_up` lowers the freeze
     * (`:106-112`) BEFORE the four update, and a texted one's NPC keeps it up. The model detected the touch AFTER the
     * four stepped (`frozen: ceremony !== null`, so UNFROZEN on T), then ran the turrets' 150 frozen frames
     * (`stepShootersThroughFreeze`). ON: the touch is predicted before the four step (the detection's own pure tests,
     * re-checked at the detection; a disagreement is refused by name). The turrets step FROZEN on T; their lump is 150
     * frozen frames for a texted pickup, and 149 frozen plus one UNFROZEN release frame (spits frozen, then the turrets,
     * with wave 50's slot contact when `turretSuitRetaliation` is ON) for a text-less one. The ice turret, the beam
     * tower and the drill have no lump in this model, so their T step is frozen for a texted pickup and is left as the
     * release frame for a text-less one. With `turretSuitRetaliation` ON the T slot bills nothing (the game's
     * `Player.hit` is refused by `!Game.freezeObjects`), so wave 50's pickup-freeze refusal is never reached.
     * A dialogue's FIRST frame does not freeze (`NPC.talk` raises the flag only once `talking`, `NPCs/NPC.as:193-195`)
     * and is not touched. OFF: byte-identical. `SEEDLING_PICKUP_TICK_FREEZE=0|1`. ⛓ ON by default (⚖ the
     * maintainer 2026-12-27, all seven freeze keys together); `0` is the old OFF arm.
     * ⛓ fidelity FROZENTICK D2 (wave 53): on a TEXTED pickup's T the beam tower's main slot does NOT step at all (it
     * stepped frozen, and then `runFrozenTick`'s frozen step ran again: two updates for one frame, wave 51's row
     * `[true, true]`); `runFrozenTick`'s step is the frame's one frozen update, the skip `dialogueFrameFreeze` takes.
     */
    pickupTickFreeze: true,
    /**
     * fidelity DIALOGUEFREEZE D2 (wave 52) — A DIALOGUE'S LATER FRAMES FREEZE THE FAMILIES THAT UPDATE AFTER THE NPC.
     * `Game.loadlevel` adds `drill` (`Game.as:2290`), `turret` (`:2295`), `iceturret` (`:2296`) and `beamtower`
     * (`:2297`) BEFORE every texted NPC (`introchar :2389` … `watcher :2394` … `sign :2400`, `statue :2405-2406`), and
     * `World.addUpdate` PREPENDS, so the NPC updates first. `NPC.update` is `super.update(); talk();`
     * (`NPCs/NPC.as:128-132`), and `talk()` raises `Game.freezeObjects` only inside `if (talking)` (`:193-195`): NOT on
     * the frame `startTalking()` runs (`talking` was false at that test; the setter writes `Game.talking` only,
     * `:264-271`), and on the LAST frame the same block lowers it again before the families update (`talking = false`
     * → the setter's `Game.freezeObjects = false`, `:207-214`, `:253-255`; and the out-of-range arm, `:230-236`).
     * `Game.update`'s tail lowers it on every dialogue frame (`!canInventory()` → `inventory.open = false`, `Game.as:
     * 1044-1050`, `Inventory.as:151-154`), so every dialogue frame is a LIVE tape tick (`Bot.as:3201`). The model
     * stepped the four UNFROZEN in their main-tick slots on every dialogue tick (`frozen: ceremony !== null`; a
     * dialogue is not a ceremony) and then `return runFrozenTick(…)`, which stepped the beam tower a SECOND time
     * (frozen). ON: each slot asks a pure prediction of the talker and watcher arms (`dialogueFreezeAheadNow`: an NPC
     * already `talking` whose `stepNpcDialogue` this tick would not close it), re-checked against the arms' answer
     * (a disagreement is refused by name, as is a predicted dialogue frame another freeze pre-empts). On a predicted
     * frame the drill, the ice turret and the turret (no aim, no `shootTimer`, no shot, no `hitPlayer` bill: `Player.hit`
     * is refused under the freeze) step FROZEN, and the beam tower's main slot does not step at all: `runFrozenTick`'s
     * step is its one frozen update, in the game's place (after the NPC). The start frame and the closing frame are
     * untouched (unfrozen, as the game). Composes with `pickupTickFreeze` (a slot is frozen if either says so; a
     * dialogue and a ceremony up together stay refused by name) and with `turretSuitRetaliation` (the frozen slot bills
     * nothing, so wave 50's refusal is never reached for a dialogue). OFF: byte-identical.
     * `SEEDLING_DIALOGUE_FRAME_FREEZE=0|1`. ⛓ ON by default (⚖ the
     * maintainer 2026-12-27, all seven freeze keys together); `0` is the old OFF arm.
     */
    dialogueFrameFreeze: true,
    /**
     * fidelity FROZENTICK D2 (wave 53) — WHAT RUNS UNDER `Game.freezeObjects` RUNS ON THE MODEL'S FROZEN FRAMES TOO.
     * `Mobile.mobileUpdate` gates only friction, `input()` and the two sweeps (`Mobile.as:33-44`); `Enemy.update`'s
     * terrain switch, its pit descent, `Mobile.death`'s fade, `hitUpdate()` (the `hitsTimer` drain, `Enemy.as:223-241`)
     * and `hitPlayer()` (refused by `Player.hit`'s `!freezeObjects`) are ungated (`Enemy.as:62-111`), and so are
     * `Jellyfish`'s and `Puncher`'s chase blocks (`Jellyfish.as:45-75`, `Puncher.as:53-119`: no freeze test; Bob,
     * BobSoldier and Bulb return on it, LavaRunner and Flyer return above everything). `Game.loadlevel` adds every
     * chaser (`Game.as:2276-2301`) before the texted NPCs (`:2389-2406`), the `Button` (`:2341`) and the `FallRock`
     * (`:2353`), and `addUpdate` prepends, so on a dialogue's frozen frame and a falling rock's frames the flag is
     * already up when the chasers update. The model returned above `stepChasersNow` on those frozen ticks
     * (`runFrozenTick`) and stepped no chaser through a rock's collapsed span, so their i-frames, fades and pit falls
     * stood still. ON: `runFrozenTick` runs the chasers' frozen update (`stepChasersNow` with the freeze held, the update
     * a pickup ceremony's frames already run under `ceremonyShove`) on a placed talker's or watcher's frozen frame and a
     * button-dropped rock's frozen frame; and on every frozen frame of a rock's span (`dropRock`, `dropRocksTogether`;
     * the release frame, which the rock unfreezes before the chasers update, is not stepped: named). And the PUSHABLE
     * BLOCKS: `PushableBlock.update` and `PushableBlockFire.update` override `Mobile.update` WITHOUT calling
     * `mobileUpdate` (`PushableBlock.as:96-111`, `PushableBlockFire.as:125-142`), so a block glides through EVERY frozen
     * frame. The model's main-tick slot already steps them on a frozen tick (right); ON it also steps them on the dead
     * frames it collapses: a ceremony's and a seal piece's stepped lump, the inventory hold, a rock's span (ahead of the
     * rock and the chasers: `:2382-2384` are added after both), a text-less pickup's 150 frames and the wand's approach
     * fade. The Lights intro, the Owl intro, the final door, the moonrock and the two arenas are untouched (their raisers
     * sit between the chaser classes in the add order, or are runtime adds, and no placed chaser shares their rooms:
     * named), and the tree cutscene is not a freeze. OFF: byte-identical.
     * `SEEDLING_FROZEN_TICK_UNGATED=0|1`. ⛓ ON by default (⚖ the
     * maintainer 2026-12-27, all seven freeze keys together); `0` is the old OFF arm.
     */
    frozenTickUngated: true,
    /**
     * fidelity CEREMONYTOWER D2 (wave 54) — THE ONE UPDATE A FAMILY TAKES ON A FREEZE'S EDGE FRAMES: a texted pickup's
     * later frames, and a falling rock's release frame.
     * (1) THE BEAM TOWER ON A TEXTED CEREMONY'S DIALOGUE FRAMES. On every frame after T, `Pickup.update` calls
     * `pick_up()` again (`specialTimer < specialTimerMax`, `Pickups/Pickup.as:57-60`), which re-raises
     * `Game.freezeObjects` (`:95`) every frame until its text NPC is gone (`NPCs/NPC.as:71-79` nulls `myText` when it is
     * removed); the pickups (`Game.as:2330-2351`) are added after the tower (`:2297`) and `addUpdate` prepends, so the
     * tower's one update on each such frame is frozen. The model stepped it twice there: the main slot (`frozen:
     * ceremony !== null`), then `runFrozenTick` (wave 53's measured hand-over, `t2F:[true,true]`). ON the main slot does
     * not step it on a tick whose ceremony holds through (its dialogue does not finish this tick, read off a CLONE with
     * the tick's own talk-key release, `stepDialogue`): `runFrozenTick`'s frozen step is the frame's one update, waves 52
     * and 53's shape. The finishing tick is untouched (one step, the main slot's; it falls through, no `runFrozenTick`).
     * The ceremony branch re-checks the prediction and refuses a disagreement by name.
     * (2) A FALLING ROCK'S RELEASE FRAME. `FallRock.update` lowers the flag on the frame its camera hold runs out
     * (`Scenery/FallRock.as:92-96`) and the rock (`Game.as:2353`) updates before every family added above it: the
     * turrets (`:2295`), the drills (`:2290`), the chasers (`:2276-2301`) and the boss totem (`:2281`) take ONE UNFROZEN
     * update there, a dead frame the tape never sees. The model stepped only the player (`pendingFreeSteps`). ON, on
     * that frame of `dropRock` (a rope's pull) and `dropRocksTogether` (a button's or the wand's drop), in the game's
     * order: the spits (runtime adds, ahead of the rock: frozen), the turrets unfrozen (their aim, `shootTimer`, fire
     * gate and, with wave 50's slot, `hitPlayer`), the drills unfrozen (`dropRocksTogether` only; `dropRock` already
     * does under `drillTimedPass`), the chasers unfrozen (their move, chase and `hitPlayer`), and the boss totem with
     * the flag down. The turrets' anim runs through the span's frozen frames (and a button-dropped rock's frame A), so
     * those are stepped frozen ahead of it (`stepShootersThroughFreeze`, the shape a text-less pickup's F+150 uses).
     * A rock room holding an ice turret or a beam tower is REFUSED by name at the release frame: a NAMED INTERIM
     * (⚖ the maintainer 2026-12-27, "Land ON; refusals as interim"), on the backlog to be recorded and copied. No
     * committed room has the pair (census of 1,158 room records, 2026-12-27); a room edited on the lab page or a level
     * set loaded from elsewhere can, and there the run stops with that error.
     * Composes with `frozenTickUngated` (its frozen chaser frames are the span's others), `pickupTickFreeze`,
     * `dialogueFrameFreeze` (their predicates are asked by the main slot only) and `turretSuitRetaliation`. OFF:
     * byte-identical. `SEEDLING_FREEZE_EDGE_FRAMES=0|1`. ⛓ ON by default (⚖ the
     * maintainer 2026-12-27, all seven freeze keys together); `0` is the old OFF arm.
     */
    freezeEdgeFrames: true,
    /**
     * fidelity RELEASETICK D2 (wave 55) — A TEXTED CEREMONY'S FINISHING TICK: THE RELEASE FRAME'S ONE UNFROZEN UPDATE.
     * The finishing tick stands for two game frames. The close C: `NPC.talk()`'s last page lowers `Game.freezeObjects`
     * through the `talking` setter (`NPCs/NPC.as:207-214,250-263`) and removes the NPC deferred, and `Pickup.update`
     * re-raises it (`Pickups/Pickup.as:57-60,95`: `myText` is still set). The release R: `NPC.removed()` has nulled
     * `myText` (`:71-85`), so `pick_up`'s `!myText` arm lowers the flag and calls `removeSelf()` (`Pickup.as:106-112`).
     * The pickups (`Game.as:2330-2351`) update before the beam tower (`:2297`), the ice turret (`:2296`), the turret
     * (`:2295`) and the drill (`:2290`; `addUpdate` prepends), so the four are FROZEN on C and UNFROZEN on R. The model
     * stepped each once, frozen, in its main slot (`ceremony` still set): C's update, and R's was missing (wave 54's
     * measured hand-over, `t23-C:[true]`). ON the ceremony branch's finishing arm takes R's update
     * (`stepCeremonyReleaseFamiliesNow`): the runtime adds frozen (spits, blasts), then the flag held down for the call:
     * the tower, the ice turret, the turrets (with wave 50's slot, `turretHitPlayerNow`) and the drills, in the game's
     * order, below the chasers' C (`stepCeremonyReleaseFrameNow`) and above the chasers' and the player's R (the tick's
     * fall-through). A text-less pickup has no C and is untouched (its R is F+150: `pickupTickFreeze` for the turrets,
     * T's step for the other three); a Seed keeps the flag up and is untouched. C is the observed frame and R a dead one
     * (`setTemp` raises `Game.talking`, so `Game.as:1044-1051` lowers the flag at the end of every dialogue frame but
     * not C's): phase A's 149 dead frames and R are the measured 150. ⚠ With a `Game.time` the tower's anim is already
     * unknown here (phase A is not stepped for it, pre-existing); R's step keeps it so.
     * THE SHOTS IN FLIGHT ARE NOT FROZEN ON C (fidelity FREEZEGROUP; this text said they were). The NPC is a runtime add
     * younger than any shot, so it updates first: it lowers the flag, each spit and ice blast moves (and can hit), and
     * the pickup raises the flag again; on R they are frozen. ON, their main slot on C steps them with the flag down
     * (`levelRun.ceremonyClosesNow`). MEASURED on p4g: the spits `freeze-witness/nested-texted` t40 and
     * `turretfreeze-witness/pickup-texted` t30 (its FIRST reading of the tick already has the spit moved), the ice blast
     * `freeze-witness/release-iceblast` t81. NOT carried: a lobber's bombs (`Projectiles/Bomb.as`, gated by the same flag).
     * The rope rock's player release step needs no key: the pull frame is itself frozen for the player (the pull runs
     * inside `Player.update` above `super.update()`), so the model's pull-tick step IS the release frame's
     * (game-witnessed, `rockbutton-l28-livefall`, Δ 0). Composes with `freezeEdgeFrames` (its tower skip is on the hold
     * ticks, this is the finishing tick), `frozenTickUngated`, `pickupTickFreeze`, `dialogueFrameFreeze` (their
     * predicates are asked by the main slots only) and `turretSuitRetaliation`. No shipped room holds a texted ceremony
     * beside one of the four. OFF: byte-identical. `SEEDLING_FREEZE_RELEASE_TICK=0|1`. ⛓ ON by default (⚖ the
     * maintainer 2026-12-27, all seven freeze keys together); `0` is the old OFF arm.
     */
    freezeReleaseTick: true,
    /**
     * fidelity RELEASEPICKUP D2 (wave 56) — THE UPDATES INSIDE A FREEZE'S DEAD SPAN THAT THE MODEL DID NOT TAKE: THE
     * BEAM TOWER'S GRAPHIC THROUGH A TEXTED PICKUP'S PHASE A, AND (AN INTERIM REFUSAL) A PICKUP THE GAME COLLECTS
     * INSIDE A ROCK'S SPAN.
     * (1) The tower. `BeamTower.update` returns at its first line under `Game.freezeObjects`
     * (`Puzzlements/BeamTower.as:54-57`), but `World.update` runs every entity's graphic outside that gate
     * (`net/flashpunk/World.as:58`), so through phase A's 149 dead frames (`Pickups/Pickup.as:57-60,95-98`; the pickups,
     * `Game.as:2330-2351`, update before the tower, `:2297`) its Spritemap plays on and `animEnd` turns it: a pure
     * function of the frame count, no `y` drift, no beam test. The model stepped the turrets and the bombs through the
     * lump and not the tower, so with a `Game.time` its `lastClock` test failed from T on and a tower room with a texted
     * pickup refused rather than modelled. ON the lump steps every tower 149 frames frozen
     * (`stepBeamTowersThroughPhaseANow`, beside `stepShootersThroughFreeze`) for a TEXTED ceremony (placed, or the
     * runtime Seed, DarkSword and Fire), and claims the anim KNOWN only where every other frame of the ceremony steps
     * the tower exactly once: `pickupTickFreeze` (T's one frozen step), `freezeEdgeFrames` (one per dialogue frame) and
     * `freezeReleaseTick` (R's unfrozen step, whose `lastClock` the finishing tick's frozen C step is relabelled one
     * frame back for: the clock reads R's `Game.time` there). Without all three the lump still steps the anim and marks
     * it UNKNOWN (OFF the jump test does, except where the tower has no step before T: a ceremony on the room's first
     * tick, where OFF claims an anim 150 frames stale). A text-less pickup is not lumped: its F+150 is UNFROZEN for the
     * tower and T's main-slot step stands for it at T's anim phase (wave 51's stand-in), so a lump would count right and
     * test the beam at the wrong phase — named, not modelled.
     * (2) The pickups. `Pickup.update`'s `collide("Player")` has NO freeze gate (only `super.update()`, `Mobile`'s move,
     * has one: `Mobile.as:31-41`), so the game asks every pickup on EVERY frame of a rock's span, not only on its release
     * frame R: a pickup under the player at R was under it from the span's first frame (the player does not move through
     * the span) and is collected THERE, and its ceremony then runs INSIDE the rock's span (`pick_up` re-raises the flag
     * after the rock every frame, so R does not release: two concurrent freezes, which the model does not hold — the
     * STOP). The model's own detection already asked every span position but two: a button's frame A (the player's
     * post-move position, which the next detection meets only after the release step) and the wand's landing snap. ON
     * either one with a pickup under the player is REFUSED by name (`assertNoPickupInRockSpanNow`): avoidance as a
     * named INTERIM (⚖ the maintainer 2026-12-27, "Land ON; refusals as interim"; on the backlog). No delivered rock
     * room puts a pickup there; an edited one can, and there the run stops with that error. Composes with `freezeReleaseTick`, `freezeEdgeFrames`,
     * `frozenTickUngated`, `pickupTickFreeze`, `dialogueFrameFreeze` and `turretSuitRetaliation` (no predicate is
     * asked). OFF: byte-identical. `SEEDLING_FREEZE_SPAN_UPDATES=0|1`. ⛓ ON by default (⚖ the
     * maintainer 2026-12-27, all seven freeze keys together); `0` is the old OFF arm.
     */
    freezeSpanUpdates: true,
    /**
     * fidelity NESTEDFREEZE D2 (wave 57) — A PICKUP CEREMONY THAT STARTS INSIDE A BUTTON-DROPPED ROCK'S SPAN, ON ITS
     * FRAME A: the union of the two freezes, modelled (wave 56's STOP; its interim refusal at frame A is REPLACED under
     * this key only).
     * The game. `Button.update` (`Puzzlements/Button.as:27-39`, no freeze gate) presses from the player's post-(A−1) box
     * and `FallRock.fall()` raises the flag (`Scenery/FallRock.as:103-109`); every pickup tests the SAME box on frame A
     * (`Pickups/Pickup.as:63-84`, outside `Mobile`'s gate), so a pickup under it is collected on A — before the button
     * (`bosskey` … `seed`, `Game.as:2348-2351`) or after it (`apitem` … `fire`, `:2330-2340`), the same frame either way
     * (`addUpdate` prepends; the rock, `:2353`, updates first and is not triggered yet on A). From A the two run
     * together: the rock's wait, fall and camera hold (`:64-97`: 60 + 21 + 91 = 172 frames on L29, its release R at
     * A+172) and the pickup's `specialTimer` (`:95-105`: the flag re-raised AFTER the rock on every frame, the NPC added
     * at A+149). No frame of A+1..A+149 has a writer that lowers the flag, so they are phase A's 149 dead frames, with
     * the rock landing inside them (A+81). A texted pickup's dialogue frames follow (`Game.update`'s
     * `inventory.open = false`, `Game.as:1044-1051`, lowers the flag at each one's end); the rock's camera timer counts
     * down through them, and its R (`cameraTimer == 0` → `freezeObjects = false; resetCamera()`) writes a flag that is
     * already down there and that the pickup re-raises after it — R moves only the camera. A text-less pickup lowers the
     * flag on A+150 (`:106-112`, nothing re-raises it), so it ends the union EARLY: the rock's last 22 frames are live,
     * the camera still at the rock. Either way the union's dead frames are the ceremony's own 150, not 172 + 150, and the
     * player takes no rock release step (the ceremony holds it, or the pickup's F+150 is its step).
     * ON (`nestedRockCeremonyAtFrameANow` / `startNestedRockSpanNow`): at frame A, with a ceremony predicted
     * (`predictPickupCeremonyStart`: a placed pickup, the Seed, the DarkSword, the Fire), the button's frozen tick does not
     * return: the tick falls through as the pickup's contact tick T = A, the ceremony starts on its own path (its phase-A
     * lumps step every family through A+1..A+149, the rock's span frames there), and the rock is resolved at the
     * detection ALONE (`dropRocksTogether`'s `nested`: the rock's own steps, its landing and its write; no family step, no
     * clock spend, no release step) — its row carries `deadFrames: 0` and `spanFrames`. Every family sees the union as
     * the ceremony's: nothing composes twice. Not modelled, named: the rock's camera (the button path models none: wave
     * 56's residue), now on dialogue or live frames; the rope (its pull is `genericHit`, which returns under the flag a
     * pickup collected on P raised: `Player.as:1073-1078`, so the two never nest) and the wand's landing snap (mid-span,
     * beside L43's boss totem: wave 56's refusal stands); the plain pickups (an `APItem`'s contact is not modelled, it is
     * TOLD, `takeApItem`; coins are not modelled at all). What it refuses by name is an INTERIM too (⚖ the maintainer
     * 2026-12-27, as at `freezeSpanUpdates`). Needs no other key to be exact in its own claim (T, the end
     * frame, the dead frames, the rock); each family is as exact as the ceremony's keys make it. Composes with
     * `freezeSpanUpdates` (whose frame-A refusal it replaces when it models), `freezeReleaseTick`, `freezeEdgeFrames`,
     * `frozenTickUngated`, `pickupTickFreeze`, `dialogueFrameFreeze` and `turretSuitRetaliation`. OFF: byte-identical.
     * `SEEDLING_NESTED_ROCK_CEREMONY=0|1`. ⛓ ON by default (⚖ the
     * maintainer 2026-12-27, all seven freeze keys together); `0` is the old OFF arm.
     */
    nestedRockCeremony: true,
    /**
     * ⛓⛓ fidelity PLAINSPAN D2 (wave 59) — A PLAIN PICKUP (`Pickups/APItem`) TAKEN ON A FRAME THE SOLVER'S CONTACT CALL
     * DOES NOT SEE. `Pickup.update`'s `collide("Player", x, y)` (`Pickups/Pickup.as:63-84`) has no freeze gate, and an
     * `APItem` never sets `special`, so `pick_up()` is `removeSelf()` (`:120-123`) and `APItem.removed()` writes
     * `Game.setPersistence(tag, false)` — the check report, `pendingCheck` (`APItem.as:127-133`, `Game.as:1902-1910`) —
     * on the FIRST frame the box it tests overlaps it, frozen or not. Every `APItem` entity updates on every frame, so
     * EVERY apitem under that box is taken on that frame. The box is the post-(F−1) one (the apitems are added at
     * `Game.as:2330`, before the player at `:2250` updates; `addUpdate` prepends). Measured against the solver's call
     * (`solverBot.apItemTakenOnTick`: the pre-tick box, at most ONE apitem a tick, none on a tick that began in a
     * ceremony): a SINGLE apitem under the box on a freeze's first frame — a button's frame A, a rope's pull P, a pickup
     * ceremony's contact tick T — is already taken on the game's tick, because the player's box does not move from
     * F−1 through the span or phase A. What the call misses: (1) the SECOND and later apitems under that box — the game
     * takes them on F, the call takes one a tick and then meets the rock's release-step box (late, or never) or a
     * ceremony's `inCeremony` ticks (late, until the ceremony ends); (2) the wand's fallrocks' landing snap
     * (`FallRock.as:54-60`, applied mid-span by `dropRocksTogether`'s caller): the game takes an apitem under the
     * snapped box on the landing frame, inside the drop tick; the call asks it a tick later; (3) a DEFERRED release step
     * (`pendingFreeSteps`): the game's R+1 tests the post-R box, the call tests the pre-R one. ON
     * (`takePlainPickupsInFreezeNow`): the run takes every open apitem under the game's box at those frames — frame A
     * (above the frozen tick), the pull (`dropRock`), a ceremony's T (below the starts), the wand's snap, and the
     * deferred step's box — and banks each exactly as `takeApItem` does (`apItemFlags`, `pendingEarnedClears`), with
     * the tick a solver report of the same tick would carry; `plainFreezeTakes` lists them. A later report of the same
     * take is the existing no-op. Not modelled, named: coins (`Coin`, `Enemy.dropCoins`/`Chest`: cosmetic, nothing reads a
     * count); the one-a-tick rule on LIVE ticks (the solver's and the JS page's, not a freeze's); the wand's approach
     * fade. Needs no other key; composes with `nestedRockCeremony` (its union's T is this key's T site),
     * `freezeSpanUpdates`, `freezeReleaseTick`, `pickupTickFreeze` and `dialogueFrameFreeze`. OFF: byte-identical.
     * `SEEDLING_PLAIN_PICKUP_IN_FREEZE=0|1`. ON by default since the 2026-11-27 flip (the maintainer's GO in fidelity-planning-26: "GO, build both flips"; 0 legs, acceptance md5 391322d6 unchanged).
     */
    plainPickupInFreeze: true,
    /**
     * ⛓ fidelity CHESTCOVER D2 (wave 61) — THE VANILLA `Chest` READS A RESPONDER OVER IT ONE STEP OLDER THAN THE
     * PLAYER DOES (the fencepost wave 60 measured, `CC/docs/cloud-reports/seedling-fidelity-chestcover.md`).
     * The game. `World.addUpdate` prepends, so one frame runs the update list in reverse `Game.loadlevel` add order:
     * `chest` (vendor `Game.as:2377`; p4h `:2384`) BEFORE `cover` (`:2360`; p4h `:2367`) and every other responder
     * (`lock` … `magicallockfire`, `:2355-2367`), and those BEFORE `button` (`:2341`) and the Player (`:2250`).
     * `Chest.update`'s gate (`Chest.as:59-67`) is `!collide("Solid", x, y)`, so it reads a `Cover`'s `type` as the
     * PREVIOUS frame's `Cover.update` left it (`Puzzlements/Cover.as:37-68`: `alpha -= 0.1`, and `type = ""` on the
     * update where `alpha <= 0`). The model steps the responders at the END of tick k (`stepActivators`) and that state
     * is the game's responder update of frame k+1 (its own docblock's labelling), so `activators` at the chest step of
     * tick k+1 is ALREADY "after this frame's Cover update": right for a body that updates AFTER the responders (the
     * Player, the APChest — `Game.as:2335` on p4h, witnessed 12 = model 12), one step new for the vanilla chest.
     * MEASURED on the game (wave 60, p4h page, `-evidence/w60/witness-vanilla.json`, a staged L38 room on the vanilla
     * set: `buttonroom@144,128` swapped for a `button tset 0`): the vanilla chest under `cover@144,112` opens on 13
     * (cuts 10/11/12 not cleared, 13 cleared); OFF opens it on 12 (the cover's `s.open` turns at the end of advance 11).
     * ON (`stepActivators` keeps `state.openBefore` = the open set before its own mutation, every caller alike — the
     * main tick's end, `runFrozenTick`, `inventoryHoldFrameNow`, a rope span's frames; `stepChestsNow`'s `solidOver`
     * reads it for a chest that is NOT an AP chest, `openActivatorIdsBeforeStep`): the chest sees the open set the
     * state held before its latest step — a cover's open AND its reset, one step older. A state no step has run on yet
     * (a fresh visit) reads its current set (the constructed one, which is what the arrival frame's chest sees). OFF:
     * no field written, byte-identical. Not modelled, named (hand-overs): a `PushableBlock*` (`:2382-2384`) also
     * updates before every responder and the model reads the current set for it (`pushableCtx`); a Spinner's read is
     * `spinnerLockLag`'s (opens only). Needs no other key; composes with every key (one read of one gate).
     * `SEEDLING_CHEST_COVER_FENCEPOST=0|1`. ON by default since the 2026-11-27 flip (the maintainer's GO in fidelity-planning-26: "GO, build both flips"; 0 legs, acceptance md5 391322d6 unchanged).
     */
    chestCoverFencepost: true,
    /**
     * ⛓ fidelity PRESSERLOOP D2 (wave 62) — A GROUP WHOSE RE-PUBLISHING SETTERS REACH EACH OTHER HANGS THE GAME (wave
     * 61's named STOP, `CC/docs/cloud-reports/seedling-fidelity-presserloop.md`).
     * The game. Three `Activators` setters re-publish to every other `Activators` of their `t`: `Button.set activate`
     * (`Puzzlements/Button.as:42-61`, `activateAll`), `RopeStart.set activate` (`RopeStart.as:79-91`), both for every
     * value, and `ButtonRoom.set activate` with `room == -1` (`ButtonRoom.as:67-98`), only for a true, publishing
     * `true` with `flip = 0` and `false` with `flip = 1`. The other ten subclasses store the flag. So a false loops
     * between two pass-throughs (Button/RopeStart) and a true among the pass-throughs and the flip-0 ButtonRooms
     * (`levelWorld.presserRecursionGroups`). `Button.update` publishes every frame; `check()` publishes for a pulled
     * rope and a pressed ButtonRoom.
     * MEASURED on the game (p4g, and p4d for five shapes; staged L38 rooms, group 6, through `botLoadLevels`;
     * `-evidence/d3/witness-p4g.json`): each recursing shape throws "Maximum call stack size exceeded" ONCE and then
     * NO later frame runs — the tick, `dead_frames`, the position and the persistence readout are frozen for the rest of
     * the sample, no door is reached and nothing is written. Button+Button and Button+Rope: after observation 0 (tick
     * 1). Two pulled ropes, and a Button with a pressed-at-boot flip-0 ButtonRoom: inside the first frame's `check()`,
     * before observation 0. A flip-0 ButtonRoom with a Button / a second flip-0 / a rope, and a flip-1 ButtonRoom with
     * two ropes: in the frame of the press (24 observations drained). The near misses play out to L37: two unpulled
     * ropes, a flip-1 ButtonRoom with a Button (either one pressed), flip 0 + flip 1, a cross-room ButtonRoom, one
     * presser.
     * ON. A world whose recursion fires on the build's first frame (`firstFrame`, `bootBy`) is refused at build by name
     * (`LevelWorldError`): the game cannot run one frame of it. A publish during a run — a Button or ButtonRoom pressed
     * (`stepActivators`, every caller), a rope pulled (`publishRopeGroup`), the wand's tset-0 sweep — into a group it
     * loops in marks the activator state hung (`presserHang`) and the step does nothing else; the tick it ends is the
     * game's last observation, and the run's NEXT `advance` throws `PresserRecursionHang` by name: the game runs no
     * later frame, so the solver cannot certify past it. OFF: nothing read or written, byte-identical. Not modelled,
     * named: `FinalBoss`'s `Button.activateAll(null, 0, true)` (the model does not publish that sweep); the order of the
     * entities that update before the throwing setter in the hang frame (no later frame observes them).
     * Needs no other key; composes with every key (one more refusal, before or instead of a step).
     * `SEEDLING_PRESSER_RECURSION_HANG=0|1`. ⛔ OFF by default (no flip licence).
     */
    presserRecursionHang: false,
    /**
     * ⛓ fidelity BUTTONROOMCLEAR D2 (wave 63) — A ButtonRoom REACHED BY ANOTHER PRESSER'S PUBLISH RUNS ITS WHOLE SETTER
     * (wave 62's hand-over, `CC/docs/cloud-reports/seedling-fidelity-buttonroomclear.md`).
     * The game. `ButtonRoom.set activate(a)` (`Puzzlements/ButtonRoom.as:67-98`) is all inside `if (a)`: `room == -1`
     * publishes `persist` (flip 0 → true, flip 1 → false) to every other `Activators` of `t` (`:79-90`); `room >= 0`
     * writes `Game.setPersistence(t, persist, room)` (`:91-94`); then it clears its OWN tag (`:96`). Any caller of
     * `activate = true` runs it: `Button.activateAll` (`Button.as:42-61`, every frame a Button is held),
     * `RopeStart.set activate` (`RopeStart.as:79-91`, a pull or a pulled rope's `check()`), a local flip-0 ButtonRoom's
     * publish, the wand's tset-0 sweep (`Pickups/Wand.as:55-70`), `FinalBoss.as:218`. And every responder class is
     * added after every ButtonRoom (`Game.as:2341-2419`, by type; `World.addUpdate` prepends), so in `getClass` order a
     * responder takes the true, then a flip-1 ButtonRoom's false: it ends the frame false and reads false at its update.
     * MEASURED on the game (p4g; staged L38 rooms, group 6, through `botLoadLevels`; `-evidence/d3/witness-p4g.json`):
     * a Button, a pressed flip-0 ButtonRoom, a rope pull and a pulled rope's `check()` each clear a flip-1 ButtonRoom's
     * tag off the walk (38,10); a cross-room one also writes its target (37,6 false; flip 0 writes it TRUE, and of two
     * on one slot the one later in `getClass` order — earlier in the XML — lands last); a Lock and a Cover below the
     * Button never open with a flip-1 ButtonRoom in the group (the walk stays blocked 260 ticks; without it they open),
     * and a FallRock still falls; re-entering the level boots the published-to one pressed with the same ledger.
     * ON. `stepActivators` runs every other ButtonRoom of a group a true is published into — the step's Button / local
     * flip-0 presses, and the queued rope pulls, wand sweeps and build `check()`s (`queuePublishedTrue`) — as one
     * `roomwrite` each, once per visit, in `getClass` order (`publishedButtonRoomWrites`); a local flip-0 one is not run
     * (its answer recurses: `presserRecursionHang`). In a group holding a local flip-1 ButtonRoom (`flipAnswerGroups`)
     * a Button / flip-0 press does not press the group (`pressedGroups`) and no publish latches it; the rocks still
     * fall. A TRUE `roomwrite` puts its slot back on (it leaves the cleared ledgers). OFF: nothing read or written,
     * byte-identical. Not modelled, named: a flip-1 or cross-room ButtonRoom pressed DIRECTLY still presses its group
     * (the model's standing reading, unchanged); `FinalBoss`'s sweep (not a model publish); the rope set false by the
     * answer (a second sword hit re-pulls it in the game); the Button's `Switch` sound on every held frame.
     * Composes with `presserRecursionHang` (its early return stays first). `SEEDLING_PUBLISHED_BUTTON_ROOM_SETTER=0|1`.
     * ⛓ ON by default since the button-and-door-timing flip (⚖ the maintainer 2026-12-19: "Button and door timing"; five keys
     * together); `0` is the old OFF arm.
     */
    publishedButtonRoomSetter: true,
    /**
     * ⛓ fidelity RESPONDERORDER D2 (wave 65) — THE RESPONDERS STEP IN THE GAME'S FRAME ORDER: after the readers, before
     * the player, reading the Button's publish of the frame before (wave 64's three witnessed off-by-ones, one cause;
     * `CC/docs/cloud-reports/seedling-fidelity-readerorder.md`, `…-responderorder.md`).
     * The game. `World.addUpdate` prepends (`net/flashpunk/World.as:937-951`), so a frame runs `Game.loadlevel`'s adds
     * in reverse: Spinner (`Game.as:2416`), WallFlyer (`:2415`), the PushableBlock family (`:2382-2384`), Chest
     * (`:2377`), the responders (`MagicalLock`…`Cover` `:2360-2367`, `Pulser` `:2357`, `Lock` `:2356`, `RockLock`
     * `:2355`), then ButtonRoom (`:2342`) and Button (`:2341`), whose `activateAll` is therefore read by the responders
     * of the NEXT frame, then the enemies, and the Player last (`:2250`). OFF, the model steps the readers at a tick's
     * top and `stepActivators` at its end (labelled the next frame's responder update), so (1) a reader reads the
     * responder set one step new (`pushableCtx` both ways; `spinnerCtx` both ways but a fresh open, `spinnerLockLag`);
     * (2) a responder's occupancy guard sees the readers one step stale, and the Lock family's counts no spinner or
     * wallflyer although `Lock.hitables` holds "Enemy" (`Puzzlements/Lock.as:23`; `Cover.as:21` does not); (3) a
     * Player press or release reaches a responder one frame early (`pulserPublishLag`'s rule, the Pulser's only).
     * MEASURED on the game (p4g, wave 64: 13 staged L38 shapes, `-readerorder-evidence/d3/witness-p4g.json`): the
     * block stops one frame after L opens (`a1-open`); a Pulser-driven fire block that read "open" moves in and holds
     * a resetting L open (`a2-r149`); a spinner / wallflyer crossing holds L open (`b1-r124`, `b2-flyer`); a mid-tape
     * press opens L at on + 102 and re-shuts it at off + 2 (`a2-ctl`; the model OFF: + 101, + 1). Wave 63's
     * `btn-lock` / `btn-cover` (no ButtonRoom) first differ from the model at rows 124 / 34 for the same reason. Wave
     * 65 (`-responderorder-evidence/d2/witness-order.json`): a ButtonRoom latch pressed MID-tape opens L at on + 102
     * (`w-latch`; OFF + 101), a block's Button release re-shuts it a frame later than OFF (`w-block`), a spinner meets a
     * resetting Cover as the read alone says (`w-cover-124`, `-128`), and a spinner crossing a Button PRESSES it (the
     * Cover of its group opens, `w-spin-button`); an N-tick tape's hold-cut ledger holds no write from the model's
     * step at the end of advance N (`d2/witness-horizon.json`: `l71-hold-101-shut`, `l30keylock-pit224-before`).
     * ON. The main tick's and a frozen tick's step is DEFERRED (`levelRun.deferResponderStep`) and runs at the top of
     * the next tick after the readers and the Chest, before the Pulser and the player; a span frame and an inventory
     * hold frame step at once (their readers already stepped first). Inside the step the responders run FIRST, on the
     * PREVIOUS step's publish (`state.published`: the Button's / ButtonRoom's press and the latch as they stood), and
     * the presser half (cross-room writes, the latch, wave 63's setters, the new publish) runs after them, on this
     * step's box; a world's first step seeds its publish first (the boot press, as OFF). The Lock family's guard counts
     * the spinner and wallflyer boxes (`opts.enemies`); a Cover's does not; the presser half's press counts them too
     * (`Button.hitables` / `ButtonRoom.hitables` hold "Enemy"). A tape's last deferred step is past its last frame and
     * never runs (the game's hold-cut ledger agrees). The Pulser reads the responders' read
     * (`state.responderRead`). So the readers read the plain current set: `spinnerLockLag`'s open lag and
     * `chestCoverFencepost`'s snapshot are NOT applied a second time, nor `pulserPublishLag`'s `pressedLast`. A
     * transition tick's step is not run (the level being left runs no later frame; game-witnessed, `w-leave-*`), nor a
     * step whose world a same-level rebuild tore down (a death reboot, `enterWorld`; derived, unwitnessed). OFF:
     * nothing read or written, byte-identical. Not modelled, named: the other enemies in a Lock's box or on a Button (only the spinner
     * and the wallflyer have model positions here); a spinner / wallflyer on a Button that drops a FallRock
     * (`armButtonFallRocks` keeps its own press); the arrow trap's own lag (game-adjudicated, unchanged); the dead
     * frames' responder update (the model steps none, OFF or ON).
     * Composes with every key; `presserRecursionHang`'s early return stays first. `SEEDLING_RESPONDER_STEP_AFTER_READERS=0|1`.
     * ⛔ OFF by default (no flip licence).
     */
    responderStepAfterReaders: false,
    /**
     * ⛓ fidelity DEADFRAME D2 (wave 66) — THE RESPONDERS STEP ON THE DEAD FRAMES (wave 65's named residue, the map row
     * "dead frames (pickup lumps, the span) | no responder step"; `CC/docs/cloud-reports/seedling-fidelity-deadframe.md`).
     * The game. A freeze gates only `Mobile` and the enemies: `Game.update` runs `super.update()` whenever
     * `blackCover <= 0` (`Game.as:880-883`), and `Lock`/`Cover`/`Button`/`ButtonRoom` carry no `Game.freezeObjects` test
     * (`Puzzlements/Lock.as`, `Cover.as`, `Button.as:24-35`, `ButtonRoom.as`), so every responder updates on every dead
     * frame the bot does not count as a tape tick, in the main tick's order. The dead frames of a pickup's phase A lie
     * right after its contact frame (a texted pickup's 149, the lump `ceremonyShove` measured; a text-less one's 150, all
     * of `Pickup.specialTimer`), and a button-dropped rock's span (`dropRocksTogether`: every frame of it, release
     * included, is dead) right after its frame A. MEASURED on the game (p4g; staged L38, `botLoadLevels`, a fresh page per
     * shape; `-evidence/d2/witness-all.json`, `witness-edges.json`): L (`lock@112,48`, latched from the boot: open on
     * frame 102) opens at tape tick 25 through a `bosskey keyType 1`'s lump (`d-key`, dead frames 20 → 170), 27 through a
     * `health`'s (`d-health`, 20 → 169) and 25 through a button rock's span (`d-span`, 20 → 187); the model (OFF) opens it
     * on 102 every time. The edges (`d-*-at100…103`: the contact / frame A at advance #100…#103) open L on 101 (the
     * first dead frame is frame 102) and on 102 (the contact frame's own update opened it, or it is past it).
     * ON (`levelRun.queueDeadResponderFramesNow`): the site queues `n` frames with the box and the solids the dead frames
     * see (the player and the enemies are frozen; a span's rock is a Solid from the frame after its landing — `Lock`
     * updates before `FallRock`, `Game.as:2353-2356`). With `responderStepAfterReaders` OFF they run before the contact
     * tick's own step (`stepActivators`' labelling: that step is the next live frame's update), stamped with it; with it
     * ON they run at the top of the next advance, BEFORE its readers (a reader of the next live frame sees the responders
     * the dead frames left), and that frame's own deferred step runs after the readers as before. The sites: a placed
     * pickup's ceremony (texted 149, text-less 150), the runtime Dark Sword's and Fire's (texted 149), and
     * `dropRocksTogether`'s span (a nested one is the ceremony's frames). A queue whose world a level change or a
     * rebuild tore down is dropped, as a deferred step is. OFF: nothing read or written, byte-identical. Not modelled,
     * named (residue): the other dead frames — a seal piece's, a door ceremony's, the moonrock's, BobBoss's and
     * LavaBoss's rocks, the wand's approach fade, a seed's cover fade, a Help's frame (the game runs the responders on
     * all of them; unwitnessed, and the census finds no committed tape on which a responder would change); the Pulser's
     * dead-frame update (its pulse and its hits); a block's per-frame glide interleaved with the dead steps (the dead
     * steps read the blocks where they stand).
     * Composes with `responderStepAfterReaders` (both arms witnessed) and every key. `SEEDLING_DEAD_FRAME_RESPONDER_STEP=0|1`.
     * ⛓ ON by default since the button-and-door-timing flip (⚖ the maintainer 2026-12-19: "Button and door timing"; five keys
     * together); `0` is the old OFF arm.
     */
    deadFrameResponderStep: true,
    /**
     * ⛓ fidelity DEADFRAME D2 (wave 66) — A SPINNER OR A WALLFLYER ON A FALLROCK'S BUTTON DROPS THE ROCK (wave 65's
     * named residue: `armButtonFallRocks` presses only on the player and the blocks).
     * The game. `Button.hitables` holds "Enemy" (`Puzzlements/Button.as:15`) and `activateAll` reaches a `FallRock` of
     * its `t`, whose setter `fall()`s it (`Scenery/FallRock.as:103-118`). The Spinner and the WallFlyer update before the
     * Button (`Game.as:2415-2416` vs `:2341`, `World.addUpdate` prepends), so the Button sees an enemy where THIS frame
     * moved it and `fall()` raises the freeze in that same frame — the frame is frame A, and the player (updating
     * last) is frozen in it. (A player's press is read a frame later: the Player updates after the Button.) MEASURED on
     * the game (p4g, staged L38, `-evidence/d2/witness-all.json`): a WallFlyer coming to rest on `button@144,208`
     * (group 7) drops `fallrock@64,272` with frame A at tape tick 15, the tick the flyer reaches the button (`e-fly-rock`);
     * a Spinner crossing `button@144,176` drops it at tick 72 (`e-spin-rock`); the model (OFF, and with
     * `responderStepAfterReaders` ON) never drops it.
     * ON (`levelRun.armButtonFallRocksByEnemiesNow`): at the top of every live tick, after the readers stepped and before
     * the frame-A branch, the live spinner and wallflyer boxes press the FallRock Buttons (`fallRocksArmedBy`); an arm is
     * resolved as frame A in THIS tick. OFF: nothing read, byte-identical. Not modelled, named: the other enemies (no
     * model position); a block on a FallRock's Button is read at the end of the tick (it updates before the Button too:
     * unwitnessed).
     * Needs no other key; composes with every key. `SEEDLING_ENEMY_PRESSES_FALL_ROCK_BUTTON=0|1`.
     * ⛓ ON by default since the button-and-door-timing flip (⚖ the maintainer 2026-12-19: "Button and door timing"; five keys
     * together); `0` is the old OFF arm.
     */
    enemyPressesFallRockButton: true,
    /**
     * ⛓ fidelity WANDTRAPBODIES (wave 67) — A WAND SHOT STOPS ON A LIVE DARKTRAP OR A COLLIDABLE PLACED GRENADE, AND A
     * ROOM HOLDING ONE MAY FIRE (re-measure-10's entry-37 wall: L63, `level_63__r6c9 -> level_65__r0c8`).
     * The game. `WandShot.solids` holds "Enemy" (`WandShot.as:69`); a `DarkTrap` (`SandTrap.as:35` `setHitbox(16,16,8,8)`)
     * and a `Grenade` (`Grenade.as:43-44` `setHitbox(6,6,3,3)`, `type = "Enemy"`) are both, and both `hit`s are EMPTY
     * overrides (`DarkTrap.as:56-58`, `Grenade.as:70-71`): the shot stops, plays "die", and the body is untouched.
     * `Entity.collide` skips a body whose `collidable` is false (`net/flashpunk/Entity.as:162`): a grenade writes `false`
     * on every falling update and `true` on every resting one (`Grenade.as:78,109`) and is collidable from its ctor
     * (the `Entity` default) while dormant; a darktrap never writes it and is a body until `DarkTrap.endAnim`'s removal
     * (the counter and "die1" included). The shot updates first (run-time added, `World.addUpdate` prepends), so it reads
     * both as the previous tick left them. `WandShot` adds no `Light` (no darktrap death of its own). MEASURED on the game
     * (p4g, the delivered vanilla set, a fresh page per shape; `fixtures/wandtrapbodies-witness/`, recorded by
     * `probe-seedling-wandtrapbodies.mjs`): L63, facing E at `darktrap@64,96`, the shot stops at (63, 112) on tick 17 and
     * the trap lives on (`a-live`); with `{63,1}` lit it still stops on 17 (counter) and 47 ("die1"), and on 73, the
     * removal tick; on 74 it flies on to the wall at x 79 (`b-*`). L75's DORMANT `grenade@72,168` stops it at (76, 128)
     * on 16 (`c-dormant`); L63's `grenade@128,128` lets it through while falling (tick 30) and bouncing (71) — both die
     * on the wall at x 159 — and stops it at (132, 136) resting (99), in "explode" (139), in "hit" (159) and on its
     * removal tick (163); on 164 it flies through (`d-*`). The shot the captured entry-37 search fires (from the
     * request's boot (16,96), facing E) stops on `darktrap@64,96` at (63, 104) on tick 20 (`e-route`). The model ON is the
     * game at every sampled tick, 0 px.
     * ON (`levelRun.assertWandShotSolidsBound`, `wandShotBlockerAt`, `applyWandShotToBoss`): the darktraps and placed
     * grenades the run STEPS (`wandTrapBodyIdsFor`) count as placed; their live boxes (`darkTrapStateFor`'s rect until
     * `removed`; a grenade's 6 x 6 at its live point while not removed and not `collidable === false`, the flag
     * `stepPlacedGrenade`'s `onCollidable` writes) join the shot's "Enemy" arm, read FIRST so a box that also overlaps a
     * totem, spinner or chaser refuses by name; a hit is a stop with no state change (`spentWithoutDamage`). Under
     * `noclip || noDamage`, and for a darktrap with `darkTrapLight` OFF, no body is stepped: the room still refuses (the
     * chasers' gate). A darktrap within a grenade's blast light (`Grenade.animEnd`'s `Light`, radiusMin 20) refuses by
     * name (none on the extract). OFF: nothing read, byte-identical. Not modelled, named (residue — still refused): Drill
     * (L28, L88, L91), IceTrap (L45, L46, L53, L54), LavaTrap (L77, L78, L80, L108), SandTrap (L6, L8, L16, L36), Turret
     * (L29, L59, L62, L65), WallFlyer (L22, L25, L27).
     * Needs `darkTrapLight` for the darktraps; composes with every key. `SEEDLING_WAND_SHOT_TRAP_BODIES=0|1`.
     * ON by default in the flip candidate `fidelity-flip/wandtrapbodies` (⚖ the maintainer 2026-12-04: "Prepare the flip"; it
     * lands only on his SHA-bound OK).
     */
    wandShotTrapBodies: true,
    /**
     * ⛓ fidelity WANDENEMYBODIES (wave 68) — A WAND SHOT STOPS ON A LIVE TURRET, LAVATRAP, WALLFLYER, ICETRAP, SANDTRAP
     * OR DRILL, AND THE HIT IS THE GAME'S (wave 67's residue; L59/L62/L65's turret and L78's lavatraps on the late walk).
     * The game. All six are `Enemy`s (`Enemy.as:58` `type = "Enemy"`) and none writes `collidable`, so each is a body to
     * the shot (`WandShot.as:69` `solids.push("Enemy")`) from its ctor until the world removes it; the shot updates
     * first (run-time added, `World.addUpdate` prepends), so it reads each as the previous tick left it. A blocker gets
     * `hit(3, p, 0.5, "Wand")` (`WandShot.as:112-117`) — `Enemy.hit` (`Enemy.as:141-181`): behind `hitsTimer <= 0`,
     * `!freezeObjects` and `canHit`, `hits += 0.5`, `hitsTimer = 30`, then `knockback` (or `startDeath` at `hitsMax` 3).
     * Per class: Turret, SandTrap, LavaTrap and Drill have EMPTY `knockback`s; a WallFlyer's reverses `v`; an IceTrap's
     * `canHit = false` (`IceTrap.as:32`) closes the gate. While `hitsTimer` runs a Turret starts no shot (`Turret.as:64`)
     * and no body's `hitPlayer` fires; a Drill plays "hit" and holds its hop (`Drill.as:61-63`). MEASURED on the game
     * (p4g, the delivered vanilla set, a fresh page per shape; `fixtures/wandenemybodies-witness/`, 16 recordings by
     * `probe-seedling-wandenemybodies.mjs`, compared at every sampled tick: the player at 0 px, every shot, every body's
     * point, `hits` and `hitsTimer`, a flyer's `v`, a drill's and a turret's anim, every TurretSpit): L59's turret stops
     * the shot at (151, 72) on tick 15 and takes hits 0.5 / 29 on its own update, its spits held by the i-frames
     * (`turret-live`); a second shot 20 ticks later lands in them (9 left, no damage) and a third lands (hits 1)
     * (`turret-iframes`); L65's at (63, 120) on 15 (`turret-l65`); after C1's L62 sword kill it is a body in "die" and
     * in `Mobile.death`'s fade (hits 3 >= hitsMax: no damage), and after its removal the shot flies on (`turret-die`,
     * `-fade`, `-removed`); L78's lavatrap at (98, 88) on 18, hits 0.5 (`lavatrap-live`, `-iframes`); L53's icetrap
     * stops it and takes nothing (`icetrap-live`); L16's and L36's sandtraps at (66, 40) / (72, 98) on 14, a dying one
     * is a body and a removed one is not (`sandtrap-live`, `-l36`, `-die`, `-removed`); L27's wallflyer, launched at
     * the player, is met in flight at (177, 56) on 16 and reversed (v -4 → +4) (`wallflyer-flight`); L88's sitting
     * (invisible) drill stops it and plays "hit" for its i-frames, and a hopped one is met at its new cell
     * (`drill-sit`, `drill-hop`). The model ON is the game at every sampled tick.
     * ON (`levelRun.assertWandShotSolidsBound`, `wandShotBlockerAt`, `applyWandShotToBoss` →
     * `applyWandShotToEnemyBody`): the bodies whose state the run holds (`wandEnemyBodyIdsFor`) count as placed — a
     * Turret or SandTrap on F4's static row (`staticBodyStateFor`; a Turret only with `STATIC_SWORD_ARM` ON), a
     * LavaTrap on its own wand row (`wandLavaTrapStateFor`, its i-frames stepped by `stepWandLavaTrapsNow`), an IceTrap
     * at its census box, a WallFlyer (`wallFlyerStateFor`) and a Drill (`drillStateFor`, only the drills it steps) at
     * their live boxes; read FIRST in the shot's "Enemy" arm; the hit is `enemyHit` / `hitWallFlyer` / `hitDrill` on
     * that state, so the readers that already gate on it (the turret's fire gate, the static contact scan, the flyer's
     * and the drill's steppers) see it. Refused by name: under `noclip || noDamage` (no body stepped: the chasers'
     * gate); a hit that KILLS (`startDeath` → `dieEffects("Wand")`'s `Explosion`, or a LavaTrap's tongue ending —
     * neither placed by this run); a shot box over two or more "Enemy" bodies on one step (the type-list order is not
     * held). OFF: nothing read, byte-identical. Not modelled, named: the kill (six landed hits, 30 apart); the
     * wave-67 overlap guard's unreachable totem/spinner arms (residue).
     * Needs `STATIC_SWORD_ARM` for the turrets (their damage row) and `drillLive` for the drills; composes with every
     * key (`wandShotTrapBodies` for the rooms that also hold a darktrap or a grenade: L59, L62, L65, L78).
     * `SEEDLING_WAND_SHOT_ENEMY_BODIES=0|1`.
     * ON by default since the wand-shot group (⚖ the maintainer 2026-12-16).
     */
    wandShotEnemyBodies: true,
    /**
     * ⛓ fidelity DEADFRAME2 D2 (wave 69) — THE RESPONDERS STEP THROUGH A SEAL PIECE'S CEREMONY (wave 66's residue: "the
     * other dead frames"; `CC/docs/cloud-reports/seedling-fidelity-deadframe2.md`).
     * The game. A seal piece's ceremony (`SealPiece` → `SealController`, 150 of phase A and 181 more) is all dead frames,
     * and a freeze gates only `Mobile` and the enemies (`Game.update` runs `super.update()` whenever `blackCover <= 0`,
     * `Game.as:880-883`), so every responder updates on every one of them, as on a pickup's lump. MEASURED on the game (p4g;
     * staged L38, `botLoadLevels`, a fresh page; `-evidence/d2/witness-seal.json`): the player boots on a latch
     * (`buttonroom@64,48`, group 5; `lock@112,48` open on frame 102) and walks up into `chest@64,32`; the seal piece meets
     * it on tick 11 (`dead_frames` 20 → 351) and the game's L is open at tick 12 (`s-seal`); the model (OFF, and with
     * `deadFrameResponderStep` ON) opens it on 102.
     * ON (`levelRun.queueFreezeResponderFramesNow`): the ceremony's 331 frames go on `deadFrameResponderStep`'s queue
     * (the same record and flushes: `responderStepAfterReaders` OFF before the tick's own step, ON at the next advance's
     * top), built without reading that key's gate. Two spans in one tick are refused by name. OFF: nothing read or
     * written, byte-identical. Not modelled, named (residue: unwitnessed, and the census finds no committed tape on which
     * a responder would change): a door ceremony's, the moonrock's, BobBoss's and LavaBoss's rocks', the wand's approach
     * fade's, a seed's cover fade's (its reboot tears the world down anyway) and a Help's frames.
     * Needs no other key (both `responderStepAfterReaders` arms witnessed; with `deadFrameResponderStep` ON a pickup's
     * lump is that key's). `SEEDLING_FREEZE_FRAMES_STEP_RESPONDERS=0|1`.
     * ⛓ ON by default since the button-and-door-timing flip (⚖ the maintainer 2026-12-19: "Button and door timing"; five keys
     * together); `0` is the old OFF arm.
     */
    freezeFramesStepResponders: true,
    /**
     * ⛓ fidelity DEADFRAME2 D2 (wave 69) — THE PULSERS RUN THROUGH THE DEAD FRAMES (wave 66's residue: "the Pulser's
     * dead-frame update, its pulse timer and its hits").
     * The game. `Pulser.update` carries no `Game.freezeObjects` test (`Puzzlements/Pulser.as:51-83`): its `pulseTimer`,
     * its anim and its `radius` run on every frame `super.update()` runs, dead ones included. Its `hit()` still fires, but
     * a hit on the player or an enemy is inert under the freeze (`Player.hit`'s and `Enemy.hit`'s `!Game.freezeObjects`,
     * `Player.as:1382`, `Enemies/Enemy.as:147`). MEASURED on the game (p4g; staged L38, `-evidence/d2/witness-pulser.json`):
     * `pulser@112,48` latched from the boot (group 5); the player walks right through a dead span and on into its ring, and
     * the tick of its first pulse hit is the Pulser's phase (cycle 51 frames). Through a text-less pickup's lump
     * (`p-key`, 150 dead frames) and a button rock's span (`p-span`, 165) the game's hits land where the model's do only
     * with the dead frames stepped (OFF: 17.4 px / 26.5 px off from the first hit); through a TEXTED pickup whose dialogue
     * the tape dismisses (`p-health-x`) the Pulser runs 150 frames — not the counter's 149 (52 px off) — and none on the
     * dialogue's frozen ticks (157 is 36 px off). The control (`p-ctl`, no dead frames) agrees OFF.
     * ON (`levelRun.queueDeadPulserFramesNow` / `flushDeadPulserFramesNow` / `stepPulsersFrozenNow`): every dead span queues
     * its frames (a pickup's phase A 150, the runtime Dark Sword's / Fire's / seed's 150, a rope's rock and a button's or
     * the wand's rocks' span, a seal piece's 331, a door ceremony, the moonrock, BobBoss's / LavaBoss's rock, the wand's
     * approach fade, a seed's cover fade, a Help), run after the advance's own live Pulser step — at once after it for a
     * site before it (a seal piece), at the next advance before its live step for one after it. Armed as the live step
     * arms it (`pulserPublishLag`'s `pressedLast`; `responderStepAfterReaders`' read). A frozen tick runs none. A queue
     * whose world was torn down is dropped. A dead-frame hit that reaches a fire block is REFUSED by name (the block's glide
     * through the freeze is `frozenTickUngated`'s own loop, not interleaved per frame); none on the corpus. The ledger
     * `run.deadPulserFrames` is written ON only. OFF: nothing read or written, byte-identical. Not modelled, named: a
     * button rock's frame A (a frozen tick: `p-span` agrees with and without a step there; the source says the Pulser
     * runs on it); an inventory hold (refused in a room with a Pulser already).
     * ⛓ PULSERSPAN: a rope's rock queues only the Pulsers OUTSIDE the pulled group. `publishRopeGroup` steps the group's
     * through the span itself (both arms), and queueing them again ran the span twice (`r5-shaft-control`'s kill at 1207,
     * where the game with the rock has 1396 and both arms now stamp 1397; `fidelitySpinnerPulse.test.js`).
     * ⛓ PULSERSEAL: a seal piece's 331 are MEASURED on the game too (p4g, staged L38, `fidelityPulserSeal.test.js`): ON is
     * the game at every tick, OFF hits as if there were no seal piece (first at t53, the game at t48), the control agrees in both.
     * MOVES 5 committed tapes, ledgers only (`pulserHits`: L38's through a seal piece, `r5-shaft` through the totem part's
     * lump). Needs `pulserPublishLag` (ON by default);
     * composes with `deadFrameResponderStep` and both `responderStepAfterReaders` arms. `SEEDLING_PULSER_DEAD_FRAME_UPDATE=0|1`.
     * ⛓ ON by default (⚖ the maintainer 2026-12-23: "Turn it on"); `0` is the old OFF arm.
     */
    pulserDeadFrameUpdate: true,
    /**
     * ⛓ fidelity DEADFRAME2 D2 (wave 69) — A BLOCK ON A FALLROCK'S BUTTON DROPS THE ROCK IN ITS OWN FRAME (wave 66's
     * residue: "a block on a FallRock's Button … the model reads it at the tick's end").
     * The game. A `PushableBlock*` updates before the `Button` (the readers before the responders, wave 64), so the
     * Button sees the block where THIS frame moved it, and `fall()` raises the freeze in that frame: it is frame A, as for
     * an enemy (`enemyPressesFallRockButton`). MEASURED on the game (p4g; staged L38, `-evidence/d2/witness-block.json`):
     * the player pushes `pushableblock@64,48` right onto `button@96,48` (group 7) of `fallrock@192,32`; the game's rock
     * falls at tick 60 (`dead_frames` 20 → 185 at 61) with the block at x 84.5 (`b-rock`); the model (OFF) arms it at the
     * end of tick 60 and drops it on 61.
     * ON (`levelRun.armButtonFallRocksByBlocksNow`): at the top of every live tick, after the blocks stepped and beside the
     * enemy arm, the live pushables press the FallRock Buttons (`fallRocksArmedBy`, no player box); an arm is resolved as
     * frame A in THIS tick. The ledger `run.blockRockPresses` is written ON only. OFF: nothing read, byte-identical. Not
     * modelled, named: the block's glide through the span (`frozenTickUngated`'s; with it ON the model agrees with the game
     * on every row but frame A's, where the model's span is already resolved — the span's existing placement, shared with
     * the player's press); a crusher or an ice turret on one (they are in `movingSolidsNow`; unwitnessed, still read at
     * the tick's end).
     * Needs no other key; composes with every key. `SEEDLING_BLOCK_PRESSES_FALL_ROCK_BUTTON_SAME_FRAME=0|1`.
     * ⛓ ON by default since the button-and-door-timing flip (⚖ the maintainer 2026-12-19: "Button and door timing"; five keys
     * together); `0` is the old OFF arm.
     */
    blockPressesFallRockButtonSameFrame: true,
    /**
     * ⛓ fidelity WANDCHASERHIT (wave 74) — A WAND SHOT THAT STOPS ON A BRIDGED CHASER LANDS `Enemy.hit` (L12DOORS'
     * residue: `applyWandShotToBoss` threw "… and it is not a BossTotem").
     * The game. `WandShot.checkEntity` calls `(_e as Enemy).hit(force 3, new Point(x, y), damage, "Wand")` on the first
     * Enemy its 3×3 box overlaps (damage 0.5, the Fire Wand's 1; `WandShot.as:24,29,53-58,112-124`); `Enemy.hit` is gated
     * on `hitsTimer <= 0`, `!Game.freezeObjects` and `hits < hitsMax`, adds `hits += d`, sets `hitsTimer = 30` and, short
     * of `hitsMax`, `knockback(f, p)` from the SHOT's point (`Enemy.as:141-181,247-255`); `hitPlayer` acts only while
     * `hitsTimer <= 0` (`Enemy.as:211-221`) — the 30-tick harmless window. MEASURED on the game (p4h; the rules-15 witness
     * tapes at L74 r2c2, `fixtures/wandchaserhit-witness/`): one plain shot puts the Bulb into its window and the player
     * walks past it to L75 with 0 hits; the opening shot on the LavaRunner lands h0.5 with the window and the shove.
     * ON (`levelRun.applyWandShotToChaser`): the press's staging with the wand's `{d, f, t: 'Wand', frozen}`, the
     * knockback angle from the shot's point, a Bulb kill (its `startDeath` is empty: no Explosion) staged as the sword's
     * drop death. The ledger `run.wandChaserHits` is written ON only. OFF: the shipped throw, byte-identical.
     * Not modelled, named (REFUSED): a wand KILL of any other class (`dieEffects("Wand")`'s Explosion hits the player and
     * every Enemy within int(0.65·max(w, h)) px — not placed); a landed hit on a terrain-destroyed or pit-falling body.
     * Needs `wandShotChaserBodies` (ON by default: without it no shot stops on a chaser). Composes with every key.
     * `SEEDLING_WAND_SHOT_CHASER_HIT=0|1`.
     * ON by default since the wand-shot group (⚖ the maintainer 2026-12-16).
     */
    wandShotChaserHit: true,
    /**
     * ⛓ fidelity WANDSWINGDRILL (wave 70) — A LONE WAND OR FIRE PRESS WHILE THE SWORD SWINGS IS DROPPED (wave 68's
     * finding: the model admitted it and fired). Renamed from the brief's `wandPressHeldBySlash`: `set firing` carries
     * the same `!slashing` term, and the game drops a fire press the same way (`swing-fire-2`).
     * The game. `useItem` (`Player.as:1575-1615`) runs from `input()` on `Input.pressed(keys[4|5])` — an EDGE: a press
     * the setter refuses is lost, not buffered, and a key held across the swing's end fires nothing. Its wand arm is
     * `if (!wanding) wanding = true` through `set wanding` (`:832-849`: `(hasWand || hasFireWand) && !slashing &&
     * (!firing || hasFireWand) && !deathRaying && !spearing`) and its fire arm `set firing` (`:856-873`: `!slashing &&
     * (!wanding || hasFireWand) && …`). `_slashing` rises in `set slashing` and falls in `slashEnd`, the sword sprite's
     * complete-callback (`:41-45`, `:1046-1049`), which `sprites()` fires BELOW `input()` — so the swing holds every press
     * from its own press tick through its `slashEnd` tick (the plain sword's 5, `slashEndTicksFor`). MEASURED on the game
     * (p4g, the delivered vanilla set, a fresh page per shape; `fixtures/wandswingdrill-witness/`, recorded by
     * `probe-seedling-wandswingdrill.mjs`; L10, C = the sword, X = the wand): the sword at 4, the wand at 5, 6, 7, 8 or 9
     * fires NOTHING (`swing-wand-1..5`) and at 10 fires (`-6`); held from 6 to 14, nothing (`swing-wand-held`); on the
     * sword's own tick (X+C, `-0`) the wand fires and the sword is refused (the second-call gate, already modelled); the
     * fire at 6 is dropped and the sword at 12 DASHES (`swing-fire-2`); C1's L62 sword kill (its press at 84), the wand
     * at 87, 88 or 89: nothing (`c1-wand-87..89`; 90 is wave 68's `turret-die`). The converse — the sword during a wand
     * window — is refused in both (`wand-swing-2`: NO GAP, `set slashing`'s `!wanding`).
     * ON (`levelRun` `pressCalls`, `itemPressHeldBySlashNow`): a lone (first) wand or fire call is admitted only when
     * `slashState.slashing` is down (the value `input()` reads: the release is below the press). A dropped call opens no
     * window, fires no shot and calls no `assertWandShotSolidsBound`. OFF: the lone call is admitted, byte-identical.
     * Not modelled, named: the lone press's OTHER setter terms (a wand press inside a fire window, a fire press inside a
     * wand window or the spear's animation; unwitnessed); the FireWand (`useItem` case 5 is refused by name upstream);
     * the death ray (no writer).
     * Composes with every key (`spearingWindow` already gates the spear on `slashing`). `SEEDLING_ITEM_PRESS_HELD_BY_SLASH=0|1`.
     * ON by default since the wand-shot group (⚖ the maintainer 2026-12-16).
     */
    itemPressHeldBySlash: true,
    /**
     * ⛓ fidelity WANDSWINGDRILL (wave 70) — A DRILL'S SIGHT LINE ON A WORLD'S FIRST TICK SEES NO TILE (wave 68's
     * finding: L88's `drill@128,160` never hopped at a player 40 px E across `tile:Cliff`; the game's hops on tick 1).
     * The game. `Drill.update` hops only on `!FP.world.collideLine("Solid", x, y, p.x, p.y)` (`Drill.as:84`). A `Tile`
     * is typed "Tile" by its ctor (`Scenery/Tile.as:110`) and writes `type = types[t]` — "Solid" for a Cliff (9), a Stone
     * and the rest — in its FIRST `update()` (`:117-121`). `loadlevel` adds the tiles before the drills and
     * `World.addUpdate` prepends, so on a world's first frame every drill updates while no tile is "Solid" yet: its line
     * meets only the object solids (the pixelmasks, the bridges and every object class type in their ctors). From the
     * second frame the tiles are walls again. The model already holds this fact for the player's sweep
     * (`collidesSolid`'s `beforeTypeFlip`); the drill's line read the full list. MEASURED on the game (p4g, the delivered
     * vanilla set, a fresh page per shape; `fixtures/wandswingdrill-witness/`): L88, the player at (176, 168) across the
     * Cliff at (160..176, 160..176) — the drill hops to (152, 168) on tick 1 (`drill-l88-e`), and then sits (its line
     * from 152 crosses the Cliff on every later tick); at (174, 178) to (152, 184) (`-se`); at (97, 141) to (120, 152)
     * (`-nw`); L91's `drill@64,80` beside three Bobs, at (117, 72) to (88, 72) (`drill-l91-e`) and at (29, 80) to (56, 88)
     * (`-w`). The model ON is the game at every sampled tick, 0 px.
     * ON (`levelRun.stepDrillsNow` → `collideLineSolid({beforeTypeFlip})` → `levelWorld.solidBoxesForMover(…, {objectOnly})`):
     * on `firstTickInWorld` the drill's line reads `objectSolids` (+ the masks, as before). OFF: the full list,
     * byte-identical. Not modelled, named (residue): every other `collideLine("Solid", …)` reader on a world's first
     * tick (the sword's line of sight, the wallflyer's trigger ray, the shield boss's line, the hammer's spinner lines)
     * and the corridor forecast's drill line (a forecast, not the run's step).
     * Needs `drillLive`; composes with every key. `SEEDLING_DRILL_SIGHT_LINE_GAME=0|1`.
     * No door, death or restart puts the player where it shows: the nearest arrival is out of a drill's range
     * (`fidelityDrillSight.test.js`). An ordering bug of the game's, recorded in
     * `docs/json/developer/procgen/seedling-original-game-bugs.md` and copied like the others.
     * ⛓ ON by default (⚖ the maintainer 2026-12-27); `0` is the old OFF arm.
     */
    drillSightLineGame: true,
    /**
     * ⛓ fidelity WANDKILL (wave 71) — THE PLAIN WAND'S KILL: the SIXTH landed hit (`damage` 0.5 against `hitsMax` 3, each
     * after the last one's 30 i-frames) on a Turret, SandTrap, LavaTrap, WallFlyer or Drill dies the class's own death,
     * and `dieEffects("Wand")`'s Explosion is the game's (wave 68's residue).
     * The game. At `hits >= hitsMax` `Enemy.hit` (`Enemy.as:141-181`) calls `startDeath("Wand")` INSIDE THE SHOT's update
     * (the shot is run-time added and updates first, so the death runs from that tick, ahead of the body's own update —
     * an arrow kill's timing, one tick ahead of a sword kill's). Turret, SandTrap, WallFlyer, Drill: `play("die")` +
     * `dieEffects` (`Turret.as:91-95`, `SandTrap.as:88-92`, `WallFlyer.as:47-51`, `Drill.as:115-119`), which adds
     * `Explosion(x, y, ["Player", "Enemy"], max(width, height), 1)` (`Enemy.as:204-205`): `int` origin, `int` radius
     * ×0.65 (10 / 10 / 9 / 6), and in `added()` — the end-of-tick `updateLists()` — the prefilter square then the
     * origin-to-origin disc, `Player.hit(null, 4, p, 1)` and `Enemy.hit(4, p, 1)` with `t` "" (a body it kills runs
     * `dieEffects("")`: no chain blast) (`Explosion.as:26-68`). LavaTrap: `play("die")` only (`LavaTrap.as:119-122`): its
     * `update` returns before the tongue, `endAnim` removes it, no Explosion. IceTrap: `canHit = false` — never.
     * ⛔ The ctor's `Rng.cos()` draw sets `sprExplosion.angle` only (read by `render()`): not modelled (⚖ never model the
     * cosmetic RNG). MEASURED on the game (p4g, the delivered vanilla set, a fresh page per shape;
     * `fixtures/wandkill-witness/`, 9 recordings by `probe-seedling-wandkill.mjs`, six presses 32 ticks apart, compared at
     * every sampled tick: the player and its `hits`/`hits_timer`, every shot, every body's `hits`/`hitsTimer`/anim/`destroy`
     * and its removal, every TurretSpit, and the persistence cleared at the end): L59's and L65's turret die on tick 175
     * ("die" to 192, `destroy` 193, removed by 204, no spit after the kill) (`turret-kill`, `-l65`); L16's and L36's
     * sandtraps on 174 (removed 192, `removed()` clears {16,2} / {36,5}; L36's three neighbours' boxes meet the square,
     * every origin 16 px off: none is hit) (`sandtrap-kill`, `-l36`); L108's lavatrap on 178 (removed 196, no tag)
     * (`lavatrap-kill`); L27's and L22's wallflyers on 175 / 178 ("die" 12 updates, `destroy`, removed 11 later)
     * (`wallflyer-kill`, `-l22`); L88's drill on 185 (`destroy` 203, removed by 214) (`drill-kill`); L46's icetrap takes
     * nothing from six shots (`icetrap-six`). The player is outside every Explosion; it takes no hit in any of the nine.
     * ON (`levelRun.applyWandShotToEnemyBody` → `stageWandKill`, `drainWandKillBlastsNow`, `stepWandKillLavaTrapsNow`): a
     * Turret/SandTrap kill is staged on F4's row as the C1 sword arm stages it (the "die" anim, the kill-lock ledger, a
     * SandTrap's tag through `fireStaticRemovals`); a LavaTrap's on its wand row ("die" 6 frames at 10, then removed —
     * the run steps no tongue, so nothing else ends); a WallFlyer's by `stageWallFlyerKill`, a Drill's by `stageDrillKill`;
     * the Explosion is queued at the body's point and drained in `updateLists()` against the player's end-of-tick origin
     * (`applyPlayerHit`). Refused by name: a SECOND body inside the disc (or, where the run holds no point for it, whose box
     * meets the square) — unwitnessed (no census body sits within a disc of a killable one; the nearest is 16 px); a kill
     * that opens a `tset == -1` kill lock; a SandTrap with no tag; an Explosion drained in another room or a ceremony; and
     * everything wave 68 refuses. OFF: wave 68's kill refusal, word for word; nothing read, byte-identical.
     * REQUIRES `wandShotEnemyBodies` (alone it reaches nothing: the press refuses with the shipped text); `wallFlyerKill`
     * for a WallFlyer; composes with `wandShotTrapBodies`. `SEEDLING_WAND_SHOT_KILL=0|1`.
     * ON by default since the wand-shot group (⚖ the maintainer 2026-12-16).
     */
    wandShotKill: true,
    /**
     * ⛓ fidelity WANDKILLBLAST (wave 73) — THE WAND KILL'S EXPLOSION ON A SECOND BODY: `Explosion.added()`'s `"Enemy"`
     * arm (`Projectiles/Explosion.as:45-68`), `(c as Enemy).hit(4, new Point(x, y), 1)` with `t` "" on every Enemy whose
     * box meets the prefilter square and whose origin is in the disc (`FP.distance <= radius`) — wave 71's refusal by
     * name, replaced with the game's hit where it is witnessed.
     * The game. `added()` runs in the end-of-tick `updateLists()`, AFTER each body's own update, so a hit body reads
     * `hitsTimer` 30 at the tick's end and 29 the next. Each class's own `hit` (`Enemies/Enemy.as:141-181`): `hits += 1`,
     * `hitsTimer = 30`, `knockback(4, p)` — empty for a Turret, SandTrap, LavaTrap and Drill, `v = -v` for a WallFlyer.
     * A body the blast KILLS runs `startDeath("")` → `dieEffects("")`, which adds nothing: no chain blast.
     * MEASURED on the game (p4g, a fresh page per shape, the neighbour STAGED — one entity added to the vanilla room, or
     * the stripped L38 — through `botLoadLevels` with its own `set_id`; `fixtures/wandkillblast-witness/`, recorded by
     * `probe-seedling-wandkillblast.mjs`, compared at every sampled tick: the player and its `hits`/`hits_timer`, every
     * shot, every wand-class body's `hits`/`hitsTimer`/anim and its removal, every spit, the persistence cleared): L29's
     * `turret@80,176` killed from above with a Turret, a SandTrap, a LavaTrap or a sitting Drill staged at OEL (74,182)
     * (8.5 px from the blast centre): each takes hits 0 → 1 and `hitsTimer` 30 on the kill tick (t173), moves nothing, and
     * the Drill plays "hit" from t174 (`second-turret`, `-sandtrap`, `-lavatrap`, `-drill`); an IceTrap there takes nothing
     * (`second-icetrap`: `canHit = false`, already skipped); in the stripped L38 a resting WallFlyer 1 px from a
     * sandtrap's blast takes hits 1, `hitsTimer` 30, v stays 0 (`wallflyer-rest`); and a sandtrap pre-hit to 2 by four
     * shots, 9.9 px from a second sandtrap's wand kill, DIES to the blast (t401: "die", hits 3, `hitsTimer` 30; removed a
     * tick after the shot-killed one; tags 25 and 26 cleared) while a third sandtrap 9.9 px from IT and 14 px from the
     * first blast takes nothing — no chain (`chain-sandtrap`).
     * ON (`levelRun.drainWandKillBlastsNow` → `hitByWandKillBlast`): Turret, SandTrap → `enemyHit` on F4's row; LavaTrap →
     * on its wand row; WallFlyer → `hitWallFlyer`; Drill → `hitDrill` (`d` 1, `t` ""); a SandTrap the hit kills →
     * `stageWandKillBlastDeath` ("die" on F4's row, its first update the next tick, the kill-lock ledger, its tag through
     * `fireStaticRemovals`), and no Explosion. Refused by name (WANDKILLBLAST), unwitnessed: a Turret's, LavaTrap's,
     * WallFlyer's or Drill's death by the blast, a moving wallflyer, a drill that is not sitting; and, with wave 71's
     * refusal text unchanged, a chaser, a spinner, any other Enemy, and a body the run holds no point for.
     * (The PLAYER half, `Player.hit(null, 4, p, 1)`, is `wandShotKill`'s own and now witnessed — L29's `blast-above` /
     * `blast-below`, the player walking into the disc on the kill tick — with no change.)
     * OFF: wave 71's refusal, word for word; nothing read, byte-identical.
     * REQUIRES `wandShotKill` (alone it reaches nothing: there is no Explosion to drain, and the kill refuses with wave
     * 68's text); composes with every key. `SEEDLING_WAND_KILL_BLAST_BODIES=0|1`.
     * ON by default since the wand-shot group (⚖ the maintainer 2026-12-16).
     */
    wandKillBlastBodies: true,
    /**
     * ⛓ fidelity WANDCHASERKILL (wave 75) — THE WAND KILL OF A NON-BULB BRIDGED CHASER: wave 74's refusal by name
     * (`levelRun.wandChaserKillStaging`) replaced, class by witnessed class, with the game's kill.
     * The game. The killing `Enemy.hit(3, p, 0.5, "Wand")` (`WandShot.as:112-124`) runs the class's `startDeath("Wand")`:
     * `play("die")` + `dieEffects` for Bob, Jellyfish and Puncher (Flyer and LavaRunner inherit Bob's), `Enemy.startDeath`
     * (`destroy = true` at the blow) + `dieEffects` for the BobSoldier. `dieEffects("Wand")` adds `Explosion(x, y,
     * ["Player", "Enemy"], max(width, height), 1)` (`Enemies/Enemy.as:189-209`): its centre the body's `int` point, its
     * radius `int(max(w, h) * 0.65)` of the hitbox — Bob 5, BobSoldier 5, Flyer 6, Jellyfish 7, LavaRunner 7, Puncher 7.
     * No class drops anything (`dropCoins()` is commented out in every `removed()`). ⛔ The ctor's `Rng.cos()` is the
     * sprite's angle only: not modelled.
     * MEASURED on the game (p4g, a fresh page per shape, the stripped L38 with the chaser ADDED through `botLoadLevels`
     * under its own `set_id`; `fixtures/wandchaserkill-witness/`, recorded by `probe-seedling-wandchaserkill.mjs`, every
     * sampled tick compared: the player, its `hits`/`hits_timer`, every shot, every chaser's position, `hits`,
     * `hitsTimer`, "die", `destroy` and its removal): a Bob dies on t180 ("die" to `destroy` t204, removed t215)
     * (`bob-kill`); a BobSoldier on t266 (`destroy` at the blow, removed t276) (`bobsoldier-kill`); a Flyer on t302
     * (`destroy` t314, removed t326; it drifts on its `v` while dying) (`flyer-kill`); a Jellyfish on t266 (`destroy`
     * t300, removed t311) (`jellyfish-kill`); a LavaRunner, four shots, on t252 (`destroy` t270, removed t281)
     * (`lavarunner-kill`); a Puncher on t251 (`destroy` t281, removed t292) (`puncher-kill`) — 0 player hits in all six.
     * THE PLAYER HALF: a Puncher kill the player walks into on the kill tick (the dying body's contact is gated by "die";
     * the tick before it read the player's previous position): the player at (42, 40), 7.0 px from the centre (49, 40),
     * r 7, takes `Player.hit(null, 4, p, 1)` — hits 0 → 1, `hits_timer` 20 — and nothing else (`puncher-blast`); a tick
     * later it is outside the disc and takes nothing (`puncher-blast-late`).
     * ON (`levelRun.applyWandShotToChaser` → `stageChaserKill(c, 'wand', …)` + `queueWandChaserKillBlast`): the death is
     * the one every other chaser kill shares (the "die" anim, `endAnim`'s `destroy`, the fade and the removal ledger; the
     * BobSoldier's corpse still swings); the Explosion joins wave 71's queue and is drained in `updateLists()`
     * (`drainWandKillBlastsNow`) against the player's end-of-tick origin (`applyPlayerHit`). The killed body is its own
     * disc's centre and is skipped.
     * THE ENEMY HALF composes with `wandKillBlastBodies`, unchanged: a static body in the disc takes wave 73's arm
     * (`hitByWandKillBlast`) under that key, and wave 71's refusal by name without it; a chaser, a spinner or any other
     * Enemy in the disc stays wave 71's refusal by name. DERIVED, not witnessed for a chaser's blast: `Explosion.added()`
     * reads nothing of the body that made it, and Bob, Jellyfish, LavaRunner and Puncher push "Enemy" onto their solids,
     * so no Enemy's origin can come within their radius (the boxes' half-widths sum to 9 px or more). Only a BobSoldier
     * (no "Enemy" solid) or a Flyer (no solids) can overlap a body; no searched stance put one there.
     * Refused by name: as wave 71 (a drain in another room or a ceremony; a second chaser in the disc).
     * OFF: wave 74's refusal (`wandChaserKillStaging`), word for word; nothing read, byte-identical.
     * REQUIRES `wandShotChaserHit` and `wandShotKill` (without either it reaches nothing: the OFF behaviour); composes with
     * `wandKillBlastBodies`. `SEEDLING_WAND_SHOT_CHASER_KILL=0|1`.
     * ON by default since the wand-shot group (⚖ the maintainer 2026-12-16).
     */
    wandShotChaserKill: true,
    /**
     * ⛓ fidelity CRUSHERJAM (wave 76) — A CRUSHER WHOSE CHARGE IS JAMMED BY A SOLID IS NOT A TRIGGER. ⚖ the maintainer,
     * 2026-12-12 (planning-33, the L107 hand-over): "Model the jam: W76 slice", conservative on both open questions.
     * The game. `Crusher.update` (`Crusher.as:63-90`; the run's `crusher.stepCrusher`): at rest it snaps to the grid,
     * scans (sight line first, the last inclusive lane wins) and sets `v`, then `moveX`/`moveY` take 1 px steps against
     * its `"Solid"` list, and the FIRST step whose rect meets one zeroes `v`: a charge whose first step is blocked never
     * moves, and nothing reaches a player in that lane. The danger model priced the lane as a trigger regardless
     * (`dangerMap.crusherDanger`'s rects arm; under `CRUSHER_BAIT`, `crusherBait.crusherSightDanger`).
     * WITNESSED: L107 (`level_107 <- in_L108_0_32`), `pulser@80,32` shoves `pushableblockfire@64,32` west to x 48 under
     * `crusher@32,0`'s south step; the game's crusher never leaves its park and the player walks the lane hitless (GAME
     * YES ×2, `seedling-hammer-l107-reprobe` §6; `fixtures/crusherjam-witness/`, the leg request, rows
     * `fidelityCrusherJam.test.js`).
     * ON (`crusherBait.crusherChargeJam`): a scanned lane is no trigger when its first step's rect meets a blocker that
     * is PINNED over the WINDOW. The window is the crusher updates from the danger's snapshot to the one that scans
     * the asked box: `horizon + 1` (`dangerAt`'s horizon; a direct `crusherDanger(run, box)` is horizon 0). Pinned: a
     * plain tile (no id, no bridge); a pushable block that every pusher able to act in the window (a fire block: the
     * room's pulsers, each by `hitPushableFromPoint`'s own direction; a spear or walk block: all four ways — the walk's
     * own lean) moves less than its overlap with the step, at `PUSHABLE_SPEED` px per tick. The player's Fire press is
     * NOT a pusher in the window: the window is a walk's or a wait's (`dangerAt`'s modes) and a walk presses nothing —
     * the one reading looser than "every pusher", named (a caller that asks across a Fire press is a hand-over).
     * Enemies and falling rocks push no block in the model. STRICTER choices (⚖ the maintainer's standing preference): a
     * PARTIAL reach (the first step clear, a Solid k px on) keeps the FULL lane (a partial charge moves the crusher:
     * not witnessed, not priced as a swept body — STOPPED); a gliding block (`pushesSettled` false), a sinking one or
     * one on a destroying tile, a rock, another crusher, a fallen rock, a lock — anything else — can leave: full lane;
     * a crusher off its grid snap: full lane; a pulser's ring reach is not required (every pulser in the room pushes);
     * the rects arm asks the scan with no shield. Game witnesses on p4g (`fixtures/crusherjam-witness/`, recorded by
     * `probe-seedling-crusherjam.mjs --record`): jam (no hit), unjam (a Fire press moves the block out; the charge
     * resumes and kills on t423, model = game), control (unjammed: kills at t47, t94). Only `dangerMap` hands the
     * window: `solverBot`'s bait alignment calls `crusherSightDanger` without one and reads the full lanes (hand-over).
     * `dangerMap.dangerVolumes` (the AVOID rung's static rects) is not this key's: it keeps the full lanes (stricter).
     * OFF: no window is handed and nothing is asked — byte-identical. `SEEDLING_CRUSHER_JAM_AWARE=0|1`.
     * ✅ ON by default since the reprobe + jam flip (with `partialDodgeReprobe`).
     */
    crusherJamAware: true,
    /**
     * ⛓ fidelity GRENADECOUNT — A PLACED GRENADE LEAVES `totalEnemies()` WHEN ITS BODY IS REMOVED. ⚖ the maintainer
     * 2026-12-22 (one recording on the game first, then the change behind an OFF switch).
     * The game. `Game.totalEnemies()` holds `classCount(Grenade)` (`Game.as:1855-1882`), and a `tset == -1` lock latches
     * on the update that reads 0 (`Lock.as:112-118`). `Grenade.animEnd` blasts at the end of "explode" and calls
     * `FP.world.remove(this)` at the end of "hit" (`Enemies/Grenade.as:131-148`); `World.removeUpdate` lowers the count.
     * MEASURED on p4g, two fresh pages per shape (`fixtures/grenadecount-witness/`, `probe-seedling-grenadecount.mjs`):
     *   grenade-last  the runner is removed on t281 and the player presses the lock t403-t640 with the grenade dormant:
     *                 shut. The blast is on t882, the removal on t890, and the player first moves into the lock on t991:
     *                 the removal + 101, the lock's own fade (`activators.opensOnTick`), not the blast + 101 (t983).
     *   runner-last   the control, the grenade gone first (t163): the runner's removal on t281, the move on t382, + 101.
     * On p4h (same shapes, same ticks) `botActivators()` reads the lock itself: latched on t891, open on t991.
     * OFF the run steps the grenade and removes it, but both readers of the count keep its census row for ever, so a
     * room with a placed grenade and a kill lock never opens in the model (L78: "totalEnemies() is still 1").
     * ON: `levelRun.assertChaserRemovalIsDeclared` takes every removed placed grenade out of the count and is asked at
     * the grenade's own removal, and `solverBot.countedBodiesLeft` drops the removed grenade.
     * NOT this key's: the FinalBoss's runtime grenades (in no census; `assertGrenadeRemovalOpensNothing`), and the
     * kill-lock ledgers of the other deaths, which still count a removed placed grenade: a spinner's, a drill's, a
     * wallflyer's and a static body's (DarkTrap, SandTrap, Turret, LavaTrap; by sword, wand, arrow, light or suit).
     * L78, the one atlas room with both a placed grenade and a `tset == -1` lock, holds no spinner, drill or wallflyer;
     * its only static bodies are three LavaTraps, which `totalEnemies()` does not count, so their deaths move no count.
     * ON by default since 2026-12-23 (⚖ the maintainer, *"turn both on now"*, with `solverBot.LAVATRAP_WAND`).
     * `SEEDLING_PLACED_GRENADE_LEAVES_COUNT=0|1`.
     */
    placedGrenadeLeavesCount: true,
    /**
     * ⛓ fidelity CEILINGFALL — A FALL FROM THE CEILING HOLDS THE HIT TIMER. ⚖ the maintainer 2026-12-23 (find the cause in the
     * game's source and fix the model).
     * The game. `Player.update` is one `if (fallFromCeiling) { … } else { … }` (`Player.as:499-583`): the fall arm steps
     * `v.y` and `y` only, and `hitUpdate()` — the one line that lowers `hitsTimer` (`:1403-1428`) — is in the `else`. The
     * tick that lands clears `fallFromCeiling` inside the `if`, so it runs no `hitUpdate` either. A hit during the fall
     * (the enemies update above the Player, `Player.hit` has no fall gate) therefore keeps its whole 20 ticks until the
     * first tick on the ground: the arrows stay refused (`input()`'s `hitsTimer <= 0`), and so does every further hit.
     * MEASURED on p4h, two fresh pages (`fixtures/l16stairs-witness/pit-fall.json`): the Bob hits on t137, the landing
     * tick; the game steers again on t158, the model on t157. Positions agree on every tick up to t156.
     * OFF the model lowers the timer once per falling tick, so the stun ends as many ticks early as the fall still had.
     * ON: `levelRun.playerHitUpdate` — the live tick, a frozen tick, a ceremony's dead frame and the preview stepper.
     * NOT this key's: `corridorBodyForecast`'s own i-frame count (no plan is made in mid-fall), and the Moonrock's and
     * the arena rocks' spans (neither starts while the player falls).
     * OFF: byte-identical. `SEEDLING_FALL_HOLDS_HIT_TIMER=0|1`.
     */
    fallHoldsHitTimer: true,
    /**
     * ⛓ fidelity ROCKLEAVE — A ROCK WHOSE BREAK A CROSSING CUTS IS WHOLE AGAIN. ⚖ the maintainer 2026-12-23 (one
     * recording on the game first, then the fix).
     * The game. `BreakableRock.hit` only plays "break"; `endAnim` writes `Game.setPersistence(tag, false)` and removes the
     * rock (`Puzzlements/BreakableRock.as`), and `check()` drops a rock at build time only when its flag is off.
     * MEASURED on p4h in shipped rooms, two fresh pages per shape (`fixtures/rockleave-witness/`,
     * `probe-seedling-rock-leave.mjs`: L16's rock beside the stairs to L17, tag 3; L92's beside the L87 door, tag -1).
     * With E the update that runs `endAnim` (`goneAt`), and the crossing's update:
     *   before E  nothing is written; on re-entry the rock stands, blocks, and breaks again (its flag then).
     *   on E      the rock stands on re-entry too, and the flag lands in the DESTINATION's row: `17:3` for L16 → L17,
     *             `86:29` for L92 → L87. `Teleporter.update` runs before the rock's (a later `add` updates first), and
     *             `new Game(to, …)` sets `Main.level` in its constructor.
     *   after E   the rock is gone and its own flag is written, as OFF has it.
     * A death cuts a break the same way (L40, `rebootshake-l42-part0-damage`: killed one update before the `endAnim` of
     * two rocks, and their flags `40:22`, `40:24` are never written).
     * OFF the run books the flag at the hit and keeps a tagged rock gone whenever the player leaves.
     * ON (`levelRun.settleBreaksLeft`, at every swap: a door, a death; a fall from the source only): a cut break leaves `rockStates`,
     * `rocksBroken` and `earnedClears`; the write on E is banked for the slot the game's indexing gives.
     * NOT this key's: a `BurnableTree` left while it burns (`treeLeftMidBurn`).
     * On the delivered set two of those slots are a CHECK's (`l73-same-update`: L74's `74:0`; `l3-same-update`: L11's
     * `11:0`): the game counts it from the door and builds the room without the item.
     * ON by default, the write on E included: ⚖ the maintainer 2026-12-23, "On like the game for now, but document this
     * as a bug in the original game to consider fixing" (`docs/json/developer/procgen/seedling-original-game-bugs.md`).
     * The ledgers of three committed tapes moved with it (that death's; the player's stream did not).
     * OFF: byte-identical. `SEEDLING_ROCK_LEFT_MID_BREAK=0|1`.
     */
    rockLeftMidBreak: true,
    /**
     * ⛓ fidelity TOTEMRESTART D1 — **A DEATH TO THE WOKEN TOTEM RESTARTS THE PLAYER IN HIS ARENA** (L43). The update that
     * wakes him writes `(FP.world as Game).playerPosition = playerPosSet.clone()`, `new Point(144, 352)`
     * (`Enemies/BossTotem.as:198`, `:296`), and `Game.restartLevel` builds the room from that pair (`Game.as:2031-2034`).
     * MEASURED on p4h, two fresh pages per shape (`fixtures/totemrestart-witness/`, `probe-seedling-totem-restart.mjs`):
     *   woken   a death to him or to a sand trap restarts at (152,360), and so does the next one: he wakes again at once
     *   asleep  (the Wand still there, or one totem part short) the same trap's death restarts at the entry
     *   a door  out to L40 and back in: each room's own pair, until he wakes again
     * `return` (the door) and `trap-awake` wake him on a live tick; `awake` wakes him inside the Wand's rock span.
     * Reached by a person on the JS page, and by the solver inside plans it refuses: L43's exit asked in the visit that
     * took the Wand's check dies on both arms. Both pages then re-enter the room and play the same plan; on the game
     * page OFF re-entered at once (its held game was not the shadow), ON asks from the held room first.
     * ⚖ the maintainer 2026-12-24: ON, on both pages.
     * OFF the run restarts where the room was entered.
     * ON (`levelRun.totemWokeNow`, at both places a boss is stepped): the tick that wakes him writes `worldCtor`, as the
     * Bob Boss's rock and the LavaBoss do. A rebuilt room holds a sleeping boss, and his next wake writes it again; a
     * door out writes the next room's own pair.
     * OFF: byte-identical. `SEEDLING_TOTEM_WAKE_RESTART=0|1`.
     */
    totemWakeRestart: true,
    /**
     * fidelity PODTRAP D1 — A LIVE SAND TRAP STOPS A PUSHED BLOCK. `PushableBlock` and `PushableBlockFire` push "Enemy"
     * onto their own `solids` (`Puzzlements/PushableBlock.as:28`, `Puzzlements/PushableBlockFire.as:31`); a `SandTrap` is an `Enemy`
     * with a 16x16 box that never moves (`Enemies/SandTrap.as:37`), solid to the block until `endAnim` removes it, its
     * whole "die" animation included. The block updates first (`Game.as:2389` adds it after the trap, `:2291`, and
     * `addUpdate` prepends), so it reads the trap as the previous tick left it.
     * ON: `levelRun.pushableCtx`'s `collides` asks the level's sand traps too. OFF: the block goes through them.
     * Rooms with a block and a sand trap: L8, L16. Recorded in L8 (`fixtures/podtrap-witness/trap-*.json`). The other
     * "Enemy" classes are `blockStopsOnOtherEnemies`'s; what no key covers is `fidelityPodTrap.js`'s `BLOCK_SWEEP_UNSEEN`.
     * OFF: byte-identical. `SEEDLING_BLOCK_STOPS_ON_SAND_TRAP=0|1`. ⛓ ON by default (⚖ the maintainer 2026-12-25); `0` is the
     * old OFF arm.
     */
    blockStopsOnSandTrap: true,
    /**
     * fidelity PODTRAP D2 — A POD CLOSES ON THE PLAYER, HOLDS THEM AND HURTS THEM. `Pod.update` (`Scenery/Pod.as:48-85`),
     * for a player whose box meets the pod's 16x16 cell, every tick: "closed" → the player at the pod's own point, `v` 0,
     * then `p.hit(null, 0, null, 1)` (one heart each time their i-frames end; no knockback); "opened" → `play("close")`,
     * "closed" 22 updates later. Nothing else closes one but the Owl's own snap, and only he opens one: with him gone the
     * held player stays until they die. No freeze gate on the hold or the closing; the hit has `Player.hit`'s own,
     * which the Owl's intro does not close (`Game.as:1048-1051` lifts his freeze before the next frame's pods).
     * Its slot: after the Owl's rocks and grenades, before the Owl (`Game.as:2416` adds it after him, `addUpdate`
     * prepends), and before the pod's own graphic step; so his barrage aims at the held player.
     * ON: `levelRun.stepPodsNow`, with or without the Owl in the room. OFF: an "opened" pod never closes on the player,
     * and a "closed" one met by the player is a refusal by name.
     * Rooms with a pod: L112. Recorded there (`fixtures/podtrap-witness/pod-*.json`).
     * OFF: byte-identical. `SEEDLING_POD_HOLDS_PLAYER=0|1`. ⛓ ON by default (⚖ the maintainer 2026-12-25); `0` is the old OFF arm.
     */
    podHoldsPlayer: true,
    /**
     * fidelity BLOCKENEMIES D1 — A PUSHED BLOCK STOPS AT A WALLFLYER, A DARK TRAP, A TURRET AND A PLACED GRENADE. The rule
     * is `blockStopsOnSandTrap`'s ("Enemy" among the block's own `solids`), for the classes that key does not name:
     *   WallFlyer  its 14x14 box where it is, resting or flying, "die" and the fade included. It updates BEFORE the
     *              block (`Game.as:2422` against `:2389-2391`, `addUpdate` prepends): this tick's place, and still on the
     *              tick it is removed.
     *   DarkTrap   16x16, until "die1" ends; Turret 16x16, until its fade ends; both as the previous tick left them.
     *   Grenade    6x6, while `collidable`: hanging 48 px above its cell until set off, and landed until it is gone; not
     *              while it falls (`Enemies/Grenade.as:76-117`). As the previous tick left it.
     * ON: `levelRun.pushableCtx`'s `collides` asks them too. OFF: the block goes through them. Neither this key nor
     * `blockStopsOnSandTrap` does the other's work: a `DarkTrap` is this one's, though its class extends `SandTrap`.
     * RECORDED (`fixtures/blockenemies-witness/`, p4g): L22's flyers and L63's dark trap in their own rooms; the turret,
     * the dying dark trap and the grenade in staged ones, and L63's own grenade by a Ghost Sword push this model refuses.
     * Not recorded in their own room: L25's flyers, L65's dark trap.
     * KNOWN DIFFERENCE, not this key's: a grenade that lands inside a block has its last bounce stopped by it in the game;
     * the model's grenade does not ask the blocks and rests about 1 px higher. Its fuse, its end and the block are the
     * game's on every tick (`grenade-lands`).
     * The press driver still refuses a `moves` press in a room with these classes (`spinner.enemiesUnseenByBlockSweep`),
     * ON too: stricter than the game. A lean plan that meets one is refused by the block's own resting cell.
     * OFF: byte-identical. `SEEDLING_BLOCK_STOPS_ON_OTHER_ENEMIES=0|1`. ⛓ ON by default (⚖ the maintainer 2026-12-26); `0` is
     * the old OFF arm.
     */
    blockStopsOnOtherEnemies: true,
    /**
     * fidelity BURNLEAVE — A TREE LEFT WHILE IT BURNS IS WHOLE AGAIN. ⚖ the maintainer 2026-12-25 (a recording
     * first). The game: Fire only plays "burn"; `burnEnd` -> `die()` queues the removal, and `BurnableTree.removed()` writes
     * `Game.setPersistence(tag, false)` from that frame's `World.updateLists` (`Scenery/BurnableTree.as`). Leaving a room runs
     * no `removed()` (`Engine.checkWorld` swaps the world), and `check()` drops a tree at build time only when its tag is
     * 0 or more and its flag is off.
     * MEASURED on p4h, two fresh pages per shape (`fixtures/burnleave-witness/`, `probe-seedling-rock-leave.mjs
     * --topic=burn`: L24's stairs, L44's door to L87, a drowning in L44; L24 again with its tree untagged). With E the
     * burn's last update (`goneAt`), and the crossing's update:
     *   before E  nothing is written; the tree stands on return. A death is the same.
     *   on E      a door: the tree stands on return, and the flag lands in the ENTERED room's row (`23:0`, `87:0`;
     *             untagged `22:29`). The write comes after every entity's update, so no update order saves it. A death
     *             stays in the room: own flag, tree gone.
     *   after E   own flag, tree gone, as OFF has it.
     * A fall into another room on E is from source only: the door's case.
     * ON (`levelRun.settleBurnsLeft`, at every swap): a cut burn leaves `burnStates`, `treeBurns` and `earnedClears`; the
     * write on E is banked for the slot the game's indexing gives. `87:0` is a talking statue's: MEASURED (`statue-gone`,
     * `statue-whole`), it is gone on that first arrival and on the next. Its response is declared with this key
     * (`levelWorld.TREE_LEFT_PERSISTENCE_RESPONSE`), active only while it is ON: OFF a
     * build of L87 handed `{87,0}` is still refused by name.
     * NOT this key's: an UNTAGGED tree whose burn FINISHED. The game rebuilds it (`untagged-late`); the run keeps it gone,
     * ON and OFF. No shipped tree is untagged.
     * The JS page reports, carries and saves the flag when the burn ends (`jsRuntimeCore.EARLY_BOOKED_CLEARS`); so a tree's
     * event goal ends there, 41 updates after the first hit.
     * OFF: byte-identical. `SEEDLING_TREE_LEFT_MID_BURN=0|1`. ⛓ ON by default (⚖ the maintainer 2026-12-26); `0` is the old
     * OFF arm.
     */
    treeLeftMidBurn: true,
    /**
     * fidelity WANDLOCKS — AN OPENED LOCK'S FLAG IS IN THE RUN'S EARNED LIST. ⚖ the maintainer 2026-12-25 ("Record them,
     * switch OFF"). The game: `Lock.turnOff()` writes `Game.setPersistence(tag, false)` when the fade ends and
     * `returnToNormal()` writes it back true (`Puzzlements/Lock.as`); the flag table outlives the room.
     * MEASURED on p4h, two runs that agree (`fixtures/rockleave-witness/l40-death.json`): L40's `buttonroom@272,208` {40:7}
     * is pressed at 994, its three wandlocks' {40:4} {40:5} {40:6} are written at 1095, and all four stay through the
     * player's walk off the button, the death that rebuilds the room, and the way into L42.
     * The model already opens the locks (`lockWrites`, `bankedClears`), but `earnedClears` never read those writes, and the
     * bank empties when the room is built again: from then on no list of the run's clears named the flag.
     * ON (`levelRun.earnedClearsNow`): one row per flag whose LAST lock write is false, stamped at that write, for every
     * `Lock`, `WandLock` and `GrassLock` a group opens (`tset` 0 or more, the only locks that reach `lockWrites`). A flag
     * already listed, or already off before the run's first write of it, gets none; nor does an untagged lock (its write
     * lands in another room's slot; none is shipped). A kill lock (`tset` -1) never writes `lockWrites`: a group activates
     * a responder only for `tset` 0 or more (`stepActivators`). Its write is `scratchClears`'. No position, lock or built room reads the row; the solver's `clear-tag`, the
     * survey and the JS page's clear lists do.
     * LIMIT, accepted with the flip: a lock's flag can count as earned one update before the game holds it. The model
     * writes these flags one update early (1093 here, where the button's offset is one: 993), key ON or OFF.
     * `responderStepAfterReaders`, OFF, closes that; on the backlog by the maintainer's ruling.
     * OFF: byte-identical. `SEEDLING_LOCK_FLAGS_EARNED=0|1`. ⛓ ON by default (⚖ the maintainer 2026-12-26); `0` is the old
     * OFF arm.
     */
    lockFlagsEarned: true,
    /**
     * fidelity FREEZEGAPS — THE PLAYER'S HIT TIMER RUNS DOWN WHILE A ROCK FALLS. ⚖ the maintainer 2026-12-27 ("Model them,
     * switch OFF"). The game: `Player.update` calls `hitUpdate()` below `super.update()` with no test of
     * `Game.freezeObjects` (`Player.as:577-578`, `:1403-1428`), so on each of the rock's dead frames the timer drops by one
     * and a player hit just before the fall can move as soon as it ends. OFF, the model lowers it once for the whole fall,
     * and its player ignores the arrows for the rest of the 20 ticks. ON: `dropRock` and `dropRocksTogether` step it once per
     * frame, below the chasers, and once with the release step. RECORDED on p4g: `freeze-witness/rock-bob` (timer 15 to 0
     * over the fall), `freezegaps-witness/rock-puncher-hit` (a hit one tick before the fall). Not covered, named: a rock
     * that falls inside a pickup's ceremony (its frames are the pickup's). OFF: byte-identical.
     * `SEEDLING_ROCK_FALL_PLAYER_HIT_TIMER=0|1`. ⛓ ON by default (⚖ the maintainer 2026-12-27: "Turn all 3 ON");
     * `0` is the old OFF arm.
     */
    rockFallPlayerHitTimer: true,
    /**
     * fidelity FREEZEGAPS — DRILLS AND ICE TURRETS PLAY ON THROUGH A PICKUP'S DEAD FRAMES. ⚖ the maintainer 2026-12-27
     * ("Model them, switch OFF"). The game: `Drill.update` returns on the flag and `IceTurret.update` returns on it below
     * `super.update()` (`Enemies/Drill.as:54-57`, `Enemies/IceTurret.as:55-61`), but `World.update` runs every entity's
     * graphic (`net/flashpunk/World.as:58`), so 149 frames later a drill is back at "sit" and a turret's shot is over.
     * ⚠ NOT ONLY A PICTURE: a turret met in "startshot" adds its three blasts inside the dead frames (`endAnim`), and a
     * drill can hop on the first live frame, which moves hits. ON, a pickup with a text steps both 149 frozen frames at the
     * contact; one without a text steps them 150 ahead of the contact tick's own step, which is the release frame
     * (`stepPickupSpanBodiesNow`; this second part needs `pickupTickFreeze`, whose prediction it asks). RECORDED on p4g:
     * `freeze-witness/release-drill`, `release-iceblast`, `freezegaps-witness/pickup-iceturret-startshot`,
     * `pickup-drill-textless`. Not covered, named: a chest's seal piece. OFF: byte-identical.
     * `SEEDLING_PICKUP_SPAN_DRILL_ICE_TURRET=0|1`. ⛓ ON by default (⚖ the maintainer 2026-12-27: "Turn all 3 ON");
     * `0` is the old OFF arm.
     */
    pickupSpanDrillIceTurret: true,
    /**
     * fidelity FREEZEGAPS — THE CLOCK WHILE A PICKUP'S TEXT IS UP. ⚖ the maintainer 2026-12-27 ("Model them, switch OFF").
     * The game spends 149 dead frames from the contact to the first text frame, and one more, the release frame, after the
     * text closes (`Pickups/Pickup.as:95-112`, `NPCs/NPC.as:71-85`). OFF, the model spends all 150 at the contact, so its
     * `Game.time` is one ahead on every tick of the text and right again from the close. ON: 149 at the contact and one at
     * the close, below the main slots and above the release frame's own updates; the total is the same. The igneous tiles
     * render that frame at the frozen position, and a lava chain's anim takes it. RECORDED on p4g: `freeze-witness/`
     * `span-tower`, `span-tower-release`, `nested-texted`. OFF: byte-identical. `SEEDLING_PICKUP_TEXT_CLOCK=0|1`.
     * ⛓ ON by default (⚖ the maintainer 2026-12-27: "Turn all 3 ON");
     * `0` is the old OFF arm.
     */
    pickupTextClock: true,
    /**
     * fidelity LAVATONGUE — A LAVA TRAP'S TONGUE HOLDS AND CARRIES THE PLAYER. ⚖ the maintainer 2026-12-27 ("Record now,
     * build after freeze"). The game (`Enemies/LavaTrap.as:48-117`): a trap waits until the player has been farther than 32
     * px (the distance cut to an int), then launches at one within 32 with no "Solid" on the line. A hit attaches: on every
     * update the player's `x`/`y` are written on the tongue as it draws in (32, 29, 22, 15, 10, 7 px) and `onGround` is
     * false, so no pit, water, lava or ice takes them (`Player.as:718-738`). At 7 px the Dark Suit is let go and the trap
     * waits again; without it the player dies. `hitPlayer` is empty (`:159`): the body does no damage.
     * OFF, the model holds the trap as a disc to keep out of, and its body as one that hurts.
     * ON (`lavaTrapTongue.js`, `levelRun.stepLavaTrapTonguesNow`): below the towers, ice turrets and turrets, above the
     * player (`Game.as:2293`); `previewStepper` carries the traps along; the contact scan and the danger maps bill no body;
     * `run.entities('lavaTraps')` says which wait, hold, and end their hold on the next tick. The planner's disc stays.
     * A trap killed while it holds the player (⚖ the maintainer 2026-12-27, "Record and copy both") returns before its tongue
     * from then on (`:51-54`), so `onGround` stays false for the rest of the visit: no pit, water, lava or ice takes the player,
     * until another trap lets them go or a new `Player` is built (`run.offGroundSince` names the dead trap). A killed trap is
     * back when the room is built again (it has no tag). The traps run on behind the open V menu, and so does the player's
     * terrain read: ⚠ in a menu opened in reach before the grab, a player let go OVER A PIT DOES NOT FALL while they stay on it.
     * ⛓ fidelity TRAPHITS (⚖ the maintainer 2026-12-29, "Build both"), ON only: the Sword (and its dash), Dark Sword, Ghost Sword,
     * Spear and the Dark Shield's bump hurt a trap by `Enemy.hit`, on the row the wand's hits are on (`levelRun.hitLavaTrapNow`,
     * which names the shapes not recorded; `fixtures/traphits-witness/`). A trap in its "die" neither launches nor holds, and its
     * disc stays until the body has left (stricter). The solver plans no kill of one. OFF, a press on a trap does nothing.
     * And a segment's drive in which a trap kills the player is refused on that tick (`solverBot.refuseDriveDeath`).
     * RECORDED on p4g (`fixtures/lavatongue-witness/`): L108 six times (a ride, a beam during a pull with the order
     * against the towers, no suit, all three pits, keys held, the kill), a ride and a death each in L77, L78, L80, and the menu in L80.
     * From the source only: a wall between trap and player (`:88`); the order against turrets, ice turrets, the crusher and another trap;
     * a player already falling when the tongue takes them (the fall goes on and kills them); a death while off the ground after a kill.
     * ⛔ Refused by name: a pickup's or a text's freeze while a trap holds or grabs (this class has no freeze test), and, behind the
     * menu, a trap that takes a player whose fall has started. Without the Dark Suit the menu does not open in a trap's reach.
     * OFF: byte-identical, the run's digest too, but for the part that hashes this table. `SEEDLING_LAVA_TRAP_TONGUE=0|1`.
     * ⛓ ON by default (⚖ the maintainer 2026-12-29: "Turn it ON"); `0` is the old OFF arm.
     */
    lavaTrapTongue: true,
    /**
     * fidelity FREEZETIMERS — THE PLAYER'S HIT TIMER THROUGH A PICKUP WITHOUT A TEXT. ⚖ the maintainer 2026-12-27 ("Record,
     * then model, OFF"). The game: `Player.hitUpdate` tests no freeze flag (`Player.as:578`, `:1403-1428`), so the pickup's
     * 150 frozen frames use the timer up: a player hit just before a boss key or a totem part moves at once after it, and can
     * be hit again. OFF, the model holds the timer for that whole time (up to 19 more ticks of ignored arrows). ON: it runs
     * down at the contact, ahead of the release frame's own hits; a pickup WITH a text already does this (`ceremonyShove`).
     * The walk previews run it down on the same tick. RECORDED on p4g: `freezetimers-witness/timer-hit-textless`. Not covered,
     * named: a chaser goes on steering through such a pickup; here it stands still. OFF: byte-identical.
     * `SEEDLING_PICKUP_TEXTLESS_HIT_TIMER=0|1`.
     * **ON** by default since ⚖ the maintainer 2026-12-31 ("Repair page mistake, then on").
     */
    pickupTextlessHitTimer: true,
    /**
     * fidelity FREEZETIMERS — THE ICE FREEZE THROUGH A PICKUP, A CHEST OR A ROCK'S FALL. ⚖ the maintainer 2026-12-27 ("Record,
     * then model, OFF"). The game: `Player.freezeStep` tests no freeze flag (`Player.as:532`, `:591-601`), so an ice blast's
     * freeze runs out inside the other freeze. OFF, the model holds it, and the player stands still up to 13 ticks longer. ON:
     * it loses one per frozen frame; the previews and `freezeForecast` say the same. RECORDED on p4g:
     * `freezetimers-witness/timer-ice-textless` (an ice blast is a hit too, so that walk also needs `pickupTextlessHitTimer`).
     * ⚠ FROM THE SOURCE ALONE: the ice freeze through a ROCK's fall (the model refuses a room with a falling rock and an ice
     * turret), through a chest and through a pickup WITH a text. OFF: byte-identical.
     * `SEEDLING_FREEZE_ICE_TIMER=0|1`.
     * **ON** by default since ⚖ the maintainer 2026-12-31 ("Repair page mistake, then on").
     */
    freezeIceTimer: true,
    /**
     * fidelity FREEZETIMERS — THE SWORD THROUGH A PICKUP, A CHEST OR A ROCK'S FALL. ⚖ the maintainer 2026-12-27 ("Record, then
     * model, OFF"). The game runs on through the freeze: the window in which a second press is a dash (`Player.slash`,
     * `Player.as:892-897`), the swing's animation to `slashEnd` (`:1046`, `:1619`), and its hit tests, which land nothing
     * (`genericHit`, `:1073-1078`). OFF, the model holds all three, so a press after the freeze can be a dash where the game
     * swings, and a swing's last tests can land after it. ON, each frozen frame takes one off the window, the swing ends and
     * its pending tests are dropped; the previews and `slashInfo` say the same. RECORDED on p4g: `freezetimers-witness/`
     * `timer-sword-textless`, `timer-sword-rock`, `timer-sword-chest`, `timer-swing-inflight`. ⚠ FROM THE SOURCE ALONE: the
     * Ghost Sword's longer swing, a dash in flight. A pickup WITH a text is recorded on p4h (`pickuptouch-witness/spear-touch`).
     * Not covered, named: a spear's thrust and a fire or wand press in flight. OFF: byte-identical.
     * `SEEDLING_FREEZE_SWORD_WINDOW=0|1`.
     * **ON** by default since ⚖ the maintainer 2026-12-31 ("Repair page mistake, then on").
     */
    freezeSwordWindow: true,
    /**
     * fidelity ARROWLAG — AN ARROW TRAP READS ITS BUTTON ONE TICK BACK FOR A PUSHED BLOCK TOO. ⚖ the maintainer 2026-12-29
     * ("Build it, switched off"). The game updates block, trap, Button (`Game.as:2382`, `:2343`, `:2341`, last added first), so
     * a trap fires on what the Button collided on the frame before: the block and the player as they stood then. OFF, the
     * model has that lag for the player only: a block's press and its release reach the trap a tick early, and with them every
     * later volley. ON: `levelRun.stepArrowTrapsNow` keeps the solids with the player's place, and `arrowForecastNow` starts
     * from them; a new room (or the same one built again) starts without. RECORDED on p4h (`fixtures/arrowlag-witness/`): the
     * press in L4 and L8, press and release in L8 and L67 (its trap shoots by default). Not covered, named: an enemy on a
     * button; the other readers of a button's group (`armedArrowTraps`, locks, pulsers, button rooms); a forecast does not
     * slide a block that is still moving. OFF: byte-identical. `SEEDLING_ARROW_TRAP_BLOCK_LAG=0|1`.
     * ⛓ ON by default (⚖ the maintainer 2026-12-29: "Turn it ON"); `0` is the old OFF arm.
     */
    arrowTrapBlockLag: true,
    /**
     * fidelity FIREWAND — THE FIRE WAND IN USE (`Player.useItem` case 5). ⚖ the maintainer 2026-12-30 ("Copy the Fire Wand").
     * OFF, a press with it in hand is refused by name, as before. ON, one press opens the wand's window and the fire's; a
     * press while one is open re-arms the other only, silently; Sword and Spear are held by both and hold both; the shot is
     * the Fire Wand's (5x5, damage 1, opens both magical locks); the fire hits only with the plain Fire held; both windows
     * end on a new room or a death. RECORDED on p4h: `fixtures/firewand-witness/`. FROM THE SOURCE ALONE, through the plain
     * Fire's and Wand's code: ropes, rocks, fire blocks, an ice turret, enemies other than a Bob and a lava trap under the
     * shot. REFUSED BY NAME: the fire on any other enemy; a press after a plain Wand press in the same room visit (the game
     * shoots early); a freeze with a window open. OFF: byte-identical. `SEEDLING_FIRE_WAND_USE=0|1`.
     * **ON** by default since ⚖ the maintainer 2026-12-31 ("Yes, I agree with this plan for stop 1 and 2"), with the solver's
     * press at a magical lock (`solverBot.resolveWandStrategy`). A tree is still not burned with it by the solver.
     */
    fireWandUse: true,
    /**
     * fidelity PLAINWEAPONS — THE ORDINARY FIRE PUSHES AN ENEMY. ⚖ the maintainer 2026-12-30 ("Both in parallel, if possible";
     * recorded first, then built). `Enemy.hit` under "Fire" is `knockback(fireForce, player)`, no damage and no hit
     * timer, on each of the window's five hit ticks. OFF the fire does nothing to an enemy. ON a chaser is pushed and a flying
     * WallFlyer turned round (`levelRun.plainFireOnEnemies`, the Fire Wand's own push), in the run and in the two body
     * forecasts for a window that is open. RECORDED on p4h (`fixtures/plainweapons-witness/`): Bob, BobSoldier, Jellyfish,
     * LavaRunner, Bulb, Flyer, WallFlyer pushed; Puncher, Drill, Turret, SandTrap, IceTrap, Grenade, DarkTrap not. The bosses
     * (`levelRun.plainFireOnBosses`, each through its own `hit`): a LightBoss flier and the Owl are thrown back, and the Owl's
     * old refusal is gone; the last BobBoss gets a sword per dispatch, which hits the player (the same walk without the press
     * was recorded too); his first form nothing. Not covered, named: the boss forecasts do not know of an open window; no
     * forecast knows of a press the solver has yet to make. ON by default (⚖ the maintainer 2026-12-31, "All on, after one more check");
     * the check was a solver's own route that needs the push, played on the game (`fire-l73-plan`). OFF: byte-identical to the
     * model before it. `SEEDLING_PLAIN_FIRE_PUSH=0|1`.
     */
    plainFirePush: true,
    /**
     * fidelity PLAINWEAPONS — THE ORDINARY FIRE'S AND WAND'S WINDOW THROUGH A FREEZE (same licence). `Player.sprites()` runs on
     * every frozen frame: the Wand's shot leaves and flies in the freeze, the fire's hits there are lost, and both windows end
     * with their frames. RECORDED on p4h: a pickup with and without a text (the shot of the contact tick starts from the place
     * before the step; a later one flies down), a sign, a chest, the V menu (a struck magical lock opens behind it). Not covered,
     * named: a Fire Wand's window, still refused; a window open when the moonrock's fall starts; a preview's windows, which do
     * not know of a freeze ahead. ON by default (⚖ the maintainer 2026-12-31, "All on, after one more check"). OFF: byte-identical
     * to the model before it. `SEEDLING_PLAIN_WEAPON_FREEZE=0|1`.
     */
    plainWeaponFreeze: true,
    /**
     * fidelity PLAINWEAPONS — A NEW ROOM OR A DEATH ENDS THE ORDINARY FIRE'S AND WAND'S WINDOW (same licence). The new `Player`
     * has neither flag up. OFF the window lives on: its shot leaves in the new room and it holds the Sword. ON: the Fire Wand's
     * cleaning in `levelRun.enterWorld`, for every window. RECORDED on p4h (`*-door`, `*-death`). ON by default
     * (⚖ the maintainer 2026-12-31, "All on, after one more check"). OFF: byte-identical to the model before it.
     * `SEEDLING_PLAIN_WEAPON_ROOM_END=0|1`.
     */
    plainWeaponRoomEnd: true,
    /**
     * fidelity PICKUPTOUCH — THE TALK KEY LET GO ON THE TICK A PICKUP WITH A TEXT IS TOUCHED. ⚖ the maintainer 2026-12-31
     * ("Repair page mistake, then on"). The game makes the text's NPC when `specialTimer` has run out (`Pickup.as:95-108`),
     * 149 frames after the touch, and `Input.released` is true for one frame: the text never sees that release. OFF, the
     * model completes the text's first page with it. ON it is ignored; a release one tick later counts, as `setTemp` has the
     * NPC talking from the frame it is made. Every texted pickup takes this branch, Seeds included (`Seed` overrides only
     * `removeSelf`, and its `update` calls Pickup's). RECORDED: `ceremony126-witness/ceremony126-lost` (p4g; it also needs
     * `freezeSwordWindow`), `plainweapons-witness/wand-text-1` and `fire-text-1` (p4h). ⚠ FROM THE SOURCE ALONE: a Seed, the
     * Bob Boss's Fire, the dark sword. OFF: byte-identical.
     * `SEEDLING_PICKUP_TOUCH_RELEASE=0|1`.
     * **ON** by default since ⚖ the maintainer 2026-12-31 ("Repair page mistake, then on").
     */
    pickupTouchRelease: true,
};
/** The defaults this slice shipped, for a reader that asks what "default" was. */
export const CONTACT_FIDELITY_DEFAULTS = Object.freeze({ ...CONTACT_FIDELITY });
export const CONTACT_FIDELITY_KEYS = Object.freeze(Object.keys(CONTACT_FIDELITY));

/**
 * The switch set a `SEEDLING_CONTACT_FIDELITY` / `?contactFidelity=` value names: `all`, `none`, or the keys that
 * are ON, comma-separated (every other switch OFF). An unknown key throws, naming `what`.
 */
export function parseContactFidelity(value, what = 'SEEDLING_CONTACT_FIDELITY') {
    const want = value === 'all' ? CONTACT_FIDELITY_KEYS
        : (value === 'none' ? [] : String(value).split(',').map((k) => k.trim()).filter(Boolean));
    const set = Object.fromEntries(CONTACT_FIDELITY_KEYS.map((k) => [k, false]));
    for (const k of want) {
        if (!CONTACT_FIDELITY_KEYS.includes(k)) {
            throw new Error(`contactFidelity: ${what} names "${k}"; the keys are ${CONTACT_FIDELITY_KEYS.join(', ')}`);
        }
        set[k] = true;
    }
    return set;
}

/** The inverse of `parseContactFidelity`: `none`, or the ON keys in `CONTACT_FIDELITY_KEYS` order. */
export function formatContactFidelity(set) {
    const on = CONTACT_FIDELITY_KEYS.filter((k) => set?.[k] === true);
    return on.length ? on.join(',') : 'none';
}

/** A complete switch set: every key, a boolean (a missing key reads its DEFAULT; an unknown key throws). */
export function normalizeContactFidelity(over = {}) {
    for (const k of Object.keys(over ?? {})) {
        if (!CONTACT_FIDELITY_KEYS.includes(k)) throw new Error(`contactFidelity: unknown switch "${k}"`);
    }
    return Object.fromEntries(CONTACT_FIDELITY_KEYS.map((k) => [k,
        typeof over?.[k] === 'boolean' ? over[k] : CONTACT_FIDELITY_DEFAULTS[k]]));
}

/** Is this (complete or partial) set the defaults? */
export function isDefaultContactFidelity(set) {
    const full = normalizeContactFidelity(set);
    return CONTACT_FIDELITY_KEYS.every((k) => full[k] === CONTACT_FIDELITY_DEFAULTS[k]);
}

/** Set THIS module instance's switches (a complete set; a missing key reads its default). */
export function applyContactFidelity(set) {
    Object.assign(CONTACT_FIDELITY, normalizeContactFidelity(set));
    return { ...CONTACT_FIDELITY };
}

/**
 * The stamp a solve request carries: this instance's switch set when it is OFF-default, else null (nothing is
 * stamped, so a default request is byte-identical to the one before the hook).
 */
export function contactFidelityStamp() {
    return isDefaultContactFidelity(CONTACT_FIDELITY) ? null : { ...CONTACT_FIDELITY };
}

/**
 * ⛓ The node measuring hook: `SEEDLING_CONTACT_FIDELITY=all|none|<keys>` sets EVERY switch (the named ones ON, the
 * rest OFF), so `none` is the byte-identical BEFORE model.
 */
const envFlags = globalThis.process?.env?.SEEDLING_CONTACT_FIDELITY;
if (envFlags) Object.assign(CONTACT_FIDELITY, parseContactFidelity(envFlags));
// ⛓ fidelity LEASH: `SEEDLING_BAIT_FORECAST=0|1` sets that one switch over the set above (a node measurement).
if (globalThis.process?.env?.SEEDLING_BAIT_FORECAST === '1') CONTACT_FIDELITY.baitForecast = true;
if (globalThis.process?.env?.SEEDLING_BAIT_FORECAST === '0') CONTACT_FIDELITY.baitForecast = false;
// ⛓ fidelity FORCEDHIT: `SEEDLING_FORCED_HITS=0|1` sets that one switch over the set above (a node measurement).
if (globalThis.process?.env?.SEEDLING_FORCED_HITS === '1') CONTACT_FIDELITY.forcedHits = true;
if (globalThis.process?.env?.SEEDLING_FORCED_HITS === '0') CONTACT_FIDELITY.forcedHits = false;
// ⛓ fidelity MOVINGWAIT: `SEEDLING_MOVING_WAIT=0|1` sets that one switch over the set above (a node measurement).
if (globalThis.process?.env?.SEEDLING_MOVING_WAIT === '1') CONTACT_FIDELITY.movingWait = true;
if (globalThis.process?.env?.SEEDLING_MOVING_WAIT === '0') CONTACT_FIDELITY.movingWait = false;
// ⛓ fidelity L74LEG624: `SEEDLING_STRIKE_IFRAME_LAPSE=0|1` and `SEEDLING_FALLROCK_POSTFALL=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_STRIKE_IFRAME_LAPSE === '1') CONTACT_FIDELITY.strikeIframeLapse = true;
if (globalThis.process?.env?.SEEDLING_STRIKE_IFRAME_LAPSE === '0') CONTACT_FIDELITY.strikeIframeLapse = false;
if (globalThis.process?.env?.SEEDLING_FALLROCK_POSTFALL === '1') CONTACT_FIDELITY.fallRockPostFall = true;
if (globalThis.process?.env?.SEEDLING_FALLROCK_POSTFALL === '0') CONTACT_FIDELITY.fallRockPostFall = false;
if (globalThis.process?.env?.SEEDLING_FORECAST_SPEED_BY_TERRAIN === '1') CONTACT_FIDELITY.forecastSpeedByTerrain = true;
if (globalThis.process?.env?.SEEDLING_FORECAST_SPEED_BY_TERRAIN === '0') CONTACT_FIDELITY.forecastSpeedByTerrain = false;
// ⛓ fidelity L74ARRIVAL: `SEEDLING_ARRIVAL_BUTTON_ARM=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ARRIVAL_BUTTON_ARM === '1') CONTACT_FIDELITY.arrivalButtonArm = true;
if (globalThis.process?.env?.SEEDLING_ARRIVAL_BUTTON_ARM === '0') CONTACT_FIDELITY.arrivalButtonArm = false;
// ⛓ fidelity UNBILLEDGATE: `SEEDLING_UNBILLED_DAMAGE_GATE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_UNBILLED_DAMAGE_GATE === '1') CONTACT_FIDELITY.unbilledDamageGate = true;
if (globalThis.process?.env?.SEEDLING_UNBILLED_DAMAGE_GATE === '0') CONTACT_FIDELITY.unbilledDamageGate = false;
// ⛓ fidelity SMALLGAPS: `SEEDLING_BUTTON_FALL_RELEASE_STEP`, `SEEDLING_WAYPOINT_SLIDE`, `SEEDLING_LAVA_CHAIN_PLAYER_HIT` (0|1), likewise.
if (globalThis.process?.env?.SEEDLING_BUTTON_FALL_RELEASE_STEP === '1') CONTACT_FIDELITY.buttonFallReleaseStep = true;
if (globalThis.process?.env?.SEEDLING_BUTTON_FALL_RELEASE_STEP === '0') CONTACT_FIDELITY.buttonFallReleaseStep = false;
if (globalThis.process?.env?.SEEDLING_WAYPOINT_SLIDE === '1') CONTACT_FIDELITY.waypointSlide = true;
if (globalThis.process?.env?.SEEDLING_WAYPOINT_SLIDE === '0') CONTACT_FIDELITY.waypointSlide = false;
if (globalThis.process?.env?.SEEDLING_LAVA_CHAIN_PLAYER_HIT === '1') CONTACT_FIDELITY.lavaChainPlayerHit = true;
if (globalThis.process?.env?.SEEDLING_LAVA_CHAIN_PLAYER_HIT === '0') CONTACT_FIDELITY.lavaChainPlayerHit = false;
// ⛓ fidelity CEREMONYSHOVE: `SEEDLING_CEREMONY_SHOVE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CEREMONY_SHOVE === '1') CONTACT_FIDELITY.ceremonyShove = true;
if (globalThis.process?.env?.SEEDLING_CEREMONY_SHOVE === '0') CONTACT_FIDELITY.ceremonyShove = false;
// ⛓ fidelity LAPSECOST D2: `SEEDLING_FLYER_LIVE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FLYER_LIVE === '1') CONTACT_FIDELITY.flyerLive = true;
if (globalThis.process?.env?.SEEDLING_FLYER_LIVE === '0') CONTACT_FIDELITY.flyerLive = false;
// ⛓ fidelity BEAMTOWER D1: `SEEDLING_BEAMTOWER_DRIFT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BEAMTOWER_DRIFT === '1') CONTACT_FIDELITY.beamTowerDrift = true;
if (globalThis.process?.env?.SEEDLING_BEAMTOWER_DRIFT === '0') CONTACT_FIDELITY.beamTowerDrift = false;
// ⛓ fidelity BEAMTOWER D3: `SEEDLING_BEAMTOWER_BEAM_HIT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BEAMTOWER_BEAM_HIT === '1') CONTACT_FIDELITY.beamTowerBeamHit = true;
if (globalThis.process?.env?.SEEDLING_BEAMTOWER_BEAM_HIT === '0') CONTACT_FIDELITY.beamTowerBeamHit = false;
// ⛓ fidelity SPINNINGAXE D1: `SEEDLING_SPINNING_AXE_PLAYER_HIT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_SPINNING_AXE_PLAYER_HIT === '1') CONTACT_FIDELITY.spinningAxePlayerHit = true;
if (globalThis.process?.env?.SEEDLING_SPINNING_AXE_PLAYER_HIT === '0') CONTACT_FIDELITY.spinningAxePlayerHit = false;
// ⛓ fidelity SPINNINGAXE D2: `SEEDLING_PARTIAL_DODGE_REPROBE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PARTIAL_DODGE_REPROBE === '1') CONTACT_FIDELITY.partialDodgeReprobe = true;
if (globalThis.process?.env?.SEEDLING_PARTIAL_DODGE_REPROBE === '0') CONTACT_FIDELITY.partialDodgeReprobe = false;
// ⛓ fidelity L40CONTACT D1: `SEEDLING_CHASER_SPINNER_WALLS=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CHASER_SPINNER_WALLS === '1') CONTACT_FIDELITY.chaserSpinnerWalls = true;
if (globalThis.process?.env?.SEEDLING_CHASER_SPINNER_WALLS === '0') CONTACT_FIDELITY.chaserSpinnerWalls = false;
// ⛓ fidelity CORRIDOR D2: `SEEDLING_CORRIDOR_BODY_PRICING=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CORRIDOR_BODY_PRICING === '1') CONTACT_FIDELITY.corridorBodyPricing = true;
if (globalThis.process?.env?.SEEDLING_CORRIDOR_BODY_PRICING === '0') CONTACT_FIDELITY.corridorBodyPricing = false;
// ⛓ fidelity SEALDOOR D2: `SEEDLING_SEAL_DOOR_APPROACH=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_SEAL_DOOR_APPROACH === '1') CONTACT_FIDELITY.sealDoorApproach = true;
if (globalThis.process?.env?.SEEDLING_SEAL_DOOR_APPROACH === '0') CONTACT_FIDELITY.sealDoorApproach = false;
// ⛓ fidelity ARROWLANE D2: the armed-lane crossing arm, for a node measurement.
if (globalThis.process?.env?.SEEDLING_ARROW_LANE_CROSSING === '1') CONTACT_FIDELITY.arrowLaneCrossing = true;
if (globalThis.process?.env?.SEEDLING_ARROW_LANE_CROSSING === '0') CONTACT_FIDELITY.arrowLaneCrossing = false;
// ⛓ fidelity AXETIMING D2: `SEEDLING_AXE_TIMING_RUNG=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_AXE_TIMING_RUNG === '1') CONTACT_FIDELITY.axeTimingRung = true;
if (globalThis.process?.env?.SEEDLING_AXE_TIMING_RUNG === '0') CONTACT_FIDELITY.axeTimingRung = false;
// ⛓ fidelity AXETIMING D2b: `SEEDLING_AXE_GATE_TRANSIT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_AXE_GATE_TRANSIT === '1') CONTACT_FIDELITY.axeGateTransit = true;
if (globalThis.process?.env?.SEEDLING_AXE_GATE_TRANSIT === '0') CONTACT_FIDELITY.axeGateTransit = false;
// ⛓ fidelity DASHSTEP D2: `SEEDLING_STATUE_TALK_RANGE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_STATUE_TALK_RANGE === '1') CONTACT_FIDELITY.statueTalkRange = true;
if (globalThis.process?.env?.SEEDLING_STATUE_TALK_RANGE === '0') CONTACT_FIDELITY.statueTalkRange = false;
// ⛓ fidelity AXEFORCEDU D2: `SEEDLING_AXE_PRICED_CROSSING=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_AXE_PRICED_CROSSING === '1') CONTACT_FIDELITY.axePricedCrossing = true;
if (globalThis.process?.env?.SEEDLING_AXE_PRICED_CROSSING === '0') CONTACT_FIDELITY.axePricedCrossing = false;
// ⛓ fidelity WATCHERTALK D2: `SEEDLING_WATCHER_TALK_VERB=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WATCHER_TALK_VERB === '1') CONTACT_FIDELITY.watcherTalkVerb = true;
if (globalThis.process?.env?.SEEDLING_WATCHER_TALK_VERB === '0') CONTACT_FIDELITY.watcherTalkVerb = false;
// ⛓ housekeep D3: `SEEDLING_WALKER_BEAM_TOWERS=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WALKER_BEAM_TOWERS === '1') CONTACT_FIDELITY.walkerBeamTowers = true;
if (globalThis.process?.env?.SEEDLING_WALKER_BEAM_TOWERS === '0') CONTACT_FIDELITY.walkerBeamTowers = false;
// ⛓ fidelity BOMBBLAST D2: `SEEDLING_BOMB_BLAST_BODY=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BOMB_BLAST_BODY === '1') CONTACT_FIDELITY.bombBlastBody = true;
if (globalThis.process?.env?.SEEDLING_BOMB_BLAST_BODY === '0') CONTACT_FIDELITY.bombBlastBody = false;
// ⛓ fidelity APBOSSES D2: `SEEDLING_AP_REPORT_BOSSES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_AP_REPORT_BOSSES === '1') CONTACT_FIDELITY.apReportBosses = true;
if (globalThis.process?.env?.SEEDLING_AP_REPORT_BOSSES === '0') CONTACT_FIDELITY.apReportBosses = false;
// ⛓ fidelity L40GUARD D2/D3: `SEEDLING_GUARD_APPROACH_STANCE=0|1`, `SEEDLING_COVERED_GOAL_REFUSAL=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_GUARD_APPROACH_STANCE === '1') CONTACT_FIDELITY.guardApproachStance = true;
if (globalThis.process?.env?.SEEDLING_GUARD_APPROACH_STANCE === '0') CONTACT_FIDELITY.guardApproachStance = false;
if (globalThis.process?.env?.SEEDLING_COVERED_GOAL_REFUSAL === '1') CONTACT_FIDELITY.coveredGoalRefusal = true;
if (globalThis.process?.env?.SEEDLING_COVERED_GOAL_REFUSAL === '0') CONTACT_FIDELITY.coveredGoalRefusal = false;
if (globalThis.process?.env?.SEEDLING_SHAKE_BAND_MOOT === '1') CONTACT_FIDELITY.shakeBandMoot = true;
if (globalThis.process?.env?.SEEDLING_SHAKE_BAND_MOOT === '0') CONTACT_FIDELITY.shakeBandMoot = false;
if (globalThis.process?.env?.SEEDLING_SPINNER_SWING_LOS === '1') CONTACT_FIDELITY.spinnerSwingLineOfSight = true;
if (globalThis.process?.env?.SEEDLING_SPINNER_SWING_LOS === '0') CONTACT_FIDELITY.spinnerSwingLineOfSight = false;
// ⛓ fidelity IGNEOUS D2: `SEEDLING_IGNEOUS_LAVA=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_IGNEOUS_LAVA === '1') CONTACT_FIDELITY.igneousLava = true;
if (globalThis.process?.env?.SEEDLING_IGNEOUS_LAVA === '0') CONTACT_FIDELITY.igneousLava = false;
// ⛓ fidelity LIGHTS: `SEEDLING_LIGHTS_BOSS_FIGHT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_LIGHTS_BOSS_FIGHT === '1') CONTACT_FIDELITY.lightsBossFight = true;
if (globalThis.process?.env?.SEEDLING_LIGHTS_BOSS_FIGHT === '0') CONTACT_FIDELITY.lightsBossFight = false;
// ⛓ seedling-fidelity-bosskills — the two boss fights, for a node measurement (both ship OFF).
if (globalThis.process?.env?.SEEDLING_KING_OF_FIRE_FIGHT === '1') CONTACT_FIDELITY.kingOfFireFight = true;
if (globalThis.process?.env?.SEEDLING_TENTACLE_BEAST_FIGHT === '1') CONTACT_FIDELITY.tentacleBeastFight = true;
// ⛓ fidelity ROPE: `SEEDLING_ROPE_CUT_VERB=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ROPE_CUT_VERB === '1') CONTACT_FIDELITY.ropeCutVerb = true;
if (globalThis.process?.env?.SEEDLING_ROPE_CUT_VERB === '0') CONTACT_FIDELITY.ropeCutVerb = false;
// ⛓ fidelity L1516 D2: `SEEDLING_CHEST_PROBE_LINE_END=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CHEST_PROBE_LINE_END === '1') CONTACT_FIDELITY.chestProbeLineEnd = true;
if (globalThis.process?.env?.SEEDLING_CHEST_PROBE_LINE_END === '0') CONTACT_FIDELITY.chestProbeLineEnd = false;
// ⛓ fidelity L1516 D3: `SEEDLING_ENCLOSED_PIT_CORNER=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ENCLOSED_PIT_CORNER === '1') CONTACT_FIDELITY.enclosedPitCorner = true;
if (globalThis.process?.env?.SEEDLING_ENCLOSED_PIT_CORNER === '0') CONTACT_FIDELITY.enclosedPitCorner = false;
// ⛓ fidelity IGFADE: `SEEDLING_IGNEOUS_DEAD_FRAMES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_IGNEOUS_DEAD_FRAMES === '1') CONTACT_FIDELITY.igneousDeadFrames = true;
if (globalThis.process?.env?.SEEDLING_IGNEOUS_DEAD_FRAMES === '0') CONTACT_FIDELITY.igneousDeadFrames = false;
// ⛓ fidelity ROPESTANCE: `SEEDLING_ROPE_CUT_ANY_WEAPON=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ROPE_CUT_ANY_WEAPON === '1') CONTACT_FIDELITY.ropeCutAnyWeapon = true;
if (globalThis.process?.env?.SEEDLING_ROPE_CUT_ANY_WEAPON === '0') CONTACT_FIDELITY.ropeCutAnyWeapon = false;
// ⛓ fidelity RULESREF D2: `SEEDLING_SPEAR_BRIDGE_VERB=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_SPEAR_BRIDGE_VERB === '1') CONTACT_FIDELITY.spearBridgeVerb = true;
if (globalThis.process?.env?.SEEDLING_SPEAR_BRIDGE_VERB === '0') CONTACT_FIDELITY.spearBridgeVerb = false;
// ⛓ fidelity RULESREF D3: `SEEDLING_FINE_FRONTIER_FLOOD=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FINE_FRONTIER_FLOOD === '1') CONTACT_FIDELITY.fineFrontierFlood = true;
if (globalThis.process?.env?.SEEDLING_FINE_FRONTIER_FLOOD === '0') CONTACT_FIDELITY.fineFrontierFlood = false;
// ⛓ fidelity RULESREF D1: `SEEDLING_PUNCH_GATE_TIMED=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PUNCH_GATE_TIMED === '1') CONTACT_FIDELITY.punchGateTimed = true;
if (globalThis.process?.env?.SEEDLING_PUNCH_GATE_TIMED === '0') CONTACT_FIDELITY.punchGateTimed = false;
// ⛓ fidelity L41TOTEM D1: `SEEDLING_BAIT_COMPONENT_MEMO=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BAIT_COMPONENT_MEMO === '1') CONTACT_FIDELITY.baitComponentMemo = true;
if (globalThis.process?.env?.SEEDLING_BAIT_COMPONENT_MEMO === '0') CONTACT_FIDELITY.baitComponentMemo = false;
// ⛓ fidelity L41TOTEM D1b: `SEEDLING_BAIT_ALIGN_SAFE_MEMO=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BAIT_ALIGN_SAFE_MEMO === '1') CONTACT_FIDELITY.baitAlignSafeMemo = true;
if (globalThis.process?.env?.SEEDLING_BAIT_ALIGN_SAFE_MEMO === '0') CONTACT_FIDELITY.baitAlignSafeMemo = false;
// ⛓ fidelity L41TOTEM D3: `SEEDLING_BAIT_PARKED_TAIL=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BAIT_PARKED_TAIL === '1') CONTACT_FIDELITY.baitParkedTail = true;
if (globalThis.process?.env?.SEEDLING_BAIT_PARKED_TAIL === '0') CONTACT_FIDELITY.baitParkedTail = false;
// ⛓ fidelity L100: `SEEDLING_FINE_SWING_STANCE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FINE_SWING_STANCE === '1') CONTACT_FIDELITY.fineSwingStance = true;
if (globalThis.process?.env?.SEEDLING_FINE_SWING_STANCE === '0') CONTACT_FIDELITY.fineSwingStance = false;
// ⛓ seedling-js-inventory-menu C4: `SEEDLING_SECONDARY_USE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_SECONDARY_USE === '1') CONTACT_FIDELITY.secondaryUse = true;
if (globalThis.process?.env?.SEEDLING_SECONDARY_USE === '0') CONTACT_FIDELITY.secondaryUse = false;
// ⛓ fidelity LIGHTPOLE D2: `SEEDLING_IN_ROOM_POLE_THRUST=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_IN_ROOM_POLE_THRUST === '1') CONTACT_FIDELITY.inRoomPoleThrust = true;
if (globalThis.process?.env?.SEEDLING_IN_ROOM_POLE_THRUST === '0') CONTACT_FIDELITY.inRoomPoleThrust = false;
// ⛓ fidelity DRILL: `SEEDLING_DRILL_MIXED_ROOMS=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_DRILL_MIXED_ROOMS === '1') CONTACT_FIDELITY.drillMixedRooms = true;
if (globalThis.process?.env?.SEEDLING_DRILL_MIXED_ROOMS === '0') CONTACT_FIDELITY.drillMixedRooms = false;
// ⛓ fidelity YETI: `SEEDLING_YETI_TALK=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_YETI_TALK === '1') CONTACT_FIDELITY.yetiTalk = true;
if (globalThis.process?.env?.SEEDLING_YETI_TALK === '0') CONTACT_FIDELITY.yetiTalk = false;
// ⛓ fidelity MASKS: `SEEDLING_PIXEL_MASK_SIGHT_LINES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PIXEL_MASK_SIGHT_LINES === '1') CONTACT_FIDELITY.pixelMaskSightLines = true;
if (globalThis.process?.env?.SEEDLING_PIXEL_MASK_SIGHT_LINES === '0') CONTACT_FIDELITY.pixelMaskSightLines = false;
// ⛓ fidelity SPEARRECT: `SEEDLING_SPEAR_GAME_TEST=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_SPEAR_GAME_TEST === '1') CONTACT_FIDELITY.spearGameTest = true;
if (globalThis.process?.env?.SEEDLING_SPEAR_GAME_TEST === '0') CONTACT_FIDELITY.spearGameTest = false;
// ⛓ fidelity DRILLKILL: `SEEDLING_DRILL_KILL_FIRST=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_DRILL_KILL_FIRST === '1') CONTACT_FIDELITY.drillKillFirst = true;
if (globalThis.process?.env?.SEEDLING_DRILL_KILL_FIRST === '0') CONTACT_FIDELITY.drillKillFirst = false;
// ⛓ fidelity REMBODY: `SEEDLING_REMOVED_BODY_BLOCKS=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_REMOVED_BODY_BLOCKS === '1') CONTACT_FIDELITY.removedBodyBlocks = true;
if (globalThis.process?.env?.SEEDLING_REMOVED_BODY_BLOCKS === '0') CONTACT_FIDELITY.removedBodyBlocks = false;
// ⛓ seedling-fidelity-slowfix D-A: `SEEDLING_LIGHTS_SORTIE_PORTFOLIO=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_LIGHTS_SORTIE_PORTFOLIO === '1') CONTACT_FIDELITY.lightsSortiePortfolio = true;
if (globalThis.process?.env?.SEEDLING_LIGHTS_SORTIE_PORTFOLIO === '0') CONTACT_FIDELITY.lightsSortiePortfolio = false;
// ⛓ fidelity HITLESS: `SEEDLING_TENTACLE_HITLESS_FIRST=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_TENTACLE_HITLESS_FIRST === '1') CONTACT_FIDELITY.tentacleHitlessFirst = true;
if (globalThis.process?.env?.SEEDLING_TENTACLE_HITLESS_FIRST === '0') CONTACT_FIDELITY.tentacleHitlessFirst = false;
// ⛓ fidelity TIMEDPASS: `SEEDLING_DRILL_TIMED_PASS=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_DRILL_TIMED_PASS === '1') CONTACT_FIDELITY.drillTimedPass = true;
if (globalThis.process?.env?.SEEDLING_DRILL_TIMED_PASS === '0') CONTACT_FIDELITY.drillTimedPass = false;
// ⛓ fidelity PITPORT: `SEEDLING_PIT_TELEPORTER_CROSSING=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PIT_TELEPORTER_CROSSING === '1') CONTACT_FIDELITY.pitTeleporterCrossing = true;
if (globalThis.process?.env?.SEEDLING_PIT_TELEPORTER_CROSSING === '0') CONTACT_FIDELITY.pitTeleporterCrossing = false;
// ⛓ fidelity WANDHOLD: `SEEDLING_COVER_WEIGH_REFINE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_COVER_WEIGH_REFINE === '1') CONTACT_FIDELITY.coverWeighRefine = true;
if (globalThis.process?.env?.SEEDLING_COVER_WEIGH_REFINE === '0') CONTACT_FIDELITY.coverWeighRefine = false;
// ⛓ fidelity SEARCHGAPS: `SEEDLING_CRUSHER_BAIT_PRESS_GOAL=0|1` and `SEEDLING_FORCED_HIT_WITNESS_FIRST=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CRUSHER_BAIT_PRESS_GOAL === '1') CONTACT_FIDELITY.crusherBaitPressGoal = true;
if (globalThis.process?.env?.SEEDLING_CRUSHER_BAIT_PRESS_GOAL === '0') CONTACT_FIDELITY.crusherBaitPressGoal = false;
if (globalThis.process?.env?.SEEDLING_FORCED_HIT_WITNESS_FIRST === '1') CONTACT_FIDELITY.forcedHitWitnessFirst = true;
if (globalThis.process?.env?.SEEDLING_FORCED_HIT_WITNESS_FIRST === '0') CONTACT_FIDELITY.forcedHitWitnessFirst = false;
// ⛓ seedling-fidelity-residue D-A: `SEEDLING_DRILL_TIMED_PASS_EXIT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_DRILL_TIMED_PASS_EXIT === '1') CONTACT_FIDELITY.drillTimedPassExit = true;
if (globalThis.process?.env?.SEEDLING_DRILL_TIMED_PASS_EXIT === '0') CONTACT_FIDELITY.drillTimedPassExit = false;
// ⛓ seedling-fidelity-residue D-B: `SEEDLING_WHIRLPOOL_DROWN=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WHIRLPOOL_DROWN === '1') CONTACT_FIDELITY.whirlpoolDrown = true;
if (globalThis.process?.env?.SEEDLING_WHIRLPOOL_DROWN === '0') CONTACT_FIDELITY.whirlpoolDrown = false;
// ⛓ fidelity FIREPUSH: `SEEDLING_FIRE_BLOCK_PULSE_SHOVE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FIRE_BLOCK_PULSE_SHOVE === '1') CONTACT_FIDELITY.fireBlockPulseShove = true;
if (globalThis.process?.env?.SEEDLING_FIRE_BLOCK_PULSE_SHOVE === '0') CONTACT_FIDELITY.fireBlockPulseShove = false;
if (globalThis.process?.env?.SEEDLING_FIRE_LIVE_TURRET_REACH === '1') CONTACT_FIDELITY.fireLiveTurretReach = true;
if (globalThis.process?.env?.SEEDLING_FIRE_LIVE_TURRET_REACH === '0') CONTACT_FIDELITY.fireLiveTurretReach = false;
if (globalThis.process?.env?.SEEDLING_PULSER_PUBLISH_LAG === '1') CONTACT_FIDELITY.pulserPublishLag = true;
if (globalThis.process?.env?.SEEDLING_PULSER_PUBLISH_LAG === '0') CONTACT_FIDELITY.pulserPublishLag = false;
// ⛓ fidelity FIREMOVE: `SEEDLING_FIRE_BLOCK_ROUTE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FIRE_BLOCK_ROUTE === '1') CONTACT_FIDELITY.fireBlockRoute = true;
if (globalThis.process?.env?.SEEDLING_FIRE_BLOCK_ROUTE === '0') CONTACT_FIDELITY.fireBlockRoute = false;
// ⛓ fidelity CORPSEBUMP: `SEEDLING_BLOCK_SWEEP_BODIES=0|1` and `SEEDLING_CORPSE_BUMP_WEIGH=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BLOCK_SWEEP_BODIES === '1') CONTACT_FIDELITY.blockSweepBodies = true;
if (globalThis.process?.env?.SEEDLING_BLOCK_SWEEP_BODIES === '0') CONTACT_FIDELITY.blockSweepBodies = false;
if (globalThis.process?.env?.SEEDLING_CORPSE_BUMP_WEIGH === '1') CONTACT_FIDELITY.corpseBumpWeigh = true;
if (globalThis.process?.env?.SEEDLING_CORPSE_BUMP_WEIGH === '0') CONTACT_FIDELITY.corpseBumpWeigh = false;
// ⛓ fidelity MISCRES D1: `SEEDLING_NON_CHASER_REMOVAL_BLOCKS=0|1` and `SEEDLING_FORECAST_CORPSE_FADE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_NON_CHASER_REMOVAL_BLOCKS === '1') CONTACT_FIDELITY.nonChaserRemovalBlocks = true;
if (globalThis.process?.env?.SEEDLING_NON_CHASER_REMOVAL_BLOCKS === '0') CONTACT_FIDELITY.nonChaserRemovalBlocks = false;
if (globalThis.process?.env?.SEEDLING_FORECAST_CORPSE_FADE === '1') CONTACT_FIDELITY.forecastCorpseFade = true;
if (globalThis.process?.env?.SEEDLING_FORECAST_CORPSE_FADE === '0') CONTACT_FIDELITY.forecastCorpseFade = false;
// ⛓ fidelity MISCRES D3: `SEEDLING_PHASE_DODGE_ARRIVAL_STALL=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PHASE_DODGE_ARRIVAL_STALL === '1') CONTACT_FIDELITY.phaseDodgeArrivalStall = true;
if (globalThis.process?.env?.SEEDLING_PHASE_DODGE_ARRIVAL_STALL === '0') CONTACT_FIDELITY.phaseDodgeArrivalStall = false;
// ⛓ fidelity L40RES: `SEEDLING_STANCE_REENTRY_NEXT_DOOR=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_STANCE_REENTRY_NEXT_DOOR === '1') CONTACT_FIDELITY.stanceReentryNextDoor = true;
if (globalThis.process?.env?.SEEDLING_STANCE_REENTRY_NEXT_DOOR === '0') CONTACT_FIDELITY.stanceReentryNextDoor = false;
if (globalThis.process?.env?.SEEDLING_SPINNER_LOCK_LAG === '1') CONTACT_FIDELITY.spinnerLockLag = true;
if (globalThis.process?.env?.SEEDLING_SPINNER_LOCK_LAG === '0') CONTACT_FIDELITY.spinnerLockLag = false;
// ⛓ fidelity BEAMLANE: `SEEDLING_BEAM_LANE_WALK=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BEAM_LANE_WALK === '1') CONTACT_FIDELITY.beamLaneWalk = true;
if (globalThis.process?.env?.SEEDLING_BEAM_LANE_WALK === '0') CONTACT_FIDELITY.beamLaneWalk = false;
// ⛓ fidelity TURRETCIRCLE: `SEEDLING_ICE_BLAST_SHIELD`, `SEEDLING_TURRET_CIRCLE_KILL` and `SEEDLING_ICE_TURRET_DEATH_ANIM` (`=0|1`), likewise.
if (globalThis.process?.env?.SEEDLING_ICE_BLAST_SHIELD === '1') CONTACT_FIDELITY.iceBlastShield = true;
if (globalThis.process?.env?.SEEDLING_ICE_BLAST_SHIELD === '0') CONTACT_FIDELITY.iceBlastShield = false;
if (globalThis.process?.env?.SEEDLING_TURRET_CIRCLE_KILL === '1') CONTACT_FIDELITY.turretCircleKill = true;
if (globalThis.process?.env?.SEEDLING_TURRET_CIRCLE_KILL === '0') CONTACT_FIDELITY.turretCircleKill = false;
if (globalThis.process?.env?.SEEDLING_ICE_TURRET_DEATH_ANIM === '1') CONTACT_FIDELITY.iceTurretDeathAnim = true;
if (globalThis.process?.env?.SEEDLING_ICE_TURRET_DEATH_ANIM === '0') CONTACT_FIDELITY.iceTurretDeathAnim = false;
// ⛓ fidelity SHAKEEXACT: `SEEDLING_SHAKE_EXACT_SPLIT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_SHAKE_EXACT_SPLIT === '1') CONTACT_FIDELITY.shakeExactSplit = true;
if (globalThis.process?.env?.SEEDLING_SHAKE_EXACT_SPLIT === '0') CONTACT_FIDELITY.shakeExactSplit = false;
// ⛓ fidelity L67BK4 D1: `SEEDLING_LANE_WEIGH=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_LANE_WEIGH === '1') CONTACT_FIDELITY.laneWeigh = true;
if (globalThis.process?.env?.SEEDLING_LANE_WEIGH === '0') CONTACT_FIDELITY.laneWeigh = false;
// ⛓ fidelity L67BK4 D2: `SEEDLING_TOTEM_BOSS_FIGHT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_TOTEM_BOSS_FIGHT === '1') CONTACT_FIDELITY.totemBossFight = true;
if (globalThis.process?.env?.SEEDLING_TOTEM_BOSS_FIGHT === '0') CONTACT_FIDELITY.totemBossFight = false;
if (globalThis.process?.env?.SEEDLING_OWL_BOSS_FIGHT === '1') CONTACT_FIDELITY.owlBossFight = true;
if (globalThis.process?.env?.SEEDLING_OWL_BOSS_FIGHT === '0') CONTACT_FIDELITY.owlBossFight = false;
if (globalThis.process?.env?.SEEDLING_OWL_SHIELD_BUMP === '1') CONTACT_FIDELITY.owlShieldBump = true;
if (globalThis.process?.env?.SEEDLING_OWL_SHIELD_BUMP === '0') CONTACT_FIDELITY.owlShieldBump = false;
if (globalThis.process?.env?.SEEDLING_L39_SHAFT_PRESS === '1') CONTACT_FIDELITY.l39ShaftPress = true;
if (globalThis.process?.env?.SEEDLING_L39_SHAFT_PRESS === '0') CONTACT_FIDELITY.l39ShaftPress = false;
if (globalThis.process?.env?.SEEDLING_COLLECT_SPAN_AIM === '1') CONTACT_FIDELITY.collectSpanAim = true;
if (globalThis.process?.env?.SEEDLING_COLLECT_SPAN_AIM === '0') CONTACT_FIDELITY.collectSpanAim = false;
if (globalThis.process?.env?.SEEDLING_SPINNER_POINT_EXACT === '1') CONTACT_FIDELITY.spinnerPointExact = true;
if (globalThis.process?.env?.SEEDLING_SPINNER_POINT_EXACT === '0') CONTACT_FIDELITY.spinnerPointExact = false;
// ⛓ fidelity L40BK2: `SEEDLING_WEIGH_HYPOTHESIS_CHAIN=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WEIGH_HYPOTHESIS_CHAIN === '1') CONTACT_FIDELITY.weighHypothesisChain = true;
if (globalThis.process?.env?.SEEDLING_WEIGH_HYPOTHESIS_CHAIN === '0') CONTACT_FIDELITY.weighHypothesisChain = false;
if (globalThis.process?.env?.SEEDLING_DASH_SPINNER_FORECAST === '1') CONTACT_FIDELITY.dashSpinnerForecast = true;
if (globalThis.process?.env?.SEEDLING_DASH_SPINNER_FORECAST === '0') CONTACT_FIDELITY.dashSpinnerForecast = false;
// ⛓ fidelity CHESTSEAL: `SEEDLING_CHEST_SEAL_REMOVAL=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CHEST_SEAL_REMOVAL === '1') CONTACT_FIDELITY.chestSealRemoval = true;
if (globalThis.process?.env?.SEEDLING_CHEST_SEAL_REMOVAL === '0') CONTACT_FIDELITY.chestSealRemoval = false;
// ⛓ fidelity L40LATCH: `SEEDLING_HOLD_WAIT_PRICED=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_HOLD_WAIT_PRICED === '1') CONTACT_FIDELITY.holdWaitPriced = true;
if (globalThis.process?.env?.SEEDLING_HOLD_WAIT_PRICED === '0') CONTACT_FIDELITY.holdWaitPriced = false;
if (globalThis.process?.env?.SEEDLING_CHASER_ORBIT_KILL === '1') CONTACT_FIDELITY.chaserOrbitKill = true;
if (globalThis.process?.env?.SEEDLING_CHASER_ORBIT_KILL === '0') CONTACT_FIDELITY.chaserOrbitKill = false;
// ⛓ fidelity L40BK2B: `SEEDLING_ORBIT_FREE_AIM=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ORBIT_FREE_AIM === '1') CONTACT_FIDELITY.orbitFreeAim = true;
if (globalThis.process?.env?.SEEDLING_ORBIT_FREE_AIM === '0') CONTACT_FIDELITY.orbitFreeAim = false;
if (globalThis.process?.env?.SEEDLING_STRATEGY_BOUND_DISTINCT === '1') CONTACT_FIDELITY.strategyBoundDistinct = true;
if (globalThis.process?.env?.SEEDLING_STRATEGY_BOUND_DISTINCT === '0') CONTACT_FIDELITY.strategyBoundDistinct = false;
// ⛓ fidelity L32BOB: `SEEDLING_ENCOUNTER_SWING_IN_FLIGHT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ENCOUNTER_SWING_IN_FLIGHT === '1') CONTACT_FIDELITY.encounterSwingInFlight = true;
if (globalThis.process?.env?.SEEDLING_ENCOUNTER_SWING_IN_FLIGHT === '0') CONTACT_FIDELITY.encounterSwingInFlight = false;
// ⛓ fidelity L12DOORS D1: `SEEDLING_WAND_SHOT_CHASER_BODIES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_CHASER_BODIES === '1') CONTACT_FIDELITY.wandShotChaserBodies = true;
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_CHASER_BODIES === '0') CONTACT_FIDELITY.wandShotChaserBodies = false;
// ⛓ fidelity L12DOORS D2: `SEEDLING_FINE_FRONTIER_HIDDEN_DOOR=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FINE_FRONTIER_HIDDEN_DOOR === '1') CONTACT_FIDELITY.fineFrontierHiddenDoor = true;
if (globalThis.process?.env?.SEEDLING_FINE_FRONTIER_HIDDEN_DOOR === '0') CONTACT_FIDELITY.fineFrontierHiddenDoor = false;
// ⛓ fidelity L12DOORS D3: `SEEDLING_FINE_WAND_STANCE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FINE_WAND_STANCE === '1') CONTACT_FIDELITY.fineWandStance = true;
if (globalThis.process?.env?.SEEDLING_FINE_WAND_STANCE === '0') CONTACT_FIDELITY.fineWandStance = false;
// ⛓ fidelity TURRETSNAP D1: `SEEDLING_TURRET_SNAP_PRICING=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_TURRET_SNAP_PRICING === '1') CONTACT_FIDELITY.turretSnapPricing = true;
if (globalThis.process?.env?.SEEDLING_TURRET_SNAP_PRICING === '0') CONTACT_FIDELITY.turretSnapPricing = false;
// ⛓ fidelity DETERM (c): `SEEDLING_COVER_HELD_FADE=0|1` and `SEEDLING_LOCK_RECLOSE_LAG=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_COVER_HELD_FADE === '1') CONTACT_FIDELITY.coverHeldFade = true;
if (globalThis.process?.env?.SEEDLING_COVER_HELD_FADE === '0') CONTACT_FIDELITY.coverHeldFade = false;
if (globalThis.process?.env?.SEEDLING_LOCK_RECLOSE_LAG === '1') CONTACT_FIDELITY.lockRecloseLag = true;
if (globalThis.process?.env?.SEEDLING_LOCK_RECLOSE_LAG === '0') CONTACT_FIDELITY.lockRecloseLag = false;
// ⛓ fidelity WATERFALL D1: `SEEDLING_WATERFALL_PUSH_PRICING=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WATERFALL_PUSH_PRICING === '1') CONTACT_FIDELITY.waterfallPushPricing = true;
if (globalThis.process?.env?.SEEDLING_WATERFALL_PUSH_PRICING === '0') CONTACT_FIDELITY.waterfallPushPricing = false;
// ⛓ fidelity L32ROCK D1: `SEEDLING_BOB_ARENA_ROCK_CLEAR=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BOB_ARENA_ROCK_CLEAR === '1') CONTACT_FIDELITY.bobArenaRockClear = true;
if (globalThis.process?.env?.SEEDLING_BOB_ARENA_ROCK_CLEAR === '0') CONTACT_FIDELITY.bobArenaRockClear = false;
// ⛓ fidelity REFUSALS D1: `SEEDLING_CHEST_BODY_PLACEMENT_PROBE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CHEST_BODY_PLACEMENT_PROBE === '1') CONTACT_FIDELITY.chestBodyPlacementProbe = true;
if (globalThis.process?.env?.SEEDLING_CHEST_BODY_PLACEMENT_PROBE === '0') CONTACT_FIDELITY.chestBodyPlacementProbe = false;
// ⛓ fidelity REFUSALS D2: `SEEDLING_IN_PIT_FALL_OUT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_IN_PIT_FALL_OUT === '1') CONTACT_FIDELITY.inPitFallOut = true;
if (globalThis.process?.env?.SEEDLING_IN_PIT_FALL_OUT === '0') CONTACT_FIDELITY.inPitFallOut = false;
// ⛓ fidelity CORPSEBUMP2 D1: `SEEDLING_CORPSE_BUMP_REST_READ=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CORPSE_BUMP_REST_READ === '1') CONTACT_FIDELITY.corpseBumpRestRead = true;
if (globalThis.process?.env?.SEEDLING_CORPSE_BUMP_REST_READ === '0') CONTACT_FIDELITY.corpseBumpRestRead = false;
// ⛓ fidelity SHIELDBUMP D1: `SEEDLING_FORECAST_SHIELD_BUMP=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FORECAST_SHIELD_BUMP === '1') CONTACT_FIDELITY.forecastShieldBump = true;
if (globalThis.process?.env?.SEEDLING_FORECAST_SHIELD_BUMP === '0') CONTACT_FIDELITY.forecastShieldBump = false;
// ⛓ fidelity L100LATTICE D1: `SEEDLING_FINE_STANCE_WALK=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FINE_STANCE_WALK === '1') CONTACT_FIDELITY.fineStanceWalk = true;
if (globalThis.process?.env?.SEEDLING_FINE_STANCE_WALK === '0') CONTACT_FIDELITY.fineStanceWalk = false;
// ⛓ fidelity FROZENPRESS D1: `SEEDLING_FROZEN_PRESS_FORECAST=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FROZEN_PRESS_FORECAST === '1') CONTACT_FIDELITY.frozenPressForecast = true;
if (globalThis.process?.env?.SEEDLING_FROZEN_PRESS_FORECAST === '0') CONTACT_FIDELITY.frozenPressForecast = false;
// ⛓ fidelity L105 D1: `SEEDLING_PREVIEW_BEAM_TOWER_DRIFT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PREVIEW_BEAM_TOWER_DRIFT === '1') CONTACT_FIDELITY.previewBeamTowerDrift = true;
if (globalThis.process?.env?.SEEDLING_PREVIEW_BEAM_TOWER_DRIFT === '0') CONTACT_FIDELITY.previewBeamTowerDrift = false;
// ⛓ fidelity CEREMONY126 D1/D2: `SEEDLING_CEREMONY_PRESS_FORECAST=0|1`, `SEEDLING_CEREMONY_WALK_HANDOFF=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CEREMONY_PRESS_FORECAST === '1') CONTACT_FIDELITY.ceremonyPressForecast = true;
if (globalThis.process?.env?.SEEDLING_CEREMONY_PRESS_FORECAST === '0') CONTACT_FIDELITY.ceremonyPressForecast = false;
if (globalThis.process?.env?.SEEDLING_CEREMONY_WALK_HANDOFF === '1') CONTACT_FIDELITY.ceremonyWalkHandoff = true;
if (globalThis.process?.env?.SEEDLING_CEREMONY_WALK_HANDOFF === '0') CONTACT_FIDELITY.ceremonyWalkHandoff = false;
// ⛓ fidelity L25APITEM D1: `SEEDLING_AP_CHEST_ITEM=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_AP_CHEST_ITEM === '1') CONTACT_FIDELITY.apChestItem = true;
if (globalThis.process?.env?.SEEDLING_AP_CHEST_ITEM === '0') CONTACT_FIDELITY.apChestItem = false;
// ⛓ fidelity KNOCKBACK376 D1: `SEEDLING_ROCK_GONE_FENCEPOST=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ROCK_GONE_FENCEPOST === '1') CONTACT_FIDELITY.rockGoneFencepost = true;
if (globalThis.process?.env?.SEEDLING_ROCK_GONE_FENCEPOST === '0') CONTACT_FIDELITY.rockGoneFencepost = false;
// ⛓ fidelity DRILLWATER D1: `SEEDLING_DRILL_TERRAIN_SWITCH=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_DRILL_TERRAIN_SWITCH === '1') CONTACT_FIDELITY.drillTerrainSwitch = true;
if (globalThis.process?.env?.SEEDLING_DRILL_TERRAIN_SWITCH === '0') CONTACT_FIDELITY.drillTerrainSwitch = false;
// ⛓ fidelity L39PHANTOM D1: `SEEDLING_SPINNER_ROSTER_GONE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_SPINNER_ROSTER_GONE === '1') CONTACT_FIDELITY.spinnerRosterGone = true;
if (globalThis.process?.env?.SEEDLING_SPINNER_ROSTER_GONE === '0') CONTACT_FIDELITY.spinnerRosterGone = false;
// ⛓ fidelity FIRESPINNER D1: `SEEDLING_FIRE_SPINNER_ARM=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FIRE_SPINNER_ARM === '1') CONTACT_FIDELITY.fireSpinnerArm = true;
if (globalThis.process?.env?.SEEDLING_FIRE_SPINNER_ARM === '0') CONTACT_FIDELITY.fireSpinnerArm = false;
// ⛓ fidelity ROCKFIRE D1: `SEEDLING_FIRE_ROCK_ARM=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FIRE_ROCK_ARM === '1') CONTACT_FIDELITY.fireRockArm = true;
if (globalThis.process?.env?.SEEDLING_FIRE_ROCK_ARM === '0') CONTACT_FIDELITY.fireRockArm = false;
// ⛓ fidelity FIREBREAK D1: `SEEDLING_FIRE_BREAK_ARM=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FIRE_BREAK_ARM === '1') CONTACT_FIDELITY.fireBreakArm = true;
if (globalThis.process?.env?.SEEDLING_FIRE_BREAK_ARM === '0') CONTACT_FIDELITY.fireBreakArm = false;
// ⛓ fidelity FENCEPOST D1: `SEEDLING_SPINNER_REMOVE_READ=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_SPINNER_REMOVE_READ === '1') CONTACT_FIDELITY.spinnerRemoveRead = true;
if (globalThis.process?.env?.SEEDLING_SPINNER_REMOVE_READ === '0') CONTACT_FIDELITY.spinnerRemoveRead = false;
// ⛓ fidelity ROCKBUTTON D1: `SEEDLING_FALL_ROCK_HOLDS_BUTTON=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FALL_ROCK_HOLDS_BUTTON === '1') CONTACT_FIDELITY.fallRockHoldsButton = true;
if (globalThis.process?.env?.SEEDLING_FALL_ROCK_HOLDS_BUTTON === '0') CONTACT_FIDELITY.fallRockHoldsButton = false;
// ⛓ fidelity CORRIDORFLIP D2: `SEEDLING_CORRIDOR_FORECAST_MEMO=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CORRIDOR_FORECAST_MEMO === '1') CONTACT_FIDELITY.corridorForecastMemo = true;
if (globalThis.process?.env?.SEEDLING_CORRIDOR_FORECAST_MEMO === '0') CONTACT_FIDELITY.corridorForecastMemo = false;
// ⛓ fidelity WALLFLYERCORPSE D2: `SEEDLING_WALLFLYER_CORPSE_GONE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WALLFLYER_CORPSE_GONE === '1') CONTACT_FIDELITY.wallFlyerCorpseGone = true;
if (globalThis.process?.env?.SEEDLING_WALLFLYER_CORPSE_GONE === '0') CONTACT_FIDELITY.wallFlyerCorpseGone = false;
// ⛓ fidelity DARKSUITSTATIC D2: `SEEDLING_DARK_SUIT_STATIC_RETALIATION=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_DARK_SUIT_STATIC_RETALIATION === '1') CONTACT_FIDELITY.darkSuitStaticRetaliation = true;
if (globalThis.process?.env?.SEEDLING_DARK_SUIT_STATIC_RETALIATION === '0') CONTACT_FIDELITY.darkSuitStaticRetaliation = false;
// ⛓ fidelity L39HIT D2: `SEEDLING_PULSER_FORECAST_PULSE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PULSER_FORECAST_PULSE === '1') CONTACT_FIDELITY.pulserForecastPulse = true;
if (globalThis.process?.env?.SEEDLING_PULSER_FORECAST_PULSE === '0') CONTACT_FIDELITY.pulserForecastPulse = false;
// ⛓ fidelity DARKSUITBOSSES D2: `SEEDLING_DARK_SUIT_BOSS_RETALIATION=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_DARK_SUIT_BOSS_RETALIATION === '1') CONTACT_FIDELITY.darkSuitBossRetaliation = true;
if (globalThis.process?.env?.SEEDLING_DARK_SUIT_BOSS_RETALIATION === '0') CONTACT_FIDELITY.darkSuitBossRetaliation = false;
// ⛓ fidelity OWLSUIT D2: `SEEDLING_OWL_CONTACT_IN_STEP=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_OWL_CONTACT_IN_STEP === '1') CONTACT_FIDELITY.owlContactInStep = true;
if (globalThis.process?.env?.SEEDLING_OWL_CONTACT_IN_STEP === '0') CONTACT_FIDELITY.owlContactInStep = false;
// ⛓ fidelity TURRETSUIT D2: `SEEDLING_TURRET_SUIT_RETALIATION=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_TURRET_SUIT_RETALIATION === '1') CONTACT_FIDELITY.turretSuitRetaliation = true;
if (globalThis.process?.env?.SEEDLING_TURRET_SUIT_RETALIATION === '0') CONTACT_FIDELITY.turretSuitRetaliation = false;
// ⛓ fidelity PICKUPFREEZE D2: `SEEDLING_PICKUP_TICK_FREEZE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PICKUP_TICK_FREEZE === '1') CONTACT_FIDELITY.pickupTickFreeze = true;
if (globalThis.process?.env?.SEEDLING_PICKUP_TICK_FREEZE === '0') CONTACT_FIDELITY.pickupTickFreeze = false;
// ⛓ fidelity DIALOGUEFREEZE D2: `SEEDLING_DIALOGUE_FRAME_FREEZE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_DIALOGUE_FRAME_FREEZE === '1') CONTACT_FIDELITY.dialogueFrameFreeze = true;
if (globalThis.process?.env?.SEEDLING_DIALOGUE_FRAME_FREEZE === '0') CONTACT_FIDELITY.dialogueFrameFreeze = false;
// ⛓ fidelity FROZENTICK D2: `SEEDLING_FROZEN_TICK_UNGATED=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FROZEN_TICK_UNGATED === '1') CONTACT_FIDELITY.frozenTickUngated = true;
if (globalThis.process?.env?.SEEDLING_FROZEN_TICK_UNGATED === '0') CONTACT_FIDELITY.frozenTickUngated = false;
// ⛓ fidelity CEREMONYTOWER D2: `SEEDLING_FREEZE_EDGE_FRAMES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FREEZE_EDGE_FRAMES === '1') CONTACT_FIDELITY.freezeEdgeFrames = true;
if (globalThis.process?.env?.SEEDLING_FREEZE_EDGE_FRAMES === '0') CONTACT_FIDELITY.freezeEdgeFrames = false;
// ⛓ fidelity RELEASETICK D2: `SEEDLING_FREEZE_RELEASE_TICK=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FREEZE_RELEASE_TICK === '1') CONTACT_FIDELITY.freezeReleaseTick = true;
if (globalThis.process?.env?.SEEDLING_FREEZE_RELEASE_TICK === '0') CONTACT_FIDELITY.freezeReleaseTick = false;
// ⛓ fidelity RELEASEPICKUP D2: `SEEDLING_FREEZE_SPAN_UPDATES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FREEZE_SPAN_UPDATES === '1') CONTACT_FIDELITY.freezeSpanUpdates = true;
if (globalThis.process?.env?.SEEDLING_FREEZE_SPAN_UPDATES === '0') CONTACT_FIDELITY.freezeSpanUpdates = false;
// ⛓ fidelity NESTEDFREEZE D2: `SEEDLING_NESTED_ROCK_CEREMONY=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_NESTED_ROCK_CEREMONY === '1') CONTACT_FIDELITY.nestedRockCeremony = true;
if (globalThis.process?.env?.SEEDLING_NESTED_ROCK_CEREMONY === '0') CONTACT_FIDELITY.nestedRockCeremony = false;
// ⛓ fidelity PLAINSPAN D2: `SEEDLING_PLAIN_PICKUP_IN_FREEZE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PLAIN_PICKUP_IN_FREEZE === '1') CONTACT_FIDELITY.plainPickupInFreeze = true;
if (globalThis.process?.env?.SEEDLING_PLAIN_PICKUP_IN_FREEZE === '0') CONTACT_FIDELITY.plainPickupInFreeze = false;
// ⛓ fidelity CHESTCOVER D2: `SEEDLING_CHEST_COVER_FENCEPOST=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CHEST_COVER_FENCEPOST === '1') CONTACT_FIDELITY.chestCoverFencepost = true;
if (globalThis.process?.env?.SEEDLING_CHEST_COVER_FENCEPOST === '0') CONTACT_FIDELITY.chestCoverFencepost = false;
// ⛓ fidelity PRESSERLOOP D2: `SEEDLING_PRESSER_RECURSION_HANG=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PRESSER_RECURSION_HANG === '1') CONTACT_FIDELITY.presserRecursionHang = true;
if (globalThis.process?.env?.SEEDLING_PRESSER_RECURSION_HANG === '0') CONTACT_FIDELITY.presserRecursionHang = false;
// ⛓ fidelity BUTTONROOMCLEAR D2: `SEEDLING_PUBLISHED_BUTTON_ROOM_SETTER=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PUBLISHED_BUTTON_ROOM_SETTER === '1') CONTACT_FIDELITY.publishedButtonRoomSetter = true;
if (globalThis.process?.env?.SEEDLING_PUBLISHED_BUTTON_ROOM_SETTER === '0') CONTACT_FIDELITY.publishedButtonRoomSetter = false;
// ⛓ fidelity RESPONDERORDER D2: `SEEDLING_RESPONDER_STEP_AFTER_READERS=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_RESPONDER_STEP_AFTER_READERS === '1') CONTACT_FIDELITY.responderStepAfterReaders = true;
if (globalThis.process?.env?.SEEDLING_RESPONDER_STEP_AFTER_READERS === '0') CONTACT_FIDELITY.responderStepAfterReaders = false;
// ⛓ fidelity DEADFRAME D2: `SEEDLING_DEAD_FRAME_RESPONDER_STEP=0|1` and `SEEDLING_ENEMY_PRESSES_FALL_ROCK_BUTTON=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_DEAD_FRAME_RESPONDER_STEP === '1') CONTACT_FIDELITY.deadFrameResponderStep = true;
if (globalThis.process?.env?.SEEDLING_DEAD_FRAME_RESPONDER_STEP === '0') CONTACT_FIDELITY.deadFrameResponderStep = false;
if (globalThis.process?.env?.SEEDLING_ENEMY_PRESSES_FALL_ROCK_BUTTON === '1') CONTACT_FIDELITY.enemyPressesFallRockButton = true;
if (globalThis.process?.env?.SEEDLING_ENEMY_PRESSES_FALL_ROCK_BUTTON === '0') CONTACT_FIDELITY.enemyPressesFallRockButton = false;
// ⛓ fidelity WANDTRAPBODIES: `SEEDLING_WAND_SHOT_TRAP_BODIES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_TRAP_BODIES === '1') CONTACT_FIDELITY.wandShotTrapBodies = true;
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_TRAP_BODIES === '0') CONTACT_FIDELITY.wandShotTrapBodies = false;
// ⛓ fidelity WANDENEMYBODIES: `SEEDLING_WAND_SHOT_ENEMY_BODIES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_ENEMY_BODIES === '1') CONTACT_FIDELITY.wandShotEnemyBodies = true;
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_ENEMY_BODIES === '0') CONTACT_FIDELITY.wandShotEnemyBodies = false;
if (globalThis.process?.env?.SEEDLING_FREEZE_FRAMES_STEP_RESPONDERS === '1') CONTACT_FIDELITY.freezeFramesStepResponders = true;
if (globalThis.process?.env?.SEEDLING_FREEZE_FRAMES_STEP_RESPONDERS === '0') CONTACT_FIDELITY.freezeFramesStepResponders = false;
if (globalThis.process?.env?.SEEDLING_PULSER_DEAD_FRAME_UPDATE === '1') CONTACT_FIDELITY.pulserDeadFrameUpdate = true;
if (globalThis.process?.env?.SEEDLING_PULSER_DEAD_FRAME_UPDATE === '0') CONTACT_FIDELITY.pulserDeadFrameUpdate = false;
if (globalThis.process?.env?.SEEDLING_BLOCK_PRESSES_FALL_ROCK_BUTTON_SAME_FRAME === '1') CONTACT_FIDELITY.blockPressesFallRockButtonSameFrame = true;
if (globalThis.process?.env?.SEEDLING_BLOCK_PRESSES_FALL_ROCK_BUTTON_SAME_FRAME === '0') CONTACT_FIDELITY.blockPressesFallRockButtonSameFrame = false;
// ⛓ fidelity WANDCHASERHIT: `SEEDLING_WAND_SHOT_CHASER_HIT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_CHASER_HIT === '1') CONTACT_FIDELITY.wandShotChaserHit = true;
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_CHASER_HIT === '0') CONTACT_FIDELITY.wandShotChaserHit = false;
// ⛓ fidelity WANDSWINGDRILL: `SEEDLING_ITEM_PRESS_HELD_BY_SLASH=0|1` and `SEEDLING_DRILL_SIGHT_LINE_GAME=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ITEM_PRESS_HELD_BY_SLASH === '1') CONTACT_FIDELITY.itemPressHeldBySlash = true;
if (globalThis.process?.env?.SEEDLING_ITEM_PRESS_HELD_BY_SLASH === '0') CONTACT_FIDELITY.itemPressHeldBySlash = false;
if (globalThis.process?.env?.SEEDLING_DRILL_SIGHT_LINE_GAME === '1') CONTACT_FIDELITY.drillSightLineGame = true;
if (globalThis.process?.env?.SEEDLING_DRILL_SIGHT_LINE_GAME === '0') CONTACT_FIDELITY.drillSightLineGame = false;
// ⛓ fidelity WANDKILL: `SEEDLING_WAND_SHOT_KILL=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_KILL === '1') CONTACT_FIDELITY.wandShotKill = true;
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_KILL === '0') CONTACT_FIDELITY.wandShotKill = false;
// ⛓ fidelity WANDKILLBLAST: `SEEDLING_WAND_KILL_BLAST_BODIES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WAND_KILL_BLAST_BODIES === '1') CONTACT_FIDELITY.wandKillBlastBodies = true;
if (globalThis.process?.env?.SEEDLING_WAND_KILL_BLAST_BODIES === '0') CONTACT_FIDELITY.wandKillBlastBodies = false;
// ⛓ fidelity WANDCHASERKILL: `SEEDLING_WAND_SHOT_CHASER_KILL=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_CHASER_KILL === '1') CONTACT_FIDELITY.wandShotChaserKill = true;
if (globalThis.process?.env?.SEEDLING_WAND_SHOT_CHASER_KILL === '0') CONTACT_FIDELITY.wandShotChaserKill = false;
// ⛓ fidelity CRUSHERJAM: `SEEDLING_CRUSHER_JAM_AWARE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_CRUSHER_JAM_AWARE === '1') CONTACT_FIDELITY.crusherJamAware = true;
if (globalThis.process?.env?.SEEDLING_CRUSHER_JAM_AWARE === '0') CONTACT_FIDELITY.crusherJamAware = false;
// ⛓ fidelity GRENADECOUNT: `SEEDLING_PLACED_GRENADE_LEAVES_COUNT=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PLACED_GRENADE_LEAVES_COUNT === '1') CONTACT_FIDELITY.placedGrenadeLeavesCount = true;
if (globalThis.process?.env?.SEEDLING_PLACED_GRENADE_LEAVES_COUNT === '0') CONTACT_FIDELITY.placedGrenadeLeavesCount = false;
// ⛓ fidelity CEILINGFALL: `SEEDLING_FALL_HOLDS_HIT_TIMER=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FALL_HOLDS_HIT_TIMER === '1') CONTACT_FIDELITY.fallHoldsHitTimer = true;
if (globalThis.process?.env?.SEEDLING_FALL_HOLDS_HIT_TIMER === '0') CONTACT_FIDELITY.fallHoldsHitTimer = false;
// ⛓ fidelity ROCKLEAVE: `SEEDLING_ROCK_LEFT_MID_BREAK=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ROCK_LEFT_MID_BREAK === '1') CONTACT_FIDELITY.rockLeftMidBreak = true;
if (globalThis.process?.env?.SEEDLING_ROCK_LEFT_MID_BREAK === '0') CONTACT_FIDELITY.rockLeftMidBreak = false;
// ⛓ fidelity TOTEMRESTART: `SEEDLING_TOTEM_WAKE_RESTART=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_TOTEM_WAKE_RESTART === '1') CONTACT_FIDELITY.totemWakeRestart = true;
if (globalThis.process?.env?.SEEDLING_TOTEM_WAKE_RESTART === '0') CONTACT_FIDELITY.totemWakeRestart = false;
// ⛓ fidelity PODTRAP D1: `SEEDLING_BLOCK_STOPS_ON_SAND_TRAP=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BLOCK_STOPS_ON_SAND_TRAP === '1') CONTACT_FIDELITY.blockStopsOnSandTrap = true;
if (globalThis.process?.env?.SEEDLING_BLOCK_STOPS_ON_SAND_TRAP === '0') CONTACT_FIDELITY.blockStopsOnSandTrap = false;
// ⛓ fidelity PODTRAP D2: `SEEDLING_POD_HOLDS_PLAYER=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_POD_HOLDS_PLAYER === '1') CONTACT_FIDELITY.podHoldsPlayer = true;
if (globalThis.process?.env?.SEEDLING_POD_HOLDS_PLAYER === '0') CONTACT_FIDELITY.podHoldsPlayer = false;
// ⛓ fidelity BLOCKENEMIES D1: `SEEDLING_BLOCK_STOPS_ON_OTHER_ENEMIES=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_BLOCK_STOPS_ON_OTHER_ENEMIES === '1') CONTACT_FIDELITY.blockStopsOnOtherEnemies = true;
if (globalThis.process?.env?.SEEDLING_BLOCK_STOPS_ON_OTHER_ENEMIES === '0') CONTACT_FIDELITY.blockStopsOnOtherEnemies = false;
// ⛓ fidelity BURNLEAVE: `SEEDLING_TREE_LEFT_MID_BURN=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_TREE_LEFT_MID_BURN === '1') CONTACT_FIDELITY.treeLeftMidBurn = true;
if (globalThis.process?.env?.SEEDLING_TREE_LEFT_MID_BURN === '0') CONTACT_FIDELITY.treeLeftMidBurn = false;
// ⛓ fidelity WANDLOCKS: `SEEDLING_LOCK_FLAGS_EARNED=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_LOCK_FLAGS_EARNED === '1') CONTACT_FIDELITY.lockFlagsEarned = true;
if (globalThis.process?.env?.SEEDLING_LOCK_FLAGS_EARNED === '0') CONTACT_FIDELITY.lockFlagsEarned = false;
// ⛓ fidelity FREEZEGAPS: `SEEDLING_ROCK_FALL_PLAYER_HIT_TIMER=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ROCK_FALL_PLAYER_HIT_TIMER === '1') CONTACT_FIDELITY.rockFallPlayerHitTimer = true;
if (globalThis.process?.env?.SEEDLING_ROCK_FALL_PLAYER_HIT_TIMER === '0') CONTACT_FIDELITY.rockFallPlayerHitTimer = false;
// ⛓ fidelity FREEZEGAPS: `SEEDLING_PICKUP_SPAN_DRILL_ICE_TURRET=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PICKUP_SPAN_DRILL_ICE_TURRET === '1') CONTACT_FIDELITY.pickupSpanDrillIceTurret = true;
if (globalThis.process?.env?.SEEDLING_PICKUP_SPAN_DRILL_ICE_TURRET === '0') CONTACT_FIDELITY.pickupSpanDrillIceTurret = false;
// ⛓ fidelity FREEZEGAPS: `SEEDLING_PICKUP_TEXT_CLOCK=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PICKUP_TEXT_CLOCK === '1') CONTACT_FIDELITY.pickupTextClock = true;
if (globalThis.process?.env?.SEEDLING_PICKUP_TEXT_CLOCK === '0') CONTACT_FIDELITY.pickupTextClock = false;
// ⛓ fidelity LAVATONGUE: `SEEDLING_LAVA_TRAP_TONGUE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_LAVA_TRAP_TONGUE === '1') CONTACT_FIDELITY.lavaTrapTongue = true;
if (globalThis.process?.env?.SEEDLING_LAVA_TRAP_TONGUE === '0') CONTACT_FIDELITY.lavaTrapTongue = false;
// ⛓ fidelity FREEZETIMERS: `SEEDLING_PICKUP_TEXTLESS_HIT_TIMER`, `SEEDLING_FREEZE_ICE_TIMER`, `SEEDLING_FREEZE_SWORD_WINDOW` = 0|1, likewise.
if (globalThis.process?.env?.SEEDLING_PICKUP_TEXTLESS_HIT_TIMER === '1') CONTACT_FIDELITY.pickupTextlessHitTimer = true;
if (globalThis.process?.env?.SEEDLING_PICKUP_TEXTLESS_HIT_TIMER === '0') CONTACT_FIDELITY.pickupTextlessHitTimer = false;
if (globalThis.process?.env?.SEEDLING_FREEZE_ICE_TIMER === '1') CONTACT_FIDELITY.freezeIceTimer = true;
if (globalThis.process?.env?.SEEDLING_FREEZE_ICE_TIMER === '0') CONTACT_FIDELITY.freezeIceTimer = false;
if (globalThis.process?.env?.SEEDLING_FREEZE_SWORD_WINDOW === '1') CONTACT_FIDELITY.freezeSwordWindow = true;
if (globalThis.process?.env?.SEEDLING_FREEZE_SWORD_WINDOW === '0') CONTACT_FIDELITY.freezeSwordWindow = false;
// ⛓ fidelity ARROWLAG: `SEEDLING_ARROW_TRAP_BLOCK_LAG=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_ARROW_TRAP_BLOCK_LAG === '1') CONTACT_FIDELITY.arrowTrapBlockLag = true;
if (globalThis.process?.env?.SEEDLING_ARROW_TRAP_BLOCK_LAG === '0') CONTACT_FIDELITY.arrowTrapBlockLag = false;
// ⛓ fidelity FIREWAND: `SEEDLING_FIRE_WAND_USE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_FIRE_WAND_USE === '1') CONTACT_FIDELITY.fireWandUse = true;
if (globalThis.process?.env?.SEEDLING_FIRE_WAND_USE === '0') CONTACT_FIDELITY.fireWandUse = false;
// ⛓ fidelity PLAINWEAPONS: `SEEDLING_PLAIN_FIRE_PUSH`, `SEEDLING_PLAIN_WEAPON_FREEZE`, `SEEDLING_PLAIN_WEAPON_ROOM_END` `=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PLAIN_FIRE_PUSH === '1') CONTACT_FIDELITY.plainFirePush = true;
if (globalThis.process?.env?.SEEDLING_PLAIN_FIRE_PUSH === '0') CONTACT_FIDELITY.plainFirePush = false;
if (globalThis.process?.env?.SEEDLING_PLAIN_WEAPON_FREEZE === '1') CONTACT_FIDELITY.plainWeaponFreeze = true;
if (globalThis.process?.env?.SEEDLING_PLAIN_WEAPON_FREEZE === '0') CONTACT_FIDELITY.plainWeaponFreeze = false;
if (globalThis.process?.env?.SEEDLING_PLAIN_WEAPON_ROOM_END === '1') CONTACT_FIDELITY.plainWeaponRoomEnd = true;
if (globalThis.process?.env?.SEEDLING_PLAIN_WEAPON_ROOM_END === '0') CONTACT_FIDELITY.plainWeaponRoomEnd = false;
// ⛓ fidelity PICKUPTOUCH: `SEEDLING_PICKUP_TOUCH_RELEASE=0|1`, likewise.
if (globalThis.process?.env?.SEEDLING_PICKUP_TOUCH_RELEASE === '1') CONTACT_FIDELITY.pickupTouchRelease = true;
if (globalThis.process?.env?.SEEDLING_PICKUP_TOUCH_RELEASE === '0') CONTACT_FIDELITY.pickupTouchRelease = false;

/** Run `fn` with some switches set, then restore them (also on a throw; after the promise, for an async `fn`). */
export function withContactFidelity(over, fn) {
    const before = { ...CONTACT_FIDELITY };
    for (const [k, v] of Object.entries(over)) {
        if (!CONTACT_FIDELITY_KEYS.includes(k)) throw new Error(`withContactFidelity: unknown switch "${k}"`);
        CONTACT_FIDELITY[k] = v === true;
    }
    let out;
    try {
        out = fn();
    } catch (e) {
        Object.assign(CONTACT_FIDELITY, before);
        throw e;
    }
    if (out && typeof out.then === 'function') return out.finally(() => Object.assign(CONTACT_FIDELITY, before));
    Object.assign(CONTACT_FIDELITY, before);
    return out;
}
