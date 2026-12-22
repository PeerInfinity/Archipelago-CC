/**
 * seedlingDemo/watchKeepWork — **WHAT THE SEEDLING LAB DOES WHEN SOMETHING WOULD REPLACE A PERSON'S WORK**, in one place.
 *
 * The page (`watchViewer.js`) says what it holds and what arrives; this answers go on (null), ask or refuse, with the sentence.
 * ⚖ the maintainer 2026-12-21: the sentences are approved word for word. ⛔ The page asks BEFORE it changes anything: the menu,
 * the address, the frame, the document it holds, the library.
 * ⛔ NO DOM and no state of its own, so every case is a node row.
 */
import { REFUSED_ROOM_OPEN, REFUSED_UNSAVED_WORK } from '../procgenCore/labOpening.js';
import { LEVEL_OVER_EDITS, NOT_LOADED } from '../procgenCore/labProtocol.js';
import { LEVEL_OVER_EDITS_TEXT, LOAD_OVER_EDITS_TEXT, OVERLAY_OVER_EDITS_TEXT, SOURCE_OVER_EDITS_TEXT, overGoneText } from '../procgenLab/labOpeningTexts.js';
import { discardForLoadPrompt, discardForSourcePrompt } from './watchEditLevel.js';
import { handoverRefusalOf } from './watchSetIdentity.js';

/** ⚖ the maintainer 2026-12-21 — a set by SEND over unsaved work. */
const overWorkText = (way) => `The set was not loaded, because this lab still holds unsaved work. ${way} and download your set, then press SEND again.`;
export const SET_OVER_WORK_TEXT = overWorkText('CLOSE any open room');
/** …in every view but EDIT, where CLOSE and the download are not on screen. */
export const SET_OVER_WORK_ELSEWHERE_TEXT = overWorkText('Set SOURCE to EDIT');

/** ⚖ the maintainer 2026-12-21 — an overlay by SEND over a set with edits. */
export const OVERLAY_OVER_SET_TEXT = 'The overlay was not loaded, because the set in this lab has changes. '
    + 'Undo them, then press SEND again.';

/** ⚖ the maintainer 2026-12-21 — a level with unsaved edits, and something sent or opened over it. */
const overLevelText = (head, level, press) => `The ${head}, because level ${level} has unsaved edits. Download the level or undo its edits, `
    + `then press ${press} again.`;
const WHAT = Object.freeze({ levelset: 'set', overlay: 'overlay', level: 'level' });
/** The refusal of `what` over the edited level, or null when there is none. */
const overLevel = (by, what, level) => (level === null ? null : {
    refuse: by === BY_EDIT ? overLevelText('room was not opened', level, 'Edit ▸') : overLevelText(`${WHAT[what]} was not loaded`, level, 'SEND'),
    reason: REFUSED_UNSAVED_WORK,
});

/** What the page holds when there is nothing to lose. */
export const NOTHING_HELD = Object.freeze({ heldSetId: null, unsaved: false, roomEdits: 0, gone: null, openRoom: null, hostRoomOpen: false, editedLevel: null, setOps: 0, elsewhere: false });

/** What arrives: the SOURCE or SIDE menu, a panel's Edit ▸, the lab panel's SEND, or a load button of the page's own. */
export const BY_SOURCE = 'source';
export const BY_EDIT = 'edit';
export const BY_SEND = 'send';
export const BY_OWN = 'own';

/**
 * @param {{by: string, what?: 'levelset'|'overlay'|'level', setId?: string|null}} asked
 * @param {typeof NOTHING_HELD} held  `roomEdits`: the open room's unwritten edits; `gone`: the sentence about that room
 *   once it is gone from the set, else null; `unsaved`: the set differs from its last save;
 *   `editedLevel`: the number of a level on the canvas that is no room of the set and has edits nobody downloaded, or null;
 *   `setOps`: the set's edits, saved or not (an overlay starts a new list, so a download doesn't free it);
 *   `elsewhere`: the page shows another view than EDIT
 * @returns {null|{ask: string}|{refuse: string, reason: string, sendWhy?: string}}  `reason`: `labOpening`'s word for the host;
 *   `sendWhy`: `labProtocol`'s word for the panel's SEND, where the reason doesn't say it
 */
export function keepWorkVerdict({ by, what = null, setId = null }, held = NOTHING_HELD) {
    const roomOpen = held.roomEdits > 0;
    // ⛓ "CLOSE it first" would drop the edits of a room that was removed. ⛔ `unsaved-work`: the word that sends another panel here
    if (roomOpen && held.gone) {
        return { refuse: by === BY_EDIT ? held.gone : overGoneText(by === BY_SOURCE ? 'source' : WHAT[what], held.gone), reason: REFUSED_UNSAVED_WORK };
    }
    if (by === BY_SOURCE) {
        if (roomOpen) return { refuse: SOURCE_OVER_EDITS_TEXT, reason: REFUSED_ROOM_OPEN };
        return held.editedLevel !== null ? { ask: discardForSourcePrompt(held.editedLevel) } : null;
    }
    // ⛓ A person's own load of a set leaves an edited level on the canvas; a level replaces it
    if (by === BY_OWN) {
        const text = { levelset: LOAD_OVER_EDITS_TEXT, overlay: OVERLAY_OVER_EDITS_TEXT, level: LEVEL_OVER_EDITS_TEXT }[what];
        if (roomOpen) return { refuse: text, reason: REFUSED_ROOM_OPEN };
        return what === 'level' && held.editedLevel !== null ? { ask: discardForLoadPrompt(held.editedLevel) } : null;
    }
    if (what === 'level') {
        return roomOpen ? { refuse: LEVEL_OVER_EDITS_TEXT, reason: REFUSED_ROOM_OPEN, sendWhy: LEVEL_OVER_EDITS } : overLevel(by, what, held.editedLevel);
    }
    if (what === 'levelset') {
        const why = handoverRefusalOf({ ...held, handedSetId: setId });
        if (why && by === BY_SEND) return { refuse: held.elsewhere ? SET_OVER_WORK_ELSEWHERE_TEXT : SET_OVER_WORK_TEXT, reason: REFUSED_UNSAVED_WORK };
        return why ? { refuse: `the HAND-OVER was REFUSED — ${why}`, reason: REFUSED_UNSAVED_WORK } : overLevel(by, what, held.editedLevel);
    }
    if (what === 'overlay' && by === BY_SEND) {
        if (roomOpen) return { refuse: OVERLAY_OVER_EDITS_TEXT, reason: REFUSED_ROOM_OPEN, sendWhy: NOT_LOADED };
        return held.setOps > 0 ? { refuse: OVERLAY_OVER_SET_TEXT, reason: REFUSED_UNSAVED_WORK } : overLevel(by, what, held.editedLevel);
    }
    return null;
}
