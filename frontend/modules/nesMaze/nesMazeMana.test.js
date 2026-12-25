/**
 * nes-maze-rom S24: a world whose steps cost mana is built as a ROM, and Loops gives its Bot blocks to the maze panel's walk in both
 * views: with `manaEnabled` always, with `loopModeMana` (mana in Loop mode only) while there is a maze panel. Mana pickups
 * (`manaTiles`) stay refused by name. What the steps cost is in `nesMazeSteps.test.js` and `nesMazeLoopMode.test.js`.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { decodePng } from '../../../scripts/procgen/extract-seedling-masks.mjs';
import { packsBaseUrl } from '../contentPacks/contentPacks.js';
import { LoopState } from '../loops/loopState.js';
import { substrateRegistryEntry } from '../mazeRoom/mazeRoomLibrary.js';
import { MazeRoomUI } from '../mazeRoom/mazeRoomUI.js';
import { blockFixtureRules } from '../nesRom/blockWorld.testkit.js';
import * as procgenPlayer from '../procgenPlayer/index.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { buildNesRom, checkNesBuildable, NesRomRefusal } from './nesMazeRom.js';

const release = loadEngineRelease();
const { layout } = release;
const artIo = { base: packsBaseUrl(), readJson: async (url) => JSON.parse(readFileSync(new URL(url), 'utf8')), decode: async (url) => decodePng(readFileSync(new URL(url)), url) };
const RULES = Object.values(blockFixtureRules())[0];
const ROOMS = Object.keys(RULES.preset_sidecars['1']);
/** The world with mana on in `room` (null: in none). */
function world(room, field = 'manaEnabled') {
    const rules = structuredClone(RULES);
    if (room) rules.preset_sidecars['1'][room].playable_payload[field] = true;
    return rules;
}
const builds = (rules) => { try { checkNesBuildable(rules, '1', layout); return true; } catch (e) { if (e instanceof NesRomRefusal) return false; throw e; } };

let heard, off, panel;
beforeEach(() => {
    substrateRegistry.clear();
    centralRegistry.publicFunctions.clear();
    panel = null;
    substrateRegistry.register({ ...substrateRegistryEntry, getPlaybackController: () => panel?.getPlaybackController() ?? null });
    heard = {};
    const no = () => {};
    procgenPlayer.register({ registerDispatcherReceiver: no, registerPublicFunction: (m, n, f) => centralRegistry.registerPublicFunction(m, n, f) });
    off = procgenPlayer.initialize('procgenPlayer', 0, { getDispatcher: () => ({ publish: no }),
        getEventBus: () => ({ publish: no, registerPublisher: no, subscribe: (e, fn) => { heard[e] = fn; return no; } }) });
});
afterEach(() => { off(); substrateRegistry.clear(); centralRegistry.publicFunctions.clear(); vi.restoreAllMocks(); });

/** The rooms of the loaded world whose Bot block Loops would give to the maze panel. */
function delegated(rules) {
    heard['stateManager:rawJsonDataLoaded']({ rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } });
    const loops = new LoopState();
    return ROOMS.filter((r) => loops._regionSupportsDelegation(r));
}

describe('a Bot block and the NES view', () => {
    it.each(ROOMS)('mana in %s: Loops gives its block to the walk, and the world is built', (room) => {
        expect([delegated(world(room)), builds(world(room))]).toEqual([[room], true]);
    });

    it.each(ROOMS)('mana pickups in %s: refused by name', (room) => {
        const rules = world(room);
        rules.preset_sidecars['1'][room].playable_payload.manaTiles = [{ x: 2, y: 2, amount: 5 }];
        expect(() => checkNesBuildable(rules, '1', layout)).toThrow(`room ${room} uses mana (payload key "manaTiles")`);
        expect(builds(rules)).toBe(false);
    });

    it('a room with moving hazards is refused by name: no step on a ROM moves any', () => {
        const rules = world(null);
        rules.preset_sidecars['1'][ROOMS[0]].playable_payload.hazards = [{ id: 'h1', path: [{ x: 1, y: 1 }, { x: 2, y: 1 }] }];
        expect(() => checkNesBuildable(rules, '1', layout)).toThrow(/uses hazards \(payload key "hazards"\)/);
    });

    it('the shipped release has the counters the steps are read from', () => {
        for (const field of ['seq', 'inputs', 'refusals', 'from_x', 'from_y']) expect(Number(layout.debug_mirror.fields[field])).toBeGreaterThanOrEqual(0);
    });

    it('without mana the same world is built, and Loops gives no block to the walk', () => {
        expect([delegated(world(null)), builds(world(null))]).toEqual([[], true]);
    });

    it.each(ROOMS)('steps that cost mana in Loop mode only, in %s: the world is built, and the walk gets the block in both views, with a maze panel', (room) => {
        const rules = world(room, 'loopModeMana');
        expect([delegated(rules), builds(rules)]).toEqual([[], true]); // no maze panel
        panel = new MazeRoomUI(null, {});
        expect(delegated(rules)).toEqual([room]);
        for (const session of [{}, null]) { // null: Build ROM is at work, or the build failed
            panel._nesView = { session };
            expect(delegated(rules)).toEqual([room]);
        }
        panel._nesView = null;
        panel.destroy();
    });

    it('the fields and a step count change no byte of the ROM, and not its id', async () => {
        const rom = async (rules) => { const { bytes, built } = await buildNesRom({ rules, release, artIo }); return [built.manifest.rom_id, Buffer.from(bytes).toString('base64')]; };
        const both = world(null);
        for (const room of ROOMS) Object.assign(both.preset_sidecars['1'][room].playable_payload, { manaEnabled: true, loopModeMana: true, longestShortestPath: 99 });
        expect(await rom(both)).toEqual(await rom(world(null)));
    });
});
