/**
 * **A WORLD'S SEEDLING ROOM COMES BACK INTO THE ROOM THAT WAS OPENED** (⚖ the maintainer a0f93c6b, ed3f0eea, f3df9821), and
 * what it names by number is right again. The frame's page is played by its own set and room sessions.
 *
 * ⛔ MUTANTS: the old number; the room found by its name; the doors not renumbered; the door to a gone room kept; an
 * unedited room written; only the first sentence said; a pit's `<control>` kept without its target.
 */
import { describe, expect, it } from 'vitest';

import { canonicalJson } from '../procgenCore/editCore.js';
import { indexOfRoom } from '../seedlingDemo/levelSetValidator.js';
import { foldForeignRoom, foreignGoneText, foreignRoomLabel, foreignRoomNow, openedForeignRoom } from './mazeForeignRoom.js';
import { button, door, pit, roomOf, seedlingWorld } from './setRooms.testkit.js';

const ORDERS = [['seed', 'mz'], ['mz', 'seed']];
const seedOf = (w) => w.session.record().parts.seed;
const refsOf = (room) => {
    const doc = indexOfRoom(room);
    return { doors: doc.exits.map((e) => e.to), pits: doc.fallthroughs.map((f) => f.to), buttons: doc.buttonRooms.map((b) => b.room) };
};

/** A world of five Seedling rooms called r0 to r3 and home, and room `local` handed out. */
const open = (order, local) => {
    const rooms = [0, 1, 2, 3, 4].map((i) => roomOf({ width: 10 + i }));
    const w = seedlingWorld({ order, rooms, home: 4 });
    const at = (n) => w.spans().find((s) => s.part.id === 'seed').offset + n;
    const go = (op) => {
        const r = w.session.apply(op);
        expect(r.ok, r.description).toBe(true);
    };
    rooms.forEach((_, i) => go({ op: 'set-room-field', room: at(i), field: 'name', value: i === 4 ? 'home' : `r${i}` }));
    const opened = openedForeignRoom(w, at(local));
    return { ...w, at, go, opened, names: () => seedOf(w).rooms.map((r) => r.name) };
};
/** What the frame's page hands back: its copy's room, with `entities` added to it. */
const returned = (w, entities = []) => {
    const room = w.docs.seed.rooms[w.opened.local];
    const { record } = room.source;
    return { ...room, source: { record: { ...record, entities: [...record.entities, ...entities] } } };
};
const EDIT = [button(6, 6, -1)];
const isEdited = (room) => indexOfRoom(room).buttonRooms.some((b) => b.room === -1);

describe.each(ORDERS)('parts %s, %s', (...order) => {
    it.each([
        ['REMOVE of an earlier room', (w) => w.go({ op: 'remove-room', room: w.at(0) }), 1],
        ['REMOVE of a later room', (w) => w.go({ op: 'remove-room', room: w.at(3) }), 2],
        ['UNDO of a REMOVE made before the opening', null, 2],
        ['a move', (w) => w.go({ op: 'reorder', part: 'seed', order: [2, 0, 1, 3, 4] }), 0],
        ['ADD in front', (w) => w.go({ op: 'add-room', part: 'seed', record: roomOf(), at: 0, name: 'r2' }), 3],
        ['REMOVE of a room of the other part', (w) => w.go({ op: 'remove-room', room: w.spans().find((s) => s.part.id === 'mz').offset }), 2],
    ])('%s: only the opened room is written, at its number of now', (what, change, local) => {
        let w = open(order, 2);
        if (change === null) {
            // ⛓ r2 is room 1 while r0 is gone, and that is its number at the opening
            w.go({ op: 'remove-room', room: w.at(0) });
            const docs = { seed: seedOf(w) };
            w = { ...w, docs, opened: openedForeignRoom(w, w.at(1)) };
            w.session.undo();
        } else change(w);
        expect(foreignRoomNow(w, w.opened)).toEqual({ index: w.at(local), local });
        const before = seedOf(w).rooms.map(canonicalJson);
        expect(foldForeignRoom(w, w.opened, returned(w, EDIT))).toEqual({ what: 'saved', said: [] });
        const after = seedOf(w).rooms;
        expect(after.map((r, i) => (canonicalJson(r) === before[i] ? null : [i, r.name, isEdited(r)])).filter(Boolean)).toEqual([[local, 'r2', true]]);
    });

    it('the room itself removed: nothing is written, and it is said; after the UNDO it is saved', () => {
        const w = open(order, 1);
        w.go({ op: 'remove-room', room: w.at(1) });
        const before = canonicalJson(w.session.record());
        expect(foreignRoomNow(w, w.opened)).toBe(null);
        expect(foldForeignRoom(w, w.opened, returned(w, EDIT))).toEqual({
            what: 'gone', said: ['"r1" is no longer in this world, so its edits were not saved.'],
        });
        expect(canonicalJson(w.session.record())).toBe(before);
        w.session.undo();
        expect(foldForeignRoom(w, w.opened, returned(w, EDIT)).what).toBe('saved');
        expect(seedOf(w).rooms.map(isEdited)).toEqual([false, true, false, false, false]);
    });

    it('the page names the open room by its number of now, and once it is gone by its name; with edits it says how to keep them', () => {
        const w = open(order, 1);
        w.go({ op: 'remove-room', room: w.at(0) });
        expect(foreignRoomLabel(w, w.opened)).toBe(`room ${w.at(0)}`);
        expect(foreignGoneText(w, w.opened, 3)).toBe(null);
        w.go({ op: 'remove-room', room: w.at(0) });
        expect(foreignRoomLabel(w, w.opened)).toBe('"r1" (no longer in this world)');
        expect(foreignGoneText(w, w.opened, 0)).toBe(null);
        expect(foreignGoneText(w, w.opened, 3)).toBe('"r1" is no longer in this world, but it is still open with 3 edit(s). '
            + 'To keep them, undo world changes until it is back. CLOSE drops them.');
        w.session.undo();
        expect(foreignRoomLabel(w, w.opened)).toBe(`room ${w.at(0)}`);
        expect(foreignGoneText(w, w.opened, 3)).toBe(null);
    });

    it('new doors, pits and buttons lead to the rooms they were made for', () => {
        const w = open(order, 1);
        w.go({ op: 'remove-room', room: w.at(0) });
        w.go({ op: 'reorder', part: 'seed', order: [0, 2, 1, 3] });
        const back = returned(w, [door(3, 4, 2), door(4, 4, 3), door(5, 4, 1), pit(3), button(6, 4, 2), button(7, 4, -1)]);
        expect(foldForeignRoom(w, w.opened, back)).toEqual({ what: 'saved', said: [] });
        expect(w.names()).toEqual(['r1', 'r3', 'r2', 'home']);
        expect(refsOf(seedOf(w).rooms[0])).toEqual({ doors: [2, 1, 0], pits: [1], buttons: [2, -1] });
    });

    it('what leads to rooms removed meanwhile is left out, with one sentence each; the rest is saved', () => {
        const w = open(order, 1);
        for (const n of [3, 2]) w.go({ op: 'remove-room', room: w.at(n) });
        const back = returned(w, [door(3, 4, 2), door(8, 7, 0), door(5, 2, 3), pit(3), button(6, 4, 2), button(7, 4, 0)]);
        expect(foldForeignRoom(w, w.opened, back)).toEqual({
            what: 'saved',
            said: [
                '"r1" was saved without its door at (3,4), because "r2" is no longer in this world.',
                '"r1" was saved without its door at (5,2), because "r3" is no longer in this world.',
                '"r1" was saved without the room its pits lead to, because "r3" is no longer in this world.',
                '"r1" was saved without its button at (6,4), because "r2" is no longer in this world.',
            ],
        });
        const room = seedOf(w).rooms[1];
        expect(refsOf(room)).toEqual({ doors: [0], pits: [], buttons: [0] });
        // ⛔ a `<control>` without a target would lead the pits to room 0 in the game
        expect(room.source.record.entities.filter((e) => e.type === 'control')).toEqual([]);
    });

    it('a room that comes back without an edit is not written, whatever happened to the world', () => {
        const w = open(order, 1);
        // ⛓ the opened room itself got a door meanwhile: an unedited copy must not take it away again
        w.go({ op: 'replace-room', room: w.at(1), record: roomOf({ width: 11, entities: [door(3, 4, 2)] }) });
        w.go({ op: 'remove-room', room: w.at(0) });
        const ops = w.session.ops().length;
        expect(foldForeignRoom(w, w.opened, returned(w))).toEqual({ what: 'unchanged', said: [] });
        expect(w.session.ops()).toHaveLength(ops);
    });

    it('two rooms with one name: the one that was opened is written', () => {
        const w = open(order, 2);
        w.go({ op: 'set-room-field', room: w.at(1), field: 'name', value: 'r2' });
        w.go({ op: 'remove-room', room: w.at(0) });
        foldForeignRoom(w, w.opened, returned(w, EDIT));
        expect(seedOf(w).rooms.map(isEdited)).toEqual([false, true, false, false]);
    });
});

describe('what the world refuses', () => {
    it('a door to a room that was added in the frame\'s own list, also when the world has that number', () => {
        const w = open(['seed', 'mz'], 0);
        const before = canonicalJson(w.session.record());
        expect(foldForeignRoom(w, w.opened, returned(w, [door(3, 4, 5)]))).toMatchObject({ what: 'refused', said: [] });
        expect(canonicalJson(w.session.record())).toBe(before);
        w.go({ op: 'add-room', part: 'seed', record: roomOf(), name: 'new' });
        expect(foldForeignRoom(w, w.opened, returned(w, [door(3, 4, 5)])).why).toContain('transition to room 6');
    });

    it('a room without a level in it', () => {
        const w = open(['seed', 'mz'], 0);
        expect(foldForeignRoom(w, w.opened, null)).toMatchObject({ what: 'refused' });
        expect(foldForeignRoom(w, w.opened, { source: { embed: 'x' } }).why).toContain('embed');
    });
});

