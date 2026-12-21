/**
 * **A ROOM THAT IS OPEN WITH EDITS GOES ALONG WHEN THE SET CHANGES** (⚖ the maintainer ccd35b64 item 7): real Seedling set and room
 * sessions, and real maze rooms, without a page.
 *
 * ⛔ MUTANTS: the edits not renumbered; a new door read with the list of the opening; a gone room's number kept as it is; the
 * redo list not renumbered; CLOSE reads the numbers with the list of now although they are older; the old list dropped after a set change that didn't fit; the room looked up by its old number.
 */
import { describe, expect, it } from 'vitest';

import { canonicalJson, createEditSession, group, resolveBase } from '../procgenCore/editCore.js';
import { followRoom } from '../procgenCore/setRoomFollow.js';
import { indexOfRoom } from '../seedlingDemo/levelSetValidator.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import { createSeedlingEditAdapter } from '../seedlingDemo/seedlingEditAdapter.js';
import { renumberRoomOp, renumberRoomRecord } from '../seedlingDemo/seedlingSetAdapter.js';
import { button, door, pit, plainSeedlingSet, roomOf, seedlingWorld } from './setRooms.testkit.js';

/** Rooms r0 to r3 and home; r1 has a door to r2 at (2,2). Room `index` is open. */
const open = (index = 1, rooms = [roomOf(), roomOf({ entities: [door(2, 2, 2)] }), roomOf(), roomOf(), roomOf()], wrap = (session) => session) => {
    const held = plainSeedlingSet(rooms, { home: rooms.length - 1 });
    const set = held.session;
    const go = (op) => {
        const res = set.apply(op);
        expect(res.ok, res.description).toBe(true);
    };
    rooms.forEach((_, i) => go({ op: 'set-room-field', room: i, field: 'name', value: i === rooms.length - 1 ? 'home' : `r${i}` }));
    const adapter = createSeedlingEditAdapter({ parseOel: parseOelLevel, levelSetSource: () => set.record().set });
    const read = (room) => resolveBase(adapter, { kind: 'set-room', set_id: set.record().set.set_id, room });
    const room = createEditSession(adapter, read(index));
    const follow = followRoom({
        held, index, room: wrap(room), read,
        numbers: {
            record: (at, record, remap) => renumberRoomRecord(set.record(), at, record, remap),
            op: (at, record, op, remap) => renumberRoomOp(set.record(), at, op, remap),
        },
    });
    const edit = (op) => {
        const res = room.apply(op);
        expect(res, res.description).toMatchObject({ ok: true, applied: true });
    };
    const refs = (record = room.record()) => {
        const doc = indexOfRoom({ source: { record } });
        return { doors: doc.exits.map((e) => e.to), pits: doc.fallthroughs.map((f) => f.to), buttons: doc.buttonRooms.map((b) => b.room) };
    };
    return { set, go, room, follow, edit, refs };
};
const place = ({ type, x, y, attrs }) => ({ op: 'place', tx: x / 16, ty: y / 16, type, attrs });
const WALL = { op: 'paint', tx: 5, ty: 5, column: 3 };

describe('a Seedling room', () => {
    it.each([
        ['REMOVE of an earlier room', (w) => w.go({ op: 'remove-room', room: 0 }), 0, [1, 2]],
        ['ADD in front', (w) => w.go({ op: 'add-room', record: roomOf(), at: 0, name: 'new' }), 2, [3, 4]],
        ['a move', (w) => w.go({ op: 'reorder', order: [3, 1, 0, 2, 4] }), 1, [3, 0]],
        ['ADD at the end', (w) => w.go({ op: 'add-room', record: roomOf(), name: 'new' }), 1, [2, 3]],
    ])('%s: its number, its own doors and the new one follow, with edits, undo and redo; UNDO of it goes back', (what, change, number, doors) => {
        const w = open();
        w.edit(WALL);
        w.edit(place(door(3, 4, 3)));
        w.edit(place(pit(3)));
        w.room.undo();
        change(w);
        expect([w.follow.now(), w.follow.name(), w.room.ops().length]).toEqual([number, 'r1', 2]);
        expect(w.refs()).toEqual({ doors, pits: [], buttons: [] });
        w.room.redo();
        expect(w.refs().pits).toEqual([doors[1]]);
        w.room.undo();
        w.room.undo();
        expect(w.refs().doors).toEqual([doors[0]]);
        w.room.redo();
        w.set.undo();
        expect(w.follow.now()).toBe(1);
        expect(w.refs().doors).toEqual([2, 3]);
        w.room.undo();
        w.room.undo();
        expect(canonicalJson(w.room.record())).toBe(canonicalJson(w.room.baseRecord()));
    });

    it('a door made after a REMOVE is read with the numbers of then', () => {
        const w = open();
        w.go({ op: 'remove-room', room: 0 });
        w.follow.now();
        w.edit(group('stroke', [place(door(3, 4, 2)), place(button(4, 4, -1)), place(button(5, 4, 2))]));
        expect(w.set.undo()).toBe(true);
        w.follow.now();
        expect(w.refs()).toEqual({ doors: [2, 3], pits: [], buttons: [-1, 3] });
        expect(w.room.ops()).toHaveLength(1);
    });

    it('the room itself removed: it stays open with its edits, and comes back with an UNDO', () => {
        const w = open(3);
        w.edit(WALL);
        const before = canonicalJson(w.room.record());
        w.go({ op: 'remove-room', room: 3 });
        expect([w.follow.now(), w.follow.last(), w.follow.name(), w.follow.canReturn()]).toEqual([null, 3, 'r3', true]);
        expect([w.room.ops().length, canonicalJson(w.room.record())]).toEqual([1, before]);
        w.go({ op: 'remove-room', room: 0 });
        expect(w.follow.now()).toBe(null);
        w.set.undo();
        w.set.undo();
        expect([w.follow.now(), canonicalJson(w.room.record())]).toEqual([3, before]);
    });

    it('its ADD undone: it is gone for good', () => {
        const set = plainSeedlingSet([roomOf()]);
        set.session.apply({ op: 'add-room', record: roomOf(), name: 'new' });
        const room = createEditSession(createSeedlingEditAdapter({ parseOel: parseOelLevel }), roomOf());
        const follow = followRoom({ held: set, index: 1, room, read: () => roomOf() });
        expect(follow.canReturn()).toBe(true);
        set.session.undo();
        expect([follow.now(), follow.canReturn()]).toEqual([null, false]);
        set.session.apply({ op: 'add-room', record: roomOf(), name: 'new' });
        expect(follow.now()).toBe(null);
    });

    it('a door to a room that is gone can not be taken for another room, also when it is moved; an UNDO brings its number back', () => {
        const w = open();
        w.edit(place(door(3, 4, 3)));
        w.go({ op: 'remove-room', room: 3 });
        w.follow.now();
        expect(w.refs().doors).toEqual([2, 4]);
        // ⛓ moved: taken off its tile and put on another one, with the number it shows
        w.edit(group('move', [{ op: 'remove', tx: 3, ty: 4 }, place(door(6, 4, 4))]));
        w.go({ op: 'add-room', record: roomOf(), name: 'new' });
        w.follow.now();
        expect(w.refs().doors).toEqual([2, 5]);
        const { record, gone } = w.follow.closing();
        expect(gone.map(({ kind, tile, name }) => ({ kind, tile, name }))).toEqual([{ kind: 'exit', tile: { tx: 6, ty: 4 }, name: 'r3' }]);
        expect(w.refs(record).doors).toEqual([2]);
        w.set.undo();
        w.set.undo();
        w.follow.now();
        expect(w.refs().doors).toEqual([2, 3]);
        expect(w.follow.closing().gone).toEqual([]);
    });

    it('a number that named no room does not come to name one', () => {
        const w = open();
        w.edit(place(door(3, 4, 5)));
        w.go({ op: 'add-room', record: roomOf(), name: 'new' });
        w.follow.now();
        expect(w.refs().doors).toEqual([2, 6]);
    });

    it('the set\'s room changed so that an edit does not fit: the screen stays, with the numbers of now, over later changes too', () => {
        const w = open();
        w.edit({ op: 'attrs', tx: 2, ty: 2, attrs: { to: '3', playerx: '48', playery: '32', sign: '0' } });
        w.go({ op: 'disconnect', room: 1, exitIndex: 0 });
        expect(w.follow.now()).toBe(1);
        expect(w.refs().doors).toEqual([3]);
        w.go({ op: 'remove-room', room: 0 });
        expect(w.follow.now()).toBe(0);
        expect(w.refs().doors).toEqual([2]);
        expect(w.room.ops()).toHaveLength(1);
        expect(w.follow.closing().gone).toEqual([]);
    });

    it('nothing fitted, so the screen has the numbers of before: CLOSE still writes each door to its own room', () => {
        const w = open(1, undefined, (session) => ({ ...session, rebase: () => ({ ok: false }) }));
        w.edit(place(door(3, 4, 3)));
        w.edit(place(door(4, 4, 4)));
        w.go({ op: 'remove-room', room: 3 });
        w.go({ op: 'remove-room', room: 0 });
        expect(w.follow.now()).toBe(0);
        expect(w.refs().doors).toEqual([2, 3, 4]);
        const { record, gone } = w.follow.closing();
        expect(w.refs(record).doors).toEqual([1, 2]);
        expect(gone.map(({ tile, name }) => [tile, name])).toEqual([[{ tx: 3, ty: 4 }, 'r3']]);
    });

    it('two rooms that are gone keep two numbers, and each UNDO brings its own back', () => {
        const w = open();
        w.edit(place(door(3, 4, 3)));
        w.edit(place(door(4, 4, 0)));
        w.go({ op: 'remove-room', room: 3 });
        w.go({ op: 'remove-room', room: 0 });
        w.follow.now();
        const [, third, first] = w.refs().doors;
        expect(third).not.toBe(first);
        expect(Math.min(third, first)).toBeGreaterThanOrEqual(w.set.record().set.rooms.length);
        expect(w.follow.closing().gone.map(({ name }) => name).sort()).toEqual(['r0', 'r3']);
        w.set.undo();
        w.follow.now();
        expect(w.refs().doors[2]).toBe(0);
        expect(w.follow.closing().gone.map(({ name }) => name)).toEqual(['r3']);
        w.set.undo();
        w.follow.now();
        expect(w.refs().doors).toEqual([2, 3, 0]);
    });

    it('a set change that does not touch the room leaves its session alone', () => {
        const w = open();
        w.edit(WALL);
        const [ops, record] = [w.room.ops(), w.room.record()];
        w.go({ op: 'set-room-field', room: 0, field: 'name', value: 'other' });
        expect(w.follow.now()).toBe(1);
        expect([w.room.ops() === ops, w.room.record() === record]).toEqual([true, true]);
    });
});

describe('a host of one maze room', () => {
    it('ADD in front in the lab: it gets its own room back, first and alone', async () => {
        const { mazeRegionRoundTrip } = await import('./mazeRegionRoundTrip.js');
        const { payload } = seedlingWorld().docs.mz.entries[0];
        const { session } = mazeRegionRoundTrip.open({ regionId: 'R', payload });
        const record = { library: { ...session.record, entries: [{ entry_id: 'new' }, ...session.record.entries] }, overlay: {} };
        expect(session.oneRoom(record, 1)).toEqual({ library: session.record, overlay: {} });
    });
});
