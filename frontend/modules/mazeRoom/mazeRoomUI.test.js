import { describe, it, expect, beforeEach, vi } from 'vitest';

import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { ActionQueue, ActionState } from '../shared/actionQueue/index.js';
import {
    ACTION_MOVE, ACTION_WAIT, ACTION_LOCATION_CHECK,
    moveEntry, waitEntry, locationCheckEntry,
} from './mazeKeys.js';
import {
    getSavedQueues,
    saveQueue,
    _testOnly_clearAll as _resetSavedQueueStore,
} from '../loops/savedQueueStore.js';
import { hashRulesData, clearRulesHashCache } from '../shared/rulesHash.js';
import {
    TILE_WALL, createWorld, setObstacle, setTile,
} from './mazeRoomEngine.js';
import { mazeWorldDigest } from './mazeQueueExecutor.js';
import { TILE_PX } from './mazeRoomRender.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import eventBus from '../../app/core/eventBus.js';
import { PLAYBACK_WALK_FAILED_EVENT } from '../procgenCore/playbackEvents.js';

/**
 * Put entries through the panel's live queue as if they had RUN, without the
 * executor's side effects: add, then advance the cursor. The visit recorder
 * slices the DONE region (`snapshot().entries` up to the cursor), so a test
 * that only `add`s would record nothing.
 */
function runEntries(panel, entries) {
    for (const entry of entries) {
        panel._mazeQueue.add(entry);
        panel._mazeQueue.advance();
    }
}

// Vitest runs under the 'node' environment (no DOM). The panel's
// constructor guards document access for exactly this reason — these
// tests verify the non-rendering behaviour. DOM rendering checks are
// deferred to browser smoke tests.

// --- Fixture helpers ---

// Minimal tile-grid world the panel can read without a real generation
// pass. Shape mirrors what mazeRoomEngine produces (exits/items as
// Maps keyed in the panel's expected style; world.entrance for
// createState; world.{width,height} for fog visibility bounds).
function makeWorld({
    width = 8,
    height = 6,
    entrance = { x: 0, y: 0 },
    exits = [],
    items = [],
    obstacles = [],
    obstacleLib = {},
} = {}) {
    return {
        width,
        height,
        tiles: new Int8Array(width * height), // all floor
        entrance,
        exits: new Map(exits.map((e) => [e.exit_id, e])),
        items: new Map(items.map((i) => [`${i.x},${i.y}`, i.id])),
        obstacles: new Map(obstacles.map((o) => [`${o.x},${o.y}`, o.id])),
        obstacleLib,
        itemLocationNames: new Map(items.filter((i) => i.locationName)
            .map((i) => [`${i.x},${i.y}`, i.locationName])),
    };
}

// discoveryStateSingleton is a module-level singleton — clear its
// internal sets between tests so prior runs' marks don't leak. Inject
// a no-op eventBus because the discover* mutators early-return when
// eventBus is null.
function resetDiscoverySingleton() {
    discoveryStateSingleton.discoveredRegions.clear();
    discoveryStateSingleton.discoveredLocations.clear();
    discoveryStateSingleton.discoveredExits.clear();
    discoveryStateSingleton.eventBus = { publish: () => {} };
}

describe('MazeRoomUI — skeleton', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
    });

    it('constructs without DOM and starts with empty state', () => {
        const panel = new MazeRoomUI(null, {});
        expect(panel.rootElement).toBeNull();
        expect(panel.world).toBeNull();
        expect(panel.state).toBeNull();
        expect(panel.currentRegionId).toBeNull();
        expect(panel.fogEnabled).toBe(false);
        expect(panel.seenTilesByRegion.size).toBe(0);
    });

    it('discoveryModeActive defaults to false in headless tests', () => {
        // getDiscoverySettings() throws or returns nothing when the
        // discovery module hasn't been initialized — the constructor
        // catches and falls through with the default.
        const panel = new MazeRoomUI(null, {});
        expect(panel.discoveryModeActive).toBe(false);
    });
});

describe('MazeRoomUI — discovery population (fog opt-out)', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    it('marks every location and exit on region entry when world.fogEnabled is false', () => {
        const panel = new MazeRoomUI(null, {});
        panel.fogEnabled = false;
        const world = makeWorld({
            exits: [
                { exit_id: 'east', x: 5, y: 3, side: 'E', exitName: 'east_to_cave', targetRegion: 'Cave' },
                { exit_id: 'west', x: 0, y: 3, side: 'W', exitName: 'west_to_castle', targetRegion: 'Castle' },
            ],
            items: [
                { x: 2, y: 2, id: 'sword', locationName: 'Slay Yorgle' },
                { x: 4, y: 4, id: 'key_red', locationName: 'Bridge Key' },
            ],
        });
        world.fogEnabled = false;
        panel.applyLoadedRegion({ region_id: 'Overworld', world, arrivedFrom: null });

        expect(discoveryStateSingleton.isLocationDiscovered('Slay Yorgle')).toBe(true);
        expect(discoveryStateSingleton.isLocationDiscovered('Bridge Key')).toBe(true);
        expect(discoveryStateSingleton.isExitDiscovered('Overworld', 'east_to_cave')).toBe(true);
        expect(discoveryStateSingleton.isExitDiscovered('Overworld', 'west_to_castle')).toBe(true);
    });

    it('does not crash on a region with no items / exits', () => {
        const panel = new MazeRoomUI(null, {});
        panel.fogEnabled = false;
        expect(() => {
            panel.applyLoadedRegion({
                region_id: 'Empty',
                world: makeWorld({}),
                arrivedFrom: null,
            });
        }).not.toThrow();
    });

    it('subsequent fog-opt-out regions accumulate discoveries (does not clear prior marks)', () => {
        const panel = new MazeRoomUI(null, {});
        panel.fogEnabled = false;
        const worldA = makeWorld({
            items: [{ x: 1, y: 1, id: 'x', locationName: 'Loc A' }],
        });
        worldA.fogEnabled = false;
        panel.applyLoadedRegion({ region_id: 'A', world: worldA, arrivedFrom: null });
        const worldB = makeWorld({
            items: [{ x: 2, y: 2, id: 'y', locationName: 'Loc B' }],
        });
        worldB.fogEnabled = false;
        panel.applyLoadedRegion({ region_id: 'B', world: worldB, arrivedFrom: null });
        expect(discoveryStateSingleton.isLocationDiscovered('Loc A')).toBe(true);
        expect(discoveryStateSingleton.isLocationDiscovered('Loc B')).toBe(true);
    });
});

describe('MazeRoomUI — arrival position on region load', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    it('T2b F4 — the container\'s \'show\' reaches onPanelShow (render + focus)', () => {
        const handlers = {};
        const panel = new MazeRoomUI({ on: (ev, fn) => { handlers[ev] = fn; } }, {});
        panel.onPanelShow = vi.fn();
        expect(typeof handlers.show).toBe('function');
        handlers.show();
        expect(panel.onPanelShow).toHaveBeenCalledTimes(1);
    });

    it('T2b F4 — the focus waits until the root is DISPLAYED (a hidden root refuses focus)', () => {
        vi.useFakeTimers();
        try {
            const panel = new MazeRoomUI(null, {});
            let shown = false;
            const el = { getClientRects: () => (shown ? [{}] : []), focus: vi.fn() };
            panel.rootElement = el;
            panel._focusWhenVisible();
            expect(el.focus).not.toHaveBeenCalled();
            shown = true;
            vi.advanceTimersByTime(60);
            expect(el.focus).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });

    /**
     * ⛓ T2b F2 — a keypress whose step crosses into another region loads it
     * SYNCHRONOUSLY (procgenPlayer → maze:loadRegion → applyLoadedRegion,
     * which clears the queue) inside the queue's own stepOne. The next
     * keypress threw "atIndex 0 is inside the done region (cursor 1)" on the
     * box. Driven here by an executor that performs the load itself.
     */
    it('T2b F2 — a keypress that crosses regions leaves the queue {0,0}, and the NEXT keypress does not throw', () => {
        const panel = new MazeRoomUI(null, {});
        const worldOf = () => makeWorld({
            entrance: { x: 4, y: 3 },
            exits: [{ exit_id: 'east', x: 7, y: 3, side: 'E', targetRegion: 'B' }],
        });
        panel.applyLoadedRegion({ region_id: 'A', world: worldOf(), arrivedFrom: null });
        let crossings = 0;
        panel._runEntry = () => {
            crossings += 1;
            panel.applyLoadedRegion({ region_id: 'B', world: worldOf(), arrivedFrom: null });
        };
        const key = (k) => panel._handleKeydown({ key: k, preventDefault: () => {} });
        key('ArrowRight');
        expect(crossings).toBe(1);
        expect({ cursor: panel._mazeQueue.cursor, length: panel._mazeQueue.length }).toEqual({ cursor: 0, length: 0 });
        expect(() => key('ArrowLeft')).not.toThrow();
        expect(crossings).toBe(2);
    });

    it('spawns at the entrance when arrivedFrom is null', () => {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A',
            world: makeWorld({
                entrance: { x: 4, y: 3 },
                exits: [{ exit_id: 'east', x: 7, y: 3, side: 'E', targetRegion: 'B' }],
            }),
            arrivedFrom: null,
        });
        expect(panel.state.player_pos).toEqual({ x: 4, y: 3 });
    });

    it('spawns at the arrivedFrom exit tile, not the entrance', () => {
        // Back-traversal regression: when the parent's exit and
        // entrance differ (always, except by coincidence), arriving
        // back via the parent's east-side exit must land on (7,3),
        // not on the geometric center entrance (4,3).
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A',
            world: makeWorld({
                entrance: { x: 4, y: 3 },
                exits: [{ exit_id: 'east', x: 7, y: 3, side: 'E', targetRegion: 'B' }],
            }),
            arrivedFrom: { exit_id: 'east' },
        });
        expect(panel.state.player_pos).toEqual({ x: 7, y: 3 });
    });

    /**
     * ⛓ T2b F1 — a return from a region whose world links no reverse exits
     * (a placed Seedling room in the shuffled spiral) names ITS OWN exit
     * (`exit_S`), which no maze exit has. The maze lands on the exit leading
     * back to `source_region`, not on the entrance (a pocket in region_1_0).
     */
    it('an exit_id that names nothing here + source_region → the exit leading back to the source', () => {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A',
            world: makeWorld({
                entrance: { x: 4, y: 3 },
                exits: [
                    { exit_id: 'exit_0', x: 7, y: 3, side: 'E', targetRegion: 'B' },
                    { exit_id: 'exit_1', x: 0, y: 4, side: 'W', targetRegion: 'SEED' },
                ],
            }),
            arrivedFrom: { exit_id: 'exit_S', source_region: 'SEED' },
        });
        expect(panel.state.player_pos).toEqual({ x: 0, y: 4 });
    });

    it('…and with no exit leading back, the entrance stands', () => {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A',
            world: makeWorld({
                entrance: { x: 4, y: 3 },
                exits: [{ exit_id: 'exit_0', x: 7, y: 3, side: 'E', targetRegion: 'B' }],
            }),
            arrivedFrom: { exit_id: 'exit_S', source_region: 'SEED' },
        });
        expect(panel.state.player_pos).toEqual({ x: 4, y: 3 });
    });

    /**
     * ⛓ seedling-pipeline T4 (finding 3) — `arrivedFromExitId` was READ (the
     * hazard reset's arrival door, the saved-queue filters) and ASSIGNED
     * NOWHERE, so every hazard reset sent the player to the entrance and every
     * replay filter asked for the 'entrance' recordings.
     *
     * ⛔ TWO READERS, TWO KEYS. The saved-queue filters compare against the
     * STORE's key, which is the recording's `arrivedFrom.exit_id ?? 'entrance'`
     * (`loops/blockIdentity.arrivalKeyOf` mirrors it exactly). So
     * `arrivedFromExitId` is that raw key. The hazard reset wants the DOOR the
     * player came in by, which is what `resolveMazeArrival` placed them on;
     * that is `arrivalDoorId`, and in an unlinked world the two differ.
     */
    const twoExitWorld = () => makeWorld({
        entrance: { x: 4, y: 3 },
        exits: [
            { exit_id: 'exit_0', x: 7, y: 3, side: 'E', targetRegion: 'B' },
            { exit_id: 'exit_1', x: 0, y: 4, side: 'W', targetRegion: 'SEED' },
        ],
    });

    it('⛔ a load arriving through an exit → the hazard reset\'s door is THAT exit', () => {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({ region_id: 'A', world: twoExitWorld(), arrivedFrom: { exit_id: 'exit_0' } });
        expect(panel.arrivedFromExitId).toBe('exit_0');
        expect(panel.arrivalDoorId).toBe('exit_0');
        expect(panel._resolveHazardEntranceTile()).toEqual({ x: 7, y: 3 });
        // the recording and the readers key on the same string
        expect(panel._visitRecording.arrivalExitId).toBe(panel.arrivedFromExitId);
    });

    it('⛔ …through the source_region arm: the door is the exit it resolved to; the key stays the store\'s', () => {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A', world: twoExitWorld(), arrivedFrom: { exit_id: 'exit_S', source_region: 'SEED' },
        });
        expect(panel.arrivalDoorId).toBe('exit_1');
        expect(panel._resolveHazardEntranceTile()).toEqual({ x: 0, y: 4 });
        expect(panel.arrivedFromExitId).toBe('exit_S');
        expect(panel._visitRecording.arrivalExitId).toBe('exit_S');
    });

    it('a load with no arrival (or none that resolves) clears both: the entrance, and the "entrance" key', () => {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({ region_id: 'A', world: twoExitWorld(), arrivedFrom: { exit_id: 'exit_0' } });
        panel.applyLoadedRegion({ region_id: 'A', world: twoExitWorld(), arrivedFrom: null });
        expect(panel.arrivedFromExitId).toBeNull();
        expect(panel.arrivalDoorId).toBeNull();
        expect(panel._resolveHazardEntranceTile()).toEqual({ x: 4, y: 3 });
        expect(panel._visitRecording.arrivalExitId).toBe('entrance');
        panel.applyLoadedRegion({
            region_id: 'A', world: twoExitWorld(), arrivedFrom: { exit_id: 'nowhere', source_region: 'nowhere' },
        });
        expect(panel.arrivalDoorId).toBeNull();
        expect(panel._resolveHazardEntranceTile()).toEqual({ x: 4, y: 3 });
    });

    it('the visualizer mirroring callback does not clobber the arrival pos', () => {
        // The bug was: visualizer.setWorld would reset its internal
        // _state to createState(world) (= entrance), then notify the
        // panel's _onVisualizerChange callback which mirrored that
        // back into panel.state.player_pos. The fix threads spawnAt
        // through to the visualizer; this test asserts that after the
        // load completes, panel.state.player_pos is still the arrival
        // tile, not the entrance.
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A',
            world: makeWorld({
                entrance: { x: 4, y: 3 },
                exits: [{ exit_id: 'east', x: 7, y: 3, side: 'E', targetRegion: 'B' }],
            }),
            arrivedFrom: { exit_id: 'east' },
        });
        // Invoke the visualizer-change handler directly to simulate
        // the post-setWorld _notifyChange firing in the runtime.
        panel._onVisualizerChange();
        expect(panel.state.player_pos).toEqual({ x: 7, y: 3 });
    });
});

describe('MazeRoomUI — walkTo command resolution', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    function panelWithLoadedWorld() {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A',
            world: makeWorld({
                entrance: { x: 4, y: 3 },
                exits: [
                    { exit_id: 'east_id', x: 7, y: 3, side: 'E', exitName: 'east_to_b', targetRegion: 'B' },
                ],
                items: [
                    { x: 2, y: 2, id: 'sword', locationName: 'Slay Yorgle' },
                    { x: 5, y: 4, id: 'key_red', locationName: 'Bridge Key' },
                ],
            }),
            arrivedFrom: null,
        });
        // Capture walkToTile invocations on the visualizer the panel
        // built. The visualizer is real but we don't tick — only the
        // resolution side is under test here.
        const calls = [];
        panel._visualizer.walkToTile = (arg) => calls.push(arg);
        return { panel, calls };
    }

    it('resolves a kind: location target via world.itemLocationNames', () => {
        const { panel, calls } = panelWithLoadedWorld();
        panel._handleWalkToCommand({ kind: 'location', name: 'Bridge Key' });
        expect(calls).toEqual([{ x: 5, y: 4, name: 'Bridge Key', by: 'bot' }]);
    });

    it('resolves a kind: exit target by exit_id (Map key)', () => {
        const { panel, calls } = panelWithLoadedWorld();
        panel._handleWalkToCommand({ kind: 'exit', name: 'east_id' });
        expect(calls).toEqual([{ x: 7, y: 3, name: 'east_id', by: 'bot' }]);
    });

    it('resolves a kind: exit target by exitName fallback', () => {
        const { panel, calls } = panelWithLoadedWorld();
        // Caller passed the AP-side exit name rather than the exit_id.
        panel._handleWalkToCommand({ kind: 'exit', name: 'east_to_b' });
        expect(calls).toEqual([{ x: 7, y: 3, name: 'east_to_b', by: 'bot' }]);
    });

    it('drops unknown location names without throwing', () => {
        const { panel, calls } = panelWithLoadedWorld();
        expect(() => {
            panel._handleWalkToCommand({ kind: 'location', name: 'Nonexistent' });
        }).not.toThrow();
        expect(calls).toEqual([]);
    });

    it('drops unknown exit names without throwing', () => {
        const { panel, calls } = panelWithLoadedWorld();
        expect(() => {
            panel._handleWalkToCommand({ kind: 'exit', name: 'no_such_exit' });
        }).not.toThrow();
        expect(calls).toEqual([]);
    });

    it('a bot walkTo that sticks is reported to the bot as playback:walkFailed, in the walker\'s own words, once', () => {
        // Refactor (tutorial-bugs): the Maze Room's "no path … under current
        // inventory" used to stay in the room's log while the bot kept saying
        // "walking to …"; the walk rows waited out a 60 s freeze to notice.
        const { panel } = panelWithLoadedWorld();
        delete panel._visualizer.walkToTile; // the real one, on the prototype
        panel._visualizer._planTilePath = () => null; // the tile cannot be planned
        const published = [];
        const spy = vi.spyOn(eventBus, 'publish').mockImplementation((name, data) => { published.push([name, data]); });
        try {
            panel._handleWalkToCommand({ kind: 'location', name: 'Bridge Key' });
            panel._onVisualizerChange(); // a later tick: already reported
        } finally {
            spy.mockRestore();
        }
        const failed = published.filter(([name]) => name === PLAYBACK_WALK_FAILED_EVENT).map(([, d]) => d);
        expect(failed).toHaveLength(1);
        expect(failed[0].substrate).toBe('maze');
        expect(failed[0].target).toEqual({ kind: 'location', name: 'Bridge Key' });
        expect(failed[0].reason).toMatch(/^walkToTile: no path from \(\d+,\d+\) to \(5,4\) under current inventory\.$/);
    });

    it('drops walkTo when no world is loaded (early call)', () => {
        const panel = new MazeRoomUI(null, {});
        const calls = [];
        panel._visualizer.walkToTile = (arg) => calls.push(arg);
        expect(() => {
            panel._handleWalkToCommand({ kind: 'location', name: 'whatever' });
        }).not.toThrow();
        expect(calls).toEqual([]);
    });

    it('resolves a kind: tile target when region matches the loaded one', () => {
        const { panel, calls } = panelWithLoadedWorld();
        panel._handleWalkToCommand({ kind: 'tile', region: 'A', x: 5, y: 7 });
        expect(calls).toEqual([{ x: 5, y: 7, name: null, by: 'bot' }]);
    });

    it('drops a kind: tile target whose region does not match the loaded one', () => {
        const { panel, calls } = panelWithLoadedWorld();
        // Stale dispatch mid-region-transition: the bot computed (x, y)
        // for region B but a load-region race left the panel still on A.
        // Walking to those coords in A's world would land on the wrong
        // tile, so the panel must drop instead.
        panel._handleWalkToCommand({ kind: 'tile', region: 'B', x: 5, y: 7 });
        expect(calls).toEqual([]);
    });

    it('drops a kind: tile target with non-finite coords', () => {
        const { panel, calls } = panelWithLoadedWorld();
        panel._handleWalkToCommand({ kind: 'tile', region: 'A', x: NaN, y: 7 });
        panel._handleWalkToCommand({ kind: 'tile', region: 'A', x: 5, y: undefined });
        expect(calls).toEqual([]);
    });
});

describe('MazeRoomUI — playback controller adapter', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    it('getPlaybackController returns a stable object exposing the substrate-neutral interface', () => {
        const panel = new MazeRoomUI(null, {});
        const c1 = panel.getPlaybackController();
        const c2 = panel.getPlaybackController();
        expect(c1).toBe(c2);  // cached
        for (const m of ['play', 'stop', 'step', 'instant', 'reset', 'setRate', 'walkTo']) {
            expect(typeof c1[m]).toBe('function');
        }
    });

    it('controller methods delegate to the visualizer', () => {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A', world: makeWorld({}), arrivedFrom: null,
        });
        const calls = [];
        // Replace visualizer methods with recorders.
        panel._visualizer.play       = (rateHz, { by } = {}) => calls.push(['play', rateHz, by]);
        panel._visualizer.stop       = () => calls.push(['stop']);
        panel._visualizer.step       = ({ by } = {}) => calls.push(['step', by]);
        panel._visualizer.instant    = ({ by } = {}) => calls.push(['instant', by]);
        panel._visualizer.freshStart = () => calls.push(['freshStart']);
        panel._visualizer.setRate    = (rateHz) => calls.push(['setRate', rateHz]);
        panel._visualizer.walkToTile = (arg) => calls.push(['walkToTile', arg]);
        const c = panel.getPlaybackController();
        c.play(8);
        c.stop();
        c.step();
        c.instant();
        c.reset();
        c.setRate(12);
        // walkTo goes through _handleWalkToCommand → resolution → walkToTile.
        c.walkTo({ kind: 'tile', region: 'A', x: 1, y: 1 });
        expect(calls).toEqual([
            ['play', 8, 'bot'],
            ['stop'],
            ['step', 'bot'],
            ['instant', 'bot'],
            ['freshStart'],
            ['setRate', 12],
            ['walkToTile', { x: 1, y: 1, name: null, by: 'bot' }],
        ]);
    });
});

describe('MazeRoomUI — M2 Playback departure crossing', () => {
    let published;
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
        published = [];
        MazeRoomUI.setModuleApis({
            dispatcher: {
                publish: (topic, payload, options) => published.push({ topic, payload, options }),
            },
            eventBus: { publish: () => {}, subscribe: () => {}, unsubscribe: () => {} },
        });
    });

    // Region A with a single east exit at (7,3); player enters beside it, at (6,3).
    function panelAtExitRegion() {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A',
            world: makeWorld({
                entrance: { x: 6, y: 3 },
                exits: [
                    { exit_id: 'east_id', x: 7, y: 3, side: 'E', exitName: 'east_to_b', targetRegion: 'B' },
                ],
            }),
            arrivedFrom: null,
        });
        // The departure ISSUES a regionMove directly (mirroring TA) rather
        // than driving the visualizer — the interior replay already advanced
        // the panel engine state to the exit. Re-walking via the visualizer
        // would double-walk from its stale entrance position. Spy walkToTile
        // to prove we DON'T touch it.
        panel._visualizer.walkToTile = vi.fn();
        return panel;
    }

    it('empty-interior recording issues the departure regionMove directly', () => {
        const panel = panelAtExitRegion();
        const started = panel._replaySavedActions([], { departureExitId: 'east_id' });
        expect(started).toBe(true);
        // Issued the region transition straight from the engine state — with
        // fromLoop:true so the parked block's queued regionMove isn't
        // duplicated — and did NOT re-walk the visualizer.
        const move = published.find((p) => p.topic === 'user:regionMove');
        expect(move).toBeTruthy();
        expect(move.payload).toMatchObject({
            sourceRegion: 'A', targetRegion: 'B', exitName: 'east_to_b', fromLoop: true,
        });
        expect(panel._visualizer.walkToTile).not.toHaveBeenCalled();
    });

    it('resolves the exit by exitName as well as exit_id', () => {
        const panel = panelAtExitRegion();
        panel._crossRecordedDeparture('east_to_b');
        const move = published.find((p) => p.topic === 'user:regionMove');
        expect(move?.payload).toMatchObject({ targetRegion: 'B', fromLoop: true });
    });

    it('returns false when there is nothing to replay and no departure', () => {
        const panel = panelAtExitRegion();
        expect(panel._replaySavedActions([], {})).toBe(false);
        expect(published.find((p) => p.topic === 'user:regionMove')).toBeFalsy();
    });

    it('drops a departure with an unresolvable exit id without dispatching', () => {
        const panel = panelAtExitRegion();
        expect(panel._crossRecordedDeparture('no_such_exit')).toBe(false);
        expect(published.find((p) => p.topic === 'user:regionMove')).toBeFalsy();
    });

    it('crosses the departure only AFTER the interior replay drains', () => {
        vi.useFakeTimers();
        try {
            const panel = panelAtExitRegion();
            const order = [];
            let remaining = 2;
            panel._replayTickMs = 1;
            // Inject a fake queue so we drive the replay driver deterministically
            // without executing real move side effects.
            panel._mazeQueue = {
                add: (entry) => entry, // the real queue returns what it stored
                cursor: 0,
                isExhausted: () => remaining <= 0,
                stepOne: () => {
                    remaining -= 1;
                    order.push('step');
                    return { state: ActionState.COMPLETED, error: null };
                },
                drainPending: () => {},
            };
            panel._crossRecordedDeparture = vi.fn(() => { order.push('cross'); return true; });

            const started = panel._replaySavedActions(
                [moveEntry('E'), moveEntry('E')],
                { departureExitId: 'east_id' },
            );
            expect(started).toBe(true);
            // Interior still draining — departure not issued yet.
            expect(panel._crossRecordedDeparture).not.toHaveBeenCalled();

            vi.advanceTimersByTime(10);
            expect(panel._crossRecordedDeparture).toHaveBeenCalledTimes(1);
            expect(panel._crossRecordedDeparture).toHaveBeenCalledWith('east_id');
            // Departure crossed strictly after both interior steps ran.
            expect(order).toEqual(['step', 'step', 'cross']);
        } finally {
            vi.useRealTimers();
        }
    });

    it('instant drains the interior + crosses the departure synchronously (M3, no clock)', () => {
        const panel = panelAtExitRegion();
        const order = [];
        let remaining = 2;
        // Fake queue: stepOne runs the executor (advances position); length
        // bounds the instant drain guard.
        panel._mazeQueue = {
            add: (entry) => entry, // the real queue returns what it stored
            cursor: 0,
            isExhausted: () => remaining <= 0,
            stepOne: () => {
                remaining -= 1;
                order.push('step');
                return { state: ActionState.COMPLETED, error: null };
            },
            drainPending: () => {},
            length: 2,
        };
        // Guard against a stray animation clock ever starting.
        panel._startReplayDriver = vi.fn(() => order.push('driver'));
        panel._crossRecordedDeparture = vi.fn(() => { order.push('cross'); return true; });

        const started = panel._replaySavedActions(
            [moveEntry('E'), moveEntry('E')],
            { departureExitId: 'east_id', instant: true },
        );
        expect(started).toBe(true);
        // Everything already ran, in order, with NO animation driver.
        expect(order).toEqual(['step', 'step', 'cross']);
        expect(panel._startReplayDriver).not.toHaveBeenCalled();
        expect(panel._crossRecordedDeparture).toHaveBeenCalledWith('east_id');
    });
});

describe('MazeRoomUI — visualizer pickup → system:locationCheck dispatch', () => {
    let calls;
    function fakeApis() {
        return {
            dispatcher: {
                publish: (topic, payload, options) => calls.push({ topic, payload, options }),
            },
            eventBus: { publish: () => {}, subscribe: () => {}, unsubscribe: () => {} },
        };
    }
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
        calls = [];
        // The panel reads dispatcher via the static moduleApis hook;
        // setModuleApis is the test-friendly way to wire a stub.
        MazeRoomUI.setModuleApis(fakeApis());
    });

    it('publishes system:locationCheck with locationName + itemId + regionName', () => {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'A',
            world: makeWorld({}),
            arrivedFrom: null,
        });
        panel._onVisualizerLocationCheck('Slay Yorgle', 'sword', 'Overworld');
        expect(calls).toHaveLength(1);
        expect(calls[0].topic).toBe('system:locationCheck');
        expect(calls[0].payload).toEqual({
            locationName: 'Slay Yorgle',
            regionName: 'Overworld',
            itemId: 'sword',
        });
        expect(calls[0].options).toEqual({ initialTarget: 'bottom' });
    });

    it('falls back to currentRegionId when regionId is missing', () => {
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'CurrentRegion',
            world: makeWorld({}),
            arrivedFrom: null,
        });
        panel._onVisualizerLocationCheck('SomeLoc', 'key_red', null);
        expect(calls[0].payload.regionName).toBe('CurrentRegion');
    });

    it('drops the publish when no locationName is provided', () => {
        const panel = new MazeRoomUI(null, {});
        panel._onVisualizerLocationCheck(null, 'key_red', 'A');
        panel._onVisualizerLocationCheck('', 'key_red', 'A');
        expect(calls).toEqual([]);
    });
});

describe('MazeRoomUI — discovery filtering helpers', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    it('shows everything when discovery mode is off, even if not discovered', () => {
        const panel = new MazeRoomUI(null, {});
        panel.discoveryModeActive = false;
        panel.currentRegionId = 'Overworld';
        const exit = { exit_id: 'east', side: 'E', exitName: 'east', targetRegion: 'Cave' };
        expect(panel._isExitVisibleToUI(exit)).toBe(true);
        expect(panel._isLocationVisibleToUI('Slay Yorgle')).toBe(true);
    });

    it('hides undiscovered exits when discovery mode is on', () => {
        const panel = new MazeRoomUI(null, {});
        panel.discoveryModeActive = true;
        panel.currentRegionId = 'Overworld';
        const exit = { exit_id: 'east', side: 'E', exitName: 'east', targetRegion: 'Cave' };
        expect(panel._isExitVisibleToUI(exit)).toBe(false);
        // Once discovered, it shows.
        discoveryStateSingleton.discoverExit('Overworld', 'east');
        expect(panel._isExitVisibleToUI(exit)).toBe(true);
    });

    it('hides undiscovered locations when discovery mode is on', () => {
        const panel = new MazeRoomUI(null, {});
        panel.discoveryModeActive = true;
        panel.currentRegionId = 'Overworld';
        expect(panel._isLocationVisibleToUI('Slay Yorgle')).toBe(false);
        discoveryStateSingleton.discoverLocation('Slay Yorgle');
        expect(panel._isLocationVisibleToUI('Slay Yorgle')).toBe(true);
    });

    it('falls back to exit_id when exitName is missing', () => {
        const panel = new MazeRoomUI(null, {});
        panel.discoveryModeActive = true;
        panel.currentRegionId = 'Overworld';
        const exit = { exit_id: 'east', side: 'E' /* no exitName */ };
        expect(panel._isExitVisibleToUI(exit)).toBe(false);
        discoveryStateSingleton.discoverExit('Overworld', 'east');
        expect(panel._isExitVisibleToUI(exit)).toBe(true);
    });
});

describe('MazeRoomUI — fog of war helpers', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    it('_seenTilesForCurrentRegion lazily creates a per-region set', () => {
        const panel = new MazeRoomUI(null, {});
        panel.currentRegionId = 'A';
        const setA = panel._seenTilesForCurrentRegion();
        expect(setA).toBeInstanceOf(Set);
        // Same call returns the same set (no clobbering).
        expect(panel._seenTilesForCurrentRegion()).toBe(setA);
        // Different region → different set.
        panel.currentRegionId = 'B';
        const setB = panel._seenTilesForCurrentRegion();
        expect(setB).not.toBe(setA);
    });

    it('_seenTilesForCurrentRegion uses a sentinel key when no region is loaded (dev / Generate flow)', () => {
        // Dev/Generate doesn't have a procgen region context, but the
        // panel still needs a place to record fog state so the fog
        // checkbox + Explore button work. The sentinel keeps that
        // independent from any per-region state.
        const panel = new MazeRoomUI(null, {});
        panel.currentRegionId = null;
        const localSet = panel._seenTilesForCurrentRegion();
        expect(localSet).toBeInstanceOf(Set);
        // Switching to a procgen region returns a different set.
        panel.currentRegionId = 'A';
        const regionSet = panel._seenTilesForCurrentRegion();
        expect(regionSet).not.toBe(localSet);
    });

    it('_computeVisibleAt returns position plus 4-coord-adjacent in-bounds tiles', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = makeWorld({ width: 5, height: 5 });
        const visible = panel._computeVisibleAt({ x: 2, y: 2 });
        expect([...visible].sort()).toEqual(['1,2', '2,1', '2,2', '2,3', '3,2']);
    });

    it('_computeVisibleAt clips out-of-bounds neighbors', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = makeWorld({ width: 5, height: 5 });
        // Top-left corner: only self + east + south are in bounds.
        const visible = panel._computeVisibleAt({ x: 0, y: 0 });
        expect([...visible].sort()).toEqual(['0,0', '0,1', '1,0']);
    });

    it('_expandFogVisibility adds new tiles to the seen-set', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = makeWorld({ width: 5, height: 5 });
        panel.currentRegionId = 'A';
        panel._expandFogVisibility(new Set(['2,2', '2,3']));
        expect([...panel._seenTilesForCurrentRegion()].sort()).toEqual(['2,2', '2,3']);
        // Adding overlapping tiles is idempotent.
        panel._expandFogVisibility(new Set(['2,2', '3,3']));
        expect([...panel._seenTilesForCurrentRegion()].sort()).toEqual(['2,2', '2,3', '3,3']);
    });

    it('_expandFogVisibility fires discovery for items/exits at newly-visible tiles', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = makeWorld({
            width: 5,
            height: 5,
            items: [{ x: 1, y: 1, id: 'sword', locationName: 'Slay Yorgle' }],
            exits: [{ exit_id: 'east', x: 4, y: 2, side: 'E', exitName: 'east_to_cave' }],
        });
        panel.currentRegionId = 'Overworld';
        // Reveal a tile with neither an item nor an exit — no discovery fires.
        panel._expandFogVisibility(new Set(['0,0']));
        expect(discoveryStateSingleton.isLocationDiscovered('Slay Yorgle')).toBe(false);
        expect(discoveryStateSingleton.isExitDiscovered('Overworld', 'east_to_cave')).toBe(false);
        // Reveal the item tile — its location is discovered.
        panel._expandFogVisibility(new Set(['1,1']));
        expect(discoveryStateSingleton.isLocationDiscovered('Slay Yorgle')).toBe(true);
        // Reveal the exit tile — the exit is discovered.
        panel._expandFogVisibility(new Set(['4,2']));
        expect(discoveryStateSingleton.isExitDiscovered('Overworld', 'east_to_cave')).toBe(true);
    });

    it('_isTileVisibleForRender returns true for all tiles when fog is disabled', () => {
        const panel = new MazeRoomUI(null, {});
        panel.fogEnabled = false;
        panel.currentRegionId = 'A';
        // Even with no seen tiles tracked, every tile renders.
        expect(panel._isTileVisibleForRender(0, 0)).toBe(true);
        expect(panel._isTileVisibleForRender(99, 99)).toBe(true);
    });

    it('_isTileVisibleForRender gates by the seen-set when fog is enabled', () => {
        const panel = new MazeRoomUI(null, {});
        panel.fogEnabled = true;
        panel.currentRegionId = 'A';
        // No seen-set yet → nothing visible.
        expect(panel._isTileVisibleForRender(2, 2)).toBe(false);
        // Add one tile to the seen-set; only that tile shows.
        panel._seenTilesForCurrentRegion().add('2,2');
        expect(panel._isTileVisibleForRender(2, 2)).toBe(true);
        expect(panel._isTileVisibleForRender(2, 3)).toBe(false);
    });

    it('seen-set survives a region transition and back (no re-fog)', () => {
        const panel = new MazeRoomUI(null, {});
        panel.fogEnabled = true;
        panel.currentRegionId = 'A';
        panel._seenTilesForCurrentRegion().add('1,1');
        panel.currentRegionId = 'B';
        panel._seenTilesForCurrentRegion().add('2,2');
        // Returning to A retains 'A's seen-set.
        panel.currentRegionId = 'A';
        expect(panel._isTileVisibleForRender(1, 1)).toBe(true);
        expect(panel._isTileVisibleForRender(2, 2)).toBe(false);
    });
});

describe('MazeRoomUI — fog/discovery interaction on region entry', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    it('panel fog OFF + world.fogEnabled false reveals every location/exit on entry', () => {
        const panel = new MazeRoomUI(null, {});
        panel.fogEnabled = false;
        const world = makeWorld({
            width: 6,
            height: 6,
            entrance: { x: 0, y: 0 },
            items: [
                { x: 5, y: 5, id: 'sword', locationName: 'Distant Sword' },
            ],
            exits: [
                { exit_id: 'east', x: 5, y: 3, side: 'E', exitName: 'east_to_cave' },
            ],
        });
        world.fogEnabled = false;
        panel.applyLoadedRegion({ region_id: 'Overworld', world, arrivedFrom: null });
        expect(discoveryStateSingleton.isLocationDiscovered('Distant Sword')).toBe(true);
        expect(discoveryStateSingleton.isExitDiscovered('Overworld', 'east_to_cave')).toBe(true);
    });

    it('panel fog OFF + world without fog flag does NOT auto-reveal (default fog on)', () => {
        const panel = new MazeRoomUI(null, {});
        panel.fogEnabled = false;
        // World omits fogEnabled → default fog on; panel-level fog
        // toggle controls only render, not discovery side effects.
        panel.applyLoadedRegion({
            region_id: 'Overworld',
            world: makeWorld({
                width: 6,
                height: 6,
                entrance: { x: 0, y: 0 },
                items: [{ x: 5, y: 5, id: 'sword', locationName: 'Distant Sword' }],
                exits: [{ exit_id: 'east', x: 5, y: 3, side: 'E', exitName: 'east_to_cave' }],
            }),
            arrivedFrom: null,
        });
        expect(discoveryStateSingleton.isLocationDiscovered('Distant Sword')).toBe(false);
        expect(discoveryStateSingleton.isExitDiscovered('Overworld', 'east_to_cave')).toBe(false);
    });

    it('fog ON only reveals tiles within the spawn visibility', () => {
        const panel = new MazeRoomUI(null, {});
        panel.fogEnabled = true;
        panel.applyLoadedRegion({
            region_id: 'Overworld',
            world: makeWorld({
                width: 6,
                height: 6,
                entrance: { x: 0, y: 0 },
                items: [
                    // (0,1) is adjacent to spawn (0,0): item there is
                    // immediately discovered.
                    { x: 0, y: 1, id: 'key', locationName: 'Adjacent Key' },
                    // (5,5) is far from spawn: stays undiscovered.
                    { x: 5, y: 5, id: 'sword', locationName: 'Distant Sword' },
                ],
                exits: [
                    // Spawn-adjacent exit at (1,0) is discovered.
                    { exit_id: 'near', x: 1, y: 0, side: 'E', exitName: 'near_exit' },
                    // Far exit at (5,3) stays undiscovered.
                    { exit_id: 'far', x: 5, y: 3, side: 'E', exitName: 'far_exit' },
                ],
            }),
            arrivedFrom: null,
        });
        expect(discoveryStateSingleton.isLocationDiscovered('Adjacent Key')).toBe(true);
        expect(discoveryStateSingleton.isLocationDiscovered('Distant Sword')).toBe(false);
        expect(discoveryStateSingleton.isExitDiscovered('Overworld', 'near_exit')).toBe(true);
        expect(discoveryStateSingleton.isExitDiscovered('Overworld', 'far_exit')).toBe(false);
    });
});

describe('MazeRoomUI — loop-mode mana hooks (Phase 3)', () => {
    let createGameStateSingleton, _testOnly_resetGameStateSingleton;
    beforeEach(async () => {
        ({ createGameStateSingleton, _testOnly_resetGameStateSingleton } =
            await import('../gameState/singleton.js'));
        _testOnly_resetGameStateSingleton();
    });

    function makeStubCostDataManager({
        loaded = true,
        regionCosts = {},
        locationCosts = {},
    } = {}) {
        return {
            isLoaded: () => loaded,
            getRegionCost: (name) => regionCosts[name] ?? 50,
            getLocationCost: (name) => locationCosts[name] ?? 10,
        };
    }

    it('_shouldDeductMazeMana is true with manaEnabled and loop mode inactive', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true };
        panel._isLoopModeActive = false;
        expect(panel._shouldDeductMazeMana()).toBe(true);
    });

    it('_shouldDeductMazeMana is false when loop mode is active', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true };
        panel._isLoopModeActive = true;
        expect(panel._shouldDeductMazeMana()).toBe(false);
    });

    it('_shouldDeductMazeMana is false when manaEnabled is off', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: false };
        panel._isLoopModeActive = false;
        expect(panel._shouldDeductMazeMana()).toBe(false);
    });

    it('_perTileMoveCost = baseRegionCost / longestShortestPath', () => {
        createGameStateSingleton(null);
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true, longestShortestPath: 10 };
        panel.currentRegionId = 'Forest';
        panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 50 } });
        // 50 / 10 = 5, no XP reduction at level 0 → 5
        expect(panel._perTileMoveCost()).toBe(5);
    });

    it('_perTileMoveCost falls back to default region cost when costData not loaded', () => {
        createGameStateSingleton(null);
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true, longestShortestPath: 5 };
        panel.currentRegionId = 'Forest';
        panel._costDataManager = makeStubCostDataManager({ loaded: false });
        // 50 / 5 = 10
        expect(panel._perTileMoveCost()).toBe(10);
    });

    it('_perTileMoveCost handles longestShortestPath = 1', () => {
        createGameStateSingleton(null);
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true, longestShortestPath: 1 };
        panel.currentRegionId = 'Forest';
        panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 50 } });
        expect(panel._perTileMoveCost()).toBe(50);
    });

    it('_locationTileCost reads from costDataManager when loaded', () => {
        createGameStateSingleton(null);
        const panel = new MazeRoomUI(null, {});
        panel.currentRegionId = 'Forest';
        panel._costDataManager = makeStubCostDataManager({
            locationCosts: { 'Slay Yorgle': 25 },
        });
        expect(panel._locationTileCost('Slay Yorgle')).toBe(25);
        expect(panel._locationTileCost('Unknown')).toBe(10);
    });

    it('XP reduction is applied to per-tile move cost', () => {
        const gs = createGameStateSingleton(null);
        gs.addRegionXP('Forest', 100); // → level 1, reduction = 1.05
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true, longestShortestPath: 10 };
        panel.currentRegionId = 'Forest';
        panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 50 } });
        // base = 50/10 = 5; with reduction 1.05: 5/1.05 ≈ 4.7619
        const cost = panel._perTileMoveCost();
        expect(cost).toBeCloseTo(5 / 1.05, 5);
    });

    it('_deductMazeStepMana deducts move cost on a floor tile', () => {
        const gs = createGameStateSingleton(null);
        gs.currentMana = 100;
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            manaEnabled: true,
            longestShortestPath: 10,
            itemLocationNames: new Map(),
        };
        panel.currentRegionId = 'Forest';
        panel.externalCheckedLocations = new Set();
        panel._isLoopModeActive = false;
        panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 50 } });
        panel._deductMazeStepMana({ x: 3, y: 3 });
        expect(gs.getCurrentMana()).toBe(95); // 100 - 5
    });

    it('_deductMazeStepMana deducts location cost on an unchecked location tile', () => {
        const gs = createGameStateSingleton(null);
        gs.currentMana = 100;
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            manaEnabled: true,
            longestShortestPath: 10,
            itemLocationNames: new Map([['3,3', 'Slay Yorgle']]),
        };
        panel.currentRegionId = 'Forest';
        panel.externalCheckedLocations = new Set();
        panel._isLoopModeActive = false;
        panel._costDataManager = makeStubCostDataManager({
            regionCosts: { Forest: 50 },
            locationCosts: { 'Slay Yorgle': 30 },
        });
        panel._deductMazeStepMana({ x: 3, y: 3 });
        expect(gs.getCurrentMana()).toBe(70); // 100 - 30 (location, not move)
    });

    it('_deductMazeStepMana uses move cost on an already-checked location tile', () => {
        const gs = createGameStateSingleton(null);
        gs.currentMana = 100;
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            manaEnabled: true,
            longestShortestPath: 10,
            itemLocationNames: new Map([['3,3', 'Slay Yorgle']]),
        };
        panel.currentRegionId = 'Forest';
        panel.externalCheckedLocations = new Set(['Slay Yorgle']);
        panel._isLoopModeActive = false;
        panel._costDataManager = makeStubCostDataManager({
            regionCosts: { Forest: 50 },
            locationCosts: { 'Slay Yorgle': 30 },
        });
        panel._deductMazeStepMana({ x: 3, y: 3 });
        expect(gs.getCurrentMana()).toBe(95); // 100 - 5 (move, location already checked)
    });

    it('_deductMazeStepMana skips deduction when loop mode is active', () => {
        const gs = createGameStateSingleton(null);
        gs.currentMana = 100;
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true, longestShortestPath: 10, itemLocationNames: new Map() };
        panel.currentRegionId = 'Forest';
        panel._isLoopModeActive = true;
        panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 50 } });
        panel._deductMazeStepMana({ x: 3, y: 3 });
        expect(gs.getCurrentMana()).toBe(100); // no deduction
    });

    it('_deductMazeStepMana skips deduction when manaEnabled is off', () => {
        const gs = createGameStateSingleton(null);
        gs.currentMana = 100;
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: false, longestShortestPath: 10, itemLocationNames: new Map() };
        panel.currentRegionId = 'Forest';
        panel._isLoopModeActive = false;
        panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 50 } });
        panel._deductMazeStepMana({ x: 3, y: 3 });
        expect(gs.getCurrentMana()).toBe(100);
    });

    it('_deductMazeStepMana awards XP equal to mana spent', () => {
        const gs = createGameStateSingleton(null);
        gs.currentMana = 100;
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true, longestShortestPath: 10, itemLocationNames: new Map() };
        panel.currentRegionId = 'Forest';
        panel.externalCheckedLocations = new Set();
        panel._isLoopModeActive = false;
        panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 50 } });
        panel._deductMazeStepMana({ x: 3, y: 3 });
        expect(gs.getRegionXP('Forest').xp).toBe(5); // 50 / 10 longestShortestPath
    });

    it('_resolveLoopsActionTarget — regionMove resolves to matching exit tile', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            exits: new Map([
                ['exit_a', { exit_id: 'exit_a', x: 5, y: 0, targetRegion: 'A' }],
                ['exit_b', { exit_id: 'exit_b', x: 0, y: 5, targetRegion: 'B', exitName: 'eastward' }],
            ]),
            itemLocationNames: new Map(),
        };
        const target = panel._resolveLoopsActionTarget({
            type: 'regionMove', destinationRegion: 'B',
        });
        expect(target).toEqual({ x: 0, y: 5, name: 'eastward' });
    });

    it('_resolveLoopsActionTarget — locationCheck resolves via itemLocationNames', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            exits: new Map(),
            itemLocationNames: new Map([['3,4', 'Slay Yorgle']]),
        };
        const target = panel._resolveLoopsActionTarget({
            type: 'locationCheck', locationName: 'Slay Yorgle',
        });
        expect(target).toEqual({ x: 3, y: 4, name: 'Slay Yorgle' });
    });

    it('_pickBestExit — prefers lowest saved-queue mana cost', () => {
        _resetSavedQueueStore();
        clearRulesHashCache();
        const rulesData = { regions: { 1: ['Forest'] } };
        const rulesHash = hashRulesData(rulesData);
        // exit_a: cheap (10 mana cost). exit_b: expensive (50 mana cost).
        // Distinct ordinals so both recordings coexist under the M2 tag
        // model (same arrival collapses by tag otherwise); _pickBestExit
        // still compares them by departure.
        saveQueue(rulesHash, {
            regionName: 'Forest', substrate: 'maze',
            arrivalExitId: 'south', ordinal: 0, departureExitId: 'exit_a',
            actions: [moveEntry('E', 1)],
            manaAtEntry: 100, manaAtExit: 90, manaMin: 90,
            locationsChecked: [], itemsPickedUp: [], recordedAt: 1,
        });
        saveQueue(rulesHash, {
            regionName: 'Forest', substrate: 'maze',
            arrivalExitId: 'south', ordinal: 1, departureExitId: 'exit_b',
            actions: [moveEntry('S', 1)],
            manaAtEntry: 100, manaAtExit: 50, manaMin: 50,
            locationsChecked: [], itemsPickedUp: [], recordedAt: 2,
        });

        const panel = new MazeRoomUI(null, {});
        panel._cachedRulesData = rulesData;
        panel.world = { width: 10, height: 10, tiles: new Int8Array(100) };
        panel.currentRegionId = 'Forest';
        panel.arrivedFromExitId = 'south';
        panel.state = { player_pos: { x: 0, y: 0 } };

        const candidates = [
            { exit_id: 'exit_a', x: 1, y: 1, targetRegion: 'A' },
            { exit_id: 'exit_b', x: 5, y: 5, targetRegion: 'A' },
        ];
        const picked = panel._pickBestExit(candidates);
        expect(picked.exit_id).toBe('exit_a');
    });

    it('_pickBestExit — falls back to closest BFS distance when no saved data', () => {
        _resetSavedQueueStore();
        clearRulesHashCache();
        const panel = new MazeRoomUI(null, {});
        panel._cachedRulesData = { empty: true };
        panel.world = { width: 10, height: 1, tiles: new Int8Array(10), exits: new Map() };
        panel.currentRegionId = 'Forest';
        panel.arrivedFromExitId = 'south';
        panel.state = { player_pos: { x: 0, y: 0 } };

        const candidates = [
            { exit_id: 'far', x: 9, y: 0, targetRegion: 'A' },
            { exit_id: 'near', x: 3, y: 0, targetRegion: 'A' },
        ];
        const picked = panel._pickBestExit(candidates);
        expect(picked.exit_id).toBe('near');
    });

    it('_pickBestExit — defensive fallback to first candidate when no info', () => {
        // gs uninitialized in this branch — _pickBestExit catches the
        // throw and treats it as "no saved-path data".
        _testOnly_resetGameStateSingleton();
        const panel = new MazeRoomUI(null, {});
        panel.world = null;
        panel.currentRegionId = null;
        panel.state = null;
        const candidates = [
            { exit_id: 'a', x: 0, y: 0, targetRegion: 'X' },
            { exit_id: 'b', x: 1, y: 1, targetRegion: 'X' },
        ];
        const picked = panel._pickBestExit(candidates);
        expect(picked.exit_id).toBe('a');
    });

    it('_resolveLoopsActionTarget — explore returns alreadyComplete when fog is off', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = { exits: new Map(), itemLocationNames: new Map() };
        panel.fogEnabled = false;
        expect(panel._resolveLoopsActionTarget({
            type: 'customAction', actionName: 'explore',
        })).toEqual({ alreadyComplete: true });
    });

    it('_resolveLoopsActionTarget — explore returns alreadyComplete when seenTiles is empty', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = { exits: new Map(), itemLocationNames: new Map() };
        panel.fogEnabled = true;
        panel.currentRegionId = 'r1';
        // No seen-set entry seeded for r1 → empty.
        expect(panel._resolveLoopsActionTarget({
            type: 'customAction', actionName: 'explore',
        })).toEqual({ alreadyComplete: true });
    });

    it('_resolveLoopsActionTarget — unknown destinationRegion returns null', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            exits: new Map([['e', { exit_id: 'e', x: 1, y: 1, targetRegion: 'A' }]]),
            itemLocationNames: new Map(),
        };
        expect(panel._resolveLoopsActionTarget({
            type: 'regionMove', destinationRegion: 'NotInWorld',
        })).toBeNull();
    });

    it('_onLoopsSubstrateActionBegan — ignores actions for other regions', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = { exits: new Map(), itemLocationNames: new Map() };
        panel.currentRegionId = 'Forest';
        panel._visualizer = { walkToTile: () => { throw new Error('should not walk'); } };
        // No exception means the handler bailed early on region mismatch.
        expect(() => panel._onLoopsSubstrateActionBegan({
            action: { type: 'regionMove', sourceRegion: 'Cave', destinationRegion: 'X' },
        })).not.toThrow();
        expect(panel._loopsDrivenAction).toBeNull();
    });

    it('_onLoopsSubstrateActionBegan — sets _loopsDrivenAction and calls walkToTile on resolvable target', () => {
        const calls = [];
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            exits: new Map([['e', { exit_id: 'e', x: 5, y: 5, targetRegion: 'B' }]]),
            itemLocationNames: new Map(),
        };
        panel.currentRegionId = 'A';
        panel._visualizer = { walkToTile: (t) => calls.push(t) };
        panel._onLoopsSubstrateActionBegan({
            action: { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' },
        });
        expect(panel._loopsDrivenAction).not.toBeNull();
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({ x: 5, y: 5 });
    });

    it('_onLoopsSubstrateActionBegan — seeds the visualizer with the snapshot inventory before walking (cloudberry P4c)', async () => {
        // An item received OUTSIDE the maze (a Cloudberry level's Clouds) gating this maze's exit: the
        // visualizer's own set only sees in-region pickups, so the walk must hand it the snapshot's.
        const { default: proxy } = await import('../stateManager/stateManagerProxySingleton.js');
        const spy = vi.spyOn(proxy, 'getLatestStateSnapshot').mockReturnValue({ inventory: { Clouds: 1 } });
        try {
            const order = [];
            const panel = new MazeRoomUI(null, {});
            panel.world = {
                exits: new Map([['e', { exit_id: 'e', x: 5, y: 5, targetRegion: 'B' }]]),
                itemLocationNames: new Map(),
            };
            panel.currentRegionId = 'A';
            panel._visualizer = {
                setInventory: (inv) => order.push(['setInventory', inv]),
                walkToTile: () => order.push(['walkToTile']),
            };
            panel._onLoopsSubstrateActionBegan({
                action: { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' },
            });
            expect(order.map((o) => o[0])).toEqual(['setInventory', 'walkToTile']);
            expect(panel.externalInventory).toEqual(order[0][1]);
            expect(order[0][1].get('Clouds')).toBe(1);
        } finally {
            spy.mockRestore();
        }
    });

    it('_shouldDeductMazeMana allows deduction during queue-driven walks (Phase 6d)', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true };
        panel._isLoopModeActive = true;
        // Without queue direction: loops queue handles it; substrate stays passive.
        panel._loopsDrivenAction = null;
        expect(panel._shouldDeductMazeMana()).toBe(false);
        // With queue direction: substrate is the canonical deducter.
        panel._loopsDrivenAction = { type: 'regionMove' };
        expect(panel._shouldDeductMazeMana()).toBe(true);
    });

    it('_finalizeVisitOnExit stashes a SavedQueue with action slice + mana fields', () => {
        // M2: the recorder no longer persists directly — it stashes the
        // finalized capture for loops to pull via _takeLastRecording().
        _resetSavedQueueStore();
        clearRulesHashCache();
        createGameStateSingleton(null); // gameState.getCurrentMana fallback
        const rulesData = { regions: { 1: ['Forest'] } };
        const rulesHash = hashRulesData(rulesData);
        const panel = new MazeRoomUI(null, {});
        panel._cachedRulesData = rulesData;
        panel.currentRegionId = 'Forest';
        // Begin recording, with arrival exit + entry mana.
        panel._startVisitRecording({
            region_id: 'Forest',
            arrivedFrom: { exit_id: 'south_door' },
        });
        // Simulate the visit: a couple of moves through the maze queue.
        runEntries(panel, [moveEntry('S'), moveEntry('E')]);
        // Mid-visit mana dip — drives the rolling min lower than entry.
        const gs = createGameStateSingleton(null);
        gs.currentMana = 60;
        panel._updateVisitMinMana();
        gs.currentMana = 75;
        panel._updateVisitMinMana(); // min stays at 60
        // Cross an exit to depart.
        panel._finalizeVisitOnExit('north_door');
        // Nothing persisted directly to the store.
        expect(getSavedQueues(rulesHash, 'Forest', 'maze')).toEqual([]);
        // The stash carries the capture; pull-and-clear it.
        const rec = panel._takeLastRecording();
        expect(rec).toMatchObject({
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'south_door',
            departureExitId: 'north_door',
            actions: [
                { actionType: 'move', actionId: 'S', substrate: 'maze', loops: 1 },
                { actionType: 'move', actionId: 'E', substrate: 'maze', loops: 1 },
            ],
            manaMin: 60,
        });
        // Second pull is empty — the stash is cleared on read.
        expect(panel._takeLastRecording()).toBeNull();
    });

    it('_finalizeVisitOnExit stashes regardless of cached rules (loops owns the rules-hash)', () => {
        _resetSavedQueueStore();
        clearRulesHashCache();
        const panel = new MazeRoomUI(null, {});
        // _cachedRulesData stays null — no longer gates the stash.
        panel.currentRegionId = 'Forest';
        panel._startVisitRecording({
            region_id: 'Forest',
            arrivedFrom: { exit_id: 'south' },
        });
        panel._finalizeVisitOnExit('north');
        expect(panel._takeLastRecording()).toMatchObject({
            regionName: 'Forest',
            arrivalExitId: 'south',
            departureExitId: 'north',
        });
    });

    it('_finalizeVisitOnExit extracts locationCheck actions into locationsChecked', () => {
        _resetSavedQueueStore();
        clearRulesHashCache();
        createGameStateSingleton(null);
        const rulesData = { regions: { 1: ['Forest'] } };
        const panel = new MazeRoomUI(null, {});
        panel._cachedRulesData = rulesData;
        panel.currentRegionId = 'Forest';
        panel._startVisitRecording({
            region_id: 'Forest',
            arrivedFrom: { exit_id: 'south' },
        });
        runEntries(panel, [moveEntry('E'), locationCheckEntry('Slay Yorgle')]);
        panel._finalizeVisitOnExit('north');
        expect(panel._takeLastRecording().locationsChecked).toEqual(['Slay Yorgle']);
    });

    it('_deductMazeStepMana with freshLocationCheck override charges location cost', () => {
        const gs = createGameStateSingleton(null);
        gs.currentMana = 100;
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            manaEnabled: true,
            longestShortestPath: 10,
            // The location is in checkedLocations already (visualizer
            // updated it before _onVisualizerChange fires) — without
            // the override the panel would charge move cost.
            itemLocationNames: new Map([['3,3', 'Slay Yorgle']]),
        };
        panel.currentRegionId = 'Forest';
        panel.externalCheckedLocations = new Set(['Slay Yorgle']);
        panel._isLoopModeActive = true;
        panel._loopsDrivenAction = { type: 'regionMove' };
        panel._costDataManager = makeStubCostDataManager({
            regionCosts: { Forest: 50 },
            locationCosts: { 'Slay Yorgle': 30 },
        });
        panel._deductMazeStepMana({ x: 3, y: 3 }, { freshLocationCheck: 'Slay Yorgle' });
        // 100 - 30 (location cost charged due to override)
        expect(gs.getCurrentMana()).toBe(70);
    });

    it('_onLoopsSubstrateActionBegan — fails back with completed:false when target unresolvable', () => {
        const events = [];
        // We can't easily mock the eventBus singleton import; the bus's
        // publish is a no-op in this headless context but the panel
        // also clears _loopsDrivenAction in the failure path.
        const panel = new MazeRoomUI(null, {});
        panel.world = { exits: new Map(), itemLocationNames: new Map() };
        panel.currentRegionId = 'A';
        panel._publishLoopsCompleted = (c) => events.push(c);
        panel._visualizer = { walkToTile: () => { throw new Error('should not walk'); } };
        panel._onLoopsSubstrateActionBegan({
            action: { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'NotHere' },
        });
        expect(events).toEqual([false]);
        expect(panel._loopsDrivenAction).toBeNull();
    });

    // ⚖ LOOPS-I2: pool 100 at 100/n per tile ran out a step late for the n
    // whose raw float sum keeps a ~1e-14 sliver; deductMana snaps it to 0.
    describe('the out-of-mana reset fires on tile n, not n+1 (LOOPS-I2)', () => {
        const rawSlivers = (n) => {
            let p = 100;
            for (let k = 0; k < n; k++) p = p - 100 / n;
            return p > 0;
        };
        const SLIVERED = Array.from({ length: 59 }, (_, i) => i + 2).filter(rawSlivers);

        it('the fixture slivers in raw float (the pin below has teeth)', () => {
            expect(SLIVERED.length).toBeGreaterThan(0);
        });

        it.each(SLIVERED)('n = %i', (n) => {
            const resets = [];
            MazeRoomUI.setModuleApis({ eventBus: null, dispatcher: {
                publish: (event, data) => {
                    if (event === 'user:regionMove' && data?.fromReset) resets.push(event);
                },
            } });
            try {
                const gs = createGameStateSingleton(null);
                gs.setStartRegions(['Menu']);
                gs.currentMana = 100;
                const panel = new MazeRoomUI(null, {});
                panel.world = { manaEnabled: true, longestShortestPath: n, itemLocationNames: new Map() };
                panel.currentRegionId = 'Forest';
                panel.externalCheckedLocations = new Set();
                panel._isLoopModeActive = false;
                panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 100 } });
                for (let k = 1; k < n; k++) panel._deductMazeStepMana({ x: 3, y: 3 });
                expect(resets).toHaveLength(0);
                panel._deductMazeStepMana({ x: 3, y: 3 });
                expect(resets).toHaveLength(1);
                expect(gs.getCurrentMana()).toBe(gs.getMaxMana());
            } finally {
                MazeRoomUI.setModuleApis(null);
            }
        });
    });

    it('_deductMazeStepMana triggers loop reset when mana hits zero', () => {
        const dispatcherCalls = [];
        const dispatcher = {
            publish: (event, data, opts) => dispatcherCalls.push({ event, data, opts }),
        };
        MazeRoomUI.setModuleApis({ eventBus: null, dispatcher });
        try {
            const gs = createGameStateSingleton(null);
            gs.setStartRegions(['Menu']);
            gs.currentMana = 4; // about to go below zero on a 5-mana step
            const panel = new MazeRoomUI(null, {});
            panel.world = { manaEnabled: true, longestShortestPath: 10, itemLocationNames: new Map() };
            panel.currentRegionId = 'Forest';
            panel.externalCheckedLocations = new Set();
            panel._isLoopModeActive = false;
            panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 50 } });
            panel._deductMazeStepMana({ x: 3, y: 3 });
            // Mana refilled to max
            expect(gs.getCurrentMana()).toBe(gs.getMaxMana());
            // Dispatcher saw the reset move
            const move = dispatcherCalls.find((c) => c.event === 'user:regionMove');
            expect(move).toBeDefined();
            expect(move.data.targetRegion).toBe('Menu');
            expect(move.data.fromReset).toBe(true);
            expect(move.data.updatePath).toBe(false);
        } finally {
            MazeRoomUI.setModuleApis(null);
        }
    });

    // ⚖ the maintainer 2026-11-09, "Honour it everywhere": noManaDepletionReset holds
    // for the maze's own charge in both loop modes (chargeMana reports no
    // depletion with the flag set), as the loops' own resets read it.
    describe.each([
        ['loop mode off (hand play)', false],
        ['loop mode on (a loops-driven walk)', true],
    ])('noManaDepletionReset, %s', (_label, loopOn) => {
        function stepAt4Mana(gs, { flag }) {
            const dispatcherCalls = [];
            MazeRoomUI.setModuleApis({ eventBus: null, dispatcher: {
                publish: (event, data, opts) => dispatcherCalls.push({ event, data, opts }),
            } });
            gs.setStartRegions(['Menu']);
            gs.isLoopModeActive = loopOn;
            gs.noManaDepletionReset = flag;
            gs.currentMana = 4; // a 5-mana step empties the pool
            const panel = new MazeRoomUI(null, {});
            panel.world = { manaEnabled: true, longestShortestPath: 10, itemLocationNames: new Map() };
            panel.currentRegionId = 'Forest';
            panel.externalCheckedLocations = new Set();
            panel._isLoopModeActive = loopOn;
            panel._loopsDrivenAction = loopOn ? { type: 'regionMove' } : null;
            panel._publishLoopsCompleted = () => {};
            panel._costDataManager = makeStubCostDataManager({ regionCosts: { Forest: 50 } });
            try {
                panel._deductMazeStepMana({ x: 3, y: 3 });
            } finally {
                MazeRoomUI.setModuleApis(null);
            }
            return { panel, dispatcherCalls };
        }

        it('flag on: the step runs mana negative, with no reset and no teleport', () => {
            const gs = createGameStateSingleton(null);
            const { panel, dispatcherCalls } = stepAt4Mana(gs, { flag: true });
            expect(gs.getCurrentMana()).toBe(-1);
            expect(gs.manaDebt).toBe(1);
            expect(gs.getLoopResetCount()).toBe(0);
            expect(dispatcherCalls).toHaveLength(0);
            if (loopOn) expect(panel._loopsDrivenAction).not.toBeNull();
        });

        it('flag off: the step resets and teleports as before', () => {
            const gs = createGameStateSingleton(null);
            const { dispatcherCalls } = stepAt4Mana(gs, { flag: false });
            expect(gs.getCurrentMana()).toBe(gs.getMaxMana());
            expect(gs.getLoopResetCount()).toBe(1);
            expect(dispatcherCalls.filter((c) => c.event === 'user:regionMove')).toHaveLength(1);
        });
    });
});

describe('MazeRoomUI — action queue integration (Phase 1)', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    it('constructs the SHARED ActionQueue as panel._mazeQueue (Q-b)', () => {
        const panel = new MazeRoomUI(null, {});
        expect(panel._mazeQueue).toBeInstanceOf(ActionQueue);
        expect(panel._mazeQueue.length).toBe(0);
        expect(panel._mazeQueue.isExhausted()).toBe(true);
        // The edit cursor is PANEL state now: the shared class throws for an
        // index inside the done region rather than clamping, so the clamp is
        // the panel's (_clampedEditIndex).
        expect(panel._editCursor).toBeNull();
    });

    it('routes move entries through _executeMoveAction', () => {
        const panel = new MazeRoomUI(null, {});
        const spy = vi.spyOn(panel, '_executeMoveAction').mockImplementation(() => null);
        panel._mazeQueue.add(moveEntry('N'));
        panel._mazeQueue.stepOne(panel._runEntry);
        expect(spy).toHaveBeenCalledWith(expect.objectContaining({
            actionType: ACTION_MOVE, actionId: 'N',
        }));
    });

    it('routes wait entries through _executeWaitAction', () => {
        const panel = new MazeRoomUI(null, {});
        const spy = vi.spyOn(panel, '_executeWaitAction').mockImplementation(() => {});
        panel._mazeQueue.add(waitEntry());
        panel._mazeQueue.stepOne(panel._runEntry);
        expect(spy).toHaveBeenCalledTimes(1);
    });

    it('routes locationCheck entries through _executeLocationCheckAction', () => {
        const panel = new MazeRoomUI(null, {});
        const spy = vi.spyOn(panel, '_executeLocationCheckAction').mockImplementation(() => {});
        panel._mazeQueue.add(locationCheckEntry('Slay Yorgle'));
        panel._mazeQueue.stepOne(panel._runEntry);
        expect(spy).toHaveBeenCalledWith('Slay Yorgle');
    });

    it('refuses an unknown actionType by name rather than silently doing nothing', () => {
        const panel = new MazeRoomUI(null, {});
        panel._mazeQueue.add({ actionType: 'teleport', actionId: 'x' });
        const out = panel._mazeQueue.stepOne(panel._runEntry);
        expect(out.state).toBe(ActionState.FAILED);
        expect(out.error).toContain('teleport');
    });

    it('clears the queue on region adoption', () => {
        const panel = new MazeRoomUI(null, {});
        // Programmatic adds bypass the executor (no execution).
        panel._mazeQueue.add(moveEntry('N'));
        panel._mazeQueue.add(waitEntry());
        expect(panel._mazeQueue.length).toBe(2);
        panel.applyLoadedRegion({
            region_id: 'A',
            world: makeWorld({}),
            arrivedFrom: null,
        });
        expect(panel._mazeQueue.length).toBe(0);
        expect(panel._mazeQueue.cursor).toBe(0);
        expect(panel._editCursor).toBeNull();
    });

    it('_executeWaitAction is a no-op outside playback mode', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = { manaEnabled: true };
        panel.state = { player_pos: { x: 0, y: 0 }, turn: 0 };
        // externalInventory null → not in playback mode.
        panel.externalInventory = null;
        // Should not throw and should not deduct mana (no gameState
        // singleton interaction).
        expect(() => panel._executeWaitAction()).not.toThrow();
        // ⛓ S2a: "no-op" is about MANA. The turn passes either way — that is
        // the whole point of routing the wait through the engine.
        expect(panel.state.turn).toBe(1);
    });

    it('_executeWaitAction deducts mana in playback mode', async () => {
        const { createGameStateSingleton, _testOnly_resetGameStateSingleton } =
            await import('../gameState/singleton.js');
        _testOnly_resetGameStateSingleton();
        const gs = createGameStateSingleton(null);
        gs.currentMana = 100;
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            manaEnabled: true,
            longestShortestPath: 10,
            itemLocationNames: new Map(),
        };
        panel.state = { player_pos: { x: 1, y: 1 }, turn: 0 };
        panel.currentRegionId = 'Forest';
        panel.externalInventory = new Set();
        panel.externalCheckedLocations = new Set();
        panel._isLoopModeActive = false;
        panel._costDataManager = {
            isLoaded: () => true,
            getRegionCost: () => 50,
            getLocationCost: () => 10,
        };
        panel._executeWaitAction();
        // Same cost as a move-onto-floor (50 / 10 = 5).
        expect(gs.getCurrentMana()).toBe(95);
    });

    it('_executeLocationCheckAction publishes user:locationCheck in playback mode', () => {
        const calls = [];
        const dispatcher = {
            publish: (event, data, opts) => calls.push({ event, data, opts }),
        };
        MazeRoomUI.setModuleApis({ eventBus: null, dispatcher });
        try {
            const panel = new MazeRoomUI(null, {});
            panel.externalInventory = new Set();
            panel.currentRegionId = 'Forest';
            panel._executeLocationCheckAction('Slay Yorgle');
            expect(calls).toHaveLength(1);
            expect(calls[0].event).toBe('user:locationCheck');
            expect(calls[0].data).toEqual({
                locationName: 'Slay Yorgle',
                regionName: 'Forest',
            });
        } finally {
            MazeRoomUI.setModuleApis(null);
        }
    });

    it('_executeLocationCheckAction no-ops outside playback mode', () => {
        const calls = [];
        const dispatcher = {
            publish: (event, data, opts) => calls.push({ event, data, opts }),
        };
        MazeRoomUI.setModuleApis({ eventBus: null, dispatcher });
        try {
            const panel = new MazeRoomUI(null, {});
            panel.externalInventory = null;
            panel._executeLocationCheckAction('Slay Yorgle');
            expect(calls).toEqual([]);
        } finally {
            MazeRoomUI.setModuleApis(null);
        }
    });

    it('_executeLocationCheckAction no-ops with empty locationName', () => {
        const calls = [];
        const dispatcher = {
            publish: (event, data, opts) => calls.push({ event, data, opts }),
        };
        MazeRoomUI.setModuleApis({ eventBus: null, dispatcher });
        try {
            const panel = new MazeRoomUI(null, {});
            panel.externalInventory = new Set();
            panel._executeLocationCheckAction('');
            panel._executeLocationCheckAction(null);
            expect(calls).toEqual([]);
        } finally {
            MazeRoomUI.setModuleApis(null);
        }
    });
});

describe('MazeRoomUI — saved queue replay', () => {
    const RULES_DATA = { regions: { 1: ['Forest'] } };
    let _testOnly_resetGameStateSingleton;
    beforeEach(async () => {
        ({ _testOnly_resetGameStateSingleton } =
            await import('../gameState/singleton.js'));
        _testOnly_resetGameStateSingleton();
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
        _resetSavedQueueStore();
        clearRulesHashCache();
    });

    function panelWithRules() {
        const panel = new MazeRoomUI(null, {});
        panel._cachedRulesData = RULES_DATA;
        return panel;
    }

    it('_getReplayableTargets returns saved queues for matching (region, arrival)', () => {
        const rulesHash = hashRulesData(RULES_DATA);
        // Matching queue, departs via 'exit_a'. Distinct ordinals keep the
        // two same-arrival recordings from collapsing under the M2 tag model.
        saveQueue(rulesHash, {
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'south',
            ordinal: 0,
            departureExitId: 'exit_a',
            actions: [moveEntry('N', 1)],
            manaAtEntry: 100,
            manaAtExit: 95,
            manaMin: 95,
            locationsChecked: [],
            itemsPickedUp: [],
            recordedAt: 1000,
        });
        // Wrong region — filtered out.
        saveQueue(rulesHash, {
            regionName: 'Cave',
            substrate: 'maze',
            arrivalExitId: 'south',
            departureExitId: 'e',
            actions: [waitEntry(1)],
            manaAtEntry: 100,
            manaAtExit: 99,
            manaMin: 99,
            locationsChecked: [],
            itemsPickedUp: [],
            recordedAt: 1001,
        });
        // Wrong arrivedFrom — filtered out.
        saveQueue(rulesHash, {
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'north',
            departureExitId: 'exit_a',
            actions: [waitEntry(1)],
            manaAtEntry: 100,
            manaAtExit: 98,
            manaMin: 98,
            locationsChecked: [],
            itemsPickedUp: [],
            recordedAt: 1002,
        });
        // Same region+arrival, different departure, lower cost — should sort first.
        saveQueue(rulesHash, {
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'south',
            ordinal: 1,
            departureExitId: 'exit_b',
            actions: [moveEntry('E', 1)],
            manaAtEntry: 100,
            manaAtExit: 99,
            manaMin: 99,
            locationsChecked: [],
            itemsPickedUp: [],
            recordedAt: 1003,
        });

        const panel = panelWithRules();
        panel.world = {
            exits: new Map([
                ['exit_a', { exit_id: 'exit_a', x: 0, y: 0, targetRegion: 'A', exitName: 'north_door' }],
                ['exit_b', { exit_id: 'exit_b', x: 0, y: 0, targetRegion: 'B', exitName: 'east_door' }],
            ]),
        };
        panel.currentRegionId = 'Forest';
        panel.arrivedFromExitId = 'south';

        const targets = panel._getReplayableTargets();
        expect(targets).toHaveLength(2);
        // Sorted cheapest-first by manaEntry - manaMin.
        expect(targets[0].label).toBe('exit: east_door');
        expect(targets[0].totalCost).toBe(1);
        expect(targets[1].label).toBe('exit: north_door');
        expect(targets[1].totalCost).toBe(5);
    });

    /** ⛓ T4 (finding 3): the filter's key comes from the LOAD now, not only from a test's assignment. */
    it('⛔ after a load through an exit, the recordings made through that exit are the ones offered', () => {
        const rulesHash = hashRulesData(RULES_DATA);
        const rec = (arrivalExitId, departureExitId, recordedAt) => saveQueue(rulesHash, {
            regionName: 'Forest', substrate: 'maze', arrivalExitId, departureExitId,
            actions: [moveEntry('E', 1)], manaAtEntry: 100, manaAtExit: 99, manaMin: 99,
            locationsChecked: [], itemsPickedUp: [], recordedAt,
        });
        rec('exit_a', 'exit_b', 4001);
        rec('entrance', 'exit_a', 4002);
        const panel = panelWithRules();
        panel.applyLoadedRegion({
            region_id: 'Forest',
            world: makeWorld({
                entrance: { x: 4, y: 3 },
                exits: [
                    { exit_id: 'exit_a', x: 0, y: 3, side: 'W', targetRegion: 'A', exitName: 'west_door' },
                    { exit_id: 'exit_b', x: 7, y: 3, side: 'E', targetRegion: 'B', exitName: 'east_door' },
                ],
            }),
            arrivedFrom: { exit_id: 'exit_a' },
        });
        expect(panel._getReplayableTargets().map((t) => t.label)).toEqual(['exit: east_door']);
    });

    it('_getReplayableTargets uses "entrance" sentinel when arrivedFromExitId is null', () => {
        const rulesHash = hashRulesData(RULES_DATA);
        saveQueue(rulesHash, {
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'entrance',
            departureExitId: 'a',
            actions: [moveEntry('N', 1)],
            manaAtEntry: 100,
            manaAtExit: 93,
            manaMin: 93,
            locationsChecked: [],
            itemsPickedUp: [],
            recordedAt: 2000,
        });
        const panel = panelWithRules();
        panel.world = {
            exits: new Map([['a', { exit_id: 'a', x: 0, y: 0, targetRegion: 'B' }]]),
        };
        panel.currentRegionId = 'Forest';
        panel.arrivedFromExitId = null;
        expect(panel._getReplayableTargets()).toHaveLength(1);
    });

    it('_getReplayableTargets returns empty when rules data isn\'t cached', () => {
        const panel = new MazeRoomUI(null, {});
        // _cachedRulesData stays null — represents "stateManager hasn't loaded yet"
        panel.currentRegionId = 'Forest';
        expect(panel._getReplayableTargets()).toEqual([]);
    });

    it('_replayBestPath appends the saved actions to the queue', () => {
        const rulesHash = hashRulesData(RULES_DATA);
        saveQueue(rulesHash, {
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'south',
            departureExitId: 'e',
            actions: [
                moveEntry('N', 1),
                moveEntry('E', 1),
                waitEntry(1),
            ],
            manaAtEntry: 100,
            manaAtExit: 90,
            manaMin: 90,
            locationsChecked: [],
            itemsPickedUp: [],
            recordedAt: 3000,
        });
        const panel = panelWithRules();
        panel.render = () => {};
        panel.currentRegionId = 'Forest';
        panel.arrivedFromExitId = 'south';
        panel._replayBestPath('3000');
        expect(panel._replayDriver).not.toBeNull();
        expect(panel._mazeQueue.length).toBe(3);
        expect(panel._mazeQueue.getEntries().map((a) => a.actionType)).toEqual([
            'move', 'move', 'wait',
        ]);
        panel._stopReplay();
    });

    it('_replayBestPath EXPANDS a run-length folded recording into one entry '
        + 'per turn', () => {
        const rulesHash = hashRulesData(RULES_DATA);
        saveQueue(rulesHash, {
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'south',
            departureExitId: 'e',
            // One stored entry, four turns.
            actions: [moveEntry('E', 4), waitEntry(2)],
            manaAtEntry: 100,
            manaAtExit: 90,
            manaMin: 90,
            locationsChecked: [],
            itemsPickedUp: [],
            recordedAt: 3100,
        });
        const panel = panelWithRules();
        panel.render = () => {};
        panel.currentRegionId = 'Forest';
        panel.arrivedFromExitId = 'south';
        panel._replayBestPath('3100');
        expect(panel._mazeQueue.length).toBe(6);
        expect(panel._mazeQueue.getEntries().map((a) => a.actionId)).toEqual([
            'E', 'E', 'E', 'E', null, null,
        ]);
        expect(panel._mazeQueue.getEntries().every((a) => a.loops === 1)).toBe(true);
        panel._stopReplay();
    });

    it('the replay button promises the EXPANDED turn count, not the stored '
        + 'row count', () => {
        const rulesHash = hashRulesData(RULES_DATA);
        saveQueue(rulesHash, {
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'south',
            departureExitId: 'a',
            actions: [moveEntry('E', 7)],
            manaAtEntry: 100,
            manaAtExit: 90,
            manaMin: 90,
            locationsChecked: [],
            itemsPickedUp: [],
            recordedAt: 3200,
        });
        const panel = panelWithRules();
        panel.world = {
            exits: new Map([['a', { exit_id: 'a', x: 0, y: 0, targetRegion: 'B' }]]),
        };
        panel.currentRegionId = 'Forest';
        panel.arrivedFromExitId = 'south';
        const targets = panel._getReplayableTargets();
        expect(targets).toHaveLength(1);
        expect(targets[0].actionCount).toBe(7);
    });

    it('_replayBestPath no-ops on missing key', () => {
        const panel = panelWithRules();
        panel.render = () => {};
        panel.currentRegionId = 'Forest';
        panel._replayBestPath('nonexistent');
        expect(panel._replayDriver).toBeNull();
        expect(panel._mazeQueue.length).toBe(0);
    });

    it('_stopReplay clears the driver and is idempotent', () => {
        const panel = new MazeRoomUI(null, {});
        panel.render = () => {};
        // Hand-start the driver to test stop in isolation.
        panel._mazeQueue.add(waitEntry());
        panel._startReplayDriver();
        expect(panel._replayDriver).not.toBeNull();
        panel._stopReplay();
        expect(panel._replayDriver).toBeNull();
        panel._stopReplay(); // idempotent
        expect(panel._replayDriver).toBeNull();
    });

    it('region adoption resets direct-walk tracking', () => {
        const panel = new MazeRoomUI(null, {});
        panel._directWalkCost = 42;
        panel._directWalkItems = ['stale-item'];
        panel._directWalkLocations = ['stale-loc'];
        panel.applyLoadedRegion({
            region_id: 'r',
            world: makeWorld({}),
            arrivedFrom: null,
        });
        expect(panel._directWalkCost).toBe(0);
        expect(panel._directWalkItems).toEqual([]);
        expect(panel._directWalkLocations).toEqual([]);
    });

    it('_populateLoopsDrivenQueue appends moves derived from the path', () => {
        const panel = new MazeRoomUI(null, {});
        // 5x1 corridor: floors (0), no walls.
        panel.world = {
            width: 5, height: 1, tiles: new Int8Array(5),
            exits: new Map(), items: new Map(), itemLocationNames: new Map(),
        };
        panel._populateLoopsDrivenQueue(
            { type: 'regionMove', destinationRegion: 'X' },
            { x: 0, y: 0 },
            { x: 4, y: 0 },
        );
        // 4 east moves
        expect(panel._mazeQueue.getEntries()
            .map((a) => `${a.actionType}:${a.actionId ?? ''}`)).toEqual([
            'move:E', 'move:E', 'move:E', 'move:E',
        ]);
    });

    it('_populateLoopsDrivenQueue appends locationCheck terminator for location targets', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            width: 3, height: 1, tiles: new Int8Array(3),
            exits: new Map(), items: new Map(), itemLocationNames: new Map(),
        };
        panel._populateLoopsDrivenQueue(
            { type: 'locationCheck', locationName: 'Slay Yorgle' },
            { x: 0, y: 0 },
            { x: 2, y: 0 },
        );
        expect(panel._mazeQueue.getEntries()
            .map((a) => `${a.actionType}:${a.actionId ?? ''}`)).toEqual([
            'move:E', 'move:E', 'locationCheck:Slay Yorgle',
        ]);
    });

    it('_populateLoopsDrivenQueue skips path BFS when world lacks tiles', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            exits: new Map(), items: new Map(), itemLocationNames: new Map(),
        };
        expect(() => panel._populateLoopsDrivenQueue(
            { type: 'regionMove' },
            { x: 0, y: 0 },
            { x: 1, y: 1 },
        )).not.toThrow();
        // No tile data → empty queue (visualizer still drives the walk).
        expect(panel._mazeQueue.length).toBe(0);
    });

    it('_populateLoopsDrivenQueue still adds locationCheck terminator without tiles', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            exits: new Map(), items: new Map(), itemLocationNames: new Map(),
        };
        panel._populateLoopsDrivenQueue(
            { type: 'locationCheck', locationName: 'L' },
            { x: 0, y: 0 },
            { x: 1, y: 1 },
        );
        expect(panel._mazeQueue.getEntries()).toEqual([
            expect.objectContaining({
                actionType: 'locationCheck', actionId: 'L', substrate: 'maze',
            }),
        ]);
    });

    it('keyboard input is blocked while loops is driving', () => {
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            width: 5, height: 1, tiles: new Int8Array(5),
            exits: new Map(), items: new Map(), itemLocationNames: new Map(),
        };
        panel.state = { player_pos: { x: 0, y: 0 }, turn: 0 };
        panel._loopsDrivenAction = { type: 'regionMove' };
        const executor = vi.spyOn(panel, '_executeQueueAction');
        const fakeEvent = {
            key: 'ArrowRight',
            preventDefault: vi.fn(),
        };
        panel._handleKeydown(fakeEvent);
        expect(fakeEvent.preventDefault).toHaveBeenCalled();
        expect(executor).not.toHaveBeenCalled();
        expect(panel._mazeQueue.length).toBe(0);
    });

    it('region adoption stops an active replay', () => {
        _resetSavedQueueStore();
        clearRulesHashCache();
        const rulesData = { regions: { 1: ['r'] } };
        const rulesHash = hashRulesData(rulesData);
        saveQueue(rulesHash, {
            regionName: 'r',
            substrate: 'maze',
            arrivalExitId: 'entrance',
            departureExitId: 'e',
            actions: [waitEntry(2)],
            manaAtEntry: 100, manaAtExit: 98, manaMin: 98,
            locationsChecked: [], itemsPickedUp: [],
            recordedAt: 5000,
        });
        const panel = new MazeRoomUI(null, {});
        panel._cachedRulesData = rulesData;
        panel.render = () => {};
        panel.currentRegionId = 'r';
        panel.arrivedFromExitId = null;
        panel._replayBestPath('5000');
        expect(panel._replayDriver).not.toBeNull();
        // Adopting a region clears the queue + stops the replay.
        panel.applyLoadedRegion({
            region_id: 'r2',
            world: makeWorld({}),
            arrivedFrom: null,
        });
        expect(panel._replayDriver).toBeNull();
        expect(panel._mazeQueue.length).toBe(0);
    });
});

describe('MazeRoomUI — hazard runtime integration (Phase 2e)', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    function makeHazardLinear(tiles, phase = 0) {
        return {
            shape: 'linear',
            length: tiles.length,
            tiles,
            cycleLength: 2 * (tiles.length - 1),
            phase,
        };
    }

    function makeWorldWithHazards(hazards, opts = {}) {
        const w = makeWorld(opts);
        // Open floor for engine.step to operate on.
        const totalTiles = w.width * w.height;
        w.tiles = new Int8Array(totalTiles);
        w.hazards = hazards;
        return w;
    }

    function makePanelOnWorld(world, opts = {}) {
        const panel = new MazeRoomUI(null, {});
        panel.world = world;
        panel.state = {
            player_pos: opts.playerPos ?? { x: 0, y: 0 },
            turn: 0,
            inventory: new Set(),
        };
        panel.currentRegionId = opts.regionId ?? 'R';
        panel.arrivedFromExitId = opts.arrivedFrom ?? null;
        // ⛓ T4: the hazard reset reads the RESOLVED door, a field of its own
        // (a load sets both; this fixture has no load, so it sets both).
        panel.arrivalDoorId = opts.arrivedFrom ?? null;
        // Stub render so headless tests don't try to draw.
        panel.render = () => {};
        return panel;
    }

    it('_adoptLoadedRegion resets hazard phases to 0', () => {
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 1);
        const world = makeWorldWithHazards([haz], {});
        world.fogEnabled = false;
        const panel = new MazeRoomUI(null, {});
        panel.applyLoadedRegion({
            region_id: 'R',
            world,
            arrivedFrom: null,
        });
        expect(haz.phase).toBe(0);
    });

    it('_executeMoveAction skips engine.step when hazard blocks the destination', () => {
        // Hazard at (0,0), facing (1,0). Player at (2,0) tries to move
        // west to (1,0) — Rule 1 fires (1,0) = hazard's next tile.
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0);
        const world = makeWorldWithHazards([haz], { width: 4, height: 1 });
        const panel = makePanelOnWorld(world, { playerPos: { x: 2, y: 0 } });
        panel._executeMoveAction(moveEntry('W'));
        // Player didn't move (blocked); turn advanced (hazard ticked).
        expect(panel.state.player_pos).toEqual({ x: 2, y: 0 });
        expect(haz.phase).toBe(1);
    });

    it('_executeMoveAction allows + ticks when destination is clear', () => {
        // Hazard far from player. Player moves east into open floor.
        const haz = makeHazardLinear([{ x: 5, y: 0 }, { x: 5, y: 1 }], 0);
        const world = makeWorldWithHazards([haz], { width: 6, height: 2 });
        const panel = makePanelOnWorld(world, { playerPos: { x: 0, y: 0 } });
        panel._executeMoveAction(moveEntry('E'));
        expect(panel.state.player_pos).toEqual({ x: 1, y: 0 });
        expect(haz.phase).toBe(1);
    });

    it('_executeWaitAction ticks hazards even when no mana deducted', () => {
        const haz = makeHazardLinear([{ x: 5, y: 0 }, { x: 5, y: 1 }], 0);
        const world = makeWorldWithHazards([haz], { width: 6, height: 2 });
        const panel = makePanelOnWorld(world, { playerPos: { x: 0, y: 0 } });
        // externalInventory null → no mana deduction path. Wait still ticks.
        panel._executeWaitAction();
        expect(haz.phase).toBe(1);
        // ⛓ S2a: and the ENGINE turn advanced with it. Before this slice the
        // panel ticked the hazard but left `state.turn` at 0, so a
        // hand-played wait and a visualizer wait disagreed about the turn.
        expect(panel.state.turn).toBe(1);
    });

    // ⛓ S2a — the wait's turn, in the panel. `_executeWaitAction` now routes
    // through `executeMazeEntry` → `step(world, state, INPUT_WAIT)`.
    it('_executeWaitAction advances state.turn and moves nothing else', () => {
        const world = makeWorldWithHazards([], { width: 6, height: 2 });
        const panel = makePanelOnWorld(world, { playerPos: { x: 2, y: 1 } });
        panel.state.inventory = new Set(['key_red']);
        panel._executeWaitAction();
        panel._executeWaitAction();
        expect(panel.state.turn).toBe(2);
        expect(panel.state.player_pos).toEqual({ x: 2, y: 1 });
        expect([...panel.state.inventory]).toEqual(['key_red']);
    });

    it('a hazard-REFUSED wait still passes the turn — the engine never refuses a wait', () => {
        // The same fixture as the pre-tick-stomp row below, but with the
        // teleport disarmed so the turn is the only thing under test: the
        // hazard question gates the MANA CHARGE, not whether time passed.
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0);
        const world = makeWorldWithHazards([haz], { width: 3, height: 1 });
        const panel = makePanelOnWorld(world, { playerPos: { x: 1, y: 0 } });
        panel._fireHazardTeleport = () => {};
        panel._tickAndCheckHazards = () => {};
        panel._executeWaitAction();
        expect(panel.state.turn).toBe(1);
        expect(panel.state.player_pos).toEqual({ x: 1, y: 0 });
    });

    it('a queued `wait` entry reaches the engine through _executeQueueAction', () => {
        const world = makeWorldWithHazards([], { width: 6, height: 2 });
        const panel = makePanelOnWorld(world, { playerPos: { x: 0, y: 0 } });
        expect(panel._executeQueueAction(waitEntry())).toBeNull();
        expect(panel.state.turn).toBe(1);
    });

    it('_executeWaitAction rejection + stomp triggers a pre-tick teleport', () => {
        // Player at (1,0). Hazard at (0,0) facing east toward (1,0).
        // Wait would land the player on (1,0) = hazard.next — Rule 1
        // applied to wait. The pre-tick stomp check in
        // _tickAndCheckHazards fires the teleport BEFORE the hazard
        // ticks, so the player ends up at world.entrance and the
        // hazard is reset to phase 0.
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0);
        const world = makeWorldWithHazards([haz], { width: 3, height: 1 });
        const panel = makePanelOnWorld(world, { playerPos: { x: 1, y: 0 } });
        world.entrance = { x: 2, y: 0 };
        panel._executeWaitAction();
        expect(panel.state.player_pos).toEqual({ x: 2, y: 0 });
        expect(haz.phase).toBe(0);
        expect(panel.message).toMatch(/Hazard-trapped/);
    });

    it('_fireHazardTeleport moves player to world.entrance and resets hazards', () => {
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 1);
        const world = makeWorldWithHazards([haz], { width: 5, height: 5 });
        world.entrance = { x: 2, y: 2 };
        const panel = makePanelOnWorld(world, { playerPos: { x: 4, y: 4 } });
        panel._fireHazardTeleport();
        expect(panel.state.player_pos).toEqual({ x: 2, y: 2 });
        expect(haz.phase).toBe(0);
        expect(panel.message).toMatch(/Hazard-trapped/);
    });

    it('_fireHazardTeleport prefers the arrived-from exit over world.entrance', () => {
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0);
        const world = makeWorldWithHazards([haz], { width: 5, height: 5 });
        world.entrance = { x: 2, y: 2 };
        world.exits = new Map([
            ['south_door', { exit_id: 'south_door', x: 4, y: 4 }],
        ]);
        const panel = makePanelOnWorld(world, {
            playerPos: { x: 1, y: 1 },
            arrivedFrom: 'south_door',
        });
        panel._fireHazardTeleport();
        expect(panel.state.player_pos).toEqual({ x: 4, y: 4 });
    });

    it('_fireHazardTeleport clears pending queue actions + stops replay', () => {
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0);
        const world = makeWorldWithHazards([haz], { width: 5, height: 5 });
        world.entrance = { x: 0, y: 0 };
        const panel = makePanelOnWorld(world, { playerPos: { x: 2, y: 2 } });
        // Populate the queue with some pending and start a fake replay.
        panel._mazeQueue.add(moveEntry('N'));
        panel._mazeQueue.add(moveEntry('E'));
        panel._startReplayDriver();
        expect(panel._replayDriver).not.toBeNull();
        expect(panel._mazeQueue.length).toBeGreaterThan(0);
        panel._fireHazardTeleport();
        expect(panel._replayDriver).toBeNull();
        expect(panel._mazeQueue.length).toBe(0);
    });

    it('_tickAndCheckHazards is a no-op when world has no hazards', () => {
        const world = makeWorldWithHazards(undefined, { width: 3, height: 3 });
        const panel = makePanelOnWorld(world);
        expect(() => panel._tickAndCheckHazards()).not.toThrow();
        expect(panel.state.player_pos).toEqual({ x: 0, y: 0 });
    });

    it('_tickAndCheckHazards teleports when no valid move remains after the tick', () => {
        // 2x1 world: tiles (0,0) and (1,0). One hazard cycling between
        // them. Player at (0,0); the tick advances the hazard from
        // phase 0 (at (0,0)) to phase 1 (at (1,0), facing back to (0,0)).
        // After tick, hasAnyValidMove from (0,0):
        //   wait at (0,0): Rule 1 — to=(0,0)=hazard.next. BLOCKED.
        //   move E to (1,0): Rule 2 — from=(0,0)=hazard.next, to=(1,0)=hazard.cur. BLOCKED.
        //   N/S/W: off-grid. Skipped.
        // → no valid move → teleport fires. Player → world.entrance
        // and hazard phase resets to 0.
        const world = makeWorldWithHazards([
            makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0),
        ], { width: 2, height: 1 });
        world.entrance = { x: 1, y: 0 };
        const panel = makePanelOnWorld(world, { playerPos: { x: 0, y: 0 } });
        panel._tickAndCheckHazards();
        // Teleport executed.
        expect(panel.state.player_pos).toEqual({ x: 1, y: 0 });
        expect(world.hazards[0].phase).toBe(0);
        expect(panel.message).toMatch(/Hazard-trapped/);
    });

    it('_tickAndCheckHazards leaves phase + position alone when a valid move exists', () => {
        // Same shape as the above world, but bigger so the player has
        // an escape direction. Player at (0,0); after tick, the hazard
        // is at (1,0) facing (0,0). Player can move south to (0,1).
        const world = makeWorldWithHazards([
            makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0),
        ], { width: 2, height: 3 });
        world.entrance = { x: 1, y: 2 };
        const panel = makePanelOnWorld(world, { playerPos: { x: 0, y: 0 } });
        panel._tickAndCheckHazards();
        expect(panel.state.player_pos).toEqual({ x: 0, y: 0 }); // unchanged
        expect(world.hazards[0].phase).toBe(1); // tick advanced
    });

    it('waiting on a tile a hazard will step into triggers the pre-tick teleport', () => {
        // Player at (1,0). Hazard at (0,0) facing east toward (1,0).
        // Phase 0: hazard.cur=(0,0), hazard.next=(1,0). Pre-tick stomp
        // check fires (Rule 1 applied to wait) → teleport BEFORE the
        // tick advances. Without this check, the wait was silently a
        // no-op and the player walked under the hazard.
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0);
        const world = makeWorldWithHazards([haz], { width: 4, height: 1 });
        world.entrance = { x: 3, y: 0 };
        const panel = makePanelOnWorld(world, { playerPos: { x: 1, y: 0 } });
        panel._executeWaitAction();
        expect(panel.state.player_pos).toEqual({ x: 3, y: 0 });
        expect(haz.phase).toBe(0); // reset after teleport
        expect(panel.message).toMatch(/Hazard-trapped/);
    });

    it('Rule-2 bumped move leaves player on hazard.next → pre-tick teleport', () => {
        // Player at (1,0). Hazard at (0,0) facing east toward (1,0).
        // Player tries to move WEST to (0,0). Rule 2 fires (to=cur,
        // from=next). Move rejected, player stays at (1,0) which IS
        // hazard.next. Pre-tick stomp catches it → teleport.
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0);
        const world = makeWorldWithHazards([haz], { width: 4, height: 1 });
        world.entrance = { x: 3, y: 0 };
        const panel = makePanelOnWorld(world, { playerPos: { x: 1, y: 0 } });
        panel._executeMoveAction(moveEntry('W'));
        expect(panel.state.player_pos).toEqual({ x: 3, y: 0 });
        expect(haz.phase).toBe(0);
    });

    it('moving OUT from under a stomp threat is still allowed (escape works)', () => {
        // Player at (1,0) with hazard about to stomp. Player moves
        // SOUTH to (1,1) — that's not a hazard tile, so validateMove
        // passes. Move executes; tick advances hazard onto (1,0) (now
        // empty); player at (1,1) is safe. No teleport.
        const haz = makeHazardLinear([{ x: 0, y: 0 }, { x: 1, y: 0 }], 0);
        const world = makeWorldWithHazards([haz], { width: 4, height: 3 });
        world.entrance = { x: 3, y: 2 };
        const panel = makePanelOnWorld(world, { playerPos: { x: 1, y: 0 } });
        panel._executeMoveAction(moveEntry('S'));
        expect(panel.state.player_pos).toEqual({ x: 1, y: 1 });
        expect(haz.phase).toBe(1); // hazard ticked
        expect(panel.message).not.toMatch(/Hazard-trapped/);
    });

    it('_onVisualizerChange treats a turn-only advance (wait) as a tick', () => {
        // Simulate the visualizer firing _onVisualizerChange after a
        // wait: player_pos unchanged, turn advanced by 1. Substrate
        // should advance the queue, push a duplicate tile into
        // _loopsDrivenSteps, and tick hazards.
        const haz = makeHazardLinear([{ x: 5, y: 5 }, { x: 5, y: 6 }], 0);
        const world = makeWorldWithHazards([haz], { width: 8, height: 8 });
        const panel = makePanelOnWorld(world, { playerPos: { x: 0, y: 0 } });
        panel._loopsDrivenAction = { type: 'regionMove' };
        panel._loopsDrivenSteps = [{ x: 0, y: 0 }];
        panel._loopsDrivenCost = 0;
        // Fake the visualizer: turn starts at 0, wait advances to 1.
        // First call sets _lastVisualizerTurn (no wait detected on
        // first observation, by design — initial pickup).
        panel._visualizer = { getState: () => ({ player_pos: { x: 0, y: 0 }, turn: 0 }) };
        panel._mazeQueue.add(waitEntry());
        panel._onVisualizerChange();
        // Now advance the turn (simulating a wait tick).
        panel._visualizer = { getState: () => ({ player_pos: { x: 0, y: 0 }, turn: 1 }) };
        panel._onVisualizerChange();
        // Hazard ticked.
        expect(haz.phase).toBe(1);
        // Queue advanced.
        expect(panel._mazeQueue.cursor).toBe(1);
        // bestPath tracking saw a duplicate-tile step.
        expect(panel._loopsDrivenSteps).toEqual([
            { x: 0, y: 0 }, { x: 0, y: 0 },
        ]);
    });

    it('_executeMoveAction does not tick when loops is driving (visualizer does)', () => {
        const haz = makeHazardLinear([{ x: 5, y: 5 }, { x: 5, y: 6 }], 0);
        const world = makeWorldWithHazards([haz], { width: 8, height: 8 });
        const panel = makePanelOnWorld(world, { playerPos: { x: 0, y: 0 } });
        panel._loopsDrivenAction = { type: 'regionMove' };
        panel._executeMoveAction(moveEntry('E'));
        // Loops walks the visualizer; the queue-executor path
        // doesn't tick — _onVisualizerChange does.
        expect(haz.phase).toBe(0);
    });
});

// --- M3b: native live-play drain gate ---------------------------------

describe('MazeRoomUI — _shouldDeductMazeMana (M3b parked live-play drain)', () => {
    let panel;
    let livePlayRegionValue;

    function setLivePlayRegionFn(fn) {
        try { centralRegistry.publicFunctions.get('loops')?.delete('livePlayRegion'); } catch { /* ignore */ }
        if (fn) centralRegistry.registerPublicFunction('loops', 'livePlayRegion', fn);
    }

    beforeEach(() => {
        _testOnly_resetModuleState();
        panel = new MazeRoomUI(null, {});
        panel.world = makeWorld();
        panel.world.manaEnabled = true;
        panel.currentRegionId = 'region_A';
        panel._isLoopModeActive = false;
        panel._loopsDrivenAction = null;
        livePlayRegionValue = null;
        setLivePlayRegionFn(() => livePlayRegionValue);
    });

    it('no manaEnabled → never drains', () => {
        panel.world.manaEnabled = false;
        expect(panel._shouldDeductMazeMana()).toBe(false);
    });

    it('loop mode off → drains (the out-of-loop economy)', () => {
        expect(panel._shouldDeductMazeMana()).toBe(true);
    });

    it('loops-driven walks always drain, regardless of parking', () => {
        panel._isLoopModeActive = true;
        panel._loopsDrivenAction = { type: 'regionMove' };
        expect(panel._shouldDeductMazeMana()).toBe(true);
    });

    it('loop mode on, nothing parked → free (blocked-anyway hand play must not bleed mana)', () => {
        panel._isLoopModeActive = true;
        expect(panel._shouldDeductMazeMana()).toBe(false);
    });

    it('loop mode on, parked live play in THIS region → drains (rule 2: Manual/Record drain)', () => {
        panel._isLoopModeActive = true;
        livePlayRegionValue = 'region_A';
        expect(panel._shouldDeductMazeMana()).toBe(true);
    });

    it('loop mode on, parked live play in a DIFFERENT region → free', () => {
        panel._isLoopModeActive = true;
        livePlayRegionValue = 'region_B';
        expect(panel._shouldDeductMazeMana()).toBe(false);
    });

    it('loops livePlayRegion unavailable (loops disabled / test env) → free, no throw', () => {
        panel._isLoopModeActive = true;
        setLivePlayRegionFn(null);
        expect(panel._shouldDeductMazeMana()).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// Slice Q-b — the maze's own queue semantics, on the SHARED class.
//
// These rows moved here from the deleted `mazeRoomQueue.test.js`: the ones that
// pinned the SHARED behaviour (cursor, undo, serialization, subscribe) are
// `shared/actionQueue/actionQueue.test.js`'s now; the ones below are the MAZE's
// — append-and-execute on a keypress, the edit-cursor clamp, clear-pending, and
// the R1/R2/R5 recording rules.
// ---------------------------------------------------------------------------

describe('MazeRoomUI — append-and-execute on a keypress (Q-b)', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    function walkablePanel() {
        const panel = new MazeRoomUI(null, {});
        // 5x1 corridor of floor.
        panel.world = {
            width: 5, height: 1, tiles: new Int8Array(5),
            exits: new Map(), items: new Map(), obstacles: new Map(),
            itemLocationNames: new Map(),
        };
        panel.state = { player_pos: { x: 0, y: 0 }, turn: 0, inventory: new Set() };
        panel.render = () => {};
        return panel;
    }

    function keydown(panel, key) {
        panel._handleKeydown({ key, preventDefault: () => {} });
    }

    it('a keypress appends AND runs when the edit point is the tail', () => {
        const panel = walkablePanel();
        keydown(panel, 'ArrowRight');
        expect(panel._mazeQueue.length).toBe(1);
        expect(panel._mazeQueue.cursor).toBe(1);
        expect(panel.state.player_pos).toEqual({ x: 1, y: 0 });
    });

    it('each press in sequence runs in order', () => {
        const panel = walkablePanel();
        keydown(panel, 'ArrowRight');
        keydown(panel, 'd');
        keydown(panel, ' ');
        expect(panel._mazeQueue.getEntries().map((e) => e.actionType))
            .toEqual(['move', 'move', 'wait']);
        expect(panel.state.player_pos).toEqual({ x: 2, y: 0 });
    });

    it('a press with the edit cursor MID-QUEUE inserts and does NOT execute', () => {
        const panel = walkablePanel();
        // Two pending entries added programmatically (cursor stays at 0).
        panel._mazeQueue.add(moveEntry('E'));
        panel._mazeQueue.add(moveEntry('E'));
        panel._setEditCursor(1);
        const posBefore = { ...panel.state.player_pos };
        keydown(panel, ' ');
        expect(panel._mazeQueue.length).toBe(3);
        expect(panel._mazeQueue.getEntries()[1].actionType).toBe(ACTION_WAIT);
        expect(panel.state.player_pos).toEqual(posBefore);
        // The cursor advanced so the next insert lands after this one.
        expect(panel._editCursor).toBe(2);
    });

    it('a press APPENDS without executing when entries are still pending ahead', () => {
        const panel = walkablePanel();
        panel._mazeQueue.add(moveEntry('E'));
        const posBefore = { ...panel.state.player_pos };
        keydown(panel, 'ArrowRight');
        expect(panel._mazeQueue.length).toBe(2);
        expect(panel._mazeQueue.cursor).toBe(0);
        expect(panel.state.player_pos).toEqual(posBefore);
    });

    it('a REFUSED press marks the entry FAILED and names the reason, where the '
        + 'old queue marked it done and forgot', () => {
        const panel = walkablePanel();
        keydown(panel, 'ArrowUp'); // off-grid: y = -1
        const entry = panel._mazeQueue.getEntries()[0];
        expect(panel._mazeQueue.getStatus(entry.entryId).state).toBe(ActionState.FAILED);
        // ⛓ S2b: the sentence is `mazeRoomEngine.whyBlocked`'s now — a wall and
        // an off-grid target were one string before and are two.
        expect(panel._queueRefusal).toContain('off the grid');
        expect(panel.state.player_pos).toEqual({ x: 0, y: 0 });
    });
});

describe('MazeRoomUI — the edit cursor is PANEL state (Q-b)', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    function queued(n) {
        const panel = new MazeRoomUI(null, {});
        panel.render = () => {};
        for (let i = 0; i < n; i++) panel._mazeQueue.add(moveEntry('E'));
        return panel;
    }

    it('clamps a negative index up to the queue cursor', () => {
        const panel = queued(3);
        panel._mazeQueue.advance(); // one entry done
        panel._setEditCursor(-5);
        expect(panel._editCursor).toBe(1);
    });

    it('clamps overshoot down to length', () => {
        const panel = queued(2);
        panel._setEditCursor(99);
        expect(panel._editCursor).toBe(2);
    });

    it('clamps an index inside the DONE region up to the cursor — the shared '
        + 'class would have THROWN a RangeError there', () => {
        const panel = queued(3);
        panel._mazeQueue.advance();
        panel._mazeQueue.advance(); // cursor = 2
        panel._setEditCursor(0);
        expect(panel._editCursor).toBe(2);
        // And the clamped index is what reaches add().
        expect(() => panel._mazeQueue.add(moveEntry('N'), panel._clampedEditIndex()))
            .not.toThrow();
    });

    it('an UNCLAMPED done-region index really does throw — the clamp is load-'
        + 'bearing, not decorative', () => {
        const panel = queued(3);
        panel._mazeQueue.advance();
        panel._mazeQueue.advance();
        expect(() => panel._mazeQueue.add(moveEntry('N'), 0)).toThrow(RangeError);
    });

    it('null restores tail (append) behaviour', () => {
        const panel = queued(2);
        panel._setEditCursor(1);
        panel._setEditCursor(null);
        expect(panel._editCursor).toBeNull();
        expect(panel._clampedEditIndex()).toBe(2);
    });

    it('ignores a non-integer index', () => {
        const panel = queued(2);
        panel._setEditCursor(1);
        panel._setEditCursor(1.5);
        expect(panel._editCursor).toBe(1);
    });

    it('Backspace deletes the entry before the cursor and never enters the '
        + 'done region', () => {
        const panel = new MazeRoomUI(null, {});
        panel.render = () => {};
        panel.world = { width: 3, height: 1, tiles: new Int8Array(3) };
        panel.state = { player_pos: { x: 0, y: 0 }, turn: 0, inventory: new Set() };
        panel._mazeQueue.add(moveEntry('E'));
        panel._mazeQueue.advance(); // done
        panel._mazeQueue.add(moveEntry('N'));
        expect(panel._mazeQueue.length).toBe(2);
        panel._handleKeydown({ key: 'Backspace', preventDefault: () => {} });
        expect(panel._mazeQueue.length).toBe(1);
        // Nothing left to delete: the remaining entry is in the done region.
        panel._handleKeydown({ key: 'Backspace', preventDefault: () => {} });
        expect(panel._mazeQueue.length).toBe(1);
    });

    it('_clearPendingEntries preserves the done history', () => {
        const panel = queued(4);
        panel._mazeQueue.advance();
        panel._mazeQueue.advance();
        expect(panel._clearPendingEntries()).toBe(2);
        expect(panel._mazeQueue.length).toBe(2);
        expect(panel._mazeQueue.cursor).toBe(2);
        expect(panel._editCursor).toBeNull();
    });
});

describe('MazeRoomUI — R2: a replay REFUSES BY NAME rather than walking on', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    /** A 4-wide corridor with a wall the caller can raise at x = 2. */
    function corridorPanel({ wallAt = null } = {}) {
        const tiles = new Int8Array(4);
        if (wallAt !== null) tiles[wallAt] = 1; // TILE_WALL
        const panel = new MazeRoomUI(null, {});
        panel.world = {
            width: 4, height: 1, tiles,
            exits: new Map(), items: new Map(), obstacles: new Map(),
            itemLocationNames: new Map(),
        };
        panel.state = { player_pos: { x: 0, y: 0 }, turn: 0, inventory: new Set() };
        panel.render = () => {};
        return panel;
    }

    it('the ticked driver stops at the first refused entry, names the index, '
        + 'and does NOT fire the completion (so a loops block stays parked)', () => {
        vi.useFakeTimers();
        try {
            const panel = corridorPanel({ wallAt: 2 });
            panel._replayTickMs = 1;
            const onComplete = vi.fn();
            panel._replaySavedActions([moveEntry('E', 3)], { onComplete });
            vi.advanceTimersByTime(20);
            expect(panel._replayDriver).toBeNull();
            // One move ran (0 → 1); the second was refused at the wall.
            expect(panel.state.player_pos).toEqual({ x: 1, y: 0 });
            expect(panel.message).toMatch(/^Replay stopped at action 1 \(move E\): /);
            // ⛓ S2b: `whyBlocked`'s wording, through `refusalReason`.
            expect(panel.message).toContain('wall at (2,0)');
            expect(onComplete).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('the INSTANT drain obeys the same rule — the departure is not crossed', () => {
        const panel = corridorPanel({ wallAt: 2 });
        panel._crossRecordedDeparture = vi.fn(() => true);
        const onComplete = vi.fn();
        panel._replaySavedActions([moveEntry('E', 3)], {
            onComplete, departureExitId: 'east', instant: true,
        });
        expect(panel._crossRecordedDeparture).not.toHaveBeenCalled();
        expect(onComplete).not.toHaveBeenCalled();
        expect(panel.message).toContain('Replay stopped at action 1');
    });

    it('the SAME recording on the world it was recorded on runs to the end', () => {
        const panel = corridorPanel({ wallAt: null });
        panel._crossRecordedDeparture = vi.fn(() => true);
        const onComplete = vi.fn();
        panel._replaySavedActions([moveEntry('E', 3)], {
            onComplete, departureExitId: 'east', instant: true,
        });
        expect(panel.state.player_pos).toEqual({ x: 3, y: 0 });
        expect(panel._crossRecordedDeparture).toHaveBeenCalledWith('east');
        expect(onComplete).toHaveBeenCalledTimes(1);
    });

    it('a refusal the RECORDING knew about (params.refused) replays as a '
        + 'COMPLETION — reproducing it is the recording replaying correctly', () => {
        const panel = corridorPanel({ wallAt: 2 });
        const onComplete = vi.fn();
        panel._replaySavedActions(
            [
                moveEntry('E', 1),
                {
                    actionType: 'move', actionId: 'E', substrate: 'maze',
                    params: { refused: true }, loops: 1,
                },
                { actionType: 'wait', actionId: null, substrate: 'maze', loops: 1 },
            ],
            { onComplete, instant: true },
        );
        expect(panel.message).not.toContain('Replay stopped');
        expect(onComplete).toHaveBeenCalledTimes(1);
        expect(panel.state.player_pos).toEqual({ x: 1, y: 0 });
    });
});

describe('MazeRoomUI — the visit recording (R1, R5, the loops fold)', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    function recordingPanel() {
        const panel = new MazeRoomUI(null, {});
        panel.render = () => {};
        panel.currentRegionId = 'Forest';
        panel._startVisitRecording({
            region_id: 'Forest', arrivedFrom: { exit_id: 'south' },
        });
        return panel;
    }

    it('R5: the stash names its actions\' vocabulary', () => {
        const panel = recordingPanel();
        panel._finalizeVisitOnExit('north');
        expect(panel._takeLastRecording().format).toBe('actionQueue/1');
    });

    it('the recording is FOLDED: a 4-step corridor is ONE entry', () => {
        const panel = recordingPanel();
        runEntries(panel, [
            moveEntry('E'), moveEntry('E'), moveEntry('E'), moveEntry('E'),
        ]);
        panel._finalizeVisitOnExit('north');
        expect(panel._takeLastRecording().actions).toEqual([
            { actionType: 'move', actionId: 'E', substrate: 'maze', loops: 4 },
        ]);
    });

    it('the recording covers only the turns of THIS visit', () => {
        const panel = recordingPanel();
        runEntries(panel, [moveEntry('N')]);
        panel._finalizeVisitOnExit('north');
        panel._takeLastRecording();
        // A second visit, starting where the first left off.
        panel._startVisitRecording({ region_id: 'Forest', arrivedFrom: { exit_id: 'north' } });
        runEntries(panel, [moveEntry('S'), moveEntry('S')]);
        panel._finalizeVisitOnExit('south');
        expect(panel._takeLastRecording().actions).toEqual([
            { actionType: 'move', actionId: 'S', substrate: 'maze', loops: 2 },
        ]);
    });

    it('R1: itemsPickedUp is FILLED from the keyboard/replay pickup path, '
        + 'where it used to be a literal []', () => {
        const panel = recordingPanel();
        panel.world = {
            width: 3, height: 1, tiles: new Int8Array(3),
            exits: new Map(),
            items: new Map([['1,0', 'key_red']]),
            obstacles: new Map(),
            itemLocationNames: new Map([['1,0', 'Sword Room']]),
        };
        panel.externalInventory = new Set();
        panel.state = { player_pos: { x: 0, y: 0 }, turn: 0, inventory: new Set() };
        MazeRoomUI.setModuleApis({ dispatcher: { publish: () => {} } });
        try {
            panel._publishPlaybackEvents({ x: 0, y: 0 }, { x: 1, y: 0 });
        } finally {
            MazeRoomUI.setModuleApis(null);
        }
        panel._finalizeVisitOnExit('north');
        expect(panel._takeLastRecording().itemsPickedUp).toEqual(['key_red']);
    });

    it('R1: the BOT path fills it too, so a loops-delegated walk records its '
        + 'pickups', () => {
        const panel = recordingPanel();
        MazeRoomUI.setModuleApis({ dispatcher: { publish: () => {} } });
        try {
            panel._onVisualizerLocationCheck('Sword Room', 'key_red', 'Forest');
            panel._onVisualizerLocationCheck('Shield Room', 'key_red', 'Forest');
        } finally {
            MazeRoomUI.setModuleApis(null);
        }
        panel._finalizeVisitOnExit('north');
        // Deduped: the recording says WHAT was collected, not how many times.
        expect(panel._takeLastRecording().itemsPickedUp).toEqual(['key_red']);
    });

    it('a REFUSED turn stays in the recording, marked, because it consumed a '
        + 'turn the hazard phase depends on', () => {
        const panel = recordingPanel();
        panel._mazeQueue.add(moveEntry('E'));
        const id = panel._mazeQueue.getEntries()[0].entryId;
        panel._mazeQueue.updateStatus(id, { state: ActionState.FAILED, error: 'wall' });
        panel._mazeQueue.advance();
        panel._finalizeVisitOnExit('north');
        expect(panel._takeLastRecording().actions).toEqual([{
            actionType: 'move', actionId: 'E', substrate: 'maze',
            params: { refused: true }, loops: 1,
        }]);
    });

    it('two captures of the same visit are BYTE-IDENTICAL (no wall-clock ids), '
        + "which is what the store's duplicate detection compares", () => {
        const capture = () => {
            const panel = recordingPanel();
            runEntries(panel, [moveEntry('E'), moveEntry('E'), locationCheckEntry('L')]);
            panel._finalizeVisitOnExit('north');
            return JSON.stringify(panel._takeLastRecording().actions);
        };
        expect(capture()).toBe(capture());
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ SLICE R-b — THE RECORDING'S PRECONDITIONS, IN THE PANEL
 * ══════════════════════════════════════════════════════════════════════
 *
 * Census gaps R3 (`requires`) and R4 (`worldDigest`): a recording replayed
 * under a smaller inventory, or on a region that has been EDITED, is refused
 * BEFORE step 0 and NAMED — where R2 alone caught it mid-walk, after the
 * player had already been driven somewhere.
 */
describe('MazeRoomUI — R-b: a replay refuses BEFORE step 0', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    /** `######` / `#P.R.#` / `######` — a corridor with `door_red` on it. */
    function doorCorridor() {
        const w = createWorld(6, 3, {
            entrance: { x: 1, y: 1 },
            exits: [{ exit_id: 'north', x: 4, y: 1, exitName: 'north', targetRegion: 'Cave' }],
        });
        for (let x = 0; x < 6; x += 1) {
            setTile(w, x, 0, TILE_WALL);
            setTile(w, x, 2, TILE_WALL);
        }
        setTile(w, 0, 1, TILE_WALL);
        setTile(w, 5, 1, TILE_WALL);
        setObstacle(w, 3, 1, 'door_red');
        return w;
    }

    /** A panel mid-visit on `world`, holding `carrying`. */
    function visitingPanel(world, carrying = []) {
        const panel = new MazeRoomUI(null, {});
        panel.render = () => {};
        panel.currentRegionId = 'Forest';
        panel.world = world;
        panel.state = { player_pos: { x: 1, y: 1 }, turn: 0, inventory: new Set() };
        panel.externalInventory = new Set(carrying);
        panel._startVisitRecording({
            region_id: 'Forest', arrivedFrom: { exit_id: 'south' }, world,
        });
        // `_adoptLoadedRegion` calls this once the world and the playback
        // inventory are settled — at `_startVisitRecording` they are not yet.
        panel._noteVisitStart();
        return panel;
    }

    it('the recording carries BOTH fields, derived from the visit\'s own start', () => {
        const world = doorCorridor();
        const panel = visitingPanel(world, ['key_red']);
        runEntries(panel, [moveEntry('E'), moveEntry('E')]);
        panel._finalizeVisitOnExit('north');
        const rec = panel._takeLastRecording();
        expect(rec.worldDigest).toBe(mazeWorldDigest(world));
        expect(rec.requires).toEqual(['key_red']);
    });

    it('…and an empty-handed visit that never crossed the door needs nothing', () => {
        const world = doorCorridor();
        const panel = visitingPanel(world);
        runEntries(panel, [moveEntry('E')]);
        panel._finalizeVisitOnExit('north');
        expect(panel._takeLastRecording().requires).toEqual([]);
    });

    it('a replay on an EDITED world refuses before the first step, naming the digest', () => {
        const world = doorCorridor();
        const panel = visitingPanel(world, ['key_red']);
        runEntries(panel, [moveEntry('E'), moveEntry('E')]);
        panel._finalizeVisitOnExit('north');
        const rec = panel._takeLastRecording();

        // The region is EDITED — one tile — and the recording replayed onto it.
        const edited = doorCorridor();
        setTile(edited, 4, 1, TILE_WALL);
        const replayer = new MazeRoomUI(null, {});
        replayer.render = () => {};
        replayer.world = edited;
        replayer.state = { player_pos: { x: 1, y: 1 }, turn: 0, inventory: new Set() };
        replayer.externalInventory = new Set(['key_red']);
        const started = replayer._replaySavedActions(rec.actions, {
            departureExitId: 'north', recording: rec,
        });
        expect(started).toBe(false);
        expect(replayer.message).toContain(`digest ${rec.worldDigest}`);
        expect(replayer.message).toContain('the level moved or was edited');
        // ⛔ NOTHING WAS QUEUED — the block is left PARKED, which is what makes
        //   a withheld completion mean "no departure crossed".
        expect(replayer._mazeQueue.length).toBe(0);
    });

    it('a replay lacking a required key refuses NAMING it, and queues nothing', () => {
        const world = doorCorridor();
        const panel = visitingPanel(world, ['key_red']);
        runEntries(panel, [moveEntry('E'), moveEntry('E')]);
        panel._finalizeVisitOnExit('north');
        const rec = panel._takeLastRecording();

        const replayer = new MazeRoomUI(null, {});
        replayer.render = () => {};
        replayer.world = doorCorridor();
        replayer.state = { player_pos: { x: 1, y: 1 }, turn: 0, inventory: new Set() };
        replayer.externalInventory = new Set(); // the key is gone this loop
        expect(replayer._replaySavedActions(rec.actions, {
            departureExitId: 'north', recording: rec,
        })).toBe(false);
        expect(replayer.message).toBe('Replay refused before it started: this walk needs '
            + 'key_red, and the start inventory holds none of them');
        expect(replayer._mazeQueue.length).toBe(0);
    });

    it('a recording that predates this slice still replays — R2 is the net', () => {
        const replayer = new MazeRoomUI(null, {});
        replayer.render = () => {};
        replayer.world = doorCorridor();
        replayer.state = { player_pos: { x: 1, y: 1 }, turn: 0, inventory: new Set() };
        replayer.externalInventory = new Set();
        // No `recording` opt at all (the shape every caller had before R-b) …
        expect(replayer._replaySavedActions([moveEntry('E')], {})).toBe(true);
        replayer._stopReplay();
        replayer._mazeQueue.clear();
        // … and an envelope carrying neither field.
        expect(replayer._replaySavedActions([moveEntry('E')], {
            recording: { actions: [moveEntry('E')] },
        })).toBe(true);
        replayer._stopReplay();
    });

    /**
     * ⛓ THE PICKER **LABELS** A STALE RECORDING RATHER THAN HIDING IT — a
     * recording that vanished would be indistinguishable from one that was
     * never made, and the picker is the only surface that can say why.
     */
    it('_getReplayableTargets LABELS a recording whose digest no longer matches', () => {
        _resetSavedQueueStore();
        clearRulesHashCache();
        const rulesData = { regions: { 1: ['Forest'] } };
        const rulesHash = hashRulesData(rulesData);
        const world = doorCorridor();
        const stale = doorCorridor();
        setTile(stale, 4, 1, TILE_WALL);
        saveQueue(rulesHash, {
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'entrance',
            departureExitId: 'north',
            actions: [moveEntry('E')],
            manaAtEntry: 100,
            manaAtExit: 100,
            manaMin: 100,
            locationsChecked: [],
            itemsPickedUp: [],
            worldDigest: mazeWorldDigest(stale),
            ordinal: 0,
            recordedAt: 1,
        });
        saveQueue(rulesHash, {
            regionName: 'Forest',
            substrate: 'maze',
            arrivalExitId: 'entrance',
            departureExitId: 'north',
            actions: [moveEntry('E'), moveEntry('E')],
            manaAtEntry: 100,
            manaAtExit: 100,
            manaMin: 100,
            locationsChecked: [],
            itemsPickedUp: [],
            worldDigest: mazeWorldDigest(world),
            // ⚠ A DIFFERENT ORDINAL, and the store is why: its tag is
            // (arrivalExitId, ordinal) and a save REPLACES the same tag, so two
            // recordings of the same block cannot coexist for the picker to
            // choose between. The stale label is what a SECOND block's
            // recording, or an untouched history entry, gets.
            ordinal: 1,
            recordedAt: 2,
        });
        const panel = new MazeRoomUI(null, {});
        panel.render = () => {};
        panel._cachedRulesData = rulesData;
        panel.currentRegionId = 'Forest';
        panel.world = world;
        const targets = panel._getReplayableTargets();
        expect(targets).toHaveLength(2);
        const byKey = Object.fromEntries(targets.map((t) => [t.key, t]));
        expect(byKey['1'].stale).toBe(true);
        expect(byKey['1'].label).toContain('recorded on an older version of this level');
        expect(byKey['2'].stale).toBe(false);
        expect(byKey['2'].label).not.toContain('older version');
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ D2 / DEDUP M6 — THE CANVAS CLICK, MEASURED UNDER A SCALED CANVAS
 * ══════════════════════════════════════════════════════════════════════
 *
 * The panel divided by the INTRINSIC `TILE_PX` and ignored the canvas's own
 * 1 px border, which `getBoundingClientRect` includes. Both are wrong the
 * moment the browser presents the canvas at anything but 1:1 — a CSS width, a
 * page zoom or a device-pixel ratio all do it — and the editor then painted a
 * cell several tiles from the one the person clicked.
 *
 * ⛔ MEASURED, NOT REASONED: each row computes what the OLD arithmetic
 * answered for the same point and asserts the new answer differs from it, so a
 * row cannot pass by agreeing with the bug (a fixed point is not correctness).
 */
describe('MazeRoomUI — a canvas click is `tileAtPoint`\'s answer, not `/ TILE_PX`', () => {
    /** `.maze-room-canvas` has `border: 1px solid #333` — restated HERE, in the
     *  fixture, because the fixture is describing a page the test cannot load. */
    const CSS_BORDER_PX = 1;
    const ROOM = { width: 8, height: 6 };

    function makeEditPanel() {
        const panel = new MazeRoomUI(null, {});
        panel.world = makeWorld(ROOM);
        panel.state = { player_pos: { x: 0, y: 0 }, turn: 0, inventory: new Set() };
        panel.editMode = true;
        panel.render = () => {};
        const painted = [];
        // ⛓ The editor is stubbed so the row reads WHICH CELL was addressed and
        //   nothing else; `_ensureEditor` refreshes libraries on the held one.
        panel._editor = {
            setLibraries: () => {},
            applyAt: (world, x, y) => {
                painted.push({ x, y });
                return { ok: false, description: 'stub', type: 'noop' };
            },
        };
        return { panel, painted };
    }

    /** A canvas presented at `scale` x its intrinsic size, with a CSS border. */
    const canvasAt = ({ scale = 1, border = 0 } = {}) => ({
        getBoundingClientRect: () => ({
            left: 100,
            top: 50,
            width: ROOM.width * TILE_PX * scale + 2 * border,
            height: ROOM.height * TILE_PX * scale + 2 * border,
        }),
        ownerDocument: {
            defaultView: {
                getComputedStyle: () => ({
                    borderLeftWidth: `${border}px`,
                    borderTopWidth: `${border}px`,
                    borderRightWidth: `${border}px`,
                    borderBottomWidth: `${border}px`,
                }),
            },
        },
    });

    /** ⛔ THE ARITHMETIC THIS SLICE REMOVED, kept as the row's control. */
    const oldAnswer = (canvas, clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        return {
            x: Math.floor((clientX - rect.left) / TILE_PX),
            y: Math.floor((clientY - rect.top) / TILE_PX),
        };
    };

    const click = (panel, canvas, clientX, clientY) =>
        panel._handleCanvasClick({ clientX, clientY }, canvas);

    it('⛔ a 2x-scaled canvas: the visual CENTRE of tile (3,2) is tile (3,2) — the old '
        + 'arithmetic said (7,5)', () => {
        const { panel, painted } = makeEditPanel();
        const canvas = canvasAt({ scale: 2 });
        const rect = canvas.getBoundingClientRect();
        const cx = rect.left + (3 + 0.5) * TILE_PX * 2;
        const cy = rect.top + (2 + 0.5) * TILE_PX * 2;
        expect(oldAnswer(canvas, cx, cy)).toEqual({ x: 7, y: 5 });
        click(panel, canvas, cx, cy);
        expect(painted).toEqual([{ x: 3, y: 2 }]);
    });

    it('⛔ …and its top-left CORNER is the same tile — the old arithmetic said (6,4)', () => {
        const { panel, painted } = makeEditPanel();
        const canvas = canvasAt({ scale: 2 });
        const rect = canvas.getBoundingClientRect();
        const ox = rect.left + 3 * TILE_PX * 2;
        const oy = rect.top + 2 * TILE_PX * 2;
        expect(oldAnswer(canvas, ox, oy)).toEqual({ x: 6, y: 4 });
        click(panel, canvas, ox, oy);
        expect(painted).toEqual([{ x: 3, y: 2 }]);
    });

    it('⛓ every visual pixel of a tile is that tile, at both edges of the box', () => {
        const { panel, painted } = makeEditPanel();
        const canvas = canvasAt({ scale: 2 });
        const rect = canvas.getBoundingClientRect();
        // first pixel of tile (3,2) and its last pixel, at 2x
        click(panel, canvas, rect.left + 3 * TILE_PX * 2, rect.top + 2 * TILE_PX * 2);
        click(panel, canvas, rect.left + 4 * TILE_PX * 2 - 1, rect.top + 3 * TILE_PX * 2 - 1);
        expect(painted).toEqual([{ x: 3, y: 2 }, { x: 3, y: 2 }]);
    });

    it('⛔ the 1 px BORDER is subtracted — a click on the first pixel of tile (5,4) is '
        + 'tile (5,4), and NOT the neighbour (4,3) the border-blind arithmetic names', () => {
        const { panel, painted } = makeEditPanel();
        const canvas = canvasAt({ border: CSS_BORDER_PX });
        const rect = canvas.getBoundingClientRect();
        // ⛓ The point is DERIVED: one border in, then five whole tiles across
        //   and four down — the first pixel the room paints for tile (5,4).
        const px = rect.left + CSS_BORDER_PX + 5 * TILE_PX;
        const py = rect.top + CSS_BORDER_PX + 4 * TILE_PX;
        click(panel, canvas, px, py);
        expect(painted).toEqual([{ x: 5, y: 4 }]);
        /**
         * ⛔ THE CONTROL — the same point, scaled by the BORDER BOX instead of
         * the content box, is one tile up and one tile left. The border is a
         * single pixel and it still moves the answer, because the error is a
         * RATIO error: it grows with the distance from the origin.
         */
        const borderBlind = (client, origin, extent, n) =>
            Math.floor(((client - origin) * n) / extent);
        expect(borderBlind(px, rect.left, rect.width, ROOM.width)).toBe(4);
        expect(borderBlind(py, rect.top, rect.height, ROOM.height)).toBe(3);
    });

    it('⛓ a point off the room paints nothing and does not throw — the panel is not a lab, '
        + 'so the refusal is SILENT but it is `tileAtPoint`\'s', () => {
        const { panel, painted } = makeEditPanel();
        const canvas = canvasAt({ scale: 2 });
        const rect = canvas.getBoundingClientRect();
        expect(() => click(panel, canvas, rect.left + rect.width + 40, rect.top + 5)).not.toThrow();
        expect(() => click(panel, canvas, rect.left - 40, rect.top + 5)).not.toThrow();
        expect(painted).toEqual([]);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ D5 — THE VISUALIZER MIRROR COPIES THE **TURN**, NOT ONLY THE POSITION
 * ══════════════════════════════════════════════════════════════════════
 *
 * §30's residue, named by S2a and left for whoever next touched the mirror:
 * `_onVisualizerChange` copied `vState.player_pos` into `this.state` and
 * tracked `_lastVisualizerTurn` for the wait mirror, but never wrote
 * `this.state.turn` — so during a loops-delegated walk the panel's own counter
 * stood still and *"Reached exit in N steps."* under-counted the whole walk.
 */
describe('MazeRoomUI — a delegated walk advances the panel\'s OWN turn counter (D5)', () => {
    beforeEach(() => {
        _testOnly_resetModuleState();
        resetDiscoverySingleton();
    });

    /** A delegated walk: `moves` tile-steps east and `waits` turn-only ticks,
     *  played through the mirror exactly as the visualizer's tick fires it. */
    function delegate(panel, { moves, waits }) {
        let turn = 0;
        let pos = { ...panel.state.player_pos };
        const tick = () => {
            panel._visualizer = { getState: () => ({ player_pos: { ...pos }, turn }) };
            panel._onVisualizerChange();
        };
        // ⛓ The first observation only PRIMES `_lastVisualizerTurn` (by design —
        //   it is the pickup, not a tick), so the walk starts from turn 0.
        tick();
        for (let i = 0; i < moves; i += 1) {
            pos = { x: pos.x + 1, y: pos.y };
            turn += 1;
            tick();
        }
        for (let i = 0; i < waits; i += 1) {
            turn += 1;
            tick();
        }
    }

    it('⛔ k moves and w waits leave `state.turn` at k + w', () => {
        const world = createWorld(8, 6, {
            entrance: { x: 0, y: 0 }, exits: [{ exit_id: 'E', x: 5, y: 0 }],
        });
        const panel = new MazeRoomUI(null, {});
        panel.world = world;
        panel.state = { player_pos: { x: 0, y: 0 }, turn: 0, inventory: new Set() };
        panel.currentRegionId = 'R';
        panel.render = () => {};
        panel._loopsDrivenAction = { type: 'regionMove' };
        panel._loopsDrivenSteps = [{ x: 0, y: 0 }];
        panel._loopsDrivenCost = 0;

        delegate(panel, { moves: 3, waits: 2 });

        expect(panel.state.player_pos).toEqual({ x: 3, y: 0 });
        expect(panel.state.turn).toBe(5);
    });

    it('⛔ …and the end-of-region message SAYS so — it used to under-count the whole walk',
        () => {
            const world = createWorld(8, 6, {
                entrance: { x: 0, y: 0 }, exits: [{ exit_id: 'E', x: 4, y: 0 }],
            });
            const panel = new MazeRoomUI(null, {});
            panel.world = world;
            panel.state = { player_pos: { x: 0, y: 0 }, turn: 0, inventory: new Set() };
            panel.currentRegionId = 'R';
            panel.render = () => {};
            panel._loopsDrivenAction = { type: 'regionMove' };
            panel._loopsDrivenSteps = [{ x: 0, y: 0 }];
            panel._loopsDrivenCost = 0;

            // 3 delegated moves to (3,0) and 2 delegated waits — 5 turns.
            delegate(panel, { moves: 3, waits: 2 });
            // The walk ends; the person takes the last step onto the exit.
            panel._loopsDrivenAction = null;
            panel._executeMoveAction(moveEntry('E'));

            expect(panel.state.player_pos).toEqual({ x: 4, y: 0 });
            expect(panel.state.turn).toBe(6);
            expect(panel.message).toBe('Reached exit in 6 steps.');
        });

    it('⛓ a visualizer that carries no counter leaves the panel\'s number alone', () => {
        // ⛔ The guard is on the TYPE, not on truthiness: an older stub with no
        //   `turn` must not blank a counter the panel has been keeping.
        const world = createWorld(8, 6, { entrance: { x: 0, y: 0 } });
        const panel = new MazeRoomUI(null, {});
        panel.world = world;
        panel.state = { player_pos: { x: 0, y: 0 }, turn: 7, inventory: new Set() };
        panel.currentRegionId = 'R';
        panel.render = () => {};
        panel._visualizer = { getState: () => ({ player_pos: { x: 1, y: 0 } }) };
        panel._onVisualizerChange();
        expect(panel.state.player_pos).toEqual({ x: 1, y: 0 });
        expect(panel.state.turn).toBe(7);
    });
});

/**
 * ⛓ CONTENT SETS GEN-2 — A NEW DOCUMENT WITHOUT THE PANEL'S ROOM UNBINDS IT (`_unbindStaleRegion`, called on every
 * `stateManager:rawJsonDataLoaded`). Measured in the in-app batch: `playback-bot-tile-kinds-demo` then
 * `playback-bot-walk-order` went STUCK while the panel stayed bound to the demo's YellowCastle room, whose name the
 * plain Adventure world it then walked shares.
 */
describe('GEN-2 — _unbindStaleRegion', () => {
    const bound = () => {
        const panel = new MazeRoomUI(null, {});
        panel.render = () => {};
        panel.applyLoadedRegion({ region_id: 'YellowCastle', world: makeWorld(), arrivedFrom: null });
        return panel;
    };

    it('a document with no sidecar for the bound region returns the panel to its unbound state (visualizer too)', () => {
        const panel = bound();
        expect(panel.currentRegionId).toBe('YellowCastle');
        expect(panel.world).not.toBeNull();
        panel._unbindStaleRegion({ preset_sidecars: {} }, '1');
        expect(panel.world).toBeNull();
        expect(panel.state).toBeNull();
        expect(panel.currentRegionId).toBeNull();
        expect(panel.externalInventory).toBeNull();
        expect(panel._visualizer.regionId).toBeNull();
        expect(panel.getPlaybackController().walkTo({ kind: 'location', name: 'Chalice Home' })).toBe(false);
    });

    it('a document that still has the region (a reload, a regenerate) keeps the binding', () => {
        const panel = bound();
        const world = panel.world;
        panel._unbindStaleRegion({ preset_sidecars: { 1: { YellowCastle: { substrate: 'maze' } } } }, '1');
        expect(panel.world).toBe(world);
        expect(panel.currentRegionId).toBe('YellowCastle');
    });

    it('a standalone world (no region) is never touched', () => {
        const panel = new MazeRoomUI(null, {});
        panel.render = () => {};
        const world = makeWorld();
        panel.world = world;
        panel._unbindStaleRegion({ preset_sidecars: {} }, '1');
        expect(panel.world).toBe(world);
    });
});
