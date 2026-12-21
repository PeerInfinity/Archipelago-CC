/**
 * ⛓⛓ F5 lab-maze-mechanisms — arrow traps and pulsers (`mazeMechanisms`, `mazeLabMechanismTools`): each is placed with its TOOL, saved,
 * loaded again and played by the ENGINE; each refusal by its exact approved text (⚖ the maintainer
 * 51dff996-aeb7-48ca-a7ac-0705973cb38f, 2026-12-17, and 4efacdbf-609e-43ef-94df-20d97875b4dd, 2026-12-19; Erase takes the thing's own data: 1f216e17 Q2).
 */
import { describe, expect, it } from 'vitest';

import { createEditSession, rectCopy, rectMoveOps, rectPasteOps } from '../procgenCore/editCore.js';
import { room } from './mazeDerivationStatus.fixture.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { MAZE_BASE_PAYLOAD_FIELDS, MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';
import { seedlingDerivedRooms } from './mazeFeatureCensus.testkit.js';
import { createLabMechanismTool, doorSourceChoices, pulserSourceChoices } from './mazeLabMechanismTools.js';
import { signalChoices, strikeLinesAfter } from './mazeLabStrikeTools.js';
import { laneFrom, mechanismProblems } from './mazeMechanisms.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { createState, deserializeMazeWorld, step } from './mazeRoomEngine.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession, setRecord } from './mazeSetAdapter.js';
import { cloneWorld, serializeMazeLevel } from './procgenMaze.js';

/** 9×5: entrance (1,1), edge exit (8,1), free floor on rows 1 to 3. */
const ROWS = ['#########', '#P......X', '#.......#', '#.......#', '#########'];
const PAYLOAD = (extra = {}, rows = ROWS) => {
    const sc = room(rows, {}, extra);
    for (const e of sc.exits) Object.assign(e, { side: 'E', exitName: null, targetRegion: null, targetExitId: null, isTeleporter: false });
    return sc;
};
const fresh = (extra, rows) => deserializeMazeWorld(PAYLOAD(extra, rows));
const bytes = (w) => JSON.stringify(serializeMazeLevel(w));
const reload = (w) => deserializeMazeWorld(JSON.parse(bytes(w)));
const ok = (w, op) => { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); return r; };
const no = (w, op) => {
    const before = bytes(w);
    const r = applyEditOp(w, op);
    expect(r.ok, r.description).toBe(false);
    expect(bytes(w)).toBe(before);
    return r.description;
};
const armed = (kind, more = {}) => { const t = createLabMechanismTool(); t.arm(kind); return Object.assign(t, more); };
const click = (w, t, x, y) => ok(w, t.opAt(w, x, y));
/** The room through the library: written by the lab's own capture, read back as JSON. */
function saved(world, opened = PAYLOAD()) {
    const set = createSetSession(createMazeSetAdapter(), setRecord({ schema_version: 1, library_id: 't', name: 't', entries: [{ entry_id: 'r0', substrate: 'maze', payload: opened }] }));
    closeRoomSession(set, createEditSession(mazeEditAdapter, world), 0);
    return JSON.parse(JSON.stringify(set.record().library.entries[0].payload));
}
const pos = (world, inputs, inv = []) => {
    const { x, y } = inputs.reduce((s, i) => step(world, s, i, new Set(inv)) ?? s, createState(world)).player_pos;
    return `${x},${y}`;
};
const button = (x, y, more = {}) => ({ op: 'setMechButton', x, y, latch: false, signal: null, ...more });
const rope = (x, y, signal = null) => ({ op: 'setStruck', x, y, feature: 'rope', action: 'strike_1', item: 'Sword', key: null, ...(signal ? { signal } : {}) });
const erase = (x, y) => ({ op: 'clearEntity', x, y });
const tiles = (x0, x1, y) => Array.from({ length: x1 - x0 + 1 }, (_, i) => `${x0 + i},${y}`);
const LATCHED = 'A pulser cannot listen to a button that stays down.';
const TAKEN = 'Tile already holds an exit, the entrance or an entity; erase it first.';
const NOTHING = 'There is nothing in this room to listen to yet. Place a button or a one-sided lock first.';
const ROPE = 'A pulser cannot listen to a rope or a light pole.';
const PLACE = 'A pulser must be on a wall tile, and can only reach open tiles.';

/** A room with a held button at (2,1), and what `kind` places on it at (x, y). */
function withThing(kind, x, y, more = {}, rows = ROWS) {
    const w = fresh({}, rows);
    ok(w, button(2, 1));
    const t = armed(kind, more);
    const r = click(w, t, x, y);
    return { w, t, r };
}

describe('author, save, load again, play', () => {
    it('a trap in a wall fires along its row while the button is down; the saved room plays the same', () => {
        // the button is on the way, so the trap shuts (3,1) only while the player still stands on (2,1)
        const { w, r } = withThing('mechTrap', 3, 0, { facing: 'S' });
        expect(r.description).toBe('Placed an arrow trap at (3,0). It fires while the signal from button at (2,1) is on.');
        const pp = saved(w);
        expect(pp.traps).toEqual([{ x: 3, y: 0, id: 'trap_1', label: 'trap_1', lane: [{ x: 3, y: 1 }, { x: 3, y: 2 }, { x: 3, y: 3 }] }]);
        expect(pp.trapLib).toEqual({ trap_1: { kind: 'arrow_trap', name: 'arrow trap', active: 'button_1_held', fires: 'while_active' } });
        const back = deserializeMazeWorld(pp);
        expect(bytes(back)).toBe(bytes(w));
        expect(pos(back, ['E', 'E'])).toBe('3,1'); // stepping off the button stops the arrows
        ok(w, { op: 'setBlock', x: 2, y: 2 });
        ok(w, button(2, 3, { signal: 'button_1_held' }));
        expect(pos(reload(w), ['E', 'S', 'E'])).toBe('2,2'); // a block holds the second button down: the lane stays shut
    });

    it('a trap that fires unless the signal is on', () => {
        const { w, r } = withThing('mechTrap', 5, 0, { facing: 'S', fires: 'unless_active' });
        expect(r.description).toBe('Placed an arrow trap at (5,0). It fires unless the signal from button at (2,1) is on.');
        expect(pos(reload(w), ['E', 'E', 'E', 'E'])).toBe('4,1');
    });

    it('a pulser shuts its reach while the button is down, and pushes a pulsed block', () => {
        const { w, r } = withThing('mechPulser', 3, 0);
        expect(r.description).toBe('Placed a pulser at (3,0). It pulses while the signal from button at (2,1) is on.');
        const pp = saved(w);
        expect(pp.pulsers).toEqual([{ x: 3, y: 0, token: 'button_1_held', reach: [{ x: 3, y: 1 }] }]);
        expect(bytes(deserializeMazeWorld(pp))).toBe(bytes(w));
        ok(w, { op: 'setBlock', x: 2, y: 2 });
        ok(w, button(2, 3, { signal: 'button_1_held' }));
        expect(pos(reload(w), ['E', 'S', 'N', 'E'])).toBe('2,1');
        expect(pos(reload(w), ['E', 'S', 'E'])).toBe('3,2');
    });

    it('every key written is one the edit halves or the base fields declare', () => {
        const { w } = withThing('mechTrap', 3, 0, { facing: 'S' });
        click(w, armed('mechPulser'), 5, 0);
        const pp = saved(w);
        const declared = { traps: new Set(), trapLib: new Set(), pulsers: new Set() };
        for (const c of [...MAZE_BASE_PAYLOAD_FIELDS.records, ...Object.values(MAZE_FEATURE_REALISATIONS).flatMap((h) => h.fields)]) {
            for (const k of c.keys) declared[c.lib ?? c.field]?.add(k);
        }
        for (const e of pp.traps) for (const k of Object.keys(e)) expect(declared.traps.has(k), k).toBe(true);
        for (const e of Object.values(pp.trapLib)) for (const k of Object.keys(e)) expect(declared.trapLib.has(k), k).toBe(true);
        for (const e of pp.pulsers) for (const k of Object.keys(e)) expect(declared.pulsers.has(k), k).toBe(true);
    });
});

describe('lanes and reach', () => {
    it('a lane runs to the first wall, from the trap\'s own tile when that is open', () => {
        const w = fresh({}, ['#########', '#P......X', '#...#...#', '#.......#', '#########']);
        expect(laneFrom(w, 0, 2, 'E')).toEqual(tiles(1, 3, 2));
        expect(laneFrom(w, 1, 2, 'E')).toEqual(tiles(1, 3, 2));
        expect(laneFrom(w, 4, 2, 'E')).toEqual(tiles(5, 7, 2));
        expect(laneFrom(w, 0, 3, 'E')).toEqual(tiles(1, 7, 3));
        expect(laneFrom(w, 0, 1, 'E')).toEqual(tiles(1, 8, 1)); // an exit is open
        expect(laneFrom(w, 0, 2, 'W')).toEqual([]);
    });

    it('a pulser reaches the open tiles beside it, no diagonal, no wall', () => {
        const { w } = withThing('mechPulser', 4, 2, {}, ['#########', '#P......X', '#..##...#', '#.......#', '#########']);
        expect([...w.pulsers[0].reach].sort()).toEqual(['4,1', '4,3', '5,2']);
    });

    it('with the trap selected, an open tile joins its lane or leaves it, the trap\'s own too (M17)', () => {
        const { w, t } = withThing('mechTrap', 3, 2, { facing: 'E' });
        expect(click(w, t, 3, 2).description).toBe('');
        expect(t.selectedIn(w)).toEqual({ x: 3, y: 2, id: 'trap_1', signal: 'button_1_held', fires: 'while_active', lane: tiles(3, 7, 2), side: 'E' });
        expect(click(w, t, 2, 2).description).toBe('The arrow trap now covers (2,2).');
        expect(click(w, t, 5, 2).description).toBe('The arrow trap no longer covers (5,2).');
        expect(click(w, t, 3, 2).description).toBe('The arrow trap no longer covers (3,2).');
        expect([...w.traps[0].lane].sort()).toEqual(['2,2', '4,2', '6,2', '7,2']);
        expect(w.trapLanes.has('5,2')).toBe(false);
        expect(reload(w).trapLanes).toEqual(w.trapLanes);
        expect(t.selectedIn(w).side).toBeNull();
        ok(w, t.changeOp(w, { side: 'S' }));
        expect(w.traps[0].lane).toEqual(['3,2', '3,3']);
    });

    it('with the pulser selected, the same for its reach', () => {
        const { w, t } = withThing('mechPulser', 3, 0);
        click(w, t, 3, 0);
        expect(click(w, t, 4, 1).description).toBe('The pulser now covers (4,1).');
        expect(click(w, t, 3, 1).description).toBe('The pulser no longer covers (3,1).');
        expect(w.pulsers).toEqual([{ x: 3, y: 0, token: 'button_1_held', reach: ['4,1'] }]);
    });

    it('a wall click with one selected places another; a click on another one selects that', () => {
        const { w, t } = withThing('mechTrap', 3, 0, { facing: 'S' });
        click(w, t, 3, 0);
        click(w, t, 5, 0);
        expect(w.traps.map((q) => q.id)).toEqual(['trap_1', 'trap_2']);
        click(w, t, 5, 0);
        expect(t.selectedIn(w).id).toBe('trap_2');
        click(w, t, 3, 0);
        expect(t.selectedIn(w).id).toBe('trap_1');
    });

    it('a tile under a placed tile kind can join a lane', () => {
        const { w, t } = withThing('mechTrap', 3, 0, { facing: 'S' });
        w.tileKinds = new Map([['5,3', 'fixture:object/lantern']]);
        click(w, t, 3, 0);
        expect(click(w, t, 5, 3).description).toBe('The arrow trap now covers (5,3).');
    });
});

describe('the form changes the selected thing', () => {
    it('a trap: when it fires, what it listens to; the same change again changes nothing', () => {
        const { w, t } = withThing('mechTrap', 3, 0, { facing: 'S' });
        ok(w, button(6, 3));
        click(w, t, 3, 0);
        expect(ok(w, t.changeOp(w, { fires: 'unless_active' })).description).toBe('Placed an arrow trap at (3,0). It fires unless the signal from button at (2,1) is on.');
        expect(ok(w, t.changeOp(w, { signal: 'button_2_held' })).description).toBe('Placed an arrow trap at (3,0). It fires unless the signal from button at (6,3) is on.');
        const before = bytes(w);
        expect(ok(w, t.changeOp(w, { signal: 'button_2_held' })).description).toBe('');
        expect(bytes(w)).toBe(before);
        expect(Object.keys(w.trapLib)).toEqual(['trap_1']);
    });

    it('a pulser: what it listens to', () => {
        const { w, t } = withThing('mechPulser', 3, 0);
        ok(w, button(6, 3));
        click(w, t, 3, 0);
        expect(ok(w, t.changeOp(w, { signal: 'button_2_held' })).description).toBe('Placed a pulser at (3,0). It pulses while the signal from button at (6,3) is on.');
        expect(w.pulsers).toHaveLength(1);
    });

    it('a trap whose sender is gone can still be changed, and says what it can: its lane (M17)', () => {
        const { w, t } = withThing('mechTrap', 3, 0, { facing: 'S' });
        ok(w, erase(2, 1));
        click(w, t, 3, 0);
        expect(click(w, t, 4, 1).description).toBe('The arrow trap now covers (4,1).');
        expect(ok(w, t.changeOp(w, { side: 'S' })).description).toBe('The arrows now fly S.');
        expect(w.traps[0].lane).toEqual(['3,1', '3,2', '3,3']);
    });

    it('a record several traps share is split before one of them changes, and not by a lane change or a press that changes nothing', () => {
        const shared = { traps: [{ x: 3, y: 0, id: 'T', label: 'left', lane: [{ x: 3, y: 1 }] }, { x: 5, y: 0, id: 'T', label: 'T', lane: [{ x: 5, y: 1 }] }],
            trapLib: { T: { kind: 'arrow_trap', name: 'ArrowTrap', active: 'sig', fires: 'while_active' } },
            buttons: [{ x: 2, y: 1, id: 'b' }], buttonLib: { b: { kind: 'button', holds: 'sig' } } };
        const w = fresh(shared);
        const t = armed('mechTrap');
        click(w, t, 5, 0);
        click(w, t, 6, 1);
        expect(Object.keys(w.trapLib)).toEqual(['T']);
        const op = ok(w, t.changeOp(w, { fires: 'unless_active' })).op;
        expect(w.trapLib.T.fires).toBe('while_active');
        expect(w.traps.map((q) => [q.id, q.label])).toEqual([['T', 'left'], ['trap_1', 'trap_1']]);
        expect(w.trapLib.trap_1).toEqual({ kind: 'arrow_trap', name: 'ArrowTrap', active: 'sig', fires: 'unless_active' });
        const again = fresh(shared);
        ok(again, { op: 'toggleLane', x: 6, y: 1, of: '5,0' });
        ok(again, op);
        expect(bytes(again)).toBe(bytes(w));
    });
});

describe('what the selects offer', () => {
    it('a trap may listen to anything; a pulser to nothing a rope or pole sends, and it picks no button that stays down by itself', () => {
        const w = fresh();
        ok(w, rope(5, 3));
        ok(w, button(6, 3, { latch: true }));
        ok(w, button(2, 1));
        expect(doorSourceChoices(w).map((c) => c.value)).toEqual(['button_1_held', 'button_2_held', 'rope_1_cut']);
        expect(pulserSourceChoices(w).map((c) => c.value)).toEqual(['button_1_held', 'button_2_held']);
        expect(armed('mechPulser').hearsIn(w)).toBe('button_2_held');
        expect(armed('mechTrap').hearsIn(w)).toBe('button_1_held');
        expect(armed('mechPulser', { hears: 'button_1_held' }).hearsIn(w)).toBe('button_1_held');
    });

    it('a rope is not offered a pulser\'s signal', () => {
        const { w } = withThing('mechPulser', 3, 0);
        expect(signalChoices(w).map((c) => c.value)).not.toContain('button_1_held');
    });
});

describe('refusals, by their exact text, and nothing written', () => {
    it('M19: nothing to listen to, at the press and in the op', () => {
        const w = fresh();
        for (const kind of ['mechTrap', 'mechPulser']) expect(armed(kind).opAt(w, 3, 0)).toEqual({ refused: NOTHING });
        ok(w, rope(5, 3));
        expect(armed('mechPulser').opAt(w, 3, 0)).toEqual({ refused: NOTHING });
        expect(no(w, { op: 'setArrowTrap', x: 3, y: 0, id: null, signal: 'x', fires: 'while_active', lane: ['3,1'] })).toBe(NOTHING);
        expect(no(w, { op: 'setPulser', x: 3, y: 0, signal: 'x', reach: ['3,1'] })).toBe(NOTHING);
    });

    it('M22, both ways round: placed, changed, and pasted', () => {
        const w = fresh();
        ok(w, button(2, 1, { latch: true }));
        const t = armed('mechPulser');
        expect(no(w, t.opAt(w, 3, 0))).toBe(LATCHED);
        ok(w, button(6, 3));
        click(w, t, 3, 0);
        click(w, t, 3, 0);
        expect(no(w, t.changeOp(w, { signal: 'button_1_held' }))).toBe(LATCHED);
        expect(no(w, button(6, 3, { id: 'button_2', latch: true, signal: 'button_2_held' }))).toBe(LATCHED);
        expect(no(w, button(5, 3, { latch: true, signal: 'button_2_held' }))).toBe(LATCHED);
    });

    it('M22 for a copied button that stays down, pasted after a pulser got its signal', () => {
        const session = createEditSession(mazeEditAdapter, fresh());
        const run = (op) => { const r = session.apply(op); expect(r.ok, r.description).toBe(true); };
        run(button(2, 1));
        run(button(5, 3, { latch: true, signal: 'button_1_held' }));
        const clip = rectCopy(mazeEditAdapter, session.record(), { x: 5, y: 3, w: 1, h: 1 });
        run(erase(5, 3));
        run(armed('mechPulser').opAt(session.record(), 3, 0));
        const r = session.apply(rectPasteOps(mazeEditAdapter, session.record(), clip, 6, 3));
        expect([r.ok, r.description]).toEqual([false, expect.stringContaining(LATCHED)]);
        reload(session.record());
    });

    it('M24 to M26: where a pulser stands and what it reaches', () => {
        const { w, t } = withThing('mechPulser', 3, 0);
        expect(no(w, armed('mechPulser').opAt(w, 5, 2))).toBe(PLACE);
        expect(no(w, { op: 'toggleReach', x: 4, y: 0, of: '3,0' })).toBe(PLACE);
        ok(w, { op: 'setPulser', x: 5, y: 0, signal: 'button_1_held', reach: ['5,1'] });
        click(w, t, 3, 0);
        expect(no(w, t.opAt(w, 5, 1))).toBe('Tile (5,1) is already in reach of the pulser at (5,0).');
        expect(no(w, t.opAt(w, 3, 2))).toBe('These two tiles cannot both be in reach: the pulser would push a block from one onto the other.');
    });

    it('M26 also between two pulsers, when one is placed and when a tile is added', () => {
        const said = 'These two tiles cannot both be in reach: the pulser would push a block from one onto the other.';
        const { w } = withThing('mechPulser', 1, 2, {}, ['#######', '#P....X', '##...##', '#######']);
        expect(w.pulsers[0].reach).toContain('2,2'); // pushed onto (3,2), which the one under it would reach
        expect(no(w, armed('mechPulser').opAt(w, 3, 3))).toBe(said);
        ok(w, { op: 'setPulser', x: 3, y: 3, signal: 'button_1_held', reach: ['4,2'] });
        expect(no(w, { op: 'toggleReach', x: 3, y: 2, of: '3,3' })).toBe(said);
    });

    const FACING = (mid) => ['#######', '#P....X', `##.${mid}.##`, '#.....#', '#######'];
    it.each(['.', '#'])('two pulsers never push towards one tile ("%s" between them): refused, or the room would not load', (mid) => {
        const { w } = withThing('mechPulser', 1, 2, {}, FACING(mid));
        const left = w.pulsers.find((p) => p.x === 1);
        expect(left.reach).toContain('2,2');
        const raw = JSON.parse(bytes(w));
        const op = { op: 'setPulser', x: 5, y: 2, signal: 'button_1_held', reach: ['4,2'] };
        expect(no(w, op)).toBe('Two pulsers would push blocks towards the same tile, (3,2).');
        raw.pulsers.push({ x: 5, y: 2, token: 'button_1_held', reach: [{ x: 4, y: 2 }] });
        expect(() => deserializeMazeWorld(raw)).toThrow(/both onto/);
    });

    it('a pulser needs a tile to reach: placed with none beside it, or the last one taken out', () => {
        const { w, t } = withThing('mechPulser', 3, 0);
        expect(no(w, armed('mechPulser').opAt(w, 0, 0))).toBe('A pulser needs at least one tile to reach.');
        click(w, t, 3, 0);
        expect(no(w, t.opAt(w, 3, 1))).toBe('A pulser needs at least one tile to reach.');
    });

    it('M27: an empty lane, at the press, by the form and by the last tile', () => {
        const said = 'An arrow trap needs at least one tile to fire over.';
        const { w, t } = withThing('mechTrap', 3, 0, { facing: 'S' });
        expect(no(w, armed('mechTrap', { facing: 'N' }).opAt(w, 5, 0))).toBe(said);
        click(w, t, 3, 0);
        expect(no(w, t.changeOp(w, { side: 'N' }))).toBe(said);
        click(w, t, 3, 1);
        click(w, t, 3, 2);
        expect(no(w, t.opAt(w, 3, 3))).toBe(said);
    });

    it('M28: the wall under a pulser is not opened, and is after an erase', () => {
        const { w } = withThing('mechPulser', 4, 2, {}, ['#########', '#P......X', '#...#...#', '#.......#', '#########']);
        const open = { op: 'setTile', x: 4, y: 2, tile: 'floor' };
        expect(no(w, open)).toBe('There is a pulser on this wall. Erase the pulser first.');
        ok(w, erase(4, 2));
        ok(w, open);
    });

    it('a taken tile: a trap and a pulser in one wall, the entrance, a button', () => {
        const { w } = withThing('mechPulser', 3, 0);
        click(w, armed('mechTrap', { facing: 'S' }), 5, 0);
        expect(no(w, armed('mechTrap', { facing: 'S' }).opAt(w, 3, 0))).toBe(TAKEN);
        expect(no(w, armed('mechPulser').opAt(w, 5, 0))).toBe(TAKEN);
        for (const [x, y] of [[1, 1], [2, 1], [8, 1]]) expect(no(w, armed('mechTrap', { facing: 'S' }).opAt(w, x, y))).toBe(TAKEN);
    });
});

describe('⛓ a pulser and a rope never end on one signal: the engine would not load the room', () => {
    const session = () => {
        const s = createEditSession(mazeEditAdapter, fresh());
        const run = (op) => { const r = s.apply(op); expect(r.ok, r.description).toBe(true); };
        const clipOf = (x, y) => rectCopy(mazeEditAdapter, s.record(), { x, y, w: 1, h: 1 });
        const paste = (clip, x, y) => s.apply(rectPasteOps(mazeEditAdapter, s.record(), clip, x, y));
        run(button(2, 1));
        return { s, run, clipOf, paste };
    };
    const refused = (s, r) => {
        expect(r.ok).toBe(false);
        expect(r.description).toContain(ROPE);
        const kept = saved(s.record());
        expect(bytes(deserializeMazeWorld(kept))).toBe(bytes(s.record()));
    };

    it('a copied pulser, pasted after a rope got its signal', () => {
        const { s, run, clipOf, paste } = session();
        run(armed('mechPulser').opAt(s.record(), 3, 0));
        const clip = clipOf(3, 0);
        run(erase(3, 0));
        run(rope(5, 2, 'button_1_held'));
        refused(s, paste(clip, 3, 0));
    });

    it('a copied rope, pasted after a pulser got its signal', () => {
        const { s, run, clipOf, paste } = session();
        run(rope(5, 2, 'button_1_held'));
        const clip = clipOf(5, 2);
        run(erase(5, 2));
        run(armed('mechPulser').opAt(s.record(), 3, 0));
        refused(s, paste(clip, 5, 2));
    });

    it('a rope op that names the signal', () => {
        const { w } = withThing('mechPulser', 3, 0);
        expect(no(w, rope(5, 2, 'button_1_held'))).toBe(ROPE);
    });
});

describe('erase, undo, replay, copy on write', () => {
    it('erase takes each with all its data, and names it (M32, M33)', () => {
        const w = fresh();
        ok(w, button(2, 1));
        const before = bytes(w);
        click(w, armed('mechTrap', { facing: 'S' }), 5, 0);
        click(w, armed('mechPulser'), 3, 0);
        expect(ok(w, erase(5, 0)).description).toBe('Erased arrow trap at (5,0).');
        expect(ok(w, erase(3, 0)).description).toBe('Erased pulser at (3,0).');
        expect(bytes(w)).toBe(before);
        expect([w.traps, w.trapLib, w.trapLanes, w.pulsers]).toEqual([undefined, undefined, undefined, undefined]);
    });

    it('with two of each, an op on one writes nothing a clone shares, and an erase takes only that one\'s record', () => {
        const { w } = withThing('mechTrap', 3, 0, { facing: 'S' });
        click(w, armed('mechPulser'), 5, 0);
        for (const [kind, x] of [['mechTrap', 6], ['mechPulser', 7]]) {
            const twin = cloneWorld(w);
            const was = bytes(twin);
            click(w, armed(kind, { facing: 'S' }), x, 0);
            expect(bytes(twin)).toBe(was);
        }
        ok(w, erase(3, 0));
        ok(w, erase(5, 0));
        expect([w.traps.map((t) => t.id), Object.keys(w.trapLib), w.pulsers.map((p) => p.x)]).toEqual([['trap_2'], ['trap_2'], [7]]);
        expect(reload(w).trapLanes).toEqual(w.trapLanes);
    });

    it('an erased source leaves its listeners and names them', () => {
        const { w } = withThing('mechTrap', 5, 0, { facing: 'S' });
        click(w, armed('mechPulser'), 3, 0);
        const before = cloneWorld(w);
        const r = ok(w, erase(2, 1));
        const said = strikeLinesAfter(before, w, r.op).join(' ');
        expect(said).toContain('arrow trap at (5,0)');
        expect(said).toContain('pulser at (3,0)');
        expect([w.traps.length, w.pulsers.length]).toEqual([1, 1]);
        reload(w);
    });

    it('undo gives back the bytes at every step, the recorded ops replay to the same room, and no op writes into what a clone shares', () => {
        const session = createEditSession(mazeEditAdapter, fresh());
        const states = [bytes(session.record())];
        const trap = armed('mechTrap', { facing: 'S' });
        const pulser = armed('mechPulser');
        const build = [
            () => button(2, 1), () => trap.opAt(session.record(), 5, 0), () => pulser.opAt(session.record(), 3, 0),
            // ⛓ both listening when their source goes, then changed and erased in another order than they were placed
            () => erase(2, 1), () => { trap.opAt(session.record(), 5, 0); return trap.opAt(session.record(), 6, 1); },
            () => erase(3, 0), () => button(2, 3), () => trap.changeOp(session.record(), { signal: 'button_2_held' }),
            () => trap.changeOp(session.record(), { fires: 'unless_active' }), () => erase(5, 0),
        ];
        for (const make of build) {
            const shared = session.record();
            const twin = cloneWorld(shared);
            const was = bytes(twin);
            const r = session.apply(make());
            expect(r.ok, r.description).toBe(true);
            expect(bytes(twin)).toBe(was);
            states.push(bytes(session.record()));
        }
        const replayed = fresh();
        for (const op of session.ops()) ok(replayed, op);
        expect(bytes(replayed)).toBe(states.at(-1));
        for (let i = states.length - 2; i >= 0; i -= 1) { session.undo(); expect(bytes(session.record())).toBe(states[i]); }
    });
});

describe('copy, paste, move', () => {
    const at = (x, y, w = 1, h = 1) => ({ x, y, w, h });
    const paste = (w, from, x, y) => {
        const s = createEditSession(mazeEditAdapter, w);
        return [s.apply(rectPasteOps(mazeEditAdapter, s.record(), rectCopy(mazeEditAdapter, s.record(), from), x, y)), s];
    };
    const move = (w, from, x, y) => {
        const s = createEditSession(mazeEditAdapter, w);
        return [s.apply(rectMoveOps(mazeEditAdapter, s.record(), rectCopy(mazeEditAdapter, s.record(), from), { x: from.x, y: from.y }, x, y)), s];
    };

    it('a pasted trap has a record of its own, the same signal, and its lane moved along; tiles off the map are left out', () => {
        const { w } = withThing('mechTrap', 3, 2, { facing: 'E' });
        const [r, s] = paste(w, at(3, 2), 5, 3);
        expect(r.ok, r.description).toBe(true);
        const out = s.record();
        expect(out.traps[1]).toEqual({ x: 5, y: 3, id: 'trap_2', label: 'trap_2', lane: tiles(5, 8, 3) });
        expect(out.trapLib.trap_2).toEqual(out.trapLib.trap_1);
        reload(out);
    });

    it('a trap whose whole lane would fall off the map is refused (M27)', () => {
        const { w } = withThing('mechTrap', 3, 0, { facing: 'S' });
        const [r] = paste(w, at(3, 0), 3, 4);
        expect([r.ok, r.description]).toEqual([false, expect.stringContaining('An arrow trap needs at least one tile to fire over.')]);
    });

    it('a moved trap and pulser keep their own records', () => {
        const { w } = withThing('mechTrap', 3, 0, { facing: 'S' });
        click(w, armed('mechPulser'), 4, 0);
        const [r, s] = move(w, at(3, 0, 2, 1), 5, 0);
        expect(r.ok, r.description).toBe(true);
        const out = s.record();
        expect(out.traps).toEqual([{ x: 5, y: 0, id: 'trap_1', label: 'trap_1', lane: ['5,1', '5,2', '5,3'] }]);
        expect(out.trapLib).toEqual(w.trapLib);
        expect(out.pulsers).toEqual([{ x: 6, y: 0, token: 'button_1_held', reach: ['6,1'] }]);
    });

    it('a button, its trap and its pulser moved together still belong together', () => {
        const { w } = withThing('mechTrap', 3, 0, { facing: 'S' });
        click(w, armed('mechPulser'), 4, 0);
        const [r, s] = move(w, at(2, 0, 3, 2), 3, 0);
        expect(r.ok, r.description).toBe(true);
        const out = s.record();
        expect([out.buttons.get('3,1'), out.trapLib.trap_1.active, out.pulsers[0].token]).toEqual(['button_1', 'button_1_held', 'button_1_held']);
        expect(strikeLinesAfter(w, out, s.ops().at(-1)).filter((l) => l.includes('is gone'))).toEqual([]);
        reload(out);
    });

    it('one from another room is refused by name', () => {
        const { w } = withThing('mechTrap', 3, 0, { facing: 'S' });
        click(w, armed('mechPulser'), 4, 0);
        for (const [x, thing] of [[3, 'arrow trap'], [4, 'pulser']]) {
            const s = createEditSession(mazeEditAdapter, fresh());
            const r = s.apply(rectPasteOps(mazeEditAdapter, s.record(), rectCopy(mazeEditAdapter, w, at(x, 0)), x, 0));
            expect([r.ok, r.description]).toEqual([false, expect.stringContaining(`The ${thing} you copied is not in this room, so it cannot be pasted here.`)]);
        }
    });
});

describe('a wall painted later, and the check a save runs', () => {
    it('a wall over every lane and reach tile: allowed, saved, loaded, and nobody is hit there', () => {
        const { w } = withThing('mechTrap', 3, 0, { facing: 'S' });
        click(w, armed('mechPulser'), 5, 0);
        for (const [x, y] of [[3, 1], [3, 2], [3, 3], [5, 1]]) ok(w, { op: 'setTile', x, y, tile: 'wall' });
        expect(mechanismProblems(w)).toEqual([]);
        expect(bytes(deserializeMazeWorld(saved(w)))).toBe(bytes(w));
    });

    it('M37 names each half-built one; no committed room has any', () => {
        const said = (thing, x, y) => `The ${thing} at (${x},${y}) is incomplete, so this room cannot be saved. Erase it and place it again.`;
        const { w } = withThing('mechTrap', 3, 0, { facing: 'S' });
        click(w, armed('mechPulser'), 5, 0);
        const [trap] = w.traps;
        const [pulser] = w.pulsers;
        for (const traps of [[{ ...trap, lane: [] }], [{ ...trap, lane: ['3,1', '3,1'] }], [trap, trap], [{ ...trap, id: 'gone' }]]) {
            expect(mechanismProblems({ ...w, traps })).toEqual([said('arrow trap', 3, 0)]);
        }
        for (const bad of [{ ...pulser, reach: [] }, { ...pulser, token: '' }]) expect(mechanismProblems({ ...w, pulsers: [bad] })).toEqual([said('pulser', 5, 0)]);
        expect(mechanismProblems({ ...w, pulsers: [{ ...pulser, y: 2 }] })).toEqual([said('pulser', 5, 2)]);
        expect(seedlingDerivedRooms().flatMap((pp) => mechanismProblems(deserializeMazeWorld(pp)))).toEqual([]);
    });
});
