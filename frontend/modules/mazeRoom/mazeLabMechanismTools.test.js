/**
 * ⛓ F5 lab-maze-mechanisms — the Button, Door, One-sided lock, Arrow trap and Pulser tools (`mazeLabMechanismTools`): labels exactly as approved
 * (⚖ the maintainer 51dff996-aeb7-48ca-a7ac-0705973cb38f, 2026-12-17), what each select offers, and the ops a press builds.
 */
import { describe, expect, it } from 'vitest';

import { createEditSession, rectCopy, rectMoveOps, rectPasteOps } from '../procgenCore/editCore.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { PALETTE_ENTRIES, applyEditOp } from './mazeRoomEditor.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { cloneWorld } from './procgenMaze.js';
import { createLabFeatureTool, gateChoicesOf } from './mazeLabFeatureTools.js';
import { signalChoices, strikeLinesAfter } from './mazeLabStrikeTools.js';
import {
    LAB_PALETTE_ENTRIES, MECHANISM_TOOLS, MECHANISM_TOOL_LABELS, buttonSignalChoices, createLabMechanismTool, doorSourceChoices, lockItemChoices,
} from './mazeLabMechanismTools.js';
import { room } from './mazeDerivationStatus.fixture.js';

const fresh = (extra = {}) => deserializeMazeWorld(room(['#########', '#P......X', '#.......#', '#.......#', '#########'], {}, {
    itemLib: { Shield: { id: 'Shield', name: 'Shield' }, Key: { id: 'Key', name: 'Key' } }, ...extra,
}));
const ok = (w, op) => { const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); return r; };
const click = (w, tool, x, y) => ok(w, tool.opAt(w, x, y));
const armed = (kind, more = {}) => { const t = createLabMechanismTool(); t.arm(kind); return Object.assign(t, more); };
const labels = (choices) => choices.map((c) => c.label);

describe('labels and palette', () => {
    it('M1 to M10', () => {
        expect(MECHANISM_TOOL_LABELS).toEqual({
            button: 'Button', held: 'Held down', latched: 'Stays down', door: 'Door', lock: 'One-sided lock', opensFrom: 'Opens from', openedBy: 'Opened by',
            trap: 'Arrow trap', fires: 'Fires', whileOn: 'while the signal is on', unlessOn: 'unless the signal is on', arrowsFly: 'Arrows fly',
            pulser: 'Pulser', listensTo: 'Listens to',
        });
        expect(MECHANISM_TOOLS.map((t) => [t.kind, t.label])).toEqual([['mechButton', 'Button'], ['mechDoor', 'Door'], ['mechLock', 'One-sided lock'],
            ['mechTrap', 'Arrow trap'], ['mechPulser', 'Pulser']]);
    });

    it('the lab\'s palette is the room palette without the older Button; the room palette keeps it (⚖ 1f216e17 Q3)', () => {
        const types = (l) => l.map((e) => e.type);
        expect(types(PALETTE_ENTRIES)).toContain('button');
        expect(types(LAB_PALETTE_ENTRIES)).toEqual(types(PALETTE_ENTRIES).filter((t) => t !== 'button'));
    });

    it('one tool armed at a time, through F3\'s tool state', () => {
        const t = createLabFeatureTool();
        t.arm('mechLock');
        expect([t.armed, t.mechanism.armed, t.strike.armed]).toEqual(['mechLock', 'mechLock', null]);
        t.arm('rock');
        expect([t.armed, t.mechanism.armed, t.strike.armed]).toEqual(['rock', null, 'rock']);
        t.arm(null);
        expect([t.armed, t.mechanism.armed, t.strike.armed]).toEqual([null, null, null]);
    });
});

describe('presses', () => {
    it('a button, then a click on it selects it and changes nothing; its form changes it', () => {
        const w = fresh();
        const t = armed('mechButton');
        click(w, t, 2, 1);
        expect(t.selectedIn(w)).toBeNull();
        const r = click(w, t, 2, 1);
        expect(r.description).toBe('');
        expect(t.selectedIn(w)).toEqual({ x: 2, y: 1, id: 'button_1', latch: false, signal: 'button_1_held' });
        ok(w, t.changeOp(w, { latch: true }));
        expect(t.selectedIn(w).latch).toBe(true);
    });

    it('a selected button that shares its signal can be given a new one', () => {
        const w = fresh();
        const t = armed('mechButton');
        click(w, t, 2, 1);
        t.signal = 'button_1_held';
        click(w, t, 2, 3);
        click(w, t, 2, 3);
        ok(w, t.changeOp(w, { signal: null }));
        expect(w.buttonLib.button_2.holds).toBe('button_2_held');
        expect(w.buttonLib.button_1.holds).toBe('button_1_held');
    });

    it('the older tool\'s button is neither selected nor changed', () => {
        const w = fresh();
        ok(w, { op: 'setButton', x: 2, y: 1, index: 0 });
        const t = armed('mechButton', { latch: true });
        const lib = JSON.stringify(w.buttonLib);
        expect(applyEditOp(w, t.opAt(w, 2, 1)).ok).toBe(false);
        expect(t.selectedIn(w)).toBeNull();
        expect(JSON.stringify(w.buttonLib)).toBe(lib);
    });

    it('M19 and M20 come before any op', () => {
        const w = fresh();
        expect(armed('mechDoor').opAt(w, 4, 1)).toEqual({ refused: 'There is nothing in this room to listen to yet. Place a button or a one-sided lock first.' });
        expect(armed('mechLock').opAt(w, 4, 1)).toEqual({ refused: 'Choose the item that opens the lock first.' });
    });

    it('a door opens on the chosen source, or the first while the choice is gone', () => {
        const w = fresh();
        click(w, armed('mechButton'), 2, 1);
        click(w, armed('mechLock', { item: 'Shield', side: 'W' }), 4, 2);
        expect(doorSourceChoices(w)).toEqual([{ value: 'button_1_held', label: 'button at (2,1)' }, { value: 'lock_1_open', label: 'one-sided lock at (4,2)' }]);
        expect(armed('mechDoor', { source: 'lock_1_open' }).opAt(w, 6, 1).signal).toBe('lock_1_open');
        expect(armed('mechDoor', { source: 'gone' }).opAt(w, 6, 1).signal).toBe('button_1_held');
    });
});

describe('what the selects offer', () => {
    it('a button: a new signal, or one in the room, but no lock\'s, and no pulser\'s when it stays down', () => {
        const w = fresh();
        click(w, armed('mechButton'), 2, 1);
        click(w, armed('mechLock', { item: 'Shield', side: 'W' }), 4, 2);
        w.pulsers = [{ x: 6, y: 0, token: 'button_1_held', reach: [{ x: 6, y: 1 }] }];
        expect(buttonSignalChoices(w, false).map((c) => c.value)).toEqual([null, 'button_1_held']);
        expect(buttonSignalChoices(w, true).map((c) => c.value)).toEqual([null]);
        expect(signalChoices(w).map((c) => c.value)).not.toContain('lock_1_open');
    });

    it('a selected button is not told it is the same as itself', () => {
        const w = fresh();
        const t = armed('mechButton');
        click(w, t, 2, 1);
        click(w, t, 2, 1);
        expect(buttonSignalChoices(w, false, t.selectedIn(w))).toEqual([{ value: 'button_1_held', label: 'new signal' }]);
    });

    it('⛓ the only sender of a signal something waits for may leave it; after any change the form offers, no line says a button still there is gone', () => {
        const w = fresh();
        const t = armed('mechButton');
        click(w, t, 2, 1);
        click(w, t, 2, 3);
        ok(w, { op: 'setSignalDoor', x: 6, y: 1, signal: 'button_1_held' });
        const said = [];
        const everyChange = (world) => {
            for (const [x, y] of [[2, 1], [2, 3]]) {
                click(world, t, x, y);
                const on = t.selectedIn(world);
                for (const change of [{ latch: !on.latch }, ...buttonSignalChoices(world, on.latch, on).map((c) => ({ signal: c.value }))]) {
                    const next = cloneWorld(world);
                    const r = ok(next, t.changeOp(next, change));
                    said.push(...strikeLinesAfter(world, next, r.op));
                }
            }
        };
        click(w, t, 2, 1);
        expect(buttonSignalChoices(w, false, t.selectedIn(w))).toEqual([{ value: null, label: 'new signal' }, { value: 'button_1_held', label: 'same as door at (6,1)' },
            { value: 'button_2_held', label: 'same as button at (2,3)' }]);
        everyChange(w);
        expect([...new Set(said)]).toEqual(['The button at (2,1) no longer sends its old signal. Still waiting for it: door at (6,1).']);
        // both buttons on the one signal: either may leave it
        ok(w, { op: 'setMechButton', x: 2, y: 3, id: 'button_2', latch: false, signal: 'button_1_held' });
        click(w, t, 2, 1);
        expect(labels(buttonSignalChoices(w, false, t.selectedIn(w)))).toEqual(['new signal', 'same as door at (6,1), button at (2,3)']);
        everyChange(w);
        expect(said.filter((l) => l.includes('is gone'))).toEqual([]);
    });

    it('⛓ a group: moving or copying a sender never says it is gone; one that another is pasted over is', () => {
        const THINGS = {
            'a held button': { op: 'setMechButton', latch: false, signal: null }, 'a button that stays down': { op: 'setMechButton', latch: true, signal: null },
            'a lock': { op: 'setSidedLock', side: 'S', item: 'Shield' },
        };
        const at = (x, y, width = 1) => ({ x, y, w: width, h: 1 });
        for (const [what, op] of Object.entries(THINGS)) {
            for (const waitsFor of [0, 1]) {
                const w = fresh();
                const signals = [2, 3].map((x) => { const r = ok(w, { ...op, x, y: 1 }).op; return r.signal; });
                ok(w, { op: 'setSignalDoor', x: 7, y: 3, signal: signals[waitsFor] });
                const said = (build) => {
                    const session = createEditSession(mazeEditAdapter, w);
                    const r = session.apply(build());
                    expect(r.ok, r.description).toBe(true);
                    return strikeLinesAfter(w, session.record(), session.ops().at(-1)).filter((l) => l.includes('is gone'));
                };
                const move = (x, y) => () => rectMoveOps(mazeEditAdapter, w, rectCopy(mazeEditAdapter, w, at(2, 1, 2)), { x: 2, y: 1 }, x, y);
                expect(said(move(4, 3)), what).toEqual([]);
                expect(said(move(3, 1)), what).toEqual([]);
                expect(said(() => rectPasteOps(mazeEditAdapter, w, rectCopy(mazeEditAdapter, w, at(2, 1, 2)), 4, 3)), what).toEqual([]);
                // the first one's copy takes the second one's tile, with a signal of its own: nothing sends the second one's any more
                expect(said(() => rectPasteOps(mazeEditAdapter, w, rectCopy(mazeEditAdapter, w, at(2, 1)), 3, 1)), what).toHaveLength(waitsFor);
            }
        }
    });

    it('a lock: the room\'s items, never a signal\'s name', () => {
        const w = fresh();
        const items = lockItemChoices(w);
        expect(items).toEqual(Object.keys(w.itemLib).sort());
        expect(items).toContain('Shield');
        click(w, armed('mechButton'), 2, 1);
        w.itemLib = { ...w.itemLib, button_1_held: { id: 'button_1_held', name: 'x' } };
        expect(lockItemChoices(w)).toEqual(items);
    });

    it('the Entry gate tool does not offer a lab-made lock\'s own gate', () => {
        const w = fresh();
        const before = labels(gateChoicesOf(w));
        click(w, armed('mechLock', { item: 'Shield', side: 'W' }), 4, 2);
        expect(labels(gateChoicesOf(w)).filter((l) => !before.includes(l))).toEqual(['one-sided lock (lock_1)']);
    });
});

describe('the lines after a press', () => {
    const GATE = { entry_gates: [{ x: 5, y: 3, dir: 'E', gate: 'door_red' }] };
    const after = (w, op) => { const before = cloneWorld(w); const r = ok(w, op); return strikeLinesAfter(before, w, r.op); };

    it('M18 at the room\'s first button, naming the gate; not at the second, and not for a lab-made lock\'s own gates', () => {
        const w = fresh(GATE);
        click(w, armed('mechLock', { item: 'Shield', side: 'W' }), 4, 2);
        const t = armed('mechButton');
        expect(after(w, t.opAt(w, 2, 1))).toEqual(['⚠ With buttons in a room, the exported rules can ask for more than the room really needs. Here that can '
            + 'happen because of: entry gate at (5,3).']);
        expect(after(w, t.opAt(w, 2, 3))).toEqual([]);
        const only = fresh();
        click(only, armed('mechLock', { item: 'Shield', side: 'W' }), 4, 2);
        expect(after(only, t.opAt(only, 2, 1))).toEqual([]);
    });

    it('an erased lock\'s listener is named', () => {
        const w = fresh();
        click(w, armed('mechLock', { item: 'Shield', side: 'W' }), 4, 2);
        ok(w, { op: 'setSignalDoor', x: 6, y: 1, signal: 'lock_1_open' });
        expect(after(w, { op: 'clearEntity', x: 4, y: 2 }).join(' ')).toContain('door at (6,1)');
    });

    /** The status line of one press: the op's own sentence, then its lines. */
    const status = (w, op) => { const before = cloneWorld(w); const r = ok(w, op); return [r.description, ...strikeLinesAfter(before, w, r.op)].filter(Boolean).join(' '); };
    const RED = { op: 'setObstacle', id: 'door_red' };

    it('a button that leaves its signal says what still waits for it; not while another sends it, nor for a change of how it is pressed', () => {
        const w = fresh();
        const t = armed('mechButton');
        click(w, t, 2, 1);
        ok(w, { op: 'setSignalDoor', x: 6, y: 1, signal: 'button_1_held' });
        click(w, t, 2, 1);
        expect(status(w, t.changeOp(w, { latch: true }))).not.toContain('Still waiting');
        expect(status(w, t.changeOp(w, { signal: null }))).toBe('Placed a button at (2,1). Once pressed, it stays down until the player leaves the room. '
            + 'The button at (2,1) no longer sends its old signal. Still waiting for it: door at (6,1).');
        const two = fresh();
        click(two, t, 2, 1);
        ok(two, { op: 'setMechButton', x: 2, y: 3, id: 'button_2', latch: false, signal: 'button_1_held' });
        ok(two, { op: 'setSignalDoor', x: 6, y: 1, signal: 'button_1_held' });
        click(two, t, 2, 1);
        expect(status(two, t.changeOp(two, { signal: null }))).not.toContain('Still waiting');
    });

    it('an obstacle placed over a rope, light pole or one-sided lock says that it replaced it', () => {
        const struck = (feature, x = 4) => ({ op: 'setStruck', x, y: 2, feature, action: 'strike_1', item: 'Key', key: null, id: `${feature}_1`, signal: 'T' });
        const over = (w, signal) => { ok(w, { op: 'setSignalDoor', x: 6, y: 2, signal }); return status(w, { ...RED, x: 4, y: 2 }); };
        const rope = fresh();
        ok(rope, struck('rope'));
        expect(over(rope, 'T')).toBe("Placed obstacle door_red at (4,2). It replaced the rope there, and nothing else sends the rope's signal. Still waiting for it: door at (6,2).");
        const pole = fresh();
        ok(pole, struck('pole'));
        expect(over(pole, 'T')).toBe("Placed obstacle door_red at (4,2). It replaced the light pole there, and nothing else sends the light pole's signal. Still waiting for it: door at (6,2).");
        const lock = fresh();
        ok(lock, { op: 'setSidedLock', x: 4, y: 2, id: 'lock_1', side: 'S', item: 'Shield' });
        expect(over(lock, 'lock_1_open')).toBe("Placed obstacle door_red at (4,2). It replaced the one-sided lock there, and nothing else sends the lock's signal. Still waiting for it: door at (6,2).");
    });

    it('a rope of several tiles is replaced only with its last one, whichever tile gave it its name', () => {
        const w = fresh();
        ok(w, { op: 'setStruck', x: 4, y: 2, feature: 'rope', action: 'strike_1', item: 'Key', key: null, id: 'rope_1', signal: 'T' });
        ok(w, { op: 'setStruck', x: 5, y: 2, feature: 'rope', id: 'rope_1' });
        ok(w, { op: 'setSignalDoor', x: 7, y: 2, signal: 'T' });
        expect(status(w, { ...RED, x: 4, y: 2 })).toBe('Placed obstacle door_red at (4,2).');
        expect(status(w, { ...RED, x: 5, y: 2 })).toBe("Placed obstacle door_red at (5,2). It replaced the rope there, and nothing else sends the rope's signal. Still waiting for it: door at (7,2).");
    });

    it('a trap with no sender left says which way its arrows now fly, and nothing when only its firing changes', () => {
        const w = fresh();
        click(w, armed('mechButton'), 2, 1);
        ok(w, { op: 'setArrowTrap', x: 2, y: 3, id: 't1', signal: 'button_1_held', fires: 'while_active', lane: ['2,3', '3,3'] });
        const t = armed('mechTrap', { selected: '2,3' });
        expect(status(w, t.changeOp(w, { side: 'E' }))).toBe('Placed an arrow trap at (2,3). It fires while the signal from button at (2,1) is on.');
        ok(w, { op: 'clearEntity', x: 2, y: 1 });
        expect(status(w, t.changeOp(w, { side: 'N' }))).toBe('The arrows now fly N.');
        expect(status(w, t.changeOp(w, { fires: 'unless_active' }))).toBe('');
        expect(status(w, t.changeOp(w, { side: 'N' }))).toBe('');
        // walled in, its lane is its own tile whichever way it faces: no way to name
        for (const [x, y] of [[1, 3], [3, 3], [2, 2]]) w.tiles[y * w.width + x] = 1;
        expect(status(w, t.changeOp(w, { side: 'E' }))).toBe('');
    });

    it('a wall painted over a trap\'s or pulser\'s tile says who still covers it, right after the op\'s sentence', () => {
        const w = fresh();
        click(w, armed('mechButton'), 2, 1);
        ok(w, { op: 'setTile', x: 4, y: 2, tile: 'wall' });
        ok(w, { op: 'setPulser', x: 4, y: 2, signal: 'button_1_held', reach: ['4,1', '4,3'] });
        ok(w, { op: 'setArrowTrap', x: 2, y: 3, id: 't1', signal: 'button_1_held', fires: 'while_active', lane: ['3,3', '4,3'] });
        expect(status(w, { op: 'setTile', x: 3, y: 3, tile: 'wall' })).toBe('Set tile (3,3) to wall. The arrow trap at (2,3) still covers it.');
        expect(status(w, { op: 'setTile', x: 3, y: 3, tile: 'wall' })).not.toContain('still');
        expect(status(w, { op: 'setTile', x: 3, y: 3, tile: 'floor' })).toBe('Set tile (3,3) to floor.');
        expect(status(w, { op: 'setTile', x: 4, y: 1, tile: 'wall' })).toBe('Set tile (4,1) to wall. The pulser at (4,2) still reaches it.');
        expect(status(w, { op: 'setTile', x: 4, y: 3, tile: 'wall' })).toBe('Set tile (4,3) to wall. The arrow trap at (2,3) still covers it. The pulser at (4,2) still reaches it.');
        expect(status(w, { op: 'setTile', x: 6, y: 3, tile: 'wall' })).toBe('Set tile (6,3) to wall.');
        // before the line about a lock the wall shuts
        const v = fresh();
        click(v, armed('mechLock', { item: 'Shield', side: 'S' }), 4, 2);
        ok(v, { op: 'setArrowTrap', x: 2, y: 3, id: 't1', signal: 'lock_1_open', fires: 'while_active', lane: ['4,3'] });
        expect(status(v, { op: 'setTile', x: 4, y: 3, tile: 'wall' })).toMatch(/^Set tile \(4,3\) to wall\. The arrow trap at \(2,3\) still covers it\. ⚠ The one-sided lock at \(4,2\)/);
    });
});
