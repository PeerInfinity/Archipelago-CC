/**
 * ⛓⛓ rules-k-pursuit-speed — RULE K WITH TERM (b), WIRED: A CHASER GUARDS A CROSSING ONLY IF IT OUTRUNS THE PLAYER.
 * ⚖ the maintainer 2026-11-18 (direct): "Wire (b) after T". Seedling's AP logic must match the game and never expects the player
 * to take a hit (⚖ the maintainer). Rule K as first built (rules-chaser-arrival-killarm, `de4b4d08db`) charged a crossing a kill arm
 * wherever a chasing body's leash cut it, and over-charged 12 GAME YES rows; the report slice rules-k-chaser-narrowing
 * measured term (b), the pursuit speed, exact from the source. This file is K's pure half (K only: rule T is
 * `seedlingTrapTongueGuard.js`) with (b) as a filter that only REMOVES bodies from K's cut.
 *
 * WHERE THE CHARGE LANDS: in the derivation INPUT, the analyzer grid (the derived-rule table overwrites a composed-only fix,
 * `seedlingDerivedRuleTable.js`). A cut cell becomes a GATED cell whose occupancy condition is the arm (the kill-lock shape,
 * `maze.md` § room-clear lock): the analyzer splits the room at it and prices the crossing; a route that can avoid it keeps
 * its price. ⛔ Not an `enter` gate on an open cell (`regionAtlasAnalyzer.findComponents` floods every `open` cell).
 *
 * ── RULE K: a chaser's leash cut costs its kill arm ─────────────────────────────────────────────────────────────────
 * A body is a K candidate when (the Fire guard's terms, `seedlingFireChaserGuard.js`, reused):
 *   - it is faster than `Player.as:73` `dMS` on the terrain of its own flood (`guardClassOf.speedOn`; the nominal screen);
 *   - it homes (`HOMING_AGGRO`) with a leash (`runRange`, `Bob.as:58` `d <= runRange`);
 *   - its body HITS ON CONTACT (`chasers.CHASERS[tag].contactHits !== false`; the Flyer's `hitPlayer` is empty, `Flyer.as:83-85`).
 * Its LEASH ZONE: the player cells (not `HP.BLOCKING`) whose nearest point is within `runRange` of the body's spawn centre
 * AND within contact of its own flood (`FCG.bodyRegion`, its lethal tiles excluded; in it or 4-adjacent to it).
 * Its CUT: the zone's cells 4-adjacent to a player cell OUTSIDE the zone that the body can still follow the player to.
 * An arrival landing, a door and a LavaTrap's own tile are never charged (`exempt`).
 *
 * ── TERM (b): PURSUIT SPEED (the filter; it only removes a body) ──────────────────────────────────────────────────────
 * A K candidate is kept iff, on SOME tile type of its own flood, its pursuit speed is GREATER than the player's on that
 * tile. Both speeds are MEASURED off the repo's AS3 ports by stepping them on an open plane (`measurePlayer`,
 * `measureChaser`, `measureHopper`), never typed:
 *   - the player: `playerPhysicsV1.step` (`Player.as:73` dMS, `:1515-1555` input adds `accel` while `v < moveSpeed`,
 *     `Mobile.as:73-84` friction) → walk ≈ 1.1746 px/tick per axis (the saw-tooth averages above dMS 0.8); on a swim tile
 *     (`Player.as:544-548` `moveSpeeds[17]` + `WATER_FRICTION`) ≈ 0.45;
 *   - a chaser: `chasers.chaserStep` (`Bob.as:57-75`, `LavaRunner.as:17-18,84-93`, `Puncher.as:18,62-73`, net of friction),
 *     with the class's per-terrain speed (`speedByTerrain`) → lavarunner 1.25 walk / 0.75 swim, puncher 0.75;
 *   - a teleport-hopper (`aggro.kind === 'teleport-hop'`): `drill.stepDrill` + `stepDrillGraphic` (`Drill.as:27-28,85-110`:
 *     one tile per drill+undrill cycle at `FP_ELAPSED`) → 16 px / 15 ticks ≈ 1.0667;
 *   - a class with neither port keeps its census speed (`ENEMY_CLASSES[tag].speed`): it is never smaller than the measured
 *     one, the strict side.
 * Only the lavarunner qualifies on the delivered map (1.25 > 1.17 on floor, 0.75 > 0.45 in lava). (c) (the step-rule
 * follow) and the race are NOT wired (rules-k-chaser-narrowing § Model check: strict at the contact margin).
 *
 * ── EXEMPT ENTRY, (a) UNFOLLOWED ENTRY, (b) EXEMPT CHAINS (rules-k-exempt-fix; ⚖ the maintainer 2026-11-21 "Wire it") ─────────────
 * The cut above skips `exempt` cells (`if (exempt.has(i)) continue`), so a player who ENTERS a leash zone AT an exempt cell
 * (a landing inside the zone, a door, a LavaTrap's tile the reel drops the player on) crossed no cut: the report slice
 * rules-k-exempt-entry measured 34 such cells on 8 levels, 3 reaching an uncharged goal, all GAME NO (L74 (1,8) →
 * Darkshield 4/4, L77 (6,12) → L78 7/7, L80 (5,6) → the L71 door 4/4). Its Q5 rule, wired here, GENERAL (no level literal):
 *   - an exempt cell stays uncharged; the step OFF it into the leash is charged: every non-exempt zone cell 4-adjacent to an
 *     exempt zone cell joins the cut. Arrive-and-leave at the SAME doorway stays free (L77 (6,19): GAME YES 4/4), since the
 *     doorway's own exempt cells are never charged;
 *   - (a) the boundary test no longer asks that the outside cell be `followed`: a zone cell beside ANY player cell outside the
 *     zone is cut (entering from a cell the body cannot reach still puts the player in its leash). 0 cells on the delivered map;
 *   - (b) a 4-connected run of exempt zone cells is ONE doorway only when `doorwayOf` names one identity for all its cells
 *     (the producer: the neighbouring level's doorway its atlas exits connect to; a trap tile is its own). A run joining two
 *     doorways is a walk between them inside the leash: every exempt cell of it is charged (the strict side). The delivered
 *     map holds 7 runs, each a door and its own landing, one doorway on both sides: none is charged.
 * All three only ADD cut cells, so no row can loosen.
 *
 * ── THE LEASH FOLLOWS THE BODY (tile-weapon-effect (b′); ⚖ the maintainer 2026-12-11) ─────────────────────────────────
 * The zone above is centred on the SPAWN, but `Bob.as:59` measures `runRange` from where the body IS. A player who lands on
 * an exempt zone cell and steps straight OUT of the zone crossed no cut, and the body still chases. So the step off an exempt
 * zone cell onto a player cell OUTSIDE the zone is charged (`leashStep`) when that cell is a swim tile of the body's own flood
 * and the class survives and swims there (`speedByTerrain.swim` > 0, the tile not lethal to it): in lava the LavaRunner
 * outruns the swimmer. It only ADDS cut cells. On the delivered map it moves L74 r1c7 <-> r8c18 alone.
 *
 * ── THE ARM ───────────────────────────────────────────────────────────────────────────────────────────────────────────
 * The kill-lock census's own (`seedlingPlaythroughOverlay.KILL_LOCK_BODY_CLASSES` + `KILL_ARM_CONDITION`, the arms the
 * producer reads off kill-lock bodies). A class no kill-lock room holds takes the same arms when `ENEMY_CLASSES[tag].kill`
 * records that `Enemy.hit` kills it (`Enemy.as:147-158`). A class that removes itself (`self`) costs nothing; a class with
 * no derivable arm (or a counted corpse) is REFUSED by name. Not widened (T's per-trap arms are T's). Narrowed at K's guard
 * site only, by the weapon-effect table (`seedlingWeaponEffect.weaponArmOf`), and only for a class a GAME WITNESS holds: the
 * LavaRunner loses the Wand. K-b′'s bodies (Puncher, Jellyfish, …) keep the full arm: the game kills the L40 Puncher
 * hitless with the Ghost Spear and with the Wand, and the Jellyfish with the Wand on L54 (twice) and L98, where the table
 * says no (`seedlingWeaponEffect.WITNESS_COUNTEREXAMPLES`).
 *
 * ── COMPOSITION WITH T ────────────────────────────────────────────────────────────────────────────────────────────────
 * K is MEASURED on the grid before T (a T-gated cell would read as solid to a body's flood, `FCG.bodyRegion`) and STAMPED
 * AFTER T, onto T's grid, with T's own `stampOccupancy`: a cell already holding the arm or one of its disjuncts is left as it
 * is; a cell holding T's `Or(Dark Suit, …)` gains the arm beside it (the AND of the two). T is computed on the grid it was
 * computed on before K existed, so its arms and seal test do not move.
 *
 * ── ARM': THE PINCH TERM (tile-k-arm-prime; ⚖ the maintainer 2026-12-06 "Build + witness in parallel") ─────────────────────────
 * The arm above is the kill-lock census's disjunction, and the game passes every disjunct on a lane ONE body reaches. On a
 * lane TWO bodies reach within one i-frame window it does not: the report slices rules-k-wand-rows-witness and
 * rules-k-arms-witness (history repo, `CC/docs/cloud-reports/`) witnessed the Wand GAME NO on 14 of the 16 such rows, and
 * the Sword, the Ghost Spear and Shield x2 GAME YES on every one. The class reason, per arm (`ARM_DELIVERY`):
 *   - a landed hit makes ITS body harmless for `hitsTimerMax` ticks (`Enemy.as:24,155-156`, `hitPlayer` gated on
 *     `hitsTimer <= 0` at `:211-221`) — one delivery shields one body for one window;
 *   - the Sword slash and the Ghost Spear thrust hit every body in their rect on one press, at contact range, with no delay;
 *     Shield x2 bumps on every moving tick (`Player.as:1691-1709`): each protects at the moment of contact;
 *   - the Wand's shot stops on the first Enemy (`WandShot.as:70` `solids.push("Enemy")`, one `Enemy.hit` at `:116`) and is
 *     created 7 ticks after the press (`wandVerb.WAND_WINDOW.fireTick`, `Player.as:834` + the `sprWand` callback): ONE body
 *     per delivery, and LATE.
 * So an arm whose delivery is single-target AND delayed (`pinchLimited`) is dropped from a cut cell whose LANE is a PINCH:
 * at least 2 distinct guard bodies reach the lane within `hitsTimerMax` of a fresh stand. The reach is the production chaser
 * port's (`chasers.chaserStep` = `Bob.as:55-76`, `LavaRunner.as:17-18,84-93`), stood on by the producer (`reachOf`): the
 * player boots with no arm on a lane cell and holds still; the first guard body to touch it, and when, is that cell's reach.
 * The term is PER ROW (a sub-region crossing that charges the arm), as the witness defined it: the row's LANE (`laneOf`) is
 * its crossing tiles and its two sub-regions' tiles within `PINCH_LANE_RADIUS` of them. On a pinch row the arm inside the
 * row's rule becomes ARM' = the arm minus its pinch-limited disjuncts: Or(Shield x2, Sword, Ghost Spear, And(Wand, NotC2))
 * with NotC2 false. It is applied by the producer to the analyzer's rows (`applyChaserPinch`), not stamped on cells: a cell
 * term pools a cell's neighbourhood across every row through it, and moves rows no witness priced (tile-k-arm-prime's
 * measurement: 30 rows, 20 of them outside C2). ARM' only REMOVES a disjunct: no row can loosen. No level literal: the inputs
 * are `hitsTimerMax`, the arm table's delivery, the chaser port, the grid and the analyzer's crossings.
 *
 * Inputs: the class constants (`ENEMY_CLASSES`, `CHASERS`, `PROFILE`, the census's arm table), the ports, the patched
 * map's bodies, the grid. No level literal, no class-name list.
 */
import { CHASERS, chaserStep } from '../../frontend/modules/seedlingDemo/chasers.js';
import { ENEMY_CLASSES, ENEMY_IFRAMES, PUZZLEMENT_HAZARDS } from '../../frontend/modules/seedlingDemo/combat.js';
import { LAVA_CHAIN, TIME_PER_FRAME } from '../../frontend/modules/seedlingDemo/lavaChain.js';
import { IGNEOUS } from '../../frontend/modules/seedlingDemo/igneousLava.js';
import { WAND_WINDOW } from '../../frontend/modules/seedlingDemo/wandVerb.js';
import { newDrill, stepDrill, stepDrillGraphic } from '../../frontend/modules/seedlingDemo/drill.js';
import * as PP from '../../frontend/modules/seedlingDemo/playerPhysicsV1.js';
import { KILL_LOCK_BODY_CLASSES, KILL_ARM_CONDITION } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import { PLAYER_GUARD_PROFILE, guardClassOf, bodyRegion } from './seedlingFireChaserGuard.js';
import { stampOccupancy } from './seedlingTrapTongueGuard.js';
import { T, BLOCKING, TERRAIN_TILE, label, xy } from './seedlingHolderParking.js';
import { anyOf } from '../../frontend/modules/flashPanel/seedlingSemantics.js';
import { weaponArmOf } from './seedlingWeaponEffect.js';

const NO_ROCK = Object.freeze({ tiles: [] });
const DIRS4 = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0]]);

const neighbours = (i, width, height) => {
    const [x, y] = xy(i, width);
    const out = [];
    for (const [dx, dy] of DIRS4) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height) out.push(ny * width + nx);
    }
    return out;
};

/** The nearest a point of cell `i` (a T px square) comes to the pixel point `[cx, cy]`. */
export function cellPointDistance(i, [cx, cy], width) {
    const [x, y] = xy(i, width);
    const px = Math.max(x * T, Math.min(cx, (x + 1) * T));
    const py = Math.max(y * T, Math.min(cy, (y + 1) * T));
    return Math.hypot(px - cx, py - cy);
}

/** Does the class's body hit on contact? `CHASERS[tag].contactHits` (the Flyer's `false`); a class with no row keeps `Enemy.hitPlayer`. */
export const contactHitsOf = (tag) => CHASERS[tag]?.contactHits !== false;

// ── term (b): the speeds, measured off the ports ──────────────────────────────────────────────────────────────────────

/** The measurement window (ticks): long enough that the warm-up and every saw-tooth period average out. */
export const MEASURE = Object.freeze({ ticks: 600, warm: 60 });
/** The tile types the player SWIMS on (`Player.as:544-548`: `moveSpeeds[t]` with `WATER_FRICTION`). */
export const SWIM_TILES = Object.freeze([TERRAIN_TILE.water, TERRAIN_TILE.lava]);

/** The player's input terms on a tile type: walk (`dMS`, default friction) or swim (`moveSpeeds[t]`, water friction). */
export function playerTerrain(tileType) {
    return SWIM_TILES.includes(tileType)
        ? { moveSpeed: PP.MOVE_SPEEDS[tileType], friction: PP.WATER_FRICTION }
        : { moveSpeed: PP.WALK_SPEED, friction: PP.DEFAULT_FRICTION };
}

/** The player's steady px/tick along one axis, holding `right` on an open plane (`playerPhysicsV1.step`). */
export function measurePlayer({ moveSpeed, friction }, { ticks = MEASURE.ticks, warm = MEASURE.warm, step = PP.step } = {}) {
    let s = { x: 5e4, y: 5e4, vx: 0, vy: 0 };
    let x0 = 0;
    for (let t = 0; t < ticks; t += 1) {
        if (t === warm) x0 = s.x;
        s = { ...s, ...step(s, new Set(['right']), { world: { width: 1e5, height: 1e5 }, moveSpeed, friction }) };
    }
    return (s.x - x0) / (ticks - warm);
}

/** A chaser's steady px/tick along one axis, homing at a far player (`chasers.chaserStep`, its leash off). */
export function measureChaser(tag, moveSpeed, { ticks = MEASURE.ticks, warm = MEASURE.warm, stepFn = chaserStep } = {}) {
    let e = { x: 0, y: 0, v: { x: 0, y: 0 }, moveSpeed, runRange: 1e9 };
    let x0 = 0;
    for (let t = 0; t < ticks; t += 1) {
        if (t === warm) x0 = e.x;
        const r = stepFn(tag, e, { x: 1e7, y: 0 }, { onScreen: true });
        e = { ...e, x: r.x, y: r.y, v: r.v };
    }
    return (e.x - x0) / (ticks - warm);
}

/** A teleport-hopper's steady px/tick along one axis (`drill.stepDrill` + `stepDrillGraphic`, the player just ahead). */
export function measureHopper({ ticks = MEASURE.ticks, warm = MEASURE.warm } = {}) {
    let d = newDrill({ id: 0, x: 0, y: 0 });
    let x0 = 0;
    for (let t = 0; t < ticks; t += 1) {
        if (t === warm) x0 = d.x;
        const r = stepDrill(d, {
            frozen: false, onScreen: () => true, playerBox: null, player: { x: d.x + 30, y: d.y },
            lineBlocked: () => false, collides: () => false, hitPlayer: (x) => x,
        });
        d = stepDrillGraphic(r.d);
    }
    return (d.x - x0) / (ticks - warm);
}

const speedMemo = new Map();
const memo = (k, f) => {
    if (!speedMemo.has(k)) speedMemo.set(k, f());
    return speedMemo.get(k);
};

/** The player's pursuit-escape speed on a tile type (measured). */
export function playerSpeedOn(tileType) {
    const swim = SWIM_TILES.includes(tileType);
    return memo(`player:${swim ? tileType : 'walk'}`, () => measurePlayer(playerTerrain(tileType)));
}

/** A body's pursuit speed on a tile type (measured off its port; the census speed for a class with no port). */
export function bodySpeedOn(tag, tileType, { classes = ENEMY_CLASSES, chasers = CHASERS } = {}) {
    const row = classes[tag];
    const byT = chasers[tag]?.speedByTerrain;
    const swim = Boolean(byT && byT.swimTiles.includes(tileType));
    return memo(`${tag}:${swim ? 'swim' : 'walk'}`, () => {
        if (row?.aggro?.kind === 'teleport-hop') return measureHopper();
        if (chasers[tag]) return measureChaser(tag, byT ? (swim ? byT.swim : byT.walk) : row?.speed);
        return row?.speed ?? 0;
    });
}

/**
 * Term (b): the tile types of the body's flood on which it OUT-RUNS the player (strictly: equality cannot close on a
 * fleeing player, `Bob.as:61-66`). Empty → the body is dropped from K. `speedOf` / `playerOf` are injectable (unit rows).
 */
export function pursuitFaster(tag, terrainTypes, { speedOf = bodySpeedOn, playerOf = playerSpeedOn } = {}) {
    return terrainTypes.filter((t) => speedOf(tag, t) > playerOf(t));
}

// ── the arm ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A body's kill arm: `{arm, src}`, `{free: true}` (it removes itself), or `{refuse}` (none derivable). */
export function killArmOf(tag, { bodyClasses = KILL_LOCK_BODY_CLASSES, armCondition = KILL_ARM_CONDITION, enemyClasses = ENEMY_CLASSES } = {}) {
    const row = bodyClasses[tag];
    if (!row) {
        if (enemyClasses[tag]?.kill?.hits > 0) return { arm: armCondition, src: `ENEMY_CLASSES.${tag}.kill (Enemy.as:147-158)` };
        return { refuse: `${tag}: neither the kill-lock census (KILL_LOCK_BODY_CLASSES) nor ENEMY_CLASSES.kill derives a kill arm` };
    }
    if (row.self) return { free: true };
    if (row.corpse) return { refuse: `${tag}: its corpse stays counted (${row.cite}); a kill arm alone does not clear it` };
    return { arm: armCondition, src: `KILL_LOCK_BODY_CLASSES.${tag} (${row.cite}) + KILL_ARM_CONDITION` };
}

// ── ARM': the pinch term ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * How each kill-arm flag (`KILL_ARM_ITEMS`) delivers its hit: `delay` = ticks from the press to the first tick the hit can
 * land; `bodies` = how many bodies one delivery hits (`'all'` = every body in its rect). A flag missing here is REFUSED
 * (`pinchArmOf`), so a new arm is classified before it is priced.
 */
export const ARM_DELIVERY = Object.freeze({
    hasSword: Object.freeze({ delay: 0, bodies: 'all', cite: 'Player.as:899-952 (the slash rect is tested every tick it plays; genericHit on every body in it)' }),
    hasSpear: Object.freeze({ delay: 0, bodies: 'all', cite: 'Player.as:954-991 (the thrust line, every 2nd tick; genericHit on every body on it)' }),
    hasWand: Object.freeze({
        delay: WAND_WINDOW.fireTick, bodies: 1,
        cite: 'WandShot.as:70 (`solids.push("Enemy")`: the shot stops on the first Enemy) + :116 (one Enemy.hit); the shot is '
            + 'created on the `sprWand` callback, `wandVerb.WAND_WINDOW.fireTick` ticks after the press (Player.as:834)',
    }),
    // rules-no-wand-kills (PROTOTYPE): the fused Wand fires the same `WandShot` class on the same callback (variant B).
    hasFireWand: Object.freeze({
        delay: WAND_WINDOW.fireTick, bodies: 1,
        cite: 'WandShot.as:57,70,116 (the fused shot: the same class, damage 1; it too stops on the first Enemy) + Player.as:834',
    }),
    hasDarkShield: Object.freeze({ delay: 0, bodies: 1, cite: 'Player.as:1691-1709 (`shieldBump` on every moving tick, at contact)' }),
});

/** An arm that delivers ONE body per use, LATE: two bodies inside one i-frame window beat it. */
export const pinchLimited = (d) => d.delay > 0 && d.bodies === 1;

/** The window one landed hit shields its body for (`Enemy.hitsTimerMax`, `Enemy.as:24`). */
export const PINCH_WINDOW = ENEMY_IFRAMES;

/**
 * A cut cell's lane: the cell and the player cells within this Chebyshev distance (the classifier of
 * rules-k-wand-rows-witness: a crossing's tiles and the tiles within 2 cells of them).
 */
export const PINCH_LANE_RADIUS = 2;

/** Tiles a stand cannot be held on: lava, and the igneous tile that crumbles into it (`IGNEOUS`). */
export const STAND_UNSAFE_TILES = Object.freeze([TERRAIN_TILE.lava, IGNEOUS.type]);

/**
 * ARM' on a pinch cell: `arm` (a `{any: [{flag}…]}` or one `{flag}`) minus its pinch-limited disjuncts. Refuses a flag
 * `ARM_DELIVERY` does not classify, and an arm left empty.
 */
export function pinchArmOf(arm, { delivery = ARM_DELIVERY } = {}) {
    const flags = arm.any ? arm.any : [arm];
    for (const f of flags) {
        if (!f.flag || !delivery[f.flag]) throw new Error(`rule K pinch: arm disjunct ${JSON.stringify(f)} has no ARM_DELIVERY row`);
    }
    const kept = flags.filter((f) => !pinchLimited(delivery[f.flag]));
    if (kept.length === 0) throw new Error(`rule K pinch: ${JSON.stringify(arm)} has no disjunct left on a pinch`);
    if (kept.length === flags.length) return arm;
    return kept.length === 1 ? kept[0] : { any: kept };
}

/**
 * A row's LANE (`laneOf`): its crossing tiles, and the tiles of its two sub-regions within `PINCH_LANE_RADIUS` (Chebyshev)
 * of one, that a player can stand on (`STAND_UNSAFE_TILES` and blocking cells left out). `crossing` = `[[x, y]…]`,
 * `around` = the two sub-regions' tiles; `standable(x, y)` the producer's grid test.
 */
export function laneOf(crossing, around, standable, { radius = PINCH_LANE_RADIUS } = {}) {
    const key = ([x, y]) => `${x},${y}`;
    const seen = new Set();
    const lane = [];
    const near = ([x, y]) => crossing.some(([u, v]) => Math.max(Math.abs(u - x), Math.abs(v - y)) <= radius);
    for (const t of [...crossing, ...around.filter(near)]) {
        if (seen.has(key(t)) || !standable(t[0], t[1])) continue;
        seen.add(key(t));
        lane.push(t);
    }
    return lane;
}

/**
 * NotC2 for one row: `reachOf([x, y])` = the first guard body to touch a player standing there with no arm, `{body, tick}`,
 * or null (the producer's stand on the production chaser port). The row is a PINCH (C2) when at least 2 distinct bodies
 * reach its lane within `window` ticks. Returns `{pinch, reach: [{body, tick, at}]}` (the reaching stands, for the record).
 */
export function pinchOfLane(lane, reachOf, { window = PINCH_WINDOW } = {}) {
    const reach = [];
    for (const t of lane) {
        const r = reachOf(t);
        if (r && r.tick <= window) reach.push({ body: r.body, tick: r.tick, at: t });
    }
    return { pinch: new Set(reach.map((r) => r.body)).size >= 2, reach };
}

// ── The lure walk's bounds and the room's clock phases (K-b′; the same definitions as tile-k-dstar-loosen r3) ───────────

/** The naked walk's bounds (the witness's `exposure.mjs`): at most `perCell` ticks toward each lane cell centre, `maxTicks`
 * in all; a cell centre is reached within `tol` px on both axes; the damage-on run stops `afterContact` ticks after its first
 * chaser hit. */
export const NAKED_WALK = Object.freeze({ maxTicks: 900, perCell: 120, tol: 0.75, afterContact: 240 });

const condHolds = (c, flags) => (c.flag ? !!flags[c.flag] : c.any ? c.any.some((x) => condHolds(x, flags))
    : c.all ? c.all.every((x) => condHolds(x, flags)) : false);

/** The cells a holder of `flags` may enter: open, directional, and gated cells whose every condition `flags` meets. */
export function walkableCells(grid, flags) {
    const ok = new Set();
    const ox = grid.origin?.x ?? 0, oy = grid.origin?.y ?? 0;
    for (let i = 0; i < grid.cells.length; i += 1) {
        const c = grid.cells[i];
        if (c.kind === 'open' || c.kind === 'directional' || (c.kind === 'gated' && c.conditions.every((x) => condHolds(x, flags)))) {
            ok.add(`${(i % grid.width) + ox},${Math.floor(i / grid.width) + oy}`);
        }
    }
    return ok;
}

/** The first 4-neighbour BFS path (`'x,y'` keys, neighbours tried E, W, S, N) from `from` to any of `goals` over `ok`. */
export function lanePath(ok, from, goals) {
    const G = new Set(goals);
    const prev = new Map([[from, null]]);
    const q = [from];
    let hit = null;
    while (q.length) {
        const c = q.shift();
        if (G.has(c)) { hit = c; break; }
        const [x, y] = c.split(',').map(Number);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const n = `${x + dx},${y + dy}`;
            if (ok.has(n) && !prev.has(n)) { prev.set(n, c); q.push(n); }
        }
    }
    if (!hit) return null;
    const p = [];
    for (let c = hit; c; c = prev.get(c)) p.unshift(c);
    return p;
}

/** Every tile ANY way of a crossing crosses (its Pareto ways, its manual ways and its first way), sorted (y, x): the term reads
 * all of them, so the order the analyzer lists the ways in cannot move a verdict. */
export function crossingTilesAllWays(cr) {
    const seen = new Map();
    for (const t of [...(cr?.tiles ?? []), ...(cr?.conditionSets ?? []).flatMap((w) => w.tiles ?? []),
        ...(cr?.manualWays ?? []).flatMap((w) => w.tiles ?? [])]) seen.set(`${t[0]},${t[1]}`, [t[0], t[1]]);
    return [...seen.values()].sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));
}

/**
 * The naked walk's ARRIVALS for one direction `from → to` of a row: where a player can be when the row starts. `entries` =
 * `[{why, c: 'x,y'}]`: the source's door landings, its item-location tiles, and its tiles 4-adjacent to another crossing's
 * tiles (arrival from that neighbour; arrival from the row's own destination `to` is not a start). Each entry boots on its
 * tile when a holder can stand there, else on the nearest (Manhattan) source tile a holder can stand on. With no entry, the
 * source's first three standable tiles. Returns `[[cell, why]…]`, one per distinct cell.
 */
export function nakedArrivals({ src, entries, ok, to }) {
    const srcOk = src.map(([x, y]) => `${x},${y}`).filter((c) => ok.has(c));
    const standOn = (c) => {
        if (srcOk.includes(c)) return c;
        const [x, y] = c.split(',').map(Number);
        const d = (z) => { const [u, v] = z.split(',').map(Number); return Math.abs(u - x) + Math.abs(v - y); };
        return [...srcOk].sort((p, q) => d(p) - d(q))[0];
    };
    const out = new Map();
    for (const e of entries) {
        if (e.why === `from ${to}`) continue;
        const c = standOn(e.c);
        if (c && !out.has(c)) out.set(c, e.why);
    }
    if (out.size === 0) return srcOk.slice(0, 3).map((c) => [c, 'source tile']);
    return [...out.entries()];
}

/** One naked walk's score: the closest a live chaser came before arrival, px; 0 for a walk that never arrives, is refused by
 * the model, or takes a hit from ANY source. */
export const nakedWalkScore = (w) => (!w || w.error || w.refused || w.tEnd === null || w.tEnd === undefined || (w.hits ?? 0) > 0
    ? 0 : w.minD);

/** D* of a row: per direction the BEST arrival's score, and the WORSE direction. `dirs` = `[[walk…]…]`, one list per direction. */
export const dStarOf = (dirs) => (dirs.length === 0 ? 0 : Math.min(...dirs.map((ws) => Math.max(0, ...ws.map(nakedWalkScore)))));

/**
 * ⛓ tile-base-walls: may D* drop the arm of a row at all? NEVER on a row that still asks for the Dark Suit once the arm is
 * dropped (`suit`): no suit row can be loosened by D*, however clean its walk. ⚖ the maintainer 2026-12-10: "A human player
 * isn't expected to get through L72 hitless without a weapon, even if they have the dark suit."; ⚖ 2026-12-15 "Include the
 * guard (Recommended)". A suit ALTERNATIVE to the arm (`Or(Dark Suit, ARM)`) walks naked, so it is not a suit row.
 */
export const dstarMayLoosen = ({ suit }) => !suit;

/** The lane's cells are those a holder of K's arm may enter (the cut under test is crossed): the arm's own flags. */
export const DSTAR_LANE_FLAGS = Object.freeze((KILL_ARM_CONDITION.any ?? [KILL_ARM_CONDITION]).map((c) => c.flag));
/** The Dark Suit: walked with when the row's rule asks for it (`And(Dark Suit, ARM)`). */
export const DSTAR_SUIT_FLAG = 'hasDarkSuit';

/**
 * The CONTACT GAP of a guard class: the largest centre-to-centre distance, along one axis, at which its box still touches the
 * player's (FlashPunk `setHitbox(w, h, originX, originY)`: the box spans x−originX … x−originX+w). The player's box is
 * `normalHitbox = new Rectangle(2, 2, 4, 5)` (`Player.as:295`, set at `:432`; `playerPhysicsV1.HITBOX`): x−2 … x+2,
 * y−2 … y+3. The LavaRunner's is `setHitbox(12, 12, 6, 6)` (`LavaRunner.as:36`; `ENEMY_CLASSES.lavarunner.hitbox`): ±6.
 * The four gaps: guard right of the player (4−2)+6 = 8, left 2+(12−6) = 8, below (5−2)+6 = 9, above 2+(12−6) = 8; the
 * max-axis contact is 9 px. Refuses a class with no hitbox.
 */
export function contactGapOf(tag, { classes = ENEMY_CLASSES, player = PP.HITBOX } = {}) {
    const g = classes[tag]?.hitbox;
    if (!g) throw new Error(`rule K D*: ${tag} has no ENEMY_CLASSES hitbox; its contact gap is not derivable`);
    return Math.max(
        (player.width - player.originX) + g.ox,
        player.originX + (g.w - g.ox),
        (player.height - player.originY) + g.oy,
        player.originY + (g.h - g.oy),
    );
}

/**
 * θ for a level's guards: the largest max-axis contact gap among them (`contactGapOf`) plus one tile (`T`, 16 px: a naked
 * walk boots on a tile and steers through tile centres, so a real arrival may stand anywhere in a tile of the one walked).
 * For LavaRunners: 9 + 16 = 25 px (⚖ the maintainer 2026-12-07 "A: clock-robust, 18 rows", threshold 25 px).
 */
export const dstarThetaFor = (tags) => T + Math.max(...tags.map((t) => contactGapOf(t)));

/**
 * The CLOCK the naked walk is swept over. A scheduled hazard fires on `Game.worldFrame` of the world clock, so where one is
 * in the room the walk's outcome depends on the boot clock's phase. LavaChain: `if (!Game.worldFrame(Main.FPS, loops))`
 * (`Puzzlements/LavaChain.as:53`, `loops = 2` at `:25`), `worldFrame` = `int((time % (timePerFrame * loops)) / …)`
 * (`Game.as:1962-1965`, `timePerFrame = 45` at `:488`): period `TIME_PER_FRAME × LAVA_CHAIN.loops` (lavaChain.js).
 * A scheduled class without a known period here is REFUSED by name.
 */
export const SCHEDULE_PERIOD = Object.freeze({ LavaChain: TIME_PER_FRAME * LAVA_CHAIN.loops });

/** The clock phases to sweep for a level: `[base]` when its room holds no entity on the world clock
 * (`combat.PUZZLEMENT_HAZARDS` rows with `timing: 'worldFrame'`; a `self`-timed class counts from its own spawn, so the boot
 * clock cannot move it), else `base … base + period − 1` (the lcm of the present classes' periods). Not `entityBlocks.js`:
 * that table is read by nothing but its own test. */
export function dstarClocksFor(entities, base, { hazards = PUZZLEMENT_HAZARDS, periods = SCHEDULE_PERIOD } = {}) {
    const sched = new Map(Object.entries(hazards).filter(([, h]) => h.timing === 'worldFrame').map(([tag, h]) => [tag, h.as3]));
    const present = [...new Set(entities.map((e) => e.type).filter((t) => sched.has(t)))].map((t) => sched.get(t));
    if (present.length === 0) return [base];
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    let period = 1;
    for (const as3 of present) {
        const p = periods[as3];
        if (!p) throw new Error(`rule K D*: scheduled class ${as3} has no SCHEDULE_PERIOD row; its clock phases are not derivable`);
        period = (period * p) / gcd(period, p);
    }
    return Array.from({ length: period }, (_, k) => base + k);
}

// ── K's cut, with (b) ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The default `doorwayOf`: every exempt cell names one doorway, so no exempt run is ever a chain of two. */
export const ONE_DOORWAY = () => ['doorway'];

/**
 * One body's verdict on a grid: K's terms, (b), its leash zone and its cut. `centre` is its spawn centre
 * (`ENEMY_CLASSES[tag].ctor`, read by the caller); `exempt` = cell indices never charged (landings, doors, trap tiles).
 * `pursuit` = term (b)'s `pursuitFaster` (injectable for the unit rows' mutations). `doorwayOf(i)` = the doorway
 * identities of exempt cell `i` (the producer: the neighbouring doorway its atlas exits connect to, a trap tile its own);
 * the default names one doorway for every cell. Returned beside `cut`: `unfollowed`, `exemptStep`, `chainCut` (the cells
 * each rules-k-exempt-fix term added) and `leashStep` (the followed leash's); all are in `cut`.
 */
export function chaserGuardCells(body, {
    grid, tileTypes, centre, exempt = new Set(), profile = PLAYER_GUARD_PROFILE, classOf = guardClassOf, contactOf = contactHitsOf,
    pursuit = pursuitFaster, doorwayOf = ONE_DOORWAY,
}) {
    const parts = { unfollowed: new Set(), exemptStep: new Set(), chainCut: new Set(), leashStep: new Set() };
    const cls = classOf(body.tag);
    const { width, height, cells } = grid;
    const candidate = cls.homing && cls.runRange > 0 && contactOf(body.tag);
    const { region } = candidate ? bodyRegion(body, cls, NO_ROCK, grid, tileTypes) : { region: new Set() };
    const terrainTypes = [...new Set([...region].map((i) => tileTypes.get(i) ?? null))];
    const nominal = region.size ? Math.max(...terrainTypes.map((t) => cls.speedOn(t))) : 0;
    const faster = candidate && region.size ? pursuit(body.tag, terrainTypes) : [];
    const terms = {
        nominal: nominal > profile.walkSpeed, c: cls.homing && cls.runRange > 0, contact: contactOf(body.tag), b: faster.length > 0,
    };
    const guards = terms.nominal && terms.c && terms.contact && terms.b;
    const zone = new Set();
    const cut = new Set();
    if (terms.nominal && terms.c && terms.contact) {
        const player = (i) => !BLOCKING.has(cells[i].kind);
        const followed = (i) => region.has(i) || neighbours(i, width, height).some((n) => region.has(n));
        for (let i = 0; i < cells.length; i += 1) {
            if (player(i) && cellPointDistance(i, centre, width) <= cls.runRange && followed(i)) zone.add(i);
        }
        // The boundary: a zone cell beside a player cell OUTSIDE the zone. Term (a) of rules-k-exempt-fix: the outside cell
        // need not be `followed` (the player enters from it all the same; the body follows once the player is in the zone).
        // `unfollowed` records the cells only that widening adds (0 on the delivered map, the census).
        const unfollowed = new Set();
        for (const i of zone) {
            if (exempt.has(i)) continue;
            const out = neighbours(i, width, height).filter((n) => !zone.has(n) && player(n));
            if (out.some(followed)) cut.add(i);
            else if (out.length) { cut.add(i); unfollowed.add(i); }
        }
        // EXEMPT ENTRY (rules-k-exempt-fix): the step OFF an exempt zone cell into the leash is a crossing. Every non-exempt
        // zone cell 4-adjacent to an exempt zone cell joins the cut; the exempt cell itself stays uncharged.
        const exemptStep = new Set();
        for (const i of zone) {
            if (!exempt.has(i)) continue;
            for (const n of neighbours(i, width, height)) {
                if (zone.has(n) && !exempt.has(n) && player(n) && !cut.has(n)) { cut.add(n); exemptStep.add(n); }
            }
        }
        // EXEMPT CHAINS (term (b) of rules-k-exempt-fix): a 4-connected run of exempt zone cells is ONE doorway only when
        // every cell names the same doorway (`doorwayOf`). A run that joins two doorways is a walk from one to the other
        // inside the leash, not an arrive-and-leave: every exempt cell of it is charged (the strict side).
        const chainCut = new Set();
        const inRun = new Set();
        for (const s of zone) {
            if (!exempt.has(s) || inRun.has(s)) continue;
            const run = [s];
            inRun.add(s);
            for (let k = 0; k < run.length; k += 1) {
                for (const n of neighbours(run[k], width, height)) {
                    if (zone.has(n) && exempt.has(n) && !inRun.has(n)) { inRun.add(n); run.push(n); }
                }
            }
            if (run.length > 1 && new Set(run.flatMap((i) => doorwayOf(i))).size > 1) {
                for (const i of run) { cut.add(i); chainCut.add(i); }
            }
        }
        // THE LEASH FOLLOWS THE BODY (header): off an exempt zone cell, straight out of the zone, into lava the body swims.
        const leashStep = new Set();
        const swims = (i) => SWIM_TILES.includes(tileTypes.get(i)) && region.has(i) && !cls.lethalTiles.has(tileTypes.get(i))
            && (CHASERS[body.tag]?.speedByTerrain?.swim ?? 0) > 0;
        for (const i of zone) {
            if (!exempt.has(i)) continue;
            for (const n of neighbours(i, width, height)) {
                if (!zone.has(n) && !exempt.has(n) && player(n) && !cut.has(n) && swims(n)) { cut.add(n); leashStep.add(n); }
            }
        }
        Object.assign(parts, { unfollowed, exemptStep, chainCut, leashStep });
    }
    return {
        body: label(body), tag: body.tag, centre, nominal, walkSpeed: profile.walkSpeed, runRange: cls.runRange,
        aggroKind: cls.aggroKind, terrainTypes, faster, terms, guards, zone, cut, ...parts,
        // K's cut (unfiltered) and (b)'s: (b) only removes.
        kCut: cut, bCut: guards ? cut : new Set(),
    };
}

/**
 * K with (b) over one level's grid (T already stamped on it). `room` = `{grid, tileTypes, bodies, centreOf(body), exempt,
 * doorwayOf}`.
 * Returns the stamped grid, the guarding bodies (`guards`), the K candidates (b) dropped (`dropped`) and refusals.
 */
export function stampChaserGuards(room, { armOf = killArmOf, ...opts } = {}) {
    // `grid` is the grid K MEASURES (the bodies' floods, the zones, the cuts): the one before T's gates, which a body's
    // flood would read as solid (`bodyRegion`: a conditioned non-terrain cell). `onto` (default `grid`) is the grid the arm is
    // STAMPED on: T's, so a T cell gains the arm beside T's gate.
    const { grid, onto = grid, tileTypes, bodies, centreOf, exempt = new Set(), doorwayOf = ONE_DOORWAY } = room;
    const { width } = grid;
    const cellsOf = (set) => [...set].sort((a, b) => a - b).map((i) => xy(i, width));
    const guards = [];
    const dropped = [];
    const refused = [];
    const armCells = new Map();
    const guardArmOf = weaponArmOf(armOf); // K's guard site only: K-b′ below keeps `armOf`
    for (const body of bodies) {
        const v = chaserGuardCells(body, { grid, tileTypes, centre: centreOf(body), exempt, doorwayOf, ...opts });
        if (v.kCut.size && !v.guards) {
            dropped.push({ body: v.body, terrainTypes: v.terrainTypes, kCut: v.kCut.size, why: 'term (b): outrun on no tile of its flood' });
        }
        if (!v.guards || v.cut.size === 0) continue;
        const arm = guardArmOf(body.tag);
        if (arm.refuse) { refused.push(`${v.body}: ${arm.refuse}`); continue; }
        if (arm.free) continue;
        const k = JSON.stringify(arm.arm);
        if (!armCells.has(k)) armCells.set(k, { arm: arm.arm, cells: new Set() });
        for (const i of v.cut) armCells.get(k).cells.add(i);
        guards.push({
            body: v.body, faster: v.faster, runRange: v.runRange, zone: v.zone.size, cut: cellsOf(v.cut), arm: arm.arm, armSrc: arm.src,
            ...(v.leashStep.size ? { leashStep: cellsOf(v.leashStep) } : {}),
        });
    }
    let out = onto;
    for (const { arm, cells } of armCells.values()) out = stampOccupancy(out, cells, arm);
    const charged = new Set([...armCells.values()].flatMap(({ cells }) => [...cells]));
    // K-b′ (tile-k-bprime-lure): the bodies K kept no cut for, when the caller supplies the engine's lures.
    const pinned = room.standLure && room.movingLure
        ? stampBottlenecks(room, out, new Set(guards.map((g) => g.body)), { armOf })
        : { cells: out, bottlenecks: [] };
    return { grid: pinned.cells, guards, dropped, refused, charged: cellsOf(charged), bottlenecks: pinned.bottlenecks };
}

// ── K-b′: THE PIN TERM, A MOVING LURE (tile-k-bprime-lure; ⚖ the maintainer 2026-12-07 "Build the moving lure") ─────────────────
// A contact homer K keeps no cut for (it is not faster than the player, so (b) drops it) still GATES a passage when it
// SPAWNS on a cut vertex of the player's no-key graph (the `open`, unconditioned cells) and the player cannot get past it.
// The witness rules-l40-pinned-witness (history repo, `CC/docs/cloud-reports/`) played L40's four such bodies on the game
// (138 pages, model = game on every one) and found that a STANDING lure (the prototype P2: the player stands on a cell and
// waits) over-tightens: it gives a body that must WALK to the cut vertex the time to get there, and it ignores the Shield ×1
// shove (`Player.as:1691-1705`: `shieldBump` → `Enemy.knockback(shieldForce 5)` on every moving tick), which clears a lone
// Bob off a one-tile path. The term here keeps P2's census (the resting cut cells and their sides, P2's FREE sides) and
// replaces its GATED verdict by a MOVING lure:
//   - per resting cut cell q, per side X of q (a component of the open graph less q) that P2 left GATED, the TARGETS are the
//     cells the player must reach to have crossed the bottleneck: walking out of q away from X, every cut vertex of the
//     chain and the first non-cut cell that ends it, within the body's leash of q (`lureTargets`);
//   - per holding class H (`LURE_HOLDINGS`: none, and Shield ×1, the classes whose contact physics differ; Fire does not
//     touch a homer's path) and per target t, the player boots on X's cell beside q and walks the BFS path to t at walk
//     speed, with EVERY body on the level live (bodies in series: a body is never judged alone; on L40 a lone corridor Bob
//     is shoved clear but two in series jam), in each VARIANT (`lureVariants`): a start delay of 0 or half the body's
//     wake (`halfWakeOf`), times the tile-centre line and the two wall-hugging lines (`lureHugOffsets`);
//   - (H, t) is FREE when, at every clock phase of the room (`dstarClocksFor`), some variant reaches t with 0 hits. The
//     engine's own contact test decides (the corridor's margin is −0.3 px: a tile clearance cannot);
//   - the side is free for H when every target is; the charge on the step from X into q is the kill arm,
//     `Or(that, Shield ×1)` when Shield ×1 frees the side, and nothing when the empty holding does. K-b′ only ADDS gates:
//     no row loosens.
// SCOPE (⚖ design-13 2026-12-07, from the L74 ruling): a class with a DROP DEATH (`CHASERS[tag].dropDeath`, the Bulb:
// `Enemies/Bulb.as:35-86`, its `endAnim` writes lava under it) is out of K-b′'s scope (`bottleneckInScope`). The witness
// rules-l74-bulb-death-control (history 021abdb) overturned the bulb-gate witness: a Shield shove drowns the Bulb in its own
// lava, so L74's choke is GAME YES for every holding its row admits (⚖ the maintainer 2026-12-04 "Close: no rule change").
// No level literal: the census reads the grid, the class rows (`runRange`, speed, hitbox), the player's hitbox and walk speed,
// the class's death row and the engine (the producer's callbacks).

const LURE_DIR = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });

/** Articulation points of the 4-graph over `nodes` (a Set of cell indices): iterative Tarjan. */
export function cutVertices(nodes, width, height) {
    const disc = new Map(); const low = new Map(); const ap = new Set(); let t = 0;
    for (const root of [...nodes].sort((a, b) => a - b)) {
        if (disc.has(root)) continue;
        const stack = [[root, -1, neighbours(root, width, height).filter((n) => nodes.has(n)), 0]];
        disc.set(root, t); low.set(root, t); t += 1;
        let rootKids = 0;
        while (stack.length) {
            const top = stack[stack.length - 1];
            const [u, parent, ns] = top;
            if (top[3] < ns.length) {
                const v = ns[top[3]]; top[3] += 1;
                if (!disc.has(v)) {
                    disc.set(v, t); low.set(v, t); t += 1;
                    if (u === root) rootKids += 1;
                    stack.push([v, u, neighbours(v, width, height).filter((n) => nodes.has(n)), 0]);
                } else if (v !== parent) low.set(u, Math.min(low.get(u), disc.get(v)));
            } else {
                stack.pop();
                if (parent >= 0) {
                    low.set(parent, Math.min(low.get(parent), low.get(u)));
                    if (parent !== root && low.get(u) >= disc.get(parent)) ap.add(parent);
                }
            }
        }
        if (rootKids > 1) ap.add(root);
    }
    return ap;
}

/** The standing lure's bounds (P2's, kept so the resting cells are the census's): a body still for `still` ticks is pinned. */
export const STAND_LURE = Object.freeze({ ticks: 600, still: 30 });

/** The holding classes the moving lure walks with: none, and the plain shield's shove. */
export const LURE_HOLDINGS = Object.freeze([
    Object.freeze({ name: 'none', flags: Object.freeze({}) }),
    Object.freeze({
        name: 'Shield×1', flags: Object.freeze({ hasShield: true }),
        cite: 'Player.as:1691-1705 (`shieldBump`: `o.knockback(shieldForce 5)` on every moving tick; with hasDarkShield it also '
            + 'hits for 0.5, which is the kill arm\'s own disjunct)',
    }),
]);

/**
 * The wall-hugging offsets (px, from a tile centre, across the line of travel): the player box flush with each wall of a
 * one-tile path. `normalHitbox = new Rectangle(2, 2, 4, 5)` (`Player.as:295`, `playerPhysicsV1.HITBOX`) spans x−2 … x+2,
 * y−2 … y+3: in a 16 px tile the centre x runs −6 … +6, the centre y −6 … +5.
 */
export function lureHugOffsets({ hitbox = PP.HITBOX, tile = T } = {}) {
    return {
        x: [-(tile / 2 - hitbox.originX), tile / 2 - (hitbox.width - hitbox.originX)],
        y: [-(tile / 2 - hitbox.originY), tile / 2 - (hitbox.height - hitbox.originY)],
    };
}

/**
 * Half a body's WAKE, in ticks: the time its pursuit (measured off the port, `bodySpeedOn` on a walk tile) takes to close
 * half its leash (`runRange`, e.g. `Bob.as:21` 80). The second start delay: the body is drawn halfway out before the walk.
 */
export function halfWakeOf(tag, { classOf = guardClassOf, speedOf = bodySpeedOn } = {}) {
    const cls = classOf(tag);
    const v = speedOf(tag, null);
    if (!(cls.runRange > 0) || !(v > 0)) throw new Error(`rule K-b′: ${tag} has no leash or no pursuit speed; its wake is not derivable`);
    return Math.ceil(cls.runRange / 2 / v);
}

/** The walk variants for one body: start delay {0, half wake} × {the centre line, the two hugs}. */
export function lureVariants(tag, opts = {}) {
    const hugs = lureHugOffsets(opts);
    const wake = halfWakeOf(tag, opts);
    const out = [];
    for (const delay of [0, wake]) for (const hug of [null, 0, 1]) out.push({ delay, hug: hug === null ? null : { x: hugs.x[hug], y: hugs.y[hug] } });
    return out;
}

/** The components of `open` less `q`, as a Map cell → side number (1, 2, …, numbered by q's neighbours in N, E, S, W order). */
export function sidesOf(q, open, width, height) {
    const seen = new Map();
    let k = 0;
    for (const n0 of neighbours(q, width, height)) {
        if (!open.has(n0) || seen.has(n0)) continue;
        k += 1; const st = [n0]; seen.set(n0, k);
        while (st.length) {
            const u = st.pop();
            for (const v of neighbours(u, width, height)) if (v !== q && open.has(v) && !seen.has(v)) { seen.set(v, k); st.push(v); }
        }
    }
    return seen;
}

/**
 * The moving lure's TARGETS for the step into `q` from side `side`: walking out of q away from that side, every open cell
 * reached through cut vertices (`ap`) only, i.e. the chain of the bottleneck and the first non-cut cell that ends each
 * branch of it, kept within `reach` px of q's centre (the body's leash: past it the body does not follow). Sorted.
 */
export function lureTargets(q, side, { open, ap, sides, width, height, reach }) {
    const [qx, qy] = xy(q, width);
    const centre = [qx * T + T / 2, qy * T + T / 2];
    const out = new Set();
    const st = neighbours(q, width, height).filter((n) => open.has(n) && sides.get(n) !== side);
    const seen = new Set([q, ...st]);
    while (st.length) {
        const c = st.pop();
        if (cellPointDistance(c, centre, width) > reach) continue;
        out.add(c);
        if (!ap.has(c)) continue;
        for (const v of neighbours(c, width, height)) if (open.has(v) && !seen.has(v)) { seen.add(v); st.push(v); }
    }
    return [...out].sort((a, b) => a - b);
}

/** The BFS path (cell indices) over `open` from `from` to `to` (neighbours in N, E, S, W order), or null. */
export function openPath(open, from, to, width, height) {
    const prev = new Map([[from, null]]);
    const q = [from];
    for (let h = 0; h < q.length; h += 1) {
        const c = q[h];
        if (c === to) { const p = []; for (let z = c; z !== null; z = prev.get(z)) p.unshift(z); return p; }
        for (const n of neighbours(c, width, height)) if (open.has(n) && !prev.has(n)) { prev.set(n, c); q.push(n); }
    }
    return null;
}

/**
 * One body's census: whether it spawns on a cut vertex of the open graph, its RESTING cut cells (the spawn and every cut
 * cell a standing lure pins it on: `standLure(body, [x, y])` → `{outcome: 'drown'|'reach'|'pin'|…, at: [x, y]}`) and the
 * sides of each (P2's verdict: a side is FREE when some standing lure in it drowns the body or ends it off every cut
 * vertex). Null for a body that is not a leashed contact homer with a port and a class row, or that spawns off the open graph.
 */
export function bottleneckCensusOf(body, { grid, centre, standLure, classOf = guardClassOf, contactOf = contactHitsOf,
    enemyClasses = ENEMY_CLASSES, chasers = CHASERS }) {
    const cls = classOf(body.tag);
    if (!(cls.homing && cls.runRange > 0 && contactOf(body.tag)) || !chasers[body.tag] || !enemyClasses[body.tag]) return null;
    const { width, height, cells } = grid;
    const open = new Set();
    for (let i = 0; i < cells.length; i += 1) if (cells[i].kind === 'open' && !(cells[i].conditions?.length)) open.add(i);
    const s = Math.floor(centre[1] / T) * width + Math.floor(centre[0] / T);
    if (!open.has(s)) return null;
    const ap = cutVertices(open, width, height);
    if (!ap.has(s)) return { body: label(body), tag: body.tag, spawn: xy(s, width), spawnCut: false };
    const lures = new Map();
    for (const p of [...open].sort((a, b) => a - b)) {
        if (p === s || cellPointDistance(p, centre, width) > cls.runRange + T) continue;
        const r = standLure(body, xy(p, width));
        lures.set(p, { ...r, at: r.at ? r.at[1] * width + r.at[0] : s });
    }
    const resting = new Set([s]);
    for (const r of lures.values()) if (r.outcome === 'pin' && ap.has(r.at)) resting.add(r.at);
    const gates = [];
    for (const q of [...resting].sort((a, b) => a - b)) {
        const sides = sidesOf(q, open, width, height);
        for (const n of neighbours(q, width, height)) {
            if (!open.has(n)) continue;
            const side = sides.get(n);
            const free = [...lures.entries()].some(([p, r]) => sides.get(p) === side && (r.outcome === 'drown' || !ap.has(r.at)));
            const [qx, qy] = xy(q, width); const [nx, ny] = xy(n, width);
            const dir = Object.entries(LURE_DIR).find(([, [dx, dy]]) => nx + dx === qx && ny + dy === qy)[0];
            gates.push({ q, from: n, dir, side, free, sides });
        }
    }
    const tally = {};
    for (const r of lures.values()) tally[r.outcome] = (tally[r.outcome] ?? 0) + 1;
    return { body: label(body), tag: body.tag, spawn: xy(s, width), spawnCut: true, open, ap, runRange: cls.runRange,
        resting: [...resting].sort((a, b) => a - b).map((i) => xy(i, width)), lures: tally, gates };
}

/**
 * The moving lure's verdict on one P2-GATED side: per holding class, per target, FREE when at every clock some variant is
 * clean. `movingLure({body, path: [[x, y]…], flags, delay, hug, time})` → `{clean}` (the producer's engine walk).
 * Returns `{targets, free: {[holding]: bool}, perTarget}`; a target with no path is not free.
 */
export function movingLureVerdict(body, gate, census, { grid, movingLure, clocks, variants, holdings = LURE_HOLDINGS, targetsOf = lureTargets }) {
    const { width, height } = grid;
    const targets = targetsOf(gate.q, gate.side, { open: census.open, ap: census.ap, sides: gate.sides, width, height, reach: census.runRange });
    const free = {};
    const perTarget = [];
    for (const [k, h] of holdings.entries()) {
        // Settled: the empty holding frees the side, so the verdict is FREE whatever the others do (not walked).
        if (k > 0 && free[holdings[0].name]) { free[h.name] = null; continue; }
        let all = targets.length > 0;
        for (const t of targets) {
            // Settled: one target already failed this holding, so the side is not free for it (the rest are not walked).
            if (!all) { perTarget.push({ holding: h.name, target: xy(t, width), free: null }); continue; }
            const p = openPath(census.open, gate.from, t, width, height);
            const ok = !!p && clocks.every((time) => variants.some((v) => movingLure({
                body, path: p.map((i) => xy(i, width)), flags: h.flags, delay: v.delay, hug: v.hug, time,
            }).clean));
            perTarget.push({ holding: h.name, target: xy(t, width), free: ok });
            if (!ok) all = false;
        }
        free[h.name] = all;
    }
    return { targets: targets.map((i) => xy(i, width)), free, perTarget };
}

/** Is the body's class in K-b′'s scope? Not when it dies by a DROP (`CHASERS[tag].dropDeath`: `Bulb.as:35-86`). */
export const bottleneckInScope = (tag, { chasers = CHASERS } = {}) => !chasers[tag]?.dropDeath;

/**
 * Stamp K-b′ for the bodies K kept no cut for (`keptBodies`), onto `out`. Each P2-GATED side the moving lure does not free
 * for the empty holding becomes an `enter[dir]` gate on q (the analyzer's one-way gate; the cell turns `directional`):
 * the charge, or `Or(charge, Shield ×1)` where Shield ×1 frees it. Returns `{cells: grid, bottlenecks: [record…]}`.
 */
export function stampBottlenecks(room, out, keptBodies, { armOf = killArmOf, holdings = LURE_HOLDINGS, variantsOf = lureVariants, targetsOf = lureTargets,
    inScope = bottleneckInScope } = {}) {
    const { grid, bodies, centreOf, standLure, movingLure, clocksOf = () => [undefined] } = room;
    let clocks = null;   // read only where a side is walked (a room with no K-b′ side never needs its clock)
    let cells = out.cells.slice();
    const records = [];
    const shieldOf = (h) => Object.keys(h.flags).map((f) => ({ flag: f }));
    for (const body of [...bodies].sort((a, b) => (label(a) < label(b) ? -1 : label(a) > label(b) ? 1 : 0))) {
        if (keptBodies.has(label(body))) continue;
        if (!inScope(body.tag)) {
            // recorded only where it would have been a K-b′ body (spawned on a cut vertex); no lure is walked for it
            const seen = bottleneckCensusOf(body, { grid, centre: centreOf(body), standLure: () => ({ outcome: 'out of scope' }) });
            if (seen?.spawnCut) records.push({ body: label(body), spawn: seen.spawn, scope: 'out: dropDeath (CHASERS[tag].dropDeath)' });
            continue;
        }
        const census = bottleneckCensusOf(body, { grid, centre: centreOf(body), standLure });
        if (!census?.spawnCut) continue;
        const arm = armOf(body.tag);
        const rec = { body: census.body, spawn: census.spawn, resting: census.resting, lures: census.lures, gates: [] };
        records.push(rec);
        if (arm.refuse || arm.free) { rec.arm = arm.refuse ?? 'free'; continue; }
        const charge = arm.arm;
        const variants = variantsOf(body.tag);
        for (const g of census.gates) {
            const at = { q: xy(g.q, grid.width), from: xy(g.from, grid.width), dir: g.dir, side: g.side };
            if (g.free) { rec.gates.push({ ...at, verdict: 'FREE (standing lure)' }); continue; }
            clocks ??= clocksOf();
            const v = movingLureVerdict(body, g, census, { grid, movingLure, clocks, variants, holdings, targetsOf });
            const [none, ...rest] = holdings;
            if (v.free[none.name]) { rec.gates.push({ ...at, verdict: 'FREE (moving lure)', targets: v.targets, perTarget: v.perTarget }); continue; }
            const freeing = rest.filter((h) => v.free[h.name]);
            const cond = freeing.length ? anyOf(...(charge.any ?? [charge]), ...freeing.flatMap(shieldOf)) : charge;
            rec.gates.push({ ...at, verdict: freeing.length ? `GATED unless ${freeing.map((h) => h.name).join(', ')}` : 'GATED',
                charge: cond, targets: v.targets, perTarget: v.perTarget });
            const c = cells[g.q];
            const prior = c.enter?.[g.dir];
            if (prior === null) continue;
            cells[g.q] = { ...c, kind: c.kind === 'open' ? 'directional' : c.kind, labels: [...(c.labels ?? []), 'bottleneck'],
                enter: { ...(c.enter ?? {}), [g.dir]: [...(Array.isArray(prior) ? prior : prior === undefined ? [] : [prior]), cond] } };
        }
    }
    return { cells: { ...out, cells }, bottlenecks: records };
}
