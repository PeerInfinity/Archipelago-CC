/**
 * mazeRoom/mazeExportWorker — **THE MAZE SET'S EXPORT, IN A MODULE WORKER** (lab slice `lab-maze-export-worker`;
 * ⚖ the maintainer da13fd05 Q1).
 *
 * ONE warm worker per page (`mazeExportDerivations.createExportDerivations`). Each message is one run of the export's
 * OWN function, `deriveExportAtlasOf(record, {}, {})` — no second copy of the derivation exists here — answered with the
 * cache key THIS worker computes from its own imports (so a worker of other code answers with a key the page refuses).
 *
 *   page → worker  {id, record}
 *   worker → page  {id, progress}*  then  {id, key, wire}   or  {id, error}
 *
 * ⛓ PROGRESS (⚖ the maintainer 5ba9428d): the derivation tells COUNTS (`onProgress`); THIS file throttles the posts on
 * the worker's own clock — at most one every `PROGRESS_EVERY_MS`, and always when the room changes. ⛔ That clock only
 * drops posts: the result is never delayed, nothing is posted after it, and the derivation never reads it (js-40 P3).
 *
 * `exportAnswerOf` is exported so vitest drives the same function the worker runs.
 */
import { deriveExportAtlasOf } from './mazeAtlasDerivation.js';
import { exportKeyOf, toWire } from './mazeExportDerivations.js';

export const PROGRESS_EVERY_MS = 250;

/**
 * ⛓ One run: the key of `record` and its export derivation, as it crosses `postMessage`. `onProgress` (optional) is
 * handed to the derivation as is; with none the call is the CLI's own, byte for byte.
 */
export function exportAnswerOf(record, { onProgress = null } = {}) {
    return {
        key: exportKeyOf(record),
        wire: toWire(deriveExportAtlasOf(record, {}, onProgress ? { onProgress } : {})),
    };
}

/** ⛓ The throttle: `post(event)` at most every `everyMs` by `clock`, and always when the room changes. */
export function progressThrottle(post, { everyMs = PROGRESS_EVERY_MS, clock = () => performance.now() } = {}) {
    let last = -Infinity;
    let room = null;
    return (event) => {
        const t = clock();
        if (event.r === room && t - last < everyMs) return;
        room = event.r;
        last = t;
        post(event);
    };
}

/* ⛓ Installed only inside a worker: vitest imports this file for `exportAnswerOf`. */
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
    globalThis.onmessage = (e) => {
        const { id, record } = e.data ?? {};
        let answer;
        try {
            const onProgress = progressThrottle((progress) => globalThis.postMessage({ id, progress }));
            answer = { id, ...exportAnswerOf(record, { onProgress }) };
        } catch (err) {
            answer = { id, error: `${err?.name ?? 'Error'}: ${err?.message ?? err}` };
        }
        globalThis.postMessage(answer);
    };
}
