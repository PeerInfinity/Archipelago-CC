/**
 * NO-MENU ORDER (`noMenuWorld.js`): the page's own evaluator gives the planner the verdicts the offline one gives.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { makeRuleHolds } from '../../../scripts/procgen/surveyRoute.js';
import { planNoMenuOrder } from './noMenuOrder.js';
import { noMenuWorldOf } from './noMenuWorld.js';

const has = (item) => ({ rule: 'Has', args: { item_name: item } });
/** `regions`: name → {exits: [[to, rule]], locations: [[name, item, rule, more]]}. Only the start is in reach by the snapshot. */
function loaded(regions, { rules = {}, ...more } = {}) {
    const doc = Object.fromEntries(Object.entries(regions).map(([name, r]) => [name, {
        exits: (r.exits ?? []).map(([to, rule]) => ({ name: `${name}>${to}`, connected_region: to, access_rule: rule ?? null })),
        locations: (r.locations ?? []).map(([n, item, rule, extra]) => ({ name: n, id: 1, item: item && { name: item, player: 1 }, access_rule: rule ?? null, ...extra })),
    }]));
    return input({ regions: { 1: doc }, start_regions: { 1: { default: ['Menu'], available: [] } }, ...rules }, more);
}
function input(rules, more = {}) {
    const regions = new Map(Object.entries(rules.regions['1']));
    const locations = new Map([...regions].flatMap(([region, r]) => (r.locations ?? []).map((l) => [l.name, { ...l, region, parent_region_name: region }])));
    const snapshot = { inventory: {}, flags: [], events: [], checkedLocations: [], locationReachability: {},
        regionReachability: Object.fromEntries([...regions.keys()].map((r) => [r, r === 'Menu' ? 'reachable' : 'unreachable'])), ...more.snapshot };
    return noMenuWorldOf({ rules, playerId: '1', staticData: { ...rules, regions, locations, playerId: '1' }, snapshot, here: 'Menu',
        mayRestart: true, twoWay: false, checked: new Set(), ...more, ...(more.snapshot ? { snapshot } : {}) });
}
const names = (plan) => plan.entries.map((e) => e.name);

describe('noMenuWorld', () => {
    it('a rule that asks for a region is judged by what is in reach with the items of that moment', () => {
        const world = loaded({
            Menu: { exits: [['Tower', has('Key')], ['Gate', { rule: 'CanReachRegion', args: { region_name: 'Tower' } }]], locations: [['key', 'Key']] },
            Tower: { exits: [['Menu']] }, Gate: { locations: [['end', null]] },
        });
        expect(names(planNoMenuOrder(world))).toEqual(['key', 'end']);
    });
    it('the checked places are left out and their items are held; so are the events the bot credited', () => {
        const regions = { Menu: { exits: [['Hall', has('Key')], ['Yard', has('Bush cleared')]], locations: [['key', 'Key']] },
            Hall: { exits: [['Menu']], locations: [['hall', null]] }, Yard: { locations: [['yard', null]] } };
        expect(names(planNoMenuOrder(loaded(regions, { checked: new Set(['key']) })))).toEqual([]);
        const later = { checked: new Set(['key']), snapshot: { inventory: { Key: 1 } } };
        expect(names(planNoMenuOrder(loaded(regions, later)))).toEqual(['hall']);
        expect(names(planNoMenuOrder(loaded(regions, { ...later, credited: ['Bush cleared'] })))).toEqual(['hall', 'yard']);
    });
    it('a place the world collected by itself already does not count twice', () => {
        const regions = { Menu: { exits: [['Hall', { rule: 'Has', args: { item_name: 'Star', count: 2 } }]],
            locations: [['star', 'Star', null, { id: null }], ['a', null]] }, Hall: { locations: [['hall', null]] } };
        const held = { inventory: { Star: 1 }, checkedLocations: ['star'] };
        expect(names(planNoMenuOrder(loaded(regions, { snapshot: held })))).toEqual(['a']);
        // One more that it has not collected yet does count.
        regions.Menu.locations.push(['star 2', 'Star', null, { id: null }]);
        expect(names(planNoMenuOrder(loaded(regions, { snapshot: held })))).toEqual(['a', 'hall']);
    });
    it('an event that the player checks is an entry; one that a game\'s runtime collects is not, and opens nothing', () => {
        const world = (event_kind) => loaded({ Menu: { exits: [['Hall', has('Done')]], locations: [['event', 'Done', null, { id: null, event_kind }]] },
            Hall: { locations: [['hall', null]] } });
        expect(names(planNoMenuOrder(world('goal')))).toEqual(['event', 'hall']);
        expect(names(planNoMenuOrder(world('substrate_state')))).toEqual([]);
        expect(names(planNoMenuOrder(world(undefined)))).toEqual(['hall']);
    });
    it('an item adds to the counters it feeds, from what the counters hold already', () => {
        const shop = (count) => ({ rule: 'Has', args: { item_name: 'COINS', count } });
        const regions = { Menu: { exits: [['Shop', shop(25)], ['Bank', shop(26)]], locations: [['purse', '20 Coins']] },
            Shop: { exits: [['Menu']], locations: [['shop', null]] }, Bank: { locations: [['bank', null]] } };
        const rules = { game_info: { 1: { accumulator_rules: [{ pattern: '^(\\d+) Coins$', extract_value: true, target: 'COINS' }] } } };
        expect(names(planNoMenuOrder(loaded(regions, { rules })))).toEqual(['purse']);
        expect(names(planNoMenuOrder(loaded(regions, { rules, snapshot: { prog_items: { 1: { COINS: 5 } } } })))).toEqual(['purse', 'shop']);
    });
    it('and to the counters of the item mapping', () => {
        const rules = { progression_mapping: { 1: { Worth: { type: 'additive', items: { Gem: 3 } } } } };
        const world = (count) => loaded({ Menu: { exits: [['Hall', { rule: 'Has', args: { item_name: 'Worth', count } }]], locations: [['gem', 'Gem']] },
            Hall: { locations: [['hall', null]] } }, { rules });
        expect(names(planNoMenuOrder(world(3)))).toEqual(['gem', 'hall']);
        expect(names(planNoMenuOrder(world(4)))).toEqual(['gem']);
    });
    it('an item for another slot opens nothing here', () => {
        const world = (player) => loaded({ Menu: { exits: [['Hall', has('Key')]], locations: [['key', 'Key', null, { item: { name: 'Key', player } }]] },
            Hall: { locations: [['hall', null]] } });
        expect(names(planNoMenuOrder(world(1)))).toEqual(['key', 'hall']);
        expect(names(planNoMenuOrder(world(2)))).toEqual(['key']);
    });
    it('plans over the named places only; what the world collects by itself counts all the same', () => {
        const world = loaded({ Menu: { exits: [['Hall', has('Blessing')]], locations: [['a', null], ['b', null], ['blessing', 'Blessing', null, { id: null }]] },
            Hall: { locations: [['hall', null]] } }, { among: new Set(['b', 'hall']) });
        expect(names(planNoMenuOrder(world))).toEqual(['b', 'hall']);
    });
    it('the same plan as with the offline evaluator, and the snapshot is left as it was', () => {
        const rules = JSON.parse(readFileSync(new URL('../../presets/seedling_er/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
        const world = input(rules, { snapshot: {} });
        const plan = planNoMenuOrder({ ...world, limit: Infinity });
        const offline = planNoMenuOrder({ ...world, limit: Infinity, holds: makeRuleHolds(rules) });
        expect(plan.complete).toBe(true);
        expect({ ...plan, ms: 0 }).toEqual({ ...offline, ms: 0 });
        expect(world.had).toEqual({});
    });
});
