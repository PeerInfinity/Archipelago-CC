/**
 * watchLibraryEngine — the Seedling lab's library writer, assembled: the member builder
 * (`watchLibraryMembers`) over the lab-neutral engine (`labLibraryEngine.js`: the save queue of
 * `watchLibraryCore` and the document library over a backend, IndexedDB by default). It runs inside
 * `watchLibraryWorker.js`, so a save point's report + stamp + canonicalise + hash (~650 ms on the
 * vanilla 116, measured) never blocks the page (js-22 L3), and in-process where no module worker exists.
 *
 * ⛓ `failNext` is the browser rows' storage-failure seam (`labLibraryEngine.failableBackend`).
 */
import { createLibraryEngineOver, failableBackend } from './labLibraryEngine.js';
import { LIBRARY_SUBSTRATE } from './watchLibraryCore.js';
import { librarySaveOf, membersContextOf } from './watchLibraryMembers.js';

export { failableBackend };

/**
 * @param {{dbName?: string, backend?: object, schemas?: object, source: {page, tab_id}, substrate?: string}} o
 */
export function createLibraryEngine({ dbName, backend = null, schemas = {}, source, substrate = LIBRARY_SUBSTRATE }) {
    const ctx = membersContextOf(schemas);
    return createLibraryEngineOver({
        dbName, backend, source, substrate, membersOf: (record, kind) => librarySaveOf(record, kind, ctx),
    });
}
