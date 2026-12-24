// Shared step-runner for the stepped TOP-DOWN pipeline.
//
// Mirrors sphereSteps.js: the Procgen Pipeline panel (and, later, a headless
// `topdown-step` CLI) drive the four top-down steps through this one module, so
// the step wiring (rng threading, buildRulesJson opts) lives in ONE place and
// can't drift between the two.
//
// The four steps map onto topDownFromRulesJson's phases (the source rules.json
// is read-only, so there is no editable "plan" step like sphere-growth has):
//
//   ① layout   — layoutTopDown: BFS-place each source region in a grid cell.
//                Consumes rng (fallback-cell placement).
//   ② realise  — realiseTopDownGen: per-region substrate realisation. A
//                generator, drained here with an `await setTimeout(0)` yield so
//                the panel's progress indicator repaints per region. Consumes rng.
//   ③ finalize — finalizeTopDown: teleporters, back-exits, finalize + wall-off,
//                entrance resolution, sphere-log metadata. rng-free.
//   ④ compile  — buildRulesJson: the rules.json + procgen metadata. rng-free.
//
// The unit of state is a plain "envelope" — the panel's `_tdState` — that each
// step reads from and merges into. Phase 2 keeps it session-only (live Grid /
// rng objects); a serialisable codec for the CLI lands in Phase 3.
//
// Byte-identity: running all four steps reproduces the monolithic
// topDownFromRulesJson + buildRulesJson output exactly (the rng is created in ①
// and threaded live through ②; ③/④ draw none). See scripts/procgen/
// check-topdown-steps.mjs.

import { createRng } from '../shared/rng.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { openWaysFor } from '../procgenCore/openWays.js';
import { startingInventoryNeeds } from '../procgenCore/startingInventory.js';
import {
    layoutTopDown,
    realiseTopDownGen,
    yieldedWait,
    finalizeTopDown,
    buildRulesJson,
    discoveryModeConfig,
    computeSourceCounts,
    ruleItemWarnings,
    sphereLogRefusal,
    recordedConceptsOf,
    sourceLocationsOf,
    serializeGrid,
    deserializeGrid,
} from './procgenPipelineEngine.js';
import { recordedContentOf } from './worldContent.js';
// Generic stepped-pipeline machinery — the driver/resume/serde skeleton shared
// with sphere (and spiral). This module supplies the top-down DESCRIPTOR; the
// harness drives it. See steppedPipeline.js for the descriptor + codec contract.
import {
    runStep as runStepGeneric,
    runToStep as runToStepGeneric,
    detectCompleted as detectCompletedGeneric,
    resumeEnvelope as resumeEnvelopeGeneric,
    newEnvelope as newEnvelopeGeneric,
    serializeEnvelope as serializeEnvelopeGeneric,
    deserializeEnvelope as deserializeEnvelopeGeneric,
    invalidateFromStep as invalidateFromStepGeneric,
    editsBehindStep as editsBehindStepGeneric,
    FIELD_VISIBILITY,
    envelopeSchema,
} from './steppedPipeline.js';
// Recorded layout edits — the op vocabulary + replay. This module supplies the
// TOP-DOWN binding (below); layoutEdits.js stays envelope-agnostic.
import { bumpTopDownSubSeed, reRollCountFor } from './layoutEdits.js';

/** Step names in run order; index === the `completed` value the step yields. */
export const TOPDOWN_STEPS = Object.freeze(['layout', 'realise', 'finalize', 'compile']);

// ① — BFS placement + per-region substrate/sub-seed assignment. The rng (BFS
// fallback draws + substrate picks) is recorded on the envelope for completeness;
// ② does NOT consume it (each region realises from its own sub-seed), so re-running
// ② after a hand-edit is deterministic without any rng restore.
function stepLayout(env) {
    const rng = createRng(env.opts.seed ?? 1);
    env.layout = layoutTopDown(env.source, env.opts, rng);
    env.rng = rng;
    env.completed = 0;
    return env;
}

// ② — per-region realisation. Drains the generator, forwarding each region
// progress event and yielding to the event loop so the UI can repaint. The grid
// is mutated in place (it IS env.layout.grid). Consumes no shared rng — each
// region uses a fresh rng seeded from layout.subSeedByRegion[name].
async function stepRealise(env, { onProgress = null } = {}) {
    // A 'plan'-shaped lead event lets the indicator show the region total up
    // front (spheres is 0 — top-down has no sphere plan unless a log enriches it).
    onProgress?.({ type: 'plan', regions: env.layout.stats.regionsTotal, spheres: 0 });
    const gen = realiseTopDownGen(env.layout, env.opts);
    let r = gen.next();
    while (!r.done) {
        onProgress?.(r.value);
        // eslint-disable-next-line no-await-in-loop
        await yieldedWait(r.value);
        r = gen.next();
    }
    env.realise = { grid: env.layout.grid };
    env.completed = 1;
    return env;
}

// ③ — rng-free post-passes. Quick; emit a single 'phase' event so a lingering
// indicator reads "Finalizing" rather than the last region.
function stepFinalize(env, { onProgress = null } = {}) {
    onProgress?.({ type: 'phase', name: 'teleporters + back-exits + entrances' });
    env.finalize = finalizeTopDown(env.layout);
    env.completed = 2;
    return env;
}

// ④ — buildRulesJson + procgen metadata. Reads the UI-precomputed inputs on
// env.compileIn (granted ability items, starting items, source defs, flags) so
// the runner stays self-contained for the CLI. Mirrors the panel's old inline
// _runTopDown compile tail exactly.
function stepCompile(env, { onProgress = null } = {}) {
    onProgress?.({ type: 'phase', name: 'compile rules.json' });
    const {
        grid, startCell, stats, sphereTree, spherePlan, attributionWarnings,
        menuRegion, menuWarnings,
    } = env.finalize;
    // ⛓ P5d — grant only the free items the realise drifted onto (`grantsUsedBy`).
    const granted = grantsUsedBy({
        sourceStarting: (env.compileIn.startingItems ?? [])
            .filter((n) => !(env.compileIn.grantedItems ?? []).includes(n)),
        grantedItems: env.compileIn.grantedItems ?? [],
        startingItems: env.compileIn.startingItems ?? [],
    }, env.layout?.stats?.freeItemsUsed ?? null, {
        substrateIds: [...new Set(grid.allRegions().map((r) => r.substrate))],
    });
    const c = { ...env.compileIn, startingItems: granted.startingItems, grantedItems: granted.grantedItems };
    const enriched = !!(c.sphereLog && sphereTree && spherePlan);
    const rulesJson = buildRulesJson(grid, {
        startCell,
        seed: c.seed,
        enableLoopMode: !!c.enableLoopMode,
        openWaysFor,
        regionXpEffect: c.regionXpEffect ?? 'cost',
        discoveryMode: c.discoveryMode ?? 'follow',
        assumeBidirectional: c.assumeBidirectional,
        startingItems: c.startingItems,
        // ⛓ M1 — the source Menu ③ kept (null → the synthetic one).
        menuRegion: menuRegion ?? null,
        // Granted ability items are placed at no location, so synthesise defs
        // (`grantedItemDef`: ids 999↓ stay clear of the compiled pool's upward numbering).
        sourceItems: {
            ...c.sourceItemDefs,
            ...grantedItemDefs(c.grantedItems ?? []),
        },
        // The source's item group list, verbatim (its items carry theirs).
        sourceItemGroups: env.source?.item_groups?.['1'] ?? null,
        // The source's locations: a source event location compiles as one.
        sourceLocations: sourceLocationsOf(env.source, '1'),
        // ⛓ F3 — the rules ride in verbatim, so the blocks they read do too.
        source: env.source ?? null,
        procgenMetadata: {
            driver: enriched ? 'top-down-sphere' : 'top-down',
            source_game: c.sourceGameName ?? null,
            source_counts: computeSourceCounts(env.source, '1'),
            stop_reason: stats.stopReason,
            // Recorded hand edits, as PROVENANCE (see sphereSteps.js). Omitted
            // when nothing was edited, so unedited metadata is byte-identical.
            ...(env.edits?.length ? { edits: env.edits } : {}),
            ...(enriched ? { sphere_tree: sphereTree, sphere_plan: spherePlan } : {}),
            // ⛓ T0b — the world's concept list (omitted when it names none).
            ...recordedConceptsOf(env.opts?.regionParams),
            // ⛓ CONTENT SETS C3 — the world's own content stack (omitted when it names none).
            ...recordedContentOf(env.opts?.regionParams),
        },
    });
    env.compile = {
        rulesJson, enriched, attributionWarnings: attributionWarnings ?? [],
        menuWarnings: menuWarnings ?? [],
        // ⛓ B1 — a rule naming an item neither the pool nor the source defines.
        ruleItemWarnings: ruleItemWarnings(rulesJson, '1'),
        // Why no sphere_log was embedded (rules an inventory cannot decide), or null.
        sphereLogRefusal: sphereLogRefusal(rulesJson, '1'),
    };
    env.completed = 3;
    return env;
}

const RUNNERS = {
    layout: stepLayout,
    realise: stepRealise,
    finalize: stepFinalize,
    compile: stepCompile,
};

/** The next step to run given the envelope's `completed` index; null when done.
 *  Top-down is a trivial linear +1 walk (no batching), the descriptor's loop. */
export function nextTopDownStep(env) {
    const completed = env.completed ?? -1;
    return completed < TOPDOWN_STEPS.length - 1 ? TOPDOWN_STEPS[completed + 1] : null;
}

/** A fresh envelope for a pre-assembled config block (opts + compileIn). */
export function newTopDownEnvelope({ source, opts, compileIn, regionSize }) {
    return newEnvelopeGeneric({ source, opts, compileIn, regionSize });
}

/**
 * ⛓ The id the FIRST granted item gets; the i-th gets `GRANTED_ITEM_FIRST_ID - i`
 * (999↓ stays clear of the compiled pool's upward numbering).
 */
export const GRANTED_ITEM_FIRST_ID = 999;

/** ⛓ The item definition a granted library item gets — placed at no location,
 *  so synthesised: the i-th granted name, id 999↓, `progression`, `Everything`. */
export function grantedItemDef(name, i) {
    return {
        name,
        id: GRANTED_ITEM_FIRST_ID - i,
        classification: 'progression',
        groups: ['Everything'],
    };
}

/**
 * ⛓ `{name: grantedItemDef(name, i)}` for the granted names, in grant order.
 * `avoidIds` (the APWorld Editor's: the ids the document already uses) moves
 * `i` past a taken id; the pipeline passes none, so its i-th name is 999 - i.
 */
export function grantedItemDefs(grantedItems, { avoidIds = null } = {}) {
    const out = {};
    let i = 0;
    for (const name of grantedItems) {
        while (avoidIds?.has(GRANTED_ITEM_FIRST_ID - i)) i += 1;
        out[name] = grantedItemDef(name, i);
        i += 1;
    }
    return out;
}

/**
 * ⛓⛓⛓ **THE LIBRARY ITEMS A SOURCE IS GRANTED** — top-down's free-item rule,
 * the ONE copy (the APWorld Editor's initialise and per-region Generate import
 * it): for each substrate in `substrateIds` (in order), every `libraryItems`
 * entry that is not `is_victory`, that the source does not define in
 * `items[p]`, and that is not already a starting item (or granted) — granted
 * as a starting item. The realiser is handed `startingItems` as FREE, so the
 * geometry may lean on them (surplus exits drift onto one); the compile writes
 * `startingItems` and backfills a def per granted name (`defs`).
 *
 * `avoidIds` is `grantedItemDefs`' (the pipeline passes none).
 *
 * @returns {{sourceStarting: string[], sourceItemDefs: object, grantedItems: string[],
 *   startingItems: string[], defs: object}}
 */
export function grantedLibraryItems(source, playerId, substrateIds, { avoidIds = null } = {}) {
    const p = String(playerId);
    const sourceStarting = source?.starting_items?.[p] ?? [];
    const sourceItemDefs = source?.items?.[p] ?? {};
    const grantedItems = [];
    for (const id of substrateIds ?? []) {
        const lib = substrateRegistry.get(id)?.libraryItems;
        if (!lib) continue;
        for (const [name, def] of Object.entries(lib)) {
            if (def?.is_victory) continue;
            if (sourceItemDefs[name] != null) continue;
            if (sourceStarting.includes(name) || grantedItems.includes(name)) continue;
            grantedItems.push(name);
        }
    }
    return {
        sourceStarting,
        sourceItemDefs,
        grantedItems,
        startingItems: [...sourceStarting, ...grantedItems],
        defs: grantedItemDefs(grantedItems, { avoidIds }),
    };
}

/**
 * ⛓⛓ P5d (⚖ the maintainer 2026-11-05: *"Only what was used"*, scope *"Both"*) — **THE
 * GRANT NARROWED TO WHAT THE BUILT ROOMS LEAN ON.** `grantedLibraryItems` is the
 * CANDIDATE list: what the realiser is handed free (unchanged, so the geometry is
 * unchanged). Two things lean on a candidate, and only those candidates are granted:
 *   - the engine's surplus-exit drift (`used`, from `collectUsedFreeItems`): a
 *     drifted exit's geometry needs the item, its logic does not;
 *   - a substrate's declared `startingInventory` need (bounce: an arrow to move at
 *     all — its braid puts every portal on a free arrow), for each realised
 *     substrate in `substrateIds` whose need the source's own starting items do not
 *     already meet: every candidate the need names.
 * `used` null = unknown (a hand-edited room may lean on any candidate): the full
 * candidate grant, the pre-P5d answer. A source starting item is never dropped.
 *
 * @param {{sourceStarting: string[], grantedItems: string[]}} grant `grantedLibraryItems`' answer
 * @param {string[]|null} used the realise's `freeItemsUsed`
 * @param {{substrateIds?: string[], avoidIds?: Set<number>|null}} [opts]
 * @returns {object} the same shape, `grantedItems` / `startingItems` / `defs` narrowed
 */
export function grantsUsedBy(grant, used, { substrateIds = [], avoidIds = null } = {}) {
    if (!Array.isArray(used)) return grant;
    const lean = new Set(used);
    for (const id of substrateIds ?? []) {
        const entry = substrateRegistry.get(id);
        for (const need of startingInventoryNeeds(entry, grant.sourceStarting)) {
            if (!need.met) for (const item of need.anyOf) lean.add(item);
        }
    }
    const grantedItems = grant.grantedItems.filter((n) => lean.has(n));
    return {
        ...grant,
        grantedItems,
        startingItems: [...grant.sourceStarting, ...grantedItems],
        defs: grantedItemDefs(grantedItems, { avoidIds }),
    };
}

/**
 * Build a top-down envelope from a source rules.json + already-assembled inputs
 * (substrate mix, regionParams, consumableTileOpts, sphereLog). Shared by the panel
 * (_buildTDEnvelope) and the CLI so the preamble — granting each in-mix
 * substrate's ability items as FREE starting items, and packing the engine opts
 * + compile inputs — lives in ONE place. `regionParams` is wrapped with the
 * top-down default `{ maxIterations: 0 }` (open maze rooms).
 */
export function buildTopDownEnvelope({
    source, seed = 1, gridDims, regionSizeBase,
    substrateMix = null, regionParams = null, consumableTileOpts = null,
    sphereLog = null, enableLoopMode = false, regionXpEffect = 'cost', discoveryMode = 'follow',
}) {
    const inMix = Object.entries(substrateMix ?? {}).filter(([, w]) => Number(w) > 0).map(([id]) => id);
    const { sourceItemDefs, grantedItems, startingItems } = grantedLibraryItems(source, '1', inMix);
    const resolvedLog = sphereLog
        ?? (Array.isArray(source?.sphere_log) ? source.sphere_log : null);
    return newTopDownEnvelope({
        source,
        regionSize: regionSizeBase,
        opts: {
            gridDims,
            regionSizeBase,
            seed,
            ...(substrateMix ? { substrateMix } : {}),
            ...(resolvedLog ? { sphereLog: resolvedLog } : {}),
            consumableTileOpts,
            freeItems: startingItems,
            regionParams: { maxIterations: 0, ...(regionParams ?? {}) },
        },
        compileIn: {
            seed,
            enableLoopMode,
            regionXpEffect,
            ...discoveryModeConfig(discoveryMode),
            assumeBidirectional: source?.exporter?.['1']?.assume_bidirectional_exits !== false,
            startingItems,
            grantedItems,
            sourceItemDefs,
            sourceGameName: source?.game_name ?? null,
            // The SOURCE log's only compile-time role: it names the driver
            // 'top-down-sphere' and gates sphere_tree/sphere_plan. The embedded
            // sphere_log is generated over the compiled world (buildRulesJson).
            sphereLog: resolvedLog,
        },
    });
}

// --- envelope (de)serialisation codecs (for the headless CLI) ----------
//
// Most of the envelope is plain JSON (config, opts, compileIn, stats, plans, the
// compiled rules.json) and rides the harness's spread. The non-JSON members get
// a codec: the live rng, the Grid + two Maps on the layout, and the grid ALIASES.
// realise/finalize alias the SAME grid object as layout — drop it on encode and
// reconnect the SAME decoded grid on decode (layout is declared first, so
// out.layout is decoded when realise/finalize decode runs). sourceRegions aliases
// source.regions[playerId] — dropped + rebuilt from source on decode (no need to
// duplicate the source in the envelope). See steppedPipeline.js for the contract.
const TD_CODECS = {
    rng: {
        encode: (rng) => (typeof rng.getState === 'function' ? { s: rng.getState() } : rng),
        decode: (r) => {
            if (r?.s === undefined) return r;
            const rng = createRng(0);
            rng.setState(r.s);
            return rng;
        },
    },
    layout: {
        encode: (layout) => {
            const L = { ...layout };
            if (L.grid) L.grid = serializeGrid(L.grid);
            if (L.cellsByName instanceof Map) L.cellsByName = [...L.cellsByName];
            if (L.exitSidesByExit instanceof Map) L.exitSidesByExit = [...L.exitSidesByExit];
            L.sourceRegions = undefined; // rebuilt from source on decode
            return L;
        },
        decode: (layout, out, obj) => {
            const L = { ...layout };
            if (L.grid) L.grid = deserializeGrid(L.grid);
            if (Array.isArray(L.cellsByName)) L.cellsByName = new Map(L.cellsByName);
            if (Array.isArray(L.exitSidesByExit)) L.exitSidesByExit = new Map(L.exitSidesByExit);
            L.sourceRegions = obj.source?.regions?.[L.playerId ?? '1'] ?? {};
            return L;
        },
    },
    realise: {
        encode: (realise) => ({ ...realise, grid: undefined }),
        decode: (realise, out) => ({ ...realise, grid: out.layout?.grid }),
    },
    finalize: {
        encode: (finalize) => ({ ...finalize, grid: undefined }),
        decode: (finalize, out) => ({ ...finalize, grid: out.layout?.grid }),
    },
};


// --- recorded layout edits: the TOP-DOWN binding -----------------------
//
// WHICH STEP EACH EDIT REPLAYS AFTER — measured against the panel's own
// write-back depths (procgenPipelineUI.js):
//
//   op                stage       panel's invalidation      why
//   ---------------   ---------   -----------------------   --------------------
//   move-region       finalize    _invalidateFromTD(2)      ③ must run on the
//   swap-regions      finalize    _invalidateFromTD(2)      UNMOVED placement —
//   move-exit-side    finalize    _invalidateFromTD(2)      finalizeTopDown reads
//   swap-exit-sides   finalize    _invalidateFromTD(2)      layout.cellsByName and
//                                                           would double-apply
//                                                           back-exits. ④ reads
//                                                           only the grid.
//   re-roll           layout      _invalidateFromTD(0)      bumps a sub-seed on
//   set-substrate     layout      _invalidateFromTD(0)      the layout; ②③④ re-run
//
// This is the one place where the replay stage and the UNDO step DIVERGE. A
// top-down layout edit replays after ③, but the grid it moves regions on is
// created by ① and filled by ②, so un-doing it means re-running from ① — there
// is no cheaper clean slate. (Sphere's ③ builds its own grid, so there the two
// coincide.) `layout.cellsByName` is deliberately left stale by the replay, for
// exactly the reason the panel leaves it stale: it is ③'s input, and ③ has
// already run.
//
// IDENTITY: top-down regions keep their SOURCE names throughout, so an edit
// names them directly (sphere has no such name before ③ — see sphereSteps.js).

const TD_EDIT_STAGES = Object.freeze({
    'move-region': 'finalize',
    'swap-regions': 'finalize',
    'move-exit-side': 'finalize',
    'swap-exit-sides': 'finalize',
    're-roll': 'layout',
    'set-substrate': 'layout',
});

// Steps to RE-RUN when an edit is undone. Every layout op rewinds to ①: see above.
const TD_UNDO_FROM = Object.freeze({
    'move-region': 'layout',
    'swap-regions': 'layout',
    'move-exit-side': 'layout',
    'swap-exit-sides': 'layout',
});

// The size every region actually occupies. layoutTopDown widens the requested
// base to the per-axis max over all regions (`uniformSize`) so shared walls line
// up; the exit-side ops place a relabelled exit at its side's MIDPOINT tile, so
// they need that size, not the base the user typed.
function tdRegionSize(env) {
    return env.layout?.uniformSize ?? env.regionSize ?? env.opts?.regionSizeBase;
}

function topDownAfterLayout(env, grid) {
    const startName = env.layout?.actualStartName;
    if (!startName || !env.finalize) return;
    const sr = grid.allRegions().find((r) => r.region_id === startName);
    if (sr) env.finalize.startCell = { gx: sr.cell.gx, gy: sr.cell.gy };
}

function topDownReRoll(env, edit) {
    const byRegion = env.layout?.subSeedByRegion;
    if (!byRegion || !(edit.region_id in byRegion)) {
        throw new Error(`re-roll: no region '${edit.region_id}' in the layout `
            + '(run 1 Layout first)');
    }
    // The panel's own bump, from the module that owns it. It XORs the CURRENT
    // sub-seed, so two re-rolls of one region compose in list order — which a
    // replay from a fresh ① reproduces exactly.
    byRegion[edit.region_id] = bumpTopDownSubSeed(byRegion[edit.region_id], edit.n);
    return `Re-rolled "${edit.region_id}" (sub-seed bump #${edit.n})`;
}

function topDownSetSubstrate(env, edit) {
    const byRegion = env.layout?.substrateByRegion;
    if (!byRegion || !(edit.region_id in byRegion)) {
        throw new Error(`set-substrate: no region '${edit.region_id}' in the layout `
            + '(menu / source-less regions do not realise)');
    }
    byRegion[edit.region_id] = edit.substrate;
    return `Substrate of "${edit.region_id}" → ${edit.substrate}`;
}

/** The top-down edit binding (see layoutEdits.js). The walk is linear — no
 *  batch loop — so there is no `replayReady` gate. */
export const TD_EDIT_BINDING = {
    mode: 'topDown',
    stages: TD_EDIT_STAGES,
    undoFrom: TD_UNDO_FROM,
    grid: (env) => env.finalize?.grid ?? env.layout?.grid ?? null,
    regionSize: tdRegionSize,
    afterLayout: topDownAfterLayout,
    reRoll: topDownReRoll,
    setSubstrate: topDownSetSubstrate,
};

/** The step to re-run when `edit` is undone (its stage unless overridden). */
export function topDownUndoStep(edit) {
    return TD_UNDO_FROM[edit?.op] ?? TD_EDIT_STAGES[edit?.op] ?? null;
}

/** How many times this region has already been re-rolled in the recording. */
export function topDownReRollCount(env, regionName) {
    return reRollCountFor(env?.edits, regionName);
}

// Which envelope fields each step WRITES — the drop map invalidateFromStep uses
// to roll a step (and everything after it) back so it re-runs from clean inputs.
// ①'s entry drops the Grid that ②/③ alias, which is what an undone layout edit
// needs.
const TD_DROP_OUTPUTS = {
    layout: (e) => { e.layout = null; e.rng = null; },
    realise: (e) => { e.realise = null; },
    finalize: (e) => { e.finalize = null; },
    compile: (e) => { e.compile = null; },
};

// Whether each step's OUTPUT is present in an envelope — used to derive the
// resume point from data presence (a hand-edited/partial envelope resumes from
// the first step whose output is missing). presence = keep, absence = recompute.
const TD_STEP_OUTPUT_PRESENT = {
    layout: (e) => !!e.layout,
    realise: (e) => !!e.realise,
    finalize: (e) => !!e.finalize,
    compile: (e) => !!e.compile,
};

// The top-down mode descriptor — the whole per-mode surface the harness needs.
/**
 * ⛓ EVERY TOP-LEVEL FIELD a serialized top-down envelope may carry (§5au
 * item 9; the contract is THE FIELDS in steppedPipeline.js). `step` is the
 * first step that writes the field; the schema under
 * `frontend/schema/envelopes/` is generated from this table.
 */
export const TOPDOWN_ENVELOPE_FIELDS = Object.freeze({
    source: { type: 'object', visibility: FIELD_VISIBILITY.PUBLIC, step: null, required: true, about: 'The source rules.json the top-down world is laid out from.' },
    opts: { type: 'object', visibility: FIELD_VISIBILITY.PUBLIC, step: null, required: true, about: 'The resolved layout options (gridDims, seed, substrateMix, sphereLog, …).' },
    compileIn: { type: 'object', visibility: FIELD_VISIBILITY.PUBLIC, step: null, required: true, about: 'The compile inputs.' },
    regionSize: { type: 'object', visibility: FIELD_VISIBILITY.PUBLIC, step: null, required: true, about: 'Region size {width, height}.' },
    completed: { type: 'integer', visibility: FIELD_VISIBILITY.PUBLIC, step: null, required: true, about: 'Index into TOPDOWN_STEPS of the last step run; -1 = none.' },
    edits: { type: 'array', visibility: FIELD_VISIBILITY.PUBLIC, step: null, about: 'Recorded layout edits, replayed after the step each one belongs to.' },
    layout: { type: 'object', visibility: FIELD_VISIBILITY.INTERNAL, step: 'layout', about: 'The layout state: the tagged Grid encoding, placement order, per-region seeds and substrates.' },
    rng: { type: 'object', visibility: FIELD_VISIBILITY.INTERNAL, step: 'layout', about: 'The rng position after layout.' },
    realise: { type: 'object', visibility: FIELD_VISIBILITY.INTERNAL, step: 'realise', about: 'Realise bookkeeping (aliases the layout Grid).' },
    finalize: { type: 'object', visibility: FIELD_VISIBILITY.PUBLIC, step: 'finalize', internalKeys: ['grid'], about: 'startCell, stats, the sphere tree and plan, and warnings.' },
    compile: { type: 'object', visibility: FIELD_VISIBILITY.PUBLIC, step: 'compile', about: 'The compiled result: rulesJson and its warnings.' },
});

const TD_DESCRIPTOR = {
    kind: 'topdown-envelope',
    steps: TOPDOWN_STEPS,
    runners: RUNNERS,
    present: TD_STEP_OUTPUT_PRESENT,
    codecs: TD_CODECS,
    nextStep: nextTopDownStep,
    editBinding: TD_EDIT_BINDING,
    dropOutputs: TD_DROP_OUTPUTS,
    fields: TOPDOWN_ENVELOPE_FIELDS,
};

/** The JSON Schema of a serialized envelope of this mode (from its `fields`). */
export const topDownEnvelopeSchema = () => envelopeSchema(TD_DESCRIPTOR);

/**
 * Roll the envelope back so `stepName` (and everything after it) re-runs — the
 * undo path: pop the edit, invalidate from `topDownUndoStep(edit)`, resume.
 */
export function invalidateTDFrom(env, stepName) {
    return invalidateFromStepGeneric(env, stepName, TD_DESCRIPTOR);
}

/** Recorded edits a run starting at `firstStep` will NOT replay (see the generic). */
export function tdEditsBehind(env, firstStep) {
    return editsBehindStepGeneric(env, firstStep, TD_DESCRIPTOR);
}

// --- public API (stable names/signatures; delegate to the shared harness) ---

/**
 * Run a single named step over the envelope, mutating + returning it. Async
 * because ② streams progress (pass opts.onProgress). All steps resolve to the
 * (same, mutated) env.
 */
export async function runTopDownStep(stepName, env, opts = {}) {
    return runStepGeneric(stepName, env, opts, TD_DESCRIPTOR);
}

/** Run steps from the current point through `toStep` (default: to completion). */
export async function runTopDownToStep(env, toStep = 'compile', opts = {}) {
    return runToStepGeneric(env, toStep, opts, TD_DESCRIPTOR);
}

/** Live envelope → JSON-safe plain object. */
export function serializeTDEnvelope(env) {
    return serializeEnvelopeGeneric(env, TD_DESCRIPTOR);
}

/** JSON-safe plain object (from serializeTDEnvelope) → live envelope. */
export function deserializeTDEnvelope(obj) {
    return deserializeEnvelopeGeneric(obj, TD_DESCRIPTOR);
}

/** The `completed` index (last contiguously-finished step) from data presence. */
export function detectTDCompleted(env) {
    return detectCompletedGeneric(env, TD_DESCRIPTOR);
}

/** Resume to `toStep` from the first step whose output is missing. */
export async function resumeTDEnvelope(env, toStep = 'compile', opts = {}) {
    return resumeEnvelopeGeneric(env, toStep, opts, TD_DESCRIPTOR);
}
