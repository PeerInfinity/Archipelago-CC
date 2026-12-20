/**
 * Test helper (not a test; nes-maze-rom S13): a small maze world whose items were shuffled, as rules.json made in memory.
 *
 * One corridor, the player starting in the middle (Key is a step down, so no row has more than three location sprites):
 *
 *     Gem · Other · START · [red door] · Goal
 *     Key
 *
 * Each cell's payload still names the item its room was generated with (`OLD_ITEM`); AP placed others:
 *   Other  another player's `key_red` (the name of this player's own key), on a cell generated with `key_red`
 *   Gem    this player's `gem`, on a cell generated with `key_red`
 *   Key    this player's `key_red`, on a cell generated with `gem`
 *   Goal   this player's `victory`, which is the goal
 * So the door opens at Key and at no other cell; a reader of the old items, or one that takes another player's item
 * for its own, opens it too early.
 */
import { makeRulesJsonScaffold } from '../shared/rulesJsonBuilder.js';

export const ROOM = 'corridor';
export const KEY = 'key_red';
export const GEM = 'gem';
export const GOAL = 'victory';
export const START_X = 3;
export const DOOR_X = 4;
/** location → { x, y, old: the payload's item, item: AP's, player } */
export const PLACES = Object.freeze({
    Key: { x: 1, y: 2, old: GEM, item: KEY, player: 1 },
    Gem: { x: 1, y: 1, old: KEY, item: GEM, player: 1 },
    Other: { x: 2, y: 1, old: KEY, item: KEY, player: 2 },
    Goal: { x: 5, y: 1, old: GOAL, item: GOAL, player: 1 },
});
const WIDTH = 7;
const HEIGHT = 4;

/** @param {{ places?: object }} [o] other placements (same shape as PLACES) */
export function shuffledRules({ places = PLACES } = {}) {
    const rules = makeRulesJsonScaffold({ gameName: 'Shuffled Corridor', gameDirectory: 'shuffled_corridor', worldClassName: 'ShuffledCorridor', startRegions: ['Menu'] });
    const list = Object.entries(places);
    rules.player_names = { 1: 'One', 2: 'Two' };
    rules.items = { 1: Object.fromEntries([KEY, GEM, GOAL].map((n, i) => [n, { name: n, id: 101 + i, groups: [], classification: 'progression', type: null, max_count: 1 }])) };
    rules.itempool_counts = { 1: { [KEY]: 1, [GEM]: 1, [GOAL]: 1 } };
    rules.game_info = { 1: { completion_condition: { type: 'item_check', item: GOAL } } };
    rules.regions = {
        1: {
            Menu: { name: 'Menu', locations: [], exits: [{ name: 'GameStart', connected_region: ROOM, access_rule: { rule: 'True_' } }] },
            [ROOM]: {
                name: ROOM,
                exits: [],
                locations: list.map(([name, p], i) => ({
                    name,
                    id: 1 + i,
                    access_rule: p.x > DOOR_X ? { rule: 'Has', args: { item_name: KEY } } : { rule: 'True_' },
                    item: { name: p.item, player: p.player },
                })),
            },
        },
    };
    const open = (x, y) => (y === 1 && x > 0 && x < WIDTH - 1) || (x === PLACES.Key.x && y === PLACES.Key.y);
    const tiles = Array.from({ length: WIDTH * HEIGHT }, (_, i) => (open(i % WIDTH, Math.floor(i / WIDTH)) ? 0 : 1));
    rules.preset_sidecars = {
        1: {
            [ROOM]: {
                substrate: 'maze',
                playable_payload: {
                    width: WIDTH, height: HEIGHT, tiles,
                    entrance: { x: START_X, y: 1 },
                    exits: [],
                    obstacles: [{ x: DOOR_X, y: 1, id: 'door_red' }],
                    items: list.map(([name, p]) => ({ x: p.x, y: p.y, id: p.old, locationName: name })),
                },
            },
        },
    };
    rules.sphere_log = [['Other', 'Gem', 'Key'], ['Goal']].map((names, i) => ({
        type: 'state_update', sphere_index: i + 1, player_data: { 1: { sphere_locations: names } },
    }));
    return rules;
}
