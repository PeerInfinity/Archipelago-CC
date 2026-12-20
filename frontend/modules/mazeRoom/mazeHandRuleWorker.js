/**
 * mazeRoom/mazeHandRuleWorker — **THE LAB'S HAND-RULE CHECK, OFF THE MAIN THREAD** (lab slice F7,
 * `lab-maze-hand-rules`; ⚖ the maintainer 9696ab76 Q5).
 *
 * The module worker the maze lab verifies hand rules in. It runs the EXPORT'S OWN PATH — `deriveExportAtlasOf` on the
 * whole set record — so a badge says what the export would say. Since lab-maze-export-worker the lab runs it only for
 * a Full check (`{ignoreStamps: true}`); the badges on a save read the export worker's own result
 * (`mazeExportDerivations.js`). No second copy of the check exists here.
 *
 *   page → worker  {record, options}
 *   worker → page  {handRules: [{room, id, verdict, reason?, source}], unused: [{room, id}],
 *                   results: {<region id>: the room's check result, as a stamp keeps it},
 *                   rooms: {<region id>: <entry index>}, refused: string|null}   or  {error}
 *
 * `handRuleVerdictsOf` is exported so vitest drives the same function the worker runs.
 */
import { deriveExportAtlasOf } from './mazeAtlasDerivation.js';

/** ⛓ The verdicts of every hand rule in `record` (`{library, overlay}`), by the export's own derivation. */
export function handRuleVerdictsOf(record, options = {}) {
    const out = deriveExportAtlasOf(record, {}, options);
    const d = out.derivation ?? {};
    return {
        handRules: d.handRules ?? [],
        results: d.handResults ?? {},
        unused: (d.notes ?? []).filter((n) => n?.kind === 'hand_rule_unused').map((n) => ({ room: n.region_id, id: n.id })),
        rooms: Object.fromEntries((out.atlas?.regions ?? []).map((r) => [r.region_id, r.map_ref])),
        refused: d.refused ? d.refused.message : null,
    };
}

/* ⛓ Installed only inside a worker: vitest imports this file for `handRuleVerdictsOf`. */
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
    globalThis.onmessage = (e) => {
        const { record, options } = e.data ?? {};
        let answer;
        try {
            answer = handRuleVerdictsOf(record, options ?? {});
        } catch (err) {
            answer = { error: `${err?.name ?? 'Error'}: ${err?.message ?? err}` };
        }
        globalThis.postMessage(answer);
    };
}
