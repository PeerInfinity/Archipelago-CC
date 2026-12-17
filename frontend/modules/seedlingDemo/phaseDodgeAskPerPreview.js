/**
 * phaseDodgeAskPerPreview — ⛓⛓⛓ SEEDLING HAMMER-PHASE L104 DEADLINE COST: THE PHASE ARM ASKS ITS DEADLINE SITE ONCE PER
 * PREVIEW, NOT ONCE PER STALL LENGTH (`PHASE_DODGE_ASK_PER_PREVIEW`, ON by default since L72 SERIES STAND).
 *
 * ⚖ The user approved the slice on 2026-12-08 (*"L104 deadline cost (Recommended)"*: "32 of the remaining L104 refusals
 * solve hitless when given a 10240 budget. Measure what costs the most and cut it so they fit the page's budget.").
 *
 * MEASURED (report `seedling-hammer-l104-cost.md` §3): on the leg `level_103 <- in_L104_144_128 ->
 * exit:out_teleporter_304_144` (set A + `AXE_PARTIAL_STALL` + `PARTIAL_DODGE_REPROBE` + `PHASE_SERIES_PARTIAL`), the 32
 * arrival phases that refuse at the page's budget and solve hitless at 10240 spend 4,977–8,868 work units, and 70–80 %
 * of them are `phase-dodge` asks. The PHASE arm (fidelity LADDER2) asks its site once per STALL LENGTH (1 … period − 1
 * at every walk-offset), and past `rest` most lengths are priced by the rest screen's arithmetic (`phaseHazardHit` over
 * the shifted samples) with no preview at all. Its DETOUR fallback runs that grid again inside every via candidate's
 * certify, so a bent corridor that fails costs 89 or 178 units, nearly all of them screened.
 *
 * The AXE arm had the same accounting and moved off it: fidelity SOLVECOST D2b's `AXE_DODGE_ASK_PER_PREVIEW` (ON by
 * default since the wave-12 harvest) asks `axe-dodge` once per PREVIEW (a `certified` walk or the rest screen's own),
 * the unit the rest of the ladder is counted in. ON, this switch gives the PHASE arm that same unit: `phase-dodge` is
 * asked before each `certified` preview and before the rest screen's preview, and a screened stall length asks nothing.
 *
 * ⛔ The SEARCH is unchanged: the same stalls in the same order, the same previews, the same answer whenever no deadline
 * trips. Only where a budgeted solve's units run out moves. A solve with no `shouldStop` (every committed tape,
 * `--check`, certification) is byte-identical ON and OFF.
 *
 * Nothing here reads a level, a coordinate or a class name.
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s PHASE arm (solverBot), i.e. the page's SOLVE WORKER and node; no
 * main-thread mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=0`)
 * is the whole page wiring. `withPhaseDodgeAskPerPreview(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */

/**
 * ⚖ ON by default since the L72 SERIES STAND slice (the maintainer, 2026-12-16: *"Build it, on if it passes"*);
 * `SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW=0` opts a node process out (the page's worker has no `process`, so it is ON there).
 */
export const PHASE_DODGE_ASK_PER_PREVIEW = {
    enabled: globalThis.process?.env?.SEEDLING_PHASE_DODGE_ASK_PER_PREVIEW !== '0',
};
export const PHASE_DODGE_ASK_PER_PREVIEW_DEFAULT = true;

/** Run `fn` with `PHASE_DODGE_ASK_PER_PREVIEW` set to `enabled`, restoring the previous value (`withPhaseSeriesPartial`'s shape). */
export function withPhaseDodgeAskPerPreview(enabled, fn) {
    const was = PHASE_DODGE_ASK_PER_PREVIEW.enabled;
    PHASE_DODGE_ASK_PER_PREVIEW.enabled = enabled === true;
    const restore = () => { PHASE_DODGE_ASK_PER_PREVIEW.enabled = was; };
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
