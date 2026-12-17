/**
 * ⛓⛓ F4 lab-maze-strike-family — the strike family's editor ops (`mazeStrikeFeatures`): each feature is authored, saved,
 * loaded again and played by the ENGINE; each refusal by its exact approved text (⚖ the maintainer
 * 3e17f274-d2f4-4f83-b3bd-a7f900c4da6a, 2026-12-16: Q1 no `event` is written, Q2 T1–T30 exactly, Q3 Erase takes the
 * thing's own data, Q4 walked blocks).
 */
import { describe, expect, it } from 'vitest';

import { applyEditOp } from './mazeRoomEditor.js';
import { createState, deserializeMazeWorld, step, useInput } from './mazeRoomEngine.js';
import { cloneWorld, serializeMazeLevel } from './procgenMaze.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { createEditSession, rectCopy, rectMoveOps, rectPasteOps } from '../procgenCore/editCore.js';
import { createMazeSetAdapter, createSetSession, setRecord, closeRoomSession } from './mazeSetAdapter.js';
import { STRIKE_OPS, STRIKE_TEXTS, strikeFeatureProblem } from './mazeStrikeFeatures.js';
import { seedlingDerivedRooms } from './mazeFeatureCensus.testkit.js';
import { MAZE_BASE_PAYLOAD_FIELDS, MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';
import { derivedRoomCopyOf, viewOnlySentence } from './mazeDerivedCopy.js';
import { room } from './mazeDerivationStatus.fixture.js';

const side = (sc) => {
    for (const e of sc.exits) Object.assign(e, { side: 'E', exitName: null, targetRegion: null, targetExitId: null, isTeleporter: false });
    return sc;
};
/** 8×5: entrance (1,1), edge exit (7,1), a key door at (5,1), free floor on rows 2 and 3. */
const PAYLOAD = (extra = {}, legend = {}) => side(room(['########', '#P...R.X', '#......#', '#......#', '########'], { R: { obstacle: 'door_red' }, ...legend }, extra));
const fresh = (extra, legend) => deserializeMazeWorld(PAYLOAD(extra, legend));
const bytes = (w) => JSON.stringify(serializeMazeLevel(w));
const ok = (w, op) => { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); return r; };
const no = (w, op) => {
    const before = bytes(w);
    const r = applyEditOp(w, op);
    expect(r.ok).toBe(false);
    expect(r.op).toBeNull();
    expect(bytes(w)).toBe(before);
    return r.description;
};
const struck = (feature, x, y, more = {}) => ({ op: 'setStruck', x, y, feature, action: 'strike_1', item: 'Sword', key: null, ...more });
/** The room through the library: written by the capture, loaded again. */
const library = (payload) => createSetSession(createMazeSetAdapter(), setRecord({
    schema_version: 1, library_id: 't', name: 't', entries: [{ entry_id: 'r0', substrate: 'maze', payload }],
}));
function saved(world) {
    const set = library(PAYLOAD());
    closeRoomSession(set, createEditSession(mazeEditAdapter, world), 0);
    return set.record().library.entries[0].payload;
}
/** Where the player is after `inputs` from the entrance, "x,y" (an input the engine refuses leaves the state as it was). */
const run = (world, inputs, inv) => inputs.reduce((s, i) => step(world, s, i, new Set(inv)) ?? s, createState(world));
const pos = (world, inputs, inv) => { const { x, y } = run(world, inputs, inv).player_pos; return `${x},${y}`; };
const HIT = useInput('strike_1');

describe('author, save, load again, play', () => {
    it('a rock blocks, breaks for its item only, and only for its own cell', () => {
        const w = fresh();
        ok(w, struck('rock', 3, 1));
        ok(w, struck('rock', 4, 1));
        expect(Object.keys(w.obstacleLib).filter((id) => /^rock/.test(id))).toEqual(['rock_1', 'rock_2']);
        const pp = saved(w);
        const back = deserializeMazeWorld(JSON.parse(JSON.stringify(pp)));
        expect(bytes(back)).toBe(bytes(w));
        expect(pp.obstacleLib.rock_1).toEqual({ id: 'rock_1', name: 'rock', kind: 'rock', clear_set: [], struck_by: ['strike_1'], at: '3,1', color: '#7a6a55' });
        expect(pp.action_lib).toEqual({ strike_1: { item: 'Sword', primitive: 'strike', condition: 'strikes' } });
        expect(pos(back, ['E', 'E', 'E'], ['Sword'])).toBe('2,1');
        expect(pos(back, ['E', HIT, 'E', 'E'], ['Sword'])).toBe('3,1'); // the second rock still stands
        expect(pos(back, ['E', HIT, 'E', HIT, 'E'], ['Sword'])).toBe('4,1');
        expect(pos(back, ['E', HIT, 'E'], [])).toBe('2,1');
    });

    it('a pole and a rope send their own signal, and write no event', () => {
        const w = fresh();
        ok(w, struck('pole', 2, 2));
        ok(w, struck('rope', 3, 2));
        ok(w, { op: 'setStruck', x: 4, y: 2, feature: 'rope', id: 'rope_1' });
        const pp = saved(w);
        expect(pp.obstacleLib.pole_1).toMatchObject({ activates: 'pole_1_lit', clear_set: [['pole_1_lit']], at: '2,2' });
        expect(pp.obstacleLib.rope_1).toMatchObject({ activates: 'rope_1_cut', clear_set: [['rope_1_cut']], at: '3,2' });
        for (const id of ['pole_1', 'rope_1']) for (const k of ['event', 'events', 'opened_by']) expect(pp.obstacleLib[id]).not.toHaveProperty(k);
        // stood over (2,1): the pole at (2,2) lit, then the rope at (3,2) cut; each opens its own tile, the rope both of its
        const back = deserializeMazeWorld(pp);
        expect(pos(back, ['E', 'S'], ['Sword'])).toBe('2,1');
        expect(pos(back, ['E', 'TURN_S', HIT, 'S', 'E'], ['Sword'])).toBe('2,2');
        expect(pos(back, ['E', 'TURN_S', HIT, 'S', 'TURN_E', HIT, 'E', 'E'], ['Sword'])).toBe('4,2');
    });

    it('a stance: the rock breaks from that tile and facing only; removing the last one says so', () => {
        const w = fresh();
        ok(w, struck('rock', 3, 1));
        expect(ok(w, { op: 'setStance', x: 3, y: 2, dir: 'N', of: '3,1', action: 'strike_1' }).description).toBe('');
        expect(w.obstacleLib.rock_1.struck_from).toEqual({ strike_1: ['3,2,N'] });
        const back = deserializeMazeWorld(saved(w));
        expect(pos(back, ['E', HIT, 'E'], ['Sword'])).toBe('2,1'); // from the west: not the stance
        expect(pos(back, ['S', 'E', 'E', 'TURN_N', HIT, 'N'], ['Sword'])).toBe('3,1'); // from below: it is
        ok(w, { op: 'setStance', x: 2, y: 1, dir: 'E', of: '3,1', action: 'strike_1' });
        expect(ok(w, { op: 'clearStance', x: 3, y: 2, dir: 'N', of: '3,1', action: 'strike_1' }).description).toBe('');
        expect(ok(w, { op: 'clearStance', x: 2, y: 1, dir: 'E', of: '3,1', action: 'strike_1' }).description)
            .toBe('The rock at (3,1) can now be struck from any side with Sword.');
        expect(w.obstacleLib.rock_1).not.toHaveProperty('struck_from');
    });

    it('a struck block: walking does not push it, its strike does; the room\'s plain blocks become walked ones', () => {
        const w = fresh({}, {});
        ok(w, { op: 'setBlock', x: 2, y: 3 });
        expect(w.blocks.get('2,3')).toBe(true);
        ok(w, { op: 'setBlockKind', x: 3, y: 1, kind: 'struck_1', action: 'strike_1', item: 'Spear', key: 'x' });
        expect([...w.blocks]).toEqual([['2,3', 'walk'], ['3,1', 'struck_1']]);
        const pp = saved(w);
        const back = deserializeMazeWorld(pp);
        expect(bytes(back)).toBe(bytes(w));
        expect(pos(back, ['E', 'E'], ['Spear'])).toBe('2,1');
        expect(pos(back, ['E', HIT, 'E'], ['Spear'])).toBe('3,1');
        expect(pos(back, ['S', 'S', 'E'], [])).toBe('2,3'); // the walked one still walks
        // ⚖ 3e17f274 Q4 — the plain brush in a room with kinds is a walked block, and the last struck one going turns them back
        ok(w, { op: 'setBlock', x: 5, y: 3 });
        expect(w.blocks.get('5,3')).toBe('walk');
        ok(w, { op: 'clearEntity', x: 3, y: 1 });
        expect([...w.blocks.values()]).toEqual([true, true]);
        expect(w.blockLib).toBeUndefined();
        expect(w.actionLib).toEqual({});
    });
});

describe('add then erase is the same bytes (⚖ 3e17f274 Q3)', () => {
    const base = () => fresh();
    const CASES = {
        rock: [struck('rock', 3, 2)],
        'rock with a stance': [struck('rock', 3, 2), { op: 'setStance', x: 2, y: 2, dir: 'E', of: '3,2', action: 'strike_1' }],
        pole: [struck('pole', 3, 2)],
        rope: [struck('rope', 3, 2)],
        'walked kind': [{ op: 'setBlockKind', x: 3, y: 2, kind: 'walk' }],
        'struck kind': [{ op: 'setBlockKind', x: 3, y: 2, kind: 'struck_1', action: 'strike_1', item: 'Spear', key: 'z' }],
    };
    it.each(Object.keys(CASES))('%s', (name) => {
        const w = base();
        const before = bytes(w);
        for (const op of CASES[name]) ok(w, op);
        expect(bytes(w)).not.toBe(before);
        ok(w, { op: 'clearEntity', x: 3, y: 2 });
        expect(bytes(w)).toBe(before);
        expect(w.actionLib).toEqual(base().actionLib);
        expect(w.blockLib).toBe(base().blockLib);
    });

    it('a rope loses one tile: its named tile moves to the first left; its record goes with the last', () => {
        const w = fresh();
        ok(w, struck('rope', 2, 2));
        ok(w, { op: 'setStruck', x: 3, y: 2, feature: 'rope', id: 'rope_1' });
        ok(w, { op: 'clearEntity', x: 2, y: 2 });
        expect(w.obstacleLib.rope_1.at).toBe('3,2');
        ok(w, { op: 'clearEntity', x: 3, y: 2 });
        expect(w.obstacleLib.rope_1).toBeUndefined();
    });

    it('a shared strike item stays while anything uses it; a record an entry gate names stays', () => {
        const w = fresh();
        ok(w, struck('rock', 2, 2));
        ok(w, struck('pole', 4, 2));
        ok(w, { op: 'setEntryGate', x: 3, y: 1, dir: 'E', gate: 'rock_1' });
        ok(w, { op: 'clearEntity', x: 2, y: 2 });
        expect(w.obstacleLib.rock_1).toBeDefined();
        ok(w, { op: 'clearEntity', x: 4, y: 2 });
        expect(Object.keys(w.actionLib)).toEqual(['strike_1']);
    });

    it('a record the loaded room already held unused is left alone', () => {
        const spare = { id: 'old', kind: 'rock', clear_set: [], struck_by: ['s'], at: '9,9' };
        const w = fresh({ action_lib: { s: { item: 'Sword', primitive: 'strike', condition: 'strikes' } }, obstacleLib: { old: spare } });
        ok(w, struck('rock', 2, 2));
        ok(w, { op: 'clearEntity', x: 2, y: 2 });
        expect(w.obstacleLib.old).toEqual(spare);
        expect(Object.keys(w.actionLib)).toEqual(['s']);
    });
});

describe('an op never writes into a library the undo stack shares', () => {
    it('every op on a frozen world: the base is byte-equal and the undo gives exact bytes; redo too', () => {
        const deepFreeze = (o) => { if (o && typeof o === 'object' && !(o instanceof Map)) { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };
        const w = fresh();
        for (const op of [struck('rock', 2, 2), struck('rope', 3, 3), { op: 'setBlockKind', x: 5, y: 3, kind: 'walk' }]) ok(w, op);
        for (const lib of ['obstacleLib', 'actionLib', 'blockLib']) deepFreeze(w[lib]);
        const s = createEditSession(mazeEditAdapter, w);
        const trail = [bytes(s.record())];
        for (const op of [
            struck('rock', 4, 2), struck('pole', 4, 3, { action: 'strike_2', item: 'Wand', key: 'z' }),
            { op: 'setStruck', x: 2, y: 3, feature: 'rope', id: 'rope_1' },
            { op: 'setStance', x: 3, y: 2, dir: 'W', of: '2,2', action: 'strike_1' },
            { op: 'setStruckBy', x: 2, y: 2, action: 'strike_2', on: true },
            { op: 'setStruckBy', x: 2, y: 2, action: 'strike_1', on: false },
            { op: 'setStrikeItem', x: 2, y: 2, action: 'strike_2', item: 'Fire', key: 'v' },
            { op: 'setBlockKind', x: 5, y: 3, kind: 'struck_1', action: 'strike_2' },
            { op: 'clearEntity', x: 3, y: 3 }, { op: 'clearEntity', x: 2, y: 2 }, { op: 'setBlock', x: 3, y: 3 },
        ]) {
            const r = s.apply(op);
            expect(r.ok, `${op.op}: ${r.description}`).toBe(true);
            trail.push(bytes(s.record()));
        }
        // the recorded ops replay to the same room
        const ops = s.ops();
        for (let n = 0; n < ops.length; n += 1) {
            s.undo();
            expect(bytes(s.record())).toBe(trail[trail.length - 2 - n]);
        }
        for (let n = 0; n < ops.length; n += 1) { s.redo(); expect(bytes(s.record())).toBe(trail[n + 1]); }
    });

    it('a refused op leaves the live room untouched, even one refused late', () => {
        const w = fresh({ action_lib: { s: { item: 'Sword', primitive: 'strike', condition: 'strikes' } } });
        no(w, struck('rock', 3, 2, { action: 'strike_1', item: '' }));
        expect(w.obstacleLib.rock_1).toBeUndefined();
    });
});

describe('a shared strike item (T15): one edit, everything that uses it', () => {
    it('names every user, changes the item and key for all, and is the last one\'s to delete', () => {
        const w = fresh();
        ok(w, struck('rock', 2, 2));
        ok(w, struck('rope', 4, 3));
        ok(w, { op: 'setBlockKind', x: 5, y: 3, kind: 'struck_1', action: 'strike_1' });
        expect(ok(w, { op: 'setStrikeItem', x: 2, y: 2, action: 'strike_1', item: 'Fire', key: 'c' }).description)
            .toBe('The strike item is now Fire, on key C. It is used by: rock at (2,2), rope at (4,3), block at (5,3).');
        expect(w.actionLib.strike_1).toEqual({ item: 'Fire', primitive: 'strike', condition: 'strikes', key: 'c' });
        expect(ok(w, { op: 'setStrikeItem', x: 2, y: 2, action: 'strike_1', item: 'Fire', key: null }).description)
            .toBe('The strike item is now Fire, on key automatic. It is used by: rock at (2,2), rope at (4,3), block at (5,3).');
        for (const [x, y] of [[2, 2], [4, 3]]) { ok(w, { op: 'clearEntity', x, y }); expect(w.actionLib).toHaveProperty('strike_1'); }
        ok(w, { op: 'clearEntity', x: 5, y: 3 });
        expect(w.actionLib).toEqual({});
    });

    it('a second strike item, and one fewer, down to the one it needs (T27)', () => {
        const w = fresh();
        ok(w, struck('rock', 2, 2));
        expect(ok(w, { op: 'setStruckBy', x: 2, y: 2, action: 'strike_2', on: true, item: 'Fire', key: null }).description).toBe('');
        expect(w.obstacleLib.rock_1.struck_by).toEqual(['strike_1', 'strike_2']);
        ok(w, { op: 'setStruckBy', x: 2, y: 2, action: 'strike_1', on: false });
        expect(Object.keys(w.actionLib)).toEqual(['strike_2']);
        expect(no(w, { op: 'setStruckBy', x: 2, y: 2, action: 'strike_2', on: false })).toBe('The rock at (2,2) has no strike item that can open it.');
    });
});

describe('the refusals, by exact approved text', () => {
    const withRule = { action_lib: { s: { rule: { rule: 'And', children: ['Sword', 'Fire'].map((item_name) => ({ rule: 'Has', args: { item_name } })) }, primitive: 'strike', condition: 'strikes' } } };
    it('a wall; T20 a stance on a wall; T21 an occupied tile', () => {
        const w = fresh();
        expect(no(w, struck('rock', 0, 0))).toBe('Obstacle must be on a floor tile.');
        ok(w, struck('rock', 2, 2));
        expect(no(w, { op: 'setStance', x: 2, y: 0, dir: 'S', of: '2,2', action: 'strike_1' })).toBe('A strike stance must be on a floor tile.');
        for (const [x, y] of [[1, 1], [7, 1], [5, 1], [2, 2]]) {
            expect(no(w, struck('pole', x, y))).toBe('Tile already holds an exit, the entrance or an entity; erase it first.');
        }
    });
    it('T12 no strike item; T22 a taken key; T23 a signal\'s name', () => {
        const w = fresh();
        expect(no(w, struck('rock', 3, 2, { item: undefined }))).toBe('Choose a strike item first.');
        ok(w, struck('pole', 2, 2, { key: 'z' }));
        expect(no(w, struck('rock', 3, 2, { action: 'strike_2', item: 'Fire', key: 'Z' }))).toBe('Key Z is already used by Sword.');
        expect(no(w, struck('rock', 3, 2, { action: 'strike_2', item: 'pole_1_lit' })))
            .toBe('"pole_1_lit" is already the name of a signal in this room, so it cannot be a strike item.');
        expect(no(w, { op: 'setStrikeItem', x: 2, y: 2, action: 'strike_1', item: 'pole_1_lit', key: null })).toMatch(/already the name of a signal/);
    });
    it('T24 a strike that asks for a rule', () => {
        const w = fresh(withRule);
        ok(w, struck('rock', 3, 2, { action: 's' }));
        expect(no(w, { op: 'setStrikeItem', x: 3, y: 2, action: 's', item: 'Sword', key: null }))
            .toBe('This strike needs Fire and Sword, and this tool cannot change that.');
    });
    it('T26 a copied thing this room never had', () => {
        const w = fresh();
        expect(no(w, { op: 'setObstacle', x: 3, y: 2, id: 'rock_9' })).toBe('The obstacle you copied is not in this room, so it cannot be pasted here.');
        expect(no(w, { op: 'setBlockKind', x: 3, y: 2, kind: 'spear' })).toBe('The block you copied is not in this room, so it cannot be pasted here.');
    });
    it('T27–T29: a half-built feature is refused when the room is closed, the library untouched', () => {
        const A = { s: { item: 'Sword', primitive: 'strike', condition: 'strikes' } };
        const rock = (e) => ({ r: { id: 'r', kind: 'rock', clear_set: [], struck_by: ['s'], at: '3,1', ...e } });
        const at = { r: { obstacle: 'r' } };
        const held = (lib, entry) => {
            const sc = side(room(['#######', '#P.r..X', '#######'], at, { action_lib: lib, obstacleLib: rock(entry) }));
            return deserializeMazeWorld(sc);
        };
        const cases = [
            [held(A, { struck_by: [] }), 'The rock at (3,1) has no strike item that can open it.'],
            [held(A, { struck_by: ['gone'] }), 'The rock at (3,1) has no strike item that can open it.'],
            [held({ s: { primitive: 'strike', condition: 'strikes' } }, {}), 'The strike item used by rock at (3,1) has no item name.'],
            [held(A, { at: '1,1' }), 'The rock at (3,1) is stored under a tile it does not cover.'],
        ];
        for (const [w, text] of cases) {
            expect(strikeFeatureProblem(w)).toBe(text);
            const set = library(PAYLOAD());
            const before = JSON.stringify(set.record().library);
            expect(() => closeRoomSession(set, createEditSession(mazeEditAdapter, w), 0))
                .toThrow(`mazeSetAdapter: closing room 0 ("r0") into the library session was REFUSED — ${text}`);
            expect(JSON.stringify(set.record().library)).toBe(before);
        }
    });
    it('no committed Seedling-derived room has one', () => {
        expect(seedlingDerivedRooms().filter((pp) => strikeFeatureProblem(deserializeMazeWorld(pp)) !== null)).toEqual([]);
    });
    it('T14 placed; the other approved words not said above', () => {
        const w = fresh();
        expect(ok(w, struck('rock', 2, 2)).description).toBe('Placed a rock at (2,2), opened by Sword.');
        expect(ok(w, struck('pole', 3, 2)).description).toBe('Placed a light pole at (3,2), opened by Sword.');
        expect(ok(w, struck('rope', 4, 2)).description).toBe('Placed a rope at (4,2), opened by Sword.');
        expect(Object.keys(STRIKE_TEXTS)).toHaveLength(13);
    });
    it('a block that is there already says so; a press that changes its kind says nothing', () => {
        const w = fresh();
        ok(w, { op: 'setBlockKind', x: 3, y: 2, kind: 'walk' });
        const same = ok(w, { op: 'setBlockKind', x: 3, y: 2, kind: 'walk' });
        expect(same.description).toBe('A block is already at (3,2).');
        expect(ok(w, { op: 'setBlockKind', x: 3, y: 2, kind: 'struck_1', action: 'strike_1', item: 'Spear', key: null }).description).toBe('');
    });
});

describe('a signal or a carried name on a rock or a door', () => {
    // ⛓ design-19: the engine reads ANY record with `activates` as a rope, so on a rock or door it would export looser.
    it('no op puts `activates`, `event` or `opened_by` on a rock or a door: not a `signal` asked for, a copy, a move or a kind change', () => {
        const s = createEditSession(mazeEditAdapter, fresh());
        const add = (op) => { const r = s.apply(op); expect(r.ok, `${op.op}: ${r.description}`).toBe(true); };
        add(struck('rock', 2, 2, { signal: 'T', event: 'ev', opened_by: 'ob' }));
        add(struck('rope', 4, 2));
        add({ op: 'setStance', x: 2, y: 3, dir: 'N', of: '2,2', action: 'strike_1' });
        add({ op: 'setStruckBy', x: 2, y: 2, action: 'strike_2', on: true, item: 'Fire', key: null });
        add({ op: 'setStrikeItem', x: 2, y: 2, action: 'strike_1', item: 'Wand', key: 'x' });
        const clip = (x, y) => rectCopy(mazeEditAdapter, s.record(), { x, y, w: 1, h: 1 });
        add(rectPasteOps(mazeEditAdapter, s.record(), clip(2, 2), 3, 2));
        add(rectMoveOps(mazeEditAdapter, s.record(), clip(3, 2), { x: 3, y: 2 }, 5, 2));
        add(rectPasteOps(mazeEditAdapter, s.record(), clip(5, 1), 5, 3)); // the key door
        add({ op: 'setBlockKind', x: 3, y: 3, kind: 'struck_1', action: 'strike_1' });
        const w = s.record();
        const others = [...new Set(w.obstacles.values())].map((id) => w.obstacleLib[id]).filter((e) => e.kind !== 'rope' && e.kind !== 'pole');
        expect(others).toHaveLength(3);
        for (const e of others) for (const k of ['activates', 'event', 'opened_by']) expect(e, e.id).not.toHaveProperty(k);
    });
});

describe('copy, paste and move', () => {
    const rect = (x, y, w, h) => ({ x, y, w, h });
    const session = () => {
        const s = createEditSession(mazeEditAdapter, fresh());
        const add = (op) => { const r = s.apply(op); expect(r.ok, r.description).toBe(true); return r; };
        return { s, add };
    };
    it('a pasted rock is its own rock: striking one leaves the other, its stance moved with it', () => {
        const { s, add } = session();
        add(struck('rock', 3, 2));
        add({ op: 'setStance', x: 2, y: 2, dir: 'E', of: '3,2', action: 'strike_1' });
        const clip = rectCopy(mazeEditAdapter, s.record(), rect(3, 2, 1, 1));
        const r = s.apply(rectPasteOps(mazeEditAdapter, s.record(), clip, 3, 3));
        expect(r.ok, r.description).toBe(true);
        const w = s.record();
        expect([w.obstacles.get('3,2'), w.obstacles.get('3,3')]).toEqual(['rock_1', 'rock_2']);
        expect(w.obstacleLib.rock_2).toMatchObject({ at: '3,3', struck_from: { strike_1: ['2,3,E'] } });
        expect(w.obstacleLib.rock_1).toMatchObject({ at: '3,2', struck_from: { strike_1: ['2,2,E'] } });
    });
    it('a pasted rope of two tiles is one new rope with its own signal', () => {
        const { s, add } = session();
        add(struck('rope', 2, 2));
        add({ op: 'setStruck', x: 3, y: 2, feature: 'rope', id: 'rope_1' });
        const clip = rectCopy(mazeEditAdapter, s.record(), rect(2, 2, 2, 1));
        expect(s.apply(rectPasteOps(mazeEditAdapter, s.record(), clip, 4, 3)).ok).toBe(true);
        const w = s.record();
        expect([w.obstacles.get('4,3'), w.obstacles.get('5,3')]).toEqual(['rope_2', 'rope_2']);
        expect(w.obstacleLib.rope_2).toMatchObject({ at: '4,3', activates: 'rope_2_cut', clear_set: [['rope_2_cut']] });
    });
    it('a MOVED rope keeps its id and signal', () => {
        const { s, add } = session();
        add(struck('rope', 2, 2));
        add({ op: 'setStruck', x: 3, y: 2, feature: 'rope', id: 'rope_1' });
        const clip = rectCopy(mazeEditAdapter, s.record(), rect(2, 2, 2, 1));
        const r = s.apply(rectMoveOps(mazeEditAdapter, s.record(), clip, { x: 2, y: 2 }, 2, 3));
        expect(r.ok, r.description).toBe(true);
        const w = s.record();
        expect([...w.obstacles].filter(([, id]) => id === 'rope_1').map(([k]) => k).sort()).toEqual(['2,3', '3,3']);
        expect(w.obstacleLib.rope_1).toMatchObject({ at: '2,3', activates: 'rope_1_cut' });
        expect(w.obstacleLib).not.toHaveProperty('rope_2');
        expect(w.actionLib).toHaveProperty('strike_1');
    });
    it('a pasted block keeps its kind; a moved one too', () => {
        const { s, add } = session();
        add({ op: 'setBlockKind', x: 2, y: 2, kind: 'struck_1', action: 'strike_1', item: 'Spear', key: null });
        const clip = rectCopy(mazeEditAdapter, s.record(), rect(2, 2, 1, 1));
        expect(s.apply(rectPasteOps(mazeEditAdapter, s.record(), clip, 4, 2)).ok).toBe(true);
        expect(s.record().blocks.get('4,2')).toBe('struck_1');
        add({ op: 'clearEntity', x: 4, y: 2 });
        const r = s.apply(rectMoveOps(mazeEditAdapter, s.record(), clip, { x: 2, y: 2 }, 5, 3));
        expect(r.ok, r.description).toBe(true);
        expect(s.record().blocks.get('5,3')).toBe('struck_1');
        expect(s.record().actionLib).toHaveProperty('strike_1');
    });
    it('a copy whose every stance falls off the room is refused, never struck from any side', () => {
        const w = fresh();
        ok(w, struck('rock', 3, 2));
        ok(w, { op: 'setStance', x: 1, y: 2, dir: 'E', of: '3,2', action: 'strike_1' });
        expect(no(w, { op: 'setObstacle', x: 1, y: 2, id: 'rock_1', from: '3,2' })).toBe('A strike stance must be on a floor tile.');
    });
});

describe('a loaded rock with no tile of its own (one record over several cells)', () => {
    const shared = () => deserializeMazeWorld(side(room(['#######', '#P.r.rX', '#.....#', '#######'], { r: { obstacle: 'rk' } }, {
        action_lib: { s: { item: 'Sword', primitive: 'strike', condition: 'strikes' } },
        obstacleLib: { rk: { id: 'rk', kind: 'rock', clear_set: [], struck_by: ['s'] } },
    })));
    it('a stance splits off the selected cell; the other stays as it was, and neither is opened by striking the other', () => {
        const w = shared();
        ok(w, { op: 'setStance', x: 2, y: 1, dir: 'E', of: '3,1', action: 's' });
        expect(w.obstacles.get('3,1')).toBe('rock_1');
        expect(w.obstacles.get('5,1')).toBe('rk');
        expect(w.obstacleLib.rk).not.toHaveProperty('at');
        const there = ['E', useInput('s'), 'E', 'E', 'E'];
        expect(pos(w, there, ['Sword'])).toBe('4,1');
        expect(run(w, there, ['Sword']).broken).toEqual(['3,1']);
    });
    it('an erase of one cell keeps the record for the rest', () => {
        const w = shared();
        ok(w, { op: 'clearEntity', x: 3, y: 1 });
        expect(w.obstacleLib.rk).toEqual(shared().obstacleLib.rk);
    });
});

it('a Seedling-derived room takes none of the six ops; its editable copy takes each', () => {
    const payload = seedlingDerivedRooms().find((pp) => pp.level === 62);
    const { entry: copy } = derivedRoomCopyOf(payload, { regionId: 'level_62' });
    const derived = { entry_id: 'level_62', substrate: 'maze', payload };
    const base = deserializeMazeWorld(copy.payload);
    const free = [...Array(base.height).keys()].flatMap((y) => [...Array(base.width).keys()].map((x) => ({ x, y })))
        .filter(({ x, y }) => applyEditOp(cloneWorld(base), struck('rock', x, y)).ok).slice(0, 3);
    expect(free).toHaveLength(3);
    const [rock, stance, block] = free;
    const placed = [struck('rock', rock.x, rock.y, { action: 'strike_f4' })];
    const faced = { op: 'setStance', ...stance, dir: 'N', of: `${rock.x},${rock.y}`, action: 'strike_f4' };
    const cases = {
        setStruck: placed,
        setStance: [...placed, faced],
        clearStance: [...placed, faced, { ...faced, op: 'clearStance' }],
        setStrikeItem: [...placed, { op: 'setStrikeItem', x: rock.x, y: rock.y, action: 'strike_f4', item: 'New Item', key: null }],
        setBlockKind: [{ op: 'setBlockKind', ...block, kind: 'struck_f4', action: 'strike_f4', item: 'Sword', key: null }],
        setStruckBy: [...placed, { op: 'setStruckBy', x: rock.x, y: rock.y, action: 'strike_f5', item: 'Spear', key: null, on: true }],
    };
    expect(Object.keys(cases).sort()).toEqual([...STRIKE_OPS].sort());
    const close = (entry, ops) => {
        const set = createSetSession(createMazeSetAdapter(), setRecord({ schema_version: 1, library_id: 't', name: 't', entries: [structuredClone(entry)] }));
        const session = createEditSession(mazeEditAdapter, deserializeMazeWorld(structuredClone(entry.payload)));
        for (const op of ops) { const r = session.apply(op); expect(r.ok, `${JSON.stringify(op)} ${r.description}`).toBe(true); }
        closeRoomSession(set, session, 0);
        return JSON.stringify(set.record().library.entries[0].payload);
    };
    for (const [name, ops] of Object.entries(cases)) {
        expect(() => close(derived, ops), name).toThrow(viewOnlySentence(derived, 0));
        expect(close(copy, ops), name).not.toBe(JSON.stringify(copy.payload));
    }
});

it('every key the ops write is one the edit half declares for that feature', () => {
    const w = fresh();
    for (const op of [struck('rock', 2, 2), struck('pole', 3, 2, { key: 'z' }), struck('rope', 4, 2), { op: 'setStance', x: 2, y: 3, dir: 'N', of: '2,2', action: 'strike_1' },
        { op: 'setStance', x: 3, y: 3, dir: 'N', of: '3,2', action: 'strike_1' }, { op: 'setBlockKind', x: 5, y: 3, kind: 'struck_1', action: 'strike_1' }]) ok(w, op);
    const pp = serializeMazeLevel(w);
    const declared = (id, lib) => [...MAZE_FEATURE_REALISATIONS[id].fields, ...MAZE_BASE_PAYLOAD_FIELDS.records].filter((f) => f.lib === lib).flatMap((f) => f.keys);
    const undeclared = (id, lib, records) => records.flatMap((r) => Object.keys(r)).filter((k) => !declared(id, lib).includes(k));
    for (const [id, rec] of [['breakable_rock', 'rock_1'], ['light_pole', 'pole_1'], ['rope', 'rope_1']]) expect(undeclared(id, 'obstacleLib', [pp.obstacleLib[rec]]), id).toEqual([]);
    expect(undeclared('strike_action', 'action_lib', Object.values(pp.action_lib))).toEqual([]);
    expect(undeclared('block_kind', 'block_lib', Object.values(pp.block_lib))).toEqual([]);
    for (const k of ['struck_from', 'side']) expect(pp.obstacleLib.rope_1).not.toHaveProperty(k);
});

it('cloneWorld shares the libraries, which is why the ops above replace them', () => {
    const w = fresh();
    expect(cloneWorld(w).obstacleLib).toBe(w.obstacleLib);
});
