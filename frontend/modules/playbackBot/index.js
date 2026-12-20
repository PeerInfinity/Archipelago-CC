/**
 * Playback Bot — sphere-log-driven walker that drives the maze panel
 * through a recorded playthrough. Was originally a widget hosted by
 * the Presets panel; Phase 1 of the playback-bot refactor moves it
 * into its own module + panel so its dispatcher receivers can live
 * here (instead of in `presets/index.js`) and so the upcoming click-
 * intercept seam is properly module-scoped.
 *
 * The module:
 *   - registers the `playbackBotPanel` component class
 *   - registers `playback:command` as an eventBus publisher
 *   - subscribes to user/system:locationCheck and user:regionMove on
 *     the dispatcher, propagating each forward and forwarding to the
 *     active panel's bot
 *   - tracks the currently-mounted panel via setActivePanel/
 *     getActivePanel so dispatcher receivers can reach the bot
 *     without a circular import
 *
 * See docs/json/developer/procgen/playback-and-debugging.md.
 */

import { PlaybackBotPanel } from './playbackBotPanel.js';
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';
import { PLAYBACK_CHECK_INTERCEPTED_EVENT, PLAYBACK_WALK_FAILED_EVENT, PLAYBACK_WALK_NOTE_EVENT } from '../procgenCore/playbackEvents.js';
import { LOOP_RUN_FAILED_EVENT } from './loopModeRunner.js';
import { PLAN_UPDATED_EVENT } from './botPlan.js';

export const moduleInfo = {
    name: 'playbackBot',
    title: 'Playback Bot',
    componentType: 'playbackBotPanel',
    docs: 'docs/json/user/modules/playbackBot.md',
    icon: '🤖',
    column: 2,
    category: 'Procgen Infrastructure Panels',
    description: 'Replays a sphere log\'s playthrough by driving the current region\'s game, with play, step, speed and walk-to; or checks any reachable location on a timer.',
    requires: [],
    storage: [
        { key: 'playbackBot_intercept', kind: STORAGE_KINDS.state, label: 'Playback Bot: intercept toggle' },
        { key: 'playbackBot_mazeCollect', kind: STORAGE_KINDS.state, label: 'Playback Bot: maze collect policy' },
        { key: 'playbackBot_manaStrategy', kind: STORAGE_KINDS.state, label: 'Playback Bot: loop-mode mana strategy' },
        { key: 'playbackBot_targetSource', kind: STORAGE_KINDS.state, label: 'Playback Bot: check next (sphere log / any reachable)' },
        { key: 'playbackBot_walkOrder', kind: STORAGE_KINDS.state, label: 'Playback Bot: walk order (sphere log, and any reachable location\'s single checks)' },
        { key: 'playbackBot_routeEvents', kind: STORAGE_KINDS.state, label: 'Playback Bot: clear the route\'s events first (off by default)' },
        { key: 'playbackBot_logReasoning', kind: STORAGE_KINDS.state, label: 'Playback Bot: log a substrate loop plan\'s reasoning (off by default)' },
    ],
};

// Active-panel singleton. Set by the panel constructor on mount,
// cleared on destroy. Dispatcher receivers reach the bot through
// `getActivePanel()?.getBot()`. Mirrors the pattern used elsewhere
// (mazeRoom.setPanelInstance, procgenPipeline.setPanelInstance) so
// each module's receivers don't need to know about each other.
let _activePanel = null;
export function setActivePanel(panel) { _activePanel = panel; }
export function getActivePanel() { return _activePanel; }

let _moduleEventBus = null;
let _moduleDispatcher = null;

export function getModuleEventBus() { return _moduleEventBus; }

export function register(registrationApi) {
    // CSS link — same idiom mazeRoom and procgenPipeline use to load
    // their own stylesheet on register without a build step.
    if (typeof document !== 'undefined') {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'modules/playbackBot/playbackBot.css';
        document.head.appendChild(link);
    }

    registrationApi.registerPanelComponent('playbackBotPanel', PlaybackBotPanel);

    // The bot publishes `playback:command` events that the maze
    // panel's visualizer subscribes to (single-trigger remote-control
    // wiring from Phase 5 of the debugging-tools plan).
    registrationApi.registerEventBusPublisher('playback:command');
    // AN-MYST-3: a loop run that ended as failed, by name (loopModeRunner.js LOOP_RUN_FAILED_EVENT).
    registrationApi.registerEventBusPublisher(LOOP_RUN_FAILED_EVENT);
    registrationApi.registerEventBusPublisher(PLAYBACK_CHECK_INTERCEPTED_EVENT);
    // ⛓ BOT PLAN (slice bot-plan-path): the plan the bot holds for its current goal, on every change (botPlan.js);
    // the Region Graph draws it. `getPlan` lets a panel mounted later read the current one.
    registrationApi.registerEventBusPublisher(PLAN_UPDATED_EVENT);
    registrationApi.registerPublicFunction?.('playbackBot', 'getPlan', () => getActivePanel()?.getBot?.()?.getPlan?.() ?? null);
    // Seedling JS J2: a controller's late refusal (see onWalkFailed).
    registrationApi.registerEventBusSubscriberIntent?.(PLAYBACK_WALK_FAILED_EVENT);
    // ⛓ solver-walk S2: a live walk's note ("solving…") — see onWalkNote.
    registrationApi.registerEventBusSubscriberIntent?.(PLAYBACK_WALK_NOTE_EVENT);
    // ⛓ ROPE GOAL: a goal-first BREAK step's event is collected by the game's flag (a local check, no
    // user:locationCheck) — the snapshot that holds it is the bot's signal (see onSnapshotUpdated).
    registrationApi.registerEventBusSubscriberIntent?.('stateManager:snapshotUpdated');
    // ⛓ CONNECTED CHECKS: the connected logic gate's refusal (see onLocationCheckRefused).
    registrationApi.registerEventBusSubscriberIntent?.('client:locationCheckRefused');
    // ⛓ CONNECTED EVENT CHECKS: a connected ID-less check is judged by the state manager (see onCheckRejected).
    registrationApi.registerEventBusSubscriberIntent?.('stateManager:locationCheckRejected');

    // Dispatcher receivers — formerly in presets/index.js. Each one
    // propagates first (so stateManager + downstream handlers see the
    // event before the bot's onLocationCheck / onRegionMove logic runs;
    // the bot's PathFinder.findPathWithExits depends on stateManager's
    // post-event snapshot to evaluate exit access rules correctly).
    //
    // Phase 0 of the refactor split user:locationCheck into user: +
    // system: so the Phase 2 intercept can swallow user clicks
    // without looping on the bot's own pickup events. Both flavors
    // run through the same handler here; propagation forwards the
    // same event name received.
    //
    // Phase 2 intercept logic: when the bot's intercept toggle is on,
    // user:locationCheck and user:exitClicked are SWALLOWED (no
    // propagation) and translated into a walkTo for the bot. system:
    // events ALWAYS propagate — they're not user clicks, and the bot
    // already drives its progress through them.
    registrationApi.registerDispatcherReceiver(
        'playbackBot',
        'user:locationCheck',
        (data) => {
            const bot = getActivePanel()?.getBot();
            // A click, then: not the bot's own check, and not one a finished Action Nodes visit made (`fromVisit`).
            if (bot?.isInterceptEnabled?.() && !data?.fromBot && !data?.fromVisit) {
                bot.logDispatcherEvent?.('user:locationCheck', data, 'intercepted');
                // Before the walk: what the sender sends again for the bot's own request must go out.
                _moduleEventBus?.publish?.(PLAYBACK_CHECK_INTERCEPTED_EVENT, { locationName: data?.locationName });
                bot.walkToLocation?.(data?.locationName);
                return; // swallow — do NOT propagate
            }
            try {
                _moduleDispatcher?.publishToNextModule?.(
                    'playbackBot', 'user:locationCheck', data, { direction: 'up' });
            } catch (e) {
                log('warn', 'playbackBot: user:locationCheck propagation threw', e);
            }
            try {
                bot?.logDispatcherEvent?.('user:locationCheck', data, 'propagated');
                bot?.onLocationCheck?.(data);
            } catch (e) {
                log('warn', 'playbackBot: bot.onLocationCheck threw', e);
            }
        },
        { direction: 'up', condition: 'unconditional', timing: 'immediate' },
    );

    registrationApi.registerDispatcherReceiver(
        'playbackBot',
        'system:locationCheck',
        (data) => {
            // system: never intercepts — it represents the bot's own
            // pickups (visualizer reclassified them in Phase 0).
            try {
                _moduleDispatcher?.publishToNextModule?.(
                    'playbackBot', 'system:locationCheck', data, { direction: 'up' });
            } catch (e) {
                log('warn', 'playbackBot: system:locationCheck propagation threw', e);
            }
            try {
                const bot = getActivePanel()?.getBot();
                bot?.logDispatcherEvent?.('system:locationCheck', data, 'propagated');
                bot?.onLocationCheck?.(data);
            } catch (e) {
                log('warn', 'playbackBot: bot.onLocationCheck threw', e);
            }
        },
        { direction: 'up', condition: 'unconditional', timing: 'immediate' },
    );

    registrationApi.registerDispatcherReceiver(
        'playbackBot',
        'user:exitClicked',
        (data) => {
            const bot = getActivePanel()?.getBot();
            if (bot?.isInterceptEnabled?.() && !data?.fromBot) {
                bot.logDispatcherEvent?.('user:exitClicked', data, 'intercepted');
                bot.walkToExit?.(data?.exitName);
                return; // swallow — do NOT propagate
            }
            try {
                _moduleDispatcher?.publishToNextModule?.(
                    'playbackBot', 'user:exitClicked', data, { direction: 'up' });
            } catch (e) {
                log('warn', 'playbackBot: user:exitClicked propagation threw', e);
            }
            // No bot handler for exit clicks (the bot's queue is
            // location-driven, not exit-driven); just log + propagate.
            bot?.logDispatcherEvent?.('user:exitClicked', data, 'propagated');
        },
        { direction: 'up', condition: 'unconditional', timing: 'immediate' },
    );

    registrationApi.registerDispatcherReceiver(
        'playbackBot',
        'user:regionMove',
        (data) => {
            try {
                _moduleDispatcher?.publishToNextModule?.(
                    'playbackBot', 'user:regionMove', data, { direction: 'up' });
            } catch (e) {
                log('warn', 'playbackBot: regionMove propagation threw', e);
            }
            try {
                const bot = getActivePanel()?.getBot();
                bot?.logDispatcherEvent?.('user:regionMove', data, 'propagated');
                bot?.onRegionMove?.(data);
            } catch (e) {
                log('warn', 'playbackBot: bot.onRegionMove threw', e);
            }
        },
        { direction: 'up', condition: 'unconditional', timing: 'immediate' },
    );
}

export async function initialize(moduleId, priorityIndex, initializationApi) {
    _moduleEventBus = initializationApi.getEventBus();
    _moduleDispatcher = initializationApi.getDispatcher();

    PlaybackBotPanel.setModuleApis({
        eventBus: _moduleEventBus,
        dispatcher: _moduleDispatcher,
    });

    // X1: consumable / mana tiles fire neither user:locationCheck nor
    // user:regionMove, so a bot on a collect detour has no other signal
    // that the tile was reached. Only meaningful under the opt-in
    // 'always' policy; the handler no-ops otherwise.
    const onConsumable = () => {
        try {
            getActivePanel()?.getBot()?.onConsumableCollected?.();
        } catch (e) {
            log('warn', 'playbackBot: bot.onConsumableCollected threw', e);
        }
    };
    _moduleEventBus?.subscribe?.('maze:consumableCollected', onConsumable, 'playbackBot');

    // Seedling JS J2: a controller's LATE refusal (accepted, then found
    // unwalkable) — see PlaybackBotUI.onWalkFailed.
    const onWalkFailed = (data) => {
        try {
            getActivePanel()?.getBot()?.onWalkFailed?.(data);
        } catch (e) {
            log('warn', 'playbackBot: bot.onWalkFailed threw', e);
        }
    };
    _moduleEventBus?.subscribe?.(PLAYBACK_WALK_FAILED_EVENT, onWalkFailed, 'playbackBot');

    // ⛓ solver-walk S2: the live walk's note ("solving…", a decline, a retry).
    const onWalkNote = (data) => {
        try {
            getActivePanel()?.getBot()?.onWalkNote?.(data);
        } catch (e) {
            log('warn', 'playbackBot: bot.onWalkNote threw', e);
        }
    };
    _moduleEventBus?.subscribe?.(PLAYBACK_WALK_NOTE_EVENT, onWalkNote, 'playbackBot');

    // ⛓ ROPE GOAL: an obstacle EVENT is collected as a LOCAL check (`seedlingRegionGlue._eventCollect` →
    // `collectEvent`, deliberately never user:locationCheck: the game already broke it, so the check is forced),
    // so a bot that walked to break it first has no other signal that the gated walk now exists.
    const onSnapshot = () => {
        try {
            getActivePanel()?.getBot()?.onSnapshotUpdated?.();
        } catch (e) {
            log('warn', 'playbackBot: bot.onSnapshotUpdated threw', e);
        }
    };
    _moduleEventBus?.subscribe?.('stateManager:snapshotUpdated', onSnapshot, 'playbackBot');

    // ⛓ CONNECTED CHECKS (sdc-bot-connected-check) — the connected logic gate's refusal: an awaited check never lands.
    const onCheckRefused = (data) => {
        try {
            getActivePanel()?.getBot()?.onLocationCheckRefused?.(data);
        } catch (e) {
            log('warn', 'playbackBot: bot.onLocationCheckRefused threw', e);
        }
    };
    _moduleEventBus?.subscribe?.('client:locationCheckRefused', onCheckRefused, 'playbackBot');
    // ⛓ CONNECTED EVENT CHECKS (sdc-connected-events) — connected, a check with no server ID (an event) is applied
    // locally, and the STATE MANAGER refuses it when logic says no: it never lands, so an awaited one must park
    // like the client's refusal. Offline this changes nothing (the flush already answers "blocked"); a check the
    // bot never sent is ignored by onLocationCheckRefused. 'already_checked' is not a refusal.
    const onCheckRejected = (data) => {
        if (data?.reason !== 'not_accessible' && data?.reason !== 'location_not_found') return;
        onCheckRefused(data);
    };
    _moduleEventBus?.subscribe?.('stateManager:locationCheckRejected', onCheckRejected, 'playbackBot');

    return () => {
        _moduleEventBus?.unsubscribe?.('maze:consumableCollected', onConsumable, 'playbackBot');
        _moduleEventBus?.unsubscribe?.(PLAYBACK_WALK_FAILED_EVENT, onWalkFailed, 'playbackBot');
        _moduleEventBus?.unsubscribe?.(PLAYBACK_WALK_NOTE_EVENT, onWalkNote, 'playbackBot');
        _moduleEventBus?.unsubscribe?.('stateManager:snapshotUpdated', onSnapshot, 'playbackBot');
        _moduleEventBus?.unsubscribe?.('client:locationCheckRefused', onCheckRefused, 'playbackBot');
        _moduleEventBus?.unsubscribe?.('stateManager:locationCheckRejected', onCheckRejected, 'playbackBot');
        _moduleEventBus = null;
        _moduleDispatcher = null;
    };
}

function log(level, message, ...rest) {
    if (typeof window !== 'undefined' && window.logger) {
        window.logger[level]('playbackBot', message, ...rest);
    } else {
        const fn = console[level === 'info' ? 'log' : level] || console.log;
        fn(`[playbackBot] ${message}`, ...rest);
    }
}
