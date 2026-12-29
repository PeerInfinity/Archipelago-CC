/**
 * procgenPipeline UI — two-section library picker, pipeline
 * parameters, a Generate button, a composited grid canvas, and a
 * collapsible compiled-rules JSON block.
 */

import { setPanelInstance, getModuleApis, PROCGEN_PIPELINE_LOAD_RULES } from './index.js';
import eventBus from '../../app/core/eventBus.js';
import {
    growMazeAsync,
    rebuildSphereTopology,
    buildRulesJson,
    stringifyRulesJson,
    getRegionExits,
    regionExitSides,
    buildRegionContract,
    regionLossRefusal,
    buildTopDownRegionContract,
    sphereRebuildRefusal,
    unreadableRoomsSentence,
    Grid,
    DEFAULT_SUBSTRATE_ID,
    discoveryModeConfig,
} from './procgenPipelineEngine.js';
// The sphere-growth pipeline steps + envelope serde live in the shared
// runner now; the panel delegates each step to it (no drift with the CLI).
import {
    SPHERE_STEPS, runStep, nextSphereStep, growConfigFrom,
    serializeEnvelope, importSphereEnvelope, detectCompleted,
    resolveSpheresPerBatch, truncateSphereWorld, appendSphere,
    SPHERE_EDIT_BINDING, sphereNodeKey, sphereUndoStep,
} from './sphereSteps.js';
import { sphereWorldProblem, unwinnableWorldSentence } from './spherePlanner.js';
import { sphereFillInLine } from './libraryFillIn.js';
import { changeKindRefusal, openedRoomsRefusal, roomsRefusal, unsaidSettingsSentence } from './openedRooms.js';
import { appendStop, attachTickedPacks, unloadableMapSentence } from './appendPacks.js';
import { leftOutSentence } from './libraryEntryLoss.js';
// The top-down pipeline steps live in their own shared runner (same pattern as
// sphereSteps): layout → realise (streamed) → finalize → compile.
import {
    TOPDOWN_STEPS, runTopDownStep, nextTopDownStep, buildTopDownEnvelope,
    TD_EDIT_BINDING, topDownUndoStep,
} from './topDownSteps.js';
// The layout editor's gestures are RECORDED OPS on the envelope, not in-place
// mutations: the panel pushes an edit (which applies it) and the step runner
// replays it after the step that produces the artifact it addresses, so the
// same world comes back from `config + seed + edits` in the panel, the CLI and
// a re-run — and undo is a pop. See layoutEdits.js.
import {
    pushLayoutEdit, popLayoutEdit, describeLayoutEdit, layoutEditStage,
    reRollCountFor,
} from './layoutEdits.js';
// The shuffled-spiral pipeline steps live in their own shared runner too (same
// harness as sphere/top-down): ① arrange → ② content [no-op] → ③ regions →
// ④ compile. Running all four reproduces the monolithic arrangeShuffledSpiral +
// buildRulesJson byte-for-byte (check-spiral-byteidentity.mjs).
import {
    SPIRAL_STEPS, runSpiralStep, nextSpiralStep, newSpiralEnvelope,
} from './spiralSteps.js';
// ⛓ APWORLD EDITOR HUB H3 — the composite map moved out. The GRID, the
// connection lines, the stub cell, the generic box and the click geometry are
// `procgenCore/compositeMapRenderer.js`; each substrate's own cell is its
// registry `compositeMap.drawRegion` declaration. ⛔ THIS PANEL NO LONGER
// IMPORTS `mazeRoom/` AT ALL — the maze painter's `TILE_WALL`/`getTile` went
// with it to `mazeRoom/mazeCompositeMap.js`.
import {
    TILE_PX, drawCompositeMap, resolveExitTilePositions, substrateArtToggle,
    canvasPointOf, cellAtPoint, cellOriginPx,
} from '../procgenCore/compositeMapRenderer.js';
import { gridOriginOf } from '../procgenCore/cellExtent.js';
import { reconstructResultFromSidecars, refusedRegionsNote } from './compositeMapDocument.js';
import { rulesWithPlacedMazeItems } from '../procgenCore/placedMazeItems.js';
import { DEFAULT_ITEMS, DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { regionRealiserKind } from '../procgenCore/substratePredicates.js';
import { substrateCards } from '../procgenCore/substrateCapabilities.js';
import { entriesInSubstrateOrder, inSubstrateOrder } from '../procgenCore/substrateOrder.js';
import {
    REGION_GENERATION_FIELDS, bagIntegerField, renderRegionGenerationForm,
} from '../procgenCore/regionGenerationForm.js';
import { activeSubstrateIds } from './sphereConfigHooks.js';
import { CONCEPTS, isConceptRow, realisationsOf } from '../procgenCore/concepts.js';
// ⛓ PROCGEN PIPELINE PRESETS P0 — every mode's run is ASSEMBLED in presetRun.js
// (pure functions of a panel-shaped state); the methods below that used to build
// a config in place are one-line callers over `this`, and the headless preset
// row calls the same functions.
import {
    panelDefaultParams, sourceSizedParams, pinnedGridKeys, TOPDOWN_GRID_KEYS,
    TOPDOWN_GRID_INPUT_MAX, GRID_GROWTH_INPUT_MAX,
    effectiveSubstrateMix, effectiveSubstrateQuotas,
    activeSubstrateDict, mergedItemLib, resolveVictoryItemId,
    substrateSphereCapable, librarySphereCapable, sphereRegionLibraries,
    sphereLibrarySubstrateIds, buildSphereConfig, buildSphereRun,
    buildSpiralRun, buildTopDownRun, buildGridRun, compileGridRun, worldContentStackOf, worldContentSubstrateIds,
    worldContentDocumentsOf,
} from './presetRun.js';
import {
    assertWorldNumbers, attachEnvelopeContent, browserPackIo, loadContentNotes, loadContentSet, loadSelectableContentPacks, pickedContentList,
} from './worldContent.js';
import { getRegionEditor, openRoomEditor, roomEditorKindOf } from './regionEditors.js';
import { createOpenRooms } from './openRooms.js';
import { leftWithoutCloseText, notOpenedText } from '../procgenLab/labOpeningTexts.js';
import { openPipelineRoom, regionFromPipelineSave } from './pipelineRoomEdit.js';
import { peekSphereStateSingleton } from '../sphereState/singleton.js';
import {
    SHIPPED_PRESETS, capturePresetState, applyPresetState,
    getPresetById, loadUserPresets, saveUserPreset, deleteUserPreset,
    restoredActivePresetId, groupShippedPresets, LS_PRESETS_KEY, droppedSubstratesWarning,
} from './presetDefs.js';
// Region-library (F3/F5) — the headless loader core (fetch/parse/validate served
// + ad-hoc libraries; selection → spiral config) plus the identity stamper the
// F5 capture-and-download path needs. All DOM/persistence chrome lives here.
import {
    loadServedIndex, loadServedLibrary, parseRegionLibrary,
    serializeLibrarySelection, resolveLibrarySelection,
} from './regionLibraryLoader.js';
import { stampLibraryIdentity, REGION_LIBRARY_SCHEMA_VERSION } from './regionLibraryValidator.js';
import { reportStorageWriteFailure } from '../../app/core/storageQuota.js';
import { confirmRulesLoad } from '../commonUI/otherWorldWarning.js';

const LS_KEY = 'procgenPipeline_params';
/** ⛓ CONTENT SETS R3 — the class of the Parameters section's content-set row (`_renderContentField`). */
export const CONTENT_FIELD_CLASS = 'procgen-pipeline-field procgen-pipeline-content';
// View preferences (toggle states etc.) live under a separate key so
// they don't churn the saved scenario state on every render.
const LS_VIEW_KEY = 'procgenPipeline_view';
// F5 "working library" (regions captured from the ③ view, pending export) —
// its own key so a capture doesn't churn the main params bundle.
const LS_WORKING_LIBRARY_KEY = 'procgenPipeline_workingLibrary';
// DEFAULT_PARAMS moved to presetRun.js (the headless row merges presets over it too).

const REGION_XP_EFFECT_OPTIONS = [
    { value: 'cost', label: 'Cost', disabled: false },
    { value: 'speed', label: 'Speed (v2)', disabled: true },
    { value: 'both', label: 'Both (v2)', disabled: true },
    { value: 'none', label: 'None', disabled: false },
];

const DISCOVERY_MODE_OPTIONS = [
    { value: 'follow', label: 'Same as loop mode' },
    { value: 'on', label: 'On' },
    { value: 'off', label: 'Off' },
];

const DEFAULT_SCENARIO = {
    // `victory` is the auto-completion-condition item — opt out by
    // removing it from the items pool. See library.js for details.
    // Duplicate pools (key_red: 2) work too since count gates landed
    // (a split instance gates on its cumulative count); distinct keys
    // are kept as the default for the friendlier two-color texture.
    items: { victory: 1, key_red: 1, key_blue: 1 },
    obstacles: { door_red: 1, door_blue: 1 },
};

/**
 * ⛓⛓ PRESET SIDECARS M1 — **THE PLAYER SLOT BOTH OF THIS PANEL'S ROUTES BUILD.**
 * Neither route is told a slot, so each takes its own default: top-down's
 * `_buildTDEnvelope` passes none to `layoutTopDown` (`playerId = '1'`) and
 * `buildTopDownEnvelope` reads `starting_items['1']` / `items['1']`; the sphere
 * import reaches `rebuildEnvelopeFromRulesJson` with none (`'1'`); and
 * `_applyGridDimsFromSource` sizes the grid off `regions['1']`. So the
 * hand-off answer speaks about THIS slot, whichever slot the hub sent — an
 * answer about slot 3's regions would describe a world the buttons do not
 * build. Named here, once, so the answer and its rows read one value; making
 * the routes build the carried slot is a pipeline feature, not this constant.
 */
export const HANDOFF_REALISED_SLOT = '1';

/**
 * ⛓ M1 — **THE TOP-DOWN ROUTE'S COST**, the clause the hand-off answer adds to
 * "TOP-DOWN FROM THIS": `layoutTopDown` rebuilds every region from the
 * `regions` block and never reads a sidecar, so the payloads a reader hands
 * over are not the ones the pipeline produces. The hub's door says the same
 * (`DOCUMENT_KEY_EDITORS.procgen_metadata.regionDoor.note`).
 */
export const HANDOFF_TOPDOWN_COST = 'which REGENERATES every sidecar payload from the regions '
    + 'block (new room geometry) — the payloads handed over are not kept';

/**
 * Group library entries by which of the selected substrates declare
 * each entry's `feature`. Pure function — exported for testing.
 *
 * Inputs:
 *   allEntries: [{ id, def, kind }] where def has a `feature` field.
 *   selectedEntries: substrate registry entries (each has
 *     `id` + `supportedFeatures: string[]`). Caller is expected to
 *     have filtered out entries with weight 0.
 *
 * Returns:
 *   {
 *     common: [{ id, def, kind }],         // supported by every selected
 *     substrateSpecific: [{ label, entries: [...] }],
 *                                          // supported by some-but-not-all,
 *                                          // grouped by supporter set
 *     unsupported: [...],                  // supported by none of the
 *                                          // selected (or all entries
 *                                          // when nothing is selected)
 *   }
 *
 * A concept row (`concepts.isConceptRow`, added by the world's concept list)
 * is supported by an entry that lists its `feature` OR realises its concept.
 *
 * When `selectedEntries` is empty, every entry falls into `unsupported`
 * (there's no selection to compare against). The UI hides the
 * unsupported group behind a toggle, so the empty-selection default is
 * "library appears empty until you pick a substrate."
 */
export function groupLibraryByFeature(allEntries, selectedEntries) {
    const groups = {
        common: [],
        substrateSpecific: [],
        unsupported: [],
    };
    if (selectedEntries.length === 0) {
        groups.unsupported = [...allEntries];
        return groups;
    }
    // Map of "supporters key" → bucket. The key is the sorted list of
    // supporter ids joined with '|', so two entries supported by the
    // same exact set merge into one labelled group.
    const specificMap = new Map();
    for (const entry of allEntries) {
        const feature = entry.def.feature;
        // ⛓ T0b — a row the WORLD'S concept list added (`isConceptRow`) is
        // also supported by every entry that REALISES that concept, so no
        // entry has to list `CONCEPT_ITEMS_FEATURE` for its concepts' items.
        const concept = isConceptRow(entry.def) ? entry.def.concept : null;
        const supporters = selectedEntries
            .filter((s) => (Array.isArray(s.supportedFeatures)
                && s.supportedFeatures.includes(feature))
                || (concept !== null && Object.hasOwn(realisationsOf(s), concept)))
            .map((s) => s.id)
            .sort();
        if (supporters.length === selectedEntries.length) {
            groups.common.push(entry);
        } else if (supporters.length === 0) {
            groups.unsupported.push(entry);
        } else {
            const key = supporters.join('|');
            if (!specificMap.has(key)) {
                const label = `${supporters.join(', ')} only`;
                specificMap.set(key, { label, entries: [] });
            }
            specificMap.get(key).entries.push(entry);
        }
    }
    groups.substrateSpecific = [...specificMap.values()]
        .sort((a, b) => a.label.localeCompare(b.label));
    return groups;
}

// Sphere-growth runs as a stepped pipeline. The tree build (2 Build tree)
// is subdivided into three editable sub-steps, so the pipeline has 6 steps.
// `completed` is the index of the last finished step (0..5; -1 = not started).
// Everything keys off these tables so adding/relabelling a step is one edit.
const SPHERE_STEP_LABELS = [
    '1 Plan', '2a Allocate', '2b Topology', '2c Items', '3 Build regions', '4 Compile',
];
const SPHERE_STEP_RUN_LABELS = [
    'Run 1 Plan', 'Run 2a Allocate', 'Run 2b Topology', 'Run 2c Items',
    'Run 3 Build regions', 'Run 4 Compile',
];
const SPHERE_LAST_STEP = SPHERE_STEP_LABELS.length - 1; // 5

// Top-down's four steps (the source rules.json is read-only, so there is no
// editable "plan" step). Same `completed` index convention (0..3; -1 = not
// started); the step indicator + actions key off these tables.
const TOPDOWN_STEP_LABELS = [
    '1 Layout', '2 Realise', '3 Finalize', '4 Compile',
];
const TOPDOWN_STEP_RUN_LABELS = [
    'Run 1 Layout', 'Run 2 Realise', 'Run 3 Finalize', 'Run 4 Compile',
];
const TOPDOWN_LAST_STEP = TOPDOWN_STEP_LABELS.length - 1; // 3

// Shuffled-spiral's four steps. Same `completed` index convention (0..3; -1 =
// not started). ② Content is a no-op for every current substrate (JtA's dataset
// lands there in Part 3) — there is no editing surface, so its block renders a
// "no content substrate" note.
const SPIRAL_STEP_LABELS = [
    '1 Arrange', '2 Content', '3 Regions', '4 Compile',
];
const SPIRAL_STEP_RUN_LABELS = [
    'Run 1 Arrange', 'Run 2 Content', 'Run 3 Regions', 'Run 4 Compile',
];
const SPIRAL_LAST_STEP = SPIRAL_STEP_LABELS.length - 1; // 3

export class ProcgenPipelineUI {
    static moduleApis = null;
    static setModuleApis(apis) { ProcgenPipelineUI.moduleApis = apis; }

    constructor(container, componentState) {
        this.container = container;
        /** The rooms this panel has open in the labs, one per lab at most. */
        this._labRooms = createOpenRooms();
        this.params = this._defaultParams();
        this.scenario = {
            items: { ...DEFAULT_SCENARIO.items },
            obstacles: { ...DEFAULT_SCENARIO.obstacles },
        };
        // Substrate weights for mixed-substrate generation. Map of
        // { [substrateId]: weight }. Empty → engine falls back to its
        // default ('maze' for both growMaze and topDownFromRulesJson),
        // matching pre-mixed-substrate behaviour. Used when
        // substrateMode === 'mix'.
        this.substrateMix = {};
        // Per-substrate region quotas for fixed-count generation.
        // Map of { [substrateId]: regionCount }. Used when
        // substrateMode === 'quotas'. growMaze stops once every
        // substrate's count has been reached (or earlier on
        // frontier-empty / pool-empty per stopOnPoolEmpty).
        this.substrateQuotas = {};
        // Which allocation strategy the substrate picker uses.
        // 'quotas' (default for new users) → fixed per-substrate
        // region counts. 'mix' → weighted-random sampling per region.
        // Top-down driver always uses the mix.
        this.substrateMode = 'quotas';
        // Region-library (F3) working selection: the RESOLVED docs the user has
        // ticked/loaded, each { source:'served'|'adhoc', file?, library, count }.
        // Persistence rides the hybrid shape (regionLibraryLoader
        // serializeLibrarySelection); served refs re-fetch on load into this list.
        this.regionLibraries = [];
        // ⛓ CONTENT SETS C3 — the world's loaded content set (`_loadWorldContent`); runtime only, never saved.
        this.contentSet = null;
        // The documents that set gives the world's substrates (`{<id>: document}`; null = not asked for yet), and what the
        // player is told about it. Both follow the choice (`_followContentChoice`); runtime only.
        this.contentDocuments = null;
        this._contentNotes = [];
        this._contentNotesEl = null;
        this._contentChoiceKey = null;
        // ⛓ CONTENT SETS R3 — the content picker's choices (`selectableContentPacks`, from packs.json). null = not
        // yet fetched; `_renderContentField` kicks the fetch on first render and re-renders when it lands.
        this._contentPackChoices = null;
        this._contentPackError = null;
        this._contentPackFetching = false;
        // Persisted `libraries` refs awaiting the async resolve kicked off by a
        // load/preset-apply. Held so a save during the (ms-long) fetch window
        // round-trips the untouched refs instead of clobbering them with an
        // empty regionLibraries. Cleared once resolution lands. See
        // _serializedLibraries / _setPersistedLibraries / _resolveRegionLibraries.
        this._pendingLibraryRefs = null;
        // Cached served-library index (region_library_files.json). null = not yet
        // fetched; [] = fetched-but-empty. _renderRegionLibrariesSubsection kicks
        // the fetch on first render and re-renders when it lands.
        this._servedLibraryIndex = null;
        this._servedLibraryError = null;
        this._servedLibraryFetching = false;
        // F5 capture: a session "working library" of regions saved from the ③
        // view / region editor, exportable as a committable library JSON file.
        // Persisted under LS_WORKING_LIBRARY_KEY.
        this.workingLibrary = { entries: [] };
        // View preference: when true, the Library subsection shows an
        // "Unsupported by selected substrates" group with library
        // entries no selected substrate declares. Default off so
        // selecting a substrate visibly narrows the library to what
        // it can use. Persisted under LS_VIEW_KEY.
        this.showUnsupportedLibrary = false;
        // Per-section collapsed state. Stable section IDs let the
        // user's preferences survive panel rebuilds and reloads.
        // Persisted via LS_VIEW_KEY alongside showUnsupportedLibrary.
        this.collapsedSections = new Set();
        // 'sphereGrowth' (default — the sphere-plan-first driver,
        // replacing gridGrowth as the default world-building mode per
        // sphere-driven-growth.md step 8) builds a fresh world from a
        // scenario pool with an exact sphere oracle. 'gridGrowth' is
        // the legacy pool-driven grower; 'topDown' realises an
        // existing rules.json as maze regions on a grid.
        this.mode = 'sphereGrowth';
        // Top-down's source rules.json (raw object) and a friendly
        // label used in the panel UI. null until the user picks a file
        // or copies in the currently-loaded rules.json.
        this.topDownSource = null;
        this.topDownSourceLabel = '';
        // Optional authoritative sphere log for top-down (§3). An array of
        // JSONL entries from a picked _sphere_log.jsonl; when set (or when
        // the source rules.json embeds a `sphere_log`), top-down attributes
        // wave + sphere_plan from it and emits driver 'top-down-sphere'.
        // null = plain 'top-down'. Like topDownSource, not persisted.
        this.topDownSphereLog = null;
        this.topDownSphereLogLabel = '';
        // Cache of the latest rules.json the frontend has loaded —
        // populated via stateManager:rawJsonDataLoaded. Lets the user
        // re-feed whatever's currently active without a file picker.
        this.loadedRulesJson = null;
        this.loadedRulesJsonLabel = '';
        // "Use currently-loaded rules.json / sphere log" checkboxes (top-down
        // source picker), checked by default: until the user browses a file, the
        // source/log is whatever the frontend currently has loaded. Browsing a
        // file unchecks the corresponding box. Session-only.
        this.useLoadedRules = true;
        this.useLoadedSphereLog = true;
        this.result = null;
        // A world loaded into the app, reconstructed for the map (see `result`).
        this.loadedMap = null;
        // Sphere-growth stepped-pipeline state (null until step 1 runs).
        // See _stepPlan / _renderSphereSteps. Session-only (not persisted).
        this._stepState = null;
        // Top-down stepped-pipeline state (null until step 1 Layout runs).
        // See _stepTDLayout / _renderTopDownSteps. Session-only.
        this._tdState = null;
        // Shuffled-spiral stepped-pipeline state (null until step 1 Arrange runs).
        // See _stepSpiralArrange / _renderSpiralSteps. Session-only.
        this._spiralState = null;
        // 2b Topology view mode: 'tree' (indented directory tree) or 'flat'
        // (numerical index order). Session-only view preference.
        this._topologyView = 'tree';
        // Composite-map interaction mode: 'edit' (click opens the region
        // editor), 'moveRegion' (click region → click cell to move/swap),
        // 'moveExit' (click a green square → click a side to move/swap). The
        // pending first-click selection lives in _mapSel. Session-only.
        this._mapMode = 'edit';
        this._mapSel = null;
        this.isGenerating = false;
        // Live generation progress (sphere mode): event-stream state +
        // the indicator element below the Generate button.
        this._progressState = null;
        this._progressEl = null;
        this.message = '';
        // Prominent post-generation warning (rendered red, on its own
        // line under the message) — e.g. sphere-growth quota fallback.
        this.warning = '';

        // Preset drop-down state: the user's saved presets (from the
        // dedicated presets localStorage key) and which preset the panel
        // currently reflects. null = "Custom". Any edit gesture clears
        // the selection (every change handler saves via
        // _saveToLocalStorage, which resets it unless the save came from
        // a preset apply).
        this.userPresets = loadUserPresets(localStorage);
        this.activePresetId = null;
        // ⛓ F1: the grid keys (`gridWidth`/`gridHeight`) the user typed into
        // since the grid was last sized automatically — a top-down "Save as…"
        // keeps (pins) only these (`capturePresetState`). Reset by every
        // automatic sizing to the active preset's pinned keys (the axes it
        // left alone), so re-saving a pinned preset keeps its pin. NOT
        // persisted: every reload re-derives it from the restored active
        // preset, and the reload's source adoption resizes every other axis
        // (so a Custom hand-edit is gone from the inputs too).
        this._handEditedGridKeys = new Set();

        this.rootElement = document.createElement('div');
        this.rootElement.className = 'procgen-pipeline-panel';
        // ⛓ T1 — the live instance on its element, as the APWorld hub's own
        //   (`apworldEditorUI.js`): the in-app row that drives this panel's
        //   top-down reads the compiled document off it.
        this.rootElement.__panel = this;
        setPanelInstance(this);
        this._loadFromLocalStorage();
        this._loadViewFromLocalStorage();
        this._loadWorkingLibraryFromLocalStorage();
        // Subscribe through the raw eventBus so the panel sees raw-
        // json-loaded events even when constructed before the module's
        // initialize() has wired up apis. Same workaround the maze
        // panel uses (procgen-player.md "Substrate adapter contract:
        // addendum from the smoke test").
        const handler = (data) => {
            if (!data?.rawJsonData) return;
            this.loadedRulesJson = data.rawJsonData;
            this.loadedRulesJsonLabel = data.source || data.selectedPlayerInfo?.playerName || 'currently loaded';
            // "Use currently-loaded rules.json" checked (default) → adopt it as the
            // top-down source as soon as it's available.
            if (this.useLoadedRules) this._applyLoadedRules();
            // If the loaded rules.json carries preset_sidecars,
            // reconstruct a Grid so the composite-view canvas paints
            // all regions side-by-side (`loadedMap`). The panel's own
            // generation (`this.result`) is KEPT: the map shows whichever
            // came last, the exports always act on the generation.
            // A picture only (no edit or export starts from `loadedMap`), so its maze cells hold the placed items.
            const slot = Object.keys(data.rawJsonData.preset_sidecars ?? {})[0] ?? '1';
            const reconstructed = reconstructResultFromSidecars(rulesWithPlacedMazeItems(data.rawJsonData, slot));
            if (reconstructed) this._showLoaded(reconstructed);
            // ⛓ C1 — a region its substrate refused is not drawn; say which.
            const refusedNote = refusedRegionsNote(reconstructed);
            if (refusedNote) this.message = refusedNote;
            this.render();
        };
        eventBus.subscribe('stateManager:rawJsonDataLoaded', handler, 'procgenPipeline');
        this._unsubRawJsonLoaded = () => eventBus.unsubscribe(
            'stateManager:rawJsonDataLoaded', handler, 'procgenPipeline',
        );
        // The sphere log loads asynchronously into sphereState (after the panel's
        // first render), so re-render when it lands/clears — otherwise the
        // top-down source picker shows "(no sphere log)" until an unrelated
        // re-render corrects it. _resolveTopDownSphereLog reads the live log.
        const sphereLogHandler = () => this.render();
        eventBus.subscribe('sphereState:dataLoaded', sphereLogHandler, 'procgenPipeline');
        eventBus.subscribe('sphereState:dataCleared', sphereLogHandler, 'procgenPipeline');
        this._unsubSphereLog = () => {
            eventBus.unsubscribe('sphereState:dataLoaded', sphereLogHandler, 'procgenPipeline');
            eventBus.unsubscribe('sphereState:dataCleared', sphereLogHandler, 'procgenPipeline');
        };
        /**
         * ⛓⛓⛓ APWORLD EDITOR HUB slice H5 — **THE WORKING-COPY HAND-OFF.**
         * `procgenPipeline:loadRules {jsonData, source}` is the door the hub's
         * `procgen_metadata` row opens: a panel in the SAME app needs no lab
         * protocol (H4c's rule), just `ui:activatePanel` and a named event.
         *
         * ⛔ **IT IS NOT `stateManager:rawJsonDataLoaded`, AND THAT DISTINCTION
         * IS THE ⚖.** The handler above adopts whatever the APP has loaded —
         * APPLIED state. This one adopts a WORKING COPY that exists only in the
         * editor's session and may never be applied at all (plan §1: *"Linked
         * editors open from the WORKING COPY"*). So it turns the "Use
         * currently-loaded rules.json" checkbox OFF: leaving it on would let the
         * next app-wide load silently replace the document the person handed
         * over, with no gesture of theirs in between.
         */
        const handoffHandler = (ev) => {
            if (!ev?.jsonData) return;
            // ⛓ M1 — `player`, the slot the hub had selected, rides along so
            //   the answer can say when it is NOT the slot the routes build.
            this._adoptHandoffRules(ev.jsonData, typeof ev.source === 'string' ? ev.source : null,
                ev.player ?? null);
        };
        eventBus.subscribe(PROCGEN_PIPELINE_LOAD_RULES, handoffHandler, 'procgenPipeline');
        this._unsubHandoff = () => eventBus.unsubscribe(
            PROCGEN_PIPELINE_LOAD_RULES, handoffHandler, 'procgenPipeline',
        );
        this.render();
    }

    get apis() { return ProcgenPipelineUI.moduleApis || getModuleApis(); }

    getRootElement() { return this.rootElement; }
    destroy() {
        if (this._unsubRawJsonLoaded) { this._unsubRawJsonLoaded(); this._unsubRawJsonLoaded = null; }
        if (this._unsubSphereLog) { this._unsubSphereLog(); this._unsubSphereLog = null; }
        if (this._unsubHandoff) { this._unsubHandoff(); this._unsubHandoff = null; }
        // ⛓ A lab must not wait for a panel that is gone (its own load buttons would stay refused)
        this._closeLabRooms();
        setPanelInstance(null);
    }
    onPanelShow() { this.render(); }
    onPanelResize() {}

    render() {
        this._dropLabRoomsOffGrid();
        this.rootElement.innerHTML = '';
        // Preset bar, mode toggle and the Generate-button row stay
        // unwrapped — they anchor the panel and shouldn't be foldable.
        // Everything else is wrapped in an accordion section so users
        // can hide sections they aren't actively using. Per-section
        // state lives in this.collapsedSections.
        this.rootElement.appendChild(this._renderPresetBar());
        this.rootElement.appendChild(this._renderModeToggle());
        // Scenario Pool: Substrates subsection always visible; Library
        // and Counts subsections grid-growth-only (the scenario pool
        // is a grid-growth concept — top-down's items come from its
        // source rules.json).
        this.rootElement.appendChild(this._renderCollapsibleSection(
            'scenario', 'Scenario Pool', this._renderScenarioPicker(),
        ));
        if (this.mode === 'topDown') {
            this.rootElement.appendChild(this._renderCollapsibleSection(
                'topdown-source', 'Top-down source', this._renderTopDownSourcePicker(),
            ));
        }
        this.rootElement.appendChild(this._renderCollapsibleSection(
            'parameters', 'Parameters', this._renderParams(),
        ));
        this.rootElement.appendChild(this._renderActions());
        if (this.mode === 'sphereGrowth' && this._stepState) {
            this.rootElement.appendChild(this._renderCollapsibleSection(
                'sphere-pipeline', 'Sphere pipeline', this._renderSphereSteps(),
            ));
        }
        if (this.mode === 'topDown' && this._tdState) {
            this.rootElement.appendChild(this._renderCollapsibleSection(
                'topdown-pipeline', 'Top-down pipeline', this._renderTopDownSteps(),
            ));
        }
        if (this.mode === 'shuffledSpiral' && this._spiralState) {
            this.rootElement.appendChild(this._renderCollapsibleSection(
                'spiral-pipeline', 'Spiral pipeline', this._renderSpiralSteps(),
            ));
        }
        this.rootElement.appendChild(this._renderCollapsibleSection(
            'stats', 'Stats', this._renderStats(),
        ));
        this.rootElement.appendChild(this._renderGrid());
        this.rootElement.appendChild(this._renderCollapsibleSection(
            'compiled', 'Compiled output', this._renderCompiled(),
        ));
    }

    /**
     * Wrap content in an accordion-style section with a clickable
     * header that toggles between expanded and collapsed. Per-section
     * collapse state lives in this.collapsedSections (a Set of IDs)
     * and persists via _saveViewToLocalStorage. Mirrors the maze
     * panel's collapsible pattern.
     *
     * @param {string} sectionId - Stable ID for persistence (e.g. 'scenario').
     * @param {string} titleText - Header label.
     * @param {HTMLElement} contentEl - The section's content node.
     * @returns {HTMLElement} The wrapper.
     */
    _renderCollapsibleSection(sectionId, titleText, contentEl) {
        const isCollapsed = this.collapsedSections.has(sectionId);
        const wrap = document.createElement('div');
        wrap.className = `procgen-pipeline-collapsible ${isCollapsed ? 'is-collapsed' : 'is-expanded'}`;
        wrap.dataset.sectionId = sectionId;

        const header = document.createElement('div');
        header.className = 'procgen-pipeline-collapsible-header';
        const indicator = document.createElement('span');
        indicator.className = 'procgen-pipeline-collapsible-indicator';
        indicator.textContent = isCollapsed ? '▶' : '▼';
        const title = document.createElement('span');
        title.className = 'procgen-pipeline-collapsible-title';
        title.textContent = titleText;
        header.appendChild(indicator);
        header.appendChild(title);
        header.addEventListener('click', () => {
            if (this.collapsedSections.has(sectionId)) {
                this.collapsedSections.delete(sectionId);
            } else {
                this.collapsedSections.add(sectionId);
            }
            this._saveViewToLocalStorage();
            this.render();
        });
        wrap.appendChild(header);

        if (!isCollapsed && contentEl) {
            const body = document.createElement('div');
            body.className = 'procgen-pipeline-collapsible-body';
            body.appendChild(contentEl);
            wrap.appendChild(body);
        }
        return wrap;
    }

    // --- Preset bar ---

    /**
     * Drop-down at the top of the panel selecting a shipped or user
     * preset (presetDefs.js). Selecting one is an explicit gesture: it
     * overwrites the panel setup, auto-saves, and re-renders — no
     * confirm. Any subsequent edit flips the selection back to
     * "Custom" (via _saveToLocalStorage clearing activePresetId).
     */
    _renderPresetBar() {
        const section = document.createElement('div');
        section.className = 'procgen-pipeline-presets';
        const title = document.createElement('div');
        title.className = 'procgen-pipeline-section-title';
        title.textContent = 'Preset';
        section.appendChild(title);

        const row = document.createElement('div');
        row.className = 'procgen-pipeline-presets-row';

        const select = document.createElement('select');
        select.className = 'procgen-pipeline-preset-select';
        const customOpt = document.createElement('option');
        customOpt.value = '';
        customOpt.textContent = 'Custom';
        select.appendChild(customOpt);
        const addGroup = (label, presets) => {
            if (presets.length === 0) return;
            const group = document.createElement('optgroup');
            group.label = label;
            for (const p of presets) {
                const opt = document.createElement('option');
                opt.value = p.id;
                opt.textContent = p.label;
                if (p.description) opt.title = p.description;
                group.appendChild(opt);
            }
            select.appendChild(group);
        };
        // Shipped presets grouped by pipeline mode (⚖ user 2026-09-16, Q3).
        for (const [label, presets] of groupShippedPresets(SHIPPED_PRESETS)) addGroup(label, presets);
        addGroup('User', this.userPresets);
        select.value = this.activePresetId ?? '';
        // A stale persisted id (e.g. the preset was deleted) falls back
        // to Custom rather than showing a blank control.
        if (select.value !== (this.activePresetId ?? '')) select.value = '';
        select.addEventListener('change', () => {
            if (select.value) {
                this._applyPreset(select.value);
            } else {
                this.activePresetId = null;
                this._saveToLocalStorage();
                this.render();
            }
        });
        row.appendChild(select);

        row.appendChild(this._btn('Save as…', () => {
            const label = window.prompt('Preset name:');
            if (label == null) return;
            let saved;
            try {
                saved = saveUserPreset(
                    localStorage, label,
                    capturePresetState({ ...this, libraries: this._serializedLibraries() },
                        { handEditedGridKeys: [...this._handEditedGridKeys] }),
                );
            } catch (e) {
                // A full origin used to throw out of this click handler (plan §37.7.5).
                reportStorageWriteFailure({ key: LS_PRESETS_KEY, error: e, owner: 'Procgen Pipeline presets' });
                this.message = `ERROR: preset "${label.trim()}" was NOT saved: ${e.message}`;
                this.render();
                return;
            }
            if (!saved) {
                this.message = 'ERROR: preset name must contain letters or digits.';
                this.render();
                return;
            }
            this.userPresets = saved.presets;
            this.activePresetId = saved.id;
            this._saveToLocalStorage({ fromPreset: true });
            this.message = `Preset "${label.trim()}" saved.`;
            this.render();
        }));

        const isUserPreset = (this.activePresetId ?? '').startsWith('user:');
        const deleteBtn = this._btn('Delete', () => {
            const preset = getPresetById(this.activePresetId, this.userPresets);
            if (!preset) return;
            if (!window.confirm(`Delete preset "${preset.label}"?`)) return;
            try {
                this.userPresets = deleteUserPreset(localStorage, preset.id);
            } catch (e) {
                reportStorageWriteFailure({ key: LS_PRESETS_KEY, error: e, owner: 'Procgen Pipeline presets' });
                this.message = `ERROR: preset "${preset.label}" was NOT deleted: ${e.message}`;
                this.render();
                return;
            }
            this.activePresetId = null;
            this._saveToLocalStorage();
            this.message = `Preset "${preset.label}" deleted.`;
            this.render();
        });
        deleteBtn.disabled = !isUserPreset;
        deleteBtn.title = isUserPreset
            ? 'Delete the selected user preset'
            : 'Only user presets can be deleted';
        row.appendChild(deleteBtn);

        const resetBtn = this._btn('Reset panel', () => this._resetPanel());
        resetBtn.classList.add('procgen-pipeline-reset-panel');
        resetBtn.title = 'Put the whole setup back as a fresh panel has it: sphere growth, default parameters '
            + 'and scenario, no substrates or libraries chosen, preset Custom. Saved presets are kept.';
        row.appendChild(resetBtn);

        section.appendChild(row);
        return section;
    }

    /**
     * Overwrite the panel setup with a preset and auto-save. Clears
     * the generation result and stepped-pipeline state — a preset is a
     * "fresh setup" gesture, so stale step envelopes from the previous
     * params must not survive it.
     */
    _applyPreset(id) {
        const preset = getPresetById(id, this.userPresets);
        if (!preset) return;
        const next = applyPresetState(preset.state, {
            defaults: this._defaultParams(),
            hasSubstrate: (sid) => substrateRegistry.has(sid),
            current: this,
        });
        // ⛓ C2: a top-down preset's grid follows the present source on every
        // axis the preset does not pin — the rule buildRunFromState applies to
        // the same bundle headless. (applyPresetState rebuilds params from the
        // defaults, 3×3, which alone discarded the grid adoption had derived.)
        this.params = next.mode === 'topDown' && this.topDownSource
            ? sourceSizedParams(next.params, this.topDownSource,
                { pinned: pinnedGridKeys(preset.state?.params) })
            : next.params;
        this._handEditedGridKeys = new Set(pinnedGridKeys(preset.state?.params));
        this.scenario = next.scenario;
        this.substrateMix = next.substrateMix;
        this.substrateQuotas = next.substrateQuotas;
        this.substrateMode = next.substrateMode;
        this.mode = next.mode;
        this._setPersistedLibraries(next.libraries);
        this.result = null;
        this._stepState = null;
        this._tdState = null;
        this._spiralState = null;
        this.warning = next.droppedSubstrates.length ? droppedSubstratesWarning(next.droppedSubstrates) : '';
        this.activePresetId = id;
        this._saveToLocalStorage({ fromPreset: true });
        this.message = `Preset "${preset.label}" applied.`;
        this.render();
    }

    /**
     * "Reset panel": the whole setup back to a fresh panel's (the constructor's
     * defaults) and auto-saved, the result and any stepped run dropped. User
     * presets are kept. (⚖ the user, 2026-10-10: a tutorial that changes the
     * panel ends by resetting it — so it needs one control that does.) Unlike
     * the Parameters section's "Reset Defaults", which resets only the
     * parameters and the scenario.
     */
    _resetPanel() {
        this.mode = 'sphereGrowth';
        this.params = this._defaultParams();
        this._handEditedGridKeys = new Set();
        this.scenario = {
            items: { ...DEFAULT_SCENARIO.items },
            obstacles: { ...DEFAULT_SCENARIO.obstacles },
        };
        this.substrateMix = {};
        this.substrateQuotas = {};
        this.substrateMode = 'quotas';
        this._setPersistedLibraries([]);
        this.useLoadedRules = true;
        this.useLoadedSphereLog = true;
        this._applyLoadedRules();
        this.result = null;
        this._stepState = null;
        this._tdState = null;
        this._spiralState = null;
        this.warning = '';
        this.activePresetId = null;
        this._saveToLocalStorage();
        this.message = 'Panel reset to its defaults.';
        this.render();
    }

    // --- Mode toggle ---

    _renderModeToggle() {
        const section = document.createElement('div');
        section.className = 'procgen-pipeline-mode';
        const title = document.createElement('div');
        title.className = 'procgen-pipeline-section-title';
        title.textContent = 'Mode';
        section.appendChild(title);

        const row = document.createElement('div');
        row.className = 'procgen-pipeline-mode-row';
        for (const [value, label] of [
            ['gridGrowth', 'Grid growth (build from a scenario pool)'],
            ['sphereGrowth', 'Sphere growth (plan spheres, grow waves)'],
            ['shuffledSpiral', 'Shuffled spiral (zones laid out from center)'],
            ['topDown', 'Top-down (realise an existing rules.json)'],
        ]) {
            const btn = document.createElement('label');
            btn.className = 'procgen-pipeline-mode-option';
            const input = document.createElement('input');
            input.type = 'radio';
            input.name = 'procgen-pipeline-mode';
            input.value = value;
            input.checked = this.mode === value;
            input.addEventListener('change', () => {
                this.mode = value;
                this.result = null;
                this.message = '';
                this._saveToLocalStorage();
                this.render();
            });
            const span = document.createElement('span');
            span.textContent = label;
            btn.appendChild(input);
            btn.appendChild(span);
            row.appendChild(btn);
        }
        section.appendChild(row);
        return section;
    }

    // --- Top-down source picker ---

    // Adopt the frontend's currently-loaded rules.json as the top-down source
    // (the "Use currently-loaded rules.json" checkbox / the rawJsonDataLoaded
    // event when that box is checked). No-op when nothing is loaded yet.
    /**
     * ⛓⛓⛓ H5 — **ADOPT A HANDED-OVER DOCUMENT, AND SAY WHAT CAN BE DONE WITH
     * IT.** Three answers, and each one is DERIVED rather than typed:
     *
     *   · **"append a sphere"** — `sphereRebuildRefusal` (the engine's own
     *     precondition check, sharing the exact strings
     *     `rebuildEnvelopeFromRulesJson` throws) returns null, so
     *     `importSphereEnvelope` would reconstruct an append-ready envelope.
     *   · **"top-down from this"** — it would not, but the document names
     *     regions for this slot, which is all `layoutTopDown` reads. ⛔ The
     *     engine's refusal is QUOTED in the sentence rather than summarised:
     *     "zone world" is one of four reasons and the other three are not it.
     *   · **nothing** — no regions for the slot, so neither driver has an
     *     input. Named, not silent.
     *
     * ⛔ The mode is switched to `topDown` because that is the mode whose
     * source picker SHOWS the adopted document; a panel that adopted a document
     * into a picker the person cannot see would be reporting an intake nobody
     * could act on.
     */
    _adoptHandoffRules(jsonData, source, carriedPlayer = null) {
        this.useLoadedRules = false;
        this.topDownSource = jsonData;
        this.topDownSourceLabel = source ? `hand-off (${source})` : 'hand-off';
        this._applyGridDimsFromSource(jsonData);
        this.mode = 'topDown';
        // ⛓ M1 — the painted map is UNCHANGED: the document's first sidecar
        //   slot, which is slot 1 wherever the document carries one. A
        //   per-player export that carries only its own slot (the four-player
        //   fixture's P2–P4) paints that slot, and there the answer says
        //   nothing can be built for slot 1.
        const reconstructed = reconstructResultFromSidecars(jsonData);
        if (reconstructed) this._showLoaded(reconstructed);
        this.message = this._handoffAnswer(jsonData, carriedPlayer);
        this.render();
    }

    /**
     * ⛓ The sentence `_adoptHandoffRules` prints — separated so a row can ask
     * for it without driving a render.
     *
     * ⛓⛓ PRESET SIDECARS M1 — **IT SPEAKS ABOUT THE SLOT THE ROUTES BUILD**
     * (`HANDOFF_REALISED_SLOT`), never the slot the hub had selected: that one
     * (`carriedPlayer`, the hand-off payload's `player`) is NAMED first when it
     * differs, with both region counts, so a reader who sent slot 3 learns the
     * buttons build slot 1 before reading what they would build. No slot
     * carried, or the same slot ⇒ the sentence H5 printed. And the top-down
     * answer names its COST (`HANDOFF_TOPDOWN_COST`).
     *
     * @param {object} jsonData the handed-over document
     * @param {string|number|null} [carriedPlayer] the slot the hand-off came from
     */
    _handoffAnswer(jsonData, carriedPlayer = null) {
        const playerId = HANDOFF_REALISED_SLOT;
        const countOf = (slot) => {
            const regions = jsonData?.regions?.[slot];
            return regions && typeof regions === 'object' ? Object.keys(regions).length : 0;
        };
        const regionCount = countOf(playerId);
        const refusal = sphereRebuildRefusal(jsonData, { playerId, taken: true })
            ?? unloadableMapSentence((jsonData.procgen_metadata[playerId].sphere_tree.nodes ?? []).map((n) => n.substrate), { handedOver: true })
            ?? roomsRefusal((jsonData.procgen_metadata[playerId].sphere_tree.nodes ?? []).map((n) => n.substrate), 'handOver');
        const carried = carriedPlayer == null ? null : String(carriedPlayer);
        const adopted = `Adopted ${this.topDownSourceLabel}`;
        const lead = carried !== null && carried !== playerId
            ? `${adopted}, sent from player ${carried} (${countOf(carried)} source regions) — but `
                + `both of this panel's routes build player slot ${playerId} only, so this is `
                + `about player ${playerId}: `
            : null;
        if (!refusal) {
            return `${lead ?? `${adopted}: `}this is a sphere-grown world — `
                + 'you can APPEND A SPHERE to it (Load envelope / rules.json in sphere mode), '
                + `or realise it top-down (${regionCount} source regions).`;
        }
        if (regionCount > 0) {
            return `${lead ?? `${adopted}: `}TOP-DOWN FROM THIS `
                + `(${regionCount} source regions), ${HANDOFF_TOPDOWN_COST}. `
                + `It cannot be appended to — ${refusal}`;
        }
        return `${lead ?? `${adopted}, but `}NOTHING can be built from it: it names `
            + `no regions for player ${playerId}, so top-down has no source, and it cannot be `
            + `appended to either — ${refusal}`;
    }

    _applyLoadedRules() {
        if (!this.loadedRulesJson) return;
        this.topDownSource = this.loadedRulesJson;
        this.topDownSourceLabel = `loaded (${this.loadedRulesJsonLabel})`;
        this._applyGridDimsFromSource(this.loadedRulesJson);
    }

    // A small inline checkbox + label (used by the source picker's two
    // "Use currently-loaded …" toggles). onChange receives the new checked state.
    _renderInlineCheckbox(label, checked, onChange, { title = '' } = {}) {
        const wrap = document.createElement('label');
        wrap.className = 'procgen-pipeline-use-loaded';
        if (title) wrap.title = title;
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.addEventListener('change', () => onChange(cb.checked));
        wrap.appendChild(cb);
        wrap.appendChild(document.createTextNode(` ${label}`));
        return wrap;
    }

    _renderTopDownSourcePicker() {
        const section = document.createElement('div');
        section.className = 'procgen-pipeline-source';
        // Title supplied by the collapsible wrapper in render().

        const row = document.createElement('div');
        row.className = 'procgen-pipeline-source-row';

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.json,application/json';
        fileInput.className = 'procgen-pipeline-source-input';
        fileInput.addEventListener('change', async () => {
            const file = fileInput.files?.[0];
            if (!file) return;
            // Browsing a file overrides the currently-loaded rules.json.
            this.useLoadedRules = false;
            try {
                const text = await file.text();
                const parsed = JSON.parse(text);
                this.topDownSource = parsed;
                this.topDownSourceLabel = file.name;
                this._applyGridDimsFromSource(parsed);
                this.message = `Loaded source: ${file.name}`;
            } catch (e) {
                this.topDownSource = null;
                this.topDownSourceLabel = '';
                this.message = `ERROR parsing ${file.name}: ${e.message}`;
            }
            this.render();
        });
        row.appendChild(fileInput);

        // Quick path: use whatever rules.json the frontend currently has loaded
        // (via Presets panel or ?game= URL). Checked by default; browsing a file
        // unchecks it. Unchecking drops the loaded source so the user can browse.
        row.appendChild(this._renderInlineCheckbox(
            'Use currently-loaded rules.json',
            this.useLoadedRules,
            (checked) => {
                this.useLoadedRules = checked;
                if (checked) {
                    this._applyLoadedRules();
                    this.message = this.loadedRulesJson ? 'Using currently-loaded rules.json' : '';
                } else if (this.topDownSource === this.loadedRulesJson) {
                    this.topDownSource = null;
                    this.topDownSourceLabel = '';
                }
                this.render();
            },
            {
                title: this.loadedRulesJson ? ''
                    : 'Load any preset (Presets panel) or open a ?game= URL first.',
            },
        ));

        const status = document.createElement('span');
        status.className = 'procgen-pipeline-source-status';
        status.textContent = this.topDownSource
            ? `Loaded: ${this.topDownSourceLabel}`
            : '(no source loaded)';
        row.appendChild(status);

        if (this.topDownSource) {
            const clearBtn = this._btn('Clear', () => {
                this.topDownSource = null;
                this.topDownSourceLabel = '';
                this.topDownSphereLog = null;
                this.topDownSphereLogLabel = '';
                // Clearing is explicit — don't immediately re-adopt the loaded
                // rules.json/log (uncheck both "use currently-loaded" boxes).
                this.useLoadedRules = false;
                this.useLoadedSphereLog = false;
                this.result = null;
                this.message = '';
                this.render();
            });
            row.appendChild(clearBtn);
        }

        section.appendChild(row);

        // Sphere-log row: an authoritative _sphere_log.jsonl to attribute
        // wave + sphere_plan from (driver 'top-down-sphere'). The source's
        // embedded `sphere_log` is used automatically when present, so this
        // picker is only needed for a separate log file.
        const logRow = document.createElement('div');
        logRow.className = 'procgen-pipeline-source-row';

        const logInput = document.createElement('input');
        logInput.type = 'file';
        logInput.accept = '.jsonl,.json,application/json';
        logInput.className = 'procgen-pipeline-source-input';
        logInput.addEventListener('change', async () => {
            const file = logInput.files?.[0];
            if (!file) return;
            // Browsing a file overrides the currently-loaded sphere log.
            this.useLoadedSphereLog = false;
            try {
                const text = await file.text();
                const entries = text.split('\n').map((l) => l.trim())
                    .filter(Boolean).map((l) => JSON.parse(l));
                this.topDownSphereLog = entries;
                this.topDownSphereLogLabel = file.name;
                this.message = `Loaded sphere log: ${file.name} (${entries.length} entries)`;
            } catch (e) {
                this.topDownSphereLog = null;
                this.topDownSphereLogLabel = '';
                this.message = `ERROR parsing ${file.name}: ${e.message}`;
            }
            this.render();
        });
        logRow.appendChild(logInput);

        // Quick path: use the sphere log the frontend currently has loaded
        // (a preset's _sphere_log.jsonl pulled into sphereState by the
        // loops / playback / spoiler features). getRawLogWithMetadata
        // restores the canonical metadata header sphereState parses out, so
        // the embedded log keeps the source's real event metadata. Disabled
        // until one is loaded.
        const loadedLog = peekSphereStateSingleton()?.getRawLogWithMetadata?.() ?? [];
        const hasLoadedLog = Array.isArray(loadedLog) && loadedLog.length > 0;
        // Checked by default; browsing a log file unchecks it. The resolution
        // (_resolveTopDownSphereLog) reads this flag, so no imperative apply is
        // needed — checked means "prefer the loaded log".
        logRow.appendChild(this._renderInlineCheckbox(
            'Use currently-loaded sphere log',
            this.useLoadedSphereLog,
            (checked) => {
                this.useLoadedSphereLog = checked;
                this.message = checked && hasLoadedLog ? 'Using currently-loaded sphere log' : '';
                this.render();
            },
            {
                title: hasLoadedLog ? ''
                    : 'Load a preset that ships a _sphere_log.jsonl '
                        + '(e.g. open it in the Presets / playback / loops view) first.',
            },
        ));

        const { entries: resolvedLog, label: logLabel } = this._resolveTopDownSphereLog();
        const logStatus = document.createElement('span');
        logStatus.className = 'procgen-pipeline-source-status';
        logStatus.textContent = resolvedLog
            ? `Sphere log: ${logLabel} → driver 'top-down-sphere'`
            : '(no sphere log — plain top-down)';
        logRow.appendChild(logStatus);

        if (this.topDownSphereLog) {
            logRow.appendChild(this._btn('Clear log', () => {
                this.topDownSphereLog = null;
                this.topDownSphereLogLabel = '';
                this.message = '';
                this.render();
            }));
        }

        section.appendChild(logRow);
        return section;
    }

    /**
     * Resolve the sphere log to attribute from. Precedence: the
     * currently-loaded log when "Use currently-loaded sphere log" is checked;
     * otherwise an explicitly picked log file; otherwise the source rules.json's
     * embedded `sphere_log`; otherwise none. Returns { entries: array|null, label }.
     */
    _resolveTopDownSphereLog() {
        if (this.useLoadedSphereLog) {
            const entries = peekSphereStateSingleton()?.getRawLogWithMetadata?.() ?? [];
            if (Array.isArray(entries) && entries.length > 0) {
                const n = entries.filter((e) => e.type === 'state_update').length;
                return { entries, label: `currently loaded (${n} entries)` };
            }
        }
        if (Array.isArray(this.topDownSphereLog) && this.topDownSphereLog.length > 0) {
            return { entries: this.topDownSphereLog, label: this.topDownSphereLogLabel };
        }
        const embedded = this.topDownSource?.sphere_log;
        if (Array.isArray(embedded) && embedded.length > 0) {
            return { entries: embedded, label: 'embedded in source' };
        }
        return { entries: null, label: '' };
    }

    // --- Scenario pool picker ---

    _renderScenarioPicker() {
        const section = document.createElement('div');
        section.className = 'procgen-pipeline-scenario';
        // Title supplied by the collapsible wrapper in render().

        // Top: Substrates (always visible — every mode needs them).
        section.appendChild(this._renderSubstratesSubsection());

        // Region libraries (F3/F6d) — pre-built regions loaded from JSON as
        // `library:<id>` content sources. Shuffled-spiral (maze + bounce, F4) and
        // sphere-growth (bounce-only overlay gates, F6a). Sphere mode disables
        // non-bounce libraries in the served list (see _renderServedLibraryRow).
        if (this.mode === 'shuffledSpiral' || this.mode === 'sphereGrowth') {
            section.appendChild(this._renderRegionLibrariesSubsection());
        }

        // Bottom: Library + Counts. Shown for the modes that build
        // regions from a scenario pool. Top-down's items come from
        // its source rules.json, not the pool, so it skips.
        if (this.mode === 'gridGrowth' || this.mode === 'shuffledSpiral'
                || this.mode === 'sphereGrowth') {
            section.appendChild(this._renderLibrarySubsection());
        }

        return section;
    }

    _renderSubstratesSubsection() {
        const wrap = document.createElement('div');

        // Top: mode toggle (quotas vs mix). Grid-growth only —
        // shuffled-spiral always uses quotas; top-down always uses
        // the mix.
        if (this.mode === 'gridGrowth') {
            wrap.appendChild(this._renderSubstrateModeToggle());
        }

        const dict = this._activeSubstrateDict();
        const isQuotas = this.mode === 'shuffledSpiral'
            || this.mode === 'sphereGrowth'
            || (this.mode === 'gridGrowth' && this.substrateMode === 'quotas');

        const grid = document.createElement('div');
        grid.className = 'procgen-pipeline-scenario-grid';

        // Left: registered substrates (click to add).
        const left = document.createElement('div');
        left.className = 'procgen-pipeline-scenario-library';
        const leftHeader = document.createElement('div');
        leftHeader.className = 'procgen-pipeline-scenario-subheader';
        leftHeader.textContent = 'Substrates (click to add)';
        left.appendChild(leftHeader);

        // ⛓ REGISTRATION ORDER RO2 — in the user's substrate order.
        const registered = entriesInSubstrateOrder(substrateRegistry.getAll());
        // ⛓ SUBSTRATE CHART S4 — every row shows the entry's label and carries
        //   its capability card as the hover; the rows are computed ONCE here.
        const cards = substrateCards(registered);
        if (registered.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'procgen-pipeline-scenario-empty';
            empty.textContent = '(no substrates registered)';
            left.appendChild(empty);
        } else {
            for (const entry of registered) {
                left.appendChild(this._renderSubstrateLibraryRow(entry, cards.get(entry.id)));
            }
        }

        // Right: selected substrates with weights/quotas.
        const right = document.createElement('div');
        right.className = 'procgen-pipeline-scenario-selected';
        const rightHeader = document.createElement('div');
        rightHeader.className = 'procgen-pipeline-scenario-subheader';
        rightHeader.textContent = isQuotas ? 'Substrate quotas' : 'Substrate weights';
        right.appendChild(rightHeader);

        const selectedIds = Object.keys(dict);
        if (selectedIds.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'procgen-pipeline-scenario-empty';
            empty.textContent = '(none selected — defaults to maze)';
            right.appendChild(empty);
        } else {
            for (const id of selectedIds) {
                right.appendChild(this._renderSubstrateSelectedRow(id, dict[id], cards.get(id)));
            }
            if (isQuotas) {
                const total = selectedIds.reduce(
                    (s, id) => s + (Number(dict[id]) > 0 ? Number(dict[id]) : 0), 0,
                );
                const totalRow = document.createElement('div');
                totalRow.className = 'procgen-pipeline-scenario-empty';
                totalRow.textContent = `Total regions: ${total}`;
                right.appendChild(totalRow);
            }
        }

        grid.appendChild(left);
        grid.appendChild(right);
        wrap.appendChild(grid);

        // Start-substrate dropdown — applies to the pool-building
        // modes. 'auto' delegates to pickSubstrate (weighted-by-mix
        // or weighted-by-remaining-quota) in grid-growth, and lets
        // the shuffle choose in shuffled-spiral.
        if (this.mode === 'gridGrowth' || this.mode === 'shuffledSpiral'
                || this.mode === 'sphereGrowth') {
            wrap.appendChild(this._renderStartSubstrateRow());
        }

        return wrap;
    }

    // ── Region libraries (F3) — pre-built regions loaded from JSON ───
    // Left column: served libraries (index-driven checkboxes) + an ad-hoc file
    // loader. Right column: the working selection with per-library region counts.
    // Everything mutates this.regionLibraries (resolved docs) + _saveToLocalStorage.
    _renderRegionLibrariesSubsection() {
        const wrap = document.createElement('div');
        wrap.className = 'procgen-pipeline-region-libraries';

        const header = document.createElement('div');
        header.className = 'procgen-pipeline-scenario-subheader';
        header.textContent = 'Region libraries (pre-built regions from JSON)';
        header.title = 'Load committed or ad-hoc libraries of pre-built maze/bounce '
            + 'regions; each ticked library becomes a content source with its own region count.';
        wrap.appendChild(header);

        const grid = document.createElement('div');
        grid.className = 'procgen-pipeline-scenario-grid';

        // Left: available (served list + ad-hoc file load).
        const left = document.createElement('div');
        left.className = 'procgen-pipeline-scenario-library';
        const leftHeader = document.createElement('div');
        leftHeader.className = 'procgen-pipeline-scenario-subheader';
        leftHeader.textContent = 'Available (tick to add)';
        left.appendChild(leftHeader);
        left.appendChild(this._renderServedLibraryList());
        left.appendChild(this._renderAdhocLibraryLoader());

        // Right: selected libraries (count + remove).
        const right = document.createElement('div');
        right.className = 'procgen-pipeline-scenario-selected';
        const rightHeader = document.createElement('div');
        rightHeader.className = 'procgen-pipeline-scenario-subheader';
        rightHeader.textContent = 'Selected libraries';
        right.appendChild(rightHeader);
        if (this.regionLibraries.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'procgen-pipeline-scenario-empty';
            empty.textContent = this._pendingLibraryRefs ? '(resolving…)' : '(none selected)';
            right.appendChild(empty);
        } else {
            for (const w of this.regionLibraries) {
                right.appendChild(this._renderSelectedLibraryRow(w));
            }
        }

        grid.appendChild(left);
        grid.appendChild(right);
        wrap.appendChild(grid);

        // Library-scoped substrate params (e.g. the maze pack's connection
        // strictness, region-library F6c) — sphere mode only: each substrate a
        // selected sphere library realises renders its own controls via the
        // registry `renderLibraryProcgenParams` hook (mazeProcgenParams.js).
        if (this.mode === 'sphereGrowth') {
            for (const id of sphereLibrarySubstrateIds(this.regionLibraries)) {
                const hook = substrateRegistry.get(id)?.renderLibraryProcgenParams;
                if (typeof hook !== 'function') continue;
                const node = hook({ params: this.params, onChange: () => this._saveToLocalStorage() });
                if (node) wrap.appendChild(node);
            }
        }

        // F5 — capture regions from the last generation into a working library,
        // downloadable as a committable library JSON file.
        wrap.appendChild(this._renderLibraryCaptureArea());
        return wrap;
    }

    // F5 capture UI: a "capture from last generation" list (one Save button per
    // region in this.result.grid) + the working-library summary with Download /
    // Clear. Self-contained in this section so capture + export live together.
    _renderLibraryCaptureArea() {
        const wrap = document.createElement('div');
        wrap.className = 'procgen-pipeline-library-capture';

        const header = document.createElement('div');
        header.className = 'procgen-pipeline-scenario-subheader';
        header.textContent = 'Capture to library (from last generation)';
        header.title = 'Save a generated region into a working library, then download '
            + 'it as a committable region-library JSON.';
        wrap.appendChild(header);

        const grid = document.createElement('div');
        grid.className = 'procgen-pipeline-scenario-grid';

        // Left: regions available to capture.
        const left = document.createElement('div');
        left.className = 'procgen-pipeline-scenario-library';
        const regions = this.result?.grid ? [...this.result.grid.allRegions()] : [];
        const capturable = regions.filter((r) => {
            const sub = substrateRegistry.get(r?.substrate);
            return sub && typeof sub.captureLibraryEntry === 'function';
        });
        if (capturable.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'procgen-pipeline-scenario-empty';
            empty.textContent = regions.length
                ? '(no capturable regions in the last generation)'
                : '(generate a world to capture regions)';
            left.appendChild(empty);
        } else {
            for (const region of capturable) {
                left.appendChild(this._renderCaptureRegionRow(region));
            }
        }

        // Right: the working library + Download / Clear.
        const right = document.createElement('div');
        right.className = 'procgen-pipeline-scenario-selected';
        const rightHeader = document.createElement('div');
        rightHeader.className = 'procgen-pipeline-scenario-subheader';
        const n = this.workingLibrary.entries.length;
        rightHeader.textContent = `Working library (${n} entr${n === 1 ? 'y' : 'ies'})`;
        right.appendChild(rightHeader);
        if (n === 0) {
            const empty = document.createElement('div');
            empty.className = 'procgen-pipeline-scenario-empty';
            empty.textContent = '(nothing captured yet)';
            right.appendChild(empty);
        } else {
            for (const entry of this.workingLibrary.entries) {
                const row = document.createElement('div');
                row.className = 'procgen-pipeline-selected-row';
                const name = document.createElement('span');
                name.className = 'procgen-pipeline-selected-name';
                name.textContent = `${entry.entry_id} (${entry.substrate})`;
                name.title = `${entry.exit_sides?.join(',') ?? ''} · ${entry.location_slots ?? 0} slots`;
                row.appendChild(name);
                const rm = document.createElement('button');
                rm.className = 'procgen-pipeline-btn-small';
                rm.textContent = '×';
                rm.title = 'Remove from working library';
                rm.addEventListener('click', () => this._removeCapturedEntry(entry.entry_id));
                row.appendChild(rm);
                right.appendChild(row);
            }
            const btnRow = document.createElement('div');
            btnRow.style.cssText = 'display:flex;gap:6px;margin-top:4px;';
            btnRow.appendChild(this._btn('Download working library', () => this._downloadWorkingLibrary()));
            btnRow.appendChild(this._btn('Clear', () => this._clearWorkingLibrary()));
            right.appendChild(btnRow);
        }

        grid.appendChild(left);
        grid.appendChild(right);
        wrap.appendChild(grid);
        return wrap;
    }

    _renderCaptureRegionRow(region) {
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-library-row';
        const name = document.createElement('span');
        name.style.cssText = 'flex:1;';
        name.textContent = `${region.region_id} (${region.substrate})`;
        row.appendChild(name);
        const save = this._btn('Save to library ▸', () => this._captureRegionToLibrary(region));
        save.title = 'Serialize this region into the working library';
        row.appendChild(save);
        return row;
    }

    // Serialize a live region into the working library via its substrate's
    // captureLibraryEntry hook, revalidating the captured entry against its own
    // payload before adding (a re-capture of the same entry_id replaces).
    _captureRegionToLibrary(region) {
        const sub = substrateRegistry.get(region?.substrate);
        if (!sub || typeof sub.captureLibraryEntry !== 'function') {
            this.warning = `Substrate "${region?.substrate}" has no library capture hook.`;
            this.render();
            return;
        }
        try {
            const lost = regionLossRefusal([region]);
            if (lost) {
                this.warning = lost;
                this.render();
                return;
            }
            const entry = sub.captureLibraryEntry(region);
            const check = typeof sub.validateLibraryEntry === 'function'
                ? sub.validateLibraryEntry(entry) : { errors: [] };
            if (check.errors?.length) {
                this.warning = `Capture rejected: ${check.errors.join('; ')}`;
                this.render();
                return;
            }
            this.workingLibrary.entries = this.workingLibrary.entries
                .filter((e) => e.entry_id !== entry.entry_id);
            this.workingLibrary.entries.push(entry);
            this.warning = '';
            const persisted = this._saveWorkingLibraryToLocalStorage();
            const total = this.workingLibrary.entries.length;
            const leftOut = leftOutSentence(sub.librarySaveLeavesOut?.(region) ?? []);
            this.message = `Captured "${entry.entry_id}" → working library `
                + `(${total} entr${total === 1 ? 'y' : 'ies'})${persisted ? '' : ' — in this page only, NOT saved'}.`
                + (leftOut && ` ${leftOut}`);
            this.render();
        } catch (e) {
            this.warning = `Capture failed: ${e.message}`;
            this.render();
        }
    }

    _removeCapturedEntry(entryId) {
        this.workingLibrary.entries = this.workingLibrary.entries.filter((e) => e.entry_id !== entryId);
        this._saveWorkingLibraryToLocalStorage();
        this.render();
    }

    _clearWorkingLibrary() {
        this.workingLibrary = { entries: [] };
        this._saveWorkingLibraryToLocalStorage();
        this.render();
    }

    // Stamp a content-hash identity onto the working entries and download a valid
    // region-library document (committable to frontend/region-libraries/ + indexed).
    _downloadWorkingLibrary() {
        if (!this.workingLibrary.entries.length) return;
        const doc = {
            schema_version: REGION_LIBRARY_SCHEMA_VERSION,
            name: 'Captured Library',
            description: 'Regions captured from the procgen pipeline.',
            entries: JSON.parse(JSON.stringify(this.workingLibrary.entries)),
        };
        stampLibraryIdentity(doc);
        this._downloadText(JSON.stringify(doc, null, 2), `${doc.library_id}.json`);
        this.message = `Downloaded working library "${doc.library_id}" `
            + `(${doc.entries.length} entries).`;
        this.render();
    }

    _renderServedLibraryList() {
        const box = document.createElement('div');
        this._ensureServedLibraryIndex();
        const note = (txt) => {
            const n = document.createElement('div');
            n.className = 'procgen-pipeline-scenario-empty';
            n.textContent = txt;
            return n;
        };
        if (this._servedLibraryError) {
            box.appendChild(note(`(served index error: ${this._servedLibraryError})`));
            return box;
        }
        if (this._servedLibraryIndex === null) {
            box.appendChild(note('(loading served libraries…)'));
            return box;
        }
        if (this._servedLibraryIndex.length === 0) {
            box.appendChild(note('(no served libraries)'));
            return box;
        }
        for (const idx of this._servedLibraryIndex) {
            box.appendChild(this._renderServedLibraryRow(idx));
        }
        return box;
    }

    _renderServedLibraryRow(idx) {
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-library-row';
        const selected = this.regionLibraries.some(
            (w) => w.source === 'served' && w.file === idx.file);
        // Sphere-growth places any sphere-capable substrate (bounce F6a, runner +
        // maze F6c). Disable a served library in sphere mode only when NONE of its
        // declared substrates is sphere-capable — such a pack would be filtered out
        // of the sphere config anyway (and throw in resolveSphereLibrarySources if
        // it slipped through). Unknown substrates (older index without the field)
        // stay enabled — the generate-time filter is the real guard.
        const incompatible = this._sphereModeLibraryDisabled(idx.substrates);
        const label = document.createElement('label');
        label.style.cssText = `flex:1;display:flex;align-items:center;gap:4px;`
            + `${incompatible ? 'opacity:0.5;cursor:not-allowed;' : 'cursor:pointer;'}`;
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = selected;
        cb.disabled = incompatible;
        cb.className = 'procgen-pipeline-served-library-cb';
        cb.dataset.file = idx.file;
        cb.addEventListener('change', () => this._toggleServedLibrary(idx, cb.checked));
        label.appendChild(cb);
        const subs = (idx.substrates ?? []).join(', ');
        const n = idx.entry_count;
        label.appendChild(document.createTextNode(
            `${idx.name ?? idx.file} — ${n ?? '?'} entr${n === 1 ? 'y' : 'ies'}`
            + `${subs ? ` (${subs})` : ''}`
            + `${incompatible ? ' — not sphere-capable' : ''}`));
        label.title = incompatible
            ? 'No entry in this pack is sphere-capable (its substrate lacks the sphere placement hook).'
            : (idx.description ?? '');
        row.appendChild(label);
        return row;
    }

    // Whether a library with the given declared substrates is unusable in the
    // current mode. Sphere-growth places any sphere-capable substrate (bounce,
    // runner, maze — F6a/F6c), so a pack is disabled only when its KNOWN substrate
    // list has NONE that is sphere-capable. Any other mode (shuffled-spiral) accepts
    // maze + bounce. An empty/undefined list is treated as unknown (not disabled) —
    // the config-time capability filter is authoritative.
    _sphereModeLibraryDisabled(substrates) {
        if (this.mode !== 'sphereGrowth') return false;
        return Array.isArray(substrates) && substrates.length > 0
            && !substrates.some((s) => this._substrateSphereCapable(s));
    }

    _renderAdhocLibraryLoader() {
        const wrap = document.createElement('div');
        wrap.className = 'procgen-pipeline-field';
        const label = document.createElement('label');
        label.textContent = 'Load file';
        label.title = 'Load an ad-hoc region-library JSON (validated + restamped on load).';
        wrap.appendChild(label);
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.className = 'procgen-pipeline-library-file';
        input.addEventListener('change', () => {
            const file = input.files?.[0];
            if (file) this._loadAdhocLibraryFile(file);
            input.value = '';
        });
        wrap.appendChild(input);
        return wrap;
    }

    _renderSelectedLibraryRow(w) {
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-selected-row';
        const name = document.createElement('span');
        name.className = 'procgen-pipeline-selected-name';
        const tag = w.source === 'adhoc' ? ' [ad-hoc]' : '';
        // A selected library with no sphere-capable entry contributes nothing in
        // sphere mode — mark it so the user isn't surprised it's absent from the
        // grown world. Still counts for shuffled-spiral.
        const unusedInSphere = this.mode === 'sphereGrowth' && !this._librarySphereCapable(w.library);
        name.textContent = `${w.library.name ?? w.library.library_id}${tag}`
            + `${unusedInSphere ? ' — not used (not sphere-capable)' : ''}`;
        name.title = `${w.library.library_id} · ${w.library.entries.length} entries`;
        if (unusedInSphere) name.style.opacity = '0.5';
        row.appendChild(name);

        const input = document.createElement('input');
        input.type = 'number';
        input.min = 1; input.max = 999; input.step = 1;
        input.value = w.count;
        input.className = 'procgen-pipeline-count-input';
        input.title = 'Spiral regions to fill from this library (repetition allowed once its entries run out).';
        input.addEventListener('change', () => {
            const v = parseInt(input.value, 10);
            w.count = Number.isFinite(v) && v > 0 ? v : 1;
            this._saveToLocalStorage();
            this.render();
        });
        row.appendChild(input);

        const rm = document.createElement('button');
        rm.className = 'procgen-pipeline-btn-small';
        rm.textContent = '×';
        rm.title = 'Remove this library';
        rm.addEventListener('click', () => this._removeLibrary(w));
        row.appendChild(rm);
        return row;
    }

    // Lazily fetch the served index once; re-render when it lands. Errors leave an
    // empty index + a surfaced message (the ad-hoc loader still works offline).
    _ensureServedLibraryIndex() {
        if (this._servedLibraryIndex !== null || this._servedLibraryFetching) return;
        this._servedLibraryFetching = true;
        loadServedIndex(window.fetch.bind(window), this._libraryBasePath())
            .then((libs) => { this._servedLibraryIndex = libs; this._servedLibraryError = null; })
            .catch((e) => { this._servedLibraryIndex = []; this._servedLibraryError = e.message; })
            .finally(() => { this._servedLibraryFetching = false; this.render(); });
    }

    /** The packs the site offers (their titles); none when the list can't be read. */
    async _offeredLibraries() {
        if (this._servedLibraryIndex?.length) return this._servedLibraryIndex;
        try {
            return await loadServedIndex(window.fetch.bind(window), this._libraryBasePath());
        } catch {
            return [];
        }
    }

    // A user gesture is authoritative over any in-flight restore, so clear
    // _pendingLibraryRefs (the pre-resolve raw refs) whenever the working list is
    // edited — persistence then serializes the live regionLibraries.
    async _toggleServedLibrary(idx, checked) {
        if (!checked) {
            this.regionLibraries = this.regionLibraries.filter(
                (w) => !(w.source === 'served' && w.file === idx.file));
            this._pendingLibraryRefs = null;
            this._saveToLocalStorage();
            this.render();
            return;
        }
        if (this.regionLibraries.some((w) => w.source === 'served' && w.file === idx.file)) return;
        const res = await loadServedLibrary(window.fetch.bind(window), idx.file, {
            basePath: this._libraryBasePath(),
        });
        if (!res.ok) {
            this.warning = `Region library '${idx.file}': ${res.errors.join('; ')}`;
            this.render();
            return;
        }
        this.regionLibraries.push({ source: 'served', file: idx.file, library: res.library, count: 1 });
        this._pendingLibraryRefs = null;
        this.warning = res.warnings?.length ? `Region library '${idx.file}': ${res.warnings.join('; ')}` : '';
        this._saveToLocalStorage();
        this.render();
    }

    async _loadAdhocLibraryFile(file) {
        try {
            const text = await file.text();
            const res = parseRegionLibrary(text, { restamp: true });
            if (!res.ok) {
                this.warning = `Ad-hoc library '${file.name}': ${res.errors.join('; ')}`;
                this.render();
                return;
            }
            // A re-load of the same document replaces the prior working entry.
            this.regionLibraries = this.regionLibraries.filter(
                (w) => w.library.library_id !== res.library.library_id);
            this.regionLibraries.push({ source: 'adhoc', library: res.library, count: 1 });
            this._pendingLibraryRefs = null;
            this.message = `Loaded ad-hoc library '${res.library.name ?? res.library.library_id}' `
                + `(${res.library.entries.length} entries).`;
            this.warning = res.warnings?.length ? res.warnings.join('; ') : '';
            this._saveToLocalStorage();
            this.render();
        } catch (e) {
            this.warning = `Ad-hoc library '${file.name}': ${e.message}`;
            this.render();
        }
    }

    _removeLibrary(w) {
        this.regionLibraries = this.regionLibraries.filter((x) => x !== w);
        this._pendingLibraryRefs = null;
        this._saveToLocalStorage();
        this.render();
    }

    _renderSubstrateModeToggle() {
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-field';
        const label = document.createElement('label');
        label.textContent = 'Substrate allocation';
        label.title = 'Quotas: fixed per-substrate region count. Mix: weighted random per region.';
        row.appendChild(label);

        const group = document.createElement('span');
        for (const opt of [
            { value: 'quotas', text: 'Quotas (fixed counts)' },
            { value: 'mix', text: 'Mix (weighted random)' },
        ]) {
            const wrap = document.createElement('label');
            wrap.style.marginRight = '8px';
            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'procgen-pipeline-substrate-mode';
            radio.value = opt.value;
            radio.checked = this.substrateMode === opt.value;
            radio.addEventListener('change', () => {
                if (radio.checked) {
                    this.substrateMode = opt.value;
                    this._saveToLocalStorage();
                    this.render();
                }
            });
            wrap.appendChild(radio);
            wrap.appendChild(document.createTextNode(` ${opt.text}`));
            group.appendChild(wrap);
        }
        row.appendChild(group);
        return row;
    }

    _renderStartSubstrateRow() {
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-field';
        const label = document.createElement('label');
        label.textContent = 'Start substrate';
        label.title = "Substrate for the start region. 'Auto' uses the active picker (quotas or mix).";
        row.appendChild(label);

        const select = document.createElement('select');
        const autoOpt = document.createElement('option');
        autoOpt.value = 'auto';
        autoOpt.textContent = 'Auto';
        select.appendChild(autoOpt);
        for (const id of Object.keys(this._activeSubstrateDict())) {
            const opt = document.createElement('option');
            opt.value = id;
            opt.textContent = id;
            select.appendChild(opt);
        }
        // Normalize: a stored startSubstrate that's no longer in the
        // active dict (substrate removed since last load) would set
        // select.value to a non-existent option, rendering as blank.
        // Fall back to 'auto' and write it back so the params and the
        // UI stay in sync.
        const stored = this.params.startSubstrate ?? 'auto';
        const valid = stored === 'auto' || stored in this._activeSubstrateDict();
        if (!valid) this.params.startSubstrate = 'auto';
        select.value = valid ? stored : 'auto';
        select.addEventListener('change', () => {
            this.params.startSubstrate = select.value;
            this._saveToLocalStorage();
        });
        row.appendChild(select);
        return row;
    }

    /**
     * If `removedId` matches the current start-substrate selection,
     * reset to 'auto'. Called from the quota row's × button and from
     * the count-input "set to 0/empty" path. Without this, the select
     * value goes stale (the option no longer exists) and renders blank,
     * and arrangeShuffledSpiral throws
     * `startSubstrate '<id>' has no quota` at generate time.
     */
    _resetStartSubstrateIfRemoved(removedId) {
        if (this.params.startSubstrate === removedId) {
            this.params.startSubstrate = 'auto';
        }
    }

    /**
     * The currently-active substrate dictionary — quotas dict in
     * quotas mode (grid-growth only), otherwise the mix dict. The UI
     * mutates whichever this returns when the user clicks "add" or
     * edits a numeric input.
     */
    _activeSubstrateDict() {
        return activeSubstrateDict(this);
    }

    // Completion-condition item for the emitted rules.json. Scenario
    // pool first (first item flagged is_victory with a positive
    // count); failing that, the first selected substrate that declares
    // a `victoryItem` on its registry entry (zone-based substrates
    // like bounce place their victory item from their own zone tables,
    // invisible to the scenario pool). Null when neither contributes —
    // buildRulesJson then keeps the scaffold's constant-true default.
    _resolveVictoryItemId() {
        return resolveVictoryItemId(this);
    }

    /**
     * The shared item library plus any `libraryItems` declared by the
     * selected substrates (e.g. bounce's ability items — registry-
     * declared so the shared library submodule needn't carry them).
     * Used by the library picker, victory resolution, and as the
     * itemLib handed to the sphere grower / rules.json compiler.
     */
    _mergedItemLib() {
        return mergedItemLib(this);
    }

    /**
     * The base default params merged with every registered substrate's
     * declared `defaultProcgenParams` (e.g. bounce's fall behavior /
     * physics profile / braid layout). Substrates own their own param
     * defaults via the registry so the panel stays substrate-agnostic.
     */
    _defaultParams() {
        return panelDefaultParams();
    }

    /**
     * Substrate ids participating in a sphere-growth run: every
     * substrate with a positive quota, plus an explicit start
     * substrate. Drives the per-substrate pre-plan + regionParams hooks.
     */
    _activeSubstrateIds(quotas, startSub) {
        return activeSubstrateIds(quotas, startSub);
    }

    /**
     * ⛓ A substrate's NAME as a picker row shows it (substrate chart S4): the
     * entry's label, the id in a muted `<small>` after it (a reader who knows
     * ids still finds them). `card` is `substrateCards(…).get(id)` — absent for
     * an id no entry registers, which then reads as the bare id.
     */
    _substrateNameEl(className, id, card) {
        const name = document.createElement('span');
        name.className = className;
        name.dataset.substrateId = id;
        name.textContent = card?.label ?? id;
        if (card && card.label !== id) {
            const small = document.createElement('small');
            small.className = 'procgen-pipeline-substrate-id';
            small.textContent = id;
            name.append(' ', small);
        }
        return name;
    }

    _renderSubstrateLibraryRow(entry, card) {
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-library-row procgen-pipeline-library-row-substrate';
        row.dataset.substrateId = entry.id;
        if (card) row.title = card.text;
        row.appendChild(this._substrateNameEl('procgen-pipeline-library-name', entry.id, card));

        // Disabled-look when already in the active dict; clicking
        // again is a no-op rather than an increment, which would
        // conflict with the weight/quota semantics.
        const dict = this._activeSubstrateDict();
        const alreadySelected = Object.prototype.hasOwnProperty.call(dict, entry.id);
        if (alreadySelected) {
            row.classList.add('procgen-pipeline-library-row-disabled');
        } else {
            row.addEventListener('click', () => {
                dict[entry.id] = 1;
                this._saveToLocalStorage();
                this.render();
            });
        }
        return row;
    }

    _renderSubstrateSelectedRow(id, value, card) {
        const dict = this._activeSubstrateDict();
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-selected-row';
        row.dataset.substrateId = id;
        const name = this._substrateNameEl('procgen-pipeline-selected-name', id, card);
        if (card) name.title = card.text;
        row.appendChild(name);

        const input = document.createElement('input');
        input.type = 'number';
        input.min = 0;
        input.max = 999;
        input.step = 1;
        input.value = value;
        input.className = 'procgen-pipeline-count-input';
        input.addEventListener('change', () => {
            const v = parseInt(input.value, 10);
            if (Number.isFinite(v) && v > 0) {
                dict[id] = v;
            } else {
                delete dict[id];
                this._resetStartSubstrateIfRemoved(id);
            }
            this._saveToLocalStorage();
            this.render();
        });
        row.appendChild(input);

        const rm = document.createElement('button');
        rm.className = 'procgen-pipeline-btn-small';
        rm.textContent = '×';
        rm.title = `Remove ${id}`;
        rm.addEventListener('click', () => {
            delete dict[id];
            this._resetStartSubstrateIfRemoved(id);
            this._saveToLocalStorage();
            this.render();
        });
        row.appendChild(rm);
        return row;
    }

    _renderLibrarySubsection() {
        const grid = document.createElement('div');
        grid.className = 'procgen-pipeline-scenario-grid';

        // Left: library (click to add). Entries are grouped by which
        // selected substrates declare each entry's `feature`. See
        // the library feature-filtering design.
        const left = document.createElement('div');
        left.className = 'procgen-pipeline-scenario-library';
        const leftHeader = document.createElement('div');
        leftHeader.className = 'procgen-pipeline-scenario-subheader';
        leftHeader.textContent = 'Library (click to add)';
        left.appendChild(leftHeader);

        // Toggle for the "Unsupported" group. Visible always so the
        // user can find it; flipping it re-renders.
        const toggleRow = document.createElement('label');
        toggleRow.className = 'procgen-pipeline-library-toggle';
        const toggleInput = document.createElement('input');
        toggleInput.type = 'checkbox';
        toggleInput.checked = this.showUnsupportedLibrary;
        toggleInput.addEventListener('change', () => {
            this.showUnsupportedLibrary = toggleInput.checked;
            this._saveViewToLocalStorage();
            this.render();
        });
        toggleRow.appendChild(toggleInput);
        const toggleLabel = document.createElement('span');
        toggleLabel.textContent = 'Show unsupported by selected substrates';
        toggleRow.appendChild(toggleLabel);
        left.appendChild(toggleRow);

        const allEntries = [
            ...Object.entries(this._mergedItemLib()).map(([id, def]) => ({ id, def, kind: 'item' })),
            ...Object.entries(DEFAULT_OBSTACLES).map(([id, def]) => ({ id, def, kind: 'obstacle' })),
        ];
        const activeDict = this._activeSubstrateDict();
        const selectedEntries = Object.keys(activeDict)
            .filter((id) => activeDict[id] > 0)
            .sort()
            .map((id) => substrateRegistry.get(id))
            .filter(Boolean);
        const groups = groupLibraryByFeature(allEntries, selectedEntries);

        const renderGroup = (label, entries) => {
            if (entries.length === 0) return;
            const h = document.createElement('div');
            h.className = 'procgen-pipeline-library-group-header';
            h.textContent = label;
            left.appendChild(h);
            for (const { id, def, kind } of entries) {
                left.appendChild(this._renderLibraryRow(id, def, kind));
            }
        };

        renderGroup('Common', groups.common);
        for (const sub of groups.substrateSpecific) {
            renderGroup(sub.label, sub.entries);
        }
        if (this.showUnsupportedLibrary) {
            renderGroup('Unsupported by selected substrates', groups.unsupported);
        }

        // Right: selected (with counts).
        const right = document.createElement('div');
        right.className = 'procgen-pipeline-scenario-selected';
        const rightHeader = document.createElement('div');
        rightHeader.className = 'procgen-pipeline-scenario-subheader';
        rightHeader.textContent = 'Scenario (counts)';
        right.appendChild(rightHeader);
        for (const [id, count] of Object.entries(this.scenario.items)) {
            right.appendChild(this._renderSelectedRow(id, count, 'item'));
        }
        for (const [id, count] of Object.entries(this.scenario.obstacles)) {
            right.appendChild(this._renderSelectedRow(id, count, 'obstacle'));
        }
        if (Object.keys(this.scenario.items).length === 0
            && Object.keys(this.scenario.obstacles).length === 0) {
            const empty = document.createElement('div');
            empty.className = 'procgen-pipeline-scenario-empty';
            empty.textContent = '(no items/obstacles selected)';
            right.appendChild(empty);
        }

        grid.appendChild(left);
        grid.appendChild(right);
        return grid;
    }

    _renderLibraryRow(id, def, kind) {
        const row = document.createElement('div');
        row.className = `procgen-pipeline-library-row procgen-pipeline-library-row-${kind}`;
        if (def.color) {
            const swatch = document.createElement('span');
            swatch.className = 'procgen-pipeline-swatch';
            swatch.style.background = def.color;
            row.appendChild(swatch);
        }
        const name = document.createElement('span');
        name.className = 'procgen-pipeline-library-name';
        name.textContent = `${def.name ?? id} (${kind})`;
        row.appendChild(name);
        row.addEventListener('click', () => {
            const bucket = kind === 'item' ? this.scenario.items : this.scenario.obstacles;
            bucket[id] = (bucket[id] || 0) + 1;
            this._saveToLocalStorage();
            this.render();
        });
        return row;
    }

    _renderSelectedRow(id, count, kind) {
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-selected-row';
        const name = document.createElement('span');
        name.className = 'procgen-pipeline-selected-name';
        name.textContent = `${id} (${kind})`;
        row.appendChild(name);

        const input = document.createElement('input');
        input.type = 'number';
        input.min = 0;
        input.max = 999;
        input.value = count;
        input.className = 'procgen-pipeline-count-input';
        input.addEventListener('change', () => {
            const v = parseInt(input.value, 10);
            const bucket = kind === 'item' ? this.scenario.items : this.scenario.obstacles;
            if (Number.isFinite(v) && v > 0) bucket[id] = v;
            else delete bucket[id];
            this._saveToLocalStorage();
            this.render();
        });
        row.appendChild(input);

        const rm = document.createElement('button');
        rm.className = 'procgen-pipeline-btn-small';
        rm.textContent = '×';
        rm.addEventListener('click', () => {
            const bucket = kind === 'item' ? this.scenario.items : this.scenario.obstacles;
            delete bucket[id];
            this._saveToLocalStorage();
            this.render();
        });
        row.appendChild(rm);
        return row;
    }

    // --- Parameters ---

    /**
     * ⛓ CONCEPT LIBRARY T1 — the world's concept list (`params.concepts`), one
     * checkbox per concept in `CONCEPTS`, table order. A substrate that declares
     * a realisation of a ticked concept may show a planned gate as it
     * (`conceptSelection.selectRealisation`); none ticked (the default) builds
     * exactly the world it always did.
     */
    _renderConceptsField() {
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-field procgen-pipeline-concepts';
        const label = document.createElement('label');
        label.textContent = 'Concepts';
        label.title = 'The concepts this world may show a planned gate as (a guardian that needs the '
            + 'sword, water that needs swim). A concept changes the picture, never the logic. None '
            + 'ticked = the world as before.';
        row.appendChild(label);
        const chosen = new Set(Array.isArray(this.params.concepts) ? this.params.concepts : []);
        for (const id of Object.keys(CONCEPTS)) {
            const opt = document.createElement('label');
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.value = id;
            box.checked = chosen.has(id);
            box.addEventListener('change', () => {
                const now = new Set(Array.isArray(this.params.concepts) ? this.params.concepts : []);
                if (box.checked) now.add(id); else now.delete(id);
                // table order, whatever order the boxes were ticked in
                this.params.concepts = Object.keys(CONCEPTS).filter((c) => now.has(c));
                this._saveToLocalStorage();
            });
            opt.appendChild(box);
            opt.appendChild(document.createTextNode(` ${id}`));
            row.appendChild(opt);
        }
        return row;
    }

    /**
     * ⛓ CONTENT SETS R3 — the world's content set (`params.content`): one box per
     * pack a world may ADD (`selectableContentPacks`: the packs `packs.json`'s
     * `content` table names, never a substrate's default pack, which is always in
     * the stack), in stack order. None ticked (the default) is the world as
     * before. Persists with the params (C3 pinned the round trip).
     * A pack with numbers of its own has a second box, shown while its first is ticked: `params.numbers`.
     */
    _renderContentField() {
        const row = document.createElement('div');
        row.className = CONTENT_FIELD_CLASS;
        const label = document.createElement('label');
        label.textContent = 'Content set';
        label.title = 'Themes added on top of each substrate\'s built-in content, in the order shown (a later one '
            + 'wins where two present the same thing). A theme changes the names, words and looks, never the logic. '
            + 'None ticked = the built-in content only.';
        row.appendChild(label);
        if (this._contentPackChoices == null) {
            this._ensureContentPackChoices();
            row.appendChild(document.createTextNode(this._contentPackError ? ` (unavailable: ${this._contentPackError})` : ' …'));
            return row;
        }
        if (!this._contentPackChoices.length) {
            row.appendChild(document.createTextNode(' (none available)'));
            return row;
        }
        row.appendChild(document.createTextNode(' built-in →'));
        const chosen = new Set(Array.isArray(this.params.content) ? this.params.content : []);
        for (const { id, title, numbersTitle } of this._contentPackChoices) {
            const opt = document.createElement('label');
            opt.title = title;
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.value = id;
            box.checked = chosen.has(id);
            const numbers = numbersTitle ? this._contentNumbersBox(id, numbersTitle) : null;
            box.addEventListener('change', () => {
                numbers?.follow(box.checked);
                const now = new Set(Array.isArray(this.params.content) ? this.params.content : []);
                if (box.checked) now.add(id); else now.delete(id);
                this.params.content = pickedContentList(this._contentPackChoices, now, this.params.content);
                this._saveToLocalStorage();
                this._followContentChoice();
            });
            opt.appendChild(box);
            opt.appendChild(document.createTextNode(` ${id}`));
            if (numbers) {
                // One group, so the second box stays with its set where the row wraps.
                const group = document.createElement('span');
                group.className = 'procgen-pipeline-content-set';
                group.appendChild(opt);
                group.appendChild(numbers.label);
                row.appendChild(group);
            } else row.appendChild(opt);
        }
        this._contentNotesEl = document.createElement('div');
        this._contentNotesEl.className = 'procgen-pipeline-content-notes';
        row.appendChild(this._contentNotesEl);
        this._showContentNotes();
        this._followContentChoice();
        return row;
    }

    /**
     * The second box of a set with numbers of its own. `follow(ticked)` shows it with its set's box, or hides it and drops
     * the choice. A set ticked anew starts with the original's numbers.
     */
    _contentNumbersBox(id, title) {
        const list = () => (Array.isArray(this.params.numbers) ? this.params.numbers : []);
        const choose = (on) => {
            const rest = list().filter((n) => n !== id);
            if (on) this.params.numbers = [...rest, id];
            else if (rest.length) this.params.numbers = rest;
            else delete this.params.numbers;
        };
        const label = document.createElement('label');
        label.className = 'procgen-pipeline-content-numbers';
        label.title = title;
        label.hidden = !(Array.isArray(this.params.content) && this.params.content.includes(id));
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = `${id}:numbers`;
        box.checked = list().includes(id);
        box.addEventListener('change', () => {
            choose(box.checked);
            this._saveToLocalStorage();
            this._followContentChoice();
        });
        label.appendChild(box);
        label.appendChild(document.createTextNode(' with its own numbers'));
        return { label, follow: (ticked) => { label.hidden = !ticked; box.checked = false; choose(false); } };
    }

    /**
     * What the ticked set means for the world as it is set up now: its substrates' documents (the item list shows their
     * names) and the sentences under the row. Asked again whenever the panel draws the row or saves an edit, and only when
     * something it depends on changed. Nothing ticked asks nobody.
     */
    async _followContentChoice() {
        const content = Array.isArray(this.params?.content) ? this.params.content : [];
        const io = this._contentIo ?? (typeof window !== 'undefined' && typeof window.fetch === 'function' ? browserPackIo() : null);
        if (!content.length && !this._contentChoiceKey) return;
        if (content.length && !io) return;
        const dict = this._activeSubstrateDict() ?? {};
        const counts = Object.fromEntries(Object.entries(dict).filter(([, n]) => Number(n) > 0).map(([id, n]) => [id, Number(n)]));
        const key = content.length ? JSON.stringify([content, this.mode, counts, this.params]) : null;
        if (key === this._contentChoiceKey) return;
        this._contentChoiceKey = key;
        const before = JSON.stringify(this.contentDocuments ?? {});
        let documents = {};
        let notes = [];
        try {
            [documents, notes] = await Promise.all([
                worldContentDocumentsOf(this, { resolvedLibraries: this.regionLibraries }, io ?? {}),
                loadContentNotes({ counts, content, mode: this.mode, params: this.params }, io ?? {}),
            ]);
        } catch (e) {
            notes = [e.message];
        }
        if (key !== this._contentChoiceKey) return; // changed meanwhile: the later answer counts
        this.contentDocuments = documents;
        this._contentNotes = notes;
        this._showContentNotes();
        if (JSON.stringify(documents) !== before) this.render();
    }

    _showContentNotes() {
        if (this._contentNotesEl) this._contentNotesEl.textContent = (this._contentNotes ?? []).join(' ');
    }

    // Lazily fetch the content picker's choices once; re-render when they land.
    _ensureContentPackChoices() {
        if (this._contentPackChoices != null || this._contentPackFetching) return;
        if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
        this._contentPackFetching = true;
        loadSelectableContentPacks()
            .then((choices) => { this._contentPackChoices = choices; this._contentPackError = null; })
            .catch((e) => { this._contentPackChoices = []; this._contentPackError = e.message; })
            .finally(() => { this._contentPackFetching = false; this.render(); });
    }

    _renderParams() {
        const section = document.createElement('div');
        section.className = 'procgen-pipeline-params';
        // Title supplied by the collapsible wrapper in render().

        const grid = document.createElement('div');
        grid.className = 'procgen-pipeline-grid';

        // Grid dims are user-controlled in grid-growth / top-down,
        // but shuffled-spiral and sphere-growth auto-size the grid —
        // hide the inputs in those modes so the user isn't led to
        // think they take effect.
        const showGridDims = this.mode !== 'shuffledSpiral'
            && this.mode !== 'sphereGrowth';
        // ⛓ C2: top-down's grid follows its source (up to 26 for the largest
        // committed one), so its cap is not grid growth's.
        const gridInputMax = this.mode === 'topDown' ? TOPDOWN_GRID_INPUT_MAX : GRID_GROWTH_INPUT_MAX;
        const fields = [
            { key: 'seed',              label: 'Seed',             min: 0 },
            ...(showGridDims ? [
                { key: 'gridWidth',     label: 'Grid width',       min: 1, max: gridInputMax },
                { key: 'gridHeight',    label: 'Grid height',      min: 1, max: gridInputMax },
            ] : []),
            // The per-REGION rows (region size, max items) are the shared
            // generation form's (procgenCore/regionGenerationForm.js); drawn
            // here, in the grid, for every substrate at once.
            ...REGION_GENERATION_FIELDS,
            ...(this.mode === 'sphereGrowth' ? [
                { key: 'sphereCount',   label: 'Spheres',          min: 1, max: 20 },
                { key: 'fillerCount',   label: 'Filler regions',   min: 0, max: 50 },
                { key: 'revisitPercent', label: 'Revisit %',       min: 0, max: 100 },
                {
                    key: 'spheresPerBatch', label: 'Spheres/batch', min: 0, max: 20,
                    nullable: true, placeholder: 'all',
                    title: 'How many spheres to grow per batch. "all" (default) is '
                        + 'the byte-identical step-major build; a smaller value grows '
                        + 'sphere-major (interleaving topology + regions per batch) and '
                        + 'intentionally produces a different world.',
                },
            ] : []),
        ];

        const gridKeys = Object.values(TOPDOWN_GRID_KEYS);
        for (const f of fields) {
            grid.appendChild(bagIntegerField(this.params, f, () => {
                // ⛓ F1: a typed grid axis is the user's, so a top-down save keeps it.
                if (gridKeys.includes(f.key)) this._handEditedGridKeys.add(f.key);
                this._saveToLocalStorage();
            }));
        }
        section.appendChild(grid);

        // Region XP effect dropdown. The selected mode is stamped on
        // every loop_costs.regions[name].xpEffect when loop mode is on;
        // costDataManager exposes it at runtime via getRegionXpEffect.
        // No effect if loop mode is off — the field is still written
        // but no mana deduction happens.
        const xpEffectRow = document.createElement('div');
        xpEffectRow.className = 'procgen-pipeline-field';
        const xpEffectLabel = document.createElement('label');
        xpEffectLabel.textContent = 'Region XP effect';
        xpEffectLabel.title = "Per-region XP discount mode applied to mana costs. 'Speed' / 'Both' are reserved for v2.";
        const xpEffectSelect = document.createElement('select');
        for (const opt of REGION_XP_EFFECT_OPTIONS) {
            const optEl = document.createElement('option');
            optEl.value = opt.value;
            optEl.textContent = opt.label;
            if (opt.disabled) optEl.disabled = true;
            xpEffectSelect.appendChild(optEl);
        }
        xpEffectSelect.value = this.params.regionXpEffect ?? 'cost';
        xpEffectSelect.addEventListener('change', () => {
            this.params.regionXpEffect = xpEffectSelect.value;
            this._saveToLocalStorage();
        });
        xpEffectRow.appendChild(xpEffectLabel);
        xpEffectRow.appendChild(xpEffectSelect);
        section.appendChild(xpEffectRow);

        section.appendChild(this._renderConceptsField());
        section.appendChild(this._renderContentField());

        // Stop-on-pool-empty toggle. When on, growMaze ends the
        // moment the item pool is exhausted; when off (default),
        // growth continues with empty item plans. Most useful in
        // quota mode, where the user wants exact region counts.
        if (this.mode === 'gridGrowth') {
            const stopRow = document.createElement('div');
            stopRow.className = 'procgen-pipeline-field';
            const stopLabel = document.createElement('label');
            stopLabel.textContent = 'Stop when item pool empty';
            stopLabel.title = 'End grid-growth as soon as the item pool runs out. Off → continue with empty item plans.';
            const stopInput = document.createElement('input');
            stopInput.type = 'checkbox';
            stopInput.checked = !!this.params.stopOnPoolEmpty;
            stopInput.addEventListener('change', () => {
                this.params.stopOnPoolEmpty = !!stopInput.checked;
                this._saveToLocalStorage();
            });
            stopRow.appendChild(stopLabel);
            stopRow.appendChild(stopInput);
            section.appendChild(stopRow);

            // Asymmetric-exit reconciliation mode. Cross-branch
            // stitching can leave one region with an exit to its
            // neighbor but no reciprocal. 'Add' inserts a back-exit
            // on the neighbor; 'Remove' drops the one-way forward
            // exit instead.
            const asymRow = document.createElement('div');
            asymRow.className = 'procgen-pipeline-field';
            const asymLabel = document.createElement('label');
            asymLabel.textContent = 'Asymmetric exits';
            asymLabel.title = 'How to handle a door between two rooms that only works one way. '
                + 'If the way back would be in a maze room, the one-way door is always removed.';
            const asymSelect = document.createElement('select');
            for (const opt of [
                { value: 'add', text: 'Add reciprocal back-exit' },
                { value: 'remove', text: 'Remove one-way forward exit' },
            ]) {
                const o = document.createElement('option');
                o.value = opt.value;
                o.textContent = opt.text;
                asymSelect.appendChild(o);
            }
            asymSelect.value = this.params.asymmetricExits ?? 'add';
            asymSelect.addEventListener('change', () => {
                this.params.asymmetricExits = asymSelect.value;
                this._saveToLocalStorage();
            });
            asymRow.appendChild(asymLabel);
            asymRow.appendChild(asymSelect);
            section.appendChild(asymRow);
        }

        // Loop-mode toggle. Renders below the numeric grid. When on,
        // every generated rules.json carries loop_costs + manaEnabled
        // sidecar fields, so the maze/textAdventure substrates deduct
        // mana on movement at runtime.
        const loopModeRow = document.createElement('div');
        loopModeRow.className = 'procgen-pipeline-field';
        const loopModeLabel = document.createElement('label');
        loopModeLabel.textContent = 'Enable loop mode';
        loopModeLabel.title = 'Embed loop_costs in rules.json and turn on per-region mana deduction';
        const loopModeInput = document.createElement('input');
        loopModeInput.type = 'checkbox';
        // The bag key it edits, as the number boxes carry it (a tutorial handle).
        loopModeInput.dataset.paramKey = 'enableLoopMode';
        loopModeInput.checked = !!this.params.enableLoopMode;
        loopModeInput.addEventListener('change', () => {
            this.params.enableLoopMode = !!loopModeInput.checked;
            this._saveToLocalStorage();
        });
        loopModeRow.appendChild(loopModeLabel);
        loopModeRow.appendChild(loopModeInput);
        section.appendChild(loopModeRow);

        // Discovery mode, separate from loop mode. 'Same as loop mode'
        // (default) writes nothing into the world: it comes up in Discovery
        // mode exactly when it is in loop mode. 'On' / 'Off' write the
        // rules.json discovery_mode block, so a saved world reopens the same.
        const discoveryRow = document.createElement('div');
        discoveryRow.className = 'procgen-pipeline-field procgen-pipeline-discovery-mode';
        const discoveryLabel = document.createElement('label');
        discoveryLabel.textContent = 'Discovery mode';
        discoveryLabel.title = 'Same as loop mode: Discovery is on exactly while loop mode is. '
            + 'On: in loop mode, as with loop mode; without it, walking into a region reveals it. '
            + 'Off: no Discovery, and Loops can plan through every region.';
        const discoverySelect = document.createElement('select');
        discoverySelect.dataset.paramKey = 'discoveryMode';
        for (const opt of DISCOVERY_MODE_OPTIONS) {
            const optEl = document.createElement('option');
            optEl.value = opt.value;
            optEl.textContent = opt.label;
            discoverySelect.appendChild(optEl);
        }
        discoverySelect.value = this.params.discoveryMode ?? 'follow';
        discoverySelect.addEventListener('change', () => {
            this.params.discoveryMode = discoverySelect.value;
            this._saveToLocalStorage();
        });
        discoveryRow.appendChild(discoveryLabel);
        discoveryRow.appendChild(discoverySelect);
        section.appendChild(discoveryRow);

        // Per-substrate parameter subsections — one per selected
        // substrate that declares panel parameters (maze: hazards;
        // bounce: fall behavior). Common parameters stay above; with
        // nothing selected the engine defaults to maze, so its
        // subsection shows then too.
        section.appendChild(this._renderSubstrateParamSections());

        const btnRow = document.createElement('div');
        btnRow.className = 'procgen-pipeline-btn-row';
        const saveBtn = this._btn('Save Params', () => this._saveToLocalStorage({ showFeedback: true }));
        const loadBtn = this._btn('Load Params', () => { this._loadFromLocalStorage(); this.render(); });
        const resetBtn = this._btn('Reset Defaults', () => {
            this.params = this._defaultParams();
            this.scenario = {
                items: { ...DEFAULT_SCENARIO.items },
                obstacles: { ...DEFAULT_SCENARIO.obstacles },
            };
            this._saveToLocalStorage();
            this.render();
        });
        btnRow.appendChild(saveBtn);
        btnRow.appendChild(loadBtn);
        btnRow.appendChild(resetBtn);
        section.appendChild(btnRow);
        return section;
    }

    // --- Actions + stats ---

    /**
     * ⛓ THE PANEL'S OWN GENERATION — `{ grid, rulesJson, stats, … }` from Run
     * all / a step's Compile, or null. Only a generation sets it; a world LOADED
     * into the app is `loadedMap` instead. Until tutorial-bugs (2026-10-10) any
     * world load replaced this with a sidecar reconstruction that has no
     * rulesJson, so the exports vanished and "Run all" on a complete sphere
     * pipeline lost its result. Setting it also brings the map back to it.
     */
    get result() { return this._result ?? null; }

    set result(value) {
        this._result = value;
        this._showingLoadedMap = false;
    }

    /** Paint a loaded world's map (`reconstructResultFromSidecars`) without touching the generation. */
    _showLoaded(reconstructed) {
        this.loadedMap = reconstructed;
        this._showingLoadedMap = true;
    }

    /** What the map and its stats line show: the loaded world if it came last, else the generation. */
    _mapResult() {
        return (this._showingLoadedMap && this.loadedMap) ? this.loadedMap : this.result;
    }

    _renderActions() {
        const section = document.createElement('div');
        section.className = 'procgen-pipeline-actions';
        // ⛓ When a loadable world last appeared — a new result.rulesJson, by
        // Run all or by a single step — drawn on the actions row: a tutorial
        // step's done check compares it with when the step began, so the
        // previous run's "Pipeline complete" cannot pass for this one's
        // (tutorialContext.js `sinceStep`).
        const rules = this.result?.rulesJson ?? null;
        if (rules && rules !== this._stampedRulesJson) this.lastGeneratedAt = Date.now();
        this._stampedRulesJson = rules;
        section.dataset.generatedAt = String(this.lastGeneratedAt ?? 0);
        const sphere = this.mode === 'sphereGrowth';
        const topDown = this.mode === 'topDown';
        const spiral = this.mode === 'shuffledSpiral';
        const completed = this._stepState?.completed ?? -1;
        const tdCompleted = this._tdState?.completed ?? -1;
        const spiralCompleted = this._spiralState?.completed ?? -1;

        // Step indicator (stepped modes): the step chips take the full first
        // row; the Run buttons sit on their own row below.
        if (sphere || topDown || spiral) {
            const ind = this._renderStepIndicator();
            ind.style.flexBasis = '100%';
            section.appendChild(ind);
        }

        // Primary button: "Generate" in single-shot modes; "Run all"
        // (run the sphere pipeline to completion from wherever it is) in
        // sphere mode.
        const gen = document.createElement('button');
        gen.className = 'procgen-pipeline-btn procgen-pipeline-btn-primary';
        gen.textContent = this.isGenerating
            ? 'Working…'
            : (sphere
                ? (completed >= 0 && completed < SPHERE_LAST_STEP ? 'Run all (finish)' : 'Run all')
                : (topDown && tdCompleted >= 0 && tdCompleted < TOPDOWN_LAST_STEP
                    ? 'Run all (finish)'
                    : (spiral && spiralCompleted >= 0 && spiralCompleted < SPIRAL_LAST_STEP
                        ? 'Run all (finish)' : 'Generate')));
        gen.disabled = this.isGenerating;
        gen.addEventListener('click', () => this._runGeneration());

        if (sphere) {
            // Sphere mode: a dedicated button row below the indicators. The next
            // step follows nextSphereStep (it loops 2a→3 per batch in sphere-
            // major mode), so the label can revisit 2a Allocate for the next
            // sphere before 4 Compile. "◀ Previous sphere" drops the most recent
            // sphere so it can be re-grown / edited.
            const btnRow = document.createElement('div');
            btnRow.className = 'procgen-pipeline-btn-row';
            btnRow.style.flexBasis = '100%';

            // Enabled only once at least one sphere has actually been BUILT (its
            // regions are on the grid) — there's a previous sphere to return to.
            const hasBuiltSphere = (this._stepState?.batchStart ?? 0) >= 1
                && !!this._stepState?.grow?.grid;
            const prevBtn = this._btn('◀ Previous sphere', () => this._stepBackSphere());
            prevBtn.disabled = this.isGenerating || !hasBuiltSphere;
            prevBtn.title = hasBuiltSphere
                ? 'Drop the most recently built sphere so you can re-grow or edit it'
                : 'No completed sphere to step back to yet';
            btnRow.appendChild(prevBtn);

            btnRow.appendChild(gen);

            const nextStep = this._stepState ? nextSphereStep(this._stepState) : 'plan';
            const nextIdx = nextStep ? SPHERE_STEPS.indexOf(nextStep) : -1;
            const nextBtn = document.createElement('button');
            nextBtn.className = 'procgen-pipeline-btn';
            nextBtn.textContent = nextIdx >= 0
                ? SPHERE_STEP_RUN_LABELS[nextIdx] : 'Pipeline complete';
            nextBtn.disabled = this.isGenerating || nextIdx < 0;
            nextBtn.addEventListener('click', () => this._runSphereStepNext());
            btnRow.appendChild(nextBtn);

            if (this._stepState) {
                btnRow.appendChild(this._btn('Reset', () => this._resetSphereSteps()));
                btnRow.appendChild(this._btn('Export envelope', () => this._exportEnvelope()));
            }
            // Load a saved / CLI-produced envelope OR a finalized sphere-growth
            // rules.json (e.g. from the APWorld Editor — reconstructed into an
            // append-ready envelope), and auto-resume from the first step whose
            // output is missing (no manual step selection).
            const envInput = document.createElement('input');
            envInput.type = 'file';
            envInput.accept = '.json,application/json';
            envInput.className = 'procgen-pipeline-envelope-input';
            envInput.style.display = 'none';
            envInput.addEventListener('change', async () => {
                const file = envInput.files?.[0];
                if (!file) return;
                const text = await file.text();
                this._loadEnvelopeFile(text, file.name);
            });
            const loadBtn = this._btn('Load envelope / rules.json', () => envInput.click());
            loadBtn.title = 'Load a saved envelope, or a finalized sphere-growth '
                + 'rules.json to reconstruct and grow further';
            btnRow.appendChild(loadBtn);
            btnRow.appendChild(envInput);
            section.appendChild(btnRow);

            // Append-sphere affordance — only on a COMPLETE pipeline. Grows one
            // more sphere: the goal is relocated into a new final sphere with the
            // entered items (a goal-only final sphere is reverted; see
            // appendSphere). Same engine path as `sphere-step append`.
            if (this._stepState?.completed === SPHERE_LAST_STEP && this._stepState?.compile) {
                const appendRow = document.createElement('div');
                appendRow.className = 'procgen-pipeline-btn-row';
                appendRow.style.flexBasis = '100%';
                const lbl = document.createElement('span');
                lbl.textContent = 'Append sphere — new items:';
                lbl.style.cssText = 'font-size:12px;color:#aaa;align-self:center;';
                const input = document.createElement('input');
                input.type = 'text';
                input.className = 'procgen-pipeline-append-items';
                input.placeholder = 'gem, orb  (comma-separated; optional)';
                input.value = this._appendItemsDraft ?? '';
                input.style.cssText = 'flex:1;min-width:140px;background:#1e1e1e;'
                    + 'border:1px solid #555;border-radius:3px;color:#ccc;font-size:12px;padding:3px 6px;';
                input.addEventListener('input', (e) => { this._appendItemsDraft = e.target.value; });
                input.addEventListener('keydown', (e) => { if (e.key === 'Enter') this._appendSphere(); });
                const appendBtn = this._btn('Append sphere', () => this._appendSphere());
                appendBtn.disabled = this.isGenerating;
                appendRow.append(lbl, input, appendBtn);
                section.appendChild(appendRow);
            }
        } else if (topDown) {
            // Top-down mode: a Run-next button row beside the primary (Generate /
            // Run all), mirroring sphere mode over the four top-down steps.
            const btnRow = document.createElement('div');
            btnRow.className = 'procgen-pipeline-btn-row';
            btnRow.style.flexBasis = '100%';
            btnRow.appendChild(gen);

            const nextStep = this._tdState ? nextTopDownStep(this._tdState) : 'layout';
            const nextIdx = nextStep ? TOPDOWN_STEPS.indexOf(nextStep) : -1;
            const nextBtn = document.createElement('button');
            nextBtn.className = 'procgen-pipeline-btn';
            nextBtn.textContent = nextIdx >= 0
                ? TOPDOWN_STEP_RUN_LABELS[nextIdx] : 'Pipeline complete';
            nextBtn.disabled = this.isGenerating || nextIdx < 0;
            nextBtn.addEventListener('click', () => this._runTopDownStepNext());
            btnRow.appendChild(nextBtn);

            if (this._tdState) {
                btnRow.appendChild(this._btn('Reset', () => this._resetTDSteps()));
            }
            section.appendChild(btnRow);
        } else if (spiral) {
            // Shuffled-spiral mode: a Run-next button row beside the primary
            // (Generate / Run all), mirroring top-down over the four spiral steps.
            const btnRow = document.createElement('div');
            btnRow.className = 'procgen-pipeline-btn-row';
            btnRow.style.flexBasis = '100%';
            btnRow.appendChild(gen);

            const nextStep = this._spiralState ? nextSpiralStep(this._spiralState) : 'arrange';
            const nextIdx = nextStep ? SPIRAL_STEPS.indexOf(nextStep) : -1;
            const nextBtn = document.createElement('button');
            nextBtn.className = 'procgen-pipeline-btn';
            nextBtn.textContent = nextIdx >= 0
                ? SPIRAL_STEP_RUN_LABELS[nextIdx] : 'Pipeline complete';
            nextBtn.disabled = this.isGenerating || nextIdx < 0;
            nextBtn.addEventListener('click', () => this._runSpiralStepNext());
            btnRow.appendChild(nextBtn);

            if (this._spiralState) {
                btnRow.appendChild(this._btn('Reset', () => this._resetSpiralSteps()));
            }
            section.appendChild(btnRow);
        } else {
            section.appendChild(gen);
        }

        // Live progress indicator (stepped modes): full-width row below
        // the button, rewritten per progress event by direct DOM
        // mutation while the async generation drain yields between
        // regions and generate-and-test attempts.
        if (this.isGenerating) {
            const prog = document.createElement('div');
            prog.className = 'procgen-pipeline-progress';
            this._progressEl = prog;
            section.appendChild(prog);
            this._updateProgressEl();
        } else {
            this._progressEl = null;
        }

        // Post-generation export actions, shown next to Generate once
        // a result is available. Hidden until then to keep the panel
        // uncluttered before there's anything to export. They act on the
        // panel's OWN generation, never on a loaded world's map (`loadedMap`,
        // which has no rulesJson).
        if (this.result?.rulesJson) {
            const json = stringifyRulesJson(this.result.rulesJson);
            const seedName = this.result.rulesJson?.seed_name || String(this.params.seed);
            const filename = `AP_${seedName}_rules.json`;

            const loadBtn = this._btn('Load into frontend', (e) => {
                e.preventDefault();
                this._loadIntoFrontend(this.result.rulesJson, loadBtn);
            });
            /**
             * ⛓ H4c — **ONE SPELLING, SIX DOORS.** "Open in APWorld Editor" is
             * what the Presets screen (H2), the marking tool, both lab pages and
             * the bounce editor say; this button said "Edit in" and was one of
             * the two that did. The label is the reader's only clue that these
             * are the same door from six places.
             */
            const editBtn = this._btn('Open in APWorld Editor', (e) => {
                e.preventDefault();
                this._editInApworldEditor(this.result.rulesJson, editBtn);
            });
            editBtn.title = 'Load this world into the APWorld Editor and open that panel';
            const downloadBtn = this._btn('Download rules.json', (e) => {
                e.preventDefault();
                this._downloadText(json, filename);
            });
            const copyBtn = this._btn('Copy JSON', (e) => {
                e.preventDefault();
                this._copyToClipboard(json, copyBtn);
            });
            section.appendChild(loadBtn);
            section.appendChild(editBtn);
            section.appendChild(downloadBtn);
            section.appendChild(copyBtn);
        }

        if (this.message) {
            const msg = document.createElement('span');
            msg.className = 'procgen-pipeline-message';
            msg.textContent = this.message;
            section.appendChild(msg);
        }
        if (this.warning) {
            const warn = document.createElement('div');
            warn.className = 'procgen-pipeline-warning';
            warn.textContent = this.warning;
            section.appendChild(warn);
        }
        // A line of its own, so it never takes the place of the message or the warning.
        const fillIn = sphere && !this.isGenerating ? sphereFillInLine(this._stepState) : null;
        if (fillIn) {
            const line = document.createElement('div');
            line.className = 'procgen-pipeline-fill-in';
            line.textContent = fillIn;
            section.appendChild(line);
        }
        return section;
    }

    // The step chips above the stepped-mode buttons (sphere: 1 → 2a → … → 4;
    // top-down: 1 Layout → 2 Realise → 3 Finalize → 4 Compile). Inline styles
    // so it renders without depending on panel CSS.
    _renderStepIndicator() {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:6px;font-size:12px;';
        const topDown = this.mode === 'topDown';
        const spiral = this.mode === 'shuffledSpiral';
        const labels = topDown ? TOPDOWN_STEP_LABELS
            : spiral ? SPIRAL_STEP_LABELS : SPHERE_STEP_LABELS;
        const completed = (topDown ? this._tdState?.completed
            : spiral ? this._spiralState?.completed
                : this._stepState?.completed) ?? -1;
        labels.forEach((label, i) => {
            const chip = document.createElement('span');
            const done = i <= completed;
            const next = i === completed + 1;
            chip.textContent = label;
            chip.style.cssText = 'padding:2px 8px;border-radius:10px;'
                + (done ? 'background:#2a5a35;color:#cfe9d6;'
                    : next ? 'background:#3a3a1a;color:#e8e0b0;border:1px solid #888;'
                        : 'background:#2a2a2a;color:#888;');
            wrap.appendChild(chip);
            if (i < labels.length - 1) {
                const arrow = document.createElement('span');
                arrow.textContent = '→';
                arrow.style.cssText = 'color:#666;';
                wrap.appendChild(arrow);
            }
        });

        // Sphere-major batch progress: in batch < all mode the 2a→3 chips
        // loop per batch, so surface which sphere(s) the loop is on. batchStart
        // counts the spheres whose regions are already on the grid.
        const st = this._stepState;
        if (st?.plan) {
            const total = st.plan.spheres.length;
            const batch = resolveSpheresPerBatch(st.config?.spheresPerBatch, total);
            if (batch < total) {
                const built = st.grow?.grid ? (st.batchStart ?? 0) : 0;
                const tag = document.createElement('span');
                tag.style.cssText = 'padding:2px 8px;border-radius:10px;'
                    + 'background:#1d3a4a;color:#bfe2f0;margin-left:8px;';
                tag.textContent = built >= total
                    ? `sphere-major (batch ${batch}): all ${total} spheres built`
                    : `sphere-major (batch ${batch}): ${built}/${total} spheres built`;
                wrap.appendChild(tag);
            }
        }
        return wrap;
    }

    // Content of the "Sphere pipeline" section: the editable plan, then
    // read-only feedback for each completed step.
    _renderSphereSteps() {
        const wrap = document.createElement('div');
        const st = this._stepState;
        // ⛓ A plan that FAILED (planSpheres threw — its sentence is already the
        //   panel's ERROR line) leaves no draft; drawing the editor over it threw
        //   `Cannot read properties of null (reading 'spheres')` out of the
        //   render, uncaught. Found by Cloudberry P4b's old-save probe; not
        //   runner-specific (a maze bundle whose pool is too small does it too).
        if (!st?.draft) return wrap;
        wrap.appendChild(this._renderStepBlock('1 Plan — edit, then run the next step',
            this._renderPlanEditor()));
        if (st.completed >= 1 && st.allocation) {
            wrap.appendChild(this._renderStepBlock('2a Allocate — region & filler counts per wave',
                this._renderAllocateEditor(st.allocation)));
        }
        if (st.completed >= 2 && st.nodes) {
            wrap.appendChild(this._renderStepBlock('2b Topology — substrate / parent / gate per region',
                this._renderTopologyEditor(st.nodes)));
        }
        if (st.completed >= 3 && st.tree) {
            wrap.appendChild(this._renderStepBlock('2c Item placement — move items between regions',
                this._renderItemsEditor(st.tree)));
        }
        if (st.completed >= 4 && st.grow) {
            wrap.appendChild(this._renderStepBlock('3 Build regions — edit / re-roll a region',
                this._renderRegionsEditor(st.grow)));
        }
        if (st.completed >= 5 && st.compile) {
            wrap.appendChild(this._renderStepBlock('4 Compile',
                this._renderCompileFeedback(st.compile)));
        }
        return wrap;
    }

    _renderStepBlock(title, contentEl) {
        const block = document.createElement('div');
        block.style.cssText = 'margin-bottom:10px;';
        const h = document.createElement('div');
        h.className = 'procgen-pipeline-scenario-subheader';
        h.textContent = title;
        block.appendChild(h);
        block.appendChild(contentEl);
        return block;
    }

    // The plan editor: a vertical list grouped by sphere (sphere 0 =
    // starting items), each item with ▲/▼ to move it one sphere. No
    // drag-and-drop. Warn-but-allow: flag empty spheres, Victory not
    // last, and a normally-starting item being gated.
    _renderPlanEditor() {
        const wrap = document.createElement('div');
        const st = this._stepState;
        const { draft } = st;
        const n = draft.spheres.length;
        const lastIdx = n - 1;
        const victoryId = st.cfg.victoryItemId;

        const warnings = [];
        for (let i = 1; i < n; i++) {
            if (draft.spheres[i].length === 0) {
                warnings.push(`Sphere ${i} is empty — growth will reject it.`);
            }
        }
        if (victoryId && !draft.spheres[lastIdx].includes(victoryId)) {
            warnings.push(`Victory (${victoryId}) is not in the last sphere.`);
        }
        for (const it of st.prep.startingItems) {
            const loc = draft.spheres.findIndex((s) => s.includes(it));
            if (loc > 0) {
                warnings.push(`"${it}" is normally a starting item; gating it may fail to grow.`);
            }
        }

        draft.spheres.forEach((items, sphereIdx) => {
            const group = document.createElement('div');
            group.style.cssText = 'margin-bottom:6px;';
            const header = document.createElement('div');
            header.className = 'procgen-pipeline-scenario-subheader';
            header.textContent = sphereIdx === 0
                ? 'Starting items (sphere 0)'
                : `Sphere ${sphereIdx}${sphereIdx === lastIdx ? ' (last)' : ''}`;
            group.appendChild(header);
            if (items.length === 0) {
                const empty = document.createElement('div');
                empty.style.cssText = 'opacity:0.6;font-style:italic;padding:2px 6px;';
                empty.textContent = sphereIdx === 0 ? '(none)' : '(empty)';
                group.appendChild(empty);
            }
            items.forEach((item, itemIdx) => {
                group.appendChild(
                    this._renderPlanItemRow(sphereIdx, itemIdx, item, lastIdx, victoryId));
            });
            wrap.appendChild(group);
        });

        const ctrl = document.createElement('div');
        ctrl.style.cssText = 'margin:6px 0;display:flex;gap:6px;';
        ctrl.appendChild(this._btn('+ sphere', () => {
            st.draft.spheres.push([]);
            this._onSpherePlanEdited();
        }));
        const minusBtn = this._btn('− sphere', () => {
            if (st.draft.spheres.length <= 2) return;
            const removed = st.draft.spheres.pop();
            st.draft.spheres[st.draft.spheres.length - 1].push(...removed);
            this._onSpherePlanEdited();
        });
        minusBtn.disabled = draft.spheres.length <= 2;
        ctrl.appendChild(minusBtn);
        wrap.appendChild(ctrl);

        if (warnings.length) {
            const w = document.createElement('div');
            w.className = 'procgen-pipeline-warning';
            w.textContent = warnings.join(' ');
            wrap.appendChild(w);
        }
        return wrap;
    }

    _renderPlanItemRow(sphereIdx, itemIdx, item, lastIdx, victoryId) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:1px 6px;';
        const name = document.createElement('span');
        name.style.cssText = 'flex:1;';
        name.textContent = item + (item === victoryId ? ' ★' : '');
        row.appendChild(name);
        const up = this._btn('▲', () => this._movePlanItem(sphereIdx, itemIdx, -1));
        up.title = 'Move up one sphere';
        up.disabled = sphereIdx === 0;
        row.appendChild(up);
        const down = this._btn('▼', () => this._movePlanItem(sphereIdx, itemIdx, +1));
        down.title = 'Move down one sphere';
        down.disabled = sphereIdx === lastIdx;
        row.appendChild(down);
        return row;
    }

    _movePlanItem(sphereIdx, itemIdx, dir) {
        const st = this._stepState;
        const target = sphereIdx + dir;
        if (target < 0 || target >= st.draft.spheres.length) return;
        const [item] = st.draft.spheres[sphereIdx].splice(itemIdx, 1);
        st.draft.spheres[target].push(item);
        this._onSpherePlanEdited();
    }

    // 2a Allocate editor — region count + filler count per wave, each with
    // +/− controls (free; warn-but-allow). Editing rebuilds fillerWaves from
    // the aggregate so 2b consumes the edited counts.
    _renderAllocateEditor(allocation) {
        const wrap = document.createElement('div');
        const st = this._stepState;
        const { regionsPerWave = [], fillersPerWave = [], fillerWaves = [] } = allocation;
        const spheres = st.plan?.spheres ?? [];
        const maxPer = st.cfg?.maxItemsPerRegion ?? 1;

        const totalRegions = regionsPerWave.reduce((a, b) => a + b, 0);
        const summary = document.createElement('div');
        summary.textContent = `${totalRegions} hosting region(s) + ${fillerWaves.length} filler(s)`;
        wrap.appendChild(summary);

        const warnings = [];
        regionsPerWave.forEach((rc, w) => {
            const itemCount = spheres[w]?.items.length ?? 0;
            const fc = fillersPerWave[w] ?? 0;
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:1px 6px;';
            const label = document.createElement('span');
            label.style.cssText = 'flex:1;';
            label.textContent = `wave ${w} (${itemCount} item${itemCount === 1 ? '' : 's'}): `
                + `${rc} region(s), ${fc} filler(s)`;
            row.appendChild(label);
            const minusR = this._btn('−rgn', () => this._adjustAllocRegions(w, -1));
            minusR.disabled = rc <= 0;
            row.appendChild(minusR);
            row.appendChild(this._btn('+rgn', () => this._adjustAllocRegions(w, +1)));
            const minusF = this._btn('−fill', () => this._adjustAllocFillers(w, -1));
            minusF.disabled = fc <= 0;
            row.appendChild(minusF);
            row.appendChild(this._btn('+fill', () => this._adjustAllocFillers(w, +1)));
            wrap.appendChild(row);

            if (itemCount > 0 && rc === 0) {
                warnings.push(`Wave ${w} has ${itemCount} item(s) but 0 regions — can't host them.`);
            } else if (rc * maxPer < itemCount) {
                warnings.push(`Wave ${w}: ${itemCount} items but only ${rc}×${maxPer} `
                    + 'region capacity — regions will overflow.');
            }
        });
        if (fillerWaves.length > totalRegions) {
            warnings.push(`${fillerWaves.length} fillers for ${totalRegions} hosting `
                + 'region(s) — unusually many.');
        }

        if (warnings.length) {
            const w = document.createElement('div');
            w.className = 'procgen-pipeline-warning';
            w.textContent = warnings.join(' ');
            wrap.appendChild(w);
        }
        return wrap;
    }

    _adjustAllocRegions(wave, dir) {
        const a = this._stepState?.allocation;
        if (!a) return;
        a.regionsPerWave[wave] = Math.max(0, (a.regionsPerWave[wave] ?? 0) + dir);
        this._invalidateFrom(1);
    }

    _adjustAllocFillers(wave, dir) {
        const a = this._stepState?.allocation;
        if (!a) return;
        a.fillersPerWave[wave] = Math.max(0, (a.fillersPerWave[wave] ?? 0) + dir);
        // Rebuild fillerWaves (draw order) from the edited aggregate, in wave
        // order — 2b consumes fillerWaves, so the edited counts take effect.
        a.fillerWaves = [];
        a.fillersPerWave.forEach((c, w) => {
            for (let i = 0; i < c; i++) a.fillerWaves.push(w);
        });
        this._invalidateFrom(1);
    }

    // 2b Topology editor — per region: substrate / parent / gate dropdowns
    // (free; warn-but-allow). Reparent targets are earlier-index nodes only
    // (preserving realisation order so 3 doesn't crash); cross-wave parents,
    // off-vocabulary gates, etc. are allowed but flagged. Edits recompute the
    // derived bookkeeping via rebuildSphereTopology and surface its warnings.
    _renderTopologyEditor(nodes) {
        const wrap = document.createElement('div');
        const st = this._stepState;
        const subOpts = Object.keys(this._activeSubstrateDict());
        const planItems = [...new Set((st.plan?.spheres ?? []).flatMap((s) => s.items))];
        const sphereTag = this._itemSphereTag();

        const subs = {};
        for (const nd of nodes) subs[nd.substrate] = (subs[nd.substrate] ?? 0) + 1;
        const fillers = nodes.filter((nd) => nd.isFiller).length;
        const summary = document.createElement('div');
        summary.textContent = `${nodes.length} regions (${fillers} filler) · `
            + Object.entries(subs).map(([s, c]) => `${s}×${c}`).join(', ');
        wrap.appendChild(summary);

        // View toggle: tree (indented directory tree) vs flat (index order).
        wrap.appendChild(this._renderTopologyViewToggle());

        // Build the parent→children map. parent < index always holds, so the
        // graph is a single tree rooted at the parent==null node. Each node
        // carries its inline controls either way.
        const children = nodes.map(() => []);
        let root = null;
        nodes.forEach((nd) => {
            if (nd.parent == null) { if (root == null) root = nd.index; }
            else if (nodes[nd.parent]) children[nd.parent].push(nd.index);
        });
        if (this._topologyView === 'tree' && root != null) {
            const ctx = { nodes, children, subOpts, planItems, sphereTag, container: wrap };
            this._renderTopoTreeNode(root, '', true, true, ctx);
        } else {
            // Flat: numerical index order (also the no-root fallback).
            nodes.forEach((nd) => wrap.appendChild(
                this._renderTopologyRow(nd, nodes, subOpts, planItems, sphereTag, '')));
        }

        const warns = st.topologyWarnings ?? [];
        if (warns.length) {
            const w = document.createElement('div');
            w.className = 'procgen-pipeline-warning';
            w.textContent = warns.join(' ');
            wrap.appendChild(w);
        }
        return wrap;
    }

    // Tree / flat view radio toggle for the 2b topology editor.
    _renderTopologyViewToggle() {
        const row = document.createElement('div');
        row.style.cssText = 'margin:2px 6px 4px;font-size:11px;';
        for (const opt of [
            { value: 'tree', text: 'Tree view' },
            { value: 'flat', text: 'Flat (index order)' },
        ]) {
            const wrap = document.createElement('label');
            wrap.style.marginRight = '10px';
            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'procgen-pipeline-topology-view';
            radio.value = opt.value;
            radio.checked = this._topologyView === opt.value;
            radio.addEventListener('change', () => {
                if (radio.checked) {
                    this._topologyView = opt.value;
                    this.render();
                }
            });
            wrap.appendChild(radio);
            wrap.appendChild(document.createTextNode(` ${opt.text}`));
            row.appendChild(wrap);
        }
        return row;
    }

    // Recurse the topology tree, drawing directory-style branch glyphs. Each
    // node renders as one control row prefixed by its tree connector; updates
    // live because the whole editor re-renders on every edit.
    _renderTopoTreeNode(idx, ancestorPrefix, isLast, isRoot, ctx) {
        const { nodes, children, subOpts, planItems, sphereTag, container } = ctx;
        const connector = isRoot ? '' : (isLast ? '└─ ' : '├─ ');
        container.appendChild(
            this._renderTopologyRow(nodes[idx], nodes, subOpts, planItems, sphereTag,
                ancestorPrefix + connector));
        const childPrefix = ancestorPrefix + (isRoot ? '' : (isLast ? '   ' : '│  '));
        const kids = children[idx];
        kids.forEach((childIdx, i) => {
            this._renderTopoTreeNode(childIdx, childPrefix, i === kids.length - 1, false, ctx);
        });
    }

    _renderTopologyRow(node, nodes, subOpts, planItems, sphereTag = () => '', treePrefix = '') {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:4px;padding:1px 6px;'
            + 'font-size:11px;flex-wrap:nowrap;';
        const label = document.createElement('span');
        // Monospace + pre so the tree glyphs and indentation align.
        label.style.cssText = 'font-family:monospace;white-space:pre;';
        label.textContent = `${treePrefix}#${node.index} w${node.wave}${node.isFiller ? 'f' : ''}`
            + `${node.parent == null ? '' : `/${node.side ?? '?'}`}`;
        row.appendChild(label);

        // Substrate dropdown.
        const subSel = document.createElement('select');
        subSel.title = 'Substrate for this region';
        for (const id of subOpts) {
            const opt = document.createElement('option');
            opt.value = id; opt.textContent = id;
            if (id === node.substrate) opt.selected = true;
            subSel.appendChild(opt);
        }
        // A substrate not in the active dict (shouldn't happen) still shows.
        if (!subOpts.includes(node.substrate)) {
            const opt = document.createElement('option');
            opt.value = node.substrate; opt.textContent = node.substrate; opt.selected = true;
            subSel.appendChild(opt);
        }
        subSel.addEventListener('change', () => {
            node.substrate = subSel.value;
            this._applyTopologyEdit();
        });
        row.appendChild(subSel);

        // Parent dropdown (root is fixed; others pick an earlier-index node).
        if (node.parent == null) {
            const rootTag = document.createElement('span');
            rootTag.textContent = 'root';
            rootTag.style.cssText = 'opacity:0.7;';
            row.appendChild(rootTag);
        } else {
            const parSel = document.createElement('select');
            parSel.title = 'Parent region (earlier regions only)';
            for (let i = 0; i < node.index; i++) {
                const opt = document.createElement('option');
                opt.value = String(i);
                opt.textContent = `↰ #${i} w${nodes[i].wave}`;
                if (i === node.parent) opt.selected = true;
                parSel.appendChild(opt);
            }
            parSel.addEventListener('change', () => {
                node.parent = Number(parSel.value);
                this._applyTopologyEdit();
            });
            row.appendChild(parSel);
        }

        // Gate dropdown (— = ungated; or any plan item — warn if off-wave).
        const gateSel = document.createElement('select');
        gateSel.title = 'Entry gate item';
        const cur = (node.gate ?? [])[0] ?? '';
        const noneOpt = document.createElement('option');
        noneOpt.value = ''; noneOpt.textContent = 'gate —';
        if (!cur) noneOpt.selected = true;
        gateSel.appendChild(noneOpt);
        const items = cur && !planItems.includes(cur) ? [...planItems, cur] : planItems;
        for (const it of items) {
            const opt = document.createElement('option');
            opt.value = it; opt.textContent = `gate ${it}${sphereTag(it)}`;
            if (it === cur) opt.selected = true;
            gateSel.appendChild(opt);
        }
        gateSel.addEventListener('change', () => {
            node.gate = gateSel.value ? [gateSel.value] : [];
            this._applyTopologyEdit();
        });
        row.appendChild(gateSel);
        return row;
    }

    // Apply a 2b structural edit: recompute the tree's derived bookkeeping
    // (sides / childGates / gateCounts) deterministically, stash the advisory
    // warnings, and invalidate 2c..4 (the edited nodes re-flow through them).
    _applyTopologyEdit() {
        const st = this._stepState;
        const { warnings } = rebuildSphereTopology(st.plan, st.nodes, {
            regionParams: st.growConfig?.regionParams ?? {},
        });
        st.topologyWarnings = warnings;
        this._invalidateFrom(2);
    }

    // item → " (S2)" / " (S2,S3)" sphere label from the current plan, for the
    // 2b gate dropdown and 2c item rows. An item can span spheres (count gates).
    _itemSphereTag() {
        const itemSpheres = new Map();
        (this._stepState?.plan?.spheres ?? []).forEach((s) => {
            for (const it of s.items) {
                if (!itemSpheres.has(it)) itemSpheres.set(it, new Set());
                itemSpheres.get(it).add(s.sphere);
            }
        });
        return (item) => {
            const set = itemSpheres.get(item);
            return set ? ` (${[...set].sort((a, b) => a - b).map((n) => `S${n}`).join(',')})` : '';
        };
    }

    // 2c Item placement editor — which items live in which region, with a
    // per-item dropdown to move it to another region (free; warn-but-allow).
    _renderItemsEditor(tree) {
        const wrap = document.createElement('div');
        const st = this._stepState;
        const nodes = tree.nodes ?? [];
        const maxPer = st.cfg?.maxItemsPerRegion ?? Infinity;
        // Home wave per item name (from the plan) for cross-wave warnings: a
        // wave-w node hosts plan.spheres[w] items. Duplicate names (count
        // gates) map to their first sphere — advisory only.
        const homeWave = new Map();
        (st.plan?.spheres ?? []).forEach((s, w) => {
            for (const it of s.items) if (!homeWave.has(it)) homeWave.set(it, w);
        });
        const sphereTag = this._itemSphereTag();

        const placed = nodes.reduce((a, nd) => a + (nd.items?.length ?? 0), 0);
        const summary = document.createElement('div');
        summary.textContent = `${placed} item(s) placed across ${nodes.length} region(s)`;
        wrap.appendChild(summary);

        const warnings = [];
        nodes.forEach((nd) => {
            if ((nd.items?.length ?? 0) === 0) return; // only regions holding items
            if (nd.items.length > maxPer) {
                warnings.push(`#${nd.index} holds ${nd.items.length} > ${maxPer} `
                    + 'items/region (geometry may fail to realise).');
            }
            const group = document.createElement('div');
            group.style.cssText = 'margin-bottom:4px;';
            const header = document.createElement('div');
            header.className = 'procgen-pipeline-scenario-subheader';
            header.textContent = `#${nd.index} w${nd.wave} ${nd.substrate}`
                + `${nd.isFiller ? ' (filler)' : ''} — ${nd.items.length} item(s)`;
            group.appendChild(header);
            nd.items.forEach((it, itemIdx) => {
                const wrongWave = homeWave.has(it.item) && homeWave.get(it.item) !== nd.wave;
                if (wrongWave) {
                    warnings.push(`"${it.item}" sits in wave ${nd.wave} but belongs to `
                        + `wave ${homeWave.get(it.item)} — the oracle will mismatch.`);
                }
                group.appendChild(
                    this._renderItemMoveRow(nd, itemIdx, nodes, wrongWave, sphereTag));
            });
            wrap.appendChild(group);
        });

        if (warnings.length) {
            const w = document.createElement('div');
            w.className = 'procgen-pipeline-warning';
            w.textContent = warnings.join(' ');
            wrap.appendChild(w);
        }
        return wrap;
    }

    _renderItemMoveRow(node, itemIdx, nodes, wrongWave, sphereTag = () => '') {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:1px 6px;';
        const it = node.items[itemIdx];
        const name = document.createElement('span');
        name.style.cssText = 'flex:1;' + (wrongWave ? 'color:#d8a000;' : '');
        name.textContent = it.item + sphereTag(it.item) + (wrongWave ? ' ⚠' : '');
        row.appendChild(name);
        const sel = document.createElement('select');
        sel.title = 'Move this item to another region';
        nodes.forEach((target) => {
            const opt = document.createElement('option');
            opt.value = String(target.index);
            opt.textContent = `→ #${target.index} w${target.wave}`;
            if (target.index === node.index) opt.selected = true;
            sel.appendChild(opt);
        });
        sel.addEventListener('change', () => {
            this._moveTreeItem(node.index, itemIdx, Number(sel.value));
        });
        row.appendChild(sel);
        return row;
    }

    // Move a placed item from one region to another, then re-id every
    // region's items by position (loc_N) so ids stay canonical (matching
    // placeSphereTreeItems). Invalidates 3/4 (the edited tree feeds 3).
    _moveTreeItem(fromNodeIdx, itemIdx, toNodeIdx) {
        const st = this._stepState;
        if (fromNodeIdx === toNodeIdx) { this.render(); return; }
        const nodes = st.tree?.nodes ?? st.nodes ?? [];
        const from = nodes[fromNodeIdx];
        const to = nodes[toNodeIdx];
        if (!from || !to) return;
        const [it] = from.items.splice(itemIdx, 1);
        if (!it) return;
        to.items.push({ id: it.id, item: it.item });
        for (const nd of nodes) nd.items.forEach((x, i) => { x.id = `loc_${i}`; });
        this._invalidateFrom(3);
    }

    _renderRegionsFeedback(stats, seconds) {
        const wrap = document.createElement('div');
        const parts = [`regions built ${stats.regionsBuilt}`];
        if (stats.teleportersPlaced != null) parts.push(`teleporters ${stats.teleportersPlaced}`);
        if (stats.quotaFallbacks) parts.push(`quota fallbacks ${stats.quotaFallbacks}`);
        if (stats.stopReason) parts.push(`stop: ${stats.stopReason}`);
        if (seconds) parts.push(`${seconds.toFixed(1)}s`);
        wrap.textContent = `${parts.join(' · ')} (full grid below)`;
        return wrap;
    }

    // 3 Build regions editor — launcher: the stats line, then one row per
    // realised region (`#i wN`) with a substrate dropdown (manual per-region
    // override, any sphere-capable substrate — re-runs 3), [Edit ▸] (opens the
    // substrate-appropriate per-region editor) and [Re-roll 🎲] (regenerates
    // that one region's interior on a bumped seed, keeping its exits/
    // locations/rules fixed). Edit/Re-roll write back into st.grow.grid and
    // invalidate 4 only (geometry changes don't touch the logical tree); the
    // substrate override invalidates 3 (a full re-realise). The composite grid
    // (rendered below after 4) is also click-to-select; see _renderGrid.
    _renderRegionsEditor(grow) {
        const wrap = document.createElement('div');
        wrap.appendChild(this._renderRegionsFeedback(grow.stats, this._stepState?.seconds));

        const nodes = this._stepState?.tree?.nodes ?? [];
        const grid = grow.grid;
        nodes.forEach((nd) => {
            const region = grid?.getRegion?.(nd.cell);
            if (!region) return;
            wrap.appendChild(this._renderRegionEditRow(nd, region));
        });
        if (nodes.length === 0) {
            const hint = document.createElement('div');
            hint.className = 'procgen-pipeline-hint';
            hint.textContent = '(no tree nodes — re-run from 2 to populate the region list)';
            wrap.appendChild(hint);
        }
        return wrap;
    }

    _renderRegionEditRow(node, region) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:1px 6px;';
        const label = document.createElement('span');
        label.style.cssText = 'flex:1;';
        const itemCount = node.items?.length ?? 0;
        label.textContent = `#${node.index} w${node.wave}`
            + `${node.isFiller ? ' (filler)' : ''}`
            + `${itemCount ? ` — ${itemCount} item(s)` : ''}`;
        const editStatus = this._editStatusOf(region);
        if (editStatus) {
            const flag = document.createElement('span');
            flag.className = 'procgen-pipeline-edit-status';
            flag.textContent = editStatus.flagged ? ' ⚠ edited, uncertified' : ' ✎ edited';
            flag.title = editStatus.text;
            if (editStatus.flagged) flag.style.color = '#d04040';
            label.appendChild(flag);
        }
        row.appendChild(label);

        // Per-region substrate override. Unlike the 2b topology dropdown (scoped
        // to the quota mix), this offers ANY sphere-capable substrate so a single
        // region can use one that isn't in the quotas. Changing it re-runs 3.
        const subSel = document.createElement('select');
        subSel.className = 'procgen-pipeline-region-substrate';
        subSel.dataset.index = String(node.index);
        // ⛓ REGISTRATION ORDER RO2 — the options in the user's substrate order.
        const subOpts = inSubstrateOrder(this._sphereCapableSubstrates());
        const list = subOpts.includes(node.substrate) ? subOpts : [...subOpts, node.substrate];
        // ⛓ SUBSTRATE CHART S4 — each option shows the label (its VALUE stays the
        //   id) and carries its card; the select's own hover is the CHOSEN
        //   substrate's card above the override sentence (a closed select's
        //   title is the one hover every browser shows).
        const cards = substrateCards(substrateRegistry.getAll());
        for (const id of list) {
            const opt = document.createElement('option');
            opt.value = id;
            opt.textContent = cards.get(id)?.label ?? id;
            if (cards.has(id)) opt.title = cards.get(id).text;
            if (id === node.substrate) opt.selected = true;
            subSel.appendChild(opt);
        }
        const overrideSentence = 'Substrate for this region (manual override — not limited by the quota mix)';
        const chosen = cards.get(node.substrate);
        subSel.title = chosen ? `${chosen.text}\n\n${overrideSentence}` : overrideSentence;
        subSel.addEventListener('change', () => this._changeRegionSubstrate(node, subSel.value));
        row.appendChild(subSel);

        const edit = this._btn('Edit ▸', () => this._editRegion(region, node));
        edit.title = 'Open the per-region geometry editor';
        row.appendChild(edit);

        const reroll = this._btn('Re-roll 🎲', () => this._reRollRegion(region, node));
        reroll.title = "Regenerate this region's interior on a new seed (keeps exits/locations)";
        row.appendChild(reroll);

        // F5 — capture this region into the working library (substrates with a
        // captureLibraryEntry hook only; the working library exports from the
        // Region libraries section).
        if (typeof substrateRegistry.get(region?.substrate)?.captureLibraryEntry === 'function') {
            const save = this._btn('Save to library ▸', () => this._captureRegionToLibrary(region));
            save.title = 'Serialize this region into the working library (Region libraries section)';
            row.appendChild(save);
        }
        return row;
    }

    // Registered substrates sphere growth can realise: procedural
    // (generateRegionCore) or spec-targeted zone (generateZoneForSpecs[Gen]). NOT
    // limited to the quota mix, so a per-region override can pick any usable
    // substrate. Excludes zone-count-only (omsi) and opaque (flash) substrates,
    // which the grow loop rejects. The test is procgenCore's
    // regionRealiserKind — the hub's Initialise targets and the capability
    // chart ask the same function.
    _sphereCapableSubstrates() {
        return substrateRegistry.getAll()
            .filter((s) => regionRealiserKind(s) !== null)
            .map((s) => s.id);
    }

    // 3 per-region substrate override. The substrate lives on the tree node
    // (st.tree.nodes === st.nodes) and doesn't affect topology/items, so re-run
    // 3 Build (+ 4) only — keeping the tree + rng snapshot (_invalidateFrom(3)).
    // A FULL 3 re-run (not an in-place swap) is what a substrate change needs: it
    // re-realises every region and re-runs the whole-grid stitch/wall pass once at
    // the end, so a to/from-maze change — whose exit tile positions feed adjacency
    // stitching — stays consistent (the reason maze isn't safe to re-roll alone).
    _changeRegionSubstrate(node, value) {
        if (!node || value === node.substrate) return;
        const refusal = changeKindRefusal(this._stepState?.config);
        if (refusal) return this._sayOnly(refusal); // the redraw sets the menu back
        // A RECORDED op staged at ②c (the node it writes is ②b's, which is
        // where an undo rewinds to). The old body — mutate + _invalidateFrom(3)
        // — is exactly what the binding + the derived stage now do.
        this._recordEdit({
            op: 'set-substrate', region_id: sphereNodeKey(node), substrate: value,
        });
    }

    // Look up the tree node backing a grid region (by region_id), so a launch
    // from the composite grid (which only has the region) can recover the node
    // needed to rebuild the editor contract / re-roll specs.
    _nodeForRegion(region) {
        const nodes = this._stepState?.tree?.nodes ?? [];
        return nodes.find((nd) => nd.region_id === region?.region_id) ?? null;
    }

    // Edit ▸ — route by region.substrate via the regionEditors registry, with a
    // graceful fallback when no editor exists for that substrate yet.
    _editRegion(region, node = null) {
        const open = getRegionEditor(region?.substrate);
        if (!open) {
            this.message = `No region editor for "${region?.substrate}" yet.`;
            this.warning = '';
            this.render();
            return;
        }
        const nd = node ?? this._nodeForRegion(region);
        const writeBack = (editedRegion) => this._onRegionEdited(region, editedRegion, nd);
        const st = this._stepState;
        if (roomEditorKindOf(region?.substrate) === 'lab') {
            return this._openLabRoom(region, {
                ...(st?.growConfig?.itemLib ? { baseItemLib: st.growConfig.itemLib } : {}),
                itemPool: Object.keys(this.scenario?.items ?? {}),
            }, writeBack, () => !!this._stepState?.grow?.grid?.allRegions().includes(region));
        }
        const contract = this._buildRegionContract(region, nd);
        return this._openPanelRoom(region, { region, contract, onSave: writeBack });
    }

    // ⛓ A `kind: 'lab'` editor (maze, Seedling) takes a SET DOCUMENT, not a
    // region: the substrate's own `regionRoundTrip` builds it and reads the save
    // back (pipelineRoomEdit.js — the declaration the APWorld editor's Edit ▸
    // uses), and `writeBack` gets a live region descriptor exactly as a panel
    // editor's save hands one. Every refusal on the way is SHOWN.
    // ⛓ `stillThere()` answers whether the very region the room was opened from (the OBJECT, not its name) is still on
    // the grid its save would be written to. ⚖ the maintainer 2026-12-20: once it is not, the room is given up.
    async _openLabRoom(region, ctxOpts, writeBack, stillThere) {
        const name = region.region_id;
        const editing = () => {
            this.message = `Editing "${name}" in the ${region.substrate} lab. `
                + 'Save there (close the room) to write it back here.';
            this.warning = '';
            this.render();
        };
        let opened;
        try {
            opened = await openPipelineRoom(region, ctxOpts);
        } catch (err) {
            opened = { ok: false, why: err.message };
        }
        if (!opened.ok) return this._showEditRefusal(opened.why);
        // ⚖ The same room again, still open: nothing is reloaded, the lab comes to the front
        const open = this._labRooms.openAt(region);
        if (open) {
            open.handle.raise();
            return editing();
        }
        const mine = this._labRooms.start(region, region.substrate, { name, stillThere });
        const ended = (text) => {
            if (mine.over) return; // given up for a later press, which has its own line
            this._labRooms.end(mine);
            this.message = text;
            this.warning = '';
            this.render();
        };
        const handle = await openRoomEditor(region.substrate, {
            ...opened.session,
            onLeft: (how) => ended(leftWithoutCloseText(name, how)),
            onRefused: (why, page) => ended(notOpenedText(name, page, why)),
            onSave: (saved) => {
                this._labRooms.end(mine);
                regionFromPipelineSave(opened, saved).then(
                    (out) => (out.error ? this._showEditRefusal(out.error, 'Save') : writeBack(out.region)),
                    (err) => this._showEditRefusal(err.message, 'Save'),
                );
            },
        });
        if (handle?.refused) return ended(notOpenedText(name, handle.page, handle.refused));
        if (handle?.ok === false) this._labRooms.end(mine);
        if (!this._reportEditDoor(handle, region)) return;
        if (this._labRooms.opened(mine, handle)) editing();
    }

    /** Give up on every room open in a lab: nothing is written back, and the labs are told. */
    _closeLabRooms() {
        for (const room of this._labRooms.all()) this._labRooms.close(room);
    }

    /** ⚖ A run that replaced the region took the open room's way back with it: said now, once, in front of the run's own line. */
    _dropLabRoomsOffGrid() {
        const gone = this._labRooms.all().filter((room) => !room.stillThere());
        for (const room of gone) this._labRooms.close(room);
        const open = gone.filter((room) => room.handle);
        if (open.length) this.message = [...open.map((room) => leftWithoutCloseText(room.name, { reopen: false })), this.message].filter(Boolean).join(' ');
    }

    // ⛓ A `kind: 'panel'` door (bounce), through the ONE opener: its panel is
    // created when the layout has none (⚖ region-editor-launch Q1).
    async _openPanelRoom(region, session) {
        let handle;
        try {
            handle = await openRoomEditor(region.substrate, session);
        } catch (err) {
            handle = { ok: false, why: err.message };
        }
        return this._reportEditDoor(handle, region);
    }

    // ⛔ The door's refusal is a RETURN VALUE (labRoomEditor's `{ok:false, why}`);
    // one returned to nobody is a button that does nothing and says nothing.
    // Answers true when the door opened (or answers nothing — a panel door).
    _reportEditDoor(handle, region) {
        if (handle && handle.ok === false) {
            this._showEditRefusal(handle.why);
            return false;
        }
        return true;
    }

    _sayOnly(message) {
        this.message = message;
        this.warning = '';
        this.render();
    }

    _showEditRefusal(why, what = 'Edit') {
        this.message = '';
        this.warning = `${what} refused: ${why}`;
        this.render();
    }

    // Reconstruct the realiser contract for a region from its node + the tree:
    // the exit/location specs the realiser used, so the editor can re-emit rules
    // from a hand-edited level and stay consistent with the logical tree.
    // Substrates with a region editor get the full contract via the engine's
    // generic buildRegionContract dispatcher (which calls the substrate's
    // buildRegionContract hook); other substrates fall back to the payload-only
    // shape.
    _buildRegionContract(region, node) {
        const payload = region?.playable_payload ?? {};
        const params = payload.params ?? {};
        const base = {
            sidePortals: params.sidePortals ?? {},
            physicsProfile: params.physics?.profile ?? 'experimental',
            node: node ?? null,
        };
        const st = this._stepState;
        // Items the player is expected to hold when this region first becomes
        // accessible: everything placed in EARLIER spheres (strict `w < node.wave`
        // — items at this region's own wave are gated behind reaching it, so
        // they're not yet held). Computed independently of the substrate contract
        // below so it survives even if buildRegionContract throws. See §5 of
        // the sphere-growth apworld-integration design.
        if (node && st?.plan) {
            base.expectedItems = (st.plan.spheres ?? [])
                .slice(0, node.wave ?? 0)
                .flatMap((s) => s.items ?? []);
        }
        if (getRegionEditor(region?.substrate) && node && st?.tree && st?.grow?.grid) {
            try {
                Object.assign(base, buildRegionContract(
                    region.substrate, node, st.tree, st.grow.grid,
                    st.growConfig.regionSize, st.growConfig.regionParams ?? {},
                ));
                // The raw bounce params seed the editor's generation-settings
                // section; the world item pool feeds its per-pickup item picker.
                base.regionParams = st.growConfig.regionParams ?? {};
                base.itemPool = Object.keys(this.scenario?.items ?? {});
            } catch (err) {
                base.contractError = err.message;
            }
        }
        return base;
    }

    // Re-roll 🎲 — regenerate ONE region's interior on a bumped seed, keeping
    // its entrances/exits/locations/rules fixed (so neighbours + the oracle
    // don't desync). Bounce (zone) only; the engine helper rejects maze with a
    // clear message. Invalidates 4 (the user re-runs Compile; the oracle is the
    // backstop).
    _reRollRegion(region, node = null) {
        const st = this._stepState;
        const nd = node ?? this._nodeForRegion(region);
        if (!st?.grow?.grid || !st.tree || !nd) {
            this.message = 'Re-roll unavailable — re-run from 3 first.';
            this.warning = '';
            this.render();
            return;
        }
        const refusal = openedRoomsRefusal(st.config, 'reRoll', [nd.substrate]);
        if (refusal) return this._sayOnly(refusal);
        // `n` comes from the RECORDING, not a session counter: that is what
        // makes the re-roll reproducible from `config + seed + edits` and what
        // makes undo rewind the count. The seed derivation itself was already
        // pure in (seed, region_id, n) — only its location was this file.
        const key = sphereNodeKey(nd);
        this._recordEdit({
            op: 're-roll', region_id: key, n: reRollCountFor(st.edits, key) + 1,
        });
    }

    // Write-back from an editor save (pipeline mode): splice the edited region
    // into the live grid and invalidate 4 only (the user re-runs Compile; the
    // oracle is the backstop). Leaves the logical tree untouched.
    // ⛓ region-editor-launch S2 — an edited region's flag, as its substrate
    // declares it (`regionEditStatus`), or null. The panel names no substrate.
    _editStatusOf(region) {
        try {
            return substrateRegistry.get(region?.substrate)?.regionEditStatus?.(region?.playable_payload) ?? null;
        } catch {
            return null;
        }
    }

    _onRegionEdited(origRegion, editedRegion, node) {
        const st = this._stepState;
        const grid = st?.grow?.grid;
        const cell = node?.cell ?? this._nodeForRegion(origRegion)?.cell;
        // ⛔ Said, not dropped: a Save that arrives after a re-run cleared the
        //   grid (or moved the region) would otherwise vanish without a word.
        if (!grid || !editedRegion || !cell || grid.getRegion(cell) !== origRegion) {
            return this._showEditRefusal(`"${origRegion.region_id}" is no longer on this run's grid `
                + '(the world was re-run while the editor was open), so the edit was not written back.', 'Save');
        }
        grid.replaceRegion(cell, editedRegion);
        // _invalidateFrom clears this.message, so set it AFTER and re-render.
        this._invalidateFrom(4);
        const status = this._editStatusOf(editedRegion);
        this.message = `Saved edits to "${editedRegion.region_id ?? origRegion.region_id}". `
            + 'Re-run 4 Compile to recheck the oracle.';
        this.warning = status?.flagged ? `⚠ ${editedRegion.region_id}: ${status.text}` : '';
        this.render();
    }

    // Hit-test a click on the composite grid canvas → the region at that cell
    // (or null outside the grid). ⛓ H3: the client-px → canvas-px → cell
    // mapping is the RENDERER's (`canvasPointOf` / `cellAtPoint`), so a click
    // and a pixel cannot drift apart — this was one of two identical inline
    // copies of it here, and the hub's Map tab is a third reader.
    _gridRegionAt(canvas, grid, regionSize, evt) {
        const cell = this._cellCoordsAt(canvas, grid, regionSize, evt);
        return cell ? grid.getRegion(cell) : null;
    }

    _renderCompileFeedback(compile) {
        const wrap = document.createElement('div');
        const { rulesJson, oracleErrors } = compile;
        const ok = oracleErrors.length === 0;
        const unwinnable = unwinnableWorldSentence(rulesJson);
        if (unwinnable) {
            const line = document.createElement('div');
            line.className = 'procgen-pipeline-unwinnable';
            line.textContent = unwinnable;
            line.style.cssText = 'color:#d04040;';
            wrap.appendChild(line);
        }
        const oracle = document.createElement('div');
        oracle.textContent = ok
            ? '✓ oracle: plan realised exactly'
            : `✗ oracle mismatch: ${oracleErrors[0]}`;
        oracle.style.cssText = ok ? 'color:#3aa85a;' : 'color:#d04040;';
        wrap.appendChild(oracle);
        // ⛓ region-editor-launch S2 — an edited region its substrate flags is
        //   REPORTED here: the sphere oracle checks the plan, not the room.
        const flagged = Object.entries(rulesJson.preset_sidecars ?? {}).flatMap(([, sidecars]) =>
            Object.entries(sidecars ?? {}).map(([id, e]) => [id, this._editStatusOf(e)]))
            .filter(([, status]) => status?.flagged);
        for (const [id, status] of flagged) {
            const line = document.createElement('div');
            line.className = 'procgen-pipeline-edit-flag';
            line.textContent = `⚠ ${id}: ${status.text}`;
            line.style.cssText = 'color:#d04040;';
            wrap.appendChild(line);
        }
        const regionCount = Object.keys(rulesJson.regions ?? {}).length;
        const hasLog = Array.isArray(rulesJson.sphere_log) && rulesJson.sphere_log.length > 0;
        const counts = document.createElement('div');
        counts.textContent = `${regionCount} regions · sphere_log ${hasLog ? 'embedded' : 'absent'}`
            + ' · full rules.json in Compiled output below';
        wrap.appendChild(counts);
        return wrap;
    }

    _renderStats() {
        const section = document.createElement('div');
        section.className = 'procgen-pipeline-stats';
        const shown = this._mapResult();
        if (!shown) return section;
        const { stats, poolRemaining, fromLoadedPreset } = shown;
        const parts = [];
        if (fromLoadedPreset) {
            parts.push(`loaded preset · regions ${stats.regionsBuilt}`);
        } else {
            parts.push(`regions ${stats.regionsBuilt}`);
            parts.push(`skipped ${stats.regionsSkipped}`);
        }
        if (stats.stopReason) parts.push(`stop: ${stats.stopReason}`);
        if (poolRemaining) {
            parts.push(
                `pool rem: items=${this._sumCounts(poolRemaining.items)} obs=${this._sumCounts(poolRemaining.obstacles)}`,
            );
        }
        if (stats.teleportersPlaced) {
            parts.push(`teleporters ${stats.teleportersPlaced}`);
        }
        section.textContent = parts.join(' · ');
        return section;
    }

    _sumCounts(d) {
        return Object.values(d).reduce((a, b) => a + b, 0);
    }

    // --- Grid canvas ---

    _renderGrid() {
        const section = document.createElement('div');
        section.className = 'procgen-pipeline-canvas-wrap';
        // Prefer the live stepped grid (st.grow.grid) in sphere mode: it exists
        // from 3 onward and SURVIVES the _invalidateFrom(4) that layout edits
        // trigger, so the map stays put while editing. Fall back to this.result
        // (other modes / loaded presets / post-4 compiled view).
        const st = this._stepState;
        const td = this._tdState;
        let grid; let regionSize;
        if (this.mode === 'sphereGrowth' && st?.grow?.grid) {
            grid = st.grow.grid;
            regionSize = st.growConfig?.regionSize ?? this.result?.regionSize;
        } else if (this.mode === 'topDown' && td?.layout?.grid) {
            // Live stepped grid: visible from 1 Layout onward (stubs fill in as 2
            // realises), before 4 Compile sets this.result.
            grid = td.layout.grid;
            // uniformSize is what layoutTopDown ACTUALLY placed — it widens the
            // requested base to the per-axis max over all regions so shared
            // walls line up. Drawing (and hit-testing exit squares) with the
            // base would put every click in the wrong cell on a widened world.
            regionSize = td.layout.uniformSize ?? td.regionSize ?? this.result?.regionSize;
        } else if (this.mode === 'shuffledSpiral' && this._spiralState?.regions?.grid) {
            // Live stepped grid: visible from 3 Regions onward, before 4 Compile
            // sets this.result. The pool/regionSize aren't on the envelope, so
            // fall back to the current params for the cell size. Display-only:
            // spiral regions are structural (not hand-edited), so no interactive
            // Move/Edit this pass (matches the old one-shot spiral map).
            grid = this._spiralState.regions.grid;
            regionSize = this.result?.regionSize
                ?? { width: this.params.regionWidth, height: this.params.regionHeight };
        } else if (this._mapResult()) {
            ({ grid, regionSize } = this._mapResult());
        }
        if (!grid || !regionSize) {
            const hint = document.createElement('div');
            hint.className = 'procgen-pipeline-hint';
            hint.textContent = 'Click Generate to run the pipeline.';
            section.appendChild(hint);
            return section;
        }
        // Interactive map editing: sphere mode (full editor) and top-down once
        // the grid is FINALIZED (completed≥2). Editing the finalized grid lets a
        // Move re-stitch via relayoutSphereGrid and re-run 4 only — the grid is
        // already self-consistent, and 4 Compile reads only the grid (never the
        // now-stale cellsByName), so no 3 re-run is needed. Top-down offers only
        // the layout modes (Move Region / Move Exits); per-region Edit is phase 6.
        const interactive = (this.mode === 'sphereGrowth' && this._stepState?.tree)
            || (this.mode === 'topDown' && (this._tdState?.completed ?? -1) >= 2);
        // Both modes now offer the full editor set (top-down Edit Region routes to
        // _editRegionTD; Move Region / Move Exits to the recorded-edit path).
        const modes = [['edit', 'Edit Region'], ['moveRegion', 'Move Region'], ['moveExit', 'Move Exits']];
        if (interactive && !modes.some(([v]) => v === this._mapMode)) {
            this._mapMode = modes[0][0];
        }
        if (interactive) section.appendChild(this._renderMapModeRadio(modes));

        const canvas = document.createElement('canvas');
        canvas.className = 'procgen-pipeline-canvas';
        canvas.width = grid.width * regionSize.width * TILE_PX;
        canvas.height = grid.height * regionSize.height * TILE_PX;
        // Grid geometry as data-attrs so the in-app verify can map a cell index
        // to a canvas click without re-deriving TILE_PX.
        canvas.dataset.gridW = String(grid.width);
        canvas.dataset.gridH = String(grid.height);
        // ⛓ unbounded grid S1: the grid's top-left CELL (signed; 0 for every grid
        //   today). Canvas column c is cell `gridMinX + c` — the scripts' scans read it.
        canvas.dataset.gridMinX = String(gridOriginOf(grid).minX);
        canvas.dataset.gridMinY = String(gridOriginOf(grid).minY);
        canvas.dataset.cellW = String(regionSize.width * TILE_PX);
        canvas.dataset.cellH = String(regionSize.height * TILE_PX);
        // ⛓ region-map step 1 (D4) — the old/new switch (in memory, per panel): off draws every region whose
        //   painter declares `compositeMap.artwork` (Seedling) as the generic box, as before.
        section.appendChild(substrateArtToggle(this._substrateArt !== false, 'procgen-pipeline-substrate-art', (on) => {
            this._substrateArt = on;
            this._drawGrid(canvas, grid, regionSize);
        }));
        this._drawGrid(canvas, grid, regionSize);
        if (interactive) {
            canvas.style.cursor = 'pointer';
            canvas.title = {
                edit: 'Click a region to edit it',
                moveRegion: 'Click a region, then a cell to move it there (or another region to swap)',
                moveExit: 'Click an exit/entrance square, then a side to move it there (or another to swap)',
            }[this._mapMode];
            canvas.addEventListener('click', (e) => this._onMapClick(canvas, grid, regionSize, e));
        }
        section.appendChild(canvas);
        // The recorded-edit history + Undo. Shown whenever the map is editable
        // (or an edit is already recorded), so the count is readable headless.
        const st2 = this.mode === 'topDown' ? this._tdState : this._stepState;
        if (interactive || st2?.edits?.length) section.appendChild(this._renderEditHistory());
        return section;
    }

    // Radio above the composite map selecting what a click does. `modes` is a
    // list of [value, label] pairs (sphere offers Edit/Move Region/Move Exits;
    // top-down offers only the two Move modes — per-region Edit is phase 6).
    _renderMapModeRadio(modes = [
        ['edit', 'Edit Region'],
        ['moveRegion', 'Move Region'],
        ['moveExit', 'Move Exits'],
    ]) {
        const row = document.createElement('div');
        row.className = 'procgen-pipeline-map-modes';
        row.style.cssText = 'display:flex;gap:12px;margin:4px 0;font-size:12px;';
        for (const [value, label] of modes) {
            const lab = document.createElement('label');
            lab.style.cssText = 'display:flex;align-items:center;gap:4px;cursor:pointer;';
            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'procgen-pipeline-map-mode';
            radio.value = value;
            radio.checked = this._mapMode === value;
            radio.addEventListener('change', () => {
                this._mapMode = value;
                this._mapSel = null; // a mode switch cancels any pending selection
                this.message = '';
                this.render();
            });
            lab.appendChild(radio);
            lab.appendChild(document.createTextNode(label));
            row.appendChild(lab);
        }
        return row;
    }

    // Grid cell {gx,gy} under a canvas click (or null outside the grid).
    _cellCoordsAt(canvas, grid, regionSize, evt) {
        const hit = cellAtPoint(grid, regionSize, canvasPointOf(canvas, evt));
        return hit ? { gx: hit.gx, gy: hit.gy } : null;
    }

    _onMapClick(canvas, grid, regionSize, evt) {
        if (this._mapMode === 'edit') {
            const region = this._gridRegionAt(canvas, grid, regionSize, evt);
            if (region) {
                if (this.mode === 'topDown') this._editRegionTD(region);
                else this._editRegion(region);
            }
            return;
        }
        const cell = this._cellCoordsAt(canvas, grid, regionSize, evt);
        if (!cell) return;
        if (this._mapMode === 'moveRegion') this._mapClickMoveRegion(grid, cell);
        else if (this._mapMode === 'moveExit') this._mapClickMoveExit(canvas, grid, regionSize, evt, cell);
    }

    // Move Region: first click selects a region; second click moves it to an
    // empty cell, or swaps it with the region already there.
    _mapClickMoveRegion(grid, cell) {
        const here = grid.getRegion(cell);
        if (!this._mapSel) {
            if (!here) { this.message = 'Move Region: click a region first.'; this.render(); return; }
            this._mapSel = { cell };
            this.message = `Move Region: selected ${here.region_id} — click a destination `
                + 'cell (or another region to swap).';
            this.render();
            return;
        }
        const from = this._mapSel.cell;
        this._mapSel = null;
        if (from.gx === cell.gx && from.gy === cell.gy) {
            this.message = 'Move Region: cancelled.';
            this.render();
            return;
        }
        this._recordEdit(here
            ? { op: 'swap-regions', a: from, b: cell }
            : { op: 'move-region', from, to: cell });
    }

    // Canvas-backing pixel under a click (null if the canvas isn't laid out).
    _canvasPx(canvas, evt) {
        return canvasPointOf(canvas, evt);
    }

    // The exit whose green square contains the within-cell pixel (wx, wy), or null.
    _exitAtPx(region, regionSize, wx, wy) {
        const placed = resolveExitTilePositions(getRegionExits(region) ?? [], regionSize);
        const tx = Math.floor(wx / TILE_PX);
        const ty = Math.floor(wy / TILE_PX);
        for (const p of placed) {
            if (p?.exit && p.x === tx && p.y === ty) return p.exit;
        }
        return null;
    }

    // Nearest region side (N/S/E/W) to a within-cell pixel.
    _nearestSide(wx, wy, regionSize) {
        const cellW = regionSize.width * TILE_PX;
        const cellH = regionSize.height * TILE_PX;
        const d = { W: wx, E: cellW - wx, N: wy, S: cellH - wy };
        return Object.keys(d).reduce((a, b) => (d[b] < d[a] ? b : a));
    }

    // Move Exits: first click selects an exit/entrance green square; the second
    // click ON ANOTHER EXIT'S SQUARE swaps the two, and a click anywhere else in
    // the region moves the exit to the nearest side — the op then says whether an
    // occupied side takes it (⛓ PIPELINE RELAYOUT R2: nothing is resolved by side
    // here, so a second exit on a side is never silently turned into a swap).
    // Only a region whose substrate declares `exitSides` (`regionExitSides`).
    _mapClickMoveExit(canvas, grid, regionSize, evt, cell) {
        const px = this._canvasPx(canvas, evt);
        if (!px) return;
        // ⛓ S1: the cell is signed; its pixel corner is the renderer's mapping.
        const o = cellOriginPx(grid, regionSize, cell);
        const wx = px.cx - o.x;
        const wy = px.cy - o.y;

        if (!this._mapSel || this._mapSel.kind !== 'exit') {
            const region = grid.getRegion(cell);
            if (!region) return;
            const sides = regionExitSides(region);
            if (sides.refusal) {
                this.message = `Move Exits: ${sides.refusal}.`;
                this.render();
                return;
            }
            const exit = this._exitAtPx(region, regionSize, wx, wy);
            if (!exit) {
                this.message = 'Move Exits: click an exit/entrance square first.';
                this.render();
                return;
            }
            this._mapSel = { kind: 'exit', cell, exitId: exit.exit_id, side: exit.side };
            this.message = `Move Exits: selected ${exit.exit_id} (side ${exit.side}) — `
                + 'click a side of this region (or another exit to swap).';
            this.render();
            return;
        }

        const sel = this._mapSel;
        this._mapSel = null;
        if (cell.gx !== sel.cell.gx || cell.gy !== sel.cell.gy) {
            this.message = 'Move Exits: second click must be on the same region — cancelled.';
            this.render();
            return;
        }
        const clicked = this._exitAtPx(grid.getRegion(cell), regionSize, wx, wy);
        if (clicked && clicked.exit_id !== sel.exitId) {
            this._recordEdit({ op: 'swap-exit-sides', cell, exitA: sel.exitId, exitB: clicked.exit_id });
            return;
        }
        const newSide = this._nearestSide(wx, wy, regionSize);
        if (clicked || newSide === sel.side) {
            this.message = 'Move Exits: same side — cancelled.';
            this.render();
            return;
        }
        this._recordEdit({ op: 'move-exit-side', cell, exitId: sel.exitId, side: newSide });
    }

    // Record a layout edit and apply it. The gesture's effect is immediate
    // (the map changes on the click); the RECORDING is what makes it survive a
    // re-run, an export, the CLI and an undo — see layoutEdits.js.
    //
    // Everything downstream is DERIVED from the op's stage in the mode's
    // binding, so this one method serves all six gestures and the four
    // write-back depths the two modes used to spell out by hand:
    // `_invalidateFrom(steps.indexOf(stage))` reproduces the old
    // `_invalidateFrom(4)` / `_invalidateFromTD(2)` / `_invalidateFrom(3)` /
    // `_invalidateFromTD(0)` exactly, because the stage tables ARE those depths.
    //
    // The binding also re-points the start cell (sphere: from the root tree
    // node; top-down: from layout.actualStartName) and, on sphere, resyncs
    // every tree node's `cell` — which the panel never did, so a re-roll after
    // a move used to target the node's OLD cell.
    _recordEdit(edit) {
        const td = this.mode === 'topDown';
        const st = td ? this._tdState : this._stepState;
        const binding = td ? TD_EDIT_BINDING : SPHERE_EDIT_BINDING;
        const steps = td ? TOPDOWN_STEPS : SPHERE_STEPS;
        if (!st) return false;
        let stage;
        try {
            stage = layoutEditStage(edit, binding);
        } catch (err) {
            this.message = `Edit failed: ${err.message}`;
            this.warning = '';
            this.render();
            return false;
        }
        const r = pushLayoutEdit(st, edit, binding);
        if (!r.ok) {
            this.message = `Edit failed: ${r.error}`;
            this.warning = '';
            this.render();
            return false;
        }
        const idx = steps.indexOf(stage);
        // _invalidateFrom* clears this.message, so the confirmation is set AFTER.
        if (td) this._invalidateFromTD(idx);
        else this._invalidateFrom(idx);
        const next = steps[idx + 1];
        this.message = `${r.description}. Re-run from ${next ?? 'compile'} to apply.`;
        this.render();
        return true;
    }

    // Undo = pop the last recorded edit and re-run from the step that PRODUCES
    // the artifact it mutated (`sphereUndoStep` / `topDownUndoStep`). The edit
    // is never inverted — determinism is the guarantee, so N edits followed by
    // N undos reproduce the never-edited world byte for byte.
    //
    // The undo step is NOT always the replay stage: a top-down layout edit
    // replays after ③ but the grid it moves regions on is built by ①, so it
    // rewinds to ①. Sphere's ③ builds its own grid, so there the two coincide.
    _undoLastEdit() {
        const td = this.mode === 'topDown';
        const st = td ? this._tdState : this._stepState;
        const binding = td ? TD_EDIT_BINDING : SPHERE_EDIT_BINDING;
        const steps = td ? TOPDOWN_STEPS : SPHERE_STEPS;
        if (!st?.edits?.length) {
            this.message = 'Nothing to undo.';
            this.warning = '';
            this.render();
            return;
        }
        const popped = popLayoutEdit(st, binding);
        const from = (td ? topDownUndoStep : sphereUndoStep)(popped.edit);
        if (td) this._invalidateFromTD(steps.indexOf(from) - 1);
        else this._invalidateFrom(steps.indexOf(from) - 1);
        this.message = `Undid: ${describeLayoutEdit(popped.edit)} — `
            + `re-run from ${from} to apply (${st.edits.length} edit`
            + `${st.edits.length === 1 ? '' : 's'} left).`;
        this.render();
    }

    // The recorded-edit history, with UNDO. This is the layout editor's first
    // visible memory: before B-d an edit existed only as a difference between
    // the map and what the seed produces.
    _renderEditHistory() {
        const st = this.mode === 'topDown' ? this._tdState : this._stepState;
        const edits = st?.edits ?? [];
        const wrap = document.createElement('div');
        wrap.className = 'procgen-pipeline-edit-history';
        wrap.style.cssText = 'margin-top:6px;font-size:11px;';
        const head = document.createElement('div');
        head.style.cssText = 'display:flex;align-items:center;gap:8px;color:#999;';
        const label = document.createElement('span');
        label.className = 'procgen-pipeline-edit-count';
        label.textContent = `Recorded edits: ${edits.length}`;
        head.appendChild(label);
        if (edits.length) {
            const undo = this._btn('Undo ↶', () => this._undoLastEdit());
            undo.className = `${undo.className ?? ''} procgen-pipeline-edit-undo`.trim();
            undo.title = 'Drop the last recorded edit and re-run from its step';
            head.appendChild(undo);
        }
        wrap.appendChild(head);
        for (let i = 0; i < edits.length; i += 1) {
            const row = document.createElement('div');
            row.className = 'procgen-pipeline-edit-row';
            row.dataset.index = String(i);
            row.style.cssText = 'font-family:monospace;color:#bbb;padding:1px 0;';
            row.textContent = `${i + 1}. ${describeLayoutEdit(edits[i])}`;
            wrap.appendChild(row);
        }
        return wrap;
    }

    /**
     * ⛓⛓ THE COMPOSITE MAP, DRAWN BY THE SHARED RENDERER (H3). This method WAS
     * 380 lines — the grid, the connections, a hand-written
     * `render_hint === 'maze' / 'text_adventure'` dispatch and the two painters
     * those branches named. All of it is now
     * `procgenCore/compositeMapRenderer.js` plus a `compositeMap.drawRegion`
     * declaration in each substrate's own library (⚖ user: map rendering is
     * DECLARED per substrate, never hardcoded).
     *
     * ⛓ The panel's `_mapSel`/`_mapMode` become the renderer's `selection`:
     * an exit selection outlines that exit's square, and a Move-Region
     * selection outlines the whole cell — exactly the two cases the old code
     * had, with the mode test that distinguished them kept HERE, where the
     * modes live.
     */
    _drawGrid(canvas, grid, regionSize) {
        const sel = this._mapSel;
        let selection = null;
        if (sel?.kind === 'exit') {
            selection = { kind: 'exit', cell: sel.cell, exitId: sel.exitId };
        } else if (sel && this._mapMode === 'moveRegion') {
            selection = { kind: 'region', cell: sel.cell };
        }
        // ⛓ region-map step 1 (D3) — an async painter (the Seedling cell's baked level) asks for a repaint through
        //   `onCellArtReady` (coalesced to one per frame by the painter): repaint THIS canvas, with the selection as
        //   it stands then; a canvas a later render replaced is left alone.
        canvas.dataset.substrateArt = String(this._substrateArt !== false);
        drawCompositeMap(canvas, grid, regionSize, {
            selection,
            substrateArt: this._substrateArt !== false,
            source: this._mapSource(),
            onCellArtReady: () => { if (canvas.isConnected) this._drawGrid(canvas, grid, regionSize); },
        });
    }

    /**
     * ⛓ region-map step 1 — the document the drawn map came from, for a painter that reads per-document content
     * (the Seedling cell's `region_atlas[p].map_document`): the loaded preset when the loaded map is shown, else the
     * last run's rules. The slot is the loaded map's own; a run's is its first `region_atlas` slot (none → the
     * painter's default map document).
     */
    _mapSource() {
        const loaded = this._showingLoadedMap && this.loadedMap;
        const rules = loaded ? this.loadedRulesJson : (this.result?.rulesJson ?? null);
        if (!rules) return null;
        const playerId = (loaded ? this.loadedMap.playerId : null)
            ?? Object.keys(rules.region_atlas ?? {})[0] ?? null;
        return { rules, playerId };
    }

    // --- rules.json export ---

    _renderCompiled() {
        const container = document.createElement('div');
        container.className = 'procgen-pipeline-rules-container';
        if (!this.result) { container.style.display = 'none'; return container; }

        const details = document.createElement('details');
        details.className = 'procgen-pipeline-rules';
        const summary = document.createElement('summary');
        summary.textContent = 'rules.json (with preset_sidecars)';
        details.appendChild(summary);

        // Export buttons (Load / Download / Copy) live next to Generate
        // in _renderActions; this section is just the JSON preview now.
        const json = stringifyRulesJson(this.result.rulesJson);
        const pre = document.createElement('pre');
        pre.className = 'procgen-pipeline-rules-json';
        pre.textContent = json;
        details.appendChild(pre);

        container.appendChild(details);
        return container;
    }

    _downloadText(text, filename) {
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        // Revoke after a tick so the download has a chance to start.
        setTimeout(() => URL.revokeObjectURL(url), 0);
    }

    // Publish the generated rules.json into the app — the editor's Apply flow
    // (same event name + payload shape). Returns false if no eventBus. The full
    // rulesJson is published as-is, so procgen_metadata (sphere_tree/sphere_plan)
    // rides along and the editor preserves it (see §2.1).
    _publishRulesToFrontend(rulesJson) {
        const eventBus = this.apis?.eventBus;
        if (!eventBus || typeof eventBus.publish !== 'function') return false;
        eventBus.publish('files:jsonLoaded', {
            jsonData: rulesJson,
            selectedPlayerId: '1',
            sourceName: 'procgenPipeline',
        });
        return true;
    }

    async _loadIntoFrontend(rulesJson, button) {
        const answer = confirmRulesLoad(rulesJson, '1');
        if (answer !== true && !(await answer)) return;
        const restore = () => { button.textContent = 'Load into frontend'; };
        if (!this._publishRulesToFrontend(rulesJson)) {
            button.textContent = 'No eventBus';
            setTimeout(restore, 1500);
            return;
        }
        button.textContent = 'Loaded';
        setTimeout(restore, 1200);
    }

    // §2.2 handoff ("Open in APWorld Editor"): hand the generated world straight
    // to the APWorld Editor and
    // bring it forward. We deliberately do NOT use the global files:jsonLoaded
    // here: a full app load triggers the substrate panels to self-activate (on
    // their loadRegion) and steal focus from the editor. The dedicated
    // apworldEditor:loadRules channel routes the world to the editor only — it
    // adopts it immediately if open, or drains the stash on mount — so nothing
    // else moves. procgen_metadata rides along untouched (editor preserves it, §2.1).
    _editInApworldEditor(rulesJson, button) {
        const restore = () => { button.textContent = 'Open in APWorld Editor'; };
        const eventBus = this.apis?.eventBus;
        if (!eventBus || typeof eventBus.publish !== 'function') {
            button.textContent = 'No eventBus';
            setTimeout(restore, 1500);
            return;
        }
        eventBus.publish('apworldEditor:loadRules', { jsonData: rulesJson });
        eventBus.publish('ui:activatePanel', { panelId: 'apworldEditorPanel' });
        button.textContent = 'Opened editor';
        setTimeout(restore, 1200);
    }

    _copyToClipboard(text, button) {
        const restore = () => { button.textContent = 'Copy JSON'; };
        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text)
                .then(() => { button.textContent = 'Copied'; setTimeout(restore, 1200); })
                .catch(() => { button.textContent = 'Copy failed'; });
            return;
        }
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        try {
            document.execCommand('copy');
            button.textContent = 'Copied'; setTimeout(restore, 1200);
        } catch {
            button.textContent = 'Copy failed';
        }
        document.body.removeChild(ta);
    }

    // --- Run ---

    /**
     * ⛓ CONTENT SETS C3 — load the world's content set BEFORE any step builds or
     * realises regions: `this.contentSet` for a fresh run (the builders read it
     * off the panel as `state.contentSet`), and the set re-attached to any
     * pipeline already in flight (a loaded envelope or a rebuilt rules.json
     * carries the list, not the set). An empty stack reads nothing and changes
     * nothing. Awaited by Generate, each "Run next step" and Append.
     */
    async _loadWorldContent() {
        const io = browserPackIo();
        // ⛓ CONTENT SETS PL-1 — a numbers pack for another substrate or `exists` is refused by name (Z.5); the
        //   panel offers a content set's own numbers only, so this reads nothing unless those are chosen or a config names some.
        await assertWorldNumbers(this.params,
            { substrateIds: worldContentSubstrateIds(this, { resolvedLibraries: this.regionLibraries }), ...io });
        this.contentSet = await loadContentSet(
            worldContentStackOf(this, { resolvedLibraries: this.regionLibraries }), { ...io, exists: this.params?.exists ?? [] });
        this.contentDocuments = await worldContentDocumentsOf(this, { resolvedLibraries: this.regionLibraries }, io);
        for (const st of [this._stepState, this._tdState, this._spiralState]) {
            // eslint-disable-next-line no-await-in-loop
            if (st) await attachEnvelopeContent(st, io);
        }
    }

    async _runGeneration() {
        if (this.isGenerating) return;
        if (this.mode === 'topDown' && !this.topDownSource) {
            this.message = 'Pick a source rules.json first.';
            this.render();
            return;
        }
        this.isGenerating = true;
        this.message = '';
        this.warning = '';
        // In the stepped modes the step runners own this.result (a "Run all"
        // that just finishes an in-progress pipeline must not wipe it);
        // other modes clear it up front.
        // A COMPLETE sphere pipeline re-generates, as the other stepped modes
        // do: before 2026-10-10 "Run all" on one was a no-op, which kept a
        // result another load had already replaced (a world loaded from the
        // Presets panel swaps in a map reconstructed from its sidecars, with no
        // rulesJson) — the Guided Tour taken twice found nothing to load.
        const midSphere = this.mode === 'sphereGrowth' && this._stepState
            && nextSphereStep(this._stepState) !== null;
        // Mid-pipeline = an incomplete top-down run we're finishing; a COMPLETE
        // (or absent) one means Generate re-generates, so clear its result.
        const midTopDown = this.mode === 'topDown' && this._tdState
            && nextTopDownStep(this._tdState) !== null;
        const midSpiral = this.mode === 'shuffledSpiral' && this._spiralState
            && nextSpiralStep(this._spiralState) !== null;
        if (!midSphere && !midTopDown && !midSpiral) this.result = null;
        if (this.mode === 'sphereGrowth' && !midSphere) this._stepState = null; // re-plan (1) from the current params
        this.render();

        try {
            await this._loadWorldContent();
            if (this.mode === 'topDown') {
                // async: yields per region so the progress indicator repaints
                await this._runTopDownAll();
            } else if (this.mode === 'shuffledSpiral') {
                await this._runSpiralAll();
            } else if (this.mode === 'sphereGrowth') {
                // async: yields to the event loop between regions and
                // generate-and-test attempts so the progress indicator
                // below the Generate button can repaint
                await this._runSphereGrowth();
            } else {
                // async: streams a region/regionDone event per built region
                // (growMazeAsync) so the indicator repaints as the maze grows
                await this._runGridGrowth();
            }
        } catch (e) {
            this.message = `ERROR: ${e.message}`;
        }

        this.isGenerating = false;
        this._progressState = null;
        this.render();
    }

    /**
     * Live progress for sphere-mode generation: tracks the event
     * stream from growSpheresAsync and rewrites the indicator element
     * below the Generate button (direct DOM mutation — a full render
     * per event would be churn). Also accumulates light per-step
     * timings, logged to the console when generation completes.
     */
    _onGenerationProgress(ev) {
        const s = this._progressState;
        if (!s) return;
        const now = performance.now();
        if (s.lastEvent) {
            s.timings.push({
                step: s.lastEvent.type === 'region'
                    ? `region ${s.lastEvent.region_id} (${s.lastEvent.substrate})`
                    : s.lastEvent.type,
                ms: Math.round(now - s.lastAt),
            });
        }
        s.lastEvent = ev;
        s.lastAt = now;
        if (ev.type === 'plan') {
            s.totalRegions = ev.regions;
            s.totalSpheres = ev.spheres;
        } else if (ev.type === 'region') {
            s.region = ev;
            s.attempt = null;
            s.doneRegions = ev.index;
        } else if (ev.type === 'attempt') {
            s.attempt = ev;
        } else if (ev.type === 'regionDone') {
            s.doneRegions = ev.index + 1;
            s.region = null;
            s.attempt = null;
        } else if (ev.type === 'phase') {
            s.phase = ev.name;
            s.region = null;
            s.attempt = null;
        }
        this._updateProgressEl();
    }

    _updateProgressEl() {
        if (!this._progressEl || !this._progressState) return;
        const s = this._progressState;
        const lines = [];
        if (s.region) {
            const r = s.region;
            const attempt = s.attempt
                ? ` · attempt ${s.attempt.attempt}/${s.attempt.attempts}` : '';
            // sphere is sphere-mode-only; top-down regions carry no wave.
            const sphereBit = r.sphere != null ? `, sphere ${r.sphere}` : '';
            // Grid-growth's total is emergent (null) — omit the "/N" denominator
            // and the regions-remaining line, which only the plan-driven modes know.
            const totalBit = s.totalRegions ? `/${s.totalRegions}` : '';
            lines.push(`Building region ${r.index + 1}${totalBit} — `
                + `${r.region_id} (${r.substrate}${sphereBit}, `
                + `${r.placements} placement${r.placements === 1 ? '' : 's'})${attempt}`);
            let spheresBit = '';
            if (r.sphere != null && s.totalSpheres) {
                const spheresLeft = Math.max(0, s.totalSpheres - r.sphere);
                spheresBit = `${spheresLeft} sphere${spheresLeft === 1 ? '' : 's'} · `;
            }
            if (s.totalRegions) {
                const regionsLeft = s.totalRegions - r.index;
                lines.push(`Remaining: ${spheresBit}`
                    + `${regionsLeft} region${regionsLeft === 1 ? '' : 's'} · `
                    + `${r.placements} placement${r.placements === 1 ? '' : 's'} in current region`);
            } else {
                lines.push(`${r.placements} placement${r.placements === 1 ? '' : 's'} in current region`);
            }
        } else if (s.phase) {
            const builtBit = s.totalRegions
                ? `${s.doneRegions}/${s.totalRegions}` : `${s.doneRegions}`;
            lines.push(`Finalizing: ${s.phase} · ${builtBit} regions built`);
        } else if (s.totalRegions) {
            lines.push(s.totalSpheres
                ? `Planned: ${s.totalSpheres} spheres, ${s.totalRegions} regions`
                : `Planned: ${s.totalRegions} regions`);
        } else {
            lines.push('Planning…');
        }
        lines.push(`Elapsed: ${((performance.now() - s.startedAt) / 1000).toFixed(1)}s`);
        this._progressEl.textContent = lines.join('\n');
    }

    async _runGridGrowth() {
        const { regionWidth, regionHeight } = this.params;
        const run = buildGridRun(this);
        // Live progress: grid-growth streams a region/regionDone event per built
        // region (drained by growMazeAsync with a setTimeout(0) yield so the
        // indicator repaints as the maze grows). The region count is emergent,
        // so totalRegions stays null — the panel shows "Building region N" with
        // no denominator (unlike the plan-driven sphere/top-down modes).
        this._progressState = {
            startedAt: performance.now(), totalRegions: 0, totalSpheres: 0,
            doneRegions: 0, region: null, attempt: null, phase: null,
            timings: [], lastEvent: null, lastAt: 0,
        };
        const grown = await growMazeAsync(run.grow, (ev) => this._onGenerationProgress(ev));
        const { grid, pool, stats } = grown;
        // Auto-completion-condition item — scenario is_victory item or a
        // selected substrate's declared victoryItem (resolveVictoryItemId,
        // folded into run.compile). Opt-out: drop all such items.
        const rulesJson = compileGridRun(run, grown);
        this.result = {
            grid,
            regionSize: { width: regionWidth, height: regionHeight },
            stats,
            poolRemaining: pool.snapshot(),
            rulesJson,
        };
    }

    // ── Shuffled spiral as a 4-step pipeline ────────────────────────
    // ① Arrange → ② Content (no-op today) → ③ Regions → ④ Compile. Each step
    // can run on its own ("Run next step") or the lot at once ("Run all" =
    // _runSpiralAll). The steps delegate to spiralSteps.js — the same shared
    // runner the headless `spiral-step` CLI uses — so the stepped panel output
    // is byte-identical to the monolithic arrangeShuffledSpiral + buildRulesJson.
    // State lives on this._spiralState (null until ① runs); see _renderSpiralSteps.

    // Build a fresh spiral envelope from the panel's current params + scenario.
    // The { config, compileIn } pair is EXACTLY what the old one-shot fed
    // arrangeShuffledSpiral + buildRulesJson (regionParams: the in-quota
    // substrates' buildRegionParams hooks since seedling generated G3; JtA's
    // dataset config lands on ② content in Part 3), so byte-identity holds.
    _buildSpiralEnvelope() {
        return newSpiralEnvelope(buildSpiralRun(this, { resolvedLibraries: this.regionLibraries }));
    }

    // --- spiral step runners (delegate to spiralSteps) ---
    // Spiral's step runners are synchronous (no per-region streaming like
    // sphere/top-down), so — unlike those modes — the handlers need no
    // _progressState / onProgress wiring. arrange/content/regions/compile run
    // instantly.

    async _stepSpiralArrange() {
        await runSpiralStep('arrange', this._spiralState);
    }

    // ② Content — a no-op for every current substrate (byte-identical). No
    // editing surface; _renderSpiralSteps shows a "no content substrate" note.
    async _stepSpiralContent() {
        await runSpiralStep('content', this._spiralState);
    }

    async _stepSpiralRegions() {
        await runSpiralStep('regions', this._spiralState);
    }

    // ④ Compile — the panel owns the this.result it shows. poolRemaining:null
    // (matches top-down; the pool is kept off the envelope, so the "pool
    // remaining" stat is dropped in stepped mode — the stats renderer branches
    // cleanly on null).
    async _stepSpiralCompile() {
        const st = this._spiralState;
        await runSpiralStep('compile', st);
        this.result = {
            grid: st.regions.grid,
            regionSize: {
                width: this.params.regionWidth, height: this.params.regionHeight,
            },
            stats: st.regions.stats,
            poolRemaining: null,
            rulesJson: st.compile.rulesJson,
        };
    }

    // Advance one spiral step (button: Run next step). Starts the pipeline
    // (① Arrange) when none is running, then follows nextSpiralStep.
    _advanceSpiralStep() {
        if (!this._spiralState) { this._spiralState = this._buildSpiralEnvelope(); }
        const byName = {
            arrange: () => this._stepSpiralArrange(),
            content: () => this._stepSpiralContent(),
            regions: () => this._stepSpiralRegions(),
            compile: () => this._stepSpiralCompile(),
        };
        const step = nextSpiralStep(this._spiralState);
        return step ? byName[step]?.() : undefined;
    }

    // "Run all" — run from the current point to completion (driven by
    // _runGeneration, which owns isGenerating + the surrounding render).
    async _runSpiralAll() {
        // Fresh run when there's no pipeline OR the previous one is complete
        // (Generate re-generates); otherwise continue the in-progress one.
        if (!this._spiralState || nextSpiralStep(this._spiralState) === null) {
            this._spiralState = this._buildSpiralEnvelope();
        }
        while (nextSpiralStep(this._spiralState)) {
            // eslint-disable-next-line no-await-in-loop
            await this._advanceSpiralStep();
        }
    }

    // "Run next step" button — its own guard + render (the Generate path in
    // _runGeneration wraps "Run all").
    async _runSpiralStepNext() {
        if (this.isGenerating) return;
        this.isGenerating = true;
        this.render();
        try {
            await this._loadWorldContent();
            await this._advanceSpiralStep();
        } catch (e) {
            this.message = `ERROR: ${e.message}`;
        }
        this.isGenerating = false;
        this.render();
    }

    // "Reset" button — drop the spiral pipeline so ① re-runs from current params.
    _resetSpiralSteps() {
        this._spiralState = null;
        this.result = null;
        this.message = '';
        this.warning = '';
        this.render();
    }

    // Content of the "Spiral pipeline" section: read-only feedback per completed
    // step (② Content is a no-op note — no editing surface this pass).
    _renderSpiralSteps() {
        const wrap = document.createElement('div');
        const st = this._spiralState;
        if (!st) return wrap;
        if (st.completed >= 0 && st.arrange) {
            wrap.appendChild(this._renderStepBlock('1 Arrange — spiral placement plan',
                this._renderSpiralArrangeFeedback(st.arrange)));
        }
        if (st.completed >= 1) {
            wrap.appendChild(this._renderStepBlock('2 Content — per-zone dataset',
                this._renderSpiralContentFeedback()));
        }
        if (st.completed >= 2 && st.regions) {
            wrap.appendChild(this._renderStepBlock('3 Regions — spiral-walk region synthesis',
                this._renderSpiralRegionsFeedback(st.regions)));
        }
        if (st.completed >= 3 && st.compile) {
            wrap.appendChild(this._renderStepBlock('4 Compile',
                this._renderSpiralCompileFeedback(st.compile)));
        }
        return wrap;
    }

    _renderSpiralArrangeFeedback(arrange) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'font-size:12px;color:#bbb;';
        const seq = arrange.sequence ?? [];
        const counts = {};
        for (const s of seq) counts[s] = (counts[s] ?? 0) + 1;
        const bySub = Object.entries(counts).map(([s, n]) => `${n} ${s}`).join(', ') || 'none';
        const dims = arrange.gridDims;
        wrap.textContent = `Planned ${seq.length} region${seq.length === 1 ? '' : 's'} `
            + `from center: ${bySub}${dims ? ` · grid ${dims.width}×${dims.height}` : ''}`;
        return wrap;
    }

    _renderSpiralContentFeedback() {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'font-size:12px;color:#999;';
        wrap.textContent = 'No content substrate — nothing to synthesise (no-op).';
        return wrap;
    }

    _renderSpiralRegionsFeedback(regions) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'font-size:12px;color:#bbb;';
        const stats = regions.stats ?? {};
        const counts = stats.substrateCounts ?? {};
        const bySub = Object.entries(counts).map(([s, n]) => `${n} ${s}`).join(', ') || 'none';
        wrap.textContent = `Realised ${stats.regionsBuilt ?? 0} region(s): ${bySub} · `
            + `stop: ${stats.stopReason}`;
        return wrap;
    }

    _renderSpiralCompileFeedback(compile) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'font-size:12px;color:#bbb;';
        const rj = compile.rulesJson;
        const regionCount = Object.keys(rj.regions?.[HANDOFF_REALISED_SLOT] ?? {}).length;
        wrap.textContent = `driver ${rj.procgen_metadata?.[HANDOFF_REALISED_SLOT]?.driver} · ${regionCount} regions`;
        return wrap;
    }

    // ── Sphere growth as a 4-step pipeline ──────────────────────────
    // Plan 1 → Build tree 2 → Build regions 3 → Compile 4. Each step
    // can run on its own ("Run next step") or the lot can run at once
    // ("Run all" = _runSphereGrowth). Step 1 yields an EDITABLE plan
    // (sphere 0 = starting items); editing it marks 2–4 stale. State
    // lives on this._stepState (null until 1 runs); see _renderSphereSteps.

    // The shared, frozen-at-1 config every step reads (so a later param
    // tweak doesn't silently change a pipeline mid-run — Reset/re-Plan
    // to pick up new params).
    // Can a substrate host a sphere-growth library node? True when its registry
    // adapter provides the requirement-aware instantiateLibraryEntryForSpecs hook
    // (bounce F6a, runner + maze F6c). This is the exact predicate the engine's
    // resolveSphereLibrarySources uses, so the panel filter and the engine agree.
    _substrateSphereCapable(name) {
        return substrateSphereCapable(name);
    }

    // Does a resolved library document carry at least one sphere-capable entry?
    // (F6c broadened this from bounce-only to any zone/tile substrate wired for
    // sphere placement.) A pack with none contributes nothing to a sphere world.
    _librarySphereCapable(library) {
        return librarySphereCapable(library);
    }

    // The selected libraries usable as SPHERE content sources: the sphere-capable
    // subset of the shared this.regionLibraries. A pack with no sphere-capable
    // entry would throw in resolveSphereLibrarySources, so it is dropped here (and
    // disabled in the served list). Returns [] when nothing sphere-capable is
    // selected, so library-less sphere worlds take no new code path (byte-inert).
    _sphereRegionLibraries() {
        return sphereRegionLibraries(this.regionLibraries);
    }

    _buildSphereConfig() {
        return buildSphereConfig(this, this.regionLibraries);
    }

    // Step 1 — pre-plan contributions, then delegate the planSpheres + draft
    // build to the shared runner (runStep). The cfg / prep collection stays
    // here (substrate hooks are bound to this panel); everything from the
    // resolved `config` onward is the runner's, so the panel and the headless
    // CLI share ONE implementation of the pipeline wiring.
    async _stepPlan() {
        // cfg, the substrates' pre-plan contributions (each active substrate may
        // grant starting items, reserve sphere-1 pickups, lock placements, remove
        // pool items, or add regionParams BEFORE planning — the hook mutates
        // itemPool via its delta), the post-prep pool and the runner's flat config:
        // ONE assembly, shared with the headless preset row (presetRun.js).
        const { cfg, prep, itemPool, config } = buildSphereRun(
            this, { resolvedLibraries: this.regionLibraries });
        this._stepState = {
            completed: -1, cfg, prep,
            // The resolved, flat config the runner consumes (built from cfg +
            // prep; itemPool is POST-prep). regionParams is assembled now so
            // it's stable across edits.
            config,
            poolSize: Object.keys(itemPool).length,
            // Pipeline outputs (filled by the runner step-by-step). growConfig
            // is panel-only — derived from config+plan for the 3-editing
            // features (re-roll / region editor / composite map).
            draft: null, plan: null, startingItems: null, growConfig: null,
            opts: null, allocation: null, rng: null,
            nodes: null, substrateCounts: null, quotaFallbacks: null,
            topologyWarnings: [],
            tree: null, grow: null, compile: null, seconds: 0,
        };
        this.result = null;
        this.message = '';
        this.warning = '';
        await runStep('plan', this._stepState); // builds draft, completed = 0
    }

    // Step 2a — Allocate (delegated). Also populates the panel-only
    // growConfig the 3-editing features read, off the same shared assembly.
    async _stepAllocate() {
        const st = this._stepState;
        await runStep('allocate', st);
        st.growConfig = growConfigFrom(st.config, st.plan);
    }

    // Step 2b — Topology (delegated).
    async _stepTopology() {
        const st = this._stepState;
        await runStep('topology', st);
        // Unedited wireSphereTree output is coherent by construction; only
        // 2b edits introduce warnings (see _applyTopologyEdit).
        st.topologyWarnings = [];
    }

    // Step 2c — Item placement (delegated).
    async _stepItems() {
        await runStep('items', this._stepState);
    }

    // Step 3 — Build regions (delegated). The panel owns the progress UI +
    // elapsed timing; the runner owns the grow (it clones the post-2b rng so
    // st.rng stays at the post-topology position — see sphereSteps.js).
    async _stepRegions() {
        const st = this._stepState;
        this._progressState = {
            startedAt: performance.now(), totalRegions: 0, totalSpheres: 0,
            doneRegions: 0, region: null, attempt: null, phase: null,
            timings: [], lastEvent: null, lastAt: 0,
        };
        this._updateProgressEl();
        await runStep('regions', st, { onProgress: (ev) => this._onGenerationProgress(ev) });
        if (this._progressState) {
            st.seconds = (performance.now() - this._progressState.startedAt) / 1000;
        }
    }

    // Step 4 — Compile (delegated). The panel owns the result message /
    // warning / this.result it shows; the runner owns buildRulesJson + oracle.
    async _stepCompile() {
        const st = this._stepState;
        const cfg = st.cfg;
        await runStep('compile', st);
        const { grid, stats } = st.grow;
        const { rulesJson } = st.compile;

        const elapsedNote = st.seconds ? ` (${st.seconds.toFixed(1)}s)` : '';
        this.message = sphereWorldProblem(st.compile)
            ?? `Sphere plan realised${elapsedNote}: ${st.plan.spheres
                .map((s) => `S${s.sphere}=[${s.items.join(', ')}]`).join('  ')}`
                + (st.prep.note ? ` — ${st.prep.note}` : '');
        if (stats.quotaFallbacks > 0) {
            this.warning = `WARNING: substrate quotas exhausted — ${stats.quotaFallbacks} `
                + `region(s) fell back to '${DEFAULT_SUBSTRATE_ID}' (the plan needs ${stats.regionsBuilt} `
                + 'regions). Raise the quotas for a pure-substrate world.';
        }
        this.result = {
            grid,
            regionSize: { width: cfg.regionWidth, height: cfg.regionHeight },
            stats,
            poolRemaining: null,
            rulesJson,
            spherePlan: st.plan,
        };
    }

    // Advance one step (button: Run next step). Starts the pipeline (1)
    // when none is running, then follows nextSphereStep — which loops the
    // middle four phases per batch (sphere-major) and falls through to 4 after
    // the last batch. batch = all collapses to the linear six steps.
    _advanceSphereStep() {
        if (!this._stepState) { return this._stepPlan(); }
        const byName = {
            plan: () => this._stepPlan(),
            allocate: () => this._stepAllocate(),
            topology: () => this._stepTopology(),
            items: () => this._stepItems(),
            regions: () => this._stepRegions(),
            compile: () => this._stepCompile(),
        };
        const step = nextSphereStep(this._stepState);
        return step ? byName[step]?.() : undefined;
    }

    // "Run all" — run from the current point to completion. nextSphereStep
    // returns null only once 4 is done, so the loop drives every batch (the
    // per-batch loop-back advances batchStart monotonically → it terminates).
    async _runSphereGrowth() {
        if (!this._stepState) await this._stepPlan();
        while (nextSphereStep(this._stepState)) {
            // eslint-disable-next-line no-await-in-loop
            await this._advanceSphereStep();
        }
    }

    // "Run next step" button — its own guard + render (the Generate path
    // in _runGeneration wraps "Run all").
    async _runSphereStepNext() {
        if (this.isGenerating) return;
        this.isGenerating = true;
        this.render();
        try {
            await this._loadWorldContent();
            await this._advanceSphereStep();
        } catch (e) {
            this.message = `ERROR: ${e.message}`;
        }
        this.isGenerating = false;
        this._progressState = null;
        this.render();
    }

    // "Reset" button — drop the pipeline so 1 re-plans from current params.
    _resetSphereSteps() {
        this._stepState = null;
        this.result = null;
        this.message = '';
        this.warning = '';
        this._progressState = null;
        this.render();
    }

    // "◀ Previous sphere" button — drop the MOST RECENTLY built sphere (its
    // regions + nodes) and rewind the cursor so the step buttons re-offer it.
    // Uses the shared truncateSphereWorld (nodes are wave-ordered, so the dropped
    // set is a contiguous suffix). Re-running forward regrows that sphere — a
    // fresh variation, since the rng has advanced (sphere-major / append diverge
    // by design); or edit the plan/topology first, then re-run.
    _stepBackSphere() {
        const st = this._stepState;
        const built = st?.batchStart ?? 0;
        if (!st || built < 1 || !st.grow?.grid) return;
        const refusal = openedRoomsRefusal(st.config, 'previousSphere');
        if (refusal) { this._sayOnly(refusal); return; }
        const target = built - 1; // keep waves [0, target); drop wave `target`+
        truncateSphereWorld(st, target);
        st.batchStart = target;
        st.completed = 1; // allocate done → next step rebuilds 2b for `target`
        st.compile = null;
        st.seconds = 0;
        this.result = null;
        this.warning = '';
        this.message = `Stepped back: dropped sphere ${target + 1} — re-run the steps `
            + 'to rebuild it (or edit the plan first).';
        this.render();
    }

    // "Append sphere" button (complete pipeline only) — grow one more sphere onto
    // the finished world via the shared appendSphere: relocate the goal into a new
    // final sphere with the entered items, grow that wave, recompile. Mirrors the
    // `sphere-step append` CLI; diverges from a fresh run by design (oracle holds).
    async _appendSphere() {
        if (this.isGenerating || !this._stepState?.compile) return;
        const raw = (this._appendItemsDraft ?? '').trim();
        const items = raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : [];
        this.isGenerating = true;
        this._progressState = {
            startedAt: performance.now(), totalRegions: 0, totalSpheres: 0,
            doneRegions: 0, region: null, attempt: null, phase: null,
            timings: [], lastEvent: null, lastAt: 0,
        };
        this.message = '';
        this.warning = '';
        this.render();
        const st = this._stepState;
        const { config, librarySources } = st;
        try {
            const stop = appendStop(st, this.regionLibraries)
                && appendStop(st, this.regionLibraries, await this._offeredLibraries());
            if (stop) {
                this.message = stop;
                return;
            }
            attachTickedPacks(st, this.regionLibraries, this.params);
            await this._loadWorldContent();
            await appendSphere(st, { items }, {
                onProgress: (ev) => this._onGenerationProgress(ev),
            });
            const { grid, stats } = st.grow;
            const { rulesJson } = st.compile;
            this.message = `Appended sphere: ${st.plan.spheres
                    .map((s) => `S${s.sphere}=[${s.items.join(', ')}]`).join('  ')}`;
            this.result = {
                grid,
                regionSize: { width: st.cfg.regionWidth, height: st.cfg.regionHeight },
                stats,
                poolRemaining: null,
                rulesJson,
                spherePlan: st.plan,
            };
            this._appendItemsDraft = '';
        } catch (e) {
            // The packs handed over for this append go back too.
            Object.assign(st, { config, librarySources });
            this.message = `This sphere couldn't be appended, so your world is still as it was. ${e.message}`;
        } finally {
            this.isGenerating = false;
            this._progressState = null;
            this.render();
        }
    }

    // Editing the OUTPUT of step `stepIdx` invalidates every later step:
    // roll `completed` back to stepIdx and drop the outputs each later step
    // produced (keeping stepIdx's own — the user edited it). Field groups are
    // keyed by the step that produces them. 2b's rng (regionsRng) is its own
    // output, so it's dropped with the topology group; 2b re-derives the FIRST
    // batch's rng from seed, so an allocation-only edit re-runs correctly. The
    // plan editor calls _onSpherePlanEdited (= _invalidateFrom(0)); the 2a/2b/2c
    // editors call with 1/2/3.
    _invalidateFrom(stepIdx) {
        const st = this._stepState;
        if (st && st.completed > stepIdx) {
            st.completed = stepIdx;
            if (stepIdx < 1) {
                st.plan = st.startingItems = st.growConfig = st.opts = null;
                st.allocation = st.rng = null;
            }
            if (stepIdx < 2) {
                st.nodes = st.substrateCounts = st.quotaFallbacks = null;
                st.topologyWarnings = [];
                st.regionsRng = null;
            }
            if (stepIdx < 3) st.tree = null;
            if (stepIdx < 4) {
                // Regions re-runs from batch 0: drop the grown grid AND reset
                // the sphere-major loop cursor (else a re-run takes the
                // batch > 0 path expecting a carried grid that's now gone).
                st.grow = null;
                st.seconds = 0;
                st.batchStart = 0;
                st.placed = null;
            }
            if (stepIdx < 5) st.compile = null;
            this.result = null;
            this.message = '';
            this.warning = '';
        }
        this.render();
    }

    // An edit to the plan draft invalidates everything downstream of 1.
    _onSpherePlanEdited() {
        this._invalidateFrom(0);
    }

    // Top-down analog of _invalidateFrom: roll the TD pipeline back to stepIdx,
    // dropping the outputs each LATER step produced (keeping stepIdx's own — the
    // user edited it). Fields are keyed by the step that produces them:
    // 1 layout/rng, 2 realise (+seconds), 3 finalize, 4 compile. A substrate
    // edit at 1 calls _invalidateFromTD(0): layout is kept, 2..4 are dropped, the
    // user re-runs. Each region is sub-seed-decoupled (layout.subSeedByRegion), so
    // re-running 2 reproduces every UNedited region and only the edited one changes.
    _invalidateFromTD(stepIdx) {
        const st = this._tdState;
        if (st && st.completed > stepIdx) {
            st.completed = stepIdx;
            if (stepIdx < 0) { st.layout = null; st.rng = null; }
            if (stepIdx < 1) { st.realise = null; st.seconds = 0; }
            if (stepIdx < 2) st.finalize = null;
            if (stepIdx < 3) st.compile = null;
            this.result = null;
            this.message = '';
            this.warning = '';
        }
        this.render();
    }

    // --- Envelope interop (export / load & resume) ---
    //
    // The panel's _stepState and the sphereSteps runner envelope are the same
    // pipeline state in two shapes: _stepState splits config into UI-flavored
    // cfg + substrate-hook prep; the runner uses one flat resolved `config`.
    // These two adapters bridge them so the panel can export the envelope the
    // headless `sphere-step` CLI reads, and load one back to resume. The grid
    // / rng / node-Sets cross the boundary via the runner's (de)serialisers.

    // _stepState → runner envelope (plain JSON, ready to download / hand to
    // the CLI). Returns null when no pipeline has been started. _stepState IS
    // the envelope now (it carries `config`; rng is already a {s} snapshot) —
    // pick the canonical envelope fields and serialise (grid / node-Sets).
    _envelopeFromStepState() {
        const st = this._stepState;
        if (!st || !st.config) return null;
        const env = {
            config: st.config,
            completed: st.completed,
            draft: st.draft ?? null,
            plan: st.plan ?? null,
            startingItems: st.startingItems ?? null,
            opts: st.opts ?? null,
            allocation: st.allocation ?? null,
            rng: st.rng ?? null, // already { s } (set by the runner)
            regionsRng: st.regionsRng ?? null, // post-2b rng for 3 re-runs
            nodes: st.nodes ?? null,
            substrateCounts: st.substrateCounts ?? null,
            quotaFallbacks: st.quotaFallbacks ?? null,
            tree: st.tree ?? null,
            grow: st.grow ?? null,
            compile: st.compile ?? null,
            // Cross-batch (sphere-major) loop state — see sphereSteps.js.
            placed: st.placed ?? null,
            prevCount: st.prevCount ?? 0,
            batchStart: st.batchStart ?? 0,
            totalNodes: st.totalNodes ?? null,
            dims: st.dims ?? null,
            startCell: st.startCell ?? null,
            // The recorded layout edits — WHY this world differs from its seed.
            // ⚠ This mapping ENUMERATES the envelope's fields, so a new one has
            // to be added here or it silently never leaves the panel.
            edits: st.edits ?? null,
        };
        return serializeEnvelope(env);
    }

    // Sync the visible param / scenario controls to a loaded envelope's
    // config so the panel stays self-consistent with what's loaded. The
    // scenario pool is best-effort (the envelope carries the post-prep pool;
    // a substrate that removed an item at plan time — e.g. a bounce arrow —
    // won't reappear in the pool, but it shows in the loaded draft).
    _syncParamsFromConfig(config) {
        this.mode = 'sphereGrowth';
        this.params.seed = config.seed;
        this.params.regionWidth = config.regionSize.width;
        this.params.regionHeight = config.regionSize.height;
        this.params.maxItemsPerRegion = config.maxItemsPerRegion;
        this.params.sphereCount = config.sphereCount;
        this.params.fillerCount = config.fillerCount;
        this.params.revisitPercent = Math.round((config.revisitRatio ?? 0.25) * 100);
        this.params.startSubstrate = config.startSubstrate ?? 'auto';
        this.params.enableLoopMode = !!config.enableLoopMode;
        this.params.regionXpEffect = config.regionXpEffect ?? 'cost';
        this.params.discoveryMode = config.discoveryMode ?? 'follow';
        if (config.substrateQuotas) this.substrateQuotas = { ...config.substrateQuotas };
        if (config.itemPool) this.scenario.items = { ...config.itemPool };
        this._saveToLocalStorage();
    }

    // Loaded envelope (deserialised: live Grid, {s} rng, Set node usedSides)
    // → _stepState, auto-detecting the resume point from data presence.
    //
    // Accepts two shapes (§2.3):
    //   • a serialized envelope (has a `config` block) — deserialised verbatim;
    //   • a finalized sphere-growth rules.json (has `procgen_metadata[slot]`, no
    //     `config`) — reconstructed into an append-ready envelope via
    //     rebuildEnvelopeFromRulesJson. This is what the APWorld Editor emits,
    //     so an edited world can be grown further without a saved envelope.
    _applyImportedEnvelope(rawJson) {
        const { env, fromRulesJson: isRulesJson } = importSphereEnvelope(
            rawJson, { itemLib: DEFAULT_ITEMS, obstacleLib: DEFAULT_OBSTACLES, playerId: HANDOFF_REALISED_SLOT });
        const config = env.config;
        if (!config || !config.regionSize) {
            throw new Error(isRulesJson
                ? 'could not reconstruct an envelope from this rules.json'
                : 'not a sphere-growth envelope (no config block)');
        }
        const completed = detectCompleted(env);
        this._syncParamsFromConfig(config);

        const cfg = {
            seed: config.seed,
            regionWidth: config.regionSize.width,
            regionHeight: config.regionSize.height,
            maxItemsPerRegion: config.maxItemsPerRegion,
            sphereCount: config.sphereCount,
            fillerCount: config.fillerCount,
            revisitPercent: Math.round((config.revisitRatio ?? 0.25) * 100),
            startSub: config.startSubstrate ?? null,
            quotas: config.substrateQuotas ?? null,
            activeIds: this._activeSubstrateIds(config.substrateQuotas, config.startSubstrate),
            itemLib: config.itemLib,
            itemPool: config.itemPool,
            victoryItemId: config.victoryItem ?? null,
            enableLoopMode: !!config.enableLoopMode,
            regionXpEffect: config.regionXpEffect ?? 'cost',
            ...discoveryModeConfig(config.discoveryMode),
        };
        const prep = {
            startingItems: config.startingItems ?? [],
            pinnedCanonicalItems: config.pinnedCanonicalItems ?? [],
            exclusiveSpheres: config.exclusiveSpheres ?? {},
            regionParams: config.regionParams ?? {},
            note: '',
        };
        // The panel-only growConfig the 3-editing features read — derived
        // from the shared assembly so it can't drift from the runner's.
        const growConfig = env.plan ? growConfigFrom(config, env.plan) : null;

        this._stepState = {
            completed,
            cfg, prep, config,
            draft: env.draft ?? { spheres: [[]] },
            poolSize: Object.keys(config.itemPool ?? {}).length,
            plan: env.plan ?? null,
            startingItems: env.startingItems ?? prep.startingItems,
            growConfig,
            opts: env.opts ?? null,
            allocation: env.allocation ?? null,
            rng: env.rng ?? null, // already { s } (deserialised verbatim)
            regionsRng: env.regionsRng ?? null,
            nodes: env.nodes ?? null,
            substrateCounts: env.substrateCounts ?? null,
            quotaFallbacks: env.quotaFallbacks ?? null,
            topologyWarnings: [],
            tree: env.tree ?? null,
            grow: env.grow ?? null,
            compile: env.compile ?? null,
            // Cross-batch loop state (deserialised verbatim; placed is a Set).
            placed: env.placed ?? null,
            prevCount: env.prevCount ?? 0,
            batchStart: env.batchStart ?? 0,
            totalNodes: env.totalNodes ?? null,
            dims: env.dims ?? null,
            startCell: env.startCell ?? null,
            // Recorded layout edits ride back in (same enumeration caveat as
            // _envelopeFromStepState): a loaded envelope keeps its history, so
            // Undo works on a world this session did not edit.
            edits: env.edits ?? null,
            seconds: 0,
        };
        // A complete envelope lights up the post-gen export buttons + views.
        this.result = (env.grow?.grid && env.compile?.rulesJson) ? {
            grid: env.grow.grid,
            regionSize: { width: cfg.regionWidth, height: cfg.regionHeight },
            stats: env.grow.stats,
            poolRemaining: null,
            rulesJson: env.compile.rulesJson,
            spherePlan: env.plan,
        } : null;

        const next = completed + 1;
        const srcLabel = isRulesJson ? 'Reconstructed from rules.json' : 'Loaded envelope';
        this.message = next >= SPHERE_STEPS.length
            ? `${srcLabel} — all 6 steps present (pipeline complete).`
            : `${srcLabel} — ${completed + 1}/6 steps present; resume from `
                + `${SPHERE_STEPS[next]} (next step).`;
        this.warning = [unwinnableWorldSentence(env.compile?.rulesJson ?? (isRulesJson ? rawJson : null)),
            unsaidSettingsSentence(config)].filter(Boolean).join(' ');
        this.render();
    }

    _exportEnvelope() {
        const env = this._envelopeFromStepState();
        if (!env) {
            this.message = 'Nothing to export yet — run step 1 (Plan) first.';
            this.render();
            return;
        }
        const step = (this._stepState.completed ?? -1) + 1;
        this._downloadText(JSON.stringify(env, null, 2),
            `sphere-envelope-seed${this.params.seed}-step${step}.json`);
    }

    _loadEnvelopeFile(text, name) {
        let json = null;
        try {
            json = JSON.parse(text);
            this._applyImportedEnvelope(json);
        } catch (e) {
            const plain = unreadableRoomsSentence(json, { playerId: HANDOFF_REALISED_SLOT });
            this.message = e.message === plain ? plain : `ERROR loading ${name || 'file'}: ${e.message}`;
            this.render();
        }
    }

    // Build a fresh top-down envelope from the panel's current source + params.
    // The shared buildTopDownEnvelope (topDownSteps.js) owns the preamble (grant
    // each in-mix substrate's ability items as free starting items, pack the
    // engine opts + compile inputs); the panel just resolves the UI-state inputs
    // (mix, regionParams via the substrate hooks, sphere log).
    _buildTDEnvelope() {
        return buildTopDownEnvelope(buildTopDownRun(this, {
            topDownSource: this.topDownSource,
            sphereLog: this._resolveTopDownSphereLog().entries,
        }));
    }

    // --- top-down step runners (delegate to topDownSteps) ---

    // 1 Layout (delegated). No progress (BFS is instant).
    async _stepTDLayout() {
        await runTopDownStep('layout', this._tdState);
    }

    // 2 Realise (delegated). The panel owns the progress indicator + elapsed
    // timing; the runner owns the per-region realisation + setTimeout(0) yield.
    async _stepTDRealise() {
        const st = this._tdState;
        this._progressState = {
            startedAt: performance.now(), totalRegions: 0, totalSpheres: 0,
            doneRegions: 0, region: null, attempt: null, phase: null,
            timings: [], lastEvent: null, lastAt: 0,
        };
        this._updateProgressEl();
        await runTopDownStep('realise', st, { onProgress: (ev) => this._onGenerationProgress(ev) });
        if (this._progressState) {
            st.seconds = (performance.now() - this._progressState.startedAt) / 1000;
        }
    }

    // 3 Finalize (delegated).
    async _stepTDFinalize() {
        await runTopDownStep('finalize', this._tdState,
            { onProgress: (ev) => this._onGenerationProgress(ev) });
    }

    // 4 Compile (delegated). The panel owns the result message / this.result it
    // shows; the runner owns buildRulesJson + the sphere-log attribution.
    async _stepTDCompile() {
        const st = this._tdState;
        await runTopDownStep('compile', st,
            { onProgress: (ev) => this._onGenerationProgress(ev) });
        const {
            rulesJson, enriched, attributionWarnings, menuWarnings, ruleItemWarnings, sphereLogRefusal,
        } = st.compile;
        if (enriched && attributionWarnings?.length) {
            this.message = `${this.message ? `${this.message} · ` : ''}`
                + `sphere-log attribution: ${attributionWarnings.length} warning(s) — `
                + `${attributionWarnings.slice(0, 3).join('; ')}`
                + `${attributionWarnings.length > 3 ? ' …' : ''}`;
        }
        // ⛓ M1 — a source Menu exit whose target the grid did not place.
        if (menuWarnings?.length) {
            this.message = `${this.message ? `${this.message} · ` : ''}`
                + `Menu: ${menuWarnings.length} exit(s) dropped — `
                + `${menuWarnings.slice(0, 3).join('; ')}`
                + `${menuWarnings.length > 3 ? ' …' : ''}`;
        }
        // ⛓ B1 — a rule naming an item neither the pool nor the source defines.
        if (ruleItemWarnings?.length) {
            this.message = `${this.message ? `${this.message} · ` : ''}`
                + `rule items: ${ruleItemWarnings.length} undefined — `
                + `${ruleItemWarnings.slice(0, 3).join('; ')}`
                + `${ruleItemWarnings.length > 3 ? ' …' : ''}`;
        }
        // No embedded sphere log: rules an inventory cannot decide.
        if (sphereLogRefusal) {
            this.message = `${this.message ? `${this.message} · ` : ''}no sphere log — ${sphereLogRefusal}`;
        }
        this.result = {
            grid: st.finalize.grid,
            regionSize: st.regionSize,
            stats: st.finalize.stats,
            // No pool in top-down mode — keep the field present so the stats
            // renderer can branch cleanly.
            poolRemaining: null,
            rulesJson,
        };
    }

    // Advance one top-down step (button: Run next step). Starts the pipeline
    // (1 Layout) when none is running, then follows nextTopDownStep.
    _advanceTDStep() {
        if (!this._tdState) { this._tdState = this._buildTDEnvelope(); }
        const byName = {
            layout: () => this._stepTDLayout(),
            realise: () => this._stepTDRealise(),
            finalize: () => this._stepTDFinalize(),
            compile: () => this._stepTDCompile(),
        };
        const step = nextTopDownStep(this._tdState);
        return step ? byName[step]?.() : undefined;
    }

    // "Run all" — run from the current point to completion (driven by
    // _runGeneration, which owns isGenerating + the surrounding render).
    async _runTopDownAll() {
        // Fresh run when there's no pipeline OR the previous one is complete
        // (Generate re-generates); otherwise continue the in-progress one.
        if (!this._tdState || nextTopDownStep(this._tdState) === null) {
            this._tdState = this._buildTDEnvelope();
        }
        while (nextTopDownStep(this._tdState)) {
            // eslint-disable-next-line no-await-in-loop
            await this._advanceTDStep();
        }
    }

    // "Run next step" button — its own guard + render (the Generate path in
    // _runGeneration wraps "Run all").
    async _runTopDownStepNext() {
        if (this.isGenerating) return;
        if (!this.topDownSource) {
            this.message = 'Pick a source rules.json first.';
            this.render();
            return;
        }
        this.isGenerating = true;
        this.render();
        try {
            await this._loadWorldContent();
            await this._advanceTDStep();
        } catch (e) {
            this.message = `ERROR: ${e.message}`;
        }
        this.isGenerating = false;
        this._progressState = null;
        this.render();
    }

    // "Reset" button — drop the top-down pipeline so 1 re-runs from current params.
    _resetTDSteps() {
        this._tdState = null;
        this.result = null;
        this.message = '';
        this.warning = '';
        this._progressState = null;
        this.render();
    }

    // Content of the "Top-down pipeline" section: read-only feedback per
    // completed step (Phase 2 — editing surfaces land in later phases).
    _renderTopDownSteps() {
        const wrap = document.createElement('div');
        const st = this._tdState;
        if (!st) return wrap;
        if (st.completed >= 0 && st.layout) {
            wrap.appendChild(this._renderStepBlock('1 Layout — region placement & substrate',
                this._renderTDLayoutEditor(st.layout)));
        }
        if (st.completed >= 1 && st.realise) {
            wrap.appendChild(this._renderStepBlock('2 Realise — substrate geometry per region',
                this._renderTDRealiseEditor(st)));
        }
        if (st.completed >= 2 && st.finalize) {
            wrap.appendChild(this._renderStepBlock('3 Finalize — teleporters, back-exits, entrances',
                this._renderTDFinalizeFeedback(st.finalize)));
        }
        if (st.completed >= 3 && st.compile) {
            wrap.appendChild(this._renderStepBlock('4 Compile',
                this._renderTDCompileFeedback(st.compile)));
        }
        return wrap;
    }

    // 1 Layout block: the placement summary plus a per-region substrate editor.
    // Editing a region's substrate writes layout.substrateByRegion[name] and
    // invalidates 2..4 (the user re-runs to re-realise — only that region changes,
    // since regions are sub-seed-decoupled). Mirrors the sphere 2b substrate
    // dropdown idiom (_renderTopologyRow).
    _renderTDLayoutEditor(layout) {
        const wrap = document.createElement('div');
        wrap.appendChild(this._renderTDLayoutFeedback(layout));
        wrap.appendChild(this._renderTDSubstrateEditor(layout));
        return wrap;
    }

    _renderTDSubstrateEditor(layout) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'margin-top:6px;';
        const subOpts = Object.keys(this._activeSubstrateDict());
        const heading = document.createElement('div');
        heading.style.cssText = 'font-size:11px;color:#999;margin:0 6px 3px;';
        heading.textContent = 'Substrate per region (an edit invalidates 2..4 — re-run to apply):';
        wrap.appendChild(heading);
        for (const { name } of layout.placementOrder ?? []) {
            // Menu / source-less regions are skipped in 1 (no substrate resolved),
            // so only show rows for regions that actually realise.
            if (!(name in (layout.substrateByRegion ?? {}))) continue;
            wrap.appendChild(this._renderTDSubstrateRow(layout, name, subOpts));
        }
        return wrap;
    }

    _renderTDSubstrateRow(layout, name, subOpts) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:1px 6px;font-size:11px;';
        const label = document.createElement('span');
        label.style.cssText = 'font-family:monospace;flex:1;min-width:0;overflow:hidden;'
            + 'text-overflow:ellipsis;white-space:nowrap;';
        label.textContent = name;
        label.title = name;
        row.appendChild(label);

        const cur = layout.substrateByRegion[name];
        const sel = document.createElement('select');
        sel.className = 'procgen-pipeline-td-substrate';
        sel.dataset.region = name;
        sel.title = `Substrate for ${name}`;
        // A current substrate not in the active mix (shouldn't happen) still shows.
        const opts = subOpts.includes(cur) ? subOpts : [...subOpts, cur];
        for (const id of opts) {
            const opt = document.createElement('option');
            opt.value = id; opt.textContent = id;
            if (id === cur) opt.selected = true;
            sel.appendChild(opt);
        }
        sel.addEventListener('change', () => this._recordEdit({
            op: 'set-substrate', region_id: name, substrate: sel.value,
        }));
        row.appendChild(sel);
        return row;
    }

    _renderTDLayoutFeedback(layout) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'font-size:12px;color:#bbb;';
        const placed = layout.placementOrder?.length ?? 0;
        const teleEdges = layout.teleporterEdges?.length ?? 0;
        wrap.textContent = `Placed ${placed} region${placed === 1 ? '' : 's'} from `
            + `${layout.actualStartName} · ${teleEdges} teleporter edge${teleEdges === 1 ? '' : 's'} `
            + `· grid cell ${layout.uniformSize.width}×${layout.uniformSize.height}`;
        return wrap;
    }

    // 2 Realise block: the substrate-mix summary plus a per-region row carrying
    // [Edit ▸] (per-region geometry editor; bounce only) and [Re-roll 🎲]
    // (re-realise on a bumped sub-seed). The composite grid below is also
    // click-to-select in Edit Region mode (see _renderGrid / _onMapClick).
    _renderTDRealiseEditor(st) {
        const wrap = document.createElement('div');
        wrap.appendChild(this._renderTDRealiseFeedback(st));
        const grid = st.realise?.grid ?? st.layout?.grid;
        const cellsByName = st.layout?.cellsByName;
        for (const { name } of st.layout?.placementOrder ?? []) {
            const cell = cellsByName?.get?.(name);
            const region = cell ? grid?.getRegion?.(cell) : null;
            if (!region) continue;
            wrap.appendChild(this._renderTDRegionRow(name, region));
        }
        return wrap;
    }

    _renderTDRegionRow(name, region) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:1px 6px;font-size:11px;';
        const label = document.createElement('span');
        label.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        label.textContent = `${name} — ${region.substrate}`;
        label.title = name;
        row.appendChild(label);

        const canEdit = !!getRegionEditor(region.substrate);
        const edit = this._btn('Edit ▸', () => this._editRegionTD(region, name));
        edit.title = canEdit
            ? 'Open the per-region geometry editor'
            : `No region editor for "${region.substrate}" yet`;
        edit.disabled = !canEdit;
        if (!canEdit) edit.style.opacity = '0.5';
        row.appendChild(edit);

        const reroll = this._btn('Re-roll 🎲', () => this._reRollRegionTD(name));
        reroll.title = "Re-realise this region's geometry on a new sub-seed (keeps exits/locations)";
        row.appendChild(reroll);
        return row;
    }

    // Re-roll 🎲 (top-down) — bump this region's realisation sub-seed and re-run
    // from 2 Realise. The 1b decoupling means only this region (and its BFS
    // descendants, whose entrances re-align to its moved exit tiles) changes;
    // siblings / ancestors / other branches stay byte-identical. Works for maze
    // AND bounce: 2 re-realises the whole grid and 3 re-stitches, so the
    // exit-tile-adjacency concern that makes sphere's re-roll bounce-only doesn't
    // apply here.
    _reRollRegionTD(name) {
        const layout = this._tdState?.layout;
        if (!layout?.subSeedByRegion || !(name in layout.subSeedByRegion)) {
            this.message = 'Re-roll unavailable — run 1 Layout first.';
            this.warning = '';
            this.render();
            return;
        }
        // `n` from the RECORDING (see _reRollRegion). The bump itself is the
        // same expression, now in layoutEdits.js so the replay shares it.
        this._recordEdit({
            op: 're-roll', region_id: name, n: reRollCountFor(this._tdState.edits, name) + 1,
        });
    }

    // Edit ▸ (top-down) — open the per-region geometry editor for a bounce/zone
    // region. The contract is built from the read-only source via the engine's
    // buildTopDownRegionContract (the sphere _editRegion is node/tree-shaped).
    // onSave splices the edited region into the grid and re-runs 3..4 (the
    // back-exit/stitch/entrance passes read the realised exits; 3 is idempotent).
    _editRegionTD(region, name = null) {
        const open = getRegionEditor(region?.substrate);
        if (!open) {
            this.message = `No region editor for "${region?.substrate}" yet.`;
            this.warning = '';
            this.render();
            return;
        }
        const st = this._tdState;
        const layout = st?.layout;
        const regionId = name ?? region?.region_id;
        if (!layout || !regionId) {
            this.message = 'Edit unavailable — run 2 Realise first.';
            this.warning = '';
            this.render();
            return;
        }
        // ⛓ The region this layout holds now; a save is written back only while it is still that one
        const onGridNow = () => {
            const now = this._tdState?.layout;
            const at = now?.cellsByName?.get?.(regionId);
            return (at && now.grid?.getRegion(at)) ?? null;
        };
        const held = onGridNow();
        const writeBack = (editedRegion) => this._onRegionEditedTD(regionId, editedRegion, held);
        if (roomEditorKindOf(region?.substrate) === 'lab') {
            return this._openLabRoom(region, {
                itemPool: Object.keys(st.compileIn?.sourceItemDefs ?? st.source?.items?.['1'] ?? {}),
                expectedItems: [...(st.compileIn?.startingItems ?? [])],
            }, writeBack, () => !!held && onGridNow() === held);
        }
        const regionParams = st.opts?.regionParams ?? {};
        let contract;
        try {
            contract = buildTopDownRegionContract(layout, regionId, { regionParams });
        } catch (err) {
            this.message = `Edit failed: ${err.message}`;
            this.warning = '';
            this.render();
            return;
        }
        // The editor's generation-settings + item picker (sphere _buildRegionContract
        // attaches these too): bounce params, the source's item pool, and the
        // items the player is assumed to hold (top-down: the granted starting set).
        contract.regionParams = regionParams;
        contract.itemPool = Object.keys(
            st.compileIn?.sourceItemDefs ?? st.source?.items?.['1'] ?? {},
        );
        contract.expectedItems = [...(st.compileIn?.startingItems ?? [])];
        return this._openPanelRoom(region, { region, contract, onSave: writeBack });
    }

    // Write-back from a top-down region editor save: splice the edited region into
    // the live grid and re-run 3..4 (_invalidateFromTD(1) → keep 2, drop 34). The
    // edited region carries fresh forward exits with no back-exit; 3 re-adds the
    // back-exit (guarded against duplication) and re-stitches.
    _onRegionEditedTD(regionId, editedRegion, held) {
        const layout = this._tdState?.layout;
        const grid = layout?.grid;
        const cell = layout?.cellsByName?.get?.(regionId);
        if (!grid || !cell || !editedRegion || grid.getRegion(cell) !== held) {
            return this._showEditRefusal(`"${regionId}" is no longer on this run's grid `
                + '(the world was re-run while the editor was open), so the edit was not written back.', 'Save');
        }
        grid.replaceRegion(cell, editedRegion);
        // ⛓ P5d — a hand-edited room may lean on any item the editor assumed held
        //   (`expectedItems`), so what the realise used is no longer known: the
        //   compile then grants every candidate (`grantsUsedBy` with null).
        if (layout.stats) layout.stats.freeItemsUsed = null;
        // _invalidateFromTD clears this.message, so set it AFTER it.
        this._invalidateFromTD(1);
        const status = this._editStatusOf(editedRegion);
        this.message = `Saved edits to "${regionId}". Re-run from 3 Finalize to apply.`;
        this.warning = status?.flagged ? `⚠ ${regionId}: ${status.text}` : '';
        this.render();
    }

    _renderTDRealiseFeedback(st) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'font-size:12px;color:#bbb;';
        const counts = {};
        for (const r of st.realise.grid.allRegions()) {
            counts[r.substrate] = (counts[r.substrate] ?? 0) + 1;
        }
        const bySub = Object.entries(counts).map(([s, n]) => `${n} ${s}`).join(', ') || 'none';
        const secs = st.seconds ? ` · ${st.seconds.toFixed(1)}s` : '';
        wrap.textContent = `Realised ${st.layout.stats.regionsBuilt} region(s): ${bySub}${secs}`;
        return wrap;
    }

    _renderTDFinalizeFeedback(finalize) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'font-size:12px;color:#bbb;';
        const tele = finalize.stats.teleportersPlaced ?? 0;
        const sphered = finalize.sphereTree ? ' · sphere metadata attributed' : '';
        wrap.textContent = `${tele} teleporter${tele === 1 ? '' : 's'} placed · `
            + `stop: ${finalize.stats.stopReason}${sphered}`;
        return wrap;
    }

    _renderTDCompileFeedback(compile) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'font-size:12px;color:#bbb;';
        const rj = compile.rulesJson;
        const regionCount = Object.keys(rj.regions?.[HANDOFF_REALISED_SLOT] ?? {}).length;
        const hasLog = Array.isArray(rj.sphere_log) && rj.sphere_log.length > 0;
        wrap.textContent = `driver ${rj.procgen_metadata?.[HANDOFF_REALISED_SLOT]?.driver} · ${regionCount} regions · `
            + `sphere_log ${hasLog ? 'embedded' : 'absent'} · full rules.json in Compiled output below`;
        return wrap;
    }

    // Auto-size the grid to fit the source rules.json's region count.
    // Top-down places one grid cell per non-Menu region (plus extra
    // for teleporter targets that can't fit adjacent), so a square
    // grid sized by `gridDimsForSource` (`topDownGridSide`) gives BFS room to lay out
    // without immediately falling back to teleporters. Floor at the
    // panel's defaults so a small source doesn't shrink the grid.
    // ⛓ C2: the ONE rule (`sourceSizedParams`), shared with the preset apply
    // and the headless `buildRunFromState`; an axis the ACTIVE preset pins
    // keeps its value (so a reload, which restores the persisted grid and then
    // re-adopts the source, keeps a pinned preset's grid). Assigned in place:
    // the rendered grid inputs hold this.params.
    _applyGridDimsFromSource(rulesJson) {
        const active = getPresetById(this.activePresetId, this.userPresets);
        const pinned = pinnedGridKeys(active?.state?.params);
        Object.assign(this.params, sourceSizedParams(this.params, rulesJson, { pinned }));
        // ⛓ F1: the grid was just sized automatically; only the pinned axes
        // (left alone) still count as the user's.
        this._handEditedGridKeys = new Set(pinned);
    }

    // --- helpers ---

    _btn(label, onClick) {
        const b = document.createElement('button');
        b.className = 'procgen-pipeline-btn';
        b.textContent = label;
        b.addEventListener('click', onClick);
        return b;
    }

    /**
     * Returns the effective substrate mix to pass to the engine, or
     * null when the user hasn't selected any substrates. Null means
     * "use the engine's default" — both growMaze and
     * topDownFromRulesJson fall back to 'maze' in that case, matching
     * pre-mixed-substrate behaviour.
     *
     * Also filters out zero / negative weights, which the input
     * field's change handler already removes from the map; the filter
     * here is a belt-and-suspenders guard for stale localStorage.
     */
    _effectiveSubstrateMix() {
        return effectiveSubstrateMix(this.substrateMix);
    }

    /**
     * Same filtering / null-on-empty contract as
     * _effectiveSubstrateMix, but for the per-substrate region quotas.
     * Used only in grid-growth quotas mode.
     */
    _effectiveSubstrateQuotas() {
        return effectiveSubstrateQuotas(this.substrateQuotas);
    }

    /**
     * Per-substrate parameter subsections inside Parameters: one shared
     * per-region generation form per active substrate
     * (`procgenCore/regionGenerationForm.js`, apworld substrate R1), which
     * draws the entry's registry `renderProcgenParams` hook
     * (bounceProcgenParams.js, runnerProcgenParams.js, mazeProcgenParams.js)
     * under its subheader; substrates without it render nothing but the
     * form's empty wrapper (`data-procgen-params="none"`). The generic
     * per-region rows are drawn once, in the grid, so each form is called
     * with `generic: false`. Same bag, same onChange: the params, their keys
     * and every run path are unchanged. An empty selection falls back to the
     * engine's default substrate (DEFAULT_SUBSTRATE_ID) — the substrate the
     * engine builds with when nothing is selected, so its subsection shows
     * then.
     */
    _renderSubstrateParamSections() {
        const wrap = document.createElement('div');
        const dict = this._activeSubstrateDict();
        let ids = Object.keys(dict).filter((id) => Number(dict[id]) > 0).sort();
        if (ids.length === 0) ids = [DEFAULT_SUBSTRATE_ID];
        for (const id of ids) {
            // The generic per-region rows are already in the grid above
            // (`generic: false`); the form adds the entry's own knobs under
            // its subheader, or nothing for an entry without the hook.
            wrap.appendChild(renderRegionGenerationForm({
                substrateId: id,
                params: this.params,
                onChange: () => this._saveToLocalStorage(),
                generic: false,
            }));
        }
        return wrap;
    }

    /**
     * Persist panel state to localStorage. Called silently from every
     * change handler so a page refresh preserves the user's setup.
     * Pass `showFeedback: true` to also flash a 'Saved.' message and
     * re-render — the explicit Save Params button uses that mode;
     * per-keystroke handlers don't, to avoid render churn.
     *
     * Every save is an edit gesture, so it flips the preset drop-down
     * back to "Custom" — except saves issued BY a preset apply/save,
     * which pass `fromPreset: true` to keep their selection.
     */
    _saveToLocalStorage({ showFeedback = false, fromPreset = false } = {}) {
        if (!fromPreset) {
            this.activePresetId = null;
            // Change handlers save without re-rendering (render churn),
            // so flip the drop-down to Custom surgically.
            const sel = this.rootElement?.querySelector('.procgen-pipeline-preset-select');
            if (sel && sel.value !== '') sel.value = '';
        }
        this._followContentChoice();
        let serialized = '';
        try {
            const libraries = this._serializedLibraries();
            serialized = JSON.stringify({
                params: this.params,
                scenario: this.scenario,
                substrateMix: this.substrateMix,
                substrateQuotas: this.substrateQuotas,
                substrateMode: this.substrateMode,
                mode: this.mode,
                activePresetId: this.activePresetId,
                // Region-library selection (hybrid persistence). Omitted when
                // empty so bundles that never touch libraries stay unchanged.
                ...(libraries.length ? { libraries } : {}),
            });
            localStorage.setItem(LS_KEY, serialized);
            if (showFeedback) {
                this.message = 'Saved.';
                this.render();
            }
        } catch (e) {
            reportStorageWriteFailure({ key: LS_KEY, value: serialized, error: e, owner: 'Procgen Pipeline' });
            this.message = `ERROR: ${e.message}`;
            this.render();
        }
    }

    _loadFromLocalStorage() {
        try {
            const s = localStorage.getItem(LS_KEY);
            if (!s) return;
            const parsed = JSON.parse(s);
            // The persisted bundle has the same shape as a preset's
            // state, so restore shares the preset normalisation path:
            // params merged over defaults, quota/mix dicts filtered to
            // registered substrates, mode/substrateMode validated.
            const next = applyPresetState(parsed, {
                defaults: this._defaultParams(),
                hasSubstrate: (id) => substrateRegistry.has(id),
                current: this,
            });
            this.params = next.params;
            this.scenario = next.scenario;
            this.substrateMix = next.substrateMix;
            this.substrateQuotas = next.substrateQuotas;
            this.substrateMode = next.substrateMode;
            this.mode = next.mode;
            this._setPersistedLibraries(next.libraries);
            // ⛓ Cloudberry P4b — a saved setup naming a substrate this app no
            //   longer has (runner, deleted) is REFUSED BY NAME on the panel.
            if (next.droppedSubstrates.length) {
                this.warning = droppedSubstratesWarning(next.droppedSubstrates);
            }
            // Keep the preset selection across refreshes — but only if
            // the id still resolves (the preset may have been deleted).
            this.activePresetId = restoredActivePresetId(
                parsed.activePresetId, this.userPresets,
            );
            // ⛓ F1: a restore is an automatic sizing too (see the constructor).
            this._handEditedGridKeys = new Set(pinnedGridKeys(
                getPresetById(this.activePresetId, this.userPresets)?.state?.params));
        } catch (e) {
            // ignore
        }
    }

    _loadViewFromLocalStorage() {
        try {
            const s = localStorage.getItem(LS_VIEW_KEY);
            if (!s) return;
            const parsed = JSON.parse(s);
            if (typeof parsed.showUnsupportedLibrary === 'boolean') {
                this.showUnsupportedLibrary = parsed.showUnsupportedLibrary;
            }
            if (Array.isArray(parsed.collapsedSections)) {
                this.collapsedSections = new Set(parsed.collapsedSections);
            }
        } catch (e) {
            // ignore
        }
    }

    _saveViewToLocalStorage() {
        try {
            localStorage.setItem(LS_VIEW_KEY, JSON.stringify({
                showUnsupportedLibrary: this.showUnsupportedLibrary,
                collapsedSections: Array.from(this.collapsedSections),
            }));
        } catch (e) {
            // ignore
        }
    }

    // ── Region-library persistence (F3, hybrid) ─────────────────────
    // The panel's live model is this.regionLibraries (resolved docs). Persistence
    // uses the hybrid serialize/resolve helpers in regionLibraryLoader. See the
    // _pendingLibraryRefs comment in the constructor for the async-window handling.

    // The persisted `libraries` array. Before an in-flight resolve lands,
    // _pendingLibraryRefs holds the untouched refs so a save round-trips them
    // rather than clobbering with an empty regionLibraries; otherwise serialize
    // the live working docs.
    _serializedLibraries() {
        if (this._pendingLibraryRefs) return this._pendingLibraryRefs;
        return serializeLibrarySelection(this.regionLibraries);
    }

    // App-relative base for served-library fetches, mirroring presetUI's
    // './presets/…' (the app is served from /frontend/, so './' resolves against
    // the document URL to /frontend/region-libraries/…).
    _libraryBasePath() {
        return './';
    }

    // Adopt a persisted `libraries` array from a load/preset-apply: stash the raw
    // refs, blank the working list, and (if non-empty) kick the async resolve.
    _setPersistedLibraries(refs) {
        const arr = Array.isArray(refs) ? refs : [];
        this._pendingLibraryRefs = arr.length ? arr : null;
        this.regionLibraries = [];
        if (arr.length) this._resolveRegionLibraries(arr);
    }

    // Re-fetch served refs + revalidate inline ad-hoc docs into resolved working
    // entries. A newer _setPersistedLibraries (different refs identity) supersedes
    // an in-flight resolve. Drift/missing surfaces on the panel warning line.
    async _resolveRegionLibraries(refs) {
        try {
            const { resolved, errors, warnings } = await resolveLibrarySelection(refs, {
                fetchImpl: window.fetch.bind(window),
                basePath: this._libraryBasePath(),
            });
            if (this._pendingLibraryRefs !== refs) return; // superseded
            this.regionLibraries = resolved;
            this._pendingLibraryRefs = null;
            const notes = [...errors, ...warnings];
            if (notes.length) this.warning = `Region libraries: ${notes.join(' · ')}`;
            this.render();
        } catch (e) {
            if (this._pendingLibraryRefs === refs) this._pendingLibraryRefs = null;
            this.warning = `Region libraries: ${e.message}`;
            this.render();
        }
    }

    _loadWorkingLibraryFromLocalStorage() {
        try {
            const s = localStorage.getItem(LS_WORKING_LIBRARY_KEY);
            if (!s) return;
            const parsed = JSON.parse(s);
            if (parsed && Array.isArray(parsed.entries)) {
                this.workingLibrary = { entries: parsed.entries };
            }
        } catch (e) {
            // ignore
        }
    }

    /**
     * Persist the working library. Returns true when it was written; on a
     * failure (a full origin) it reports it and returns false, so a capture
     * never claims a success the next reload would take back (plan §37.7.5).
     */
    _saveWorkingLibraryToLocalStorage() {
        let serialized = '';
        try {
            serialized = JSON.stringify(this.workingLibrary);
            localStorage.setItem(LS_WORKING_LIBRARY_KEY, serialized);
            return true;
        } catch (e) {
            reportStorageWriteFailure({ key: LS_WORKING_LIBRARY_KEY, value: serialized, error: e, owner: 'Procgen Pipeline working library' });
            this.warning = `The working library was NOT saved in the browser (${e.message}); `
                + 'it will be lost on reload. Free space in the Storage panel, then capture again.';
            return false;
        }
    }
}
