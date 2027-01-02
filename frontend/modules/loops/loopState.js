/**
 * Loop state manager for the incremental game
 * Manages game state for the loop mode, including:
 * - Experience levels for regions
 * - Action queue
 * - Mana resources
 * - Loop progress and reset logic
 */

// REMOVED: import { stateManagerSingleton } from '../stateManager/index.js';
// Correctly import the default export from the singleton file if needed
// import stateManagerSingleton from '../stateManager/stateManagerSingleton.js';
// REMOVED: import eventBus from '../../app/core/eventBus.js';
import {
  proposedLinearReduction,
  applyRegionXpCostEffect,
} from './xpFormulas.js';
import { ALREADY_THROUGH, dialogs, newLoopQuestion } from './askNewLoop.js';
import { getBotSender } from '../regionView/clickActions.js';
import { ActionQueueManager } from './actionQueueManager.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { HELD_NAME, toldPlaceName, toldQueueEntry } from '../discovery/nameGate.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import {
  customActionRowOf, customActionBaseCost, customActionDefaultCost, customActionLabel, customActionXpDiscounts,
} from '../shared/procgen/loopCustomActions.js';
import {
  botHonorsInstant, captureShapeOf, offersPlayback, solverKindOf, SOLVER_KINDS,
} from '../procgenCore/substratePredicates.js';
import { originalOf, stepIdOf } from '../gameState/pathEntry.js';
import { drawnWayOf } from './drawnWay.js';
import { arrivalKeyOf, assignRecordingTags, blockKeyOf, exitKeyOf, leavingMoveOf, nextEntryIn, nextOnWay, resolveQueueBlocks, visitAt, wayFrom } from './blockIdentity.js';
import { levelBlocksOf, NO_LEVELS } from './levelBlocks.js';
import {
  deleteSavedQueue, getSavedQueues, getSavedQueuesFrom, saveQueue, updateNumbers, hasPlayableRecording, hasSummaryRecording,
} from './savedQueueStore.js';
import { BlockAnnotationTracker, itemKey } from './blockAnnotations.js';
import { itemsAt, measuredMana } from './expectedAmounts.js';
import { VisitMeter } from './visitMeter.js';
import { WalkPrices } from './walkPrices.js';
import { hashRulesData } from '../shared/rulesHash.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { readSave, saveKeyOf, writeSave } from './loopSaves.js';
import { isLoopModePlanningSource, isPanelMove } from './loopModeExemptions.js';
import {
  DEFAULT_TIME_DRAIN_PER_SECOND,
  DEFAULT_REGION_COST,
  DEFAULT_LOCATION_COST,
} from './costDataManager.js';
// The explore multiplier and the start-region rule's zero are the generic
// model's, not the store's: they are stated once beside the rest of the block
// vocabulary, and imported from the generator the way every runtime reader does.
import {
  DEFAULT_EXPLORE_MULTIPLIER,
  START_REGION_MOVE_COST,
} from '../shared/procgen/loopCostGenerator.js';
// ⛓ APWORLD SUBSTRATE CHANGE S3 — the loop reset lands where the LOAD put the
// player, by the ONE start-hop rule (`skipsStart`: the *Skip the menu* setting
// AND exactly one exit). A pure module (it imports only `rulesGraph`), so this
// is not a dependency on the menu panel's wiring.
import { SKIP_MENU_DEFAULT, skipsStart } from '../menuPanel/menuPanelEngine.js';
import { isMenuRegion } from '../shared/procgen/menuRegion.js';
import { strictQueueRefusal } from './strictQueueActions.js';
import { runNewLoop } from './newLoop.js';
import { exitLabel } from './exitNames.js';
import { exitShutWhy } from './exitShut.js';
import { getPanelOpener } from '../../app/core/panelOpener.js';
import { PLAYBACK_WALK_FAILED_EVENT } from '../procgenCore/playbackEvents.js';

/**
 * Tick period of the SUMMARY substrates' live-play time drain (M5). One
 * second: the drain rate is stated per second, and the tick count during a
 * Record park IS the visit's recorded duration.
 */
const TIME_DRAIN_INTERVAL_MS = 1000;
/** So long a game may take to begin before Loops says that it waits behind another tab (⚖ the maintainer 2026-12-26, d515a1c6). */
const GAME_WAIT_SECONDS = 15;
// Percent-of-progress slack for "the pool pays exactly this action" (LOOPS-I1).
const PROGRESS_EPSILON = 1e-9;

/** A play-clock `stats` object reduced to its finite-number fields (N4): it is stored in a recording. */
function plainNumbers(stats) {
  const out = {};
  for (const [k, v] of Object.entries(stats ?? {})) if (Number.isFinite(v)) out[k] = v;
  return out;
}

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('loopState', message, ...data);
  } else {
    const consoleMethod =
      console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[loopState] ${message}`, ...data);
  }
}

/**
 * The COARSE meaning of one recorded entry, or null when it has none.
 *
 * Two vocabularies reach `_applyCoarseReplacement` and this is the seam
 * between them:
 *   - the shared actionQueue entry (`actionType` / `actionId`) a FINE
 *     substrate's recording carries — jta, omsi and, since slice Q-b, the
 *     maze; and
 *   - loops' OWN path vocabulary (`type` / `locationName`), which is what
 *     `_liveCaptureBuffer` holds for a coarse or summary substrate and what
 *     `gameState`'s path entries speak.
 *
 * ⛔ Reading both is deliberate and TEMPORARY: the user has ruled that
 * gameState and actionQueue converge later, in the cross-substrate viewer's
 * own arc (plan §26). That arc deletes the second branch; nothing else here
 * has to move for it. Converting the buffer now is explicitly NOT this slice.
 *
 * @param {object} entry
 * @returns {{kind:'locationCheck', name:string}|{kind:'explore'}|null}
 */
export function coarseOf(entry) {
  if (!entry || typeof entry !== 'object') return null;
  // (i) the shared actionQueue vocabulary
  if (typeof entry.actionType === 'string') {
    if (entry.actionType === 'locationCheck' && entry.actionId) {
      return { kind: 'locationCheck', name: entry.actionId };
    }
    if (entry.actionType === 'explore') return { kind: 'explore' };
    return null;
  }
  // (ii) loops' own path vocabulary
  if (entry.type === 'locationCheck' && entry.locationName) {
    return { kind: 'locationCheck', name: entry.locationName };
  }
  if (entry.type === 'explore') return { kind: 'explore' };
  return null;
}

/** A queue action that explores its region (the queue speaks it as an explore `customAction`). */
function isExploreAction(action) {
  return action?.type === 'customAction' && action.actionName === 'explore';
}

export class LoopState {
  constructor() {
    // Injected dependencies (will be set via setDependencies)
    this.eventBus = null;
    this.stateManager = null;
    this.dispatcher = null;
    this.gameState = null; // NEW: gameState API
    this.costDataManager = null; // Cost data for per-region/per-location costs

    // Action queue manager (will be initialized after gameState is set)
    this.actionQueueManager = null;
    this._question = null; // the open one of `askNewLoop`
    this.discoverySettings = () => null; // Discovery's, set by the module: what a name may tell
    this._standsAtGoneEntry = false; // the entry the queue stood at was taken out, and nothing has been played since
    this._movesNotTaken = new WeakSet(); // moves ticked as done though the player left by another exit (`originalOf`)

    // Resources (mana, manaPerItem) and region XP live in gameState now —
    // accessed below via delegating getters/setters for backward compat.
    // See gameState/state.js for the canonical state.

    // What the walks of the queue will cost, where a room is paid by the step.
    this._walkPrices = new WalkPrices({
      blockOf: (region) => this.blockNameOf(region),
      hookOf: (region) => this._stepPricesOf(region),
      warehouse: () => this._getWarehouse(),
      checked: () => this.stateManager?.getLatestStateSnapshot?.()?.checkedLocations ?? [],
      savedQueuesOf: (block) => getSavedQueues(this._rulesHash(), block, this._lookupSubstrateId(block)),
      loopStart: () => this._resolveLoopStartRegion(),
      loop: () => this._gs()?.loopResetCount ?? 0,
      queueRows: () => this._walkRows(),
      onPlanned: () => this.eventBus?.publish?.('loopState:queueUpdated', { queue: this.getActionQueue(), walksPriced: true }),
    });

    // Action processing - now based on gameState path
    this.currentActionIndex = 0; // Index in the gameState path
    this._closedPanels = new Set(); // panels the player closed, or that were refused: Loops opens none of them again until they are open
    this._openingPanel = null; // while a block's panel opens: whoever waits for it
    this.currentAction = null; // Current action being processed
    this.isProcessing = false;
    this.isPaused = false; // Not paused — idle (no queue started yet)
    this._queueCompleted = false; // True after queue runs to the end (distinct from idle)
    // Why the queue completed: 'queueEnd' (the ordinary end-of-queue with
    // auto-restart off) or 'zeroCostPass' (the free-pass park below). Read
    // by loopUI's status line; meaningless while _queueCompleted is false.
    this._queueCompletedReason = null;
    // Mana actually spent since the cursor last snapped to index 0 — the
    // current PASS over the queue. Read at the auto-restart wrap: a pass
    // that cost nothing must NOT wrap (see _completeCurrentAction).
    // Measured rather than summed from the queue because costs are
    // dynamic (region XP effects, per-block Instant, live-play drains).
    this._passManaSpent = 0;
    // gameState's `manaSpends` when the last entry was done, or the pass began: another number now, and the entry cost mana.
    this._spendsBefore = 0;
    // gameState's mana at the start of the current pass, or null when it
    // couldn't be read. Second, independent witness for the same question:
    // substrates that own their own economy (resourceChannels) deduct
    // straight from gameState and never touch _spendMana, so the tally
    // alone would call their passes free.
    this._passStartMana = null;
    this.autoRestartQueue = false; // Flag to auto-restart queue when complete
    this._stoppedByManaOut = false; // a game's walk for the queue spent the last mana; its new loop is about to begin
    this.autoResumeOnNewAction = false; // Flag to auto-resume when a new action is added after completion
    this.autoRemoveCompleted = false; // Flag to auto-remove completed actions from queue
    this.gameSpeed = 100; // Multiplier for processing speed

    // Test mode flags
    this.instantMode = false; // When true, actions complete in one frame
    // noManaDepletionReset and manaDebt now live in gameState (test-mode flags).

    // Phase 6: substrate-handled completion. When non-null, we're
    // currently parked waiting for a substrate panel to walk through
    // its tile-by-tile execution and publish
    // loops:substrateActionCompleted.
    this._delegatedAction = null;
    this._delegatedRegion = null; // where that walk is: its own crossings move it
    // Step button: when true, the queue stops (transitions to paused)
    // after the next action completes — including substrate-delegated
    // walks (whole logical action) and out-of-mana resets (reset is
    // the step). Set by step(); cleared on completion or reset.
    this._stepMode = false;
    // The setting "Auto-open games" (box in the Loops panel, button in row 2 of the Mana line): off, no room's game comes
    // to the front by itself. Kept up to date by loops/index.js; the games ask it through `loops.isFocusLocked`.
    this.autoOpenGames = true;
    // The game that waits behind another tab, {region, panel}, or null (`_watchGameStart`); the block whose turn is counted,
    // and its seconds.
    this.waitingGame = null;
    this.gameWaitSeconds = GAME_WAIT_SECONDS;
    this._turn = { key: null, seconds: 0 };
    // Phase 6g: signal flag set across _handleSubstrateActionCompleted →
    // _completeCurrentAction → _applyActionEffects. Read by the
    // regionMove case to suppress its user:regionMove dispatch when
    // the substrate already dispatched one from onExitCross.
    this._completedViaDelegation = false;

    // Manual mode state. When the queue's current action is of type
    // 'manual', _processFrame stops accruing progress, auto-activates
    // the substrate panel for the region, and waits for either a
    // gameState:manaChanged → 0 (triggers loop reset) or a
    // user:regionMove (advances past the manual entry if the target
    // region matches the next regionMove in the queue; otherwise
    // goes on at the next entry that fits, `_leaveByAnotherWay`).
    //
    // _manualActionEntered is a guard so the auto-activate +
    // _manualEntered publish only fire once per manual entry, not on
    // every frame.
    this._manualActionEntered = false;
    // Per-region manual mode (the Manual checkbox on a region block).
    // When the queue cursor reaches an action whose sourceRegion is
    // flagged here, the queue parks and the player drives the region
    // by hand; its queued actions display as the expected outcome.
    // Exiting through the expected exit resumes the queue past the
    // region's whole segment; any other exit goes on at the
    // next entry that fits. Survives loop resets (cleared by
    // resetForNewRules / hard reset, like repeatExploreStates).
    this.manualRegionStates = new Map(); // regionName -> true
    // Per-block mode map (the mode-radio system that replaces the Manual
    // checkbox). Keyed by blockKeyOf(region, instanceNumber) so each
    // region VISIT gets its own mode instead of a whole region sharing
    // one checkbox. Values are a small string enum, currently
    // 'manual' | 'playback' (extensible: 'record' | 'bot' land in later
    // phases). Absent key → fall back to the legacy region checkbox
    // (manualRegionStates, for migrated saves) then to defaultBlockMode.
    // Serialized like manualRegionStates; survives loop resets, cleared
    // by resetForNewRules.
    this.blockModeStates = new Map(); // 'region#instance' -> mode
    // Per-block Instant toggle (M3). Keyed the same way as blockModeStates.
    // A truthy entry means "run this block headlessly in one frame" — it
    // applies to Playback/Bot blocks on substrates that DECLARE
    // loopSupport.instant. Absent key → not instant. Serialized alongside
    // blockModeStates; cleared by resetForNewRules. Distinct from the
    // GLOBAL this.instantMode debug flag (which instant-completes ALL
    // blocks) — the two OR together in the generic timer.
    this.blockInstantStates = new Map(); // 'region#instance' -> boolean
    // The queue the player picked for a block, by its id (`savedQueuesOf`). Kept and cleared like the modes.
    this.blockPicks = new Map(); // 'region#instance' -> recordedAt
    // Default mode applied to a block that has no stored mode. Mirrors
    // the schema-backed `defaultBlockMode` setting (loopUI pushes it in,
    // like instantMode). M4 flips this to 'record': a fresh
    // run live-plays each block once and (with auto-switch, default ON)
    // replays it thereafter. Capability-clamped in getBlockMode — a
    // substrate without Record falls back to Manual, then to Playback.
    this.defaultBlockMode = 'record';
    // Whether a successful Record-mode segment auto-switches its block to
    // Playback. Schema-backed setting (loopUI pushes it in, like
    // defaultBlockMode); default ON per the M2 ruling.
    this.autoSwitchToPlaybackAfterRecord = true;
    // The block currently being RECORDED ({region, instance}), or null.
    // Set when a Record-mode block parks; the manual wake handler
    // finalizes the capture on a SUCCESSFUL exit, and clears this
    // (discard) on wrong-exit / mana-out / reset.
    this._recordingBlock = null;
    this._keptTag = null; // its recording tag, once Loop mode has gone off while it is recorded
    // M3b loops-owned coarse capture: the queue-grade actions observed
    // during a parked Record block on a COARSE-ONLY substrate (one whose
    // registry entry supplies no takeLastRecording). The block's interior
    // is rewritten from this buffer on a successful exit; fine-grained
    // substrates (maze) keep their own full-visit recorder instead and
    // never touch this. Cleared on park, discard, and finalize.
    this._liveCaptureBuffer = [];
    // M4 slice 4: the economy annotations accumulating for the parked
    // Record block ({items, xp} deltas from block start), or null when no
    // block is recording. Built into the saved entry's `annotations` field
    // on a successful exit; discarded with the recording otherwise.
    // See blockAnnotations.js.
    this._annotationTracker = null;
    // What the visit under way did to the mana and the items, in every mode (`_beginVisit`).
    this._visit = new VisitMeter(0);
    // What a game's bag holds when a loop begins, by item key, as that game told (`substrate:itemsChanged`, `kept`).
    this._keptItems = new Map(); // substrateId -> {key: count}
    // M5: the 1 Hz live-play time drain for SUMMARY substrates (runner,
    // bounce), whose visits are priced by how long they take rather than by
    // what they do. The interval runs only while loop mode is active and
    // every tick self-gates on livePlayRegion(), so an unparked, paused or
    // stopped queue costs nothing. `_summaryDrainSeconds` counts the
    // ticks charged during the parked block — that count IS the recorded
    // duration (slice 3), which excludes pauses for free.
    this._drainIntervalId = null;
    this._summaryDrainSeconds = 0;
    // N3b: the last PLAY-CLOCK report ({region, running}) from a substrate
    // that declares `loopSupport.playClock` — its page says whether its own
    // clock is advancing (a game waiting for a key, or paused, is not). A
    // stopped clock suspends the drain for that region, and so does no report
    // yet for it: its game is not running (`_playClockAwaited`). Set by
    // the `substrate:playClock` event, dropped when the region changes.
    this._playClock = null;
    // N4: a GAME-TIME play clock (a report that carries `stats.gameSeconds`)
    // is charged per whole game second the page played, not per wall second:
    // this counts the game seconds already charged for {region} on the
    // current visit (`from`: the game second they are counted from,
    // `_countPlayFromNow`). `_lastPlayStats` is the last stats object any play-clock
    // report carried ({region, stats}); a summary recording keeps it as
    // `playStats`. Neither is dropped by a region change before the capture
    // reads it (the departure's own wake persists the summary).
    this._gameClockCharged = null;
    // A play-clock visit tail is being settled (_settlePlayClockTail): its own
    // report and charge must not settle it again.
    this._settlingPlayClock = false;
    this._lastPlayStats = null;
    // M5: the performed actions of a summary visit that carried an EXPLICIT
    // loop_costs price. Stored with the recording so Playback can re-price
    // them at the current XP level (the duration covers everything else,
    // which is free by default). Cleared with the capture.
    this._summaryCostedActions = [];
    // The last queue index at which the Playback bound-recording lookup
    // ran, so a non-recording playback block doesn't re-resolve tags every
    // frame while it advances through the generic auto path.
    this._boundReplayCheckedIndex = -1;
    // Region currently being played manually via the mode radios; null
    // when parked on a legacy 'manual' entry instead.
    // Discriminates the two modes inside the shared wake handlers.
    this._manualRegionName = null;
    // One object per replay Loops started, while it runs in the parked block; null: nothing plays there.
    this._runningReplay = null;
    this._replayStopped = false;
    // PAUSE HOLDS THE PLAYER (⚖ the maintainer 2026-12-26, 6a3f81b5): `{controller, still}` while a game holds the walk or the
    // recording Loops started there; `still`: the step under way has ended. A Bot's `_delegatedAction` stays meanwhile.
    this._hold = null;
    // Bot-backed queue execution (substrates whose loopSupport
    // declares executeVia: 'solver', e.g. bounce). The queue
    // parks on the action while the playback bot walks to the target
    // on real physics; completion arrives via the resulting
    // locationCheck / regionChanged events. Holds the in-flight
    // action, like _delegatedAction does for maze delegation.
    this._botExecutedAction = null;
    // MANUAL, OFF THE QUEUE (⚖ the maintainer 2026-12-25, ae1ba0d8): the player is where no later entry fits and plays on by
    // hand. `{region, after}`: where they are, and the last queue index that was passed. The queue is parked meanwhile
    // (`_manualActionEntered`); each region entered is looked at again. Null while the queue plays; a new loop clears it.
    this._offQueue = null;
    this._newWayOutAt = null; // while a block's way out is replaced: the path index of the new one
    // Block key → the door the player really came in by, `{arrivalKey, sourceRegion, exitName, into}`, where the plan has another (`_noteDoor`).
    this._doors = new Map();
    // The last start-gate refusal (ActionNodes design §3): which entry, which
    // region, and why. Cleared by a loop reset and a rules load.
    this.lastActionRefusal = null;
    // Cached raw rules data — populated by the
    // stateManager:rawJsonDataLoaded subscriber in _setupEventListeners.
    // Used by the saved-queue lookup (needs the
    // rules-hash to key savedQueueStore buckets).
    this._cachedRulesData = null;
    // The slot those rules were loaded for (the same event) — S3's start rule.
    this._cachedPlayerId = null;
    this._numbersOfOldWorld = false; // from the new rules until the reset
    this._savesItself = false; // the timer saves this world: played, saved or loaded since it was loaded
    this._queueOfLoad = '[]'; // what the load itself put into the queue

    // REMOVED: Discovery tracking
    // this.discoveredRegions = new Set(['Menu']); // Start with Menu discovered
    // this.discoveredLocations = new Set();
    // this.discoveredExits = new Map(); // regionName -> Set of exit names
    this.repeatExploreStates = new Map(); // block name -> boolean

    // REMOVED: Initialize exits for the starting region
    // this.discoveredExits.set('Menu', new Set());

    // Animation frame tracking
    this._animationFrameId = null;

    // Auto-save interval
    this._saveIntervalId = null;
  }

  // Mana / XP / manaDebt / noManaDepletionReset live on the GameState
  // instance. Use `this._gs()` internally to reach them; outside callers
  // go through `gameStateAPI.getState()`.

  _gs() {
    if (this._gameStateInstance) return this._gameStateInstance;
    if (this.gameState && typeof this.gameState.getState === 'function') {
      this._gameStateInstance = this.gameState.getState();
      return this._gameStateInstance;
    }
    return null;
  }

  /**
   * Is leaving this region free? Yes for the MENU: a start region called
   * "Menu" (`shared/procgen/menuRegion.js`; ⚖ the maintainer 2026-12-30: a
   * start with another name costs like any other region). The ONE predicate
   * behind the free-by-rule move (⚖ 2026-09-06, model (A)) — `_calculateActionCost` below,
   * `shared/queueAnalysis.getBaseCost`, `loopUI._estimateActionCost` and
   * `loopBlockBuilder`'s per-exit cost label all ask this and answer
   * `START_REGION_MOVE_COST`, so there is one implementation of "is it free",
   * not four.
   *
   * The injected gameState API already carries `isStartRegion`
   * (`loops/index.js`'s `gameStateAPI`); the GameState instance is the fallback
   * for callers that set only `_gameStateInstance`. Anything else answers
   * false, which prices the move exactly as before the rule existed.
   *
   * @param {string} regionName
   * @returns {boolean}
   */
  leavesFree(regionName) {
    if (typeof regionName !== 'string' || regionName === '') return false;
    const parts = this.levels().partsOf(this.blockNameOf(regionName)); // leaving a level costs the same from each part
    if (typeof this.gameState?.isStartRegion === 'function') {
      return parts.some((p) => isMenuRegion(p) && this.gameState.isStartRegion(p) === true);
    }
    return parts.some((p) => isMenuRegion(p) && this._gs()?.isStartRegion?.(p) === true);
  }

  /**
   * Sets the required dependencies for the LoopState instance.
   * Should be called before or during initialize.
   * @param {object} dependencies - Object containing dependencies.
   * @param {EventBus} dependencies.eventBus - The application's event bus instance.
   * @param {StateManager} dependencies.stateManager - The application's state manager instance.
   * @param {Object} dependencies.gameState - The gameState API functions.
   */
  setDependencies(dependencies) {
    if (!dependencies.eventBus || !dependencies.stateManager) {
      log(
        'error',
        '[LoopState] Missing required dependencies (eventBus, stateManager).'
      );
      return;
    }
    log('info', '[LoopState] Setting dependencies...');
    this.eventBus = dependencies.eventBus;
    this.stateManager = dependencies.stateManager;
    this.dispatcher = dependencies.dispatcher || null;
    this.gameState = dependencies.gameState; // Store gameState API

    // Initialize ActionQueueManager now that we have gameState
    if (this.gameState) {
      this.actionQueueManager = new ActionQueueManager(this.gameState);
      log('info', '[LoopState] ActionQueueManager initialized');
    }

    // Re-setup listeners that depend on the event bus
    this._setupEventListeners();
  }

  /**
   * Set the cost data manager for per-region/per-location cost lookups.
   * Called after costDataManager is created (it's initialized after loopState).
   */
  setCostDataManager(costDataManager) {
    this.costDataManager = costDataManager;
    this.costDataManager?.setRegionKeyOf?.(this.levels().poolKeyOf);
    log('info', '[LoopState] CostDataManager set');
  }

  /**
   * Sets up event listeners for game events.
   * (snapshotUpdated → recalculateMaxMana now lives in gameState/index.js,
   * since gameState owns the mana state.)
   */
  _setupEventListeners() {
    if (!this.eventBus) {
      log(
        'warn',
        '[LoopState] Attempted to set up event listeners before eventBus dependency was set.'
      );
      return;
    }
    // Phase 6: substrate-handled completion. Resume the queue when
    // the substrate panel finishes its tile-by-tile walk.
    this.eventBus.subscribe('loops:substrateActionCompleted', (data) => {
      this._handleSubstrateActionCompleted(data);
    });
    // A game's own new loop (its mana ran out, `fireLoopResetTeleport`): the queue starts over here, before the move
    // to the start, so nothing parked reads that move as play. It goes on in `announceForeignNewLoop`, after it.
    this.eventBus.subscribe('gameState:loopReset', () => {
      if (!this._startingNewLoop) this._resetQueueForForeignLoop();
      this._beginVisit();
    });
    this.eventBus.subscribe('gameState:manaChanged', (data) => this._visit.notePool(this._loopMana(), data?.lowest, data?.uncounted));
    // What a visit did last, told before the move that ends it; the pool pays it after the move, `uncounted`.
    this.eventBus.subscribe('substrate:visitMana', ({ net, lowest } = {}) => this._visit.noteMana(net, lowest));
    // A game tells what it did to its own items: `changes`, {name: {net, lowest}}, in the order it happened. `wiped`: its
    // bag was emptied first, so nothing that was carried in helps this visit any more. `kept`, {name: count}: what its bag
    // will hold when the next loop begins.
    this.eventBus.subscribe('substrate:itemsChanged', ({ substrateId, wiped, changes, kept } = {}) => {
      if (wiped) this._visit.forgetItems(itemKey(substrateId, '*'));
      for (const [name, { net, lowest }] of Object.entries(changes ?? {})) this._visit.noteItem(itemKey(substrateId, name), net, lowest);
      if (kept) this._keptItems.set(substrateId, Object.fromEntries(Object.entries(kept).map(([name, n]) => [itemKey(substrateId, name), n])));
    });

    // Manual mode wake handlers. Active only while a manual entry is
    // the queue's current action (the handlers themselves bail out
    // otherwise). Mana-zero triggers a loop reset; region change
    // either advances past the manual entry (on matching destination)
    // or goes on at the next entry that fits (on mismatch). We subscribe to
    // gameState:regionChanged rather than dispatcher's user:regionMove
    // because the regionChanged event is the authoritative "player
    // is now in region X" signal — it fires after gameState's
    // handler completes, so currentRegion reflects the move.
    this.eventBus.subscribe('gameState:pathUpdated', (data) => {
      this._wayDrawn = this._entriesToDraw(); // what a panel that heard this before us has drawn
      this._followQueueEdit(data);
      this._tellWayDrawn();
    });
    for (const change of ['loopState:queueUpdated', 'loopState:queueLeftPlan', 'loopState:manualResumed', 'loopState:loopReset', 'loopState:blockModeChanged',
      'gameState:loopModeChanged']) this.eventBus.subscribe(change, () => this._tellWayDrawn());
    for (const change of ['gameState:loopReset', 'gameState:loopModeChanged']) this.eventBus.subscribe(change, () => this._closeQuestion());
    this.eventBus.subscribe('gameState:regionChanged', () => { // also told without a move, to a page that connects late (`resync`)
      if (this._question?.room && this._question.room !== this.gameState?.getCurrentRegion?.()) this._closeQuestion();
    });
    this.eventBus.subscribe('gameState:manaEmpty', () => {
      this._handleManualWake_mana();
    });
    this.eventBus.subscribe('gameState:regionChanged', (data) => {
      // A `resync` is a newly connected iframe/window being told where the
      // player already is (iframeAdapter, windowAdapter, gameState's
      // appReady handler), not a move. Read as one, it stopped a parked
      // queue whose next region differs — the bundled boot connects the
      // substrate iframes during the first rows (tasw-record-coarse-autoswitch).
      if (data?.resync) return;
      // ⛓ PLAY CLOCK TAIL — a LIVE park on a play-clock region ends here: its last seconds are charged BEFORE the
      // wake finalises a Record capture (its duration) and before the clear below drops the report. A Bot park
      // settles in its own completion/stop (_completeBotExecutedAction, _stopBotExecutedAction).
      const live = this.livePlayRegion();
      if (live && live !== data?.newRegion && this._regionDrainsTime(live)) {
        this._settlePlayClockTail(live, { live: true });
      }
      const visit = this._visit;
      this._wakeOnRegionChange(data);
      // The next visit begins once the old room is paid. The manual wake has begun it by then; no other wake has.
      if (this._visit === visit && !this._sameRoom(data?.oldRegion, data?.newRegion)) this._beginVisit();
    });

    // Cache raw rules data for the saved-queue
    // lookup. stateManager doesn't expose a persistent getter, so
    // each consumer that needs the raw JSON caches its own copy.
    this.eventBus.subscribe('stateManager:rawJsonDataLoaded', (data) => {
      // The numbers are still the old world's: they are reset only when the state manager has the new rules.
      this._numbersOfOldWorld = this._cachedRulesData !== null;
      this._cachedRulesData = data?.rawJsonData ?? null;
      this._cachedPlayerId = data?.selectedPlayerInfo?.playerId ?? null;
      this._setLevels(levelBlocksOf({ rules: this._cachedRulesData, playerId: this._cachedPlayerId, registry: substrateRegistry }));
    });

    // An item one game gives another. The game that gets it leaves it out of its own `substrate:itemsChanged`.
    this.eventBus.subscribe('crossSubstrate:itemGranted', (data) => {
      if (data?.again) return; // counted when it was picked up
      const count = (typeof data?.count === 'number' && data.count > 0) ? data.count : 1;
      this._visit.noteItem(itemKey(data?.to, data?.itemType), count);
      this._annotationTracker?.noteItemDelta(itemKey(data?.to, data?.itemType), count);
    });
    // The substrate records the visit from its start again (a Reset in the maze): so does what the block says of it.
    this.eventBus.subscribe('loops:canRecordChanged', ({ region, startedOver } = {}) => {
      if (!startedOver) return;
      if (this.blockNameOf(region) === this.blockNameOf(this._gs()?.getCurrentRegion?.())) this._beginVisit();
      if (this._annotationTracker && this._recordingBlock?.region === this.blockNameOf(region)) this._annotationTracker = new BlockAnnotationTracker();
    });

    // M5: the summary substrates' live-play time drain runs for exactly as
    // long as loop mode does. gameState is the sole writer of the flag and
    // publishes only on an actual change, so this is the one edge to track.
    this.eventBus.subscribe('gameState:loopModeChanged', (data) => {
      if (data?.active) this.startTimeDrain();
      else {
        this.stopTimeDrain();
        this._endLoopMode();
      }
    });
    // N3b: a play-clock substrate's page reports whether its clock runs
    // (flashSubstrate/bridge.js relays `__swfBridge.setPlayClock`). A region
    // change drops a report for any other region, so a revisit starts from
    // "no report" (free) until the page speaks again.
    this.eventBus.subscribe('substrate:playClock', (data) => {
      this.notePlayClock(data?.region, data?.running, data?.stats);
      this._watchGameStart(0);
    });
    this.eventBus.subscribe('loopState:pauseStateChanged', () => this._watchGameStart(0));
    // A location can be checked without a `user:locationCheck` (an event the game reports to the state manager itself).
    // After every listener of the snapshot: whoever drives the queue may end it on the same news (the Playback Bot does),
    // and an entry is finished once.
    this.eventBus.subscribe('stateManager:snapshotUpdated', () => {
      if (this._botExecutedAction?.type === 'locationCheck') queueMicrotask(() => this._handleBotWake_snapshot());
    });
    this.eventBus.subscribe('gameState:regionChanged', (data) => {
      if (this._playClock && this._playClock.region !== data?.newRegion) this._playClock = null;
      if (this._gameClockCharged && this._gameClockCharged.region !== data?.newRegion) this._gameClockCharged = null;
    });
    // Loop mode may already be on when dependencies land (a preset with
    // loop_costs auto-enables it before loops finishes wiring).
    if (this._gs()?.isLoopModeActive) this.startTimeDrain();
  }

  /**
   * The player went on at once from the room a move led to (`fell`, `procgenPlayer`'s `moveOnArrival`), and that room's row is the queue's
   * next: it is done, as if it had been played. A queue that is paused at it, as after a Step, stays paused at the row after it. A walk or a
   * block that is under way already hears of the fall as of any way out.
   * @returns {boolean} whether that is what happened
   */
  _fellOn(data) {
    if (!data?.fell || !this.currentAction || !(this.isPaused || this.isProcessing)) return false;
    if (this._manualActionEntered || this._botExecutedAction || this._delegatedAction) return false;
    if (this.blockNameOf(this.currentAction.sourceRegion) !== this.blockNameOf(data.oldRegion)) return false;
    if (this._leavingMove()?.pathEntry.destinationRegion !== data.newRegion) return false;
    this._completeManualRegionSegment();
    this._noteDoor(data, this._indexAfter(this.currentActionIndex));
    this.currentAction = this.getActionQueue()[this.currentActionIndex];
    this._completeCurrentAction({ alreadyTold: true }); // the player has gone already
    return true;
  }

  _wakeOnRegionChange(data) {
    // With Loop mode on again a queue may wait for this very move: it hears of it too.
    if (this._keptTag && this._recordingBlock) this._endKeptRecording(data);
    if (this._fellOn(data)) return;
    if (this._handleTimerWake_regionChanged(data)) return;
    this._handleManualWake_regionMove({
      targetRegion: data?.newRegion,
      oldRegion: data?.oldRegion,
      sourceRegion: data?.sourceRegion,
      fromReset: data?.fromReset,
      // M5: the exit the player actually crossed. gameState merges it in
      // from the originating user:regionMove (gameState/index.js), so the
      // summary recording can store the departure without loops needing
      // its own dispatcher receiver.
      exitName: data?.exitName,
      // Who sent the move, for `isPanelMove`.
      source: data?.source,
      fromLoop: data?.fromLoop,
    });
    this._handleBotWake_regionChanged(data?.newRegion, data ?? {});
    this._handleDelegatedWake_regionChanged(data);
  }

  // -------------------- What a visit did (visitMeter.js) --------------------

  /**
   * A visit begins here: at a room change once the old room is paid, at a new loop, where the substrate starts the visit
   * over, and where a recording begins to play. It runs in every mode, so a block switched to Record in the middle has
   * the whole visit, as the substrate's own recording has.
   */
  _beginVisit() { this._visit = new VisitMeter(this._loopMana()); }

  /** The loop's own part of the pool: an item that arrives with mana of its own is no gain of the visit. */
  _loopMana() {
    const gs = this._gs();
    return gs?.getLoopMana?.() ?? gs?.getCurrentMana?.() ?? 0;
  }

  /** Two parts of one level: a step between them ends no visit. */
  _sameRoom(one, other) { return one !== other && !!one && !!other && this.blockNameOf(one) === this.blockNameOf(other); }

  /**
   * A recording was played to its end: the visit's numbers are the queue's now (⚖ the maintainer 2026-12-26, eb0b63e9).
   * Whole or not at all: another visit began since (a new loop, started over), or `replay.untrue`, a step could not be made for
   * lack of something.
   * A visit to a room already played in this loop costs less (what is paid once is paid), so its `min` can be too low for a
   * first visit: never take it for a safe need.
   */
  _takeNumbersOf({ saved, visit, untrue }) {
    if (untrue || this._visit !== visit) return;
    updateNumbers(this._rulesHash(), saved.regionName, saved.substrate, saved.recordedAt, visit.numbers());
  }

  /**
   * Is the move `data` out of `region` the recording's own exit, by the name the move has for it (`exitName`)? A recording
   * without an exit is over with its last step (`onComplete`).
   */
  _leavesAsRecorded(saved, region, data, exitName) {
    const from = data?.sourceRegion ?? region;
    const same = (name) => !!name && !!exitName && exitKeyOf(from, name) === exitKeyOf(from, exitName);
    return !isPanelMove(data) && (same(saved.leftBy) || same(saved.departureExitId));
  }

  /**
   * Start the 1 Hz live-play time drain (M5). Idempotent — a second call
   * while it runs is a no-op, which matters because _setupEventListeners
   * runs again on every setDependencies.
   */
  startTimeDrain() {
    if (this._drainIntervalId !== null) return;
    if (typeof setInterval !== 'function') return;
    this._drainIntervalId = setInterval(() => {
      this._timeDrainTick();
      this._watchGameStart(TIME_DRAIN_INTERVAL_MS / 1000);
    }, TIME_DRAIN_INTERVAL_MS);
  }

  /** Stop the live-play time drain (M5). Idempotent. */
  stopTimeDrain() {
    if (this._drainIntervalId === null) return;
    clearInterval(this._drainIntervalId);
    this._drainIntervalId = null;
    this._setWaitingGame(null);
  }

  /**
   * One second of a SUMMARY substrate's region being PLAYED (M5, extended
   * by M6). Time is that category's economy, and Bot execution costs what
   * live play of the same content costs, so the drain runs in exactly two
   * states — parked live play, and a solver driving the region.
   *
   * The two are mutually exclusive by construction: livePlayRegion() is
   * null whenever _botExecutedAction is set, so a tick can never charge
   * twice. Everything else — idle, replaying, paused, the
   * wrong capture shape — costs nothing, with no separate suppression.
   */
  _timeDrainTick() {
    const liveRegion = this.livePlayRegion();
    if (liveRegion) {
      if (!this._regionDrainsTime(liveRegion)) return;
      // N3b: the game says its clock is not running (not started, paused,
      // cleared) — the second costs nothing and is not recorded. N4: a
      // game-time clock is charged the whole game seconds it played since
      // the last charge instead (none, while it is stopped).
      const seconds = this._takeDueDrainSeconds(liveRegion);
      if (seconds <= 0) return;
      // Duration is TIME PARKED, independent of what that time cost — a
      // zero-rate region still accrues seconds. Counted BEFORE the charge,
      // because charging can end the park: deductMana fires
      // gameState:manaEmpty synchronously, whose wake runs the depletion
      // reset (refilling the pool and discarding any in-progress capture).
      // Nothing may be touched after the charge on this path.
      this._summaryDrainSeconds += seconds;
      this._chargeLiveAction({ type: 'timeDrain', sourceRegion: liveRegion }, seconds);
      return;
    }
    const botRegion = this._botDrainRegion();
    if (!botRegion) return;
    // The same clock gates a bot: a bot-driven page reports its clock the
    // same way, so a bot waiting between goals costs what a waiting player does.
    const seconds = this._takeDueDrainSeconds(botRegion);
    if (seconds <= 0) return;
    // No _summaryDrainSeconds increment: that counter is Record-CAPTURE
    // state (it becomes the saved visit's duration), and a Bot block
    // records nothing. It stays owned by the live-play branch above.
    this._chargeLiveAction({ type: 'timeDrain', sourceRegion: botRegion }, seconds);
    // The one thing that may follow the charge here — and it must. A solver
    // park runs no frames, so the generic timer's _maybeResetForOOM never
    // gets a turn, and _handleManualWake_mana ignores a non-manual park:
    // without this the pool would run negative for as long as the bot keeps
    // walking. _maybeResetForOOM stops the walk, snaps the queue to index 0
    // and re-schedules a frame, so the Bot branch re-engages — the same
    // depletion-retry loop the queue has always had, reached from the only
    // spend that happens while no frame is running.
    this._maybeResetForOOM();
  }

  /**
   * Record a PLAY-CLOCK report (N3b): the substrate page playing `region`
   * says whether its own clock is advancing. Kept only for a region whose
   * substrate declares `loopSupport.playClock`; anything else is ignored,
   * so a substrate that never opted in can never make its time free.
   * The last report wins; `_timeDrainTick` consults it per region.
   */
  notePlayClock(region, running, stats = null) {
    if (typeof region !== 'string' || !region || typeof running !== 'boolean') return;
    if (!this._regionReportsPlayClock(region)) return;
    const prev = this._playClock;
    const gameSeconds = Number.isFinite(stats?.gameSeconds) && stats.gameSeconds >= 0 ? stats.gameSeconds : null;
    if (gameSeconds === null) {
      this._playClock = { region, running };
      return;
    }
    this._playClock = { region, running, gameSeconds };
    this._lastPlayStats = { region, stats: plainNumbers(stats) };
    // N4: the charged count belongs to one visit — a new region, or a page
    // counter that went back (the page was configured again), starts it over.
    const prevSeconds = prev?.region === region && typeof prev.gameSeconds === 'number' ? prev.gameSeconds : 0;
    if (this._gameClockCharged?.region !== region || gameSeconds < prevSeconds) {
      this._gameClockCharged = { region, seconds: 0 };
    }
    // A clock that stops settles at once: the seconds it played up to the
    // stop are charged now, before the clear or the exit that usually
    // follows can end the park (so a visit is charged floor(its game
    // seconds), whatever the speed and wherever the wall ticks fell).
    if (!running && this._drainIntervalId !== null) this._timeDrainTick();
  }

  /**
   * The seconds a drain tick charges `region` now, marked charged (N4). A
   * GAME-TIME clock (its last report carried `gameSeconds`): the whole game
   * seconds played since the last charge, whether it runs or not — a page
   * playing at 2× is charged 2 a wall second, and the same total for the
   * same play. Otherwise (N3b): 1, or 0 while the clock is reported stopped
   * or has not reported for this region yet (`_playClockAwaited`).
   */
  _takeDueDrainSeconds(region) {
    const clock = this._playClockOf(region);
    if (typeof clock?.gameSeconds === 'number') {
      const charged = this._gameClockCharged?.region === region ? this._gameClockCharged : null;
      const due = Math.floor(clock.gameSeconds - (charged?.from ?? 0) + 1e-9) - (charged?.seconds ?? 0); // 4.1 - 1.1 is 2.999…
      if (due <= 0) return 0;
      // marked BEFORE the charge: charging can run the depletion reset
      this._gameClockCharged = { ...charged, region, seconds: (charged?.seconds ?? 0) + due };
      return due;
    }
    if (!clock && this._playClockAwaited(region)) return 0;
    return this._playClockStopped(region) ? 0 : 1;
  }

  /**
   * ⛓ PLAY CLOCK TAIL (loops-play-clock-tail-charge) — charge what a play-clock visit played since its last charge,
   * at the moment its park ENDS. The drain ticks once a wall second and the page reports once a wall second, so when a
   * visit ends up to a wall second of reported play is not charged yet, and up to a wall second more is not reported
   * yet; at 4× that is up to 8 game seconds (measured on the generated-room Bot walk: 2 short at 1×, 1 at 2×, 0–4 at
   * 4× depending on where the ticks fell). The region change then drops the report, so neither was ever charged.
   *
   * Here: the substrate's `settlePlayClock(region)` reads its clock for the visit still open (Seedling:
   * `seedlingPlayClock.settleSeedlingPlayClock`), and the whole game seconds due are charged once, on the same
   * counter as the ticks (`_takeDueDrainSeconds`), so a tick that already took them leaves nothing here and nothing is
   * charged twice. Only for a substrate that offers `settlePlayClock` — one whose clock Loops polls instead of one
   * that reports every game second and a stop (Noiz2sa: its stop report settles at once in `notePlayClock`).
   *
   * `live`: the park is hand-play, whose seconds are also the Record capture's duration (`_summaryDrainSeconds`).
   * The charge does not run the depletion reset: the caller is mid-transition, and the next frame's
   * `_maybeResetForOOM` takes a pool this emptied (as for a Bot completion's own charge).
   * `pausing`: also for a game that reports by itself, up to its last report (`_chargePlayUpToPause`).
   */
  _settlePlayClockTail(region, { live = false, pausing = false } = {}) {
    if (this._settlingPlayClock || this._drainIntervalId === null) return;
    if (!region || typeof this._playClockOf(region)?.gameSeconds !== 'number') return;
    const settle = this._playClockSettler(region);
    if (!settle && !pausing) return;
    this._settlingPlayClock = true;
    try {
      try { settle?.(region); } catch { /* the last report stands */ }
      if (typeof this._playClockOf(region)?.gameSeconds !== 'number') return;
      const seconds = this._takeDueDrainSeconds(region);
      if (seconds <= 0) return;
      if (live) this._summaryDrainSeconds += seconds;
      this._chargeLiveAction({ type: 'timeDrain', sourceRegion: region }, seconds);
    } finally {
      this._settlingPlayClock = false;
    }
  }

  /**
   * Only time while the queue runs costs mana (⚖ the maintainer 2026-12-26, 05d956dd). A visit's clock runs on while the
   * queue stands still, so a queue that starts or resumes counts the visit's play from now. Not where Loops stops the queue
   * and goes on by itself: it ran all along, and what is due stays due. The part of a second is dropped.
   * ⛔ Such a caller of startProcessing/resumeProcessing must say `goesOn`: one that forgets it gives up to about two
   * played seconds away. The default errs for the player, never against them.
   */
  _countPlayFromNow() {
    const region = this.gameState?.getCurrentRegion?.() ?? null;
    if (!region || !this._regionReportsPlayClock(region)) return;
    try { this._playClockSettler(region)?.(region); } catch { /* the last report stands */ }
    const clock = this._playClockOf(region);
    if (typeof clock?.gameSeconds === 'number') this._gameClockCharged = { region, from: clock.gameSeconds, seconds: 0 };
  }

  /** The other end: what was played up to a pause is charged before the queue stands still. */
  _chargePlayUpToPause() {
    const live = this.livePlayRegion();
    const region = live ?? this.botSolverRegion();
    if (region && this._regionDrainsTime(region)) this._settlePlayClockTail(region, { live: live !== null, pausing: true });
  }

  /** The region's substrate's `settlePlayClock(region)`, or null (it reports on its own; see above). */
  _playClockSettler(region) {
    const substrateId = this._lookupSubstrateId(region);
    if (!substrateId) return null;
    try {
      const fn = substrateRegistry?.get?.(substrateId)?.settlePlayClock;
      return typeof fn === 'function' ? fn : null;
    } catch {
      return null;
    }
  }

  /** Whether a region's substrate opted into play-clock reports (N3b). */
  _regionReportsPlayClock(region) {
    const substrateId = this._lookupSubstrateId(region);
    if (!substrateId) return false;
    try {
      return substrateRegistry?.get?.(substrateId)?.loopSupport?.playClock === true;
    } catch {
      return false;
    }
  }

  /**
   * Whether the region's game says when it runs and has only not spoken yet: it is not running, so its time is free. Its
   * substrate declares `loopSupport.playClock`; `playClockReports()` on its entry answers false while the version of the
   * game that is mounted never reports (its time is charged by the wall clock).
   */
  _playClockAwaited(region) {
    if (!this._regionReportsPlayClock(region)) return false;
    try {
      return substrateRegistry.get(this._lookupSubstrateId(region)).playClockReports?.() !== false;
    } catch {
      return true;
    }
  }

  /**
   * The region's last report, or null when there is none that counts: a player who changes the version of the game inside a
   * room leaves the old version's report behind, and the new one may never report (`playClockReports`).
   */
  _playClockOf(region) {
    return this._playClock?.region === region && this._playClockAwaited(region) ? this._playClock : null;
  }

  /**
   * True only when the region's play clock was REPORTED stopped (N3b). No
   * report, a report for another region, or a running clock → false.
   */
  _playClockStopped(region) {
    return this._playClockOf(region)?.running === false;
  }

  /**
   * The region a SOLVER is currently driving, or null — regardless of
   * capture shape.
   *
   * Exposed as the loops public function 'botSolverRegion'. A substrate
   * whose clock is gated on live play needs it because `livePlayRegion()`
   * is deliberately null while a solver drives (its events pass on the
   * 'queueExecution' exemption instead): without this the substrate would
   * freeze the very solver it was asked to run. omsi's step gate is the
   * first caller (arc D2 slice 1).
   *
   * The park is per-action, so the answer is a REGION, not a boolean — the
   * queue may be parked on some other substrate's region entirely.
   */
  botSolverRegion() {
    const region = this._botExecutedAction?.sourceRegion;
    if (!region) return null;
    if (!this.isProcessing || this.isPaused) return null;
    return region;
  }

  /**
   * The region a SOLVER is currently driving on the time-drained economy,
   * or null (M6). Only the walkTo path qualifies: delegation is the maze's,
   * which is fine-grained and charges natively per tile.
   */
  _botDrainRegion() {
    const region = this.botSolverRegion();
    if (!region) return null;
    if (!this._regionDrainsTime(region)) return null;
    return region;
  }

  /**
   * Whether time played in `region` costs mana: a SUMMARY substrate's
   * (time is its economy, M5), or a COARSE one that declares
   * `loopSupport.playClock` and so reports its own game clock (⚖ user
   * 2026-10-12, Seedling: "Drain play time too"). A fine-grained substrate
   * charges natively per tile and never drains time; a coarse one without a
   * play clock is charged per queued action only.
   */
  _regionDrainsTime(region) {
    const shape = this._captureShapeForRegion(region);
    if (shape === 'summary') return true;
    return shape === 'coarse' && this._regionReportsPlayClock(region);
  }

  /**
   * Initialize the loop state when data is loaded
   */
  initialize() {
    // Ensure dependencies are set
    if (!this.stateManager || !this.eventBus) {
      log('error', '[LoopState] Cannot initialize: Dependencies not set.');
      return;
    }
    // REMOVED: Calculate initial mana based on current inventory
    // Initial mana will be set when the first snapshot arrives via the event listener.
    // this.recalculateMaxMana();

    // REMOVED: Initialize discoverable regions and exits
    // this._initializeDiscoverableData();

    // Set up auto-save timer
    this._setupAutoSave();

    // Automatic loading disabled — use the Load Game button in the UI instead
    // this.loadFromStorage();
  }

  /**
   * Get XP data for a region. Delegates to gameState.
   */
  getRegionXP(regionName) {
    const gs = this._gs();
    if (gs) return gs.getRegionXP(regionName);
    // Fallback when gameState isn't yet wired (shouldn't happen at runtime)
    return { level: 0, xp: 0, xpForNextLevel: 100 };
  }

  /** The level a block shows: the one its parts share; null when each part has its own (`levelBlocks.js`). */
  getBlockXP(name) {
    const { poolKeyOf, partsOf } = this.levels();
    return poolKeyOf(partsOf(name)[0]) === name ? this.getRegionXP(name) : null;
  }

  /**
   * Add XP to a region. Delegates to gameState (which fires
   * `gameState:xpChanged` on each level-up).
   */
  addRegionXP(regionName, amount) {
    const gs = this._gs();
    if (!gs) return;
    // ⛓ design §8: `xpGainScale` (per region in loop_costs, default 1) scales
    // the XP a region earns. Every loops award — the generic timer's tick and
    // `_spendMana` — comes through here. At the default the amount is passed
    // unchanged (× 1), so no world without the field earns differently.
    const scale = this.costDataManager?.getRegionXpGainScale?.(regionName) ?? 1;
    gs.addRegionXP(regionName, scale === 1 ? amount : amount * scale);
  }


  /**
   * Get the current action queue from gameState path
   * Delegates to ActionQueueManager
   * @returns {Array} Array of action objects
   */
  getActionQueue() {
    if (!this.actionQueueManager) {
      return [];
    }
    return this.actionQueueManager.getActionQueue();
  }

  /**
   * Queue an action by adding it to gameState path
   * @param {Object} action - Action to add
   * @param {string} targetRegion - Region to insert the action at (optional)
   * @param {number} targetInstance - Instance number to insert at (optional)
   */
  queueAction(action, targetRegion = null, targetInstance = null) {
    if (!this.gameState) {
      log('error', '[LoopState] Cannot queue action: gameState not available');
      return;
    }

    // Map action types to gameState path entries
    if (action.type === 'customAction') {
      if (targetRegion && targetInstance) {
        // Insert at specific location
        this.gameState.insertCustomActionAt(action.actionName, targetRegion, targetInstance, action.params ?? {});
      } else {
        // Add to current location
        this.gameState.addCustomAction(action.actionName, action.params ?? {});
      }
    } else if (action.type === 'locationCheck') {
      if (targetRegion && targetInstance) {
        // Insert at specific location
        this.gameState.insertLocationCheckAt(action.locationName, targetRegion, targetInstance, action.sourceRegion);
      } else {
        // Add to current location
        this.gameState.addLocationCheck(action.locationName, action.sourceRegion);
      }
    } else if (action.type === 'regionMove') {
      // Movement is handled by the user:regionMove event, not added here
      log('warn', '[LoopState] regionMove actions should be handled via user:regionMove event');
    }

    // Get updated queue
    const queue = this.getActionQueue();

    //log('info', 'Action queued:', action);
    this.eventBus.publish('loopState:queueUpdated', {
      queue: queue,
    });

    // Start processing if not already running.
    // Auto-resume from waiting state is handled by EventCoordinator
    // listening to gameState:pathUpdated.
    if (!this.isProcessing && !this.isPaused && !this._queueCompleted) {
      if (this._queueNotBegun()) this._movePlayerToLoopStart();
      this.startProcessing();
    }
  }

  /**
   * Remove an action from the queue by index
   * @param {number} index - Index of action to remove in the current action queue
   * @param {boolean} [options.keepStopped] - do not start a queue that is not running
   */
  removeAction(index, { keepStopped = false } = {}) {
    if (!this.actionQueueManager) {
      log('error', '[LoopState] Cannot remove action: actionQueueManager not available');
      return false;
    }

    const queue = this.getActionQueue();
    if (index < 0 || index >= queue.length) {
      log('warn', '[LoopState] Invalid action index for removal:', index);
      return false;
    }

    const actionToRemove = queue[index];

    // Check if this is a regionMove action (can't be removed)
    if (actionToRemove.type === 'regionMove') {
      log('warn', '[LoopState] Cannot remove regionMove actions - they are managed by navigation');
      return false;
    }

    // Delegate removal to ActionQueueManager (handles gameState and tracking cleanup)
    this._ownQueueEdit = true; // the cursor is moved below
    let success;
    try { success = this.actionQueueManager.removeAction(index); } finally { this._ownQueueEdit = false; }

    if (!success) {
      return false;
    }

    // LoopState-specific logic: Handle processing state
    const goesOn = this.isProcessing;
    if (index === this.currentActionIndex && this.isProcessing) {
      // If we removed the current action, stop processing
      this.stopProcessing();
    } else if (index < this.currentActionIndex) {
      // If removing an action before the current one, adjust the index
      this.currentActionIndex--;
    }

    // Get updated queue and notify
    const updatedQueue = this.getActionQueue();
    this.eventBus.publish('loopState:queueUpdated', {
      queue: updatedQueue,
    });

    // Restart processing if stopped and there are actions to process
    if (!keepStopped && !this.isProcessing && updatedQueue.length > 0 && !this.isPaused) {
      // If we removed all actions up to current index, reset to beginning
      if (this.currentActionIndex >= updatedQueue.length) {
        this.currentActionIndex = 0;
      }
      this.startProcessing({ goesOn });
    }

    return true;
  }
  /**
   * Clear the queue and start a new loop (⚖ the maintainer 2026-12-21, ec8e1eb8, 7d9421b6). Stops processing, clears
   * ALL path entries (including regionMoves) and the progress/completion tracking, then `_resetLoop()`: the new loop
   * the Restart button starts too. An empty queue is a new loop too. Emits a single queue
   * update. `newLoop: false` (the Playback Bot, whose own Restart follows) empties the queue and no more.
   *
   * Distinct from `restartFromStart()`, which preserves the queue
   * and runs it again.
   *
   * Phase 6g: path clearing now happens via gameState.clearPath() —
   * unlike the prior gameState.reset() call, this preserves
   * mana/XP/bestPaths and does NOT teleport the player back to
   * startRegions[0] (Menu). The player is teleported separately to
   * the *resolved* loop start (procgenPlayer.getResolvedStartRegion(),
   * which skips the synthetic Menu wrapper for procgen rules) via a
   * fromReset:true regionMove dispatch — substrate panels' regionChanged
   * handlers bail out on fromReset so they don't deduct mana on the
   * teleport, and procgenPlayer reloads the substrate's payload so the
   * panel matches the queue's first delegated action's sourceRegion.
   *
   * The path itself still starts from Menu (findDiscoveredPath uses
   * staticData.startRegions[0] as its source). The synthetic
   * "Menu → resolvedStart" first hop is non-delegated (Menu has no
   * substrate), ticks progress to 100, and dispatches a fromLoop:true
   * user:regionMove on completion — by which point the player is
   * already at resolvedStart, so setCurrentRegion is a no-op.
   */
  clearQueue({ newLoop = true } = {}) {
    // Stop processing
    if (this.isProcessing) {
      this.stopProcessing();
    }
    this._queueCompleted = false;

    // Clear tracking in ActionQueueManager (progress, completion)
    if (this.actionQueueManager) {
      this.actionQueueManager.resetProgress();
    }
    this.currentActionIndex = 0;

    // Clear the gameState path without disturbing player position or
    // loop-mode resources. The teleport below moves the player to the
    // resolved loop start.
    if (this.gameState?.clearPath) {
      this.gameState.clearPath();
    } else if (this.gameState) {
      // Older gameState shape (no clearPath): fall back to the prior
      // sequence so tests using a stub still work.
      this.gameState.removeAllActionsOfType?.('locationCheck');
      this.gameState.removeAllActionsOfType?.('customAction');
      this.gameState.trimPath?.();
    }

    if (newLoop) this._resetLoop();

    // Emit single queue update with the now-empty queue
    const queue = this.getActionQueue();
    this.eventBus.publish('loopState:queueUpdated', {
      queue: queue,
    });
  }

  /**
   * Loop mode goes off (⚖ the maintainer 2026-12-30, b870473e): the queue stops where it is, with its walk, its recording and its
   * waiting for the player. gameState then cuts the path to the player. The recordings and custom queues are kept apart from it.
   * A visit that is being recorded goes on, and is saved when the player leaves the room (`_endKeptRecording`).
   */
  _endLoopMode() {
    const undone = this.getActionQueue().filter((a) => !a.completed).map((a) => originalOf(this.gameState.getPath()[a.pathIndex]));
    this._leftBehind = { undone };
    const recorded = this._recordingBlock;
    // The cut can take the visit's block away, and its way in is what the recording is found by.
    this._keptTag = recorded && this._recordingTagForBlock(recorded.region, recorded.instance);
    const replays = !!this._runningReplay;
    this._endHeld();
    this.stopProcessing();
    try {
      if (replays) this._controllerOf(this.gameState?.getCurrentRegion?.())?.stop?.();
    } catch { /* best-effort */ }
    this._runningReplay = null;
    if (!this._keptTag) this._discardActiveRecording();
    this._manualActionEntered = false;
    this._manualRegionName = null;
    this._offQueue = null;
    this._stepMode = false;
    this.isPaused = false;
    this._queueCompleted = false;
    this._publishPauseState();
  }

  /** The player leaves the room whose visit was being recorded when Loop mode went off: it is saved, and no queue goes on. */
  _endKeptRecording(data) {
    if (data?.fromReset) { this._discardActiveRecording(); return; }
    if (this.blockNameOf(data?.newRegion) === this._recordingBlock.region) return; // a step inside a level
    this._endRecording(data, data?.exitName ?? null);
    this._keptTag = null;
  }

  /** How many entries that were not done went with Loop mode when it was switched off. */
  leftBehind() {
    const left = this._leftBehind;
    if (!left || this._gs()?.isLoopModeActive) return 0;
    const now = new Set((this.gameState?.getPath?.() ?? []).map(originalOf)); // asked before the cut too: nothing has gone yet
    return left.undone.filter((e) => !now.has(e)).length;
  }

  /** Is the path's entry at `pathIndex` done? */
  isEntryDone(pathIndex) {
    return this.actionQueueManager?.isCompleted(pathIndex) === true;
  }

  /**
   * Nothing of the queue has run yet: a Start or Step from here begins at the first action, so the player is taken to
   * the loop start first (⚖ the maintainer 2026-12-21, 502494b0). Resume, a finished queue and a parked block: never.
   */
  _queueNotBegun() {
    if (this.getProcessingState() !== 'idle' || this._manualActionEntered) return false;
    const first = this.getActionQueue()[0];
    return !!first && !first.completed && !(this.actionQueueManager.getProgress(first.pathIndex) > 0);
  }

  /**
   * Teleport the player to the loop start: where the load put them
   * (_resolveLoopStartRegion — procgen's first warehoused region only
   * when the declared start is skipped, else the declared start).
   * `restart: true`: procgenPlayer marks the region load as the start arrival, so a substrate with its own
   * start position lands the player there rather than at a door.
   *
   * `always`: a new loop sends the move to a player who stands there too, for the room it loads anew. Nobody changes
   * rooms then, so no game's panel comes to the front for it (`isStartReload`, read by `loops.isFocusLocked`).
   * @returns {boolean} whether the move was sent
   */
  _movePlayerToLoopStart({ always = false } = {}) {
    const target = this._resolveLoopStartRegion();
    const from = this.gameState?.getCurrentRegion?.() ?? null;
    if (target && target === from) this._gs()?.beginLoopWalk?.(target); // no move may tell of it
    if (!target || !this.dispatcher?.publish || (from === target && !always)) return false;
    this._startReload = from === target;
    try {
      this.dispatcher.publish('user:regionMove', {
        sourceRegion: from,
        targetRegion: target,
        fromReset: true,
        updatePath: false,
        restart: true,
      }, { initialTarget: 'bottom' });
    } finally {
      this._startReload = false;
    }
    return true;
  }

  /** Is the start region being loaded again under a player who already stands there? */
  isStartReload() {
    return this._startReload === true;
  }

  /**
   * Resolve the loop start region — where the player teleports on
   * clearQueue / loop reset: WHERE THE LOAD PUT THE PLAYER.
   *
   * ⛓⛓ APWORLD SUBSTRATE CHANGE S3 (plan §27.6 #1): procgenPlayer's resolved
   * start (the first WAREHOUSED region, past a synthetic Menu) is where the
   * load hops to only when the declared start IS skipped — the ONE rule,
   * `menuPanelEngine.skipsStart` (the setting AND exactly one exit), read with
   * the setting through the same `menuPanel.isSkipMenuEnabled` public function
   * procgenPlayer reads (trap 1438: no second channel). Otherwise — a start
   * with several exits (mm3's 13), or skip off — the player begins at the
   * DECLARED start, the menu, and a loop reset returns there too (M2 made
   * Restart do the same). Until S3 this always preferred the resolved start,
   * so a multi-exit world's loop reset landed on the first placed region.
   *
   * No resolved start (a plain world): the declared start, as before. The
   * declared start reads through _gs() (the raw GameState instance) because
   * the public gameStateAPI doesn't expose startRegions as a property.
   */
  _resolveLoopStartRegion() {
    const declared = this._gs?.()?.startRegions?.[0] ?? null;
    let resolved = null;
    try {
      const fn = centralRegistry?.getPublicFunction?.(
        'procgenPlayer', 'getResolvedStartRegion',
      );
      resolved = fn?.() ?? null;
    } catch {
      // procgenPlayer not loaded; fall through.
    }
    if (!resolved) return declared;
    // A warehoused START is its own resolved start: nothing is left, nothing to decide.
    if (!declared || resolved === declared || !this._cachedRulesData) return resolved;
    const skipped = skipsStart(
      this._cachedRulesData, this._cachedPlayerId ?? undefined, declared, this._isSkipMenuEnabled(),
    );
    return skipped ? resolved : declared;
  }

  /**
   * The *Skip the menu* setting, through the menu panel's public function —
   * the channel procgenPlayer reads; absent menuPanel, the schema default.
   */
  _isSkipMenuEnabled() {
    try {
      const fn = centralRegistry?.getPublicFunction?.('menuPanel', 'isSkipMenuEnabled');
      return typeof fn === 'function' ? fn() === true : SKIP_MENU_DEFAULT;
    } catch {
      return SKIP_MENU_DEFAULT;
    }
  }

  /**
   * Clear all explore actions from the queue
   */
  clearExploreActions() {
    if (!this.gameState) {
      log('error', '[LoopState] Cannot clear explore actions: gameState not available');
      return;
    }
    
    // Remove all explore custom actions
    const removedCount = this.gameState.removeAllActionsOfType('customAction', 'explore');
    
    if (removedCount > 0) {
      // Clean up tracking for removed actions
      // Note: We'd need to match pathIndex to clean up properly, but this is a bulk operation
      // For now, we'll let the getActionQueue method handle missing progress
      
      // Get updated queue
      const queue = this.getActionQueue();
      
      // Notify queue updated
      this.eventBus.publish('loopState:queueUpdated', {
        queue: queue,
      });

      log('info', `[LoopState] Cleared ${removedCount} explore actions`);
    }
  }

  /**
   * Start processing the action queue
   */
  /**
   * Start processing from the beginning of the queue. Resets
   * currentActionIndex to 0; use resumeProcessing() to continue from
   * where the queue left off.
   */
  startProcessing({ goesOn = false } = {}) {
    this._beginProcessing({ resetIndex: true, publishProcessingStarted: true, goesOn });
  }

  /**
   * Resume processing from the current action index. Unlike
   * startProcessing(), preserves currentActionIndex — used by
   * auto-resume on new action and by step() from a paused state.
   * `goesOn`: the queue ran until now (`_countPlayFromNow`).
   */
  resumeProcessing({ goesOn = false } = {}) {
    this._beginProcessing({ resetIndex: false, publishProcessingStarted: false, goesOn });
  }

  /**
   * Internal: shared body of startProcessing / resumeProcessing.
   * The two callers differ only in (a) whether they reset
   * currentActionIndex to 0, and (b) whether they publish the
   * processingStarted event (only the start path does).
   */
  _beginProcessing({ resetIndex, publishProcessingStarted, goesOn }) {
    if (this.isPaused || this.isProcessing) return;
    // A block waits for the player, or its recording plays: Start, Resume and Step leave it alone (⚖ the maintainer
    // 2026-12-22, 769d9b82). What begins a new loop has given the wait up before it comes here.
    if (this._manualActionEntered) {
      this.eventBus.publish('loopState:pauseStateChanged', { isPaused: this.isPaused, processingState: this.getProcessingState() });
      return;
    }

    const queue = this.getActionQueue();
    if (queue.length === 0) return;
    if (!goesOn) this._countPlayFromNow();
    this._standsAtGoneEntry = false;

    const goesOnAt = resetIndex ? this._indexToGoOnAt() : null;
    if (goesOnAt !== null) {
      this.currentActionIndex = goesOnAt; // the pass goes on: its tally stays
    } else if (resetIndex) {
      this.currentActionIndex = this._firstIndex() ?? 0;
      // Start-from-the-top: a new pass, so a new spend tally. The resume
      // path deliberately keeps the running total — a park (manual block,
      // pause) in the middle of a pass must not make that pass look free.
      this._beginPass();
      // No entry fits where a loop begins: its way in was taken out.
      if (this._firstIndex() === null) {
        this._queueCompleted = false;
        this._goOffQueue(this.gameState?.getCurrentRegion?.() ?? null, { after: -1, reason: 'noEntryLeft' });
        return;
      }
    } else if (this.currentActionIndex >= queue.length) {
      // Resume path: nothing left to advance to.
      return;
    }

    this.isProcessing = true;
    this._queueCompleted = false;
    this.currentAction = queue[this.currentActionIndex];

    if (!this.currentAction) {
      log('error', 'No valid action at index', this.currentActionIndex);
      this.isProcessing = false;
      return;
    }

    if (!this.actionQueueManager.getProgress(this.currentAction.pathIndex)) {
      this.actionQueueManager.setProgress(this.currentAction.pathIndex, 0);
    }
    this.currentAction.progress = this.actionQueueManager.getProgress(this.currentAction.pathIndex);

    if (this._animationFrameId) {
      cancelAnimationFrame(this._animationFrameId);
      this._animationFrameId = null;
    }
    this._lastFrameTime = null;
    this._animationFrameId = requestAnimationFrame(this._processFrame.bind(this));

    if (publishProcessingStarted) {
      this.eventBus.publish('loopState:processingStarted', {
        action: this.currentAction,
      });
    }
    // Refresh Pause/Step button labels — any path that lands here
    // (click-Start, auto-start on gameState:pathUpdated, step(),
    // setPaused(false)) needs the UI in sync.
    this.eventBus.publish('loopState:pauseStateChanged', {
      isPaused: this.isPaused,
      processingState: this.getProcessingState(),
    });
  }

  /**
   * Where Start and Resume go on: at the entry the queue stands at (the next one that is not done), if the player is in its
   * room (⚖ the maintainer 2026-12-26, 65a1d37d). Null: the queue begins at its first entry, as when nothing has run yet, when
   * it has run to its end, or when the player is elsewhere.
   */
  _indexToGoOnAt() {
    const queue = this.getActionQueue();
    if (this._queueCompleted || this._offQueue) return null;
    let index = this.currentActionIndex;
    // Done in this pass. Not "its location is checked": such an entry still has its turn, as from the start (a Bot that walks
    // passes it over there).
    while (index !== null && queue[index]?.completed) index = this._indexAfter(index);
    const entry = index === null ? null : queue[index];
    const here = this.gameState?.getCurrentRegion?.() ?? null;
    if (!entry || !index || !here || this.blockNameOf(entry.sourceRegion) !== this.blockNameOf(here)) return null;
    return index;
  }

  /**
   * Stop processing the current action
   */
  stopProcessing() {
    this._goOnAfterForeignLoop = null; // whoever stops the queue at a new loop keeps it stopped
    if (!this.isProcessing) {
      return;
    }

    this.isProcessing = false;
    this._openingPanel = null;

    // Drop any in-flight substrate delegation. The substrate's own
    // walk-completion / reset path is responsible for cleanup on its
    // side; we just stop waiting. One that is only held is waited for.
    if (!this._hold) this._delegatedAction = null;
    // Stop an in-flight bot walk (bot-backed queue execution). The
    // parked action stays at the cursor, so resuming re-dispatches
    // walkTo from wherever the player ended up.
    this._stopBotExecutedAction();

    // Don't reset the action progress during a pause,
    // so we can continue from where we left off

    // Cancel animation frame
    if (this._animationFrameId) {
      cancelAnimationFrame(this._animationFrameId);
      this._animationFrameId = null;
    }

    this.eventBus.publish('loopState:processingStopped', {});
    // Mirror startProcessing's pauseStateChanged publish so the
    // loopUI's button label refreshes on stop. Without this, after a
    // substrate-driven reset (out-of-mana mid-walk → stopProcessing
    // → button stays at "Pause") the user has to interact with the
    // queue once before the label catches up.
    this.eventBus.publish('loopState:pauseStateChanged', {
      isPaused: this.isPaused,
      processingState: this.getProcessingState(),
    });
  }

  /**
   * Step: run exactly one queued action, then transition to paused.
   * - Whole logical action: substrate-delegated walks finish in full.
   * - An out-of-mana reset along the way counts as the step.
   * - End state is `paused` so the user can keep clicking Step (or
   *   Resume) to advance one action at a time.
   * - Works from idle, paused, or completed-with-new-actions. From
   *   the completed-with-new-actions case, picks up at currentActionIndex
   *   (the new action) rather than restarting from 0.
   * - No-op when already running or when the queue has no work past
   *   currentActionIndex (the UI also disables the button then).
   */
  step() {
    if (this.isProcessing) return;
    const queue = this.getActionQueue();
    if (queue.length === 0) return;

    // Completed state with new actions appended past currentActionIndex:
    // resume from currentActionIndex so the new action runs next, not
    // index 0 (which would re-walk the already-completed prefix).
    if (this._queueCompleted) {
      if (queue.length <= this.currentActionIndex) return;
      this._stepMode = true;
      this.resumeProcessing();
      if (!this.isProcessing) this._stepMode = false;
      return;
    }

    this._stepMode = true;
    if (this._hold) {
      this._goOnFromHold();
    } else if (this.isPaused) {
      this._countPlayFromNow(); // for a block that waits, too
      this.isPaused = false;
      // Not startProcessing: a Step goes on at the entry the queue stands at. If that one was taken out, it goes on where Resume would.
      if (this._standsAtGoneEntry) this.startProcessing();
      else this.resumeProcessing();
    } else {
      if (this._queueNotBegun()) this._movePlayerToLoopStart();
      this.startProcessing();
    }
    // Defensive: if startup didn't actually start processing (e.g.,
    // queue was filtered out by upstream guards), drop the flag so it
    // can't fire on a later action. A block that waits or plays keeps it: the Step ends with that block.
    if (!this.isProcessing && !this._manualActionEntered) this._stepMode = false;
  }

  /**
   * Drop step mode and transition to paused. Used by the post-action
   * and post-reset hooks so a single Step click lands the queue in
   * the same shape as a manual Pause.
   */
  _pauseAfterStep() {
    this._stepMode = false;
    this.isPaused = true;
    if (this.isProcessing) {
      this.stopProcessing();
    } else {
      // stopProcessing publishes pauseStateChanged; if processing
      // already stopped (substrate-driven reset path), publish here.
      this.eventBus.publish('loopState:pauseStateChanged', {
        isPaused: this.isPaused,
        processingState: this.getProcessingState(),
      });
    }
  }

  /**
   * Pause/unpause the action queue
   * @param {boolean} isPaused - Whether to pause or unpause
   */
  setPaused(isPaused) {
    const begins = !isPaused && this._queueNotBegun();
    if (isPaused) this._chargePlayUpToPause();
    else if (this.isPaused) this._countPlayFromNow(); // for a block that waits, too
    this.isPaused = isPaused;

    if (isPaused) {
      this._holdPlayer();
      this.stopProcessing();
    } else if (this._hold) {
      this._stepMode = false;
      this._goOnFromHold();
    } else {
      this._stepMode = false; // Start and Resume run on
      const queue = this.getActionQueue();
      if (queue.length > 0) {
        // Check if we need to reset the loop before resuming
        // This handles the case where the queue finished and user unpauses
        const needsReset = this._shouldResetOnResume(queue);

        if (needsReset) {
          // The finished queue runs again: a new loop
          this._resetLoop();
        }

        if (begins) this._movePlayerToLoopStart();
        this.startProcessing();
      }
    }

    // Single authoritative event after all state has settled
    this.eventBus.publish('loopState:pauseStateChanged', {
      isPaused: this.isPaused,
      processingState: this.getProcessingState(),
    });
  }

  // -------------------- Pause holds the player --------------------

  /**
   * Pause: a game that can (`hold` of its playback controller) stops the walk or the recording it plays for Loops at the
   * next step, and keeps it. Other games stop as ever.
   */
  _holdPlayer() {
    if (this._hold) return;
    const region = this._delegatedAction ? this._delegatedAction.sourceRegion : this._heldReplayRegion();
    const controller = region ? this._controllerOf(region) : null;
    if (typeof controller?.hold !== 'function') return;
    const hold = this._hold = { controller, still: false };
    let asking = true;
    const holds = controller.hold(() => {
      if (hold.still) return;
      hold.still = true;
      if (!asking && this._hold === hold) this._publishPauseState();
    });
    asking = false;
    if (holds !== true && this._hold === hold) this._hold = null;
  }

  /** The region of the recording that plays, where the game can hold it; else null. */
  _heldReplayRegion() {
    if (!this._manualActionEntered || !this._runningReplay || !this._manualRegionName) return null;
    return typeof this._controllerOf(this._manualRegionName)?.hold === 'function' ? this._manualRegionName : null;
  }

  /**
   * Resume or Step: what is held goes on where it stands. A walk whose block is no Bot's any more is over, and its entry begins
   * anew; so does one the game has lost meanwhile (its room was loaded again), and a lost recording has stopped.
   */
  _goOnFromHold() {
    const { controller } = this._hold;
    this.isPaused = false;
    if (this._delegatedAction) {
      const block = this._blockForCurrentAction();
      if (!block || this.getBlockMode(block.region, block.instance) !== 'bot') this._dropHold();
      this._hold = null;
      this.resumeProcessing({ goesOn: true });
      if (!this._delegatedAction) return;
    }
    this._hold = null;
    if (controller.release() === false) {
      if (this._delegatedAction) {
        this.stopProcessing();
        this.resumeProcessing({ goesOn: true });
      } else if (this._runningReplay) this._onReplayStopped(this._runningReplay);
      return;
    }
    this._publishPauseState(); // a recording: nothing else told it
  }

  /** What is held is over, whoever ended it: nothing of it is taken up again. */
  _dropHold() {
    const hold = this._hold;
    if (!hold) return;
    this._hold = null;
    this._delegatedAction = null;
    hold.controller.release({ over: true });
    if (!hold.still) this._publishPauseState();
  }

  /** `_dropHold` where the room stays the player's: a held recording has stopped in it. */
  _endHeld() {
    if (this._hold && this._runningReplay) {
      this._runningReplay = null;
      this._replayStopped = true;
    }
    this._dropHold();
  }

  _publishPauseState() {
    this.eventBus?.publish?.('loopState:pauseStateChanged', { isPaused: this.isPaused, processingState: this.getProcessingState() });
  }

  /**
   * Get the current processing state:
   *   'idle'      — queue not started or empty; button: "Start"
   *   'running'   — actively processing actions, or a recording plays that a pause can hold; button: "Pause"
   *   'pausing'   — paused, and the player's step under way has not ended; button: "Pausing…", grey
   *   'paused'    — user paused mid-queue; button: "Resume"
   *   'completed' — queue ran to the end; button: "Restart"
   *   'waiting'   — queue completed, auto-resume enabled, waiting for new actions
   * @returns {'idle'|'running'|'pausing'|'paused'|'completed'|'waiting'}
   */
  getProcessingState() {
    if (this.isProcessing) return 'running';
    if (this.isPaused) return this._hold && !this._hold.still ? 'pausing' : 'paused';
    if (this._heldReplayRegion()) return 'running';
    if (this._queueCompleted) {
      return this.autoResumeOnNewAction ? 'waiting' : 'completed';
    }
    return 'idle';
  }

  /**
   * Check if we should reset the loop when resuming from pause
   * Returns true if all actions are completed or if we've reached the end of the queue
   * @param {Array} queue - The action queue
   * @returns {boolean} - Whether to reset
   */
  _shouldResetOnResume(queue) {
    if (!queue || queue.length === 0) {
      return false;
    }

    // If there are no actions, no need to reset
    if (queue.length === 0) {
      return false;
    }

    // Check if all actions are completed
    let allCompleted = true;
    for (let i = 0; i < queue.length; i++) {
      const action = queue[i];
      // Skip checkLocation actions for already-checked locations
      if (action.type === 'locationCheck') {
        const snapshot = this.stateManager.getLatestStateSnapshot();
        const isChecked = snapshot?.checkedLocations?.includes(action.locationName);
        if (isChecked) {
          continue; // This one doesn't count, it's already done
        }
      }
      // Check if action is completed
      if (!action.completed && action.progress < 100) {
        allCompleted = false;
        break;
      }
    }

    // Also reset if currentActionIndex is past the end of the queue
    // (this means we finished processing)
    if (this.currentActionIndex >= queue.length) {
      return true;
    }

    return allCompleted;
  }

  /**
   * Set game speed multiplier
   * @param {number} speed - Speed multiplier (1.0 = normal speed)
   */
  setGameSpeed(speed) {
    // Allow Infinity for instant mode, otherwise cap at 1000
    if (speed === Infinity) {
      this.gameSpeed = Infinity;
    } else {
      this.gameSpeed = Math.max(0.1, Math.min(1000, speed));
    }

    // Reset the _lastFrameTime to ensure smooth speed transitions
    if (this.isProcessing) {
      this._lastFrameTime = null;
    }

    this.eventBus.publish('loopState:speedChanged', { speed: this.gameSpeed });
  }

  /**
   * Set instant mode - actions complete in one frame
   * @param {boolean} enabled - Whether to enable instant mode
   */
  setInstantMode(enabled) {
    this.instantMode = enabled;
    log('info', `[LoopState] Instant mode ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Set no-mana-depletion-reset mode - don't reset loop when mana reaches 0
   * @param {boolean} enabled - Whether to enable no-reset mode
   */
  setNoManaDepletionReset(enabled) {
    const gs = this._gs();
    if (gs) gs.noManaDepletionReset = enabled;
    log('info', `[LoopState] No-mana-depletion-reset mode ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Get the current mana debt (how negative mana went)
   * @returns {number} The mana debt
   */
  getManaDebt() {
    const gs = this._gs();
    return gs ? gs.manaDebt : 0;
  }

  /**
   * Reset mana debt tracking
   */
  resetManaDebt() {
    const gs = this._gs();
    if (gs) gs.manaDebt = 0;
  }

  /**
   * Process a single animation frame.
   *
   * Per-frame contract: advance the current action by one tick. Each frame
   * either ticks progress, completes an action, triggers an OOM reset, or
   * some combination — but the order is fixed and the helpers make it
   * explicit.
   *
   * Notable: the OOM reset runs even if completion paused us this frame
   * (step-mode landing). The only way to skip OOM is when the queue ran
   * to the end (_queueCompleted = true), at which point there's no
   * current action to reset. Stepping with low mana therefore lands the
   * user in "paused at index 0 with mana refilled" — the reset is the
   * step's terminal event, never a stranded mana=0 state.
   *
   * @param {number} timestamp - Current timestamp
   */
  _processFrame(timestamp) {
    if (!this.isProcessing || this.isPaused) {
      this._animationFrameId = null;
      return;
    }
    if (this._tickParkedSolver()) return;
    if (!this._primeFrameClock(timestamp)) return;

    const deltaTime = (timestamp - this._lastFrameTime) * this.gameSpeed;
    this._lastFrameTime = timestamp;

    try {
      if (!this._ensureCurrentAction()) return;
      // Per-block mode dispatch (M1 Manual + M2 Record / Playback-replay).
      // Resolve the current action's block and mode once. Checked before
      // the legacy entry types so a mode-flagged block wins even if old
      // 'manual' entries are queued there too.
      const modeBlock = this._blockForCurrentAction();
      const blockMode = modeBlock
        ? this.getBlockMode(modeBlock.region, modeBlock.instance)
        : null;
      if (modeBlock && this._opensPanelFor(modeBlock, blockMode)) return;
      // Manual OR Record: park and let the player drive the whole region
      // segment. Record additionally flags the block so the wake handler
      // pulls + persists the substrate's capture on a successful exit.
      if (modeBlock && (blockMode === 'manual' || blockMode === 'record')) {
        if (blockMode === 'record') {
          this._keptTag = null;
          this._recordingBlock = { region: modeBlock.region, instance: modeBlock.instance };
          // Whatever the substrate's recorder still holds is of an earlier visit: gone, so what it holds at the
          // exit is of this one.
          this._takeRecording(modeBlock.region);
          // Coarse-only capture starts fresh at every park (M3b).
          this._liveCaptureBuffer = [];
          // Annotations are deltas FROM BLOCK START, so the tracker starts
          // empty at every park (M4 slice 4).
          this._annotationTracker = new BlockAnnotationTracker();
        }
        this._handleManualRegionEntry(modeBlock.region);
        return;
      }
      // Playback with a bound recording: replay the recorded script.
      // Without a bound recording, fall through to today's auto path
      // (delegation / bot / timer). Guard the tag lookup per queue index so
      // a non-recording playback block doesn't re-resolve every frame.
      // Coarse-only substrates (no takeLastRecording — M3b) skip the
      // lookup entirely: the block's own interior IS the recording and
      // the generic executor below runs it. Reaching
      // _handlePlaybackReplayEntry without a substrate replayActions
      // would park the block forever.
      if (modeBlock && blockMode === 'playback'
          && this._boundReplayCheckedIndex !== this.currentActionIndex) {
        this._boundReplayCheckedIndex = this.currentActionIndex;
        const shape = this._captureShapeForRegion(modeBlock.region);
        if (shape === 'fine') {
          const bound = this._lookupBoundRecording(modeBlock.region, modeBlock.instance);
          if (bound) {
            this._handlePlaybackReplayEntry(modeBlock.region, bound);
            return;
          }
          // M4 ruling: a FINE-GRAINED substrate in Playback with NO bound
          // recording has no playable content — the auto walkTo/delegation
          // chain is unreachable from Playback until M6's Bot radio. Park for
          // live play (Manual behavior) instead of falling through to that
          // chain. (This is the safety net for a cleared/missing recording;
          // the Playback radio is disabled without playable content, so it
          // rarely triggers.)
          this._handleManualRegionEntry(modeBlock.region);
          return;
        }
        if (shape === 'summary') {
          // M5: a SUMMARY substrate (runner, bounce) in Playback applies its
          // recorded net result instantly — no replay, the game does not
          // participate.
          const summary = this._lookupBoundSummary(modeBlock.region, modeBlock.instance);
          if (summary) {
            this._handleSummaryApplyEntry(modeBlock.region, summary);
            return;
          }
          // With no bound summary it joins the fine-grained ruling above:
          // park for live play rather than fall through to the walkTo/bot
          // chain, which stays M6's to re-home.
          this._handleManualRegionEntry(modeBlock.region);
          return;
        }
        // Coarse-only substrates are unaffected: their block interior IS the
        // recording, run by the generic executor below.
      }
      // Bot (M6): explicit solver-driven execution. This branch is the ONE
      // trigger for BOTH solver mechanisms — the maze's substrate delegation
      // and the walkTo path (jta / runner / bounce). Dispatch is per ACTION:
      // each solver parks on one action, and its completion resumes the frame
      // loop, which re-enters here for the block's next action.
      //
      // A Bot block whose solver can't engage parks for LIVE PLAY with a loud
      // warning rather than falling through to the generic timer — a silent
      // timer teleport through content the bot was meant to play is the
      // failure mode this arc exists to prevent (loop-recording.md gotchas).
      if (modeBlock && blockMode === 'bot') {
        const solver = this.regionSolver(modeBlock.region);
        if (solver === 'delegation' && this._shouldDelegateCurrentAction()) {
          this._beginDelegatedAction();
          return;
        }
        if (solver === 'walkTo' && this._shouldBotExecuteCurrentAction()) {
          this._handleBotExecutedAction();
          return;
        }
        if (!this._manualActionEntered) {
          log('warn', `[LoopState] Bot block in '${modeBlock.region}' has no engageable `
            + `solver (solver=${solver ?? 'none'}, action=${this.currentAction?.type}) — `
            + 'parking for live play instead of running it on the generic timer.');
        }
        this._handleManualRegionEntry(modeBlock.region);
        return;
      }
      // Manual entry: stop accruing progress, hand control to the
      // player via the substrate panel. The wake handlers (subscribed
      // in _setupEventListeners) advance past this entry on the next
      // matching user:regionMove, or trigger a reset on mana-zero.
      if (this.currentAction.type === 'manual') {
        this._handleManualEntry(this.currentAction);
        return;
      }
      // (M6: the unconditional bot dispatch that used to sit here — the
      // last leg of the auto execution chain — is gone. Solver execution
      // is reachable only through the Bot branch above. What remains here
      // is the generic timer, which runs coarse Playback interiors and
      // AP-native blocks.)
      // The START GATE (ActionNodes design §3): before an entry starts, its
      // region's substrate may refuse it (`loopSupport.actionGate`). A
      // refusal STOPS the queue and names the action and the reason; it never
      // skips the entry, because a skipped requirement would silently change
      // the plan. Mana is not part of any gate: an entry started short of
      // mana drains what is left, as every Loops action does.
      if ((this.actionQueueManager.getProgress(this.currentAction.pathIndex) || 0) === 0) {
        const refusal = this._startGateRefusal(this.currentAction);
        if (refusal) {
          this._refuseCurrentAction(refusal);
          return;
        }
      }
      this._advanceActionProgress(deltaTime);
      this._maybeCompleteCurrentAction();
      // Queue ran to the end — no current action to reset, terminal events
      // already published by _completeCurrentAction. Skip OOM and bail.
      if (this._queueCompleted) return;
      if (this._maybeResetForOOM()) return;
      this._publishProgressUpdate();
    } catch (error) {
      log('error', 'Error in _processFrame:', error);
      this.stopProcessing();
      return;
    }

    this._animationFrameId = requestAnimationFrame(
      this._processFrame.bind(this)
    );
  }

  /**
   * Stay parked while a SOLVER action is in flight (M6). Runs BEFORE the
   * mode dispatch purely as a guard: no progress tick, no animation frame
   * while the maze panel walks a delegated action tile-by-tile or a bot
   * walks to its target. _handleSubstrateActionCompleted /
   * _completeBotExecutedAction resume the loop.
   *
   * INITIATION does not happen here. Until M6 this tick also FIRED
   * delegation for any non-Manual block, which ran before the mode
   * dispatch and so silently shadowed Record and Playback on
   * delegation-capable regions. Both solvers are now started only from
   * the Bot branch of the mode dispatch (_processFrame).
   *
   * @returns {boolean} true if we are parked (caller should bail).
   */
  _tickParkedSolver() {
    if (this._delegatedAction || this._botExecutedAction) {
      this._animationFrameId = null;
      return true;
    }
    return false;
  }

  /**
   * Phase 6 substrate delegation, initiated by a Bot block (M6). Hand the
   * current action off to the substrate panel, which walks it tile-by-tile,
   * deducts mana per tile, and publishes loops:substrateActionCompleted
   * when done. The queue parks until that event arrives. `next`: the entry
   * the queue plays after this one, or null; a walk may lead towards it.
   */
  _beginDelegatedAction() {
    this._delegatedAction = this.currentAction;
    this._delegatedRegion = this.currentAction?.sourceRegion ?? null;
    this._lastFrameTime = null;
    this._tellBotBegins();
    this.eventBus?.publish('loops:substrateActionBegan', {
      action: this.currentAction,
      next: this.getActionQueue()[this._indexAfter(this.currentActionIndex)] ?? null,
    });
    this._animationFrameId = null;
  }

  /** Is the Bot playing the current entry? Its progress is the game's own, so none is shown for it. */
  isBotPlaying() {
    return !!(this._delegatedAction || this._botExecutedAction);
  }

  /** The Bot takes the current entry: the status line names it, and a game that is not there to play it is told of. */
  _tellBotBegins() {
    this.eventBus?.publish?.('loopState:newActionStarted', { action: this.currentAction });
    this._tellPanelMissing(this.currentAction?.sourceRegion);
  }

  // -------------------- The game's panel --------------------

  /** The player closed a panel's tab: Loops leaves it closed until the player opens it (⚖ the maintainer 2026-12-26, 65a1d37d). */
  notePanelClosed(componentType) {
    if (componentType) this._closedPanels.add(componentType);
  }

  /** The panel of `region`'s game, when no panel of it is open; else null. */
  closedPanelOf(region) {
    const type = this._lookupSubstrateComponentType(region);
    const opener = getPanelOpener();
    return type && opener && !opener.hasPanel(type) ? type : null;
  }

  /**
   * A block's turn comes and its game's panel was never opened: it is opened, and the block goes on once it is there (or once
   * it is refused: the module is switched off; then it counts as closed). A block that Loops plays by itself needs no panel.
   * @returns {boolean} whether the frame ends here
   */
  _opensPanelFor(block, mode) {
    if (this._openingPanel) return true;
    if (mode === 'playback' && !this._playbackNeedsPanel(block)) return false;
    const type = this.closedPanelOf(block.region);
    if (!type) {
      this._closedPanels.delete(this._lookupSubstrateComponentType(block.region)); // open again
      return false;
    }
    if (this._closedPanels.has(type)) return false;
    const waiting = this._openingPanel = {};
    this._animationFrameId = null;
    const goOn = () => {
      if (this._openingPanel !== waiting) return; // stopped meanwhile
      this._openingPanel = null;
      this._lastFrameTime = null;
      this._animationFrameId = requestAnimationFrame(this._processFrame.bind(this));
    };
    // Not focused by the opener: the game asked for the front at the region load, when it had no panel yet, and for a Bot
    // block nothing asks again. So it is asked for here, once it is there and unless something holds it back.
    getPanelOpener().ensurePanel(type, { focus: false }).then(() => {
      if (this._openingPanel === waiting) this._bringGameForward(block.region);
      goOn();
    }, (error) => {
      log('warn', `[LoopState] The panel '${type}' was not opened:`, error);
      this._closedPanels.add(type);
      goOn();
    });
    return true;
  }

  /**
   * The game of `region` comes to the front; a closed panel is not opened. Not with "Auto-open games" off, also for a
   * block the player plays by hand (⚖ the maintainer 2026-12-26, "Your panel stays"). `byHand`: such a block asks the
   * setting alone, because an Instant mark left from its time as Playback holds back only what plays by itself.
   */
  _bringGameForward(region, { byHand = false } = {}) {
    const panelId = this._lookupSubstrateComponentType(region);
    const stays = byHand ? !this.autoOpenGames : centralRegistry?.getPublicFunction?.('loops', 'isFocusLocked')?.() === true;
    if (panelId && !stays) this.eventBus?.publish?.('ui:activatePanel', { panelId, ensure: false });
  }

  /** A recording is played in its game, or the player plays the room; a summary, and a block's own entries, need no game. */
  _playbackNeedsPanel({ region, instance }) {
    const shape = this._captureShapeForRegion(region);
    return shape === 'fine' || (shape === 'summary' && !this._lookupBoundSummary(region, instance));
  }

  /**
   * Says that a block waits for a game whose panel is closed. A game that plays on without its tab (the maze) is not waited
   * for, nor one whose closed phone tab keeps its panel (the games tried there play on: maze, Bounce, Noiz2sa, JtA).
   */
  _tellPanelMissing(region) {
    const panel = this.closedPanelOf(region);
    if (!panel || getPanelOpener()?.hasPanelInstance?.(panel)) return;
    const controller = substrateRegistry?.get?.(this._lookupSubstrateId(region))?.getPlaybackController?.() ?? null;
    if (controller && !controller.needsPanel?.()) return;
    this.eventBus?.publish?.('loops:panelMissing', { region, panel });
  }

  /**
   * Says that the game a Bot or Playback block plays in has not begun, 15 seconds into the block's turn, while its tab is
   * behind another (⚖ the maintainer 2026-12-26, d515a1c6): a browser may give such a page no frames, and Seedling waits there
   * for its Start button. Only a game that reports a play clock can be asked. It has begun once that clock has counted
   * time: "running" alone is also said by a page that gets no frame.
   * @param {number} seconds since the last look; a pause is not counted
   */
  _watchGameStart(seconds) {
    const region = this.isPaused ? null : this.botSolverRegion() ?? (this._runningReplay ? this._manualRegionName : null);
    const block = region && this._playClockAwaited(region) ? this._blockForCurrentAction() : null;
    if (!block) { this._setWaitingGame(null); return; }
    const key = JSON.stringify([block.region, block.instance, this._gs()?.loopResetCount ?? 0]);
    if (this._turn.key !== key) this._turn = { key, seconds: 0 };
    this._turn.seconds += seconds;
    const clock = this._playClock?.region === region ? this._playClock : null;
    const begun = clock?.gameSeconds === undefined ? clock?.running === true : clock.gameSeconds > 0;
    const panel = this._lookupSubstrateComponentType(region);
    const waits = !begun && this._turn.seconds >= this.gameWaitSeconds && getPanelOpener()?.isPanelBehind?.(panel) === true;
    this._setWaitingGame(waits ? { region, panel } : null);
  }

  _setWaitingGame(game) {
    if (this.waitingGame?.panel === game?.panel) return;
    this.waitingGame = game;
    this.eventBus?.publish?.('loops:gameWaits', { region: game?.region ?? null, panel: game?.panel ?? null });
  }

  /**
   * On the first frame, _lastFrameTime is null. Prime it and re-schedule
   * without doing work — we need a delta to compute progress.
   *
   * @returns {boolean} true if the clock was already primed (caller proceeds);
   *   false if we just primed it and re-scheduled (caller bails).
   */
  _primeFrameClock(timestamp) {
    if (!this._lastFrameTime) {
      this._lastFrameTime = timestamp;
      this._animationFrameId = requestAnimationFrame(
        this._processFrame.bind(this)
      );
      return false;
    }
    return true;
  }

  /**
   * Validate currentAction/index against the queue. Recovers by snapping
   * to index 0 when possible; stops processing on an empty queue.
   *
   * @returns {boolean} true if we have a valid action to process; false if
   *   processing was stopped (caller should bail).
   */
  _ensureCurrentAction() {
    const queue = this.getActionQueue();
    if (this.currentAction && this.currentActionIndex < queue.length) {
      return true;
    }
    log('error', 'Invalid action state in _processFrame:', {
      currentActionIndex: this.currentActionIndex,
      queueLength: queue.length,
      hasCurrentAction: !!this.currentAction,
    });
    if (queue.length > 0) {
      this.currentActionIndex = 0;
      this.currentAction = queue[this.currentActionIndex];
      return true;
    }
    this.stopProcessing();
    return false;
  }

  // -------------------- Levels: several regions, one block (levelBlocks.js) --------------------

  levels() { return this._levels ?? NO_LEVELS; }

  _setLevels(levels) {
    this._levels = levels;
    this._gs()?.setXpKeyOf?.(levels.poolKeyOf);
    this.costDataManager?.setRegionKeyOf?.(levels.poolKeyOf);
  }

  /** The name of the block `region` is played in: its level, or itself. */
  blockNameOf(region) { return this.levels().keyOf(region); }

  /** `region` for a text: its block's name, never that of a part, and "???" for one that may not be named yet. */
  toldRoom(region) { return toldPlaceName(region, this.blockNameOf(region)); }

  /** `toldQueueEntry` with the names of blocks: what every text about a queue entry is made from (⚖ the maintainer 2026-12-30, 304aee8f). */
  toldEntry(entry) {
    const told = toldQueueEntry(entry);
    const named = Object.fromEntries(['sourceRegion', 'destinationRegion']
      .filter((key) => told?.[key] && told[key] !== HELD_NAME && this.blockNameOf(told[key]) !== told[key])
      .map((key) => [key, this.blockNameOf(told[key])]));
    if (Object.keys(named).length === 0) return told;
    // An exit's own name in the rules has the parts in it ("level_34 -> level_12__r0c37"): the exit as a row of the Loops panel names it.
    const exit = told.type === 'regionMove' && told.exitUsed && told.exitUsed !== HELD_NAME
      ? { destinationRegion: this.exitLabelOf(entry) ?? this.toldRoom(entry.destinationRegion), exitUsed: null } : {};
    return { ...told, ...named, ...exit };
  }

  /** A region of the rules for block `name`: what a substrate is asked about. */
  _aPartOf(name) { return this.levels().partsOf(name)[0]; }

  /** Is this queue entry a step between two parts of one level? */
  isInnerMove(entry) {
    return entry?.type === 'regionMove' && this.levels().groups.has(this.blockNameOf(entry.sourceRegion))
      && this.blockNameOf(entry.sourceRegion) === this.blockNameOf(entry.destinationRegion);
  }

  /**
   * The parts of its level that the rules let the player reach from the part `region` now, `region` first; any other room alone. For an
   * Explore, which is one for the whole level (⚖ the maintainer 2026-12-30, 8c2c707a). A place whose parts have pools of their own is not walked so.
   */
  partsInReach(region) {
    const levels = this.levels(), name = levels.keyOf(region);
    if (!levels.groups.has(name) || levels.hasSubregions?.(name)) return [region];
    const staticData = this.stateManager?.getStaticData?.(), snapshot = this.stateManager?.getLatestStateSnapshot?.();
    const inLevel = new Set(levels.partsOf(name)), reached = new Set([region]);
    let rules = null;
    const isOpen = (e) => !e.access_rule || (!!snapshot && evaluateRule(e.access_rule, rules ??= createSnapshotInterface(snapshot, staticData)) === true);
    for (const part of reached) for (const e of staticData?.regions?.get(part)?.exits ?? []) if (inLevel.has(e.connected_region) && isOpen(e)) reached.add(e.connected_region);
    return [...reached];
  }

  /** What the Explore at `index` of the queue can find something in: the parts in reach from where its level was come in by, and from the entry's own. */
  _exploredParts(action, index = this.currentActionIndex) {
    const { visits } = this.queueBlocks(), visit = visits.find((v) => v.actions.some((a) => a.index === index));
    const start = this._resolveLoopStartRegion(), own = action.sourceRegion;
    const door = [visit?.entrances[0]?.region, start].find((region) => region && this.blockNameOf(region) === this.blockNameOf(own));
    return [...new Set([own, ...(door ? this.partsInReach(door) : []), ...this.partsInReach(own)])];
  }

  /** Has the Explore at `index`, of a level of several parts, nothing left to find? What a part out of reach hides, it can't find. */
  _levelExploreIsDone(action, index) {
    if (this.levels().partsOf(this.blockNameOf(action.sourceRegion)).length < 2) return false;
    const staticData = this.stateManager?.getStaticData?.();
    return this._exploredParts(action, index).every((part) => this._isPartFullyExplored(part, staticData) !== false);
  }

  // -------------------- Manual mode --------------------

  /**
   * Called from _processFrame whenever the current action is type
   * 'manual'. On the first hit per entry:
   *   - Activate the substrate panel for the manual entry's region
   *     (via procgenPlayer.getRegionInfo → registry componentType).
   *   - Stop queue processing so no further frames tick.
   *   - Publish loopState:manualEntered with the next expected
   *     region (the queue's next regionMove entry's destination,
   *     used by the wake handler to detect mismatched exits).
   * Subsequent hits are no-ops until _resetLoop or a successful wake.
   */
  _handleManualEntry(action) {
    if (this._manualActionEntered) return;
    this._manualActionEntered = true;

    this._bringGameForward(action.sourceRegion, { byHand: true });

    this.stopProcessing();

    if (this.eventBus?.publish) {
      this.eventBus.publish('loopState:manualEntered', {
        regionName: action.sourceRegion,
        expectedNextRegion: this._getExpectedNextRegion(),
      });
    }
  }

  /**
   * Find the next regionMove entry at or after startIndex and return
   * its destinationRegion. That's the region the player is expected
   * to exit into when leaving a Manual entry (default: scan from the
   * entry AFTER the current action) or a manual-checked region's
   * segment (scan from the current action INCLUSIVE — the cursor may
   * be parked on the leaving regionMove itself).
   * Returns null if no further regionMove is queued.
   */
  _getExpectedNextRegion(startIndex = this.currentActionIndex + 1) {
    return this._leavingMove(startIndex)?.pathEntry.destinationRegion ?? null;
  }

  /**
   * The queue's blocks, and which entries fit (`QueueBlocks.resolved`): everyone who asks for them asks here. Outside Loop mode there is
   * no queue of blocks, only the way walked (`resolveQueueBlocks`).
   */
  queueBlocks() {
    const gs = this._gs(), queue = this.getActionQueue();
    if (!gs?.isLoopModeActive || !gs.queueBlocks) return resolveQueueBlocks(queue, this.levels(), this._resolveLoopStartRegion());
    const shown = new Map(this.actionQueueManager.getEntries().map(({ entry }, i) => [entry, queue[i]]));
    return gs.queueBlocks((entry) => shown.get(entry) ?? null);
  }

  /** The move the current block is left by, at or after `from`: `{pathEntry, index}`, or null. */
  _leavingMove(from = this.currentActionIndex) {
    return leavingMoveOf(visitAt(this.queueBlocks(), this.currentActionIndex), (e) => this.isInnerMove(e), from);
  }

  /** Where a loop begins in the queue: its first entry that fits; null when none does, as when its way in was taken out. */
  _firstIndex(blocks = this.queueBlocks()) {
    return blocks.fitting.values().next().value ?? null;
  }

  /**
   * The queue indices a loop plays when every room is left as queued. Kept until an entry, the levels or the loop start
   * changes: it is asked for with every drawing. This rests on an entry never being changed in
   * place: an edit puts a new entry in its stead (`patchedEntry` in gameState/pathEntry.js).
   */
  queueRoute() {
    const from = [this.levels(), this._resolveLoopStartRegion(), ...(this.actionQueueManager?.getEntries() ?? []).map(({ entry }) => entry)];
    const kept = this._keptRoute;
    if (kept?.from.length === from.length && from.every((x, i) => x === kept.from[i])) return kept.route;
    const blocks = this.queueBlocks();
    const first = this._firstIndex(blocks);
    const route = first === null ? [] : wayFrom(blocks, first);
    this._keptRoute = { from, route };
    return route;
  }

  /** `wayFrom` index `first`, where a Playback block leads to where its recording does: the next entry of that room. */
  _routeAsPlayed(blocks, first) {
    assignRecordingTags(blocks.visits, this._getWarehouse(), this._doors);
    const route = [];
    for (let i = blocks.indexToBlock.has(first) ? first : null; i !== null;) {
      route.push(i);
      const visit = visitAt(blocks, i);
      const move = visit.actions.find((a) => a.index === i).pathEntry;
      const exit = move.type === 'regionMove' && !this.isInnerMove(move) ? this._exitOfPlayback(visit) : null;
      i = exit ? nextEntryIn(blocks, this.blockNameOf(exit.to), i + 1) : nextOnWay(blocks, i);
    }
    return route;
  }

  /** The exit a block on Playback leaves by (`_exitOfBlock`), a tagged `visit`; null when it leaves as queued. */
  _exitOfPlayback(visit) {
    if (this.getBlockMode(visit.name, visit.instance) !== 'playback') return null;
    const shape = this._captureShapeForRegion(visit.name);
    if (shape === 'fine') return this.savedQueuesOf(visit.name, visit.instance, visit).played?.exit ?? null;
    if (shape !== 'summary') return null;
    const by = this._savedResultOf(visit.name, visit.instance, visit)?.departureExitId;
    return by ? this._exitOfBlock(visit.name, by) : null;
  }

  /**
   * The entries the queue passes over, `Map(index → 'skipped' | "doesn't fit")`: passed without being done, or later and
   * not on the way from where the queue stands, a Playback block left as its recording leaves it. Worked out, never saved.
   */
  unfitEntries() {
    const queue = this.getActionQueue();
    const unfit = new Map();
    if (queue.length === 0) return unfit;
    const blocks = this.queueBlocks();
    const begun = this.currentActionIndex > 0 || this.isProcessing || this._manualActionEntered || queue.some((a) => a.completed);
    const from = this._offQueue ? this._offQueue.after + (this._stoodAt(blocks) === null ? 1 : 0) : this.currentActionIndex;
    const route = new Set(this._offQueue ? [] : this._routeAsPlayed(blocks, begun ? from : this.queueRoute()[0] ?? null));
    queue.forEach((action, i) => {
      if (action.completed || route.has(i)) return;
      unfit.set(i, begun && i < from ? 'skipped' : "doesn't fit");
    });
    return unfit;
  }

  /** The entries of the queue that are done or still fit. */
  fittingQueue() {
    const unfit = this.unfitEntries();
    return this.getActionQueue().filter((_, i) => !unfit.has(i));
  }

  /** The queue for whoever draws it: `{entry, word, taken}` each, as `drawnWayOf` takes them. */
  _entriesToDraw() {
    const path = this.gameState?.getPath?.() ?? [], unfit = this.unfitEntries();
    return this.getActionQueue().map((a, i) => ({ entry: path[a.pathIndex], word: unfit.get(i) ?? null }))
      .map((e) => ({ ...e, taken: !this._movesNotTaken.has(originalOf(e.entry)) }));
  }

  /** The player's way and what does not fit it, for whoever draws the queue (`drawnWayOf`). */
  drawnWay() {
    const blocks = this.queueBlocks();
    return drawnWayOf(this._entriesToDraw(), blocks, this.greyEmptyBlocks(blocks));
  }

  /**
   * The empty blocks the way does not come through, `Map(key → 'skipped' | "doesn't fit")`, as `unfitEntries` names entries: no move that
   * fits, or was made, leads into them.
   */
  greyEmptyBlocks(blocks = this.queueBlocks()) {
    const unfit = this.unfitEntries(), from = blocks.places?.[this._offQueue?.after ?? this.currentActionIndex] ?? -1;
    const path = this.gameState?.getPath?.() ?? [], queue = this.getActionQueue();
    const words = blocks.visits.filter((visit) => visit.actions.length === 0 && visit.place > 0).map((visit) => {
      const wayIn = visit.entrances.find((e) => !e.kept);
      const comesBy = wayIn && !unfit.has(wayIn.index) && !this._movesNotTaken.has(originalOf(path[queue[wayIn.index].pathIndex]));
      return [visit.key, comesBy ? null : wayIn && unfit.get(wayIn.index) || (visit.place < from ? 'skipped' : "doesn't fit")];
    });
    return new Map(words.filter(([, word]) => word));
  }

  /** Tell those who draw the queue when it is drawn in another way, though nobody edited it. */
  _tellWayDrawn() {
    const before = this._wayDrawn ?? [];
    const now = this._wayDrawn = this._entriesToDraw();
    if (now.length !== before.length || now.some((e, i) => ['entry', 'word', 'taken'].some((k) => e[k] !== before[i][k]))) {
      this.eventBus?.publish?.('loopState:wayDrawnChanged', {});
    }
  }

  /**
   * The exit `exitName` of a block's region, or of a part of its level (the part it is left from now first), under either
   * of its names: `{sourceRegion, name, to}`, or null.
   * This, like `savedQueuesOf`, rests on no two parts of a level having exits of one short name (`exitKeyOf`).
   */
  _exitOfBlock(region, exitName, first = null) {
    const regions = this.stateManager?.getStaticData?.()?.regions;
    for (const part of new Set([...(first ? [first] : []), ...this.levels().partsOf(region)])) {
      const exit = regions?.get?.(part)?.exits?.find((e) => exitKeyOf(part, e.name) === exitKeyOf(part, exitName));
      if (exit) return { sourceRegion: part, name: exit.name, to: exit.connected_region };
    }
    return null;
  }

  /** The name of an exit, `{sourceRegion, name, to}`, for the player: "level_17 (pit r3 c12)" (`exitNames.js`); null: it has none of that kind. */
  exitLabel(exit) {
    const settings = this.discoverySettings();
    return exitLabel(this, exit, { active: settings?.enableDiscoveryMode === true, settings });
  }

  /** `exitLabel` of the exit that a move of the queue names. */
  exitLabelOf(move) { return this.exitLabel({ sourceRegion: move.sourceRegion, name: move.exitUsed, to: move.destinationRegion }); }

  /** Every way out of a block, `[{sourceRegion, name, to}]`. */
  exitsOfBlock(region) {
    const regions = this.stateManager?.getStaticData?.()?.regions;
    return this.levels().partsOf(region)
      .flatMap((part) => (regions?.get?.(part)?.exits ?? []).map((e) => ({ sourceRegion: part, name: e.name, to: e.connected_region })))
      .filter((e) => !this.isInnerMove({ type: 'regionMove', sourceRegion: e.sourceRegion, destinationRegion: e.to }));
  }

  /**
   * Let a block be left by `exitName` from now on. Every other entry stays: what no longer fits is passed over, and fits
   * again with the exit it was queued behind; a later visit of the room behind the new door goes on from there
   * (⚖ the maintainer 2026-12-25, 4773b4b5; 2026-12-28). A block without a leaving move gets one.
   * `part`: the region of a level the exit is in, when it is known. An exit to another part of the level is no way out.
   * @returns {boolean} whether the plan leaves the block by that exit now
   */
  setBlockExit(region, instance, exitName, part = null) {
    const change = this._exitChange(region, instance, exitName, part);
    if (!change?.to) return change !== null;
    const { at, acts, to, paid } = change;
    const stands = this._ownQueueEdit ? null : this._standsIndex();
    const standsAt = stands === null ? null : this.getActionQueue()[stands].pathIndex;
    const inOld = standsAt !== null && at <= standsAt && standsAt < at + acts;
    const stops = inOld || this._standsBefore(region, instance, at);
    this._newWayOutAt = at; // told as one edit: what the queue stands at may go with the old way out
    try { this.gameState.setWayOut(region, instance, to, paid); } finally { this._newWayOutAt = null; }
    if (stops) this._playFrom(at);
    return true;
  }

  /** The number of the block a block leads to; null when it has no way out. */
  visitBehind(region, instance) { return this._gs()?.blockBehind?.(region, instance) ?? null; }

  /** The moves `setBlockExit` with the same arguments would change, as indexes of the path: one or none. */
  movesChangedBy(region, instance, exitName) {
    const move = this._exitChange(region, instance, exitName)?.move ?? null;
    return move === null ? [] : [move];
  }

  /**
   * Where a block stands in the queue: `{visit, blocks, at, leaving, anchor, region}` (`QueueBlocks.placeOf`, by path index), null without
   * the block. `region`: the one it is come in by. `outside`: not in Loop mode, where the path is the way walked and has no
   * place to put anything. `visit`: null for a start with nothing in it, which the panels show all the same.
   */
  _placeOfBlock(region, instance) {
    const blocks = this.queueBlocks(), start = this._resolveLoopStartRegion(), gs = this._gs();
    const visit = blocks.byKey.get(blockKeyOf(region, instance)) ?? null;
    if (!gs?.isLoopModeActive && visit) return { visit, blocks, outside: true, at: null, leaving: [], anchor: null, region: this.levels().partsOf(region)[0] };
    const place = (gs?.isLoopModeActive ? gs.placeOfBlock(region, instance) : null)
      ?? (instance === 1 && region === this.blockNameOf(start) ? { at: 0, leaving: [], anchor: null, region: start } : null);
    return place && { visit, blocks, outside: !gs?.isLoopModeActive, ...place };
  }

  /**
   * What `setBlockExit` has to do: null when it cannot, no `to` when the plan leaves by that exit already. `at`: the path index of the
   * way out; `move`: that of the move that is changed, null without one; `acts`: how many of the game's own moves stand before it;
   * `paid`: those of the new way out.
   */
  _exitChange(region, instance, exitName, part = null) {
    const place = this._placeOfBlock(region, instance);
    if (!place || place.outside) return null;
    const { blocks, visit, at, leaving } = place;
    const path = this.gameState.getPath();
    const last = leaving.at(-1);
    const old = path[last]?.type === 'regionMove' ? path[last] : null;
    const exit = this._exitOfBlock(region, exitName, part ?? old?.sourceRegion ?? place.region);
    if (!exit) return null;
    const to = { sourceRegion: exit.sourceRegion, destinationRegion: exit.to, exitUsed: exit.name };
    if (this.isInnerMove({ type: 'regionMove', ...to })) return null;
    if (old && old.sourceRegion === exit.sourceRegion && old.destinationRegion === exit.to
      && exitKeyOf(old.sourceRegion, old.exitUsed) === exitKeyOf(old.sourceRegion, exit.name)) return {};
    const fits = !visit || !this._isOffWay(visit, blocks); // for a grey block, what stands in front of it may have brought the player there
    const before = this.getActionQueue().filter((a, i) => a.pathIndex < at && (!fits || blocks.fitting.has(i))).map((a) => path[a.pathIndex]);
    return { move: old ? last : null, to, at, paid: this.movesBefore(exit.to, before, exit.sourceRegion), acts: leaving.length - (old ? 1 : 0) };
  }

  /** Does a loop that is played as queued pass this block over? */
  _isOffWay(visit, blocks) {
    const index = visit.actions[0]?.index ?? visit.entrances.find((e) => !e.kept)?.index;
    return index === undefined ? visit.place > 0 : !blocks.fitting.has(index);
  }

  /**
   * THE edit of a player's click in a block (⚖ the maintainer 2026-12-28, 9b317dbc, b5f433af): it acts at that block, and
   * every other entry stays where it is. `edit`, one of:
   *   `{exit, part}` the block is left by that exit; `{location, part}` and `{action, part, params}` are added before its way out;
   *   `{actions: [{action, params}], part}` several of them, as one edit;
   *   `{queue}` it plays that saved queue. `part`: the region clicked in, one of the block's; without it the one the block is come in by.
   * In a block the queue has been through the player is asked, and a new loop starts at once; in the one that is being
   * played nothing is asked. A program does not come here.
   * @param {(ok: boolean) => void} [done] - told once it is written, not when the player says no; false: it could not be
   */
  editBlock(region, instance, edit, done = () => {}) {
    const by = edit.exit ? this._exitOfBlock(region, edit.exit, edit.part) : null;
    if (by && exitShutWhy(by.sourceRegion, by.name, by.to)) { done(false); return; } // queued by no click
    const place = this._placeOfBlock(region, instance);
    if (!place) { done(false); return; }
    if ((place.outside || this.gameState.getPath().length === 0) && !edit.queue) { done(this._addAtTheEnd({ ...edit, part: edit.part ?? place.region })); return; }
    const change = edit.exit ? this._exitChange(region, instance, edit.exit, edit.part) : null;
    if (edit.exit && !change?.to) { done(change !== null); return; }
    const exitOfQueue = edit.queue ? this.savedQueuesOf(region, instance).queues.find((q) => q.recordedAt === edit.queue)?.exit?.name : null;
    const moved = exitOfQueue ? this.movesChangedBy(region, instance, exitOfQueue) : [change?.move ?? null].filter((i) => i !== null);
    const write = () => {
      if (edit.queue) this.useSavedQueue(region, instance, edit.queue);
      else if (edit.exit) return this.setBlockExit(region, instance, edit.exit, edit.part);
      else return (edit.actions ?? [edit]).every((one) => this._addToBlock(region, instance, { part: edit.part, ...one }));
      return true;
    };
    this._asPlayer({ entry: place.anchor, passed: this._isPassed(place.visit, place.at), moved,
      still: () => this._placeOfBlock(region, instance)?.anchor, leavesBy: change ? this.exitLabelOf(change.to) : null }, write, done);
  }

  /** The player's ✕ at the path entry `index`: that entry alone goes (⚖ the maintainer 2026-12-25, 4773b4b5). */
  removeEntry(index, done = () => {}) {
    const entry = this.gameState.getPath()[index];
    if (!entry) return;
    const at = this.getActionQueue().findIndex((a) => a.pathIndex === index);
    this._asPlayer({ entry: index, passed: this._isPassed(visitAt(this.queueBlocks(), at), index), moved: [index], removes: true }, (now) => (
      entry.type === 'regionMove' ? this.gameState.removeMoveAt(now) : this.gameState.removePathEntry(now)), done);
  }

  /**
   * `write` for a click of the player: asked for first, and with a new loop, when the queue has been through there or a made move goes.
   * `entry`: the path index the click is told by, null for an empty block no move leads into.
   */
  _asPlayer({ entry, passed, moved, removes = false, still = null, leavesBy = null }, write, done) {
    const made = this.removesWayHere(moved);
    if (!passed && !made) { done(write(entry)); return; }
    const own = entry === null ? [] : [entry];
    this.askNewLoop([...own, ...moved], { changes: !removes, text: made ? null : ALREADY_THROUGH, starts: !made, leavesBy }, (places) => {
      const now = entry === null ? null : places[0];
      if ((now !== null && now < 0) || (still && still() !== now)) return; // the queue was edited: this is another visit's block now
      this._ownQueueEdit = true; // one new loop, once all of it is written
      let ok;
      try { ok = write(now); } finally { this._ownQueueEdit = false; }
      if (ok !== false) this._newLoopAfterRemoval();
      done(ok);
    });
  }

  /** An empty queue begins with it; outside Loop mode there are no blocks to play, only the way walked. */
  _addAtTheEnd({ exit, location, action, part, params }) {
    if (location) return this.gameState.addLocationCheck(location, part) !== false;
    if (action) return this.gameState.addCustomAction(action, { ...params, regionName: part }) !== false;
    const way = this._exitOfBlock(this.blockNameOf(part), exit, part);
    return !!way && this.gameState.updatePath(way.to, way.name, part) !== false;
  }

  /** Put a check or an action in at the block's place (`_placeOfBlock`). */
  _addToBlock(name, instance, { location, action, part, params }) {
    const { at, region: comeInBy } = this._placeOfBlock(name, instance);
    const stops = this._standsBefore(name, instance, at);
    const region = part ?? comeInBy;
    const ok = location ? this.gameState.insertLocationCheckAt(location, region, instance, region)
      : this.gameState.insertCustomActionAt(action, region, instance, { ...params, regionName: region });
    if (ok && stops) this._playFrom(at);
    return ok;
  }

  /** The queue index of the entry the queue stands at, on its way or left behind by the player; null when it stands at none. */
  _standsIndex() {
    const index = this._offQueue ? this._stoodAt(this.queueBlocks()) : this.currentActionIndex;
    return index !== null && index < this.getActionQueue().length ? index : null;
  }

  /** Would an entry put in at path index `at` of this block stand right before the one the queue stands at, and have its turn? */
  _standsBefore(region, instance, at) {
    const stands = this._ownQueueEdit ? null : this._standsIndex();
    return stands !== null && this.getActionQueue()[stands].pathIndex === at
      && !this._isPassed(this.queueBlocks().byKey.get(blockKeyOf(region, instance)), at);
  }

  /** Has the queue been played since its loop began? A queue that only stands at its first entry has not. */
  _hasBegun() {
    return this._offQueue ? this._offQueue.after >= 0
      : this.currentActionIndex > 0 || this.isProcessing || this._manualActionEntered || this.getActionQueue().some((a) => a.completed || a.progress > 0);
  }

  /**
   * Has the queue been through this block, as far as path index `at`? Counted in blocks: never the one that is being played,
   * or that the player left without what the queue stood at. Nor before a loop has begun.
   */
  _isPassed(visit, at) {
    const queue = this.getActionQueue();
    if (!this._hasBegun() || queue.length === 0) return false;
    const blocks = this.queueBlocks();
    const stands = this._standsIndex();
    // Ended, or off its way behind an entry that is done: the player is in that one's block, unless it led out of it.
    const last = stands ?? Math.min(this._offQueue?.after ?? queue.length, queue.length - 1);
    const left = stands === null && blocks.after[last] !== blocks.rooms[last];
    return at <= queue[last].pathIndex && (left || visitAt(blocks, last)?.key !== visit?.key);
  }

  /**
   * The queue stands at the entry with path index `at` from now on, in the block it is in. What was begun of another keeps its
   * progress. A walk under way is stopped and begun anew; a room that waits for the player, and a recording that plays, go on.
   */
  _playFrom(at) {
    const index = this.getActionQueue().findIndex((a) => a.pathIndex === at);
    const runs = this.isProcessing;
    if (!this._runningReplay) this._dropHold();
    if (runs) this.stopProcessing();
    if (this._offQueue) this._offQueue.after = index;
    this.currentActionIndex = index;
    if (this.currentAction) this.currentAction = this.getActionQueue()[index];
    if (runs) this.resumeProcessing({ goesOn: true });
    this.eventBus?.publish?.('loopState:queueUpdated', { queue: this.getActionQueue() });
  }

  /**
   * The queue was edited, by any panel: the cursor and the marks stay with their entries. The entry under way was taken
   * out: its block's next one, else the block goes on after its last; a block with none left is manual.
   */
  _followQueueEdit({ newWorld = false } = {}) {
    const before = this._entriesSeen ?? [];
    const now = this.actionQueueManager?.getEntries() ?? [];
    this._entriesSeen = now;
    const blocksBefore = this._blocksSeen;
    this._blocksSeen = this.queueBlocks();
    if (this._question && (newWorld || this._indexesOf(this._question.entries).includes(-1))) this._closeQuestion();
    if (this._ownQueueEdit) return;
    const at = new Map(now.map(({ entry }, i) => [stepIdOf(entry), i]));
    if (!newWorld && this._wayHereRemoved(before, at, now)) {
      this._newLoopAfterRemoval();
      return;
    }
    const place = before.map(({ entry }) => at.get(stepIdOf(entry)) ?? null);
    const stands = this._offQueue ? this._offQueue.after : this.currentActionIndex;
    const replaced = this._newWayOutAt !== null && place[stands] === null; // a paid move it stands at went with the old way out
    if (replaced) place[stands] = now.findIndex(({ pathIndex }) => pathIndex === this._newWayOutAt);
    if (place[this.currentActionIndex] === null && !this.isProcessing && !this._manualActionEntered) this._standsAtGoneEntry = true;
    if (now.length === 0 && this._offQueue) this._offQueue.after = -1; // what is added next is a new queue
    if (!place.some((i) => i !== null)) { // another queue
      if (before.length > 0) {
        this._holdPlayer(); // what is played for a row that is gone ends as at Pause, and is not taken up again
        this._endHeld();
      }
      if (before.length > 0 && now.length > 0) this._beginAnotherQueue();
      else {
        if (now.length === 0) this.stopProcessing(); // nobody answers for the walk that has ended
        this.actionQueueManager?.marksKeepPlaces();
      }
      return;
    }
    if (replaced || place.some((i, was) => i !== was)) {
      const begun = this._hasBegun() || this._hold !== null; // a walk that Pause holds can be the first entry's
      this.actionQueueManager.followEdit();
      const passed = (i) => place.slice(0, i + 1).findLast((x) => x !== null) ?? -1;
      const was = this.currentActionIndex;
      if (this._offQueue) {
        if (place[this._offQueue.after] === null) this._offQueue.entryGone = true; // it stands behind another one now, not at it
        this._offQueue.after = passed(this._offQueue.after);
      }
      if (!begun) this.currentActionIndex = 0; // it stands at the beginning, whatever is put in there
      else if (was >= before.length) this.currentActionIndex = this._afterTheEnd();
      else if (place[was] !== null) this.currentActionIndex = place[was];
      else if (this._offQueue || !(this.isProcessing || this._manualActionEntered)) {
        this._dropHold(); // a held walk to an entry that is gone
        this.currentActionIndex = Math.max(passed(was), 0);
      }
      else this._entryUnderWayGone(blocksBefore, place, was, passed(was));
      if (this.currentAction) this.currentAction = this.getActionQueue()[this.currentActionIndex] ?? this.currentAction;
    } else {
      this.actionQueueManager.marksKeepPlaces(); // entries were added at the end, no more
      if (this.currentActionIndex >= before.length && !this._offQueue) this.currentActionIndex = this._afterTheEnd();
    }
    this._goOnIfAnEntryFits();
  }

  /** A queue that had ended was edited: it stands at what the way goes on with behind the last entry that was done, else still at the end. */
  _afterTheEnd() {
    const queue = this.getActionQueue(), done = queue.findLastIndex((a) => a.completed);
    return (done < 0 ? this._firstIndex() : nextOnWay(this.queueBlocks(), done)) ?? queue.length;
  }

  /** The queue waits off its way, and an edit made an entry fit where the player is: it goes on there. */
  _goOnIfAnEntryFits() {
    const region = this._offQueue?.region;
    if (!region || this._offQueue.after < 0 || this.blockNameOf(region) !== this.blockNameOf(this.gameState?.getCurrentRegion?.())) return; // -1: a new queue begins at the start
    const next = this._nextOffTheWay(this.queueBlocks(), region);
    if (next !== null) this._goOnAt(next, { region });
  }

  /**
   * The entry the queue stood at when the player left it by an exit that nothing fitted behind; null when that one is done.
   * It was never passed, so it fits again when the player is back (every later one is found from there, forward only).
   */
  _stoodAt({ rooms }) {
    const at = this._offQueue && !this._offQueue.atRouteEnd && !this._offQueue.entryGone ? this._offQueue.after : -1;
    return at >= 0 && at < rooms.length && !this.getActionQueue()[at].completed ? at : null;
  }

  /** Where the queue goes on for a player who is off its way and in `region`; null when nothing fits. */
  _nextOffTheWay(blocks, region) {
    return nextEntryIn(blocks, this.blockNameOf(region), this._stoodAt(blocks) ?? this._offQueue.after + 1);
  }

  /**
   * Another queue stands where `before` stood, and no move of that one was made: nothing of the new one is done. A queue that
   * ran goes on with its first entry; a room that waits for the player stays the player's.
   */
  _beginAnotherQueue() {
    this.actionQueueManager.followEdit();
    this.currentActionIndex = 0;
    if (this._offQueue) this._offQueue.after = -1;
    if (this.isProcessing) {
      this.stopProcessing();
      this.startProcessing({ goesOn: true });
    } else if (this.currentAction) this.currentAction = this.getActionQueue()[0];
  }

  /**
   * Is a move gone, or does one lead elsewhere now, that brought the player where they are? `at`: the entries left, and where
   * they are in `now`.
   */
  _wayHereRemoved(before, at, now) {
    return before.some(({ entry, pathIndex }) => {
      if (!this._broughtThePlayer(entry, pathIndex)) return false;
      const left = now[at.get(stepIdOf(entry))]?.entry;
      return !left || ['sourceRegion', 'destinationRegion', 'exitUsed'].some((k) => left[k] !== entry[k]);
    });
  }

  /** A move the queue made in this loop. Outside Loop mode there is no loop to lose. */
  _broughtThePlayer(entry, pathIndex) {
    return this._gs()?.isLoopModeActive === true && entry?.type === 'regionMove'
      && this.actionQueueManager.isCompleted(pathIndex) && !this._movesNotTaken.has(originalOf(entry));
  }

  /** Would taking out, or leading elsewhere, these entries of the path start a new loop? */
  removesWayHere(pathIndexes) {
    const path = this.gameState?.getPath?.() ?? [];
    return pathIndexes.some((i) => this._broughtThePlayer(path[i], i));
  }

  /**
   * For a click of the player that is about to take out these entries, or to change them (`changes`): `then` runs at once, or, when a
   * new loop would start, after the player's yes (⚖ the maintainer 2026-12-27, fc4584eb). It gets the entries' indexes as they are
   * then: the game goes on while the question is open. The question closes, and nothing is done, when the loop changes or one of the
   * entries is gone. A second question takes the place of the first. A program does not ask.
   * `text`: another first sentence. `leavesBy`: the name of the exit that the block is left by after the click. `starts`: a new loop starts although no such entry goes, as long as the player is in this room.
   */
  askNewLoop(pathIndexes, { changes = false, text = null, starts = false, leavesBy = null } = {}, then) {
    this._closeQuestion();
    if (!starts && !this.removesWayHere(pathIndexes)) { then(pathIndexes); return; }
    const path = this.gameState.getPath();
    const question = { entries: pathIndexes.map((i) => originalOf(path[i])), room: starts ? this.gameState.getCurrentRegion() : null };
    this._question = question;
    question.window = dialogs.open(newLoopQuestion({ changes, first: text, leavesBy, recording: !!this._recordingBlock, bot: getBotSender()?.playsLoops?.() === true }), (yes) => {
      this._question = null;
      if (yes) then(this._indexesOf(question.entries));
    });
  }

  /** Where these entries are in the path now, -1 for one that is gone. */
  _indexesOf(entries) {
    const now = new Map(this.gameState.getPath().map((entry, i) => [originalOf(entry), i]));
    return entries.map((entry) => now.get(entry) ?? -1);
  }

  _closeQuestion() {
    const question = this._question;
    this._question = null;
    question?.window?.close();
  }

  /** Does a room wait for the player, on the queue's way or off it? Not while paused, nor while a recording or a solver plays. */
  isPlayedByHand() {
    if (!this._manualActionEntered || this.isPaused || this._delegatedAction || this._botExecutedAction) return false;
    return this._offQueue !== null || this.livePlayRegion() !== null;
  }

  /**
   * A click on a map writes the queue with `edit`. While a room is played by hand that starts a new loop, which runs from the
   * first entry (⚖ the maintainer 2026-12-27, 5f658445); a click that wrote nothing starts none.
   */
  editFromMap(edit) {
    if (this._ownQueueEdit || !this.isPlayedByHand()) return edit();
    const entries = () => this.actionQueueManager.getEntries().map(({ entry }) => originalOf(entry));
    const before = entries();
    let result;
    this._ownQueueEdit = true; // one new loop, once all of it is written
    try { result = edit(); } finally { this._ownQueueEdit = false; }
    const now = entries();
    if (now.length !== before.length || now.some((e, i) => e !== before[i])) this._newLoopAfterRemoval();
    return result;
  }

  /**
   * Whatever removes the way here starts a new loop at once (⚖ the maintainer 2026-12-27, 78d66532). The queue then does
   * what it did: one that ran or waited for the player runs from its first entry, a paused one stays paused, an ended one
   * waits at the start. A Step ends with it, as with every new loop.
   */
  _newLoopAfterRemoval() {
    const goesOn = this.isProcessing || this._manualActionEntered; // a paused one does not start
    this.stopProcessing();
    this._resetLoop();
    this._standsAtGoneEntry = true; // the first entry left may not be one that a loop begins with
    this.eventBus?.publish?.('loopState:queueUpdated', { queue: this.getActionQueue() });
    if (this._stepMode) this._pauseAfterStep();
    else if (goesOn) this.startProcessing({ goesOn });
    this._publishPauseState();
  }

  /** `blocksBefore`: the queue's blocks before the edit. */
  _entryUnderWayGone(blocksBefore, place, was, passed) {
    const visit = blocksBefore && visitAt(blocksBefore, was);
    const left = (visit?.actions ?? []).map((a) => a.index).filter((i) => place[i] !== null);
    const next = left.find((i) => i > was);
    const region = this.gameState?.getCurrentRegion?.() ?? null;
    if (left.length > 0) this.currentActionIndex = place[next ?? left.at(-1)];
    if (left.length > 0 && this._manualActionEntered) return; // the room is still the player's
    this._holdPlayer(); // the walk to the row that is gone ends as at Pause, and is not taken up again
    this.stopProcessing();
    this._dropHold();
    if (next !== undefined) this.resumeProcessing({ goesOn: true });
    else if (left.length > 0) this._goOnAfter(this.currentActionIndex, region, { edited: true });
    else {
      this._discardActiveRecording();
      this._runningReplay = null;
      this.currentActionIndex = Math.max(passed, 0);
      this._goOffQueue(region, { after: passed, reason: 'noEntryLeft' });
    }
  }

  /**
   * The queue index played after the one at `index`: the next on the way (`nextOnWay`). At the route's end the queue's
   * length; null when entries stand after `index` that do not fit: with Auto-restart the end all the same, without it the
   * player goes on by hand (⚖ the maintainer 2027-01-01, 75c05ccd).
   */
  _indexAfter(index) {
    const next = nextOnWay(this.queueBlocks(), index);
    if (next !== null) return next;
    const length = this.getActionQueue().length;
    return index + 1 < length ? null : length;
  }

  /**
   * Per-block manual mode: resolve the region of the current action's
   * block iff that block's mode is 'manual', else null. Uses the shared
   * queue-block resolver so the block matches exactly what the panel
   * renders — critical for the leaving regionMove, whose own
   * instanceNumber names the DESTINATION block while it's driven from
   * (and rendered inside) its SOURCE block.
   */
  _manualRegionForCurrentAction() {
    return this._currentBlockIsManual() ? this.currentAction?.sourceRegion ?? null : null;
  }

  /**
   * Resolve the (region, instance, key) block that owns the current
   * action, or null when there's no current action. Walks the queue via
   * the shared resolver (loopRenderer draws the mode radios off the same
   * grouping), so a naive (sourceRegion, instanceNumber) lookup — wrong
   * for a leaving regionMove — is avoided.
   */
  _blockForCurrentAction() {
    if (!this.currentAction || this._offQueue) return null;
    const { indexToBlock } = this.queueBlocks();
    return indexToBlock.get(this.currentActionIndex) ?? null;
  }

  /** The name of the entry being played, `region#visit`; null when there is none or the player is off the queue. */
  entryInPlay() {
    return this._blockForCurrentAction()?.key ?? null;
  }

  /** The mode of the current action's block, or null when there is none. */
  _currentBlockMode() {
    const block = this._blockForCurrentAction();
    if (!block) return null;
    return this.getBlockMode(block.region, block.instance);
  }

  /** Whether the current action's block resolves to manual mode. */
  _currentBlockIsManual() {
    return this._currentBlockMode() === 'manual';
  }

  /** The live procgenPlayer warehouse (region → { world }), or null. */
  _getWarehouse() {
    try {
      return centralRegistry?.getPublicFunction?.('procgenPlayer', 'getWarehouse')?.() ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Persistent recording tag `(arrivalKey, ordinal)` for a block. Resolves
   * the queue blocks, stamps recording tags against the live warehouse (so
   * arrivalKey matches what the substrate recorders captured), and returns
   * the matching block's tag. loops owns this derivation on BOTH the save
   * and the auto-restore side, so the two always agree regardless of any
   * recorder-side id drift. Returns null if the block isn't found.
   */
  _recordingTagForBlock(region, instance) {
    if (!region) return null;
    if (this._keptTag) return this._keptTag;
    const v = this._taggedVisit(region, instance);
    return v ? { arrivalKey: v.arrivalKey, ordinal: v.ordinal } : null;
  }

  /** A block's visit in the queue with its recording tag on it, or null. */
  _taggedVisit(region, instance) {
    return this.taggedBlocks().find((x) => x.name === region && x.instance === instance) ?? null;
  }

  /** The queue's visits (`resolveQueueBlocks`), each with its recording tag. */
  taggedBlocks() { return assignRecordingTags(this.queueBlocks().visits, this._getWarehouse(), this._doors); }

  /** Content-hash of the cached rules, or null when rules aren't cached. */
  _rulesHash() {
    return this._cachedRulesData ? hashRulesData(this._cachedRulesData) : null;
  }

  /**
   * The queues saved from the entrance a block is entered by, the newest first, and the one its Playback plays: the
   * player's pick, else the newest, by whichever exit it leaves (⚖ the maintainer 2026-12-25, 7c85eb2d, 26868368).
   * `visit`: the block in `taggedBlocks`' answer, for a caller that asks for many.
   * @returns {{queues: object[], played: object|null, planned: object|null, entrance: object|null}} `queues`: copies, each
   *   with its `exit` (`_exitOfBlock`; null when it ends in the block); `planned`: the plan's way out, `{pathEntry, index}`;
   *   `entrance`: the way in, `{sourceRegion, exitUsed}`, null at the start
   */
  savedQueuesOf(region, instance, visit = null) {
    const rulesHash = this._rulesHash();
    const substrate = rulesHash && this._lookupSubstrateId(region);
    const block = substrate && (visit ?? this._taggedVisit(region, instance));
    const planned = block ? leavingMoveOf(block, (e) => this.isInnerMove(e)) : null;
    const found = block ? getSavedQueuesFrom(rulesHash, region, substrate, block.arrivalKey) : [];
    const leftBy = (q) => q.leftBy ?? q.departureExitId ?? null;
    const queues = found.map((q) => ({ ...q, exit: leftBy(q) === null ? null : this._exitOfBlock(region, leftBy(q), planned?.pathEntry.sourceRegion) }));
    const pick = this.blockPicks.get(blockKeyOf(region, instance));
    return { queues, played: queues.find((q) => q.recordedAt === pick) ?? queues[0] ?? null, planned, entrance: block?.enteredVia ?? null };
  }

  /** The player picks one of the queues saved from a block's entrance, by its id (`recordedAt`); null = none any more. */
  setBlockPick(region, instance, id) {
    if (id === null) this.blockPicks.delete(blockKeyOf(region, instance));
    else this.blockPicks.set(blockKeyOf(region, instance), id);
  }

  /**
   * Playback of a block plays the saved queue `id` from now on, and the plan leaves the block as that queue does. One that
   * ends in the room leaves the plan's way out as it is. A room that is being played ends as it began.
   */
  useSavedQueue(region, instance, id) {
    const queue = this.savedQueuesOf(region, instance).queues.find((q) => q.recordedAt === id);
    if (!queue) return;
    this.setBlockPick(region, instance, id);
    if (queue.exit) this.setBlockExit(region, instance, queue.exit.name);
    this.setBlockMode(region, instance, 'playback');
    const gs = this._gs();
    if (gs?.setBlockSteps) this._replaceInterior(gs, region, instance, queue); // as after a recording
    this.eventBus?.publish?.('loopState:queueUpdated', { queue: this.getActionQueue() });
  }

  /** Delete one of the queues saved in a block's region. */
  deleteSavedQueue(region, id) {
    deleteSavedQueue(this._rulesHash(), region, this._lookupSubstrateId(region), id);
    this.eventBus?.publish?.('loopState:queueUpdated', { queue: this.getActionQueue() });
  }

  /** The recording a Playback block replays, or null. */
  _lookupBoundRecording(region, instance) {
    return this.savedQueuesOf(region, instance).played;
  }

  /**
   * What is stored of a block whose game keeps no actions: a visit's result, or its numbers alone. The one the block made itself
   * (`blockPicks`, by id), wherever other visits were put in since; else, by its order among the visits from its entrance; else,
   * for a result, the newest from there. `visit`: as in `savedQueuesOf`.
   */
  _savedResultOf(region, instance, visit = null) {
    const { results, picked, inOrder } = this._savedResultsFor(region, instance, visit);
    return picked ?? inOrder ?? results.findLast(hasSummaryRecording) ?? null;
  }

  _savedResultsFor(region, instance, visit = null) {
    const rulesHash = this._rulesHash();
    const substrate = rulesHash && this._lookupSubstrateId(region);
    const tag = substrate ? visit ?? this._taggedVisit(region, instance) : null;
    const results = tag ? getSavedQueues(rulesHash, region, substrate).filter((e) => e.arrivalExitId === tag.arrivalKey && !hasPlayableRecording(e)) : [];
    const pick = this.blockPicks.get(blockKeyOf(region, instance));
    return { results, picked: results.find((e) => e.recordedAt === pick), inOrder: results.findLast((e) => (e.ordinal ?? 0) === tag.ordinal) };
  }

  /**
   * The stored SUMMARY a summary-substrate block plays, or null (M5). Never a recording with actions, which is for a replay.
   */
  _lookupBoundSummary(region, instance) {
    const entry = this._savedResultOf(region, instance);
    return hasSummaryRecording(entry) ? entry : null;
  }

  /**
   * Is this a block on Playback that has nothing to play because no recording of its room starts from the entrance it is come in
   * by, though there is one from another? The queue then waits there for the player.
   */
  noRecordingFromHere(region, instance, visit = null) {
    if (this.getBlockMode(region, instance) !== 'playback') return false;
    const shape = this._captureShapeForRegion(region);
    if (shape !== 'fine' && shape !== 'summary') return false;
    const has = shape === 'fine' ? hasPlayableRecording : hasSummaryRecording;
    if (has(shape === 'fine' ? this.savedQueuesOf(region, instance, visit).played : this._savedResultOf(region, instance, visit))) return false;
    return getSavedQueues(this._rulesHash(), region, this._lookupSubstrateId(region)).some(has);
  }

  /** Whether a SUMMARY recording is bound to this block (M5). */
  hasBoundSummary(region, instance) {
    return !!this._lookupBoundSummary(region, instance);
  }

  /**
   * The stored annotations for a block, or null. Separate from
   * _lookupBoundRecording because annotations exist for COARSE blocks too,
   * where there is no playable recording to bind. Used by the panel.
   */
  getBlockAnnotations(region, instance) {
    if (this._captureShapeForRegion(region) === 'fine') return this.savedQueuesOf(region, instance).played?.annotations ?? null;
    const { picked, inOrder } = this._savedResultsFor(region, instance);
    const entry = picked ?? inOrder;
    return entry?.annotations ?? null;
  }

  /**
   * Save the substrate's stashed recording of a Record block that was left, beside the others from its entrance. The
   * `arrivalExitId` is the loops-owned arrivalKey, so that a later lookup keys on the identical value; `leftBy` the exit's
   * name in the move, which is the plan's (the substrate's own `departureExitId` may be another id). The entry also
   * carries the block's `annotations`: the visit's mana and items as they happened (visitMeter.js), and its XP.
   * @returns {?object} the stored entry
   */
  _persistRecordingForBlock(region, instance, exitName, sourceRegion = region) {
    const rec = this._takeRecording(region);
    const tag = rec && this._recordingTagForBlock(region, instance);
    const rulesHash = this._rulesHash();
    if (!tag || !rulesHash) return null;
    const substrate = this._lookupSubstrateId(region);
    return this._saveQueue(rulesHash, instance, {
      ...rec,
      regionName: region,
      substrate,
      arrivalExitId: tag.arrivalKey,
      ordinal: tag.ordinal,
      leftBy: exitKeyOf(sourceRegion, exitName), // one spelling, whichever view of the room names it
      annotations: { xp: { net: 0 }, ...this._annotationTracker?.build(), ...this._visit.numbers() },
    });
  }

  /**
   * Save what a visit left. The player is told when the browser refused to store it (⚖ the maintainer 2026-12-25, 70998c7d).
   * @returns {?object} the saved entry
   */
  _saveQueue(rulesHash, instance, queue) {
    const { regionName: region, actions } = queue;
    const key = blockKeyOf(region, instance);
    let replaces;
    if (actions.length === 0) { // the block's own result is replaced, never one that another block made
      const { picked, inOrder } = this._savedResultsFor(region, instance);
      const others = this.queueBlocks().visits.filter((v) => v.key !== key).map((v) => this.blockPicks.get(v.key));
      replaces = (picked ?? (others.includes(inOrder?.recordedAt) ? null : inOrder))?.recordedAt ?? null;
    }
    const { entry, stored } = saveQueue(rulesHash, queue, { replaces });
    if (entry && actions.length === 0) this.setBlockPick(region, instance, entry.recordedAt);
    if (entry && !stored) this.eventBus?.publish?.('loops:recordingNotStored', { region: queue.regionName, instance });
    return entry;
  }

  /**
   * Persist a COARSE-ONLY block's annotations (M4 slice 4). savedQueueStore
   * is the universal recording+metadata envelope, so a coarse substrate gets
   * an entry under the same `(region, arrivalKey, ordinal)` tag holding only
   * annotations — `actions: []`. That entry must NEVER read as a playable
   * recording: the coarse Playback contract is that the block's own INTERIOR
   * is the recording and the store is never consulted for actions (M3b
   * invariant), which `hasPlayableRecording` enforces on every read.
   *
   * Nothing is written when the block moved no economy at all, so a plain
   * walk-through doesn't litter the store.
   */
  _persistAnnotationsForBlock(region, instance) {
    const annotations = this._annotationTracker?.build() ?? null;
    if (!annotations) return null;
    const substrate = this._lookupSubstrateId(region);
    if (!substrate) return null;
    const tag = this._recordingTagForBlock(region, instance);
    if (!tag) return null;
    const rulesHash = this._rulesHash();
    if (!rulesHash) return null;
    this._saveQueue(rulesHash, instance, {
      regionName: region,
      substrate,
      arrivalExitId: tag.arrivalKey,
      ordinal: tag.ordinal,
      departureExitId: null,
      actions: [],
      annotations,
    });
    return annotations;
  }

  /**
   * Finalize a successfully-exited Record block (M3b). Branches on the
   * capture contract:
   *   - FINE-GRAINED (registry supplies takeLastRecording — maze): pull
   *     the substrate's stashed full-visit recording, persist it to
   *     savedQueueStore under the block's tag, and project its coarse
   *     subset into the block interior.
   *   - COARSE-ONLY (text adventure): the loops-side capture buffer of
   *     observed live actions IS the recording — rewrite the block
   *     interior from it directly. No ACTIONS are written to
   *     savedQueueStore (the queue itself persists the same information;
   *     one source of truth), only the M4 annotations envelope.
   * Both paths apply the auto-switch-to-Playback setting.
   * Whichever exit the visit left by (⚖ the maintainer 2026-12-25, 26868368); the plan's way out stays as it is.
   * @returns {boolean} whether something was saved
   */
  _finalizeRecordBlock(region, instance, departureExitId = null, { sourceRegion } = {}) {
    const shape = this._captureShapeFor(this._lookupSubstrateId(region));
    let done = true;
    // Loop mode went off and on again under it: the block of that name may be another one now, set to play in another way.
    const another = !!this._keptTag && this._gs()?.isLoopModeActive === true && this.getBlockMode(region, instance) !== 'record';
    if (shape === 'fine') {
      const saved = this._persistRecordingForBlock(region, instance, departureExitId, sourceRegion);
      done = !!saved;
      const why = saved ? null : this._controllerOf(region)?.notSavedWhy?.();
      if (saved && !another) {
        if (hasPlayableRecording(saved)) this.setBlockPick(region, instance, saved.recordedAt);
        this._autoSwitchAfterRecord(region, instance);
        this._applyCoarseReplacement(region, instance, saved);
      }
      if (why) this.eventBus?.publish?.('loops:recordingNotSaved', { region, instance, why });
    } else {
      // COARSE and SUMMARY share the interior rewrite — the block's queued
      // interior becomes what the player actually did (ruling 6: queue
      // readability, consistent with the maze/TA UX). They differ in what
      // is persisted: a coarse block stores only its annotations envelope
      // (its interior IS its recording), while a summary block stores the
      // visit's net RESULT, which the interior cannot express.
      this._applyCoarseReplacement(region, instance, { actions: this._liveCaptureBuffer.slice() });
      if (shape === 'summary') {
        this._persistSummaryForBlock(region, instance, departureExitId);
      } else {
        this._persistAnnotationsForBlock(region, instance);
      }
      if (!another) this._autoSwitchAfterRecord(region, instance);
    }
    this._liveCaptureBuffer = [];
    this._annotationTracker = null;
    this._summaryDrainSeconds = 0;
    this._summaryCostedActions = [];
    return done;
  }

  /**
   * The exit the queue intends to leave the current block by — the first
   * `regionMove` at or after the cursor. Used as the departure fallback
   * when the substrate's move carried no exit name (M5).
   */
  _queuedDepartureExit() {
    const queue = this.getActionQueue() ?? [];
    for (let i = Math.max(0, this.currentActionIndex); i < queue.length; i++) {
      if (queue[i]?.type === 'regionMove' && !this.isInnerMove(queue[i])) return queue[i].exitUsed ?? null;
    }
    return null;
  }

  /**
   * Persist a SUMMARY block's recording (M5): the NET RESULT of the visit,
   * under the same `(region, arrivalKey, ordinal)` tag every other category
   * uses. `actions` stays EMPTY — a summary is not a replayable script, and
   * `hasPlayableRecording` must stay false for it — and the payload lives
   * in `summary`:
   *
   *   durationSeconds — drain ticks charged while parked. Playback prices
   *     this at the region's CURRENT rate, so region-XP growth keeps
   *     mattering for replays (a frozen mana number would not).
   *   checks         — the locations checked, refired on Playback.
   *   costedActions  — the performed actions that carried an EXPLICIT
   *     loop_costs price, re-priced at replay the same way.
   *
   * Unlike the coarse annotations envelope, this is written even when the
   * visit moved no economy at all: the duration alone is a real recording.
   */
  _persistSummaryForBlock(region, instance, departureExitId = null) {
    const substrate = this._lookupSubstrateId(region);
    if (!substrate) return null;
    const tag = this._recordingTagForBlock(region, instance);
    if (!tag) return null;
    const rulesHash = this._rulesHash();
    if (!rulesHash) return null;
    const summary = {
      durationSeconds: this._summaryDrainSeconds,
      checks: this._liveCaptureBuffer
        .filter((a) => a?.type === 'locationCheck' && a.locationName)
        .map((a) => a.locationName),
      costedActions: this._summaryCostedActions.slice(),
    };
    // N4: the last play-clock stats of this region (e.g. Noiz2sa's
    // {gameSeconds, score}), kept opaque — loops reads none of it; a
    // substrate that earns from a visit earns the same from its Playback
    // (`loops:summaryApplied`).
    if (this._lastPlayStats?.region === region) summary.playStats = { ...this._lastPlayStats.stats };
    this._saveQueue(rulesHash, instance, {
      regionName: region,
      substrate,
      arrivalExitId: tag.arrivalKey,
      ordinal: tag.ordinal,
      departureExitId: departureExitId ?? null,
      actions: [],
      annotations: this._annotationTracker?.build() ?? null,
      summary,
    });
    return summary;
  }

  /**
   * Coarse layer of Record (M2): replace the block's queued INTERIOR
   * entries with the coarse actions the player actually performed
   * (locationCheck / explore), so the queue reflects reality. The two
   * boundary regionMoves are untouched,
   * and no regionMove is added or removed, so regionInstanceCounts /
   * instanceNumber bookkeeping stays exactly correct (recon 2).
   *
   * Safe to run inside the manual wake: a parked block's processing state is
   * 'idle' (not 'waiting'), so the gameState:pathUpdated this emits does NOT
   * trip eventCoordinator's auto-resume — no cursor reentrancy. Covered by
   * the "coarse replacement survives the pathUpdated reentrancy" test.
   */
  _applyCoarseReplacement(region, instance, rec) {
    const gs = this._gs();
    if (!gs || typeof gs.setBlockSteps !== 'function' || this._keptTag) return; // outside Loop mode the path has what was done
    const places = () => (this.queueBlocks().byKey.get(blockKeyOf(region, instance))?.actions ?? []).map((a) => a.pathEntry.pathIndex);
    const before = places();
    this._ownQueueEdit = true; // the cursor stays in the block (`_keepCursorIn`); `_completeManualRegionSegment` moves it
    try { this._replaceInterior(gs, region, instance, rec); } finally {
      this._ownQueueEdit = false;
      this.actionQueueManager?.marksKeepPlaces({ first: before[0], was: before.length, now: places().length });
    }
  }

  /**
   * The cursor was in the block of `visit`, whose steps are what the player did there from now on: it stays in the block. Nothing was
   * done and no way out is planned: nothing is left of it in the queue, and what stands at its place now was not played.
   * @returns {boolean} whether anything is left of the block
   */
  _keepCursorIn(visit) {
    const last = this.queueBlocks().byKey.get(visit.key)?.actions.at(-1)?.index;
    this.currentActionIndex = Math.max(Math.min(this.currentActionIndex, last ?? visit.actions[0].index - 1), 0);
    return last !== undefined;
  }

  /** The block's steps are what `rec` did there from now on; its way out stays. A check stands in its own part of a level. */
  _replaceInterior(gs, region, instance, rec) {
    const comeInBy = this._placeOfBlock(region, instance)?.region, parts = this.levels().partsOf(region);
    const partOf = (location) => this.stateManager?.getStaticData?.()?.locations?.get?.(location)?.parent_region;
    // Fine-grained substrate actions (maze 'move', etc.) are NOT coarse queue entries — they live only in the recorded fine script.
    const steps = (rec?.actions ?? []).map(coarseOf).flatMap((coarse) => {
      if (coarse?.kind === 'locationCheck') {
        return [{ type: 'locationCheck', locationName: coarse.name, sourceRegion: parts.find((part) => part === partOf(coarse.name)) ?? comeInBy }];
      }
      return coarse?.kind === 'explore' ? [{ type: 'customAction', actionName: 'explore', params: {}, sourceRegion: comeInBy }] : [];
    });
    gs.setBlockSteps(region, instance, steps);
  }

  /** Discard any in-progress Record capture (wrong-exit / mana-out / reset). */
  _discardActiveRecording() {
    this._keptTag = null;
    this._liveCaptureBuffer = [];
    this._annotationTracker = null;
    // M5: the duration and costed-action list accrued for this visit die
    // with the capture.
    this._summaryDrainSeconds = 0;
    this._summaryCostedActions = [];
    if (!this._recordingBlock) return;
    // Drain the substrate's stash so it can't be pulled by a later block.
    this._takeRecording(this._recordingBlock.region);
    this._recordingBlock = null;
  }

  /** What the recorder of the region's substrate holds, taken out of it; null without one. */
  _takeRecording(region) {
    try {
      return substrateRegistry?.get?.(this._lookupSubstrateId(region))?.takeLastRecording?.() ?? null;
    } catch { return null; }
  }

  /**
   * The player left a Record block by a panel (`isPanelMove`), not by the game's own way out: the recording ends
   * inside the room, so nothing is saved, the block stays on Record, and the panel says so. Only a substrate with a
   * recorder of its own: any other records the exit too, however it was taken.
   * @returns {boolean} whether that is so
   */
  _dropRecordingLeftByPanel(block, data) {
    if (!block || !isPanelMove(data) || this._captureShapeForRegion(block.region) !== 'fine') return false;
    this._recordingBlock = block;
    this._discardActiveRecording();
    this.eventBus?.publish?.('loops:recordingNotSaved', {
      region: block.region, instance: block.instance, why: this._loopSupportFor(block.region)?.recordingNotSavedWhy,
    });
    return true;
  }

  /**
   * Playback with a bound recording: park the block and replay the recorded
   * script through the substrate's replayActions. Same wake handlers as manual
   * mode advance past the block on the expected exit.
   */
  _handlePlaybackReplayEntry(region, saved) {
    if (this._manualActionEntered) return;
    // Capture the block's Instant flag (M3) BEFORE stopProcessing so the
    // running-block resolution is still valid; a truthy flag drains the
    // replay in one frame and (via isFocusLocked) suppresses the panel below.
    const instant = this._currentBlockIsInstant();
    this._manualActionEntered = true;
    this._manualRegionName = region;

    this._bringGameForward(region);
    const index = this.currentActionIndex;
    this._beginVisit();
    const replay = { saved, visit: this._visit };
    this._runningReplay = replay; // before the stop below, which tells the state
    this.stopProcessing();

    const controller = substrateRegistry?.get?.(this._lookupSubstrateId(region))?.getPlaybackController?.();
    const refusal = this._replayRefusal();
    if (typeof controller?.replayActions === 'function') {
      try {
        controller.replayActions(saved.actions, {
          // All steps are made. A recording with an exit is over when the player has left by it (`_handleManualWake_regionMove`).
          onComplete: () => {
            if ((saved.leftBy ?? saved.departureExitId ?? null) !== null) return;
            this._takeNumbersOf(replay);
            this.eventBus?.publish?.('loopState:queueUpdated', { queue: this.getActionQueue() });
          },
          onStepMissed: () => { replay.untrue = true; },
          onRefused: refusal.onRefused,
          onStopped: () => this._onReplayStopped(replay),
          // A substrate whose recorded actions exclude the departing move
          // (JtA, omsi) crosses this exit after the interior replay drains;
          // a maze recording holds the step onto the exit and needs no exit
          // named. The parked block advances on the resulting regionMove wake.
          departureExitId: saved.departureExitId ?? null,
          // Instant (M3): drain the whole replay in one frame instead of
          // animating one action per clock tick.
          instant,
          // The whole ENVELOPE, beside its actions (maze slice R-b): a
          // substrate that stamps preconditions on a recording
          // (`worldDigest` / `requires`) can then refuse a replay BEFORE
          // step 0 and name what is missing. Substrates that stamp none
          // ignore the field, and so does everything in this file.
          recording: saved,
        });
      } catch (err) {
        log('warn', '[LoopState] playback replayActions threw:', err);
      }
    }
    // Refused, or played out of the room in this call (Instant), by whichever exit: the block waits for nobody.
    if (!this._manualActionEntered || this._offQueue || this.currentActionIndex !== index) return;

    if (this.eventBus?.publish) {
      this.eventBus.publish('loopState:manualEntered', {
        regionName: region,
        expectedNextRegion: this._getExpectedNextRegion(this.currentActionIndex),
        manualRegion: true,
        playback: true,
      });
    }
    this._tellPanelMissing(region); // after the event above, which takes the line of hand play away
  }

  /**
   * The mana a stored summary costs to replay RIGHT NOW (M5): its recorded
   * seconds at the region's current XP-discounted drain rate, plus the
   * current XP-discounted price of each explicitly-costed action it
   * performed. Everything else the visit did is free by construction.
   *
   * Pricing at replay time (rather than storing a frozen number) is what
   * keeps region-XP growth meaningful for replays, and matches how the
   * generic executor prices a coarse replay.
   */
  _priceSummaryReplay(region, summary) {
    const seconds = Math.max(0, summary?.durationSeconds ?? 0);
    let total = this._calculateActionCost({ type: 'timeDrain', sourceRegion: region }) * seconds;
    for (const action of summary?.costedActions ?? []) {
      total += this._calculateActionCost({ ...action, sourceRegion: region });
    }
    return total;
  }

  /**
   * Playback for a SUMMARY substrate (M5): apply the recorded net result
   * directly instead of replaying anything. The game iframe does not
   * participate and the player character stays where it is — that is the
   * design of the category, not a bug.
   *
   * Order matters. The mana is spent FIRST, because spending can end the
   * visit: deductMana fires the depletion wake synchronously, which refills
   * the pool and snaps the queue back to index 0. If that happened, the
   * park flag is already cleared and the apply ABORTS — firing the checks
   * and the departure into a freshly reset loop would advance a block that
   * was never paid for.
   *
   * Summary playback is ALWAYS instant, so the per-block Instant flag is
   * not consulted; `instant` stays declared for the focus-suppression seam.
   */
  _handleSummaryApplyEntry(region, saved) {
    if (this._manualActionEntered) return;
    this._manualActionEntered = true;
    this._manualRegionName = region;
    this._runningReplay = {}; // Loops plays it, in this call

    this._bringGameForward(region);
    this.stopProcessing();

    // Published BEFORE the apply, unlike the fine-grained replay path: the
    // apply below is synchronous end to end, so the departure's wake would
    // otherwise advance the block before this "we parked" event went out.
    this.eventBus?.publish?.('loopState:manualEntered', {
      regionName: region,
      expectedNextRegion: this._getExpectedNextRegion(this.currentActionIndex),
      manualRegion: true,
      playback: true,
      summary: true,
    });

    this._spendMana(region, this._priceSummaryReplay(region, saved?.summary));
    if (!this._manualActionEntered) return; // depletion reset fired — abort

    // N4: the visit was paid for — a substrate that earns from play (Noiz2sa's
    // training) earns the recorded visit again ("Instant playback should
    // still accumulate resources"). Before the checks and the departure,
    // which end the park.
    this.eventBus?.publish?.('loops:summaryApplied', {
      region,
      substrate: this._lookupSubstrateId(region),
      summary: saved?.summary ?? null,
    });

    // Refire the recorded checks. Same dispatch as the generic executor:
    // host state is name-keyed and idempotent, and fromLoop marks these as
    // queue execution so neither the gate nor the path-append sees them as
    // performed play.
    for (const locationName of saved?.summary?.checks ?? []) {
      if (!locationName) continue;
      this.dispatcher?.publishToNextModule?.('loops', 'user:locationCheck', {
        locationName,
        regionName: region,
        fromLoop: true,
      }, { direction: 'up' });
    }

    // Cross the recorded departure, wherever it leads (⚖ the maintainer 2026-12-25, 26868368): the wake goes on from
    // there. The queue's own way out where the recording names no exit this region has.
    const queued = this._leavingMove()?.pathEntry;
    const exit = saved?.departureExitId ? this._exitOfBlock(region, saved.departureExitId, queued?.sourceRegion) : null;
    const targetRegion = exit?.to ?? this._getExpectedNextRegion(this.currentActionIndex);
    if (targetRegion) {
      this.dispatcher?.publish?.('user:regionMove', {
        sourceRegion: region,
        targetRegion,
        exitName: saved?.departureExitId ?? this._queuedDepartureExit(),
        fromLoop: true,
      }, { initialTarget: 'bottom' });
    }
  }

  /**
   * Resolve a block's mode. Precedence:
   *   1. explicit per-block mode (set via the radios / set-all);
   *   2. legacy region checkbox (migrated saves) → 'manual';
   *   3. defaultBlockMode — but a 'manual' default only applies where the
   *      substrate actually supports manual (an AP-native / no-manual
   *      block would otherwise park forever with no panel to hand to).
   * Explicit / legacy manual are NOT capability-clamped: the radios and
   * old checkbox only offered Manual where supported, so a stored value
   * already implies capability (and tests set it directly by design).
   */
  getBlockMode(region, instance) {
    if (!region) return this.defaultBlockMode || 'playback';
    const key = blockKeyOf(region, instance);
    if (this.blockModeStates.has(key)) return this.blockModeStates.get(key);
    if (this.manualRegionStates.get(region)) return 'manual';
    const dflt = this.defaultBlockMode || 'record';
    if (dflt === 'manual' && !this._regionSupportsManual(region)) return 'playback';
    // M4: the default is Record. A substrate that can't record falls back to
    // MANUAL, not Playback (user ruling 2026-07-23) — the point of the
    // Record default is "live-play each block once", and Manual is the
    // live-play mode. Manual is itself clamped to Playback where the
    // substrate can't park, so the two clamps compose in one step.
    if (dflt === 'record' && !this._regionSupportsRecord(region)) {
      return this._regionSupportsManual(region) ? 'manual' : 'playback';
    }
    return dflt;
  }

  /**
   * Whether the region's substrate follows the FINE-GRAINED capture
   * contract (M4 slice 5, public form of _substrateHasRecorder). The panel
   * needs it to decide what "a recording exists" means for a block: a bound
   * store recording for fine-grained substrates, a non-empty block interior
   * for coarse ones.
   */
  isFineGrainedRegion(region) {
    return this._captureShapeForRegion(region) === 'fine';
  }

  /**
   * Whether a PLAYABLE recording is bound to this block. Only meaningful
   * for fine-grained substrates; coarse blocks store no playable actions
   * (their interior is the recording), so this is always false for them.
   */
  hasBoundRecording(region, instance) {
    return !!this._lookupBoundRecording(region, instance);
  }

  /** Store an explicit per-block mode (overrides legacy + default). */
  setBlockMode(region, instance, mode) {
    if (!region || !mode) return;
    const key = blockKeyOf(region, instance), was = this.blockModeStates.get(key);
    this.blockModeStates.set(key, mode);
    if (was !== mode) this._tellBlockMode({ region, instance, mode });
  }

  /** A block's mode, or the default one (`region` null), is another now: Loop Stats counts by it. The queue is the same. */
  _tellBlockMode(what) { this.eventBus?.publish?.('loopState:blockModeChanged', what); }

  get defaultBlockMode() { return this._defaultBlockMode; }

  set defaultBlockMode(mode) {
    if (mode === this._defaultBlockMode) return;
    this._defaultBlockMode = mode;
    this._tellBlockMode({ region: null, instance: null, mode });
  }

  /**
   * Whether a block is set to run Instant (M3). Only meaningful for a
   * Playback/Bot block whose substrate declares loopSupport.instant; the
   * generic timer / substrate replay consult this to complete the block
   * headlessly in one frame. Absent key → false.
   */
  getBlockInstant(region, instance) {
    if (!region) return false;
    return this.blockInstantStates.get(blockKeyOf(region, instance)) === true;
  }

  /** Store a per-block Instant flag. Absent/false entries are dropped. */
  setBlockInstant(region, instance, on) {
    if (!region) return;
    const key = blockKeyOf(region, instance);
    if (on) this.blockInstantStates.set(key, true);
    else this.blockInstantStates.delete(key);
  }

  /**
   * Apply an Instant flag to every block in the current queue whose
   * substrate declares instant support (the "set all Instant" control).
   * Blocks that can't offer it are left untouched. Returns the count changed.
   */
  setAllBlockInstant(on) {
    const { visits } = this.queueBlocks();
    let changed = 0;
    for (const v of visits) {
      if (!this._regionSupportsInstant(v.name)) continue;
      this.setBlockInstant(v.name, v.instance, on);
      changed += 1;
    }
    return changed;
  }

  /** Whether the current action's block resolves to Instant. */
  _currentBlockIsInstant() {
    const block = this._blockForCurrentAction();
    if (!block) return false;
    return this.getBlockInstant(block.region, block.instance);
  }

  /**
   * Apply `mode` to every block in the current queue whose substrate
   * supports it (the "set all" control). Blocks that can't offer the
   * mode are left untouched. Returns the number of blocks changed.
   */
  setAllBlockModes(mode) {
    if (!mode) return 0;
    const { visits } = this.queueBlocks();
    let changed = 0;
    for (const v of visits) {
      if (mode === 'manual' && !this._regionSupportsManual(v.name)) continue;
      if (mode === 'record' && !this._regionSupportsRecord(v.name)) continue;
      if (mode === 'playback' && !this._regionOffersPlayback(v.name)) continue;
      if (mode === 'bot' && !this._regionSupportsBot(v.name)) continue;
      this.setBlockMode(v.name, v.instance, mode);
      changed += 1;
    }
    return changed;
  }

  /** Whether the region's substrate declares manual loop support. */
  _regionSupportsManual(region) {
    return !!this._loopSupportFor(region)?.manual;
  }

  /**
   * Whether the region's substrate can offer Record — it must DECLARE both
   * a recorder and replay (record requires playback). Mirrors
   * loopBlockBuilder.getModeOffers so the set-all control and the radios
   * agree on where Record is offered.
   */
  _regionSupportsRecord(region) {
    const ls = this._loopSupportFor(region);
    return !!ls?.record && !!ls?.playback;
  }

  /**
   * Whether the region's substrate declares Instant support (M3). The
   * per-block Instant toggle is offered only where this is true AND the
   * block runs in Playback/Bot (instant applies to the auto paths, not
   * Manual). Requires a real replay/timer instant primitive on the substrate.
   */
  _regionSupportsInstant(region) {
    return !!this._loopSupportFor(region)?.instant;
  }

  /**
   * Whether the region "auto-runs today" and can therefore offer the
   * Playback radio: any substrate with a real loopSupport declaration
   * (maze delegation / solver walkTo / generic timer all count).
   * AP-native (null) and NO_LOOP_SUPPORT (empty) regions get no row.
   */
  _regionOffersPlayback(region) {
    return offersPlayback(this._entryFor(region));
  }

  /** loopSupport for a region's substrate, or null (AP-native / lookup unavailable). */
  _loopSupportFor(region) {
    return this._entryFor(region)?.loopSupport ?? null;
  }

  /**
   * The registry ENTRY of a region's substrate, or null (AP-native / lookup
   * unavailable). The capability predicates (procgenCore/substratePredicates.js)
   * take the entry, so the chart and these controls ask one function.
   */
  _entryFor(region) {
    if (!region) return null;
    try {
      const fn = centralRegistry?.getPublicFunction?.('procgenPlayer', 'getRegionInfo');
      const sub = fn?.(this._aPartOf(region))?.substrate;
      if (!sub) return null;
      return substrateRegistry.get(sub) ?? null;
    } catch {
      return null;
    }
  }

  // -------------------- M3b: strict action gate + live-play observation --------------------

  /**
   * Whether a substrate follows the FINE-GRAINED capture contract: its
   * registry entry supplies a full-visit recorder (`takeLastRecording`).
   * Fine-grained substrates (maze) own capture AND the live-play drain
   * (per-tile, their native economy); coarse-only substrates (text
   * adventure) get both from loops. See loop-recording.md.
   */
  _substrateHasRecorder(substrateId) {
    if (!substrateId) return false;
    try {
      return typeof substrateRegistry?.get?.(substrateId)?.takeLastRecording === 'function';
    } catch {
      return false;
    }
  }

  /**
   * The substrate's CAPTURE SHAPE — the single resolver every
   * shape-dependent branch goes through, so a new category can never fall
   * into another's behavior by omission (M5). Three categories:
   *
   *   'fine'    — the registry entry supplies `takeLastRecording` (maze,
   *               jta): the substrate captures + replays a full interleaved
   *               action stream and charges its own native economy.
   *   'summary' — loopSupport declares `summaryRecording` (runner, bounce):
   *               the recording is the NET RESULT of the visit (duration,
   *               performed checks, departure exit) and Playback applies it
   *               instantly; the game replays nothing.
   *   'coarse'  — everything else (text adventure): the block's own queued
   *               interior IS the recording, run by the generic executor.
   *
   * The fine check wins if a substrate somehow declared both — a real
   * recorder is the stronger contract. See loop-recording.md.
   */
  _captureShapeFor(substrateId) {
    if (!substrateId) return 'coarse';
    let entry = null;
    try {
      entry = substrateRegistry?.get?.(substrateId) ?? null;
    } catch { /* no entry → coarse */ }
    return captureShapeOf(entry);
  }

  /** The capture shape of a REGION's substrate (see _captureShapeFor). */
  _captureShapeForRegion(region) {
    return this._captureShapeFor(this._lookupSubstrateId(region));
  }

  /**
   * ⛓⛓ L3 — **PUBLIC FORM OF `_captureShapeFor`, KEYED BY SUBSTRATE ID.**
   * `getRegionCaptureShape` answers for a region of the APPLIED world, which
   * is the wrong question for a panel inspecting a WORKING COPY: the app's
   * `_lookupSubstrateId` knows nothing about a document it never loaded and
   * would answer 'coarse' for every region of it.
   *
   * ⛔ It exists so the cost-debugger panel does not re-derive the rule. The
   * panel resolves a region's substrate from the PLAN's own topology (right
   * for applied state and for a working copy alike) and asks here what that
   * substrate's shape is — one resolver, one answer, exactly as
   * `_captureShapeFor`'s own docblock demands of every shape-dependent branch.
   *
   * @param {string|null} substrateId
   * @returns {'fine'|'summary'|'coarse'}
   */
  getSubstrateCaptureShape(substrateId) {
    return this._captureShapeFor(substrateId);
  }

  /**
   * Public form of _captureShapeForRegion — the panel needs it to decide
   * what "a recording exists" means for a block (loopBlockBuilder's
   * getBlockPlayableContent).
   */
  getRegionCaptureShape(region) {
    return this._captureShapeForRegion(region);
  }

  /**
   * Which SOLVER can execute a region's actions under a Bot block, or null
   * where none can (M6). The companion of _captureShapeForRegion: one
   * public resolver, derived from EXISTING declarations — there is no new
   * capability flag (settled).
   *
   *   'walkTo'     — the substrate declares loopSupport.executeVia: 'solver'.
   *                  Loops drives its PlaybackController.walkTo and parks
   *                  until the resulting event arrives (jta, runner, bounce).
   *   'delegation' — the registry entry declares sharing.mana.loopAction-
   *                  Delegation AND the region's steps cost mana (manaEnabled,
   *                  or loopModeMana while its panel is there). The substrate
   *                  panel walks the action itself, charging natively, and
   *                  publishes loops:substrateActionCompleted (maze).
   *
   * The two are mutually exclusive in practice; walkTo wins if a substrate
   * ever declared both. Maze may NOT be moved onto walkTo: its controller's
   * walkTo drives the VISUALIZER (a separate position tracker), while
   * delegation drives the charging panel engine. M6 unifies the TRIGGER and
   * keeps both drivers.
   *
   * @param {string} region
   * @returns {'walkTo'|'delegation'|null}
   */
  regionSolver(region) {
    if (!region) return null;
    const kind = solverKindOf(this._entryFor(region));
    if (kind === SOLVER_KINDS.DELEGATION) {
      return this._regionSupportsDelegation(region) ? kind : null;
    }
    return kind;
  }

  /**
   * The delegation half of regionSolver: the region's substrate declares
   * the loop-action-delegation capability and the region has manaEnabled, or
   * has loopModeMana and its panel is there: without one the block would go to
   * nobody.
   * Reads procgenPlayer.getRegionInfo via centralRegistry to avoid a hard
   * dep — false in standalone / non-procgen contexts.
   */
  _regionSupportsDelegation(region) {
    let info = null;
    try {
      const fn = centralRegistry?.getPublicFunction?.('procgenPlayer', 'getRegionInfo');
      info = fn?.(this._aPartOf(region)) ?? null;
    } catch {
      info = null;
    }
    const entry = info?.substrate ? substrateRegistry.get(info.substrate) : null;
    if (entry?.sharing?.mana?.loopActionDelegation !== true) return false;
    return info.manaEnabled === true
      || (info.loopModeMana === true && entry.getPlaybackController?.() != null);
  }

  /** Whether a region can offer the Bot radio — i.e. it has a solver (M6). */
  _regionSupportsBot(region) {
    return this.regionSolver(region) !== null;
  }

  /**
   * Whether a BOT block in this region can actually honor the Instant flag
   * (M6 ruling 4). The M1 "Instant applies to Playback and Bot" ruling is
   * satisfied PER CAPABILITY, not per declaration: showing a checkbox where
   * it does nothing is a vacuous control, so the Bot Instant checkbox is
   * offered only here.
   *
   * v1 is the walkTo solver on a FINE substrate — jta, whose controller
   * `instant()` maps to the fork's setInstantMode and really does collapse
   * the walk. The other two are deliberately out:
   *   - SUMMARY bots (runner, bounce) play real-time physics; no instant
   *     variant of that exists, so the checkbox would promise nothing.
   *   - MAZE DELEGATION is deferred, not impossible: its controller's
   *     instant() drives the VISUALIZER, while a delegated walk is tracked
   *     through the visualizer's per-tick change stream (step buffer,
   *     per-tile charging, mirrored queue, stuck detection). Wiring it
   *     means touching the two-position-tracker split, which is out of
   *     scope for this arc.
   */
  regionBotHonorsInstant(region) {
    return botHonorsInstant(this._entryFor(region));
  }

  /**
   * May a panel's click go through the exit `exitName` of `regionName` by itself? Only a game that says which moves are free
   * (`loopSupport.whyNotWalk`: Action Nodes, inside one region) lets it; the player must be in that game too.
   */
  exitIsFree(regionName, exitName) {
    const here = this.gameState?.getCurrentRegion?.() ?? regionName;
    const to = this.stateManager?.getStaticData?.()?.regions?.get?.(regionName)?.exits?.find((e) => e.name === exitName)?.connected_region;
    return this.hasFreeExits([here]) && this.hasFreeExits([regionName]) && this.hasFreeExits([to]) && !this._loopSupportFor(to).whyNotWalk(to);
  }

  /** Is one of `regions` in a game with moves of its own that are free? */
  hasFreeExits(regions) {
    return regions.some((name) => !!name && !!this._loopSupportFor(name)?.whyNotWalk);
  }

  /**
   * A game's own paid moves that belong in front of a planned move to `regionName` at the end of `path` (`loopSupport.movesBefore`).
   * `from`: the region it leaves, for a block's own way out: a grey block is played only from there, wherever `path` ends.
   */
  movesBefore(regionName, path, from = null) {
    return this._loopSupportFor(regionName)?.movesBefore?.(regionName, path, from) ?? [];
  }

  /** A planned way `[{sourceRegion, targetRegion, exitName}]` as the target's game shortens it (`loopSupport.shortWay`). */
  shortWay(steps) {
    return this._loopSupportFor(steps.at(-1)?.targetRegion)?.shortWay?.(steps) ?? steps;
  }

  /**
   * A location click for the queue in a room whose game does not take a check as an entry: its substrate queues what earns the
   * check (`loopSupport.queueCheck({regionName, locationName, from?, write?, block?})` → `{ok, text?}`). Undefined = the queue takes the
   * check itself. `how`: 'append', or in place of the queue: 'rebuild' | 'start' (`_writeInPlaceOfQueue`). The game answers first;
   * a click that queues nothing changes nothing.
   * `loopBlock` (`{region, instance}`, from Regions): the click acts there. `block` tells the game about that place
   * (`_blockForGame`).
   */
  queueCheckAsAction({ regionName, locationName, how = 'append', loopBlock = null }) {
    const queueCheck = this._loopSupportFor(regionName)?.queueCheck;
    if (!queueCheck) return undefined;
    if (how === 'append') {
      const block = loopBlock && this._blockForGame(loopBlock, regionName);
      return queueCheck({ regionName, locationName, ...(block ? { block } : {}) });
    }
    return queueCheck({ regionName, locationName, from: this._resolveLoopStartRegion(), write: (edit) => this._writeInPlaceOfQueue(how, edit) });
  }

  /**
   * The place of a click in a block, for a game that plans its own action there; null where there is none.
   * `before`: what is played before that place, `queue`: all that is played, both as from the start of a loop when `passed` (the
   * queue has been through there, so a new loop comes first). `grey`: nothing leads to the block; `queue` is then every entry.
   * `add(actions, done)`: `editBlock` with the game's entries.
   */
  _blockForGame({ region, instance }, part) {
    const place = this._gs()?.isLoopModeActive ? this._placeOfBlock(region, instance) : null;
    if (!place || place.anchor === null) return null;
    const passed = this._isPassed(place.visit, place.at);
    const unfit = this.unfitEntries(), { fitting } = place.blocks;
    const grey = !!place.visit && ![...place.visit.actions, ...place.visit.entrances.filter((e) => !e.kept)].some((e) => fitting.has(e.index));
    const queue = this.getActionQueue().filter((_, i) => grey || (passed ? fitting.has(i) : !unfit.has(i)))
      .map((a) => (passed ? { ...a, completed: false } : a));
    return { queue, before: queue.filter((a) => a.pathIndex < place.at), passed, grey,
      add: (actions, done) => this.editBlock(region, instance, { actions, part }, done) };
  }

  /** Does a check in `regionName` go into the queue as an action of its game? */
  checksAreActions(regionName) {
    return !!this._loopSupportFor(regionName)?.queueCheck;
  }

  /**
   * `edit` writes a queue in place of the present one. 'rebuild': a new loop, as "Rebuild the Loops queue up to it" always begins
   * one. 'start' (a map's "Restart the path from the start"): only when a made move goes, after the player's yes; undefined until
   * then. A queue that ran goes on with the new one.
   */
  _writeInPlaceOfQueue(how, edit) {
    if (how === 'rebuild') { this.clearQueue(); return edit(); }
    let result;
    const all = this.gameState.getPath().map((_, i) => i);
    this.askNewLoop(all, {}, () => {
      const goesOn = this.isProcessing || this._manualActionEntered;
      this.clearQueue({ newLoop: this.removesWayHere(this.gameState.getPath().map((_, i) => i)) });
      result = edit();
      if (goesOn) this.startProcessing({ goesOn });
    });
    return result;
  }

  /**
   * Whether the strict action gate is ENFORCED for a region's substrate.
   * The gate model is substrate-universal, but enforcement rolls out with
   * each substrate's block-mode integration (declared record + playback —
   * maze and the text adventure since M3b, jta since M4, runner and bounce
   * since M5). Only omsi (pending arc D) and the manual-only flash keep
   * their pre-mode loop behavior; each opts in when it declares the
   * capabilities.
   */
  _substrateGateEnforced(region) {
    const ls = this._loopSupportFor(region);
    return !!ls?.record && !!ls?.playback;
  }

  /** Is the player off the queue, no later entry fitting where they are (`_offQueue`)? */
  isOffQueue() {
    return this._offQueue !== null;
  }

  /** Off the queue, and an entry added now would not be played here either: `queueRoute` does not end where they stand. */
  playsUnqueued() {
    const off = this._offQueue;
    return off !== null && !(off.atRouteEnd && off.after >= 0 && this.queueRoute().at(-1) === off.after);
  }

  /**
   * The region currently open for parked LIVE PLAY (a Manual or Record
   * block the queue is parked on), or null. Playback/replay parks set
   * the same parked flags but are not live play. A user pause
   * and completed/idle states all return null (ruling 3: strict gate).
   *
   * Exposed as the loops public function 'livePlayRegion' — the maze
   * consults it to enable its native per-tile drain during parked live
   * play (rule 2: Manual AND Record drain).
   */
  livePlayRegion() {
    if (!this._manualActionEntered) return null;
    if (this.isPaused) return null;
    // A solver is driving: not live play (M6). Its events pass the gate on
    // the 'queueExecution' exemption instead. Belt-and-braces — a solver
    // park never sets _manualActionEntered — so the negative can't rot.
    if (this._delegatedAction || this._botExecutedAction) return null;
    if (this._offQueue) return this._regionSupportsManual(this._offQueue.region) ? this._offQueue.region : null;
    if (this._manualRegionName) {
      // Mode-driven park: discriminate hand-play (manual/record, plus a Bot
      // block whose solver could not engage and fell back to live play —
      // M6 ruling 2) from replay parks (playback / fine-grained recording
      // replay), which set the same _manualActionEntered/_manualRegionName
      // flags. Without 'bot' here the fallback park would be unplayable:
      // the strict gate would block the very hand-play it fell back to.
      // A Playback block that plays nothing (no recording, or it stopped) is the player's too.
      const block = this._blockForCurrentAction();
      if (!block) return null;
      const mode = this.getBlockMode(block.region, block.instance);
      return (mode === 'manual' || mode === 'record' || mode === 'bot' || this._playbackIsByHand())
        ? this._regionPlayedIn(this._manualRegionName) : null;
    }
    // Legacy park: a 'manual' path entry is hand-play.
    return this.currentAction?.type === 'manual' ? this.currentAction.sourceRegion ?? null : null;
  }

  /** The part of level `name` the player is in; a block of one region: that region. */
  _regionPlayedIn(name) {
    const parts = this.levels().groups.get(name);
    if (!parts) return name;
    const here = this.gameState?.getCurrentRegion?.();
    return parts.includes(here) ? here : parts[0];
  }

  /**
   * The strict loop-mode action gate (M3b ruling 3, session 66b).
   * Decides whether a performed substrate action may proceed.
   *
   * @param {Object} args
   * @param {'location'|'exit'|'move'|'explore'} args.kind
   * @param {string|null} args.regionName - region the action is performed
   *   in (a move's SOURCE region).
   * @param {string|null} [args.eventName] - dispatcher event name, for
   *   the system:* exemption.
   * @param {Object|null} [args.data] - original event payload, for the
   *   fromLoop / fromReset / planning-source exemptions.
   * @returns {{allowed: boolean, reason: string, expectedRegion?: string|null}}
   *   reason ∈ exempt: 'loopModeOff'|'fromLoop'|'fromReset'|'fell'|'systemEvent'|
   *     'planningSource'|'queueExecution'|'syntheticMove' — out of
   *     scope: 'noRegion'|'apNative'|'substrateNotGated' — allowed live
   *     play: 'parkedLivePlay' — blocked: 'queueCompleted'|
   *     'emptyQueue'|'notStarted'|'playingRoom'|'paused'|'wrongRegion'.
   */
  evaluateActionGate({ kind, regionName = null, eventName = null, data = null }) {
    const gs = this._gs();
    if (!gs?.isLoopModeActive) return { allowed: true, reason: 'loopModeOff' };
    const d = data ?? {};
    if (d.fromLoop === true) return { allowed: true, reason: 'fromLoop' };
    if (d.fromReset === true) return { allowed: true, reason: 'fromReset' };
    if (d.fell) return { allowed: true, reason: 'fell' };
    if (typeof eventName === 'string' && eventName.startsWith('system:')) {
      return { allowed: true, reason: 'systemEvent' };
    }
    // Before the planning sources: a map's click both plans and moves, a step per region, so it is the room the player is in
    // that is asked. What the click adds to the queue does not come by here.
    if (kind === 'move' && isPanelMove(d)) {
      const here = gs.getCurrentRegion?.() ?? null;
      const needs = here && d.targetRegion !== here ? this._entryFor(here)?.wayOutNeeds?.(here, gs.getLoopResetCount?.()) : null;
      if (needs) return { allowed: false, reason: 'wayOutNeeds', expectedRegion: null, regionName: here, needs };
    }
    if (isLoopModePlanningSource(d.source)) {
      return { allowed: true, reason: 'planningSource' };
    }
    // The queue's own execution must always pass: substrate delegation
    // (maze walks) and solver/bot-backed actions dispatch real events.
    // A held walk makes no step: what comes then is the player's.
    if ((this._delegatedAction && !this._hold?.still) || this._botExecutedAction) {
      return { allowed: true, reason: 'queueExecution' };
    }
    // A regionMove WITHOUT an exit is a synthetic reposition (test
    // harness, debug tooling), not a player-performed exit crossing —
    // every real substrate publish carries the exit it crossed. The
    // gate governs performed substrate actions only.
    if (kind === 'move' && !d.exitName) {
      return { allowed: true, reason: 'syntheticMove' };
    }
    // A move without a resolvable source region can't be classified by
    // substrate — fall back to the player's current region.
    let region = regionName;
    if (!region && kind === 'move') {
      region = this.gameState?.getCurrentRegion?.() ?? null;
    }
    if (!region) return { allowed: true, reason: 'noRegion' };
    const substrate = this._lookupSubstrateId(region);
    if (!substrate) return { allowed: true, reason: 'apNative' };
    if (!this._substrateGateEnforced(region)) {
      return { allowed: true, reason: 'substrateNotGated' };
    }
    const liveRegion = this.livePlayRegion();
    const liveBlock = liveRegion && this.blockNameOf(liveRegion);
    if (liveBlock && liveBlock === this.blockNameOf(region)) {
      return { allowed: true, reason: 'parkedLivePlay' };
    }
    // Blocked — classify for user-facing feedback.
    let reason;
    if (this._queueCompleted) reason = 'queueCompleted';
    else if ((this.getActionQueue()?.length ?? 0) === 0) reason = 'emptyQueue';
    else if (this.isPaused) reason = 'paused';
    else if (liveRegion) reason = 'wrongRegion';
    else {
      const playing = this._playingRegion();
      reason = !playing ? 'notStarted' : playing === this.blockNameOf(region) ? 'playingRoom' : 'playingOtherRoom';
      if (reason === 'playingOtherRoom') return { allowed: false, reason, expectedRegion: playing };
    }
    return { allowed: false, reason, expectedRegion: liveBlock ?? null };
  }

  /** The region the queue itself plays now, running an entry of it or replaying its recording; null when it plays none. */
  _playingRegion() {
    if (this.isProcessing) return this.currentAction?.sourceRegion ? this.blockNameOf(this.currentAction.sourceRegion) : null;
    return this._manualActionEntered && this._runningReplay ? this._manualRegionName : null;
  }

  /**
   * The place in the queue of the entry that is under way: it runs, or a recording plays in its room, or Pause holds one of the two.
   * Null when nothing has begun, when the queue is done, and once the player has the room.
   */
  underWayIndex() {
    const at = this.currentActionIndex;
    const held = () => this.isPaused && this.getActionQueue()[at]?.progress > 0;
    return this.isProcessing || (this._manualActionEntered ? this._runningReplay : held()) ? at : null;
  }

  /**
   * A replay ended before the exit was reached: the block is the player's for the rest of this visit, as on Manual. Its
   * mode stays (⚖ the maintainer 2026-12-22, 252fd232). Told once, during `replayActions` or later; nothing
   * happens once that replay is over or its block was left.
   */
  _onReplayStopped(replay) {
    if (!this._manualActionEntered || this._runningReplay !== replay) return;
    this._runningReplay = null;
    this._replayStopped = true;
    this._hold = null;
    this._publishPauseState();
    this.eventBus?.publish?.('loops:playbackStopped', {
      region: this._manualRegionName, expectedNextRegion: this._getExpectedNextRegion(this.currentActionIndex),
    });
  }

  _controllerOf(region) { return this._entryFor(region)?.getPlaybackController?.() ?? null; }

  /** Can the substrate of `region` record now? One whose controller has no `canRecord()` always can. */
  _canRecordNow(region) {
    return this._controllerOf(region)?.canRecord?.() !== false;
  }

  /** Why the visit under way in `region` will not be kept, in the substrate's own words; null when it gives none. */
  cannotRecordWhy(region) { return this._controllerOf(region)?.visitCutWhy?.() ?? null; }

  /**
   * How the player plays the waiting block by hand: 'record' (it is being recorded), 'unrecorded' (its mode is Record, and
   * the substrate can't record now or will not keep this visit) or 'manual'; null while a recording plays, or none waits.
   */
  handPlay() {
    if (!this._manualActionEntered || !this._manualRegionName || this._runningReplay) return null;
    if (this._offQueue) return this.livePlayRegion() ? 'manual' : null;
    const region = this._manualRegionName;
    if (this._recordingBlock?.region === region) return this._canRecordNow(region) && !this._controllerOf(region)?.visitCutWhy?.() ? 'record' : 'unrecorded';
    const block = this._blockForCurrentAction();
    const mode = block && this.getBlockMode(block.region, block.instance);
    return mode === 'playback' && !this._regionSupportsManual(this._manualRegionName) ? null : 'manual';
  }

  /** Is the waiting Playback block the player's: nothing replays in it, and its game can be played by hand? */
  _playbackIsByHand() {
    return !this._runningReplay && this._regionSupportsManual(this._manualRegionName);
  }

  /**
   * The Playback block whose recording stopped before the exit and which now waits for the player:
   * `{region, instance, canRecord}`; null when there is none, or its mode was changed since.
   */
  stoppedPlayback() {
    if (!this._manualActionEntered || !this._replayStopped || !this._playbackIsByHand()) return null;
    const block = this._blockForCurrentAction();
    if (!block || this.getBlockMode(block.region, block.instance) !== 'playback') return null;
    const canRecord = this._regionSupportsRecord(block.region) && this._canRecordNow(block.region);
    return { region: block.region, instance: block.instance, canRecord };
  }

  /**
   * Observe a gate-allowed parked live-play action (rule 1 + rule 2,
   * session 66b): charge its loop_costs value (xp-adjusted, one economy
   * with the generic executor) and, when the parked block is Record,
   * append it to the coarse capture buffer. Applies to COARSE-ONLY
   * substrates only — fine-grained substrates (maze) drain natively and
   * capture through their own recorder. The departing regionMove is
   * charged on the wake (_handleManualWake_regionMove), not here.
   *
   * @param {{type: 'locationCheck'|'explore', locationName?: string, regionName: string}} action
   */
  observeParkedLiveAction({ type, locationName = null, regionName }) {
    const liveRegion = this.livePlayRegion();
    if (!liveRegion || liveRegion !== regionName) return;
    const substrate = this._lookupSubstrateId(regionName);
    if (!substrate) return;
    // FINE-GRAINED substrates drain natively and capture through their own
    // recorder — loops observes nothing. COARSE-ONLY and SUMMARY substrates
    // are both charged and captured here; M5 slice 2 splits their PRICING
    // (summary substrates charge only costs explicitly present in the
    // loop_costs data, never the 50/100 fallbacks).
    const shape = this._captureShapeFor(substrate);
    if (shape === 'fine') return;
    const actionShape = type === 'explore'
      ? { type: 'customAction', sourceRegion: regionName }
      : { type: 'locationCheck', locationName, sourceRegion: regionName };
    if (shape === 'summary') this._noteSummaryCostedAction(actionShape);
    this._chargeLiveAction(actionShape);
    if (this._recordingBlock) {
      this._liveCaptureBuffer.push(type === 'explore'
        ? { type: 'explore', regionName }
        : { type: 'locationCheck', locationName });
    }
  }

  /**
   * Remember a summary-visit action that carried an EXPLICIT loop_costs
   * price, so Playback can re-price it (M5). Free actions are deliberately
   * NOT listed: the recorded duration already prices them, and listing them
   * would invite a future reader to charge them twice.
   *
   * Recorded at CHARGE time rather than derived at finalize, so the list is
   * exactly what was paid for — including the departing move, which is
   * charged on the wake before the capture is finalized.
   */
  _noteSummaryCostedAction(actionShape) {
    if (!this._recordingBlock) return;
    if (!(this._summaryBaseCost(actionShape) > 0)) return;
    const { type, locationName = null } = actionShape;
    this._summaryCostedActions.push(
      locationName ? { type, locationName } : { type },
    );
  }

  /**
   * Charge one live-play action's cost: same cost model and XP award as
   * the generic executor (_advanceActionProgress), so live play, Record,
   * and Playback share one economy. Depletion is handled by the existing
   * mana wake (gameState:manaEmpty → _handleManualWake_mana →
   * _resetLoop), which fires synchronously from deductMana.
   */
  _chargeLiveAction(actionShape, times = 1) {
    this._spendMana(actionShape.sourceRegion, this._calculateActionCost(actionShape) * times);
  }

  /**
   * Deduct mana and award the matching region XP 1:1 — the single spend
   * path shared by live-play charges, the M5 time drain, and the M5
   * summary replay, so all three keep one economy.
   *
   * CALLER BEWARE: deductMana fires gameState:manaEmpty SYNCHRONOUSLY,
   * whose wake can run a whole new loop (every game reset, the pool full,
   * the queue at index 0, the player at the start). Anything a caller
   * does after this must tolerate that, or check for it.
   */
  _spendMana(region, cost) {
    if (!(cost > 0)) return;
    const gs = this._gs();
    if (!gs?.deductMana) return;
    gs.deductMana(cost);
    this._passManaSpent += cost;
    if (region) {
      // bulletml N5: every spend, by region and substrate — a substrate whose
      // resources come from the mana spent in its regions (Noiz2sa's training)
      // earns from this one feed, whether live play, a Bot block or a Playback
      // spent it. After the deduct, so it reports mana actually spent.
      this.eventBus?.publish?.('loops:manaSpent', {
        region,
        substrate: this._lookupSubstrateId(region),
        mana: cost,
      });
      this.addRegionXP(region, cost);
      this._annotationTracker?.noteXp(cost);
      this.eventBus?.publish('gameState:xpChanged', {
        regionName: region,
        xpData: this.getRegionXP(region),
      });
    }
  }

  /**
   * Auto-switch a just-recorded block to Playback (schema-backed
   * setting, default ON) and refresh the panel. Shared by the
   * fine-grained persist path and the coarse-only finalize path.
   */
  _autoSwitchAfterRecord(region, instance) {
    if (!this.autoSwitchToPlaybackAfterRecord) return;
    this.setBlockMode(region, instance, 'playback');
    // Re-render the panel so the block's mode radio flips to Playback
    // immediately on exit. eventCoordinator re-renders on queueUpdated
    // but not blockModeChanged. The payload MUST carry `queue` —
    // _handleQueueUpdated → _updateRegionsInQueue iterates it (an empty
    // {} throws on the for-of).
    this.eventBus?.publish?.('loopState:queueUpdated', { queue: this.getActionQueue() });
  }

  /**
   * Park the queue on a manual-checked region. Mirrors
   * _handleManualEntry, but the region's whole queued segment (every
   * action up to and including the regionMove that leaves the region)
   * becomes the player's expected outcome instead of a single entry.
   */
  _handleManualRegionEntry(regionName) {
    if (this._manualActionEntered) return;
    this._manualActionEntered = true;
    this._manualRegionName = regionName;
    this._runningReplay = null;
    this._replayStopped = false;
    // M5: the visit's duration and costed actions are counted from this
    // park (summary substrates only — they stay empty elsewhere).
    this._summaryDrainSeconds = 0;
    this._summaryCostedActions = [];

    this._bringGameForward(regionName, { byHand: true });

    this.stopProcessing();

    if (this.eventBus?.publish) {
      this.eventBus.publish('loopState:manualEntered', {
        regionName,
        expectedNextRegion: this._getExpectedNextRegion(this.currentActionIndex),
        manualRegion: true,
      });
    }
  }

  /**
   * Mark the manual region's queued segment complete and move the
   * cursor past it: every action from the cursor up to and including
   * the first regionMove (the leaving move the player just performed).
   * No mana is charged — manual play's costs are substrate-owned
   * (maze drains natively per step; substrates without native drain
   * play free).
   */
  _completeManualRegionSegment({ byQueuedMove = true } = {}) {
    const visit = visitAt(this.queueBlocks(), this.currentActionIndex);
    let last = this.currentActionIndex;
    for (const { pathEntry, index } of visit?.actions ?? []) {
      if (index < this.currentActionIndex) continue;
      this.actionQueueManager?.markCompleted(pathEntry.pathIndex);
      last = index;
      if (pathEntry.type === 'regionMove' && !this.isInnerMove(pathEntry)) {
        // Done, but the player left by another exit: it did not bring them on (`_wayHereRemoved`).
        if (!byQueuedMove) this._movesNotTaken.add(originalOf(this.gameState.getPath()[pathEntry.pathIndex]));
        break;
      }
    }
    this.currentActionIndex = last;
    this.eventBus?.publish?.('loopState:queueUpdated', { queue: this.getActionQueue() }); // the panel draws the rows again
  }

  /**
   * Display hook for per-region manual mode: a location check that
   * happened while the player drives a manual region marks the
   * matching queued locationCheck in the active segment completed
   * (expected-outcome tracking). Called from loopEvents' pass-through
   * branch for every locationCheck event; no-ops unless a manual
   * region segment is active. Unexpected checks are ignored by design
   * (mismatch = wrong-region moves only).
   */
  noteLocationChecked(locationName) {
    if (!this._manualRegionName || !locationName || this._offQueue) return;
    const queue = this.getActionQueue();
    for (let i = this.currentActionIndex; i < queue.length; i++) {
      const entry = queue[i];
      if (entry.type === 'regionMove' && !this.isInnerMove(entry)) break; // segment ends here
      if (entry.type === 'locationCheck' &&
          entry.locationName === locationName &&
          !entry.completed) {
        this.actionQueueManager?.markCompleted(entry.pathIndex);
        // Payload MUST carry `queue` — _handleQueueUpdated →
        // _updateRegionsInQueue iterates it (an empty {} throws).
        this.eventBus?.publish('loopState:queueUpdated', { queue });
        return;
      }
    }
  }

  /**
   * Read the substrate's GoldenLayout componentType for a region via
   * procgenPlayer.getRegionInfo + substrateRegistry. Returns null
   * when the region has no substrate (AP-native, e.g. Menu) or when
   * procgenPlayer isn't registered (test harness).
   */
  _lookupSubstrateComponentType(regionName) {
    if (!regionName) return null;
    try {
      const getRegionInfo = centralRegistry?.getPublicFunction?.('procgenPlayer', 'getRegionInfo');
      if (typeof getRegionInfo !== 'function') return null;
      const info = getRegionInfo(this._aPartOf(regionName));
      if (!info?.substrate) return null;
      return substrateRegistry?.get?.(info.substrate)?.panelComponentType ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Resolve the substrate id ('maze', 'text_adventure', ...) for a
   * region so callers can dispatch saved-queue actions through that
   * substrate's controller. Returns null when the region has no
   * substrate or procgenPlayer isn't registered (test envs).
   */
  _lookupSubstrateId(regionName) {
    if (!regionName) return null;
    try {
      const getRegionInfo = centralRegistry?.getPublicFunction?.('procgenPlayer', 'getRegionInfo');
      if (typeof getRegionInfo !== 'function') return null;
      return getRegionInfo(this._aPartOf(regionName))?.substrate ?? null;
    } catch {
      return null;
    }
  }

  /**
   * The `onRefused(reason)` a replay is given: the substrate cannot play the recording, now or any more. The park is
   * given up (nobody is asked to play it by hand, and Start runs the block again) and the queue stops with the reason.
   * It may be told during the call or later; once this park is over it does nothing. A substrate that never calls it
   * keeps the block parked, as ever.
   */
  _replayRefusal() {
    const parked = this.currentAction;
    const refusal = { refused: false };
    refusal.onRefused = (reason) => {
      if (!this._manualActionEntered || this._offQueue || this.currentAction !== parked) return;
      refusal.refused = true;
      this._manualActionEntered = false;
      this._manualRegionName = null;
      this._boundReplayCheckedIndex = -1;
      this._discardActiveRecording();
      this._refuseAtSubstrate(reason);
    };
    return refusal;
  }

  /** The queue stops at the current entry because its substrate says `reason`; a Step lands paused, as at any stop. */
  _refuseAtSubstrate(reason) {
    this._refuseCurrentAction({ reason, code: null, substrate: this._lookupSubstrateId(this.currentAction?.sourceRegion) });
    if (this._stepMode) this._pauseAfterStep();
  }

  // -------------------- Bot-backed queue execution --------------------

  /**
   * Whether the current ACTION can be executed by the walkTo solver.
   * The per-action half of the Bot branch's check (regionSolver answers
   * the per-REGION half): the action's type must be in queueActions and
   * a live playback controller exposing walkTo must exist. A missing
   * controller (panel not mounted / headless) means the solver cannot
   * engage — since M6 that parks the block for live play with a warning
   * rather than silently teleporting it on the generic timer.
   */
  _shouldBotExecuteCurrentAction() {
    const action = this.currentAction;
    if (!action) return false;
    const explore = isExploreAction(action);
    if (!explore && action.type !== 'regionMove' && action.type !== 'locationCheck') return false;
    const substrate = this._lookupSubstrateId(action.sourceRegion);
    if (!substrate) return false;
    const entry = substrateRegistry?.get?.(substrate);
    const loopSupport = entry?.loopSupport;
    if (loopSupport?.executeVia !== 'solver') return false;
    if (!loopSupport.queueActions?.includes(explore ? 'explore' : action.type)) return false;
    const controller = entry.getPlaybackController?.();
    // An explore has no place to walk to: only a controller that PERFORMS
    // takes it (the text adventure's — its engine shows the explore).
    if (explore) return typeof controller?.perform === 'function';
    return typeof controller?.walkTo === 'function';
  }

  /**
   * Park the queue on the current action and dispatch the bot toward
   * its target (a location for locationCheck, the exit portal for
   * regionMove). Mirrors _tickSubstrateDelegation's parking: no RAF
   * is scheduled, isProcessing stays true, and the wake handlers
   * (_handleBotWake_locationCheck / _handleBotWake_regionChanged)
   * resume the queue when the result event arrives.
   */
  _handleBotExecutedAction() {
    if (this._botExecutedAction) {
      this._animationFrameId = null;
      return;
    }
    const action = this.currentAction;
    // Checked before its turn: passed over, as `_completeCurrentAction` does with every entry but a queue's first. A Bot
    // that acts at once has no walk to save: its entry is finished as ever, but not left waiting for a second report.
    const checked = action.type === 'locationCheck' && this._isLocationChecked(action.locationName);
    if (checked && this._entryFor(action.sourceRegion)?.loopSupport?.botActsAtOnce !== true) {
      this._completeCurrentAction({ passedOver: true });
      this._resumeFrameLoopIfProcessing();
      return;
    }
    this._botExecutedAction = action;
    this._lastFrameTime = null;
    this._animationFrameId = null;
    this._tellBotBegins();
    if (checked) {
      this._completeBotExecutedAction({ alreadyTold: true });
      return;
    }

    const substrate = this._lookupSubstrateId(action.sourceRegion);
    const controller = substrate
      ? substrateRegistry?.get?.(substrate)?.getPlaybackController?.()
      : null;
    const explore = isExploreAction(action);
    const target = explore ? { kind: 'explore', region: action.sourceRegion }
      : action.type === 'locationCheck'
        ? { kind: 'location', name: action.locationName }
        : { kind: 'exit', name: action.exitUsed };
    try {
      // Instant (M6 ruling 4): collapse the walk where the solver really
      // honors it. Set BEFORE walkTo — it is a MODE the substrate reads as
      // the walk runs, not an argument to it.
      //
      // Set BOTH WAYS, unconditionally, for solvers that honor it: jta's
      // instant maps to setInstantMode, which is sticky with no unset path
      // of its own, so only ever turning it ON would let one Instant block
      // leave the fork instant for the rest of the session — silently
      // collapsing later paced blocks, Manual play and Record captures in
      // the same iframe. Each block establishes its own pacing instead.
      //
      // Scoped to regionBotHonorsInstant regions so this never reaches a
      // solver that would ignore it (or half-honor it) — and so the
      // standalone playback-bot panel's deliberate instant() is not
      // clobbered by a queue running elsewhere.
      if (this.regionBotHonorsInstant(action.sourceRegion)) {
        controller?.instant?.(this._currentBlockIsInstant());
      }
      // `perform` where the controller has one (the text adventure's): it acts
      // NOW, where its `walkTo` only queues the target for a clock this path
      // never starts.
      // A synchronous `false` is a REFUSAL (the PlaybackController contract):
      // the walk will never happen, so the park would never wake. Stop by
      // name instead, with the controller's own reason when it has one.
      const go = typeof controller?.perform === 'function'
        ? controller.perform(target) : controller?.walkTo?.(target);
      if (go === false) {
        const why = typeof controller.lastRefusal === 'string' && controller.lastRefusal
          ? controller.lastRefusal
          : `the ${substrate} controller refused ${target.kind} '${target.name}'`;
        this._failBotExecutedAction(why);
        return;
      }
      // A solver that ACCEPTED the walk and only later finds it cannot be
      // walked says so on playback:walkFailed. Listened to ONLY while this
      // walk is parked (dropped in _stopBotExecutedAction): an always-on
      // subscription measurably perturbed an unrelated cross-substrate grant
      // row (omsi-award-schedule, 6/13 red vs 0/9 without it, mechanism not
      // identified), and outside a park the event is never ours anyway.
      if (!this._botWalkFailedListener && this.eventBus?.subscribe) {
        this._botWalkFailedListener = (data) => this._handleBotWalkFailed(data);
        this.eventBus.subscribe(PLAYBACK_WALK_FAILED_EVENT, this._botWalkFailedListener);
      }
      log('info', `[LoopState] Bot walking to ${target.kind} '${target.name ?? target.region}' in ${action.sourceRegion}`);
    } catch (err) {
      log('warn', '[LoopState] Bot walkTo threw:', err);
    }
    // An explore has no event of its own to wake on: the engine has shown it,
    // and completing it here publishes the loop:exploreCompleted (fromLoop)
    // that reveals — once.
    if (explore && this._botExecutedAction === action) this._completeBotExecutedAction();
  }

  /**
   * Stop an in-flight bot walk (best-effort) and clear the parked
   * action. Called on pause/stop, loop reset, and unexpected-region
   * detection.
   */
  /**
   * A late refusal (`playback:walkFailed`) for the parked Bot walk. Matched
   * on the parked action's substrate and, when the event names one, its
   * target — a failure from another controller (the standalone Playback Bot
   * driving a different region) is not ours.
   */
  _handleBotWalkFailed(data) {
    const action = this._botExecutedAction;
    if (!action) return;
    const substrate = this._lookupSubstrateId(action.sourceRegion);
    if (data?.substrate && substrate && data.substrate !== substrate) return;
    const want = action.type === 'locationCheck' ? action.locationName : action.exitUsed;
    if (data?.target?.name && want && data.target.name !== want) return;
    this._failBotExecutedAction(
      typeof data?.reason === 'string' && data.reason ? data.reason : `the ${substrate} walk failed`, data?.cause);
  }

  /**
   * The NAMED STOP of a Bot block whose walk cannot happen: drop the park,
   * pause the queue, and publish `loopState:botWalkFailed` with the reason
   * (never a silent wait). The user — or the Playback Bot's loop runner —
   * decides what next.
   */
  _failBotExecutedAction(reason, cause) {
    const action = this._botExecutedAction;
    this._stopBotExecutedAction();
    log('warn', `[LoopState] Bot block in '${action?.sourceRegion}' stopped: ${reason}`);
    this.stopProcessing();
    this.isPaused = true;
    this.eventBus?.publish?.('loopState:botWalkFailed', {
      region: action?.sourceRegion ?? null,
      action,
      reason,
    });
    this.eventBus?.publish?.('loopState:pauseStateChanged', {
      isPaused: this.isPaused,
      processingState: this.getProcessingState(),
    });
    this._tellBotStopped(action, cause); // the game's reason is written for developers: the line does not give it, only what `cause` stands for
  }

  /**
   * The Loops panel's line for a Bot entry that ended without its goal. Only while the player is still in its room, whichever part of a
   * level: whoever left it ended the walk themselves.
   */
  _tellBotStopped(action, cause) {
    if (!action || this.isProcessing || this.blockNameOf(this.gameState?.getCurrentRegion?.()) !== this.blockNameOf(action.sourceRegion)) return;
    this.eventBus?.publish?.('loops:botStopped', { region: action.sourceRegion, label: this._describeQueueEntry(action), ...(cause ? { cause } : {}) });
  }

  /**
   * The Loops panel's line for a queue that stopped because the mana ran out (⚖ the maintainer 2026-12-26, be6a84b2). After the
   * new loop is announced, which takes every line away. Not for a queue that goes on, nor one the player had paused before.
   */
  _tellManaRanOut() {
    this.eventBus?.publish?.('loops:manaRanOut', {});
  }

  _dropBotWalkFailedListener() {
    if (!this._botWalkFailedListener) return;
    this.eventBus?.unsubscribe?.(PLAYBACK_WALK_FAILED_EVENT, this._botWalkFailedListener);
    this._botWalkFailedListener = null;
  }

  /**
   * ⛓ PLAY CLOCK TAIL — the Bot park is about to end (completed, stopped, failed, a reset teleport): charge its region
   * the play it has not been charged yet (`_settlePlayClockTail`). Read off the park itself, not `botSolverRegion()`:
   * a pause sets `isPaused` before it stops the walk, and the seconds the bot played before the pause are still owed.
   */
  _settleBotPlayClockTail() {
    const region = this._botExecutedAction?.sourceRegion;
    if (region && this._regionDrainsTime(region)) this._settlePlayClockTail(region);
  }

  _stopBotExecutedAction() {
    this._dropBotWalkFailedListener();
    this._settleBotPlayClockTail();
    const action = this._botExecutedAction;
    if (!action) return;
    this._botExecutedAction = null;
    const substrate = this._lookupSubstrateId(action.sourceRegion);
    const controller = substrate
      ? substrateRegistry?.get?.(substrate)?.getPlaybackController?.()
      : null;
    try {
      controller?.stop?.();
    } catch { /* best-effort */ }
  }

  /**
   * Wake for bot-executed locationCheck actions. Called from
   * loopEvents' pass-through branch for every locationCheck event;
   * completes the parked action when the checked location is its
   * target. No-ops otherwise (including for the fromLoop re-dispatch
   * our own completion emits — the parked action is already cleared
   * by then).
   */
  _handleBotWake_locationCheck(locationName) {
    const action = this._botExecutedAction;
    if (!action || action.type !== 'locationCheck') return;
    if (!locationName || locationName !== action.locationName) return;
    this._completeBotExecutedAction();
  }

  /**
   * The same wake for a check no `user:locationCheck` tells of: the snapshot holds the parked entry's location. Only the
   * entry whose turn it is; one that is checked before its turn is passed over when the queue comes to it.
   * The check may not be the Bot's own: it may still be on its way. The next walk takes its place; where none follows, it is
   * stopped, or it would walk on while the player plays. Asked now: whatever the queue goes on with begins in a later frame.
   */
  _handleBotWake_snapshot() {
    const action = this._botExecutedAction;
    if (action?.type !== 'locationCheck' || !this._isLocationChecked(action.locationName)) return;
    this._completeBotExecutedAction({ alreadyTold: true });
    const walksOn = this.isProcessing && !!this.currentAction && this.blockNameOf(this.currentAction.sourceRegion) === this.blockNameOf(action.sourceRegion) && this._shouldBotExecuteCurrentAction();
    if (walksOn) return;
    try {
      this._controllerOf(action.sourceRegion)?.stop?.();
    } catch { /* best-effort */ }
  }

  _isLocationChecked(name) {
    return this.stateManager?.getLatestStateSnapshot?.()?.checkedLocations?.includes(name) === true;
  }

  /**
   * Wake for bot-executed actions on a region change. Three cases:
   *
   *   1. A LOOP-RESET teleport (`fromReset`). The reset flow owns queue
   *      state — the same exemption the manual wake takes — so a reset
   *      teleport is NEVER a wrong exit. The bot park is released and the
   *      frame loop resumes so the queue re-drives from index 0 (which
   *      `_resetActionsProgress` has already snapped to). This is the
   *      generic queue-restart retry, the path a solver with no bridge
   *      memory of its own (runner, bounce) relies on when a walk outruns
   *      a pool. Checked FIRST, before the completion match, so a reset
   *      that happens to land on the destination still retries rather than
   *      falsely completing an interrupted walk.
   *   2. A regionMove arriving at its DESTINATION completes.
   *   3. Any OTHER region change while the bot drives (an open non-target
   *      portal swallowed a landing, the player grabbed the controls...)
   *      goes on at the next entry that fits, as a manual wrong exit does.
   *
   * @param {string} newRegion
   * @param {{ fromReset?: boolean }} [opts]
   */
  _handleBotWake_regionChanged(newRegion, opts = {}) {
    const action = this._botExecutedAction;
    if (!action || !newRegion) return;
    if (opts.fromReset) {
      this._stopBotExecutedAction();
      // Nothing else re-schedules a frame during a bot park (the park leaves
      // _animationFrameId null and does not stopProcessing), and the fork-
      // propagated reset only ran _resetActionsProgress — so resume the loop
      // here or the queue would sit dormant with the cursor at 0. The Bot
      // branch re-parks and re-dispatches on the next frame once the player
      // is in index 0's region; a multi-region walk that teleported away
      // additionally needs the queue to route back there (its own leading
      // moves, or the caller), which is not the wake's concern.
      this._resumeFrameLoopIfProcessing();
      return;
    }
    if (action.type === 'regionMove' && newRegion === action.destinationRegion) {
      this._noteDoor({ ...opts, newRegion }, this._indexAfter(this.currentActionIndex));
      this._completeBotExecutedAction({ viaRegionMove: true });
      return;
    }
    this._stopBotExecutedAction();
    this._leaveByAnotherWay({ ...opts, newRegion }, { action, reason: 'botUnexpectedRegion' });
  }

  /**
   * The player came by `move` into the room of the entry at `index`. By another door than the plan's, that is the door its
   * block's recordings are looked for from and its walks are priced from, until a new loop begins.
   */
  _noteDoor({ sourceRegion, oldRegion, newRegion, targetRegion, exitName }, index) {
    const visit = index === null ? null : visitAt(this.queueBlocks(), index);
    if (!visit || !exitName) return;
    const warehouse = this._getWarehouse();
    const from = sourceRegion ?? oldRegion, arrivalKey = arrivalKeyOf({ sourceRegion: from, exitUsed: exitName }, warehouse);
    if (arrivalKey === arrivalKeyOf(visit.enteredVia, warehouse)) this._doors.delete(visit.key);
    else this._doors.set(visit.key, { arrivalKey, sourceRegion: from, exitName, into: newRegion ?? targetRegion });
  }

  /**
   * THE RULE for a region left by a way the queue did not mean (⚖ the maintainer 2026-12-25, 4773b4b5, ae1ba0d8): the
   * queue goes on at the next entry that fits where the player is now, forward only; without one the player plays on by
   * hand (`_offQueue`). A block played by hand, a replay, a Bot's walk and a plain region all come here.
   * @param {{newRegion: string, oldRegion?: string, sourceRegion?: string, exitName?: string}} move
   * `planned`: the block that was left is still in the queue; if not, no exit was expected, and `after` is the entry before it.
   */
  _leaveByAnotherWay(move, { action = this.currentAction, reason, after = this.currentActionIndex, planned = true } = {}) {
    const { newRegion, exitName } = move;
    // A walk wants its own entry's region; a room played by hand, the one its leaving move goes to.
    const walked = reason === 'botUnexpectedRegion' && (action?.type === 'regionMove' ? action.destinationRegion : action?.sourceRegion);
    const expectedRegion = this._offQueue || !planned ? null : walked || this._getExpectedNextRegion(this.currentActionIndex);
    this._boundReplayCheckedIndex = -1;
    this._runningReplay = null;
    this._replayStopped = false;
    this.stopProcessing();
    const blocks = this.queueBlocks();
    const next = this._offQueue ? this._nextOffTheWay(blocks, newRegion) : nextEntryIn(blocks, this.blockNameOf(newRegion), after + 1);
    if (next === null) {
      this._goOffQueue(newRegion, { after, expectedRegion, reason });
      return;
    }
    this._noteDoor(move, next);
    const back = this._offQueue && next === this._stoodAt(blocks); // at the entry it stood at: nothing was skipped
    this._goOnAt(next, { region: newRegion, expectedRegion, reason: back ? null : reason });
  }

  /** The queue goes on at `next`, an entry of `region`, where the player is. */
  _goOnAt(next, { region, expectedRegion = null, reason = null }) {
    this._offQueue = null;
    this._manualActionEntered = false;
    this._manualRegionName = null;
    this.currentActionIndex = next;
    this.currentAction = this.getActionQueue()[next];
    if (reason) this.eventBus?.publish?.('loopState:queueLeftPlan', { actualRegion: region, expectedRegion, reason, goesOnIn: region });
    this.eventBus?.publish?.('loopState:manualResumed', { targetRegion: region });
    // A Step ends with the block that was left.
    if (this._stepMode) this._pauseAfterStep();
    else this.resumeProcessing({ goesOn: true });
  }

  /** No later entry fits in `region`: the queue parks, and the player plays on by hand. */
  _goOffQueue(region, { after, expectedRegion = null, reason }) {
    this.stopProcessing();
    this._dropHold();
    this._offQueue = { region, after, entryGone: this._offQueue?.entryGone ?? false, atRouteEnd: reason === 'noEntryLeft' };
    this._manualActionEntered = true;
    this._manualRegionName = region;
    this._stepMode = false;
    this.currentAction = this.getActionQueue()[this.currentActionIndex] ?? null;
    this.eventBus?.publish?.('loopState:queueLeftPlan', { actualRegion: region, expectedRegion, reason, goesOnIn: null });
  }

  /**
   * The player left a region that Loops runs by its own timer (no game holds the queue there) by an exit: the exit the
   * queue wants does the queued move, any other goes on by the rule. Never the queue's own moves, a new loop's, a
   * `resync`, or a click that plans; a change of region without an exit ("Trim Path") is no way out.
   * @returns {boolean} whether that is what happened
   */
  _handleTimerWake_regionChanged(data) {
    if (!this.isProcessing || this._manualActionEntered || this._botExecutedAction || this._delegatedAction) return false;
    if (!this.currentAction || !data?.newRegion || !data.exitName) return false;
    if (data.fromLoop || data.fromReset || isLoopModePlanningSource(data.source)) return false;
    if (this.blockNameOf(data.newRegion) === this.blockNameOf(data.oldRegion)) return false;
    const wanted = this._leavingMove()?.pathEntry;
    if (wanted?.destinationRegion !== data.newRegion) {
      this._leaveByAnotherWay(data, { action: null, reason: 'manualWrongRegion' });
      return true;
    }
    this.stopProcessing();
    this._completeManualRegionSegment();
    this._noteDoor(data, this._indexAfter(this.currentActionIndex));
    this._goOnAfter(this.currentActionIndex, data.newRegion);
    return true;
  }

  /**
   * The entry at `index` is done and the player is in `region`: the queue goes on, or ends. At an end Auto-restart starts a new loop
   * (⚖ the maintainer 2027-01-01, b0fdf155), not when it was an edit that made this the end (`edited`). Without one the room is manual
   * if entries stand behind the end that do not fit; else the queue just stands there.
   */
  _goOnAfter(index, region, { edited = false } = {}) {
    const next = this._indexAfter(index);
    const ended = next === null || next >= this.getActionQueue().length;
    if (ended && this.autoRestartQueue && !edited) {
      const stepped = this._stepMode;
      if (!this._endQueue()) {
        if (this._queueCompleted) this.eventBus?.publish?.('loopState:manualResumed', { targetRegion: region }); // the line about hand play goes
        return;
      }
      if (stepped) this._pauseAfterStep();
      else this.resumeProcessing({ goesOn: true });
      return;
    }
    if (next === null) {
      this._goOffQueue(region, { after: index, reason: 'noEntryLeft' });
      return;
    }
    this.currentActionIndex = next;
    this.currentAction = this.getActionQueue()[next] ?? null;
    this.eventBus?.publish?.('loopState:manualResumed', { targetRegion: region });
    // A Step was for the block that has ended (⚖ the maintainer 2026-12-26, 09108ef6), in every game.
    if (this._stepMode && this.currentAction) {
      this._pauseAfterStep();
      return;
    }
    this._stepMode = false;
    // Resume from the current index (do NOT use startProcessing: it begins at 0 and would re-enter the block forever).
    this.resumeProcessing({ goesOn: true });
  }

  /**
   * The same for a walk a substrate panel does for the queue (`_delegatedAction`, the maze): a move that is not the
   * walk's own (`fromLoop`) settles the block here, by the rules of `_handleBotWake_regionChanged`. The panel drops its
   * walk without an answer. The walk's own crossings, into another region of a shared level world too, are followed
   * and answered by the panel. An event that names the region the player is in ("Trim Path" up to here) is no move.
   */
  _handleDelegatedWake_regionChanged(data) {
    const { newRegion, fromReset, fromLoop } = data ?? {};
    const action = this._delegatedAction;
    if (!action || !newRegion || fromReset || newRegion === this._delegatedRegion) return;
    if (fromLoop) {
      this._delegatedRegion = newRegion;
    } else if (action.type === 'regionMove' && newRegion === action.destinationRegion) {
      this._noteDoor(data, this._indexAfter(this.currentActionIndex));
      this._handleSubstrateActionCompleted({ completed: true });
    } else {
      this._leaveByAnotherWay(data, { action, reason: 'botUnexpectedRegion' });
    }
  }

  /**
   * Resume the RAF frame loop from wherever the cursor is, if the queue is
   * still processing. Shared by the completion path and the loop-reset bot
   * wake — both need to kick the dormant loop back to life after a park.
   */
  _resumeFrameLoopIfProcessing() {
    if (!this.isProcessing || this.isPaused) return;
    this._lastFrameTime = null;
    if (this._animationFrameId) {
      cancelAnimationFrame(this._animationFrameId);
    }
    this._animationFrameId = requestAnimationFrame(
      this._processFrame.bind(this),
    );
  }

  /**
   * Complete the parked bot-executed action: charge it, then run the
   * normal completion flow. For regionMoves the bridge already moved the
   * player, so the duplicate user:regionMove dispatch is suppressed
   * exactly like substrate delegation.
   *
   * THE CHARGE (M6 ruling 3 — Bot execution costs what live play of the
   * same content costs, so the charge follows the region's CAPTURE SHAPE):
   *
   *   - FINE (jta, maze): nothing. The substrate charges natively while
   *     the bot plays — jta's energy drain mirrors into the pool. The flat
   *     completion charge this replaces was a v1 decision made when bounce
   *     was the only user; on a natively-charging substrate it double-bills
   *     the same play.
   *   - SUMMARY (runner, bounce): the per-second drain has been running
   *     throughout, and the action itself costs only what the loop_costs
   *     data names EXPLICITLY (_calculateActionCost's summary branch) —
   *     no 50/100 fallbacks, which would price the visit twice.
   *   - Anything else (unreachable today — no coarse substrate declares a
   *     solver): charge as the safe default, matching the generic executor.
   *
   * All of it routes through _chargeLiveAction, so a bot's spend awards
   * region XP 1:1 like every other spend. The old direct deductMana call
   * awarded none. A resulting mana ≤ 0 lands on the next frame's
   * _maybeResetForOOM — the completion flow below is safe to run either
   * way, because the depletion wake ignores a non-manual park.
   */
  _completeBotExecutedAction({ viaRegionMove = false, alreadyTold = false } = {}) {
    this._dropBotWalkFailedListener();
    this._settleBotPlayClockTail();
    const action = this._botExecutedAction;
    this._botExecutedAction = null;
    if (!action || this.currentAction !== action) return;

    if (this._captureShapeForRegion(action.sourceRegion) !== 'fine') {
      this._chargeLiveAction(action);
    }

    if (this.actionQueueManager) {
      this.actionQueueManager.setProgress(action.pathIndex, 100);
      this.currentAction.progress = 100;
    }
    this._completedViaDelegation = viaRegionMove;
    try {
      this._completeCurrentAction({ alreadyTold });
    } finally {
      this._completedViaDelegation = false;
    }

    // Resume the frame loop to tick the next action (or hit the
    // queue-completed / OOM transitions cleanly).
    this._resumeFrameLoopIfProcessing();
  }

  /**
   * Wake from manual mode in response to a user:regionMove event.
   * If the target matches the queue's next expected region, advance
   * past the manual entry and resume processing. Otherwise the queue
   * goes on by `_leaveByAnotherWay`.
   */
  _handleManualWake_regionMove(data) {
    // Not parked: nothing to wake. (M2's unparked Record capture lived
    // here; it is dead code under the M3b strict action gate — free-
    // walking a Record region can no longer happen — and was removed.)
    if (!this._manualActionEntered) return;
    // The loop-reset teleport is not live play — the reset flow owns
    // queue state (exemption matrix: fromReset).
    if (data?.fromReset) return;
    if (!this.currentAction && !this._offQueue) return; // off the queue there may be none: every entry was taken out
    const manualRegion = this._manualRegionName;
    if (!manualRegion && this.currentAction?.type !== 'manual') return;
    // Rule 2 (session 66b): live play drains — charge the departing
    // regionMove the player just performed, success or wrong exit alike
    // (the move happened either way). Coarse-only AND summary substrates
    // (M5) are charged here; fine-grained substrates charge their own
    // native economy per tile. M5 slice 2 splits the two pricings — a
    // summary substrate's departure costs only what loop_costs states
    // explicitly, never the 50 fallback.
    const off = this._offQueue;
    if (!off && this.levels().groups.get(manualRegion)?.includes(data?.targetRegion)) return; // a step inside the level is no way out
    if (off && this.blockNameOf(off.region) === this.blockNameOf(data?.targetRegion)) { // a step inside a level
      off.region = data.targetRegion;
      this._manualRegionName = data.targetRegion;
      return;
    }
    const liveRegion = this.livePlayRegion();
    if (liveRegion && liveRegion === (data?.oldRegion ?? liveRegion)
        && this._captureShapeForRegion(liveRegion) !== 'fine') {
      const move = { type: 'regionMove', sourceRegion: liveRegion };
      if (this._captureShapeForRegion(liveRegion) === 'summary') {
        this._noteSummaryCostedAction(move);
      }
      this._chargeLiveAction(move);
      // The charge may have depleted mana, and gameState says so
      // (manaEmpty) once this region change was told: its wake runs
      // _resetLoop (mana-out mid-Record discards, M2 ruling). The block
      // stays parked for it — stop here.
      const gs = this._gs();
      if (!this._manualActionEntered || (gs?.getCurrentMana?.() <= 0 && !gs.noManaDepletionReset)) return;
    }
    const move = { ...data, newRegion: data?.targetRegion };
    if (off) {
      this._beginVisit();
      this._leaveByAnotherWay(move, { reason: 'manualWrongRegion', after: off.after });
      return;
    }
    // Per-region manual mode scans from the current action INCLUSIVE
    // (the cursor may be parked on the leaving regionMove itself);
    // legacy manual entries scan from the next entry.
    const wanted = this._leavingMove(manualRegion ? this.currentActionIndex : this.currentActionIndex + 1)?.pathEntry;
    const toWanted = !!data?.targetRegion && data.targetRegion === wanted?.destinationRegion;
    const replay = this._runningReplay;
    const replayed = replay !== null;
    const stood = this._hold?.still === true; // moved out from under a recording that Pause holds: it has not played on
    this._dropHold();
    this._runningReplay = null;
    this._manualActionEntered = false;
    this._manualRegionName = null;
    this._boundReplayCheckedIndex = -1;
    // Whichever the exit, a Record capture is saved (⚖ the maintainer 2026-12-25, 26868368).
    const exitName = data?.exitName ?? (toWanted ? this._queuedDepartureExit() : null);
    const played = this._recordingBlock && visitAt(this.queueBlocks(), this.currentActionIndex);
    const recorded = this._endRecording(data, exitName);
    const empty = recorded && played && !this._keepCursorIn(played);
    if (replay?.saved && !stood && this._leavesAsRecorded(replay.saved, manualRegion, data, exitName)) this._takeNumbersOf(replay);
    this._beginVisit();
    // The block is done when it led to the wanted region, by whichever door, or did what its recording does.
    if (manualRegion && (toWanted || recorded || replayed) && !empty) this._completeManualRegionSegment({ byQueuedMove: toWanted });
    if (toWanted) {
      this._noteDoor(move, this._indexAfter(this.currentActionIndex));
      this._goOnAfter(this.currentActionIndex, data.targetRegion);
    } else if (empty) this._leaveByAnotherWay(move, { reason: 'manualWrongRegion', after: played.actions[0].index - 1, planned: false });
    else this._leaveByAnotherWay(move, { reason: replayed ? 'recordingLeft' : 'manualWrongRegion' });
  }

  /**
   * The block being recorded, if one is, was left by the move `data`, through `exitName`. Before the cursor moves: the
   * block's interior is rewritten while the queued moves around it stand.
   * @returns {boolean} whether a recording was saved
   */
  _endRecording(data, exitName) {
    const block = this._recordingBlock;
    this._recordingBlock = null;
    if (!block || this._dropRecordingLeftByPanel(block, data)) return false;
    return this._finalizeRecordBlock(block.region, block.instance, exitName, { sourceRegion: data?.sourceRegion });
  }

  /**
   * Mana-zero during manual mode → standard loop reset.
   *
   * This is a depletion reset LOOPS OWNS: the spend that emptied the pool was
   * `_chargeLiveAction`'s, on a block loops parked. So `autoRestartQueue`
   * governs it, the same way it governs the frame OOM check and the drain
   * tick's — see loop-recording.md, "`autoRestartQueue` governs the resets
   * loops OWNS". Until 2026-07-25 this row honoured the flag in NEITHER
   * direction: `_resetLoop` deliberately leaves pause state alone, so the
   * park's own `stopProcessing()` survived and the queue sat stopped with the
   * cursor at 0 — even for a player who had ticked the box.
   *
   * ON-direction only, deliberately (user 2026-07-25). Flag off keeps today's
   * behaviour exactly: the queue stops, as it always has. Making that an
   * explicit pause to match `_maybeResetForOOM` would change what every
   * default-config player sees after a mana-out in hand-play, and buys
   * nothing they can act on — stopped and paused both mean "press Start".
   *
   * Step mode is excluded for the same reason `_maybeResetForOOM` excludes it:
   * the reset IS the step's terminal event. A user pause is excluded by
   * `_beginProcessing`, which bails on `isPaused`.
   */
  _handleManualWake_mana() {
    if (!this._manualActionEntered) return;
    if (!this.currentAction && !this._offQueue) return;
    if (!this._manualRegionName && this.currentAction?.type !== 'manual') return;
    const gs = this._gs();
    if (typeof gs?.getCurrentMana !== 'function') return;
    if (gs.getCurrentMana() > 0) return;
    // The no-depletion-reset debug flag suppresses this reset exactly
    // like the generic timer's _maybeResetForOOM — mana runs negative
    // (manaDebt) instead.
    if (gs.noManaDepletionReset || this._startingNewLoop) return;
    const paused = this.isPaused; // by the player: the mana did not stop it
    this._resetLoop();
    if (this.autoRestartQueue && !this._stepMode) {
      if (this._standAtLoopBegin()) this.resumeProcessing({ goesOn: true });
    } else if (!paused) this._tellManaRanOut();
  }

  /**
   * Advance the current action's progress by one frame's worth, deduct
   * mana proportionally, and award XP. Side effects:
   *   - actionQueueManager progress map
   *   - gs.deductMana (handles noManaDepletionReset / manaDebt internally)
   *   - gs.addRegionXP + gameState:xpChanged event for fine-grained UI updates
   *
   * Zero-cost actions, the global instantMode debug flag, and a per-block
   * Instant toggle (M3) all complete an AFFORDABLE action in a single frame.
   * No path spends more than the pool holds (LOOPS-I1): an unaffordable
   * action drains it and stays incomplete, so Instant ends where normal
   * speed does, only sooner. Every speed charges the price the action had
   * when it started (_startedActionPrice, LOOPS-I2).
   */
  _advanceActionProgress(deltaTime) {
    const currentProgress =
      this.actionQueueManager.getProgress(this.currentAction.pathIndex) || 0;
    const actionCost = this._startedActionPrice(this.currentAction, currentProgress);

    let progressIncrement;
    if (actionCost === 0 || this.instantMode || this._currentBlockIsInstant()) {
      progressIncrement = 100 - currentProgress;
    } else {
      // Slow down the action for better visibility — 20 instead of 100.
      // Capped at what is left of the action (AN-MYST-6): the frame that
      // completes it charges only the rest of its start price, as Instant does
      // (LOOPS-I1/I2). Uncapped, that frame charged its whole length: at the
      // Playback Bot's gameSpeed 100 a frame is ~1.67 s of game time, so an
      // action could be charged up to 0.33 mana over its price.
      progressIncrement = Math.min(
        (deltaTime / 1000) * (20 / actionCost),
        100 - currentProgress
      );
    }

    // ⚖ LOOPS-I1 (2026-11-21): a frame spends AT MOST what the pool holds.
    // An action whose remaining cost exceeds the pool drains it, banks the
    // drained mana as XP, does NOT complete, and the OOM reset follows. One
    // rule for every path: Instant and a per-block Instant used to complete
    // any action in one frame whatever the mana (deductMana clamps to 0 and
    // completion runs before the OOM check), and a normal-speed frame could
    // do the same on its last frame. With the debt flag on the pool runs
    // negative instead, so nothing is capped.
    const gs = this._gs();
    let drainsPool = false;
    if (gs && actionCost > 0 && !gs.noManaDepletionReset) {
      const affordable = (Math.max(0, gs.currentMana) / actionCost) * 100;
      // The tolerance keeps an action that costs EXACTLY the pool (up to
      // float noise) affordable: it completes, then the OOM reset fires.
      if (progressIncrement - affordable > PROGRESS_EPSILON) {
        progressIncrement = affordable;
        drainsPool = true;
      }
    }

    const newProgress = currentProgress + progressIncrement;
    this.actionQueueManager.setProgress(
      this.currentAction.pathIndex,
      newProgress
    );
    this.currentAction.progress = newProgress;

    // A capped frame spends the pool EXACTLY: recomputing it as
    // (mana / cost × 100) / 100 × cost leaves a ~1e-14 residue about one
    // time in ten, and a pool above 0 never fires the OOM reset — the queue
    // would drain slivers forever.
    const manaCost = drainsPool
      ? Math.max(0, gs.currentMana)
      : (progressIncrement / 100) * actionCost;
    if (gs) {
      gs.deductMana(manaCost);
      if (manaCost > 0) this._passManaSpent += manaCost;
    }

    if (this.currentAction.sourceRegion) {
      const xpGain = manaCost; // XP = mana spent, 1:1
      this.addRegionXP(this.currentAction.sourceRegion, xpGain);
      const xpData = this.getRegionXP(this.currentAction.sourceRegion);
      this.eventBus.publish('gameState:xpChanged', {
        regionName: this.currentAction.sourceRegion,
        xpData,
      });
    }
  }

  /**
   * The price of `action` for this frame: the price it had when it STARTED.
   *
   * ⚖ Ruling A (the maintainer, 2026-11-21, LOOPS-I2): an action is priced ONCE, at
   * the region level it has when it starts, at every speed. Normal speed
   * used to re-price every frame, so the XP an action banked could level the
   * region up and make the rest of it cheaper. Live play, Record, Instant and
   * the Loop Stats predictions all charge an action once at its start price
   * (blockModes.test.js "ONE ECONOMY"), so normal speed was the odd one out.
   *
   * The price is taken whenever the action's progress is 0 (a new action, or
   * one a reset or a cancel sent back to 0), so a fresh start re-prices and
   * nothing has to remember to clear it. An action found mid-way with no
   * price stored (progress restored from a save) is priced now.
   */
  _startedActionPrice(action, progress) {
    const known = progress > 0 ? this.actionQueueManager.getStartedPrice(action.pathIndex) : undefined;
    if (known !== undefined) return known;
    const price = this._calculateActionCost(action);
    this.actionQueueManager.setStartedPrice(action.pathIndex, price);
    return price;
  }

  /**
   * If the current action's progress hit 100, complete it.
   * _completeCurrentAction may transition to _queueCompleted (queue ran
   * to the end) or, in step mode, call _pauseAfterStep to stop processing
   * after this single action.
   */
  _maybeCompleteCurrentAction() {
    if (this.currentAction.progress >= 100) {
      this._completeCurrentAction();
    }
  }

  /**
   * Out-of-mana reset. Runs when mana ≤ 0 unless noManaDepletionReset
   * is set. The reset refills mana, resets progress, and snaps the queue
   * back to index 0.
   *
   * Pause vs continue:
   *   - autoRestart off → pause
   *   - step mode → pause (the reset is the step's terminal event)
   *   - already paused this frame (step-mode completion ran first) →
   *     pause; otherwise we'd RAF into a paused state forever
   *   - otherwise → continue (RAF the next frame)
   *
   * @returns {boolean} true if a reset fired (caller should bail —
   *   the frame is done either way).
   */
  _maybeResetForOOM() {
    const gs = this._gs();
    if (!gs) return false;
    if (gs.currentMana > 0 || gs.noManaDepletionReset) return false;

    this._resetLoop();

    const shouldPause =
      !this.autoRestartQueue || this._stepMode || !this.isProcessing;
    if (shouldPause) {
      this._stepMode = false;
      this.isPaused = true;
      this.stopProcessing();
      this.eventBus.publish('loopState:pauseStateChanged', {
        isPaused: true,
        processingState: this.getProcessingState(),
      });
      this._tellManaRanOut();
    } else if (this._standAtLoopBegin()) {
      this._animationFrameId = requestAnimationFrame(
        this._processFrame.bind(this)
      );
    }
    return true;
  }

  /**
   * Publish the per-frame UI update event.
   */
  _publishProgressUpdate() {
    const gs = this._gs();
    const eventData = {
      mana: {
        current: gs ? gs.currentMana : 100,
        max: gs ? gs.maxMana : 100,
      },
    };
    if (this.currentAction) {
      eventData.action = this.currentAction;
    }
    this.eventBus.publish('loopState:progressUpdated', eventData);
  }

  /**
   * Complete the current action.
   * `alreadyTold`: the state manager has the check, so it is not sent again (it would be rejected as already checked, and
   * that announced). `passedOver`: nothing was done either, so nothing is announced, and a Step goes on.
   */
  _completeCurrentAction({ passedOver = false, alreadyTold = passedOver } = {}) {
    const wasFree = this._gs()?.manaSpends === this._spendsBefore; // whoever takes the mana, Loops or the game itself
    const known = discoveryStateSingleton.countDiscovered();

    // Apply action effects
    if (!alreadyTold) this._applyActionEffects(this.currentAction);
    const didNothing = !alreadyTold && wasFree && discoveryStateSingleton.countDiscovered() === known;
    this._spendsBefore = this._gs()?.manaSpends;

    // Mark as completed in our tracking
    this.actionQueueManager.markCompleted(this.currentAction.pathIndex);
    this.actionQueueManager.setProgress(this.currentAction.pathIndex, 100);
    this.currentAction.completed = true;
    this.currentAction.progress = 100; // Ensure it shows 100% complete

    // Notify completion
    if (!passedOver) this.eventBus.publish('loopState:actionCompleted', {
      action: this.currentAction,
    });

    // Check if this is an explore action that just completed
    if (this.currentAction.type === 'customAction' && this.currentAction.actionName === 'explore') {
      // Get the region from the action
      const regionName = this.currentAction.sourceRegion;

      // As `disableRepeatForExploredRegions` does for a room: with Auto-remove completed on, Repeat ends with a level that hides nothing more
      if (this.autoRemoveCompleted && this._levelExploreIsDone(this.currentAction)) this.setRepeatExplore(regionName, false);
      // Free, so no XP, and nothing found: the next one would do no more, and Repeat would go on without end (⚖ the maintainer 2026-12-31,
      // 31b752aa). One that costs mana goes on, also with everything found: it trades mana for XP (3b39fb84).
      if (didNothing) this.setRepeatExplore(regionName, false);

      // Get the repeat state from THIS instance's map
      const shouldRepeat = this.getRepeatExplore(regionName); // Use internal method

      // Get current queue to check for more explore actions
      const queue = this.getActionQueue();

      // Check if there are already more explore actions for this region in the queue
      const hasMoreExploreActions = queue.some(
        (action, index) =>
          index > this.currentActionIndex &&
          action.type === 'customAction' &&
          action.actionName === 'explore' &&
          this.blockNameOf(action.sourceRegion) === this.blockNameOf(regionName)
      );

      // Only add a new explore action if shouldRepeat is true AND there are no more explore actions for this region
      if (shouldRepeat && !hasMoreExploreActions) {
        //log('info',
        //  `Repeating explore action for ${regionName} (repeat state is true, no other explore actions pending)`
        //);

        // Into this block, before its way out (⚖ the maintainer 2026-12-28, 9b317dbc). Its exit is not under way: this Explore was.
        const block = this._blockForCurrentAction();
        if (block && this._addToBlock(block.region, block.instance, { action: 'explore', part: regionName, params: { repeat: true } })) {
          this.eventBus.publish('loopState:exploreActionRepeated', {
            regionName: regionName,
          });
        }
      }
    }

    // Move to the next action that fits, or wrap around to beginning
    let done = this.currentActionIndex;
    let next = this._indexAfter(done);

    // Get updated queue
    let queue = this.getActionQueue();
    this.currentActionIndex = next ?? done;
    
    // Loop to find the next valid, runnable action, skipping checked locations
    while (next !== null && this.currentActionIndex < queue.length) {
      const nextAction = queue[this.currentActionIndex];

      // Check if it's a locationCheck action for an already checked location
      if (nextAction.type === 'locationCheck') {
        const snapshot = this.stateManager.getLatestStateSnapshot();
        const isChecked = snapshot?.checkedLocations?.includes(nextAction.locationName);
        if (isChecked) {
          //log('info',
          //  `Skipping already checked location: ${nextAction.locationName}.`
          //);
          // Mark as completed since it's already checked
          this.actionQueueManager.markCompleted(nextAction.pathIndex);
          this.actionQueueManager.setProgress(nextAction.pathIndex, 100);

          // Skip to next action
          done = this.currentActionIndex;
          next = this._indexAfter(done);
          this.currentActionIndex = next ?? done;

          // Continue the loop to check the next action at the current index
        } else {
          // Location not checked, this is a valid action
          break;
        }
      } else {
        // Found a valid action to process (not a checkLocation)
        break;
      }
    }

    // Entries are left, and none of them fits here: with Auto-restart the queue ends here all the same, else the player goes on by hand
    if (next === null) {
      if (!this.autoRestartQueue) {
        this._goOffQueue(this.gameState?.getCurrentRegion?.() ?? null, { after: done, reason: 'noEntryLeft' });
        return;
      }
      this.currentActionIndex = queue.length;
    }

    // If we reached the end of the queue
    if (this.currentActionIndex >= queue.length) {
      if (!this._endQueue()) return;
      queue = this.getActionQueue(); // auto-remove may have taken finished actions out
    }

    // Start processing next action if there's one available
    if (this.currentActionIndex < queue.length) {
      this.currentAction = queue[this.currentActionIndex];
      // Initialize progress for new action if not tracked yet
      if (!this.actionQueueManager.getProgress(this.currentAction.pathIndex)) {
        this.actionQueueManager.setProgress(this.currentAction.pathIndex, 0);
      }
      this.currentAction.progress = this.actionQueueManager.getProgress(this.currentAction.pathIndex);
      this.eventBus.publish('loopState:newActionStarted', {
        action: this.currentAction,
      });
    }

    // Step mode: stop after this single action. Done at the very end
    // so currentActionIndex has already advanced — a follow-up Step
    // (or Resume) picks up from the next action.
    if (this._stepMode && !passedOver) {
      this._pauseAfterStep();
    }
  }

  /**
   * The queue has come to its end, whatever stands behind it that does not fit (⚖ the maintainer 2027-01-01, 75c05ccd). With Auto-restart
   * a new loop begins (⚖ the maintainer 2026-12-21, 6dbfdb3c), else the queue is completed.
   * @returns {boolean} whether a new loop begins, the queue standing at its first entry; the caller runs it
   */
  _endQueue() {
    // A pass that spent NO mana must not wrap, even with auto-restart on.
    // Zero-cost actions (and Instant blocks) complete in a single frame,
    // so an all-free path re-runs the whole queue every animation frame:
    // nothing is ever spent, so `_maybeResetForOOM` — the only thing that
    // normally ends an auto-restarting run — can never fire, and the
    // per-completion re-render storm starves the panel of clicks, so the
    // user cannot even edit the path out of it. Park on the ordinary
    // queueCompleted path instead: "Restart" re-runs it deliberately.
    //
    // Measured, not summed from the queue: costs are dynamic (region XP
    // effects, live-play drains, delegated walks), so the only honest
    // question is what this pass actually burned — by loops' spends or
    // by a substrate drawing on the pool itself (see _passWasFree).
    // Asked BEFORE the new loop, which fills the mana.
    const freePass = this._passWasFree();
    if (this.autoRestartQueue && !freePass) {
      this._resetLoop();
      return this._standAtLoopBegin();
    }
    if (freePass && this.autoRestartQueue) {
      log('warn',
        '[LoopState] Auto-restart declined: the queue completed a full '
        + 'pass without spending any mana. Parking instead of restarting '
        + 'at frame rate.');
    }
    // Queue completed — transition to completed state
    this.currentActionIndex = this.getActionQueue().length;
    this.currentAction = null;
    this.isProcessing = false;
    this.isPaused = false;
    this._queueCompleted = true;
    this._queueCompletedReason =
      freePass && this.autoRestartQueue ? 'zeroCostPass' : 'queueEnd';
    // Step mode is irrelevant once the queue ends; the completed
    // state already meets "stop after one action".
    this._stepMode = false;
    this.eventBus.publish('loopState:queueCompleted', {
      reason: this._queueCompletedReason,
    });
    this.eventBus.publish('loopState:pauseStateChanged', {
      isPaused: this.isPaused,
      processingState: this.getProcessingState(),
    });
    return false;
  }

  /**
   * Behind a new loop that runs on: the queue stands at the loop's first entry, which need not be the queue's: one that does not fit can
   * stand in front of it. Without any the player goes on by hand.
   * @returns {boolean} whether there is one
   */
  _standAtLoopBegin() {
    const queue = this.getActionQueue(), first = this._firstIndex();
    if (first === null && queue.length > 0) this._goOffQueue(this.gameState?.getCurrentRegion?.() ?? null, { after: -1, reason: 'noEntryLeft' });
    if (first === null) return false;
    this.currentActionIndex = first;
    this.currentAction = queue[first];
    return true;
  }

  /**
   * Whether the current action's region can be handled by the DELEGATION
   * solver — one that wants to walk the action tile-by-tile instead of
   * running the queue's flat tick-progress-to-100 model.
   *
   * This is a pure CAPABILITY predicate. Whether delegation actually fires
   * is a question of block MODE, and since M6 exactly one mode answers yes:
   * the Bot branch of _processFrame's dispatch is the only caller that
   * initiates. (Before M6 this predicate carried a "not Manual" exclusion
   * and doubled as the trigger from a pre-dispatch tick — which is how
   * Record and Playback blocks on delegation-capable regions got delegated
   * out from under their own mode.)
   */
  _shouldDelegateCurrentAction() {
    const region = this.currentAction?.sourceRegion;
    if (!region) return false;
    return this.regionSolver(region) === 'delegation';
  }

  /**
   * Substrate-completion handler — called from the loops:substrate-
   * ActionCompleted subscription. Advances the queue when the
   * substrate finished cleanly; stops processing when the substrate
   * was interrupted (typically by an out-of-mana reset that already
   * cleared the path). With a `reason` the substrate REFUSED the walk: the
   * queue stops by name, and whoever drives it is told as of any Bot block
   * that failed (`retry: false`: trying again cannot help). `noWay` without a reason: the queue stops as at any walk that
   * failed, and whoever drives it is told that there was no way.
   */
  _handleSubstrateActionCompleted(data) {
    if (!this._delegatedAction) return;
    const completed = data?.completed === true;
    const action = this._delegatedAction;
    this._delegatedAction = null;
    if (this._hold) { // the step under way when Pause was pressed was its last, or the walk has ended while it was held
      this._hold = null;
      this._publishPauseState();
    }

    if (!completed && typeof data?.reason === 'string' && data.reason) {
      this._refuseAtSubstrate(data.reason);
      this.eventBus?.publish?.('loopState:botWalkFailed', {
        region: action.sourceRegion ?? null,
        action,
        reason: data.reason,
        ...(data.retry === false ? { retry: false } : {}),
        ...(data.noWay ? { noWay: data.noWay } : {}),
      });
      return;
    }
    if (!completed) {
      // Reset interrupted the walk. The substrate's _fireLoopReset
      // already cleared the path via gameState.triggerLoopReset; the
      // queue is empty. Stop processing.
      this.stopProcessing();
      // Step mode: reset counts as the step. Land in paused so the
      // user can resume from the (now-cleared) queue position.
      if (this._stepMode) this._pauseAfterStep();
      // Not for a walk that was ended rather than failed (the maze's room loaded again: "Edit in Maze Lab", a new world).
      // Nor for one that spent the last mana: its new loop follows, and the line comes after it (`announceForeignNewLoop`).
      if (data?.manaOut === true) {
        this._stoppedByManaOut = true;
        queueMicrotask(() => { this._stoppedByManaOut = false; }); // that loop begins in the same turn: a later one is not its
      }
      else if (data?.ended !== true) this._tellBotStopped(action);
      if (data?.noWay) this.eventBus?.publish?.('loopState:botWalkFailed', { region: action.sourceRegion ?? null, action, noWay: data.noWay });
      return;
    }

    // Mark progress 100 and run the normal completion flow. This
    // dispatches loop:moveCompleted / loop:exploreCompleted /
    // user:locationCheck-with-fromLoop:true, advances currentActionIndex
    // (skipping already-checked locations), and either continues the
    // queue or transitions to the queue-completed state.
    if (this.currentAction && this.actionQueueManager) {
      const idx = this.currentAction.pathIndex;
      this.actionQueueManager.setProgress(idx, 100);
      this.currentAction.progress = 100;
    }
    // Phase 6g: signal _applyActionEffects that this regionMove
    // completion came from the substrate (which already dispatched
    // user:regionMove from its onExitCross handler). The non-delegated
    // path needs to dispatch user:regionMove itself to advance the
    // player; the delegated path must not, or we'd double-dispatch.
    this._completedViaDelegation = true;
    try {
      this._completeCurrentAction();
    } finally {
      this._completedViaDelegation = false;
    }

    // Resume animation frame to either tick the next action or hit
    // the queue-completed transition cleanly.
    if (this.isProcessing && !this.isPaused) {
      this._lastFrameTime = null;
      if (this._animationFrameId) {
        cancelAnimationFrame(this._animationFrameId);
      }
      this._animationFrameId = requestAnimationFrame(
        this._processFrame.bind(this),
      );
    }
  }

  /**
   * Ask the action's region's substrate whether this entry may START
   * (`loopSupport.actionGate(action) → {ok, reason, code?}`). Null when it may
   * (no substrate, no gate, or `ok` not false); else the refusal. A gate that
   * throws refuses, naming the throw: a broken gate must not wave an entry
   * through.
   * @returns {null | {reason: string, code: string|null, substrate: string}}
   */
  /**
   * The QUEUE-TIME half of a substrate's strict verb list (AN-1b): gameState's
   * custom-action guard, installed by the loops module. Null unless the
   * region's substrate declares `loopSupport.strictQueueActions` and its
   * `queueActions` does not hold `actionName` (strictQueueActions.js).
   */
  customActionRefusal(actionName, regionName) {
    const substrate = this._lookupSubstrateId(regionName);
    if (!substrate) return null;
    let entry = null;
    try { entry = substrateRegistry.get(substrate) ?? null; } catch { entry = null; }
    return strictQueueRefusal(entry?.loopSupport ?? null, actionName, { substrateLabel: entry?.label ?? substrate, region: regionName });
  }

  /**
   * Does the action `kind` of `regionName` need no move from the loop start? Its substrate says so
   * (`loopSupport.samePlace(a, b)`: the two are subregions of one place), so a queue may begin with it. Only for the
   * substrate's own queue actions: a move, a check or a manual entry begins at the loop start as ever.
   */
  actsFromLoopStart(kind, regionName) {
    const start = this._resolveLoopStartRegion();
    const substrate = this._lookupSubstrateId(regionName);
    if (!start || !substrate || this._lookupSubstrateId(start) !== substrate) return false;
    const support = substrateRegistry.get(substrate)?.loopSupport;
    // A move is asked as 'move' and listed as 'regionMove', so it is never among them (pinned in levelBlocks.test.js).
    return support?.queueActions?.includes(kind) === true && support.samePlace?.(start, regionName) === true;
  }

  _startGateRefusal(action) {
    if (!action?.sourceRegion) return null;
    const substrate = this._lookupSubstrateId(action.sourceRegion);
    if (!substrate) return null;
    let gate = null;
    try {
      gate = substrateRegistry.get(substrate)?.loopSupport?.actionGate ?? null;
    } catch { gate = null; }
    if (typeof gate !== 'function') return null;
    let verdict;
    try {
      verdict = gate(action);
    } catch (e) {
      verdict = { ok: false, reason: `the gate threw: ${e?.message ?? e}`, code: 'gate-threw' };
    }
    if (!verdict || verdict.ok !== false) return null;
    return { reason: String(verdict.reason ?? 'refused'), code: verdict.code ?? null, substrate };
  }

  /** How a refusal names an entry: the queue row's own words. */
  _describeQueueEntry(entry) {
    const action = this.toldEntry(entry);
    switch (action?.type) {
      case 'customAction': return customActionLabel(action);
      case 'regionMove': return `Move to ${this.exitLabelOf(entry) ?? action.destinationRegion}`;
      case 'locationCheck': return `Check ${action.locationName}`;
      default: return String(action?.type ?? 'action');
    }
  }

  /**
   * Stop the queue on a start-gate refusal: record it (`lastActionRefusal`),
   * stop processing, and publish `loops:actionRefused` so the panel says
   * which action and why. The entry stays where it is.
   */
  _refuseCurrentAction(refusal) {
    const action = this.currentAction;
    this.lastActionRefusal = {
      index: this.currentActionIndex,
      pathIndex: action?.pathIndex ?? null,
      actionType: action?.type ?? null,
      actionName: action?.actionName ?? null,
      region: action?.sourceRegion ?? null,
      label: this._describeQueueEntry(action),
      reason: refusal.reason,
      code: refusal.code,
      substrate: refusal.substrate,
    };
    log('warn', `[LoopState] ${this.lastActionRefusal.label} in ${this.lastActionRefusal.region} refused: ${refusal.reason} — the queue stops here.`);
    this.stopProcessing();
    this.eventBus?.publish?.('loops:actionRefused', { ...this.lastActionRefusal });
  }

  /**
   * Apply the effects of completing an action
   * @param {Object} action - The completed action
   */
  _applyActionEffects(action) {
    if (!this.dispatcher) {
      log(
        'warn',
        '[LoopState] Cannot apply action effects: dispatcher dependency missing.'
      );
      return;
    }

    switch (action.type) {
      case 'customAction': {
        // The named-action table says where a completion goes. `explore`
        // (and any unknown name, the old behaviour) publishes
        // loop:exploreCompleted through the dispatcher for discovery; fromLoop
        // marks it as queue execution: loops itself receives this event
        // first (M3b explore gate/observation receiver, initialTarget
        // 'bottom' → highest load priority first) and must pass its own
        // dispatches through without gating or re-charging them.
        // `act` (ActionNodes) publishes loop:actionCompleted on the event bus
        // SYNCHRONOUSLY, so the substrate's runtime has applied the results
        // before the next entry's start gate asks about them.
        const row = customActionRowOf(action);
        if (row?.completionChannel === 'eventBus') {
          this.eventBus?.publish?.(row.completionEvent, {
            actionName: action.actionName,
            regionName: action.sourceRegion,
            params: action.params ?? {},
            fromLoop: true,
          });
          break;
        }
        this.dispatcher.publish('loop:exploreCompleted', {
          regionName: action.sourceRegion,
          regions: this._exploredParts(action),
          fromLoop: true,
        });
        break;
      }
      case 'locationCheck':
        // Propagate user:locationCheck through the normal dispatcher chain
        // (discovery → gameState → stateManager), the same way it flows
        // when loop mode is inactive. The fromLoop flag tells gameState
        // to skip adding a duplicate path entry since the loop already
        // added it when the queue was built.
        this.dispatcher.publishToNextModule('loops', 'user:locationCheck', {
          locationName: action.locationName,
          regionName: action.sourceRegion,
          fromLoop: true,
        }, { direction: 'up' });
        break;
      case 'regionMove':
        // Publish event for discovery module via dispatcher
        this.dispatcher.publish('loop:moveCompleted', {
          sourceRegion: action.sourceRegion,
          destinationRegion: action.destinationRegion,
          exitName: action.exitUsed,
        });
        // Phase 6g: when this regionMove was NOT delegated to a
        // substrate (e.g. Menu's synthetic-wrapper hop, the
        // text-adventure substrate, or any region without manaEnabled),
        // the queue is responsible for actually advancing the player.
        // Use dispatcher.publish (initialTarget: 'bottom') so the chain
        // visits procgenPlayer first (it sits at a higher load
        // priority than loops, so publishToNextModule with
        // direction:'up' would miss it) — procgenPlayer.handleRegionMove
        // is what publishes the destination's substrate <kind>:loadRegion
        // event. Without that, the substrate panel never adopts the new
        // region. fromLoop:true tells gameState to skip a duplicate path
        // entry (the queue already enqueued the original).
        //
        // For delegated completions, the substrate panel's onExitCross
        // already dispatched user:regionMove with fromLoop:true — skip
        // here to avoid double-dispatch.
        if (!this._completedViaDelegation) {
          this.dispatcher.publish('user:regionMove', {
            sourceRegion: action.sourceRegion,
            targetRegion: action.destinationRegion,
            exitName: action.exitUsed,
            fromLoop: true,
          }, { initialTarget: 'bottom' });
        }
        break;
    }
  }

  /**
   * The pre-XP base cost of one action in a SUMMARY substrate's region
   * (M5). Time is the default economy: a second of live play costs the
   * region's drain rate, and everything else is FREE unless the loop_costs
   * data names a cost for it explicitly.
   *
   * @param {Object} action - {type, sourceRegion, locationName?}
   * @returns {number} base mana cost (0 when the data states none)
   */
  _summaryBaseCost(action) {
    const cdm = this.costDataManager;
    const region = action.sourceRegion;
    switch (action.type) {
      case 'timeDrain':
        return cdm?.getTimeDrainPerSecond?.(region) ?? DEFAULT_TIME_DRAIN_PER_SECOND;
      case 'regionMove':
        return cdm?.getExplicitRegionCost?.(region) ?? 0;
      case 'locationCheck':
        return cdm?.getExplicitLocationCost?.(action.locationName) ?? 0;
      case 'customAction': {
        // Explore is 2× the move cost where one exists (matching the
        // generic model); neither runner nor bounce declares the action.
        const move = cdm?.getExplicitRegionCost?.(region);
        return typeof move === 'number' ? move * DEFAULT_EXPLORE_MULTIPLIER : 0;
      }
      default:
        return 0;
    }
  }

  /** The substrate's `loopSupport.stepPrices` while the steps in `region`'s room cost mana, else null. */
  _stepPricesOf(region) {
    const hook = this._loopSupportFor(region)?.stepPrices;
    return hook?.charges(this._getWarehouse()?.get?.(this._aPartOf(region))?.world) ? hook : null;
  }

  /** The queue's entries that will be played, as `WalkPrices` takes them. */
  _walkRows() {
    const queue = this.getActionQueue(), unfit = this.unfitEntries(), { indexToBlock } = this.queueBlocks();
    const playing = this.isProcessing || this._manualActionEntered;
    return (this.actionQueueManager?.getEntries() ?? []).flatMap(({ entry }, i) => {
      if (unfit.has(i)) return [];
      const { region, instance } = indexToBlock.get(i);
      return [{ entry, begun: queue[i].completed || queue[i].progress > 0 || (playing && i === this.currentActionIndex),
        recorded: this.getBlockMode(region, instance) === 'playback', door: this._doors.get(blockKeyOf(region, instance)) }];
    });
  }

  /**
   * What the queue's entries cost where they are paid by the step, as their walks will be made: `(action) => {base, cost} | null`, for
   * showing; `base` without XP. Null: `_calculateActionCost` is the price to show. Asked once for many entries. `walkPrices.js`.
   */
  walkPrices() {
    const priceOf = this._walkPrices.ofQueue(), path = this.gameState?.getPath?.() ?? [];
    return (action) => priceOf(path[action?.pathIndex] ?? action);
  }

  /**
   * Is this an Explore in a room that is paid by the step? How far it walks nobody knows beforehand, so no price is shown for it
   * (⚖ the maintainer 2026-12-27, 0b3baa54).
   */
  hasNoPrice(action) {
    return action?.type === 'customAction' && action.actionName === 'explore' && this._stepPricesOf(action.sourceRegion) !== null;
  }

  /** What an entry of the queue costs, to show: `walkPrices`, else `_calculateActionCost`, which is what Loops itself charges. */
  shownActionCost(action) { return this.walkPrices()(action)?.cost ?? this._calculateActionCost(action); }

  /** What a path that is not in the queue would cost as a whole, an Explore at `_calculateActionCost`; or null until its walks are planned (`whenPathPlanned`). */
  costOfPath(path) {
    const priceOf = this._walkPrices.ofPath(path);
    return priceOf && path.reduce((sum, entry) => sum + (Number(priceOf(entry)?.cost ?? this._calculateActionCost(entry)) || 0), 0);
  }

  /** The saved queue that a visit's Playback plays (`savedQueuesOf`), or null. */
  _playedIn(visit) {
    return this.getBlockMode(visit.name, visit.instance) === 'playback' && this.isFineGrainedRegion(visit.name)
      ? this.savedQueuesOf(visit.name, visit.instance, visit).played : null;
  }

  /**
   * What the recordings in the queue did to the mana, for the sums that are shown (⚖ the maintainer 2026-12-27, 8ce0e1c5):
   * `(action) => {net} | null`, the same object for every action of one visit. Null: no recording plays there, or it was not measured.
   */
  recordedVisits() {
    const byAction = new Map(), queue = this.getActionQueue();
    for (const visit of this.taggedBlocks()) {
      const mana = measuredMana(this._playedIn(visit));
      if (!mana) continue;
      const recorded = { net: mana.net };
      for (const { index } of visit.actions) byAction.set(queue[index].pathIndex, recorded);
    }
    return (action) => byAction.get(action?.pathIndex) ?? null;
  }

  /** The queue's blocks with their game and the saved queue each one plays, or null: `{visit, game, played}`. */
  playedRooms() {
    return this.taggedBlocks().map((visit) => ({ visit, game: this._lookupSubstrateId(visit.name) ?? null, played: this._playedIn(visit) }));
  }

  /**
   * What the player is expected to have where a block begins, as `shortOf` takes it. `analysis`: of the queue's entries that fit.
   * `visit`: one of `taggedBlocks`; `rooms`: `playedRooms`, for a caller that asks for many.
   */
  expectedAtBlock(visit, analysis, rooms = this.playedRooms()) {
    const from = visit.actions[0]?.index ?? Infinity, first = analysis.entries.find((e) => e.index >= from);
    const entered = new Set(analysis.entries.filter((e) => e.index < from).map((e) => e.index));
    const blocks = rooms.filter((room) => room.visit.actions.some((a) => entered.has(a.index)));
    return {
      mana: first ? first.manaBeforeAction : analysis.finalMana,
      less: first ? first.costLeftOut : analysis.costLeftOut,
      itemCount: itemsAt(blocks, this._keptItems),
      manaEnds: !this._gs()?.noManaDepletionReset,
    };
  }

  /** The plan as the player made it, as a text: the entries, and each block's mode and picked queue. */
  planText() {
    return JSON.stringify(this.taggedBlocks().map((v) => [v.key, this.getBlockMode(v.name, v.instance), this.blockPicks.get(v.key) ?? null,
      v.actions.map(({ pathEntry: e }) => [e.type, e.actionName, e.locationName, e.sourceRegion, e.exitUsed, e.destinationRegion])]));
  }

  /** Is a loop under way? Not while its numbers still come in (`walkPrices`). */
  isLoopRunning() { return (this.isProcessing || this._manualActionEntered) && !this._walkPrices.isPlanningQueue; }

  whenPathPlanned(path) { return this._walkPrices.whenPlanned(path); }

  /**
   * Calculate the mana cost of an action.
   * Uses per-region/per-location costs from costDataManager when available,
   * falling back to hardcoded defaults.
   * @param {Object} action - The action
   * @returns {number} - Mana cost
   */
  _calculateActionCost(action) {
    let baseCost;

    // M5: SUMMARY substrates (runner, bounce) are priced by TIME. Their
    // per-action costs apply only where the loop_costs data states one
    // EXPLICITLY (user ruling 2026-07-23) — the 50/100 fallbacks below,
    // and the sidecar-level defaults behind them, must never reach a
    // summary action, or every visit would be charged twice.
    // A COARSE region whose substrate declares a play clock (Seedling) is
    // ALSO time-drained (⚖ user 2026-10-12, "Drain play time too"): its
    // timeDrain is priced like a summary region's; its queue actions keep
    // their own prices below.
    if (action?.sourceRegion && (this._captureShapeForRegion(action.sourceRegion) === 'summary'
        || (action.type === 'timeDrain' && this._regionDrainsTime(action.sourceRegion)))) {
      baseCost = this._summaryBaseCost(action);
      return applyRegionXpCostEffect(
        baseCost,
        this.getRegionXP(action.sourceRegion).level,
        this.costDataManager?.getRegionXpEffect?.(action.sourceRegion),
      );
    }

    // ⚖ 2026-09-06, model (A) — **A `regionMove` OUT OF THE MENU IS FREE BY
    // RULE** (`leavesFree`: a start called "Menu", ⚖ the maintainer 2026-12-30). Tested before BOTH branches below because it holds in both: it
    // overrides what a loaded block says for the start region (the twelve
    // hand-written EMPTY blocks bill `defaultRegionCost` 50 for the Menu hop,
    // which is what this retires — with no preset change), and it overrides the
    // no-block fallback. Before the XP discount, which leaves 0 at 0.
    // ⛔ regionMove ONLY: an explore or a location check in a start region is
    // priced as ever, and the SUMMARY branch above never reaches here.
    if (this.isInnerMove(action)) {
      baseCost = 0;
    } else if (action?.type === 'regionMove' && this.leavesFree(action.sourceRegion)) {
      baseCost = START_REGION_MOVE_COST;
    } else if (this.costDataManager?.isLoaded()) {
      // Use per-region/per-location costs from cost data
      switch (action.type) {
        case 'regionMove':
          // Move cost = source region's moveCost
          baseCost = this.costDataManager.getRegionCost(action.sourceRegion);
          break;
        case 'locationCheck':
          // Location check cost = per-location cost
          baseCost = this.costDataManager.getLocationCost(action.locationName);
          break;
        case 'customAction':
          // The named-action table: explore = DEFAULT_EXPLORE_MULTIPLIER x
          // region's moveCost; act = the region's authored `actions.act`.
          baseCost = customActionBaseCost(action, this.costDataManager);
          break;
        case 'manual':
          // Manual entries park the queue and let the player drive directly.
          // No queue-side mana cost — the substrate's own actions
          // consume mana as they run.
          baseCost = 0;
          break;
        case 'timeDrain':
          // Only the summary branch above produces these; a stray one on
          // any other substrate is free, never the region default.
          baseCost = 0;
          break;
        default:
          baseCost = DEFAULT_REGION_COST;
      }
    } else {
      // No cost data loaded: the exported defaults, which are the same
      // numbers a generated block writes at its root (⚖ 2026-09-06 — one
      // exported constant, never a typed number).
      // ⚠ `customAction` is DEFAULT_REGION_COST here, NOT
      // DEFAULT_REGION_COST × DEFAULT_EXPLORE_MULTIPLIER: the no-data
      // fallback has always priced an explore at a plain region move, and
      // this rung moves the location default only. Named, not changed.
      switch (action.type) {
        case 'customAction':
          // A row that states its own cost (a wait) keeps it with no cost data.
          baseCost = customActionDefaultCost(action);
          break;
        case 'locationCheck':
          baseCost = DEFAULT_LOCATION_COST;
          break;
        case 'regionMove':
          baseCost = DEFAULT_REGION_COST;
          break;
        case 'manual':
        case 'timeDrain':
          baseCost = 0;
          break;
        default:
          baseCost = DEFAULT_REGION_COST;
      }
    }

    // Apply region XP reduction if applicable, gated by the per-region
    // xpEffect from the loop_costs sidecar (defaults to 'cost'). A custom
    // action whose row says `xpDiscount: false` (a wait) is never discounted.
    if (action.sourceRegion && customActionXpDiscounts(action)) {
      const xpData = this.getRegionXP(action.sourceRegion);
      const effect = this.costDataManager?.getRegionXpEffect?.(action.sourceRegion);
      return applyRegionXpCostEffect(baseCost, xpData.level, effect);
    }

    return baseCost;
  }

  /**
   * Reset progress for all actions in the queue
   * Also resets currentActionIndex so next startProcessing() starts fresh
   */
  _resetActionsProgress() {
    if (!this.actionQueueManager) return;
    // Clear all progress tracking
    this.actionQueueManager.resetProgress();
    this._movesNotTaken = new WeakSet();
    this._standsAtGoneEntry = false;
    // Reset current action index so startProcessing() starts from the beginning
    this.currentActionIndex = 0;
    this.currentAction = null;
    // The cursor is back at 0 — a fresh pass, so a fresh spend tally.
    this._beginPass();
  }

  /**
   * Start a new PASS over the queue: zero the spend tally and re-read the
   * mana high-water mark the free-pass guard compares against. Called from
   * every seam that snaps the cursor back to index 0.
   */
  _beginPass() {
    this._doors.clear();
    this._passManaSpent = 0;
    const gs = this._gs();
    this._spendsBefore = gs?.manaSpends;
    this._passStartMana = typeof gs?.currentMana === 'number' ? gs.currentMana : null;
  }

  /**
   * Did the pass that just ended consume any mana — by loops' own spends
   * (_advanceActionProgress / _spendMana) or by anyone else drawing on the
   * pool (a substrate with its own economy)? Only a pass that consumed
   * NOTHING by either measure may decline the auto-restart wrap.
   */
  _passWasFree() {
    if (this._passManaSpent > 0) return false;
    const gs = this._gs();
    if (
      typeof gs?.currentMana === 'number' &&
      typeof this._passStartMana === 'number' &&
      gs.currentMana < this._passStartMana
    ) {
      return false;
    }
    return true;
  }

  /**
   * The queue's part of a new loop that a GAME started (`gameState:loopReset` from `fireLoopResetTeleport`), before the
   * player is moved. What was under way is remembered for `announceForeignNewLoop`:
   *   - a Manual / Record / Playback park (it stopped the frame loop): the queue runs again from the first action. A
   *     replay bigger than one run goes on this way. An in-progress Record capture is discarded (M2 ruling).
   *   - a walk Loops waits for (a Bot block's): the frame loop, dormant under it, starts again. The move alone does not
   *     wake it when the player already stands at the start (no `gameState:regionChanged`).
   * Unconditional, whatever `autoRestartQueue` says: that flag governs the resets Loops OWNS (ruled 2026-07-25,
   * loop-recording.md); this reset has happened, and the queue must not fall behind the running game.
   *   - a walk that paid its own steps and spent the last mana has stopped the queue (`_stoppedByManaOut`): with
   *     `autoRestartQueue` on it runs again from the first action (⚖ the maintainer 2026-12-26, 6139b624).
   * A queue that was stopped otherwise, or paused, stays so.
   */
  _resetQueueForForeignLoop() {
    const runAgain = () => { if (this._standAtLoopBegin()) this.resumeProcessing({ goesOn: true }); };
    this._goOnAfterForeignLoop = this._manualActionEntered ? runAgain
      : (this._botExecutedAction || this._delegatedAction) ? () => { if (this._standAtLoopBegin()) this._resumeFrameLoopIfProcessing(); }
        : (this._stoppedByManaOut && this.autoRestartQueue) ? runAgain : null; // paused (a Step, the player): it stays
    this._stopBotExecutedAction();
    this._resetQueueState();
  }

  /**
   * The end of a new loop a game started, after its move to the start: the one `loopState:loopReset`, then go on. With
   * Loop mode off there is no loop to announce (a maze walk that ran out of mana): Loop Stats and the banner stay as they are.
   */
  announceForeignNewLoop({ moved = false } = {}) {
    if (this._gs()?.isLoopModeActive) this._publishLoopReset(moved);
    const goOn = this._goOnAfterForeignLoop;
    this._goOnAfterForeignLoop = null;
    goOn?.();
    const stopped = this._stoppedByManaOut;
    this._stoppedByManaOut = false;
    if (stopped && !this.isProcessing) this._tellManaRanOut();
  }

  /**
   * Full reset for when new rules/preset are loaded.
   * Unlike _resetLoop(), a new loop in the same world,
   * this clears all accumulated state (XP, explore states, etc.) that is preset-specific.
   */
  resetForNewRules() {
    // Stop any active processing
    this.stopProcessing();

    // Mana/XP are now reset by gameState.reset() (called via the same
    // stateManager:rulesLoaded handler chain). Just clear loop-specific state.
    this.repeatExploreStates.clear();
    this.manualRegionStates.clear();
    this.blockModeStates.clear();
    this.blockInstantStates.clear();
    this.blockPicks.clear();
    this._walkPrices.forget();
    this._dropHold();
    this._manualRegionName = null;
    this._manualActionEntered = false;
    this._delegatedAction = null;
    // Manual off the queue must not survive a WORLD change — and
    // it can be freshly set by the rules switch itself: gameState.reset()
    // fires regionChanged (→ Menu) into a still-parked wake, which reads
    // as a wrong-exit mismatch. gameState's rulesLoaded handler runs
    // before ours (lower load priority), so clearing here wins.
    this._offQueue = null;
    this._doors.clear();
    // Any in-progress Record capture belongs to the old world.
    this._discardActiveRecording();
    this.lastActionRefusal = null;

    // Reset action progress
    this._resetActionsProgress();

    // Reset to idle (not paused, not processing, not completed)
    this.isPaused = false;
    this._queueCompleted = false;

    // The load itself may have put its first move into the queue ("Skip the menu").
    this._numbersOfOldWorld = false;
    this._leftBehind = null;
    this._savesItself = false;
    this._queueOfLoad = this._queueText();

    // Notify about the reset.
    if (this.eventBus) {
      const gs = this._gs();
      this.eventBus.publish('loopState:loopReset', {
        mana: {
          current: gs ? gs.currentMana : 100,
          max: gs ? gs.maxMana : 100,
        },
        paused: true,
      });
    }
  }

  /**
   * A NEW LOOP, however Loops starts one (Restart, Clear Queue, "Rebuild", Hard Reset, a finished queue run again,
   * auto-restart at the queue's end, out of mana): `runNewLoop` holds the order. Does NOT modify the pause state, and
   * starts nothing: the caller decides whether the queue runs.
   */
  _resetLoop() {
    // Stop an in-flight bot walk — a bot still steering toward a stale target would fight the fresh loop.
    this._stopBotExecutedAction();
    runNewLoop({
      reset: () => {
        this._startingNewLoop = true;
        try {
          this._gs()?.triggerLoopReset();
        } finally {
          this._startingNewLoop = false;
        }
        this._resetQueueState();
        this._queueCompleted = false;
      },
      move: () => this._movePlayerToLoopStart({ always: true }),
      announce: (moved) => this._publishLoopReset(moved),
    });
  }

  /** The queue back at its first action, with nothing done, parked, awaited or being recorded. */
  _resetQueueState() {
    this._resetActionsProgress();
    this.currentAction = this.getActionQueue()[0] ?? null;
    this._dropHold();
    this._delegatedAction = null;
    // The per-region manual CHECKBOX states (manualRegionStates) deliberately survive: the queue resumes from the top
    // with the checkboxes intact.
    this._manualActionEntered = false;
    this._manualRegionName = null;
    this._offQueue = null;
    // A Record in progress at reset (mana-out mid-record) is discarded.
    this._discardActiveRecording();
    this._boundReplayCheckedIndex = -1;
    this.lastActionRefusal = null;
  }

  /** `moved`: the player was sent to the loop start for it. */
  _publishLoopReset(moved) {
    const gs = this._gs();
    this.eventBus.publish('loopState:loopReset', {
      mana: {
        current: gs ? gs.currentMana : 100,
        max: gs ? gs.maxMana : 100,
      },
      moved,
    });
  }

  /**
   * Set auto-restart mode for the queue
   * @param {boolean} autoRestart - Whether to auto-restart the queue
   */
  setAutoRestartQueue(autoRestart) {
    this.autoRestartQueue = autoRestart;
    this.eventBus.publish('loopState:autoRestartChanged', {
      autoRestart: this.autoRestartQueue,
    });
  }

  /**
   * Set auto-resume on new action mode.
   * When enabled, the queue automatically resumes from where it left off
   * when a new action is added after the queue has completed.
   * @param {boolean} autoResume - Whether to enable auto-resume
   */
  setAutoResumeOnNewAction(autoResume) {
    this.autoResumeOnNewAction = autoResume;
  }

  /**
   * Set auto-remove completed actions mode.
   * When enabled, completed actions are automatically removed from the queue:
   * - locationCheck actions for already-checked locations
   * - explore actions for fully-explored regions (all locations discovered)
   * @param {boolean} enabled - Whether to enable auto-removal
   */
  setAutoRemoveCompleted(enabled) {
    this.autoRemoveCompleted = enabled;
    if (enabled) {
      this.removeCompletedActions();
    }
  }

  /**
   * Remove completed actions from the queue.
   * Removes locationCheck actions for already-checked locations,
   * and explore actions for fully-explored regions (all locations and exits discovered).
   * `keepStopped` (a new loop): a queue that is not running is not started by it.
   */
  removeCompletedActions({ keepStopped = false } = {}) {
    if (!this.actionQueueManager) return;

    const queue = this.getActionQueue();
    if (queue.length === 0) return;

    const snapshot = this.stateManager?.getLatestStateSnapshot();
    const staticData = this.stateManager?.getStaticData();
    const checkedLocations = snapshot?.checkedLocations || [];

    // Collect indices to remove (in reverse order to avoid index shifting)
    const indicesToRemove = [];

    for (let i = queue.length - 1; i >= 0; i--) {
      const action = queue[i];

      // Skip the currently processing action
      if (i === this.currentActionIndex && this.isProcessing) continue;

      if (action.type === 'locationCheck') {
        if (checkedLocations.includes(action.locationName)) {
          indicesToRemove.push(i);
        }
      } else if (action.type === 'customAction' && action.actionName === 'explore') {
        // One still to come stays while any part hides something: an entry before it can open the way there
        if (this._isRegionFullyExplored(action.sourceRegion, staticData) || (i < this.currentActionIndex && this._levelExploreIsDone(action, i))) {
          indicesToRemove.push(i);
        }
      }
    }

    if (indicesToRemove.length === 0) return;

    log('info', `[LoopState] Auto-removing ${indicesToRemove.length} completed actions`);

    // Remove in reverse order (indices are already sorted descending)
    for (const index of indicesToRemove) {
      this.removeAction(index, { keepStopped });
    }
  }

  /**
   * Check if a region is fully explored (all locations and exits discovered).
   * @param {string} regionName - The region name
   * @param {Object} [staticData] - Static data (optional, will be fetched if not provided)
   * @returns {boolean} True if the region has nothing left to discover
   * @private
   */
  _isRegionFullyExplored(regionName, staticData) {
    if (!staticData) staticData = this.stateManager?.getStaticData();
    const parts = this.levels().partsOf(this.blockNameOf(regionName));
    if (parts.length > 1) { // a level: every part of it, one with nothing in it aside
      const known = parts.map((part) => this._isPartFullyExplored(part, staticData)).filter((x) => x !== null);
      return known.length > 0 && known.every(Boolean);
    }
    return this._isPartFullyExplored(parts[0], staticData) === true;
  }

  /** The same for one region of the rules; null when there is nothing in it. */
  _isPartFullyExplored(regionName, staticData) {
    const regionData = staticData?.regions?.get(regionName);
    if (!regionData) return null;

    const locations = regionData.locations || [];
    const exits = regionData.exits || [];

    // A region with nothing to discover is not considered "fully explored"
    // (it was never explorable in the first place)
    if (locations.length === 0 && exits.length === 0) return null;

    const allLocationsDiscovered = locations.every(loc =>
      discoveryStateSingleton.isLocationDiscovered(loc.name)
    );
    const allExitsDiscovered = exits.every(exit =>
      discoveryStateSingleton.isExitDiscovered(regionName, exit.name)
    );

    return allLocationsDiscovered && allExitsDiscovered;
  }

  /**
   * Disable repeat-explore for any regions that are now fully explored.
   * Safe to call during queue processing since it only modifies the
   * repeatExploreStates map, not the queue itself.
   */
  disableRepeatForExploredRegions() {
    const staticData = this.stateManager?.getStaticData();
    for (const [regionName, repeat] of this.repeatExploreStates) {
      if (repeat && this._isRegionFullyExplored(regionName, staticData)) {
        this.repeatExploreStates.set(regionName, false);
        log('info', `[LoopState] Disabled repeat-explore for fully explored region: ${regionName}`);
      }
    }
  }

  /**
   * Restart the queue from index 0 in a new loop (`_resetLoop()`): refills mana, resets action
   * progress, snaps to the first action, clears _queueCompleted and takes the player to the
   * loop start (⚖ the maintainer 2026-12-21, 7d9421b6), then either auto-starts processing or
   * lands paused based on autoStart.
   *
   * Distinct from:
   *   - clearQueue() — a new loop too, but the queue is emptied.
   *   - _resetLoop() — the new loop itself; it starts nothing.
   *
   * @param {Object} [options]
   * @param {boolean} [options.autoStart=true] - When true, unpauses
   *   and starts processing if the queue is non-empty (Restart button
   *   semantics). When false, lands paused — used by the Step button's
   *   Reset variant in completed/waiting state.
   * @param {boolean} [options.newLoop=true] - false: a new loop has just
   *   begun (the Playback Bot, after a mana-out), so only its queue starts.
   */
  restartFromStart({ autoStart = true, newLoop = true } = {}) {
    const goesOn = this.isProcessing || this.livePlayRegion() !== null;
    if (this.isProcessing) {
      this.stopProcessing();
    }

    if (newLoop) this._resetLoop();
    else this._resetQueueState();

    // _resetLoop publishes loopState:loopReset (which refreshes mana
    // and progress-bar DOM), but the action-item rendering (cost/index
    // labels) refreshes on queueUpdated. Publish that too so the UI
    // doesn't need manual DOM patch-up at every caller.
    this.eventBus.publish('loopState:queueUpdated', {
      queue: this.getActionQueue(),
      ...(newLoop ? {} : { loopStart: true }),
    });

    if (autoStart) {
      // "Restart" semantics: the user said go. Unpause and run.
      this.isPaused = false;
      if (this.getActionQueue().length > 0) {
        this.startProcessing({ goesOn }); // publishes pauseStateChanged
      } else {
        this.eventBus.publish('loopState:pauseStateChanged', {
          isPaused: this.isPaused,
          processingState: this.getProcessingState(),
        });
      }
    } else {
      // "Reset" semantics: return to start, don't run. Land paused.
      this.isPaused = true;
      this.eventBus.publish('loopState:pauseStateChanged', {
        isPaused: this.isPaused,
        processingState: this.getProcessingState(),
      });
    }
  }

  /**
   * Set the repeat state for exploring a region.
   * @param {string} regionName
   * @param {boolean} repeat
   */
  /**
   * Per-region manual checkbox state. Flagged regions are played by
   * hand when the queue cursor reaches them (loopBlockBuilder renders
   * the checkbox). Survives loop resets; cleared by resetForNewRules
   * like repeatExploreStates.
   */
  setManualRegion(regionName, enabled) {
    if (!regionName) return;
    if (enabled) this.manualRegionStates.set(regionName, true);
    else this.manualRegionStates.delete(regionName);
  }

  /** Whether the region's Manual checkbox is on. */
  getManualRegion(regionName) {
    return this.manualRegionStates.get(regionName) || false;
  }

  setRepeatExplore(regionName, repeat) {
    this.repeatExploreStates.set(this.blockNameOf(regionName), repeat);
    // Optionally save this state? For now, it's ephemeral.
  }

  /**
   * Get the repeat state for exploring a region.
   * @param {string} regionName
   * @returns {boolean}
   */
  getRepeatExplore(regionName) {
    return this.repeatExploreStates.get(this.blockNameOf(regionName)) || false;
  }

  /**
   * Get a serializable state object for saving
   * @returns {Object} - Serializable state
   */
  getSerializableState() {
    const queueState = this.actionQueueManager ? this.actionQueueManager.getState() : {
      actionProgress: [],
      actionCompleted: []
    };

    const gs = this._gs();
    return {
      // Don't save maxMana as it should be calculated dynamically based on inventory
      // The loop's own mana, without what the held items give: they come back on their own
      ownMana: gs ? gs.getOwnMana() : 100,
      regionXP: gs ? Array.from(gs.regionXP.entries()) : [],
      gameSpeed: this.gameSpeed,
      autoRestartQueue: this.autoRestartQueue,
      // Save progress tracking from ActionQueueManager
      actionProgress: queueState.actionProgress,
      actionCompleted: queueState.actionCompleted,
      currentActionIndex: this.currentActionIndex,
      repeatExploreStates: Array.from(this.repeatExploreStates.entries()),
      // blockModeStates is the per-block mode map. manualRegionStates is
      // retained alongside it as a lossless read-side fallback for saves
      // written before the mode system existed (and blocks whose mode is
      // still region-inherited) — see loadFromSerializedState.
      blockModeStates: Array.from(this.blockModeStates.entries()),
      // Per-block Instant flags (M3), keyed like blockModeStates. Only
      // truthy entries are stored, so old saves simply carry none.
      blockInstantStates: Array.from(this.blockInstantStates.entries()),
      blockPicks: Array.from(this.blockPicks.entries()),
      manualRegionStates: Array.from(this.manualRegionStates.entries()),
    };
  }

  /**
   * Load state from a serialized object
   * @param {Object} state - Serialized state
   */
  loadFromSerializedState(state) {
    if (!state) return;
    this._savesItself = true;

    const gs = this._gs();
    // Load the loop's own mana; a save without it starts at 100
    if (gs) gs.setOwnMana(state.ownMana ?? 100);

    // Load region XP
    if (gs) gs.regionXP = new Map(state.regionXP || []);

    // Load game speed
    this.gameSpeed = state.gameSpeed ?? 100;

    // Load auto-restart setting
    this.autoRestartQueue = state.autoRestartQueue ?? false;

    // Load progress tracking into ActionQueueManager
    if (this.actionQueueManager && (state.actionProgress || state.actionCompleted)) {
      this.actionQueueManager.loadState({
        actionProgress: state.actionProgress,
        actionCompleted: state.actionCompleted
      });
    }
    this.currentActionIndex = state.currentActionIndex ?? 0;

    // Load repeatExploreStates + per-block modes. manualRegionStates is
    // the legacy region-level fallback: an old save has only it (no
    // blockModeStates), and getBlockMode falls through to it region-wide
    // → every block of a formerly-checked region resolves to 'manual',
    // exactly the migration the design calls for. New per-block choices
    // land in blockModeStates and win per key.
    this.repeatExploreStates = new Map(state.repeatExploreStates || []);
    this.blockModeStates = new Map(state.blockModeStates || []);
    this.blockInstantStates = new Map(state.blockInstantStates || []);
    this.blockPicks = new Map(state.blockPicks || []);
    this.manualRegionStates = new Map(state.manualRegionStates || []);

    // Notify mana/xp change so consumers reflect the loaded values
    // (the delegated setters above are silent by design).
    if (gs) gs.emitManaChanged();

    // Notify state loaded
    if (this.eventBus) {
      this.eventBus.publish('loopState:stateLoaded', {});
    } else {
      log(
        'warn',
        '[LoopState] EventBus not available during loadFromSerializedState to publish stateLoaded event.'
      );
    }
  }

  /** Where this world is saved, or null: no rules yet, or the numbers are still another world's. */
  _saveKey() {
    return this._numbersOfOldWorld ? null : saveKeyOf(this._rulesHash(), this._cachedPlayerId);
  }

  /** The player's own game: a multiworld file's `game_name` is only "Multiworld". */
  _gameName() {
    return this._cachedRulesData.world?.[this._cachedPlayerId]?.game ?? this._cachedRulesData.game_name;
  }

  /** Saves this world. From then on the timer does too. @returns {boolean} whether it is saved */
  saveToStorage() {
    try {
      const key = this._saveKey();
      if (!key) return false;
      writeSave(key, this.getSerializableState(), this._gameName());
      this._savesItself = true;
      return true;
    } catch (error) {
      log('error', 'Failed to save loop state:', error);
      return false;
    }
  }

  /** Loads this world's save. @returns {boolean} false when it has none */
  loadFromStorage() {
    try {
      const key = this._saveKey();
      const state = key && readSave(key);
      if (state) {
        this.loadFromSerializedState(state);
        return true;
      }
    } catch (error) {
      log('error', 'Failed to load loop state:', error);
    }
    return false;
  }

  _queueText() {
    return JSON.stringify(this._gs()?.getPath?.() ?? []);
  }

  /** Mana is asked by what was SPENT: a refill, an item's or a game's bonus moves it with nothing played. */
  _playedSinceLoad() {
    const gs = this._gs();
    if (!gs) return false;
    return gs.manaSpent || [...gs.regionXP.values()].some(({ level, xp }) => level > 0 || xp > 0) || this._queueText() !== this._queueOfLoad;
  }

  /**
   * The save every minute. Until something is played, this world's old save stays for Load Game (⚖ the maintainer
   * 2026-12-29, 8e43eb30).
   */
  _autoSaveTick() {
    if (this._savesItself || this._playedSinceLoad()) this.saveToStorage();
  }

  /**
   * Set up auto-save timer
   */
  _setupAutoSave() {
    // Clear any existing interval
    if (this._saveIntervalId) {
      clearInterval(this._saveIntervalId);
    }

    // Save every minute
    this._saveIntervalId = setInterval(() => this._autoSaveTick(), 60000);
  }

  /**
   * Clean up resources
   */
  dispose() {
    // Cancel animation frame
    if (this._animationFrameId) {
      cancelAnimationFrame(this._animationFrameId);
      this._animationFrameId = null;
    }

    // Clear auto-save interval
    if (this._saveIntervalId) {
      clearInterval(this._saveIntervalId);
      this._saveIntervalId = null;
    }
  }
}
