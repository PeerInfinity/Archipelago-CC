import { getModuleEventBus, registerPanelInstance, unregisterPanelInstance, getPendingOverlayProvider, getNodeLabelProvider, getKeyForwarder } from './index.js';
import { NodeOverlayManager } from './nodeOverlayManager.js';
import { regionsOf } from '../procgenCore/rulesGraph.js';
import settingsManager from '../../app/core/settingsManager.js';
import { stateManagerProxySingleton as stateManager, getLastRawJsonData } from '../stateManager/index.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { PathFinder } from './pathfinder.js';
import { RegionGraphLayoutEditor } from './regionGraphLayoutEditor.js';
import { GraphDataManager } from './graphDataManager.js';
import { GraphInteractionManager } from './graphInteractionManager.js';
import { NavigationManager } from './navigationManager.js';
import { LayoutControlsManager, isDirectionSettingKey } from './layoutControlsManager.js';
import { USE_GRID_POSITIONS_KEY } from './autoLayout.js';
import { createUniversalLogger } from '../../app/core/universalLogger.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { defaultClickActions } from '../regionView/clickActions.js';
import { mountClickActionsStrip } from '../regionView/clickActionsUI.js';
import { CLICK_ACTIONS_KEY, loadRegionGraphClickActions, saveRegionGraphClickActions } from './clickActionsSettings.js';
import { applyPendingCentre } from './regionGraphCentreAction.js';
import { applyRegionsView, dropRegionsView } from './regionsView.js';
import { SUB_REGION_VIEW_KEY, normaliseSubRegionView, GROUP_STYLES, QUEUE_GREY, QUEUE_GREY_COLOR } from './subRegionGroups.js';
import { GroupBadgeLayer } from './groupBadgeLayer.js';
import { FloorBoxLayer } from './floorBoxLayer.js';
import { NODE_LOOK_KEY, normaliseNodeLook, syncNodeLookControl } from './nodeLook.js';
import { MapLookLayer, SHOW_SOLVER_ROUTES_KEY } from './mapLookLayer.js';
import { normaliseShowSolverRoutes } from '../regionMap/solverRouteConsumer.js';
import { BotPlanLayer, botPlanStyles, SHOW_BOT_PLAN_KEY, normaliseShowBotPlan } from './botPlanLayer.js';
import { PLAN_UPDATED_EVENT } from '../playbackBot/botPlan.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { getSlotRulesPending, showRulesPendingNotice, clearRulesPendingNotice, RULES_PENDING_EVENTS } from '../commonUI/rulesPendingNotice.js';

const logger = createUniversalLogger('regionGraph');

export class RegionGraphUI {
  constructor(container, componentState) {
    this.container = container;
    this.componentState = componentState;
    Object.defineProperty(this, 'eventBus', { get: () => getModuleEventBus(), configurable: true });
    this.cy = null;
    this.cytoscape = null;
    this.cytoscapeFcose = null;
    this.currentLayout = null;
    this.selectedNode = null;
    this.nodePositions = new Map();
    // Procgen grid layout from rules.json's preset_sidecars
    // (driver-emitted grid_cell per region). When non-null, runLayout
    // uses these coordinates via Cytoscape's preset layout instead of
    // the cose / hierarchical fallback — so the Region Graph's
    // spatial layout matches the maze panel's grid.
    this.gridLayout = null;
    // ⛓ true from a layout run's start to its settle (layoutRun.js); `whenLayoutSettled(ui)` waits for it.
    this.isLayoutRunning = false;
    this.pathFinder = new PathFinder(stateManager);
    this.dataManager = new GraphDataManager(this);
    this.interactionManager = new GraphInteractionManager(this);
    this.navigationManager = new NavigationManager(this);
    this.layoutControlsManager = new LayoutControlsManager(this);
    this.currentPath = [];
    this.regionPathCounts = new Map();
    this.layoutEditor = null;
    this.overlayManager = new NodeOverlayManager(this);
    // ⛓ subRegionView = collapsible (region-graph-groups-c): the + / − badges over the group nodes (DOM, not cy).
    this.groupBadges = new GroupBadgeLayer(this);
    // ⛓ Direction-aware, Floor grouping = twoStepBoxes (region-graph-dungeon-groups): the boxes (DOM, not cy).
    this.floorBoxes = new FloorBoxLayer(this);
    // ⛓ nodeLook = map (region-graph-map-look): each node draws as its Region Map cell, under Cytoscape's canvas.
    this.mapLook = new MapLookLayer(this);
    // ⛓ bot-plan-path: the Playback Bot's planned path (its own classes; Loop's path is untouched).
    this.botPlanLayer = new BotPlanLayer(this);

    // Zoom-based visibility configuration
    this.zoomLevels = {
      hideAllLabels: 0.3,
      showRegionNames: 0.5,
      showRegionCounts: 0.8,
      showRegionEdgeLabels: 1.0,
      showLocationNodes: 1.5,
      showLocationLabels: 2.0
    };
    this.currentZoomLevel = 1.0;
    this.wheelSensitivity = 1.0;
    this.locationsVisible = false;
    // 'hover' | 'zoom' | 'force-show' | 'force-hide'. Set by
    // layoutControlsManager when settings load — initialized here so
    // updateZoomBasedVisibility's first call before that has a sensible
    // default.
    this.locationVisibilityMode = 'hover';
    // Region whose location nodes are currently shown via hover, or null.
    // Used by hover-mode handlers to swap the showing region in/out.
    this._hoveredLocationRegion = null;
    this.edgeLabelsHidden = true;

    // Location display limit settings (defaults, loaded from settings later)
    this.maxLocationNodes = 100;
    this.keepRegionSetsComplete = true;
    this.onlyShowLocationsInView = false;
    this.viewportStabilizeDelay = 1000;

    // Display settings

    // Discovery mode state
    this.isDiscoveryModeActive = false;
    this.discoverySettings = {
      undiscoveredDisplay: 'hidden',
      clickDiscoversLocation: true,
      clickDiscoversRegion: false,
      disableLocationCheckUI: false,
      showUndiscoveredDetails: false,
      showUndiscoveredRegionNames: false,
      colorUndiscoveredByReachability: false
    };

    // ⛓ What a click runs (CA-S2): `moduleSettings.regionGraph.clickActions`, kept in memory for the click handlers
    // and the "On click" strip. The default until `loadClickActions` reads (or migrates) the stored value.
    this.clickActions = defaultClickActions();
    
    this.rootElement = document.createElement('div');
    this.rootElement.classList.add('region-graph-panel-container', 'panel-container');
    // The in-app rows and the probes reach the panel through its root (region-graph-dots-no-art: a world with no Region
    // Map art draws no map canvas, which used to be the only handle).
    this.rootElement.regionGraphUI = this;
    this.rootElement.style.width = '100%';
    this.rootElement.style.height = '100%';
    this.rootElement.style.position = 'relative';
    
    this.statusBar = document.createElement('div');
    this.statusBar.style.position = 'absolute';
    this.statusBar.style.bottom = '5px';
    this.statusBar.style.left = '5px';
    this.statusBar.style.background = 'rgba(0, 0, 0, 0.7)';
    this.statusBar.style.color = 'white';
    this.statusBar.style.padding = '5px 10px';
    this.statusBar.style.borderRadius = '3px';
    this.statusBar.style.fontSize = '12px';
    this.statusBar.style.zIndex = '1000';
    this.statusBar.innerHTML = 'Loading graph...';
    
    this.graphContainer = document.createElement('div');
    this.graphContainer.id = 'cy-' + Math.random().toString(36).substr(2, 9);
    this.graphContainer.style.width = '100%';
    this.graphContainer.style.height = '100%';
    this._graphHasFocus = false;
    this._onGraphKeyDown = (event) => {
      if (!this._graphHasFocus) return;
      const forwarder = getKeyForwarder();
      if (forwarder) forwarder(event);
    };
    this.graphContainer.addEventListener('mousedown', () => {
      this._graphHasFocus = true;
    });
    document.addEventListener('mousedown', (event) => {
      if (!this.graphContainer.contains(event.target)) {
        this._graphHasFocus = false;
      }
    });
    document.addEventListener('keydown', this._onGraphKeyDown);
    
    this.controlPanel = document.createElement('div');
    this.controlPanel.style.position = 'absolute';
    this.controlPanel.style.top = '5px';
    this.controlPanel.style.left = '5px';
    this.controlPanel.style.background = 'rgba(0, 0, 0, 0.7)';
    this.controlPanel.style.padding = '5px';
    this.controlPanel.style.borderRadius = '3px';
    this.controlPanel.style.zIndex = '1000';
    this.controlPanel.style.color = 'white';
    this.controlPanel.style.fontSize = '12px';
    this.controlPanel.style.minWidth = '200px';
    this.controlPanel.style.maxWidth = '400px';
    this.controlPanel.innerHTML = '';
    
    // ⛓ The "On click" strip (⚖ R6): its own collapsible section at the top of the panel, outside Controls (which
    // sits top-left), keeping the ⏸ master switch when collapsed. Shared with the Region Map (CA-S3).
    this.clickStripHost = document.createElement('div');
    this.clickStripHost.classList.add('region-graph-click-strip-host');
    Object.assign(this.clickStripHost.style, { position: 'absolute', top: '5px', right: '5px', zIndex: '1000', maxWidth: '45%' });
    this.clickStrip = mountClickActionsStrip({
      panelId: 'regionGraph',
      container: this.clickStripHost,
      getSettings: () => this.clickActions,
      saveSettings: (next, opts) => {
        this.clickActions = next;
        saveRegionGraphClickActions(settingsManager, next, opts)
          .catch((error) => logger.warn('Could not save the click actions:', error));
      },
    });

    this.rootElement.appendChild(this.statusBar);
    this.rootElement.appendChild(this.controlPanel);
    this.rootElement.appendChild(this.clickStripHost);
    this.rootElement.appendChild(this.graphContainer);
    this.container.element.appendChild(this.rootElement);
    this.loadClickActions();

    registerPanelInstance(this);

    // Check if an overlay provider was registered before this panel existed
    const pendingProvider = getPendingOverlayProvider();
    if (pendingProvider) this.overlayManager.registerProvider(pendingProvider);

    this.container.on('show', () => this.onPanelShow());
    // ⛓ regionsView.js: a held "bring these regions into view" ends when the tab is hidden or the player takes over.
    this.container.on('hide', () => dropRegionsView(this));
    for (const ev of ['pointerdown', 'wheel', 'keydown']) {
      this.rootElement?.addEventListener?.(ev, () => dropRegionsView(this), { capture: true, passive: true });
    }
    this.container.on('resize', () => this.onPanelResize());
    this.container.on('destroy', () => this.destroy());
    
    // Use event-driven initialization like Regions module
    const readyHandler = () => {
      logger.info('Received app:readyForUiDataLoad, starting initialization');
      this.loadCytoscape();
      this.eventBus.unsubscribe('app:readyForUiDataLoad', readyHandler);
    };
    this.eventBus.subscribe('app:readyForUiDataLoad', readyHandler);
    
    logger.debug('Constructor complete, waiting for app:readyForUiDataLoad event');
  }

  getRootElement() {
    return this.rootElement;
  }

  /**
   * Read `moduleSettings.regionGraph.clickActions` into `this.clickActions` and the strip. The first load with no
   * stored value migrates the seven old "On Region Node Click" keys ONCE and saves the result
   * (`clickActionsSettings.js`); the old keys stay where they are.
   */
  async loadClickActions() {
    try {
      const { clickActions, migrated, from } = await loadRegionGraphClickActions(settingsManager);
      this.clickActions = clickActions;
      if (migrated) logger.info('Migrated the "On Region Node Click" keys to clickActions', { from, clickActions });
    } catch (error) {
      logger.warn('Could not load the click actions; using the defaults:', error);
    }
    // ⛓ CA-S4: once loaded, write the panel-owned actions' first values this config does not name yet (the strip's
    // `seed`: Flash's teleport = the box's setting at that moment, Discovery's discover = on, the Map's centre = off).
    this.clickStrip?.seed();
    this.clickStrip?.render();
  }

  /** ⛓ bot-plan-path: read "Show the Playback Bot's planned path" (the schema default is the only default). */
  async loadBotPlanSetting() {
    let raw;
    try {
      raw = await settingsManager.getSetting(SHOW_BOT_PLAN_KEY);
    } catch (error) {
      logger.warn(`Could not load ${SHOW_BOT_PLAN_KEY}; using the schema default:`, error);
    }
    const on = normaliseShowBotPlan(raw);
    const box = this.controlPanel?.querySelector?.('#showBotPlan');
    if (box) box.checked = on;
    this.botPlanLayer.setEnabled(on);
    return on;
  }

  /** ⛓ region-tiles-solver-path: read "Show solver routes on tiles" (the schema default is the only default). */
  async loadSolverRoutesSetting() {
    let raw;
    try {
      raw = await settingsManager.getSetting(SHOW_SOLVER_ROUTES_KEY);
    } catch (error) {
      logger.warn(`Could not load ${SHOW_SOLVER_ROUTES_KEY}; using the schema default:`, error);
    }
    const on = normaliseShowSolverRoutes(raw);
    const box = this.controlPanel?.querySelector?.('#showSolverRoutes');
    if (box) box.checked = on;
    this.mapLook?.setSolverRoutes(on);
    return on;
  }

  async loadDisplaySettings() {
    try {
      this.useSubstitutedNames = await settingsManager.getSetting('generalSettings.useSubstitutedNames', true);
      logger.debug(`Loaded display settings: useSubstitutedNames=${this.useSubstitutedNames}`);
    } catch (error) {
      logger.error('Failed to load display settings:', error);
      this.useSubstitutedNames = true;
    }
    // ⛓ region-graph-groups-a: how sub-regions draw. No call-site default: the schema's is the only one.
    try {
      this.subRegionView = normaliseSubRegionView(await settingsManager.getSetting(SUB_REGION_VIEW_KEY));
    } catch (error) {
      logger.warn('Could not load subRegionView; using the schema default:', error);
      this.subRegionView = normaliseSubRegionView(undefined);
    }
    const select = this.controlPanel?.querySelector?.('#subRegionView');
    if (select) select.value = this.subRegionView;
    // ⛓ region-graph-map-look: how a node draws. No call-site default: the schema's is the only one.
    try {
      this.nodeLook = normaliseNodeLook(await settingsManager.getSetting(NODE_LOOK_KEY));
    } catch (error) {
      logger.warn('Could not load nodeLook; using the schema default:', error);
      this.nodeLook = normaliseNodeLook(undefined);
    }
    syncNodeLookControl(this);
  }

  getRegionDisplayText(regionData, regionName) {
    const rawName = regionName || (typeof regionData === 'string' ? regionData : regionData?.name);

    // Check for external label provider first
    const labelProvider = getNodeLabelProvider();
    if (labelProvider) {
      const customLabel = labelProvider(rawName, regionData);
      if (customLabel != null) return customLabel;
    }

    // A level with one part has the level's name, written as on the merged nodes (`onePartLevelNames`).
    const level = this.onePartLevelNames?.get(rawName);
    if (level) return level;

    const name = (this.useSubstitutedNames && regionData?.displayName) ? regionData.displayName : rawName;
    return name ? name.replace(/_/g, ' ') : '';
  }

  getLocationDisplayText(locationData) {
    const name = (this.useSubstitutedNames && locationData?.displayName) ? locationData.displayName : locationData?.name;
    return name || '';
  }

  loadCytoscape() {
    logger.debug('loadCytoscape called');
    logger.verbose('Checking libraries', { cytoscape: !!window.cytoscape, coseBase: !!window.coseBase, cytoscapeFcose: !!window.cytoscapeFcose });
    
    if (window.cytoscape && window.coseBase && window.cytoscapeFcose) {
      logger.debug('All libraries already loaded, initializing graph');
      this.cytoscape = window.cytoscape;
      this.cytoscapeFcose = window.cytoscapeFcose;
      if (!window._cytoscapeFcoseRegistered) {
        this.cytoscapeFcose(this.cytoscape);
        window._cytoscapeFcoseRegistered = true;
      }
      // Only initialize immediately if the container is visible and has
      // dimensions.  After a live layout reload the panel may be in a
      // background tab; onPanelShow will handle deferred initialization.
      const rect = this.graphContainer?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        this.initializeGraph();
      } else {
        logger.debug('Graph container not visible yet, deferring to onPanelShow');
      }
    } else {
      logger.debug('Loading libraries dynamically');
      // The four scripts are requested together and run in this order:
      // dynamic scripts with async = false download in parallel but execute
      // in insertion order (each depends on the one before). Chained onload
      // handlers fetched them one after another, which on a busy page (the
      // bundled boot's first rows) took ~10 s before the graph and its
      // controls existed.
      const libs = ['cytoscape.min.js', 'layout-base.js', 'cose-base.js', 'cytoscape-fcose.js'];
      const scripts = libs.map((file) => {
        const script = document.createElement('script');
        script.src = `./libs/cytoscape/${file}`;
        script.async = false;
        script.onerror = (error) => {
          logger.error(`Error loading ${file}:`, error);
          if (file === 'cytoscape.min.js') this.updateStatus('Error loading Cytoscape library');
        };
        return script;
      });
      scripts[scripts.length - 1].onload = () => {
        logger.debug('cytoscape-fcose.js loaded', { cytoscapeFcose: !!window.cytoscapeFcose });
        this.cytoscape = window.cytoscape;
        this.cytoscapeFcose = window.cytoscapeFcose;
        if (this.cytoscape && this.cytoscapeFcose && window.coseBase) {
          logger.debug('All libraries loaded, registering FCose plugin');
          try {
            this.cytoscapeFcose(this.cytoscape);
            logger.debug('FCose plugin registered successfully');
          } catch (error) {
            logger.error('Error registering FCose plugin:', error);
          }
        } else {
          logger.warn('Missing libraries', { cytoscape: !!this.cytoscape, cytoscapeFcose: !!this.cytoscapeFcose, coseBase: !!window.coseBase });
        }
        logger.debug('Calling initializeGraph...');
        this.initializeGraph();
      };
      for (const script of scripts) document.head.appendChild(script);
    }
  }

  setupCustomWheelZoom() {
    // Override Cytoscape's built-in wheel zoom with a configurable handler.
    // We intercept in the capture phase to prevent the event from reaching
    // Cytoscape's own listener on its internal canvas element.
    this.graphContainer.addEventListener('wheel', (e) => {
      e.preventDefault();
      e.stopPropagation();

      // Normalize deltaY across deltaMode (pixels, lines, pages)
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 33;
      else if (e.deltaMode === 2) dy *= 100;

      const factor = Math.pow(10, -dy / 500 * this.wheelSensitivity);
      const newZoom = Math.max(
        this.cy.minZoom(),
        Math.min(this.cy.maxZoom(), this.cy.zoom() * factor)
      );

      this.cy.zoom({
        level: newZoom,
        renderedPosition: { x: e.offsetX, y: e.offsetY }
      });
    }, { capture: true, passive: false });
  }

  async initializeGraph() {
    logger.debug('initializeGraph called');

    // Load display settings
    await this.loadDisplaySettings();

    // Load discovery settings
    await this.loadDiscoverySettings();

    try {
      if (!this.cytoscape) {
        logger.error('Cytoscape not loaded');
        this.updateStatus('Error: Failed to load Cytoscape');
        return;
      }

    logger.debug('Creating Cytoscape instance');
    this.cy = this.cytoscape({
      container: this.graphContainer,
      
      style: [
        {
          selector: 'node',
          style: {
            'background-color': '#666',
            'label': 'data(label)',
            'color': '#fff',
            'text-valign': 'center',
            'text-halign': 'center',
            'font-size': '10px',
            'width': 60,
            'height': 45,
            'border-width': 2,
            'border-color': '#333',
            'text-wrap': 'wrap',
            'text-max-width': '100px',
            'z-index': 10
          }
        },
        {
          selector: 'node.inaccessible',
          style: {
            'background-color': '#8e8e8e',
            'border-color': '#555',
            'opacity': 0.6
          }
        },
        {
          selector: 'node.accessible',
          style: {
            'border-color': '#52b845'
          }
        },
        {
          selector: 'node.all-accessible',
          style: {
            'background-color': '#4a7c59'
          }
        },
        {
          selector: 'node.mixed-locations',
          style: {
            'background-color': '#c9a227'
          }
        },
        {
          selector: 'node.all-inaccessible',
          style: {
            'background-color': '#a84444'
          }
        },
        {
          selector: 'node.completed',
          style: {
            'background-color': '#000',
            'border-color': '#52b845',
            'border-width': 3
          }
        },
        {
          selector: `node.${QUEUE_GREY}`,
          style: { 'border-color': QUEUE_GREY_COLOR, 'border-width': 4, 'border-style': 'dashed' }
        },
        {
          selector: 'node.in-path',
          style: {
            'border-color': '#6c5ce7',
            'border-width': 4
          }
        },
        {
          selector: 'node.path-single',
          style: {
            'border-color': '#6c5ce7',
            'border-width': 4
          }
        },
        {
          selector: 'node.path-multiple',
          style: {
            'border-color': '#a29bfe',
            'border-width': 6,
            'font-weight': 'bold'
          }
        },
        {
          selector: 'node.player',
          style: {
            'background-color': '#4169e1',
            'border-color': '#ffffff',
            'border-width': 3,
            'width': 20,
            'height': 20,
            'z-index': 1000
          }
        },
        {
          selector: 'node.current',
          style: {
            'border-color': '#ffd93d',
            'border-width': 4,
            'width': 70,
            'height': 55
          }
        },
        {
          selector: 'node.hub',
          style: {
            'width': 80,
            'height': 60,
            'font-size': '12px',
            'border-width': 3,
            'z-index': 5
          }
        },
        {
          // Placed AFTER .current and .hub so size wins when a start
          // region is also the player's current region (which it is on
          // initial load — Menu starts as the current region) or, in
          // edge cases, when it would otherwise pick up the .hub class.
          selector: 'node.start-region',
          style: {
            'width': 35,
            'height': 25,
            'font-size': '8px',
          }
        },
        {
          selector: 'node:selected',
          style: {
            'border-color': '#ff0000',
            'border-width': 4
          }
        },
        {
          selector: 'edge',
          style: {
            'width': 2,
            'line-color': '#666',
            'target-arrow-color': '#666',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            'z-index': 5,
            'opacity': 0.6
          }
        },
        {
          selector: 'edge[label]',
          style: {
            'label': 'data(label)',
            'color': '#fff',
            'text-background-color': '#000',
            'text-background-opacity': 0.8,
            'text-background-padding': '2px',
            'text-background-shape': 'roundrectangle',
            'font-size': '9px',
            'font-weight': 'bold',
            'text-wrap': 'wrap',
            'text-max-width': '80px',
            'edge-text-rotation': 'none',
            'text-margin-y': '-2px'
          }
        },
        {
          selector: 'edge.bidirectional',
          style: {
            'source-arrow-shape': 'triangle',
            'source-arrow-color': '#666'
          }
        },
        {
          selector: 'edge.inaccessible',
          style: {
            'line-color': '#8e8e8e',
            'target-arrow-color': '#8e8e8e',
            'width': 1,
            'opacity': 0.3
          }
        },
        {
          selector: 'edge.inaccessible.bidirectional',
          style: {
            'source-arrow-color': '#8e8e8e'
          }
        },
        {
          selector: 'edge.accessible',
          style: {
            'line-color': '#52b845',
            'target-arrow-color': '#52b845',
            'width': 3,
            'opacity': 0.8
          }
        },
        {
          selector: 'edge.accessible.bidirectional',
          style: {
            'source-arrow-color': '#52b845'
          }
        },
        {
          selector: `edge.${QUEUE_GREY}`,
          style: { 'line-color': QUEUE_GREY_COLOR, 'target-arrow-color': QUEUE_GREY_COLOR, 'line-style': 'dashed', 'width': 4, 'opacity': 1.0, 'z-index': 9 }
        },
        {
          selector: `edge.${QUEUE_GREY}.bidirectional`,
          style: { 'source-arrow-color': QUEUE_GREY_COLOR }
        },
        {
          selector: 'edge.in-path',
          style: {
            'line-color': '#6c5ce7',
            'target-arrow-color': '#6c5ce7',
            'width': 5,
            'opacity': 1.0,
            'z-index': 10
          }
        },
        {
          selector: 'edge.in-path.bidirectional',
          style: {
            'source-arrow-color': '#6c5ce7'
          }
        },
        {
          selector: 'edge.hub-edge',
          style: {
            'line-style': 'dotted',
            'opacity': 0.3,
            'width': 1,
            'curve-style': 'unbundled-bezier',
            'control-point-distances': [40],
            'control-point-weights': [0.5],
            'z-index': 1
          }
        },
        {
          selector: 'edge.hub-edge.hidden',
          style: {
            'display': 'none'
          }
        },
        // Location node styles
        {
          selector: '.location-node',
          style: {
            'width': 30,
            'height': 30,
            'label': 'data(label)',
            'color': '#fff',
            'text-valign': 'center',
            'text-halign': 'center',
            'font-size': '8px',
            'border-width': 2,
            'text-wrap': 'wrap',
            'text-max-width': '60px',
            'z-index': 15
          }
        },
        // Locations in accessible regions
        {
          selector: '.location-node.region-accessible.location-checked',
          style: {
            'background-color': '#000',
            'border-color': '#52b845'
          }
        },
        {
          selector: '.location-node.region-accessible.location-accessible',
          style: {
            'background-color': '#3a7a30',  // Darker shade of green
            'border-color': '#52b845'
          }
        },
        {
          selector: '.location-node.region-accessible.location-inaccessible',
          style: {
            'background-color': '#7a3030',  // Darker shade of red
            'border-color': '#a84444'
          }
        },
        // Locations in inaccessible regions
        {
          selector: '.location-node.region-inaccessible.location-accessible',
          style: {
            'background-color': '#8a701a',  // Darker shade of yellow
            'border-color': '#c9a227'
          }
        },
        {
          selector: '.location-node.region-inaccessible.location-inaccessible',
          style: {
            'background-color': '#5e5e5e',  // Darker shade of gray
            'border-color': '#8e8e8e',
            'opacity': 0.8
          }
        },
        {
          selector: '.location-node.region-inaccessible.location-checked',
          style: {
            'background-color': '#000',
            'border-color': '#a84444'
          }
        },
        // Region-to-location edge styles
        {
          selector: '.region-location-edge',
          style: {
            'width': 2,
            'line-color': '#666',
            'line-style': 'dotted',
            'opacity': 0.7,
            'target-arrow-shape': 'none',
            'z-index': 3,
            'label': ''  // Explicitly set no label for location edges
          }
        },
        {
          selector: 'edge.in-path.region-location-edge',
          style: {
            'line-color': '#6c5ce7',
            'line-style': 'dotted',
            'width': 4,
            'opacity': 1.0,
            'z-index': 10
          }
        },
        // Undiscovered region node styles (Discovery Mode)
        {
          selector: 'node.undiscovered',
          style: {
            'background-color': '#444',
            'border-color': '#333',
            'opacity': 0.5,
            'font-style': 'italic',
            'color': '#888'
          }
        },
        {
          selector: 'node.undiscovered-placeholder',
          style: {
            'background-color': '#555',
            'border-color': '#444',
            'opacity': 0.6,
            'font-style': 'italic',
            'color': '#999'
          }
        },
        {
          // Undiscovered but accessible: default to dark green, overridden by interior color classes below
          selector: 'node.undiscovered-placeholder.accessible',
          style: {
            'background-color': '#2d5a1e',
            'border-color': '#52b845',
            'opacity': 0.8,
            'color': '#ccc'
          }
        },
        {
          // Undiscovered but accessible with all locations accessible
          selector: 'node.undiscovered-placeholder.accessible.all-accessible',
          style: {
            'background-color': '#2d5a1e'
          }
        },
        {
          // Undiscovered but accessible with mixed location accessibility
          selector: 'node.undiscovered-placeholder.accessible.mixed-locations',
          style: {
            'background-color': '#8a7a1a'
          }
        },
        {
          // Undiscovered but accessible with all locations inaccessible
          selector: 'node.undiscovered-placeholder.accessible.all-inaccessible',
          style: {
            'background-color': '#6b2e2e'
          }
        },
        {
          // Undiscovered but accessible with all locations checked
          selector: 'node.undiscovered-placeholder.accessible.completed',
          style: {
            'background-color': '#000',
            'border-color': '#52b845',
            'border-width': 3
          }
        },
        // Undiscovered edge styles (Discovery Mode)
        {
          selector: 'edge.undiscovered',
          style: {
            'line-color': '#444',
            'target-arrow-color': '#444',
            'line-style': 'dashed',
            'opacity': 0.3,
            'width': 1
          }
        },
        {
          selector: 'edge.undiscovered.bidirectional',
          style: {
            'source-arrow-color': '#444'
          }
        },
        // Undiscovered location node styles
        {
          selector: '.location-node.undiscovered',
          style: {
            'background-color': '#444',
            'border-color': '#333',
            'opacity': 0.4,
            'font-style': 'italic'
          }
        },
        // Hidden nodes and edges (for discovery mode - preserves layout)
        // Use visibility:hidden instead of display:none so hidden nodes still
        // participate in the COSE layout and cy.fit() bounding box calculations.
        // This prevents the zoom from snapping in to show only visible nodes.
        {
          selector: 'node.discovery-hidden',
          style: {
            'visibility': 'hidden',
            'events': 'no'
          }
        },
        {
          selector: 'edge.discovery-hidden',
          style: {
            'visibility': 'hidden',
            'events': 'no'
          }
        },
        // ⛓ subRegionView = nested: the group boxes (compound parents; subRegionGroups.js)
        ...GROUP_STYLES,
        // ⛓ bot-plan-path: the Playback Bot's planned path (botPlanLayer.js), after Loop's path rules
        ...botPlanStyles()
      ],
      
      layout: {
        name: 'cose',
        randomize: false,
        animate: true,
        animationDuration: 1000,
        fit: true,
        padding: 50,
        nodeRepulsion: 400000,
        nodeOverlap: 10,
        idealEdgeLength: 100,
        edgeElasticity: 100,
        nestingFactor: 5,
        gravity: 80,
        numIter: 1000,
        componentSpacing: 100
      }
    });

    logger.debug('Cytoscape instance created successfully');
    this.setupCustomWheelZoom();
    this.setupControlPanel();
    this.interactionManager.setupEventHandlers();
    this.subscribeToEvents();
    this.interactionManager.setupZoomBasedVisibility(); // Setup zoom-based visibility
    this.overlayManager.onCyCreated();
    this.graphInitialized = false; // Track if data has been loaded
    // staticData reference the cy graph currently reflects. Updated by
    // graphDataManager after a successful build. navigationManager
    // compares this against stateManager.getStaticData() to tell
    // whether a "node not found" is a stale-graph race or a real bug.
    this.lastBuiltStaticData = null;

    this.updateStatus('Graph initialized, waiting for data...');
    logger.info('Graph initialized, waiting for StateManager events');
    
    // Check if data is already available (in case we missed the initial events)
    this.checkAndLoadInitialData();
    } catch (error) {
      logger.error('Error in initializeGraph:', error);
      this.updateStatus('Error initializing graph: ' + error.message);
    }
  }

  setupControlPanel() {
    return this.layoutControlsManager.setupControlPanel();
  }


  setupEventHandlers() {
    return this.interactionManager.setupEventHandlers();
  }

  async loadCheckboxSettings() {
    return this.layoutControlsManager.loadCheckboxSettings();
  }
  
  async saveCheckboxSetting(checkboxId, settingKey, value) {
    return this.layoutControlsManager.saveCheckboxSetting(checkboxId, settingKey, value);
  }

  checkAndLoadInitialData() {
    logger.debug('Checking if initial data is already available...');
    
    // Load checkbox settings
    this.loadCheckboxSettings();
    
    // Small delay to ensure stateManager is fully initialized
    setTimeout(() => {
      try {
        // Catch up on the raw rules.json if it loaded before this
        // panel subscribed (stateManager:rawJsonDataLoaded fires
        // during init; our subscriptions are gated on
        // app:readyForUiDataLoad). This is what populates
        // this.gridLayout from preset_sidecars' grid_cell on initial
        // load — without it, procgen graphs fall back to cose until
        // the next rules reload.
        if (!this.gridLayout) {
          const rawPayload = getLastRawJsonData();
          if (rawPayload) {
            this.captureGridLayoutFromRules(rawPayload);
            // If the graph already built (rulesLoaded beat us here),
            // it was laid out without the grid — re-run now.
            // ⛓ region-graph-defaults-autolayout: only when the automatic choice now differs (Use grid positions off:
            // the grid does not change it).
            if (this.gridLayout && this.graphInitialized
              && this.layoutControlsManager.automaticChoice().choice !== this.lastAutoLayout?.choice) {
              this.runLayout(true);
            }
          }
        }

        const staticData = stateManager.getStaticData();
        const snapshot = stateManager.getLatestStateSnapshot();

        if (staticData && staticData.regions && snapshot && !this.graphInitialized) {
          logger.debug('Data already available, loading graph immediately');
          this.loadGraphData();
        } else {
          logger.debug('Data not yet available, will wait for events');
        }
      } catch (error) {
        logger.debug('Error checking initial data:', error);
        // Not a problem, will wait for events
      }
    }, 100);
  }
  
  subscribeToEvents() {
    logger.debug('Subscribing to events...');

    // Clear any existing subscriptions
    if (this.unsubscribeStateUpdate) this.unsubscribeStateUpdate();
    if (this.unsubscribeRegionChange) this.unsubscribeRegionChange();
    if (this.unsubscribeRulesLoaded) this.unsubscribeRulesLoaded();
    if (this.unsubscribeStateReady) this.unsubscribeStateReady();
    if (this.unsubscribeDiscoveryMode) this.unsubscribeDiscoveryMode();
    if (this.unsubscribeDiscoverySettings) this.unsubscribeDiscoverySettings();
    if (this.unsubscribeDiscoveryChanged) this.unsubscribeDiscoveryChanged();
    if (this.unsubscribeSettingsChanged) this.unsubscribeSettingsChanged();

    // Subscribe to state updates
    this.unsubscribeStateUpdate = this.eventBus.subscribe('stateManager:snapshotUpdated',
      (data) => this.onStateUpdate(data));

    this.unsubscribeRegionChange = this.eventBus.subscribe('gameState:regionChanged',
      (data) => this.updatePlayerLocation(data.newRegion));

    // Subscribe to path updates to track the full path
    this.unsubscribePathUpdate = this.eventBus.subscribe('gameState:pathUpdated',
      (data) => this.onPathUpdate(data?.drawn ?? data));
    this.unsubscribeWayDrawn = this.eventBus.subscribe('loopState:wayDrawnChanged',
      () => this.onPathUpdate(getGameStateSingleton().getDrawnPath()));

    // ⛓ bot-plan-path: the Playback Bot's plan (a hidden panel only stores it; botPlanLayer.js). The current one is
    // read once, for a panel mounted after the bot published it.
    if (this.unsubscribeBotPlan) this.unsubscribeBotPlan();
    this.unsubscribeBotPlan = this.eventBus.subscribe(PLAN_UPDATED_EVENT,
      (data) => this.botPlanLayer.onPlanUpdated(data));
    this.loadBotPlanSetting();
    this.loadSolverRoutesSetting();
    try {
      const current = centralRegistry.getPublicFunction?.('playbackBot', 'getPlan')?.() ?? null;
      if (current) this.botPlanLayer.onPlanUpdated(current);
    } catch (_e) { /* no Playback Bot module loaded */ }

    // sdc-waiting-screen: the waiting state comes and goes with this slot's pending rules; read now for a late mount.
    if (this.unsubscribeRulesPending) this.unsubscribeRulesPending();
    const rulesPendingUnsubs = RULES_PENDING_EVENTS.map((eventName) =>
      this.eventBus.subscribe(eventName, () => this.applyRulesPendingState()));
    this.unsubscribeRulesPending = () => rulesPendingUnsubs.forEach((u) => (typeof u === 'function' ? u() : null));
    this.applyRulesPendingState();

    // Subscribe to rules loaded event (like Regions module)
    this.unsubscribeRulesLoaded = this.eventBus.subscribe('stateManager:rulesLoaded',
      (event) => {
        logger.info('Received stateManager:rulesLoaded, initializing graph data');
        if (this.cy) {
          // ⛓ region-graph-defaults-autolayout: a hidden panel builds (and lays out) on its next show instead.
          this.whenVisible('rebuild', () => this.loadGraphData());
        }
      });

    // Capture procgen grid layout from preset_sidecars (when present).
    // rawJsonDataLoaded fires with the raw rules.json before
    // rulesLoaded; we read grid_cell from each sidecar entry into
    // this.gridLayout, which runLayout consumes via Cytoscape's
    // preset layout. Non-procgen rules.json (no preset_sidecars,
    // or sidecars without grid_cell) leave this.gridLayout null and
    // the Region Graph falls back to its existing cose / hierarchical
    // auto-layout.
    this.unsubscribeRawJsonLoaded = this.eventBus.subscribe('stateManager:rawJsonDataLoaded',
      (data) => this.captureGridLayoutFromRules(data));

    // Subscribe to state ready event
    this.unsubscribeStateReady = this.eventBus.subscribe('stateManager:ready',
      () => {
        logger.info('Received stateManager:ready, ensuring graph is loaded');
        if (this.cy && !this.graphInitialized) {
          this.loadGraphData();
        }
      });

    // Subscribe to discovery mode events
    this.unsubscribeDiscoveryMode = this.eventBus.subscribe('discovery:modeChanged',
      (data) => this.onDiscoveryModeChanged(data));

    this.unsubscribeDiscoverySettings = this.eventBus.subscribe('discovery:settingsChanged',
      (data) => this.onDiscoverySettingsChanged(data));

    this.unsubscribeDiscoveryChanged = this.eventBus.subscribe('discovery:changed',
      () => this.onDiscoveryChanged());

    // Subscribe to settings changes for display name toggle
    this.unsubscribeSettingsChanged = this.eventBus.subscribe('settings:changed',
      async ({ key }) => {
        if (key === '*' || key === CLICK_ACTIONS_KEY) await this.loadClickActions();
        // The click configuration does not change what the graph draws: no rebuild for it.
        if (key === CLICK_ACTIONS_KEY) return;
        // ⛓ bot-plan-path: the toggle only draws or clears the plan (on the next show when hidden), never rebuilds.
        if (key === SHOW_BOT_PLAN_KEY) {
          await this.loadBotPlanSetting();
          return;
        }
        // ⛓ region-tiles-solver-path: the routes toggle wants or releases the routes and repaints; never a rebuild.
        if (key === SHOW_SOLVER_ROUTES_KEY) {
          await this.loadSolverRoutesSetting();
          return;
        }
        // ⛓ region-graph-map-look: the node look changes how nodes DRAW, not the graph: no rebuild, no re-layout.
        // ⛓ region-graph-direction-layout: a Direction-aware setting moves nodes (if that layout is the one drawn), never
        // rebuilds the graph.
        // ⛓ region-graph-defaults-autolayout: on a HIDDEN panel each of these only reads the setting now and does its
        // work (a re-layout, the map look) on the next show (`whenVisible`).
        if (isDirectionSettingKey(key)) {
          if (this.isPanelVisible()) await this.layoutControlsManager.onDirectionSettingChanged();
          else { await this.layoutControlsManager.loadDirectionSettings(); this.whenVisible('direction', () => this.layoutControlsManager.onDirectionSettingChanged()); }
          return;
        }
        // ⛓ region-graph-defaults-autolayout: Use grid positions re-runs the automatic layout choice, never rebuilds.
        if (key === USE_GRID_POSITIONS_KEY) {
          if (this.isPanelVisible()) await this.layoutControlsManager.onUseGridPositionsChanged();
          else { await this.layoutControlsManager.loadUseGridPositions(); this.whenVisible('useGrid', () => this.layoutControlsManager.onUseGridPositionsChanged()); }
          return;
        }
        if (key === NODE_LOOK_KEY) {
          await this.loadDisplaySettings();
          this.whenVisible('look', () => this.mapLook?.sync());
          // ⛓ bot-plan-path: a drawn plan's labels follow the look (on a hidden panel: drawn on show, after the look).
          this.botPlanLayer.onLookChanged();
          return;
        }
        if (key === '*' || key.startsWith('generalSettings.useSubstitutedNames') ||
            key.startsWith('moduleSettings.regionGraph')) {
          await this.loadDisplaySettings();
          if (this.controlPanel) await this.layoutControlsManager.loadLocationVisibilityMode();
          if (this.cy && this.graphInitialized) {
            this.whenVisible('rebuild', () => this.loadGraphData());
          }
        }
      });
  }

  async loadGraphData() {
    return this.dataManager.loadGraphData();
  }

  /**
   * Read driver-emitted grid coordinates from rules.json's
   * preset_sidecars and stash them in this.gridLayout for the next
   * runLayout call. Idempotent — safe to call repeatedly. Sets
   * this.gridLayout to null if the input has no procgen-shaped
   * sidecars or no grid_cell entries.
   */
  captureGridLayoutFromRules(data) {
    const rules = data?.rawJsonData;
    const playerId = data?.selectedPlayerInfo?.playerId ?? '1';
    const sidecars = rules?.preset_sidecars?.[playerId];
    if (!sidecars || typeof sidecars !== 'object') {
      this.gridLayout = null;
      return;
    }
    const layout = new Map();
    for (const [regionName, sidecar] of Object.entries(sidecars)) {
      const cell = sidecar?.grid_cell;
      if (cell
        && Number.isFinite(cell.gx)
        && Number.isFinite(cell.gy)
      ) {
        layout.set(regionName, { gx: cell.gx, gy: cell.gy });
      }
    }
    // Synthesize positions for regions that aren't in any sidecar but
    // have an exit into one that is — typically the Menu region, which
    // exists as a stateManager bookkeeping construct (start region +
    // a single GameStart exit) but isn't part of the procgen grid.
    // Without this it would land at the (0, 0) fallback in
    // buildProcgenGridLayout and overlap the top-left procgen region.
    // Place it half a cell northwest of its first connected procgen
    // region so the spatial relationship is visually clear.
    for (const [regionName, regionData] of Object.entries(regionsOf(rules, playerId))) {
      if (layout.has(regionName)) continue;
      const exits = regionData?.exits;
      if (!Array.isArray(exits) || exits.length === 0) continue;
      const firstConnected = exits.find(e => layout.has(e?.connected_region));
      if (!firstConnected) continue;
      const target = layout.get(firstConnected.connected_region);
      layout.set(regionName, { gx: target.gx - 0.5, gy: target.gy - 0.5 });
    }
    this.gridLayout = layout.size > 0 ? layout : null;
    if (this.gridLayout) {
      logger.info(`Captured procgen grid layout for ${this.gridLayout.size} regions`);
    }
  }

  determineNodeInteriorColor(locationCounts, isReachable) {
    return this.dataManager.determineNodeInteriorColor(locationCounts, isReachable);
  }

  calculateLocationCounts(regionName, regionData) {
    return this.dataManager.calculateLocationCounts(regionName, regionData);
  }

  buildGraphFromRegions(regions, exits) {
    return this.dataManager.buildGraphFromRegions(regions, exits);
  }

  runLayout(force = false) {
    return this.layoutControlsManager.runLayout(force);
  }

  /** ⛓ layoutRun.js calls this once per settled layout run (after its last position change). */
  onLayoutSettled(info) {
    return this.interactionManager.onLayoutSettled(info);
  }

  saveNodePositions() {
    return this.layoutControlsManager.saveNodePositions();
  }

  exportNodePositions() {
    return this.layoutControlsManager.exportNodePositions();
  }

  identifyHubNodes(threshold = 8) {
    return this.dataManager.identifyHubNodes(threshold);
  }

  autoApplyHubDetection() {
    return this.dataManager.autoApplyHubDetection();
  }

  onStateUpdate(data) {
    // A build needs staticData AND a snapshot. rulesLoaded can arrive before
    // the first snapshot of those rules reaches the proxy (the proxy clears
    // its snapshot on a reload; on boot the graph can also be created after
    // rulesLoaded/ready and miss checkAndLoadInitialData's one look), and
    // loadGraphData then gives up with "Missing data" — nothing retried, so
    // the graph stayed empty (or on the previous rules) until the next rules
    // load. The bundled boot hit this. So a snapshot arriving while the graph
    // does not reflect the current staticData starts the build instead.
    const staticData = stateManager.getStaticData();
    // One attempt per staticData: a build that throws is not retried on
    // every snapshot.
    if (this.cy && data?.snapshot && staticData?.regions && this.lastBuiltStaticData !== staticData
        && this._catchUpBuildFor !== staticData) {
      this._catchUpBuildFor = staticData;
      this.whenVisible('rebuild', () => this.loadGraphData());
      return;
    }
    if (this.drawsAnotherWorld()) return;
    const out = this.dataManager.onStateUpdate(data);
    this.botPlanLayer.onLabelsRewritten();
    return out;
  }

  highlightCurrentRegion(regionName) {
    return this.interactionManager.highlightCurrentRegion(regionName);
  }

  onPathUpdate(data) {
    if (this.drawsAnotherWorld()) return undefined;
    const out = this.navigationManager.onPathUpdate(data);
    // ⛓ bot-plan-path: Loop's path rewrote the region labels; the plan's suffixes follow (only when one is drawn).
    this.botPlanLayer.onLabelsRewritten();
    return out;
  }
  
  highlightPathEdges() {
    return this.interactionManager.highlightPathEdges();
  }

  updatePlayerLocation(regionName) {
    if (this.drawsAnotherWorld()) return undefined;
    return this.navigationManager.updatePlayerLocation(regionName);
  }

  getIncomingExitEdgePosition(targetRegionName, sourceRegionName, exitName) {
    return this.navigationManager.getIncomingExitEdgePosition(targetRegionName, sourceRegionName, exitName);
  }

  getCurrentPlayerLocation() {
    return this.navigationManager.getCurrentPlayerLocation();
  }

  toggleControlPanel() {
    return this.layoutControlsManager.toggleControlPanel();
  }

  updateStatus(message) {
    if (this.statusBar) {
      this.statusBar.innerHTML = message;
    }
  }

  /** The status bar with a text that holds names from the world: never read as HTML. */
  tellStatus(text) {
    if (this.statusBar) this.statusBar.textContent = text;
  }

  /**
   * sdc-waiting-screen: while this slot's rules are pending the graph drawn is the loaded rules', not this slot's, so
   * it is covered (visibility: the cytoscape box keeps its size, nothing is torn down) under the notice; cleared, it
   * shows again — the slot's rules' rulesLoaded rebuilds it as usual.
   */
  applyRulesPendingState() {
    if (getSlotRulesPending()) {
      showRulesPendingNotice(this.rootElement, { cover: [this.graphContainer], overlay: true });
    } else {
      clearRulesPendingNotice(this.rootElement);
    }
  }

  /**
   * ⛓ region-graph-defaults-autolayout: is the graph's container on screen (a size above zero)? Golden Layout hides a
   * background tab, and the mobile layout an inactive panel, with `display: none` (a zero box).
   */
  isPanelVisible() {
    const r = this.graphContainer?.getBoundingClientRect?.();
    return !!r && r.width > 0 && r.height > 0;
  }

  /**
   * ⛓ region-graph-defaults-autolayout (⚖ js-25 / archipelago-cc-23, 2026-11-30: the new defaults' heavy work must not
   * run for a hidden panel): run `work` now when the panel is visible; else record it under `kind` and run it on the
   * next show (`flushHiddenWork`). A `rebuild` covers the others: it rebuilds, re-applies the look and lays out afresh
   * (the automatic choice: the pick, Use grid positions, `directionLayoutSupported`). `hiddenWork.deferred` counts the
   * deferrals (the rows read it).
   */
  whenVisible(kind, work) {
    if (this.isPanelVisible()) return work();
    if (!this.hiddenWork) this.hiddenWork = { pending: new Map(), deferred: 0, flushed: 0 };
    this.hiddenWork.pending.set(kind, work);
    this.hiddenWork.deferred += 1;
    return undefined;
  }

  /**
   * A hidden panel whose rebuild waits still draws the world before the loaded one (or none): what happens in the loaded
   * world has no place on those nodes, also where a region has the same name in both. The rebuild reads it all.
   */
  drawsAnotherWorld() {
    return !!this.hiddenWork?.pending.has('rebuild') && this.lastBuiltStaticData !== stateManager.getStaticData();
  }

  /**
   * A rebuild that waited for the show has come to rest: the path is marked again, as the game holds it now (a rebuild
   * reads the path but does not mark it). `onLayoutSettled` calls this last; nothing to do after any other layout.
   */
  onDeferredRebuildSettled() {
    if (!this.deferredRebuildRunning) return;
    this.deferredRebuildRunning = false;
    if (this.lastBuiltStaticData !== stateManager.getStaticData()) return; // the rebuild failed: still the old nodes
    const gameState = getGameStateSingleton();
    this.onPathUpdate(gameState.getDrawnPath());
    // It wrote plain names over the labels' check counts.
    const snapshot = stateManager.getLatestStateSnapshot();
    if (snapshot) this.onStateUpdate({ snapshot });
  }

  /**
   * Run what a hidden panel put off, once, in order: the rebuild (which supersedes the rest), else each other kind.
   * → true when that work places the view itself; a recolour (`discovery`) does not.
   */
  flushHiddenWork() {
    const hw = this.hiddenWork;
    if (!hw || hw.pending.size === 0) return false;
    const pending = new Map(hw.pending);
    hw.pending.clear();
    hw.flushed += 1;
    if (pending.has('rebuild')) {
      this.deferredRebuildRunning = true;
      // A rebuild that starts no layout (it failed, or drew nothing) has none to wait for.
      Promise.resolve(pending.get('rebuild')()).then(() => {
        if (this.isLayoutRunning || !this.deferredRebuildRunning) return;
        applyPendingCentre(this);
        this.onDeferredRebuildSettled();
      });
      return true;
    }
    for (const kind of ['look', 'direction', 'useGrid', 'discovery']) pending.get(kind)?.();
    return [...pending.keys()].some((kind) => kind !== 'discovery');
  }

  onPanelShow() {
    logger.debug('Panel shown', { hasCytoscape: !!this.cy });
    if (this.cy) {
      this.cy.resize();
      if (!this.isLayoutRunning) this.deferredRebuildRunning = false; // one whose layout was replaced and never ended
      // ⛓ region-graph-defaults-autolayout: the work a hidden panel put off (a world load, a setting) runs now; its
      // layout fits the view itself.
      const flushed = this.flushHiddenWork();
      // ⛓ G4: a "Centre the Region Graph on it" that landed while the tab was hidden is applied now, in place of the fit.
      // After a put-off rebuild it waits for that layout, which would undo it (`onLayoutSettled`).
      if (!applyRegionsView(this) && (this.deferredRebuildRunning || !applyPendingCentre(this)) && !flushed) this.cy.fit(30);
      // ⛓ bot-plan-path: a plan that arrived while hidden is drawn now, once.
      this.botPlanLayer.onShow();
      // ⛓ region-tiles-solver-path: routes that changed while hidden are drawn now, once.
      this.mapLook?.solverRoutes.onShow();
    } else {
      logger.debug('Panel shown but no Cytoscape instance, checking if libraries are loaded...');
      logger.verbose('Library check', { cytoscape: !!window.cytoscape, coseBase: !!window.coseBase, cytoscapeFcose: !!window.cytoscapeFcose });
      // Try to initialize if libraries are now available but graph wasn't created yet
      if (window.cytoscape && window.coseBase && window.cytoscapeFcose) {
        logger.debug('Libraries are loaded, initializing now...');
        this.cytoscape = window.cytoscape;
        this.cytoscapeFcose = window.cytoscapeFcose;
        if (!window._cytoscapeFcoseRegistered) {
          this.cytoscapeFcose(this.cytoscape);
          window._cytoscapeFcoseRegistered = true;
        }
        this.initializeGraph();
      } else {
        logger.debug('Some libraries not loaded, waiting...');
      }
    }
  }

  onPanelResize() {
    if (this.cy) {
      this.cy.resize();
    }
  }

  // Zoom-based visibility methods
  setupZoomBasedVisibility() {
    return this.interactionManager.setupZoomBasedVisibility();
  }

  updateZoomBasedVisibility() {
    return this.interactionManager.updateZoomBasedVisibility();
  }

  updateLabelVisibility(zoom) {
    return this.interactionManager.updateLabelVisibility(zoom);
  }

  showAllLocationNodes() {
    return this.dataManager.showAllLocationNodes();
  }

  createLocationNodesForRegion(regionId) {
    return this.dataManager.createLocationNodesForRegion(regionId);
  }

  hideAllLocationNodes() {
    return this.dataManager.hideAllLocationNodes();
  }

  showLocationNodesForRegion(regionId) {
    return this.dataManager.showLocationNodesForRegion(regionId);
  }

  hideLocationNodesForRegion(regionId) {
    return this.dataManager.hideLocationNodesForRegion(regionId);
  }

  getLocationStatus(regionId, location) {
    return this.dataManager.getLocationStatus(regionId, location);
  }

  updateLocationNodePositions(regionId) {
    return this.dataManager.updateLocationNodePositions(regionId);
  }

  updateLocationNodeZOrder() {
    return this.dataManager.updateLocationNodeZOrder();
  }

  refreshLocationNodes() {
    return this.dataManager.refreshLocationNodes();
  }

  // Discovery mode event handlers
  onDiscoveryModeChanged(data) {
    if (data && typeof data.active === 'boolean') {
      this.isDiscoveryModeActive = data.active;
      logger.info(`Discovery mode changed: ${this.isDiscoveryModeActive}`);
      // Update visibility of discovery-specific controls
      this.layoutControlsManager.updateDiscoveryControlsVisibility();
      // Rebuild the graph with discovery filtering (a hidden panel: on its next show. Starting Loop mode writes eight
      // discovery settings, and each of them comes here or to `onDiscoverySettingsChanged`.)
      if (this.cy && this.graphInitialized) {
        this.whenVisible('rebuild', () => this.loadGraphData());
      }
    }
  }

  onDiscoverySettingsChanged(data) {
    if (data && data.settings) {
      this.discoverySettings.undiscoveredDisplay = data.settings.undiscoveredDisplay ?? 'hidden';
      this.discoverySettings.clickDiscoversLocation = data.settings.clickDiscoversLocation ?? true;
      this.discoverySettings.clickDiscoversRegion = data.settings.clickDiscoversRegion ?? false;
      this.discoverySettings.disableLocationCheckUI = data.settings.disableLocationCheckUI ?? false;
      this.discoverySettings.showUndiscoveredDetails = data.settings.showUndiscoveredDetails ?? false;
      this.discoverySettings.showUndiscoveredRegionNames = data.settings.showUndiscoveredRegionNames ?? false;
      this.discoverySettings.colorUndiscoveredByReachability = data.settings.colorUndiscoveredByReachability ?? false;
      // Also update discovery mode active state if included
      if (typeof data.settings.enableDiscoveryMode === 'boolean') {
        this.isDiscoveryModeActive = data.settings.enableDiscoveryMode;
      }
      logger.info('Discovery settings updated:', this.discoverySettings, 'mode active:', this.isDiscoveryModeActive);
      // Rebuild the graph with new settings (a hidden panel: on its next show)
      if (this.cy && this.graphInitialized) {
        this.whenVisible('rebuild', () => this.loadGraphData());
      }
    }
  }

  async onDiscoveryChanged() {
    // Discovery state changed (region/location/exit discovered)
    // Update the graph to show/hide nodes and edges based on new discovery state
    // This uses CSS classes to toggle visibility, preserving the layout
    if (!this.cy || !this.graphInitialized) return;
    // A hidden panel recolours once, on its next show.
    if (!this.isPanelVisible()) {
      this.whenVisible('discovery', () => this.onDiscoveryChanged());
      return;
    }

    // Refresh discovery mode state in case it wasn't set correctly during initialization
    const wasActive = this.isDiscoveryModeActive;
    await this.loadDiscoverySettings();

    if (this.isDiscoveryModeActive) {
      if (!wasActive) {
        // Discovery mode just became active - full rebuild needed
        this.loadGraphData();
      } else {
        const snapshot = stateManager.getLatestStateSnapshot();
        if (snapshot) {
          this.dataManager.onStateUpdate({ snapshot });
        }
      }
    }
  }

  async loadDiscoverySettings() {
    try {
      this.discoverySettings.undiscoveredDisplay = await settingsManager.getSetting(
        'moduleSettings.discovery.undiscoveredDisplay', 'hidden');
      this.discoverySettings.clickDiscoversLocation = await settingsManager.getSetting(
        'moduleSettings.discovery.clickDiscoversLocation', true);
      this.discoverySettings.clickDiscoversRegion = await settingsManager.getSetting(
        'moduleSettings.discovery.clickDiscoversRegion', false);
      this.discoverySettings.disableLocationCheckUI = await settingsManager.getSetting(
        'moduleSettings.discovery.disableLocationCheckUI', false);
      this.discoverySettings.showUndiscoveredDetails = await settingsManager.getSetting(
        'moduleSettings.discovery.showUndiscoveredDetails', false);
      this.discoverySettings.showUndiscoveredRegionNames = await settingsManager.getSetting(
        'moduleSettings.discovery.showUndiscoveredRegionNames', false);
      this.discoverySettings.colorUndiscoveredByReachability = await settingsManager.getSetting(
        'moduleSettings.discovery.colorUndiscoveredByReachability', false);

      // Check if discovery mode is currently enabled
      this.isDiscoveryModeActive = await settingsManager.getSetting(
        'moduleSettings.discovery.enableDiscoveryMode', false);

      logger.debug('Loaded discovery settings:', this.discoverySettings,
        'mode active:', this.isDiscoveryModeActive);
    } catch (error) {
      logger.error('Failed to load discovery settings:', error);
    }
  }

  destroy() {
    unregisterPanelInstance(this);
    this.overlayManager.destroy();
    this.clickStrip?.destroy();
    if (this.unsubscribeStateUpdate) {
      this.unsubscribeStateUpdate();
    }
    if (this.unsubscribeRegionChange) {
      this.unsubscribeRegionChange();
    }
    if (this.unsubscribePathUpdate) {
      this.unsubscribePathUpdate();
      this.unsubscribeWayDrawn?.();
    }
    if (this.unsubscribeBotPlan) {
      this.unsubscribeBotPlan();
    }
    if (this.unsubscribeRulesLoaded) {
      this.unsubscribeRulesLoaded();
    }
    if (this.unsubscribeRulesPending) {
      this.unsubscribeRulesPending();
      this.unsubscribeRulesPending = null;
    }
    if (this.unsubscribeRawJsonLoaded) {
      this.unsubscribeRawJsonLoaded();
    }
    if (this.unsubscribeStateReady) {
      this.unsubscribeStateReady();
    }
    if (this.unsubscribeDiscoveryMode) {
      this.unsubscribeDiscoveryMode();
    }
    if (this.unsubscribeDiscoverySettings) {
      this.unsubscribeDiscoverySettings();
    }
    if (this.unsubscribeDiscoveryChanged) {
      this.unsubscribeDiscoveryChanged();
    }
    if (this.unsubscribeSettingsChanged) {
      this.unsubscribeSettingsChanged();
    }
    this.groupBadges?.destroy();
    this.floorBoxes?.destroy();
    this.mapLook?.dispose();
    if (this.cy) {
      this.cy.destroy();
    }
  }
}