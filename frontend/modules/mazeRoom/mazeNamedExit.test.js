/**
 * ⚖ (the maintainer 2026-12-30, 3b634186) The Loops queue takes the exit that an entry names, or it stops and says so. In the committed
 * Seedling playthrough maze: Level 16 has seven pits into Level 17, and Level 84 is a hole of nine tiles.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { closeRigs } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, botInMaze, regionOf } from './botInMaze.testkit.js';
import { NAMED_EXIT_PRICE_STATES, WHOLE_WALK_STATES } from './mazeAutopather.js';
import { mazeStepPrices } from './mazeQueuePrices.js';
import { RULES, STATIC, WAREHOUSE, run, visit, worldOf } from './mazeWalkForecast.testkit.js';
import { mazeExitShut, mazeExitWord } from './mazeExitWords.js';
import { substrateRegistryEntry as mazeEntry } from './mazeRoomLibrary.js';
import { exitsTo, isShutIn, namedExit } from './mazeWalkGoals.js';
import { MazeRoomVisualizer } from './mazeRoomVisualizer.js';
import { PARTS, doorInto, regions } from './playthroughMaze.testkit.js';

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const [L16, L16E, L17] = ['level_16__r1c1', 'level_16__r1c9', 'level_17'], HOLE = 'level_84__r2c4';
/** The move out of `region`'s level by the exit on (x, y), under the name the rules have for it. */
function by(region, x, y) {
    const exit = [...worldOf(region).exits.values()].find((e) => e.x === x && e.y === y);
    const level = PARTS.filter((r) => r.split('__')[0] === region.split('__')[0]);
    for (const from of level) {
        const known = regions[from].exits.find((e) => e.connected_region === exit.targetRegion && namedExit(worldOf(from), { sourceRegion: from, destinationRegion: exit.targetRegion, exitUsed: e.name }) === [...worldOf(from).exits.values()].find((o) => o.x === x && o.y === y));
        if (known) return { type: 'regionMove', sourceRegion: from, destinationRegion: exit.targetRegion, exitUsed: known.name, instanceNumber: 1 };
    }
    throw new Error(`no exit at ${x},${y} of ${region}`);
}
const asRow = (m) => [m.sourceRegion, m.destinationRegion, m.exitUsed];

describe('which exit an entry names', () => {
    it('by both its names, in the whole level; none named, null; no such exit there, undefined', () => {
        const world = worldOf(L16), far = by(L16, 13, 5), exit = namedExit(world, far);
        expect([exit.x, exit.y, exit.targetRegion]).toEqual([13, 5, L17]);
        for (const exitUsed of [exit.exit_id, exit.exitName, `${far.sourceRegion}__${exit.exit_id}`]) expect(namedExit(world, { ...far, exitUsed })).toBe(exit);
        for (const exitUsed of [null, undefined, '']) expect(namedExit(world, { ...far, exitUsed })).toBeNull();
        expect(namedExit(world, { ...far, exitUsed: 'nowhere' })).toBeUndefined();
        expect(namedExit(world, { ...far, destinationRegion: 'level_15' })).toBeUndefined();
    });
    it('every exit that the rules name is one of its room: nothing that they name is unknown', () => {
        const lost = PARTS.flatMap((r) => regions[r].exits
            .filter((e) => !worldOf(r).sharedWorld?.regions.includes(e.connected_region) && !namedExit(worldOf(r), { sourceRegion: r, destinationRegion: e.connected_region, exitUsed: e.name }))
            .map((e) => `${r}: ${e.name}`));
        expect(lost).toEqual([]);
    });
});

describe('shut in by the room\'s shape', () => {
    const room = (rows, exits = []) => ({ width: rows[0].length, height: rows.length, tiles: rows.flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0))), exits: new Map(exits.map(([x, y], i) => [`e${i}`, { x, y }])) });
    it('walls, the edge and other exits on every side; one free side is enough to be open', () => {
        const at = { x: 1, y: 1 };
        expect(isShutIn(room(['.#.', '#.#', '.#.'], [[1, 1]]), at)).toBe(true);
        expect(isShutIn(room(['.#.', '...', '.#.'], [[1, 1], [0, 1], [2, 1]]), at)).toBe(true);
        expect(isShutIn(room(['.#', '#.'], [[0, 0]]), { x: 0, y: 0 })).toBe(true);
        for (const rows of [['...', '#.#', '.#.'], ['.#.', '..#', '.#.'], ['.#.', '#..', '.#.'], ['.#.', '#.#', '...']]) expect(isShutIn(room(rows, [[1, 1]]), at)).toBe(false);
    });
    it('a block or an obstacle is no wall', () => {
        const shut = room(['.#.', '#.#', '...'], [[1, 1]]);
        expect(isShutIn({ ...shut, blocks: new Map([['1,2', {}]]), obstacles: new Map([['1,2', {}]]) }, { x: 1, y: 1 })).toBe(false);
    });
    it('in the maze only pits are, and every level that has one has an exit to the same place that is not', () => {
        const worlds = new Map(PARTS.map((r) => [r.split('__')[0], worldOf(r)]));
        const shut = [...worlds].flatMap(([level, w]) => [...w.exits.values()].filter((e) => isShutIn(w, e)).map((e) => ({ level, w, e })));
        expect(shut.length).toBeGreaterThan(0);
        for (const { w, e } of shut) expect(exitsTo(w, e.targetRegion).some((o) => !isShutIn(w, o))).toBe(true);
        expect(isShutIn(worldOf(L16), { x: 13, y: 4 })).toBe(true);
        expect(isShutIn(worldOf(L16), { x: 13, y: 5 })).toBe(false);
    });
});

describe('⚖ the maintainer 2026-12-30, 986eaa73: what the maze says of an exit that nobody can walk to', () => {
    it('of the pits that are shut in, with the reason; of no other exit, of none named and of an unknown one nothing', () => {
        expect(mazeExitShut(worldOf(L16), by(L16, 13, 4))).toBe('can\'t be reached: only pits and walls around it');
        for (const m of [by(L16, 13, 5), { ...by(L16, 13, 4), exitUsed: null }, { ...by(L16, 13, 4), exitUsed: 'nowhere' }]) expect(mazeExitShut(worldOf(L16), m)).toBeNull();
    });
    it('speaks of pits only where all the exits around it are pits, in rooms read as the app reads them', () => {
        // a row of three exits between walls, the middle one shut in; `ids`: what they are called in the map they come from
        const room = (ids, row = [0, 0, 0]) => mazeEntry.deserializeWorld({ width: 3, height: 3, tiles: [1, 1, 1, ...row, 1, 1, 1], entrance: { x: 0, y: 1 }, obstacles: [], items: [],
            exits: ids.map((id, x) => id && { exit_id: `e${x}`, x, y: 1, exitName: `e${x}`, targetRegion: 'B', ...(id === '-' ? {} : { atlas_exit_id: id }) }).filter(Boolean) });
        const middle = (world) => mazeExitShut(world, { sourceRegion: 'A', destinationRegion: 'B', exitUsed: 'e1' });
        const line = (what) => `can't be reached: only ${what} around it`;
        const pit = 'out_pit_1_0', stairs = 'out_stairsup_32_0';
        expect(middle(room([pit, pit, pit]))).toBe(line('pits and walls'));
        expect(middle(room([pit, stairs, pit]))).toBe(line('pits and walls'));
        expect(middle(room([pit, pit, stairs]))).toBe(line('other exits and walls'));
        expect(middle(room([stairs, stairs, 'out_teleporter_0_0']))).toBe(line('other exits and walls'));
        expect(middle(room(['-', '-', '-']))).toBe(line('other exits and walls')); // a room that no map says more of
        expect(middle(room([null, pit, null], [1, 0, 1]))).toBe(line('walls'));
    });
    it('the word of an exit in the maze: every one that leaves its level has one, a step to another part of the level none', () => {
        const levelOf = (r) => r.split('__')[0];
        const words = PARTS.flatMap((r) => [...worldOf(r).exits.values()].filter((e) => !worldOf(r).sharedWorld?.regions.includes(e.targetRegion)).map((e) => [levelOf(r) === levelOf(e.targetRegion), mazeExitWord(worldOf(r), e, worldOf(e.targetRegion))]));
        expect(words.filter(([inside, word]) => inside !== (word === null))).toEqual([]);
        expect([...new Set(words.map(([, word]) => word).filter(Boolean))].sort()).toEqual(['boss', 'door', 'edge', 'pit', 'stairs']);
    });
    it('the registry has it, and the Bot in Loop mode leaves those exits out of its choice', async () => {
        const R = await botInMaze({ start: L16E, goals: [], held: allItems(), loop: true });
        const { PlaybackBotPanel } = await import('../playbackBot/playbackBotPanel.js');
        const deps = PlaybackBotPanel.prototype._loopRunnerDeps.call({ _sphereDataSubscriptions: [], _bot: null, _cachedRulesJson: null, _cachedPlayerId: '1' });
        const names = (r) => deps.exitsOf(r).map((e) => e.name), shut = by(L16, 13, 4).exitUsed, inRules = regions[L16E].exits.filter((e) => e.connected_region === L17).map((e) => e.name);
        expect(inRules).toContain(shut);
        expect(names(L16E).filter((n) => inRules.includes(n))).toEqual(inRules.filter((n) => n !== shut));
        const { CostDebuggerUI } = await import('../loopsCostDebugger/costDebuggerUI.js'), open = (name) => CostDebuggerUI.prototype._openExit.call(null, L16E, L17, name);
        expect([open(shut) !== shut, inRules.includes(open(shut)), open(inRules.at(-1)), open(null)]).toEqual([true, true, inRules.at(-1), null]);
        R.close();
    });
});

describe('the forecast and its key', () => {
    const IN = doorInto(L16);
    it('goes to the named exit, and none for one that is shut in or unknown', () => {
        for (const [x, y] of [[8, 7], [13, 5]]) {
            const { rows, exit, end } = run(visit(IN, L16, [by(L16, x, y)]));
            expect([rows[0].length > 0, exit.x, exit.y, end]).toEqual([true, x, y, { x, y }]);
        }
        for (const e of [by(L16, 13, 4), { ...by(L16, 13, 5), exitUsed: 'nowhere' }]) {
            const { rows, exit, stops } = run(visit(IN, L16, [e]));
            expect([rows, exit, stops]).toEqual([[null], null, 0]); // no search at all
        }
    });
    it('looks further for a named one of several exits than for anything else', () => {
        // the farthest pit lies beyond the general limit
        expect(NAMED_EXIT_PRICE_STATES).toBeGreaterThan(WHOLE_WALK_STATES);
        expect(run(visit(IN, L16, [by(L16, 14, 4)])).rows[0]?.length).toBeGreaterThan(0);
    });
    it('two entries by different exits have different keys, whatever saved queues prefer', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        return import('../stateManager/stateManagerProxySingleton.js').then(({ default: sm }) => {
            vi.spyOn(sm, 'getSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
            vi.spyOn(sm, 'getStaticData').mockReturnValue({ locations: new Map(), regions: new Map() });
            const near = by(L16, 8, 7), saved = [{ arrivalExitId: 'k', departureExitId: namedExit(worldOf(L16), near).exit_id, manaAtEntry: 9, manaMin: 1 }];
            const keys = (savedQueues, ...entries) => mazeStepPrices.visitPlan({ warehouse: WAREHOUSE, region: L16, door: IN, entries, checked: new Set(), savedQueues, arrivalKey: 'k' }).entryKeys;
            const unnamed = { ...near, exitUsed: null }, all = [near, by(L16, 13, 5), { ...near, exitUsed: 'x' }, { ...near, exitUsed: 'y' }];
            expect(new Set(keys([], ...all)).size).toBe(4);
            expect(keys(saved, ...all)).toEqual(keys([], ...all));
            expect(keys(saved, unnamed)).toEqual(keys(saved, near));
            expect(keys([], unnamed)).not.toEqual(keys([], near));
        });
    });
});

/** The queue `entries` in Bot blocks behind `door`: where the player goes, what stops it, and how often the room is searched for the walk. */
async function played(view, door, entries, { held = allItems(), before = () => {} } = {}) {
    const R = await botInMaze({ view, world: RULES, start: door.sourceRegion, goals: [], held, loop: true });
    R.ls.stateManager.getStaticData = () => STATIC;
    await R.enter(door.sourceRegion);
    R.move(door);
    await R.run(1500);
    const crossed = [], failed = [], told = [], { dispatcher } = R.p.constructor.moduleApis, { publish } = dispatcher;
    dispatcher.publish = (event, d) => { if (event === 'user:regionMove') crossed.push(d.exitName); return publish(event, d); };
    const stop = (d) => failed.push({ noWay: d.noWay, exit: d.action.exitUsed });
    const tell = (d) => told.push(d.region);
    eventBus.subscribe('loopState:botWalkFailed', stop, 'test');
    eventBus.subscribe('loops:botStopped', tell, 'test');
    before(R);
    const finds = vi.spyOn(MazeRoomVisualizer.prototype, '_findWay'), mirror = vi.spyOn(R.p, '_statePlanner');
    R.queue(entries.map((e) => (e.type ? asRow(e) : e)), 'bot');
    await R.until(() => R.ls.getProcessingState() !== 'running' && !R.p._loopsDrivenAction, 120000);
    eventBus.unsubscribe('loopState:botWalkFailed', stop, 'test');
    eventBus.unsubscribe('loops:botStopped', tell, 'test');
    return { R, crossed, failed, told, banner: R.log.filter((l) => l.startsWith('BANNER')), region: R.gs.getCurrentRegion(), searches: finds.mock.calls.length + mirror.mock.calls.length, errors: R.errors };
}
const levelOf = (region) => region.split('__')[0];
/** The exits of the level `from` to any part of the level that `to` is in. */
const exitsToLevelOf = (from, to) => [...worldOf(from).exits.values()].filter((e) => levelOf(e.targetRegion) === levelOf(to));
const nameOf = (m) => namedExit(worldOf(m.sourceRegion), m).exitName;

describe.each(['js', 'nes'])('%s view: the walk', (view) => {
    it('takes the far pit that is named, not the one beside the player, by one search', async () => {
        const far = by(L16, 13, 5), r = await played(view, doorInto(L16), [far]);
        expect([r.crossed.at(-1), r.region, r.banner, r.errors]).toEqual([nameOf(far), L17, [], []]);
        expect(r.searches).toBe(1);
    }, 60000);
    it('stops with a line at a pit that is shut in, without a search; at one it can\'t get to with what is held; at a name the room doesn\'t have', async () => {
        const shut = by(L16, 13, 4), far = by(L16, 13, 5), nowhere = { ...far, exitUsed: 'nowhere' };
        for (const [entry, held, noWay, words, searches] of [[shut, allItems(), 'none', 'The maze found no way to level_17 (pit r4 c13).', 0],
            [far, {}, 'none', 'The maze found no way to level_17 (pit r5 c13).', 1], [nowhere, allItems(), undefined, 'This room has no exit called nowhere.', 0]]) {
            const r = await played(view, doorInto(L16), [entry], { held });
            expect([r.crossed, r.region, r.failed, r.searches]).toEqual([[], L16, [{ noWay, exit: entry.exitUsed }], searches]);
            expect(r.banner).toEqual([expect.stringContaining(words)]);
            expect(r.told).toEqual([]);
            r.R.close();
        }
    }, 120000);
    it('the only exit to its place: the line of any walk that failed, and Start tries again; a name the room doesn\'t have is still told', async () => {
        const [from, to] = ['level_49', 'level_50'], exits = regions[from].exits.filter((e) => e.connected_region === to);
        expect([exits.length, exitsToLevelOf(from, to).length]).toEqual([1, 1]);
        const alone = { type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: exits[0].name }, r = await played(view, doorInto(from), [alone], { held: {} });
        const answered = vi.fn();
        eventBus.subscribe('loops:substrateActionCompleted', answered, 'test');
        expect([r.crossed, r.region, r.failed, r.banner, r.told]).toEqual([[], from, [{ noWay: 'none', exit: alone.exitUsed }], [], [from]]);
        r.R.ls.startProcessing();
        await r.R.until(() => answered.mock.calls.length > 0, 60000);
        eventBus.unsubscribe('loops:substrateActionCompleted', answered, 'test');
        expect([answered.mock.calls.map(([d]) => d), r.R.gs.getCurrentRegion(), r.R.ls.currentActionIndex]).toEqual([[{ completed: false, noWay: 'none' }], from, 0]);
        r.R.close();
        const unknown = await played(view, doorInto(from), [{ ...alone, exitUsed: 'nowhere' }], { held: {} });
        expect([unknown.banner, unknown.told]).toEqual([[expect.stringContaining('This room has no exit called nowhere.')], []]);
    }, 120000);
});

describe.each(['js', 'nes'])('%s view: a goal in another part of the level that can\'t be reached', (view) => {
    it.each([
        ['the only exit to its place', { sourceRegion: 'level_42', targetRegion: 'level_40__r0c53' }, () => ({ type: 'regionMove', sourceRegion: 'level_40__r35c20', destinationRegion: 'level_39__r0c9', exitUsed: regions['level_40__r35c20'].exits.find((e) => e.connected_region === 'level_39__r0c9').name }), allItems({ events: false })],
        ['a check', { sourceRegion: 'level_113', targetRegion: 'level_112__r0c7' }, () => ({ check: 'Level 112 - Owl', in: regionOf('Level 112 - Owl') }), {}],
    ])('%s: the queue stops where the player came in, with the line of any walk that failed', async (_what, door, goal, held) => {
        const { name: exitName } = regions[door.sourceRegion].exits.find((e) => e.connected_region === door.targetRegion), entry = goal();
        const r = await played(view, { ...door, exitName }, [entry], { held });
        expect([r.crossed, r.region, r.banner, r.told, r.errors]).toEqual([[], door.targetRegion, [], [entry.in ?? entry.sourceRegion], []]);
        expect(r.told[0]).not.toBe(door.targetRegion);
    }, 120000);
});

describe.each(['js', 'nes'])('%s view: the player ends the queue\'s walk before it is in the goal\'s part: that is no walk that failed, and no line comes', (view) => {
    it.each([
        ['Pause', (R) => R.ls.setPaused(true)],
        ['the queue is stopped', (R) => R.ls.stopProcessing()],
        ['Restart, then Pause', (R) => { R.ls.restartFromStart({ autoStart: true, newLoop: true }); R.ls.setPaused(true); }],
        ['Clear Queue', (R) => R.ls.clearQueue({ newLoop: false })],
        ['a click on a way to another part', (R) => R.move({ sourceRegion: L16, targetRegion: L16E, exitName: `${L16} -> ${L16E}`, updatePath: true, source: 'regionsModule:exitClicked' })],
        ['a click on a way out of the level', (R) => R.move({ sourceRegion: L16, targetRegion: 'level_15__r1c9', exitName: regions[L16].exits.find((e) => e.connected_region === 'level_15__r1c9').name, updatePath: true, source: 'regionsModule:exitClicked' })],
        ['Reset Player', (R) => R.p._onResetPlayerClick()],
        ['the room is loaded again', (R) => R.p._endWalkUnderWay()],
        ['Loop mode goes off', (R) => R.gs.setLoopModeActive(false)],
    ])('%s', async (_way, end) => {
        const far = by(L16, 13, 5), begun = [];
        await played(view, doorInto(L16), [far], { before: (R) => {
            const told = [], tell = (d) => told.push(d);
            R.until = async () => {
                eventBus.subscribe('loops:botStopped', tell, 'test');
                for (let t = 0; t < 5000 && !R.p._visualizer.isWalking(); t += 50) await R.run(50);
                await R.run(300);
                begun.push(!!R.p._loopsDrivenAction, R.gs.getCurrentRegion());
                end(R);
                await R.run(4000);
                eventBus.unsubscribe('loops:botStopped', tell, 'test');
                begun.push(told);
            };
        } });
        expect([far.sourceRegion, begun]).toEqual([L16E, [true, L16, []]]);
    }, 60000);
});

it('a level that two exits lead into, each into a part of its own: the player sees two exits to one place, so the line names the one', async () => {
    const [from, to] = ['level_34', 'level_12__r0c37'], [exit] = regions[from].exits.filter((e) => e.connected_region === to);
    expect([exitsTo(worldOf(from), to).length, exitsToLevelOf(from, to).length]).toEqual([1, 2]);
    const r = await played('js', doorInto(from), [{ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: exit.name }], { held: {} });
    expect([r.crossed, r.region, r.failed, r.told]).toEqual([[], from, [{ noWay: 'none', exit: exit.name }], []]);
    expect(r.banner).toEqual([expect.stringMatching(/The maze found no way to level_12 \(\w+ r\d+ c\d+\)\./)]);
}, 60000);

it('an entry that names no exit has the nearest, as ever', async () => {
    const near = by(L16, 8, 7), r = await played('js', doorInto(L16), [], { before: (R) => { const { queue } = R; R.queue = (_p, mode) => { const set = R.gs.setPath.bind(R.gs); R.gs.setPath = (path) => set(path.map((e) => ({ ...e, exitUsed: null }))); return queue([[L16, L17, 'x']], mode); }; } });
    expect([r.crossed, r.region]).toEqual([[nameOf(near)], L17]);
}, 60000);

it('a search that gave up says so, and never that there is no way', async () => {
    const far = by(L16, 13, 5), plan = MazeRoomVisualizer.prototype._stateWalkPlanner;
    vi.spyOn(MazeRoomVisualizer.prototype, '_stateWalkPlanner').mockImplementation(function limited() { return plan.call(this, 50); });
    const r = await played('js', doorInto(L16), [far]);
    // too long to tell for the whole walk: on into the exit's own part, by the way that the search for that part found; from there it gives up for good
    expect([far.sourceRegion, r.region, r.failed]).toEqual([L16E, L16E, [{ noWay: 'gaveUp', exit: far.exitUsed }]]);
    expect(r.crossed).toEqual([regions[L16].exits.find((e) => e.connected_region === L16E).name]);
    expect(r.banner).toEqual([expect.stringContaining('The maze gave up looking for a way to level_17 (pit r5 c13): the search was too long.')]);
}, 60000);

it('a search that gave up at the only exit to its place: the line of any walk that failed, and the Bot is told', async () => {
    const plan = MazeRoomVisualizer.prototype._stateWalkPlanner, e = regions[L16].exits.find((x) => x.connected_region.startsWith('level_15'));
    expect(exitsToLevelOf(L16, e.connected_region).length).toBe(1);
    vi.spyOn(MazeRoomVisualizer.prototype, '_stateWalkPlanner').mockImplementation(function limited(cap = 1) { return plan.call(this, cap); });
    const up = regions[L17].exits.find((x) => x.connected_region === L16), r = await played('js', { sourceRegion: L17, targetRegion: L16, exitName: up.name }, [{ type: 'regionMove', sourceRegion: L16, destinationRegion: e.connected_region, exitUsed: e.name }]);
    expect([r.failed, r.banner, r.told]).toEqual([[{ noWay: 'gaveUp', exit: e.name }], [], [L16]]);
}, 60000);

it('while Archipelago still owes an answer the walk waits, and says the same when there is none after it', async () => {
    let open = true;
    vi.spyOn(MazeRoomVisualizer.prototype, 'hasOpenCheck').mockImplementation(() => open);
    const far = by(L16, 13, 5), waits = vi.spyOn(MazeRoomVisualizer.prototype, 'waitForAp');
    const r = await played('js', doorInto(L16), [far], { held: {}, before: (R) => {
        const { until } = R;
        R.until = async (...a) => {
            await R.run(500);
            expect([waits.mock.calls.length > 0, R.p._loopsDrivenAction?.exitUsed]).toEqual([true, far.exitUsed]);
            open = false;
            R.p._visualizer._waiting.resume();
            return until(...a);
        };
    } });
    expect([r.failed, r.banner.length]).toEqual([[{ noWay: 'none', exit: far.exitUsed }], 1]);
}, 60000);
