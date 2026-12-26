/**
 * mazeRoom — the maze substrate
 * (docs/json/developer/procgen/maze.md).
 *
 * Engine lives in mazeRoomEngine.js (headless, no DOM). The UI panel
 * lives in mazeRoomUI.js. This file wires the panel into the module
 * registry and re-exports the engine surface so other modules and
 * headless tests can import a single entry point.
 */

import { MazeRoomUI } from './mazeRoomUI.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { substrateRegistryEntry } from './mazeRoomLibrary.js';
import { mazeObstacleMemory } from './mazeObstacleMemory.js';
import { onMenuRestarted } from './mazeMenuRestart.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { RESTARTED_EVENT } from '../menuPanel/menuPanelEngine.js';
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';
import { PLAYBACK_WALK_FAILED_EVENT } from '../procgenCore/playbackEvents.js';

export * from './mazeRoomEngine.js';
export { substrateRegistryEntry } from './mazeRoomLibrary.js';

export const moduleInfo = {
    name: 'mazeRoom',
    title: 'Maze Room',
    componentType: 'mazeRoomPanel',
    docs: 'docs/json/user/modules/mazeRoom.md',
    icon: '🧩',
    column: 3,
    category: 'Procgen Substrate Panels',
    description: 'Shows a region\'s maze room and plays it with arrow keys or WASD.',
    requires: [],
    storage: [
        { key: 'mazeRoom_view', kind: STORAGE_KINDS.state, label: 'Maze Room view' },
    ],
};

let panelInstance = null;
let eventBus = null;
let dispatcher = null;
let unsubLoadRegion = null;
let unsubMemory = null;
let unsubRestart = null;

// OBSTACLE MEMORY: where its list follows the loaded rules. The last two are the moments the obstacle EVENTS are applied
// again (the names are the client's and the Flash panel's; `flashPanel/seedlingRegionGlue.js` listens to the same).
const MEMORY_RULES_EVENT = 'stateManager:rawJsonDataLoaded';
const MEMORY_RESTORE_EVENTS = Object.freeze(['client:connectedStateApplied', 'flashSeedling:rulesReloadedInPlace']);

// Buffer for a maze:loadRegion event that arrived before the panel
// was mounted. MazeRoomUI's constructor drains it on mount via
// consumePendingLoadRegion(). See docs/json/developer/procgen/maze.md
// §"Panel and runtime".
let pendingLoadRegion = null;

function handleLoadRegion(payload) {
    // Self-activate. No-op when the panel is already the active item
    // in its stack; otherwise ui:activatePanel brings its tab into focus.
    // `ensure: false` (S1): a region load never reopens a tab the user
    // closed — this is a background raise, not a request for the panel.
    //
    // Skip activation when the loops panel has "Keep this panel focused"
    // on AND the queue is currently driving (loops.isFocusLocked()).
    // The substrate still picks up the loadRegion payload for rendering;
    // only the tab-switch is suppressed.
    const focusLocked = centralRegistry.getPublicFunction?.('loops', 'isFocusLocked')?.();
    if (!focusLocked && eventBus?.publish) {
        eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel', ensure: false });
    }
    if (panelInstance && typeof panelInstance.applyLoadedRegion === 'function') {
        panelInstance.applyLoadedRegion(payload);
    } else {
        // Panel will pick this up in its constructor on mount.
        pendingLoadRegion = payload;
    }
}

export function consumePendingLoadRegion() {
    const p = pendingLoadRegion;
    pendingLoadRegion = null;
    return p;
}

// Test-only — reset module-scope state between cases.
export function _testOnly_resetModuleState() {
    panelInstance = null;
    eventBus = null;
    dispatcher = null;
    pendingLoadRegion = null;
    if (unsubLoadRegion) { unsubLoadRegion(); unsubLoadRegion = null; }
}

export function register(registrationApi) {
    // No-op under headless test environments; the stylesheet only
    // matters when the panel is actually rendered.
    if (typeof document !== 'undefined') {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'modules/mazeRoom/mazeRoom.css';
        document.head.appendChild(link);
    }

    registrationApi.registerPanelComponent('mazeRoomPanel', MazeRoomUI);

    // Self-activation on maze:loadRegion publishes ui:activatePanel.
    registrationApi.registerEventBusPublisher('ui:activatePanel');
    // ⛓ CONTENT SETS S2 — standing on a region's thing (not an AP check) reads it (`mazeRoomUI._readThingAt`).
    registrationApi.registerEventBusPublisher('content:thingExamined');

    // Phase 3 visualizer publishes per-step playback snapshots so
    // opt-in subscribers (this panel itself, future bot consumers)
    // can mirror the simulated state without affecting stateManager.
    registrationApi.registerEventBusPublisher('playback:snapshotUpdated');

    // Phase 6: substrate-handled completion. The loops module
    // registers loops:substrateActionCompleted as the canonical owner,
    // but the maze panel is the actual publisher (it walks the
    // autopath and signals back to the loops queue when done). Co-
    // register so the eventBus recognizes mazeRoom as a publisher too.
    registrationApi.registerEventBusPublisher('loops:substrateActionCompleted');
    // What becomes of the recording under way changed: the visit was cut, or started over.
    registrationApi.registerEventBusPublisher('loops:canRecordChanged');

    // X1: announces a consumed consumable / mana tile. These tiles fire
    // no AP-level event (not locations, no region change), so this is
    // the only signal a collect-detouring playback bot can wake on.
    registrationApi.registerEventBusPublisher('maze:consumableCollected');

    // The Playback Bot's walkTo got stuck in this room ("no path … under
    // current inventory", a refused step): the bot's named error status.
    registrationApi.registerEventBusPublisher(PLAYBACK_WALK_FAILED_EVENT);

    // X1: the panel clears collected consumable / mana tiles on every
    // loop reset so they respawn (X1-R1). Declared here rather than
    // relying on the incidental fromReset regionMove, which can skip
    // entirely when no start region resolves.
    if (typeof registrationApi.registerEventBusSubscriberIntent === 'function') {
        registrationApi.registerEventBusSubscriberIntent('mazeRoom', 'gameState:loopReset');
        registrationApi.registerEventBusSubscriberIntent('mazeRoom', 'loopState:loopReset');
        registrationApi.registerEventBusSubscriberIntent('mazeRoom', 'connection:close');
        registrationApi.registerEventBusSubscriberIntent('mazeRoom', 'stateManager:locationCheckRejected');
        registrationApi.registerEventBusSubscriberIntent('mazeRoom', 'gameState:regionChanged');
        for (const name of [MEMORY_RULES_EVENT, ...MEMORY_RESTORE_EVENTS, RESTARTED_EVENT]) {
            registrationApi.registerEventBusSubscriberIntent('mazeRoom', name);
        }
    }

    // OBSTACLE MEMORY: its own entry in the JSON panel's list (⚖ the maintainer 2026-12-16).
    if (typeof registrationApi.registerJsonDataHandler === 'function') {
        registrationApi.registerJsonDataHandler('mazeObstacleMemory', {
            displayName: 'Maze: Opened Rocks and Chests',
            defaultChecked: false,
            requiresReload: false,
            getSaveDataFunction: () => mazeObstacleMemory.save(),
            applyLoadedDataFunction: (data) => { mazeObstacleMemory.load(data); },
        });
    }

    // The maze panel is the original source of these AP-level events
    // when the player triggers them by walking around in playback
    // mode. Both go on the dispatcher (chain-of-authority) so other
    // modules (gameState, discovery, MetaGame, stateManager) can see
    // and act on them in the standard order.
    if (typeof registrationApi.registerDispatcherSender === 'function') {
        registrationApi.registerDispatcherSender('user:locationCheck', 'bottom', 'first');
        // system:locationCheck — visualizer pickups (keyboard play
        // and bot play) publish here. Distinct from user: so the
        // playback bot's Phase 2 click-intercept can swallow only
        // real user clicks. Terminal handlers subscribe to both.
        registrationApi.registerDispatcherSender('system:locationCheck', 'bottom', 'first');
        registrationApi.registerDispatcherSender('user:regionMove', 'bottom', 'first');
    }

    // ⛓ nes-maze-rom S5 (⚖ the maintainer c62a4131, 2026-12-13, "View of maze, in S5"): the panel's view.
    // Read at each region load (mazeRoomUI's syncView), so a switch takes effect at the next load, no restart.
    if (typeof registrationApi.registerSettingsSchema === 'function') {
        registrationApi.registerSettingsSchema({
            type: 'object',
            properties: {
                view: {
                    type: 'string',
                    default: 'js',
                    enum: ['js', 'nes'],
                    label: 'View',
                    description: "'js' (default) plays the maze in the panel's own canvas | 'nes' plays the loaded "
                        + 'world as an NES ROM built in the browser (an emulator in place of the canvas, with Build '
                        + 'ROM and a .nes download). A world the ROM cannot hold falls back to the JS view with a '
                        + 'notice naming the room and the feature. Takes effect at the next region load.',
                },
            },
        });
    }

    // Make the maze discoverable by the substrate registry.
    if (!substrateRegistry.has(substrateRegistryEntry.id)) {
        substrateRegistry.register(substrateRegistryEntry);
    }
}

export async function initialize(moduleId, priorityIndex, initializationApi) {
    eventBus = initializationApi.getEventBus();
    dispatcher = initializationApi.getDispatcher();

    MazeRoomUI.setModuleApis({ eventBus, dispatcher });

    // The procgen player (step 8) is the eventual publisher of
    // maze:loadRegion. Step 5 ships only the receiver side — the
    // event can also be published manually (or by tests) to drive
    // the maze panel directly.
    if (eventBus?.subscribe) {
        unsubLoadRegion = eventBus.subscribe(
            substrateRegistryEntry.loadRegionEvent,
            handleLoadRegion,
        );
        // Here and not in the panel: a closed panel must not miss a rules load.
        const offs = [
            eventBus.subscribe(MEMORY_RULES_EVENT, (payload) => mazeObstacleMemory.noteRules(payload)),
            ...MEMORY_RESTORE_EVENTS.map((name) => eventBus.subscribe(name, () => mazeObstacleMemory.restore())),
        ];
        unsubMemory = () => { for (const off of offs) off?.(); };
        // Here too: a Restart from a room of another kind, before any maze panel was opened.
        let payload = null;
        const procgen = Object.fromEntries(['getResolvedStartRegion', 'getRegionInfo', 'getWarehouse', 'retakeStartHop']
            .map((name) => [name, (...args) => centralRegistry.getPublicFunction?.('procgenPlayer', name)?.(...args)]));
        const restartOffs = [
            eventBus.subscribe(MEMORY_RULES_EVENT, (loaded) => { payload = loaded; }),
            eventBus.subscribe(RESTARTED_EVENT, (data) => { onMenuRestarted(data, { payload, procgen, panel: panelInstance }); }),
        ];
        unsubRestart = () => { for (const off of restartOffs) off?.(); };
    }

    // Browser-console debug accessor, mirroring window.loops. Lets
    // dev / smoke tests poke the panel without going through the
    // module's exports: `mazeRoom.panel`, `mazeRoom.world`, etc.
    if (typeof window !== 'undefined') {
        window.mazeRoom = {
            get panel() { return panelInstance; },
            get world() { return panelInstance?.world; },
            get state() { return panelInstance?.state; },
            get queue() { return panelInstance?._mazeQueue; },
            rerender() { panelInstance?.render(); },
        };
    }

    return () => {
        if (unsubLoadRegion) { unsubLoadRegion(); unsubLoadRegion = null; }
        if (unsubMemory) { unsubMemory(); unsubMemory = null; }
        if (unsubRestart) { unsubRestart(); unsubRestart = null; }
        panelInstance = null;
        eventBus = null;
        dispatcher = null;
        pendingLoadRegion = null;
        if (typeof window !== 'undefined') delete window.mazeRoom;
    };
}

export function setPanelInstance(instance) {
    panelInstance = instance;
}

export function getPanelInstance() {
    return panelInstance;
}

export function getModuleApis() {
    return { eventBus, dispatcher };
}
