/**
 * procgenLab/labOpeningTexts — **WHAT A PANEL SAYS WHEN ITS ROOM IN A LAB ENDED WITHOUT A SAVE.**
 *
 * ⚖ the maintainer 2026-12-20: these sentences are approved word for word, for every panel that opens a room in a lab.
 * `name` is the panel's own name for the room. ⛔ PURE DATA: the standalone lab page reads this too.
 */

import { REFUSED_ROOM_OPEN, REFUSED_UNSAVED_WORK } from '../procgenCore/labOpening.js';
import { LEVEL_OVER_EDITS, NOT_LOADED, SET_OVER_EDITS } from '../procgenCore/labProtocol.js';
import { LAB_MODULES } from './labModules.js';

/** The room ended without CLOSE, or `gone`: with it, after it was removed. `reopen: false` where the panel has no Edit ▸ for that room any more. */
export function leftWithoutCloseText(name, { reopen = true, gone = false } = {}) {
    return `"${name}" was ${gone ? 'removed in the lab' : 'left without CLOSE'}, so nothing was saved.${reopen ? ' Press Edit ▸ to open it again.' : ''}`;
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
/** ⚖ the maintainer 2026-12-21 — the same for a single level sent to the Seedling lab: its status line, and the lab panel. */
export const LEVEL_OVER_EDITS_TEXT = 'The level was not loaded, because a room with edits is still open. CLOSE it first.';
/** ⚖ the maintainer 2026-12-21 — the same for an overlay, in the Seedling lab. */
export const OVERLAY_OVER_EDITS_TEXT = 'The overlay was not loaded, because a room with edits is still open. CLOSE it first.';
/** ⚖ the maintainer 2026-12-21 — either lab's SOURCE menu over a room that is open with edits. The menu goes back. */
export const SOURCE_OVER_EDITS_TEXT = 'The source was not changed, because a room with edits is still open. CLOSE it first.';
/**
 * ⚖ the maintainer 2026-12-21 (a6417b4b) — the four above for an open room that was REMOVED from its set, where CLOSE would drop
 * the edits: the first part, then `gone`, the room's own sentence (`setRoomTexts.goneWithEditsText`).
 */
export const overGoneText = (what, gone) => `The ${what} was not ${what === 'source' ? 'changed' : 'loaded'}. ${gone}`;
/** ⚖ the maintainer 2026-12-21 — the lab panel, for a SEND the lab did not take. */
export const SEND_NOT_LOADED_TEXT = 'The lab did not load this. Its status line says why.';

const SEND_REFUSED_TEXTS = Object.freeze({
    [SET_OVER_EDITS]: LOAD_OVER_EDITS_TEXT, [LEVEL_OVER_EDITS]: LEVEL_OVER_EDITS_TEXT, [NOT_LOADED]: SEND_NOT_LOADED_TEXT,
});
/** What the lab panel says for `labProtocol`'s word. No word, or one it doesn't know: the sentence there was before the words. */
export const sendRefusedText = (why) => (Object.hasOwn(SEND_REFUSED_TEXTS, why ?? '') ? SEND_REFUSED_TEXTS[why] : LOAD_OVER_EDITS_TEXT);
