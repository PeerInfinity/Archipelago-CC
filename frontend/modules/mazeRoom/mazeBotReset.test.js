/**
 * The Playback Bot's ↺ Reset in the maze puts the player where Reset Player does (⚖ the maintainer 2026-12-26, 0fb7430f): in
 * a room of several parts not at the level's own entrance, but at the one the player came in by, else the part's own. In the
 * JS view and in the NES view (the ROM's player too), on the committed Seedling playthrough maze.
 *
 * Mutants, each red here: the walker's fresh start alone (the level's entrance); the console that is not told; an Explore
 * that goes on; a Reset told to the panel as a step (a row of its queue counts as done).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { PARTS, all, botReset, doorInto, everyone, regions, resetEverywhere, rules } from './mazeBotReset.testkit.js';

afterEach(closeRigs);

const LINE = { from: 'level_16__r1c1', to: 'level_16__r1c9' };
const overTheLine = regions[LINE.from].exits.find((e) => e.connected_region === LINE.to).name;
const HELD = Object.fromEntries(Object.keys(rules.items['1']).filter((n) => n !== 'Goal').map((n) => [n, rules.items['1'][n].max_count ?? 9]));
async function rigIn(view, region) {
    const R = await makeRig(rules, { view, start: region, held: HELD });
    // an exit into another part resolves through the world's own data
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => ({ locations: new Map(), regions: new Map(Object.entries(regions)) }));
    return R;
}

describe.each(['js', 'nes'])('in the %s view', (view) => {
    // every part in the NES view: `mazeBotReset.slow.test.js`
    it('the parts of the world, entered with no door and by one: where Reset Player puts the player', async () => {
        const seen = await resetEverywhere(view, view === 'js' ? PARTS : PARTS.filter((_, i) => i % 12 === 0));
        expect([seen.wrong, seen.errors]).toEqual([[], []]);
        const { own, byDoor } = seen, few = view === 'js' ? 50 : 4;
        expect([own > few, byDoor > few], `${own} at a part's own entrance, ${byDoor} at a door`).toEqual([true, true]);
    }, 60000);

    it('walked into another part of the level: back in the part they came in by, and the region is told once', async () => {
        const R = await rigIn(view, LINE.from);
        const door = doorInto(LINE.from);
        await R.enter(door.sourceRegion);
        R.move(door);
        await R.run(1500);
        const came = everyone(R);
        const c = R.p.getPlaybackController();
        expect(c.walkTo({ kind: 'exit', name: overTheLine })).not.toBe(false);
        c.play(20);
        await R.run(15000);
        expect(R.gs.getCurrentRegion()).toBe(LINE.to);
        R.log.length = 0;
        botReset(R);
        await R.run(1500);
        expect([everyone(R), R.gs.getCurrentRegion(), R.log]).toEqual([came, LINE.from, [`MOVE ${LINE.to}>${LINE.from}`]]);
        // and the walk is asked for again from there
        expect(c.walkTo({ kind: 'exit', name: overTheLine })).not.toBe(false);
        c.play(20);
        await R.run(15000);
        expect([R.gs.getCurrentRegion(), R.errors]).toEqual([LINE.to, []]);
    }, 60000);
});

describe('what the Reset ends', () => {
    it('an Explore does not go on', async () => {
        const R = await rigIn('js', LINE.from);
        R.p.fogEnabled = true;
        await R.enter(LINE.from);
        R.p.fogEnabled = true;
        R.p._onExploreButtonClick();
        expect(R.p._directExploreActive).toBe(true);
        botReset(R);
        const at = everyone(R);
        await R.run(5000);
        expect([R.p._directExploreActive, R.p._visualizer.isRunning(), everyone(R), R.p.message]).toEqual([false, false, at, '']);
    }, 60000);

    it.each(['js', 'nes'])('Loop mode, %s view: the region stays, and nothing is paid for the jump', async (view) => {
        const R = await rigIn(view, LINE.from);
        await R.enter(LINE.from);
        R.queue([[LINE.from, LINE.to, overTheLine]], 'bot');
        await R.run(700);
        const spot = R.p._resetSpot(), done = R.p._mazeQueue.cursor;
        expect(R.log.some((l) => l.startsWith('PAY'))).toBe(true);
        R.log.length = 0;
        botReset(R);
        expect(R.p._mazeQueue.cursor).toBe(done);
        await R.run(3000);
        expect([everyone(R), R.gs.getCurrentRegion(), R.log]).toEqual([all(R, `${spot.region} ${spot.x},${spot.y}`), LINE.from, []]);
    }, 60000);
});
