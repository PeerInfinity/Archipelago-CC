/**
 * procgenLab/labOpeningTexts — **WHAT A PANEL SAYS WHEN ITS ROOM IN A LAB ENDED WITHOUT A SAVE.**
 *
 * ⚖ the maintainer 2026-12-20: these sentences are approved word for word, for every panel that opens a room in a lab.
 * `name` is the panel's own name for the room. ⛔ PURE DATA: the standalone lab page reads this too.
 */

import { REFUSED_ROOM_OPEN, REFUSED_UNSAVED_WORK } from '../procgenCore/labOpening.js';
import { LAB_MODULES } from './labModules.js';

/** The room ended without CLOSE. `reopen: false` where the panel has no Edit ▸ for that room any more. */
export function leftWithoutCloseText(name, { reopen = true } = {}) {
    return `"${name}" was left without CLOSE, so nothing was saved.${reopen ? ' Press Edit ▸ to open it again.' : ''}`;
}

/** The lab did not open the room, by `labOpening`'s reason. */
export function notOpenedText(name, page, reason) {
    const lab = LAB_MODULES[page].shortName;
    if (reason === REFUSED_ROOM_OPEN) {
        return `"${name}" was not opened, because another room is still open in the ${lab}. CLOSE that one first.`;
    }
    if (reason === REFUSED_UNSAVED_WORK) {
        return `"${name}" was not opened: the ${lab} still holds unsaved work. The lab's status line says more.`;
    }
    return `"${name}" was not opened: the ${lab} could not open it. The lab's status line says more.`;
}

/** The maze lab's own load buttons, while a room another panel opened is open there. */
export function loadRefusedText(name) {
    return `Nothing was loaded: "${name}" is still open for another panel. CLOSE the room first; its edits go back there.`;
}

/** A person's own load of a set over a room of theirs that is open with edits: the maze lab's note, and the lab panel's for SEND. */
export const LOAD_OVER_EDITS_TEXT = 'The set was not loaded, because a room with edits is still open. CLOSE it first.';
