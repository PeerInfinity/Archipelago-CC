/**
 * Test helper (not a test): a small shared level world for the loop-mode gate on an in-world crossing, as a rules.json
 * made in memory. Nothing here is committed data.
 *
 * Region A owns the columns x = 1..4, region B the columns x = 5..7, so EVERY step east from x = 4 is a crossing A -> B,
 * and each row holds one thing that such a step would change:
 *   P  entrance (A)      B  a block, pushed on by the step      c  a chest: an obstacle anybody can step onto, with an event
 *   i  an item (a location of B)      X  an exit B -> Out      D  a door that needs the Key      L  a latching button with an event
 * The world has an item action, so the player has a facing: walking down column 4 leaves them facing S.
 */
import { makeRulesJsonScaffold } from '../shared/rulesJsonBuilder.js';
import { SWORD_ACTION_LIB, SWORD } from './mazeItemActions.fixtures.js';

export const CROSS_GATE_ROWS = Object.freeze([
    '#########',
    '#P...B..#',
    '#....c..#',
    '#....i..#',
    '#....X..#',
    '#....D..#',
    '#....L..#',
    '#########',
]);
/** The row (y) of each thing on the crossing column. */
export const LANE = Object.freeze({ block: 1, chest: 2, item: 3, exit: 4, door: 5, latch: 6 });
export const CHEST_EVENT = 'X flag: chest opened';
export const LATCH_EVENT = 'X flag: latch pressed';
export const ITEM_LOCATION = 'Spot in B';
export const KEY = 'Key';
export const GAME_NAME = 'Cross Gate';

export function crossGatePayload() {
    const at = (ch) => CROSS_GATE_ROWS.flatMap((r, y) => [...r].flatMap((c, x) => (c === ch ? [{ x, y }] : [])));
    const inside = (y) => y > 0 && y < CROSS_GATE_ROWS.length - 1;
    return {
        width: CROSS_GATE_ROWS[0].length,
        height: CROSS_GATE_ROWS.length,
        tiles: CROSS_GATE_ROWS.flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0))),
        entrance: at('P')[0],
        exits: at('X').map((c) => ({ exit_id: 'B -> Out', exitName: 'B -> Out', targetRegion: 'Out', ...c })),
        obstacles: [...at('c').map((c) => ({ ...c, id: 'chest' })), ...at('D').map((c) => ({ ...c, id: 'door' }))],
        obstacleLib: {
            chest: { id: 'chest', name: 'chest', clear_set_type: 'rule', clear_rule: { rule: 'True_' }, events: [{ name: CHEST_EVENT }] },
            door: { id: 'door', name: 'door', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: KEY } } },
        },
        items: at('i').map((c) => ({ ...c, id: KEY, locationName: ITEM_LOCATION })),
        itemLib: { [KEY]: { kind: 'item' } },
        blocks: at('B'),
        buttons: at('L').map((c) => ({ ...c, id: 'latch' })),
        buttonLib: { latch: { kind: 'button', holds: 'sw_L', latch: { event: LATCH_EVENT } } },
        action_lib: structuredClone(SWORD_ACTION_LIB),
        shared_world: {
            key: 'cross-gate',
            regions: ['A', 'B'],
            rows: CROSS_GATE_ROWS.map((r, y) => (inside(y) ? '.AAAABBB.' : '.'.repeat(r.length))),
            entrances: { A: { x: 1, y: 1 }, B: { x: 7, y: 1 } },
            links: { 'A>B': 'A -> B', 'B>A': 'B -> A' },
        },
    };
}

/** The world as a rules.json: Menu -> A; A and B share the level (carrier A); Out is a plain room with an exit back. */
export function crossGateRules() {
    const out = makeRulesJsonScaffold({ gameName: GAME_NAME, gameDirectory: 'cross_gate', worldClassName: 'CrossGate' });
    const event = (name) => ({ name, id: null, event_kind: 'game_state', item: { name, player: 1 } });
    out.regions['1'] = {
        Menu: { name: 'Menu', exits: [{ name: 'GameStart', connected_region: 'A' }], locations: [] },
        A: { name: 'A', exits: [{ name: 'A -> B', connected_region: 'B' }], locations: [] },
        B: {
            name: 'B',
            exits: [{ name: 'B -> A', connected_region: 'A' }, { name: 'B -> Out', connected_region: 'Out' }],
            locations: [{ name: ITEM_LOCATION, id: 1, item: { name: KEY, player: 1 } }, event(CHEST_EVENT), event(LATCH_EVENT)],
        },
        Out: { name: 'Out', exits: [{ name: 'Out -> B', connected_region: 'B' }], locations: [] },
    };
    const names = [KEY, SWORD];
    out.items['1'] = Object.fromEntries(names.map((n, i) => [n, { name: n, id: 3000 + i, groups: [], advancement: true }]));
    out.itempool_counts['1'] = { [KEY]: 1, [SWORD]: 0 };
    out.game_info['1'].completion_condition = { type: 'item_check', item: KEY };
    out.preset_sidecars = {
        1: {
            A: { substrate: 'maze', shared_world: 'cross-gate', playable_payload: crossGatePayload() },
            B: { substrate: 'maze', shared_world: 'cross-gate' },
            Out: {
                substrate: 'maze',
                playable_payload: {
                    width: 4, height: 3, tiles: [...'############'].map((_, i) => (i === 5 || i === 6 ? 0 : 1)), entrance: { x: 2, y: 1 },
                    exits: [{ exit_id: 'Out -> B', exitName: 'Out -> B', targetRegion: 'B', x: 1, y: 1 }],
                },
            },
        },
    };
    return out;
}
