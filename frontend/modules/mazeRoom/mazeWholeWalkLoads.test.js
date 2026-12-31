/**
 * One walk to the queue's whole entry is asked for at the way into a level, in the NES view too, where the ROM still loads the room then.
 * Without it the way went part by part there: other steps than in the JS view, and than the price Loops shows (found 2026-12-30).
 *
 * Real: the Loops queue, gameState, the maze panel, the NES view and its ROM (`nesMaze/loopModeRig.testkit.js`), on the
 * committed Seedling maze.
 *
 * Mutant, red here: `askWay` that answers "nobody knows" while the ROM loads.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { stepPrice } from './mazeStepCharge.js';
import { HELD, RULES, STATIC, WAREHOUSE, check, move, plan, worldOf } from './mazeWalkForecast.testkit.js';
import { regions } from './playthroughMaze.testkit.js';

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

/** [the region before the level, the part come into, what is asked for in another part]: walked part by part it costs more steps (81 for 57, 31 for 19). */
const CASES = [
    ['level_36', 'level_12__r0c19', () => check('Level 012 - Chest')],
    ['level_58__r1c4', 'level_46__r6c24', () => move('level_46__r0c11', 'level_47__r2c9')],
];

async function played(view, [from, into, goal]) {
    const door = move(from, into), R = await makeRig(RULES, { view, start: from, held: HELD });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
    vi.spyOn(R.gs, 'getRegionXP').mockReturnValue({ level: 0, xp: 0, xpForNextLevel: Infinity }); // the XP earned on the way isn't foreseen
    await R.enter(from);
    R.setMana(1e6);
    R.move({ sourceRegion: door.sourceRegion, targetRegion: door.destinationRegion, exitName: door.exitUsed }); // the queue goes on at once: the ROM has just begun to load
    const v = R.p._visualizer, asked = [], { askWay } = v;
    v.askWay = function (...a) { const loads = view === 'nes' && !this._romWalk.knowsRoom(), way = askWay.apply(this, a); asked.push({ loads, way }); return way; };
    const row = [goal].map((e) => (e.type === 'regionMove' ? [e.sourceRegion, e.destinationRegion, e.exitUsed] : { check: e.locationName, in: e.sourceRegion }));
    R.queue(row, 'bot');
    for (let t = 0; t < 60000 && R.ls.getProcessingState() === 'running'; t += 100) await R.run(100);
    const { steps } = plan([door, goal]).at(-1), price = steps.map(({ region, location }) => `PAY ${stepPrice({ world: worldOf(into), region, check: location })} xp ${region}`);
    const out = { price, asked, steps: R.log.filter((l) => l.startsWith('PAY')), at: R.gs.getCurrentRegion(), checks: [...R.snap.checkedLocations], errors: R.errors };
    R.close();
    return out;
}

describe.each(CASES)('from %s into %s', (from, into, goal) => {
    it('the NES view asks for the one walk while the ROM loads, walks it, and pays what is shown, as the JS view does', async () => {
        const to = goal();
        expect([worldOf(into).sharedWorld.regions.length > 1, into === to.sourceRegion, !!WAREHOUSE.get(from), !!regions[into]]).toEqual([true, false, true, true]);
        const js = await played('js', [from, into, to]), nes = await played('nes', [from, into, to]);
        for (const o of [js, nes]) {
            expect([o.price.length > 0, o.errors]).toEqual([true, []]);
            expect(o.steps).toEqual(o.price);
        }
        expect(nes.asked.filter((a) => a.loads).map((a) => a.way?.length > 0)).toEqual([true]);
        expect([nes.at, nes.checks]).toEqual([js.at, js.checks]);
        if (to.type === 'regionMove') expect(nes.at).toBe(to.destinationRegion); else expect(nes.checks).toContain(to.locationName);
    }, 60000);
});
