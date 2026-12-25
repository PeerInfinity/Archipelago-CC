/**
 * The Loops queue skips to the next entry that fits (⚖ the maintainer 2026-12-25, 4773b4b5, ae1ba0d8) while the NES view plays the
 * maze: the same inputs in both views, and the console ends in the room and on the tile the app has.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { both, closeRigs, plain, seq } from './loopModeRig.testkit.js';

afterEach(closeRigs);

const move = (from, to, more = {}) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from} -> ${to}`, instanceNumber: 1, ...more });
/** The queue wants A > B > D; the block of C behind it is one whose way in, A > C, was taken out. */
const THEN_C = [move('A', 'B'), move('B', 'D'), move('C', 'A', { enteredVia: { sourceRegion: 'A', exitUsed: 'A -> C' }, sourceInstance: 1 })];
const TO_C = seq('E E E S S');

const play = (path, modes, inputs, seen) => async (r) => {
    r.gs.setLoopModeActive(true);
    r.setMana(1e6);
    r.gs.setPath(path);
    for (const [region, mode] of Object.entries(modes)) r.ls.setBlockMode(region, 1, mode);
    r.log.length = 0;
    r.ls.startProcessing();
    await r.run(400);
    for (const i of inputs) await r.key(i);
    await r.run(6000);
    seen.push([r.ls.currentActionIndex, !!r.ls._offQueue, r.ls.livePlayRegion(), r.gs.getCurrentRegion(), r.p.currentRegionId, r.where().split(' ')[0]]);
};
const HANDS = { A: 'manual', B: 'manual', C: 'manual', D: 'manual' };

describe('left by another exit, in the JS view and on the NES', () => {
    it.each([
        ['by hand: the queue goes on in the room behind it', THEN_C, HANDS, TO_C, [2, false, 'C', 'C', 'C', 'C']],
        ['into a Bot block: its walk starts while the console takes the exit\'s answer, and both end in the same room', THEN_C, { ...HANDS, C: 'bot' }, TO_C, [3, false, null, 'A', 'A', 'A']],
        ['nothing fits: the room is played by hand', THEN_C.slice(0, 2), HANDS, [...TO_C, 'W'], [0, true, 'C', 'C', 'C', 'C']],
    ])('%s', async (_n, path, modes, inputs, end) => {
        const seen = [];
        const [js, nes] = await both(plain, play(path, modes, inputs, seen));
        expect(seen).toEqual([end, end]);
        expect(nes).toEqual(js);
    });
});
