/**
 * The prices Loops shows for a queue in the maze (`loopState.walkPrices`) against what the same queue then pays in Bot blocks: the real
 * panel, queue and forecast (⚖ the maintainer 2026-12-26, "Price every walk by its steps").
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { HELD, RULES, STATIC, check, routeTo } from './mazeWalkForecast.testkit.js';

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
