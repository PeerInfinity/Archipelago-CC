/**
 * S1 open-on-demand (frontend first load) — in-app rows for `ui:activatePanel`
 * opening a CLOSED panel (`panelManager.ensurePanel`).
 *
 * ⚖ Robert 2026-12-08: "All in order, tests full" (liaison-12 uuid d25ebfe1);
 * "Yes, respect Modules off" (uuid e82a9cbf): a module switched off in the
 * Modules panel stays off when another panel asks for it. js-36's §4.3 ruling:
 * background raises (a substrate's own raise on a region load, the Loops queue,
 * a world load) stay focus-only, so a tab the user closed stays closed.
 *
 * Every row SETS its own state (closes its target itself) and puts the layout
 * back: the closed panel is reopened in its column WITHOUT focus (its stack's
 * front tab unchanged), the module enabled again. Runs in the `fast` batch of
 * test-substrates (category below, which no other batch claims), registered
 * after quickLaunchTests.js (testDiscovery.js).
 *
 * The panelManager imports are a namespace on purpose: at a base without S1 the
 * file still imports, so the reopen row can be shown RED there.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getPanelUi } from '../../../app/core/panelUiRegistry.js';
import * as panelManagerModule from '../../../app/core/panelManager.js';

const CATEGORY = 'Panel open on demand';
const PANEL_READY = 'ui:panelReady';
const ACTION_TIMEOUT_MS = 10000;
const QUIET_MS = 800; // how long a NON-event is watched for
const POLL_MS = 100;
const PUBLISHER = 'tests';

const EVENTS_PANEL = 'eventsPanel';
const DUNGEONS_PANEL = 'dungeonsPanel';
const TEXT_ADVENTURE_PANEL = 'textAdventureSubstrateWrapperPanel';
const TEXT_ADVENTURE_LOAD_REGION = 'textAdventure:loadRegion';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const moduleOf = (componentType) => centralRegistry.getAllPanelComponents().get(componentType)?.moduleId ?? null;
const moduleEnabled = (moduleId) => window.moduleManagerApi?.getAllModuleStates?.()?.[moduleId]?.enabled === true;
const tabItems = (componentType) => (window.goldenLayoutInstance?.getAllContentItems?.() ?? [])
    .filter((it) => it.isComponent && (it.container?.componentType ?? it.componentType) === componentType);
const tabItem = (componentType) => tabItems(componentType)[0] ?? null;
const isFront = (item) => Boolean(item && item.parent?.getActiveComponentItem?.() === item);

/** componentType of each stack's front tab, keyed by the stack. */
function frontTabs() {
    const fronts = new Map();
    for (const it of window.goldenLayoutInstance?.getAllContentItems?.() ?? []) {
        if (it.isStack) fronts.set(it, it.getActiveComponentItem?.()?.container?.componentType ?? null);
    }
    return fronts;
}

function publish(tc, event, payload) {
    tc.eventBus.registerPublisher(event, PUBLISHER);
    tc.eventBus.publish(event, payload, PUBLISHER);
}

/** Close `componentType`'s tab as its × does; wait until its module reads disabled. */
async function closeTab(tc, componentType) {
    const moduleId = moduleOf(componentType);
    tc.reportCondition(`${componentType} is registered`, Boolean(moduleId));
    if (!moduleId) return null;
    if (!tabItem(componentType) || !moduleEnabled(moduleId)) {
        await restore(tc, componentType); // a row SETS its state: start from an open tab
    }
    tc.reportCondition(`${componentType} has a tab and is enabled at the start`,
        tabItem(componentType) !== null && moduleEnabled(moduleId));
    await window.panelManager.destroyPanelByComponentType(componentType);
    const closed = await tc.pollForCondition(
        () => tabItem(componentType) === null && !moduleEnabled(moduleId),
        `${componentType} to be closed (tab gone, module disabled)`, ACTION_TIMEOUT_MS, POLL_MS);
    tc.reportCondition(`closing ${componentType}'s tab disables ${moduleId}`, closed);
    return closed ? moduleId : null;
}

/** Put the panel back: a tab in its column, NOT in front, module enabled. */
async function restore(tc, componentType) {
    const moduleId = moduleOf(componentType);
    if (!moduleId) return;
    if (tabItem(componentType) && moduleEnabled(moduleId)) return;
    try {
        if (typeof window.panelManager.ensurePanel === 'function') {
            await window.panelManager.ensurePanel(componentType, { focus: false, allowDisabled: true });
        } else {
            await window.moduleManagerApi.enableModule(moduleId); // base (no S1)
        }
    } catch (err) {
        tc.log(`restore ${componentType} failed: ${err?.code ?? err?.message ?? err}`);
    }
    await tc.pollForCondition(() => tabItem(componentType) !== null && moduleEnabled(moduleId),
        `${componentType} to be back`, ACTION_TIMEOUT_MS, POLL_MS);
}

/** A closed tab, asked for with ui:activatePanel, reopens, mounts and is in front. RED before S1. */
async function reopensClosedTab(tc) {
    const ready = [];
    const off = tc.eventBus.subscribe(PANEL_READY, (p) => ready.push(p?.panelId), PUBLISHER);
    try {
        const moduleId = await closeTab(tc, EVENTS_PANEL);
        if (!moduleId) return tc.getOverallResult();
        publish(tc, 'ui:activatePanel', { panelId: EVENTS_PANEL });
        const reopened = await tc.pollForCondition(
            () => tabItem(EVENTS_PANEL) !== null && moduleEnabled(moduleId),
            `${EVENTS_PANEL} to get a tab again`, ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('ui:activatePanel reopens a panel whose tab the user closed', reopened);
        tc.reportCondition(`its UI mounted (${PANEL_READY} for it)`, ready.includes(EVENTS_PANEL));
        tc.reportCondition('it is its stack\'s front tab', isFront(tabItem(EVENTS_PANEL)));
        tc.reportCondition('one tab', tabItems(EVENTS_PANEL).length === 1);
    } finally {
        off?.();
        await restore(tc, EVENTS_PANEL);
    }
    return tc.getOverallResult();
}

/** Two publishes for a closed panel make ONE tab. */
async function twicePublishedOneTab(tc) {
    try {
        const moduleId = await closeTab(tc, EVENTS_PANEL);
        if (!moduleId) return tc.getOverallResult();
        publish(tc, 'ui:activatePanel', { panelId: EVENTS_PANEL });
        publish(tc, 'ui:activatePanel', { panelId: EVENTS_PANEL });
        const reopened = await tc.pollForCondition(() => tabItem(EVENTS_PANEL) !== null,
            `${EVENTS_PANEL} to get a tab`, ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the panel reopened', reopened);
        await sleep(QUIET_MS);
        tc.reportCondition(`exactly one ${EVENTS_PANEL} tab (got ${tabItems(EVENTS_PANEL).length})`,
            tabItems(EVENTS_PANEL).length === 1);
    } finally {
        await restore(tc, EVENTS_PANEL);
    }
    return tc.getOverallResult();
}

/** Loops' "Keep this panel focused" lock: the panel is created, its stack's front tab is unchanged. */
async function focusLockCreatesWithoutFocus(tc) {
    const loopsFns = centralRegistry.publicFunctions?.get?.('loops');
    const original = loopsFns?.get?.('isFocusLocked') ?? null;
    tc.reportCondition('Loops registers isFocusLocked', typeof original === 'function');
    if (typeof original !== 'function') return tc.getOverallResult();
    try {
        const moduleId = await closeTab(tc, EVENTS_PANEL);
        if (!moduleId) return tc.getOverallResult();
        const before = frontTabs();
        loopsFns.set('isFocusLocked', () => true); // the lock, as the queue holds it
        publish(tc, 'ui:activatePanel', { panelId: EVENTS_PANEL });
        const created = await tc.pollForCondition(() => tabItem(EVENTS_PANEL) !== null,
            `${EVENTS_PANEL} to be created under the lock`, ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the panel is created while the lock holds', created);
        const item = tabItem(EVENTS_PANEL);
        const stack = item?.parent;
        tc.reportCondition('it is NOT brought to the front', created && !isFront(item));
        tc.reportCondition(`its stack's front tab is unchanged (${before.get(stack)})`,
            Boolean(stack) && stack.getActiveComponentItem?.()?.container?.componentType === before.get(stack));
    } finally {
        loopsFns.set('isFocusLocked', original);
        await restore(tc, EVENTS_PANEL);
    }
    return tc.getOverallResult();
}

/** ⚖ A module switched off in Modules stays off when ui:activatePanel asks for it. */
async function modulesOffStaysOff(tc) {
    const moduleId = moduleOf(EVENTS_PANEL);
    try {
        if (!moduleId) {
            tc.reportCondition(`${EVENTS_PANEL} is registered`, false);
            return tc.getOverallResult();
        }
        await restore(tc, EVENTS_PANEL);
        await window.moduleManagerApi.disableModule(moduleId); // what the Modules checkbox calls
        const off = await tc.pollForCondition(() => tabItem(EVENTS_PANEL) === null && !moduleEnabled(moduleId),
            `${moduleId} to be switched off`, ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`${moduleId} is switched off (Modules) with no tab`, off);
        publish(tc, 'ui:activatePanel', { panelId: EVENTS_PANEL });
        await sleep(QUIET_MS);
        tc.reportCondition('ui:activatePanel does not reopen it', tabItem(EVENTS_PANEL) === null);
        tc.reportCondition('the module stays disabled', !moduleEnabled(moduleId));
    } finally {
        await restore(tc, EVENTS_PANEL);
    }
    return tc.getOverallResult();
}

/**
 * The activate-then-navigate pairs (`afterPanelOpen`): the navigate reaches the
 * FRESHLY CREATED panel. Dungeons, as locationUI/regionBlockBuilder's dungeon
 * links publish it; the new instance's handler is watched from its mount.
 */
async function navigateLandsOnNewPanel(tc) {
    const afterPanelOpen = panelManagerModule.afterPanelOpen;
    tc.reportCondition('afterPanelOpen exists', typeof afterPanelOpen === 'function');
    const heard = [];
    const off = tc.eventBus.subscribe(PANEL_READY, (p) => {
        if (p?.panelId !== DUNGEONS_PANEL) return;
        // Golden Layout builds the component BEFORE the item joins its stack;
        // a microtask later it is findable, and still ahead of ensurePanel's
        // resolution (so ahead of the navigate).
        queueMicrotask(() => {
            const ui = getPanelUi(tabItem(DUNGEONS_PANEL)?.container);
            const original = ui?.navigateToAndExpandDungeon;
            if (typeof original === 'function') {
                ui.navigateToAndExpandDungeon = function (name, ...rest) {
                    heard.push(name);
                    return original.call(this, name, ...rest);
                };
            }
        });
    }, PUBLISHER);
    const probe = 'S1 navigate probe';
    try {
        const moduleId = await closeTab(tc, DUNGEONS_PANEL);
        if (!moduleId || typeof afterPanelOpen !== 'function') return tc.getOverallResult();
        // The pair, as the dungeon links publish it.
        publish(tc, 'ui:activatePanel', { panelId: DUNGEONS_PANEL });
        tc.eventBus.registerPublisher('ui:navigateToDungeon', PUBLISHER);
        await afterPanelOpen(DUNGEONS_PANEL, () => tc.eventBus.publish('ui:navigateToDungeon',
            { dungeonName: probe, sourcePanel: 'tests' }, PUBLISHER));
        const landed = await tc.pollForCondition(() => heard.includes(probe),
            'the new Dungeons panel to handle the navigate', ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the navigate lands on the freshly created Dungeons panel', landed);
    } finally {
        off?.();
        await restore(tc, DUNGEONS_PANEL);
    }
    return tc.getOverallResult();
}

/**
 * §4.3: a substrate's own raise on a region load is focus-only — a substrate tab
 * the user closed stays CLOSED when the region changes.
 */
async function backgroundRaiseLeavesClosedTabClosed(tc) {
    try {
        const moduleId = await closeTab(tc, TEXT_ADVENTURE_PANEL);
        if (!moduleId) return tc.getOverallResult();
        publish(tc, TEXT_ADVENTURE_LOAD_REGION, {}); // what a region change into it publishes
        await sleep(QUIET_MS);
        tc.reportCondition('the closed substrate tab stays closed on a region load', tabItem(TEXT_ADVENTURE_PANEL) === null);
        tc.reportCondition('its module stays disabled', !moduleEnabled(moduleId));
    } finally {
        await restore(tc, TEXT_ADVENTURE_PANEL);
    }
    return tc.getOverallResult();
}

const TESTS = [
    ['panel-on-demand-reopens-closed-tab', 'Open on demand: ui:activatePanel reopens a closed tab',
        'Closes Events as its × does, publishes ui:activatePanel for it, and polls until it has a tab again: '
        + 'module enabled, ui:panelReady heard, front of its stack, one tab. The layout is restored after.',
        reopensClosedTab],
    ['panel-on-demand-twice-one-tab', 'Open on demand: two requests make one tab',
        'Closes Events, publishes ui:activatePanel for it twice in a row; exactly one Events tab exists after.',
        twicePublishedOneTab],
    ['panel-on-demand-focus-lock-no-focus', 'Open on demand: under the Loops focus lock the panel opens unfocused',
        'With Loops\' isFocusLocked answering true, a closed Events panel asked for is created, but its stack\'s '
        + 'front tab is unchanged.',
        focusLockCreatesWithoutFocus],
    ['panel-on-demand-modules-off-stays-off', 'Open on demand: a module switched off in Modules stays off',
        'Disables Events as the Modules checkbox does; ui:activatePanel for it leaves it with no tab and disabled.',
        modulesOffStaysOff],
    ['panel-on-demand-navigate-lands-on-new-panel', 'Open on demand: a navigate after the request reaches the new panel',
        'Closes Dungeons; publishes ui:activatePanel then, through afterPanelOpen, ui:navigateToDungeon; the freshly '
        + 'created Dungeons panel\'s navigateToAndExpandDungeon is called with the probe name.',
        navigateLandsOnNewPanel],
    ['panel-on-demand-background-raise-keeps-closed', 'Open on demand: a region load does not reopen a closed substrate',
        'Closes the Text Adventure tab, publishes textAdventure:loadRegion (its focus-only self-raise); the tab '
        + 'stays closed and the module disabled.',
        backgroundRaiseLeavesClosedTabClosed],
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
