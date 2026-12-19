/**
 * axeHubHug — ⛓⛓⛓ SEEDLING HAMMER-PHASE AXE HUB HUG: THE AXE ARM'S CORRIDOR, PULLED TOWARD THE HUB IT BENDS ROUND
 * (`AXE_HUB_HUG`, ON by default since 2026-12-16).
 *
 * ⚖ The user approved the slice on 2026-12-06 (*"L75→L71 spinning-axe wall (Recommended)"*): whole-game re-measure-15's
 * next wall, the L75 → L71 exit, where the combat ladder is EXHAUSTED on one spinning axe at every budget.
 *
 * MEASURED (report `seedling-hammer-axe-l75.md` §3, §5): the corridor the AXE arm stalls is the planner's, whose
 * waypoints are A* TILE CENTRES (the string-pull keeps points of that list and never moves one). Where the only way
 * bends round the axe's hub (a U), a tile-centre corridor walks the outside of every tile of the U, so it stays in
 * the blade's reach longer, and the blade — which laps a walk that turns with it — leaves a narrower phase window:
 * on the witness room, 5 clean doorstep stalls of 60 for the tile-centre corridor against 22 of 60 for the same
 * corridor pulled toward the hub (the room's chasers removed). With the chasers in, a stall long enough to reach
 * the tile-centre window is caught by a chaser, and the pulled corridor's window opens at the doorstep. The game
 * crosses hitless on the pulled corridor (the report's game witness); no rung offered it: the stall search varies
 * only time, and the bent-via search varies only which TILE CENTRES the corridor visits.
 *
 * ON: one more candidate for the AXE arm's stall search (`axeStall`), asked after the planner's corridor and before
 * the bent-via search: the same corridor with each INTERIOR bend inside an axe's reach (the point, the one before it and
 * the one after it all within the blade's length of that hub) moved toward the hub,
 * as far as `maxPull` px allows while the waypoint stays clear of the hub (`hubClear`) and both its legs stay clear
 * by the planner's own leg test (`clearLeg`, the caller's `controllerPathClear`). Points out of every axe's reach,
 * and the corridor's LAST point (the aim), never move. Nothing else changes: the candidate is previewed, probed and
 * stalled by `axeStall` exactly as the planner's corridor is, and driven by the same code.
 *
 * Nothing here reads a level, a coordinate or a class name: the axes the probe named, the corridor, the caller's
 * leg test, and `SPINNING_AXE`'s geometry (the model's own reach and hub size).
 *
 * ⚖ ON BY DEFAULT since the maintainer's 2026-12-16 ruling (with `BULB_SHOVE`, the L74/L75 pair): it lands ON only if no
 * route of the sweeps and surveys is lost and no new hit appears (the node measures: report `seedling-hammer-l74-l75.md`).
 * `SEEDLING_AXE_HUB_HUG=0` turns it OFF in a node process.
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s ladder (solverBot), i.e. the page's SOLVE WORKER and node; no
 * main-thread mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_AXE_HUB_HUG=0`) is the whole
 * page wiring. `withAxeHubHug(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */
import { SPINNING_AXE } from './solverView.js';
import { controllerPathClear } from './botDriverV2.js';

export const AXE_HUB_HUG = {
    enabled: globalThis.process?.env?.SEEDLING_AXE_HUB_HUG !== '0',
    /** the farthest a waypoint moves toward the hub, px (a tile centre's slack is half a tile each way) */
    maxPull: 16,
    /** the clearance kept between a pulled point and the hub's own hit rect, px (the player box's half-diagonal and a pixel) */
    hubMargin: 5,
    /** the crossing's preview bound per ask (AXETIMING's `maxPreviews`) */
    maxPreviews: 3600,
    /** the entry waypoint's shifts across its approach leg, px, in the order asked (a tile centre's box slack is ±6) */
    entryShifts: Object.freeze([0, -2, 2, -4, 4, -6, 6]),
};
export const AXE_HUB_HUG_DEFAULT = true;

/** The instrument (ON only): `asked`, `pulled` (corridors with a moved point), `crossed` (crossings driven). */
export const AXE_HUB_HUG_COUNTS = { asked: 0, pulled: 0, crossed: 0, rows: [] };

export function resetAxeHubHugCounts() {
    AXE_HUB_HUG_COUNTS.asked = 0;
    AXE_HUB_HUG_COUNTS.pulled = 0;
    AXE_HUB_HUG_COUNTS.crossed = 0;
    AXE_HUB_HUG_COUNTS.rows.length = 0;
}

/** Record one decision (the last 32). */
export function noteAxeHubHug(row) {
    AXE_HUB_HUG_COUNTS.rows.push(row);
    if (AXE_HUB_HUG_COUNTS.rows.length > 32) AXE_HUB_HUG_COUNTS.rows.shift();
}

/** Run `fn` with `AXE_HUB_HUG` set to `enabled`, restoring the previous value (`withBulbShove`'s shape). */
export function withAxeHubHug(enabled, fn) {
    const was = AXE_HUB_HUG.enabled;
    AXE_HUB_HUG.enabled = enabled === true;
    const restore = () => { AXE_HUB_HUG.enabled = was; };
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

/** Is `p` farther than `hubMargin` from every axe's hub rect (`SPINNING_AXE.endRectSide` square round `(cx, cy)`)? */
function hubClear(p, axes) {
    const h = SPINNING_AXE.endRectSide / 2 + AXE_HUB_HUG.hubMargin;
    return axes.every((a) => Math.abs(p.x - a.cx) > h || Math.abs(p.y - a.cy) > h);
}

/**
 * The corridor `wps` (`[{x, y}, …]`, the walk's waypoints, the aim last) with every waypoint inside an axe's reach
 * pulled toward the nearest such hub: the largest whole pull `d` in `maxPull … 1` whose point is `hubClear` and whose
 * legs from the (already pulled) previous point and to the next original point are `clearLeg(a, b)`. `from` is where
 * the walk stands (the first leg's start). Returns `{wps, moved}` — `moved` the number of points that moved — or null
 * when no point moved (the candidate would be the planner's corridor again).
 *
 * `axes` are `{cx, cy}` hubs (the probe's `hit.sources[].axe`). Pure: reads nothing but its arguments.
 */
export function hubHugCorridor(wps, from, axes, clearLeg) {
    if (!Array.isArray(wps) || wps.length < 2 || axes.length === 0) return null;
    const reach = SPINNING_AXE.length + AXE_HUB_HUG.hubMargin;
    const out = [];
    let prev = from;
    let moved = 0;
    for (let i = 0; i < wps.length; i += 1) {
        const w = wps[i];
        const next = wps[i + 1] ?? null;
        let pick = { x: w.x, y: w.y };
        // ⛔ only an INTERIOR bend: the point before it (the walk's start for the first) and the original point after it
        // are in the same axe's reach too. An entry or exit point carries the approach line, which other dangers price.
        const inReach = (p, a) => p !== null && Math.hypot(p.x - a.cx, p.y - a.cy) <= reach;
        const near = i === wps.length - 1 ? null : axes
            .map((a) => ({ a, d: Math.hypot(w.x - a.cx, w.y - a.cy) }))
            .filter((r) => r.d <= reach && r.d > 0 && inReach(i === 0 ? from : wps[i - 1], r.a) && inReach(next, r.a))
            .sort((p, q) => p.d - q.d)[0] ?? null;
        if (near) {
            const ux = (near.a.cx - w.x) / near.d;
            const uy = (near.a.cy - w.y) / near.d;
            for (let d = Math.min(AXE_HUB_HUG.maxPull, Math.floor(near.d)); d >= 1; d -= 1) {
                const c = { x: Math.round(w.x + ux * d), y: Math.round(w.y + uy * d) };
                if (!hubClear(c, axes)) continue;
                if (!clearLeg(prev, c)) continue;
                if (next !== null && !clearLeg(c, next)) continue;
                pick = c;
                break;
            }
        }
        if (pick.x !== w.x || pick.y !== w.y) moved += 1;
        out.push({ ...w, x: pick.x, y: pick.y });
        prev = pick;
    }
    return moved > 0 ? { wps: out, moved } : null;
}

/** The planner's own leg test (`controllerPathClear`) bound to one world, teleporter rule and plan options. */
export function planLegClear(world, allowTeleporter, planOpts) {
    return (a, b) => controllerPathClear(world, a, b, allowTeleporter, planOpts);
}

/**
 * The pass-through steer (`previewWalk`'s `steer`): an INTERMEDIATE waypoint is reached once the player is within
 * `tolerance` of it on both axes, moving or not; the walk's last one keeps `isReached` (the caller's `waypointReached`,
 * the full stop). MEASURED (report §4): the walk's full stop at every waypoint costs the witness corridor 31–33 ticks
 * inside the blade's reach — more than the U's whole phase window.
 */
export function passThroughSteer(tolerance, isReached) {
    return (st, wp, _tick, intermediate) => {
        if (intermediate) return Math.abs(wp.x - st.x) <= tolerance && Math.abs(wp.y - st.y) <= tolerance ? true : wp;
        return isReached(st, wp) ? true : wp;
    };
}

/**
 * ⛓ THE ENTRY, ACROSS ITS TILE. The pulled corridor `wps` with its ENTRY waypoint (the first one inside a named axe's
 * reach, where the approach leg ends) moved `k` px across the approach leg, for each `k` of `AXE_HUB_HUG.entryShifts`
 * whose point keeps both its legs `clearLeg`. MEASURED (report §5): the bodies that guard the approach (L75's lava
 * runners) meet a stall or a walk at one x of the planner's tile column and miss it 2–4 px over, so the tile CENTRE is
 * one stance of several the box fits, not the only one. Returns `[{wps, entry: k}, …]`, the unshifted first.
 */
export function entryShifts(wps, from, axes, clearLeg) {
    const reach = SPINNING_AXE.length + AXE_HUB_HUG.hubMargin;
    const e = wps.findIndex((w) => axes.some((a) => Math.hypot(w.x - a.cx, w.y - a.cy) <= reach));
    if (e < 0 || e === wps.length - 1) return [{ wps, entry: 0 }];
    const prev = e === 0 ? from : wps[e - 1];
    const w = wps[e];
    const len = Math.hypot(w.x - prev.x, w.y - prev.y) || 1;
    const px = -(w.y - prev.y) / len;
    const py = (w.x - prev.x) / len;
    const out = [];
    for (const k of AXE_HUB_HUG.entryShifts) {
        if (k === 0) { out.push({ wps, entry: 0 }); continue; }
        const c = { ...w, x: Math.round(w.x + px * k), y: Math.round(w.y + py * k) };
        if (!hubClear(c, axes) || !clearLeg(prev, c) || !clearLeg(c, wps[e + 1])) continue;
        out.push({ wps: [...wps.slice(0, e), c, ...wps.slice(e + 1)], entry: k });
    }
    return out;
}

/**
 * ⛓ THE CROSSING. Each candidate corridor (`entryShifts` of the hub-pulled one), walked with `passThroughSteer`, from a
 * stall at the doorstep (the last sample before the walk enters any named axe's reach) or one of `offsets` earlier
 * walk-offsets `step` samples apart, of `0 … period − 1` ticks, each previewed until the walk has been in reach and left
 * it past the waypoint the unstalled walk heads for after its LAST in-reach sample (AXETIMING's `leftFor`: a U leaves
 * and re-enters the reach), and certified by the caller's `clean(samples)` (the probe's own predicate over EVERY
 * danger: the bodies, the chains, the axes). The first certified candidate wins (candidate order, then offset, then
 * stall), so the answer is a function of the inputs.
 *
 * The caller supplies the run-bound pieces: `preview(wps, {stall, stopWhen, steer})` (`previewWalkOrDeath` with the
 * walk's strike policy), `inReach(sample)`, `clean(samples)`, `ask()` (false = stop: the preview bound or the deadline).
 * `axeHitAt(sample, i)` (optional: null = no screen) prices sample `i` of a walk against the named axes on their own
 * clock (the caller's `axeHitsPlayer` at the visit's update count); `rest` is the stall that brings the walk to rest.
 *
 * Returns `{crossing: {wps, entry, stall, walk, upto}, why, previews}`; `crossing` null with `why` when none is clean.
 */
export function hubHugCrossing({ candidates, preview, inReach, clean, ask, steer, period, offsets, step, rest = 0, axeHitAt = null }) {
    let previews = 0;
    const whys = [];
    for (const { wps, entry } of candidates) {
        if (!ask()) return { crossing: null, why: `stopped (the preview bound or the deadline) after ${previews} preview(s)`, previews };
        previews += 1;
        const base = preview(wps, { steer });
        if (base.truncated?.kind === 'death') { whys.push(`entry ${entry}: ${base.truncated.why}`); continue; }
        const sm = base.samples;
        const firstIn = sm.findIndex(inReach);
        if (firstIn < 0) { whys.push(`entry ${entry}: the walk never enters the reach`); continue; }
        let lastIn = -1;
        sm.forEach((s, i) => { if (inReach(s)) lastIn = i; });
        const exitWp = lastIn + 1 < sm.length ? sm[lastIn + 1].wp : Infinity;
        const door = Math.max(0, firstIn - 1);
        const stopWhen = () => {
            let seen = false;
            return (s) => {
                if (inReach(s)) { seen = true; return false; }
                return seen && s.wp >= exitWp;
            };
        };
        for (let k = 0; k < offsets; k += 1) {
            const at = door - k * step;
            if (at < 0) break;
            let screen = null;
            for (let ticks = 0; ticks < period; ticks += 1) {
                // ⛓ THE SCREEN (`axeStall`'s): once a `rest`-tick stall has brought the player to rest, a longer stall
                // is the same walk shifted; its samples are priced against the axes by arithmetic, and only a stall
                // that passes is previewed for real (and certified against every danger).
                if (screen && ticks > rest) {
                    const shift = ticks - rest;
                    const still = screen[at + rest - 1];
                    let hitAxe = false;
                    for (let i = at; i < screen.length + shift && !hitAxe; i += 1) {
                        const p = i < at + rest ? screen[i] : (i < at + ticks ? still : screen[i - shift]);
                        if (axeHitAt(p, i)) hitAxe = true;
                    }
                    if (hitAxe) continue;
                }
                if (!ask()) return { crossing: null, why: `stopped (the preview bound or the deadline) after ${previews} preview(s)`, previews };
                previews += 1;
                const walk = preview(wps, { steer, stopWhen: stopWhen(), ...(ticks > 0 ? { stall: { at, ticks } } : {}) });
                if (ticks === rest && rest > 0 && axeHitAt !== null) {
                    const sm2 = walk.samples;
                    const resting = walk.truncated?.kind !== 'death' && sm2.length > at + rest
                        && sm2[at + rest - 1].x === sm2[at + rest - 2]?.x && sm2[at + rest - 1].y === sm2[at + rest - 2]?.y;
                    if (resting) screen = sm2;
                }
                if (walk.truncated?.kind === 'death' || walk.truncated?.kind === 'stalled') continue;
                if (walk.samples.length < at + ticks + 1) continue;
                if (!walk.samples.some(inReach)) continue;
                if (!clean(walk.samples)) continue;
                const upto = walk.truncated?.kind === 'stopped' ? walk.samples.length - 1 : walk.samples.length;
                return { crossing: { wps, entry, stall: { at, ticks }, walk, upto }, why: null, previews };
            }
        }
        whys.push(`entry ${entry}: no stall of 0..${period - 1} at the doorstep (sample ${door}) or ${offsets - 1} earlier `
            + `walk-offset(s) (step ${step})`);
    }
    return { crossing: null, why: `no pulled corridor crosses the reach clean (${whys.join('; ')})`, previews };
}
