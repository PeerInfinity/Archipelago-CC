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
import { META_TRIAL_STATE, SHIPPED_PRESETS } from './presetDefs.js';
import { compileGridRun, prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { growMazeAsync, rebuildEnvelopeFromRulesJson, serializeRegionEntry } from './procgenPipelineEngine.js';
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

const stateOf = (id) => structuredClone(id === 'meta' ? META_TRIAL_STATE : SHIPPED_PRESETS.find((p) => p.id === `shipped:${id}`).state);

/** A world up to the step before Compile, and `write()`, which compiles it (as often as asked). */
async function worldOf(id, params) {
    const state = stateOf(id);
    state.params = { ...state.params, exists: ['furniture'], mazeBiome: 'scattered', ...params };
    const { mode, run } = await prepareRunFromState(state, {
        io: nodePackIo(), ...(state.mode === 'topDown' ? { topDownSource: JSON.parse(readFileSync(join(ROOT, SOURCE), 'utf8')) } : {}),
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
            const opened = await openPipelineRoom(region);
            const payload = structuredClone(opened.ctx.payload);
            const taken = new Set([...(payload.tileKinds ?? []), ...payload.items, ...payload.exits, ...(payload.obstacles ?? []), payload.entrance]
                .map((p) => p.y * payload.width + p.x));
            payload.tiles[[...payload.tiles].findIndex((t, i) => t === 0 && !taken.has(i))] = 1;
            const edited = MAZE.deserializeWorld(payload);
            const now = {
                ...region, playable_payload: edited, exits: edited.exits, entrance: edited.entrance,
                extracted_rules: MAZE.extractPathsAndObstacles(edited, { regionId: region.region_id }),
            };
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
