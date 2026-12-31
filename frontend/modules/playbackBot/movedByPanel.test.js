/**
 * The player is moved by a click in a panel while the Playback Bot plays in Loop mode (⚖ the maintainer 2026-12-22, f53204c9):
 * a room the queue did not want begins ONE new loop, in the bot's plan or not. And what the Loops gate says of a click while
 * the queue itself plays the room.
 *
 * Real: LoopState and its gate, the runner, the gameState module, the maze panel with its walker and its replay, on the app's
 * event bus. The other games' entries are real, their controllers accept a walk and wait. A panel's click is its
 * `user:regionMove`, as that panel sends it. The plan is Menu > A > B > D; the click comes in B.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import * as gameStateModule from '../gameState/index.js';
import { getGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { LoopState } from '../loops/loopState.js';
import { dialogs } from '../loops/askNewLoop.js';
import { blockKeyOf } from '../loops/blockIdentity.js';
import { makeStubStateManager } from '../loops/testHarness.js';
import { MazeRoomUI } from '../mazeRoom/mazeRoomUI.js';
import { substrateRegistryEntry as mazeEntry } from '../mazeRoom/mazeRoomLibrary.js';
import { _testOnly_resetModuleState } from '../mazeRoom/index.js';
import { moveEntry } from '../mazeRoom/mazeKeys.js';
import { createWorld } from '../mazeRoom/mazeRoomEngine.js';
import { substrateRegistryEntry as jtaEntry } from '../jtaSubstrateWrapper/jtaSubstrateWrapperLibrary.js';
import { substrateRegistryEntry as textAdventureEntry } from '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { substrateRegistryEntry as seedlingEntry } from '../flashPanel/flashSeedlingLibrary.js';
import { MOVE_SOURCE_EXIT } from '../menuPanel/menuPanelEngine.js';
import { pathSourceFor, runClickActions } from '../regionView/clickActions.js';
import { planSourceFor } from '../actionNodes/nodeClickAction.js';
import { LoopModeRunner } from './loopModeRunner.js';

const GAMES = { maze: mazeEntry, seedling: seedlingEntry, text_adventure: textAdventureEntry, jta: jtaEntry };
const EXITS = { Menu: ['A'], A: ['B', 'C', 'Menu'], B: ['D', 'A', 'C'], C: ['A'], D: ['B'] };
const SPOTS = [[8, 2], [1, 4], [4, 0]];
const room = (r) => createWorld(9, 5, { entrance: { x: 1, y: 2 }, manaEnabled: true,
    exits: EXITS[r].map((to, i) => ({ exit_id: `to ${to}`, x: SPOTS[i][0], y: SPOTS[i][1], side: 'E', exitName: `to ${to}`, targetRegion: to })) });
const REGIONS_PANEL = 'regionBlockBuilder';
const PLAN = [['Menu', 'A'], ['A', 'B'], ['B', 'D']]
    .map(([from, to]) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `to ${to}`, instanceNumber: 1 }));

let gs, ls, p, worlds, receive, offs, runner, statuses, newLoops, refusals, pauses, substratePlan;
const bus = {
    publish: (event, data) => { eventBus.registerPublisher(event, 'test'); eventBus.publish(event, data, 'test'); },
    subscribe: (event, handler) => { eventBus.subscribe(event, handler, 'test'); offs.push([event, handler]); return () => bus.unsubscribe(event, handler); },
    unsubscribe: (event, handler) => eventBus.unsubscribe(event, handler, 'test'),
};
const publicFunction = (module, name, fn) => { centralRegistry.publicFunctions.get(module)?.delete(name); centralRegistry.registerPublicFunction(module, name, fn); };

/** One `user:regionMove`, as the app plays it: the gate, the room, the region. */
function move(data) {
    const verdict = ls.evaluateActionGate({ kind: 'move', regionName: data.sourceRegion, data });
    if (!verdict.allowed) { refusals.push(verdict.reason); return; }
    const world = worlds[data.targetRegion];
    if (world) p.applyLoadedRegion({ region_id: data.targetRegion, world, arrivedFrom: null });
    receive['user:regionMove'](data);
}
const click = (to, source = REGIONS_PANEL) => move({ sourceRegion: gs.getCurrentRegion(), targetRegion: to, exitName: `to ${to}`, source });
/** The game's own way out: no source, and not marked as the queue's. */
const door = (to) => click(to, null);
const run = (ms) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (f) => setTimeout(() => f(Date.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
});
function endWorld() {
    runner.stop();
    ls.stopProcessing();
    ls.stopTimeDrain();
    p.destroy();
    for (const [event, handler] of offs) eventBus.unsubscribe(event, handler, 'test');
}
afterEach(() => {
    endWorld();
    MazeRoomUI.moduleApis = undefined;
    substrateRegistry.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

/** A world whose rooms are all `game` (`plain`: no game), the player at `start`, a runner that is not started. */
async function world(game, start = 'Menu') {
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    [offs, receive, statuses, refusals, pauses, newLoops, substratePlan] = [[], {}, [], [], [], 0, null];
    substrateRegistry.clear();
    const waits = { walkTo() {}, stop() {}, instant() {} };
    for (const [id, entry] of Object.entries(GAMES)) {
        substrateRegistry.register({ ...entry, id, settlePlayClock: undefined, getPlaybackController: () => (id === 'maze' ? p.getPlaybackController() : waits) });
    }
    const noop = () => {};
    await gameStateModule.register({ registerDispatcherReceiver: (_m, event, fn) => { receive[event] = fn; }, registerEventBusPublisher: noop,
        registerPublicFunction: noop, registerDispatcherSender: noop, registerSettingsSchema: noop, registerEventBusSubscriberIntent: noop });
    await gameStateModule.initialize('gameState', 0, { getEventBus: () => bus, getDispatcher: () => ({ publishToNextModule: noop }) });
    gs = getGameStateSingleton();
    worlds = game === 'maze' ? Object.fromEntries(['A', 'B', 'C', 'D'].map((r) => [r, room(r)])) : {};
    publicFunction('procgenPlayer', 'getRegionInfo', (r) => (r === 'Menu' || game === 'plain' ? null : { substrate: game, manaEnabled: true }));
    publicFunction('procgenPlayer', 'getResolvedStartRegion', () => start);
    publicFunction('procgenPlayer', 'getWarehouse', () => null); // asked at every exit; without it each question is an error line
    ls = new LoopState();
    const dispatcher = { publish: (event, data) => { if (event === 'user:regionMove') move(data); }, publishToNextModule: noop };
    MazeRoomUI.moduleApis = { dispatcher };
    ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), dispatcher, gameState: { getState: () => gs, getPath: () => gs.getPath(),
        getCurrentRegion: () => gs.getCurrentRegion(), getCurrentMana: () => gs.getCurrentMana(), getMaxMana: () => gs.getMaxMana(),
        refillMana: () => gs.refillMana(), getQueueEndRegion: () => gs.getLastRegionInPath(), clearPath: () => gs.clearPath() } });
    ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 1, getLocationCost: () => 1, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
    eventBus.registerPublisher('loops:substrateActionCompleted', 'mazeRoom');
    bus.subscribe('loopState:loopReset', () => { newLoops += 1; });
    bus.subscribe('loopState:queueLeftPlan', (d) => pauses.push(`${d.reason} ${d.actualRegion}`));
    gs.setStartRegions([start]);
    gs.setCurrentRegion(start);
    gs.isLoopModeActive = true;
    gs.maxMana = gs.currentMana = 1e6;
    p = new MazeRoomUI(null, {});
    p.render = noop;
    if (worlds[start]) p.applyLoadedRegion({ region_id: start, world: worlds[start], arrivedFrom: null });
    runner = new LoopModeRunner({
        getLoopState: () => ls, getGameState: () => gs, getStartRegion: () => start, nextTarget: () => ({ locationName: 'X', regionName: 'D' }),
        exitsOf: (r) => EXITS[r].map((to) => ({ name: `to ${to}`, to })), locationsOf: (r) => (r === 'D' ? ['X'] : []), isLocationCheckable: () => true,
        discovery: {}, isDiscoveryActive: () => false, isSubstrateRegion: (r) => r !== 'Menu' && game !== 'plain',
        subscribe: bus.subscribe, onStatus: (t) => statuses.push(t), onFinished: () => statuses.push('FINISHED'),
        queueBlocks: () => ls.queueBlocks().visits, blockKeyOf, substrateLoopPlanner: () => substratePlan,
    });
}
async function until(what, holds) {
    for (let i = 0; i < 4000 && !holds(); i += 1) await run(16);
    expect(!!holds(), what).toBe(true);
}
/** `who` ('bot', 'once' or 'hand') plays the plan, and the player is in B with its entry under way. */
async function playingB(game, who = 'bot', { b = null } = {}) {
    if (who === 'hand') {
        gs.setPath(PLAN);
        if (game !== 'plain') for (const r of ['A', 'B', 'D']) ls.setBlockMode(r, 1, 'bot');
        if (b) ls.setBlockMode('B', 1, b);
        ls.restartFromStart({ autoStart: true });
    } else runner.start({ once: who === 'once' });
    if (game !== 'maze' && game !== 'plain') {
        await until('the walk in A', () => ls._botExecutedAction?.sourceRegion === 'A');
        door('B');
    }
    await until('the player is in A', () => gs.getCurrentRegion() !== 'Menu');
    if (b) ls.setBlockMode('B', 1, b); // by hand, during the run
    await until('the queue is at B', () => gs.getCurrentRegion() === 'B'
        && (game === 'plain' || ls._delegatedAction || ls._botExecutedAction || ls._manualActionEntered));
    newLoops = 0;
    pauses.length = statuses.length = 0;
}
const left = () => statuses.filter((s) => s.includes('left the plan for')).map((s) => s.match(/^loop \d+ ended early \((.*?)\)/)[1]);

describe.each(['maze', 'seedling', 'text_adventure', 'jta'])('the Playback Bot walks a %s room', (game) => {
    beforeEach(() => world(game));

    it.each([['another room of the plan', 'A'], ['the menu, in the plan too', 'Menu'], ['a room outside the plan', 'C']])('a click to %s: one new loop, and the status says why', async (_what, to) => {
        await playingB(game);
        click(to);
        expect(pauses).toEqual([`botUnexpectedRegion ${to}`]);
        await until('the new loop is under way', () => newLoops > 0 && gs.getCurrentRegion() === 'A');
        await run(200);
        expect([newLoops, left(), runner.getLoopCount(), ls._offQueue !== null]).toEqual([1, [`left the plan for ${to}`], 2, false]);
    });

    it('a click to the room the queue wanted: it goes on in the same loop', async () => {
        await playingB(game);
        click('D');
        await run(200);
        expect([newLoops, left(), pauses, gs.getCurrentRegion()]).toEqual([0, [], [], 'D']);
    });

    it('a queue started by hand has no bot: no later entry fits, and the player plays on', async () => {
        await playingB(game, 'hand');
        click('A');
        await run(60000);
        expect([newLoops, pauses, gs.getCurrentRegion(), ls.getProcessingState()]).toEqual([0, ['botUnexpectedRegion A'], 'A', 'idle']);
    });
});

it.each(['seedling', 'text_adventure', 'jta'])('the %s walk itself ends in a wrong room of the plan: the same pause, and no new loop (it would repeat for ever)', async (game) => {
    await world(game);
    await playingB(game);
    door('A');
    await run(60000);
    expect([newLoops, pauses, left()]).toEqual([0, ['botUnexpectedRegion A'], []]);
});

it('plain rooms follow the rule too: a click to another room of the plan is one new loop', async () => {
    await world('plain');
    await playingB('plain');
    click('A');
    await run(50);
    expect([newLoops, pauses, ls.getProcessingState()]).toEqual([1, ['manualWrongRegion A'], 'running']);
});

describe('the bot in a maze', () => {
    beforeEach(() => world('maze'));

    it.each([['the Exits panel', 'regionsModule:exitClicked'], ['the Regions panel', REGIONS_PANEL], ['the Menu panel', MOVE_SOURCE_EXIT],
        ['the Region Graph', pathSourceFor('regionGraph')], ['the Region Map', pathSourceFor('regionMap')], ['an Action Nodes click', planSourceFor('actionNodes')]])('%s is a panel', async (_panel, source) => {
        await playingB('maze');
        click('A', source);
        await run(200);
        expect([newLoops, left()]).toEqual([1, ['left the plan for A']]);
    });

    it.each(['manual', 'record'])('a block set to %s by hand: a click to another room of the plan begins a new loop, and the block is a Bot block again', async (mode) => {
        await playingB('maze', 'bot', { b: mode });
        click('A');
        expect(pauses).toEqual(['manualWrongRegion A']);
        await run(200);
        expect([newLoops, left(), ls.getBlockMode('B', 1)]).toEqual([1, ['left the plan for A'], 'bot']);
    });

    it('Step: its one loop is over, and it stops', async () => {
        await playingB('maze', 'once');
        click('A');
        await run(60000);
        expect([newLoops, runner.isActive(), statuses.at(-2).slice(0, 16), statuses.at(-1)]).toEqual([0, false, 'stepped one loop', 'FINISHED']);
    });

    it.each([['Stop, then the click', true], ['the click, then Stop at once', false]])('%s: nothing begins again', async (_order, stopFirst) => {
        await playingB('maze');
        if (stopFirst) runner.stop();
        click('A');
        runner.stop();
        await run(60000);
        expect([newLoops, runner.isActive()]).toEqual([0, false]);
    });

    it('the game is won: the click ends the run, and no new loop starts', async () => {
        let won = false;
        substratePlan = { substrateId: 'maze', planLoop: () => (won ? { kind: 'done' } : { kind: 'check', reason: 'play', path: PLAN }) };
        await playingB('maze');
        won = true;
        click('A');
        await run(60000);
        expect([newLoops, runner.isActive(), statuses.at(-1)]).toEqual([0, false, 'FINISHED']);
    });

    const moved = { newRegion: 'A', oldRegion: 'B', source: REGIONS_PANEL };
    const paused = { actualRegion: 'A', expectedRegion: 'D', reason: 'botUnexpectedRegion' };
    /** The two events, told to the runner alone: Loops' own reaction is the rows above. */
    const tell = { move: (d = moved) => runnerHears('gameState:regionChanged', d), pause: (d = paused) => runnerHears('loopState:queueLeftPlan', d) };
    let heard;
    const runnerHears = (event, data) => { for (const h of [...(heard.get(event) ?? [])]) h(data); };
    const alone = async () => {
        heard = new Map();
        runner._d.subscribe = (event, h) => { heard.set(event, new Set([...(heard.get(event) ?? []), h])); return () => heard.get(event).delete(h); };
        await playingB('maze');
        vi.spyOn(ls, 'restartFromStart').mockImplementation(() => { newLoops += 1; });
    };

    it.each([['the pause first', ['pause', 'move']], ['the move first', ['move', 'pause']]])('%s: one new loop, though both come twice', async (_order, order) => {
        await alone();
        for (const which of [...order, ...order]) tell[which]();
        await run(500);
        expect(newLoops).toBe(1);
    });

    it.each([['the pause alone', 'pause', 'move'], ['the move alone', 'move', 'pause']])('%s begins none, and is not kept for a later one', async (_what, first, later) => {
        await alone();
        tell[first]();
        await run(500);
        tell[later]();
        await run(500);
        expect(newLoops).toBe(0);
    });

    it('the two name different rooms: none', async () => {
        await alone();
        tell.move({ ...moved, newRegion: 'D' });
        tell.pause();
        await run(500);
        expect(newLoops).toBe(0);
    });
});

describe('a map\'s route click while the Playback Bot plays (⚖ the maintainer 2026-12-27, fc4584eb, 5f658445)', () => {
    const WAYS = { 'D>C': ['B', 'C'], 'Menu>C': ['A', 'C'], 'B>C': ['C'], 'B>D': ['A', 'C', 'D'] };
    let asked;
    const route = (from, to) => {
        const stateManager = { getStartRegions: () => ['Menu'], getStaticData: () => ({ regions: new Map() }), getLatestStateSnapshot: () => ({}) };
        return runClickActions('regionMap', 'region', { regionName: to }, { enabled: true, region: { 'path.route': { from } } }, {
            gameState: gs, stateManager, dispatcher: { publish: (_n, d) => move(d) },
            pathFinder: { stateManager, buildAccessibilityMap: () => ({}), findExitBetweenRegions: (_a, b) => `to ${b}`,
                findPath: (a, b) => (WAYS[`${a}>${b}`] ? { steps: [a, ...WAYS[`${a}>${b}`]], length: WAYS[`${a}>${b}`].length } : null) },
        });
    };
    beforeEach(async () => {
        await world('maze');
        asked = 0;
        publicFunction('loops', 'editFromMap', (edit) => ls.editFromMap(edit));
        publicFunction('loops', 'isPlayedByHand', () => ls.isPlayedByHand());
        publicFunction('loops', 'askNewLoop', (...args) => ls.askNewLoop(...args));
        vi.spyOn(dialogs, 'open').mockImplementation((_text, onAnswer) => { asked += 1; onAnswer(true); return { close() {} }; });
    });
    const planned = () => gs.getPath().filter((e) => e.type === 'regionMove').map((e) => e.destinationRegion).join(' ');

    it('"Extend the path from its end": nobody is moved, and the bot goes on in the same loop, up to a room of its plan entered again, which waits for the player', async () => {
        substratePlan = { substrateId: 'maze', planLoop: () => ({ kind: 'check', reason: 'play', path: PLAN }) };
        await playingB('maze');
        route('pathEnd', 'C');
        expect([gs.getCurrentRegion(), planned(), asked]).toEqual(['B', 'A B D B C', 0]);
        await until('the queue has gone the added way', () => ls.livePlayRegion() === 'B');
        expect([newLoops, pauses, runner.getLoopCount(), ls.getActionQueue().map((e) => !!e.completed)]).toEqual([0, [], 1, [true, true, true, true, false]]);
    });

    it.each([['plays the added rooms', () => door('C')], ['presses Restart', () => ls.restartFromStart({ autoStart: true })]])('the added room waits; the player %s: the bot begins its next loop', async (_what, act) => {
        substratePlan = { substrateId: 'maze', planLoop: () => ({ kind: 'check', reason: 'play', path: PLAN }) };
        await playingB('maze');
        route('pathEnd', 'C');
        await until('the added room waits', () => ls.livePlayRegion() === 'B');
        act();
        await until('the bot walks again', () => runner.getLoopCount() === 2 && gs.getCurrentRegion() === 'A');
        expect([newLoops, planned()]).toEqual([1, 'A B D']);
    });

    /**
     * Each room the player leaves: `room, mana paid there`; `waits`: the rooms that waited for the player. The maze charges its
     * steps itself, in a room with `manaEnabled`, which a room's data sets in the app and `createWorld` does not.
     */
    const watchRooms = () => {
        for (const w of Object.values(worlds)) w.manaEnabled = true;
        publicFunction('loops', 'getCostDataManager', () => ls.costDataManager);
        const seen = { left: [], waits: [] };
        let mana = gs.currentMana;
        bus.subscribe('gameState:regionChanged', (d) => { if (!d.fromReset) seen.left.push([d.oldRegion, mana - gs.currentMana]); mana = gs.currentMana; });
        bus.subscribe('loopState:manualEntered', (d) => seen.waits.push(d.regionName));
        return seen;
    };

    it('the added way leads into a room the bot has not planned: the way there is walked and paid, nothing waits, and the bot begins its next loop there', async () => {
        substratePlan = { substrateId: 'maze', planLoop: () => ({ kind: 'check', reason: 'play', path: PLAN.slice(0, 2) }) };
        runner.start({ once: false });
        await until('the bot walks in A', () => ls._delegatedAction?.sourceRegion === 'A');
        const seen = watchRooms();
        route('pathEnd', 'C');
        expect([gs.getCurrentRegion(), planned()]).toEqual(['A', 'A B C']);
        await until('the bot walks again', () => runner.getLoopCount() === 2 && ls._delegatedAction?.sourceRegion === 'A');
        expect([left(), seen.waits, planned(), asked]).toEqual([['left the plan for C'], [], 'A B', 0]);
        expect(seen.left.find(([r]) => r === 'B')[1]).toBeGreaterThan(0);
    });

    it('the added way leads through the start room again: a visit of its own, which waits as every added one; the player goes on and the bot begins its next loop', async () => {
        endWorld();
        await world('maze', 'A');
        substratePlan = { substrateId: 'maze', planLoop: () => ({ kind: 'check', reason: 'play', path: PLAN.slice(1, 2) }) };
        runner.start({ once: false });
        await until('the bot walks in A', () => ls._delegatedAction?.sourceRegion === 'A');
        const seen = watchRooms();
        route('pathEnd', 'D');
        expect([gs.getCurrentRegion(), planned()]).toEqual(['A', 'B A C D']);
        await until('the start room waits', () => ls.livePlayRegion() === 'A');
        expect([runner.getLoopCount(), left(), seen.waits, seen.left.map(([r]) => r), asked]).toEqual([1, [], ['A'], ['A', 'B'], 0]);
        door('C');
        await until('the bot begins its next loop', () => runner.getLoopCount() === 2);
        expect(left()).toEqual(['left the plan for C']);
    });

    it.each([['"Restart the path from the start"', 'start', null], ['a block set to Manual, "Extend the path from its end"', 'pathEnd', 'manual']])('%s: asked once, one new loop, and the bot plans anew', async (_what, from, b) => {
        await playingB('maze', 'bot', { b });
        route(from, 'C');
        expect([asked, newLoops, gs.getCurrentRegion()]).toEqual([1, 1, 'Menu']);
        await until('the bot walks again', () => gs.getCurrentRegion() === 'A');
        expect([newLoops, runner.getLoopCount(), planned()]).toEqual([1, 2, 'A B D']);
    });
});

describe('a Playback block in the Playback Bot\'s plan that nothing plays any more', () => {
    beforeEach(() => world('maze'));
    const NOTHING = { 'no recording': null, 'a recording that stopped at the room\'s side': { actions: [moveEntry('W', 3)], departureExitId: 'to D' } };
    for (const [what, recording] of Object.entries(NOTHING)) {
        beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
        const inB = async () => {
            vi.spyOn(ls, '_lookupBoundRecording').mockImplementation((r) => (r === 'B' ? recording : null));
            await playingB('maze', 'bot', { b: 'playback' });
            await run(2000);
            expect(ls.livePlayRegion()).toBe('B');
        };
        it(`${what}: the player leaves by the exit the Bot wants, and it goes on in the same loop`, async () => {
            await inB();
            door('D');
            await run(3000);
            expect([refusals, pauses, newLoops, gs.getCurrentRegion(), runner.getLoopCount(), statuses.at(-1)]).toEqual([[], [], 0, 'D', 1, expect.stringContaining('action 4 of 4')]);
        });
        it(`${what}: the player leaves for a room outside the plan, and the Bot begins one new loop`, async () => {
            await inB();
            door('C');
            await until('the new loop is under way', () => newLoops > 0 && gs.getCurrentRegion() === 'A');
            expect([refusals, pauses, newLoops, left()]).toEqual([[], ['manualWrongRegion C'], 1, ['left the plan for C']]);
        });
    }
});

describe('the Loops gate, a click while the queue plays the room by itself', () => {
    const says = (from) => ls.evaluateActionGate({ kind: 'move', regionName: from, data: { sourceRegion: from, targetRegion: 'x', exitName: 'to x', source: REGIONS_PANEL } }).reason;
    /** A recording of B: `steps` to the east, then its door to D. */
    const recorded = (steps) => vi.spyOn(ls, '_lookupBoundRecording')
        .mockImplementation((r) => (r === 'B' ? { actions: Array.from({ length: steps }, () => moveEntry('E')), departureExitId: 'to D' } : null));

    it('a replay: the queue is playing this room, and says so of a click in another one', async () => {
        await world('maze');
        recorded(6);
        await playingB('maze', 'hand', { b: 'playback' });
        expect([says('B'), says('A')]).toEqual(['playingRoom', 'playingOtherRoom']);
    });

    it("a replay that stopped at a wall: the room is the player's", async () => {
        await world('maze');
        recorded(6);
        worlds.B.tiles[2 * worlds.B.width + 4] = 1;
        await playingB('maze', 'hand', { b: 'playback' });
        expect(says('B')).toBe('playingRoom');
        await run(5000);
        expect([p.message, says('B'), gs.getCurrentRegion()]).toEqual([expect.stringContaining('Replay stopped'), 'parkedLivePlay', 'B']);
    });

    it("Playback without a recording: the room is the player's", async () => {
        await world('maze');
        await playingB('maze', 'hand', { b: 'playback' });
        expect([says('B'), says('A')]).toEqual(['parkedLivePlay', 'wrongRegion']);
    });

    it('Manual: the room is open, another one is the wrong region', async () => {
        await world('maze');
        await playingB('maze', 'hand', { b: 'manual' });
        expect([says('B'), says('A')]).toEqual(['parkedLivePlay', 'wrongRegion']);
    });

    it('a Bot block walks: the click is let through', async () => {
        await world('maze');
        await playingB('maze', 'hand');
        expect([says('B'), says('A')]).toEqual(['queueExecution', 'queueExecution']);
    });

    it("a text adventure's Playback runs the queue's own entries", async () => {
        await world('text_adventure');
        gs.setPath(PLAN);
        for (const r of ['A', 'B']) ls.setBlockMode(r, 1, 'playback');
        ls.restartFromStart({ autoStart: true });
        await until('the queue is at A', () => gs.getCurrentRegion() === 'A');
        await run(50);
        expect([says('A'), says('B')]).toEqual(['playingRoom', 'playingOtherRoom']);
    });

    it('a queue that was never started is not running', async () => {
        await world('maze');
        gs.setPath(PLAN);
        expect([says('A'), says('B')]).toEqual(['notStarted', 'notStarted']);
    });
});
