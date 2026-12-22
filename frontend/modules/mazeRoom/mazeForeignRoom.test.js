/**
 * **A WORLD'S SEEDLING ROOM COMES BACK INTO THE ROOM THAT WAS OPENED** (⚖ the maintainer a0f93c6b, ed3f0eea, f3df9821), and
 * what it names by number is right again. The frame's page is played by its own set and room sessions.
 *
 * ⛔ MUTANTS: the old number; the room found by its name; the doors not renumbered; the door to a gone room kept; an
 * unedited room written; only the first sentence said; a pit's `<control>` kept without its target.
 */
import { describe, expect, it } from 'vitest';

import { canonicalJson, createEditSession, resolveBase } from '../procgenCore/editCore.js';
import { followNumbers } from '../procgenCore/setEditorCore.js';
import { followRoom } from '../procgenCore/setRoomFollow.js';
import { parseOelLevel } from '../seedlingDemo/procgenLevelOel.js';
import { createSeedlingEditAdapter } from '../seedlingDemo/seedlingEditAdapter.js';
import { mergeRoomDoors, renumberRoomOp, renumberRoomRecord } from '../seedlingDemo/seedlingSetAdapter.js';
import { indexOfRoom } from '../seedlingDemo/levelSetValidator.js';
import { foldForeignRoom, foreignGoneText, foreignRoomLabel, foreignRoomNow, openedForeignRoom, othersNotTaken } from './mazeForeignRoom.js';
import { button, door, entity, pit, plainSeedlingSet, roomOf, seedlingWorld } from './setRooms.testkit.js';

const ORDERS = [['seed', 'mz'], ['mz', 'seed']];
const seedOf = (w) => w.session.record().parts.seed;
const refsOf = (room) => {
    const doc = indexOfRoom(room);
    return { doors: doc.exits.map((e) => e.to), pits: doc.fallthroughs.map((f) => f.to), buttons: doc.buttonRooms.map((b) => b.room) };
};

/** A world of five Seedling rooms called r0 to r3 and home, and room `local` handed out. */
const open = (order, local, { old = false } = {}) => {
    const rooms = [0, 1, 2, 3, 4].map((i) => roomOf({ width: 10 + i }));
    const w = seedlingWorld({ order, rooms, home: 4, old });
    const at = (n) => w.spans().find((s) => s.part.id === 'seed').offset + n;
    const go = (op) => {
        const r = w.session.apply(op);
        expect(r.ok, r.description).toBe(true);
    };
    rooms.forEach((_, i) => go({ op: 'set-room-field', room: at(i), field: 'name', value: i === 4 ? 'home' : `r${i}` }));
    const opened = openedForeignRoom(w, at(local));
    return { ...w, at, go, opened, names: () => seedOf(w).rooms.map((r) => r.name) };
};
/** What the frame's page hands back: the rooms of its copy, with `entities` added to the one that was handed out. */
const returned = (w, entities = []) => w.docs.seed.rooms.map((room, i) => {
    if (i !== w.opened.local) return room;
    const { record } = room.source;
    return { ...room, source: { record: { ...record, entities: [...record.entities, ...entities] } } };
});

/**
 * The frame's page with a list of its own: a real set session over the copy, `edits` in the open room, `change` of that list,
 * `undo` of its last steps, then CLOSE. Answers the rooms and `how`, as `labRoomEditor` hands them on, and the whole record.
 */
const closedInFrame = (w, { edits = [], change = [], list = change.length, undo = 0 }) => {
    const rooms = w.docs.seed.rooms.map((r) => r.source.record);
    const held = plainSeedlingSet(rooms, { home: rooms.length - 1 });
    const set = held.session;
    const go = (op) => {
        const res = set.apply(op);
        expect(res.ok, res.description).toBe(true);
    };
    seedOf(w).rooms.forEach((r, room) => go({ op: 'set-room-field', room, field: 'name', value: r.name }));
    const numbersNow = followNumbers(set, held.adapter);
    const adapter = createSeedlingEditAdapter({ parseOel: parseOelLevel, levelSetSource: () => set.record().set });
    const read = (room) => resolveBase(adapter, { kind: 'set-room', set_id: set.record().set.set_id, room });
    change.slice(0, list).forEach(go);
    const index = numbersNow()[w.opened.local];
    const room = createEditSession(adapter, read(index));
    const follow = followRoom({
        held, index, room, read,
        numbers: {
            record: (at, record, remap) => renumberRoomRecord(set.record(), at, record, remap),
            op: (at, record, op, remap) => renumberRoomOp(set.record(), at, op, remap),
            doors: (at, levels) => mergeRoomDoors(set.record(), at, levels),
        },
    });
    for (const { type, x, y, attrs } of edits) {
        const res = room.apply({ op: 'place', tx: x / 16, ty: y / 16, type, attrs });
        expect(res, res.description).toMatchObject({ ok: true, applied: true });
    }
    change.slice(list).forEach(go);
    for (let n = 0; n < undo; n += 1) set.undo();
    const { record, gone: leftOut } = follow.closing();
    if (edits.length > 0) go({ op: 'replace-room', room: follow.now(), record });
    const numbers = numbersNow();
    return [set.record().set.rooms, { numbers: numbers.some((n, i) => n !== i) ? numbers : null, leftOut }, JSON.parse(JSON.stringify(set.record()))];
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

    /** ⚖ the maintainer 2026-12-21 (5f4e49bf). ⛔ MUTANTS: the returned room's doors always count; the world's always count; the sentence left out. */
    describe('a door of it changed in the world meanwhile', () => {
        const start = () => {
            const w = open(order, 1);
            w.go({ op: 'replace-room', room: w.at(1), record: roomOf({ width: 11, entities: [door(3, 4, 2)] }) });
            w.go({ op: 'replace-room', room: w.at(3), record: roomOf({ width: 13, entities: [door(6, 6, 0)] }) });
            return { ...w, docs: { seed: seedOf(w) }, opened: openedForeignRoom(w, w.at(1)) };
        };
        const connect = (w) => w.go({ op: 'connect', from: [w.at(1), 0], to: [w.at(3), 0] });
        const without = (rooms, more = []) => rooms.map((r, i) => (i !== 1 ? r : { ...r, source: { record: { ...r.source.record,
            entities: [...r.source.record.entities.filter((e) => e.type !== 'teleporter'), ...more] } } }));
        const doorsNow = (w, i = 1) => indexOfRoom(seedOf(w).rooms[i]).exits.map((e) => [e.x / 16, e.y / 16, e.to]);
        const SAID = '"r1" was saved with your own change to its door at (3,4). The door in "r3" still leads to "r1".';

        it('left alone in the room: the world\'s door counts, connected or removed, and nothing is said', () => {
            const w = start();
            connect(w);
            expect(foldForeignRoom(w, w.opened, returned(w, EDIT))).toEqual({ what: 'saved', said: [] });
            expect([doorsNow(w), doorsNow(w, 3)]).toEqual([[[3, 4, 3]], [[6, 6, 1]]]);
            const v = start();
            v.go({ op: 'disconnect', room: v.at(1), exitIndex: 0 });
            v.go({ op: 'remove-room', room: v.at(2) });
            expect(foldForeignRoom(v, v.opened, returned(v, EDIT))).toEqual({ what: 'saved', said: [] });
            expect(doorsNow(v)).toEqual([]);
        });

        it.each([['moved', [door(5, 5, 2)], [[5, 5, 2]]], ['changed', [door(3, 4, 0)], [[3, 4, 0]]], ['deleted', [], []]])(
            '%s in the room: the room\'s counts, and it is said when the world had connected it', (_what, more, want) => {
                const w = start();
                connect(w);
                expect(foldForeignRoom(w, w.opened, without(returned(w), more))).toEqual({ what: 'saved', said: [SAID] });
                expect(doorsNow(w)).toEqual(want);
                const v = start();
                v.go({ op: 'disconnect', room: v.at(1), exitIndex: 0 });
                expect(foldForeignRoom(v, v.opened, without(returned(v), more)).said).toEqual([]);
                expect(doorsNow(v)).toEqual(want);
            });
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
    it('a door to a number that names no room, also when the world has got that number', () => {
        const w = open(['seed', 'mz'], 0);
        const before = canonicalJson(w.session.record());
        expect(foldForeignRoom(w, w.opened, returned(w, [door(3, 4, 5)]))).toMatchObject({ what: 'refused', said: [] });
        expect(canonicalJson(w.session.record())).toBe(before);
        w.go({ op: 'add-room', part: 'seed', record: roomOf(), name: 'new' });
        expect(foldForeignRoom(w, w.opened, returned(w, [door(3, 4, 5)])).why).toContain('transition to room 6');
    });

    it('a room without a level in it', () => {
        const w = open(['seed', 'mz'], 0);
        expect(foldForeignRoom(w, w.opened, [null])).toMatchObject({ what: 'refused' });
        expect(foldForeignRoom(w, w.opened, [{ source: { embed: 'x' } }]).why).toContain('embed');
    });
});

/** ⛓ The page saves the world when its record is another object than before (`mazeLabView.takeForeignRoom`). */
describe('the world\'s record is a new one only when the room was written', () => {
    it.each([
        ['with an edit', (w) => returned(w, EDIT), 'saved', false], ['unchanged', (w) => returned(w), 'unchanged', true],
        ['refused', () => [null], 'refused', true], ['refused by the set', (w) => returned(w, [door(3, 4, 5)]), 'refused', true],
        ['removed meanwhile', (w) => { w.go({ op: 'remove-room', room: w.at(0) }); return returned(w, EDIT); }, 'gone', true],
    ])('%s', (_how, back, what, same) => {
        const w = open(['seed', 'mz'], 0);
        const rooms = back(w);
        const before = w.session.record();
        expect(foldForeignRoom(w, w.opened, rooms).what).toBe(what);
        expect(w.session.record() === before).toBe(same);
    });

    /** ⛓ Such a world gets the order of its parts with its next save (`mazeLibraryMembers.test.js`), and an unchanged CLOSE is none. ⛔ MUTANT: the field written at the CLOSE. */
    it('a world from before it kept the order of its parts: unchanged too', () => {
        const w = open(['seed', 'mz'], 0, { old: true });
        const before = w.session.record();
        expect('part_order' in before.world).toBe(false);
        expect(foldForeignRoom(w, w.opened, returned(w)).what).toBe('unchanged');
        expect(w.session.record() === before).toBe(true);
        expect(foldForeignRoom(w, w.opened, returned(w, EDIT)).what).toBe('saved');
        expect('part_order' in w.session.record().world).toBe(false);
    });
});

/** ⛔ MUTANTS: the room read by its old number; `numbers` not turned back; `leftOut` not said; an added room's number passed through. */
describe('the frame\'s own list changed while the room was open there', () => {
    const REMOVE_0 = { op: 'remove-room', room: 0 };
    const add = (at) => ({ op: 'add-room', record: roomOf({ width: 15 }), name: 'new', at });

    it.each([
        ['REMOVE of an earlier room', [REMOVE_0]], ['ADD in front', [add(0)]], ['a move', [{ op: 'reorder', order: [1, 0, 2, 3, 4] }]],
    ])('%s, no edit: the room comes back unchanged', (_what, change) => {
        const w = open(['seed', 'mz'], 1);
        const ops = w.session.ops().length;
        const [rooms, how] = closedInFrame(w, { change });
        expect(how.numbers).not.toBe(null);
        expect(foldForeignRoom(w, w.opened, rooms, how)).toEqual({ what: 'unchanged', said: [] });
        expect(w.session.ops()).toHaveLength(ops);
    });

    it.each([['before', 1], ['after', 0]])('its new door made %s the change leads to the room it was made for, also when the world moved too', (_when, list) => {
        const w = open(['mz', 'seed'], 1);
        const to = list === 1 ? 2 : 3; // r3, by its number at that moment
        const [rooms, how] = closedInFrame(w, { change: [REMOVE_0], list, edits: [door(3, 4, to)] });
        w.go({ op: 'reorder', part: 'seed', order: [3, 0, 1, 2, 4] });
        expect(foldForeignRoom(w, w.opened, rooms, how)).toEqual({ what: 'saved', said: [] });
        expect(w.names()).toEqual(['r3', 'r0', 'r1', 'r2', 'home']);
        expect(refsOf(seedOf(w).rooms[2]).doors).toEqual([0]);
    });

    it('a door to a room removed there: the world says what is missing, and why', () => {
        const w = open(['seed', 'mz'], 1);
        const [rooms, how] = closedInFrame(w, { edits: [door(3, 4, 2), button(6, 4, 2), pit(2)], change: [{ op: 'remove-room', room: 2 }], list: 0 });
        const done = foldForeignRoom(w, w.opened, rooms, how);
        expect(done.said.sort()).toEqual([
            '"r1" was saved without its button at (6,4), because "r2" was removed in the frame.',
            '"r1" was saved without its door at (3,4), because "r2" was removed in the frame.',
            '"r1" was saved without the room its pits lead to, because "r2" was removed in the frame.',
        ]);
        expect(refsOf(seedOf(w).rooms[1])).toEqual({ doors: [], pits: [], buttons: [] });
    });

    it.each([['at the end', undefined, 5], ['in front', 0, 0]])('a door to a room added there %s: left out and said, and the rest is saved', (_where, at, to) => {
        const w = open(['seed', 'mz'], 1);
        const added = { op: 'add-room', record: roomOf({ width: 15 }), name: 'new', ...(at === undefined ? {} : { at }) };
        const [rooms, how] = closedInFrame(w, { change: [added], list: 1, edits: [door(3, 4, to), ...EDIT] });
        expect(foldForeignRoom(w, w.opened, rooms, how)).toEqual({
            what: 'saved', said: ['"r1" was saved without its door at (3,4), because "new" is only in the frame\'s own list.'],
        });
        expect(refsOf(seedOf(w).rooms[1])).toEqual({ doors: [], pits: [], buttons: [-1] });
    });
});

/**
 * ⚖ the maintainer 2026-12-22: a world takes the room and nothing else of the frame's set, and says so when there was more.
 * ⛔ MUTANTS: compared with the world's set of now → the world's own changes are blamed on the frame; the opened room compared too → every edit
 * says it; the short sentence never chosen → a room that was not taken "came back".
 */
describe('the frame\'s set had more changes than its open room', () => {
    const ONLY = 'Only the room came back. Your other changes to its set were not taken into this world.';
    const OTHERS = 'Your other changes to its set were not taken into this world.';
    const start = () => {
        const w = open(['seed', 'mz'], 1);
        w.go({ op: 'replace-room', room: w.at(1), record: roomOf({ width: 11, entities: [door(3, 4, 2)] }) });
        w.go({ op: 'replace-room', room: w.at(3), record: roomOf({ width: 13, entities: [door(6, 6, 4)] }) });
        return { ...w, docs: { seed: seedOf(w) }, opened: openedForeignRoom(w, w.at(1)) };
    };
    const after = (w, frame, meanwhile = () => {}) => {
        const [rooms, how, whole] = closedInFrame(w, frame);
        meanwhile(w);
        const done = foldForeignRoom(w, w.opened, rooms, how);
        return [done.what, othersNotTaken(w, w.opened, whole, done, how)];
    };
    const NAME = { op: 'set-room-field', room: 2, field: 'name', value: 'renamed' };
    const reorder = (order) => ({ op: 'reorder', order });

    it.each([
        ['no change at all', {}, 'unchanged'],
        ['an edit in the room', { edits: EDIT }, 'saved'],
        ['a door and a pit of the room', { edits: [door(5, 5, 2), pit(3)] }, 'saved'],
        ['a check placed in the room', { edits: [entity('chest', 5, 5, { tag: '3' })] }, 'saved'],
        ['a room moved there and moved back', { edits: EDIT, change: [reorder([1, 0, 2, 3, 4]), reorder([1, 0, 2, 3, 4])] }, 'saved'],
        ['a room moved there, and the move undone', { change: [reorder([1, 0, 2, 3, 4])], undo: 1, list: 0 }, 'unchanged'],
        ['another room renamed, and that undone', { change: [NAME], undo: 1 }, 'unchanged'],
        ['another room removed, and that undone', { change: [{ op: 'remove-room', room: 0 }], undo: 1, list: 0 }, 'unchanged'],
    ])('%s: nothing is said', (_what, frame, what) => {
        expect(after(start(), frame)).toEqual([what, null]);
    });

    it.each([
        ['another room renamed', { change: [NAME] }],
        ['another room edited', { change: [{ op: 'replace-room', room: 0, record: roomOf({ width: 12 }) }] }],
        ['a room added', { change: [{ op: 'add-room', record: roomOf(), name: 'new' }] }],
        ['a room removed', { change: [{ op: 'remove-room', room: 0 }] }],
        ['a room moved', { change: [reorder([1, 0, 2, 3, 4])] }],
        ['its own name', { change: [{ ...NAME, room: 1 }] }],
        ['two rooms connected, one of them the open one', { change: [{ op: 'connect', from: [1, 0], to: [3, 0] }] }],
        ['a location marked', { change: [{ op: 'set-overlay', room: 0, overlay: { locations: [{ name: 'Chest', vanilla_item: 'Sword', entity: { type: 'chest', x: 16, y: 16 } }] } }] }],
        ['a hand rule of the open room', { change: [{ op: 'set-access-rule', room: 1, target: 'exit:out_teleporter_48_64', rule: { rule: 'Has', args: { item_name: 'Sword' } } }] }],
        ['the set\'s own name', { change: [{ op: 'set-field', path: 'name', value: 'my set' }] }],
    ])('%s: said, with an edit in the room and without', (_what, frame) => {
        expect(after(start(), { ...frame, edits: EDIT })).toEqual(['saved', ONLY]);
        expect(after(start(), frame)[1]).toBe(ONLY);
    });

    it('the world\'s own changes meanwhile are none of the frame\'s', () => {
        const change = (w) => {
            w.go({ op: 'set-room-field', room: w.at(2), field: 'name', value: 'by the world' });
            w.go({ op: 'remove-room', room: w.at(0) });
        };
        expect(after(start(), { edits: EDIT }, change)).toEqual(['saved', null]);
        expect(after(start(), { edits: EDIT, change: [NAME] }, change)).toEqual(['saved', ONLY]);
    });

    it('the room itself was not taken: only the second half', () => {
        const remove = (w) => w.go({ op: 'remove-room', room: w.at(1) });
        expect(after(start(), { edits: EDIT, change: [NAME] }, remove)).toEqual(['gone', OTHERS]);
        expect(after(start(), { change: [NAME] }, remove)).toEqual(['unchanged', OTHERS]);
        expect(after(start(), { edits: EDIT }, remove)).toEqual(['gone', null]);
        const w = start();
        const [, how, whole] = closedInFrame(w, { change: [NAME] });
        expect(othersNotTaken(w, w.opened, whole, { what: 'refused' }, how)).toBe(OTHERS);
    });

    it('a page that hands back rooms alone, without its set: nothing is claimed', () => {
        const w = start();
        expect(othersNotTaken(w, w.opened, null, { what: 'saved' })).toBe(null);
        expect(othersNotTaken(w, w.opened, { rooms: [] }, { what: 'saved' })).toBe(null);
    });
});
