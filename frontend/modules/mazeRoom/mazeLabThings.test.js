/**
 * The characters, objects and notes of a room open in the maze lab (⚖ the maintainer 2026-12-22): kept, moved off what is
 * built, taken by the eraser, and back where they were on UNDO.
 */
import { describe, expect, it } from 'vitest';
import { createEditSession, rectClearOps, rectCopy, rectPasteOps } from '../procgenCore/editCore.js';
import { payload } from '../procgenPipeline/roomPack.fixture.js';
import { createMazeEditAdapter } from './mazeEditAdapter.js';
import { oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { freeWorldCells } from './mazeLabThings.js';
import { MazeRoomEditor, PALETTE_TYPES } from './mazeRoomEditor.js';
import { substrateRegistryEntry } from './mazeRoomLibrary.js';
import { MAZE_CAPTURE_DEPS, closeRoomSession, createMazeSetAdapter, createSetSession, setRecord } from './mazeSetAdapter.js';
import { freeFloorCells } from './mazeThings.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';

const KINDS = ['character', 'object', 'info'];
const thing = (id, kind, x, y) => ({ id, x, y, kind, concept: `my:${kind}/${id}`, name: `The ${id}`, color: '#c4c9d2', symbol: 'P', description: 'd', says: 's' });
const adapter = createMazeEditAdapter({ tileKinds: () => ({ 'my:rug': { base: 'floor', pass: 'walkable' } }) });
const open = (p) => createEditSession(adapter, deserializeMazeWorldWithKinds(structuredClone(p)));
const wall = (x, y) => ({ op: 'setTile', x, y, tile: 'wall' });
const floor = (x, y) => ({ op: 'setTile', x, y, tile: 'floor' });
const at = (s) => Object.fromEntries((s.record().things ?? []).map((t) => [t.id, `${t.x},${t.y}`]));
const press = (x, y) => {
    const editor = new MazeRoomEditor();
    editor.selectType(PALETTE_TYPES.ERASE);
    return editor.opFor(x, y);
};
/** The room with a wall on every free cell but `keep`. */
function crowded(things, keep = []) {
    const p = payload({ things });
    for (const c of freeFloorCells(p)) if (![...things, ...keep].some((t) => t.x === c.x && t.y === c.y)) p.tiles[c.y * p.width + c.x] = 1;
    return p;
}
const saved = (set) => set.record().library.entries[0].payload;
/** A set of the hand-made room as the lab writes it (the room closed once), `things` as they are in `p`. */
function setOf({ things, ...rest }) {
    const set = createSetSession(createMazeSetAdapter(), setRecord(oneRoomLibrary('my_rooms', rest)));
    closeRoomSession(set, open(rest), 0);
    const library = structuredClone(set.record().library);
    library.entries[0].payload.things = things;
    return createSetSession(createMazeSetAdapter(), setRecord(library));
}
/** "Save to library" of a region whose room is `world`. */
const libraryRoomOf = (world) => substrateRegistryEntry.captureLibraryEntry(
    { region_id: 'r', playable_payload: world, extracted_rules: MAZE_CAPTURE_DEPS.extract(world, { regionId: 'r' }) }, { entry_id: 'e' }).payload;

describe('a room is read and closed with its things', () => {
    it.each(KINDS)('%s: a CLOSE without an edit gives the same room and is no edit of the set', (kind) => {
        const set = setOf(payload({ things: [thing('a', kind, 2, 1)] }));
        const before = structuredClone(saved(set));
        expect(closeRoomSession(set, open(before), 0).applied).toBe(false);
        expect(set.ops()).toEqual([]);
        expect(saved(set)).toEqual(before);
    });

    it('a thing whose tile is taken stays as it is, through CLOSE, opening and "Save to library"', () => {
        const things = [thing('a', 'object', 2, 1)];
        const p = payload({ things });
        p.tiles[p.width + 2] = 1;
        const set = setOf(p);
        const before = structuredClone(saved(set));
        const room = open(before);
        expect(closeRoomSession(set, room, 0).applied).toBe(false);
        expect(saved(set).things).toEqual(things);
        expect(libraryRoomOf(room.record()).things).toEqual(things);
    });

    it('a thing of a new region has no tile yet: the saved room gives it a free one', () => {
        const { x: _x, y: _y, ...rest } = thing('a', 'character', 0, 0);
        const world = { ...deserializeMazeWorldWithKinds(payload()), things: [rest] };
        const room = libraryRoomOf(world);
        const [t] = room.things;
        expect(freeFloorCells(room)).toContainEqual({ x: t.x, y: t.y });
    });
});

describe('an edit that takes a thing\'s tile', () => {
    it('the free tiles of the open room are the free tiles of its file', () => {
        const p = payload({ things: [thing('a', 'character', 2, 1)], tileKinds: [{ x: 4, y: 1, kind: 'my:rug' }] });
        expect(freeWorldCells(deserializeMazeWorldWithKinds(p))).toEqual(freeFloorCells(p));
        expect(freeFloorCells(p).length).toBeGreaterThan(3);
    });

    it.each(KINDS)('%s: a wall, a rug, a block or an item moves it to a free tile; UNDO and REDO follow', (kind) => {
        for (const op of [wall(2, 1), { op: 'setTileKind', x: 2, y: 1, kind: 'my:rug' }, { op: 'setBlock', x: 2, y: 1 },
            { op: 'setItem', x: 2, y: 1, id: 'key_red' }]) {
            const p = payload({ things: [thing('a', kind, 2, 1), thing('b', kind, 4, 1)] });
            const s = open(p);
            const res = s.apply(op);
            expect(res, op.op).toMatchObject({ ok: true, applied: true });
            expect(res.description).not.toContain('removed');
            const moved = at(s);
            expect(moved.a).not.toBe('2,1');
            expect(moved.b).toBe('4,1');
            expect(new Set(Object.values(moved)).size).toBe(2);
            const [x, y] = moved.a.split(',').map(Number);
            expect(freeWorldCells(s.record())).toContainEqual({ x, y });
            s.undo();
            expect(s.record().things).toEqual(p.things);
            s.redo();
            expect(at(s)).toEqual(moved);
        }
    });

    it('plain floor pasted on its tile, a CLEAR and a copied area leave it where it is', () => {
        const s = open(payload({ things: [thing('a', 'character', 2, 1)] }));
        const clip = rectCopy(adapter, s.record(), { x: 4, y: 1, w: 1, h: 1 });
        s.apply(rectPasteOps(adapter, s.record(), clip, 2, 1));
        expect(at(s)).toEqual({ a: '2,1' });
        s.apply({ op: 'setItem', x: 3, y: 1, id: 'key_red' });
        s.apply(rectClearOps(adapter, s.record(), { x: 2, y: 1, w: 2, h: 1 }));
        expect(s.record().items.size).toBe(2);
        expect(at(s)).toEqual({ a: '2,1' });
        s.apply(rectPasteOps(adapter, s.record(), rectCopy(adapter, s.record(), { x: 2, y: 1, w: 1, h: 1 }), 4, 1));
        expect(at(s)).toEqual({ a: '2,1' });
    });

    it('no free tile: the character goes, and the lab says so, for one press and for a paste; UNDO brings it back', () => {
        const p = crowded([thing('a', 'character', 2, 1)]);
        const text = 'The character "The a" was removed: no free tile is left for it.';
        const one = open(p);
        expect(one.apply(wall(2, 1)).description).toMatch(new RegExp(`\\. ${text.replace(/[.]/g, '\\.')}$`));
        expect(at(one)).toEqual({});
        one.undo();
        expect(one.record().things).toEqual(p.things);
        const many = open(p);
        const clip = rectCopy(adapter, many.record(), { x: 0, y: 0, w: 1, h: 1 });
        const said = many.apply(rectPasteOps(adapter, many.record(), clip, 2, 1)).description;
        expect(said.endsWith(`. ${text}`)).toBe(true);
        const nameless = open({ ...p, things: [{ ...p.things[0], name: undefined }] });
        expect(nameless.apply(wall(2, 1)).description).toContain('The character "something" was removed');
    });

    it.each(['object', 'info'])('no free tile: the %s waits where it was, unsaid, and moves when a tile is freed', (kind) => {
        const p = crowded([thing('a', kind, 2, 1), thing('b', kind, 4, 1)]);
        const s = open(p);
        for (const x of [2, 4]) expect(s.apply(wall(x, 1)).description).not.toMatch(/removed|The a|The b/);
        expect(at(s)).toEqual({ a: '2,1', b: '4,1' });
        // CLOSE, and the set opened again
        const set = setOf(p);
        closeRoomSession(set, s, 0);
        expect(saved(set).things).toEqual(p.things);
        const again = open(saved(set));
        // its own tile counts first, then the first that waits takes the one freed
        again.apply(floor(4, 1));
        expect(at(again)).toEqual({ a: '2,1', b: '4,1' });
        again.apply(floor(3, 1));
        expect(at(again)).toEqual({ a: '3,1', b: '4,1' });
        again.undo();
        again.undo();
        expect(at(again)).toEqual({ a: '2,1', b: '4,1' });
        again.apply(floor(3, 1));
        expect(at(again)).toEqual({ a: '3,1', b: '4,1' });
    });
});

describe('"Erase entity"', () => {
    it('takes the character on its tile and says so; UNDO brings it back; CLOSE writes the room without it', () => {
        const p = payload({ things: [thing('a', 'character', 2, 1), thing('b', 'character', 4, 1)] });
        const s = open(p);
        expect(s.apply(press(2, 1))).toMatchObject({ applied: true, description: 'Erased character "The a" at (2,1).' });
        expect(at(s)).toEqual({ b: '4,1' });
        const set = setOf(p);
        closeRoomSession(set, s, 0);
        expect(saved(set).things.map((t) => t.id)).toEqual(['b']);
        s.undo();
        expect(s.record().things).toEqual(p.things);
    });

    it('takes a character and a special tile on one tile in one press', () => {
        const s = open(payload({ things: [thing('a', 'character', 2, 1)], tileKinds: [{ x: 2, y: 1, kind: 'my:rug' }] }));
        expect(s.apply(press(2, 1)).description).toMatch(/^Erased character "The a" at \(2,1\)\. Erased .*my:rug/);
        expect([at(s), s.record().tileKinds?.size ?? 0]).toEqual([{}, 0]);
    });

    it.each(['object', 'info'])('leaves the %s', (kind) => {
        const s = open(payload({ things: [thing('a', kind, 2, 1)] }));
        expect(s.apply(press(2, 1)).applied).toBe(false);
        expect(at(s)).toEqual({ a: '2,1' });
    });
});
