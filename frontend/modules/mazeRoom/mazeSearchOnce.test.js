/**
 * ⚖ (the maintainer 2026-12-30, 9c149d11) "Yes, search only once": the walk of a Bot block of the Loops queue is searched for once, for the
 * rows that the maze shows and for the walk. In the committed Seedling playthrough maze, both views.
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { closeRigs, keepRowsInsideLevels } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, botInMaze } from './botInMaze.testkit.js';
import { inputsToEntries, plansByStates } from './mazeAutopather.js';
import { locationCheckEntry } from './mazeKeys.js';
import { step } from './mazeRoomEngine.js';
import { MazeRoomVisualizer } from './mazeRoomVisualizer.js';
import { RULES, STATIC, move, worldOf } from './mazeWalkForecast.testkit.js';
import { doorInto, regions } from './playthroughMaze.testkit.js';

keepRowsInsideLevels();

// an Explore has a search of its own, for where to go and the way there
const own = vi.hoisted(() => ({ explores: 0 }));
vi.mock('./mazeLevelExplore.js', async (original) => {
    const real = await original();
    return { ...real, exploreNext: (...a) => { own.explores += 1; return real.exploreNext(...a); } };
});
afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const VIEWS = ['js', 'nes'], ITEMS = allItems({ events: false });
const out = (from, to) => { const m = move(from, to); return [m.sourceRegion, m.destinationRegion, m.exitUsed]; };
/** What can be walked to: `region`, the queue's row, what is held. */
const GOALS = {
    'the only exit to a place, past a pole that has to be struck': ['level_63__r10c2', out('level_63__r10c2', 'level_65__r0c2'), ITEMS],
    'the only exit to a place, in a room with blocks': ['level_22__r0c6', out('level_22__r0c6', 'level_21'), ITEMS],
    'the only exit to a place, in a room with pulls': ['level_77__r2c0', out('level_77__r2c0', regions.level_77__r2c0.exits.find((e) => !e.connected_region.startsWith('level_77'))?.connected_region), ITEMS],
    'a check': ['level_20__r1c4', { check: 'Level 020 - Shield', in: 'level_20__r1c4' }, ITEMS],
    'the event of an obstacle': ['level_16__r1c1', { check: regions.level_16__r1c1.locations.find((l) => l.name.includes('rope@32,16')).name, in: 'level_16__r1c1' }, ITEMS],
    'another part of the level': ['level_15__r1c9', out('level_15__r1c9', 'level_15__r6c8'), ITEMS],
    'an Explore': ['level_15__r1c9', { explore: 'level_15__r1c9' }, ITEMS],
};

/** The block's first walk: the searches for the way there (not those for where to go), the rows shown, the walk begun, and what Loops is told at its end. */
async function begun(view, region, row, held, { before = () => {}, during = () => {}, then = [], ms = 60000 } = {}) {
    const door = doorInto(region), R = await botInMaze({ view, world: RULES, start: door.sourceRegion, goals: [], held, loop: true });
    R.ls.stateManager.getStaticData = () => STATIC;
    if (row.explore) R.p.fogEnabled = true;
    await R.enter(door.sourceRegion);
    R.move(door);
    await R.run(1500);
    const { p } = R, v = p._visualizer, first = {};
    before(R);
    own.explores = 0;
    const finds = vi.spyOn(v, '_findWay'), mirror = vi.spyOn(p, '_statePlanner'), walk = v.walkToTile;
    v.walkToTile = function to(...a) {
        const r = walk.apply(this, a);
        if (!first.plan) Object.assign(first, { plan: [...v._plan], rows: p._mazeQueue.getEntries().map(({ entryId, ...e }) => e), searches: own.explores + finds.mock.calls.length + mirror.mock.calls.filter((c) => !c[0]?.seenTiles).length,
            before: finds.mock.calls.length + mirror.mock.calls.length });
        return r;
    };
    const answers = [], answer = (d) => answers.push(d);
    eventBus.subscribe('loops:substrateActionCompleted', answer, 'test');
    R.queue([row, ...then], 'bot');
    await during(R);
    await R.until(() => R.ls.getProcessingState() !== 'running' && !p._loopsDrivenAction, ms);
    eventBus.unsubscribe('loops:substrateActionCompleted', answer, 'test');
    return { R, ...first, answers, looks: finds.mock.calls.length + mirror.mock.calls.length, banner: R.log.filter((l) => l.startsWith('BANNER')) };
}

describe.each(VIEWS)('%s view: one search', (view) => {
    it.each(Object.entries(GOALS))('%s: for the rows and the walk, which are the same', async (_what, [region, row, held]) => {
        expect(plansByStates(worldOf(region))).toBe(true);
        const r = await begun(view, region, row, held);
        expect(r.plan.length).toBeGreaterThan(0);
        expect([r.searches, r.answers[0]]).toEqual([1, { completed: true }]);
        const shown = [...inputsToEntries(r.plan), ...(row.check ? [locationCheckEntry(row.check)] : [])];
        expect(r.rows.length).toBe(shown.length);
        expect(r.rows).toMatchObject(shown);
    }, 60000);
});

/** Level 16's stairs up, the only exit to their place: no way with nothing held. A chest behind a lock. */
const NO_WAY = {
    'the only exit to its place': ['level_16__r1c1', out('level_16__r4c21', 'level_18__r1c1'), { completed: false, noWay: 'none' }, { completed: false, noWay: 'gaveUp' }, 'the only exit to a place, past a pole that has to be struck'],
    'a check': ['level_15__r1c9', { check: 'Level 015 - Chest', in: 'level_15__r6c8' }, { completed: false }, { completed: false }, 'the event of an obstacle'],
};
describe.each(VIEWS)('%s view: no way', (view) => {
    it.each(Object.entries(NO_WAY))('%s: one search, no rows of a walk, and the answer of a walk that failed; so also when the search gave up', async (_what, [region, row, none, gaveUp, near]) => {
        const r = await begun(view, region, row, {});
        expect([r.plan, r.rows.map((e) => e.actionId), r.looks, r.answers, r.banner]).toEqual([[], row.check ? [row.check] : [], 1, [none], []]);
        r.R.close();
        const plan = MazeRoomVisualizer.prototype._stateWalkPlanner;
        const capped = (at, to) => begun(view, at, to, ITEMS, { before: () => { vi.spyOn(MazeRoomVisualizer.prototype, '_stateWalkPlanner').mockImplementation(function limited(cap = 2) { return plan.call(this, Math.min(cap, 2)); }); } });
        const g = await capped(...GOALS[near]);
        expect([g.plan, g.looks, g.answers.length]).toEqual([[], 1, 1]);
        expect(g.answers[0]).toMatchObject(gaveUp); // an exit that the entry names is told of with its reason
        g.R.close();
        // in another part: too long to tell for the whole walk, so on to the next part (⚖ the maintainer 2026-12-30, 8c2c707a). One search more
        // before the first step: where that part is come into, with the way there, which is walked and shown
        const far = await capped(region, row);
        expect([far.before, far.plan.length > 0, far.rows]).toEqual([2, true, expect.objectContaining({ length: inputsToEntries(far.plan).length })]);
        expect(far.rows).toMatchObject(inputsToEntries(far.plan));
    }, 60000);
    it.each(Object.entries(NO_WAY))('%s, while Archipelago owes an answer: it waits, searches again after it, and says the same', async (_what, [region, row, none]) => {
        let open = true;
        vi.spyOn(MazeRoomVisualizer.prototype, 'hasOpenCheck').mockImplementation(() => open);
        const r = await begun(view, region, row, {}, { during: async (R) => {
            await R.run(500);
            expect([R.p._visualizer.isWaiting(), !!R.p._loopsDrivenAction]).toEqual([true, true]);
            open = false;
            R.p._visualizer._waiting.resume();
        } });
        expect([r.looks, r.answers]).toEqual([2, [none]]);
    }, 60000);
});

it('NES view: while the ROM is on its way there is no search for the walker; the panel looks for the rows, and the walk is planned when the ROM has arrived', async () => {
    const [region, row] = GOALS['the only exit to a place, past a pole that has to be struck'];
    let v, know, asked;
    const r = await begun('nes', region, row, ITEMS, { before: (R) => {
        v = R.p._visualizer;
        know = vi.spyOn(v._romWalk, 'knowsRoom').mockReturnValue(false);
        asked = vi.spyOn(v, 'wayFor');
    }, during: async (R) => {
        await R.run(300);
        know.mockRestore();
    } });
    expect([asked.mock.results.map((a) => a.value), r.plan, r.searches, r.rows.length > 0, r.answers]).toEqual([[undefined], [], 1, true, [{ completed: true }]]);
}, 60000);

it('the steps made by hand before are in it: the search begins where the player stands', async () => {
    const [region, row] = GOALS['the only exit to a place, past a pole that has to be struck'];
    const plain = await begun('js', region, row, ITEMS), [input] = plain.plan;
    plain.R.close();
    const r = await begun('js', region, row, ITEMS, { before: (R) => { R.p.state = step(R.p.world, R.p.state, input, new Map(Object.entries(ITEMS))); } });
    expect([r.plan, r.searches]).toEqual([plain.plan.slice(1), 1]);
}, 60000);

it('where the search for the target has the walk already, no second one: on the way to a check in the next part', async () => {
    const chest = { check: 'Level 015 - Chest', in: 'level_15__r6c8' }, start = 'level_15__r1c9';
    const r = await begun('js', start, out(start, chest.in), ITEMS, { then: [chest], before: (R) => { R.towards = vi.spyOn(R.p._visualizer, 'wayTowards'); } });
    const [way] = r.R.towards.mock.results.map((x) => x.value);
    expect([r.searches, r.plan, r.rows.length]).toEqual([0, way.inputs, inputsToEntries(way.inputs).length]);
}, 60000);

it('from the exit the player stands on, one step off and one back: no search', async () => {
    const at = 'level_3__r4c0', r = await begun('js', at, out(at, doorInto(at).sourceRegion), ITEMS);
    expect([r.searches, r.plan.length, r.rows.length, r.answers]).toEqual([0, 2, 2, [{ completed: true }]]);
}, 60000);
