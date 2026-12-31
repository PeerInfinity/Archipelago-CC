import loopStateSingleton from './loopStateSingleton.js';
import { getLoopsModuleDispatcher, moduleInfo, getGameStateAPI, getPathFinder } from './index.js'; // Import the dispatcher getter, moduleInfo, and gameState API
import { stateManagerProxySingleton as stateManager } from '../stateManager/index.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { exitShutWhy } from './exitShut.js';

// Whether loop mode is active. The flag lives on gameState now (so
// substrates/timer read it without coupling to loops); read it through
// the loops gameState API rather than mirroring a UI event.
function loopModeActive() {
  return getGameStateAPI()?.getState?.()?.isLoopModeActive ?? false;
}

// "In Loop mode" (loopClickActions.js): a click carries what its own panel wants done with it, `loopQueue`:
// 'append' adds one action, if the click's region is where the queue ends (else dropped with feedback,
// loops:clickIgnored); 'rebuild' clears the queue and puts a path to the clicked place there. No other
// event carries it. With `loopBlock: {region, instance}`, set by the Regions panel where it draws the queue, 'append' acts at
// that block, as a click in the Loops panel does (⚖ the maintainer 2026-12-29, 3a7db6e3).
const loopQueueOf = (eventData) => (['append', 'rebuild'].includes(eventData?.loopQueue) ? eventData.loopQueue : null);

// EventBus reference captured at initialization so the click-ignored
// feedback event can be published from the intercept handlers without
// re-importing.
let _eventBus = null;

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('loopEvents', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[loopEvents] ${message}`, ...data);
  }
}

/**
 * Build a sequence of region moves from a path array.
 * @param {string[]} path - Array of region names from pathfinder
 * @returns {Array|null} Array of move objects, or null on failure
 */
function buildMoveSequence(path) {
  const moves = [];
  for (let i = 0; i < path.length - 1; i++) {
    const fromRegion = path[i];
    const toRegion = path[i + 1];

    const regionData = stateManager.getStaticData()?.regions?.get(fromRegion);
    const exitToUse = regionData?.exits?.find(
      (e) =>
        e.connected_region === toRegion &&
        discoveryStateSingleton.isExitDiscovered(fromRegion, e.name) &&
        !exitShutWhy(fromRegion, e.name, toRegion)
    );

    if (exitToUse) {
      moves.push({
        type: 'regionMove',
        sourceRegion: fromRegion,
        targetRegion: toRegion,
        exitUsed: exitToUse.name
      });
    } else {
      log('warn', `[LoopEvents] Could not find discovered exit from ${fromRegion} to ${toRegion}`);
      return null;
    }
  }
  return moves;
}

/**
 * Emit loops:clickIgnored so the loops panel can show inline feedback
 * for a dropped click. Best-effort — silently no-ops if the eventBus
 * isn't wired (e.g. headless tests that don't initialize loopEvents).
 */
export function publishClickIgnored({ kind, regionName, expectedRegion, payload, reason = null }) {
  if (!_eventBus?.publish) return;
  _eventBus.publish('loops:clickIgnored', {
    kind,                  // 'location' | 'exit' | 'move' | 'explore'
    regionName,            // region of the click
    expectedRegion,        // parked live-play region / queue end region
    reason,                // gate verdict reason when the strict gate blocked it
    payload,               // original event payload for downstream consumers
  });
}

/**
 * Keep the event bus for the feedback event. Should be called when the module initializes.
 * @param {EventBus} eventBus - The event bus instance
 */
export function initializeLoopEvents(eventBus) {
  if (!eventBus) {
    log('error', '[LoopEvents] Cannot initialize: EventBus not provided');
    return;
  }

  _eventBus = eventBus;

  // Note: user:exitClicked is now handled via dispatcher (handleUserExitClickedForLoops)
}

/** "Rebuild the Loops queue" found no way there, and the queue stays as it was: the Loops panel says so. */
function tellNoPath(kind, regionName) {
  const text = `Cannot find a path to ${loopStateSingleton.toldRoom(regionName)} in discovery mode.`;
  publishClickIgnored({ kind, regionName, expectedRegion: null, reason: 'noPath', payload: { text } });
}

/**
 * Path-rebuild branch: clear the queue, pathfind from the current
 * location to the clicked region, then append the final action
 * (locationCheck or explore). A click with `loopQueue: 'rebuild'`.
 */
function rebuildQueueToLocation(locationName, regionName, isLocationDiscovered) {
  const gameStateAPI = getGameStateAPI();
  if (!gameStateAPI) {
    log('error', '[LoopsModule] GameState API not available');
    return;
  }

  const pathFinder = getPathFinder();
  if (!pathFinder) {
    log('error', '[LoopsModule] PathFinder not available');
    return;
  }

  const path = pathFinder.findDiscoveredPath(regionName, discoveryStateSingleton);
  const moves = path && buildMoveSequence(path); // before the queue is emptied: without a way it stays
  if (!moves) {
    log('error', `[LoopsModule] Cannot find path to ${regionName}`);
    tellNoPath('location', regionName);
    return;
  }

  log('info', `[LoopsModule] Found path to region: ${path.join(' -> ')}`);

  // Clear the current queue before building new one. clearQueue
  // teleports the player to the resolved loop start region (Menu's
  // synthetic-wrapper-bypassed equivalent for procgen) so the substrate
  // panel is in the right region by the time the queue's first
  // delegated action runs.
  loopStateSingleton.clearQueue();

  // Phase 6g: append moves to the path WITHOUT dispatching user:regionMove
  // for each step. The prior dispatch-per-step caused gameState's
  // handleRegionMove to call setCurrentRegion for each hop, which
  // walked the player through every region as the queue was built —
  // by Start time the substrate panel was already at the target
  // region instead of the queue's first sourceRegion. updatePath
  // mutates only gameState.path; currentRegion stays put.
  if (moves.length > 0) {
    moves.forEach((move) => {
      gameStateAPI.updatePath(
        move.targetRegion,
        move.exitUsed,
        move.sourceRegion,
      );
    });
  }

  if (isLocationDiscovered) {
    if (gameStateAPI.addLocationCheck) {
      gameStateAPI.addLocationCheck(locationName, regionName);
      log('info', `[LoopsModule] Added location check for ${locationName}`);
    }
  } else if (gameStateAPI.addCustomAction) {
    gameStateAPI.addCustomAction('explore', {
      regionName,
      repeatExplore: true,
    });
    log('info', `[LoopsModule] Added explore action for ${regionName}`);
  }
}

/** Do `edit` in the block the click was made in (`loopState.editBlock`, which asks by itself); `otherwise` without one, or when the block can't take it. */
function editClickedBlock({ loopBlock }, edit, otherwise) {
  if (!loopBlock) { otherwise(); return; }
  loopStateSingleton.editBlock(loopBlock.region, loopBlock.instance, edit, (ok) => { if (ok === false) otherwise(); });
}

/** A click on what is still undiscovered explores its room. */
const exploreIn = (regionName) => ({ action: 'explore', part: regionName });

/** Whether two regions are one block of the queue: a level is one room, whatever part. */
const isSameRoom = (a, b) => loopStateSingleton.blockNameOf(a) === loopStateSingleton.blockNameOf(b);

/**
 * Append-or-feedback branch: if the click's region matches the queue's
 * current end region, append a single action (locationCheck for
 * discovered locations, customAction:explore for undiscovered). On
 * mismatch, drop the click and publish loops:clickIgnored so the UI
 * can show inline feedback.
 */
function appendLocationOrFeedback(locationName, regionName, isLocationDiscovered) {
  const gameStateAPI = getGameStateAPI();
  if (!gameStateAPI) {
    log('error', '[LoopsModule] GameState API not available');
    return;
  }
  const queueEnd = (gameStateAPI.getQueueEndRegion?.() ?? null);
  if (!isSameRoom(queueEnd, regionName)) {
    log('info', `[LoopsModule] Dropping locationCheck for ${locationName} in ${regionName}: queue ends in ${queueEnd}`);
    publishClickIgnored({
      kind: 'location',
      regionName,
      expectedRegion: queueEnd,
      payload: { locationName },
    });
    return;
  }
  if (isLocationDiscovered) {
    gameStateAPI.addLocationCheck?.(locationName, regionName);
    log('info', `[LoopsModule] Appended location check for ${locationName} in ${regionName}`);
  } else {
    gameStateAPI.addCustomAction?.('explore', {
      regionName,
      repeatExplore: true,
    });
    log('info', `[LoopsModule] Appended explore action for ${regionName} (undiscovered location)`);
  }
}

/**
 * Handles the 'user:locationCheck' / 'system:locationCheck' events
 * for the Loops module. Order of decision (M3b, session 66b rulings —
 * "gate first, then mode"):
 *   1. Loop mode off, system event, or fromLoop → propagate up
 *      unchanged (queue execution / substrate-internal events always
 *      pass).
 *   2. The strict action gate:
 *      - the click carries `loopQueue` → it goes into the queue (planning
 *        is never blocked: not by a bot at work, and not by a room the
 *        player plays by hand, ⚖ the maintainer 2026-12-27, 688475b1).
 *      - parked live play on a matching Manual/Record block → observe
 *        (charge + capture per the rulings) and propagate.
 *      - exempt (planning source, delegation/solver) or out of scope
 *        (AP-native region, substrate not yet mode-integrated, no region)
 *        → propagate.
 *      - blocked → swallow the click and publish loops:clickIgnored
 *        feedback.
 *
 * @param {object} eventData - The data associated with the event.
 * @param {string} eventName - 'user:locationCheck' or 'system:locationCheck'.
 */
export function handleUserLocationCheckForLoops(eventData, eventName = 'user:locationCheck') {
  const dispatcher = getLoopsModuleDispatcher();

  const passThrough = () => {
    // Expected-outcome tracking for per-region manual mode: a check
    // performed while the player drives a manual region marks the
    // matching queued entry completed. No-ops otherwise.
    loopStateSingleton.noteLocationChecked?.(eventData?.locationName);
    // Completion wake for bot-backed queue execution: a bot-driven
    // pickup's locationCheck completes the parked queue action.
    loopStateSingleton._handleBotWake_locationCheck?.(eventData?.locationName);
    if (dispatcher) {
      dispatcher.publishToNextModule(moduleInfo.name, eventName, eventData, { direction: 'up' });
    }
  };

  // Unconditional pass-through: loop mode off, substrate-internal
  // event, or the queue's own execution re-dispatching.
  const isSystemEvent = eventName === 'system:locationCheck';
  if (!loopModeActive() || isSystemEvent || eventData?.fromLoop === true) {
    passThrough();
    return;
  }

  const locationName = eventData?.locationName;
  const regionName = eventData?.regionName;

  // Strict action gate (M3b).
  const verdict = loopStateSingleton.evaluateActionGate({
    kind: 'location',
    regionName,
    eventName,
    data: eventData,
  });
  const loopQueue = loopQueueOf(eventData);
  if (loopQueue && locationName && regionName) {
    if (!discoveryStateSingleton.isRegionDiscovered(regionName)) {
      log('info', `[LoopsModule] Region ${regionName} not discovered, ignoring click`);
      return;
    }
    const isLocationDiscovered = discoveryStateSingleton.isLocationDiscovered(locationName);
    if (loopQueue === 'rebuild') {
      rebuildQueueToLocation(locationName, regionName, isLocationDiscovered);
    } else {
      editClickedBlock(eventData, isLocationDiscovered ? { location: locationName, part: regionName } : exploreIn(regionName),
        () => appendLocationOrFeedback(locationName, regionName, isLocationDiscovered));
    }
    return;
  }

  if (verdict.allowed && verdict.reason === 'parkedLivePlay') {
    // Live play on the parked block: charge + (in Record) capture,
    // then let the check perform for real.
    loopStateSingleton.observeParkedLiveAction({
      type: 'locationCheck',
      locationName,
      regionName,
    });
    passThrough();
    return;
  }

  if (verdict.allowed) {
    passThrough();
    return;
  }

  // Blocked live play (strict gate). warn (not
  // info) so swallowed clicks are visible in captured logs.
  log('warn', `[LoopsModule] Gate blocked locationCheck for ${locationName} in ${regionName}: ${verdict.reason}`);
  publishClickIgnored({
    kind: 'location',
    regionName,
    expectedRegion: verdict.expectedRegion ?? null,
    reason: verdict.reason,
    payload: { locationName },
  });
}

/**
 * Handles the 'user:itemCheck' event for the Loops module.
 * Currently just passes the event along since we don't have specific plans for Loops mode.
 * @param {object} eventData - The data associated with the event.
 * @param {object} propagationOptions - Options related to event propagation.
 */
export function handleUserItemCheckForLoops(eventData, propagationOptions) {
  log('info',
    '[LoopsModule] handleUserItemCheckForLoops received event:',
    eventData ? JSON.parse(JSON.stringify(eventData)) : 'undefined',
    'Propagation:',
    propagationOptions ? JSON.parse(JSON.stringify(propagationOptions)) : 'undefined'
  );
  const dispatcher = getLoopsModuleDispatcher(); // Get the dispatcher

  // For now, Loops module just passes the event on unconditionally
  // In the future, this could handle item checking in loop mode
  log('info',
    '[LoopsModule] Passing user:itemCheck event to next module.'
  );

  if (dispatcher) {
    // Propagation direction is 'up' as specified in registerDispatcherReceiver
    dispatcher.publishToNextModule(
      moduleInfo.name,
      'user:itemCheck',
      eventData,
      { direction: 'up' }
    );
    log('info',
      '[LoopsModule] Propagated user:itemCheck up.',
      eventData
    );
  } else {
    log('error',
      '[LoopsModule] Dispatcher not available for propagation of user:itemCheck.'
    );
  }
}

/**
 * Path-rebuild branch for exit clicks. Clears the queue, pathfinds to
 * the source region, appends the final regionMove (if discovered) or
 * an explore action (if not). A click with `loopQueue: 'rebuild'`.
 */
function rebuildQueueToExit({ exitName, sourceRegion, destinationRegion, isDiscovered }) {
  const gameStateAPI = getGameStateAPI();
  if (!gameStateAPI) {
    log('error', '[LoopEvents] GameState API not available');
    return;
  }

  const pathFinder = getPathFinder();
  if (!pathFinder) {
    log('error', '[LoopEvents] PathFinder not available');
    return;
  }

  const path = pathFinder.findDiscoveredPath(sourceRegion, discoveryStateSingleton);
  const moves = path && buildMoveSequence(path);
  if (!moves) {
    log('error', `[LoopEvents] Cannot find path to ${sourceRegion}`);
    tellNoPath('exit', sourceRegion);
    return;
  }

  log('info', `[LoopEvents] Found path to exit: ${path.join(' -> ')}`);

  loopStateSingleton.clearQueue();

  if (isDiscovered) {
    moves.push({
      type: 'regionMove',
      sourceRegion,
      targetRegion: destinationRegion,
      exitUsed: exitName,
    });
  }

  if (moves.length > 0) {
    loopStateSingleton.shortWay(moves).forEach((move) => {
      gameStateAPI.updatePath(
        move.targetRegion,
        move.exitUsed,
        move.sourceRegion,
      );
    });
  }

  if (!isDiscovered && gameStateAPI.addCustomAction) {
    gameStateAPI.addCustomAction('explore', {
      regionName: sourceRegion,
      repeatExplore: true,
    });
    log('info', `[LoopEvents] Added explore action for ${sourceRegion}`);
  }
}

/**
 * Append-or-feedback branch for exit clicks: if the click's
 * sourceRegion matches the queue's current end region, append a
 * regionMove (or an explore action for undiscovered exits). On
 * mismatch, drop and publish loops:clickIgnored.
 */
function appendExitOrFeedback({ exitName, sourceRegion, destinationRegion, isDiscovered }) {
  const gameStateAPI = getGameStateAPI();
  if (!gameStateAPI) {
    log('error', '[LoopEvents] GameState API not available');
    return;
  }
  const queueEnd = (gameStateAPI.getQueueEndRegion?.() ?? null);
  if (!isSameRoom(queueEnd, sourceRegion)) {
    log('info', `[LoopEvents] Dropping exitClicked for ${exitName} in ${sourceRegion}: queue ends in ${queueEnd}`);
    publishClickIgnored({
      kind: 'exit',
      regionName: sourceRegion,
      expectedRegion: queueEnd,
      payload: { exitName, destinationRegion, isDiscovered },
    });
    return;
  }
  if (isDiscovered) {
    gameStateAPI.updatePath?.(destinationRegion, exitName, sourceRegion);
    log('info', `[LoopEvents] Appended regionMove ${sourceRegion} → ${destinationRegion} via ${exitName}`);
  } else if (gameStateAPI.addCustomAction) {
    gameStateAPI.addCustomAction('explore', {
      regionName: sourceRegion,
      repeatExplore: true,
    });
    log('info', `[LoopEvents] Appended explore action for ${sourceRegion} (undiscovered exit)`);
  }
}

/**
 * Handles the 'user:exitClicked' event from the Exits module via dispatcher.
 * Decision order mirrors handleUserLocationCheckForLoops: loop mode off or
 * fromLoop passes; parked live play passes; a click with `loopQueue` goes
 * into the queue; then the strict gate's other verdicts.
 *
 * @param {object} eventData - The exit click data
 * @param {object} propagationOptions - Options related to event propagation
 */
export function handleUserExitClickedForLoops(eventData, propagationOptions) {
  log('info', '[LoopEvents] Received user:exitClicked event:', eventData);

  const dispatcher = getLoopsModuleDispatcher();

  const passThrough = () => {
    if (dispatcher) {
      dispatcher.publishToNextModule(
        moduleInfo.name,
        'user:exitClicked',
        eventData,
        { direction: 'up' }
      );
    } else {
      log('error', '[LoopEvents] Dispatcher not available for propagation');
    }
  };

  if (!loopModeActive() || eventData?.fromLoop === true) {
    passThrough();
    return;
  }

  const verdict = loopStateSingleton.evaluateActionGate({
    kind: 'exit',
    regionName: eventData?.sourceRegion,
    eventName: 'user:exitClicked',
    data: eventData,
  });
  const loopQueue = loopQueueOf(eventData);
  if (loopQueue) {
    log('info', '[LoopEvents] Exit click goes to the Loops queue:', loopQueue);
    const { sourceRegion: from, exitName: name, destinationRegion: to } = eventData;
    const shut = eventData.isDiscovered ? exitShutWhy(from, name, to) : null;
    if (shut) {
      publishClickIgnored({ kind: 'exit', regionName: from, expectedRegion: null, reason: 'exitShut', payload: { exitName: name, destinationRegion: to, why: shut } });
      return;
    }
    if (loopQueue === 'rebuild') {
      rebuildQueueToExit(eventData);
    } else {
      const { exitName, sourceRegion, isDiscovered } = eventData;
      editClickedBlock(eventData, isDiscovered ? { exit: exitName, part: sourceRegion } : exploreIn(sourceRegion),
        () => appendExitOrFeedback(eventData));
    }
    return;
  }
  if (verdict.allowed) {
    // Parked live play, an exempt dispatch or out of scope — the click moves for real
    // (discovery / regions handle it downstream).
    passThrough();
    return;
  }

  // Blocked live play (strict gate).
  log('warn', `[LoopEvents] Gate blocked exitClicked for ${eventData?.exitName} in ${eventData?.sourceRegion}: ${verdict.reason}`);
  publishClickIgnored({
    kind: 'exit',
    regionName: eventData?.sourceRegion,
    expectedRegion: verdict.expectedRegion ?? null,
    reason: verdict.reason,
    payload: {
      exitName: eventData?.exitName,
      destinationRegion: eventData?.destinationRegion,
      isDiscovered: eventData?.isDiscovered,
    },
  });
}

/**
 * Handles the 'loop:exploreCompleted' dispatcher event for the Loops
 * module (M3b — new receiver). A performed substrate explore dispatches
 * this event (consumed by discovery, which reveals something); loops
 * receives it FIRST (higher load priority) so the strict gate can
 * swallow disallowed explores and the observation layer can charge +
 * capture allowed parked live-play ones. The queue's own explore
 * completions carry fromLoop and pass through untouched.
 *
 * Unlike clicks, explores never go into the queue from here: a queued click
 * on an undiscovered location or exit adds the explore itself.
 */
export function handleLoopExploreCompletedForLoops(eventData, propagationOptions) {
  const dispatcher = getLoopsModuleDispatcher();

  const passThrough = () => {
    if (dispatcher) {
      dispatcher.publishToNextModule(
        moduleInfo.name,
        'loop:exploreCompleted',
        eventData,
        { direction: 'up' }
      );
    }
  };

  if (!loopModeActive() || eventData?.fromLoop === true) {
    passThrough();
    return;
  }

  const regionName = eventData?.regionName;
  const verdict = loopStateSingleton.evaluateActionGate({
    kind: 'explore',
    regionName,
    eventName: 'loop:exploreCompleted',
    data: eventData,
  });
  if (verdict.allowed) {
    if (verdict.reason === 'parkedLivePlay') {
      loopStateSingleton.observeParkedLiveAction({ type: 'explore', regionName });
    }
    passThrough();
    return;
  }

  log('warn', `[LoopEvents] Gate blocked explore in ${regionName}: ${verdict.reason}`);
  publishClickIgnored({
    kind: 'explore',
    regionName,
    expectedRegion: verdict.expectedRegion ?? null,
    reason: verdict.reason,
    payload: {},
  });
}

// Test-only — reset module-scope state between cases. (Loop-mode active
// state lives on gameState now, so it isn't reset here.)
export function _testOnly_resetLoopEvents() {
  _eventBus = null;
}
