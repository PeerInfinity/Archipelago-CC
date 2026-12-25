/** Which refused step of a replay an item could open (⚖ the maintainer 2026-12-25, 589ab95d). The waiting itself: `nesMaze/nesMazeReplayWait.test.js`. */
import { describe, expect, it } from 'vitest';
import { createState, createWorld, setTile, TILE_WALL } from './mazeRoomEngine.js';
import { itemActionPicture, SWORD } from './mazeItemActions.fixtures.js';
import { anItemCouldOpen } from './mazeReplayWait.js';

/** The player at 1,1; `lib` on 2,1. */
function facing(lib, more = {}) {
    const w = Object.assign(createWorld(5, 3, { entrance: { x: 1, y: 1 } }), more);
    if (lib) { w.obstacleLib = { ...w.obstacleLib, door: { id: 'door', ...lib } }; w.obstacles.set('2,1', 'door'); }
    return w;
}
const east = { actionType: 'move', actionId: 'E' };
const ask = (world, entry = east, inventory = new Set(), evaluateRule = undefined) => anItemCouldOpen(world, createState(world), entry, { inventory, evaluateRule });
const KEYED = { clear_set_type: 'combo_list', clear_set: [['key']] };
const RULED = { clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'key' } } };

describe('a step an item could open', () => {
    it.each([['Set', new Set()], ['Map', new Map()]])('a door with a key, by its list or by a rule; not once it is open (%s)', (_kind, none) => {
        const held = none instanceof Map ? new Map([['key', 1]]) : new Set(['key']);
        for (const lib of [KEYED, RULED]) {
            expect([ask(facing(lib), east, none), ask(facing(lib), east, held)]).toEqual([true, false]);
            expect(none.size).toBe(0);
        }
        expect([ask(facing(RULED), east, none, () => false), ask(facing(RULED), east, none, () => true)]).toEqual([true, false]);
    });
    it('a use of an item the player lacks', () => {
        const w = itemActionPicture(['######', '#Pr..X', '#....#', '######']), id = Object.keys(w.actionLib)[0], use = { actionType: 'use', actionId: id };
        expect([ask(w, use), ask(w, use, new Set([SWORD]))]).toEqual([true, false]);
    });
});

describe('a step no item opens', () => {
    it('an open floor, a wall, a door nothing opens', () => {
        const wall = facing(null);
        setTile(wall, 2, 1, TILE_WALL);
        expect([ask(facing(null)), ask(wall), ask(facing({ clear_set_type: 'combo_list', clear_set: [] }))]).toEqual([false, false, false]);
    });
    it('a door held by a button, alone or with a key', () => {
        const buttonLib = { plate: { kind: 'button', holds: 'sw' } };
        for (const clear_set of [[['sw']], [['key', 'sw']]]) expect(ask(facing({ clear_set_type: 'combo_list', clear_set }, { buttonLib }))).toBe(false);
    });
    it('one that was refused when it was recorded', () => {
        for (const params of [{ refused: true }, { exitRefused: true }]) expect(ask(facing(KEYED), { ...east, params })).toBe(false);
    });
});
