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
import { roomBookOf } from '../procgenCore/setEditorCore.js';
import { goneRoomLabel, goneWithEditsText, onlyInFrameText, othersNotTakenText, ownDoorText, removedInFrameText, roomGoneText, savedWithoutText } from '../procgenCore/setRoomTexts.js';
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
        sentSet: held.session.record().parts[part.id],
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

/** A set and its overlay, to compare: without the ids and stamps the page writes, and without the level of room `at`. */
const besideRoom = ({ set_id: _id, schema_version: _v, provenance: _p, rooms, ...set }, { overlay_id: _oid, schema_version: _ov, provenance: _op, ...overlay }, at) => (
    canonicalJson({ set, overlay, rooms: rooms.map((room, i) => (i === at ? { ...room, source: null } : room)) }));

/**
 * What the page adds when the frame's set changed in more than the opened room, which a world doesn't take; else null.
 * ⛔ Compared with the set that was HANDED OVER, not with the world's of now: the world's own changes are none of the frame's.
 * ⛓ The opened room's level is left out whole, so a door of it that the frame's list connected counts for the other room only.
 * @param {{set: object, overlay: object}|null} returned  the record the frame handed back, with `how.numbers` as in `foldForeignRoom`
 * @param {{what: string}} done  what `foldForeignRoom` answered
 */
export function othersNotTaken(held, opened, returned, done, { numbers = null } = {}) {
    if (!returned?.set) return null;
    const none = held.parts.find((p) => p.id === opened.part).emptyOverlay();
    const at = numbers ? numbers[opened.local] : opened.local;
    if (besideRoom(returned.set, returned.overlay ?? none, at) === besideRoom(opened.sentSet, none, opened.local)) return null;
    return othersNotTakenText(done.what !== 'refused' && foreignRoomNow(held, opened) !== null);
}

/**
 * Save the room that came back.
 * @param {object[]} rooms  the rooms of the returned document
 * @param {{numbers: Array<number|null>|null, leftOut: object[]}} [how]  what the frame's own list did meanwhile (`labOpening`): the
 *   document's numbers are the frame's of now, and `leftOut` is what its CLOSE left out of the room
 * @returns {{what: 'unchanged'|'gone'|'saved'|'refused', said: string[], why?: string}} `said`: the approved sentences
 */
export function foldForeignRoom(held, opened, rooms, { numbers = null, leftOut = [] } = {}) {
    const { session, adapter, parts } = held;
    const book = roomBookOf(session, adapter);
    book.note();
    const part = parts.find((p) => p.id === opened.part);
    const room = rooms?.[numbers ? numbers[opened.local] : opened.local] ?? null;
    const theirs = part.levelOfRoom(room);
    if (theirs === null) {
        return { what: 'refused', said: [], why: `the ${opened.part} editor handed back a room whose source is neither a `
            + `\`record\` nor an \`xml\` (${JSON.stringify(room?.source)}) — an \`embed\` room cannot be re-written from another page` };
    }
    const name = book.nameOf(opened.token);
    const now = foreignRoomNow(held, opened);
    const { record: partRecord, local: at } = now === null
        ? { ...partNamed(session.record(), opened.part, parts, 'a room of the other lab'), local: opened.local }
        : partAt(session.record(), now.index, parts);
    // ⛓ FIRST back to the numbers it was handed out with, so a mere move in the frame's list is no edit. `null`: a room of that list only
    const { record: level, gone: added } = part.renumberRoom(partRecord, at, theirs, (n) => {
        if (n < 0) return n;
        const was = (numbers ?? opened.tokens.map((_t, i) => i)).indexOf(n);
        if (was >= 0) return was;
        return n < rooms.length ? null : Math.max(n, opened.tokens.length);
    });
    const said = [
        ...leftOut.map((ref) => removedInFrameText(name, ref, ref.name)),
        ...added.map((ref) => onlyInFrameText(name, ref, rooms[ref.to].name ?? `room ${ref.to}`)),
    ];
    if (canonicalJson(level) === canonicalJson(opened.sent)) return { what: 'unchanged', said };
    if (now === null) return { what: 'gone', said: [roomGoneText(name, WHERE)] };

    const after = partTokens(held, opened.part);
    // ⛓ the world's rooms, then the ones that are gone: one numbering for the room as it was sent, as it came back and as it is
    const list = [...after, ...opened.tokens.filter((t) => !after.includes(t))];
    // ⛓ a number that named no room there must not come to name one here
    const toList = (old) => (old < 0 ? old : old < opened.tokens.length ? list.indexOf(opened.tokens[old]) : old - opened.tokens.length + list.length);
    const inList = (record) => part.renumberRoom(partRecord, now.local, record, toList).record;
    const sent = inList(opened.sent);
    const doors = part.mergeDoors(partRecord, now.local, {
        origin: sent, base: sent, mine: inList(level), theirs: part.levelOfRoom(session.record().parts[opened.part].rooms[now.local]),
    });
    const { record, gone } = part.renumberRoom(partRecord, now.local, doors.record, (n) => (n < after.length || n >= list.length ? n : null));
    const result = session.apply({ op: 'replace-room', room: now.index, record });
    if (!result.ok) return { what: 'refused', why: result.description, said: [] };
    return {
        what: result.applied || gone.length > 0 ? 'saved' : 'unchanged',
        said: [...said, ...gone.map((ref) => savedWithoutText(name, ref, book.nameOf(list[ref.to]), WHERE)),
            ...doors.clashes.map((ref) => ownDoorText(name, ref, book.nameOf(after[ref.to])))],
    };
}
