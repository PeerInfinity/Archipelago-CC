import { stateManagerProxySingleton as stateManager, getLastRawJsonData } from '../stateManager/index.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import * as vm from '../regionView/regionViewModel.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { getRegionMovesFromPath } from '../shared/pathUtils.js';
import { createUniversalLogger } from '../../app/core/universalLogger.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { getNodeLabelProvider, getEdgeVisibilityFilter, getAccessibilityVisibilityFilter } from './index.js';
import { dropStalePendingCentre } from './regionGraphCentreAction.js';
import { regionsViewAfterRebuild } from './regionsView.js';
import { supersedeLayout } from './layoutRun.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import {
  normaliseSubRegionView, isRegionGroupNode, multiMemberGroups, onePartLevelNames, groupNodeElements, groupState, groupClasses,
  GROUP_STATE_CLASSES, MERGED_CLASS, mergedGroupElements, mergeGroupEdges, mergedEdgeState, mergedGroupLabel,
  collapsibleGroups, groupNodeId, boxedGroupsOf, isAlwaysBoxedNode,
} from './subRegionGroups.js';

const logger = createUniversalLogger('regionGraph');

/** ⛓ collapsible: the ring an opened group's members take when they have no saved arrangement (model px). */
export const ringRadius = (n) => 50 + 12 * n;
/** ⛓ collapsible: the farthest an opened group's member is placed from the closed node's spot (model px). */
export const openRadius = (n) => 60 + 30 * Math.sqrt(n);

/**
 * GraphDataManager - Handles graph data structure and visual updates.
 * WHAT a region / location / exit is (reachable, counts, discovered, shown) comes from the renderer-agnostic view
 * model (`regionView/regionViewModel.js`, shared with the Region Map); this class turns those answers into Cytoscape
 * elements, classes and labels.
 */
export class GraphDataManager {
  constructor(ui) {
    this.ui = ui;
  }

  /**
   * The view model's discovery context for this panel: its discovery mode + settings, the discovery singleton, the
   * regions, its own "Show undiscovered" box (default ticked when absent) and, when `withAccessibility`, the external
   * accessibility visibility filter's answer.
   */
  _discoveryCtx(regions, { withAccessibility = false } = {}) {
    const showUndiscoveredCheckbox = this.ui.controlPanel?.querySelector('#graph-show-undiscovered');
    const accessibilityFilter = withAccessibility ? getAccessibilityVisibilityFilter() : null;
    return vm.discoveryContext({
      active: this.ui.isDiscoveryModeActive || false,
      settings: this.ui.discoverySettings || { undiscoveredDisplay: 'hidden', showUndiscoveredDetails: false },
      discovery: discoveryStateSingleton,
      regions,
      showUndiscovered: showUndiscoveredCheckbox?.checked ?? true,
      showAccessibility: !accessibilityFilter || !!accessibilityFilter(),
    });
  }

  async loadGraphData() {
    logger.debug('loadGraphData called');
    try {
      // Refresh discovery settings to avoid race conditions with mode-specific settings loading
      await this.ui.loadDiscoverySettings();

      logger.debug('Getting state data...');
      const staticData = stateManager.getStaticData();
      const snapshot = stateManager.getLatestStateSnapshot();

      logger.verbose('State data loaded', { staticData, snapshot });

      if (!staticData?.regions || !snapshot) {
        logger.warn('Missing data', { hasRegions: !!staticData?.regions, hasSnapshot: !!snapshot });
        this.ui.updateStatus('No region data available');
        return;
      }

      // Check if this is a reload after rules have already been loaded once
      const isReload = this.ui.graphInitialized;

      // Use Map methods
      logger.info('Building graph from regions', { count: staticData.regions.size });
      this.buildGraphFromRegions(staticData.regions, staticData.exits);
      this.ui.graphInitialized = true; // Mark as successfully loaded
      // Record which staticData reference the cy graph now reflects.
      // stateManagerProxy replaces the entire staticDataCache on each
      // rules load, so reference equality is an exact "graph is in
      // sync with current static data" check — used by
      // navigationManager to downgrade the "node not found" log to
      // debug while a rebuild is pending.
      this.ui.lastBuiltStaticData = staticData;
      this.ui.overlayManager.onGraphRebuilt();
      this.ui.refreshNodePicker?.();

      // Force a re-layout when loading new rules
      if (isReload && this.ui.cy) {
        logger.info('New rules loaded, triggering automatic re-layout');
        this.ui.runLayout(true);
      }
    } catch (error) {
      logger.error('Error loading graph data:', error);
      this.ui.updateStatus('Error loading graph data');
    }
  }

  determineNodeInteriorColor(locationCounts, isReachable) {
    return vm.regionInteriorState(locationCounts, isReachable);
  }

  calculateLocationCounts(regionName, regionData) {
    return vm.locationCounts(stateManager.getLatestStateSnapshot(), stateManager.getStaticData(), regionName,
      regionData ?? null, { onError: (e, location) => logger.warn(`Error evaluating location rule for ${location.name}:`, e) });
  }

  /**
   * Check if a region has an entrance from any discovered region.
   * @param {string} regionName - The region to check
   * @param {Map} regions - Map of all regions
   * @returns {boolean} True if the region has an entrance from a discovered region
   */
  hasEntranceFromDiscoveredRegion(regionName, regions) {
    return vm.hasEntranceFromDiscoveredRegion(regionName, regions, discoveryStateSingleton);
  }

  buildGraphFromRegions(regions, exits) {
    // Use Map methods
    logger.debug('buildGraphFromRegions called', { regionCount: regions?.size || 0 });
    if (!regions || regions.size === 0) {
      logger.warn('No regions to display');
      this.ui.updateStatus('No regions to display');
      return;
    }

    const elements = {
      nodes: [],
      edges: []
    };

    // Discovery mode, its settings and the "Show Undiscovered" box, as the view model's context
    const discoveryCtx = this._discoveryCtx(regions);
    const isDiscoveryModeActive = discoveryCtx.active;
    const discoverySettings = discoveryCtx.settings;

    // Build the start-region set so each region's node can carry a
    // start-region class — used by cytoscape's style to render start
    // regions (typically just Menu) at a smaller size than the rest.
    // snapshot.startRegions arrives in one of three shapes; `_startRegionNames` reads all three (without
    // shape 3, non-procgen presets would skip the smaller start-region styling entirely).
    const startRegionsSnapshot = stateManager.getLatestStateSnapshot();
    const startRegionSet = new Set(this._startRegionNames(startRegionsSnapshot));

    // A level with one part: its node is labelled with the level's name (`getRegionDisplayText`), except in `separate`,
    // where every region has its own.
    this.ui.onePartLevelNames = this.subRegionView() === 'separate' ? null : onePartLevelNames(regions.keys(), this._foldOpts());

    // Create nodes for each region with location counts
    // In discovery mode, we include ALL regions but mark hidden ones with discovery-hidden class
    // This preserves the layout when discovery state changes
    for (const [regionName, regionData] of regions.entries()) {
      // Check discovery state
      const regionDisc = vm.regionDiscovery(regionName, discoveryCtx);
      const isRegionDiscovered = regionDisc.discovered;

      // Calculate location counts
      const locationCounts = this.calculateLocationCounts(regionName, regionData);

      // Determine display text and classes based on discovery state
      let displayText;
      let nodeClasses = 'region';
      if (startRegionSet.has(regionName)) nodeClasses += ' start-region';
      let shouldHide = false;

      if (isDiscoveryModeActive && !isRegionDiscovered) {
        // Undiscovered: hidden (no entrance from a discovered region, or the user hides undiscovered regions),
        // else a placeholder — named only when the setting says so.
        nodeClasses += ' undiscovered-placeholder';
        if (regionDisc.visibility === 'hidden') {
          shouldHide = true;
          displayText = '???';
        } else {
          displayText = discoverySettings.showUndiscoveredRegionNames
            ? this.ui.getRegionDisplayText(regionData)
            : '???';
        }
      } else {
        // Discovered region or discovery mode not active - show normal display
        displayText = this.ui.getRegionDisplayText(regionData);
      }

      // Add discovery-hidden class if node should be hidden
      if (shouldHide) {
        nodeClasses += ' discovery-hidden';
      }

      // Add location counts if there are locations (only for discovered regions)
      // Skip counts when an external label provider is active (it controls the full label)
      let fullLabel;
      if (getNodeLabelProvider()) {
        fullLabel = displayText;
      } else if (isDiscoveryModeActive && !isRegionDiscovered) {
        fullLabel = displayText; // Just "???" for undiscovered regions
      } else {
        const countLabel = `${locationCounts.checked}, ${locationCounts.accessible}, ${locationCounts.inaccessible} / ${locationCounts.total}`;
        fullLabel = locationCounts.total > 0 ? `${displayText}\n${countLabel}` : displayText;
      }

      elements.nodes.push({
        data: {
          id: regionName,
          label: fullLabel,
          regionName: regionName,
          locationCounts: locationCounts,
          isDiscovered: isRegionDiscovered
        },
        position: this.ui.nodePositions.get(regionName) || { x: Math.random() * 500, y: Math.random() * 500 },
        classes: nodeClasses
      });
    }

    // ⛓ subRegionView = nested (region-graph-groups-a): a compound parent per display group of 2+ members, its
    // members as children. `separate` adds nothing here, so its element set is the one the graph drew before.
    // ⛓ collapsible (region-graph-groups-c): the CLOSED groups take the merged branch and the OPEN ones the nested
    // branch, in this one pass (`collapsibleGroups`); all closed = `merged`, all open = `nested`.
    const regionNodeCount = elements.nodes.length;
    const view = this.subRegionView();
    const collapsible = view === 'collapsible';
    let boxGroups = null;
    let closedGroups = null;
    // ⛓ AN-REGIONS-1 (always boxed): the groups `boxedGroupsOf` says every view boxes are taken out first; the view
    // treats the `rest` exactly as it treated every group before (with none, `rest` IS the groups).
    const { boxed, rest } = this.boxedGroups(regions, view === 'separate' ? new Map() : this.multiMemberGroups(regions));
    if (view === 'nested') boxGroups = rest;
    if (view === 'merged') closedGroups = rest;
    if (collapsible) {
      ({ open: boxGroups, closed: closedGroups } = collapsibleGroups(rest, this.openGroupKeys()));
    }
    // ⛓ subRegionView = merged (region-graph-groups-b): ONE node per display group of 2+, in place of its members
    // (at the first member's place in the node order). `ui.mergedNodeOf` (member → node) is how every reader finds
    // the node that draws a region (`graphNodeIdOf`); it is null in any other view (and in collapsible with every
    // group open).
    const merged = view === 'merged' || collapsible;
    this.ui.mergedNodeOf = null;
    let mergedNodeOf = null;
    if (merged) {
      const { nodes: groupNodes, nodeOf } = mergedGroupElements(closedGroups);
      mergedNodeOf = nodeOf;
      this.ui.mergedNodeOf = (collapsible && nodeOf.size === 0) ? null : nodeOf;
      const groupById = new Map(groupNodes.map((n) => [n.data.id, n]));
      const placed = new Set();
      const out = [];
      for (const node of elements.nodes) {
        const gid = nodeOf.get(node.data.id);
        if (!gid) { out.push(node); continue; }
        if (placed.has(gid)) continue;
        placed.add(gid);
        out.push(groupById.get(gid));
      }
      elements.nodes = out;
    }
    if (boxGroups) {
      const { nodes: groupNodes, parentOf } = groupNodeElements(boxGroups);
      for (const node of elements.nodes) {
        const parent = parentOf.get(node.data.id);
        if (parent) node.data.parent = parent;
      }
      elements.nodes.unshift(...groupNodes);
    }
    if (boxed.size > 0) {
      const { nodes: groupNodes, parentOf } = groupNodeElements(boxed, { alwaysBoxed: true });
      for (const node of elements.nodes) {
        const parent = parentOf.get(node.data.id);
        if (parent) node.data.parent = parent;
      }
      elements.nodes.unshift(...groupNodes);
    }
    if (view === 'merged') this.placeMergedNodes(elements.nodes);
    if (collapsible) this.placeCollapsibleNodes(elements.nodes);

    // Track all exits for directionality analysis
    const exitMap = new Map(); // key: "fromRegion->toRegion", value: exitData
    const processedEdges = new Set();

    // Collect all exits from region definitions (include ALL exits to preserve layout)
    for (const [regionName, regionData] of regions.entries()) {
      if (regionData.exits && regionData.exits.length > 0) {
        for (const exitDef of regionData.exits) {
          const fromRegion = regionName;
          const toRegion = exitDef.connected_region;

          // Include all valid exits (both regions must exist)
          if (fromRegion && toRegion && regions.has(toRegion)) {
            const exitKey = `${fromRegion}->${toRegion}`;
            exitMap.set(exitKey, {
              fromRegion,
              toRegion,
              exitName: exitDef.name,
              accessRule: exitDef.access_rule
            });
          }
        }
      }
    }

    // Also collect exits from static exits data if available (legacy support)
    if (exits) {
      for (const [exitName, exitData] of exits.entries()) {
        const fromRegion = exitData.parentRegion;
        const toRegion = exitData.connectedRegion;

        // Include all valid exits
        if (fromRegion && toRegion && regions.has(fromRegion) && regions.has(toRegion)) {
          const exitKey = `${fromRegion}->${toRegion}`;
          if (!exitMap.has(exitKey)) {
            exitMap.set(exitKey, {
              fromRegion,
              toRegion,
              exitName: exitName,
              accessRule: exitData.access_rule
            });
          }
        }
      }
    }

    // Pre-compute longest-path depths from starting region for edge orientation.
    // Unlike simple BFS depth, longest-path ensures that if edge A-B exists and
    // A is at depth N, B is at depth >= N+1. This prevents edges between same-row
    // nodes in the directed hierarchical layout.
    //
    // Algorithm:
    // 1. Undirected BFS for reachability and initial depth estimates
    // 2. Build a DAG by deduplicating edge pairs (shallower→deeper, alphabetical tiebreak)
    // 3. Topological sort (Kahn's) + longest-path relaxation
    const stateSnapshot = stateManager.getLatestStateSnapshot();
    // ⛓ sdc-player1-leftovers item 1 — the same three shapes as the start-region class (shape 3 = the LOADED
    // player's entry); it used to read `.default` only, so a per-player wrapper rooted at the first region.
    let startRegions = this._startRegionNames(stateSnapshot);
    if (startRegions.length === 0) {
      // Fallback to first region in data
      const firstRegion = regions.keys().next().value;
      if (firstRegion) startRegions = [firstRegion];
    }
    logger.debug(`startRegions=${JSON.stringify(startRegions)}`);
    const bfsDepth = new Map();
    if (startRegions.length > 0) {
      const root = startRegions[0];

      // Step 1: Undirected BFS for reachability and initial depth ordering
      const ubfsAdj = new Map();
      for (const [, exit] of exitMap) {
        if (!ubfsAdj.has(exit.fromRegion)) ubfsAdj.set(exit.fromRegion, []);
        if (!ubfsAdj.has(exit.toRegion)) ubfsAdj.set(exit.toRegion, []);
        ubfsAdj.get(exit.fromRegion).push(exit.toRegion);
        ubfsAdj.get(exit.toRegion).push(exit.fromRegion);
      }
      const ubfsDepth = new Map();
      const bfsQueue = [root];
      ubfsDepth.set(root, 0);
      while (bfsQueue.length > 0) {
        const current = bfsQueue.shift();
        const currentDepth = ubfsDepth.get(current);
        for (const neighbor of ubfsAdj.get(current) || []) {
          if (!ubfsDepth.has(neighbor)) {
            ubfsDepth.set(neighbor, currentDepth + 1);
            bfsQueue.push(neighbor);
          }
        }
      }

      // Step 2: Build a DAG from edge pairs. For each pair of connected regions,
      // create one directed edge. For unidirectional exits, trust the data
      // direction. For bidirectional exits, orient shallower→deeper using BFS
      // depth, with alphabetical tiebreaker (guaranteed acyclic).
      const dagAdj = new Map();
      const dagInDeg = new Map();
      const seenPairs = new Set();
      for (const [nodeId] of ubfsDepth) {
        dagAdj.set(nodeId, []);
        dagInDeg.set(nodeId, 0);
      }
      for (const [, exit] of exitMap) {
        const a = exit.fromRegion;
        const b = exit.toRegion;
        if (!ubfsDepth.has(a) || !ubfsDepth.has(b)) continue;
        const pairKey = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const reverseKey = `${b}->${a}`;
        const isBidirectional = exitMap.has(reverseKey);

        let parent, child;
        if (!isBidirectional) {
          // Unidirectional exit: trust the data direction
          parent = a;
          child = b;
        } else {
          // Bidirectional: orient by BFS depth, alphabetical tiebreak
          const da = ubfsDepth.get(a);
          const db = ubfsDepth.get(b);
          if (da < db) { parent = a; child = b; }
          else if (db < da) { parent = b; child = a; }
          else { parent = a < b ? a : b; child = a < b ? b : a; }
        }

        dagAdj.get(parent).push(child);
        dagInDeg.set(child, dagInDeg.get(child) + 1);
      }

      // Step 3: Topological sort (Kahn's) with longest-path relaxation
      const topoQueue = [];
      for (const [nodeId, deg] of dagInDeg) {
        if (deg === 0) topoQueue.push(nodeId);
      }
      for (const [nodeId] of ubfsDepth) {
        if (!bfsDepth.has(nodeId)) bfsDepth.set(nodeId, 0);
      }
      while (topoQueue.length > 0) {
        const node = topoQueue.shift();
        const curDepth = bfsDepth.get(node) || 0;
        for (const child of dagAdj.get(node)) {
          const newDepth = curDepth + 1;
          if (newDepth > (bfsDepth.get(child) || 0)) {
            bfsDepth.set(child, newDepth);
          }
          dagInDeg.set(child, dagInDeg.get(child) - 1);
          if (dagInDeg.get(child) === 0) topoQueue.push(child);
        }
      }
    }

    // Create edges with directionality analysis
    for (const [exitKey, exitData] of exitMap.entries()) {
      const { fromRegion, toRegion, exitName, accessRule } = exitData;
      const reverseExitKey = `${toRegion}->${fromRegion}`;
      const forwardEdgeId = `${fromRegion}-${toRegion}`;
      const reverseEdgeId = `${toRegion}-${fromRegion}`;

      // Skip if we've already processed this edge pair
      if (processedEdges.has(forwardEdgeId) || processedEdges.has(reverseEdgeId)) {
        continue;
      }

      // Determine if the connection is bidirectional
      const hasReverseExit = exitMap.has(reverseExitKey);
      const isBidirectional = hasReverseExit;

      // Orient edge parent→child. For unidirectional exits, trust the data
      // direction. For bidirectional exits, use longest-path depth to orient
      // shallower→deeper.
      const fromDepth = bfsDepth.get(fromRegion);
      const toDepth = bfsDepth.get(toRegion);
      const useDataDirection = !hasReverseExit || fromDepth === undefined || toDepth === undefined || fromDepth <= toDepth;

      const edgeSource = useDataDirection ? fromRegion : toRegion;
      const edgeTarget = useDataDirection ? toRegion : fromRegion;
      const edgeId = `${edgeSource}-${edgeTarget}`;

      // Get the primary exit (forward = source→target direction) and reverse exit
      const primaryExit = useDataDirection ? exitData : exitMap.get(reverseExitKey);
      const reverseExit = useDataDirection ? exitMap.get(reverseExitKey) : exitData;

      // Create label for edge - handle bidirectional edges with different exit names
      let edgeLabel = '';
      if (isBidirectional && primaryExit && reverseExit && primaryExit.exitName !== reverseExit.exitName) {
        // Different exit names for each direction
        edgeLabel = `${primaryExit.exitName} / ${reverseExit.exitName}`;
      } else if (primaryExit) {
        edgeLabel = primaryExit.exitName;
      } else if (reverseExit) {
        edgeLabel = reverseExit.exitName;
      }

      // Check discovery state for exits and determine if edge should be hidden
      let edgeClasses = '';
      let shouldHideEdge = false;

      if (isDiscoveryModeActive) {
        // The pair is hidden past an endpoint nobody has entered, or while undiscovered ones are hidden;
        // undiscovered until either direction's exit is.
        const exitDisc = vm.exitDiscovery({
          source: edgeSource,
          target: edgeTarget,
          forwardExitName: primaryExit ? primaryExit.exitName : '',
          reverseExitName: reverseExit ? reverseExit.exitName : '',
        }, discoveryCtx);
        shouldHideEdge = exitDisc.visibility === 'hidden';
        if (!exitDisc.discovered) {
          edgeClasses = 'undiscovered';
          // Replace label with "???" if not showing undiscovered details
          if (!discoverySettings.showUndiscoveredDetails) {
            edgeLabel = '???';
          }
        }
      }

      // Add discovery-hidden class if edge should be hidden
      if (shouldHideEdge) {
        edgeClasses += (edgeClasses ? ' ' : '') + 'discovery-hidden';
      }

      // Create edge data
      const edgeData = {
        id: edgeId,
        source: edgeSource,
        target: edgeTarget,
        label: edgeLabel,
        exitName: primaryExit ? primaryExit.exitName : (reverseExit ? reverseExit.exitName : ''),
        accessRule: primaryExit ? primaryExit.accessRule : (reverseExit ? reverseExit.accessRule : null),
        isBidirectional: isBidirectional,
        hasForwardExit: useDataDirection ? true : hasReverseExit,
        hasReverseExit: useDataDirection ? hasReverseExit : true,
        forwardExitRule: primaryExit ? primaryExit.accessRule : null,
        reverseExitRule: reverseExit ? reverseExit.accessRule : null,
        forwardExitName: primaryExit ? primaryExit.exitName : '',
        reverseExitName: reverseExit ? reverseExit.exitName : ''
      };

      elements.edges.push({ data: edgeData, classes: edgeClasses });
      processedEdges.add(forwardEdgeId);
      processedEdges.add(reverseEdgeId);
    }

    // ⛓ merged: the edge rule (`mergeGroupEdges`): internal edges dropped, the rest re-targeted to the group nodes,
    // parallel ones merged with every exit kept. A group node's depth is its shallowest member's.
    this.lastMergeStats = null;
    if (merged) {
      const { edges, stats } = mergeGroupEdges(elements.edges, mergedNodeOf);
      elements.edges = edges;
      this.lastMergeStats = stats;
      for (const [member, gid] of mergedNodeOf) {
        const d = bfsDepth.get(member);
        if (d === undefined) continue;
        if (!bfsDepth.has(gid) || d < bfsDepth.get(gid)) bfsDepth.set(gid, d);
      }
    }

    // Store hierarchy depths on node data for layout positioning.
    // Cytoscape's breadthfirst uses its own BFS which ignores our depth computation,
    // so we store depths on nodes for a custom preset layout to use.
    if (bfsDepth.size > 0) {
      let depthCount = 0;
      const maxDepth = Math.max(...bfsDepth.values());
      for (const nodeData of elements.nodes) {
        const depth = bfsDepth.get(nodeData.data.id);
        if (depth !== undefined) {
          nodeData.data.hierarchyDepth = depth;
          depthCount++;
        }
      }
      logger.debug(`Stored hierarchyDepth on ${depthCount}/${elements.nodes.length} nodes, max depth=${maxDepth}`);
    }

    // ⛓ Stop any running layout before rebuilding the graph, WITHOUT settling it (layoutRun.js): its layoutstop
    // saves nothing and shows no "Layout complete", and isLayoutRunning is clear for the layout this rebuild starts.
    supersedeLayout(this.ui);

    this.ui.interactionManager?.hideHover?.();
    this.ui.cy.elements().remove();
    this.ui.cy.add(elements);
    // ⛓ region-graph-map-look: the map node look re-applies to the new nodes (a no-op while it is off).
    this.ui.mapLook?.onGraphBuilt?.();
    // ⛓ bot-plan-path: every element is new — the Playback Bot's plan redraws (when one is held and shown), after the
    // map look gave its nodes their bypasses.
    this.ui.botPlanLayer?.onGraphRebuilt?.();
    // ⛓ G4: a pending centre (regionGraphCentreAction.js) on a node this graph no longer draws is dropped.
    dropStalePendingCentre(this.ui);
    // The remove took every drawn location node with it.
    this.ui.locationsVisible = false;

    // Auto-apply hub detection if enabled
    this.autoApplyHubDetection();

    // Saved positions are REGION positions (a group box's position is its children's; never saved).
    // ⛓ merged keeps its OWN store (`ui.mergedNodePositions`), never `nodePositions` (`separate`'s layout stays as it
    // was): it fits when that store covers the graph, or when every node was placed from `separate`'s saved layout
    // (`placeMergedNodes`), and lays out otherwise.
    if (collapsible) {
      // ⛓ collapsible keeps its own store too (`ui.collapsibleNodePositions`); an open / close re-uses the viewport.
      if (!this._collapsiblePlaced) this.ui.runLayout(false);
      else if (!this._keepViewport) this.ui.cy.fit(30);
    } else if (merged) {
      const store = this.ui.mergedNodePositions;
      const covered = (store && store.size === elements.nodes.length) || this._mergedPlacedFromSeparate;
      if (covered) this.ui.cy.fit(30);
      else this.ui.runLayout(false);
    } else if (this.ui.nodePositions.size === 0 || this.ui.nodePositions.size !== regionNodeCount) {
      this.ui.runLayout(false);
    } else {
      this.ui.cy.fit(30);
    }
    regionsViewAfterRebuild(this.ui);

    // Apply initial accessibility coloring
    const snapshot = stateManager.getLatestStateSnapshot();
    if (snapshot) {
      this.onStateUpdate({ snapshot });
    }

    // Store the current player region for later positioning after layout
    this.ui.initialPlayerRegion = this.ui.getCurrentPlayerLocation();

    // Try to get initial path data
    try {
      const gameState = getGameStateSingleton();
      if (gameState) {
        const { path } = gameState.getDrawnPath();
        if (path && path.length > 0) {
          this.ui.currentPath = getRegionMovesFromPath(path);
          logger.debug(`Loaded initial path with ${this.ui.currentPath.length} regions`);
        }
      }
    } catch (error) {
      logger.debug('Error getting initial path data:', error);
    }

    this.redrawLocationNodesForMode();
    // ⛓ collapsible: the + / − badges follow the rebuilt graph (none in any other view).
    this.ui.groupBadges?.rebuild?.();
    // ⛓ region-graph-dungeon-groups: the floor group boxes belong to the run that drew them, not to a rebuilt graph.
    this.ui.floorBoxes?.clear?.();

    this.ui.updateStatus(`Loaded ${regionNodeCount} regions, ${elements.edges.length} connections`);
  }

  /**
   * ⛓ merged: each node's start position, without touching `separate`'s saved layout. A node `merged` saved
   * (`ui.mergedNodePositions`) goes there; else a group node goes to the centroid of its members' `separate`
   * positions and a region node to its own. When every node was placed from `separate`'s saved layout
   * (`_mergedPlacedFromSeparate`), the builder fits instead of laying out.
   */
  placeMergedNodes(nodes) {
    const own = this.ui.mergedNodePositions;
    const sep = this.ui.nodePositions;
    const placed = nodes.filter((n) => !n.data.alwaysBoxed).length; // AN-REGIONS-1: a box is never saved
    let allSaved = sep.size > 0 && !(own && own.size === placed);
    for (const node of nodes) {
      const id = node.data.id;
      if (node.data.alwaysBoxed) continue; // AN-REGIONS-1: an always-boxed group's box: its members place it
      const mine = own?.get(id);
      if (mine) { node.position = { ...mine }; continue; }
      const members = node.data.merged ? node.data.members : [id];
      const pts = members.map((m) => sep.get(m)).filter(Boolean);
      if (pts.length === members.length && pts.length > 0) {
        node.position = { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
      } else {
        allSaved = false;
        if (node.data.merged) node.position = { x: Math.random() * 500, y: Math.random() * 500 };
      }
    }
    this._mergedPlacedFromSeparate = allSaved;
  }

  /**
   * ⛓ collapsible: each drawn node's start position, from `ui.collapsibleNodePositions` (its own store; never
   * `separate`'s or `merged`'s, which it only READS): a node it saved goes there; else a closed group node goes to the
   * centroid of its members' saved positions (this store's, else `separate`'s) or to `merged`'s saved spot, and a
   * region (or an open member) to `separate`'s saved spot, else `merged`'s. A box is placed by its members. When
   * every node got a position (`_collapsiblePlaced`), the builder lays nothing out.
   */
  placeCollapsibleNodes(nodes) {
    const store = this.collapsibleStore();
    const sep = this.ui.nodePositions;
    const mer = this.ui.mergedNodePositions;
    const centroid = (pts) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length });
    let all = true;
    for (const node of nodes) {
      const d = node.data;
      if (d.groupKey && !d.merged) continue; // an open group's box: its members place it
      let pos = store.get(d.id) ?? null;
      if (!pos && d.merged) {
        const from = [store, sep].find((m) => d.members.every((r) => m?.has(r)));
        pos = from ? centroid(d.members.map((r) => from.get(r))) : (mer?.get(d.id) ?? null);
      } else if (!pos) {
        pos = sep.get(d.id) ?? mer?.get(d.id) ?? null;
      }
      if (pos) node.position = { x: pos.x, y: pos.y };
      else {
        all = false;
        node.position = { x: Math.random() * 500, y: Math.random() * 500 };
      }
    }
    this._collapsiblePlaced = all;
  }

  /** ⛓ collapsible's saved positions (session-only, never persisted; created on first use). */
  collapsibleStore() {
    if (!this.ui.collapsibleNodePositions) this.ui.collapsibleNodePositions = new Map();
    return this.ui.collapsibleNodePositions;
  }

  /**
   * ⛓ collapsible: the OPEN display keys of the loaded world — `ui.openSubRegionGroups` (world key → Set), in
   * memory only. A world starts with every group closed; the set lives for the session and outlives a switch to
   * another view and back.
   */
  openGroupKeys() {
    if (!this.ui.openSubRegionGroups) this.ui.openSubRegionGroups = new Map();
    const key = this.worldKey();
    if (!this.ui.openSubRegionGroups.has(key)) this.ui.openSubRegionGroups.set(key, new Set());
    return this.ui.openSubRegionGroups.get(key);
  }

  /**
   * The start regions of `snapshot.startRegions`, in order, in any of its three shapes (mirrors what
   * textAdventureLogic does):
   *   1) array:               ["Overworld"]
   *   2) default/available:   { default: ["Menu"], available: [] }
   *   3) per-player wrapper:  { "1": { default: ["Menu"], ... } }
   * ⛓ sdc-tidy-4 item 5 — `.default` only, as the reachability engine reads it. `.available` is the
   * exporter's `can_start_at` list (objects, not names): candidate starts, not starts.
   * ⛓ sdc-graph-player-fallback — shape 3 reads the LOADED player (`_loadedPlayerId`). A named player missing
   * from the wrapper gives NOTHING: on a slot ≥2 document every other key is another slot's start. '1', then
   * the union of every slot, stay only for when no player is named at all (one-player presets, stateInterface
   * tests). Used by the start-region class and (sdc-player1-leftovers) the edge-orientation BFS root.
   */
  _startRegionNames(snapshot) {
    const raw = snapshot?.startRegions;
    const out = [];
    const add = (obj) => {
      if (obj && typeof obj === 'object' && Array.isArray(obj.default)) out.push(...obj.default);
    };
    if (Array.isArray(raw)) {
      out.push(...raw);
    } else if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.default) || Array.isArray(raw.available)) {
        add(raw);
      } else {
        const named = this._loadedPlayerId(snapshot);
        if (named !== null) add(raw[named]);
        else if (raw['1']) add(raw['1']);
        else for (const v of Object.values(raw)) add(v);
      }
    }
    return [...new Set(out)];
  }

  /**
   * ⛓ sdc-graph-player-fallback — the loaded player's id as a string, or null when nothing names one:
   * the snapshot's `playerId` / `player.id`, else the loaded document's `selectedPlayerInfo.playerId`,
   * else `staticData.playerId`.
   */
  _loadedPlayerId(snapshot) {
    const named = (v) => (v === undefined || v === null || v === '' ? null : String(v));
    let id = named(snapshot?.playerId) ?? named(snapshot?.player?.id);
    if (id === null) {
      try { id = named(getLastRawJsonData?.()?.selectedPlayerInfo?.playerId); } catch { id = null; }
    }
    if (id === null) {
      try { id = named(stateManager.getStaticData?.()?.playerId); } catch { id = null; }
    }
    return id;
  }

  /**
   * The loaded world, for the open set: the rules' seed, game directory and the player.
   * ⛓ sdc-graph-tidy — the player is `_loadedPlayerId()` (no snapshot: selectedPlayerInfo → staticData.playerId),
   * '1' only when nothing names one. Whenever selectedPlayerInfo names a player the key string is the one the old
   * `selectedPlayerInfo.playerId ?? '1'` gave, so no open set is orphaned.
   */
  worldKey() {
    const last = getLastRawJsonData?.();
    const r = last?.rawJsonData;
    const pid = this._loadedPlayerId() ?? '1';
    return `${r?.seed_name ?? ''}|${r?.game_directory ?? JSON.stringify(r?.game_name ?? null)}|${pid}`;
  }

  /**
   * ⛓ collapsible: OPEN (or close) display group `key` — the + / − badge's action. It runs no click action and no
   * layout: it records every drawn node where it stands now (`collapsibleStore`), places the group's members around
   * the closed node's position (their last arrangement, else `separate`'s, shifted so its centre is the node's; else
   * a ring), or, closing, the merged node at its members' centre, then rebuilds the elements keeping the viewport.
   * → { changed, ms } (`changed` false when the view is not collapsible, the key is unknown, or already in that state).
   */
  setSubRegionGroupOpen(key, open) {
    const cy = this.ui.cy;
    const set = this.openGroupKeys();
    if (!cy || this.subRegionView() !== 'collapsible' || set.has(key) === !!open) return { changed: false, ms: 0 };
    const gid = groupNodeId(key);
    const node = cy.getElementById(gid);
    if (!node || node.length === 0) return { changed: false, ms: 0 };
    if (isAlwaysBoxedNode(node)) return { changed: false, ms: 0 }; // AN-REGIONS-1: never opened or closed
    const t0 = globalThis.performance?.now?.() ?? Date.now();
    const store = this.collapsibleStore();
    // Every drawn node where it stands now (a drag since the last layout is kept). Never a box, a location or the player.
    cy.nodes().forEach((n) => {
      if (n.hasClass('location-node') || n.hasClass('player') || isRegionGroupNode(n, 'box')) return;
      store.set(n.id(), { x: n.position('x'), y: n.position('y') });
    });
    const members = node.data('members') ?? [];
    if (open) {
      const p = node.position();
      const from = [store, this.ui.nodePositions].find((m) => members.length > 0 && members.every((r) => m?.has(r)));
      if (from) {
        const pts = members.map((r) => from.get(r));
        const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length;
        const cyy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
        // Kept compact round the node: an arrangement wider than `openRadius` is scaled down to it (the separate
        // layout spreads a level's rooms over the whole graph).
        const far = Math.max(...pts.map((q) => Math.hypot(q.x - cx, q.y - cyy)));
        const k = far > 0 ? Math.min(1, openRadius(members.length) / far) : 1;
        members.forEach((r, i) => store.set(r, { x: p.x + k * (pts[i].x - cx), y: p.y + k * (pts[i].y - cyy) }));
      } else {
        const radius = ringRadius(members.length);
        members.forEach((r, i) => {
          const a = (2 * Math.PI * i) / members.length;
          store.set(r, { x: p.x + radius * Math.cos(a), y: p.y + radius * Math.sin(a) });
        });
      }
      store.delete(gid);
      set.add(key);
    } else {
      const pts = members.map((r) => cy.getElementById(r).position());
      store.set(gid, { x: pts.reduce((a, q) => a + q.x, 0) / pts.length, y: pts.reduce((a, q) => a + q.y, 0) / pts.length });
      set.delete(key);
    }
    this.rebuildKeepingViewport();
    const ms = (globalThis.performance?.now?.() ?? Date.now()) - t0;
    this.lastToggleMs = ms;
    return { changed: true, ms };
  }

  /** Rebuild the elements from the loaded static data with no fit and no layout (collapsible's open / close). */
  rebuildKeepingViewport() {
    const staticData = stateManager.getStaticData();
    const cy = this.ui.cy;
    if (!staticData?.regions || !cy) return;
    const zoom = cy.zoom();
    const pan = { ...cy.pan() };
    this._keepViewport = true;
    try {
      this.buildGraphFromRegions(staticData.regions, staticData.exits);
    } finally {
      this._keepViewport = false;
    }
    cy.viewport({ zoom, pan });
    this.ui.overlayManager?.onGraphRebuilt?.();
    this.ui.refreshNodePicker?.();
    // The rebuild removed the player marker: put it back on the node that now draws the player's region.
    const where = this.ui.getCurrentPlayerLocation?.();
    if (where) this.ui.updatePlayerLocation?.(where);
    this.ui.groupBadges?.sync?.();
  }

  /** The panel's `subRegionView` (loaded from the settings by `RegionGraphUI.loadDisplaySettings`). */
  subRegionView() {
    return normaliseSubRegionView(this.ui.subRegionView);
  }

  /**
   * The display groups of 2+ members over `regions` (`subRegionGroups.multiMemberGroups`, the view model's fold).
   * ⛓ sdc-graph-tidy — the player is `_loadedPlayerId()`, as `worldKey()` reads it; '1' only when none is named.
   */
  multiMemberGroups(regions) {
    return multiMemberGroups(regions.keys(), this._foldOpts());
  }

  /** What the folds of `subRegionGroups.js` read: the loaded rules, their player, the registry. */
  _foldOpts() {
    return {
      rules: getLastRawJsonData?.()?.rawJsonData ?? null,
      playerId: this._loadedPlayerId() ?? '1',
      registry: substrateRegistry,
    };
  }

  /** ⛓ AN-REGIONS-1: `boxedGroupsOf` over the loaded world → { boxed (every view boxes them), rest (= `groups` when none) }. */
  boxedGroups(regions, groups) {
    return boxedGroupsOf(groups, regions.keys(), this._foldOpts());
  }

  /**
   * Re-colour every group box from its MEMBERS' state, computed off the snapshot by the view model (never read back
   * off the member nodes' classes): `groupState` → `groupClasses`. Its label is the display key, `???` while the
   * group is an undiscovered placeholder (named when `showUndiscoveredRegionNames` says so).
   */
  updateGroupNodes(snapshot, staticData, discoveryCtx) {
    const groups = this.ui.cy.nodes().filter((n) => isRegionGroupNode(n));
    groups.forEach((node) => {
      const members = (node.data('members') ?? []).map((name) => {
        const regionData = staticData.regions.get(name);
        return {
          counts: this.calculateLocationCounts(name, regionData),
          reachable: vm.isRegionReachable(snapshot, name),
          color: vm.regionColorState(snapshot, name, discoveryCtx),
          visibility: vm.regionDiscovery(name, discoveryCtx).visibility,
        };
      });
      const state = groupState(members);
      node.removeClass(GROUP_STATE_CLASSES);
      node.addClass(groupClasses(state).join(' '));
      const key = node.data('groupKey');
      const named = state.visibility !== 'placeholder' || discoveryCtx.settings?.showUndiscoveredRegionNames;
      if (isRegionGroupNode(node, 'merged')) {
        // A merged node's label is a region's: its name, then its counts (none for a placeholder, nor under an
        // external label provider).
        const withCounts = !getNodeLabelProvider() && state.visibility !== 'placeholder';
        node.data('label', mergedGroupLabel(named ? key : '???', state.counts, { withCounts }));
      } else {
        node.data('label', named ? key : '???');
      }
      node.data('groupCounts', state.counts);
    });
  }

  /**
   * After a rebuild, draw the location nodes the current visibility mode
   * asks for. A rebuild (rules load, a moduleSettings.regionGraph.* write,
   * discovery) removes every element, so without this force-show / zoom
   * locations vanished for good: `locationsVisible` stayed true and
   * updateZoomBasedVisibility never re-drew them. It also covers force-show
   * set before the panel's first show, whose first draw ran on an empty graph.
   * Hover mode re-draws the region still under the pointer; any other mode
   * drops it. Also called when the mode itself changes through the settings.
   */
  redrawLocationNodesForMode() {
    if (!this.ui.cy) return;
    const hovered = this.ui._hoveredLocationRegion;
    if (hovered) {
      const stillThere = this.ui.cy.getElementById(hovered).length > 0;
      if (this.ui.locationVisibilityMode === 'hover' && stillThere) {
        this.showLocationNodesForRegion(hovered);
      } else {
        this.hideLocationNodesForRegion(hovered);
        this.ui._hoveredLocationRegion = null;
      }
    }
    this.ui.updateZoomBasedVisibility?.();
  }

  /**
   * After a layout settles: the regions moved, but location nodes drawn
   * before it ran stayed where they were (they are locked). Bulk-drawn ones
   * (force-show / zoom) are re-selected and re-drawn, as the nearest-to-centre
   * cap depends on the final positions; hover's one region is moved back
   * around its node.
   */
  reseatLocationNodes() {
    if (!this.ui.cy) return;
    if (this.ui.locationsVisible) {
      this.refreshLocationNodes();
      return;
    }
    const regions = new Set();
    this.ui.cy.nodes('.location-node').forEach((n) => { regions.add(n.data('anchorNode') ?? n.data('parentRegion')); });
    for (const regionId of regions) this.updateLocationNodePositions(regionId);
  }

  identifyHubNodes(threshold = 8) {
    const hubNodes = [];

    this.ui.cy.nodes().forEach(node => {
      // Skip player node and group boxes (a box has no edges of its own); a merged group node has edges, and counts
      if (node.hasClass('player') || isRegionGroupNode(node, 'box')) {
        return;
      }

      const degree = node.degree();
      if (degree >= threshold) {
        hubNodes.push({
          id: node.id(),
          degree: degree
        });
        node.addClass('hub');
      } else {
        node.removeClass('hub');
      }
    });

    // Mark edges connected to hubs
    this.ui.cy.edges().forEach(edge => {
      const sourceIsHub = edge.source().hasClass('hub');
      const targetIsHub = edge.target().hasClass('hub');
      if (sourceIsHub || targetIsHub) {
        edge.addClass('hub-edge');
      } else {
        edge.removeClass('hub-edge');
      }
    });

    logger.debug(`Identified ${hubNodes.length} hub nodes with degree >= ${threshold}`);
    return hubNodes;
  }

  autoApplyHubDetection() {
    if (!this.ui.layoutEditor) return;

    const autoApplyCheckbox = this.ui.controlPanel.querySelector('#autoApplyHubs');
    if (autoApplyCheckbox && autoApplyCheckbox.checked) {
      const thresholdInput = this.ui.controlPanel.querySelector('#hubThreshold');
      const threshold = parseInt(thresholdInput?.value || 8);
      const hubNodes = this.identifyHubNodes(threshold);
      logger.info(`Auto-applied hub detection: ${hubNodes.length} hubs found with threshold ${threshold}`);
    }
  }

  onStateUpdate(data) {
    if (!this.ui.cy) return;

    const snapshot = data.snapshot;
    if (!snapshot) return;

    // Cache for refreshLabels() fallback when no live snapshot is available
    this._lastSnapshot = snapshot;

    const staticData = stateManager.getStaticData();
    if (!staticData) return;

    // Create snapshot interface for rule evaluation
    const snapshotInterface = createSnapshotInterface(snapshot, staticData);
    if (!snapshotInterface) return;

    // Discovery mode, its settings, the "Show Undiscovered" box and the external accessibility filter
    // (e.g., APCalc hard mode), as the view model's context
    const discoveryCtx = this._discoveryCtx(staticData.regions, { withAccessibility: true });
    const isDiscoveryModeActive = discoveryCtx.active;
    const discoverySettings = discoveryCtx.settings;

    // Update node colors based on region accessibility and location status
    this.ui.cy.nodes().forEach(node => {
      const regionName = node.id();

      // Skip player node, and a group box (subRegionView = nested; re-coloured from its members below)
      if (node.hasClass('player') || isRegionGroupNode(node)) {
        return;
      }

      // Handle location nodes separately
      if (node.hasClass('location-node')) {
        const parentRegion = node.data('parentRegion');
        const locationName = node.data('locationName') || node.data('label');
        const regionData = staticData.regions.get(parentRegion);

        if (regionData && regionData.locations) {
          const location = regionData.locations.find(loc => loc.name === locationName);
          if (location) {
            const locationStatus = this.getLocationStatus(parentRegion, location);
            // The parent region's colour as the view model computes it (what its node shows: the
            // accessibility filter and discovery included), not a class read back off the parent node.
            const regionAccessClass = vm.regionColorState(snapshot, parentRegion, discoveryCtx) === 'accessible'
              ? 'region-accessible' : 'region-inaccessible';

            // Discovery: a placeholder while it or its region is undiscovered; hidden with a hidden region
            const locationDisc = vm.locationDiscovery(locationName, parentRegion, discoveryCtx);
            const isLocationDiscovered = locationDisc.discovered;
            const shouldShowAsPlaceholder = locationDisc.placeholder;

            // Update location node label - show ??? if undiscovered
            if (shouldShowAsPlaceholder) {
              node.data('label', '???');
            } else {
              node.data('label', this.ui.getLocationDisplayText(location));
            }
            node.data('isDiscovered', isLocationDiscovered);

            // Update location node classes
            node.removeClass('location-checked location-accessible location-inaccessible region-accessible region-inaccessible undiscovered discovery-hidden');
            node.addClass(`${regionAccessClass} location-${locationStatus}`);

            // Add undiscovered class if in discovery mode and not discovered
            if (shouldShowAsPlaceholder) {
              node.addClass('undiscovered');
            }

            // Hide location node if parent region is hidden
            if (locationDisc.regionHidden) {
              node.addClass('discovery-hidden');
            }
          }
        }
        return;
      }

      // Handle region nodes
      const regionData = staticData.regions.get(regionName);

      const isReachable = vm.isRegionReachable(snapshot, regionName);

      // Check discovery state for region
      const regionDisc = vm.regionDiscovery(regionName, discoveryCtx);
      const isRegionDiscovered = regionDisc.discovered;

      // Recalculate location counts for updated state
      const locationCounts = this.calculateLocationCounts(regionName, regionData);

      // Determine display text based on discovery state
      let displayText;
      if (isDiscoveryModeActive && !isRegionDiscovered) {
        // Undiscovered region - show name if setting enabled and has entrance, otherwise ???
        displayText = (discoverySettings.showUndiscoveredRegionNames && regionDisc.hasEntrance)
          ? this.ui.getRegionDisplayText(regionData)
          : '???';
      } else {
        displayText = this.ui.getRegionDisplayText(regionData);
      }

      // Add location counts if there are locations (only for discovered regions)
      // Skip counts when an external label provider is active (it controls the full label)
      let fullLabel;
      if (getNodeLabelProvider()) {
        fullLabel = displayText;
      } else if (isDiscoveryModeActive && !isRegionDiscovered) {
        fullLabel = displayText; // Just the placeholder text for undiscovered regions
      } else {
        const countLabel = `${locationCounts.checked}, ${locationCounts.accessible}, ${locationCounts.inaccessible} / ${locationCounts.total}`;
        fullLabel = locationCounts.total > 0 ? `${displayText}\n${countLabel}` : displayText;
      }
      node.data('label', fullLabel);
      node.data('locationCounts', locationCounts);
      node.data('isDiscovered', isRegionDiscovered);

      // Clear all classes (preserve undiscovered classes if in discovery mode)
      node.removeClass('accessible inaccessible completed all-accessible mixed-locations all-inaccessible undiscovered undiscovered-placeholder discovery-hidden');

      // Undiscovered regions are placeholders; hidden ones (no entrance from a discovered region, or the
      // user hides undiscovered regions) also get discovery-hidden
      if (isDiscoveryModeActive && !isRegionDiscovered) {
        node.addClass('undiscovered-placeholder');
      }
      if (regionDisc.visibility === 'hidden') {
        node.addClass('discovery-hidden');
      }

      // The reachability colour (regionColorState): none when the external accessibility filter turns
      // colours off, nor — in discovery mode — for an undiscovered region unless the user opts in via the
      // colorUndiscoveredByReachability setting (so discovery doesn't leak progression info from regions
      // the player hasn't found yet).
      const color = vm.regionColorState(snapshot, regionName, discoveryCtx);
      if (color) {
        node.addClass(color);
        if (color === 'inaccessible') {
          return; // Don't apply interior colors for inaccessible regions
        }

        // Determine and apply interior color based on location status
        const interiorColorClass = this.determineNodeInteriorColor(locationCounts, isReachable);
        if (interiorColorClass) {
          node.addClass(interiorColorClass);
        }
      }
    });

    this.updateGroupNodes(snapshot, staticData, discoveryCtx);

    // Update edge colors based on exit accessibility and directionality
    this.ui.cy.edges().forEach(edge => {
      // Skip location edges
      // Handle region-location edges - hide them if parent region is hidden
      if (edge.hasClass('region-location-edge')) {
        edge.removeClass('discovery-hidden');
        const anchor = edge.source();
        const hidden = isRegionGroupNode(anchor) ? anchor.hasClass('discovery-hidden')
          : vm.regionVisibility(anchor.id(), discoveryCtx) === 'hidden';
        if (isDiscoveryModeActive && hidden) {
          edge.addClass('discovery-hidden');
        }
        return;
      }

      // ⛓ merged: an edge that stands for exits (`mergeGroupEdges`) is coloured from EACH exit's own state.
      if (edge.data('exits')) {
        this.updateMergedEdge(edge, snapshot, staticData, snapshotInterface, discoveryCtx);
        return;
      }

      const sourceRegion = edge.source().id();
      const targetRegion = edge.target().id();
      const edgeData = edge.data();
      const isBidirectional = edgeData.isBidirectional;
      const forwardExitRule = edgeData.forwardExitRule;
      const reverseExitRule = edgeData.reverseExitRule;
      const forwardExitName = edgeData.forwardExitName;
      const reverseExitName = edgeData.reverseExitName;

      // Traversability of the pair (the view model's exitState)
      const exitStatus = vm.exitState(snapshot, staticData, {
        source: sourceRegion,
        target: targetRegion,
        forwardRule: forwardExitRule,
        reverseRule: reverseExitRule,
        bidirectional: isBidirectional,
      }, {
        snapshotInterface,
        onError: (e, direction) => logger.warn(`Error evaluating ${direction} exit rule for edge ${edge.id()}:`, e),
      });

      // Clear all classes
      edge.removeClass('accessible inaccessible bidirectional undiscovered discovery-hidden');

      // Check discovery state for exits and determine if edge should be hidden
      let shouldHideEdge = false;
      if (isDiscoveryModeActive) {
        const exitDisc = vm.exitDiscovery({ source: sourceRegion, target: targetRegion, forwardExitName, reverseExitName },
          discoveryCtx);
        shouldHideEdge = exitDisc.visibility === 'hidden';
        if (!exitDisc.discovered) {
          edge.addClass('undiscovered');
        }
      }

      // Apply external edge visibility filter (e.g., APCalc difficulty modes)
      const edgeVisibilityFilter = getEdgeVisibilityFilter();
      if (edgeVisibilityFilter && !shouldHideEdge) {
        const filterResult = edgeVisibilityFilter(sourceRegion, targetRegion);
        if (!filterResult) {
          shouldHideEdge = true;
        }
      }

      // Apply discovery-hidden class if edge should be hidden
      if (shouldHideEdge) {
        edge.addClass('discovery-hidden');
      }

      // Add bidirectional class if applicable
      if (isBidirectional) {
        edge.addClass('bidirectional');
      }

      // Determine edge state based on accessibility
      // For bidirectional edges, consider both directions
      // (bidirectional: either direction traversable; unidirectional: the forward one)
      if (exitStatus.traversable) {
        edge.addClass('accessible');
      } else {
        edge.addClass('inaccessible');
      }
    });
  }

  /**
   * ⛓ merged: one edge that stands for several exits. Each exit's state is the view model's for that one exit
   * (`exitState`, from its own member region, one way); the edge's colour is `mergedEdgeState`'s BEST STATE WINS
   * (accessible when any exit is traversable), with `mixed-exits` when they disagree. It is hidden when every exit is
   * hidden (discovery, or the external edge filter), and `undiscovered` while no exit is discovered. The per-exit
   * states are kept for the hover (`scratch('_rgExitStates')`).
   */
  updateMergedEdge(edge, snapshot, staticData, snapshotInterface, discoveryCtx) {
    const exits = edge.data('exits') ?? [];
    const filter = getEdgeVisibilityFilter();
    const states = exits.map((e) => {
      const st = vm.exitState(snapshot, staticData, {
        source: e.from, target: e.to, forwardRule: e.rule, reverseRule: null, bidirectional: false,
      }, { snapshotInterface, onError: (err) => logger.warn(`Error evaluating exit rule ${e.name}:`, err) });
      const disc = discoveryCtx.active
        ? vm.exitDiscovery({ source: e.from, target: e.to, forwardExitName: e.name, reverseExitName: '' }, discoveryCtx)
        : { discovered: true, visibility: 'shown' };
      const filtered = filter ? !filter(e.from, e.to) : false;
      return { traversable: st.traversable, discovered: disc.discovered, hidden: disc.visibility === 'hidden' || filtered };
    });
    edge.scratch('_rgExitStates', states);
    const merged = mergedEdgeState(states);
    edge.removeClass('accessible inaccessible bidirectional undiscovered discovery-hidden mixed-exits');
    if (discoveryCtx.active && states.length && states.every((s) => !s.discovered)) edge.addClass('undiscovered');
    if (states.length && states.every((s) => s.hidden)) edge.addClass('discovery-hidden');
    if (edge.data('isBidirectional')) edge.addClass('bidirectional');
    edge.addClass(merged.traversable ? 'accessible' : 'inaccessible');
    if (merged.mixed) edge.addClass('mixed-exits');
  }

  showAllLocationNodes() {
    // Don't proceed if mode says locations should stay hidden.
    if (this.ui.locationVisibilityMode === 'force-hide') return;

    const staticData = stateManager.getStaticData();
    if (!staticData?.regions) return;

    // Get settings with defaults
    const maxLocationNodes = this.ui.maxLocationNodes ?? 100;
    const keepRegionSetsComplete = this.ui.keepRegionSetsComplete ?? true;
    const onlyShowLocationsInView = this.ui.onlyShowLocationsInView ?? false;

    // Get viewport extent for distance calculation and visibility filtering
    const extent = this.ui.cy.extent();
    const centerX = (extent.x1 + extent.x2) / 2;
    const centerY = (extent.y1 + extent.y2) / 2;

    // Collect region info with distances and location counts
    const regionInfos = [];
    this.ui.cy.nodes(`.region, .${MERGED_CLASS}`).forEach(region => {
      if (!region.hasClass('player') && !region.hasClass('location-node')) {
        const regionId = region.id();
        const locationCount = this.locationEntriesOf(regionId).length;

        if (locationCount === 0) return;

        const pos = region.position();
        const distance = Math.sqrt(Math.pow(pos.x - centerX, 2) + Math.pow(pos.y - centerY, 2));

        // Calculate radius for viewport check (same formula as in createLocationNodesForRegion)
        const radius = 80 + (Math.sqrt(locationCount) * 15);

        // Check if region is within viewport (with margin for location ring)
        let isInViewport = true;
        if (onlyShowLocationsInView) {
          const margin = radius + 30; // Extra margin for location nodes
          isInViewport = (
            pos.x + margin >= extent.x1 &&
            pos.x - margin <= extent.x2 &&
            pos.y + margin >= extent.y1 &&
            pos.y - margin <= extent.y2
          );
        }

        regionInfos.push({
          regionId,
          region,
          locationCount,
          distance,
          isInViewport
        });
      }
    });

    // Sort by distance from viewport center (closest first)
    regionInfos.sort((a, b) => a.distance - b.distance);

    // Filter by viewport if enabled
    let candidateRegions = onlyShowLocationsInView
      ? regionInfos.filter(r => r.isInViewport)
      : regionInfos;

    // Apply max location limit
    const selectedRegions = this.selectRegionsWithinLimit(
      candidateRegions,
      maxLocationNodes,
      keepRegionSetsComplete
    );

    // Create location nodes only for selected regions
    const elementsToAdd = [];
    for (const regionInfo of selectedRegions) {
      const elements = this.createLocationNodesForRegion(regionInfo.regionId);
      elementsToAdd.push(...elements);
    }

    // Batch add all location nodes
    if (elementsToAdd.length > 0) {
      this.ui.cy.add(elementsToAdd);

      // Lock positions
      this.ui.cy.nodes('.location-node').lock();

      // Update z-order based on distance from viewport center
      this.updateLocationNodeZOrder();
    }

    const totalLocationCount = selectedRegions.reduce((sum, r) => sum + r.locationCount, 0);
    logger.debug(`Location nodes displayed: ${totalLocationCount} locations from ${selectedRegions.length} regions`);
  }

  /**
   * Select regions to display based on max limit and keepRegionSetsComplete setting
   */
  selectRegionsWithinLimit(candidateRegions, maxLocationNodes, keepRegionSetsComplete) {
    // If no limit (0 = unlimited), return all
    if (maxLocationNodes === 0) {
      return candidateRegions;
    }

    const selectedRegions = [];
    let totalLocations = 0;

    for (const regionInfo of candidateRegions) {
      const wouldExceedLimit = totalLocations + regionInfo.locationCount > maxLocationNodes;

      if (wouldExceedLimit) {
        if (keepRegionSetsComplete) {
          // Always include at least one region, even if it exceeds the limit
          // After that, include regions that would exceed to keep sets complete
          selectedRegions.push(regionInfo);
          totalLocations += regionInfo.locationCount;
          // Stop adding more regions after exceeding
          break;
        } else {
          // Strict limit: stop here (but ensure at least one region if none added yet)
          if (totalLocations === 0) {
            selectedRegions.push(regionInfo);
          }
          break;
        }
      } else {
        selectedRegions.push(regionInfo);
        totalLocations += regionInfo.locationCount;
      }
    }

    return selectedRegions;
  }

  /**
   * Refresh location nodes with current settings (called when settings change)
   */
  refreshLocationNodes() {
    if (!this.ui.cy || !this.ui.locationsVisible) return;

    // Remove existing location nodes
    this.hideAllLocationNodes();

    // Recreate with new settings
    this.showAllLocationNodes();
    this.ui.locationsVisible = true;
  }

  /**
   * The locations a node draws around it, as `[{ region, location }]`: a region node's own; a merged group node's
   * (subRegionView = merged) are its members' in member order, each keeping its own region.
   */
  locationEntriesOf(nodeId) {
    const staticData = stateManager.getStaticData();
    const node = this.ui.cy?.getElementById(nodeId);
    const regionIds = node && isRegionGroupNode(node, 'merged') ? (node.data('members') ?? []) : [nodeId];
    const out = [];
    for (const r of regionIds) {
      for (const location of staticData?.regions?.get(r)?.locations ?? []) out.push({ region: r, location });
    }
    return out;
  }

  createLocationNodesForRegion(regionId) {
    const region = this.ui.cy.getElementById(regionId);
    const staticData = stateManager.getStaticData();
    // ⛓ merged: a group node draws its members' locations around it (`createGroupLocationNodes`).
    if (region && region.length > 0 && isRegionGroupNode(region, 'merged')) return this.createGroupLocationNodes(region);
    // Use Map methods
    const regionData = staticData?.regions?.get(regionId);

    if (!regionData) return [];

    const locations = regionData.locations || [];

    if (locations.length === 0) return [];

    const elements = [];
    const pos = region.position();
    const radius = 80 + (Math.sqrt(locations.length) * 15);

    // The region's colour as its node shows it (regionColorState: the accessibility filter and discovery
    // included), computed from the snapshot rather than read back off the region node's classes
    const discoveryCtx = this._discoveryCtx(staticData.regions, { withAccessibility: true });
    const regionAccessClass = vm.regionColorState(stateManager.getLatestStateSnapshot(), regionId, discoveryCtx) === 'accessible'
      ? 'region-accessible' : 'region-inaccessible';

    locations.forEach((location, i) => {
      const angle = (2 * Math.PI * i) / locations.length - Math.PI/2;
      const locationStatus = this.getLocationStatus(regionId, location);

      // Discovery: a placeholder while it or its region is undiscovered (skipped entirely while the
      // "Show Undiscovered" box is off); hidden with a hidden region
      const locationDisc = vm.locationDiscovery(location.name, regionId, discoveryCtx);
      const isLocationDiscovered = locationDisc.discovered;
      const shouldShowAsPlaceholder = locationDisc.placeholder;
      if (shouldShowAsPlaceholder && !discoveryCtx.showUndiscovered) {
        return; // Skip this location entirely
      }

      // Get display text for location - show ??? if undiscovered
      let displayText;
      if (shouldShowAsPlaceholder) {
        displayText = '???';
      } else {
        displayText = this.ui.getLocationDisplayText(location);
      }

      // Build classes for the node
      let nodeClasses = `location-node ${regionAccessClass} location-${locationStatus}`;
      if (shouldShowAsPlaceholder) {
        nodeClasses += ' undiscovered';
      }

      // Hide location node (and its edge) if parent region is hidden
      if (locationDisc.regionHidden) {
        nodeClasses += ' discovery-hidden';
      }
      let edgeClasses = 'region-location-edge';
      if (locationDisc.regionHidden) {
        edgeClasses += ' discovery-hidden';
      }

      elements.push({
        group: 'nodes',
        data: {
          id: `loc_${regionId}_${location.name}`,
          label: displayText,
          locationName: location.name,
          parentRegion: regionId,
          isLocation: true,
          isDiscovered: isLocationDiscovered,
          locked: true
        },
        position: {
          x: pos.x + radius * Math.cos(angle),
          y: pos.y + radius * Math.sin(angle)
        },
        classes: nodeClasses
      });

      elements.push({
        group: 'edges',
        data: {
          id: `edge_${regionId}_${location.name}`,
          source: regionId,
          target: `loc_${regionId}_${location.name}`
        },
        classes: edgeClasses
      });
    });

    return elements;
  }

  /**
   * ⛓ merged: the location nodes of a group node, in a ring around it. Each keeps its OWN region (`parentRegion`, so
   * a click on it runs on that member, and its colour is that member's) and names the node it hangs on
   * (`anchorNode`); its edge runs from the group node. Ids are the member's (`loc_<member>_<name>`), so a location
   * node is the same node whichever view draws it.
   */
  createGroupLocationNodes(groupNode) {
    const entries = this.locationEntriesOf(groupNode.id());
    if (entries.length === 0) return [];
    const staticData = stateManager.getStaticData();
    const snapshot = stateManager.getLatestStateSnapshot();
    const discoveryCtx = this._discoveryCtx(staticData.regions, { withAccessibility: true });
    const anchor = groupNode.id();
    const pos = groupNode.position();
    const radius = 80 + (Math.sqrt(entries.length) * 15);
    const elements = [];
    entries.forEach(({ region: regionId, location }, i) => {
      const angle = (2 * Math.PI * i) / entries.length - Math.PI / 2;
      const locationStatus = this.getLocationStatus(regionId, location);
      const regionAccessClass = vm.regionColorState(snapshot, regionId, discoveryCtx) === 'accessible'
        ? 'region-accessible' : 'region-inaccessible';
      const locationDisc = vm.locationDiscovery(location.name, regionId, discoveryCtx);
      if (locationDisc.placeholder && !discoveryCtx.showUndiscovered) return;
      let nodeClasses = `location-node ${regionAccessClass} location-${locationStatus}`;
      if (locationDisc.placeholder) nodeClasses += ' undiscovered';
      if (locationDisc.regionHidden) nodeClasses += ' discovery-hidden';
      const id = `loc_${regionId}_${location.name}`;
      elements.push({
        group: 'nodes',
        data: {
          id, label: locationDisc.placeholder ? '???' : this.ui.getLocationDisplayText(location),
          locationName: location.name, parentRegion: regionId, anchorNode: anchor, isLocation: true,
          isDiscovered: locationDisc.discovered, locked: true,
        },
        position: { x: pos.x + radius * Math.cos(angle), y: pos.y + radius * Math.sin(angle) },
        classes: nodeClasses,
      });
      elements.push({
        group: 'edges',
        data: { id: `edge_${regionId}_${location.name}`, source: anchor, target: id },
        classes: `region-location-edge${locationDisc.regionHidden ? ' discovery-hidden' : ''}`,
      });
    });
    return elements;
  }

  hideAllLocationNodes() {
    this.ui.cy.remove('.location-node');
    this.ui.cy.remove('.region-location-edge');
  }

  /**
   * Show this single region's location nodes. Used by hover mode —
   * createLocationNodesForRegion already returns the {nodes, edges}
   * payload; we just lock the nodes after add so they stay positioned
   * around their region the way showAllLocationNodes does.
   */
  showLocationNodesForRegion(regionId) {
    if (!this.ui.cy) return;
    const elements = this.createLocationNodesForRegion(regionId);
    if (elements.length === 0) return;
    this.ui.cy.add(elements);
    this.ui.cy.nodes(`[parentRegion="${regionId}"], [anchorNode="${regionId}"]`).lock();
  }

  /** Remove just one region's location nodes + their edges. */
  hideLocationNodesForRegion(regionId) {
    if (!this.ui.cy) return;
    this.ui.cy.remove(`node[parentRegion="${regionId}"], node[anchorNode="${regionId}"]`);
    this.ui.cy.remove(`edge[source="${regionId}"].region-location-edge`);
  }

  getLocationStatus(regionId, location) {
    // Returns 'checked', 'accessible', or 'inaccessible'
    return vm.locationState(stateManager.getLatestStateSnapshot(), stateManager.getStaticData(), location, {
      regionName: regionId,
      onError: (e) => logger.warn(`Error evaluating location rule for ${location.name}:`, e),
    });
  }

  updateLocationNodePositions(regionId) {
    // Update location node positions when a region is moved
    const region = this.ui.cy.getElementById(regionId);
    if (!region || region.length === 0) return;

    const pos = region.position();
    // A region's own locations; a merged group node's are its members' (`locationEntriesOf`).
    const entries = this.locationEntriesOf(regionId);
    if (entries.length === 0) return;

    const radius = 80 + (Math.sqrt(entries.length) * 15);

    entries.forEach(({ region: ownRegion, location }, i) => {
      const angle = (2 * Math.PI * i) / entries.length - Math.PI/2;
      const locationNode = this.ui.cy.getElementById(`loc_${ownRegion}_${location.name}`);

      if (locationNode && locationNode.length > 0) {
        // Unlock, update position, and re-lock
        locationNode.unlock();
        locationNode.position({
          x: pos.x + radius * Math.cos(angle),
          y: pos.y + radius * Math.sin(angle)
        });
        locationNode.lock();
      }
    });
  }

  updateLocationNodeZOrder() {
    // Update z-index of location nodes based on distance from viewport center
    if (!this.ui.cy || !this.ui.locationsVisible) return;

    const extent = this.ui.cy.extent();
    const centerX = (extent.x1 + extent.x2) / 2;
    const centerY = (extent.y1 + extent.y2) / 2;

    // Calculate distance for each region and sort
    const regionDistances = [];
    this.ui.cy.nodes(`.region, .${MERGED_CLASS}`).forEach(region => {
      if (!region.hasClass('player') && !region.hasClass('location-node')) {
        const pos = region.position();
        const distance = Math.sqrt(Math.pow(pos.x - centerX, 2) + Math.pow(pos.y - centerY, 2));
        regionDistances.push({
          regionId: region.id(),
          distance: distance
        });
      }
    });

    // Sort by distance (closest first)
    regionDistances.sort((a, b) => a.distance - b.distance);

    // Update z-index for location nodes and edges
    // Base z-index starts at 100 for furthest, increases for closer regions
    const maxZIndex = 1000;
    const minZIndex = 100;
    const zIndexRange = maxZIndex - minZIndex;

    regionDistances.forEach((item, index) => {
      const zIndex = maxZIndex - Math.floor((index / regionDistances.length) * zIndexRange);

      // Update all location nodes for this region
      this.ui.cy.nodes(`[parentRegion="${item.regionId}"], [anchorNode="${item.regionId}"]`).forEach(locationNode => {
        locationNode.style('z-index', zIndex);
      });

      // Update edges from this region to its locations
      this.ui.cy.edges(`[source="${item.regionId}"].region-location-edge`).forEach(edge => {
        edge.style('z-index', zIndex - 1); // Edges slightly below their nodes
      });
    });
  }

  /** Re-run label generation for all nodes (called when a label provider changes). */
  refreshLabels() {
    const snapshot = stateManager.getLatestStateSnapshot() || this._lastSnapshot;
    if (snapshot) {
      this.onStateUpdate({ snapshot });
    }
  }
}