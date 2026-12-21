/**
 * mazeRoom/mazeKeepOwnWork — **A PERSON'S OWN SET AND ROOM IN THE MAZE LAB ARE NOT LOST TO THE NEXT DOCUMENT.**
 *
 * ⚖ the maintainer 2026-12-20 and 2026-12-21, sentences word for word:
 *   · another panel's Edit ▸ replaces a changed set only once it is saved under "Recent sets". Not saved: it stays;
 *   · a person's own load over a room open with edits is refused (`labOpeningTexts.LOAD_OVER_EDITS_TEXT`).
 * ⛔ NO DOM, no library import: the page hands in what is unsaved and how to save it.
 */

/** The status line when a changed set could not be saved, so a panel's room was not opened over it. */
export const SET_NOT_KEPT_TEXT = 'Your set could not be saved under "Recent sets", so it was not replaced. '
    + 'Download it, or load another set, then press Edit ▸ again.';

/** A save takes well under a second; a browser that has not answered by then is taken for one that will not. */
export const KEEP_WAIT_MS = 10_000;
/** A set that changes again during its save is saved again, this many times at most. */
export const KEEP_ROUNDS = 3;

/**
 * Save until nothing is unsaved. ⛔ Always ends: a write that never answers is a failed one.
 * @param {object} o
 * @param {() => object|null} o.unsaved          the record that is not in the library yet, or null
 * @param {(record: object) => Promise<boolean>} o.keep  true once exactly that record is in the library
 * @param {number} [o.waitMs]  for all rounds together
 * @returns {Promise<boolean>} is everything safe?
 */
export async function keepUntilSaved({ unsaved, keep, waitMs = KEEP_WAIT_MS, rounds = KEEP_ROUNDS }) {
    let timer = null;
    const late = new Promise((resolve) => { timer = globalThis.setTimeout(() => resolve(false), waitMs); });
    try {
        for (let i = 0; i < rounds; i += 1) {
            const record = unsaved();
            if (record === null) return true;
            const saved = await Promise.race([Promise.resolve().then(() => keep(record)).catch(() => false), late]);
            if (saved !== true) return false;
        }
        return unsaved() === null;
    } finally {
        globalThis.clearTimeout(timer);
    }
}

/**
 * A save of `record` landed: the set session `session` (`{lineageId, parent}`) goes on from it, also under a later writer.
 * ⛔ Written onto the session the save was FOR, never onto the one held by the time the answer comes.
 */
export function noteLanded(session, record, answer) {
    session.lineageId = answer.lineage_id;
    if (!answer.draft) session.parent = answer.entry_id;
    session.landed = record;
}

/**
 * The unwritten edits of the room that is open in the Seedling page inside `iframe`, read from that page's own readout (`watchViewer`'s `__editorEdit`, same origin).
 * ⛔ Not the `edits` it publishes in `procgenLab:stateChanged`: `watchSummary` takes those from the GENERATE readout, so they
 * stay 0 on this arm, and an edit publishes nothing at all (measured 2026-12-21: 1 edit, published 0).
 * ⛔ Nothing readable, a page that is still loading, or no room open there: 0. No refusal on a guess. ⛓ The room's NUMBER is
 * not asked: a room keeps its edits when the rooms around it change there, and then it may have another one. It can't be a
 * different room: opening one ends the opening, so the maze page drops the frame (`onLeft`).
 */
export function framedRoomEdits(iframe) {
    try {
        const page = iframe?.contentWindow;
        // ⛓ its SOURCE menu names the view it is in: once that is not the editor any more, the room was left and its count is a leftover
        const view = page?.document?.getElementById('source')?.value;
        if (view !== undefined && view !== 'edit') return 0;
        const edit = page?.__editorEdit;
        return Number.isInteger(edit?.set?.openRoom) && Number.isInteger(edit.edits) ? edit.edits : 0;
    } catch {
        return 0;
    }
}
