/**
 * mazeRoom/mazeForeignRoom — **A WORLD'S SEEDLING ROOM, OPEN IN THE OTHER LAB'S PAGE, FINDS ITS WAY BACK.**
 *
 * The page in the frame gets a copy of the level set and gives a changed copy back. The world may have changed meanwhile, so
 * ⚖ the maintainer 2026-12-20/21 (a0f93c6b, ed3f0eea, f3df9821): the room is saved into the room that was opened, wherever it
 * stands now, with the room numbers inside it corrected; what leads to a room that is gone is left out, and said.
 *
 * ⛔ NO DOM. `held` is `{session, adapter, parts}`: the world's set session, its adapter and its part descriptors.
 */
import { canonicalJson } from '../procgenCore/editCore.js';
import { roomBookOf, roomNumberMap } from '../procgenCore/setEditorCore.js';
import { goneRoomLabel, goneWithEditsText, roomGoneText, savedWithoutText } from '../procgenCore/setRoomTexts.js';
import { partAt, partNamed } from '../procgenCore/worldSetAdapter.js';

const WHERE = 'world';

/** One part's tokens, in the part's own number order. */
const partTokens = (held, partId) => {
    const { offset, count } = partNamed(held.session.record(), partId, held.parts, 'a room of the other lab');
    return roomBookOf(held.session, held.adapter).tokens().slice(offset, offset + count);
};

/** Taken when room `index` is handed out. */
export function openedForeignRoom(held, index) {
    const book = roomBookOf(held.session, held.adapter);
    book.note();
    const { part, local } = partAt(held.session.record(), index, held.parts, 'openSetRoomAt');
    return Object.freeze({
        part: part.id, local, token: book.tokens()[index], tokens: Object.freeze(partTokens(held, part.id)),
        sent: part.levelOfRoom(held.session.record().parts[part.id].rooms[local]),
    });
}

/** Where the opened room stands now, `{index, local}`; null once it is gone. */
export function foreignRoomNow(held, opened) {
    const index = roomBookOf(held.session, held.adapter).numberOf(opened.token);
    return index === null ? null : { index, local: partAt(held.session.record(), index, held.parts).local };
}

/** How the world page's lines name the opened room: `room 2`, or by name once it is gone. */
export function foreignRoomLabel(held, opened) {
    const now = foreignRoomNow(held, opened);
    return now === null ? goneRoomLabel(roomBookOf(held.session, held.adapter).nameOf(opened.token), WHERE) : `room ${now.index}`;
}

/**
 * What the page says INSTEAD of "CLOSE it first" while the opened room is gone and has `edits` unwritten edits; else null.
 * ⛓ The UNDO always brings it back: a world has no ADD ROOM, so every room that is gone went by a REMOVE.
 */
export function foreignGoneText(held, opened, edits) {
    if (edits === 0 || foreignRoomNow(held, opened) !== null) return null;
    return goneWithEditsText(roomBookOf(held.session, held.adapter).nameOf(opened.token), edits, WHERE);
}

/**
 * Save the room that came back.
 * @param {object} room  room `opened.local` of the returned document
 * @returns {{what: 'unchanged'|'gone'|'saved'|'refused', said: string[], why?: string}} `said`: the approved sentences
 */
export function foldForeignRoom(held, opened, room) {
    const { session, adapter, parts } = held;
    const book = roomBookOf(session, adapter);
    book.note();
    const part = parts.find((p) => p.id === opened.part);
    const level = part.levelOfRoom(room);
    if (level === null) {
        return { what: 'refused', said: [], why: `the ${opened.part} editor handed back a room whose source is neither a `
            + `\`record\` nor an \`xml\` (${JSON.stringify(room?.source)}) — an \`embed\` room cannot be re-written from another page` };
    }
    if (canonicalJson(level) === canonicalJson(opened.sent)) return { what: 'unchanged', said: [] };
    const name = book.nameOf(opened.token);
    const now = foreignRoomNow(held, opened);
    if (now === null) return { what: 'gone', said: [roomGoneText(name, WHERE)] };

    const after = partTokens(held, opened.part);
    const map = roomNumberMap(opened.tokens, after);
    const { record: partRecord } = partAt(session.record(), now.index, parts);
    const { record, gone } = part.renumberRoom(partRecord, now.local, level, (old) => {
        const to = map(old);
        // ⛓ a room the person ADDED in the frame's own list: this world has none, so the number must not name one by accident
        return to === undefined && old >= opened.tokens.length ? Math.max(old, after.length) : to;
    });
    const result = session.apply({ op: 'replace-room', room: now.index, record });
    if (!result.ok) return { what: 'refused', why: result.description, said: [] };
    return {
        what: result.applied || gone.length > 0 ? 'saved' : 'unchanged',
        said: gone.map((ref) => savedWithoutText(name, ref, book.nameOf(opened.tokens[ref.to]), WHERE)),
    };
}
