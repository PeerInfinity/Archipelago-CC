/**
 * A queued move into another part of a level, with a check there as the queue's next entry (⚖ the maintainer 2026-12-27, fa4d7fad): the
 * Bot walks into the part on the way to that check. In Seedling's Level 67 the shortest way into the chest's part strikes a block to where
 * the chest is out of reach. And the choice among several exits to one place gives up in time where one of them is out of reach (Level 16).
 *
 * Real: the Loops queue, gameState, the maze panel, the NES view and its ROM (`nesMaze/loopModeRig.testkit.js`), on the committed maze.
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { closeRigs, keepRowsInsideLevels, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { regionOf } from './botInMaze.testkit.js';
import { EXIT_WALK_STATES, inputsToEntries } from './mazeAutopather.js';
import { getExitAt, posKey } from './mazeRoomEngine.js';
import { HELD, RULES, STATIC, check, anyExit, move, run, visit } from './mazeWalkForecast.testkit.js';
import { exitsTo } from './mazeWalkGoals.js';
import { doorInto } from './playthroughMaze.testkit.js';

keepRowsInsideLevels();

const count = vi.hoisted(() => ({ steps: 0 }));
vi.mock('./mazeRoomEngine.js', async (original) => {
    const real = await original();
    return { ...real, step: (...a) => { count.steps += 1; return real.step(...a); } };
});
afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const CHEST = 'Level 067 - Boss Key 4', PART = regionOf(CHEST), IN = 'level_67__r6c11', DOOR = doorInto(IN);
const INTO = move(IN, PART), ROWS = [INTO, check(CHEST)];
const asQueued = (e) => (e.type === 'regionMove' ? [e.sourceRegion, e.destinationRegion, e.exitUsed] : { check: e.locationName, in: e.sourceRegion });
const VIEWS = ['js', 'nes'];

/** The player inside `door`, and what the walker is asked and steps. Nothing is queued yet. */
async function at(door, { view = 'js', held = HELD, done = [] } = {}) {
    const R = await makeRig(RULES, { view, start: door.sourceRegion, held });
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
    vi.spyOn(R.gs, 'getRegionXP').mockReturnValue({ level: 0, xp: 0, xpForNextLevel: Infinity });
    R.snap.checkedLocations.push(...done);
    await R.enter(door.sourceRegion);
    const v = R.p._visualizer, ways = [], begun = [], { wayTowards } = v;
    let from = null; // where the walk was asked for: the NES view notes the step through the door after that
    v.wayTowards = function asked(...a) { const way = wayTowards.apply(this, a); from ??= [this._log.length, posKey(this._state.player_pos.x, this._state.player_pos.y)]; ways.push(way); return way; };
    const hear = (d) => begun.push(d);
    eventBus.subscribe('loops:substrateActionBegan', hear, 'test');
    const { close } = R;
    return Object.assign(R, {
        ways, begun, way: { sourceRegion: door.sourceRegion, destinationRegion: door.targetRegion, exitUsed: door.exitName, type: 'regionMove' },
        /** The queue: through the door, then `rows`; until it is over, or stands for 5 s. */
        play(rows, { mode = 'bot' } = {}) { R.queue([this.way, ...rows].map(asQueued), mode); },
        until: async (done_, ms = 60000) => { for (let t = 0; t < ms && !done_(); t += 20) await R.run(20); return !!done_(); },
        over: () => R.until(() => R.ls.getProcessingState() !== 'running'),
        has: (name) => R.snap.checkedLocations.includes(name),
        /** The inputs walked since the way was first asked for. */
        walked() {
            const own = v._log.slice(from[0]).filter((l) => l.type === 'step'), first = own.findIndex((l) => posKey(l.from.x, l.from.y) === from[1]);
            return first < 0 ? [] : own.slice(first).map((l) => l.input);
        },
        paid: () => R.log.filter((l) => l.startsWith('PAY')).length,
        close: () => { eventBus.unsubscribe('loops:substrateActionBegan', hear, 'test'); close(); },
    });
}
const nearest = () => run(visit(DOOR, IN, [INTO])).end;

describe.each(VIEWS)('%s view: Level 67', (view) => {
    it('the queue gets the chest, by the steps of the one whole walk, and pays what was foreseen', async () => {
        const R = await at(DOOR, { view }), listed = vi.spyOn(R.p, '_appendEntries');
        R.play(ROWS);
        await R.until(() => R.ways.length > 0);
        const whole = R.p._visualizer._findWay({ x: 0, y: 0, ...cellOf(R, CHEST) }).inputs, [{ x, y, inputs }] = R.ways;
        expect(inputs).toEqual(whole.slice(0, inputs.length));
        expect(listed.mock.lastCall[0]).toEqual(inputsToEntries(inputs)); // the panel's own list of the walk
        // here it is the nearest cell too: the steps to it make the difference
        expect([{ x, y }, inputs.length > run(visit(DOOR, IN, [INTO])).rows[0].length]).toEqual([nearest(), true]);
        await R.until(() => R.begun.length === 3);
        expect([R.where(), R.walked()]).toEqual([`${PART} ${x},${y}`, inputs]);
        await R.over();
        expect([R.has(CHEST), R.walked(), R.ways.length, R.errors]).toEqual([true, whole, 1, []]);
        const { rows } = run(visit(DOOR, IN, ROWS)), own = R.log.filter((l) => l.startsWith('PAY') && /level_67/.test(l));
        expect(own.length).toBe(rows.flat().length);
    }, 60000);

    it('each row pays what is shown for it', async () => {
        const R = await at(DOOR, { view }), { shown, paid } = await R.rowPrices(() => R.play(ROWS));
        expect([R.has(CHEST), shown.length, shown.every((c) => c > 0)]).toEqual([true, 3, true]);
        shown.forEach((c, i) => expect(paid[i]).toBeCloseTo(c, 6));
    }, 60000);

    it('Pause in the middle of the move, then Resume: the same steps, and the chest', async () => {
        const R = await at(DOOR, { view });
        R.play(ROWS);
        await R.until(() => R.ways.length > 0);
        await R.until(() => R.walked().length >= 3, 20000);
        R.ls.setPaused(true);
        await R.run(1000);
        const stood = R.walked().length;
        await R.run(1000);
        expect([R.walked().length, stood < R.ways[0].inputs.length]).toEqual([stood, true]);
        R.ls.setPaused(false);
        await R.over();
        expect([R.has(CHEST), R.walked().slice(0, R.ways[0].inputs.length)]).toEqual([true, R.ways[0].inputs]);
    }, 60000);

    it('Step on the move alone, then Step again: the chest', async () => {
        const R = await at(DOOR, { view });
        const start = vi.spyOn(R.ls, 'startProcessing').mockImplementation(() => {});
        R.play(ROWS);
        start.mockRestore();
        for (const where of [IN, PART, PART]) {
            R.ls.step();
            await R.until(() => R.ls.getProcessingState() === 'paused' || R.has(CHEST), 30000);
            expect(R.gs.getCurrentRegion()).toBe(where);
        }
        expect(R.has(CHEST)).toBe(true);
    }, 60000);

    it('a walk planned anew on its way goes to the check\'s way again', async () => {
        const R = await at(DOOR, { view });
        R.play(ROWS);
        await R.until(() => R.ways.length > 0);
        await R.until(() => R.walked().length >= 2, 20000);
        await R.until(() => !R.p._visualizer._romWalk.isBusy(), 2000);
        R.p._visualizer._plan = [];
        R.p._visualizer._planIdx = 0;
        await R.over();
        expect([R.has(CHEST), R.ways.length]).toEqual([true, 2]);
    }, 60000);

    it('planned anew where no whole walk is left: on to the part\'s nearest cell', async () => {
        const R = await at(DOOR, { view });
        R.play(ROWS);
        await R.until(() => R.ways.length > 0);
        await R.until(() => R.walked().length >= 2, 20000);
        await R.until(() => !R.p._visualizer._romWalk.isBusy(), 2000);
        const none = vi.spyOn(R.p._visualizer, 'wayTowards').mockReturnValue(null), into = vi.spyOn(R.p, '_cellInto');
        R.p._visualizer._plan = [];
        R.p._visualizer._planIdx = 0;
        await R.until(() => R.gs.getCurrentRegion() === PART, 20000);
        const near = into.mock.results[0].value;
        await R.until(() => R.begun.length === 3, 5000);
        expect([none.mock.calls.length, into.mock.calls.length, R.where()]).toEqual([1, 1, `${PART} ${near.x},${near.y}`]);
    }, 60000);

    it('the walk goes to the part\'s nearest cell, as ever', async () => {
        const near = nearest(), other = move(PART, IN);
        for (const [rows, more, asked] of [
            [[INTO], {}, 0], // the last row
            [[INTO, other, check(CHEST)], {}, 0], // the check comes later
            [ROWS, { done: [CHEST] }, 0], // checked before
        ]) {
            const R = await at(DOOR, { view, ...more });
            R.play(rows);
            await R.until(() => R.gs.getCurrentRegion() === PART);
            await R.until(() => !R.p._visualizer._romWalk.isBusy(), 2000);
            expect([R.where(), R.ways.length]).toEqual([`${PART} ${near.x},${near.y}`, asked]);
            R.close();
        }
    }, 60000);
});
const cellOf = (R, name) => { const [key] = [...R.p.world.itemLocationNames].find(([, n]) => n === name), [x, y] = key.split(',').map(Number); return { x, y }; };

it('the check out of reach with what is held: the row still goes into the part, as before, and shown is what is paid', async () => {
    const fewer = Object.fromEntries(Object.entries(HELD).filter(([n]) => !/Sword|Spear|Wand|Fire/i.test(n)));
    const foreseen = run(visit(DOOR, IN, ROWS, { held: fewer })), alone = run(visit(DOOR, IN, [INTO], { held: fewer }));
    const R = await at(DOOR, { held: fewer });
    R.play(ROWS);
    await R.until(() => R.ways.length > 0);
    await R.over();
    expect([R.ways[0], R.has(CHEST)]).toEqual([null, false]);
    expect([foreseen.rows[0], R.gs.getCurrentRegion()]).toEqual([alone.rows[0], alone.rows[0] ? PART : IN]);
}, 60000);

it.each(['manual', 'record'])('a block on %s: nothing walks', async (mode) => {
    const R = await at(DOOR);
    R.play(ROWS, { mode });
    await R.run(5000);
    expect([R.begun, R.ways, R.log]).toEqual([[], [], []]);
});

it('the queue tells its next entry with the one that begins; null for the last', async () => {
    const R = await at(DOOR);
    R.play(ROWS);
    await R.over();
    expect(R.begun.map(({ action, next }) => [action.destinationRegion ?? action.locationName, next && (next.destinationRegion ?? next.locationName)]))
        .toEqual([[IN, PART], [PART, CHEST], [CHEST, null]]);
}, 60000);

it('Instant, for the block and for all of Loops, changes nothing of it: a Bot block in the maze walks', async () => {
    const R = await at(DOOR);
    R.ls.setInstantMode(true);
    R.ls.setBlockInstant(R.ls.blockNameOf(IN), 1, true);
    R.play(ROWS);
    await R.over();
    expect([R.has(CHEST), R.ways.length, R.p._visualizer._log.filter((l) => l.type === 'step').length > R.ways[0].inputs.length]).toEqual([true, 1, true]);
}, 60000);

it('the price shown for the move is asked again when the check is added behind it, and when it is taken out', async () => {
    const R = await at(DOOR), start = vi.spyOn(R.ls, 'startProcessing').mockImplementation(() => {});
    const shown = async (rows) => { R.play(rows); R.ls.walkPrices(); await R.run(500); const of = R.ls.walkPrices(); return of(R.ls.getActionQueue()[1])?.cost; };
    const alone = await shown([INTO]), both = await shown(ROWS), again = await shown([INTO]);
    start.mockRestore();
    const steps = (rows) => run(visit(DOOR, IN, rows)).rows[0].length;
    expect(steps(ROWS)).toBeGreaterThan(steps([INTO]));
    expect([alone > 0, both > alone, again]).toEqual([true, true, alone]);
}, 60000);

describe('Level 16: several exits to Level 17, one of them out of reach', () => {
    const FROM = 'level_16__r1c9', TO = 'level_17';
    it('without a name in the entry: the choice stays within its limit, and is the nearest exit there is', async () => {
        const R = await at({ sourceRegion: FROM });
        const exits = exitsTo(R.p.world, TO);
        count.steps = 0;
        const { x, y } = R.p._resolveLoopsActionTarget(anyExit(FROM, TO));
        const steps = count.steps;
        // one search for all of them. It tries every input in each state; four moves, four turns, a wait and the item buttons are fewer than 16
        expect([exits.length > 1, steps > 0, steps < 16 * EXIT_WALK_STATES]).toEqual([true, true, true]);
        // a search goes by length: what four times as many states find too is no nearer
        const far = R.p._statePlanner({ cap: 4 * EXIT_WALK_STATES }), lengths = exits.map((e) => [far({ kind: 'tile', x: e.x, y: e.y })?.length ?? Infinity, e]);
        const [best] = lengths.reduce((a, b) => (b[0] < a[0] ? b : a));
        expect([lengths.some(([n]) => n === Infinity), lengths.find(([, e]) => e.x === x && e.y === y)[0], getExitAt(R.p.world, x, y).targetRegion]).toEqual([true, best, TO]);
    }, 60000);
});
