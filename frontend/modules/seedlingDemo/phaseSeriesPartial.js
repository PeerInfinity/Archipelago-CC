/**
 * phaseSeriesPartial — ⛓⛓⛓ SEEDLING HAMMER-PHASE L103 BEAM TOWER: THE PHASE ARM KEEPS A STALL THAT CLEARS THE PHASE
 * HAZARDS IT WAS SEARCHED FOR AND THEN MEETS **ANOTHER** PHASE HAZARD, SO TWO CLOCKS IN SERIES GET ONE STALL EACH
 * (`PHASE_SERIES_PARTIAL`, ON by default since L72 SERIES STAND).
 *
 * ⚖ The user approved the slice on 2026-12-08 (*"L103 beam tower (Recommended)"*, *"L103 from L102 / other axe"*): the
 * beam-tower wall `beamtower@208,248` behind L103's axe, on both L103 legs.
 *
 * MEASURED (report `seedling-hammer-beam-tower.md` §3): the tower fires 15 of every 62 visit ticks, and the bottom-row
 * crossing it guards takes ~100 ticks, so the row is ridden through one firing and a stall decides only WHICH one. The
 * stall that times it is a stance at the row's doorstep, off the band. On the L104 leg the walk past the row then meets
 * a SECOND tower's lane (`beamtower@144,200`, column 12) on its own clock, and no single stall times both: the stance
 * search with one stance per tower clears 80 of 180 arrival phases, the same search with one stance clears far fewer
 * (d=40: none). The PHASE arm's `partial` (fidelity SPINNINGAXE D2) keeps a stall whose walk stops at a NON-phase danger
 * past the last sample ANY phase hazard in the room can reach — so a stall that clears the first tower and stops at the
 * second was thrown away, and the arm searched for one stall that times both.
 *
 * ON: inside the PHASE arm's stall search, a candidate stall whose walk STOPPED at a danger (`stopWhen`) is kept as the
 * arm's `partial` (the first one only, after the arm's own partial) when (a) the stop is past the stall, (b) every
 * source of the danger it stopped at is a PHASE hazard, and (c) after the stall began the walk crossed the reach of at
 * least one OTHER phase hazard and then stood out of every phase hazard's reach (the gap between the two clocks) at or
 * after the stall's end. The samples up to that gap are certified clean by the segment's own probe, the stall and the
 * walk are DRIVEN INTO THE GAP, to its first sample the player can stop at (not only to the stall's end, which would
 * leave the cleared hazard ahead and the next search's doorstep behind it again; L72 SERIES STAND below), and the rest
 * of the corridor is handed back marked `partial`, so the walk re-probes it and the next climb meets the second hazard
 * alone. A clean stall is still preferred whenever one exists.
 * The arm's rest screen (a stall past `rest` priced by arithmetic, never previewed) would drop such a stall unseen, so
 * ON a screen whose first hit has the same shape is previewed. The screen asks the same rule's SHAPE (a gap sample after
 * a crossing; `standsAt` null): the let-go cannot be priced by its arithmetic, and the preview it then makes is
 * `certified`'s, which asks the whole rule. ⛔ Asked only with `partialDodgeReprobe` ON (without
 * the re-probe the rest would be walked unprobed into the hazard the partial names).
 *
 * ⛓ L72 SERIES STAND (⚖ the maintainer 2026-12-16, *"Build it, on if it passes"*; report
 * `seedling-hammer-l72-series-stand.md`): the kept stall is driven to the FIRST sample past the crossed hazard where the
 * player can STOP — out of every phase reach, and a preview of letting go there (`previewWalk`'s `release`) comes to
 * rest clean, out of every phase reach, on a tile the planner can start from — not to the LAST gap sample before the
 * danger. Measured on L72 -> L73 (nine lava chains on one 90-tick clock): the last gap sample left the player moving,
 * gliding into the next arm ("every input from here is hit") or onto lava, and its drive of up to ~460 ticks was long
 * enough for a LavaRunner the preview did not foresee to land a hit that shipped. Each let-go preview is asked at
 * `phase-dodge`. A live body that can reach the stop is the let-go preview's to price (its bodies are stepped on the
 * same clock) and, past it, the next climb's: the rest of the corridor is re-probed from where the player stands.
 *
 * Nothing here reads a level, a coordinate or a class name: the walk's samples, the danger's sources (`phase` set by
 * the probe) and the caller's reach and stop tests.
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s ladder (solverBot), i.e. the page's SOLVE WORKER and node; no main-thread
 * mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_PHASE_SERIES_PARTIAL=0`) is the whole page
 * wiring. `withPhaseSeriesPartial(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */

/**
 * ⚖ ON by default since the L72 SERIES STAND slice (the maintainer, 2026-12-16: *"Build it, on if it passes"*);
 * `SEEDLING_PHASE_SERIES_PARTIAL=0` opts a node process out (the page's worker has no `process`, so it is ON there).
 */
export const PHASE_SERIES_PARTIAL = {
    enabled: globalThis.process?.env?.SEEDLING_PHASE_SERIES_PARTIAL !== '0',
};
export const PHASE_SERIES_PARTIAL_DEFAULT = true;

/**
 * The instrument (ON only): `asked` (stall searches), `stops` (let-go previews of a candidate stop), `kept` (partials
 * kept), `driven` (partials the arm returned).
 */
export const PHASE_SERIES_PARTIAL_COUNTS = { asked: 0, stops: 0, kept: 0, driven: 0, rows: [] };

export function resetPhaseSeriesPartialCounts() {
    PHASE_SERIES_PARTIAL_COUNTS.asked = 0;
    PHASE_SERIES_PARTIAL_COUNTS.stops = 0;
    PHASE_SERIES_PARTIAL_COUNTS.kept = 0;
    PHASE_SERIES_PARTIAL_COUNTS.driven = 0;
    PHASE_SERIES_PARTIAL_COUNTS.rows.length = 0;
}

/** Record one decision (the last 32). */
export function notePhaseSeriesPartial(row) {
    PHASE_SERIES_PARTIAL_COUNTS.rows.push(row);
    if (PHASE_SERIES_PARTIAL_COUNTS.rows.length > 32) PHASE_SERIES_PARTIAL_COUNTS.rows.shift();
}

/** Run `fn` with `PHASE_SERIES_PARTIAL` set to `enabled`, restoring the previous value (`withAxePartialStall`'s shape). */
export function withPhaseSeriesPartial(enabled, fn) {
    const was = PHASE_SERIES_PARTIAL.enabled;
    PHASE_SERIES_PARTIAL.enabled = enabled === true;
    const restore = () => { PHASE_SERIES_PARTIAL.enabled = was; };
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
 * Is this stalled walk a SERIES partial, and where does it STOP? `walk` is the stall's preview (`{samples, truncated}`),
 * `at`/`ticks` its stall, `stopSources` the sources of the danger the walk stopped at (the probe's, each with `phase` when
 * it is a phase hazard's), `reachOf(sample)` the ids of the room's phase hazards that can reach the player's box there (at
 * any phase), `standsAt(i)` the caller's MODEL test of a stop at sample `i` (see below; `null` = the shape alone, the rest
 * screen's question).
 *
 * Kept when the walk stopped, past its stall, at a danger every source of which is a phase hazard, and a STOP exists: the
 * FIRST sample `i` at or after the stall's end (`at + ticks`) such that
 *  (a) between the stall's start and `i` the walk entered the reach of at least one OTHER phase hazard (one it did not
 *      stop at) — the stall timed something;
 *  (b) sample `i` is out of every phase hazard's reach;
 *  (c) `standsAt(i)` is true: the caller's preview of the player LETTING GO at `i` — every sample through `i` and through
 *      the coming to rest probes clean, none of the rest samples is in any phase hazard's reach, it comes to rest, and the
 *      planner can start where it rests. `standsAt(i) === null` ends the search (the caller's deadline tripped).
 * The FIRST such stop, not the last gap sample before the danger: a player driven to the last gap sample is still moving
 * and glides into the next hazard's reach, and the long drive is a long walk on a preview that does not foresee every
 * body (`seedling-hammer-l72-series-stand.md`). Returns `{partial, cleared, upto}` — the stopping danger's ids, the other
 * hazards whose reach the walk crossed before the stop, and how many samples to drive (`upto = i`: the player stands
 * where sample `i` was taken, as the let-go preview began) — or null.
 */
export function phaseSeriesPartialOf({ walk, at, ticks, stopSources, reachOf, standsAt = null }) {
    if (!walk || walk.truncated?.kind !== 'stopped') return null;
    const sm = walk.samples ?? [];
    const stop = sm.length - 1;
    if (stop < at + ticks) return null;
    if (!Array.isArray(stopSources) || stopSources.length === 0) return null;
    if (!stopSources.every((s) => s.phase)) return null;
    const stopIds = new Set(stopSources.map((s) => s.id));
    const cleared = new Set();
    const from = Math.max(0, at);
    for (let i = from; i < stop; i += 1) {
        const reach = reachOf(sm[i]);
        for (const id of reach) if (!stopIds.has(id)) cleared.add(id);
        if (i < at + ticks || cleared.size === 0 || reach.length !== 0) continue;
        const stands = standsAt === null ? true : standsAt(i);
        if (stands === null) return null;
        if (stands) return { partial: [...stopIds], cleared: [...cleared].sort(), upto: i };
    }
    return null;
}
