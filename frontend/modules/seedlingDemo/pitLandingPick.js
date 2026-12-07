/**
 * pitLandingPick — ⛓⛓⛓ SEEDLING HAMMER-PHASE L16 PIT: A PIT CROSSING WHOSE LANDING IS HIT TAKES A SIBLING PIT TILE
 * OF THE SAME LEVEL WHOSE LANDING IS CLEAR (`PIT_LANDING_PICK`, OFF).
 *
 * ⚖ The user approved the slice on 2026-12-07 (*"Measure other pit tiles (Recommended)"*): measure first; a rung only
 * if a clear tile exists, switch OFF. Report: `CC/docs/cloud-reports/seedling-hammer-l16-pit.md`.
 *
 * THE GAME FACT (`Player.checkFallingInPit`, `Player.as:481-506`; `playerPhysicsV2`'s THE PIT TRANSPORT): every pit of a
 * level falls to the same level (its one `control` block), and the landing is the pit tile's centre less the block's
 * offset, snapped to a tile. So two pit tiles of one level are the same crossing with DIFFERENT landing tiles. The
 * arrival is a new `Game`, so the destination's bodies start from their spawns whatever tick the fall began, and the
 * descent and bounce are fixed-length with no input: a chaser that reaches the landing tile in those ticks hits the
 * player on the landing tick, and neither the drop tick nor any key after the swap changes that. Only the TILE does.
 *
 * MEASURED (the report § 3): L16's seven pit tiles, route steps 24 and 141, the model and the wasm game agreeing on all
 * 14 tapes — three landings are hit (by `bob@96,32` or `bob@112,80`), four are clear.
 *
 * ON: `solveSegment`'s `reach-pit` goal (solverBot, the one call site), when the segment has a rewind (`forkRun`):
 *   1. the goal's own pit, as today (`execReachPit`);
 *   2. if that attempt billed a hit IN THE DESTINATION LEVEL (`landingHits`: the hit came after the swap), each
 *      SIBLING (`pitLandingSiblings`: another pit tile of the level that `fallDestination` sends to the same level;
 *      nearest the goal tile first, at most `maxSiblings`) is tried from the same tick on the rewind: its walk, its
 *      fall, its coast, exactly the goal's executor with the sibling's tile;
 *   3. a sibling is ACCEPTABLE when its attempt solved, billed no hit at all from the rewind tick on, ended in the goal's
 *      destination level, and its landing reaches the goal's own landing tile by a static tile path in that level
 *      (`planTilePath`) — the same place for every later goal, by the planner's own map;
 *   4. the acceptable sibling to drive (`pickPitLanding`): one whose landing stays clear for `settleTicks` idle ticks on
 *      a fork (the next leg's first ticks, not this goal's) first, then the fewest ticks, then the sibling order; none
 *      → the goal's own attempt stands, byte-identical to OFF.
 * The reach-pit record of a picked sibling carries `landingPick: {goal, tile, hits, tried}`.
 *
 * No-hit logic: a sibling that bills a hit is never taken. Nothing here reads a level, a coordinate or a class name:
 * the level's own pit tiles, its control block, the run's own hit ledger.
 *
 * ⛓ THE THREAD: read inside `solveSegment` (solverBot), i.e. the page's SOLVE WORKER and node; no main-thread mapper
 * reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=1`) is the whole page wiring.
 * `withPitLandingPick(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */

export const PIT_LANDING_PICK = {
    enabled: globalThis.process?.env?.SEEDLING_PIT_LANDING_PICK === '1',
    /** the sibling pit tiles tried at most */
    maxSiblings: 8,
    /** the landing's look-ahead: idle ticks after the landing, on a fork, whose hits rank a sibling LAST */
    settleTicks: 60,
};
export const PIT_LANDING_PICK_DEFAULT = false;

/** The instrument (ON only): `asked` (a landing hit seen), `tried` (sibling attempts), `picked`, and the last 32 rows. */
export const PIT_LANDING_PICK_COUNTS = { asked: 0, tried: 0, picked: 0, rows: [] };

export function resetPitLandingPickCounts() {
    PIT_LANDING_PICK_COUNTS.asked = 0;
    PIT_LANDING_PICK_COUNTS.tried = 0;
    PIT_LANDING_PICK_COUNTS.picked = 0;
    PIT_LANDING_PICK_COUNTS.rows.length = 0;
}

export function notePitLandingPick(row) {
    PIT_LANDING_PICK_COUNTS.rows.push(row);
    if (PIT_LANDING_PICK_COUNTS.rows.length > 32) PIT_LANDING_PICK_COUNTS.rows.shift();
}

/** Run `fn` with `PIT_LANDING_PICK` set to `enabled`, restoring the previous value (`withWandChaserWindow`'s shape). */
export function withPitLandingPick(enabled, fn) {
    const was = PIT_LANDING_PICK.enabled;
    PIT_LANDING_PICK.enabled = enabled === true;
    const restore = () => { PIT_LANDING_PICK.enabled = was; };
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
 * The hits of `hits` (a `playerHits` ledger) from index `from` on that landed in `level` — the destination's, i.e.
 * after the swap. Each as `{t, level, source, id}`.
 */
export function landingHits(hits, from, level) {
    return (hits ?? []).slice(from).filter((h) => h.level === level)
        .map((h) => ({ t: h.t, level: h.level, source: h.source ?? null, id: h.id ?? null }));
}

/**
 * The sibling pit tiles of `world` for a crossing aimed at `goalPit` (`{tx, ty}`): every OTHER pit tile whose
 * `fallTo(centre)` names the same level as the goal's (`fallTo` throws or returns null for a lethal pit: skipped),
 * ordered by distance from the goal tile, then `ty`, then `tx` (a fixed order: an emitted tape is an artifact), at most
 * `max` of them. Returns `{tx, ty, cx, cy}` rows.
 */
export function pitLandingSiblings(world, goalPit, fallTo, max = PIT_LANDING_PICK.maxSiblings) {
    const tiles = world?.pitTiles ?? [];
    const centre = (p) => ({ x: p.rect.x + p.rect.w / 2, y: p.rect.y + p.rect.h / 2 });
    const levelOf = (p) => {
        try { return fallTo(centre(p)) ?? null; } catch { return null; }
    };
    const own = tiles.find((p) => p.tx === goalPit.tx && p.ty === goalPit.ty);
    if (!own) return [];
    const to = levelOf(own);
    if (to === null) return [];
    return tiles
        .filter((p) => !(p.tx === goalPit.tx && p.ty === goalPit.ty) && levelOf(p) === to)
        .map((p) => ({ tx: p.tx, ty: p.ty, ...(({ x, y }) => ({ cx: x, cy: y }))(centre(p)),
            d: Math.hypot(p.tx - goalPit.tx, p.ty - goalPit.ty) }))
        .sort((a, b) => a.d - b.d || a.ty - b.ty || a.tx - b.tx)
        .slice(0, Math.max(0, max | 0))
        .map(({ tx, ty, cx, cy }) => ({ tx, ty, cx, cy }));
}

/**
 * The attempt of `tries` (`{ok, ticks, settleHits}` rows, in sibling order) to drive: acceptable (`ok`) only; one whose
 * idle look-ahead stays clear (`settleHits === 0`) before one that does not; then the fewest ticks; then the first.
 * Null when none is acceptable.
 */
export function pickPitLanding(tries) {
    const rank = (r) => [r.settleHits === 0 ? 0 : 1, r.ticks];
    let best = null;
    for (const r of tries) {
        if (!r.ok) continue;
        if (best === null) { best = r; continue; }
        const [a0, a1] = rank(r);
        const [b0, b1] = rank(best);
        if (a0 < b0 || (a0 === b0 && a1 < b1)) best = r;
    }
    return best;
}
