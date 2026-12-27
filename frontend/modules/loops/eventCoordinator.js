// eventCoordinator.js
import { createUniversalLogger } from '../../app/core/universalLogger.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { SubscriptionTracker } from '../shared/subscriptionTracker.js';
import { getCostDataManager } from './index.js';
import { stateManagerProxySingleton as stateManager } from '../stateManager/index.js';
import { RedrawHold, planOf } from './redrawHold.js';

const logger = createUniversalLogger('loopUI:EventCoordinator');

/** How soon a redraw that waits is tried again. */
const HELD_RETRY_MS = 100;

/**
 * EventCoordinator
 *
 * Centralizes all event subscription and handling for the Loops UI.
 * Separates event coordination from UI logic.
 *
 * Responsibilities:
 * - Subscribe to all relevant events
 * - Route events to appropriate handlers
 * - Coordinate updates across managers
 * - Manage subscription lifecycle
 */
export class EventCoordinator {
  constructor(eventBus, loopUI) {
    this.eventBus = eventBus;
    this.loopUI = loopUI; // Reference to LoopUI instance for callbacks
    this._subs = new SubscriptionTracker();
    // A panel opened after the world loaded has missed stateManager:ready.
    this._stateManagerReady = Boolean(stateManager.getStaticData()?.startRegions);
    // Pending id of a coalesced renderLoopPanel (see _scheduleRender).
    this._renderFrameId = null;
    this._hold = null; // RedrawHold, while subscribed
    this._heldRetryId = null;
    this._keptTold = new Map(); // substrateId -> the last `kept` it told, as text

    logger.debug('EventCoordinator constructed');
  }

  /**
   * Coalesce renderLoopPanel() calls to one per animation frame.
   *
   * renderLoopPanel wipes and rebuilds the whole panel (loopRenderer's
   * `innerHTML = ''`), and location rows get fresh listeners on every
   * rebuild. Event bursts — a running queue completing an action per frame,
   * discovery events arriving together, a snapshot landing on top of a queue
   * update — used to rebuild the DOM once per event, which at frame rate put
   * mousedown and mouseup on different elements and so swallowed the user's
   * clicks entirely. One render per frame keeps the DOM stable within a frame
   * and drops the redundant work.
   *
   * Without requestAnimationFrame (unit-test / node context) this renders
   * synchronously, so callers keep the old "rendered by the time publish
   * returns" contract there.
   */
  _scheduleRender() {
    const raf =
      typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : null;
    if (!raf) {
      this._flushRender();
      return;
    }
    if (this._renderFrameId !== null) return; // already queued for this frame
    this._renderFrameId = raf(() => {
      this._renderFrameId = null;
      this._flushRender();
    });
  }

  /**
   * Render now. renderLoopPanel rewrites the status line from the CURRENT
   * action ("Queue idle" when there is none), so the button/status refresh
   * that used to follow these renders inline has to run after it — same
   * order, one place. `_updatePauseButtonState` derives everything it needs
   * from loopState when called with no arguments.
   *
   * While the player presses something in the list or has a menu open there, the redraw waits (redrawHold.js) and is tried
   * again until it is done. Not when the plan's entries are others than the drawn ones: a drawn button names its entry by its
   * place, and would then reach another one.
   * @private
   */
  _flushRender() {
    if (this._hold?.isOn() && this.loopUI.drawnPlan === planOf(this.loopUI.getActionQueue())) {
      this._heldRetryId ??= setTimeout(() => {
        this._heldRetryId = null;
        this._scheduleRender();
      }, HELD_RETRY_MS);
      this.loopUI._updatePauseButtonState?.();
      return;
    }
    clearTimeout(this._heldRetryId);
    this._heldRetryId = null;
    this.loopUI.renderLoopPanel();
    this.loopUI._updatePauseButtonState?.();
  }

  /**
   * Drop a render queued for a frame that will never matter (panel torn
   * down). Called from unsubscribeAll, the coordinator's teardown seam.
   */
  _cancelScheduledRender() {
    clearTimeout(this._heldRetryId);
    this._heldRetryId = null;
    if (this._renderFrameId === null) return;
    if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(this._renderFrameId);
    }
    this._renderFrameId = null;
  }

  /**
   * Subscribe to all events
   * Sets up all event listeners for the loops panel
   */
  subscribeToEvents() {
    // Prevent duplicate subscriptions
    if (this._subs.size() > 0) {
      logger.warn('subscribeToEvents called multiple times. Skipping.');
      return;
    }

    logger.info('Subscribing to EventBus events');
    if (this.loopUI.loopRegionsArea) this._hold = new RedrawHold(this.loopUI.loopRegionsArea);

    // subscribe: forwards every event to the handler.
    // subscribeIfActive: gates the dispatch on loopUI.isLoopModeActive.
    // The active gate was previously inlined as `if (!isLoopModeActive)`
    // at the top of ~13 handlers; this wrapper centralizes it.
    const subscribe = (eventName, handler) => {
      this._subs.subscribe(this.eventBus, eventName, handler.bind(this));
    };
    const subscribeIfActive = (eventName, handler) => {
      const bound = handler.bind(this);
      this._subs.add(this.eventBus.subscribe(eventName, (data) => {
        if (this.loopUI.isLoopModeActive) bound(data);
      }));
    };

    // Active-gated handlers (only do work when loop mode is on).
    subscribeIfActive('gameState:manaChanged', this._handleManaChanged);
    subscribeIfActive('gameState:xpChanged', this._handleXPChanged);
    subscribeIfActive('loopState:pauseStateChanged', this._handlePauseStateChanged);
    subscribeIfActive('loopState:queueUpdated', this._handleQueueUpdated);
    subscribeIfActive('loopState:autoRestartChanged', this._handleAutoRestartChanged);
    subscribeIfActive('loopState:progressUpdated', this._handleProgressUpdated);
    subscribeIfActive('loopState:actionCompleted', this._handleActionCompleted);
    subscribeIfActive('loopState:newActionStarted', this._handleNewActionStarted);
    subscribeIfActive('stateManager:snapshotUpdated', this._handleSnapshotUpdated);
    subscribeIfActive('discovery:locationDiscovered', this._handleDiscoveryChanged);
    subscribeIfActive('discovery:exitDiscovered', this._handleDiscoveryChanged);
    subscribeIfActive('discovery:regionDiscovered', this._handleDiscoveryChanged);
    subscribeIfActive('discovery:changed', this._handleDiscoveryChanged);
    subscribeIfActive('loopState:loopReset', this._handleLoopReset);
    subscribeIfActive('loopState:exploreActionRepeated', this._handleExploreRepeated);
    subscribeIfActive('gameState:pathUpdated', this._handlePathUpdated);
    // Entries turn grey, or normal again.
    subscribeIfActive('loopState:queueLeftPlan', this._scheduleRender);
    subscribeIfActive('substrate:itemsChanged', this._handleItemsKept);
    subscribeIfActive('loops:actionRefused', this._redrawOpenList);

    // Ungated handlers: do work regardless of loop-mode state.
    //   queueCompleted: runs auto-remove housekeeping
    //   stateManagerReady: sets the _stateManagerReady flag we own
    //   rulesLoaded: always re-renders (idempotent)
    //   costDataCleared: the clear lands after rulesLoaded's render (it waits for a fetch), and the panel then owes
    //     its Generate Costs prompt
    //   discoveryModeChanged: updates loopUI.isDiscoveryModeActive
    //   discoverySettingsChanged: copies settings into loopUI
    //   stateLoaded: always re-renders + syncs control values
    //   setLoopMode: this IS the action that flips isLoopModeActive
    subscribe('loopState:queueCompleted', this._handleQueueCompleted);
    subscribe('stateManager:ready', this._handleStateManagerReady);
    subscribe('stateManager:rulesLoaded', this._handleRulesLoaded);
    subscribe('costDataManager:cleared', this._scheduleRender);
    subscribe('discovery:modeChanged', this._handleDiscoveryModeChanged);
    subscribe('discovery:settingsChanged', this._handleDiscoverySettingsChanged);
    subscribe('loopState:stateLoaded', this._handleStateLoaded);
    subscribe('loops:setLoopMode', this._handleSetLoopMode);
    // The waiting state set or cleared (commonUI/rulesPendingNotice.js, sdc-waiting-screen-3): render now.
    subscribe('client:slotRulesPending', this._handleRulesLoaded);
    subscribe('client:slotRulesPendingCleared', this._handleRulesLoaded);

    logger.info(`Subscribed to ${this._subs.size()} events`);
  }

  /**
   * Unsubscribe from all events
   * Cleanup method called on destroy
   */
  unsubscribeAll() {
    logger.info(`Unsubscribing from ${this._subs.size()} events`);
    this._subs.unsubscribeAll();
    this._cancelScheduledRender();
    this._hold?.stop();
    this._hold = null;
  }

  // ==================== Event Handlers ====================

  /**
   * A game told what its bag will hold when the next loop begins. The open list of saved queues says it, so it is drawn again;
   * while a loop runs it stays as it is, until that loop's end.
   * @private
   */
  _handleItemsKept({ substrateId, kept } = {}) {
    const text = JSON.stringify(kept);
    if (!kept || this._keptTold.get(substrateId) === text) return;
    this._keptTold.set(substrateId, text);
    if (!this.loopUI.getLoopState().isLoopRunning()) this._redrawOpenList();
  }

  /**
   * Also at a new loop and where the queue stops at a refusal: these can end a loop without another redraw, and what a game
   * told while it ran is still to be shown.
   * @private
   */
  _redrawOpenList() {
    if (this.loopUI.loopBlockBuilder?.savedQueueView.open) this._scheduleRender();
  }

  /**
   * Handle mana changed event
   * @private
   */
  _handleManaChanged(data) {
    this.loopUI._updateManaDisplay(data.current, data.max);
  }

  /**
   * Handle XP changed event
   * @private
   */
  _handleXPChanged(data) {
    this.loopUI._updateRegionXPDisplay(data.regionName);
    this.loopUI._updateLoopStats();
  }

  /**
   * Handle pause state changed event
   * @private
   */
  _handlePauseStateChanged(data) {
    this.loopUI._updatePauseButtonState(data.isPaused, data.processingState);
  }

  /**
   * Handle queue updated event
   * @private
   */
  _handleQueueUpdated(data) {
    this.loopUI._updateRegionsInQueue(data.queue);
    this.loopUI._updateLoopStats();
    // The scheduled render refreshes the control button states after it
    // (Step in particular toggles on queue length, which the
    // pauseStateChanged path doesn't cover).
    this._scheduleRender();
  }

  /**
   * Handle auto-restart changed event
   * @private
   */
  _handleAutoRestartChanged(data) {
    const autoRestartCheckbox = this.loopUI.rootElement?.querySelector(
      '#loop-ui-toggle-auto-restart'
    );
    if (autoRestartCheckbox) {
      autoRestartCheckbox.checked = data.autoRestart;
    }
  }

  /**
   * Handle progress updated event
   * @private
   */
  _handleProgressUpdated(data) {
    const loopState = this.loopUI.getLoopState ? this.loopUI.getLoopState() : null;
    if (!loopState?.isProcessing) return;

    if (data.action) {
      this.loopUI._updateActionProgress(data.action);
      this.loopUI._updateCurrentActionDisplay(data.action);

      // Force reflow for animations
      window.requestAnimationFrame(() => {
        const actionEl = this.loopUI.rootElement.querySelector(
          `#action-${data.action.id}`
        );
        if (actionEl) {
          void actionEl.offsetWidth;
        }
      });
    }

    // Update mana display
    if (data.mana) {
      this.loopUI._updateManaDisplay(data.mana.current, data.mana.max);
    }
  }

  /**
   * Handle action completed event
   * @private
   */
  _handleActionCompleted(data) {
    this.loopUI._updateLoopStats();
    // Coalesced: a queue of instant/zero-cost actions completes several
    // per frame, and every un-throttled render wiped the DOM out from
    // under the user's mousedown.
    this._scheduleRender();
  }

  /**
   * Handle new action started event
   * @private
   */
  _handleNewActionStarted(data) {
    if (data.action) {
      this.loopUI._updateCurrentActionDisplay(data.action);
    }
  }

  /**
   * Handle queue completed event
   * @private
   */
  _handleQueueCompleted(data) {
    // Status line is now updated by _handlePauseStateChanged via the
    // loopState:pauseStateChanged event published after queue completion.

    // Auto-remove completed actions when the loop ends
    const loopState = this.loopUI.getLoopState ? this.loopUI.getLoopState() : null;
    if (loopState?.autoRemoveCompleted) {
      loopState.removeCompletedActions();
      this.loopUI.renderLoopPanel();
    }
  }

  /**
   * Handle state manager ready event
   * @private
   */
  _handleStateManagerReady(data) {
    this._stateManagerReady = true;
    if (this.loopUI.isLoopModeActive) {
      this._enableDiscoveryForLoopMode();
      // If no regions are expanded yet (e.g. auto-entered loop mode
      // before data loaded), expand the queue's ending region now that
      // the path has real region names. See pickInitialExpandedRegion.
      if (this.loopUI.expansionState.expandedRegions.size === 0) {
        const visit = this.loopUI.pickInitialExpandedRegion?.();
        if (visit) {
          this.loopUI.expansionState.setRegionExpanded(visit.name, true, visit.instance);
        }
      }
      logger.info('Re-rendering loop panel with full static data');
      this.loopUI.renderLoopPanel();
    }
  }

  /**
   * Handle snapshot updated event — re-render to reflect accessibility changes
   * @private
   */
  _handleSnapshotUpdated(data) {
    // Auto-remove completed actions if enabled
    const loopState = this.loopUI.getLoopState ? this.loopUI.getLoopState() : null;
    if (loopState?.autoRemoveCompleted) {
      loopState.removeCompletedActions();
    }
    this._scheduleRender();
  }

  /**
   * Handle rules loaded event — reset UI for new game/seed
   * @private
   */
  _handleRulesLoaded(data) {
    logger.info('Received stateManager:rulesLoaded - resetting loops UI');
    this.loopUI.renderLoopPanel();
  }

  /**
   * Handle discovery changed events
   * @private
   */
  _handleDiscoveryChanged(data) {
    const loopState = this.loopUI.getLoopState ? this.loopUI.getLoopState() : null;
    if (loopState?.autoRemoveCompleted) {
      // Disable repeat-explore for any regions that are now fully explored
      loopState.disableRepeatForExploredRegions();
      // Remove completed actions from the queue
      loopState.removeCompletedActions();
    }
    this._scheduleRender();
  }

  /**
   * Handle discovery mode changed event
   * @private
   */
  _handleDiscoveryModeChanged(data) {
    if (data && typeof data.active === 'boolean') {
      this.loopUI.isDiscoveryModeActive = data.active;
      logger.info(`Discovery mode changed: ${this.loopUI.isDiscoveryModeActive}`);
      if (this.loopUI.isLoopModeActive) {
        this.loopUI.renderLoopPanel();
      }
    }
  }

  /**
   * Handle discovery settings changed event
   * @private
   */
  _handleDiscoverySettingsChanged(data) {
    if (data && data.settings) {
      this.loopUI.discoverySettings.undiscoveredDisplay = data.settings.undiscoveredDisplay ?? 'hidden';
      this.loopUI.discoverySettings.clickDiscoversLocation = data.settings.clickDiscoversLocation ?? true;
      this.loopUI.discoverySettings.clickDiscoversRegion = data.settings.clickDiscoversRegion ?? false;
      this.loopUI.discoverySettings.disableLocationCheckUI = data.settings.disableLocationCheckUI ?? false;
      this.loopUI.discoverySettings.showUndiscoveredDetails = data.settings.showUndiscoveredDetails ?? false;
      this.loopUI.discoverySettings.showUndiscoveredRegionNames = data.settings.showUndiscoveredRegionNames ?? false;
      if (typeof data.settings.enableDiscoveryMode === 'boolean') {
        this.loopUI.isDiscoveryModeActive = data.settings.enableDiscoveryMode;
      }
      logger.info('Discovery settings updated');
      if (this.loopUI.isLoopModeActive) {
        this.loopUI.renderLoopPanel();
      }
    }
  }

  /**
   * Handle loop reset event
   * @private
   */
  _handleLoopReset(data) {
    // Auto-remove completed actions when the loop resets
    const loopState = this.loopUI.getLoopState ? this.loopUI.getLoopState() : null;
    if (loopState?.autoRemoveCompleted) {
      loopState.removeCompletedActions({ keepStopped: true });
    }

    this.loopUI._handleLoopReset(data);
    if (data.mana) {
      this.loopUI._updateManaDisplay(data.mana.current, data.mana.max);
    }
    this._redrawOpenList();
  }

  /**
   * Handle state loaded event
   * @private
   */
  _handleStateLoaded(data) {
    logger.info('Received loopState:stateLoaded event. Updating UI based on loaded state.');

    // Re-render panel
    this.loopUI.renderLoopPanel();

    // Get loopState reference
    const loopState = this.loopUI.getLoopState ? this.loopUI.getLoopState() : null;
    if (!loopState) return;

    // Update pause button
    this.loopUI._updatePauseButtonState(loopState.isPaused);

    // Update auto-restart button
    const autoRestartCheckbox = this.loopUI.rootElement.querySelector(
      '#loop-ui-toggle-auto-restart'
    );
    if (autoRestartCheckbox) {
      autoRestartCheckbox.checked = loopState.autoRestartQueue;
    }

    // Update speed slider and input
    const speedSlider = this.loopUI.rootElement.querySelector('#loop-ui-game-speed');
    const speedInput = this.loopUI.rootElement.querySelector('#loop-ui-speed-value');
    if (speedSlider && speedInput) {
      speedSlider.value = loopState.gameSpeed;
      speedInput.value = loopState.gameSpeed;
    }
  }

  /**
   * Handle explore action repeated event
   * @private
   */
  _handleExploreRepeated(data) {
    this.loopUI.regionsInQueue.add(data.regionName);
    // Fires from inside a running queue (repeat-explore re-queues itself),
    // so it belongs on the coalesced path with actionCompleted.
    this._scheduleRender();
  }

  /**
   * Handle gameState path updated event.
   * Re-renders the loops panel when the path changes, and triggers
   * auto-resume when in the waiting state and new actions are appended.
   * @private
   */
  _handlePathUpdated(data) {
    // Check for auto-resume before re-rendering
    const loopState = this.loopUI.getLoopState?.();
    if (loopState && loopState.getProcessingState() === 'waiting') {
      const queue = loopState.getActionQueue();
      if (queue.length > loopState.currentActionIndex) {
        loopState.resumeProcessing();
        return; // resumeProcessing will trigger its own UI updates
      }
    }

    logger.info('Received gameState:pathUpdated, re-rendering loop panel');
    // Path updates that come from gameState directly (e.g. exit/location
    // clicks routed through gameStateAPI.updatePath) don't fire
    // loopState:queueUpdated, so _handleQueueUpdated doesn't see them.
    // The scheduled render refreshes control button states too — Step in
    // particular toggles enabled when the queue grows from empty.
    this._scheduleRender();
  }

  /**
   * Handle set loop mode event
   * @private
   */
  _handleSetLoopMode(data) {
    const action = data?.action || 'toggle';
    // activatePanel defaults to true so existing callers (UI button
    // clicks etc.) keep the prior behavior. Auto-enter on rules-load
    // (when a preset's loop_costs is freshly applied) passes false so
    // the substrate panel that just came up isn't pushed out of view.
    const activatePanel = data?.activatePanel !== false;
    logger.info(`Received loops:setLoopMode with action: ${action}, current mode: ${this.loopUI.isLoopModeActive}, activatePanel: ${activatePanel}`);

    // requiresLoopMode invariant guard rail (M4). A substrate can declare
    // loopSupport.requiresLoopMode when its native economy is inseparable
    // from loop mode (jta: reset-to-zone-0 ≡ the loop-mode reset teleport
    // once zones are host regions). Disabling loop mode while such a world
    // is loaded leaves the host path/queue semantics of a game-initiated
    // region-yank undefined, so refuse a USER-initiated disable. The only
    // path here that would disable is the manual toggle button
    // (loopUI.js:334) or an explicit disable; the preset auto-DISABLE
    // (loops/index.js) carries `auto:true` and is exempt — it only ever
    // fires for a preset WITHOUT loop_costs (never a requires-loop-mode
    // world). Enabling is always allowed.
    const wouldDisable =
      this.loopUI.isLoopModeActive &&
      (action === 'disable' || action === 'toggle');
    if (wouldDisable && !data?.auto && this._worldRequiresLoopMode()) {
      logger.warn(
        'Refusing to disable loop mode: the loaded world contains a substrate that requires loop mode (loopSupport.requiresLoopMode). Load a different preset to leave loop mode.'
      );
      return;
    }

    // Get panelManager for panel activation (if available)
    const panelManagerInstance = (activatePanel && this.loopUI.getPanelManager)
      ? this.loopUI.getPanelManager()
      : null;

    switch (action) {
      case 'enable':
        if (!this.loopUI.isLoopModeActive) {
          // Check if cost data needs to be generated first
          const costDataManager = getCostDataManager();
          if (costDataManager && !costDataManager.isLoaded()) {
            // Cost data not loaded — check if sphere log is already available
            // (sphereState:dataLoaded may have already fired before this handler ran)
            const generateCosts = async () => {
              logger.info('Auto-generating costs before entering loop mode');
              await this.loopUI._handleGenerateCostsInline();
              // _handleGenerateCostsInline enables loop mode on success
            };

            const getSphereLogFn = centralRegistry.getPublicFunction('loopsCostDebugger', 'getSphereLog')
              || (() => null);
            const sphereLog = getSphereLogFn();

            if (sphereLog && sphereLog.length > 0) {
              // Sphere data already available — generate costs immediately
              logger.info('Sphere data already available — generating costs now');
              generateCosts();
            } else {
              // Wait for sphere log to become available
              logger.info('No cost data loaded — waiting for sphereState:dataLoaded to auto-generate costs');
              const unsubscribe = this.eventBus.subscribe('sphereState:dataLoaded', async () => {
                unsubscribe();
                logger.info('sphereState:dataLoaded received — auto-generating costs');
                await generateCosts();
              });
            }
          } else {
            this.loopUI.toggleLoopMode();
          }
          // Activate the loops panel when entering loop mode
          if (panelManagerInstance) {
            try {
              logger.info('Activating loopsPanel...');
              panelManagerInstance.activatePanel('loopsPanel');
            } catch (error) {
              logger.error('Error activating loopsPanel:', error);
            }
          }
        }
        break;
      case 'disable':
        if (this.loopUI.isLoopModeActive) {
          this.loopUI.toggleLoopMode();
        }
        break;
      case 'toggle':
      default:
        this.loopUI.toggleLoopMode();
        // If we're entering loop mode (after toggle), activate the panel
        if (this.loopUI.isLoopModeActive) {
          if (panelManagerInstance) {
            try {
              logger.info('Activating loopsPanel...');
              panelManagerInstance.activatePanel('loopsPanel');
            } catch (error) {
              logger.error('Error activating loopsPanel:', error);
            }
          }
        }
        break;
    }

    // Apply or restore discovery settings based on loop mode state.
    // Restore unconditionally when leaving loop mode — clearOverride
    // is a no-op for keys that have no override, so it's safe to
    // call even when loop mode was never active in this session.
    if (this.loopUI.isLoopModeActive && this._stateManagerReady) {
      this._enableDiscoveryForLoopMode();
    } else if (!this.loopUI.isLoopModeActive) {
      this._restoreDiscoverySettings();
    }
  }

  /**
   * True when the currently-loaded world contains any region whose
   * substrate declares loopSupport.requiresLoopMode. Enumerates the
   * procgen warehouse (region → substrate id) and checks the registry.
   * Returns false when no warehouse is loaded (non-procgen rules / test
   * harness) so the guard never blocks in those cases.
   * @private
   */
  _worldRequiresLoopMode() {
    try {
      const warehouse = centralRegistry
        .getPublicFunction('procgenPlayer', 'getWarehouse')?.();
      if (!warehouse?.values) return false;
      for (const entry of warehouse.values()) {
        const sub = entry?.substrate;
        if (!sub) continue;
        if (substrateRegistry.get(sub)?.loopSupport?.requiresLoopMode) {
          return true;
        }
      }
    } catch {
      // A lookup failure must not brick the toggle — fail open (allow).
    }
    return false;
  }

  /**
   * Enable discovery mode with loop-appropriate settings.
   *
   * The discovery module owns the overrides (discovery/worldDiscoveryMode.js
   * — the bundle, and the loaded world's `discovery_mode` choice). They are
   * settingsManager session overrides ({persist: false}), so the forced values
   * never reach localStorage: when loop mode exits (or the page reloads), the
   * user's saved settings resurface unchanged. Its writer is serialised; the
   * enable/restore pair this replaced could interleave and leave
   * enableDiscoveryMode stuck on after loop mode ended.
   * @private
   */
  async _enableDiscoveryForLoopMode() {
    await this._syncDiscoveryOverrides(true);
    logger.info('Discovery mode overridden for loop mode (session-only)');
  }

  /**
   * Drop the loop-mode overrides so the user's saved discovery settings (or
   * the world's own discovery choice) resurface.
   * @private
   */
  async _restoreDiscoverySettings() {
    await this._syncDiscoveryOverrides(false);
    logger.info('Discovery overrides cleared');
  }

  /** @private */
  async _syncDiscoveryOverrides(loopActive) {
    const sync = centralRegistry.getPublicFunction('discovery', 'syncDiscoveryOverrides');
    if (typeof sync === 'function') await sync({ loopActive });
  }
}

export default EventCoordinator;
