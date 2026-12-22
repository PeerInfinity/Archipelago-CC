/** The panel and the obstacle memory: rooms start with their remembered rocks open, and a refused step records nothing. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { isChestGate, mazeObstacleMemory, withoutMemory } from './mazeObstacleMemory.js';
import { deserializeMazeWorld, isFloor } from './mazeRoomEngine.js';
import { moveEntry, turnEntry, useEntry } from './mazeKeys.js';

const RULES = JSON.parse(readFileSync(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const world = (region) => deserializeMazeWorld(RULES.preset_sidecars['1'][region].playable_payload);
const L16 = 'level_16__r1c1';
const ROCK = '6,5';
let panel;
const enter = (region) => panel.applyLoadedRegion({ region_id: region, world: world(region) });

beforeEach(() => {
    _testOnly_resetModuleState();
    mazeObstacleMemory.noteRules({ source: `fresh ${Math.random()}`, rawJsonData: RULES, selectedPlayerInfo: { playerId: '1' } });
    panel = new MazeRoomUI(null, {});
    panel.rootElement = { focus() {}, querySelector: () => null };
    panel.render = () => {};
});

afterEach(() => vi.restoreAllMocks());

describe('MazeRoomUI: obstacle memory', () => {
    it('a strike is remembered on the next visit, by Reset Player, and by the walker\'s own state', () => {
        enter(L16);
        expect(panel.state.broken).toEqual([]);
        panel._reportOpenedObstacles(panel.world, panel.state, { ...panel.state, broken: [ROCK] });
        expect(mazeObstacleMemory.list()).toEqual([`level_16|${ROCK}`]);
        enter('level_17');
        enter(L16);
        expect(panel.state.broken).toEqual([ROCK]);
        expect(panel._visualizer.getState().broken).toEqual([ROCK]);
        panel.state = { ...panel.state, broken: [ROCK, '7,5'].sort() };
        panel._onResetPlayerClick();
        expect(panel.state.broken).toEqual([ROCK]);
        panel._visualizer.reset();
        expect(panel._visualizer.getState().broken).toEqual([ROCK]);
    });
    it('the room on screen keeps what it had on entry; the next entry follows the list', () => {
        mazeObstacleMemory.add([`level_16|${ROCK}`]);
        enter(L16);
        mazeObstacleMemory.noteRules({ source: 'another world', rawJsonData: RULES, selectedPlayerInfo: { playerId: '1' } });
        panel.render?.();
        expect(panel.state.broken).toEqual([ROCK]);
        enter(L16);
        expect(panel.state.broken).toEqual([]);
    });
    it('a chest counts for this visit at once, and its name reaches no inventory', () => {
        enter('level_17');
        const inventory = panel.externalInventory;
        const s = { ...panel.state, player_pos: { x: 8, y: 2 } };
        panel._reportOpenedObstacles(panel.world, s, { ...s, player_pos: { x: 8, y: 1 } });
        expect(mazeObstacleMemory.list()).toEqual(['level_17|8,1']);
        expect([...panel._chestNames]).toEqual(['L17 chest 8,1 open']);
        expect(panel.externalInventory).toBe(inventory);
        expect([...panel._currentInventory().keys()]).not.toContain('L17 chest 8,1 open');
        enter(L16);
        expect(panel._chestNames.size).toBe(0);
        enter('level_17');
        expect(panel._chestNames.size).toBe(1);
    });
    it('a refused step, the NES view and a world without a game remember nothing', () => {
        enter('level_17');
        const cell = { x: 8, y: 1 };
        // the chest's shut side: the cell before it is floor, and the step is refused by the gate itself
        expect(isFloor(panel.world, 7, 1)).toBe(true);
        panel.state = { ...panel.state, player_pos: { x: 7, y: 1 } };
        expect(panel._executeMoveAction(moveEntry('E'))).toBe('move E blocked: no entry into (8,1) moving E');
        expect(panel.state.player_pos).toEqual({ x: 7, y: 1 });
        expect(mazeObstacleMemory.list()).toEqual([]);
        // from below the same cell is open: the step is taken and remembered
        panel.state = { ...panel.state, player_pos: { x: 8, y: 2 } };
        expect(panel._executeMoveAction(moveEntry('N'))).toBeNull();
        expect(panel.state.player_pos).toEqual(cell);
        expect(mazeObstacleMemory.list()).toEqual(['level_17|8,1']);
        mazeObstacleMemory.load({ ...mazeObstacleMemory.save(), open: [] });
        const s = { ...panel.state, player_pos: { x: 8, y: 2 } };
        const t = { ...s, player_pos: cell };
        panel._nesView = {};
        panel._reportOpenedObstacles(panel.world, s, t);
        panel._nesView = null;
        panel.externalInventory = null;
        panel._reportOpenedObstacles(panel.world, s, t);
        expect(mazeObstacleMemory.list()).toEqual([]);
    });
    it('a world with no region remembers nothing', () => {
        enter('level_17');
        panel.currentRegionId = null;
        const s = { ...panel.state, player_pos: { x: 8, y: 2 } };
        panel._reportOpenedObstacles(panel.world, s, { ...s, player_pos: { x: 8, y: 1 } });
        expect(mazeObstacleMemory.list()).toEqual([]);
    });
    it('a replay walks through a rock that is open now, and stops by name where the recorded one is shut again', () => {
        const walk = { actions: [moveEntry('E')], openAtStart: ['12,2'] };
        const replay = () => {
            enter('level_0__r2c13');
            panel.state = { ...panel.state, player_pos: { x: 11, y: 2 } };
            let completed = false;
            panel._replaySavedActions(walk.actions, { instant: true, recording: walk, onComplete: () => { completed = true; } });
            return { completed, x: panel.state.player_pos.x, message: panel.message };
        };
        const shut = replay();
        expect(shut).toMatchObject({ completed: false, x: 11 });
        const rock = panel.world.obstacles.get('12,2');
        expect(shut.message).toMatch(new RegExp(`^Replay stopped at action 0 .*${rock} is shut`));
        mazeObstacleMemory.add([`${panel.world.sharedWorld.key}|12,2`]);
        expect(replay()).toMatchObject({ completed: true, x: 12 });
    });
    it('a recording that enters a remembered chest by its shut side needs nothing, and replays', () => {
        // the app's own evaluator reads the state manager, which never hears of the chest
        vi.spyOn(stateManagerProxySingleton, 'getSnapshot').mockReturnValue({ inventory: {}, checkedLocations: [] });
        vi.spyOn(stateManagerProxySingleton, 'getStaticData').mockReturnValue({ game_name: 'Seedling', items: {}, regions: new Map(), locations: new Map() });
        mazeObstacleMemory.add(['level_17|8,1']);
        enter('level_17');
        panel._visitRecording.startPos = { x: 7, y: 1 };
        panel.state = { ...panel.state, player_pos: { x: 7, y: 1 } };
        panel._appendEntries([moveEntry('E')]);
        panel._mazeQueue.stepOne(panel._runEntry);
        panel._finalizeVisitOnExit('x');
        const rec = panel._takeLastRecording();
        expect(rec.actions).toHaveLength(1);
        expect(rec.requires).toEqual([]);
        enter('level_17');
        panel.state = { ...panel.state, player_pos: { x: 7, y: 1 } };
        expect(panel._refuseReplayPreconditions(rec)).toBeNull();
        expect(panel._replaySavedActions(rec.actions, { instant: true, recording: rec })).toBe(true);
        expect(panel.state.player_pos).toEqual({ x: 8, y: 1 });
    });
    it('a recording that strikes a rock open with a held item replays while that item is held', () => {
        const held = new Map([['Progressive Sword', 1]]); // the app's inventory: item → count
        const start = () => {
            enter(L16);
            panel.externalInventory = held;
            panel.state = { ...panel.state, player_pos: { x: 8, y: 5 } };
        };
        start();
        panel._noteVisitStart();
        for (const entry of [turnEntry('W'), useEntry('sword')]) { panel._appendEntries([entry]); panel._mazeQueue.stepOne(panel._runEntry); }
        expect(mazeObstacleMemory.list()).toEqual(['level_16|7,5']);
        panel._finalizeVisitOnExit('x');
        const rec = panel._takeLastRecording();
        expect(rec.actions).toHaveLength(2);
        mazeObstacleMemory.load({ ...mazeObstacleMemory.save(), open: [] });
        start();
        expect(panel._replaySavedActions(rec.actions, { instant: true, recording: rec })).toBe(true);
        expect(panel.state.broken).toEqual(['7,5']);
    });
    it('a chest\'s shut side is refused in the words of a side without a mark, for every marked chest', () => {
        const STEP = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
        const chests = new Set();
        let asked = 0;
        for (const [region, sidecar] of Object.entries(RULES.preset_sidecars['1'])) {
            const payload = sidecar.playable_payload;
            if (!Object.values(payload?.obstacleLib ?? {}).some(isChestGate)) continue;
            const marked = deserializeMazeWorld(payload);
            for (const [at, gate] of marked.entryGates) {
                if (!isChestGate(marked.obstacleLib[gate])) continue;
                const [x, y, dir] = at.split(',');
                const pos = { x: x - STEP[dir][0], y: y - STEP[dir][1] };
                if (!isFloor(marked, pos.x, pos.y)) continue;
                const refusal = (room) => {
                    panel.applyLoadedRegion({ region_id: region, world: room });
                    panel.externalInventory = new Map();
                    panel.state = { ...panel.state, player_pos: { ...pos } };
                    return panel._executeMoveAction(moveEntry(dir));
                };
                const words = refusal(deserializeMazeWorld(withoutMemory(payload)));
                expect(words).toBe(`move ${dir} blocked: no entry into (${x},${y}) moving ${dir}`);
                expect(refusal(marked), `${region} ${at}`).toBe(words);
                chests.add(`${region} ${x},${y}`);
                asked += 1;
            }
        }
        expect(chests.size).toBe(Object.values(RULES.preset_sidecars['1'])
            .flatMap((s) => Object.values(s.playable_payload?.obstacleLib ?? {})).filter(isChestGate).length);
        expect(asked).toBeGreaterThanOrEqual(chests.size);
    });
    it('a gated side that is no chest\'s keeps its own words, also in a room with a chest', () => {
        const payload = structuredClone(RULES.preset_sidecars['1'].level_17.playable_payload);
        payload.obstacleLib.gate = { id: 'gate', name: 'gate', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'Feather' } } };
        payload.entry_gates.push({ x: 7, y: 1, dir: 'E', gate: 'gate' });
        panel.applyLoadedRegion({ region_id: 'level_17', world: deserializeMazeWorld(payload) });
        panel.externalInventory = new Map();
        panel.state = { ...panel.state, player_pos: { x: 6, y: 1 } };
        expect(panel._executeMoveAction(moveEntry('E')))
            .toBe('move E blocked: entry into (7,1) moving E is shut — gate is shut — its clear_rule is not satisfied');
    });
    it('the queue\'s planned moves go round a shut chest side, and through it once the chest is open', () => {
        const planned = () => {
            enter('level_17');
            panel._populateLoopsDrivenQueue({ type: 'regionMove' }, { x: 7, y: 1 }, { x: 8, y: 1 });
            return panel._mazeQueue.getEntries().map((e) => e.actionId);
        };
        const explored = () => {
            enter('level_17');
            panel.state = { ...panel.state, player_pos: { x: 7, y: 1 } };
            panel._resolveButtonExploreTarget = () => ({ x: 8, y: 1 });
            panel._ensureVisualizerPlaying = () => {};
            panel._chainExploreOrComplete();
            return panel._mazeQueue.getEntries().map((e) => e.actionId);
        };
        for (const plan of [planned, explored]) {
            mazeObstacleMemory.load({ ...mazeObstacleMemory.save(), open: [] });
            expect(plan()).toEqual(['S', 'E', 'N']);
            mazeObstacleMemory.add(['level_17|8,1']);
            expect(plan()).toEqual(['E']);
        }
    });
    it('the editor offers no chest gate', () => {
        enter('level_17');
        expect(Object.values(panel.world.obstacleLib).some(isChestGate)).toBe(true);
        expect(Object.values(panel._ensureEditor().obstacleLib).some(isChestGate)).toBe(false);
    });
    it('a recording says which rocks were open when it began, and nothing when none were', () => {
        const record = () => { enter(L16); panel._finalizeVisitOnExit('x'); return panel._takeLastRecording(); };
        expect(record()).not.toHaveProperty('openAtStart');
        mazeObstacleMemory.add([`level_16|${ROCK}`]);
        expect(record().openAtStart).toEqual([ROCK]);
    });
});
