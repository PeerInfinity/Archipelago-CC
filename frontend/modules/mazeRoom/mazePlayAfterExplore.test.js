/**
 * EXPLORE, THEN PLAY (⚖ the maintainer 2026-12-21): once an Explore or a leg of the Playback Bot has ended or was stopped,
 * Explore and ▶ can be pressed again, "Running…" is gone, and ▶ does what it always does: the room's items, then its exits.
 * And the button's Explore stays in its room (⚖ the maintainer 2026-12-22): it never goes for an exit, looks at the unseen ones
 * from beside them last, and counts what was seen from anywhere in a level that several regions share, as the fog picture does.
 * The real panel and walker, without a page; the in-app row `maze-play-after-explore` presses the buttons.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { installRafShim, uninstallRafShim, makeWired } from '../loops/testHarness.js';
import eventBus from '../../app/core/eventBus.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { SHARED_WORLD_ALPHABET, createWorld } from './mazeRoomEngine.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { PlaybackBotUI } from '../playbackBot/playbackBotUI.js';

// the bar's buttons without a page: what the panel wires to each
vi.mock('../shared/playbackControlBar.js', () => ({ PlaybackControlBar: class {
    constructor({ actions }) { this.actions = actions; }
    setRunning() {} setStatus() {} getElement() { return null; } destroy() {}
} }));

const drawn = vi.hoisted(() => ({ view: null }));
vi.mock('./mazeRoomRender.js', async (original) => ({ ...(await original()), drawWorld: (_ctx, _world, view) => { drawn.view = view; } }));

beforeAll(installRafShim);
afterAll(uninstallRafShim);

const at = () => `${p.state.player_pos.x},${p.state.player_pos.y}`;
/** A 9x5 open room, entrance 1,2, a check on 0,0 and an exit on 8,2. */
const room = (to) => Object.assign(createWorld(9, 5, {
    entrance: { x: 1, y: 2 },
    exits: [{ exit_id: 'E', x: 8, y: 2, side: 'E', exitName: `to ${to}`, targetRegion: to }],
}), { items: new Map([['0,0', 'sword']]), itemLocationNames: new Map([['0,0', `chest before ${to}`]]) });

let p, gs, worlds, told, checks, failed, offs;
function move({ targetRegion, arrivedFrom = null, sameWorld = false }) {
    const world = worlds[targetRegion];
    if (world) p.applyLoadedRegion({ region_id: targetRegion, world, arrivedFrom, sameWorld });
    gs.setCurrentRegion(targetRegion);
}
const on = (event, handler) => { eventBus.subscribe(event, handler, 'test'); offs.push(() => eventBus.unsubscribe(event, handler, 'test')); };

beforeEach(() => {
    vi.useFakeTimers();
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    [told, checks, failed, offs] = [[], [], [], []];
    for (const [event, module] of [['gameState:regionChanged', 'gameState'], ['loops:substrateActionBegan', 'loops'],
        ['loops:substrateActionCompleted', 'mazeRoom'], ['playback:walkFailed', 'mazeRoom']]) eventBus.registerPublisher(event, module);
    gs = createGameStateSingleton({ subscribe: () => () => {}, unsubscribe: () => {}, publish: (e, d) => { if (e === 'gameState:regionChanged') eventBus.publish(e, d, 'gameState'); } });
    on('playback:walkFailed', (d) => failed.push(d.reason));
    MazeRoomUI.moduleApis = { dispatcher: { publish: (e, d) => { if (e === 'user:regionMove') { told.push(d.targetRegion);
        // as procgenPlayer: a crossing inside a level that several regions share loads nothing
        move({ ...d, sameWorld: !!p.world.sharedWorld && worlds[d.targetRegion] === p.world }); } } } };
    p = new MazeRoomUI(null, {});
    p.render = () => {};
    // nobody answers a check here, so none stays open
    p._visualizer._onLocationCheck = (name) => { checks.push(name); return false; };
    worlds = { A: room('B'), B: room('C') };
    move({ targetRegion: 'A' });
});
afterEach(() => { for (const off of offs) off(); p.destroy(); MazeRoomUI.moduleApis = undefined; vi.useRealTimers(); vi.restoreAllMocks(); });

const run = (ms) => vi.advanceTimersByTime(ms);
const until = (done, ms = 60000) => { for (let t = 0; t < ms && !done(); t += 50) run(50); expect(done()).toBe(true); };
/** The bar's buttons, as `_renderPlaybackBar` wires and greys them, and its text. */
const bar = (name, ...args) => {
    vi.stubGlobal('document', { createElement: () => ({}) });
    p._renderPlaybackBar();
    vi.unstubAllGlobals();
    p._playbackBar.actions[name](...args);
};
const PRESS = { '▶': () => bar('play', 4), Step: () => { for (let i = 0; i < 40 && !told.length; i++) bar('step'); }, Instant: () => bar('instant') };
const stop = () => bar('stop');
/** Explore can be pressed, ▶ can be pressed, and the text. */
const shown = () => { const v = p._visualizer.getState(); return [!p._directExploreActive, !v.running && !v.waiting, p._buildPlaybackStatus(v)]; };
const STUCK = 'Stuck. Press ↺, then ▶, to try again from here, or Reset Player to start the room again.';
const IDLE = [true, true, 'Idle. Press Step or Play to walk the region.'];
/** The exit is seen already, so Explore has no reason to go there; `more` cells are seen too. */
const explore = (more = []) => {
    p.fogEnabled = true;
    p.seenTilesByRegion.set(p._seenSetKey(), new Set(['8,2', at(), ...more]));
    p._onExploreButtonClick();
};
const bot = () => p.getPlaybackController();
const botTo = (name) => { bot().walkTo({ kind: 'exit', name }); bot().play(4); };
const wallsAround = (put) => { const { x, y } = p.state.player_pos; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = (y + b) * 9 + x + a; if (p.world.tiles[i] !== undefined) p.world.tiles[i] = put; } };
const ALL = [...Array(45).keys()].map((i) => `${i % 9},${Math.floor(i / 9)}`);
/** Somewhere on the way: not at the entrance, not out. */
const onTheWay = () => { until(() => !['1,2', '2,2'].includes(at())); expect(told).toEqual([]); };

const ENDS = {
    'nothing is left': () => { explore(); until(() => !p._directExploreActive); },
    'Stop': () => { explore(); onTheWay(); stop(); },
    'the Bot\'s Stop': () => { explore(); onTheWay(); bot().stop(); },
    'the room is loaded again': () => { explore(); onTheWay(); move({ targetRegion: 'A' }); },
    'the player left and came back': () => { explore(); onTheWay(); move({ targetRegion: 'Menu' }); move({ targetRegion: 'A' }); },
    'a new loop': () => { explore(); onTheWay(); p._directExploreActive = false; p._endWalkOfTheOldLoop(); },
    'the rules are pending': () => { explore(); onTheWay(); p._haltInputDrivers(); },
    'it waited for Archipelago, then Stop': () => { p._visualizer._openChecks.add('open'); explore(); until(() => p._visualizer.isWaiting()); stop(); },
    'it waited for Archipelago, then the answer': () => { p._visualizer._openChecks.add('open'); explore(); until(() => p._visualizer.isWaiting()); p._visualizer.settleCheck('open'); until(() => !p._directExploreActive); },
};

describe('an Explore is over', () => {
    describe.each(Object.entries(ENDS))('because %s', (_why, end) => {
        it('Explore and ▶ can be pressed, and nothing runs', () => {
            end();
            expect(shown()).toEqual(IDLE);
            const here = at();
            run(5000);
            expect(at()).toBe(here);
        });
        it.each(Object.entries(PRESS))('%s fetches the room\'s item and goes out', (_name, press) => {
            end();
            [checks.length, told.length] = [0, 0];
            const taken = p._visualizer._checkedLocations.has('chest before B');
            press();
            until(() => told.length > 0);
            expect([told[0], taken || checks[0] === 'chest before B']).toEqual(['B', true]);
        });
    });

    it('stuck: the text stays, and ▶ walks', () => {
        explore();
        onTheWay();
        wallsAround(1);
        until(() => p._visualizer.isStuck());
        wallsAround(0);
        expect(shown()).toEqual([true, true, STUCK]);
        PRESS['▶']();
        until(() => told.length > 0);
        expect(told[0]).toBe('B');
    });

    it('Explore goes on after Stop when it is pressed again', () => {
        explore();
        onTheWay();
        stop();
        const seen = p._seenTilesForCurrentRegion().size;
        p._onExploreButtonClick();
        until(() => !p._directExploreActive);
        expect([p._seenTilesForCurrentRegion().size > seen, told, shown()]).toEqual([true, [], IDLE]);
    });

    it('↺ after Stop: the log is empty, the player stays', () => {
        explore();
        onTheWay();
        stop();
        const here = at();
        bar('reset');
        run(5000);
        expect([at(), p._directExploreActive, p._visualizer.getState().log]).toEqual([here, false, []]);
    });

    it('↺ under an Explore does nothing: it goes on', () => {
        explore();
        onTheWay();
        const [here, n] = [at(), p._visualizer.getState().log.length];
        bar('reset');
        expect([at(), p._visualizer.getState().log.length]).toEqual([here, n]);
        run(1000);
        expect([p._directExploreActive, p._visualizer.isWalking()]).toEqual([true, true]);
    });
});

describe('the Explore button stays in the room', () => {
    /** Only the start is seen, and only the four neighbours: no exit is known. */
    const fresh = () => { p.fogEnabled = true; p.seenTilesByRegion.clear(); p._expandFogVisibility(p._computeVisibleAt(p.state.player_pos)); };
    const toItsEnd = () => { p._onExploreButtonClick(); until(() => !p._directExploreActive); };
    const seen = (k) => p._seenTilesForCurrentRegion().has(k);

    it('it sees every tile and the exit, and does not go out', () => {
        fresh();
        toItsEnd();
        expect([ALL.filter((k) => !seen(k)), told, p.currentRegionId]).toEqual([[], [], 'A']);
    });

    it('only an exit is unseen: it walks to the tile beside it and stops there', () => {
        fresh();
        p.seenTilesByRegion.set('A', new Set(ALL.filter((k) => k !== '8,2')));
        toItsEnd();
        expect([['7,2', '8,1', '8,3'].includes(at()), seen('8,2'), told]).toEqual([true, true, []]);
    });

    it('other tiles come first, an exit last', () => {
        fresh();
        p.seenTilesByRegion.set('A', new Set(ALL.filter((k) => !['8,2', '0,4'].includes(k))));
        const walkTo = vi.spyOn(p._visualizer, 'walkToTile');
        toItsEnd();
        expect([walkTo.mock.calls.length, `${walkTo.mock.calls[0][0].x},${walkTo.mock.calls[0][0].y}`, seen('8,2')]).toEqual([2, '0,4', true]);
    });

    it('an exit nobody can get beside is left alone', () => {
        fresh();
        for (const k of ['7,2', '8,1', '8,3']) { const [x, y] = k.split(',').map(Number); p.world.tiles[y * 9 + x] = 1; }
        toItsEnd();
        expect([seen('8,2'), told, shown()]).toEqual([false, [], IDLE]);
    });

    it('two exits side by side: it looks at both and steps on neither', () => {
        p.world.exits.set('F', { exit_id: 'F', x: 8, y: 3, side: 'E', exitName: 'to C', targetRegion: 'C' });
        fresh();
        toItsEnd();
        expect([seen('8,2'), seen('8,3'), told]).toEqual([true, true, []]);
    });

    it('an exit that can only be seen from another exit stays unseen', () => {
        p.world.exits.set('F', { exit_id: 'F', x: 8, y: 3, side: 'E', exitName: 'to C', targetRegion: 'C' });
        for (const i of [2 * 9 + 7, 9 + 8]) p.world.tiles[i] = 1;
        fresh();
        toItsEnd();
        expect([seen('8,2'), seen('8,3'), told]).toEqual([false, true, []]);
    });

    it('a check on an exit is not taken', () => {
        p.world.items.set('8,2', 'sword');
        p.world.itemLocationNames.set('8,2', 'check in the door');
        fresh();
        toItsEnd();
        expect([seen('8,2'), checks.includes('check in the door')]).toEqual([true, false]);
    });

    it('"Exploring…" goes at Stop, and only that', () => {
        fresh();
        p._onExploreButtonClick();
        onTheWay();
        expect(p.message).toBe('Exploring…');
        stop();
        expect(p.message).toBe('');
        p._onExploreButtonClick();
        p.message = 'something else';
        stop();
        expect(p.message).toBe('something else');
    });

    describe('in a level that the regions A (left) and A2 (right) share', () => {
        /** The line runs between the columns 4 and 5. An exit and a check of A2 lie right behind it. */
        const level = () => Object.assign(room('B'), {
            sharedWorld: { regions: ['A', 'A2'], rows: Array(5).fill([0, 0, 0, 0, 0, 1, 1, 1, 1].map((r) => SHARED_WORLD_ALPHABET[r]).join('')), links: {} },
        });
        const enter = () => {
            const world = level();
            world.exits.set('G', { exit_id: 'G', x: 5, y: 0, side: 'N', exitName: 'gap', targetRegion: 'C' });
            world.items.set('5,4', 'sword');
            world.itemLocationNames.set('5,4', 'chest at the line');
            worlds = { A: world, A2: world, B: room('C') };
            move({ targetRegion: 'A' });
            told.length = 0;
            fresh();
        };
        const KEY = { N: 'ArrowUp', S: 'ArrowDown', E: 'ArrowRight', W: 'ArrowLeft' };
        const press = (path) => { for (const c of path) p._handleKeydown({ key: KEY[c], preventDefault() {} }); };
        const shownTiles = () => ALL.filter((k) => p._isTileVisibleForRender(...k.split(',').map(Number)));
        beforeEach(enter);

        it('Explore ends, with the whole level seen', () => {
            toItsEnd();
            expect([shownTiles(), told.includes('A2'), told.filter((r) => !r.startsWith('A')), shown()]).toEqual([ALL, true, [], IDLE]);
        });

        it('a walk by hand over the line and back: what was shown stays shown, in the drawing too', () => {
            press('EEE');
            const left = shownTiles();
            press('EEE');
            expect([p.currentRegionId, at()]).toEqual(['A2', '7,2']);
            const right = shownTiles();
            expect(left.filter((k) => !right.includes(k))).toEqual([]);
            const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
            p._drawWorld({ getContext: () => ctx }, null);
            expect(ALL.filter((k) => drawn.view.seenTiles.has(k))).toEqual(right);
            press('WWWW');
            expect([p.currentRegionId, right.filter((k) => !shownTiles().includes(k))]).toEqual(['A', []]);
        });

        it('out into another room and back: what the other region saw is still shown', () => {
            press('EEEEEE');
            const before = shownTiles();
            expect([p.currentRegionId, before.includes('8,2')]).toEqual(['A2', true]);
            press('E');
            expect(p.currentRegionId).toBe('B');
            move({ targetRegion: 'A' });
            expect([p.currentRegionId, before.filter((k) => !shownTiles().includes(k))]).toEqual(['A', []]);
        });

        it('fog off and on again: the same picture', () => {
            press('EEEEEE');
            const before = shownTiles();
            p.fogEnabled = false;
            expect(shownTiles()).toEqual(ALL);
            p.fogEnabled = true;
            expect(shownTiles()).toEqual(before);
        });

        it('another world with the same region names shows nothing seen from the other region of this one', () => {
            press('EEEEEE');
            expect(shownTiles()).toContain('8,2');
            const other = level();
            worlds = { A: other, A2: other };
            move({ targetRegion: 'A' });
            expect([p.currentRegionId, shownTiles().includes('8,2')]).toEqual(['A', false]);
            // what the region itself has seen is kept, as ever
            expect(shownTiles()).toContain('4,1');
        });

        // What is discovered goes by each region's own tiles; only the picture and an Explore's goals are shared.
        it('exits and checks are discovered as each region sees them itself', () => {
            const found = [];
            vi.spyOn(discoveryStateSingleton, 'discoverExit').mockImplementation((region, name) => found.push(`${region}: ${name}`));
            vi.spyOn(discoveryStateSingleton, 'discoverLocation').mockImplementation((name) => found.push(`${p.currentRegionId}: ${name}`));
            press('EEENN'); // 4,0 in A, beside the exit
            expect(found).toEqual(['A: gap']);
            press('SE'); // 5,1 in A2, beside it again
            expect([p.currentRegionId, found]).toEqual(['A2', ['A: gap', 'A2: gap']]);
            press('SS'); // 5,3 in A2, beside the check
            press('WS'); // 4,4 in A, beside it again
            expect([at(), found.slice(2)]).toEqual(['4,4', ['A2: chest at the line', 'A: chest at the line']]);
        });

        it('the Loops queue\'s Explore has the button\'s goals, and ends: one answer, the whole level seen', () => {
            const goalsOf = (start) => {
                enter();
                p._visualizer.reset();
                move({ targetRegion: 'A' });
                fresh();
                const goals = [];
                const walkTo = vi.spyOn(p._visualizer, 'walkToTile').mockImplementation(function (goal) {
                    goals.push(`${p.currentRegionId}: ${goal.x},${goal.y}`);
                    return Object.getPrototypeOf(this).walkToTile.call(this, goal);
                });
                start();
                run(60000);
                walkTo.mockRestore();
                return goals;
            };
            const answers = [];
            on('loops:substrateActionCompleted', (d) => answers.push(d.completed));
            const queued = goalsOf(() => p._onLoopsSubstrateActionBegan({ action: { type: 'customAction', actionName: 'explore', sourceRegion: 'A' } }));
            expect([answers, p._loopsDrivenAction, shownTiles(), told.filter((r) => !r.startsWith('A'))]).toEqual([[true], null, ALL, []]);
            expect(queued.some((g) => g.startsWith('A2'))).toBe(true);
            expect(goalsOf(() => p._onExploreButtonClick())).toEqual(queued);
        });
    });
});

describe('what goes on as before', () => {
    it('an Explore with nothing left, pressed under a ▶: the ▶ walks on', () => {
        PRESS['▶']();
        run(300);
        explore(ALL);
        expect(p._directExploreActive).toBe(false);
        until(() => told.length > 0);
        expect(told[0]).toBe('B');
    });

    it.each([['Step', () => bar('step')], ['Instant', () => bar('instant')]])('%s under an Explore pushes the Explore on', (_n, press) => {
        explore();
        onTheWay();
        press();
        expect(p._visualizer.isExternallyControlled()).toBe(true);
        until(() => !p._directExploreActive);
        expect(told).toEqual([]);
    });

    it('a ▶ that got stuck by itself stays stuck until a reset', () => {
        PRESS['▶']();
        run(300);
        wallsAround(1);
        until(() => p._visualizer.isStuck());
        wallsAround(0);
        const here = at();
        PRESS['▶']();
        run(5000);
        expect([at(), shown()[2]]).toEqual([here, STUCK]);
    });

    it('the same when an Explore came before it', () => {
        explore();
        onTheWay();
        stop();
        PRESS['▶']();
        run(300);
        wallsAround(1);
        until(() => p._visualizer.isStuck());
        wallsAround(0);
        const here = at();
        PRESS['▶']();
        run(5000);
        expect([at(), shown()[2]]).toEqual([here, STUCK]);
    });

    it('the same for the walk of a Bot without a goal, after its reset', () => {
        botTo('to B');
        bot().reset();
        bot().play(4);
        run(300);
        wallsAround(1);
        until(() => p._visualizer.isStuck());
        wallsAround(0);
        const here = at();
        PRESS['▶']();
        run(5000);
        expect([at(), shown()[2]]).toEqual([here, STUCK]);
    });

    it('"Done." stays "Done." when ▶ is pressed again', () => {
        worlds.A.exits.clear();
        move({ targetRegion: 'A' });
        PRESS['▶']();
        until(() => p._visualizer.isCompleted());
        const here = at();
        PRESS['▶']();
        run(3000);
        expect([at(), shown()[2]]).toEqual([here, 'Done.']);
    });

    it('Explore after "Done." explores; when it is over, ▶ has nothing to fetch and is done again', () => {
        worlds.A.exits.clear();
        move({ targetRegion: 'A' });
        PRESS['▶']();
        until(() => p._visualizer.isCompleted());
        const { size } = p._seenTilesForCurrentRegion();
        explore();
        until(() => !p._directExploreActive);
        expect([p._seenTilesForCurrentRegion().size > size + 20, shown()]).toEqual([true, IDLE]);
        PRESS['▶']();
        run(1000);
        expect(shown()).toEqual([true, true, 'Done.']);
    });

    it('an Explore with nothing to see leaves "Done." alone', () => {
        worlds.A.exits.clear();
        move({ targetRegion: 'A' });
        PRESS['▶']();
        until(() => p._visualizer.isCompleted());
        explore(ALL);
        expect(shown()).toEqual([true, true, 'Done.']);
    });
});

describe('↺ forgets what ▶ has done here, and nothing else (⚖ the maintainer 2026-12-26)', () => {
    /** ▶ took the item and went out; the player has come back. */
    const laterVisit = () => {
        PRESS['▶']();
        until(() => told.length > 0);
        stop();
        move({ targetRegion: 'A' });
        [told.length, checks.length] = [0, 0];
    };
    const now = () => [at(), p.currentRegionId, structuredClone(p.state), p._visualizer.getRoomState(), [...p._visualizer._checkedLocations], [...p._visualizer._inventory]];

    it('a later visit: ▶ alone is "Done."; ↺, then ▶ goes out, and the item is not fetched again', () => {
        laterVisit();
        PRESS['▶']();
        run(20000);
        expect([shown()[2], told]).toEqual(['Done.', []]);
        const was = now();
        bar('reset');
        expect([now(), shown(), p._visualizer.getState().log, told]).toEqual([was, IDLE, [], []]);
        PRESS['▶']();
        until(() => told.length > 0);
        expect([told[0], checks]).toEqual(['B', []]);
    });

    it('▶ plays from where the player stands, wherever that is, in the room as it is', () => {
        laterVisit();
        p.state.player_pos = { x: 4, y: 4 };
        const { state } = p;
        bar('reset');
        expect([p.state === state, at()]).toEqual([true, '4,4']);
        const trail = [];
        PRESS['▶']();
        until(() => { trail.push(at()); return told.length > 0; });
        expect(Math.abs(Number(trail.find((c) => c !== '4,4').split(',')[0]) - 4)).toBeLessThanOrEqual(1);
        expect(told[0]).toBe('B');
    });

    it('stuck: the line says what to press; ↺ and ▶ go on from there', () => {
        PRESS['▶']();
        run(300);
        wallsAround(1);
        until(() => p._visualizer.isStuck());
        wallsAround(0);
        const here = at();
        expect(shown()[2]).toBe(STUCK);
        bar('reset');
        expect([at(), shown()]).toEqual([here, IDLE]);
        PRESS['▶']();
        until(() => told.length > 0);
        expect(told[0]).toBe('B');
    });

    it('a mana tile that is taken stays taken', () => {
        expect(p._visualizer.claimConsumable('A', 3, 3)).toBe(true);
        bar('reset');
        expect(p._visualizer.claimConsumable('A', 3, 3)).toBe(false);
    });

    const WALKS = { '▶': () => PRESS['▶'](), Explore: () => explore(), 'the Playback Bot': () => botTo('to B') };
    it.each(Object.entries(WALKS))('pressed again and again during %s: the same walk, log and end', (_n, start) => {
        const play = (press) => {
            move({ targetRegion: 'A' });
            p._visualizer.reset();
            [told.length, checks.length] = [0, 0];
            start();
            const trail = [];
            for (let i = 0; i < 400 && !told.length && (p._directExploreActive || p._visualizer.isWalking()); i++) { if (press) bar('reset'); trail.push(at()); run(50); }
            const { log } = p._visualizer.getState();
            stop();
            return [trail.filter((c, i) => c !== trail[i - 1]), log, [...told], [...checks], failed.length];
        };
        const quiet = play(false);
        expect(quiet[0].length).toBeGreaterThan(5);
        expect(play(true)).toEqual(quiet);
    });

    it('nothing is loaded: nothing happens', () => {
        p.world = null;
        expect(() => bar('reset')).not.toThrow();
    });
});

describe('the Playback Bot', () => {
    it.each(Object.entries(PRESS))('stopped on its leg, then %s in the panel: the item, then out', (_name, press) => {
        botTo('to B');
        onTheWay();
        bot().stop();
        expect(shown().slice(0, 2)).toEqual([true, true]);
        press();
        until(() => told.length > 0);
        expect([checks[0], told[0]]).toEqual(['chest before B', 'B']);
    });

    it('with a list: Stop, then its own Play goes on to its goal and picks no other', () => {
        botTo('to B');
        onTheWay();
        bot().stop();
        bot().play(4);
        until(() => told.length > 0);
        expect([checks, told[0]]).toEqual([[], 'B']);
    });

    it('with a list: a leg that is walked is waited after, and Play alone picks no goal', () => {
        bot().walkTo({ kind: 'tile', region: 'A', x: 3, y: 2 });
        bot().play(4);
        until(() => at() === '3,2' && !p._visualizer.getState().target);
        run(3000);
        bot().play(4);
        run(3000);
        expect([at(), checks, told]).toEqual(['3,2', [], []]);
    });

    // It asks for a goal once and not again, so the panel keeps it.
    it.each([['▶', () => { PRESS['▶'](); run(300); stop(); }], ['Explore', () => { explore(); run(600); stop(); }],
        ['▶, Stop, ↺', () => { PRESS['▶'](); run(300); stop(); bar('reset'); }], ['↺', () => bar('reset')]])(
        'with a list: Stop, %s and Stop in the panel, then its Play: its goal and no other', (_n, between) => {
            botTo('to B');
            onTheWay();
            bot().stop();
            between();
            expect(told).toEqual([]);
            checks.length = 0;
            bot().play(4);
            expect([p._visualizer.getState().target?.name, p._visualizer.startedBy()]).toEqual(['to B', 'bot']);
            until(() => told.length > 0);
            expect([checks, told[0]]).toEqual([[], 'B']);
        });

    it('its goal is not walked in another room, not even to an exit of the same name', () => {
        worlds.B.exits = new Map([['F', { ...worlds.B.exits.get('E'), exit_id: 'F', exitName: 'to B' }]]);
        botTo('to B');
        onTheWay();
        bot().stop();
        PRESS['▶']();
        until(() => told.length > 0);
        stop();
        expect(p.currentRegionId).toBe('B');
        const walkTo = vi.spyOn(p._visualizer, 'walkToTile');
        bot().play(4);
        run(300);
        expect([walkTo.mock.calls, p._visualizer.getState().target]).toEqual([[], null]);
    });

    it('nor in another world with a room of the same name', () => {
        botTo('to B');
        onTheWay();
        bot().stop();
        PRESS['▶']();
        run(300);
        stop();
        worlds.A = room('B');
        move({ targetRegion: 'A' });
        const walkTo = vi.spyOn(p._visualizer, 'walkToTile');
        bot().play(4);
        run(300);
        expect(walkTo.mock.calls).toEqual([]);
    });

    it('nor once it is walked', () => {
        bot().walkTo({ kind: 'tile', region: 'A', x: 3, y: 2 });
        bot().play(4);
        until(() => at() === '3,2' && !p._visualizer.getState().target);
        bot().stop();
        PRESS['▶']();
        run(300);
        stop();
        const walkTo = vi.spyOn(p._visualizer, 'walkToTile');
        bot().play(4);
        run(300);
        expect(walkTo.mock.calls).toEqual([]);
    });

    it.each([['the rules are pending', () => p._haltInputDrivers()], ['its own reset', () => bot().reset()]])(
        'nor after %s', (_n, end) => {
            botTo('to B');
            onTheWay();
            bot().stop();
            PRESS['▶']();
            run(300);
            stop();
            end();
            const walkTo = vi.spyOn(p._visualizer, 'walkToTile');
            bot().play(4);
            run(300);
            expect(walkTo.mock.calls).toEqual([]);
        });

    it('without a list: its Play after an Explore walks the room like ▶', () => {
        explore();
        onTheWay();
        stop();
        bot().play(4);
        expect(p._visualizer.startedBy()).toBe('bot');
        until(() => told.length > 0);
        expect(told[0]).toBe('B');
    });
});

// The Bot with a list never has the walker pick a goal: it could walk out of the room it was sent to.
describe('the real Playback Bot with a list, its leg walked', () => {
    let list;
    /** The Bot walks to the check of A; `count` says whether it hears that the check counts. */
    const walked = async (count) => {
        list = new PlaybackBotUI({
            getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 1, locations: ['chest before B'] }],
            getStaticData: () => ({ regions: new Map([['A', { locations: [{ name: 'chest before B' }] }]]) }),
            getActiveController: () => bot(),
        });
        list.onRegionMove({ targetRegion: 'A' });
        list.play();
        await vi.advanceTimersByTimeAsync(5000);
        expect([at(), checks]).toEqual(['0,0', ['chest before B']]);
        if (count) {
            list.onLocationCheck({ locationName: 'chest before B' });
            await vi.advanceTimersByTimeAsync(0);
            expect(list.getStatusText()).toBe('finished — 1 location visited');
        }
        list.stop();
    };
    const BETWEEN = {
        '▶ and Stop': () => { PRESS['▶'](); run(600); stop(); },
        'Explore and Stop': () => { explore(); run(600); stop(); },
        '▶, still walking': () => { PRESS['▶'](); run(600); },
    };
    const cases = [];
    for (const [state, count] of [['the check unanswered', false], ['the list finished', true]]) {
        for (const between of Object.keys(BETWEEN)) for (const press of ['play', 'step', 'instant']) cases.push([state, between, press, count]);
    }
    it.each(cases)('%s, %s in the panel, then its %s: no step', async (_state, between, press, count) => {
        await walked(count);
        const chest = at();
        BETWEEN[between]();
        const here = at();
        expect(here).not.toBe(chest);
        list[press]();
        await vi.advanceTimersByTimeAsync(5000);
        expect([at(), told]).toEqual([here, []]);
    });

    it('and ▶ in the panel walks on after that', async () => {
        await walked(false);
        BETWEEN['▶ and Stop']();
        list.play();
        await vi.advanceTimersByTimeAsync(1000);
        list.stop();
        PRESS['▶']();
        until(() => told.length > 0);
        expect(told[0]).toBe('B');
    });

    it('also when the rules were pending meanwhile', () => {
        botTo('to B');
        onTheWay();
        p._haltInputDrivers();
        PRESS['▶']();
        run(300);
        stop();
        const here = at();
        bot().play(4);
        run(3000);
        expect([at(), told]).toEqual([here, []]);
    });

    it('the ▶ that got stuck by itself stays stuck', () => {
        botTo('to B');
        onTheWay();
        bot().stop();
        p._haltInputDrivers();
        PRESS['▶']();
        run(300);
        wallsAround(1);
        until(() => p._visualizer.isStuck());
        wallsAround(0);
        const here = at();
        bot().play(4);
        PRESS['▶']();
        run(3000);
        expect([at(), shown()[2]]).toEqual([here, STUCK]);
    });

    it.each([['its reset', () => bot().reset()], ['another rules file', () => {
        eventBus.registerPublisher('stateManager:rawJsonDataLoaded', 'test');
        p._subscribeToRulesData();
        const rawJsonData = { preset_sidecars: { 1: { A: {} } } };
        eventBus.publish('stateManager:rawJsonDataLoaded', { rawJsonData, selectedPlayerInfo: { playerId: '1' } }, 'test');
    }]])('until %s: then its Play walks the room like ▶', (_n, end) => {
        botTo('to B');
        onTheWay();
        bot().stop();
        PRESS['▶']();
        run(300);
        stop();
        end();
        bot().play(4);
        until(() => told.length > 0);
        expect([checks, told[0]]).toEqual([['chest before B'], 'B']);
    });
});

describe('the Loops queue', () => {
    let loops, answers;
    beforeEach(() => {
        loops = makeWired({ startRegion: 'A' }).loopState;
        loops.eventBus = { publish: (e, d) => eventBus.publish(e, d, 'loops'), subscribe: (e, h) => on(e, h) };
        loops._setupEventListeners();
        answers = [];
        on('loops:substrateActionCompleted', (d) => { answers.push(d.completed); loops._handleSubstrateActionCompleted(d); });
    });
    afterEach(() => loops.stopTimeDrain());
    const queue = (action) => { loops.currentAction = { sourceRegion: 'A', ...action }; loops.isProcessing = true; loops._beginDelegatedAction(); };
    const EXPLORE = { type: 'customAction', actionName: 'explore' };

    it('its Explore: Stop pauses it and ▶ takes it on, as before', () => {
        p.fogEnabled = true;
        p.seenTilesByRegion.set('A', new Set(['8,2', '1,2']));
        queue(EXPLORE);
        onTheWay();
        stop();
        const { target } = p._visualizer.getState();
        expect([p._loopsDrivenAction?.actionName, !!target]).toEqual(['explore', true]);
        PRESS['▶']();
        expect(p._visualizer.getState().target).toEqual(target);
        until(() => answers.length > 0);
        expect([answers, told]).toEqual([[true], []]);
    });

    it('its Explore stops beside an exit it has not seen, and answers once', () => {
        p.fogEnabled = true;
        p.seenTilesByRegion.set('A', new Set(ALL.filter((k) => k !== '8,2')));
        queue(EXPLORE);
        until(() => answers.length > 0);
        run(5000);
        expect([at(), told, answers]).toEqual(['7,2', [], [true]]);
    });

    it.each([['in one piece', (k) => k !== '4,2'], ['in several', (k) => ['8,2', '1,2'].includes(k)]])('a walk of the queue that ended, %s, leaves ▶ as it was: it picks no goal', (_n, seen) => {
        p.fogEnabled = true;
        p.seenTilesByRegion.set('A', new Set(ALL.filter(seen)));
        queue(EXPLORE);
        until(() => answers.length > 0);
        expect([answers, p._loopsDrivenAction]).toEqual([[true], null]);
        stop();
        const here = at();
        PRESS['▶']();
        run(3000);
        expect([at(), told]).toEqual([here, []]);
    });
});
