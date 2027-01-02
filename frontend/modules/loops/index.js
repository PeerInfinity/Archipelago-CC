// Core state and UI for this module
import loopStateSingleton from './loopStateSingleton.js';
import { LoopUI } from './loopUI.js';
import { getDiscoverySettings } from '../discovery/index.js';
import { handleUserLocationCheckForLoops, handleUserItemCheckForLoops, handleUserExitClickedForLoops, handleLoopExploreCompletedForLoops, initializeLoopEvents, publishClickIgnored } from './loopEvents.js'; // Import handlers

// Cost generation and management
import { CostDataManager } from './costDataManager.js';
import { PathFinder } from '../shared/pathfinder.js';
import { poolWord } from '../resourceChannels/poolName.js';
import { pressPause, pressStep, queueButtonsNow } from './queueButtons.js';
import { endLoopModeForWorld, openLoopsPanelForLoopMode, startLoopModeForWorld } from './loopModeEntry.js';
import { makeLoopClickActions } from './loopClickActions.js';
import { registerClickAction, unregisterClickAction, clickActionsChanged, setLoopRules } from '../regionView/clickActions.js';
import { getPanelOpener, whenPanelsCanOpen } from '../../app/core/panelOpener.js';
import { subscribeWithReplay } from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';

// --- Module Info ---
export const moduleInfo = {
  name: 'loops',
  title: 'Loops',
  componentType: 'loopsPanel',
  docs: 'docs/json/user/modules/loops.md',
  icon: '🔄',
  column: 3, // Right column
  category: 'Loop Mode Modules',
  description: 'Queues moves, explores and location checks to run against a mana bar, with speed, save and reset controls.',
  requires: ['stateManager', 'discovery'],
  storage: [
    { prefix: 'archipelago_loop_state:', kind: STORAGE_KINDS.user, label: 'Your Loops save, one per world', detail: (text) => savedGameOf(text) },
    { key: 'loops:savedQueues:v1', kind: STORAGE_KINDS.user, label: 'Your saved queues, per region' },
    { key: 'hideDoubleMovementWarning', kind: STORAGE_KINDS.state, label: '"Don\'t show again": double movement warning' },
    { key: 'hideDoubleDestinationWarning', kind: STORAGE_KINDS.state, label: '"Don\'t show again": double destination warning' },
    { key: 'archipelago_loop_settings', kind: STORAGE_KINDS.state, label: 'Legacy loop settings (removed when Loops starts)' },
  ],
};

// Other dependencies
// import discoveryStateSingleton from '../discovery/singleton.js'; // Need discovery state
// import eventBus from '../../app/core/eventBus.js'; // Use injected
// import settingsManager from '../../app/core/settingsManager.js'; // Use injected

// Store instance and API
let _moduleEventBus = null;
let moduleDispatcher = null; // To store the full dispatcher instance
let _gameStateAPI = null; // Store gameState API for access by loopUI

// Cost generation instances
let _costDataManager = null;
let _pathFinder = null;

// Export dispatcher for use by other files in this module (e.g., loopEvents.js)
export function getLoopsModuleDispatcher() {
  return moduleDispatcher;
}

// Export function to get gameState API for use by loopUI
export function getGameStateAPI() {
  return _gameStateAPI;
}

// Export cost generation components
export function getCostDataManager() {
  return _costDataManager;
}

export function getPathFinder() {
  return _pathFinder;
}

export function getModuleEventBus() {
  if (_moduleEventBus) return _moduleEventBus;
  // Fallback wrapper before initialize() runs (e.g., GoldenLayout component creation)
  return {
    publish: (event, data) => eventBus.publish(event, data, 'loops'),
    subscribe: (event, callback) => eventBus.subscribe(event, callback, 'loops'),
    unsubscribe: (event, callback) => eventBus.unsubscribe(event, callback, 'loops'),
    publishAs: (event, data, source) => eventBus.publish(event, data, source),
    getAllPublishers: () => eventBus.getAllPublishers(),
    getAllSubscribers: () => eventBus.getAllSubscribers(),
    getAllPublishCounts: () => eventBus.getAllPublishCounts(),
  };
}

let loopUnsubscribeHandles = [];

// --- Import the actual singletons needed for injection ---
import { stateManagerProxySingleton as stateManager } from '../stateManager/index.js';
import eventBus from '../../app/core/eventBus.js';
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';
import { savedGameOf } from './loopSaves.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('loopsModule', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[loopsModule] ${message}`, ...data);
  }
}

// ----------------------------------------------------- //

// --- Event Handlers --- //

// Whether the CURRENT load cycle populated cost data via the in-memory
// files:jsonLoaded path. handleRulesLoaded consumes (and resets) this to
// decide whether still-loaded cost data is fresh or a stale leftover
// from the previous preset — isLoaded() alone can't tell the two apart,
// and stale costs used to survive a switch to a preset WITHOUT
// loop_costs (and re-trigger the loop-mode auto-enable there).
let _freshInMemoryCostLoad = false;
// ⛓ sdc-tidy-4 item 9 — the loaded slot's loop_costs block of this cycle's in-memory document (null: none).
let _inMemoryLoopCosts = null;
// Bumped by every in-memory load (files:jsonLoaded). handleRulesLoaded awaits
// a fetch for a rules file with a real path; a newer load that arrives during
// that await makes the waiting handler STALE: it must not consume the newer
// load's fresh flag or apply/clear costs, because the newer load's own
// rulesLoaded follows and does all of it (B4 — before this, the stale handler
// ate the flag and the newer world came up with its loop_costs cleared and
// loop mode off).
let _loadGeneration = 0;

// Pick up loop_costs from an in-memory rules.json before stateManager
// finishes loading them. Fires for editor / procgenPipeline paths where
// there's no URL to refetch from. A payload WITHOUT loop_costs clears
// any previous preset's cost data — the new world wasn't generated with
// loop mode in mind. ⛓ P1a — `loop_costs` is per player: the block read is
// the LOADED slot's (`selectedPlayerId`, which every publisher carries); a
// document whose map has no entry for that slot runs with loop mode OFF.
function handleFilesJsonLoaded(eventData) {
  _loadGeneration += 1;
  if (!_costDataManager) return;
  const jsonData = eventData?.jsonData;
  const sourceName = eventData?.sourceName ?? 'unknown';
  const embedded = jsonData?.loop_costs?.[String(eventData?.selectedPlayerId)];
  if (embedded) {
    _costDataManager.applyEmbeddedLoopCosts(embedded, sourceName);
    _freshInMemoryCostLoad = true;
    _inMemoryLoopCosts = embedded;
  } else {
    _costDataManager.clear();
    _freshInMemoryCostLoad = false;
    _inMemoryLoopCosts = null;
  }
}

// Handler for rules loaded
async function handleRulesLoaded(eventData) {
  log('info', '[Loops Module] Received stateManager:rulesLoaded');

  // Set start regions on gameState from static data
  const staticData = stateManager.getStaticData();
  if (staticData?.startRegions && _gameStateAPI?.setStartRegions) {
    _gameStateAPI.setStartRegions(staticData.startRegions);
    log('info', '[Loops Module] Set start regions:', staticData.startRegions);
  }

  // Try to pick up loop_costs embedded in the rules.json. The procgen
  // pipeline / editor flows already populated cost data via
  // files:jsonLoaded above; this branch only matters when rules were
  // loaded from a real file path. tryLoadEmbedded is a no-op on
  // synthetic source names so it won't fight with the in-memory load.
  if (_costDataManager) {
    const rulesPath = eventData?.source;
    let loadedNow = false;
    const generation = _loadGeneration;
    const isCurrent = () => generation === _loadGeneration;
    // ⛓ sdc-tidy-4 item 9 — the in-memory document's loop_costs (applied by files:jsonLoaded this cycle) win;
    // the rules file is refetched only when that document carried none for the loaded slot.
    try {
      loadedNow = await _costDataManager.loadForRulesCycle({
        rulesPath, playerId: eventData?.playerId, inMemoryLoopCosts: _freshInMemoryCostLoad ? _inMemoryLoopCosts : null, isCurrent,
      });
    } catch (err) {
      log('warn', '[Loops Module] loadForRulesCycle threw:', err);
    }
    if (!isCurrent()) {
      log('info', `[Loops Module] A newer world arrived while ${rulesPath} loaded; leaving it to that world's rulesLoaded`);
      return;
    }
    // Clear unless THIS load cycle populated cost data (either the
    // real-file path above or the in-memory files:jsonLoaded handler).
    // Checking isLoaded() here was not enough — data left over from the
    // PREVIOUS preset also reads as loaded, and it must not survive
    // into a preset without loop_costs.
    const fresh = loadedNow || _freshInMemoryCostLoad;
    _freshInMemoryCostLoad = false;
    _inMemoryLoopCosts = null;
    if (!fresh) {
      _costDataManager.clear();
      log('info', '[Loops Module] No embedded loop_costs; cost data cleared for new rules');
    }
  }

  // Full reset of loop state for new rules (clears XP, mana, explore states, etc.)
  if (
    loopStateSingleton &&
    typeof loopStateSingleton.resetForNewRules === 'function'
  ) {
    loopStateSingleton.resetForNewRules();
  } else {
    log('warn',
      '[Loops Module] LoopState singleton or resetForNewRules method not available when handling stateManager:rulesLoaded.'
    );
  }

  // Auto-enter loop mode when the freshly-loaded preset carries its
  // own cost data (procgen pipeline's "Enable loop mode" toggle, or
  // any other source that set loop_costs). The presence of cost data
  // is a strong signal "this preset was generated with loop mode in
  // mind". activatePanel:false keeps the substrate panel visible
  // instead of pushing the loops panel to front. A layout without the
  // Loops tab gets it, behind the tab in front.
  if (_costDataManager?.isLoaded() && _moduleEventBus?.publish) {
    log('info', '[Loops Module] Cost data is loaded; auto-entering loop mode');
    const bus = _moduleEventBus;
    const generation = _loadGeneration;
    startLoopModeForWorld({
      request: () => bus.publish('loops:setLoopMode', { action: 'enable', activatePanel: false }),
      whenPanelsCanOpen: (fn) => whenPanelsCanOpen(fn, (handler) => subscribeWithReplay(bus, 'app:readyForUiDataLoad', handler)),
      getOpener: getPanelOpener,
      // A load that skips files:jsonLoaded moves no generation; without costs it has cleared these.
      isCurrent: () => generation === _loadGeneration && _costDataManager?.isLoaded() === true,
      isLoopModeOn: () => _gameStateAPI?.getState?.()?.isLoopModeActive ?? false,
    }).then((outcome) => {
      if (outcome !== 'has-tab') log('info', `[Loops Module] The world brings costs and there was no Loops tab: ${outcome}`);
    }, (error) => log('warn', '[Loops Module] Could not open the Loops tab for a world with costs:', error));
  } else if (_moduleEventBus?.publish
      && (_gameStateAPI?.getState?.()?.isLoopModeActive ?? false)) {
    // Symmetric auto-exit: the freshly-loaded preset carries no
    // loop_costs, so an active loop mode is a leftover from the
    // previous preset. Under the M3b strict action gate a leaked
    // active flag would lock down the new world's mode-integrated
    // substrates (maze free play blocked with an empty queue).
    log('info', '[Loops Module] No cost data for the new rules; auto-exiting loop mode');
    endLoopModeForWorld({
      request: () => _moduleEventBus.publish('loops:setLoopMode', {
        action: 'disable',
        activatePanel: false,
        // Exempt from the requiresLoopMode guard rail: this is the system
        // auto-disable for a preset WITHOUT loop_costs (never a
        // requires-loop-mode world), not a user-initiated leave.
        auto: true,
      }),
      gameState: _gameStateAPI.getState(),
      syncDiscovery: centralRegistry.getPublicFunction('discovery', 'syncDiscoveryOverrides'),
    });
  }
}

// Removed old handleCheckLocationRequest as it will be replaced by handleUserLocationCheckForLoops from loopEvents.js

/**
 * Registration function for the Loops module.
 * Registers the loops panel and potentially primary event handlers.
 */
export function register(registrationApi) {
  log('info', '[Loops Module] Registering...');

  // Dynamically load module CSS
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.type = 'text/css';
  link.href = 'modules/loops/loop.css';
  document.head.appendChild(link);
  log('info', '[Loops Module] CSS loaded');

  // Register panel component with the CLASS CONSTRUCTOR directly
  registrationApi.registerPanelComponent(
    'loopsPanel',
    LoopUI // Pass the class constructor directly
  );

  // Register public functions for external access (e.g., tests)
  registrationApi.registerPublicFunction(moduleInfo.name, 'getLoopState', () => {
    return loopStateSingleton;
  });

  // Note: gameState functions are accessed directly via the 'gameState' module's
  // public API, not re-exported through loops. Internal loops code uses _gameStateAPI.

  registrationApi.registerPublicFunction(moduleInfo.name, 'getLoopsModuleDispatcher', () => {
    return moduleDispatcher;
  });

  // Register cost generation public functions
  registrationApi.registerPublicFunction(moduleInfo.name, 'getCostDataManager', () => {
    return _costDataManager;
  });

  registrationApi.registerPublicFunction(moduleInfo.name, 'getPathFinder', () => {
    return _pathFinder;
  });

  // ⛓ APWORLD SUBSTRATE CHANGE S3 — the loop start (where a reset teleports):
  // the ONE rule, `LoopState._resolveLoopStartRegion`, for the mana-out reset
  // (`resourceChannels.fireLoopResetTeleport`) to read instead of a copy.
  registrationApi.registerPublicFunction(moduleInfo.name, 'getLoopStartRegion', () => {
    return loopStateSingleton?._resolveLoopStartRegion?.() ?? null;
  });

  // The last step of a new loop a game started, after its move to the start (`resourceChannels.fireLoopResetTeleport`).
  registrationApi.registerPublicFunction(moduleInfo.name, 'announceForeignNewLoop', (data) => {
    loopStateSingleton?.announceForeignNewLoop?.(data);
  });

  // Whether loop mode is currently active. The canonical flag lives on
  // gameState (so substrates/timer can read it without coupling to loops);
  // this is a convenience accessor over it. New consumers can read
  // gameState directly (getLoopModeActive() + gameState:loopModeChanged).
  registrationApi.registerPublicFunction(moduleInfo.name, 'editFromMap', (edit) => loopStateSingleton.editFromMap(edit));
  registrationApi.registerPublicFunction(moduleInfo.name, 'isPlayedByHand', () => loopStateSingleton.isPlayedByHand());
  registrationApi.registerPublicFunction(moduleInfo.name, 'askNewLoop', (pathIndexes, options, then) => loopStateSingleton.askNewLoop(pathIndexes, options, then));

  registrationApi.registerPublicFunction(moduleInfo.name, 'isLoopModeActive', () => {
    return _gameStateAPI?.getState?.()?.isLoopModeActive ?? false;
  });

  // M3b: the region currently open for parked Manual/Record live play,
  // or null. Substrates consult this for the live-play drain rule —
  // e.g. the maze enables its native per-tile mana drain during parked
  // live play (fine-grained substrates own their live-play economy).
  registrationApi.registerPublicFunction(moduleInfo.name, 'livePlayRegion', () => {
    return loopStateSingleton.livePlayRegion?.() ?? null;
  });

  // D2 slice 1: the region a SOLVER is driving, or null. The companion to
  // livePlayRegion() for substrates that gate their clock on the queue's
  // park — livePlayRegion() is null while a solver drives, so a Bot block
  // would otherwise run against a frozen substrate.
  registrationApi.registerPublicFunction(moduleInfo.name, 'botSolverRegion', () => {
    return loopStateSingleton.botSolverRegion?.() ?? null;
  });

  // The queue entry being played, as `region#visit` (blockIdentity.js), or null: none, or the player is off the queue.
  registrationApi.registerPublicFunction(moduleInfo.name, 'entryInPlay', () => {
    return loopStateSingleton.entryInPlay?.() ?? null;
  });

  // M3b: the strict loop-mode action gate, as consulted by modules
  // OUTSIDE the loops dispatcher receivers. procgenPlayer calls this at
  // the top of its user:regionMove handler — it sits at a higher load
  // priority than loops (it receives the event first and publishes the
  // substrate loadRegion), so a loops-side receiver could not block the
  // substrate-visible move. Returns true when the action may proceed;
  // publishes loops:clickIgnored feedback when blocking.
  // The last start-gate refusal (or null): what stopped the queue, and why.
  registrationApi.registerPublicFunction(moduleInfo.name, 'getLastActionRefusal',
    () => (loopStateSingleton?.lastActionRefusal ? { ...loopStateSingleton.lastActionRefusal } : null));
  registrationApi.registerPublicFunction(moduleInfo.name, 'gateSubstrateAction', ({ kind, regionName, eventName = null, data = null } = {}) => {
    const verdict = loopStateSingleton.evaluateActionGate?.({ kind, regionName, eventName, data });
    if (!verdict || verdict.allowed) return true;
    _moduleEventBus?.publish?.('loops:clickIgnored', {
      kind,
      regionName: verdict.regionName ?? regionName,
      expectedRegion: verdict.expectedRegion ?? null,
      reason: verdict.reason,
      needs: verdict.needs ?? null,
      payload: data ?? {},
    });
    return false;
  });

  // The one question every game asks before it brings its own panel to the front at a region load: true = stay where you
  // are. `panelType`: its panel. It holds for what comes up by itself only; a panel the PLAYER opens is not asked (panelManager.ensurePanel).
  registrationApi.registerPublicFunction(moduleInfo.name, 'isFocusLocked', (panelType) => {
    // Instant (M3): an instant block completes in one frame, so there is nothing to watch, whatever the setting says.
    if (loopStateSingleton._currentBlockIsInstant?.() === true) return true;
    // A new loop loads the start room again under a player who is already there: nobody went anywhere to look at.
    if (loopStateSingleton.isStartReload?.() === true) return true;
    // The Playback Bot opened the game's panel behind the one in front, and its walk brought the player here.
    if (centralRegistry.getPublicFunction?.('playbackBot', 'holdsGameBack')?.(panelType) === true) return true;
    return loopStateSingleton.autoOpenGames === false;
  });

  // Row 2 of the Mana line: the queue's own two buttons, and the auto-open switch; none needs a Loops panel.
  registrationApi.registerPublicFunction(moduleInfo.name, 'queueButtons', () => queueButtonsNow(
    loopStateSingleton, _gameStateAPI?.getState?.()?.isLoopModeActive === true, poolWord()));
  registrationApi.registerPublicFunction(moduleInfo.name, 'pressPause', () => pressPause(loopStateSingleton));
  registrationApi.registerPublicFunction(moduleInfo.name, 'pressStep', () => pressStep(loopStateSingleton));
  registrationApi.registerPublicFunction(moduleInfo.name, 'autoOpenGames', () => loopStateSingleton.autoOpenGames !== false);

  // Register Loops settings schema snippet
  registrationApi.registerSettingsSchema({
    type: 'object',
    properties: {
      defaultSpeed: {
        type: 'number',
        minimum: 0.1,
        default: 100,
        label: 'Default Loop Speed',
      },
      autoRestart: {
        type: 'boolean',
        default: false,
        label: 'Auto-Restart Queue',
      },
      loopModeEnabled: {
        type: 'boolean',
        default: false,
        label: 'Auto-Enter Loop Mode',
      },
      autoResumeOnNewAction: {
        type: 'boolean',
        default: false,
        label: 'Auto-Resume on New Action',
      },
      autoRemoveCompleted: {
        type: 'boolean',
        default: false,
        label: 'Auto-Remove Completed Actions',
      },
      instantMode: {
        type: 'boolean',
        default: false,
        label: 'Instant Mode',
      },
      autoOpenGames: {
        type: 'boolean',
        default: true,
        label: 'Auto-Open Games',
      },
      defaultBlockMode: {
        type: 'string',
        default: 'record',
        enum: ['record', 'playback', 'manual'],
        label: 'Default Mode for New Blocks',
      },
      autoSwitchToPlaybackAfterRecord: {
        type: 'boolean',
        default: true,
        label: 'Auto-switch to Playback after recording',
      },
      askBeforeDeletingQueue: {
        type: 'boolean',
        default: true,
        label: 'Ask before deleting a saved queue',
      },
    },
  });

  // user: + system:locationCheck — same handler, both forwarded.
  for (const evName of ['user:locationCheck', 'system:locationCheck']) {
    registrationApi.registerDispatcherReceiver(
      moduleInfo.name,
      evName,
      (data) => handleUserLocationCheckForLoops(data, evName),
      { direction: 'up', condition: 'conditional', timing: 'immediate' }
    );
  }

  // Register dispatcher receiver for user:itemCheck
  registrationApi.registerDispatcherReceiver(
    moduleInfo.name,
    'user:itemCheck',
    handleUserItemCheckForLoops,
    { direction: 'up', condition: 'conditional', timing: 'immediate' }
  );

  // Register dispatcher receiver for user:exitClicked
  // When loop mode is active, this handler intercepts the event (blocks both discovery and move)
  // When loop mode is not active, it propagates to discovery module, then regions module
  registrationApi.registerDispatcherReceiver(
    moduleInfo.name,
    'user:exitClicked',
    handleUserExitClickedForLoops,
    { direction: 'up', condition: 'conditional', timing: 'immediate' }
  );

  // M3b: receiver for performed substrate explores. Loops sits at a
  // higher load priority than discovery, so an initialTarget:'bottom'
  // dispatch reaches this handler first — the strict action gate can
  // swallow disallowed explores, and allowed parked live-play ones are
  // charged + captured before propagating up to discovery.
  registrationApi.registerDispatcherReceiver(
    moduleInfo.name,
    'loop:exploreCompleted',
    handleLoopExploreCompletedForLoops,
    { direction: 'up', condition: 'conditional', timing: 'immediate' }
  );

  // Register dispatcher sender for loop action events (consumed by discovery module)
  registrationApi.registerDispatcherSender('loop:exploreCompleted', 'bottom');
  registrationApi.registerDispatcherSender('loop:moveCompleted', 'bottom');

  // Register events that loops publishes
  registrationApi.registerEventBusPublisher('loopState:actionCompleted');
  registrationApi.registerEventBusPublisher('loopState:autoRestartChanged');
  registrationApi.registerEventBusPublisher('loopState:pauseStateChanged');
  registrationApi.registerEventBusPublisher('loopState:processingStopped');
  registrationApi.registerEventBusPublisher('loopState:progressUpdated');
  registrationApi.registerEventBusPublisher('loopState:queueCompleted');
  registrationApi.registerEventBusPublisher('loopState:queueUpdated');
  registrationApi.registerEventBusPublisher('loopState:blockModeChanged');
  registrationApi.registerEventBusPublisher('loopState:speedChanged');
  registrationApi.registerEventBusPublisher('loopState:stateLoaded');
  // gameState owns the resource economy and registers gameState:manaChanged
  // / gameState:xpChanged itself, but loopState._processFrame also emits
  // gameState:xpChanged each frame for fine-grained UI progress (gameState's
  // addRegionXP only fires on level-up). Re-register here so the eventBus
  // recognizes loops as a co-publisher.
  registrationApi.registerEventBusPublisher('gameState:xpChanged');
  registrationApi.registerEventBusPublisher('loopState:loopReset');

  // Phase 6: substrate-handled completion protocol. Loops publishes
  // substrateActionBegan when parking a maze-region action; the
  // substrate panel responds with substrateActionCompleted (which it
  // also publishes — the substrate is the canonical owner of that
  // event but loops dispatches into the same eventBus, so co-register
  // here for the substrate's UI-side response wiring too).
  registrationApi.registerEventBusPublisher('loops:substrateActionBegan');
  registrationApi.registerEventBusPublisher('loops:substrateActionCompleted');
  registrationApi.registerEventBusPublisher('loopState:newActionStarted');
  registrationApi.registerEventBusPublisher('loopState:exploreActionRepeated');
  registrationApi.registerEventBusPublisher('loops:setLoopMode');
  registrationApi.registerEventBusPublisher('loops:clickIgnored');
  // ActionNodes design §3: a start-gate refusal (which entry, which region,
  // why), and the `act` verb's completion (the named-action table's
  // event-bus row; the substrate's runtime applies the results).
  registrationApi.registerEventBusPublisher('loops:actionRefused');
  registrationApi.registerEventBusPublisher('loop:actionCompleted');
  // A Record block was left by a click in a panel: its recording is not saved, and the Loops panel says so.
  registrationApi.registerEventBusPublisher('loops:recordingNotSaved');
  // One is kept only until the reload: the browser refused to store it.
  registrationApi.registerEventBusPublisher('loops:recordingNotStored');
  // A recording stopped before the exit: the block is the player's for this visit, and the Loops panel says so.
  registrationApi.registerEventBusPublisher('loops:playbackStopped');
  // N4: a summary Playback applied (a substrate that earns from play earns the recorded visit)
  registrationApi.registerEventBusPublisher('loops:summaryApplied');
  // bulletml N5: every mana spend with its region and substrate (Noiz2sa trains from it)
  registrationApi.registerEventBusPublisher('loops:manaSpent');
  registrationApi.registerEventBusPublisher('loopState:manualEntered');
  registrationApi.registerEventBusPublisher('loopState:manualResumed');
  registrationApi.registerEventBusPublisher('loopState:queueLeftPlan');
  registrationApi.registerEventBusPublisher('loopState:wayDrawnChanged');
  registrationApi.registerEventBusPublisher('loopState:botWalkFailed');
  // The Loops panel's lines: a Bot entry ended without its goal; a block waits for a game whose panel is closed; the mana ran out.
  registrationApi.registerEventBusPublisher('loops:botStopped');
  registrationApi.registerEventBusPublisher('loops:panelMissing');
  registrationApi.registerEventBusPublisher('loops:gameWaits');
  registrationApi.registerEventBusPublisher('loops:manaRanOut');
  // loopState activates the substrate panel on manual / playback entry
  // (loopState.js _handleManualRegionEntry / _handlePlaybackReplayEntry). Every other ui:activatePanel publisher registers itself;
  // loops was the lone omission, which warned when Playback fired.
  registrationApi.registerEventBusPublisher('ui:activatePanel');

  // Cost generation events
  registrationApi.registerEventBusPublisher('costDataManager:loaded');
  registrationApi.registerEventBusPublisher('costDataManager:loadError');
  registrationApi.registerEventBusPublisher('costDataManager:cleared');
}

/**
 * Initialization function for the Loops module.
 * Initializes loop state, loads settings, subscribes to events.
 */
export async function initialize(moduleId, priorityIndex, initializationApi) {
  log('info', `[Loops Module] Initializing with priority ${priorityIndex}...`);

  // Store API references
  _moduleEventBus = initializationApi.getEventBus();
  moduleDispatcher = initializationApi.getDispatcher(); // Store the full dispatcher instance

  const moduleSettings = await initializationApi.getModuleSettings(moduleId);

  // Get gameState public API functions
  const gameStateAPI = {
    getPath: initializationApi.getModuleFunction('gameState', 'getPath'),
    trimPath: initializationApi.getModuleFunction('gameState', 'trimPath'),
    setAllowLoops: initializationApi.getModuleFunction('gameState', 'setAllowLoops'),
    addLocationCheck: initializationApi.getModuleFunction('gameState', 'addLocationCheck'),
    addCustomAction: initializationApi.getModuleFunction('gameState', 'addCustomAction'),
    addManualAction: initializationApi.getModuleFunction('gameState', 'addManualAction'),
    insertLocationCheckAt: initializationApi.getModuleFunction('gameState', 'insertLocationCheckAt'),
    insertCustomActionAt: initializationApi.getModuleFunction('gameState', 'insertCustomActionAt'),
    removePathEntry: initializationApi.getModuleFunction('gameState', 'removePathEntry'),
    removeMoveAt: initializationApi.getModuleFunction('gameState', 'removeMoveAt'),
    changeMoveAt: initializationApi.getModuleFunction('gameState', 'changeMoveAt'),
    insertMoveAt: initializationApi.getModuleFunction('gameState', 'insertMoveAt'),
    removeLocationCheckAt: initializationApi.getModuleFunction('gameState', 'removeLocationCheckAt'),
    removeCustomActionAt: initializationApi.getModuleFunction('gameState', 'removeCustomActionAt'),
    clearActionsAt: initializationApi.getModuleFunction('gameState', 'clearActionsAt'),
    removeAllActionsOfType: initializationApi.getModuleFunction('gameState', 'removeAllActionsOfType'),
    getCurrentRegion: initializationApi.getModuleFunction('gameState', 'getCurrentRegion'),
    getQueueEndRegion: initializationApi.getModuleFunction('gameState', 'getQueueEndRegion'),
    getRegionCounts: initializationApi.getModuleFunction('gameState', 'getRegionCounts'),
    setStartRegions: initializationApi.getModuleFunction('gameState', 'setStartRegions'),
    isStartRegion: initializationApi.getModuleFunction('gameState', 'isStartRegion'),
    reset: initializationApi.getModuleFunction('gameState', 'reset'),
    clearPath: initializationApi.getModuleFunction('gameState', 'clearPath'),
    updatePath: initializationApi.getModuleFunction('gameState', 'updatePath'),
    getState: initializationApi.getModuleFunction('gameState', 'getState'),
    // Loop-mode resource API
    getCurrentMana: initializationApi.getModuleFunction('gameState', 'getCurrentMana'),
    getMaxMana: initializationApi.getModuleFunction('gameState', 'getMaxMana'),
    deductMana: initializationApi.getModuleFunction('gameState', 'deductMana'),
    refillMana: initializationApi.getModuleFunction('gameState', 'refillMana'),
    recalculateMaxMana: initializationApi.getModuleFunction('gameState', 'recalculateMaxMana'),
    getRegionXP: initializationApi.getModuleFunction('gameState', 'getRegionXP'),
    addRegionXP: initializationApi.getModuleFunction('gameState', 'addRegionXP'),
  };
  
  // Store the API for access by loopUI
  _gameStateAPI = gameStateAPI;

  // A substrate that declares `loopSupport.strictQueueActions` (ActionNodes)
  // refuses a custom action its `queueActions` does not list AT QUEUE TIME,
  // whatever control queued it (strictQueueActions.js). Every other region is
  // waved through by the guard, exactly as before.
  initializationApi.getModuleFunction('gameState', 'setCustomActionGuard')?.(
    (actionName, regionName) => loopStateSingleton.customActionRefusal(actionName, regionName),
  );
  // A queue begins at the loop start (⚖ the maintainer 2026-12-21, 502494b0): gameState refuses every other beginning,
  // whoever asks, and the Loops panel's banner says so.
  initializationApi.getModuleFunction('gameState', 'setQueueStartRule')?.({
    start: () => loopStateSingleton._resolveLoopStartRegion(),
    allows: (kind, regionName) => loopStateSingleton.actsFromLoopStart(kind, regionName),
    end: () => loopStateSingleton.queueRouteEnd(),
    done: (index) => loopStateSingleton.isEntryDone(index),
    levels: () => loopStateSingleton.levels(),
    inner: (entry) => loopStateSingleton.isInnerMove(entry),
    drawn: () => loopStateSingleton.drawnWay(),
    refused: publishClickIgnored,
    before: (regionName, path) => loopStateSingleton.movesBefore(regionName, path),
    shortWay: (steps) => loopStateSingleton.shortWay(steps),
  });
  
  if (!gameStateAPI.getPath) {
    log('error', '[Loops Module] Could not get gameState API functions');
  }

  // Initialize LoopState singleton (which might load from storage)
  log('info', '[Loops Module] Initializing LoopState singleton...');
  if (loopStateSingleton) {
    try {
      // Inject dependencies BEFORE initializing loopState itself
      loopStateSingleton.setDependencies({
        eventBus: _moduleEventBus,
        stateManager: stateManager,
        dispatcher: moduleDispatcher, // Pass dispatcher to loopStateSingleton if needed
        gameState: gameStateAPI.getPath ? gameStateAPI : null
      });

      loopStateSingleton.discoverySettings = getDiscoverySettings;
      loopStateSingleton.initialize();
      // Apply settings
      loopStateSingleton.setGameSpeed(moduleSettings?.defaultSpeed ?? 100);
      // Read here and not in the Loops panel: a page without a Loops tab never makes the panel, and rooms are entered there too.
      loopStateSingleton.autoOpenGames = moduleSettings?.autoOpenGames !== false;
      _moduleEventBus.subscribe('settings:changed', ({ key, settings } = {}) => {
        if (key === 'moduleSettings.loops.autoOpenGames' || key === '*') {
          loopStateSingleton.autoOpenGames = settings?.moduleSettings?.loops?.autoOpenGames !== false;
        }
      });
      loopStateSingleton.setAutoRestartQueue(
        moduleSettings?.autoRestart ?? false
      );
      log('info', 
        '[Loops Module] LoopState singleton initialized and settings applied.'
      );
    } catch (error) {
      log('error', 
        '[Loops Module] Error initializing LoopState singleton:',
        error
      );
      // If state fails, maybe disable the module?
    }
  } else {
    log('error', 
      '[Loops Module] LoopState singleton not available during initialization.'
    );
  }

  // Initialize loop events handlers
  initializeLoopEvents(_moduleEventBus);

  // Initialize cost generation components
  log('info', '[Loops Module] Initializing cost generation components...');
  try {
    // Create PathFinder instance
    _pathFinder = new PathFinder(stateManager);

    // Create CostDataManager instance
    _costDataManager = new CostDataManager(_moduleEventBus);

    // Inject costDataManager into loopState for per-region/per-location cost lookups
    if (loopStateSingleton && typeof loopStateSingleton.setCostDataManager === 'function') {
      loopStateSingleton.setCostDataManager(_costDataManager);
    }

    log('info', '[Loops Module] Cost generation components initialized');

    // Expose loops game data on window for console debugging/editing
    if (typeof window !== 'undefined') {
      window.loops = {
        // Core state
        get state() { return loopStateSingleton; },
        get costData() { return _costDataManager; },
        get pathFinder() { return _pathFinder; },
        get gameState() { return _gameStateAPI; },

        // Convenience accessors (mana state lives in gameState; setters route
        // through gameState's emitManaChanged for the canonical event).
        get mana() { return gameStateAPI.getState?.()?.currentMana; },
        set mana(v) {
          const gs = gameStateAPI.getState?.();
          if (gs) {
            gs.currentMana = v;
            gs.emitManaChanged?.();
          }
        },
        get maxMana() { return gameStateAPI.getState?.()?.maxMana; },
        set maxMana(v) {
          const gs = gameStateAPI.getState?.();
          if (gs) {
            gs.maxMana = v;
            gs.emitManaChanged?.();
          }
        },
        get speed() { return loopStateSingleton.gameSpeed; },
        set speed(v) { loopStateSingleton.setGameSpeed(v); },
        get instant() { return loopStateSingleton.instantMode; },
        set instant(v) { loopStateSingleton.setInstantMode(v); },
        get paused() { return loopStateSingleton.isPaused; },
        set paused(v) { loopStateSingleton.setPaused(v); },

        // XP helpers
        getXP(region) { return loopStateSingleton.getRegionXP(region); },
        addXP(region, amount) { loopStateSingleton.addRegionXP(region, amount); },

        // Queue
        get queue() { return loopStateSingleton.getActionQueue(); },

        // Summary
        help() {
          console.log(`
loops.state          - Full LoopState object
loops.costData       - CostDataManager (region/location costs)
loops.pathFinder     - PathFinder instance
loops.gameState    - GameState API

loops.mana           - Get/set current mana
loops.maxMana        - Get/set max mana
loops.speed          - Get/set game speed
loops.instant        - Get/set instant mode
loops.paused         - Get/set paused state

loops.getXP(region)  - Get XP data for a region
loops.addXP(region, amount) - Add XP to a region
loops.queue          - Current action queue
          `.trim());
        },
      };
      // Keep legacy reference
      window.costDataManager = _costDataManager;
    }
  } catch (error) {
    log('error', '[Loops Module] Error initializing cost generation components:', error);
  }

  // Clean up previous subscriptions before adding new ones
  loopUnsubscribeHandles.forEach((unsubscribe) => unsubscribe());
  loopUnsubscribeHandles = [];

  // Subscribe to settings changes
  if (_moduleEventBus) {
    const subscribe = (eventName, handler) => {
      log('info', `[Loops Module] Subscribing to ${eventName}`);
      try {
        const unsubscribe = _moduleEventBus.subscribe(eventName, handler);
        loopUnsubscribeHandles.push(unsubscribe);
      } catch (e) {
        log('error', `[Loops Module] Failed to subscribe to ${eventName}:`, e);
      }
    };

    // Note: defaultSpeed and autoRestart are managed by DisplaySettingsManager
    // in loopUI.js which persists them to localStorage. The settings:changed
    // handler was removed here because settingsManager doesn't persist, so
    // its values would reset localStorage-saved settings on every event.

    // Subscribe to stateManager:rulesLoaded to reset loop state when rules change
    loopUnsubscribeHandles.push(
      _moduleEventBus.subscribe('stateManager:rulesLoaded', handleRulesLoaded)
    );

    // Pick up loop_costs from in-memory rules.json data on the
    // procgen-pipeline / editor-apply paths (no URL to refetch from).
    // The rulesLoaded handler still runs afterwards but its
    // tryLoadEmbedded skips synthetic sources, so it leaves the
    // freshly-set cost data alone.
    loopUnsubscribeHandles.push(
      _moduleEventBus.subscribe('files:jsonLoaded', handleFilesJsonLoaded)
    );

    // The "In Loop mode" row of the "On click" strips (loopClickActions.js): shown while Loop mode is on.
    const rows = makeLoopClickActions(() => _gameStateAPI?.getState?.()?.isLoopModeActive ?? false);
    for (const row of rows) {
      unregisterClickAction(row.id);
      registerClickAction(row);
      loopUnsubscribeHandles.push(() => unregisterClickAction(row.id));
    }
    // Which click options are switched off in Loop mode is asked of this (clickActions.js, LOOP MODE).
    setLoopRules({
      isOn: () => _gameStateAPI?.getState?.()?.isLoopModeActive ?? false,
      exitIsFree: (regionName, exitName) => loopStateSingleton.exitIsFree(regionName, exitName),
      hasFreeExits: () => loopStateSingleton.hasFreeExits([...stateManager.getStaticData?.()?.regions?.keys() ?? []]),
      queueCheck: (click) => loopStateSingleton.queueCheckAsAction(click),
      checksAreActions: (regionName) => loopStateSingleton.checksAreActions(regionName),
    });
    loopUnsubscribeHandles.push(
      () => setLoopRules(null),
      _moduleEventBus.subscribe('stateManager:rulesLoaded', clickActionsChanged),
      _moduleEventBus.subscribe('gameState:loopModeChanged', clickActionsChanged),
      _moduleEventBus.subscribe('ui:panelManuallyClosed', ({ moduleId: closed }) =>
        loopStateSingleton.notePanelClosed(centralRegistry.getComponentTypeForModule?.(closed)))
    );
  } else {
    log('error',
      '[Loops Module] EventBus not available during initialization.'
    );
  }

  // ?mode=loops (or the loopModeEnabled setting) asks for loop mode. Loop mode is entered by LoopUI, the Loops panel,
  // so a layout without its tab opens it here, once panels can be opened (frontend-firstload-fixes; ⚖ the maintainer
  // 2026-12-13, Q4 "Auto-open the Loops tab").
  const bootBus = _moduleEventBus;
  whenPanelsCanOpen(() => {
    openLoopsPanelForLoopMode({
      search: typeof window !== 'undefined' ? window.location?.search ?? '' : '',
      loopModeEnabled: moduleSettings?.loopModeEnabled === true,
      opener: getPanelOpener(),
    }).then((outcome) => {
      if (outcome === 'opened') log('info', '[Loops Module] Loop mode asked for and the layout had no Loops tab: opened it');
    }, (error) => log('warn', '[Loops Module] Could not open the Loops tab for loop mode:', error));
  }, (handler) => subscribeWithReplay(bootBus, 'app:readyForUiDataLoad', handler));

  log('info', '[Loops Module] Initialization complete.');

  // Return cleanup function
  return () => {
    log('info', '[Loops Module] Cleaning up... Unsubscribing from events.');
    loopUnsubscribeHandles.forEach((unsubscribe) => unsubscribe());
    loopUnsubscribeHandles = [];
    _moduleEventBus = null; // Clear references
    moduleDispatcher = null; // Clear the dispatcher on cleanup

    // Clear cost generation components
    _costDataManager = null;
    _pathFinder = null;

    // Clear window references
    if (typeof window !== 'undefined') {
      delete window.loops;
      delete window.costDataManager;
    }

    // Call dispose on loopStateSingleton if it exists
    if (
      loopStateSingleton &&
      typeof loopStateSingleton.dispose === 'function'
    ) {
      log('info', '[Loops Module] Disposing LoopState singleton.');
      loopStateSingleton.dispose();
    }
  };
}

// Export singletons/instances if needed (avoid if possible)
// export { loopStateSingleton }; // Already exported by its own file
