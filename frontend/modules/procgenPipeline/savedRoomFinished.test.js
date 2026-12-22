/**
 * "Save to library" on a room of a NEW world (⚖ the maintainer 2026-12-22: "The saved room gets the same rugs and pillars
 * it has in the finished world"). Such a room holds only a plan for them until the file is written. Every world here is
 * built by the pipeline's own steps and saved with the registry's hook, which is what the button calls.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { captureTileGridLibraryEntry } from '../mazeRoom/mazeLibraryEntry.js';
import { oneRoomLibrary } from '../mazeRoom/mazeHandRule.fixtures.js';
import { savedThingsSerializer } from '../mazeRoom/mazeThings.js';
import { TILE_KIND_PLAN_FIELD } from '../mazeRoom/mazeTileKindsGen.js';
import { tileGridPathExtractor, tileGridSerializer } from '../shared/procgen/adapterPrimitives.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { REGISTRY_LIBRARIES } from '../../../scripts/procgen/reference/registry.mjs';
import { openPipelineRoom } from './pipelineRoomEdit.js';
import { CONCEPT_TRIAL_STATE, META_TRIAL_STATE, SHIPPED_PRESETS } from './presetDefs.js';
import { compileGridRun, prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { growMazeAsync, rebuildEnvelopeFromRulesJson, serializeRegionEntry } from './procgenPipelineEngine.js';
import { ProcgenPipelineUI } from './procgenPipelineUI.js';
import { parseRegionLibrary } from './regionLibraryLoader.js';
import * as sphere from './sphereSteps.js';
import * as spiral from './spiralSteps.js';
import * as topDown from './topDownSteps.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const rel of REGISTRY_LIBRARIES) {
    // eslint-disable-next-line no-await-in-loop
    await import(join(ROOT, rel));
}
const MAZE = substrateRegistry.get('maze');
const SOURCE = 'frontend/presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';

const STATES = { meta: META_TRIAL_STATE, swim: CONCEPT_TRIAL_STATE };
const stateOf = (id) => structuredClone(STATES[id] ?? SHIPPED_PRESETS.find((p) => p.id === `shipped:${id}`).state);

/** The committed packs, and the test pack `wet` (a pool that needs an item). */
function packIo() {
    const disk = nodePackIo();
    const wet = join(ROOT, 'frontend/modules/packStructure/fixtures/packs/wet');
    return {
        base: disk.base,
        readJson: async (url) => {
            const [, file] = String(url).split('/packs/wet/');
            return file ? JSON.parse(readFileSync(join(wet, file), 'utf8')) : disk.readJson(url);
        },
    };
}

/** A world up to the step before Compile, and `write()`, which compiles it (as often as asked). */
async function worldOf(id, params) {
    const state = stateOf(id);
    state.params = { ...state.params, exists: ['furniture'], mazeBiome: 'scattered', ...params };
    const { mode, run } = await prepareRunFromState(state, {
        io: packIo(), ...(state.mode === 'topDown' ? { topDownSource: JSON.parse(readFileSync(join(ROOT, SOURCE), 'utf8')) } : {}),
    });
    if (mode === 'sphereGrowth') {
        const env = await sphere.runToStep(sphere.newEnvelope(run.config), 'regions');
        return { grid: env.grow.grid, write: async () => (await sphere.runStep('compile', env)).compile.rulesJson };
    }
    if (mode === 'topDown') {
        const env = await topDown.runTopDownToStep(topDown.buildTopDownEnvelope(run), 'finalize');
        return { grid: env.finalize.grid, write: async () => (await topDown.runTopDownStep('compile', env)).compile.rulesJson };
    }
    if (mode === 'shuffledSpiral') {
        const env = await spiral.runSpiralToStep(spiral.newSpiralEnvelope(run), 'regions');
        return { grid: env.regions.grid, write: async () => (await spiral.runSpiralStep('compile', env)).compile.rulesJson };
    }
    const grown = await growMazeAsync(run.grow);
    return { grid: grown.grid, write: async () => compileGridRun(run, grown) };
}
const mazeRooms = (grid) => [...grid.allRegions()].filter((r) => r.substrate === 'maze');
const save = (region) => MAZE.captureLibraryEntry(region);
const fileRoom = (rulesJson, region) => rulesJson.preset_sidecars['1'][region.region_id].playable_payload;
/** What a room is made of, tile by tile. Exits and items are left out: a library entry names them afresh. */
const roomOf = (payload) => JSON.parse(JSON.stringify(Object.fromEntries(
    ['width', 'height', 'tileKinds', 'entry_gates', 'obstacles', 'obstacleLib', 'hazards', 'things', 'entrance']
        .map((k) => [k, payload[k] ?? null]).concat([['tiles', [...payload.tiles]]]))));
const kindsOf = (payload, name) => (payload.tileKinds ?? []).filter((k) => k.kind === `furniture:terrain/${name}`);
/** The capture without the plan's kinds: what the button saved before. */
const plainSave = (region) => captureTileGridLibraryEntry(region, {}, {
    serialize: savedThingsSerializer(tileGridSerializer), extract: tileGridPathExtractor, substrate: 'maze',
});

/** The room as the pipeline's Edit sends it to the lab, and the live region that comes back when it is closed with `payload`. */
const openedPayload = async (region) => structuredClone((await openPipelineRoom(region)).ctx.payload);
function closedWith(region, payload) {
    const world = MAZE.deserializeWorld(payload);
    return {
        ...region, playable_payload: world, exits: world.exits, entrance: world.entrance,
        extracted_rules: MAZE.extractPathsAndObstacles(world, { regionId: region.region_id }),
    };
}

/** `pillars`: whether the law lets one stand in this world (the grid and spiral demos' rooms are narrow corridors). */
const WORLDS = [
    ['sphere growth', 'maze-sphere-demo', {}, true],
    ['sphere growth with hazards', 'maze-sphere-demo', { exists: ['furniture', 'hazards'], regionWidth: 14, regionHeight: 11 }, true],
    ['sphere growth with characters', 'meta', {}, false],
    ['top-down', 'topdown-maze-ta-demo', {}, true],
    ['shuffled spiral', 'content-spiral-mix', {}, false],
    ['grid growth', 'grid-growth-demo', {}, false],
];

describe.each(WORLDS)('a saved room of a new world: %s', (_name, id, params, pillars) => {
    let world; let untouched; let first; let second; let file; let after; let live; let again;
    const liveOf = () => structuredClone(mazeRooms(world.grid).map((r) => [r.playable_payload.tiles, r.playable_payload.tileKinds ?? null,
        r.playable_payload.obstacles, r.playable_payload.things ?? null, r.playable_payload[TILE_KIND_PLAN_FIELD], r.extracted_rules]));
    beforeAll(async () => {
        untouched = JSON.stringify(await (await worldOf(id, params)).write());
        world = await worldOf(id, params);
        live = liveOf();
        first = mazeRooms(world.grid).map(save);
        second = mazeRooms(world.grid).map(save);
        file = await world.write();
        after = mazeRooms(world.grid).map(save);
        again = JSON.stringify(await world.write());
    }, 60_000);

    it('holds what the finished file holds, tile by tile', () => {
        const rooms = mazeRooms(world.grid);
        rooms.forEach((r, i) => expect(roomOf(first[i].payload), r.region_id).toEqual(roomOf(fileRoom(file, r))));
        expect(first.flatMap((e) => kindsOf(e.payload, 'rug')).length).toBeGreaterThan(0);
        const walls = first.flatMap((e) => kindsOf(e.payload, 'pillar').map((k) => e.payload.tiles[k.y * e.payload.width + k.x]));
        if (pillars) expect(walls.length).toBeGreaterThan(0);
        expect(walls.every((t) => t === 1)).toBe(true);
    });
    it('is the same when it is saved twice, and after the file was written', () => {
        expect(second).toEqual(first);
        expect(after).toEqual(first);
    });
    it('changes neither the room nor the file', () => {
        expect(JSON.stringify(file)).toBe(untouched);
        expect(again).toBe(untouched);
        expect(liveOf()).toEqual(live);
    });
});

describe('a saved room of a new world, later', () => {
    let world; let file;
    beforeAll(async () => {
        world = await worldOf('maze-sphere-demo', {});
        file = await world.write();
    }, 60_000);

    it('saved after an Edit: what the file holds then, with its rugs where they were', async () => {
        let rugs = 0;
        for (const region of mazeRooms(world.grid)) {
            // eslint-disable-next-line no-await-in-loop
            const payload = await openedPayload(region);
            const taken = new Set([...(payload.tileKinds ?? []), ...payload.items, ...payload.exits, ...(payload.obstacles ?? []), payload.entrance]
                .map((p) => p.y * payload.width + p.x));
            payload.tiles[[...payload.tiles].findIndex((t, i) => t === 0 && !taken.has(i))] = 1;
            const now = closedWith(region, payload);
            const saved = save(now).payload;
            expect(roomOf(saved)).toEqual(roomOf(serializeRegionEntry(now).playable_payload));
            expect(saved.tileKinds).toEqual(fileRoom(file, region).tileKinds);
            rugs += kindsOf(saved, 'rug').length;
        }
        expect(rugs).toBeGreaterThan(0);
    });
    it('loaded from the finished file: the file\'s room, byte for byte as the plain capture', () => {
        const env = rebuildEnvelopeFromRulesJson(JSON.parse(JSON.stringify(file)), { itemLib: DEFAULT_ITEMS, obstacleLib: DEFAULT_OBSTACLES });
        for (const region of mazeRooms(env.grow.grid)) {
            const saved = save(region);
            expect(roomOf(saved.payload)).toEqual(roomOf(fileRoom(file, region)));
            expect(JSON.stringify(saved)).toBe(JSON.stringify(plainSave(region)));
        }
    });
    it('a room without a plan is saved byte for byte as before', async () => {
        const classic = await worldOf('maze-sphere-demo', { exists: [], mazeBiome: 'classic' });
        for (const region of mazeRooms(classic.grid)) {
            expect(region.playable_payload[TILE_KIND_PLAN_FIELD]).toBeUndefined();
            expect(JSON.stringify(save(region))).toBe(JSON.stringify(plainSave(region)));
        }
    });
    it('a placed copy keeps its rugs and pillars', () => {
        const placed = { rug: 0, pillar: 0 };
        for (const region of mazeRooms(world.grid)) {
            const entry = save(region);
            expect(MAZE.validateLibraryEntry(entry).errors).toEqual([]);
            expect(MAZE.libraryEntryLoss(entry)).toBeNull();
            const copy = { ...MAZE.instantiateLibraryEntry(entry, { region_id: 'placed' }), cell: { gx: 0, gy: 0 } };
            const { playable_payload: payload } = serializeRegionEntry(copy);
            expect(payload.tileKinds).toEqual(entry.payload.tileKinds);
            expect([...payload.tiles]).toEqual([...entry.payload.tiles]);
            for (const kind of Object.keys(placed)) placed[kind] += kindsOf(payload, kind).length;
        }
        expect(placed.rug).toBeGreaterThan(0);
        expect(placed.pillar).toBeGreaterThan(0);
    });
    it('a new world grown from the saved room has its rugs', async () => {
        let rooms = 0;
        for (const region of mazeRooms(world.grid)) {
            const entry = save(region);
            // a dead end can't be the start of the world below
            if (!entry.payload.tileKinds || entry.exit_sides.length < 2) continue;
            const doc = { ...oneRoomLibrary('again', entry.payload), entries: [{ ...entry, entry_id: 'again_0', name: 'Again' }] };
            const { library } = parseRegionLibrary(JSON.stringify(doc), { restamp: true });
            // eslint-disable-next-line no-await-in-loop
            const run = await prepareRunFromState({
                mode: 'sphereGrowth', substrateMode: 'quotas', substrateQuotas: { maze: 3 }, substrateMix: {},
                params: {
                    seed: 1, regionWidth: entry.region_size.width, regionHeight: entry.region_size.height, sphereCount: 2,
                    fillerCount: 0, maxItemsPerRegion: 1, startSubstrate: 'maze',
                },
                scenario: { items: { key_red: 1, key_blue: 1, victory: 1 }, obstacles: {} },
            }, { io: nodePackIo(), resolvedLibraries: [{ library, count: 3, source: 'adhoc' }] });
            // a room with too few item places, or no way back, suits no place here, with or without its rugs
            // eslint-disable-next-line no-await-in-loop
            const made = await runPresetHeadless(run).catch((e) => e);
            if (made instanceof Error) {
                expect(made.message).toMatch(/too few item places|could not go back/);
                continue;
            }
            const copies = Object.values(made.rulesJson.preset_sidecars['1']).map((s) => s.playable_payload)
                .filter((p) => JSON.stringify([...(p.tiles ?? [])]) === JSON.stringify([...entry.payload.tiles]));
            expect(copies.length).toBeGreaterThan(0);
            for (const copy of copies) expect(copy.tileKinds).toEqual(entry.payload.tileKinds);
            rooms += 1;
        }
        expect(rooms).toBeGreaterThan(0);
    }, 60_000);
});

describe('ledges and pools are left out of a saved room, and the line says so (⚖ the maintainer 2026-12-22)', () => {
    const press = (region, persisted = true) => {
        const panel = {
            workingLibrary: { entries: [] }, warning: '', message: '', render() {}, _saveWorkingLibraryToLocalStorage: () => persisted,
        };
        ProcgenPipelineUI.prototype._captureRegionToLibrary.call(panel, region);
        expect(panel.warning).toBe('');
        return { line: panel.message, entry: panel.workingLibrary.entries[0] };
    };
    const lineOf = (region, end = '') => `Captured "${region.region_id}" → working library (1 entry)${end}.`;
    const passesOf = (payload) => new Set((payload.tileKinds ?? []).map((k) => k.pass ?? 'walkable'));
    const isLook = (k) => ['walkable', 'blocked'].includes(k.pass ?? 'walkable');
    /** Everything but the tiles and the special tiles: the locks and one-way steps of the ones left out must be gone too. */
    const restOf = (entry) => { const { tiles, tileKinds, ...rest } = entry.payload; return JSON.parse(JSON.stringify({ ...entry, payload: rest })); };
    const TAIL = " are left out: a room with them can't be used in a generated world.";
    const LINES = { ledge: ` Its one-way steps${TAIL}`, pool: ` Its tiles that need an item${TAIL}`, both: ` Its one-way steps and tiles that need an item${TAIL}`, none: '' };
    const seen = { ledge: 0, pool: 0, both: 0, none: 0 };
    let worlds;
    beforeAll(async () => {
        const made = [
            ['maze-sphere-demo', { exists: ['furniture', 'ledges'], seed: 1 }], ['tile-kinds-demo', { exists: ['furniture', 'ledges'] }],
            ...[1, 2, 3, 4].map((seed) => ['swim', { exists: ['furniture', 'wet', 'ledges'], seed, regionWidth: 14, regionHeight: 11 }]),
            ...[1, 2, 3, 4].map((seed) => ['swim', { exists: ['furniture', 'wet'], seed }]),
        ];
        worlds = [];
        for (const [id, params] of made) {
            // eslint-disable-next-line no-await-in-loop
            const world = await worldOf(id, params);
            // eslint-disable-next-line no-await-in-loop
            worlds.push({ world, file: await world.write() });
        }
    }, 60_000);

    it('the line, the places and the rest of the room; the entry can be used, and with what was left out it could not', () => {
        for (const { world, file } of worlds) {
            for (const region of mazeRooms(world.grid)) {
                const finished = fileRoom(file, region);
                const passes = passesOf(finished);
                const what = passes.has('one-way') ? (passes.has('needs') ? 'both' : 'ledge') : passes.has('needs') ? 'pool' : 'none';
                seen[what] += 1;
                const { line, entry } = press(region);
                expect(line).toBe(lineOf(region) + LINES[what]);
                expect(entry.payload.tileKinds ?? []).toEqual((finished.tileKinds ?? []).filter(isLook));
                expect([...entry.payload.tiles]).toEqual([...finished.tiles]);
                expect(restOf(entry)).toEqual(restOf(plainSave(region)));
                expect(MAZE.libraryEntryLoss(entry)).toBeNull();
                const whole = { ...entry, payload: { ...entry.payload, ...roomOf(finished) } };
                for (const k of Object.keys(whole.payload)) if (whole.payload[k] === null) delete whole.payload[k];
                expect(MAZE.libraryEntryLoss(whole) === null, region.region_id).toBe(what === 'none');
            }
        }
        for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0);
    });
    it('the sentence comes last, also after "NOT saved"', () => {
        const region = mazeRooms(worlds[1].world.grid).find((r) => passesOf(fileRoom(worlds[1].file, r)).has('one-way'));
        expect(press(region, false).line).toBe(lineOf(region, ' — in this page only, NOT saved') + LINES.ledge);
    });
    it('loaded from the finished file a room keeps its ledges, and nothing new is said', () => {
        const { file } = worlds[0];
        const env = rebuildEnvelopeFromRulesJson(JSON.parse(JSON.stringify(file)), { itemLib: DEFAULT_ITEMS, obstacleLib: DEFAULT_OBSTACLES });
        let ledges = 0;
        for (const region of mazeRooms(env.grow.grid)) {
            const { line, entry } = press(region);
            expect(line).toBe(lineOf(region));
            expect(entry.payload.tileKinds).toEqual(fileRoom(file, region).tileKinds);
            if (passesOf(entry.payload).has('one-way')) ledges += 1;
        }
        expect(ledges).toBeGreaterThan(0);
    });
    it('a room opened with Edit and closed has its ledges as fixed parts: saved with them, nothing said, refused in a new world', async () => {
        const { world, file } = worlds[0];
        const region = mazeRooms(world.grid).find((r) => passesOf(fileRoom(file, r)).has('one-way'));
        const { line, entry } = press(closedWith(region, await openedPayload(region)));
        expect(line).toBe(lineOf(region));
        expect(entry.payload.tileKinds).toEqual(fileRoom(file, region).tileKinds);
        expect(MAZE.libraryEntryLoss(entry)).not.toBeNull();
    });
});
