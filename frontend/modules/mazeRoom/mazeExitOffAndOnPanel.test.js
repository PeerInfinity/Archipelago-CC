/**
 * Leaving by the exit the player stands on (⚖ the maintainer 2026-12-22), with the REAL panel, walker, LoopState, GameState and
 * Playback Bot: the Loops queue (its entries, the mana, the recording, a moving hazard), a click the Bot walks, a shared level.
 * `move` stands in for procgenPlayer, as in the app: the region's room is loaded, then gameState has the player there.
 */
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { LoopState } from '../loops/loopState.js';
import { installRafShim, makeStubStateManager, uninstallRafShim } from '../loops/testHarness.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { arrivedFromFor, buildWarehouse, sharesWorld } from '../procgenPlayer/procgenPlayerEngine.js';
import { PlaybackBotUI } from '../playbackBot/playbackBotUI.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { tileGridDeserializer } from '../shared/procgen/adapterPrimitives.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { TILE_WALL, getExitAt, setTile } from './mazeRoomEngine.js';
import { crossGateRules, LANE } from './crossGateWorld.testkit.js';
import { stepPrice } from './mazeStepCharge.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const REGISTRY = new Map([['maze', { id: 'maze', loadRegionEvent: 'maze:loadRegion', deserializeWorld: tileGridDeserializer }]]);
const RULES = JSON.parse(readFileSync(new URL('../../presets/procgen_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
// ROOM is entered from BEFORE, and its only way out is the exit the player then stands on.
const BEFORE = 'region_1_0', ROOM = 'region_2_0';
let gs, loops, panel, warehouse, moves, answers, hear, unsubs, elsewhere;

function move(data) {
    moves.push(`${data.sourceRegion}>${data.targetRegion}`);
    const { world } = warehouse.get(data.targetRegion);
    if (data.targetRegion === elsewhere) { /* another substrate's room: this panel loads nothing */ }
    else if (sharesWorld(warehouse, data.sourceRegion, data.targetRegion)) panel.applyLoadedRegion({ region_id: data.targetRegion, world, sameWorld: true });
    else panel.applyLoadedRegion({ region_id: data.targetRegion, world, arrivedFrom: arrivedFromFor(warehouse, data) });
    gs.setCurrentRegion(data.targetRegion);
    hear(data);
}

/** The app's modules over the world `rules`; `mutate` changes its rooms first. */
function setUp(rules, { mutate = () => {}, loopMode = false } = {}) {
    warehouse = buildWarehouse(rules, '1', REGISTRY, { logger: { warn() {} } });
    mutate(warehouse);
    moves = [];
    answers = [];
    hear = () => {};
    elsewhere = null;
    const bus = {
        publish: (e, d) => { eventBus.registerPublisher(e, 'test'); eventBus.publish(e, d, 'test'); },
        subscribe: (e, cb) => { eventBus.subscribe(e, cb, 'test'); unsubs.push(() => eventBus.unsubscribe(e, cb, 'test')); return () => {}; },
    };
    bus.subscribe('loops:substrateActionCompleted', (d) => answers.push(d.completed));
    gs = createGameStateSingleton(bus);
    discoveryStateSingleton.eventBus = { publish: () => {} };
    const dispatcher = { publish: (name, data) => { if (name === 'user:regionMove') move(data); }, publishToNextModule: () => {} };
    loops = new LoopState();
    loops.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher,
        gameState: { getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(), clearPath: () => gs.clearPath() } });
    substrateRegistry.clear();
    substrateRegistry.register({ id: 'maze', label: 'Maze', panelComponentType: 'mazeRoomPanel', loadRegionEvent: 'maze:loadRegion',
        captureShape: 'fine', loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true, customQueues: false } });
    centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (warehouse.has(r) ? { substrate: 'maze', manaEnabled: loopMode } : null));
    MazeRoomUI.moduleApis = { dispatcher };
    panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    gs.setStartRegions([loopMode ? BEFORE : 'Menu']);
    if (loopMode) {
        gs.setLoopModeActive(true);
        panel._isLoopModeActive = true;
    }
}
const enter = (sourceRegion, targetRegion, exitName) => { move({ sourceRegion, targetRegion, exitName }); moves.length = 0; };
const cell = () => ({ ...panel.state.player_pos });
const onExit = () => getExitAt(panel.world, cell().x, cell().y)?.targetRegion;

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    centralRegistry.publicFunctions.clear();
    unsubs = [];
    eventBus.registerPublisher('loops:substrateActionCompleted', 'mazeRoom');
    vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
    vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
    vi.spyOn(stateManagerProxySingleton, 'pingWorker').mockReturnValue(new Promise(() => {}));
});
afterEach(() => { for (const u of unsubs) u(); panel.destroy(); MazeRoomUI.moduleApis = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });

/** ROOM's exit back with no way off it but an exit to somewhere else. */
const boxedIn = (w) => {
    const { world } = w.get(ROOM);
    const { x, y } = [...world.exits.values()].find((e) => e.targetRegion === BEFORE);
    const beside = [[0, -1], [0, 1], [1, 0], [-1, 0]].map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
        .filter((c) => c.x >= 0 && c.y >= 0 && c.x < world.width && c.y < world.height);
    const free = beside.find((c) => world.tiles[c.y * world.width + c.x] !== TILE_WALL);
    for (const c of beside) if (c !== free) setTile(world, c.x, c.y, TILE_WALL);
    world.exits.set('aside', { exit_id: 'aside', exitName: 'aside', targetRegion: 'region_1_1', side: 'N', ...free });
};

describe('the Loops queue, in a generated maze walked straight back', () => {
    /** The player came into ROOM; the queue's action is the way back. */
    function begin(opts = {}) {
        setUp(RULES, { loopMode: true, ...opts, mutate: (w) => { for (const id of w.keys()) if (w.get(id).world) w.get(id).world.manaEnabled = true; opts.mutate?.(w); } });
        gs.setCurrentRegion(BEFORE);
        enter(BEFORE, ROOM, 'exit_1');
        gs.updatePath(ROOM, 'exit_1', BEFORE);
        gs.updatePath(BEFORE, BEFORE, ROOM);
        expect(onExit()).toBe(BEFORE);
        loops.currentActionIndex = 1;
        loops.currentAction = loops.getActionQueue()[1];
        expect(loops.currentAction).toMatchObject({ type: 'regionMove', sourceRegion: ROOM });
        loops.isProcessing = true;
        gs.currentMana = 1000;
        loops._beginDelegatedAction();
        expect([!!panel._loopsDrivenAction, moves]).toEqual([!opts.stuck, []]);
        return { entries: panel._mazeQueue.snapshot().entries.map((e) => `${e.actionType} ${e.actionId ?? ''}`.trim()), step: stepPrice({ world: panel.world, region: panel.currentRegionId }) };
    }

    it('the queue shows two moves; it goes out once and is answered; both steps are paid in the room left', () => {
        const { entries, step } = begin();
        expect(entries).toHaveLength(2);
        const paid = [];
        const deduct = gs.deductMana.bind(gs);
        gs.deductMana = (amount) => { paid.push([panel.currentRegionId, amount]); return deduct(amount); };
        vi.advanceTimersByTime(3000);
        expect([moves, answers]).toEqual([[`${ROOM}>${BEFORE}`], [true]]);
        expect(step).toBeGreaterThan(0);
        // the step off the exit and the step back onto it, and nothing in the next room
        expect(paid).toEqual([[ROOM, step], [ROOM, step]]);
    });

    it('its recording holds the step off and the exit; played back, it is out by the same exit, once', () => {
        const { entries } = begin();
        elsewhere = BEFORE;
        vi.advanceTimersByTime(3000);
        expect(moves).toEqual([`${ROOM}>${BEFORE}`]);
        const { actions, departureExitId } = panel._lastVisitRecording;
        expect(actions.map((a) => `${a.actionType} ${a.actionId}`)).toEqual(entries);
        expect(departureExitId).toBeTruthy();
        enter(BEFORE, ROOM, 'exit_1');
        const [done, stopped] = [vi.fn(), vi.fn()];
        expect(panel._replaySavedActions(structuredClone(actions), { departureExitId, onComplete: done, onStopped: stopped })).toBe(true);
        vi.advanceTimersByTime(5000);
        expect([moves, done.mock.calls.length, stopped.mock.calls.length]).toEqual([[`${ROOM}>${BEFORE}`], 0, 0]);
    });

    it('no way off the exit: the queue shows no step, is answered "not done" once, and the player stays', () => {
        const at = () => [panel.currentRegionId, cell()];
        const { entries } = begin({ mutate: boxedIn, stuck: true });
        const stood = at();
        vi.advanceTimersByTime(3000);
        expect([entries, moves, answers, at()]).toEqual([[], [], [false], stood]);
        expect(gs.currentMana).toBe(1000);
    });

    it('a moving hazard on the way off: the queue waits a turn first, is not hit, and goes out', () => {
        const { entries } = begin({ mutate: (w) => {
            const { world } = w.get(ROOM);
            const exit = [...world.exits.values()].find((e) => e.targetRegion === BEFORE);
            // one way off is left, and a hazard comes there as the player would
            const beside = [[0, -1], [0, 1], [1, 0], [-1, 0]].map(([dx, dy]) => ({ x: exit.x + dx, y: exit.y + dy }))
                .filter((c) => c.x >= 0 && c.y >= 0 && c.x < world.width && c.y < world.height);
            const free = beside.find((c) => world.tiles[c.y * world.width + c.x] !== TILE_WALL);
            for (const c of beside) if (c !== free) setTile(world, c.x, c.y, TILE_WALL);
            const from = { x: 2 * free.x - exit.x, y: 2 * free.y - exit.y };
            world.hazards = [{ shape: 'linear', tiles: [from, free], cycleLength: 2, phase: 0 }];
        } });
        expect(entries[0]).toMatch(/^wait/);
        expect(entries).toHaveLength(3);
        vi.advanceTimersByTime(4000);
        expect([moves, answers]).toEqual([[`${ROOM}>${BEFORE}`], [true]]);
        expect(panel.message).not.toMatch(/Hazard/);
    });
});

describe('outside Loop mode', () => {
    it('no way off the exit: the Bot stops with the sentence, and the player stays in the room', async () => {
        setUp(RULES, { mutate: boxedIn });
        gs.setCurrentRegion(BEFORE);
        enter(BEFORE, ROOM, 'exit_1');
        const regions = new Map(Object.entries(RULES.regions['1']));
        const bot = new PlaybackBotUI({
            getSphereData: () => [],
            getStaticData: () => ({ regions }),
            getCurrentRegion: () => gs.getCurrentRegion(),
            getActiveController: () => panel.getPlaybackController(),
            pathFinder: { findPathWithExits: () => null },
        });
        bot.onRegionMove({ targetRegion: ROOM });
        const failed = (d) => bot.onWalkFailed(d);
        eventBus.registerPublisher('playback:walkFailed', 'mazeRoom');
        eventBus.subscribe('playback:walkFailed', failed, 'test');
        unsubs.push(() => eventBus.unsubscribe('playback:walkFailed', failed, 'test'));
        const stood = cell();
        const { name } = regions.get(ROOM).exits[0];
        bot.sendByClick({ kind: 'exit', name, regionName: ROOM });
        await vi.advanceTimersByTimeAsync(3000);
        expect(bot.getStatusText()).toBe(`error: ${ROOM}: the bot cannot walk to exit "${name}" — the player stands on that exit and can't step off it and on again.`);
        expect([moves, panel.currentRegionId, cell()]).toEqual([[], ROOM, stood]);
    });

    it('no way off the exit: Explore halts as at any place it cannot reach', () => {
        setUp(RULES, { mutate: boxedIn });
        gs.setCurrentRegion(BEFORE);
        enter(BEFORE, ROOM, 'exit_1');
        vi.spyOn(panel, '_resolveButtonExploreTarget').mockReturnValue({ ...cell() });
        panel._onExploreButtonClick();
        vi.advanceTimersByTime(3000);
        expect([panel._directExploreActive, panel.message, moves]).toEqual([false, 'Explore halted: visualizer stuck (unreachable target).', []]);
    });

    it('a click on the exit the player stands on, walked by the Playback Bot: a step off, a step on, out once', async () => {
        setUp(RULES);
        gs.setCurrentRegion(BEFORE);
        enter(BEFORE, ROOM, 'exit_1');
        const regions = new Map(Object.entries(RULES.regions['1']));
        const bot = new PlaybackBotUI({
            getSphereData: () => [],
            getStaticData: () => ({ regions }),
            getCurrentRegion: () => gs.getCurrentRegion(),
            getActiveController: () => panel.getPlaybackController(),
            pathFinder: { findPathWithExits: () => null },
        });
        hear = (data) => bot.onRegionMove(data);
        bot.onRegionMove({ targetRegion: ROOM });
        const from = cell();
        const { name } = regions.get(ROOM).exits[0];
        expect(bot.sendByClick({ kind: 'exit', name, regionName: ROOM })).toEqual({ ok: true });
        const seen = [];
        for (let i = 0; i < 200 && !moves.length; i++) {
            await vi.advanceTimersByTimeAsync(25);
            if (!moves.length && (cell().x !== from.x || cell().y !== from.y)) seen.push(1);
        }
        expect(seen.length).toBeGreaterThan(0);
        expect(moves).toEqual([`${ROOM}>${BEFORE}`]);
        await vi.advanceTimersByTimeAsync(3000);
        expect([moves.length, bot.getStatusText()?.startsWith('error') ?? false]).toEqual([1, false]);
    });

    it('by hand: standing on the exit does nothing, and a step off and on goes out, as before', () => {
        setUp(RULES);
        gs.setCurrentRegion(BEFORE);
        enter(BEFORE, ROOM, 'exit_1');
        const at = cell();
        const key = (k) => panel._handleKeydown({ key: `Arrow${k}`, shiftKey: false, preventDefault: () => {} });
        const back = { Up: 'Down', Down: 'Up', Left: 'Right', Right: 'Left' };
        const off = Object.keys(back).find((k) => { key(k); return cell().x !== at.x || cell().y !== at.y; });
        expect(moves).toEqual([]);
        key(back[off]);
        expect(moves).toEqual([`${ROOM}>${BEFORE}`]);
    });

    it('a shared level where the only way off crosses into the other region: it goes, comes back and is out, and the app is told what it is told by hand', () => {
        const told = [];
        const run = (walk) => {
            setUp(crossGateRules(), { mutate: (w) => {
                const { world } = w.get('B');
                for (const [x, y] of [[5, LANE.exit - 1], [5, LANE.exit + 1], [6, LANE.exit]]) setTile(world, x, y, TILE_WALL);
            } });
            gs.setCurrentRegion('Out');
            enter('Out', 'B', 'Out -> B');
            expect([cell(), onExit()]).toEqual([{ x: 5, y: LANE.exit }, 'Out']);
            const heard = [];
            hear = (data) => heard.push([data, gs.getCurrentRegion(), panel.currentRegionId, panel._visualizer.regionId]);
            walk();
            told.push(heard);
        };
        run(() => { for (const k of ['Left', 'Right']) panel._handleKeydown({ key: `Arrow${k}`, shiftKey: false, preventDefault: () => {} }); });
        panel.destroy();
        run(() => { panel._visualizer.walkToTile(cell()); for (let i = 0; i < 4; i++) panel._visualizer.step(); });
        expect(moves).toEqual(['B>A', 'A>B', 'B>Out']);
        expect(told[1].map((t) => t.slice(1))).toEqual([['A', 'A', 'A'], ['B', 'B', 'B'], ['Out', 'Out', 'Out']]);
        expect(told[1]).toEqual(told[0]);
    });
});
