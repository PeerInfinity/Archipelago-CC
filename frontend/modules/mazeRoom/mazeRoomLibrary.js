/**
 * Maze substrate library — registry entry plus a place for any future
 * maze-substrate-specific library data (sprite hints, tile-specific
 * config, etc.).
 *
 * Cross-substrate item / obstacle definitions still live in
 * shared/procgen/library.js (logic_gate, colored keys/doors, etc.)
 * because any substrate could implement them. This file holds only
 * what is genuinely maze-specific.
 *
 * The registry entry composes its build-time adapter slots from
 * shared/procgen/adapterPrimitives.js. The maze "owns" most of the
 * primitive implementations (they live in mazeRoomEngine.js) but the
 * registry entry stays substrate-neutral in shape so any substrate
 * sharing tile-grid semantics can compose the same way.
 *
 * See docs/json/developer/procgen/substrate-registry.md for the full
 * entry contract (runtime fields and build-time slots).
 */

import {
    spatialCore,
    itemBasedPlacer,
    ruleGatePlacer,
    tileGridPathExtractor,
    tileGridSerializer,
    tileGridDeserializer,
} from '../shared/procgen/adapterPrimitives.js';
import {
    addFreeRow,
    captureTileGridLibraryEntry,
    instantiateTileGridLibraryEntry,
    instantiateTileGridLibraryEntryForSpecs,
    instantiateAtlasEntryForSpecs,
    lockExit,
    validateTileGridLibraryEntry,
    tileGridLibraryEntryRefusal,
} from './mazeLibraryEntry.js';
import { placedRoomLoss, readPlacedRoom } from './mazePlacedRoom.js';
import { mazeRegionLoss, readMazeWorld, writeMazeWorld } from './mazeWorldLoss.js';
import { mazeSaveLeavesOut, writeSavedMazeRoom } from './mazeSavedRoom.js';
import { LOSS_PLACES, libraryEntryLossSentence } from '../procgenPipeline/libraryEntryLoss.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import {
    generateConsumableTiles,
    consumableTilesActive,
} from '../shared/procgen/contentModules/consumableTileGen.js';
import { getPanelInstance } from './index.js';
import { describeMazeAction } from './mazeKeys.js';
import { drawMazeLoopQueue } from './mazeLoopQueue.js';
import { drawMazeCompositeRegion } from './mazeCompositeMap.js';
import {
    mazeDisplayRegionOf, mazeLayoutGraph, mazeLocationTiles, mazeRegionExtent,
} from './mazeRegionMapHooks.js';
import { tilePacksOfRooms } from './mazeTilePacks.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { TILE_GRID_SIDECAR_FIELDS, tileGridApLocationNames, tileGridApExitNames } from './mazeSerializer.js';
import { hazardsBlock } from './mazeHazardLaw.js';
import { mazeStepPrices } from './mazeQueuePrices.js';
import { mazeExitMark } from './mazeExitWords.js';
import { mazeExitNeverTaken, mazeExitOnArrival, mazeExitPassedBy } from './mazePitLanding.js';
import { mazeObstacleMemory } from './mazeObstacleMemory.js';
import { mazeCapacityAt } from './mazeLocationCapacity.js';
import { MAZE_CONCEPT_REALISATIONS } from './mazeConcepts.js';
import { MAZE_FEATURE_REALISATIONS } from './mazeFeatureEditHalf.js';
import {
    MAZE_CONTENT_ROLES, MAZE_DEFAULT_CONTENT_PACK, presentingPlaceFromRules, presentingRegionCore,
} from './mazeContent.js';
import { thingsRegionCore } from './mazeThings.js';
import {
    HAZARD_PLAN_FIELD, HAZARDS_KEY, hazardRegionParams, hazardsRegionCore, placePlannedHazards,
} from './mazeHazardsGen.js';
import { tileKindsRegionCore } from './mazeTileKindsGen.js';
import { MAZE_BIOME_KEY, MAZE_BIOME_SEED_KEY, TILE_KINDS_KEY, mazeBiomeRegionParams, regionBiomeOf } from './mazeRegionBiomes.js';
import { LOCATION_CAPACITY_KINDS } from '../procgenCore/locationCapacity.js';
import {
    DEFAULT_MAZE_PROCGEN_PARAMS,
    renderMazeProcgenParams,
    buildMazeLibraryRegionParams,
    renderMazeLibraryProcgenParams,
} from './mazeProcgenParams.js';

/**
 * Content-module pass (registry `applyContentModules` hook): stamp tile-grid
 * content onto a freshly-built maze world after the base maze + obstacle layout
 * is done. Two modules today: hazards, and X1's cross-game consumable tiles.
 * Mutates `world`; no-op when neither is requested. The generic engine calls
 * this unconditionally at both region-build sites — substrates without the hook
 * (bounce etc.) simply don't declare it, so the engine names no substrate.
 *
 * Gated per module to keep existing presets cost-free unless the caller opts
 * in. Hazards draw from `rng` at the same point the engine used to call
 * applyHazardModule, so hazard RNG ordering is preserved (byte-identical);
 * the consumable pass runs strictly AFTER hazards and draws nothing when
 * inactive, so enabling it can never perturb hazard placement.
 *
 * @param {object} world - target world (must have width/height/tiles)
 * @param {object} opts
 * Hazards come only from the world's hazard plan (⛓ HAZ-1/HAZ-2: its "what
 *   exists" packs offer hazard kinds, `mazeHazardsGen.js`), placed under the
 *   neutral law. There is no hazard option (⚖ the maintainer 2026-12-05 Q2: the old
 *   `enableHazards` switch is gone, with no compatibility code; HAZ-3 removed its channel).
 * @param {object|null} opts.consumableTileOpts - { consumableCount?,
 *   manaCount?, manaAmount?, pool?, countPerTile? } (X1); null/inactive = no-op
 * @param {{next:()=>number}} rng
 */
export function applyMazeContentModules(
    world,
    { consumableTileOpts = null } = {},
    rng,
) {
    applyHazards(world, rng);
    // X1 consumable tiles. Deliberately last and deliberately guarded by
    // consumableTilesActive: at the byte-inert defaults this returns
    // before touching `rng`, so the shared stream is identical to a
    // pre-X1 build and every existing preset regenerates byte-for-byte.
    if (consumableTilesActive(consumableTileOpts)) {
        generateConsumableTiles(world, consumableTileOpts, rng);
    }
}

/**
 * The hazard module: a world whose region core recorded a hazard PLAN (its "what exists" packs offer hazard shapes,
 * `mazeHazardsGen.js`) places from the plan under the neutral law; the plan is removed. No plan: nothing, no draw.
 */
function applyHazards(world, rng) {
    const plan = world[HAZARD_PLAN_FIELD] ?? null;
    if (!plan) return;
    delete world[HAZARD_PLAN_FIELD];
    placePlannedHazards(world, plan, rng);
}

const losses = new WeakMap();
/**
 * Registry field `libraryEntryLoss`: the room goes through the pair that writes and loads a finished world. A large room
 * takes a tenth of a second, so each payload is asked once; a library's payload is replaced by an edit, never changed.
 */
function libraryEntryLoss(entry) {
    const { payload } = entry;
    if (!losses.has(payload)) {
        losses.set(payload, placedRoomLoss(payload));
    }
    return losses.get(payload);
}
function withNothingLost(entry) {
    const loss = libraryEntryLoss(entry);
    if (loss) throw new Error(libraryEntryLossSentence(entry, loss, LOSS_PLACES.world));
    return entry;
}

export const substrateRegistryEntry = Object.freeze({
    // Identity / runtime
    id: 'maze',
    label: 'Maze',
    panelComponentType: 'mazeRoomPanel',
    loadRegionEvent: 'maze:loadRegion',
    exitOnArrival: mazeExitOnArrival,
    supportedFeatures: Object.freeze([
        'logic_gate',
        'colored_doors_and_keys',
        'nesw_exits',
        'region_topology_from_source',
        'arbitrary_ap_locations',
        'arbitrary_location_rules',
        'arbitrary_exit_rules',
    ]),
    // ⛓ CONTENT SETS S2 — the engine's deserializer, then the region's `things` copied back (`mazeThings.js`):
    // the engine copies named fields, so it would drop them.
    // ⛓ CONTENT SETS TILE-3 — and its placed tile kinds (`mazeTileKinds.js`), which the engine drops the same way.
    deserializeWorld: readMazeWorld,

    /**
     * ⛓⛓ CONCEPT LIBRARY T1 — **WHAT THE MAZE REALISES** (`mazeConcepts.js`;
     * the contract is `procgenCore/concepts.js`). `sword`/`swim` are pickups
     * (`mechanic`); `guardian`/`water` are `skin` gates — a planned rule that
     * is exactly `Has(sword)` / `Has(swim)`, in a world that names the concept
     * (`params.concepts`), is placed as a `guardian_gate_<n>` / `water_gate_<n>`
     * over the same rule gate, and painted as the concept.
     */
    //
    // ⛔ NO `libraryItems` for the concept items (T1, measured): top-down GRANTS
    // every in-mix substrate's `libraryItems` as free starting items
    // (`topDownSteps.grantedLibraryItems`), so declaring them here moved the two
    // shipped top-down presets' bytes with no concept named. A world that NAMES
    // an item concept gets its rows in its item library instead
    // (`presetRun.mergedItemLib`), which is inert for a concept-less world.
    conceptRealisations: MAZE_CONCEPT_REALISATIONS,
    // ⛓ CONTENT SETS C0 — the EDIT half of every feature concept (`procgenCore/featureConcepts.js`): payload fields,
    // the engine primitive named, link role, and the editor slots a later slice fills (`mazeFeatureEditHalf.js`;
    // the contract `procgenCore/editHalf.js`). Editor-facing only: the planner reads `conceptRealisations` above.
    featureRealisations: MAZE_FEATURE_REALISATIONS,
    // ⛓ CONTENT SETS R2 — the NAMES, colours and symbols of those realisations
    // come from content packs: this default pack (`frontend/packs/maze/`) is in
    // every world's stack, and a later pack that fills a role wins. The roles say
    // what a pack concept must supply; `mazeContent.js` reads them in a
    // PRESENTATION PASS after the engine returns (the build hooks below), so the
    // engine — in the Seedling derived-rule table's closure — stays logic only.
    defaultContentPack: MAZE_DEFAULT_CONTENT_PACK,
    contentRoles: MAZE_CONTENT_ROLES,

    /**
     * ⛓⛓⛓ EDITOR INTEGRATION W3 — **THE ROOM-EDITOR DECLARATION**
     * (the editor-integration plan §3.2). The maze's room editor is
     * not a panel: it is `lab.html`'s SET arm, hosted in `mazeProcgenLabPanel`.
     * `regionEditors.getRegionEditor('maze')` binds
     * `procgenLab/labRoomEditor` to this page and arm, and the whole
     * hand-off is the EXISTING `procgenLab:` vocabulary — a document in over
     * `load`, ONE room over `navigate ?source=set&room=n`, the folded document
     * out over `levelChanged`.
     *
     * ⛔ **THIS FILE MUST NOT IMPORT A PANEL**, which is exactly why the field
     * is DATA rather than a function: `mazeRoomLibrary.js` is `loadable: true`
     * in the generated capability matrix and is imported headless by the
     * reference generator and the `check-*.mjs` gates.
     *
     * ⚠ `page` IS NOT `id`. The registry id is `maze` and the lab page key
     * happens to match — but Seedling's are `flash_seedling` and `seedling`,
     * so the two are separate fields on purpose.
     */
    roomEditor: Object.freeze({ kind: 'lab', page: 'maze', arm: 'set' }),

    /**
     * ⛓⛓⛓ APWORLD EDITOR HUB H4b — **THE DOCUMENT ⇄ ROOM ROUND TRIP.**
     * `roomEditor` says WHICH editor opens a room; this says what that editor
     * wants handed IN when the room comes out of a `rules.json` document, and
     * how to read its save back into one. The hub
     * (`apworldEditor/regionRoundTrip.js`) resolves it through the registry and
     * imports no substrate module — the `compositeMap` precedent, and the same
     * ⚖ behind it.
     *
     * ⛔ **DATA, like the other two.** The implementation lives in
     * `mazeRegionRoundTrip.js` beside its imports (the engine, the serializer,
     * the library capture path, the compiler), so this file stays
     * `loadable: true` in the generated matrix.
     */
    regionRoundTrip: mazeRegionRoundTrip,

    /**
     * ⛓⛓⛓ APWORLD EDITOR HUB H3 — **THE COMPOSITE-MAP DECLARATION**
     * (⚖ user 2026-09-04: *"each substrate declares whether it supports map
     * rendering, and has a way to call the renderer. I don't want to hardcode
     * support for map rendering for specific substrates."*).
     *
     * `drawRegion(ctx, region, {offX, offY, regionSize, tilePx, colors})` paints
     * ONE cell of the composite grid. The shared renderer
     * (`procgenCore/compositeMapRenderer.js`) draws the grid, the connection
     * lines, the stub cells and the selection, and resolves each region's
     * painter THROUGH THIS SLOT — it names no substrate. Absent ⇒ the region
     * gets the generic box labelled with its own substrate id.
     *
     * ⛔ **DATA, like `roomEditor`**, and for the same reason: this file is
     * `loadable: true` in the generated capability matrix, so the painter lives
     * in `mazeCompositeMap.js` and takes `ctx` as a parameter. Nothing here
     * touches a DOM at module load.
     *
     * ⛓ region-map-maze-hooks — the Region Map's DATA hooks, as Seedling declares them (`mazeRegionMapHooks.js`, pure,
     * reading the sidecar's JSON payload): `regionExtent` (the level's `width` × `height`), `locationTiles` (each
     * item's `locationName` at its tile, each rope's event at its rope), `displayRegionOf` (a sub-region folds onto
     * its level: `atlas_region`, else the sidecar's `shared_world`; ⚖ "Fold, no dimming", 2026-11-27T17:24:33.938Z)
     * and `layoutGraph` (the exits, with the side each door is on). No `remoteLocationTiles`: a maze location is
     * always a tile of its own level's payload.
     */
    compositeMap: Object.freeze({
        drawRegion: drawMazeCompositeRegion,
        regionExtent: mazeRegionExtent,
        locationTiles: mazeLocationTiles,
        displayRegionOf: mazeDisplayRegionOf,
        layoutGraph: mazeLayoutGraph,
    }),

    // Action labelling (Q-a A8). How the maze says one shared actionQueue
    // entry out loud — `move E`, `wait`, `check Sword Room`. The ONE owner of
    // this wording: the panel's icon-row tooltips, loops' blockAnnotations and
    // a cross-substrate queue viewer all read it rather than each carrying a
    // copy. The `×n` suffix for a run-length folded entry is the CALLER's.
    // Lives in mazeKeys.js so this file stays DOM-free and panel-free.
    describeAction: (entry) => describeMazeAction(entry),

    // How a saved queue is drawn in the Loops panel: one sign per entry.
    savedQueue: Object.freeze({ draw: drawMazeLoopQueue }),

    // Runtime — playback. Returns the live panel's controller so the
    // bot can drive the visualizer directly. null when no panel mounted.
    getPlaybackController: () => getPanelInstance()?.getPlaybackController?.() ?? null,
    // Only the NES view has a clock. A view that opens later asks the panel (`standsStill`).
    standStill: (on) => getPanelInstance()?._nesView?.standStill(on),

    // Runtime — recording (M2 loops sole-persister protocol). Pull-and-
    // clear the last finalized visit recording; loops persists it only on
    // a successful Record-mode completion. null when no panel / no stash.
    takeLastRecording: () => getPanelInstance()?._takeLastRecording?.() ?? null,

    // Optional, beside it: the Loops queue ends inside a level, at the step now being told. The visit is closed there,
    // with no departure, so that `takeLastRecording` has it.
    closeVisitHere: () => getPanelInstance()?._closeVisitHere?.(),

    // Loop-mode capabilities: maze supports everything — all queue
    // action types, manual play, and saved-queue recording/replay.
    // `record`/`playback` are DECLARED (M2): the Record radio is offered
    // only where both are true. `instant` (M3) declares the substrate can
    // run a Playback/Bot block headlessly in one frame (maze drains its
    // replay queue synchronously); the per-block Instant toggle is offered
    // only where it's true.
    loopSupport: Object.freeze({
        queueActions: Object.freeze(['regionMove', 'locationCheck', 'explore']),
        manual: true,
        record: true,
        playback: true,
        instant: true,
        oneBlockPerSharedWorld: true,
        recordingNotSavedWhy: 'you left without walking through its door',
        stepPrices: mazeStepPrices,
        exitShut: mazeExitNeverTaken,
        exitPassedBy: mazeExitPassedBy,
        exitMark: mazeExitMark,
        openedCount: () => mazeObstacleMemory.list().length,
    }),

    // Cross-substrate sharing: participates in the shared-mana channel
    // (per-tile charging via the resourceChannels helpers), and asks
    // the loops queue to DELEGATE actions on manaEnabled maze regions
    // to the substrate's own tile-by-tile walker (the capability the
    // loops _shouldDelegateCurrentAction check reads — formerly a
    // hard-coded substrate === 'maze' branch).
    sharing: Object.freeze({
        mana: Object.freeze({ loopActionDelegation: true }),
    }),

    // Build-time adapters
    // ⛓ CONTENT SETS R2 — the engine, then `mazeContent.js`'s presentation pass
    // (concept rows' looks from `params.contentSet`).
    // ⛓ CONTENT SETS S2 — and the region's THING recorded on the world, with no position yet (`mazeThings.js`).
    // ⛓ CONTENT SETS GEN-1 — OUTERMOST: a region biome (`mazeRegionBiomes.js`) hands the engine its base and records
    //   the tile kinds to place (`mazeTileKindsGen.js`); any other biome passes through untouched.
    // ⛓ CONTENT SETS HAZ-1 — OUTERMOST: a region whose "what exists" packs offer hazard kinds records the hazard plan
    //   the content-module pass places from (`mazeHazardsGen.js`); any other region passes through untouched.
    generateRegionCore: hazardsRegionCore(
        tileKindsRegionCore(thingsRegionCore(presentingRegionCore(spatialCore))), DEFAULT_MAZE_PROCGEN_PARAMS),
    placeFromItems: itemBasedPlacer,
    placeFromRules: presentingPlaceFromRules(ruleGatePlacer),
    extractPathsAndObstacles: tileGridPathExtractor,
    serializeWorld: writeMazeWorld,
    // ⛓ PRESET SIDECARS D0 — what `serializeWorld` writes, declared beside the
    // serializer itself (`mazeSerializer.js`); `text_adventure` carries the
    // same object, and `check-sidecar-fields.mjs` holds the corpus to it.
    sidecarFields: TILE_GRID_SIDECAR_FIELDS,
    // ⛓ PRESET SIDECARS V0 — where the payload carries its AP names, so the
    // hub's validity report (`apworldEditor/sidecarIssues.js`) can hold them to
    // the document's region without naming this substrate. The exit list is
    // the engine's re-attached one; the atlas projection may DROP a colliding
    // crossing by name (`exit_tile_collision`), which the report then shows.
    apLocationNamesOf: tileGridApLocationNames,
    apExitNamesOf: tileGridApExitNames,
    // ⛓ APWORLD SUBSTRATE CHANGE C2 — how many locations a room holds at a
    // size (`mazeLocationCapacity.js`): an OPEN room's floor, of which the
    // gated ones may take the percolation share; `null` for a walled room.
    // The realiser sizes a room once from it and the Initialise form prints
    // the grown size (`procgenCore/locationCapacity.js`).
    locationCapacity: Object.freeze({ kind: LOCATION_CAPACITY_KINDS.TILES, capacityAt: mazeCapacityAt }),

    // Content-module pass (hazards). The generic engine calls this after the
    // base region build at both build sites; substrates that don't declare it
    // skip the pass, so the engine no longer names 'maze' there.
    applyContentModules: applyMazeContentModules,

    // --- Region-library content-source hooks (region-library F2) ---
    // maze is the tile/procedural library substrate: an entry stores the
    // serialized world geometry (payload only, carried_rules null) and
    // instantiation deserializes + re-extracts real exits/locations, so rules
    // can never go stale against the geometry. Instantiate draws NO rng (it
    // reuses the captured slot POSITIONS, keeping ③ deterministic — the plan's
    // rng-free-instantiate constraint, which is why v1 uses captured positions
    // rather than fresh placeFromRules even though open-q 5 confirmed the latter
    // works). See mazeLibraryEntry.js and substrate-registry.md.
    // ⚖ the maintainer 2026-12-22 — with the room's characters, objects and notes, which the engine's serializer doesn't know,
    // and with the rugs and pillars the finished file would give it.
    captureLibraryEntry: (region, meta) => captureTileGridLibraryEntry(region, meta, {
        serialize: writeSavedMazeRoom,
        extract: tileGridPathExtractor,
        substrate: 'maze',
    }),
    librarySaveLeavesOut: mazeSaveLeavesOut,
    instantiateLibraryEntry: (entry, ctx) => instantiateTileGridLibraryEntry(withNothingLost(entry), ctx, {
        deserialize: readPlacedRoom,
        extract: tileGridPathExtractor,
        substrate: 'maze',
    }),
    // Requirement-aware sphere placement (region-library F6c): relabels captured
    // openings onto the slot's child sides (mazeRequireSameWall OFF) at their
    // captured tiles (mazeRequireTileAlign OFF) + maps the node's items onto slots;
    // the engine overlays each child gate as an access_rule. Returns a full tile
    // region descriptor (buildSphereLibraryRegion branches on region shape). See
    // mazeLibraryEntry.js.
    instantiateLibraryEntryForSpecs: (entry, ctx) => instantiateTileGridLibraryEntryForSpecs(withNothingLost(entry), ctx, {
        deserialize: readPlacedRoom,
        extract: tileGridPathExtractor,
        substrate: 'maze',
    }),
    // ⛓ APWORLD SUBSTRATE CHANGE R6 — the hook's openings refusal, asked before
    //   it runs (the hub's library picker disables the entry in these words).
    libraryEntryRefusal: (entry, ctx) => tileGridLibraryEntryRefusal(entry, ctx, {
        deserialize: tileGridDeserializer,
        extract: tileGridPathExtractor,
        substrate: 'maze',
    }),
    // What a placed copy would lose (⚖ the maintainer 2026-12-19): asked by both growth modes and the APWorld Editor, which
    // pass over the room and say why. Both hooks above throw the same sentence when nobody asked.
    libraryEntryLoss,
    // The packs of a room's special tiles: the world's file names those it doesn't name anyway, so they have pictures.
    tilePacksOf: (payload) => tilePacksOfRooms([payload]),
    // The same question for a room already in the world (⚖ the maintainer 2026-12-19): asked by the pipeline's Compile and its
    // "Save to library", which stop.
    regionLoss: mazeRegionLoss,
    validateLibraryEntry: (entry) => validateTileGridLibraryEntry(entry, {
        deserialize: tileGridDeserializer,
    }),

    // --- Procgen Pipeline integration (mazeProcgenParams.js) ---
    // The panel defaults, the hazard controls, and the regionParams + controls
    // a SELECTED maze library entry reads (the two connection-strictness flags
    // above).
    defaultProcgenParams: DEFAULT_MAZE_PROCGEN_PARAMS,
    renderProcgenParams: renderMazeProcgenParams,
    buildLibraryRegionParams: buildMazeLibraryRegionParams,
    // ⛓ CONTENT SETS GEN-1 (⚖ the maintainer 2026-11-22: "controlled by the biome, and the generation settings"; Q8 "A per-room
    //   mix") — the world's maze biome (one id or a weighted list) and the tile numbers, each in regionParams ONLY when
    //   not the default (refused by name at settings time); `regionBiomeOf` is the pipeline's hook for a region whose
    //   spec names no biome (the mix picked by hash of the seed and the region id, no rng draw).
    // ⛓ CONTENT SETS HAZ-1 — and the hazard numbers (`hazards`) the same way: only when the world names a pack under
    //   "what exists" and a number is not the default (`mazeHazardsGen.hazardRegionParams`).
    buildRegionParams: (args) => ({ ...mazeBiomeRegionParams(args), ...hazardRegionParams(args, DEFAULT_MAZE_PROCGEN_PARAMS) }),
    regionBiomeOf,
    // The regionParams keys the drivers record in `procgen_metadata[p]` (`worldContent.recordedContentOf`); the mix's
    // seed with it, so a rebuilt world (an append) picks every room as before.
    recordedRegionParams: Object.freeze([MAZE_BIOME_KEY, MAZE_BIOME_SEED_KEY, TILE_KINDS_KEY, HAZARDS_KEY]),
    renderLibraryProcgenParams: renderMazeLibraryProcgenParams,

    // --- Region-atlas content-source hook (region-atlas Phase 6) ---
    // The THIRD capture contract: an atlas entry is a piece of a real game map,
    // so its payload is re-derivable geometry but its rules are AUTHORED and
    // ride in with the entry. Surplus exits are pruned (a real region has more
    // ways out than a sphere cell has sides) and locations keep their game
    // names. See mazeLibraryEntry.js + procgenPipeline/regionAtlasPool.js.
    instantiateAtlasEntryForSpecs: (entry, ctx) => instantiateAtlasEntryForSpecs(entry, ctx, {
        deserialize: tileGridDeserializer,
        extract: tileGridPathExtractor,
        substrate: 'maze',
    }),
    // The plan's lock on a door of a ready-made room (library or atlas), as `placeFromRules` writes one in a generated room.
    lockExit,
    // A free row at the bottom, for a room that locks and ways back cut in parts (`procgenPipeline/waysBack.js`).
    addFreeRow,
    // Do the room's moving hazards keep someone from an exit or a place? Asked before a way back is added (`waysBack.js`).
    hazardsBlock,
});

// Side-effect on import: register the maze substrate so any caller
// that imports this library can immediately dispatch via the registry.
// Idempotent — production also calls register() via mazeRoom/index.js's
// host hook, and tests that want a fresh registry call substrateRegistry
// .clear() in beforeEach. Putting registration here (rather than in
// procgenPipelineEngine.js) avoids a circular import between the
// pipeline engine and the maze library.
if (!substrateRegistry.has(substrateRegistryEntry.id)) {
    substrateRegistry.register(substrateRegistryEntry);
}
