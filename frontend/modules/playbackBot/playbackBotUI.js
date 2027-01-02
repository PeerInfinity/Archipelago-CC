/**
 * Playback bot — remote control for the active substrate's playback
 * controller. The bot resolves the controller for the current region's
 * substrate via substrateRegistry and calls it directly (play / stop /
 * step / instant / reset / setRate / walkTo). Cross-region playback
 * is driven by the substrate's exit-cross → user:regionMove chain,
 * just as keyboard / click play would.
 *
 * The bot is substrate-agnostic above the controller boundary — it
 * builds a queue from sphereState's parsed sphere log and uses
 * PathFinder for inter-region routing. The panel wrapper is
 * responsible for injecting dependencies; the bot itself is a plain
 * widget exercised directly by tests.
 *
 * See docs/json/developer/procgen/playback-and-debugging.md.
 */

import { exitPassedBy } from '../loops/exitShut.js';
import { PlaybackControlBar } from '../shared/playbackControlBar.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { planRoute, isRestartStep, restartTargetFor } from '../procgenCore/restartRoute.js';
import { returnToMenu } from '../procgenCore/restartWarp.js';
import { creditsOfHop, eventFirstFinder, eventPathFinder, gameStateEventsOf, gameStatePlaceNames, isBreakStep } from '../procgenCore/eventRoute.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { createSnapshotInterface } from '../shared/snapshotInterface.js';
import { loopEventGoals } from './loopEventGoal.js';
import { LoopModeRunner } from './loopModeRunner.js';
import { DEFAULT_MANA_STRATEGY, MANA_STRATEGIES, MANA_STRATEGY_LABELS } from './loopDriver.js';
import { PlanAhead, heldIn, noMenuWorldOf } from './noMenuWorld.js';
import { WALK_ORDERS, WALK_ORDER_LABELS, chooseWalkTarget, frozenFindPath, hypotheticalFindPath, parseWalkOrder, rowMetaOf } from './walkOrder.js';
import { nearestReachable, reachableView, uncheckedLocations } from './reachableTargets.js';
import { ReachableChecker } from './reachableChecker.js';
import { routeEventsPlan } from './routeEvents.js';
import { planDiscoveryGoal } from './discoveryPlanner.js';
import { PanelFirst } from './panelFirst.js';
import { SetAside, asideWords, looksAt } from './setAside.js';
import { refusalMessage, REFUSAL } from '../client/core/checkGate.js';
import { isRegionReachable } from '../regionView/regionViewModel.js';
import { toldExitName, toldPlaceName } from '../discovery/nameGate.js';
import { planFromDiscoveryGoal, planFromRoute, shrinkPlan, emptyPlanPayload, samePlan } from './botPlan.js';

/** `text` with the place `name` told as the name gate allows (a planner's or controller's own words can hold it). */
const toldIn = (text, name) => {
    const told = toldPlaceName(name);
    return told === name || typeof text !== 'string' ? text : text.split(name).join(told);
};

/** The bot's status while the mystery page finishes the case (⚖ the maintainer 2026-12-16, 6fe0f68e). */
const FINISHING_STATUS = 'finishing the case on the mystery page';

const DEFAULT_RATE_HZ = 4;
// ⚖ (the maintainer 2026-12-04, 1e5b59ad / 9566248d) The bot's Step button: the shared bar's ⏯ read as play/pause, so the
// bot relabels its own button (the shared bar, and the Maze Room's, keep ⏯).
export const BOT_STEP_GLYPH = '▶|';
export const BOT_STEP_TITLE = 'Step: advance one move';
// LS key for the X1 maze collect policy. MAZE-ONLY and BOT-ONLY (S6):
// human keyboard play always collects. Values: 'never' (default) |
// 'always'. The default is what keeps existing playback byte-identical
// (X1-R3) — with 'never' the bot's queue behaviour is exactly what it
// was before X1, no detours, no extra walkTo commands.
//
// A mana-optimizing policy (decide per tile by which choice nets more
// mana) is a recorded FUTURE item, not built: it needs cost/benefit
// modelling and its own slice.
const LS_MAZE_COLLECT_KEY = 'playbackBot_mazeCollect';
// ⛓ LOOP MODE — what a loop does when its task is not affordable yet (⚖ the user: a setting). loopDriver.js.
const LS_MANA_STRATEGY_KEY = 'playbackBot_manaStrategy';
// ⛓ TARGET SOURCE — what the bot checks next: the sphere log's order (default), or ANY reachable location
// (reachableChecker.js; in Loop mode the Loop runner, one nearest location per loop).
const LS_TARGET_SOURCE_KEY = 'playbackBot_targetSource';
// ⛓ DISCOVERY (slice bot-discovery-mode; ⚖ the user 2026-11-30T02:26:21Z / 02:39:23Z) — `discovery` plays a world in
// discovery mode from ONLY what the bot has found: the logic of discovered locations and exits, and its inventory. It
// never reads the sphere log, the spoiler or an item placement (`discoveryPlanner.js` chooses; `_discoveryView` reads).
export const TARGET_SOURCES = Object.freeze({ sphere: 'sphere', reachable: 'reachable', discovery: 'discovery' });
const TARGET_SOURCE_LABELS = Object.freeze({
    sphere: 'Sphere log, in order',
    reachable: 'Any reachable location',
    discovery: 'Discovery: only what it has found',
});
// ⛓ WALK ORDER (bot-route-chooser) — which sphere-log row the WALK loop goes to next (walkOrder.js): the listed order
// (default — the walk loop's old code path, untouched), or the cheapest route by Restarts then region transitions.
const LS_WALK_ORDER_KEY = 'playbackBot_walkOrder';
// ⛓ ROUTE EVENTS (slice seedling-walk-route-events) — before a goal, walk to the game-state events the AP route collected
// earlier that the goal's room reads (routeEvents.js). OFF by default ('true' = on): OFF, the walk is byte-identical.
const LS_ROUTE_EVENTS_KEY = 'playbackBot_routeEvents';
// ⛓ LOG REASONING (ActionNodes AN-3a, design §7) — a substrate's own loop plan (`loopBot.planLoop`) explains every
// decision in lines: with this on they go to the log (`getLog()`) and the console. OFF by default ('true' = on); the
// status line shows each loop's reason either way.
const LS_LOG_REASONING_KEY = 'playbackBot_logReasoning';
export { WALK_ORDERS };
const COLLECT_NEVER = 'never';
const COLLECT_ALWAYS = 'always';
// Cap on how many dispatcher events to keep in the event log so the
// panel stays bounded across long sessions.
const DISPATCHER_LOG_CAP = 200;

/**
 * Build a Map<locationName, regionName> from stateManager's static
 * region data. Used by the bot to answer "which region does the next
 * sphere-log location live in?" without parsing names.
 *
 * `staticData.regions` is a Map<regionName, regionData> populated from
 * rules.json's per-player regions block; each regionData has a
 * `locations: [{ name, ... }]` array. Locations without a name are
 * skipped (defensive — shouldn't happen for a well-formed rules.json).
 *
 * Pure function — exported for testing.
 */
export function buildLocationIndex(staticData) {
    const index = new Map();
    const regions = staticData?.regions;
    if (!regions || typeof regions.entries !== 'function') return index;
    for (const [regionName, regionData] of regions.entries()) {
        const locations = regionData?.locations;
        if (!Array.isArray(locations)) continue;
        for (const loc of locations) {
            if (!loc?.name) continue;
            index.set(loc.name, regionName);
        }
    }
    return index;
}

/**
 * Flatten a sphere log into an ordered queue of locations the bot
 * should visit, in the order the AP fill assigned them.
 *
 * Consumes the parsed shape that `sphereState.getSphereData()`
 * returns (already filtered to state_update entries, already
 * scoped to the current player, already sorted by sphere index):
 *   [{ sphereIndex, fractionalIndex, locations: [name, ...], ... }]
 *
 * Locations whose region can't be resolved via the index are dropped
 * with no fanfare; the caller is expected to log if it cares (the
 * bot does, in its play loop).
 *
 * Pure function — exported for testing.
 *
 * ⛓ OBSTACLE EVENTS — `exclude` (a Set of location names) drops rows: the bot passes the slot's GAME-STATE events
 * (`event_kind: 'game_state'`, a saved obstacle's flag) and their credits (`gameStatePlaceNames`). The sphere log orders them like pickups, but walking to one
 * would break the obstacle EAGERLY: the game breaks it when a route passes through, or the route visits it first
 * when it needs it (`procgenCore/eventRoute.js`), and the runtime's collector checks it on the game's flag.
 *
 * Returns: [{ locationName, regionName, sphereIndex, fractionalIndex }, ...]
 *   sphereIndex / fractionalIndex are preserved verbatim so the bot's
 *   status line can show "Sphere 0.3 → ..." instead of just a queue
 *   index.
 */
export function buildSphereQueue(sphereData, locationIndex, { exclude = null } = {}) {
    const queue = [];
    if (!Array.isArray(sphereData)) return queue;
    if (!locationIndex || typeof locationIndex.get !== 'function') return queue;
    for (const entry of sphereData) {
        const locations = entry?.locations;
        if (!Array.isArray(locations)) continue;
        for (const locationName of locations) {
            // ⛓ OBSTACLE EVENTS — a game-state event is never a queue row (break before first use, never eager).
            if (exclude?.has(locationName)) continue;
            const regionName = locationIndex.get(locationName);
            if (!regionName) continue;
            queue.push({
                locationName,
                regionName,
                sphereIndex: entry.sphereIndex ?? null,
                fractionalIndex: entry.fractionalIndex ?? null,
            });
        }
    }
    return queue;
}

/**
 * Format a queue entry's sphere index for inclusion in the bot's
 * status line: "Sphere 0 → ", "Sphere 0.1 → ", or "" when the entry
 * has no sphere index. Trailing arrow + space is part of the prefix
 * so callers can do `${sphereTag}walking to ...` cleanly even when
 * the tag is absent.
 *
 * Pure helper — exported for testing.
 */
export function formatSphereTag(entry) {
    if (!entry || entry.sphereIndex == null) return '';
    const s = entry.sphereIndex;
    const f = entry.fractionalIndex;
    const idx = (f != null && f !== 0) ? `${s}.${f}` : `${s}`;
    return `Sphere ${idx} → `;
}

// Phase 1 of the playback-bot refactor moved active-instance tracking
// out of this widget and into the panel singleton (playbackBot/index.js's
// setActivePanel/getActivePanel). The bot itself is now a plain widget
// owned by PlaybackBotPanel; dispatcher receivers in playbackBot/index.js
// reach it via `getActivePanel()?.getBot()`.


/**
 * ⛓ WAVE-6 CONSUMER — the words a NAMED STOP adds for an `arrival-inside-solid` the bot does not escape: what the
 * refusal offered and why it was not taken (no Restart offer, `return_to_menu` off, or the entrance landed inside
 * twice), and the other arrivals by AP exit.
 */
export function escapeStopWords(escape, region, flag) {
    const solids = (escape?.solids ?? []).join(', ') || 'a solid';
    const others = (escape?.arrivals ?? []).map((a) => a.exit);
    const why = !escape?.restart ? 'the refusal offers no Restart'
        : !flag ? 'the way out is the Menu\'s Restart, and this slot does not declare return_to_menu'
            : 'the route landed inside it again after a Restart';
    return `arrival-inside-solid: the player's box in ${region ?? '?'} is inside ${solids} and no walk leaves it; `
        + `${why}${others.length ? `; other arrivals: ${others.join(', ')}` : ''}`;
}

/** The 'avoid-menu' order is making its plan, and that takes a moment. */
const PLANNING = 'planning the order…';
/** Why a click (or Manual walk-to) does not send the bot now. */
export const QUEUE_ACTIVE = 'sphere queue is active — press Stop first';
/** So often the player leaves by another door than the one they were sent to, before the bot takes it for out of reach (`_neverGetsTo`). */
const WRONG_DOORS = 2;
const exitKey = (region, exit, goal) => JSON.stringify([region, exit, goal]);
const passed = (goal) => `passed ${goal}`; // counted apart from the exits the player was sent to
const goalOf = (plan) => JSON.stringify([plan.kind, plan.regionName, plan.locationName ?? plan.exitName]);
/** Why something was put aside (`_putAside`), for the log. */
const NO_WAY_FROM_HERE = 'no way there from here', ONLY_PASSED = 'it only passes through this room', NO_TILE = 'the room has no tile for it';
const NOT_IN_LOOP_MODE = 'a click does not send the bot in Loop mode';

export class PlaybackBotUI {
    constructor({
        getSphereData,
        getStaticData = null,
        getRulesJson = null,
        pathFinder = null,
        stateManagerProxy = null,
        getActiveController = null,
        getPlayerId = null,
        restart = null,
        publish = null,
        getCurrentRegion = null,
        isLoopModeActive = null,
        loopRunnerDeps = null,
        checkAll = null,
        isConnected = null,
        discovery = null,
        publishPlan = null,
        mysteryPage = null,
        onStatusText = null,
    } = {}) {
        // ⛓ THE PANELS' BOT LINE (PANEL-CLICKS-1) — told the status line's text whenever it changes (`getStatusText`).
        this._onStatusText = onStatusText;
        this._toldStatusText = null;
        // ⛓ SENT BY A CLICK — `{ kind, name }` while the bot goes to what a panel's click named (`sendByClick`).
        this._clickWalk = null;

        // ⛓ THE MYSTERY PAGE (MYSTERY-BOT-PAGE-2) — `mysteryPage` is `{ caseOf(), solveQuestion(request),
        // finishCase(request), stopSolving() }` (the panel builds it on the mystery module; the two requests answer
        // true, or the words of their refusal). A world whose case is its slot's has its questions in a plain region:
        // the bot has the page solve each one and never checks it itself.
        this._mysteryPage = mysteryPage;
        // The location whose question the page was last asked for (by name, or through a controller that `asksPage`).
        this._pageAsked = null;
        // The request for the rest of the case, after the last check: `{visited}` while it is in flight; and whether
        // the page has finished the case.
        this._finishing = null;
        this._caseFinished = false;
        this._stops = 0;
        this._panelFirst = new PanelFirst(); // the game's panel, opened before the first walk in its room
        this._targetStands = false; // whether the target `_lastPublishedTarget` names was taken
        this._wholeWalk = false; // whether that target is a location in another part of the level (`_sendWholeWalk`)
        // ⛓ BOT PLAN (botPlan.js) — the plan the bot holds for its current goal (null = none), and the sink that
        // publishes it (`playbackBot:planUpdated`; the panel wires the eventBus). Display only: never read by a choice.
        this._plan = null;
        this._publishPlan = publishPlan;
        // ⛓ DISCOVERY — `discovery` is `{ isActive(), state(), ruleHolds(rule, locationName), contentSettings() }` (the panel builds
        // it): discovery mode on?, the discovery state (isRegionDiscovered / isLocationDiscovered / isExitDiscovered),
        // an access rule evaluated on the bot's own snapshot, and the two settings that make entering a region reveal
        // its contents. `_takenExits` ("region\0exit" → the region it led to) are the exits the bot traversed this run
        // (a landed move under the discovery source); reset() clears them, and a new world resets the bot.
        this._discovery = discovery;
        this._takenExits = new Map();
        this._discoveryGoals = [];
        this._discoveryPlan = null;
        // ⛓ DISCOVERY, FROM THE START — what the bot had at its last Restart for want of anything left (`_discoveryFromTheStart`),
        // or null; and that Restart while it waits for the leg (`_restartDeferred`).
        this._startedOverWith = null;
        this._startOverDeferred = null;
        // ⛓ DISCOVERY, CARRY ON — what it can't get to (`_putAside`); and the count of Stops when the last target was sent.
        this._aside = new SetAside();
        this._sentAtStop = -1;
        // ⛓ CONNECTED CHECKS (sdc-bot-connected-check) — `isConnected()` says the client is connected to a server. Then
        // a check is marked locally only when the server's RoomUpdate echoes it (measured, upstream 0.6.9: the bot's
        // flush answered 7 ms after the send, the echo arrived at +71 ms and the snapshot held it at +177 ms), so a
        // check missing from the flushed snapshot is AWAITED (`_awaitingServerCheck`), not refused. Offline: as before.
        this._isConnected = isConnected;
        this._awaitingServerCheck = null;
        // Checks whose flush has not answered (name → refused by the client meanwhile?).
        this._checksInFlight = new Map();
        // ⛓ TARGET SOURCE 'reachable', outside Loop mode — the checks are made directly, without walking: `checkAll(names)`
        // checks many in one worker pass and tells the server (the panel wires it), a single one is published like the
        // bot's other checks. Instant = everything reachable at once, else one at a time at the bot's Speed.
        this._checker = new ReachableChecker({
            view: () => this._reachableView(),
            choose: (locs) => this._pickReachable(locs),
            checkAll: (names) => checkAll?.(names),
            checkOne: (loc) => this._publish?.('user:locationCheck',
                { locationName: loc.name, regionName: loc.region, originator: 'PlaybackBot', fromBot: true }),
            flush: () => (this._plansAhead() ? this._planReachable() : this._flushSnapshot()),
            isConnected: () => this._connected(),
            blocked: () => (this._isLoopModeActive?.() ? 'stopped: Loop mode is on, press Play to play loops' : null),
            onStatus: (text) => { this._setStatus(text); this._render(); },
            onRunningChanged: () => this._syncControlBar(),
        });
        this._targetSource = loadTargetSourceFromLS();
        this._walkOrder = loadWalkOrderFromLS();
        // ⛓ WALK ORDER — the row a non-default order chose, kept until it is checked (the measured replay is sticky);
        // and the run's route metrics, shown on their own line (never in the transition log).
        this._chosen = null;
        // ⛓ AVOID THE MENU — the plan that order follows; the exit sent for one of its obstacles (`{goal, name, region, exit}`).
        this._ahead = new PlanAhead();
        this._aheadExit = null;
        this._routeStats = { restarts: 0, transitions: 0, legs: 0 };
        this._statsHead = null;
        // ⛓ LOOP MODE (loop-mode-bot S3) — in loop mode the bot plays by AUTHORING THE LOOPS QUEUE, one loop at a
        // time (LoopModeRunner over loopDriver.js); `loopRunnerDeps` is what the runner reads from the live game.
        this._loopRunnerDeps = loopRunnerDeps;
        this._loopRunner = null;
        this._manaStrategy = loadManaStrategyFromLS();
        // ⛓ DIRECT PLAY (loop-mode-bot S1) — a region with no substrate and no controller (a plain rules.json:
        // Adventure, any non-procgen preset without the Maze panel) is played straight through the dispatcher:
        // `publish(eventName, payload)` sends the bot's own user:locationCheck / user:regionMove, one per tick.
        // `getCurrentRegion` is gameState's — the AUTHORITY for where the player is (a gated move never lands,
        // so the event alone says nothing); `isLoopModeActive` keeps direct play out of loop mode, where only
        // the Loops queue may act honestly.
        this._publish = publish;
        this._getCurrentRegion = getCurrentRegion;
        this._isLoopModeActive = isLoopModeActive;
        this._directTimer = null;
        this._instantMode = false;
        // ⛓ RETURN TO MENU (procgenCore/restartRoute.js): the slot's player id (default '1') and the Menu panel's
        // Restart (`menuPanel.restart`, the button's own path). A route whose first step is RESTART calls it; the
        // bot never walks an edge for it.
        this._getPlayerId = getPlayerId;
        this._restart = restart;
        // `{from, target}` while a Restart the bot asked for has not yet landed past the restart target.
        this._restartPending = null;
        // ⛓ WALK IDENTITY (b) — a Restart DEFERRED until the controller's playing leg reached its end
        // (`settleBeforeRestart`): `{from, statusText}` while it waits; the token drops a wait a stop / reset / move outlived.
        this._restartDeferred = null;
        this._restartDeferToken = 0;
        // Every deferral that resolved (`{from, ended, timedOut, waitedMs}`), for readouts and rows.
        this._restartDeferrals = [];
        // ⛓ WAVE-6 CONSUMER — exits whose crossing LANDED INSIDE A SOLID (an `arrival-inside-solid` walk failure):
        // exit name → the refusal's other arrivals as AP exits. Every route avoids them (`planRoute`'s `avoid`).
        this._avoidExits = new Map();
        // The exits the room had no way to, each with its goal (`_restartForRefusedExit`): one Restart per pair and run.
        this._refusedExits = new Set();
        // ⛓ BACK AND FORTH — the exit the player was sent to last (`{region, name, goal}`), until they leave the room; how often
        // they left by another door instead, for each exit and goal; and what was checked and held then (`_wrongDoorCounts`).
        this._sentToExit = null;
        this._wrongDoors = new Map();
        this._wrongDoorsAt = null;
        // The regions the bot left on its way to open something first, each with that event and the goal (`_eventFirst`); and the
        // one it stands in now, until it leaves.
        this._errands = new Set();
        this._errandHere = null;
        // What the caller of the last `_publishWalkTo` wants then (`{goal, status, halt}`), or null; and the `walkTo` under way.
        this._orRestart = null;
        this._walkToCall = null;
        // The exit the last region move came through (`user:regionMove.exitName`), or null (a teleport / Restart).
        this._lastArrivalExit = null;
        // ⛓ WAVE-6 CONSUMER — escapes taken (`{from, exit, solids, at}`), for readouts and rows.
        this._escapes = [];
        // ⛓ OBSTACLE EVENTS — game-state event ITEMS a hop the bot took CREDITED (it passed through the obstacle at the
        // event's own cost, so the game breaks it on that walk): held for routing until the collector sees the flag.
        this._creditedEvents = new Set();
        // ⛓ ROPE GOAL — the event location a goal-first BREAK step (`_takeBreakStep`) or the discovery source
        // (`_publishNextDiscoveryGoal`) is walking to, until a snapshot
        // holds it checked (`onSnapshotUpdated`) or the bot publishes another target. null = no event awaited.
        this._pendingBreak = null;
        // ⛓ ROUTE EVENTS — the opt-in (LS), the slot's plan (goal → its route events; built with the queue), the
        // (goal, event) pairs given up this run (no route / rule not held / the walk to it failed), and the steps taken.
        this._routeEvents = loadRouteEventsFromLS();
        this._logReasoning = loadFlagFromLS(LS_LOG_REASONING_KEY);
        this._routeEventPlan = null;
        this._routeEventSkips = new Set();
        this._routeEventSteps = [];
        this._routeEventTarget = null;
        // The game-state event rows the queue left to the game (never walked eagerly), for readouts.
        this._leftToGame = [];
        this._getSphereData = getSphereData;
        this._getStaticData = getStaticData;
        // Returns the loaded rules.json (the panel caches it from
        // stateManager:rawJsonDataLoaded). Used by the default
        // _resolveController to look up per-region substrate via
        // preset_sidecars when picking the active controller.
        this._getRulesJson = getRulesJson;
        this._pathFinder = pathFinder;
        // Resolver for the active substrate's PlaybackController. If
        // not injected, defaults to looking up the current region's
        // substrate in the loaded rules.json's preset_sidecars and
        // querying substrateRegistry. Tests can inject a stub
        // controller without mocking the rules.json / registry stack.
        this._getActiveController = getActiveController;
        // Proxy handle used to flush pending worker snapshots before
        // cross-region path-finding. The bot's locationCheck handler
        // fires immediately after the dispatcher propagates the event,
        // but the stateManager worker applies the pickup asynchronously
        // — without a flush, findPathWithExits reads a snapshot that
        // doesn't yet reflect the just-collected key, and any region
        // gated on that key is dropped from the accessibility map.
        // Tests construct the bot without a proxy; the gate below
        // (`if (this._stateManagerProxy?.pingWorker)`) keeps them
        // synchronous in that case.
        this._stateManagerProxy = stateManagerProxy;
        this._rate = DEFAULT_RATE_HZ;
        this._element = null;
        this._statusEl = null;
        this._holdStopEl = null;   // ⛓ SHOW THE HOLD — the status's Stop
        this._controlBar = null;

        // Sphere-log queue + cursor + region tracking. Built lazily on
        // first play() so the bot can be constructed before the sphere
        // log / static data are available (e.g. mounted as part of a
        // presets-panel render before the user picks a preset).
        this._queue = null;
        this._cursor = 0;
        this._currentRegion = null;
        this._isActive = false;
        // Set of locationNames the bot has seen via user:locationCheck.
        // The bot's _advanceCursor uses this to skip queue entries that
        // were collected incidentally — i.e. picked up while walking
        // through a tile en route to a different head. Without this,
        // the second visit would silently no-op (stateManager already
        // marks the location checked, so the visualizer suppresses the
        // pickup event), and the cursor would stall.
        this._checkedSoFar = new Set();
        this._status = 'idle';
        this._walkNote = null;
        this._walkHold = null;
        // Append-only log of bot state transitions (one entry per
        // status change). _render paints the most-recent entries into
        // the widget so the user can scroll back through what the bot
        // decided across the run, instead of losing context as a
        // single-line status overwrites itself. Entries are also
        // deduped against the previous one so a repeat-walkTo (head
        // unchanged) doesn't spam the log.
        this._log = [];
        // Last walkTo target we asked for, as a `${kind}:${name}` sig.
        // Used to suppress redundant walkTo publishes when an event
        // arrives mid-leg (incidental pickup, etc.) and the head
        // hasn't changed.
        this._lastPublishedTarget = null;

        // X1 collect policy (maze-only, bot-only, default 'never').
        this._mazeCollect = loadMazeCollectFromLS();
        // Append-only log of dispatcher events the module received,
        // surfaced in the panel.
        this._dispatcherLog = [];

        // Manual cross-region walkTo target — set by walkToLocation,
        // cleared on arrival or by `_endSentWalk`. Re-dispatched on every
        // onRegionMove so a multi-region route finishes one exit at
        // a time.
        this._pendingManualTarget = null;
        this._manualTurn = 0; // the last ask for its next leg: an older one that still waits for the snapshot is dropped

        this._mount();
    }

    getElement() {
        return this._element;
    }

    destroy() {
        this._loopRunner?.stop();
        this._checker.stop();
        if (this._controlBar) this._controlBar.destroy();
        if (this._element?.parentNode) {
            this._element.parentNode.removeChild(this._element);
        }
        this._element = null;
    }

    // --- public controls ---
    // Each forwards as a `playback:command` event. The maze panel's
    // visualizer subscribes and drives the actual playback.
    //
    // play / step / instant also kick the bot's play loop: they ensure
    // the queue is built and publish a walkTo for the current head
    // before the underlying clock command, so the visualizer has a
    // target on the first tick.

    async play(rateHz = this._rate) {
        this._rate = rateHz;
        this._endSentWalk();    // a run takes over from a click and from a Manual walk-to
        this._forgetRefusedExits(); // not in step(): each Step is one more of the same run
        this._forgetErrands();
        if (this._usesReachable()) return this._inLoopMode() ? this._playLoops() : this._checkReachable();
        if (this._usesDiscovery()) return this._playDiscovery('play');
        if (this._inLoopMode()) return this._playLoops();
        this._syncCurrentRegion();
        this._ensureQueueBuilt();
        this._seedCheckedFromSnapshot();
        if (this._queue.length === 0) {
            // Thin-remote fallback: no sphere queue to drive, so we
            // just kick the visualizer's clock and let its greedy
            // mode (or whatever else the user has set up) handle the
            // walk. This preserves the bot's pre-Phase-3 role as a
            // pure remote control when the preset has no sphere log.
            this._setStatus('no sphere log');
            this._dispatchClock();
            this._render();
            return;
        }
        this._isActive = true;
        await this._clockAfter(this._publishNextWalkTo(), () => { if (this._isActive) this._dispatchClock(); });
    }

    /**
     * The clock, once `plan` is through: only when its target stands with the controller, sent now or before a Stop, and nobody
     * pressed Stop, and no new world came, meanwhile. A plan that sent none (a Restart, a direct move, a walk refused) leaves the clock alone:
     * a walker with a clock and no target plays by itself. The plan that follows starts it with its target (`_publishWalkTo`).
     */
    async _clockAfter(plan, start) {
        const stops = this._stops;
        await plan;
        if (stops === this._stops && this._lastPublishedTarget !== null && this._targetStands) start();
    }

    /** The clock command under the ☑ Instant box: 'instant' while it is ticked, else 'play' at the rate. */
    _dispatchClock() {
        this._dispatch(this._instantMode ? 'instant' : 'play', this._instantMode ? [] : [this._rate]);
    }

    /**
     * ⚖ (the maintainer 2026-12-04, ed08264e) The ☑ Instant box is the ONLY thing that turns Instant on or off: while it is
     * ticked, every leg runs at once, whether ▶ Play or ⏯ Step started it (sphere queue, discovery, direct play).
     * ▶, ⏯, ⏹, `reset()` and the Speed never clear it. It has no effect in Loop mode, and it is not
     * saved (it starts off, like the Speed). Takes effect from the next leg.
     */
    setInstant(on) {
        this._instantMode = !!on;
        if (this._instantCheckbox) this._instantCheckbox.checked = this._instantMode;
    }

    isInstant() { return this._instantMode === true; }

    stop() {
        // Pause without clearing the cursor — calling play() again
        // resumes from the same head.
        this._isActive = false;
        this._stops += 1;
        if (this._panelFirst.forget()) this._lastPublishedTarget = null; // it was never sent: Play asks for it again
        this._forgetRefusedExits();
        this._forgetErrands();
        this._orRestart = null;
        this._restartPending = null;
        this._dropRestartDeferral();
        if (this._directTimer) this._lastPublishedTarget = null; // it was never sent: Play asks for it again
        this._cancelDirectTimer();
        this._directOnce = false;
        this._loopRunner?.stop();
        this._checker.stop();
        this._endSentWalk({ arrived: true });
        if (this._status === QUEUE_ACTIVE || this._status === PLANNING) this._status = 'idle';
        this._setPlan(null);
        this._dispatch('stop');
        this._stopPage();
        this._syncControlBar();
        this._render(); // the refusal of a click goes from the screen too
    }

    async step() {
        this._endSentWalk();
        if (this._usesReachable()) return this._inLoopMode() ? this._playLoops({ once: true }) : this._checkOneReachable();
        if (this._usesDiscovery()) return this._playDiscovery('step');
        if (this._inLoopMode()) return this._playLoops({ once: true });
        this._syncCurrentRegion();
        this._ensureQueueBuilt();
        this._seedCheckedFromSnapshot();
        if (this._queue.length === 0) {
            this._dispatch('step');
            return;
        }
        // Awaited, as play() does: the walkTo is published after the
        // snapshot flush, and the step must not tick before it lands.
        // A direct-play step performs exactly one action.
        if (this._isPlainRegion()) {
            this._directOnce = true;
            this._lastPublishedTarget = null;
        }
        await this._clockAfter(this._publishNextWalkTo(), () => this._dispatch('step'));
    }

    /**
     * Tick the ☑ Instant box, then ▶ Play (a programmatic shortcut; the bar has no ⏭ for the bot). It never unticks.
     * Loop mode keeps the user's Loops speed settings (⚖): there it is Play.
     */
    async instant() {
        this.setInstant(true);
        return this.play();
    }

    /**
     * Everything back to a clean slate, for the app: a new world (`playbackBotPanel.js`), a checkpoint resume (`flashPanelUI.js`)
     * and the in-app tests call it. No button does (⚖ the maintainer 2026-12-26, 82082b34).
     */
    reset() {
        this._checker.stop();
        this._isActive = false;
        this._cursor = 0;
        this._checkedSoFar.clear();
        this._queue = null;             // rebuild from sphereData on next play
        this._lastPublishedTarget = null;
        this._currentRegion = null;
        this._status = 'idle';
        this._walkNote = null;
        this._walkHold = null;
        this._log = [];                 // start a fresh transition history
        this._endSentWalk();
        this._chosen = null;
        this._ahead.clear();
        this._aheadExit = null;
        this._routeStats = { restarts: 0, transitions: 0, legs: 0 };
        this._choiceTimings = null;
        this._statsHead = null;
        this._restartPending = null;
        this._dropRestartDeferral();
        this._restartDeferrals = [];
        this._avoidExits = new Map();
        this._forgetRefusedExits();
        this._forgetErrands();
        this._orRestart = null;
        this._lastArrivalExit = null;
        this._escapes = [];
        this._creditedEvents = new Set();
        this._pendingBreak = null;
        this._awaitingServerCheck = null;
        this._checksInFlight.clear();
        this._routeEventPlan = null;
        this._routeEventSkips = new Set();
        this._routeEventSteps = [];
        this._routeEventTarget = null;
        this._takenExits = new Map();
        this._discoveryGoals = [];
        this._discoveryPlan = null;
        this._setPlan(null);
        this._dispatcherLog = [];       // dispatcher event log is run-scoped
        this._cancelDirectTimer();
        this._directOnce = false;
        // ⚖ The ☑ Instant box stays as it is (only the box changes it).
        this._loopRunner?.stop();
        this._loopRunner = null;
        this._dispatch('reset');
        this._stops += 1;
        this._panelFirst.forget();
        if (this._finishing || this._pageAsked !== null) {
            this._finishing = null;     // before the stop: its end is nobody's to report
            this._pageAsked = null;
            this._mysteryPage?.stopSolving?.();
        }
        this._caseFinished = false;
        this._render();
    }

    setRate(rateHz) {
        this._rate = rateHz;
        this._dispatch('setRate', [rateHz]);
    }

    // --- public render hook ---
    // Called by the panel wrapper when sphere data changes so the
    // status line picks up the new "Sphere log loaded: N entries"
    // text without requiring the user to press a control first.
    refresh() { this._render(); }

    // --- public state accessors ---

    /** Does it play one loop after the other in Loop mode? Each new loop then gets a queue of its own. Not for a single Step. */
    playsLoops() { return this._isActive && !!this._loopRunner?.isActive(); }
    getStatus() { return this._panelWords() ?? this._status; }
    getCursor() { return this._cursor; }
    getQueueLength() { return this._queue?.length ?? 0; }
    getCurrentRegion() { return this._currentRegion; }
    isActive() { return this._isActive; }

    // Every write of the active flag reaches the control bar, so ⏹ Stop is enabled
    // (and ▶ Play disabled) exactly while the bot plays, whichever path ended the walk.
    get _isActive() { return this._active; }
    set _isActive(value) {
        this._active = !!value;
        this._syncControlBar();
    }

    // Every write of the goal reaches the control bar too: ⏹ Stop can be pressed while a Manual walk-to goes on over rooms.
    get _pendingManualTarget() { return this._manualTarget; }
    set _pendingManualTarget(target) {
        this._manualTarget = target;
        this._syncControlBar();
    }

    /**
     * ⏹ can be pressed while the sphere queue walks, a Loops run (a stepped loop included) is in flight or the reachable
     * checker runs, and while a click's walk or a Manual walk-to goes on; ▶ may take over from those two.
     */
    _syncControlBar() {
        if (!this._controlBar) return;
        const run = this._active || !!this._loopRunner?.isActive() || this._checker.isRunning();
        const sent = !!this._clickWalk || !!this._pendingManualTarget;
        this._controlBar.setRunning(run || sent);
        const play = this._controlBar.getElement?.()?.querySelector?.('.playback-control-bar-button-play');
        if (play && sent && !run) play.disabled = false;
    }
    getLog() { return this._log.slice(); }
    getDispatcherLog() { return this._dispatcherLog.slice(); }
    getCurrentHead() {
        if (this._ordersByCost()) return this._chosen && !this._checkedSoFar.has(this._chosen.locationName) ? { ...this._chosen } : null;
        if (!this._queue || this._cursor >= this._queue.length) return null;
        return { ...this._queue[this._cursor] };
    }

    /**
     * Append a dispatcher-log entry. Called by the module's
     * dispatcher receivers (in playbackBot/index.js) for every
     * inbound event. The bot only listens: every event goes on.
     */
    logDispatcherEvent(eventName, payload) {
        const entry = {
            timestamp: Date.now(),
            eventName,
            target: this._dispatcherLogTarget(eventName, payload),
        };
        this._dispatcherLog.push(entry);
        if (this._dispatcherLog.length > DISPATCHER_LOG_CAP) {
            this._dispatcherLog.splice(0, this._dispatcherLog.length - DISPATCHER_LOG_CAP);
        }
        this._render();
    }

    _dispatcherLogTarget(eventName, payload) {
        if (eventName === 'user:locationCheck' || eventName === 'system:locationCheck') {
            return toldPlaceName(payload?.locationName) ?? '?';
        }
        if (eventName === 'user:exitClicked') {
            return toldExitName(payload?.sourceRegion, payload?.exitName) ?? '?';
        }
        if (eventName === 'user:regionMove') {
            return toldPlaceName(payload?.targetRegion) ?? '?';
        }
        return '?';
    }

    // --- manual walkTo entry points ---

    /**
     * ⛓ "SEND THE BOT" (PANEL-CLICKS-1, ⚖ the maintainer 488d067e) — a click in a panel whose own setting sends the bot.
     * The bot goes to the place and checks (takes) only that, in a world without rooms too. The permission is for this
     * click: it ends when the bot arrives, refuses, is stopped or reset, when Loop mode goes on or a run starts, and
     * when a newer click replaces it. Nothing here publishes the click: the bot is asked.
     * @param {{ kind: 'location'|'exit', name: string, regionName?: string }} target
     * @returns {{ ok: true } | { ok: false, reason: string }}
     */
    sendByClick({ kind, name, regionName = null } = {}) {
        if (!name || (kind !== 'location' && kind !== 'exit')) return { ok: false, reason: 'invalid arguments' };
        const notNow = this._mayNotBeSent();
        if (notNow) {
            this._setStatus(notNow);    // only said: a run goes on untouched
            this._render();
            return { ok: false, reason: notNow };
        }
        const walking = this._clickWalk !== null;
        this._endClickWalk();
        this._syncCurrentRegion();
        // A location that is checked already: there is nothing to do there.
        const checked = kind === 'location' && (this._stateManagerProxy?.getLatestStateSnapshot?.()?.checkedLocations ?? []).includes(name);
        if (checked) {
            if (walking) this._dispatch('stop');
            this._status = 'idle';
            this._render();
            return { ok: false, reason: 'already-checked' };
        }
        const reason = this._clickRefusal(kind, name, regionName);
        if (reason) {
            if (walking) this._dispatch('stop');   // the older click's walk does not go on
            this._setStatus(reason);
            this._render();
            return { ok: false, reason };
        }
        this._lastPublishedTarget = null;   // the same click again is a new try
        this._clickWalk = { kind, name };
        this._syncControlBar();
        if (kind === 'location') this.walkToLocation(name);
        else this.walkToExit(name);
        return { ok: true };
    }

    /**
     * ⛓ May the bot be sent by a click NOW? null = yes, else the words of the refusal. The one place that decides.
     * ⚖ the maintainer 2026-12-20 (00059293-f202-84af-9b56-26a6301fabf2): never in Loop mode (the bot would act for no
     * mana), and not while it is in a run (sphere queue, discovery, the reachable checker or Loops).
     */
    _mayNotBeSent() {
        if (this._isLoopModeActive?.()) return NOT_IN_LOOP_MODE;
        return this._isActive || this._loopRunner?.isActive() || this._checker.isRunning() ? QUEUE_ACTIVE : null;
    }

    /** Why THIS place cannot be gone to (the state manager's own answer for a location, the rule for an exit), or null. */
    _clickRefusal(kind, name, regionName) {
        const snapshot = this._stateManagerProxy?.getLatestStateSnapshot?.() ?? null;
        const staticData = this._getStaticData?.() ?? null;
        if (!snapshot || !staticData) return null;
        if (kind === 'location') {
            // In a region that is not reachable the router says which way is missing.
            const region = regionName ?? buildLocationIndex(staticData).get(name);
            return snapshot.locationReachability?.[name] === 'unreachable' && isRegionReachable(snapshot, region)
                ? refusalMessage(name, REFUSAL.NOT_ACCESSIBLE) : null;
        }
        const here = this._currentRegion;
        const exit = regionName && regionName !== here ? null
            : staticData.regions?.get?.(here)?.exits?.find((e) => e?.name === name);
        if (!exit) return `error: ${here} has no exit "${name}" in the static data`;
        let open = !exit.access_rule;
        try { open = open || evaluateRule(exit.access_rule, createSnapshotInterface(snapshot, staticData)) === true; } catch { open = false; }
        return open ? null : `the exit "${name}" is locked`;
    }

    /** The click's walk is over: its permission, its route and its pending step go. `arrived`: the status goes idle. */
    _endClickWalk({ arrived = false } = {}) {
        if (this._clickWalk) this._dropSentWalk(arrived);
    }

    /**
     * The player ends whatever walk the bot was sent on, a click's or a Manual walk-to (⚖ the maintainer 2026-12-26,
     * 77c8ce18): Stop, Play, Step, Loop mode going on, another target source, a new world. True when there was one.
     * A Manual walk-to has no goal left once its last stretch is sent: the walk in that room is the room's own.
     */
    _endSentWalk({ arrived = false } = {}) {
        if (!this._clickWalk && !this._pendingManualTarget) return false;
        if (!this._clickWalk) this._dropRestartDeferral();   // a Restart that waits was this walk's
        this._dropSentWalk(arrived);
        return true;
    }

    _dropSentWalk(arrived) {
        this._orRestart = null;
        this._clickWalk = null;
        this._pendingManualTarget = null;
        this._pendingBreak = null;
        this._lastPublishedTarget = null;
        if (!this._isActive) this._cancelDirectTimer();
        if (arrived) this._status = 'idle';
    }

    /** Is the bot waiting for what happens to the check of `name`? */
    _waitsFor(name) {
        return this._walking() || (this._clickWalk?.kind === 'location' && this._clickWalk.name === name);
    }

    /** `gameState:loopModeChanged`. */
    onLoopModeChanged(active) {
        if (!active && this._status === NOT_IN_LOOP_MODE) {
            this._status = 'idle';
            this._render();
        }
        if (!active || !this._endSentWalk({ arrived: true })) return;
        this._dispatch('stop');
        this._render();
    }

    /** What the status line says, or null while the bot has nothing to say (the idle line is the panel's own). */
    getStatusText() {
        const waits = this._panelWords();
        if (waits) return waits;
        if (!this._status || this._status === 'idle') return null;
        return this._walkNote ? `${this._status} — ${this._walkNote}` : this._status;
    }

    /**
     * Route the bot to a specific named location. Bypasses the queue cursor.
     *
     * Stores the target as `_pendingManualTarget` so that if the
     * location lives in a different region, the bot can route
     * through intermediate regions one exit at a time, retrying
     * after each onRegionMove arrival until the target region is
     * reached.
     */
    walkToLocation(name) {
        if (!name) return;
        this._forgetRefusedExits();
        this._forgetErrands();
        this._pendingManualTarget = { kind: 'location', name };
        this._dispatchPendingManualTarget();
    }

    /**
     * Route the bot through a specific named exit of the CURRENT
     * region. Cross-region exit routing isn't supported here — the
     * regular sphere queue already does that.
     */
    walkToExit(name) {
        if (!name) return;
        this._pendingManualTarget = null;
        // The status first: what the walk answers at once (a refusal) must stay.
        this._setStatus(`routing via "${toldExitName(this._currentRegion, name)}"`);
        this._publishWalkTo({ kind: 'exit', name, only: true }); // the player named this exit: no other one will do
        this._render();
    }

    /**
     * Resolve the pending manual target into a single-leg walkTo
     * (direct if same region, exit-step if cross-region). Called on
     * initial walkToLocation / walkToTile and again on every
     * onRegionMove so multi-region routes finish without the user
     * having to re-click. Handles both `kind: 'location'` and
     * `kind: 'tile'` targets — the only difference is how the
     * destination region is determined and what gets published as
     * the final leg.
     */
    async _dispatchPendingManualTarget({ afterMove = false } = {}) {
        const target = this._pendingManualTarget;
        if (!target) return;
        if (target.kind !== 'location' && target.kind !== 'tile') return;

        let targetRegion;
        if (target.kind === 'location') {
            // Find which region the location lives in via the same
            // location-index used by the sphere queue.
            const staticData = this._getStaticData?.();
            const idx = staticData ? buildLocationIndex(staticData) : null;
            targetRegion = idx?.get(target.name) ?? null;
        } else {
            targetRegion = target.region;
        }

        const turn = ++this._manualTurn;
        // Same region (or unknown — fall through and let the visualizer fail loudly if the target doesn't resolve).
        const inItsRegion = () => !targetRegion || targetRegion === this._currentRegion;
        // The next leg is planned from the flushed snapshot (see _publishNextWalkTo for why). ⛓ After a room change the last one is
        // too: the change is told in the middle of the step that made it, and a walker that takes its next target there can lose it
        // when that step ends (the maze's NES view under Instant; ⚖ the maintainer 2026-12-29, 3a7db6e3).
        if (afterMove || !inItsRegion()) {
            const flush = this._flushSnapshot();
            if (flush) await flush;
            // Stopped, a newer target, or the player is in another room by now (that move asked again) during the flush.
            if (this._pendingManualTarget !== target || turn !== this._manualTurn) return;
        }
        if (inItsRegion()) {
            if (target.kind === 'location') {
                this._setStatus(`walking to "${toldPlaceName(target.name)}"`);
                this._publishWalkTo({ kind: 'location', name: target.name });
            } else {
                this._setStatus(`walking to (${toldPlaceName(targetRegion ?? this._currentRegion ?? '?')} ${target.x},${target.y})`);
                this._publishWalkTo({
                    kind: 'tile', region: targetRegion ?? this._currentRegion,
                    x: target.x, y: target.y,
                });
            }
            this._pendingManualTarget = null; // arrival ends the route
            this._render();
            return;
        }
        // _pendingManualTarget stays set; onRegionMove re-enters this method after the bot crosses, picking the next leg.
        // A Manual walk-to never moves the player in a plain region: there a Restart would only empty the path.
        const { route: path, why } = this._planRoute(this._currentRegion, targetRegion, null, JSON.stringify(target), this._clickWalk ? this._mayRestart() : this._escapeFlag());
        if (!path) {
            this._setStatus(`error: ${toldIn(why, targetRegion)}`);
            this._pendingManualTarget = null;
            this._render();
            return;
        }
        const dest = target.kind === 'location'
            ? `"${toldPlaceName(target.name)}"`
            : `(${toldPlaceName(targetRegion)} ${target.x},${target.y})`;
        // The target stays pending: the arrival past the restart target re-enters this method.
        const restart = { status: `restarting (no walk from ${this._currentRegion}) → ${dest}`, halt: () => { this._pendingManualTarget = null; } };
        if (isRestartStep(path.steps[1])) {
            if (!this._takeRestart(restart.status, restart.halt)) restart.halt();
            this._render();
            return;
        }
        if (isBreakStep(path.steps[1])) {
            // ⛓ OBSTACLE EVENTS — the route needs an obstacle broken first: walk to it (the target stays pending).
            this._takeBreakStep(path.steps[1], dest);
            this._render();
            return;
        }
        const nextExit = path.steps[1].exitUsed;
        if (!nextExit) {
            this._setStatus(`error: PathFinder returned no exit (${this._currentRegion} → ${toldPlaceName(targetRegion)})`);
            this._pendingManualTarget = null;
            this._render();
            return;
        }
        // The target stays pending: a later crossing asks again.
        if (target.kind === 'location' && this._sendWholeWalk(target.name, `walking to "${toldPlaceName(target.name)}"`)) {
            this._render();
            return;
        }
        this._noteHopCredits(path.steps[1]);
        this._setStatus(`routing via "${toldExitName(this._currentRegion, nextExit)}" → ${dest}`);
        // A click goes back the way the route does, a Manual walk-to doesn't: it never moves the player in a plain region.
        this._publishWalkTo({ kind: 'exit', name: nextExit }, {
            orRestart: { ...restart, goal: JSON.stringify(target) }, to: this._clickWalk ? path.steps[1].region : null,
        });
        this._render();
    }

    /**
     * Manual walkTo by tile coordinate. Used by the panel's
     * region-picker + (x, y) input. Returns { ok: false, reason }
     * for invalid args or while the sphere queue is active;
     * otherwise stores the target and returns { ok: true }.
     *
     * If the target region matches the current region, the tile
     * walkTo is published immediately and the visualizer takes over.
     * If different, the target is held as `_pendingManualTarget`
     * and routed through one exit per region transition (mirroring
     * walkToLocation's cross-region logic), retrying on each
     * onRegionMove until the destination region is reached.
     *
     * Tile reachability inside a region is left to the visualizer
     * (which knows tile-level geometry) — it surfaces a blocked-step
     * entry in its log if the tile can't be reached.
     */
    walkToTile(regionName, x, y) {
        if (!regionName || !Number.isFinite(x) || !Number.isFinite(y)) {
            return { ok: false, reason: 'invalid arguments' };
        }
        if (this._isActive) {
            return { ok: false, reason: QUEUE_ACTIVE };
        }
        this._forgetRefusedExits();
        this._forgetErrands();
        this._pendingManualTarget = { kind: 'tile', region: regionName, x, y };
        this._dispatchPendingManualTarget();
        return { ok: true };
    }

    /**
     * Set the bot's current status string AND append a corresponding
     * entry to the log. Deduped against the previous entry's text so
     * mid-leg events that don't change anything don't spam the log.
     * Pure state mutation — caller still has to _render().
     */
    _setStatus(text) {
        this._status = text;
        if (this._log.length === 0 || this._log[this._log.length - 1] !== text) {
            this._log.push(text);
        }
        // Every refusal of the bot starts with one of these words: it ends the walk a click asked for.
        if (/^(error|blocked|waiting): /.test(text)) this._endClickWalk();
    }

    // --- dispatcher event handlers ---
    // The presets module's register() wires user:locationCheck /
    // user:regionMove to forward here via getActiveBot(). The handlers
    // are also called directly by tests, so the wiring side is
    // independently verifiable.

    onLocationCheck(data) {
        const name = data?.locationName;
        if (!name) return;
        // ⛓ BLOCKED EVENTS (loop-mode-bot S1) — a user:locationCheck is a REQUEST: the loop-mode action gate (or the
        // worker, for an inaccessible location) can refuse it after the bot heard it. The bot used to count it
        // anyway and move its cursor past a location that was never checked (the JtA investigation, 2026-10-11:
        // "8/23" with nothing checked). With a snapshot to ask, the check counts only once the snapshot holds it.
        const proxy = this._stateManagerProxy;
        if (proxy?.pingWorker && proxy?.getLatestStateSnapshot) {
            // The client's connected refusal of THIS event (client:locationCheckRefused) comes after this call — its
            // logic gate answers after an await — so it is noted against the in-flight check (onLocationCheckRefused).
            this._checksInFlight.set(name, false);
            this._flushSnapshot().then(() => {
                const refused = this._checksInFlight.get(name) === true;
                this._checksInFlight.delete(name);
                const checked = proxy.getLatestStateSnapshot()?.checkedLocations;
                if (Array.isArray(checked) && !checked.includes(name)) {
                    // ⛓ CONNECTED CHECKS — sent, not yet echoed: wait for the snapshot that holds it (onSnapshotUpdated)
                    // unless the client refused it (then it never lands: blocked, as offline).
                    if (this._connected() && !refused) {
                        this._awaitingServerCheck = name;
                        if (this._waitsFor(name)) {
                            this._setStatus(`waiting for the server to confirm the check of "${toldPlaceName(name)}"`);
                            this._render();
                        }
                        return;
                    }
                    if (this._waitsFor(name)) {
                        this._setStatus(`blocked: the check of "${toldPlaceName(name)}" did not land`);
                        this._render();
                    }
                    return;
                }
                this._acceptLocationCheck(name);
            });
            return;
        }
        this._acceptLocationCheck(name);
    }

    /** ⛓ CONNECTED CHECKS — whether the client is connected to a server (false when no predicate is wired). */
    _connected() {
        try {
            return !!this._isConnected?.();
        } catch (_e) {
            return false;
        }
    }

    /**
     * ⛓ CONNECTED CHECKS — `client:locationCheckRefused`: the connected logic gate refused a check, so nothing was
     * sent and it never lands. An awaited check parks the bot as offline's refusal does; one whose flush has not
     * answered yet is marked for it (onLocationCheck reads `_checksInFlight`). Any other refusal (a user click the
     * bot never sent) is not the bot's.
     */
    onLocationCheckRefused(data) {
        const name = data?.locationName;
        if (!name) return;
        if (this._awaitingServerCheck === name) {
            this._awaitingServerCheck = null;
            if (this._waitsFor(name)) {
                this._setStatus(`blocked: the check of "${toldPlaceName(name)}" did not land`);
                this._render();
            }
            return;
        }
        if (this._checksInFlight.has(name)) this._checksInFlight.set(name, true);
    }

    _acceptLocationCheck(name) {
        if (this._awaitingServerCheck === name) this._awaitingServerCheck = null;
        this._checkedSoFar.add(name);
        // If this matches the pending manual target, the route is
        // complete — clear it.
        if (this._pendingManualTarget?.name === name) {
            this._pendingManualTarget = null;
        }
        if (this._clickWalk?.kind === 'location' && this._clickWalk.name === name) this._endClickWalk({ arrived: true });
        // ⛓ BOT PLAN — the goal's check landed: the plan is done. A walk replans below (replacing it); else it clears.
        const head = this._plan?.path?.[0];
        if (head?.type === 'locationCheck' && head.locationName === name && !this._walking()) this._setPlan(null);
        if (this._walking()) this._publishNextWalkTo();
        this._render();
    }

    onRegionMove(data) {
        const target = data?.targetRegion;
        // ⛓ BLOCKED EVENTS (loop-mode-bot S1) — gameState moves the player synchronously inside the dispatcher chain
        // the bot's receiver forwards on BEFORE calling here, so a move the gate swallowed has left the player where
        // it was. Then nothing happened: keep the region and the cursor (the bot used to report "in" a region the
        // player never reached).
        const actual = this._getCurrentRegion?.() ?? null;
        if (target && actual && actual !== target) {
            if (this._walking() || this._clickWalk) {
                this._setStatus(`blocked: the move to ${toldPlaceName(target)} did not land (still in ${actual})`);
                this._render();
            }
            return;
        }
        // ⛓ WALK IDENTITY (b) — the leg moved the player while a Restart waited on it: the route is re-planned from here.
        if (target && this._restartDeferred && target !== this._restartDeferred.from) this._dropRestartDeferral();
        if (target) {
            // When the new region's substrate differs from the previous
            // region's, the previous substrate's controller would
            // otherwise keep its clock ticking idle indefinitely (no
            // events tell it to stop). Explicitly stop it on the way
            // out so the only running clock is the active substrate's.
            const prevSubstrate = this._resolveSubstrateId(this._currentRegion);
            if (this._walking() && this._currentRegion && target !== this._currentRegion) this._routeStats.transitions += 1;
            // ⛓ DISCOVERY — a landed move through a named exit: the bot has now TAKEN it, and knows where it leads.
            // A way back that the bot took itself (a click's walk) is no exit of that region.
            if (this._usesDiscovery() && typeof data?.exitName === 'string' && data.exitName && data?.sourceRegion
                && !(data.fromBot && this._isWayBack(data.sourceRegion, data.exitName, target))) {
                this._noteExitTaken(data.sourceRegion, data.exitName, target);
                // Sent to one exit, the room's walker can take another one to the same place, where that one is out of reach
                // (⚖ the maintainer 2026-12-26, 0c3a66a1). Then the one it was sent to counts as taken too, or it is chosen for ever.
                const sent = this._isActive && this._lastPublishedTarget !== null ? this._shownTarget : null;
                // Passing a region, the player was sent to no exit there: the plan's own is the one.
                const meant = sent?.target.kind === 'exit' && sent.region === data.sourceRegion ? { region: sent.region, name: sent.target.name }
                    : this._sentToExit ? null : this._passedStep();
                if (meant && this._exitTargetRegion(meant.region, meant.name) === target) this._noteExitTaken(meant.region, meant.name, target);
            }
            this._noteDoorTaken(target, data?.exitName);
            const fromRegion = this._currentRegion;
            this._currentRegion = target;
            if (target !== fromRegion) { this._errandHere = null; this._panelFirst.forget(); }
            // One walk to the location goes over lines nobody sent it to: each is credited as it is crossed.
            // Not for Discovery: the events are read off the rules JSON, which holds the placements.
            if (this._wholeWalk && !this._shownTarget?.target.discovery && (this._walking() || this._clickWalk) && fromRegion && target !== fromRegion && data?.exitName) {
                this._noteHopCredits({ region: target, exitUsed: data.exitName }, fromRegion);
            }
            // The same region again, its room loaded anew: a controller that answers `hasGoal` says whether the walk asked
            // for there is over. Then it is asked for again (`_publishWalkTo` drops a repeated target).
            // Another region: the target asked for in the last one is over, also when the player comes back before the next plan.
            if (target !== fromRegion || this._resolveController()?.hasGoal?.(target) === false) this._lastPublishedTarget = null;
            // ⛓ BOT PLAN — a landed hop leaves the plan (the replan that follows replaces it).
            if (this._plan) {
                this._setPlan(shrinkPlan(this._plan, {
                    sourceRegion: data?.sourceRegion ?? fromRegion, targetRegion: target,
                    exitName: typeof data?.exitName === 'string' && data.exitName ? data.exitName : null,
                }));
            }
            this._lastArrivalExit = typeof data?.exitName === 'string' && data.exitName ? data.exitName : null;
            const newSubstrate = this._resolveSubstrateId(target);
            if (prevSubstrate && prevSubstrate !== newSubstrate) {
                substrateRegistry.get(prevSubstrate)?.getPlaybackController?.()?.stop?.();
            }
        }
        // ⛓ RETURN TO MENU — the Restart the bot asked for: its reset move lands on the restart target (`Menu`) and
        // the start hop carries the player on (procgenPlayer.retakeStartHop; the Seedling glue warps the game to
        // seedlingStartSpawn). Plan nothing ON the restart target — route on from the arrival past it; when no hop comes,
        // `_goOnFromTheMenu` does once the Restart is over.
        if (this._restartPending && target) {
            if (target === this._restartPending.target) {
                if (!this._hasNoRooms()) this._setStatus(`restarted at ${target} — waiting for the start hop`); // no hop comes there
                this._render();
                return;
            }
            this._restartPending = null;
        }
        if (this._clickWalk?.kind === 'exit') this._endClickWalk({ arrived: true });
        if (this._walking()) this._publishNextWalkTo();
        // Manual cross-region routes are progressed one exit at a
        // time; re-dispatch the pending target now that the bot is
        // in a new region (it'll either walk to the location or
        // route through the next exit).
        if (this._pendingManualTarget) this._dispatchPendingManualTarget({ afterMove: true });
        this._render();
    }

    /** The player was put into `region` without a move (Trim Path, the calculator's Clear): as after a move, on from there. */
    onRegionSet(region) {
        if (region && this._currentRegion && region !== this._currentRegion) this.onRegionMove({ targetRegion: region });
    }

    // --- play loop ---

    _ensureQueueBuilt() {
        if (this._queue?.length) return;
        const staticData = this._getStaticData?.();
        const sphereData = this._getSphereData?.();
        // ⛓ An empty list is made anew once there is something else to make it from: a world's sphere log arrives after
        //   the world. From the same objects it stays (`_pickReachable` asks at every pick): this rests on a NEW array and new
        //   static data at each load; one filled in place later would not be seen.
        if (this._queue && this._queueFrom[0] === staticData && this._queueFrom[1] === sphereData) return;
        this._queueFrom = [staticData, sphereData];
        if (!staticData || !Array.isArray(sphereData)) {
            this._queue = [];
            return;
        }
        const idx = buildLocationIndex(staticData);
        const rules = this._getRulesJson?.() ?? null;
        const playerId = String(this._getPlayerId?.() ?? '1');
        // ⛓ Every place of an event is left out, its credits too: a credit is checked with its event, so a walk back to
        //   one would wait for a check that never comes. `_leftToGame` names each event once, by its own location.
        this._queue = buildSphereQueue(sphereData, idx, { exclude: gameStatePlaceNames(rules?.regions?.[playerId]) });
        const events = new Set(gameStateEventsOf(rules, playerId).map((e) => e.name));
        this._rowMeta = null;
        this._chosen = null;
        this._ahead.clear();
        this._leftToGame = sphereData.flatMap((e) => (e?.locations ?? []).filter((n) => events.has(n)));
        this._routeEventPlan = null;
        this._cursor = 0;
        this._lastPublishedTarget = null;
    }

    /**
     * Merge the stateManager snapshot's checked locations into
     * `_checkedSoFar`. The observed-event set only covers checks the
     * bot SAW — but checks can land before the panel's deferred init
     * wires the dispatcher receivers, and auto-playing substrates
     * (bounce collects on-column pickups from the moment its iframe
     * boots) check locations long before the user presses Play.
     * Without this seed the cursor would walk to an already-checked
     * location and stall forever: the substrate suppresses the
     * duplicate pickup, so no locationCheck event ever advances it.
     * Called at the play/step/instant entry points; mid-run checks
     * arrive through the normal event path.
     */
    /** True while the bot walks the sphere queue itself (not while the Loop runner plays loops). */
    _walking() {
        return this._isActive && !this._loopRunner?.isActive();
    }

    /** Loop mode, and the panel gave the bot what the Loop runner needs. */
    _inLoopMode() {
        return !!this._loopRunnerDeps && !!this._isLoopModeActive?.();
    }

    getTargetSource() { return this._targetSource; }

    /**
     * Switch what the bot checks next. Whatever runs stops first: two sources never run together. A Manual walk-to ends too.
     */
    setTargetSource(source) {
        if (!Object.values(TARGET_SOURCES).includes(source) || source === this._targetSource) return;
        if (source === TARGET_SOURCES.discovery && !this._discovery) return; // the panel wired no discovery state
        if (this._isActive || this._loopRunner?.isActive() || this._checker.isRunning()
            || (this._pendingManualTarget && !this._clickWalk)) this.stop();
        this._forgetRefusedExits();
        this._loopRunner?.forgetPutAside();
        this._setPlan(null);
        this._targetSource = source;
        this._ahead.clear();
        saveTargetSourceToLS(source);
        if (this._targetSourceSelect) this._targetSourceSelect.value = source;
        if (this._walkOrderSelect) this._walkOrderSelect.disabled = !this._usesWalkOrder(source);
        this._status = 'idle';
        this._render();
    }

    getWalkOrder() { return this._walkOrder; }

    /** Walk order applies to the sphere log and to the 'reachable' source's single checks. */
    _usesWalkOrder(source) {
        return source === TARGET_SOURCES.sphere || source === TARGET_SOURCES.reachable;
    }

    /**
     * ⛓ WALK ORDER — which sphere-log row the walk loop goes to next (`walkOrder.js`), and which reachable location
     * the 'reachable' source checks next (read at every check). A running walk stops first, as `setTargetSource` does;
     * the next Play chooses afresh. Loop mode keeps its own order whatever this says.
     */
    setWalkOrder(order) {
        if (!Object.values(WALK_ORDERS).includes(order) || order === this._walkOrder) return;
        if (this._isActive && !this._loopRunner?.isActive()) this.stop();
        this._walkOrder = order;
        this._chosen = null;
        this._ahead.clear();
        saveWalkOrderToLS(order);
        if (this._walkOrderSelect) this._walkOrderSelect.value = order;
        this._render();
    }

    /** ⛓ ROUTE EVENTS — is the step on (the opt-in; OFF by default)? */
    getRouteEvents() { return this._routeEvents; }

    /**
     * ⛓ ROUTE EVENTS — turn the step on or off (persisted). A running walk keeps going: the next re-plan reads it.
     */
    setRouteEvents(on) {
        this._routeEvents = on === true;
        saveRouteEventsToLS(this._routeEvents);
        if (this._routeEventsCheckbox) this._routeEventsCheckbox.checked = this._routeEvents;
        this._render();
        return this._routeEvents;
    }

    /** ⛓ LOG REASONING — are a substrate plan's reasoning lines logged (and printed to the console)? */
    getLogReasoning() { return this._logReasoning; }

    /** ⛓ LOG REASONING — turn it on or off (persisted). */
    setLogReasoning(on) {
        this._logReasoning = on === true;
        saveFlagToLS(LS_LOG_REASONING_KEY, this._logReasoning);
        if (this._logReasoningCheckbox) this._logReasoningCheckbox.checked = this._logReasoning;
        this._render();
        return this._logReasoning;
    }

    /** A substrate plan's reasoning lines (the loop runner's `onReasoning`): to the log and the console when on. */
    _onReasoning(lines) {
        if (!this._logReasoning) return;
        for (const line of lines) {
            this._log.push(line);
            console.log(`[playbackBot] ${line}`);
        }
    }

    /** ⛓ ROUTE EVENTS — the steps taken this run (`{goal, event, eventId, how}`) and the pairs given up (`goal|event`). */
    getRouteEventState() {
        return { on: this._routeEvents, steps: this._routeEventSteps.map((s) => ({ ...s })), skipped: [...this._routeEventSkips] };
    }

    /** The run's route metrics: Restarts taken, region transitions walked, legs (targets) begun. */
    getRouteStats() { return { ...this._routeStats }; }

    /**
     * ⛓ POCKET-ITEM cost (bot-route-chooser-2a) — the walk-order choices made since the last reset (sticky picks are
     * not choices), their total and slowest wall time in ms, and how many hypothetical states they built.
     */
    getChoiceTimings() { return { ...(this._choiceTimings ?? { choices: 0, totalMs: 0, maxMs: 0, hypotheticals: 0 }) }; }

    /** A non-default walk order is in force (the walk loop's sphere source only). */
    _ordersByCost() {
        return this._walkOrder !== WALK_ORDERS.inOrder && this._targetSource === TARGET_SOURCES.sphere;
    }

    /**
     * ⛓ WALK ORDER — the next target by route cost: the row chosen earlier while it is unchecked (sticky), else
     * `chooseWalkTarget` over the queue, priced by `planRoute` on ONE accessibility map of the flushed snapshot.
     */
    _chooseByCost() {
        if (this._chosen && !this._checkedSoFar.has(this._chosen.locationName)) return this._chosen;
        this._chosen = null;
        if (!this._queue.some((e) => !this._checkedSoFar.has(e.locationName))) return null;
        this._chosen = this._walkOrder === WALK_ORDERS.avoidMenu ? this._plannedRow() : this._pickByWalkOrder(this._queue, this._checkedSoFar);
        return this._chosen;
    }

    // --- ⛓ AVOID THE MENU (noMenuOrder.js, noMenuWorld.js) ---

    /** The order that plans the whole game ahead is in force. Discovery and Loop mode never ask it. */
    _plansAhead() {
        return this._walkOrder === WALK_ORDERS.avoidMenu && this._usesWalkOrder(this._targetSource) && !this._isLoopModeActive?.();
    }

    /** How many plans the 'avoid-menu' order made, the time they took, and the obstacles it gave up. */
    getPlanTimings() { return this._ahead.timings(); }

    /** The plan's next place; where it has none, the first open row in listed order, as the default order takes. */
    _plannedRow() {
        const open = this._queue.filter((e) => !this._checkedSoFar.has(e.locationName));
        const name = this._ahead.place(this._checkedSoFar, new Set(open.map((e) => e.locationName)));
        return open.find((e) => e.locationName === name) ?? open[0];
    }

    /** What `PlanAhead` compares with its plan, or null without a world. */
    _aheadState() {
        const snapshot = this._stateManagerProxy?.getLatestStateSnapshot?.() ?? null;
        if (!snapshot || !this._getStaticData?.()?.regions || !this._currentRegion) return null;
        const playerId = String(this._getPlayerId?.() ?? '1');
        return { here: this._currentRegion, held: heldIn(snapshot, playerId, this._creditedEvents),
            checked: new Set([...this._checkedSoFar, ...(snapshot.checkedLocations ?? [])]) };
    }

    /** Make a plan for `state`, over the places `among`. false: dropped (a Stop, another world or order, a move meanwhile). */
    async _makePlan(state, among, { stays }) {
        const rules = this._getRulesJson?.() ?? null;
        const stops = this._stops;
        const order = this._walkOrder;
        let made;
        try {
            made = await this._ahead.make(state, noMenuWorldOf({
                rules,
                playerId: String(this._getPlayerId?.() ?? '1'),
                staticData: this._getStaticData(),
                snapshot: this._stateManagerProxy.getLatestStateSnapshot(),
                here: state.here,
                mayRestart: this._mayRestart(),
                twoWay: this._stateManagerProxy.getEffectiveBidirectionalSetting?.()?.assumeBidirectional === true,
                checked: state.checked,
                credited: this._creditedEvents,
                among,
            }), {
                alive: () => stops === this._stops && order === this._walkOrder && rules === (this._getRulesJson?.() ?? null)
                    && (!stays || this._currentRegion === state.here),
                waiting: () => { this._setStatus(PLANNING); this._render(); },
            });
        } catch (e) { // ⛔ not thrown on: the walk would stand still without a word
            this._ahead.giveUp(state);
            this._log.push(`no planned order from ${state.here}, the listed one goes on: ${e?.message ?? e}`);
            made = true;
        }
        if (made) this._chosen = null;
        return made;
    }

    /** The sphere walk's plan, made again where the game is not as it expects. false: this walk is over, another one goes on. */
    async _planWalk() {
        this._seedCheckedFromSnapshot();
        const state = this._aheadState();
        const open = this._queue.filter((e) => !this._checkedSoFar.has(e.locationName)).map((e) => e.locationName);
        if (!state || open.length === 0) return true;
        const due = this._ahead.isDue(state, {
            choosing: !this._chosen || this._checkedSoFar.has(this._chosen.locationName),
            needsMenu: (region) => region !== state.here && this._planRoute(state.here, region, null, null, this._mayRestart()).kind !== 'walk',
        });
        return due ? this._makePlan(state, new Set(open), { stays: true }) : true;
    }

    /** Before each check of the 'reachable' source: its checks are made from where the player stands, so only the order of the plan counts. */
    async _planReachable() {
        await this._flushSnapshot();
        if (this._instantMode) return; // all of them at once: no order
        this._syncCurrentRegion();
        this._ensureQueueBuilt(); // ⛔ before the plan: a list made anew drops it
        const state = this._aheadState();
        const now = new Set(this._reachableView().reachable.map((l) => l.name));
        if (state && now.size > 0 && this._ahead.isDueFor(now, state)) await this._makePlan(state, null, { stays: false });
    }

    /** The obstacles the plan breaks before `head`, each with `ahead`: may the way to it begin with a Restart? */
    _aheadEvents(head) {
        if (!this._plansAhead()) return [];
        const before = this._ahead.eventsBefore(head.locationName);
        if (before.length === 0) return [];
        const events = new Map(gameStateEventsOf(this._getRulesJson?.() ?? null, String(this._getPlayerId?.() ?? '1')).map((e) => [e.name, e]));
        return before.filter((e) => events.has(e.name)).map(({ name, leg }) => ({ ...events.get(name), ahead: { restart: leg.restart } }));
    }

    /** An obstacle of the plan could not be broken: it only saved a menu trip, so the next plan does without it. */
    _spareObstacle(name, why) {
        this._ahead.spare(name);
        this._aheadExit = null;
        this._log.push(`obstacle "${name}" left out of the planned order: ${why}`);
    }

    /**
     * The Walk order's pick (`walkOrder.js` `chooseWalkTarget`) among `queue`'s rows not in `checked`, priced by the
     * bot's own routes from where the player stands. The sphere walk's choice, and the 'reachable' source's single
     * checks (`_pickReachable`).
     */
    _pickByWalkOrder(queue, checked) {
        const rules = this._getRulesJson?.() ?? null;
        const playerId = String(this._getPlayerId?.() ?? '1');
        const staticData = this._getStaticData?.() ?? null;
        const snapshot = this._stateManagerProxy?.getLatestStateSnapshot?.() ?? null;
        let snapshotInterface = null;
        try { snapshotInterface = snapshot && staticData ? createSnapshotInterface(snapshot, staticData) : null; } catch { snapshotInterface = null; }
        const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const findPath = frozenFindPath(this._pathFinder, { staticData, snapshot, snapshotInterface });
        if (!this._rowMeta) this._rowMeta = rowMetaOf(rules, playerId);
        const here = this._currentRegion;
        const routes = new Map();
        const priceFrom = (from, entry) => {
            if (!from) return { hops: 0, restart: false };
            if (entry.regionName === from) return { hops: 0, restart: false };
            const { route, kind } = this._planRoute(from, entry.regionName, findPath);
            if (from === here) routes.set(entry.locationName, route);
            return route ? { hops: route.length, restart: kind === 'restart' } : null;
        };
        const price = (entry) => priceFrom(here, entry);
        const home = returnToMenu(rules, playerId) ? this._restartHome(rules, playerId) : null;
        const { pocketItem, grab, lookahead } = parseWalkOrder(this._walkOrder);
        // ⛓ POCKET-ITEM — "could I walk out of the row's region WITH its item?": the PathFinder over a hypothetical
        //   state (`hypotheticalFindPath`), one per distinct extra-item set within this choice.
        const hypothetical = new Map();
        let hypotheticals = 0;
        const isPocket = (pocketItem && home) ? (entry) => {
            if (entry.regionName === home) return false;
            const route = routes.get(entry.locationName);
            const extra = [...new Set([...this._creditedEvents,
                ...(route?.steps ?? []).filter(isBreakStep).map((st) => st.event?.item).filter(Boolean)])].sort();
            const item = this._rowMeta.get(entry.locationName)?.item;
            if (item) extra.push(item);
            const key = extra.join('\u0000');
            if (!hypothetical.has(key)) {
                hypotheticals += 1;
                hypothetical.set(key, hypotheticalFindPath(this._pathFinder, { staticData, snapshot, extra,
                    makeInterface: (s) => createSnapshotInterface(s, staticData), evaluate: evaluateRule }));
            }
            const walkOut = hypothetical.get(key);
            return !!walkOut && !walkOut(entry.regionName, home);
        } : null;
        // ⛓ LOOKAHEAD — one step of the walk, hypothetically: walk to `entry` (from `at`, undefined = here), credit the
        //   events its route crosses or breaks and the row's own item, and price the next targets from its region over
        //   that state (`hypotheticalFindPath`, cached per extra-item set like the pocket test's). The live state is
        //   never touched.
        const regions = rules?.regions?.[playerId] ?? {};
        const events = lookahead > 1 ? gameStateEventsOf(rules, playerId) : [];
        const hypotheticalFor = (extra) => {
            const key = extra.join('\u0000');
            if (!hypothetical.has(key)) {
                hypotheticals += 1;
                hypothetical.set(key, hypotheticalFindPath(this._pathFinder, { staticData, snapshot, extra,
                    makeInterface: (s) => createSnapshotInterface(s, staticData), evaluate: evaluateRule }));
            }
            return hypothetical.get(key);
        };
        const step = lookahead > 1 ? (entry, at) => {
            const base = at?.extra ?? [...this._creditedEvents];
            const route = at ? this._planRoute(at.region, entry.regionName, at.findPath).route : routes.get(entry.locationName);
            const credited = new Set(base);
            let cur = at?.region ?? here;
            for (const st of (route?.steps ?? []).slice(1)) {
                if (isBreakStep(st)) { if (st.event?.item) credited.add(st.event.item); continue; }
                if (events.length > 0 && cur && st.exitUsed) {
                    for (const e of creditsOfHop({ regions, events, from: cur, step: st, held: [...credited] })) credited.add(e.item);
                }
                cur = st.region ?? cur;
            }
            const extra = [...credited].sort();
            const item = this._rowMeta.get(entry.locationName)?.item;
            const withItem = item ? [...extra, item] : extra;
            const findNext = hypotheticalFor(withItem);
            if (!findNext) return null;
            return {
                at: { region: entry.regionName, extra: withItem, findPath: findNext },
                isAccessible: (name) => findNext.isLocationAccessible?.(name) === true,
                price: (next) => {
                    if (next.regionName === entry.regionName) return { hops: 0, restart: false };
                    const { route: r, kind } = this._planRoute(entry.regionName, next.regionName, findNext);
                    return r ? { hops: r.length, restart: kind === 'restart' } : null;
                },
            };
        } : null;
        const { entry, swept, grabbed } = chooseWalkTarget({
            order: this._walkOrder,
            queue,
            checked,
            isAccessible: snapshotInterface ? (name) => {
                try { return snapshotInterface.isLocationAccessible(name) === true; } catch { return false; }
            } : null,
            meta: this._rowMeta,
            price,
            inPocket: () => !!home && !!here && here !== home && !findPath(here, home),
            isPocket,
            priceBetween: grab ? (from, to) => priceFrom(from.regionName, to) : null,
            step,
        });
        if (swept && entry) this._log.push(`sweeping "${toldPlaceName(entry.locationName)}" before the Restart out of ${here}`);
        if (grabbed) this._log.push(`grabbing "${toldPlaceName(grabbed.locationName)}" on the way`);
        const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
        const ct = this._choiceTimings ?? { choices: 0, totalMs: 0, maxMs: 0, hypotheticals: 0 };
        this._choiceTimings = { choices: ct.choices + 1, totalMs: ct.totalMs + ms, maxMs: Math.max(ct.maxMs, ms),
            hypotheticals: ct.hypotheticals + hypotheticals };
        return entry;
    }

    /** Where a Restart walks on from: the restart target's `GameStart` exit (its first exit), or null. */
    _restartHome(rules, playerId) {
        const target = restartTargetFor(rules, playerId);
        return this._startExitOf(rules?.regions?.[playerId]?.[target])?.connected_region ?? null;
    }

    /** The exit a Restart walks on by, of the restart target's region. */
    _startExitOf(region) {
        const exits = region?.exits ?? [];
        return exits.find((e) => e?.name === 'GameStart') ?? exits[0] ?? null;
    }

    /** The 'reachable' source. Loop mode plays it through the Loops queue, like the sphere log; else the checker runs. */
    _usesReachable() {
        return this._targetSource === TARGET_SOURCES.reachable;
    }

    // --- ⛓ DISCOVERY target source (discoveryPlanner.js) ---

    /** The 'discovery' source, and the panel wired the discovery state. */
    _usesDiscovery() {
        return this._targetSource === TARGET_SOURCES.discovery && !!this._discovery;
    }

    /** Discovery mode is on (the source plays nothing without it, and never falls back to the sphere log). */
    _discoveryActive() {
        try { return this._discovery?.isActive?.() === true; } catch { return false; }
    }

    /** The goals the discovery source chose this run, in order (plain data; consecutive repeats folded). */
    getDiscoveryGoals() { return this._discoveryGoals.map((g) => ({ ...g })); }

    /** The latest discovery plan: the goal and the hop list that reaches it (the bot-plan-path slice's input). */
    getDiscoveryPlan() { return this._discoveryPlan ? JSON.parse(JSON.stringify(this._discoveryPlan)) : null; }

    /** The exits taken this run, as `[region, exit, ledTo]`. */
    getTakenExits() { return [...this._takenExits].map(([key, to]) => [...key.split('\0'), to]); }

    /**
     * What Discovery put aside in this run, in order, also what worked later:
     * `[{kind: 'location'|'exit', region, name, from, why, state}]`, `from` where the player stood (a copy).
     */
    getPutAside() { return this._aside.list(); }

    _noteExitTaken(region, exit, to) {
        this._takenExits.set(`${region}\0${exit}`, to);
        if (this._aside.exitWaits(region, exit)) this._aside.exitTaken(region, exit, this._asideStates(this._discoveryView()).exitState);
    }

    /**
     * Why a discovered area may look empty: a discovery setting that keeps entering a region from revealing what is
     * in it is off. null when both are on (or the panel cannot say).
     */
    _discoveryHint() {
        let settings = null;
        try { settings = this._discovery?.contentSettings?.() ?? null; } catch { settings = null; }
        if (!settings) return null;
        const off = [];
        if (settings.autoDiscoverLocations === false) off.push('locations');
        if (settings.autoDiscoverExits === false) off.push('exits');
        if (!off.length) return null;
        return `entering a region does not reveal its ${off.join(' or ')}: turn on the Discovery settings `
            + `${off.map((w) => `"Auto-discover ${w}"`).join(' and ')}`;
    }

    /**
     * ⚖ (the maintainer 2026-12-30, 29ae9e5c) The ways back out, in a world without rooms, outside Loop mode: region → through which exits INTO it the player
     * may go back, by the route finder's own rule (`shared/pathfinder.js`: exits count as both ways, no real exit back, the way in is open).
     * ⛔ Only through exits this bot took or the panels show with both sides: any other would give away where an exit leads.
     */
    _foundWaysBack(regions, state, holds) {
        const back = new Map();
        if (!this._hasNoRooms() || this._isLoopModeActive?.()
            || this._stateManagerProxy?.getEffectiveBidirectionalSetting?.()?.assumeBidirectional !== true) return back;
        for (const [from, region] of regions?.entries?.() ?? []) for (const e of region?.exits ?? []) {
            const to = e?.connected_region;
            const known = this._takenExits.has(`${from}\0${e?.name}`)
                || (!!state?.isExitDiscovered?.(from, e?.name) && !!state.isRegionDiscovered?.(from) && !!state.isRegionDiscovered?.(to));
            const real = (regions.get(to)?.exits ?? []).some((x) => x?.connected_region === from || x?.name === e?.name);
            if (!known || real || !holds(e.access_rule)) continue;
            back.set(to, [...(back.get(to) ?? []), { name: e.name, discovered: true, accessible: true, to: from }]);
        }
        return back;
    }

    /** What the planner sees: discovered state, the logic on the bot's own snapshot, the exits it took. Never items. */
    _discoveryView() {
        const state = this._discovery.state?.() ?? null;
        const regions = this._getStaticData?.()?.regions ?? null;
        const regionOf = (r) => regions?.get?.(r) ?? null;
        const snapshot = this._stateManagerProxy?.getLatestStateSnapshot?.() ?? null;
        const checked = new Set([...(snapshot?.checkedLocations ?? []), ...this._checkedSoFar]);
        const holds = (rule, locationName = null) => {
            if (rule === undefined || rule === null) return true;
            try { return this._discovery.ruleHolds(rule, locationName) === true; } catch { return false; }
        };
        const isRegionDiscovered = (r) => !!state?.isRegionDiscovered?.(r);
        const isKnownByLevel = (r) => !!state?.isRegionKnownByLevel?.(r); // nobody has found that part itself
        // A location's access rule by NAME (name and access_rule are the only fields read).
        const locationRules = new Map();
        let regionsFound = 0;
        if (regions && typeof regions.entries === 'function') {
            for (const [name, region] of regions.entries()) {
                if (isRegionDiscovered(name) && !isKnownByLevel(name)) regionsFound += 1;
                for (const loc of region?.locations ?? []) if (loc?.name) locationRules.set(loc.name, loc.access_rule ?? null);
            }
        }
        const back = this._foundWaysBack(regions, state, holds);
        const waysBack = (r) => back.get(r) ?? [];
        return {
            here: this._currentRegion,
            // an exit that everybody falls past is none for the Bot: it would wait for it forever
            exitsOf: (r) => (regionOf(r)?.exits ?? []).filter((e) => e?.name && !exitPassedBy(r, e.name, e.connected_region)).map((e) => {
                const discovered = !!state?.isExitDiscovered?.(r, e.name);
                const taken = this._takenExits.get(`${r}\0${e.name}`) ?? null;
                // The Regions panel's rule: the destination is SHOWN when the exit and its region are discovered.
                const shown = discovered && isRegionDiscovered(e.connected_region) ? e.connected_region : null;
                // `byLevel`: the destination is known only by its level (discovery/state.js), nobody has found that part itself. Its name and the ways
                // through it are known, but as a goal its exit is as good as one with an unknown destination (discoveryPlanner.js, setAside.js).
                const byLevel = !taken && !!shown && isKnownByLevel(shown);
                return { name: e.name, discovered, accessible: holds(e.access_rule), to: taken ?? shown, byLevel };
            }).concat(waysBack(r)),
            locationsOf: (r) => (regionOf(r)?.locations ?? []).map((l) => l?.name).filter(Boolean),
            isLocationDiscovered: (n) => !!state?.isLocationDiscovered?.(n),
            isLocationCheckable: (n) => !checked.has(n) && holds(locationRules.get(n), n),
            isTaken: (r, e) => this._takenExits.has(`${r}\0${e}`) || waysBack(r).some((b) => b.name === e),
            isChecked: (n) => checked.has(n),
            isRegionFound: isRegionDiscovered,
            checkedCount: checked.size,
            regionsFound,
            hint: this._discoveryHint(),
        };
    }

    /** Play / Step / Instant under the discovery source. */
    async _playDiscovery(kind) {
        if (!this._discoveryActive()) {
            this._setStatus('discovery mode is off: the discovery source plays only what discovery mode reveals '
                + '(it never falls back to the sphere log) — turn Discovery mode on');
            this._render();
            return;
        }
        if (this._isLoopModeActive?.()) {
            this._setStatus('the discovery source does not play Loop mode: choose "Sphere log, in order" for Loop mode');
            this._render();
            return;
        }
        this._syncCurrentRegion();
        this._seedCheckedFromSnapshot();
        if (kind === 'step') {
            // As the sphere walk's step: a direct-play step performs exactly one action.
            if (this._isPlainRegion()) {
                this._directOnce = true;
                this._lastPublishedTarget = null;
            }
            await this._clockAfter(this._publishNextDiscoveryGoal(), () => this._dispatch('step'));
            return;
        }
        this._isActive = true;
        await this._clockAfter(this._publishNextDiscoveryGoal(), () => { if (this._isActive) this._dispatchClock(); });
    }

    /** Choose the next goal from what the bot has found, and publish its first step. */
    async _publishNextDiscoveryGoal() {
        const stops = this._stops;
        const flush = this._flushSnapshot();
        if (flush) await flush;
        if (stops !== this._stops || !this._usesDiscovery()) return;
        if (!this._discoveryActive()) {
            this._setStatus('stopped: discovery mode was turned off');
            this._isActive = false;
            this._lastPublishedTarget = null;
            this._setPlan(null);
            this._dispatch('stop');
            this._render();
            return;
        }
        if (!this._currentRegion) {
            this._setStatus('discovery: waiting for region');
            this._render();
            return;
        }
        // A Restart of this rule that still waits for the leg: decided anew, by what is found now.
        if (this._startOverDeferred !== null && this._startOverDeferred === this._restartDeferred) this._dropRestartDeferral();
        this._startOverDeferred = null;
        const view = this._discoveryView();
        let plan = null;
        for (const look of looksAt(view, this._aside, this._asideStates(view))) {
            plan = planDiscoveryGoal(look.view);
            if (plan.kind !== 'stop') break;
            if (look.fromStart && this._discoveryFromTheStart(look.view)) return;
        }
        this._discoveryPlan = plan;
        this._noteDiscoveryGoal(plan);
        this._setPlan(planFromDiscoveryGoal(plan, this._currentRegion));
        if (plan.kind === 'stop') {
            const open = this._aside.places().filter((n) => !view.isChecked(n)).map((n) => toldPlaceName(n));
            this._setStatus(`finished — ${plan.reason}${asideWords(open, this._aside.exitCount())}`);
            this._isActive = false;
            this._lastPublishedTarget = null;
            this._dispatch('stop');
            this._render();
            return;
        }
        if (plan.kind === 'location' && plan.hops.length === 0) {
            this._walkToDiscovered(plan);
        } else if (plan.kind === 'location' && this._oneWalkThroughFound(plan, view)) {
            this._walkToDiscovered(plan, { whole: true });
        } else {
            const [hop, ...further] = plan.hops, orRestart = { goal: goalOf(plan), ...this._discoveryRestart(plan) };
            if (!further.some((h) => this._neverGetsTo({ kind: 'exit', name: h.exit }, { ...orRestart, goal: passed(orRestart.goal) }, h.from, { passing: true }))) {
                this._setStatus(`discovery: ${plan.reason}${further.length > 0 ? ` — via "${hop.exit}"` : ''}`);
                this._publishWalkTo({ kind: 'exit', name: hop.exit, discovery: true }, { orRestart, to: hop.to });
            }
        }
        this._render();
    }

    /**
     * The walk to the plan's location, in this region or (`whole`) in another part of the level. `discovery` on a target is the mark by
     * which a controller knows Discovery's own walks: the maze aims some of them differently (`_aimForDiscovery`).
     */
    _walkToDiscovered(plan, { whole = false } = {}) {
        this._setStatus(`discovery: walking to "${toldPlaceName(plan.locationName)}"`);
        // ⛓ An event's place (its credits too): the game's flag collects it, never a `user:locationCheck`, so the
        //   snapshot that holds it checked is the signal to choose the next goal, as for a BREAK step (`onSnapshotUpdated`).
        //   Read off the found region's static data: this source never reads the rules JSON (it holds the placements).
        const found = this._getStaticData?.()?.regions?.get?.(plan.regionName);
        if (gameStatePlaceNames({ [plan.regionName]: found }).has(plan.locationName)) this._pendingBreak = plan.locationName;
        this._publishWalkTo({ kind: 'location', name: plan.locationName, discovery: true }, { whole });
    }

    /**
     * Is there one walk from here to the plan's location further on in this level, through parts that are all found? Part by part it can
     * spend on the first part what the next one needs, as for `_sendWholeWalk`. The controller's `wayParts` (optional) says which parts.
     */
    _oneWalkThroughFound(plan, view) {
        if (this._isLoopModeActive?.()) return false;
        const parts = this._resolveController()?.wayParts?.({ kind: 'location', name: plan.locationName });
        return Array.isArray(parts) && parts.every((r) => view.isRegionFound(r));
    }

    // --- ⛓ DISCOVERY, CARRY ON (setAside.js) ---

    /**
     * ⚖ (the maintainer 2026-12-30, d88f2199) Discovery can't get to `target`: it is put aside, and the run goes on with something else. An
     * exit has had its one Restart by then, where there is one; `passing`: an exit of a room the player only passes gets none and never comes back.
     * Only what Discovery itself sent, in the run that sent it. A Step ends here. → false: not Discovery's, and the caller says what it always said.
     */
    _putAside(target, why, { region = this._currentRegion, passing = false } = {}) {
        if (!passing && !this._isDiscoveryWalk(target)) return false;
        const { placeState, exitState } = this._asideStates(this._discoveryView());
        const { kind, name } = target;
        this._aside.put({ kind, region, name, from: this._currentRegion, why, state: passing ? null : kind === 'exit' ? exitState : placeState });
        const line = `put aside: ${toldPlaceName(region)}: the bot cannot walk to ${kind} "${this._toldTarget(target, region)}" — ${toldIn(why, name)}`;
        this._lastPublishedTarget = null;
        this._pendingBreak = null;
        this._sentToExit = null;
        this._targetStands = false;
        if (this._walkToCall) this._walkToCall.verdict = 'aside';
        if (this._isActive) {
            this._log.push(line);
            const stops = this._stops;
            queueMicrotask(() => { if (this._isActive && stops === this._stops) this._publishNextWalkTo(); });
        } else this._setStatus(line);
        return true;
    }

    /** Is `target` what Discovery sent last, from this region, and nobody pressed Stop since? */
    _isDiscoveryWalk(target) {
        const sent = this._shownTarget;
        return this._usesDiscovery() && this._sentAtStop === this._stops && !this._isLoopModeActive?.() && sent?.target.discovery === true
            && sent.region === this._currentRegion && sent.target.kind === target.kind && sent.target.name === target.name;
    }

    /** What must change before a thing put aside is worth another try: for an exit something checked or opened, for a place also a new region or exit. */
    _asideStates(view) {
        const exitState = `${view.checkedCount} ${this._itemCount()}`;
        return { exitState, placeState: `${exitState} ${view.regionsFound} ${this._takenExits.size}` };
    }

    _itemCount() {
        const inventory = this._stateManagerProxy?.getLatestStateSnapshot?.()?.inventory ?? {};
        return Object.values(inventory).reduce((n, v) => n + (Number(v) || 0), 0);
    }

    /** What a Restart on the way to the discovery goal `plan` says, and what ends the run when it does not answer. */
    _discoveryRestart(plan) {
        const goal = plan.kind === 'location' ? `"${toldPlaceName(plan.locationName)}"` : `"${toldExitName(plan.regionName, plan.exitName)}"`;
        return {
            status: `restarting (no walk from ${this._currentRegion}) → ${goal}`,
            halt: () => { this._isActive = false; this._dispatch('stop'); },
        };
    }

    /**
     * ⚖ (the maintainer 2026-12-29, 3a7db6e3) ⛓ DISCOVERY, FROM THE START — nothing is left from where the bot stands: the same look,
     * at the same found things, from where a Restart puts the player. Something there: Restart, and the next goal is planned from
     * the arrival. ⛔ Never in circles: with nothing new since the last such Restart was taken the run ends, whatever the look
     * says. The limits of a refused exit and of a wrong door are their own.
     * → true: the run goes on, or the Restart did not answer and said so.
     */
    _discoveryFromTheStart(view) {
        if (typeof this._restart !== 'function' || !this._mayRestart() || this._isLoopModeActive?.()) return false;
        const start = restartTargetFor(this._getRulesJson?.() ?? null, String(this._getPlayerId?.() ?? '1'));
        if (!start || start === this._currentRegion) return false;
        // The start hop is the Restart's own. The bot may not have heard it (it hears exits under this source only): once its other
        // side is found it is no exit left to try. Off the static data: the rules JSON holds the placements.
        const hop = this._startExitOf(this._getStaticData?.()?.regions?.get?.(start))?.name ?? null;
        const hopKnown = view.exitsOf(start).some((e) => e.name === hop && e.to);
        const plan = planDiscoveryGoal({ ...view, here: start, isTaken: (r, e) => (hopKnown && r === start && e === hop) || view.isTaken(r, e) });
        if (plan.kind === 'stop') return false;
        // Something put aside since is new too: another place may now be the one to go for from there.
        const had = (seen) => [seen.checkedCount, seen.regionsFound, this._itemCount(),
            [...this._takenExits.keys()].filter((k) => k !== `${start}\0${hop}`).length, this._aside.list().length].join(' ');
        if (had(view) === this._startedOverWith) return false;
        this._discoveryPlan = plan;
        this._setPlan({ ...planFromDiscoveryGoal(plan, this._currentRegion), path: [] }); // as the sphere walk's: no hop before the Restart
        const { status, halt } = this._discoveryRestart(plan);
        if (!this._takeRestart(status, halt, () => { this._startedOverWith = had(this._discoveryView()); })) halt();
        this._startOverDeferred = this._restartDeferred;
        this._render();
        return true;
    }

    // --- ⛓ BOT PLAN (botPlan.js) ---

    /** The bot's current plan (plain data, a copy), or null. Read-only. */
    getPlan() { return this._plan ? JSON.parse(JSON.stringify(this._plan)) : null; }

    /** Replace the plan; publish `playbackBot:planUpdated` only when it changed. */
    _setPlan(plan) {
        const next = plan ?? null;
        if (samePlan(next, this._plan)) return;
        this._plan = next;
        if (!this._publishPlan) return;
        try {
            this._publishPlan(next ? this.getPlan() : emptyPlanPayload(this._targetSource, this._currentRegion));
        } catch (_e) { /* a subscriber's failure never stops the bot */ }
    }

    /** The sphere walk's plan toward `head` along the route it already chose (`route` null = same region). */
    _sphereRoutePlan(head, route) {
        return planFromRoute({
            source: this._targetSource, currentRegion: this._currentRegion, route,
            location: head.locationName, locationRegion: head.regionName,
            reason: `check "${toldPlaceName(head.locationName)}" in ${toldPlaceName(head.regionName)}`,
        });
    }

    _noteDiscoveryGoal(plan) {
        const goal = plan.kind === 'location' ? { kind: 'location', region: plan.regionName, location: plan.locationName }
            : plan.kind === 'exit' ? { kind: 'exit', region: plan.regionName, exit: plan.exitName, toKnown: plan.toKnown }
                : { kind: 'stop', checked: plan.checked, regionsFound: plan.regionsFound };
        const last = this._discoveryGoals[this._discoveryGoals.length - 1];
        if (last && JSON.stringify(last) === JSON.stringify(goal)) return;
        this._discoveryGoals.push(goal);
    }

    _checkReachable() {
        this._checker.start({ batch: () => this._instantMode === true, rate: () => this._rate || DEFAULT_RATE_HZ });
    }

    async _checkOneReachable() {
        const sent = await this._checker.once();
        this._setStatus(sent ? 'checked one reachable location' : 'no unchecked location is reachable');
        this._render();
    }

    /** What the checker sees: how many locations are unchecked, and those reachable now. */
    _reachableView() {
        return reachableView(this._getStaticData?.() ?? null, this._stateManagerProxy?.getLatestStateSnapshot?.() ?? null);
    }

    /**
     * ⛓ WALK ORDER for the 'reachable' source's single checks (⚖ the maintainer 2026-12-20, b690cbf5: "Walk order
     * chooses"). `locs` are reachable now. In order = the sphere log's order where a log is loaded, the rules' order for
     * the rest; every other order is the sphere walk's own choice over these rows (`_pickByWalkOrder`), priced from where
     * the player stands. The checks are made from there, so the player never moves between them.
     */
    _pickReachable(locs) {
        this._syncCurrentRegion();
        this._ensureQueueBuilt();
        const listed = new Map((this._queue ?? []).map((e, i) => [e.locationName, { e, i }]));
        const rows = locs.map((l, i) => ({
            ...(listed.get(l.name)?.e ?? {}), locationName: l.name, regionName: l.region, _at: listed.get(l.name)?.i ?? Infinity, _i: i,
        }));
        let pick;
        const ahead = this._walkOrder === WALK_ORDERS.avoidMenu;
        const planned = ahead ? this._ahead.place(this._checkedSoFar, new Set(rows.map((r) => r.locationName))) : null;
        if (planned) {
            pick = { locationName: planned };
        } else if (this._walkOrder === WALK_ORDERS.inOrder || ahead) {
            pick = rows.reduce((a, b) => (b._at < a._at || (b._at === a._at && b._i < a._i) ? b : a), rows[0]);
        } else {
            pick = this._pickByWalkOrder(rows, new Set());
        }
        return locs.find((l) => l.name === pick?.locationName) ?? null;
    }

    /** Is this location the one that holds the goal? Every "nearest" choice keeps it for last. */
    _goalTest() {
        const meta = rowMetaOf(this._getRulesJson?.() ?? null, String(this._getPlayerId?.() ?? '1'));
        return (name) => meta.get(name)?.goal === true;
    }

    getManaStrategy() { return this._manaStrategy; }

    setManaStrategy(strategy) {
        if (!Object.values(MANA_STRATEGIES).includes(strategy)) return;
        this._manaStrategy = strategy;
        saveManaStrategyToLS(strategy);
        if (this._manaStrategySelect) this._manaStrategySelect.value = strategy;
    }

    /** The Loop runner (made on first use, and again after a reset). */
    getLoopRunner() {
        if (!this._loopRunner && this._loopRunnerDeps) {
            this._loopRunner = new LoopModeRunner({
                ...this._loopRunnerDeps,
                flush: () => this._flushSnapshot(),
                nextTarget: () => (this._usesReachable() ? this._nextReachableLoopTarget() : this._nextLoopTarget()),
                eventBefore: (target) => this._loopEventGoals()?.eventBefore(this._loopRunnerDeps.getStartRegion(), target.regionName) ?? null,
                openingEvent: () => (this._usesReachable() ? this._openingLoopEvent() : null),
                whenNoTarget: () => (this._usesReachable() ? this._nothingReachable() : null),
                getStrategy: () => this._manaStrategy,
                onStatus: (text) => { this._setStatus(text); this._render(); },
                onReasoning: (lines) => this._onReasoning(lines),
                onFinished: () => { this._isActive = false; this._render(); },
                // AN-MYST-3: a terminal `failed` plan — the status already names it; the bot is no longer active, and
                // the panel's dep reports it (`playbackBot:loopRunFailed`).
                onFailed: (plan) => {
                    this._isActive = false;
                    this._render();
                    try { this._loopRunnerDeps?.onFailed?.(plan); } catch { /* a reporter's own defect */ }
                },
            });
        }
        return this._loopRunner;
    }

    /**
     * ⛓ LOOP MODE — play loops: the runner writes one loop at a time into the Loops queue and runs it, until every
     * sphere-log location is checked (or the user stops it — it never gives up). `once` plays a single loop. The
     * 'reachable' source needs no sphere log: each loop goes for the nearest location reachable then.
     */
    async _playLoops({ once = false } = {}) {
        if (!this._usesReachable()) {
            this._ensureQueueBuilt();
            if (!this._queue.length) {
                this._setStatus('no sphere log');
                this._render();
                return;
            }
        }
        const runner = this.getLoopRunner();
        if (runner.isActive()) return;
        this._isActive = !once;
        runner.start({ once });
        this._syncControlBar();
        this._render();
    }

    /** The next sphere-log location the snapshot does not hold as checked, or null when all are. */
    _nextLoopTarget() {
        const checked = new Set(this._stateManagerProxy?.getLatestStateSnapshot?.()?.checkedLocations ?? []);
        for (const name of checked) this._checkedSoFar.add(name);
        this._advanceCursor();
        const head = this._queue?.[this._cursor];
        return head ? { locationName: head.locationName, regionName: head.regionName } : null;
    }

    /** The locations the player checks (never an auto-collected event) that the snapshot does not hold as checked. */
    _uncheckedLocations() {
        return uncheckedLocations(this._getStaticData?.() ?? null, this._stateManagerProxy?.getLatestStateSnapshot?.() ?? null);
    }

    /** ⛓ TARGET SOURCE 'reachable' in Loop mode — the checkable location nearest to the loop start, or null. */
    _nextReachableLoopTarget() {
        const d = this._loopRunnerDeps;
        return nearestReachable({
            startRegion: d.getStartRegion(),
            locations: this._uncheckedLocations().filter((l) => d.isLocationCheckable(l.name)),
            exitsOf: (region) => this.getLoopRunner().exitsOf(region),
            isGoal: this._goalTest(),
        });
    }

    /** ⛓ A BLOCKED WAY in Loop mode — what a loop may break, judged on the latest snapshot; null without such events. */
    _loopEventGoals() {
        const rules = this._getRulesJson?.() ?? null;
        const playerId = String(this._getPlayerId?.() ?? '1');
        const ruleHolds = this._ruleHoldsWith();
        return ruleHolds && loopEventGoals({ rules, playerId, ruleHolds, held: this._heldItems(),
            checked: this._stateManagerProxy.getLatestStateSnapshot().checkedLocations ?? [] });
    }

    /** TARGET SOURCE 'reachable', nothing reachable: the event that opens a location, the goal's only when no other does. */
    _openingLoopEvent() {
        const goals = this._loopEventGoals();
        if (!goals) return null;
        const from = this._loopRunnerDeps.getStartRegion();
        const isGoal = this._goalTest();
        const left = this._uncheckedLocations().map((l) => l.name);
        return goals.eventOpeningAny(from, left.filter((n) => !isGoal(n))) ?? goals.eventOpeningAny(from, left.filter(isGoal));
    }

    /**
     * Nothing is reachable for the 'reachable' source: while connected, another player's item may still open something
     * (⚖ the maintainer 2026-12-20, 1adb5c20), so the runner waits; offline the run is over, and says what is left.
     */
    _nothingReachable() {
        const left = this._uncheckedLocations().length;
        if (left === 0) return null;
        if (this._connected()) return { wait: 'nothing is reachable until another item arrives' };
        return { note: `nothing more is reachable, ${left} location${left === 1 ? '' : 's'} left` };
    }

    /**
     * Seed `_currentRegion` from gameState when the bot has not heard a move yet: a plain preset's start region
     * arrives before the panel's receivers are wired, and a direct-play run has no substrate to report it.
     */
    _syncCurrentRegion() {
        if (this._currentRegion) return;
        const here = this._getCurrentRegion?.() ?? null;
        if (here) this._currentRegion = here;
    }

    _seedCheckedFromSnapshot() {
        const checked = this._stateManagerProxy?.getLatestStateSnapshot?.()?.checkedLocations;
        if (!Array.isArray(checked)) return;
        for (const name of checked) this._checkedSoFar.add(name);
    }

    /**
     * Skip queue entries whose location is already in
     * `_checkedSoFar`. Called both before issuing each walkTo and
     * after each event so the cursor never sits on a stale head.
     */
    /**
     * The next consumable / mana tile to detour to, or null.
     *
     * Returns null unconditionally under the default 'never' policy, so
     * the queue behaves exactly as it did before X1 (X1-R3) — no extra
     * controller calls, no extra walkTo commands, byte-identical
     * playback.
     *
     * The controller slot is OPTIONAL: substrates with no consumable
     * tiles don't implement listUncollectedConsumables, and the policy
     * degrades to a no-op without the bot needing to know which
     * substrate it is driving.
     */
    _nextCollectDetour() {
        if (this._mazeCollect !== COLLECT_ALWAYS) return null;
        const controller = this._resolveController();
        const list = controller?.listUncollectedConsumables;
        if (typeof list !== 'function') return null;
        try {
            const tiles = list();
            return Array.isArray(tiles) && tiles.length > 0 ? tiles[0] : null;
        } catch (_e) {
            return null;
        }
    }

    /** Current collect policy ('never' | 'always'). */
    getMazeCollectPolicy() {
        return this._mazeCollect;
    }

    /**
     * Set the collect policy and persist it. Anything other than
     * 'always' normalises to 'never' so a bad LS value or a typo can't
     * silently enable detours.
     */
    setMazeCollectPolicy(policy) {
        this._mazeCollect = policy === COLLECT_ALWAYS ? COLLECT_ALWAYS : COLLECT_NEVER;
        saveMazeCollectToLS(this._mazeCollect);
        this._render();
        return this._mazeCollect;
    }

    /** A walk target as a text may name it (discovery/nameGate.js). */
    _toldTarget(t, region = this._currentRegion) {
        if (t.kind === 'tile') return `${t.x},${t.y}`;
        return t.kind === 'exit' ? toldExitName(region, `${t.name}`) : toldPlaceName(`${t.name}`);
    }

    /**
     * A consumable / mana tile was consumed (maze:consumableCollected).
     *
     * Needed because these tiles fire neither user:locationCheck nor
     * user:regionMove — the two events that normally advance the bot. On
     * a collect detour the bot would otherwise reach the tile and stall
     * with nothing to wake it. No-op when idle or when detours are off.
     */
    onWalkFailed(data) {
        // ⛓ Seedling JS J2 — `playback:walkFailed`: a controller that accepted a
        // walkTo and only LATER found it cannot be walked (its runtime came up
        // as one without feet; the live walk gave up) says so here, so the bot
        // shows a terminal, named status instead of waiting for a check or a
        // crossing that will not come. Same wording as a synchronous refusal.
        const reason = data?.reason;
        if (typeof reason !== 'string' || !reason) return;
        const t = data.target ?? {};
        const tail = this._toldTarget(t);
        this._lastPublishedTarget = null;
        // ⛓ SHOW THE HOLD — a failed walk holds no room: its Stop goes, and a HELD note goes with it (a frozen
        // `solving… 0:02` after the error would read as still solving). Any other note is left as it was.
        if (this._walkHold) this._walkNote = null;
        this._walkHold = null;
        if (this._giveUpRouteEventWalk(t, reason)) { this._render(); return; }
        if (data.escape && this._escapeInsideSolid(data.escape)) { this._render(); return; }
        // `noWay`: the game's solver found none (`playbackEvents.js`); for Discovery that is the same.
        const noWay = data.noPath === true || (data.cause === 'noWay' && this._isDiscoveryWalk(t));
        if (noWay && (t.kind === 'exit' ? this._noWayToExit(t) : this._putAside(t, reason))) { this._render(); return; }
        this._setStatus(`error: ${this._currentRegion ?? '?'}: the bot cannot walk to ${t.kind ?? 'target'} "${tail}" — ${toldIn(reason, t.name)}`
            + (data.escape ? ` — ${escapeStopWords(data.escape, this._currentRegion, this._escapeFlag())}` : ''));
        this._render();
    }

    /**
     * ⚖ (the maintainer 2026-12-30, 6b7562dd) May the bot restart where no walk leads on? Where the slot declares it, and outside Loop
     * mode in every world without rooms. Only for that: a refused exit or a wrong door asks the slot alone (`_escapeFlag`), since a walk may
     * exist there. ⛔ Not by the slot's flag: that one also changes what clicks on the maps do.
     */
    _mayRestart() {
        return this._escapeFlag() || (this._hasNoRooms() && !this._isLoopModeActive?.());
    }

    /** A loaded world where no substrate plays any region. */
    _hasNoRooms() {
        const rules = this._getRulesJson?.() ?? null;
        return !!rules && Object.keys(rules.preset_sidecars?.[String(this._getPlayerId?.() ?? '1')] ?? {}).length === 0;
    }

    /** ⛓ WAVE-6 CONSUMER — does the slot declare `return_to_menu` (the Restart a refusal's `wayOut` offers)? */
    _escapeFlag() {
        return returnToMenu(this._getRulesJson?.() ?? null, String(this._getPlayerId?.() ?? '1'));
    }

    /**
     * ⛓ WAVE-6 CONSUMER — the walk failed because the player's box ARRIVED INSIDE A SOLID (fidelity ARRIVAL's
     * `arrival-inside-solid`; ⚖ the user: no swing from inside). No walk leaves a solid, so the way out is the
     * refusal's `wayOut`: when it offers the Menu's Restart and the slot declares `return_to_menu`, take the
     * EXISTING Restart step (`_takeRestart`, §5.29) and remember the entrance that landed inside, so every later
     * route avoids it and goes by one of the refusal's OTHER arrivals (`planRoute`'s `avoid`). Returns false
     * (the caller's named stop) without the flag, without a Restart offer, or when the same entrance landed
     * inside twice (a route that cannot avoid it is a loop, not a way out).
     */
    _escapeInsideSolid(escape) {
        const from = this._currentRegion;
        const entered = this._lastArrivalExit;
        if (!escape.restart || !this._escapeFlag()) return false;
        const at = escape.at ?? null;
        const again = this._escapes.some((e) => (entered && e.exit === entered)
            || (at && e.at && e.from === from && e.at.level === at.level && e.at.x === at.x && e.at.y === at.y));
        if (again) return false;
        if (entered) this._avoidExits.set(entered, (escape.arrivals ?? []).filter((a) => a.exit !== entered));
        this._forgetErrands();
        this._escapes.push({ from, exit: entered, solids: [...(escape.solids ?? [])], at });
        const ok = this._takeRestart(`escaping arrival-inside-solid (${(escape.solids ?? []).join(', ') || 'a solid'}`
            + `${escape.at ? ` at L${escape.at.level} (${escape.at.x},${escape.at.y})` : ''}) in ${from ?? '?'} — Restart`
            + `${entered ? `, then routing around "${entered}"` : ''}`, () => { this._isActive = false; this._dispatch('stop'); });
        if (!ok) {
            this._isActive = false;
            this._dispatch('stop');
        }
        return true;
    }

    /** ⛓ WAVE-6 CONSUMER — the escapes taken (`{from, exit, solids, at}`) and the exits now avoided. */
    getEscapes() {
        return { escapes: this._escapes.map((e) => ({ ...e })), avoided: [...this._avoidExits.keys()] };
    }

    /**
     * ⛓ solver-walk S2 — `playback:walkNote`: a controller's live walk has a
     * note beside the bot's status (the Seedling JS runtime's solver mode:
     * `solving… 1:52 · limit 5:00 · budget 640 work units` while a worker
     * thinks and the room is held, a decline, a retry). Shown after the
     * status, logged once (a hold's ticks are not logged); `note: null`
     * clears it. Never terminal — that is `onWalkFailed`. ⛓ SHOW THE HOLD —
     * a note with `hold` shows the Stop button (`stopHeldSolve`).
     */
    onWalkNote(data) {
        const note = typeof data?.note === 'string' && data.note ? data.note : null;
        // ⛓ SHOW THE HOLD — a held solve's note carries `hold` (the JS runtime's): Stop shows beside the status
        const hold = note && data?.hold && typeof data.hold === 'object' ? { ...data.hold } : null;
        const wasHeld = this._walkHold !== null && this._walkHold !== undefined;
        if (note === this._walkNote && (hold !== null) === wasHeld) return;
        this._walkNote = note;
        this._walkHold = hold;
        // ⛓ SHOW THE HOLD — the hold's once-a-second ticks are not logged: only its first note (and anything else)
        const tick = hold !== null && wasHeld;
        if (note && !tick && this._log[this._log.length - 1] !== `${this._status} — ${note}`) this._log.push(`${this._status} — ${note}`);
        this._render();
    }

    /** ⛓ S2 — the live walk's note, or null. */
    getWalkNote() { return this._walkNote ?? null; }

    /** ⛓ SHOW THE HOLD — the held solve's `{elapsedMs, limitMs, budgetWork}` while the room is held, or null. */
    getWalkHold() { return this._walkHold ? { ...this._walkHold } : null; }

    /**
     * ⛓ SHOW THE HOLD — the status's Stop: the EXISTING solver stop, `controller.stopSolve()` (the Flash panel's
     * Stop: the worker is TERMINATED and the goal FAILS by name, `SOLVE_STOPPED_BY_PLAYER`). No new semantics.
     * Returns whether a solve was stopped.
     */
    stopHeldSolve() {
        let stopped = false;
        try { stopped = this._resolveController()?.stopSolve?.() === true; } catch { stopped = false; }
        this._log.push(stopped ? 'Stop: the held solve was stopped' : 'Stop: no solve in flight');
        this._render();
        return stopped;
    }

    onConsumableCollected() {
        if (!this._isActive) return;
        if (this._mazeCollect !== COLLECT_ALWAYS) return;
        this._publishNextWalkTo();
    }

    _advanceCursor() {
        if (!this._queue) return;
        while (this._cursor < this._queue.length
            && this._checkedSoFar.has(this._queue[this._cursor].locationName)) {
            this._cursor += 1;
        }
    }

    /**
     * Compute the next destination given the current head and emit a
     * walkTo command for it (a same-region location, or the first
     * exit on a PathFinder route to the head's region). Errors short-
     * circuit into a stop + status message.
     */
    async _publishNextWalkTo() {
        if (this._usesDiscovery()) return this._publishNextDiscoveryGoal();
        if (!this._queue) return;
        // Flush any pending worker snapshot FIRST, before any branch decides.
        // Every branch reads it: the cross-region one through PathFinder (a
        // just-unlocked region would read 'unreachable'), and the same-region
        // one through the controller — the Maze panel hands the snapshot's
        // inventory to its tile planner on each walkTo, so a walk published
        // right after a pickup planned without the key just picked up and
        // stuck: "walkToTile: no path … under current inventory" (the
        // tutorial drafts' procgen-shuffled-spiral and procgen-grid-growth,
        // 2026-10-10: the next location sat behind the door that key opens).
        // Everything below is decided AFTER the round trip, from the state as
        // it is then — a check or a crossing may have landed meanwhile.
        const stops = this._stops;
        const flush = this._flushSnapshot();
        if (flush) {
            await flush;
            // a Stop, or a new world, during the round trip stands: a Play after it has a plan of its own
            if (stops !== this._stops || !this._queue) return;
        }
        // ⛓ THE MYSTERY PAGE — a question counts as checked whoever checked it (a server's release, another client), so it
        // is never asked for.
        if (this._asksPageHere()) this._seedCheckedFromSnapshot();
        // ⛓ AVOID THE MENU — no other order waits here.
        if (this._plansAhead() && !(await this._planWalk())) return;
        const byCost = this._ordersByCost();
        let head;
        if (byCost) {
            head = this._chooseByCost();
        } else {
            this._advanceCursor();
            head = this._queue[this._cursor];
        }
        if (head && head.locationName !== this._statsHead) {
            this._statsHead = head.locationName;
            this._routeStats.legs += 1;
        }
        if (!head) {
            // Queue drained — terminate cleanly. The bot publishes a
            // single 'stop' so the visualizer halts; no greedy
            // fallback runs because controlled mode is sticky on the
            // visualizer side.
            const visited = byCost ? this._queue.length : this._cursor;
            if (this._finishCase(visited)) return;
            this._setStatus(`finished — ${visited} location${visited === 1 ? '' : 's'} visited`);
            this._isActive = false;
            this._lastPublishedTarget = null;
            this._setPlan(null);
            this._dispatch('stop');
            this._render();
            return;
        }
        const progress = byCost
            ? `(${this._queue.filter((e) => this._checkedSoFar.has(e.locationName)).length + 1}/${this._queue.length})`
            : `(${this._cursor + 1}/${this._queue.length})`;
        const sphereTag = formatSphereTag(head);
        if (!this._currentRegion) {
            // First user:regionMove hasn't arrived yet — wait for it.
            // Don't fail; just keep idle. The next event will retrigger
            // this method.
            this._setStatus(`${sphereTag}waiting for region ${progress}`);
            this._render();
            return;
        }
        // X1 collect detour (opt-in, X1-R3). Before heading for the
        // queue head, sweep any uncollected consumable / mana tiles in
        // the CURRENT region. Detours only ever LENGTHEN playback — they
        // never change which locations get checked or in what order, so
        // winnability is untouched (D5). Each collected tile drops out
        // of the list, so successive calls walk the sweep down to empty
        // and then fall through to the head as normal.
        const detour = this._nextCollectDetour();
        if (detour) {
            this._setStatus(`${sphereTag}collecting tile (${detour.x},${detour.y}) ${progress}`);
            this._publishWalkTo({ kind: 'tile', x: detour.x, y: detour.y });
            this._render();
            return;
        }
        // ⛓ ROUTE EVENTS (opt-in) — the route cleared an event earlier that the goal's room reads: walk to it first.
        if ((this._routeEvents || this._plansAhead()) && this._takeRouteEventStep(head, progress, sphereTag)) {
            this._render();
            return;
        }
        if (head.regionName === this._currentRegion) {
            this._setPlan(this._sphereRoutePlan(head, null));
            this._setStatus(`${sphereTag}walking to "${toldPlaceName(head.locationName)}" ${progress}`);
            this._publishWalkTo({ kind: 'location', name: head.locationName });
            this._render();
            return;
        }
        // Cross-region: route via the PathFinder against the real
        // snapshot (flushed above), so accessibility reflects keys
        // collected so far.
        const { route: path, why } = this._planRoute(this._currentRegion, head.regionName, null, head.locationName, this._mayRestart());
        if (!path) {
            this._setStatus(`error: ${toldIn(why, head.regionName)}`);
            this._isActive = false;
            this._lastPublishedTarget = null;
            this._setPlan(null);
            this._dispatch('stop');
            this._render();
            return;
        }
        // ⛓ BOT PLAN — display only: the route just computed, as the plan (no new pathfinding, no change to the choice).
        this._setPlan(this._sphereRoutePlan(head, path));
        const restart = {
            status: `${sphereTag}restarting (no walk from ${this._currentRegion}) → ${toldPlaceName(head.regionName)} ${progress}`,
            halt: () => { this._isActive = false; this._dispatch('stop'); },
        };
        if (isRestartStep(path.steps[1])) {
            // ⛓ RETURN TO MENU — no walk from here, one from the start: Restart, then route on from the arrival.
            if (!this._takeRestart(restart.status, restart.halt)) restart.halt();
            this._render();
            return;
        }
        if (isBreakStep(path.steps[1])) {
            // ⛓ OBSTACLE EVENTS — break before first use: the route needs this obstacle broken, so it is visited FIRST.
            this._takeBreakStep(path.steps[1], `${toldPlaceName(head.regionName)} ${progress}`, sphereTag);
            this._render();
            return;
        }
        const nextExit = path.steps[1].exitUsed;
        if (!nextExit) {
            this._setStatus(`error: PathFinder returned a step without an exit (${this._currentRegion} → ${toldPlaceName(head.regionName)})`);
            this._isActive = false;
            this._lastPublishedTarget = null;
            this._dispatch('stop');
            this._render();
            return;
        }
        if (this._sendWholeWalk(head.locationName, `${sphereTag}walking to "${toldPlaceName(head.locationName)}" ${progress}`, this._sphereRoutePlan(head, null))) {
            this._render();
            return;
        }
        this._noteHopCredits(path.steps[1]);
        this._setStatus(`${sphereTag}routing via "${toldExitName(this._currentRegion, nextExit)}" → ${toldPlaceName(head.regionName)} ${progress}`);
        this._publishWalkTo({ kind: 'exit', name: nextExit }, { orRestart: { ...restart, goal: head.locationName }, to: path.steps[1].region });
        this._render();
    }

    /**
     * ⛓ RETURN TO MENU — the bot's route from `from` to `to` (procgenCore/restartRoute.js): the graph's walk, or,
     * when the slot declares `return_to_menu` and no walk exists, a route that begins with RESTART. Without the
     * flag the refusal is today's `no path from <from> to <to>`.
     * `goal` (the walk that is about to go there, never a price or an optional step): where no such route exists, what the way
     * needs is opened first (`eventFirst`), and the next plan goes on from there.
     * `mayRestart`: the walk that is about to go there may restart in a world without rooms too (`_mayRestart`); a price never does,
     * so no order of checks changes by it.
     */
    _planRoute(from, to, findPath = null, goal = null, mayRestart = this._escapeFlag()) {
        const rules = this._getRulesJson?.() ?? null;
        const playerId = String(this._getPlayerId?.() ?? '1');
        const eventPath = this._eventPath(rules, playerId);
        return planRoute({
            from,
            to,
            // ⛓ WALK ORDER — a choice prices every candidate over one frozen map (`walkOrder.frozenFindPath`).
            findPath: findPath ?? ((a, b) => this._pathFinder?.findPathWithExits?.(a, b) ?? null),
            rules,
            playerId,
            mayRestart,
            // ⛓ WAVE-6 CONSUMER — never back through an entrance that landed inside a solid.
            ...(this._avoidExits.size > 0 ? { avoid: this._avoidExits } : {}),
            // ⛓ OBSTACLE EVENTS — where the graph has no walk, meet the game-state events the route needs.
            ...(eventPath ? { eventPath } : {}),
            ...(eventPath && goal !== null && !this._isLoopModeActive?.() ? { eventFirst: this._eventFirst(rules, playerId, from, goal) } : {}),
        });
    }

    /**
     * ⚖ (the maintainer 2026-12-29, 66902cd4) `planRoute`'s `eventFirst` for the walk to `goal`. ⛔ Never in circles: a region that
     * the bot has left on its way to open the same thing for the same goal, with nothing more held since, gives no such route again,
     * so what never opens ends with the refusal. A plan made again without leaving the region (a Step, its room loaded anew) is the same one.
     */
    _eventFirst(rules, playerId, from, goal) {
        const find = this._eventPath(rules, playerId, eventFirstFinder);
        return (a, b) => {
            const first = find(a, b);
            if (!first) return null;
            const errand = JSON.stringify([goal, first.event.name, from, this._heldNames().length]);
            if (this._errands.has(errand) && this._errandHere !== errand) return null;
            this._errands.add(errand);
            this._errandHere = errand;
            return first;
        };
    }

    /** Every errand is new again: another walk, or a Restart that has its own limit (a refused exit, a landing in a solid). */
    _forgetErrands() {
        this._errands.clear();
        this._errandHere = null;
    }

    /**
     * ⛓ OBSTACLE EVENTS — the BREAK-BEFORE-FIRST-USE walk for `planRoute` (`procgenCore/eventRoute.js`): crossing
     * credit and goal-first BREAK steps, judged against the state manager's latest snapshot with the events the bot's
     * own hops credited counted as held. null without a snapshot or without game-state events in the slot.
     */
    _eventPath(rules, playerId, finder = eventPathFinder) {
        const ruleHolds = this._ruleHoldsWith(this._creditedEvents);
        if (!ruleHolds) return null;
        return finder({ rules, playerId, ruleHolds, held: () => this._heldNames() });
    }

    /** What the snapshot holds, and the events the bot's own hops credited. */
    _heldNames() {
        return [...new Set([...this._creditedEvents, ...this._heldItems()])];
    }

    /** The names of the items the latest snapshot holds. */
    _heldItems() {
        const inventory = this._stateManagerProxy?.getLatestStateSnapshot?.()?.inventory ?? {};
        return Object.keys(inventory).filter((n) => Number(inventory[n]) > 0);
    }

    /** `(rule, extra) → boolean` on the latest snapshot with `also` and `extra` held too; null without a snapshot. */
    _ruleHoldsWith(also = []) {
        const snapshot = this._stateManagerProxy?.getLatestStateSnapshot?.() ?? null;
        const staticData = this._getStaticData?.() ?? null;
        if (!snapshot || !staticData) return null;
        const interfaces = new Map();
        return (rule, extra) => {
            const names = [...new Set([...also, ...(extra ?? [])])].sort();
            const key = names.join('\u0000');
            if (!interfaces.has(key)) {
                const inventory = { ...(snapshot.inventory ?? {}) };
                for (const n of names) inventory[n] = Math.max(1, Number(inventory[n] ?? 0));
                interfaces.set(key, createSnapshotInterface({ ...snapshot, inventory }, staticData));
            }
            try { return evaluateRule(rule, interfaces.get(key)) === true; } catch { return false; }
        };
    }

    /**
     * ⚖ (the maintainer 2026-12-26, 5d29f88c) In the level of its location the bot plans ONE walk all the way there: walked part
     * by part it can spend on the first part what the next one needs (Seedling's Level 67, a block struck into a hole). The room's
     * controller says whether it has the place and finds a way now (`wayTo`, optional); false = the caller sends the next exit.
     * Not before the rules allow the check: the room can have a way round an obstacle that the rules want broken first (Level 40's
     * "Boss Key 2"), and at its end the check is refused. The region route breaks what is needed, on a step of its own or in passing.
     * `plan`: what the plan display shows for it.
     */
    _sendWholeWalk(name, status, plan = null) {
        if (this._stateManagerProxy?.getLatestStateSnapshot?.()?.locationReachability?.[name] !== 'reachable') return false;
        const target = { kind: 'location', name };
        if (this._isLoopModeActive?.()) return false; // Loop mode goes as before, also in a run that was under way when it came on
        if (this._resolveController()?.wayTo?.(target) !== true) return false;
        if (plan) this._setPlan(plan);
        this._setStatus(status);
        this._publishWalkTo(target, { whole: true });
        return true;
    }

    /** ⛓ OBSTACLE EVENTS — remember the events a hop CREDITS (the game breaks them on it): one about to be walked, or just crossed. */
    _noteHopCredits(step, from = this._currentRegion) {
        const rules = this._getRulesJson?.() ?? null;
        const playerId = String(this._getPlayerId?.() ?? '1');
        const events = gameStateEventsOf(rules, playerId);
        if (events.length === 0) return;
        for (const e of creditsOfHop({ regions: rules?.regions?.[playerId], events, from, step,
            held: [...this._creditedEvents] })) {
            this._creditedEvents.add(e.item);
            this._log.push(`crossing "${step.exitUsed}" passes through ${e.obstacle?.class ?? 'the obstacle'}`
                + `@${e.obstacle?.x},${e.obstacle?.y} at its own cost — credits "${e.name}"`);
        }
    }

    /**
     * ⛓ OBSTACLE EVENTS — a goal-first BREAK step: walk to the event location (the controller maps it to the
     * obstacle, or refuses it by name). The route's target stays where it was; the next region move or check
     * re-plans, and once the game's flag is collected the gated walk exists.
     */
    _takeBreakStep(step, toward, sphereTag = '') {
        const ev = step.event;
        this._setStatus(`${sphereTag}breaking ${ev.obstacle?.class ?? 'an obstacle'}@${ev.obstacle?.x},${ev.obstacle?.y} `
            + `first (${ev.eventId ?? ev.name}) — the route to ${toward} needs it`);
        this._publishWalkTo({ kind: 'location', name: ev.name });
        this._pendingBreak = ev.name;
    }

    /**
     * ⛓ ROUTE EVENTS — the first of `head`'s route events (`routeEvents.routeEventsPlan`: collected by the AP route
     * before it, read by its room) the walk does not hold yet: not in the snapshot's inventory or checked locations,
     * not credited by the bot's own hops, not given up for this goal. null = none (the walk goes on as today).
     */
    _routeEventFor(head) {
        const rules = this._getRulesJson?.() ?? null;
        const playerId = String(this._getPlayerId?.() ?? '1');
        const optional = this._routeEvents || !this._plansAhead();
        if (optional && !this._routeEventPlan) {
            const events = gameStateEventsOf(rules, playerId);
            this._routeEventPlan = events.length
                ? routeEventsPlan({ rules, playerId, sphereData: this._getSphereData?.() ?? [], events })
                : new Map();
        }
        const list = [...this._aheadEvents(head), ...(optional ? this._routeEventPlan.get(head.locationName) ?? [] : [])];
        if (!list.length) return null;
        const snapshot = this._stateManagerProxy?.getLatestStateSnapshot?.() ?? null;
        const inventory = snapshot?.inventory ?? {};
        const checked = new Set(Array.isArray(snapshot?.checkedLocations) ? snapshot.checkedLocations : []);
        return list.find((e) => Number(inventory[e.item] ?? 0) <= 0 && !checked.has(e.name) && !this._creditedEvents.has(e.item)
            && !this._routeEventSkips.has(`${head.locationName}|${e.name}`)) ?? null;
    }

    /**
     * ⛓ ROUTE EVENTS — one step toward `head`'s first unheld route event: in its region, a BREAK step (`_takeBreakStep`:
     * walk to the event location, the snapshot that holds it checked re-plans); elsewhere the first move of the route
     * there (`_planRoute`: an exit, a Restart, or a goal-first break the route itself needs). An event whose rule the
     * walk does not hold, or with no route to it, is given up for this goal BY NAME (logged) and the next is tried;
     * none left = false (the caller walks to the head as today).
     */
    _takeRouteEventStep(head, progress, sphereTag) {
        for (let ev = this._routeEventFor(head); ev; ev = this._routeEventFor(head)) {
            const skip = (why) => {
                this._routeEventSkips.add(`${head.locationName}|${ev.name}`);
                this._log.push(`route event "${ev.name}" before "${toldPlaceName(head.locationName)}" given up: ${why}`);
                if (ev.ahead) this._spareObstacle(ev.name, why);
            };
            const toward = `"${toldPlaceName(head.locationName)}" ${progress} (${ev.ahead ? 'the walk order clears it early: that saves a menu trip'
                : 'the AP route cleared it first and that room reads it'})`;
            if (!this._eventRuleHolds(ev)) { skip('its rule does not hold'); if (ev.ahead) return this._walkWithout(); continue; }
            if (ev.region === this._currentRegion) {
                this._noteRouteEventStep(head, ev, 'break');
                this._routeEventTarget = { goal: head.locationName, name: ev.name };
                this._takeBreakStep({ region: ev.region, exitUsed: null, event: ev }, toward, sphereTag);
                return true;
            }
            const { route: path, why } = ev.ahead ? this._planRoute(this._currentRegion, ev.region, null, null, this._mayRestart())
                : this._planRoute(this._currentRegion, ev.region);
            if (!path) { skip(why ?? `no route from ${this._currentRegion} to ${ev.region}`); if (ev.ahead) return this._walkWithout(); continue; }
            const step = path.steps[1];
            if (ev.ahead) {
                const noUse = isRestartStep(step) && !ev.ahead.restart ? 'only a Restart leads to it from here'
                    : step.exitUsed && (this._wrongDoorCounts().get(exitKey(this._currentRegion, step.exitUsed, ev.name)) ?? 0) >= WRONG_DOORS ? NO_WAY_FROM_HERE : null;
                if (noUse) { skip(noUse); return this._walkWithout(); }
            }
            const restart = {
                status: `${sphereTag}restarting (no walk from ${this._currentRegion}) → ${ev.region} for "${ev.name}"`,
                halt: () => { this._isActive = false; this._dispatch('stop'); },
            };
            if (isRestartStep(step)) {
                this._noteRouteEventStep(head, ev, 'restart');
                if (!this._takeRestart(restart.status, restart.halt)) restart.halt();
                return true;
            }
            if (isBreakStep(step)) {
                this._noteRouteEventStep(head, ev, 'route-break');
                this._takeBreakStep(step, `${ev.region} for "${ev.name}", before ${toward}`, sphereTag);
                return true;
            }
            if (!step?.exitUsed) { skip(`the route to ${ev.region} has a step without an exit`); continue; }
            this._noteRouteEventStep(head, ev, 'route');
            this._noteHopCredits(step);
            this._setStatus(`${sphereTag}routing via "${step.exitUsed}" → ${ev.region} for ${ev.eventId ?? ev.name} first — before ${toward}`);
            if (ev.ahead) this._aheadExit = { goal: head.locationName, name: ev.name, region: this._currentRegion, exit: step.exitUsed };
            this._publishWalkTo({ kind: 'exit', name: step.exitUsed }, { orRestart: { ...restart, goal: ev.name } });
            return true;
        }
        return false;
    }

    /** An obstacle of the plan was given up before the walk to it began: plan again without it, and go on. */
    _walkWithout() {
        this._publishNextWalkTo();
        return true;
    }

    /**
     * ⛓ ROUTE EVENTS — the walk to a route event's location was refused (synchronously, or later by `walkFailed`): the
     * step is OPTIONAL (no rule names the event), so it is given up for that goal BY NAME and the walk re-plans — the
     * goal is then walked as it is with the step off. false = not a route-event walk (the caller's named stop).
     */
    _giveUpRouteEventWalk(target, reason) {
        const way = this._aheadExit; // the exit on the way to an obstacle of the plan: with no way there, none to it
        const at = target?.kind === 'exit' && way?.exit === target.name && way.region === this._currentRegion ? way
            : target?.kind === 'location' && target.name === this._routeEventTarget?.name ? this._routeEventTarget : null;
        if (!at) return false;
        const planned = this._plansAhead() && this._ahead.eventsBefore(at.goal).some((e) => e.name === at.name);
        if (planned) this._spareObstacle(at.name, reason); // also after a Step: the next one goes on without it
        if (!this._walking()) return false;
        if (planned) {
            if (this._walkToCall) this._walkToCall.verdict = 'given up'; // its own answer says nothing more
        }
        this._routeEventTarget = null;
        this._pendingBreak = null;
        this._lastPublishedTarget = null;
        this._routeEventSkips.add(`${at.goal}|${at.name}`);
        this._log.push(`route event "${at.name}" before "${at.goal}" given up: the walk to it failed — ${reason}`);
        this._publishNextWalkTo();
        return true;
    }

    /** ⛓ ROUTE EVENTS — does the event's own rule hold now (the snapshot, with the bot's credited events held)? */
    _eventRuleHolds(ev) {
        if (!ev.rule) return true;
        const snapshot = this._stateManagerProxy?.getLatestStateSnapshot?.() ?? null;
        const staticData = this._getStaticData?.() ?? null;
        if (!snapshot || !staticData) return false;
        const inventory = { ...(snapshot.inventory ?? {}) };
        for (const n of this._creditedEvents) inventory[n] = Math.max(1, Number(inventory[n] ?? 0));
        try { return evaluateRule(ev.rule, createSnapshotInterface({ ...snapshot, inventory }, staticData)) === true; } catch { return false; }
    }

    /** ⛓ ROUTE EVENTS — record a step (one row per (goal, event, how), in order) for readouts and rows. */
    _noteRouteEventStep(head, ev, how) {
        const last = this._routeEventSteps[this._routeEventSteps.length - 1];
        if (last && last.goal === head.locationName && last.event === ev.name && last.how === how) return;
        this._routeEventSteps.push({ goal: head.locationName, event: ev.name, eventId: ev.eventId ?? null, how });
    }

    /**
     * ⛓ ROPE GOAL — `stateManager:snapshotUpdated`: the re-plan after a goal-first BREAK step. The game's flag collects
     * the event as a LOCAL check (`seedlingRegionGlue._eventCollect`), never a `user:locationCheck`, so neither of the
     * two events that advance the bot (`onLocationCheck`, `onRegionMove`) comes — the walk ended on the broken obstacle
     * and nothing asked for the next one (measured: L16's rope cut and collected, then the bot silent to the budget).
     * The snapshot that holds the event location checked is the signal; any other snapshot is a no-op. The discovery
     * source waits the same way for an event's place it walks to as a goal (`_publishNextDiscoveryGoal`).
     */
    onSnapshotUpdated() {
        // ⛓ CONNECTED CHECKS — the server's echo marked the awaited check: it landed (once; _acceptLocationCheck clears it).
        const awaited = this._awaitingServerCheck;
        if (awaited) {
            const held = this._stateManagerProxy?.getLatestStateSnapshot?.()?.checkedLocations;
            if (Array.isArray(held) && held.includes(awaited)) {
                this._log.push(`"${awaited}" confirmed by the server`);
                this._acceptLocationCheck(awaited);
            }
        }
        // ⛓ THE MYSTERY PAGE — the question it was asked for is checked, and no check of the page's is on its way: somebody
        // else checked it (a server's release after the goal, another client). It arrived all the same.
        const asked = this._pageAsked;
        if (asked && this._waitsFor(asked) && !this._checksInFlight.has(asked) && !this._checkedSoFar.has(asked)
            && this._stateManagerProxy?.getLatestStateSnapshot?.()?.checkedLocations?.includes?.(asked)) {
            this._log.push(`"${asked}" is checked already — going on`);
            this._acceptLocationCheck(asked);
        }
        const name = this._pendingBreak;
        if (!name || !(this._walking() || this._clickWalk || this._pendingManualTarget)) return;
        const checked = this._stateManagerProxy?.getLatestStateSnapshot?.()?.checkedLocations;
        if (!Array.isArray(checked) || !checked.includes(name)) return;
        this._pendingBreak = null;
        this._log.push(`"${name}" collected by the game — re-planning the route`);
        if (this._walking()) this._publishNextWalkTo();
        else this._dispatchPendingManualTarget();
        this._render();
    }

    /** ⛓ OBSTACLE EVENTS — the queue rows left to the game, and the events the bot's hops credited. */
    getEventState() {
        return { leftToGame: [...this._leftToGame], credited: [...this._creditedEvents] };
    }

    /**
     * Execute a RESTART step: the Menu panel's Restart (the button's own path — a reset move to the restart
     * target, then `menuPanel:restarted`, which the substrate answers with the start hop). Never an exit walkTo.
     * Returns false (with a named status) when no Restart is wired or it did not move the player.
     *
     * ⛓ WALK IDENTITY (b) — never at a wall-clock tick of a PLAYING leg: the active controller's
     * `settleBeforeRestart()` answers null (restart now — every controller without it, and one with nothing
     * playing) or a promise that resolves when its leg reached its end. The Restart is then taken in that turn;
     * meanwhile `_takeRestart` answers true (the step is pending) and `onFail` is the caller's own stop for a
     * Restart that, taken later, did not answer. A stop / reset / region move during the wait drops it.
     * `onTaking` runs right before the Restart itself, now or later.
     */
    _takeRestart(statusText, onFail = null, onTaking = null) {
        if (typeof this._restart !== 'function') {
            this._setStatus(`error: ${this._currentRegion ?? '?'}: the route needs a Restart and no Restart is wired`);
            return false;
        }
        const controller = this._resolveController();
        let wait = null;
        try {
            wait = typeof controller?.settleBeforeRestart === 'function' ? controller.settleBeforeRestart() : null;
        } catch (_e) {
            wait = null;
        }
        if (!wait || typeof wait.then !== 'function') { onTaking?.(); return this._restartNow(statusText); }
        const token = ++this._restartDeferToken;
        const from = this._currentRegion;
        this._restartDeferred = { from, statusText };
        this._lastPublishedTarget = null;
        this._setStatus(`${statusText} — waiting for the leg to reach its end`);
        wait.then((r) => r, () => null).then((r) => {
            if (token !== this._restartDeferToken) return;
            this._restartDeferred = null;
            const ended = r?.ended === true;
            this._restartDeferrals.push({ from, ended, timedOut: r?.timedOut === true, waitedMs: r?.waitedMs ?? null });
            onTaking?.();
            const ok = this._restartNow(ended ? statusText : `${statusText} (the leg did not reach its end: cut)`);
            if (!ok && typeof onFail === 'function') onFail();
            this._render();
        });
        return true;
    }

    /** ⛓ WALK IDENTITY (b) — drop a deferred Restart (its wait resolves into nothing). */
    _dropRestartDeferral() {
        this._restartDeferToken += 1;
        this._restartDeferred = null;
    }

    /** The Restart itself (the Menu panel's), in this turn. */
    _restartNow(statusText) {
        const from = this._currentRegion;
        const rules = this._getRulesJson?.() ?? null;
        const target = restartTargetFor(rules, this._getPlayerId?.() ?? '1');
        this._lastPublishedTarget = null;
        this._walkNote = null;
        this._walkHold = null;
        this._setStatus(statusText);
        // Pending BEFORE the call: the reset move and the start hop may be delivered synchronously inside it.
        this._restartPending = { from, target };
        let result = null;
        try {
            result = this._restart();
        } catch (e) {
            this._restartPending = null;
            this._setStatus(`error: ${from ?? '?'}: Restart threw — ${e?.message ?? e}`);
            return false;
        }
        if (!result) {
            this._restartPending = null;
            this._setStatus(`error: ${from ?? '?'}: the route needs a Restart and the Menu panel's Restart did not answer`);
            return false;
        }
        if (result.mode === 'world' && !result.target) {
            this._restartPending = null;
            this._setStatus(`error: ${from ?? '?'}: Restart has no target (no declared start region)`);
            return false;
        }
        if (result?.mode && result.mode !== 'world') {
            this._restartPending = null;
            this._setStatus(`error: ${from ?? '?'}: Restart answered mode "${result.mode}", which does not return to the menu`);
            return false;
        }
        this._routeStats.restarts += 1;
        this._goOnFromTheMenu(statusText);
        return true;
    }

    /**
     * Nobody took the start hop ("Skip the menu" off, several exits, a world whose Restart ends on the menu): the player still
     * stands on the restart target when the Restart is over, so the bot takes the route's own exit from there (⚖ the
     * maintainer 2026-12-26, 7ee268d2). A hop that was taken has moved the player by now: a Restart's moves all land in its
     * own turn. A stepped Restart was the step; the next one takes the exit.
     */
    _goOnFromTheMenu(statusText) {
        const pending = this._restartPending;
        if (!pending || (this._getCurrentRegion?.() ?? this._currentRegion) !== pending.target) return;
        this._restartPending = null;
        this._setStatus(statusText);
        if (this._walking()) this._publishNextWalkTo();
        if (this._pendingManualTarget) this._dispatchPendingManualTarget();
    }

    /** ⛓ RETURN TO MENU — the Restart the bot is waiting on (`{from, target}`), or null. */
    getRestartPending() { return this._restartPending ? { ...this._restartPending } : null; }

    /** ⛓ WALK IDENTITY (b) — the Restart waiting on the leg (`{from, statusText}`), or null; and the resolved waits. */
    getRestartDeferred() { return this._restartDeferred ? { ...this._restartDeferred } : null; }
    getRestartDeferrals() { return this._restartDeferrals.map((d) => ({ ...d })); }

    /**
     * Round-trip a ping through the stateManager worker so any pending
     * snapshotUpdated messages are applied to the proxy's uiCache
     * before the caller reads it. Returns null when no proxy is wired
     * so the caller can skip the await entirely — `await null` would
     * still defer to a microtask and break test bots that drive the
     * dispatcher handlers synchronously.
     */
    _flushSnapshot() {
        if (!this._stateManagerProxy?.pingWorker) return null;
        return this._stateManagerProxy
            .pingWorker('playbackBot:flush')
            .catch(() => { /* timeout / worker error — fall through */ });
    }

    /**
     * ⚖ (the maintainer 2026-12-29, 5a2fafdc) The room has no way from where the player stands to the exit the bot wants (Seedling's
     * Level 89: below the waterfall): Restart, and walk there from the start. `orRestart` = `{goal, status, halt}`, from the caller
     * that knows what the exit is for; an exit the player named has none. Once per exit and goal, or the bot would go in circles.
     * → 'restart', 'again' (the same exit refused for the same goal), or null: no Restart here.
     */
    _refusedExitVerdict(target, orRestart) {
        if (!orRestart) return null;
        // `false` is also the answer of a panel that does not show this region (yet): that says nothing about the way.
        if (this._resolveController()?.hasGoal?.(this._currentRegion) === undefined) return null;
        return this._oneRestartFor(target, orRestart);
    }

    /** 'restart' the first time for this exit and goal, then 'again'; null where the bot has no Restart. */
    _oneRestartFor(target, { goal }) {
        if (typeof this._restart !== 'function' || !this._escapeFlag() || this._isLoopModeActive?.()) return null;
        const key = exitKey(this._currentRegion, target.name, goal);
        if (this._refusedExits.has(key)) return 'again';
        this._refusedExits.add(key);
        return 'restart';
    }

    /** Every exit is a new try: another walk, or the player ended this one. */
    _forgetRefusedExits() {
        this._refusedExits.clear();
        this._startedOverWith = null;
        this._wrongDoors.clear();
        this._sentToExit = null;
        this._aside.clear();
    }

    /**
     * ⚖ (the maintainer 2026-12-29, 3a7db6e3) ⛓ BACK AND FORTH — the player leaves the room they were sent to an exit of. By another
     * door, to another region than that exit's, it is counted: a walker can end at any door (Seedling's), and the bot would send them
     * back without end. The very door they were sent to is never wrong, wherever it lands. Not a door: a Restart or a teleport (no `exitName`). Read off what was sent, never off the walk's own state:
     * a walker can say that its walk is over before the move comes.
     */
    _noteDoorTaken(to, exitName) {
        const sent = this._sentToExit ?? this._passedStep();
        if (!sent || to === this._currentRegion) return; // the same room loaded anew: the walk stands
        this._sentToExit = null;
        if (!exitName || exitName === sent.name || sent.region !== this._currentRegion || this._isLoopModeActive?.()) return;
        const meant = this._exitTargetRegion(sent.region, sent.name);
        if (!meant || meant === to) return;
        const counts = this._wrongDoorCounts(), key = exitKey(sent.region, sent.name, sent.goal);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    /**
     * Discovery: the exit its plan has for the region the player leaves without having been sent to one there, or null. A part of a level can be
     * nothing but the stair out of it (Seedling's Level 71, to 76): who enters it is gone before the next order, and an exit that starts
     * there is never tried.
     */
    _passedStep() {
        const plan = this._walking() && this._usesDiscovery() && !this._wholeWalk ? this._discoveryPlan : null; // one whole walk takes its own way
        const step = plan?.hops?.find((h) => h.from === this._currentRegion);
        return step ? { region: step.from, name: step.exit, goal: passed(goalOf(plan)) } : null;
    }

    /** The counts, empty again once anything new was checked or opened (an event comes with the snapshot, as an item held). */
    _wrongDoorCounts() {
        const now = `${this._checkedSoFar.size} ${this._heldNames().length}`;
        if (now !== this._wrongDoorsAt) this._wrongDoors.clear();
        this._wrongDoorsAt = now;
        return this._wrongDoors;
    }

    /**
     * Twice another door, for the same exit and goal: the exit counts as one there is no way to. One Restart, else the stop.
     * `region`: where the exit is. Discovery puts it aside instead of the stop; `passing`, where nobody was sent to it, instead of
     * the Restart too, which can't help there. → true: it is not walked to.
     */
    _neverGetsTo(target, orRestart, region = this._currentRegion, { passing = false } = {}) {
        if (target.kind !== 'exit' || !orRestart || this._isLoopModeActive?.()) return false;
        if ((this._wrongDoorCounts().get(exitKey(region, target.name, orRestart.goal)) ?? 0) < WRONG_DOORS) return false;
        this._sentToExit = null;
        this._lastPublishedTarget = null;
        if (passing) return this._putAside(target, ONLY_PASSED, { region, passing });
        if (this._oneRestartFor(target, orRestart) === 'restart') {
            this._restartForRefusedExit(orRestart);
            return true;
        }
        if (this._putAside(target, NO_WAY_FROM_HERE)) return true;
        this._dispatch('stop'); // no walk begins here, and a walker whose clock runs on would play by itself
        this._pendingManualTarget = null; // a Manual walk-to is over, as a click's walk is by the words below
        this._setStatus(this._noWayWords(target, NO_WAY_FROM_HERE));
        return true;
    }

    _restartForRefusedExit({ status, halt }) {
        this._orRestart = null;
        this._wrongDoors.clear();
        this._forgetErrands();
        if (!this._takeRestart(status, halt)) halt();
    }

    /**
     * The same, found by the walker after it took the target: `noPath` on `playback:walkFailed`. It can come while `walkTo` still
     * runs; the Restart then waits until that has returned (`_publishWalkTo`). → true: the walk goes on by a Restart.
     */
    _noWayToExit(target) {
        const orRestart = this._shownTarget?.region === this._currentRegion && this._shownTarget.target.name === target.name ? this._orRestart : null;
        // Discovery's own: the walker has looked, whether or not it can say which region it shows (`hasGoal`).
        const own = orRestart && this._isDiscoveryWalk(target);
        const verdict = own ? this._oneRestartFor(target, orRestart) : this._refusedExitVerdict(target, orRestart);
        if (own && verdict !== 'restart') return this._putAside(target, NO_WAY_FROM_HERE);
        if (this._walkToCall) this._walkToCall.verdict = verdict;
        else if (verdict === 'restart') this._restartForRefusedExit(orRestart);
        if (verdict === 'again') this._setStatus(this._noWayWords(target, NO_WAY_FROM_HERE));
        return verdict !== null;
    }

    _noWayWords(target, why) {
        return `error: ${this._currentRegion ?? '?'}: the bot cannot walk to ${target.kind} "${this._toldTarget(target)}" — ${why}`;
    }

    /** `to`: the region the route goes to by this exit; for `_directAct` alone, no controller is told. */
    _publishWalkTo(target, { whole = false, orRestart = null, to = null } = {}) {
        // ⛓ ROPE GOAL — any other target ends the pending BREAK step (the route moved on without it).
        if (this._pendingBreak !== null && !(target.kind === 'location' && target.name === this._pendingBreak)) this._pendingBreak = null;
        if (this._routeEventTarget && !(target.kind === 'location' && target.name === this._routeEventTarget.name)) this._routeEventTarget = null;
        if (this._aheadExit && !(target.kind === 'exit' && target.name === this._aheadExit.exit)) this._aheadExit = null;
        // De-dupe identical consecutive walkTo: an event mid-leg can
        // re-enter _publishNextWalkTo without changing the head, and
        // re-issuing the same walkTo would just have the controller
        // re-plan to the same target. The signature includes the
        // current region because the same exit name (e.g. "exit_1")
        // appears in multiple regions — without the region prefix,
        // a same-named exit in a different region would be silently
        // skipped after a region transition, leaving the controller
        // with no target. For tile targets the sig must also include
        // (x,y) since `name` is undefined.
        const tail = target.kind === 'tile'
            ? `${target.x},${target.y}`
            : `${target.name}`;
        const sig = `${this._currentRegion}:${target.kind}:${tail}`;
        // before the look at `sig`: a Stop forgets it, and the Play after it goes on with the same target
        this._sentToExit = target.kind === 'exit' && orRestart ? { region: this._currentRegion, name: target.name, goal: orRestart.goal } : null;
        if (sig === this._lastPublishedTarget) return;
        this._panelFirst.forget();
        this._lastPublishedTarget = sig;
        this._targetStands = false;
        this._sentAtStop = this._stops;
        this._wholeWalk = whole;
        this._shownTarget = { region: this._currentRegion, target }; // what `sig` is made of, for the Target line
        this._orRestart = orRestart;
        // ⛓ S2 — a new target: the last walk's note is stale.
        this._walkNote = null;
        this._walkHold = null;
        this._pageAsked = null;
        if (this._neverGetsTo(target, orRestart)) return;
        if (this._askPageFor(target)) { this._targetStands = true; return; }
        if (this._isPlainRegion() && !this._resolveController()) {
            this._directAct(target, this._toldTarget(target), to);
            return;
        }
        // A substrate whose registry entry declares NO controller (flash and
        // both Seedling entries today) can never take this target. `_dispatch`
        // reads that as "no panel mounted yet" and returns undefined, so the
        // bot used to wait forever for a check that could never come — the
        // same silent stall as the unresolved-target case below. A controller
        // that is declared but returns null (a panel still mounting) is
        // transient and keeps the silent path.
        const undeclared = this._undeclaredControllerSubstrate();
        if (undeclared) {
            this._setStatus(
                `error: ${this._currentRegion ?? '?'} is a ${undeclared} region, and `
                + `${undeclared} has no playback controller — the bot cannot walk it`,
            );
            return;
        }
        if (!this._waitsForPanel(target, orRestart, to)) this._sendWalkTo(target, orRestart, to);
    }

    /** Is the panel of this room's game missing? Then `target` goes out once it is there, if it is still the one (`panelFirst.js`). */
    _waitsForPanel(target, orRestart, to = null) {
        if (this._inLoopMode()) return false;
        const from = this._currentRegion, sig = this._lastPublishedTarget;
        const waits = this._panelFirst.holds(this._gamePanelType(from), this._resolveController(), () => {
            if (this._inLoopMode() || this._currentRegion !== from || this._lastPublishedTarget !== sig || !this._onItsWay()) return;
            this._sendWalkTo(target, orRestart, to);
            this._render();
        }, () => this._render());
        if (waits) this._render();
        return waits;
    }

    /** What the status line says while the walk waits for a panel the player closed, or null. Said over the status, which comes back after it. */
    _panelWords() {
        const type = this._panelFirst.closedPanel();
        if (!type || this._inLoopMode() || !this._onItsWay()) return null;
        const title = centralRegistry.panelComponents?.get?.(type)?.moduleInfo?.title ?? type; // as Quick Launch names it
        return `waiting: open the "${title}" panel in Quick Launch, so that the bot can go on`;
    }

    /** Is a walk of the bot under way: a run, a click's walk, a Manual walk-to, or a Step until its check is made or its exit taken? */
    _onItsWay() {
        if (this._walking() || this._clickWalk || this._pendingManualTarget) return true;
        const { kind, name } = this._shownTarget?.target ?? {};   // `onRegionMove` forgets the target of a Step's exit
        return this._lastPublishedTarget !== null && this._sentAtStop === this._stops
            && !(kind === 'location' && this._stateManagerProxy?.getLatestStateSnapshot?.()?.checkedLocations?.includes(name));
    }

    /** The panel component type of `region`'s game, or null. */
    _gamePanelType(region) {
        return substrateRegistry.get(this._resolveSubstrateId(region))?.panelComponentType ?? null;
    }

    /** `ui:panelManuallyClosed` and `ui:panelReady`, by panel type. */
    onPanelClosed(type) {
        this._panelFirst.onClosed(type);
        setTimeout(() => this._onPanelGone(type), 0);   // the event comes before the panel is gone
    }

    /** The walk under way stands still when its game went with the panel: it is asked for again once the panel is open. */
    _onPanelGone(type) {
        if (type !== this._gamePanelType(this._currentRegion) || this._lastPublishedTarget === null || !this._onItsWay()) return;
        if (this._waitsForPanel(this._shownTarget.target, this._orRestart)) this._dispatch('stop');   // it would go on looking for its page
    }

    onPanelReady(type) { this._panelFirst.onReady(type); }

    /**
     * Asked while a room loads: does its game stay in the background? It does when the Bot opened its panel, nobody has shown
     * it since, and the Bot's own walk brought the player here (a run, a Step, a click's walk or a Manual walk-to). The Bot
     * hears of a move after the room has loaded, so its own state is still that of the walk. So is the app's current region:
     * the room that loads is known to its game alone, which names its panel.
     * @param {string} panelType
     */
    holdsGameBack(panelType) {
        return !this._inLoopMode() && this._panelFirst.isBehind(panelType) && this._onItsWay();
    }

    _sendWalkTo(target, orRestart, to) {
        // The pace, BEFORE the target, to the controller that takes it (each region has its own): a controller
        // whose walk is a request to its game (the mystery page's careful reader) must know it when the request
        // goes out, and the clock commands (`instant`, `step`) only follow. Optional; no other controller has it.
        this._dispatch('setInstant', [this._instantMode === true]);
        if (target.kind === 'location' && this._resolveController()?.asksPage === true) this._pageAsked = target.name;
        // A controller that cannot RESOLVE the target reports false. That
        // happens when the router picks an exit the substrate has no tile for
        // — e.g. a region-atlas crossing the maze projection deliberately
        // walled, which the AP graph still lists. Before this the panel logged
        // a console.warn and returned, the visualizer got no target, and the
        // bot waited for a transition that could never come: a SILENT STALL,
        // indistinguishable from slow progress. Make it terminal and named.
        const call = { verdict: null };
        this._walkToCall = call;
        const answer = this._dispatch('walkTo', [target]);
        this._walkToCall = null;
        if (call.verdict === 'restart') this._restartForRefusedExit(orRestart);
        if (call.verdict !== null || answer === false) this._sentToExit = null; // not taken: nobody was sent
        if (call.verdict !== null) return; // no target stands: no clock
        if (answer === false) {
            // ⛓ DIRECT PLAY — a plain region's controller (the Maze Room panel, mounted for another preset) has no
            // tile for it: the bot plays the region itself.
            if (this._isPlainRegion()) {
                this._directAct(target, this._toldTarget(target), to);
                return;
            }
            // ⛓ Seedling JS J2 — a controller that knows WHY it refused says
            // so (`lastRefusal`): e.g. a generated Seedling room under the wasm
            // runtime, which has no feet. Without one, the router's case.
            const why = this._resolveController()?.lastRefusal;
            this._lastPublishedTarget = null;   // it was not taken: Play asks again, the way may be open by then
            if (this._giveUpRouteEventWalk(target, typeof why === 'string' && why ? why : 'the controller has no target for it')) return;
            const known = typeof why === 'string' && why;
            const verdict = known ? null : this._refusedExitVerdict(target, orRestart);
            if (verdict === 'restart') { this._restartForRefusedExit(orRestart); return; }
            // Only a panel that shows this region can say so: while a room loads, `false` says nothing about the place.
            if (!known && this._resolveController()?.hasGoal?.(this._currentRegion) !== undefined
                && this._putAside(target, target.kind === 'exit' ? NO_WAY_FROM_HERE : NO_TILE)) return;
            this._setStatus(known || verdict === 'again'
                ? this._noWayWords(target, known ? toldIn(why, target.name) : NO_WAY_FROM_HERE)
                : `error: ${this._currentRegion ?? '?'} has no tile for `
                + `${target.kind} "${this._toldTarget(target)}" — the router picked a target the `
                + 'substrate cannot reach',
            );
            return;
        }
        // Make sure the controller's clock is ticking. The sphere
        // queue's play() pattern is "set target, then start clock";
        // manual walkTos (a panel's click, manual input, cross-region
        // routing) need the same kick so the controller actually
        // executes the plan instead of sitting on a target with a
        // stopped clock. Under Instant the kick is 'instant', as in the
        // discovery path: every leg stays instant, not only the first
        // ('play' would also clear a Seedling controller's `_instant`).
        this._targetStands = true;
        this._dispatchClock();
    }

    /**
     * ⛓ DIRECT PLAY (loop-mode-bot S1) — true when the current region has no substrate (no preset sidecar) and the
     * bot can publish: a plain rules.json region. It is played through the dispatcher when no controller resolves
     * for it, or when the one that resolves (the maze fallback) refuses the walk. A region a substrate owns never
     * qualifies (its controller may still be mounting).
     */
    _isPlainRegion() {
        if (!this._publish || !this._currentRegion) return false;
        const rulesJson = this._getRulesJson?.() ?? null;
        const playerId = String(this._getPlayerId?.() ?? '1');
        return !rulesJson?.preset_sidecars?.[playerId]?.[this._currentRegion];
    }

    /**
     * ⛓ THE MYSTERY PAGE — the question a plain region's location stands for (`{story, question}`), or null: no case in
     * this slot, another location, a region its substrate plays (the `mystery` controller asks there), or loop mode.
     */
    _pageQuestion(target) {
        if (target?.kind !== 'location' || !this._mysteryPage || this._isLoopModeActive?.() || !this._isPlainRegion()) return null;
        const block = this._mysteryPage.caseOf?.() ?? null;
        const question = block?.questionOfLocation?.[target.name];
        return question ? { story: block.story, question } : null;
    }

    /** Is a check in the current region the mystery page's to make (a case's plain region, or the `mystery` substrate)? */
    _asksPageHere() {
        if (this._resolveController()?.asksPage === true) return true;
        return (this._queue ?? []).some((e) => e.regionName === this._currentRegion
            && this._pageQuestion({ kind: 'location', name: e.locationName }) !== null);
    }

    /**
     * Have the mystery page solve the question `target` stands for; its check comes as the page's solved question. Never
     * the bot's own check: a page that cannot be asked is a named stop. The ☑ Instant box is the pace (⚖ the maintainer
     * 2026-12-16, 1062cedc). → false when the target is no question of the case.
     */
    _askPageFor(target) {
        const asked = this._pageQuestion(target);
        if (!asked) return false;
        this._cancelDirectTimer();
        this._directOnce = false;
        this._pageAsked = target.name;
        const answer = this._mysteryPage.solveQuestion({
            ...asked, location: target.name, regionId: this._currentRegion, instant: this._instantMode === true,
        });
        if (answer !== true) this.onWalkFailed({ target, reason: answer });
        return true;
    }

    /**
     * ⛓ THE FINISHING READ — every check of the run is in, so the page reads the rest of the case: the questions the
     * goal did not need, and the story to its end (⚖ the maintainer 2026-12-16, 1062cedc and 6fe0f68e). Only for a case
     * the bot asks by name; once it is done it is not asked again. It never waits for a paper: what cannot be finished
     * ends the run with the reason, and Play asks again. → true when the page has it (the run is not over).
     */
    _finishCase(visited) {
        if (this._finishing) {
            this._setStatus(FINISHING_STATUS);
            this._render();
            return true;
        }
        const asked = this._caseFinished ? null : (this._queue ?? [])
            .map((e) => (e.regionName === this._currentRegion ? this._pageQuestion({ kind: 'location', name: e.locationName }) : null))
            .find(Boolean);
        if (!asked) return false;
        const run = { visited };
        this._finishing = run;
        this._isActive = true;      // a Step that drained the queue shows a Stop for it too
        this._lastPublishedTarget = null;
        this._pageAsked = null;
        this._setPlan(null);
        this._setStatus(FINISHING_STATUS);
        const onEnd = (outcome) => {
            // Stopped by the bot, or a later run's: not this one's to report.
            if (this._finishing !== run) return;
            this._finishing = null;
            this._isActive = false;
            const finished = `finished — ${visited} location${visited === 1 ? '' : 's'} visited`;
            this._caseFinished = outcome?.state === 'done';
            if (this._caseFinished) this._setStatus(finished);
            else if (outcome?.state === 'waiting' && outcome.papersMissing) this._setStatus(`${finished}. The case still needs papers that have not arrived.`);
            else this._setStatus(`error: the mystery page could not finish the case — ${outcome?.reason ?? outcome?.state}`);
            this._render();
        };
        const answer = this._mysteryPage.finishCase({ story: asked.story, instant: this._instantMode === true, onEnd });
        if (answer !== true) onEnd({ state: 'failed', reason: answer });
        this._render();
        return true;
    }

    /**
     * The bot stopped: the page's request ends with it, and the target is forgotten, so that the next Play asks again
     * (the page was told to stop: nothing else would). Only for a target the page was asked for.
     */
    _stopPage() {
        if (this._finishing) {
            this._finishing = null;
            this._mysteryPage?.stopSolving?.();
            this._setStatus('stopped — the case is not finished. Press Play to go on.');
            this._render();
            return;
        }
        if (this._pageAsked === null) return;
        this._pageAsked = null;
        this._lastPublishedTarget = null;
        this._mysteryPage?.stopSolving?.();
    }

    /** The region an exit of `regionName` leads to, from static data (null when unknown). */
    _exitTargetRegion(regionName, exitName) {
        const exits = this._getStaticData?.()?.regions?.get?.(regionName)?.exits;
        if (!Array.isArray(exits)) return null;
        return exits.find((e) => e?.name === exitName)?.connected_region ?? null;
    }

    /**
     * Does the route from `here` to `to` go back through the way in `exitName` of `to`? The route finder takes one only where exits
     * count as both ways, `here` has no exit of its own to `to`, and the way in is open (`shared/pathfinder.js`): it has decided, this
     * only knows it again. An exit of `here` with the same name leads somewhere else then.
     */
    _isWayBack(here, exitName, to) {
        const leads = (from, into) => !!this._getStaticData?.()?.regions?.get?.(from)?.exits?.some?.((e) => e?.name === exitName && e.connected_region === into);
        return !!to && !leads(here, to) && leads(to, here);
    }

    /**
     * Perform `target` directly, one action per tick at the bot's rate (immediately under Instant, once under
     * Step). The outcome comes back through the bot's own receivers (onLocationCheck / onRegionMove), which only
     * count what LANDED, so a refused action leaves the cursor where it was and the status says why.
     */
    _directAct(target, tail, routeTo = null) {
        const here = this._currentRegion;
        if (this._isLoopModeActive?.()) {
            // Loop mode: only the Loops queue may act honestly (a direct check in a plain region would cost no mana).
            this._setStatus(`waiting: ${here} is a plain region in loop mode — the bot does not play loop mode yet`);
            return;
        }
        let eventName;
        let payload;
        if (target.kind === 'location') {
            eventName = 'user:locationCheck';
            payload = { locationName: target.name, regionName: here, originator: 'PlaybackBot', fromBot: true };
        } else if (target.kind === 'exit') {
            const to = this._isWayBack(here, target.name, routeTo) ? routeTo : this._exitTargetRegion(here, target.name);
            if (!to) {
                this._setStatus(`error: ${here} has no exit "${toldExitName(here, target.name)}" in the static data`);
                return;
            }
            eventName = 'user:regionMove';
            payload = { sourceRegion: here, targetRegion: to, exitName: target.name, originator: 'PlaybackBot', fromBot: true };
        } else {
            this._setStatus(`error: ${here} is a plain region — it has no ${target.kind} "${tail}" to walk to`);
            return;
        }
        this._cancelDirectTimer();
        const delayMs = this._instantMode ? 0 : Math.round(1000 / Math.max(0.01, this._rate || DEFAULT_RATE_HZ));
        this._directTimer = setTimeout(() => {
            this._directTimer = null;
            if (!this._isActive && !this._directOnce && !this._clickWalk) return;
            this._directOnce = false;
            // The player has left meanwhile (a Restart, a click): the action was this region's.
            if (this._currentRegion !== here) return;
            this._publish(eventName, payload);
        }, delayMs);
    }

    _cancelDirectTimer() {
        if (this._directTimer) clearTimeout(this._directTimer);
        this._directTimer = null;
    }

    /**
     * Resolve the active substrate's PlaybackController and invoke
     * `method(...args)` on it. Silent no-op when no controller is
     * available (e.g. no panel mounted yet, no current region known).
     *
     * Controller methods return void or Promise<void>; the bot is
     * fire-and-forget and does not await. Iframe-backed controllers
     * (e.g. textAdventureSubstrateWrapper) naturally produce a promise
     * via the postMessage round-trip. Swallow any rejection here so an
     * iframe-side error doesn't leak as an unhandled promise rejection.
     */
    _dispatch(method, args = []) {
        const controller = this._resolveController();
        if (!controller) return undefined;
        const fn = controller[method];
        if (typeof fn !== 'function') return undefined;
        try {
            const result = fn.apply(controller, args);
            if (result && typeof result.then === 'function') {
                result.catch(() => { /* fire-and-forget */ });
                return undefined;
            }
            return result;
        } catch (e) {
            if (typeof window !== 'undefined' && window.logger) {
                window.logger.warn('playbackBot', `controller.${method} threw`, e);
            }
            return undefined;
        }
    }

    /**
     * Find the PlaybackController for the active substrate. If a
     * `getActiveController` resolver was injected, use it. Otherwise
     * default to looking up `_currentRegion`'s substrate via the
     * loaded rules.json's preset_sidecars and asking
     * substrateRegistry. Non-procgen presets (no preset_sidecars)
     * fall back to the maze substrate, preserving the bot's
     * pre-mixed-substrate behaviour. No order goes to a game that hasn't the
     * player: outside the games' regions there is none, and the bot acts itself.
     */
    _resolveController() {
        const substrateId = this._resolveSubstrateId(this._currentRegion);
        if (substrateId === null) return null;
        if (this._getActiveController) return this._getActiveController() ?? null;
        return substrateRegistry.get(substrateId)?.getPlaybackController?.() ?? null;
    }

    /**
     * The current region's substrate id when its registry entry is present
     * and declares no `getPlaybackController` at all; null otherwise
     * (including whenever a `getActiveController` resolver was injected,
     * and for an unregistered id, which says nothing either way).
     */
    _undeclaredControllerSubstrate() {
        if (this._getActiveController) return null;
        const substrateId = this._resolveSubstrateId(this._currentRegion);
        const entry = substrateRegistry.get(substrateId);
        if (!entry || typeof entry.getPlaybackController === 'function') return null;
        return substrateId;
    }

    /**
     * Map a region name to its substrate id via the loaded rules.json's
     * preset_sidecars, under the LOADED player (a room's server-built rules
     * key them under the room slot, not '1'). Falls back to 'maze' for
     * non-procgen presets — preserves the bot's pre-mixed-substrate default.
     * null: in a world made of games' regions, a region outside them (the menu) is no game's.
     */
    _resolveSubstrateId(regionName) {
        const rulesJson = this._getRulesJson?.() ?? null;
        if (!rulesJson || !regionName) return 'maze';
        const playerId = String(this._getPlayerId?.() ?? '1');
        const rooms = rulesJson.preset_sidecars?.[playerId] ?? {};
        if (!rooms[regionName] && Object.keys(rooms).length > 0) return null;
        return rooms[regionName]?.substrate ?? 'maze';
    }

    _mount() {
        if (typeof document === 'undefined') return;
        const root = document.createElement('div');
        root.className = 'playback-bot';

        const heading = document.createElement('div');
        heading.className = 'playback-bot-heading';
        heading.textContent = 'Sphere log replay';
        root.appendChild(heading);

        this._controlBar = new PlaybackControlBar({
            label: 'Bot',
            initialRate: this._rate,
            actions: {
                instant: () => this.instant(),
                step:    () => this.step(),
                play:    (rateHz) => this.play(rateHz),
                stop:    () => this.stop(),
                setRate: (rateHz) => this.setRate(rateHz),
            },
        });
        const barEl = this._controlBar.getElement();
        if (barEl) {
            root.appendChild(barEl);
            // ⚖ The ☑ Instant box takes ⏭'s place in the button row (⏭ is hidden for the bot in playbackBot.css), and
            // the shared bar's Reset is taken out of it: the bot has no such button (⚖ 82082b34). The Step button is
            // relabelled here, bot-side: the shared bar sets a button's glyph and title once, at mount, and never
            // rewrites them.
            const buttonsRow = [...(barEl.children ?? [])].find((el) => el.className === 'playback-control-bar-buttons');
            const button = (name) => [...(buttonsRow?.children ?? [])]
                .find((el) => String(el.className).split(' ').includes(`playback-control-bar-button-${name}`));
            const resetButton = button('reset');
            if (resetButton) buttonsRow.removeChild(resetButton);
            (buttonsRow ?? barEl).appendChild(this._mountInstantToggle());
            const stepButton = button('step');
            if (stepButton) {
                stepButton.textContent = BOT_STEP_GLYPH;
                stepButton.title = BOT_STEP_TITLE;
            }
        }

        root.appendChild(this._mountTargetSource());
        // ⛓ DISCOVERY — one plain line, shown under the discovery source when a setting hides region contents.
        const hintEl = document.createElement('div');
        hintEl.className = 'playback-bot-discovery-hint';
        hintEl.textContent = '';
        root.appendChild(hintEl);
        this._discoveryHintEl = hintEl;
        root.appendChild(this._mountWalkOrder());
        root.appendChild(this._mountRouteEvents());
        root.appendChild(this._mountLogReasoning());
        root.appendChild(this._mountManaStrategy());

        // Phase 2 — current target line. Mirrors the bot's queue head
        // (or an active manual walkTo target) in plain text below the
        // status line, so the user can see at a glance what the bot
        // is heading toward.
        const targetEl = document.createElement('div');
        targetEl.className = 'playback-bot-target';
        root.appendChild(targetEl);
        this._targetEl = targetEl;

        // ⛓ WALK ORDER — the run's route metrics, on their own line (the transition log stays as it was).
        const statsEl = document.createElement('div');
        statsEl.className = 'playback-bot-route-stats';
        root.appendChild(statsEl);
        this._routeStatsEl = statsEl;

        // Phase 2 — manual walkTo input. Region picker + (x, y)
        // coords + Go button. Disabled while the sphere queue is
        // active (controlled in _render's enabled-toggle pass).
        root.appendChild(this._mountManualWalkTo());

        // Append-only log of bot state transitions. Single-line status
        // would lose context every time the bot decided something new
        // (route via X, walking to Y, finished, etc.). The log keeps
        // the full history so the user can scroll back. _statusEl is
        // kept around as the "header" line that summarizes the most
        // recent state at a glance; the log entries below are the
        // history.
        const statusEl = document.createElement('div');
        statusEl.className = 'playback-bot-status';
        root.appendChild(statusEl);
        this._statusEl = statusEl;

        // ⛓ SHOW THE HOLD — Stop, beside the status while the room is held for a solve (`_walkHold`).
        const holdStop = document.createElement('button');
        holdStop.type = 'button';
        holdStop.className = 'playback-bot-solve-stop';
        holdStop.textContent = 'Stop';
        holdStop.title = 'Stop the solve in progress: its worker is terminated and the walk fails, saying so (the Flash panel\'s Stop solve)';
        holdStop.hidden = true;
        if (holdStop.style) holdStop.style.cssText = 'margin:2px 0;padding:1px 10px;background:#e94560;color:#fff;border:none;border-radius:3px;cursor:pointer;';
        holdStop.addEventListener('click', () => this.stopHeldSolve());
        root.appendChild(holdStop);
        this._holdStopEl = holdStop;

        const logEl = document.createElement('div');
        logEl.className = 'playback-bot-log';
        root.appendChild(logEl);
        this._logEl = logEl;

        // Phase 2 — dispatcher event log. Append-only history of
        // user:locationCheck / user:exitClicked / user:regionMove
        // events the bot received.
        const dispLogHeading = document.createElement('div');
        dispLogHeading.className = 'playback-bot-section-heading';
        dispLogHeading.textContent = 'Dispatcher events';
        root.appendChild(dispLogHeading);
        const dispLogEl = document.createElement('div');
        dispLogEl.className = 'playback-bot-dispatcher-log';
        root.appendChild(dispLogEl);
        this._dispLogEl = dispLogEl;

        const hint = document.createElement('div');
        hint.className = 'playback-bot-hint';
        hint.textContent = 'Drives each region\'s own game (Maze Room, Text Adventure, Bounce, …), or the Loops queue in loop mode — open that panel in another column to watch the bot play.';
        root.appendChild(hint);

        this._element = root;
        this._render();
    }

    _mountTargetSource() {
        const wrap = document.createElement('label');
        wrap.className = 'playback-bot-target-source';
        const text = document.createElement('span');
        text.textContent = 'Check next: ';
        wrap.appendChild(text);
        const select = document.createElement('select');
        for (const value of Object.values(TARGET_SOURCES)) {
            const opt = document.createElement('option');
            opt.value = value;
            opt.textContent = TARGET_SOURCE_LABELS[value];
            select.appendChild(opt);
        }
        select.value = this._targetSource;
        for (const opt of select.children) {
            if (opt.value === TARGET_SOURCES.discovery) {
                opt.disabled = !this._discovery;
                this._discoveryOption = opt;
            }
        }
        select.addEventListener('change', () => this.setTargetSource(select.value));
        wrap.appendChild(select);
        this._targetSourceSelect = select;
        return wrap;
    }

    _mountWalkOrder() {
        const wrap = document.createElement('label');
        wrap.className = 'playback-bot-walk-order';
        wrap.title = 'Which location the bot goes for next: the sphere log\'s, or with Any reachable location the one it checks next. Loop mode keeps its own order.';
        const text = document.createElement('span');
        text.textContent = 'Walk order: ';
        wrap.appendChild(text);
        const select = document.createElement('select');
        for (const value of Object.values(WALK_ORDERS)) {
            const opt = document.createElement('option');
            opt.value = value;
            opt.textContent = WALK_ORDER_LABELS[value];
            select.appendChild(opt);
        }
        select.value = this._walkOrder;
        select.disabled = !this._usesWalkOrder(this._targetSource);
        select.addEventListener('change', () => this.setWalkOrder(select.value));
        wrap.appendChild(select);
        this._walkOrderSelect = select;
        return wrap;
    }

    _mountManaStrategy() {
        const wrap = document.createElement('label');
        wrap.className = 'playback-bot-mana-strategy';
        const text = document.createElement('span');
        text.textContent = 'Loop mode, when a task is not affordable: ';
        wrap.appendChild(text);
        const select = document.createElement('select');
        for (const value of Object.values(MANA_STRATEGIES)) {
            const opt = document.createElement('option');
            opt.value = value;
            opt.textContent = MANA_STRATEGY_LABELS[value];
            select.appendChild(opt);
        }
        select.value = this._manaStrategy;
        select.addEventListener('change', () => this.setManaStrategy(select.value));
        wrap.appendChild(select);
        this._manaStrategySelect = select;
        return wrap;
    }

    /** ⛓ ROUTE EVENTS — the opt-in checkbox (OFF by default). */
    _mountRouteEvents() {
        const wrap = document.createElement('label');
        wrap.className = 'playback-bot-route-events';
        wrap.title = 'Before a location, walk to the game-state events the solution path cleared earlier that its room reads.';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = this._routeEvents;
        cb.addEventListener('change', () => this.setRouteEvents(cb.checked));
        wrap.appendChild(cb);
        const text = document.createElement('span');
        text.textContent = ' Clear the route\'s events first';
        wrap.appendChild(text);
        this._routeEventsCheckbox = cb;
        return wrap;
    }

    /** ⛓ LOG REASONING — the opt-in checkbox (OFF by default). */
    _mountLogReasoning() {
        const wrap = document.createElement('label');
        wrap.className = 'playback-bot-log-reasoning';
        wrap.title = 'Loop mode, a substrate that plans its own loops (ActionNodes): log why each loop was chosen, and print it to the console.';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = this._logReasoning;
        cb.addEventListener('change', () => this.setLogReasoning(cb.checked));
        wrap.appendChild(cb);
        const text = document.createElement('span');
        text.textContent = ' Log the loop plan\'s reasoning';
        wrap.appendChild(text);
        this._logReasoningCheckbox = cb;
        return wrap;
    }

    _mountInstantToggle() {
        const wrap = document.createElement('label');
        wrap.className = 'playback-bot-instant-toggle';
        wrap.title = 'When on, every leg runs at once (Play and Step). Only this box turns it off.';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'playback-bot-instant-checkbox';
        cb.checked = this._instantMode === true;
        cb.addEventListener('change', () => this.setInstant(cb.checked));
        wrap.appendChild(cb);
        const text = document.createElement('span');
        text.textContent = 'Instant';
        wrap.appendChild(text);
        this._instantCheckbox = cb;
        return wrap;
    }

    _mountManualWalkTo() {
        const wrap = document.createElement('div');
        wrap.className = 'playback-bot-manual-walkto';

        const heading = document.createElement('div');
        heading.className = 'playback-bot-section-heading';
        heading.textContent = 'Manual walk-to';
        wrap.appendChild(heading);

        const row = document.createElement('div');
        row.className = 'playback-bot-manual-walkto-row';

        const regionSelect = document.createElement('select');
        regionSelect.className = 'playback-bot-manual-walkto-region';
        wrap.appendChild(regionSelect); // attach to wrap so we can repopulate
        // remove from wrap, then put in row — simpler:
        wrap.removeChild(regionSelect);
        row.appendChild(regionSelect);

        const xInput = document.createElement('input');
        xInput.type = 'number';
        xInput.className = 'playback-bot-manual-walkto-x';
        xInput.placeholder = 'x';
        xInput.min = '0';
        row.appendChild(xInput);

        const yInput = document.createElement('input');
        yInput.type = 'number';
        yInput.className = 'playback-bot-manual-walkto-y';
        yInput.placeholder = 'y';
        yInput.min = '0';
        row.appendChild(yInput);

        const goBtn = document.createElement('button');
        goBtn.type = 'button';
        goBtn.className = 'playback-bot-manual-walkto-go';
        goBtn.textContent = 'Go';
        row.appendChild(goBtn);

        wrap.appendChild(row);

        const errEl = document.createElement('div');
        errEl.className = 'playback-bot-manual-walkto-error';
        wrap.appendChild(errEl);

        goBtn.addEventListener('click', () => {
            const region = regionSelect.value;
            const x = Number.parseInt(xInput.value, 10);
            const y = Number.parseInt(yInput.value, 10);
            const r = this.walkToTile(region, x, y);
            errEl.textContent = r.ok ? '' : r.reason;
        });

        this._manualWalkToEl = wrap;
        this._manualWalkToRegionSelect = regionSelect;
        this._manualWalkToXInput = xInput;
        this._manualWalkToYInput = yInput;
        this._manualWalkToGoBtn = goBtn;
        this._manualWalkToErrEl = errEl;
        return wrap;
    }

    /** What may be named changed (a discovery event): only the pick list follows; the bot's status and plan do not move. */
    refreshRegionList() { this._populateManualWalkToRegions(); }

    _populateManualWalkToRegions() {
        if (!this._manualWalkToRegionSelect) return;
        const select = this._manualWalkToRegionSelect;
        const previous = select.value;
        const staticData = this._getStaticData?.();
        const regions = staticData?.regions;
        const names = [];
        if (regions && typeof regions.keys === 'function') {
            // A region the world keeps back (nameGate.js) is left out, as in the Region Graph's "Go to" list.
            for (const name of regions.keys()) if (toldPlaceName(name) === name) names.push(name);
        }
        names.sort((a, b) => a.localeCompare(b));
        // Only rebuild when the list of names changed — avoids
        // resetting the user's selection on every render. `select.options`
        // exists in real browsers; fall back to children for
        // headless test fakes that don't synthesise it.
        const optionList = select.options
            ? Array.from(select.options)
            : Array.from(select.children ?? []);
        const current = optionList.map((o) => o.value);
        const same = current.length === names.length && current.every((v, i) => v === names[i]);
        if (same) return;
        select.innerHTML = '';
        for (const name of names) {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = name;
            select.appendChild(opt);
        }
        select.value = names.includes(previous) ? previous : (names[0] ?? '');
    }

    _render() {
        if (!this._element) return;
        // Header (most recent status) line. While the bot is doing
        // something (idle is the default at mount time), show the
        // current status. Otherwise fall back to the static sphere-log
        // summary so a freshly-mounted bot still tells the user what
        // sphere log is available.
        if (this._statusEl) {
            const says = this.getStatusText();
            if (says !== null) {
                // ⛓ S2 — a live walk's note ("solving…") rides after the status.
                this._statusEl.textContent = says;
            } else if (this._usesReachable()) {
                this._statusEl.textContent = this._inLoopMode()
                    ? 'Any reachable location: Play plays loops to the nearest one, Step plays one loop.'
                    : 'Any reachable location: Play checks them at the Speed, or all at once with Instant; Step checks one now.';
            } else if (this._usesDiscovery()) {
                // ⛓ DISCOVERY — never reads the sphere log, not even for the idle line.
                this._statusEl.textContent = this._discoveryActive()
                    ? 'Discovery: Play checks what it has found, then takes exits it has not taken yet.'
                    : 'Discovery: turn Discovery mode on first — this source plays only what discovery mode reveals.';
            } else {
                const data = this._getSphereData?.() ?? [];
                const total = Array.isArray(data) ? data.length : 0;
                this._statusEl.textContent = total > 0
                    ? `Sphere log loaded: ${total} entries.`
                    : 'No sphere log loaded.';
            }
            this._statusEl.title = this._statusEl.textContent;   // the mini view cuts the line short
        }
        if (this._onStatusText && this._toldStatusText !== this.getStatusText()) {
            this._toldStatusText = this.getStatusText();
            this._onStatusText(this._toldStatusText);
        }
        if (this._holdStopEl) {
            const held = !!this._walkHold && !!this._walkNote && !!this._status && this._status !== 'idle';
            this._holdStopEl.hidden = !held;
        }
        if (this._discoveryOption) this._discoveryOption.disabled = !this._discovery || !this._discoveryActive();
        if (this._discoveryHintEl) {
            const hint = this._usesDiscovery() ? this._discoveryHint() : null;
            this._discoveryHintEl.textContent = hint ? `Discovery: ${hint}.` : '';
            if (this._discoveryHintEl.style) this._discoveryHintEl.style.display = hint ? '' : 'none';
        }

        // Phase 2 — current target line.
        if (this._targetEl) {
            const head = this._usesDiscovery() ? null : this.getCurrentHead();
            const goal = this._usesDiscovery() ? this._discoveryPlan : null;
            if (goal && goal.kind !== 'stop') {
                this._targetEl.textContent = goal.kind === 'location'
                    ? `Target: location "${toldPlaceName(goal.locationName)}" in ${toldPlaceName(goal.regionName)}`
                    : `Target: exit "${toldExitName(goal.regionName, goal.exitName)}" in ${toldPlaceName(goal.regionName)} → ${goal.toKnown ? goal.to : '???'}`;
            } else if (head) {
                this._targetEl.textContent = `Target: location "${toldPlaceName(head.locationName)}" in ${toldPlaceName(head.regionName)}`;
            } else if (this._lastPublishedTarget) {
                const { region, target } = this._shownTarget;
                this._targetEl.textContent = `Target: ${toldPlaceName(region)}:${target.kind}:${this._toldTarget(target, region)}`;
            } else {
                this._targetEl.textContent = 'Target: —';
            }
        }

        if (this._routeStatsEl && this._usesDiscovery()) {
            // ⛓ DISCOVERY — no walk order applies: the line counts the run's goals and taken exits instead.
            this._routeStatsEl.textContent = `Discovery: ${this._discoveryGoals.length} goal${this._discoveryGoals.length === 1 ? '' : 's'}, `
                + `${this._takenExits.size} exit${this._takenExits.size === 1 ? '' : 's'} taken`;
        } else if (this._routeStatsEl) {
            const st = this._routeStats;
            this._routeStatsEl.textContent = `Walk order: ${WALK_ORDER_LABELS[this._walkOrder]}`
                + (this._inLoopMode() ? ' (loop mode: sphere order)' : '')
                + ` — restarts ${st.restarts}, region transitions ${st.transitions}, legs ${st.legs}`;
        }

        // Phase 2 — manual walk-to: keep the region picker populated
        // from current static data, and disable the inputs when the
        // sphere queue is active.
        this._populateManualWalkToRegions();
        const manualDisabled = this._isActive;
        for (const el of [
            this._manualWalkToRegionSelect,
            this._manualWalkToXInput,
            this._manualWalkToYInput,
            this._manualWalkToGoBtn,
        ]) {
            if (el) el.disabled = manualDisabled;
        }
        if (this._manualWalkToErrEl && manualDisabled) {
            // Replace any prior error with the disabled-reason hint
            // so the user knows why the controls are inert.
            this._manualWalkToErrEl.textContent = this._usesDiscovery()
                ? '(disabled while the discovery walk is active)' : '(disabled while sphere queue is active)';
        } else if (this._manualWalkToErrEl && /^\(disabled while (sphere queue|the discovery walk) is active\)$/.test(this._manualWalkToErrEl.textContent)) {
            this._manualWalkToErrEl.textContent = '';
        }

        // Append-only history. Render the full log; the panel's
        // scroll container handles overflow. Each entry is a single
        // <div> so CSS can style them as a tight monospaced list.
        if (this._logEl) {
            // Reuse existing children when possible to avoid replacing
            // the whole DOM each render (which would scroll-jump). A
            // common case is "log grew by one entry"; we just append.
            const existing = this._logEl.children.length;
            if (existing > this._log.length) {
                // Log shrank (reset()) — clear and re-render.
                this._logEl.innerHTML = '';
                for (const text of this._log) {
                    const entry = document.createElement('div');
                    entry.className = 'playback-bot-log-entry';
                    entry.textContent = text;
                    this._logEl.appendChild(entry);
                }
            } else {
                for (let i = existing; i < this._log.length; i += 1) {
                    const entry = document.createElement('div');
                    entry.className = 'playback-bot-log-entry';
                    entry.textContent = this._log[i];
                    this._logEl.appendChild(entry);
                }
            }
            // Auto-scroll to bottom on append so the latest entry is
            // visible. scrollHeight is up-to-date once children are
            // attached synchronously.
            this._logEl.scrollTop = this._logEl.scrollHeight;
        }

        // Phase 2 — dispatcher event log (separate from the bot's
        // internal status log). Same append-only pattern.
        if (this._dispLogEl) {
            const existing = this._dispLogEl.children.length;
            const total = this._dispatcherLog.length;
            if (existing > total) {
                this._dispLogEl.innerHTML = '';
                for (const entry of this._dispatcherLog) {
                    this._dispLogEl.appendChild(this._renderDispatcherLogEntry(entry));
                }
            } else {
                for (let i = existing; i < total; i += 1) {
                    this._dispLogEl.appendChild(this._renderDispatcherLogEntry(this._dispatcherLog[i]));
                }
            }
            this._dispLogEl.scrollTop = this._dispLogEl.scrollHeight;
        }
    }

    _renderDispatcherLogEntry(entry) {
        const row = document.createElement('div');
        row.className = 'playback-bot-dispatcher-log-entry';
        const time = new Date(entry.timestamp).toLocaleTimeString();
        row.textContent = `[${time}] ${entry.eventName} "${entry.target}"`;
        return row;
    }
}

function loadManaStrategyFromLS() {
    try {
        const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(LS_MANA_STRATEGY_KEY);
        return Object.values(MANA_STRATEGIES).includes(v) ? v : DEFAULT_MANA_STRATEGY;
    } catch (_e) {
        return DEFAULT_MANA_STRATEGY;
    }
}

function saveManaStrategyToLS(strategy) {
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(LS_MANA_STRATEGY_KEY, strategy);
    } catch (_e) { /* storage unavailable */ }
}

function loadTargetSourceFromLS() {
    try {
        const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(LS_TARGET_SOURCE_KEY);
        return Object.values(TARGET_SOURCES).includes(v) ? v : TARGET_SOURCES.sphere;
    } catch (_e) {
        return TARGET_SOURCES.sphere;
    }
}

function saveTargetSourceToLS(source) {
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(LS_TARGET_SOURCE_KEY, source);
    } catch (_e) { /* storage unavailable */ }
}

function loadWalkOrderFromLS() {
    try {
        const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(LS_WALK_ORDER_KEY);
        return Object.values(WALK_ORDERS).includes(v) ? v : WALK_ORDERS.inOrder;
    } catch (_e) {
        return WALK_ORDERS.inOrder;
    }
}

function loadRouteEventsFromLS() {
    try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(LS_ROUTE_EVENTS_KEY) === 'true';
    } catch (_e) {
        return false;
    }
}

function loadFlagFromLS(key) {
    try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(key) === 'true';
    } catch (_e) {
        return false;
    }
}

function saveFlagToLS(key, on) {
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(key, on ? 'true' : 'false');
    } catch (_e) { /* storage unavailable */ }
}

function saveRouteEventsToLS(on) {
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(LS_ROUTE_EVENTS_KEY, on ? 'true' : 'false');
    } catch (_e) { /* storage unavailable */ }
}

function saveWalkOrderToLS(order) {
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(LS_WALK_ORDER_KEY, order);
    } catch (_e) { /* storage unavailable */ }
}

function loadMazeCollectFromLS() {
    if (typeof localStorage === 'undefined') return COLLECT_NEVER;
    try {
        return localStorage.getItem(LS_MAZE_COLLECT_KEY) === COLLECT_ALWAYS
            ? COLLECT_ALWAYS : COLLECT_NEVER;
    } catch (_e) {
        return COLLECT_NEVER;
    }
}

function saveMazeCollectToLS(policy) {
    if (typeof localStorage === 'undefined') return;
    try {
        localStorage.setItem(LS_MAZE_COLLECT_KEY, policy);
    } catch (_e) {
        // ignore (private browsing, quota, etc.)
    }
}
