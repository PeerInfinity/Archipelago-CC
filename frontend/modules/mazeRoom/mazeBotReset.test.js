/**
 * The Playback Bot's ↺ Reset in the maze puts the player where Reset Player does (⚖ the maintainer 2026-12-26, 0fb7430f): in
 * a room of several parts not at the level's own entrance, but at the one the player came in by, else the part's own. In the
 * JS view and in the NES view (the ROM's player too), on the committed Seedling playthrough maze.
 *
 * Mutants, each red here: the walker's fresh start alone (the level's entrance); the console that is not told; an Explore
 * that goes on; a Reset told to the panel as a step (a row of its queue counts as done); a player who is not in the room shown.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OUT, closeRigs, cross, makeRig, rooms, seq, withMana } from '../nesMaze/loopModeRig.testkit.js';
import { otherKind } from '../nesRom/mixedWorld.testkit.js';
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

describe.each(['js', 'nes'])('the player is not in the room shown, %s view: the walker starts over, and nobody is moved', (view) => {
    /** After a Reset: where the app, the panel and (NES view) the ROM have the player, what was told, and what the visit's recording lost. */
    async function resetAway(R, away) {
        const seen = () => [R.gs.getCurrentRegion(), R.p.currentRegionId, ...(view === 'nes' ? [R.session().place(), R.session().away()] : [])];
        const before = seen(), cut = vi.spyOn(R.p, '_visitAfterReset'), follow = R.p._nesView && vi.spyOn(R.p._nesView, 'follow');
        expect(before[0]).toBe(away);
        expect(R.p.currentRegionId).not.toBe(away);
        R.log.length = 0;
        botReset(R);
        await R.run(1500);
        expect([seen(), R.log, cut.mock.calls.length, follow?.mock.calls.length ?? 0, R.p._visualizer.isRunning(), R.errors]).toEqual([before, [], 0, 0, false, []]);
    }

    it('on the Menu, after a walk into another part of a level', async () => {
        const R = await rigIn(view, LINE.from), door = doorInto(LINE.from);
        await R.enter(door.sourceRegion);
        R.move(door);
        await R.run(1500);
        R.p.getPlaybackController().walkTo({ kind: 'exit', name: overTheLine });
        R.p.getPlaybackController().play(20);
        await R.run(15000);
        expect(R.gs.getCurrentRegion()).toBe(LINE.to);
        R.move({ sourceRegion: LINE.to, targetRegion: 'Menu', exitName: null, fromReset: true, updatePath: false });
        await R.run(500);
        await resetAway(R, 'Menu');
    }, 60000);

    it('in a room of another kind', async () => {
        const R = await makeRig(otherKind(rooms(), ['B']), { view, start: 'A' });
        await R.enter('A');
        for (const k of seq('E E E E E E E')) await R.key(k);
        await resetAway(R, 'B');
    }, 60000);
});

describe('what the Reset ends', () => {
    it.each(['js', 'nes'].flatMap((view) => [[view, false], [view, true]]))('%s view, Loop mode %s: a pushed block is back where the room starts, for the ROM too', async (view, loop) => {
        const R = await makeRig(cross, { view, start: 'A' });
        await R.enter('A');
        if (loop) { R.queue(OUT, 'manual'); await R.run(300); }
        const blocks = () => [R.p.state.blocks, ...(view === 'nes' ? [R.session().reader().readRoom().state.blocks] : [])];
        const fresh = structuredClone(blocks());
        for (const k of seq('E E E E')) await R.key(k);
        R.p._visualizer.lookAtRom();
        expect(blocks().at(-1)).not.toEqual(fresh[0]);
        botReset(R);
        await R.run(1500);
        const [panel, ...others] = everyone(R);
        expect([blocks(), others, R.errors]).toEqual([fresh, others.map(() => panel), []]);
    }, 60000);

    it.each(['js', 'nes'])('Loop mode, %s view, the Playback Bot\'s own queue under way: Loops stops with it, and Play starts a new loop and gets there', async (view) => {
        const R = await makeRig(withMana(rooms({ at: 'D' })), { view });
        await R.enter('A');
        R.gs.setLoopModeActive(true);
        R.setMana(1e6);
        const bot = R.makeBot('Spot in D', 'D');
        await bot.play();
        for (let i = 0; i < 200 && !(R.p._loopsDrivenAction && R.p._visualizer.isRunning()); i++) await R.run(20);
        await R.run(400);
        expect([R.ls.getProcessingState(), R.p._visualizer.isRunning()]).toEqual(['running', true]);
        const loops = R.gs.loopResetCount;
        bot.reset();
        await R.run(3000);
        expect([R.ls.getProcessingState(), R.p._visualizer.isRunning(), bot.getStatus()]).toEqual(['idle', false, 'idle']);
        await bot.play();
        for (let i = 0; i < 600 && !R.snap.checkedLocations.length; i++) await R.run(100);
        expect([R.snap.checkedLocations, R.gs.loopResetCount > loops, R.errors]).toEqual([['Spot in D'], true, []]);
    }, 60000);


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
