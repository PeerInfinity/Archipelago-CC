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
    agreementWithPayload, applyDirective, applyEdit, applyEdits, describeState, generateStep, labPayload, loadPayload, openEditSession, projectSession, solveState, undoEdit,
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
/** The room with a wall on every free tile but its things'; with `way`, an item on those between the entrance and the exits N and S. */
function crowded(things, { way = false } = {}) {
    const p = payload({ things });
    for (const c of freeFloorCells(p)) {
        if (things.some((t) => t.x === c.x && t.y === c.y)) continue;
        if (way && c.x === p.entrance.x) p.items.push({ ...c, id: 'key_red' });
        else p.tiles[c.y * p.width + c.x] = 1;
    }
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

describe('ATTEMPT and a new room (the GENERATE panel) after a load', () => {
    /** ATTEMPT of a one-tile wall at (x, y), as the page takes it. */
    const attempt = (state, x, y) => {
        const next = applyDirective(state, { template: 'wall-segment', params: { ori: 'h', len: 1 }, anchor: { tx: x, ty: y }, bound: 1 }, 0);
        return page(next).state();
    };
    const outcome = (state) => state.directives.at(-1).outcome;
    /** The page's model of a loaded room has a goal of its seed's; this room with a seed that lets (2,1) take a wall. */
    const loadFor = (p) => {
        for (let seed = 1; seed <= 60; seed += 1) {
            const state = loadPayload({ seed, level: p });
            if (outcome(attempt(state, 2, 1)) === 'KEPT') return state;
        }
        throw new Error('no seed lets the wall stand');
    };
    /** No wall can stand on another wall. */
    const refused = (state) => {
        const out = attempt(state, 0, 0);
        expect(outcome(out)).not.toBe('KEPT');
        return out;
    };
    const kept = (state) => {
        const out = attempt(state, 2, 1);
        expect(outcome(out)).toBe('KEPT');
        return out;
    };

    it.each(KINDS)('%s: a template on its tile moves it; one beside it doesn\'t', (kind) => {
        const moved = at(kept(loadFor(payload({ things: [thing('a', kind, 2, 1)] })))).a;
        expect(moved).toBeDefined();
        expect(moved).not.toBe('2,1');
        expect(at(kept(loadFor(payload({ things: [thing('a', kind, 4, 1)] }))))).toEqual({ a: '4,1' });
    });

    it('no free tile: a character goes, an object and a note stay in the save', () => {
        for (const kind of KINDS) {
            const out = kept(loadFor(crowded([thing('a', kind, 2, 1)], { way: true })));
            expect(at(again(out))).toEqual(kind === 'character' ? {} : { a: '2,1' });
        }
    });

    it('a refused one moves nothing, also not a thing that waits for a tile', () => {
        const p = payload({ things: [thing('a', 'object', 2, 1)] });
        p.tiles[p.width + 2] = 1; // under the object, with free tiles elsewhere
        expect(at(refused(loadPayload(p)))).toEqual({ a: '2,1' });
    });

    it('erase A, B moves to A\'s tile, ATTEMPT: refused or kept, B stays', () => {
        // the template goes to (2,1) in a room whose A and B stand elsewhere
        const p = crowded([thing('a', 'character', 4, 1), thing('b', 'character', 5, 1), thing('o', 'object', 2, 1)], { way: true });
        const s = page(loadFor(p));
        s.press(eraser.opFor(4, 1));
        s.press(wall(5, 1));
        const now = { b: '4,1', o: '2,1' };
        expect(at(s.state())).toEqual(now);
        expect(at(refused(s.state()))).toEqual(now);
        expect(at(kept(s.state()))).toEqual(now);
    });

    it('the only character erased, then a refused ATTEMPT: UNDO brings it back', () => {
        const s = page(loadPayload(payload({ things: [thing('a', 'character', 2, 1)] })));
        s.press(eraser.opFor(2, 1));
        const out = refused(s.state());
        expect(out.edits).toHaveLength(1);
        const next = page(out);
        next.undo();
        expect(at(next.state())).toEqual({ a: '2,1' });
    });

    it('the only character erased, its tile painted wall and floor, then a kept ATTEMPT there: the template\'s wall stays', () => {
        const s = page(loadFor(payload({ things: [thing('a', 'character', 2, 1)] })));
        s.press(eraser.opFor(2, 1));
        s.press(wall(2, 1));
        s.press({ op: 'setTile', x: 2, y: 1, tile: 'floor' });
        const out = kept(s.state());
        expect(at(out)).toEqual({});
        expect(out.record.tiles[out.width + 2]).toBe(1);
        expect(out.edits).toEqual([]);
    });

    it('without things the edits stay on the state, as before', () => {
        const s = page(loadPayload(payload()));
        s.press(wall(2, 1));
        const out = applyDirective(s.state(), { template: 'wall-segment', params: { ori: 'h', len: 1 }, anchor: { tx: 4, ty: 1 }, bound: 1 }, 0);
        expect(out.edits).toEqual(s.state().edits);
    });

    it('RESET makes another room, without the old one\'s things; the file loaded again has them', () => {
        const state = loadPayload(payload({ things: THREE }));
        const file = text(labPayload(state));
        const fresh = generateStep({ seed: 3, step: 0, width: 9, height: 9 });
        expect(Object.hasOwn(labPayload(fresh).level, 'things')).toBe(false);
        expect(loadPayload(file).record.things).toEqual(THREE);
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
