/**
 * ⚖ (the maintainer 2026-12-26, 0c3a66a1) The Playback Bot's walk to an exit it can't reach takes another exit of the same part to the same
 * region. Seedling's Level 84 is a hole of 3 by 3 exits into Level 85, and the bot lands on its middle. There it falls on at once
 * (`mazePitLanding.test.js`); here the middle is no pit (`staysOnLanding`), so that it stands on it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { TARGET_SOURCES } from '../playbackBot/playbackBotUI.js';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, botInMaze, regionOf } from './botInMaze.testkit.js';
import { EXIT_WALK_STATES, findPath, planToExit, stateWalkPlanner } from './mazeAutopather.js';
import { leads, wrongExitWalk } from './mazeExitLedSearch.testkit.js';
import { roomOf } from './mazeLedSearch.testkit.js';
import { createState, hasItemActions, sharedWorldOwnerAt } from './mazeRoomEngine.js';
import { doorInto, regions, rules, staysOnLanding } from './playthroughMaze.testkit.js';

const rigs = [];
afterEach(() => { for (const R of rigs.splice(0)) R.close(); closeRigs(); });
const HOLE = 'level_84__r2c4', BELOW = 'level_85', DOOR = doorInto(HOLE), STAYS = staysOnLanding(rules, HOLE);
const GOAL = Object.values(regions).flatMap((r) => r.locations).map((l) => l.name).find((n) => /^Level 071 - /.test(n) && !/flag/.test(n));
const NAMED = regions[HOLE].exits.find((e) => e.connected_region === BELOW).name;
async function inTheHole({ view = 'js', ...more } = {}) {
    const R = await botInMaze({ view, world: STAYS, ...more, start: DOOR.sourceRegion, goals: [GOAL], held: allItems() });
    rigs.push(R);
    await R.come(DOOR);
    expect([R.gs.getCurrentRegion(), R.p.state.player_pos]).toEqual([HOLE, { x: 2, y: 2 }]);
    return R;
}

describe.each(['js', 'nes'])('%s view: on the middle of Level 84\'s hole', (view) => {
    it('Play: the bot is sent to the exit its route names, and goes down by the one beside it', async () => {
        const R = await inTheHole({ view });
        void R.bot.play(20);
        await R.until(() => R.gs.getCurrentRegion() !== HOLE || /^error/.test(R.bot.getStatus()));
        expect([R.sent[0], R.way()[0], R.errors]).toEqual([`exit ${NAMED}`, `MOVE ${HOLE}>${BELOW}`, []]);
        await R.until(() => R.has(GOAL) || /^(error|blocked)/.test(R.bot.getStatus()));
        expect([R.has(GOAL), regionOf(GOAL)]).toEqual([true, R.gs.getCurrentRegion()]);
    }, 60000);
});

it('an exit whose own rule does not hold is none to take: the bot stops as before', async () => {
    const world = structuredClone(STAYS);
    for (const e of world.regions['1'][HOLE].exits) if (e.name !== NAMED) e.access_rule = { rule: 'Has', args: { item_name: 'Goal' } };
    const R = await inTheHole({ world });
    void R.bot.play(20);
    await R.until(() => /^error/.test(R.bot.getStatus()));
    expect([R.way(), R.bot.getStatus()]).toEqual([[], expect.stringContaining('walkToTile: no path from (2,2) to')]);
}, 60000);

it('an exit the player names is the one the bot goes to, or it stops as before: a click takes no other', async () => {
    const R = await inTheHole();
    expect(R.bot.sendByClick({ kind: 'exit', name: NAMED, regionName: HOLE }).ok).toBe(true);
    await R.until(() => /^error/.test(R.bot.getStatus()) || R.gs.getCurrentRegion() !== HOLE);
    expect([R.way(), R.bot.getStatus()]).toEqual([[], expect.stringContaining('walkToTile: no path from (2,2) to')]);
    const near = [...R.p.world.exits.values()].find((e) => sharedWorldOwnerAt(R.p.world, e.x, e.y) === HOLE && Math.abs(e.x - 2) + Math.abs(e.y - 2) === 1);
    expect([near.targetRegion, R.bot.sendByClick({ kind: 'exit', name: near.exitName, regionName: HOLE })]).toEqual([BELOW, { ok: true }]);
    await R.until(() => R.gs.getCurrentRegion() !== HOLE || /^error/.test(R.bot.getStatus()));
    expect(R.way()).toEqual([`MOVE ${HOLE}>${BELOW}`]);
}, 60000);

it('the target source Discovery: the exit it was sent to counts as taken too, so it is not chosen again and again', async () => {
    const found = new Set([HOLE]), state = { isRegionDiscovered: (r) => found.has(r), isExitDiscovered: (r) => r === HOLE, isLocationDiscovered: () => false };
    const R = await inTheHole({ discovery: { isActive: () => true, state: () => state, ruleHolds: () => true, contentSettings: () => ({}) } });
    R.bot.setTargetSource(TARGET_SOURCES.discovery);
    void R.bot.play(20);
    await R.until(() => R.gs.getCurrentRegion() !== HOLE || /^error/.test(R.bot.getStatus()));
    const sent = R.sent[0].replace(/^exit /, ''), taken = R.bot.getTakenExits().map(([, e]) => e);
    expect([R.way()[0], taken.includes(sent), taken.length]).toEqual([`MOVE ${HOLE}>${BELOW}`, true, 2]);
}, 60000);

it('a Bot block of the Loops queue never comes here: it goes down by the exit its entry names, or stops there and says so', async () => {
    const onward = regions[BELOW].exits.find((e) => e.connected_region !== HOLE);
    for (const beside of [false, true]) {
        const R = await botInMaze({ start: HOLE, world: STAYS, goals: [GOAL], held: allItems(), loop: true });
        rigs.push(R);
        R.ls.stateManager.getStaticData = () => ({ regions: new Map(Object.entries(regions)) }); // for the exits' names
        R.move(DOOR);
        await R.run(1500);
        expect(R.p.state.player_pos).toEqual({ x: 2, y: 2 });
        const near = [...R.p.world.exits.values()].find((e) => sharedWorldOwnerAt(R.p.world, e.x, e.y) === HOLE && Math.abs(e.x - 2) + Math.abs(e.y - 2) === 1);
        const name = beside ? near.exitName : NAMED;
        const { x, y } = [...R.p.world.exits.values()].find((e) => e.exitName === NAMED);
        const asked = vi.spyOn(R.p, '_exitInReach'), left = vi.fn(), said = vi.fn();
        eventBus.subscribe('loopState:queueLeftPlan', left, 'test');
        eventBus.subscribe('loops:substrateActionCompleted', said, 'test');
        try {
            R.queue([[HOLE, BELOW, name], [BELOW, onward.connected_region, onward.name]], 'bot');
            await R.until(() => R.gs.getCurrentRegion() === onward.connected_region || said.mock.calls.some(([d]) => d.completed === false));
        } finally {
            eventBus.unsubscribe('loopState:queueLeftPlan', left, 'test');
            eventBus.unsubscribe('loops:substrateActionCompleted', said, 'test');
        }
        const failed = said.mock.calls.map(([d]) => d).filter((d) => d.completed === false);
        expect([R.way(), R.ls.regionSolver(HOLE), R.sent]).toEqual([beside ? [`MOVE ${HOLE}>${BELOW}`, `MOVE ${BELOW}>${onward.connected_region}`] : [], 'delegation', []]);
        expect(failed).toEqual(beside ? [] : [{ completed: false, reason: `The maze found no way to ${BELOW} (pit r${y} c${x}).`, retry: false, noWay: 'none' }]);
        expect([asked.mock.calls.length, left.mock.calls.length]).toEqual([0, 0]);
        R.close();
        rigs.pop();
    }
}, 60000);

describe('Level 16: the exit at (13,4) lies behind the others', () => {
    const IN = 'level_16__r1c9';
    it('the search ends at its limit, and the walk goes to one of them', async () => {
        const R = await botInMaze({ start: IN, goals: [], held: allItems() });
        rigs.push(R);
        await R.enter(IN);
        const { world } = R.p, v = R.p._visualizer, all = [...world.exits.values()].filter((e) => sharedWorldOwnerAt(world, e.x, e.y) === IN && e.targetRegion === 'level_17');
        const at = all.find((e) => e.x === 13 && e.y === 4), others = all.filter((e) => e !== at);
        let states = 0;
        const goal = v.exitInReach({ y: at.y, get x() { states += 1; if (states > 2 * EXIT_WALK_STATES) throw new Error('no limit'); return at.x; } }, others);
        expect(others.map((e) => `${e.x},${e.y}`)).toContain(`${goal.x},${goal.y}`);
        R.controller.walkTo({ kind: 'exit', name: at.exitName });
        R.controller.play(20);
        await R.until(() => R.gs.getCurrentRegion() !== IN);
        expect(R.way()).toEqual([`MOVE ${IN}>level_17`]);
    }, 60000);
    it('one of them that has a way is walked to by the plan its planner makes, though another one is nearer', async () => {
        const R = await botInMaze({ start: IN, goals: [], held: allItems() });
        rigs.push(R);
        await R.enter(IN);
        const { world, state } = R.p, all = [...world.exits.values()].filter((e) => e.targetRegion === 'level_17' && sharedWorldOwnerAt(world, e.x, e.y) === IN);
        const opts = { inventory: R.p.externalInventory, obstacleLib: world.obstacleLib, clearanceOpts: R.p._planningClearanceOpts(), excludeOtherExits: true };
        const plan = stateWalkPlanner(world, state, { ...opts, cap: EXIT_WALK_STATES }), ways = all.map((e) => [e, plan({ kind: 'tile', x: e.x, y: e.y })]).filter(([, w]) => w);
        expect(new Set(ways.map(([, w]) => w.length)).size).toBeGreaterThan(1);
        for (const [e, w] of ways) expect(planToExit(world, state, e, all.filter((o) => o !== e), opts)).toEqual({ x: e.x, y: e.y, inputs: w.inputs });
    }, 60000);
});

it('where the named exit has a way, the walk is the one its planner makes, whatever the others are', async () => {
    const R = await inTheHole(), { world } = R.p, all = [...world.exits.values()];
    let compared = 0;
    for (const from of all) {
        const state = { ...createState(world), player_pos: { x: from.x, y: from.y } };
        for (const named of all) {
            if (named === from) continue;
            const opts = { excludeOtherExits: true }, alone = planToExit(world, state, named, [], opts);
            const others = all.filter((e) => e !== named && e !== from);
            const y = planToExit(world, state, named, others, opts);
            if (alone) { compared += 1; expect(y).toEqual(alone); } else if (y) expect(others.some((e) => e.x === y.x && e.y === y.y)).toBe(true);
        }
    }
    expect(compared).toBeGreaterThan(0);
});

describe('⚖ (the maintainer 2027-01-02, a72425b9) the named exit is looked for by the search that looks towards it', () => {
    const rooms = Array.from({ length: 400 }, (_, seed) => roomOf(seed)).map((r) => ({ ...r, exits: [...r.world.exits.values()], opts: { inventory: r.held, excludeOtherExits: true } }));
    const here = ({ state: { player_pos: p } }, e) => e.x === p.x && e.y === p.y;

    it('Level 40: the Bot walks from the corner with the totem part out to Level 42, with no Restart to help it', async () => {
        const [first, then] = ['Level 040 - Totem Part 64,144', 'Level 042 - Totem Part 184,152'], door = { sourceRegion: 'level_39__r0c9', targetRegion: 'level_40__r35c20' };
        const R = await botInMaze({ start: door.sourceRegion, goals: [first, then], held: allItems() });
        rigs.push(R);
        await R.come({ ...door, exitName: regions[door.sourceRegion].exits.find((e) => e.connected_region === door.targetRegion).name });
        void R.bot.play(20);
        await R.until(() => R.has(then) || /^(error|blocked)/.test(R.bot.getStatus()), 300000);
        expect([R.has(first), R.has(then), R.errors]).toEqual([true, true, []]);
    }, 60000);

    it('small rooms: the walk of the plain search; where there is none, the nearest other exit; over a small limit the same walk or none', () => {
        const faults = [];
        for (const [seed, { world, state, exits, opts }] of rooms.entries()) {
            for (const named of exits.filter((e) => !here({ state }, e))) {
                const others = exits.filter((e) => e !== named && !here({ state }, e));
                faults.push(wrongExitWalk({ name: `${seed}`, world, state, named, others, opts }));
                const full = planToExit(world, state, named, [], opts);
                for (const cap of [5, 20]) { // it can give up sooner than the plain search does
                    const some = planToExit(world, state, named, [], { ...opts, cap });
                    if (some && !some.capped && JSON.stringify(some) !== JSON.stringify(full)) faults.push(`${seed}, ${cap}: another walk`);
                }
            }
        }
        expect(faults.filter(Boolean)).toEqual([]);
    }, 60000);

    it('the named exit goes before a nearer one that leads to the same place', () => {
        const pairs = rooms.flatMap((r) => r.exits.filter((e) => !here(r, e)).map((named) => ({ ...r, named, others: r.exits.filter((e) => e !== named && !here(r, e)) })));
        const farther = pairs.filter(({ world, state, named, others, opts }) => {
            const [a, b] = [named, others[0]].map((e) => e && planToExit(world, state, e, [], opts));
            return a && b && b.inputs.length < a.inputs.length;
        });
        expect(farther.length).toBeGreaterThan(0);
        for (const { world, state, named, others, opts } of farther) expect(planToExit(world, state, named, others, opts)).toMatchObject({ x: named.x, y: named.y });
    }, 60000);

    it('over the limit: no way in a room with strikes, a guess by the cells in the others; a proven no is never a guess', () => {
        const seen = { no: 0, guess: 0, proven: 0 };
        for (const { world, state, exits, opts } of rooms) {
            for (const e of exits.filter((x) => !here({ state }, x))) {
                const full = planToExit(world, state, e, [], opts), cut = planToExit(world, state, e, [], { ...opts, cap: 1 });
                if (!full) { expect(planToExit(world, state, e, [], { ...opts, cap: 1e6 })).toBe(null); seen.proven += 1; }
                if (!cut && full) { expect(hasItemActions(world) || !findPath(world, state.player_pos, { kind: 'tile', x: e.x, y: e.y }, opts)).toBe(true); seen.no += 1; }
                if (cut?.capped) { expect([hasItemActions(world), cut.x, cut.y]).toEqual([false, e.x, e.y]); seen.guess += 1; }
            }
        }
        expect(Object.values(seen).every((n) => n > 0), JSON.stringify(seen)).toBe(true);
    }, 60000);

    it('on the exit itself a walk is one that leaves it and comes back, never one of no steps', () => {
        let walks = 0;
        for (const { world, state, exits, opts } of rooms) {
            for (const e of exits.filter((x) => here({ state }, x))) {
                const way = planToExit(world, state, e, [], opts);
                if (!way || way.capped) continue;
                walks += 1;
                expect([way.inputs.length > 0, leads(world, state, way, opts)]).toEqual([true, true]);
            }
        }
        expect(walks).toBeGreaterThan(0);
    });
});
