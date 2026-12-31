/**
 * ONE WALK TO THE LOCATION (⚖ the maintainer 2026-12-26, 5d29f88c): in the level of its next location the Playback Bot plans one walk
 * all the way there, on Play and by a click. Walked part by part it struck Level 67's block into a hole on the first part and could
 * not hold the button down on the second. Where no single walk is found, the bot goes part by part. The real bot, panel and walker on
 * the committed Seedling playthrough maze, in the JS view and in the NES view with its ROM.
 *
 * Mutants, each red here: the controller without `wayTo` (part by part); a location of another part sent without asking; a walk
 * planned again at each line; a credit when the walk is sent.
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import bus from '../../app/core/eventBus.js';
import { closeRigs, keepRowsInsideLevels } from '../nesMaze/loopModeRig.testkit.js';
import { TARGET_SOURCES } from '../playbackBot/playbackBotUI.js';
import { EVENTS, allItems, botInMaze, regionOf } from './botInMaze.testkit.js';
import { plansByStates, stateWalkPlanner } from './mazeAutopather.js';
import { PULL_PLAN_STATES, WHOLE_WALK_STATES } from './mazeAutopather.js';
import { createState, hasItemActions } from './mazeRoomEngine.js';
import { doorInto, everyone, regions, rules } from './playthroughMaze.testkit.js';
import { WAREHOUSE } from './tileArrival.fixture.js';

keepRowsInsideLevels();

const rigs = [];
afterEach(() => { for (const R of rigs.splice(0)) R.close(); closeRigs(); });
const rig = async (opts) => { const R = await botInMaze(opts); rigs.push(R); return R; };

const CHEST = 'Level 067 - Boss Key 4', IN = 'level_67__r6c11', DOOR = doorInto(IN);
const exitOf = (from, to) => regions[from].exits.find((e) => e.connected_region === to).name;
const FIRST_LEG = `exit ${exitOf(IN, regionOf(CHEST))}`;
/** The player at Level 67's door with every item, the chest next. */
async function atLevel67(view, more = {}) {
    const R = await rig({ view, start: DOOR.sourceRegion, goals: [CHEST], held: allItems(), ...more });
    await R.come(DOOR);
    expect(R.gs.getCurrentRegion()).toBe(IN);
    return R;
}

describe.each(['js', 'nes'])('%s view: Level 67\'s chest, in the part behind the line', (view) => {
    it.each(['Play', 'Instant', 'Step', 'a click'])('by %s: one walk, planned once, and its line on the screen', async (how) => {
        const R = await atLevel67(view), said = new Set(), plans = vi.spyOn(R.p._visualizer, '_findWay');
        if (how === 'a click') expect(R.bot.sendByClick({ kind: 'location', name: CHEST })).toEqual({ ok: true });
        else if (how === 'Instant') void R.bot.instant();
        else if (how === 'Play') void R.bot.play(20);
        for (let i = 0; i < 600 && !R.has(CHEST); i++) {
            if (how === 'Step') void R.bot.step();
            await R.run(how === 'Step' ? 400 : 50);
            if (!R.has(CHEST) && R.bot.getStatusText()) said.add(R.bot.getStatusText().replace(/^.* → /, '').replace(/ \(1\/1\)$/, ''));
        }
        expect(R.way()).toEqual([`MOVE ${IN}>${regionOf(CHEST)}`, `CHECK ${CHEST}`]);
        expect([new Set(R.sent), plans.mock.calls.length, R.errors]).toEqual([new Set([`location ${CHEST}`]), 1, []]);
        if (how !== 'Instant') expect([...said]).toEqual([`walking to "${CHEST}"`]);
    }, 60000);

    it('part by part, as before, the bot does not get there', async () => {
        const R = await atLevel67(view, { slot: false });
        void R.bot.play(20);
        await R.until(() => /^error/.test(R.bot.getStatus()));
        expect([R.sent[0], R.has(CHEST), R.bot.getStatus()]).toEqual([FIRST_LEG, false, expect.stringContaining('no path from')]);
    }, 60000);

    it('Stop on the way, then Play: planned anew from there, and got', async () => {
        const R = await atLevel67(view), plans = vi.spyOn(R.p._visualizer, '_findWay');
        void R.bot.play(20);
        await R.run(700);
        R.bot.stop();
        await R.run(300);
        const at = everyone(R);
        await R.run(1000);
        expect([everyone(R), R.has(CHEST)]).toEqual([at, false]);
        expect(at[0]).not.toBe(`${IN} 13,7`);
        void R.bot.play(20);
        await R.until(() => R.has(CHEST));
        expect([plans.mock.calls.length, R.has(CHEST), R.errors]).toEqual([2, true, []]);
    }, 60000);
});

/**
 * Level 40: the way in opens for the rules with an obstacle that the region route breaks first. The room has another way in, on which that
 * obstacle stays: at its end the app refused the check, and the bot stood there. (`REFUSED`: the kit's gate, as the app's.)
 */
it.each(['js', 'nes'])('%s view: the rules open the location only behind an obstacle (Level 40): that first, and the check lands', async (view) => {
    const KEY = 'Level 040 - Boss Key 2', LOCK = 'L40 flag 12: wandlock@480,560 cleared', held = allItems();
    delete held[LOCK];
    const R = await rig({ view, start: 'level_39__r0c9', goals: [KEY], held }), into = doorInto('level_40__r35c20');
    await R.come(into);
    expect([into.sourceRegion, R.controller.wayTo({ kind: 'location', name: KEY })]).toEqual(['level_39__r0c9', true]);
    void R.bot.play(20);
    await R.until(() => R.has(KEY) || /^(error|blocked)/.test(R.bot.getStatus()), 120000);
    expect([R.has(KEY), R.way().filter((l) => [KEY, LOCK].some((n) => l.endsWith(n))), R.errors]).toEqual([true, [`OPEN ${LOCK}`, `CHECK ${KEY}`], []]);
}, 60000);

describe.each(['js', 'nes'])('%s view: Stop, a turn of the panel\'s own, then the bot\'s Play', (view) => {
    it.each(['Play', 'Explore'].flatMap((by) => [[by, true], [by, false]]))('the panel\'s %s, the line crossed: %s: the chest', async (by, crossed) => {
        const R = await atLevel67(view);
        void R.bot.play(20);
        await R.until(() => (R.gs.getCurrentRegion() !== IN) === crossed && R.p._visualizer._log.some((l) => l.type === 'step'), 20000, 10);
        await R.run(60); // over the line, the bot has asked for its walk again
        R.bot.stop();
        await R.run(300);
        expect([R.gs.getCurrentRegion() !== IN, R.has(CHEST)]).toEqual([crossed, false]);
        if (by === 'Play') R.p._playByHand('play');
        else R.p._onExploreButtonClick();
        R.p._stopWalk();
        await R.run(300);
        void R.bot.play(20);
        await R.until(() => R.has(CHEST) || /^error/.test(R.bot.getStatus()), 20000);
        expect([R.has(CHEST), R.errors]).toEqual([true, []]);
    }, 60000);
});

/** Level 20 with a check beyond the lock that its button opens. The way there leads first through a lock that the same walk opens, which no plan counts on. */
const BEYOND = 'Beyond the lock', twenty = structuredClone(rules);
twenty.regions['1'].level_20__r3c1.locations.push({ name: BEYOND, id: 999999, item: { name: 'Progressive Shield', player: 1 } });
twenty.preset_sidecars['1'].level_20__r1c4.playable_payload.items.push({ x: 2, y: 5, id: 'Progressive Shield', locationName: BEYOND });

it.each(['js', 'nes'])('%s view: no single walk (Level 20, neither lock open): part by part until there is one', async (view) => {
    const R = await rig({ world: twenty, view, start: 'level_20__r1c4', goals: [BEYOND], held: allItems({ events: false }) });
    await R.come(doorInto('level_20__r1c4'));
    expect(R.controller.wayTo({ kind: 'location', name: BEYOND })).toBe(false);
    void R.bot.play(20);
    await R.until(() => R.has(BEYOND) || /^error/.test(R.bot.getStatus()));
    expect([R.has(BEYOND), R.sent.slice(0, 2), R.errors]).toEqual([true, [`exit ${exitOf('level_20__r1c4', 'level_20__r1c12')}`, `location ${BEYOND}`], []]);
}, 60000);

describe('what the bot goes to', () => {
    /** Discovery mode, with the two parts of Level 67 found. */
    const found = (r) => r.startsWith('level_67__');
    const discovery = { isActive: () => true, ruleHolds: () => true, state: () => ({ isRegionDiscovered: found, isLocationDiscovered: () => true, isExitDiscovered: (r) => found(r) }) };
    it.each([[TARGET_SOURCES.sphere, `location ${CHEST}`, 1], [TARGET_SOURCES.discovery, `location ${CHEST}`, 0]])('discovery mode on, the list "%s": %s', async (list, target, asked) => {
        const R = await atLevel67('js', { discovery });
        R.bot.setTargetSource(list);
        void R.bot.play(20);
        await R.run(200);
        expect([R.sent, R.asked.n]).toEqual([[target], asked]);
    });
    it('Loop mode: the runner queues the crossing and the check, and the room is not asked', async () => {
        const R = await atLevel67('js', { loop: true }), asked = vi.spyOn(R.controller, 'wayTo');
        const runner = R.makeBot(CHEST, regionOf(CHEST));
        R.gs.setLoopModeActive(true);
        R.setMana(1e6);
        void runner.play();
        await R.until(() => R.gs.getPath().some((q) => q.type === 'locationCheck'), 20000);
        expect(R.gs.getPath().slice(-2).map((q) => [q.type, q.exitUsed ?? q.locationName])).toEqual([['regionMove', exitOf(IN, regionOf(CHEST))], ['locationCheck', CHEST]]);
        expect([asked.mock.calls.length, R.bot.sendByClick({ kind: 'location', name: CHEST }).ok, R.sent]).toEqual([0, false, []]);
    }, 60000);
    it.each([['closed to the rules', false], ['open', true]])('a way of plain exits, the location itself %s', async (_what, open) => {
        const world = structuredClone(rules);
        world.regions['1'][regionOf(CHEST)].locations.find((l) => l.name === CHEST).access_rule = { rule: 'Has', args: { item_name: open ? 'Fire' : 'No such item' } };
        const R = await atLevel67('js', { world });
        void R.bot.play(20);
        await R.run(100);
        expect([R.asked.n, R.sent]).toEqual(open ? [1, [`location ${CHEST}`]] : [0, [FIRST_LEG]]);
    });
    it.each(['Play', 'a click'])('the room finds no walk, by %s: the exit', async (how) => {
        const R = await atLevel67('js'), asked = vi.spyOn(R.controller, 'wayTo').mockReturnValue(false);
        if (how === 'Play') void R.bot.play(20);
        else R.bot.sendByClick({ kind: 'location', name: CHEST });
        await R.run(100);
        expect([asked.mock.calls.length, R.sent]).toEqual([1, [FIRST_LEG]]);
    });
    it.each(['coming on in a run', 'a walk to a named location'])('Loop mode, %s: the exit, and the room is not asked', async (how) => {
        const R = await atLevel67('js', { loop: true }), asked = vi.spyOn(R.controller, 'wayTo');
        R.bot.onRegionMove(DOOR);
        if (how === 'coming on in a run') void R.bot.play(20); // it waits for the state manager's word first
        R.gs.setLoopModeActive(true);
        if (how !== 'coming on in a run') R.bot.walkToLocation(CHEST);
        await R.run(100);
        expect([asked.mock.calls.length, R.sent]).toEqual([0, [FIRST_LEG]]);
    });
});

describe('the slot `wayTo`', () => {
    const chest = { kind: 'location', name: CHEST };
    it('begins nothing, and the plan it found serves the walk sent in the same turn, not a later one', async () => {
        const R = await atLevel67('js'), v = R.p._visualizer, plans = vi.spyOn(v, '_findWay'), before = JSON.stringify([v.getState(), everyone(R)]);
        expect([R.controller.wayTo(chest), R.controller.wayTo(chest)]).toEqual([true, true]);
        expect(JSON.stringify([v.getState(), everyone(R)])).toBe(before);
        expect([plans.mock.calls.length, R.controller.hasGoal(IN)]).toEqual([2, false]);
        R.controller.walkTo(chest);
        expect(plans).toHaveBeenCalledTimes(2);
        R.controller.stop();
        R.controller.wayTo(chest);
        await R.run(10);
        R.controller.walkTo(chest);
        expect(plans).toHaveBeenCalledTimes(4);
    });
    it('no for a place in another level, an exit, a cell, and while the rules are loading', async () => {
        const R = await atLevel67('js'), { wayTo } = R.controller;
        expect([wayTo({ kind: 'location', name: 'Level 086 - Chest' }), wayTo({ kind: 'exit', name: exitOf(IN, regionOf(CHEST)) }), wayTo({ kind: 'tile', x: 12, y: 7 }), wayTo(null)]).toEqual([false, false, false, false]);
        vi.spyOn(R.p, '_inputBlockedByRulesPending').mockReturnValue(true);
        expect(wayTo(chest)).toBe(false);
    });
    it('while the walk runs: yes without a search, and sent again it goes on by its plan, also with a new item', async () => {
        const R = await atLevel67('js'), v = R.p._visualizer;
        R.controller.walkTo(chest);
        R.controller.play(20);
        await R.run(500);
        const plan = v._plan, search = vi.spyOn(v, '_findWay').mockReturnValue(null);
        R.snap.inventory = { ...R.snap.inventory, 'Progressive Sword': 9 };
        bus.registerPublisher('stateManager:snapshotUpdated', 'test');
        bus.publish('stateManager:snapshotUpdated', { snapshot: structuredClone(R.snap) }, 'test');
        expect([R.controller.wayTo(chest), R.controller.walkTo(chest), v._plan === plan, search.mock.calls.length]).toEqual([true, true, true, 0]);
        await R.until(() => R.has(CHEST), 10000);
        expect([R.has(CHEST), search.mock.calls.length]).toEqual([true, 0]);
    });
    it.each(['has ended', 'was stopped', 'got stuck', 'belongs to a room that was loaded anew', 'goes somewhere else', 'goes to another location'])('a walk that %s: searched again', async (how) => {
        const R = await atLevel67('js'), v = R.p._visualizer;
        R.controller.walkTo(how === 'goes somewhere else' ? { kind: 'tile', x: 2, y: 2 } : chest);
        R.controller.play(20);
        await R.run(how === 'has ended' ? 8000 : 500);
        if (how === 'was stopped') R.controller.stop();
        if (how === 'got stuck') { v._stuck = true; v._halt(); v._notifyChange(); }
        if (how.startsWith('belongs')) R.move(DOOR);
        if (how === 'goes to another location') R.p._botLeg.target.name = 'another';
        const search = vi.spyOn(v, '_findWay').mockReturnValue(null);
        expect([R.controller.wayTo(chest), search.mock.calls.length]).toEqual([false, 1]);
    });
    it('a guess of a search that gave up is no way', async () => {
        const R = await atLevel67('js'), v = R.p._visualizer, find = v._findWay.bind(v);
        // every room whose search can give up and guess: the plan says so
        const guesses = [...new Set([...WAREHOUSE.keys()].map((r) => WAREHOUSE.get(r).world))].filter((w) => plansByStates(w) && !hasItemActions(w)).flatMap((w) => {
            const plan = stateWalkPlanner(w, createState(w), { obstacleLib: w.obstacleLib, clearanceOpts: { evaluateRule: () => true }, cap: 1 });
            return [...w.exits.values()].map(({ x, y }) => plan({ kind: 'tile', x, y })).filter((p) => p?.length > 1);
        });
        expect([guesses.length > 0, guesses.every((g) => g.capped === true)]).toEqual([true, true]);
        vi.spyOn(v, '_findWay').mockImplementation((...a) => ({ ...find(...a), capped: true }));
        expect(R.controller.wayTo(chest)).toBe(false);
    });
    it.each(['js', 'nes'])('%s view: Level 67 stays well under the limit of the question: found with two thirds of it', async (view) => {
        const R = await atLevel67(view), v = R.p._visualizer, [cell] = [...R.p.world.itemLocationNames].find(([, n]) => n === CHEST), [x, y] = cell.split(',').map(Number);
        const way = v._findWay({ x, y }, v._stateWalkPlanner(Math.floor(WHOLE_WALK_STATES / 1.5)));
        expect([way?.inputs.length > 0, !!way?.capped]).toEqual([true, false]);
    });
    it.each(['js', 'nes'])('%s view: a yes is the walk that walkToTile makes, also when it comes a turn later and has to search again', async (view) => {
        const R = await atLevel67(view), v = R.p._visualizer, [cell] = [...R.p.world.itemLocationNames].find(([, n]) => n === CHEST), [x, y] = cell.split(',').map(Number);
        expect(v.hasWayTo({ x, y })).toBe(true);
        const kept = v._foundWay.inputs;
        await Promise.resolve();
        expect(v._foundWay).toBe(null);
        expect(v._planTilePath({ x, y, kind: 'walkTo', name: CHEST })).toEqual(kept);
        expect(WHOLE_WALK_STATES).toBeLessThan(PULL_PLAN_STATES);
    });
    it('a walk that takes a longer search (Level 40, from the north to the Chest): no, and the bot gets there part by part', async () => {
        const FAR = 'Level 040 - Chest', IN40 = 'level_40__r0c53', R = await rig({ start: doorInto(IN40).sourceRegion, goals: [FAR], held: allItems() }), v = R.p._visualizer;
        await R.come(doorInto(IN40));
        const [cell] = [...R.p.world.itemLocationNames].find(([, n]) => n === FAR), [x, y] = cell.split(',').map(Number);
        expect([v._findWay({ x, y })?.inputs.length > 0, R.controller.wayTo({ kind: 'location', name: FAR })]).toEqual([true, false]);
        void R.bot.play(20);
        await R.until(() => R.has(FAR) || /^(error|blocked)/.test(R.bot.getStatus()));
        expect([R.has(FAR), R.sent[0].split(' ')[0], R.errors]).toEqual([true, 'exit', []]);
    }, 60000);
    it('NES view, right after a step, when the ROM can\'t be read: the answer is the search\'s, from the room as the walker expects it', async () => {
        const R = await atLevel67('nes'), v = R.p._visualizer;
        R.controller.walkTo(chest);
        R.controller.play(20);
        await R.run(1500);
        R.controller.stop();
        for (let i = 0; i < 200 && v._romWalk.isBusy(); i++) await R.run(10);
        const reader = R.session().reader(), search = vi.spyOn(v, '_findWay');
        vi.spyOn(R.session(), 'reader').mockReturnValue({ ...reader, canRead: () => false, readRoom: () => { throw new Error('read'); } });
        expect([R.controller.wayTo(chest), search.mock.calls.length]).toEqual([true, 1]);
    }, 60000);
});

it('a walk that fails on its way stops with its error: no second try part by part', async () => {
    const R = await atLevel67('js'), v = R.p._visualizer;
    void R.bot.play(20);
    await R.run(500);
    v._stuck = true;
    v._halt();
    v._log.push({ type: 'blocked', description: 'the test shut the way' });
    v._notifyChange();
    await R.run(3000);
    expect([R.sent, R.bot.getStatus()]).toEqual([[`location ${CHEST}`], expect.stringMatching(/^error: .*the test shut the way/)]);
});

it('an obstacle the walk passes is credited as its line is crossed, not when the walk is sent', async () => {
    const [from, goal, name] = ['level_60__r5c0', 'level_60__r5c9', 'L60 flag 0: lock@128,80 cleared'];
    const world = structuredClone(rules), at = WAREHOUSE.get(goal).world.sharedWorld.entrances[goal];
    const payload = Object.entries(world.preset_sidecars['1']).find(([r, s]) => r.startsWith('level_60__') && s.playable_payload)[1].playable_payload;
    world.regions['1'][goal].locations.push({ name: BEYOND, id: 999999, item: { name: 'Progressive Shield', player: 1 } });
    payload.items = [...(payload.items ?? []), { x: at.x, y: at.y, id: 'Progressive Shield', locationName: BEYOND }];
    expect(EVENTS.has(name)).toBe(true);
    const R = await rig({ world, view: 'js', start: from, goals: [BEYOND], held: allItems() });
    await R.come(doorInto(from));
    void R.bot.play(20);
    await R.run(100);
    expect([R.sent, R.bot.getEventState().credited]).toEqual([[`location ${BEYOND}`], []]);
    await R.until(() => R.has(BEYOND));
    expect([R.has(BEYOND), R.bot.getEventState().credited.length]).toEqual([true, 1]);
}, 60000);
