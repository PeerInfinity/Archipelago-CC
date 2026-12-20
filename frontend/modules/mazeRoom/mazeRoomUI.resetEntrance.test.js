/**
 * ⛓ reset-to-level-door: Reset Player in a SHARED level world goes back to the entrance the player came into the LEVEL by
 * (⚖ the maintainer 2026-12-20: "reset to the entrance for the region, not the tile where they entered the subregion"),
 * with the level fresh and the region following. The loop-mode rows are in `mazeCrossGate.test.js` (the real LoopState).
 *
 * The panel and its walker are the real ones. `publish` stands in for procgenPlayer (its own pure functions answer:
 * `sharesWorld`, `arrivedFromFor`) and gameState's region and path are the real ones.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { createState, getExitAt, sharedWorldOwnerAt, step, worldInputs, mazeVisitedKey } from './mazeRoomEngine.js';
import { CROSSINGS, WAREHOUSE, RULES, landOf } from './tileArrival.fixture.js';
import { crossGateRules, LANE } from './crossGateWorld.testkit.js';
import { arrivedFromFor, buildWarehouse, sharesWorld } from '../procgenPlayer/procgenPlayerEngine.js';
import { tileGridDeserializer } from '../shared/procgen/adapterPrimitives.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import discoveryStateSingleton from '../discovery/singleton.js';

const REGISTRY = new Map([['maze', { id: 'maze', loadRegionEvent: 'maze:loadRegion', deserializeWorld: tileGridDeserializer }]]);
let panel, gs, moves, warehouse;

/** procgenPlayer + gameState for one `user:regionMove`. */
function move(data) {
    moves.push(data);
    const world = warehouse.get(data.targetRegion).world;
    if (data.fromReset !== true && sharesWorld(warehouse, data.sourceRegion, data.targetRegion)) {
        panel.applyLoadedRegion({ region_id: data.targetRegion, world, sameWorld: true });
    } else {
        panel.applyLoadedRegion({ region_id: data.targetRegion, world, arrivedFrom: arrivedFromFor(warehouse, data) });
    }
    if (data.updatePath !== false) gs.updatePath(data.targetRegion, data.exitName ?? null, data.sourceRegion ?? null);
    gs.setCurrentRegion(data.targetRegion);
}

function setUp(wh) {
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    discoveryStateSingleton.eventBus = { publish: () => {} };
    gs = createGameStateSingleton({ subscribe: () => () => {}, unsubscribe: () => {}, publish: () => {} });
    gs.setStartRegions(['Menu']);
    warehouse = wh;
    moves = [];
    MazeRoomUI.moduleApis = { dispatcher: { publish: (event, data) => { if (event === 'user:regionMove') move(data); } } };
    panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    panel.rootElement = { focus: () => {} };
}

const toy = (options) => buildWarehouse(crossGateRules(options), '1', REGISTRY, { logger: { warn() {} } });
const key = (...ks) => { for (const k of ks) panel._handleKeydown({ key: `Arrow${k}`, shiftKey: false, preventDefault: () => {} }); };
const reset = () => panel._onResetPlayerClick();
const pathTail = (n) => gs.getPath().filter((e) => e.type === 'regionMove').slice(-n).map((e) => e.destinationRegion);
/** The player, for the panel, its walker and the app. */
const where = () => {
    const walker = panel._visualizer.getState().player_pos;
    return { at: panel.state.player_pos, region: panel.currentRegionId, walker, walkerRegion: panel._visualizer.regionId, app: gs.getCurrentRegion() };
};
const stands = (x, y, region) => ({ at: { x, y }, region, walker: { x, y }, walkerRegion: region, app: region });
const DOOR = { x: 5, y: LANE.exit };
/** Into the toy level by its door from Out: on (5,4), in B. */
const comeInByTheDoor = () => { move({ sourceRegion: 'Out', targetRegion: 'B', exitName: 'Out -> B' }); moves.length = 0; };

beforeEach(() => setUp(toy()));
afterEach(() => { MazeRoomUI.moduleApis = undefined; });

describe('Reset Player in a split level: back to the entrance the player came into the level by', () => {
    it('came in by B\'s door, walked into A, Reset: on the door, in B, and the region was told once, with no exit name', () => {
        comeInByTheDoor();
        expect(where()).toEqual(stands(DOOR.x, DOOR.y, 'B'));
        key('Left', 'Left');
        expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['A', 'A']);
        moves.length = 0;
        reset();
        expect(where()).toEqual(stands(DOOR.x, DOOR.y, 'B'));
        expect(moves).toEqual([{ sourceRegion: 'A', targetRegion: 'B', exitName: null }]);
        expect(panel.message).toBe('');
    });

    it('the path reads as it does after walking back', () => {
        const paths = [() => reset(), () => key('Right')].map((goBack) => {
            setUp(toy());
            comeInByTheDoor();
            key('Left');
            goBack();
            return pathTail(9);
        });
        expect(paths[0]).toEqual(['B', 'A', 'B']);
        // the step back also lands on the door to Out: its own move comes after
        expect(paths[1]).toEqual([...paths[0], 'Out']);
    });

    it('in the entrance\'s own part: back on the door, and no region move', () => {
        comeInByTheDoor();
        key('Right');
        reset();
        expect(where()).toEqual(stands(DOOR.x, DOOR.y, 'B'));
        expect(moves).toEqual([]);
    });

    it('the level starts afresh: the pushed block, the latch and the turns', () => {
        comeInByTheDoor();
        key('Left', 'Up', 'Up', 'Up', 'Right', 'Left', 'Down', 'Down', 'Down', 'Down', 'Down', 'Right', 'Left');
        expect(panel.currentRegionId).toBe('A');
        expect(panel.state.blocks).toEqual([`6,${LANE.block}`]);
        expect(panel.state.latched).toHaveLength(1);
        const fresh = createState(panel.world);
        reset();
        expect(panel.state).toEqual({ ...fresh, player_pos: DOOR });
    });

    it('crossing again after the reset sends the right move, by key and by a walk', () => {
        for (const again of [() => key('Left'), () => { panel._visualizer.walkToTile({ x: 4, y: DOOR.y }); panel._visualizer.step(); }]) {
            setUp(toy());
            comeInByTheDoor();
            key('Left');
            reset();
            moves.length = 0;
            again();
            expect(moves).toEqual([{ sourceRegion: 'B', targetRegion: 'A', exitName: 'B -> A' }]);
            expect([panel.currentRegionId, gs.getCurrentRegion()]).toEqual(['A', 'A']);
            expect(panel.state.player_pos).toEqual({ x: 4, y: DOOR.y });
        }
    });

    it('walked into A by the walker (Explore, the Playback Bot): the walker goes back too, and a second Reset moves nothing', () => {
        comeInByTheDoor();
        panel._visualizer.walkToTile({ x: 2, y: DOOR.y });
        for (let i = 0; i < 3; i++) panel._visualizer.step();
        expect(where()).toEqual(stands(2, DOOR.y, 'A'));
        reset();
        expect(where()).toEqual(stands(DOOR.x, DOOR.y, 'B'));
        moves.length = 0;
        reset();
        expect(where()).toEqual(stands(DOOR.x, DOOR.y, 'B'));
        expect(moves).toEqual([]);
    });

    it('a bot leg cut short by a Reset in the same part is walked again from the door', () => {
        comeInByTheDoor();
        panel._visualizer.walkToTile({ x: 7, y: DOOR.y });
        panel._visualizer.step();
        reset();
        expect(where()).toEqual(stands(DOOR.x, DOOR.y, 'B'));
        for (let i = 0; i < 2; i++) panel._visualizer.step();
        expect(panel.state.player_pos).toEqual({ x: 7, y: DOOR.y });
    });

    it('the walker\'s level is fresh too: the block it pushed is back', () => {
        move({ sourceRegion: 'Menu', targetRegion: 'A', exitName: 'GameStart' });
        panel._visualizer.walkToTile({ x: 5, y: LANE.block });
        for (let i = 0; i < 4; i++) panel._visualizer.step();
        expect(panel._visualizer._state.blocks).toEqual([`6,${LANE.block}`]);
        reset();
        expect(panel._visualizer._state).toEqual(panel.state);
        expect(panel._visualizer._state.blocks).toEqual([`5,${LANE.block}`]);
    });

    it('a running Explore goes on from the door', () => {
        panel.fogEnabled = true;
        comeInByTheDoor();
        key('Left'); // the reset changes the part, so the old target is no use
        panel._onExploreButtonClick();
        expect([panel._directExploreActive, panel.currentRegionId]).toEqual([true, 'A']);
        reset();
        expect(where()).toEqual(stands(DOOR.x, DOOR.y, 'B'));
        expect(panel._directExploreActive).toBe(true);
        expect(panel._visualizer.getState().target).not.toBeNull();
        panel._visualizer.step();
        const { x, y } = panel.state.player_pos;
        expect(Math.abs(x - DOOR.x) + Math.abs(y - DOOR.y)).toBe(1);
        panel._visualizer.stop();
    });

    it('the panel and its walker stand in the entrance\'s part before the app is told, and without an answer', () => {
        comeInByTheDoor();
        key('Left');
        const seen = [];
        MazeRoomUI.moduleApis = { dispatcher: { publish: () => { seen.push([panel.currentRegionId, panel._visualizer.regionId, panel.state.player_pos]); } } };
        reset();
        expect(seen).toEqual([['B', 'B', DOOR]]);
        expect([panel.currentRegionId, panel._visualizer.regionId]).toEqual(['B', 'B']);
    });

    it('a game started (or reloaded) inside the level has no such entrance: the entrance of the part the player is in', () => {
        move({ sourceRegion: 'Menu', targetRegion: 'A', exitName: 'GameStart' });
        const start = { ...panel.state.player_pos };
        key('Right');
        reset();
        expect(where()).toEqual(stands(start.x, start.y, 'A'));
        key('Down', 'Right', 'Right', 'Right', 'Right');
        expect(panel.currentRegionId).toBe('B');
        moves.length = 0;
        reset();
        const own = panel.world.sharedWorld.entrances.B;
        expect(where()).toEqual(stands(own.x, own.y, 'B'));
        expect(moves).toEqual([]);
    });

    it('the entrance of an earlier visit is forgotten: by a new entry with no door, and by a new document', () => {
        comeInByTheDoor();
        move({ sourceRegion: 'B', targetRegion: 'A', exitName: null, fromReset: true, updatePath: false });
        key('Right');
        reset();
        expect(where()).toEqual(stands(panel.world.sharedWorld.entrances.A.x, panel.world.sharedWorld.entrances.A.y, 'A'));
        comeInByTheDoor();
        expect(panel.levelEntrance).toEqual({ region: 'B', ...DOOR });
        panel._unbindStaleRegion({ preset_sidecars: {} }, '1');
        expect(panel.levelEntrance).toBeNull();
    });

    it('a room that isn\'t split: the room\'s entrance, no region move, and the walker goes on from there', () => {
        move({ sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' });
        panel._visualizer.walkToTile({ x: 2, y: 1 });
        panel._visualizer.step();
        panel.world.entrance = { x: 1, y: 1 }; // away from where the walker went
        expect(panel.state.player_pos).toEqual({ x: 2, y: 1 });
        moves.length = 0;
        reset();
        const { x, y } = panel.world.entrance;
        expect(panel.state).toEqual(createState(panel.world));
        expect(where()).toEqual(stands(x, y, 'Out'));
        expect(panel.levelEntrance).toBeNull();
        expect(moves).toEqual([]);
    });
});

describe('the playback bar\'s ↺ Reset goes where Reset Player goes', () => {
    /** The bar's own button callback (the tree has no jsdom: a bar of nothing but its wrapper). */
    const barReset = () => {
        vi.stubGlobal('document', { createElement: () => ({ appendChild: () => {}, style: {}, dataset: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {} }, addEventListener: () => {}, setAttribute: () => {} }) });
        try { panel._renderPlaybackBar(); } finally { vi.unstubAllGlobals(); }
        panel._playbackBar._actions.reset();
    };
    const walkedIntoA = () => {
        comeInByTheDoor();
        panel._visualizer.walkToTile({ x: 2, y: DOOR.y });
        for (let i = 0; i < 3; i++) panel._visualizer.step();
        expect(panel.currentRegionId).toBe('A');
        moves.length = 0;
    };

    it('in a split level: the same place, region, level and move', () => {
        const seen = [reset, barReset].map((press) => {
            setUp(toy());
            walkedIntoA();
            press();
            return { where: where(), state: panel.state, moves, path: pathTail(9) };
        });
        expect(seen[1]).toEqual(seen[0]);
        expect(seen[1].where).toEqual(stands(DOOR.x, DOOR.y, 'B'));
    });

    it('it still clears the walker\'s log and list and stops it; Reset Player keeps them', () => {
        for (const [press, kept] of [[reset, true], [barReset, false]]) {
            setUp(toy());
            walkedIntoA();
            const walker = panel._visualizer;
            walker._checkedLocations.add('a check');
            walker.play(1);
            expect(walker.getState().log.length).toBeGreaterThan(0);
            press();
            expect([walker.getState().log.length > 0, walker._checkedLocations.has('a check'), walker.isRunning()]).toEqual([kept, kept, kept]);
            walker.stop();
        }
    });

    it('a running Explore goes on from there, also when the player already stands there; a walk with ▶ stays stopped', () => {
        for (const way of [['Left'], []]) {
            setUp(toy());
            panel.fogEnabled = true;
            comeInByTheDoor();
            key(...way);
            panel._onExploreButtonClick();
            barReset();
            expect(where()).toEqual(stands(DOOR.x, DOOR.y, 'B'));
            expect([panel._directExploreActive, panel._visualizer.isRunning()]).toEqual([true, true]);
            panel._visualizer.step();
            const { x, y } = panel.state.player_pos;
            expect(Math.abs(x - DOOR.x) + Math.abs(y - DOOR.y)).toBe(1);
            panel._visualizer.stop();
        }
        setUp(toy());
        walkedIntoA();
        panel._visualizer.play(1);
        barReset();
        expect([panel._directExploreActive, panel._visualizer.isRunning()]).toEqual([false, false]);
    });

    it('pressed while the walker waits for Archipelago: the wait ends, and an Explore with it', () => {
        panel.fogEnabled = true;
        comeInByTheDoor();
        key('Left');
        panel._onExploreButtonClick();
        panel._visualizer.waitForAp({ ended: () => { panel._directExploreActive = false; } });
        barReset();
        expect(where()).toEqual(stands(DOOR.x, DOOR.y, 'B'));
        expect([panel._visualizer.isWaiting(), panel._visualizer.isRunning(), panel._directExploreActive]).toEqual([false, false, false]);
    });

    it('in loop mode: as Reset Player there, the part stays, and the walker stands there too', () => {
        walkedIntoA();
        gs.setLoopModeActive(true);
        barReset();
        const own = panel.world.sharedWorld.entrances.A;
        expect(where()).toEqual(stands(own.x, own.y, 'A'));
        expect(moves).toEqual([]);
    });

    it('in a room that isn\'t split: the room\'s entrance', () => {
        move({ sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' });
        panel._visualizer.walkToTile({ x: 2, y: 1 });
        panel._visualizer.step();
        panel.world.entrance = { x: 1, y: 1 }; // away from where the walker went
        moves.length = 0;
        barReset();
        const { x, y } = panel.world.entrance;
        expect(where()).toEqual(stands(x, y, 'Out'));
        expect(moves).toEqual([]);
    });

    it('refused while the rules are pending, like the bar\'s walk buttons', () => {
        walkedIntoA();
        panel._inputBlockedByRulesPending = () => true;
        const before = where();
        barReset();
        expect(where()).toEqual(before);
        expect(moves).toEqual([]);
    });
});

describe('Reset Player over every committed split level', () => {
    // the entries jump from door to door, which the path names one by one
    beforeEach(() => { for (const m of ['warn', 'log']) vi.spyOn(console, m).mockImplementation(() => {}); });
    afterEach(() => { vi.restoreAllMocks(); });
    const SPLIT = CROSSINGS.filter((c) => WAREHOUSE.get(c.target).world.sharedWorld);

    it('from every part of the level: back on the entrance used, in the part the arrival named, which owns the cell unless nobody does', () => {
        setUp(WAREHOUSE);
        const bad = [];
        let moved = 0, nobodys = 0, owned = 0;
        for (const c of SPLIT) {
            const { world } = WAREHOUSE.get(c.target);
            const at = landOf(c);
            for (const part of world.sharedWorld.regions) {
                move({ sourceRegion: c.source, targetRegion: c.target, exitName: c.exitName });
                if (part !== c.target) move({ sourceRegion: c.target, targetRegion: part, exitName: null });
                panel.state.player_pos = { ...world.sharedWorld.entrances[part] };
                moves.length = 0;
                reset();
                const w = where();
                const cell = sharedWorldOwnerAt(world, w.at.x, w.at.y);
                if (cell === null) nobodys += 1; else owned += 1;
                if (moves.length > 0) moved += 1;
                const ok = JSON.stringify(w) === JSON.stringify(stands(at.x, at.y, c.target))
                    && (cell === null || cell === w.region) && moves.length === (part === c.target ? 0 : 1);
                if (!ok) bad.push(`${c.exitName}, from ${part}: ${JSON.stringify(w)}`);
            }
        }
        expect(bad).toEqual([]);
        // not vacuous: resets that changed the part, and landings on cells nobody owns (water, a lock) as well as owned ones
        expect(moved).toBeGreaterThan(SPLIT.length);
        const landings = SPLIT.filter((c) => { const a = landOf(c); return sharedWorldOwnerAt(WAREHOUSE.get(c.target).world, a.x, a.y) === null; });
        expect(landings.length).toBeGreaterThan(0);
        expect(nobodys).toBe(landings.reduce((n, c) => n + WAREHOUSE.get(c.target).world.sharedWorld.regions.length, 0));
        expect(owned).toBeGreaterThan(nobodys);
    });

    it('two entrances into one level: the one used on THIS visit', () => {
        setUp(WAREHOUSE);
        const byLevel = new Map();
        for (const c of SPLIT) {
            const { world } = WAREHOUSE.get(c.target);
            byLevel.set(world, [...(byLevel.get(world) ?? []), c]);
        }
        const pairs = [...byLevel.values()].map((l) => [l[0], l.find((c) => JSON.stringify(landOf(c)) !== JSON.stringify(landOf(l[0])))]).filter(([, b]) => b);
        expect(pairs.length).toBeGreaterThan(0);
        for (const [a, b] of pairs) for (const c of [a, b, a]) {
            move({ sourceRegion: c.source, targetRegion: c.target, exitName: c.exitName });
            reset();
            expect(where(), c.exitName).toEqual(stands(landOf(c).x, landOf(c).y, c.target));
        }
    });

    it('the two parts where Reset Player used to shut the player in: from every entrance there is a way out again', () => {
        setUp(WAREHOUSE);
        const everyItem = new Set();
        const walk = (r) => { if (r?.rule === 'Has') everyItem.add(r.args.item_name); for (const k of r?.children ?? []) walk(k); };
        for (const r of Object.values(RULES.regions['1'])) for (const e of r.exits ?? []) walk(e.access_rule);
        const leaves = (world, at) => {
            const w = { ...world, items: new Map(), entrance: at };
            const s0 = createState(w);
            s0.inventory = everyItem;
            const seen = new Set([mazeVisitedKey(s0)]);
            const queue = [s0];
            for (const s of queue) for (const input of worldInputs(w)) {
                const n = step(w, s, input);
                if (!n) continue;
                const moved = n.player_pos.x !== s.player_pos.x || n.player_pos.y !== s.player_pos.y;
                if (moved && getExitAt(w, n.player_pos.x, n.player_pos.y)) return true;
                const k = mazeVisitedKey(n);
                if (!seen.has(k)) { seen.add(k); queue.push(n); }
            }
            return false;
        };
        for (const part of ['level_40__r32c36', 'level_67__r3c2']) {
            const { world } = WAREHOUSE.get(part);
            expect(leaves(world, world.sharedWorld.entrances[part]), `${part}: its own entrance is the trap`).toBe(false);
            const ways = SPLIT.filter((c) => WAREHOUSE.get(c.target).world === world);
            expect(ways.length).toBeGreaterThan(0);
            for (const c of ways) {
                move({ sourceRegion: c.source, targetRegion: c.target, exitName: c.exitName });
                move({ sourceRegion: c.target, targetRegion: part, exitName: null });
                reset();
                expect(panel.currentRegionId).toBe(c.target);
                expect(leaves(world, panel.state.player_pos), `${part} by ${c.exitName}`).toBe(true);
            }
        }
    });
});
