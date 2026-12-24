/**
 * ⛓ `rules-route-survey` — the route survey's legs (`surveyRoute.js`): derived
 * from a sphere order, one per row, over AP's own evaluator with
 * `CanReachRegion` read from the start-anchored fixed point.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { restartTargetFor } from '../../frontend/modules/procgenCore/restartRoute.js';
import { goalItemOf, priceOrdering, rowsOfSphereLog, walkGraphOf } from './routeOrders.js';
import {
    chainBound, countedPoolOf, deriveLegs, eventCrossingsOnPath, eventPrerequisites, eventsBrokenOnPath, gameStateEventsOf, keyItemsOf, makeRuleHolds, namedItemsOf,
    pickupsThrough, regionPath, ROUTE_MODES, routeOnlyRows, stagedPersistence,
} from './surveyRoute.js';

const has = (item) => ({ rule: 'Has', args: { item_name: item } });
const TRUE = { rule: 'True_' };
const doc = (regions) => ({
    regions: { 1: regions }, start_regions: { 1: { default: ['Menu'], available: [] } },
    progression_mapping: { 1: {} },
});

describe('pickupsThrough + deriveLegs — the legs come from the sphere order', () => {
    // S ─► A (Sword @ A) ; A ─[Sword]► B (Key @ B) ; B ─[Key]► C (Gem @ C)
    const RULES = doc({
        Menu: { exits: [{ name: 'go', connected_region: 'S', access_rule: TRUE }] },
        S: { exits: [{ name: 's-a', connected_region: 'A', access_rule: TRUE }] },
        A: {
            exits: [{ name: 'a-b', connected_region: 'B', access_rule: has('Sword') }],
            locations: [{ name: 'Sword spot' }],
        },
        B: {
            exits: [{ name: 'b-c', connected_region: 'C', access_rule: has('Key') }],
            locations: [{ name: 'Key spot' }],
        },
        C: { exits: [], locations: [{ name: 'Gem spot' }] },
    });
    const ORDER = [
        { sphere: '0.1', location: 'Sword spot', item: 'Sword' },
        { sphere: '1.1', location: 'Key spot', item: 'Key' },
        { sphere: '2.1', location: 'Gem spot', item: 'Gem' },
    ];
    const legsFor = (through) => deriveLegs({
        regions: RULES.regions[1], ruleHolds: makeRuleHolds(RULES), start: 'S',
        pickups: pickupsThrough(ORDER, through), spare: [],
    }).legs;

    it('an order of 3 spheres yields 3 legs, in order, each holding what the earlier ones earned', () => {
        const legs = legsFor('end');
        expect(legs.map((l) => l.sphere)).toEqual(['0.1', '1.1', '2.1']);
        expect(legs.map((l) => l.regions)).toEqual([['S', 'A'], ['A', 'B'], ['B', 'C']]);
        expect(legs.map((l) => l.itemsHeld)).toEqual([[], ['Sword'], ['Sword', 'Key']]);
        expect(legs.every((l) => !l.outOfOrder)).toBe(true);
    });

    it('--through=<row> stops AT that row, inclusive; an unknown label refuses by name', () => {
        expect(legsFor('1.1').map((l) => l.sphere)).toEqual(['0.1', '1.1']);
        expect(() => pickupsThrough(ORDER, '1.2')).toThrow(/no sphere-order row is labelled '1\.2'.*sphere 1 has 1\.1/);
    });

    it('a row the route cannot WALK to is deferred, the next reachable row taken, and both named', () => {
        // the Key's room is only reachable from S; once at C the way back needs
        // the Ore, which AP's order collects AFTER the Key (position-free)
        const oneWay = doc({
            Menu: { exits: [{ name: 'go', connected_region: 'S', access_rule: TRUE }] },
            S: { exits: [{ name: 's-c', connected_region: 'C', access_rule: TRUE },
                { name: 's-b', connected_region: 'B', access_rule: has('Gem') }] },
            B: { exits: [], locations: [{ name: 'Key spot' }] },
            C: { exits: [{ name: 'c-s', connected_region: 'S', access_rule: has('Ore') }],
                locations: [{ name: 'Gem spot' }, { name: 'Ore spot' }] },
        });
        const order = [
            { sphere: '0.1', location: 'Gem spot', item: 'Gem' },
            { sphere: '1.1', location: 'Key spot', item: 'Key' },
            { sphere: '1.2', location: 'Ore spot', item: 'Ore' },
        ];
        const derive = (spare) => deriveLegs({ regions: oneWay.regions[1], ruleHolds: makeRuleHolds(oneWay),
            start: 'S', pickups: order.slice(0, 2), spare });
        expect(() => derive(null)).toThrow(/NO path from C to B/);
        expect(() => derive([])).toThrow(/no remaining sphere-order row is reachable from C: blocked C -> S/);
        const { legs } = derive([order[2]]);
        expect(legs.map((l) => l.sphere)).toEqual(['0.1', '1.2', '1.1']);
        expect(legs[1]).toMatchObject({ pulledForward: true,
            outOfOrder: { deferred: ['1.1'], because: 'no path from C',
                blocked: [{ from: 'C', to: 'S', rule: has('Ore') }] } });
        expect(legs[2].regions).toEqual(['C', 'S', 'B']);
    });
});

describe('makeRuleHolds — CanReachRegion is decided as AP decides it', () => {
    // S ─[CanReachRegion(R)]► T ; S ─[Ore]► R. T is open only once R is
    // reachable FROM THE START — AP's can_reach_region, not the leg's path.
    const RULES = doc({
        Menu: { exits: [{ name: 'go', connected_region: 'S', access_rule: TRUE }] },
        S: {
            exits: [
                { name: 's-t', connected_region: 'T',
                    access_rule: { rule: 'CanReachRegion', args: { region_name: 'R' } } },
                { name: 's-r', connected_region: 'R', access_rule: has('Ore') },
            ],
        },
        R: { exits: [] },
        T: { exits: [] },
    });
    const holds = makeRuleHolds(RULES);

    it('the CanReachRegion edge is honoured: shut without the Ore, open (and walked directly) with it', () => {
        expect(regionPath(RULES.regions[1], holds, 'S', 'T', {})).toBeNull();
        expect(regionPath(RULES.regions[1], holds, 'S', 'T', { Ore: 1 })).toEqual(['S', 'T']);
    });

    it('a rule the shared engine cannot decide THROWS rather than reading as satisfied', () => {
        const odd = makeRuleHolds(doc({
            Menu: { exits: [{ name: 'go', connected_region: 'S', access_rule: TRUE }] },
            S: { exits: [{ name: 'x', connected_region: 'X', access_rule: { rule: 'CanReachLocation', args: { location_name: 'nope' } } }] },
            X: { exits: [] },
        }));
        expect(() => odd(TRUE, {})).toThrow(/undecidable over an inventory/);
    });
});

/**
 * ⛓⛓ FRONTIER2 — the two route modes (⚖ user 2026-10-05: "Both, report
 * separately"). `full` is the legs above; `route-only` keeps the progression
 * pickups and WALKS them.
 */
describe('route-only — the progression pickups, derived, and walked', () => {
    const hasN = (item, count) => ({ rule: 'Has', args: { item_name: item, count } });
    // S ─[Sword]► A ─[Seal×2]► Z ; S holds two Seals and a Lamp; A holds the Key
    const RULES = doc({
        Menu: { exits: [{ name: 'go', connected_region: 'S', access_rule: TRUE }] },
        S: {
            exits: [{ name: 's-a', connected_region: 'A', access_rule: has('Sword') }],
            locations: [{ name: 'Sword spot' }, { name: 'Seal 1' }, { name: 'Seal 2' }, { name: 'Lamp spot' }],
        },
        A: {
            exits: [{ name: 'a-z', connected_region: 'Z', access_rule: hasN('Seal', 2) }],
            locations: [{ name: 'Key spot', access_rule: has('Key') }],
        },
        Z: { exits: [], locations: [{ name: 'End spot' }] },
    });
    const ORDER = [
        { sphere: '0.1', location: 'Sword spot', item: 'Sword' },
        { sphere: '0.2', location: 'Seal 1', item: 'Seal' },
        { sphere: '0.3', location: 'Lamp spot', item: 'Lamp' },
        { sphere: '1.1', location: 'Key spot', item: 'Key' },
        { sphere: '1.2', location: 'Seal 2', item: 'Seal' },
    ];

    it('the modes are named, and full is the first (the default)', () => {
        expect(ROUTE_MODES).toEqual(['full', 'route-only']);
    });

    it('a KEY is an item some rule asks for by a single-copy Has — a counted pool is not one', () => {
        expect([...keyItemsOf(RULES)].sort()).toEqual(['Key', 'Sword']);
    });

    it('route-only keeps the keys and the bound, and names every row it skips', () => {
        const { rows, skipped } = routeOnlyRows(ORDER, keyItemsOf(RULES), '1.2');
        expect(rows.map((r) => r.sphere)).toEqual(['0.1', '1.1', '1.2']);
        expect(skipped).toEqual([
            { sphere: '0.2', location: 'Seal 1', item: 'Seal' },
            { sphere: '0.3', location: 'Lamp spot', item: 'Lamp' },
        ]);
        expect(routeOnlyRows(ORDER, keyItemsOf(RULES)).rows.map((r) => r.sphere)).toEqual(['0.1', '1.1']);
    });

    /**
     * The one-way lock RULES (A) spells: T ─[CanReachRegion(F) ∧ Key]► F, and F
     * is reachable from the START another way (S ─► F, behind the Key). AP's
     * reading lets the route through T's lock from the near side; the WALK
     * reading does not, because the route never stood in F.
     */
    const LOCK = doc({
        Menu: { exits: [{ name: 'go', connected_region: 'S', access_rule: TRUE }] },
        S: {
            exits: [
                { name: 's-t', connected_region: 'T', access_rule: TRUE },
                { name: 's-m', connected_region: 'M', access_rule: TRUE },
            ],
            locations: [{ name: 'Key spot' }],
        },
        M: { exits: [{ name: 'm-n', connected_region: 'N', access_rule: TRUE }] },
        N: { exits: [{ name: 'n-f', connected_region: 'F', access_rule: has('Key') }] },
        T: { exits: [{ name: 't-f', connected_region: 'F', access_rule: {
            rule: 'And', children: [{ rule: 'CanReachRegion', args: { region_name: 'F' } }, has('Key')] } }] },
        F: { exits: [{ name: 'f-g', connected_region: 'G', access_rule: TRUE }] },
        G: { exits: [{ name: 'g-s', connected_region: 'S', access_rule: TRUE }], locations: [{ name: 'Gem spot' }] },
    });
    const LOCK_ORDER = [
        { sphere: '0.1', location: 'Key spot', item: 'Key' },
        { sphere: '1.1', location: 'Gem spot', item: 'Gem' },
    ];
    const lockLegs = (walk) => deriveLegs({ regions: LOCK.regions[1], ruleHolds: makeRuleHolds(LOCK),
        start: 'S', pickups: LOCK_ORDER, spare: [], walk });

    it('AP\'s reading passes the one-way lock from its near side; the WALK goes round', () => {
        expect(lockLegs(false).legs[1].regions).toEqual(['S', 'T', 'F', 'G']);
        const walked = lockLegs(true);
        expect(walked.legs[1].regions).toEqual(['S', 'M', 'N', 'F', 'G']);
        // the leg's own decider is handed back, so its alternatives ask the same question
        expect(walked.legHolds).toHaveLength(2);
        const lock = LOCK.regions[1].T.exits[0].access_rule;
        expect(walked.legHolds[1](lock, { Key: 1 })).toBe(false);
        expect(lockLegs(false).legHolds[1](lock, { Key: 1 })).toBe(true);
    });

    it('once a leg has STOOD in the far side, the lock reads open to the next one', () => {
        const order = [...LOCK_ORDER, { sphere: '2.1', location: 'Key spot', item: 'Key' }];
        const legs = deriveLegs({ regions: LOCK.regions[1], ruleHolds: makeRuleHolds(LOCK),
            start: 'S', pickups: order, spare: [], walk: true });
        const lock = LOCK.regions[1].T.exits[0].access_rule;
        expect(legs.legHolds[2](lock, { Key: 1 })).toBe(true);
    });
});

/**
 * ⛓ tile-survey-gap — the route-only walk at seed 1 stood at L67 r3c2 with the L43 Wand next, whose LOCATION rule is
 * `Totem Shard ×5`; route-only had skipped every shard row (a counted pool is not a key), so the route threw "NO path"
 * beside an open door. The toy: S ─► A (the Wand needs Shard ×2) ; S ─► Z (Seal ×2 ∧ Wand; no rule names the Victory's
 * own item). Shards at P and Q, two Seals at R, a Lamp nobody asks for at S: two counted pools, two keys.
 */
describe('counted pools — taken goal-first when a kept row needs them', () => {
    const hasN = (item, count) => ({ rule: 'Has', args: { item_name: item, count } });
    const RULES = doc({
        Menu: { exits: [{ name: 'go', connected_region: 'S', access_rule: TRUE }] },
        S: {
            exits: ['A', 'P', 'Q', 'R'].map((r) => ({ name: `s-${r}`, connected_region: r, access_rule: TRUE }))
                .concat([{ name: 's-z', connected_region: 'Z', access_rule: { rule: 'And', children: [hasN('Seal', 2), has('Wand')] } }]),
            locations: [{ name: 'Sword spot' }, { name: 'Lamp spot' }],
        },
        A: { exits: [{ name: 'a-s', connected_region: 'S', access_rule: TRUE }],
            locations: [{ name: 'Wand spot', access_rule: { rule: 'And', children: [hasN('Shard', 2), has('Sword')] } }] },
        P: { exits: [{ name: 'p-s', connected_region: 'S', access_rule: TRUE }], locations: [{ name: 'Shard 1' }] },
        Q: { exits: [{ name: 'q-s', connected_region: 'S', access_rule: TRUE }], locations: [{ name: 'Shard 2' }] },
        R: { exits: [{ name: 'r-s', connected_region: 'S', access_rule: TRUE }], locations: [{ name: 'Seal spot' }, { name: 'Seal spot 2' }] },
        Z: { exits: [], locations: [{ name: 'Victory spot' }] },
    });
    const regions = RULES.regions[1];
    const ORDER = [
        { sphere: '0.1', location: 'Sword spot', item: 'Sword' },
        { sphere: '0.2', location: 'Seal spot', item: 'Seal' },
        { sphere: '0.3', location: 'Lamp spot', item: 'Lamp' },
        { sphere: '0.4', location: 'Shard 1', item: 'Shard' },
        { sphere: '0.5', location: 'Seal spot 2', item: 'Seal' },
        { sphere: '0.10', location: 'Shard 2', item: 'Shard' },
        { sphere: '1.1', location: 'Wand spot', item: 'Wand' },
        { sphere: '2.1', location: 'Victory spot', item: 'Victory' },
    ];
    const keys = keyItemsOf(RULES);
    const derive = ({ through = 'end', counted = true, permute = (x) => x } = {}) => {
        const kept = routeOnlyRows(pickupsThrough(ORDER, through), keys, through).rows;
        return deriveLegs({ regions, ruleHolds: makeRuleHolds(RULES), start: 'S', pickups: kept, spare: [],
            walk: true, counted: counted ? permute(countedPoolOf(ORDER, kept, [], regions)) : null });
    };

    it('the pool is the skipped rows some rule names, in AP order; the Lamp (no rule names it) is never in it', () => {
        expect([...keys].sort()).toEqual(['Sword', 'Wand']);
        const kept = routeOnlyRows(ORDER, keys, 'end').rows;
        expect(countedPoolOf([...ORDER].reverse(), kept, [], regions).map((r) => r.sphere)).toEqual(['0.2', '0.4', '0.5', '0.10']);
    });

    it('`end` keeps the LAST row (the victory) like any other bound keeps its own', () => {
        expect(routeOnlyRows(ORDER, keys, 'end').rows.map((r) => r.sphere)).toEqual(['0.1', '1.1', '2.1']);
        expect(routeOnlyRows(ORDER, keys, '1.1').rows.map((r) => r.sphere)).toEqual(['0.1', '1.1']);
    });

    it('RED on main: without the pool the walk throws — and says the LOCATION rule failed, not "NO path"', () => {
        const run = () => derive({ through: '1.1', counted: false });
        expect(run).toThrow(/AP's own rules reach A from S, but row 1\.1 'Wand spot' has a location rule that does not hold/);
        expect(run).not.toThrow(/NO path/);
    });

    it('a real no-path still says NO path (neither reason hides the other)', () => {
        const shut = doc({ ...RULES.regions[1],
            S: { ...regions.S, exits: regions.S.exits.filter((e) => e.connected_region !== 'A') } });
        const kept = routeOnlyRows(pickupsThrough(ORDER, '1.1'), keyItemsOf(shut), '1.1').rows;
        expect(() => deriveLegs({ regions: shut.regions[1], ruleHolds: makeRuleHolds(shut), start: 'S', pickups: kept,
            spare: [], walk: true, counted: countedPoolOf(ORDER, kept, [], shut.regions[1]) }))
            .toThrow(/AP's own rules give NO path from S to A/);
    });

    it('a stuck walk takes the pool that unsticks it, row by row in AP order, marked pooledFor; the Seal pool is never walked for the Wand', () => {
        const { legs } = derive({ through: '1.1' });
        expect(legs.map((l) => [l.sphere, l.pooledFor ?? null])).toEqual([
            ['0.1', null], ['0.4', '1.1'], ['0.10', '1.1'], ['1.1', null]]);
        expect(legs.every((l) => !l.outOfOrder && !l.pulledForward)).toBe(true);
    });

    it('at `end` the Seal pool is walked for the victory — only once the Wand is taken, and only as far as it needs', () => {
        const { legs } = derive();
        expect(legs.map((l) => [l.sphere, l.pooledFor ?? null])).toEqual([
            ['0.1', null], ['0.4', '1.1'], ['0.10', '1.1'], ['1.1', null], ['0.2', '2.1'], ['0.5', '2.1'], ['2.1', null]]);
    });

    it('the same pool permuted gives the same legs (AP order is the tiebreak, never list position)', () => {
        const base = JSON.stringify(derive().legs);
        const rotate = (k) => (x) => [...x.slice(k), ...x.slice(0, k)];
        for (const permute of [(x) => x.slice().reverse(), rotate(1), rotate(2), rotate(3), (x) => [x[1], x[3], x[0], x[2]]]) {
            expect(permute(countedPoolOf(ORDER, routeOnlyRows(ORDER, keys, 'end').rows, [], regions))).toHaveLength(4);
            expect(JSON.stringify(derive({ permute }).legs)).toBe(base);
        }
    });

    it('an unstuck walk takes no pooled row', () => {
        const { legs } = derive({ through: '0.1' });
        expect(legs.map((l) => l.sphere)).toEqual(['0.1']);
        expect(legs.some((l) => l.pooledFor)).toBe(false);
    });
});

describe('chainBound — the frontier\'s bound is read off the chain\'s terminal segment', () => {
    const ORDER = [
        { sphere: '0.1', location: 'Level 010 - Sword', item: 'Progressive Sword', level: 10 },
        { sphere: '3.1', location: 'Level 032 - Bob Boss', item: 'Fire', level: 32 },
        { sphere: '7.1', location: 'Level 012 - Witch', item: 'Progressive Sword', level: 12 },
    ];

    it('the terminal segment\'s room and item name the row', () => {
        expect(chainBound(ORDER, [{ name: 'a', level: 0, to: 32 },
            { name: 'b', level: 32, to: null, encounter: 'Fire' }])).toBe('3.1');
        expect(chainBound(ORDER, [{ name: 'c', level: 12, to: null, item: 'Progressive Sword' }])).toBe('7.1');
    });

    it('a tail that is not terminal, or a row nobody can name, refuses by name', () => {
        expect(() => chainBound(ORDER, [{ name: 'x', level: 32, to: 30, encounter: 'Fire' }]))
            .toThrow(/not a terminal segment/);
        expect(() => chainBound(ORDER, [{ name: 'y', level: 33, to: null, encounter: 'Fire' }]))
            .toThrow(/0 sphere-order rows grant 'Fire' in L33/);
    });
});

/**
 * ⛓ RULES obstacle-events — a landing gated on a saved obstacle's event (⚖ "break before first use",
 * the planner's condition on option B): the walk takes it only once the obstacle is broken — on the way,
 * where it crosses the obstacle at its own cost (what the game does), or goal-first, before the leg
 * that needs it — and never walks the gated landing without its event.
 */
describe('obstacle events in the leg walk', () => {
    const SWORD = has('Sword');
    const EV = 'R flag 1: rock cleared';
    const ev = (extra = {}) => ({
        name: EV, id: null, event: true, event_kind: 'game_state', event_id: 'flag:L0:1', access_rule: SWORD,
        obstacle: { level: 0, tag: 1, class: 'breakablerock', x: 0, y: 0 }, item: { name: EV },
        side: 'Room', across: ['Pocket'], ...extra,
    });
    // Menu → Room (Sword) ; Room ─[Sword: through the rock]► Pocket ─► Far (the door on) ;
    // Far ─[Has(EV): the landing INSIDE the rock]► Pocket ; Far ─► Hub ; Hub ─► Room is the only other way
    const graph = ({ hubToRoom = true, roomEvent = ev() } = {}) => doc({
        Menu: { exits: [{ name: 'go', connected_region: 'Room', access_rule: TRUE }] },
        Room: {
            exits: [{ name: 'room-pocket', connected_region: 'Pocket', access_rule: SWORD }],
            locations: [{ name: 'Sword spot' }, roomEvent],
        },
        Pocket: { exits: [{ name: 'pocket-far', connected_region: 'Far', access_rule: TRUE }] },
        Far: {
            exits: [
                { name: 'far-pocket', connected_region: 'Pocket', access_rule: has(EV) },
                { name: 'far-hub', connected_region: 'Hub', access_rule: TRUE },
            ],
            locations: [{ name: 'Far chest' }],
        },
        Hub: { exits: hubToRoom ? [{ name: 'hub-room', connected_region: 'Room', access_rule: TRUE }] : [] },
        Gem: { exits: [] },
    });
    const pocketGem = (rules) => {
        rules.regions[1].Pocket.locations = [{ name: 'Pocket gem' }];
        return rules;
    };

    it('gameStateEventsOf reads the export\'s game_state events, and nothing else', () => {
        const rules = graph();
        rules.regions[1].Room.locations.push({ name: 'logic', id: null, event: true, item: { name: 'logic' } });
        const evs = gameStateEventsOf(rules.regions[1]);
        expect(evs.map((e) => [e.name, e.region, e.eventId, e.across])).toEqual([[EV, 'Room', 'flag:L0:1', ['Pocket']]]);
    });

    it('a hop through the obstacle at its own cost breaks it on the way (and only that hop does)', () => {
        const rules = graph();
        const events = gameStateEventsOf(rules.regions[1]);
        const R = rules.regions[1];
        expect(eventsBrokenOnPath(R, ['Room', 'Pocket'], ['room-pocket'], events, {})).toHaveLength(1);
        expect(eventsBrokenOnPath(R, ['Pocket', 'Far'], ['pocket-far'], events, {})).toHaveLength(0);
        // a crossing priced differently is a different obstacle
        R.Room.exits[0].access_rule = has('Hammer');
        expect(eventsBrokenOnPath(R, ['Room', 'Pocket'], ['room-pocket'], events, {})).toHaveLength(0);
    });

    /**
     * ⛓ RULES survey-twin-credit — L12's red pair: two obstacles on ONE (side, across, rule). An AP exit carries no
     * tile, so the crossing is undecidable: it credits NEITHER (fail-closed, `procgenCore/eventRoute.hopCredits`),
     * and a held twin is still a candidate, so the other is never credited by elimination.
     */
    const EV2 = 'R flag 2: twin rock cleared';
    const twin = () => ev({ name: EV2, event_id: 'flag:L0:2', item: { name: EV2 },
        obstacle: { level: 0, tag: 2, class: 'breakablerock', x: 16, y: 0 } });

    it('a TWIN pair (one side, across and rule) is credited by neither crossing', () => {
        const rules = graph();
        rules.regions[1].Room.locations.push(twin());
        const R = rules.regions[1];
        const events = gameStateEventsOf(R);
        expect(events.map((e) => e.eventId)).toEqual(['flag:L0:1', 'flag:L0:2']);
        expect(eventsBrokenOnPath(R, ['Room', 'Pocket'], ['room-pocket'], events, {})).toEqual([]);
        expect(eventsBrokenOnPath(R, ['Far', 'Pocket'], ['far-pocket'], events, {})).toEqual([]);
    });

    it('with one twin HELD, a crossing does not credit the other by elimination', () => {
        const rules = graph();
        rules.regions[1].Room.locations.push(twin());
        const R = rules.regions[1];
        const events = gameStateEventsOf(R);
        expect(eventsBrokenOnPath(R, ['Room', 'Pocket'], ['room-pocket'], events, { [EV]: 1 })).toEqual([]);
        expect(eventsBrokenOnPath(R, ['Room', 'Pocket'], ['room-pocket'], events, { [EV2]: 1 })).toEqual([]);
    });

    it('a LONE event is credited as before (a twin priced differently is not a twin), and a held one is not again', () => {
        const rules = graph();
        rules.regions[1].Room.locations.push(ev({ name: EV2, event_id: 'flag:L0:2', item: { name: EV2 },
            access_rule: has('Hammer'), obstacle: { level: 0, tag: 2 } }));
        const R = rules.regions[1];
        const events = gameStateEventsOf(R);
        expect(eventsBrokenOnPath(R, ['Room', 'Pocket'], ['room-pocket'], events, {}).map((e) => e.eventId))
            .toEqual(['flag:L0:1']);
        expect(eventsBrokenOnPath(R, ['Room', 'Pocket'], ['room-pocket'], events, { [EV]: 1 })).toEqual([]);
        // crossed twice on one path: credited once, `at` = the side's index
        expect(eventCrossingsOnPath(R, ['Room', 'Pocket', 'Room', 'Pocket'],
            ['room-pocket', 'x', 'room-pocket'], events, {}).map((c) => [c.event.eventId, c.at]))
            .toEqual([['flag:L0:1', 0]]);
    });

    it('deriveLegs over a twin pair: no credit, no staging, and the gated landing is NOT walked on a guess', () => {
        const rules = graph();
        rules.regions[1].Room.locations.push(twin());
        const out = crossingWalk(rules);
        expect(out.credits).toEqual([]);
        expect(out.legs[1].brokeOnTheWay).toBeUndefined();
        // the landing needs flag 1, which no crossing names: the walk goes round by the Hub (crossing again)
        expect(out.legs[2].regions).toEqual(['Far', 'Hub', 'Room', 'Pocket']);
        expect(stagedPersistence({ legs: out.legs, credits: out.credits, levelOfRegion }).flat()).toEqual([]);
    });

    it('goal-first: the leg that needs the landing breaks the obstacle first, never eagerly', () => {
        // the player is at Far holding the Sword; the Pocket gem needs the gated landing or the
        // Hub → Room → (break) → Pocket way
        const rules = pocketGem(graph());
        const ruleHolds = makeRuleHolds(rules);
        const events = gameStateEventsOf(rules.regions[1]);
        const pre = eventPrerequisites({
            regions: rules.regions[1], ruleHolds, here: 'Far', items: { Sword: 1 }, events, target: 'Pocket',
        });
        // Pocket is reachable from Far WITHOUT the landing (Far → Hub → Room → Pocket) — no prerequisite asked
        expect(pre).toEqual([]);
        // without the Hub way the only way in is the landing: the rock is broken first, from its open side
        const sealed = pocketGem(graph({ hubToRoom: false }));
        const noWayBack = eventPrerequisites({
            regions: sealed.regions[1], ruleHolds: makeRuleHolds(sealed), here: 'Far', items: { Sword: 1 },
            events: gameStateEventsOf(sealed.regions[1]), target: 'Pocket',
        });
        expect(noWayBack).toBeNull(); // the open side is behind the landing too: refused, never walked through
    });

    // ⛓ session tile-lay-l40-latches: an event NO AP rule names (L40's in-room presses gate nothing) is never a
    // prerequisite. Offered first to the greedy closure, it walked it into a dead end and the leg was given up (the CI survey
    // at 40a6f357c8: L64's Ghostspear lost its L58 Yeti leg and the Wand was pulled forward, 239 → 230 steps).
    it('an event no rule names is never a prerequisite, so it cannot walk the closure into a dead end', () => {
        const ev = (name, id) => ({ name, event_kind: 'game_state', event_id: id, access_rule: TRUE, item: { name } });
        const R = {
            Dead: { exits: [], locations: [ev('Unnamed press', 'flag:L9:1')] },
            Start: {
                exits: [{ name: 'to-dead', connected_region: 'Dead', access_rule: TRUE },
                    { name: 'to-gate', connected_region: 'Gate', access_rule: has('Opened') }],
                locations: [ev('Opened', 'flag:L9:2')],
            },
            Gate: { exits: [], locations: [{ name: 'Prize' }] },
        };
        const rules = doc(R);
        const events = gameStateEventsOf(R);
        expect(events.map((e) => e.item)).toEqual(['Unnamed press', 'Opened']); // the unnamed one is offered FIRST
        const pre = eventPrerequisites({ regions: R, ruleHolds: makeRuleHolds(rules), here: 'Start', items: {}, events, target: 'Gate' });
        expect(pre.map((e) => e.item)).toEqual(['Opened']);
    });

    // ⛓ session tile-survey-closure — THE CLOSURE'S ANSWER IS INDEPENDENT OF THE ORDER OF `events`. The fewest events
    // that open the way, the lexicographically smallest eventId sequence among them; list position is never read.
    const gsEv = (name, id, rule = TRUE) => ({ name, event_kind: 'game_state', event_id: id, access_rule: rule, item: { name } });
    const permutations = (xs) => (xs.length <= 1 ? [xs]
        : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
    // The L20 shape (row 6.2 on main: L15 → L20 → … → L39). Start ─► Side, whose lock (B) is behind its own press (A)
    // and whose way back to Start needs B; the Gate needs G, broken at Start itself. Greedy in list order walks into
    // Side first and breaks A then B to get out again, and the one-at-a-time prune can drop neither (from Side's
    // position each is needed): a POSITION TRAP. The answer is G alone.
    const trap = () => {
        const R = {
            Start: {
                exits: [{ name: 'to-side', connected_region: 'Side', access_rule: TRUE },
                    { name: 'to-gate', connected_region: 'Gate', access_rule: has('G') }],
                locations: [gsEv('G', 'flag:L30:0')],
            },
            Side: {
                exits: [{ name: 'side-start', connected_region: 'Start', access_rule: has('B') }],
                locations: [gsEv('A', 'flag:L20:0'), gsEv('B', 'flag:L20:4', has('A'))],
            },
            Gate: { exits: [], locations: [{ name: 'Prize' }] },
        };
        return { R, holds: makeRuleHolds(doc(R)), events: gameStateEventsOf(R) };
    };

    it('position trap: the side room\'s two presses are never broken eagerly — the answer is the one event the Gate needs', () => {
        const { R, holds, events } = trap();
        expect(events.map((e) => e.item)).toEqual(['G', 'A', 'B']);
        const sideFirst = [events[1], events[2], events[0]];  // the order that walks the greedy into Side
        const pre = eventPrerequisites({ regions: R, ruleHolds: holds, here: 'Start', items: {}, events: sideFirst, target: 'Gate' });
        expect(pre.map((e) => e.eventId)).toEqual(['flag:L30:0']);
    });

    it('the same input with `events` permuted gives the same answer, every permutation', () => {
        const { R, holds, events } = trap();
        const answers = new Set(permutations(events).map((evs) => JSON.stringify(eventPrerequisites({
            regions: R, ruleHolds: holds, here: 'Start', items: {}, events: evs, target: 'Gate',
        })?.map((e) => e.eventId) ?? null)));
        expect([...answers]).toEqual([JSON.stringify(['flag:L30:0'])]);
    });

    it('a tie between equal-size sets is broken by eventId (numeric), never by list position', () => {
        // two independent ways through the Gate, one event each: the smaller id wins (L9 < L10, numerically)
        const R = {
            Start: {
                exits: [{ name: 'gate-a', connected_region: 'Gate', access_rule: has('P10') },
                    { name: 'gate-b', connected_region: 'Gate', access_rule: has('P9') }],
                locations: [gsEv('P10', 'flag:L10:0'), gsEv('P9', 'flag:L9:0')],
            },
            Gate: { exits: [] },
        };
        const holds = makeRuleHolds(doc(R));
        for (const evs of permutations(gameStateEventsOf(R))) {
            expect(eventPrerequisites({ regions: R, ruleHolds: holds, here: 'Start', items: {}, events: evs, target: 'Gate' })
                .map((e) => e.eventId)).toEqual(['flag:L9:0']);
        }
    });

    it('the L40 derailment is survived WITHOUT the namedItemsOf filter: a named dead-end event offered first is not taken', () => {
        // the Dead room's press IS named (by an exit nowhere near the target), so the filter keeps it: the closure itself
        // must not walk into the dead end
        const R = {
            Dead: { exits: [], locations: [gsEv('Press', 'flag:L40:1')] },
            Start: {
                exits: [{ name: 'to-dead', connected_region: 'Dead', access_rule: TRUE },
                    { name: 'to-gate', connected_region: 'Gate', access_rule: has('Opened') }],
                locations: [gsEv('Opened', 'flag:L64:2')],
            },
            Gate: { exits: [{ name: 'gate-far', connected_region: 'Far', access_rule: has('Press') }], locations: [{ name: 'Prize' }] },
            Far: { exits: [] },
        };
        const events = gameStateEventsOf(R);
        expect(events.map((e) => e.item)).toEqual(['Press', 'Opened']); // the dead-end one is offered FIRST
        const pre = eventPrerequisites({ regions: R, ruleHolds: makeRuleHolds(doc(R)), here: 'Start', items: {}, events, target: 'Gate' });
        expect(pre.map((e) => e.item)).toEqual(['Opened']);
    });

    it('a search past its node budget THROWS by name — never a guess', () => {
        const { R, holds, events } = trap();
        // from inside Side the way out needs B, and B needs A: a two-event answer (iterative deepening visits 3 nodes)
        const ask = (nodeBudget) => eventPrerequisites({
            regions: R, ruleHolds: holds, here: 'Side', items: {}, events, target: 'Start', ...(nodeBudget ? { nodeBudget } : {}),
        });
        expect(ask().map((e) => e.eventId)).toEqual(['flag:L20:0', 'flag:L20:4']);
        expect(() => ask(2)).toThrow(/eventPrerequisites: .*node budget of 2/);
    });

    it('deriveLegs credits the crossing and never walks the gated landing without its event', () => {
        const rules = graph();
        rules.regions[1].Far.locations = [{ name: 'Far chest' }];
        rules.regions[1].Pocket.locations = [{ name: 'Pocket gem' }];
        const pickups = [
            { sphere: '0.1', location: 'Sword spot', item: 'Sword' },
            { sphere: '1.1', location: 'Far chest', item: 'Coin' },
            { sphere: '1.2', location: 'Pocket gem', item: 'Gem' },
        ];
        const out = deriveLegs({
            regions: rules.regions[1], ruleHolds: makeRuleHolds(rules), start: 'Room', pickups,
            events: gameStateEventsOf(rules.regions[1]),
        });
        expect(out.legs[1].brokeOnTheWay).toEqual(['flag:L0:1']);
        // with the event held the leg back into the pocket MAY use the landing (Far → Pocket)
        expect(out.legs[2].regions).toEqual(['Far', 'Pocket']);
        // the same walk WITHOUT the events wired cannot take the landing: it goes round by the Hub
        const blind = deriveLegs({ regions: rules.regions[1], ruleHolds: makeRuleHolds(rules), start: 'Room', pickups });
        expect(blind.legs[2].regions).toEqual(['Far', 'Hub', 'Room', 'Pocket']);
    });

    it('deriveLegs breaks goal-first when the walk never crossed the obstacle', () => {
        // Sword lies in Far, reached by a side door; the Pocket gem is behind the rock or the landing
        const rules = doc({
            Menu: { exits: [{ name: 'go', connected_region: 'Room', access_rule: TRUE }] },
            Room: {
                exits: [
                    { name: 'room-pocket', connected_region: 'Pocket', access_rule: SWORD },
                    { name: 'room-far', connected_region: 'Far', access_rule: TRUE },
                ],
                locations: [ev()],
            },
            Pocket: { exits: [], locations: [{ name: 'Pocket gem' }] },
            Far: {
                exits: [{ name: 'far-pocket', connected_region: 'Pocket', access_rule: has(EV) }],
                locations: [{ name: 'Sword spot' }],
            },
        });
        // Far → Pocket needs the event; Far has no way back to Room — so the Room must be visited first:
        // here Far → Room is absent, which makes the gem need the event at Room BEFORE leaving it. Give
        // the walk a way back so the goal-first leg is walkable:
        rules.regions[1].Far.exits.push({ name: 'far-room', connected_region: 'Room', access_rule: TRUE });
        rules.regions[1].Room.exits[0].access_rule = has('Hammer'); // the rock can't be walked through
        rules.regions[1].Room.locations[0].access_rule = SWORD;
        const out = deriveLegs({
            regions: rules.regions[1], ruleHolds: makeRuleHolds(rules), start: 'Room',
            pickups: [{ sphere: '0.1', location: 'Sword spot', item: 'Sword' },
                { sphere: '1.1', location: 'Pocket gem', item: 'Gem' }],
            events: gameStateEventsOf(rules.regions[1]),
        });
        expect(out.legs.map((l) => [l.sphere, l.goal, l.regions.join('>')])).toEqual([
            ['0.1', 'Sword spot', 'Room>Far'],
            ['1.1<flag:L0:1', EV, 'Far>Room'],
            ['1.1', 'Pocket gem', 'Room>Far>Pocket'],
        ]);
        expect(out.legs[1].event).toMatchObject({ id: 'flag:L0:1', prerequisiteFor: '1.1' });
    });

    /**
     * ⛓ RULES survey-staging — the flags each VISIT boots with: the events the walk CLEARED in an earlier visit, in
     * the runtimes' `{level, tag}` shape. Room and Pocket are level 0, Far level 1, Hub level 2.
     */
    const LEVEL = { Room: 0, Pocket: 0, Far: 1, Hub: 2 };
    const levelOfRegion = (r) => LEVEL[r];
    const ROCK = { level: 0, tag: 1 };
    const crossingWalk = (rules, events = gameStateEventsOf(rules.regions[1])) => {
        rules.regions[1].Far.locations = [{ name: 'Far chest' }];
        rules.regions[1].Pocket.locations = [{ name: 'Pocket gem' }];
        return deriveLegs({
            regions: rules.regions[1], ruleHolds: makeRuleHolds(rules), start: 'Room', events,
            pickups: [{ sphere: '0.1', location: 'Sword spot', item: 'Sword' },
                { sphere: '1.1', location: 'Far chest', item: 'Coin' },
                { sphere: '1.2', location: 'Pocket gem', item: 'Gem' }],
        });
    };

    it('a flag cleared CROSSING is staged in every later visit, never in the clearing visit or before', () => {
        const out = crossingWalk(graph());
        // visits: Room (leg 0 + leg 1's crossing) | Far (leg 1's end, leg 2's start) | Pocket (leg 2's end)
        expect(out.credits.map((c) => [c.leg, c.at, c.event.eventId])).toEqual([[1, 0, 'flag:L0:1']]);
        expect(stagedPersistence({ legs: out.legs, credits: out.credits, levelOfRegion }))
            .toEqual([[], [ROCK], [ROCK]]);
    });

    it('an event the walk never cleared is never staged (no events wired: nothing at all)', () => {
        const rules = graph();
        // a second saved obstacle in the room, which no leg needs and no hop crosses
        rules.regions[1].Room.locations.push(ev({ name: 'R flag 4: other rock', event_id: 'flag:L0:4',
            item: { name: 'R flag 4: other rock' }, across: [], obstacle: { level: 0, tag: 4 } }));
        const out = crossingWalk(rules);
        const staged = stagedPersistence({ legs: out.legs, credits: out.credits, levelOfRegion });
        expect(staged.flat().some((f) => f.tag === 4)).toBe(false);
        expect(staged).toEqual([[], [ROCK], [ROCK]]);
        const blind = crossingWalk(graph(), []);
        expect(blind.credits).toEqual([]);
        expect(stagedPersistence({ legs: blind.legs, credits: blind.credits, levelOfRegion }).flat()).toEqual([]);
    });

    it('a GOAL-FIRST leg\'s event is staged from the visit after the one that broke it', () => {
        const rules = doc({
            Menu: { exits: [{ name: 'go', connected_region: 'Room', access_rule: TRUE }] },
            Room: {
                exits: [{ name: 'room-pocket', connected_region: 'Pocket', access_rule: has('Hammer') },
                    { name: 'room-far', connected_region: 'Far', access_rule: TRUE }],
                locations: [ev()],
            },
            Pocket: { exits: [], locations: [{ name: 'Pocket gem' }] },
            Far: {
                exits: [{ name: 'far-pocket', connected_region: 'Pocket', access_rule: has(EV) },
                    { name: 'far-room', connected_region: 'Room', access_rule: TRUE }],
                locations: [{ name: 'Sword spot' }],
            },
        });
        const out = deriveLegs({
            regions: rules.regions[1], ruleHolds: makeRuleHolds(rules), start: 'Room',
            pickups: [{ sphere: '0.1', location: 'Sword spot', item: 'Sword' },
                { sphere: '1.1', location: 'Pocket gem', item: 'Gem' }],
            events: gameStateEventsOf(rules.regions[1]),
        });
        // visits: Room | Far | Room (the goal-first leg breaks the rock here) | Far | Pocket
        expect(out.credits.map((c) => [c.leg, c.at, c.event.eventId])).toEqual([[1, 1, 'flag:L0:1']]);
        expect(stagedPersistence({ legs: out.legs, credits: out.credits, levelOfRegion }))
            .toEqual([[], [], [], [ROCK], [ROCK]]);
    });

    it('a Restart (Menu) starts a new visit; a cleared event with no obstacle {level, tag} refuses by name', () => {
        const event = { eventId: 'flag:L0:1', obstacle: ROCK };
        const legs = [{ regions: ['Room', 'Menu', 'Room'] }];
        expect(stagedPersistence({ legs, credits: [{ leg: 0, at: 0, event }], levelOfRegion }))
            .toEqual([[], [ROCK]]);
        expect(() => stagedPersistence({ legs, credits: [{ leg: 0, at: 0, event: { eventId: 'flag:L0:9' } }],
            levelOfRegion })).toThrow(/flag:L0:9.*no obstacle \{level, tag\}/);
    });
});

describe('namedItemsOf — every item a rule names, whatever the rule kind', () => {
    const base = new URL('../../frontend/presets/seedling_playthrough/AP_14089154938208861744/AP_14089154938208861744_', import.meta.url);
    const rules = JSON.parse(readFileSync(new URL(`${base}rules.json`), 'utf8'));
    const { regions } = walkGraphOf(rules);

    /** An independent raw scan: item name → the kinds of the rules that name it. */
    const kindsOf = () => {
        const out = new Map();
        const walk = (r) => {
            if (!r || typeof r !== 'object') return;
            const a = r.args ?? {};
            for (const n of [a.item_name, ...(a.item_names ?? []), ...Object.keys(a.item_counts ?? {})]) {
                if (typeof n === 'string') out.set(n, (out.get(n) ?? new Set()).add(r.rule));
            }
            Object.values(r).forEach(walk);
        };
        for (const reg of Object.values(regions)) {
            for (const x of [...reg.exits ?? [], ...reg.locations ?? []]) walk(x.access_rule);
        }
        return out;
    };

    it('holds the names only HasAny / HasAll / count rules carry (the exported Seedling world)', () => {
        const kinds = kindsOf();
        const withoutHas = [...kinds].filter(([, k]) => !k.has('Has')).map(([n]) => n);
        const onlyCounted = [...kinds].filter(([, k]) => [...k].every((x) => /Counts?$/.test(x))).map(([n]) => n);
        expect(withoutHas.length).toBeGreaterThan(onlyCounted.length);
        expect(onlyCounted.length).toBeGreaterThan(0);
        expect([...namedItemsOf(regions)].sort()).toEqual([...kinds.keys()].sort());
    });

    it('so the listed order of that world has a route', () => {
        const log = readFileSync(new URL(`${base}sphere_log.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
        const priced = priceOrdering({
            regions, ruleHolds: makeRuleHolds(rules), start: restartTargetFor(rules, '1'), ordering: 'listed',
            rows: rowsOfSphereLog(log, regions, '1', goalItemOf(rules)), restart: true, restartPenalty: Infinity,
        });
        expect(restartTargetFor(rules, '1')).toBeTruthy();
        expect(priced.error).toBeUndefined();
        expect(priced.metrics.legs).toBeGreaterThan(0);
    });
});
