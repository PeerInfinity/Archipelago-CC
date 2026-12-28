// Leaving a room ends its walk (⚖ the maintainer 2026-12-21), with the real event bus, GameState, panel, walker and LoopState.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { installRafShim, uninstallRafShim, makeWired } from '../loops/testHarness.js';
import eventBus from '../../app/core/eventBus.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { createWorld, SHARED_WORLD_ALPHABET } from './mazeRoomEngine.js';
import { applyEditOp } from './mazeRoomEditor.js';
import { PLAYBACK_WALK_FAILED_EVENT } from '../procgenCore/playbackEvents.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const at = (p) => `${p.state.player_pos.x},${p.state.player_pos.y}`;
/** A 9x5 open room, entrance 1,2. `exits`: exit id to `[x, y, the region behind it]`. */
const room = (exits, more = {}) => Object.assign(createWorld(9, 5, {
    entrance: { x: 1, y: 2 },
    exits: Object.entries(exits).map(([id, [x, y, to]]) => ({ exit_id: id, x, y, side: 'E', exitName: `to ${to}`, targetRegion: to })),
}), more);

let p, gs, worlds, told, heard, offs;
/** One `user:regionMove` as the app plays it: procgenPlayer loads the room first (a maze only), then gameState takes the region. */
function move({ targetRegion, sourceRegion = gs.getCurrentRegion(), arrivedFrom = null }) {
    const world = worlds[targetRegion];
    if (world) {
        const sameWorld = world === worlds[sourceRegion] && targetRegion !== sourceRegion;
        heard.push(`load ${targetRegion}`);
        p.applyLoadedRegion({ region_id: targetRegion, world, arrivedFrom, ...(sameWorld ? { sameWorld } : {}) });
    }
    gs.setCurrentRegion(targetRegion);
}
const on = (event, handler) => { eventBus.subscribe(event, handler, 'test'); offs.push(() => eventBus.unsubscribe(event, handler, 'test')); };

beforeEach(() => {
    vi.useFakeTimers();
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    [told, heard, offs] = [[], [], []];
    for (const [event, module] of [['gameState:regionChanged', 'gameState'], ['loops:substrateActionBegan', 'loops'],
        ['loops:substrateActionCompleted', 'mazeRoom']]) eventBus.registerPublisher(event, module);
    gs = createGameStateSingleton({ subscribe: () => () => {}, unsubscribe: () => {}, publish: (e, d) => { if (e === 'gameState:regionChanged') eventBus.publish(e, d, 'gameState'); } });
    on('gameState:regionChanged', (d) => heard.push(`region ${d.newRegion}`));
    MazeRoomUI.moduleApis = { dispatcher: { publish: (e, d) => { if (e === 'user:regionMove') { told.push(d.targetRegion); move(d); } } } };
    p = new MazeRoomUI(null, {});
    p.render = () => {};
    worlds = { A: room({ E: [8, 2, 'B'] }), B: room({ W: [8, 2, 'Menu'] }) };
});
afterEach(() => { for (const off of offs) off(); p.destroy(); MazeRoomUI.moduleApis = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });

const play = () => p._visualizerWalk('play', 4);
const explore = () => {
    p.fogEnabled = true;
    p._computeVisibleAt = (c) => new Set([`${c.x},${c.y}`]);
    p.seenTilesByRegion.set(p._seenSetKey(), new Set([at(p)]));
    p._onExploreButtonClick();
};
const bot = () => { p.getPlaybackController().walkTo({ kind: 'exit', name: 'to B' }); p.getPlaybackController().play(4); };
const botWithoutList = () => p.getPlaybackController().play(4);

/** In A, `start`ed, and some cells on the way: neither at the entrance nor out. */
function underWay(start) {
    move({ targetRegion: 'A' });
    start();
    for (let i = 0; i < 100 && ['1,2', '2,2'].includes(at(p)); i++) vi.advanceTimersByTime(50);
    expect([gs.getCurrentRegion(), p._visualizer.isWalking(), told]).toEqual(['A', true, []]);
    expect(at(p)).not.toBe('1,2');
    heard.length = 0;
}
const state = () => [gs.getCurrentRegion(), at(p), p._visualizer.isRunning(), p._visualizer.getState().target, p._directExploreActive];

/** Every way out that is not the walk's own: what the panel hears, and where the player stands then. */
const WAYS = {
    'Restart: to the menu': [() => move({ targetRegion: 'Menu' }), ['region Menu'], 'Menu', null],
    'a move from another panel, to another maze room': [() => move({ targetRegion: 'B' }), ['load B', 'region B'], 'B', '1,2'],
    'the same, into it by a door': [() => move({ targetRegion: 'B', arrivedFrom: { exit_id: 'W' } }), ['load B', 'region B'], 'B', '8,2'],
    '"Trim Path": no move and no load': [() => gs.setCurrentRegion('C'), ['region C'], 'C', null],
    'another world, with a room of the same name': [() => { worlds = { A: room({ E: [8, 2, 'B'] }) }; gs.setStartRegions(['Menu']); gs.reset(); move({ targetRegion: 'A' }); },
        ['region Menu', 'load A', 'region A'], 'A', '1,2'],
};

describe('the player leaves the room, and not by the walk\'s own way out', () => {
    describe.each([['▶', play], ['Explore', explore]])('under %s', (_who, start) => {
        it.each(Object.entries(WAYS))('%s: the walk is over', (_way, [leave, hears, region, cell]) => {
            underWay(start);
            const here = at(p);
            leave();
            expect(heard).toEqual(hears);
            vi.advanceTimersByTime(20000);
            expect(state()).toEqual([region, cell ?? here, false, null, false]);
            expect(told).toEqual([]);
        });
    });

    it('a ▶ that waits for Archipelago is over too: its answer starts nothing', () => {
        underWay(play);
        p._visualizer.waitForAp();
        move({ targetRegion: 'Menu' });
        expect([p._visualizer.isWaiting(), p._visualizer.isRunning()]).toEqual([false, false]);
    });

    it('back in the room, ▶ walks again from the entrance', () => {
        underWay(play);
        move({ targetRegion: 'Menu' });
        move({ targetRegion: 'A' });
        expect(at(p)).toBe('1,2');
        play();
        for (let i = 0; i < 100 && !told.length; i++) vi.advanceTimersByTime(50);
        expect(told).toEqual(['B']);
    });
});

describe('the Playback Bot\'s walk ends when the cover comes', () => {
    /** The move as procgenPlayer tells it: the cover first, then gameState's region. */
    const coveredBy = (active) => {
        p._inactiveOverlay ??= { setVisible() {}, update() {} };
        p.rootElement ??= { style: {} };
        p._activeSubstrate = active; p._updateInactiveOverlay();
    };

    it.each([['the menu, with a list', bot, null], ['the menu, without a list', botWithoutList, null], ['another game', bot, { componentType: 'x', label: 'X' }]])(
        'to %s: it stands still where it was, and nobody is moved', (_n, start, active) => {
            underWay(start);
            const here = at(p);
            coveredBy(active);
            gs.setCurrentRegion('Menu');
            vi.advanceTimersByTime(20000);
            expect([told, gs.getCurrentRegion(), at(p), p._visualizer.isRunning()]).toEqual([[], 'Menu', here, false]);
        });

    it('its own way out by an exit goes through', () => {
        worlds = { A: room({ E: [8, 2, 'Menu'] }) };
        const leave = move;
        MazeRoomUI.moduleApis.dispatcher.publish = (e, d) => { if (e === 'user:regionMove') { told.push(d.targetRegion); coveredBy(null); leave(d); } };
        underWay(botWithoutList);
        for (let i = 0; i < 200 && !told.length; i++) vi.advanceTimersByTime(50);
        expect([told, gs.getCurrentRegion()]).toEqual([['Menu'], 'Menu']);
    });
});

describe('the Playback Bot goes on, as before, while the maze is not covered', () => {
    it.each([['with a list', bot], ['without a list', botWithoutList]])('%s: to the menu, its walk goes on and takes the player out', (_n, start) => {
        underWay(start);
        move({ targetRegion: 'Menu' });
        for (let i = 0; i < 100 && !told.length; i++) vi.advanceTimersByTime(50);
        expect([told, gs.getCurrentRegion()]).toEqual([['B'], 'B']);
    });

    it('without a list, moved to another maze room: it walks on there', () => {
        underWay(botWithoutList);
        move({ targetRegion: 'B' });
        for (let i = 0; i < 100 && !told.length; i++) vi.advanceTimersByTime(50);
        expect(told).toEqual(['Menu']);
    });

    it('without a list, its Play pressed in the menu: the way out of the menu', () => {
        move({ targetRegion: 'A' });
        move({ targetRegion: 'Menu' });
        botWithoutList();
        for (let i = 0; i < 100 && !told.length; i++) vi.advanceTimersByTime(50);
        expect(told).toEqual(['B']);
    });

    it('a leg of the Bot that Reset Player starts over is still the Bot\'s', () => {
        underWay(bot);
        p._resetPlayer();
        expect([at(p), p._visualizer.startedBy()]).toEqual(['1,2', 'bot']);
    });

    it('a leg planned again after a hand move, and one that waited for Archipelago, are still the Bot\'s', () => {
        underWay(bot);
        p.state = { ...p.state, player_pos: { x: 3, y: 4 } };
        vi.advanceTimersByTime(300);
        expect(p._visualizer.startedBy()).toBe('bot');
        const { target } = p._visualizer.getState();
        for (const [x, y] of [[0, 1], [1, 0], [1, 1]]) p.world.tiles[y * p.world.width + x] = 1;
        p._visualizer._openChecks.add('a check with no answer yet');
        p._handleWalkToCommand({ kind: 'tile', region: 'A', x: 0, y: 0 });
        expect([!!target, p._visualizer.isWaiting(), p._visualizer.startedBy()]).toEqual([true, true, 'bot']);
        p._visualizer.play(4); // by nobody in particular
        p._handleWalkToCommand({ kind: 'exit', name: 'to B' });
        expect(p._visualizer.startedBy()).toBe('bot');
        p._handleWalkToCommand({ kind: 'tile', region: 'A', x: 0, y: 0 });
        p._visualizer.settleAllChecks();
        expect(p._visualizer.isStuck()).toBe(true);
    });
});

describe('who started the walk is said by its start, and forgotten at its end', () => {
    const ENDS = {
        Stop: () => p._visualizer.stop(),
        '"Done."': () => { worlds.A.exits.clear(); p._visualizer._target = null; p._visualizer._plan = []; vi.advanceTimersByTime(5000); expect(p._visualizer.isCompleted()).toBe(true); },
        'the Bot\'s own reset': () => p.getPlaybackController().reset(),
        'the room loaded again': () => move({ targetRegion: 'A' }),
    };
    it.each(Object.entries(ENDS))('%s', (_n, end) => {
        underWay(botWithoutList);
        expect(p._visualizer.startedBy()).toBe('bot');
        end();
        expect(p._visualizer.startedBy()).toBe(null);
    });

    it('stuck', () => {
        underWay(bot);
        worlds.A.exits.set('X', { exit_id: 'X', exitName: 'to X', x: 0, y: 0, targetRegion: 'X' });
        for (const [x, y] of [[0, 1], [1, 0], [1, 1]]) p.world.tiles[y * p.world.width + x] = 1;
        p._handleWalkToCommand({ kind: 'tile', region: 'A', x: 0, y: 0 });
        expect([p._visualizer.isStuck(), p._visualizer.startedBy()]).toEqual([true, null]);
    });

    it.each([['▶', play], ['Explore', explore]])('%s started over a walk of the Bot is the player\'s', (_n, start) => {
        underWay(bot);
        start();
        expect(p._visualizer.startedBy()).toBe(null);
        move({ targetRegion: 'Menu' });
        vi.advanceTimersByTime(20000);
        expect([told, gs.getCurrentRegion()]).toEqual([[], 'Menu']);
    });
});

describe('a ▶ that goes out by itself goes on', () => {
    const until = (n) => { for (let i = 0; i < 200 && told.length < n; i++) vi.advanceTimersByTime(50); };

    it('into another maze room: the load first, then the region', () => {
        underWay(play);
        until(2);
        expect([told, heard.slice(0, 2)]).toEqual([['B', 'Menu'], ['load B', 'region B']]);
    });

    it('inside a level that several regions share: the panel has the region before both', () => {
        const level = room({ E: [8, 2, 'B'] });
        level.sharedWorld = { regions: ['A', 'A2'], rows: Array(5).fill([0, 0, 0, 0, 0, 1, 1, 1, 1].map((r) => SHARED_WORLD_ALPHABET[r]).join('')), links: {} };
        worlds = { ...worlds, A: level, A2: level };
        underWay(play);
        until(3);
        expect([told, heard.slice(0, 4)]).toEqual([['A2', 'B', 'Menu'], ['load A2', 'region A2', 'load B', 'region B']]);
    });

    it('out into a region that is no maze (only the region is heard), and on when the player comes back', () => {
        worlds = { A: room({ E: [8, 2, 'town'], F: [8, 4, 'hill'] }) };
        underWay(play);
        until(1);
        const out = told[0];
        expect([['town', 'hill'].includes(out), heard, p._visualizer.isRunning(), p._visualizer.isAwaitingRegionLoad()]).toEqual([true, [`region ${out}`], true, true]);
        move({ targetRegion: 'A' });
        until(2);
        expect(told).toHaveLength(2);
    });
});

describe('what is no way out', () => {
    it.each([
        ['a `resync`: a page that just connected is told where the player is', () => eventBus.publish('gameState:regionChanged', { oldRegion: null, newRegion: 'Menu', resync: true }, 'gameState')],
        ['the region the panel shows', () => eventBus.publish('gameState:regionChanged', { oldRegion: null, newRegion: 'A' }, 'gameState')],
    ])('%s: the walk goes on', (_n, event) => {
        underWay(play);
        event();
        expect(p._visualizer.isWalking()).toBe(true);
    });

    it('a world with no region (the lab\'s): no region change ends its walk', () => {
        move({ targetRegion: 'A' });
        p.applyLoadedRegion({ region_id: null, world: worlds.A, arrivedFrom: null });
        play();
        gs.setCurrentRegion('C');
        expect(p._visualizer.isWalking()).toBe(true);
    });

    it('a panel that was closed hears nothing any more', () => {
        underWay(play);
        const end = vi.spyOn(p, '_endWalkUnderWay');
        p.destroy();
        gs.setCurrentRegion('C');
        expect(end).not.toHaveBeenCalled();
    });
});

describe('a walk the Loops queue drives', () => {
    let loops, answers;
    const TO_B = { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' };
    beforeEach(() => {
        loops = makeWired({ startRegion: 'A' }).loopState;
        loops.eventBus = { publish: (e, d) => eventBus.publish(e, d, 'loops'), subscribe: (e, h) => on(e, h) };
        loops._setupEventListeners();
        answers = [];
        on('loops:substrateActionCompleted', (d) => { answers.push(d.completed); loops._handleSubstrateActionCompleted(d); });
        worlds.C = room({ W: [8, 2, 'A'] });
    });
    afterEach(() => loops.stopTimeDrain());
    const queue = () => { loops.currentAction = TO_B; loops.isProcessing = true; loops._beginDelegatedAction(); };

    // Only what the panel does at the move. What the queue makes of it: `mazeQueueWalkClick.test.js`.
    it.each([['through the exit it wants', 'B', '1,2'], ['through another exit', 'C', '1,2'], ['to the menu', 'Menu', null]])('another panel moves the player %s: the walk is over, and the panel does not answer', (_n, targetRegion, cell) => {
        underWay(queue);
        const here = at(p);
        move({ targetRegion });
        expect([answers, p._loopsDrivenAction]).toEqual([[], null]);
        vi.advanceTimersByTime(20000);
        expect([state(), answers, told]).toEqual([[targetRegion, cell ?? here, false, null, false], [], []]);
    });

    it('it took over an Explore by hand: that is over too, and does not start in the next room', () => {
        underWay(explore);
        queue();
        expect([p._directExploreActive, p._loopsDrivenAction]).toEqual([true, TO_B]);
        move({ targetRegion: 'C' });
        vi.advanceTimersByTime(20000);
        expect([state(), answers, told]).toEqual([['C', '1,2', false, null, false], [], []]);
    });

    // The Loops line (⚖ the maintainer 2026-12-26, 65a1d37d): "The queue stopped: the Bot could not finish …" for a walk
    // that failed, not for one that was ended. Registered here: an unregistered publish would be dropped, and pass.
    const lines = () => { const said = []; eventBus.registerPublisher('loops:botStopped', 'loops'); on('loops:botStopped', (d) => said.push(d.region)); return said; };

    it('its own room loaded again: answered once, by `false`, as ended; the Loops line says nothing', () => {
        const said = lines();
        underWay(queue);
        move({ targetRegion: 'A' });
        move({ targetRegion: 'A' });
        vi.advanceTimersByTime(20000);
        expect([answers, at(p), told, said]).toEqual([[false], '1,2', [], []]);
    });

    it('its way cut off under it (CLOSE in the maze lab): the walker is stuck, and the Loops line says the Bot could not finish', () => {
        const said = lines();
        underWay(queue);
        closeWithWalls([0, 1, 2, 3, 4].map((y) => [7, y]));
        vi.advanceTimersByTime(20000);
        expect([answers, gs.getCurrentRegion(), said]).toEqual([[false], 'A', ['A']]);
    });
});

/** CLOSE in the maze lab: the same world object takes the edited room. */
const closeWithWalls = (cells) => {
    const { world } = p;
    const next = structuredClone(world);
    for (const [x, y] of cells) expect(applyEditOp(next, { op: 'setTile', x, y, tile: 'wall' }).ok).toBe(true);
    expect([p.adoptRoomFromLab(world, next), p.world === world]).toEqual([true, true]);
};

describe('CLOSE in the maze lab brings a changed room in under a walk (S5 maze-panel-edit-in-lab)', () => {
    const CUT = [0, 1, 2, 3, 4].map((y) => [7, y]); // nothing reaches the exit at 8,2 any more
    describe.each([['▶', play], ['the Playback Bot', bot], ['the Bot without a list', botWithoutList]])('%s', (_who, start) => {
        it.each([['its way is cut off', CUT, '6,2'], ['a wall on its way, with a way round', [[6, 2]], '5,2']])('%s: it stops before the wall', (_what, walls, cell) => {
            underWay(start);
            const failed = [];
            eventBus.registerPublisher(PLAYBACK_WALK_FAILED_EVENT, 'mazeRoom');
            on(PLAYBACK_WALK_FAILED_EVENT, (d) => failed.push(d.target.name));
            closeWithWalls(walls);
            vi.advanceTimersByTime(20000);
            expect([told, gs.getCurrentRegion(), at(p), p._visualizer.isRunning(), p._visualizer.isStuck()]).toEqual([[], 'A', cell, false, true]);
            expect(failed).toEqual(start === bot ? ['to B'] : []); // the Bot is told of the leg it gave
        });

        it('a wall off its way: it goes on and out', () => {
            underWay(start);
            closeWithWalls([[4, 0]]);
            for (let i = 0; i < 200 && !told.length; i++) vi.advanceTimersByTime(50);
            expect(told[0]).toBe('B');
        });
    });
});
