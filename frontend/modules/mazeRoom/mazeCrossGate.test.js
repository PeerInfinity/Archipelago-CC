/**
 * A crossing inside a shared level world that the loop-mode gate refuses changes NOTHING (⚖ the maintainer 2026-12-16,
 * "a refused move then changes nothing: not the player's place, the block, or the way they face").
 *
 * The gate here is the REAL one (`LoopState.evaluateActionGate`), asked twice as in the app: by the panel before the
 * step, and by the stand-in for procgenPlayer when `user:regionMove` is published. A panel that asks a different
 * question from the one it publishes shows up as a published move the second one refuses.
 */
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi } from 'vitest';
import { installRafShim, uninstallRafShim, makeStubStateManager } from '../loops/testHarness.js';
import { LoopState } from '../loops/loopState.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { MazeRoomUI, REPLAY_ENDED_IN_ROOM } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { createState, deserializeMazeWorld } from './mazeRoomEngine.js';
import { projectActions } from './mazeQueueExecutor.js';
import { CHEST_EVENT, ITEM_LOCATION, KEY, LANE, LATCH_EVENT, crossGatePayload, crossGateRules } from './crossGateWorld.testkit.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const MOVE_AB = { sourceRegion: 'A', targetRegion: 'B', exitName: 'A -> B' };
let panel, gs, loops, published, swallowed, opened, gateAsked;

/** `outShared`: the room behind B's exit is a shared level world itself, with no link back. */
function setUp({ mutate = null, outShared = false } = {}) {
    const bus = { subscribe: () => () => {}, unsubscribe: () => {}, publish: () => {} };
    _testOnly_resetGameStateSingleton();
    gs = createGameStateSingleton(bus);
    loops = new LoopState();
    loops.setDependencies({
        eventBus: bus,
        stateManager: makeStubStateManager(),
        dispatcher: { publish: () => {}, publishToNextModule: () => {} },
        gameState: {
            getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(),
            getCurrentMana: () => gs.getCurrentMana(), getMaxMana: () => gs.getMaxMana(), refillMana: () => gs.refillMana(),
        },
    });
    gs.setStartRegions(['A']);
    gs.setCurrentRegion('A');
    if (!substrateRegistry.get('maze')) {
        substrateRegistry.register({
            id: 'maze', label: 'Maze', panelComponentType: 'mazeRoomPanel', loadRegionEvent: 'maze:loadRegion',
            loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true },
        });
    }
    centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', () => ({ substrate: 'maze', label: 'Maze' }));
    gateAsked = [];
    // what loops/index.js registers, less its click feedback
    centralRegistry.registerPublicFunction('loops', 'gateSubstrateAction', (q) => {
        gateAsked.push(structuredClone(q));
        return loops.evaluateActionGate(q).allowed;
    });

    const payload = crossGatePayload();
    mutate?.(payload);
    const world = deserializeMazeWorld(payload);
    // a real world: what the step still does after the exit has loaded it must run, not crash
    const outPayload = structuredClone(crossGateRules().preset_sidecars[1].Out.playable_payload);
    if (outShared) {
        outPayload.shared_world = { key: 'out', regions: ['Out'], rows: ['....', '.AA.', '....'], entrances: { Out: { x: 2, y: 1 } }, links: {} };
    }
    const outWorld = deserializeMazeWorld(outPayload);
    centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => new Map([['A', { world }], ['B', { world }], ['Out', { world: outWorld }]]));
    panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    panel.world = world;
    panel.state = createState(world);
    panel.externalInventory = new Map();
    panel.currentRegionId = 'A';
    opened = [];
    panel._obstacleEvents = { collect: (names) => opened.push(...names) };
    published = [];
    swallowed = [];
    MazeRoomUI.moduleApis = {
        dispatcher: {
            publish: (event, data) => {
                if (event !== 'user:regionMove') { published.push({ event, data }); return; }
                // procgenPlayer's handler: the gate, then the load (the same world for A and B, else another one)
                if (!loops.evaluateActionGate({ kind: 'move', regionName: data.sourceRegion, data }).allowed) {
                    swallowed.push(data);
                    return;
                }
                published.push({ event, data });
                gs.setCurrentRegion(data.targetRegion);
                if (data.targetRegion === 'Out') panel.applyLoadedRegion({ region_id: 'Out', world: outWorld, arrivedFrom: { sourceRegion: 'B', exitName: 'B -> Out' } });
                else panel.applyLoadedRegion({ region_id: data.targetRegion, world, sameWorld: true });
            },
        },
    };
}

beforeEach(() => {
    _testOnly_resetModuleState();
    discoveryStateSingleton.eventBus = { publish: () => {} };
    setUp();
});
afterEach(() => {
    MazeRoomUI.moduleApis = undefined;
    centralRegistry.publicFunctions.get('loops')?.delete('gateSubstrateAction');
    centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo');
    centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse');
    vi.useRealTimers();
    vi.restoreAllMocks();
});

const key = (k) => panel._handleKeydown({ key: k, shiftKey: false, preventDefault: () => {} });
/** Stand at (4, y), facing S. */
const standAt = (y) => { panel.state.player_pos = { x: 4, y }; panel.state.facing = 'S'; };
const moves = () => published.filter((p) => p.event === 'user:regionMove').map((p) => p.data);
const park = () => vi.spyOn(loops, 'livePlayRegion').mockReturnValue('A');
const all = () => structuredClone({ state: panel.state, region: panel.currentRegionId, app: gs.getCurrentRegion(), mana: gs.getCurrentMana() });

describe('a hand-played crossing the loop-mode gate refuses', () => {
    for (const [what, y] of Object.entries(LANE).filter(([w]) => w !== 'door')) {
        it(`changes nothing (${what} on the far side)`, () => {
            gs.setLoopModeActive(true);
            standAt(y);
            const mana = vi.spyOn(gs, 'deductMana');
            const region = vi.spyOn(panel._visualizer, 'setRegion');
            const before = all();
            expect(before.state.facing).toBe('S');
            key('ArrowRight');
            expect(panel._queueRefusal).toBe('cross E → B gated: the loop-mode action gate refused it');
            expect(all()).toEqual(before);
            expect(published).toEqual([]);
            expect(swallowed).toEqual([]); // refused before the step, not after it
            expect(opened).toEqual([]);
            expect(mana).not.toHaveBeenCalled();
            expect(region).not.toHaveBeenCalled();
        });
    }

    it('the gate is asked the very move that is published afterwards', () => {
        gs.setLoopModeActive(true);
        park();
        standAt(LANE.block);
        key('ArrowRight');
        expect(gateAsked).toEqual([{ kind: 'move', regionName: 'A', data: MOVE_AB }]);
        expect(moves()).toEqual([MOVE_AB]);
    });

    it('back from B, the question names the way back', () => {
        gs.setLoopModeActive(true);
        vi.spyOn(loops, 'livePlayRegion').mockReturnValue('B');
        panel.currentRegionId = 'B';
        panel.state.player_pos = { x: 5, y: LANE.chest };
        key('ArrowLeft');
        expect(gateAsked.map((q) => q.data.exitName)).toEqual(['B -> A']);
        expect(panel.currentRegionId).toBe('A');
    });

    it('a step the LEVEL refuses is still a bump: the gate is not asked, and the player turns to the shut door', () => {
        gs.setLoopModeActive(true);
        standAt(LANE.door);
        key('ArrowRight');
        expect(gateAsked).toEqual([]);
        expect(panel._queueRefusal).toMatch(/^cross E → B blocked: .*door/);
        expect(panel.state.player_pos).toEqual({ x: 4, y: LANE.door });
        expect(panel.state.facing).toBe('E');
    });

    it('a crossing the atlas gives no name is let through, by the gate and by procgenPlayer', () => {
        setUp({ mutate: (p) => { p.shared_world.links = {}; } });
        gs.setLoopModeActive(true);
        standAt(LANE.chest);
        key('ArrowRight');
        expect(panel.currentRegionId).toBe('B');
        expect(moves()).toEqual([{ ...MOVE_AB, exitName: null }]);
    });
});

describe('a crossing the gate allows runs as before', () => {
    for (const [mode, arrange] of [['loop mode off', () => {}], ['parked on A', () => { gs.setLoopModeActive(true); park(); }]]) {
        it(`${mode}: the block is pushed, the player faces it, the move is published once`, () => {
            arrange();
            standAt(LANE.block);
            key('ArrowRight');
            expect(panel._queueRefusal).toBeNull();
            expect(panel.state.player_pos).toEqual({ x: 5, y: LANE.block });
            expect(panel.state.facing).toBe('E');
            expect(panel.state.blocks).toEqual([`6,${LANE.block}`]);
            expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['B', 'B']);
            expect(moves()).toEqual([MOVE_AB]);
            expect(swallowed).toEqual([]);
        });

        it(`${mode}: the chest, the latch and the item are told`, () => {
            for (const [y, want] of [[LANE.chest, CHEST_EVENT], [LANE.latch, LATCH_EVENT]]) {
                setUp();
                arrange();
                standAt(y);
                key('ArrowRight');
                expect(opened).toEqual([want]);
            }
            setUp();
            arrange();
            standAt(LANE.item);
            key('ArrowRight');
            // the check first and under the region arrived in, then the move: the order it always had
            expect(published.map((p) => p.event)).toEqual(['system:locationCheck', 'user:regionMove']);
            expect(published[0].data).toEqual({ locationName: ITEM_LOCATION, regionName: 'B' });
        });
    }

    it("the walker's crossing loads nothing: the open visit is the same one afterwards, and stays open", () => {
        panel._startVisitRecording({ region_id: 'A', world: panel.world });
        const visit = panel._visitRecording;
        panel._onVisualizerRegionCross({ sourceRegion: 'A', targetRegion: 'B' });
        expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['B', 'B']);
        expect(panel._visitRecording).toBe(visit);
        expect(panel._takeLastRecording()).toBeNull();
    });

    it('one step that crosses AND lands on an exit: the crossing is told first, then the exit', () => {
        standAt(LANE.exit);
        key('ArrowRight');
        expect(moves()).toEqual([MOVE_AB, { sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' }]);
        expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['Out', 'Out']);
    });

    for (const outShared of [false, true]) for (const named of [true, false]) {
        const unname = named ? null : (p) => { p.shared_world.links = {}; };
        const what = `${named ? 'a named' : 'an unnamed'} crossing onto an exit into a ${outShared ? 'shared level' : 'plain room'}`;

        it(`${what}: the player arrives and is not thrown back`, () => {
            setUp({ mutate: unname, outShared });
            standAt(LANE.exit);
            key('ArrowRight');
            expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['Out', 'Out']);
            expect(moves().at(-1)).toEqual({ sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' });
        });

        it(`${what}: the app is told of both moves, in order`, () => {
            setUp({ mutate: unname, outShared });
            standAt(LANE.exit);
            key('ArrowRight');
            expect(moves()).toEqual([{ ...MOVE_AB, exitName: named ? 'A -> B' : null }, { sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' }]);
        });
    }

    it('the same step parked on A: the crossing is taken, the exit behind it is not, and the player stays one step before it', () => {
        gs.setLoopModeActive(true);
        park();
        standAt(LANE.exit);
        const before = structuredClone(panel.state);
        key('ArrowRight');
        expect(moves()).toEqual([MOVE_AB]);
        expect(swallowed).toEqual([]); // refused before it is published
        expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['B', 'B']);
        expect(panel.state).toEqual(before);
    });
});

describe('replays', () => {
    const cross = (extra = {}) => ({ actionType: 'cross', actionId: 'E', substrate: 'maze',
        params: { boundary: `5,${LANE.block}`, sourceRegion: 'A', targetRegion: 'B', ...extra } });

    it('a crossing the loops queue drives (fromLoop) is allowed and published as such', () => {
        gs.setLoopModeActive(true);
        panel._loopsDrivenAction = { type: 'regionMove' };
        standAt(LANE.block);
        expect(panel._executeQueueAction(cross())).toBeNull();
        expect(gateAsked[0].data).toEqual({ ...MOVE_AB, fromLoop: true });
        expect(moves()).toEqual([{ ...MOVE_AB, fromLoop: true }]);
    });

    /** The picker's replay (a player's click), run to its end. */
    const pick = (actions) => {
        vi.spyOn(panel, '_lookupSavedQueueByRecordedAt').mockReturnValue({ actions });
        panel._replayBestPath('1');
    };

    it('a crossing the PICKER replays asks the gate: refused, the replay stops where the player stands', () => {
        vi.useFakeTimers();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        gs.setLoopModeActive(true);
        standAt(LANE.block);
        const before = all();
        pick([cross()]);
        vi.advanceTimersByTime(1000);
        expect(panel.message).toMatch(/^Replay stopped at action 0 .*gated/);
        expect(all()).toEqual(before);
    });

    for (const instant of [false, true]) {
        it(`a replay the loops module starts does not ask, and crosses its recorded exit${instant ? ' (Instant)' : ''}`, () => {
            vi.useFakeTimers();
            gs.setLoopModeActive(true);
            standAt(LANE.exit); // its crossing lands on B's exit
            panel._replaySavedActions([{ ...cross(), params: { ...cross().params, boundary: `5,${LANE.exit}` } }], { instant });
            vi.advanceTimersByTime(1000);
            expect(gateAsked).toEqual([]);
            // both are the queue's own: the app takes the crossing, so it knows the part the player is in
            expect(swallowed).toEqual([]);
            expect(moves()).toEqual([{ ...MOVE_AB, fromLoop: true }, { sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out', fromLoop: true }]);
        });
    }

    it('the same crossing without the queue is a player\'s step: it asks the gate and is not marked as the queue\'s', () => {
        standAt(LANE.block);
        key('ArrowRight');
        const told = moves();
        expect(told).toEqual([MOVE_AB]);
        expect(told[0]).not.toHaveProperty('fromLoop');
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        setUp();
        gs.setLoopModeActive(true);
        standAt(LANE.block);
        const before = all();
        key('ArrowRight');
        expect(gateAsked.length).toBe(1);
        expect(all()).toEqual(before);
    });

    /** Ways a loops replay ends with one crossing still in the queue. */
    const ENDS = {
        'an entry the engine refuses': () => { vi.advanceTimersByTime(250); },
        'a hand press': () => { key('ArrowUp'); },
        'a stop': () => { panel._stopReplay(); },
        'an error in the step': () => { vi.spyOn(panel, '_executeQueueAction').mockImplementationOnce(() => { throw new Error('boom'); }); vi.advanceTimersByTime(250); },
    };
    for (const [how, end] of Object.entries(ENDS)) {
        const kept = how === 'a stop'; // the driver alone: a region load, or the next replay
        it(`after ${how}, the entries left over ${kept ? 'ask the gate like any other' : 'are gone: the keys do not wait behind them'}`, () => {
            vi.useFakeTimers();
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            gs.setLoopModeActive(true);
            standAt(LANE.block);
            const bump = { actionType: 'cross', actionId: 'N', substrate: 'maze', params: { boundary: '4,0', sourceRegion: 'A', targetRegion: 'B' } };
            panel._replaySavedActions([bump, cross()], {});
            end();
            expect(panel._replayDriver).toBeNull();
            vi.clearAllMocks();
            const left = panel._mazeQueue.getEntries().find((e) => e.actionId === 'E');
            expect([!!left, panel._mazeQueue.isExhausted()]).toEqual([kept, !kept]);
            if (!kept) return;
            const before = all();
            expect(panel._executeQueueAction(left)).toMatch(/gated/);
            expect(all()).toEqual(before);
        });
    }

    it('an Instant replay that ran to its end leaves no entry exempt', () => {
        gs.setLoopModeActive(true);
        standAt(LANE.chest);
        expect(panel._replaySavedActions([{ ...cross(), params: { ...cross().params, boundary: `5,${LANE.chest}` } }], { instant: true })).toBe(true);
        const ran = panel._mazeQueue.getEntries();
        expect(ran.length).toBe(1);
        expect(ran.some((e) => panel._loopsReplayEntries.has(e))).toBe(false);
    });

    it('a new world ends it too', () => {
        vi.useFakeTimers();
        panel._replaySavedActions([cross()], {});
        const left = panel._mazeQueue.getEntries()[0];
        expect(panel._loopsReplayEntries.has(left)).toBe(true);
        panel.applyLoadedRegion({ region_id: 'A', world: deserializeMazeWorld(crossGatePayload()), arrivedFrom: null });
        expect(panel._loopsReplayEntries.has(left)).toBe(false);
    });

    it('during a loops replay, a hand press and a visualizer walk still ask', () => {
        vi.useFakeTimers();
        gs.setLoopModeActive(true);
        standAt(LANE.block);
        panel._replaySavedActions([{ actionType: 'wait', substrate: 'maze' }, cross()], {});
        expect(panel._crossGate()(MOVE_AB)).toBe('the loop-mode action gate refused it');
        // a hand press's own entry, while the replay is still going
        expect(panel._executeQueueAction({ actionType: 'move', actionId: 'E', substrate: 'maze' })).toMatch(/gated/);
        const v = panel._visualizer;
        v.setWorld(panel.world, 'A', { spawnAt: { x: 4, y: LANE.block } });
        v.walkToTile({ x: 5, y: LANE.block });
        v.step();
        expect(v.isStuck()).toBe(true);
    });

    it('a crossing recorded as refused stays refused when the gate would now allow it', () => {
        gs.setLoopModeActive(true);
        standAt(LANE.block);
        key('ArrowRight');
        const { entries, cursor } = panel._mazeQueue.snapshot();
        const recorded = projectActions(entries, 0, cursor);
        expect(recorded).toEqual([{ ...cross({ refused: true }), loops: 1 }]);
        gs.setLoopModeActive(false);
        const before = all();
        panel._replaySavedActions(recorded, { instant: true }); // and a replay the loops module starts refuses it too
        expect(all()).toEqual(before);
        expect(moves()).toEqual([]);
    });
});

describe('a crossing the gate refuses passes no turn', () => {
    const seen = () => structuredClone({ state: panel.state, phase: panel.world.hazards[0].phase, mana: gs.getCurrentMana() });
    beforeEach(() => {
        gs.setLoopModeActive(true);
        standAt(LANE.block); // (4, 1); the wall is at (4, 0)
        panel.world.hazards = [{ id: 'h', shape: 'linear', tiles: [{ x: 3, y: 2 }, { x: 3, y: 3 }, { x: 3, y: 4 }], cycleLength: 4, phase: 0 }];
        panel.world.manaEnabled = true;
    });
    const WAYS = {
        'a hand press': () => key('ArrowRight'),
        'the replay of a recorded refusal': () => panel._replaySavedActions([{ actionType: 'cross', actionId: 'E', substrate: 'maze',
            params: { boundary: `5,${LANE.block}`, sourceRegion: 'A', targetRegion: 'B', refused: true } }], { instant: true }),
        'a visualizer walk': () => {
            panel._visualizer.setWorld(panel.world, 'A', { spawnAt: { x: 4, y: LANE.block } });
            panel._visualizer.walkToTile({ x: 5, y: LANE.block });
            panel._visualizer.step();
            expect(panel._visualizer.isStuck()).toBe(true);
        },
    };
    for (const [how, act] of Object.entries(WAYS)) {
        it(`${how}: the hazard, the player, the turn and the mana stay`, () => {
            // a setWorld spawns the walker afresh, so compare from there
            if (how === 'a visualizer walk') panel.state = { ...panel.state, facing: createState(panel.world).facing };
            const before = seen();
            act();
            expect(seen()).toEqual(before);
        });
    }

    it('a bump into a wall does pass one: the hazard moves', () => {
        key('ArrowUp');
        expect(panel.state.player_pos).toEqual({ x: 4, y: LANE.block });
        expect(panel.world.hazards[0].phase).toBe(1);
    });
});

describe('an exit the loop-mode gate refuses changes nothing', () => {
    const EXIT = { x: 5, y: LANE.exit };
    const MOVE_OUT = { sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' };
    const CHECK = { locationName: ITEM_LOCATION, regionName: 'B' };
    /** What can be on the exit cell; the player comes from the east (6, 4), so every one of them is a plain move in B. */
    const ON_THE_EXIT = {
        nothing: () => {},
        'a block to push': (p) => { p.blocks = [{ ...EXIT }]; },
        'an obstacle the step opens': (p) => { p.obstacles.push({ ...EXIT, id: 'chest' }); },
        'a latch': (p) => { p.buttons = [{ ...EXIT, id: 'latch' }]; },
        'a check': (p) => { p.items = p.items.map((i) => ({ ...i, ...EXIT })); },
        'a mana tile': (p) => { p.manaTiles = [{ ...EXIT, amount: 5 }]; },
    };
    const everything = (p) => ['an obstacle the step opens', 'a check'].forEach((k) => ON_THE_EXIT[k](p));
    const parkOn = (region) => { gs.setLoopModeActive(true); vi.spyOn(loops, 'livePlayRegion').mockReturnValue(region); };
    const standInB = () => { panel.currentRegionId = 'B'; gs.setCurrentRegion('B'); panel._visualizer.setRegion?.('B'); panel.state.player_pos = { x: 6, y: LANE.exit }; panel.state.facing = 'S'; };
    const snap = () => structuredClone({ ...all(), phase: panel.world.hazards[0]?.phase, picked: panel._directWalkItems });
    const hazard = () => [{ id: 'h', shape: 'linear', tiles: [{ x: 1, y: 2 }, { x: 1, y: 3 }, { x: 1, y: 4 }], cycleLength: 4, phase: 0 }];

    for (const [what, put] of Object.entries(ON_THE_EXIT)) {
        it(`${what} on the exit cell: refused, then accepted`, () => {
            setUp({ mutate: put });
            panel.world.hazards = hazard();
            standInB();
            parkOn('A');
            const grant = vi.spyOn(panel, '_grantManaTile').mockReturnValue(true);
            const before = snap();
            expect(before.state.facing).toBe('S');
            key('ArrowLeft');
            expect(panel._queueRefusal).toBe('move W gated: the loop-mode action gate refused the exit to Out');
            expect(snap()).toEqual(before);
            expect([published, swallowed, opened]).toEqual([[], [], []]);
            expect(grant).not.toHaveBeenCalled();

            loops.livePlayRegion.mockReturnValue('B');
            key('ArrowLeft');
            expect(panel._queueRefusal).toBeNull();
            expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['Out', 'Out']);
            expect(moves()).toEqual([MOVE_OUT]);
            // the refused question and the accepted one are the very move that is published
            expect(gateAsked).toEqual([1, 2].map(() => ({ kind: 'move', regionName: 'B', data: MOVE_OUT })));
            const told = { opened: [...opened], checks: published.filter((m) => m.event === 'system:locationCheck').map((m) => m.data), grants: grant.mock.calls.length };
            expect(told).toEqual({
                opened: what === 'an obstacle the step opens' ? [CHEST_EVENT] : what === 'a latch' ? [LATCH_EVENT] : [],
                checks: what === 'a check' ? [CHECK] : [],
                grants: what === 'a mana tile' ? 1 : 0,
            });
        });
    }

    it('loop mode off: the gate is not asked, and everything comes in the order it always had', () => {
        setUp({ mutate: everything });
        const order = [];
        panel._obstacleEvents = { collect: (n) => { if (n.length) order.push('opening'); return n; } };
        const { publish } = MazeRoomUI.moduleApis.dispatcher;
        MazeRoomUI.moduleApis.dispatcher.publish = (e, d) => { order.push(d.targetRegion ?? 'check'); publish(e, d); };
        standAt(LANE.exit);
        key('ArrowRight');
        expect(order).toEqual(['opening', 'check', 'B', 'Out']);
        expect(gateAsked.map((q) => q.data.targetRegion)).toEqual(['B']); // the crossing's own question, as before
    });

    it('a crossing and an exit in one step, both accepted in loop mode: the crossing is told first, and it ends as with loop mode off', () => {
        const run = (loopMode) => {
            // a crossing without a name is let through while B is parked: the one way both are accepted at once
            setUp({ mutate: (p) => { everything(p); p.shared_world.links = {}; } });
            const order = [];
            panel._obstacleEvents = { collect: (n) => { if (n.length) order.push('opening'); return n; } };
            const { publish } = MazeRoomUI.moduleApis.dispatcher;
            MazeRoomUI.moduleApis.dispatcher.publish = (e, d) => { order.push(d.targetRegion ?? 'check'); publish(e, d); };
            if (loopMode) parkOn('B');
            standAt(LANE.exit);
            key('ArrowRight');
            return { order, end: all(), told: published.map((m) => JSON.stringify(m)).sort() };
        };
        const off = run(false), on = run(true);
        expect(off.order).toEqual(['opening', 'check', 'B', 'Out']);
        expect(on.order).toEqual(['B', 'opening', 'check', 'Out']);
        expect([on.end, on.told]).toEqual([off.end, off.told]);
    });

    it('crossing taken, exit refused: one question per press, nothing of the step told; the next press takes the exit', () => {
        setUp({ mutate: everything });
        panel.world.hazards = hazard();
        parkOn('A');
        standAt(LANE.exit);
        const { region: _r, app: _a, ...before } = snap();
        key('ArrowRight');
        const { region, app, ...after } = snap();
        expect([region, app]).toEqual(['B', 'B']);
        expect(after).toEqual(before);
        expect(gateAsked.map((q) => q.data.targetRegion)).toEqual(['B', 'Out']);
        expect([moves(), swallowed, opened]).toEqual([[MOVE_AB], [], []]);
        expect(published.length).toBe(1); // no check
        expect(panel._visualizer._regionId).toBe('B');

        key('ArrowRight'); // B is not parked yet: refused again, no second crossing
        expect(snap()).toEqual({ ...before, region: 'B', app: 'B' });
        expect(moves()).toEqual([MOVE_AB]);

        loops.livePlayRegion.mockReturnValue('B');
        key('ArrowRight');
        expect(moves()).toEqual([MOVE_AB, MOVE_OUT]);
        expect(opened).toEqual([CHEST_EVENT]);
        expect(panel.currentRegionId).toBe('Out');
    });

    it('telling the crossing loads another world: the rest of the step is dropped', () => {
        setUp({ mutate: everything });
        parkOn('A');
        standAt(LANE.exit);
        const fresh = deserializeMazeWorld(crossGatePayload());
        const { publish } = MazeRoomUI.moduleApis.dispatcher;
        MazeRoomUI.moduleApis.dispatcher.publish = (e, d) => {
            publish(e, d);
            if (d.targetRegion === 'B') panel.applyLoadedRegion({ region_id: 'A', world: fresh, arrivedFrom: null });
        };
        key('ArrowRight');
        expect(panel.world).toBe(fresh);
        expect(panel.state.player_pos).toEqual({ x: 1, y: 1 });
        expect([opened, moves()]).toEqual([[], [MOVE_AB]]);
        expect(gateAsked.map((q) => q.data.targetRegion)).toEqual(['B']);
    });

    describe('the recording', () => {
        const recorded = () => { const { entries, cursor } = panel._mazeQueue.snapshot(); return projectActions(entries, 0, cursor); };

        it('is closed when the exit is taken, not when it is refused', () => {
            standInB();
            parkOn('A');
            const closed = vi.spyOn(panel, '_finalizeVisitOnExit');
            key('ArrowLeft');
            expect(closed).not.toHaveBeenCalled();
            loops.livePlayRegion.mockReturnValue('B');
            key('ArrowLeft');
            expect(closed.mock.calls).toEqual([['B -> Out']]);
        });

        it('a refused exit is recorded as refused, and stays refused in a replay whatever the gate says then', () => {
            standInB();
            parkOn('A');
            key('ArrowLeft');
            const acts = recorded();
            expect(acts).toEqual([{ actionType: 'move', actionId: 'W', substrate: 'maze', loops: 1, params: { exitRefused: true } }]);
            gs.setLoopModeActive(false);
            const before = all();
            panel._replaySavedActions(acts, { instant: true });
            expect(all()).toEqual(before);
            expect(published).toEqual([]);
        });

        for (const loopsReplay of [true, false]) {
            it(`crossing taken, exit refused: ${loopsReplay ? 'a loops replay' : 'the picker'} crosses and does not step`, () => {
                setUp({ mutate: everything });
                parkOn('A');
                standAt(LANE.exit);
                key('ArrowRight');
                const acts = recorded();
                expect(acts).toEqual([{ actionType: 'cross', actionId: 'E', substrate: 'maze', loops: 1,
                    params: { boundary: `5,${LANE.exit}`, sourceRegion: 'A', targetRegion: 'B', exitRefused: true } }]);

                vi.restoreAllMocks();
                setUp({ mutate: everything });
                standAt(LANE.exit);
                const before = structuredClone(panel.state);
                if (loopsReplay) panel._replaySavedActions(acts, { instant: true });
                else {
                    vi.useFakeTimers();
                    vi.spyOn(panel, '_lookupSavedQueueByRecordedAt').mockReturnValue({ actions: acts });
                    panel._replayBestPath('1');
                    vi.advanceTimersByTime(1000);
                }
                expect(panel.state).toEqual(before);
                expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['B', 'B']);
                expect([moves(), opened]).toEqual([[loopsReplay ? { ...MOVE_AB, fromLoop: true } : MOVE_AB], []]);
                if (loopsReplay) expect(panel.message).toBe(REPLAY_ENDED_IN_ROOM);
                else expect(panel.message ?? '').not.toMatch(/Replay stopped/);
            });
        }
    });

    describe('a visualizer walk', () => {
        const walkFrom = (x, region, plan) => {
            const v = panel._visualizer;
            v.setWorld(panel.world, region, { spawnAt: { x, y: LANE.exit } });
            panel.currentRegionId = region;
            gs.setCurrentRegion(region);
            Object.assign(v, { _externallyControlled: true, _plan: plan, _target: { ...EXIT }, _planIdx: 0 });
            return v;
        };

        it('an exit the gate refuses does not move the walker; it stops, says why, and waits for no load', () => {
            setUp({ mutate: everything });
            parkOn('A');
            const v = walkFrom(6, 'B', ['W']);
            const before = structuredClone(v._state);
            v.step();
            expect(v._state).toEqual(before);
            expect([v.isStuck(), v._awaitingRegionLoad]).toEqual([true, false]);
            expect(v.getState().log.at(-1)).toMatchObject({ type: 'blocked', reason: 'gated', description: expect.stringMatching(/into Out — the loop-mode action gate refused the exit/) });
            expect([published, swallowed, opened]).toEqual([[], [], []]);
        });

        it('a crossing onto a refused exit: the walk is in B, one step before the exit', () => {
            setUp({ mutate: everything });
            parkOn('A');
            const v = walkFrom(4, 'A', ['E']);
            const before = structuredClone(v._state);
            v.step();
            expect(v._state).toEqual(before);
            expect([v._regionId, panel.currentRegionId, v.isStuck()]).toEqual(['B', 'B', true]);
            expect([moves(), published.length, swallowed, opened]).toEqual([[MOVE_AB], 1, [], []]);
        });

        it('an exit the gate allows is taken, after its check', () => {
            setUp({ mutate: everything });
            parkOn('B');
            walkFrom(6, 'B', ['W']).step();
            expect(published.map((m) => m.event)).toEqual(['system:locationCheck', 'user:regionMove']);
            expect([moves(), panel.currentRegionId]).toEqual([[MOVE_OUT], 'Out']);
        });

        it('standing on the exit already: a refused one stops the walk where it stands, an allowed one is taken by a step off and on', () => {
            parkOn('A');
            const v = walkFrom(5, 'B', []);
            v.walkToTile({ ...EXIT });
            expect([v.isStuck(), v._awaitingRegionLoad, published]).toEqual([true, false, []]);
            loops.livePlayRegion.mockReturnValue('B');
            v.walkToTile({ ...EXIT });
            expect(moves()).toEqual([]);
            v.step();
            v.step();
            expect(moves()).toEqual([MOVE_OUT]);
        });

        it('a Bot block whose action is the check on the exit cell: the check counts, the exit is not taken, the walker waits for no load', () => {
            setUp({ mutate: everything });
            parkOn('A');
            panel._loopsDrivenAction = { type: 'locationCheck', locationName: ITEM_LOCATION };
            const v = walkFrom(6, 'B', ['W']);
            v.step();
            expect(published.map((m) => [m.event, m.data.locationName])).toEqual([['system:locationCheck', ITEM_LOCATION]]);
            expect(panel._loopsDrivenAction).toBeNull();
            expect([v._state.player_pos, v.isStuck(), v._awaitingRegionLoad, swallowed]).toEqual([EXIT, true, false, []]);
            expect(v.getState().log.some((l) => l.reason === 'gated')).toBe(true);
            // the queue's next action is the exit: a step off it and one back on
            panel._loopsDrivenAction = { type: 'regionMove' };
            v.walkToTile({ ...EXIT });
            expect(moves()).toEqual([]);
            v.step();
            v.step();
            expect(moves()).toEqual([{ ...MOVE_OUT, fromLoop: true }]);
        });

        for (const [who, start] of [
            ['Explore', () => { vi.spyOn(panel, '_resolveExploreTarget').mockReturnValue({ ...EXIT }); panel._onExploreButtonClick(); }],
            ['the bot panel', () => { panel._handleWalkToCommand({ kind: 'exit', name: 'B -> Out' }); }],
        ]) {
            it(`${who} asks for a refused exit once and stops: nothing asks again by itself`, () => {
                vi.useFakeTimers();
                parkOn('A');
                const v = walkFrom(6, 'B', []);
                const failed = vi.spyOn(eventBus, 'publish').mockImplementation(() => {});
                start();
                for (let i = 0; i < 40; i++) { vi.advanceTimersByTime(1000); v.step(); panel._onVisualizerChange(); }
                expect(gateAsked.map((q) => q.data.targetRegion)).toEqual(['Out']);
                expect([v.isStuck(), panel._directExploreActive, moves()]).toEqual([true, false, []]);
                expect(v._state.player_pos).toEqual({ x: 6, y: LANE.exit });
                expect(failed.mock.calls.filter(([e]) => e === 'playback:walkFailed').length).toBe(who === 'Explore' ? 0 : 1);
            });
        }

        it('a walk the gate stopped does not spoil the next one', () => {
            parkOn('A');
            const v = walkFrom(6, 'B', ['W']);
            v.step();
            expect(v.isStuck()).toBe(true);
            loops.livePlayRegion.mockReturnValue('B');
            v.walkToTile({ ...EXIT });
            expect(v.isStuck()).toBe(false);
            v.step();
            expect([moves(), panel.currentRegionId]).toEqual([[MOVE_OUT], 'Out']);
        });

        it('a walk the loop queue drives is never refused', () => {
            parkOn('A');
            panel._loopsDrivenAction = { type: 'regionMove' };
            walkFrom(6, 'B', ['W']).step();
            expect(moves()).toEqual([{ ...MOVE_OUT, fromLoop: true }]);
        });
    });
});

describe('a visualizer walk (the bot, Explore, Play)', () => {
    function walk() {
        const v = panel._visualizer;
        v.setWorld(panel.world, 'A', { spawnAt: { x: 4, y: LANE.block } });
        v._externallyControlled = true;
        v._plan = ['E'];
        v._target = { x: 5, y: LANE.block };
        v._planIdx = 0;
        return v;
    }

    it('a crossing the gate refuses does not move the walker; it stops and says why', () => {
        gs.setLoopModeActive(true);
        const v = walk();
        const before = structuredClone(v._state);
        v.step();
        expect(v._state).toEqual(before);
        expect(v.isStuck()).toBe(true);
        expect(v._regionId).toBe('A');
        expect(v.getState().log.at(-1)).toMatchObject({ type: 'blocked', reason: 'gated' });
        expect(v.getState().log.at(-1).description).toMatch(/into B — the loop-mode action gate refused it/);
        expect([opened, published, swallowed]).toEqual([[], [], []]);
        expect(panel.currentRegionId).toBe('A');
    });

    it('a crossing the gate allows walks on and is published once', () => {
        const v = walk();
        v.step();
        expect(v._state.player_pos).toEqual({ x: 5, y: LANE.block });
        expect(v._regionId).toBe('B');
        expect(moves()).toEqual([MOVE_AB]);
    });
});

it('the fixture: the item lane holds the item the door asks for', () => {
    expect(panel.world.items.get(`5,${LANE.item}`)).toBe(KEY);
});

/**
 * ⛓ reset-to-level-door: outside loop mode Reset Player goes back to the entrance the player came into the level by
 * (`mazeRoomUI.resetEntrance.test.js`). In loop mode it never changes the region: a region move under a parked block is what
 * loops reads as a wrong exit. The mode is asked at the press; the world here has no loop costs.
 */
describe('Reset Player in loop mode stays in the part the player is in', () => {
    const DOOR = { x: 5, y: LANE.exit };
    const reset = () => { panel.rootElement = { focus: () => {} }; panel._onResetPlayerClick(); };
    /** In by B's door from Out, then one step west into A. */
    const inByTheDoorThenIntoA = () => {
        panel.applyLoadedRegion({ region_id: 'B', world: panel.world, arrivedFrom: { exit_id: 'Out -> B', source_region: 'Out' } });
        gs.updatePath('B', 'Out -> B', 'Out');
        gs.setCurrentRegion('B');
        expect(panel.state.player_pos).toEqual(DOOR);
        gs.updatePath('A', 'B -> A', 'B');
        key('ArrowLeft');
        expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['A', 'A']);
        published.length = 0;
    };

    it('parked on A: A\'s own entrance, no region move, and the walker is left as it is', () => {
        inByTheDoorThenIntoA();
        gs.setLoopModeActive(true);
        park();
        const walker = structuredClone({ ...panel._visualizer._state, region: panel._visualizer.regionId });
        reset();
        expect(panel.state.player_pos).toEqual(panel.world.sharedWorld.entrances.A);
        expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['A', 'A']);
        expect([published, swallowed]).toEqual([[], []]);
        expect({ ...panel._visualizer._state, region: panel._visualizer.regionId }).toEqual(walker);
    });

    it('in the part the arrival landed in: the arrival\'s cell', () => {
        inByTheDoorThenIntoA();
        key('ArrowRight'); // B again, which is also onto the door: out, and in anew
        panel.applyLoadedRegion({ region_id: 'B', world: deserializeMazeWorld(crossGatePayload()), arrivedFrom: { exit_id: 'Out -> B', source_region: 'Out' } });
        gs.setLoopModeActive(true);
        panel.state.player_pos = { x: 7, y: 5 };
        reset();
        expect([panel.state.player_pos, panel.currentRegionId]).toEqual([DOOR, 'B']);
    });

    it('loop mode switched on by hand, then off again: the press decides', () => {
        for (const [on, at, region] of [[true, { x: 1, y: 1 }, 'A'], [false, DOOR, 'B']]) {
            setUp();
            inByTheDoorThenIntoA();
            gs.setLoopModeActive(true);
            gs.setLoopModeActive(on);
            reset();
            expect([panel.state.player_pos, panel.currentRegionId, gs.getCurrentRegion()]).toEqual([at, region, region]);
            expect(moves()).toEqual(on ? [] : [{ sourceRegion: 'A', targetRegion: 'B', exitName: null, updatePath: false }]);
        }
    });

    it('a loop reset after a Reset Player: the load of the start region is a new visit, with no door', () => {
        inByTheDoorThenIntoA();
        reset();
        expect(panel.currentRegionId).toBe('B');
        // the reset's move into the start region (`fromReset`): procgenPlayer loads it anew, and the way walked is gone
        gs.clearPath();
        panel.applyLoadedRegion({ region_id: 'A', world: panel.world, arrivedFrom: null });
        gs.setCurrentRegion('A');
        published.length = 0;
        key('ArrowRight');
        reset();
        expect([panel.state.player_pos, panel.currentRegionId]).toEqual([panel.world.sharedWorld.entrances.A, 'A']);
        expect(panel._visualizer.getState().player_pos).toEqual(panel.state.player_pos);
        expect(moves()).toEqual([]);
    });
});

/** The playback bar's ↺ while the loop queue drives the walker (a Bot block), pressed one step into the walk. */
describe('↺ in loop mode, pressed while a block walks: nothing', () => {
    const DOOR = { x: 5, y: LANE.exit };
    let paid, done;
    /** In by B's door, on to `from`, then the block walks one step. */
    const blockWalks = (from, action) => {
        panel.fogEnabled = true;
        panel.applyLoadedRegion({ region_id: 'B', world: deserializeMazeWorld(crossGatePayload()), arrivedFrom: { exit_id: 'Out -> B', source_region: 'Out' } });
        gs.setCurrentRegion('B');
        panel._visualizer.walkToTile(from);
        for (let i = Math.abs(from.x - DOOR.x) + Math.abs(from.y - DOOR.y); i > 0; i--) panel._visualizer.step();
        expect(panel.state.player_pos).toEqual(from);
        gs.setLoopModeActive(true);
        park();
        vi.spyOn(panel, '_shouldDeductMazeMana').mockReturnValue(true);
        paid = vi.spyOn(gs, 'deductMana');
        done = vi.spyOn(panel, '_publishLoopsCompleted').mockImplementation(() => {});
        published.length = 0;
        panel._onLoopsSubstrateActionBegan({ action });
        panel._visualizer.step();
        expect([panel._loopsDrivenAction, paid.mock.calls.length, done.mock.calls.length]).toEqual([action, 1, 0]);
    };
    const BLOCKS = [['an exit block', { type: 'regionMove', sourceRegion: 'B', destinationRegion: 'Out', exitName: 'B -> Out' }],
        ['an Explore block', { type: 'customAction', actionName: 'explore', sourceRegion: 'B' }]];

    it.each(BLOCKS)('%s: it walks on; after Stop ↺ keeps its goal and ▶ goes on with it', (_n, action) => {
        Object.assign(gs, { defaultMaxMana: 1e6, manaPerItem: 0, maxMana: 1e6, currentMana: 1e6 });
        blockWalks({ x: 7, y: LANE.exit }, action);
        const now = () => structuredClone([paid.mock.calls.length, panel._mazeQueue.cursor, gs.getCurrentMana(), moves(), panel.state.player_pos,
            panel._visualizer.getRoomState(), panel.currentRegionId, panel._visualizer.getState().target]);
        const was = now(), { length } = panel._visualizer.getState().log;
        panel._onPlaybackResetClick();
        expect(now()).toEqual(was);
        expect([panel._visualizer.isRunning(), panel._visualizer.getState().log.length]).toEqual([true, length]);
        panel._visualizer.stop();
        panel._onPlaybackResetClick();
        expect(now()).toEqual(was);
        expect([panel._visualizer.getState().log, panel._loopsDrivenAction, done.mock.calls]).toEqual([[], action, []]);
        panel._playByHand('step');
        expect([panel.state.player_pos, paid.mock.calls.length]).not.toEqual([was[4], 1]);
        for (let i = 0; i < 3; i++) panel._playByHand('step');
        // the exit is out by then; the Explore has more to see (its answer to the queue: `mazePlaybackReset.test.js`)
        expect([paid.mock.calls.length, done.mock.calls]).toEqual(action.type === 'regionMove' ? [2, [[true]]] : [5, []]);
        panel._visualizer.stop();
    });
});
