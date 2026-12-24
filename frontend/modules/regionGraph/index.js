import { RegionGraphUI } from './regionGraphUI.js';
import { createUniversalLogger } from '../../app/core/universalLogger.js';
import eventBus from '../../app/core/eventBus.js';
import { clickActionsSchemaEntry } from './clickActionsSettings.js';
import { SUB_REGION_VIEW_SCHEMA } from './subRegionGroups.js';
import { NODE_LOOK_SCHEMA } from './nodeLook.js';
import { DIRECTION_STRENGTH_SCHEMA, DIRECTION_SPACING_SCHEMA, DIRECTION_EXITS_SCHEMA } from './directionLayout.js';
import { FLOOR_GROUPING_SCHEMA, FLOOR_GROUP_STRENGTH_SCHEMA } from './floorGroups.js';
import { FLOOR_GAP_SCHEMA } from './floors.js';
import { USE_GRID_POSITIONS_SCHEMA } from './autoLayout.js';
import { SHOW_BOT_PLAN_SCHEMA } from './botPlanLayer.js';
import { SHOW_SOLVER_ROUTES_SCHEMA } from '../regionMap/solverRouteConsumer.js';
import { viewRegions } from './regionsView.js';
import { makeRegionGraphCentreAction } from './regionGraphCentreAction.js';
import {
  registerClickAction, unregisterClickAction, REGION_CLICKED, LOCATION_CLICKED, PANEL_ACTION_IDS,
} from '../regionView/clickActions.js';

const logger = createUniversalLogger('regionGraph');

export const moduleInfo = {
  name: 'regionGraph',
  title: 'Region Graph',
  componentType: 'regionGraphPanel',
  docs: 'docs/json/user/modules/regionGraph.md',
  icon: '🌐',
  column: 2, // Middle column,
  category: 'Analysis Panels',
  description: 'A map of regions and exits colored by reachability; click a region to move toward it or check its locations.',
  requires: ['stateManager', 'gameState'],
};

// Store module-level references
export let moduleDispatcher = null; // Export the dispatcher
let moduleId = 'regionGraph'; // Store module ID
let _moduleEventBus = null;
let _pendingOverlayProvider = null;  // stored until a panel instance picks it up
let _nodeLabelProvider = null;       // (nodeId, nodeData) => string | null
let _edgeVisibilityFilter = null;    // (sourceId, targetId) => boolean (true = visible)
let _accessibilityVisibilityFilter = null; // () => boolean (true = show colors)
let _keyForwarder = null;            // (event) => void — forward keydown events to another module
let _panelInstances = new Set();     // all live RegionGraphUI instances

/**
 * A Region Graph panel was created (its constructor registered it, before it takes the pending overlay provider).
 * Additive, for an overlay provider that must reach EVERY panel, a reopened one included (slice AN-3b): the pending
 * slot below serves only the first panel created after a registration, so a closed and reopened panel had no cards
 * until the owner registered again. ActionNodes re-registers its node card on this event.
 */
export const REGION_GRAPH_PANEL_MOUNTED = 'regionGraph:panelMounted';
export function registerPanelInstance(instance) {
  _panelInstances.add(instance);
  try {
    getModuleEventBus().publish(REGION_GRAPH_PANEL_MOUNTED, { panelCount: _panelInstances.size });
  } catch (e) {
    logger.warn('regionGraph:panelMounted could not be published', e);
  }
}
export function unregisterPanelInstance(instance) { _panelInstances.delete(instance); }
export function getPendingOverlayProvider() {
  const p = _pendingOverlayProvider;
  _pendingOverlayProvider = null;
  return p;
}
export function getNodeLabelProvider() { return _nodeLabelProvider; }
export function getEdgeVisibilityFilter() { return _edgeVisibilityFilter; }
export function getAccessibilityVisibilityFilter() { return _accessibilityVisibilityFilter; }
export function getKeyForwarder() { return _keyForwarder; }

export function getModuleEventBus() {
  if (_moduleEventBus) return _moduleEventBus;
  // Fallback wrapper before initialize() runs (e.g., GoldenLayout component creation)
  return {
    publish: (event, data) => eventBus.publish(event, data, 'regionGraph'),
    subscribe: (event, callback) => eventBus.subscribe(event, callback, 'regionGraph'),
    unsubscribe: (event, callback) => eventBus.unsubscribe(event, callback, 'regionGraph'),
    publishAs: (event, data, source) => eventBus.publish(event, data, source),
    getAllPublishers: () => eventBus.getAllPublishers(),
    getAllSubscribers: () => eventBus.getAllSubscribers(),
    getAllPublishCounts: () => eventBus.getAllPublishCounts(),
  };
}

export function register(registrationApi) {
  logger.info('Module registering...');
  
  registrationApi.registerPanelComponent('regionGraphPanel', RegionGraphUI);
  
  // Register as event publisher for the same events as region links
  registrationApi.registerEventBusPublisher('ui:activatePanel');
  registrationApi.registerEventBusPublisher('ui:navigateToRegion');
  registrationApi.registerDispatcherSender('user:regionMove', 'bottom', 'first');
  registrationApi.registerDispatcherSender('user:locationCheck', 'bottom', 'first');
  // ⛓ CA-S4: the generic click events (design §4.3), `{ panelId: 'regionGraph', regionName, locationName? }`, and the
  // Regions panel's `regions.scrollTo` (a location click's action, published on THIS bus).
  registrationApi.registerEventBusPublisher(REGION_CLICKED);
  registrationApi.registerEventBusPublisher(LOCATION_CLICKED);
  registrationApi.registerEventBusPublisher('ui:navigateToLocation');
  registrationApi.registerEventBusPublisher(REGION_GRAPH_PANEL_MOUNTED);

  registrationApi.registerPublicFunction('regionGraph', 'registerNodeOverlayProvider', (providerOrCallback) => {
    // If panels already exist, register directly; otherwise stash for later
    if (_panelInstances.size > 0) {
      for (const panel of _panelInstances) panel.overlayManager.registerProvider(providerOrCallback);
    } else {
      _pendingOverlayProvider = providerOrCallback;
    }
  });

  // Remove the overlay provider from every panel (its teardown drops the cards, the has-overlay class and the
  // overlay arrow style) and clear a provider still pending for a panel not yet created. ActionNodes registers its
  // node card only while one of its worlds is loaded and removes it here on unload (slice AN-3a).
  registrationApi.registerPublicFunction('regionGraph', 'unregisterNodeOverlayProvider', () => {
    _pendingOverlayProvider = null;
    for (const panel of _panelInstances) panel.overlayManager.unregisterProvider();
  });

  // AN-PANEL-1: bring these regions into view (the box they stand in), now or once the graph is shown and laid out.
  registrationApi.registerPublicFunction('regionGraph', 'viewRegions', (names) => {
    for (const panel of _panelInstances) viewRegions(panel, names);
  });

  registrationApi.registerPublicFunction('regionGraph', 'refreshNodeOverlays', () => {
    for (const panel of _panelInstances) panel.overlayManager.refresh();
  });

  registrationApi.registerPublicFunction('regionGraph', 'registerNodeLabelProvider', (callback) => {
    _nodeLabelProvider = callback;
    // Refresh labels on any existing panels
    for (const panel of _panelInstances) {
      if (panel.dataManager) panel.dataManager.refreshLabels();
    }
  });

  registrationApi.registerPublicFunction('regionGraph', 'refreshNodeLabels', () => {
    for (const panel of _panelInstances) {
      if (panel.dataManager) panel.dataManager.refreshLabels();
    }
  });

  registrationApi.registerPublicFunction('regionGraph', 'registerEdgeVisibilityFilter', (callback) => {
    _edgeVisibilityFilter = callback;
    for (const panel of _panelInstances) {
      if (panel.dataManager) panel.dataManager.refreshLabels();
    }
  });

  registrationApi.registerPublicFunction('regionGraph', 'registerAccessibilityVisibilityFilter', (callback) => {
    _accessibilityVisibilityFilter = callback;
    for (const panel of _panelInstances) {
      if (panel.dataManager) panel.dataManager.refreshLabels();
    }
  });

  registrationApi.registerPublicFunction('regionGraph', 'registerKeyForwarder', (callback) => {
    _keyForwarder = callback;
  });

  registrationApi.registerSettingsSchema({
    type: 'object',
    properties: {
      // ⛓ What a click runs (CA-S2): the "On click" strip's settings, migrated once from the seven old keys. The last
      // old key, `addLocationsToPath`, left the schema in CA-S4 (the Regions panel reads `clickActions` now).
      clickActions: clickActionsSchemaEntry(),
      locationVisibility: {
        type: 'string',
        default: 'hover',
        enum: ['hover', 'zoom', 'force-show', 'force-hide'],
        label: 'Location visibility',
      },
      wheelSensitivity: { type: 'number', default: 1, label: 'Wheel sensitivity' },
      // ⛓ region-graph-groups-a: how a region's sub-regions draw (`separate` | `nested`; B and C add values).
      subRegionView: { ...SUB_REGION_VIEW_SCHEMA, enum: [...SUB_REGION_VIEW_SCHEMA.enum] },
      // ⛓ region-graph-map-look: how a node draws (`graph` | `map`; `map` takes effect with subRegionView = merged).
      nodeLook: { ...NODE_LOOK_SCHEMA, enum: [...NODE_LOOK_SCHEMA.enum] },
      // ⛓ region-graph-direction-layout: the Direction-aware layout's three settings.
      directionStrength: { ...DIRECTION_STRENGTH_SCHEMA },
      directionSpacing: { ...DIRECTION_SPACING_SCHEMA },
      directionExits: { ...DIRECTION_EXITS_SCHEMA, enum: [...DIRECTION_EXITS_SCHEMA.enum] },
      // ⛓ region-graph-dungeon-groups: how the Direction-aware layout keeps each floor group together, and the soft pull.
      floorGrouping: { ...FLOOR_GROUPING_SCHEMA, enum: [...FLOOR_GROUPING_SCHEMA.enum] },
      floorGroupStrength: { ...FLOOR_GROUP_STRENGTH_SCHEMA },
      floorGap: { ...FLOOR_GAP_SCHEMA },
      // ⛓ region-graph-defaults-autolayout: whether the automatic layout uses a generated world's grid positions.
      useGridPositions: { ...USE_GRID_POSITIONS_SCHEMA },
      // ⛓ bot-plan-path: draw the Playback Bot's planned path (on by default).
      showBotPlan: { ...SHOW_BOT_PLAN_SCHEMA },
      // ⛓ region-tiles-solver-path: the solver's route on each map node's tile (the map look; on by default).
      showSolverRoutes: { ...SHOW_SOLVER_ROUTES_SCHEMA },
    },
  });
}

export function initialize(mId, priorityIndex, initializationApi) {
  logger.info(`Module initializing with ID: ${mId}`);
  
  // Store the dispatcher reference
  moduleDispatcher = initializationApi.getDispatcher();
  _moduleEventBus = initializationApi.getEventBus();
  moduleId = mId;

  // ⛓ CA-S4: "centre the Region Graph on it", for the OTHER map's "On click" strip (off by default).
  try { registerClickAction(makeRegionGraphCentreAction(() => [..._panelInstances])); }
  catch (e) { logger.warn(`regionGraph.centre not registered: ${e.message}`); }
  return () => { unregisterClickAction(PANEL_ACTION_IDS.graphCentre); };
}

export function postInitialize(initializationApi) {
  logger.info('Post-initialization complete');
}