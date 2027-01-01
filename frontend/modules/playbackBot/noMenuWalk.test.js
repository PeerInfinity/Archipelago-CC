/**
 * AVOID THE MENU — the bot follows the order planned ahead (`noMenuOrder.js`, `noMenuWorld.js` `PlanAhead`). Small worlds with rooms
 * whose walker can fail (`roomsApp.testkit.js`), without rooms (`plainWorld.testkit.js`), and committed ones (`presetWalk.testkit.js`).
 *
 *   Menu → Start ⇄ Cell (the lever) · Start → Pit, Start → Vault: one way, until the lever is pulled
 *
 * Nothing says that the lever is worth anything: with it no Restart is needed, without it one is.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEVER, has, makeApp, run } from './roomsApp.testkit.js';
import { presetOf, walkPreset } from './presetWalk.testkit.js';
import { usePlainWorlds, world } from './plainWorld.testkit.js';
import { TARGET_SOURCES } from './playbackBotUI.js';
import { WALK_ORDERS } from './walkOrder.js';

const EXITS = {
    Menu: [['GameStart', 'Start']], Start: [['in', 'Cell'], ['drop', 'Pit'], ['gate', 'Vault']], Cell: [['out', 'Start']],
    Pit: [['ladder', 'Start', has(LEVER)]], Vault: [['door', 'Start', has(LEVER)]],
};
const PLACES = { 'Pit chest': 'Pit', 'Vault chest': 'Vault' };
const SPHERE = ['Vault chest', 'Pit chest'];
const LEVER_FIRST = ['Start > Cell', LEVER, 'Cell > Start'];
const sorted = (list) => [...list].sort();
function app(more = {}) {
    const a = makeApp({ exits: EXITS, places: PLACES, sphere: SPHERE, ...more });
    a.bot.setWalkOrder(WALK_ORDERS.avoidMenu);
    return a;
}
const isLever = (t) => t.name === LEVER;

describe('in rooms', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

    it.each([['Play', 'play'], ['Instant', 'instant']])('%s: an obstacle that saves a menu trip is broken first; the order of the plan, one plan', async (_name, how) => {
        const a = app();
        void a.bot[how]();
        await run();
        expect(a.moves.slice(0, 3)).toEqual(LEVER_FIRST);
        expect([sorted(a.checked), a.restarts, a.bot.getStatus()]).toEqual([sorted(SPHERE), 0, 'finished — 2 locations visited']);
        expect(a.bot.getPlanTimings()).toMatchObject({ plans: 1, spared: [] });
    });
    it('the default order does not: it restarts, and makes no plan', async () => {
        const a = makeApp({ exits: EXITS, places: PLACES, sphere: SPHERE });
        void a.bot.play();
        await run();
        expect([a.moves[0], a.checked, a.pulled, a.restarts]).toEqual(['Start > Vault', SPHERE, [], 1]);
        expect(a.bot.getPlanTimings().plans).toBe(0);
    });
    it('Step: the same way, a step at a time', async () => {
        const a = app();
        void a.bot.step();
        await run(200);
        expect([a.moves, a.checked]).toEqual([['Start > Cell'], []]);
        for (let i = 0; i < 20 && a.checked.length < 2; i += 1) { void a.bot.step(); await run(200); }
        expect([a.moves.slice(0, 3), sorted(a.checked), a.restarts]).toEqual([LEVER_FIRST, sorted(SPHERE), 0]);
    });

    describe('an obstacle that fails is left out, at the price of a Restart', () => {
        const ends = (a) => {
            expect([sorted(a.checked), a.pulled, a.restarts, a.bot.getStatus()]).toEqual([sorted(SPHERE), [], 1, 'finished — 2 locations visited']);
            expect(a.bot.getPlanTimings()).toMatchObject({ plans: 2, spared: [LEVER] });
        };
        const failed = (b, t, more = {}) => b.onWalkFailed({ target: t, reason: 'no way found', ...more });
        it.each([
            ['the walker finds no way to it', { on: (a, t) => isLever(t) && (failed(a.bot, t), true) }],
            ['the room does not take it', null, (_a, t) => isLever(t)],
            ['no way to an exit on the way to it, found later', { on: (a, t) => t.name === 'in' && (failed(a.bot, t, { noPath: true }), true) }],
            ['the room does not take an exit on the way to it', null, (_a, t) => t.name === 'in'],
        ])('%s', async (_name, more, refuse) => {
            const a = app(more ?? {});
            a.refuse = refuse;
            void a.bot.play();
            await run();
            ends(a);
        });
        it('after a Step: the next Step goes on without it', async () => {
            const a = app({ on: (b, t) => isLever(t) && (failed(b.bot, t), true) });
            for (let i = 0; i < 30 && a.checked.length < 2; i += 1) { void a.bot.step(); await run(200); }
            expect([sorted(a.checked), a.pulled, a.restarts]).toEqual([sorted(SPHERE), [], 1]);
        });
        it('the walker ends at another door each time', async () => {
            const a = app({ on: (b, t) => t.name === 'in' && b.here === 'Start' && (b.move('Menu', 'hole'), b.move('Start', 'GameStart'), true) });
            void a.bot.play();
            await run(30000);
            ends({ ...a, restarts: a.restarts });
        });
    });
    it('a place that fails stops the bot, as in every order', async () => {
        const a = app({ on: (b, t) => t.name.endsWith('chest') && (b.bot.onWalkFailed({ target: t, reason: 'no way found' }), true) });
        void a.bot.play();
        await run();
        expect([a.checked, a.bot.getStatus()]).toEqual([[], expect.stringMatching(/^error: .*no way found/)]);
    });

    describe('the game is not as the plan expects', () => {
        it('moved by hand to where only a Restart leads on: another plan, from there', async () => {
            const a = app();
            void a.bot.play();
            await vi.waitFor(() => expect(a.here).toBe('Cell'), { interval: 1 });
            a.move('Pit');
            await run();
            expect([a.checked[0], sorted(a.checked), a.bot.getStatus()]).toEqual(['Pit chest', sorted(SPHERE), 'finished — 2 locations visited']);
            expect(a.bot.getPlanTimings().plans).toBeLessThanOrEqual(3);
            expect(a.restarts).toBe(1);
        });
        it('moved by hand to where a walk leads on: the same plan', async () => {
            const a = app();
            void a.bot.play();
            await vi.waitFor(() => expect(a.here).toBe('Cell'), { interval: 1 });
            a.move('Start');
            await run();
            expect([sorted(a.checked), a.restarts, a.bot.getPlanTimings().plans]).toEqual([sorted(SPHERE), 0, 1]);
        });
        it('never in circles: the room puts the player out each time', async () => {
            const a = app({ on: (b, t) => t.name.endsWith('chest') && (b.move('Start'), true) });
            void a.bot.play();
            await run(60000);
            expect(a.checked).toEqual([]);
            expect(a.bot.getPlanTimings().plans).toBeLessThan(6);
        });
    });

    describe('a plan that is being made', () => {
        /** Every look at the clock takes 31 ms, so the page gets its turn after each piece. */
        const slowly = () => { let t = 0; vi.spyOn(performance, 'now').mockImplementation(() => (t += 31)); };
        const begun = async () => {
            slowly();
            const a = app();
            void a.bot.play();
            await vi.waitFor(() => expect(a.bot.getStatus()).toBe('planning the order…'), { interval: 1 });
            return a;
        };
        it('shows that it is; then the walk', async () => {
            const a = await begun();
            expect(a.moves).toEqual([]);
            await run(20000);
            expect([sorted(a.checked), a.restarts]).toEqual([sorted(SPHERE), 0]);
        });
        it.each([
            ['Stop', (a) => a.bot.stop(), 'idle'],
            ['another order', (a) => a.bot.setWalkOrder(WALK_ORDERS.inOrder), 'idle'],
            ['a new world', (a) => a.bot.reset(), 'idle'],
        ])('%s drops it: nobody walks', async (_name, act, status) => {
            const a = await begun();
            act(a);
            await run(20000);
            expect([a.moves, a.bot.getStatus(), a.bot.getPlanTimings().plans]).toEqual([[], status, 0]);
        });
        it('a move by hand drops it: one from the new place is made', async () => {
            const a = await begun();
            a.move('Pit');
            await run(30000);
            expect([a.checked[0], sorted(a.checked), a.restarts]).toEqual(['Pit chest', sorted(SPHERE), 1]);
        });
    });

    it.each([
        ['the world cannot be read', (a) => { a.bot._getRulesJson().game_info = { 1: { accumulator_rules: [{ pattern: '(', target: 'x' }] } }; }],
        ['the planner fails half-way', (a) => {
            const make = a.bot._ahead.make.bind(a.bot._ahead);
            a.bot._ahead.make = (state, w, how) => make(state, { ...w, holds: () => { throw new Error('a fault'); } }, how);
        }],
    ])('%s: no plan, one line for each place the bot stood at, and the listed order goes on', async (_name, harm) => {
        const a = app();
        harm(a);
        void a.bot.play();
        await run();
        expect([a.checked, a.bot.getStatus(), a.bot.getPlanTimings().plans]).toEqual([SPHERE, 'finished — 2 locations visited', 0]);
        expect(a.bot.getLog().filter((l) => /^no planned order/.test(l))).toHaveLength(2);
    });

    it('Loop mode and Discovery make no plan', async () => {
        const loop = app({ loop: true });
        void loop.bot.play();
        await run();
        const found = app({ found: new Set(['Start']) });
        void found.bot.play();
        await run();
        expect([loop, found].map((a) => a.bot.getPlanTimings().plans)).toEqual([0, 0]);
    });
});

describe('without rooms', () => {
    usePlainWorlds();
    const WAYS = { Menu: [['Start', 'Field']], Field: [['Hole', 'Pit'], ['Gate', 'Yard']], Yard: [['Back', 'Field']], Pit: [] };
    it('the place behind the one-way step comes last', async () => {
        const w = world({ exits: WAYS, goals: ['Pit', 'Yard'], twoWay: false });
        w.bot.setWalkOrder(WALK_ORDERS.avoidMenu);
        expect(await w.play()).toMatch(/^finished/);
        expect([w.checked, w.restarts]).toEqual([['Yard chest', 'Pit chest'], 0]);
    });
    /** The world's list of places, all in reach: what the 'reachable' source reads. */
    const listed = (w) => {
        const data = w.bot._getStaticData();
        data.locations = new Map([...data.regions].flatMap(([region, r]) => r.locations.map((l) => [l.name, { ...l, region }])));
        const proxy = w.bot._stateManagerProxy;
        const before = proxy.getLatestStateSnapshot;
        proxy.getLatestStateSnapshot = () => ({ ...before(), locationReachability: Object.fromEntries([...data.locations.keys()].map((n) => [n, 'reachable'])) });
    };
    it('Any reachable location: one at a time in the order of one plan; all at once without any', async () => {
        for (const [how, plans] of [['play', 1], ['instant', 0]]) {
            const w = world({ exits: WAYS, goals: ['Pit', 'Yard'], twoWay: false });
            listed(w);
            w.bot.setTargetSource(TARGET_SOURCES.reachable);
            w.bot.setWalkOrder(WALK_ORDERS.avoidMenu);
            void w.bot[how]();
            await w.time();
            expect(w.bot.getPlanTimings().plans).toBe(plans);
            if (how === 'play') expect([w.checked.length, w.checked.at(-1), w.restarts]).toEqual([4, 'Pit chest', 0]);
        }
    });
    it('Any reachable location, and planning fails: the listed order, to the end', async () => {
        const w = world({ exits: WAYS, goals: ['Pit', 'Yard'], twoWay: false });
        listed(w);
        w.bot._getRulesJson().game_info = { 1: { accumulator_rules: [{ pattern: '(', target: 'x' }] } };
        w.bot.setTargetSource(TARGET_SOURCES.reachable);
        w.bot.setWalkOrder(WALK_ORDERS.avoidMenu);
        void w.bot.play();
        await w.time();
        expect([w.checked.slice(0, 2), w.checked.length]).toEqual([['Pit chest', 'Yard chest'], 4]);
        expect(w.bot.getStatus()).toMatch(/^finished/);
        expect(w.bot.getLog().some((l) => /^no planned order/.test(l))).toBe(true);
    });
});

describe('committed worlds', () => {
    const NODES = 'action_nodes_closing_film';
    it('where the plan has nothing, the bot does what the default order does', async () => {
        const p = presetOf(NODES);
        const empty = [];
        for (const here of Object.keys(p.rules.regions['1'])) {
            const [plan, listed] = [WALK_ORDERS.avoidMenu, WALK_ORDERS.inOrder].map((order) => walkPreset(p, { here, order }));
            for (const w of [plan, listed]) w.bot._mayRestart = () => false; // its rooms have no Restart; the kit plays without rooms
            const first = [];   // the first plan's entries, and the place the bot chose by it
            const choose = plan.bot._plannedRow.bind(plan.bot);
            plan.bot._plannedRow = () => { const row = choose(); first.push(plan.bot._ahead._plan.entries.length, row.locationName); return row; };
            const said = [await plan.play(), await listed.play()];
            if (first[0] !== 0) continue;
            empty.push(here);
            expect([first[1], plan.picks, said[0]]).toEqual([listed.bot._queue[0].locationName, listed.picks, said[1]]);
        }
        expect(empty.length).toBeGreaterThan(0);
    });
    it('the plan\'s own game: no more Restarts than the default order, and a new plan only where something was not as planned', async () => {
        const p = presetOf('seedling_playthrough');
        const plan = walkPreset(p, { order: WALK_ORDERS.avoidMenu });
        expect(await plan.play()).toMatch(/^finished/);
        const listed = walkPreset(p, { order: WALK_ORDERS.inOrder });
        await listed.play();
        expect(sorted(plan.picks)).toEqual(sorted(listed.picks));
        expect(plan.restarts).toBeLessThan(listed.restarts);
        expect(plan.bot.getPlanTimings().plans).toBeLessThan(plan.picks.length / 4);
    }, 60000);
});

describe('the seven other orders go where they went before this one came', () => {
    const WAYS = { Menu: [['Start']], Start: [['East'], ['Hall'], ['Shaft', has('Rope')]], East: [['Start'], ['Loft']], Loft: [['East']],
        Hall: [['Start'], ['Pit']], Pit: [['Den']], Den: [['Hall', has('Key')]], Shaft: [] };
    const ITEMS = { East: 'Coin', Loft: 'Rope', Hall: 'Map', Pit: 'Gem', Den: 'Key', Shaft: 'Coin' };
    const SPHERES = [['Pit', 'Loft', 'Den'], ['East', 'Hall'], ['Shaft']];
    const made = {
        rules: {
            regions: { 1: Object.fromEntries(Object.entries(WAYS).map(([name, list]) => [name, {
                exits: list.map(([to, rule]) => ({ name: `${name} > ${to}`, connected_region: to, access_rule: rule ?? null })),
                locations: ITEMS[name] ? [{ name, id: 1, item: { name: ITEMS[name], player: 1, advancement: ['Rope', 'Key'].includes(ITEMS[name]) } }] : [],
            }])) },
            start_regions: { 1: { default: ['Menu'] } }, exporter: { 1: { return_to_menu: true } },
        },
        sphere: SPHERES.flatMap((names, i) => names.map((name, j) => ({ sphereIndex: `${i}.${j + 1}`, locations: [name] }))),
    };
    const NEAREST = 'East Loft Hall Pit Den Shaft';
    it.each([
        [WALK_ORDERS.inOrder, 'Pit Loft Den East Hall Shaft', 1, 19],
        [WALK_ORDERS.sphereCheapest, 'Loft Pit Den Hall East Shaft', 0, 13],
        [WALK_ORDERS.reachableCheapest, NEAREST, 0, 11],
        ['sphere-cheapest+sweep+grab', NEAREST, 0, 11],
        ['reachable-cheapest+pocket-item', NEAREST, 0, 11],
        ['reachable-cheapest+pocket-item+grab', NEAREST, 0, 11],
        ['reachable-cheapest+lookahead', 'East Hall Pit Den Loft Shaft', 0, 13],
    ])('%s', async (order, picks, restarts, moves) => {
        const w = walkPreset(made, { order });
        expect(w.bot.getWalkOrder()).toBe(order);
        await w.play();
        expect([w.picks.join(' '), w.restarts, w.moves, w.bot.getPlanTimings().plans]).toEqual([picks, restarts, moves, 0]);
    });
});
