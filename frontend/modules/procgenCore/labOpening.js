/**
 * procgenCore/labOpening — **ONE ROOM, OPENED ONCE BY ANOTHER PANEL, AND HOW IT ENDED.**
 *
 * A host (a panel's `Edit ▸`) hands a lab page a document and asks for ONE room of it. Only the page's CLOSE of that
 * very room, in one unbroken room session, is a save (⚖ the maintainer 2026-12-20). Everything else that takes the
 * room off the screen (a source switch, a reload, another document, the room moved in its list) is not, and a room
 * index alone cannot tell the two apart: both leave the page with "no room open".
 *
 * ⇒ The HOST gives each opening an id and sends it beside the document (`load.opening`, `{id, room}`). The PAGE keeps
 * the one opening it was last given, with a state, and reports it in every announce (`labBridge`): in the
 * `labRoomEnvelope`, beside the record, and in `stateChanged`, which also goes out when the page has no document to
 * show. The host (`procgenLab/labRoomEditor.js`) saves only on `closed` with ITS OWN id.
 *
 * ── THE STATES ────────────────────────────────────────────────────────
 *   `held`     the document is in the page, the room is not open yet
 *   `open`     the room session of that room is open
 *   `closed`   the page's CLOSE folded it into the document: THE SAVE. Final.
 *   `left`     it ended any other way. Final.
 *   `refused`  the page did not take the document, with a `reason` (below). Said once, in a `stateChanged` about THAT
 *              id; the page's own kept opening is not touched by it.
 * A final state stays final: the same room opened again is the page's own room. Only the next load replaces it.
 *
 * ⛔ NO DOM, NO BUS, NO SUBSTRATE NAME: pure state, so it loads in a lab page, in the host document and in vitest.
 * ⛔ The id is a message's address, not part of a document: it never goes into a record, a download, a link or a setting.
 */

export const OPENING_HELD = 'held';
export const OPENING_OPEN = 'open';
export const OPENING_CLOSED = 'closed';
export const OPENING_LEFT = 'left';
export const OPENING_REFUSED = 'refused';

/** Every state an opening can be reported in. */
export const OPENING_STATES = Object.freeze([
    OPENING_HELD, OPENING_OPEN, OPENING_CLOSED, OPENING_LEFT, OPENING_REFUSED,
]);

/**
 * Why a page did not take the document, a closed list. The page sends the word; the HOST picks the sentence.
 *   `room-open`     another opening is still `held` or `open`, or its host is gone but its room is still open with edits:
 *                   the room stays, and its CLOSE ends this
 *   `unsaved-work`  the page holds a person's own unsaved work
 *   `document`      the page's own check refused the document (its note says why)
 *   `room`          the document is held, but its room did not open (its note says why)
 */
export const REFUSED_ROOM_OPEN = 'room-open';
export const REFUSED_UNSAVED_WORK = 'unsaved-work';
export const REFUSED_DOCUMENT = 'document';
export const REFUSED_ROOM = 'room';
export const OPENING_REFUSAL_REASONS = Object.freeze([
    REFUSED_ROOM_OPEN, REFUSED_UNSAVED_WORK, REFUSED_DOCUMENT, REFUSED_ROOM,
]);

let minted = 0;
/**
 * A new opening id. Unique across panel mounts, page reloads and tabs: a counter, the clock and a random part.
 * ⛔ Not `crypto.randomUUID`: a browser offers it only on a secure address, and the app is also opened over plain http.
 */
export function newOpeningId() {
    minted += 1;
    return `opening-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${minted}`;
}

/**
 * ⛓ **THE ROOMS OF A DOCUMENT CAN MOVE WHILE A PANEL WAITS** (⚖ the maintainer 2026-12-21), so a report may also carry:
 *   `numbers`  for each room number of the document that was handed over, that room's number now, or null once it is gone.
 *              Absent: no room moved. The record beside it has the numbers of NOW.
 *   `gone`     true: the room the panel asked for was removed there (`open`: it is still open with edits; `left`: it ended so).
 *   `leftOut`  with `closed`: `[{kind, tile, name}]`, what CLOSE left out of the room because the room it led to was removed.
 *   `placed`   with `closed`: `[{tile: {tx, ty}, id}]`, the tiles whose item is not the one the room was opened with (the maze
 *              page only: its saved room keeps where items lie, not which).
 * All four are absent in the reports of an older page, and an older host doesn't look at them.
 *
 * Is this a report of an opening: `{id, state}`, and with `refused` a `reason`?
 */
export function isOpeningReport(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
        && typeof value.id === 'string' && value.id !== '' && OPENING_STATES.includes(value.state)
        && (value.numbers === undefined || Array.isArray(value.numbers))
        && (value.leftOut === undefined || Array.isArray(value.leftOut))
        && (value.placed === undefined || Array.isArray(value.placed))
        && (value.state === OPENING_REFUSED ? OPENING_REFUSAL_REASONS.includes(value.reason) : value.reason === undefined);
}

/** The PAGE's side: the one opening it was last given. Outlives every arm, so a source switch cannot forget it. */
export function createOpeningKeeper() {
    let current = null;
    /** Is the room session of that opening still the one on screen? Stays true after a `release`. */
    let standing = false;
    /** `() => numbers`, or null: which number each room of the document as it was taken has now. */
    let follow = null;
    const numbersNow = () => {
        const numbers = follow?.() ?? null;
        return numbers?.some((now, was) => now !== was) ? numbers : null;
    };
    const numberNow = (room) => { const numbers = numbersNow(); return numbers === null ? room : (numbers[room] ?? null); };
    /** What a report says beside `{id, state}`. Taken once more when the room ends: the document may change after that. */
    const beside = () => {
        const numbers = numbersNow();
        return { ...(numbers ? { numbers } : {}), ...(numberNow(current.room) === null ? { gone: true } : {}) };
    };
    const waits = () => current !== null && (current.state === OPENING_HELD || current.state === OPENING_OPEN);
    return {
        /** The page took a document, any document: `fn` answers its numbers, from the numbers it came with. */
        follow(fn) { follow = fn; },
        /** What number has room `room` of that document now? null: it is gone. */
        numberNow,
        /** A load was TAKEN. `opening` is its `{id, room}`, or null for a load nobody waits on. */
        begin(opening) {
            current = opening ? { id: opening.id, room: opening.room, state: OPENING_HELD } : null;
            standing = false;
        },
        /** A room session opened. Only the room the host asked for, and only the first time, is the host's. */
        roomOpened(room) {
            if (current?.state !== OPENING_HELD || room !== numberNow(current.room)) return;
            current.state = OPENING_OPEN;
            standing = true;
        },
        /** The open room session ended. `closed` is the CLOSE button's word, said after its fold worked; `leftOut` and `placed` go with it. */
        roomEnded({ closed = false, leftOut = [], placed = [] } = {}) {
            if (current?.state === OPENING_OPEN) {
                current.ended = { ...beside(), ...(leftOut.length > 0 ? { leftOut } : {}), ...(closed && placed.length > 0 ? { placed } : {}) };
                current.state = closed ? OPENING_CLOSED : OPENING_LEFT;
            }
            standing = false;
        },
        /** The host stopped waiting (its panel closed, its world was replaced). Another id changes nothing. */
        release(id) {
            if (waits() && current.id === id) current.state = OPENING_LEFT;
        },
        /** Is another panel waiting for a room of the document this page holds? */
        waits,
        /**
         * ⚖ the maintainer 2026-12-20 — must a second host's room be refused? While one panel waits: always. Once that
         * panel is gone: only while its room is still open here with edits (`edits`, unwritten ones), so none are lost.
         */
        blocksAnother: (edits) => waits() || (standing && edits > 0),
        /** The number the room it waits for has now, or null when nobody waits or that room is gone. */
        waitingRoom: () => (waits() ? numberNow(current.room) : null),
        /** Did the last opening end in a save? */
        savedByClose: () => current?.state === OPENING_CLOSED,
        /** What every announce carries: `{id, state}` and what the rooms' numbers did, or null. */
        report: () => (current ? { id: current.id, state: current.state, ...(waits() ? beside() : current.ended) } : null),
    };
}
