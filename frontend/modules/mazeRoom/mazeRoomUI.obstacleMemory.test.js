/** The panel and the obstacle memory: rooms start with their remembered rocks open, and a refused step records nothing. */
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import { mazeObstacleMemory } from './mazeObstacleMemory.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { moveEntry } from './mazeKeys.js';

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
        panel.state = { ...panel.state, player_pos: { x: 8 - 1, y: 1 } };
        expect(panel._executeMoveAction(moveEntry('E'))).not.toBeNull();
        expect(mazeObstacleMemory.list()).toEqual([]);
        const s = { ...panel.state, player_pos: { x: 8, y: 2 } };
        const t = { ...s, player_pos: cell };
        panel._nesView = {};
        panel._reportOpenedObstacles(panel.world, s, t);
        panel._nesView = null;
        panel.externalInventory = null;
        panel._reportOpenedObstacles(panel.world, s, t);
        expect(mazeObstacleMemory.list()).toEqual([]);
    });
    it('a recording says which rocks were open when it began, and nothing when none were', () => {
        const record = () => { enter(L16); panel._finalizeVisitOnExit('x'); return panel._takeLastRecording(); };
        expect(record()).not.toHaveProperty('openAtStart');
        mazeObstacleMemory.add([`level_16|${ROCK}`]);
        expect(record().openAtStart).toEqual([ROCK]);
    });
});
