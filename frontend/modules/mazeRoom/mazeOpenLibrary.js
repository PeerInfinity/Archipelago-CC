/**
 * mazeRoom/mazeOpenLibrary — **HOW THE MAZE LAB OPENS A REGION LIBRARY A PERSON BRINGS BACK TO IT** (Recent sets, paste, a file,
 * a world's region-library part). Two things that are errors everywhere else are not in the way here, because this is the
 * place where they are put right:
 *   · an `exit pocket:` is a WARNING (tile-d3-exit-pocket, ⚖ design-13 ruling (C), 2026-12-07), so a won't-play draft saved
 *     for a pocket, or a saved copy of a pack from before its repair, still opens to be carved;
 *   · a room WITHOUT AN EXIT opens (⚖ the maintainer 2026-12-20): ADD ROOM makes one, and the lab saves it as a draft.
 * Every other error stays one. ⛔ Only these doors: the served-pack pick and `?library=` keep the plain check, and a HOST's
 * document keeps the no-exit error (`fromHost`). REPORT, the downloads and a filed version go on refusing such a room.
 */
import { parseRegionLibrary, registryCapabilityCheck } from '../procgenPipeline/regionLibraryLoader.js';
import { pocketsAsWarnings } from './mazeExitPocket.js';

/** @returns {{ok: boolean, library: object|null, errors: string[], warnings: string[]}} */
export function parseForOpen(text, { fromHost = false } = {}) {
    return parseRegionLibrary(text, { capabilityCheck: pocketsAsWarnings(registryCapabilityCheck), allowNoExit: !fromHost });
}
