/**
 * beamWallLane — ⛓⛓⛓ SEEDLING HAMMER-PHASE L104 BEAM LANE WALK: A CORRIDOR ALONG ONE BEAM BAND RIDES THE FLOOR'S WALL
 * ON THE SIDE THE BAND'S FIRING NEVER REACHES, RE-READ EVERY UPDATE (`BEAM_WALL_LANE`, ON by default).
 *
 * ⚖ The user approved the slice on 2026-12-08 (*"L104 band lane walk (Recommended)"*): most of the L103 refusals left
 * behind `PHASE_SERIES_PARTIAL` sit in the gap between `beamtower@208,248`'s band and the row's edge, and fidelity's
 * BEAMLANE steer (`solverBot.beamLaneSteer`) only rides a lane BETWEEN TWO bands.
 *
 * MEASURED (report `seedling-hammer-lane-walk.md` §3): the row the tower guards is 12 px of walkable centre-y, a band
 * blocks 9 of them, and the band's bob moves it by up to 8 px inside one firing — so no fixed y and no single stall
 * rides it, and BEAMLANE (one band: an open-ended interval, held `margin` px off the band and checked for floor at
 * that y) aims nowhere useful. But at every firing the crossing can meet, the band stays on ONE side of the row's
 * middle for the whole firing at most arrivals, so the FAR EDGE of the floor is free for the whole firing. A walk that
 * goes to that edge just before the firing and stays there while it fires, and otherwise walks its corridor, crosses.
 *
 * ON — `beamWallLaneSteer` is `previewWalk`'s `steer` (BEAMLANE's hook; the PHASE arm's call site lives in solverBot):
 *   - FLOOR: the walkable centre-y interval at the waypoint's y, intersected over the x span (player, waypoint, next
 *     waypoint), read off the caller's `floorFree(x, y)` (the planner's obstacle test) in `step` px within `reach` px.
 *   - RELEVANT FIRING: a band whose x span covers the player and whose blocked centre-y (box [y-2, y+3] against the
 *     band, `[r.y-3, r.y+r.h+2]`) meets the floor; the ongoing firing or the next one, read at the update that tests
 *     this tick's keys (`dangerMap.phaseBeamTowerAt`, the timeline the PHASE arm prices), its zone the union over its
 *     remaining updates.
 *   - AIM: when that firing is ongoing or starts within the ticks the walk needs to reach the wall (or the waypoint)
 *     at `speed` px a tick plus `slack`, the aim's y is the floor's edge on the side the zone never reaches (the side
 *     the player is on when both are free), x still advancing; a waypoint on the player's own side of the zone is
 *     walked to plainly; with no free side the walk is plain (and the probe prices it). An intermediate waypoint is
 *     reached at the wall. Otherwise the waypoint itself (`waypointReached`).
 * The PHASE arm (solverBot) previews the corridor with this steer after a stall where the walk stands (0, then the
 * PHASE rung's own grid: 1..period-1 by its step), and keeps the first walk that is CLEAN on its own probe and at the
 * beam's update-exact price (BEAMLANE's crossing rule). No progress partial: an axe or a body ahead stays the stall
 * grid's question. Driven as a lane: its crossing is the walk's arrival.
 *
 * Nothing here reads a level, a coordinate or a class name: the room's beam towers, the arm's visit clock, the
 * caller's floor test and the walk's waypoints.
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s PHASE arm (solverBot), i.e. the page's SOLVE WORKER and node; no
 * main-thread mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_BEAM_WALL_LANE=0`) is the
 * whole page wiring. `withBeamWallLane(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */
import { phaseBeamTowerAt } from './dangerMap.js';
import { waypointReached } from './botDriverV2.js';

// ON with the other five L102-L104 switches (⚖ the maintainer 2026-12-16: on if no route is lost and no hit appears); `SEEDLING_BEAM_WALL_LANE=0` turns it off.
export const BEAM_WALL_LANE = {
    enabled: globalThis.process?.env?.SEEDLING_BEAM_WALL_LANE !== '0',
};
export const BEAM_WALL_LANE_DEFAULT = true;

/**
 * The steer's bounds. `speed`/`slack` are BEAMLANE's crossing price (`BEAM_LANE_RUNG.crossSpeed`/`crossSlack`: the
 * walk from rest covers 0.8–1.55 px a tick, so 0.6 over-counts the lead); `step` is the floor's sampling (a quarter
 * px, under the box's sub-pixel moves); `reach` bounds the floor read (a tile and a half each way: a lane is inside
 * the band's row); `lookAhead` bounds how far ahead a firing is looked for (the lead for `2·reach` px at `speed`).
 */
export const BEAM_WALL_LANE_RUNG = Object.freeze({ speed: 0.6, slack: 2, step: 0.25, reach: 24, lookAhead: 82 });

/** The instrument (ON only): `asked` (lane walks previewed), `kept` (certified), `driven`, and the last 32 rows. */
export const BEAM_WALL_LANE_COUNTS = { asked: 0, kept: 0, driven: 0, rows: [] };

export function resetBeamWallLaneCounts() {
    BEAM_WALL_LANE_COUNTS.asked = 0;
    BEAM_WALL_LANE_COUNTS.kept = 0;
    BEAM_WALL_LANE_COUNTS.driven = 0;
    BEAM_WALL_LANE_COUNTS.rows.length = 0;
}

/** Record one decision (the last 32). */
export function noteBeamWallLane(row) {
    BEAM_WALL_LANE_COUNTS.rows.push(row);
    if (BEAM_WALL_LANE_COUNTS.rows.length > 32) BEAM_WALL_LANE_COUNTS.rows.shift();
}

/** Run `fn` with `BEAM_WALL_LANE` set to `enabled`, restoring the previous value (`withPhaseSeriesPartial`'s shape). */
export function withBeamWallLane(enabled, fn) {
    const was = BEAM_WALL_LANE.enabled;
    BEAM_WALL_LANE.enabled = enabled === true;
    const restore = () => { BEAM_WALL_LANE.enabled = was; };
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

/** The horizontal sides (0 right, 2 left) a tower's `rate` visits — `beamLaneSteer`'s own reading. */
function horizontalSides(h) {
    const out = new Set();
    const rate = Number(h.attrs?.rate ?? 1);
    for (let d = Number(h.attrs?.direction ?? 0), i = 0; i < 4; i += 1, d = (d + rate + 4) % 4) {
        if (d === 0 || d === 2) out.add(d);
    }
    return [...out];
}

/**
 * The walkable centre-y interval containing `y` in column `x` (rounded), within `reach` px, sampled every `step`
 * px with `floorFree(x, y)`; null when `y` itself is not walkable. Exported for the rows.
 */
export function floorIntervalAt(floorFree, x, y, { step = BEAM_WALL_LANE_RUNG.step, reach = BEAM_WALL_LANE_RUNG.reach } = {}) {
    const xr = Math.round(x);
    const yr = Math.round(y / step) * step;
    if (!floorFree(xr, yr)) return null;
    let lo = yr;
    while (lo - step >= yr - reach && floorFree(xr, lo - step)) lo -= step;
    let hi = yr;
    while (hi + step <= yr + reach && floorFree(xr, hi + step)) hi += step;
    return { lo, hi };
}

/**
 * The aim's y for a relevant firing whose zone (blocked centre-y over its remaining updates) is `zone`, inside the
 * floor interval `floor`, for a player at `y`: the floor's far edge from the zone (the player's side of the zone's
 * middle when both edges are free), or null when the zone leaves no free centre-y on either side. Pure; exported for
 * the rows.
 */
export function wallSideOf(floor, zone, y) {
    const below = floor.hi > zone.hi;
    const above = zone.lo > floor.lo;
    if (!below && !above) return null;
    if (below && (!above || y > (zone.lo + zone.hi) / 2)) return floor.hi;
    return floor.lo;
}

/**
 * The steer (`previewWalk`'s `steer`: `(state, wp, tick, intermediate) => true | {x, y}`), or null when a tower's live
 * `y` is unknown (no visit clock, no `Game.time`). `towers` are the room's beam towers, `clock` the PHASE arm's visit
 * clock, `wps` the corridor, `floorFree(x, y)` the caller's floor test (true: the box fits there).
 */
export function beamWallLaneSteer(run, towers, clock, tolerance, wps, floorFree, rung = BEAM_WALL_LANE_RUNG) {
    for (const h of towers) if (phaseBeamTowerAt(run, h, clock, run.ticksCompleted + 1) === null) return null;
    const sides = towers.map(horizontalSides);
    const memo = new Map();
    const free = (x, y) => {
        const k = `${x},${y}`;
        if (!memo.has(k)) memo.set(k, floorFree(x, y));
        return memo.get(k);
    };
    // a walk asks the same columns every update, so each interval (`floorIntervalAt` reads only these two) is kept too
    const intervals = new Map();
    const intervalAt = (x, y) => {
        const xr = Math.round(x);
        const row = Math.round(y / rung.step);
        if (!intervals.has(xr)) intervals.set(xr, new Map());
        const column = intervals.get(xr);
        if (!column.has(row)) column.set(row, floorIntervalAt(free, xr, row * rung.step, rung));
        return column.get(row);
    };
    const spanFloor = (a, b, y) => {
        let iv = null;
        for (let x = a; ; x = Math.min(b, x + 4)) {
            const c = intervalAt(x, y);
            if (!c) return iv;
            iv = iv ? { lo: Math.max(iv.lo, c.lo), hi: Math.min(iv.hi, c.hi) } : c;
            if (x >= b) return iv;
        }
    };
    // each horizontal band firing on update `u`: {xl, xr, zl, zh}, its x span and the centre-y it blocks
    const firings = new Map();
    const firingsAt = (u) => {
        if (firings.has(u)) return firings.get(u);
        const out = [];
        towers.forEach((h, i) => {
            const at = phaseBeamTowerAt(run, h, clock, u);
            for (const d of sides[i]) {
                if (at.rect === null || at.direction !== d) continue;
                const r = at.band(d);
                out.push({ xl: r.x, xr: r.x + r.w, zl: r.y - 3, zh: r.y + r.h + 2 });
            }
        });
        firings.set(u, out);
        return out;
    };
    /** The relevant firing from update `t` on (ongoing, or the next to start within `lookAhead`): {start, lo, hi}. */
    const firingFrom = (t, xL, xR, floor) => {
        let start = null;
        let lo = Infinity;
        let hi = -Infinity;
        for (let u = t; u <= t + 2 * rung.lookAhead; u += 1) {
            if (start === null && u > t + rung.lookAhead) break;
            let any = false;
            for (const { xl, xr, zl, zh } of firingsAt(u)) {
                if (xl > xR || xr < xL || zh < floor.lo || zl > floor.hi) continue;
                any = true;
                lo = Math.min(lo, zl);
                hi = Math.max(hi, zh);
            }
            if (any) start ??= u;
            else if (start !== null) break;
        }
        return start === null ? null : { start, lo, hi };
    };
    return (st, wp, tick, intermediate) => {
        const plain = () => (waypointReached(st, wp, tolerance, intermediate) ? true : wp);
        const i = wps.indexOf(wp);
        const xs = [st.x, wp.x, ...(i >= 0 && i + 1 < wps.length ? [wps[i + 1].x] : [])];
        // the LANE's floor: the waypoint's own floor over the walk's x span; HERE: the player's, when outside it
        const row = spanFloor(Math.min(...xs), Math.max(...xs), wp.y);
        const inRow = row !== null && st.y >= row.lo && st.y <= row.hi;
        const here = inRow ? row : intervalAt(st.x, st.y);
        const lane = row ?? here;
        if (!lane) return plain();
        const f = firingFrom(tick, st.x - 2, st.x + 2, here && row
            ? { lo: Math.min(here.lo, row.lo), hi: Math.max(here.hi, row.hi) } : lane);
        if (!f) return plain();
        if ((wp.y < f.lo && st.y < f.lo) || (wp.y > f.hi && st.y > f.hi)) return plain();
        const soon = (d) => f.start <= tick + Math.ceil(d / rung.speed) + rung.slack;
        const aim = (y) => {
            if (intermediate && Math.abs(st.x - wp.x) <= tolerance && Math.abs(st.y - y) <= 1) return true;
            return { x: inRow || row === null ? wp.x : st.x, y };
        };
        const hold = () => ({ x: inRow ? wp.x : st.x, y: st.y });
        if (st.y < f.lo || st.y > f.hi) {
            // OUTSIDE the zone, the waypoint across it or inside it
            const up = st.y < f.lo;
            if (up ? wp.y > f.hi : wp.y < f.lo) return soon(up ? f.hi - st.y : st.y - f.lo) ? hold() : plain();
            const near = up ? lane.lo : lane.hi;
            if (up ? near < f.lo : near > f.hi) return aim(near); // the lane on the player's side: ride its edge
            const far = up ? lane.hi : lane.lo;
            if ((up ? far > f.hi : far < f.lo) && !soon(Math.abs(far - st.y))) return aim(far);
            return hold();
        }
        // INSIDE the zone: out to the free edge before the firing (the waypoint past the zone: plainly, when in time)
        const wall = wallSideOf(lane, f, st.y);
        const clear = wp.y < f.lo ? st.y - f.lo : (wp.y > f.hi ? f.hi - st.y : Infinity);
        if (!soon(clear)) return plain();
        if (wall === null) return plain();
        if (!soon(Math.abs(wall - st.y))) return plain();
        return aim(wall);
    };
}
