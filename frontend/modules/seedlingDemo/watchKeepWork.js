/**
 * seedlingDemo/watchKeepWork — **WHAT THE SEEDLING LAB DOES WHEN SOMETHING WOULD REPLACE A PERSON'S WORK**, in one place.
 *
 * The page (`watchViewer.js`) says what it holds and what arrives; this answers go on (null), ask or refuse, with the sentence.
 * ⚖ the maintainer 2026-12-21 (e9ce848b, ccd35b64, 909ccc05): the sentences are approved word for word. ⛔ The page asks BEFORE it changes anything: the menu,
 * the address, the frame, the document it holds, the library.
 * ⛔ NO DOM and no state of its own, so every case is a node row.
 */
import { REFUSED_ROOM_OPEN, REFUSED_UNSAVED_WORK } from '../procgenCore/labOpening.js';
import { LEVEL_OVER_EDITS, NOT_LOADED } from '../procgenCore/labProtocol.js';
import { LEVEL_OVER_EDITS_TEXT, LOAD_OVER_EDITS_TEXT, OVERLAY_OVER_EDITS_TEXT, SOURCE_OVER_EDITS_TEXT, overGoneText } from '../procgenLab/labOpeningTexts.js';
import { discardForLoadPrompt, discardForRoomPrompt, discardForSourcePrompt } from './watchEditLevel.js';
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
const overLevelText = (head, level, press) => `The ${head}, because ${level} has unsaved edits. Download the level or undo its edits, `
    + `then press ${press} again.`;
/** ⚖ the maintainer 2026-12-22 — the same for a level from GENERATE that EDIT holds: no file but the OEL brings that one back, so the sentence names its button. */
const overMadeLevelText = (head, level, press) => `The ${head}, because ${level} has unsaved edits. Press "Download the ROOM as OEL", `
    + `then press ${press} again.`;
const WHAT = Object.freeze({ levelset: 'set', overlay: 'overlay', level: 'level' });
/** The refusal of `what` over the edited level, EDIT's or GENERATE's, or null when there is none. */
const overLevel = (by, what, held) => {
    if (held.editedLevel === null && !held.generated) return null;
    const level = held.generated ? 'the generated level' : `level ${held.editedLevel}`;
    const say = held.levelMade && !held.generated ? overMadeLevelText : overLevelText;
    return {
        refuse: by === BY_EDIT ? say('room was not opened', level, 'Edit ▸') : say(`${WHAT[what]} was not loaded`, level, 'SEND'),
        reason: REFUSED_UNSAVED_WORK,
    };
};

/** ⚖ the maintainer 2026-12-21 — anything that would drop the edits of a generated level. */
export const DISCARD_GENERATED_TEXT = 'The generated level has unsaved edits. Discard them and go on?';

/** ⚖ the maintainer 2026-12-21 (909ccc05): these views show GENERATE's level with its edits, so picking them asks no more than their buttons there do. */
const TAKES_THE_LEVEL = Object.freeze(['solve', 'manual']);

/** ⚖ the maintainer 2026-12-21 — an edit on a room that CLOSE has ended: it would reach no set. */
export const ROOM_CLOSED_TEXT = 'This room is closed. Press OPEN to edit it again.';
/** ⚖ the maintainer 2026-12-22 — the room was removed, or another set came over it, and its picture is still there. */
export const ROOM_ENDED_TEXT = 'This room is no longer open. Press OPEN on a room of the set to edit it.';
/** How the room on the canvas ended (`roomOver`), and what a press on it is told. */
export const ROOM_OVER_TEXT = Object.freeze({ closed: ROOM_CLOSED_TEXT, ended: ROOM_ENDED_TEXT });
/**
 * `adapter` for the EDIT view's own session, with every finished press refused while `roomOver()` names an end. ⛔ A new object: the
 * adapter given is left as it was. ⚠ UNDO and REDO don't ask an adapter (`editCore`), so the page asks before those two itself.
 */
export const refusingWhenOver = (adapter, roomOver) => ({
    ...adapter,
    pressRefusal: () => (roomOver() === null ? null : { reason: `room-${roomOver()}`, description: ROOM_OVER_TEXT[roomOver()] }),
});

/** What the page holds when there is nothing to lose. */
export const NOTHING_HELD = Object.freeze({ heldSetId: null, unsaved: false, roomEdits: 0, gone: null, openRoom: null, hostRoomOpen: false, editedLevel: null, levelMade: false, generated: false, setOps: 0, elsewhere: false });

/** What arrives: the SOURCE or SIDE menu, a panel's Edit ▸, the lab panel's SEND, a load button of the page's own, a room of the held set to open, or a button of GENERATE's that makes the level anew. */
export const BY_SOURCE = 'source';
export const BY_EDIT = 'edit';
export const BY_SEND = 'send';
export const BY_OWN = 'own';
export const BY_ROOM = 'room';
export const BY_REMAKE = 'remake';

/**
 * @param {{by: string, what?: 'levelset'|'overlay'|'level', setId?: string|null, room?: number, source?: string}} asked
 * @param {typeof NOTHING_HELD} held  `roomEdits`: the open room's unwritten edits; `gone`: the sentence about that room
 *   once it is gone from the set, else null; `unsaved`: the set differs from its last save;
 *   `editedLevel`: the number of a level on the canvas that is no room of the set and has edits nobody downloaded, or null;
 *   `levelMade`: that level came from GENERATE's "Open in editor"; `generated`: GENERATE's level has edits nobody downloaded;
 *   `setOps`: the set's edits, saved or not (an overlay starts a new list, so a download doesn't free it);
 *   `elsewhere`: the page shows another view than EDIT
 * @returns {null|{ask: string}|{refuse: string, reason: string, sendWhy?: string}}  `reason`: `labOpening`'s word for the host;
 *   `sendWhy`: `labProtocol`'s word for the panel's SEND, where the reason doesn't say it
 */
export function keepWorkVerdict({ by, what = null, setId = null, room = null, source = null }, held = NOTHING_HELD) {
    // ⛓ An open room with edits never gets here: the page refuses that opening with its own note
    if (by === BY_ROOM) return held.editedLevel !== null ? { ask: discardForRoomPrompt(held.editedLevel, room) } : null;
    if (by === BY_REMAKE) return held.generated ? { ask: DISCARD_GENERATED_TEXT } : null;
    const roomOpen = held.roomEdits > 0;
    // ⛓ "CLOSE it first" would drop the edits of a room that was removed. ⛔ `unsaved-work`: the word that sends another panel here
    if (roomOpen && held.gone) {
        return { refuse: by === BY_EDIT ? held.gone : overGoneText(by === BY_SOURCE ? 'source' : WHAT[what], held.gone), reason: REFUSED_UNSAVED_WORK };
    }
    if (by === BY_SOURCE) {
        if (roomOpen) return { refuse: SOURCE_OVER_EDITS_TEXT, reason: REFUSED_ROOM_OPEN };
        if (held.generated) return TAKES_THE_LEVEL.includes(source) ? null : { ask: DISCARD_GENERATED_TEXT };
        return held.editedLevel !== null ? { ask: discardForSourcePrompt(held.editedLevel) } : null;
    }
    // ⛓ A person's own load of a set leaves an edited level on the canvas; a level replaces it
    if (by === BY_OWN) {
        const text = { levelset: LOAD_OVER_EDITS_TEXT, overlay: OVERLAY_OVER_EDITS_TEXT, level: LEVEL_OVER_EDITS_TEXT }[what];
        if (roomOpen) return { refuse: text, reason: REFUSED_ROOM_OPEN };
        return what === 'level' && held.editedLevel !== null ? { ask: discardForLoadPrompt(held.editedLevel) } : null;
    }
    if (what === 'level') {
        return roomOpen ? { refuse: LEVEL_OVER_EDITS_TEXT, reason: REFUSED_ROOM_OPEN, sendWhy: LEVEL_OVER_EDITS } : overLevel(by, what, held);
    }
    if (what === 'levelset') {
        const why = handoverRefusalOf({ ...held, handedSetId: setId });
        if (why && by === BY_SEND) return { refuse: held.elsewhere ? SET_OVER_WORK_ELSEWHERE_TEXT : SET_OVER_WORK_TEXT, reason: REFUSED_UNSAVED_WORK };
        return why ? { refuse: `the HAND-OVER was REFUSED — ${why}`, reason: REFUSED_UNSAVED_WORK } : overLevel(by, what, held);
    }
    if (what === 'overlay' && by === BY_SEND) {
        if (roomOpen) return { refuse: OVERLAY_OVER_EDITS_TEXT, reason: REFUSED_ROOM_OPEN, sendWhy: NOT_LOADED };
        return held.setOps > 0 ? { refuse: OVERLAY_OVER_SET_TEXT, reason: REFUSED_UNSAVED_WORK } : overLevel(by, what, held);
    }
    return null;
}

/**
 * ⚖ the maintainer 2026-12-21 — THE SAVES MADE BEFORE THE LIBRARY'S WRITER HAS LOADED (it is fetched at the first one). Each is kept with the set
 * session and the library entry it was made for: another set may be on screen by the time the writer is there.
 * @param {Array<{of: object, library: object, why: string, at: object}>} early  in the order they were made; `at`: the record then
 * @param {object} writer  `createLabLibrary`'s
 * @param {object|null} now  the set session on screen: the caller starts the writer on it again when this returns false
 * @returns {boolean}  is the writer on `now`'s entry
 */
export function writeEarlySaves(early, writer, now) {
    let of = null;
    for (const save of early) {
        // ⛓ Starting another session writes the draft that the one before still owes, from ITS record
        if (save.of !== of) writer.startSession(save.library, () => save.of.record());
        of = save.of;
        // ⛓ A save point saves the record it was pressed on; an edit's draft reads the session when it fires, as ever
        writer.changed(save.why, save.at);
    }
    return of === null || of === now;
}

/**
 * …and when EDIT was left before the writer had loaded: the same saves, by a writer of no view. ⛔ It reads each save's own set session, never what
 * is on screen. ⛓ The list is EMPTIED here: the EDIT the person comes back to shares it, so each save is written once, by whoever takes it first.
 * @param {(first: object) => object} writerFor  a writer for the first save's set, without a status line
 * @returns {Promise<void>}  done once the last one has an answer: only then does its library entry have a number to go on with
 */
export async function writeLateSaves(early, writerFor) {
    const taken = early.splice(0);
    if (taken.length === 0) return;
    const writer = writerFor(taken[0]);
    writeEarlySaves(taken, writer, null);
    await writer.keep(taken.at(-1).of.record()); // ⛓ now, not after the draft's delay; a record already on its way isn't sent twice
}
