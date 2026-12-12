/**
 * axePartialStall — ⛓⛓⛓ SEEDLING HAMMER-PHASE AXE PARTIAL STALL: THE AXE ARM KEEPS A STALL THAT CLEARS EVERY HIT AXE
 * AND THEN MEETS ANOTHER KIND OF DANGER, AS THE PHASE ARM ALREADY DOES THE OTHER WAY ROUND (`AXE_PARTIAL_STALL`, OFF).
 *
 * ⚖ The user approved the slice on 2026-12-07 (*"L103 axe wall (Recommended)"*): the spinning-axe wall of the L103 leg
 * `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`, refused on `spinningaxe@112,144` after 1027 dodge
 * previews.
 *
 * MEASURED (report `seedling-hammer-l103-axe.md` §3): the planner's corridor crosses the axe's pocket turning WITH the
 * blade, and the axe HAS a window on it: the solver's own walker clears the blade at 19 of 72 stalls. Every one of those
 * walks then meets a beam tower further down the same corridor, which a stall placed for the axe cannot also time. The
 * AXE arm certifies a stall only when the WHOLE walk is clean, so all 19 were thrown away and the ladder refused. The
 * PHASE arm has the mirror of this (`partial`, fidelity SPINNINGAXE D2): a phase stall whose walk's first danger is not
 * a phase source is kept, driven, and the rest of the corridor re-probed (`CONTACT_FIDELITY.partialDodgeReprobe`), so
 * the next climb meets the other danger alone. The AXE arm had no such keep.
 *
 * ON: inside the AXE arm's stall search, a candidate stall whose walk STOPPED at a danger (`stopWhen`) is kept as the
 * arm's `partial` (the first one only) when (a) the stop is past the stall, (b) no source of the danger it stopped at is
 * an axe, and (c) the walk has left the reach of every hit axe before the stop (the last sample any hit axe can reach is
 * before it). A clean stall is still preferred whenever one exists: the partial is returned only when the search found
 * none. It is driven like any stall, and the arm hands back the rest of the corridor marked `partial`, so the walk
 * re-probes it. ⛔ Asked only with `partialDodgeReprobe` ON: without the re-probe the rest would be walked unprobed into
 * the danger the partial names.
 *
 * Nothing here reads a level, a coordinate or a class name: the walk's samples, the danger's sources (`axe` set by the
 * probe), and the caller's reach test.
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s ladder (solverBot), i.e. the page's SOLVE WORKER and node; no main-thread
 * mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_AXE_PARTIAL_STALL=1`) is the whole page
 * wiring. `withAxePartialStall(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */

export const AXE_PARTIAL_STALL = {
    enabled: globalThis.process?.env?.SEEDLING_AXE_PARTIAL_STALL === '1',
};
export const AXE_PARTIAL_STALL_DEFAULT = false;

/** The instrument (ON only): `asked` (stall searches), `kept` (partials kept), `driven` (partials the arm returned). */
export const AXE_PARTIAL_STALL_COUNTS = { asked: 0, kept: 0, driven: 0, rows: [] };

export function resetAxePartialStallCounts() {
    AXE_PARTIAL_STALL_COUNTS.asked = 0;
    AXE_PARTIAL_STALL_COUNTS.kept = 0;
    AXE_PARTIAL_STALL_COUNTS.driven = 0;
    AXE_PARTIAL_STALL_COUNTS.rows.length = 0;
}

/** Record one decision (the last 32). */
export function noteAxePartialStall(row) {
    AXE_PARTIAL_STALL_COUNTS.rows.push(row);
    if (AXE_PARTIAL_STALL_COUNTS.rows.length > 32) AXE_PARTIAL_STALL_COUNTS.rows.shift();
}

/** Run `fn` with `AXE_PARTIAL_STALL` set to `enabled`, restoring the previous value (`withAxeTurnSide`'s shape). */
export function withAxePartialStall(enabled, fn) {
    const was = AXE_PARTIAL_STALL.enabled;
    AXE_PARTIAL_STALL.enabled = enabled === true;
    const restore = () => { AXE_PARTIAL_STALL.enabled = was; };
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
 * Is this stalled walk an AXE partial? `walk` is the stall's preview (`{samples, truncated}`), `at`/`ticks` its stall,
 * `stopSources` the sources of the danger the walk stopped at (the probe's, each with `axe` when it is a spinning
 * axe's), `inReach(sample)` true when any HIT axe can reach the player's box there. Returns the stopping danger's ids,
 * or null.
 */
export function axePartialOf({ walk, at, ticks, stopSources, inReach }) {
    if (!walk || walk.truncated?.kind !== 'stopped') return null;
    const sm = walk.samples ?? [];
    const stop = sm.length - 1;
    if (stop < at + ticks) return null;
    if (!Array.isArray(stopSources) || stopSources.length === 0) return null;
    if (stopSources.some((s) => s.axe)) return null;
    let last = -1;
    for (let i = 0; i <= stop; i += 1) if (inReach(sm[i])) last = i;
    if (last < 0 || last >= stop) return null;
    return stopSources.map((s) => s.id);
}
