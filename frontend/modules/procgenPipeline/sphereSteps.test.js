import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';

// Side-effect: register substrates the steps dispatch through.
import '../mazeRoom/mazeRoomLibrary.js';
import '../bounceDemo/bounceDemoLibrary.js';
import {
    growSpheres, growSpheresBatchedGen, buildRulesJson, compactSphereTree,
    rebuildEnvelopeFromRulesJson, growMaze, topDownFromRulesJson, getRegionExits,
    sphereRebuildRefusal, Grid,
} from './procgenPipelineEngine.js';
import { planSpheres } from './spherePlanner.js';
import { DEFAULT_ITEMS } from '../shared/procgen/library.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { createHash } from 'node:crypto';
import {
    SPHERE_STEPS, runStep, runToStep, nextSphereStep,
    serializeEnvelope, deserializeEnvelope, newEnvelope,
    detectCompleted, resumeEnvelope, resolveSpheresPerBatch,
    appendSphere, truncateSphereWorld, importSphereEnvelope,
    SPHERE_EDIT_BINDING, invalidateSphereFrom, sphereUndoStep, sphereNodeKey,
} from './sphereSteps.js';
import { applyLayoutEdit, pushLayoutEdit, popLayoutEdit } from './layoutEdits.js';
import { recordedRoomSettingsOf } from './openedRooms.js';
import { sortAtlasRegionsIntoSpheres } from './sphereAtlasSorter.js';

const MAPS = JSON.parse(readFileSync(new URL('../../atlas-pools/seedling-atlas-pool.json', import.meta.url), 'utf8'));

/** A made-up kind whose rooms can't be read back: every real one can. */
const UNREADABLE = 'sealed_test_kind';
substrateRegistry.register({ id: UNREADABLE, label: 'Sealed' });

function makeConfig(overrides = {}) {
    return {
        seed: 1,
        regionSize: { width: 8, height: 6 },
        itemLib: DEFAULT_ITEMS,
        regionParams: { physicsProfile: 'dj' },
        maxItemsPerRegion: 2,
        fillerCount: 0,
        revisitRatio: 0.25,
        substrateQuotas: { maze: 6 },
        startSubstrate: 'maze',
        sphereCount: 3,
        victoryItem: 'victory',
        exclusiveSpheres: {},
        startingItems: [],
        pinnedCanonicalItems: [],
        enableLoopMode: false,
        regionXpEffect: 'cost',
        itemPool: { key_red: 1, key_blue: 1, key_green: 1, victory: 1 },
        ...overrides,
    };
}

// The monolithic reference: planSpheres + growSpheres (builds its own tree
// internally, on a fresh seeded rng) + buildRulesJson, with the same config.
function monolithic(config) {
    const plan = planSpheres({
        itemPool: config.itemPool,
        sphereCount: config.sphereCount,
        exclusiveSpheres: config.exclusiveSpheres ?? {},
        ...(config.victoryItem && (config.itemPool[config.victoryItem] ?? 0) > 0
            ? { victoryItem: config.victoryItem } : {}),
        seed: config.seed,
    });
    const { grid, stats, startCell, tree } = growSpheres({
        regionSize: config.regionSize,
        itemLib: config.itemLib,
        seed: config.seed,
        regionParams: config.regionParams ?? {},
        growthParams: {
            spherePlan: plan,
            maxItemsPerRegion: config.maxItemsPerRegion,
            fillerCount: config.fillerCount,
            revisitRatio: config.revisitRatio,
            ...(config.substrateQuotas ? { substrateQuotas: config.substrateQuotas } : {}),
            ...(config.startSubstrate ? { startSubstrate: config.startSubstrate } : {}),
        },
    });
    return buildRulesJson(grid, {
        startCell, seed: config.seed, itemLib: config.itemLib,
        startingItems: [], pinnedCanonicalItems: [],
        enableLoopMode: config.enableLoopMode,
        regionXpEffect: config.regionXpEffect,
        completionConditionItem: config.victoryItem,
        procgenMetadata: {
            driver: 'sphere-growth', stop_reason: stats.stopReason, sphere_plan: plan,
            sphere_tree: compactSphereTree(tree),
            ...recordedRoomSettingsOf(tree.nodes, config),
        },
    });
}

// The standalone batched (sphere-major) reference: same as monolithic but the
// region build interleaves topology + realisation a `spheresPerBatch` batch at
// a time (growSpheresBatchedGen). The step runner unifies on the SAME per-batch
// realiser, so for a given batch size their rules.json must match exactly —
// that's the unify invariant 2.7b enforces.
function monolithicBatched(config, spheresPerBatch) {
    const plan = planSpheres({
        itemPool: config.itemPool,
        sphereCount: config.sphereCount,
        exclusiveSpheres: config.exclusiveSpheres ?? {},
        ...(config.victoryItem && (config.itemPool[config.victoryItem] ?? 0) > 0
            ? { victoryItem: config.victoryItem } : {}),
        seed: config.seed,
    });
    const gen = growSpheresBatchedGen({
        regionSize: config.regionSize,
        itemLib: config.itemLib,
        seed: config.seed,
        regionParams: config.regionParams ?? {},
        growthParams: {
            spherePlan: plan,
            maxItemsPerRegion: config.maxItemsPerRegion,
            fillerCount: config.fillerCount,
            revisitRatio: config.revisitRatio,
            spheresPerBatch,
            ...(config.substrateQuotas ? { substrateQuotas: config.substrateQuotas } : {}),
            ...(config.startSubstrate ? { startSubstrate: config.startSubstrate } : {}),
        },
    });
    let r = gen.next();
    while (!r.done) r = gen.next();
    const { grid, stats, startCell, tree } = r.value;
    return buildRulesJson(grid, {
        startCell, seed: config.seed, itemLib: config.itemLib,
        startingItems: [], pinnedCanonicalItems: [],
        enableLoopMode: config.enableLoopMode,
        regionXpEffect: config.regionXpEffect,
        completionConditionItem: config.victoryItem,
        procgenMetadata: {
            driver: 'sphere-growth', stop_reason: stats.stopReason, sphere_plan: plan,
            sphere_tree: compactSphereTree(tree),
            ...recordedRoomSettingsOf(tree.nodes, config),
        },
    });
}

describe('sphereSteps runner', () => {
    it('SPHERE_STEPS lists the six steps in order', () => {
        expect(SPHERE_STEPS).toEqual(
            ['plan', 'allocate', 'topology', 'items', 'regions', 'compile']);
    });

    it('in-process full run reproduces the monolithic rules.json', async () => {
        const config = makeConfig();
        const env = await runToStep(newEnvelope(config));
        expect(env.compile.oracleErrors).toEqual([]);
        expect(env.compile.rulesJson).toEqual(monolithic(config));
    });

    // Phase 1: the spheresPerBatch knob is threaded + normalised but not yet
    // consumed by a batch loop. The "all spheres" cases must stay the
    // byte-identical default; the batch loop (Phase 2) builds on this seam.
    describe('resolveSpheresPerBatch', () => {
        it('normalises the "all spheres" sentinels to the total', () => {
            for (const v of [null, undefined, 0, -1, 3, 4, 99, 'x', NaN, 2.5]) {
                expect(resolveSpheresPerBatch(v, 3)).toBe(3);
            }
        });
        it('passes through an in-range positive integer', () => {
            expect(resolveSpheresPerBatch(1, 3)).toBe(1);
            expect(resolveSpheresPerBatch(2, 3)).toBe(2);
        });
    });

    it('batched run (spheresPerBatch < total) runs end-to-end and the oracle holds', async () => {
        // sphereCount 4, batch 1 → the regions step takes the batched,
        // sphere-major driver; the compiled world must still realise the plan.
        const config = makeConfig({ sphereCount: 4, spheresPerBatch: 1 });
        const env = await runToStep(newEnvelope(config));
        expect(env.completed).toBe(5);
        expect(env.compile.oracleErrors).toEqual([]);
        // The batched tree is surfaced on the envelope (final cells/region_ids).
        expect(env.grow.stats.stopReason).toBe('plan_complete');
        expect(env.grow.stats.regionsBuilt).toBeGreaterThanOrEqual(4);
    });

    it('embeds a compact sphere_tree (no grid) sufficient to resume wiring', async () => {
        const config = makeConfig();
        const env = await runToStep(newEnvelope(config));
        const meta = env.compile.rulesJson.procgen_metadata['1'];
        const tree = meta.sphere_tree;
        expect(tree).toBeTruthy();
        expect(tree.nodes.length).toBe(env.nodes.length);
        expect(typeof tree.quotaFallbacks).toBe('number');
        expect(tree.substrateCounts).toBeTruthy();
        for (const n of tree.nodes) {
            // Topology fields the resumable wiring context needs…
            expect(typeof n.index).toBe('number');
            expect(typeof n.wave).toBe('number');
            expect(Array.isArray(n.usedSides)).toBe(true); // Set serialised as array
            expect(Array.isArray(n.childGates)).toBe(true);
            expect('parent' in n).toBe(true);
            expect(typeof n.substrate).toBe('string');
            // …the node↔region link (region_id = regionIdForCell(cell))…
            expect(n.cell).toMatchObject({ gx: expect.any(Number), gy: expect.any(Number) });
            expect(typeof n.isTeleporter).toBe('boolean');
            // …but NOT the bulky region payload (rebuilt from rules.json regions).
            expect('region_id' in n).toBe(false);
            expect('items' in n).toBe(false);
            expect('playable_payload' in n).toBe(false);
        }
    });

    it('batched step runner == growSpheresBatchedGen (unify invariant)', async () => {
        // The crux of 2.7b: the step runner and the standalone batched driver
        // share ONE per-batch realiser, so for a given batch size they must
        // produce the same rules.json byte-for-byte (not just the same oracle).
        const pool = {
            key_red: 1, key_blue: 1, key_green: 1, key_yellow: 1,
            key_purple: 1, victory: 1,
        };
        for (const [sphereCount, spheresPerBatch] of [[4, 1], [4, 2], [5, 1], [5, 2]]) {
            const config = makeConfig({
                sphereCount, spheresPerBatch, itemPool: pool, substrateQuotas: { maze: 12 },
            });
            // eslint-disable-next-line no-await-in-loop
            const env = await runToStep(newEnvelope(config));
            expect(env.completed).toBe(5);
            expect(env.compile.oracleErrors).toEqual([]);
            expect(env.compile.rulesJson).toEqual(monolithicBatched(config, spheresPerBatch));
        }
    });

    // 2.10 — per-sphere edit interactions. Editing a step's output in batch < all
    // mode keeps the (now complete) accumulated node set and re-runs forward; the
    // loop must NOT re-wire waves that already exist (the double-wire bug). This
    // mirrors the panel's _invalidateFrom(2)/(3): roll completed back, drop the
    // downstream outputs, reset the batch cursor + grid, keep the edited nodes.
    function invalidateFrom(env, stepIdx) {
        env.completed = stepIdx;
        if (stepIdx < 3) env.tree = null;
        if (stepIdx < 4) { env.grow = null; env.placed = null; env.batchStart = 0; }
        if (stepIdx < 5) env.compile = null;
        return env;
    }

    it('editing topology (batch < all) re-runs forward without double-wiring', async () => {
        const config = makeConfig({ sphereCount: 4, spheresPerBatch: 1 });
        const env = await runToStep(newEnvelope(config));
        expect(env.compile.oracleErrors).toEqual([]);
        const nodeCount = env.nodes.length;

        // Simulate a ②b edit: keep the full (edited) node set, invalidate from
        // topology, re-run. A naive loop would re-enter ②b per batch and append
        // the already-present waves' nodes again.
        invalidateFrom(env, 2);
        await runToStep(env);
        expect(env.completed).toBe(5);
        expect(env.nodes.length).toBe(nodeCount); // no double-wire
        expect(env.compile.oracleErrors).toEqual([]);
    });

    it('editing items (batch < all) re-runs forward and the oracle holds', async () => {
        const config = makeConfig({ sphereCount: 4, spheresPerBatch: 1 });
        const env = await runToStep(newEnvelope(config));
        const nodeCount = env.nodes.length;
        invalidateFrom(env, 3);
        await runToStep(env);
        expect(env.completed).toBe(5);
        expect(env.nodes.length).toBe(nodeCount);
        expect(env.compile.oracleErrors).toEqual([]);
    });

    it('editing a region (batch < all) keeps the grid and recompiles', async () => {
        const config = makeConfig({ sphereCount: 4, spheresPerBatch: 1 });
        const env = await runToStep(newEnvelope(config));
        const grid = env.grow.grid;
        // A ③ edit (invalidate from compile only): the grown grid is KEPT, the
        // cursor stays at total, so re-running goes straight to ④.
        invalidateFrom(env, 4);
        expect(env.grow.grid).toBe(grid); // grid preserved (region edit lives on it)
        await runToStep(env);
        expect(env.completed).toBe(5);
        expect(env.grow.grid).toBe(grid); // ④ didn't rebuild the grid
        expect(env.compile.oracleErrors).toEqual([]);
    });

    it('batched JSON round-trip between EVERY step == in-process batched run', async () => {
        // The cross-process (CLI) path under batch < all: serialise + restore
        // the envelope between every step (incl. the per-batch loop-backs), and
        // the final rules.json must still match the batched driver.
        const config = makeConfig({ sphereCount: 4, spheresPerBatch: 1 });
        let env = newEnvelope(config);
        // Drive the loop manually so we round-trip after each step, including
        // the ②a/②b/②c/③ repeats per batch.
        // eslint-disable-next-line no-constant-condition
        while (true) {
            const step = nextSphereStep(env);
            if (!step) break;
            // eslint-disable-next-line no-await-in-loop
            await runStep(step, env);
            env = deserializeEnvelope(JSON.parse(JSON.stringify(serializeEnvelope(env))));
        }
        expect(env.completed).toBe(5);
        expect(env.compile.oracleErrors).toEqual([]);
        expect(env.compile.rulesJson).toEqual(monolithicBatched(config, 1));
    });

    it('carrying spheresPerBatch on the config is byte-identical (default = all)', async () => {
        // Phase 1: the field is present on env.config but inert — output must
        // match the monolithic reference whether it's absent, null, or = all.
        for (const spheresPerBatch of [undefined, null, 3]) {
            const config = makeConfig({ sphereCount: 3, spheresPerBatch });
            // eslint-disable-next-line no-await-in-loop
            const env = await runToStep(newEnvelope(config));
            expect(env.compile.oracleErrors).toEqual([]);
            expect(env.compile.rulesJson).toEqual(monolithic(config));
        }
    });

    it('a JSON round-trip between EVERY step is byte-identical to in-process', async () => {
        const config = makeConfig();

        // Step-by-step, serialising to JSON and back between each step —
        // the cross-process path the CLI takes.
        let env = newEnvelope(config);
        for (const step of SPHERE_STEPS) {
            // eslint-disable-next-line no-await-in-loop
            await runStep(step, env);
            // round-trip the envelope through real JSON
            env = deserializeEnvelope(JSON.parse(JSON.stringify(serializeEnvelope(env))));
        }
        expect(env.compile.oracleErrors).toEqual([]);
        expect(env.compile.rulesJson).toEqual(monolithic(config));
    });

    it('bounce config: stepped == monolithic', async () => {
        const config = makeConfig({
            substrateQuotas: { bounce: 6 }, startSubstrate: 'bounce',
            sphereCount: 2, maxItemsPerRegion: 4,
        });
        const env = await runToStep(newEnvelope(config));
        expect(env.compile.oracleErrors).toEqual([]);
        expect(env.compile.rulesJson).toEqual(monolithic(config));
    });

    it('serializeEnvelope output is pure JSON at each stage', async () => {
        const config = makeConfig();
        let env = newEnvelope(config);
        for (const step of SPHERE_STEPS) {
            // eslint-disable-next-line no-await-in-loop
            await runStep(step, env);
            const s = serializeEnvelope(env);
            expect(() => JSON.parse(JSON.stringify(s))).not.toThrow();
            // nodes' usedSides must serialise as arrays, not Sets
            if (s.nodes) {
                for (const nd of s.nodes) expect(Array.isArray(nd.usedSides)).toBe(true);
            }
        }
    });

    it('runToStep can stop partway and resume', async () => {
        const config = makeConfig();
        const env = await runToStep(newEnvelope(config), 'topology');
        expect(env.completed).toBe(2);
        expect(env.grow).toBeNull();
        await runToStep(env, 'compile');
        expect(env.completed).toBe(5);
        expect(env.compile.rulesJson).toEqual(monolithic(config));
    });

    it('detectCompleted derives the resume point from data presence', async () => {
        const config = makeConfig();
        const fresh = newEnvelope(config);
        expect(detectCompleted(fresh)).toBe(-1); // nothing run → resume at plan

        // Run one step at a time, round-tripping through JSON, and confirm
        // detection tracks the highest contiguous completed step.
        let env = newEnvelope(config);
        for (let i = 0; i < SPHERE_STEPS.length; i++) {
            // eslint-disable-next-line no-await-in-loop
            await runStep(SPHERE_STEPS[i], env);
            env = deserializeEnvelope(JSON.parse(JSON.stringify(serializeEnvelope(env))));
            expect(detectCompleted(env)).toBe(i);
        }
    });

    it('a gap stops detection (stale downstream data is ignored)', async () => {
        const config = makeConfig();
        const env = await runToStep(newEnvelope(config), 'compile');
        // Hand-edit: drop the topology output but leave items/regions/compile.
        // The first MISSING output (topology) is the resume point; later data
        // is stale.
        const broken = deserializeEnvelope(JSON.parse(JSON.stringify(serializeEnvelope(env))));
        broken.nodes = null;
        broken.substrateCounts = null;
        expect(detectCompleted(broken)).toBe(1); // allocate done, topology missing
    });

    it('resumeEnvelope picks up from the first missing step', async () => {
        const config = makeConfig();
        // Produce an envelope completed only through `items`, simulating a
        // partial CLI run / hand-edited file (no explicit completed needed).
        const partial = await runToStep(newEnvelope(config), 'items');
        const round = deserializeEnvelope(JSON.parse(JSON.stringify(serializeEnvelope(partial))));
        delete round.completed; // resume must not depend on the field
        await resumeEnvelope(round);
        expect(round.completed).toBe(5);
        expect(round.compile.oracleErrors).toEqual([]);
        expect(round.compile.rulesJson).toEqual(monolithic(config));
    });
});

// Phase 4 — appendSphere / truncateSphereWorld (envelope path). Grows a finished
// world one sphere further (or rewinds + regrows) by reusing the per-sphere
// batch machinery. Diverges from a fresh run by design; the oracle must hold.
describe('appendSphere (envelope path)', () => {
    const lastItems = (env) => env.plan.spheres[env.plan.spheres.length - 1].items;

    it('reverts a goal-only final sphere and appends new content + goal', async () => {
        // Default 3-sphere world → final sphere is [victory] only.
        const env = await runToStep(newEnvelope(makeConfig()));
        expect(lastItems(env)).toEqual(['victory']);
        const depth = env.plan.spheres.length;

        await appendSphere(env, { items: ['key_red'] }); // any pooled item works as content
        expect(env.completed).toBe(5);
        expect(env.compile.oracleErrors).toEqual([]);
        // The goal-only sphere was reverted, replaced by [content, victory].
        expect(env.plan.spheres.length).toBe(depth); // reverted → same depth
        expect(lastItems(env)).toContain('victory');
        expect(lastItems(env).length).toBeGreaterThan(1);
    });

    it('relocates the goal out of a multi-item final sphere (depth + 1)', async () => {
        const env = await runToStep(newEnvelope(makeConfig({
            exclusiveSpheres: { 3: ['key_green', 'victory'] },
        })));
        expect(lastItems(env)).toEqual(expect.arrayContaining(['key_green', 'victory']));
        const depth = env.plan.spheres.length;

        await appendSphere(env, { items: ['key_blue'] });
        expect(env.compile.oracleErrors).toEqual([]);
        expect(env.plan.spheres.length).toBe(depth + 1); // genuine new tier
        // The old final keeps its non-goal item; the goal moved to the new final.
        expect(env.plan.spheres[depth - 1].items).toEqual(['key_green']);
        expect(lastItems(env)).toEqual(['key_blue', 'victory']);
    });

    it('truncateToWave rewinds to an earlier sphere, then regrows', async () => {
        const env = await runToStep(newEnvelope(makeConfig({
            sphereCount: 4, itemPool: { a: 1, b: 1, c: 1, victory: 1 },
        })));
        const before = env.plan.spheres.length; // 4
        await appendSphere(env, { items: ['d'], truncateToWave: 2 });
        expect(env.compile.oracleErrors).toEqual([]);
        // Kept 2 waves + the appended one → 3 spheres; goal in the new final.
        expect(env.plan.spheres.length).toBe(3);
        expect(before).toBe(4);
        expect(lastItems(env)).toEqual(['d', 'victory']);
    });

    it('expands the grid on demand when the appended wave overflows', async () => {
        const env = await runToStep(newEnvelope(makeConfig({
            sphereCount: 4, maxItemsPerRegion: 1, revisitRatio: 0,
            exclusiveSpheres: { 4: ['kx', 'victory'] },
            itemPool: { a: 1, b: 1, c: 1, d: 1, kx: 1, victory: 1 },
        })));
        const dims0 = { w: env.grow.grid.width, h: env.grow.grid.height };
        await appendSphere(env, { items: ['n1', 'n2', 'n3', 'n4'] }); // several new regions
        expect(env.compile.oracleErrors).toEqual([]);
        // Grid grew (grow-only resize) to fit the new regions.
        expect(env.grow.grid.width).toBeGreaterThanOrEqual(dims0.w);
        expect(env.grow.grid.height).toBeGreaterThanOrEqual(dims0.h);
        expect(env.grow.grid.width * env.grow.grid.height)
            .toBeGreaterThan(dims0.w * dims0.h);
    });

    it('chains: a second append onto an appended world grows depth', async () => {
        const env = await runToStep(newEnvelope(makeConfig()));
        await appendSphere(env, { items: ['key_red'] });
        const d1 = env.plan.spheres.length;
        await appendSphere(env, { items: ['key_blue'] });
        expect(env.compile.oracleErrors).toEqual([]);
        expect(env.plan.spheres.length).toBe(d1 + 1); // prior final now multi-item → relocate
        expect(lastItems(env)).toEqual(['key_blue', 'victory']);
    });

    it('bounce (zone substrate) appends with the oracle clean', async () => {
        // Bounce gates must respect its one-arrowless-portal-per-level rule, so
        // use boost/arrow items as the gating vocabulary (as a real bounce world
        // would). The appended wave gates on the kept final's Springs.
        const env = await runToStep(newEnvelope(makeConfig({
            substrateQuotas: { bounce: 99 }, startSubstrate: 'bounce',
            sphereCount: 2, maxItemsPerRegion: 4,
            victoryItem: 'Victory',
            exclusiveSpheres: { 2: ['Springs', 'Victory'] },
            itemPool: { 'Right arrow': 1, Springs: 1, Jetpacks: 1, Victory: 1 },
        })));
        await appendSphere(env, { items: ['Jetpacks'] });
        expect(env.compile.oracleErrors).toEqual([]);
        expect(lastItems(env)).toContain('Victory');
    });

    it('throws when the source has no completion item', async () => {
        const env = await runToStep(newEnvelope(makeConfig()));
        env.config = { ...env.config, victoryItem: null };
        await expect(appendSphere(env, { items: ['key_red'] }))
            .rejects.toThrow(/no victory\/completion item/);
    });

    it('rebuilds an envelope from a bare rules.json and recompiles cleanly (maze)', async () => {
        const src = await runToStep(newEnvelope(makeConfig()));
        const rulesJson = src.compile.rulesJson;
        // Reconstruct purely from the compiled rules.json (no saved envelope).
        const env = rebuildEnvelopeFromRulesJson(rulesJson);
        expect(env.completed).toBe(5);
        expect(env.config.victoryItem).toBe('victory');
        expect(env.nodes.length).toBe(src.nodes.length);
        expect(env.config.regionSize).toEqual(makeConfig().regionSize);
        // Recompiling the reconstructed grid preserves the plan (geometry kept
        // via deserializeWorld + extractPathsAndObstacles).
        await runStep('compile', env);
        expect(env.compile.oracleErrors).toEqual([]);
    });

    it('appends a sphere from a bare rules.json (maze)', async () => {
        const src = await runToStep(newEnvelope(makeConfig()));
        const env = rebuildEnvelopeFromRulesJson(src.compile.rulesJson);
        await appendSphere(env, { items: ['key_red'] });
        expect(env.compile.oracleErrors).toEqual([]);
        expect(env.plan.spheres[env.plan.spheres.length - 1].items).toContain('victory');
    });

    // The panel's "Load envelope / rules.json" seam (§2.3): one entry point that
    // accepts either a serialized envelope or a finalized rules.json.
    it('importSphereEnvelope reconstructs from a rules.json and tags the source', async () => {
        const src = await runToStep(newEnvelope(makeConfig()));
        const { env, fromRulesJson } = importSphereEnvelope(src.compile.rulesJson);
        expect(fromRulesJson).toBe(true);
        expect(env.config.regionSize).toEqual(makeConfig().regionSize);
        expect(env.nodes.length).toBe(src.nodes.length);
        // Reconstructed env is append-ready.
        await appendSphere(env, { items: ['key_red'] });
        expect(env.compile.oracleErrors).toEqual([]);
    });

    /**
     * ⛓⛓ P1a — the rules.json branch reads `procgen_metadata[opts.playerId]`:
     * the same world relabelled to slot 2 reconstructs for slot 2, and is NOT
     * a rules.json for slot 1 (its metadata is slot 2's). The relabel is derived
     * — every top-level map keyed by the slot id moves.
     */
    it('⛓⛓ P1a — importSphereEnvelope reads the slot opts.playerId names', async () => {
        const src = await runToStep(newEnvelope(makeConfig()));
        const rj = JSON.parse(JSON.stringify(src.compile.rulesJson));
        for (const [k, v] of Object.entries(rj)) {
            if (v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, '1')) {
                rj[k] = Object.fromEntries(Object.entries(v).map(([p, x]) => [p === '1' ? '2' : p, x]));
            }
        }
        expect(Object.keys(rj.procgen_metadata)).toEqual(['2']);
        const { env, fromRulesJson } = importSphereEnvelope(rj, { playerId: '2' });
        expect(fromRulesJson).toBe(true);
        expect(env.nodes.length).toBe(src.nodes.length);
        expect(env.config.regionSize).toEqual(makeConfig().regionSize);
        expect(importSphereEnvelope(rj).fromRulesJson).toBe(false);
    });

    it('importSphereEnvelope deserializes a serialized envelope unchanged', async () => {
        const src = await runToStep(newEnvelope(makeConfig()));
        const { env, fromRulesJson } = importSphereEnvelope(serializeEnvelope(src));
        expect(fromRulesJson).toBe(false);
        expect(env.config.regionSize).toEqual(makeConfig().regionSize);
        expect(detectCompleted(env)).toBe(5);
    });

    /**
     * ⛓⛓⛓ APWORLD EDITOR HUB slice H5 — **THE REFUSAL AND THE THROW ARE ONE
     * SENTENCE.** The pipeline panel shows a person what it can do with a
     * document handed to it from the APWorld editor, and it must not invent a
     * second predicate for *"is this appendable"*: `sphereRebuildRefusal`
     * answers with the string `rebuildEnvelopeFromRulesJson` would throw.
     * ⛔ These rows compare the two AGAINST EACH OTHER rather than against a
     * typed expectation — a guard that read its own constant could not see
     * either half move.
     */
    it('⛓⛓ sphereRebuildRefusal returns null exactly when the rebuild succeeds', async () => {
        const src = await runToStep(newEnvelope(makeConfig()));
        expect(sphereRebuildRefusal(src.compile.rulesJson)).toBeNull();
        expect(() => rebuildEnvelopeFromRulesJson(src.compile.rulesJson)).not.toThrow();
    });

    it('⛓⛓ and its sentence is VERBATIM the one the rebuild throws — zone '
        + 'substrate, and a document that is not sphere-grown at all', async () => {
        const zone = await runToStep(newEnvelope(makeConfig({
            substrateQuotas: { bounce: 99 }, startSubstrate: 'bounce',
            sphereCount: 2, maxItemsPerRegion: 4, victoryItem: 'Victory',
            exclusiveSpheres: { 2: ['Springs', 'Victory'] },
            itemPool: { 'Right arrow': 1, Springs: 1, Jetpacks: 1, Victory: 1 },
        })));
        zone.compile.rulesJson.procgen_metadata['1'].sphere_tree.nodes[0].substrate = UNREADABLE;
        for (const doc of [zone.compile.rulesJson, { regions: { 1: {} } }, {}]) {
            const said = sphereRebuildRefusal(doc);
            expect(said).toBeTruthy();
            let thrown = null;
            try { rebuildEnvelopeFromRulesJson(doc); } catch (e) { thrown = e.message; }
            expect(thrown).toBe(said);
        }
    });

    it('⛓ names the MISSING SIDECAR by region, not by a count', async () => {
        const src = await runToStep(newEnvelope(makeConfig()));
        const doc = JSON.parse(JSON.stringify(src.compile.rulesJson));
        const [firstRegion] = Object.keys(doc.preset_sidecars['1']);
        delete doc.preset_sidecars['1'][firstRegion];
        expect(sphereRebuildRefusal(doc)).toContain(firstRegion);
        expect(() => rebuildEnvelopeFromRulesJson(doc)).toThrow(firstRegion);
    });

    it('rebuild opens a world of a zone substrate (bounce), and throws for a kind that reads nothing back', async () => {
        const src = await runToStep(newEnvelope(makeConfig({
            substrateQuotas: { bounce: 99 }, startSubstrate: 'bounce',
            sphereCount: 2, maxItemsPerRegion: 4, victoryItem: 'Victory',
            exclusiveSpheres: { 2: ['Springs', 'Victory'] },
            itemPool: { 'Right arrow': 1, Springs: 1, Jetpacks: 1, Victory: 1 },
        })));
        expect(rebuildEnvelopeFromRulesJson(src.compile.rulesJson).nodes).toHaveLength(src.nodes.length);
        src.compile.rulesJson.procgen_metadata['1'].sphere_tree.nodes[0].substrate = UNREADABLE;
        expect(() => rebuildEnvelopeFromRulesJson(src.compile.rulesJson))
            .toThrow('This world has Sealed rooms, and those can\'t be read back from a finished file yet, so it can\'t be opened here.');
    });

    // §3: a non-procgen world enriched via top-down + a sphere log loads in
    // sphere-growth mode. Driver 'top-down-sphere' keeps SOURCE region names,
    // so rebuild joins sidecars by node.region_id (not regionIdForCell).
    it('importSphereEnvelope loads a top-down-sphere rules.json (region_id join)', () => {
        // A grid-growth world stands in for a real exported world: it has a
        // rules.json + an embedded sphere_log keyed by its own region names.
        const { grid: ggGrid, startCell: ggStart } = growMaze({
            gridDims: { width: 3, height: 3 },
            regionSize: { width: 6, height: 6 },
            itemPool: { key_red: 2 },
            obstaclePool: { door_red: 2 },
            seed: 7,
            growthParams: { branchProbability: 0.5, assumeBidirectional: true },
        });
        const source = buildRulesJson(ggGrid, { startCell: ggStart });
        const sphereLog = source.sphere_log;

        const { grid, startCell, sphereTree, spherePlan } = topDownFromRulesJson(source, {
            gridDims: { width: 6, height: 6 }, seed: 1, sphereLog,
        });
        const rulesJson = buildRulesJson(grid, {
            startCell,
            procgenMetadata: {
                driver: 'top-down-sphere',
                sphere_tree: sphereTree,
                sphere_plan: spherePlan,
            },
        });

        const { env, fromRulesJson } = importSphereEnvelope(rulesJson);
        expect(fromRulesJson).toBe(true);
        expect(env.completed).toBe(5);
        expect(env.nodes.length).toBe(sphereTree.nodes.length);
        // Region names (not cell ids) survived the round-trip.
        expect(env.nodes[0].region_id).toBe(sphereTree.nodes[0].region_id);
    });

    it('truncateSphereWorld drops the later-wave node suffix + their regions', async () => {
        const env = await runToStep(newEnvelope(makeConfig({ sphereCount: 4,
            itemPool: { a: 1, b: 1, c: 1, victory: 1 } })));
        const before = env.nodes.length;
        const keptRegions = env.nodes.filter((n) => n.wave < 2).length;
        truncateSphereWorld(env, 2);
        expect(env.nodes.length).toBe(keptRegions);
        expect(env.nodes.length).toBeLessThan(before);
        // Every surviving node is within the kept waves and its region remains.
        for (const n of env.nodes) {
            expect(n.wave).toBeLessThan(2);
            if (n.cell) expect(env.grow.grid.hasRegion(n.cell)).toBe(true);
        }
    });

    // PIPELINE RELAYOUT R1: the teleporter table is keyed by EXIT, so dropping a
    // later-wave teleporter child deletes the parent exit that led to IT — a
    // same-side sibling in a kept wave keeps its mapping (the old hand-built
    // `cell:side` key deleted both).
    it('truncateSphereWorld deletes a dropped teleporter child and keeps its same-side sibling', () => {
        const grid = new Grid({ width: 5, height: 3 });
        const fwd = (id, target) => [id, { exit_id: id, side: 'E', targetRegion: target, isTeleporter: true }];
        grid.placeRegion({ gx: 0, gy: 0 }, {
            region_id: 'Root', exits: new Map([fwd('toKept', 'Kept'), fwd('toDropped', 'Dropped')]),
            exits_placed: [{ exit_id: 'toKept', side: 'E' }, { exit_id: 'toDropped', side: 'E' }],
        });
        grid.placeRegion({ gx: 4, gy: 0 }, { region_id: 'Kept', exits: new Map() });
        grid.placeRegion({ gx: 4, gy: 2 }, { region_id: 'Dropped', exits: new Map() });
        grid.setTeleporter({ gx: 0, gy: 0 }, 'toKept', { gx: 4, gy: 0 });
        grid.setTeleporter({ gx: 0, gy: 0 }, 'toDropped', { gx: 4, gy: 2 });
        const env = {
            nodes: [
                { index: 0, wave: 0, parent: null, cell: { gx: 0, gy: 0 }, region_id: 'Root' },
                { index: 1, wave: 0, parent: 0, side: 'E', isTeleporter: true, cell: { gx: 4, gy: 0 }, region_id: 'Kept' },
                { index: 2, wave: 1, parent: 0, side: 'E', isTeleporter: true, cell: { gx: 4, gy: 2 }, region_id: 'Dropped' },
            ],
            grow: { grid },
        };
        truncateSphereWorld(env, 1);
        expect(grid.getTeleporter({ gx: 0, gy: 0 }, 'toDropped')).toBeNull();
        expect(grid.getTeleporter({ gx: 0, gy: 0 }, 'toKept')).toEqual({ gx: 4, gy: 0 });
        expect(grid.teleporters.size).toBe(1);
    });

    // PIPELINE RELAYOUT C1: a dropped teleporter child whose PARENT is dropped
    // too — the parent has already left the grid when the child is reached, so
    // its exit toward the child could not be read and the entry outlived both.
    // The world is the measured harm case (maze, seed 2, six spheres, keep 1):
    // the stale `6,5:exit → 0,0` stole the regrown region_6_5's forward exit.
    it('truncateSphereWorld drops a dropped parent\'s teleporter entries, so a regrow keeps its exits', async () => {
        const env = await runToStep(newEnvelope(makeConfig({
            seed: 2, sphereCount: 6, maxItemsPerRegion: 1, fillerCount: 12,
            substrateQuotas: { maze: 80 },
            itemPool: { key_red: 3, key_blue: 3, key_green: 3, key_yellow: 3, victory: 1 },
        })));
        const cut = env.nodes.findIndex((n) => n.wave >= 1);
        // Premise: the fixture holds the case — a dropped teleporter child of a dropped parent.
        expect(env.nodes.some((n, i) => i >= cut && n.isTeleporter && n.parent >= cut)).toBe(true);
        truncateSphereWorld(env, 1);
        const grid = env.grow.grid;
        const orphaned = [...grid.teleporters]
            .filter(([k, to]) => !grid.cells.has(k.split(':')[0]) || !grid.cells.has(to));
        expect(orphaned).toEqual([]);
        await appendSphere(env, { items: ['key_red'], truncateToWave: 1 });
        const region = env.grow.grid.getRegion({ gx: 6, gy: 5 });
        expect(region?.region_id).toBe('region_6_5');
        const exit = getRegionExits(region).get('exit');
        expect(exit && { side: exit.side, target: exit.targetRegion })
            .toEqual({ side: 'E', target: 'region_7_5' });
    });
});

// An append works on a copy: the world is replaced only by one that came out right (⚖ the maintainer 2026-12-23).
describe('appendSphere keeps the world when the grown one would be wrong', () => {
    const WRONG = 'The grown world would have come out wrong.';
    const MOVED = "Rooms or exits were moved by hand, and the new sphere doesn't fit with that.";
    const file = (env) => JSON.parse(JSON.stringify(env.compile.rulesJson));
    const stateOf = (env) => JSON.stringify([serializeEnvelope(env), env.compile]);
    const cellsOf = (env) => Object.fromEntries(env.grow.grid.allRegions().map((r) => [r.region_id, r.cell]));
    const append = (env) => appendSphere(env, { items: ['key_red'] });
    const loaded = async (rulesJson) => {
        const env = rebuildEnvelopeFromRulesJson(rulesJson);
        await runStep('compile', env);
        return env;
    };
    const emptyCell = (grid) => Array.from({ length: grid.width * grid.height },
        (_, i) => ({ gx: grid.minX + (i % grid.width), gy: grid.minY + Math.floor(i / grid.width) })).find((c) => !grid.hasRegion(c));
    /** A world with one recorded edit; `edit` gets the rooms' cells and the first empty one. */
    const edited = async (overrides, edit) => {
        const env = await runToStep(newEnvelope(makeConfig(overrides)));
        const e = edit(env.nodes.map((n) => n.cell), emptyCell(env.grow.grid), env);
        expect(pushLayoutEdit(env, e, SPHERE_EDIT_BINDING).ok).toBe(true);
        invalidateSphereFrom(env, 'compile');
        return runToStep(env);
    };
    const refused = async (env, why, cause) => {
        const before = stateOf(env);
        const error = await append(env).then(() => null, (e) => e);
        expect(error?.message).toBe(why);
        if (cause) expect(error.cause.message).toMatch(cause);
        expect(stateOf(env)).toBe(before);
    };

    it('stopped at any step of its progress: nothing changed, the error keeps its own text, and the next append gives the same world', async () => {
        const run = async (stopAt) => {
            const env = await runToStep(newEnvelope(makeConfig({ fillerCount: 2 })));
            const before = stateOf(env);
            let steps = 0;
            const onProgress = () => { steps += 1; if (steps === stopAt) throw new Error('stopped here'); };
            const result = await appendSphere(env, { items: ['key_red'] }, { onProgress }).then(() => 'done', (e) => e.message);
            if (result !== 'done') {
                expect(stateOf(env)).toBe(before);
                await append(env);
            }
            return { result, steps, world: stateOf(env) };
        };
        const whole = await run(0);
        expect(whole.result).toBe('done');
        expect(whole.steps).toBeGreaterThan(2);
        for (let at = 1; at <= whole.steps; at += 1) {
            // eslint-disable-next-line no-await-in-loop
            const { result, world } = await run(at);
            expect(result).toBe('stopped here');
            expect(world).toBe(whole.world);
        }
    });

    it('a loaded world whose grid isn\'t square can be appended to', async () => {
        let shapes = 0;
        for (const seed of [3, 11, 13]) {
            let env = await runToStep(newEnvelope(makeConfig({ seed, fillerCount: 8 })));
            for (let k = 0; k < 3; k += 1) {
                env = rebuildEnvelopeFromRulesJson(file(env)); // eslint-disable-line no-await-in-loop
                const { width, height } = env.grow.grid;
                await append(env); // eslint-disable-line no-await-in-loop
                const now = env.grow.grid;
                expect(now.width >= width && now.height >= height).toBe(true);
                if (width !== height && (now.width > width || now.height > height)) shapes += 1;
            }
        }
        expect(shapes).toBeGreaterThan(0);
    });

    it('open, two rooms swapped or one moved by hand: they stay where they were put, and the edit stays on record', async () => {
        for (const [overrides, edit] of [
            [{ fillerCount: 3 }, (cells) => ({ op: 'swap-regions', a: cells[0], b: cells[1] })],
            [{ fillerCount: 3 }, (cells, empty) => ({ op: 'move-region', from: cells[3], to: empty })],
        ]) {
            const env = await edited(overrides, edit); // eslint-disable-line no-await-in-loop
            const [was, edits] = [cellsOf(env), structuredClone(env.edits)];
            await append(env); // eslint-disable-line no-await-in-loop
            const now = cellsOf(env);
            const kept = Object.keys(now).filter((id) => was[id]);
            expect(kept.length).toBeGreaterThan(1);
            for (const id of kept) expect(now[id]).toEqual(was[id]);
            expect(env.edits).toEqual(edits);
            expect(env.compile.rulesJson.procgen_metadata['1'].edits).toEqual(edits);
        }
    });

    it('open, a re-rolled room that is built again for the new sphere is still the re-rolled one', async () => {
        const env = await edited({
            substrateQuotas: { bounce: 99 }, startSubstrate: 'bounce', sphereCount: 2, maxItemsPerRegion: 4, victoryItem: 'Victory',
            exclusiveSpheres: { 2: ['Springs', 'Victory'] }, itemPool: { 'Right arrow': 1, Springs: 1, Jetpacks: 1, Victory: 1 },
        }, () => ({ op: 're-roll', region_id: '#0', n: 1 }));
        const room = () => env.grow.grid.getRegion(env.nodes[0].cell);
        const exits = () => getRegionExits(room()).size;
        const before = exits();
        await appendSphere(env, { items: ['Jetpacks'] });
        expect(exits()).toBeGreaterThan(before); // built again
        const now = JSON.stringify(room().playable_payload);
        applyLayoutEdit(env, env.edits[0], SPHERE_EDIT_BINDING);
        expect(JSON.stringify(room().playable_payload)).toBe(now);
    });

    it('open, the goal\'s own room moved or swapped by hand: it is dropped and made anew, wherever; the kept rooms stay in place', async () => {
        for (const edit of [
            (cells, empty) => ({ op: 'move-region', from: cells[4], to: empty }),
            (cells) => ({ op: 'swap-regions', a: cells[4], b: cells[5] }),
        ]) {
            const env = await edited({ fillerCount: 3, seed: 3 }, edit); // eslint-disable-line no-await-in-loop
            const [was, dropped] = [cellsOf(env), env.nodes.filter((n) => n.wave === 2).map((n) => n.region_id)];
            await append(env); // eslint-disable-line no-await-in-loop
            const now = cellsOf(env);
            // Premise: a dropped room's name is back, in another cell.
            expect(dropped.some((id) => now[id] && JSON.stringify(now[id]) !== JSON.stringify(was[id]))).toBe(true);
            for (const id of Object.keys(was)) if (!dropped.includes(id)) expect(now[id]).toEqual(was[id]);
        }
    });

    describe('with rooms of a real map', () => {
        const mapWorld = async () => {
            const items = { key_red: 1, key_green: 1, key_blue: 1, key_yellow: 1, victory: 1 };
            const env = newEnvelope(makeConfig({
                itemPool: items, fillerCount: 3, substrateQuotas: { maze: 6, 'atlas:seedling': MAPS.entries.length },
                substrateConfig: { seedling: { atlasDoc: MAPS } },
            }));
            await runStep('plan', env);
            const { spheres } = planSpheres({ itemPool: items, sphereCount: 3, victoryItem: 'victory', seed: 1 });
            env.config.atlasAssignments = sortAtlasRegionsIntoSpheres({ seed: 1, spheres }, MAPS, { quota: MAPS.entries.length }).assignments;
            env.draft.spheres = [[], ...spheres.map((x) => x.items)];
            await runToStep(env);
            env.config.atlasAssignments = [];
            return env;
        };
        const keptOf = (nodes, env) => nodes.filter((n) => n.wave < env.plan.spheres.length - 1).map((n) => n.region_id);

        it('Append with no items, twice: a dropped one may be placed again in another cell', async () => {
            const env = await mapWorld();
            for (let press = 0; press < 2; press += 1) {
                const [was, before] = [cellsOf(env), env.nodes];
                await appendSphere(env, { items: [] }); // eslint-disable-line no-await-in-loop
                const now = cellsOf(env);
                const kept = keptOf(before, env);
                expect(kept.length).toBeGreaterThan(5);
                for (const id of kept) expect(now[id]).toEqual(was[id]);
                // Premise: the case is there.
                expect(Object.keys(now).some((id) => was[id] && !kept.includes(id) && JSON.stringify(now[id]) !== JSON.stringify(was[id]))).toBe(true);
            }
        });

        it('a kept one swapped by hand with another kept room: both stay where they were put, or the append is refused', async () => {
            const { nodes } = await mapWorld();
            const kept = nodes.filter((n) => n.wave < 2);
            const isMap = (n) => n.substrate === 'atlas:seedling';
            let done = 0;
            for (const node of kept.filter(isMap)) {
                const env = await mapWorld(); // eslint-disable-line no-await-in-loop
                const other = kept.findLast((n) => !isMap(n) && n.parent != null);
                expect(pushLayoutEdit(env, { op: 'swap-regions', a: node.cell, b: other.cell }, SPHERE_EDIT_BINDING).ok).toBe(true);
                invalidateSphereFrom(env, 'compile');
                await runToStep(env); // eslint-disable-line no-await-in-loop
                const [was, before, state] = [cellsOf(env), env.nodes, stateOf(env)];
                expect(was[node.region_id]).toEqual(other.cell);
                // eslint-disable-next-line no-await-in-loop
                const error = await appendSphere(env, { items: [] }).then(() => null, (e) => e);
                if (error) expect(stateOf(env)).toBe(state);
                else {
                    done += 1;
                    const now = cellsOf(env);
                    for (const id of keptOf(before, env)) expect(now[id]).toEqual(was[id]);
                }
            }
            expect(done).toBeGreaterThan(0);
        });
    });

    it('a kept room that is gone, stands in another cell or stands there twice: refused, though the plan is met', async () => {
        let last = 0;
        await appendSphere(await runToStep(newEnvelope(makeConfig({ seed: 2, fillerCount: 3 }))), { items: ['key_red'] }, { onProgress: () => { last += 1; } });
        for (const [change, wrong] of [
            [() => {}, false],
            [(grid, cell) => grid.removeRegion(cell), true],
            [(grid, cell, env) => {
                const moved = applyLayoutEdit({ ...env, grow: { grid }, nodes: [] }, { op: 'move-region', from: cell, to: emptyCell(grid) }, SPHERE_EDIT_BINDING);
                expect(moved.ok).toBe(true);
            }, true],
            [(grid, cell) => { const to = emptyCell(grid); grid.placeRegion(to, { ...grid.getRegion(cell), cell: to }); }, true],
        ]) {
            const env = await runToStep(newEnvelope(makeConfig({ seed: 2, fillerCount: 3 }))); // eslint-disable-line no-await-in-loop
            // A kept room without a child and without a plan item: nothing but its own place tells that it is wrong.
            const planned = new Set(env.plan.spheres.flatMap((x) => x.items));
            const node = env.nodes.find((n) => n.wave < 2 && !env.nodes.some((c) => c.parent === n.index)
                && !env.grow.grid.getRegion(n.cell).extracted_rules.locations.some((l) => planned.has(l.item)));
            const before = stateOf(env);
            // The copy's own map, changed after the new sphere is placed and before the check.
            const seen = vi.spyOn(Grid.prototype, 'allRegions');
            let steps = 0;
            const onProgress = () => {
                steps += 1;
                if (steps === last) change(seen.mock.contexts.find((g) => g !== env.grow.grid), node.cell, env);
            };
            // eslint-disable-next-line no-await-in-loop
            const error = await appendSphere(env, { items: ['key_red'] }, { onProgress }).then(() => null, (e) => e);
            seen.mockRestore();
            expect(steps).toBe(last);
            expect(error?.message).toBe(wrong ? WRONG : undefined);
            if (wrong) expect(stateOf(env)).toBe(before);
            // Premise: the new sphere isn't built onto that room, or the plan would tell too.
            else expect(env.nodes.some((c) => c.parent === node.index)).toBe(false);
        }
    });

    it('loaded, rooms moved or swapped by hand: refused when the append stops, and when a room could no longer be entered', async () => {
        const swap = (a, b) => (cells) => ({ op: 'swap-regions', a: cells[a], b: cells[b] });
        const move = (a) => (cells, empty) => ({ op: 'move-region', from: cells[a], to: empty });
        for (const [overrides, edit, cause] of [
            [{ seed: 2 }, swap(1, 2)], [{ seed: 2 }, move(1)],
            [{ fillerCount: 3 }, swap(1, 2), WRONG], [{ fillerCount: 3 }, move(3), WRONG],
        // eslint-disable-next-line no-await-in-loop
        ]) await refused(await loaded(file(await edited(overrides, edit))), MOVED, cause);
    });
});

// --- recorded layout edits (B-d) ---------------------------------------
//
// The envelope gains `edits[]`: the composite-grid layout editor's four
// mutators and the two scalar per-region gestures, RECORDED so that a
// hand-edited world is `config + seed + edits` — replayed by the runner,
// undone by popping, and carried by the codec. The rows below pin the three
// claims that make that true: the replay lands at the right step, it consumes
// no rng, and undo is byte-exact.
describe('sphereSteps — recorded layout edits', () => {
    // A small BOUNCE world: the re-roll and exit-side ops are zone-only (a maze
    // region's exit tile positions feed adjacency stitching, so the engine
    // refuses to re-roll one). One gated arrow keeps every region buildable.
    const bounceConfig = () => makeConfig({
        substrateQuotas: { bounce: 99 },
        startSubstrate: 'bounce',
        regionParams: { fallBehavior: 'current', physicsProfile: 'dj' },
        itemPool: { 'Left arrow': 1, Victory: 1 },
        sphereCount: 2,
        victoryItem: 'Victory',
        exclusiveSpheres: { 1: ['Left arrow'] },
        maxItemsPerRegion: 2,
        fillerCount: 1,
    });

    const gridSha = (grid) => createHash('sha256').update(JSON.stringify(
        grid.allRegions()
            .map((r) => [r.region_id, r.cell.gx, r.cell.gy,
                JSON.stringify(r.extracted_rules), JSON.stringify(r.exits_placed)])
            .sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    )).digest('hex');

    async function grownEnv(config = bounceConfig()) {
        const env = newEnvelope(config);
        await runToStep(env, 'regions');
        return env;
    }

    // An empty cell the layout editor could move a region into.
    function emptyCell(grid) {
        for (let gy = 0; gy < grid.height; gy += 1) {
            for (let gx = 0; gx < grid.width; gx += 1) {
                if (!grid.hasRegion({ gx, gy })) return { gx, gy };
            }
        }
        return null;
    }

    it('an unedited envelope is untouched by the replay (byte-identity)', async () => {
        const config = makeConfig();
        const bare = newEnvelope(config);
        await runToStep(bare, 'compile');
        const withEmpty = newEnvelope(config);
        withEmpty.edits = [];
        await runToStep(withEmpty, 'compile');
        expect(JSON.stringify(withEmpty.compile.rulesJson))
            .toBe(JSON.stringify(bare.compile.rulesJson));
        expect(JSON.stringify(bare.compile.rulesJson)).toBe(JSON.stringify(monolithic(config)));
    });

    it('a recorded move REPLAYS from config + seed + edits alone', async () => {
        const config = bounceConfig();
        const live = await grownEnv(config);
        const mover = live.grow.grid.allRegions()[1];
        const to = emptyCell(live.grow.grid);
        const edit = { op: 'move-region', from: { ...mover.cell }, to };
        expect(pushLayoutEdit(live, edit, SPHERE_EDIT_BINDING).ok).toBe(true);
        await runToStep(live, 'compile');

        // A FRESH envelope carrying only the recording reproduces it exactly.
        const replayed = newEnvelope(config);
        replayed.edits = [edit];
        await runToStep(replayed, 'compile');
        expect(gridSha(replayed.grow.grid)).toBe(gridSha(live.grow.grid));
        expect(JSON.stringify(replayed.compile.rulesJson))
            .toBe(JSON.stringify(live.compile.rulesJson));

        // …and it is genuinely a different world from the unedited one.
        const clean = newEnvelope(config);
        await runToStep(clean, 'compile');
        expect(gridSha(replayed.grow.grid)).not.toBe(gridSha(clean.grow.grid));
    });

    it('the replay consumes NO rng: the post-③ rng snapshot is unmoved', async () => {
        const config = bounceConfig();
        const clean = await grownEnv(config);
        const edited = await grownEnv(config);
        const mover = edited.grow.grid.allRegions()[1];
        pushLayoutEdit(edited, {
            op: 'move-region', from: { ...mover.cell }, to: emptyCell(edited.grow.grid),
        }, SPHERE_EDIT_BINDING);
        expect(edited.rng.s).toBe(clean.rng.s);
        expect(edited.regionsRng.s).toBe(clean.regionsRng.s);

        // Same claim on the REPLAY path (a fresh run that applies the recording).
        const replayed = newEnvelope(config);
        replayed.edits = [...edited.edits];
        await runToStep(replayed, 'regions');
        expect(replayed.rng.s).toBe(clean.rng.s);
    });

    it('N edits → undo ×N → the never-edited grid, byte for byte', async () => {
        const config = bounceConfig();
        const clean = newEnvelope(config);
        await runToStep(clean, 'compile');
        const cleanSha = gridSha(clean.grow.grid);

        const env = await grownEnv(config);
        // Each gesture reads the CURRENT grid, exactly as a second click would.
        const secondId = env.grow.grid.allRegions()[1].region_id;
        const liveCell = (id) => ({
            ...env.grow.grid.allRegions().find((r) => r.region_id === id).cell,
        });
        pushLayoutEdit(env, {
            op: 'move-region', from: liveCell(secondId), to: emptyCell(env.grow.grid),
        }, SPHERE_EDIT_BINDING);
        const thirdId = env.grow.grid.allRegions()
            .find((r) => r.region_id !== secondId
                && r.region_id !== env.grow.grid.getRegion(env.grow.startCell).region_id)
            .region_id;
        pushLayoutEdit(env, {
            op: 'swap-regions', a: liveCell(thirdId), b: liveCell(secondId),
        }, SPHERE_EDIT_BINDING);
        await runToStep(env, 'compile');
        expect(env.edits).toHaveLength(2);
        expect(gridSha(env.grow.grid)).not.toBe(cleanSha);
        expect(JSON.stringify(env.compile.rulesJson))
            .not.toBe(JSON.stringify(clean.compile.rulesJson));

        for (let i = 0; i < 2; i += 1) {
            const popped = popLayoutEdit(env, SPHERE_EDIT_BINDING);
            invalidateSphereFrom(env, sphereUndoStep(popped.edit));
            // eslint-disable-next-line no-await-in-loop
            await resumeEnvelope(env, 'compile');
        }
        expect(env.edits).toHaveLength(0);
        expect(gridSha(env.grow.grid)).toBe(cleanSha);
        // Not just the grid: the whole compiled world comes back.
        expect(JSON.stringify(env.compile.rulesJson))
            .toBe(JSON.stringify(clean.compile.rulesJson));
        // `completed` must land back at the end of the pipeline — an undo that
        // re-ran from step 0 would reproduce the grid and still leave this wrong.
        expect(env.completed).toBe(SPHERE_STEPS.length - 1);
    });

    it('undo re-runs from the edit s OWN step, not from step 0', async () => {
        const env = await grownEnv();
        const mover = env.grow.grid.allRegions()[1];
        pushLayoutEdit(env, {
            op: 'move-region', from: { ...mover.cell }, to: emptyCell(env.grow.grid),
        }, SPHERE_EDIT_BINDING);
        const popped = popLayoutEdit(env, SPHERE_EDIT_BINDING);
        expect(sphereUndoStep(popped.edit)).toBe('regions');
        invalidateSphereFrom(env, 'regions');
        // ①②a②b②c survive; only ③④ are gone.
        expect(env.draft).toBeTruthy();
        expect(env.tree).toBeTruthy();
        expect(env.grow).toBeNull();
        expect(env.completed).toBe(SPHERE_STEPS.indexOf('regions') - 1);
    });

    it('set-substrate replays at ②c and undoes from ②b (the node it wrote is ②b s)', async () => {
        const config = bounceConfig();
        const env = newEnvelope(config);
        await runToStep(env, 'items');
        const target = env.nodes[1];
        const original = target.substrate;
        const edit = { op: 'set-substrate', region_id: sphereNodeKey(target), substrate: 'maze' };
        expect(pushLayoutEdit(env, edit, SPHERE_EDIT_BINDING).ok).toBe(true);
        expect(env.nodes[1].substrate).toBe('maze');
        await runToStep(env, 'compile');
        expect(env.grow.grid.allRegions().some((r) => r.substrate === 'maze')).toBe(true);

        // A fresh envelope carrying only the recording lands in the same place —
        // the replay fires after ②c, before ③ realises anything.
        const replayed = newEnvelope(config);
        replayed.edits = [edit];
        await runToStep(replayed, 'compile');
        expect(gridSha(replayed.grow.grid)).toBe(gridSha(env.grow.grid));

        // Undo rewinds to ②b, which is what re-derives the node's substrate.
        expect(sphereUndoStep(edit)).toBe('topology');
        popLayoutEdit(env, SPHERE_EDIT_BINDING);
        invalidateSphereFrom(env, 'topology');
        await resumeEnvelope(env, 'compile');
        expect(env.nodes[1].substrate).toBe(original);
    });

    // The measured defect the recording fixes: node.cell fed
    // buildNodeRealiserSpecs and compactSphereTree, and NOTHING updated it on a
    // layout move. A re-roll after a swap replaced the region that had moved
    // INTO the stale cell — duplicating one region_id and losing another,
    // silently.
    it('a layout move RESYNCS the tree node cells (and the start cell)', async () => {
        const env = await grownEnv();
        const grid = env.grow.grid;
        const [first, second] = grid.allRegions();
        pushLayoutEdit(env, {
            op: 'swap-regions', a: { ...first.cell }, b: { ...second.cell },
        }, SPHERE_EDIT_BINDING);
        for (const node of env.nodes) {
            if (!node.region_id) continue;
            const live = grid.allRegions().find((r) => r.region_id === node.region_id);
            expect([node.region_id, node.cell]).toEqual([node.region_id, {
                gx: live.cell.gx, gy: live.cell.gy,
            }]);
        }
        const root = env.nodes.find((n) => n.parent == null);
        expect(env.grow.startCell).toEqual({ gx: root.cell.gx, gy: root.cell.gy });

        // …so a re-roll AFTER the swap still targets its own region.
        const rerolled = grid.allRegions().find((r) => r.region_id === first.region_id);
        const node = env.nodes.find((n) => n.region_id === first.region_id);
        const before = grid.allRegions().length;
        const r = pushLayoutEdit(env, {
            op: 're-roll', region_id: sphereNodeKey(node), n: 1,
        }, SPHERE_EDIT_BINDING);
        expect(r.ok).toBe(true);
        expect(grid.allRegions()).toHaveLength(before);
        expect(grid.allRegions().filter((x) => x.region_id === first.region_id)).toHaveLength(1);
        expect(grid.getRegion(rerolled.cell).region_id).toBe(first.region_id);
    });

    // The second half of the resync, measured the same way: `node.side` is the
    // side of the PARENT's exit that leads to this node, and an exit-side edit
    // moved the grid's exit while leaving the tree's `side` behind. A later
    // re-roll then rebuilt the region at the TREE's sides and silently REVERTED
    // the edit (invisible while the pair is adjacent; after a swap they are
    // teleporter-linked and keyed by SIDE, so the forward link dies and the
    // oracle reports "sphere count mismatch").
    it('an exit-side edit RESYNCS the tree node sides', async () => {
        const env = await grownEnv();
        const grid = env.grow.grid;
        const exitsOf = (cell) => [...getRegionExits(grid.getRegion(cell)).values()];
        // Any parent that still has a free side: move its forward exit there.
        let target = null;
        for (const child of env.nodes) {
            if (child.parent == null || !child.region_id) continue;
            const parentCell = env.nodes[child.parent]?.cell;
            if (!parentCell || !grid.getRegion(parentCell)) continue;
            const list = exitsOf(parentCell);
            const fwd = list.find((e) => !e.isBackExit && e.targetRegion === child.region_id);
            const used = new Set(list.map((e) => e.side));
            const free = ['N', 'S', 'E', 'W'].find((x) => !used.has(x));
            if (fwd && free) { target = { child, parentCell, fwd, free }; break; }
        }
        expect(target, 'need a parent with a forward exit and a free side').toBeTruthy();
        const { child, parentCell, fwd, free } = target;
        expect(child.side).not.toBe(free); // the row is not vacuous

        const r = pushLayoutEdit(env, {
            op: 'move-exit-side', cell: { ...parentCell }, exitId: fwd.exit_id, side: free,
        }, SPHERE_EDIT_BINDING);
        expect(r.ok).toBe(true);
        expect(child.side).toBe(free);
        // …and the tree can still resolve the parent exit it names, which is the
        // lookup buildNodeRealiserSpecs throws on when it misses.
        expect(grid.getRegion(child.cell)).toBeTruthy();
        expect(grid.getRegion(env.nodes[child.parent].cell).exits_placed
            .some((e) => e.side === child.side)).toBe(true);
    });

    // ⛓ PIPELINE RELAYOUT R2 — measured on `check-region-step-editing.mjs` phase K
    // (red at `62d359ec1a`, green before R1): an exit-side edit that turns a
    // parent → child link into a TELEPORTER, then a re-roll of that parent. The
    // re-realised region mints NEW exit ids, and `Grid.teleporters` is keyed by
    // exit (R1), so the entry kept under the replaced id pointed nowhere, the
    // child's link was walled off, and the oracle reported "sphere count
    // mismatch". The re-roll now re-derives each child's teleporter by the law.
    it('a re-roll after an exit-side edit keeps the parent\'s teleporter to its child (oracle clean)', async () => {
        const env = await grownEnv();
        const grid = env.grow.grid;
        const exitsOf = (cell) => [...getRegionExits(grid.getRegion(cell)).values()];
        let target = null;
        for (const child of env.nodes) {
            if (child.parent == null || !child.region_id) continue;
            const parent = env.nodes[child.parent];
            if (!parent?.cell || !grid.getRegion(parent.cell)) continue;
            const list = exitsOf(parent.cell);
            const fwd = list.find((e) => !e.isBackExit && e.targetRegion === child.region_id);
            const used = new Set(list.map((e) => e.side));
            const free = ['N', 'S', 'E', 'W'].find((x) => !used.has(x));
            if (fwd && free) { target = { child, parent, fwd, free }; break; }
        }
        expect(target, 'need a parent with a forward exit and a free side').toBeTruthy();
        const { child, parent, fwd, free } = target;
        expect(pushLayoutEdit(env, {
            op: 'move-exit-side', cell: { ...parent.cell }, exitId: fwd.exit_id, side: free,
        }, SPHERE_EDIT_BINDING).ok).toBe(true);
        const moved = exitsOf(parent.cell).find((e) => e.targetRegion === child.region_id);
        expect(moved.isTeleporter, 'the premise: the edit made the link a teleporter').toBe(true);
        const r = pushLayoutEdit(env, { op: 're-roll', region_id: sphereNodeKey(parent), n: 1 }, SPHERE_EDIT_BINDING);
        expect(r.ok, r.error).toBe(true);
        const after = exitsOf(parent.cell).find((e) => !e.isBackExit && e.side === free);
        expect(after?.targetRegion).toBe(child.region_id);
        await runToStep(env, 'compile');
        expect(env.compile.oracleErrors).toEqual([]);
    });

    it('the codec carries the recording across a serialise/deserialise boundary', async () => {
        const env = await grownEnv();
        const mover = env.grow.grid.allRegions()[1];
        pushLayoutEdit(env, {
            op: 'move-region', from: { ...mover.cell }, to: emptyCell(env.grow.grid),
        }, SPHERE_EDIT_BINDING);
        const round = deserializeEnvelope(JSON.parse(JSON.stringify(serializeEnvelope(env))));
        expect(round.edits).toEqual(env.edits);
        await runToStep(round, 'compile');
        expect(gridSha(round.grow.grid)).toBe(gridSha(env.grow.grid));
    });

    it('the batch gate replays a layout edit ONCE in a sphere-major run', async () => {
        const config = bounceConfig();
        const perBatch = newEnvelope({ ...config, spheresPerBatch: 1 });
        await runToStep(perBatch, 'compile');
        const mover = perBatch.grow.grid.allRegions()[1];
        const edit = { op: 'move-region', from: { ...mover.cell }, to: emptyCell(perBatch.grow.grid) };

        const replayed = newEnvelope({ ...config, spheresPerBatch: 1 });
        replayed.edits = [edit];
        // Without the gate this throws: the second batch's ③ would find the
        // source cell already empty and the replay refuses.
        await expect(runToStep(replayed, 'compile')).resolves.toBeTruthy();
        expect(replayed.grow.grid.getRegion(edit.to)?.region_id).toBe(mover.region_id);
    });

    it('procgen_metadata carries the recording — and omits it when unedited', async () => {
        const clean = newEnvelope(bounceConfig());
        await runToStep(clean, 'compile');
        expect('edits' in clean.compile.rulesJson.procgen_metadata['1']).toBe(false);

        const env = await grownEnv();
        const mover = env.grow.grid.allRegions()[1];
        pushLayoutEdit(env, {
            op: 'move-region', from: { ...mover.cell }, to: emptyCell(env.grow.grid),
        }, SPHERE_EDIT_BINDING);
        await runToStep(env, 'compile');
        expect(env.compile.rulesJson.procgen_metadata['1'].edits).toEqual(env.edits);
    });

    // The measured round-trip. Maze, because rebuildEnvelopeFromRulesJson
    // refuses zone substrates (no path extractor). This is what the node-cell
    // resync buys: compactSphereTree writes the node's cell, so before B-d an
    // edited world rebuilt at its PRE-edit placement.
    it('an edited world rebuilds from its rules.json at the EDITED placement', async () => {
        const env = newEnvelope(makeConfig());
        await runToStep(env, 'regions');
        const mover = env.grow.grid.allRegions()[1];
        const r = pushLayoutEdit(env, {
            op: 'move-region', from: { ...mover.cell }, to: emptyCell(env.grow.grid),
        }, SPHERE_EDIT_BINDING);
        expect(r.ok).toBe(true);
        await runToStep(env, 'compile');

        const place = (g) => g.allRegions()
            .map((x) => `${x.region_id}@${x.cell.gx},${x.cell.gy}`).sort().join(' ');
        const rebuilt = rebuildEnvelopeFromRulesJson(env.compile.rulesJson, {
            itemLib: DEFAULT_ITEMS,
        });
        expect(place(rebuilt.grow.grid)).toBe(place(env.grow.grid));
        expect(place(env.grow.grid)).toMatch(new RegExp(`${mover.region_id}@\\d+,\\d+`));
    });

    // A PRE-EXISTING hazard B-d must not make worse. After a layout edit the
    // panel keeps the grown grid on screen (_invalidateFrom(4) drops only ④), so
    // clicking "Run 3 Build regions" enters ③'s CARRY path — and that already
    // threw before B-d, with no recording anywhere: the raw engine call
    // `moveSphereRegion` + re-run ③ gives `Grid.replaceRegion: cell (3,2) is
    // empty` (measured on a control that never touches layoutEdits). The panel's
    // own message says "re-run from compile", not from ③.
    //
    // What B-d owes is that the failure mode is UNCHANGED — the engine's
    // replaceRegion, never a replay refusal. ⚠ A narrower batch gate ("and that
    // ③ actually ADVANCED the loop") was written for this and then DELETED: no
    // test could discriminate it, because ③ throws inside the runner before any
    // replay is reached. A guard no test can red is a guard that should not ship.
    it('re-running ③ on the CARRY path fails the SAME way it did before B-d', async () => {
        const config = bounceConfig();
        const env = newEnvelope(config);
        await runToStep(env, 'compile');
        const mover = env.grow.grid.allRegions()[1];
        expect(pushLayoutEdit(env, {
            op: 'move-region', from: { ...mover.cell }, to: emptyCell(env.grow.grid),
        }, SPHERE_EDIT_BINDING).ok).toBe(true);

        env.completed = SPHERE_STEPS.indexOf('regions');
        env.compile = null;
        await expect(runStep('regions', env)).rejects.toThrow(/Grid\.replaceRegion: cell .* is empty/);
        // The recording survives the failed step — nothing half-applied it.
        expect(env.edits).toHaveLength(1);
    });

    it('a refused edit leaves the grid untouched and records nothing', async () => {
        const env = await grownEnv();
        const [a, b] = env.grow.grid.allRegions();
        const before = gridSha(env.grow.grid);
        const r = pushLayoutEdit(env, {
            op: 'move-region', from: { ...a.cell }, to: { ...b.cell },
        }, SPHERE_EDIT_BINDING);
        expect(r.ok).toBe(false);
        expect(env.edits ?? []).toHaveLength(0);
        expect(gridSha(env.grow.grid)).toBe(before);
    });
});
