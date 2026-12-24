#!/usr/bin/env node
/**
 * Headless sphere-driven growth driver — plan the spheres, run
 * growSpheres + buildRulesJson in Node, verify the sphere oracle, and
 * write everything to disk. Procgen-engine debugging without the
 * browser. See docs/json/developer/procgen/sphere-growth.md.
 *
 * Usage:
 *   node scripts/procgen/dump-sphere-growth.js \
 *       --seed 1 \
 *       --region 8x6 \
 *       --items key_red=1 --items key_blue=1 --items victory=1 \
 *       --spheres 3 \
 *       --victory victory \
 *       --fillers 2 --revisit 0.25 \
 *       -o /tmp/sphere-dump.json
 * Flags:
 *   --seed N                 RNG seed (default 1)
 *   --region WxH             region dims (default 8x6)
 *   --grid WxH               grid dims (default: auto-sized)
 *   --items id=N             item pool entry; repeat per item
 *   --spheres N              sphere count (default 3)
 *   --items-per-sphere N     alternative to --spheres
 *   --pin id=S               pin all of an item's instances to sphere S
 *   --victory id             pin item to the final sphere + use as the
 *                            completion-condition item (default: an
 *                            is_victory item from the pool, if any)
 *   --quota id=N             per-substrate region quota; repeat. A region
 *                            library rides as `library:<id>` and a region-ATLAS
 *                            pool as `atlas:<game>` (see --atlas)
 *   --atlas PATH             load a region-atlas pool document (built by
 *                            scripts/procgen/region-atlas-pool.mjs) and install
 *                            it on substrateConfig['<game>'].atlasDoc, so
 *                            `--quota atlas:<game>=N` can place N pieces of that
 *                            game's real map. Repeat per game. Absent = no atlas
 *                            code path is taken at all (byte-inert).
 *   --atlas-placement MODE   how atlas regions reach the tree: 'sorter'
 *                            (default) sorts each region into the wave its own
 *                            entry requirement earns, scheduling that
 *                            requirement's items into an earlier sphere;
 *                            'quota' is the fallback, where the grower draws
 *                            atlas regions like any substrate and gates them
 *                            with a synthetic gate from the plan.
 *   --start id               start substrate
 *   --max-items-per-region N (default 2)
 *   --fillers N              filler regions, no items (default 0)
 *   --revisit P              revisit ratio for attachments (default 0.25)
 *   --no-bidirectional       disable back-exits
 *   --no-arrow-entry         skip bounce's prepareSphereGrowth prep (the free
 *                            arrow → starting item); regionParams still carry
 *                            the braid layout (minus the free arrow)
 *   --fall-behavior MODE     override bounce bounceFallBehavior (default: the
 *                            substrate default, 'current')
 *   --physics-profile ID     override bounce bouncePhysicsProfile (default: the
 *                            substrate default, 'dj'; non-'experimental' stamps
 *                            params.physics into payloads)
 *   --param key=value        override any substrate procgen param (e.g.
 *                            --param bounceBraidWidth=318 --param bounceJitter=0);
 *                            numeric values are coerced. Repeat per param.
 *   --enable-loop-mode       embed loop_costs in rules.json (mirrors the
 *                            procgen panel's "Enable loop mode" toggle —
 *                            the runtime loops module auto-enters loop
 *                            mode when loop_costs is present). Off by
 *                            default; needs the sphere_log, which is
 *                            embedded by default.
 *   --region-xp-effect MODE  per-region xpEffect stamped on loop_costs
 *                            entries: 'cost' (default) | 'speed' | 'both'
 *                            | 'none'. Only meaningful with
 *                            --enable-loop-mode.
 *   --discovery-mode MODE    the world's Discovery mode: 'follow' (default —
 *                            writes nothing; discovery follows loop mode) |
 *                            'on' | 'off' → rules.json discovery_mode[slot].
 *   --consumable-tiles N     per-maze-region cross-game consumable tiles (X1).
 *                            Default 0 = OFF: the content pass draws no rng and
 *                            emits no sidecar key, so every existing preset
 *                            regenerates byte-identically. The foreign pool is
 *                            built from the OTHER quota'd substrates' registry
 *                            sharing.items declarations; an empty pool places
 *                            nothing.
 *   --consumable-count N     grant count stamped per consumable tile (default 1)
 *   --mana-tiles N           per-maze-region mana-refill tiles (default 0 = OFF)
 *   --mana-tile-amount N     mana granted per refill tile (default 0; a refill
 *                            tile is only placed when this is > 0)
 *   --rules-out PATH         additionally write the bare rules.json here
 *   -o, --out PATH           output JSON path (default ./sphere-growth-dump.json)
 *   --config PATH            read flags from a JSON object (the keys a dump
 *                            echoes as `config`; flags given here win; exit 3
 *                            if it fails the schema); see cliFlags.js
 *   --config-schema          print that JSON Schema and exit
 *   --json-status PATH       write the run's status object (`-` = stdout); see cliRun.js
 *   -h, --help               print this and exit
 *
 * Output JSON shape:
 *   {
 *     config, plan, startCell, stats,
 *     oracle: { computed, errors },   // errors MUST be [] — fails loudly otherwise
 *     tree: [{ index, wave, gate, parent, side, substrate, items, isFiller }],
 *     regions: [...],                 // same shape as dump-grid-growth
 *     rulesJson,
 *   }
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { argvHelp, wantsHelp } from './argvHelp.js';
import { KIND, W, flag, parseFlags } from './cliFlags.js';
import { runCli, parseOrUsage, readInputJson, InputError } from './cliRun.js';

// Substrate libraries (procgenCore/substrateLibraries.js) — loaded by main, not on import.
import { checkSubstrateIds, loadPipelineSubstrates } from './registerPipelineSubstrates.js';

import { growSpheres, buildRulesJson, getRegionExits, compactSphereTree } from
    '../../frontend/modules/procgenPipeline/procgenPipelineEngine.js';
import { openWaysFor } from '../../frontend/modules/procgenCore/openWays.js';
import { recordedRoomSettingsOf } from '../../frontend/modules/procgenPipeline/openedRooms.js';
import { planSpheres, computeItemSpheres, compareSpheresToPlan } from
    '../../frontend/modules/procgenPipeline/spherePlanner.js';
import { DEFAULT_ITEMS } from
    '../../frontend/modules/shared/procgen/library.js';
import { substrateRegistry } from
    '../../frontend/modules/shared/procgen/substrateRegistry.js';
import { validateAtlasPool } from
    '../../frontend/modules/procgenPipeline/regionAtlasPool.js';
import { sortAtlasRegionsIntoSpheres, formatAtlasSortReport } from
    '../../frontend/modules/procgenPipeline/sphereAtlasSorter.js';
import {
    defaultProcgenParams, activeSubstrateIds,
    collectSphereGrowthPrep, assembleRegionParams,
    mergeSubstrateItemLib, resolveSphereGoal,
} from '../../frontend/modules/procgenPipeline/sphereConfigHooks.js';

/* ⛓ FLAG-REFUSAL-1: help only. An unknown flag is refused by cliRun/cliFlags here (exit 1, `usage`,
 * and the --json-status file), so argvHelp's generic refusal (exit 2, no status) must not run first. */
if (wantsHelp()) argvHelp(import.meta.url);

/**
 * Build the X1 consumable-tile config, or null when byte-inert.
 *
 * Returning null (rather than an all-zero object) is the load-bearing
 * half: the content-module pass is gated on the result being active, so
 * at defaults it never runs, never draws rng, and never emits a sidecar
 * key — the D3/S3 byte-inert requirement.
 *
 * The foreign pool is the union of the OTHER quota'd substrates'
 * registry `sharing.items` declarations (D2), mirroring how
 * spiral-step's buildOmsiSubstrateConfig assembles its pool. Maze is
 * excluded — a maze tile granting a maze item would just be an item.
 */
function buildConsumableTileConfig(config) {
    const consumableCount = Math.max(0, config.consumableTiles | 0);
    const manaCount = Math.max(0, config.manaTiles | 0);
    const manaAmount = Number(config.manaTileAmount) || 0;
    if (consumableCount === 0 && !(manaCount > 0 && manaAmount > 0)) return null;

    const pool = [];
    for (const [id, n] of Object.entries(config.quotas)) {
        if (!(n > 0) || id === 'maze') continue;
        const decl = substrateRegistry.get(id)?.sharing?.items;
        const types = decl?.types ?? decl?.getTypes?.() ?? null;
        if (Array.isArray(types)) {
            for (const t of types) pool.push({ substrate: id, type: t });
        }
    }
    return {
        consumableCount,
        manaCount,
        manaAmount,
        countPerTile: Math.max(1, config.consumableCount | 0),
        pool,
    };
}

// --- CLI parser ---

/** ⛓ The flags this driver takes (cliFlags.js parses them). */
const FLAGS = {
    '--seed': W.seed,
    '--region': W.region,
    '--grid': W.grid,
    '--items': W.items,
    '--spheres': W.spheres,
    '--items-per-sphere': flag('itemsPerSphere', KIND.int, { clears: ['spheres'] }),
    '--pin': flag('pins', KIND.counts),
    '--victory': W.victory,
    '--quota': W.quota,
    '--atlas': flag('atlasPools', KIND.list),
    '--atlas-placement': flag('atlasPlacement', KIND.str),
    '--start': W.start,
    '--max-items-per-region': W.maxItemsPerRegion,
    '--fillers': W.fillers,
    '--revisit': W.revisit,
    '--no-bidirectional': W.noBidirectional,
    '--no-arrow-entry': W.noArrowEntry,
    '--fall-behavior': W.fallBehavior,
    '--physics-profile': W.physicsProfile,
    // Generic substrate-param override (e.g. --param bounceBraidWidth=318
    // --param bounceJitter=0). Numeric values are coerced; everything else
    // stays a string.
    '--param': W.param,
    '--enable-loop-mode': W.enableLoopMode,
    '--region-xp-effect': W.regionXpEffect,
    '--discovery-mode': W.discoveryMode,
    '--consumable-tiles': W.consumableTiles,
    '--consumable-count': W.consumableCount,
    '--mana-tiles': W.manaTiles,
    '--mana-tile-amount': W.manaTileAmount,
    '--rules-out': W.rulesOut,
    '-o': W.out,
    '--out': W.out,
    // the value is read by cliRun.js; not echoed into the dump's config
    '--config': W.config,
    '--config-schema': W.configSchema,
    '--json-status': W.jsonStatus,
    '-h': W.help,
};

function parseArgs(argv, { configDoc = null } = {}) {
    const out = parseFlags(argv, FLAGS, {
        seed: 1,
        region: { width: 8, height: 6 },
        grid: null,
        items: {},
        spheres: 3,
        itemsPerSphere: null,
        pins: {},
        victory: null,
        quotas: {},
        start: null,
        maxItemsPerRegion: 2,
        fillers: 0,
        revisit: 0.25,
        bidirectional: true,
        arrowEntry: true,
        // null = "not provided" → the substrate's defaultProcgenParams value
        // wins (bounce: physics 'dj', fall 'current'). A flag value overrides.
        fallBehavior: null,
        physicsProfile: null,
        params: {},
        enableLoopMode: false,
        regionXpEffect: 'cost',
        // X1 consumable tiles — byte-inert defaults (all zero ⇒ the
        // content-module pass returns before touching the rng).
        consumableTiles: 0,
        consumableCount: 1,
        manaTiles: 0,
        manaTileAmount: 0,
        atlasPools: [],
        atlasPlacement: 'sorter',
        rulesOut: null,
        out: './sphere-growth-dump.json',
    }, { metaUrl: import.meta.url, configDoc });
    if (Object.keys(out.items).length === 0) {
        // Sensible default pool for quick runs.
        out.items = { key_red: 1, key_green: 1, key_blue: 1, key_yellow: 1, victory: 1 };
    }
    return out;
}

function shapeRegions(grid) {
    const out = [];
    for (const [, region] of grid.cells) {
        const exits = [];
        const exitMap = getRegionExits(region);
        if (exitMap) {
            for (const [, exit] of exitMap) {
                exits.push({
                    exit_id: exit.exit_id,
                    side: exit.side ?? null,
                    targetRegion: exit.targetRegion ?? null,
                    targetExitId: exit.targetExitId ?? null,
                    isBackExit: !!exit.isBackExit,
                    isTeleporter: !!exit.isTeleporter,
                });
            }
        }
        out.push({
            id: region.region_id,
            substrate: region.substrate,
            cell: region.cell ?? null,
            exits,
        });
    }
    out.sort((a, b) => a.id.localeCompare(b.id));
    return out;
}

// --- main ---

/** ⛓ A config OBJECT (the `--config` keys) → the parsed config; for `runPipeline`. */
export const resolveConfig = (doc) => parseArgs([], { configDoc: doc });

/** ⛓ The substrate ids this driver's config names, and the layout that must place them. */
export const SUBSTRATE_CHECK = Object.freeze({
    layout: 'sphere', tool: 'dump-sphere-growth', counts: { quotas: '--quota' }, start: 'start',
});

/**
 * Build the dump from a parsed config. Writes nothing (`--atlas` pools are
 * READ); the substrate libraries must already be loaded. `log` receives the
 * progress lines the CLI prints on stderr.
 * @returns {Promise<{dump: object, rulesJson: object, summary: object, oracleErrors: string[],
 *          arrowNote: string, startingItems: string[]}>}
 */
export async function build(config, { log = () => {} } = {}) {
    // Merged item library + victory resolution via the shared substrate-hook
    // assembly (same path the panel + sphere-step CLI use).
    const selectedSubs = new Set(Object.keys(config.quotas));
    if (config.start) selectedSubs.add(config.start);
    // One goal item (`Victory`): the pool's victory items fold into it, and the
    // library gains its row.
    const goal = resolveSphereGoal({
        explicit: config.victory, itemPool: config.items,
        itemLib: mergeSubstrateItemLib(DEFAULT_ITEMS, selectedSubs), selectedIds: selectedSubs,
    });
    const { itemLib } = goal;
    const victory = goal.goalItem;

    // Substrate params: merged defaultProcgenParams overlaid with explicit CLI
    // flags. The bounce hooks read the bounce*-prefixed keys; --param sets the
    // rest. The shared prep runs each active substrate's prepareSphereGrowth
    // (bounce's free arrow → a starting item + pool delta + bounceFreeArrow
    // regionParam); buildRegionParams produces the full braid layout. This
    // replaces the old inline arrow block + minimal {fallBehavior,
    // physicsProfile} regionParams. --no-arrow-entry skips ONLY the prep
    // (regionParams still carry the braid layout, minus the free arrow).
    const params = defaultProcgenParams({});
    if (config.physicsProfile != null) params.bouncePhysicsProfile = config.physicsProfile;
    if (config.fallBehavior != null) params.bounceFallBehavior = config.fallBehavior;
    Object.assign(params, config.params);
    const activeIds = activeSubstrateIds(config.quotas, config.start);
    const itemPool = { ...goal.itemPool };
    const prep = config.arrowEntry
        ? collectSphereGrowthPrep({
            activeIds, itemPool, quotas: config.quotas,
            startSubstrate: config.start, seed: config.seed, params,
        })
        : {
            startingItems: [], pinnedCanonicalItems: [],
            exclusiveSpheres: {}, regionParams: {}, note: '',
        };
    const regionParams = assembleRegionParams({
        activeIds, mode: 'sphere', params, extra: prep.regionParams,
    });
    const startingItems = prep.startingItems;
    const pinnedCanonicalItems = prep.pinnedCanonicalItems;
    const exclusiveSpheres = prep.exclusiveSpheres;
    const arrowNote = prep.note;

    const plan = planSpheres({
        itemPool,
        ...(config.spheres != null
            ? { sphereCount: config.spheres }
            : { itemsPerSphere: config.itemsPerSphere }),
        pins: config.pins,
        exclusiveSpheres,
        ...(victory && (itemPool[victory] ?? 0) > 0
            ? { victoryItem: victory } : {}),
        seed: config.seed,
    });

    const consumableTileOpts = buildConsumableTileConfig(config);

    // Region-atlas pools (region-atlas Phase 6). Each rides on
    // substrateConfig['<game>'].atlasDoc — the seam plan decision 5 fixed, keyed
    // by the GAME, while its quota is keyed `atlas:<game>`. Empty unless --atlas
    // is passed, so the growth config is byte-identical without it.
    const substrateConfig = {};
    const atlasAssignments = [];
    for (const p of config.atlasPools) {
        const pool = readInputJson(resolve(process.cwd(), p), '--atlas');
        const vr = validateAtlasPool(pool);
        if (!vr.ok) {
            throw new InputError(`atlas pool ${p} is invalid: ${vr.errors.join('; ')}`);
        }
        substrateConfig[pool.game] = { atlasDoc: pool };
        log(`  atlas pool: ${pool.pool_id} (${pool.entries.length} regions) `
            + `-> substrateConfig['${pool.game}'].atlasDoc`);
        if (config.atlasPlacement === 'sorter') {
            // MUTATES `plan` — the required items are scheduled into earlier
            // spheres, and the plan is also the oracle, so this must happen
            // before the plan reaches the driver AND the same object must be
            // what the oracle compares against below.
            const sorted = sortAtlasRegionsIntoSpheres(plan, pool, {
                quota: config.quotas[`atlas:${pool.game}`],
            });
            atlasAssignments.push(...sorted.assignments);
            for (const line of formatAtlasSortReport(sorted)) log(`  ${line}`);
        }
    }

    const { grid, stats, startCell, tree } = growSpheres({
        regionSize: config.region,
        itemLib,
        seed: config.seed,
        regionParams,
        // null at defaults ⇒ the content pass never runs (byte-inert).
        ...(consumableTileOpts ? { consumableTileOpts } : {}),
        growthParams: {
            spherePlan: plan,
            maxItemsPerRegion: config.maxItemsPerRegion,
            fillerCount: config.fillers,
            revisitRatio: config.revisit,
            assumeBidirectional: config.bidirectional,
            ...(config.grid ? { gridDims: config.grid } : {}),
            ...(Object.keys(config.quotas).length > 0
                ? { substrateQuotas: config.quotas } : {}),
            ...(config.start ? { startSubstrate: config.start } : {}),
            ...(Object.keys(substrateConfig).length > 0 ? { substrateConfig } : {}),
            ...(atlasAssignments.length > 0 ? { atlasAssignments } : {}),
        },
    });

    const rulesJson = buildRulesJson(grid, {
        startCell,
        seed: config.seed,
        itemLib,
        startingItems,
        pinnedCanonicalItems,
        ...(startingItems.length > 0 ? {
            sourceItems: Object.fromEntries(startingItems.map((name, i) => [name, {
                name,
                id: 999 - i,
                classification: 'progression',
                groups: ['Everything'],
            }])),
        } : {}),
        ...(victory ? { completionConditionItem: victory } : {}),
        // Loop mode: stamp loop_costs (derived from the embedded sphere
        // log) so the runtime loops module auto-enters loop mode on
        // load. enableLoopMode defaults false → byte-identical to the
        // pre-flag output for non-loop runs.
        enableLoopMode: config.enableLoopMode,
        openWaysFor,
        regionXpEffect: config.regionXpEffect,
        discoveryMode: config.discoveryMode ?? 'follow',
        procgenMetadata: {
            driver: 'sphere-growth',
            stop_reason: stats.stopReason,
            sphere_plan: plan,
            // Compact abstract tree (no grid) for sphere-append from a bare
            // rules.json — kept in parity with the panel/CLI stepCompile path.
            sphere_tree: compactSphereTree(tree),
            ...recordedRoomSettingsOf(tree.nodes, { ...config, regionParams }),
        },
    });

    // The oracle: the emitted world must compute back to the plan.
    const computed = computeItemSpheres(rulesJson);
    const oracleErrors = compareSpheresToPlan(computed, plan);

    const dump = {
        // The format stamp (§5au item 4): bump the version when a reader of
        // the old shape would misread the new one.
        kind: 'sphere-growth-dump',
        envelope_version: 1,
        config,
        plan,
        startCell,
        stats,
        oracle: { computed, errors: oracleErrors },
        tree: tree.nodes.map((n) => ({
            index: n.index,
            wave: n.wave,
            gate: n.gate,
            gateCounts: n.gateCounts,
            parent: n.parent,
            side: n.side,
            substrate: n.substrate,
            region_id: n.region_id ?? null,
            items: n.items,
            isFiller: n.isFiller,
        })),
        regions: shapeRegions(grid),
        rulesJson,
    };
    const summary = {
        seed: config.seed, regionsBuilt: stats.regionsBuilt,
        stopReason: stats.stopReason ?? null, substrateCounts: stats.substrateCounts ?? null,
    };
    return { dump, rulesJson, summary, oracleErrors, arrowNote, startingItems };
}

async function main(status) {
    const config = parseOrUsage(() => parseArgs(process.argv.slice(2)));
    status.config = config;
    await loadPipelineSubstrates();
    checkSubstrateIds(config, SUBSTRATE_CHECK);
    const {
        dump, rulesJson, summary, oracleErrors, arrowNote, startingItems,
    } = await build(config, { log: (line) => console.error(line) });
    const { stats, plan } = dump;

    const outPath = resolve(process.cwd(), config.out);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(dump, null, 2));
    console.error(`Wrote ${outPath}`);
    status.outputs.dump = outPath;
    status.summary = summary;
    if (config.rulesOut) {
        const rulesPath = resolve(process.cwd(), config.rulesOut);
        mkdirSync(dirname(rulesPath), { recursive: true });
        writeFileSync(rulesPath, JSON.stringify(rulesJson, null, 2));
        console.error(`Wrote ${rulesPath}`);
        status.outputs.rules = rulesPath;
    }
    console.error(`  regionsBuilt: ${stats.regionsBuilt}`
        + `  teleporters: ${stats.teleportersPlaced}`
        + `  substrateCounts: ${JSON.stringify(stats.substrateCounts)}`);
    console.error(`  plan: ${plan.spheres.map((s) => `S${s.sphere}=[${s.items.join(',')}]`).join(' ')}`);
    if (arrowNote) console.error(`  arrow entry: ${arrowNote}`);
    if (startingItems.length > 0) {
        console.error(`  starting items: ${startingItems.join(', ')}`);
    }
    if (config.enableLoopMode) {
        const lc = rulesJson.loop_costs?.['1'];
        console.error(`  loop mode: ON — loop_costs ${lc ? 'embedded' : 'MISSING'}`
            + (lc ? ` (${Object.keys(lc.regions ?? {}).length} regions,`
                + ` ${Object.keys(lc.locations ?? {}).length} locations,`
                + ` xpEffect=${config.regionXpEffect})` : ''));
        if (!lc) {
            console.error('  WARNING: --enable-loop-mode set but no loop_costs emitted'
                + ' (sphere_log missing?)');
        }
    }
    status.oracle = { checked: true, errors: oracleErrors };
    if (oracleErrors.length > 0) {
        // ⛓ exit 2 (oracle mismatch), set by runCli from status.oracle.errors.
        console.error('SPHERE ORACLE FAILED:');
        for (const e of oracleErrors) console.error(`  ${e}`);
        return;
    }
    console.error('  sphere oracle: OK (computed spheres == plan)');
}

runCli('dump-sphere-growth', import.meta.url, main);
