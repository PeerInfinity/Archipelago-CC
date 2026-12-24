// client/index.js - TEMPORARILY SIMPLIFIED FOR DEBUGGING

import MainContentUI from './ui/mainContentUI.js';
import storage from './core/storage.js';
// The `connection` singleton is the archipelago.js-backed transport adapter
// (see CC/docs/plans/client-archipelago-js-migration.md). The hand-rolled
// connection.js was removed in Phase 5 of the migration. Also exposes
// window.__apSpike for manual browser-console testing.
import connection, { ClientNotReadyError } from './core/apClient.js';
import messageHandler, {
  handleUserLocationCheckForClient,
  handleUserItemCheckForClient,
} from './core/messageHandler.js';
import LocationManager from './core/locationManager.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import eventBus, { subscribeWithReplay } from '../../app/core/eventBus.js';
import { getPanelOpener, whenPanelsCanOpen } from '../../app/core/panelOpener.js';
import { showPasswordBox } from './ui/showPasswordBox.js';
import { connectedSlot } from './core/connectedSlot.js';
import { setConnectedSlotSource } from '../commonUI/otherWorldWarning.js';
import { FinishedGameGuard } from './core/finishedGameGuard.js';
import { TEXT as FINISHED_GAME_TEXT, openFinishedGameWindow } from './ui/finishedGameWindow.js';
import { getLastRawJsonData } from '../stateManager/index.js';
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('clientModule', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[clientModule] ${message}`, ...data);
  }
}

// import timerState from './core/timerState.js'; // Removed
// import {
//   initializeTimerState,
//   attachLoopModeListeners,
// } from './core/timerState.js'; // Commented out
// import ProgressUI from './ui/progressUI.js'; // REMOVED Import

// --- Module Info --- //
export const moduleInfo = {
  name: 'client',
  title: 'Console',
  componentType: 'clientPanel',
  icon: '💻',
  column: 2, // Middle column,
  category: 'Core Service Modules',
  description: 'Connect to an Archipelago server by address, follow its message log, and type local or ! server commands.',
  requires: ['stateManager'],
  storage: [
    { key: 'clientSettings', kind: STORAGE_KINDS.state, label: 'Server address and player name' },
    { key: 'clientId', kind: STORAGE_KINDS.state, label: 'Client id sent to the server' },
    { key: '__storage_test__', kind: STORAGE_KINDS.state, label: 'Storage availability probe (removed at once)' },
  ],
};

// --- Settings Schema --- //
// const settingsSchema = {
//   clientSettings: {
//     connection: {
//       serverAddress: {
//         type: 'text',
//         label: 'Server Address',
//         default: 'ws://localhost:38281',
//         description: 'WebSocket address of the Archipelago server.',
//       },
//       password: {
//         type: 'password',
//         label: 'Server Password',
//         default: '',
//         description: 'Password for the Archipelago server (if required).',
//       },
//     },
//     timing: {
//       minCheckDelay: {
//         type: 'number',
//         label: 'Min Check Delay (s)',
//         default: 30,
//         min: 1,
//         description: 'Minimum time before the client checks a location.',
//       },
//       maxCheckDelay: {
//         type: 'number',
//         label: 'Max Check Delay (s)',
//         default: 60,
//         min: 1,
//         description: 'Maximum time before the client checks a location.',
//       },
//     },
//   },
// };

// Store core API references received during initialization
let moduleEventBus = null;
let coreStorage = null;
let coreConnection = null;
let coreMessageHandler = messageHandler;
let coreLocationManager = LocationManager;
// let coreTimerState = timerState; // Removed
let moduleDispatcher = null; // Renamed from 'dispatcher' for clarity and consistency
// let clientModuleLoadPriority = -1; // Added to store load priority // REMOVED
let mainContentUIInstance = null; // Added to hold the UI instance

// --- Dispatcher Handler for Disconnect (Connect is now handled directly by connection.js) --- //
function handleDisconnectRequest(data) {
  log('info', '[Client Module] Received disconnect request via dispatcher.');
  if (!coreConnection) {
    log('error', 
      '[Client Module] Cannot handle disconnect: Core connection not initialized.'
    );
    return;
  }
  coreConnection.disconnect();
}

// --- Registration --- //
export function register(registrationApi) {
  log('info', '[Client Module] Registering...');

  registrationApi.registerPanelComponent('clientPanel', MainContentUI); // Ensure componentType matches GoldenLayout config

  if (typeof document !== 'undefined') {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'modules/client/ui/finishedGameWindow.css';
    document.head.appendChild(link);
  }

  // Only register dispatcher listener for disconnect
  registrationApi.registerDispatcherReceiver(
    moduleInfo.name,
    'network:disconnectRequest',
    handleDisconnectRequest
  );

  // Register dispatcher receivers for user: + system:locationCheck.
  // The client forwards both flavors to the AP server identically;
  // they only differ at the playback-bot intercept layer (Phase 2
  // of the playback-bot refactor).
  for (const evName of ['user:locationCheck', 'system:locationCheck']) {
    registrationApi.registerDispatcherReceiver(
      moduleInfo.name,
      evName,
      (data) => handleUserLocationCheckForClient(data, evName),
      { direction: 'up', condition: 'conditional', timing: 'immediate' }
    );
  }

  // Register dispatcher receiver for user:itemCheck
  registrationApi.registerDispatcherReceiver(
    moduleInfo.name,
    'user:itemCheck',
    handleUserItemCheckForClient, // Use the new imported handler
    { direction: 'up', condition: 'conditional', timing: 'immediate' }
  );

  // Register dispatcher receiver for user:goalReached. Any module that can
  // detect local-player victory (e.g. proofQueue/proofGraph when a MetaMath
  // proof completes) publishes this; the client forwards it to the AP server
  // as a single CLIENT_GOAL status update. The guard lives in messageHandler.
  registrationApi.registerDispatcherReceiver(
    moduleInfo.name,
    'user:goalReached',
    () => {
      if (coreMessageHandler) {
        coreMessageHandler.reportGoal();
      } else {
        log('error', '[Client Module] Cannot report goal: Message handler not initialized.');
      }
    },
    { direction: 'up', condition: 'conditional', timing: 'immediate' }
  );

  // Register EventBus publisher intentions
  registrationApi.registerEventBusPublisher('error:client');
  registrationApi.registerEventBusPublisher('connection:connecting');
  registrationApi.registerEventBusPublisher('connection:open');
  registrationApi.registerEventBusPublisher('connection:message');
  registrationApi.registerEventBusPublisher('connection:close');
  registrationApi.registerEventBusPublisher('connection:error');
  registrationApi.registerEventBusPublisher('connection:reconnecting');
  registrationApi.registerEventBusPublisher('game:roomInfo');
  registrationApi.registerEventBusPublisher('game:connected');
  // After _handleConnected's applyRuntimeStateData (game:connected comes before it): RE1, reconnect events.
  registrationApi.registerEventBusPublisher('client:connectedStateApplied');
  registrationApi.registerEventBusPublisher('game:bounced');
  registrationApi.registerEventBusPublisher('game:bouncedMessage');
  registrationApi.registerEventBusPublisher('game:roomUpdate');
  registrationApi.registerEventBusPublisher('game:itemsReceived');
  registrationApi.registerEventBusPublisher('game:dataPackageReceived');
  registrationApi.registerEventBusPublisher('game:locationsScouted');
  // Connect flow: ask the connect form for a game, and load the room's preset
  registrationApi.registerEventBusPublisher('client:gameChoiceNeeded');
  registrationApi.registerEventBusPublisher('client:rulesNeeded');
  // The room waits for a password (payload { request }), or no longer does ({ request: null })
  registrationApi.registerEventBusPublisher('client:passwordRequest');
  // sdc-waiting-screen: this slot's rules are pending / no longer (commonUI/rulesPendingNotice.js)
  registrationApi.registerEventBusPublisher('client:slotRulesPending');
  registrationApi.registerEventBusPublisher('client:slotRulesPendingCleared');
  // sdc-waiting-screen-2 (b): logged in while the slot's rules are pending (the Console's status line)
  registrationApi.registerEventBusPublisher('client:slotLoggedIn');
  // Another player on this team (messageHandler: Connected and RoomUpdate); multiclientTests.js listens. Unregistered
  // until sdc-waiting-screen-3, so the app bus dropped it.
  registrationApi.registerEventBusPublisher('game:playerJoined');
  registrationApi.registerEventBusPublisher('client:roomSpoilerData');
  registrationApi.registerEventBusPublisher('files:jsonLoaded');
  registrationApi.registerEventBusPublisher('game:chatMessage');
  registrationApi.registerEventBusPublisher('ui:printToConsole');
  registrationApi.registerEventBusPublisher('ui:printFormattedToConsole');
  registrationApi.registerEventBusPublisher('network:connectionRefused');
  registrationApi.registerEventBusPublisher('client:checksSentUpdated');
  registrationApi.registerEventBusPublisher('client:locationCheckRefused');
  registrationApi.registerEventBusPublisher('inventory:clear');
  registrationApi.registerEventBusPublisher('locations:updated');
  // MainContentUI might still publish these, so keep registration for now
  registrationApi.registerEventBusPublisher('network:disconnectRequest'); // This is if MainContentUI publishes disconnect on EventBus
  registrationApi.registerEventBusPublisher('network:connectRequest'); // This is if MainContentUI publishes connect on EventBus (though it now calls directly)

  // Register public function for programmatic connection
  registrationApi.registerPublicFunction(moduleInfo.name, 'connect', (serverAddress, playerName) => {
    log('info', `[Client Module] Public connect function called with server: ${serverAddress}, player: ${playerName}`);
    if (!coreConnection) {
      // Registered before initialize(): a connect now would lose RoomInfo
      // silently, so refuse loudly: a console error and a thrown reason.
      const error = new ClientNotReadyError('client.connect');
      console.error(`[Client Module] ${error.message}`);
      throw error;
    }
    // Store player name if provided
    if (playerName) {
      if (coreStorage) {
        try {
          const settings = JSON.parse(coreStorage.getItem('clientSettings') || '{}');
          if (!settings.connection) settings.connection = {};
          settings.playerName = playerName;
          coreStorage.setItem('clientSettings', JSON.stringify(settings));
        } catch (e) {
          log('error', '[Client Module] Error storing player name:', e);
        }
      }
      // Set on messageHandler so _handleRoomInfo uses it directly
      if (coreMessageHandler) {
        coreMessageHandler.clientSlotName = playerName;
      }
    }
    return coreConnection.requestConnect(serverAddress);
  });

  // Register public function for sending chat messages
  registrationApi.registerPublicFunction(moduleInfo.name, 'sendChatMessage', (message) => {
    log('info', `[Client Module] Public sendChatMessage function called with message: ${message}`);
    if (!coreMessageHandler) {
      log('error', '[Client Module] Cannot send chat message: Message handler not initialized.');
      return false;
    }
    return coreMessageHandler.sendMessage(message);
  });

  // Register public function for waiting for a chat message
  registrationApi.registerPublicFunction(moduleInfo.name, 'waitForChatMessage', async (filterFn, timeoutMs = 30000) => {
    log('info', `[Client Module] Public waitForChatMessage function called with timeout: ${timeoutMs}ms`);
    if (!moduleEventBus) {
      log('error', '[Client Module] Cannot wait for chat message: EventBus not initialized.');
      return null;
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        unsubscribe();
        reject(new Error(`Timeout waiting for chat message after ${timeoutMs}ms`));
      }, timeoutMs);

      const unsubscribe = moduleEventBus.subscribe('game:chatMessage', (chatData) => {
        // If no filter function provided, accept any message
        if (!filterFn || filterFn(chatData)) {
          clearTimeout(timeout);
          unsubscribe();
          resolve(chatData);
        }
      });
    });
  });

  // Register public function for sending ready messages via Bounce
  registrationApi.registerPublicFunction(moduleInfo.name, 'sendReadyMessage', (clientId, options = {}) => {
    log('info', `[Client Module] Sending ready message from ${clientId} with options:`, options);
    if (!coreMessageHandler) {
      log('error', '[Client Module] Cannot send ready message: Message handler not initialized.');
      return false;
    }

    const data = {
      type: 'READY_MESSAGE',
      sender: clientId,
      timestamp: Date.now(),
    };

    return coreMessageHandler.sendBounce(data, options);
  });

  // Register public function for waiting for ready messages via Bounce
  registrationApi.registerPublicFunction(moduleInfo.name, 'waitForReadyMessage', async (expectedSender, timeoutMs = 10000) => {
    log('info', `[Client Module] Waiting for ready message from ${expectedSender}, timeout: ${timeoutMs}ms`);
    if (!moduleEventBus) {
      log('error', '[Client Module] Cannot wait for ready message: EventBus not initialized.');
      return null;
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        unsubscribe();
        reject(new Error(`Timeout waiting for ready message from ${expectedSender} after ${timeoutMs}ms`));
      }, timeoutMs);

      const unsubscribe = moduleEventBus.subscribe('game:bouncedMessage', (bounceData) => {
        // Check if this is a ready message from the expected sender
        if (bounceData.data &&
            bounceData.data.type === 'READY_MESSAGE' &&
            bounceData.data.sender === expectedSender) {
          clearTimeout(timeout);
          unsubscribe();
          resolve(bounceData);
        }
      });
    });
  });

  // Register public function to check if WebSocket is connected
  registrationApi.registerPublicFunction(moduleInfo.name, 'isConnected', () => {
    if (!coreConnection) {
      return false;
    }
    return coreConnection.isConnected();
  });

  // Register public function to check if handshake is complete (full connection established)
  registrationApi.registerPublicFunction(moduleInfo.name, 'isHandshakeComplete', () => {
    if (!coreMessageHandler) {
      return false;
    }
    // Handshake is complete when we have a client slot assigned
    const slot = coreMessageHandler.getClientSlot();
    return slot !== null && slot !== undefined;
  });

  // Register public function to get connection info
  registrationApi.registerPublicFunction(moduleInfo.name, 'getConnectionInfo', () => {
    if (!coreMessageHandler) {
      return null;
    }
    return {
      slot: coreMessageHandler.getClientSlot(),
      team: coreMessageHandler.getClientTeam(),
      isConnected: coreConnection ? coreConnection.isConnected() : false,
      isHandshakeComplete: coreMessageHandler.getClientSlot() !== null && coreMessageHandler.getClientSlot() !== undefined,
    };
  });

  // How many checks made offline the room just joined would be sent now. Reads only.
  registrationApi.registerPublicFunction(moduleInfo.name, 'offlineChecksToSend', () => (coreMessageHandler ? coreMessageHandler.offlineChecksToSend() : 0));

  // Register public function returning what the server says is in each of our
  // locations (scouted silently on connect). Empty before the answer arrives.
  registrationApi.registerPublicFunction(moduleInfo.name, 'getScoutedLocations', () => {
    return coreMessageHandler ? coreMessageHandler.getScoutedLocations() : [];
  });

  // Register public function for batch-sending location checks to the server
  // Used after batchCheckLocations (playbackBot/reachableTargets.js checkInOneBatch) to notify the server
  registrationApi.registerPublicFunction(moduleInfo.name, 'sendBatchLocationChecks', async (locationNames) => {
    if (!coreMessageHandler || !coreConnection?.isConnected()) return;
    // The caller has already checked every name locally (batchCheckLocations), so a mixed batch
    // is split: the ID-bearing ones are sent; the ID-less ones (events) stay local and are not checked again.
    const { ids, idless } = await coreMessageHandler.splitLocationChecks(locationNames);
    if (ids.length > 0) {
      coreMessageHandler._internalSendLocationChecks(ids);
    }
    // The add-on goal (client/core/upstreamGoal.js) may be one of the ID-less ones: the caller picked it
    // unchecked and has just checked it locally, so it counts as checked on this connection.
    for (const name of idless) await coreMessageHandler._noteUpstreamGoalCheck(name, 'reachable');
  });

  registrationApi.registerSettingsSchema({
    type: 'object',
    properties: {
      defaultServer: { type: 'string', default: 'ws://localhost:38281', label: 'Default server' },
    },
  });
}

// --- Initialization --- //
export async function initialize(moduleId, priorityIndex, initializationApi) {
  log('info', `[Client Module] Initializing with priority ${priorityIndex}...`);
  // clientModuleLoadPriority = priorityIndex; // Store it // REMOVED

  moduleEventBus = initializationApi.getEventBus();
  moduleDispatcher = initializationApi.getDispatcher(); // Store dispatcher
  const moduleSettings = await initializationApi.getModuleSettings(moduleId);

  coreStorage = storage;
  coreConnection = connection;
  coreMessageHandler = messageHandler;

  coreStorage.initialize();
  coreConnection.initialize();
  coreConnection.setEventBus(moduleEventBus);

  coreMessageHandler.initialize();
  coreMessageHandler.setEventBus(moduleEventBus);
  // messageHandler will need dispatcher for propagation, set it if it has a method for it
  if (typeof coreMessageHandler.setDispatcher === 'function') {
    coreMessageHandler.setDispatcher(moduleDispatcher);
  } else {
    log('warn', 
      '[Client Module] coreMessageHandler does not have setDispatcher method.'
    );
  }
  setConnectedSlotSource(() => connectedSlot(messageHandler, connection, getLastRawJsonData));
  // A password box nobody can see: the Console comes to the front.
  moduleEventBus.subscribe('client:passwordRequest', () =>
    showPasswordBox({
      getRequest: () => messageHandler.getPasswordRequest(),
      getPanel: () => mainContentUIInstance,
      getOpener: getPanelOpener,
      whenReady: (fn) => whenPanelsCanOpen(fn, (handler) => subscribeWithReplay(moduleEventBus, 'app:readyForUiDataLoad', handler)),
    })
  );
  // A finished game on the page: the app asks before it contacts a server (⚖ the maintainer 2026-12-17).
  const finishedGameGuard = new FinishedGameGuard({
    getLoaded: () => getLastRawJsonData(),
    getSnapshot: () => stateManagerProxySingleton.getLatestStateSnapshot(),
    getKnown: () => messageHandler.getKnownToServer(),
    openWindow: (game, onAnswer) => openFinishedGameWindow({ doc: document, game, onAnswer }),
    say: (which) => {
      // Both lines begin "Not connected": not true while the connection to another server goes on.
      if (coreConnection.isConnected()) return;
      moduleEventBus.publish('ui:printToConsole', {
        message: which === 'asking' ? FINISHED_GAME_TEXT.consoleAsking : FINISHED_GAME_TEXT.consoleStayed,
        type: which === 'asking' ? 'warning' : 'info',
      });
    },
  });
  coreConnection.setConnectGuard((address, connect, options) => finishedGameGuard.mayConnect(address, connect, options));
  moduleEventBus.subscribe('game:connected', () => finishedGameGuard.onLogin());
  for (const event of ['stateManager:snapshotUpdated', 'stateManager:rulesLoaded']) {
    moduleEventBus.subscribe(event, () => finishedGameGuard.onPageChanged());
  }
  coreLocationManager.initialize();
  coreLocationManager.setEventBus(moduleEventBus);
  // coreTimerState.initialize(); // Removed
  // coreTimerState.setEventBus(moduleEventBus); // Removed

  log('info', '[Client Module] Core components initialized.');
  log('info', '[Client Module] Settings retrieved:', moduleSettings);
  log('info', '[Client Module] Initialization complete.');

  return () => {
    log('info', '[Client Module] Cleaning up... (Placeholder)');
    setConnectedSlotSource(null);
    coreConnection?.disconnect?.();
    coreLocationManager?.dispose?.();
    // coreTimerState?.dispose?.(); // Removed
    moduleEventBus = null;
    coreStorage = null;
    coreConnection = null;
    coreMessageHandler = null;
    // coreTimerState = null; // Removed
    moduleDispatcher = null;
    // clientModuleLoadPriority = -1; // REMOVED
    mainContentUIInstance = null; // Reset instance on cleanup
  };
}

// --- Post-Initialization --- //
export async function postInitialize(api, config) {
  log('info', '[Client Module] Post-initializing...');

  // Check for URL parameters for autoconnect
  const urlParams = new URLSearchParams(window.location.search);
  const autoConnect = urlParams.get('autoConnect');
  const serverParam = urlParams.get('server');
  const playerNameParam = urlParams.get('playerName');

  log('info', `[Client Module] URL params: autoConnect=${autoConnect}, server=${serverParam}, playerName=${playerNameParam}`);

  if (autoConnect === 'true') {
    log('info', '[Client Module] autoConnect=true detected in URL parameters');

    // Use URL param server address or fall back to settings
    let serverAddress = serverParam;
    if (!serverAddress) {
      const moduleSettings = await api.getModuleSettings(moduleInfo.name);
      serverAddress = moduleSettings?.defaultServer || 'ws://localhost:38281';
      log('info', `[Client Module] No server param, using default: ${serverAddress}`);
    }

    // Store player name if provided
    if (playerNameParam) {
      log('info', `[Client Module] Setting player name from URL: ${playerNameParam}`);
      try {
        const settings = JSON.parse(coreStorage.getItem('clientSettings') || '{}');
        settings.playerName = playerNameParam;
        coreStorage.setItem('clientSettings', JSON.stringify(settings));
        log('info', '[Client Module] Player name stored successfully');
      } catch (e) {
        log('error', '[Client Module] Error storing player name from URL:', e);
      }
      // Set on messageHandler so _handleRoomInfo uses it directly
      if (coreMessageHandler) {
        coreMessageHandler.clientSlotName = playerNameParam;
      }
    }

    // Wait for stateManager to be ready before connecting
    // This ensures player-specific rules are fully loaded in multiworld scenarios
    log('info', '[Client Module] Waiting for stateManager to be ready before auto-connecting...');

    // Use ensureReady() which waits for the worker to confirm rules are loaded
    try {
      const isReady = await stateManagerProxySingleton.ensureReady(15000);

      if (isReady) {
        const gameName = stateManagerProxySingleton.getGameName();
        log('info', `[Client Module] StateManager is ready (game: ${gameName}). Auto-connecting to ${serverAddress}...`);

        // Small delay to ensure all UI components have processed the ready state
        setTimeout(() => {
          if (coreConnection) {
            coreConnection.requestConnect(serverAddress);
          } else {
            log('error', '[Client Module] Cannot auto-connect: coreConnection not available');
          }
        }, 100);
      } else {
        log('warn', '[Client Module] StateManager did not become ready within timeout. Attempting connection anyway...');
        if (coreConnection) {
          coreConnection.requestConnect(serverAddress);
        }
      }
    } catch (ensureReadyError) {
      log('error', '[Client Module] ensureReady() threw an error:', ensureReadyError);
      // Try to connect anyway
      if (coreConnection) {
        coreConnection.requestConnect(serverAddress);
      }
    }
  } else {
    log('info', '[Client Module] autoConnect not enabled (autoConnect=' + autoConnect + ')');
  }

  log('info', '[Client Module] Post-initialization complete.');
}

// Export dispatcher for use by other files in this module (e.g., messageHandler.js)
export function getClientModuleDispatcher() {
  return moduleDispatcher;
}

// ADDED: Export event bus for use by other files in this module
export function getClientModuleEventBus() {
  if (moduleEventBus) return moduleEventBus;
  // Fallback wrapper before initialize() runs (e.g., GoldenLayout component creation)
  return {
    publish: (event, data) => eventBus.publish(event, data, 'client'),
    subscribe: (event, callback) => eventBus.subscribe(event, callback, 'client'),
    unsubscribe: (event, callback) => eventBus.unsubscribe(event, callback, 'client'),
    publishAs: (event, data, source) => eventBus.publish(event, data, source),
    getAllPublishers: () => eventBus.getAllPublishers(),
    getAllSubscribers: () => eventBus.getAllSubscribers(),
    getAllPublishCounts: () => eventBus.getAllPublishCounts(),
  };
}

// Export setter for MainContentUI instance
export function setMainContentUIInstance(instance) {
  mainContentUIInstance = instance;
  log('info', '[Client Module] MainContentUI instance set.');
}

// Export load priority for MainContentUI
// export function getClientModuleLoadPriority() { // REMOVED
//   return clientModuleLoadPriority; // REMOVED
// } // REMOVED

// --- Dispatcher Handlers --- //
// REMOVED DUPLICATE DEFINITIONS - These are now defined before the register function.
// async function handleConnectRequest(data) { ... }
// function handleDisconnectRequest(data) { ... }
