// Region-library spiral placement (region-library F4). A `library:<id>` quota is
// a content source whose entries fill spiral slots; instantiated regions are
// self-contained normal maze regions (the library is a build-time source, absent
// from the compiled world). Covers: generation, fit + repetition, loud no-fit,
// quota-vs-pool validation, and stepped == monolithic.
import { describe, it, expect } from 'vitest';
import '../mazeRoom/mazeRoomLibrary.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { tileGridPathExtractor } from '../shared/procgen/adapterPrimitives.js';
import { stampLibraryIdentity } from './regionLibraryValidator.js';
import {
    arrangeShuffledSpiral, buildRulesJson, librarySourceId, LIBRARY_SLOT_FILLER_ITEM,
} from './procgenPipelineEngine.js';
import {
    newSpiralEnvelope, runSpiralToStep,
    serializeSpiralEnvelope, deserializeSpiralEnvelope,
} from './spiralSteps.js';
import { createRng } from '../shared/rng.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mazeRegionRoundTrip } from '../mazeRoom/mazeRegionRoundTrip.js';
import { LAB_CAPTURE_DEPS } from '../mazeRoom/mazeLabCapture.js';
import { derivedRoomCopyOf } from '../mazeRoom/mazeDerivedCopy.js';

const maze = substrateRegistry.get('maze');

function mazeEntry(id, seed, sides = ['N', 'E', 'S', 'W']) {
    const rng = createRng(seed);
    const core = maze.generateRegionCore({
        region_id: id, size: { width: 9, height: 9 },
        entrances: [], exits: sides.map((side) => ({ side })),
        item_lib: {}, obstacle_lib: {}, rng, params: {}, biome: null,
    });
    maze.placeFromItems(core.world, {
        items_to_place: [{ item_id: 'X', location_id: 'a' }],
        obstacles_to_place: [], arrival_inventory: {}, rng, params: {},
    });
    const ex = tileGridPathExtractor(core.world, { regionId: id });
    return maze.captureLibraryEntry(
        { region_id: id, playable_payload: core.world, extracted_rules: ex },
        { entry_id: id, name: id });
}

function library(entries, name = 'Demo') {
    const lib = { schema_version: 1, library_id: 'demo', name, entries };
    stampLibraryIdentity(lib);
    return lib;
}

function config(lib, quotas) {
    const srcId = librarySourceId(lib.library_id);
    return {
        regionSize: { width: 9, height: 9 }, seed: 7,
        itemPool: {}, obstaclePool: {}, regionParams: {},
        growthParams: {
            substrateQuotas: quotas(srcId),
            substrateConfig: { [srcId]: { libraryDoc: lib } },
        },
    };
}

describe('region library as a spiral content source', () => {
    it('fills slots with self-contained maze regions', () => {
        const lib = library([mazeEntry('a', 1), mazeEntry('b', 2), mazeEntry('c', 3)]);
        const cfg = config(lib, (id) => ({ maze: 2, [id]: 3 }));
        const { grid, startCell } = arrangeShuffledSpiral(cfg);
        const regions = [...grid.allRegions()];
        expect(regions).toHaveLength(5);
        // Every region renders as maze (library maze regions ARE maze regions).
        expect(regions.every((r) => r.substrate === 'maze')).toBe(true);
        // Every region carries a self-contained tile world (tiles is a TypedArray).
        expect(regions.every((r) => r.playable_payload.tiles?.length === 81)).toBe(true);
        // The engine stamps a filler on un-itemed library slots so the compiled
        // item pool balances 1:1 with locations, classified 'filler'.
        const rules = buildRulesJson(grid, {
            startCell, seed: 7, completionConditionItem: 'Victory',
            procgenMetadata: { driver: 'shuffled-spiral' },
        });
        expect(rules.items['1'][LIBRARY_SLOT_FILLER_ITEM]?.classification).toBe('filler');
        const locCount = Object.values(rules.regions).flatMap((b) => Object.values(b))
            .reduce((a, r) => a + (r.locations?.length ?? 0), 0);
        const poolCount = Object.values(rules.itempool_counts['1']).reduce((a, n) => a + n, 0);
        expect(poolCount).toBe(locCount); // 1:1 pool ↔ locations (fillable)
    });

    it('allows repetition (palette) when the pool is smaller than the quota', () => {
        const lib = library([mazeEntry('only', 1)]); // 1 entry, all 4 sides
        const cfg = config(lib, (id) => ({ [id]: 4 })); // 4 slots from 1 entry
        const { grid } = arrangeShuffledSpiral(cfg);
        expect([...grid.allRegions()]).toHaveLength(4);
    });

    it('fails loudly when no entry fits a slot', () => {
        // Single-side entries can never fit an interior spiral slot (>=2 sides).
        // Pool >= quota (so the arrange-time pool check passes) but no fit.
        const nubs = Array.from({ length: 6 }, (_, i) => mazeEntry(`nub${i}`, i + 1, ['N']));
        const lib = library(nubs);
        const cfg = config(lib, (id) => ({ [id]: 6 }));
        expect(() => arrangeShuffledSpiral(cfg)).toThrow(/no entry fits slot sides/);
    });

    /**
     * ⛓⛓ F1 lab-maze-interior-exits (⚖ design-13): an entry with INTERIOR exits (`interior_exits`, side-null exits —
     * every Seedling-derived room) is never a candidate: the stitcher joins EDGE sides only. MUTANT: drop the
     * `interior_exits` guard → the sided-and-interior entry is picked (its declared sides fit every slot).
     */
    it('F1: an entry with interior exits is never picked — sideless or sided — and alone it fails loudly', () => {
        const sc = JSON.parse(readFileSync(fileURLToPath(new URL(
            '../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url)), 'utf8')).preset_sidecars['1'];
        const rooms = Object.keys(sc).filter((r) => sc[r].playable_payload && !sc[r].playable_payload.shared_world).slice(0, 6);
        expect(rooms).toHaveLength(6);
        const seedling = rooms.map((region) => {
            const ctx = { regionId: region, payload: sc[region].playable_payload };
            return mazeRegionRoundTrip.open(ctx, { captureDeps: LAB_CAPTURE_DEPS }).session.record.entries[0];
        });
        expect(seedling.every((e) => e.exit_sides.length === 0 && e.interior_exits > 0)).toBe(true);
        // sideless: no slot fits, by the engine's own sentence
        expect(() => arrangeShuffledSpiral(config(library(seedling), (id) => ({ [id]: 4 }))))
            .toThrow(/no entry fits slot sides/);
        // sided AND interior (a declared edge side does not make it a candidate), beside one plain room
        const sided = seedling.map((e) => ({ ...e, exit_sides: ['N', 'E', 'S', 'W'] }));
        const lib = library([...sided, mazeEntry('plain', 1)]);
        const { grid } = arrangeShuffledSpiral(config(lib, (id) => ({ [id]: 4 })));
        const regions = [...grid.allRegions()];
        expect(regions).toHaveLength(4);
        const sizes = regions.map((r) => r.playable_payload.tiles.length);
        expect(sizes.every((n) => n === 81)).toBe(true); // all four are the 9×9 plain room, no Seedling room
    });

    /**
     * ⛓ F2 lab-maze-derived-view-copy (⚖ design-13 D13-1) — an EDITABLE COPY of a derived room (no `level`, its
     * `converted_from` provenance, its interior exits kept) is never a candidate either: the filter stays keyed on
     * `interior_exits`, never on `level`. MUTANT: key the filter on `level` → the copies are picked.
     */
    it('F2: an editable copy (no `level`) is never picked either — sideless or sided', () => {
        const sc = JSON.parse(readFileSync(fileURLToPath(new URL(
            '../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url)), 'utf8')).preset_sidecars['1'];
        const rooms = Object.keys(sc).filter((r) => sc[r].playable_payload && !sc[r].playable_payload.shared_world).slice(0, 6);
        const copies = rooms.map((region) => derivedRoomCopyOf(sc[region].playable_payload, { regionId: region }).entry);
        expect(copies.every((e) => e && !('level' in e.payload) && e.converted_from && e.interior_exits > 0)).toBe(true);
        expect(() => arrangeShuffledSpiral(config(library(copies), (id) => ({ [id]: 4 }))))
            .toThrow(/no entry fits slot sides/);
        const sided = copies.map((e) => ({ ...e, exit_sides: ['N', 'E', 'S', 'W'] }));
        const { grid } = arrangeShuffledSpiral(config(library([...sided, mazeEntry('plain', 1)]), (id) => ({ [id]: 4 })));
        expect([...grid.allRegions()].every((r) => r.playable_payload.tiles.length === 81)).toBe(true);
    });

    /**
     * ⛓ F3 lab-maze-exits-entry-gates (⚖ design-15 condition 2) — candidacy IGNORES `maze_native`: the same library with
     * every entry marked arranges byte-identically to the unmarked one, and a marked interior room is never picked.
     * MUTANT: key candidacy on the mark (admit a marked interior entry, or drop a marked plain one) → this row goes red.
     */
    it('F3: `maze_native` never changes candidacy — marked and unmarked arrange identically', () => {
        const arranged = (entries) => [...arrangeShuffledSpiral(config(library(entries), (id) => ({ [id]: 4 }))).grid.allRegions()]
            .map((r) => JSON.stringify([r.cell, Array.from(r.playable_payload.tiles)]));
        const plain = [mazeEntry('a', 1), mazeEntry('b', 2), mazeEntry('c', 3)];
        const mark = (e) => ({ ...e, maze_native: true });
        expect(arranged(plain.map(mark))).toEqual(arranged(plain));
        // a marked interior room (sided, so only the interior guard keeps it out) is never picked
        const sc = JSON.parse(readFileSync(fileURLToPath(new URL(
            '../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url)), 'utf8')).preset_sidecars['1'];
        const rooms = Object.keys(sc).filter((r) => sc[r].playable_payload && !sc[r].playable_payload.shared_world).slice(0, 6);
        const interior = rooms.map((region) => mazeRegionRoundTrip.open({ regionId: region, payload: sc[region].playable_payload },
            { captureDeps: LAB_CAPTURE_DEPS }).session.record.entries[0]);
        const markedSided = interior.map((e) => ({ ...mark(e), exit_sides: ['N', 'E', 'S', 'W'] }));
        expect(markedSided.every((e) => e.interior_exits > 0)).toBe(true);
        const regions = [...arrangeShuffledSpiral(config(library([...markedSided, mazeEntry('plain', 1)]), (id) => ({ [id]: 4 })))
            .grid.allRegions()];
        expect(regions.every((r) => r.playable_payload.tiles.length === 81)).toBe(true);
    });

    it('rejects an empty library at arrange time', () => {
        const lib = library([mazeEntry('a', 1)]);
        lib.entries = [];
        const cfg = config(lib, (id) => ({ [id]: 2 }));
        expect(() => arrangeShuffledSpiral(cfg)).toThrow(/has no entries/);
    });

    it('rejects a library source with no libraryDoc in config', () => {
        const cfg = {
            regionSize: { width: 9, height: 9 }, seed: 1,
            growthParams: { substrateQuotas: { 'library:ghost': 1 }, substrateConfig: {} },
        };
        expect(() => arrangeShuffledSpiral(cfg)).toThrow(/no libraryDoc/);
    });

    it('the stepped pipeline reproduces the monolithic library world', async () => {
        const lib = library([mazeEntry('a', 1), mazeEntry('b', 2), mazeEntry('c', 3)]);
        const cfg = config(lib, (id) => ({ maze: 2, [id]: 3 }));
        const mono = arrangeShuffledSpiral(cfg);
        const monoRules = buildRulesJson(mono.grid, {
            startCell: mono.startCell, seed: 7,
            procgenMetadata: { driver: 'shuffled-spiral', stop_reason: mono.stats.stopReason },
        });

        let env = newSpiralEnvelope({ config: cfg, compileIn: { seed: 7 } });
        // Serialize/deserialize across every step boundary (the cross-process path).
        for (const step of ['arrange', 'content', 'regions', 'compile']) {
            env = deserializeSpiralEnvelope(serializeSpiralEnvelope(env));
            env = await runSpiralToStep(env, step);
        }
        expect(env.content.library_id).toBe(lib.library_id); // ② materialised
        expect(JSON.stringify(env.compile.rulesJson)).toBe(JSON.stringify(monoRules));
    });

    it('a hand-edit at ② restamps the library id and clears downstream', async () => {
        const lib = library([mazeEntry('a', 1), mazeEntry('b', 2), mazeEntry('c', 3)]);
        const cfg = config(lib, (id) => ({ [id]: 3 }));
        let env = newSpiralEnvelope({ config: cfg, compileIn: { seed: 7 } });
        env = await runSpiralToStep(env, 'compile');
        expect(env.compile).toBeTruthy();
        // Edit the content document and re-cross the boundary.
        env = await runSpiralToStep(env, 'content'); // resets env to ② output? no-op if past
        env.content.entries[0].location_slots = 9;
        const beforeId = env.content.library_id;
        env = deserializeSpiralEnvelope(serializeSpiralEnvelope(env));
        expect(env.content.library_id).not.toBe(beforeId); // restamped
        expect(env.regions).toBeNull(); // downstream cleared
        expect(env.compile).toBeNull();
    });
});
