/**
 * seedlingDemo/jsRuntimeWalker — **THE PLAYBACK BOT'S FEET ON THE SEEDLING JS
 * RUNTIME** (Seedling JS runtime J2; J0(b) option C).
 *
 * The walk is a CLOSED LOOP over the page's own live run — there is no run
 * clone to solve against (J0(b)), and re-booting a fresh run to solve from
 * refuses mid-ceremony, so neither is used:
 *
 *   every `REPLAN_EVERY` ticks   `planWaypoints(run.world, run.state, target,
 *                                 allowTeleporter, livePerVisitOpts(run) +
 *                                 snapStart)` — the solver's own planner, over
 *                                 the live geometry (opened chests, pushed
 *                                 blocks, broken rocks: the per-visit opts);
 *   every tick                   `driveStepHeld` toward the first waypoint not
 *                                 yet reached — the per-tick choice lifted out
 *                                 of `botDriverV2.drive`, so the walk holds the
 *                                 keys the solver's walk would;
 *   while a ceremony is up       nothing of ours: `jsRuntimeCore.tick` hands
 *                                 the held set to `session.heldFor`, which
 *                                 REPLACES it with the hoisted ceremony cadence.
 *
 * ⛔ DOM-FREE AND CLOCK-FREE. It DECIDES keys; the page's clock decides when a
 * tick runs (`watchManual.js` "THE LOOP QUESTION": this is a producer, and the
 * page's accumulator is the only pacer). `jsRuntimeCore` asks `heldFor(run)`
 * once per tick and reports the tick's outcome back through `observe`.
 *
 * ⛔ WHAT IT DOES NOT SEE (accepted, J2 brief): enemies and arrows. A
 * generated room holds only solver-certified elements; a room the loop cannot
 * cross is recorded, the model is not extended (⚖ ruling 4).
 *
 * Goals arrive already RESOLVED to the room's own coordinates — the host
 * controller (`flashPanel/seedlingPlaybackController.js`) maps an AP name to
 * `{kind:'location', level, tag}` or `{kind:'exit', level, tile:[tx, ty]}`;
 * this file maps those to a point and a teleporter of the LIVE world.
 *
 * ⛓ J3 — ATLAS GOALS. A real room's location is an entity of the room (a
 * chest opened from below, a pickup touched), so the point comes from the
 * injected `locationPointOf(goal)`; and an exit may name a SET of boundary
 * cells (`tiles: [[tx, ty], …]`) — the walk heads for the NEAREST live
 * teleporter among them (an atlas exit's `exit_tiles`). ⛔ A boundary cell
 * with no teleporter on it is not a crossing on either runtime: the wasm
 * binding is level-granular (`seedlingRegionBinding.js`, ruling 1) and the
 * game reports no sub-level boundary, so such an exit is refused, by name.
 *
 * ⛓ S5 — AN ARRIVAL ON THE DOOR. Some arrivals stand the player INSIDE the
 * goal's teleporter (L11 → L3 lands at (96,128), on the L3 → L11 door; the
 * binding's `entrance_spawn` fallback lands on the door tile itself). The
 * teleporter is LATCHED (`run.state.latched`, `Teleporter.check()`): it fires
 * only on an entry, and a walk to a point it already stands on is a
 * zero-length walk — no entry, no crossing, a stall. So while the run is
 * latched on the goal's teleporter the walk heads for the nearest cell OFF it
 * (`stepOffPoint`), the latch drops the tick the box clears the rect, and the
 * walk turns back and earns the crossing (the maze bot's step-off-and-back).
 * ⛓ STEP-OFF RETIRE — only on a tick the WALKER drives (the solver mode OFF,
 * a generated room, or after a decline). With the solver driving, the latched
 * door is the solver's own `reach-exit` (`solveSegment` steps off itself,
 * fidelity STEP-OFF), so `resolve` hands the solver the door, not a step-off.
 *
 * ⛓ solver-walk S4 — PIT EXITS. An atlas `out_pit_*` exit's cell is a PIT
 * tile of a level whose `control` block names where its pits fall; with no
 * teleporter on the cells, the walk heads for the nearest live pit among them
 * (planned with that one pit exempted, `allowPit`), and the exit completes on
 * the FALL (the core's `{type: 'pit'}` crossing) — never on a door, and a
 * door exit never on a fall.
 */

import { planWaypoints, livePerVisitOpts, driveStepHeld, waypointReached, BotDriverV2Error, isWalkableTile, plannerObstacleAt } from './botDriverV2.js';
import { CONTACT_FIDELITY } from './contactFidelity.js';
import { hasArrived } from './botDriverV1.js';
import { TILE_SIZE } from './levelWorld.js';
import { SOLVER_RETRY_AFTER_TICKS, SOLVER_RETRY_MAX } from './jsRuntimeSolver.js';

/** On a FAILED walk whose reason is that no way was found: what the Loops panel says to the player (`procgenCore/playbackEvents.js`). */
const NO_WAY = Object.freeze({ cause: 'noWay' });

/** ⛓ WAVE-6 CONSUMER — fidelity ARRIVAL's `SolverRefusal.obstacle.kind` for a box arrived inside a solid. */
export const ARRIVAL_INSIDE_SOLID = 'arrival-inside-solid';
/**
 * ⛓ FALLBACK HONESTY (R1, ⚖ the maintainer 2026-11-15) — the `SolverRefusal.obstacle.kind` of a refusal that names a PRICED
 * DANGER (the solver's `dangerObstacleOf` and its CORRIDOR refusals). Logic never expects tanking a hit (⚖ the no-hit
 * rule), so walking instead through a danger the solver priced is a failure in itself: such a decline FAILS the goal at
 * once, by the solver's own reason. Every other decline (no obstacle, a budget or deadline, `proximity-hazard`) walks.
 */
export const PRICED_DANGER = 'danger';
/**
 * ⛓ SHOW THE HOLD (slice `seedling-js-show-the-hold`, ⚖ the maintainer 2026-12-04 "Show the hold") — the status while the room
 * is HELD for a worker solve: `solving… 1:52 · limit 5:00 · budget 640 work units`. The elapsed time and the limit are
 * the solver's (`solver.hold`: its own clock, its effective backstop — 0 = off reads `no limit`, never a stale 5:00);
 * the walker stays clock-free and only formats them. It changes once a second, so the note ticks at ~1 Hz with the
 * page's ticks. ⛔ The words `solving…` lead it (every reader keys on them) and `budget N work units` ends it.
 */
export const HOLD_NOTE_PREFIX = 'solving…';

/** Milliseconds as `m:ss` (whole seconds, floored; minutes unbounded). null / not finite = `—`. */
export function clockText(ms) {
    if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
    const total = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** The limit's words: a positive backstop = `limit m:ss`; 0 = `no limit`; unknown (null) = nothing. */
export function limitText(limitMs) {
    if (limitMs === null || limitMs === undefined || !Number.isFinite(limitMs)) return null;
    return limitMs > 0 ? `limit ${clockText(limitMs)}` : 'no limit';
}

/** The held status: `{elapsedMs, limitMs}` (`solver.hold`, or null) and the solve's work budget. */
export function holdNote(hold, budgetWork) {
    const limit = limitText(hold?.limitMs ?? null);
    return [`${HOLD_NOTE_PREFIX} ${clockText(hold?.elapsedMs ?? null)}`, limit, `budget ${budgetWork ?? 0} work units`]
        .filter(Boolean).join(' · ');
}

/** Re-plan cadence, in ticks (J0(b)'s demo: 8 reached both targets from a live state). */
export const REPLAN_EVERY = 8;
/** Arrival tolerance at a waypoint (botDriverV1's default). */
export const WALK_TOLERANCE = 1;
/**
 * A walk that has neither completed nor been replaced after this many ticks THE WALKER DROVE gives up, by name.
 * ⛓ L12→L21 STALL — a tick the solver's plan drives is not counted: the plan is bounded by its own length, each tick
 * is checked against its expected row (a mismatch refutes it) and a played-out plan refutes too, up to the solver's
 * refutation cap (a named failure). Counted, the clock cut a sound plan longer than itself (L12's pit to L21 from
 * r0c19's door: 2364–2564 planned ticks, failed at 1800 "stalled" mid-plan).
 */
export const WALK_GIVE_UP_TICKS = 30 * 60;

export const WALK_STATES = Object.freeze({
    IDLE: 'idle',
    WAITING: 'waiting',     // the goal names a level the run is not in (yet)
    WALKING: 'walking',
    DONE: 'done',
    FAILED: 'failed',
});


/** The live teleporter a door tile names: its `.oel` cell is the tile. */
export function teleporterAtTile(world, [tx, ty]) {
    const tps = world?.teleporters ?? [];
    const index = tps.findIndex((tp) => !tp.deactivated
        && Math.floor(tp.x / TILE_SIZE) === tx && Math.floor(tp.y / TILE_SIZE) === ty);
    return index < 0 ? null : { index, teleporter: tps[index] };
}

/** ⛓ J3 — the cells an exit goal names: `tiles` (a boundary set) or the one `tile`. */
export function goalTiles(goal) {
    if (Array.isArray(goal?.tiles) && goal.tiles.length > 0) return goal.tiles;
    return Array.isArray(goal?.tile) ? [goal.tile] : [];
}

/** ⛓ J3 — the live teleporter on any of `tiles` nearest `from`, or null. */
export function nearestTeleporterAt(world, tiles, from) {
    let best = null;
    for (const tile of tiles) {
        const hit = teleporterAtTile(world, tile);
        if (!hit) continue;
        const c = { x: tile[0] * TILE_SIZE + TILE_SIZE / 2, y: tile[1] * TILE_SIZE + TILE_SIZE / 2 };
        const d = from ? (c.x - from.x) ** 2 + (c.y - from.y) ** 2 : 0;
        if (!best || d < best.d) best = { ...hit, tile, d };
    }
    return best;
}

/** ⛓ S5 — whether the run stands latched on teleporter `index` (on it, and it will not fire). */
export function latchedOn(run, index) {
    return Number.isInteger(index) && run?.state?.latched?.has?.(index) === true;
}

/**
 * ⛓ S5 — where to stand OFF a latched teleporter: the centres of the tiles
 * ringing its rect, nearest the player first, that are STANDABLE
 * (`isWalkableTile`, the planner's own node test, inside the level; with no
 * teleporter allowed it refuses every teleporter's cell, so the step-off
 * never lands on another door and fires it). The first the planner routes TO wins (a
 * route that ENDS on the cell: the planner snaps an unstandable goal to a
 * node nearby, which in a pocket is the door itself). Null when none can —
 * a closed pocket — and the walk fails by name.
 */
export function stepOffPoint(run, index) {
    const world = run.world;
    const teleporter = world.teleporters[index];
    const opts = { ...livePerVisitOpts(run), snapStart: true };
    // ⛓ fidelity PITPORT (`pitTeleporterCrossing`, js-9's ruling (b)): standing LATCHED on a door that stands on a Pit
    // tile, there is no step off — PITLATCH's p4g witnesses (`fixtures/pitdoor-witness/pitdoor-l{43,100}-latched.json`):
    // the Pit takes the player at t0 of any step and respawns it on the door every 20 ticks, and the door never fires.
    // `snapStart` would skip the start's own pit tile, so ask it here (the solver twin `stepOffCellFor` agrees: null).
    // OFF: unchanged — the known OFF hole (this plans (152,56) / (296,88) across L43's / L100's latched pit).
    if (CONTACT_FIDELITY.pitTeleporterCrossing
        && plannerObstacleAt(world, run.state.x, run.state.y, index, { ...opts, latched: run.state.latched ?? null })?.kind === 'pit') {
        return null;
    }
    const r = teleporter.rect;
    const tx0 = Math.floor(r.x / TILE_SIZE) - 1;
    const ty0 = Math.floor(r.y / TILE_SIZE) - 1;
    const tx1 = Math.floor((r.right - 1) / TILE_SIZE) + 1;
    const ty1 = Math.floor((r.bottom - 1) / TILE_SIZE) + 1;
    const from = run.state;
    const points = [];
    for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
            if (!isWalkableTile(world, tx, ty, null, { ...opts, nodeMargin: 0 })) continue;
            const p = tileCentrePoint([tx, ty]);
            points.push({ ...p, d: (p.x - from.x) ** 2 + (p.y - from.y) ** 2 });
        }
    }
    points.sort((a, b) => a.d - b.d);
    for (const { x, y } of points) {
        try {
            // The goal teleporter stays allowed: the route STARTS on it.
            const end = planWaypoints(world, from, { x, y }, index, opts).at(-1);
            if (end && end.x === x && end.y === y) return { x, y };
        } catch (e) {
            if (!(e instanceof BotDriverV2Error)) throw e;
        }
    }
    return null;
}

/**
 * ⛓ solver-walk S4 — the live PIT tile on any of `tiles` nearest `from`, or
 * null. An atlas `out_pit_*` exit names the pit tile it falls through (the
 * level's `control` block names where every pit lands); there is no
 * teleporter on it, and the crossing is the fall.
 */
export function nearestPitAt(world, tiles, from) {
    let best = null;
    for (const tile of tiles) {
        const pit = (world?.pitTiles ?? []).find((p) => p.tx === tile[0] && p.ty === tile[1]);
        if (!pit) continue;
        const c = { x: tile[0] * TILE_SIZE + TILE_SIZE / 2, y: tile[1] * TILE_SIZE + TILE_SIZE / 2 };
        const d = from ? (c.x - from.x) ** 2 + (c.y - from.y) ** 2 : 0;
        if (!best || d < best.d) best = { tx: pit.tx, ty: pit.ty, tile, d };
    }
    return best;
}

/**
 * The waypoint this tick drives toward: the first one not yet reached, else the last.
 *
 * ⛓ fidelity wave 16 (`CONTACT_FIDELITY.waypointSlide`) — "reached" is `botDriverV2.waypointReached`, the predicate
 * `drive` and `solverBot.previewWalk` ask, with every waypoint but the plan's last `intermediate` (`drive`'s own
 * `intermediate: !last`).
 *
 * ⚠ A SLIDE-REACH IS MOMENTARY, so it is REMEMBERED. On ice the player crosses an intermediate waypoint's ±tolerance
 * box at speed and is outside it a tick later; a "first not reached" scan from index 0 would then hand that waypoint
 * back and the walk would turn round to it — where `drive`, walking the plan in order, has gone on to the next. So a
 * waypoint passed by the slide clause (reached, but not `hasArrived`) moves `floor` past it, and the scan starts at
 * `floor` until the walk re-plans. A `hasArrived` reach does not move it — that scan is the one this walk always made.
 * Switch OFF the slide clause never holds, so `floor` stays 0 and the choice is today's, unchanged.
 *
 * @returns {{wp: {x:number, y:number}, floor: number}}
 */
export function nextWaypoint(state, waypoints, floor = 0) {
    const last = waypoints.length - 1;
    for (let i = floor; i < last; i += 1) {
        if (hasArrived(state, waypoints[i], WALK_TOLERANCE)) continue;
        if (!waypointReached(state, waypoints[i], WALK_TOLERANCE, true)) return { wp: waypoints[i], floor };
        floor = i + 1;
    }
    return { wp: waypoints[last], floor };
}

const centreOf = (rect) => ({ x: (rect.x + rect.right) / 2, y: (rect.y + rect.bottom) / 2 });
const tileCentrePoint = ([tx, ty]) => ({ x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 });

/**
 * @param {object} deps
 * @param {(level:number, tag:number) => ({rect}|null)} deps.apItemOf  the
 *   mounted room's apitem (`jsRuntimeCore`'s table), null when absent
 * @param {(goal:object) => ({x:number, y:number}|null)} [deps.locationPointOf]
 *   ⛓ J3 — where a location goal is taken; absent = the apitem's centre
 * @param {(level:number, tag:number) => boolean} deps.isCollected
 * @param {(goal:object) => boolean} [deps.locationServed]  ⛓ EVENT GOALS — whether a LOCATION goal's own check has
 *   fired (an event goal's is its flag `goal.event.tag`, which `isCollected(goal.level, goal.tag)` cannot answer: its
 *   `tag` is null); absent = `isCollected(goal.level, goal.tag)`
 * @param {(e:object) => void} [deps.onEvent]  `{type, goal, message}` per
 *   state change — the page logs it, the host controller relays it
 * @param {object} [deps.solver]  ⛓ solver-walk S1 — the solver mode
 *   (`jsRuntimeSolver.createRuntimeSolver`): asked FIRST for a tick's keys
 *   once the goal is resolved; `{held}` drives the tick, `{declined}` hands
 *   the goal to this walk WITH the reason in the status, `{failed}` fails
 *   the goal, null (off, or not a solver goal) walks as before.
 *   ⛓ S2 — `{solving}` HOLDS the tick (the core does not step the run; the
 *   walk's give-up clock does not run), and a declined goal is offered to
 *   the solver AGAIN after a death, a crossing, or `retryAfter` walked
 *   ticks — at most `retryMax` times, each retry named in the status.
 * @param {(run:object, goal:object) => ({exit:{x:number, y:number}}|null)} [deps.fightExitOf]  ⛓ seedling-js-l57-exit-check
 *   — an exit a boss FIGHT adds to the room (`jsRuntimeSolver.fightExitOf` over the run's room source: L57's mouth,
 *   L69's Lights teleporter). No teleporter stands on its cells until the fight ends, so the goal resolves to the
 *   exit's own cell and the SOLVER plays it (the fight, then the exit); absent = such an exit is refused by name.
 * @param {object} [opts]
 */
export function createRuntimeWalker({ apItemOf, locationPointOf = null, isCollected, locationServed = null, onEvent = () => {}, solver = null,
    fightExitOf = null } = {}, {
    replanEvery = REPLAN_EVERY, giveUpTicks = WALK_GIVE_UP_TICKS,
    retryAfter = SOLVER_RETRY_AFTER_TICKS, retryMax = SOLVER_RETRY_MAX,
} = {}) {
    let goal = null;
    let state = WALK_STATES.IDLE;
    let reason = null;
    let playing = false;
    let stepBudget = 0;
    let waypoints = null;
    /** ⛓ wave 16 — `nextWaypoint`'s slide floor, and the plan it belongs to (a new plan starts it at 0). */
    let floor = 0;
    let floorOf = null;
    let sincePlan = Infinity;
    let driven = 0;
    /** ⛓ L12→L21 STALL — the ticks the walker drove itself (the give-up clock); `driven` counts the solver's too. */
    let walked = 0;
    let plans = 0;
    let planError = null;
    /** ⛓ S4 — how the exit goal was last resolved: `'door'` (a teleporter) or `'pit'`. */
    let via = null;
    /** ⛓ S1 — the solver's reason for declining this goal (the walk then walks it), or null. */
    let declined = null;
    /** ⛓ S1 — whether THIS tick's keys came from the solver's plan. */
    let solverDriving = false;
    /** ⛓ S2 — whether THIS tick is held while a solve is in flight. */
    let solverHolding = false;
    /** ⛓ S2 — the decline-retry state: retries made, walked ticks since the decline, a death/crossing seen since. */
    let retries = 0;
    let sinceDecline = 0;
    let retryCause = null;
    /** ⛓ S2 — every retry, named (`{n, after, declined}`), for the status and the rows. */
    let retryLog = [];
    /** ⛓ S5 — the cell this walk steps off a latched goal teleporter to (per run), and how many times it did. */
    let stepOff = null;
    let stepOffs = 0;

    const emit = (type, message, extra = null) => {
        try { onEvent({ type, state, goal: goal ? { ...goal } : null, message, ...(extra ?? {}) }); } catch { /* a listener's bug is not the walk's */ }
    };
    const settle = (next, why, extra = null) => {
        // ⛓ S2 — leaving the walk drops a solve in flight (its worker is terminated).
        if (next !== WALK_STATES.WALKING) solver?.cancel?.(`the walk is ${next}`);
        state = next;
        reason = why ?? null;
        waypoints = null;
        emit(next, why, extra);
    };

    /** ⛓ L12→L21 STALL — the give-up names what the solver did before it: the ticks its plans drove, its last solve's pass. */
    const solverShare = () => {
        if (driven === walked) return '';
        const last = solver?.stats?.lastSolve ?? null;
        return `; the solver's plan(s) drove ${driven - walked} tick(s) before it`
            + `${last ? ` (last solve: ${last.keys} tick(s), pass ${last.pass ?? '—'}${last.expired ? ', a later pass cut at its work budget' : ''})` : ''}`;
    };

    /** The point and the teleporter (if any) the goal names in the live run, or a refusal. */
    function resolve(run) {
        if (goal.kind === 'location') {
            if (locationPointOf) {
                const p = locationPointOf(goal);
                if (!p) return { refused: `level ${goal.level} has no ${goal.entityType ?? 'apitem'} with tag ${goal.tag}` };
                return { target: p, allowTeleporter: null };
            }
            const a = apItemOf(goal.level, goal.tag);
            if (!a) return { refused: `level ${goal.level} has no apitem with tag ${goal.tag}` };
            return { target: centreOf(a.rect), allowTeleporter: null };
        }
        if (goal.kind === 'exit') {
            const tiles = goalTiles(goal);
            const hit = nearestTeleporterAt(run.world, tiles, run.state);
            if (!hit) {
                // ⛓ S4 — a PIT exit: walked onto with that one pit exempted from the plan.
                const pit = nearestPitAt(run.world, tiles, run.state);
                if (pit) return { target: tileCentrePoint(pit.tile), allowTeleporter: null, pit: { tx: pit.tx, ty: pit.ty } };
                // ⛓ seedling-js-l57-exit-check — an exit a FIGHT adds (`TentacleBeast.createMouthEntrance`,
                // `LightBossController.endState`): no teleporter stands there until the fight ends. Only the solver
                // fights (`solverGoalFor` → clear-tag, then reach-exit), so with the solver off it is refused by name.
                const fight = typeof fightExitOf === 'function' ? fightExitOf(run, goal) : null;
                if (fight) {
                    if (!solver?.enabled) {
                        return { refused: `level ${goal.level}'s exit at (${fight.exit.x}, ${fight.exit.y}) is the teleporter a `
                            + 'boss fight adds when it ends: only the solver fights it, and the solver mode is off' };
                    }
                    const cell = [Math.floor(fight.exit.x / TILE_SIZE), Math.floor(fight.exit.y / TILE_SIZE)];
                    return { target: tileCentrePoint(cell), allowTeleporter: null, fight };
                }
                return { refused: `level ${goal.level} has no live teleporter or pit on ${tiles.length === 1
                    ? `tile (${tiles[0][0]}, ${tiles[0][1]})` : `any of the tiles ${JSON.stringify(tiles)}`}` };
            }
            // ⛓ S5 — standing latched on the door: the walker steps off it only when IT drives (`walkerStepOff`).
            if (latchedOn(run, hit.index)) return { target: tileCentrePoint(hit.tile), allowTeleporter: hit.index, latched: hit };
            if (stepOff) { stepOff = null; waypoints = null; }
            return { target: tileCentrePoint(hit.tile), allowTeleporter: hit.index };
        }
        return { target: tileCentrePoint(goal.tile), allowTeleporter: null };
    }

    /** ⛓ S5 — the walker's own resolution while latched on the goal door: step OFF it first (see the header). */
    function walkerStepOff(run, r) {
        const hit = r.latched;
        if (stepOff?.run !== run || stepOff.index !== hit.index) {
            const point = stepOffPoint(run, hit.index);
            if (!point) {
                return { refused: `level ${goal.level}: the run stands latched on the teleporter at `
                    + `(${hit.teleporter.x}, ${hit.teleporter.y}) and no cell next to it can be walked to `
                    + '— a crossing needs the player to step off it and back on' };
            }
            stepOff = { run, index: hit.index, point };
            stepOffs += 1;
            waypoints = null;
            emit('step-off', `stepping off the latched teleporter at (${hit.teleporter.x}, ${hit.teleporter.y}) `
                + `to (${point.x}, ${point.y}) — it fires only on an entry`);
        }
        // The goal teleporter stays allowed: the step-off route STARTS on it.
        return { target: stepOff.point, allowTeleporter: hit.index, stepOff: true };
    }

    function done(run) {
        if (goal.kind === 'location') return locationServed ? locationServed(goal) : isCollected(goal.level, goal.tag);
        if (goal.kind === 'tile') {
            return run.level === goal.level && hasArrived(run.state, tileCentrePoint(goal.tile), WALK_TOLERANCE);
        }
        return false; // an exit completes on its crossing (observe)
    }

    return {
        get state() { return state; },
        get reason() { return reason; },
        get goal() { return goal ? { ...goal } : null; },
        get playing() { return playing; },
        get stats() {
            return { plans, driven, walked, planError, declined, retries, retryLog: retryLog.map((r) => ({ ...r })), stepOffs };
        },
        /** ⛓ S1 — true when the last `heldFor` returned the solver's keys. */
        get solverDriving() { return solverDriving; },
        /** ⛓ S2 — true when the last `heldFor` HELD the tick for a solve in flight. */
        get solverHolding() { return solverHolding; },
        /** Replace the goal. `null` clears it. */
        setGoal(next) {
            goal = next ? { ...next } : null;
            waypoints = null;
            sincePlan = Infinity;
            driven = 0;
            walked = 0;
            planError = null;
            declined = null;
            retries = 0;
            sinceDecline = 0;
            retryCause = null;
            retryLog = [];
            stepOff = null;
            stepOffs = 0;
            via = null;
            solver?.clear();
            if (goal) settle(WALK_STATES.WAITING, null);
            else settle(WALK_STATES.IDLE, null);
        },
        play() { playing = true; },
        stop() { playing = false; stepBudget = 0; },
        /** Drive exactly the next page tick, then stand. */
        step() { stepBudget += 1; },
        reset() { playing = false; stepBudget = 0; this.setGoal(null); },
        /**
         * The keys for this tick, or null when the walker is not driving
         * (no goal, paused, settled, or the run is in another level).
         */
        heldFor(run) {
            solverDriving = false;
            solverHolding = false;
            if (!goal || !run) return null;
            if (state === WALK_STATES.DONE || state === WALK_STATES.FAILED) return null;
            if (!playing && stepBudget === 0) return null;
            if (run.level !== goal.level) {
                if (state !== WALK_STATES.WAITING) settle(WALK_STATES.WAITING, `the run is in level ${run.level}`);
                return null;
            }
            // ⛓ TRAILING EQUIP — a done goal whose plan still owes its trailing equip tick plays it first.
            if (done(run) && !solver?.owesTrailingTick?.(run)) { settle(WALK_STATES.DONE, null); return null; }
            let r = resolve(run);
            if (r.refused) { settle(WALK_STATES.FAILED, r.refused); return null; }
            via = r.pit ? 'pit' : 'door';
            if (state !== WALK_STATES.WALKING) settle(WALK_STATES.WALKING, null);
            if (stepBudget > 0) stepBudget -= 1;
            if (walked >= giveUpTicks) {
                settle(WALK_STATES.FAILED, `not reached within ${giveUpTicks} ticks — stalled at `
                    + `(${run.state.x}, ${run.state.y})${planError ? `; the planner said: ${planError}` : ''}`
                    + `${r.latched && stepOff ? `; still latched on the goal teleporter — stepping off to (${stepOff.point.x}, ${stepOff.point.y}) never got there` : ''}`
                    + `${declined ? `; the solver declined: ${declined}` : ''}${solverShare()}`, NO_WAY);
                return null;
            }
            if (solver && declined !== null && retries < retryMax && solver.enabled
                && (retryCause || sinceDecline >= retryAfter)) {
                // ⛓ S2 — the decline-retry policy: a later state may solve (§1.6: W=60 refused, W=150 solved).
                retries += 1;
                const after = retryCause ?? `${sinceDecline} walked tick(s)`;
                retryLog.push({ n: retries, after, declined });
                declined = null;
                retryCause = null;
                sinceDecline = 0;
                reason = `asking the solver again (retry ${retries}/${retryMax}, after ${after})`;
                emit(WALK_STATES.WALKING, reason);
                emit('solver', reason);
            }
            if (solver && declined === null) {
                const s = solver.keysFor(run, goal, r);
                if (s?.solving) {
                    // ⛓ S2 — the room is HELD while the worker thinks: the run does not step, the give-up clock does not run.
                    solverHolding = true;
                    if (stepBudget === 0 && !playing) stepBudget = 1;
                    // ⛓ SHOW THE HOLD — the elapsed time and the limit ride in the note (and, structured, as `hold`):
                    // the first note of a hold is logged by the page; the once-a-second ticks after it are `holdTick`.
                    const live = solver.hold ?? null;
                    const hold = { elapsedMs: live?.elapsedMs ?? null, limitMs: live?.limitMs ?? null,
                        budgetWork: solver.budgetWork ?? 0 };
                    const note = holdNote(hold, hold.budgetWork);
                    if (reason !== note) {
                        const ticking = reason?.startsWith(HOLD_NOTE_PREFIX) === true;
                        reason = note;
                        emit('solver', note, { hold, holdTick: ticking });
                    }
                    return null;
                }
                if (reason?.startsWith(HOLD_NOTE_PREFIX) || reason?.startsWith('asking the solver again')) {
                    reason = null;
                    if (s?.held) emit('solver', null);
                }
                if (s?.held) { driven += 1; solverDriving = true; return s.held; }
                if (s?.failed) { settle(WALK_STATES.FAILED, s.failed, s.cause ? { cause: s.cause } : null); return null; }
                if (s?.declined && s.obstacle?.kind === ARRIVAL_INSIDE_SOLID) {
                    // ⛓ WAVE-6 CONSUMER — the box arrived INSIDE a solid a saved flag still holds: no cardinal hold
                    // moves it, so "walking instead" (and every retry) is a stall to the give-up clock. The goal
                    // FAILS now, by name, with the refusal's obstacle (its `wayOut`) for the host to act on.
                    settle(WALK_STATES.FAILED, `the solver declined — ${s.declined}`, { ...NO_WAY, obstacle: s.obstacle });
                    return null;
                }
                if (s?.declined && s.obstacle?.kind === PRICED_DANGER) {
                    // ⛓ FALLBACK HONESTY (R1) — the refusal names a danger the solver priced: the plain walk has no
                    // model of it and would tank it (measured: L22's wallflyers, 2–35 hits per walk). FAIL, never walk.
                    settle(WALK_STATES.FAILED, `the solver declined — ${s.declined}`, { ...NO_WAY, obstacle: s.obstacle });
                    return null;
                }
                // ⛓ ENCOUNTER LEGS — the same for an encounter: only the solver's executor fights it, so a walk clears nothing.
                // ⛓ seedling-js-l57-exit-check — and for a FIGHT's exit: a walk to its cell fights nothing, so no door opens.
                if (s?.declined && (goal.event || goal.encounter || r.fight)) {
                    // ⛓ EVENT GOALS — only the solver's `clear-tag` can set the game's flag: "walking instead" walks to
                    // the obstacle's cell and clears nothing (measured: L16's rope, no weapon — the walk left by the
                    // arrival door). The goal FAILS now, by the solver's own reason.
                    settle(WALK_STATES.FAILED, `the solver declined — ${s.declined}`, s.obstacle ? { ...NO_WAY, obstacle: s.obstacle } : NO_WAY);
                    return null;
                }
                if (s?.declined) {
                    declined = s.declined;
                    sinceDecline = 0;
                    retryCause = null;
                    // The status carries WHY the solver declined (plan §2.2 step 6) — never silently.
                    reason = `the solver declined — ${declined}; walking instead`
                        + `${retries > 0 ? ` (after ${retries} retr${retries === 1 ? 'y' : 'ies'})` : ''}`;
                    emit(WALK_STATES.WALKING, reason);
                    emit('solver', reason);
                }
            }
            if (r.latched) {
                // The walker drives this tick (no solver, no solver goal, or a decline): it steps off itself.
                r = walkerStepOff(run, r);
                if (r.refused) {
                    settle(WALK_STATES.FAILED, `${r.refused}${declined ? `; the solver declined: ${declined}` : ''}`);
                    return null;
                }
            }
            driven += 1;
            walked += 1;
            if (declined !== null) sinceDecline += 1;
            if (waypoints === null || sincePlan >= replanEvery) {
                try {
                    waypoints = planWaypoints(run.world, run.state, r.target, r.allowTeleporter,
                        { ...livePerVisitOpts(run), snapStart: true, ...(r.pit ? { allowPit: r.pit } : {}) });
                    planError = null;
                } catch (e) {
                    if (!(e instanceof BotDriverV2Error)) throw e;
                    // Mid-transport or a momentary overlap: keep the last plan, retry next tick.
                    planError = e.message.split('\n')[0];
                    waypoints ??= [r.target];
                }
                plans += 1;
                sincePlan = 0;
            }
            sincePlan += 1;
            if (waypoints !== floorOf) { floorOf = waypoints; floor = 0; }
            let wp;
            ({ wp, floor } = nextWaypoint(run.state, waypoints, floor));
            return driveStepHeld(run, wp, WALK_TOLERANCE);
        },
        /** What the tick did — a crossing completes an exit goal, a check a location one. */
        observe({ crossing = null, death = null } = {}) {
            if (!goal || state !== WALK_STATES.WALKING) return;
            // ⛓ S4 — a fall completes a PIT exit only, a door crossing a door exit only.
            if (crossing && goal.kind === 'exit' && crossing.from === goal.level
                    && (crossing.type === 'pit') === (via === 'pit')) {
                settle(WALK_STATES.DONE, null);
                return;
            }
            if (crossing) { waypoints = null; if (declined !== null) retryCause = 'a crossing'; return; }
            if (death) { waypoints = null; sincePlan = Infinity; if (declined !== null) retryCause = 'a death'; }
        },
        /**
         * Exposed for the page's status line. ⛔ ONE LINE BY DESIGN: a solver refusal can run to many lines (the
         * ladder's per-rung reasons); this label shows the reason's first line and says how many it left out. The
         * whole text is `reason` (and a FAILED settle's message), which the host's bot status carries.
         */
        describe() {
            if (!goal) return 'bot: idle';
            const what = goal.kind === 'location' ? (goal.event ? `event flag {${goal.event.tag?.level},${goal.event.tag?.tag}}`
                : goal.encounter ? `the ${goal.encounter.drop?.item} encounter` : `apitem tag ${goal.tag}`)
                : goal.kind === 'exit' ? `door (${goalTiles(goal).map((t) => t.join(', ')).join(' | ')})` : `tile (${goal.tile.join(', ')})`;
            const lines = reason ? String(reason).split('\n') : [];
            const label = lines.length > 1 ? `${lines[0]} (+${lines.length - 1} more line(s))` : (lines[0] ?? null);
            return `bot: ${state} → ${goal.name ?? what} in level ${goal.level}${label ? ` — ${label}` : ''}`
                + `${playing ? '' : ' (paused)'}`;
        },
    };
}
