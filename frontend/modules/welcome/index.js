/**
 * welcome — the welcome card shown over the first screen (S3 frontend first load, design check
 * §3 variant A1).
 *
 * ⚖ Robert 2026-12-08 (liaison-12 uuid d25ebfe1): "Overlay, Adventure behind". The card is an
 * overlay, not a panel and not a mode. Adventure keeps loading behind it exactly as before: this
 * module touches no loader, boot event or default rules. It decides once, after
 * `app:activeModeDetermined` (the boot is over and the mode and data sources are known), whether to
 * show the card (showCondition.js). It can be reopened at any time through the public `show`: the
 * Quick Launch "Welcome" button and Options' "Show welcome now" call it.
 */
import settingsManager from '../../app/core/settingsManager.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { getPanelOpener } from '../../app/core/panelOpener.js';
import { SHOW_WELCOME_DEFAULT, SHOW_WELCOME_SETTING, welcomeDecision } from './showCondition.js';
import { CHOICES, DEFAULT_CHOICE, createWelcomeActions } from './welcomeActions.js';
import { createWelcomeOverlay } from './welcomeOverlay.js';

export const MODULE_ID = 'welcome';
export const BOOT_EVENT = 'app:activeModeDetermined';

export const moduleInfo = {
    name: MODULE_ID,
    title: 'Welcome',
    description: 'The welcome card over the first screen: six ways to start, and "Don\'t show this again" '
        + '(generalSettings.showWelcome). Reopen it from Quick Launch or Options.',
    requires: [],
};

function log(level, ...args) {
    const logger = typeof window !== 'undefined' ? window.logger : null;
    if (logger?.[level]) logger[level](MODULE_ID, ...args);
}

let overlay = null;
let lastDecision = null;
let lastResult = null;

const actions = createWelcomeActions({
    getOpener: getPanelOpener,
    getPublicFunction: (moduleId, name) => {
        try { return centralRegistry.getPublicFunction(moduleId, name) ?? null; } catch { return null; }
    },
    doc: typeof document !== 'undefined' ? document : undefined,
    log,
});

async function readSetting() {
    try {
        return await settingsManager.getSetting(SHOW_WELCOME_SETTING, SHOW_WELCOME_DEFAULT);
    } catch {
        return SHOW_WELCOME_DEFAULT;
    }
}

/** The inputs showCondition.js reads, from the live page. */
export async function currentInputs() {
    return {
        search: typeof location !== 'undefined' ? location.search : '',
        activeMode: typeof window !== 'undefined' ? window.G_currentActiveMode : undefined,
        rulesSource: (typeof window !== 'undefined' ? window.G_combinedModeData?.dataSources?.rulesConfig?.source : null) ?? null,
        showWelcome: await readSetting(),
        framed: typeof window !== 'undefined' && window.top !== window,
        webdriver: typeof navigator !== 'undefined' && navigator.webdriver === true,
    };
}

async function closed(choiceId, dontShowAgain) {
    overlay = null;
    if (dontShowAgain) {
        try {
            await settingsManager.updateSetting(SHOW_WELCOME_SETTING, false);
        } catch (e) {
            log('warn', 'could not save "Don\'t show this again":', e);
        }
    }
    const done = await (actions[choiceId]?.() ?? Promise.resolve(false));
    return { choice: choiceId, dontShowAgain, done };
}

/** Put the card up (a no-op when it already is). Returns true when it is up. */
export function show() {
    if (typeof document === 'undefined' || !document.body) return false;
    if (overlay?.isOpen()) return true;
    let resolveResult;
    lastResult = new Promise((r) => { resolveResult = r; });
    overlay = createWelcomeOverlay({
        doc: document,
        choices: CHOICES,
        defaultChoice: DEFAULT_CHOICE,
        onClose: (choiceId, dontShowAgain) => { closed(choiceId, dontShowAgain).then(resolveResult); },
    });
    return true;
}

/** Whether the card is up. */
export function isShowing() {
    return Boolean(overlay?.isOpen());
}

/** The boot's decision ({ shown, reason, param? }), or null before the boot made it. */
export function getDecision() {
    return lastDecision;
}

/** A promise of the last close's { choice, dontShowAgain, done } (null before the card was ever shown). */
export function getLastResult() {
    return lastResult;
}

async function decideAtBoot() {
    lastDecision = welcomeDecision(await currentInputs());
    log('info', `welcome card: ${lastDecision.reason}${lastDecision.param ? ` (?${lastDecision.param})` : ''}`);
    if (lastDecision.shown) show();
}

export function register(registrationApi) {
    if (typeof document !== 'undefined') {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'modules/welcome/welcome.css';
        document.head.appendChild(link);
    }
    registrationApi.registerEventBusSubscriberIntent(BOOT_EVENT);
    registrationApi.registerPublicFunction(MODULE_ID, 'show', show);
    registrationApi.registerPublicFunction(MODULE_ID, 'isShowing', isShowing);
    registrationApi.registerPublicFunction(MODULE_ID, 'getDecision', getDecision);
    registrationApi.registerPublicFunction(MODULE_ID, 'getLastResult', getLastResult);
}

export async function initialize(moduleId, priorityIndex, initializationApi) {
    const bus = initializationApi.getEventBus();
    let decided = false;
    bus.subscribe(BOOT_EVENT, () => {
        if (decided) return;
        decided = true;
        decideAtBoot().catch((e) => log('warn', 'welcome decision failed:', e));
    }, MODULE_ID);
}
