/**
 * phaseSeriesPartial — ⛓⛓⛓ SEEDLING HAMMER-PHASE L103 BEAM TOWER: THE PHASE ARM KEEPS A STALL THAT CLEARS THE PHASE
 * HAZARDS IT WAS SEARCHED FOR AND THEN MEETS **ANOTHER** PHASE HAZARD, SO TWO CLOCKS IN SERIES GET ONE STALL EACH
 * (`PHASE_SERIES_PARTIAL`, OFF).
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
 * walk are DRIVEN THROUGH THE GAP (not only to the stall's end, which would leave the cleared hazard ahead and the next
 * search's doorstep behind it again), and the rest of the corridor is handed back marked `partial`, so the walk
 * re-probes it and the next climb meets the second hazard alone. A clean stall is still preferred whenever one exists.
 * The arm's rest screen (a stall past `rest` priced by arithmetic, never previewed) would drop such a stall unseen, so
 * ON a screen whose first hit has the same shape is previewed. ⛔ Asked only with `partialDodgeReprobe` ON (without
 * the re-probe the rest would be walked unprobed into the hazard the partial names).
 *
 * Nothing here reads a level, a coordinate or a class name: the walk's samples, the danger's sources (`phase` set by
 * the probe) and the caller's reach test.
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s ladder (solverBot), i.e. the page's SOLVE WORKER and node; no main-thread
 * mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_PHASE_SERIES_PARTIAL=1`) is the whole page
 * wiring. `withPhaseSeriesPartial(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */

export const PHASE_SERIES_PARTIAL = {
    enabled: globalThis.process?.env?.SEEDLING_PHASE_SERIES_PARTIAL === '1',
};
export const PHASE_SERIES_PARTIAL_DEFAULT = false;

/** The instrument (ON only): `asked` (stall searches), `kept` (partials kept), `driven` (partials the arm returned). */
export const PHASE_SERIES_PARTIAL_COUNTS = { asked: 0, kept: 0, driven: 0, rows: [] };

export function resetPhaseSeriesPartialCounts() {
    PHASE_SERIES_PARTIAL_COUNTS.asked = 0;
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
 * Is this stalled walk a SERIES partial? `walk` is the stall's preview (`{samples, truncated}`), `at`/`ticks` its
 * stall, `stopSources` the sources of the danger the walk stopped at (the probe's, each with `phase` when it is a phase
 * hazard's), `reachOf(sample)` the ids of the room's phase hazards that can reach the player's box there (at any phase).
 *
 * Kept when the walk stopped, past its stall, at a danger every source of which is a phase hazard, and between the
 * stall's start and the stop it entered the reach of at least one OTHER phase hazard and then stood out of every phase
 * hazard's reach (the GAP between the two clocks) on a sample at or after the stall's end. Returns
 * `{partial, cleared, upto}` — the stopping danger's ids, the other hazards whose reach the walk crossed, and how many
 * samples to drive (through the LAST such gap sample, so the next climb starts past the cleared hazard) — or null.
 */
export function phaseSeriesPartialOf({ walk, at, ticks, stopSources, reachOf }) {
    if (!walk || walk.truncated?.kind !== 'stopped') return null;
    const sm = walk.samples ?? [];
    const stop = sm.length - 1;
    if (stop < at + ticks) return null;
    if (!Array.isArray(stopSources) || stopSources.length === 0) return null;
    if (!stopSources.every((s) => s.phase)) return null;
    const stopIds = new Set(stopSources.map((s) => s.id));
    let gap = -1;
    for (let i = stop - 1; i >= at + ticks - 1 && i >= 0; i -= 1) {
        if (reachOf(sm[i]).length === 0) { gap = i; break; }
    }
    if (gap < 0) return null;
    const cleared = new Set();
    for (let i = Math.max(0, at); i <= gap; i += 1) for (const id of reachOf(sm[i])) if (!stopIds.has(id)) cleared.add(id);
    if (cleared.size === 0) return null;
    return { partial: [...stopIds], cleared: [...cleared].sort(), upto: gap + 1 };
}
