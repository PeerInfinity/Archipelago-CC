/**
 * mazeLibrary — THE MAZE LAB SAVES INTO THE DOCUMENT LIBRARY BY ITSELF (document library B4).
 *
 * The Seedling lab's page-side writer (`seedlingDemo/watchLibrary.js`: the draft debounce, the save queue, the status
 * line, "NOT saved", the leave warning, the one `persist()` request, "Recent sets") with the maze lab's PROFILE: its
 * page, its banner owner, its worker (`mazeLibraryWorker.js`) and its in-process engine (`mazeLibraryEngine.js`).
 * ⛔ NO `banner`: the app's storage banner is under `frontend/app/`, which this page's import graph holds to zero
 * (`check-maze-lab.mjs`), so a full disk is the status line's "NOT saved — storage full" alone.
 * ⛓ One copy of the writer; the maze adds only what is the maze's (`mazeLibraryMembers.js`: what a version holds).
 *
 * ⛓ Loaded DYNAMICALLY by `mazeLabView.js` at the first save point or the first press of "Recent sets", so a
 * standalone boot fetches nothing new and nothing restores on reload.
 */
import { createLabLibrary, showRecentSets } from '../seedlingDemo/watchLibrary.js';

/** The `source.page` of every maze save. */
export const MAZE_LIBRARY_PAGE = 'mazeRoom/lab.html';

/** ⛓ The maze lab's profile for the shared writer. */
export const MAZE_LIBRARY_PROFILE = Object.freeze({
    page: MAZE_LIBRARY_PAGE,
    owner: 'maze lab',
    workerUrl: () => new URL('./mazeLibraryWorker.js', import.meta.url),
    workerName: 'maze-lab-library',
    engine: () => import('./mazeLibraryEngine.js'),
});

/** `watchLibrary.createLabLibrary` with the maze profile (same options otherwise). */
export function createMazeLabLibrary(options) {
    return createLabLibrary({ ...options, profile: MAZE_LIBRARY_PROFILE });
}

export { showRecentSets };
