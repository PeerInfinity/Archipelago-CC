/**
 * wallLaneLeashStall — ⛓⛓⛓ SEEDLING HAMMER-PHASE L102 FLYER AT THE DOORSTEP: THE PHASE ARM'S WALL-LANE WAIT IS TAKEN
 * WHERE NO CHASER CAN REACH IT, AND THE WALK IS STEERED ONLY FROM THE BAND'S DOORSTEP ON (`WALL_LANE_LEASH_STALL`, OFF).
 *
 * ⚖ The user approved the slice on 2026-12-09 (*"(b) L102 flyer (Recommended)"*): measure first, switch-guarded OFF.
 *
 * MEASURED (report `seedling-hammer-l102-flyer.md` §3): on a corridor that descends past a chaser that flies through
 * walls and drops on a standing player (`flyer`), then along one beam band's row, `BEAM_WALL_LANE`'s walk loses to the
 * chaser, not to the band:
 *   - its steer is on for the whole corridor, and its "hold" (wait for the firing to pass) is taken wherever the steer
 *     first sees the firing as soon — at the descent's top, ~60 px above the band, under the chaser's home — and every
 *     stand there longer than the chaser's catch is hit by its drop;
 *   - its stall grid stands where the walk stands now for 0..period-1 ticks — but a band's side per firing follows
 *     `Game.time`, not the fire period, so one period of stalls does not see every lane.
 * A scripted walk that (1) waits at the arrival, OUTSIDE every chaser's leash, for 0..2·period ticks, (2) walks the
 * corridor PLAINLY to the band's doorstep (the last sample before the hit's own phase reach), and (3) only then rides the
 * wall lane, with the solver's own answer for the rest, solves 160 of the leg's 180 arrival phases.
 *
 * ON — inside `solveSegment`'s PHASE arm (solverBot), after `BEAM_WALL_LANE`'s grid kept nothing (same gate: every
 * reason a beam tower's beam, not axis-aligned, no dodge, not tripped):
 *   - THE STANCE is where the walk stands now; it is asked only when every live chaser is outside its own leash of it
 *     (`ENEMY_CLASSES[tag].aggro.range`, centre to centre, `leashSafe`): a wait there wakes nothing;
 *   - THE DOORSTEP: the plain walk's last sample before its first sample inside the reach of the hit's own phase sources
 *     (`phaseHazardCanReach`, the PHASE arm's own doorstep test);
 *   - THE WALK: the corridor with the doorstep inserted before the waypoint it lies on, walked plainly up to it
 *     (`gatedSteer`) and on with the wall-lane steer, after a stall at the stance of 0..`periods`·period-1 ticks (one
 *     deadline ask each);
 *   - KEPT, the first stall whose walk is clean (probe and `hitsPhase`) PAST THE HIT: up to the first sample, after it
 *     entered the hit sources' reach, that is outside it again — driven as a partial up to there, after which the walk
 *     RE-PLANS from where it stands (`{ escalations }`, no stale waypoints); else a walk clean to its end (a lane); else
 *     the PHASE arm's own progress rule (first danger no phase source, past the last reachable sample).
 * ⚠ MEASURED VERDICT (report §3–§5): on the witness leg ON solves 108 of 180 phases against OFF's 120 — 40 gained, 52
 * lost, no hits either side. The loss is the selection: the first clean stall commits the walk, and whether the rest
 * solves depends on the NEXT hazard's clock at the cut (the leg's axe), which this arm does not read. Not landable as
 * built; kept OFF as the measured shape.
 * Nothing here reads a level, a coordinate or a class name: the room's chasers and their census leash, the hit's phase
 * sources, the corridor, the PHASE rung's own `period`.
 * ⛓ THE THREAD: read inside `solveSegment`'s PHASE arm (solverBot), i.e. the page's SOLVE WORKER and node; no main-thread
 * mapper reads it (`?seedlingSolverEnv=SEEDLING_WALL_LANE_LEASH_STALL=1`). `withWallLaneLeashStall(enabled, fn)` for a
 * row or a witness. OFF nothing here is read.
 */
import { waypointReached } from './botDriverV2.js';

export const WALL_LANE_LEASH_STALL = {
    enabled: globalThis.process?.env?.SEEDLING_WALL_LANE_LEASH_STALL === '1',
};
export const WALL_LANE_LEASH_STALL_DEFAULT = false;

/** The stall grid at the stance: 0..`periods`·period-1 ticks by `step` (the band's side follows `Game.time`). */
export const WALL_LANE_LEASH_STALL_RUNG = Object.freeze({ periods: 2, step: 1 });

/** The instrument (ON only): `asked` (stances asked), `unsafe` (stances refused by a leash), `previews`, `kept`, `driven`. */
export const WALL_LANE_LEASH_STALL_COUNTS = { asked: 0, unsafe: 0, previews: 0, kept: 0, driven: 0, rows: [] };

export function resetWallLaneLeashStallCounts() {
    Object.assign(WALL_LANE_LEASH_STALL_COUNTS, { asked: 0, unsafe: 0, previews: 0, kept: 0, driven: 0 });
    WALL_LANE_LEASH_STALL_COUNTS.rows.length = 0;
}

/** Record one decision (the last 32). */
export function noteWallLaneLeashStall(row) {
    WALL_LANE_LEASH_STALL_COUNTS.rows.push(row);
    if (WALL_LANE_LEASH_STALL_COUNTS.rows.length > 32) WALL_LANE_LEASH_STALL_COUNTS.rows.shift();
}

/** Run `fn` with `WALL_LANE_LEASH_STALL` set to `enabled`, restoring the previous value. */
export function withWallLaneLeashStall(enabled, fn) {
    const was = WALL_LANE_LEASH_STALL.enabled;
    WALL_LANE_LEASH_STALL.enabled = enabled === true;
    const restore = () => { WALL_LANE_LEASH_STALL.enabled = was; };
    try {
        const out = fn();
        if (out && typeof out.then === 'function') return out.finally(restore);
        restore();
        return out;
    } catch (e) {
        restore();
        throw e;
    }
}

/**
 * Is `at` outside every live chaser's leash? `chasers` are the run's live bodies (`{tag, x, y, dying?, destroy?}`),
 * `leashOf(tag)` the census leash (null: not a chaser). Returns `{safe, by}` — `by` the first body whose leash holds it.
 */
export function leashSafe(chasers, at, leashOf) {
    for (const c of chasers ?? []) {
        if (c.dying || c.destroy) continue;
        const leash = leashOf(c.tag);
        if (typeof leash !== 'number') continue;
        if (Math.hypot(c.x - at.x, c.y - at.y) <= leash) return { safe: false, by: c.id ?? c.tag };
    }
    return { safe: true, by: null };
}

/**
 * The doorstep: the last sample index before the first sample at or after `from` for which `inReach(sample)` holds
 * (the hit's own phase reach); null when no sample is in reach, or the first one is the walk's first.
 */
export function doorstepOf(samples, inReach, from = 0) {
    const first = samples.findIndex((sm, i) => i >= from && inReach(sm));
    if (first <= 0) return null;
    return first - 1;
}

/**
 * The wall-lane `steer`, OFF on the waypoints `upTo` (the corridor up to and including the doorstep): those are walked
 * plainly, the rest steered.
 */
export function gatedSteer(steer, upTo, tolerance) {
    const plain = new Set(upTo);
    return (st, wp, tick, intermediate) => (plain.has(wp)
        ? (waypointReached(st, wp, tolerance, intermediate) ? true : wp)
        : steer(st, wp, tick, intermediate));
}
