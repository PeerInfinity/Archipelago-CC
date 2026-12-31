// regionUI.js
import { subscribeWithReplay } from '../../app/core/eventBus.js';
import { stateManagerProxySingleton as stateManager, getLastRawJsonData } from '../stateManager/index.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { isRegionReachable } from '../regionView/regionViewModel.js';
import { PathAnalyzerUI } from '../pathAnalyzer/index.js';
import commonUI from '../commonUI/index.js';
import messageHandler from '../client/core/messageHandler.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import settingsManager from '../../app/core/settingsManager.js';
import { debounce } from '../commonUI/index.js';
import { REGION_PANEL_ORIGINATOR } from '../regionView/clickActions.js';
import { primaryStartRegion } from '../regionView/regionActions.js';
import { mountPanelClickStrip } from '../regionView/panelClickStrip.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
// Import the exported dispatcher from the module's index
import { moduleDispatcher, getModuleEventBus } from './index.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { getRegionMovesFromPath } from '../shared/pathUtils.js';
import {
  resetUnknownEvaluationCounter,
  logAndGetUnknownEvaluationCounter,
} from '../commonUI/index.js';
import { RegionBlockBuilder } from './regionBlockBuilder.js';
import { DisplaySettingsManager } from './displaySettingsManager.js';
import { ExpansionStateManager } from './expansionStateManager.js';
import { blockKeyOf } from '../loops/blockIdentity.js';
import { NO_FOLD, foldPath, foldWith, levelFoldOf, mostDirectPart } from './levelFold.js';
import { NavigationManager } from './navigationManager.js';
import { RegionRenderer } from './regionRenderer.js';
import { EventCoordinator } from './eventCoordinator.js';
import { clearRegionsLoading, showRegionsLoading, SECTION_IDS, CONTENT_IDS } from './regionsLoadingState.js';
import { getSlotRulesPending, showRulesPendingNotice, clearRulesPendingNotice, RULES_PENDING_EVENTS } from '../commonUI/rulesPendingNotice.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('regionUI', message, ...data);
  } else {
    const consoleMethod =
      console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[regionUI] ${message}`, ...data);
  }
}

export class RegionUI {
  constructor(container, componentState) {
    this.container = container;
    this.componentState = componentState;
    Object.defineProperty(this, 'eventBus', { get: () => getModuleEventBus(), configurable: true });

    // Add instance property for unsubscribe handles
    this.unsubscribeHandles = [];

    /**
     * visitedRegions is an array of objects:
     * [{ name: 'Links House', expanded: true, uid: 0 }, ...]
     */
    this.visitedRegions = [];
    this.originalRegionOrder = [];
    this.rulesLoadedHandlerCompleted = false;
    this.renderDeferralAttempted = false;

    // A simple counter to give each visited region block a unique ID
    this.nextUID = 1;

    // If set to true, we'll show **all** regions, ignoring the visited chain
    this.showAll = false;
    // If set to true, we'll show the full visited path. If false, only show last region
    this.showPaths = true;
    this.isInitialized = false; // Add flag
    this.navigationTarget = null; // Add navigation target state
    this.isDiscoveryModeActive = false; // Track discovery mode state

    // Discovery settings cache
    this.discoverySettings = {
      undiscoveredDisplay: 'hidden',
      clickDiscoversLocation: true,
      clickDiscoversRegion: false,
      disableLocationCheckUI: false,
      showUndiscoveredDetails: false
    };

    // Create root element first (needed for DisplaySettingsManager)
    this.rootElement = this.createRootElement();

    // Create the display settings manager
    this.displaySettings = new DisplaySettingsManager(settingsManager, this.rootElement);

    // Create the expansion state manager
    this.expansionState = new ExpansionStateManager();

    // Create the navigation manager
    this.navigationManager = new NavigationManager(this.eventBus);

    // Create the path analyzer and block builder
    this.pathAnalyzer = new PathAnalyzerUI(this);
    this.regionBlockBuilder = new RegionBlockBuilder(this);

    // Create the region renderer
    this.regionRenderer = new RegionRenderer(this.regionBlockBuilder);

    // Store reference to stateManager for event coordinator
    this.stateManager = stateManager;

    // Create the event coordinator (note: subscribeToEvents called in initialize())
    this.eventCoordinator = new EventCoordinator(this.eventBus, this);

    this.regionsContainer = this.rootElement.querySelector(
      '#region-details-container' // Changed selector
    );
    this.statusElement = null; // Initialize status element ref

    this.container.element.appendChild(this.rootElement);
    // What a click on a location here runs, by this panel's own setting; a change redraws the "Queued" labels.
    this.clicks = mountPanelClickStrip({ panelId: 'regions', host: this.rootElement, eventBus: this.eventBus,
      onChange: () => { if (stateManager.getLatestStateSnapshot()) this.update(); } });

    // Event listeners for controls on the static rootElement can be attached here
    this.attachEventListeners();

    // Defer full data-dependent initialization (including _subscribeToEvents via initialize)
    const readyHandler = (eventPayload) => {
      log(
        'info',
        '[RegionUI] Received app:readyForUiDataLoad. Initializing base panel structure and event listeners.'
      );
      this.initialize(); // This will call _subscribeToEvents

      // DO NOT proactively fetch data or render here.
      // Static data (like original orders) will be fetched on 'stateManager:rulesLoaded'.
      // Full render will occur on 'stateManager:ready'.

      // Initialize display settings manager (loads persisted settings)
      this.displaySettings.initialize().then(() => {
        // Sync showAll from display settings
        this.showAll = this.displaySettings.getSetting('showAll');
        this.showPaths = this.displaySettings.getSetting('showPaths');
        log('info', '[RegionUI] Display settings loaded and synced');
      }).catch(error => {
        log('error', '[RegionUI] Failed to initialize display settings:', error);
      });

      // Load initial discovery settings, then apply discovery-mode
      // visibility. Without this follow-up call, the
      // #region-show-undiscovered checkbox stays hidden until the
      // user toggles discovery mode (which fires discovery:modeChanged
      // and runs updateDiscoveryControlsVisibility through that path).
      this.loadDiscoverySettings()
        .then(() => this.eventCoordinator?.updateDiscoveryControlsVisibility?.())
        .catch(error => {
          log('error', '[RegionUI] Failed to load discovery settings:', error);
        });

      this.isInitialized = true; // Mark that basic panel setup is done.
      log(
        'info',
        '[RegionUI] Basic panel setup complete after app:readyForUiDataLoad. Awaiting StateManager readiness.'
      );

      this.eventBus.unsubscribe('app:readyForUiDataLoad', readyHandler);
    };
    // ⛓ late-panel-setup: a panel created after boot gets the payload it missed, once.
    subscribeWithReplay(this.eventBus, 'app:readyForUiDataLoad', readyHandler);

    this.container.on('destroy', () => {
      this.onPanelDestroy();
    });
  }

  // Called by PanelManager when panel is created/shown
  initialize() {
    log('info', '[RegionUI] Initializing panel...');
    this.isInitialized = false; // Reset flag
    this.clear(); // Clear previous state
    this._subscribeToEvents(); // Subscribe here
    this.updateElementVisibility(); // Apply initial visibility settings
    // Initial render is triggered by stateManager:ready
  }

  _subscribeToEvents() {
    log('info', '[RegionUI] Subscribing instance to EventBus events...');
    // Delegate to event coordinator
    this.eventCoordinator.subscribeToEvents();

    // NOTE: user:regionMove is handled via EventDispatcher in index.js, not EventBus
    // The handleRegionMove dispatcher handler calls moveToRegion() on this UI instance
    // DO NOT subscribe to user:regionMove via EventBus - it should only use EventDispatcher

    log('info', '[RegionUI] Event subscriptions complete.');
  }

  getRegionDisplayElements(regionData) {
    // Delegate to displaySettings
    return this.displaySettings.getRegionDisplayElements(regionData);
  }

  onPanelDestroy() {
    log('info', '[RegionUI] Cleaning up subscriptions...');
    // Delegate to event coordinator for unsubscribing
    this.eventCoordinator.unsubscribeAll();
    this.pathAnalyzer?.dispose?.();
    this.clicks?.destroy();
    log('info', '[RegionUI] Cleanup complete.');
  }

  dispose() {
    this.onPanelDestroy();
  }

  createRootElement() {
    const element = document.createElement('div');
    element.classList.add('regions-panel-container', 'panel-container');
    element.style.display = 'flex';
    element.style.flexDirection = 'column';
    element.style.height = '100%';
    element.style.overflow = 'hidden';

    element.innerHTML = `
      <div class="control-group region-controls" style="padding: 0.5rem; border-bottom: 1px solid #666; flex-shrink: 0;">
        <div style="display: flex; align-items: center; margin-bottom: 10px;">
          <div class="controls-header" style="cursor: pointer; user-select: none; display: flex; align-items: center; padding: 5px 10px; border: 1px solid #555; border-radius: 4px; margin-right: 10px;">
            <span class="collapse-indicator" style="margin-right: 5px; transition: transform 0.3s; transform: rotate(-90deg);">▼</span>
            <span style="font-weight: bold;">Controls</span>
          </div>
          <input type="search" id="region-search" placeholder="Search regions..." style="flex-grow: 1; margin-right: 10px;">
          <select id="region-sort-select" style="margin-right: 10px;">
            <option value="original">Original Order</option>
            <option value="alphabetical">Sort Alphabetical</option>
            <option value="accessibility_original">Sort by Accessibility (Original)</option>
            <option value="accessibility">Sort by Accessibility (Name)</option>
            <!-- Add original order later if needed for regions -->
          </select>
          <button id="expand-collapse-all">Expand All</button>
        </div>
        <div class="controls-content" style="display: none;">
          <div style="margin-bottom: 10px;">
            <label style="margin-right: 10px;">
              <input type="checkbox" id="region-show-reachable" checked />
              Show Reachable
            </label>
            <label style="margin-right: 10px;">
              <input type="checkbox" id="region-show-unreachable" checked />
              Show Unreachable
            </label>
            <label style="margin-right: 10px;">
              <input type="checkbox" id="show-all-regions" />
              Show All Regions
            </label>
            <label style="margin-right: 10px;">
              <input type="checkbox" id="show-paths" checked />
              Show Paths
            </label>
            <select id="region-levels-select" style="margin-right: 10px;">
              <option value="whole">Whole regions</option>
              <option value="parts">Subregions</option>
            </select>
            <div id="region-levels-why" style="display: none; color: #aaa; font-size: 12px;">While Loop mode is on, every region is one block: no subregions and no exits inside a region.</div>
            <label style="margin-right: 10px; display: none;"> <!-- Controlled by discovery mode -->
              <input type="checkbox" id="region-show-undiscovered" checked />
              Show Undiscovered
            </label>
          </div>
          <div style="border-top: 1px solid #555; padding-top: 10px;">
            <span style="font-weight: bold; display: block; margin-bottom: 5px;">Region Block Visibility:</span>
            <label style="margin-right: 10px;">
              <input type="checkbox" id="show-entrances" checked />
              Show Entrances
            </label>
            <label style="margin-right: 10px;">
              <input type="checkbox" id="show-exits" checked />
              Show Exits
            </label>
            <label style="margin-right: 10px;">
              <input type="checkbox" id="show-inner-exits" />
              Show Exits Inside a Region
            </label>
            <label style="margin-right: 10px;">
              <input type="checkbox" id="show-locations" checked />
              Show Locations
            </label>
            <label style="margin-right: 10px;">
              <input type="checkbox" id="show-logic-trees" checked />
              Show Logic Trees
            </label>
          </div>
          <div style="margin-top: 10px;">
            <label style="margin-right: 10px;">
              <span style="font-weight: bold;">Section Order:</span>
              <select id="section-order-select" style="margin-left: 5px;">
                <option value="entrances-exits-locations">Entrances → Exits → Locations</option>
                <option value="entrances-locations-exits">Entrances → Locations → Exits</option>
                <option value="exits-entrances-locations">Exits → Entrances → Locations</option>
                <option value="exits-locations-entrances">Exits → Locations → Entrances</option>
                <option value="locations-entrances-exits">Locations → Entrances → Exits</option>
                <option value="locations-exits-entrances">Locations → Exits → Entrances</option>
              </select>
            </label>
          </div>
        </div>
      </div>
      <div id="region-details-container" style="flex-grow: 1; overflow-y: auto; padding: 0.5rem;">
          <div id="accessibility-sorted-sections">
            <div id="available-regions-section" class="region-category">
                <h3>Available</h3>
                <div id="available-content" class="region-category-content"></div>
            </div>
            <div id="unavailable-regions-section" class="region-category">
                <h3>Unavailable / Unknown</h3>
                <div id="unavailable-content" class="region-category-content"></div>
            </div>
             <!-- Add other sections if needed (e.g., completed) -->
          </div>
          <div id="general-sorted-list-section" style="display: none;">
              <div id="general-sorted-list-content" class="region-category-content"></div>
          </div>
      </div>
    `;
    return element;
  }

  getRootElement() {
    return this.rootElement;
  }

  attachEventListeners() {
    // Collapsible controls header
    const controlsHeader = this.rootElement.querySelector('.controls-header');
    const controlsContent = this.rootElement.querySelector('.controls-content');
    const collapseIndicator = this.rootElement.querySelector('.collapse-indicator');
    
    if (controlsHeader && controlsContent && collapseIndicator) {
      controlsHeader.addEventListener('click', () => {
        const isCollapsed = controlsContent.style.display === 'none';
        controlsContent.style.display = isCollapsed ? '' : 'none';
        collapseIndicator.style.transform = isCollapsed ? 'rotate(0deg)' : 'rotate(-90deg)';
      });
    }

    // Search Input
    const searchInput = this.rootElement.querySelector('#region-search');
    if (searchInput) {
      searchInput.addEventListener(
        'input',
        debounce(() => this.renderAllRegions(), 250)
      );
    }

    // Sort Select
    const sortSelect = this.rootElement.querySelector('#region-sort-select');
    if (sortSelect) {
      sortSelect.addEventListener('change', (e) => {
        this.displaySettings.setSetting('sortMethod', e.target.value, true);
        this.renderAllRegions();
      });
    }

    // Filter Checkboxes
    const reachableCheckbox = this.rootElement.querySelector(
      '#region-show-reachable'
    );
    if (reachableCheckbox) {
      reachableCheckbox.addEventListener('change', (e) => {
        this.displaySettings.setSetting('showReachable', e.target.checked, true);
        this.renderAllRegions();
      });
    }
    const unreachableCheckbox = this.rootElement.querySelector(
      '#region-show-unreachable'
    );
    if (unreachableCheckbox) {
      unreachableCheckbox.addEventListener('change', (e) => {
        this.displaySettings.setSetting('showUnreachable', e.target.checked, true);
        this.renderAllRegions();
      });
    }

    // Existing Show All/Visited Path Checkbox
    const showAllRegionsCheckbox =
      this.rootElement.querySelector('#show-all-regions');
    if (showAllRegionsCheckbox) {
      showAllRegionsCheckbox.addEventListener('change', (e) => {
        this.showAll = e.target.checked;
        // Persist setting
        this.displaySettings.setSetting('showAll', this.showAll, true);

        // When switching from "Show All" to navigation mode, clean up the visitedRegions array
        if (!this.showAll) {
          // Remove all entries with UIDs starting with "all_" (these were added for "Show All" mode)
          this.visitedRegions = this.visitedRegions.filter(region =>
            !region.uid.toString().startsWith('all_')
          );

          // If no navigation regions remain, show the start region
          if (this.visitedRegions.length === 0) {
            const startRegion = this.getPrimaryStartRegion();
            if (startRegion) this.showStartRegion(startRegion);
          }
        }

        this.renderAllRegions();
      });
    }

    // Show Paths checkbox
    const showPathsCheckbox = this.rootElement.querySelector('#show-paths');
    if (showPathsCheckbox) {
      showPathsCheckbox.addEventListener('change', (e) => {
        this.showPaths = e.target.checked;
        // Persist setting
        this.displaySettings.setSetting('showPaths', this.showPaths, true);
        this.renderAllRegions();
      });
    }

    // Show Undiscovered checkbox (discovery mode). Persisted as a
    // regions-panel display setting — controls how the panel renders
    // undiscovered content, not the discovery data itself.
    const showUndiscoveredCheckbox = this.rootElement.querySelector('#region-show-undiscovered');
    if (showUndiscoveredCheckbox) {
      showUndiscoveredCheckbox.addEventListener('change', (e) => {
        this.displaySettings.setSetting('showUndiscovered', e.target.checked, true);
        this.renderAllRegions();
      });
    }

    // Visibility checkboxes for region block elements
    const showEntrancesCheckbox = this.rootElement.querySelector('#show-entrances');
    if (showEntrancesCheckbox) {
      showEntrancesCheckbox.addEventListener('change', (e) => {
        this.displaySettings.setSetting('showEntrances', e.target.checked, true);
        this.updateElementVisibility();
      });
    }

    const showExitsCheckbox = this.rootElement.querySelector('#show-exits');
    if (showExitsCheckbox) {
      showExitsCheckbox.addEventListener('change', (e) => {
        this.displaySettings.setSetting('showExits', e.target.checked, true);
        this.updateElementVisibility();
      });
    }

    this.rootElement.querySelector('#show-inner-exits')?.addEventListener('change', (e) => {
      this.displaySettings.setSetting('showInnerExits', e.target.checked, true);
      this.renderAllRegions();
    });
    this.rootElement.querySelector('#region-levels-select')?.addEventListener('change', (e) => {
      this.displaySettings.setSetting('wholeRegions', e.target.value === 'whole', true);
      this.renderAllRegions();
    });

    const showLocationsCheckbox = this.rootElement.querySelector('#show-locations');
    if (showLocationsCheckbox) {
      showLocationsCheckbox.addEventListener('change', (e) => {
        this.displaySettings.setSetting('showLocations', e.target.checked, true);
        this.updateElementVisibility();
      });
    }

    const showLogicTreesCheckbox = this.rootElement.querySelector('#show-logic-trees');
    if (showLogicTreesCheckbox) {
      showLogicTreesCheckbox.addEventListener('change', (e) => {
        this.displaySettings.setSetting('showLogicTrees', e.target.checked, true);
        this.updateElementVisibility();
      });
    }

    // Section order dropdown
    const sectionOrderSelect = this.rootElement.querySelector('#section-order-select');
    if (sectionOrderSelect) {
      sectionOrderSelect.addEventListener('change', (e) => {
        this.displaySettings.setSetting('sectionOrder', e.target.value, true);
        this.renderAllRegions();
      });
    }

    const expandCollapseAllButton = this.rootElement.querySelector(
      '#expand-collapse-all'
    );
    if (expandCollapseAllButton) {
      expandCollapseAllButton.addEventListener('click', () => {
        if (expandCollapseAllButton.textContent === 'Expand All') {
          this.expandAllRegions();
          expandCollapseAllButton.textContent = 'Collapse All';
        } else {
          this.collapseAllRegions();
          expandCollapseAllButton.textContent = 'Expand All';
        }
      });
    }
  }

  /** False too while the game state isn't there yet: a panel can subscribe before it. */
  isLoopMode() {
    try { return getGameStateSingleton()?.isLoopModeActive === true; } catch { return false; }
  }

  /** Loop mode went on or off: it shows whole regions only (`levelFold`), and the player's own choice comes back after it. */
  loopModeChanged() {
    this.displaySettings.setWholeOnly(this.isLoopMode());
  }

  /**
   * The split levels this panel shows as one block each: none in its "Subregions" setting. In Loop mode always, and with them every
   * block of the Loops panel (⚖ the maintainer 2026-12-30, 3b634186, 986eaa73). Kept for the loaded world: other rules are another
   * regions Map or another raw payload, so a load drops it.
   */
  levelFold() {
    const regions = stateManager.getStaticData()?.regions;
    const inLoopMode = this.isLoopMode();
    if (!regions || (!inLoopMode && this.displaySettings.getSetting('wholeRegions') === false)) return NO_FOLD;
    const raw = getLastRawJsonData();
    if (this._fold?.regions !== regions || this._fold.raw !== raw) {
      const fold = levelFoldOf(regions.keys(), {
        rules: raw?.rawJsonData ?? null, playerId: raw?.selectedPlayerInfo?.playerId ?? '1', registry: substrateRegistry,
      });
      this._fold = { regions, raw, fold };
    }
    if (!inLoopMode) return this._fold.fold;
    const levels = centralRegistry.getPublicFunction('loops', 'getLoopState')?.()?.levels?.() ?? null;
    if (this._fold.levels !== levels || !this._fold.inLoops) Object.assign(this._fold, { levels, inLoops: foldWith(this._fold.fold, levels?.groups) });
    return this._fold.inLoops;
  }

  /** Is `to` another part of `from`'s level, in a view that shows the level as one block? A click on such an exit doesn't move the player. */
  staysInLevel(from, to) {
    const fold = this.levelFold();
    return from !== to && fold.keyOf(from) === fold.keyOf(to);
  }

  /** `levelFold.js` `mostDirectPart` over the world as it is now. */
  mostDirectPart(parts) {
    const snapshot = stateManager.getLatestStateSnapshot();
    const openExitsOf = this._openExits();
    return mostDirectPart(parts, {
      current: getGameStateSingleton().getCurrentRegion(),
      isReachable: (name) => isRegionReachable(snapshot, name),
      openExitsOf: (name) => openExitsOf(name).map((exit) => exit.connected_region),
    });
  }

  /** region → its exits whose own rule is met now. */
  _openExits() {
    const staticData = stateManager.getStaticData();
    const si = createSnapshotInterface(stateManager.getLatestStateSnapshot(), staticData);
    const open = (exit) => {
      try { return !exit.access_rule || evaluateRule(exit.access_rule, si) === true; } catch { return false; }
    };
    return (name) => (staticData.regions.get(name)?.exits ?? []).filter(open);
  }

  clear() {
    log('info', '[RegionUI] Clearing visited regions state.');
    this.visitedRegions = [];
    this._openBeforeEmpty = null;
    this.nextUID = 1;
    this.expansionState.clearAll(); // Clear all expansion state (both modes)
  }
  
  /**
   * Update visitedRegions from gameState path data
   * @param {Array} path - Path array from gameState
   * @param {Map} regionCounts - Region instance counts from gameState
   * @param {?Array} rows - in Loop mode the rooms of the whole queue, grey ones too (`loops/drawnWay.js`)
   */
  updateFromGameStatePath(path, regionCounts, rows = null) {
    if (rows?.length > 0) {
      this._showQueueRooms(rows, path.length === 0 && rows.length === 1);
      return;
    }
    if (!path || path.length === 0) {
      // Path is empty before any moves are made — this is normal at startup
      return;
    }
    
    // Standard navigation behavior: only the last (current) region should be expanded
    // Reset visitedRegions and rebuild from path
    this.visitedRegions = [];
    this._openBeforeEmpty = null;
    this.nextUID = 1;
    
    const regionMoves = getRegionMovesFromPath(path);

    // Include the start region (source of the first move) so the full path is shown
    if (regionMoves.length > 0 && regionMoves[0].sourceRegion) {
      const startRegion = regionMoves[0].sourceRegion;
      const uid = this.nextUID++;
      this.visitedRegions.push({
        name: startRegion,
        expanded: false,
        uid: uid,
      });
      this.expansionState.setExpanded(startRegion, false, 'navigation', uid);
    }

    regionMoves.forEach((pathEntry, index) => {
      const uid = this.nextUID++;
      const isLastRegion = index === regionMoves.length - 1;

      // Only the last region (current region) should be expanded
      const expanded = isLastRegion;

      this.visitedRegions.push({
        name: pathEntry.destinationRegion,
        expanded: expanded, // Note: This property is kept for backward compatibility but not used
        uid: uid,
        exitUsed: pathEntry.exitUsed,
        instanceNumber: pathEntry.instanceNumber
      });

      // Update expansion state manager
      this.expansionState.setExpanded(
        pathEntry.destinationRegion,
        expanded,
        'navigation',
        pathEntry.instanceNumber || uid
      );
    });

    // Update the display
    this.renderAllRegions();
  }

  /**
   * One block per room of the Loops queue. The one the player's way ends in opens by itself, and closes when the way ends elsewhere.
   * One the player has opened or clicked in stays open (⚖ the maintainer 2026-12-29, f82c633e): it is known again by its number, a
   * level by its blocks of the Loops panel, not by where it stands in the list. `isEmpty`: the queue is empty and `rows` the start
   * alone; what was open is remembered for the next queue, since the Playback Bot empties the queue before it writes each loop.
   */
  _showQueueRooms(rows, isEmpty = false) {
    const drawn = () => foldPath(this.visitedRegions, this.levelFold()).filter((r) => r.block);
    const namesOf = (r) => (r.blockOfPart ? [...r.blockOfPart.values()] : [{ region: r.name, instance: r.instanceNumber }]).map((b) => blockKeyOf(b.region, b.instance));
    const kept = new Set(drawn().filter((r) => r.uid !== this._openedByItself && this.expansionState.isExpanded(r.name, 'navigation', r.instanceNumber)).flatMap(namesOf).concat(this._openBeforeEmpty ?? []));
    this._openBeforeEmpty = isEmpty ? [...kept] : null;
    this.nextUID = 1;
    this.visitedRegions = rows.map(({ region, ...row }) => ({ ...row, name: region, uid: this.nextUID++, instanceNumber: row.instance, expanded: false }));
    for (const { name, instanceNumber } of this.visitedRegions) this.expansionState.setExpanded(name, false, 'navigation', instanceNumber);
    this._openedByItself = null;
    for (const r of drawn()) {
      const isKept = namesOf(r).some((name) => kept.has(name));
      if (isKept || r.wayEnd) this.expansionState.setExpanded(r.name, true, 'navigation', r.instanceNumber);
      if (r.wayEnd && !isKept) this._openedByItself = r.uid;
    }
    this.renderAllRegions();
  }

  /** The player has used the block drawn with `uid`: when it had opened by itself, it is now one they opened. */
  _keepOpen(uid) {
    if (String(uid) === String(this._openedByItself)) this._openedByItself = null;
  }

  /**
   * The Loops panel's block that a click on what belongs to `region` acts at, in the block drawn with `uid`: `{region, instance}`.
   * Null when this panel does not draw the queue (with "Show All" no block has a `uid` of the queue's), and for a part of a level that the queue does not come to in that stay.
   */
  loopBlockOf(uid, region) {
    if (uid === undefined) return null;
    const drawn = foldPath(this.visitedRegions, this.levelFold()).find((r) => String(r.uid) === String(uid));
    if (drawn?.blockOfPart) return drawn.blockOfPart.get(region) ?? null;
    return drawn?.block ?? null;
  }

  /** A click on a location of a region block (`uid`: which one): this panel's own click settings decide what runs. */
  handleLocationClick(locationDef, regionName, uid) {
    const region = locationDef.region || regionName;
    const loopBlock = this.loopBlockOf(uid, region);
    this._keepOpen(uid);
    return this.clicks.run({ regionName: region, locationName: locationDef.name, ...(loopBlock ? { loopBlock } : {}) }, {
      eventBus: this.eventBus,
      dispatcher: moduleDispatcher,
      gameState: getGameStateSingleton(),
      originators: { check: REGION_PANEL_ORIGINATOR },
    });
  }

  /**
   * A click on an exit of a region block, or on an entrance (`exit` is then the way back): this panel's own click settings
   * decide what runs. `goThrough()` is "Go through it now"; what it answers, the panel says (`path.takeExit`).
   * @param {{name: string, region: string, connected_region: string, access_rule?: object}} exit
   * @param {number|string} [uid] - of the block clicked in
   */
  handleExitClick(exit, goThrough, uid) {
    const loopBlock = this.loopBlockOf(uid, exit.region);
    this._keepOpen(uid);
    return this.clicks.run({ regionName: exit.region, exitName: exit.name }, {
      eventBus: this.eventBus,
      takeExitNow: ({ loopQueue }) => {
        if (loopQueue) {
          moduleDispatcher.publish('user:exitClicked', {
            exitName: exit.name, sourceRegion: exit.region, destinationRegion: exit.connected_region, accessRule: exit.access_rule,
            isDiscovered: discoveryStateSingleton.isExitDiscovered(exit.region, exit.name), loopQueue, ...(loopBlock ? { loopBlock } : {}),
          });
          return { ok: true };
        }
        return goThrough() ?? { ok: true };
      },
    }, 'exit');
  }

  update() {
    // Renamed from renderAllRegions to update, to be consistent with other panels
    log('info', '[RegionUI] update() called, calling renderAllRegions().');
    this.renderAllRegions();
  }

  /**
   * The start region that the rules declare, falling back to the first region in static data.
   * @returns {string|null} The start region name, or null if no regions available
   */
  getPrimaryStartRegion() {
    return primaryStartRegion({ stateManager: this.stateManager });
  }

  /** The one block drawn after a load: the region the player is in, which a skipped menu makes another than the start. */
  regionAtLoad() {
    const here = getGameStateSingleton()?.getCurrentRegion?.();
    return this.stateManager.getStaticData()?.regions?.has(here) ? here : this.getPrimaryStartRegion();
  }

  async showStartRegion(startRegionName) {
    log(
      'info',
      `[RegionUI] Attempting to show start region: ${startRegionName}`
    );
    const staticData = stateManager.getStaticData();
    const snapshot = stateManager.getLatestStateSnapshot();

    // Ensure staticData and regions are available before proceeding
    if (!staticData || !staticData.regions || !snapshot) {
      log(
        'warn',
        `[RegionUI] Warning: start region ${startRegionName} not found or state/static data not ready.`
      );
      this.visitedRegions = []; // Clear if data not ready
      return;
    }

    // Check if the start region exists in the static data
    if (!staticData.regions.get(startRegionName)) {
      log(
        'warn',
        `[RegionUI] Start region ${startRegionName} does not exist in static region data.`
      );
      this.visitedRegions = []; // Clear if region doesn't exist
      return;
    }

    log('info', `[RegionUI] Setting start region: ${startRegionName}`);
    const uid = this.nextUID++;
    this.visitedRegions = [
      {
        name: startRegionName,
        expanded: true, // Note: This property is kept for backward compatibility but not used
        uid: uid,
      },
    ];

    // Update expansion state manager
    this.expansionState.setExpanded(
      startRegionName,
      true,
      'navigation',
      uid // Start region doesn't have instanceNumber, use uid
    );

    this.update(); // Update display after setting start region
  }

  moveToRegion(oldRegionName, newRegionName, sourceUID) {
    // The Regions module no longer directly manages the path - it's handled by gameState
    // This method is called when the module receives a user:regionMove event
    // The actual path update happens in gameState, and we'll receive the update via gameState:pathUpdated
    
    log('info', `[RegionUI] moveToRegion called: ${oldRegionName} -> ${newRegionName} (UID: ${sourceUID})`);
    
    // If we clicked on a region in the path to navigate backwards
    if (sourceUID && !this.showAll) {
      // Find which instance of the region this is based on UID
      let instanceNumber = 0;
      let foundRegion = null;
      
      for (const vr of this.visitedRegions) {
        if (vr.name === oldRegionName) {
          instanceNumber++;
        }
        if (vr.uid == sourceUID) {
          foundRegion = vr;
          break;
        }
      }
      
      if (foundRegion && foundRegion.instanceNumber) {
        // Use the instance number from the visitedRegions entry if available
        instanceNumber = foundRegion.instanceNumber;
      }
      
      // Check if we're navigating backwards (clicking on an earlier region in the path)
      const currentIndex = this.visitedRegions.findIndex(r => r.uid == sourceUID);
      const isLastRegion = currentIndex === (this.visitedRegions.some((r) => r.wayEnd) ? this.visitedRegions.findIndex((r) => r.wayEnd) : this.visitedRegions.length - 1);
      
      if (!isLastRegion && currentIndex >= 0) {
        // Navigating backwards - trim the path at this region
        log('info', `[RegionUI] Navigating backwards to ${oldRegionName} instance ${instanceNumber}`);
        if (this.eventBus) {
          this.eventBus.publish('gameState:trimPath', {
            regionName: oldRegionName,
            instanceNumber: instanceNumber
          });
        }
        return;
      }
    }
    
    // For forward navigation or "Show All" mode, the gameState will handle the path update
    // We'll receive the updated path via gameState:pathUpdated event
  }

  toggleRegionByUID(uid) {
    // Determine mode and region info from UID
    let mode, regionName, instanceNumber;

    if (typeof uid === 'string' && uid.startsWith('all_')) {
      // "Show All" mode region
      mode = 'showAll';
      regionName = uid.substring(4); // Extract region name from "all_RegionName"
      instanceNumber = null;
    } else {
      // Navigation mode region
      mode = 'navigation';
      const block = this.visitedRegions.find((r) => r.uid === uid);
      if (block) {
        regionName = block.name;
        instanceNumber = block.instanceNumber || uid; // Use instanceNumber if available, otherwise fall back to uid
      } else {
        log('warn', `toggleRegionByUID: Block with UID ${uid} not found`);
        return;
      }
    }

    // Toggle via expansion state manager
    this._keepOpen(uid);
    this.expansionState.toggleExpanded(regionName, mode, instanceNumber);
    this.renderAllRegions();
  }

  expandAllRegions() {
    // Use staticData for the list of all regions
    const staticData = stateManager.getStaticData();
    if (this.showAll) {
      if (!staticData || !staticData.regions) {
        // Check staticData
        log(
          'warn',
          '[RegionUI] Static region data not ready in expandAllRegions'
        );
        return;
      }
      // Use expansion state manager for "Show All" mode
      const fold = this.levelFold();
      const regionNames = Array.from(new Set(Array.from(staticData.regions.keys(), fold.keyOf)));
      this.expansionState.expandAll(regionNames, 'showAll');
    } else {
      // Navigation mode - expand each instance individually to avoid duplicate name overwrites
      this._keepOpen(this._openedByItself);
      this.visitedRegions.forEach((region) => {
        this.expansionState.setExpanded(
          region.name,
          true,
          'navigation',
          region.instanceNumber || region.uid
        );
      });
    }
    this.renderAllRegions();
  }

  collapseAllRegions() {
    // Use staticData for the list of all regions
    const staticData = stateManager.getStaticData();
    if (this.showAll) {
      if (!staticData || !staticData.regions) {
        // Check staticData
        log(
          'warn',
          '[RegionUI] Static region data not ready in collapseAllRegions'
        );
        return;
      }
      // Use expansion state manager for "Show All" mode
      const fold = this.levelFold();
      const regionNames = Array.from(new Set(Array.from(staticData.regions.keys(), fold.keyOf)));
      this.expansionState.collapseAll(regionNames, 'showAll');
    } else {
      // Navigation mode - collapse each instance individually to avoid duplicate name overwrites
      this.visitedRegions.forEach((region) => {
        this.expansionState.setExpanded(
          region.name,
          false,
          'navigation',
          region.instanceNumber || region.uid
        );
      });
    }
    this.renderAllRegions();
  }

  renderAllRegions() {
    log('info', '[RegionUI] renderAllRegions called.');

    // Ensure the panel's basic initialization (DOM structure, non-data listeners) is done.
    if (!this.isInitialized) {
      log(
        'warn',
        '[RegionUI renderAllRegions] Panel not yet initialized by app:readyForUiDataLoad. Aborting display update.'
      );
      return;
    }

    // sdc-waiting-screen: while this slot's rules are pending, the loaded rules are not this slot's. The sections'
    // CONTENT is emptied and the sections hidden; the skeleton stays (as regionsLoadingState.js does).
    const container = this.regionsContainer;
    if (getSlotRulesPending()) {
      const byId = (id) => container?.querySelector(`#${id}`);
      clearRegionsLoading(container);
      showRulesPendingNotice(container, { empty: CONTENT_IDS.map(byId), hide: SECTION_IDS.map(byId) });
      return;
    }
    clearRulesPendingNotice(container);

    const snapshot = stateManager.getLatestStateSnapshot();
    const staticData = stateManager.getStaticData();

    // Validate that required data is available
    if (!snapshot || !staticData || !staticData.regions || !staticData.items) {
      log(
        'warn',
        '[RegionUI] Static region data or snapshot not ready. Displaying loading message.'
      );
      // NOT `regionsContainer.innerHTML = …`: that destroyed the section skeleton, and nothing rebuilds it.
      showRegionsLoading(this.regionsContainer);
      return;
    }
    clearRegionsLoading(this.regionsContainer);

    // Ensure original region order is available (for sorting)
    if (!this.originalRegionOrder || this.originalRegionOrder.length === 0) {
      const freshlyFetchedOrder = stateManager.getOriginalRegionOrder();
      if (freshlyFetchedOrder && freshlyFetchedOrder.length > 0) {
        this.originalRegionOrder = freshlyFetchedOrder;
        log(
          'info',
          `[RegionUI renderAllRegions] Fallback fetch for originalRegionOrder succeeded: ${this.originalRegionOrder.length} items.`
        );
      } else {
        // Defer render once if order not available yet
        if (!this.renderDeferralAttempted) {
          this.renderDeferralAttempted = true;
          log(
            'debug',
            '[RegionUI renderAllRegions] Original region order not yet available. Deferring render...'
          );
          setTimeout(() => {
            this.renderDeferralAttempted = false;
            if (!this.originalRegionOrder || this.originalRegionOrder.length === 0) {
              log('debug', '[RegionUI renderAllRegions] Proceeding with default sorting after delay.');
            }
            this.renderAllRegions();
          }, 50);
          return;
        }
        log('debug', '[RegionUI renderAllRegions] Proceeding with default sorting (no deferral).');
      }
    }

    // Reset the unknown evaluation counter for this rendering cycle
    resetUnknownEvaluationCounter();

    // Create snapshot interface
    const snapshotInterface = createSnapshotInterface(snapshot, staticData);
    if (!snapshotInterface) {
      log('error', '[RegionUI] Failed to create snapshot interface. Rendering may be incomplete.');
      return;
    }

    // Get rendering options from UI controls
    const useColorblind = this.displaySettings.getSetting('colorblindMode');
    const sortSelectElement = this.rootElement.querySelector('#region-sort-select');
    if (!sortSelectElement) {
      log('error', '[RegionUI renderAllRegions] #region-sort-select NOT FOUND within this.rootElement!');
      return;
    }
    const sortMethod = sortSelectElement.value;

    const searchTerm = this.rootElement.querySelector('#region-search').value.toLowerCase();
    const showReachable = this.rootElement.querySelector('#region-show-reachable').checked;
    const showUnreachable = this.rootElement.querySelector('#region-show-unreachable').checked;

    const fold = this.levelFold();
    // Use navigation manager to compute regions to render
    let regionsToRender = this.navigationManager.computeRegionsToRender(
      this.visitedRegions,
      this.showAll,
      this.showPaths,
      staticData,
      snapshot,
      this.navigationTarget,
      fold
    );

    // Add expansion state to each region
    regionsToRender = regionsToRender.map(region => {
      if (region.isSkipIndicator) {
        return { ...region, expanded: false };
      }

      const mode = region.mode || (this.showAll ? 'showAll' : 'navigation');
      const instanceNumber = region.instanceNumber || region.uid;

      return {
        ...region,
        expanded: region.name === this.navigationTarget ||
                 (mode === 'showAll'
                   ? this.expansionState.isExpanded(region.name, 'showAll')
                   : this.expansionState.isExpanded(region.visitName ?? region.name, 'navigation', instanceNumber))
      };
    });

    // Handle empty case - show start region if needed
    if (regionsToRender.length === 0) {
      const startRegion = this.getPrimaryStartRegion();
      const success = startRegion ? this.showStartRegion(startRegion) : false;
      if (success) {
        // Re-compute regionsToRender from the now updated this.visitedRegions
        regionsToRender = this.navigationManager.computeRegionsToRender(
          this.visitedRegions,
          this.showAll,
          this.showPaths,
          staticData,
          snapshot,
          this.navigationTarget,
          fold
        );

        // Add expansion state
        regionsToRender = regionsToRender.map(region => ({
          ...region,
          expanded: region.name === this.navigationTarget ||
                   this.expansionState.isExpanded(region.visitName ?? region.name, 'navigation', region.instanceNumber || region.uid)
        }));
      } else {
        log(
          'warn',
          '[RegionUI] Failed to set start region. Panel might remain empty.'
        );
      }
    }

    // Get section order for rendering
    const sectionOrderSelect = this.rootElement.querySelector('#section-order-select');
    const sectionOrder = sectionOrderSelect ? sectionOrderSelect.value : 'entrances-exits-locations';

    // Filter out regions that don't exist in static data (e.g. placeholder region before rules load)
    regionsToRender = regionsToRender.filter(region =>
      region.isSkipIndicator || region.parts || staticData.regions.has(region.name)
    );

    // Delegate rendering to RegionRenderer
    this.regionRenderer.renderRegions(
      this.regionsContainer,
      regionsToRender,
      staticData,
      snapshot,
      snapshotInterface,
      {
        searchTerm,
        showReachable,
        showUnreachable,
        sortMethod,
        originalRegionOrder: this.originalRegionOrder,
        useColorblind,
        sectionOrder,
        discoverySettings: this.discoverySettings
      }
    );

    logAndGetUnknownEvaluationCounter('RegionPanel update complete');
  }

  createRegionLink(regionName, snapshot) {
    // Just call commonUI directly, which now handles event publishing
    return commonUI.createRegionLink(regionName, this.displaySettings.getSetting('colorblindMode'), snapshot);
  }

  /**
   * Navigates to a specific region within the regions panel.
   * Ensures the region block is visible, expanded, scrolls it into view, and highlights it.
   * @param {string} regionName - The name of the region to navigate to.
   */
  navigateToRegion(regionName) {
    // Verify the panel can actually render before attempting navigation.
    // During rules reload, snapshot/data may be stale and renderAllRegions would bail.
    const snapshot = stateManager.getLatestStateSnapshot();
    const staticData = stateManager.getStaticData();
    if (!this.isInitialized || !snapshot || !staticData || !staticData.regions || !staticData.items) {
      log('info', `[RegionUI] navigateToRegion: Panel not ready for navigation to "${regionName}". Skipping.`);
      return;
    }
    if (!staticData.regions.get(regionName)) {
      log('info', `[RegionUI] navigateToRegion: Region "${regionName}" not found in current game data. Skipping.`);
      return;
    }

    const fold = this.levelFold();
    regionName = fold.keyOf(regionName); // a part of a level that is one block here: that block
    this.navigationTarget = regionName; // Set navigation target

    if (!this.regionsContainer) {
      log('warn', '[RegionUI] navigateToRegion: regionsContainer not found.');
      this.navigationTarget = null;
      return;
    }

    let forceRender = false;
    const showAllCheckbox = this.rootElement.querySelector('#show-all-regions');

    if (showAllCheckbox && !this.showAll) {
      const isRegionInVisitedPath = this.visitedRegions.some(
        (r) => fold.keyOf(r.name) === regionName
      );
      if (!isRegionInVisitedPath) {
        log(
          'info',
          `[RegionUI] navigateToRegion: Target "${regionName}" not in visited path. Activating 'Show All Regions'.`
        );
        showAllCheckbox.checked = true;
        this.showAll = true;
        this.displaySettings.setSetting('showAll', true, true); // as a tick by hand: the next setting changed here keeps it
        forceRender = true; // Indicate that showAll state changed
      }
    }

    // If Show All is now active (or was already active), ensure the target region is marked for expansion
    if (this.showAll) {
      // Use expansion state manager to ensure expansion persists across re-renders
      this.expansionState.setExpanded(regionName, true, 'showAll');
      forceRender = true; // Always re-render when navigating to ensure expansion is shown
    }

    // Render with navigationTarget set. This should ensure the target region is rendered and expanded.
    // Only call renderAllRegions if forceRender is true, or if navigationTarget was the primary trigger and no state change occurred.
    // The setTimeout for scrolling will occur regardless, relying on the DOM being correct.
    if (
      forceRender ||
      !this.regionsContainer.querySelector(
        `.region-block[data-region="${CSS.escape(regionName)}"].expanded`
      )
    ) {
      this.renderAllRegions();
    }

    // Defer scrolling to allow DOM updates (including debounced re-renders) to complete.
    this._scrollToRegionBlock(regionName, 0);
  }

  /**
   * Scroll to a region block in the DOM, retrying once if not found immediately
   * (debounced re-renders during rules reload can clear the DOM between render and scroll)
   * @param {string} regionName - The region to scroll to
   * @param {number} attempt - Current attempt (0 or 1)
   * @private
   */
  _scrollToRegionBlock(regionName, attempt) {
    setTimeout(() => {
      const found = [...(this.regionsContainer?.querySelectorAll(
        `.region-block[data-region="${CSS.escape(regionName)}"]`
      ) ?? [])];
      const regionBlock = found.find((b) => !b.classList.contains('state-unfit')) ?? found[0];

      if (regionBlock) {
        log('info', `[RegionUI] navigateToRegion: Scrolling to "${regionName}". Block found.`);
        regionBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        regionBlock.classList.add('highlight-region');
        setTimeout(() => {
          regionBlock.classList.remove('highlight-region');
          this.navigationTarget = null;
        }, 1500);
      } else if (attempt === 0) {
        // Retry once after debounced renders settle (debounce is 50ms)
        this._scrollToRegionBlock(regionName, 1);
      } else {
        log('info', `[RegionUI] navigateToRegion: Region block for "${regionName}" not found after retry. Skipping scroll.`);
        this.navigationTarget = null;
      }
    }, attempt === 0 ? 0 : 100);
  }

  /**
   * Navigate to a specific location in a region
   * @param {string} locationName - The name of the location
   * @param {string} regionName - The name of the region containing the location
   */
  navigateToLocation(locationName, regionName) {
    const regionBlock = this.regionsContainer.querySelector(
      `.region-block[data-region="${CSS.escape(this.levelFold().keyOf(regionName))}"]`
    );

    if (!regionBlock) {
      this.navigateToRegion(regionName); // Call navigateToRegion to handle visibility
      setTimeout(() => this.navigateToLocation(locationName, regionName), 200);
      return;
    }

    // Ensure the region is expanded if it's a visited region
    if (regionBlock.classList.contains('collapsed')) {
      const uidString = regionBlock.dataset.uid;
      const isVisitedRegion = uidString && !isNaN(parseInt(uidString, 10));
      if (isVisitedRegion) {
        this.toggleRegionByUID(parseInt(uidString, 10));
        setTimeout(
          () => this.navigateToLocation(locationName, regionName),
          200
        );
        return;
      }
    }

    // Now try to find and scroll to the location within the visible region block
    // Use a more specific selector targeting the location link within the wrapper
    const locationElement = regionBlock.querySelector(
      `.location-wrapper .location-link[data-location="${CSS.escape(locationName)}"]`
    );
    if (locationElement) {
      locationElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Highlight the parent wrapper for better visibility
      const wrapper = locationElement.closest('.location-wrapper');
      if (wrapper) {
        wrapper.classList.add('highlight-location');
        setTimeout(() => {
          wrapper.classList.remove('highlight-location');
        }, 2000);
      }
    }
  }

  /**
   * Create a clickable link for a location name
   * @param {string} locationName - The name of the location
   * @param {string} regionName - The region containing this location
   * @returns {HTMLElement} - A clickable span element
   */
  createLocationLink(locationName, regionName, snapshot) {
    // Just call commonUI directly, which now handles event publishing
    return commonUI.createLocationLink(
      locationName,
      regionName,
      this.displaySettings.getSetting('colorblindMode'),
      snapshot
    );
  }

  setupAnalyzePathsButton(
    analyzePathsBtn,
    pathsCountSpan,
    pathsContainer,
    regionName
  ) {
    // Delegate to PathAnalyzerUI
    this.pathAnalyzer.setupAnalyzePathsButton(
      analyzePathsBtn,
      pathsCountSpan,
      pathsContainer,
      regionName
    );
  }

  /**
   * Toggles colorblind mode and updates the UI
   */
  async toggleColorblindMode() {
    const newValue = !this.displaySettings.getSetting('colorblindMode');
    await this.displaySettings.setSetting('colorblindMode', newValue, true);

    // Update the path analyzer's colorblind mode as well
    this.pathAnalyzer.setColorblindMode(newValue);

    // Sync with commonUI
    commonUI.setColorblindMode(newValue);

    // Update colorblind indicators in the UI
    this._updateColorblindIndicators();
  }

  /**
   * Helper method to update colorblind indicators across the UI
   */
  _updateColorblindIndicators() {
    // Update all region link indicators (This logic is now handled by commonUI.createRegionLink)
    /* // Old implementation commented out
     this.rootElement.querySelectorAll('.region-link').forEach((link) => {
        // ... (symbol update logic) ...
     });
    */

    // Update logic nodes within this panel
    this.rootElement.querySelectorAll('.logic-node').forEach((node) => {
      const isPassing = node.classList.contains('pass');

      // Remove existing symbol
      const existingSymbol = node.querySelector('.colorblind-symbol');
      if (existingSymbol) existingSymbol.remove();

      // Add new symbol if needed
      if (
        this.displaySettings.getSetting('colorblindMode') &&
        (node.classList.contains('pass') || node.classList.contains('fail'))
      ) {
        const symbolSpan = document.createElement('span');
        symbolSpan.classList.add('colorblind-symbol');
        symbolSpan.textContent = isPassing ? ' ✓' : ' ✗';
        symbolSpan.classList.add(isPassing ? 'accessible' : 'inaccessible');
        node.insertBefore(symbolSpan, node.firstChild); // Insert at beginning
      }
    });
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
      this.isDiscoveryModeActive = await settingsManager.getSetting(
        'moduleSettings.discovery.enableDiscoveryMode', false
      );
      log('info', '[RegionUI] Discovery settings loaded:', this.discoverySettings);
    } catch (error) {
      log('error', '[RegionUI] Error loading discovery settings:', error);
    }
  }

  /**
   * Updates visibility of entrances, exits, locations, and logic trees based on checkbox states
   */
  updateElementVisibility() {
    const showEntrances = this.rootElement.querySelector('#show-entrances')?.checked ?? true;
    const showExits = this.rootElement.querySelector('#show-exits')?.checked ?? true;
    const showLocations = this.rootElement.querySelector('#show-locations')?.checked ?? true;
    const showLogicTrees = this.rootElement.querySelector('#show-logic-trees')?.checked ?? true;

    // Apply visibility styles to the region details container
    const style = document.getElementById('region-visibility-styles') || document.createElement('style');
    style.id = 'region-visibility-styles';
    
    let css = '';
    
    if (!showEntrances) {
      css += '.region-entrances-list { display: none !important; }\n';
      css += '.region-entrances-header { display: none !important; }\n';
    }
    
    if (!showExits) {
      css += '.region-exits-list { display: none !important; }\n';
      css += '.region-exits-header { display: none !important; }\n';
    }
    
    if (!showLocations) {
      css += '.region-locations-list { display: none !important; }\n';
      css += '.region-locations-header { display: none !important; }\n';
    }
    
    if (!showLogicTrees) {
      css += '.logic-tree { display: none !important; }\n';
      css += '.exit-wrapper .logic-rule-container { display: none !important; }\n';
      css += '.location-wrapper .logic-rule-container { display: none !important; }\n';
    }
    
    style.textContent = css;
    
    if (!document.getElementById('region-visibility-styles')) {
      document.head.appendChild(style);
    }
  }

  /**
   * Helper method to handle location checks locally when messageHandler is unavailable
   * @param {Object} location - The location object to check
   * @private
   */
  _handleLocalCheck(location) {
    // Check if the location is actually checkable
    if (location.access_rule && !evaluateRule(location.access_rule)) {
      return; // Don't check locations that aren't accessible
    }

    log(
      'info',
      `RegionUI: Handling local check for location: ${location.name} in ${location.regionName}`
    );

    // Use the imported moduleDispatcher directly
    if (moduleDispatcher) {
      moduleDispatcher.publish('user:checkLocationRequest', {
        locationName: location.name,
        regionName: location.regionName,
      });
    } else {
      log(
        'error',
        '[RegionUI] Cannot publish user:checkLocationRequest: moduleDispatcher is not available.'
      );
    }
  }

}

export default RegionUI;
