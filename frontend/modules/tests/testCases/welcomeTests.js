/**
 * S3 welcome card (frontend first load, design check §3 A1): in-app rows.
 *
 * ⚖ the maintainer 2026-12-08 (liaison-12 uuid d25ebfe1): "Overlay, Adventure behind". The card never shows
 * for test modes, so these rows call the welcome module's public `show` themselves (as Quick Launch's
 * Welcome button does). Each row SETS its own state and puts it back: it closes any card it opened,
 * re-fronts every stack's tab, closes any tab a button opened that was not there before, leaves a
 * started tutorial, and restores the setting.
 *
 * An in-app row cannot reload its own page, so "Don't show this again persists" is pinned as the
 * write into this mode's localStorage blob plus the show condition reading that value back (js-38's
 * handshake OK). Runs in the `fast` batch of test-substrates: its category, below, is one no other
 * batch claims.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { REASONS, SHOW_WELCOME_SETTING, welcomeDecision } from '../../welcome/showCondition.js';
import { ROOT_CLASS, DONT_SHOW_CLASS } from '../../welcome/welcomeOverlay.js';
import { CHOICES, DEFAULT_CHOICE } from '../../welcome/welcomeActions.js';
import { WELCOME_BUTTON_CLASS } from '../../quickLaunch/quickLaunchUI.js';
import { TutorialUI } from '../../tutorials/tutorialUI.js';

const CATEGORY = 'Welcome';
const ACTION_TIMEOUT_MS = 10000;
const POLL_MS = 50;
const MODE_BLOB_PREFIX = 'archipelagoToolSuite_modeData_';

const welcomeFn = (name) => centralRegistry.getPublicFunction('welcome', name);
const backdrop = () => document.querySelector(`.${ROOT_CLASS}`);
const button = (id) => backdrop()?.querySelector(`[data-welcome-action="${id}"]`) ?? null;
const tabItem = (componentType) => (window.goldenLayoutInstance?.getAllContentItems?.() ?? [])
    .find((it) => it.isComponent && (it.container?.componentType ?? it.componentType) === componentType) ?? null;
const isFront = (item) => Boolean(item && item.parent?.getActiveComponentItem?.() === item);

/** Each stack's front component item, to put back after a row. */
function frontItems() {
    const out = [];
    for (const it of window.goldenLayoutInstance?.getAllContentItems?.() ?? []) {
        if (it.isStack) {
            const front = it.getActiveComponentItem?.();
            if (front) out.push([it, front]);
        }
    }
    return out;
}

function refront(saved) {
    for (const [stack, item] of saved) {
        try {
            if (stack.contentItems?.includes(item)) stack.setActiveComponentItem(item, false);
        } catch { /* the stack went away */ }
    }
}

function keydown(target, key, shiftKey = false) {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
}

/** Put the card up through the public `show` and wait for it. */
async function showCard(tc) {
    const shown = welcomeFn('show')?.();
    tc.reportCondition('welcome.show() reports the card up', shown === true);
    return tc.pollForCondition(() => backdrop() !== null, 'the welcome card to be on the page', ACTION_TIMEOUT_MS, POLL_MS);
}

/** The last close's { choice, dontShowAgain, done }. */
async function lastResult() {
    const p = welcomeFn('getLastResult')?.();
    return p ? await p : null;
}

/** Leave no card up (a failed row may have left one). */
function closeAnyCard() {
    const root = backdrop();
    if (root) keydown(root, 'Escape');
}

/** ?welcome=1 shows the card; the boot did not; the card's shape, focus, Tab trap and Esc. */
async function showsOnRequest(tc) {
    const fronts = frontItems();
    try {
        const boot = welcomeFn('getDecision')?.();
        tc.reportCondition(`the boot did not show the card in a test mode (reason: ${boot?.reason})`,
            boot?.shown === false && [REASONS.MODE, REASONS.AUTOMATION, REASONS.PARAM].includes(boot.reason));
        tc.reportCondition('no card is on the page at the start', backdrop() === null);
        const forced = welcomeDecision({ search: '?welcome=1', activeMode: window.G_currentActiveMode, webdriver: navigator.webdriver === true });
        tc.reportCondition('?welcome=1 forces the card even here', forced.shown === true && forced.reason === REASONS.FORCED);

        if (!(await showCard(tc))) return tc.getOverallResult();
        const root = backdrop();
        const dialog = root.querySelector('[role="dialog"]');
        tc.reportCondition('the card is a modal dialog with a title',
            dialog?.getAttribute('aria-modal') === 'true' && Boolean(document.getElementById(dialog?.getAttribute('aria-labelledby'))));
        const ids = [...root.querySelectorAll('[data-welcome-action]')].map((b) => b.dataset.welcomeAction);
        tc.reportCondition(`six buttons in order (${ids.join(', ')})`, JSON.stringify(ids) === JSON.stringify(CHOICES.map((c) => c.id)));
        tc.reportCondition('"Don\'t show this again" is a checkbox, unticked', root.querySelector(`.${DONT_SHOW_CLASS} input[type="checkbox"]`)?.checked === false);
        tc.reportCondition('focus starts on Explore with Adventure', document.activeElement === button(DEFAULT_CHOICE));
        tc.reportCondition('a second show() keeps one card', welcomeFn('show')() === true && document.querySelectorAll(`.${ROOT_CLASS}`).length === 1);

        const focusables = [...dialog.querySelectorAll('button, input')];
        focusables[focusables.length - 1].focus();
        keydown(document.activeElement, 'Tab');
        tc.reportCondition('Tab from the last control wraps to the first', document.activeElement === focusables[0]);
        keydown(document.activeElement, 'Tab', true);
        tc.reportCondition('Shift-Tab from the first control wraps to the last', document.activeElement === focusables[focusables.length - 1]);

        keydown(document.activeElement, 'Escape');
        tc.reportCondition('Esc closes the card', backdrop() === null && welcomeFn('isShowing')() === false);
        const result = await lastResult();
        tc.reportCondition('Esc means Explore with Adventure, and Regions opened',
            result?.choice === DEFAULT_CHOICE && result?.done === true && result?.dontShowAgain === false);
        tc.reportCondition('Regions is in front of its stack', isFront(tabItem('regionsPanel')));

        // ⚖ the maintainer bac6b7b0: a click on the dimmed backdrop closes the card as Explore does.
        if (!(await showCard(tc))) return tc.getOverallResult();
        backdrop().querySelector('[role="dialog"]').click();
        tc.reportCondition('a click inside the card leaves it up', backdrop() !== null);
        backdrop().click();
        tc.reportCondition('a click on the backdrop closes the card', backdrop() === null);
        const viaBackdrop = await lastResult();
        tc.reportCondition('the backdrop close means Explore with Adventure',
            viaBackdrop?.choice === DEFAULT_CHOICE && viaBackdrop?.done === true);
    } finally {
        closeAnyCard();
        refront(fronts);
    }
    return tc.getOverallResult();
}

/** Each of the five other buttons does its thing. */
async function buttonsOpenTheirPanels(tc) {
    const fronts = frontItems();
    const sectionsBefore = TutorialUI.instance ? new Set(TutorialUI.instance.openSections) : null;
    const hadTab = Object.fromEntries(['presetsPanel', 'clientPanel', 'procgenPipelinePanel', 'tutorialPanel']
        .map((t) => [t, tabItem(t) !== null]));
    // The rules-file button clicks the Presets panel's file input: record the click, open no picker.
    const fileClicks = [];
    const onClick = (e) => {
        if (e.target?.id === 'json-file-input') { fileClicks.push(e.target); e.preventDefault(); }
    };
    document.addEventListener('click', onClick, true);
    const press = async (id) => {
        if (!(await showCard(tc))) return null;
        button(id).click();
        return lastResult();
    };
    try {
        let r = await press('preset');
        tc.reportCondition('Load a preset: Presets is open and in front', r?.done === true && isFront(tabItem('presetsPanel')));

        r = await press('connect');
        tc.reportCondition('Connect to a server: the Console is open and its server address has focus',
            r?.done === true && tabItem('clientPanel') !== null && document.activeElement?.id === 'server-address');

        r = await press('procgen');
        tc.reportCondition('Generate a world: the Procgen Pipeline is open and in front', r?.done === true && isFront(tabItem('procgenPipelinePanel')));

        r = await press('tutorial');
        const card = document.querySelector('.tutorial-panel [data-tutorial-id="guided-tour"]');
        const sections = [];
        for (let d = card?.closest('details'); d; d = d.parentElement?.closest('details')) sections.push(d);
        tc.reportCondition('Take a tutorial: the Tutorial panel shows its list, no tour running',
            r?.done === true && tabItem('tutorialPanel') !== null && TutorialUI.instance?.tutorial === null && card !== null);
        // The <details> `toggle` event (the panel's listener that remembers an open section) is async.
        const remembered = await tc.pollForCondition(
            () => sections.length > 0 && sections.every((d) => TutorialUI.instance?.openSections?.has(d.dataset.section)),
            'the Tutorial panel to remember the guided tour\'s section open', ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`Take a tutorial: the guided tour's section is open (${sections.map((d) => d.dataset.section).join(' > ')})`,
            sections.length > 0 && sections.every((d) => d.open) && remembered);

        r = await press('rulesFile');
        tc.reportCondition('Load a rules file: the Presets panel\'s own file input was clicked',
            r?.done === true && fileClicks.length === 1 && isFront(tabItem('presetsPanel')));
    } finally {
        document.removeEventListener('click', onClick, true);
        closeAnyCard();
        // Leave the guided tour (it split the layout) and close any tab a button opened.
        // Put the Tutorial list's open sections back as they were (a panel the row opened is closed below).
        if (sectionsBefore && TutorialUI.instance) {
            TutorialUI.instance.openSections = sectionsBefore;
            if (!TutorialUI.instance.tutorial) TutorialUI.instance.render();
        }
        for (const [type, had] of Object.entries(hadTab)) {
            if (!had && tabItem(type)) await window.panelManager.destroyPanelByComponentType(type);
        }
        refront(fronts);
    }
    return tc.getOverallResult();
}

/** "Don't show this again" writes the setting into this mode's blob; the condition reads it back; Quick Launch brings the card back. */
async function dontShowAgainPersists(tc) {
    const fronts = frontItems();
    const wasStored = await settingsManager.hasStoredSetting(SHOW_WELCOME_SETTING);
    const before = await settingsManager.getSetting(SHOW_WELCOME_SETTING, true);
    const hadQuickLaunch = tabItem('quickLaunchPanel') !== null;
    try {
        if (before !== true) await settingsManager.updateSetting(SHOW_WELCOME_SETTING, true); // SET the start state
        if (!(await showCard(tc))) return tc.getOverallResult();
        backdrop().querySelector(`.${DONT_SHOW_CLASS} input`).click();
        backdrop().click(); // ⚖ bac6b7b0: the box is read at a backdrop close too
        const r = await lastResult();
        tc.reportCondition('closing by the backdrop with the box ticked reports dontShowAgain', r?.dontShowAgain === true);
        tc.reportCondition('the setting reads false', (await settingsManager.getSetting(SHOW_WELCOME_SETTING, true)) === false);

        settingsManager.flushPendingSave();
        const key = `${MODE_BLOB_PREFIX}${settingsManager.getCurrentMode()}`;
        let stored;
        try { stored = JSON.parse(localStorage.getItem(key) ?? 'null')?.userSettings?.generalSettings?.showWelcome; } catch { stored = 'unparseable'; }
        tc.reportCondition(`${key} holds generalSettings.showWelcome = false (what a reload reads)`, stored === false);
        const reread = welcomeDecision({ search: '', activeMode: 'default', rulesSource: 'file', showWelcome: stored });
        tc.reportCondition('with that stored value a plain first screen shows no card', reread.shown === false && reread.reason === REASONS.SETTING_OFF);

        await window.panelManager.ensurePanel('quickLaunchPanel', { focus: true });
        const qlButton = await tc.pollForCondition(
            () => document.querySelector(`.quick-launch-panel .${WELCOME_BUTTON_CLASS}`)?.offsetHeight > 0,
            'Quick Launch\'s Welcome button to show', ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('Quick Launch shows its Welcome button', qlButton);
        if (qlButton) document.querySelector(`.quick-launch-panel .${WELCOME_BUTTON_CLASS}`).click();
        const back = await tc.pollForCondition(() => backdrop() !== null, 'the card to come back from Quick Launch', ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('Quick Launch\'s Welcome button shows the card although the setting is off', back);
    } finally {
        closeAnyCard();
        await lastResult();
        await settingsManager.updateSetting(SHOW_WELCOME_SETTING, wasStored ? before : undefined);
        settingsManager.flushPendingSave();
        if (!hadQuickLaunch && tabItem('quickLaunchPanel')) await window.panelManager.destroyPanelByComponentType('quickLaunchPanel');
        refront(fronts);
    }
    return tc.getOverallResult();
}

const TESTS = [
    ['welcome-shows-on-request', 'Welcome card: shows on request, not at a test boot',
        'The boot decided no card (a test mode); ?welcome=1 would force it; welcome.show() puts up a modal card with the six '
        + 'buttons in order, focus on Explore, Tab/Shift-Tab trapped; Esc closes it as Explore with Adventure (Regions in front); '
        + 'a click on the backdrop (not inside the card) closes it the same way.',
        showsOnRequest],
    ['welcome-buttons-open-their-panels', 'Welcome card: each button opens its panel',
        'Load a preset → Presets in front; Connect → Console open with #server-address focused; Generate a world → Procgen '
        + 'Pipeline in front; Take a tutorial → the Tutorial list with the guided tour\'s section open, no tour running; Load a rules file → the Presets panel\'s own file '
        + 'input clicked (no picker). Tabs the row opened are closed after, the list sections put back.',
        buttonsOpenTheirPanels],
    ['welcome-dont-show-again-persists', 'Welcome card: "Don\'t show this again" persists; Quick Launch brings it back',
        'Ticking the box and closing by the backdrop writes generalSettings.showWelcome = false into this mode\'s localStorage blob (what a '
        + 'reload reads); the show condition with that value shows no card; Quick Launch\'s Welcome button still shows it. '
        + 'The setting is restored after.',
        dontShowAgainPersists],
];

for (const [id, name, description, testFunction] of TESTS) {
    registerTest({
        id,
        name,
        description,
        testFunction,
        category: CATEGORY,
        enabled: false, // enrolled by the substrates config (fast batch)
    });
}
