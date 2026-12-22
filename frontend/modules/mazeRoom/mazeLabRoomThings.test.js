/**
 * THE SINGLE-ROOM LAB PAGE KEEPS A ROOM'S CHARACTERS, OBJECTS AND NOTES (⚖ the maintainer 2026-12-22): through every way in,
 * its editing, its save and a load of that save. What an edit does to them is `mazeLabThings.test.js`; here it is asked of
 * this page's own state (`loadPayload` → session → `labPayload`).
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { group, rectClearOps, rectCopy, rectPasteOps } from '../procgenCore/editCore.js';
import { payload } from '../procgenPipeline/roomPack.fixture.js';
import {
    agreementWithPayload, applyEdit, applyEdits, describeState, labPayload, loadPayload, openEditSession, projectSession, solveState, undoEdit,
} from './mazeLab.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { mazeWorldDigest } from './mazeQueueExecutor.js';
import { MazeRoomEditor, PALETTE_TYPES } from './mazeRoomEditor.js';
import { freeFloorCells } from './mazeThings.js';
import { deserializeMazeLevel, serializeMazeLevel } from './procgenMaze.js';

const KINDS = ['character', 'object', 'info'];
const thing = (id, kind, x, y) => ({ id, x, y, kind, concept: `my:${kind}/${id}`, name: `The ${id}`, color: '#c4c9d2', symbol: 'P', description: 'd', says: 's' });
const THREE = KINDS.map((kind, i) => thing(`t${i}`, kind, 2 + i, 1));
const wall = (x, y) => ({ op: 'setTile', x, y, tile: 'wall' });
const text = (v) => JSON.parse(JSON.stringify(v));
/** What a person has after Download and "Load from box". */
const again = (state) => loadPayload(text(labPayload(state)));
const at = (state) => Object.fromEntries((state.record.things ?? []).map((t) => [t.id, `${t.x},${t.y}`]));
/** The page's own way to edit: `press(op)`, `undo()`, `redo()`; `state()` is what its readouts and its save read. */
function page(state) {
    const session = openEditSession(state);
    return {
        press: (op) => session.apply(op), undo: () => session.undo(), redo: () => session.redo(),
        state: () => projectSession(state, session),
    };
}
const eraser = (() => { const e = new MazeRoomEditor(); e.selectType(PALETTE_TYPES.ERASE); return e; })();
/** The room with a wall on every free tile but its things'. */
function crowded(things) {
    const p = payload({ things });
    for (const c of freeFloorCells(p)) if (!things.some((t) => t.x === c.x && t.y === c.y)) p.tiles[c.y * p.width + c.x] = 1;
    return p;
}

const WAYS_IN = {
    'a room of a preset, or its part of a rules file': (p) => ({ substrate: 'maze', biome: { id: 'classic' }, playable_payload: p }),
    'the bare room': (p) => p,
    'this page\'s own save (box, upload, the panel\'s SEND, a saved walk)': (p) => ({ seed: 3, level: { ...serializeMazeLevel(deserializeMazeLevel(p)), things: p.things } }),
};

describe('loaded, saved and loaded again', () => {
    it.each(Object.entries(WAYS_IN))('%s: every kind is kept, and the save loads to the same room', (_way, doc) => {
        const p = payload({ things: THREE });
        const state = loadPayload(text(doc(p)));
        expect(state.record.things).toEqual(THREE);
        expect(labPayload(state).level.things).toEqual(THREE);
        expect(labPayload(again(state))).toEqual({ ...labPayload(state), base: expect.anything() });
        expect(again(state).record.things).toEqual(THREE);
        expect(agreementWithPayload(labPayload(state), state).differences).toEqual([]);
    });

    it('the loaded document is not the room: an edit doesn\'t write into it', () => {
        const p = payload({ things: THREE });
        const s = page(loadPayload(p));
        s.press(wall(2, 1));
        expect(p.things).toEqual(THREE);
    });

    it('a list that holds something other than a record loads without it', () => {
        expect(loadPayload(payload({ things: [null, 'x', THREE[0]] })).record.things).toEqual([THREE[0]]);
    });

    it('they block nothing, and change no walk\'s fingerprint', () => {
        const with3 = loadPayload(payload({ things: THREE }));
        const without = loadPayload(payload({ things: [] }));
        const plan = (s) => (({ verdict, plan: steps }) => ({ verdict, steps }))(solveState(s));
        expect(plan(with3).verdict).toBe('SOLVED');
        expect(plan(with3)).toEqual(plan(without));
        expect(mazeWorldDigest(with3.record)).toBe(mazeWorldDigest(without.record));
    });
});

describe('edited on this page', () => {
    it.each(KINDS)('%s: built on, it moves; the save has it there; UNDO and REDO', (kind) => {
        const s = page(loadPayload(payload({ things: [thing('a', kind, 2, 1)] })));
        expect(s.press(wall(2, 1)).applied).toBe(true);
        const moved = at(s.state());
        expect(moved.a).toBeDefined();
        expect(moved.a).not.toBe('2,1');
        expect(at(again(s.state()))).toEqual(moved);
        s.undo();
        expect(at(s.state())).toEqual({ a: '2,1' });
        s.redo();
        expect(at(s.state())).toEqual(moved);
    });

    it('no free tile: the character goes with the sentence, object and note stay in the save, also when it is loaded and saved again', () => {
        const s = page(loadPayload(crowded(THREE)));
        const said = [2, 3, 4].map((x) => s.press(wall(x, 1)).description);
        expect(said[0]).toMatch(/\. The character "The t0" was removed: no free tile is left for it\.$/);
        expect(said.slice(1).join()).not.toContain('removed');
        const left = { t1: '3,1', t2: '4,1' };
        expect(at(s.state())).toEqual(left);
        expect(at(again(again(s.state())))).toEqual(left);
        for (let i = 0; i < 3; i += 1) s.undo();
        expect(s.state().record.things).toEqual(THREE);
    });

    it('"Erase entity" takes the character, with the sentence, and no object or note; UNDO', () => {
        const s = page(loadPayload(payload({ things: THREE })));
        expect(s.press(eraser.opFor(2, 1))).toMatchObject({ applied: true, description: 'Erased character "The t0" at (2,1).' });
        for (const x of [3, 4]) expect(s.press(eraser.opFor(x, 1)).applied).toBe(false);
        expect(at(again(s.state()))).toEqual({ t1: '3,1', t2: '4,1' });
        s.undo();
        expect(s.state().record.things).toEqual(THREE);
    });

    it('a copied area doesn\'t copy it, a CLEAR leaves it, a paste that takes its tile moves it', () => {
        const s = page(loadPayload(payload({ things: [THREE[0]] })));
        const now = () => s.state().record;
        s.press(rectPasteOps(mazeEditAdapter, now(), rectCopy(mazeEditAdapter, now(), { x: 2, y: 1, w: 1, h: 1 }), 4, 1));
        s.press({ op: 'setItem', x: 3, y: 1, id: 'key_red' });
        expect(s.press(rectClearOps(mazeEditAdapter, now(), { x: 2, y: 1, w: 2, h: 1 })).applied).toBe(true);
        expect(at(s.state())).toEqual({ t0: '2,1' });
        s.press(rectPasteOps(mazeEditAdapter, now(), rectCopy(mazeEditAdapter, now(), { x: 0, y: 0, w: 1, h: 1 }), 2, 1));
        expect(Object.keys(at(s.state()))).toEqual(['t0']);
        expect(at(s.state()).t0).not.toBe('2,1');
    });

    it('the saved edits, replayed on the room they were made on, end in the saved room: moved, erased, gone', () => {
        const [a, b, c] = [thing('a', 'character', 2, 1), thing('b', 'character', 3, 1), thing('c', 'character', 4, 1)];
        const base = loadPayload(crowded([a, b, c]));
        const s = page(base);
        s.press(eraser.opFor(2, 1)); // a is erased, its tile is free
        s.press(wall(3, 1)); // b moves onto it
        s.press(group('stroke', [wall(4, 1)])); // c has none
        expect(at(s.state())).toEqual({ b: '2,1' });
        const file = text(labPayload(s.state()));
        expect(file.edits).toHaveLength(3);
        expect(text(labPayload(applyEdits(base, file.edits)).level)).toEqual(file.level);
    });

    it('the page without a screen asks the same: an erased character is an edit, and its undo brings it back', () => {
        const { state, result } = applyEdit(loadPayload(payload({ things: THREE })), eraser, 2, 1);
        expect(result.ok).toBe(true);
        expect(state.edits).toHaveLength(1);
        expect(at(state)).toEqual({ t1: '3,1', t2: '4,1' });
        expect(at(undoEdit(state))).toEqual({ t0: '2,1', t1: '3,1', t2: '4,1' });
    });
});

describe('the committed rooms', () => {
    const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
    const rooms = readdirSync(PRESETS, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap(({ name }) => readdirSync(`${PRESETS}${name}`)
        .map((seed) => `${PRESETS}${name}/${seed}/${seed}_rules.json`).filter((f) => existsSync(f)))
        .flatMap((f) => {
            const raw = readFileSync(f, 'utf8');
            return raw.includes('"preset_sidecars"') ? Object.values(JSON.parse(raw).preset_sidecars ?? {}) : [];
        })
        .flatMap((own) => Object.values(own)).filter((s) => s?.substrate === 'maze' && s.playable_payload);

    it('a room without things saves the bytes and the identity line it always did; one with things only gains them', () => {
        let held = 0;
        for (const sidecar of rooms) {
            const { things } = sidecar.playable_payload;
            const state = loadPayload(sidecar);
            const { things: saved, ...level } = labPayload(state).level;
            expect(saved).toEqual(things);
            expect(JSON.stringify(level)).toBe(JSON.stringify(serializeMazeLevel(deserializeMazeLevel(sidecar.playable_payload))));
            const bare = { ...sidecar, playable_payload: { ...sidecar.playable_payload, things: undefined } };
            expect(describeState(state)).toBe(describeState(loadPayload(bare)));
            if (things) held += 1; else expect(Object.hasOwn(labPayload(state).level, 'things')).toBe(false);
        }
        expect(held).toBeGreaterThan(0);
        expect(rooms.length).toBeGreaterThan(held);
    });
});
