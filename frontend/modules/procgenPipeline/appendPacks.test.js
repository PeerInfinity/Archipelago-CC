/**
 * "Append sphere" on a loaded world with rooms from a room pack asks for the pack before it changes anything, and a world
 * with rooms that can't be read back says so (⚖ the maintainer 2026-12-22). An append that can't give a right world keeps
 * the open one and says why (⚖ the maintainer 2026-12-23). Driven through the panel's own functions.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import '../bounceDemo/bounceDemoLibrary.js';
import '../cloudberryDemo/cloudberryLibrary.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { appendStop } from './appendPacks.js';
import { panelDefaultParams, prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { getRegionExits, isLibrarySourceId, sphereRebuildRefusal } from './procgenPipelineEngine.js';
import { ProcgenPipelineUI } from './procgenPipelineUI.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';
import { stampLibraryIdentity } from './regionLibraryValidator.js';
import { pack } from './roomPack.fixture.js';
import { SPHERE_STEPS } from './sphereSteps.js';

const packFile = (name) => readFileSync(new URL(`../../region-libraries/${name}`, import.meta.url), 'utf8');
const read = (name) => parseRegionLibrary(packFile(name)).library;
const MAZE = read('demo-maze-pack.json');
const BOUNCE = read('demo-bounce-pack.json');
const ATLAS_POOL = JSON.parse(readFileSync(new URL('../../atlas-pools/seedling-atlas-pool.json', import.meta.url), 'utf8'));
const KEYS = { key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1, victory: 1 };
const ASK = (names) => `This world has rooms from the room pack "${names}". Tick that pack under Region libraries, or load its file there, then press Append sphere again.`;
const MAP = 'This world has rooms cut from a real game\'s map (seedling), and the panel can\'t load that map, so a sphere can\'t be appended to it.';
const MAP_HANDED_OVER = 'this world has rooms cut from a real game\'s map (seedling), and the panel can\'t load that map.';
const CANT_OPEN = (kinds) => `This world has ${kinds} rooms, and those can't be read back from a finished file yet, so it can't be opened here.`;
const preset = (rel) => JSON.parse(readFileSync(new URL(`../../presets/${rel}_rules.json`, import.meta.url), 'utf8'));

const jsonCopy = (x) => JSON.parse(JSON.stringify(x));
async function world(seed, packs, { quotas = { maze: 3 }, items = KEYS, atlas = 0, count = 2 } = {}) {
    const { width, height } = packs[0]?.entries[0].region_size ?? { width: 11, height: 11 };
    const prepared = await prepareRunFromState({
        mode: 'sphereGrowth', params: { seed, regionWidth: width, regionHeight: height },
        scenario: { items, obstacles: {} }, substrateQuotas: quotas, substrateMix: {}, substrateMode: 'quotas',
    }, { io: nodePackIo(), resolvedLibraries: packs.map((library) => ({ library, count, source: 'adhoc' })) });
    if (atlas) {
        const { config } = prepared.run;
        config.substrateQuotas = { ...config.substrateQuotas, 'atlas:seedling': atlas };
        config.substrateConfig = { ...config.substrateConfig, seedling: { atlasDoc: ATLAS_POOL } };
    }
    return jsonCopy((await runPresetHeadless(prepared)).rulesJson);
}
const sourcesIn = (file) => new Set(file.procgen_metadata['1'].sphere_tree.nodes.map((n) => n.substrate));

/** The panel's state and functions, without its page. */
function panel() {
    const p = Object.create(ProcgenPipelineUI.prototype);
    return Object.assign(p, {
        mode: 'sphereGrowth', params: { spheresPerBatch: null }, scenario: { items: {}, obstacles: {} },
        substrateQuotas: {}, substrateMix: {}, regionLibraries: [], message: '', warning: '',
        _servedLibraryIndex: null, render() {}, _saveToLocalStorage() {}, _onGenerationProgress() {},
    });
}
async function loaded(file) {
    const p = panel();
    p._loadEnvelopeFile(JSON.stringify(file), 'world.json');
    await p._stepCompile();
    return p;
}
const press = async (p, items = 'key_purple') => { p._appendItemsDraft = items; await p._appendSphere(); };
const buttonShows = (p) => p._stepState.completed === SPHERE_STEPS.length - 1 && !!p._stepState.compile;
const tick = (p, library) => p.regionLibraries.push({ source: 'adhoc', library, count: 1 });
/** Everything a stopped append must leave alone. */
const stateOf = ({ _stepState: { grow, compile, nodes, placed, ...rest }, result, regionLibraries, substrateQuotas }) => JSON.stringify({
    rest, nodes: nodes.map((n) => ({ ...n, usedSides: [...n.usedSides] })), placed: [...placed], compile,
    rooms: grow.grid.allRegions().map((r) => [r.region_id, r.cell, r.exits_placed, r.extracted_rules, [...(r.playable_payload.tiles ?? [])]]),
    result: !!result, regionLibraries, substrateQuotas,
});

beforeAll(() => {
    const served = async (url) => {
        const text = packFile(String(url).split('/').pop());
        return { ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) };
    };
    vi.stubGlobal('window', { ...globalThis.window, fetch: served });
    vi.stubGlobal('fetch', async (url) => {
        const text = readFileSync(new URL(url, new URL('../../', import.meta.url)), 'utf8');
        return { ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) };
    });
});
afterAll(() => vi.unstubAllGlobals());

const worldWith = async (packs, wants, opts) => {
    for (let seed = 1; seed <= 12; seed++) {
        // eslint-disable-next-line no-await-in-loop
        const file = await world(seed, packs, opts).catch(() => null);
        if (file && wants(file)) return file;
    }
    throw new Error('no such world in 12 seeds');
};
const idOf = (library) => `library:${library.library_id}`;

describe('Append on a loaded world with rooms from a pack', () => {
    let file;
    beforeAll(async () => { file = await worldWith([MAZE], (f) => sourcesIn(f).has(idOf(MAZE))); });

    it('stops with the pack\'s title; world, step, button and typed items stay as they were', async () => {
        const p = await loaded(file);
        const before = stateOf(p);
        await press(p);
        expect(p.message).toBe(ASK('Demo Maze Pack'));
        expect(stateOf(p)).toBe(before);
        expect(buttonShows(p)).toBe(true);
        expect(p.isGenerating).toBe(false);
        expect(p._appendItemsDraft).toBe('key_purple');
    });

    it('then the pack is ticked, and Append works, twice', async () => {
        const p = await loaded(file);
        const spheres = p._stepState.plan.spheres.length;
        await press(p);
        await p._toggleServedLibrary({ file: 'demo-maze-pack.json' }, true);
        await press(p);
        expect(p.message).toMatch(/^Appended sphere: /);
        expect(p._stepState.compile.oracleErrors).toEqual([]);
        expect(p._stepState.plan.spheres.at(-1).items).toEqual(['key_purple', 'Victory']);
        expect(p._stepState.nodes.filter((n) => isLibrarySourceId(n.substrate) && n.filledBy)).toEqual([]);
        await press(p, 'key_orange');
        expect(p.message).toMatch(/^Appended sphere: /);
        expect(p._stepState.compile.oracleErrors).toEqual([]);
        expect(p._stepState.plan.spheres.length).toBeGreaterThan(spheres);
        // the grown world opens again
        const again = await loaded(jsonCopy(p._stepState.compile.rulesJson));
        expect(again._stepState.compile.oracleErrors).toEqual([]);
    });

    it('load, append, save, load, append again: a pack room that isn\'t built again keeps its pack, names, items and rules', async () => {
        const looks = (doc, r) => {
            const { exits, locations } = doc.regions['1'][r.region_id];
            const stays = new Set(Object.keys(doc.preset_sidecars['1']));
            return { exits: exits.filter((e) => stays.has(e.connected_region)), locations };
        };
        let doc = file;
        let compared = 0;
        for (const item of ['key_purple', 'key_orange']) {
            // eslint-disable-next-line no-await-in-loop
            const p = await loaded(doc);
            tick(p, MAZE);
            const start = p._stepState.compile.rulesJson;
            const old = p._stepState.nodes.filter((n) => isLibrarySourceId(n.substrate))
                .map((n) => [n.index, n.substrate, p._stepState.grow.grid.getRegion(n.cell)]);
            // Append works on a copy, which takes this mark along; a room that is built again has none.
            for (const [, , room] of old) room.fromBefore = true;
            // eslint-disable-next-line no-await-in-loop
            await press(p, item);
            expect(p.message).toMatch(/^Appended sphere: /);
            doc = jsonCopy(p._stepState.compile.rulesJson);
            const tree = doc.procgen_metadata['1'].sphere_tree.nodes;
            for (const [index, source, room] of old) {
                const node = p._stepState.nodes.find((n) => n.index === index);
                if (!node || !p._stepState.grow.grid.getRegion(node.cell).fromBefore) continue; // removed or built again
                compared += 1;
                expect(tree.find((n) => n.index === index).substrate).toBe(source);
                const now = looks(doc, room);
                const then = looks(start, room);
                expect(now.locations).toEqual(then.locations);
                expect(now.exits).toEqual(then.exits.filter((e) => now.exits.some((q) => q.name === e.name)));
            }
        }
        expect(compared).toBeGreaterThan(0);
    });

    it('the pack ticked before loading counts too', async () => {
        const p = panel();
        await p._toggleServedLibrary({ file: 'demo-maze-pack.json' }, true);
        p._loadEnvelopeFile(JSON.stringify(file), 'world.json');
        await p._stepCompile();
        await press(p);
        expect(p.message).toMatch(/^Appended sphere: /);
    });

    it('another ticked pack is not the one asked for, and adds no room of its own when the right one is there', async () => {
        const p = await loaded(file);
        tick(p, BOUNCE);
        await press(p);
        expect(p.message).toBe(ASK('Demo Maze Pack'));
        tick(p, MAZE);
        await press(p);
        expect(p.message).toMatch(/^Appended sphere: /);
        expect(p._stepState.nodes.map((n) => n.substrate)).not.toContain(idOf(BOUNCE));
        expect(p._stepState.config.substrateQuotas).not.toHaveProperty([idOf(BOUNCE)]); // so none is drawn for a new room
    });

    it('the packs\' own settings of the panel are used, as when a world is generated', async () => {
        const p = await loaded(file);
        tick(p, MAZE);
        p.params.mazeRequireSameWall = true;
        await press(p);
        expect(p._stepState.config.regionParams.mazeRequireSameWall).toBe(true);
    });

    it('a list of packs that can\'t be read: the id is shown', async () => {
        const p = await loaded(file);
        p._libraryBasePath = () => { throw new Error('offline'); };
        await press(p);
        expect(p.message).toBe(ASK(MAZE.library_id));
    });

    it('a kind of room, not the pack, is the start setting after loading', async () => {
        const first = await worldWith([MAZE], (f) => isLibrarySourceId(f.procgen_metadata['1'].sphere_tree.nodes[0].substrate),
            { quotas: {}, count: 4 });
        expect((await loaded(first)).params.startSubstrate).toBe('maze');
    });
});

describe('Append that can\'t give a right world keeps the open one', () => {
    const STILL = 'This sphere couldn\'t be appended, so your world is still as it was. ';
    const stopping = (p, at) => {
        let steps = 0;
        p._onGenerationProgress = () => { steps += 1; if (steps === at) throw new Error('stopped here'); };
        return () => steps;
    };

    it('stopped at any step: world, packs, their used rooms, button and typed items as before; then the same world as without the stop', async () => {
        const file = await worldWith([MAZE], (f) => sourcesIn(f).has(idOf(MAZE)));
        const run = async (at, earlier) => {
            const p = await loaded(file);
            tick(p, MAZE);
            if (earlier) await press(p, 'key_orange'); // then the pack's rooms already have counts
            const before = stateOf(p);
            const { librarySources } = p._stepState;
            const steps = stopping(p, at);
            await press(p);
            if (at) {
                expect(p.message).toBe(`${STILL}stopped here`);
                expect(stateOf(p)).toBe(before);
                expect(p._stepState.librarySources).toBe(librarySources);
                expect(buttonShows(p)).toBe(true);
                expect(p.isGenerating).toBe(false);
                expect(p._appendItemsDraft).toBe('key_purple');
                stopping(p, 0);
                await press(p);
            }
            expect(p.message).toMatch(/^Appended sphere: /);
            return { steps: steps(), world: stateOf(p) };
        };
        for (const earlier of [false, true]) {
            // eslint-disable-next-line no-await-in-loop
            const whole = await run(0, earlier);
            expect(whole.steps).toBeGreaterThan(2);
            // eslint-disable-next-line no-await-in-loop
            for (let at = 1; at <= whole.steps; at++) expect((await run(at, earlier)).world).toBe(whole.world);
        }
    });

    it('a finished top-down world, opened and saved again: it didn\'t follow its plan before', async () => {
        for (const name of ['AP_1', 'AP_2']) {
            const topDown = JSON.parse(readFileSync(new URL(`../../presets/procgen_topdown/${name}/${name}_rules.json`, import.meta.url), 'utf8'));
            // eslint-disable-next-line no-await-in-loop
            const first = await loaded(topDown);
            // eslint-disable-next-line no-await-in-loop
            for (const p of [first, await loaded(jsonCopy(first._stepState.compile.rulesJson))]) {
                const before = stateOf(p);
                // eslint-disable-next-line no-await-in-loop
                await press(p);
                expect(p.message).toBe(`${STILL}It didn't follow its own sphere plan before either.`);
                expect(stateOf(p)).toBe(before);
                expect(buttonShows(p)).toBe(true);
            }
        }
    });

    it('exits of a room swapped by hand, world open: the kept room keeps them so', async () => {
        const p = panel();
        Object.assign(p, {
            params: { ...panelDefaultParams(), spheresPerBatch: null, regionWidth: 8, regionHeight: 6, startSubstrate: 'auto', fillerCount: 3, seed: 2 },
            scenario: { items: { ...KEYS }, obstacles: {} }, substrateQuotas: { text_adventure: 9 }, substrateMode: 'quotas',
        });
        const sidesOf = (room) => Object.fromEntries([...getRegionExits(room).values()].map((e) => [e.exit_id, e.side]));
        let kept = 0;
        await p._runGeneration();
        const rooms = p._stepState.nodes.length;
        for (let i = 0; i < rooms; i++) {
            p._stepState = null;
            // eslint-disable-next-line no-await-in-loop
            await p._runGeneration();
            const { cell } = p._stepState.nodes[i];
            const [a, b] = Object.keys(sidesOf(p._stepState.grow.grid.getRegion(cell)));
            if (!b) continue;
            p._recordEdit({ op: 'swap-exit-sides', cell, exitA: a, exitB: b });
            // eslint-disable-next-line no-await-in-loop
            await p._runGeneration();
            const put = p._stepState.grow.grid.getRegion(cell);
            const was = sidesOf(put);
            put.fromBefore = true;
            // eslint-disable-next-line no-await-in-loop
            await press(p);
            const now = p._stepState.grow.grid.getRegion(cell);
            if (!p.message.startsWith('Appended sphere: ') || !now?.fromBefore) continue;
            const both = [a, b].filter((id) => id in sidesOf(now));
            if (both.length < 2) continue;
            kept += 1;
            expect(sidesOf(now)).toMatchObject({ [a]: was[a], [b]: was[b] });
        }
        expect(kept).toBeGreaterThan(0);
    });
});

describe('which packs are asked for', () => {
    const OWN = pack({ plain: {}, other: { wall: true } });
    const OWN_2 = pack({ walled: { wall: true } });

    it('two missing packs are both named, own ones by their id; the one still missing alone afterwards', async () => {
        for (const own of [OWN, OWN_2]) expect(own.library_id).toMatch(/-[0-9a-f]+$/);
        const p = await loaded(await worldWith([OWN, OWN_2], (f) => sourcesIn(f).has(idOf(OWN)) && sourcesIn(f).has(idOf(OWN_2))));
        await press(p);
        const asked = p._stepState.nodes.map((n) => n.substrate).filter(isLibrarySourceId)
            .filter((id, i, all) => all.indexOf(id) === i).map((id) => `"${id.slice('library:'.length)}"`);
        expect(asked.sort()).toEqual([`"${OWN.library_id}"`, `"${OWN_2.library_id}"`].sort());
        const names = /room packs (".*") and (".*")\. Tick those packs under Region libraries, or load their files there, then press Append sphere again\.$/.exec(p.message);
        expect(names?.slice(1).sort()).toEqual(asked.sort());
        tick(p, OWN);
        await press(p);
        expect(p.message).toBe(ASK(OWN_2.library_id));
        tick(p, OWN_2);
        await press(p);
        expect(p.message).toMatch(/^Appended sphere: /);
    });

    it('a pack changed since is another pack', async () => {
        const p = await loaded(await worldWith([OWN], (f) => sourcesIn(f).has(idOf(OWN))));
        const changed = stampLibraryIdentity({ ...structuredClone(OWN), description: 'changed' });
        expect(changed.library_id).not.toBe(OWN.library_id);
        tick(p, changed);
        await press(p);
        expect(p.message).toBe(ASK(OWN.library_id));
    });

    it('one pack filled in for another: the file names only that one, and with both ticked the append works', async () => {
        const file = await worldWith([MAZE, BOUNCE], (f) => sourcesIn(f).has(idOf(BOUNCE)) && !sourcesIn(f).has(idOf(MAZE))
            && sphereRebuildRefusal(f) === null);
        const p = await loaded(file);
        await press(p);
        expect(p.message).toBe(ASK('Demo Bounce Pack'));
        tick(p, BOUNCE);
        tick(p, MAZE);
        await press(p);
        expect(p.message).toMatch(/^Appended sphere: /);
        expect(p._stepState.compile.oracleErrors).toEqual([]);
        expect(p._stepState.nodes.some((n) => n.filledBy === idOf(MAZE))).toBe(true);
    });

    it('rooms of a real game\'s map beside a pack: only the map is named, ticked pack or not, and nothing changes', async () => {
        const p = await loaded(await worldWith([MAZE], (f) => sourcesIn(f).has(idOf(MAZE)) && sourcesIn(f).has('atlas:seedling'), { atlas: 2 }));
        const before = stateOf(p);
        await press(p);
        expect(p.message).toBe(MAP);
        expect(stateOf(p)).toBe(before);
        tick(p, MAZE);
        await press(p);
        expect(p.message).toBe(MAP);
        // the hand-off doesn't offer what Append refuses
        p.topDownSourceLabel = 'hand-off';
        const answer = p._handoffAnswer(p._stepState.compile.rulesJson);
        expect(answer.endsWith(`It cannot be appended to — ${MAP_HANDED_OVER}`)).toBe(true);
        expect(answer).not.toContain('APPEND A SPHERE');
    });

    it('the hand-off gives the map as the reason in the short form too when nothing can be built', () => {
        const file = structuredClone(preset('seedling_atlas_sphere/AP_1/AP_1'));
        file.regions['1'] = {};
        const p = panel();
        p.topDownSourceLabel = 'hand-off';
        const answer = p._handoffAnswer(file);
        expect(answer).toContain('NOTHING can be built from it');
        expect(answer.endsWith(`it cannot be appended to either — ${MAP_HANDED_OVER}`)).toBe(true);
    });

    it('a world with its packs in it is not asked, and one without a pack takes nothing from the ticked ones', async () => {
        expect(appendStop({ nodes: [{ substrate: idOf(MAZE) }], config: { substrateConfig: { [idOf(MAZE)]: { libraryDoc: MAZE } } } }, [])).toBeNull();
        const file = await world(1, []);
        const [plain, ticked] = [await loaded(file), await loaded(file)];
        tick(ticked, MAZE);
        await press(plain);
        await press(ticked);
        expect(plain.message).toMatch(/^Appended sphere: /);
        expect(ticked._stepState.config.substrateConfig).toBeUndefined();
        expect(JSON.stringify(ticked._stepState.compile.rulesJson)).toBe(JSON.stringify(plain._stepState.compile.rulesJson));
    });
});

describe('a world with rooms that can\'t be read back', () => {
    const load = (file) => { const p = panel(); p._loadEnvelopeFile(JSON.stringify(file), 'world.json'); return p; };

    it('says which kind, plainly, by the panel\'s own name; from a pack or not', async () => {
        const items = { 'Right arrow': 1, 'Left arrow': 1, Springs: 1, Jetpacks: 1, 'Blue platforms': 1, 'Brown platforms': 1, Victory: 1 };
        const bounce = substrateRegistry.get('bounce').label;
        for (const packs of [[], [BOUNCE]]) {
            // eslint-disable-next-line no-await-in-loop
            const p = load(await world(1, packs, { quotas: { bounce: 2 }, items }));
            expect(p.message).toBe(CANT_OPEN(bounce));
            expect(p._stepState).toBeUndefined();
        }
        const cloudberry = preset('cloudberry_sphere_worldgen/AP_14089154938208861744/AP_14089154938208861744');
        expect(load(cloudberry).message).toBe(CANT_OPEN('Cloudberry Kingdom'));
    });

    it('names every such kind once, and the hand-off gives the same reason', () => {
        const file = structuredClone(preset('concept_maze/AP_1/AP_1'));
        const nodes = file.procgen_metadata['1'].sphere_tree.nodes;
        expect(nodes.length).toBeGreaterThan(3);
        nodes.slice(0, 3).forEach((n, i) => { n.substrate = ['bounce', 'cloudberry', 'bounce'][i]; });
        const both = CANT_OPEN(`${substrateRegistry.get('bounce').label} and Cloudberry Kingdom`);
        expect(load(file).message).toBe(both);
        const p = panel();
        p.topDownSourceLabel = 'hand-off';
        expect(p._handoffAnswer(file)).toMatch(/It cannot be appended to — this world has Bounce Demo and Cloudberry Kingdom rooms, and those can't be read back from a finished file yet\.$/);
    });

    it('a damaged file is refused with a line of its own, in loading and in the hand-off', async () => {
        const file = await worldWith([MAZE], (f) => sourcesIn(f).has(idOf(MAZE)));
        const { cell } = file.procgen_metadata['1'].sphere_tree.nodes.find((n) => n.substrate === idOf(MAZE));
        const sidecars = file.preset_sidecars['1'];
        const room = Object.keys(sidecars).find((id) => sidecars[id].grid_cell.gx === cell.gx && sidecars[id].grid_cell.gy === cell.gy);
        delete sidecars[room];
        const missing = `region ${room} missing from preset_sidecars`;
        expect(load(file).message).toBe(`ERROR loading world.json: rebuildEnvelopeFromRulesJson: ${missing}`);
        const p = panel();
        p.topDownSourceLabel = 'hand-off';
        expect(p._handoffAnswer(file)).toContain(`It cannot be appended to — rebuildEnvelopeFromRulesJson: ${missing}`);
        // beside a room that can't be read back, the missing one is still what is said
        const beside = structuredClone(file);
        beside.procgen_metadata['1'].sphere_tree.nodes.find((n) => n.cell && n.substrate === 'maze').substrate = 'bounce';
        expect(load(beside).message).toContain(missing);
    });

    it('a file that isn\'t JSON, or no finished world, is refused with a line', () => {
        const p = panel();
        for (const text of ['no JSON', 'null', '[]', '{}', JSON.stringify({ regions: { 1: {} } }), JSON.stringify({ procgen_metadata: {} }),
            JSON.stringify({ procgen_metadata: { 1: { driver: 'sphere-growth' } } })]) {
            p.message = '';
            p._loadEnvelopeFile(text, 'world.json');
            expect(p.message, text).toMatch(/^ERROR loading world\.json: ./);
            expect(p._stepState, text).toBeUndefined();
        }
    });

    it('another reason keeps its own line', () => {
        const file = structuredClone(preset('concept_maze/AP_1/AP_1'));
        delete file.procgen_metadata['1'].sphere_tree;
        expect(load(file).message).toMatch(/^ERROR loading world\.json: .*lacks procgen_metadata/);
    });
});
