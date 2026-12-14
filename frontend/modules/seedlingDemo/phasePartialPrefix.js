/**
 * phasePartialPrefix — ⛓⛓⛓ SEEDLING HAMMER-PHASE L72→L73 LAVACHAIN: THE PHASE ARM'S `partial` STALL IS CERTIFIED ON
 * EVERY SAMPLE BEFORE THE DANGER IT STOPS AT (`PHASE_PARTIAL_PREFIX`, ON by default).
 *
 * ⚖ The user approved the slice on 2026-12-04 (*"L72→L73 lavachain (Recommended)"*): the whole-game walk's next wall
 * after the axe-arc re-route, request `wasm-exit-72` `reach-exit (176,0)->L73` (re-measure-14 entries 39:3 / 39:4).
 *
 * MEASURED (`CC/docs/cloud-reports/seedling-hammer-lavachain-l72.md` §3): the DODGE rung's PHASE arm
 * (`phaseStall`, fidelity LADDER2) keeps a stall whose walk stops at a NON-phase danger past the last sample any
 * phase hazard can reach as `partial` — "the walk is driven through the stall, and the next probe meets the other
 * danger alone". Its acceptance probes only the walk's LAST sample, and relies on the preview's `stopWhen` to have
 * stopped the walk at its FIRST danger. ⛔ `previewWalk` never asks `stopWhen` on a STALL's own samples
 * (`stallHere`), and a stall entered with momentum carries the player on: the doorstep (`phaseHazardCanReach`, read
 * on the BASE walk's sample) is where the stall begins, not where the player stands. On L72 the stall at walk offset
 * 227 (6 ticks) glides the box from x 225.7 to 229.8, into `lavachain@224,160`'s arm on its updates 229–230 — the
 * danger map prices both (`phaseHazardHit`), the live model bills the hit at t229 (knockback dy +4.97), the drive
 * guard hands back, and the next walk's WAIT gate refuses inside the arm's union volume. That refusal is the wall.
 *
 * ON: a `partial` is kept only when `probe(samples before the stop)` is clean — the same `probeSamples` a clean
 * stall is certified by, over the prefix. A stall that bills a hit before its stop is not a candidate, and the
 * search goes on to the next stall length / offset, exactly as for a clean stall that bills one.
 *
 * ⛓ THE THREAD: read inside `solveSegment` (solverBot's ladder), i.e. the page's SOLVE WORKER and node; no
 * main-thread mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_PHASE_PARTIAL_PREFIX=1`) is
 * the whole page wiring. `withPhasePartialPrefix(enabled, fn)` for a row or a witness. OFF nothing here is read.
 *
 * ⚖ No single-game constant: the rule reads the walk's own samples and the segment's own probe only.
 */

/** ⚖ ON by default since the PHASE_PARTIAL_PREFIX flip (user, 2026-12-11: *"PHASE_PARTIAL_PREFIX flip prep"*, after the phase-partial-audit slice); `SEEDLING_PHASE_PARTIAL_PREFIX=0` opts a node process out (the page's worker has no `process`, so it is ON there). */
export const PHASE_PARTIAL_PREFIX = {
    enabled: globalThis.process?.env?.SEEDLING_PHASE_PARTIAL_PREFIX !== '0',
};
export const PHASE_PARTIAL_PREFIX_DEFAULT = true;

/**
 * The instrument (ON only): `asked` partial candidates the prefix check ran on, `refused` those whose prefix billed a
 * danger, `rows` the last 64 refusals (`{t, level, at, ticks, stop, met: {tick, ids}}`). Nothing reads it but rows
 * and probes. `resetPhasePartialPrefixCounts()` zeroes it.
 */
export const PHASE_PARTIAL_PREFIX_COUNTS = { asked: 0, refused: 0, rows: [] };

export function resetPhasePartialPrefixCounts() {
    PHASE_PARTIAL_PREFIX_COUNTS.asked = 0;
    PHASE_PARTIAL_PREFIX_COUNTS.refused = 0;
    PHASE_PARTIAL_PREFIX_COUNTS.rows.length = 0;
}

/** Run `fn` with `PHASE_PARTIAL_PREFIX` set to `enabled`, restoring the previous value (`withWalkBladeArm`'s shape). */
export function withPhasePartialPrefix(enabled, fn) {
    const was = PHASE_PARTIAL_PREFIX.enabled;
    PHASE_PARTIAL_PREFIX.enabled = enabled === true;
    const restore = () => { PHASE_PARTIAL_PREFIX.enabled = was; };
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
 * Is a `partial` stall's walk clean BEFORE the sample it stopped at? `samples` the stalled walk's samples (the last
 * is the stop), `probe(samples)` the segment's own danger probe (`probeSamples` with the rung's `except`): `null`
 * when clean, else the first danger `{tick, sources}`. Pure but for the instrument; the switch is not read here (the
 * caller asks only with it ON). `ctx` (`{t, level, at, ticks}`) labels the instrument's row.
 */
export function phasePartialPrefixClean(samples, probe, ctx = {}) {
    PHASE_PARTIAL_PREFIX_COUNTS.asked += 1;
    const prefix = samples.slice(0, -1);
    const met = prefix.length === 0 ? null : probe(prefix);
    if (met === null) return true;
    PHASE_PARTIAL_PREFIX_COUNTS.refused += 1;
    PHASE_PARTIAL_PREFIX_COUNTS.rows.push({ t: ctx.t ?? null, level: ctx.level ?? null, at: ctx.at ?? null,
        ticks: ctx.ticks ?? null, stop: samples.length - 1,
        met: { tick: met.tick ?? null, ids: (met.sources ?? []).map((s) => s.id ?? null) } });
    if (PHASE_PARTIAL_PREFIX_COUNTS.rows.length > 64) PHASE_PARTIAL_PREFIX_COUNTS.rows.shift();
    return false;
}
