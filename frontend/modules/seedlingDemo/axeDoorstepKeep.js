/**
 * axeDoorstepKeep — ⛓⛓⛓ SEEDLING HAMMER-PHASE AXE DOORSTEP KEEP: THE WALK UP TO A SPINNING AXE'S REACH STAYS THE
 * CORRIDOR'S OWN, AND A PROGRESS CUT STOPS SHORT OF THE AXE'S DOORSTEP (`AXE_DOORSTEP_KEEP`, ON by default).
 *
 * ⚖ The user approved the slice on 2026-12-11 (*"L102 axe residue"*): the 8 arrival phases of the L102 leg
 * `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` still refused at `spinningaxe@112,144` under the l102-clock
 * arm (report `seedling-hammer-l102-axe2.md`).
 *
 * MEASURED (report §3): two defects, both about where the walk stands when the AXE arm is asked.
 *   (1) THE FAR SIDE LOSES THE NEAR SIDE'S TIMING. `AXE_TURN_SIDE`'s candidates are planned `from → v → aim` from the
 *       player's stance, so a candidate drops the corridor's own waypoints before the axe. Another clocked danger on
 *       that stretch (a beam tower's band) is then crossed on another line at another tick: at d=74 all three
 *       far-side corridors met `beamtower@208,248` at t341, before the axe, so no stall search of them ever ran. ON:
 *       the candidates keep the corridor's leading waypoints whose legs stay outside every hit axe's reach, and bend
 *       only from the last of them. That stretch is walked exactly as the corridor walks it.
 *   (2) A PROGRESS CUT INSIDE THE REACH LEAVES NO DOORSTEP. The PHASE arm's lane walk (fidelity BEAMLANE's progress
 *       rule) drives a beam-clean walk up to its first non-phase danger, i.e. to the sample before the blade's hit,
 *       well inside the axe's reach: the next climb's AXE arm has doorstep 0 inside the reach, every input is hit
 *       (forced-hit proven at depth 1 at d=68). ON: when the danger the cut stops at names an axe, the cut is moved
 *       back to the axe's doorstep (the last sample no named axe can reach at any angle), then `back` samples more,
 *       the AXE arm's own walk-offset step, so the arm has its doorstep and an earlier offset to stall at. A cut moved
 *       back to 0 drives nothing, and the arm's existing "no progress" refusal applies.
 *
 * Nothing here reads a level, a coordinate or a class name: the corridor, the axes the probe named (their hub), the
 * blade's length (`SPINNING_AXE`), the caller's reach test and the arm's own step.
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s ladder (solverBot), i.e. the page's SOLVE WORKER and node; no main-thread
 * mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_AXE_DOORSTEP_KEEP=0`) is the whole page
 * wiring. `withAxeDoorstepKeep(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */
import { SPINNING_AXE } from './solverView.js';

// ON with the other five L102-L104 switches (⚖ the maintainer 2026-12-16: on if no route is lost and no hit appears); `SEEDLING_AXE_DOORSTEP_KEEP=0` turns it off.
export const AXE_DOORSTEP_KEEP = {
    enabled: globalThis.process?.env?.SEEDLING_AXE_DOORSTEP_KEEP !== '0',
    /** the reach a corridor leg must stay out of: the blade's length plus this margin, px (`AXE_TURN_SIDE.reachMargin`'s value) */
    reachMargin: 5,
    /** the step the corridor's legs are sampled at when the reach is tested, px */
    sampleStep: 1,
};
export const AXE_DOORSTEP_KEEP_DEFAULT = true;

/**
 * The instrument (ON only): `kept` (far-side asks that kept a corridor prefix), `keptWps` (summed waypoints kept),
 * `cut` (progress cuts moved back from an axe's reach), `cutBack` (summed samples moved back), `emptied` (cuts moved
 * back to 0).
 */
export const AXE_DOORSTEP_KEEP_COUNTS = { kept: 0, keptWps: 0, cut: 0, cutBack: 0, emptied: 0, rows: [] };

export function resetAxeDoorstepKeepCounts() {
    AXE_DOORSTEP_KEEP_COUNTS.kept = 0;
    AXE_DOORSTEP_KEEP_COUNTS.keptWps = 0;
    AXE_DOORSTEP_KEEP_COUNTS.cut = 0;
    AXE_DOORSTEP_KEEP_COUNTS.cutBack = 0;
    AXE_DOORSTEP_KEEP_COUNTS.emptied = 0;
    AXE_DOORSTEP_KEEP_COUNTS.rows.length = 0;
}

/** Record one decision (the last 32). */
export function noteAxeDoorstepKeep(row) {
    AXE_DOORSTEP_KEEP_COUNTS.rows.push(row);
    if (AXE_DOORSTEP_KEEP_COUNTS.rows.length > 32) AXE_DOORSTEP_KEEP_COUNTS.rows.shift();
}

/** Run `fn` with `AXE_DOORSTEP_KEEP` set to `enabled`, restoring the previous value (`withAxeTurnSide`'s shape). */
export function withAxeDoorstepKeep(enabled, fn) {
    const was = AXE_DOORSTEP_KEEP.enabled;
    AXE_DOORSTEP_KEEP.enabled = enabled === true;
    const restore = () => { AXE_DOORSTEP_KEEP.enabled = was; };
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
 * (1) The corridor's leading waypoints whose legs, walked as straight lines from `from`, stay outside every axe's reach
 * (`SPINNING_AXE.length + reachMargin` from its hub, sampled every `sampleStep` px). Never the corridor's last waypoint
 * (the aim): a corridor that never enters a reach keeps all but it. Pure.
 */
export function corridorPrefixOutOfReach(from, corridor, axes) {
    const reach = SPINNING_AXE.length + AXE_DOORSTEP_KEEP.reachMargin;
    const out = (x, y) => axes.every((a) => Math.hypot(x - a.cx, y - a.cy) > reach);
    const kept = [];
    let at = from;
    for (const w of corridor.slice(0, -1)) {
        const n = Math.max(1, Math.ceil(Math.hypot(w.x - at.x, w.y - at.y) / AXE_DOORSTEP_KEEP.sampleStep));
        for (let i = 1; i <= n; i += 1) {
            if (!out(at.x + (w.x - at.x) * (i / n), at.y + (w.y - at.y) * (i / n))) return kept;
        }
        kept.push(w);
        at = w;
    }
    return kept;
}

/**
 * (1) The far-side ask from the kept prefix: `ask(from, rest)` is the caller's candidate builder (`turnSideCandidates`
 * with `from` and `corridor` replaced), called from the prefix's last waypoint with the corridor after it; each
 * candidate's waypoints get the prefix in front. An empty prefix is the ask as it stands (`from` the stance, the whole
 * corridor). Counts `kept`/`keptWps` when a prefix was kept.
 */
export function withCorridorPrefix(stance, corridor, axes, ask) {
    const kept = corridorPrefixOutOfReach(stance, corridor, axes);
    if (kept.length === 0) return ask(stance, corridor);
    AXE_DOORSTEP_KEEP_COUNTS.kept += 1;
    AXE_DOORSTEP_KEEP_COUNTS.keptWps += kept.length;
    return ask(kept.at(-1), corridor.slice(kept.length)).map((c) => ({ ...c, wps: [...kept, ...c.wps] }));
}

/**
 * (2) A progress cut of `at` samples (the walk is driven through `samples[at - 1]`) that stops at a danger naming one
 * or more axes (`sources[i].axe`): moved back to the axe's doorstep (the latest `k ≤ at` with `samples[k - 1]` outside
 * every named axe's reach by `canReach(sample, axe)`), then `back` samples more, never below 0. A danger naming no axe,
 * or a cut of 0, is returned as it is. Counts `cut`/`cutBack`/`emptied` when the cut moved. Pure apart from the counts.
 */
export function axeDoorstepCut(samples, at, sources, canReach, back) {
    const axes = (sources ?? []).filter((s) => s?.axe).map((s) => s.axe);
    if (axes.length === 0 || at <= 0) return at;
    let k = Math.min(at, samples.length);
    while (k > 0 && axes.some((a) => canReach(samples[k - 1], a))) k -= 1;
    k = Math.max(0, k - back);
    if (k !== at) {
        AXE_DOORSTEP_KEEP_COUNTS.cut += 1;
        AXE_DOORSTEP_KEEP_COUNTS.cutBack += at - k;
        if (k === 0) AXE_DOORSTEP_KEEP_COUNTS.emptied += 1;
        noteAxeDoorstepKeep({ cut: at, to: k });
    }
    return k;
}
