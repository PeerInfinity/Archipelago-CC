/**
 * Finished worlds with rooms that have no floor to read back (their substrate has no `extractPathsAndObstacles`) open in
 * the pipeline, with the settings they were made with (⚖ the maintainer 2026-12-23). Driven through the panel's own
 * functions, without its page.
 */
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import '../bounceDemo/bounceDemoLibrary.js';
import '../cloudberryDemo/cloudberryLibrary.js';
import '../flashPanel/flashSeedlingLibrary.js';
import '../jtaSubstrateWrapper/jtaSubstrateWrapperLibrary.js';
import '../noiz2saSubstrate/noiz2saSubstrateLibrary.js';
import { installCloudberryGenerator } from '../cloudberryDemo/cloudberryGeneration.js';
import { cloudberryTestGenerator } from '../cloudberryDemo/cloudberryTestGenerator.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { recordedRoomSettingsOf, ROOM_SETTINGS_KEY } from './openedRooms.js';
import { panelDefaultParams, prepareRunFromState } from './presetRun.js';
import * as presetDefs from './presetDefs.js';
import { ProcgenPipelineUI } from './procgenPipelineUI.js';
import { newEnvelope, runToStep, serializeEnvelope, SPHERE_STEPS } from './sphereSteps.js';

const jsonCopy = (x) => JSON.parse(JSON.stringify(x));
const PRESETS = new URL('../../presets/', import.meta.url);
const committed = (name) => {
    const [id] = Object.keys(JSON.parse(readFileSync(new URL('preset_files.json', PRESETS), 'utf8'))[name].folders);
    return JSON.parse(readFileSync(new URL(`${name}/${id}/${id}_rules.json`, PRESETS), 'utf8'));
};
const metaOf = (file) => file.procgen_metadata['1'];
const settingsIn = (file) => metaOf(file)[ROOM_SETTINGS_KEY];
const withoutMark = (file) => { const f = jsonCopy(file); delete metaOf(f)[ROOM_SETTINGS_KEY]; return f; };

const KEYS = { key_red: 1, key_blue: 1, key_green: 1, victory: 1 };
const SIX = { 'Right arrow': 1, 'Left arrow': 1, Springs: 1, Jetpacks: 1, 'Blue platforms': 1, 'Brown platforms': 1, Victory: 1 };
const cloudParams = presetDefs.CLOUDBERRY_SPHERE_DEMO_STATE.params;
const state = (items, quotas, params = {}) => ({
    mode: 'sphereGrowth', params: { regionWidth: 8, regionHeight: 6, sphereCount: 3, fillerCount: 1, ...params },
    scenario: { items, obstacles: {} }, substrateQuotas: quotas, substrateMix: {}, substrateMode: 'quotas',
});
const STATES = {
    bounce: state(SIX, { bounce: 99 }),
    cloudberry: state({ Clouds: 1, 'Cloudberry Gem': 1, 'Moving Blocks': 1, 'Bouncy Blocks': 1, Victory: 1 },
        { cloudberry: 99 }, { ...cloudParams, fillerCount: 0 }),
    jta: state(KEYS, { jta: 99 }, { startSubstrate: 'jta' }),
    noiz2sa: state(KEYS, { noiz2sa: 99 }, { startSubstrate: 'noiz2sa', enableLoopMode: true }),
    flash_seedling: presetDefs.SEEDLING_ATLAS_HOST_STATE,
};
const KINDS = Object.keys(STATES);
/** A world made in the panel's way: its envelope and its finished file. */
async function made(kind, params = {}, seed = 1) {
    const bundle = jsonCopy(STATES[kind]);
    Object.assign(bundle.params, { seed }, params);
    const { run } = await prepareRunFromState(bundle, { io: nodePackIo(), resolvedLibraries: [] });
    const env = newEnvelope(run.config);
    await runToStep(env, 'compile');
    return { env, file: jsonCopy(env.compile.rulesJson) };
}

function panel() {
    return Object.assign(Object.create(ProcgenPipelineUI.prototype), {
        mode: 'sphereGrowth', params: { spheresPerBatch: null }, scenario: { items: {}, obstacles: {} },
        substrateQuotas: {}, substrateMix: {}, regionLibraries: [], message: '', warning: '',
        _servedLibraryIndex: null, render() {}, _saveToLocalStorage() {}, _onGenerationProgress() {},
    });
}
async function opened(file) {
    const p = panel();
    p._loadEnvelopeFile(JSON.stringify(file), 'world.json');
    expect(p._stepState, p.message).toBeDefined();
    await p._stepCompile();
    return p;
}
const compiled = (p) => jsonCopy(p._stepState.compile.rulesJson);
const press = async (p, items = '') => { p._appendItemsDraft = items; await p._appendSphere(); };
/**
 * What a player meets: every place with its item and rule, every exit with its target and rule. A maze room read back
 * names its places after their items, so of `<room>__<name>__<x>_<y>` only the room and the tile count.
 */
const world = (file) => Object.values(file.regions['1']).map((r) => [r.name,
    (r.exits ?? []).map((e) => [e.name, e.connected_region, e.access_rule]),
    (r.locations ?? []).map((l) => [l.name.replace(/__.+__(\d+_\d+)$/, '__$1'), l.item?.name, l.access_rule])]).sort((a, b) => (a[0] < b[0] ? -1 : 1));

const UNSAID = (kinds) => `This file doesn't say all the settings its ${kinds} rooms were made with. When Append builds rooms again, it uses the default for what is missing.`;
const NEEDS_GAME = 'This world has Cloudberry Kingdom rooms, and new ones need the game. Load your Cloudberry build in the Cloudberry Kingdom panel, then press Append sphere again.';
const ONE_ROOM_ONCE = 'This world has rooms of the real Seedling map. Each can be used only once, and the panel can\'t tell from the file which ones are used, so a sphere can\'t be appended to it.';

const worlds = {};
beforeAll(async () => {
    installCloudberryGenerator(cloudberryTestGenerator(), { store: null });
    vi.stubGlobal('window', { ...globalThis.window, fetch: async () => ({ ok: false, status: 404 }) });
    for (const kind of KINDS) {
        // eslint-disable-next-line no-await-in-loop
        worlds[kind] = await made(kind);
    }
});
afterEach(() => { installCloudberryGenerator(cloudberryTestGenerator(), { store: null }); });
afterAll(() => { installCloudberryGenerator(null); vi.unstubAllGlobals(); });

describe('a finished world opens', () => {
    it.each(KINDS)('%s: items, places, exits, rules and plan are the file\'s, and it says no warning', async (kind) => {
        const { file } = worlds[kind];
        const p = await opened(file);
        const again = compiled(p);
        expect(p._stepState.completed).toBe(SPHERE_STEPS.length - 1);
        expect(p.warning).toBe('');
        expect(world(again)).toEqual(world(file));
        const rooms = (f) => Object.entries(f.preset_sidecars['1']).filter(([, s]) => s.substrate === kind);
        expect(rooms(file).length).toBeGreaterThan(0);
        expect(rooms(again)).toEqual(rooms(file));
        expect(metaOf(again).sphere_plan).toEqual(metaOf(file).sphere_plan);
        expect(metaOf(again)[ROOM_SETTINGS_KEY]).toEqual(metaOf(file)[ROOM_SETTINGS_KEY]);
        expect(p._stepState.compile.oracleErrors).toEqual([]);
    });

    it.each(['cloudberry_sphere_worldgen', 'cloudberry_maze_mix_worldgen', 'seedling_atlas_host', 'seedling_sphere_room'])(
        'the committed %s opens and keeps its world', async (name) => {
            const file = committed(name);
            const p = await opened(file);
            expect(world(compiled(p))).toEqual(world(file));
            expect(p._stepState.compile.oracleErrors).toEqual([]);
        });
});

describe('the settings in the file', () => {
    it('are written with every value for the kinds that have some, and for no other', () => {
        expect(Object.keys(settingsIn(worlds.bounce.file))).toEqual(['bounce']);
        expect(Object.keys(settingsIn(worlds.cloudberry.file))).toEqual(['cloudberry']);
        expect(Object.keys(settingsIn(worlds.noiz2sa.file))).toEqual(['noiz2sa']);
        expect(settingsIn(worlds.jta.file)).toBeUndefined();
        expect(settingsIn(worlds.flash_seedling.file)).toBeUndefined();
        const entry = substrateRegistry.get('noiz2sa');
        expect(settingsIn(worlds.noiz2sa.file).noiz2sa).toEqual(entry.defaultProcgenParams);
        expect(recordedRoomSettingsOf([{ cell: {}, substrate: 'noiz2sa' }], {})[ROOM_SETTINGS_KEY].noiz2sa).toEqual(entry.defaultProcgenParams);
    });

    it.each([
        ['bounce', { bounceJitter: 0, bouncePlatformRows: 1, bounceBraidWidth: 280 }],
        ['cloudberry', { cloudberryHeroGravity: 1.3, cloudberryHeroVariation: 0.25 }],
        ['noiz2sa', { noiz2saVictorySkill: 40 }],
    ])('%s: changed settings come back, and Append builds the same rooms as in the world just made', async (kind, params) => {
        const { env, file } = await made(kind, params);
        expect(settingsIn(file)[kind]).not.toEqual(settingsIn(worlds[kind].file)[kind]);
        const p = await opened(file);
        const { config } = p._stepState;
        const where = substrateRegistry.get(kind).roomSettingsIn;
        for (const key of Object.keys(settingsIn(file)[kind])) expect(config[where][key], key).toEqual(env.config[where][key]);
        const live = panel();
        live._applyImportedEnvelope(jsonCopy(serializeEnvelope(env)));
        await press(live);
        await press(p);
        expect(p.message).toMatch(/^Appended sphere: /);
        expect(p._stepState.compile.oracleErrors).toEqual([]);
        expect(compiled(p).preset_sidecars).toEqual(compiled(live).preset_sidecars);
        expect(settingsIn(compiled(p))).toEqual(settingsIn(file));
    });

    it('a file without them says so by name, stays without them, and so does what is appended to it', async () => {
        const p = await opened(withoutMark(worlds.bounce.file));
        const q = panel();
        q._loadEnvelopeFile(JSON.stringify(withoutMark(worlds.bounce.file)), 'world.json');
        expect(q.warning).toBe(UNSAID('Bounce Demo'));
        expect(settingsIn(compiled(p))).toBeUndefined();
        await press(p);
        expect(p.message).toMatch(/^Appended sphere: /);
        expect(settingsIn(compiled(p))).toBeUndefined();
    });

    it('the warning names every such kind; JtA, Seedling and Noiz2sa outside loop mode have nothing to say', () => {
        const said = (file) => { const p = panel(); p._loadEnvelopeFile(JSON.stringify(file), 'w.json'); return p.warning; };
        expect(said(withoutMark(worlds.noiz2sa.file))).toBe(UNSAID(substrateRegistry.get('noiz2sa').label));
        for (const kind of ['jta', 'flash_seedling']) expect(said(withoutMark(worlds[kind].file)), kind).toBe('');
        const plain = withoutMark(worlds.noiz2sa.file);
        delete plain.loop_costs;
        expect(said(plain)).toBe('');
        expect(said(committed('cloudberry_sphere_worldgen'))).toBe(UNSAID('Cloudberry Kingdom'));
    });
});

describe('Append sphere on an opened world', () => {
    it.each(['bounce', 'jta', 'noiz2sa', 'cloudberry'])('%s: grows on, and the plan holds', async (kind) => {
        const p = await opened(worlds[kind].file);
        await press(p);
        expect(p.message).toMatch(/^Appended sphere: /);
        expect(p._stepState.compile.oracleErrors).toEqual([]);
    });

    it.each(['bounce', 'jta', 'noiz2sa', 'cloudberry'])('%s: one that stops leaves the world with its notes, and the next grows on', async (kind) => {
        const p = await opened(worlds[kind].file);
        const { config } = p._stepState;
        const before = JSON.stringify(serializeEnvelope(p._stepState));
        p._onGenerationProgress = () => { throw new Error('stopped by the test'); };
        await press(p);
        expect(p.message).toBe("This sphere couldn't be appended, so your world is still as it was. stopped by the test");
        expect(JSON.stringify(serializeEnvelope(p._stepState))).toBe(before);
        expect(p._stepState.config).toEqual(config);
        expect(config.openedRooms.kinds).toEqual([kind]);
        delete p._onGenerationProgress;
        await press(p);
        expect(p.message).toMatch(/^Appended sphere: /);
        expect(p._stepState.config.openedRooms).toEqual(config.openedRooms);
    });

    it('real Seedling rooms: says why not and changes nothing, also from an envelope saved after opening', async () => {
        const p = await opened(worlds.flash_seedling.file);
        const before = JSON.stringify(compiled(p));
        await press(p, 'key_purple');
        expect(p.message).toBe(ONE_ROOM_ONCE);
        expect(JSON.stringify(compiled(p))).toBe(before);
        const q = panel();
        q._loadEnvelopeFile(JSON.stringify(p._envelopeFromStepState()), 'envelope.json');
        await press(q);
        expect(q.message).toBe(ONE_ROOM_ONCE);
    });

    it('real Seedling rooms: a world just made is not refused by that', async () => {
        const p = panel();
        p._stepState = worlds.flash_seedling.env;
        const q = panel();
        q._loadEnvelopeFile(JSON.stringify(p._envelopeFromStepState()), 'envelope.json');
        await press(q);
        expect(q.message).not.toBe(ONE_ROOM_ONCE);
    });

    it('Cloudberry rooms: asks for the game when none is loaded, and changes nothing', async () => {
        const p = await opened(worlds.cloudberry.file);
        const before = JSON.stringify(compiled(p));
        for (const generator of [null, { hasBuild: () => false }]) {
            installCloudberryGenerator(generator, { store: null });
            // eslint-disable-next-line no-await-in-loop
            await press(p);
            expect(p.message).toBe(NEEDS_GAME);
            expect(JSON.stringify(compiled(p))).toBe(before);
        }
    });
});

describe('Re-roll on an opened world', () => {
    it.each(['bounce', 'jta', 'noiz2sa'])('%s: builds the room again, items kept, and the lists stay as they were', async (kind) => {
        const { file } = worlds[kind];
        const p = await opened(file);
        const node = p._stepState.nodes[1];
        p._reRollRegion(p._stepState.grow.grid.getRegion(node.cell), node);
        expect(p.message).not.toMatch(/^Edit failed/);
        expect(p._stepState.compile).toBeNull();
        await p._stepCompile();
        expect(p._stepState.compile.oracleErrors).toEqual([]);
        const items = (f) => world(f).flatMap(([, , locations]) => locations.map((l) => l[1])).sort();
        expect(items(compiled(p))).toEqual(items(file));
        expect(node.items).toBeUndefined();
    });
});

describe('real Seedling rooms of an opened world', () => {
    const ONCE = ONE_ROOM_ONCE.slice(0, ONE_ROOM_ONCE.indexOf(', so a sphere'));
    const reRoll = (p) => {
        const node = p._stepState.nodes.find((n) => n.substrate === 'flash_seedling');
        p._reRollRegion(p._stepState.grow.grid.getRegion(node.cell), node);
    };

    it('Re-roll says why not and changes nothing; in a world just made it goes on', async () => {
        const p = await opened(worlds.flash_seedling.file);
        const before = JSON.stringify(compiled(p));
        reRoll(p);
        expect(p.message).toBe(`${ONCE}, so this room can't be re-rolled.`);
        expect(JSON.stringify(compiled(p))).toBe(before);
        expect(p._stepState.edits ?? []).toEqual([]);
        const live = panel();
        live._applyImportedEnvelope(jsonCopy(serializeEnvelope(worlds.flash_seedling.env)));
        reRoll(live);
        expect(live._stepState.edits).toHaveLength(1);
    });

    it('Previous sphere says why not and changes nothing, also in an envelope saved after opening', async () => {
        const p = await opened(worlds.flash_seedling.file);
        const q = panel();
        q._loadEnvelopeFile(JSON.stringify(p._envelopeFromStepState()), 'envelope.json');
        for (const c of [p, q]) {
            const before = JSON.stringify(serializeEnvelope(c._stepState));
            c._stepBackSphere();
            expect(c.message).toBe(`${ONCE}, so its last sphere can't be built again.`);
            expect(JSON.stringify(serializeEnvelope(c._stepState))).toBe(before);
        }
    });

    it('Previous sphere goes on in a world just made, in one whose rooms were all built again, and in a Bounce world', async () => {
        const live = panel();
        live._applyImportedEnvelope(jsonCopy(serializeEnvelope(worlds.flash_seedling.env)));
        const rebuilt = await opened(worlds.flash_seedling.file);
        rebuilt._applyTopologyEdit();
        await rebuilt._runSphereGrowth();
        for (const p of [live, rebuilt, await opened(worlds.bounce.file)]) {
            const count = p._stepState.nodes.length;
            p._stepBackSphere();
            expect(p.message).toMatch(/^Stepped back: dropped sphere /);
            expect(p._stepState.nodes.length).toBeLessThan(count);
        }
    });

    it('the hand-over line from the APWorld editor ends with the same reason', () => {
        const p = panel();
        p.topDownSourceLabel = 'hand-off';
        expect(p._handoffAnswer(worlds.flash_seedling.file)).toMatch(/ It cannot be appended to — this world has rooms of the real Seedling map\. Each can be used only once, and the panel can't tell from the file which ones are used\.$/);
        expect(p._handoffAnswer(worlds.bounce.file)).toContain('you can APPEND A SPHERE to it');
    });
});

describe('changing a room\'s kind in step 3', () => {
    const SAID = 'This world was opened from its finished file, so a room\'s kind can\'t be changed here. An envelope saved when the world was made still allows it.';
    const again = (p) => { const q = panel(); q._loadEnvelopeFile(JSON.stringify(p._envelopeFromStepState()), 'envelope.json'); return q; };

    it('is refused in every opened world, and in an envelope saved after that; nothing changes', async () => {
        for (const file of [committed('concept_maze'), ...KINDS.map((k) => worlds[k].file)]) {
            // eslint-disable-next-line no-await-in-loop
            const p = await opened(file);
            for (const q of [p, again(p)]) {
                const node = q._stepState.nodes[1];
                const [before, kind] = [JSON.stringify(q._envelopeFromStepState()), node.substrate];
                q.render = vi.fn();
                q._changeRegionSubstrate(node, kind === 'jta' ? 'maze' : 'jta');
                expect(q.message).toBe(SAID);
                expect(q.warning).toBe('');
                expect(node.substrate).toBe(kind);
                expect(JSON.stringify(q._envelopeFromStepState())).toBe(before);
                expect(q.render).toHaveBeenCalledTimes(1);
            }
        }
    });

    it('goes on in a world opened from an envelope saved when it was made', () => {
        const p = panel();
        p._applyImportedEnvelope(jsonCopy(serializeEnvelope(worlds.bounce.env)));
        p._changeRegionSubstrate(p._stepState.nodes[1], 'jta');
        expect(p.message).not.toBe(SAID);
        expect(p._stepState.edits).toHaveLength(1);
    });
});

describe('after an opened world, in the same panel', () => {
    const signs = (p) => [p._stepState.config.openedFromFile, p._stepState.config.openedRooms];
    const NONE = [undefined, undefined];
    const refused = (p) => { p._changeRegionSubstrate(p._stepState.nodes[1], 'jta'); return p.message.startsWith('This world was opened from its finished file'); };

    it('step 1 edited, then Run all: a new world, without a sign, its settings written and its kinds free', async () => {
        const p = await opened(withoutMark(worlds.bounce.file));
        p._onSpherePlanEdited();
        await p._runSphereGrowth();
        expect(p._stepState.compile.oracleErrors).toEqual([]);
        expect(signs(p)).toEqual(NONE);
        expect(Object.keys(settingsIn(compiled(p)))).toEqual(['bounce']);
        expect(refused(p)).toBe(false);
    });

    it('step 2b edited, then Run all: every room is new, but a kind change would still move them', async () => {
        const p = await opened(worlds.flash_seedling.file);
        p._applyTopologyEdit();
        await p._runSphereGrowth();
        expect(p._stepState.compile.oracleErrors).toEqual([]);
        expect(signs(p)).toEqual([true, undefined]);
        expect(refused(p)).toBe(true);
        await press(p);
        expect(p.message).not.toBe(ONE_ROOM_ONCE);
    });

    it('the last sphere dropped and grown again: the other rooms are still the file\'s', async () => {
        const p = await opened(withoutMark(worlds.bounce.file));
        p._stepBackSphere();
        await p._runSphereGrowth();
        expect(signs(p)).toEqual([true, { kinds: ['bounce'], unsaid: ['bounce'] }]);
        expect(settingsIn(compiled(p))).toBeUndefined();
    });

    it('Reset and Run all, or an envelope of a world just made: no sign', async () => {
        const p = await opened(worlds.bounce.file);
        p._resetSphereSteps();
        const { params, scenario, ...rest } = jsonCopy(STATES.bounce);
        Object.assign(p, rest, { scenario, params: { ...panelDefaultParams(), ...params, seed: 2 } });
        await p._runSphereGrowth();
        expect(signs(p)).toEqual(NONE);
        expect(Object.keys(settingsIn(compiled(p)))).toEqual(['bounce']);
        const q = await opened(worlds.bounce.file);
        q._loadEnvelopeFile(JSON.stringify(serializeEnvelope(worlds.bounce.env)), 'envelope.json');
        expect(signs(q)).toEqual(NONE);
    });

    it('an atlas that isn\'t here any more: rooms built again get the blocks of the atlas they come from', async () => {
        const file = jsonCopy(worlds.flash_seedling.file);
        const { atlas_id: now } = file.region_atlas['1'];
        file.region_atlas['1'].atlas_id = 'seedling-older';
        const p = await opened(file);
        p._applyTopologyEdit();
        await p._runSphereGrowth();
        expect(compiled(p).region_atlas['1'].atlas_id).toBe(now);
    });
});

it('a Seedling world whose atlas isn\'t here any more opens and keeps the file\'s own blocks', async () => {
    const file = jsonCopy(worlds.flash_seedling.file);
    file.region_atlas['1'].atlas_id = 'seedling-older';
    const again = compiled(await opened(file));
    expect(again.region_atlas).toEqual(file.region_atlas);
    expect(again.flash_panel).toEqual(file.flash_panel);
    expect(world(again)).toEqual(world(file));
});
