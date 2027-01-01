/**
 * NO-MENU ORDER (`noMenuOrder.js`): the plan against small worlds made by hand, against every order of small random worlds,
 * and against the legs the route survey derives for the committed worlds that declare a way back to the menu.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { deriveLegs, makeRuleHolds } from '../../../scripts/procgen/surveyRoute.js';
import { goalItemOf, routeMetrics, walkGraphOf } from '../../../scripts/procgen/routeOrders.js';
import { gameStateEventsOf, gameStatePlaceNames } from '../procgenCore/eventRoute.js';
import { restartTargetFor } from '../procgenCore/restartRoute.js';
import { returnToMenu } from '../procgenCore/restartWarp.js';
import { noMenuOrderSteps, planNoMenuOrder } from './noMenuOrder.js';

const has = (...names) => ({ rule: 'HasAll', args: { item_names: names } });
const holdsAll = (rule, items) => (rule.args.item_names ?? [rule.args.item_name]).every((n) => items[n] > 0);

/** `ways`: 'A>B' or 'A>B:Key'; `places`: name → [region, item, needed item, more]. */
function small({ ways, places, events = [], ...more }) {
    const regions = {};
    const region = (n) => (regions[n] ??= { exits: [] });
    for (const way of ways) {
        const [, a, b, key] = /^(\w+)>(\w+)(?::(\w+))?$/.exec(way);
        region(b);
        region(a).exits.push({ name: way, connected_region: b, access_rule: key ? has(key) : null });
    }
    return { regions, here: 'Menu', home: 'Menu', mayRestart: true, holds: holdsAll,
        places: Object.entries(places).map(([name, [at, item, key, extra]]) => ({ name, region: at, item: item ?? null, rule: key ? has(key) : null, ...extra })),
        events: events.map(([name, at, across, key]) => ({ name, item: name, region: at, side: at, across: [].concat(across), rule: key ? has(key) : null })), ...more };
}
const names = (plan) => plan.entries.map((e) => e.name);

describe('noMenuOrder: small worlds', () => {
    it('takes what a walk comes back from before a way that has none back, the nearest first', () => {
        const plan = planNoMenuOrder(small({ ways: ['Menu>Hall', 'Hall>Menu', 'Hall>Pit', 'Hall>East', 'East>Hall'],
            places: { pit: ['Pit'], east: ['East'], hall: ['Hall'] } }));
        expect(names(plan)).toEqual(['hall', 'east', 'pit']);
        expect(plan).toMatchObject({ restarts: 0, complete: true, missing: [], timedOut: false });
    });
    it('the goal is the last of its area', () => {
        const plan = planNoMenuOrder(small({ ways: ['Menu>Far', 'Far>Menu'], places: { goal: ['Menu', null, null, { goal: true }], far: ['Far'] } }));
        expect(names(plan)).toEqual(['far', 'goal']);
    });
    it('of two ways without one back it takes the one that leads on to everything', () => {
        // The Wide way has more regions, but its end is shut; the Key for the way on lies in the Narrow one.
        const plan = planNoMenuOrder(small({ ways: ['Menu>Wide', 'Wide>Wider', 'Wider>Wide', 'Menu>Narrow', 'Narrow>Wide:Key'],
            places: { wide: ['Wider'], key: ['Narrow', 'Key'] } }));
        expect(names(plan)).toEqual(['key', 'wide']);
        expect(plan.restarts).toBe(0);
    });
    const torn = { ways: ['Menu>Left', 'Menu>Right'], places: { left: ['Left'], right: ['Right'] } };
    it('where no such order exists it takes one Restart', () => {
        const plan = planNoMenuOrder(small(torn));
        expect(names(plan).sort()).toEqual(['left', 'right']);
        expect(plan).toMatchObject({ restarts: 1, complete: true });
    });
    it('without the menu it plans the longest part and names the rest', () => {
        const world = { ...torn, places: { ...torn.places, more: ['Right'] }, mayRestart: false };
        const plan = planNoMenuOrder(small(world));
        expect(names(plan).sort()).toEqual(['more', 'right']);
        expect(plan).toMatchObject({ restarts: 0, complete: false, missing: ['left'] });
    });
    it('plans from where the player stands, with what is held', () => {
        const world = { ways: ['Menu>Hall', 'Hall>Pit', 'Pit>Hall:Rope'], places: { hall: ['Hall'], pit: ['Pit'] }, here: 'Pit' };
        expect(planNoMenuOrder(small(world)).restarts).toBe(1);
        expect(planNoMenuOrder(small({ ...world, had: { Rope: 1 } }))).toMatchObject({ restarts: 0, complete: true });
    });
    it('where nothing is left and nothing leads back, it goes on from the menu', () => {
        const plan = planNoMenuOrder(small({ ways: ['Menu>Hall', 'Hall>Menu', 'Menu>Pit'], places: { hall: ['Hall'] }, here: 'Pit' }));
        expect(names(plan)).toEqual(['hall']);
        expect(plan).toMatchObject({ restarts: 1, complete: true });
    });
    it('away from the start, what only leads on from here comes before the longer branch', () => {
        const plan = planNoMenuOrder(small({ ways: ['Cell>Long', 'Cell>Short', 'Menu>Long'], here: 'Cell',
            places: { one: ['Long'], two: ['Long'], lone: ['Short'] } }));
        expect(names(plan)[0]).toBe('lone');
        expect(plan).toMatchObject({ restarts: 1, complete: true });
    });
    it('an exit leads back only where the world is both ways, by its own rule', () => {
        expect(planNoMenuOrder(small(torn)).restarts).toBe(1);
        expect(planNoMenuOrder(small({ ...torn, twoWay: true }))).toMatchObject({ restarts: 0, complete: true });
    });
    it('an item for another slot opens nothing here; a place out of reach is no entry and not missing', () => {
        const plan = planNoMenuOrder(small({ ways: ['Menu>Vault:Key'], places: { sent: ['Menu', null], vault: ['Vault'] } }));
        expect(names(plan)).toEqual(['sent']);
        expect(plan.complete).toBe(true);
    });
    it('what the world collects by itself is held once it is in reach of the start, and is no entry', () => {
        const plan = planNoMenuOrder(small({ ways: ['Menu>Shrine:Key', 'Menu>Gate', 'Gate>End:Blessing'],
            places: { key: ['Gate', 'Key'], blessing: ['Shrine', 'Blessing', null, { auto: true }], end: ['End'] } }));
        expect(names(plan)).toEqual(['key', 'end']);
        expect(plan.restarts).toBe(0);
    });
});

describe('noMenuOrder: obstacles', () => {
    // The lever in the Menu room opens the gate; the way to the Gate room has none back.
    const gate = { ways: ['Menu>Yard', 'Yard>End:lever'], places: { yard: ['Yard'], end: ['End'] }, events: [['lever', 'Menu', []], ['bush', 'Menu', []]] };
    it('an obstacle that a later leg needs is an entry, at its place; one that nothing needs is not', () => {
        const plan = planNoMenuOrder(small(gate));
        expect(plan.entries).toEqual([{ kind: 'event', name: 'lever' }, { kind: 'place', name: 'yard' }, { kind: 'place', name: 'end' }]);
        expect(plan.restarts).toBe(0);
    });
    it('one that is held already is no entry', () => {
        expect(names(planNoMenuOrder(small({ ...gate, had: { lever: 1 } })))).toEqual(['yard', 'end']);
    });
    it('one that the route planner breaks on its own way is no entry', () => {
        const plan = planNoMenuOrder(small({ ways: ['Menu>Yard:lever'], places: { yard: ['Yard'] }, events: [['lever', 'Menu', []]] }));
        expect(names(plan)).toEqual(['yard']);
        expect(plan.restarts).toBe(0);
    });
    it('a needed obstacle that needs another brings it along', () => {
        const plan = planNoMenuOrder(small({ ways: ['Menu>Shed', 'Shed>Lane', 'Lane>Yard', 'Yard>End:lever', 'Lane>Loft:oil', 'Loft>Lane'],
            places: { shed: ['Shed'], lane: ['Lane'], yard: ['Yard'], end: ['End'] }, events: [['oil', 'Menu', []], ['lever', 'Loft', []]] }));
        expect(plan).toMatchObject({ restarts: 0, complete: true });
        expect(names(plan)).toEqual(['oil', 'shed', 'lever', 'lane', 'yard', 'end']);
    });
});

/** A generator of numbers below n, the same for the same seed. */
const dice = (seed) => (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
function randomWorld(seed, more = {}) {
    const roll = dice(seed * 7919 + 1);
    const at = ['Menu', 'A', 'B', 'C', 'D', 'E'];
    const key = () => (roll(3) ? '' : `:K${roll(3)}`);
    const ways = new Set();
    at.slice(1).forEach((r, i) => ways.add(`${at[roll(i + 1)]}>${r}${key()}`));
    for (let n = 0; n < 5; n += 1) { const [a, b] = [at[roll(6)], at[roll(6)]]; if (a !== b) ways.add(`${a}>${b}${key()}`); }
    const places = {};
    for (let n = 0; n < 6; n += 1) places[`p${n}`] = [at[roll(6)], n < 3 ? `K${n}` : null, roll(4) ? null : `K${roll(3)}`];
    return small({ ways: [...ways], places, ...more });
}
/** By trying everything: can a walk from `here` (`menu`: with any number of Restarts) take every place of `goal`? */
function walkable(world, goal, menu = false) {
    const seen = new Set();
    const open = [[world.here, []]];
    while (open.length) {
        const [at, got] = open.pop();
        const key = `${at}|${[...got].sort()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (got.length === goal.length) return true;
        const items = Object.fromEntries(world.places.filter((p) => got.includes(p.name) && p.item).map((p) => [p.item, 1]));
        for (const p of world.places) if (p.region === at && !got.includes(p.name) && (!p.rule || holdsAll(p.rule, items))) open.push([at, [...got, p.name]]);
        for (const e of world.regions[at].exits) if (!e.access_rule || holdsAll(e.access_rule, items)) open.push([e.connected_region, got]);
        if (menu) open.push([world.home, got]);
    }
    return false;
}

describe('noMenuOrder: against every order of small random worlds', () => {
    const worlds = Array.from({ length: 300 }, (_x, seed) => randomWorld(seed));
    it('needs no menu exactly where a walk without it exists, and takes every place once', () => {
        const seen = { free: 0, menu: 0 };
        for (const world of worlds) {
            const plan = planNoMenuOrder(world);
            expect(plan.complete).toBe(true);
            expect(new Set(names(plan)).size).toBe(plan.entries.length);
            expect(plan.restarts === 0).toBe(walkable(world, names(plan)));
            seen[plan.restarts ? 'menu' : 'free'] += 1;
        }
        expect(Math.min(seen.free, seen.menu)).toBeGreaterThan(10);   // both answers were asked for
    });
    it('from every region of them: everything, wherever that can be had at all', () => {
        const seen = { all: 0, lost: 0 };
        for (const world of worlds.slice(0, 120)) {
            for (const here of Object.keys(world.regions)) {
                const plan = planNoMenuOrder({ ...world, here });
                const wanted = [...names(plan), ...plan.missing];
                expect(plan.complete).toBe(walkable({ ...world, here }, wanted, true));
                if (plan.complete) expect(plan.restarts === 0).toBe(walkable({ ...world, here }, wanted));
                seen[plan.complete ? 'all' : 'lost'] += 1;
            }
        }
        expect(seen.all).toBeGreaterThan(seen.lost);
    });
    it('a world with every way both ways never needs the menu', () => {
        for (let seed = 0; seed < 100; seed += 1) expect(planNoMenuOrder(randomWorld(seed, { twoWay: true }))).toMatchObject({ restarts: 0, complete: true });
    });
});

/** One committed world as the planner's input. */
function worldOf(rules) {
    const regions = rules.regions['1'];
    const home = restartTargetFor(rules, '1');
    const goal = goalItemOf(rules, '1');
    const left = gameStatePlaceNames(regions);
    const places = Object.entries(regions).flatMap(([region, r]) => (r.locations ?? []).filter((l) => !left.has(l.name)).map((l) => ({
        name: l.name, region, rule: l.access_rule ?? null, item: l.item?.name ?? null, progression: l.item?.advancement === true,
        goal: goal !== null && l.item?.name === goal, auto: l.id == null })));
    return { regions, twoWay: walkGraphOf(rules, '1').assumeBidirectional, here: home, home, mayRestart: true, places,
        events: gameStateEventsOf(rules, '1'), holds: makeRuleHolds(rules), limit: Infinity };
}
const PRESETS = new URL('../../presets/', import.meta.url);
/** The committed worlds that declare a way back to the menu and have obstacles; one world per text. */
const committed = (() => {
    const found = new Map();
    for (const game of readdirSync(PRESETS, { withFileTypes: true }).filter((d) => d.isDirectory())) {
        const dir = new URL(`${game.name}/`, PRESETS);
        for (const seed of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
            let text;
            try { text = readFileSync(new URL(`${seed.name}/${seed.name}_rules.json`, dir), 'utf8'); } catch { continue; }
            if (!text.includes('"return_to_menu"') || !text.includes('"game_state"')) continue;
            const rules = JSON.parse(text);
            if (returnToMenu(rules, '1') && gameStateEventsOf(rules, '1').length) found.set(`${game.name}/${seed.name}`, rules);
        }
    }
    return [...found];
})();

/** The survey's own legs for a plan's entries: how many begin with a Restart. It throws where a leg has no way. */
function restartsOfLegs(world, rules, entries, restart) {
    const item = new Map([...world.places, ...world.events].map((x) => [x.name, x.item]));
    const { legs, hops } = deriveLegs({ regions: walkGraphOf(rules, '1').regions, ruleHolds: world.holds, start: world.here, restart, events: world.events,
        pickups: entries.map((e) => ({ sphere: '0', location: e.name, item: item.get(e.name) })) });
    return routeMetrics(legs, hops).restarts;
}

describe('noMenuOrder: the committed worlds with a way back to the menu and obstacles', () => {
    it('there are some', () => { expect(committed.length).toBeGreaterThan(0); });
    it.each(committed)('%s', (_name, rules) => {
        const world = worldOf(rules);
        const plan = planNoMenuOrder(world);
        expect(plan.complete).toBe(true);
        const places = names({ entries: plan.entries.filter((e) => e.kind === 'place') });
        expect(new Set(places).size).toBe(places.length);
        expect(places.length + plan.missing.length).toBeLessThanOrEqual(world.places.filter((p) => !p.auto).length);
        // The survey, a route planner of its own, finds a way for every leg in this order; without the menu where the plan needs none.
        // (Where the menu is in play it restarts before it breaks an obstacle on purpose; the bot breaks first. So no count there.)
        const menu = plan.restarts > 0;
        const restarts = restartsOfLegs(world, rules, plan.entries, menu);
        if (!menu) {
            expect(restarts).toBe(0);
            // Without any one of its obstacles the same order has no such way.
            for (const out of plan.entries.filter((e) => e.kind === 'event')) {
                expect(() => restartsOfLegs(world, rules, plan.entries.filter((e) => e !== out), false), out.name).toThrow(/NO path/);
            }
        }
        // The same input gives the same plan, also in pieces.
        const run = noMenuOrderSteps(worldOf(rules));
        let step = run.next();
        let pieces = 0;
        while (!step.done) { pieces += 1; step = run.next(); }
        expect(step.value.entries).toEqual(plan.entries);
        expect(pieces).toBeGreaterThan(plan.entries.length / 2);
    });
    it('only the work counts for the limit, not the pauses between its pieces', () => {
        let clock = 0;
        const run = noMenuOrderSteps({ ...worldOf(committed[0][1]), limit: 1000, now: () => clock });
        let step = run.next();
        while (!step.done) { clock += 5000; step = run.next(); }
        expect(step.value).toMatchObject({ timedOut: false, complete: true, ms: 0 });
    });
    it('at the time limit it answers with a part, and says so', () => {
        const world = worldOf(committed[0][1]);
        let clock = 0;
        const plan = planNoMenuOrder({ ...world, limit: 40, now: () => { clock += 1; return clock; } });
        expect(plan.timedOut).toBe(true);
        expect(plan.complete).toBe(false);
        expect(plan.entries.length).toBeGreaterThan(0);
        expect(plan.entries.length).toBeLessThan(world.places.length);
    });
});
