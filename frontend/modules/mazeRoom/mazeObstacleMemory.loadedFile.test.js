/**
 * The opened rocks and chests of a loaded file, "Maze: Opened Rocks and Chests" ticked: the real loader, the handler the
 * maze module registers, and the panel's rooms. While connected to a server nothing of it is loaded (⚖ the maintainer
 * 2026-12-17), so every rock and chest starts shut.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../../app/core/panelManager.js', () => ({ default: {}, LAYOUT_REPLACED_EVENT: 'x:layoutReplaced' }));
vi.mock('../../app/layout/moduleLayoutSync.js', () => ({ openComponentTypes: () => [] }));
vi.mock('../client/core/apClient.js', () => ({ default: { isConnected: () => connected } }));

import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { applyLoadedData, NOT_LOADED_WHILE_CONNECTED } from '../../utils/dataApplicator.js';
import { _testOnly_resetModuleState, register } from './index.js';
import { MazeRoomUI } from './mazeRoomUI.js';
import { mazeObstacleMemory, placeOf } from './mazeObstacleMemory.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';

var connected = false;
const RULES = JSON.parse(readFileSync(new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
const ROOMS = Object.entries(RULES.preset_sidecars['1']).filter(([, s]) => s.playable_payload)
    .map(([region, s]) => ({ region, world: deserializeMazeWorld(s.playable_payload) }));
const PLACES = [...new Set(ROOMS.flatMap(({ region, world }) => [
    ...[...world.obstacles].filter(([, id]) => world.obstacleLib[id]?.memory).map(([cell]) => placeOf(world, region, cell)),
    ...[...world.entryGates ?? []].filter(([, id]) => world.obstacleLib[id]?.memory).map(([at]) => placeOf(world, region, at.slice(0, at.lastIndexOf(',')))),
]))].sort();
const noteRules = () => mazeObstacleMemory.noteRules({ source: 'json', rawJsonData: RULES, selectedPlayerInfo: { playerId: '1' } });
let file;
let unsubscribe;

/** What a visitor finds open over all the rooms: the rocks, and the chests' names. */
function openInTheRooms() {
    const panel = new MazeRoomUI(null, {});
    panel.rootElement = { focus() {}, querySelector: () => null };
    panel.render = () => {};
    const out = { rocks: 0, chests: 0 };
    for (const { region, world } of ROOMS) {
        panel.applyLoadedRegion({ region_id: region, world });
        out.rocks += panel.state.broken?.length ?? 0;
        out.chests += panel._chestNames.size;
    }
    return out;
}

beforeEach(() => {
    connected = false;
    _testOnly_resetModuleState();
    centralRegistry.jsonDataHandlers.clear();
    // the module's own registration of the entry; everything else it registers is not this file's business
    register(new Proxy({}, { get: (_, key) => (key === 'registerJsonDataHandler' ? (...args) => centralRegistry.registerJsonDataHandler('mazeRoom', ...args) : () => {}) }));
    noteRules();
    mazeObstacleMemory.add(PLACES);
    file = { mazeObstacleMemory: centralRegistry.getAllJsonDataHandlers().get('mazeObstacleMemory').getSaveDataFunction(), rulesConfig: RULES };
    // a new start of another world, so nothing is left to come back by itself
    mazeObstacleMemory.noteRules({ source: 'another', rawJsonData: RULES, selectedPlayerInfo: { playerId: '1' } });
    eventBus.registerPublisher('files:jsonLoaded', 'json');
    const onFile = (event) => event.onLoad((async () => { noteRules(); return 'loaded'; })());
    eventBus.subscribe('files:jsonLoaded', onFile, 'core');
    unsubscribe = () => eventBus.unsubscribe('files:jsonLoaded', onFile, 'core');
});
afterEach(() => { unsubscribe(); vi.restoreAllMocks(); });

describe('a loaded file with the opened rocks and chests', () => {
    it('not connected: all of them are open', async () => {
        expect(PLACES.length).toBeGreaterThan(0);
        expect(openInTheRooms()).toEqual({ rocks: 0, chests: 0 });
        expect((await applyLoadedData(file, 'json')).notLoaded).toBeNull();
        expect(mazeObstacleMemory.list()).toEqual(PLACES);
        const { rocks, chests } = openInTheRooms();
        expect(rocks).toBeGreaterThan(0);
        expect(chests).toBeGreaterThan(0);
    });
    it.each([
        ['with its rules', () => file],
        ['without rules', () => ({ mazeObstacleMemory: file.mazeObstacleMemory })],
    ])('connected, a file %s: none is open, and the page says it loaded nothing', async (_, data) => {
        noteRules();
        connected = true;
        expect((await applyLoadedData(data(), 'json')).notLoaded).toBe(NOT_LOADED_WHILE_CONNECTED);
        expect(mazeObstacleMemory.list()).toEqual([]);
        expect(openInTheRooms()).toEqual({ rocks: 0, chests: 0 });
    });
});
