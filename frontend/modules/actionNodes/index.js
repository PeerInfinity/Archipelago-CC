/**
 * actionNodes — the module of the ActionNodes substrate (`action_nodes`, docs/json/developer/procgen/action-nodes.md).
 *
 * Registers the registry entry (`actionNodesLibrary.js`), the substrate's panel (`actionNodesPanel.js`), and wires the
 * runtime (`actionNodesRuntime.js`) to the app:
 *   - `stateManager:rawJsonDataLoaded` → load the world's `action_nodes[p]` block (or forget the last one);
 *   - `stateManager:snapshotUpdated` → boosts (A4) and the checks already made;
 *   - `gameState:loopReset` and `loopState:loopReset` (the two reset flows) → a new loop;
 *   - `loop:actionCompleted` (Loops ran an `act`) → perform the node;
 *   - `crossSubstrate:itemGranted` to `action_nodes` → a resource lands in the ledger;
 *   - (AN-TIME-2) a node's knowledge event location is collected when the node is performed (a forced local check:
 *     `event_kind: 'substrate_state'` keeps the state manager from collecting it on reach), and the per-world
 *     "completed before" history is saved in localStorage (`historyStore.js`, the declared prefixes below);
 *   - (AN-3b) the click action `actionNodes.act` (perform once), shown by the "On click" strips while an ActionNodes
 *     world is loaded, and the card's "perform all remaining" button (`nodeClickAction.js`).
 *   - (AN-MYST-2) the mystery page glue (`mysteryPageGlue.js`): the Playback Bot's loop plan asks the mystery module's
 *     `solveQuestion` for the goal question once its papers are held (absent module: a named failure, no crash).
 */

import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';
import { stateManagerProxySingleton } from '../stateManager/index.js';
import { createHistoryStore } from './historyStore.js';
import { ACTION_COMPLETED_EVENT } from '../shared/procgen/loopCustomActions.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import {
    chargeMana, gainMana, xpAdjustedCost, xpPriceLevel, fireLoopResetTeleport, getResourceLedger, ITEM_GRANTED_EVENT,
} from '../resourceChannels/resourceChannelsLibrary.js';
import { getMysteryPageGlue, setMysteryPageGlue, substrateRegistryEntry } from './actionNodesLibrary.js';
import { createMysteryPageGlue } from './mysteryPageGlue.js';
import { getActionNodesRuntime, ACTION_NODES_STATE_EVENT } from './actionNodesRuntime.js';
import { ACTION_GRAPH_REFUSALS } from './actionGraph.js';
import { getPanelOpener } from '../../app/core/panelOpener.js';
import { ACTION_NODES_SETTINGS_SCHEMA } from './panelSettings.js';
import { wireNodeCardOverlay } from './nodeCardOverlay.js';
import { performNode, syncClickAction, lastPerformResult } from './nodeClickAction.js';
import { showOldWorldDialog } from './routeDialog.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { getDiscoverySettings } from '../discovery/index.js';
import { setNameGate } from '../discovery/nameGate.js';
import {
    ActionNodesPanel, ACTION_NODES_PANEL_COMPONENT_TYPE, setActionNodesPanelDeps,
} from './actionNodesPanel.js';

export const moduleInfo = {
    name: 'actionNodes',
    title: 'Action Nodes',
    componentType: ACTION_NODES_PANEL_COMPONENT_TYPE,
    icon: '🎯',
    column: 2,
    category: 'Loop Mode Modules',
    docs: 'docs/json/user/modules/actionNodes.md',
    description: 'The ActionNodes substrate: one region is one action. Shows the actions of the region you are in, and performs or queues them.',
    requires: ['gameState', 'resourceChannels'],
    storage: [
        { prefix: 'actionNodesHistory_v2_', kind: STORAGE_KINDS.state, label: 'Action Nodes history ("completed before", what led to each completion and, for a typed mystery case, every loop\'s visits), one per world (graph, seed, slot)' },
        // AN-TIME-2's family: read when no v2 entry exists, never written or deleted (historyStore.js).
        { prefix: 'actionNodesHistory_v1_', kind: STORAGE_KINDS.state, label: 'Action Nodes "completed before" history, legacy v1 (read-only), one per world (graph, seed, slot)' },
    ],
};

const MODULE = moduleInfo.name;

export function register(registrationApi) {
    if (!substrateRegistry.has(substrateRegistryEntry.id)) substrateRegistry.register(substrateRegistryEntry);
    registrationApi.registerPanelComponent?.(ACTION_NODES_PANEL_COMPONENT_TYPE, ActionNodesPanel);
    registrationApi.registerSettingsSchema?.(ACTION_NODES_SETTINGS_SCHEMA);
    registrationApi.registerEventBusPublisher?.(ACTION_NODES_STATE_EVENT);
    // The runtime's dispatches: a check (once) and the step `Menu → start`. A node's first clear REVEALS
    // its exits through discovery's public `revealExits` (AN-1b), not a `loop:exploreCompleted` (whose receiver also
    // runs explore's random pick).
    registrationApi.registerDispatcherSender?.('user:locationCheck', 'bottom', 'first');
    registrationApi.registerDispatcherSender?.('user:regionMove', 'bottom', 'first');
    // Tests and the console read the runtime's state.
    registrationApi.registerPublicFunction?.(MODULE, 'getRuntimeSnapshot', () => getActionNodesRuntime().snapshot());
    registrationApi.registerPublicFunction?.(MODULE, 'getRuntime', () => getActionNodesRuntime());
    registrationApi.registerPublicFunction?.(MODULE, 'getLastPerformResult', () => lastPerformResult());
    // AN-MYST-2: what the Playback Bot's glue has asked the mystery page, and each named failure (rows, the walk).
    registrationApi.registerPublicFunction?.(MODULE, 'getPageSolveStatus', () => getMysteryPageGlue()?.status() ?? { failed: [], asking: [] });
}

export function initialize(_moduleId, _priorityIndex, initializationApi) {
    const eventBus = initializationApi.getEventBus();
    const dispatcher = initializationApi.getDispatcher?.() ?? null;
    const logger = initializationApi.getLogger?.() ?? null;
    setMysteryPageGlue(createMysteryPageGlue({
        getSolve: () => initializationApi.getModuleFunction?.('mysteryArchipelago', 'solveQuestion') ?? null,
        stopSolving: () => initializationApi.getModuleFunction?.('mysteryArchipelago', 'stopSolving')?.(),
        isSolving: () => initializationApi.getModuleFunction?.('mysteryArchipelago', 'isSolving')?.() === true,
        log: (level, msg) => logger?.[level]?.(MODULE, msg),
    }));
    const gs = () => {
        try { return getGameStateSingleton(); } catch { return null; }
    };
    const runtime = getActionNodesRuntime();
    runtime.setEnv({
        publish: (event, data) => eventBus?.publish?.(event, data),
        dispatch: (event, data, opts) => dispatcher?.publish?.(event, data, opts),
        gameState: gs,
        ledger: getResourceLedger,
        chargeMana,
        gainMana,
        xpAdjustedCost,
        xpPriceLevel,
        // AN-TIME-2: a knowledge flag's event, collected on the action (never on reach), as a local event check.
        collectEvent: (locationName) => stateManagerProxySingleton.checkLocation(locationName, true, true),
        historyStore: createHistoryStore(),
        revealExits: (regionName, exitNames) => initializationApi.getModuleFunction?.('discovery', 'revealExits')?.(regionName, exitNames),
        // AN-REVEAL-1: a mystery keeps names back (mysteryNames.js) through discovery's name gate.
        refreshReveals: () => initializationApi.getModuleFunction?.('discovery', 'refreshReveals')?.(),
        discoveryOn: () => getDiscoverySettings()?.enableDiscoveryMode === true,
        setNameGate: (gate) => {
            setNameGate(gate);
            if (gate) initializationApi.getModuleFunction?.('discovery', 'startAfresh')?.();
        },
        queueAct: (nodeId, { from, write, block } = {}) => performNode(performDeps, nodeId, { times: 1, panelId: 'list', from, write, block }),
        fireReset: () => fireLoopResetTeleport({
            sourceRegion: gs()?.getCurrentRegion?.() ?? null,
            dispatcher,
            dispatchOpts: { initialTarget: 'bottom' },
        }),
        log: (level, msg) => (logger?.[level] ? logger[level](msg) : console[level === 'warn' ? 'warn' : 'log'](msg)),
    });
    if (!eventBus?.subscribe) return;
    // The node card on the Region Graph (AN-3a): registered while an ActionNodes world is loaded, removed on unload.
    const loopState = () => initializationApi.getModuleFunction?.('loops', 'getLoopState')?.() ?? null;
    const isDiscovered = (id) => (getDiscoverySettings()?.enableDiscoveryMode === true
        ? !!discoveryStateSingleton.isRegionDiscovered(id) : true);
    // AN-3b: what the click and the card's "perform all remaining" button run (`nodeClickAction.performNode`).
    const performDeps = {
        runtime,
        gameState: gs,
        loopState,
        isDiscovered,
        dispatcher,
        onResult: (r) => {
            if (!r.ok && r.text && r.code !== 'unknown-node') console.info(`[actionNodes] ${r.text}`);
        },
    };
    const viewDeps = {
        loopState,
        loopMode: () => gs()?.isLoopModeActive === true,
        discovery: () => ({
            enabled: getDiscoverySettings()?.enableDiscoveryMode === true,
            isRegionDiscovered: (id) => discoveryStateSingleton.isRegionDiscovered(id),
        }),
    };
    setActionNodesPanelDeps({
        ...performDeps,
        viewDeps,
        // AN-PANEL-1: open (or show) the Region Graph, then bring these regions into view there.
        viewInGraph: async (regionNames) => {
            try {
                await getPanelOpener()?.ensurePanel?.('regionGraphPanel');
                initializationApi.getModuleFunction?.('regionGraph', 'viewRegions')?.(regionNames);
            } catch (e) {
                console.warn('[actionNodes] the Region Graph could not be opened', e);
            }
        },
    });
    const cards = wireNodeCardOverlay({
        getModuleFunction: (m, f) => initializationApi.getModuleFunction?.(m, f),
        eventBus,
        viewDeps,
        performDeps,
    });
    syncClickAction(performDeps);
    eventBus.subscribe('stateManager:rawJsonDataLoaded', (data) => {
        const rules = data?.rawJsonData;
        const playerId = data?.selectedPlayerInfo?.playerId ?? '1';
        let tooOld = false;
        try {
            runtime.loadWorld(rules, playerId);
        } catch (e) {
            console.warn('[actionNodes] the world could not be loaded', e);
            tooOld = e.code === ACTION_GRAPH_REFUSALS.REGIONS_MISSING;
            runtime.unload({ tooOld });
        }
        showOldWorldDialog(tooOld);
        cards.sync();
        // AN-3b: the click action `actionNodes.act` shows only while an ActionNodes world is loaded.
        syncClickAction(performDeps);
    });
    eventBus.subscribe('stateManager:snapshotUpdated', (data) => runtime.onSnapshot(data?.snapshot));
    eventBus.subscribe('gameState:loopReset', () => runtime.onLoopReset('gameState:loopReset'));
    // Loops' own event follows every new loop too; only the one for new rules (`paused`) stands alone.
    eventBus.subscribe('loopState:loopReset', (data) => {
        if (data?.paused === true) runtime.onLoopReset('loopState:loopReset');
    });
    eventBus.subscribe(ACTION_COMPLETED_EVENT, (data) => runtime.onActionCompleted(data));
    eventBus.subscribe(ITEM_GRANTED_EVENT, (data) => runtime.onItemGranted(data));
}
