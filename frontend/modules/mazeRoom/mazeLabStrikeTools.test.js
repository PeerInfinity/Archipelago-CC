/**
 * ⛓⛓ F4 lab-maze-strike-family — the lab's strike tools (`mazeLabStrikeTools`): the labels and lines by EXACT text (⚖ the
 * maintainer 3e17f274-d2f4-4f83-b3bd-a7f900c4da6a, 2026-12-16, Q2: T1–T30 exactly), the op each click builds, and the
 * lines after a press that cost the room something.
 */
import { describe, expect, it } from 'vitest';

import { applyEditOp } from './mazeRoomEditor.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { cloneWorld, serializeMazeLevel } from './procgenMaze.js';
import { createLabFeatureTool } from './mazeLabFeatureTools.js';
import {
    STRIKE_KEYS, STRIKE_TOOLS, STRIKE_TOOL_LABELS, STRIKE_TOOL_TEXTS, addedItemChoices, createLabStrikeTool, drawStrikeStances, signalChoices,
    strikeItemChoices, strikeLinesAfter,
} from './mazeLabStrikeTools.js';
import { MAZE_DERIVATION_STATUS } from './mazeDerivationStatus.js';
import { room } from './mazeDerivationStatus.fixture.js';
import { FORCED_PUSH_ROOMS } from './mazeForcedPush.fixture.js';

const ROWS = ['########', '#P.....X', '#......#', '#......#', '########'];
const fresh = (extra = {}, legend = {}, rows = ROWS) => deserializeMazeWorld(room(rows, legend, extra));
const bytes = (w) => JSON.stringify(serializeMazeLevel(w));
/** Click (x, y) with `t`; the op applied to `w`. Returns `{refused}` or the editor's result. */
const click = (t, w, x, y) => {
    const op = t.opAt(w, x, y);
    return op?.refused ? op : applyEditOp(w, op);
};
const armed = (kind, strike = { action: null, item: 'Sword' }) => { const t = createLabStrikeTool(); t.arm(kind); t.pick(strike); return t; };

describe('the labels and texts, by exact text', () => {
    it('T1–T11', () => {
        expect(STRIKE_TOOLS.map((t) => [t.kind, t.label])).toEqual([
            ['rock', 'Breakable rock'], ['pole', 'Light pole'], ['rope', 'Rope'], ['stance', 'Strike stance'], ['block', 'Block kind'],
        ]);
        expect({ ...STRIKE_TOOL_LABELS, sameSignal: STRIKE_TOOL_LABELS.sameSignal('door at (4,1)') }).toEqual({
            rock: 'Breakable rock', pole: 'Light pole', rope: 'Rope', stance: 'Strike stance', block: 'Block kind', item: 'Strike item',
            key: 'Key', otherItem: 'Other item…', facing: 'Strike facing', signal: 'Signal', newSignal: 'new signal',
            sameSignal: 'same as door at (4,1)', walked: 'Pushed by walking', struck: 'Pushed by a strike',
            // ⚖ the maintainer 0a8311ba-1e08-483f-9487-9e9420825bd4, 2026-12-16
            addItem: 'Add strike item', removeItem: 'Remove strike item',
        });
        expect(STRIKE_KEYS.map((k) => k.label)).toEqual(['Z', 'X', 'C', 'V', 'automatic']);
    });
    it('T13, T17–T19', () => {
        expect(STRIKE_TOOL_TEXTS.stanceHint).toBe('Select a rock or pole, then click the tile the player strikes from.');
        expect(STRIKE_TOOL_TEXTS.signalGone('rope at (3,2)', 'arrow trap at (3,0)'))
            .toBe('The rope at (3,2) is gone, and nothing else sends its signal. Still waiting for it: arrow trap at (3,0).');
        expect(STRIKE_TOOL_TEXTS.stricter('entry gate at (3,1)')).toBe('⚠ With strike items or blocks in a room, the exported rules '
            + 'can ask for more than the room really needs. Here that can happen because of: entry gate at (3,1).');
        expect(STRIKE_TOOL_TEXTS.refused('rope at (3,2)'))
            .toBe('⚠ This room cannot be exported as it is now, because of: rope at (3,2). Press REPORT to see why.');
    });
    it('T25, T30: the two reasons in the derivation table', () => {
        for (const id of ['rope', 'light_pole']) {
            const { priced } = MAZE_DERIVATION_STATUS[id];
            expect(priced.true.why).toBe('it may already be open from an earlier visit, and would then set off an arrow trap or a pulser; the exported rules cannot describe that');
            expect(priced.false.true.why).toBe('it may already be open from an earlier visit, and the exported rules do not count on that');
        }
    });
});

describe('the op a click builds', () => {
    it('no strike item chosen: T12, and the room never holds a rock without one', () => {
        for (const kind of ['rock', 'pole', 'rope']) expect(armed(kind, null).opAt(fresh(), 3, 2)).toEqual({ refused: 'Choose a strike item first.' });
        const t = armed('block', null);
        t.struckBlock = true;
        expect(t.opAt(fresh(), 3, 2)).toEqual({ refused: 'Choose a strike item first.' });
    });
    it('a rock closes its ids; a second rock with the same item shares its strike', () => {
        const w = fresh();
        const t = armed('rock');
        t.key = 'z';
        expect(t.opAt(w, 3, 2)).toEqual({ op: 'setStruck', x: 3, y: 2, feature: 'rock', action: 'strike_1', item: 'Sword', key: 'z', id: 'rock_1' });
        click(t, w, 3, 2);
        expect(t.opAt(w, 5, 2)).toEqual({ op: 'setStruck', x: 5, y: 2, feature: 'rock', action: 'strike_1', id: 'rock_2' });
    });
    it('a click on a strike thing selects it (nothing changes, T15 is said), and its form edits its strike item', () => {
        const w = fresh();
        const t = armed('rock');
        click(t, w, 3, 2);
        const before = bytes(w);
        expect(click(t, w, 3, 2)).toMatchObject({ ok: true, description: 'The strike item is now Sword, on key automatic. It is used by: rock at (3,2).' });
        expect(bytes(w)).toBe(before);
        expect(t.selectedIn(w)).toEqual({ x: 3, y: 2, id: 'rock_1', kind: 'rock', actions: ['strike_1'] });
        applyEditOp(w, t.strikeItemOp(w, 'strike_1', { item: 'Fire' }));
        applyEditOp(w, t.strikeItemOp(w, 'strike_1', { key: 'v' }));
        expect(w.actionLib.strike_1).toMatchObject({ item: 'Fire', key: 'v' });
    });
    it('a rope grows from its last or selected tile; a click apart starts another; a drag is one rope', () => {
        const w = fresh();
        const t = armed('rope');
        click(t, w, 2, 2);
        click(t, w, 3, 2);
        click(t, w, 5, 3);
        expect([...w.obstacles]).toEqual([['2,2', 'rope_1'], ['3,2', 'rope_1'], ['5,3', 'rope_2']]);
        click(t, w, 2, 2);
        click(t, w, 2, 3);
        expect(w.obstacles.get('2,3')).toBe('rope_1');
        const drag = fresh();
        const u = armed('rope');
        const ops = [[2, 2], [3, 2], [4, 2]].map(([x, y]) => u.opAt(drag, x, y));
        for (const op of ops) expect(applyEditOp(drag, op).ok).toBe(true);
        expect([...drag.obstacles.values()]).toEqual(['rope_1', 'rope_1', 'rope_1']);
    });
    it('a drag of rocks is one rock per tile', () => {
        const w = fresh();
        const t = armed('rock');
        for (const op of [[2, 2], [3, 2]].map(([x, y]) => t.opAt(w, x, y))) expect(applyEditOp(w, op).ok).toBe(true);
        expect([...w.obstacles.values()]).toEqual(['rock_1', 'rock_2']);
    });
    it('the stance tool: T13 with nothing selected or a rope; then a click adds, the same click removes', () => {
        const w = fresh();
        click(armed('rock'), w, 3, 2);
        click(armed('rope'), w, 5, 2);
        const t = armed('stance');
        expect(t.opAt(w, 2, 2)).toEqual({ refused: STRIKE_TOOL_TEXTS.stanceHint });
        expect(t.opAt(w, 5, 2)).toEqual({ refused: STRIKE_TOOL_TEXTS.stanceHint });
        click(t, w, 3, 2);
        t.dir = 'E';
        expect(t.opAt(w, 2, 2)).toEqual({ op: 'setStance', x: 2, y: 2, dir: 'E', of: '3,2', action: 'strike_1' });
        click(t, w, 2, 2);
        expect(t.opAt(w, 2, 2).op).toBe('clearStance');
    });
    it('a block: walked or struck; a struck one clicked again is selected', () => {
        const w = fresh();
        const t = armed('block');
        click(t, w, 3, 2);
        t.struckBlock = true;
        click(t, w, 4, 2);
        expect([...w.blocks]).toEqual([['3,2', 'walk'], ['4,2', 'struck_1']]);
        expect(t.opAt(w, 4, 2).op).toBe('setStrikeItem');
        expect(t.selectedIn(w)).toMatchObject({ kind: 'block', actions: ['strike_1'] });
        expect(click(t, w, 3, 2)).toMatchObject({ ok: true, description: 'The block at (3,2) is now pushed by a strike with Sword.' });
        expect(w.blocks.get('3,2')).toBe('struck_1');
    });
    it('one tool at a time: arming a strike tool drops the exit tool, and back', () => {
        const f = createLabFeatureTool();
        f.arm('exit');
        f.arm('rope');
        expect([f.armed, f.strike.armed]).toEqual(['rope', 'rope']);
        f.arm('gate');
        expect([f.armed, f.strike.armed]).toEqual(['gate', null]);
        f.arm(null);
        expect(f.opAt(fresh(), 2, 2)).toBeNull();
    });
});

describe('the choices', () => {
    it('strike items: the room\'s own, then its items; never a signal', () => {
        const w = fresh();
        click(armed('pole', { action: null, item: 'Wand' }), w, 3, 2);
        w.itemLib = { pole_1_lit: {}, Fire: {}, Wand: {} };
        expect(strikeItemChoices(w)).toEqual([{ action: 'strike_1', item: 'Wand', label: 'Wand' }, { action: null, item: 'Fire', label: 'Fire' }]);
    });
    it('a name of the room\'s library is shown with its id; the value is the id', () => {
        const w = fresh();
        click(armed('pole', { action: null, item: 'wand' }), w, 3, 2);
        w.itemLib = { wand: { name: 'Magic Wand' }, fire: { name: 'Fire' } };
        expect(strikeItemChoices(w)).toEqual([{ action: 'strike_1', item: 'wand', label: 'Magic Wand (wand)' }, { action: null, item: 'fire', label: 'Fire (fire)' }]);
    });
    const trapRoom = (pulser) => fresh({
        obstacleLib: { dr: { id: 'dr', kind: 'door', clear_set: [['lit']] } },
        ...(pulser ? { pulsers: [{ x: 3, y: 0, token: 'beat', reach: [{ x: 3, y: 1 }] }] } : {}),
        trapLib: { t: { kind: 'arrow_trap', active: 'shot', fires: 'while_active' } }, traps: [{ x: 4, y: 0, id: 't', lane: [{ x: 4, y: 1 }] }],
    }, { D: { obstacle: 'dr' }, Q: { wall: true } }, ['########', '#P.....X', '#....D.#', '#......#', '########']);
    it('signals: a new one, or one a trap or door waits for; never a pulser\'s, which the engine would refuse', () => {
        const labels = signalChoices(trapRoom(true)).map((c) => c.label);
        expect(labels[0]).toBe('new signal');
        expect(labels).toContain('same as arrow trap at (4,0)');
        expect(signalChoices(trapRoom(true)).map((c) => c.value)).not.toContain('beat');
        const w = trapRoom(true);
        const r = applyEditOp(w, { op: 'setStruck', x: 2, y: 3, feature: 'rope', action: 's', item: 'Sword', key: null, signal: 'beat' });
        // ⛓ F5 (⚖ the maintainer 4efacdbf, 2026-12-19): the op refuses it too, for a paste; the engine's loader would refuse the room
        expect([r.ok, r.description]).toEqual([false, 'A pulser cannot listen to a rope or a light pole.']);
        expect(applyEditOp(w, { op: 'setStruck', x: 2, y: 3, feature: 'rope', action: 's', item: 'Sword', key: null }).ok).toBe(true);
        const apart = JSON.stringify(serializeMazeLevel(w));
        expect(() => deserializeMazeWorld(JSON.parse(apart))).not.toThrow();
        expect(apart).toContain('rope_1_cut');
        expect(() => deserializeMazeWorld(JSON.parse(apart.replaceAll('rope_1_cut', 'beat')))).toThrow(/pulser/);
    });
});

describe('the lines after a press', () => {
    const press = (w, op) => { const before = cloneWorld(w); const r = applyEditOp(w, op); expect(r.ok, r.description).toBe(true); return strikeLinesAfter(before, w, r.op); };
    it('T17: the last sender goes and an arrow trap, a door and an entry gate still wait', () => {
        const w = fresh({
            obstacleLib: { dr: { id: 'dr', kind: 'door', clear_set: [['T']] } }, entry_gates: [{ x: 5, y: 1, dir: 'E', gate: 'dr' }],
            trapLib: { t: { kind: 'arrow_trap', active: 'T', fires: 'unless_active' } }, traps: [{ x: 4, y: 0, id: 't', lane: [{ x: 4, y: 1 }] }],
        }, { D: { obstacle: 'dr' } }, ['########', '#P.....X', '#....D.#', '#......#', '########']);
        for (const x of [2, 3]) press(w, { op: 'setStruck', x, y: 3, feature: 'rope', action: 'strike_1', item: 'Sword', key: null, id: `rope_${x}`, signal: 'T' });
        expect(press(w, { op: 'clearEntity', x: 2, y: 3 })).toEqual([]);
        const lines = press(w, { op: 'clearEntity', x: 3, y: 3 });
        expect(lines[0]).toBe('The rope at (3,3) is gone, and nothing else sends its signal. Still waiting for it: '
            + 'arrow trap at (4,0), door at (5,2), entry gate at (5,1).');
    });
    const gated = () => fresh({ obstacleLib: { climb: { id: 'climb', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Feather' } } } }, entry_gates: [{ x: 3, y: 1, dir: 'E', gate: 'climb' }] });
    it('T18: once, when a rock or a block makes a room with a gated entry gate priced; never for a one-way', () => {
        const rock = { op: 'setStruck', x: 4, y: 2, feature: 'rock', action: 'strike_1', item: 'Sword', key: null };
        const w = gated();
        expect(press(w, rock)).toEqual([STRIKE_TOOL_TEXTS.stricter('entry gate at (3,1)')]);
        expect(press(w, { ...rock, x: 5 })).toEqual([]);
        expect(press(gated(), { op: 'setBlock', x: 4, y: 2 })).toEqual([STRIKE_TOOL_TEXTS.stricter('entry gate at (3,1)')]);
        expect(press(fresh({ entry_gates: [{ x: 3, y: 1, dir: 'E', gate: null }] }), rock)).toEqual([]);
    });
    it('T19: only when the press adds a reason to refuse the export, and only for a press that can', () => {
        const trap = () => fresh({ trapLib: { t: { kind: 'arrow_trap', active: 'T', fires: 'while_active' } }, traps: [{ x: 4, y: 0, id: 't', lane: [{ x: 4, y: 1 }] }] });
        const w = trap();
        const rock = { op: 'setStruck', x: 3, y: 2, feature: 'rock', action: 'strike_1', item: 'Sword', key: null };
        press(w, rock);
        // the trap room is priced now; the last strike feature going leaves it unpriced, where a trap refuses
        const lines = press(w, { op: 'clearEntity', x: 3, y: 2 });
        expect(lines).toEqual([STRIKE_TOOL_TEXTS.refused('arrow trap at (4,0)')]);
        const s = trap();
        expect(strikeLinesAfter(s, s, { op: 'setTile', x: 2, y: 2, tile: 'wall' })).toEqual([]);
    });
    it('T19: a block a needed strike could knock through a key door is named by its starting tile', () => {
        const before = deserializeMazeWorld(structuredClone(FORCED_PUSH_ROOMS.find(([n]) => n === 'a key door')[1]));
        before.obstacles.delete('3,2');
        const after = cloneWorld(before);
        after.obstacles.set('3,2', 'door_blue');
        const op = { op: 'setStruck', x: 2, y: 1, feature: 'rope' };
        expect(strikeLinesAfter(before, after, op)).toEqual(['⚠ This room cannot be exported as it is now, because of: block at (2,2). Press REPORT to see why.']);
        expect(strikeLinesAfter(after, after, op)).toEqual([]);
    });
    it('T19: "Add strike item" on the rope can be what makes the block\'s strike a needed one', () => {
        const payload = structuredClone(FORCED_PUSH_ROOMS.find(([n]) => n === 'a key door')[1]);
        payload.action_lib.spear = { ...payload.action_lib.sword, item: 'Spear' };
        payload.obstacleLib.r.struck_by = ['spear'];
        const w = deserializeMazeWorld(payload);
        expect(press(w, { op: 'setStruckBy', x: 2, y: 1, action: 'sword', on: true }))
            .toEqual(['⚠ This room cannot be exported as it is now, because of: block at (2,2). Press REPORT to see why.']);
    });
});

it('the selected rock\'s stances are drawn, one arrow each; nothing for a rope or no selection', () => {
    const w = fresh();
    const t = armed('rock');
    click(t, w, 3, 2);
    click(t, w, 3, 2);
    for (const [x, y, dir] of [[2, 2, 'E'], [3, 3, 'N']]) applyEditOp(w, { op: 'setStance', x, y, dir, of: '3,2', action: 'strike_1' });
    const calls = [];
    const ctx = new Proxy({}, { get: (_, k) => (...a) => calls.push([k, ...a]), set: () => true });
    expect(drawStrikeStances(ctx, w, t.selectedIn(w), { tilePx: 30 })).toBe(2);
    expect(calls.filter(([k]) => k === 'fill')).toHaveLength(2);
    expect(drawStrikeStances(ctx, w, null, { tilePx: 30 })).toBe(0);
});

describe('one strike item more or fewer (⚖ the maintainer 0a8311ba, 2026-12-16)', () => {
    const picked = () => {
        const w = fresh({}, {});
        click(armed('rock'), w, 3, 2);
        click(armed('pole', { action: null, item: 'Wand' }), w, 5, 2);
        w.itemLib = { Fire: {}, Sword: {}, Wand: {} };
        const t = armed('rock', null);
        click(t, w, 3, 2);
        return { w, t };
    };
    it('Add: T12 with nothing chosen; a new item takes the key; a chosen one keeps its own', () => {
        const { w, t } = picked();
        expect(t.addItemOp(w)).toEqual({ refused: 'Choose a strike item first.' });
        t.pickAdded(w, { action: null, item: 'Fire' });
        t.addedKey = 'v';
        expect(t.addItemOp(w)).toEqual({ op: 'setStruckBy', x: 3, y: 2, action: 'strike_3', item: 'Fire', key: 'v', on: true });
        t.pickAdded(w, { action: 'strike_2', item: 'Wand' });
        expect(t.addItemOp(w)).toEqual({ op: 'setStruckBy', x: 3, y: 2, action: 'strike_2', on: true });
    });
    it('a typed name the room strikes with is that strike; one the thing has changes nothing and says nothing', () => {
        const { w, t } = picked();
        t.pickAdded(w, { action: null, item: 'Wand' });
        expect(t.added.action).toBe('strike_2');
        t.pickAdded(w, { action: null, item: 'Sword' });
        const before = bytes(w);
        expect(applyEditOp(w, t.addItemOp(w))).toMatchObject({ ok: true, description: '' });
        expect(bytes(w)).toBe(before);
    });
    it('what is offered: the room\'s other strikes and its items, less those the thing has', () => {
        const { w } = picked();
        expect(addedItemChoices(w, ['strike_1'])).toEqual([{ action: 'strike_2', item: 'Wand', label: 'Wand' }, { action: null, item: 'Fire', label: 'Fire' }]);
        // ⛓ the same item under another strike of the room is an item the thing already has
        w.actionLib = { ...w.actionLib, twin: { ...w.actionLib.strike_1 } };
        expect(addedItemChoices(w, ['strike_1']).map((c) => c.label)).toEqual(['Wand', 'Fire']);
    });
    it('Remove names the item beside it; neither button for a block or with nothing selected', () => {
        const { w, t } = picked();
        expect(t.removeItemOp(w, 'strike_1')).toEqual({ op: 'setStruckBy', x: 3, y: 2, action: 'strike_1', on: false });
        t.selected = null;
        expect([t.addItemOp(w), t.removeItemOp(w, 'strike_1')]).toEqual([null, null]);
        const b = armed('block');
        b.struckBlock = true;
        click(b, w, 4, 3);
        click(b, w, 4, 3);
        expect(b.selectedIn(w).kind).toBe('block');
        expect([b.addItemOp(w), b.removeItemOp(w, 'strike_1')]).toEqual([null, null]);
    });
    it('what is chosen goes with the selection and the tool', () => {
        const { w, t } = picked();
        t.pickAdded(w, { action: null, item: 'Fire' });
        click(t, w, 5, 2);
        expect(t.added).toBeNull();
        t.pickAdded(w, { action: null, item: 'Fire' });
        t.arm('pole');
        expect(t.added).toBeNull();
    });
    it('the lines that follow a strike press follow these too (T18 is not repeated; a room priced already stays so)', () => {
        const { w, t } = picked();
        const before = cloneWorld(w);
        t.pickAdded(w, { action: null, item: 'Fire' });
        const r = applyEditOp(w, t.addItemOp(w));
        expect(strikeLinesAfter(before, w, r.op)).toEqual([]);
    });
});

describe('the Strike stance tool picks which item its stances are for (⚖ the maintainer fb4e95e6-8280-4ae5-bf4f-adb42f636050, 2026-12-16)', () => {
    const two = () => {
        const w = fresh();
        click(armed('rock'), w, 3, 2);
        applyEditOp(w, { op: 'setStruckBy', x: 3, y: 2, action: 'strike_2', on: true, item: 'Fire', key: null });
        const t = armed('stance', null);
        click(t, w, 3, 2);
        return { w, t };
    };
    it('the first by default; the second when picked; the arrows are that item\'s only', () => {
        const { w, t } = two();
        t.dir = 'E';
        expect(t.stanceActionIn(w)).toBe('strike_1');
        expect(click(t, w, 2, 2).description).toBe('The rock at (3,2) can now be struck from (2,2) facing E with Sword.');
        t.stanceItem = 'strike_2';
        expect(t.opAt(w, 2, 2)).toMatchObject({ op: 'setStance', action: 'strike_2' }); // ⛓ the first one's stance there is not this one's
        t.dir = 'W';
        expect(click(t, w, 4, 2).description).toBe('The rock at (3,2) can now be struck from (4,2) facing W with Fire.');
        t.dir = 'N';
        click(t, w, 3, 3);
        expect(w.obstacleLib.rock_1.struck_from).toEqual({ strike_1: ['2,2,E'], strike_2: ['4,2,W', '3,3,N'] });
        const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
        const drawn = (action) => drawStrikeStances(ctx, w, t.selectedIn(w), { tilePx: 30, action });
        expect([drawn('strike_1'), drawn('strike_2'), drawn(null)]).toEqual([1, 2, 3]);
        expect(click(t, w, 3, 3).description).toBe('The rock at (3,2) can no longer be struck from (3,3) facing N with Fire.');
    });
    it('no press of this tool is a setStance that changes nothing, so a person never reached the split fixed in `setStance`', () => {
        const { w, t } = two();
        let set = 0;
        for (let round = 0; round < 2; round += 1) {
            for (const item of ['strike_1', 'strike_2']) for (const dir of ['N', 'E', 'S', 'W']) for (let y = 1; y < 4; y += 1) for (let x = 1; x < 7; x += 1) {
                if (x === 3 && y === 2) continue;
                Object.assign(t, { stanceItem: item, dir });
                const before = bytes(w);
                const op = t.opAt(w, x, y);
                expect(op.op).toBe(round === 0 ? 'setStance' : 'clearStance');
                expect(applyEditOp(w, op).ok).toBe(true);
                expect(bytes(w)).not.toBe(before);
                set += 1;
            }
        }
        expect(set).toBe(2 * 2 * 4 * 17);
    });
    it('another selection, or the picked item removed: the first again; no other tool narrows the arrows', () => {
        const { w, t } = two();
        t.stanceItem = 'strike_2';
        applyEditOp(w, { op: 'setStruckBy', x: 3, y: 2, action: 'strike_2', on: false });
        expect(t.stanceActionIn(w)).toBe('strike_1');
        click(t, w, 3, 2);
        expect(t.stanceItem).toBeNull();
        const r = armed('rock');
        click(r, w, 3, 2);
        expect(r.stanceActionIn(w)).toBeNull();
    });
});
