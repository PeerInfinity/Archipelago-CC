/**
 * detourLazyVias — ⛓⛓⛓ SEEDLING HAMMER-PHASE DETOUR COST: THE DETOUR RUNG PLANS A VIA CELL'S LEG ONLY WHEN ITS SEARCH
 * REACHES THAT CELL (`DETOUR_LAZY_VIAS`, ON by default).
 *
 * ⚖ The user approved the slice on 2026-12-09 (*"(d) DETOUR via-set cost"*: measure first, switch-guarded OFF).
 *
 * MEASURED (report `seedling-hammer-detour-cost.md` §3): `deriveChaserDetour` (fidelity L14) builds its via set by
 * planning one leg from the player to EVERY lattice cell of the room, one fine `detour` ask each, before its first
 * preview. On the leg `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` (set A + `AXE_PARTIAL_STALL` +
 * `PHASE_SERIES_PARTIAL` + `PHASE_DODGE_ASK_PER_PREVIEW`) a build plans 379 cells, 56 of them reachable, and the
 * best-first search that follows pops only nodes whose straight-line bound covers about 106 of the 379 before it
 * answers. Three builds a solve are 1,137 of its 2,713 units.
 *
 * ON, every cell enters the search's heap as a LAZY root whose cost is the straight line from the player to the cell
 * plus the straight line home: a lower bound on the planned leg (the planner's corridor ends exactly on the cell), less
 * a float slack. Its leg is planned (one fine `detour` ask, the same unit as OFF) when the root reaches the top; a 2-via
 * extension whose last cell has not been asked about yet resolves that cell the same way when it pops. The rung's
 * existing lazy extensions already work like this.
 *
 * ⛔ THE SEARCH IS UNCHANGED: a bound never overtakes the exact cost it bounds, so every node the eager search pops is
 * popped in the same order; `planned` is charged for the whole via set up front, so `maxPlanned` binds at the same
 * node; a refusal settles the cells it never reached, so its `why` and `bound` carry the eager counts. The answer, its
 * previews and its counts are the same whenever no deadline trips. Only how many units a solve spends moves. A solve
 * with no `shouldStop` (every committed tape, `--check`, certification) is byte-identical ON and OFF.
 *
 * Nothing here reads a level, a coordinate or a class name.
 *
 * ⛓ THE THREAD: read inside `deriveChaserDetour` (solverBot), i.e. the page's SOLVE WORKER and node; no main-thread
 * mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_DETOUR_LAZY_VIAS=0`) is the whole page
 * wiring. `withDetourLazyVias(enabled, fn)` for a row or a witness.
 *
 * `counts` (an instrument, read by nothing that decides): `calls` lazy searches run, `cells` cells they could have
 * planned, `planned` root legs they did plan, `settled` of those planned only to settle a refusal's counts.
 */

// ON with the other five L102-L104 switches (⚖ the maintainer 2026-12-16: on if no route is lost and no hit appears); `SEEDLING_DETOUR_LAZY_VIAS=0` turns it off.
export const DETOUR_LAZY_VIAS = {
    enabled: globalThis.process?.env?.SEEDLING_DETOUR_LAZY_VIAS !== '0',
    counts: { calls: 0, cells: 0, planned: 0, settled: 0 },
};
export const DETOUR_LAZY_VIAS_DEFAULT = true;

/** Zero `DETOUR_LAZY_VIAS.counts`. */
export function resetDetourLazyViasCounts() {
    Object.assign(DETOUR_LAZY_VIAS.counts, { calls: 0, cells: 0, planned: 0, settled: 0 });
}

/** Run `fn` with `DETOUR_LAZY_VIAS` set to `enabled`, restoring the previous value (`withPhaseDodgeAskPerPreview`'s shape). */
export function withDetourLazyVias(enabled, fn) {
    const was = DETOUR_LAZY_VIAS.enabled;
    DETOUR_LAZY_VIAS.enabled = enabled === true;
    const restore = () => { DETOUR_LAZY_VIAS.enabled = was; };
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
 * ⛓ How far below the straight line a lazy root's cost sits. The planned leg's length is a sum of segment lengths and
 * the bound one `Math.hypot`; this keeps the bound strictly below the exact cost when the leg IS the straight line, so a
 * root always resolves before any node its planned cost would follow. A float tolerance in pixels, not a game value.
 */
export const LAZY_ROOT_SLACK = 1e-6;
