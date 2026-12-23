import { describe, it, expect, vi } from 'vitest';

import { MazeRoomVisualizer } from './mazeRoomVisualizer.js';
import {
    createWorld,
    setTile,
    setItem,
    setObstacle,
    setEntrance,
    TILE_FLOOR,
    TILE_WALL,
    setConsumableTile,
    setManaTile,
    INPUT_E,
    INPUT_WAIT,
} from './mazeRoomEngine.js';

const ITEM_LIB = {
    key_red: { name: 'Red Key' },
};
const OBSTACLE_LIB = {
    door_red: {
        clear_set_type: 'rule',
        clear_rule: { rule: 'Has', args: { item_name: 'key_red' } },
    },
};

function makeOpenWorld(width = 5, height = 3, { withDefaultExit = false } = {}) {
    if (height < 2) height = 2;
    if (width < 2) width = 2;
    const world = createWorld(width, height, {
        itemLib: ITEM_LIB,
        obstacleLib: OBSTACLE_LIB,
        // Suppress createWorld's "default exit at bottom-right" for
        // tests that intend a no-exit region.
        ...(withDefaultExit ? {} : { exits: [] }),
    });
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            setTile(world, x, y, TILE_FLOOR);
        }
    }
    setEntrance(world, 0, 0);
    return world;
}

function makeFakeEventBus() {
    const events = [];
    return {
        events,
        publish(topic, payload) { events.push({ topic, payload }); },
    };
}

describe('MazeRoomVisualizer — initialization', () => {
    it('starts not running, with no plan', () => {
        const v = new MazeRoomVisualizer({});
        expect(v.isRunning()).toBe(false);
        expect(v.isCompleted()).toBe(false);
        expect(v.isStuck()).toBe(false);
    });

    it('setWorld populates entrance state', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld();
        setItem(world, 4, 0, 'key_red');
        v.setWorld(world, 'TestRegion');
        const s = v.getState();
        expect(s.player_pos).toEqual({ x: 0, y: 0 });
        expect(s.inventory.size).toBe(0);
        expect(s.log).toEqual([]);
    });

    it('setWorld with spawnAt overrides the entrance spawn', () => {
        // Cross-region back-traversal regression: the panel resolves
        // arrivedFrom.exit_id to a non-entrance tile and needs the
        // visualizer's state to land there too — otherwise the
        // visualizer's _notifyChange callback mirrors the (wrong)
        // entrance-spawn back into the panel and clobbers the panel's
        // arrival position.
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 3);
        v.setWorld(world, 'TestRegion', { spawnAt: { x: 4, y: 2 } });
        const s = v.getState();
        expect(s.player_pos).toEqual({ x: 4, y: 2 });
    });

    it('setWorld with spawnAt + onStateChange notifies with the override pos', () => {
        // The _onVisualizerChange callback reads getState().player_pos
        // and mirrors it into the panel; the override must be present
        // by the time _notifyChange fires.
        const seen = [];
        const v = new MazeRoomVisualizer({
            onStateChange: () => seen.push(v.getState().player_pos),
        });
        const world = makeOpenWorld(5, 3);
        v.setWorld(world, 'TestRegion', { spawnAt: { x: 3, y: 1 } });
        expect(seen.at(-1)).toEqual({ x: 3, y: 1 });
    });

    it('re-entry into the same region clears _awaitingRegionLoad and applies spawnAt', () => {
        // Regression: when bouncing maze -> text-adventure -> maze, the
        // procgen-player warehouse hands the same world reference back.
        // The previous shortcut returned early and left
        // _awaitingRegionLoad stuck at true (set by the prior exit-
        // cross), so subsequent _ticks early-returned at the gate even
        // though the load was complete and the bot's clock was running.
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 3);
        v.setWorld(world, 'R');
        // Simulate the exit-cross side-effect that the visualizer's
        // own _tick performs when it walks onto an exit tile.
        v._awaitingRegionLoad = true;
        // Re-entry with the same world reference + a different spawn.
        v.setWorld(world, 'R', { spawnAt: { x: 4, y: 2 } });
        expect(v._awaitingRegionLoad).toBe(false);
        expect(v.getState().player_pos).toEqual({ x: 4, y: 2 });
    });
});

describe('MazeRoomVisualizer — basic walk', () => {
    it('walks to the only item, picks it up, and completes', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 1);
        setItem(world, 4, 0, 'key_red');
        if (!world.itemLocationNames) world.itemLocationNames = new Map();
        world.itemLocationNames.set('4,0', 'Red Key Pickup');

        v.setWorld(world, 'R');
        v.instant();
        const s = v.getState();
        expect(s.completed).toBe(true);
        expect(s.inventory.has('key_red')).toBe(true);
        expect(s.checkedLocations.has('Red Key Pickup')).toBe(true);
        // Should have at least one pickup entry in the log.
        expect(s.log.some((e) => e.type === 'pickup' && e.itemId === 'key_red')).toBe(true);
    });

    it('logs each move step with from/to coordinates', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(3, 1);
        setItem(world, 2, 0, 'key_red');
        v.setWorld(world, 'R');
        v.step();
        const s = v.getState();
        const stepEntries = s.log.filter((e) => e.type === 'step');
        expect(stepEntries.length).toBe(1);
        expect(stepEntries[0]).toMatchObject({ from: { x: 0, y: 0 }, to: { x: 1, y: 0 }, input: 'E' });
    });
});

describe('MazeRoomVisualizer — blocked-by-obstacle rule eval surface', () => {
    it('completes without picking up an item locked behind an unclearable door', () => {
        const v = new MazeRoomVisualizer({});
        // Layout: 3x2. Entrance (0,0); door_red at (1,0) blocks the
        // direct E path; walls along the alternate (south) path force
        // the door to be the only route to key_red at (2,0).
        const world = makeOpenWorld(3, 2);
        setTile(world, 0, 1, TILE_WALL);
        setTile(world, 1, 1, TILE_WALL);
        setTile(world, 2, 1, TILE_WALL);
        setObstacle(world, 1, 0, 'door_red');
        setItem(world, 2, 0, 'key_red');
        if (!world.itemLocationNames) world.itemLocationNames = new Map();
        world.itemLocationNames.set('2,0', 'Locked Pickup');

        v.setWorld(world, 'R');
        v.instant();
        const s = v.getState();
        expect(s.completed).toBe(true);
        expect(s.inventory.has('key_red')).toBe(false);
        expect(s.checkedLocations.has('Locked Pickup')).toBe(false);
    });

    it('logs an obstacle-blocked step when a planned move is refused at execution', () => {
        // Force the planner-then-blocked path: BFS plans through (1,0)
        // because no obstacle is present at plan time, but we mutate
        // the world to drop the door in mid-plan. Simulates a race —
        // the underlying point is verifying the blocked-step formatting.
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(3, 1);
        setItem(world, 2, 0, 'key_red');
        if (!world.itemLocationNames) world.itemLocationNames = new Map();
        world.itemLocationNames.set('2,0', 'Item');

        v.setWorld(world, 'R');
        v.step(); // plan computed at this tick; player moved to (1,0)

        // Now drop a door at (2,0) so the next planned step is blocked.
        setObstacle(world, 2, 0, 'door_red');
        v.step();
        const s = v.getState();
        const blocked = s.log.find((e) => e.type === 'blocked');
        expect(blocked).toBeTruthy();
        expect(blocked.obstacleId).toBe('door_red');
        expect(blocked.description).toMatch(/door_red/);
        expect(blocked.description).toMatch(/Has\(key_red\)/);
        expect(s.stuck).toBe(true);
    });
});

describe('MazeRoomVisualizer — playback events', () => {
    it('publishes playback:snapshotUpdated on each tick', () => {
        const bus = makeFakeEventBus();
        const v = new MazeRoomVisualizer({ eventBus: bus });
        const world = makeOpenWorld(3, 1);
        setItem(world, 2, 0, 'key_red');
        if (!world.itemLocationNames) world.itemLocationNames = new Map();
        world.itemLocationNames.set('2,0', 'Pickup');

        v.setWorld(world, 'R');
        v.step();
        v.step();
        const playbackEvents = bus.events.filter((e) => e.topic === 'playback:snapshotUpdated');
        expect(playbackEvents.length).toBeGreaterThan(0);
        // Last published snapshot should reflect the pickup.
        const lastPayload = playbackEvents[playbackEvents.length - 1].payload;
        expect(lastPayload.snapshot.checkedLocations).toContain('Pickup');
        expect(lastPayload.source).toBe('mazeRoomVisualizer');
    });

    it('does NOT publish stateManager:snapshotUpdated', () => {
        const bus = makeFakeEventBus();
        const v = new MazeRoomVisualizer({ eventBus: bus });
        const world = makeOpenWorld(2, 1);
        setItem(world, 1, 0, 'key_red');
        v.setWorld(world, 'R');
        v.instant();
        const smEvents = bus.events.filter((e) => e.topic === 'stateManager:snapshotUpdated');
        expect(smEvents.length).toBe(0);
    });

    it('fires onLocationCheck when stepping onto a named-pickup tile', () => {
        // Bot-driven playback regression: without this callback, the
        // panel never publishes user:locationCheck for visualizer
        // pickups (only keyboard play does, via _publishPlaybackEvents).
        // The bot then waits forever for an event that never fires.
        const events = [];
        const v = new MazeRoomVisualizer({
            onLocationCheck: (locationName, itemId, regionId) => {
                events.push({ locationName, itemId, regionId });
            },
        });
        const world = makeOpenWorld(3, 1);
        setItem(world, 2, 0, 'key_red');
        if (!world.itemLocationNames) world.itemLocationNames = new Map();
        world.itemLocationNames.set('2,0', 'Pickup A');
        v.setWorld(world, 'TestRegion');
        v.instant();
        expect(events).toEqual([
            { locationName: 'Pickup A', itemId: 'key_red', regionId: 'TestRegion' },
        ]);
    });

    it('skips onLocationCheck when the picked-up tile has no locationName', () => {
        // Generate dev flow: items placed without itemLocationNames
        // shouldn't fire dispatcher events (no AP-canonical name to
        // attach the check to).
        const events = [];
        const v = new MazeRoomVisualizer({
            onLocationCheck: (locationName, itemId, regionId) => {
                events.push({ locationName, itemId, regionId });
            },
        });
        const world = makeOpenWorld(3, 1);
        setItem(world, 2, 0, 'key_red');     // no itemLocationNames entry
        v.setWorld(world, 'R');
        v.instant();
        expect(events).toEqual([]);
    });

    it('does not re-fire onLocationCheck when stepping over an already-collected tile', () => {
        // Bot-driven playback regression: walking back over a
        // previously-collected item tile (e.g. on a return trip
        // through a region) was firing onLocationCheck again, which
        // spammed user:locationCheck on the dispatcher and lit up
        // stateManager's "already-checked" reject path. The visualizer
        // now suppresses repeat pickups the same way keyboard play
        // (_publishPlaybackEvents) always did.
        const events = [];
        const v = new MazeRoomVisualizer({
            onLocationCheck: (locationName) => events.push(locationName),
        });
        // 5x1 row: entrance at (0,0), key at (2,0). Walk to (4,0) and
        // back through (2,0) — second visit must not fire.
        const world = makeOpenWorld(5, 1);
        setItem(world, 2, 0, 'key_red');
        if (!world.itemLocationNames) world.itemLocationNames = new Map();
        world.itemLocationNames.set('2,0', 'Single Pickup');
        v.setWorld(world, 'R');
        // Drive manually: walkToTile gives a deterministic path so we
        // don't rely on greedy-mode targeting decisions.
        v.walkToTile({ x: 4, y: 0 });
        v.step(); v.step();   // (0,0) → (1,0) → (2,0)  — first pickup
        v.step(); v.step();   // → (3,0) → (4,0)
        v.walkToTile({ x: 0, y: 0 });
        v.step(); v.step();   // (4,0) → (3,0) → (2,0)  — repeat pickup, must skip
        v.step(); v.step();   // → (1,0) → (0,0)
        expect(events).toEqual(['Single Pickup']);
    });

    it('repeat pickups do not push a "Picked up" log entry', () => {
        // Same setup as above, but verifies the visualizer's internal
        // step log doesn't lie about a re-pickup. The trace should
        // read like a plain step on the second visit.
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 1);
        setItem(world, 2, 0, 'key_red');
        if (!world.itemLocationNames) world.itemLocationNames = new Map();
        world.itemLocationNames.set('2,0', 'Single Pickup');
        v.setWorld(world, 'R');
        v.walkToTile({ x: 4, y: 0 });
        v.step(); v.step(); v.step(); v.step();
        v.walkToTile({ x: 0, y: 0 });
        v.step(); v.step(); v.step(); v.step();
        const pickupLogs = v.getState().log.filter((e) => e.type === 'pickup');
        expect(pickupLogs).toHaveLength(1);
        expect(pickupLogs[0].locationName).toBe('Single Pickup');
    });
});

// ⛓ S2a — the visualizer used to carry a PRIVATE wait branch ahead of `step`
// (turn += 1, its own log row, its own notify). It shipped with NO test of
// its own, which is why deleting it moved nothing: these rows are the pin the
// branch never had, written against the engine path that replaced it.
describe('MazeRoomVisualizer — WAIT goes through engine.step (S2a)', () => {
    /** Put an explicit plan on the visualizer and step it, no planner. */
    function drivePlan(v, plan) {
        v._target = { kind: 'tile', x: 0, y: 0, name: 'fixture' };
        v._plan = plan;
        v._planIdx = 0;
        for (let i = 0; i < plan.length; i++) v.step();
    }

    it('a wait advances the turn and leaves the player where they were', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 1);
        v.setWorld(world, 'R');
        expect(v.getState().turn).toBe(0);
        drivePlan(v, [INPUT_WAIT, INPUT_WAIT]);
        expect(v.getState().turn).toBe(2);
        expect(v.getState().player_pos).toEqual({ x: 0, y: 0 });
        expect(v.isStuck()).toBe(false);
    });

    it('logs the wait as a step with from === to and the new turn', () => {
        const v = new MazeRoomVisualizer({});
        v.setWorld(makeOpenWorld(5, 1), 'R');
        drivePlan(v, [INPUT_E, INPUT_WAIT]);
        const steps = v.getState().log.filter((e) => e.type === 'step');
        expect(steps).toHaveLength(2);
        const wait = steps[1];
        expect(wait.input).toBe(INPUT_WAIT);
        expect(wait.from).toEqual({ x: 1, y: 0 });
        expect(wait.to).toEqual({ x: 1, y: 0 });
        expect(wait.turn).toBe(2);
        expect(wait.events).toEqual([]);
    });

    it('a wait on an item tile fires NO pickup event and NO pickup log', () => {
        const events = [];
        const v = new MazeRoomVisualizer({
            onLocationCheck: (locationName) => events.push(locationName),
        });
        const world = makeOpenWorld(5, 1);
        setItem(world, 1, 0, 'key_red');
        if (!world.itemLocationNames) world.itemLocationNames = new Map();
        world.itemLocationNames.set('1,0', 'Single Pickup');
        v.setWorld(world, 'R');
        drivePlan(v, [INPUT_E, INPUT_WAIT, INPUT_WAIT]);
        // One arrival, one pickup — the two waits on the same tile add none.
        expect(events).toEqual(['Single Pickup']);
        expect(v.getState().log.filter((e) => e.type === 'pickup')).toHaveLength(1);
        expect(v.getState().turn).toBe(3);
    });

    it('notifies on a wait, so the panel sees the tick', () => {
        const seen = [];
        const v = new MazeRoomVisualizer({ onStateChange: () => seen.push(v.getState().turn) });
        v.setWorld(makeOpenWorld(5, 1), 'R');
        seen.length = 0;
        drivePlan(v, [INPUT_WAIT]);
        expect(seen.at(-1)).toBe(1);
    });

    it('getState() carries `turn` — the panel\'s wait detector reads it', () => {
        // ⚠ It did NOT before S2a: `_onVisualizerChange`'s `waitHappened`
        // branch tests `typeof vState.turn === 'number'`, which was false on
        // every tick, so the branch never ran. Exposing the field arms it.
        const v = new MazeRoomVisualizer({});
        expect(v.getState().turn).toBeNull();
        v.setWorld(makeOpenWorld(5, 1), 'R');
        expect(typeof v.getState().turn).toBe('number');
        drivePlan(v, [INPUT_E]);
        expect(v.getState().turn).toBe(1);
    });
});

describe('MazeRoomVisualizer — controls', () => {
    it('reset() clears state and stops the clock', () => {
        const bus = makeFakeEventBus();
        const v = new MazeRoomVisualizer({ eventBus: bus });
        const world = makeOpenWorld(2, 1);
        setItem(world, 1, 0, 'key_red');
        v.setWorld(world, 'R');
        v.step();
        expect(v.getState().log.length).toBeGreaterThan(0);
        v.reset();
        const s = v.getState();
        expect(s.log).toEqual([]);
        expect(s.player_pos).toEqual({ x: 0, y: 0 });
        expect(s.inventory.size).toBe(0);
    });

    it('onStateChange fires on each tick', () => {
        const onStateChange = vi.fn();
        const v = new MazeRoomVisualizer({ onStateChange });
        const world = makeOpenWorld(2, 1);
        setItem(world, 1, 0, 'key_red');
        v.setWorld(world, 'R');
        const before = onStateChange.mock.calls.length;
        v.step();
        expect(onStateChange.mock.calls.length).toBeGreaterThan(before);
    });
});

describe('MazeRoomVisualizer — walkToTile (external control)', () => {
    it('aims at the named tile and plans a path under current inventory', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 1);   // entrance (0,0), open row
        v.setWorld(world, 'R');
        v.walkToTile({ x: 4, y: 0, name: 'far_exit' });
        expect(v.isExternallyControlled()).toBe(true);
        const s = v.getState();
        expect(s.target).toMatchObject({ x: 4, y: 0, kind: 'walkTo', name: 'far_exit' });
        // 4 east-steps to traverse from (0,0) to (4,0).
        v.step(); v.step(); v.step(); v.step();
        expect(v.getState().player_pos).toEqual({ x: 4, y: 0 });
    });

    it('no-op when the target is the current player position', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 1);
        v.setWorld(world, 'R');
        v.walkToTile({ x: 0, y: 0 });    // entrance
        const s = v.getState();
        expect(s.target).toBeNull();
        expect(s.player_pos).toEqual({ x: 0, y: 0 });
        // Still flips the controlled flag — the bot drove us here, even
        // if there's nothing to walk this turn.
        expect(v.isExternallyControlled()).toBe(true);
    });

    it('leaves by the exit it stands on: a step off and a step back on', () => {
        // Bot regression: the procgen pipeline mirrors a region's
        // back-exit to the entrance tile, so when the bot wants to
        // leave a region via the back-exit, walkToTile finds itself
        // already on the target. Without this guard the visualizer
        // sits idle and the bot keeps re-issuing the same walkTo
        // forever — never crossing.
        const events = [];
        const world = createWorld(5, 3, {
            entrance: { x: 0, y: 1 },
            exits: [{ exit_id: 'back', x: 0, y: 1, side: 'W',
                exitName: 'back', targetRegion: 'parent' }],
        });
        for (let y = 0; y < 3; y++) {
            for (let x = 0; x < 5; x++) setTile(world, x, y, TILE_FLOOR);
        }
        const v = new MazeRoomVisualizer({
            onExitCross: (exit, regionId) => events.push({ exit_id: exit.exit_id, regionId }),
        });
        v.setWorld(world, 'child');
        // Entrance is (0,1) and the back-exit is also (0,1) — same as
        // procgen pipeline does. Walker is parked there on spawn.
        v.walkToTile({ x: 0, y: 1, name: 'back' });
        expect(events).toEqual([]);
        v.step();
        v.step();
        expect(events).toEqual([{ exit_id: 'back', regionId: 'child' }]);
        // The visualizer should also log the exit-cross so the user
        // can see it in the trace, and pause for region load.
        const s = v.getState();
        expect(s.log.some((e) => e.type === 'exit_cross' && e.exit_id === 'back')).toBe(true);
    });

    it('does not fire onExitCross for a regular floor tile at current pos', () => {
        const events = [];
        const v = new MazeRoomVisualizer({
            onExitCross: (exit) => events.push(exit.exit_id),
        });
        const world = makeOpenWorld(5, 1);
        v.setWorld(world, 'R');
        v.walkToTile({ x: 0, y: 0 });   // entrance, NOT an exit in this fixture
        expect(events).toEqual([]);
    });

    it('plans around exit tiles when the target is not an exit', () => {
        // Regression: detectStepEvents fires exit_cross on entry to
        // ANY exit tile, which pauses the visualizer mid-leg. If the
        // tile pathfinder routes through an exit en route to a non-
        // exit destination, the player silently teleports off-route.
        // The pathfinder must treat exits as walls unless they ARE
        // the target. Set up a 5x1 corridor with an exit at (2,0)
        // dividing entrance (0,0) from a target at (4,0) — the only
        // straight path passes through the exit. The planner should
        // refuse and return null.
        const events = [];
        // 5x2 world: top row open, bottom row solid wall. (x,1) is
        // unwalkable so the only path is straight along y=0.
        const world = createWorld(5, 2, {
            entrance: { x: 0, y: 0 },
            exits: [{ exit_id: 'side_door', x: 2, y: 0, side: 'N',
                exitName: 'side_door', targetRegion: 'somewhere' }],
        });
        for (let x = 0; x < 5; x++) {
            setTile(world, x, 0, TILE_FLOOR);
            setTile(world, x, 1, TILE_WALL);
        }
        const v = new MazeRoomVisualizer({
            onExitCross: (exit) => events.push(exit.exit_id),
        });
        v.setWorld(world, 'R');
        v.walkToTile({ x: 4, y: 0, name: 'far_floor' });
        // Pathfinder couldn't plan around the exit — visualizer should
        // mark stuck and not have fired any spurious exit_cross.
        const s = v.getState();
        expect(s.stuck).toBe(true);
        expect(events).toEqual([]);
    });

    it('still plans onto an exit tile when that exit IS the target', () => {
        // Counterpoint to the previous test: the bot needs to walk to
        // a specific exit tile to cross intentionally. The pathfinder
        // must allow the target itself to be an exit.
        const events = [];
        // 5x2 world: top row open, bottom row solid wall. (x,1) is
        // unwalkable so the only path is straight along y=0.
        const world = createWorld(5, 2, {
            entrance: { x: 0, y: 0 },
            exits: [{ exit_id: 'side_door', x: 2, y: 0, side: 'N',
                exitName: 'side_door', targetRegion: 'somewhere' }],
        });
        for (let x = 0; x < 5; x++) {
            setTile(world, x, 0, TILE_FLOOR);
            setTile(world, x, 1, TILE_WALL);
        }
        const v = new MazeRoomVisualizer({
            onExitCross: (exit) => events.push(exit.exit_id),
        });
        v.setWorld(world, 'R');
        v.walkToTile({ x: 2, y: 0, name: 'side_door' });
        // Plan: E, E. Step through them.
        v.step(); v.step();
        expect(v.getState().player_pos).toEqual({ x: 2, y: 0 });
        expect(events).toEqual(['side_door']);
    });

    it('preserves a target set by onExitCross-triggered chain', () => {
        // Cross-region routing regression: the bot's flow is
        //   walkTo back-exit (same tile as spawn)
        //     → the step back onto it fires onExitCross synchronously
        //       → maze:loadRegion changes the world
        //       → bot.onRegionMove → bot publishes the next walkTo
        //         → inner walkToTile sets _target/_plan in the new world
        //   ← chain returns to the outer step
        // The outer step must NOT then wipe _target/_plan/
        // _planIdx, or the bot's next leg is silently dropped and the
        // visualizer sits idle forever in the new region.
        const world = createWorld(4, 3, {
            entrance: { x: 0, y: 1 },
            exits: [{ exit_id: 'back', x: 0, y: 1, side: 'W',
                exitName: 'back', targetRegion: 'parent' }],
        });
        for (let y = 0; y < 3; y++) {
            for (let x = 0; x < 4; x++) setTile(world, x, y, TILE_FLOOR);
        }
        const v = new MazeRoomVisualizer({
            // Simulate what the panel + bot do during the chain: when
            // we get an exit-cross callback, immediately call back into
            // the visualizer with a follow-up walkToTile in a new
            // region. We don't actually setWorld here — the test just
            // needs to assert that any target set during the callback
            // survives the outer walkToTile's bookkeeping.
            onExitCross: () => {
                // Pretend a region transition happened and the bot is
                // now telling the visualizer to walk to (3, 1) (a
                // tile that's NOT the current player position, so the
                // not-same-tile branch sets _target).
                v.walkToTile({ x: 3, y: 1, name: 'next_target' });
            },
        });
        v.setWorld(world, 'child');
        // Out by the exit it stands on, (0,1): off and on again.
        v.walkToTile({ x: 0, y: 1, name: 'back' });
        v.step();
        v.step();
        const s = v.getState();
        // The follow-up walkTo set the target to (3, 1). The outer
        // step must not have nulled it.
        expect(s.target).toMatchObject({ x: 3, y: 1, name: 'next_target' });
    });

    it('sets _stuck and stops the clock when the target is unreachable', () => {
        const v = new MazeRoomVisualizer({});
        // 3x2 with all-walls on row 1 except entrance at (0,0); the
        // tile (2,1) sits in an enclosed cell (also a wall) so BFS can
        // never plan a path there. We place the wall AT the target so
        // _planTilePath returns null without us having to construct an
        // isolated floor pocket.
        const world = makeOpenWorld(3, 2);
        setTile(world, 2, 1, TILE_WALL);
        v.setWorld(world, 'R');
        v.walkToTile({ x: 2, y: 1 });
        const s = v.getState();
        expect(s.stuck).toBe(true);
        expect(v.isRunning()).toBe(false);
        expect(s.log.some((e) => e.type === 'blocked' && e.reason === 'unreachable')).toBe(true);
    });

    it('a new walk after one that had no way: it is planned, and walked', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(3, 2);
        setTile(world, 2, 1, TILE_WALL);
        v.setWorld(world, 'R');
        v.walkToTile({ x: 2, y: 1 });
        expect(v.isStuck()).toBe(true);
        v.walkToTile({ x: 1, y: 0 });
        expect(v.isStuck()).toBe(false);
        v.step();
        expect(v.getState().player_pos).toEqual({ x: 1, y: 0 });
        v.walkToTile({ x: 2, y: 1 });       // still no way there
        expect(v.isStuck()).toBe(true);
    });

    it('does not start the clock — caller drives play/step explicitly', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 1);
        v.setWorld(world, 'R');
        v.walkToTile({ x: 4, y: 0 });
        expect(v.isRunning()).toBe(false);
    });

    it('controlled mode sits idle — _tick is a no-op when the leg is done', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 1);
        // No items / exits → greedy mode would mark complete immediately.
        v.setWorld(world, 'R');
        v.walkToTile({ x: 2, y: 0 });
        v.step(); v.step();   // walks to (2,0); leg complete
        expect(v.getState().player_pos).toEqual({ x: 2, y: 0 });
        // Further ticks must NOT trip the greedy-completed branch — the
        // bot owns target selection now.
        v.step();
        expect(v.isCompleted()).toBe(false);
        expect(v.getState().target).toBeNull();
    });

    it('reset() clears externallyControlled — greedy mode is back', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(5, 1);
        v.setWorld(world, 'R');
        v.walkToTile({ x: 4, y: 0 });
        expect(v.isExternallyControlled()).toBe(true);
        v.reset();
        expect(v.isExternallyControlled()).toBe(false);
    });

    it('externally-controlled flag survives a setWorld continuation (cross-region)', () => {
        const v = new MazeRoomVisualizer({});
        const world1 = makeOpenWorld(5, 1);
        const world2 = makeOpenWorld(5, 1);
        v.setWorld(world1, 'A');
        v.walkToTile({ x: 4, y: 0 });
        expect(v.isExternallyControlled()).toBe(true);
        v.setWorld(world2, 'B');   // continuation — bot stays in charge
        expect(v.isExternallyControlled()).toBe(true);
    });
});

describe('MazeRoomVisualizer — completion / stuck handling', () => {
    it('marks complete when no targets remain reachable', () => {
        const v = new MazeRoomVisualizer({});
        const world = makeOpenWorld(2, 1);
        // No items, no exits — visualizer should immediately complete.
        v.setWorld(world, 'R');
        v.step();
        const s = v.getState();
        expect(s.completed).toBe(true);
    });

    it('does not run play() once stuck', () => {
        const v = new MazeRoomVisualizer({});
        // Force stuck by simulating a blocked engine.
        v._stuck = true;
        v.play(10);
        expect(v.isRunning()).toBe(false);
    });
});

describe('MazeRoomVisualizer — X1 consumable tiles', () => {
    function makeCallbacks() {
        const consumables = [];
        const manas = [];
        return {
            consumables,
            manas,
            onConsumableGrant: (grant, regionId) => consumables.push({ grant, regionId }),
            onManaGrant: (amount, regionId) => manas.push({ amount, regionId }),
        };
    }

    it('fires onConsumableGrant once when walked onto, and not again', () => {
        const cb = makeCallbacks();
        const v = new MazeRoomVisualizer(cb);
        const world = makeOpenWorld(5, 3);
        setConsumableTile(world, 1, 0, { substrate: 'omsi', type: 'gold', count: 2 });
        v.setWorld(world, 'R');

        v.walkToTile({ x: 1, y: 0 });
        v.instant();
        expect(cb.consumables).toEqual([
            { grant: { substrate: 'omsi', type: 'gold', count: 2 }, regionId: 'R' },
        ]);

        // Walk away and back — no second grant within the same loop.
        v.walkToTile({ x: 3, y: 0 });
        v.instant();
        v.walkToTile({ x: 1, y: 0 });
        v.instant();
        expect(cb.consumables).toHaveLength(1);
    });

    it('fires onManaGrant with the refill amount', () => {
        const cb = makeCallbacks();
        const v = new MazeRoomVisualizer(cb);
        const world = makeOpenWorld(5, 3);
        setManaTile(world, 2, 0, 35);
        v.setWorld(world, 'R');
        v.walkToTile({ x: 2, y: 0 });
        v.instant();
        expect(cb.manas).toEqual([{ amount: 35, regionId: 'R' }]);
    });

    it('re-grants after a loop reset — collected tiles respawn (X1-R1)', () => {
        const cb = makeCallbacks();
        const v = new MazeRoomVisualizer(cb);
        const world = makeOpenWorld(5, 3);
        setConsumableTile(world, 1, 0, { substrate: 'omsi', type: 'gold', count: 1 });
        v.setWorld(world, 'R');

        v.walkToTile({ x: 1, y: 0 });
        v.instant();
        expect(cb.consumables).toHaveLength(1);

        v.resetCollectedConsumables();

        v.walkToTile({ x: 3, y: 0 });
        v.instant();
        v.walkToTile({ x: 1, y: 0 });
        v.instant();
        expect(cb.consumables).toHaveLength(2);
    });

    it('keys collected state by REGION, so same coords in two regions stay independent', () => {
        // The collected set survives cross-region continuations, so a
        // bare "x,y" key would let region A's tile suppress region B's.
        const cb = makeCallbacks();
        const v = new MazeRoomVisualizer(cb);

        const a = makeOpenWorld(5, 3);
        setConsumableTile(a, 1, 0, { substrate: 'omsi', type: 'gold', count: 1 });
        v.setWorld(a, 'RegionA');
        v.walkToTile({ x: 1, y: 0 });
        v.instant();

        const b = makeOpenWorld(5, 3);
        setConsumableTile(b, 1, 0, { substrate: 'jta', type: 'Food', count: 1 });
        v.setWorld(b, 'RegionB');
        v.walkToTile({ x: 1, y: 0 });
        v.instant();

        expect(cb.consumables.map((c) => c.regionId)).toEqual(['RegionA', 'RegionB']);
    });

    it('claimConsumable reports first-claim only, and isConsumableCollected tracks it', () => {
        const v = new MazeRoomVisualizer({});
        expect(v.isConsumableCollected('R', 1, 1)).toBe(false);
        expect(v.claimConsumable('R', 1, 1)).toBe(true);
        expect(v.claimConsumable('R', 1, 1)).toBe(false);
        expect(v.isConsumableCollected('R', 1, 1)).toBe(true);
        // A different region is a different tile.
        expect(v.claimConsumable('R2', 1, 1)).toBe(true);
        v.resetCollectedConsumables();
        expect(v.isConsumableCollected('R', 1, 1)).toBe(false);
    });

    it('does not touch checkedLocations — consumables are not AP locations (D10)', () => {
        const cb = makeCallbacks();
        const onLocationCheck = vi.fn();
        const v = new MazeRoomVisualizer({ ...cb, onLocationCheck });
        const world = makeOpenWorld(5, 3);
        setConsumableTile(world, 1, 0, { substrate: 'omsi', type: 'gold', count: 1 });
        setManaTile(world, 2, 0, 10);
        v.setWorld(world, 'R');
        v.walkToTile({ x: 2, y: 0 });
        v.instant();
        expect(cb.consumables).toHaveLength(1);
        expect(cb.manas).toHaveLength(1);
        expect(onLocationCheck).not.toHaveBeenCalled();
    });
});

// --- ONE EVALUATOR, BOTH PATHS (region atlas Phase 8, slice B) ---
//
// The panel has two ways to move the player: the keyboard / queue path
// (mazeRoomUI._executeMoveAction) and the walkTo path (this visualizer's
// planner + _tick). They used to judge a gate differently — the keyboard path
// passed a stateManager-backed Rule Builder evaluator to `step`, while walkTo
// planned and stepped with a count-collapsed Set and no evaluator at all. A
// `Has(count: 2)` gate therefore opened on walkTo at ONE copy, and any rule the
// procgen-local subset evaluator cannot express (CountItem, helpers,
// count_check) was judged by the wrong engine entirely.

const COUNT_GATE_LIB = {
    // Two Progressive Swims to cross, exactly as the Seedling water column
    // charges in the committed atlas projection.
    swim_x2: {
        clear_set_type: 'rule',
        clear_rule: { rule: 'Has', args: { item_name: 'Progressive Swim', count: 2 } },
    },
};

// A one-tile-wide corridor: row 0 is floor, row 1 is solid, so tile (2,0) is
// the ONLY way past and the gate on it cannot be walked around.
function makeCorridor(obstacleLib, obstacleId) {
    const world = createWorld(5, 2, { itemLib: ITEM_LIB, obstacleLib, exits: [] });
    for (let x = 0; x < 5; x++) {
        setTile(world, x, 0, TILE_FLOOR);
        setTile(world, x, 1, TILE_WALL);
    }
    setEntrance(world, 0, 0);
    setObstacle(world, 2, 0, obstacleId);
    return world;
}

const makeGatedCorridor = () => makeCorridor(COUNT_GATE_LIB, 'swim_x2');

describe('MazeRoomVisualizer — walkTo uses the same inventory + evaluator as the engine', () => {
    const walkAcross = (inventory) => {
        const v = new MazeRoomVisualizer({});
        v.setWorld(makeGatedCorridor(), 'Corridor');
        v.setInventory(inventory);
        v.walkToTile({ x: 4, y: 0 });
        v.instant();
        return v;
    };

    it('a count gate stays SHUT one copy short', () => {
        const v = walkAcross(new Map([['Progressive Swim', 1]]));
        expect(v.isStuck(), 'planner refused the route').toBe(true);
        expect(v.getState().player_pos).toEqual({ x: 0, y: 0 });
    });

    it('a count gate OPENS at exactly the required count', () => {
        const v = walkAcross(new Map([['Progressive Swim', 2]]));
        expect(v.isStuck()).toBe(false);
        expect(v.getState().player_pos).toEqual({ x: 4, y: 0 });
    });

    it('counts survive setInventory — a Map is not collapsed to presence', () => {
        // The regression itself: before this, setInventory built a Set, so the
        // planner saw "holds Progressive Swim" and opened a x2 gate at 1.
        const v = new MazeRoomVisualizer({});
        v.setWorld(makeGatedCorridor(), 'Corridor');
        v.setInventory(new Map([['Progressive Swim', 2]]));
        expect(v.getState().inventory.get('Progressive Swim')).toBe(2);
    });

    it('a count-collapsed source still works, and still counts as one', () => {
        // Callers handing a Set / array (dev flows, older call sites) get the
        // honest reading of that shape rather than a crash.
        const v = new MazeRoomVisualizer({});
        v.setWorld(makeGatedCorridor(), 'Corridor');
        v.setInventory(new Set(['Progressive Swim']));
        expect(v.getState().inventory.get('Progressive Swim')).toBe(1);
        v.walkToTile({ x: 4, y: 0 });
        v.instant();
        expect(v.isStuck()).toBe(true);
    });

    it('the injected rule evaluator governs BOTH the plan and the step', () => {
        // A gate the local subset evaluator cannot judge at all: an unknown
        // rule name. Without the evaluator the plan is refused; with an
        // evaluator that says "open", the visualizer plans AND walks through —
        // proving the bag reaches findPath, not just step().
        const world = () => makeCorridor(
            { exotic: { clear_set_type: 'rule', clear_rule: { rule: 'CountItem', args: {} } } },
            'exotic',
        );

        const withoutEvaluator = new MazeRoomVisualizer({});
        withoutEvaluator.setWorld(world(), 'Corridor');
        withoutEvaluator.setInventory(new Map());
        withoutEvaluator.walkToTile({ x: 4, y: 0 });
        withoutEvaluator.instant();
        expect(withoutEvaluator.isStuck(), 'subset evaluator cannot open it').toBe(true);

        const seen = [];
        const withEvaluator = new MazeRoomVisualizer({});
        withEvaluator.setWorld(world(), 'Corridor');
        withEvaluator.setInventory(new Map());
        withEvaluator.setClearanceOpts({ evaluateRule: (rule) => { seen.push(rule.rule); return true; } });
        withEvaluator.walkToTile({ x: 4, y: 0 });
        withEvaluator.instant();
        expect(withEvaluator.isStuck()).toBe(false);
        expect(withEvaluator.getState().player_pos).toEqual({ x: 4, y: 0 });
        expect(seen, 'the evaluator was actually consulted').toContain('CountItem');
    });

    it('setClearanceOpts(null) reverts to the local subset evaluator', () => {
        const v = new MazeRoomVisualizer({});
        v.setWorld(makeGatedCorridor(), 'Corridor');
        v.setInventory(new Map([['Progressive Swim', 2]]));
        v.setClearanceOpts({ evaluateRule: () => false });
        v.walkToTile({ x: 4, y: 0 });
        v.instant();
        expect(v.isStuck(), 'the injected evaluator shut it').toBe(true);

        const v2 = new MazeRoomVisualizer({});
        v2.setWorld(makeGatedCorridor(), 'Corridor');
        v2.setInventory(new Map([['Progressive Swim', 2]]));
        v2.setClearanceOpts({ evaluateRule: () => false });
        v2.setClearanceOpts(null);
        v2.walkToTile({ x: 4, y: 0 });
        v2.instant();
        expect(v2.isStuck()).toBe(false);
    });
});
