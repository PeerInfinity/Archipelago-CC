/**
 * WHAT THE PLAYBACK BOT RECKONS FOR A GOAL IN ANOTHER PART OF A LEVEL. The queue has one row for it. Where the whole walk can't be planned,
 * or the goal is an Explore, that row has no price by its steps; the parts on the way have one, and the Bot counts them. The real bot, Loops
 * and gameState on the committed Seedling maze. Mutant: the runner asks without the moves between parts, both cases red.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { RULES, STATIC, check, move } from './mazeWalkForecast.testkit.js';

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const OWL = check('Level 112 - Owl'), PART = OWL.sourceRegion, OUT = 'level_113', IN = 'level_112__r0c7';
const EXPLORE = { type: 'customAction', actionName: 'explore', sourceRegion: PART, regionName: PART, instanceNumber: 1, params: {} };

it.each([['a check', OWL], ['an Explore', EXPLORE]])('%s: the walk to its part counts by its steps, and the queue still has one row', async (_, goal) => {
    const R = await makeRig(RULES, { start: OUT, held: {} });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
    await R.enter(OUT);
    const { ls, gs } = R, path = [move(OUT, IN), move(IN, PART), goal], runner = R.makeBot(OWL.locationName, PART).getLoopRunner();
    const planned = async (p) => { for (let i = 0; i < 50 && ls._walkPrices.ofPath(p) === null; i++) { ls.whenPathPlanned(p); await R.run(1); } return ls._walkPrices.ofPath(p); };
    const of = await planned(path), [out, inner, last] = path.map((e) => of(e)?.cost ?? null);
    expect(ls.isInnerMove(path[1])).toBe(true);
    expect(out).toBeGreaterThan(0);
    expect(inner).toBeGreaterThan(0);
    expect(last).toBeNull(); // else this case shows nothing
    expect(runner._view().costOfPath(path)).toBeCloseTo(out + inner + ls._calculateActionCost(goal), 6);
    gs.setLoopModeActive(true);
    gs.setPath(path);
    expect(gs.getPath().map((e) => e.type)).toEqual(['regionMove', goal.type]);
});
