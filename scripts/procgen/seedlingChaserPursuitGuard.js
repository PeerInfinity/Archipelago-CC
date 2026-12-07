/**
 * ⛓⛓ rules-k-pursuit-speed — RULE K WITH TERM (b), WIRED: A CHASER GUARDS A CROSSING ONLY IF IT OUTRUNS THE PLAYER.
 * ⚖ Robert 2026-11-18 (direct): "Wire (b) after T". Seedling's AP logic must match the game and never expects the player
 * to take a hit (⚖ Robert). Rule K as first built (rules-chaser-arrival-killarm, `de4b4d08db`) charged a crossing a kill arm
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
 * ── EXEMPT ENTRY, (a) UNFOLLOWED ENTRY, (b) EXEMPT CHAINS (rules-k-exempt-fix; ⚖ Robert 2026-11-21 "Wire it") ─────────────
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
 * ── THE ARM ───────────────────────────────────────────────────────────────────────────────────────────────────────────
 * The kill-lock census's own (`seedlingPlaythroughOverlay.KILL_LOCK_BODY_CLASSES` + `KILL_ARM_CONDITION`, the arms the
 * producer reads off kill-lock bodies). A class no kill-lock room holds takes the same arms when `ENEMY_CLASSES[tag].kill`
 * records that `Enemy.hit` kills it (`Enemy.as:147-158`). A class that removes itself (`self`) costs nothing; a class with
 * no derivable arm (or a counted corpse) is REFUSED by name. Not widened, not narrowed (T's per-trap arms are T's).
 *
 * ── COMPOSITION WITH T ────────────────────────────────────────────────────────────────────────────────────────────────
 * K is MEASURED on the grid before T (a T-gated cell would read as solid to a body's flood, `FCG.bodyRegion`) and STAMPED
 * AFTER T, onto T's grid, with T's own `stampOccupancy`: a cell already holding the arm or one of its disjuncts is left as it
 * is; a cell holding T's `Or(Dark Suit, …)` gains the arm beside it (the AND of the two). T is computed on the grid it was
 * computed on before K existed, so its arms and seal test do not move.
 *
 * ── ARM': THE PINCH TERM (tile-k-arm-prime; ⚖ Robert 2026-12-06 "Build + witness in parallel") ─────────────────────────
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
import { IGNEOUS } from '../../frontend/modules/seedlingDemo/igneousLava.js';
import { WAND_WINDOW } from '../../frontend/modules/seedlingDemo/wandVerb.js';
import { LAVA_CHAIN, TIME_PER_FRAME } from '../../frontend/modules/seedlingDemo/lavaChain.js';
import { newDrill, stepDrill, stepDrillGraphic } from '../../frontend/modules/seedlingDemo/drill.js';
import * as PP from '../../frontend/modules/seedlingDemo/playerPhysicsV1.js';
import { KILL_LOCK_BODY_CLASSES, KILL_ARM_CONDITION } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import { PLAYER_GUARD_PROFILE, guardClassOf, bodyRegion } from './seedlingFireChaserGuard.js';
import { stampOccupancy } from './seedlingTrapTongueGuard.js';
import { T, BLOCKING, TERRAIN_TILE, label, xy } from './seedlingHolderParking.js';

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

// ── D*: the no-weapon term (tile-k-dstar-loosen) ──────────────────────────────────────────────────────────────────────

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
 * For LavaRunners: 9 + 16 = 25 px (⚖ Robert 2026-12-07 "A: clock-robust, 18 rows", threshold 25 px).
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

// ── K's cut, with (b)─────────────────────────────────────────────────────────────────────────────────────────────────

/** The default `doorwayOf`: every exempt cell names one doorway, so no exempt run is ever a chain of two. */
export const ONE_DOORWAY = () => ['doorway'];

/**
 * One body's verdict on a grid: K's terms, (b), its leash zone and its cut. `centre` is its spawn centre
 * (`ENEMY_CLASSES[tag].ctor`, read by the caller); `exempt` = cell indices never charged (landings, doors, trap tiles).
 * `pursuit` = term (b)'s `pursuitFaster` (injectable for the unit rows' mutations). `doorwayOf(i)` = the doorway
 * identities of exempt cell `i` (the producer: the neighbouring doorway its atlas exits connect to, a trap tile its own);
 * the default names one doorway for every cell. Returned beside `cut`: `unfollowed`, `exemptStep`, `chainCut` (the cells
 * each rules-k-exempt-fix term added; all are in `cut`).
 */
export function chaserGuardCells(body, {
    grid, tileTypes, centre, exempt = new Set(), profile = PLAYER_GUARD_PROFILE, classOf = guardClassOf, contactOf = contactHitsOf,
    pursuit = pursuitFaster, doorwayOf = ONE_DOORWAY,
}) {
    const parts = { unfollowed: new Set(), exemptStep: new Set(), chainCut: new Set() };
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
        Object.assign(parts, { unfollowed, exemptStep, chainCut });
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
    for (const body of bodies) {
        const v = chaserGuardCells(body, { grid, tileTypes, centre: centreOf(body), exempt, doorwayOf, ...opts });
        if (v.kCut.size && !v.guards) {
            dropped.push({ body: v.body, terrainTypes: v.terrainTypes, kCut: v.kCut.size, why: 'term (b): outrun on no tile of its flood' });
        }
        if (!v.guards || v.cut.size === 0) continue;
        const arm = armOf(body.tag);
        if (arm.refuse) { refused.push(`${v.body}: ${arm.refuse}`); continue; }
        if (arm.free) continue;
        const k = JSON.stringify(arm.arm);
        if (!armCells.has(k)) armCells.set(k, { arm: arm.arm, cells: new Set() });
        for (const i of v.cut) armCells.get(k).cells.add(i);
        guards.push({
            body: v.body, faster: v.faster, runRange: v.runRange, zone: v.zone.size, cut: cellsOf(v.cut), arm: arm.arm, armSrc: arm.src,
        });
    }
    let out = onto;
    for (const { arm, cells } of armCells.values()) out = stampOccupancy(out, cells, arm);
    const charged = new Set([...armCells.values()].flatMap(({ cells }) => [...cells]));
    return { grid: out, guards, dropped, refused, charged: cellsOf(charged) };
}
