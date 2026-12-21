/**
 * procgenCore/setRoomFollow — **THE OPEN ROOM GOES ALONG WHEN THE SET AROUND IT CHANGES** (⚖ the maintainer 2026-12-21, ccd35b64
 * item 7), in both labs. The room session stays the same object with its edits, undo and redo; here it learns its number of
 * now, and gets the set's room of now under its edits (`editCore`'s `rebase`).
 *
 * ⛓ **THE ROOM NUMBERS INSIDE AN OPEN ROOM ARE THE LAB'S OF NOW**, in what the set holds and in the person's own edits. A room
 * that something in here leads to and that is gone gets a number past the end of the list, one of its own: it can't be
 * taken for another room, a moved or copied door keeps it, and it gets its real number back when an UNDO brings the room back.
 *
 * ⛔ PULLED, not pushed: every reader asks `now()` first, which looks at the set's record. So a set change by any route counts,
 * and no route can be forgotten. ⛔ NO DOM.
 */
import { roomBookOf } from './setEditorCore.js';

/**
 * @param {object} o
 * @param {{session: object, adapter: object}} o.held  the set session and its adapter
 * @param {number} o.index    the room's number at the opening
 * @param {object} o.room     its edit session (`editCore`)
 * @param {(index: number) => object} o.read  the set's room `index` of now, as the page opens it
 * @param {null|{record: Function, op: Function}} [o.numbers]  how this lab's rooms name other rooms, null when they don't:
 *   `record(index, record, remap) => {record, gone}` and `op(index, record, op, remap) => op`; and whose door counts:
 *   `doors(index, {origin, base, mine, theirs}) => {record, start, clashes}` (`mergeRoomDoors`)
 *   `copied(renumber)`, optional: what the person copied in the open room gets the same numbers, `renumber(op) => op`
 */
export function followRoom({ held, index, room, read, numbers = null }) {
    const book = roomBookOf(held.session, held.adapter);
    book.note();
    const token = book.tokens()[index];
    /** The rooms that the numbers inside the open room mean: the set's, then the ones that are gone. */
    let list = [...book.tokens()];
    let seen = held.session.record();
    let at = index;
    let last = index;
    /** The room as it was opened, with the numbers of `list`. */
    let origin = room.baseRecord();

    /** Take the room to the numbers of `next`, over `base`. Answers whether it went. */
    const move = (base, next) => {
        const remap = (old) => {
            if (!Number.isInteger(old) || old < 0) return old;
            // ⛓ a number that named no room must not come to name one
            return old < list.length ? next.indexOf(list[old]) : old - list.length + next.length;
        };
        const inOp = (op) => (numbers === null ? op : numbers.op(last, room.record(), op, remap));
        const lists = { ops: room.ops().map(inOp), undone: room.undoneOps().map(inOp) };
        const renumbered = (record) => (numbers === null ? record : numbers.record(last, record, remap).record);
        const own = { origin: renumbered(origin), base: renumbered(room.baseRecord()), mine: renumbered(room.record()) };
        const start = base === null || numbers === null ? base : numbers.doors(last, { ...own, theirs: base }).start;
        // ⛓ an edit that doesn't fit the set's room of now: what is on the screen stays, with the numbers of now
        const went = (start !== null && room.rebase(start, lists).ok) || room.rebase(own.base, lists).ok;
        if (!went) return;
        numbers?.copied?.((op) => numbers.op(last, room.record(), op, remap));
        list = next;
        origin = own.origin;
    };

    const now = () => {
        const record = held.session.record();
        if (record !== seen) {
            seen = record;
            book.note();
            const tokens = book.tokens();
            at = book.numberOf(token);
            if (at !== null) last = at;
            move(at === null ? null : read(at), [...tokens, ...list.filter((t) => !tokens.includes(t))]);
        }
        return at;
    };

    return Object.freeze({
        /** The room's number of now, or null once it is gone from the set. */
        now,
        /** The last number it had. */
        last: () => { now(); return last; },
        /** Its name; for a gone room the last one it had. */
        name: () => { now(); return book.nameOf(token); },
        /** Can UNDO of the set bring it back? */
        canReturn: () => book.canReturn(token),
        /**
         * The room as CLOSE saves it: what leads to a room that is gone is left out, and listed in `gone` with that room's `name`.
         * Its doors are the set's of now unless the person changed them; `clashes`: such a door that the set had connected, with the
         * other room's `name`.
         * @returns {{record: object, gone: Array<{kind: string, tile: object, name: string}>, clashes: Array<{tile: object, name: string}>}}
         */
        closing: () => {
            const index = now();
            if (numbers === null) return { record: room.record(), gone: [], clashes: [] };
            const tokens = book.tokens();
            const count = tokens.length;
            // ⛔ through the token, never by comparing with `count`: after a `move` that fitted nowhere `list` is an older numbering
            const toNow = (n) => {
                if (!Number.isInteger(n) || n < 0) return n;
                return n < list.length ? book.numberOf(list[n]) : Math.max(n, count);
            };
            const mine = room.record();
            const doors = index !== null && tokens.every((t, n) => t === list[n])
                ? numbers.doors(index, { origin, base: room.baseRecord(), mine, theirs: read(index) }) : { record: mine, clashes: [] };
            const { record, gone } = numbers.record(index, doors.record, toNow);
            return {
                record, gone: gone.map((ref) => ({ ...ref, name: book.nameOf(list[ref.to]) })),
                clashes: doors.clashes.map((ref) => ({ ...ref, name: book.nameOf(tokens[ref.to]) })),
            };
        },
    });
}
