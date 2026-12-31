/**
 * Loop mode off with a queue whose way goes through the pits of Level 84 (`mazePitLanding.js`: whoever lands there falls on at once):
 * the path has both moves, by the pit really fallen through, whatever pit the queue names. In both views.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { allItems } from '../mazeRoom/botInMaze.testkit.js';
import { ABOVE, BELOW, FALL, HOLE, IN, NEXT, OTHERS } from '../mazeRoom/mazePitLanding.testkit.js';
import { everyone, regions, rules } from '../mazeRoom/playthroughMaze.testkit.js';
import { closeRigs, makeRig } from './loopModeRig.testkit.js';

const path = (R) => R.gs.getPath().filter((e) => e.type === 'regionMove');
const told = (R) => R.log.filter((l) => /^(MOVE|NEW)/.test(l));
const FELL = [`MOVE ${ABOVE}>${HOLE}`, `MOVE ${HOLE}>${BELOW}`];
/** Both moves and no more; each step an exit of the region before it; everybody stands in the last one. */
function fellAndStayed(R) {
    expect([told(R), path(R).map((e) => e.exitUsed)]).toEqual([FELL, [IN, FALL]]);
    let at = ABOVE;
    for (const e of path(R)) {
        expect([e.sourceRegion, regions[at].exits.some((x) => x.name === e.exitUsed && x.connected_region === e.destinationRegion)]).toEqual([at, true]);
        at = e.destinationRegion;
    }
    expect([R.gs.getCurrentRegion(), ...everyone(R).map((w) => w.split(' ')[0])].every((r) => r === at)).toBe(true);
    expect([R.ls.getProcessingState(), R.errors]).toEqual(['idle', []]);
}

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

describe.each(['js', 'nes'])('%s: Loop mode off and a fall', (view) => {
    /** The queue runs, by `pit` of Level 84; `off(newRegion)` is asked at every move, before the next one comes. */
    async function play(pit, off) {
        const R = await makeRig(rules, { view, start: ABOVE, held: allItems() });
        await R.enter(ABOVE);
        const seen = [];
        const hear = (d) => { if (off(d.newRegion) && R.gs.isLoopModeActive) { R.gs.setLoopModeActive(false); seen.push(R.gs.getCurrentRegion()); } };
        // a microtask: after the move, and before the fall, whose microtask is made later
        const listen = (d) => queueMicrotask(() => hear(d));
        eventBus.subscribe('gameState:regionChanged', listen, 'test');
        try {
            R.queue([[ABOVE, HOLE], [HOLE, BELOW, pit], [BELOW, NEXT.connected_region, NEXT.name]], 'bot');
            for (let t = 0; t < 20000 && !seen.length; t += 50) await R.run(50);
            await R.run(8000);
        } finally { eventBus.unsubscribe('gameState:regionChanged', listen, 'test'); }
        return { R, seen };
    }
    const pits = [FALL, OTHERS.find((p) => p.region === HOLE).name];

    it.each(pits)('after the fall, the queue names %s', async (pit) => {
        const { R, seen } = await play(pit, (r) => r === BELOW);
        expect(seen).toEqual([BELOW]);
        fellAndStayed(R);
        expect(R.ls.leftBehind()).toBe(1);
    }, 60000);

    it.each(pits)('between the move into Level 84 and the fall, the queue names %s', async (pit) => {
        const { R, seen } = await play(pit, (r) => r === HOLE);
        expect(seen).toEqual([HOLE]);
        fellAndStayed(R);
    }, 60000);
});
