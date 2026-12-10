/**
 * tutorials — the Tutorial panel: a list of tutorials, each a sequence of
 * steps the panel shows one at a time and can perform for you (with an
 * animated cursor and an outline on what to press). The tutorials are data
 * (content/); the user guides they replace are generated from the same data
 * (scripts/tutorials/generate-tutorial-docs.mjs).
 */
import { COMPONENT_TYPE, DEFAULTS, MODULE_ID, TutorialUI } from './tutorialUI.js';
import { hasTutorialRequest } from './tutorialUrl.js';
import { getPanelOpener } from '../../app/core/panelOpener.js';

const REOPEN_AFTER_MS = 5000;

/**
 * Open the Tutorial panel (S1 `ensurePanel`) and start tutorial `id` at step `index` (0-based), as a
 * `?tutorial=` link does. The welcome card's "Take a tutorial" calls it (S3). Resolves true when the
 * tutorial started; false for an unknown id or a panel that could not open.
 */
export async function startTutorial(id, index = 0) {
    try {
        await getPanelOpener()?.ensurePanel?.(COMPONENT_TYPE);
    } catch {
        return false;
    }
    const ui = TutorialUI.instance;
    if (!ui) return false;
    await ui.ready;
    return ui.startRequest({ id, index });
}

export const moduleInfo = {
    name: MODULE_ID,
    title: 'Tutorial',
    componentType: COMPONENT_TYPE,
    icon: '🎓',
    column: 1,
    category: 'Data and Configuration Panels',
    description: 'Step-by-step tutorials: each step shown in turn, and performed for you on request (Do it, or Play for all of them).',
    docs: 'docs/json/user/modules/tutorials.md',
    requires: [],
};

export function register(registrationApi) {
    if (typeof document !== 'undefined') {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'modules/tutorials/tutorials.css';
        document.head.appendChild(link);
    }

    registrationApi.registerPanelComponent(moduleInfo.componentType, TutorialUI);
    registrationApi.registerPublicFunction(MODULE_ID, 'startTutorial', startTutorial);

    registrationApi.registerSettingsSchema({
        autoAdvance: {
            type: 'boolean',
            default: DEFAULTS.autoAdvance,
            label: 'Auto-advance',
            description: 'Move to the next step on its own once the current one is done — whether you did it '
                + 'or the panel did. Play always advances.',
        },
        autoAdvanceDelayMs: {
            type: 'number',
            default: DEFAULTS.autoAdvanceDelayMs,
            label: 'Auto-advance delay (ms)',
            description: 'How long a finished step stays on screen before the next one, when auto-advancing or playing.',
        },
        animateCursor: {
            type: 'boolean',
            default: DEFAULTS.animateCursor,
            label: 'Animate the cursor',
            description: 'When the panel performs a step, show a pointer moving to each thing it presses first. '
                + 'Desktop layout only.',
        },
        cursorMoveMs: {
            type: 'number',
            default: DEFAULTS.cursorMoveMs,
            label: 'Cursor move time (ms)',
            description: 'How long the animated pointer takes to reach each target.',
        },
        showOutline: {
            type: 'boolean',
            default: DEFAULTS.showOutline,
            label: 'Outline the next control',
            description: "Draw an outline around the next thing to press for the current step (a tab, the tab "
                + "list's ▾ button, or a control). Desktop layout only.",
        },
    });

    registrationApi.registerEventBusSubscriberIntent('settings:changed');
    registrationApi.registerEventBusSubscriberIntent('stateManager:rulesLoaded');
    // The step context counts these (tutorialContext.js WATCHED_EVENTS).
    for (const name of ['apworldEditor:loadRules', 'sphereState:dataLoaded', 'loopState:actionCompleted']) {
        registrationApi.registerEventBusSubscriberIntent(name);
    }
    // ctx.loadPreset loads a world the way the Presets panel does; the bus drops
    // a publish from a module that did not declare it.
    registrationApi.registerEventBusPublisher('files:jsonLoaded');
    registrationApi.registerEventBusPublisher('ui:activatePanel');
    // The feature checks seedling-solve-progress-line and seedling-dash-window have the flash panel stage a solve
    // (flashPanel/seedlingSolveDemo.js SOLVE_DEMO_EVENT).
    registrationApi.registerEventBusPublisher('flashPanel:stageSolveDemo');
    // The feature check mystery-local-play asks the mystery page for its careful reader and hears its status
    // (the page's own two messages, relayed by the iframe adapter: mystery-clue-game ui/bridge.js).
    registrationApi.registerEventBusPublisher('mystery:autoSolve');
    registrationApi.registerEventBusSubscriberIntent('mystery:autoSolveStatus');
}

/**
 * `?tutorial=` with the panel CLOSED (its module disabled, e.g. its × was
 * pressed in an earlier visit): no instance takes the request, so reopen the
 * panel the way Quick Launch does — its constructor then starts the tutorial.
 */
export function initialize() {
    if (!hasTutorialRequest() || typeof window === 'undefined') return;
    setTimeout(() => {
        if (TutorialUI.instance || !hasTutorialRequest()) return;
        window.moduleManagerApi?.enableModule?.(MODULE_ID);
    }, REOPEN_AFTER_MS);
}
