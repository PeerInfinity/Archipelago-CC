/**
 * buildRulesJson's `loop_costs` block carries NO wall clock.
 *
 * ⛓ PROCGEN PIPELINE PRESETS P0 (⚖ user, 2026-09-16: "Unless you know of a
 * reason to keep generatedAt, I would prefer to remove it."). A loop-mode world
 * used to differ between two compiles in exactly one field,
 * `loop_costs.generatedAt` — so a generated preset could not be held
 * byte-identical across runs. `buildRulesJson` now drops it, the way
 * `scripts/test/presetLoopCosts.mjs` already does for the committed corpus.
 *
 * ⛔ The two compiles are a full simulated SECOND apart (fake system time): two
 * real compiles can land in the same millisecond, and a timestamp that happens
 * to agree would make the identity row pass with the field still written.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';

import { openWaysFor } from '../procgenCore/openWays.js';
import '../mazeRoom/mazeRoomLibrary.js';
import { growMaze, buildRulesJson } from './procgenPipelineEngine.js';

function smallGrid() {
    return growMaze({
        gridDims: { width: 3, height: 3 },
        regionSize: { width: 6, height: 6 },
        itemPool: { key_red: 2 },
        obstaclePool: { door_red: 2 },
        seed: 5,
        regionParams: {},
    });
}

/** Every JSON path at which two plain documents differ. */
function differingPaths(a, b, path = '', out = []) {
    if (JSON.stringify(a) === JSON.stringify(b)) return out;
    if (a && b && typeof a === 'object' && typeof b === 'object'
        && Array.isArray(a) === Array.isArray(b)) {
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
            differingPaths(a[k], b[k], `${path}/${k}`, out);
        }
    } else {
        out.push(path);
    }
    return out;
}

afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock('../shared/procgen/loopCostGenerator.js');
    vi.resetModules();
});

describe('buildRulesJson — loop_costs is deterministic', () => {
    it('a loop-mode world compiled twice, a second apart, is byte-identical', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-16T12:00:00.000Z'));
        const first = smallGrid();
        const a = JSON.parse(JSON.stringify(
            buildRulesJson(first.grid, { startCell: first.startCell, enableLoopMode: true, openWaysFor })));
        vi.setSystemTime(new Date('2026-09-16T12:00:01.000Z'));
        const second = smallGrid();
        const b = JSON.parse(JSON.stringify(
            buildRulesJson(second.grid, { startCell: second.startCell, enableLoopMode: true, openWaysFor })));
        expect(differingPaths(a, b)).toEqual([]);
        expect(a.loop_costs['1'].version).toBe('1.0');
        expect(a.loop_costs['1'].generatedFrom).toBeTruthy();
        expect(a.loop_costs['1']).not.toHaveProperty('generatedAt');
    });

    it('the block and the `priceRegions` hooks are planned along open ways (procgenCore/openWays.js)', async () => {
        vi.resetModules();
        const prepared = [];
        const prepare = ({ preparePlanner }) => { const planner = {}; preparePlanner(planner); prepared.push(typeof planner._findPath); };
        vi.doMock('../shared/procgen/loopCostGenerator.js', async (importOriginal) => {
            const real = await importOriginal();
            return { ...real, generateLoopCosts: (args) => { prepare(args); return real.generateLoopCosts(args); } };
        });
        const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');
        await import('../mazeRoom/mazeRoomLibrary.js');
        const { preloadDefaultContent } = await import('./worldContent.js');
        const { nodePackIo } = await import('../contentPacks/nodePackIo.js');
        await preloadDefaultContent(nodePackIo());
        const engine = await import('./procgenPipelineEngine.js');
        const { grid, startCell } = engine.growMaze({
            gridDims: { width: 3, height: 3 }, regionSize: { width: 6, height: 6 }, itemPool: { key_red: 2 }, obstaclePool: { door_red: 2 },
            seed: 5, regionParams: {},
        });
        const get = substrateRegistry.get.bind(substrateRegistry);
        vi.spyOn(substrateRegistry, 'get').mockImplementation((id) => ({ ...get(id), priceRegions: prepare }));
        const out = engine.buildRulesJson(grid, { startCell, enableLoopMode: true, openWaysFor });
        expect(out.loop_costs['1'].error).toBeUndefined();
        expect(prepared).toEqual(['function', 'function']); // maze's hook, then the block
    });

    it('refuses loop mode without `openWaysFor`: prices planned through locks must not come out unnoticed', () => {
        const { grid, startCell } = smallGrid();
        expect(() => buildRulesJson(grid, { startCell, enableLoopMode: true })).toThrow(/openWaysFor/);
        expect(buildRulesJson(grid, { startCell })).not.toHaveProperty('loop_costs');
    });

    it('the failure marker written when the generator throws carries no generatedAt either', async () => {
        vi.resetModules();
        vi.doMock('../shared/procgen/loopCostGenerator.js', async (importOriginal) => ({
            ...(await importOriginal()),
            generateLoopCosts: () => { throw new Error('probe'); },
        }));
        await import('../mazeRoom/mazeRoomLibrary.js');
        // ⛓ CONTENT SETS C4 — vi.resetModules() gave this test a fresh module graph, so a fresh (empty)
        //   default-pack cache: preload in it, as the vitest setup file did for the file's first graph.
        const { preloadDefaultContent } = await import('./worldContent.js');
        const { nodePackIo } = await import('../contentPacks/nodePackIo.js');
        await preloadDefaultContent(nodePackIo());
        const engine = await import('./procgenPipelineEngine.js');
        const { grid, startCell } = engine.growMaze({
            gridDims: { width: 3, height: 3 },
            regionSize: { width: 6, height: 6 },
            itemPool: { key_red: 2 },
            obstaclePool: { door_red: 2 },
            seed: 5,
            regionParams: {},
        });
        const out = engine.buildRulesJson(grid, { startCell, enableLoopMode: true, openWaysFor });
        expect(out.loop_costs['1'].error).toBe('loopCostGenerator failed: probe');
        expect(out.loop_costs['1'].version).toBe('1.0');
        expect(out.loop_costs['1']).not.toHaveProperty('generatedAt');
    });
});
