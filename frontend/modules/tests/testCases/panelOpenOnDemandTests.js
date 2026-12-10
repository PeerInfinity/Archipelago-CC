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
 * ⚖ S2 (Robert, same answer d25ebfe1): closing a tab only HIDES it — the module
 * stays enabled, so its dispatcher handlers keep running. Only the Modules
 * checkbox disables a module. `closeTab` below asserts that; the two delivery
 * rows close the Console / Regions tab and prove the module's handler still
 * receives its event (RED before S2: the dispatcher skipped a closed module).
 *
 * The panelManager imports are a namespace on purpose: at a base without S1 the
 * file still imports, so the reopen row can be shown RED there.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getPanelUi } from '../../../app/core/panelUiRegistry.js';
import * as panelManagerModule from '../../../app/core/panelManager.js';
import { stateManagerProxySingleton as stateManager } from '../../stateManager/index.js';

const CATEGORY = 'Panel open on demand';
const PANEL_READY = 'ui:panelReady';
const ACTION_TIMEOUT_MS = 10000;
const QUIET_MS = 800; // how long a NON-event is watched for
const CLOSE_SETTLE_MS = 150; // past the pre-S2 tab-close disable (one setTimeout 0 tick)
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

/** Close `componentType`'s tab as its × does; the tab goes and (⚖ S2) the module stays ENABLED. */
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
    const closed = await tc.pollForCondition(() => tabItem(componentType) === null,
        `${componentType}'s tab to be gone`, ACTION_TIMEOUT_MS, POLL_MS);
    // Before S2 the disable came one tick (setTimeout 0) after the tab went:
    // watch a few ticks past it, no longer (QUIET_MS cost every row 0.8 s).
    await sleep(CLOSE_SETTLE_MS);
    tc.reportCondition(`closing ${componentType}'s tab leaves ${moduleId} enabled (S2: close only hides)`,
        closed && moduleEnabled(moduleId));
    return closed && moduleEnabled(moduleId) ? moduleId : null;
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
    // ⛓ S2: the method is watched on the panel CLASS's prototype (taken from
    //   the open panel before it is closed), recording which instance ran it.
    //   S1 wrapped the new instance a microtask after its ui:panelReady; when
    //   the module stays enabled (S2) the panel is re-created through the
    //   boot factory, whose item is not yet findable then.
    const heard = [];
    let proto = null;
    let original = null;
    const probe = 'S1 navigate probe';
    try {
        await restore(tc, DUNGEONS_PANEL);
        const openUi = getPanelUi(tabItem(DUNGEONS_PANEL)?.container);
        proto = openUi ? Object.getPrototypeOf(openUi) : null;
        original = proto?.navigateToAndExpandDungeon ?? null;
        tc.reportCondition('the Dungeons panel class has navigateToAndExpandDungeon', typeof original === 'function');
        if (typeof original !== 'function') return tc.getOverallResult();
        proto.navigateToAndExpandDungeon = function (name, ...rest) {
            heard.push({ ui: this, name });
            return original.call(this, name, ...rest);
        };
        const moduleId = await closeTab(tc, DUNGEONS_PANEL);
        if (!moduleId || typeof afterPanelOpen !== 'function') return tc.getOverallResult();
        // The pair, as the dungeon links publish it.
        publish(tc, 'ui:activatePanel', { panelId: DUNGEONS_PANEL });
        tc.eventBus.registerPublisher('ui:navigateToDungeon', PUBLISHER);
        await afterPanelOpen(DUNGEONS_PANEL, () => tc.eventBus.publish('ui:navigateToDungeon',
            { dungeonName: probe, sourcePanel: 'tests' }, PUBLISHER));
        const landed = await tc.pollForCondition(() => {
            const fresh = getPanelUi(tabItem(DUNGEONS_PANEL)?.container);
            return !!fresh && fresh !== openUi && heard.some((h) => h.ui === fresh && h.name === probe);
        }, 'the new Dungeons panel to handle the navigate', ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the navigate lands on the freshly created Dungeons panel', landed);
    } finally {
        if (proto && original) proto.navigateToAndExpandDungeon = original;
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
        tc.reportCondition('its module stays enabled (S2: close only hides)', moduleEnabled(moduleId));
    } finally {
        await restore(tc, TEXT_ADVENTURE_PANEL);
    }
    return tc.getOverallResult();
}

/**
 * Wrap `moduleId`'s dispatcher handler for `eventName` with a RECORDER (it does
 * not call through: no check is applied, no region moved), and switch the OTHER
 * modules' handlers for the event off for the probe (`entry.enabled = false`,
 * which the dispatcher honours), so the module's ENABLED state is the only
 * thing deciding whether the probe reaches it. Answers `{ calls, undo }`, or
 * null if the module registers no such handler.
 */
function recordDispatcherHandler(eventName, moduleId) {
    const entries = window.eventDispatcher?.getHandlers?.()?.get(eventName) ?? [];
    const entry = entries.find((e) => e.moduleId === moduleId);
    if (!entry) return null;
    const original = entry.handlerFunction;
    const others = entries.filter((e) => e !== entry).map((e) => [e, e.enabled]);
    for (const [e] of others) e.enabled = false;
    const calls = [];
    entry.handlerFunction = (data) => { calls.push(data); };
    return {
        calls,
        undo: () => {
            entry.handlerFunction = original;
            for (const [e, was] of others) { if (was === undefined) delete e.enabled; else e.enabled = was; }
        },
    };
}

/**
 * ⚖ S2: close `componentType`'s tab, publish `eventName` through the app's
 * dispatcher, and require `moduleId`'s handler to receive it.
 */
async function closedTabStillDelivers(tc, componentType, eventName, payload) {
    const moduleId = moduleOf(componentType);
    const handlers = window.eventDispatcher?.getHandlers?.()?.get(eventName) ?? [];
    tc.log(`${eventName} handlers: ${handlers.map((h) => h.moduleId).join(', ')}`);
    let rec = null;
    try {
        const closed = await closeTab(tc, componentType);
        // At a base without S2 the module is disabled now; the delivery below is
        // what the row is about, so it runs either way.
        rec = recordDispatcherHandler(eventName, moduleId);
        tc.reportCondition(`${moduleId} registers a dispatcher handler for ${eventName}`, !!rec);
        if (!rec) return tc.getOverallResult();
        window.eventDispatcher.publish('tests', eventName, payload, { initialTarget: 'bottom' });
        const heard = await tc.pollForCondition(() => rec.calls.length > 0,
            `${moduleId}'s ${eventName} handler to be called`, 3000, 50);
        tc.reportCondition(`with its tab closed, ${moduleId} still handles ${eventName}`, heard && !!closed);
    } finally {
        rec?.undo();
        await restore(tc, componentType);
    }
    return tc.getOverallResult();
}

/** Console (client) closed → a location check still reaches the client (it would go to the server). */
const closedConsoleStillChecks = (tc) => closedTabStillDelivers(tc, 'clientPanel', 'user:locationCheck',
    { locationName: 'S2 delivery probe', sourceModule: 'tests' });

/** Regions closed → user:regionMove still reaches the regions module. */
const closedRegionsStillMoves = (tc) => closedTabStillDelivers(tc, 'regionsPanel', 'user:regionMove',
    { sourceRegion: 'S2 probe source', targetRegion: 'S2 probe target', exitName: null });

// ─── late-panel-setup: a panel created after boot gets the first-load setup it missed ───
//
// ⚖ Robert 2026-12-09 (liaison-12 uuid 10c999d3): "I will want to fix the panels so that they don't miss their
// first load setup." These panels waited for a boot signal published once (app:readyForUiDataLoad, and for
// Helpers / Exits / Regions stateManager:ready and rulesLoaded); a tab created later never ran that setup. The bus
// now replays the last payload of those sticky events to a late subscriber (eventBus.js `subscribeWithReplay`).
// Each row SETS its state (opens the panel to find its class, closes it) and puts the layout back as it found it.

/** [componentType, label, the method the boot signal runs on the panel (null: the instance's isInitialized)] */
const LATE_SETUP_PANELS = [
    ['regionsPanel', 'Regions', 'initialize'],
    ['exitsPanel', 'Exits', 'initialize'],
    ['spoilerChecklistPanel', 'Spoiler Checklist', 'initialize'],
    ['optionsPanel', 'Options', 'initialize'],
    ['discoveryPanel', 'Discovery', 'initialize'],
    ['presetsPanel', 'Presets', 'initialize'],
    ['spoilerTestPanel', 'Spoiler Test', 'initialize'],
    ['editorCodeMirror6Panel', 'CodeMirror editor', 'initialize'],
    ['loopsPanel', 'Loops', 'initialize'],
    ['clientPanel', 'Console', 'initializeElements'],
    ['eventsPanel', 'Events', 'handleAppReady'],
    ['modulesPanel', 'Modules', '_handleAppReady'],
    ['helpersPanel', 'Helpers', null],
];
const LATE_SETUP_WAIT_MS = 5000;

/** Record which instances run `proto[method]`; answers the undo, or null when there is no such method. */
function watchMethod(proto, method, heard) {
    const original = proto?.[method];
    if (typeof original !== 'function') return null;
    proto[method] = function (...args) {
        heard.add(this);
        return original.apply(this, args);
    };
    return () => { proto[method] = original; };
}

/** The panel's UI instance now, if it is not `old`. */
const freshUi = (componentType, old) => {
    const ui = getPanelUi(tabItem(componentType)?.container);
    return ui && ui !== old ? ui : null;
};

/**
 * Close the panel (opening it first to find its class), watch `method` on that class, reopen the panel with
 * ui:activatePanel and answer `{ ui, heard, openUi }` once it has a new instance (ui null if none came).
 * `extra(openUi)` may install more watches; it answers undo functions. The caller undoes and restores.
 */
async function reopenLate(tc, componentType, label, method, undo, extra = null) {
    await restore(tc, componentType);
    const openUi = getPanelUi(tabItem(componentType)?.container);
    tc.reportCondition(`${label}: an open instance to read its class from`, !!openUi);
    if (!openUi) return null;
    const heard = new Set();
    if (method) {
        const off = watchMethod(Object.getPrototypeOf(openUi), method, heard);
        tc.reportCondition(`${label}: the panel class has ${method}`, !!off);
        if (!off) return null;
        undo.push(off);
    }
    if (extra) undo.push(...extra(openUi));
    const moduleId = await closeTab(tc, componentType);
    if (!moduleId) return null;
    publish(tc, 'ui:activatePanel', { panelId: componentType });
    await tc.pollForCondition(() => !!freshUi(componentType, openUi),
        `${label} to get a new instance`, ACTION_TIMEOUT_MS, POLL_MS);
    return { ui: freshUi(componentType, openUi), heard, openUi };
}

/** Put the layout back as the row found it: the panel open (unfocused) or closed. */
async function putBack(tc, componentType, wasOpen) {
    if (wasOpen) {
        await restore(tc, componentType);
    } else if (tabItem(componentType)) {
        await window.panelManager.destroyPanelByComponentType(componentType);
    }
}

/**
 * Every panel that waited on a boot signal, closed and reopened late: its setup runs on the NEW instance.
 * One condition per panel, named. RED before late-panel-setup (the handler waited for an event already gone).
 */
async function lateSetupSweep(tc) {
    const replaysAtStart = window.eventBus?.stickyReplays?.length ?? 0;
    for (const [componentType, label, method] of LATE_SETUP_PANELS) {
        const wasOpen = tabItem(componentType) !== null;
        const undo = [];
        const rendered = new Set();
        try {
            // Exits' first render is its stateManager:ready handler (updateExitDisplay); watched as well.
            const extra = componentType === 'exitsPanel'
                ? (openUi) => [watchMethod(Object.getPrototypeOf(openUi), 'updateExitDisplay', rendered)].filter(Boolean)
                : null;
            const got = await reopenLate(tc, componentType, label, method, undo, extra);
            if (!got) continue;
            const { heard, openUi } = got;
            const setUp = await tc.pollForCondition(() => {
                const ui = freshUi(componentType, openUi);
                return !!ui && (method ? heard.has(ui) : ui.isInitialized === true);
            }, `${label} opened late to run its setup`, LATE_SETUP_WAIT_MS, POLL_MS);
            tc.reportCondition(`${label}: opened after boot, it runs its first-load setup (${method ?? 'isInitialized'})`, setUp);
            if (componentType === 'exitsPanel') {
                const drew = await tc.pollForCondition(() => rendered.has(freshUi(componentType, openUi)),
                    'Exits opened late to render', LATE_SETUP_WAIT_MS, POLL_MS);
                tc.reportCondition('Exits: opened after boot, it renders the loaded world (updateExitDisplay)', drew);
            }
            if (componentType === 'regionsPanel') {
                const hasRegions = Object.keys(stateManager.getStaticData()?.regions ?? {}).length > 0
                    || (stateManager.getStaticData()?.regions?.size ?? 0) > 0;
                if (hasRegions) {
                    const blocks = await tc.pollForCondition(
                        () => (tabItem(componentType)?.container?.element?.querySelectorAll('.region-block').length ?? 0) > 0,
                        'Regions opened late to draw region blocks', LATE_SETUP_WAIT_MS, POLL_MS);
                    tc.reportCondition('Regions: opened after boot, it draws the loaded world\'s region blocks', blocks);
                } else {
                    tc.log('Regions: no regions loaded; the block check is skipped');
                }
            }
        } finally {
            for (const off of undo.reverse()) off();
            await putBack(tc, componentType, wasOpen);
        }
    }
    const replays = (window.eventBus?.stickyReplays ?? []).slice(replaysAtStart);
    tc.log(`sticky replays during the row: ${replays.length} (${[...new Set(replays.map((r) => r.moduleName))].join(', ')})`);
    return tc.getOverallResult();
}

/** Locations opened late lists each location's item ("Item: …"), as a boot-open one does. */
async function lateLocationsShowItems(tc) {
    const componentType = 'locationsPanel';
    const wasOpen = tabItem(componentType) !== null;
    const undo = [];
    try {
        const showItems = await window.settingsManager?.getSetting?.('moduleSettings.commonUI.showLocationItems', true);
        const itemCount = stateManager.getStaticData()?.locationItems?.size ?? 0;
        tc.reportCondition(`precondition: "Show location items" is on (${showItems}) and the world places items (${itemCount})`,
            showItems === true && itemCount > 0);
        if (!(showItems === true && itemCount > 0)) return tc.getOverallResult();
        const got = await reopenLate(tc, componentType, 'Locations', null, undo);
        if (!got?.ui) return tc.getOverallResult();
        const lines = await tc.pollForCondition(
            () => (tabItem(componentType)?.container?.element?.querySelectorAll('.location-item-name').length ?? 0) > 0,
            'Locations opened late to list items', LATE_SETUP_WAIT_MS, POLL_MS);
        tc.reportCondition('Locations: opened after boot, it lists the items at locations ("Item: …")', lines);
    } finally {
        for (const off of undo.reverse()) off();
        await putBack(tc, componentType, wasOpen);
    }
    return tc.getOverallResult();
}

/**
 * An activate-then-navigate pair against a CLOSED panel: ui:activatePanel, then (through afterPanelOpen, as the
 * callers publish it) `event` — it must reach the NEW instance's `method`.
 */
async function pairLandsOnLatePanel(tc, componentType, label, method, event, payload) {
    const wasOpen = tabItem(componentType) !== null;
    let off = null;
    try {
        await restore(tc, componentType);
        const openUi = getPanelUi(tabItem(componentType)?.container);
        const heard = new Set();
        off = watchMethod(openUi ? Object.getPrototypeOf(openUi) : null, method, heard);
        tc.reportCondition(`the ${label} class has ${method}`, !!off);
        if (!off) return tc.getOverallResult();
        if (!(await closeTab(tc, componentType))) return tc.getOverallResult();
        publish(tc, 'ui:activatePanel', { panelId: componentType });
        tc.eventBus.registerPublisher(event, PUBLISHER);
        await panelManagerModule.afterPanelOpen(componentType, () => tc.eventBus.publish(event, payload, PUBLISHER));
        const landed = await tc.pollForCondition(() => heard.has(freshUi(componentType, openUi)),
            `the new ${label} panel to handle ${event}`, ACTION_TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`${label}: ${event} lands on a panel created after boot`, landed);
    } finally {
        off?.();
        await putBack(tc, componentType, wasOpen);
    }
    return tc.getOverallResult();
}

/** S1 follow-up 1: Regions' navigate subscription comes from its setup. RED before late-panel-setup. */
async function lateRegionsNavigate(tc) {
    const regions = stateManager.getStaticData()?.regions;
    const regionName = regions instanceof Map ? regions.keys().next().value : Object.keys(regions ?? {})[0];
    tc.reportCondition(`a loaded region to navigate to (${regionName})`, !!regionName);
    if (!regionName) return tc.getOverallResult();
    return pairLandsOnLatePanel(tc, 'regionsPanel', 'Regions', 'navigateToRegion', 'ui:navigateToRegion',
        { regionName, sourcePanel: 'tests' });
}

/** Presets' sphere chart → Spoiler Checklist "jump to sphere". RED before late-panel-setup. */
const lateSpoilerChecklistJump = (tc) => pairLandsOnLatePanel(tc, 'spoilerChecklistPanel', 'Spoiler Checklist',
    '_scrollToSphere', 'spoilerChecklist:scrollToSphere', { sphereIndex: '1' });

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
        + 'stays closed and the module enabled (S2: closing a tab only hides it).',
        backgroundRaiseLeavesClosedTabClosed],
    ['panel-on-demand-closed-console-still-checks', 'Close only hides: the Console closed, a location check still reaches the client',
        'Closes the Console (client) tab as its × does: the module stays enabled. A user:locationCheck published '
        + 'through the dispatcher reaches the client\'s handler (recorded, not applied). RED before S2.',
        closedConsoleStillChecks],
    ['panel-on-demand-closed-regions-still-moves', 'Close only hides: Regions closed, user:regionMove still reaches regions',
        'Closes the Regions tab; a user:regionMove published through the dispatcher reaches the regions '
        + 'module\'s handler (recorded, not applied). RED before S2.',
        closedRegionsStillMoves],
    ['late-panel-setup-sweep', 'Late panel setup: every panel that waited on a boot signal sets up when opened late',
        'For each of the 13 panels whose setup waited on a once-only boot event (app:readyForUiDataLoad, '
        + 'stateManager:ready): open it to find its class, watch its setup method, close it, reopen it with '
        + 'ui:activatePanel; the NEW instance runs its setup (one named condition per panel), Exits renders and '
        + 'Regions draws region blocks. The layout is put back as found. RED before late-panel-setup.',
        lateSetupSweep],
    ['late-panel-setup-locations-items', 'Late panel setup: Locations opened late lists the items at locations',
        'Closes Locations and reopens it late; its cards show the "Item: …" lines (the setting is read before '
        + 'the render it applies to). RED before late-panel-setup.',
        lateLocationsShowItems],
    ['late-panel-setup-regions-navigate', 'Late panel setup: a navigate reaches a Regions panel created after boot',
        'Closes Regions, reopens it with ui:activatePanel, then publishes ui:navigateToRegion through '
        + 'afterPanelOpen; the new panel\'s navigateToRegion is called. RED before late-panel-setup.',
        lateRegionsNavigate],
    ['late-panel-setup-spoiler-checklist-jump', 'Late panel setup: a sphere jump reaches a Spoiler Checklist created after boot',
        'Closes Spoiler Checklist; ui:activatePanel then, through afterPanelOpen, spoilerChecklist:scrollToSphere; '
        + 'the new checklist\'s _scrollToSphere is called. RED before late-panel-setup.',
        lateSpoilerChecklistJump],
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
