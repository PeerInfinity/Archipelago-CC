// mysteryArchipelago module entry point.
// Bridges the mystery clue game's page (an iframe, `?iframeId=mystery`) to Archipelago: a solved
// question becomes a location check, and the papers held and questions checked go back to the
// page. The protocol is described in mysteryArchipelagoLogic.js.
//
// The module is on by default (the bridge and the `mystery` substrate entry are there at boot), and
// its panel is not in the layout: opening Mystery Game from Quick Launch frames the page for the
// loaded world (mysteryPanelUI.js).

import {
  LIVE_PLAY_EVENTS, LOOP_NUMBER_EVENTS, MysteryArchipelagoLogic, MYSTERY_EVENTS, SOURCE_MODULE, caseRegionsOfWarehouse,
} from './mysteryArchipelagoLogic.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import eventBus from '../../app/core/eventBus.js';
import {
  MYSTERY_AUTO_SOLVE_EVENT, MYSTERY_AUTO_SOLVE_STATUS_EVENT, createMysteryPlaybackController,
} from './mysteryPlaybackController.js';
import { PLAYBACK_WALK_FAILED_EVENT } from '../procgenCore/playbackEvents.js';
import { getLastRawJsonData } from '../stateManager/index.js';
import { MysteryPanelUI } from './mysteryPanelUI.js';
import { BOT_SOLVE_PACE_SETTING, BOT_SOLVE_PACES, DEFAULT_PAGE_URL } from './mysteryPage.js';
import { MYSTERY_PANEL_COMPONENT_TYPE, MYSTERY_SUBSTRATE_ID, setPlaybackController, substrateRegistryEntry } from './mysterySubstrateLibrary.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import settingsManager from '../../app/core/settingsManager.js';



// --- Module Info ---
export const moduleInfo = {
  name: 'mysteryArchipelago',
  title: 'Mystery Game',
  componentType: 'mysteryPanel',
  docs: 'docs/json/user/modules/mysteryArchipelago.md',
  icon: '🔎',
  column: 3, // Right column
  category: 'Non-procgen Games',
  description: 'Opens the mystery clue game for the loaded mystery world and bridges it to Archipelago: solved questions are checks, received items are papers.',
  requires: ['stateManager', 'client', 'iframeAdapter', 'iframePanel'],
};

const moduleId = 'mysteryArchipelago';

function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level](moduleId, message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[${moduleId}] ${message}`, ...data);
  }
}

let logicInstance = null;
/** The `botSolvePace` setting as last read (read at initialize and on every settings change; the default until then). */
let botSolvePace = 'visible';
async function refreshBotSolvePace() {
  try {
    const v = await settingsManager.getSetting(BOT_SOLVE_PACE_SETTING, 'visible');
    botSolvePace = BOT_SOLVE_PACES.includes(v) ? v : 'visible';
  } catch { /* no settings: keep the default */ }
}

/**
 * ⛓ AN-MYST-2: ask the page to solve one question by name (the controller's `solveQuestion`), for a world whose case
 * is not a `mystery` region — an ActionNodes world's Case region (actionNodesLibrary.js's loopBot glue). Without its
 * own `instant`, the request takes the `botSolvePace` setting. false (with the controller's `lastRefusal`) when it
 * cannot be asked, or when the bridge is not up.
 */
export function solveQuestion(request) {
  if (!playbackController) return false;
  const instant = typeof request?.instant === 'boolean' ? request.instant : botSolvePace === 'instant';
  return playbackController.solveQuestion({ ...request, instant });
}

/** Is a question being solved (a request in flight, from either `walkTo` or `solveQuestion`)? */
export function isSolving() {
  return !!playbackController?.inFlight?.();
}

/** End the request in flight (and the one queued behind it): the page is told `{stop: true}` when it was asked. */
export function stopSolving() {
  playbackController?.stop();
}

/** Ask the page for the whole case (the controller's `finishCase`): the Playback Bot's finishing read. */
export function finishCase(request) {
  return playbackController?.finishCase(request) ?? false;
}

let playbackController = null;
let moduleEventBus = null;

/** Counts the times the page must be framed anew though its address may be the same (mysteryArchipelagoLogic.js). */
export function mysteryFrameNumber() {
  return logicInstance?.frameNumber ?? 0;
}

/** Called when that number has changed by itself: a panel that is up frames its page anew. Returns the unsubscribe. */
const frameAnewListeners = new Set();
export function onMysteryFrameAnew(listener) {
  frameAnewListeners.add(listener);
  return () => frameAnewListeners.delete(listener);
}

/** The ActionNodes runtime while it holds the loaded world, else null (asked of its module, which may be absent). */
const loopRuntime = () => {
  const runtime = centralRegistry.getPublicFunction?.('actionNodes', 'getRuntime')?.();
  return runtime?.isLoaded?.() ? runtime : null;
};

/** What newGame.js needs of this app. */
const newGameDeps = () => ({
  // The rules document is handed out after `rulesLoaded` at boot; the ActionNodes runtime loads its history from it.
  worldReady: () => getLastRawJsonData() !== null,
  // The worker answers in order: its answer comes after the snapshot with the checks sent at the connect.
  checksApplied: () => Promise.resolve(stateManagerProxySingleton.pingWorker('mysteryArchipelago:checks')).then(() => true, () => false),
  offlineChecksComing: () => centralRegistry.getPublicFunction?.('client', 'offlineChecksToSend')?.() ?? 0,
  reloaded: globalThis.performance?.getEntriesByType?.('navigation')?.[0]?.type === 'reload',
  connectsByItself: new URLSearchParams(globalThis.location?.search ?? '').get('autoConnect') === 'true',
  session: globalThis.sessionStorage ?? null,
});

/** The panel dropped its page: the bridge waits for the next page to ask before it drives one. */
export function mysteryPageGone() {
  logicInstance?.pageGone();
  playbackController?.pageGone();
}

/** The module's event bus, for its panel. Before initialize, the core bus under this module's name. */
export function getModuleEventBus() {
  if (moduleEventBus) return moduleEventBus;
  return {
    publish: (event, data) => eventBus.publish(event, data, moduleId),
    subscribe: (event, callback) => eventBus.subscribe(event, callback, moduleId),
    unsubscribe: (event, callback) => eventBus.unsubscribe(event, callback, moduleId),
  };
}

/** The client's own answer, asked each time: connected means the socket is open AND the slot is assigned. */
function connectionNow() {
  const info = centralRegistry.getPublicFunction?.('client', 'getConnectionInfo')?.();
  return {
    connected: !!(info?.isConnected && info?.isHandshakeComplete),
    slot: info?.slot ?? null,
    team: info?.team ?? null,
  };
}

/**
 * The loaded world's `mystery` regions, off the runtime player's warehouse: `[]` for a world that
 * is not generated, or that holds no case as a region.
 */
export function caseRegionsNow() {
  return caseRegionsOfWarehouse(centralRegistry.getPublicFunction?.('procgenPlayer', 'getWarehouse')?.(), MYSTERY_SUBSTRATE_ID);
}

/** The region the player is in, as the runtime player last announced it. */
export function activeRegionIdNow() {
  return centralRegistry.getPublicFunction?.('procgenPlayer', 'getActiveSubstrate')?.()?.regionId ?? null;
}

/** Loop mode, and the region the Loops queue is parked on for live play (null: none, or no Loops module). */
export function livePlayNow() {
  return {
    loopMode: centralRegistry.getPublicFunction?.('loops', 'isLoopModeActive')?.() === true,
    region: centralRegistry.getPublicFunction?.('loops', 'livePlayRegion')?.() ?? null,
    // The region whose question the Playback Bot is having the page solve (mysteryPlaybackController.js).
    botRegion: playbackController?.walking() ?? null,
  };
}

/**
 * Bring the Mystery Game panel up, as Quick Launch does (`quickLaunchUI.js`): on the desktop layout
 * `enableModule` adds the tab of a module that is already on; the mobile layout shows a panel on
 * `ui:activatePanel`.
 */
function openMysteryPanel() {
  if (typeof window !== 'undefined' && window.goldenLayoutInstance && window.moduleManagerApi?.enableModule) {
    window.moduleManagerApi.enableModule(moduleId);
    return;
  }
  moduleEventBus?.publish('ui:activatePanel', { panelId: MYSTERY_PANEL_COMPONENT_TYPE });
}

/**
 * The loop the loaded world is played on: the ActionNodes runtime's `loopNumber` while it holds a world (asked of
 * its module, which may be absent), else null (a world not played in numbered loops sends no `loop`).
 */
export function loopNumberNow() {
  const runtime = centralRegistry.getPublicFunction?.('actionNodes', 'getRuntime')?.();
  if (!runtime?.isLoaded?.()) return null;
  return Number.isInteger(runtime.loopNumber) ? runtime.loopNumber : null;
}

/**
 * Every loop the loaded world has played, for the page's timeline: the ActionNodes runtime's `mysteryRecord()`
 * (`[{loop, actions: [{visit, at}]}]`, null unless the world's case has a typed present) while it holds a world,
 * else null (no `record` is sent).
 */
export function loopRecordNow() {
  const runtime = centralRegistry.getPublicFunction?.('actionNodes', 'getRuntime')?.();
  if (!runtime?.isLoaded?.()) return null;
  const record = runtime.mysteryRecord?.() ?? null;
  return Array.isArray(record) ? record : null;
}

export async function register(registrationApi) {
  registrationApi.registerPanelComponent('mysteryPanel', MysteryPanelUI);
  // The substrate entry (also registered when its library is imported; guarded both ways).
  if (!substrateRegistry.has(substrateRegistryEntry.id)) substrateRegistry.register(substrateRegistryEntry);

  registrationApi.registerSettingsSchema({
    pageUrl: {
      type: 'string',
      default: DEFAULT_PAGE_URL,
      description: 'Address of the mystery clue game\'s page. The panel adds the case of the loaded world.',
    },
    botSolvePace: {
      type: 'string',
      enum: [...BOT_SOLVE_PACES],
      default: 'visible',
      description: 'How the page solves a question the Playback Bot asks for in an ActionNodes world: "visible" with the page\'s cursor, captions and speed strip, or "instant" in one burst.',
    },
  });
  // AN-MYST-2: the Playback Bot's glue in an ActionNodes world asks the page for its questions by name.
  registrationApi.registerPublicFunction?.(moduleId, 'solveQuestion', (request) => solveQuestion(request));
  registrationApi.registerPublicFunction?.(moduleId, 'finishCase', (request) => finishCase(request));
  registrationApi.registerPublicFunction?.(moduleId, 'isSolving', () => isSolving());
  registrationApi.registerPublicFunction?.(moduleId, 'stopSolving', () => stopSolving());
  registrationApi.registerPublicFunction?.(moduleId, 'getBotSolvePace', () => botSolvePace);

  // Dispatcher: this module sends location checks upward
  registrationApi.registerDispatcherSender('user:locationCheck', 'bottom', 'first');
  // …and, for the Playback Bot's controller, a move out of the office
  registrationApi.registerDispatcherSender('user:regionMove', 'bottom', 'first');

  registrationApi.registerEventBusPublisher(MYSTERY_EVENTS.STATE);
  registrationApi.registerEventBusPublisher(MYSTERY_EVENTS.REFUSED);
  // The Playback Bot's controller: it asks the page for its careful reader, hears the page's word on it, opens the
  // panel when no page is there, and names a walk the page could not do.
  registrationApi.registerEventBusPublisher(MYSTERY_AUTO_SOLVE_EVENT);
  registrationApi.registerEventBusPublisher('ui:activatePanel');
  registrationApi.registerEventBusPublisher(PLAYBACK_WALK_FAILED_EVENT);
  registrationApi.registerEventBusSubscriberIntent(moduleId, MYSTERY_AUTO_SOLVE_STATUS_EVENT);

  registrationApi.registerEventBusSubscriberIntent(moduleId, MYSTERY_EVENTS.QUESTION_SOLVED);
  registrationApi.registerEventBusSubscriberIntent(moduleId, MYSTERY_EVENTS.REQUEST_STATE);
  registrationApi.registerEventBusSubscriberIntent(moduleId, MYSTERY_EVENTS.CLEAR_SAVED);
  for (const event of ['connection:connecting', 'connection:open', 'connection:error', 'stateManager:rawJsonDataLoaded']) {
    registrationApi.registerEventBusSubscriberIntent(moduleId, event);
  }
  registrationApi.registerEventBusSubscriberIntent(moduleId, 'game:connected');
  registrationApi.registerEventBusSubscriberIntent(moduleId, 'client:connectedStateApplied');
  registrationApi.registerEventBusSubscriberIntent(moduleId, 'connection:close');
  registrationApi.registerEventBusSubscriberIntent(moduleId, 'game:itemsReceived');
  registrationApi.registerEventBusSubscriberIntent(moduleId, 'stateManager:rulesLoaded');
  registrationApi.registerEventBusSubscriberIntent(moduleId, 'stateManager:snapshotUpdated');
  registrationApi.registerEventBusSubscriberIntent(moduleId, 'settings:changed');
  registrationApi.registerEventBusSubscriberIntent(moduleId, 'procgen:activeSubstrateChanged');
  for (const event of LIVE_PLAY_EVENTS) registrationApi.registerEventBusSubscriberIntent(moduleId, event);
  for (const event of LOOP_NUMBER_EVENTS) registrationApi.registerEventBusSubscriberIntent(moduleId, event);
}

export async function initialize(mId, priorityIndex, initializationApi) {
  // Enabling the module again after its panel was closed (closing disables it; Quick Launch and the bot's walk
  // enable it to open the panel) calls initialize again, and nothing is ever uninitialized: the bridge and the
  // controller made the first time are still subscribed. A second pair answered the page beside the first, and
  // the bridge's `botRegion` read the new controller while the bot drove the old one (measured: the loop row's
  // first request went out with `inOffice: false` and the page refused it as locked). Keep the first pair.
  if (logicInstance) {
    log('info', 'Bridge already initialized; keeping it.');
    return;
  }
  moduleEventBus = initializationApi.getEventBus();
  // (AN-MYST-1 dropped the old bridge's subscriptions here with `logicInstance?.dispose()`; after the return above
  // there is no old bridge to drop. `MysteryArchipelagoLogic.dispose()` and its idempotent `initialize()` stay, and
  // keep a bridge built twice from answering twice; the return above also keeps the one playback controller.)
  logicInstance = new MysteryArchipelagoLogic({
    eventBus: moduleEventBus,
    dispatcher: initializationApi.getDispatcher(),
    getStaticData: () => stateManagerProxySingleton.getStaticData(),
    getSnapshot: () => stateManagerProxySingleton.getSnapshot(),
    getConnection: connectionNow,
    getCaseRegions: caseRegionsNow,
    getActiveRegionId: activeRegionIdNow,
    getLivePlay: livePlayNow,
    getLoopNumber: loopNumberNow,
    getLoopRecord: loopRecordNow,
    isBotAnswer: () => playbackController?.answering() === true,
    getHistory: () => loopRuntime()?.hasEarlierHistory?.() === true,
    clearHistory: () => loopRuntime()?.clearHistory?.(),
    onPageStarted: () => playbackController?.pageStarted(),
    onFrameAnew: () => { for (const listener of frameAnewListeners) listener(); },
    newGameDeps: newGameDeps(),
    log,
  });
  logicInstance.initialize();
  playbackController = createMysteryPlaybackController({
    dispatcher: initializationApi.getDispatcher(),
    eventBus: moduleEventBus,
    getCaseRegions: caseRegionsNow,
    getActiveRegionId: activeRegionIdNow,
    pageHasStarted: () => logicInstance.pageHasStarted(),
    pageAsksPlayer: () => logicInstance.pageHasAsked() && !logicInstance.pageHasStarted(),
    openPanel: openMysteryPanel,
    // `inOffice` follows a walk in flight: the page hears it before the request, and again when it ends.
    onWalkingChanged: () => logicInstance.sendStateIfChanged(),
    substrateId: MYSTERY_SUBSTRATE_ID,
    sourceModule: SOURCE_MODULE,
  });
  setPlaybackController(playbackController);
  refreshBotSolvePace();
  moduleEventBus.subscribe?.('settings:changed', () => { refreshBotSolvePace(); }, moduleId);
  log('info', 'Bridge initialized.');
}
