/**
 * nes-maze-rom S21: no Bot block of the Loops queue comes up in the NES view today. Loops gives a room's block to the maze panel's
 * walk only in a world with mana (`_regionSupportsDelegation`), and the ROM builder refuses such a world.
 *
 * A world whose steps cost mana in Loop mode only (`loopModeMana`) is built, and its steps are free in the NES view: there the maze
 * panel's controller says that steps cost nothing (`stepsCostHere`), so Loops gives no block to the walk. In the JS view it does.
 * What happens to a walk under way when the ROM takes the room: `mazeRoom/mazeStepsPaid.test.js`.
 *
 * ⚠ When the builder takes a world with mana, the first row goes red. Then this has to be built before it lands:
 *  - the words for a console that stops answering, or never started, under a Bot block. The maze panel answers such a block with a
 *    plain `completed: false`, so the queue stops with no banner. With a `reason` Loops shows one (`loops:actionRefused`);
 *  - how the Playback Bot's loop run hears of it. `loopState:botWalkFailed` goes out only beside a `reason`; with `retry: false`
 *    beside it the bot stops, without it the bot would try again loop after loop (`playbackBot/loopModeRunner.js`).
 * The words go to the maintainer first.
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
    it.each(ROOMS)('mana in %s: Loops gives its block to the walk, and the ROM builder refuses the world', (room) => {
        expect([delegated(world(room)), builds(world(room))]).toEqual([[room], false]);
    });

    it('without mana the same world is built, and Loops gives no block to the walk', () => {
        expect([delegated(world(null)), builds(world(null))]).toEqual([[], true]);
    });

    it.each(ROOMS)('steps that cost mana in Loop mode only, in %s: the world is built; the walk gets the block in the JS view, not beside a ROM', (room) => {
        const rules = world(room, 'loopModeMana');
        expect([delegated(rules), builds(rules)]).toEqual([[], true]); // no maze panel
        panel = new MazeRoomUI(null, {});
        expect(delegated(rules)).toEqual([room]);
        panel._nesView = { session: {} };
        expect(delegated(rules)).toEqual([]);
        panel._nesView = { session: null }; // Build ROM is at work, or the build failed
        expect(delegated(rules)).toEqual([]);
        panel._nesView = null;
        panel.destroy();
    });

    it('the field and a step count change no byte of the ROM, and not its id', async () => {
        const rom = async (rules) => { const { bytes, built } = await buildNesRom({ rules, release, artIo }); return [built.manifest.rom_id, Buffer.from(bytes).toString('base64')]; };
        const both = world(null);
        for (const room of ROOMS) Object.assign(both.preset_sidecars['1'][room].playable_payload, { loopModeMana: true, longestShortestPath: 99 });
        expect(await rom(both)).toEqual(await rom(world(null)));
    });
});
