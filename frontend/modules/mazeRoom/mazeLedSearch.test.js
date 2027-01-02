/**
 * The search for a walk that looks towards its goal first (⚖ the maintainer 2026-12-30, 2959e759: "yes, for the walks only"): the same
 * walk, step by step, as the plain search, which the prices keep and the Bot's choices but one (`exitInReach`). Here in small rooms made by a seed; in the levels
 * of the Seedling playthrough maze in `mazeLedSearch.slow.test.js` and `.train.test.js`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./mazeLedSearch.js', async (original) => {
    const led = await original();
    return { ...led, guidedSearch: vi.fn(led.guidedSearch) };
});

import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, botInMaze } from './botInMaze.testkit.js';
import { inputsToEntries } from './mazeAutopather.js';
import { guidedSearch } from './mazeLedSearch.js';
import { answer, both, roomOf, tooFar } from './mazeLedSearch.testkit.js';
import { move, plan, RULES, STATIC } from './mazeWalkForecast.testkit.js';
import { doorInto } from './playthroughMaze.testkit.js';

beforeEach(() => { guidedSearch.mockClear(); });
afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const ROOMS = Array.from({ length: 400 }, (_, seed) => seed);
const optsOf = (r) => ({ inventory: r.held, excludeOtherExits: true });

describe('small rooms: rocks, blocks, buttons, traps that pull, and all of them together', () => {
    it('the same walk to every cell, and the same no; the distance is never too long', () => {
        const wrong = [], kinds = new Set();
        let ways = 0, none = 0;
        for (const seed of ROOMS) {
            const r = roomOf(seed);
            r.kinds.forEach((k) => kinds.add(k));
            for (const { x, y } of r.cells) {
                for (const excludeOtherExits of [true, false]) {
                    const opts = { ...optsOf(r), excludeOtherExits }, [today, led] = both(r.world, r.state, { kind: 'tile', x, y }, opts);
                    if (JSON.stringify(today) !== JSON.stringify(led)) wrong.push([seed, x, y, excludeOtherExits, today, led]);
                    if (!today.way) none += 1;
                    else {
                        ways += 1;
                        if (tooFar(r.world, r.state, (a, b) => a === x && b === y, today.way.inputs, opts)) wrong.push([seed, x, y, 'too far']);
                    }
                }
            }
        }
        expect(wrong).toEqual([]);
        expect([kinds.size, ways > 1000, none > 1000]).toEqual([4, true, true]);
    }, 60000);

    it('the same walk to the nearest of several cells', () => {
        const wrong = [];
        for (const seed of ROOMS) {
            const r = roomOf(seed), goals = new Set(r.cells.filter((_, i) => (i + seed) % 7 === 0).map(({ x, y }) => `${x},${y}`));
            const seenTiles = { has: (cell) => !goals.has(cell) };
            const [today, led] = both(r.world, r.state, { kind: 'closestUnexplored' }, { ...optsOf(r), seenTiles });
            if (JSON.stringify(today) !== JSON.stringify(led)) wrong.push([seed, today, led]);
        }
        expect(wrong).toEqual([]);
    }, 60000);

    it('with a limit in states: the full answer or "gave up", never a no that is none', () => {
        const wrong = [];
        let gaveUp = 0, no = 0;
        for (const seed of ROOMS) {
            const r = roomOf(seed), goal = r.cells.at(-1), target = { kind: 'tile', ...goal }, opts = { ...optsOf(r), led: true };
            const full = answer(r.world, r.state, target, opts);
            for (const cap of [3, 10, 30]) {
                const some = answer(r.world, r.state, target, { ...opts, cap });
                if (some.gaveUp) gaveUp += 1;
                else {
                    no += some.way ? 0 : 1;
                    if (JSON.stringify(some) !== JSON.stringify(full)) wrong.push([seed, cap, some, full]);
                }
            }
        }
        expect(wrong).toEqual([]);
        expect([gaveUp > 100, no > 10]).toEqual([true, true]);
    }, 60000);
});

const ITEMS = allItems({ events: false });
/** The Bot in a room with a pole to strike, before the walk out of it. */
async function inLevel63(view) {
    const m = move('level_63__r10c2', 'level_65__r0c2'), door = doorInto(m.sourceRegion);
    const R = await botInMaze({ view, world: RULES, start: door.sourceRegion, goals: [], held: ITEMS, loop: true });
    R.ls.stateManager.getStaticData = () => STATIC;
    await R.enter(door.sourceRegion);
    R.move(door);
    await R.run(1500);
    guidedSearch.mockClear();
    return { R, v: R.p._visualizer, cell: [...R.p.world.exits.values()].find((e) => e.targetRegion === 'level_65__r0c2'), row: [m.sourceRegion, m.destinationRegion, m.exitUsed] };
}

describe.each(['js', 'nes'])('%s view', (view) => {
    it('the walk is searched for by it; the questions the Bot decides by are not, but one', async () => {
        const { R, v, cell } = await inLevel63(view), led = () => { const n = guidedSearch.mock.calls.length; guidedSearch.mockClear(); return n; };
        expect(v.wayFor(cell).length).toBeGreaterThan(0);
        expect(led()).toBe(1);
        expect(v.askWay(cell).length).toBeGreaterThan(0); // the queue's one walk through a level of several parts
        expect(led()).toBe(1);
        v.hasWayTo(cell);
        v.wayTowards('level_63__r10c2', 'no such check');
        v.directInto('level_63__r10c2', cell);
        v._pickAndPlan();
        R.p._nearestTileNotIn({ has: (k) => k !== `${cell.x},${cell.y}` });
        expect(led()).toBe(0);
        v.exitInReach(cell, []); // the one question that is (⚖ the maintainer 2027-01-02, a72425b9)
        expect(led()).toBe(1);
    }, 60000);

    it('the rows the panel looks for itself (as while the ROM is under way) are the walk, and are searched for by it', async () => {
        const { R, v, row } = await inLevel63(view);
        vi.spyOn(v, 'wayFor').mockReturnValue(undefined);
        let rows = null, searches = null;
        const walk = v.walkToTile, steps = [];
        v.walkToTile = function to(...a) {
            rows ??= R.p._mazeQueue.getEntries().map(({ entryId, ...e }) => e);
            searches ??= guidedSearch.mock.calls.length;
            const r = walk.apply(this, a);
            steps.push([...v._plan]);
            return r;
        };
        R.queue([row], 'bot');
        await R.until(() => R.ls.getProcessingState() !== 'running' && !R.p._loopsDrivenAction, 60000);
        const shown = inputsToEntries(steps[0]);
        expect([searches, rows.length, shown.length > 0]).toEqual([1, shown.length, true]);
        expect(rows).toMatchObject(shown);
    }, 60000);
});

it('the prices are not made by it', () => {
    expect(plan([move('level_63__r10c2', 'level_65__r0c2')])[0].steps.length).toBeGreaterThan(0);
    expect(guidedSearch).not.toHaveBeenCalled();
});
