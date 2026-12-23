/**
 * Test helper (not a test): small maze worlds whose locks ask "that room is in logic" (`CanReachRegion`), made in memory, and
 * the real state manager over them.
 */
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { getSnapshot, getStaticGameData } from '../stateManager/core/statePersistence.js';
import { StateManager } from '../stateManager/stateManager.js';

export const has = (item_name, count = 1) => ({ rule: 'Has', args: count === 1 ? { item_name } : { item_name, count } });
export const reached = (region_name) => ({ rule: 'CanReachRegion', args: { region_name } });
export const and = (...children) => ({ rule: 'And', children });
export const or = (...children) => ({ rule: 'Or', children });
export const TRUE = Object.freeze({ rule: 'True_' });

/** One player's regions from `{ region: [[to, rule?], ...] }`, as a rules.json with no rooms. */
export function regionRules(ways, { items = [], player = '1', start = { default: ['Menu'], available: [] }, extra = {} } = {}) {
    const regions = Object.fromEntries(Object.entries(ways).map(([name, list]) => [name, {
        name, locations: [], exits: list.map(([to, rule], i) => ({ name: `${name} ${i} to ${to}`, connected_region: to, ...(rule ? { access_rule: rule } : {}) })),
    }]));
    return {
        schema_version: 3, game_name: 'Reached', game_directory: 'reached', player_names: { [player]: 'Player' },
        regions: { [player]: regions }, start_regions: { [player]: start },
        items: { [player]: Object.fromEntries(items.map((n, i) => [n, { name: n, id: 100 + i, classification: 'progression', groups: ['Everything'] }])) },
        item_groups: { [player]: ['Everything'] }, itempool_counts: { [player]: Object.fromEntries(items.map((n) => [n, 9])) },
        progression_mapping: { [player]: {} }, starting_items: { [player]: [] },
        game_info: { [player]: { game: 'Reached' } }, exporter: { [player]: { assume_bidirectional_exits: true } }, ...extra,
    };
}

/**
 * A world of maze rooms: `{ room: { exits: [{ to, x, y, rule?, back? }], items: [{ item, x, y }] } }`. A rule on an exit is the
 * region exit's rule and the lock on its tile. `ways` adds regions and exits that no room shows.
 */
export function roomRules(rooms, { goal = 'Goal', ways = {}, width = 8, height = 6, spare = [] } = {}) {
    const first = Object.keys(rooms)[0];
    const placed = Object.values(rooms).flatMap((r) => (r.items ?? []).map((i) => i.item));
    const rules = regionRules({ Menu: [[first]], ...ways }, { items: [...new Set([...placed, ...spare])] });
    rules.game_info['1'].completion_condition = { type: 'item_check', item: goal };
    rules.preset_sidecars = { 1: {} };
    let id = 1000;
    for (const [name, room] of Object.entries(rooms)) {
        const exits = [], obstacles = [], obstacleLib = {};
        const region = rules.regions['1'][name] = { name, exits: [], locations: [] };
        for (const e of room.exits ?? []) {
            const exitName = `${name} to ${e.to}`;
            region.exits.push({ name: exitName, connected_region: e.to, access_rule: e.rule ?? TRUE });
            exits.push({
                exit_id: exitName, exitName, x: e.x, y: e.y, targetRegion: e.to, targetExitId: `${e.to} to ${name}`, isBackExit: !!e.back, isTeleporter: true,
                side: e.y === 0 ? 'N' : e.y === height - 1 ? 'S' : e.x === 0 ? 'W' : 'E',
            });
            if (!e.rule) continue;
            const gate = `logic_gate_${obstacles.length}`;
            obstacleLib[gate] = { id: gate, name: 'Logic Gate', color: '#b06eb8', clear_set_type: 'rule', clear_rule: e.rule, display: { mode: 'tree' } };
            obstacles.push({ x: e.x, y: e.y, id: gate });
        }
        const items = (room.items ?? []).map(({ item, x, y }) => {
            const locationName = `${name} ${item}`;
            region.locations.push({ name: locationName, id: id++, access_rule: TRUE, item: { name: item, player: 1, advancement: true, type: 'None' } });
            return { x, y, id: item, locationName };
        });
        rules.preset_sidecars['1'][name] = {
            substrate: 'maze', render_hint: 'maze',
            playable_payload: {
                width, height, tiles: Array(width * height).fill(0), entrance: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
                exits, obstacles, items, obstacleLib, itemLib: {}, fogEnabled: true,
            },
        };
    }
    return rules;
}

/**
 * Hub -KeyB-> A -KeyA-> T, and Hub -KeyA-> B -KeyT-> T: T has two ways in, its old way back leads to B, and the added one to A
 * asks for A's key and "A is in logic".
 */
export const twoWaysRules = () => roomRules({
    Hub: { exits: [{ to: 'A', x: 0, y: 2, rule: has('KeyB') }, { to: 'B', x: 7, y: 2, rule: has('KeyA') }], items: [{ item: 'KeyB', x: 4, y: 1 }] },
    A: { exits: [{ to: 'T', x: 0, y: 2, rule: has('KeyA') }, { to: 'Hub', x: 7, y: 2, rule: has('KeyB'), back: true }], items: [{ item: 'KeyA', x: 4, y: 1 }] },
    B: { exits: [{ to: 'T', x: 0, y: 2, rule: has('KeyT') }, { to: 'Hub', x: 7, y: 2, rule: has('KeyA'), back: true }], items: [{ item: 'KeyT', x: 4, y: 1 }] },
    T: { exits: [{ to: 'B', x: 0, y: 2, rule: has('KeyT'), back: true }, { to: 'A', x: 7, y: 2, rule: and(has('KeyA'), reached('A')), back: true }], items: [{ item: 'Goal', x: 4, y: 1 }] },
});

const quiet = { log() {}, debug() {}, info() {}, warn() {}, error() {} };

/** The real state manager over a document: `held` sets the items, `inLogic()` is its own list, `evaluator()` the maze panel's. */
export function realState(rules, player = '1') {
    const sm = new StateManager(evaluateRule, quiet);
    sm.loadFromJSON(structuredClone(rules), player);
    sm.computeReachableRegions();
    const statics = getStaticGameData(sm);
    const items = Object.keys(rules.items[player]);
    const fresh = () => { sm.invalidateCache(); return sm.computeReachableRegions(); };
    return {
        sm, items,
        hold(counts) { for (const i of items) sm.inventory[i] = counts[i] ?? 0; },
        inLogic: () => new Set(fresh()),
        snapshot() { fresh(); return structuredClone(getSnapshot(sm)); },
        evaluator(snapshot) { const si = createSnapshotInterface(snapshot, statics); return (rule) => evaluateRule(rule, si); },
    };
}

/** A seeded random number in 0..1. */
export function seeded(a) {
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
