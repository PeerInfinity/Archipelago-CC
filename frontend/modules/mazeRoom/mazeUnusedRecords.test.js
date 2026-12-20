/**
 * ⛓ F5 lab-maze-mechanisms (⚖ the maintainer 2026-12-17, 1f216e17 Q3) — `unusedGuardRecords`: the records an older button tool leaves
 * behind are not judged by the export, and nothing else is let off. Every room here is made with the editor's own ops.
 * ⛔ The rules must be the same with and without the records, so that skipping them can never make a rule looser.
 */
import { describe, expect, it } from 'vitest';

import { applyEditOp } from './mazeRoomEditor.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { serializeMazeLevel } from './procgenMaze.js';
import { engineRulesOf, exportVerdictsOf, unusedGuardRecords } from './mazeAtlasDerivation.js';
import { room, truthCells } from './mazeDerivationStatus.fixture.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';

const BUTTON = { op: 'setButton', x: 3, y: 3, index: 0 };
const NO_BUTTON = { op: 'clearEntity', x: 3, y: 3 };
const DOOR = { op: 'setObstacle', x: 5, y: 1, id: 'door_A0' };
const NO_DOOR = { op: 'clearEntity', x: 5, y: 1 };
const at = (x, index) => ({ op: 'setButton', x, y: 3, index });
const erase = (x) => ({ op: 'clearEntity', x, y: 3 });
/** Only makes the room priced: a button in a corner wall, sending a signal of its own. */
const FAR = (p) => { (p.buttons ??= []).push({ x: 8, y: 4, id: 'far' }); (p.buttonLib ??= {}).far = { kind: 'button', holds: 'far_sig' }; };
const TRAP = (p) => { p.traps = [{ x: 6, y: 0, id: 't', label: 't', lane: [{ x: 6, y: 1 }] }]; p.trapLib = { t: { kind: 'arrow_trap', name: 'arrow trap', active: 'sw_A0', fires: 'while_active' } }; };
const PULSER = (p) => { p.pulsers = [{ x: 6, y: 0, token: 'sw_A0', reach: [{ x: 6, y: 1 }] }]; };
const obstacle = (id, entry, x) => (p) => { p.obstacles.push({ x, y: 1, id }); p.obstacleLib[id] = { id, name: id, color: '#fff', ...entry }; };
const NEW_DOOR = obstacle('door_1', { kind: 'door', clear_set: [['sw_A0']] }, 6);
const KEY_DOOR = obstacle('k', { clear_set: [['sw_A0']] }, 4);

function roomOf(ops, tweaks = []) {
    const sc = room(['#########', '#P......X', '#.#######', '#.......#', '#########'], {});
    for (const e of sc.exits) Object.assign(e, { side: 'E' });
    const w = deserializeMazeWorld(sc);
    for (const op of ops) expect(applyEditOp(w, op).ok, JSON.stringify(op)).toBe(true);
    const p = JSON.parse(JSON.stringify(serializeMazeLevel(w)));
    for (const t of tweaks) t(p);
    return p;
}
const skipped = (p) => unusedGuardRecords(p).map((r) => r.id).sort();
const exitsOf = (p) => JSON.stringify([...engineRulesOf(p).exits]);

const UNUSED = {
    'button placed, door never': [[BUTTON], [], ['door_A0']],
    'button erased': [[BUTTON, NO_BUTTON], [], ['button_A0', 'door_A0']],
    'button erased, another button in the room': [[BUTTON, NO_BUTTON], [FAR], ['button_A0', 'door_A0']],
    'door erased, button kept': [[BUTTON, DOOR, NO_DOOR], [], ['door_A0']],
    'both erased, button first': [[BUTTON, DOOR, NO_BUTTON, NO_DOOR], [], ['button_A0', 'door_A0']],
    'both erased, door first': [[BUTTON, DOOR, NO_DOOR, NO_BUTTON], [], ['button_A0', 'door_A0']],
    'two dead pairs, and a live button without its door': [[BUTTON, at(5, 1), at(7, 2), NO_BUTTON, erase(5)], [], ['button_A0', 'button_A1', 'door_A0', 'door_A1', 'door_A2']],
};
const USED = {
    'both placed': [[BUTTON, DOOR], []],
    'only the door left': [[BUTTON, DOOR, NO_BUTTON], []],
    'the door placed again': [[BUTTON, DOOR, NO_BUTTON, NO_DOOR, DOOR], []],
    'a trap still waits': [[BUTTON, NO_BUTTON], [TRAP, FAR]],
    'a pulser still waits': [[BUTTON, NO_BUTTON], [PULSER, FAR]],
    'a new door still waits': [[BUTTON, NO_BUTTON], [NEW_DOOR, FAR]],
    'a key door needs an item of that name': [[BUTTON, NO_BUTTON], [KEY_DOOR]],
    'an entry gate names the door': [[BUTTON, NO_BUTTON], [(p) => { p.entry_gates = [{ x: 5, y: 1, dir: 'E', gate: 'door_A0' }]; }]],
    'a hand rule covers the door': [[BUTTON, NO_BUTTON], [(p) => { p.hand_rules = [{ id: 'h', covers: [{ lib: 'obstacleLib', id: 'door_A0' }] }]; }]],
    'a third dead button with the same signal': [[BUTTON, NO_BUTTON], [(p) => { p.buttonLib.button_A7 = { ...p.buttonLib.button_A0 }; }]],
    'a third dead door with the same signal': [[BUTTON, NO_BUTTON], [(p) => { p.obstacleLib.door_A7 = { ...p.obstacleLib.door_A0, id: 'door_A7' }; }]],
};

describe('records nothing uses are not judged', () => {
    it.each(Object.keys(UNUSED))('%s', (name) => {
        const [ops, tweaks, want] = UNUSED[name];
        const p = roomOf(ops, tweaks);
        const bytes = JSON.stringify(p);
        expect(skipped(p)).toEqual(want);
        expect(exportVerdictsOf(p).refusals).toEqual([]);
        expect(JSON.stringify(p)).toBe(bytes); // ⛔ read only
        const rest = structuredClone(p);
        for (const { lib, id } of unusedGuardRecords(p)) delete rest[lib][id];
        expect(exitsOf(p)).toBe(exitsOf(rest));
        const rule = engineRulesOf(p).exits.get('exit_0');
        const { cells } = truthCells(deserializeMazeWorld(p), new Set());
        expect(evaluateRuleAgainstInventory(rule, new Set()) && !cells.has('8,1')).toBe(false);
    });
});

describe('records something uses still refuse, and M29 says why', () => {
    it.each(Object.keys(USED))('%s', (name) => {
        const [ops, tweaks] = USED[name];
        const p = roomOf(ops, tweaks);
        expect(skipped(p)).toEqual([]);
        const said = exportVerdictsOf(p).refusals.map((r) => r.detail).filter(Boolean).join(' | ');
        expect(said).toContain('"door_A0": this door belongs to an older kind of button, which the export cannot describe; replace both with the Button and Door tools');
    });

    it('an unplaced record of an unknown kind refuses as before', () => {
        const p = roomOf([], [(q) => { (q.obstacleLib ??= {}).zz = { id: 'zz', kind: 'mystery', clear_set: [] }; }]);
        expect(skipped(p)).toEqual([]);
        expect(exportVerdictsOf(p).refusals.map((r) => r.detail)).toContain('"zz" is claimed by no feature\'s edit half');
    });
});
