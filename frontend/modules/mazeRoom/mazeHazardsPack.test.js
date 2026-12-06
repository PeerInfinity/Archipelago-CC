/**
 * ⛓ CONTENT SETS HAZ-1 — **THE `hazards` PACK: MOVING HAZARDS A WORLD GETS ONLY BY NAMING IT, KEPT ONLY WHERE HARMLESS**
 * (`frontend/packs/hazards/`; ⚖ Robert 2026-12-05, Q1 "Hazard kinds in a pack", Q3 "Only harmless placements").
 * Every expectation is read off the pack on disk or the modules, never spelled twice:
 *
 *   1. The pack parses, is registered in `packs.json`, ships no image file, is NO theme and is not the maze's default.
 *   2. Its structure: `hazard` entries the generator may place; its concepts: one per entry, presenting it.
 *   3. `exists: [hazards]` offers exactly its shapes and lengths; as a theme, none.
 *   4. THE LAW (`mazeHazardLaw.js`): `crossing` is neutral, `alongCorridor` is not (`HAZARD_ROOMS`).
 *   5. THE SKIPS, each its own reason: a priced room (an item action, a block, a button — `worldIsPriced`), an axis
 *      over the cap, an axis the law cannot read. A skipped room draws nothing from the rng.
 *   6. THE NUMBERS ride in regionParams only when a pack is named and a number is not the default.
 *   7. THE CONTENT-MODULE PASS: the plan places under the law; the old switch runs as before and drops the plan.
 *   8. TILE KINDS placed later (at serialize) keep the room's hazards neutral (⚖ planner: by construction).
 *   9. A WHOLE WORLD naming the pack: hazards placed, every room neutral, and every hazard room still REFUSES on
 *      export: the lab export path names `hazards` (`mazeGridFor`, ⚖ a96041c3), and the derivation table's
 *      `moving_hazard` row is refuse — both keyed on the room's own `hazards` list.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parsePack, parseRegistry } from '../contentPacks/contentPacks.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { createPackConcepts } from '../packConcepts/packConcepts.js';
import { HAZARD_LENGTHS, generatedHazardShapes, parseStructureManifest } from '../packStructure/packStructure.js';
import { effectiveContentStack, loadContentSet } from '../procgenPipeline/worldContent.js';
import { generateHazards } from '../shared/procgen/contentModules/hazardPathGen.js';
import { createRng } from '../shared/rng.js';
import { HAZARD_ROOMS, room } from './mazeDerivationStatus.fixture.js';
import { derivationContext, derivationStatus, mazeFeaturesOf, worldIsPriced } from './mazeDerivationStatus.js';
import {
    HAZARD_LAW_MAX_AXIS, HAZARD_ROOM_SKIPS, hazardLawAxis, hazardLawContext, hazardsNeutral, placeNeutralHazards,
} from './mazeHazardLaw.js';
import {
    HAZARDS_KEY, HAZARDS_PACK_ID, HAZARD_PLAN_FIELD, HAZARD_SHORTFALL_FIELD, hazardRegionParams, hazardReservedTiles,
} from './mazeHazardsGen.js';
import { DEFAULT_MAZE_PROCGEN_PARAMS } from './mazeProcgenParams.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { applyMazeContentModules, substrateRegistryEntry } from './mazeRoomLibrary.js';
import { placeTileKinds } from './mazeTileKindsGen.js';
import { MazeAtlasDerivationError, mazeGridFor } from './mazeAtlasDerivation.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PACK_ID = 'hazards';
const PACK_DIR = join(ROOT, 'frontend/packs', PACK_ID);
const readJson = (rel) => JSON.parse(readFileSync(join(PACK_DIR, rel), 'utf8'));
const PACK = readJson('pack.json');
const STRUCTURE = readJson(PACK.layers.structure);
const CONCEPTS = readJson(PACK.layers.concepts).concepts;
const HAZARDS = Object.entries(STRUCTURE.entries).filter(([, e]) => e.kind === 'hazard');
const io = nodePackIo();
/** Every (shape, length) the pack offers, as the generator's mix. */
const PACK_MIX = HAZARDS.filter(([, e]) => e.generate).flatMap(([, e]) => e.lengths.map((length) => ({ shape: e.shape, length })));

describe('HAZ-1 — the hazards pack: registered, no image file, never a theme, not the maze default', () => {
    it('parses, and declares a structure and a concepts layer', () => {
        expect(() => parsePack(PACK, PACK_ID)).not.toThrow();
        expect(Object.keys(PACK.layers).sort()).toEqual(['concepts', 'structure']);
    });

    it('packs.json lists it; no content stack (theme) names it; it is not the maze\'s default pack', () => {
        const reg = parseRegistry(JSON.parse(readFileSync(join(ROOT, 'frontend/packs/packs.json'), 'utf8')));
        expect(reg.packs).toContain(PACK_ID);
        expect(HAZARDS_PACK_ID, 'the panel shortcut names this pack (HAZ-2)').toBe(PACK_ID);
        expect(Object.values(reg.contentStacks ?? {}).flat()).not.toContain(PACK_ID);
        expect(substrateRegistryEntry.defaultContentPack).not.toBe(PACK_ID);
        expect(effectiveContentStack({ substrateIds: ['maze'] })).not.toContain(PACK_ID);
    });

    it('ships no image file', () => {
        const walk = (dir) => readdirSync(dir, { withFileTypes: true })
            .flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
        expect(walk(PACK_DIR).filter((f) => !f.endsWith('.json'))).toEqual([]);
    });
});

describe('HAZ-1 — its layers', () => {
    it('structure: every entry is a hazard the generator may place, with lengths its shape takes', () => {
        expect(() => parseStructureManifest(STRUCTURE, PACK_ID)).not.toThrow();
        expect(HAZARDS.length).toBe(Object.keys(STRUCTURE.entries).length);
        // Every shape the generator knows, every length of it: the pack is today's built-in mix, as data.
        expect([...new Set(HAZARDS.map(([, e]) => e.shape))].sort()).toEqual(Object.keys(HAZARD_LENGTHS).sort());
        for (const [id, e] of HAZARDS) {
            expect(e.generate, id).toBe(true);
            expect(e.lengths, id).toEqual(HAZARD_LENGTHS[e.shape]);
        }
    });

    it('concepts: each hazard entry is presented by exactly one concept of kind hazard; no orphan', () => {
        const pc = createPackConcepts([{ id: PACK_ID, layers: { concepts: readJson(PACK.layers.concepts) } }]);
        for (const [id] of HAZARDS) {
            const presenters = Object.entries(CONCEPTS).filter(([, c]) => c.presents === id);
            expect(presenters.length, id).toBe(1);
            expect(presenters[0][1].kind, id).toBe('hazard');
        }
        expect(pc.keys().length).toBe(HAZARDS.length);
    });
});

describe('HAZ-1 — "what exists" offers its hazards; a theme does not', () => {
    it('exists: [hazards] → the structure offers every (shape, length) of the pack', async () => {
        const stack = effectiveContentStack({ substrateIds: ['maze'], exists: [PACK_ID] });
        const set = await loadContentSet(stack, { ...io, exists: [PACK_ID] });
        expect(set.structureIds).toEqual([PACK_ID]);
        expect(generatedHazardShapes(set.structure)).toEqual(PACK_MIX);
    });

    it('as a theme (content), never: no structure is loaded, so no hazard is offered', async () => {
        const stack = effectiveContentStack({ substrateIds: ['maze'], content: [PACK_ID] });
        const set = await loadContentSet(stack, { ...io });
        expect(generatedHazardShapes(set.structure)).toEqual([]);
    });
});

const crossing = () => deserializeMazeWorld(HAZARD_ROOMS.crossing);
const along = () => deserializeMazeWorld(HAZARD_ROOMS.alongCorridor);
/** An rng that counts its draws. */
const countingRng = (seed) => { const r = createRng(seed); let n = 0; return { next: () => { n++; return r.next(); }, get draws() { return n; } }; };

describe('HAZ-1 — the neutral law (⚖ Q3; design-11\'s form)', () => {
    it('a hazard crossing the corridor is neutral (waited out); one bouncing along it is not', () => {
        expect(hazardsNeutral(crossing(), crossing().hazards)).toEqual({ neutral: true });
        expect(hazardsNeutral(along(), along().hazards)).toEqual({ neutral: false });
    });

    it('the law measures from every exit too, not only the entrance', () => {
        // The far exit's side: a hazard sweeping the exit's only neighbour leaves the entrance's view alone only if
        // it is waited out; from the exit it must be as well. alongCorridor fails from BOTH ends.
        const ctx = hazardLawContext(along());
        expect(ctx.ends.entries.length).toBe(2);
        expect(ctx.neutral(along().hazards)).toBe(false);
    });

    it('the entries are reserved, so a placed hazard never stands on one (the arrival-phase argument)', () => {
        const w = deserializeMazeWorld(room(['#.#.#', 'P...X', '#.#.#', '#...#', '#####'], {}, { items: [{ x: 2, y: 3, id: 'loc_0' }] }));
        const reserved = hazardReservedTiles(w);
        const { hazards } = placeNeutralHazards(w, { count: 4, shapeMix: PACK_MIX, initialReservedTiles: reserved }, createRng(3));
        for (const h of hazards) for (const t of h.tiles) expect(reserved.has(`${t.x},${t.y}`)).toBe(false);
        for (const e of hazardLawContext(w).ends.entries) expect(reserved.has(`${e.x},${e.y}`)).toBe(true);
    });

    it('placement keeps only neutral sets, and counts what the law refused', () => {
        // One-wide corridor rooms: most candidates block a way through.
        let rejected = 0;
        let kept = 0;
        for (let seed = 1; seed <= 20; seed++) {
            const w = along();
            delete w.hazards;
            const r = placeNeutralHazards(w, { count: 3, shapeMix: PACK_MIX, initialReservedTiles: hazardReservedTiles(w) }, createRng(seed));
            expect(hazardsNeutral(w, r.hazards).neutral).toBe(true);
            rejected += r.rejectedByLaw;
            kept += r.hazards.length;
        }
        expect(rejected).toBeGreaterThan(0); // not vacuous: the law refused something
        expect(kept).toBe(0); // a 3-wide one-row corridor with both ends reserved has no neutral hazard
    });

    it('a candidate the law refuses is exactly one generateHazards would have kept (the same loop, same draws)', () => {
        const w = along();
        delete w.hazards;
        const opts = { count: 1, maxConsecutiveFails: 1, shapeMix: [{ shape: 'linear', length: 2 }], initialReservedTiles: hazardReservedTiles(w) };
        const plain = generateHazards(w, opts, createRng(5));
        const lawful = placeNeutralHazards(w, opts, createRng(5));
        expect(plain.hazards.length).toBe(1);
        expect(hazardsNeutral(w, plain.hazards).neutral).toBe(false);
        expect([lawful.hazards.length, lawful.rejectedByLaw, lawful.stopReason]).toEqual([0, 1, 'consecutive_fails']);
    });
});

describe('HAZ-1 — the skips: each its own reason, and no rng draw', () => {
    const priced = {
        'an item action': (w) => { w.actionLib = { sword: { item: 'Sword', primitive: 'strike' } }; },
        'a block': (w) => { w.blocks = new Map([['2,0', true]]); },
        'a button': (w) => { w.buttons = new Map([['2,2', 'b0']]); },
    };
    it.each(Object.keys(priced))('a room the engine prices — %s — gets no hazards (⚖ planner: derivationContext\'s definition)', (name) => {
        const w = crossing();
        delete w.hazards;
        priced[name](w);
        expect(worldIsPriced(w)).toBe(true);
        const rng = countingRng(1);
        const r = placeNeutralHazards(w, { count: 3, shapeMix: PACK_MIX }, rng);
        expect(r).toEqual({ hazards: [], stopReason: 'skipped', rejectedByLaw: 0, skip: HAZARD_ROOM_SKIPS.priced });
        expect(rng.draws).toBe(0);
    });

    it('an axis over the cap is skipped by its own reason', () => {
        const items = Array.from({ length: HAZARD_LAW_MAX_AXIS + 1 }, (_, i) => `item_${i}`);
        const w = crossing();
        w.obstacleLib = { gate: { kind: 'door', clear_set: [items] } };
        w.obstacles = new Map([['3,1', 'gate']]);
        expect(hazardLawAxis(w)).toEqual({ skip: HAZARD_ROOM_SKIPS.axisTooLarge });
        expect(placeNeutralHazards(w, { count: 1, shapeMix: PACK_MIX }, countingRng(1)).skip).toBe(HAZARD_ROOM_SKIPS.axisTooLarge);
    });

    it('a counted rule is an axis the law cannot read: skipped by its own reason', () => {
        const w = crossing();
        w.obstacleLib = { gate: { kind: 'door', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'key', count: 2 } } } };
        w.obstacles = new Map([['3,1', 'gate']]);
        expect(hazardLawAxis(w)).toEqual({ skip: HAZARD_ROOM_SKIPS.axisUnreadable });
    });

    it('the reasons are distinct', () => {
        expect(new Set(Object.values(HAZARD_ROOM_SKIPS)).size).toBe(Object.keys(HAZARD_ROOM_SKIPS).length);
    });

    it('the axis is the items the room\'s gates name, less held tokens; every inventory of it is measured', () => {
        const w = crossing();
        w.obstacleLib = { door: { kind: 'door', clear_set: [['key_red'], ['sw_A']] }, plate: { kind: 'x', activates: 'sw_A', clear_set: [] } };
        w.obstacles = new Map([['3,1', 'door']]);
        expect(hazardLawAxis(w)).toEqual({ items: ['key_red'] });
    });
});

describe('HAZ-1 — the numbers ride in regionParams only when a pack is named and a number is not the default', () => {
    const D = DEFAULT_MAZE_PROCGEN_PARAMS;
    it('no exists → nothing, whatever the numbers', () => {
        expect(hazardRegionParams({ params: { hazardCount: 7 } }, D)).toEqual({});
        expect(hazardRegionParams({ params: { exists: [], hazardCount: 7 } }, D)).toEqual({});
    });
    it('exists named, default numbers → nothing; the shipped furniture+ledges world records nothing new', async () => {
        const { SHIPPED_PRESETS, TILE_KINDS_DEMO_STATE } = await import('../procgenPipeline/presetDefs.js');
        expect(hazardRegionParams({ params: { exists: ['hazards'] } }, D)).toEqual({});
        expect(hazardRegionParams({ params: TILE_KINDS_DEMO_STATE.params }, D)).toEqual({});
        // Every shipped definition: none emits the key today.
        for (const p of SHIPPED_PRESETS) expect(hazardRegionParams({ params: p.state?.params ?? {} }, D), p.id).toEqual({});
    });
    it('exists named, a number changed → only that number', () => {
        expect(hazardRegionParams({ params: { exists: ['hazards'], hazardCount: 5 } }, D)).toEqual({ [HAZARDS_KEY]: { count: 5 } });
        expect(hazardRegionParams({ params: { exists: ['hazards'], hazardMaxConsecutiveFails: 2 } }, D))
            .toEqual({ [HAZARDS_KEY]: { maxConsecutiveFails: 2 } });
    });
    it('the maze entry builds it into regionParams and asks the drivers to record it', () => {
        expect(substrateRegistryEntry.buildRegionParams({ params: { exists: ['hazards'], hazardCount: 5 } }))
            .toEqual({ [HAZARDS_KEY]: { count: 5 } });
        expect(substrateRegistryEntry.recordedRegionParams).toContain(HAZARDS_KEY);
    });
});

describe('HAZ-1 — the content-module pass', () => {
    const plan = (extra = {}) => ({ shapeMix: PACK_MIX, count: 3, maxConsecutiveFails: 10, ...extra });
    const roomWorld = () => {
        const w = deserializeMazeWorld(room(['P....', '.###.', '.#.#.', '.###.', '....X'], {}));
        delete w.hazards;
        return w;
    };

    it('no plan, no switch: nothing placed, nothing drawn', () => {
        const w = roomWorld();
        const rng = countingRng(1);
        applyMazeContentModules(w, {}, rng);
        expect([w.hazards, rng.draws, w[HAZARD_SHORTFALL_FIELD]]).toEqual([undefined, 0, undefined]);
    });

    it('a plan: placed under the law, the plan removed, the shortfall recorded', () => {
        const w = roomWorld();
        w[HAZARD_PLAN_FIELD] = plan();
        applyMazeContentModules(w, {}, createRng(4));
        expect(HAZARD_PLAN_FIELD in w).toBe(false);
        const s = w[HAZARD_SHORTFALL_FIELD];
        expect(s.asked).toBe(3);
        expect(s.kept).toBe(w.hazards?.length ?? 0);
        expect(hazardsNeutral(w, w.hazards ?? []).neutral).toBe(true);
    });

    it('⛓ HAZ-2 — no plan, no hazards and no draw, whatever options the pass is handed (the old switch is not read, ⚖ Q2)', () => {
        const a = roomWorld();
        const ra = countingRng(9);
        applyMazeContentModules(a, { hazardOpts: { enabled: true, count: 3 } }, ra);
        expect(a.hazards ?? []).toEqual([]);
        expect(ra.draws).toBe(0);
        expect(HAZARD_SHORTFALL_FIELD in a).toBe(false);
    });

    it('⛓ HAZ-2 — a plan is placed the same with or without the old option bag beside it', () => {
        const a = roomWorld();
        a[HAZARD_PLAN_FIELD] = plan();
        const ra = countingRng(9);
        applyMazeContentModules(a, {}, ra);
        const b = roomWorld();
        b[HAZARD_PLAN_FIELD] = plan();
        const rb = countingRng(9);
        applyMazeContentModules(b, { hazardOpts: { enabled: true, count: 3, wallOverlapAllowed: true } }, rb);
        expect(b.hazards).toEqual(a.hazards);
        expect(rb.draws).toBe(ra.draws);
        expect(b[HAZARD_SHORTFALL_FIELD]).toEqual(a[HAZARD_SHORTFALL_FIELD]);
    });
});

describe('HAZ-1 — tile kinds placed after the hazards keep them neutral (⚖ planner: by construction)', () => {
    // A corridor (row 3) the hazard sweeps end to end, and a bypass (row 1) round it. Without hazards, a pillar on
    // the bypass holds every tile-kind law (row 3 still joins everything); with them, it leaves only the swept row.
    const ROWS = ['#########', '#.......#', '#.#####.#', 'P.......X', '#########'];
    const HZ = [{ shape: 'linear', length: 5, tiles: [2, 3, 4, 5, 6].map((x) => ({ x, y: 3 })), cycleLength: 8 }];
    const PLAN = (seedKey) => ({ seedKey, kinds: [{ kind: 'g:terrain/pillar', pass: 'blocked' }], numbers: { percent: 100, cap: 1, min: 1 } });
    const SEEDS = Array.from({ length: 10 }, (_, i) => i);

    it('the room is neutral with its hazard, and a pillar on the bypass breaks that when the hazards are hidden (not vacuous)', () => {
        const w0 = deserializeMazeWorld(room(ROWS, {}, { hazards: HZ }));
        expect(hazardsNeutral(w0, w0.hazards).neutral).toBe(true);
        let broke = 0;
        for (const s of SEEDS) {
            const w = deserializeMazeWorld(room(ROWS, {}, { hazards: HZ }));
            const h = w.hazards;
            delete w.hazards;
            w.hiddenHazards = h; // still occupied cells, but not hazards the placement can see
            placeTileKinds(w, PLAN(s), 'r');
            if (!hazardsNeutral(w, h).neutral) broke++;
        }
        expect(broke).toBe(SEEDS.length);
    });

    it('with the hazards in view, no seed places a kind that breaks them', () => {
        for (const s of SEEDS) {
            const w = deserializeMazeWorld(room(ROWS, {}, { hazards: HZ }));
            placeTileKinds(w, PLAN(s), 'r');
            expect(hazardsNeutral(w, w.hazards).neutral, `seed ${s}`).toBe(true);
        }
    });
});

describe('HAZ-1/HAZ-2 — a whole world naming the pack (the shipped hazards definition, which names it since HAZ-2)', async () => {
    const { SHIPPED_PRESETS } = await import('../procgenPipeline/presetDefs.js');
    const { prepareRunFromState, runPresetHeadless } = await import('../procgenPipeline/presetRun.js');
    const { REGISTRY_LIBRARIES } = await import('../../../scripts/procgen/reference/registry.mjs');
    for (const rel of REGISTRY_LIBRARIES) await import(join(ROOT, rel)); // eslint-disable-line no-await-in-loop
    const BASE = SHIPPED_PRESETS.find((p) => p.id === 'shipped:maze-hazards-loop-demo').state;
    const build = async (params) => {
        const merged = { ...BASE.params, ...params };
        for (const [k, v] of Object.entries(params)) if (v === undefined) delete merged[k];
        return (await runPresetHeadless(await prepareRunFromState({ ...structuredClone(BASE), params: merged }, { io }))).rulesJson;
    };
    const rooms = (rj) => Object.values(rj.preset_sidecars ?? {}).flatMap((r) => Object.values(r))
        .filter((s) => s.substrate === 'maze' && s.playable_payload);

    it('places hazards, every room neutral, every hazard room refuses on export; without the pack, none', async () => {
        const withPack = rooms(await build({ exists: [PACK_ID] }));
        const without = rooms(await build({ exists: undefined }));
        expect(without.every((s) => !(s.playable_payload.hazards?.length))).toBe(true);
        // ⛓ HAZ-2 (⚖ Q2): the old switch, still in a stale bag, is not read — the same world as no pack at all.
        expect(JSON.stringify(rooms(await build({ exists: undefined, enableHazards: true })))).toBe(JSON.stringify(without));
        const hazardRooms = withPack.filter((s) => s.playable_payload.hazards?.length);
        expect(hazardRooms.length).toBeGreaterThan(0);
        for (const s of withPack) {
            const w = deserializeMazeWorld(s.playable_payload);
            expect(hazardsNeutral(w, w.hazards ?? []).neutral).toBe(true);
        }
        for (const s of hazardRooms) {
            let thrown = null;
            try { mazeGridFor(s.playable_payload, { room: 'pack_room' }); } catch (e) { thrown = e; }
            expect(thrown).toBeInstanceOf(MazeAtlasDerivationError);
            expect(thrown.message).toContain('the room "pack_room" cannot be exported');
            expect(thrown.message).toContain('hazards (');
            expect(mazeFeaturesOf(s.playable_payload)).toContain('moving_hazard');
            expect(derivationStatus('moving_hazard', derivationContext(s.playable_payload)).verdict).toBe('refuse');
        }
    }, 120_000);

    // ⛓ HAZ-2 — the shipped definition AS SHIPPED (no override): hazards kept per maze room, seeds 1–20. Measured at
    //   HAZ-2's Phase A; identical, room for room, to HAZ-1's pack arm (`enableHazards: false, exists: [hazards]`)
    //   on the same seeds. It asks 3 per room ("up to 3", ⚖ Robert 2026-12-06): 240 asked, 121 kept.
    const SHIPPED_KEPT = [
        [0, 3, 0, 3], [0, 0, 3, 3], [0, 0, 3, 3], [0, 0, 3, 3], [1, 0, 3, 3], [1, 0, 3, 3], [0, 3, 3, 3], [0, 3, 3, 3],
        [0, 3, 0, 3], [1, 0, 3, 3], [0, 0, 3, 3], [0, 0, 0, 3], [0, 1, 3, 3], [0, 0, 3, 3], [0, 0, 0, 3], [0, 0, 0, 3],
        [0, 3, 0, 3], [0, 3, 3, 3], [0, 3, 0, 3], [0, 0, 0, 3],
    ];
    it('⛓ HAZ-2 — the shipped definition keeps, per room on seeds 1–20, exactly the pinned counts (never more than 3)', async () => {
        const kept = [];
        for (let seed = 1; seed <= 20; seed++) {
            // eslint-disable-next-line no-await-in-loop
            kept.push(rooms(await build({ seed })).map((s) => s.playable_payload.hazards?.length ?? 0));
        }
        expect(kept).toEqual(SHIPPED_KEPT);
        expect(kept.flat().reduce((a, b) => a + b, 0)).toBe(121);
    }, 120_000);
});
