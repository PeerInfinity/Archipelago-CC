/**
 * ⛓⛓ F5 lab-maze-mechanisms — buttons, signal doors and one-sided locks (`mazeMechanisms`): each is authored, saved, loaded again
 * and played by the ENGINE; each refusal by its exact approved text (⚖ the maintainer 51dff996-aeb7-48ca-a7ac-0705973cb38f,
 * 2026-12-17; and 1f216e17: Q1 resets on each visit, Q2 Erase takes the thing's own data).
 */
import { describe, expect, it } from 'vitest';

import { EDIT_OPS, applyEditOp } from './mazeRoomEditor.js';
import { createState, deserializeMazeWorld, step } from './mazeRoomEngine.js';
import { cloneWorld, serializeMazeLevel } from './procgenMaze.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { createEditSession, rectCopy, rectMoveOps, rectPasteOps } from '../procgenCore/editCore.js';
import { createMazeSetAdapter, createSetSession, setRecord, closeRoomSession } from './mazeSetAdapter.js';
import { mazeCloseRefusalText } from './mazeCloseRefusal.js';
import { MECHANISM_OPS, brushObstacles, mechanismProblems, signalSources } from './mazeMechanisms.js';
import { linkGroups } from './mazeLinks.js';
import { strikeLinesAfter } from './mazeLabStrikeTools.js';
import { room } from './mazeDerivationStatus.fixture.js';
import { seedlingDerivedRooms } from './mazeFeatureCensus.testkit.js';
import { MAZE_BASE_PAYLOAD_FIELDS, MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';

/** 9×5: entrance (1,1), edge exit (8,1), free floor on rows 1 to 3. */
const PAYLOAD = (extra = {}, rows = ['#########', '#P......X', '#.......#', '#.......#', '#########'], legend = {}) => {
    const sc = room(rows, legend, extra);
    for (const e of sc.exits) Object.assign(e, { side: 'E', exitName: null, targetRegion: null, targetExitId: null, isTeleporter: false });
    return sc;
};
const fresh = (extra, rows, legend) => deserializeMazeWorld(PAYLOAD(extra, rows, legend));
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
const library = (payload) => createSetSession(createMazeSetAdapter(), setRecord({
    schema_version: 1, library_id: 't', name: 't', entries: [{ entry_id: 'r0', substrate: 'maze', payload }],
}));
/** The room through the library: written by the capture, read back as JSON. */
function saved(world, opened = PAYLOAD()) {
    const set = library(opened);
    closeRoomSession(set, createEditSession(mazeEditAdapter, world), 0);
    return JSON.parse(JSON.stringify(set.record().library.entries[0].payload));
}
const run = (world, inputs, inv = []) => inputs.reduce((s, i) => step(world, s, i, new Set(inv)) ?? s, createState(world));
const pos = (world, inputs, inv) => { const { x, y } = run(world, inputs, inv).player_pos; return `${x},${y}`; };

const button = (x, y, more = {}) => ({ op: 'setMechButton', x, y, latch: false, signal: null, ...more });
const lock = (x, y, more = {}) => ({ op: 'setSidedLock', x, y, side: 'W', item: 'Shield', ...more });
const door = (x, y, signal) => ({ op: 'setSignalDoor', x, y, signal });
const gatesOf = (w) => [...(w.entryGates ?? [])].sort();

describe('author, save, load again, play', () => {
    it('the ops are the editor\'s', () => {
        for (const op of MECHANISM_OPS) expect(EDIT_OPS).toContain(op);
    });

    it('a held button opens its door only while the player stands on it; a latching one until the visit ends', () => {
        const w = fresh();
        expect(ok(w, button(2, 1)).description).toBe('Placed a button at (2,1). It sends its signal while the player or a block is on it.');
        expect(ok(w, door(4, 1, 'button_1_held')).description).toBe('Placed a door at (4,1), opened by button at (2,1).');
        const held = saved(w);
        expect(held.buttonLib).toEqual({ button_1: { kind: 'button', holds: 'button_1_held' } });
        expect(held.obstacleLib.door_1).toEqual({ id: 'door_1', name: 'door', color: '#b07f3f', kind: 'door', clear_set: [['button_1_held']] });
        expect(pos(deserializeMazeWorld(held), ['E', 'E', 'E'])).toBe('3,1');

        expect(ok(w, button(2, 1, { id: 'button_1', latch: true })).description)
            .toBe('Placed a button at (2,1). Once pressed, it stays down until the player leaves the room.');
        const latched = saved(w);
        expect(latched.buttonLib).toEqual({ button_1: { kind: 'button', holds: 'button_1_held', latch: {} } });
        const back = deserializeMazeWorld(latched);
        expect(bytes(back)).toBe(bytes(w));
        expect(pos(back, ['E', 'E', 'E', 'E'])).toBe('5,1');
        expect(pos(back, ['S', 'E', 'E', 'N', 'E'])).toBe('3,1'); // round the button: never pressed
    });

    it.each([['N', 4, 1, 'S'], ['S', 4, 3, 'N'], ['W', 3, 2, 'E'], ['E', 5, 2, 'W']])(
        'a lock opens with its item from the %s side only, and then from every side', (side, sx, sy, into) => {
            const w = fresh();
            expect(ok(w, lock(4, 2, { side })).description)
                .toBe(`Placed a one-sided lock at (4,2). It opens with Shield from the ${side} side, and stays open until the player leaves the room.`);
            const pp = saved(w);
            expect(pp.obstacleLib.lock_1).toEqual({
                id: 'lock_1', name: 'one-sided lock', color: '#b06eb8', clear_set_type: 'rule',
                clear_rule: { rule: 'Has', args: { item_name: 'Shield' } }, events: [{ name: 'lock_1_open', probe: side, local: true }],
            });
            expect(pp.obstacleLib.lock_1_side).toEqual({
                id: 'lock_1_side', name: 'one-sided lock', color: '#b06eb8', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'lock_1_open' } },
            });
            expect(pp.entry_gates.map((g) => g.dir).sort()).toEqual(['E', 'N', 'S', 'W'].filter((d) => d !== into));
            const from = { N: [4, 1], S: [4, 3], W: [3, 2], E: [5, 2] };
            const enters = { N: 'S', S: 'N', W: 'E', E: 'W' };
            const at = (s, inputs, inv) => {
                const q = { ...pp, entrance: { x: from[s][0], y: from[s][1] } };
                return pos(deserializeMazeWorld(q), inputs, inv);
            };
            expect([sx, sy]).toEqual(from[side]);
            for (const s of Object.keys(from)) {
                expect(at(s, [enters[s]], ['Shield']), s).toBe(s === side ? '4,2' : from[s].join(','));
                expect(at(s, [enters[s]], []), s).toBe(from[s].join(','));
            }
            // through it and back from the far side
            expect(at(side, [into, into, enters[{ N: 'S', S: 'N', W: 'E', E: 'W' }[side]]], ['Shield'])).toBe('4,2');
        },
    );

    it('a lock opens a door that listens to it', () => {
        const w = fresh();
        ok(w, lock(4, 2, { side: 'W' }));
        expect(ok(w, door(4, 1, 'lock_1_open')).description).toBe('Placed a door at (4,1), opened by one-sided lock at (4,2).');
        const back = deserializeMazeWorld(saved(w));
        expect(pos(back, ['E', 'E', 'E'], ['Shield'])).toBe('3,1');
        expect(pos(back, ['S', 'E', 'E', 'N', 'E'], ['Shield'])).toBe('4,1');
    });

    it('no record carries an event name of the game\'s: both reset on each visit (⚖ 1f216e17 Q1)', () => {
        const w = fresh();
        ok(w, button(2, 2, { latch: true }));
        ok(w, lock(4, 2));
        const pp = saved(w);
        expect(pp.buttonLib.button_1.latch).toEqual({});
        expect(Object.values(pp.obstacleLib).flatMap((e) => e.events ?? []).every((e) => e.local === true)).toBe(true);
    });

    it('every key written is one the edit halves or the base fields declare', () => {
        const w = fresh();
        ok(w, button(2, 1, { latch: true }));
        ok(w, button(2, 2));
        ok(w, door(6, 1, 'button_1_held'));
        ok(w, lock(4, 2));
        const pp = saved(w);
        const declared = { buttonLib: new Set(), obstacleLib: new Set() };
        for (const c of [...MAZE_BASE_PAYLOAD_FIELDS.records, ...Object.values(MAZE_FEATURE_REALISATIONS).flatMap((h) => h.fields)]) {
            if (c.lib in declared) for (const k of c.keys) declared[c.lib].add(k);
        }
        for (const lib of Object.keys(declared)) {
            for (const [id, e] of Object.entries(pp[lib])) for (const k of Object.keys(e)) expect(declared[lib].has(k), `${lib}.${id}.${k}`).toBe(true);
        }
    });
});

describe('refusals, by their exact text, and nothing written', () => {
    it('M19 to M23, a taken tile, a wall', () => {
        const w = fresh({ itemLib: { Shield: { id: 'Shield', name: 'Shield' } } });
        expect(no(w, door(4, 1, 'x'))).toBe('There is nothing in this room to listen to yet. Place a button or a one-sided lock first.');
        expect(no(w, lock(4, 2, { item: null }))).toBe('Choose the item that opens the lock first.');
        expect(no(w, lock(4, 1, { side: 'N' }))).toBe('The player cannot stand on the N side of this lock: that tile is a wall.');
        ok(w, button(2, 1));
        expect(no(w, lock(4, 2, { item: 'button_1_held' }))).toBe('"button_1_held" is already the name of a signal in this room, so it cannot open a lock.');
        ok(w, lock(4, 2));
        expect(no(w, lock(6, 2, { item: 'lock_1_open' }))).toBe('"lock_1_open" is already the name of a signal in this room, so it cannot open a lock.');
        for (const op of [button(4, 2), door(4, 2, 'button_1_held'), lock(4, 2), button(2, 1), lock(2, 1), door(1, 1, 'button_1_held')]) no(w, op);
        expect(no(w, button(0, 0))).toBe('A button must be on a floor tile.');
    });

    it('M22: a button a pulser listens to cannot be made to stay down, nor join that signal', () => {
        const w = fresh();
        ok(w, button(2, 1));
        w.pulsers = [{ x: 4, y: 0, token: 'button_1_held', reach: [{ x: 4, y: 1 }] }];
        const said = 'A pulser cannot listen to a button that stays down.';
        expect(no(w, button(2, 1, { id: 'button_1', latch: true }))).toBe(said);
        expect(no(w, button(3, 3, { latch: true, signal: 'button_1_held' }))).toBe(said);
        ok(w, button(3, 3, { signal: 'button_1_held' }));
    });

    it('M35: a lab-made lock\'s own entry gates are changed only by erasing the lock', () => {
        const w = fresh();
        ok(w, lock(4, 2));
        const said = 'This entry gate belongs to the one-sided lock at (4,2). Erase the lock first.';
        expect(no(w, { op: 'setEntryGate', x: 4, y: 2, dir: 'N', gate: null })).toBe(said);
        expect(no(w, { op: 'clearEntryGate', x: 4, y: 2, dir: 'N' })).toBe(said);
        ok(w, { op: 'setEntryGate', x: 4, y: 2, dir: 'E', gate: null }); // the side it opens from has none of its own
    });

    it('a button that stays down and an obstacle cannot share a tile (the engine would not load the room)', () => {
        const w = fresh();
        ok(w, button(2, 2, { latch: true }));
        no(w, { op: 'setObstacle', x: 2, y: 2, id: 'door_red' });
        deserializeMazeWorld(saved(w));
    });
});

describe('erase takes the thing\'s own data (⚖ 1f216e17 Q2)', () => {
    it('a room with all three, erased, is the room it was', () => {
        const w = fresh();
        const before = bytes(w);
        ok(w, button(2, 1, { latch: true }));
        ok(w, door(6, 1, 'button_1_held'));
        ok(w, lock(4, 2));
        for (const [x, y] of [[4, 2], [6, 1], [2, 1]]) ok(w, { op: 'clearEntity', x, y });
        expect(bytes(w)).toBe(before);
    });

    it('a lock takes its gates and both records, and leaves another gate on its tile', () => {
        const w = fresh();
        ok(w, lock(4, 2));
        ok(w, { op: 'setEntryGate', x: 4, y: 2, dir: 'E', gate: null });
        ok(w, { op: 'clearEntity', x: 4, y: 2 });
        expect(gatesOf(w)).toEqual([['4,2,E', null]]);
        expect(Object.keys(w.obstacleLib).filter((id) => /^lock/.test(id))).toEqual([]);
    });

    it('what waited for an erased button stays, and is named', () => {
        const w = fresh();
        ok(w, button(2, 1));
        ok(w, door(4, 1, 'button_1_held'));
        const before = cloneWorld(w);
        const op = { op: 'clearEntity', x: 2, y: 1 };
        ok(w, op);
        expect(w.obstacles.get('4,1')).toBe('door_1');
        expect(strikeLinesAfter(before, w, op).join(' ')).toContain('door at (4,1)');
    });

    it('erasing the older tool\'s button leaves its records, as before', () => {
        const w = fresh();
        ok(w, { op: 'setButton', x: 2, y: 1, index: 0 });
        const lib = JSON.stringify(w.buttonLib);
        ok(w, { op: 'clearEntity', x: 2, y: 1 });
        expect(JSON.stringify(w.buttonLib)).toBe(lib);
    });
});

describe('copy on write, undo, replay', () => {
    it('no op writes into a library or gate map it shares with a clone', () => {
        const w = fresh();
        ok(w, button(2, 1));
        ok(w, lock(4, 2));
        const twin = cloneWorld(w);
        const before = bytes(twin);
        for (const op of [button(3, 1), button(2, 1, { id: 'button_1', latch: true }), door(6, 1, 'button_1_held'), lock(6, 3), { op: 'clearEntity', x: 4, y: 2 }, { op: 'clearEntity', x: 2, y: 1 }]) {
            ok(w, op);
            expect(bytes(twin), op.op).toBe(before);
        }
    });

    it('undo gives back the bytes, and the recorded ops replay to the same room', () => {
        const session = createEditSession(mazeEditAdapter, fresh());
        const start = bytes(session.record());
        const ops = [button(2, 1), door(6, 1, 'button_1_held'), button(2, 1, { id: 'button_1', latch: true }), lock(4, 2), { op: 'clearEntity', x: 4, y: 2 }, lock(4, 2, { side: 'E' })];
        const states = [start];
        for (const op of ops) { expect(session.apply(op).ok).toBe(true); states.push(bytes(session.record())); }
        const replayed = fresh();
        for (const op of session.ops()) ok(replayed, op);
        expect(bytes(replayed)).toBe(states.at(-1));
        for (let i = states.length - 2; i >= 0; i -= 1) { session.undo(); expect(bytes(session.record())).toBe(states[i]); }
    });

    it('a record two tiles share is split before one of them changes', () => {
        const w = fresh({ buttons: [{ x: 2, y: 1, id: 'b' }, { x: 2, y: 3, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sig', latch: { event: 'Ev' } } } });
        const op = ok(w, button(2, 1, { id: 'b' })).op;
        expect(w.buttonLib.b).toEqual({ kind: 'button', holds: 'sig', latch: { event: 'Ev' } });
        expect(w.buttonLib[w.buttons.get('2,1')]).toEqual({ kind: 'button', holds: 'sig' });
        const again = fresh({ buttons: [{ x: 2, y: 1, id: 'b' }, { x: 2, y: 3, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sig', latch: { event: 'Ev' } } } });
        ok(again, op);
        expect(bytes(again)).toBe(bytes(w));
    });
});

describe('copy, paste, move', () => {
    const rect = (x, y, w = 1, h = 1) => ({ x, y, w, h });
    const pasteAt = (w, from, x, y) => {
        const session = createEditSession(mazeEditAdapter, w);
        const r = session.apply(rectPasteOps(mazeEditAdapter, session.record(), rectCopy(mazeEditAdapter, session.record(), from), x, y));
        expect(r.ok, r.description).toBe(true);
        return session.record();
    };

    it('a pasted lock is a lock of its own: it opens by itself, from its side only', () => {
        const w = fresh();
        ok(w, lock(4, 2));
        const out = pasteAt(w, rect(4, 2), 6, 2);
        expect(out.obstacles.get('6,2')).toBe('lock_2');
        expect(out.obstacleLib.lock_2.events).toEqual([{ name: 'lock_2_open', probe: 'W', local: true }]);
        expect(mechanismProblems(out)).toEqual([]);
        const back = deserializeMazeWorld(saved(out));
        expect(pos(back, ['S', 'E', 'E', 'E', 'E', 'E'], ['Shield'])).toBe('6,2');
        // the first lock opened does not open the second from behind
        expect(pos(back, ['S', 'E', 'E', 'N', 'E', 'E', 'E', 'E', 'S', 'W'], ['Shield'])).toBe('7,2');
    });

    it('a pasted button has a signal of its own', () => {
        const w = fresh();
        ok(w, button(2, 1, { latch: true }));
        const out = pasteAt(w, rect(2, 1), 3, 3);
        expect(out.buttonLib[out.buttons.get('3,3')]).toEqual({ kind: 'button', holds: 'button_2_held', latch: {} });
        expect(out.buttonLib.button_1.holds).toBe('button_1_held');
    });

    it('a moved lock and button keep their own records', () => {
        const w = fresh();
        ok(w, button(3, 2, { latch: true }));
        ok(w, lock(4, 2));
        const session = createEditSession(mazeEditAdapter, w);
        const from = rect(3, 2, 2, 1);
        const r = session.apply(rectMoveOps(mazeEditAdapter, session.record(), rectCopy(mazeEditAdapter, session.record(), from), { x: 3, y: 2 }, 5, 3));
        expect(r.ok, r.description).toBe(true);
        const out = session.record();
        expect([out.buttons.get('5,3'), out.obstacles.get('6,3')]).toEqual(['button_1', 'lock_1']);
        expect(gatesOf(out).map(([k]) => k)).toEqual(['6,3,N', '6,3,S', '6,3,W']);
        expect(mechanismProblems(out)).toEqual([]);
        expect(Object.keys(out.obstacleLib).filter((id) => /^lock/.test(id)).sort()).toEqual(['lock_1', 'lock_1_side']);
    });

    it('a copy of a loaded lock keeps the game\'s event and comes with its gates', () => {
        const w = fresh({
            obstacleLib: {
                L: { id: 'L', name: 'L', color: '#fff', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Shield' } }, events: [{ name: 'Lock opened', side: 'near', probe: 'W' }] },
                G: { id: 'G', name: 'G', color: '#fff', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Lock opened' } } },
            },
            obstacles: [{ x: 4, y: 2, id: 'L' }], entry_gates: ['N', 'S', 'W'].map((dir) => ({ x: 4, y: 2, dir, gate: 'G' })),
        });
        const out = pasteAt(w, rect(4, 2), 6, 2);
        expect(out.obstacles.get('6,2')).toBe('L');
        expect(gatesOf(out).filter(([k]) => k.startsWith('6,2'))).toEqual([['6,2,N', 'G'], ['6,2,S', 'G'], ['6,2,W', 'G']]);
    });
});

describe('the check a save runs (M37)', () => {
    const HALF = { buttonLib: { b: { kind: 'button' } }, buttons: [{ x: 2, y: 2, id: 'b' }] };
    const said = (thing, x, y) => `The ${thing} at (${x},${y}) is incomplete, so this room cannot be saved. Erase it and place it again.`;

    it('names each half-built thing', () => {
        const w = fresh();
        ok(w, button(2, 1));
        ok(w, door(6, 1, 'button_1_held'));
        ok(w, lock(4, 2));
        expect(mechanismProblems(w)).toEqual([]);
        const broken = cloneWorld(w);
        broken.buttonLib = { button_1: { kind: 'button', holds: '' } };
        broken.obstacleLib = { ...w.obstacleLib, door_1: { ...w.obstacleLib.door_1, clear_set: [[]] } };
        broken.entryGates = new Map([...w.entryGates].slice(1));
        expect(mechanismProblems(broken).sort()).toEqual([said('button', 2, 1), said('door', 6, 1), said('one-sided lock', 4, 2)].sort());
    });

    it('an old problem never blocks a save; a second, new one does, and by its own name', () => {
        const opened = PAYLOAD(HALF);
        const w = deserializeMazeWorld(opened);
        expect(mechanismProblems(w)).toEqual([said('button', 2, 2)]);
        ok(w, { op: 'setTile', x: 6, y: 3, tile: 'wall' });
        saved(w, opened);
        ok(w, lock(4, 2));
        w.entryGates = new Map([...w.entryGates].slice(1));
        const set = library(opened);
        expect(() => closeRoomSession(set, createEditSession(mazeEditAdapter, w), 0)).toThrow(said('one-sided lock', 4, 2));
        expect(mazeCloseRefusalText(new Error('x'), { record: set.record(), room: 0, world: w })).toContain(said('one-sided lock', 4, 2));
    });

    it('no committed Seedling room has a problem', () => {
        const bad = seedlingDerivedRooms().flatMap((pp) => mechanismProblems(deserializeMazeWorld(pp)));
        expect(bad).toEqual([]);
    });
});

describe('what the rest of the lab reads', () => {
    it('M36: a wall on the tile a lock opens from is named, by whatever op made it', () => {
        const w = fresh();
        ok(w, lock(4, 2));
        const before = cloneWorld(w);
        const op = { op: 'setTile', x: 3, y: 2, tile: 'wall' };
        ok(w, op);
        expect(strikeLinesAfter(before, w, op)).toEqual(['⚠ The one-sided lock at (4,2) can no longer be opened: the tile it opens from is now a wall.']);
    });

    it('the Obstacle brush offers no lab-made lock or its gate, and everything else', () => {
        const w = fresh();
        const all = Object.keys(w.obstacleLib);
        ok(w, button(2, 1));
        ok(w, door(6, 1, 'button_1_held'));
        ok(w, lock(4, 2));
        expect(Object.keys(brushObstacles(w.obstacleLib)).sort()).toEqual([...all, 'door_1'].sort());
    });

    it('the link wires: a lock is a sender only when something waits for it', () => {
        const w = fresh();
        ok(w, lock(4, 2));
        expect(JSON.stringify(linkGroups(w))).not.toContain('"lock"');
        ok(w, door(6, 1, 'lock_1_open'));
        const group = linkGroups(w).find((g) => g.token === 'lock_1_open');
        expect(group.pressers.map((p) => [p.kind, p.x, p.y])).toEqual([['lock', 4, 2]]);
        expect(signalSources(w).map((s) => s.name)).toEqual(['one-sided lock at (4,2)']);
    });

    it('the older button skips an index whose signal is a name here already', () => {
        const w = fresh({ itemLib: { sw_A0: { id: 'sw_A0', name: 'sw_A0' } }, items: [{ x: 3, y: 3, id: 'sw_A0' }] });
        const r = ok(w, { op: 'setButton', x: 2, y: 1 });
        expect(r.op.index).toBe(1);
    });
});
