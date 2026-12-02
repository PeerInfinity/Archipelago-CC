/**
 * mazeLibraryEngine — the maze lab's library writer, assembled (document library B4): the maze member builder
 * (`mazeLibraryMembers`) over the lab-neutral engine (`seedlingDemo/labLibraryEngine.js`, shared with the Seedling
 * lab: the save queue and the document library). It runs inside `mazeLibraryWorker.js`, and in-process where no
 * module worker exists. ⛔ It imports no Seedling member builder (js-29, B4).
 */
import { createLibraryEngineOver } from '../seedlingDemo/labLibraryEngine.js';
import { MAZE_LIBRARY_SUBSTRATE, librarySaveOf, membersContextOf } from './mazeLibraryMembers.js';

/**
 * @param {{dbName?: string, backend?: object, schemas?: object, source: {page, tab_id}}} o
 */
export function createLibraryEngine({ dbName, backend = null, schemas = {}, source }) {
    const ctx = membersContextOf(schemas);
    return createLibraryEngineOver({
        dbName, backend, source, substrate: MAZE_LIBRARY_SUBSTRATE,
        membersOf: (record, kind) => librarySaveOf(record, kind, ctx),
    });
}
