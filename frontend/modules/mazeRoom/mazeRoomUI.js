/**
 * mazeRoom UI panel — canvas renderer + keyboard play for the maze
 * room. The engine (mazeRoomEngine.js) is
 * headless; this file is the thin DOM wrapper over it.
 */

import { setPanelInstance, getModuleApis, consumePendingLoadRegion } from './index.js';
import {
    createState,
    getItem,
    detectStepEvents,
    isExit,
    armedTraps,
    sharedWorldCrossing,
    sharedWorldOwnerAt,
    INPUT_WAIT,
    posKey,
} from './mazeRoomEngine.js';
import {
    DEFAULT_ITEMS, DEFAULT_OBSTACLES, isObstacleCleared,
} from '../shared/procgen/library.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { keptExtraction } from './mazeKeptSearch.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { withLockPlaces } from './mazeLockPlace.js';
import { getDiscoverySettings } from '../discovery/index.js';
// Imported directly so the panel can subscribe even when its
// constructor runs before its module's initialize() (Golden Layout
// may build panels during its own init, ahead of module init — at
// which point `this.apis.eventBus` is still null).
import eventBus from '../../app/core/eventBus.js';
import { REPLAY_RESET_OR_LOADED, RomReplay } from './mazeRomReplay.js';
import { ItemUnderWay, anItemCouldOpen } from './mazeReplayWait.js';
import { PlaybackControlBar } from '../shared/playbackControlBar.js';
import { createTilePacks } from './mazeTilePacks.js';
import { VIEW_ONLY_ROOM_TEXT, loadedRoomDoneText, pressEditInLab, rulesWithChangedRooms } from './mazeLoadedRoomDoor.js';
import { EXIT_LEFT, MazeRoomVisualizer, roomKeyOf } from './mazeRoomVisualizer.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import {
    gainMana,
    grantItem,
    fireLoopResetTeleport,
} from '../resourceChannels/resourceChannelsLibrary.js';
import { chargeStep, roomCostsMana } from './mazeStepCharge.js';
import { EXIT_WALK_STATES, NAMED_EXIT_PRICE_STATES, findPath, stepsToActions, planOffAndOn, plansByStates, stateWalkPlanner, inputsToEntries, waysToExits } from './mazeAutopather.js';
import { SubstrateInactiveOverlay } from '../shared/substrateInactiveOverlay.js';
import { getSlotRulesPending, showRulesPendingNotice, clearRulesPendingNotice, RULES_PENDING_EVENTS } from '../commonUI/rulesPendingNotice.js';
import { substrateRegistryEntry } from './mazeRoomLibrary.js';
import { getSavedQueues } from '../loops/savedQueueStore.js';
import { arrivalKeyOf } from '../loops/blockIdentity.js';
import { mazeActionSign, mazeActionTitle } from './mazeLoopQueue.js';
import { hashRulesData } from '../shared/rulesHash.js';
import { ACTION_QUEUE_FORMAT, ActionQueue, ActionState } from '../shared/actionQueue/index.js';
import {
    MAZE_SUBSTRATE,
    ACTION_MOVE,
    ACTION_WAIT,
    ACTION_LOCATION_CHECK,
    ACTION_TURN,
    ACTION_USE,
    ACTION_CROSS,
    crossEntry,
    describeMazeAction,
    keyToMazeEntry,
    locationCheckEntry,
    turnEntry,
    useEntry,
    useKeyBindings,
    waitEntry,
} from './mazeKeys.js';
import {
    executeMazeEntry,
    isWaitingEntry,
    expandEntries,
    expandedLength,
    intendedTileFor,
    isExitRefused,
    isRefused,
    isTrapped,
    mazeWorldDigest,
    projectActions,
    refuseReplayPreconditions,
    setTrapped,
    stampRecordingPreconditions,
} from './mazeQueueExecutor.js';
// ⛓ CONSTRUCTIVE-MODE slice 3 (⚖ kickoff §3.5): the canvas draw, the tile
// size and the palette left this file so `mazeRoom/lab.html` can draw the
// same worlds with the same pixels. `_drawWorld` is now an adapter that
// builds `drawWorld`'s `view` out of this panel's own state.
import { TILE_PX, drawWorld, livePulsers } from './mazeRoomRender.js';
import {
    SEEDLING_CELL_PX, bakeSeedlingLayer, loadSeedlingArt, seedlingLayerKey, seedlingSkinFor, spritePainter,
} from './mazeSeedlingSkin.js';
import { createTinter } from '../seedlingDemo/seedlingSkinRenderer.js';
import { seedlingSprites } from './mazeSeedlingSprites.js';
import { landingPlayerDraw, offGridDoorBoxes } from './mazeOffGridDisplay.js';
import { levelRecordFor } from '../seedlingDemo/seedlingLevelBake.js';
import { getLastRawJsonData } from '../stateManager/index.js';
import {
    mapDocumentPath, playerOfRawPayload, regionAtlasOf, rulesOfRawPayload,
} from '../flashPanel/mapDocumentPath.js';
import { mazeSpawn, sharedWorldResetCell } from './mazeArrival.js';
import { arrivalOf } from './mazeQueuePrices.js';
import { cellOfObstacleEvent, createObstacleEventCollector, obstacleEventsOpened, obstacleWords, snapshotHoldsEvent } from './mazeObstacleEvents.js';
import {
    mazeObstacleMemory, openCells, placesOpened, rememberedCells, rememberedNames, withRememberedNames, withShutSides,
} from './mazeObstacleMemory.js';
import { exploreNext } from './mazeLevelExplore.js';
import { exitsByTheRules, levelTrip, partsOnTheWay } from './mazeLevelLegs.js';
import { cellOfPlace, cellsOutside, checkBehindMove, cheapestSavedExit, exitsTo, isShutIn, namedExit, nearestExit } from './mazeWalkGoals.js';
import { loadMazeTileArt } from './mazeTileArt.js';
import settingsManager from '../../app/core/settingsManager.js';
import { drawMazeTileKinds } from './mazeTileKindOverlay.js';
import { placedTileKindDrift, placedTileKindRefusals } from './mazeTileKinds.js';
import { drawMazeThings, mazeThingLines, thingAt } from './mazeThingOverlay.js';
import { browserDecoder, browserRasteriser } from '../artLibrary/artLibrary.js';
import {
    RECORDED_EXISTS_KEY, browserPackIo, documentContentOf, documentTilePacksOf, documentWorldSettingsOf, effectiveContentStack,
} from '../procgenPipeline/worldContent.js';
/**
 * ⛓ DEDUP M6 — the ONE pixel→tile conversion, DOM-free and unit-tested. The
 * lab page's canvas has used it since editor v3; the panel divided by the
 * INTRINSIC `TILE_PX` instead, which is a live bug under any CSS scaling.
 */
import { PLAYBACK_WALK_FAILED_EVENT } from '../procgenCore/playbackEvents.js';
import { placedItemName, worldWithOwnItems } from '../procgenCore/placedMazeItems.js';
import {
    tickHazards,
    resetHazards,
    validateMove as validateMoveAgainstHazards,
    hasAnyValidMove as hasAnyValidMoveAgainstHazards,
    isPlayerStomped,
} from '../shared/procgen/contentModules/hazardRuntime.js';

// stateManager's snapshot.inventory is a plain object { itemName: count }.
// Convert to a Map<itemName, count> of what the player currently holds.
//
// A Map, NOT a Set: `isObstacleCleared`'s local evaluator reads counts
// straight off a Map (`inventoryCount`), so a `Has(item, count: 2)` gate
// needs two copies to open. Collapsing to a Set made every count gate open
// at ONE copy on the paths that use the local evaluator — the walkTo
// planner's, which is the whole reason the two evaluators disagreed.
// Everything downstream only calls `.has` / `.size` / iterates `.keys()`,
// all of which a Map answers the same way.
function inventoryFromSnapshot(snapshot) {
    const out = new Map();
    if (!snapshot || !snapshot.inventory) return out;
    for (const [id, count] of Object.entries(snapshot.inventory)) {
        if (count > 0) out.set(id, count);
    }
    return out;
}

// Snapshot's checkedLocations is a Set in some code paths, an Array
// in others (depends on how the snapshot was constructed). Normalise
// to a Set for fast membership testing during render.
function checkedLocationsFromSnapshot(snapshot) {
    const v = snapshot?.checkedLocations;
    if (v instanceof Set) return v;
    if (Array.isArray(v)) return new Set(v);
    return new Set();
}

/**
 * ⛓ maze-panel-s3-remove-generator — the panel's retired Generator section kept
 * its params (Save Params) under this key. Nothing reads it now; the panel's
 * load removes it, as S1's load dropped `genControlsVisible`.
 */
const RETIRED_PARAMS_KEY = 'mazeRoom_params';

/** A replay that played every step and did not reach the exit (⚖ the maintainer 2026-12-22, acaf802a). */
export const REPLAY_ENDED_IN_ROOM = 'Replay stopped: all recorded steps are done, but the player is still in the room.';
/** An Instant replay in the NES view, or one that waits for the view to settle: from one look to the next. */
const INSTANT_TICK_MS = 4;
/**
 * sdc-maze-cover-input: the refusal every game-input path gives while this slot's rules are pending (the notice's
 * own wording family). Shown under the queue's icon row (`_queueRefusal`) and on the message line.
 */
export const RULES_PENDING_REFUSAL = "This room's rules are not loaded yet.";
/**
 * ⛓ nes-maze-rom S5 (⚖ the maintainer c62a4131, 2026-12-13, "View of maze, in S5"): the panel's VIEW setting.
 * 'js' (the default) is the maze's own canvas and engine; 'nes' plays the loaded world as an NES ROM
 * (`nesMaze/nesMazeView.js`) in place of the canvas. Read at each region load, so a switch takes effect at the
 * next load with no panel restart. A world the NES feature check refuses falls back to 'js' with a notice naming
 * the room and the feature (`MAZE_NES_FALLBACK_CLASS`).
 */
export const MAZE_VIEW_SETTING = 'moduleSettings.mazeRoom.view';
export const MAZE_VIEWS = Object.freeze(['js', 'nes']);
export const MAZE_NES_FALLBACK_CLASS = 'maze-room-nes-fallback';
/** ⚖ the maintainer 2026-12-24 (70f7bc50), exactly this: the world would build without the rooms changed in the maze lab. */
export const FROM_LAB_TEXT = 'This comes from your changes in the maze lab.';
/** The one-line fallback notice for a refused NES build (`NesRomRefusal`, whose `missing` names room + feature). */
export function nesFallbackNotice(refusal) {
    const from = refusal?.fromChanges ? ` ${FROM_LAB_TEXT}` : '';
    const missing = Array.isArray(refusal?.missing) ? refusal.missing : [];
    if (!missing.length) return `NES view unavailable (${refusal?.message ?? 'the ROM did not build'}); showing the JS view.${from}`;
    const first = missing[0];
    const rooms = new Set(missing.map((m) => `${m.room}/${m.feature}`)).size;
    return `NES view unavailable: room ${first.room} uses ${first.feature}`
        + `${rooms > 1 ? ` (and ${rooms - 1} more room/feature pair${rooms > 2 ? 's' : ''})` : ''}; showing the JS view.${from}`;
}
/**
 * ⛓ nes-maze-rom S6b (⚖ the maintainer 2026-12-14 f8763ea4 Q2 "Next load + notice", dba091b1 Q1): the panel's
 * "Runtime" chooser writes MAZE_VIEW_SETTING, and a change still takes effect at the NEXT region load. Meanwhile
 * one line says what will happen. `setting` = the setting's value now (however it changed: the chooser, the Settings
 * panel, a tutorial), `showing` = the view on screen ('nes' while the NES view is up, else 'js'). null when they
 * agree, while a region load is switching (`syncing`), and when the setting says nes but the last NES build was
 * refused (`fallback`: the fallback notice already says why the JS view shows).
 * ⛓ S16 (⚖ the maintainer 2026-12-20 73852f05): a switch to the JS view lets the NES console finish its step first
 * (`syncView`), so a step that crosses into another region of a level AND takes an exit switches at the exit's region,
 * and what the step opened is reported; a refused exit switches at the crossing.
 */
export const MAZE_VIEW_PENDING_CLASS = 'maze-room-view-pending';
export const MAZE_VIEW_LABELS = Object.freeze({ js: 'JS', nes: 'NES' });
export function mazeViewNotice({ setting, showing, syncing = false, fallback = false }) {
    const want = setting === 'nes' ? 'nes' : 'js';
    if (syncing || want === showing) return null;
    if (want === 'nes' && fallback) return null;
    return want === 'nes' ? 'NES view starts at the next region' : 'NES view ends at the next region';
}
// Display / view settings: the view row's toggles and the sections' folds.
const LS_VIEW_KEY = 'mazeRoom_view';
/** The Playback Bot's module id and component type: what the "Whole world: Playback Bot ▸" link opens. */
export const PLAYBACK_BOT_MODULE = 'playbackBot';
export const PLAYBACK_BOT_COMPONENT = 'playbackBotPanel';

/**
 * ⛓ maze-panel-s1-relayout — the panel's folding sections, in order, and
 * whether each is OPEN when the user has never touched it. An id missing
 * here is folded by default. The user's own choice persists in
 * `mazeRoom_view`: `collapsedSections` (folded) and `expandedSections`
 * (opened); an id in neither is at its default.
 */
export const MAZE_SECTION_DEFAULT_OPEN = Object.freeze({
    // ⛓ nes-maze-rom S6b (⚖ the maintainer 2026-12-14 dba091b1 Q2/Q3): "Runtime" in both views, folded; in the NES
    // view "NES ROM" open and "Keys" folded.
    runtime: false,
    nesRom: true,
    nesKeys: false,
    mana: true,
    actionQueue: true,
    play: false,
    edit: false,
    rules: false,
});
/** ⛓ S6b: the NES view's sections under its screen, in order (the JS view's are `_renderNow`'s). */
export const MAZE_NES_SECTIONS = Object.freeze(['nesRom', 'nesKeys', 'runtime']);
/** ⚖ open question B (S1): the maze's markers over the Seedling art. */
const SEEDLING_MARKER_ALPHA = 0.8;




/**
 * How long the walker waits, when connected, for the server to answer a check. Chosen, not measured: well over a slow
 * round trip, and short enough that a bot or a loop queue whose answer was lost says so while somebody still looks.
 */
const SERVER_ANSWER_WAIT_MS = 10000;

/** The message line while the Explore button walks. */
const EXPLORING = 'Exploring…';

/** Loops' `processingState` while its queue has a row to go on with: between two rows, and while it is paused. */
const QUEUE_GOES_ON = new Set(['running', 'pausing', 'paused']);

export class MazeRoomUI {
    static moduleApis = null;
    static setModuleApis(apis) { MazeRoomUI.moduleApis = apis; }

    constructor(container, componentState) {
        this.container = container;
        /**
         * ⛓ T2b F4 — THE PANEL THAT BECOMES VISIBLE TAKES THE KEYBOARD. A
         * `maze:loadRegion` asks for activation and then focuses the root, but
         * measured on the box the root was still HIDDEN when `focus()` ran
         * (Golden Layout shows the tab afterwards), so the focus was refused and
         * the page's focus fell to BODY when the flash iframe was hidden: the
         * maze's keys were dead until a click. `onPanelShow` (render + focus)
         * existed with nothing calling it; the container's own 'show' does now.
         */
        this.container?.on?.('show', () => this.onPanelShow());
        this.world = null;
        // Rules readout (_renderRules): computed only while a block is open.
        this._rulesReadout = null;
        this._openRulesBlocks = new Set();
        // _batchRenders: renders asked for inside one keypress, or one Instant walk or recording, fold into one.
        this._renderBatchDepth = 0;
        this._renderPending = false;
        /**
         * ⛓ T4 (finding 3) — where the current visit came in, as TWO facts.
         * `arrivedFromExitId` is the saved-queue STORE's key: the recording's
         * `arrivedFrom.exit_id` (null → 'entrance'), which
         * `loops/blockIdentity.arrivalKeyOf` mirrors. `arrivalDoorId` is the
         * exit `resolveMazeArrival` placed the player on — the hazard reset's
         * door. In a world with no reverse links they differ. Both were read
         * and never assigned before T4.
         */
        this.arrivedFromExitId = null;
        this._unknownWayIn = null; // `_arrivalKey`
        this.arrivalDoorId = null;
        /** ⛓ tile-arrival-fix: the cell this visit's arrival put the player on (the game's tile, or the exit back / the
         *  sub-region's entrance); the hazard teleport's target. */
        this.arrivalSpawn = null;
        this.state = null;
        this.message = '';

        // Inventory truth in playback mode (after a maze:loadRegion).
        // null means no playback inventory (a world set directly, as the
        // retired Generator did and a bare test panel does) and
        // the panel should fall back to state.inventory — which step()
        // continues to maintain in that mode (see mazeRoomEngine.js
        // step's inventoryOverride contract).
        this.externalInventory = null;
        // ⛓ nes-maze-rom S5: the NES view while the `view` setting is 'nes' (null = the JS view), and the
        // fallback notice when the NES build was refused.
        this._nesView = null;
        this._nesNotice = null;
        this._viewSync = null;
        // ⛓ S6b: the view setting's value now (the chooser and the pending notice read it); kept by
        // `_subscribeToViewSetting`, re-read at each syncView.
        this._viewSetting = 'js';
        this._unsubViewSetting = null;
        // Per-location pickup truth in playback mode. Tracks which
        // AP-canonical location names have been checked, so the
        // renderer can hide the item sprite for THIS tile when it's
        // checked without hiding sprites for other tiles that hold
        // the same item id. (Adventure has 12 Freeincarnate locations
        // — using inventory as a proxy for "collected" makes them all
        // disappear after the first pickup.)
        this.externalCheckedLocations = null;
        // The checks an Instant recording told and Archipelago has not answered yet. Only Instant recordings look here: a
        // whole recording, or several, can be over before the snapshot comes that says a check is taken.
        this._instantTold = new Set();
        this._inInstant = false;
        // The checks paid for in Loop mode that Archipelago has not answered yet: the next step onto one costs an ordinary step
        // (`_payStep`; ⚖ the maintainer 2026-12-25, 4cbeface), also when the connection has closed. Only the price goes by it: such a
        // check is still open, and told again.
        this._paidChecks = new Set();
        // AP-canonical region name for the currently-loaded region.
        // Set in playback mode; null with no loaded region. Used as
        // sourceRegion / regionName when publishing dispatcher events.
        this.currentRegionId = null;
        this._unsubSnapshot = null;

        // Discovery-mode UI filter. When active, undiscovered exits
        // skip their green/red fill and undiscovered locations skip
        // their item sprite. Discovery state populates on region
        // entry when fog of war is OFF (matches the text-adventure
        // substrate); when fog is ON, discoveries fire per-tile as
        // the player explores.
        this.discoveryModeActive = false;
        try {
            this.discoveryModeActive = !!getDiscoverySettings()?.enableDiscoveryMode;
        } catch {
            // Discovery module not loaded yet; default off.
        }
        this._unsubDiscoveryMode = null;
        this._unsubDiscoveryChanged = null;

        // Loop-mode tracking (Phase 3). Mirrors the textAdventure
        // substrate pattern: when loop mode is active, the loops queue
        // handles mana deduction; this panel stays passive. When loop
        // mode is inactive AND world.manaEnabled is set, the panel
        // deducts per-tile mana on each step via gameState.deductMana.
        this._isLoopModeActive = false;
        this._costDataManager = null; // lazy via centralRegistry
        this._unsubLoopMode = null;
        this._unsubLoopReset = null;
        this._lastConsumableResetCount = null;
        this._unsubManaChanged = null;

        // Region-visit recording for the savedQueueStore. Populated
        // by _startVisitRecording on region entry, mutated as actions
        // are appended to the maze queue (we record the slice of
        // _mazeQueue.actions executed during this visit) and as mana
        // changes (rolling min), and flushed by _finalizeVisitOnExit
        // when an exit is crossed. Null when no recording is active
        // (e.g. before any region has loaded).
        this._visitRecording = null;
        // Cached raw rules.json content used to derive the rules-hash
        // for the saved-queue store. Refreshed on
        // stateManager:rawJsonDataLoaded.
        this._cachedRulesData = null;
        this._cachedRulesPlayer = null;
        this._unsubRulesLoaded = null;

        // Phase 6: substrate-handled completion. Non-null while the
        // panel is walking through a loops queue action's autopath via
        // the visualizer. Signals to dispatched events that they
        // should carry fromLoop:true so gameState skips a duplicate
        // path entry (the queue already has the original).
        this._loopsDrivenAction = null;
        // The queue's entry with the way to it through the parts of the level (`mazeLevelLegs.js`); `_loopsDrivenAction` is the part of it under way.
        this._trip = null;
        // That action, once its last step is made: a move into another part of the level.
        this._lastStepOf = null;
        this._unsubLoopsBegan = null;
        this._unsubLoopsNewLoop = null;

        // Playback control bar — Phase 1.3 stub mount. Actions log to
        // the console for now; Phase 3 wires them to the visualizer.
        // The bar instance lives across renders; render() re-appends
        // its element after clearing the panel's innerHTML.
        this._playbackBar = null;

        this._tilePacks = createTilePacks({ io: () => this._currentTileArtIo(), contentRoles: substrateRegistryEntry.contentRoles ?? null });
        this._redrawTilePacks = () => { if (this._tileKindsShown()) this.render(); };
        // "Edit this room": what the press or the lab's CLOSE said last (`mazeLoadedRoomDoor`'s sentences), and the Verifier's
        // last result, which belongs to `this.world`.
        this._labText = '';
        this._verifierResult = null;

        // Playthrough visualizer — Phase 3. Owns its own clock, state
        // and step log. Publishes playback:snapshotUpdated for opt-in
        // subscribers and does NOT touch stateManager. This panel does
        // not listen to it: what is held and what is taken is AP's word
        // (`apState`), as in keyboard play. The instance lives across
        // renders; setWorld is called from _adoptLoadedRegion.
        this._visualizer = new MazeRoomVisualizer({
            eventBus,
            freshState: (world, regionId) => this._freshState(world, regionId),
            apState: () => (this.externalInventory === null ? null
                : { inventory: this.externalInventory, checked: this._currentCheckedLocations() }),
            onStateChange: () => this._onVisualizerChange(),
            onExitCross: (exit, sourceRegion) => this._onVisualizerExitCross(exit, sourceRegion),
            onLocationCheck: (locationName, itemId, regionId) =>
                this._onVisualizerLocationCheck(locationName, itemId, regionId),
            // X1: bot-mode equivalents of the keyboard path's
            // consumable_pickup / mana_pickup branches in
            // _publishPlaybackEvents. Same panel methods, so both
            // surfaces deliver grants identically.
            onConsumableGrant: (grant) => this._grantConsumableTile(grant),
            onManaGrant: (amount) => this._grantManaTile(amount),
            crossGate: (crossing) => this._crossGate()?.(crossing) ?? true,
            // a walk the loop queue drives is the queue's own: its exit is never refused
            // (but for a move that ends in this part: the exit behind its last step is the next row's)
            exitGate: () => (this._loopsDrivenAction ? this._gateAfterMove() : this._exitGate()),
            onRegionCross: (crossing) => this._onVisualizerRegionCross(crossing),
            onStep: (world, before, after, walked) => {
                this._noteWalkedStep(walked);
                this._reportOpenedObstacles(world, before, after);
                // The step onto an exit counts in the room it leaves (⚖ the maintainer 2026-12-25, c5da3003), and that room is gone when
                // the step is reported (`_onVisualizerChange`, which uncovers for every other step).
                if (this.fogEnabled && walked.exit) this._expandFogVisibility(this._computeVisibleAt(after.player_pos), walked.crossing?.targetRegion);
                const newLoop = this._payWalkedStep(world, before, after, walked);
                // As by a key: the step out of the room, or into a new loop, is no turn of the hazards. They move before the
                // step is told, because whoever hears it may plan the next walk.
                this._walkTrapped = !newLoop && !walked.exit && this._tickHazards(after.player_pos);
            },
            takeHandPlay: () => this._takeHandPlay(),
            // ⛓ S21: in the NES view the walker's steps are pressed on the ROM; also while that view is still being built
            romDrive: () => this._nesView,
            romComing: () => this._viewSync !== null,
            onRoomRead: (room, regionId) => this._takeRomRoom(room, regionId),
            drawOnce: (run) => this._batchRenders(run),
        });
        // The room as panel and walker last agreed on it (`roomKeyOf`): what the walker last reported or was given. Another
        // room here = the player's hand; another one there = the walker's news. Null: nothing agreed yet.
        this._agreedRoom = null;
        // Moving hazards: a turn by hand moved them since the walker last planned; and the walker's step under way is a trap.
        this._hazardsMovedByHand = false;
        this._walkTrapped = false;
        // OBSTACLE MEMORY: the names of the opened chests without an event (`_takeChestNames`).
        this._chestNames = new Set();
        // OBSTACLE EVENTS: an opened obstacle that has an event is collected, so it stays open on later visits.
        this._obstacleEvents = createObstacleEventCollector({
            checkLocation: (...args) => stateManagerProxySingleton.checkLocation(...args),
            getSnapshot: () => stateManagerProxySingleton.getLatestStateSnapshot?.() ?? null,
            onCollected: (name) => this._visualizer?.noteHeldEvent?.(name),
        });

        // Tile-level action queue (Cavernous-2-style). Player keydowns
        // route through this rather than calling step() directly.
        //
        // Slice Q-b: this is the SHARED `ActionQueue` (shared/actionQueue),
        // the same class jta and omsi record into — the maze-private
        // `MazeRoomQueue` is gone. Two consequences the panel owns:
        //   - the EDIT CURSOR is panel state (`_editCursor`), because the
        //     shared class refuses an insert into the done region by throwing
        //     rather than clamping. `_clampedEditIndex()` is the clamp.
        //   - `stepOne(executor)` advances even on FAILED, so STOPPING is the
        //     driver's job: `_startReplayDriver` halts at the first refused
        //     entry and names it (census gap R2).
        // See docs/json/developer/procgen/maze.md ("The action queue").
        this._mazeQueue = new ActionQueue();
        // Where a keypress inserts. null = tail (the default). Clicking
        // between icons sets it; it can never point into the done region.
        this._editCursor = null;
        // The reason the last entry was refused, shown under the icon row and
        // set by the replay driver when it stops.
        this._queueRefusal = null;

        // Replay driver state. Non-null while a saved best-queue is
        // being replayed; holds the setInterval handle so direct input
        // can cancel it cleanly.
        this._replayDriver = null;
        /** The replay Loops started, `{ onStopped }`, while it runs and the player is in its room. */
        this._loopsReplay = null;
        /** Null, or `{onStill}`: Loops is paused, and the replay stands (`_holdForLoops`). */
        this._replayHeld = null;
        /** The replay's half that plays the ROM, while the NES view has the room (`mazeRomReplay.js`). */
        this._romReplay = null;
        this._replayTickMs = 200;
        /** The item a replay took last: a step it could open waits for it (`_replayWaits`). */
        this._itemUnderWay = new ItemUnderWay();
        // The entries of the replay the LOOPS module started (a Playback block): its crossings are
        // not hand play, so they do not ask the loop-mode gate. Emptied whenever a replay stops, however it stops.
        this._loopsReplayEntries = new WeakSet();

        // Last seen visualizer turn counter — used by
        // _onVisualizerChange to detect waits (ticks that advance
        // the turn without changing player_pos). Initialized to null
        // so the first observed turn isn't mistaken for a wait.
        this._lastVisualizerTurn = null;

        // Direct-walk recording state. Populated on region entry (when
        // manaEnabled), accumulated by pickup events, consumed when the player reaches an exit or
        // checks a location via direct keyboard play. Distinct from
        // _loopsDrivenSteps which tracks the visualizer-driven walks.
        this._directWalkItems = [];
        this._directWalkLocations = [];

        // Fog of war. When enabled, only tiles in the seen-set for
        // the current region render with their full overlays —
        // everything else paints solid black. Seen = visited ∪
        // 4-coord-adjacent-to-current-position; once a tile enters
        // the set it stays. Per-region (so re-entering a previous
        // region doesn't re-fog the parts the player explored
        // earlier this session). Session-only — not persisted across
        // page reloads in v1; the toggle itself IS persisted.
        this.fogEnabled = false; // overridden by _loadFromLocalStorage
        // ⛓ SEEDLING ART (maze-seedling-art-1, ⚖ 2026-10-28): on by default for a
        // Seedling-atlas world (derived from the data, `seedlingSkinFor`); the
        // "Seedling art" checkbox turns it off. Persisted in LS_VIEW_KEY.
        this.seedlingArtEnabled = true;
        // The art + map load: null (not asked), {status:'loading'|'ready'|'failed', …}.
        this._seedlingArt = null;
        // world object → its baked room (kept while `seedlingLayerKey` is
        // unchanged); the stats the in-app row reads.
        this._seedlingLayers = new WeakMap();
        // world object → its tiles before its FIRST edit (maze-seedling-art-2):
        // the art cannot show an edited wall, so the bake paints those cells.
        this._seedlingBaseTiles = new WeakMap();
        // ⛓ CONTENT SETS R2b — the maze's tiles from the world's content stack: null (not asked), or
        // {status:'loading'|'ready'|'failed', key (the stack, joined), tileArt, keyed, failed, error}.
        this._tileArt = null;
        // The pack io the load uses: null = the browser's (`browserPackIo` + `browserDecoder`); the in-app row
        // sets a fixture (`setTileArtSourceForTests`).
        this._tileArtIo = null;
        this._tileArtContentOverride = null;
        this._seedlingLayerStats = { builds: 0, hits: 0 };
        this.seenTilesByRegion = new Map(); // regionId -> Set<posKey>
        // The same tiles for a whole level that several regions share: world -> Set<posKey> (`_seenInLevel`).
        this._seenByLevel = new WeakMap();
        // Direct-explore button state: set true while a user-initiated
        // explore is walking, false otherwise. Mutually exclusive with
        // _loopsDrivenAction so the two chains don't fight.
        this._directExploreActive = false;
        // The Playback Bot's current walkTo target, until its leg finishes or
        // sticks (`_reportBotWalk`).
        this._botWalkTarget = null;
        // Who gave the walker its last goal: 'explore' (the button), 'bot', 'queue', or null once ▶ took over (`_playByHand`).
        this._goalsFrom = null;
        // The Playback Bot's last leg `{target, world, region, over}`, until its `reset()`: ▶ and Explore may take the walker
        // meanwhile, and the Bot, which asks for a goal only once, goes on with it unless it is `over` (`_botWalk`).
        this._botLeg = null;

        // Section folds (maze-panel-s1-relayout). collapsedSections: ids the
        // user folded; expandedSections: ids the user opened. An id in
        // neither is at MAZE_SECTION_DEFAULT_OPEN. Both persisted via
        // LS_VIEW_KEY. (The old "Show generator controls" toggle,
        // genControlsVisible, is gone: folding does its job.)
        this.collapsedSections = new Set();
        this.expandedSections = new Set();

        // Guard DOM creation so the panel constructs cleanly in
        // headless test environments (vitest runs under 'node').
        // Mirrors the textAdventureSubstrateUI pattern.
        //
        // outerWrapper hosts both the panel content (rootElement) and
        // the inactive-substrate overlay. GoldenLayout receives the
        // wrapper via getRootElement(); render() continues to target
        // rootElement.
        if (typeof document !== 'undefined') {
            this.outerWrapper = document.createElement('div');
            this.outerWrapper.className = 'maze-room-outer-wrapper';
            Object.assign(this.outerWrapper.style, {
                position: 'relative',
                height: '100%',
                width: '100%',
            });

            this.rootElement = document.createElement('div');
            this.rootElement.className = 'maze-room-panel';
            this.rootElement.tabIndex = 0;
            this.rootElement.addEventListener('keydown', (e) => this._handleKeydown(e));
            // ⛓ S5: the NES view's pad needs releases too; the JS engine has no keyup.
            this.rootElement.addEventListener('keyup', (e) => { if (this._nesView) this._nesView.handleKey(e, false); });
            this.rootElement.addEventListener('blur', () => this._nesView?.releaseKeys());
            this.outerWrapper.appendChild(this.rootElement);

            this._inactiveOverlay = new SubstrateInactiveOverlay({
                onActivateSubstrate: () => this._activateCurrentSubstratePanel(),
                onActivateLoops: () => this._activateLoopsPanel(),
            });
            this.outerWrapper.appendChild(this._inactiveOverlay.root);
        } else {
            this.outerWrapper = null;
            this.rootElement = null;
            this._inactiveOverlay = null;
        }

        // Active-substrate tracking — fed by procgen:activeSubstrateChanged
        // and used to drive the inactive-substrate overlay.
        this._activeSubstrate = null;
        this._unsubActiveSubstrate = null;

        setPanelInstance(this);
        this._loadFromLocalStorage();
        this._subscribeToSnapshotUpdates();
        this._subscribeToDiscoveryEvents();
        this._subscribeToLoopMode();
        this._subscribeToLoopReset();
        this._subscribeToManaChanges();
        this._subscribeToCostDataChanges();
        this._subscribeToLoopsQueue();
        this._subscribeToLoopsNewLoop();
        this._subscribeToActiveSubstrate();
        this._subscribeToRegionChanged();
        this._subscribeToRulesData();
        this._subscribeToRulesPending();
        this._subscribeToViewSetting();

        // If a maze:loadRegion event was published before this panel
        // mounted, the index.js handler buffered the payload. Pick it
        // up here so the panel comes up showing the loaded region
        // instead of the empty "Load a world" hint.
        const pending = consumePendingLoadRegion();
        if (pending) {
            this._adoptLoadedRegion(pending, { skipRender: true });
        }

        this.render();
        if (pending) this.syncView();
    }

    _subscribeToSnapshotUpdates() {
        // Subscribe through the raw eventBus with an explicit module
        // name. Can't use this.apis.eventBus here: Golden Layout may
        // build the panel before maze/index.js's initialize() has run,
        // so the per-module wrapper isn't set up yet.
        const handler = (data) => {
            for (const name of checkedLocationsFromSnapshot(data?.snapshot)) {
                this._instantTold.delete(name);
                this._paidChecks.delete(name);
            }
            // Only the playback flow cares about the snapshot's inventory;
            // a world set without one keeps using state.inventory directly.
            if (this.externalInventory === null) return;
            this.externalInventory = inventoryFromSnapshot(data?.snapshot);
            this.externalCheckedLocations = checkedLocationsFromSnapshot(data?.snapshot);
            this._refreshWalkerEvaluator();
            this._visualizer?.onApSnapshot?.();
            this.render();
        };
        eventBus.subscribe('stateManager:snapshotUpdated', handler, 'mazeRoom');
        const onClose = () => this._visualizer?.settleAllChecks?.();
        eventBus.subscribe('connection:close', onClose, 'mazeRoom');
        const onRejected = (data) => {
            this._instantTold.delete(data?.locationName);
            this._paidChecks.delete(data?.locationName);
        };
        eventBus.subscribe('stateManager:locationCheckRejected', onRejected, 'mazeRoom');
        this._unsubSnapshot = () => {
            eventBus.unsubscribe('stateManager:snapshotUpdated', handler, 'mazeRoom');
            eventBus.unsubscribe('connection:close', onClose, 'mazeRoom');
            eventBus.unsubscribe('stateManager:locationCheckRejected', onRejected, 'mazeRoom');
        };
    }

    _subscribeToDiscoveryEvents() {
        if (!eventBus?.subscribe) return;
        const onModeChanged = (data) => {
            this.discoveryModeActive = !!data?.active;
            this.render();
        };
        const onDiscoveryChanged = () => {
            // Re-render — could be an external module marking
            // something discovered while the panel wasn't looking.
            this.render();
        };
        eventBus.subscribe('discovery:modeChanged', onModeChanged, 'mazeRoom');
        eventBus.subscribe('discovery:changed', onDiscoveryChanged, 'mazeRoom');
        this._unsubDiscoveryMode =
            () => eventBus.unsubscribe?.('discovery:modeChanged', onModeChanged, 'mazeRoom');
        this._unsubDiscoveryChanged =
            () => eventBus.unsubscribe?.('discovery:changed', onDiscoveryChanged, 'mazeRoom');
    }

    /**
     * Phase 3: track loop-mode active state so the panel knows whether
     * to deduct mana on per-tile movement. Loops queue's _processFrame
     * deducts when active; substrate stays passive to avoid double-billing.
     */
    _subscribeToLoopMode() {
        if (!eventBus?.subscribe) return;
        // Loop mode may be on already when the panel opens: the event tells only of changes.
        try { this._isLoopModeActive = getGameStateSingleton().isLoopModeActive === true; } catch { /* stays off */ }
        const handler = (data) => {
            this._isLoopModeActive = !!data?.active;
            if (!data?.active) {
                if (this._loopsReplay) this._stopReplay();
                if (this._loopsDrivenAction) this._endWalkOfTheOldLoop(); // the queue has stopped, and its walk with it
                this._visualizer?.noneFollows?.();
            }
            // Loops button visibility on the inactive overlay depends
            // on loop mode being active.
            this._updateInactiveOverlay();
        };
        eventBus.subscribe('gameState:loopModeChanged', handler, 'mazeRoom');
        this._unsubLoopMode =
            () => eventBus.unsubscribe?.('gameState:loopModeChanged', handler, 'mazeRoom');
    }

    /**
     * A new loop, however it began: collected consumable / mana tiles are there again (X1-R1), and every walk under way
     * ends (the Loops queue's, a replay, Explore, the bar's, the Playback Bot's, which plans anew). This comes BEFORE the
     * move to the start, so the room that load brings finds nothing under way and no action to answer: an answer would
     * reach the new queue. The tracking goes first, because stopping a walk that waits for Archipelago reports it. The
     * turn count starts at 0 on both sides (a load of the same room keeps the walker's), so nothing about the new room is
     * read as a wait that a loop block pays for.
     *
     * This is an EXPLICIT subscription rather than a piggyback on the
     * incidental `fromReset` user:regionMove → _adoptLoadedRegion →
     * setWorld({freshStart}) path, which is fragile in two concrete
     * ways:
     *   - fireLoopResetTeleport calls triggerLoopReset() unconditionally
     *     but SKIPS the regionMove dispatch when no start region
     *     resolves — the reset happens and tile state would survive into
     *     the next loop.
     *   - it is region-scoped, so a reset that teleports into the region
     *     you already occupy (or state held for other regions) never
     *     clears.
     *
     * Idempotent on resetCount, matching how the jta / omsi bridges
     * guard their own reset handlers against replays.
     *
     * Only collectible tiles reset. AP location checks stay checked
     * between loops (D10) — and each receiving substrate resets its own
     * inventory on its own loop; the maze never tracks or compensates
     * for that.
     */
    _subscribeToLoopReset() {
        if (!eventBus?.subscribe) return;
        const handler = (data) => {
            const count = data?.resetCount;
            if (Number.isFinite(count) && count === this._lastConsumableResetCount) return;
            this._lastConsumableResetCount = Number.isFinite(count) ? count : null;
            this._visualizer?.resetCollectedConsumables?.();
            this._instantTold.clear();
            this._paidChecks.clear();
            this._itemUnderWay.forget();
            this._lastVisualizerTurn = 0;
            this._directExploreActive = false;
            this._stopReplay();
            this._endWalkOfTheOldLoop();
        };
        eventBus.subscribe('gameState:loopReset', handler, 'mazeRoom');
        this._unsubLoopReset =
            () => eventBus.unsubscribe?.('gameState:loopReset', handler, 'mazeRoom');
    }

    /**
     * Subscribe to procgen:activeSubstrateChanged and prime from the
     * cached value (the eventBus has no replay for late subscribers).
     * Drives the inactive-substrate overlay: when the active substrate
     * is null or has a different componentType, the overlay is shown
     * and the panel's own content is hidden.
     */
    _subscribeToActiveSubstrate() {
        if (!eventBus?.subscribe) return;
        const handler = (payload) => {
            this._activeSubstrate = payload || null;
            this._updateInactiveOverlay();
        };
        eventBus.subscribe('procgen:activeSubstrateChanged', handler, 'mazeRoom');
        this._unsubActiveSubstrate =
            () => eventBus.unsubscribe?.('procgen:activeSubstrateChanged', handler, 'mazeRoom');

        // Prime from procgenPlayer's cached value so a panel mounted
        // after the substrate change event still picks up the current
        // state. Returns null when procgenPlayer hasn't loaded a
        // warehouse yet — that's the no-active-substrate case.
        const initial = centralRegistry.getPublicFunction?.('procgenPlayer', 'getActiveSubstrate')?.();
        this._activeSubstrate = initial || null;
        this._updateInactiveOverlay();
    }

    _activateCurrentSubstratePanel() {
        const target = this._activeSubstrate?.componentType;
        if (target && eventBus?.publish) {
            eventBus.publish('ui:activatePanel', { panelId: target }, 'mazeRoom');
        }
    }

    _activateLoopsPanel() {
        if (eventBus?.publish) {
            eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'mazeRoom');
        }
    }

    /**
     * "Whole world: Playback Bot ▸" — bring the Playback Bot forward, reopening
     * it if its tab is closed (⚖ the maintainer 2026-12-04, "Reopen it").
     *
     * Open tab: `ui:activatePanel` only, as before (the panel manager focuses it).
     * Closed tab or disabled module, desktop (a Golden Layout instance exists):
     * `moduleManagerApi.enableModule('playbackBot')` first — Quick Launch's call
     * (quickLaunchUI.js `activate`) — which recreates the panel in its column or
     * loads the module, then the same `ui:activatePanel` to focus it.
     * Mobile (no Golden Layout): `ui:activatePanel` only, as Quick Launch does
     * there; the mobile layout manager shows the tab it built at boot.
     *
     * The manager is reached through `window.moduleManagerApi` (the object
     * Quick Launch's `getModuleManager()` returns, set by app/initialization), so
     * this adds no import edge — and works with Quick Launch itself disabled.
     */
    async _activatePlaybackBotPanel() {
        const layout = typeof window !== 'undefined' ? window.goldenLayoutInstance : null;
        const manager = typeof window !== 'undefined' ? window.moduleManagerApi : null;
        if (layout && typeof manager?.enableModule === 'function') {
            const open = (layout.getAllContentItems?.() ?? [])
                .some((item) => item.isComponent && item.container?.componentType === PLAYBACK_BOT_COMPONENT);
            if (!open) {
                try {
                    await manager.enableModule(PLAYBACK_BOT_MODULE);
                } catch (err) {
                    console.warn('[mazeRoom] reopening the Playback Bot failed:', err);
                }
            }
        }
        if (eventBus?.publish) {
            eventBus.publish('ui:activatePanel', { panelId: PLAYBACK_BOT_COMPONENT }, 'mazeRoom');
        }
    }

    /**
     * Compute and apply overlay state from the cached active-substrate
     * and loop-mode values. Idempotent.
     */
    _updateInactiveOverlay() {
        if (!this._inactiveOverlay || !this.rootElement) return;
        const active = this._activeSubstrate;
        if (this._hasThePlayer()) {
            this._inactiveOverlay.setVisible(false);
            this.rootElement.style.display = '';
            return;
        }

        const state = active ? 'wrong-substrate' : 'no-active-substrate';
        this._inactiveOverlay.update({
            state,
            activeSubstrate: active,
            loopModeActive: !!this._isLoopModeActive,
        });
        this._inactiveOverlay.setVisible(true);
        this.rootElement.style.display = 'none';
        // Nor does the Playback Bot play on under it. A walk that leaves by its own exit has the next room coming, and is spared.
        const walker = this._visualizer;
        if (walker?.startedBy() === 'bot' && !walker.isAwaitingRegionLoad()) this.endWalkForRestart();
    }

    /** False while the panel is covered. */
    _hasThePlayer() { return this._activeSubstrate?.componentType === substrateRegistryEntry.panelComponentType; }

    /** Re-render the mana display whenever currentMana / maxMana change. */
    _subscribeToManaChanges() {
        if (!eventBus?.subscribe) return;
        const handler = () => {
            // Update the visit recording's rolling minimum mana so the
            // saved queue captures the "biggest dip" during the visit
            // (used later to compute the queue's effective cost).
            this._updateVisitMinMana();
            this.render();
        };
        eventBus.subscribe('gameState:manaChanged', handler, 'mazeRoom');
        this._unsubManaChanged =
            () => eventBus.unsubscribe?.('gameState:manaChanged', handler, 'mazeRoom');
    }

    /**
     * ⛓ CONTENT SETS GEN-2 — **A NEW DOCUMENT WITHOUT THE PANEL'S ROOM UNBINDS THAT ROOM.** In playback the panel (and
     * its playthrough visualizer) stay bound to the region `_adoptLoadedRegion` gave them until another region is
     * adopted. A document that has no sidecar for that region (a plain preset: Adventure) adopts none, so the old
     * room stayed bound, and the Playback Bot — whose controller for a non-procgen preset is the maze's whenever the
     * panel is mounted — walked the NEW world's targets on the OLD room: tiles resolved by name in it, its `reset`
     * (the visualizer's `freshStart()`) re-armed its playthrough and `instant` played it, publishing
     * `system:locationCheck` for the old room's locations into the new world. Measured: `playback-bot-tile-kinds-demo`
     * (top-down over Adventure: its rooms carry Adventure's region and location names) then `playback-bot-walk-order`
     * (plain Adventure) — Chalice Home checked behind the bot's back, its own last check never sent, and every walk
     * order STUCK. Unbinding returns the panel to its state before any region was adopted (no world, no region: what
     * walk-order meets on main), where a walk the maze cannot take falls to the bot's direct play. A document that
     * still has the region (a reload of the same world, the APWorld editor's regenerate) keeps it, and a standalone
     * world (no region) is never touched.
     */
    _unbindStaleRegion(rulesJson, player) {
        const region = this.currentRegionId ?? this._visualizer?.regionId ?? null;
        if (!region) return;
        if (rulesJson?.preset_sidecars?.[String(player ?? '1')]?.[region]) return;
        this._visualizer?.stop();
        this._visualizer?.setWorld(null, null);
        this.world = null;
        this.state = null;
        this.currentRegionId = null;
        this.arrivalDoorId = null;
        this.arrivalSpawn = null;
        this.externalInventory = null;
        this.externalCheckedLocations = null;
        this.message = '';
    }

    /**
     * Cache the raw rules.json content so the savedQueueStore can key
     * its buckets by a stable content-hash. Subscribes to
     * stateManager:rawJsonDataLoaded so the cache stays in sync when
     * a new rules file is loaded mid-session.
     */
    /**
     * sdc-waiting-screen-3: while this slot's rules are pending, the maze canvas is covered (visibility: it keeps its
     * box) under the rules-pending notice, placed over the panel (the outer wrapper is positioned); cleared, it shows
     * again. The canvas is REBUILT on every render, so `_renderNow` re-applies it to the new one: the cover follows the
     * live canvas, and a clear restores every canvas it ever covered. The inactive-substrate overlay (display on the
     * root) is a separate switch and is left alone.
     */
    _subscribeToRulesPending() {
        if (!eventBus?.subscribe) return;
        const handler = () => this._applyRulesPending();
        for (const ev of RULES_PENDING_EVENTS) eventBus.subscribe(ev, handler, 'mazeRoom');
        this._unsubRulesPending = () => {
            for (const ev of RULES_PENDING_EVENTS) eventBus.unsubscribe?.(ev, handler, 'mazeRoom');
        };
        this._applyRulesPending();
    }

    _applyRulesPending() {
        if (getSlotRulesPending()) this._haltInputDrivers();
        else this._forgetRulesPendingRefusal();
        const host = this.outerWrapper;
        if (!host) return;
        if (getSlotRulesPending()) {
            const canvas = this.rootElement?.querySelector?.('.maze-room-canvas') ?? null;
            showRulesPendingNotice(host, { cover: [canvas], overlay: true });
        } else {
            clearRulesPendingNotice(host);
        }
    }

    /**
     * sdc-maze-cover-input: while this slot's rules are pending the covered maze takes NO game input — no key, no
     * on-screen control, no bot or loops walk — so the hidden maze cannot be walked and nothing is picked up (and held
     * as a game check). Read LIVE at every entry point (the flag is module state), so a panel mounted mid-wait is
     * blocked too, and the first input after the clear works with no reload. `_executeQueueAction` is the backstop.
     */
    _inputBlockedByRulesPending() {
        return getSlotRulesPending() != null;
    }

    /**
     * The visualizer's walking commands (`play` / `step` / `instant`), shared by the panel's Playback bar and the
     * Playback Bot's controller: refused while this slot's rules are pending.
     */
    _visualizerWalk(cmd, ...args) {
        if (this._inputBlockedByRulesPending()) { this._refuseForRulesPending(); return undefined; }
        if (this._heldByLoops()) return undefined;
        return this._visualizer?.[cmd]?.(...args);
    }

    /**
     * ▶, Step and Instant of the panel's own bar. After an Explore or a leg of the Playback Bot the walker waits to be told
     * its next goal; the press makes it pick its own again. A walk under way goes on as it is.
     */
    _playByHand(cmd, ...args) {
        if (this._nesTakesTheRoom() || this._heldByLoops()) return undefined; // ⚖ the maintainer 2026-12-21 f177db48: only the Bot and the queue play the ROM
        if (!this._inputBlockedByRulesPending()) this._takeOwnGoals();
        return this._visualizerWalk(cmd, ...args);
    }

    /**
     * The same commands from the Playback Bot: its leg goes on, also when ▶ or Explore had the walker meanwhile. A Bot that
     * gives goals never has the walker pick one: between two legs it waits. One that gave none plays the room as ▶ does.
     */
    _botWalk(cmd, ...args) {
        if (!this._inputBlockedByRulesPending() && !this._loopsDrivenAction && this._goalsFrom !== 'bot') {
            const leg = this._botLeg;
            // a leg belongs to its room: the same exit or cell elsewhere is another one
            if (leg && !leg.over && leg.world === this.world && leg.region === this.currentRegionId) this._handleWalkToCommand(leg.target);
            else if (!leg) this._takeOwnGoals();
            else if (this._visualizer?.awaitGoal()) this._goalsFrom = 'bot';
        }
        return this._visualizerWalk(cmd, ...args, { by: 'bot' });
    }

    _takeOwnGoals() {
        const walker = this._visualizer;
        if (!walker || this._loopsDrivenAction || walker.isWalking()) return;
        if (this._goalsFrom !== 'explore' && this._goalsFrom !== 'bot') return;
        this._goalsFrom = null;
        walker.pickOwnGoals();
    }

    /** Stop, the panel's or the Playback Bot's: an Explore is over; any other walk only pauses. */
    _stopWalk() {
        if (this._heldByLoops()) return;
        if (this.message === EXPLORING) this.message = '';
        if (this._directExploreActive) this._endDirectExplore();
        else this._visualizer?.stop();
    }

    _endDirectExplore() {
        this._directExploreActive = false;
        this._visualizer?.endWalk();
    }

    /**
     * The NES view plays the room: ▶, Step, Instant and Explore of this panel's own bar do nothing there. Not while the view is
     * still being switched: a world the ROM cannot hold falls back to JS, and a walk goes on there; `_nesViewStands` ends one
     * begun by hand if the NES view stays.
     */
    _nesTakesTheRoom() {
        return !!this._nesView && !this._viewSync;
    }

    /** Say why an input did nothing: under the queue's icon row, and on the message line. */
    _refuseForRulesPending() {
        const changed = this._queueRefusal !== RULES_PENDING_REFUSAL || this.message !== RULES_PENDING_REFUSAL;
        this._queueRefusal = RULES_PENDING_REFUSAL;
        this.message = RULES_PENDING_REFUSAL;
        if (changed) this.render?.();
    }

    /** At the clear: the refusal text goes (only ours). Nothing resumes — the next input starts afresh. */
    _forgetRulesPendingRefusal() {
        if (this._queueRefusal === RULES_PENDING_REFUSAL) this._queueRefusal = null;
        if (this.message === RULES_PENDING_REFUSAL) this.message = '';
    }

    /**
     * At SET (and idempotently on each render while pending): stop whatever was moving the player when the wait
     * began, so a walk started a tick earlier does not go on stepping and picking up under the cover. A replay
     * driver stops; a direct Explore ends; the visualizer's clock stops; a loops-driven walk answers
     * `completed: false` (the loop queue stops at that action — it is not advanced); a Playback Bot walk is
     * reported failed, by name. Nothing auto-resumes after the clear: the rules that load may be another world's.
     */
    _haltInputDrivers() {
        // Taken first: the walker tells of its stop at once, and that must neither answer for them nor forget them.
        const [target, driven] = [this._botWalkTarget, !!this._loopsDrivenAction];
        this._botWalkTarget = null;
        if (this._botLeg) this._botLeg.over = true; // nothing of the Bot's is taken up again either
        let halted = false;
        if (this._replayDriver) {
            this._endReplayInRoom();
            halted = true;
        }
        if (driven) {
            this._clearPendingEntries();
            this._clearLoopsDrivenTracking();
            halted = true;
        }
        if (this._directExploreActive) {
            if (this.message === EXPLORING) this.message = '';
            this._endDirectExplore();
            halted = true;
        }
        const v = this._visualizer;
        if ((typeof v?.isRunning === 'function' && v.isRunning()) || v?.isWaiting?.()) {
            v.stop();
            halted = true;
        }
        if (driven) this._publishLoopsCompleted(false);
        if (target) {
            eventBus?.publish?.(PLAYBACK_WALK_FAILED_EVENT, { substrate: 'maze', target, reason: RULES_PENDING_REFUSAL }, 'mazeRoom');
            halted = true;
        }
        if (halted) {
            this._queueRefusal = RULES_PENDING_REFUSAL;
            this.message = RULES_PENDING_REFUSAL;
        }
    }

    /**
     * The NES view has come up, or loaded a room. The Bot's and the queue's walk goes on, on the ROM; one begun by hand ends
     * without a word (⚖ the maintainer 2026-12-21 f177db48): paused, it would go on in a later room once JS is back.
     */
    _nesViewStands() {
        const v = this._visualizer;
        if (this._directExploreActive) {
            if (this.message === EXPLORING) this.message = '';
            if (this._loopsDrivenAction) this._directExploreActive = false; // the walk is the queue's by now, and goes on
            else this._endDirectExplore();
        }
        if (!this._loopsDrivenAction && v?.startedBy() !== 'bot' && (v?.isRunning() || v?.isWaiting())) v.endWalk();
    }

    /** ⛓ S21: the ROM's room was not the one shown here (the player played on the pad): panel and walker have it now. */
    _takeRomRoom(room, regionId) {
        if (!this.state) return;
        Object.assign(this.state, room);
        this.currentRegionId = regionId ?? this.currentRegionId;
        this._agreedRoom = roomKeyOf(room);
    }

    _subscribeToRulesData() {
        if (!eventBus?.subscribe) return;
        const handler = (payload) => {
            this._cachedRulesData = payload?.rawJsonData ?? null;
            // ⛓ SEEDLING ART: the slot whose `region_atlas` the art reads. The
            // in-app runner publishes this event WITHOUT going through
            // stateManager's own cache (`getLastRawJsonData` would still answer
            // the boot rules), so the panel keeps its own copy.
            this._cachedRulesPlayer = playerOfRawPayload(payload);
            if (this._seedlingArt?.status !== 'loading') this._seedlingArt = null;
            this._botLeg = null;
            this._visualizer?.forgetChecks(); // another world's
            this._instantTold.clear();
            this._paidChecks.clear();
            this._itemUnderWay.forget();
            this._labText = ''; // changes from the lab went with the old world
            if (this._nesView) this._endWalkUnderWay(); // its console is closed, and only the player or a region load starts another
            this._unbindStaleRegion(payload?.rawJsonData ?? null, this._cachedRulesPlayer);
        };
        eventBus.subscribe('stateManager:rawJsonDataLoaded', handler, 'mazeRoom');
        this._unsubRulesLoaded =
            () => eventBus.unsubscribe?.('stateManager:rawJsonDataLoaded', handler, 'mazeRoom');
        // Best-effort prime: stateManagerProxy may already have rules
        // loaded by the time this panel mounts. The proxy doesn't
        // expose a raw-data getter, so we just wait for the next event;
        // recordings will skip persistence until rulesData arrives.
    }

    // -------------------- Saved-queue visit recording --------------------

    /**
     * Begin recording the current region visit. Captures arrival
     * exit + entry mana so a SavedQueue can be assembled at exit
     * time. If a prior recording is still open (e.g. the player
     * teleported out without crossing an exit, like on a loop reset),
     * it is discarded silently.
     */
    _startVisitRecording(payload) {
        const gs = (() => { try { return getGameStateSingleton?.(); } catch { return null; } })();
        const manaAtEntry = typeof gs?.getCurrentMana === 'function' ? gs.getCurrentMana() : 0;
        const arrivalExitId = payload?.arrivedFrom?.exit_id ?? 'entrance';
        this._endVisit(); // one that ended with its loop is still open
        this._visitRecording = {
            regionName: payload?.region_id ?? null,
            arrivalExitId,
            actionsAtStart: this._mazeQueue?.cursor ?? 0,
            manaAtEntry,
            manaMin: manaAtEntry,
            // Census gap R1: filled as the visit runs (both play surfaces call
            // _notePickupForVisit), where it used to be a literal [] at flush.
            itemsPickedUp: [],
            // ⛓ SLICE R-b (gaps R3/R4) — the level this visit is driven on, read
            // off the PAYLOAD: this runs BEFORE `_adoptLoadedRegion` has adopted
            // it, so `this.world` is still the previous region's.
            world: payload?.world ?? null,
            // Filled by `_noteVisitStart` once the panel HAS adopted the world —
            // at this instant `this.state` and `this.externalInventory` are both
            // still the region the player is leaving.
            startPos: null,
            startInventory: null,
            rom: [], // the steps played in the NES view (`_romRecorder`)
        };
    }

    /**
     * ⛓ SLICE R-b — **WHERE THIS VISIT BEGAN**, for `deriveRequires`: the
     * arrival cell and the inventory the player carried in.
     *
     * ⛔ A SECOND CALL SITE RATHER THAN A FIELD IN `_startVisitRecording`, and
     * the ordering is the reason: the recording opens at the TOP of
     * `_adoptLoadedRegion` (it has to — `actionsAtStart` must align with the
     * queue it just cleared), and the world, the spawn cell and the playback
     * inventory are all established further down. Reading them at the top would
     * record the region the player just LEFT.
     */
    _noteVisitStart() {
        const rec = this._visitRecording;
        if (!rec) return;
        rec.world = this.world ?? rec.world;
        rec.startPos = this.state
            ? { x: this.state.player_pos.x, y: this.state.player_pos.y }
            : null;
        rec.startInventory = new Set([...(this.externalInventory ?? this.state?.inventory ?? []), ...this._chestNames]);
        rec.startOpen = [...(this.state?.broken ?? [])];
    }

    /**
     * The visit can't be recorded whole any more, and `why` says what the player did (⚖ the maintainer 2026-12-25, 7437262a 1 A):
     * nothing of it is kept, and Loops says so at once. Nothing is lost before its first step, unless the player was `moved`.
     */
    _cutVisit(why, { moved = false } = {}) {
        const rec = this._visitRecording;
        if (!rec || !(moved || this._visitPlayed(rec))) return;
        rec.cut ??= why;
        this._tellCanRecord();
    }

    /**
     * Reset, or a Build ROM that was refused, has put the player at `this.state` (⚖ the maintainer 2026-12-25, 7437262a 2 A).
     * Where the visit began, it is recorded from here, whatever came before; anywhere else a replay would not start there, and
     * nothing of it is kept.
     */
    _visitAfterReset(why = 'you pressed Reset') {
        const rec = this._visitRecording;
        if (!rec?.startPos) return;
        const { x, y } = this.state.player_pos;
        if (this.currentRegionId !== rec.regionName || x !== rec.startPos.x || y !== rec.startPos.y) {
            this._cutVisit(why, { moved: true });
            return;
        }
        const { regionName, arrivalExitId } = rec;
        this._visitRecording = this._endedVisit = null; // replaced, not ended: nobody is told why
        this._startVisitRecording({ region_id: regionName, arrivedFrom: { exit_id: arrivalExitId }, world: rec.world });
        this._noteVisitStart();
        this._tellCanRecord({ startedOver: true });
    }

    /**
     * Has a step of this visit been played? Its steps are in one list or the other, never in both: a change of view after the
     * first one cuts the visit.
     */
    _visitPlayed(rec) { return rec.rom.length > 0 || (this._mazeQueue?.cursor ?? 0) > rec.actionsAtStart; }

    /**
     * The steps of a visit played in the NES view, as the ROM read them (`nesMazeSession`), whoever pressed: entries as this
     * panel's own queue would have them, in `rec.rom`.
     */
    _romRecorder() {
        const last = (more) => {
            const entry = this._visitRecording?.rom.at(-1);
            if (entry) entry.params = { ...(entry.params ?? {}), ...more };
        };
        return {
            noteInput: ({ input, refused, region, x, y, unknown }) => {
                const rec = this._visitRecording;
                if (!rec) return;
                if (unknown) {
                    console.error(`[mazeRoom] the NES game read ${unknown} inputs between two looks: this visit is not recorded`);
                    rec.incomplete = true;
                    return;
                }
                const [entry] = inputsToEntries([input]);
                // a refused step over the line of a level is a crossing in the list, as in `_sharedWorldCrossingFor`
                const to = refused && entry.actionType === ACTION_MOVE ? intendedTileFor({ x, y }, input) : null;
                const line = to && this.world?.sharedWorld ? sharedWorldCrossing(this.world, region, to.x, to.y) : null;
                rec.rom.push(line ? crossEntry(input, line) : entry);
                if (refused) last({ refused: true });
            },
            noteAnswer: ({ kind, sourceRegion, targetRegion, x, y }) => {
                const entry = this._visitRecording?.rom.at(-1);
                // a walk asks before its step, so the list has none that was refused, as in the JS view (`_noteWalkedStep`)
                if (kind !== 'crossing' && this._romWalks()) this._visitRecording?.rom.pop();
                else if (kind === 'refused') last({ refused: true });
                else if (kind === 'exit refused') last({ exitRefused: true });
                else if (entry) Object.assign(entry, crossEntry(entry.actionType === ACTION_WAIT ? INPUT_WAIT : entry.actionId, { boundary: `${x},${y}`, sourceRegion, targetRegion }));
            },
            opened: () => this._noteItemTaken(),
            check: (name) => {
                this._noteItemTaken();
                if (this._inInstant) this._instantTold.add(name);
                const [cell] = [...(this.world?.itemLocationNames ?? [])].find(([, n]) => n === name) ?? [];
                const id = this.world?.items?.get(cell);
                if (id) this._notePickupForVisit(placedItemName(id));
            },
            leave: (move) => {
                const exit = this._exitOfMove(move);
                this._finalizeVisitOnExit(exit?.exit_id ?? move.exitName ?? null);
            },
            startedOver: () => {
                this._itemUnderWay.forget();
                if (this._romReplay) this._romReplay.broken = REPLAY_RESET_OR_LOADED;
                this._romStartedOver(this._romResetSpot(), 'you pressed Reset');
            },
            stateLoaded: ({ moved }) => {
                this._itemUnderWay.forget();
                if (this._romReplay) this._romReplay.broken = REPLAY_RESET_OR_LOADED;
                this._cutVisit('you loaded a state', { moved });
            },
            // the ROM the view builds as it comes up is none the player asked for: the change of view has cut the visit
            rebuilt: (at) => {
                const why = 'you pressed Build ROM';
                if (this._viewSync) return;
                if (at) this._romStartedOver(at, why); else this._cutVisit(why, { moved: true });
            },
        };
    }

    /** Is the ROM's step under way a walk's? A replay presses too, and pays and asks as a key does. */
    _romWalks() { return !this._romReplay && this._nesView?.session?.drive?.pressing === true; }

    /** The console starts anew at `at`, or at the room's own entrance: the panel has the room and the player as it does. */
    _romStartedOver(at, why) {
        if (!this.world || !this.state) return;
        const region = this.currentRegionId, { x, y } = at?.region === region ? at : this.world.entrance;
        this.state = this._freshState(this.world, region);
        this._takeChestNames(region);
        this.state.player_pos = { x, y };
        this._visitAfterReset(why);
    }

    /** Every visit ends here; the one that was open, or null. */
    _endVisit() {
        const rec = this._visitRecording;
        if (rec) this._endedVisit = rec;
        this._visitRecording = null;
        return rec;
    }

    /**
     * Why the visit that has just ended was not kept, when the player did something. Loops asks while the way out is told: an
     * exit, in either view, has ended the visit by then.
     */
    _whyNotSaved() { return this._endedVisit?.cut ?? null; }

    /** Rolling-minimum update for the current visit's mana tracker. */
    _updateVisitMinMana() {
        if (!this._visitRecording) return;
        const gs = (() => { try { return getGameStateSingleton?.(); } catch { return null; } })();
        if (typeof gs?.getCurrentMana !== 'function') return;
        const cur = gs.getCurrentMana();
        if (typeof cur === 'number' && cur < this._visitRecording.manaMin) {
            this._visitRecording.manaMin = cur;
        }
    }

    /**
     * Snapshot the visit recording into a pending stash. Called from
     * _onVisualizerExitCross with the departure exit id.
     *
     * As of M2 the recorder no longer persists directly: loops is the sole
     * persister. loopState pulls this stash via the substrate registry's
     * `takeLastRecording` ONLY when a Record-mode block completes through
     * its expected exit — so a wrong exit / mana-out simply leaves the stash
     * to be overwritten by the next visit (discarded, per the M2 ruling).
     * The stash carries substrate-native fields; the persistent recording
     * tag (arrivalKey, ordinal) is stamped by loopState at persist time.
     */
    _finalizeVisitOnExit(departureExitId, { walked = false } = {}) {
        const rec = this._endVisit();
        if (!rec?.regionName || rec.cut || rec.incomplete) return;

        // The recording is the slice of the live queue this visit executed,
        // projected into the stored shape: id-less, status-less, and run-length
        // folded through the shared `loops` field (mazeQueueExecutor).
        const snap = this._mazeQueue?.snapshot() ?? { cursor: 0, entries: [] };
        const sliceStart = Math.min(rec.actionsAtStart ?? 0, snap.cursor);
        // The step onto the exit is still running here, before the cursor: it belongs to the visit. (Not closed after the
        // step instead: telling the exit clears this queue and opens the next visit, and Loops takes the recording in it.)
        // The queue's walk (`walked`) runs no entry: it ticks the entry off when the step is over, so here it is still pending.
        const at = snap.entries[snap.cursor];
        const running = at && (walked || at.status?.state === ActionState.ACTIVE) ? 1 : 0;
        const actions = this._nesView ? projectActions(rec.rom) : projectActions(snap.entries, sliceStart, snap.cursor + running);
        const locationsChecked = actions
            .filter((a) => a.actionType === ACTION_LOCATION_CHECK && a.actionId)
            .map((a) => a.actionId);

        const gs = (() => { try { return getGameStateSingleton?.(); } catch { return null; } })();
        const manaAtExit = typeof gs?.getCurrentMana === 'function' ? gs.getCurrentMana() : rec.manaMin;

        this._lastVisitRecording = {
            regionName: rec.regionName,
            substrate: MAZE_SUBSTRATE,
            // Census gap R5: the actions' own vocabulary, named on the
            // envelope. Additive — loops ignores it; an importer outside the
            // browser (the lab's walk box, S2b) refuses an unknown one by name.
            format: ACTION_QUEUE_FORMAT,
            arrivalExitId: rec.arrivalExitId,
            departureExitId: departureExitId ?? null,
            actions,
            manaAtEntry: rec.manaAtEntry,
            manaAtExit,
            manaMin: rec.manaMin,
            locationsChecked,
            itemsPickedUp: (rec.itemsPickedUp ?? []).slice(),
            // OBSTACLE MEMORY: the struck obstacles that were already open when the walk began, when there were any.
            // For the reader of a recording: a replay starts in the room as it is now, and stops where that differs.
            ...(rec.startOpen?.length ? { openAtStart: rec.startOpen.slice() } : {}),
        };

        /**
         * ⛓⛓⛓ SLICE R-b — **THE PRECONDITIONS, STAMPED BY THE SAME FUNCTION THE
         * LAB CALLS.** `worldDigest` says which level this walk was driven on
         * (a region EDITED through `layout.edits[]` does not move the
         * `rulesHash` bucket this recording is filed under — plan §20 R4) and
         * `requires` says what the walker had to be carrying. Both are OPTIONAL
         * top-level fields: `savedQueueStore.saveQueue` spreads `...queue`, so
         * they survive persistence, and loops reads neither.
         *
         * ⚠ Derived from the visit's OWN start (`_noteVisitStart`), not from
         * where the player is standing now — `deriveRequires` re-walks the
         * recorded actions, and re-walking them from the EXIT would answer a
         * question about a route nobody took.
         */
        /**
         * ⚠ ONLY WHEN THE VISIT'S START WAS RECORDED. `_noteVisitStart` runs on
         * the one path that opens a recording (`_adoptLoadedRegion`), so in the
         * app this is always true; a recording assembled without it — a harness
         * that calls `_startVisitRecording` on a hand-made world — gets the
         * envelope it always got. ⛔ The RECORDING matters more than its
         * preconditions: an enrichment that could throw on an unexpected world
         * shape would destroy the thing it was decorating.
         */
        const world = rec.world ?? this.world;
        if (world && rec.startPos) {
            const startState = openCells(createState(world), rec.startOpen ?? []);
            if (rec.startPos) startState.player_pos = { ...rec.startPos };
            for (const id of rec.startInventory ?? []) startState.inventory.add(id);
            stampRecordingPreconditions(this._lastVisitRecording, world, startState, { level: this._documentLevel(world, rec.regionName) });
        }
    }

    /**
     * Census gap R1 — remember an item this visit picked up. Called from BOTH
     * play surfaces (`_publishPlaybackEvents`' pickup branch for keyboard and
     * replay, `_onVisualizerLocationCheck` for bot / loops-delegated walks), so
     * the recording says what the walk collected regardless of who drove it.
     * Before this slice `itemsPickedUp` was written as a literal `[]`.
     */
    _notePickupForVisit(itemId) {
        if (!itemId || !this._visitRecording) return;
        const seen = this._visitRecording.itemsPickedUp;
        if (Array.isArray(seen) && !seen.includes(itemId)) seen.push(itemId);
    }

    /**
     * Pull-and-clear the last finalized visit recording (loops' sole
     * persister protocol). Returns the stashed SavedQueue-shaped payload
     * or null. Clearing on read makes a second pull for the same visit a
     * no-op, so a discarded (wrong-exit) recording is never double-counted.
     */
    _takeLastRecording() {
        const rec = this._lastVisitRecording ?? null;
        this._lastVisitRecording = null;
        return rec;
    }

    /**
     * Re-render when cost data flips on/off so the mana readout
     * appears as soon as the loops module finishes loading
     * loop_costs (otherwise the first render captures isLoaded=false
     * and the readout never shows).
     */
    _subscribeToCostDataChanges() {
        if (!eventBus?.subscribe) return;
        const handler = () => {
            this._costDataManager = null; // invalidate lazy cache
            this.render();
        };
        eventBus.subscribe('costDataManager:loaded', handler, 'mazeRoom');
        eventBus.subscribe('costDataManager:cleared', handler, 'mazeRoom');
        this._unsubCostData = () => {
            eventBus.unsubscribe?.('costDataManager:loaded', handler, 'mazeRoom');
            eventBus.unsubscribe?.('costDataManager:cleared', handler, 'mazeRoom');
        };
    }

    // -------------------- Phase 6: substrate-handled completion --------------------

    /**
     * Receive the loops queue's substrateActionBegan event: when this
     * panel's region matches the action's sourceRegion, plan an
     * autopath and drive the visualizer. The walk completes via the
     * existing onExitCross / onLocationCheck callbacks (which will
     * publish loops:substrateActionCompleted when _loopsDrivenAction is
     * set). Unsupported / unresolvable actions immediately fail back
     * to loops with completed:false so the queue can stop.
     */
    _subscribeToLoopsQueue() {
        if (!eventBus?.subscribe) return;
        const handler = (data) => this._onLoopsSubstrateActionBegan(data);
        eventBus.subscribe('loops:substrateActionBegan', handler, 'mazeRoom');
        this._unsubLoopsBegan = () =>
            eventBus.unsubscribe?.('loops:substrateActionBegan', handler, 'mazeRoom');
    }

    /**
     * New rules: Loops starts over with no `gameState:loopReset`, and the walk its queue was driving here is over. At the
     * `loopState:loopReset` of a new loop nothing is driven here: `_subscribeToLoopReset` has already ended it.
     */
    _subscribeToLoopsNewLoop() {
        if (!eventBus?.subscribe) return;
        const handler = () => {
            if (this._loopsDrivenAction) this._endWalkOfTheOldLoop();
        };
        eventBus.subscribe('loopState:loopReset', handler, 'mazeRoom');
        // However the queue ends (its last row is done, or the next one can't be): the walk that ended waits for no row any more.
        const onState = (d) => { if (d?.processingState && !QUEUE_GOES_ON.has(d.processingState)) this._visualizer?.noneFollows?.(); };
        eventBus.subscribe('loopState:pauseStateChanged', onState, 'mazeRoom');
        this._unsubLoopsNewLoop = () => {
            eventBus.unsubscribe?.('loopState:loopReset', handler, 'mazeRoom');
            eventBus.unsubscribe?.('loopState:pauseStateChanged', onState, 'mazeRoom');
        };
    }

    /** Whatever walked here belongs to the loop before: it ends, and nobody is answered. */
    _endWalkOfTheOldLoop() {
        this._walkTrapped = false;
        this._trip = null;
        this._clearLoopsDrivenTracking();
        this._visualizer?.endWalk?.();
        this._clearPendingEntries();
        this.render();
    }

    /** How many new loops there have been: a step compares it around whatever can start one. */
    _loopCount() {
        try { return getGameStateSingleton().loopResetCount ?? 0; } catch { return 0; } // no gameState: nothing starts one
    }

    _onLoopsSubstrateActionBegan(data) {
        const action = data?.action;
        if (!action || !this.world || !this.currentRegionId) return;
        // Only the panel currently showing the action's region handles
        // it. Other instances ignore.
        if (action.sourceRegion !== this.currentRegionId && !this._inThisWorld(action.sourceRegion)) return;
        // sdc-maze-cover-input: no walk under the cover. `completed: false` stops the loop queue AT this action (not
        // advanced; loopState._handleSubstrateActionCompleted), the same answer as an unresolvable target below.
        if (this._inputBlockedByRulesPending()) {
            this._refuseForRulesPending();
            this._publishLoopsCompleted(false);
            return;
        }
        this._visualizer?.lookAtRom?.();
        const refused = action.type === 'regionMove' ? this._refusedExit(action) : null;
        if (refused) { this._publishNoWay(action, refused); return; } // before any step towards its part
        this._trip = levelTrip(action, data.next ?? null, {
            inLevel: (region) => this._inThisWorld(region),
            partsTo: (from, to, openOnly) => this._partsOnTheWay(from, to, openOnly),
            oneWalk: (entry) => this._hasOneWalkFor(entry),
        });
        this._walkOfTrip();
    }

    /** The parts of this level to walk through (`mazeLevelLegs.js`), by the rules as they are now. */
    _partsOnTheWay(from, to, openOnly) {
        return partsOnTheWay(from, to, this._levelByTheRules(), openOnly);
    }

    /** The level as `partsOnTheWay` takes it; null for a room of one part. */
    _levelByTheRules() {
        const parts = this.world.sharedWorld?.regions;
        if (!parts) return null;
        const regions = stateManagerProxySingleton.getStaticData?.()?.regions, holds = this._currentRuleEvaluator();
        return { parts, exitsOf: (part) => exitsByTheRules(regions, part), holds: (rule) => holds?.(rule) === true };
    }

    /** Is there one walk from here to the check, or to the exit it names, of `entry`? Undefined: too long to tell, or it steps on a
     *  check nobody asked for, which would be paid (`stepsOnAnother`; the price asks the same). The walk is kept, so the room is searched once. */
    _hasOneWalkFor(entry) {
        const exit = entry.type === 'regionMove', cell = exit ? namedExit(this.world, entry) : cellOfPlace(entry.locationName, this.world), at = this.state?.player_pos;
        if (!cell || !this._visualizer || (cell.x === at?.x && cell.y === at?.y)) return undefined;
        this._readyWalker();
        const inputs = this._visualizer.askWay(cell, exit ? NAMED_EXIT_PRICE_STATES : undefined);
        if (inputs && this._visualizer.stepsOnAnother(inputs, cell, this._currentCheckedLocations())) return undefined;
        this._trip.way = inputs === undefined ? null : { x: cell.x, y: cell.y, inputs };
        return inputs === undefined ? undefined : inputs !== null;
    }

    /**
     * A part of the way to the queue's entry is walked: on to the next. What it did (a lock opened) is answered first, as between two
     * entries of the queue; meanwhile the walk is still the queue's, for the keys, a pause and whoever ends it.
     */
    async _goOnWithTrip(trip) {
        trip.leg = false;
        trip.between = true;
        this._loopsDrivenAction = trip.entry;
        try { await stateManagerProxySingleton.pingWorker('mazeRoom:part'); } catch { /* no answer: the snapshot decides */ }
        trip.answered = true;
        this._nextOfTrip(trip);
    }

    /** The next part of the way, unless Loops is paused (then Resume calls again) or the walk is over. */
    _nextOfTrip(trip) {
        if (!trip?.between || !trip.answered || this._trip !== trip || this._loopsDrivenAction !== trip.entry || !this.world || this._heldByLoops()) return;
        Object.assign(trip, { between: false, answered: false });
        this._clearLoopsDrivenTracking();
        this._takeSnapshot();
        const { type, locationName } = trip.entry;
        if (type === 'locationCheck' && this._currentCheckedLocations()?.has?.(locationName)) this._publishLoopsCompleted(true); // done on the way
        else this._walkOfTrip();
    }

    /** Walk the queue's entry, or the next part of the way to it. */
    _walkOfTrip() {
        this._trip.way = null;
        const { action, next, leg } = this._trip.next(this.currentRegionId);
        this._trip.leg = leg;
        const target = this._resolveLoopsActionTarget(action, next), { way } = this._trip;
        const planned = target?.inputs ?? null; // the search for the place found the way there too
        if (way && target && !leg && target.x === way.x && target.y === way.y) target.inputs = way.inputs ?? [];
        if (!target) {
            // Unknown action type or unresolvable target — bail out so
            // the queue isn't parked indefinitely.
            if (leg) this._publishNoWay(this._trip.entry, 'none'); else this._publishNoWay(action, this._refusedExit(action));
            return;
        }
        // Phase 6h: explore-with-no-frontier (or fog off). Counts as a
        // successful completion per the design: clearing all reachable
        // fog is "explore done," even when no movement happened.
        if (target.alreadyComplete) {
            this._publishLoopsCompleted(true);
            return;
        }

        // Mark walk as queue-driven so dispatched events carry
        // fromLoop:true.
        this._loopsDrivenAction = action;
        this._blockStart = { asked: false }; // this start of the block: an answer still on its way belongs to one
        // Loops-driven walk tracking. The step buffer is still used
        // for cost accumulation and side-effect tracking during the
        // walk; the saved-queue recording lives separately on
        // _visitRecording and persists on region exit.
        const startPos = this.state?.player_pos ?? { x: 0, y: 0 };
        this._loopsDrivenSteps = [{ x: startPos.x, y: startPos.y }];
        this._loopsDrivenArrivedFrom = this.arrivedFromExitId;
        this._loopsDrivenItems = [];
        this._loopsDrivenLocations = [];

        // Already at the target tile? Fire the completion synchronously
        // by simulating what walkToTile would do at the destination.
        // For exits this means firing onExitCross (the visualizer
        // handles the in-place exit case); for locations the panel
        // should have already triggered the check on prior arrival,
        // so just declare complete.
        const visualizer = this._visualizer;
        if (!visualizer) {
            this._publishLoopsCompleted(false);
            this._loopsDrivenAction = null;
            return;
        }
        // ⛓ cloudberry P4c: the visualizer plans with its OWN item set, which only
        // in-region pickups fill. Seed it from the latest snapshot, as walkTo does
        // (below), or a gate on an item received ELSEWHERE — a Cloudberry level's
        // Clouds gating this maze's exit — reads as locked, the plan is `stuck`,
        // and the queue stops with completed:false (a silent loop-mode stall).
        const snap = stateManagerProxySingleton.getLatestStateSnapshot?.();
        if (snap) {
            this.externalInventory = inventoryFromSnapshot(snap);
            this.externalCheckedLocations = checkedLocationsFromSnapshot(snap);
            visualizer.setInventory?.(this.externalInventory);
        }
        // The step of the row before has reached this exit already: it is taken now, with no step more.
        if (action.type === 'regionMove' && visualizer.takeLeftExit?.(target)) return;
        // Populate the maze queue with the planned action sequence
        // so the user sees the substrate's expansion of this loops
        // action. The queue mirrors the walk: as the visualizer
        // ticks, _onVisualizerChange marks each move done; the
        // trailing locationCheck verb (for location targets) drains
        // on completion. Queue stays read-only while loops drives.
        if (this._plansByStates() && !target.inputs && !(startPos.x === target.x && startPos.y === target.y)) {
            const way = visualizer.wayFor?.(target); // searched once, for the walk and for the rows below
            if (way !== undefined) target.inputs = way ?? [];
        }
        this._populateLoopsDrivenQueue(action, startPos, target);
        this._goalsFrom = 'queue';
        visualizer.walkToTile({ x: target.x, y: target.y, name: target.name ?? null, again: target.again, ...(leg || action.actionName === 'explore' ? { inputs: planned } : null) });
        // walkToTile only plans the path; the caller is responsible
        // for starting the clock so _tick actually fires. Without
        // this, queue-driven walks just sit there with a plan and the
        // queue parks indefinitely. play() is idempotent when already
        // running. (Already on the check's cell: the action is done.)
        if (this._loopsDrivenAction) this._ensureVisualizerPlaying();
    }

    /**
     * Compute the autopather's path from the player's current tile to
     * `target` and load the corresponding verbs into the maze queue
     * (move N/S/E/W per step, plus a trailing locationCheck verb for
     * location targets). The visualizer's own pathfinder runs
     * independently; both BFS the same world so they agree on the
     * route in normal cases. If our path computation fails we leave
     * the queue empty rather than guess — the walk still runs, just
     * without queue visualization.
     */
    _populateLoopsDrivenQueue(action, startPos, target) {
        if (!this._mazeQueue) return;
        // Clear any in-flight pending — loops-driven walks own the
        // queue while they run. (_clearPendingEntries preserves done history
        // from prior loops actions in the same region.)
        this._clearPendingEntries();
        // findPath requires world.tiles + width/height to BFS through.
        // Test fixtures often stub world without these, in which case
        // we skip queue population and let the visualizer drive
        // without a queue mirror.
        if (!this.world?.tiles
            || typeof this.world.width !== 'number'
            || typeof this.world.height !== 'number') {
            if (action.type === 'locationCheck' && action.locationName) {
                this._mazeQueue.add(locationCheckEntry(action.locationName));
            }
            return;
        }
        // Out through the exit the player stands on: one step off it and one back on, as the walker plans it.
        if (action.type === 'regionMove' && startPos.x === target.x && startPos.y === target.y) {
            this._appendEntries(inputsToEntries(planOffAndOn(this.world, this.state, {
                inventory: this.externalInventory ?? undefined,
                clearanceOpts: this._planningClearanceOpts(),
                checked: this._currentCheckedLocations(),
                region: this.currentRegionId,
            })));
            return;
        }
        // ⛓ ITEM ACTIONS (⚖ "Plan strikes"): the visualizer plans an
        // item-action world over engine states, so the queue mirror is that
        // plan (`target.inputs`), turn and use entries included; without one
        // (the ROM is under way) the SAME planner, from the panel's own state.
        if (this._plansByStates()) {
            const planned = target.inputs ? target : this._statePlanner({ led: true })({ kind: 'tile', x: target.x, y: target.y });
            if (planned) this._appendEntries(inputsToEntries(planned.inputs));
            if (action.type === 'locationCheck' && action.locationName) {
                this._mazeQueue.add(locationCheckEntry(action.locationName));
            }
            return;
        }
        let path = null;
        try {
            path = findPath(
                withShutSides(this.world, this._chestNames),
                { x: startPos.x, y: startPos.y },
                { kind: 'tile', x: target.x, y: target.y },
                {
                    // Hazard-aware planning when the region has them;
                    // routes around hazards via time-expanded BFS.
                    // Null/empty falls back to the plain (faster) BFS.
                    hazards: this.world?.hazards,
                    // Loops-delegated walks tolerate waits in the
                    // plan — INPUT_WAIT is an engine input (S2a), so the
                    // visualizer's tick loop steps it like any other and
                    // _onVisualizerChange mirrors waits into the
                    // queue + ticks hazards.
                    allowWait: true,
                },
            );
        } catch {
            path = null;
        }
        if (!path || !Array.isArray(path.steps) || path.steps.length < 2) {
            // Zero-step walk (already at target). Just add the
            // terminal verb for location targets so the queue
            // reflects what's about to happen.
            if (action.type === 'locationCheck' && action.locationName) {
                this._mazeQueue.add(locationCheckEntry(action.locationName));
            }
            return;
        }
        this._appendEntries(stepsToActions(path.steps));
        if (action.type === 'locationCheck' && action.locationName) {
            this._mazeQueue.add(locationCheckEntry(action.locationName));
        }
    }

    /**
     * Drop the PENDING entries, keeping the done region (the visit recorder
     * slices it on exit). `ActionQueue.clear()` would take the history with it,
     * so this removes from the tail down to the cursor. An entry that is running stands at the cursor: `keepRunning`
     * keeps it, for a trap in the middle of a step the visit has made.
     */
    _clearPendingEntries({ keepRunning = false } = {}) {
        const q = this._mazeQueue;
        if (!q) return 0;
        let dropped = 0;
        const from = q.cursor + (keepRunning && this._runningEntry() ? 1 : 0);
        for (let i = q.length - 1; i >= from; i--) {
            if (q.removeAt(i)) dropped++;
        }
        this._editCursor = null;
        return dropped;
    }

    /** The queue's own entry that is running right now, or null. (The rows of a Loops walk are ticked off, not run.) */
    _runningEntry() {
        const entry = this._mazeQueue?.currentEntry?.() ?? null;
        return entry && this._mazeQueue.getStatus(entry.entryId)?.state === ActionState.ACTIVE ? entry : null;
    }

    /**
     * Make sure the visualizer's tick clock is running so a freshly
     * planned walkToTile actually executes. Idempotent — checks
     * isRunning() first to avoid restarting an already-ticking clock
     * (which can cause double-tick races).
     */
    _ensureVisualizerPlaying() {
        const v = this._visualizer;
        if (!v || v.isHeld?.()) return;
        if (typeof v.isRunning === 'function' && v.isRunning()) return;
        v.play?.();
    }

    _clearLoopsDrivenTracking() {
        this._loopsDrivenAction = null;
        this._lastStepOf = null;
        this._blockStart = null;
        this._loopsDrivenSteps = null;
        this._loopsDrivenArrivedFrom = null;
        this._loopsDrivenItems = null;
        this._loopsDrivenLocations = null;
        this._visualizer?.unhold?.();
        this._greyPlaybackReset(); // not every caller draws the panel
    }

    /**
     * Resolve a queue action to a tile target on this region's world.
     * regionMove into another part of the level → where the walk to `next`, the queue's next entry, steps into it, when that is a
     *   check there; else the part's nearest cell.
     * regionMove → the exit that the action names (`namedExit`); null where the room has none of that name, or one that is shut in
     *   (`_refusedExit`). One that names none: the exit tile whose targetRegion matches. When multiple exits match, prefer the one
     *   with the lowest saved best-path cost; if no saved data, prefer the closest BFS distance.
     * locationCheck → location tile via reverse lookup, or the obstacle whose event it is (`cellOfObstacleEvent`).
     * customAction('explore') → closest unseen walkable tile via the
     *   autopather (Phase 6h). Returns { alreadyComplete: true } when
     *   fog is off, the seen-set is empty, or no reachable un-seen
     *   tile remains under the current inventory — caller treats that
     *   as "the reachable region is fully explored" and completes the
     *   action successfully.
     */
    _resolveLoopsActionTarget(action, next = null) {
        if (!this.world) return null;
        if (action.type === 'regionMove' && this._inThisWorld(action.destinationRegion)) {
            if (this.currentRegionId === action.destinationRegion) return { alreadyComplete: true };
            return this._cellTowards(action.destinationRegion, next) ?? this._cellInto(action.destinationRegion);
        }
        if (action.type === 'regionMove') {
            const candidates = exitsTo(this.world, action.destinationRegion);
            if (candidates.length === 0 || this._refusedExit(action)) return null;
            const named = namedExit(this.world, action);
            if (named) return { x: named.x, y: named.y, name: named.exitName ?? null };
            const exit = candidates.length === 1
                ? candidates[0]
                : this._pickBestExit(candidates);
            return { x: exit.x, y: exit.y, name: exit.exitName ?? null };
        }
        if (action.type === 'locationCheck') {
            const cell = cellOfPlace(action.locationName, this.world);
            return cell && { ...cell, name: action.locationName };
        }
        if (action.type === 'customAction' && action.actionName === 'explore') {
            return this._resolveButtonExploreTarget();
        }
        return null;
    }

    /**
     * Phase 6h: explore action target resolver. Returns the next
     * walkToTile target — the closest walkable un-seen tile reachable
     * under the current inventory — or { alreadyComplete: true } when
     * no un-seen tile remains (or fog is off entirely; in that case
     * the region was auto-discovered on entry, so "explore" is a
     * no-op). The path's last step lands on the un-seen tile, which
     * becomes seen on arrival via _onVisualizerChange's per-step fog
     * expansion — that primes the next chain leg.
     */
    /** ⛓ ITEM ACTIONS, PULLS, BLOCKS, BUTTONS: plan over engine states on this world (`plansByStates`)? */
    _plansByStates() {
        return plansByStates(this.world) && !!this.state;
    }

    /** That planner, from where the panel's player stands. */
    _statePlanner(opts = {}) {
        return stateWalkPlanner(this.world, this.state, { ...opts, ...this._stateOpts() });
    }

    /** What a plan over states is made with. */
    _stateOpts() {
        return {
            inventory: this.externalInventory ?? undefined,
            obstacleLib: this.world.obstacleLib,
            clearanceOpts: this._planningClearanceOpts(),
            excludeOtherExits: true,
        };
    }

    _resolveExploreTarget(seenTiles = this.seenTilesByRegion.get(this._seenSetKey())) {
        if (!this.fogEnabled) return { alreadyComplete: true };
        if (!seenTiles || seenTiles.size === 0) {
            // No fog state yet — the panel hasn't initialized the
            // seen-set for this region (shouldn't happen in normal
            // flow, _adoptLoadedRegion seeds it). Treat as complete
            // rather than parking the queue.
            return { alreadyComplete: true };
        }
        return this._nearestTileNotIn(seenTiles);
    }

    /** Is `region` a part of the level this panel shows? */
    _inThisWorld(region) { return this.world?.sharedWorld?.regions?.includes(region) === true; }

    /** The nearest cell the player can walk to that `seenTiles` has not, with the walk there (`inputs`) where the search was over states; or `alreadyComplete`. `led`: by the search that looks towards those cells first. */
    _nearestTileNotIn(seenTiles, { led = false } = {}) {
        const fromPos = this.state?.player_pos;
        if (!fromPos) return { alreadyComplete: true };
        if (this._plansByStates()) {
            // ⛓ ITEM ACTIONS: a frontier past an unbroken rock is reachable by a strike.
            const planned = this._statePlanner({ seenTiles, led })({ kind: 'closestUnexplored' });
            if (!planned || planned.length === 0) return { alreadyComplete: true };
            return { x: planned.end.x, y: planned.end.y, name: null, inputs: planned.inputs };
        }
        const result = findPath(
            this.world,
            fromPos,
            { kind: 'closestUnexplored' },
            {
                seenTiles,
                inventory: this.externalInventory,
                obstacleLib: this.world?.obstacleLib,
                clearanceOpts: this._planningClearanceOpts(),
                excludeOtherExits: true,
                hazards: this.world?.hazards,
                allowWait: true,
            },
        );
        if (!result || !Array.isArray(result.steps) || result.steps.length === 0) {
            // No reachable frontier under current inventory — explore
            // has nothing more to do. Per design, count as complete.
            return { alreadyComplete: true };
        }
        const last = result.steps[result.steps.length - 1];
        return { x: last.x, y: last.y, name: null };
    }

    /**
     * The next goal of an Explore, the button's and the Loops queue's (⚖ the maintainer 2026-12-22, both): the nearest tile
     * nobody has seen in the whole level, never an exit, so it stays in the room. When none is left, the nearest tile beside
     * an exit not seen yet, which shows it.
     */
    _resolveButtonExploreTarget() {
        const seen = this._seenInLevel();
        if (!seen) return { alreadyComplete: true };
        if (this.fogEnabled && this._plansByStates() && this.state?.player_pos) {
            const { inventory, clearanceOpts } = this._stateOpts();
            const next = exploreNext({ world: this.world, state: this.state, seen, opts: { inventory, clearanceOpts } });
            return !next || next.gaveUp ? { alreadyComplete: true, ...next } : next; // too long to tell ends it, as ever; `gaveUp` keeps the two apart
        }
        const exits = [...this.world.exits.values()];
        const isExitTile = new Set(exits.map((e) => posKey(e.x, e.y)));
        const next = this._resolveExploreTarget({ has: (k) => seen.has(k) || isExitTile.has(k) });
        if (!next.alreadyComplete) return next;
        const beside = new Set(exits.filter((e) => !seen.has(posKey(e.x, e.y)))
            .flatMap((e) => [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([dx, dy]) => posKey(e.x + dx, e.y + dy)))
            .filter((k) => !isExitTile.has(k)));
        return beside.size ? this._resolveExploreTarget({ has: (k) => !beside.has(k) }) : next;
    }

    /**
     * Phase 6f: pick the cheapest exit among candidates that all lead
     * to the same destination region. Prefer the lowest-cost saved
     * best path (recorded by previous successful walks); fall back to
     * the shortest BFS distance from current position. Final fallback
     * is the first candidate so the caller never gets null.
     */
    _pickBestExit(candidates) {
        const arrivedFrom = this._arrivalKey();

        // 1. Saved-queue winner: pick the exit with the lowest mana
        //    cost (entry - min) across all saved queues that left
        //    through it. Skips when rules data isn't cached yet.
        if (this._cachedRulesData && this.currentRegionId) {
            const rulesHash = hashRulesData(this._cachedRulesData);
            if (rulesHash) {
                const saved = cheapestSavedExit(candidates, getSavedQueues(rulesHash, this._blockName(), 'maze'), arrivedFrom);
                if (saved) return saved;
            }
        }

        // 2. Closest by BFS distance from current player position.
        const fromPos = this.state?.player_pos;
        if (fromPos) {
            const nearest = nearestExit(this._plansByStates()
                ? waysToExits(this.world, this.state, candidates, { ...this._stateOpts(), cap: EXIT_WALK_STATES })
                : candidates.map((exit) => ({ exit, way: findPath(
                    this.world, fromPos,
                    { kind: 'tile', x: exit.x, y: exit.y },
                    {
                        inventory: this.externalInventory,
                        obstacleLib: this.world?.obstacleLib,
                        clearanceOpts: this._planningClearanceOpts(),
                        excludeOtherExits: true,
                        hazards: this.world?.hazards,
                    },
                ) })));
            if (nearest) return nearest.exit;
        }

        // 3. Defensive fallback.
        return candidates[0];
    }

    /**
     * `reason` (with `completed` false): why the walk could not go on. Trying again can't help then. `ended` (without a
     * reason): the walk did not fail, it was ended (its room loaded again, by the player's "Edit in Maze Lab" or a new
     * world), so the Loops line does not say that the Bot could not finish it. `manaOut`: it took the last mana, and the new
     * loop begins right after this answer; the Loops line then says that instead. `noWay`: `_publishNoWay`'s.
     */
    _publishLoopsCompleted(completed, reason = null, { ended = false, manaOut = false, noWay = null } = {}) {
        const bus = eventBus;
        const trip = this._trip;
        if (trip?.leg && completed) { this._goOnWithTrip(trip); return; }
        this._trip = null;
        if (!bus?.publish) return;
        const why = reason ? { reason, retry: false } : { ...(ended ? { ended: true } : {}), ...(manaOut ? { manaOut: true } : {}) };
        bus.publish('loops:substrateActionCompleted', { completed, ...why, ...(noWay ? { noWay } : {}) }, 'mazeRoom');
    }

    /**
     * Why the NES game could not play the walk, when that is why the walker is stuck, else null. The walker's own words without
     * their end, which is about the Bot's Play; Loops and the Bot put theirs around it (⚖ the maintainer 2026-12-24 07fa3add).
     */
    _consoleFailure() {
        const v = this._visualizer;
        if (!v?._romWalk?.noAnswer) return null;
        return v.getState().log.findLast((e) => e.reason === 'noAnswer')?.description.replace(/, then Play again\.$/, '') ?? null;
    }

    /**
     * Does this room charge for a step now? The one place that says so.
     *   - A walk of the Loops queue (a Bot block): yes. The queue's own _processFrame is parked, so nothing is paid twice.
     *   - A recording that a Playback block replays: yes, each step as when it was made (⚖ the maintainer 2026-12-23,
     *     e4774c5f-dcdb-4c6c-a5d6-64a007179d10). `livePlayRegion()` names no region then, so it is asked before.
     *   - Loop mode on: in the block the player plays (Manual or Record).
     *   - Loop mode off: yes, by hand. (A walker's steps are free there: `_payWalkedStep`.)
     *   - A world without mana: never; Loops charges its queue entries itself.
     *   - A world whose steps cost mana in Loop mode only: as above while Loop mode is on, else never (`_roomCostsMana`).
     */
    _shouldDeductMazeMana() {
        if (!this._roomCostsMana()) return false;
        if (this._loopsDrivenAction || this._loopsReplay) return true;
        // `_roomCostsMana` has asked the game state about a world without `manaEnabled`
        if (this._isLoopModeActive || !this.world.manaEnabled) {
            // M3b rule 2 (session 66b): parked Manual/Record live play
            // drains, and the maze — a fine-grained substrate — owns its
            // live-play economy natively (per-tile, the same charging its
            // delegated walks use), so live play and playback share one
            // economy. Loops charges nothing for fine-grained substrates.
            // Outside a parked live-play block, loop-mode hand play stays
            // free — the strict action gate blocks its coarse effects
            // anyway.
            try {
                const livePlayRegion = centralRegistry.getPublicFunction?.('loops', 'livePlayRegion')?.();
                // by block: a step over a line is made between two parts of one
                return livePlayRegion != null && this._blockName(livePlayRegion) === this._blockName();
            } catch {
                return false;
            }
        }
        return true;
    }

    /** Do this room's steps cost mana now, in some kind of play? */
    _roomCostsMana() { return roomCostsMana(this.world); }

    _getCostDataManager() {
        if (this._costDataManager) return this._costDataManager;
        try {
            const fn = centralRegistry.getPublicFunction?.('loops', 'getCostDataManager');
            this._costDataManager = fn?.() ?? null;
        } catch {
            this._costDataManager = null;
        }
        return this._costDataManager;
    }

    /**
     * Pay one step or turn of this room (`mazeStepCharge.js`), if the room charges now. Both sides pay here: the panel's own
     * steps before they are told, the walker's in its `onStep`. In Loop mode a check is paid once: until it is answered, the next
     * step onto it costs an ordinary step.
     * @returns {boolean} whether a new loop began: the rest of the step is not told
     */
    _payStep({ world = this.world, region = this.currentRegionId, check = null } = {}) {
        if (!this._shouldDeductMazeMana()) return false;
        const once = check !== null && this._loopModeOn();
        const price = once && this._paidChecks.has(check) ? null : check;
        const { newLoop } = chargeStep({ world, region, check: price, endLoop: () => this._fireLoopReset() });
        if (once && !newLoop) this._paidChecks.add(check);
        return newLoop;
    }

    /**
     * A step the walker made is paid as by a key: before the check, the crossing or the exit is told, and in the part it
     * arrives in. With Loop mode off a walker's steps are free.
     * @returns {boolean} as `_payStep`
     */
    _payWalkedStep(world, before, after, { crossing, check }) {
        const fromLoop = this._loopsDrivenAction != null;
        if (!fromLoop && !this._loopModeOn()) return false;
        const checked = this._currentCheckedLocations();
        const region = crossing?.targetRegion ?? this.currentRegionId;
        const open = check && !checked.has(check) ? check : null;
        const newLoop = this._payStep({ world, region, check: open });
        if (newLoop && open) {
            this._tellPaidCheck({ world, regionId: region, oldPos: before.player_pos, newPos: after.player_pos, checked, fromLoop });
        }
        return newLoop;
    }

    /**
     * A step the ROM made (`nesMazeSession`, `payStep`), paid as a key's or, while a walk presses, as a walker's: with Loop mode
     * off that one is free. The ROM tells the check itself, also when a new loop began. Free or not, it uncovers what the player
     * sees from there, in the room it was made in (⚖ the maintainer 2026-12-25, c5da3003): an exit's move is not told yet.
     * @returns {{ newLoop: boolean, fromLoop: boolean, lost: boolean }} `fromLoop`: the Loops queue walks; `lost`: the check is not
     *   given, where a key's step in the JS view loses it too (`_tellPaidCheck`; ⚖ the maintainer 2026-12-24 92923d60)
     */
    _payRomStep({ region, x, y, moved }) {
        if (this.fogEnabled) this._expandFogVisibility(this._computeVisibleAt({ x, y }), region);
        const fromLoop = this._loopsDrivenAction != null;
        const walked = this._romWalks();
        if (this.externalInventory === null || (walked && !fromLoop && !this._loopModeOn())) return { newLoop: false, fromLoop, lost: false };
        const check = moved ? this._openCheckAt({ x, y }) : null;
        this._ownNewLoop = false;
        const newLoop = this._payStep({ region, check });
        const lost = newLoop && check !== null && !walked && this._ownNewLoop && region !== this.currentRegionId;
        // the walker takes it for done from now on, as after its own step (`_tellPaidCheck`)
        if (newLoop && check && walked) this._visualizer?._checkedLocations.add(check);
        return { newLoop, fromLoop, lost };
    }

    /** The open check on this cell, by name, or null. */
    _openCheckAt({ x, y }) {
        const name = this.world?.itemLocationNames?.get(`${x},${y}`);
        return name && !this._currentCheckedLocations().has(name) ? name : null;
    }

    /**
     * Substrate-driven loop reset: refill mana, clear path, and
     * dispatch user:regionMove with fromReset:true so procgenPlayer
     * loads the start region's payload and the substrate's
     * regionChanged handler skips its own deduction.
     *
     * Targets procgenPlayer's resolvedStartRegion (the first warehoused
     * region after the synthetic Menu wrapper) when available — Menu
     * has no playable payload, so dispatching to it would leave the
     * panel stuck on the old region.
     *
     * Phase 6c: when this fires mid-walk under loops queue direction,
     * also notify loops with completed:false so it stops processing
     * the queue.
     */
    _fireLoopReset() {
        const gs = getGameStateSingleton?.();
        if (!gs) return;
        const sourceRegion = this.currentRegionId;

        // Notify loops first — clear the queue-driven tracking and
        // emit completed:false so stopProcessing fires on the loops
        // side before the regionMove dispatch lands. The walk was
        // interrupted, so don't record a best-path (incomplete walks
        // aren't "discovered routes" per the design).
        if (this._loopsDrivenAction) {
            this._clearLoopsDrivenTracking();
            this._publishLoopsCompleted(false, null, { manaOut: true });
        }

        // Stop the visualizer so any in-flight tile-by-tile walk doesn't
        // continue into the new region after teleport.
        this._visualizer?.stop?.();

        this._ownNewLoop = true;
        fireLoopResetTeleport({
            sourceRegion,
            dispatcher: this.apis?.dispatcher,
            dispatchOpts: { initialTarget: 'bottom' },
        });
    }

    /**
     * A step whose check took the last mana: the check still counts, told once the player is at the start. Only the check: an
     * exit on that cell is not taken, and the visit recording is the new room's. (Loop mode off, by hand, away from the start
     * room: the panel's own new loop leaves the room first, and the check is lost.)
     */
    _tellPaidCheck({ world, regionId, oldPos, newPos, checked, fromLoop = false }) {
        if (this._nesView) return;
        for (const ev of detectStepEvents(world, oldPos, newPos, this.externalInventory)) {
            if (ev.type !== 'pickup') continue;
            const locationName = world.itemLocationNames?.get(`${ev.position.x},${ev.position.y}`);
            if (!locationName || checked.has(locationName)) continue;
            this.apis?.dispatcher?.publish?.('system:locationCheck', { locationName, regionName: regionId, ...(fromLoop ? { fromLoop: true } : {}) }, { initialTarget: 'bottom' });
        }
    }

    /**
     * Mark every location and exit in the current region as discovered.
     * v1 semantics — matches the text-adventure substrate. Step 2's
     * fog-of-war work will gate this on the fog toggle: when fog is
     * on, discoveries fire per-tile as the player explores instead
     * of everything-on-entry.
     */
    _discoverEverythingInRegion() {
        if (!this.world || !this.currentRegionId) return;
        if (!discoveryStateSingleton) return;
        if (this.world.itemLocationNames) {
            for (const locationName of this.world.itemLocationNames.values()) {
                if (locationName) discoveryStateSingleton.discoverLocation?.(locationName);
            }
        }
        if (this.world.exits) {
            for (const exit of this.world.exits.values()) {
                const name = exit.exitName ?? exit.exit_id;
                if (name) discoveryStateSingleton.discoverExit?.(this.currentRegionId, name);
            }
        }
    }

    _isExitVisibleToUI(exit) {
        if (!this.discoveryModeActive) return true;
        if (!discoveryStateSingleton || !this.currentRegionId) return true;
        const name = exit.exitName ?? exit.exit_id;
        return discoveryStateSingleton.isExitDiscovered?.(this.currentRegionId, name) ?? true;
    }

    _isLocationVisibleToUI(locationName) {
        if (!this.discoveryModeActive) return true;
        if (!discoveryStateSingleton || !locationName) return true;
        return discoveryStateSingleton.isLocationDiscovered?.(locationName) ?? true;
    }

    // --- Fog of war ---

    /**
     * Key used to store the seen-tile set for the currently-loaded
     * world. Falls back to a sentinel string when no region is loaded
     * (where there's no procgen region context — currentRegionId is
     * null) so fog of war and the Explore button work uniformly
     * across both flows.
     */
    _seenSetKey(region = this.currentRegionId) {
        return region ?? '__local__';
    }

    /**
     * Tiles that have been visible at any point during this session
     * for the current world. Lazily creates the entry if it doesn't
     * exist yet. Always returns a Set — uses _seenSetKey()'s sentinel
     * when no procgen region is loaded.
     */
    _seenTilesForCurrentRegion(region = this.currentRegionId) {
        const key = this._seenSetKey(region);
        let s = this.seenTilesByRegion.get(key);
        if (!s) {
            s = new Set();
            this.seenTilesByRegion.set(key, s);
        }
        return s;
    }

    /**
     * What the fog shows, and what the Explore button counts as seen: this region's tiles and, in a level that several
     * regions share, those seen from its other regions (⚖ the maintainer 2026-12-22). For reading only. Discovery and the Loops
     * queue's Explore go by the region's own set.
     */
    _seenInLevel() {
        const own = this.seenTilesByRegion.get(this._seenSetKey()) ?? null;
        const level = this.world?.sharedWorld ? this._seenByLevel.get(this.world) : null;
        return level ? { has: (k) => level.has(k) || !!own?.has(k) } : own;
    }

    /**
     * Compute the set of tiles visible from `pos`: the tile itself
     * plus 4-coord-adjacent tiles (regardless of walls). Out-of-
     * bounds neighbors are skipped. The user requested coord-only
     * adjacency — walls show as walls but anything beyond stays
     * hidden until you walk to it.
     */
    _computeVisibleAt(pos) {
        const w = this.world;
        const visible = new Set();
        if (!w || !pos) return visible;
        const candidates = [
            [pos.x, pos.y],
            [pos.x, pos.y - 1],
            [pos.x, pos.y + 1],
            [pos.x - 1, pos.y],
            [pos.x + 1, pos.y],
        ];
        for (const [x, y] of candidates) {
            if (x >= 0 && x < w.width && y >= 0 && y < w.height) {
                visible.add(`${x},${y}`);
            }
        }
        return visible;
    }

    /**
     * Add tiles to the seen-set for the current region, then fire
     * discovery for any item / exit whose tile newly entered the set.
     * Called from _adoptLoadedRegion (with the spawn-visibility set)
     * and from _onStep (with post-step visibility). `region`: the part of
     * this world the step was made in, where the panel is not told of it yet.
     */
    _expandFogVisibility(visibleTiles, region = this.currentRegionId) {
        const seen = this._seenTilesForCurrentRegion(region);
        if (!seen || !this.world) return;
        if (this.world.sharedWorld) {
            const level = this._seenByLevel.get(this.world) ?? new Set();
            for (const k of visibleTiles) level.add(k);
            this._seenByLevel.set(this.world, level);
        }
        const newlyAdded = [];
        for (const k of visibleTiles) {
            if (!seen.has(k)) {
                seen.add(k);
                newlyAdded.push(k);
            }
        }
        if (newlyAdded.length === 0) return;
        // Discover items / exits at newly-visible tiles.
        if (!discoveryStateSingleton) return;
        // Build a pos-key → exit lookup once (small map, world.exits
        // typically <10 entries). Faster than O(exits) per newly-
        // added tile if many tiles entered at once.
        const exitAt = new Map();
        for (const e of this.world.exits.values()) {
            exitAt.set(`${e.x},${e.y}`, e);
        }
        for (const k of newlyAdded) {
            const itemId = this.world.items?.get(k);
            if (itemId) {
                const locationName = this.world.itemLocationNames?.get(k);
                if (locationName) discoveryStateSingleton.discoverLocation?.(locationName);
            }
            const exit = exitAt.get(k);
            if (exit) {
                const name = exit.exitName ?? exit.exit_id;
                if (name) discoveryStateSingleton.discoverExit?.(region, name);
            }
        }
    }

    /**
     * Returns true when the tile at (x, y) should be drawn in full;
     * false when fog of war should black it out. With fog disabled
     * every tile is "visible." With fog enabled, only tiles in the
     * current region's seen-set show, and in a shared level those seen from its other regions.
     */
    _isTileVisibleForRender(x, y) {
        if (!this.fogEnabled) return true;
        const seen = this._seenInLevel();
        if (!seen) return false;
        return seen.has(`${x},${y}`);
    }

    /** A room's start state, with the rocks the obstacle memory holds already open. A world with no region has none. */
    _freshState(world, regionId) {
        const state = createState(world);
        return regionId ? openCells(state, rememberedCells(world, regionId, mazeObstacleMemory.has)) : state;
    }

    /**
     * The remembered chests of the room just entered. Taken on entry, like the rocks, and grown by what this visit opens,
     * so nothing closes on the player while the room is on screen. The SAME set each time: the visualizer holds it too.
     */
    _takeChestNames(regionId) {
        this._chestNames.clear();
        if (!regionId) return;
        for (const name of rememberedNames(this.world, regionId, mazeObstacleMemory.has)) this._chestNames.add(name);
    }

    _currentInventory() {
        if (this.externalInventory !== null) return this.externalInventory;
        return this.state?.inventory ?? new Set();
    }

    // Per-location pickup tracking for playback mode. A world set
    // without playback doesn't use locationName at all (state.inventory keys
    // by item id), so the local-collected check there continues to
    // use _currentInventory.has(itemId).
    _currentCheckedLocations() {
        const checked = this.externalCheckedLocations ?? new Set();
        return this._inInstant && this._instantTold.size > 0 ? new Set([...checked, ...this._instantTold]) : checked;
    }

    /**
     * Build an evaluator for `clear_set_type: 'rule'` obstacles that
     * dispatches through stateManager's snapshot interface and the
     * shared Rule-Builder engine. This handles the full schema —
     * CountItem, helpers, count_check, etc. — that the procgen-local
     * `evaluateRuleAgainstInventory` doesn't understand.
     *
     * Returns null when stateManager isn't loaded yet (no snapshot or
     * no static data); callers fall back to the local subset
     * evaluator. See top-down-driver.md §8.
     */
    _currentRuleEvaluator() {
        const snapshot = stateManagerProxySingleton.getSnapshot();
        const staticData = stateManagerProxySingleton.getStaticData();
        if (!snapshot || !staticData) return null;
        // The library's evaluator signature is (rule, inventory) — we
        // ignore the inventory argument here because the snapshot
        // interface already encapsulates the player's inventory.
        // A lock on an item answers for that item's location, as logic does.
        const evaluator = withLockPlaces(evaluateRule, (context) => createSnapshotInterface(snapshot, staticData, context),
            (name) => staticData.locations?.get?.(name) ?? null, () => this.world);
        return withRememberedNames(evaluator, this._chestNames);
    }

    /**
     * Give the walker the evaluator of NOW. One evaluator answers for the snapshot it was made from, so the walker needs
     * a new one with every snapshot, or a door stays shut for it after the key arrived.
     */
    _refreshWalkerEvaluator() {
        this._visualizer?.setClearanceOpts?.(this._planningClearanceOpts() ?? null);
    }

    /**
     * The clearance bag every PLANNER in this panel must use, so a route is
     * planned against the same gate verdicts the engine will enforce when it
     * walks it. Undefined when stateManager isn't loaded — callers then fall
     * back to the local subset evaluator, exactly as `step` does.
     */
    _planningClearanceOpts() {
        const ruleEvaluator = this._currentRuleEvaluator();
        return ruleEvaluator ? { evaluateRule: ruleEvaluator } : undefined;
    }

    /**
     * ⛓ S6b: follow MAZE_VIEW_SETTING however it changes (the Runtime chooser, the Settings panel, a tutorial's
     * setSetting / restoreSettings, a session override cleared): the chooser shows it and the pending notice
     * compares it with the view on screen. It never switches the view: that is the next region load's (syncView).
     */
    _subscribeToViewSetting() {
        if (!eventBus?.subscribe) return;
        const handler = (data) => {
            if (data?.key !== MAZE_VIEW_SETTING && data?.key !== '*') return;
            this._refreshViewSetting();
        };
        eventBus.subscribe('settings:changed', handler, 'mazeRoom');
        this._unsubViewSetting = () => eventBus.unsubscribe?.('settings:changed', handler, 'mazeRoom');
        this._refreshViewSetting();
    }

    /** Re-read the effective view setting; re-render when it moved. Resolves when done (the in-app rows await it). */
    async _refreshViewSetting() {
        let v = 'js';
        try { v = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
        v = v === 'nes' ? 'nes' : 'js';
        if (this._destroyed || v === this._viewSetting) return;
        this._viewSetting = v;
        this.render();
    }

    /** The pending notice for what is on screen now (mazeViewNotice). */
    _viewPendingNotice() {
        return mazeViewNotice({
            setting: this._viewSetting,
            showing: this._nesView ? 'nes' : 'js',
            syncing: !!this._viewSync,
            fallback: !!this._nesNotice,
        });
    }

    /**
     * ⛓ S6b: the "Runtime" section's content: a JS / NES select bound to MAZE_VIEW_SETTING (saved, like the Settings
     * panel's entry; the Seedling panel's Runtime row is the look). Picking one writes the setting and nothing else.
     */
    _renderRuntimeChooser() {
        const row = document.createElement('label');
        row.className = 'maze-room-runtime';
        const name = document.createElement('span');
        name.textContent = 'Runtime';
        const select = document.createElement('select');
        select.className = 'maze-room-runtime-select';
        for (const v of MAZE_VIEWS) {
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = MAZE_VIEW_LABELS[v];
            select.appendChild(opt);
        }
        select.value = this._viewSetting;
        select.addEventListener('change', () => this._chooseView(select.value));
        row.appendChild(name);
        row.appendChild(select);
        return row;
    }

    /** Write the chosen view (saved). A persistent write clears a session override of the same value without an
     *  event, so the effective value is re-read here too. */
    async _chooseView(view) {
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view === 'nes' ? 'nes' : 'js'); } catch { /* keep */ }
        await this._refreshViewSetting();
    }

    /**
     * Apply a region payload published via maze:loadRegion. Called by
     * the module-level handler when this panel is already mounted, and
     * (via constructor) on initial mount with any buffered payload.
     */
    applyLoadedRegion(payload) {
        this._loadingRoom = true;
        try { this._adoptLoadedRegion(payload); } finally { this._loadingRoom = false; }
        // ⛓ nes-maze-rom S18 (⚖ the maintainer 2026-12-20 4d84b897): the NES console goes where this load put the player
        if (payload?.sameWorld !== true && this._nesView && this.state?.player_pos) {
            const { x, y } = this.state.player_pos;
            try { this._nesView.follow({ region: this.currentRegionId, x, y }); } catch (e) { console.error('[mazeRoom] the NES view did not follow a region load', e); }
        }
        // A change of Runtime waits for the end of a recording: over the line of a level the new view would begin at the part's start,
        // and the recorded steps would not fit (⚖ the maintainer 2026-12-25, 7437262a).
        if (payload?.sameWorld === true && (this._replayDriver || this._loopsReplay)) return;
        this.syncView();
    }

    /**
     * ⛓ S5: apply the `view` setting at a region load. 'nes': open the NES view (once; a region load the ROM's own
     * exit caused keeps it) and build the loaded world's ROM if it has none; a refused build closes it again and
     * leaves the fallback notice (`_nesBuilt`). 'js': let the NES console finish its step (S16), then close the NES view if open.
     * Renders only when the view changed.
     * Returns a promise (the in-app rows await it); concurrent calls share one run.
     */
    syncView() {
        if (this._viewSync) return this._viewSync;
        this._viewSync = (async () => {
            const read = async () => {
                let v = 'js';
                try { v = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
                return v === 'nes' ? 'nes' : 'js';
            };
            let want = await read();
            // ⛓ S16 (⚖ the maintainer 2026-12-20 73852f05 Q1/Q2): the NES console finishes its step before it goes
            // (`finishStep`): the step's openings and checks are reported, and an exit behind a crossing is taken, its
            // region load nested here (it shares this run: one switch). A refused exit stays refused: the switch is then
            // at the crossing. The drain can load a region and the setting can move meanwhile, so the LAST setting decides.
            if (want === 'js' && this._nesView) {
                this._nesView.session?.finishStep?.();
                want = await read();
            }
            this._viewSetting = want;
            if (want !== 'nes') {
                if (this._nesView || this._nesNotice) {
                    this._nesView?.session?.finishStep?.(); // a step begun since the read: nothing between it and the close
                    this._closeNesView();
                    this._nesNotice = null;
                    this.render();
                }
                return;
            }
            if (!this._nesView) {
                // loaded on first use: the JS view (and every node importer of this file) never pulls the emulator in
                const { NesMazeView } = await import('../nesMaze/nesMazeView.js');
                if (this._nesView || this._destroyed) return;
                this._nesView = new NesMazeView({
                    getDispatcher: () => this.apis?.dispatcher ?? null,
                    ownKeys: false,
                    standsStill: !!this._inactiveOverlay && !this._hasThePlayer(),
                    // ⛓ S19: where a new ROM puts the player, and where its Reset does
                    getPlace: () => this._playersPlace(),
                    getResetPlace: () => this._romResetSpot(),
                    payStep: (step) => this._payRomStep(step),
                    mayCross: (move) => !!this._romReplay?.flight?.byLoops || (this._crossGate()?.(move) ?? true) === true,
                    recorder: this._romRecorder(),
                    onCollected: (name) => this._visualizer?.noteHeldEvent?.(name),
                    withChanges: (rules, player) => rulesWithChangedRooms(rules, player, this._worldsInPlay()),
                    onBuilt: () => this._nesBuilt(),
                    isWalked: () => this._walkUnderWay() || !!this._replayDriver || !!this._visualizer?.isPlayingRom?.(),
                });
                this._nesNotice = null;
                this._cutVisit('you changed the view');
                this.render();
            }
            const v = this._nesView;
            if (v.session || v.building) return;
            await v.buildRom();
        })().finally(() => {
            this._viewSync = null;
            if (!this._destroyed && this._nesView) this._nesViewStands();
            if (!this._destroyed) this._visualizer?.consoleBuilt?.();
            // ⛓ S6b: the pending notice is hidden while a load switches; show what holds now.
            if (!this._destroyed && this._viewPendingNotice()) this.render();
        });
        return this._viewSync;
    }

    /**
     * A build of the NES view has ended, a region load's or the button's. Refused, the JS view is back at once and says why.
     * After the button the player is where they came into the room: a walk on the ROM has moved the panel's own player too.
     */
    _nesBuilt() {
        const refusal = this._nesView?.lastRefusal;
        if (refusal) {
            this._nesNotice = nesFallbackNotice(refusal);
            const why = this._viewSync ? undefined : 'you pressed Build ROM';
            this._closeNesView(why);
            if (!this._viewSync && this.world) this._resetPlayer({ spot: this._arrivalSpot(), why });
            this.render();
        }
        this._visualizer?.consoleBuilt?.();
    }

    /** Where the player came into the room; in a level, where Reset Player puts them. */
    _arrivalSpot() {
        return this.world.sharedWorld || !this.arrivalSpawn ? this._romResetSpot() : { region: this.currentRegionId, ...this.arrivalSpawn };
    }

    /** The room and cell the panel has the player at: `{region, x, y}`, or null before any room. */
    _playersPlace() {
        const at = this.state?.player_pos;
        return this.currentRegionId !== null && at ? { region: this.currentRegionId, x: at.x, y: at.y } : null;
    }

    _closeNesView(why = 'you changed the view') {
        if (!this._nesView) return;
        this._nesView.destroy();
        this._nesView = null;
        this._cutVisit(why);
    }

    /** What `visitCutWhy()` answers changed: who shows a line or a button for it asks again. `startedOver`: what was recorded so far is gone. */
    _tellCanRecord(more = {}) {
        if (!this._destroyed) eventBus?.publish?.('loops:canRecordChanged', { region: this.currentRegionId, ...more }, 'mazeRoom');
    }

    _adoptLoadedRegion(payload, { skipRender = false } = {}) {
        // ⛓ SHARED LEVEL WORLD (tile-primitives Stage 2): a crossing between two
        // AP regions of ONE level world is a walk inside it. procgenPlayer marks
        // it `sameWorld`; the panel keeps the player, the blocks, what was
        // broken, the queue, the replay, the fog and the visit recording, and
        // only the region changes. Anything else is an ordinary entry below.
        if (payload?.sameWorld === true && payload.world && payload.world === this.world && this.state) {
            // A walk's own crossing has set the panel's region before it: with another one here, somebody else moved the player.
            if (this._loopsDrivenAction && (payload.region_id ?? this.currentRegionId) !== this.currentRegionId) this._dropQueueWalk();
            this.currentRegionId = payload.region_id ?? this.currentRegionId;
            this.message = `Crossed into ${this.currentRegionId}`;
            this._visualizer?.setRegion?.(this.currentRegionId);
            if (!skipRender) this.render();
            return;
        }
        // Payload shape (per procgen-player.md §"Event flow"):
        //   { region_id, world, arrivedFrom }
        // arrivedFrom.exit_id (when present) names the exit IN THE
        // LOADED REGION that the player arrived through — spawn at
        // that exit's tile so the player faces inward. Falls back to
        // world.entrance when the lookup misses (initial load, or a
        // sidecar predating the bidirectional changes).
        //
        // Maze queue is per-region: clear on entry so the new region
        // starts with an empty queue. Loops-driven entry will refill
        // it via Phase 6 delegation in a later phase; for now the
        // queue is keyboard-input-only and the manual-entry "empty
        // queue" rule applies. Also stop any in-flight replay driver
        // — its actions are for the previous region.
        this._stopReplay?.();
        this._mazeQueue?.clear();
        this._editCursor = null;
        this._queueRefusal = null;
        // Start a new saved-queue visit recording. Any in-flight
        // recording from a previous region (not finalized by an exit
        // cross) is discarded — that path was non-departing and not
        // useful to save. The new recording's actionsAtStart aligns
        // with the now-cleared maze queue's cursor (0).
        this._startVisitRecording(payload);
        // Reset direct-walk tracking. Items / locations are session-
        // scoped to the region.
        this._directWalkItems = [];
        this._directWalkLocations = [];
        // Per the v1 region-reset model, any hazards loaded onto the
        // new world start at phase 0. resetHazards no-ops when the
        // world has no hazards.
        resetHazards(payload?.world?.hazards);
        // Drop the consumable-reset dedupe memo. It remembers the
        // gameState loop-reset COUNT that last cleared the collected set
        // (_subscribeToLoopReset), but that counter restarts at 0 with
        // every new ruleset — so a value remembered from a PREVIOUS world
        // can collide with the new world's first reset, silently skipping
        // the clear and leaving collected tiles permanently un-respawned
        // (X1-R1). Clearing it here scopes the memo to the loaded world;
        // the clear it gates is idempotent, so the only thing a dropped
        // memo can cost is a redundant no-op.
        this._lastConsumableResetCount = null;
        // An ordinary entry may hand back the same world object, changed.
        this._invalidateRulesReadout();
        if (payload.world === this.world && (payload.region_id ?? null) === this.currentRegionId) this._endWalkUnderWay();
        else this._endWalkOfTheRoomLeft();
        if (payload.world !== this.world) {
            this._verifierResult = null;
            if (this._labText === VIEW_ONLY_ROOM_TEXT) this._labText = ''; // it says "This room" and names none
        }
        this.world = payload.world;
        this.state = this._freshState(this.world, payload.region_id ?? null);
        this._takeChestNames(payload.region_id ?? null);
        this._thingReading = null;
        // ⛓ T2b F1 — `exit_id`, else the exit leading back to
        // `arrivedFrom.source_region` (a world with no reverse links, e.g. a
        // return from a placed Seedling room), else the entrance.
        // ⛓ tile-arrival-fix: first the game's own landing (`arrival_tile`), and in a
        // shared world the exit back the ENTERED sub-region owns (hence `region`).
        const { arrival, spawnAt } = mazeSpawn(this.world, payload.arrivedFrom, payload?.region_id ?? null);
        this.arrivedFromExitId = payload?.arrivedFrom?.exit_id ?? null;
        const { exit_id: exitUsed, source_region: sourceRegion, source_exit: found } = payload?.arrivedFrom ?? {};
        this._unknownWayIn = exitUsed && sourceRegion && !found ? { sourceRegion, exitUsed } : null;
        this.arrivalDoorId = arrival?.exitId ?? null;
        // ⛓ A fresh entry into a shared level world with no arrival exit lands
        // on the ENTERED region's own entrance (the world's `entrance` is its
        // carrier's) — `mazeSpawn`'s second arm.
        if (spawnAt) this.state.player_pos = { ...spawnAt };
        this.arrivalSpawn = spawnAt ? { ...spawnAt } : null;
        // ⛓ tile-offgrid-display: a landing by the game's own tile is drawn where the GAME puts the player (Seedling-art
        //   mode only, `_withSeedlingSprites`) for as long as THIS state object stands there: the first move replaces
        //   the state (the sprite snaps to the cell), and Reset Player makes a fresh one. Play reads `player_pos` only.
        this._landingDraw = arrival?.by === 'arrival_tile' && spawnAt
            ? { state: this.state, cell: { ...spawnAt } }
            : null;
        this.message = payload.region_id
            ? `Loaded region: ${payload.region_id}`
            : 'Loaded region';
        this.currentRegionId = payload.region_id ?? null;
        // Phase 6h: per-region fog control. When the sidecar carries an
        // explicit fogEnabled flag (procgen with loop mode on), it
        // overrides the LS-persisted checkbox state — fog becomes a
        // property of the world, not a UI preference. The checkbox is
        // kept as a session-only debug override; toggling it after a
        // region load works for that region until the next load.
        // Worlds without the field (legacy presets, debug regenerates)
        // fall back to the LS value loaded at panel init.
        if (typeof this.world.fogEnabled === 'boolean') {
            this.fogEnabled = this.world.fogEnabled;
        }
        // Visualizer is per-region — feed it the loaded world so its
        // step log and tile-pathfinder match what's on the canvas.
        // Forward spawnAt so the visualizer's state matches the panel's
        // — without this its createState(world) would reset to the
        // geometric-center entrance, then _onVisualizerChange mirrors
        // that back into the panel and clobbers the arrivedFrom spawn.
        this._handPlayTaken = false;
        this._visualizer?.setWorld(this.world, this.currentRegionId, { spawnAt });
        // Switch into playback mode: inventory truth comes from
        // stateManager snapshots from now on. Seed from the current
        // cached snapshot if one exists; further updates arrive via
        // the snapshot subscription.
        const snapshot = stateManagerProxySingleton.getSnapshot();
        this.externalInventory = inventoryFromSnapshot(snapshot);
        this.externalCheckedLocations = checkedLocationsFromSnapshot(snapshot);
        this._refreshWalkerEvaluator();
        this._visualizer?.takeApInventory?.();
        // ⛓ SLICE R-b: the world, the spawn cell and the entry inventory are all
        // settled now — remember them for this visit's `requires` derivation.
        this._noteVisitStart();
        // Discovery semantics depend on fog of war:
        //   - Panel fog rendering ON: only tiles within the spawn's
        //     visibility are revealed. Further tiles uncover as the
        //     player explores (see _onStep). Re-entering a region
        //     keeps the seen-set it accumulated last visit.
        //   - World explicitly opts out (`fogEnabled: false` in the
        //     sidecar): walking into a region reveals every location
        //     and exit (legacy behavior; matches the text-adventure
        //     substrate's opt-out).
        //   - Otherwise: don't auto-reveal. Discovery state is
        //     governed by the discovery module's per-action paths
        //     (clicks, explore actions). Matches the new fog-on default.
        if (this.fogEnabled) {
            const initialVisible = this._computeVisibleAt(this.state.player_pos);
            this._expandFogVisibility(initialVisible);
        } else if (this.world?.fogEnabled === false) {
            this._discoverEverythingInRegion();
        }
        if (!skipRender) {
            this.render();
            this._focusWhenVisible();
        }
    }

    get apis() { return MazeRoomUI.moduleApis || getModuleApis(); }

    getRootElement() { return this.outerWrapper ?? this.rootElement; }
    destroy() {
        this._destroyed = true;
        this._closeNesView();
        if (this._unsubViewSetting) { this._unsubViewSetting(); this._unsubViewSetting = null; }
        if (this._unsubSnapshot) { this._unsubSnapshot(); this._unsubSnapshot = null; }
        if (this._unsubDiscoveryMode) { this._unsubDiscoveryMode(); this._unsubDiscoveryMode = null; }
        if (this._unsubDiscoveryChanged) { this._unsubDiscoveryChanged(); this._unsubDiscoveryChanged = null; }
        if (this._unsubLoopMode) { this._unsubLoopMode(); this._unsubLoopMode = null; }
        if (this._unsubLoopReset) { this._unsubLoopReset(); this._unsubLoopReset = null; }
        if (this._unsubManaChanged) { this._unsubManaChanged(); this._unsubManaChanged = null; }
        if (this._unsubCostData) { this._unsubCostData(); this._unsubCostData = null; }
        if (this._unsubLoopsBegan) { this._unsubLoopsBegan(); this._unsubLoopsBegan = null; }
        if (this._unsubLoopsNewLoop) { this._unsubLoopsNewLoop(); this._unsubLoopsNewLoop = null; }
        if (this._unsubRegionChanged) { this._unsubRegionChanged(); this._unsubRegionChanged = null; }
        if (this._unsubActiveSubstrate) { this._unsubActiveSubstrate(); this._unsubActiveSubstrate = null; }
        if (this._unsubRulesLoaded) { this._unsubRulesLoaded(); this._unsubRulesLoaded = null; }
        if (this._unsubRulesPending) { this._unsubRulesPending(); this._unsubRulesPending = null; }
        // A torn-down mount leaves nothing covered behind it.
        if (this.outerWrapper) clearRulesPendingNotice(this.outerWrapper);
        if (this._playbackBar) { this._playbackBar.destroy(); this._playbackBar = null; }
        if (this._visualizer) { this._visualizer.stop(); this._visualizer = null; }
        this._stopReplay();
        if (this._focusTimer) { clearTimeout(this._focusTimer); this._focusTimer = null; }
        setPanelInstance(null);
    }
    onPanelShow() { this.render(); this._focusWhenVisible(); }

    /**
     * ⛓ T2b F4 — focus the root ONCE IT IS DISPLAYED. Measured: both the load's
     * focus and Golden Layout's 'show' ran while the root had no layout box
     * (`getClientRects()` empty: the tab is shown after the event), and a hidden
     * element refuses focus. So the attempt is retried briefly until it has one.
     */
    _focusWhenVisible() {
        if (this._focusTimer) { clearTimeout(this._focusTimer); this._focusTimer = null; }
        const delays = [0, 50, 150, 400, 1000];
        const attempt = (i) => {
            this._focusTimer = null;
            const el = this.rootElement;
            if (!el) return;
            // Already focused (keyboard play): nothing to do, and the probe
            // below forces a synchronous page layout — measured ~80 ms of a
            // region-crossing keypress in the Seedling playthrough.
            if (typeof document !== 'undefined' && document.activeElement === el) return;
            const shown = typeof el.getClientRects !== 'function' || el.getClientRects().length > 0;
            if (shown) { el.focus?.(); return; }
            if (i + 1 < delays.length) {
                this._focusTimer = setTimeout(() => attempt(i + 1), delays[i + 1] - delays[i]);
            }
        };
        attempt(0);
    }
    onPanelResize() {}

    render() {
        // Inside _batchRenders (one keypress, one Instant walk or recording)
        // only the LAST render matters: a press that crosses regions asked for four, each a full rebuild.
        if (this._renderBatchDepth > 0) { this._renderPending = true; return; }
        this._renderNow();
    }

    /**
     * Run `fn`, folding every render() it asks for into ONE at its end,
     * still synchronously (so the DOM is current when the caller returns).
     */
    _batchRenders(fn) {
        this._renderBatchDepth = (this._renderBatchDepth ?? 0) + 1;
        try {
            return fn();
        } finally {
            this._renderBatchDepth -= 1;
            if (this._renderBatchDepth === 0 && this._renderPending) {
                this._renderPending = false;
                this._renderNow();
            }
        }
    }

    _renderNow() {
        if (!this.rootElement) return;
        const pending = this._viewPendingNotice();
        if (this._nesView) {
            // A paid step, a walker's tick and a new loop render too: what stands stays, or a button with the focus would lose it,
            // and the keys with it.
            const drawn = JSON.stringify([pending, this._viewSetting, MAZE_NES_SECTIONS.map((id) => this._isSectionCollapsed(id))]);
            if (this._nesDrawn === drawn && this._nesView.rootElement.parentNode === this.rootElement) {
                this._nesView.showBuildButton();
                return;
            }
            this._nesDrawn = drawn;
        }
        this.rootElement.innerHTML = '';
        const pendingEl = () => {
            const el = document.createElement('div');
            el.className = MAZE_VIEW_PENDING_CLASS;
            el.textContent = pending;
            return el;
        };
        // ⛓ S5: the NES view replaces the map and the JS engine's controls (one view at a time).
        // ⛓ S6b (⚖ the maintainer 2026-12-14 f8763ea4, dba091b1 Q2): the NES screen first; under it the pending notice
        // and the sections MAZE_NES_SECTIONS: "NES ROM" (the bar, status and message lines), "Keys", "Runtime".
        if (this._nesView) {
            const v = this._nesView;
            this.rootElement.appendChild(v.rootElement);
            v.showBuildButton();
            if (pending) this.rootElement.appendChild(pendingEl());
            const content = {
                nesRom: ['NES ROM', v.controlsElement],
                nesKeys: ['Keys', v.keysElement],
                runtime: ['Runtime', () => this._renderRuntimeChooser()],
            };
            for (const id of MAZE_NES_SECTIONS) {
                this.rootElement.appendChild(this._renderCollapsibleSection(id, content[id][0], content[id][1]));
            }
            return;
        }
        if (this._nesNotice) {
            const notice = document.createElement('div');
            notice.className = MAZE_NES_FALLBACK_CLASS;
            notice.textContent = this._nesNotice;
            this.rootElement.appendChild(notice);
        }
        // ⛓ maze-panel-s1-relayout — the map first, never folded; under it
        // the view row, the status line, the thing reading and Mana; then
        // the folding sections. A folded section's content is NOT built
        // (its builder runs only when open): render() runs on every
        // keypress, so the default view builds only what it shows.
        this.rootElement.appendChild(this._renderMaze());
        this.rootElement.appendChild(this._renderViewToggles());
        this.rootElement.appendChild(this._renderStatusLine());
        // ⛓ S6b (⚖ dba091b1 Q3): the pending notice, then "Runtime", the first section, right under the status line.
        if (pending) this.rootElement.appendChild(pendingEl());
        this.rootElement.appendChild(this._renderCollapsibleSection(
            'runtime', 'Runtime', () => this._renderRuntimeChooser(),
        ));
        const thingEl = this._renderThingReading();
        if (thingEl) this.rootElement.appendChild(thingEl);
        const manaEl = this._renderManaDisplay();
        if (manaEl) {
            this.rootElement.appendChild(this._renderCollapsibleSection('mana', 'Mana', manaEl));
        }
        this.rootElement.appendChild(this._renderCollapsibleSection(
            'actionQueue', 'Action queue', () => this._renderActionQueue(),
        ));
        this.rootElement.appendChild(this._renderCollapsibleSection(
            'play', 'Play this room', () => this._renderPlaySection(),
        ));
        this.rootElement.appendChild(this._renderCollapsibleSection(
            'edit', 'Edit this room', () => this._renderEditSection(),
        ));
        this.rootElement.appendChild(this._renderCollapsibleSection(
            'rules', 'Rules as data', () => this._renderRules(),
        ));
        // The canvas above is a new element: the pending cover follows it.
        this._applyRulesPending();
    }

    /** Is section `sectionId` folded? The user's choice, else its default. */
    _isSectionCollapsed(sectionId) {
        if (this.collapsedSections.has(sectionId)) return true;
        if (this.expandedSections.has(sectionId)) return false;
        return MAZE_SECTION_DEFAULT_OPEN[sectionId] !== true;
    }

    /** Fold or open `sectionId`, remembering it (as an explicit choice). */
    _toggleSection(sectionId) {
        if (this._isSectionCollapsed(sectionId)) {
            this.collapsedSections.delete(sectionId);
            this.expandedSections.add(sectionId);
        } else {
            this.expandedSections.delete(sectionId);
            this.collapsedSections.add(sectionId);
        }
        this._saveViewSettings();
        this.render();
    }

    /**
     * Wrap content in an accordion-style section with a clickable
     * header that toggles between expanded and collapsed. Whether it is
     * folded is `_isSectionCollapsed` (the user's choice, else
     * MAZE_SECTION_DEFAULT_OPEN), persisted via _saveViewSettings.
     *
     * @param {string} sectionId - Stable ID for persistence (e.g. 'generator').
     * @param {string} titleText - Header label.
     * @param {HTMLElement|(() => HTMLElement)} content - The section's content
     *   node, or a builder called ONLY when the section is open.
     * @returns {HTMLElement} The wrapper.
     */
    _renderCollapsibleSection(sectionId, titleText, content) {
        const isCollapsed = this._isSectionCollapsed(sectionId);
        const wrap = document.createElement('div');
        wrap.className = `maze-room-collapsible ${isCollapsed ? 'is-collapsed' : 'is-expanded'}`;
        wrap.dataset.sectionId = sectionId;

        const header = document.createElement('div');
        header.className = 'maze-room-collapsible-header';
        const indicator = document.createElement('span');
        indicator.className = 'maze-room-collapsible-indicator';
        indicator.textContent = isCollapsed ? '▶' : '▼';
        const title = document.createElement('span');
        title.className = 'maze-room-collapsible-title';
        title.textContent = titleText;
        header.appendChild(indicator);
        header.appendChild(title);
        header.addEventListener('click', () => this._toggleSection(sectionId));
        wrap.appendChild(header);

        if (!isCollapsed) {
            const contentEl = typeof content === 'function' ? content() : content;
            if (contentEl) {
                const body = document.createElement('div');
                body.className = 'maze-room-collapsible-body';
                body.appendChild(contentEl);
                wrap.appendChild(body);
            }
        }
        return wrap;
    }

    /**
     * The status line under the map: the panel's message ("Loaded region:
     * …"), the item-action buttons with the facing, and the inventory.
     * Always shown (not folded).
     */
    _renderStatusLine() {
        const line = document.createElement('div');
        line.className = 'maze-room-status';
        if (this.message) {
            const msg = document.createElement('span');
            msg.className = 'maze-room-message';
            msg.textContent = this.message;
            line.appendChild(msg);
        }
        // Greyed out during any automatic walk.
        const itemRow = this._renderItemActionButtons();
        if (itemRow) line.appendChild(itemRow);
        const inv = this._renderInventory();
        if (inv) line.appendChild(inv);
        return line;
    }

    /** "inventory: …" for the current inventory, or null when empty. */
    _renderInventory() {
        const currentInv = this._currentInventory();
        if (!this.state || currentInv.size === 0) return null;
        const inv = document.createElement('span');
        inv.className = 'maze-room-inventory';
        const itemNames = [...currentInv.keys()].map((id) => {
            const item = (this.world?.itemLib ?? DEFAULT_ITEMS)[id];
            return item?.name ?? id;
        });
        inv.textContent = `inventory: ${itemNames.join(', ')}`;
        return inv;
    }

    /**
     * "Play this room": Explore, the room-only walker bar, its step log,
     * and a link to the Playback Bot (whole world).
     */
    _renderPlaySection() {
        const wrap = document.createElement('div');
        wrap.className = 'maze-room-play';

        const row = document.createElement('div');
        row.className = 'maze-room-play-row';
        // Direct Explore button — sidesteps the loops queue and the
        // substrate-handled-completion protocol so the explore mechanic
        // itself can be tested in isolation. Clicking kicks off the
        // same _resolveButtonExploreTarget + walkToTile chain the queue would
        // drive, but completion just clears the local flag instead of
        // publishing loops:substrateActionCompleted. Disabled when no
        // world is loaded or when an explore is already running.
        const exploreBtn = document.createElement('button');
        exploreBtn.className = 'maze-room-explore-btn';
        exploreBtn.type = 'button';
        exploreBtn.textContent = 'Explore';
        exploreBtn.disabled = !this.world || !!this._directExploreActive || !!this._loopsDrivenAction || this._heldByLoops();
        exploreBtn.addEventListener('click', () => this._onExploreButtonClick());
        row.appendChild(exploreBtn);

        // ⛓ maze-panel-s3-remove-generator — Reset Player moved here from
        // the retired Generator section, unchanged: it restarts THIS room.
        if (this.world) {
            const resetPlayerBtn = document.createElement('button');
            resetPlayerBtn.className = 'maze-room-btn maze-room-reset-player-btn';
            resetPlayerBtn.type = 'button';
            resetPlayerBtn.textContent = 'Reset Player';
            resetPlayerBtn.title = 'Start this visit to the room again';
            resetPlayerBtn.addEventListener('click', () => this._onResetPlayerClick());
            row.appendChild(resetPlayerBtn);
        }

        const botLink = document.createElement('button');
        botLink.className = 'maze-room-bot-link';
        botLink.type = 'button';
        botLink.textContent = 'Whole world: Playback Bot ▸';
        botLink.title = 'Open the Playback Bot, which plays the whole world from region to region';
        botLink.addEventListener('click', () => { void this._activatePlaybackBotPanel(); });
        row.appendChild(botLink);
        wrap.appendChild(row);

        wrap.appendChild(this._renderPlaybackBar());
        wrap.appendChild(this._renderPlaybackLogSection());
        return wrap;
    }

    /**
     * Reset Player: a fresh `createState` of the room on screen — the player at the door they came in by, and the visit's pushed
     * blocks, struck obstacles and latched buttons back as the room starts (a remembered rock starts open). Refused while
     * the rules are pending.
     *
     * ⛓ reset-to-level-door (⚖ the maintainer 2026-12-20: "reset to the entrance for the region, not the tile where they
     * entered the subregion"; replaces the 2026-12-09 "current part"): in a SHARED level world the player goes back to
     * the entrance they came into the LEVEL by (`_resetSpot`), which can be in another part; in a room of one part, to the door
     * they came into the room by (⚖ the maintainer 2026-12-30, 2959e759). In another part the region goes with
     * them: one `user:regionMove` with no exit name (nobody walked through a door), which procgenPlayer answers
     * `sameWorld`, so the state made here is kept. That move is no step of the path: the path is cut back to the step that came
     * into the level (⚖ the maintainer 2026-12-30, 21ed31db, b870473e).
     */
    _onResetPlayerClick() {
        if (this._loopsDrivenAction || this._heldByLoops()) return; // the Loops queue walks the player: ignored, like the keys (⚖ the maintainer 2026-12-21)
        if (this._inputBlockedByRulesPending()) { this._refuseForRulesPending(); return; }
        this._resetPlayer();
        this.rootElement.focus();
    }

    /**
     * The playback bar's ↺: only the playback tool starts over (`forgetPlayed`); the player and the room stay as they are
     * (⚖ the maintainer 2026-12-26). Nothing while something walks the player: the button is grey then.
     */
    _onPlaybackResetClick() {
        if (this._inputBlockedByRulesPending()) { this._refuseForRulesPending(); return; }
        if (this._playerIsMoved()) return;
        this._visualizer?.forgetPlayed();
    }

    /**
     * Does something move the player right now: a walk (▶, Explore, the Playback Bot, the Loops queue) or a recording? Not a
     * walk that Stop has paused, the queue's included; that one still holds the keys (`_walkUnderWay`).
     */
    _playerIsMoved() {
        const walker = this._visualizer;
        return !!walker?.isWalking?.() || (!!this._loopsDrivenAction && !!walker?.isRunning?.())
            || !!this._loopsReplay || !!this._replayDriver;
    }

    _resetPlayer({ spot = this._resetSpot(), why } = {}) {
        const from = this.currentRegionId;
        const region = spot?.region ?? from;
        this.state = this._freshState(this.world, region);
        this._takeChestNames(region);
        if (spot) this.state.player_pos = { x: spot.x, y: spot.y };
        this.currentRegionId = region;
        this._visitAfterReset(why);
        this._itemUnderWay.forget();
        this._startHazardsOver(); // before the walk that goes on is planned
        const goOn = this._restartWalker(region !== from);
        if (region !== from) {
            this.apis?.dispatcher?.publish?.('user:regionMove',
                { sourceRegion: from, targetRegion: region, exitName: null, updatePath: false }, { initialTarget: 'bottom' });
        }
        if (spot?.step >= 0) getGameStateSingleton().cutPathAfter(spot.step);
        this.message = '';
        goOn?.();
        this.render();
    }

    /**
     * Where Reset Player puts the player, `{region, x, y}`; `null`: at `world.entrance`. The door the player came into the level, or
     * the room of one part, by (`_doorIntoTheLevel`), and `step`, the path's step through it; without one, the entrance, in a level
     * the current part's own: the player is not put where the path can't lead.
     * In loop mode the path is the queue, whose last step into a room can be a later visit's: a room of one part gives the cell
     * where this visit began (⚖ the maintainer 2026-12-30, 4ea726d2), so a recording starts over there. In a level the region
     * never changes, because a move would end the parked block: the arrival's cell when the current part owns it, else that
     * part's entrance.
     */
    _resetSpot() {
        const looping = this._loopModeOn();
        if (looping && !this.world?.sharedWorld) return this._arrivalSpot();
        const door = looping ? null : this._doorIntoTheLevel();
        if (door) return door;
        const region = this.currentRegionId;
        const cell = sharedWorldResetCell(this.world, region, this.arrivalSpawn);
        return cell ? { region, ...cell } : null;
    }

    /** Where the console stands after the ROM's own Reset: a room of one part starts at its entrance there, whatever door the player came in by. */
    _romResetSpot() { return this.world?.sharedWorld ? this._resetSpot() : null; }

    /**
     * `{region, x, y, step}`: the path's last step from outside into this level, or into this room when it has one part, by its
     * index, and where it led to; null without one, or when it names no exit. The path is asked, not the last load of the room:
     * "Trim Path" loads the room by the step it cuts to, which can be a step from part to part.
     */
    _doorIntoTheLevel() {
        const parts = this.world?.sharedWorld?.entrances ?? { [this.currentRegionId]: null };
        let gs;
        try { gs = getGameStateSingleton(); } catch { return null; }
        const step = gs?.moveIntoLevel?.((name) => Object.hasOwn(parts, name)) ?? -1;
        if (step < 0) return null;
        const { sourceRegion, destinationRegion: region, exitUsed } = gs.getPath()[step];
        const warehouse = centralRegistry.getPublicFunction?.('procgenPlayer', 'getWarehouse')?.();
        const arrival = warehouse && exitUsed ? mazeSpawn(this.world, arrivalOf(warehouse, { sourceRegion, exitName: exitUsed }), region).arrival : null;
        return arrival ? { region, x: arrival.x, y: arrival.y, step } : null;
    }

    /**
     * Reset Player takes the walker (Explore, the playback bar, the Playback Bot) along: it keeps a state of its own and
     * would go on from the old place. In every room (⚖ the maintainer 2026-12-20). Returns what sets its walk going
     * again once the region is told, or undefined. Not in loop mode: there the walker may be playing a block.
     */
    _restartWalker(regionChanged) {
        const walker = this._visualizer;
        if (!walker || this._loopModeOn()) return undefined;
        const { target } = walker.getState();
        const by = walker.startedBy();
        walker.restartAt(this.currentRegionId, this.state.player_pos);
        this._giveRoomStateToWalker();
        if (walker.isWaiting()) return undefined; // it plans again, from here, when Archipelago answers
        if (this._directExploreActive) return () => this._chainDirectExplore();
        // the Playback Bot hears a region change and plans anew; in the same region its leg is still the one it wants
        return target && !regionChanged && walker.isExternallyControlled() ? () => walker.walkAgain(target, by) : undefined;
    }

    /**
     * Hand the room as the panel has it (cell, facing, blocks, what is broken or pressed, …) and the region to the walker,
     * which plays on a state of its own. The ONE hand-over (`adoptRoomState` says what it leaves alone). True when done.
     */
    _giveRoomStateToWalker() {
        const given = this._visualizer?.adoptRoomState?.(this.world, this.currentRegionId, this.state) ?? false;
        if (given) this._agreedRoom = roomKeyOf(this.state);
        return given;
    }

    /** An automatic walk is under way (the Loops queue's, ▶, Explore, the Playback Bot's): keys and item buttons do nothing (⚖ the maintainer 2026-12-21). */
    _walkUnderWay() {
        return !!this._loopsDrivenAction || !!this._visualizer?.isWalking?.() || this._heldByLoops();
    }

    /** Loops is paused in a walk or a recording it plays here: the player stands until Resume, and no key or button moves them. */
    _heldByLoops() {
        return !!this._replayHeld || this._visualizer?.isHeld?.() === true;
    }

    /** `hold` of the playback controller (`substrateRegistry.js`). Only what Loops plays here: another walk is not its to pause. */
    _holdForLoops(onStill) {
        if (this._loopsReplay) {
            this._replayHeld = { onStill };
            if (!this._romReplay || this._romReplay.hold()) this._tellReplayStill();
        } else if (this._loopsDrivenAction && this._visualizer) {
            this._visualizer.hold(onStill);
        } else {
            return false;
        }
        this.render();
        return true;
    }

    /** `release`: Resume, or with `over` the end of what is held. False: nothing is held here any more. */
    _releaseForLoops({ over = false } = {}) {
        if (!this._heldByLoops()) return false;
        if (this._replayHeld) {
            this._replayHeld = null;
            if (over) {
                this._stopReplay();
                this._clearPendingEntries();
            }
        } else if (over) {
            this._dropQueueWalk();
            this._visualizer.unhold();
        } else {
            this._visualizer.goOn();
            this._nextOfTrip(this._trip);
        }
        this.render();
        return true;
    }

    _tellReplayStill() { this._replayHeld?.onStill?.(); }

    /**
     * The walker is about to plan or move: hand the room over if the player changed it by hand. True when it did. A turn by
     * hand that only moved the hazards (a wait, a wall) counts too: a plan made before it no longer fits them.
     */
    _takeHandPlay() {
        const hazardsMoved = this._hazardsMovedByHand;
        this._hazardsMovedByHand = false;
        if (!this.state || this._agreedRoom === null || (!hazardsMoved && roomKeyOf(this.state) === this._agreedRoom)) return false;
        this._handPlayTaken = this._giveRoomStateToWalker();
        return this._handPlayTaken;
    }

    /**
     * The room the panel shows is loaded again, or left (`_endWalkOfTheRoomLeft`): a walk under way ends, whoever drives it, and
     * a Loops queue action is answered. A walker that left through an exit itself is not under way: it goes on as in any room.
     */
    _endWalkUnderWay() {
        const walker = this._visualizer;
        if (!walker || walker.isAwaitingRegionLoad()) return;
        const driven = !!this._loopsDrivenAction;
        this._directExploreActive = false;
        if (driven) {
            this._clearPendingEntries();
            this._clearLoopsDrivenTracking();
        }
        walker.endWalk();
        if (driven) this._publishLoopsCompleted(false, null, { ended: true });
    }

    /**
     * The player left the room, and not by the walk's own way out: the walk is over (⚖ the maintainer 2026-12-21). The
     * Playback Bot's ends with the cover (`_updateInactiveOverlay`), not here. The Loops queue is not answered: it hears of the move itself
     * (`_handleDelegatedWake_regionChanged`), and a `false` from here would stop it also at the exit it wanted.
     */
    _endWalkOfTheRoomLeft() {
        // A replay is over too, its own way out included: a room that is no maze loads nothing here that would end it.
        if (this._loopsReplay || this._replayDriver) {
            this._stopReplay();
            this._clearPendingEntries();
        }
        if (this._loopsDrivenAction) this._dropQueueWalk();
        else if (this._visualizer?.startedBy() !== 'bot') this._endWalkUnderWay();
    }

    /**
     * The Menu panel's Restart takes the player to the start (`mazeMenuRestart.js`): the walk here is over, the Playback Bot's
     * too, and nothing that it still asked (`_reportBotWalk`) is told as an answer to the next one.
     */
    endWalkForRestart() {
        this._botWalkTarget = null;
        this._botLeg = null;
        this._endWalkUnderWay();
    }

    /** The queue's walk ends and nobody is answered. One that is going through its own exit is not dropped: it answers. */
    _dropQueueWalk() {
        if (this._visualizer?.isAwaitingRegionLoad()) return;
        this._directExploreActive = false; // an Explore by hand that the queue's walk took over
        this._trip = null;
        this._clearLoopsDrivenTracking();
        this._clearPendingEntries();
        this._visualizer?.endWalk();
    }

    /**
     * `gameState:regionChanged` is the one event that tells of every way out: a move to a place that is no maze and "Trim
     * Path" load no room here. A walk's own crossing has set the panel's region before it. A `resync` is no move.
     */
    _subscribeToRegionChanged() {
        if (!eventBus?.subscribe) return;
        const handler = (data) => {
            if (data?.resync || this.currentRegionId === null || data?.newRegion === this.currentRegionId) return;
            this._endWalkOfTheRoomLeft();
        };
        eventBus.subscribe('gameState:regionChanged', handler, 'mazeRoom');
        this._unsubRegionChanged = () => eventBus.unsubscribe?.('gameState:regionChanged', handler, 'mazeRoom');
    }

    /** "Edit this room": the way into the Maze Lab with what came of it, then the Verifier. */
    _renderEditSection() {
        const wrap = document.createElement('div');
        wrap.className = 'maze-room-edit';
        if (!this.world) return wrap;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'maze-room-btn maze-room-edit-in-lab';
        btn.textContent = 'Edit in Maze Lab ▸';
        btn.addEventListener('click', () => { void this._editInLab(); });
        wrap.appendChild(btn);
        if (this._labText) {
            const text = document.createElement('div');
            text.className = 'maze-room-lab-text';
            text.textContent = this._labText;
            wrap.appendChild(text);
        }
        wrap.appendChild(this._renderVerifier());
        return wrap;
    }

    /** The press. After a CLOSE that changed the room, or has something to say about its checks, this panel comes to the front (⚖ the maintainer 2026-12-23, 2026-12-24). */
    async _editInLab() {
        const res = await pressEditInLab(this, {
            onDone: (r) => {
                this._labText = loadedRoomDoneText(r);
                if (r.changed) this._nesView?.roomChanged(r.regionId);
                this.render();
                if (r.ok && (r.changed || r.says)) eventBus?.publish?.('ui:activatePanel', { panelId: 'mazeRoomPanel' }, 'mazeRoom');
            },
        });
        this._labText = res.ok ? res.text : res.why;
        this.render();
    }

    /**
     * Phase 3 mana readout. Visible whenever cost data is loaded —
     * the player always sees their resource regardless of whether the
     * current region has manaEnabled. 1-decimal formatting per spec.
     */
    _renderManaDisplay() {
        const cdm = this._getCostDataManager();
        if (!cdm?.isLoaded?.()) return null;
        let gs;
        try { gs = getGameStateSingleton?.(); } catch { gs = null; }
        if (!gs) return null;
        const wrap = document.createElement('div');
        wrap.className = 'maze-mana-display';
        const cur = gs.getCurrentMana?.() ?? 0;
        const max = gs.getMaxMana?.() ?? 0;
        wrap.textContent = `mana: ${cur.toFixed(1)} / ${max.toFixed(1)}`;
        return wrap;
    }

    /**
     * Resolve a walkTo target ({kind, name}) against the loaded
     * world's exits / item-location map and aim the visualizer at the
     * resulting tile. Used by the playback bot's outer-layer
     * commands; the panel is the natural place for the world-level
     * lookup since the visualizer is one layer below substrate-aware
     * state.
     *
     *   { kind: 'location', name }     → reverse-lookup via
     *       world.itemLocationNames (Map<"x,y", locationName>) and
     *       walkToTile that position.
     *   { kind: 'exit', name }         → world.exits.get(name); fall
     *       back to a scan over exits by exitName/exit_id when the
     *       caller passed the AP-side exit name.
     *   { kind: 'tile', region, x, y } → walk to (x, y). The region
     *       must match the panel's currently-loaded region; cross-
     *       region tile targets are routed by the bot through exits
     *       one region at a time, and only land here once the
     *       destination region is loaded.
     *
     * Unknown / unresolvable targets are logged at console.warn and
     * silently dropped so a stray command doesn't crash the panel.
     */
    _handleWalkToCommand(target) {
        if (!this._visualizer) return;
        if (!target || typeof target !== 'object') return;
        if (this._heldByLoops()) return this._refuseWalkLate(target, 'the queue is paused');
        if (this._inputBlockedByRulesPending()) {
            // sdc-maze-cover-input: refused LATE (the controller contract's `playback:walkFailed`), not by `false`:
            // a `false` from a plain region sends the bot to play the region itself (`_directAct`). Published after
            // this call returns, so the bot's own post-dispatch status does not overwrite the named error.
            this._refuseForRulesPending();
            return this._refuseWalkLate(target, RULES_PENDING_REFUSAL);
        }
        this._visualizer.lookAtRom?.(); // the player may have played on, on the pad
        const world = this.world;
        if (!world) {
            console.warn('[mazeRoom] walkTo received before world loaded; ignoring');
            return false;
        }
        // The way over a line of the level is planned here already, so the inventory comes first.
        if (this.externalInventory !== null) this._takeSnapshot(); // null: a world without AP state, until a walk in it is taken
        const tile = (target.discovery && this._aimForDiscovery(target, world)) || this._resolveWalkToTile(target, world);
        if (!tile) {
            // Report the failure to the CALLER rather than only to the console.
            // A router that picks an exit this world has no tile for (a
            // region-atlas crossing the projection walled, still present in the
            // AP graph) would otherwise leave the bot waiting on a transition
            // that can never happen — a silent stall, which reads exactly like
            // slow progress. The playback bot turns this `false` into a named
            // error status.
            console.warn('[mazeRoom] walkTo: could not resolve target', target);
            return false;
        }
        this._readyWalker();
        // The bot asks again at each line it crosses on one walk through several parts: that walk goes on by its plan.
        if (this._botWalksTo(target) && !this._visualizer.isWaiting()) {
            this._botLeg.region = this.currentRegionId; // where it is taken up again from (`_botWalk`)
            return true;
        }
        // Set BEFORE walkToTile: an unreachable tile sets the visualizer stuck
        // synchronously, and _onVisualizerChange reports it to the bot then.
        this._botWalkTarget = { ...target };
        this._botLeg = { target: { ...target }, world, region: this.currentRegionId, aim: tile.aim ?? null };
        this._goalsFrom = 'bot';
        const again = tile.again ?? this._exitInReach(target, tile);
        this._visualizer.walkToTile({ x: tile.x, y: tile.y, ...(tile.inputs ? { inputs: tile.inputs } : null), ...(tile.again ? null : again?.()), name: target.name ?? null, by: 'bot', again });
        return true;
    }

    /**
     * ⚖ (the maintainer 2026-12-30, d88f2199) Where a walk goes that the Bot's Discovery sent (`target.discovery`), `{x, y, inputs?, again}`,
     * where that differs from everybody else's: to the step that opens an obstacle whose own cell is out of reach, for the event's
     * credits too, which have no cell of their own; and the direct way into the next part of the level. The cell every other walk goes
     * to, or null: as every other walk.
     */
    _aimForDiscovery(target, world) {
        // the walk under way goes on by its plan
        if (this._botWalksTo(target) && !this._visualizer.isWaiting()) return this._botLeg.aim?.at ?? null;
        if (target.kind === 'location') {
            if ([...(world.itemLocationNames?.values() ?? [])].includes(target.name)) return null;
            const event = this._staticLocation(target.name)?.credit_of ?? target.name, cell = cellOfPlace(event, world);
            this._readyWalker();
            const aim = { at: null }, look = () => (aim.at = this._visualizer.wayToOpen(event, cell) ?? cell), to = look();
            return to && { ...to, again: look, aim }; // `aim.at`: where the walk ends now (`_reportBotWalk`)
        }
        if (target.kind !== 'exit' || this._isStair(target.name, world)) return null;
        const cell = this._resolveWalkToTile(target, world), into = cell && sharedWorldOwnerAt(world, cell.x, cell.y);
        if (!into || into === this.currentRegionId) return cell;
        this._readyWalker();
        const straight = () => this._visualizer.directInto(into, cell), way = straight();
        return way ? { ...way, again: () => straight() ?? this._cellInto(into) } : cell; // found once: the search for it can be long
    }

    /** Is `name`, as `_resolveWalkToTile` reads it, a stair or door of this room, and not a line into another part of the level? */
    _isStair(name, world) {
        return [...(world.exits?.entries() ?? [])].some(([id, e]) => [id, e.exitName, e.exit_id, `${this.currentRegionId}__${e.exit_id}`].includes(name));
    }

    /**
     * For the bot's walk to an exit: which exit it can go to now (`exitInReach`), asked whenever the walk is planned. The others are the
     * exits of the same part to the same region, as far as their own rules hold now; none for an exit that the player named
     * (`target.only`). Undefined for any other goal.
     */
    _exitInReach(target, tile) {
        const named = target.kind === 'exit' ? [...this.world.exits.values()].find((e) => e.x === tile.x && e.y === tile.y) : null;
        if (!named?.targetRegion) return undefined;
        const part = (e) => sharedWorldOwnerAt(this.world, e.x, e.y);
        const others = () => {
            if (target.only) return [];
            const known = stateManagerProxySingleton.getStaticData?.()?.regions?.get?.(this.currentRegionId)?.exits ?? [];
            const holds = this._currentRuleEvaluator();
            const isOpen = (e) => known.some((k) => k?.name === e.exitName && (!k.access_rule || holds?.(k.access_rule) === true));
            return [...this.world.exits.values()].filter((e) => e !== named && e.targetRegion === named.targetRegion
                && part(e) === part(named) && isOpen(e));
        };
        return () => this._visualizer.exitInReach(named, others());
    }

    /** What Archipelago holds now, from the latest snapshot; false without one. */
    _takeSnapshot() {
        const snap = stateManagerProxySingleton.getLatestStateSnapshot?.();
        if (!snap) return false;
        this.externalInventory = inventoryFromSnapshot(snap);
        this.externalCheckedLocations = checkedLocationsFromSnapshot(snap);
        return true;
    }

    /** The walker plans from what is held now, by the evaluator of now. */
    _readyWalker() {
        // Refresh externalInventory from the latest cached snapshot
        // before the visualizer's tile-pathfinder runs. The snapshot
        // we cached at setWorld time may not have reflected starting
        // items yet (worker had not finished applying loadFromJSON's
        // initial inventory), and a stale cache makes isObstacleCleared
        // think gated exits are still locked — so the pathfinder
        // refuses to plan a route through them. The bot already
        // pings the worker before publishing walkTo, so by the time
        // we're here the proxy's uiCache is fresh.
        //
        // The panel's externalInventory feeds the renderer, but the
        // visualizer keeps its own _inventory Set for its tile
        // pathfinder and step (it gets populated by in-region pickups
        // during fresh-start play). In playback mode that internal
        // set never sees starting_items — push the fresh snapshot
        // into the visualizer too so isObstacleCleared inside
        // _planTilePath sees the same world the renderer does.
        if (this._takeSnapshot()) this._visualizer.setInventory?.(this.externalInventory);
        // ONE evaluator, both paths. The keyboard / queue path has always
        // stepped through _currentRuleEvaluator (the full Rule Builder schema
        // over stateManager's snapshot interface); the walkTo path planned and
        // stepped with only the procgen-local subset evaluator, so the two
        // could disagree about any gate the subset cannot express — and did.
        this._refreshWalkerEvaluator();
    }

    /** Is the walker on the bot's walk to this location, in this room? Not one that was stopped, has ended or got stuck. */
    _botWalksTo(target) {
        const leg = this._botLeg;
        return this._goalsFrom === 'bot' && !!leg && !leg.over && leg.world === this.world && target.kind === 'location'
            && leg.target.kind === 'location' && leg.target.name === target.name && this._visualizer.isWalking();
    }

    /**
     * Does this room (a whole level, where several regions share one) hold the location, and does the walker find a walk to it now?
     * The bot asks before it sends a location of another part. While it walks there the answer is yes, whatever a search would say in
     * the middle of a step. Asking begins nothing. In the NES view right after a step the ROM can't be read; the search is then made
     * from the room as the walker expects it, and the walk is planned again once it can be read.
     */
    _wayTo(target) {
        if (target?.kind !== 'location' || !this._visualizer || !this.world || this._inputBlockedByRulesPending()) return false;
        if (this._botWalksTo(target)) return true;
        const cell = cellOfPlace(target.name, this.world);
        if (!cell) return false;
        this._visualizer.lookAtRom?.();
        this._readyWalker();
        return this._visualizer.hasWayTo(cell);
    }

    /** The parts of the level that the walk of `_wayTo` goes through, `[]` for the walk under way (it was allowed when it began), or null. */
    _wayParts(target) {
        if (!this._wayTo(target)) return null;
        return this._botWalksTo(target) ? [] : this._visualizer.partsOfFoundWay();
    }

    /** The bot's walk is taken, and fails by name once this call has returned. */
    _refuseWalkLate(target, reason) {
        const refused = { ...target };
        Promise.resolve().then(() => eventBus?.publish?.(PLAYBACK_WALK_FAILED_EVENT, {
            substrate: 'maze', target: refused, reason,
        }, 'mazeRoom'));
        return true;
    }

    /**
     * Substrate-neutral playback controller for the bot to call into
     * via substrateRegistry. Cached so identity is stable across calls.
     * Each method delegates to the existing visualizer / walkTo
     * machinery — the controller is just a uniform interface view.
     */
    getPlaybackController() {
        if (!this._playbackController) {
            this._playbackController = {
                // sdc-maze-cover-input: the clock commands move the player, so they do nothing while pending.
                play:    (rateHz) => this._botWalk('play', rateHz),
                stop:    () => this._stopWalk(),
                step:    () => this._botWalk('step'),
                instant: () => this._botWalk('instant'),
                reset:   () => {
                    this._botLeg = null;
                    this._agreedRoom = null; // the walker starts over, and the player with it, wherever either stood
                    this._visualizer?.freshStart();
                },
                setRate: (rateHz) => this._visualizer?.setRate(rateHz),
                walkTo:  (target) => this._handleWalkToCommand(target),
                // optional slot: could `walkTo` take the player to this location in one walk, now?
                wayTo:   (target) => this._wayTo(target),
                // optional slot: the parts of the level that this one walk goes through, or null where there is none
                wayParts: (target) => this._wayParts(target),
                // optional slot: is a walk under way in `region`? undefined for a region this panel does not show
                hasGoal: (region) => (region === this.currentRegionId ? !!this._visualizer?.getState().target : undefined),
                replayActions: (actions, opts) => this._replaySavedActions(actions, opts),
                // optional slots: Loops' Pause and Resume
                hold:    (onStill) => this._holdForLoops(onStill),
                release: (opts) => this._releaseForLoops(opts),
                // optional slots: why the visit under way will not be kept, and why the one that has ended was not
                visitCutWhy: () => this._visitRecording?.cut ?? null,
                notSavedWhy: () => this._whyNotSaved(),
                // X1: optional slot — lets a collect-policy-driven bot
                // find detour targets without knowing it drives a maze.
                listUncollectedConsumables: () => this.listUncollectedConsumables(),
            };
        }
        return this._playbackController;
    }

    /**
     * Append substrate-native actions to the maze queue and start the
     * replay driver. A Playback block of the loops module calls it. Fires
     * `opts.onComplete()` (best-effort) when the queue drains.
     * Returns true if a replay was started; false when actions is
     * empty or invalid.
     */
    /**
     * ⛓⛓⛓ SLICE R-b — **THE PRECONDITION GATE, BEFORE STEP 0.** `null` when the
     * recording may run here; a sentence when it may not, already published as
     * the panel's message.
     *
     * ⛔ THE BLOCK IS LEFT **PARKED** — the caller returns `false`, no completion
     * is fired and no departure is crossed. That is the S2b/Q-b shape: a
     * completion withheld is a loops block that stays where it is instead of
     * reporting a walk it did not make.
     */
    _refuseReplayPreconditions(recording) {
        if (!recording || !this.world) return null;
        const problem = refuseReplayPreconditions(recording, {
            world: this.world,
            level: this._documentLevel(this.world, this.currentRegionId),
            startInventory: this.externalInventory ?? this.state?.inventory ?? null,
        });
        if (problem === null) return null;
        this.message = `Replay refused before it started: ${problem}`;
        this._sayUnderNes(this.message);
        this._queueRefusal = problem;
        // eslint-disable-next-line no-console
        console.warn(`[mazeRoom] ${this.message}`);
        this.render();
        return problem;
    }

    _replaySavedActions(actions, {
        onComplete, onStopped = null, instant = false, recording = null,
    } = {}) {
        if (!Array.isArray(actions) || actions.length === 0) return false;
        // sdc-maze-cover-input: "not started" — the loops block stays PARKED, the player's, with the reason shown.
        if (this._inputBlockedByRulesPending()) { this._refuseForRulesPending(); onStopped?.(); return false; }
        // ⛓ R-b: the RECORDING (loops passes the whole envelope) is asked before
        // anything is queued. A caller that passes only actions — a pre-R-b
        // recording, or a test — is unaffected: absent fields answer `null`.
        if (this._refuseReplayPreconditions(recording) !== null) { onStopped?.(); return false; }
        this._stopReplay();
        // `noExit`: a recording that says it has no way out takes none, whatever the queue does next: its last step can lead
        // onto an exit (`_executeMoveAction`). ⚖ the maintainer 2026-12-23, bf71e608.
        const replay = { onStopped, noExit: recording?.departureExitId === null };
        this._loopsReplay = replay;
        const onReplayComplete = () => {
            // The last step took the player out: the region load or the region change has ended this replay (`_stopReplay`).
            if (this._loopsReplay === replay) {
                this.message = REPLAY_ENDED_IN_ROOM;
                this._sayUnderNes(this.message);
                this._endReplayInRoom();
            }
            if (typeof onComplete === 'function') {
                try { onComplete(); } catch { /* best-effort UI signal */ }
            }
        };
        // A recording is run-length COMPRESSED (`loops: n`); the live
        // queue is one entry per turn, so expand before adding.
        this._appendEntries(expandEntries(actions), this._loopsReplayEntries);
        // Instant (M3): the whole recording in this frame, by `stepOne` (which runs the executor; `drainPending` would only move
        // the cursor). Drawn once, at the end: every paid step asks for a drawing (`_batchRenders`). A step that waits for an item
        // hands over to the driver: the page has to draw and to hear of the item.
        const drain = () => {
            let guard = this._mazeQueue.length + 1;
            while (this._loopsReplay === replay && !this._mazeQueue.isExhausted() && guard-- > 0) {
                if (this._replayWaits()) {
                    this._startReplayDriver({ onComplete: onReplayComplete, atOnce });
                    break;
                }
                const index = this._mazeQueue.cursor;
                const was = this._inInstant; // the step out of the room can start the next Instant recording
                this._inInstant = true;
                let out;
                try { out = this._mazeQueue.stepOne(this._runEntry); } finally { this._inInstant = was; }
                // R2: same rule as the ticked driver — the first refused entry stops the drain
                if (out?.state === ActionState.FAILED && this._loopsReplay === replay) this._abortReplay(index, out);
            }
            if (this._loopsReplay === replay && !this._replayDriver) onReplayComplete();
            this.render();
        };
        const atOnce = () => {
            this._batchRenders(drain);
            if (!this._inInstant) this._itemUnderWay.heard();
        };
        if (instant && !this._nesView && !this._viewIsSettling()) {
            atOnce();
        } else {
            this._startReplayDriver({ onComplete: onReplayComplete, atOnce: instant ? atOnce : null });
            this.render();
        }
        return true;
    }

    /** The nearest cell of the part `region` of this level that the player can walk to, or null. */
    _cellOfPart(region) {
        const elsewhere = cellsOutside(this.world, region);
        const next = this._nearestTileNotIn(elsewhere, { led: true });
        if (!next.alreadyComplete) return next;
        // No way now, but a check has no answer yet, and its item may be the key: the walker waits for it, as before a door
        // (`_takePlan`). Until then it is given the part's entrance; with the answer it asks again for the nearest cell.
        const at = this._visualizer?.hasOpenCheck?.() ? this.world.sharedWorld?.entrances?.[region] : null;
        const again = () => { const cell = this._nearestTileNotIn(elsewhere, { led: true }); return cell.alreadyComplete ? null : cell; };
        return at ? { x: at.x, y: at.y, name: null, again } : null;
    }

    /**
     * Where the Loops queue's walk into the part `region` steps into it when `next`, the queue's entry after the move, is a check there:
     * on the way to that check, `{x, y, inputs}`, asked again whenever the walk is planned anew (with no whole walk then, the nearest cell). Null: no such check, or no whole walk to it.
     */
    _cellTowards(region, next) {
        const checked = checkedLocationsFromSnapshot(stateManagerProxySingleton.getLatestStateSnapshot?.());
        const name = this._visualizer ? checkBehindMove(next, region, checked) : null;
        if (!name) return null;
        this._readyWalker();
        const way = this._visualizer.wayTowards(region, name);
        return way && { ...way, name: null, again: () => this._visualizer.wayTowards(region, name) ?? this._cellInto(region) };
    }

    /** Where a walk into the part `region` of this level goes. */
    _cellInto(region) { return this._cellBeside(region) ?? this._cellOfPart(region); }

    /**
     * In the NES view the player can be in one part and stand on a cell of the next: the ROM took back the step onto an exit behind
     * the line. The way into the part `region` is then a step onto another of its cells. Null when they don't stand so.
     */
    _cellBeside(region) {
        const at = this.state?.player_pos, own = at ? posKey(at.x, at.y) : null;
        if (!at || region === this.currentRegionId || sharedWorldOwnerAt(this.world, at.x, at.y) !== region) return null;
        const next = this._nearestTileNotIn({ has: (key) => key === own || sharedWorldOwnerAt(this.world, ...key.split(',').map(Number)) !== region }, { led: true });
        return next.alreadyComplete ? null : next;
    }

    _resolveWalkToTile(target, world) {
        if (target.kind === 'location') {
            return cellOfPlace(target.name, world);
        }
        if (target.kind === 'exit') {
            const exits = world.exits;
            if (!exits) return null;
            // Try exit_id first (Map key), then fall back to a scan
            // matching exitName, exit_id, or the AP-namespaced form
            // `{regionId}__{exit_id}` that PathFinder produces from the
            // AP-side region exit names.
            if (exits.has(target.name)) {
                const e = exits.get(target.name);
                return { x: e.x, y: e.y };
            }
            const regionPrefix = this.currentRegionId ? `${this.currentRegionId}__` : null;
            for (const e of exits.values()) {
                if (e.exitName === target.name || e.exit_id === target.name) {
                    return { x: e.x, y: e.y };
                }
                if (regionPrefix && target.name === `${regionPrefix}${e.exit_id}`) {
                    return { x: e.x, y: e.y };
                }
            }
            // Into another part of this level: no door, a line. The step over it is the crossing (`_onVisualizerRegionCross`).
            // Two exits can lead into one part, and the level's `links` names one of them, so the rules' exits are asked.
            const exit = stateManagerProxySingleton.getStaticData?.()?.regions?.get?.(this.currentRegionId)?.exits?.find((e) => e?.name === target.name);
            if (!this._inThisWorld(exit?.connected_region)) return null;
            return this._cellInto(exit.connected_region);
        }
        if (target.kind === 'tile') {
            // Defensive: the bot only publishes a tile walkTo when its
            // _currentRegion matches target.region, but a stale dispatch
            // mid-region-transition would walk to the wrong tile in the
            // newly-loaded world. Drop instead.
            if (target.region && target.region !== this.currentRegionId) return null;
            if (!Number.isFinite(target.x) || !Number.isFinite(target.y)) return null;
            return { x: target.x, y: target.y };
        }
        return null;
    }

    /**
     * Visualizer detected an exit-cross with a targetRegion. Mirror
     * the keyboard-play exit-cross flow: publish user:regionMove on
     * the dispatcher so the procgen player module loads the next
     * region into this panel via maze:loadRegion. The visualizer
     * itself paused on _awaitingRegionLoad until setWorld arrives.
     */
    /**
     * ⛓ SHARED LEVEL WORLD: a visualizer walk (the bot, an explore target)
     * crossed into another AP region of the same world. Same publish as a
     * keyboard `cross` — the walk itself never pauses, the world is the same.
     */
    _onVisualizerRegionCross(crossing) {
        this.currentRegionId = crossing.targetRegion;
        this.apis?.dispatcher?.publish?.('user:regionMove', this._crossMoveData(crossing), { initialTarget: 'bottom' });
    }

    _onVisualizerExitCross(exit, sourceRegion) {
        const dispatcher = this.apis?.dispatcher;
        if (!dispatcher?.publish) return;
        if (!exit?.targetRegion) return;
        // Phase 6c: when this walk was driven by the loops queue, mark
        // the dispatched event so gameState skips a duplicate path
        // entry (the queue already enqueued the original regionMove).
        const fromLoop = this._loopsDrivenAction != null;
        // Before the move is told, as for a key press: Loops takes the recording in it, and it opens the next room's visit.
        this._finalizeVisitOnExit(exit.exit_id ?? exit.exitName ?? null, { walked: fromLoop });
        dispatcher.publish('user:regionMove', this._exitMoveData(exit, { sourceRegion, fromLoop }), { initialTarget: 'bottom' });

        // Hand control back to the loops queue. Clear the queue-driven
        // marker BEFORE publishing completion so any re-entrant flows
        // see we're idle.
        if (fromLoop) {
            this._mazeQueue?.drainPending();
            this._clearLoopsDrivenTracking();
            this._publishLoopsCompleted(true);
        }
    }

    /**
     * Visualizer picked up an item with a known locationName. Mirror
     * the keyboard-play _publishPlaybackEvents path: publish a
     * locationCheck on the dispatcher so stateManager records the
     * check and the playback bot's onLocationCheck advances its
     * cursor. Without this, bot-driven playback stalls on the first
     * pickup — the visualizer's internal state updates but no event
     * reaches the rest of the app.
     *
     * Uses `system:locationCheck` (not `user:`) so the playback bot's
     * Phase 2 click-intercept doesn't swallow the bot's own progress
     * and infinite-loop. Terminal handlers subscribe to both events
     * with the same handler so behavior is otherwise identical.
     *
     * stateManager already de-duplicates against its checkedLocations
     * set, so re-publishing for an already-checked location is a
     * benign no-op.
     */
    _onVisualizerLocationCheck(locationName, itemId, regionId) {
        // `false`: nothing was sent, so the walker waits for no answer.
        const dispatcher = this.apis?.dispatcher;
        if (!dispatcher?.publish) return false;
        if (!locationName) return false;
        // Phase 6c: substrate-driven walk under loops queue → fromLoop
        // so gameState skips path-add (the queue already enqueued the
        // original locationCheck).
        const fromLoop = this._loopsDrivenAction != null;
        const fromLoopThisLocation = fromLoop
            && this._loopsDrivenAction?.type === 'locationCheck'
            && this._loopsDrivenAction?.locationName === locationName;

        // Track side effects of the current loops-driven walk so
        // queue-level consumers can read the items and locations
        // touched during this action. (No longer used for saved-queue
        // serialization — that reads from _mazeQueue.actions in
        // _finalizeVisitOnExit.)
        // R1: same visit-recording bookkeeping as the keyboard path's
        // _publishPlaybackEvents, so a bot-driven walk records its pickups too.
        this._notePickupForVisit(itemId); // the walker hands over the item's real name
        if (this._loopsDrivenAction) {
            if (Array.isArray(this._loopsDrivenLocations)
                && !this._loopsDrivenLocations.includes(locationName)) {
                this._loopsDrivenLocations.push(locationName);
            }
            if (itemId && Array.isArray(this._loopsDrivenItems)
                && !this._loopsDrivenItems.includes(itemId)) {
                this._loopsDrivenItems.push(itemId);
            }
        }

        dispatcher.publish('system:locationCheck', {
            locationName,
            regionName: regionId ?? this.currentRegionId,
            itemId: itemId ?? null,
            ...(fromLoop ? { fromLoop: true } : {}),
        }, { initialTarget: 'bottom' });
        this._settleCheckInTime(locationName);

        // Only the location the queue specifically asked for completes
        // the action. Incidental pickups along the way (a regionMove
        // walk passing over a location tile) shouldn't trigger
        // completion — the queue is targeting a different tile.
        // Note: path-to-location recording (the old bestPaths flow)
        // is gone; saved queues only persist on region exit (see
        // _finalizeVisitOnExit). A location check that doesn't exit
        // the region just contributes to the visit's action buffer.
        if (fromLoopThisLocation) {
            this._mazeQueue?.drainPending();
            this._clearLoopsDrivenTracking();
            this._publishLoopsCompleted(true);
        }
        return true;
    }

    /** The queue's walk is on its check's cell and told nobody (the check is given, or was told of before): the action is done. */
    _endCheckBlockOnItsCell(vState) {
        const action = this._loopsDrivenAction;
        if (action?.type !== 'locationCheck' || !vState || vState.target) return;
        const cell = this._resolveWalkToTile({ kind: 'location', name: action.locationName }, this.world);
        if (!cell || cell.x !== vState.player_pos?.x || cell.y !== vState.player_pos?.y) return;
        const end = (reason = null) => {
            if (!reason) this._mazeQueue?.drainPending();
            this._clearLoopsDrivenTracking();
            this._publishLoopsCompleted(!reason, reason);
        };
        if (!this._isObstacleEvent(action.locationName)) { end(); return; }
        const start = this._blockStart;
        if (!start || start.asked) return;
        start.asked = true;
        this._askIfOpened(action.locationName, () => this._blockStart === start, end);
    }

    /** Is `name` the place of an obstacle's event (the walk opens the obstacle), and not a cell with something to take? */
    _isObstacleEvent(name) {
        if ([...(this.world?.itemLocationNames?.values() ?? [])].includes(name)) return false;
        return this._staticLocation(name)?.event_kind === 'game_state' || cellOfObstacleEvent(this.world, name) !== null;
    }

    _staticLocation(name) {
        const locations = stateManagerProxySingleton.getStaticData?.()?.locations;
        return (locations instanceof Map ? locations.get(name) : locations?.[name]) ?? null;
    }

    /**
     * Why the exit that the move `action` names is no goal for a walk, whatever is held: `unknown`, no exit to that region is called so;
     * `none`, it is shut in (`isShutIn`), and nothing is searched. Else null.
     */
    _refusedExit(action) {
        if (action?.type !== 'regionMove' || !this.world || this._inThisWorld(action.destinationRegion)) return null;
        const named = namedExit(this.world, action);
        return named === undefined ? 'unknown' : named && isShutIn(this.world, named) ? 'none' : null;
    }

    /** The exits of this level to the same place as `region`, as the player sees them: a level is one, whichever part they lead to. */
    _exitsToPlace(region) {
        const place = this._blockName(region);
        return [...this.world.exits.values()].filter((exit) => this._blockName(exit.targetRegion) === place);
    }

    /**
     * The queue's `action` can't be walked: say why. `noWay` for a move out by a named exit: `unknown`, `none` or `gaveUp`, a search too long
     * to tell; the last two go with the answer, and the Playback Bot puts that exit aside. Where no other exit leads to the place, a level
     * whichever part of it, there is none to tell it from: the answer then has no reason, and the Loops line is the one of every walk that failed.
     */
    _publishNoWay(action, noWay) {
        const named = action?.type === 'regionMove' && !this._inThisWorld(action.destinationRegion) ? action.exitUsed : null;
        const exit = named && (this._loopState()?.exitLabelOf?.(action) ?? named);
        const why = exit && noWay ? {
            unknown: `This room has no exit called ${named}.`,
            none: `The maze found no way to ${exit}.`,
            gaveUp: `The maze gave up looking for a way to ${exit}: the search was too long.`,
        }[noWay] : null;
        const alone = noWay !== 'unknown' && this._exitsToPlace(action.destinationRegion).length === 1;
        if (why) this._publishLoopsCompleted(false, alone ? null : why, noWay === 'unknown' ? {} : { noWay });
        else this._publishLoopsCompleted(false, this._noWayToOpen(action));
    }

    /** Why the check block `action` cannot be played, when it asks for an obstacle's event; else null (⚖ the maintainer 2026-12-26 ea641170). */
    _noWayToOpen(action) {
        if (action?.type !== 'locationCheck' || !this._isObstacleEvent(action.locationName)) return null;
        return `the maze has no way to open ${obstacleWords(action.locationName, this._staticLocation(action.locationName))}`;
    }

    /**
     * The walk to an obstacle's event has ended: is the event there? The state manager's worker answers a ping after all that
     * was sent to it before. The ping goes out after this turn, which may still tell the event (the NES host's pass).
     * Asked once: the ROM tells an opening once, so going there again could not bring it.
     * `end(reason)`: null, or "… did not open" (⚖ the maintainer 2026-12-26 ea641170). `still()`: is anyone still waiting?
     */
    async _askIfOpened(name, still, end) {
        await Promise.resolve();
        try { await stateManagerProxySingleton.pingWorker('mazeRoom:event'); } catch { /* no answer: the snapshot decides */ }
        if (!still()) return;
        const held = snapshotHoldsEvent(stateManagerProxySingleton.getLatestStateSnapshot?.() ?? null, name);
        end(held ? null : `${obstacleWords(name, this._staticLocation(name))} did not open`);
    }

    /**
     * An answer may never come (a gate swallowed the check, the connection went), and no walk waits for ever. The state
     * manager's worker answers a ping after everything sent to it before, so offline its pong settles the check. A server
     * answers in its own time: the wait for that one is bounded.
     */
    _settleCheckInTime(locationName) {
        const settle = () => this._visualizer?.settleCheck?.(locationName);
        if (centralRegistry.getPublicFunction?.('client', 'isConnected')?.()) {
            setTimeout(settle, SERVER_ANSWER_WAIT_MS);
            return;
        }
        stateManagerProxySingleton.pingWorker('mazeRoom:check').then(settle, settle);
    }

    /**
     * Claim a consumable / mana tile for the keyboard-play path,
     * delegating to the visualizer's collected set so both play
     * surfaces share one source of truth (and one loop-reset clear).
     * Returns true only on the first claim within the current loop.
     */
    _claimConsumableTile(position) {
        const claim = this._visualizer?.claimConsumable;
        if (typeof claim !== 'function') return true;
        return this._visualizer.claimConsumable(
            this.currentRegionId, position.x, position.y,
        );
    }

    /**
     * Deliver a cross-game consumable tile's grant (X1).
     *
     * Calls resourceChannels' grantItem DIRECTLY rather than publishing
     * the `substrate:itemGrant` router event. The router leg is a thin
     * unwrap-and-forward into this very function; it exists to give
     * IFRAME BRIDGES a contract surface across the postMessage boundary.
     * The maze is a native in-process panel module with no bridge — it
     * already imports chargeMana / fireLoopResetTeleport from this same
     * library — so routing through the eventBus would add a hop and buy
     * nothing.
     *
     * Direction matters: we grant OUT of the maze (`from: 'maze'`),
     * which only requires the maze to be a registered substrate. The
     * maze needs no `sharing.items` declaration of its own — that would
     * only be required to grant INTO it.
     *
     * A rejected grant (unknown substrate, undeclared type — e.g. a
     * world generated against a substrate that isn't co-present in this
     * session) is warned by the bus and dropped. Deliberately NOT fatal:
     * these tiles are logic-inert (D5), so a dropped grant can never
     * make a world unwinnable.
     */
    _grantConsumableTile(grant, position) {
        if (!grant?.substrate || !grant?.type) return false;
        const ok = grantItem({
            to: grant.substrate,
            from: 'maze',
            itemType: grant.type,
            count: Number.isInteger(grant.count) && grant.count > 0 ? grant.count : 1,
        });
        if (!ok) {
            console.warn('[mazeRoom] consumable tile grant rejected', { grant, position });
        }
        this._announceConsumableCollected(position);
        return ok;
    }

    /**
     * Announce that a consumable / mana tile was consumed.
     *
     * These tiles fire NEITHER user:locationCheck NOR user:regionMove —
     * they are not locations and don't move you — so without this signal
     * a playback bot on a collect detour would have nothing to wake it
     * up and would stall mid-walk. Published even when the underlying
     * grant was rejected: the tile is spent either way, and a stalled
     * bot is worse than a dropped grant.
     */
    _announceConsumableCollected(position) {
        eventBus?.publish?.('maze:consumableCollected', {
            regionName: this.currentRegionId,
            x: position?.x ?? null,
            y: position?.y ?? null,
        }, 'mazeRoom');
    }

    /**
     * Deliver a mana-refill tile (X1-R4). The mana channel's gain leg is
     * unclamped by design — maxMana is the loop's STARTING mana, not a
     * ceiling — so a refill can legitimately carry the pool above max.
     */
    _grantManaTile(amount, position) {
        const amt = Number(amount) || 0;
        if (amt <= 0) return false;
        gainMana({ substrateId: 'maze', amount: amt });
        this._announceConsumableCollected(position);
        return true;
    }

    /**
     * Uncollected consumable / mana tiles in the CURRENT region, as
     * {x, y} pairs in a stable row-major order.
     *
     * Optional slot on the PlaybackController contract: substrates that
     * don't carry consumable tiles simply don't implement it, and the
     * bot's collect policy degrades to a no-op rather than needing to
     * know which substrate it is driving.
     */
    listUncollectedConsumables() {
        const world = this.world;
        if (!world) return [];
        const out = [];
        const keys = new Set([
            ...(world.consumableTiles?.keys() ?? []),
            ...(world.manaTiles?.keys() ?? []),
        ]);
        for (const key of keys) {
            const [x, y] = key.split(',').map(Number);
            if (this._visualizer?.isConsumableCollected?.(this.currentRegionId, x, y)) continue;
            out.push({ x, y });
        }
        out.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
        return out;
    }

    /**
     * A step the walker took by itself (Explore, ▶, the Playback Bot) is an action of the visit like a key press: it goes
     * into the queue as done, or a recording of the visit would lack it. (A walk of the Loops queue has its entries there.)
     */
    _noteWalkedStep({ input, crossing }) {
        const q = this._mazeQueue;
        if (!q || this._loopsDrivenAction || q.cursor > q.length) return;
        for (const entry of crossing ? [crossEntry(input, crossing)] : inputsToEntries([input])) {
            const { entryId, loops } = q.add(entry, q.cursor);
            q.updateStatus(entryId, { state: ActionState.COMPLETED, loopsCompleted: loops });
            q.advance();
        }
    }

    /**
     * The queue's walk did one entry: its row is done. Not in the room the walk's exit has just loaded: its queue is
     * empty, and a cursor behind the end of the queue refuses every key pressed there.
     */
    _advanceWalkedEntry() {
        const q = this._mazeQueue;
        if (q && q.cursor < q.length) q.advance();
    }

    /**
     * Visualizer ticked — mirror its player_pos into the panel's
     * state so the canvas redraws show the bot moving. (What is
     * held and what is taken comes from stateManager's snapshots,
     * see _subscribeToSnapshotUpdates.)
     */
    _onVisualizerChange() {
        const vState = this._visualizer?.getState();
        let stepHappened = false;
        let newPos = null;
        if (vState?.player_pos && this.state) {
            // What the walker reports is news only when ITS room changed since the two last agreed. Else (Stop, a new item)
            // the panel's room stands: the player may have changed it by hand meanwhile (⚖ the maintainer 2026-12-21).
            const room = this._visualizer.getRoomState?.() ?? { player_pos: { ...vState.player_pos } };
            const key = roomKeyOf(room);
            const news = this._agreedRoom === null || key !== this._agreedRoom;
            this._agreedRoom = key;
            const oldPos = this.state.player_pos;
            newPos = news ? room.player_pos : { ...oldPos };
            stepHappened = !!oldPos && (oldPos.x !== newPos.x || oldPos.y !== newPos.y);
            // ⛓ tile-offgrid-display: the visualizer moves the player IN this state object, so a step ends the landing
            //   draw here (the sprite snaps to the cell), not by the state's identity.
            if (stepHappened) this._landingDraw = null;
            /**
             * ⛓⛓⛓ D5 — **THE TURN IS COPIED BESIDE THE ROOM**, in the one statement, because they are one fact about one
             * tick: *"Reached exit in N steps."* counts a walk's turns too.
             * ⛔ Guarded on the TYPE and not on truthiness: turn 0 is a real turn, and a visualizer that carries no counter
             * (an older stub) must leave the panel's own number alone rather than blank it.
             * ⛔ And it is a copy, not an increment: the visualizer is the authority on how many turns its walk took. Like
             * the room it is news only when it changed there.
             */
            Object.assign(this.state, {
                ...(news ? room : {}),
                ...(typeof vState.turn === 'number' && (news || vState.turn !== this._lastVisualizerTurn) ? { turn: vState.turn } : {}),
            });
        }
        // Tick detection: the visualizer's turn counter strictly
        // increases on every tick (move OR wait). Comparing against
        // our cached value catches waits — which don't change
        // player_pos but still represent a turn passing. Used by the
        // wait branch below to advance the queue even when the player
        // didn't move.
        let waitHappened = false;
        if (typeof vState?.turn === 'number') {
            if (this._lastVisualizerTurn != null
                && vState.turn !== this._lastVisualizerTurn
                && !stepHappened) {
                waitHappened = true;
            }
            this._lastVisualizerTurn = vState.turn;
        }
        // The step is paid already (`_payWalkedStep`, before it was told). A step that began a new loop is not reported here.
        if (stepHappened && newPos && this._loopsDrivenAction) {
            // Phase 6e: append to the in-progress best-path tracking
            // (cleared by reset, recorded into gameState on completion).
            if (Array.isArray(this._loopsDrivenSteps)) {
                this._loopsDrivenSteps.push({ x: newPos.x, y: newPos.y });
            }
            // Mirror the walk into the action queue: the visualizer
            // performed this tile-step; mark the corresponding queue
            // verb done so the icon row drains in lockstep. No
            // executor invocation — the side effects already happened
            // via the visualizer.
            this._advanceWalkedEntry();
        } else if (waitHappened && this._loopsDrivenAction) {
            // Visualizer-driven wait during a loops-delegated walk
            // (Phase 2-wait): player didn't move but a turn passed.
            // Mirror the same downstream effects as a move tick —
            // bestPath tracking, queue mirror. (The hazards moved in `onStep`.)
            if (Array.isArray(this._loopsDrivenSteps) && this.state?.player_pos) {
                this._loopsDrivenSteps.push({
                    x: this.state.player_pos.x,
                    y: this.state.player_pos.y,
                });
            }
            this._advanceWalkedEntry();
        }
        if (this._tellWalkTrap()) {
            this.render();
            return;
        }
        // The queued step into another part is done when the walk stands there: in the NES view with the ROM's answer. (The ROM takes
        // back a step onto an exit that is left for the next row: the player is in the part, and has not moved.)
        const driven = this._loopsDrivenAction;
        if (stepHappened && this._isInPartOf(driven)) this._lastStepOf = driven;
        if (driven && this._lastStepOf === driven && !this._visualizer?.isMidStep?.()) {
            if (vState?.target) this._visualizer?.endWalk?.(); // the cell it was given while it waited may lie farther in
            this._mazeQueue?.drainPending();
            this._clearLoopsDrivenTracking();
            this._publishLoopsCompleted(true);
        }
        // Fog of war: expand the seen-set on each visualizer step
        // the same way keyboard play does, so fog-on playback uncovers
        // tiles as the bot explores. In the NES view each step has done it
        // (`_payRomStep`), and `state` is not where the ROM's player is.
        if (this.fogEnabled && this.state && !this._nesView) {
            this._expandFogVisibility(this._computeVisibleAt(this.state.player_pos));
        }
        // Phase 6c: under loops-queue direction, a "stuck" visualizer
        // means the autopath couldn't be planned (e.g. unreachable
        // target). Fail back to loops so the queue stops cleanly. A console
        // that does not answer or did not start is named.
        if (this._loopsDrivenAction && vState?.stuck) {
            const action = this._loopsDrivenAction, silent = this._consoleFailure(), noWay = this._visualizer?.noWay?.() ?? null;
            this._clearLoopsDrivenTracking();
            if (silent) this._publishLoopsCompleted(false, silent); else this._publishNoWay(this._trip?.leg ? this._trip.entry : action, noWay); // no way into a part of the way: the entry's own line
        }
        this._endCheckBlockOnItsCell(vState);
        // Phase 6h: explore-action chaining. When the queue-driven
        // action is a customAction('explore') and the visualizer's
        // current leg has completed (target cleared after the last
        // tile of the planned path), recompute the closestUnexplored
        // frontier against the now-expanded seenTiles. Frontier
        // remains → walkToTile the next leg. None → publish
        // completed:true. Out-of-mana is already handled upstream by
        // _fireLoopReset (which clears tracking + publishes false).
        // A leg can also end because the player reached its goal by hand, after Stop or between two Steps.
        const legMayBeOver = stepHappened || this._handPlayTaken;
        if (!vState?.target) this._handPlayTaken = false;
        if (
            legMayBeOver
            && this._loopsDrivenAction?.type === 'customAction'
            && this._loopsDrivenAction?.actionName === 'explore'
            && vState
            && !vState.stuck
            && !vState.target
        ) {
            this._chainExploreOrComplete();
        }
        // Direct-explore (Explore button) chaining. Same shape as the
        // queue-driven version above, but uses the local _directExploreActive
        // flag instead of publishing to the loops queue. Stuck → end
        // direct explore with a message; leg complete → next leg or
        // alreadyComplete.
        if (this._directExploreActive && vState?.stuck) {
            this._directExploreActive = false;
            this.message = 'Explore halted: visualizer stuck (unreachable target).';
        }
        if (
            legMayBeOver
            && this._directExploreActive
            && vState
            && !vState.stuck
            && !vState.target
        ) {
            this._chainDirectExplore();
        }
        this._reportBotWalk(vState);
        this.render();
    }

    /**
     * The Playback Bot's walkTo (`_handleWalkToCommand`) ended STUCK — the
     * planner found no path, or the engine refused a step — so tell the bot,
     * in the walker's own words, through the controller contract's
     * `playback:walkFailed`: the bot's status becomes a named `error:` at once,
     * instead of "walking to …" until something notices nothing moves. Once
     * per walk; a finished leg (no target, not stuck) forgets the walk.
     */
    _reportBotWalk(vState) {
        const target = this._botWalkTarget;
        if (this._goalsFrom === 'bot' && vState && (vState.stuck || !vState.target) && this._botLeg) this._botLeg.over = true;
        if (!target || !vState) return;
        if (!vState.stuck) {
            if (vState.target) return;
            this._botWalkTarget = null;
            const leg = this._botLeg;
            if (target.kind !== 'location' || !this._isObstacleEvent(target.name)) return;
            const cell = leg?.aim?.at ?? cellOfPlace(target.name, this.world); // a walk that Stop ended is not there
            if (cell?.x !== vState.player_pos?.x || cell?.y !== vState.player_pos?.y) return;
            this._askIfOpened(target.name, () => this._botLeg === leg, (reason) => {
                if (reason) eventBus.publish(PLAYBACK_WALK_FAILED_EVENT, { substrate: 'maze', target, reason }, 'mazeRoom');
            });
            return;
        }
        this._botWalkTarget = null;
        const blocked = [...(vState.log ?? [])].reverse().find((e) => e?.type === 'blocked');
        eventBus.publish(PLAYBACK_WALK_FAILED_EVENT, {
            substrate: 'maze',
            target,
            reason: blocked?.description ?? 'the Maze Room walker is stuck',
            ...(blocked?.reason === 'unreachable' ? { noPath: true } : {}), // no way from here, not a step or a gate that refused
        }, 'mazeRoom');
    }

    _chainExploreOrComplete() {
        const next = this._resolveButtonExploreTarget();
        if (next?.alreadyComplete && this._visualizer?.hasOpenCheck?.()) {
            const action = this._loopsDrivenAction;
            this._visualizer.waitForAp({
                resume: () => { if (this._loopsDrivenAction === action) this._chainExploreOrComplete(); },
                ended: () => {
                    if (!action || this._loopsDrivenAction !== action) return;
                    this._clearLoopsDrivenTracking();
                    this._publishLoopsCompleted(false);
                },
            });
            return;
        }
        if (next?.alreadyComplete) {
            this._mazeQueue?.drainPending();
            this._clearLoopsDrivenTracking();
            this._publishLoopsCompleted(true);
            return;
        }
        if (!next || !this._visualizer) {
            // Defensive: treat as success rather than parking the queue.
            this._mazeQueue?.drainPending();
            this._clearLoopsDrivenTracking();
            this._publishLoopsCompleted(true);
            return;
        }
        // Explore chains multiple legs through the visualizer; populate
        // the queue with the next leg's moves so the icon row shows
        // the upcoming path. (No locationCheck terminator — explore
        // doesn't end at a specific location.)
        const startPos = this.state?.player_pos ?? { x: 0, y: 0 };
        const planned = !this._plansByStates() ? null : next.inputs ? next : this._statePlanner()({ kind: 'tile', x: next.x, y: next.y });
        const path = planned ? null : findPath(
            withShutSides(this.world, this._chestNames),
            { x: startPos.x, y: startPos.y },
            { kind: 'tile', x: next.x, y: next.y },
            { hazards: this.world?.hazards, allowWait: true },
        );
        if (planned) {
            this._appendEntries(inputsToEntries(planned.inputs));
        } else if (path && Array.isArray(path.steps) && path.steps.length >= 2) {
            const moves = stepsToActions(path.steps);
            this._appendEntries(moves);
        }
        this._goalsFrom = 'queue';
        this._visualizer.walkToTile({ x: next.x, y: next.y, name: null, inputs: next.inputs });
        this._ensureVisualizerPlaying();
    }

    _renderPlaybackBar() {
        if (!this._playbackBar) {
            this._playbackBar = new PlaybackControlBar({
                label: 'Playback',
                actions: {
                    // sdc-maze-cover-input: the bar's walk buttons are refused while pending (the visualizer walks
                    // the region and picks things up).
                    instant: () => this._playByHand('instant'),
                    step:    () => this._playByHand('step'),
                    play:    (rateHz) => this._playByHand('play', rateHz),
                    stop:    () => this._stopWalk(),
                    reset:   () => this._onPlaybackResetClick(),
                    setRate: (rateHz) => this._visualizer?.setRate(rateHz),
                },
            });
            const reset = this._playbackResetButton();
            if (reset) reset.title = 'Forget what ▶ has done here (you stay where you are)';
        }
        // Reflect visualizer state on every render so the buttons +
        // status line stay in sync after each tick.
        const vState = this._visualizer?.getState();
        if (this._playbackBar) {
            const status = this._buildPlaybackStatus(vState);
            this._playbackBar.setStatus(status);
            this._greyPlaybackReset();
        }
        const wrapper = document.createElement('div');
        wrapper.className = 'maze-room-playback';
        const el = this._playbackBar.getElement();
        if (el) wrapper.appendChild(el);
        return wrapper;
    }

    /** The shared bar's ↺, which is this panel's alone (the Playback Bot takes it out of its bar); null without a page. */
    _playbackResetButton() {
        return this._playbackBar?.getElement?.()?.querySelector?.('.playback-control-bar-button-reset') ?? null;
    }

    /** The bar's buttons, from what moves the player now. Also called where nothing is drawn. */
    _greyPlaybackReset() {
        const state = this._visualizer?.getState();
        this._playbackBar?.setRunning(!!state?.running || !!state?.waiting); // greys ▶ or Stop
        const reset = this._playbackResetButton();
        if (reset) reset.disabled = this._playerIsMoved();
        const held = this._heldByLoops();
        for (const name of ['instant', 'step', 'play', 'stop']) {
            const button = this._playbackBar?.getElement?.()?.querySelector?.(`.playback-control-bar-button-${name}`);
            if (button) button.disabled = held || (button.disabled && (name === 'play' || name === 'stop'));
        }
    }

    /**
     * Renders the maze action queue: a Cavernous-2-style horizontal
     * icon row showing queued actions, a status line, and a
     * Clear button. Lives under Playback controls (see render()).
     *
     * Icon click sets the edit cursor BEFORE that icon (subsequent
     * keypresses insert there rather than appending). The trailing
     * empty slot clears the cursor back to tail / null. Done actions
     * are visually faded; the next-to-run action is highlighted.
     *
     * Backspace deletes the action just before the cursor — handled
     * directly in _handleKeydown rather than via a button, mirroring
     * Cavernous's `B` convention.
     */
    _renderActionQueue() {
        const wrap = document.createElement('div');
        wrap.className = 'maze-room-queue';

        const snap = this._mazeQueue.snapshot();
        const entries = snap.entries;
        const editCursor = this._editCursor;
        const pending = entries.length - snap.cursor;
        // Read-only mode: loops queue is driving the walk. User edits
        // would race the visualizer's execution. Replay buttons hide
        // for the same reason — can't start a replay mid-loop-walk.
        const readOnly = !!this._loopsDrivenAction;

        const status = document.createElement('div');
        status.className = 'maze-room-queue-status';
        if (readOnly) {
            const verb = this._loopsDrivenAction?.type ?? 'loops';
            status.textContent
                = `Loops driving — ${verb} (${pending} pending of ${entries.length})`;
        } else if (entries.length === 0) {
            status.textContent = 'Empty — press a movement key or Space to wait.';
        } else {
            const cursorText = editCursor !== null ? ` · cursor @ ${editCursor}` : '';
            status.textContent
                = `${entries.length} action${entries.length === 1 ? '' : 's'}`
                + ` · ${pending} pending${cursorText}`;
        }
        wrap.appendChild(status);

        // R2: the reason the last entry was refused (a bumped wall, or the
        // entry a replay stopped on). Cleared on region entry.
        if (this._queueRefusal) {
            const refusal = document.createElement('div');
            refusal.className = 'maze-room-queue-refusal';
            refusal.textContent = `Refused: ${this._queueRefusal}`;
            wrap.appendChild(refusal);
        }

        const row = document.createElement('div');
        row.className = 'maze-room-queue-row'
            + (readOnly ? ' is-read-only' : '');
        for (let i = 0; i < entries.length; i++) {
            if (!readOnly && editCursor === i) {
                row.appendChild(this._renderQueueCursor());
            }
            row.appendChild(this._renderQueueIcon(entries[i], i, snap.cursor, readOnly));
        }
        if (!readOnly && editCursor !== null && editCursor === entries.length) {
            row.appendChild(this._renderQueueCursor());
        }
        // Trailing click region: clicking here clears the cursor.
        // Disabled (non-interactive) while loops is driving.
        const tailSlot = document.createElement('div');
        tailSlot.className = 'maze-room-queue-tail-slot';
        if (!readOnly) {
            tailSlot.title = 'Click to insert at tail (clear cursor)';
            tailSlot.addEventListener('click', () => {
                this._setEditCursor(null);
                this.render();
                this.rootElement?.focus();
            });
        }
        row.appendChild(tailSlot);
        wrap.appendChild(row);

        const controls = document.createElement('div');
        controls.className = 'maze-room-queue-controls';
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'maze-room-queue-clear';
        clearBtn.textContent = 'Clear pending';
        clearBtn.disabled = readOnly || pending === 0;
        clearBtn.addEventListener('click', () => {
            this._clearPendingEntries();
            this.render();
            this.rootElement?.focus();
        });
        controls.appendChild(clearBtn);

        if (this._replayDriver) {
            const stopBtn = document.createElement('button');
            stopBtn.type = 'button';
            stopBtn.className = 'maze-room-queue-clear';
            stopBtn.textContent = 'Stop replay';
            stopBtn.addEventListener('click', () => {
                this._playerStopsReplay();
                this.render();
                this.rootElement?.focus();
            });
            controls.appendChild(stopBtn);
        }
        wrap.appendChild(controls);
        // The item-action buttons live on the status line (_renderStatusLine).

        // Replay buttons for each saved best-queue matching the current
        // (region, arrivedFromExitId). Hidden when nothing's saved or
        // when loops is driving (can't start a replay mid-walk).
        const replayables = readOnly ? [] : this._getReplayableTargets();
        if (replayables.length > 0) {
            const replayWrap = document.createElement('div');
            replayWrap.className = 'maze-room-queue-replay';
            const label = document.createElement('div');
            label.className = 'maze-room-queue-replay-label';
            label.textContent = 'Saved best paths from here:';
            replayWrap.appendChild(label);
            const replayRow = document.createElement('div');
            replayRow.className = 'maze-room-queue-replay-buttons';
            for (const entry of replayables) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'maze-room-queue-replay-button';
                btn.textContent
                    = `${entry.label}  (cost ${entry.totalCost.toFixed(1)}, ${entry.actionCount} actions)`;
                btn.title = 'Load and play this saved queue';
                btn.addEventListener('click', () => {
                    this._replayBestPath(entry.key);
                });
                replayRow.appendChild(btn);
            }
            replayWrap.appendChild(replayRow);
            wrap.appendChild(replayWrap);
        }

        return wrap;
    }

    /**
     * ⛓ ITEM ACTIONS — the turn buttons and one button per `action_lib` entry
     * (labelled with its key), only on an item-action world. A click is the
     * same press as the key (`_pressEntry`), greyed out during an automatic
     * walk. `null` on every other world.
     */
    _renderItemActionButtons() {
        const lib = this.world?.actionLib;
        if (!lib || Object.keys(lib).length === 0) return null;
        const row = document.createElement('div');
        row.className = 'maze-room-item-actions';
        const add = (text, title, spec) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'maze-room-item-action';
            btn.textContent = text;
            btn.title = title;
            btn.disabled = this._walkUnderWay();
            btn.addEventListener('click', () => {
                this._pressEntry(spec);
                this.rootElement?.focus();
            });
            row.appendChild(btn);
        };
        for (const [dir, glyph] of [['N', '⇡'], ['W', '⇠'], ['S', '⇣'], ['E', '⇢']]) {
            add(glyph, `turn ${dir} (Shift+arrow)`, turnEntry(dir));
        }
        const keyOf = Object.fromEntries(Object.entries(useKeyBindings(lib)).map(([k, id]) => [id, k]));
        for (const id of Object.keys(lib).sort()) {
            const key = keyOf[id];
            add(key ? `${key.toUpperCase()}: ${id}` : id,
                `use ${id}${lib[id].item ? ` (needs ${lib[id].item})` : ''}`, useEntry(id));
        }
        if (this.state?.facing) {
            const facing = document.createElement('span');
            facing.className = 'maze-room-item-facing';
            facing.textContent = `facing ${this.state.facing}`;
            row.appendChild(facing);
        }
        return row;
    }

    _renderQueueCursor() {
        const el = document.createElement('div');
        el.className = 'maze-room-queue-cursor';
        el.setAttribute('aria-hidden', 'true');
        return el;
    }

    /**
     * One icon: its sign and its words are those of a saved queue in the Loops
     * panel (`mazeLoopQueue.js`).
     *
     * @param {object} entry - a frozen `snapshot()` entry (carries `status`)
     * @param {number} index
     * @param {number} queueCursor - snapshot cursor (the next entry to run)
     * @param {boolean} readOnly
     */
    _renderQueueIcon(entry, index, queueCursor, readOnly = false) {
        const el = document.createElement('div');
        const state = entry.status?.state;
        const isDone = index < queueCursor;
        const isFailed = state === ActionState.FAILED;
        const isNext = !isDone && index === queueCursor;
        el.className = 'maze-room-queue-icon'
            + (isDone ? ' is-done' : ' is-pending')
            + (isFailed ? ' is-failed' : '')
            + (isNext ? ' is-next' : '');
        el.dataset.index = String(index);

        el.textContent = mazeActionSign(entry);
        const suffix = isFailed ? ', refused' : (isDone ? ', done' : '');
        el.title = `${mazeActionTitle(entry)} (#${index}${suffix})`
            + (isFailed && entry.status?.error ? ` — ${entry.status.error}` : '');

        if (!isDone && !readOnly) {
            // Click sets edit cursor BEFORE this icon. Done actions
            // are non-interactive (the cursor can't enter the done
            // region anyway — _setEditCursor clamps to the queue cursor).
            // Loops-driving (read-only) blocks edits to prevent
            // racing the visualizer.
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                this._setEditCursor(index);
                this.render();
                this.rootElement?.focus();
            });
        }
        return el;
    }

    _renderPlaybackLogSection() {
        const wrap = document.createElement('div');
        wrap.className = 'maze-room-playback-log-section';
        const vState = this._visualizer?.getState();
        if (!vState || !this.world) {
            wrap.style.display = 'none';
            return wrap;
        }
        wrap.appendChild(this._renderPlaybackLog(vState));
        return wrap;
    }

    _buildPlaybackStatus(vState) {
        if (!vState) return '';
        if (vState.stuck) return 'Stuck. Press ↺, then ▶, to try again from here, or Reset Player to start the room again.';
        if (vState.completed) return 'Done.';
        if (vState.waiting) return 'Waiting for Archipelago to answer a check…';
        if (vState.target) {
            return `seeking ${vState.target.kind}: ${vState.target.name} at (${vState.target.x},${vState.target.y})`;
        }
        if (vState.running) return 'Running…';
        return 'Idle. Press Step or Play to walk the region.';
    }

    _renderPlaybackLog(vState) {
        const wrap = document.createElement('div');
        wrap.className = 'maze-room-playback-log';

        const log = vState?.log ?? [];
        if (log.length === 0) {
            const hint = document.createElement('div');
            hint.className = 'maze-room-hint';
            hint.textContent = 'Step log will appear here.';
            wrap.appendChild(hint);
            return wrap;
        }

        // Show only the most recent entries to keep the panel tight.
        const TAIL = 40;
        const tail = log.slice(-TAIL);
        for (const entry of tail) {
            const row = document.createElement('div');
            row.className = `maze-room-playback-log-entry maze-room-playback-log-${entry.type}`;
            row.textContent = formatLogEntry(entry);
            wrap.appendChild(row);
        }
        if (log.length > TAIL) {
            const more = document.createElement('div');
            more.className = 'maze-room-hint';
            more.textContent = `(${log.length - TAIL} earlier entries hidden)`;
            wrap.insertBefore(more, wrap.firstChild);
        }
        return wrap;
    }

    // --- Rules (paths-and-obstacles) ---

    _renderRules() {
        const container = document.createElement('div');
        container.className = 'maze-room-rules-container';
        if (!this.world) {
            container.style.display = 'none';
            return container;
        }

        // ⛓ maze-keypress-latency — the readout is computed only while a
        // block is OPEN, once per world (see _rulesReadoutData). It used to
        // run the whole extraction + compile on every render, i.e. every
        // keypress, for JSON inside a closed <details>: measured ~97% of a
        // Seedling-room press (hundreds of ms).
        container.appendChild(this._renderJsonBlock(
            'extracted',
            'Paths & obstacles (extracted)',
            () => this._rulesReadoutData().extracted,
        ));
        container.appendChild(this._renderJsonBlock(
            'compiled',
            'Compiled rules (Rule Builder JSON)',
            () => this._rulesReadoutData().compiled,
        ));
        return container;
    }

    /**
     * The rules readout for the current world, computed on first use and
     * kept until the world object changes or `_invalidateRulesReadout()`
     * (an edit mutates the world in place, so identity alone cannot see it).
     */
    _rulesReadoutData() {
        const cached = this._rulesReadout;
        if (cached && cached.world === this.world) return cached;
        this._rulesReadout = { world: this.world, ...this._computeRulesReadout() };
        return this._rulesReadout;
    }

    _computeRulesReadout() {
        const extracted = keptExtraction(this.world);
        const compiled = compileRegion(extracted, {
            obstacleLib: this.world.obstacleLib ?? DEFAULT_OBSTACLES,
        });
        return { extracted, compiled };
    }

    _invalidateRulesReadout() { this._rulesReadout = null; }

    /**
     * One collapsible JSON block. `getData` runs only while the block is
     * open; which blocks are open is kept on the panel, so a re-render
     * (every keypress) no longer closes an opened one.
     */
    _renderJsonBlock(key, title, getData) {
        const section = document.createElement('details');
        section.className = 'maze-room-rules';

        const summary = document.createElement('summary');
        summary.textContent = title;
        section.appendChild(summary);

        let json = null;
        const fill = () => {
            if (json !== null) return;
            json = JSON.stringify(getData(), null, 2);

            const btnRow = document.createElement('div');
            btnRow.className = 'maze-room-btn-row';
            const copyBtn = document.createElement('button');
            copyBtn.className = 'maze-room-btn';
            copyBtn.textContent = 'Copy JSON';
            copyBtn.addEventListener('click', (e) => {
                e.preventDefault();
                // Fall back to the legacy execCommand path if clipboard API
                // isn't available — some embedded contexts (iframes without
                // focus, older browsers) don't expose navigator.clipboard.
                if (navigator.clipboard?.writeText) {
                    navigator.clipboard.writeText(json)
                        .then(() => { copyBtn.textContent = 'Copied'; setTimeout(() => { copyBtn.textContent = 'Copy JSON'; }, 1200); })
                        .catch(() => { copyBtn.textContent = 'Copy failed'; });
                } else {
                    const ta = document.createElement('textarea');
                    ta.value = json;
                    document.body.appendChild(ta);
                    ta.select();
                    try { document.execCommand('copy'); copyBtn.textContent = 'Copied'; setTimeout(() => { copyBtn.textContent = 'Copy JSON'; }, 1200); }
                    catch (err) { copyBtn.textContent = 'Copy failed'; }
                    document.body.removeChild(ta);
                }
            });
            btnRow.appendChild(copyBtn);
            section.appendChild(btnRow);

            const pre = document.createElement('pre');
            pre.className = 'maze-room-rules-json';
            pre.textContent = json;
            section.appendChild(pre);
        };

        if (this._openRulesBlocks.has(key)) {
            section.open = true;
            fill();
        }
        section.addEventListener('toggle', () => {
            if (section.open) {
                this._openRulesBlocks.add(key);
                fill();
            } else {
                this._openRulesBlocks.delete(key);
            }
        });
        return section;
    }

    // --- Canvas rendering ---

    _renderMaze() {
        const section = document.createElement('div');
        section.className = 'maze-room-canvas-wrap';

        // The view row (_renderViewToggles) sits UNDER the map, in _renderNow.
        if (!this.world) {
            const hint = document.createElement('div');
            hint.className = 'maze-room-hint';
            hint.textContent = 'Load a world. Use arrow keys or WASD to play.';
            section.appendChild(hint);
            return section;
        }

        const canvas = document.createElement('canvas');
        canvas.className = 'maze-room-canvas';
        const seedlingSkin = this._seedlingSkinView();
        const tilePx = seedlingSkin ? SEEDLING_CELL_PX : TILE_PX;
        canvas.width = this.world.width * tilePx;
        canvas.height = this.world.height * tilePx;
        this._drawWorld(canvas, seedlingSkin);
        section.appendChild(canvas);
        return section;
    }

    /** Before a room's first edit: keep its unedited tiles for the Seedling art. */
    _noteSeedlingBaseTiles(world) {
        if (world?.tiles && !this._seedlingBaseTiles.has(world)) {
            this._seedlingBaseTiles.set(world, Int8Array.from(world.tiles));
        }
    }

    /** After a change to this.world in place: the cached readout is stale, and the Verifier re-runs. */
    _afterRoomEdit() {
        this._invalidateRulesReadout();
        this._runVerifier();
    }

    /**
     * ⛓ maze panel redesign S4 — the room the Maze Lab door (`mazeLoadedRoomDoor.js`) opens: the world being played, its
     * region, the checks made, and the loaded rules and slot. Null with no world or no region (a stand-alone generated maze).
     */
    loadedRoomForLab() {
        if (!this.world || !this.currentRegionId) return null;
        return { world: this.world, regionId: this.currentRegionId, checked: this._currentCheckedLocations(), ...this._loadedRules() };
    }

    /**
     * ⛓ maze panel redesign S4 — the Maze Lab door's save: `world` (the
     * warehouse's object the door opened) takes `next`'s fields IN PLACE, so the room keeps its identity and the player,
     * fog and inventory (`this.state`) are untouched. The readout and Verifier refresh when it is the room on screen.
     */
    adoptRoomFromLab(world, next) {
        if (!world || typeof world !== 'object' || !next || typeof next !== 'object') return false;
        this._noteSeedlingBaseTiles(world);
        for (const key of Object.keys(world)) if (!(key in next)) delete world[key];
        Object.assign(world, next);
        if (world === this.world) {
            this._afterRoomEdit();
            this.render();
        }
        return true;
    }

    /** Does the loaded world still hold this room object? The Maze Lab door asks at CLOSE. */
    holdsLoadedWorld(world) {
        return this._worldsInPlay().includes(world);
    }

    /** The room objects of the loaded world. */
    _worldsInPlay() {
        const regions = centralRegistry.getPublicFunction?.('procgenPlayer', 'getWarehouse')?.()?.regions;
        return [...(regions?.values?.() ?? [])].map((entry) => entry.world);
    }

    _runVerifier() {
        if (!this.world) {
            this._verifierResult = null;
            return;
        }
        try {
            const { compiled } = this._rulesReadoutData();
            const falseRules = countFalseRules(compiled);
            this._verifierResult = {
                compiled,
                falseRules,
                exits: compiled.exits ?? [],
                locations: compiled.locations ?? [],
            };
        } catch (err) {
            this._verifierResult = { error: err?.message ?? String(err) };
        }
    }

    _renderVerifier() {
        const wrap = document.createElement('div');
        wrap.className = 'maze-room-verifier';

        const header = document.createElement('div');
        header.className = 'maze-room-verifier-header';
        const title = document.createElement('div');
        title.className = 'maze-room-section-title';
        title.textContent = 'Verifier';
        header.appendChild(title);

        const rerunBtn = document.createElement('button');
        rerunBtn.type = 'button';
        rerunBtn.className = 'maze-room-btn';
        rerunBtn.textContent = 'Rerun';
        rerunBtn.addEventListener('click', () => {
            this._runVerifier();
            this.render();
        });
        header.appendChild(rerunBtn);
        wrap.appendChild(header);

        const result = this._verifierResult;
        if (!result) {
            const hint = document.createElement('div');
            hint.className = 'maze-room-hint';
            hint.textContent = 'Press Rerun to check this room.';
            wrap.appendChild(hint);
            return wrap;
        }
        if (result.error) {
            const err = document.createElement('div');
            err.className = 'maze-room-verifier-error';
            err.textContent = `Error: ${result.error}`;
            wrap.appendChild(err);
            return wrap;
        }

        const summary = document.createElement('div');
        summary.className = 'maze-room-verifier-summary';
        const exitsCount = result.exits.length;
        const locsCount = result.locations.length;
        const falseCount = result.falseRules;
        if (falseCount > 0) summary.classList.add('has-false-rules');
        summary.textContent = `${exitsCount} exits, ${locsCount} locations · ${falseCount} False_ rule${falseCount === 1 ? '' : 's'}`;
        wrap.appendChild(summary);

        if (falseCount > 0) {
            const banner = document.createElement('div');
            banner.className = 'maze-room-verifier-banner';
            banner.textContent = '⚠ Unreachable exit/location detected. Path extractor returned no walkable paths from the entrance.';
            wrap.appendChild(banner);
        }

        wrap.appendChild(this._renderVerifierEntries('Exits', result.exits));
        wrap.appendChild(this._renderVerifierEntries('Locations', result.locations));
        return wrap;
    }

    _renderVerifierEntries(label, entries) {
        const section = document.createElement('div');
        section.className = 'maze-room-verifier-entries';
        const heading = document.createElement('div');
        heading.className = 'maze-room-verifier-entries-heading';
        heading.textContent = `${label}:`;
        section.appendChild(heading);

        if (!entries || entries.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'maze-room-hint';
            empty.textContent = '(none)';
            section.appendChild(empty);
            return section;
        }

        for (const entry of entries) {
            const row = document.createElement('div');
            row.className = 'maze-room-verifier-entry';
            const name = entry.global_name ?? entry.id ?? '?';
            const ruleStr = describeRule(entry.rule);
            const isFalse = isFalseRule(entry.rule);
            if (isFalse) row.classList.add('is-false');
            row.textContent = `${name} — ${ruleStr}`;
            section.appendChild(row);
        }
        return section;
    }

    _renderViewToggles() {
        const row = document.createElement('div');
        row.className = 'maze-room-view-toggles';

        const fogLabel = document.createElement('label');
        fogLabel.className = 'maze-room-view-toggle';
        const fogInput = document.createElement('input');
        fogInput.type = 'checkbox';
        fogInput.checked = this.fogEnabled;
        fogInput.addEventListener('change', () => {
            this.fogEnabled = fogInput.checked;
            this._saveViewSettings();
            if (this.fogEnabled) {
                // Toggling fog ON keeps the existing seen-set, but
                // also reveals the player's current tile + 4-coord-
                // adjacent so the player isn't blacked into a
                // single-tile pocket. Anything previously explored
                // stays visible; everything else fogs out.
                if (this.state) {
                    this._expandFogVisibility(this._computeVisibleAt(this.state.player_pos));
                }
            } else {
                // Toggling fog OFF reveals the current region in
                // full, matching the "fog off = all-on-entry"
                // semantics. Items and exits that haven't been
                // discovered yet under fog get marked discovered
                // now, so the discovery-mode filter (if on) doesn't
                // keep hiding them. Other regions the player
                // visited under fog stay partially discovered — they
                // get fully discovered next time the player walks
                // into them with fog off.
                this._discoverEverythingInRegion();
            }
            this.render();
        });
        fogLabel.appendChild(fogInput);
        fogLabel.appendChild(document.createTextNode(' Fog of war'));
        row.appendChild(fogLabel);

        // Explore lives in "Play this room".

        // ⛓ SEEDLING ART — shown only for a Seedling-atlas world; every other
        // world's row is unchanged.
        if (this._seedlingSkin()) {
            const artLabel = document.createElement('label');
            artLabel.className = 'maze-room-view-toggle';
            artLabel.dataset.toggle = 'seedling-art';
            const art = this._seedlingArt;
            artLabel.title = art?.status === 'failed'
                ? `The Seedling art did not load: ${art.error}`
                : (art?.credit || 'The level drawn in the Seedling graphics');
            const artInput = document.createElement('input');
            artInput.type = 'checkbox';
            artInput.checked = this.seedlingArtEnabled;
            artInput.addEventListener('change', () => {
                this.seedlingArtEnabled = artInput.checked;
                this._saveViewSettings();
                this.render();
            });
            artLabel.appendChild(artInput);
            artLabel.appendChild(document.createTextNode(
                art?.status === 'failed' ? ' Seedling art (failed)' : ' Seedling art'));
            row.appendChild(artLabel);
        }

        return row;
    }

    /**
     * ⚖ RULING 1 — `{level}` when the loaded world is a Seedling-atlas world:
     * the loaded slot's `region_atlas.game` is `seedling` and the world carries
     * its atlas `level` (`world.atlas`). Never by preset name. Null otherwise,
     * including when no rules are loaded.
     */
    _seedlingSkin() {
        if (!this.world?.atlas) return null;
        try {
            const { rules, player } = this._loadedRules();
            return seedlingSkinFor(this.world, regionAtlasOf(rules, player));
        } catch (err) {
            return null;
        }
    }

    /** The room `world` as the loaded document has it (its own items, not the placed ones): what a recording's digest is of. */
    _documentLevel(world, regionId) {
        const { rules, player } = this._loadedRules();
        return worldWithOwnItems(world, rules, player ?? '1', regionId);
    }

    /** The loaded rules and slot: the panel's own copy of the last load, else stateManager's catch-up. */
    _loadedRules() {
        if (this._cachedRulesData) return { rules: this._cachedRulesData, player: this._cachedRulesPlayer ?? null };
        const payload = getLastRawJsonData?.();
        return { rules: rulesOfRawPayload(payload), player: playerOfRawPayload(payload) };
    }

    /**
     * The `seedlingSkin` view field: null (draw as today) unless the world is
     * a Seedling world, the toggle is on, and the art and map have loaded. The
     * first ask starts the load and re-renders once when it lands. The room is
     * baked once per world object AND `seedlingLayerKey` (play never changes
     * it: what the maze models is drawn by the maze; an in-place EDIT does, and
     * rebakes — maze-seedling-art-2), so a render costs one blit.
     */
    _seedlingSkinView() {
        if (!this.seedlingArtEnabled) return null;
        const skin = this._seedlingSkin();
        if (!skin) return null;
        if (!this._seedlingArt) this._startSeedlingArtLoad();
        const loaded = this._seedlingArt;
        if (loaded?.status !== 'ready') return null;
        const baseTiles = this._seedlingBaseTiles.get(this.world) ?? null;
        const key = seedlingLayerKey(this.world, skin.level, baseTiles);
        const hit = this._seedlingLayers.get(this.world);
        if (hit && hit.art === loaded.art && hit.key === key) {
            this._seedlingLayerStats.hits += 1;
            return hit.view;
        }
        let baked;
        try {
            baked = bakeSeedlingLayer({
                newCanvas: (w, h) => {
                    const c = document.createElement('canvas');
                    c.width = w;
                    c.height = h;
                    return c;
                },
                mapDoc: loaded.mapDoc, level: skin.level, mazeWorld: this.world,
                art: loaded.art, images: loaded.images, cellPx: SEEDLING_CELL_PX, baseTiles,
            });
        } catch (err) {
            console.error(`[mazeRoom] Seedling art: level ${skin.level} not drawn — ${err.message}`);
            this._seedlingLayers.set(this.world, { art: loaded.art, key, view: null, error: err.message });
            return null;
        }
        const view = Object.freeze({ layer: baked.canvas, markerAlpha: SEEDLING_MARKER_ALPHA });
        this._seedlingLayers.set(this.world, { art: loaded.art, key, view, counts: baked.counts, census: baked.census });
        this._seedlingLayerStats.builds += 1;
        this._seedlingLayerStats.last = { level: skin.level, ops: baked.ops, edits: baked.edits, ...baked.counts };
        return view;
    }

    _startSeedlingArtLoad() {
        this._seedlingArt = { status: 'loading' };
        const { rules, player } = this._loadedRules();
        const { path } = mapDocumentPath(rules, player);
        const mapUrl = new URL(path, document.baseURI).href;
        const map = fetch(mapUrl, { cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${path}: HTTP ${r.status}`))));
        Promise.all([loadSeedlingArt(), map]).then(([{ art, images, failed, credit }, mapDoc]) => {
            if (failed.length) console.warn(`[mazeRoom] Seedling art: ${failed.length} sheet(s) failed (drawn as rectangles): ${failed.join('; ')}`);
            this._seedlingArt = { status: 'ready', art, images, failed, credit, mapDoc, mapPath: path };
        }, (err) => {
            console.error(`[mazeRoom] Seedling art did not load: ${err.message}`);
            this._seedlingArt = { status: 'failed', error: err.message };
        }).then(() => this.render());
    }

    /** What the in-app row reads: the load, the sheets decoded and the baked layer's builds/hits. */
    getSeedlingArtStatus() {
        const a = this._seedlingArt;
        return {
            skin: this._seedlingSkin(),
            enabled: this.seedlingArtEnabled,
            status: a?.status ?? 'idle',
            error: a?.error ?? null,
            sheets: a?.images?.size ?? 0,
            failedSheets: a?.failed?.length ?? 0,
            mapPath: a?.mapPath ?? null,
            ...this._seedlingLayerStats,
        };
    }

    /**
     * Direct-explore entry point bound to the Explore button. Drives
     * the same closestUnexplored autopath the queue's customAction
     * delegation uses, but with a separate `_directExploreActive` flag
     * so _onVisualizerChange's chain logic and the queue's completion
     * protocol stay independent.
     */
    _onExploreButtonClick() {
        if (!this.world) return;
        if (this._inputBlockedByRulesPending()) { this._refuseForRulesPending(); return; }
        // Don't double-fire on top of an in-progress explore (direct or
        // queue-driven).
        if (this._directExploreActive || this._loopsDrivenAction || this._nesTakesTheRoom()) return;
        // Need a state with a player position. createState() seeds
        // state.player_pos; _adoptLoadedRegion seeds it
        // for procgen playback. Bail with a message in the unlikely
        // case neither has run.
        if (!this.state?.player_pos) return;
        this._directExploreActive = true;
        this.message = EXPLORING;
        this.render();
        this._chainDirectExplore();
    }

    /**
     * Resolve the next explore leg and either walk it or finish.
     * Mirrors _chainExploreOrComplete's shape but uses the direct
     * flag instead of publishing to the loops queue.
     */
    _chainDirectExplore() {
        if (!this._directExploreActive) return;
        const next = this._resolveButtonExploreTarget();
        if (next?.alreadyComplete && this._visualizer?.hasOpenCheck?.()) {
            this._visualizer.waitForAp({
                resume: () => this._chainDirectExplore(),
                ended: () => { this._directExploreActive = false; },
            });
            return;
        }
        if (next?.alreadyComplete) {
            this._directExploreActive = false;
            this.message = next.gaveUp ? 'The maze stopped exploring: the search for unseen tiles took too long.' : 'Explore complete: no reachable un-seen tiles.';
            // The clock that ran for the last leg has nothing left to do; one that runs for another walk goes on.
            if (this._visualizer?.isRunning() && !this._visualizer.isWalking()) this._visualizer.stop();
            this.render();
            return;
        }
        if (!next || !this._visualizer) {
            this._directExploreActive = false;
            this.render();
            return;
        }
        this._goalsFrom = 'explore';
        this._visualizer.leaveDone();
        this._visualizer.walkToTile({ x: next.x, y: next.y, name: null, inputs: next.inputs });
        // walkToTile plans the path; we have to start the clock so
        // _tick actually fires through the plan.
        this._ensureVisualizerPlaying();
    }

    /**
     * ⛓⛓⛓ THE ADAPTER — CONSTRUCTIVE-MODE slice 3 (⚖ kickoff §3.5).
     *
     * The ~270 lines that used to live here are now `mazeRoomRender.drawWorld`,
     * because the maze lab page draws the same worlds and two renderers would
     * be two pictures of one level. ⛔ Everything this method does is BUILD THE
     * VIEW: each `this.*` the body read is now a named field, and the whole
     * point of that list is that a page which has no panel can still supply it.
     *
     * ⚠ `isConsumableCollected` CLOSES OVER `currentRegionId` here rather than
     * taking it as a field. The visualizer's probe is keyed by region and a
     * standalone page has no regions at all, so the region id is a PANEL fact
     * and belongs on the panel's side of the seam — the renderer only ever
     * needs the answer for a cell.
     *
     * The pixel gate is `mazeRoomRender.test.js`: an ordered draw-op log,
     * captured from THIS method before the extraction, compared against both
     * this adapter and a direct `drawWorld` call.
     */
    /**
     * ⛓ CONTENT SETS R2b — the world's effective content stack for the maze's ART: the maze entry's default pack (if
     * it declares one) then the loaded slot's recorded `procgen_metadata[p].content` (⚠ a per-player map), through
     * `worldContent.effectiveContentStack` — the one stack rule, so a later pack wins per key by `mergeKeyed`. The
     * substrate set is the maze alone, as the region job's `attachJobContent` reads it (`[args.substrate]`).
     * ⛓ GEN-2 — and the slot's recorded "what exists" packs (`procgen_metadata[p].exists`), under the content, as the
     * one stack rule orders them: a tile kind the generator placed from such a pack draws from its art.
     */
    _tileArtStack() {
        let content = [];
        let exists = [];
        if (Array.isArray(this._tileArtContentOverride)) {
            return effectiveContentStack({ substrateIds: [substrateRegistryEntry.id], content: this._tileArtContentOverride });
        }
        try {
            const { rules, player } = this._loadedRules();
            if (rules && player !== null && player !== undefined) {
                content = documentContentOf(rules, player);
                exists = documentWorldSettingsOf(rules, player)[RECORDED_EXISTS_KEY];
            }
        } catch (err) {
            console.warn(`[mazeRoom] tile art: the world's content list is unreadable (${err.message}); drawing without it`);
        }
        return effectiveContentStack({ substrateIds: [substrateRegistryEntry.id], exists, content });
    }

    /**
     * The `tileArt` view field: `{art, images}` once the world's stack has art for a maze key, else null (draw as
     * today). ⛔ Never for a Seedling-atlas world (`_seedlingSkin()` answers a level): the Seedling skin draws there,
     * with its toggle on or off, and this seam is not used. An empty stack resolves at once and reads nothing; a
     * non-empty one loads once per stack and re-renders when it lands (only if it brought art).
     */
    _tileArtView() {
        if (this._seedlingSkin()) return null;
        const stack = this._tileArtStack();
        const key = stack.join(',');
        if (this._tileArt?.key !== key) {
            if (stack.length === 0) {
                this._tileArt = { status: 'ready', key, tileArt: null, keyed: {}, failed: [] };
            } else {
                this._startTileArtLoad(stack, key);
            }
        }
        return this._tileArt.status === 'ready' ? this._tileArt.tileArt : null;
    }

    _currentTileArtIo() {
        return this._tileArtIo ?? { ...browserPackIo(), decode: browserDecoder(), rasterise: browserRasteriser() };
    }

    _startTileArtLoad(stack, key) {
        this._tileArt = { status: 'loading', key, tileArt: null, keyed: {}, failed: [] };
        const io = this._currentTileArtIo();
        // R5: the maze's roles, so the load also resolves each concept gate's and item's art key.
        loadMazeTileArt(stack, { contentRoles: substrateRegistryEntry.contentRoles ?? null, ...io }).then((loaded) => {
            if (this._tileArt?.key !== key) return;
            if (loaded.failed.length) console.warn(`[mazeRoom] tile art: ${loaded.failed.length} sheet(s) failed (drawn in the maze's own colours): ${loaded.failed.join('; ')}`);
            this._tileArt = { status: 'ready', key, ...loaded };
            // ⛓ TILE-3: a world with placed tile kinds redraws once the stack's declared kinds are known, art or not.
            if (loaded.tileArt || this._tileKindsShown()) this.render();
        }, (err) => {
            if (this._tileArt?.key !== key) return;
            console.error(`[mazeRoom] tile art did not load (drawn in the maze's own colours): ${err.message}`);
            this._tileArt = { status: 'failed', key, tileArt: null, keyed: {}, failed: [], error: err.message };
            if (this._tileKindsShown()) this.render(); // tiles of other packs don't need this stack
        });
    }

    /**
     * The pictures of a special tile that came with a room from a room pack: from the packs the loaded world names for them
     * (`worldContent.TILE_PACKS_KEY`), each loaded on its own, so one that isn't installed costs only its own tiles.
     */
    _tilePackArt(kind) {
        let packs = null; // as in the lab: from the tile's own pack
        try {
            const { rules, player } = this._loadedRules();
            if (rules && player !== null && player !== undefined) packs = documentTilePacksOf(rules, player);
        } catch { /* no loaded world to ask: `_tileArtStack` said so */ }
        return this._tilePacks.of(kind, { packs, stack: this._tileArtStack(), redraw: this._redrawTilePacks });
    }

    /** The declared kinds of the room's special tiles: the world's own packs' first, then those of the packs above. */
    _declaredTileKinds() {
        const own = this._tileArt?.tileKinds ?? {};
        const brought = [...new Set(this.world?.tileKinds?.values() ?? [])].filter((kind) => !Object.hasOwn(own, kind))
            .map((kind) => [kind, this._tilePackArt(kind)?.tileKinds?.[kind]]).filter(([, row]) => row !== undefined);
        return { ...own, ...Object.fromEntries(brought) };
    }

    /** What the in-app row reads: the stack, the load, which things the art keys and from which pack. */
    getTileArtStatus() {
        const a = this._tileArt;
        return {
            stack: a?.key ? a.key.split(',') : [],
            status: a?.status ?? 'idle',
            error: a?.error ?? null,
            keyed: { ...(a?.keyed ?? {}) },
            sheets: a?.tileArt?.images?.size ?? 0,
            failedSheets: a?.failed?.length ?? 0,
            // R5: role → mechanic → { key, concept, pack } — the art key a concept gate or item draws, if it resolves.
            conceptArt: JSON.parse(JSON.stringify(a?.conceptArt ?? {})),
        };
    }

    /**
     * TEST SEAM (the in-app row): load the tile art through `io` (`{ base, readJson, decode, rasterise? }`) instead of the
     * browser's, and forget what was loaded; `null` restores the browser's. `content` (optional) replaces the world's
     * recorded content list for the load (`content`) — a fixture theme with no committed world that names it.
     */
    setTileArtSourceForTests(io, { content = null } = {}) {
        this._tileArtIo = io;
        this._tilePacks.clear();
        this._tileArt = null;
        this._tileArtContentOverride = content;
        this.render();
    }

    _drawWorld(canvas, seedlingSkin = this._seedlingSkinView()) {
        const ctx = canvas.getContext('2d');
        const view = {
            tilePx: seedlingSkin ? SEEDLING_CELL_PX : TILE_PX,
            playerPos: this.state ? this.state.player_pos : null,
            inventory: this._currentInventory(),
            isPlayback: this.externalInventory !== null,
            checkedLocations: this._currentCheckedLocations(),
            ruleEvaluator: this._currentRuleEvaluator(),
            fogEnabled: this.fogEnabled,
            isTileVisible: (x, y) => this._isTileVisibleForRender(x, y),
            seenTiles: this._seenInLevel(),
            isExitVisible: (exit) => this._isExitVisibleToUI(exit),
            isLocationVisible: (name) => this._isLocationVisibleToUI(name),
            isConsumableCollected: (x, y) => this._visualizer
                ?.isConsumableCollected?.(this.currentRegionId, x, y),
            broken: this.state?.broken ?? null,
            facing: this.state?.facing ?? null,
            armedTraps: this.state ? armedTraps(this.world, this.state, this.externalInventory ?? undefined) : null,
            seedlingSkin: null,
            blocks: this.state?.blocks ?? null,
            blockKinds: this.state?.blockKinds ?? null,
            livePulsers: this.state ? livePulsers(this.world, this.state, this.externalInventory ?? undefined) : null,
            latched: this.state?.latched ?? null,
            tileArt: seedlingSkin ? null : this._tileArtView(),
        };
        view.seedlingSkin = seedlingSkin ? this._withSeedlingSprites(seedlingSkin, view, canvas) : null;
        drawWorld(ctx, this.world, view);
        // ⛓ CONTENT SETS TILE-3 — the region's placed tile kinds, beside drawWorld (`mazeTileKindOverlay.js`), once the
        //   world's stack has resolved (its declared kinds say each one's base): before that, nothing, rather than a
        //   placeholder that the load would replace. Never on a Seedling-atlas world.
        this._tileKindDraws = this._tileKindsShown() && this._tileKindsReady()
            ? drawMazeTileKinds(ctx, this.world, {
                tilePx: view.tilePx, playerPos: view.playerPos, fogEnabled: view.fogEnabled,
                isTileVisible: view.isTileVisible, tileArt: view.tileArt, tileKinds: this._tileArt?.tileKinds ?? null,
                packArt: (kind) => this._tilePackArt(kind),
            })
            : [];
        // ⛓ CONTENT SETS PASS-1 — a placed kind's baked pass that the loaded packs now declare differently is DRIFT:
        //   warned once per world and stack, by name, and listed by `getTileKindStatus`. Never re-lowered.
        if (this._tileKindDraws.length) this._warnTileKindDrift();
        // ⛓ CONTENT SETS S2 — the region's thing, beside drawWorld (`mazeThingOverlay.js`). Never on a Seedling-atlas
        //   world (the Seedling skin draws there), as the tile art is not.
        this._thingDraws = this._thingsShown()
            ? drawMazeThings(ctx, this.world, {
                tilePx: view.tilePx, playerPos: view.playerPos, fogEnabled: view.fogEnabled,
                isTileVisible: view.isTileVisible, tileArt: view.tileArt,
            })
            : [];
    }

    /** ⛓ TILE-3 — whether this world's placed tile kinds are drawn: it has some, and it is not a Seedling-atlas world. */
    _tileKindsShown() {
        return this.world?.tileKinds instanceof Map && this.world.tileKinds.size > 0 && !this._seedlingSkin();
    }

    /** ⛓ TILE-3 — the world's stack has resolved (loaded, failed, or empty), so its declared kinds are known. */
    _tileKindsReady() {
        if (this._tileArt?.key !== this._tileArtStack().join(',')) return false;
        return this._tileArt.status === 'ready' || this._tileArt.status === 'failed';
    }

    /**
     * ⛓ TILE-3 — what the in-app row reads: the placed kinds, how each was last drawn (the chain's step), and the
     * placed kinds the world's loaded packs refuse (`mazeTileKinds.placedTileKindRefusals`: undeclared, or a lying look;
     * each still DRAWS — the placeholder or its base — and never throws).
     */
    getTileKindStatus() {
        const ready = this._tileKindsShown() && this._tileKindsReady();
        return {
            shown: this._tileKindsShown(),
            ready,
            draws: JSON.parse(JSON.stringify(this._tileKindDraws ?? [])),
            refusals: ready ? placedTileKindRefusals(this.world, this._declaredTileKinds()) : [],
            // ⛓ PASS-1 — the placed kinds whose baked pass the loaded packs now declare differently (by name; kept).
            drift: ready ? placedTileKindDrift(this.world, this._declaredTileKinds()) : [],
        };
    }

    /** ⛓ PASS-1 — the drift `getTileKindStatus` lists, warned on the console once per (world, stack). */
    _warnTileKindDrift() {
        const drift = placedTileKindDrift(this.world, this._declaredTileKinds());
        const key = drift.length ? `${this._tileArt?.key}|${JSON.stringify(drift)}` : null;
        if (key && key !== this._tileKindDriftWarned) {
            for (const d of drift) console.warn(`[mazeRoomUI] ${d.description}`);
        }
        this._tileKindDriftWarned = key;
    }

    /** ⛓ S2 — whether this world's things are drawn and read: it has some, and it is not a Seedling-atlas world. */
    _thingsShown() {
        return Array.isArray(this.world?.things) && this.world.things.length > 0 && !this._seedlingSkin();
    }

    /**
     * ⛓⛓ CONTENT SETS S2 — **READ A THING BY STANDING ON ITS CELL.** Called after every move the panel executes: on a
     * thing's cell its name and lines are shown in the panel and `content:thingExamined` is published (the text
     * adventure's shape, S1); off one, the reading is cleared. It does not block, nothing is picked up, no location is
     * checked, and walking back onto the cell reads it again. The autopather and the bots know nothing of it.
     */
    _readThingAt(pos) {
        const thing = pos && this._thingsShown() ? thingAt(this.world, pos.x, pos.y) : null;
        if (!thing) { this._thingReading = null; return; }
        this._thingReading = { region: this.currentRegionId, thing, lines: mazeThingLines(thing) };
        eventBus.publish('content:thingExamined', {
            region: this.currentRegionId,
            thing: thing.id,
            kind: thing.kind,
            concept: thing.concept,
            info: thing.info?.concept ?? null,
            originator: 'mazeRoom',
        }, 'mazeRoom');
    }

    /** The reading under the canvas: the thing's name, then its lines. */
    _renderThingReading() {
        const r = this._thingReading;
        if (!r) return null;
        const section = document.createElement('div');
        section.className = 'maze-room-thing';
        section.dataset.thing = r.thing.id;
        section.dataset.concept = r.thing.concept;
        const title = document.createElement('div');
        title.className = 'maze-room-thing-name';
        title.textContent = r.thing.name;
        section.appendChild(title);
        for (const line of r.lines) {
            const p = document.createElement('p');
            p.className = 'maze-room-thing-line';
            p.textContent = line;
            section.appendChild(p);
        }
        return section;
    }

    /** What the in-app row reads: the world's things, how each was last drawn, and the reading shown. */
    getThingStatus() {
        return {
            region: this.currentRegionId ?? null,
            shown: this._thingsShown(),
            things: JSON.parse(JSON.stringify(this.world?.things ?? [])),
            drawn: [...(this._thingDraws ?? [])],
            reading: this._thingReading
                ? { region: this._thingReading.region, thing: this._thingReading.thing.id, lines: [...this._thingReading.lines] }
                : null,
        };
    }

    /**
     * ⛓ S2 (maze-seedling-art-2) — the baked room plus this render's LIVE sprites
     * (`mazeSeedlingSprites.seedlingSprites`), read off the very `view` the draw
     * gets, so a sprite and the marker it replaces cannot disagree about the
     * state. Per press: the census is the bake's (cached with the layer), the
     * ops are a few dozen.
     */
    _withSeedlingSprites(skin, view, canvas) {
        const entry = this._seedlingLayers.get(this.world);
        const loaded = this._seedlingArt;
        if (!entry?.census || loaded?.status !== 'ready') return skin;
        const { rules, player } = this._loadedRules();
        const items = rules?.items?.[player] ?? null;
        // ⛓ tile-offgrid-display: the game's spots for what sits off the grid, from the map already loaded. Display only.
        const level = this.world?.atlas?.level;
        if (!entry.exitBoxes) entry.exitBoxes = offGridDoorBoxes(levelRecordFor(loaded.mapDoc, level).record);
        const { landing, drawAt: playerDrawAt } = landingPlayerDraw(this._landingDraw, this.state, loaded.mapDoc, level);
        this._landingDraw = landing;
        const sprites = seedlingSprites(entry.census, loaded.art, {
            mazeWorld: this.world,
            view: playerDrawAt ? { ...view, playerDrawAt } : view,
            blocks: this.state?.blocks ?? null,
            blockKinds: this.state?.blockKinds ?? null,
            isEvent: (name) => items?.[name]?.event === true,
        });
        this._seedlingTinter ??= createTinter(document);
        const paint = spritePainter({ canvas, mazeWorld: this.world, images: loaded.images, tinted: this._seedlingTinter });
        this._seedlingLayerStats.sprites = sprites.ops.length;
        this._seedlingLayerStats.playerSprite = !!sprites.player;
        this._seedlingLayerStats.censusRefusals = entry.census.refusals.length;
        return { ...skin, sprites: { ...sprites, paint }, exitBoxes: entry.exitBoxes };
    }

    // --- Play ---

    _handleKeydown(e) {
        // ⛓ S5: in the NES view every key is the pad's; the JS engine takes none (one view active at a time).
        if (this._nesView) {
            const had = new Set(this._nesView.held);
            this._nesView.handleKey(e, true);
            // Start and Select stop nothing (⚖ the maintainer 2026-12-25, d9a18e04): the pause menu, and which action is marked
            const pressed = [...this._nesView.held].filter((b) => !had.has(b) && b !== 'START' && b !== 'SELECT');
            if (this._replayDriver && pressed.length && !this._heldByLoops()) this._playerStopsReplay(pressed);
            return;
        }
        if (!this.world || !this.state) return;
        // sdc-maze-cover-input: the covered maze takes no key. The GAME keys are still swallowed (the root has focus
        // here by construction), so an arrow does not scroll the panel under the notice instead.
        if (this._inputBlockedByRulesPending()) {
            if (e.key === 'Backspace' || keyToMazeEntry(e, this.world.actionLib)) {
                e.preventDefault?.();
                this._refuseForRulesPending();
            }
            return;
        }
        // During an automatic walk, whoever drives it, the keys do nothing.
        // Swallow the keystroke so default browser behavior (e.g. spacebar
        // scrolling) doesn't fire either.
        if (this._walkUnderWay()) {
            if (e.key === 'Backspace' || keyToMazeEntry(e, this.world.actionLib)) e.preventDefault();
            return;
        }
        // Backspace: editing op (not a queue verb). Removes the action
        // just before the cursor (or the last pending action if cursor
        // is at tail / null). No-ops in the done region.
        if (e.key === 'Backspace') {
            e.preventDefault();
            const q = this._mazeQueue;
            const cursor = this._clampedEditIndex();
            if (cursor > q.cursor) {
                q.removeAt(cursor - 1);
                if (this._editCursor !== null) this._editCursor -= 1;
                this.render();
            }
            return;
        }
        // ⛓ ITEM ACTIONS: Shift+arrow / Z X C V bind only on a world with an
        // action_lib; elsewhere this is `KEY_MAP[e.key]`, exactly as before.
        const spec = keyToMazeEntry(e, this.world.actionLib);
        if (!spec) return;
        e.preventDefault();
        this._pressEntry(spec);
    }

    /**
     * Append-and-execute ONE pressed entry — the keyboard's path, shared with
     * the item-action buttons so a click and a key are the same press.
     */
    _pressEntry(spec) {
        if (!this.world || !this.state || this._walkUnderWay()) return;
        if (this._inputBlockedByRulesPending()) { this._refuseForRulesPending(); return; }
        this._batchRenders(() => this._pressEntryNow(spec));
    }

    _pressEntryNow(spec) {
        // Cancel an active replay so direct input takes over.
        if (this._replayDriver) this._endReplayInRoom();
        // Append-and-execute (the contract `MazeRoomQueue.handleInput` used to
        // own): the entry lands at the edit point and, when that point is the
        // tail and nothing is pending ahead of it, runs synchronously.
        //
        // ⚠ `ActionQueue.add` THROWS a RangeError for an index inside the done
        // region rather than clamping, so the CLAMP lives here — the panel's
        // edit cursor is never handed to `add` unclamped.
        const q = this._mazeQueue;
        const at = this._clampedEditIndex();
        const insert = at < q.length;
        q.add(spec, at);
        if (insert) {
            if (this._editCursor !== null) this._editCursor += 1;
        } else if (q.cursor === q.length - 1) {
            // Appended AND next to run: execute synchronously. When entries
            // are still pending ahead (a replay tail the user typed into),
            // the press only appends — the driver will reach it in order.
            q.stepOne(this._runEntry);
        }
        this.render();
    }

    /**
     * Where the next keypress inserts, guaranteed outside the done region.
     *
     * `MazeRoomQueue.setEditCursor` clamped to `>= executionIndex`; the shared
     * `ActionQueue` refuses instead, by throwing — so the clamp has to happen
     * before `add`/`removeAt` see the index, and this is the one place it does.
     */
    _clampedEditIndex() {
        const q = this._mazeQueue;
        if (this._editCursor === null) return q.length;
        return Math.max(q.cursor, Math.min(this._editCursor, q.length));
    }

    /**
     * Place the edit cursor. `null` means "tail" (the default). Indices are
     * clamped into `[cursor, length]` — the cursor can never point into the
     * done region.
     */
    _setEditCursor(index) {
        let next;
        if (index === null) {
            next = null;
        } else if (!Number.isInteger(index)) {
            return;
        } else {
            next = Math.max(this._mazeQueue.cursor, Math.min(index, this._mazeQueue.length));
        }
        if (this._editCursor === next) return;
        this._editCursor = next;
    }

    /**
     * Load a saved-queue's actions into the maze queue and start a
     * replay driver. Saved actions are appended after any existing
     * pending actions (which are kept) so the user's in-progress
     * queue isn't silently destroyed. Cancels any prior replay first.
     *
     * @param {string} recordedAtKey - the SavedQueue.recordedAt
     *   timestamp, used as the picker's stable identity per visit.
     */
    _replayBestPath(recordedAtKey) {
        if (this._inputBlockedByRulesPending()) { this._refuseForRulesPending(); return; }
        if (this._heldByLoops()) return;
        const queue = this._lookupSavedQueueByRecordedAt(recordedAtKey);
        if (!queue || !Array.isArray(queue.actions) || queue.actions.length === 0) return;
        // ⛓ R-b: the picker offers a stale recording LABELLED rather than hidden
        // (see `_getReplayableTargets`), so pressing one has to refuse by name.
        if (this._refuseReplayPreconditions(queue) !== null) return;
        this._stopReplay();
        // A recording is run-length COMPRESSED (`loops: n`); the live queue is
        // one entry per turn, so expand before adding.
        this._appendEntries(expandEntries(queue.actions));
        this._startReplayDriver();
        this.render();
        this.rootElement?.focus();
    }

    /**
     * Add already-expanded entries at the tail without executing any of them.
     * (`ActionQueue` has no `appendAll`; a batch of `add`s is one emit each,
     * which the panel does not subscribe to — it re-renders explicitly.)
     * `into`: a set that remembers the queue's own objects for these entries.
     */
    _appendEntries(entries, into = null) {
        if (!Array.isArray(entries) || entries.length === 0) return 0;
        for (const entry of entries) {
            const added = this._mazeQueue.add(entry);
            into?.add(added);
        }
        return entries.length;
    }

    /** The Loops block `region` is played in, which its recordings are stored under: the level's name for a part of one. */
    _blockName(region = this.currentRegionId) { return this._loopState()?.blockNameOf?.(region) ?? region; }

    _loopState() { return centralRegistry?.getPublicFunction?.('loops', 'getLoopState')?.() ?? null; }

    /**
     * The entrance the recordings from here are saved under. Loops names it (`arrivalKeyOf`), and knows an exit by both of
     * its names; a move that came under the one the room left does not know (`<region>__<id>`) is asked about there.
     */
    _arrivalKey() {
        if (!this._unknownWayIn) return this.arrivedFromExitId ?? 'entrance';
        return arrivalKeyOf(this._unknownWayIn, centralRegistry.getPublicFunction?.('procgenPlayer', 'getWarehouse')?.() ?? null);
    }

    _lookupSavedQueueByRecordedAt(recordedAt) {
        if (!this._cachedRulesData || !this.currentRegionId) return null;
        const rulesHash = hashRulesData(this._cachedRulesData);
        if (!rulesHash) return null;
        const queues = getSavedQueues(rulesHash, this._blockName(), 'maze');
        const target = String(recordedAt);
        return queues.find((q) => String(q.recordedAt) === target) ?? null;
    }

    /** A region load is still settling which view plays, and it may be the NES one: a replay waits. */
    _viewIsSettling() {
        return !!this._viewSync && (!!this._nesView || this._viewSetting === 'nes');
    }

    /**
     * The replay goes on in the view that plays the room: the JS engine, or the ROM (`mazeRomReplay.js`). `atOnce`: Instant; it
     * runs the whole recording in the JS view, where the ROM of the room was refused after all.
     */
    _startReplayDriver({ onComplete, atOnce = null } = {}) {
        if (this._replayDriver) return;
        this._replayCompletionCallback = typeof onComplete === 'function' ? onComplete : null;
        const tick = () => {
            if (this._viewIsSettling() || this._replayHeld) return;
            if (this._nesView) {
                this._romReplay ??= new RomReplay(this);
                if (atOnce) this._romReplay.drain(); else this._romReplay.tick();
                return;
            }
            this._romReplay = null;
            if (this._replayWaits()) return;
            if (atOnce) {
                clearInterval(this._replayDriver);
                this._replayDriver = null;
                atOnce();
                return;
            }
            if (this._mazeQueue.isExhausted()) {
                this._stopReplay({ fireCompletion: true });
                this.render();
                return;
            }
            const index = this._mazeQueue.cursor;
            const out = this._mazeQueue.stepOne(this._runEntry);
            if (out?.state === ActionState.FAILED) {
                this._abortReplay(index, out);
                return;
            }
            this.render();
        };
        this._replayDriver = setInterval(tick, atOnce ? INSTANT_TICK_MS : this._replayTickMs);
    }

    /** A replay has taken something that can bring an item. An Instant run of the JS view hears of nothing before it is over. */
    _noteItemTaken() {
        if (this._loopsReplay || this._replayDriver) this._itemUnderWay.taken({ unheard: this._inInstant === true && !this._nesView });
    }

    /** Does the replay's next step wait for an item that is still under way? */
    _replayWaits() {
        if (!this._itemUnderWay.pending || this.externalInventory === null || this._inputBlockedByRulesPending()) return false;
        const entry = this._mazeQueue.currentEntry();
        if (!anItemCouldOpen(this.world, this.state, entry, { inventory: this.externalInventory, evaluateRule: this._currentRuleEvaluator() })) return false;
        // a hazard in the way refuses the step first, and no item moves it
        const from = this.state.player_pos, steps = entry.actionType === ACTION_MOVE || (entry.actionType === ACTION_CROSS && !isWaitingEntry(entry));
        return !steps || validateMoveAgainstHazards(this.world.hazards, from, intendedTileFor(from, entry.actionId));
    }

    /** A key or "Stop replay". On the ROM the step under way is made first, and then it hears the player's new `keys`. */
    _playerStopsReplay(keys = []) {
        if (this._romReplay) this._romReplay.stop(keys); else this._endReplayInRoom();
    }

    /** What the Maze panel says about a replay, where the player looks in the NES view: under NES ROM (⚖ the maintainer 2026-12-25, 8dd47418). */
    _sayUnderNes(text) { this._nesView?._say?.(text, true); }

    /** The exit of this room that a region move of the NES view goes through. */
    _exitOfMove(move) {
        return [...(this.world?.exits?.values() ?? [])].find((e) => e.targetRegion === move.targetRegion && (e.exitName ?? e.exit_id) === move.exitName) ?? null;
    }

    /**
     * Census gap R2 — a replayed entry the engine REFUSED means the replay has
     * left the route it was recorded on. Stop the driver, name the index and
     * the reason, and do NOT fire the completion callback. Loops is told by
     * `onStopped` (`_endReplayInRoom`): the block is the player's from here.
     */
    _abortReplay(index, out) {
        this._endReplayInRoom();
        const reason = out?.error ?? this._queueRefusal ?? 'refused';
        const label = describeMazeAction(out?.entry) || `action ${index}`;
        this._queueRefusal = reason;
        this.message = `Replay stopped at action ${index} (${label}): ${reason}`;
        this._sayUnderNes(this.message);
        // eslint-disable-next-line no-console
        console.warn(`[mazeRoom] ${this.message}`);
        this.render();
    }

    /**
     * A replay is over with the player still in the room: refused at a step, a key or "Stop replay" pressed, or all steps
     * done. One that Loops started: its unplayed rest leaves the list, and Loops is told once (`onStopped`): the block
     * is the player's for this visit. One picked in this panel leaves its rest pending.
     */
    _endReplayInRoom() {
        const replay = this._loopsReplay;
        this._stopReplay();
        if (!replay) return;
        this._clearPendingEntries();
        replay.onStopped?.();
    }

    _stopReplay({ fireCompletion = false } = {}) {
        // Exhausted, the driver stops itself first and then asks `onReplayComplete` where the player is.
        if (!fireCompletion) this._loopsReplay = null;
        this._tellReplayStill();
        this._replayHeld = null;
        const { _romReplay: onRom } = this;
        this._romReplay = null;
        onRom?.drop();
        this._loopsReplayEntries = new WeakSet();
        if (this._replayDriver) {
            clearInterval(this._replayDriver);
            this._replayDriver = null;
        }
        this._greyPlaybackReset();
        const cb = this._replayCompletionCallback;
        this._replayCompletionCallback = null;
        if (fireCompletion && typeof cb === 'function') {
            try { cb(); } catch (err) {
                // Best-effort signal; don't let consumer errors poison
                // the replay driver state.
                // eslint-disable-next-line no-console
                console.warn('[mazeRoomUI] replay onComplete callback threw:', err);
            }
        }
    }

    /**
     * Collect saved-queue entries for the current (region,
     * arrivedFromExitId) so the UI can render replay buttons. Each
     * entry's label encodes its departure exit so the user can pick
     * "the path that goes east" vs "the path that goes south". Sorted
     * by lowest mana cost (entry - min) first; ties broken by oldest.
     *
     * Returns [] when rules data isn't cached yet or when we have no
     * current region — both transient states during panel mount.
     */
    _getReplayableTargets() {
        if (!this._cachedRulesData || !this.currentRegionId) return [];
        const rulesHash = hashRulesData(this._cachedRulesData);
        if (!rulesHash) return [];
        const arrivalExitId = this._arrivalKey();
        const queues = getSavedQueues(rulesHash, this._blockName(), 'maze')
            .filter((q) => q.arrivalExitId === arrivalExitId)
            .filter((q) => q.departureExitId);
        /**
         * ⛓⛓ SLICE R-b — **A STALE RECORDING IS LABELLED, NOT HIDDEN.**
         *
         * ⛔ THE DECISION AND ITS REASON: hiding it makes the recording VANISH
         * with no account of itself, and a player cannot tell a recording the
         * level outgrew from one that was never made — the picker is the only
         * surface in a position to say *"this one was recorded on a level that
         * has since been edited"*. Pressing it still refuses by name
         * (`_replayBestPath` → `_refuseReplayPreconditions`), so the label
         * costs nothing and buys the explanation. A recording that predates
         * this slice carries no digest and is never marked.
         */
        /**
         * ⛔ LAZILY, AND THE LAZINESS IS LOAD-BEARING: hashing the world on
         * every render to answer a question no stored recording is asking
         * would spend `serializeMazeLevel` on each repaint — and it broke on
         * the panel's own partial fixtures the moment it was written
         * unconditionally. Computed on the FIRST recording that carries a
         * digest, then reused.
         */
        let here;
        const digestHere = () => {
            if (here === undefined) here = this.world ? mazeWorldDigest(this._documentLevel(this.world, this.currentRegionId)) : null;
            return here;
        };
        const out = queues.map((q) => {
            const exit = this.world?.exits?.get?.(q.departureExitId);
            const told = exit && this._loopState()?.exitLabel?.({ sourceRegion: this.currentRegionId, name: exit.exitName, to: exit.targetRegion });
            const exitLabel = told ?? exit?.exitName ?? exit?.targetRegion ?? q.departureExitId;
            const manaCost = (q.manaAtEntry ?? 0) - (q.manaMin ?? q.manaAtEntry ?? 0);
            const stale = typeof q.worldDigest === 'string'
                && digestHere() !== null && q.worldDigest !== digestHere();
            return {
                key: String(q.recordedAt),
                stale,
                label: `exit: ${exitLabel}${stale ? ' — recorded on an older version of this level' : ''}`,
                totalCost: manaCost,
                // The EXPANDED count — how many turns the replay will take.
                // A recording is run-length folded, so `actions.length` is now
                // a storage detail (a 40-step corridor is ONE entry); the
                // button promises the player a walk length, not a row count.
                actionCount: expandedLength(q.actions),
            };
        });
        out.sort((a, b) => a.totalCost - b.totalCost);
        return out;
    }

    /**
     * The executor handed to `ActionQueue.stepOne`. Runs the entry and, when
     * the entry was REFUSED, THROWS — that is how `stepOne` records
     * `ActionState.FAILED` with the reason (census gap R2).
     *
     * An entry carrying `params.refused` is a refusal the RECORDING already
     * knew about (the player bumped a wall while recording; the turn still
     * passed, so the entry has to stay in the script for hazard phase to line
     * up). Reproducing that refusal is the recording replaying CORRECTLY, so
     * it completes rather than failing. A refusal on any OTHER entry means the
     * replay has left the route it was recorded on and the driver stops.
     *
     * `params.trapped` says what happened when the entry last ran: it comes off here, and a trap puts it back
     * (`_fireHazardTeleport`).
     *
     * Bound once (`_runEntry`) so `stepOne(this._runEntry)` keeps `this`.
     */
    _runEntry = (entry) => {
        const recorded = isRefused(entry) || isExitRefused(entry);
        if (isTrapped(entry)) setTrapped(entry, false);
        const reason = this._executeQueueAction(entry);
        this._queueRefusal = reason ?? null;
        if (reason && !recorded) throw new Error(reason);
        return { reason: reason ?? null };
    };

    /**
     * Dispatch one entry on `actionType` and apply the panel-side side
     * effects around the pure `executeMazeEntry` call. Returns the refusal
     * reason, or null when the entry ran.
     */
    _executeQueueAction(entry) {
        // sdc-maze-cover-input BACKSTOP: whatever drives the queue (a replay tick, a press), no entry runs while this
        // slot's rules are pending. A replay driver stops here by name (`_abortReplay`).
        if (this._inputBlockedByRulesPending()) return RULES_PENDING_REFUSAL;
        if (entry?.actionType === ACTION_MOVE || entry?.actionType === ACTION_WAIT) {
            // ⛓ SHARED LEVEL WORLD: a move (or a wait an armed pull reels)
            // whose arrival cell another AP region owns IS a crossing. It is PROMOTED in place to the `cross` entry
            // the queue format already has (⚖ "cross + dir + params"), so the
            // loop-mode gate runs before the step and the recording keeps the
            // regions — its replay needs no exit lookup.
            const crossing = this._sharedWorldCrossingFor(entry);
            if (crossing) {
                if (entry.actionType === ACTION_WAIT) entry.actionId = INPUT_WAIT;
                entry.actionType = ACTION_CROSS;
                entry.params = {
                    ...(entry.params ?? {}),
                    boundary: crossing.boundary,
                    sourceRegion: crossing.sourceRegion,
                    targetRegion: crossing.targetRegion,
                };
                return this._executeCrossAction(entry);
            }
            return entry.actionType === ACTION_WAIT
                ? this._executeWaitAction(entry) ?? null : this._executeMoveAction(entry);
        }
        if (entry?.actionType === ACTION_LOCATION_CHECK) {
            this._executeLocationCheckAction(entry.actionId);
            return null;
        }
        if (entry?.actionType === ACTION_TURN || entry?.actionType === ACTION_USE) {
            return this._executeInPlaceAction(entry);
        }
        if (entry?.actionType === ACTION_CROSS) {
            return this._executeCrossAction(entry);
        }
        return `unknown maze action type '${entry?.actionType}'`;
    }

    /**
     * The in-world crossing a MOVE or WAIT entry would make from where the
     * player stands now, or `null` — off a shared level world, for a turn that
     * moves nobody, or when the arrival cell is "no news" / the player's own
     * region.
     *
     * ⛓ PULLS: the arrival cell is where the engine's own step LANDS the player,
     * which a reel makes another cell than the one aimed at (the walker asks the
     * same cell, `mazeRoomVisualizer._tick`). A step the engine refuses arrives
     * nowhere: it is judged by the cell it aimed at, so a bump on a boundary is
     * recorded as the refused crossing it is.
     */
    _sharedWorldCrossingFor(entry) {
        if (!this.world?.sharedWorld || !this.state) return null;
        const from = this.state.player_pos;
        const ruleEvaluator = this._currentRuleEvaluator();
        const { next } = executeMazeEntry(this.world, this.state, { actionType: entry.actionType, actionId: entry.actionId }, {
            inventoryOverride: this.externalInventory ?? undefined,
            clearanceOpts: ruleEvaluator ? { evaluateRule: ruleEvaluator } : undefined,
        });
        const to = next?.player_pos ?? intendedTileFor(from, entry.actionId);
        if (!to || (to.x === from.x && to.y === from.y)) return null;
        return sharedWorldCrossing(this.world, this.currentRegionId, to.x, to.y);
    }

    /**
     * ⛓ Run a `cross` entry INSIDE a shared level world: the loop-mode gate is
     * asked first (a crossing it refuses changes nothing: not the player's
     * cell or facing, a block, an obstacle or a check), then the step runs exactly as a move does, then the panel
     * publishes `user:regionMove` for the AP exit the atlas declares —
     * procgenPlayer recognises the shared world and answers `sameWorld`, so
     * the player, the blocks and every broken rock stay where they are.
     *
     * Refused by name: off a shared world (the entry has nothing to cross
     * inside), or when the player is not in the entry's `sourceRegion` (a
     * replay that has left the route it was recorded on).
     */
    _executeCrossAction(entry) {
        const p = entry?.params ?? {};
        if (!this.world?.sharedWorld) {
            return `${describeMazeAction(entry)} refused: this world is not a shared level world`;
        }
        if (p.sourceRegion !== this.currentRegionId) {
            return `${describeMazeAction(entry)} refused: the player is in "${this.currentRegionId}", `
                + `not "${p.sourceRegion}"`;
        }
        // A cross recorded as REFUSED never gets to the gate: the executor refuses it.
        // The entries of a replay the loops module started do not ask: the app refuses their region moves (a Playback
        // block is not live play) and the panel walks on to the recorded exit, which finishes the block.
        const replayed = this._loopsReplayEntries.has(entry);
        const gate = replayed ? undefined : this._crossGate();
        const world = this.world;
        const loop = this._loopCount();
        let announced = false;
        const announce = () => {
            // The step itself can start a new loop, in another world or in this one: no crossing to tell then.
            if (announced || this.world !== world || this._loopCount() !== loop) return;
            announced = true;
            this._visualizer?.setRegion?.(p.targetRegion);
            this.apis?.dispatcher?.publish?.('user:regionMove', { ...this._crossMoveData(p), ...(replayed ? { fromLoop: true } : {}) }, { initialTarget: 'bottom' });
        };
        // Region FIRST, so the step's own events (a check on the boundary
        // cell) are filed under the region the player arrives in; a refused
        // step puts it back, unless the crossing was told: then only the exit behind it was refused.
        this.currentRegionId = p.targetRegion;
        const reason = this._executeMoveAction(entry, { gate, beforeExit: announce });
        if (reason !== null) {
            if (!announced) this.currentRegionId = p.sourceRegion;
            return reason;
        }
        announce();
        return null;
    }

    /**
     * The `user:regionMove` of an in-world crossing: what the loop-mode gate is
     * asked about BEFORE the step and what is published AFTER it, so the two
     * cannot differ. `exitName` is the AP exit the atlas declares for that
     * direction; without it the gate reads the move as a synthetic reposition
     * and lets it through. `null` when the atlas declares none.
     */
    _crossMoveData({ sourceRegion, targetRegion }) {
        return {
            sourceRegion,
            targetRegion,
            exitName: this.world?.sharedWorld?.links?.[`${sourceRegion}>${targetRegion}`] ?? null,
            ...(this._loopsDrivenAction != null ? { fromLoop: true } : {}),
        };
    }

    /**
     * The loop-mode action gate a crossing (a `cross` entry, a visualizer walk)
     * asks BEFORE its step — the same question procgenPlayer asks of every
     * `user:regionMove` (`loops.gateSubstrateAction`). Absent (no loops module)
     * → no gate.
     */
    _crossGate() {
        const gate = centralRegistry?.getPublicFunction?.('loops', 'gateSubstrateAction');
        if (typeof gate !== 'function') return undefined;
        return (crossing) => (gate({
            kind: 'move',
            regionName: crossing.sourceRegion,
            data: this._crossMoveData(crossing),
        }) === false ? 'the loop-mode action gate refused it' : true);
    }

    /** The `user:regionMove` of an exit: what the loop-mode gate is asked about and what is published, built in one place. */
    _exitMoveData(exit, { sourceRegion = null, fromLoop = false } = {}) {
        return {
            sourceRegion: sourceRegion ?? this.currentRegionId,
            targetRegion: exit.targetRegion,
            exitName: exit.exitName ?? null,
            ...(fromLoop ? { fromLoop: true } : {}),
        };
    }

    /** Is loop mode on? The panel's own flag follows an event; the game state is asked too. */
    _loopModeOn() {
        try { return this._isLoopModeActive || getGameStateSingleton().isLoopModeActive === true; } catch { return this._isLoopModeActive; }
    }

    /**
     * The loop-mode gate an EXIT asks before its step (⚖ the maintainer 2026-12-16: a refused exit changes nothing), or
     * `null` where nothing can refuse one: loop mode off, no loops module, no AP state.
     * The answer is `true` or the reason.
     */
    _exitGate() {
        if (this.externalInventory === null || !this.apis?.dispatcher?.publish) return null;
        const gate = centralRegistry?.getPublicFunction?.('loops', 'gateSubstrateAction');
        if (!this._loopModeOn() || typeof gate !== 'function') return null;
        return (exit, sourceRegion = null) => {
            const data = this._exitMoveData(exit, { sourceRegion });
            return gate({ kind: 'move', regionName: data.sourceRegion, data }) === false
                ? `the loop-mode action gate refused the exit to ${data.targetRegion}` : true;
        };
    }

    /**
     * The exit gate of the queue's own walk: `null`, unless it moves into another part of this level and stands there. An exit
     * on that cell is not this row's (⚖ the maintainer 2026-12-27): it is left for the next one, and the row ends with the step.
     */
    _gateAfterMove() {
        const action = this._loopsDrivenAction;
        if (!this._isInPartOf(action)) return null;
        return () => {
            this._lastStepOf = action;
            return EXIT_LEFT;
        };
    }

    /** Is `action` a move into another part of this level, and the player in that part? */
    _isInPartOf(action) {
        return action?.type === 'regionMove' && this._inThisWorld(action.destinationRegion) && this.currentRegionId === action.destinationRegion;
    }

    /** The exit with a region behind it that this step takes, or `null` (the same reading `_publishPlaybackEvents` makes). */
    _exitTakenBy(oldPos, newPos) {
        const ev = detectStepEvents(this.world, oldPos, newPos, this.externalInventory).find((e) => e.type === 'exit_cross');
        const exit = ev ? this.world.exits.get(ev.exit_id) : null;
        return exit?.targetRegion ? exit : null;
    }

    /**
     * Execute a queued move: the panel-side side effects wrapped around the
     * pure `executeMazeEntry` call — playback-mode mana deduction + event
     * publishing, fog expansion, end-of-region message, hazard tick.
     *
     * A refused move is a no-op for state/mana/events and the turn still
     * passes, exactly as before; what changed in slice Q-b is that the
     * refusal is REPORTED (returned here, thrown by `_runEntry`) instead of
     * being marked done and forgotten.
     *
     * @param {object} entry - a `move` queue entry; `actionId` is the direction. (Or a `wait` that an armed pull reels
     *   or that two of them refuse: `_executeWaitAction` sends those here, as an arrival is an arrival.)
     * @param {object} [opts]
     * @param {Function} [opts.gate] - a crossing's loop-mode gate (`executeMazeEntry`)
     * @param {Function} [opts.beforeExit] - called right before the step's own
     *   exit is published: a crossing that lands on an exit is told first
     * @returns {string|null} the refusal reason, or null when the move ran
     */
    _executeMoveAction(entry, { gate, beforeExit } = {}) {
        const replayed = this._loopsReplayEntries.has(entry); // now: what follows can end the replay
        const dir = entry?.actionId;
        if (!this.world || !this.state) return 'no world or state loaded';
        // In playback mode (externalInventory non-null) the snapshot is
        // truth and step() must not mutate state.inventory; with no
        // playback inventory the override is undefined and step keeps its
        // historical pickup-into-state.inventory behavior.
        const oldPos = { x: this.state.player_pos.x, y: this.state.player_pos.y };
        let stepped = null; // the state this step made

        // Hazard validation: if any hazard would be stepped into
        // ("Rule 1" — next-turn tile) or approached head-on ("Rule 2"),
        // the move is a no-op. Engine.step + side effects are skipped;
        // the turn still passes (hazards tick below). Mirrors the
        // "queued move becomes a no-op for that step" semantics from
        // wall-bumped moves.
        const intendedPos = intendedTileFor(oldPos, dir);
        const hazardAllowed = isWaitingEntry(entry) || validateMoveAgainstHazards( // no hazard refuses a wait
            this.world.hazards, oldPos, intendedPos,
        );
        let refusal = null;
        if (!hazardAllowed) {
            refusal = `move ${dir} blocked at (${intendedPos?.x},${intendedPos?.y}): hazard`;
        } else {
            // Use the same clearance evaluator path as the renderer so a
            // visibly-open logic gate is also walkable (and a closed
            // one blocks). Falls through to the local subset evaluator
            // when no snapshot is loaded.
            const ruleEvaluator = this._currentRuleEvaluator();
            const clearOpts = ruleEvaluator ? { evaluateRule: ruleEvaluator } : undefined;
            const run = (world) => executeMazeEntry(world, this.state, entry, {
                inventoryOverride: this.externalInventory ?? undefined,
                clearanceOpts: clearOpts,
                gate,
            });
            const { next, reason, faced, gated, crossing } = run(this.world);
            // A crossing the gate refused changes nothing: no turn passes for it, so no hazard moves either.
            if (gated) {
                if (crossing) beforeExit?.(); // recorded so: the crossing was told, the exit behind it refused
                return reason;
            }
            // An exit the gate refuses changes nothing either, so it is asked before any of the step is adopted or told.
            // A crossing in the same step is told first: the gate's answer about the exit is about the region behind it.
            // Asked once; after a refusal it takes another press.
            // A replay the loops module started asks no gate.
            const exit = next !== null && !replayed ? this._exitTakenBy(oldPos, next.player_pos) : null;
            const askExit = exit ? this._exitGate() : null;
            // The last step of a visit saved without a way out, over the line and onto an exit: the player stays before it, and
            // `_executeCrossAction` tells the crossing.
            if (replayed && next !== null && this._loopsReplay?.noExit && this._exitTakenBy(oldPos, next.player_pos)) return null;
            if (askExit) {
                const { world, state } = this;
                beforeExit?.();
                // telling it can load another world or reset the loop: the step was worked out for a place that is gone
                if (this.world !== world || this.state !== state) return null;
                const verdict = askExit(exit);
                if (verdict !== true) {
                    entry.params = { ...(entry.params ?? {}), exitRefused: true };
                    return `${describeMazeAction(entry)} gated: ${verdict}`;
                }
            }
            if (next === null) {
                // A remembered chest's shut side is refused in the words of any shut side. (The gate is not asked here:
                // it is asked only of a step the level lets through, and a shut side lets through no more.)
                const shut = withShutSides(this.world, this._chestNames);
                refusal = shut === this.world ? reason : run(shut).reason;
                // ⚖ "Refusal + facing": a bump on an item-action world turns
                // the player toward it; the move itself stays refused.
                if (faced) this.state = faced;
            } else {
                const before = this.state;
                this.state = stepped = next;
                // before the playback events: an exit cell's region move must come after it
                this._reportOpenedObstacles(this.world, before, next);
                if (this.externalInventory !== null) {
                    // Paid before it is told. The checks as they stood before the step: an open one costs its own price.
                    const loop = this._loopCount();
                    const lastStep = {
                        world: this.world, regionId: this.currentRegionId, oldPos, newPos: next.player_pos, checked: this._currentCheckedLocations(),
                    };
                    this._ownNewLoop = false; // whether THIS spend makes the panel start it itself (`_fireLoopReset`)
                    // The step took the last mana and a new loop began: the rest of it belongs to the room before.
                    // Its cells are uncovered there already: the new loop ends the walk, and that draws the old room once more
                    // (`_onVisualizerChange`).
                    if (this._payStep({ check: this._openCheckAt(next.player_pos) })) {
                        if (!this._ownNewLoop || lastStep.regionId === this.currentRegionId) this._tellPaidCheck(lastStep);
                        return null;
                    }
                    this._publishPlaybackEvents(oldPos, next.player_pos, { beforeExit, fromLoop: replayed });
                    // Telling it can finish the queue, whose next loop is a new one.
                    if (this._loopCount() !== loop) return null;
                }
                // Fog of war: expand the seen-set with the new
                // position's visibility (the new tile + 4-coord-
                // adjacent). Newly-visible items / exits get their
                // discoveries fired here. Cheap when fog is off —
                // _expandFogVisibility no-ops if seen-set hasn't been
                // initialised, and we don't compute visibility unless
                // fog is enabled. Not after a step out of the room: the
                // next one is loaded by now (a new state), and this cell
                // is none of its own (⚖ the maintainer 2026-12-25, c5da3003).
                if (this.fogEnabled && this.state === stepped) {
                    this._expandFogVisibility(this._computeVisibleAt(next.player_pos));
                }
                if (isExit(this.world, this.state.player_pos.x, this.state.player_pos.y)) {
                    this.message = `Reached exit in ${this.state.turn} steps.`;
                }
                // ⛓ S2 — standing on a region's thing reads it (after the fog grew, so it is seen).
                this._readThingAt(this.state.player_pos);
            }
        }
        // Whether the move executed or not, the turn passed — tick
        // hazards and check for the no-valid-moves teleport. A
        // walker's steps move them in its `onStep` instead.
        // A step out of the room has loaded the next one by now (a new
        // state): its hazards wait at their start.
        if (!this._loopsDrivenAction && (stepped === null || this.state === stepped)) {
            this._tickAndCheckHazards();
        }
        return refusal;
    }

    /**
     * Execute a queued wait. No movement, no event publish, no fog
     * change, unless an ARMED pull reels the player (last paragraph). In playback mode, deducts mana at the per-tile-move
     * rate (same cost as a move-onto-floor, per the plan's "wait
     * has same mana cost as move"). Ticks hazards after the wait so
     * the player can wait out hazard cycles.
     *
     * ⛓ S2a: the wait ADVANCES THE ENGINE STATE, through the same
     * `executeMazeEntry` → `step(world, state, INPUT_WAIT)` the queue
     * executor and the visualizer use. Before this slice the panel's wait
     * charged mana and ticked hazards but left `state.turn` alone, so a
     * hand-played wait and a visualizer wait disagreed about what a turn was.
     *
     * ⚠ No hazard refuses a wait, so the state advances whatever the
     * hazard question below answers — that question gates the MANA CHARGE
     * only, exactly as it did before. (Contrast `_executeMoveAction`, where a
     * hazard refusal really does mean the move did not happen.)
     *
     * ⚠ Measured consequence: `state.turn` is read in exactly two places —
     * the visualizer-turn mirror in `_onVisualizerChange` (which compares the
     * VISUALIZER's counter, not this one) and the end-of-region message
     * "Reached exit in N steps.". That message now counts hand-played waits,
     * and it is right to: a wait IS a turn. No decision reads `state.turn`.
     *
     * ⛓ PULLS: a wait beside an ARMED trap whose gate the player's items clear is reeled onto the trap (⚖ the maintainer
     * 2026-11-21, "waiting pulls you"), and is refused where two armed traps hold the cell. Then it is an arrival, or a
     * refusal, like a move's, and runs as one. The items and the clearance are the ones a move is asked with.
     *
     * @param {object} [entry] - the `wait` queue entry; a bare call (the
     *   keyboard path and the older tests) waits all the same.
     * @returns {string|null|undefined} the refusal reason, or nothing when the wait ran
     */
    _executeWaitAction(entry) {
        if (!this.world || !this.state) return;
        const pos = this.state.player_pos;
        const hazardAllowed = validateMoveAgainstHazards(
            this.world.hazards, pos, pos,
        );
        const wait = entry ?? waitEntry();
        const ruleEvaluator = this._currentRuleEvaluator();
        const { next } = executeMazeEntry(this.world, this.state, wait, {
            inventoryOverride: this.externalInventory ?? undefined,
            clearanceOpts: ruleEvaluator ? { evaluateRule: ruleEvaluator } : undefined,
        });
        if (next === null || next.player_pos.x !== pos.x || next.player_pos.y !== pos.y) {
            return this._executeMoveAction(wait);
        }
        const before = this.state;
        this.state = next;
        this._reportOpenedObstacles(this.world, before, next);
        if (hazardAllowed && this.externalInventory !== null && this._payStep()) return;
        if (!this._loopsDrivenAction) {
            this._tickAndCheckHazards();
        }
    }

    /**
     * ⛓ ITEM ACTIONS — a queued `turn` or `use`. The player does not move, so
     * it is a WAIT to everything around the engine (⚖ "Costs a turn": mana at
     * the per-tile rate in playback, hazards tick); the engine decides the
     * facing / the strike. A refused use (item not held) still passes the turn
     * (hazards tick, no mana), as a refused move does.
     *
     * @returns {string|null} the refusal reason, or null when it ran
     */
    _executeInPlaceAction(entry) {
        if (!this.world || !this.state) return 'no world or state loaded';
        const ruleEvaluator = this._currentRuleEvaluator();
        const { next, reason } = executeMazeEntry(this.world, this.state, entry, {
            inventoryOverride: this.externalInventory ?? undefined,
            clearanceOpts: ruleEvaluator ? { evaluateRule: ruleEvaluator } : undefined,
        });
        if (next === null) {
            if (!this._loopsDrivenAction) this._tickAndCheckHazards();
            return reason;
        }
        const struck = next.broken?.length !== this.state.broken?.length;
        const hit = struck ? next.broken.find((k) => !this.state.broken.includes(k)) : null;
        const before = this.state;
        this.state = next;
        this._reportOpenedObstacles(this.world, before, next);
        if (struck) {
            // ⛓ A ROPE is cut, not struck down: its group's traps fall silent this visit, and its `event` is collected
            // with every other opened obstacle's (⚖ "Both: this visit + event item", session tile-primitives-arrow-rope).
            const entryOf = this.world.obstacleLib?.[this.world.obstacles.get(hit)];
            if (entryOf?.activates) {
                this.message = `Cut ${entryOf.name ?? 'the rope'} with ${entry.actionId}.`;
            } else {
                this.message = `Struck the rock with ${entry.actionId}.`;
            }
        }
        const pos = this.state.player_pos;
        const hazardAllowed = validateMoveAgainstHazards(this.world.hazards, pos, pos);
        if (hazardAllowed && this.externalInventory !== null && this._payStep()) return null;
        if (!this._loopsDrivenAction) this._tickAndCheckHazards();
        return null;
    }

    /**
     * Compute the tile a player at `from` would intend to step into
     * given direction `dir` (regardless of whether engine.step would
     * actually permit the move). Used for hazard pre-validation
     * before engine.step runs.
     */
    _intendedTileFor(from, dir) {
        return intendedTileFor(from, dir);
    }

    /**
     * Advance every hazard by one turn and surface the teleport
     * trigger for two distinct failure modes:
     *
     *   1. Pre-tick stomp: the player's current tile equals some
     *      hazard's next-turn tile (Rule 1 against wait). The
     *      hazard is about to step onto them this turn — teleport
     *      now, skip the tick. Covers the "wait into a hazard"
     *      and "Rule-2-bumped onto a hazard's next" cases that the
     *      post-tick check alone would miss (after the tick the
     *      player is co-located with the hazard, but a wait or move
     *      out usually still passes validateMove, so
     *      hasAnyValidMove returns true and the stomp is silently
     *      forgiven).
     *
     *   2. Post-tick no-valid-move: hazards advanced into a
     *      configuration where no candidate action (wait + 4 moves
     *      into walkable tiles) passes validateMove. Player is
     *      trapped — teleport.
     *
     * No-op when world has no hazards.
     */
    _tickAndCheckHazards() {
        if (!this.world?.hazards?.length) return;
        this._hazardsMovedByHand = true;
        if (this._tickHazards(this.state.player_pos)) this._fireHazardTeleport();
    }

    /** One turn of the hazards, whoever made it, with the player on `pos` after it. True when they trap the player there. */
    _tickHazards(pos) {
        const hazards = this.world?.hazards;
        if (!Array.isArray(hazards) || hazards.length === 0) return false;
        if (isPlayerStomped(hazards, pos)) return true;
        tickHazards(hazards);
        return !hasAnyValidMoveAgainstHazards(this.world, hazards, pos);
    }

    /** The player goes back in this room: the hazards stand at their start, and no plan made before that fits them. */
    _startHazardsOver() {
        if (!this.world?.hazards?.length) return;
        resetHazards(this.world.hazards);
        this._hazardsMovedByHand = true;
    }

    /**
     * A walker's step ended in a trap (`onStep` saw it): the player goes back, once the step's check and crossing are told, and
     * whoever drives the walk hears that it is over. A plan goes round the hazards, so this takes a cell no plan looks beyond.
     */
    _tellWalkTrap() {
        const trapped = this._walkTrapped;
        this._walkTrapped = false;
        if (!trapped || this._loadingRoom) return false; // the room it was in is gone
        const target = this._botWalkTarget;
        [this._botWalkTarget, this._directExploreActive] = [null, false]; // taken first: stopping the walker reports a change
        this._fireHazardTeleport(this._mazeQueue?.getEntries()[this._mazeQueue.cursor - 1]);
        if (target) eventBus.publish(PLAYBACK_WALK_FAILED_EVENT, { substrate: 'maze', target, reason: this.message }, 'mazeRoom');
        return true;
    }

    /**
     * Teleport the player back to the entrance of this region after a
     * "no valid moves" situation. Distinct from _fireLoopReset (which
     * triggers a region-change and refills mana) — hazard-teleport is
     * a local-region reset:
     *
     *   - player_pos → arrival exit tile (falls back to world.entrance)
     *   - hazards reset to phase 0
     *   - mana / XP / region untouched
     *   - an in-flight visualizer walk is cancelled so it can't
     *     continue from a stale position
     *   - the queue entry that was running stays in the list, marked
     *     `params.trapped`: the turn was played, and a recording of the
     *     visit needs it. What was still pending is dropped, except by a
     *     replay: it never stops at a trap (⚖ the maintainer 2026-12-23).
     *     A walker's step is done already: `_tellWalkTrap` names its entry
     *   - if loops was driving, loops gets a completed:false so its
     *     queue stops cleanly
     *
     * Per the user's spec: "If there are no valid moves, then the
     * player should be teleported back to the entrance they arrived
     * in the region from."
     */
    _fireHazardTeleport(entry = this._runningEntry()) {
        const tile = this._resolveHazardEntranceTile();
        if (!tile) return;
        if (this._loopsDrivenAction) {
            this._clearLoopsDrivenTracking();
            this._publishLoopsCompleted(false);
        }
        this._visualizer?.breakOff?.();
        this.state.player_pos = { x: tile.x, y: tile.y };
        this._startHazardsOver();
        if (entry) setTrapped(entry, true);
        if (!this._replayDriver && !this._loopsReplay) this._clearPendingEntries({ keepRunning: true });
        this.message = 'Hazard-trapped — teleported to entrance.';
    }

    _resolveHazardEntranceTile() {
        // ⛓ tile-arrival-fix: the cell this visit's arrival placed the player on
        // (`arrivalSpawn`: the game's landing tile, or the exit back).
        if (this.arrivalSpawn) return { x: this.arrivalSpawn.x, y: this.arrivalSpawn.y };
        // Else the exit tile the player arrived through (the door
        // they came in by) — the exit _adoptLoadedRegion's
        // resolveMazeArrival placed them on (`arrivalDoorId`, T4). Falls
        // back to world.entrance for the initial spawn.
        if (this.arrivalDoorId && this.world?.exits?.has(this.arrivalDoorId)) {
            const exit = this.world.exits.get(this.arrivalDoorId);
            return { x: exit.x, y: exit.y };
        }
        return this.world?.entrance ?? null;
    }

    /**
     * Execute a queued locationCheck. Direct keyboard input doesn't
     * emit this verb in v1 — location checks fire as a side effect of
     * stepping onto a location tile via _publishPlaybackEvents. This
     * path exists for loops-delegation expansion and saved-queue
     * replay (later phases): when the queue is asked to check a
     * specific named location, fire the dispatcher event.
     *
     * No-ops outside playback mode (no AP snapshot to claim against).
     */
    _executeLocationCheckAction(locationName) {
        if (this._nesView) return; // ⛓ S5: the NES view publishes; the JS engine does not
        if (!locationName) return;
        if (this.externalInventory === null) return;
        const dispatcher = this.apis?.dispatcher;
        if (!dispatcher?.publish) return;
        dispatcher.publish('user:locationCheck', {
            locationName,
            regionName: this.currentRegionId,
        }, { initialTarget: 'bottom' });
    }

    /**
     * OBSTACLE EVENTS: collect the events of the obstacles an ACCEPTED step just opened (`mazeObstacleEvents.js`).
     * Every path that steps the engine calls it: the queue's move / wait / turn / use, and the visualizer's walk.
     * One with no event that the game saves goes to the obstacle memory instead (`mazeObstacleMemory.js`).
     * Only in playback mode (a world set directly has no AP state), and not under the NES view, which plays and
     * reports its own game.
     */
    _reportOpenedObstacles(world, before, after) {
        if (this._nesView) return;
        if (this.externalInventory === null) return;
        if (this._obstacleEvents.collect(obstacleEventsOpened(world, before, after)).length > 0) this._noteItemTaken();
        if (!this.currentRegionId) return;
        const places = placesOpened(world, this.currentRegionId, before, after);
        if (places.length === 0) return;
        mazeObstacleMemory.add(places);
        const opened = new Set(places);
        for (const name of rememberedNames(world, this.currentRegionId, (place) => opened.has(place))) this._chestNames.add(name);
    }

    /**
     * Translate substrate-internal step events into AP-level
     * dispatcher events. Only called in playback mode (after a
     * maze:loadRegion). Skips events that lack the AP metadata they
     * would need (no locationName for a pickup, no targetRegion for
     * an exit cross — both can be null when the sidecar didn't have
     * them, e.g. unstitched grid-edge exits).
     */
    _publishPlaybackEvents(oldPos, newPos, { beforeExit, fromLoop = false } = {}) {
        if (this._nesView) return; // ⛓ S5: the NES view publishes; the JS engine does not
        const dispatcher = this.apis?.dispatcher;
        if (!dispatcher?.publish) return;
        const events = detectStepEvents(this.world, oldPos, newPos, this.externalInventory);
        const checkedLocations = this._currentCheckedLocations();
        for (const ev of events) {
            if (ev.type === 'pickup') {
                const key = `${ev.position.x},${ev.position.y}`;
                const locationName = this.world.itemLocationNames?.get(key);
                if (!locationName) continue;
                // Idempotency is per-location, not per-item: stepping
                // onto a second instance of an already-collected item
                // (Adventure has 12 Freeincarnates) must still fire
                // a check for THIS location.
                if (checkedLocations.has(locationName)) continue;
                // Track + record direct walk before publishing — the
                // publish may trigger a region transition synchronously
                // (rare for locationCheck, but defensive).
                // R1: the visit recording's itemsPickedUp, filled here rather
                // than left a literal []. Unconditional (not gated on mana or
                // on who is driving) — the recording says what the walk
                // collected either way.
                this._noteItemTaken();
                if (this._inInstant) this._instantTold.add(locationName);
                const itemName = placedItemName(ev.itemId);
                this._notePickupForVisit(itemName);
                if (this._roomCostsMana() && !this._loopsDrivenAction) {
                    if (itemName && !this._directWalkItems.includes(itemName)) {
                        this._directWalkItems.push(itemName);
                    }
                    if (!this._directWalkLocations.includes(locationName)) {
                        this._directWalkLocations.push(locationName);
                    }
                    // Path-to-location captures (the old bestPaths
                    // recording) are gone; saved queues persist only
                    // on region exit (see _finalizeVisitOnExit, called
                    // from the exit_cross branch below).
                }
                // system:locationCheck (not user:) — keyboard play
                // and bot play both route through here; using system:
                // avoids the Phase 2 intercept swallowing the bot's
                // own pickups.
                dispatcher.publish('system:locationCheck', {
                    locationName,
                    regionName: this.currentRegionId,
                }, { initialTarget: 'bottom' });
            } else if (ev.type === 'consumable_pickup') {
                // X1: NOT a location check — a direct cross-substrate
                // grant. Human keyboard play always collects (S6: the
                // collect setting is bot-only). The claim guard lives in
                // the visualizer so keyboard and bot play share one
                // collected set — otherwise pacing back and forth over a
                // tile would re-grant on every step.
                if (this._claimConsumableTile(ev.position)) {
                    this._grantConsumableTile(ev.grant, ev.position);
                }
            } else if (ev.type === 'mana_pickup') {
                if (this._claimConsumableTile(ev.position)) {
                    this._grantManaTile(ev.amount, ev.position);
                }
            } else if (ev.type === 'exit_cross') {
                const exit = this.world.exits.get(ev.exit_id);
                if (!exit?.targetRegion) continue;
                beforeExit?.();
                // Finalize the saved-queue recording for the
                // departing region BEFORE publishing user:regionMove
                // — the publish triggers _adoptLoadedRegion, which
                // clears _mazeQueue and starts a new recording.
                this._finalizeVisitOnExit(ev.exit_id ?? exit.exitName ?? null);
                dispatcher.publish('user:regionMove', this._exitMoveData(exit, { fromLoop }), { initialTarget: 'bottom' });
            }
        }
    }

    // --- localStorage ---

    _loadFromLocalStorage() {
        try {
            // The retired Generator's saved params: dropped, never read.
            localStorage.removeItem(RETIRED_PARAMS_KEY);
        } catch (e) {
            // ignore
        }
        try {
            const view = localStorage.getItem(LS_VIEW_KEY);
            if (view) {
                const parsed = JSON.parse(view);
                this.fogEnabled = !!parsed?.fogEnabled;
                if (typeof parsed?.seedlingArt === 'boolean') this.seedlingArtEnabled = parsed.seedlingArt;
                // A stored genControlsVisible (the retired toggle) is ignored
                // and dropped by the next save. Stored section ids this panel
                // no longer has (the old 'parameters', 'playback', 'editor')
                // are dropped: those sections start at their defaults.
                const known = (ids) => (Array.isArray(ids) ? ids : [])
                    .filter((id) => Object.hasOwn(MAZE_SECTION_DEFAULT_OPEN, id));
                this.collapsedSections = new Set(known(parsed?.collapsedSections));
                this.expandedSections = new Set(known(parsed?.expandedSections)
                    .filter((id) => !this.collapsedSections.has(id)));
            }
        } catch (e) {
            // ignore
        }
    }

    _saveViewSettings() {
        try {
            localStorage.setItem(LS_VIEW_KEY, JSON.stringify({
                fogEnabled: this.fogEnabled,
                seedlingArt: this.seedlingArtEnabled,
                collapsedSections: Array.from(this.collapsedSections),
                expandedSections: Array.from(this.expandedSections),
            }));
        } catch (e) {
            // ignore
        }
    }
}

function countFalseRules(compiled) {
    let count = 0;
    for (const arr of [compiled.exits ?? [], compiled.locations ?? []]) {
        for (const entry of arr) {
            if (isFalseRule(entry.rule)) count += 1;
        }
    }
    return count;
}

function isFalseRule(rule) {
    return rule?.rule === 'False_';
}

function formatLogEntry(entry) {
    if (!entry) return '';
    if (entry.description) return entry.description;
    if (entry.type === 'step') {
        const eventStr = entry.events?.length ? `  [${entry.events.join('; ')}]` : '';
        return `step ${entry.input}: (${entry.from.x},${entry.from.y}) → (${entry.to.x},${entry.to.y})${eventStr}`;
    }
    return entry.type;
}

function describeRule(rule) {
    if (!rule) return '(none)';
    if (rule.rule === 'True_') return 'True_';
    if (rule.rule === 'False_') return 'False_  ⚠';
    if (rule.rule === 'Has') return `Has(${rule.args?.item_name ?? '?'})`;
    if (rule.rule === 'HasAll') return `HasAll(${(rule.args?.item_names ?? rule.args?.items ?? []).join(', ')})`;
    if (rule.rule === 'HasAny') return `HasAny(${(rule.args?.item_names ?? rule.args?.items ?? []).join(', ')})`;
    if (rule.rule === 'And') return `And(${(rule.children ?? []).map(describeRule).join(', ')})`;
    if (rule.rule === 'Or') return `Or(${(rule.children ?? []).map(describeRule).join(', ')})`;
    return rule.rule ?? JSON.stringify(rule);
}
