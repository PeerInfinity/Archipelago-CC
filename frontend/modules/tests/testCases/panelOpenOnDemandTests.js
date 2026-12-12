/**
 * S1 open-on-demand (frontend first load) — in-app rows for `ui:activatePanel`
 * opening a CLOSED panel (`panelManager.ensurePanel`).
 *
 * ⚖ the maintainer 2026-12-08: "All in order, tests full" (liaison-12 uuid d25ebfe1);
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
 * ⚖ S2 (the maintainer, same answer d25ebfe1): closing a tab only HIDES it — the module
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
// ⚖ the maintainer 2026-12-09 (liaison-12 uuid 10c999d3): "I will want to fix the panels so that they don't miss their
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

// ---------------------------------------------------------------------------------------------------------------
// S4 small default layout (⚖ the maintainer d25ebfe1, "tests full"): the plain address opens the small `default` preset;
// test modes keep `full`. An in-app row cannot reboot its own page, so it boots a second copy of the app in an
// off-screen iframe with `?layoutPreset=default` (and `reset=true`, so no stored blob decides the layout), counts its
// tabs, opens a panel outside the set through its Quick Launch, then removes the iframe. Both storages are snapshotted
// first and put back after (the child shares this origin's localStorage / sessionStorage). The host's own layout
// must be the same at the end as at the start.

const SMALL_DEFAULT_TYPES = [
    ['quickLaunchPanel', 'inventoryPanel', 'tutorialPanel'],
    ['clientPanel', 'regionGraphPanel', 'presetsPanel', 'optionsPanel'],
    ['regionsPanel', 'locationsPanel', 'exitsPanel'],
];
const SMALL_DEFAULT_FRONT = ['quickLaunchPanel', 'clientPanel', 'regionsPanel'];
const ON_DEMAND_TYPE = 'eventsPanel';
const CHILD_BOOT_TIMEOUT_MS = 45000;

/** [[componentType…] per stack] and the front type per stack, of a GoldenLayout. */
function layoutShape(gl) {
    const stacks = (gl?.getAllContentItems?.() ?? []).filter((it) => it.isStack);
    const typeOf = (it) => it.container?.componentType ?? it.componentType;
    return {
        stacks: stacks.map((s) => s.contentItems.filter((it) => it.isComponent).map(typeOf)),
        front: stacks.map((s) => { const f = s.getActiveComponentItem?.(); return f ? typeOf(f) : null; }),
    };
}

function snapshotStorage(storage) {
    const out = new Map();
    for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        out.set(k, storage.getItem(k));
    }
    return out;
}

/** Put a storage back to its snapshot; returns the keys it had to fix. */
function restoreStorage(storage, snap) {
    const fixed = [];
    for (const k of Object.keys({ ...Object.fromEntries(snapshotStorage(storage)) })) {
        if (!snap.has(k)) { storage.removeItem(k); fixed.push(`-${k}`); }
    }
    for (const [k, v] of snap) {
        if (storage.getItem(k) !== v) { storage.setItem(k, v); fixed.push(`~${k}`); }
    }
    return fixed;
}

/**
 * Boot a second copy of the app in an off-screen iframe at `query` (plus the host's `bundled` flag), wait for its
 * layout, run `check(childWindow)`, then remove the iframe, put both storages back and assert the host layout is
 * unchanged. Returns false when the child never booted.
 */
async function withChildApp(tc, query, isBooted, check, { width = 1400, height = 900, mobile = false } = {}) {
    const hostBefore = JSON.stringify(layoutShape(window.goldenLayoutInstance));
    const local = snapshotStorage(localStorage);
    const session = snapshotStorage(sessionStorage);
    const frame = document.createElement('iframe');
    frame.title = 'S4 layout probe';
    frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;height:${height}px;border:0;`;
    // The same boot flavour as the host (`npm test -- --bundled` drives ?bundled=true).
    const bundled = new URLSearchParams(window.location.search).get('bundled');
    frame.src = `./index.html?${query}${bundled ? `&bundled=${encodeURIComponent(bundled)}` : ''}`;
    try {
        document.body.appendChild(frame);
        const booted = await tc.pollForCondition(() => {
            const w = frame.contentWindow;
            // The mobile layout has no Golden Layout: its panel manager's mobile layout stands in.
            const layoutUp = mobile ? Boolean(w?.panelManager?.mobileLayout?.isInitialized) : Boolean(w?.goldenLayoutInstance);
            return Boolean(w?.G_layoutPresetChoice && layoutUp && isBooted(w));
        }, `the iframe app (${query}) to boot its layout`, CHILD_BOOT_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the iframe app booted', booted);
        if (booted) await check(frame.contentWindow);
        return booted;
    } finally {
        frame.remove();
        const fixedLocal = restoreStorage(localStorage, local);
        const fixedSession = restoreStorage(sessionStorage, session);
        tc.log(`storage put back: local [${fixedLocal.join(', ')}] session [${fixedSession.join(', ')}]`);
        tc.reportCondition('both storages are as they were', snapshotStorage(localStorage).size === local.size
            && [...local].every(([k, v]) => localStorage.getItem(k) === v)
            && [...session].every(([k, v]) => sessionStorage.getItem(k) === v));
        tc.reportCondition('the host layout is unchanged (same tabs, same front tabs)',
            JSON.stringify(layoutShape(window.goldenLayoutInstance)) === hostBefore);
    }
}

function hostIsFull(tc) {
    const hostChoice = window.G_layoutPresetChoice ?? null;
    tc.reportCondition(`the host (a test mode) booted the full layout (${JSON.stringify(hostChoice)})`,
        hostChoice?.id === 'full' && hostChoice?.reason === 'test-mode');
    const hostTabs = layoutShape(window.goldenLayoutInstance).stacks.flat().length;
    tc.log(`host: ${hostTabs} tabs`);
    tc.reportCondition(`the host has more tabs than the small default (${hostTabs} > 10)`, hostTabs > 10);
}

async function smallDefaultLayoutBoot(tc) {
    hostIsFull(tc);
    const qlButton = (w) => w.document.querySelector(`.quick-launch-panel .ql-panel[data-component-type="${ON_DEMAND_TYPE}"]`);
    await withChildApp(tc, 'mode=default&reset=true&layoutPreset=default',
        (w) => layoutShape(w.goldenLayoutInstance).stacks.flat().length >= 10 && qlButton(w),
        async (w) => {
            tc.reportCondition(`the iframe resolved ?layoutPreset=default (${JSON.stringify(w.G_layoutPresetChoice)})`,
                w.G_layoutPresetChoice.id === 'default' && w.G_layoutPresetChoice.reason === 'param');
            const shape = layoutShape(w.goldenLayoutInstance);
            tc.log(`iframe: ${JSON.stringify(shape)}`);
            tc.reportCondition(`exactly the default panels, per column and in order (${shape.stacks.flat().length} tabs)`,
                JSON.stringify(shape.stacks) === JSON.stringify(SMALL_DEFAULT_TYPES));
            tc.reportCondition(`the visible tabs are Quick Launch / Console / Regions (${shape.front.join(' / ')})`,
                JSON.stringify(shape.front) === JSON.stringify(SMALL_DEFAULT_FRONT));
            tc.reportCondition(`${ON_DEMAND_TYPE} has no tab at boot`, !shape.stacks.flat().includes(ON_DEMAND_TYPE));
            qlButton(w).click();
            const opened = await tc.pollForCondition(
                () => layoutShape(w.goldenLayoutInstance).stacks.flat().filter((x) => x === ON_DEMAND_TYPE).length === 1,
                `Quick Launch to open ${ON_DEMAND_TYPE} in the iframe`, ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition(`Quick Launch opened ${ON_DEMAND_TYPE} on demand (one tab)`, opened);
        });
    return tc.getOverallResult();
}

// ⚖ the maintainer (relayed by js-38): each named mode gets the small set plus what it needs. Loop mode is entered only
// from the Loops panel's UI, so `?mode=loops` on the PLAIN set never entered it (measured); on `default+loops` it must.
const LOOPS_MODE_TYPES = [
    [...SMALL_DEFAULT_TYPES[0], 'loopStatsPanel'],
    SMALL_DEFAULT_TYPES[1],
    [...SMALL_DEFAULT_TYPES[2], 'loopsPanel', 'menuPanel'],
];

async function loopsModeSmallLayoutBoot(tc) {
    hostIsFull(tc);
    const loopOn = (w) => w.centralRegistry?.getPublicFunction?.('loops', 'isLoopModeActive')?.() === true;
    await withChildApp(tc, `mode=loops&reset=true&layoutPreset=${encodeURIComponent('default+loops')}`,
        (w) => layoutShape(w.goldenLayoutInstance).stacks.flat().includes('loopsPanel'),
        async (w) => {
            tc.reportCondition(`the iframe resolved default+loops (${JSON.stringify(w.G_layoutPresetChoice)})`,
                w.G_layoutPresetChoice.id === 'default+loops');
            const shape = layoutShape(w.goldenLayoutInstance);
            tc.log(`iframe: ${JSON.stringify(shape)}`);
            tc.reportCondition('the small set plus Loop Stats, Loops and Menu, per column and in order',
                JSON.stringify(shape.stacks) === JSON.stringify(LOOPS_MODE_TYPES));
            const on = await tc.pollForCondition(() => loopOn(w), 'loop mode to be active in the iframe',
                ACTION_TIMEOUT_MS * 2, POLL_MS);
            tc.reportCondition('?mode=loops entered loop mode (isLoopModeActive === true)', on);
            // Entering loop mode fronts the Loops tab, as a full-layout ?mode=loops boot does (measured: QL / Console / Loops).
            const front = layoutShape(w.goldenLayoutInstance).front;
            tc.reportCondition(`the visible tabs are Quick Launch / Console / Loops, as on full (${front.join(' / ')})`,
                JSON.stringify(front) === JSON.stringify(['quickLaunchPanel', 'clientPanel', 'loopsPanel']));
        });
    return tc.getOverallResult();
}


// ---- frontend-mobile-basics: the mobile layout starts small and opens/closes panels on demand ---------------------
// ⚖ the maintainer 2026-12-10 (liaison-12 uuids cbab8746, fb863981, 457ffd2f), js-39's rulings: a phone opens the small set
// (plus a mode's extras); the rest open on demand; a × on every tab closes it (keep and hide: the module runs on, one
// instance); the Modules checkbox switched off DESTROYS the panel and takes its tab away, and on brings a new one.
// Each row boots a phone-sized mobile copy of the app in an off-screen iframe (?layout=mobile&layoutPreset=default:
// the param, because the iframe is automation too) and puts both storages back, as the S4 rows do.

const MOBILE_QUERY = 'layout=mobile&mode=default&reset=true&layoutPreset=default';
const PHONE = { width: 390, height: 844, mobile: true };
const mobileOf = (w) => w.panelManager?.mobileLayout ?? null;
const mobileTabs = (w) => [...w.document.querySelectorAll('.mobile-tab-bar .mobile-tab')].map((t) => t.dataset.componentType);
const mobileTab = (w, type) => w.document.querySelector(`.mobile-tab-bar .mobile-tab[data-component-type="${type}"]`);
const qlPanelButton = (w, type) => w.document.querySelector(`.quick-launch-panel .ql-panel[data-component-type="${type}"]`);
const qlDot = (w, type) => qlPanelButton(w, type)?.querySelector('.ql-dot')?.className ?? '';
const childModuleOf = (w, type) => w.centralRegistry?.getAllPanelComponents?.()?.get(type)?.moduleId ?? null;
const childEnabled = (w, moduleId) => w.moduleManagerApi?.getAllModuleStates?.()?.[moduleId]?.enabled === true;
/** Every bus subscription named after `moduleId` (all events). */
const moduleSubscribers = (w, moduleId) => Object.values(w.eventBus?.events ?? {})
    .reduce((n, subs) => n + subs.filter((s) => s.moduleName === moduleId).length, 0);
// The close/reopen/Modules row's panel: outside the small set, and its teardown unsubscribes everything it subscribed
// (measured, frontend-mobile-basics: Modules off → on leaves its count as it was, on mobile and on the desktop alike;
// many panels' counts grow on off → on on BOTH layouts, a pre-existing teardown gap this row does not test).
const CLOSE_ROW_TYPE = 'pathAnalyzerPanel';

/** hostIsFull for either host layout (a `--layout=mobile` run boots the host on the mobile layout: its panels count). */
function hostIsFullAnyLayout(tc) {
    const mobileHost = window.panelManager?.mobileLayout;
    if (!mobileHost || window.goldenLayoutInstance) return hostIsFull(tc);
    const hostChoice = window.G_layoutPresetChoice ?? null;
    tc.reportCondition(`the host (a test mode) booted the full layout (${JSON.stringify(hostChoice)})`,
        hostChoice?.id === 'full' && hostChoice?.reason === 'test-mode');
    const open = [...mobileHost.panels.values()].filter((p) => p.open).length;
    tc.log(`host (mobile): ${open} open panels`);
    tc.reportCondition(`the mobile host opened more panels than the small default (${open} > 10)`, open > 10);
}

async function mobileSmallDefaultBoot(tc) {
    hostIsFullAnyLayout(tc);
    await withChildApp(tc, MOBILE_QUERY,
        (w) => Boolean(mobileOf(w)?.activePanel && qlPanelButton(w, ON_DEMAND_TYPE)),
        async (w) => {
            const m = mobileOf(w);
            tc.reportCondition(`the iframe is on the mobile layout and resolved ?layoutPreset=default (${JSON.stringify(w.G_layoutPresetChoice)})`,
                w.document.body.classList.contains('mobile-layout-active') && w.G_layoutPresetChoice.id === 'default'
                && w.G_layoutPresetChoice.mobile === true);
            const columns = [...Array(m.columnCount).keys()].map((i) => m.openPanelsOf(i));
            tc.log(`mobile open panels per column: ${JSON.stringify(columns)}`);
            tc.reportCondition(`exactly the default panels have a tab, per column and in order (${columns.flat().length})`,
                JSON.stringify(columns) === JSON.stringify(SMALL_DEFAULT_TYPES));
            const created = [...m.panels.entries()].filter(([, p]) => p.instance).map(([t]) => t);
            tc.reportCondition(`only those panels were created (${created.length} instances)`,
                created.length === SMALL_DEFAULT_TYPES.flat().length && created.every((t) => SMALL_DEFAULT_TYPES.flat().includes(t)));
            tc.reportCondition(`the first panel shown is the Console (${m.activePanel})`, m.activePanel === 'clientPanel');
            const bar = mobileTabs(w);
            tc.log(`tab bar: ${bar.join(', ')}`);
            tc.reportCondition('the tab bar shows the middle column\'s three tabs',
                JSON.stringify(bar) === JSON.stringify(SMALL_DEFAULT_TYPES[1]));
            tc.reportCondition('every tab has its × ("Close <title>")', bar.every((t) => {
                const x = mobileTab(w, t)?.querySelector('.mobile-tab-close');
                return x?.textContent === '×' && x.title === `Close ${m.panels.get(t).title}` && x.getAttribute('aria-label') === x.title;
            }));
            tc.reportCondition(`${ON_DEMAND_TYPE} has no tab at boot`, !m.isPanelOpen(ON_DEMAND_TYPE));
            tc.reportCondition(`${ON_DEMAND_TYPE} has no instance at boot`, !m.panels.get(ON_DEMAND_TYPE)?.instance);
            const dotBoot = await tc.pollForCondition(() => qlDot(w, ON_DEMAND_TYPE).includes('ql-running'),
                `Quick Launch's dot for ${ON_DEMAND_TYPE} to read "running (no tab)"`, ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition(`Quick Launch's dot reads "running (no tab)" at boot (${qlDot(w, ON_DEMAND_TYPE)})`, dotBoot);

            const replaysBefore = w.eventBus.stickyReplays.length;
            qlPanelButton(w, ON_DEMAND_TYPE).click();
            const opened = await tc.pollForCondition(() => m.activePanel === ON_DEMAND_TYPE && m.isPanelOpen(ON_DEMAND_TYPE),
                `Quick Launch to open ${ON_DEMAND_TYPE} on the mobile layout`, ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition(`Quick Launch opened ${ON_DEMAND_TYPE} and it is the panel showing`, opened);
            const middle = Math.floor(m.columnCount / 2);
            const tabsNow = mobileTabs(w);
            tc.log(`tab bar after: ${tabsNow.join(', ')}`);
            tc.reportCondition('its tab was built at the end of the middle group, once',
                tabsNow.at(-1) === ON_DEMAND_TYPE && tabsNow.filter((t) => t === ON_DEMAND_TYPE).length === 1
                && m.columnOf(ON_DEMAND_TYPE) === middle && mobileTab(w, ON_DEMAND_TYPE)?.classList.contains('active'));
            const moduleId = childModuleOf(w, ON_DEMAND_TYPE);
            const replays = w.eventBus.stickyReplays.slice(replaysBefore).filter((r) => r.moduleName === moduleId);
            tc.log(`replays to ${moduleId}: ${JSON.stringify(replays)}`);
            tc.reportCondition(`the late panel got the boot setup it missed, once (app:readyForUiDataLoad replayed to ${moduleId})`,
                replays.filter((r) => r.event === 'app:readyForUiDataLoad').length === 1);
            tc.reportCondition('the Events panel rendered its tables (its setup ran)',
                (m.panels.get(ON_DEMAND_TYPE)?.element?.textContent ?? '').length > 200);
            const dotOpen = await tc.pollForCondition(() => qlDot(w, ON_DEMAND_TYPE).includes('ql-open'),
                'Quick Launch\'s dot to read "open"', ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition('Quick Launch\'s dot reads "open"', dotOpen);
        }, PHONE);
    return tc.getOverallResult();
}

async function mobileCloseReopenModulesOff(tc) {
    hostIsFullAnyLayout(tc);
    const type = CLOSE_ROW_TYPE;
    await withChildApp(tc, MOBILE_QUERY,
        (w) => Boolean(mobileOf(w)?.activePanel && qlPanelButton(w, type)),
        async (w) => {
            const m = mobileOf(w);
            const moduleId = childModuleOf(w, type);
            await w.panelManager.ensurePanel(type);
            const first = m.panels.get(type)?.instance;
            const subs = moduleSubscribers(w, moduleId);
            tc.reportCondition(`${type} is open with one instance (${moduleId}: ${subs} bus subscription(s))`,
                m.isPanelOpen(type) && Boolean(first));

            // × : keep and hide.
            const closed = [];
            const unsub = w.eventBus.subscribe('ui:panelManuallyClosed', (p) => closed.push(p?.moduleId), 'tests');
            try {
                mobileTab(w, type).querySelector('.mobile-tab-close').click();
                tc.reportCondition('× took the tab away and showed another panel',
                    !mobileTab(w, type) && !m.isPanelOpen(type) && m.activePanel && m.activePanel !== type);
                tc.reportCondition('× hid the panel; the instance and the module are kept (S2: close ≠ disable)',
                    m.panels.get(type).instance === first && m.panels.get(type).element.style.display === 'none'
                    && childEnabled(w, moduleId));
                tc.reportCondition(`ui:panelManuallyClosed published once for ${moduleId} (${JSON.stringify(closed)})`,
                    closed.length === 1 && closed[0] === moduleId);
            } finally {
                unsub?.();
            }
            const running = await tc.pollForCondition(() => qlDot(w, type).includes('ql-running'),
                'Quick Launch\'s dot to read "running (no tab)"', ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition('Quick Launch\'s dot reads "running (no tab)"', running);

            qlPanelButton(w, type).click();
            const back = await tc.pollForCondition(() => m.isPanelOpen(type) && m.activePanel === type,
                'Quick Launch to reopen the closed panel', ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition('Quick Launch reopened it: the SAME instance, its tab back, no extra subscription',
                back && m.panels.get(type).instance === first && Boolean(mobileTab(w, type))
                && moduleSubscribers(w, moduleId) === subs);

            // The Modules checkbox: off destroys, on brings a new one.
            await w.moduleManagerApi.disableModule(moduleId);
            const gone = await tc.pollForCondition(() => !mobileTab(w, type) && !m.isPanelOpen(type) && !m.panels.get(type).instance,
                'Modules off to take the tab and the instance away', ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition('Modules off removed the tab and destroyed the instance (its element left the page)',
                gone && !first.getRootElement?.()?.isConnected && !childEnabled(w, moduleId));
            tc.log(`after off: ${moduleSubscribers(w, moduleId)} bus subscription(s) for ${moduleId}`);
            let refused = null;
            try {
                await w.panelManager.ensurePanel(type);
            } catch (err) {
                refused = err?.code ?? String(err);
            }
            tc.reportCondition(`a panel request that may not switch modules on is refused, as on the desktop (${refused})`,
                refused === 'MODULE_DISABLED' && !m.isPanelOpen(type));

            await w.moduleManagerApi.enableModule(moduleId);
            const again = await tc.pollForCondition(() => m.isPanelOpen(type) && Boolean(m.panels.get(type).instance),
                'Modules on to bring the panel back', ACTION_TIMEOUT_MS, POLL_MS);
            const second = m.panels.get(type).instance;
            tc.reportCondition('Modules on added a NEW instance with its tab', again && second && second !== first && Boolean(mobileTab(w, type)));
            tc.reportCondition(`as many bus subscriptions after off → on as before, not more (${moduleSubscribers(w, moduleId)} vs ${subs})`,
                moduleSubscribers(w, moduleId) === subs);
        }, PHONE);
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
    ['small-default-layout-boot', 'Small default layout: the plain address opens the default panels; Quick Launch opens the rest',
        'Boots the app in an off-screen iframe with ?layoutPreset=default: exactly the default panels per column, front '
        + 'tabs Quick Launch / Console / Regions; Quick Launch opens Events on demand. The host (a test mode) is on full, '
        + 'and its layout and both storages are unchanged at the end.',
        smallDefaultLayoutBoot],
    ['small-default-loops-mode-boot', 'Small default layout: ?mode=loops opens the set plus Loops, Menu and Loop Stats, and enters loop mode',
        'Boots ?mode=loops&layoutPreset=default+loops in an off-screen iframe: the small set plus Loop Stats (left), Loops '
        + 'and Menu (right), front tabs unchanged, and isLoopModeActive becomes true. Host layout and storages unchanged.',
        loopsModeSmallLayoutBoot],
    ['mobile-small-default-boot', 'Mobile: the phone opens the default panels; Quick Launch adds one late',
        'Boots ?layout=mobile&layoutPreset=default in a phone-sized off-screen iframe: exactly the default panels have a '
        + 'tab (and an instance), per column and in order, the Console shows first, each tab has its ×. Quick Launch '
        + 'opens Events: its tab at the end of the middle group, shown, its boot setup replayed once. Host layout and '
        + 'storages unchanged.',
        mobileSmallDefaultBoot],
    ['mobile-close-reopen-modules-off', 'Mobile: × closes a tab, Quick Launch reopens it, Modules off takes it away',
        'On a phone-sized mobile iframe: × on Path Analyzer hides it (same instance, module enabled, ui:panelManuallyClosed '
        + 'once, Quick Launch dot "running (no tab)"); Quick Launch reopens the same instance; the Modules checkbox off '
        + 'destroys it and removes the tab (a plain request is refused); on adds a new instance with as many bus '
        + 'subscriptions as before. '
        + 'Host layout and storages unchanged.',
        mobileCloseReopenModulesOff],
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
