/**
 * mazeRoom/mazeLabCopyFiling — **F2's editable copy, FILED THROUGH A LIBRARY WORKER** (lab slice
 * `lab-maze-export-worker`; lab-18 option (a), js-40: same evaluator, same clock).
 *
 * A version save derives the export (the library engine's member builder runs `deriveExportAtlasOf`), and the export
 * no longer stops at 10 s — so the copy press must not save on the page's thread. It files the copy through a
 * SHORT-LIVED `mazeLibraryWorker.js` of its own (the same worker module the arm's writer uses, the same database),
 * started on a NULL lineage: the copy is a lineage of its own and the arm's writer — its worker, lineage, parent and
 * pending draft — is untouched (⚖ design-13 b1, as before). The worker is terminated when the save answers.
 *
 * ⛔ On a page WITH module workers there is no silent fallback to an in-process engine: a worker that fails says so,
 * and nothing is filed. Only a page without `Worker` at all runs the engine in-process (as the shared writer does).
 *
 *   page → worker  {type: 'init', dbName, schemas, source} · {type: 'start', id, lineageId: null, parent: null}
 *                  · {type: 'save', id, record, kind: 'version', savedBecause: 'room-close'}
 *   worker → page  {id, answer}
 */

/**
 * File `record` as a new lineage. Resolves the save queue's answer (`{status: 'saved', lineage_id, entry_id, draft,
 * wontPlay}`, or `{status: 'failed', why}`), plus `via: 'worker' | 'in-process'`.
 *
 * @param {object} o
 * @param {object} o.record        the set record to file (a one-room library, empty overlay)
 * @param {string} o.dbName        the page's library database (`libraryDbName()`)
 * @param {object} o.schemas       `{rulesSchema, atlasSchema}`
 * @param {object} o.source        `{page, tab_id}`
 * @param {Function} o.workerUrl   `() => URL` of `mazeLibraryWorker.js`
 * @param {Function} [o.WorkerCtor]  `Worker` (injectable)
 * @param {Function} o.engine      `() => import('./mazeLibraryEngine.js')` — used ONLY when there is no `Worker`
 */
export async function fileCopyAsNewLineage({
    record, dbName, schemas, source, workerUrl, WorkerCtor = globalThis.Worker, engine,
}) {
    if (typeof WorkerCtor !== 'function') {
        const { createLibraryEngine } = await engine();
        const e = createLibraryEngine({ dbName, schemas, source });
        try {
            await e.start({ lineageId: null, parent: null });
            return { ...(await e.save({ record, kind: 'version', savedBecause: 'room-close' })), via: 'in-process' };
        } finally {
            e.close?.();
        }
    }
    let w;
    try {
        w = new WorkerCtor(workerUrl(), { type: 'module', name: 'maze-lab-copy' });
    } catch (e) {
        return { status: 'failed', why: `the library worker could not start: ${e?.name ?? 'Error'}: ${e?.message ?? e}`, via: 'worker' };
    }
    const waiting = new Map();
    let dead = null;
    const fail = (why) => {
        dead = why;
        for (const res of waiting.values()) res({ status: 'failed', why });
        waiting.clear();
    };
    w.onmessage = (ev) => {
        const { id, answer } = ev.data ?? {};
        const res = waiting.get(id);
        waiting.delete(id);
        res?.(answer);
    };
    w.onerror = (ev) => {
        ev?.preventDefault?.();
        fail(`the library worker failed: ${ev?.message || 'it did not load'}`);
    };
    let next = 1;
    const send = (msg) => {
        if (dead) return Promise.resolve({ status: 'failed', why: dead });
        const id = next++;
        return new Promise((resolve) => {
            waiting.set(id, resolve);
            try {
                w.postMessage({ ...msg, id });
            } catch (e) {
                waiting.delete(id);
                resolve({ status: 'failed', why: `the copy could not be sent to the library worker: ${e?.name}: ${e?.message}` });
            }
        });
    };
    try {
        w.postMessage({ type: 'init', dbName, schemas, source });
        const started = await send({ type: 'start', lineageId: null, parent: null });
        if (started?.status !== 'started') return { status: 'failed', why: started?.why ?? 'the library worker did not start', via: 'worker' };
        const answer = await send({ type: 'save', record, kind: 'version', savedBecause: 'room-close' });
        return { ...answer, via: 'worker' };
    } finally {
        try { w.terminate(); } catch { /* gone */ }
    }
}
