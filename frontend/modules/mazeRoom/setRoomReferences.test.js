/**
 * **EVERY PLACE IN A SEEDLING SET THAT NAMES A ROOM BY NUMBER** follows its room: doors, where pits lead, and the buttons that
 * work in another room (⚖ the maintainer 2026-12-21, f3df9821 item 2), in both kinds of room document.
 *
 * ⛔ MUTANTS: buttons not rewritten; -1 ("this room") rewritten; REMOVE not refused over a button; the sign carried over.
 */
import { describe, expect, it } from 'vitest';

import { recordToOel } from '../seedlingDemo/procgenLevelOel.js';
import { indexOfRoom } from '../seedlingDemo/levelSetValidator.js';
import { emptyOverlay } from '../seedlingDemo/seedlingSetOverlay.js';
import { button, door, pit, plainSeedlingSet, roomOf, seedlingWorld } from './setRooms.testkit.js';

/** Room 0 names room 2 in all three ways, and has a button that works in its own room. */
const namesRoomTwo = () => roomOf({ entities: [door(4, 2, 2), pit(2), button(3, 4, 2), button(5, 5, -1)] });
const refsOf = (set, room) => {
    const doc = indexOfRoom(set.rooms[room]);
    return { doors: doc.exits.map((e) => e.to), pits: doc.fallthroughs.map((f) => f.to), buttons: doc.buttonRooms.map((b) => b.room) };
};
const setOf = (session) => session.record().set ?? session.record().parts.seed;

describe.each(['record', 'xml'])('a room kept as `%s`', (kind) => {
    const open = () => {
        const at = plainSeedlingSet([roomOf(), roomOf(), roomOf(), roomOf()]);
        const payload = kind === 'record' ? { record: namesRoomTwo() } : { xml: recordToOel(namesRoomTwo()) };
        const r = at.session.apply({ op: 'replace-room', room: 0, ...payload });
        expect(r.ok, r.description).toBe(true);
        expect(setOf(at.session).rooms[0].source).toHaveProperty(kind);
        return at.session;
    };

    it.each([
        ['REMOVE of an earlier room', { op: 'remove-room', room: 1 }, 0, 1],
        ['REMOVE of a later room', { op: 'remove-room', room: 3 }, 0, 2],
        ['ADD in front', { op: 'add-room', record: roomOf(), at: 1, name: 'new' }, 0, 3],
        ['a move of the room they name', { op: 'reorder', order: [0, 2, 1, 3] }, 0, 1],
        ['a move of the room they stand in', { op: 'reorder', order: [1, 0, 2, 3] }, 1, 2],
    ])('%s: doors, pits and buttons name the same room as before', (_what, op, at, two) => {
        const session = open();
        const before = JSON.stringify(setOf(session));
        const r = session.apply(op);
        expect(r.ok, r.description).toBe(true);
        expect(refsOf(setOf(session), at)).toEqual({ doors: [two], pits: [two], buttons: [two, -1] });
        expect(setOf(session).rooms[at].source).toHaveProperty(kind);
        session.undo();
        expect(JSON.stringify(setOf(session))).toBe(before);
    });
});

describe('REMOVE of a room that a button in another room works in', () => {
    it('is refused, and the refusal lists the button by its tile, beside the doors', () => {
        const { session } = plainSeedlingSet([roomOf({ entities: [button(3, 4, 2)] }), roomOf({ entities: [door(4, 2, 2)] }), roomOf()]);
        const r = session.apply({ op: 'remove-room', room: 2 });
        expect(r.ok).toBe(false);
        expect(r.description).toContain('would orphan 2 transitions into it — room 0 button at (3,4), room 1 exit 0. ');
    });

    it('goes through when the button stands in the removed room itself', () => {
        const { session } = plainSeedlingSet([roomOf(), roomOf({ entities: [button(3, 4, 1), button(4, 4, 0)] })]);
        expect(session.apply({ op: 'remove-room', room: 1 }).ok).toBe(true);
    });

    it('holds in a world, in either part order', () => {
        for (const order of [['seed', 'mz'], ['mz', 'seed']]) {
            const { session, spans } = seedlingWorld({ order, rooms: [roomOf({ entities: [button(3, 4, 2)] }), roomOf(), roomOf()] });
            const { offset } = spans().find((s) => s.part.id === 'seed');
            expect(session.apply({ op: 'remove-room', room: offset + 2 }).description).toContain('room 0 button at (3,4)');
            expect(session.apply({ op: 'remove-room', room: offset + 1 }).ok).toBe(true);
            expect(refsOf(setOf(session), 0).buttons).toEqual([1]);
        }
    });
});

describe('what the renumbering leaves alone', () => {
    it('a button that already named no room of the set', () => {
        const { session } = plainSeedlingSet([roomOf({ entities: [button(3, 4, 9)] }), roomOf(), roomOf()]);
        expect(session.apply({ op: 'remove-room', room: 1 }).ok).toBe(true);
        expect(refsOf(setOf(session), 0).buttons).toEqual([9]);
    });

    it('a door whose number stays keeps its bytes; one that changes gets the sign of its two regions', () => {
        const overlay = { ...emptyOverlay(), regions: [1, 2, 3, 1] };
        const { session } = plainSeedlingSet([
            roomOf({ entities: [door(4, 2, 1, { sign: '7' }), door(5, 2, 3, { sign: '7' })] }), roomOf(), roomOf(), roomOf(),
        ], { overlay });
        expect(session.apply({ op: 'remove-room', room: 2 }).ok).toBe(true);
        // ⛓ room 0 and old room 3 are both region 1: nothing is announced between them
        expect(indexOfRoom(setOf(session).rooms[0]).exits.map((e) => [e.to, e.sign])).toEqual([[1, 7], [2, 0]]);
    });
});
