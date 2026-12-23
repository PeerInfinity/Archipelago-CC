/**
 * A lock on an item answers for that item's location: step, walk, colour and logic agree. The real panel, the real state
 * manager and the committed top-down worlds whose locations ask about "this location" (A Link to the Past's bosses).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { lockPlaceOf, withLockPlaces } from './mazeLockPlace.js';
import { createState, deserializeMazeWorld, getTile, isFloor, step, TILE_WALL } from './mazeRoomEngine.js';
import { isObstacleCleared } from '../shared/procgen/library.js';
import { PlaceLogic, asksForPlace, worldsThatAskForPlaces } from './mazeLockPlace.testkit.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { recordingContext } from './drawOpRecorder.js';
import { moveEntry } from './mazeKeys.js';

const lockOf = (world, cell) => world.obstacleLib[world.obstacles.get(cell)] ?? null;
const roomsOf = (doc) => Object.entries(doc.preset_sidecars['1'])
    .filter(([, s]) => Array.isArray(s.playable_payload?.tiles))
    .map(([region, s]) => ({ region, world: deserializeMazeWorld(s.playable_payload) }));
const locksOf = ({ region, world }) => [...world.obstacles.keys()].filter((c) => lockOf(world, c)?.clear_rule)
    .map((cell) => ({ region, world, cell, rule: lockOf(world, cell).clear_rule, place: world.itemLocationNames.get(cell) ?? null }));
const WORLDS = worldsThatAskForPlaces();

describe('the place of a lock', () => {
    const rule = () => ({ rule: 'Has', args: { item_name: 'Bow' } });
    const room = (cells, names) => {
        const lib = {};
        const obstacles = new Map();
        for (const [cell, [id, r]] of Object.entries(cells)) { lib[id] = { clear_set_type: 'rule', clear_rule: r }; obstacles.set(cell, id); }
        return { obstacleLib: lib, obstacles, itemLocationNames: new Map(Object.entries(names)) };
    };
    /** An evaluator whose answer IS the place it was asked for. */
    const placed = (worldNow, known = () => true) => withLockPlaces((_r, si) => si.location?.name ?? 'no place', (c) => c,
        (name) => (known(name) ? { name } : null), worldNow);

    it('two locks with an equal rule on two places get two answers, and an exit\'s lock has none', () => {
        const [a, b, exit] = [rule(), rule(), rule()];
        const world = room({ '1,1': ['g1', a], '2,1': ['g2', b], '3,1': ['g3', exit] }, { '1,1': 'A', '2,1': 'B' });
        const evaluate = placed(() => world);
        expect([a, b, exit, rule()].map((r) => evaluate(r))).toEqual(['A', 'B', 'no place', 'no place']);
    });
    it('one entry on cells of different places, or on a place and an exit, has no place', () => {
        const r = rule();
        expect(lockPlaceOf(room({ '1,1': ['g', r], '2,1': ['g', r] }, { '1,1': 'A', '2,1': 'B' }), r)).toBeNull();
        expect(lockPlaceOf(room({ '1,1': ['g', r], '3,1': ['g', r] }, { '1,1': 'A' }), r)).toBeNull();
        expect(lockPlaceOf(room({ '1,1': ['g', r], '2,1': ['g', r] }, { '1,1': 'A', '2,1': 'A' }), r)).toBe('A');
    });
    it('the room is read at each question: a changed room and the next room count at once', () => {
        const r = rule();
        let world = room({ '1,1': ['g', r] }, { '1,1': 'A' });
        const evaluate = placed(() => world);
        expect(evaluate(r)).toBe('A');
        world.itemLocationNames.set('1,1', 'renamed');
        expect(evaluate(r)).toBe('renamed');
        world.obstacles.delete('1,1');
        expect(evaluate(r)).toBe('no place');
        world = room({ '5,5': ['g', r] }, { '5,5': 'next' });
        expect(evaluate(r)).toBe('next');
        world = null;
        expect(evaluate(r)).toBe('no place');
    });
    it('a location the loaded rules do not know is no place', () => {
        const r = rule();
        expect(placed(() => room({ '1,1': ['g', r] }, { '1,1': 'A' }), () => false)(r)).toBe('no place');
    });
});

it('there are committed worlds whose locks ask for their place', () => expect(WORLDS.length).toBeGreaterThan(0));

describe.each(WORLDS)('$name', ({ doc }) => {
    let ap;
    let panel;
    let rooms;
    let asking; // the locks that ask for their place
    let snapshot;
    const sent = [];
    const at = (state) => `${state.player_pos.x},${state.player_pos.y}`;

    const hold = (share) => { snapshot = ap.hold(share); };
    const logic = (place) => ['reachable', 'checked'].includes(snapshot.locationReachability[place]);
    const enter = (region) => panel.applyLoadedRegion({ region_id: region, world: rooms.find((r) => r.region === region).world });
    const shut = (world, cell, opts) => !isObstacleCleared(world.obstacles.get(cell), new Map(), world.obstacleLib, opts);
    const neighbour = (world, cell) => {
        const [x, y] = cell.split(',').map(Number);
        return Object.entries({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] })
            .map(([dir, [dx, dy]]) => ({ dir, x: x - dx, y: y - dy }))
            .find((c) => isFloor(world, c.x, c.y) && !world.obstacles.has(`${c.x},${c.y}`) && ![...world.exits.values()].some((e) => e.x === c.x && e.y === c.y));
    };

    beforeAll(() => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        ap = new PlaceLogic(doc);
        rooms = roomsOf(doc);
        asking = rooms.flatMap(locksOf).filter((l) => l.place && asksForPlace(l.rule));
    });
    beforeEach(() => {
        _testOnly_resetModuleState();
        vi.spyOn(stateManagerProxySingleton, 'getStaticData').mockImplementation(() => ap.staticData);
        vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockImplementation(() => snapshot);
        vi.spyOn(stateManagerProxySingleton, 'getLatestStateSnapshot').mockImplementation(() => snapshot);
        vi.spyOn(stateManagerProxySingleton, 'pingWorker').mockResolvedValue(undefined);
        vi.spyOn(MazeRoomUI.prototype, 'apis', 'get').mockReturnValue({
            dispatcher: { publish: (name, data) => { if (name === 'system:locationCheck') sent.push(data.locationName); } },
        });
        panel = new MazeRoomUI(null, {});
        panel.rootElement = { focus() {}, querySelector: () => null };
        panel.render = () => {};
    });
    afterEach(() => { panel.destroy(); vi.restoreAllMocks(); });

    it('the walker holds the very rule objects of the room on screen', () => {
        hold(0);
        for (const { region } of asking) {
            enter(region);
            const walked = panel._visualizer._world;
            for (const l of locksOf({ region, world: panel.world })) expect(lockOf(walked, l.cell).clear_rule, `${region} ${l.cell}`).toBe(l.rule);
        }
    });

    it('every lock on an item answers as logic does, with few, some and all items; exits\' locks answer as before', () => {
        const seen = new Set();
        for (const share of [0, 0.25, 0.5, 0.75, 0.9, 1]) {
            hold(share);
            for (const { region, world } of rooms) {
                panel.world = world;
                const opts = panel._planningClearanceOpts();
                for (const l of locksOf({ region, world })) {
                    if (l.place) {
                        if (!ap.sm.isRegionReachable(region)) continue;
                        const open = !shut(world, l.cell, opts);
                        expect(open, `${l.place} with ${share} of the items`).toBe(logic(l.place));
                        if (asksForPlace(l.rule)) seen.add(open);
                    } else {
                        const own = structuredClone(l.rule); // no lock of the room carries this object: asked without a place
                        expect(opts.evaluateRule(l.rule), `${region} ${l.cell}`).toBe(opts.evaluateRule(own));
                    }
                }
            }
        }
        expect([...seen].sort()).toEqual([false, true]);
    });

    it('step, walk and colour open with the lock, from one room into the next on one snapshot', () => {
        hold(1);
        /** What the panel's own draw asks its evaluator, and is told: `[rule, open]`. */
        const drawn = () => {
            const asked = [];
            panel.fogEnabled = false;
            const evaluator = panel._currentRuleEvaluator();
            const spy = vi.spyOn(panel, '_currentRuleEvaluator')
                .mockReturnValue((rule, inv) => { const open = evaluator(rule, inv); asked.push([rule, open]); return open; });
            const ctx = recordingContext();
            panel._drawWorld({ getContext: () => ctx });
            spy.mockRestore();
            return asked;
        };
        let kept = null;
        for (const { region, cell, rule, place } of asking) {
            enter(region);
            const from = neighbour(panel.world, cell);
            expect(from, place).toBeTruthy();
            expect(getTile(panel.world, from.x, from.y)).not.toBe(TILE_WALL);
            // the evaluator of the FIRST room still answers in every later one
            kept ??= panel._planningClearanceOpts();
            const start = { ...createState(panel.world), player_pos: { x: from.x, y: from.y } };
            expect(step(panel.world, start, from.dir, new Map(), kept), `kept, ${place}`).not.toBeNull();
            // the walker's own
            expect(shut(panel._visualizer._world, cell, panel._visualizer._clearanceOpts), `walker, ${place}`).toBe(false);
            // the colour
            const asked = drawn().filter(([r]) => r === rule);
            expect(asked.length, `drawn, ${place}`).toBeGreaterThan(0);
            expect(asked.every(([, open]) => open), `colour, ${place}`).toBe(true);
            // the keyboard's step
            panel.state = { ...panel.state, player_pos: { x: from.x, y: from.y } };
            expect(panel._executeMoveAction(moveEntry(from.dir)), `step, ${place}`).toBeNull();
            expect(at(panel.state)).toBe(cell);
        }
    });

    it('a boss is reached by the planned walk and picked up; its lock stays open and its cell can be entered again', () => {
        const before = snapshot;
        const bosses = asking.filter((l) => !snapshot.checkedLocations.includes(l.place)); // the rest is collected by itself
        expect(bosses.length).toBeGreaterThan(0);
        for (const { region, cell, place } of bosses) {
            snapshot = before;
            enter(region);
            const [x, y] = cell.split(',').map(Number);
            sent.length = 0;
            panel._handleWalkToCommand({ kind: 'tile', x, y });
            panel._visualizerWalk('instant');
            expect(at(panel._visualizer.getState()), `walk, ${place}`).toBe(cell);
            expect(sent, place).toContain(place);
            snapshot = { ...before, checkedLocations: [...before.checkedLocations, place] };
            enter(region);
            const from = neighbour(panel.world, cell);
            expect(shut(panel.world, cell, panel._planningClearanceOpts()), `taken, ${place}`).toBe(false);
            panel.state = { ...panel.state, player_pos: { x: from.x, y: from.y } };
            expect(panel._executeMoveAction(moveEntry(from.dir)), `again, ${place}`).toBeNull();
            expect(at(panel.state)).toBe(cell);
        }
        snapshot = before;
    });

    it('a new snapshot is followed: shut without the items, open with them', () => {
        const full = snapshot;
        const { region, cell, place } = asking[0];
        snapshot = new PlaceLogic(doc).snapshot;
        enter(region);
        const from = neighbour(panel.world, cell);
        panel.state = { ...panel.state, player_pos: { x: from.x, y: from.y } };
        expect(panel._executeMoveAction(moveEntry(from.dir)), place).toMatch(/blocked/);
        expect(shut(panel.world, cell, panel._planningClearanceOpts())).toBe(true);
        snapshot = full;
        panel._refreshWalkerEvaluator();
        expect(shut(panel.world, cell, panel._visualizer._clearanceOpts)).toBe(false);
        expect(panel._executeMoveAction(moveEntry(from.dir)), place).toBeNull();
    });
});
