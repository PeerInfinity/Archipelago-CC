/**
 * labLibraryEngine — A LAB'S LIBRARY WRITER, ASSEMBLED, WITH ITS MEMBER BUILDER INJECTED (document library B4).
 *
 * The save queue (`watchLibraryCore.createSaveQueue`) and the document library over a backend (IndexedDB by default).
 * `membersOf(record, kind)` is the lab's: the Seedling lab's is `watchLibraryMembers.librarySaveOf`
 * (`watchLibraryEngine.js`), the maze lab's is `mazeRoom/mazeLibraryMembers.librarySaveOf`. ⛔ This file imports no
 * member builder, so a lab's worker loads only its own (js-29, B4: the maze worker must not pull the Seedling one).
 *
 * ⛓ `failNext` is the browser rows' storage-failure seam: the NEXT library transaction is refused
 * with an error of that name (`QuotaExceededError` for "storage full"), exactly as a browser refuses
 * a commit. The library turns it into its `failed` answer; nothing else changes.
 */
import { createDocumentLibrary } from '../procgenCore/documentLibrary.js';
import { createIdbBackend } from '../procgenCore/documentLibraryIdb.js';
import { createSaveQueue } from './watchLibraryCore.js';

/** A backend whose next transaction can be made to fail, by error name. */
export function failableBackend(backend) {
    let failNext = null;
    return {
        ...backend,
        failNext(name) { failNext = name; },
        async transaction(stores, mode, fn) {
            if (failNext !== null) {
                const e = new Error(`the browser refused the commit (test seam: ${failNext})`);
                e.name = failNext;
                failNext = null;
                throw e;
            }
            return backend.transaction(stores, mode, fn);
        },
    };
}

/**
 * @param {{dbName?: string, backend?: object, membersOf: Function, source: {page, tab_id}, substrate: string}} o
 */
export function createLibraryEngineOver({ dbName, backend = null, membersOf, source, substrate }) {
    if (typeof membersOf !== 'function') throw new Error('labLibraryEngine: `membersOf` (the lab\'s member builder) is required');
    const store = failableBackend(backend ?? createIdbBackend({ dbName }));
    const library = createDocumentLibrary({ backend: store });
    const queue = createSaveQueue({ library, membersOf, substrate, source });
    return {
        start: (session) => queue.start(session),
        save({ record, kind, savedBecause = null, failNext = null }) {
            if (failNext) store.failNext(failNext);
            return queue.save({ record, kind, savedBecause });
        },
        state: () => queue.state(),
        close: () => store.close?.(),
    };
}

/**
 * ⛓ A lab's library WORKER: the message loop over the lab's `createLibraryEngine` (one engine per worker, created
 * at `init`; messages handled strictly in order). Each lab's worker file is this one call with its own engine, so
 * the loop has one copy (B4).
 *   page → worker  {type: 'init', dbName, schemas, source}
 *                  {type: 'start', id, lineageId, parent}       a set was loaded (a new session)
 *                  {type: 'save', id, record, kind, savedBecause, failNext}
 *   worker → page  {id, answer}                                  answer = the save queue's
 * @param {Function} createLibraryEngine  `({dbName, schemas, source}) => engine`
 * @param {object} [scope]  the worker's global (`globalThis`)
 */
export function serveLibraryWorker(createLibraryEngine, scope = globalThis) {
    let engine = null;

    scope.onmessage = async (ev) => {
        const m = ev.data ?? {};
        try {
            if (m.type === 'init') {
                engine = createLibraryEngine({ dbName: m.dbName, schemas: m.schemas ?? {}, source: m.source });
                return;
            }
            if (!engine) throw new Error('the library worker was not initialised');
            if (m.type === 'start') {
                await engine.start({ lineageId: m.lineageId ?? null, parent: m.parent ?? null });
                scope.postMessage({ id: m.id, answer: { status: 'started' } });
                return;
            }
            if (m.type === 'save') {
                const t0 = globalThis.performance.now();
                const answer = await engine.save(m);
                scope.postMessage({ id: m.id, answer: { ...answer, worker_ms: globalThis.performance.now() - t0 } });
                return;
            }
            throw new Error(`unknown message ${JSON.stringify(m.type)}`);
        } catch (e) {
            scope.postMessage({ id: m.id ?? null, answer: { status: 'failed', why: `the library worker threw: ${e?.name ?? 'Error'}: ${e?.message ?? e}` } });
        }
    };
}
