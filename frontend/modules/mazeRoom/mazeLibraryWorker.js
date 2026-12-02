/**
 * mazeLibraryWorker — the module worker the maze lab saves through (document library B4; the Seedling lab's
 * `watchLibraryWorker.js` with the maze engine).
 *
 * One per page, created at the FIRST save point (`seedlingDemo/watchLibrary.js` with the maze profile). Messages are handled strictly in
 * order (the engine's queue), so a draft posted before a save point is written before it, and the
 * lineage minted by the first save is the one every later save uses.
 *
 *   page → worker  {type: 'init', dbName, schemas, source}
 *                  {type: 'start', id, lineageId, parent}       a set was loaded (a new session)
 *                  {type: 'save', id, record, kind, savedBecause, failNext}
 *   worker → page  {id, answer}                                  answer = the save queue's
 */
import { serveLibraryWorker } from '../seedlingDemo/labLibraryEngine.js';
import { createLibraryEngine } from './mazeLibraryEngine.js';

serveLibraryWorker(createLibraryEngine);
