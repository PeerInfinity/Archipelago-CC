/**
 * ONE row of the Loops queue for a goal in another part of the level (8c2c707a: the queue has no move between two parts), and the player
 * somewhere on the way: in the middle of the part they came in by, or on the first cell behind the line, where the region has just changed.
 * Pause, Step, the ✕ of a later row, Clear Queue; a button that opens the way; the one search. In both views, on the committed Seedling maze.
 *
 * Real: the Loops queue, gameState and its queue rule, the maze panel, the NES view and its ROM (`nesMaze/loopModeRig.testkit.js`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { regionOf } from './botInMaze.testkit.js';
import { latchCells } from './mazeRoomEngine.js';
import { HELD, RULES, STATIC, check, worldOf } from './mazeWalkForecast.testkit.js';
import { doorInto, regions } from './playthroughMaze.testkit.js';

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const VIEWS = ['js', 'nes'], CHEST = 'Level 067 - Boss Key 4', PART = regionOf(CHEST), IN = 'level_67__r6c11', DOOR = doorInto(IN);
const LINES = ['loops:botStopped', 'loops:actionRefused', 'loops:clickIgnored', 'loops:manaRanOut'];
const exitOf = (from, to) => regions[from].exits.find((e) => e.connected_region === to).name;

/** The queue: through `door`, then the one row `goal`. `shown`: what Loops shows for each row before Start; `paid`: what each has paid by now. */
async function queued(view, { door = DOOR, goal = { check: check(CHEST).locationName, in: check(CHEST).sourceRegion }, held = HELD, then = [] } = {}) {
    const R = await makeRig(RULES, { view, start: door.sourceRegion, held });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
    vi.spyOn(R.gs, 'getRegionXP').mockReturnValue({ level: 0, xp: 0, xpForNextLevel: Infinity }); // the XP earned on the way isn't foreseen
    await R.enter(door.sourceRegion);
    const { ls, gs, p } = R;
    for (const f of ['clearPath', 'removeMoveAt', 'removePathEntry']) ls.gameState[f] = (...a) => gs[f](...a); // the app's gameState has them, the rig's stand-in not
    const v = p._visualizer, lines = [], hear = (d) => lines.push(d), start = vi.spyOn(ls, 'startProcessing').mockImplementation(() => {});
    for (const e of LINES) eventBus.subscribe(e, hear, 'test');
    R.queue([[door.sourceRegion, door.targetRegion, door.exitName], goal, ...then], 'bot');
    start.mockRestore();
    ls.walkPrices();
    await R.run(500);
    const of = ls.walkPrices(), shown = ls.getActionQueue().map((a) => of(a)?.cost ?? null), paid = shown.map(() => 0), pay = gs.deductMana, { close } = R;
    gs.deductMana = function byRow(n) { paid[ls.currentActionIndex] += n; return pay.call(this, n); };
    const until = async (ok, ms = 60000) => { for (let t = 0; t < ms && !ok(); t += 20) await R.run(20); return !!ok(); };
    const steps = () => v._log.filter((l) => l.type === 'step').length;
    let came = null;
    const inside = () => { if (came === null && p.currentRegionId === door.targetRegion) came = steps(); return came !== null; };
    return Object.assign(R, {
        lines, shown, paid, until, steps,
        rows: () => gs.getPath().length,
        /** The player on the way: `middle`, three steps into the level; `line`, on the first cell behind the line. The walk goes on. */
        to: async (cell) => expect(await until(() => inside() && (cell === 'line' ? gs.getCurrentRegion() === (goal.in ?? goal[0]) : steps() >= came + 3))).toBe(true),
        at: () => [gs.getCurrentRegion(), p.currentRegionId, R.where()],
        over: () => until(() => ls.getProcessingState() !== 'running' && !p._loopsDrivenAction),
        /** Nothing moves: where the player is now, after a step that was under way, and the same 3 s later. */
        stands: async () => {
            await R.run(1000);
            const was = [R.at(), steps(), [...paid]];
            await R.run(3000);
            expect([R.at(), steps(), [...paid], v.isWalking()]).toEqual([...was, false]);
            return was[0];
        },
        has: (name) => R.snap.checkedLocations.includes(name),
        close: () => { for (const e of LINES) eventBus.unsubscribe(e, hear, 'test'); close(); },
    });
}
/** The row is made, and it has paid what it showed. */
function made(R) {
    expect([R.has(CHEST), R.gs.getCurrentRegion(), R.lines, R.errors]).toEqual([true, PART, [], []]);
    expect([R.shown.length, R.shown.every((n) => n > 0)]).toEqual([2, true]);
    R.shown.forEach((n, i) => expect(R.paid[i]).toBeCloseTo(n, 6));
}
const PLACES = [['in the middle', 'middle', IN], ['on the line', 'line', PART]];

describe.each(VIEWS)('%s view', (view) => {
    it('Level 67: by the one way that gets the chest, at the price shown', async () => {
        const R = await queued(view);
        R.ls.startProcessing();
        await R.over();
        made(R);
        expect(R.rows()).toBe(2);
    }, 60000);

    it.each(PLACES)('Pause %s: the player stands there; Resume: on from there to the chest', async (_where, cell, region) => {
        const R = await queued(view);
        R.ls.startProcessing();
        await R.to(cell);
        R.ls.setPaused(true);
        const [now, , where] = await R.stands(), steps = R.steps(), moves = R.log.filter((l) => l.startsWith('MOVE')).length;
        expect([now, R.has(CHEST), R.rows(), R.ls.currentActionIndex, R.lines]).toEqual([region, false, 2, 1, []]);
        R.ls.setPaused(false);
        await R.until(() => R.steps() > steps);
        const next = R.p._visualizer._log.filter((l) => l.type === 'step')[steps].from;
        if (view === 'js') expect(where.split(' ')[1]).toBe(`${next.x},${next.y}`);
        await R.over();
        made(R);
        expect(R.log.filter((l) => l.startsWith('MOVE')).slice(moves).filter((l) => /reset/.test(l))).toEqual([]); // not from the door again
    }, 60000);

    it('Step: one press for the way in, one for the whole row', async () => {
        const R = await queued(view), seen = [];
        for (let i = 0; i < 2; i++) {
            R.ls.step();
            await R.until(() => R.ls.getProcessingState() !== 'running' && !R.p._loopsDrivenAction);
            seen.push([(await R.stands())[0], R.has(CHEST), R.rows()]);
        }
        expect(seen).toEqual([[IN, false, 2], [PART, true, 2]]);
        made(R);
    }, 60000);

    it('Step on a row whose goal can\'t be reached: the queue stands paused there, with the line of a walk that failed', async () => {
        const door = doorInto('level_112__r0c7', 'level_113'), owl = check('Level 112 - Owl'), R = await queued(view, { door, goal: { check: owl.locationName, in: owl.sourceRegion }, held: {} });
        const pressed = async () => { R.ls.step(); await R.over(); return [(await R.stands())[0], R.ls.getProcessingState(), R.ls.isPaused, R.ls.currentActionIndex, R.lines.length]; };
        expect(await pressed()).toEqual(['level_112__r0c7', 'paused', true, 1, 0]);
        expect(await pressed()).toEqual(['level_112__r0c7', 'paused', true, 1, 1]);
        expect([R.has(owl.locationName), R.rows(), R.errors]).toEqual([false, 2, []]);
    }, 60000);

    it.each(PLACES)('the ✕ of the row behind it, %s: this row goes on to the chest, at its price, and nobody leaves', async (_where, cell) => {
        const R = await queued(view, { then: [[IN, 'level_59', exitOf(IN, 'level_59')]] }), asked = vi.spyOn(R.ls, 'askNewLoop');
        R.ls.startProcessing();
        await R.to(cell);
        const steps = R.steps();
        R.ls.removeEntry(2);
        await R.until(() => R.steps() > steps);
        expect([R.rows(), R.ls.currentActionIndex, R.ls.getProcessingState(), asked.mock.calls.length]).toEqual([2, 1, 'running', 0]);
        await R.over();
        await R.stands();
        expect([R.has(CHEST), R.gs.getCurrentRegion(), R.ls.getProcessingState(), R.paid[2], R.lines, R.errors]).toEqual([true, PART, 'completed', 0, [], []]);
        expect(R.paid[1]).toBeCloseTo(R.shown[1], 6);
    }, 60000);

    const CHECK_ROW = { type: 'locationCheck', sourceRegion: PART, regionName: PART, locationName: check(CHEST).locationName, instanceNumber: 1 };

    it.each(PLACES)('the ✕ of the row under way, %s: the walk ends there, at what it has paid; the same row again, and Start: on to the chest', async (_where, cell, region) => {
        const R = await queued(view), asked = vi.spyOn(R.ls, 'askNewLoop');
        R.ls.startProcessing();
        await R.to(cell);
        const steps = R.steps(), loops = R.gs.loopResetCount;
        R.ls.removeEntry(1);
        const [now, , where] = await R.stands();
        expect([now, R.has(CHEST), R.rows(), asked.mock.calls.length, R.gs.loopResetCount, R.lines, R.errors]).toEqual([region, false, 1, 0, loops, [], []]);
        expect([R.steps() - steps <= (view === 'nes' ? 1 : 0), !!R.p._loopsDrivenAction, R.paid[1] < R.shown[1]]).toEqual([true, false, true]);
        R.gs.setPath([...R.gs.getPath(), CHECK_ROW]);
        const from = R.steps();
        if (R.ls.getProcessingState() !== 'running') R.ls.startProcessing();
        await R.until(() => R.steps() > from);
        const next = R.p._visualizer._log.filter((l) => l.type === 'step')[from].from;
        if (view === 'js' && R.gs.loopResetCount === loops) expect(where.split(' ')[1]).toBe(`${next.x},${next.y}`);
        await R.over();
        expect([R.has(CHEST), R.gs.getCurrentRegion(), R.errors]).toEqual([true, PART, []]);
    }, 60000);

    it.each(PLACES)('Pause %s, then the ✕ of that row: the walk is over, and Resume does not take it up again', async (_where, cell, region) => {
        const R = await queued(view);
        R.ls.startProcessing();
        await R.to(cell);
        R.ls.setPaused(true);
        await R.stands();
        R.ls.removeEntry(1);
        expect((await R.stands())[0]).toBe(region);
        R.ls.setPaused(false);
        await R.over(); // the way in, which is all the queue has left
        await R.run(3000);
        expect([R.has(CHEST), R.gs.getCurrentRegion() !== PART, R.rows(), !!R.p._loopsDrivenAction, R.errors]).toEqual([false, true, 1, false, []]);
    }, 60000);

    it('the ✕ of the row under way with a row behind it in the level: that one is walked at once, and the chest stays shut', async () => {
        const R = await queued(view, { then: [[IN, 'level_59', exitOf(IN, 'level_59')]] });
        R.ls.startProcessing();
        await R.to('middle');
        R.ls.removeEntry(1);
        await R.over();
        await R.stands();
        expect([R.gs.getCurrentRegion(), R.has(CHEST), R.rows(), R.ls.getProcessingState(), R.lines, R.errors]).toEqual(['level_59', false, 2, 'completed', [], []]);
    }, 60000);

    it('the ✕ of the only row of the queue, in a room of one part: the walk ends there, and Loops stands still', async () => {
        const R = await queued(view);
        R.ls.removeEntry(1);
        R.ls.startProcessing();
        await R.until(() => R.steps() >= 1);
        R.ls.removeEntry(0);
        expect(R.ls.getProcessingState()).toBe('idle');
        expect([(await R.stands())[0], R.rows(), !!R.p._loopsDrivenAction, R.lines, R.errors]).toEqual([DOOR.sourceRegion, 0, false, [], []]);
        expect(R.paid[0]).toBeLessThan(R.shown[0]);
    }, 60000);

    it('another queue written over the row under way: its first row is walked, not the old one', async () => {
        const R = await queued(view);
        R.ls.removeEntry(1);
        R.ls.startProcessing();
        await R.until(() => R.steps() >= 1);
        const door = regions[DOOR.sourceRegion].exits.find((e) => e.connected_region !== IN && regions[e.connected_region]);
        R.gs.setPath([{ type: 'regionMove', sourceRegion: DOOR.sourceRegion, destinationRegion: door.connected_region, exitUsed: door.name, instanceNumber: 1 }]);
        await R.over();
        await R.stands();
        expect([R.log.some((l) => l.startsWith(`MOVE ${DOOR.sourceRegion}>${IN}`)), !!R.p._loopsDrivenAction, R.ls.getProcessingState() === 'running', R.errors]).toEqual([false, false, false, []]);
    }, 60000);

    it('Clear Queue on the line, as its button does it: a new loop, the player at its start, and the queue is empty', async () => {
        const R = await queued(view);
        R.ls.startProcessing();
        await R.to('line');
        const loops = R.gs.loopResetCount ?? 0;
        R.ls.clearQueue();
        const [now, room] = await R.stands();
        expect([now, room, R.has(CHEST), R.rows(), !!R.p._loopsDrivenAction, R.gs.loopResetCount - loops, R.lines, R.errors])
            .toEqual([DOOR.sourceRegion, DOOR.sourceRegion, false, 0, false, 1, [], []]);
        expect(R.paid[1]).toBeLessThan(R.shown[1]);
    }, 60000);

    it.each(PLACES)('Restart %s: a new loop from the start, and the queue plays through to the chest', async (_where, cell) => {
        const R = await queued(view), loops = R.gs.loopResetCount;
        R.ls.startProcessing();
        await R.to(cell);
        R.ls.restartFromStart({ autoStart: true, newLoop: true });
        expect([R.at().slice(0, 2), R.has(CHEST), R.rows(), R.gs.loopResetCount - loops]).toEqual([[DOOR.sourceRegion, DOOR.sourceRegion], false, 2, 1]);
        R.paid.fill(0);
        await R.over();
        made(R);
    }, 60000);

    it.each(PLACES)('Reset Player %s: the queue walks the player, so it does nothing, and the row is made at its price', async (_where, cell) => {
        const R = await queued(view), loops = R.gs.loopResetCount;
        R.ls.startProcessing();
        await R.to(cell);
        const at = R.at(), moves = R.log.filter((l) => l.startsWith('MOVE')).length;
        R.p._onResetPlayerClick();
        expect([R.at(), R.log.filter((l) => l.startsWith('MOVE')).length, R.gs.loopResetCount]).toEqual([at, moves, loops]);
        await R.over();
        made(R);
    }, 60000);

    it.each(PLACES)('Loop mode off %s: the player stands there, and the path is the way they came, the step over the line too', async (_where, cell, region) => {
        const R = await queued(view);
        R.ls.startProcessing();
        await R.to(cell);
        R.gs.setLoopModeActive(false);
        const [now, room] = await R.stands();
        expect([now, room, R.has(CHEST), !!R.p._loopsDrivenAction, R.ls.getProcessingState(), R.lines, R.errors]).toEqual([region, region, false, false, 'idle', [], []]);
        const way = R.gs.getPath().map((e) => [e.sourceRegion, e.destinationRegion]);
        expect(way).toEqual([[DOOR.sourceRegion, IN], ...(region === IN ? [] : [[IN, PART]])]);
        expect([R.gs.getLastRegionInPath(), R.ls.leftBehind()]).toEqual([region, 1]);
    }, 60000);

    it('Level 20: the way to the goal\'s part is behind a lock, and a button on the way opens it', async () => {
        const [from, to] = ['level_20__r1c4', 'level_20__r3c1'], door = doorInto(from), events = [...latchCells(worldOf(from))].map(({ entry }) => entry.latch.event).filter(Boolean);
        const out = 'level_13', held = Object.fromEntries(Object.entries(HELD).filter(([n]) => !events.includes(n)));
        const R = await queued(view, { door, goal: [to, out, exitOf(to, out)], held });
        expect(events.length).toBeGreaterThan(0);
        R.ls.startProcessing();
        await R.over();
        expect([R.gs.getCurrentRegion(), R.lines, R.errors, R.rows()]).toEqual([out, [], [], 2]);
        expect(events.some((e) => R.has(e))).toBe(true);
        expect([R.shown[1] > 0, R.paid[1]]).toEqual([true, expect.closeTo(R.shown[1], 6)]);
    }, 60000);

    it('one search for the whole way, though the walk goes over a line', async () => {
        const R = await queued(view), finds = vi.spyOn(R.p._visualizer, '_findWay'), mirror = vi.spyOn(R.p, '_statePlanner');
        R.ls.startProcessing();
        await R.over();
        made(R);
        expect(finds.mock.calls.length + mirror.mock.calls.filter(([o]) => !o?.seenTiles).length).toBe(2); // one for each row of the queue
    }, 60000);
});
