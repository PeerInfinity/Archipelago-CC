// loopUI.js - UI for the Loop mode
import { subscribeWithReplay } from '../../app/core/eventBus.js';
import { stateManagerProxySingleton as stateManager } from '../stateManager/index.js'; // <<< Re-added import
import loopState from './loopStateSingleton.js';
import commonUI from '../commonUI/index.js';
import panelManagerInstance from '../../app/core/panelManager.js'; // Changed from panelManagerSingleton.js
import discoveryStateSingleton from '../discovery/singleton.js';
import { toldPlaceName, toldQueueEntry } from '../discovery/nameGate.js';
import {
  levelFromXP,
  xpForNextLevel,
  proposedLinearReduction,
  applyRegionXpCostEffect,
} from './xpFormulas.js';
import {
  DEFAULT_REGION_COST,
  DEFAULT_LOCATION_COST,
} from './costDataManager.js';
import {
  START_REGION_MOVE_COST,
} from '../shared/procgen/loopCostGenerator.js';
import settingsManager from '../../app/core/settingsManager.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { DisplaySettingsManager } from './displaySettingsManager.js';
import { customActionBaseCost, customActionDefaultCost, customActionLabel, customActionXpDiscounts } from '../shared/procgen/loopCustomActions.js';
import { poolOfWorld, poolWord, queueProgressText } from '../resourceChannels/poolName.js';
import { ExpansionStateManager } from './expansionStateManager.js';
import { LoopRenderer } from './loopRenderer.js';
import { EventCoordinator } from './eventCoordinator.js';
import { LoopBlockBuilder } from './loopBlockBuilder.js';
import { planOf } from './redrawHold.js';
import { getGameStateAPI, getLoopsModuleDispatcher, getCostDataManager, getModuleEventBus } from './index.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { getSlotRulesPending, showRulesPendingNotice, clearRulesPendingNotice } from '../commonUI/rulesPendingNotice.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('loopUI', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[loopUI] ${message}`, ...data);
  }
}

// import { logger } from '../../app/core/logger.js';

/** What the Loops panel says of a Bot stop whose game names a cause (`procgenCore/playbackEvents.js`; ⚖ the maintainer 2026-12-26, be6a84b2). */
const BOT_STOP_WORDS = new Map([
  ['notRunning', 'The game is not running yet. Open the Flash Panel, and press ▶ Start there if you see it.'],
  ['noWay', 'It found no way. You may need an item first. You can also try it yourself: choose Manual in its block.'],
]);

export class LoopUI {
  constructor(container, componentState) {
    // MODIFIED: GL constructor
    this.container = container; // ADDED
    this.componentState = componentState; // ADDED

    Object.defineProperty(this, 'eventBus', { get: () => getModuleEventBus(), configurable: true });

    // UI state
    this.regionsInQueue = new Set(); // Track which regions have actions in the queue
    // isLoopModeActive is NOT stored here anymore — it lives on gameState
    // (so substrates/timer read it without coupling to loops). Exposed
    // below as a read-only getter; the only writer is toggleLoopMode().
    this.repeatExploreStates = new Map(); // Map to track repeat explore checkbox states per region
    this.settingsUnsubscribe = null; // Add property

    // Discovery mode state (mirrors RegionUI pattern)
    this.isDiscoveryModeActive = false;
    this.discoverySettings = {
      undiscoveredDisplay: 'hidden',
      clickDiscoversLocation: true,
      clickDiscoversRegion: false,
      disableLocationCheckUI: false,
      showUndiscoveredDetails: false,
      showUndiscoveredRegionNames: false
    };

    // Animation state
    this._animationFrameId = null;
    this._lastUpdateTime = 0;

    // Initialization state flags
    this.structureBuilt = false; // Track if initial DOM structure is built

    // GameState API (will be set during initialization)
    this.gameStateAPI = null;

    // Create the loop block builder for rendering region blocks
    this.loopBlockBuilder = new LoopBlockBuilder(this);

    // Create managers
    this.displaySettings = new DisplaySettingsManager(settingsManager, null); // rootElement will be set later
    this.expansionState = new ExpansionStateManager();
    this.loopRenderer = null; // Will be initialized after rootElement is created

    // --- Create root element ---
    this.rootElement = this.createRootElement(); // Create root element
    this.loopRegionsArea = this.rootElement.querySelector('#loop-regions-area'); // Cache reference
    this.loopTopControlsContainer =
      this.rootElement.querySelector('.loop-controls'); // Cache controls container

    this.container.element.appendChild(this.rootElement); // ADDED: Append to GL container

    // Set rootElement for DisplaySettingsManager now that it's created
    this.displaySettings.rootElement = this.rootElement;

    // Initialize LoopRenderer with callback to loopBlockBuilder.buildRegionBlock
    this.loopRenderer = new LoopRenderer(
      this.expansionState,
      this.displaySettings,
      this.rootElement,
      this.loopBlockBuilder.buildRegionBlock.bind(this.loopBlockBuilder),
      this // Pass loopUI instance for accessing structureBuilt flag
    );

    // Initialize EventCoordinator
    this.eventCoordinator = new EventCoordinator(this.eventBus, this);

    // --- Moved Listener Attachment ---
    // Event listener attachment is now deferred to attachInternalListeners()
    // _attachControlEventListeners() is renamed and moved

    // Attach event listeners for loop state changes
    this.subscribeToEvents();
    this.subscribeToSettings(); // Subscribe to settings

    // Set up animation frame for continuous UI updates
    this._startAnimationLoop();

    // Defer full initialization until app is ready
    const readyHandler = (eventPayload) => {
      log('info', 
        '[LoopUI] Received app:readyForUiDataLoad. Initializing panel.'
      );
      this.initialize(); // This will call buildInitialStructure and attachInternalListeners
      this.eventBus.unsubscribe('app:readyForUiDataLoad', readyHandler);
    };
    // ⛓ late-panel-setup: a panel created after boot gets the payload it missed, once.
    subscribeWithReplay(this.eventBus, 'app:readyForUiDataLoad', readyHandler);

    this.container.on('destroy', () => {
      // ADDED: Ensure cleanup
      this.onPanelDestroy();
    });
  }

  // <<< Add Subscription Logic >>>
  subscribeToSettings() {
    if (this.settingsUnsubscribe) {
      this.settingsUnsubscribe();
    }
    this.settingsUnsubscribe = this.eventBus.subscribe(
      'settings:changed',
      async ({ key, value }) => {
        // Delegate to DisplaySettingsManager. Async so we can await
        // the reload that fires for wildcard ('*') events — needed
        // because the keepFocused mirror below reads the fresh value
        // after the cache is updated.
        const settingsUpdated = await this.displaySettings.handleSettingsChanged({ key, value });
        if (settingsUpdated) {
          log('info', 'LoopUI reacting to settings change:', key);
          // Mirror keepFocused into loopState so isFocusLocked reflects
          // changes made via the global settings panel (the inline
          // checkbox already pushes through its handler).
          if (key === 'moduleSettings.loops.keepFocused' || key === '*') {
            const v = this.displaySettings.getSetting('keepFocused');
            if (v !== undefined) loopState.keepFocused = !!v;
          }
          // Mirror defaultBlockMode so getBlockMode reflects changes made
          // via the global settings panel (the inline select pushes
          // through its own handler).
          if (key === 'moduleSettings.loops.defaultBlockMode' || key === '*') {
            const v = this.displaySettings.getSetting('defaultBlockMode');
            if (v !== undefined) loopState.defaultBlockMode = v;
          }
          // Mirror autoSwitchToPlaybackAfterRecord onto loopState (the
          // Record finalize path reads it directly).
          if (key === 'moduleSettings.loops.autoSwitchToPlaybackAfterRecord' || key === '*') {
            const v = this.displaySettings.getSetting('autoSwitchToPlaybackAfterRecord');
            if (v !== undefined) loopState.autoSwitchToPlaybackAfterRecord = !!v;
          }
          this.renderLoopPanel(); // Re-render panel when setting changes
        }
      }
    );
  }

  /**
   * Load discovery settings from settingsManager
   */
  async loadDiscoverySettings() {
    try {
      this.discoverySettings.undiscoveredDisplay = await settingsManager.getSetting(
        'moduleSettings.discovery.undiscoveredDisplay', 'hidden'
      );
      this.discoverySettings.clickDiscoversLocation = await settingsManager.getSetting(
        'moduleSettings.discovery.clickDiscoversLocation', true
      );
      this.discoverySettings.clickDiscoversRegion = await settingsManager.getSetting(
        'moduleSettings.discovery.clickDiscoversRegion', false
      );
      this.discoverySettings.disableLocationCheckUI = await settingsManager.getSetting(
        'moduleSettings.discovery.disableLocationCheckUI', false
      );
      this.discoverySettings.showUndiscoveredDetails = await settingsManager.getSetting(
        'moduleSettings.discovery.showUndiscoveredDetails', false
      );
      this.discoverySettings.showUndiscoveredRegionNames = await settingsManager.getSetting(
        'moduleSettings.discovery.showUndiscoveredRegionNames', false
      );
      this.isDiscoveryModeActive = await settingsManager.getSetting(
        'moduleSettings.discovery.enableDiscoveryMode', false
      );
      log('info', '[LoopUI] Discovery settings loaded');
    } catch (error) {
      log('error', '[LoopUI] Error loading discovery settings:', error);
    }
  }

  createRootElement() {
    const element = document.createElement('div');
    element.classList.add('loop-panel-container', 'panel-container');
    element.style.display = 'flex';
    element.style.flexDirection = 'column';
    element.style.height = '100%';

    // Recreate the structure, including controls that were previously in index.html
    // IMPORTANT: Ensure unique IDs if these controls exist elsewhere
    element.innerHTML = `
        <div class="control-group loop-controls" style="padding: 0.5rem; border-bottom: 1px solid #666; flex-shrink: 0;">
            <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
              <div class="controls-header" style="cursor: pointer; user-select: none; display: flex; align-items: center; padding: 5px 10px; border: 1px solid #555; border-radius: 4px; margin-right: 6px;">
                <span class="collapse-indicator" style="margin-right: 5px; transition: transform 0.3s; transform: rotate(-90deg);">▼</span>
                <span style="font-weight: bold;">Controls</span>
              </div>
              <button id="loop-ui-toggle-pause" class="button" disabled title="Start running the queue">Pause</button>
              <button id="loop-ui-step" class="button" disabled title="Run the next queued action, then pause">Step</button>
              <button id="loop-ui-clear-queue" class="button" disabled title="Remove all queued actions, including movement entries, return to the start region and start a new loop">Clear Queue</button>
              <button id="loop-ui-expand-collapse-all" class="button" title="Expand or collapse all region blocks">Expand All</button>
              <button id="loop-ui-compact-view" class="button" title="Toggle a denser view of the action queue">Compact View</button>
            </div>
            <div class="controls-content" style="display: none; margin-top: 8px;">
              <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px; margin-bottom: 8px;">
                <div class="speed-controls">
                  <label for="loop-ui-game-speed">Speed:</label>
                  <input type="range" id="loop-ui-game-speed" min="0.5" max="1000" step="0.5" value="100" />
                  <input type="number" id="loop-ui-speed-value" min="0.1" max="1000" step="0.5" value="100" style="width: 60px;" />x
                </div>
                <label class="instant-mode-label"><input type="checkbox" id="loop-ui-toggle-instant" /> Instant</label>
                <label class="auto-restart-label"><input type="checkbox" id="loop-ui-toggle-auto-restart" /> Auto-restart when queue complete</label>
                <label class="auto-resume-label"><input type="checkbox" id="loop-ui-toggle-auto-resume" /> Auto-resume on new action</label>
                <label class="auto-remove-label"><input type="checkbox" id="loop-ui-toggle-auto-remove" /> Auto-remove completed actions</label>
                <label class="keep-focused-label" title="Suppress substrate panel activation while the queue is running"><input type="checkbox" id="loop-ui-toggle-keep-focused" /> Keep this panel focused</label>
              </div>
              <!--
                Procgen-only group. Every control below drives the per-block
                mode system (see docs/json/developer/procgen/loop-recording.md),
                which only exists where a region has a substrate: an AP-native
                region offers no mode row at all (loopBlockBuilder.getModeOffers),
                so these are inert in a plain world. Kept contiguous under one
                id so a later redesign can hide the whole group with one
                predicate — do NOT move controls in or out without checking
                that they're genuinely block-mode-only.
              -->
              <div id="loops-procgen-controls" class="loops-procgen-controls" style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; padding-top: 6px; border-top: 1px solid #555;">
                <span class="procgen-controls-header" style="font-weight: bold; margin-right: 4px;" title="These controls apply to procgen worlds with block recording">Block recording (procgen worlds):</span>
                <label class="default-block-mode-label" title="Mode given to a region block that has no mode set yet. Record parks it for hand-play and captures what you do (then auto-switches to Playback); Manual parks it without capturing; Playback runs it automatically. A substrate that can't record falls back to Manual.">Default block mode: <select id="loop-ui-default-block-mode">
                  <option value="record">Record</option>
                  <option value="playback">Playback</option>
                  <option value="manual">Manual</option>
                </select></label>
                <label class="set-all-mode-label" title="Set every current block that supports it to this mode.">Set all blocks: <select id="loop-ui-set-all-mode">
                  <option value="">—</option>
                  <option value="manual">Manual</option>
                  <option value="record">Record</option>
                  <option value="playback">Playback</option>
                  <option value="bot">Bot</option>
                </select></label>
                <label class="set-all-instant-label" title="Turn the Instant toggle on or off for every current block whose substrate supports it. Instant runs a Playback/Bot block headlessly in one frame.">Set all Instant: <select id="loop-ui-set-all-instant">
                  <option value="">—</option>
                  <option value="on">On</option>
                  <option value="off">Off</option>
                </select></label>
                <label class="auto-switch-playback-label" title="After a block is recorded, switch it to Playback so the next loop replays the fresh recording."><input type="checkbox" id="loop-ui-auto-switch-playback" /> Auto-switch to Playback after recording</label>
                <label class="ask-before-delete-label"><input type="checkbox" id="loop-ui-ask-before-delete" /> Ask before deleting a saved queue</label>
              </div>
              <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px; margin-bottom: 8px;">
                <button id="loop-ui-save-state" class="button" title="Save the current game state to local storage">Save Game</button>
                <button id="loop-ui-load-state" class="button" title="Load the previously saved game state from local storage">Load Game</button>
                <button id="loop-ui-export-state" class="button" title="Download the current game state as a JSON file">Export</button>
                <label for="loop-ui-state-import" class="button" title="Load a game state from a JSON file">Import</label>
                <input type="file" id="loop-ui-state-import" class="hidden" accept=".json" />
                <button id="loop-ui-hard-reset" class="button" data-pool-title="Clear all progress: queue, {pool}, XP, and discovery (asks to confirm)" title="Clear all progress: queue, mana, XP, and discovery (asks to confirm)">Hard Reset</button>
                <button id="loop-ui-toggle-loop-mode" class="button" title="Enter or exit Loop mode">Enter Loop Mode</button>
              </div>
              <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">
                <button id="loop-ui-toggle-restart" class="button" disabled data-pool-title="Restart the queue from the beginning, refill {pool}, and run" title="Restart the queue from the beginning, refill mana, and run">Restart</button>
                <button id="loop-ui-clear-explore" class="button" title="Remove all explore actions from the queue">Clear Explore Actions</button>
              </div>
            </div>
        </div>
        <div id="loop-fixed-area" class="loop-fixed-area" style="flex-shrink: 0;">
            <!-- Mana bar and current action display will go here -->
        </div>
        <div id="loop-feedback-banner" class="loop-feedback-banner" style="display: none; flex-shrink: 0; padding: 6px 10px; background: #3a2a2a; color: #f0d0a0; border-bottom: 1px solid #553; font-size: 12px;"></div>
        <div id="loop-state-banner" class="loop-state-banner" style="display: none; flex-shrink: 0; padding: 6px 10px; background: #2a3a2a; color: #d0f0c0; border-bottom: 1px solid #355; font-size: 12px;"></div>
        <div id="loop-playback-stopped" class="loop-playback-stopped" style="display: none; flex-shrink: 0; padding: 6px 10px; background: #3a2a2a; color: #f0d0a0; border-bottom: 1px solid #553; font-size: 12px;"><span></span> <button type="button" class="button">Record next time</button></div>
        <div id="loop-regions-area" class="loop-regions-area" style="flex-grow: 1; overflow-y: auto; min-height: 0;">
            <!-- Scrollable region/action list -->
        </div>
    `;
    return element;
  }

  // --- NEW Method to attach listeners AFTER element is in DOM ---
  /**
   * Attaches event listeners to the internal controls of the LoopUI panel.
   * Should be called by PanelManager after the root element is appended.
   */
  attachInternalListeners() {
    log('info', 'LoopUI: Attaching internal listeners...');
    if (!this.rootElement) {
      log('error', 'LoopUI: Cannot attach listeners, rootElement is missing.');
      return;
    }

    // --- Use this.rootElement.querySelector ---
    const querySelector = (selector) =>
      this.rootElement.querySelector(selector);

    const attachButtonHandler = (buttonId, handler) => {
      const button = querySelector(`#${buttonId}`);
      if (button) {
        // Clear existing listeners before adding new ones
        const newButton = button.cloneNode(true);
        button.parentNode.replaceChild(newButton, button);
        newButton.addEventListener('click', handler.bind(this)); // Bind 'this' correctly
        return newButton;
      } else {
        log('warn', 
          `LoopUI: Button with ID #${buttonId} not found in rootElement.`
        );
      }
      return null;
    };

    // Collapsible controls header
    const controlsHeader = querySelector('.controls-header');
    const controlsContent = querySelector('.controls-content');
    const collapseIndicator = querySelector('.collapse-indicator');
    if (controlsHeader && controlsContent && collapseIndicator) {
      controlsHeader.addEventListener('click', () => {
        const isCollapsed = controlsContent.style.display === 'none';
        controlsContent.style.display = isCollapsed ? '' : 'none';
        collapseIndicator.style.transform = isCollapsed ? 'rotate(0deg)' : 'rotate(-90deg)';
      });
    }

    // --- Attach Listeners using NEW IDs ---
    attachButtonHandler('loop-ui-toggle-loop-mode', () => {
      // Always use the event for consistency
      this.eventBus.publish('loops:setLoopMode', { action: 'toggle' });
    });

    attachButtonHandler('loop-ui-toggle-pause', function () {
      const state = loopState.getProcessingState();
      if (state === 'running') {
        loopState.setPaused(true);   // Pause → paused
      } else {
        loopState.setPaused(false);  // Start or Resume → running
      }
      // Button update is handled by the loopState:pauseStateChanged event
    });

    attachButtonHandler('loop-ui-step', () => {
      // Dispatch by current state: in completed/waiting with no further
      // actions, the button is the "Reset" variant — return to the
      // start of the queue and land paused. Otherwise, run one action.
      const queueLen = loopState.getActionQueue?.()?.length ?? 0;
      const idx = loopState.currentActionIndex ?? 0;
      const state = loopState.getProcessingState();
      const isResetVariant =
        (state === 'completed' || state === 'waiting') && queueLen <= idx;
      if (isResetVariant) {
        loopState.restartFromStart({ autoStart: false });
      } else {
        loopState.step();
      }
      // _updatePauseButtonState reflects the resulting state when
      // loopState fires pauseStateChanged.
    });

    attachButtonHandler('loop-ui-toggle-restart', this._handleRestartClick);

    const autoRestartCheckbox = querySelector('#loop-ui-toggle-auto-restart');
    const autoResumeCheckbox = querySelector('#loop-ui-toggle-auto-resume');

    if (autoRestartCheckbox) {
      autoRestartCheckbox.checked = loopState.autoRestartQueue;
      autoRestartCheckbox.addEventListener('change', async () => {
        const newState = autoRestartCheckbox.checked;
        loopState.setAutoRestartQueue(newState);
        await this.displaySettings.setSetting('autoRestart', newState, true);
        // Mutually exclusive: disable auto-resume when auto-restart is enabled
        if (newState && loopState.autoResumeOnNewAction) {
          loopState.setAutoResumeOnNewAction(false);
          await this.displaySettings.setSetting('autoResumeOnNewAction', false, true);
          if (autoResumeCheckbox) autoResumeCheckbox.checked = false;
        }
      });
    }

    if (autoResumeCheckbox) {
      autoResumeCheckbox.checked = loopState.autoResumeOnNewAction;
      autoResumeCheckbox.addEventListener('change', async () => {
        const newState = autoResumeCheckbox.checked;
        loopState.setAutoResumeOnNewAction(newState);
        await this.displaySettings.setSetting('autoResumeOnNewAction', newState, true);
        // Mutually exclusive: disable auto-restart when auto-resume is enabled
        if (newState && loopState.autoRestartQueue) {
          loopState.setAutoRestartQueue(false);
          await this.displaySettings.setSetting('autoRestart', false, true);
          if (autoRestartCheckbox) autoRestartCheckbox.checked = false;
        }
      });
    }

    const autoRemoveCheckbox = querySelector('#loop-ui-toggle-auto-remove');
    if (autoRemoveCheckbox) {
      autoRemoveCheckbox.checked = loopState.autoRemoveCompleted;
      autoRemoveCheckbox.addEventListener('change', async () => {
        const newState = autoRemoveCheckbox.checked;
        loopState.setAutoRemoveCompleted(newState);
        await this.displaySettings.setSetting('autoRemoveCompleted', newState, true);
      });
    }

    const keepFocusedCheckbox = querySelector('#loop-ui-toggle-keep-focused');
    if (keepFocusedCheckbox) {
      keepFocusedCheckbox.checked = !!loopState.keepFocused;
      keepFocusedCheckbox.addEventListener('change', async () => {
        const newState = keepFocusedCheckbox.checked;
        loopState.keepFocused = newState;
        await this.displaySettings.setSetting('keepFocused', newState, true);
      });
    }

    // Persistent state banner for manual mode, on the queue and off it.
    // Distinct from the transient clickIgnored banner above — these
    // states persist until the loop resets, the queue goes on, or
    // the manual entry is resolved (manualEntered → manualResumed).
    if (!this._stateBannerUnsubscribes) {
      this._stateBannerUnsubscribes = [];
      const stateBannerEl = querySelector('#loop-state-banner');
      let handPlayLine = null; // what the line about hand play was made from, while it is the one that stands
      let stopLine = false; // does a line stand that ends when the queue goes on?
      const showStateBanner = (text, kind) => {
        handPlayLine = null;
        stopLine = false;
        if (!stateBannerEl) return;
        stateBannerEl.textContent = text;
        stateBannerEl.style.background = kind === 'warn' ? '#3a2a2a' : '#2a3a2a';
        stateBannerEl.style.color = kind === 'warn' ? '#f0d0a0' : '#d0f0c0';
        stateBannerEl.style.borderBottomColor = kind === 'warn' ? '#553' : '#355';
        stateBannerEl.style.display = 'block';
      };
      const hideStateBanner = () => {
        handPlayLine = null;
        stopLine = false;
        if (!stateBannerEl) return;
        stateBannerEl.style.display = 'none';
      };
      const byHand = (how, regionName) => {
        const room = toldPlaceName(regionName);
        if (how === 'manual') return `Manual region — play ${room} by hand`;
        if (how === 'record') return `Recording ${room} — play it by hand`;
        const why = loopState.cannotRecordWhy(regionName);
        return `Not recording ${room}${why ? `: ${why}` : ''} — play it by hand`;
      };
      const panelName = (type) => centralRegistry.panelComponents?.get?.(type)?.moduleInfo?.title ?? type; // as Quick Launch names it
      const openPanelToPlay = (regionName) => {
        const panel = loopState.closedPanelOf?.(regionName);
        return panel ? ` Open the ${panelName(panel)} panel in Quick Launch to play it.` : '';
      };
      const onManualEntered = ({ regionName, expectedNextRegion, manualRegion }) => {
        const exitText = expectedNextRegion
          ? `exit to ${toldPlaceName(expectedNextRegion, loopState.blockNameOf(expectedNextRegion))} to resume the queue`
          : 'cross an exit';
        const how = loopState.handPlay();
        if (manualRegion && !how) { // its recording plays
          hideStateBanner();
          return;
        }
        showStateBanner(
          manualRegion
            ? `${byHand(how, regionName)}; ${exitText} (any other exit skips to the next queue entry that fits, if there is one).${openPanelToPlay(regionName)}`
            : `Manual mode — finish in the ${toldPlaceName(regionName, loopState.blockNameOf(regionName))} panel (run out of ${poolWord()} or cross an exit).`,
          'info',
        );
        if (manualRegion) handPlayLine = { regionName, expectedNextRegion, manualRegion };
      };
      const onCanRecordChanged = () => { if (handPlayLine) onManualEntered(handPlayLine); };
      const onPlaybackStopped = ({ region, expectedNextRegion }) => onManualEntered({ regionName: region, expectedNextRegion, manualRegion: true });
      const onManualResumed = () => {
        hideStateBanner();
      };
      // The skip to a later entry is told by the 5-second line below; this one stays while no entry fits.
      const onQueueLeftPlan = ({ actualRegion, goesOnIn }) => {
        if (goesOnIn) return;
        const start = loopState.handPlay() ? `Play ${toldPlaceName(actualRegion, loopState.blockNameOf(actualRegion))} by hand; the` : 'The';
        showStateBanner(
          `No later queue entry fits here. ${start} queue continues when you reach a room that fits a later entry. Restart begins a new loop.`,
          'warn',
        );
      };
      const onLoopReset = () => {
        hideStateBanner();
      };
      // ActionNodes design §3: a start-gate refusal stops the queue; say
      // which entry and why. The next loop reset clears it.
      const onActionRefused = ({ label, region, reason }) => {
        showStateBanner(
          `Loop queue stopped — ${label ?? 'an action'} in ${region ?? 'this region'} was refused: ${reason ?? 'no reason given'}. `
          + 'Fix the queue (or reset the loop) and press Start.',
          'warn',
        );
        stopLine = true;
      };
      const startButton = () => (loopState.getProcessingState() === 'paused' ? 'Resume' : 'Start');
      // ⚖ the maintainer 2026-12-26 (65a1d37d, be6a84b2): these words. A game names a cause, never the words.
      const onBotStopped = ({ region, label, cause }) => {
        const why = BOT_STOP_WORDS.get(cause) ?? 'Perhaps something there is still closed.';
        showStateBanner(`The queue stopped: the Bot could not finish "${label}" in ${toldPlaceName(region, loopState.blockNameOf(region))}. ${why} Press ${startButton()} to try again.`, 'warn');
        stopLine = true;
      };
      const onManaRanOut = () => {
        showStateBanner(`The ${poolWord()} ran out, so a new loop started. Press ${startButton()} to go on.`, 'warn');
        stopLine = true;
      };
      const onPanelMissing = ({ panel }) => {
        showStateBanner(`The queue waits for the ${panelName(panel)} panel, which is closed. Open it in Quick Launch, then press Restart (under Controls).`, 'warn');
        stopLine = true;
      };
      // The queue goes on (Start, Resume, Step), or the entry it waited for is done: a line about its stop is over.
      const onQueueGoesOn = (data) => {
        if (stopLine && (data?.processingState === undefined || data.processingState === 'running')) hideStateBanner();
      };
      for (const [event, handler] of [['loops:botStopped', onBotStopped], ['loops:panelMissing', onPanelMissing], ['loops:manaRanOut', onManaRanOut],
        ['loopState:pauseStateChanged', onQueueGoesOn], ['loopState:actionCompleted', onQueueGoesOn]]) {
        this.eventBus.subscribe(event, handler);
        this._stateBannerUnsubscribes.push(() => this.eventBus.unsubscribe?.(event, handler));
      }
      this.eventBus.subscribe('loops:actionRefused', onActionRefused);
      this._stateBannerUnsubscribes.push(
        () => this.eventBus.unsubscribe?.('loops:actionRefused', onActionRefused),
      );
      this.eventBus.subscribe('loopState:manualEntered', onManualEntered);
      this.eventBus.subscribe('loops:playbackStopped', onPlaybackStopped);
      this.eventBus.subscribe('loops:canRecordChanged', onCanRecordChanged);
      this.eventBus.subscribe('loopState:manualResumed', onManualResumed);
      this.eventBus.subscribe('loopState:queueLeftPlan', onQueueLeftPlan);
      this.eventBus.subscribe('loopState:loopReset', onLoopReset);
      this._stateBannerUnsubscribes.push(
        () => this.eventBus.unsubscribe?.('loopState:manualEntered', onManualEntered),
        () => this.eventBus.unsubscribe?.('loops:playbackStopped', onPlaybackStopped),
        () => this.eventBus.unsubscribe?.('loops:canRecordChanged', onCanRecordChanged),
        () => this.eventBus.unsubscribe?.('loopState:manualResumed', onManualResumed),
        () => this.eventBus.unsubscribe?.('loopState:queueLeftPlan', onQueueLeftPlan),
        () => this.eventBus.unsubscribe?.('loopState:loopReset', onLoopReset),
      );
    }

    // The line about a recording that stopped before the exit, read from loopState whenever that can have changed.
    if (!this._playbackStoppedUnsubscribe) {
      querySelector('#loop-playback-stopped button')?.addEventListener('click', () => {
        const stopped = loopState.stoppedPlayback();
        if (stopped) loopState.setBlockMode(stopped.region, stopped.instance, 'record');
        this.renderLoopPanel();
      });
      const show = () => this._showPlaybackStopped();
      const offs = ['loops:playbackStopped', 'loops:canRecordChanged', 'loopState:manualEntered', 'loopState:manualResumed',
        'loopState:queueLeftPlan', 'loopState:loopReset'].map((event) => this.eventBus.subscribe(event, show));
      this._playbackStoppedUnsubscribe = () => offs.forEach((off) => off?.());
    }

    // Show a transient banner for loops:clickIgnored. Fires when a
    // substrate-panel click is dropped because the click's region
    // doesn't match the loops queue's current end region.
    if (!this._clickIgnoredUnsubscribe) {
      const bannerEl = querySelector('#loop-feedback-banner');
      let skipLine = null, recordingLine = null, beforeSkip = '';
      const showFeedback = this._showFeedback = (message) => {
        if (!bannerEl) return;
        bannerEl.textContent = message;
        bannerEl.style.display = 'block';
        clearTimeout(this._clickIgnoredHideTimeout);
        this._clickIgnoredHideTimeout = setTimeout(() => {
          bannerEl.style.display = 'none';
        }, 5000);
      };
      const handler = ({ kind, regionName, expectedRegion, reason }) => {
        if (!bannerEl) return;
        const kindLabel = {
          exit: 'exit click',
          location: 'location check',
          move: 'region move',
          explore: 'explore',
        }[kind] ?? 'action';
        let message;
        if (reason && reason !== 'wrongRegion') {
          // M3b strict action gate: performing is only possible while the
          // queue is parked on a matching Manual/Record block. Hint at the
          // authoring path (planning clicks) for the empty-queue bootstrap.
          const reasonText = {
            emptyQueue: 'the queue is empty',
            notStarted: 'the queue is not running',
            playingRoom: 'the queue is playing this room',
            playingOtherRoom: `the queue is playing ${expectedRegion ? this.loopBlockBuilder.blockName(expectedRegion).displayName : 'another room'}`,
            queueCompleted: 'the queue has completed',
            paused: 'the queue is paused',
          }[reason] ?? 'no Manual/Record block is parked here';
          message =
            `Blocked ${kindLabel} in ${toldPlaceName(regionName)}: ${reasonText}. ` +
            `In loop mode you can act only while parked on a Manual or Record block — ` +
            `build the queue with planning clicks (the Region Graph, or "In Loop mode" at the top of a panel) and press Start.`;
        } else {
          const expectedText = expectedRegion
            ? (reason === 'wrongRegion'
              ? `the parked block is in ${toldPlaceName(expectedRegion)}`
              : `the queue ends in ${toldPlaceName(expectedRegion)}`)
            : 'the queue has no region yet';
          message =
            `Ignored ${kindLabel}: clicked in ${toldPlaceName(regionName)}, but ${expectedText}. ` +
            `Queue a regionMove to ${toldPlaceName(regionName)} first, or set "In Loop mode" at the top of the Locations, Exits or Regions panel to "Rebuild the Loops queue up to it" and click there.`;
        }
        showFeedback(message);
      };
      // A Record block left by a click in a panel. In this line, not the state banner: the next parked block writes there.
      const onRecordingNotSaved = ({ region, instance, why }) => {
        recordingLine = `Recording of ${this.loopBlockBuilder.blockName(region, instance).displayName} not saved: ${why}.`;
        showFeedback(recordingLine);
      };
      const onRecordingNotStored = ({ region, instance }) => {
        const name = this.loopBlockBuilder.blockName(region, instance).displayName;
        recordingLine = `The browser's storage is full: the recording of ${name} is kept only until you reload the page. Delete saved queues to free some space.`;
        showFeedback(recordingLine);
      };
      const unsubscribes = [
        this.eventBus.subscribe('loops:clickIgnored', handler),
        this.eventBus.subscribe('loops:recordingNotSaved', onRecordingNotSaved),
        this.eventBus.subscribe('loops:recordingNotStored', onRecordingNotStored),
        this.eventBus.subscribe('loopState:queueLeftPlan', ({ goesOnIn, reason }) => {
          if (goesOnIn) {
            // The same way out can have ended a recording, told just before: that line stays, in front of this one.
            beforeSkip = bannerEl?.style.display === 'block' && bannerEl.textContent === recordingLine ? `${recordingLine} ` : '';
            showFeedback(`${beforeSkip}The queue skipped to ${toldPlaceName(goesOnIn, loopState.blockNameOf(goesOnIn))}: ${{ botUnexpectedRegion: 'the bot', recordingLeft: 'the recording' }[reason] ?? 'you'} left by another exit.`);
            skipLine = bannerEl?.textContent;
          } else if (bannerEl && bannerEl.textContent === skipLine) {
            // it no longer holds; the line about a recording stays
            if (beforeSkip) bannerEl.textContent = recordingLine; else bannerEl.style.display = 'none';
          }
        }),
      ];
      this._clickIgnoredUnsubscribe = () => unsubscribes.forEach((off) => off?.());
    }

    attachButtonHandler('loop-ui-expand-collapse-all', function () {
      const button = querySelector('#loop-ui-expand-collapse-all');
      if (!button) return;
      if (button.textContent === 'Expand All') {
        this.expandAllRegions();
      } else {
        this.collapseAllRegions();
      }
    });

    attachButtonHandler('loop-ui-compact-view', function () {
      if (!this.loopRenderer) return;
      const isCompact = this.loopRenderer.toggleCompactView();
      const button = querySelector('#loop-ui-compact-view');
      if (button) {
        button.textContent = isCompact ? 'Normal View' : 'Compact View';
      }
      this.renderLoopPanel();
    });

    attachButtonHandler('loop-ui-clear-queue', this._handleClearQueueClick);

    attachButtonHandler('loop-ui-save-state', this._handleSaveStateClick);

    attachButtonHandler('loop-ui-load-state', this._handleLoadStateClick);

    attachButtonHandler('loop-ui-export-state', this._exportState);

    attachButtonHandler('loop-ui-hard-reset', this._handleHardResetClick);

    attachButtonHandler('loop-ui-clear-explore', this._handleClearExploreClick);

    // Import button and file input
    // Use querySelector to find the label acting as a button
    const importLabelButton = querySelector(
      'label[for="loop-ui-state-import"]'
    );
    const fileInput = querySelector('#loop-ui-state-import');
    if (importLabelButton && fileInput) {
      // Clone the label and input to remove old listeners
      const newImportLabel = importLabelButton.cloneNode(true);
      const newFileInput = fileInput.cloneNode(true);

      // Replace the old elements with the new ones
      importLabelButton.parentNode.replaceChild(
        newImportLabel,
        importLabelButton
      );
      fileInput.parentNode.replaceChild(newFileInput, fileInput);

      // Add click listener to the new label
      newImportLabel.addEventListener('click', () => newFileInput.click());

      // Add change listener to the new file input
      newFileInput.addEventListener('change', (event) => {
        if (event.target.files && event.target.files.length > 0) {
          this._importState(event.target.files[0]);
        }
        // Reset the input value to allow importing the same file again
        newFileInput.value = '';
      });
    } else {
      log('warn', 'LoopUI: Import label/button or file input not found.');
    }

    // Game speed slider and input box
    const speedSlider = querySelector('#loop-ui-game-speed');
    const speedInput = querySelector('#loop-ui-speed-value');
    if (speedSlider && speedInput) {
      const newSpeedSlider = speedSlider.cloneNode(true);
      speedSlider.parentNode.replaceChild(newSpeedSlider, speedSlider);
      newSpeedSlider.max = 1000;
      newSpeedSlider.value = loopState.gameSpeed;
      speedInput.value = loopState.gameSpeed;
      newSpeedSlider.addEventListener('input', async () => {
        const speed = parseFloat(newSpeedSlider.value);
        loopState.setGameSpeed(speed);
        speedInput.value = loopState.gameSpeed;
        // Persist speed setting via DisplaySettingsManager
        await this.displaySettings.setSetting('defaultSpeed', speed, true);
      });
      speedInput.addEventListener('change', async () => {
        const speed = parseFloat(speedInput.value) || 100;
        loopState.setGameSpeed(speed);
        speedInput.value = loopState.gameSpeed;
        newSpeedSlider.value = loopState.gameSpeed;
        await this.displaySettings.setSetting('defaultSpeed', loopState.gameSpeed, true);
      });
    } else {
      log('warn', 'LoopUI: Speed slider or speed input not found.');
    }

    // Instant mode checkbox
    const instantCheckbox = querySelector('#loop-ui-toggle-instant');
    if (instantCheckbox) {
      const currentSpeedSlider = querySelector('#loop-ui-game-speed');
      const currentSpeedInput = querySelector('#loop-ui-speed-value');
      instantCheckbox.checked = loopState.instantMode;
      if (currentSpeedSlider) {
        currentSpeedSlider.disabled = loopState.instantMode;
      }
      if (currentSpeedInput) {
        currentSpeedInput.disabled = loopState.instantMode;
      }
      instantCheckbox.addEventListener('change', async () => {
        const enabled = instantCheckbox.checked;
        loopState.setInstantMode(enabled);
        const slider = querySelector('#loop-ui-game-speed');
        const input = querySelector('#loop-ui-speed-value');
        if (slider) {
          slider.disabled = enabled;
        }
        if (input) {
          input.disabled = enabled;
        }
        await this.displaySettings.setSetting('instantMode', enabled, true);
      });
    }

    // Default-block-mode select — the mode a new block inherits when it
    // has no stored mode. Mirrored into loopState so getBlockMode reads
    // the fresh value; persisted through settingsManager.
    const defaultBlockModeSelect = querySelector('#loop-ui-default-block-mode');
    if (defaultBlockModeSelect) {
      defaultBlockModeSelect.value = loopState.defaultBlockMode || 'record';
      defaultBlockModeSelect.addEventListener('change', async () => {
        const mode = defaultBlockModeSelect.value || 'record';
        loopState.defaultBlockMode = mode;
        await this.displaySettings.setSetting('defaultBlockMode', mode, true);
        // Re-render so blocks relying on the default reflect it.
        this.renderLoopPanel();
      });
    }

    // Set-all-blocks select — applies a mode to every current block that
    // supports it, then snaps back to the placeholder (it's an action,
    // not a persisted choice).
    const setAllModeSelect = querySelector('#loop-ui-set-all-mode');
    if (setAllModeSelect) {
      setAllModeSelect.addEventListener('change', () => {
        const mode = setAllModeSelect.value;
        setAllModeSelect.value = '';
        if (!mode) return;
        loopState.setAllBlockModes(mode);
        this.renderLoopPanel();
      });
    }

    // Set-all Instant (M3): one-shot action mirroring set-all-mode. Applies
    // the flag to every current block whose substrate declares instant, then
    // snaps back to the placeholder.
    const setAllInstantSelect = querySelector('#loop-ui-set-all-instant');
    if (setAllInstantSelect) {
      setAllInstantSelect.addEventListener('change', () => {
        const choice = setAllInstantSelect.value;
        setAllInstantSelect.value = '';
        if (!choice) return;
        loopState.setAllBlockInstant(choice === 'on');
        this.renderLoopPanel();
      });
    }

    // Auto-switch-to-Playback-after-record checkbox (default ON). Mirrored
    // into loopState (the Record finalize path reads it directly).
    const autoSwitchCheckbox = querySelector('#loop-ui-auto-switch-playback');
    if (autoSwitchCheckbox) {
      autoSwitchCheckbox.checked = loopState.autoSwitchToPlaybackAfterRecord !== false;
      autoSwitchCheckbox.addEventListener('change', async () => {
        const on = !!autoSwitchCheckbox.checked;
        loopState.autoSwitchToPlaybackAfterRecord = on;
        await this.displaySettings.setSetting('autoSwitchToPlaybackAfterRecord', on, true);
      });
    }

    const askCheckbox = querySelector('#loop-ui-ask-before-delete');
    if (askCheckbox) {
      askCheckbox.checked = this.displaySettings.getSetting('askBeforeDeletingQueue') !== false;
      askCheckbox.addEventListener('change', () => this.displaySettings.setSetting('askBeforeDeletingQueue', askCheckbox.checked, true));
    }

    log('info', 'LoopUI: Internal listeners attached.');
  }

  // --- Helper handlers for button clicks ---
  _handleRestartClick() {
    try {
      // restartFromStart fires loopState:loopReset (refreshes mana and
      // action-progress-bar / action-status DOM via _handleLoopReset)
      // and loopState:queueUpdated (re-renders the action-item list,
      // including progress-value labels). pauseStateChanged refreshes
      // the pause button label. The previous incarnation patched all
      // those DOM elements manually to bridge a duplicate _resetLoop +
      // restartQueueFromBeginning call sequence; the consolidated
      // method removes that redundancy.
      loopState.restartFromStart({ autoStart: true });
    } catch (error) {
      log('error', 'Error during restart:', error);
    }
  }

  _handleClearQueueClick() {
    // clearQueue stops processing, clears the path (including
    // regionMoves), clears tracking, starts a new loop (mana filled, the
    // player at the loop start), and publishes queueUpdated.
    loopState.clearQueue();

    // Reset to idle state
    loopState.isPaused = false;
    loopState._queueCompleted = false;
    const gs = this.gameStateAPI?.getState?.();

    this.regionsInQueue.clear();
    this._updateManaDisplay(gs ? gs.currentMana : 100, gs ? gs.maxMana : 100);

    // Publish state change so button updates to "Start"
    this.eventBus.publish('loopState:pauseStateChanged', {
      isPaused: false,
      processingState: loopState.getProcessingState(),
    });
    this.renderLoopPanel();
  }

  _handleSaveStateClick() {
    loopState.saveToStorage();
    console.info('Game saved!');
  }

  _handleLoadStateClick() {
    const loaded = loopState.loadFromStorage();
    if (loaded) {
      console.info('Game loaded!');
      this.renderLoopPanel();
    } else {
      this._showFeedback?.('No saved game found.');
    }
  }

  _handleHardResetClick() {
    if (
      confirm(
        'Are you sure you want to hard reset? This will clear all progress, discovery, and XP data.'
      )
    ) {
      // Reset loopState properties
      const gs = this.gameStateAPI?.getState?.();
      if (gs) gs.regionXP = new Map();
      // An empty queue in a new loop: the path cleared, the mana full, the player at the loop start (⚖ the maintainer
      // 2026-12-21, 502494b0).
      loopState.clearQueue();

      // ADDED: Clear discovery state via its singleton
      discoveryStateSingleton.clearDiscovery();

      // Save the reset loop state (without discovery data)
      loopState.saveToStorage();

      // Clear UI specific states
      this.expansionState.clear();
      const startRegion = this.getPrimaryStartRegion();
      if (startRegion) this.expansionState.setRegionExpanded(startRegion, true, 1);
      this.regionsInQueue.clear();
      // REMOVED: this.repeatExploreStates.clear(); - Now handled by LoopState
      // Render the panel
      this.renderLoopPanel();
      // Use console.warn instead of window.consoleManager
      log('warn', 'Game has been hard reset!');
    }
  }

  /**
   * Handle Generate Costs from the inline "no cost data" prompt.
   * Uses the CostPlanner from the loopsCostDebugger module.
   */
  async _handleGenerateCostsInline() {
    const costDataManager = getCostDataManager();
    if (!costDataManager) {
      log('error', 'CostDataManager not available');
      return;
    }

    // Get CostPlanner via centralRegistry
    const getCostPlannerFn = centralRegistry.getPublicFunction('loopsCostDebugger', 'getCostPlanner');
    const costPlanner = getCostPlannerFn?.();
    if (!costPlanner) {
      log('error', 'CostPlanner not available. Is the loopsCostDebugger module loaded?');
      alert('Cost planner not available. Ensure the Loops Cost Debugger module is loaded.');
      return;
    }

    // Get sphere log
    const getSphereLogFn = centralRegistry.getPublicFunction('loopsCostDebugger', 'getSphereLog');
    const sphereLog = getSphereLogFn?.();
    if (!sphereLog || sphereLog.length === 0) {
      alert('No sphere log available. Load a game with sphere data first.');
      return;
    }

    // Show progress UI
    const progressContainer = this.rootElement.querySelector('#loop-ui-cost-progress');
    const progressLabel = this.rootElement.querySelector('#loop-ui-cost-progress-label');
    const progressBar = this.rootElement.querySelector('#loop-ui-cost-progress-bar');
    const generateBtn = this.rootElement.querySelector('#loop-ui-generate-costs-inline');
    const acceptBtn = this.rootElement.querySelector('#loop-ui-accept-defaults');

    if (progressContainer) progressContainer.style.display = 'block';
    if (progressLabel) progressLabel.style.color = ''; // clear a previous refusal
    if (generateBtn) generateBtn.disabled = true;
    if (acceptBtn) acceptBtn.disabled = true;

    try {
      // Load sphere log into planner
      costPlanner.reset();
      const loadResult = costPlanner.loadSphereLog(sphereLog);
      log('info', `Loaded sphere log: ${loadResult.entryCount} entries for player ${loadResult.playerId}`);

      // A log with no slice for this player plans zero entries and still yields
      // a full defaults-only cost set — indistinguishable from a real one once
      // it is in the store. Refuse before planning rather than stamp it.
      const earlyRejection = costPlanner.getPlanRejectionReason();
      if (earlyRejection) {
        this._reportCostGenerationRefusal(earlyRejection);
        return;
      }

      // Plan all steps, updating progress by sphere
      const totalEntries = costPlanner.getTotalEntries();
      let lastSphere = -1;

      while (!costPlanner.isComplete()) {
        const step = costPlanner.planNextStep();
        if (!step) break;

        // Update progress bar based on entry progress
        if (step.sphereIndex !== lastSphere) {
          lastSphere = step.sphereIndex;
          const entryIdx = step.sphereEntryIndex ?? 0;
          const percent = Math.round((entryIdx / totalEntries) * 100);
          if (progressLabel) progressLabel.textContent = `Sphere ${step.sphereIndex}... (${entryIdx}/${totalEntries} entries)`;
          if (progressBar) progressBar.style.width = `${percent}%`;
        }

        // Yield to let the UI update periodically
        if (step.stepIndex % 20 === 0) {
          await new Promise(r => setTimeout(r, 0));
        }
      }

      // Re-check after planning: the foreign-location count is only known once
      // the entries have been walked.
      const rejection = costPlanner.getPlanRejectionReason();
      if (rejection) {
        this._reportCostGenerationRefusal(rejection);
        return;
      }

      // Get generated cost data and load it into costDataManager
      // ⛓ An AUTHORED substrate's regions (ActionNodes) keep the entries of the
      // block already loaded: the planner never re-prices them.
      const costData = costPlanner.getCostData({ authoredBlock: costDataManager.getCostData?.() ?? null });
      if (costData) {
        costDataManager.setCostData(costData, 'costPlanner');
        log('info', `Costs generated: ${Object.keys(costData.regions).length} regions, ${Object.keys(costData.locations).length} locations`);
      }

      // Re-render (will now show region blocks since costs are loaded)
      this.renderLoopPanel();

      // Auto-enter loop mode
      if (!this.isLoopModeActive) {
        this.eventBus.publish('loops:setLoopMode', { action: 'enable' });
      }
    } catch (error) {
      log('error', 'Cost generation failed:', error);
      alert(`Cost generation failed: ${error.message}`);
      if (generateBtn) generateBtn.disabled = false;
      if (acceptBtn) acceptBtn.disabled = false;
      if (progressContainer) progressContainer.style.display = 'none';
    }
  }

  /**
   * Refuse to stamp a cost set the planner says is a player/seed mismatch.
   * Leaves the "no cost data" prompt usable (Accept Defaults still works) and
   * says WHY instead of silently installing a defaults-only cost set.
   * @param {string} reason - Human-readable cause from CostPlanner
   */
  _reportCostGenerationRefusal(reason) {
    log('error', `Cost generation refused: ${reason}`);

    // The auto-generate path (eventCoordinator, entering loop mode) can run
    // before the prompt exists — render it so the refusal has somewhere to go.
    if (!this.rootElement.querySelector('#loop-ui-cost-progress')) {
      this.renderLoopPanel();
    }

    const progressContainer = this.rootElement.querySelector('#loop-ui-cost-progress');
    const progressLabel = this.rootElement.querySelector('#loop-ui-cost-progress-label');
    const progressBar = this.rootElement.querySelector('#loop-ui-cost-progress-bar');
    const generateBtn = this.rootElement.querySelector('#loop-ui-generate-costs-inline');
    const acceptBtn = this.rootElement.querySelector('#loop-ui-accept-defaults');

    if (progressBar) progressBar.style.width = '0%';
    if (progressLabel) {
      progressLabel.textContent = `Cost generation refused: ${reason}`;
      progressLabel.style.color = '#e06c6c';
    }
    if (progressContainer) progressContainer.style.display = 'block';
    if (generateBtn) generateBtn.disabled = false;
    if (acceptBtn) acceptBtn.disabled = false;
  }

  /**
   * Handle Accept Defaults - set default costs without generation.
   * Start region = 0, all other regions = 50, all locations = 100.
   */
  _handleAcceptDefaults() {
    const costDataManager = getCostDataManager();
    if (!costDataManager) {
      log('error', 'CostDataManager not available');
      return;
    }

    // Build minimal cost data with just the start region at cost 0
    const startRegion = this.getPrimaryStartRegion();
    const regions = {};
    if (startRegion) {
      regions[startRegion] = { moveCost: 0 };
    }

    const costData = {
      version: '1.0',
      generatedAt: new Date().toISOString(),
      generatedFrom: 'defaults',
      regions,
      locations: {},
      defaultRegionCost: DEFAULT_REGION_COST,
      defaultLocationCost: DEFAULT_LOCATION_COST,
    };

    costDataManager.setCostData(costData, 'defaults');
    log('info', 'Accepted default costs');
    this.renderLoopPanel();

    // Auto-enter loop mode
    if (!this.isLoopModeActive) {
      this.eventBus.publish('loops:setLoopMode', { action: 'enable' });
    }
  }

  getRootElement() {
    return this.rootElement;
  }

  /**
   * Whether loop mode is active. Read-only accessor delegating to the
   * canonical store on gameState (see GameState.isLoopModeActive). loopUI's
   * own ~20 reads and in-package readers (loopBlockBuilder, eventCoordinator)
   * go through this; the only writer is toggleLoopMode() via
   * gameState.setLoopModeActive(). Before this panel's own start has wired
   * the gameState API it asks the module's: a panel opened while loop mode
   * is on would else read "off", and a request to enable would toggle it off.
   */
  get isLoopModeActive() {
    return (this.gameStateAPI ?? getGameStateAPI())?.getState?.()?.isLoopModeActive ?? false;
  }

  /**
   * Get the loopState singleton instance
   * Helper method for EventCoordinator
   * @returns {Object} loopState instance
   */
  getLoopState() {
    return loopState;
  }

  /**
   * Get the panelManager instance
   * Helper method for EventCoordinator
   * @returns {Object} panelManager instance or null
   */
  getPanelManager() {
    return panelManagerInstance;
  }

  /**
   * Start a continuous animation loop for UI updates
   * NOTE: Most updates are now event-driven. This is kept minimal for any remaining continuous updates.
   */
  _startAnimationLoop() {
    // Currently all updates are event-driven, so we don't need a continuous loop
    // Keeping this method in case we need to add continuous updates later
    log('info', '[LoopUI] Animation loop not started - all updates are event-driven');
  }

  /**
   * Initialize the loop UI
   */
  async initialize() {
    log('info', '[LoopUI] Initializing LoopUI panel content...'); // Added log

    // Initialize DisplaySettingsManager
    await this.displaySettings.initialize();
    log('info', '[LoopUI] DisplaySettingsManager initialized');

    // Load discovery settings
    await this.loadDiscoverySettings();

    // Sync persisted settings to loopState
    const defaultSpeed = this.displaySettings.getSetting('defaultSpeed');
    const autoRestart = this.displaySettings.getSetting('autoRestart');
    if (defaultSpeed !== undefined) {
      loopState.setGameSpeed(defaultSpeed);
    }
    if (autoRestart !== undefined) {
      loopState.setAutoRestartQueue(autoRestart);
    }
    const instantMode = this.displaySettings.getSetting('instantMode');
    if (instantMode !== undefined) {
      loopState.setInstantMode(instantMode);
    }
    const autoResumeOnNewAction = this.displaySettings.getSetting('autoResumeOnNewAction');
    if (autoResumeOnNewAction !== undefined) {
      loopState.setAutoResumeOnNewAction(autoResumeOnNewAction);
    }
    const autoRemoveCompleted = this.displaySettings.getSetting('autoRemoveCompleted');
    if (autoRemoveCompleted !== undefined) {
      loopState.autoRemoveCompleted = autoRemoveCompleted; // Don't call setter here to avoid premature removal
    }
    const keepFocused = this.displaySettings.getSetting('keepFocused');
    if (keepFocused !== undefined) {
      loopState.keepFocused = !!keepFocused;
    }
    const defaultBlockMode = this.displaySettings.getSetting('defaultBlockMode');
    if (defaultBlockMode !== undefined) {
      loopState.defaultBlockMode = defaultBlockMode;
    }
    const autoSwitch = this.displaySettings.getSetting('autoSwitchToPlaybackAfterRecord');
    if (autoSwitch !== undefined) {
      loopState.autoSwitchToPlaybackAfterRecord = !!autoSwitch;
    }

    // Get and set the gameState API
    const gameStateAPI = getGameStateAPI();
    if (gameStateAPI) {
      this.setGameStateAPI(gameStateAPI);
      log('info', '[LoopUI] GameState API retrieved and set', gameStateAPI);
      // Test if we can get the path
      if (gameStateAPI.getPath) {
        const testPath = gameStateAPI.getPath();
        log('info', '[LoopUI] Test path retrieval:', testPath);
      }
    } else {
      log('warn', '[LoopUI] GameState API not available during initialization - will retry later');
    }

    this.buildInitialStructure();
    this.attachInternalListeners(); // Attach listeners for the newly built structure

    // Check if we should automatically enter loop mode based on settings or URL
    const loopModeEnabled = this.displaySettings.getSetting('loopModeEnabled');
    const urlParams = new URLSearchParams(window.location.search);
    const urlModeIsLoops = urlParams.get('mode') === 'loops';
    log('info', `[LoopUI] loopModeEnabled setting: ${loopModeEnabled}, URL mode=loops: ${urlModeIsLoops}, isLoopModeActive: ${this.isLoopModeActive}`);

    if ((loopModeEnabled || urlModeIsLoops) && !this.isLoopModeActive) {
      // Cost generation and loop mode entry are handled by _handleSetLoopMode
      // in the EventCoordinator, which checks for cost data and auto-generates if needed.
      log('info', '[LoopUI] Auto-entering loop mode via event');
      this.eventBus.publish('loops:setLoopMode', { action: 'enable' });
    }
  }

  /**
   * Build the initial DOM structure for the loop UI panel.
   * Should be called once by PanelManager after the root element is attached.
   */
  buildInitialStructure() {
    log('info', 'LoopUI: Building initial structure (ensuring areas exist)');
    // This method might become simpler if createRootElement and attachInternalListeners
    // handle most of the setup. Ensure essential containers exist.

    const container = this.rootElement; // Use the root element property
    if (!container) {
      log('error', 'Loop panel container (rootElement) not found or not set');
      return;
    }

    // Ensure essential areas exist (created in createRootElement)
    if (!container.querySelector('#loop-fixed-area')) {
      log('error', 'LoopUI: #loop-fixed-area missing in rootElement');
    }
    if (!container.querySelector('#loop-regions-area')) {
      log('error', 'LoopUI: #loop-regions-area missing in rootElement');
    }
    if (!container.querySelector('.loop-controls')) {
      log('error', 'LoopUI: .loop-controls (top) missing in rootElement');
    }

    // Cache references to key elements if not already done in constructor
    this.actionQueueContainer = container.querySelector(
      '#current-action-container'
    ); // May not exist yet in fixed-area
    this.loopRegionsArea = container.querySelector('#loop-regions-area');

    // Initialize fixed area content (Mana bar, current action)
    this._initializeFixedArea();

    // Set initial button states based on loopState
    this._updatePauseButtonState(loopState.isPaused);

    // Update auto-restart button state
    const autoRestartCheckbox = this.rootElement.querySelector('#loop-ui-toggle-auto-restart');
    if (autoRestartCheckbox) {
      autoRestartCheckbox.checked = loopState.autoRestartQueue;
    }

    // Mark structure as built
    this.structureBuilt = true;
    log('info', 'LoopUI: Initial structure build complete');

    // Initial render based on mode
    this.renderLoopPanel();
  }

  // Helper to initialize the fixed area content
  _initializeFixedArea() {
    const fixedArea = this.rootElement.querySelector('#loop-fixed-area');
    if (!fixedArea) {
      log('error', 'LoopUI: #loop-fixed-area not found for initialization.');
      return;
    }
    // Only add content if it's not already there
    if (!fixedArea.querySelector('.mana-container')) {
      fixedArea.innerHTML = `
      <div class="loop-stats-container" style="display: none; flex-wrap: wrap; justify-content: space-evenly; padding: 0 10px 10px;">
          <span class="stat-item"><span class="stat-label">Loop #:</span> <span id="loop-number" class="stat-value">1</span></span>
          <span class="stat-item"><span class="stat-label">Total XP:</span> <span id="total-xp" class="stat-value">0</span></span>
          <span class="stat-item"><span class="stat-label">Actions Completed:</span> <span id="actions-completed" class="stat-value">0</span></span>
          <span class="stat-item"><span class="stat-label">Queue Length:</span> <span id="queue-length" class="stat-value">0</span></span>
      </div>
      <div class="loop-resources">
        <div class="mana-container">
          <div class="resource-label" data-pool-label="1">Mana:</div>
          <div class="mana-bar-container">
            <div class="mana-bar-fill"></div>
            <span class="mana-text">0/0</span>
          </div>
        </div>
        <div class="current-action-container" id="current-action-container">
          <div class="no-action-message">Queue idle</div>
        </div>
      </div>
    `;
      // Re-cache elements created here
      this.actionQueueContainer = fixedArea.querySelector(
        '#current-action-container'
      );
      this.loopNumberElement = fixedArea.querySelector('#loop-number');
      this.totalXpElement = fixedArea.querySelector('#total-xp');
      this.actionsCompletedElement = fixedArea.querySelector('#actions-completed');
      this.queueLengthElement = fixedArea.querySelector('#queue-length');


      // Update display with current state
      const gs = this.gameStateAPI?.getState?.();
      this._updateManaDisplay(gs ? gs.currentMana : 100, gs ? gs.maxMana : 100);
      this._updateCurrentActionDisplay(loopState.currentAction);
      this._updateLoopStats();
    }
  }

  /**
   * Update the loop stats display
   */
  _updateLoopStats() {
    if (!this.isLoopModeActive) return;
    
    // Update loop number (if tracking exists in loopState)
    if (this.loopNumberElement && loopState.loopNumber !== undefined) {
      this.loopNumberElement.textContent = loopState.loopNumber || 1;
    }
    
    // Calculate total XP across all regions
    let totalXP = 0;
    const gs = this.gameStateAPI?.getState?.();
    if (gs?.regionXP) {
      for (const [, xpData] of gs.regionXP) {
        totalXP += xpData.xp || 0;
      }
    }
    if (this.totalXpElement) {
      this.totalXpElement.textContent = Math.floor(totalXP);
    }
    
    // Update actions completed count
    if (this.actionsCompletedElement) {
      const completedCount = loopState.actionQueueManager?.actionCompleted?.size || 0;
      this.actionsCompletedElement.textContent = completedCount;
    }
    
    // Update queue length
    const queueLength = this.getActionQueue().length;
    if (this.queueLengthElement) {
      this.queueLengthElement.textContent = queueLength;
    }
  }

  /**
   * Handle clearing explore actions from the queue
   */
  _handleClearExploreClick() {
    if (this.gameStateAPI?.removeAllActionsOfType) {
      this.gameStateAPI.removeAllActionsOfType('customAction', 'explore');
      this.renderLoopPanel();
    }
  }

  /**
   * Set up event listeners for loop state changes
   * Delegates to EventCoordinator
   */
  subscribeToEvents() {
    if (!this.eventCoordinator) {
      log('warn', 'LoopUI: EventCoordinator not initialized');
      return;
    }
    this.eventCoordinator.subscribeToEvents();
  }

  /**
   * Unsubscribe from all eventBus events.
   * Delegates to EventCoordinator
   */
  unsubscribeFromEvents() {
    if (!this.eventCoordinator) {
      log('warn', 'LoopUI: EventCoordinator not initialized');
      return;
    }
    this.eventCoordinator.unsubscribeAll();
  }

  /**
   * Cleanup method called when the panel is destroyed.
   */
  /**
   * Sets the gameState API functions for accessing the action queue
   * @param {Object} api - Object containing gameState API functions
   */
  setGameStateAPI(api) {
    this.gameStateAPI = api;
    log('info', 'LoopUI: GameState API set');
  }

  /**
   * Gets the primary start region name from stateManager static data.
   * @returns {string|null} The start region name, or null if unavailable
   */
  getPrimaryStartRegion() {
    const staticData = stateManager.getStaticData();
    let startRegions = staticData?.startRegions;
    if (startRegions && !Array.isArray(startRegions) && typeof startRegions === 'object' && Array.isArray(startRegions.default)) {
      startRegions = startRegions.default;
    }
    if (Array.isArray(startRegions) && startRegions.length > 0) {
      return startRegions[0];
    }
    // Fallback: first region in static data
    if (staticData?.regions?.size > 0) {
      return staticData.regions.keys().next().value;
    }
    return null;
  }

  /**
   * Pick the region visit to expand by default on first render of the
   * loops panel. Mirrors the "expand the destination, collapse the
   * source" convention used by _addMoveAction when the user queues a
   * move during interaction.
   *
   * Strategy: walk the queue backward for the last regionMove and
   * return its destinationRegion + that move's instanceNumber ("where
   * the queue ends up if you run it"). Falls back to the first
   * action's sourceRegion (instance 1) when there's no regionMove in
   * the queue (e.g. an explore-only queue), and to the primary start
   * region (instance 1) when the queue is empty.
   *
   * @returns {{name: string, instance: number} | null}
   */
  pickInitialExpandedRegion() {
    const visit = this._regionVisitToExpand();
    const name = visit && loopState.blockNameOf(visit.name);
    if (!visit || name === visit.name) return visit;
    // a level's visits are numbered on their own
    const last = this.loopRenderer.groupActionsByVisit(this.getActionQueue()).filter((v) => v.name === name).pop();
    return { name, instance: last?.instance ?? 1 };
  }

  _regionVisitToExpand() {
    const queue = this.getActionQueue();
    for (let i = queue.length - 1; i >= 0; i--) {
      const action = queue[i];
      if (action?.type === 'regionMove' && action.destinationRegion) {
        return {
          name: action.destinationRegion,
          instance: action.instanceNumber || 1,
        };
      }
    }
    if (queue.length > 0 && queue[0]?.sourceRegion) {
      return {
        name: queue[0].sourceRegion,
        instance: queue[0].instanceNumber || 1,
      };
    }
    const startRegion = this.getPrimaryStartRegion();
    return startRegion ? { name: startRegion, instance: 1 } : null;
  }

  /**
   * Gets the current action queue from gameState
   * @returns {Array} The current path/action queue
   */
  getActionQueue() {
    // Use loopState's ActionQueueManager which maps raw path entries to action objects
    // (e.g., regionMove → moveToRegion, locationCheck → checkLocation, customAction → explore)
    const queue = loopState.getActionQueue();
    log('info', `LoopUI: Got action queue with ${queue.length} entries`, queue);
    return queue;
  }

  /**
   * Toggle expanded state for an action block
   * @param {number} pathIndex - Index in the path array
   */
  toggleActionExpanded(pathIndex) {
    const key = `action-${pathIndex}`;
    this.expansionState.toggleAction(key);
    this.renderLoopPanel();
  }

  /**
   * Remove an action at a specific index
   * @param {number} pathIndex - Index in the path array
   */
  removeActionAtIndex(pathIndex) {
    const path = this.getActionQueue();
    if (pathIndex >= 0 && pathIndex < path.length) {
      const entry = path[pathIndex];
      // regionMove entries are managed by navigation, not removable here.
      if (entry.type === 'regionMove') return;
      // Remove by exact pathIndex; the *At lookups would silently remove
      // a different duplicate when multiple identical actions share the
      // same (actionName, sourceRegion, instanceNumber) triplet.
      this.gameStateAPI?.removePathEntry?.(entry.pathIndex);
    }
  }

  /**
   * Insert a location check at a specific region instance
   */
  insertLocationCheckAt(locationName, regionName, instanceNumber) {
    if (this.gameStateAPI?.insertLocationCheckAt) {
      this.gameStateAPI.insertLocationCheckAt(locationName, regionName, instanceNumber);
      this.renderLoopPanel();
    }
  }

  /**
   * Insert a custom action at a specific region instance
   */
  insertCustomActionAt(actionName, regionName, instanceNumber, params = {}) {
    if (this.gameStateAPI?.insertCustomActionAt) {
      this.gameStateAPI.insertCustomActionAt(actionName, regionName, instanceNumber, params);
      this.renderLoopPanel();
    }
  }

  /**
   * Update custom action parameters
   */
  updateCustomActionParams(pathIndex, params) {
    // This would need to be implemented in gameState API
    // For now, we'll just re-render
    this.renderLoopPanel();
  }

  /**
   * "The recording of … stopped before the exit" while that block waits for the player (⚖ the maintainer 2026-12-22,
   * 252fd232), with the button that sets the block to Record: this visit is not recorded, the next one is.
   */
  _showPlaybackStopped() {
    const line = this.rootElement?.querySelector('#loop-playback-stopped');
    if (!line) return;
    const stopped = loopState.stoppedPlayback();
    line.style.display = stopped ? 'block' : 'none';
    if (!stopped) return;
    const { displayName } = this.loopBlockBuilder.blockName(stopped.region, stopped.instance);
    line.querySelector('span').textContent = `The recording of ${displayName} stopped before the exit. Play the rest by hand; the next loop plays the recording again.`;
    line.querySelector('button').style.display = stopped.canRecord ? '' : 'none';
  }

  onPanelDestroy() {
    log('info', 'LoopUI onPanelDestroy called');
    // Animation loop no longer needed - all updates are event-driven
    this.unsubscribeFromEvents();
    window.loopUIInstance = null; // Clear global reference
    if (this.settingsUnsubscribe) {
      this.settingsUnsubscribe(); // Unsubscribe
      this.settingsUnsubscribe = null;
    }
    if (this._clickIgnoredUnsubscribe) {
      this._clickIgnoredUnsubscribe();
      this._clickIgnoredUnsubscribe = null;
    }
    this._playbackStoppedUnsubscribe?.();
    this._playbackStoppedUnsubscribe = null;
    if (this._clickIgnoredHideTimeout) {
      clearTimeout(this._clickIgnoredHideTimeout);
      this._clickIgnoredHideTimeout = null;
    }
    if (this._stateBannerUnsubscribes) {
      this._stateBannerUnsubscribes.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
      this._stateBannerUnsubscribes = null;
    }
  }

  /**
   * Update the set of regions that have actions in the queue
   * @param {Array} queue - The current action queue
   */
  _updateRegionsInQueue(queue) {
    // Clear current set
    this.regionsInQueue.clear();

    // Add all unique regions that have actions in the queue
    for (const action of queue) {
      if (action.type === 'regionMove') {
        // Add both source and destination for move actions
        if (action.sourceRegion) this.regionsInQueue.add(action.sourceRegion);
        if (action.destinationRegion) this.regionsInQueue.add(action.destinationRegion);
      } else if (action.sourceRegion) {
        this.regionsInQueue.add(action.sourceRegion);
      }
    }

    //log('info', 'Updated regions in queue:', [...this.regionsInQueue]);
  }

  /**
   * Handle a loop reset
   * @param {Object} data - Reset event data
   */
  _handleLoopReset(data = {}) {
    // Flash the mana bar to indicate reset
    const manaBar = this.rootElement?.querySelector('.mana-bar-fill');
    if (manaBar) {
      manaBar.classList.add('reset-flash');
      setTimeout(() => {
        manaBar.classList.remove('reset-flash');
      }, 1000);
    }

    // Show appropriate message based on whether we're paused or restarting
    const isPaused = data.paused === true;
    const message = isPaused
      ? 'Out of mana! Processing paused.'
      : 'Loop reset: out of mana!';

    // Add a message to the console
    if (window.consoleManager) {
      //window.consoleManager.print(message, 'warning');
    }

    // Update pause button if we're paused
    if (isPaused) {
      const pauseBtn = this.rootElement?.querySelector('#loop-ui-toggle-pause');
      if (pauseBtn) {
        pauseBtn.textContent = 'Resume';
      }
      return; // Don't reset progress bars if we're paused
    }

    // If it's a full reset (not a pause), reset all progress displays
    // Reset progress on all action displays (scoped to this panel)
    const root = this.rootElement || document;
    root.querySelectorAll('.action-progress-bar').forEach((bar) => {
      bar.style.width = '0%';
    });
    root.querySelectorAll('.loop-action-progress-bar').forEach((bar) => {
      bar.style.width = '0%';
    });

    // Update all action status indicators
    root.querySelectorAll('.action-status').forEach((status) => {
      // Get the action element containing this status
      const actionItem = status.closest('.action-item');
      if (actionItem) {
        const actionId = actionItem.id.replace('action-', '');
        const actionQueue = this.getActionQueue();
        const action = actionQueue.find((a) => a.id === actionId);

        // Set the first action as Active, all others as Pending
        if (action && action === loopState.currentAction) {
          status.textContent = 'Active';
          status.className = 'action-status active';
        } else {
          status.textContent = 'Pending';
          status.className = 'action-status pending';
        }
      } else {
        // Fallback if we can't find the parent action
        status.textContent = 'Pending';
        status.className = 'action-status pending';
      }
    });
  }

  /**
   * Update the mana display
   * Delegates to LoopRenderer
   * @param {number} current - Current mana
   * @param {number} max - Maximum mana
   */
  _updateManaDisplay(current, max) {
    if (!this.loopRenderer) return;
    this.loopRenderer.updateManaDisplay(current, max);
  }

  /**
   * Update the mana display (old implementation)
   * @param {number} current - Current mana
   * @param {number} max - Maximum mana
   */
  /**
   * Update the pause button text and status line to reflect the current state
   * @param {boolean} isPaused - Whether the system is currently paused (legacy, used as fallback)
   * @param {string} [processingState] - 'idle', 'running', 'paused', or 'completed'
   */
  _updatePauseButtonState(isPaused, processingState) {
    // Derive state from loopState if not provided explicitly
    if (!processingState) {
      processingState = loopState.getProcessingState();
    }

    const pauseBtn = this.rootElement?.querySelector('#loop-ui-toggle-pause');
    if (pauseBtn) {
      const labels = { idle: 'Start', running: 'Pause', paused: 'Resume', completed: 'Restart', waiting: 'Waiting' };
      const titles = {
        idle: 'Start running the queue',
        running: 'Pause the queue',
        paused: 'Resume running the queue',
        completed: 'Restart the queue from the beginning, refill mana, and run',
        waiting: 'Auto-resume is on; the queue will resume when an action is added',
      };
      pauseBtn.textContent = labels[processingState] || 'Start';
      pauseBtn.title = titles[processingState] || titles.idle;
      pauseBtn.disabled = !this.isLoopModeActive || processingState === 'waiting';
    }

    // Step button has two variants:
    //   'Step'  — run one queued action, then pause. Active in idle
    //             and paused (any non-empty queue) and in completed/
    //             waiting when new actions sit past currentActionIndex.
    //   'Reset' — return queue to index 0, refill mana, land paused.
    //             Active in completed/waiting when there are no
    //             actions past currentActionIndex (queue ran to end).
    // Disabled while running, with an empty queue, or when loop mode
    // is inactive.
    const stepBtn = this.rootElement?.querySelector('#loop-ui-step');
    if (stepBtn) {
      const queueLen = loopState.getActionQueue?.()?.length ?? 0;
      const idx = loopState.currentActionIndex ?? 0;
      let mode = 'disabled'; // 'step' | 'reset' | 'disabled'
      if (this.isLoopModeActive && queueLen > 0) {
        if (processingState === 'idle' || processingState === 'paused') {
          mode = 'step';
        } else if (processingState === 'completed' || processingState === 'waiting') {
          mode = queueLen > idx ? 'step' : 'reset';
        }
      }
      stepBtn.disabled = mode === 'disabled';
      if (mode === 'reset') {
        stepBtn.textContent = 'Reset';
        stepBtn.title = `Return to the start of the queue, refill ${poolWord()}, and stay paused`;
      } else {
        stepBtn.textContent = 'Step';
        stepBtn.title = 'Run the next queued action, then pause';
      }
    }

    // Update the status line in the action container. Skip in inactive
    // mode — the renderer's updateCurrentActionDisplay handles that case
    // ("Loop mode inactive") and we'd otherwise overwrite it with
    // statusMessages[processingState] (which is 'Queue idle' for the
    // default 'idle' state).
    if (this.isLoopModeActive && processingState !== 'running') {
      const actionContainer = this.rootElement?.querySelector('#current-action-container');
      if (actionContainer) {
        const statusMessages = {
          idle: 'Queue idle',
          paused: 'Queue paused',
          completed: 'Queue complete',
          waiting: 'Queue waiting for new actions',
        };
        let msg = statusMessages[processingState];
        // A completion that came from the free-pass guard (auto-restart on,
        // but the whole pass cost no mana) says so — otherwise "Queue
        // complete" with the auto-restart box ticked reads as a bug.
        if (
          msg &&
          (processingState === 'completed' || processingState === 'waiting') &&
          loopState._queueCompletedReason === 'zeroCostPass'
        ) {
          msg = 'Queue complete — auto-restart paused: this path costs no mana';
        }
        if (msg) {
          actionContainer.innerHTML = `<div class="no-action-message">${msg}</div>`;
        }
      }
    }
    // Ensure restart button state is also updated
    const restartBtn = this.rootElement?.querySelector(
      '#loop-ui-toggle-restart'
    );
    if (restartBtn) {
      restartBtn.disabled = !this.isLoopModeActive;
    }
    // And auto-restart button
    const autoRestartBtn = this.rootElement?.querySelector(
      '#loop-ui-toggle-auto-restart'
    );
    if (autoRestartBtn) {
      autoRestartBtn.disabled = !this.isLoopModeActive;
    }
    // And auto-resume button
    const autoResumeBtn = this.rootElement?.querySelector(
      '#loop-ui-toggle-auto-resume'
    );
    if (autoResumeBtn) {
      autoResumeBtn.disabled = !this.isLoopModeActive;
    }
    // And clear queue button
    const clearQueueBtn = this.rootElement?.querySelector(
      '#loop-ui-clear-queue'
    );
    if (clearQueueBtn) {
      clearQueueBtn.disabled = !this.isLoopModeActive;
    }
  }

  /**
   * Update an action's progress display
   * @param {Object} action - The action being processed
   */
  _updateActionProgress(action) {
    if (!action || !this.rootElement || !this.isLoopModeActive) return;

    requestAnimationFrame(() => {
      try {
        // Find by action index in the new entry format
        const actionIndex = loopState.currentActionIndex;
        const actionElement = this.rootElement.querySelector(
          `.loop-action-entry[data-action-index="${actionIndex}"]`
        );

        // Also try the old format (for backwards compatibility during transition)
        const legacyElement = !actionElement ? this.rootElement.querySelector(
          `#action-${action.id}`
        ) : null;

        const element = actionElement || legacyElement;
        if (!element) return;

        // Update new format entry
        if (actionElement) {
          const progressBar = actionElement.querySelector('.loop-action-progress-bar');
          const statusEl = actionElement.querySelector('.loop-action-status');

          if (progressBar) {
            progressBar.style.transition = 'none';
            void progressBar.offsetWidth;
            progressBar.style.transition = 'width 0.3s ease';
            progressBar.style.width = `${action.progress}%`;
          }

          // Update status
          if (statusEl) {
            const isActive = action === loopState.currentAction;
            const isCompleted = action.completed;
            let status = 'pending';
            if (isCompleted) status = 'completed';
            else if (isActive) status = 'active';

            statusEl.textContent = status;
            statusEl.className = `loop-action-status status-${status}`;

            // Update entry state class
            actionElement.classList.remove('state-pending', 'state-active', 'state-completed');
            actionElement.classList.add(`state-${status}`);
          }
        }

        // Update legacy format entry
        if (legacyElement) {
          const progressBar = legacyElement.querySelector('.action-progress-bar');
          if (progressBar) {
            progressBar.style.width = `${action.progress}%`;
          }
        }
      } catch (error) {
        log('error', 'Error updating action progress:', error);
      }
    });
  }

  /**
   * Update the region XP display
   * @param {string} regionName - Name of the region
   */
  _updateRegionXPDisplay(region) {
    const regionName = loopState.blockNameOf(region);
    const regionBlock = this.rootElement?.querySelector(
      `.loop-region-block[data-region="${CSS.escape(regionName)}"]`
    );
    if (!regionBlock) return;

    const xpData = loopState.getBlockXP(regionName);
    const xpDisplay = regionBlock.querySelector('.region-xp-display');

    if (xpData) {
      // Calculate percentage to next level
      const percentage = (xpData.xp / xpData.xpForNextLevel) * 100;

      // Calculate the action speed/efficiency bonus (5% per level)
      const speedBonus = xpData.level * 5;

      // Update the header XP bar (always visible)
      const headerXpBar = regionBlock.querySelector('.region-header-xp-bar');
      const headerXpText = regionBlock.querySelector('.region-header-xp-text');
      const headerLevel = regionBlock.querySelector('.region-xp-level');
      const headerEfficiency = regionBlock.querySelector('.region-xp-efficiency');

      if (headerXpBar) {
        headerXpBar.style.width = `${percentage}%`;
      }
      if (headerXpText) {
        headerXpText.textContent = `${Math.floor(xpData.xp)} / ${xpData.xpForNextLevel} XP`;
      }
      if (headerLevel) {
        headerLevel.textContent = `Level ${xpData.level}`;
      }
      if (headerEfficiency) {
        headerEfficiency.textContent = `+${speedBonus}%`;
      }

      // Update the expanded details XP display (if present)
      if (xpDisplay) {
        const xpBar = xpDisplay.querySelector('.xp-bar');
        if (xpBar) {
          xpBar.style.transition = 'none';
          void xpBar.offsetWidth;
          xpBar.style.transition = 'width 0.3s ease';
          xpBar.style.width = `${percentage}%`;
        }

        const xpText = xpDisplay.querySelector('.xp-text');
        if (xpText) {
          xpText.innerHTML = `Level ${xpData.level} (${Math.floor(xpData.xp)}/${
            xpData.xpForNextLevel
          } XP) <span class="discount-text">+${speedBonus}% action efficiency</span>`;
        } else {
          xpDisplay.innerHTML = `
            <div class="xp-text">Level ${xpData.level} (${Math.floor(
            xpData.xp
          )}/${
            xpData.xpForNextLevel
          } XP) <span class="discount-text">+${speedBonus}% action efficiency</span></div>
            <div class="xp-bar-container">
              <div class="xp-bar" style="width: ${percentage}%"></div>
            </div>
          `;
        }
      }
    }
  }

  /**
   * Queue a location check action
   * @param {string} regionName - Name of the region
   * @param {string} locationName - Name of the location
   */
  _queueCheckLocationAction(regionName, locationName) {
    if (!this.isLoopModeActive) return;

    //log('info', 
    //  `Queueing check location action for ${locationName} in ${regionName}`
    //);

    const action = {
      id: `action_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      type: 'locationCheck',
      region: regionName,
      locationName,
      progress: 0,
      completed: false,
    };

    loopState.queueAction(action);

    // Make sure the region appears in the queue
    this.regionsInQueue.add(regionName);

    // Force re-render to update UI
    this.renderLoopPanel();
  }

  /**
   * Queue a move action
   * @param {string} regionName - Source region name
   * @param {string} exitName - Exit name
   * @param {string} destinationRegion - Destination region name
   */
  _queueMoveAction(regionName, exitName, destinationRegion) {
    if (!this.isLoopModeActive) return;

    // Check if there's already a move action for this region
    const actionQueue = this.getActionQueue();
    const existingMoveAction = actionQueue.find(
      (action) =>
        action.type === 'regionMove' && action.sourceRegion === regionName
    );

    // Check if there's already a move action TO the destination region
    const existingDestinationAction = actionQueue.find(
      (action) =>
        action.type === 'regionMove' &&
        action.destinationRegion === destinationRegion
    );

    if (existingMoveAction) {
      log('info',
        `There's already a move action from ${regionName} to ${existingMoveAction.destinationRegion}`
      );

      // Create a modal message with don't show again checkbox
      const message = `You already have a move action from ${regionName} to ${existingMoveAction.destinationRegion}. Remove it first to add a new move action.`;

      // Check if the user has chosen to hide this message
      if (localStorage.getItem('hideDoubleMovementWarning') !== 'true') {
        // Modal for better UI
        const modalHtml = `
          <div class="warning-message">${message}</div>
          <div class="dont-show-again">
            <input type="checkbox" id="dont-show-move-warning">
            <label for="dont-show-move-warning">Don't show this message again</label>
          </div>
        `;

        // Show in the console and create a modal dialog
        if (window.consoleManager) {
          window.consoleManager.print(message, 'warning');

          // Show modal
          const modal = document.getElementById('location-modal');
          const modalTitle = document.getElementById('modal-title');
          const modalInfo = document.getElementById('modal-info');

          if (modal && modalTitle && modalInfo) {
            modalTitle.textContent = 'Move Action Warning';
            modalInfo.innerHTML = modalHtml;
            modal.classList.remove('hidden');

            // Handle don't show again checkbox
            const checkbox = document.getElementById('dont-show-move-warning');
            if (checkbox) {
              checkbox.addEventListener('change', (e) => {
                if (e.target.checked) {
                  localStorage.setItem('hideDoubleMovementWarning', 'true');
                }
              });
            }
          }
        } else {
          alert(message);
        }
      }

      return;
    }

    // If there's already a move action TO the destination region, show warning
    if (existingDestinationAction) {
      log('info',
        `There's already a move action to ${destinationRegion} from ${existingDestinationAction.sourceRegion}`
      );

      // Create a modal message with don't show again checkbox
      const message = `You already have a move action to ${destinationRegion} from ${existingDestinationAction.sourceRegion}. Remove it first to add a new move action to this region.`;

      // Check if the user has chosen to hide this message
      if (localStorage.getItem('hideDoubleDestinationWarning') !== 'true') {
        // Modal for better UI
        const modalHtml = `
          <div class="warning-message">${message}</div>
          <div class="dont-show-again">
            <input type="checkbox" id="dont-show-destination-warning">
            <label for="dont-show-destination-warning">Don't show this message again</label>
          </div>
        `;

        // Show in the console and create a modal dialog
        if (window.consoleManager) {
          window.consoleManager.print(message, 'warning');

          // Show modal
          const modal = document.getElementById('location-modal');
          const modalTitle = document.getElementById('modal-title');
          const modalInfo = document.getElementById('modal-info');

          if (modal && modalTitle && modalInfo) {
            modalTitle.textContent = 'Move Action Warning';
            modalInfo.innerHTML = modalHtml;
            modal.classList.remove('hidden');

            // Handle don't show again checkbox
            const checkbox = document.getElementById(
              'dont-show-destination-warning'
            );
            if (checkbox) {
              checkbox.addEventListener('change', (e) => {
                if (e.target.checked) {
                  localStorage.setItem('hideDoubleDestinationWarning', 'true');
                }
              });
            }
          }
        } else {
          alert(message);
        }
      }

      return;
    }

    // Immediately collapse the source region when adding a move action.
    // Defaults to instance 1; this code path doesn't currently track
    // instance numbers because loopState.queueAction below doesn't
    // mutate gameState.path for regionMove (see queueAction's regionMove
    // branch — it warns and returns). Kept consistent with the new API.
    this.expansionState.setRegionExpanded(regionName, false, 1);

    //log('info', 
    //  `Queueing move action from ${regionName} to ${destinationRegion} via ${exitName}`
    //);

    const action = {
      id: `action_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      type: 'regionMove',
      region: destinationRegion,
      sourceRegion: regionName,
      exitUsed: exitName,
      progress: 0,
      completed: false,
    };

    loopState.queueAction(action);

    // Update regionsInQueue
    this.regionsInQueue.add(regionName);
    this.regionsInQueue.add(destinationRegion);

    // Immediately expand the destination region (instance 1 — see note
    // above on why this code path doesn't track instance numbers).
    this.expansionState.setRegionExpanded(destinationRegion, true, 1);

    // Re-render to update UI
    this.renderLoopPanel();
  }

  /**
   * Expand all action blocks
   */
  expandAllRegions() {
    log('info', 'LoopUI: Expanding all region blocks');
    if (!this.isLoopModeActive) return;

    // Expand every (region, instance) pair currently rendered. The
    // renderer groups the queue into visits, so a region revisited
    // gets multiple distinct visits and each needs its own expansion
    // entry. Falling back to discoveredRegions would miss the
    // instance dimension.
    const visits = this.loopRenderer.groupActionsByVisit(this.getActionQueue());
    this.expansionState.expandAll(visits.map((v) => ({ name: v.name, instance: v.instance })));

    const expandCollapseBtn = this.rootElement.querySelector(
      '#loop-ui-expand-collapse-all'
    );
    if (expandCollapseBtn) {
      expandCollapseBtn.textContent = 'Collapse All';
    }
    // Also update the potentially existing global header button
    const headerExpandCollapseBtn = this.rootElement?.querySelector(
      '.loop-controls #loop-expand-collapse-all'
    );
    if (headerExpandCollapseBtn) {
      headerExpandCollapseBtn.textContent = 'Collapse All';
    }
    this.renderLoopPanel(); // Re-render
  }

  /**
   * Collapse all action blocks
   */
  collapseAllRegions() {
    log('info', 'LoopUI: Collapsing all region blocks');
    if (!this.isLoopModeActive) return;
    
    // Clear all expanded regions
    this.expansionState.collapseAll();

    const expandCollapseBtn = this.rootElement.querySelector(
      '#loop-ui-expand-collapse-all'
    );
    if (expandCollapseBtn) {
      expandCollapseBtn.textContent = 'Expand All';
    }
    // Also update the potentially existing global header button
    const headerExpandCollapseBtn = this.rootElement?.querySelector(
      '.loop-controls #loop-expand-collapse-all'
    );
    if (headerExpandCollapseBtn) {
      headerExpandCollapseBtn.textContent = 'Expand All';
    }
    this.renderLoopPanel(); // Re-render
  }

  /**
   * Toggle a region visit's expanded state
   * @param {string} regionName - Name of the region
   * @param {number} [instanceNumber=1] - Visit number
   */
  toggleRegionExpanded(regionName, instanceNumber = 1) {
    this.expansionState.toggleRegion(regionName, instanceNumber);
    this.renderLoopPanel();
  }

  /**
   * Navigate to a region: expand it, re-render, and scroll to it with a highlight
   * Called when the user clicks an exit or entrance to move to a new region.
   * Expands the most recent visit of the region (the one most likely to
   * be the user's current focus).
   * @param {string} regionName - The target region to navigate to
   */
  navigateToRegion(region) {
    const regionName = loopState.blockNameOf(region);
    // Collapse all other regions when navigating to a new one
    this.expansionState.collapseAll();
    // Pick the latest visit of this region from the current queue.
    const visits = this.loopRenderer.groupActionsByVisit(this.getActionQueue());
    let target = null;
    for (const v of visits) {
      if (v.name === regionName) target = v;
    }
    const instance = target ? target.instance : 1;
    this.expansionState.setRegionExpanded(regionName, true, instance);
    this.renderLoopPanel();

    // Scroll to the new region block after the DOM updates. Use the
    // composite (region, instance) so the right visit's block is the
    // one we scroll to.
    requestAnimationFrame(() => {
      const selector = `.loop-region-block[data-region="${CSS.escape(regionName)}"][data-region-instance="${instance}"]`;
      const regionBlock = this.rootElement?.querySelector(selector);
      if (regionBlock) {
        regionBlock.scrollIntoView({ behavior: 'smooth', block: 'start' });
        regionBlock.classList.add('highlight-region');
        setTimeout(() => regionBlock.classList.remove('highlight-region'), 2000);
      }
    });
  }

  /**
   * Render the loop panel
   * Delegates to LoopRenderer
   */
  /**
   * AN-TIME-2 (ActionNodes design §4): the static texts that name the pool read the loaded world's name for it
   * (`resourceChannels/poolName.js`, "Mana" by default): the pool label and the `data-pool-title` tooltips.
   */
  _applyPoolName() {
    if (!this.rootElement) return;
    const pool = poolOfWorld();
    for (const e of this.rootElement.querySelectorAll('[data-pool-label]')) e.textContent = `${pool.name}:`;
    for (const e of this.rootElement.querySelectorAll('[data-pool-title]')) {
      e.title = e.getAttribute('data-pool-title').replace('{pool}', poolWord(pool));
    }
  }

  renderLoopPanel() {
    // While this slot's rules are pending (sdc-waiting-screen-3) the loaded rules' blocks, queue, mana and controls
    // are not this slot's: every child of the panel is hidden under the notice; the clear restores exactly those.
    if (this.rootElement && getSlotRulesPending()) {
      showRulesPendingNotice(this.rootElement, { hide: [...this.rootElement.children] });
      return;
    }
    if (this.rootElement) clearRulesPendingNotice(this.rootElement);
    this._applyPoolName();
    if (!this.loopRenderer) {
      log('error', 'LoopRenderer not initialized');
      return;
    }

    const actionQueue = this.getActionQueue();
    this.loopRenderer.renderLoopPanel(this.isLoopModeActive, actionQueue, loopState);
    this.drawnPlan = planOf(actionQueue);
    this._showPlaybackStopped(); // a block's mode may have changed
  }

  /**
   * Remove an action at a specific index
   * @param {number} index - The index to remove
   */
  _removeActionAtIndex(index) {
    const actionQueue = this.getActionQueue();
    if (index < 0 || index >= actionQueue.length) return;

    const entry = actionQueue[index];

    if (entry.type === 'regionMove') {
      // This move alone; what comes after it stays (⚖ the maintainer 2026-12-25, 4773b4b5).
      this.gameStateAPI?.removeMoveAt?.(entry.pathIndex);
      this.renderLoopPanel();
    } else if ((entry.type === 'locationCheck' || entry.type === 'customAction')
               && this.gameStateAPI?.removePathEntry) {
      // Remove by exact pathIndex — the *At lookups remove the FIRST
      // matching entry, not necessarily this one (multiple identical
      // actions can share the same key in a single region instance).
      this.gameStateAPI.removePathEntry(entry.pathIndex);
      this.renderLoopPanel();
    }
  }


  /**
   * Create an action item element
   * @param {Object} action - The action data
   * @returns {HTMLElement} - The action item element
   */
  _createActionItem(action, useColorblind) {
    // <<< Accept setting
    const actionDiv = document.createElement('div');
    actionDiv.id = `action-${action.id}`;
    actionDiv.className = 'action-item';
    // No colorblind ✓/✗ here: action items use progress states
    // (pending/active/completed), not green/red accessibility.

    // Determine action name and display
    let actionName = '';
    const told = toldQueueEntry(action); // for the name alone: the price and the remove button read the entry itself
    switch (action.type) {
      case 'customAction':
        actionName = customActionLabel(told);
        break;
      case 'locationCheck':
        actionName = `Check ${told.locationName}`;
        break;
      case 'regionMove':
        actionName = `Move to ${told.destinationRegion}`;
        break;
      default:
        actionName = `${action.type}`;
    }

    // Calculate mana cost
    const actionCost = this._estimateActionCost(action);
    const manaCostSoFar = action.completed
      ? actionCost
      : (action.progress / 100) * actionCost;

    // Is this the active action?
    const isActive =
      loopState.currentAction && loopState.currentAction.id === action.id;

    // Determine status text and class
    let statusText = 'Pending';
    let statusClass = 'pending';
    if (action.completed) {
      statusText = 'Completed';
      statusClass = 'completed';
    } else if (isActive) {
      statusText = 'Active';
      statusClass = 'active';
    }

    // Find the index of this action in the queue
    const actionQueue = this.getActionQueue();
    const actionIndex = actionQueue.findIndex(
      (a) => a.id === action.id
    );

    // Create action content
    actionDiv.innerHTML = `
      <div class="action-header">
        <span class="action-name">${actionName}</span>
        <span class="action-status ${statusClass}">
          ${statusText}
        </span>
      </div>
      <div class="action-container">
        <div class="action-progress">
          <div class="action-progress-bar" style="width: ${
            action.completed ? 100 : action.progress
          }%"></div>
          <span class="action-progress-value">Action ${
            actionIndex + 1 // Now always display the actual queue position
          } of ${actionQueue.length}, ${queueProgressText(manaCostSoFar, actionCost)}</span>
        </div>
        <button class="remove-action-btn">✖</button>
      </div>
    `;

    // Add remove button listener
    const removeBtn = actionDiv.querySelector('.remove-action-btn');
    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        // Find the index of this action in the queue
        const actionQueue = this.getActionQueue();
        const index = actionQueue.findIndex(
          (a) => a.id === action.id
        );
        if (index !== -1) {
          // If this is a move action, we need to handle dependent actions
          if (action.type === 'regionMove') {
            const destinationRegion = action.destinationRegion;

            // First collect all regions that will be affected
            // Starting with the destination of this move
            const regionsToRemove = new Set([destinationRegion]);

            // Now collect all regions that would be reached from actions in those regions
            // This is a recursive process to handle chains of move actions
            let foundNew = true;
            while (foundNew) {
              foundNew = false;

              // Look through all actions to find moves from any region in our set
              actionQueue.forEach((a) => {
                if (
                  a.type === 'regionMove' &&
                  regionsToRemove.has(a.sourceRegion) &&
                  !regionsToRemove.has(a.destinationRegion)
                ) {
                  // Found a move from one of our affected regions to a new region
                  regionsToRemove.add(a.destinationRegion);
                  foundNew = true;
                }
              });
            }

            log('info', 'Removing all actions in regions:', [
              ...regionsToRemove,
            ]);

            // Remove this action and all actions in or leading to the affected regions
            const actionsToRemove = actionQueue.slice(index).filter(
              (a) => {
                if (a.id === action.id) return true; // This action
                return regionsToRemove.has(a.sourceRegion); // Actions in any affected region
              }
            );

            // Remove each action individually
            for (const actionToRemove of actionsToRemove) {
              const actionIndex = actionQueue.findIndex(
                (a) => a.id === actionToRemove.id
              );
              if (actionIndex !== -1) {
                loopState.removeAction(actionIndex);
              }
            }
          } else {
            // Just remove this action
            loopState.removeAction(index);
          }

          // Update regionsInQueue
          this._updateRegionsInQueue(actionQueue);

          // Re-render the panel
          this.renderLoopPanel();
        }
      });
    }

    return actionDiv;
  }

  /**
   * Clean up resources when the UI is destroyed
   */
  dispose() {
    this.onPanelDestroy();
  }

  /**
   * Estimate the mana cost of an action based on the formulas in loopState.
   *
   * ⚠ **THE THIRD COPY OF THE FALLBACK SWITCH, AND IT IS A DISPLAY ESTIMATE.**
   * `loopState._calculateActionCost` is what actually CHARGES; this one prices
   * an action for RENDERING (the per-entry cost badge in the queue list) at a
   * point where the loop state may not be reachable — the panel renders from
   * `getCostDataManager()` alone. It deliberately omits the substrate-aware
   * branches (`_summaryBaseCost`, `manual`/`timeDrain` = 0) that
   * the charging path has, so its answer is a generic-model estimate, never the
   * authority. It reads the same exported defaults so the two cannot disagree
   * about a NUMBER, only about which branches exist.
   *
   * @param {Object} action - The action to estimate
   * @returns {number} - Estimated mana cost
   */
  _estimateActionCost(action) {
    if (!action || loopState.isInnerMove(action)) return 0;

    const costDataManager = getCostDataManager();
    let baseCost;

    // ⚖ 2026-09-06, model (A) — the start-region move is FREE BY RULE, in both
    // branches. The display estimate must not disagree with what
    // `loopState._calculateActionCost` charges about a NUMBER, and they read
    // the same `START_REGION_MOVE_COST` so they cannot.
    if (action.type === 'regionMove' && loopState.isStartRegion(action.sourceRegion)) {
      baseCost = START_REGION_MOVE_COST;
    } else if (costDataManager?.isLoaded()) {
      switch (action.type) {
        case 'regionMove':
          baseCost = costDataManager.getRegionCost(action.sourceRegion);
          break;
        case 'locationCheck':
          baseCost = costDataManager.getLocationCost(action.locationName);
          break;
        case 'customAction':
          baseCost = customActionBaseCost(action, costDataManager);
          break;
        default:
          baseCost = DEFAULT_REGION_COST;
      }
    } else {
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
        default:
          baseCost = DEFAULT_REGION_COST;
      }
    }

    // Apply region XP reduction if applicable, gated by the per-region
    // xpEffect from the loop_costs sidecar (defaults to 'cost'). A custom
    // action whose row says `xpDiscount: false` (a wait) is never discounted.
    if (action.sourceRegion && customActionXpDiscounts(action)) {
      const xpData = loopState.getRegionXP(action.sourceRegion);
      const cdm = getCostDataManager();
      const effect = cdm?.getRegionXpEffect?.(action.sourceRegion);
      return applyRegionXpCostEffect(baseCost, xpData.level, effect);
    }

    return baseCost;
  }

  /**
   * Export game state to a JSON file
   */
  _exportState() {
    try {
      const stateObj = loopState.getSerializableState();
      const stateJson = JSON.stringify(stateObj, null, 2);

      // Create a blob and download link
      const blob = new Blob([stateJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = url;
      a.download = 'archipelago_save.json';
      document.body.appendChild(a);
      a.click();

      // Clean up
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 0);

      // Use console.info instead of window.consoleManager
      console.info('Game state exported!');
    } catch (error) {
      log('error', 'Failed to export state:', error);
      // Use console.error instead of window.consoleManager
      log('error', `Export failed: ${error.message}`);
    }
  }

  /**
   * Import game state from a JSON file
   * @param {File} file - The file to import
   */
  _importState(file) {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const stateObj = JSON.parse(e.target.result);
        loopState.loadFromSerializedState(stateObj);
        this.renderLoopPanel();

        // Use console.info instead of window.consoleManager
        console.info('Game state imported!');
      } catch (error) {
        log('error', 'Failed to import state:', error);
        this._showFeedback?.('The file could not be imported.');
      }
    };
    reader.onerror = () => this._showFeedback?.('The file could not be imported.');

    reader.readAsText(file);
  }

  /**
   * Toggle loop mode on/off
   */
  toggleLoopMode() {
    // The flag lives on gameState now, so we need the API BEFORE flipping
    // it (both enter and exit). Resolve it up front if this instance hasn't
    // been wired yet.
    if (!this.gameStateAPI) {
      const gameStateAPI = getGameStateAPI();
      if (gameStateAPI) {
        this.setGameStateAPI(gameStateAPI);
        log('info', '[LoopUI] GameState API retrieved on mode toggle');
      } else {
        log('warn', '[LoopUI] GameState API still not available on mode toggle');
      }
    }

    // Flip the canonical flag on gameState; gameState publishes
    // gameState:loopModeChanged (the single notifier). The this.isLoopModeActive
    // getter reflects the new value immediately for the rest of this method.
    const next = !this.isLoopModeActive;
    this.gameStateAPI?.getState?.()?.setLoopModeActive?.(next);

    // If entering loop mode, expand the queue's "ending" region — the
    // destination of the last regionMove. Mirrors the expand-destination
    // behavior in _addMoveAction so first-load and incremental queue
    // building agree on which visit is in front.
    if (this.isLoopModeActive) {
      const visit = this.pickInitialExpandedRegion();
      if (visit) this.expansionState.setRegionExpanded(visit.name, true, visit.instance);
    }

    // --- Update THIS panel's UI elements ---
    const toggleBtn = this.rootElement?.querySelector(
      '#loop-ui-toggle-loop-mode'
    );
    if (toggleBtn) {
      toggleBtn.textContent = this.isLoopModeActive
        ? 'Exit Loop Mode'
        : 'Enter Loop Mode';
    }

    // Update other control states based on loop mode activation
    this._updatePauseButtonState(loopState.isPaused); // This handles pause, restart, auto-restart buttons

    // --- Update rendering based on mode ---
    this.renderLoopPanel(); // Re-render to show/hide appropriate content

    // Note: the change notification (gameState:loopModeChanged) is emitted
    // by gameState.setLoopModeActive above — loopUI no longer publishes its
    // own loopUI:modeChanged event.

    log('info', `LoopUI: Loop mode toggled. Active: ${this.isLoopModeActive}`);
  }

  clear() {
    // Clear internal state
    this.expansionState.clear();
    this.regionsInQueue.clear();
    // REMOVED: this.repeatExploreStates.clear(); - Now handled by LoopState
    // Don't clear currentAction, let loopState manage it

    // Clear the regions area in the DOM if rootElement exists
    if (this.loopRegionsArea) {
      this.loopRegionsArea.innerHTML = '';
    }

    // Reset mana display to max
    {
      const gs = this.gameStateAPI?.getState?.();
      const max = gs ? gs.maxMana : 100;
      this._updateManaDisplay(max, max);
    }

    // Reset current action display
    this._updateCurrentActionDisplay(null); // Pass null to show 'No action'

    // Add start region back to expanded regions
    const startRegion = this.getPrimaryStartRegion();
    if (startRegion) this.expansionState.setRegionExpanded(startRegion, true, 1);

    // Re-render the panel in its cleared state
    this.renderLoopPanel();
  }

  /**
   * Update the display for the current action progress
   * Delegates to LoopRenderer
   * @param {Object|null} action - The current action, or null to clear
   */
  _updateCurrentActionDisplay(action) {
    if (!this.loopRenderer) return;
    this.loopRenderer.updateCurrentActionDisplay(
      action,
      loopState,
      this.getActionQueue.bind(this),
      this._estimateActionCost.bind(this),
      this._getActionDisplayName.bind(this),
      this.isLoopModeActive
    );
  }

  // Helper to get display name
  _getActionDisplayName(entry) {
    if (!entry) return '';
    const action = toldQueueEntry(entry);
    switch (action.type) {
      case 'customAction':
        return customActionLabel(action);
      case 'locationCheck':
        return `Check ${action.locationName}`;
      case 'regionMove':
        return `Move to ${action.destinationRegion}`;
      case 'manual':
        return `Manual in ${action.sourceRegion}`;
      default:
        return `${action.type}`;
    }
  }
}

export default LoopUI;
