/**
 * The prices Loops shows for a queue in the maze (`loopState.walkPrices`) against what the same queue then pays in Bot blocks: the real
 * panel, queue and forecast (⚖ the maintainer 2026-12-26, "Price every walk by its steps").
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, keepRowsInsideLevels, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { HELD, RULES, STATIC, check, routeTo } from './mazeWalkForecast.testkit.js';

keepRowsInsideLevels();

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const sum = (ns) => ns.reduce((a, b) => a + b, 0);
/** The queue, not started yet, with no XP to be had. */
async function queued(entries, { mode = 'bot', done = [] } = {}) {
    const R = await makeRig(RULES, { start: entries[0].sourceRegion, held: HELD });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
    await R.enter(entries[0].sourceRegion);
    vi.spyOn(R.gs, 'getRegionXP').mockReturnValue({ level: 0, xp: 0, xpForNextLevel: Infinity });
    R.snap.checkedLocations.push(...done);
    const start = vi.spyOn(R.ls, 'startProcessing').mockImplementation(() => {});
    R.queue(entries.map((e) => (e.type === 'regionMove' ? [e.sourceRegion, e.destinationRegion, e.exitUsed] : { check: e.locationName, in: e.sourceRegion })), mode);
    start.mockRestore();
    const own = () => { const of = R.ls.walkPrices(); return R.ls.getActionQueue().map((a) => of(a)?.cost ?? null); };
    const plain = () => R.ls.getActionQueue().map((a) => R.ls._calculateActionCost(a));
    const paid = () => sum(R.log.filter((l) => l.startsWith('PAY')).map((l) => Number(l.split(' ')[1])));
    const play = async (goal) => { R.ls.startProcessing(); for (let t = 0; t < 400000 && !R.snap.checkedLocations.includes(goal); t += 100) await R.run(100); };
    return Object.assign(R, { own, plain, paid, play });
}

describe('with everything unchecked the queue adds up to what is paid', () => {
    it.each([['Level 032 - Bob Boss', 2], ['Level 038 - Chest', 0]])('%s: %i other locations on the way', async (goal, others) => {
        const R = await queued(routeTo(goal));
        expect(R.own().every((c) => c === null)).toBe(true); // before anything is planned: the plain prices
        await R.run(200);
        const shown = R.own(), was = sum(R.plain());
        expect(shown.every((c) => c !== null)).toBe(true);
        expect(Math.abs(sum(shown) - was)).toBeGreaterThan(1);
        expect(R.log).toEqual([]); // nothing was moved, told or paid for it
        await R.play(goal);
        expect(R.paid()).toBeCloseTo(sum(shown), 6);
        expect(R.snap.checkedLocations.length).toBe(others + 1);
        expect(sum(R.own())).toBeCloseTo(sum(shown), 6); // and the total did not fall with the checks
        expect(R.errors).toEqual([]);
    }, 120000);
});

it('a location that an earlier row takes is an ordinary step for the next', async () => {
    const goal = 'Level 032 - Bob Boss', entries = routeTo(goal), R = await queued([...entries, check(goal)]);
    R.own(); await R.run(200);
    expect(R.own().at(-1)).toBe(0); // it stands there
});

it('a block that plays a recording keeps the plain prices', async () => {
    const R = await queued(routeTo('Level 038 - Chest'), { mode: 'playback' });
    R.own(); await R.run(200);
    expect(R.own().every((c) => c === null)).toBe(true);
});

/** Out of level_7 to level_6 is one step for who came from there, and a walk through the room for who came from Level 8. */
describe('a room entered by another door than planned', () => {
    const [SIX, SEVEN, EIGHT, NINE] = ['level_6', 'level_7', 'level_8__r6c6', 'level_9'];
    const DOOR = { [EIGHT]: 'level_8__r1c6' }; // the part of Level 8 with the way to Level 7
    const way = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: RULES.regions['1'][from].exits.find((e) => e.connected_region === to).name });
    const leaveBy = (R, from, to) => R.move({ sourceRegion: from, targetRegion: to, exitName: way(from, to).exitUsed });
    /** The room is a Bot block, the one before it the player's; from there they go in. What the way out shows before that and in the room, and what is paid for it. */
    async function through(before, plan) {
        const R = await queued(plan), out = plan.length - 1;
        R.ls.setBlockMode(before.split('__')[0], 1, 'manual'); // a level in parts is one block
        R.own(); await R.run(200);
        const planned = R.own()[out];
        R.ls.startProcessing();
        await R.run(200);
        expect(R.ls.livePlayRegion()).toBe(before);
        leaveBy(R, DOOR[before] ?? before, SEVEN);
        R.log.length = 0;
        R.own(); await R.run(100);
        const inRoom = R.own()[out];
        for (let t = 0; t < 60000 && R.gs.getCurrentRegion() !== SIX; t += 100) await R.run(100);
        expect(R.gs.getCurrentRegion()).toBe(SIX);
        return { R, planned, inRoom, paid: R.paid() };
    }

    it('from then on the price of its walk is the one from there, and is what is paid; by the planned door it stays', async () => {
        const asPlanned = await through(SIX, [way(SIX, SEVEN), way(SEVEN, SIX)]);
        expect([asPlanned.inRoom, asPlanned.paid]).toEqual([asPlanned.planned, asPlanned.planned]);
        closeRigs();
        vi.restoreAllMocks();
        const other = await through(EIGHT, [way(EIGHT, NINE), way(SIX, SEVEN), way(SEVEN, SIX)]);
        expect(other.inRoom).toBe(other.paid);
        expect(other.paid).toBeGreaterThan(asPlanned.paid);
        other.R.ls._resetLoop();
        expect(other.R.ls._doors.size).toBe(0); // the planned door again
    });
});
