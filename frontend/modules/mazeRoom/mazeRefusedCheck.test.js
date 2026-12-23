/**
 * walker-refused-check (⚖ the maintainer 2026-12-22): an automatic walk remembers only checks the app really gave. It tries a
 * refused one again once its rule holds, not before. Real: the panel, its walker, the event bus. The state manager is played
 * here: it gives a check only while `holds`, and answers with a snapshot and then the ping, as the worker does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { createWorld, setEntrance, setItem, setTile, TILE_FLOOR, TILE_WALL } from './mazeRoomEngine.js';

/** A corridor of six cells, in at 0, the check at 2. */
function corridor(items = true) {
    const world = createWorld(6, 2, { itemLib: { gem: { name: 'Gem' } }, obstacleLib: {}, exits: [] });
    for (let x = 0; x < 6; x++) { setTile(world, x, 0, TILE_FLOOR); setTile(world, x, 1, TILE_WALL); }
    setEntrance(world, 0, 0);
    if (items) { setItem(world, 2, 0, 'gem'); world.itemLocationNames = new Map([['2,0', 'loc']]); }
    return world;
}

let panel, ap, sent, holds, connected;
const snapshot = () => ({ inventory: { ...ap.inventory }, checkedLocations: [...ap.checked],
    locationReachability: { loc: ap.checked.includes('loc') ? 'checked' : holds ? 'reachable' : 'unreachable' } });
const say = () => eventBus.publish('stateManager:snapshotUpdated', { snapshot: snapshot() }, 'stateManager');
/** The answer to everything sent: the snapshot, then the ping's. */
const answer = async () => { say(); for (let i = 0; i < 4; i++) await Promise.resolve(); };
/** The rule turns to `yes`; an item comes with it, as in play. */
const turn = (yes) => { holds = yes; ap.inventory = { ...ap.inventory, key: (ap.inventory.key ?? 0) + 1 }; say(); };
const walker = () => panel._visualizer;
const at = () => panel.state.player_pos.x;
const key = (k) => panel._handleKeydown({ key: k, preventDefault() {} });
const until = (busy) => { let i = 0; for (; i < 60 && busy(); i++) walker().step(); return i; };

function mount() {
    panel?.destroy();
    panel = new MazeRoomUI(null, {});
    panel.rootElement = { focus() {}, querySelector: () => null };
    panel.render = () => {};
    [ap, sent, holds, connected] = [{ inventory: {}, checked: [] }, [], false, false];
    panel.applyLoadedRegion({ region_id: 'R', world: corridor() });
}
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
    _testOnly_resetModuleState();
    for (const [event, module] of [['stateManager:snapshotUpdated', 'stateManager'], ['stateManager:rawJsonDataLoaded', 'stateManager'], ['playback:snapshotUpdated', 'mazeRoom'], ['loops:substrateActionCompleted', 'mazeRoom']]) eventBus.registerPublisher(event, module);
    vi.spyOn(stateManagerProxySingleton, 'pingWorker').mockImplementation(() => Promise.resolve());
    vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockImplementation(snapshot);
    vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockImplementation(snapshot);
    vi.spyOn(centralRegistry, 'getPublicFunction').mockImplementation((module, name) => (module === 'client' && name === 'isConnected' ? () => connected : null));
    vi.spyOn(MazeRoomUI.prototype, 'apis', 'get').mockReturnValue({ dispatcher: { publish: (name, d) => {
        if (!/locationCheck$/.test(name)) return;
        sent.push(d.locationName);
        if (holds && !connected && !ap.checked.includes(d.locationName)) ap.checked.push(d.locationName);
    } } });
    mount();
});
afterEach(() => { panel.destroy(); panel = null; vi.useRealTimers(); vi.restoreAllMocks(); });

const play = () => panel._playByHand('instant');
const explore = () => {
    panel.fogEnabled = true;
    panel.seenTilesByRegion.clear();
    panel._expandFogVisibility(panel._computeVisibleAt(panel.state.player_pos));
    panel._onExploreButtonClick();
    until(() => panel._directExploreActive);
    walker().stop();
};
const WAYS = {
    'by hand': () => { for (let i = 0; i < 3; i++) key('ArrowRight'); },
    Play: play,
    'a walk to it': () => { panel._handleWalkToCommand({ kind: 'tile', x: 2, y: 0 }); until(() => walker().getState().target); },
    Explore: explore,
    'a queue block': () => { panel._onLoopsSubstrateActionBegan({ action: { sourceRegion: 'R', type: 'locationCheck', locationName: 'loc' } }); until(() => panel._loopsDrivenAction); walker().stop(); },
};
const BACK = {
    'Reset Player': () => panel._onResetPlayerClick(),
    'leaving and coming back': () => { panel.applyLoadedRegion({ region_id: 'S', world: corridor(false) }); panel.applyLoadedRegion({ region_id: 'R', world: corridor() }); },
    "the bar's Reset": () => panel._onPlaybackResetClick(),
};
const CASES = Object.keys(BACK).flatMap((b) => Object.keys(WAYS).flatMap((one) => Object.keys(WAYS).map((two) => [b, one, two])));

describe('a check refused at the first step, its rule holds later', () => {
    it.each(CASES)('%s; first %s, then %s: sent once more and given', async (back, one, two) => {
        WAYS[one]();
        await answer();
        walker().stop();
        expect([sent, ap.checked, !!panel._loopsDrivenAction]).toEqual([['loc'], [], false]);
        turn(true);
        BACK[back]();
        await answer();
        // ▶ leaves the walker to the queue after a block of it; the block before is no goal of its own
        if (one === 'a queue block' && two === 'Play') walker().pickOwnGoals();
        WAYS[two]();
        await answer();
        expect([sent, ap.checked, !!panel._loopsDrivenAction, panel._directExploreActive]).toEqual([['loc', 'loc'], ['loc'], false, false]);
        expect([...walker().getState().checkedLocations]).toEqual(two === 'by hand' && back === "the bar's Reset" ? [] : two === 'by hand' && one === 'by hand' ? [] : ['loc']);
    });
});

describe('while the rule does not hold', () => {
    it('Play and Explore end, again and again, and send nothing more', async () => {
        for (const way of [play, explore, play, explore, play]) {
            way();
            await answer();
            panel._onResetPlayerClick();
        }
        expect([sent, panel._directExploreActive, walker().isRunning()]).toEqual([['loc'], false, false]);
        panel._visualizer.pickOwnGoals();
        play();
        expect([sent.length, walker().isCompleted(), at()]).toEqual([1, true, 0]); // not a step toward it
    });
    it('a refused check is no check made, neither for the walk nor for who listens to it', async () => {
        play();
        expect([...walker().getState().checkedLocations]).toEqual([]);
        await answer();
        expect([...walker().getState().checkedLocations]).toEqual([]);
        turn(true);
        expect(walker().isCompleted()).toBe(false); // "Done." goes: there is a goal again
        expect(at()).toBe(2); // the walk ended on the very cell: it is stepped off and on again
        play();
        expect([sent.length, at()]).toEqual([2, 2]);
        await answer();
        expect([...walker().getState().checkedLocations]).toEqual(['loc']);
    });
    it('"Done." goes with the rule alone, no item needed, and only once', async () => {
        play();
        await answer();
        play();
        expect(walker().isCompleted()).toBe(true);
        holds = true;
        say();
        expect(walker().isCompleted()).toBe(false);
        walker()._completed = true;
        say();
        expect(walker().isCompleted()).toBe(true);
    });
});

it('a walk to the check the player stands on steps off and on for it, once its rule holds; else it has nothing to do', async () => {
    WAYS['a walk to it']();
    await answer();
    const turns = walker().getState().turn;
    WAYS['a walk to it']();
    expect([sent.length, walker().getState().turn, walker().isStuck()]).toEqual([1, turns, false]);
    turn(true);
    WAYS['a walk to it']();
    await answer();
    expect([sent.length, walker().getState().turn - turns, at(), ap.checked]).toEqual([2, 2, 2, ['loc']]);
});

describe('the answer goes back and forth', () => {
    /** The app takes nothing, whatever the rule says (something on the way swallowed the check). */
    const swallow = () => { MazeRoomUI.prototype.apis.dispatcher.publish = (name, d) => { if (/locationCheck$/.test(name)) sent.push(d.locationName); }; };
    it('holds, refused, does not, holds: no second try, and Play ends each time', async () => {
        swallow();
        for (const yes of [true, false, true, false, true]) {
            turn(yes);
            play();
            await answer();
            panel._onResetPlayerClick();
        }
        expect([sent.length, walker().isRunning()]).toEqual([1, false]);
    });
    it('does not, refused, holds, refused, does not, holds: two tries, and no third', async () => {
        swallow();
        for (const yes of [false, true, false, true, false, true]) {
            turn(yes);
            play();
            await answer();
            panel._onResetPlayerClick();
        }
        expect([sent.length, walker().isRunning()]).toEqual([2, false]);
    });
});

describe('a rules file is loaded, with no Reset', () => {
    it.each([['given', true], ['refused', false]])('a check of the same name, %s in the world before, is walked to and told again', async (_n, first) => {
        holds = first;
        until(() => sent.length === 0);
        await answer();
        until(() => !walker()._completed && !walker()._stuck);
        expect([sent, ap.checked]).toEqual([['loc'], first ? ['loc'] : []]);
        ap = { inventory: {}, checked: [] };
        holds = false; // so a refused one is tried as new, not because its rule has come to hold
        eventBus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: null }, 'stateManager');
        panel.applyLoadedRegion({ region_id: 'R', world: corridor() });
        say();
        for (let i = 0; i < 20 && sent.length < 2; i++) { panel._playByHand('step'); await answer(); }
        expect(sent).toEqual(['loc', 'loc']);
    });
});

describe('on a server', () => {
    it('a slow one: the wait ends, the check is not sent again when its rule holds, and a late answer counts', async () => {
        connected = true;
        play();
        expect([sent.length, walker().isWaiting()]).toEqual([1, true]);
        vi.advanceTimersByTime(10000);
        await answer();
        turn(true);
        panel._onResetPlayerClick();
        play();
        await answer();
        expect([sent.length, [...walker().getState().checkedLocations]]).toEqual([1, []]);
        ap.checked.push('loc');
        say();
        expect([sent.length, [...walker().getState().checkedLocations]]).toEqual([1, ['loc']]);
    });
    it('the connection goes before the answer: not sent again', async () => {
        connected = true;
        play();
        walker().settleAllChecks();
        turn(true);
        panel._onResetPlayerClick();
        play();
        expect(sent.length).toBe(1);
    });
});

it('a worker that does not answer the ping has refused nothing', async () => {
    stateManagerProxySingleton.pingWorker = () => Promise.reject(new Error('gone'));
    play();
    for (let i = 0; i < 4; i++) await Promise.resolve();
    turn(true);
    panel._onResetPlayerClick();
    play();
    expect(sent.length).toBe(1);
});
