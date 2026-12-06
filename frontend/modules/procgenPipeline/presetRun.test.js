/**
 * presetRun — a preset bundle → the run each mode's runner consumes.
 *
 * ⛓ PROCGEN PIPELINE PRESETS P0. The panel's four config builders moved into
 * `presetRun.js`; the panel's methods are one-line callers over `this`. These
 * rows hold each builder to a HAND-WRITTEN expected object for one small state
 * (so a builder that silently drops an input goes red — the plan's mutants A
 * and B: the sphere builder dropping an input, the spiral builder dropping a
 * library quota), and hold the sparse-params merge to `applyPresetState`'s.
 * ⛓ CONTENT SETS HAZ-2: no builder hands the engine `hazardOpts` any more (the old
 * `enableHazards` path is gone, ⚖ Robert 2026-12-05 Q2); a world's hazards come from
 * the hazards pack under "what exists", on `regionParams`.
 *
 * The registry is populated from `REGISTRY_LIBRARIES` (derived, never a literal
 * list) — the panel registers all eight, and a run assembled against a partial
 * registry would drop quota entries the panel keeps.
 */

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, it, expect } from 'vitest';

import { REGISTRY_LIBRARIES } from '../../../scripts/procgen/reference/registry.mjs';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import {
    buildRunFromState, runPresetHeadless, panelDefaultParams, DEFAULT_PARAMS,
    activeSubstrateDict,
    GENERATION_COST, substrateGenerationCost, presetSubstrateIds, heavySubstrateIds,
    gridDimsForSource, pinnedGridKeys, sourceSizedParams, topDownGridSide, TOPDOWN_GRID_KEYS,
    TOPDOWN_GRID_INPUT_MAX, worldContentStackOf,
} from './presetRun.js';
import { CONTENT_SET_KEY, defaultContentSetOf } from './worldContent.js';

/**
 * ⛓ CONTENT SETS R1 — a world whose mix declares a default content pack (the text adventure's, the maze's) carries the set
 * built from the preload cache on its `regionParams`, and nothing else (it names no content of its own).
 */
const defaultContentParams = (bundle) => {
    const stack = worldContentStackOf(bundle);
    return stack.length ? { [CONTENT_SET_KEY]: defaultContentSetOf(stack) } : {};
};
import { getPresetById } from './presetDefs.js';
import {
    ZONE_PATH_EXIT_CEILING, realisesThroughZonePath, zoneExitCeilingRefusal,
} from './procgenPipelineEngine.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const rel of REGISTRY_LIBRARIES) {
    // eslint-disable-next-line no-await-in-loop
    await import(join(ROOT, rel));
}

/** A resolved library whose only entry names no sphere-capable substrate. */
const LIB = Object.freeze({ library: { library_id: 'probe-lib', entries: [] }, count: 2 });

describe('buildRunFromState — shuffled spiral', () => {
    const bundle = {
        mode: 'shuffledSpiral',
        params: { seed: 3, startSubstrate: 'maze' },
        scenario: { items: { victory: 1, key_red: 1 }, obstacles: { door_red: 1 } },
        substrateQuotas: { maze: 2 },
        substrateMix: {},
        substrateMode: 'quotas',
    };

    it('builds the newSpiralEnvelope input: sparse params over the panel defaults, libraries merged as quotas', () => {
        const { mode, run } = buildRunFromState(bundle, { resolvedLibraries: [LIB] });
        expect(mode).toBe('shuffledSpiral');
        expect(run).toEqual({
            config: {
                regionSize: { width: 8, height: 6 },
                itemPool: { victory: 1, key_red: 1 },
                obstaclePool: { door_red: 1 },
                // ⚖ One goal item: the scenario's victory is the switch, the
                // engine places `Victory` (the item layer pins it).
                goalItem: 'Victory',
                seed: 3,
                regionParams: defaultContentParams(bundle),
                growthParams: {
                    substrateQuotas: { maze: 2, 'library:probe-lib': 2 },
                    maxItemsPerRegion: 2,
                    startSubstrate: 'maze',
                    substrateConfig: { 'library:probe-lib': { libraryDoc: LIB.library } },
                },
            },
            compileIn: {
                seed: 3,
                enableLoopMode: false,
                regionXpEffect: 'cost',
                completionConditionItem: 'Victory',
                // tutorial-bugs: the panel default `mazeArrival: 'zone'`.
                arrival: 'zone',
            },
        });
    });

    it('refuses a spiral with no quota and no library, in words', () => {
        expect(() => buildRunFromState({ ...bundle, substrateQuotas: {} }))
            .toThrow(/shuffled-spiral requires at least one substrate with a positive quota/);
    });
});

describe('buildRunFromState — sphere growth', () => {
    const bundle = {
        mode: 'sphereGrowth',
        params: {
            seed: 2, sphereCount: 2, hazardCount: 2, startSubstrate: 'maze',
        },
        scenario: { items: { victory: 1, key_red: 1 }, obstacles: {} },
        substrateQuotas: { maze: 99 },
        substrateMix: {},
        substrateMode: 'quotas',
    };

    it('builds the runner config ① consumes (a hazard count with no hazards pack named adds nothing)', () => {
        const { mode, run } = buildRunFromState(bundle);
        expect(mode).toBe('sphereGrowth');
        expect(run.prep).toEqual({
            startingItems: [], pinnedCanonicalItems: [], exclusiveSpheres: {},
            regionParams: {}, note: '',
        });
        const { itemLib, ...config } = run.config;
        expect(itemLib.victory?.is_victory).toBe(true);
        // The one goal item's row joins the library (maze and TA draw it).
        expect(itemLib.Victory?.is_victory).toBe(true);
        expect(config).toEqual({
            seed: 2,
            regionSize: { width: 8, height: 6 },
            regionParams: defaultContentParams(bundle),
            maxItemsPerRegion: 2,
            fillerCount: 0,
            revisitRatio: 0.25,
            substrateQuotas: { maze: 99 },
            startSubstrate: 'maze',
            sphereCount: 2,
            spheresPerBatch: null,
            victoryItem: 'Victory',
            exclusiveSpheres: {},
            startingItems: [],
            pinnedCanonicalItems: [],
            enableLoopMode: false,
            regionXpEffect: 'cost',
            itemPool: { Victory: 1, key_red: 1 },
        });
        expect(run.cfg.activeIds).toEqual(['maze']);
    });

    it('a library with no sphere-capable entry contributes nothing to a sphere world', () => {
        const { run } = buildRunFromState(bundle, { resolvedLibraries: [LIB] });
        expect(run.config.substrateQuotas).toEqual({ maze: 99 });
        expect(run.config).not.toHaveProperty('substrateConfig');
    });
});

describe('buildRunFromState — a selected library\'s substrates contribute the regionParams their entries read', () => {
    // ⛓ C1. The maze library's connection flags used to ride regionParams behind a
    // helper that asked `e.substrate === 'maze'`; the maze entry now declares them
    // (`defaultProcgenParams` + `buildLibraryRegionParams`), consulted for the
    // substrates the selected sphere libraries realise — NOT the quotas, which in
    // this bundle name none.
    const MAZE_LIB = Object.freeze({
        library: { library_id: 'probe-maze-lib', entries: [{ entry_id: 'm1', substrate: 'maze' }] }, count: 1,
    });
    const bundle = {
        mode: 'sphereGrowth',
        params: { seed: 1, sphereCount: 2, mazeRequireTileAlign: true },
        scenario: { items: { key_red: 1, key_blue: 1 }, obstacles: {} },
        substrateQuotas: {},
        substrateMix: {},
        substrateMode: 'quotas',
    };

    it('a selected maze library puts both flags in the assembled regionParams, with no maze quota', () => {
        const { run } = buildRunFromState(bundle, { resolvedLibraries: [MAZE_LIB] });
        expect(run.cfg.activeIds).toEqual(['library:probe-maze-lib']);
        expect(run.config.regionParams).toEqual({ mazeRequireSameWall: false, mazeRequireTileAlign: true });
    });

    it('no library, or one with no sphere-capable entry, adds no regionParams key', () => {
        expect(buildRunFromState(bundle).run.config.regionParams).toEqual({});
        expect(buildRunFromState(bundle, { resolvedLibraries: [LIB] }).run.config.regionParams).toEqual({});
    });

    it('the flag reaches the served maze pack\'s instantiate: mazeRequireTileAlign refuses generation in its words', async () => {
        const pack = JSON.parse(readFileSync(join(ROOT, 'frontend/region-libraries/demo-maze-pack.json'), 'utf8'));
        const built = buildRunFromState(bundle, { resolvedLibraries: [{ library: pack, count: 3 }] });
        await expect(runPresetHeadless(built)).rejects
            .toThrow(/a captured tile region cannot satisfy mazeRequireTileAlign/);
    });
});

describe('buildRunFromState — top-down', () => {
    const SOURCE = Object.freeze({ game_name: 'Probe', regions: { 1: {} } });
    const bundle = {
        mode: 'topDown',
        params: { seed: 4 },
        scenario: { items: {}, obstacles: {} },
        substrateQuotas: {},
        substrateMix: { maze: 2, text_adventure: 1 },
        substrateMode: 'mix',
    };

    it('builds the buildTopDownEnvelope input from the mix and the given source', () => {
        const { mode, run } = buildRunFromState(bundle, { topDownSource: SOURCE });
        expect(mode).toBe('topDown');
        expect(run).toEqual({
            source: SOURCE,
            seed: 4,
            gridDims: { width: 3, height: 3 },
            regionSizeBase: { width: 8, height: 6 },
            substrateMix: { maze: 2, text_adventure: 1 },
            regionParams: defaultContentParams(bundle),
            sphereLog: null,
            enableLoopMode: false,
            regionXpEffect: 'cost',
        });
    });

    it('refuses a top-down run with no source, in words', () => {
        expect(() => buildRunFromState(bundle))
            .toThrow('top-down needs a source rules.json to realise, and none was given');
    });
});

describe('the top-down grid follows the source unless the bundle pins it', () => {
    /** A source naming `n` regions for slot 1. */
    const sourceOf = (n) => ({ regions: { 1: Object.fromEntries(Array.from({ length: n }, (_, i) => [`r${i}`, {}])) } });
    // ⛓ C2: the committed APCalc world, 81 regions — larger than the 3×3 default
    // grid holds, which is what made a shipped top-down preset stop partial_layout.
    const APCALC = JSON.parse(readFileSync(join(ROOT,
        'frontend/presets/apcalc/AP_14089154938208861744/AP_14089154938208861744_rules.json'), 'utf8'));
    const bundle = (params) => ({
        mode: 'topDown',
        params,
        scenario: { items: {}, obstacles: {} },
        substrateQuotas: {},
        substrateMix: { maze: 2, text_adventure: 1 },
        substrateMode: 'mix',
    });

    it('gridDimsForSource: region count → square side, floored at the default grid (table)', () => {
        const table = [0, 1, 10, 81, 251].map((n) => [n, gridDimsForSource(sourceOf(n))]);
        expect(table).toEqual([
            [0, null],
            [1, { width: DEFAULT_PARAMS.gridWidth, height: DEFAULT_PARAMS.gridWidth }],
            [10, { width: 4, height: 4 }],
            [81, { width: 12, height: 12 }],
            [251, { width: 20, height: 20 }],
        ]);
        expect(gridDimsForSource(sourceOf(81)).width).toBe(topDownGridSide(81));
    });

    it('pinnedGridKeys names only the grid keys the sparse params carry', () => {
        expect(pinnedGridKeys(undefined)).toEqual([]);
        expect(pinnedGridKeys({ seed: 3 })).toEqual([]);
        expect(pinnedGridKeys({ gridHeight: 5 })).toEqual([TOPDOWN_GRID_KEYS.height]);
        expect(pinnedGridKeys({ gridWidth: 3, gridHeight: 3 }))
            .toEqual([TOPDOWN_GRID_KEYS.width, TOPDOWN_GRID_KEYS.height]);
    });

    it('sourceSizedParams sizes only the unpinned axes, and leaves params alone for a source with no regions', () => {
        const params = { seed: 1, gridWidth: 3, gridHeight: 3 };
        expect(sourceSizedParams(params, sourceOf(81), { pinned: ['gridHeight'] }))
            .toEqual({ seed: 1, gridWidth: 12, gridHeight: 3 });
        expect(sourceSizedParams(params, sourceOf(0))).toBe(params);
    });

    it('an unpinned bundle over APCalc lays out on the derived grid and places every region', async () => {
        const built = buildRunFromState(bundle({ seed: 3 }), { topDownSource: APCALC });
        expect(built.run.gridDims).toEqual(gridDimsForSource(APCALC));
        const { stats } = await runPresetHeadless(built);
        expect(stats.stopReason, `placed ${stats.regionsBuilt} of ${stats.regionsTotal}`).toBe('all_placed');
    });

    it('every committed source\'s derived grid fits the top-down grid inputs\' cap', () => {
        // ⛓ TOPDOWN_GRID_INPUT_MAX is a MEASURED cost bound (its docblock);
        // a committed source that derives past it must re-measure the cap.
        const presets = join(ROOT, 'frontend', 'presets');
        const over = [];
        for (const game of readdirSync(presets)) {
            const dir = join(presets, game);
            if (!statSync(dir).isDirectory()) continue;
            for (const seedDir of readdirSync(dir)) {
                const file = join(dir, seedDir, `${seedDir}_rules.json`);
                if (!existsSync(file)) continue;
                const dims = gridDimsForSource(JSON.parse(readFileSync(file, 'utf8')));
                if (dims && dims.width > TOPDOWN_GRID_INPUT_MAX) over.push(`${game}/${seedDir}: ${dims.width}`);
            }
        }
        expect(over).toEqual([]);
    });

    it('a bundle that pins 3×3 keeps it over APCalc — the pin wins, and the layout stops partial', async () => {
        const built = buildRunFromState(bundle({ seed: 3, gridWidth: 3, gridHeight: 3 }), { topDownSource: APCALC });
        expect(built.run.gridDims).toEqual({ width: 3, height: 3 });
        const { stats } = await runPresetHeadless(built);
        expect(stats.stopReason).toBe('partial_layout');
    });
});

// ⛓ F2: a zone substrate (bounce) holds one exit per side. Before F2 the
// top-down zones demo over APCalc (5-exit regions) died inside bounce with
// `unknown exit side 'undefined'`; it now refuses BY NAME before any region builds.
describe('a zone substrate given more exits than sides is refused by name', () => {
    const APCALC = JSON.parse(readFileSync(join(ROOT,
        'frontend/presets/apcalc/AP_14089154938208861744/AP_14089154938208861744_rules.json'), 'utf8'));

    it('zoneExitCeilingRefusal: only a zone-path substrate past one exit per side', () => {
        expect(ZONE_PATH_EXIT_CEILING).toBe(4);
        expect(realisesThroughZonePath('bounce')).toBe(true);
        expect(realisesThroughZonePath('maze')).toBe(false);
        expect(realisesThroughZonePath('text_adventure')).toBe(false);
        expect(zoneExitCeilingRefusal([
            { name: 'a', substrate: 'bounce', exits: 4 },
            { name: 'b', substrate: 'maze', exits: 9 },
            { name: 'c', substrate: 'text_adventure', exits: 5 },
        ])).toBeNull();
        expect(zoneExitCeilingRefusal([{ name: 'Region 3', substrate: 'bounce', exits: 5 }]))
            .toBe("cannot realise 1 region: 'Region 3' (bounce, 5 exits) — a bounce room has one exit "
                + 'per side today, so 4 at most; give that region another substrate');
        expect(zoneExitCeilingRefusal([
            { name: 'a', substrate: 'bounce', exits: 5 },
            { name: 'b', substrate: 'cloudberry', exits: 6 },
        ])).toContain('bounce and cloudberry rooms have one exit per side today');
    });

    it('topdown-zones-demo over APCalc refuses by name, before any region builds', async () => {
        const built = buildRunFromState(getPresetById('shipped:topdown-zones-demo').state, { topDownSource: APCALC });
        await expect((async () => runPresetHeadless(built))()).rejects
            .toThrow(/^cannot realise \d+ regions?: '[^']+' \(bounce, 5 exits\).* — a bounce room has one exit per side today, so 4 at most/);
    });
});

describe('buildRunFromState — grid growth', () => {
    it('builds the growMazeAsync config and the compile inputs, honouring substrateMode', () => {
        const bundle = {
            mode: 'gridGrowth',
            params: { seed: 5, gridWidth: 2, maxRegions: 4 },
            scenario: { items: { key_blue: 1 }, obstacles: { door_blue: 1 } },
            substrateQuotas: { maze: 3 },
            substrateMix: { text_adventure: 1 },
            substrateMode: 'mix',
        };
        const { mode, run } = buildRunFromState(bundle);
        expect(mode).toBe('gridGrowth');
        expect(run).toEqual({
            grow: {
                gridDims: { width: 2, height: 3 },
                regionSize: { width: 8, height: 6 },
                itemPool: { key_blue: 1 },
                obstaclePool: { door_blue: 1 },
                seed: 5,
                regionParams: defaultContentParams(bundle),
                growthParams: {
                    maxItemsPerRegion: 2,
                    maxRegions: 4,
                    stopOnPoolEmpty: false,
                    asymmetricExits: 'add',
                    substrateMix: { text_adventure: 1 },
                },
            },
            compile: {
                seed: 5,
                enableLoopMode: false,
                regionXpEffect: 'cost',
                completionConditionItem: null,
            },
        });
        const quotas = buildRunFromState({ ...bundle, substrateMode: 'quotas' }).run;
        expect(quotas.grow.growthParams.substrateQuotas).toEqual({ maze: 3 });
        expect(quotas.grow.growthParams).not.toHaveProperty('substrateMix');
    });
});

describe('the normalisation and the shared helpers', () => {
    it('merges a sparse bundle over the panel defaults (DEFAULT_PARAMS ∪ every substrate default)', () => {
        const defaults = panelDefaultParams();
        for (const [k, v] of Object.entries(DEFAULT_PARAMS)) expect(defaults[k]).toEqual(v);
        expect(Object.keys(defaults).length).toBeGreaterThan(Object.keys(DEFAULT_PARAMS).length);
        // The maze's hazard params and its library's connection flags come from
        // the maze entry's own declaration now (C1), not from DEFAULT_PARAMS.
        const mazeDeclared = substrateRegistry.get('maze').defaultProcgenParams;
        for (const key of ['mazeRequireSameWall', 'mazeRequireTileAlign', 'hazardCount', 'hazardMaxConsecutiveFails']) {
            expect(DEFAULT_PARAMS).not.toHaveProperty(key);
            expect(mazeDeclared).toHaveProperty(key);
            expect(defaults[key]).toEqual(mazeDeclared[key]);
        }
        // ⛓ HAZ-2 (⚖ Q2, Q4): the old switch and the wall-overlap option are gone from every default.
        for (const key of ['enableHazards', 'hazardWallOverlapAllowed']) {
            expect(defaults, key).not.toHaveProperty(key);
            expect(mazeDeclared, key).not.toHaveProperty(key);
        }
        const { run } = buildRunFromState({
            mode: 'gridGrowth', params: { seed: 9 }, scenario: { items: {}, obstacles: {} },
        });
        expect(run.grow.regionSize).toEqual({ width: DEFAULT_PARAMS.regionWidth, height: DEFAULT_PARAMS.regionHeight });
        expect(run.grow.seed).toBe(9);
    });

    it('drops a quota on an unregistered substrate id, as applyPresetState does', () => {
        const { run } = buildRunFromState({
            mode: 'shuffledSpiral', params: {}, scenario: { items: {}, obstacles: {} },
            substrateQuotas: { maze: 1, 'not-a-registered-substrate': 4 },
        });
        expect(run.config.growthParams.substrateQuotas).toEqual({ maze: 1 });
    });

    it('refuses a bundle with no valid mode, in words', () => {
        expect(() => buildRunFromState({ mode: 'nope' }))
            .toThrow(/the bundle's mode "nope" is not one of gridGrowth, sphereGrowth, shuffledSpiral, topDown/);
    });

    it('⛓ HAZ-2 — no builder hands the engine hazardOpts, and a stale `enableHazards: true` changes no run (⚖ Q2: not read)', () => {
        const SOURCE = Object.freeze({ game_name: 'Probe', regions: { 1: {} } });
        const STATES = [
            { mode: 'shuffledSpiral', params: { seed: 3, startSubstrate: 'maze' }, substrateQuotas: { maze: 2 } },
            { mode: 'sphereGrowth', params: { seed: 2, sphereCount: 2, startSubstrate: 'maze' }, substrateQuotas: { maze: 99 } },
            { mode: 'gridGrowth', params: { seed: 5, gridWidth: 2, maxRegions: 4 }, substrateQuotas: { maze: 3 } },
            { mode: 'topDown', params: { seed: 4 }, substrateMix: { maze: 1 }, substrateMode: 'mix' },
        ];
        for (const st of STATES) {
            const state = { scenario: { items: { victory: 1 }, obstacles: {} }, substrateMix: {}, substrateMode: 'quotas', ...st };
            const stale = { ...state, params: { ...state.params, enableHazards: true, hazardCount: 3, hazardWallOverlapAllowed: true } };
            const plain = JSON.stringify(buildRunFromState(state, { topDownSource: SOURCE }).run);
            expect(plain, st.mode).not.toContain('hazardOpts');
            expect(JSON.stringify(buildRunFromState(stale, { topDownSource: SOURCE }).run), st.mode).toBe(plain);
        }
    });

    it('no registry entry declares libraryObstacles: no builder hands the engine an obstacle library beyond DEFAULT_OBSTACLES, so such a vocabulary has no reader', () => {
        // ⛓ PROCGEN PIPELINE PRESETS C1. bounce and runner used to declare one;
        // nothing read it (P2 measured a declared id dropped silently, trap 1388).
        // A zone substrate's gate defs reach the compiler as the region's own
        // obstacle_defs. A vocabulary that comes back needs its reader first.
        const declaring = substrateRegistry.getAll()
            .filter((e) => Object.prototype.hasOwnProperty.call(e, 'libraryObstacles')).map((e) => e.id);
        expect(declaring).toEqual([]);
    });

    it('the active dict is the state\'s OWN quotas or mix object (the panel mutates it)', () => {
        const state = { substrateQuotas: {}, substrateMix: {} };
        expect(activeSubstrateDict({ ...state, mode: 'sphereGrowth' })).toBe(state.substrateQuotas);
        expect(activeSubstrateDict({ ...state, mode: 'shuffledSpiral' })).toBe(state.substrateQuotas);
        expect(activeSubstrateDict({ ...state, mode: 'gridGrowth', substrateMode: 'quotas' })).toBe(state.substrateQuotas);
        expect(activeSubstrateDict({ ...state, mode: 'gridGrowth', substrateMode: 'mix' })).toBe(state.substrateMix);
        expect(activeSubstrateDict({ ...state, mode: 'topDown' })).toBe(state.substrateMix);
    });
});

describe('what a preset definition names, and its declared generation cost', () => {
    it('names every positive quota and mix key and an explicit start substrate, before any registry filter', () => {
        expect(presetSubstrateIds({
            substrateQuotas: { maze: 2, 'not-registered': 1, text_adventure: 0 },
            substrateMix: { bounce: 1 },
            params: { startSubstrate: 'jta' },
        })).toEqual(['maze', 'not-registered', 'bounce', 'jta']);
        expect(presetSubstrateIds({ params: { startSubstrate: 'auto' } })).toEqual([]);
        expect(presetSubstrateIds({ libraries: [{ source: 'served', file: 'x.json', count: 2 }] })).toEqual([]);
    });

    it('reads generationCost off the registry: absent is light, a declared heavy is heavy', () => {
        const declared = substrateRegistry.getAll()
            .filter((e) => e.generationCost != null).map((e) => [e.id, e.generationCost]);
        expect(declared.length).toBeGreaterThan(0);
        for (const [id, cost] of declared) expect(substrateGenerationCost(id)).toBe(cost);
        const undeclared = substrateRegistry.getAll().find((e) => e.generationCost == null);
        expect(substrateGenerationCost(undeclared.id)).toBe(GENERATION_COST.LIGHT);
        const heavyId = declared.find(([, c]) => c === GENERATION_COST.HEAVY)[0];
        expect(heavySubstrateIds({ substrateQuotas: { [heavyId]: 1, [undeclared.id]: 1 } })).toEqual([heavyId]);
    });

    it('refuses a declared generationCost outside the vocabulary, in words', () => {
        substrateRegistry.register({ id: 'probe-cost', generationCost: 'enormous' });
        try {
            expect(() => substrateGenerationCost('probe-cost'))
                .toThrow("substrate 'probe-cost' declares generationCost \"enormous\", which is not one of light, heavy");
        } finally {
            substrateRegistry.entries.delete('probe-cost');
        }
    });
});
