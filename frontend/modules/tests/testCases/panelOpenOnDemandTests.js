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
import { isMiniStack } from '../../../app/core/miniStacks.js';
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

const DISCOVERY_MODE_KEY = 'moduleSettings.discovery.enableDiscoveryMode';

/**
 * Locations opened late lists each location's item ("Item: …"), as a boot-open one does. The row sets what it needs: a
 * world that places items (Adventure), and Discovery off, which an earlier row's Loop mode may have left on (it shows a
 * location not yet walked to as "???", without its item). It puts back the Discovery override and the world it found.
 */
async function lateLocationsShowItems(tc) {
    const componentType = 'locationsPanel';
    const wasOpen = tabItem(componentType) !== null;
    const undo = [];
    const settings = window.settingsManager;
    const sourceBefore = stateManager.getRawJsonDataSource();
    const discoveryBefore = settings.hasOverride(DISCOVERY_MODE_KEY) ? await settings.getSetting(DISCOVERY_MODE_KEY) : undefined;
    try {
        await tc.loadRulesFromFile(ADVENTURE_RULES);
        await settings.updateSetting(DISCOVERY_MODE_KEY, false, { persist: false });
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
        if (discoveryBefore === undefined) await settings.clearOverride(DISCOVERY_MODE_KEY);
        else await settings.updateSetting(DISCOVERY_MODE_KEY, discoveryBefore, { persist: false });
        // Only a world loaded from a file can be loaded again; any other leaves Adventure on.
        if (typeof sourceBefore === 'string' && /_rules\.json$/.test(sourceBefore)) await tc.loadRulesFromFile(sourceBefore);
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

// ⛓ frontend-mobile-layout-panel (⚖ the maintainer 3822ab60): Mobile Layout is the last panel of the first column.
const SMALL_DEFAULT_TYPES = [
    ['quickLaunchPanel', 'inventoryPanel', 'tutorialPanel', 'mobileLayoutPanel'],
    ['clientPanel', 'regionGraphPanel', 'presetsPanel', 'optionsPanel'],
    ['regionsPanel', 'locationsPanel', 'exitsPanel'],
];
const SMALL_DEFAULT_FRONT = ['quickLaunchPanel', 'clientPanel', 'regionsPanel'];
const ON_DEMAND_TYPE = 'eventsPanel';
/** A panel the small default does not list whose module declares the right column. */
const RIGHT_TYPE = 'flashPanel';
const CHILD_BOOT_TIMEOUT_MS = 45000;

/** [[componentType…] per stack] and the front type per stack, of a GoldenLayout; without the mini strips. */
export function layoutShape(gl) {
    const stacks = (gl?.getAllContentItems?.() ?? []).filter((it) => it.isStack && !isMiniStack(it));
    const typeOf = (it) => it.container?.componentType ?? it.componentType;
    return {
        stacks: stacks.map((s) => s.contentItems.filter((it) => it.isComponent).map(typeOf)),
        front: stacks.map((s) => { const f = s.getActiveComponentItem?.(); return f ? typeOf(f) : null; }),
    };
}

export function snapshotStorage(storage) {
    const out = new Map();
    for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        out.set(k, storage.getItem(k));
    }
    return out;
}

/** Put a storage back to its snapshot; returns the keys it had to fix. */
export function restoreStorage(storage, snap) {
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
export async function withChildApp(tc, query, isBooted, check, { width = 1400, height = 900, mobile = false, prepare = null } = {}) {
    const hostBefore = JSON.stringify(layoutShape(window.goldenLayoutInstance));
    const local = snapshotStorage(localStorage);
    const session = snapshotStorage(sessionStorage);
    // ⛓ frontend-mobile-layout-panel: the row's own storage precondition (after the snapshot, so it is put back too).
    // Without `prepare` nothing changes (slice 1's and S4's rows).
    prepare?.(localStorage);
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
    const small = SMALL_DEFAULT_TYPES.flat().length;
    tc.reportCondition(`the host has more tabs than the small default (${hostTabs} > ${small})`, hostTabs > small);
}

async function smallDefaultLayoutBoot(tc) {
    hostIsFull(tc);
    const qlButton = (w) => w.document.querySelector(`.quick-launch-panel .ql-panel[data-component-type="${ON_DEMAND_TYPE}"]`);
    await withChildApp(tc, 'mode=default&reset=true&layoutPreset=default',
        (w) => layoutShape(w.goldenLayoutInstance).stacks.flat().length >= SMALL_DEFAULT_TYPES.flat().length && qlButton(w),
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


// ---- frontend-firstload-fixes (⚖ the maintainer 2026-12-13, relayed by js-41: "One small fix slice. Also, the
// dungeons panel is only for alttp worlds"; Q1–Q4): `?mode=loops` reaches loop mode on a layout without the Loops tab
// (the loops module opens it), and the Dungeons tab follows the loaded world on a small preset. Each row boots an
// off-screen iframe and puts both storages back, as the S4 rows do.

async function loopsModePlainDefaultBoot(tc) {
    hostIsFull(tc);
    const loopOn = (w) => w.centralRegistry?.getPublicFunction?.('loops', 'isLoopModeActive')?.() === true;
    const tabs = (w) => layoutShape(w.goldenLayoutInstance).stacks.flat();
    await withChildApp(tc, 'mode=loops&reset=true&layoutPreset=default',
        (w) => tabs(w).length >= SMALL_DEFAULT_TYPES.flat().length,
        async (w) => {
            tc.reportCondition(`the iframe resolved ?layoutPreset=default, which has no Loops tab (${JSON.stringify(w.G_layoutPresetChoice)})`,
                w.G_layoutPresetChoice.id === 'default' && w.G_layoutPresetChoice.reason === 'param');
            const opened = await tc.pollForCondition(() => tabs(w).filter((x) => x === 'loopsPanel').length === 1,
                'the loops module to open the Loops tab', ACTION_TIMEOUT_MS * 2, POLL_MS);
            tc.reportCondition('the Loops tab was opened (one tab)', opened);
            const on = await tc.pollForCondition(() => loopOn(w), 'loop mode to be active in the iframe',
                ACTION_TIMEOUT_MS * 2, POLL_MS);
            tc.reportCondition('?mode=loops entered loop mode on the plain default (isLoopModeActive === true)', on);
            const rest = tabs(w).filter((x) => x !== 'loopsPanel');
            tc.reportCondition(`only Loops was added: the other tabs are the default panels (${rest.length})`,
                JSON.stringify([...rest].sort()) === JSON.stringify([...SMALL_DEFAULT_TYPES.flat()].sort()));
        });
    return tc.getOverallResult();
}

const DUNGEONS_TYPE = 'dungeonsPanel';
const ALTTP_RULES = './presets/alttp/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const ADVENTURE_RULES = './presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';

async function dungeonsFollowWorld(tc) {
    hostIsFull(tc);
    const tabs = (w) => layoutShape(w.goldenLayoutInstance).stacks.flat();
    const hasDungeons = (w) => tabs(w).includes(DUNGEONS_TYPE);
    async function load(w, path, label) {
        const rules = await (await fetch(path)).json();
        const before = w.stateManagerProxy.getStaticData?.() ?? null;
        await w.stateManagerProxy.loadRules(rules, { playerId: '1', playerName: 'Player1' }, `firstload-fixes ${label}`);
        const loaded = await tc.pollForCondition(() => {
            const now = w.stateManagerProxy.getStaticData?.() ?? null;
            return now && now !== before && now.game_name === rules.game_name;
        }, `the iframe to load ${label}`, ACTION_TIMEOUT_MS * 2, POLL_MS);
        tc.reportCondition(`the iframe loaded ${label}`, loaded);
    }
    await withChildApp(tc, 'mode=default&reset=true&layoutPreset=default',
        (w) => tabs(w).length >= SMALL_DEFAULT_TYPES.flat().length && Boolean(w.stateManagerProxy?.getStaticData?.()),
        async (w) => {
            await load(w, ADVENTURE_RULES, 'Adventure');
            const absent = await tc.pollForCondition(() => !hasDungeons(w), 'Dungeons to have no tab on Adventure',
                ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition('Adventure (no dungeons in its rules): Dungeons has no tab', absent);
            const frontBefore = layoutShape(w.goldenLayoutInstance).front;
            await load(w, ALTTP_RULES, 'A Link to the Past');
            const present = await tc.pollForCondition(() => tabs(w).filter((x) => x === DUNGEONS_TYPE).length === 1,
                'Dungeons to get a tab on ALttP', ACTION_TIMEOUT_MS * 2, POLL_MS);
            tc.reportCondition('A Link to the Past (dungeons in its rules): Dungeons has one tab', present);
            const frontAfter = layoutShape(w.goldenLayoutInstance).front;
            tc.reportCondition(`no focus steal: the visible tabs are unchanged (${frontAfter.join(' / ')})`,
                JSON.stringify(frontAfter) === JSON.stringify(frontBefore));
            await load(w, ADVENTURE_RULES, 'Adventure again');
            const closed = await tc.pollForCondition(() => !hasDungeons(w), 'Dungeons to be closed on Adventure again',
                ACTION_TIMEOUT_MS * 2, POLL_MS);
            tc.reportCondition('back on Adventure: Dungeons has no tab', closed);
            const enabled = w.moduleManagerApi?.getAllModuleStates?.()?.dungeons?.enabled === true;
            tc.reportCondition('closing the tab left the dungeons module on (close ≠ disable)', enabled);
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

// ⛓ frontend-mobile-layout-panel: the saved arrangement (app/layout/mobileArrangement.js). A row that boots a
// small-preset child sets it itself (`prepare`), inside withChildApp's storage snapshot, so it is put back after.
const ARRANGEMENT_KEY = 'mobileLayout_arrangement';
const storeArrangement = (storage, { groups = null, showClose = false } = {}) =>
    storage.setItem(ARRANGEMENT_KEY, JSON.stringify({ version: 1, groups, showClose }));
const clearArrangement = (storage) => storage.removeItem(ARRANGEMENT_KEY);
const storedArrangement = (w) => {
    try { return JSON.parse(w.localStorage.getItem(ARRANGEMENT_KEY)); } catch { return null; }
};

/** hostIsFull for either host layout (a `--layout=mobile` run boots the host on the mobile layout: its panels count). */
function hostIsFullAnyLayout(tc) {
    const mobileHost = window.panelManager?.mobileLayout;
    if (!mobileHost || window.goldenLayoutInstance) return hostIsFull(tc);
    const hostChoice = window.G_layoutPresetChoice ?? null;
    tc.reportCondition(`the host (a test mode) booted the full layout (${JSON.stringify(hostChoice)})`,
        hostChoice?.id === 'full' && hostChoice?.reason === 'test-mode');
    const open = [...mobileHost.panels.values()].filter((p) => p.open).length;
    tc.log(`host (mobile): ${open} open panels`);
    const small = SMALL_DEFAULT_TYPES.flat().length;
    tc.reportCondition(`the mobile host opened more panels than the small default (${open} > ${small})`, open > small);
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
            // ⛓ frontend-mobile-layout-panel (⚖ the maintainer ebb14898 + 5c0d5f63): no × until the option is on.
            tc.reportCondition('no tab has a × (hidden by default)', bar.length > 0
                && bar.every((t) => !mobileTab(w, t)?.querySelector('.mobile-tab-close')));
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
            const tabsNow = mobileTabs(w);
            tc.log(`tab bar after: ${tabsNow.join(', ')}`);
            tc.reportCondition('its tab was built at the end of the left group (its declared column), once',
                tabsNow.at(-1) === ON_DEMAND_TYPE && tabsNow.filter((t) => t === ON_DEMAND_TYPE).length === 1
                && m.columnOf(ON_DEMAND_TYPE) === 0 && mobileTab(w, ON_DEMAND_TYPE)?.classList.contains('active'));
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

            // ⚖ the maintainer 2026-12-15: a right-column panel opens in the right-hand group (it opened in the middle).
            qlPanelButton(w, RIGHT_TYPE).click();
            const right = await tc.pollForCondition(() => m.activePanel === RIGHT_TYPE && m.isPanelOpen(RIGHT_TYPE),
                `Quick Launch to open ${RIGHT_TYPE} on the mobile layout`, ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition(`Quick Launch opened ${RIGHT_TYPE} and it is the panel showing`, right);
            const rightTabs = mobileTabs(w);
            tc.log(`tab bar after ${RIGHT_TYPE}: ${rightTabs.join(', ')}`);
            tc.reportCondition(`${RIGHT_TYPE}'s tab is at the end of the right-hand group, after its default tabs`,
                m.columnOf(RIGHT_TYPE) === m.columnCount - 1
                && JSON.stringify(rightTabs) === JSON.stringify([...SMALL_DEFAULT_TYPES.at(-1), RIGHT_TYPE]));
        }, { ...PHONE, prepare: clearArrangement });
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
            tc.reportCondition('the × option is on for this row (it clicks the ×)',
                Boolean(mobileTab(w, m.activePanel)?.querySelector('.mobile-tab-close')));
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
        }, { ...PHONE, prepare: (storage) => storeArrangement(storage, { groups: null, showClose: true }) });
    return tc.getOverallResult();
}

// ---- frontend-mobile-layout-panel: the Mobile Layout panel ---------------------------------------------------------
// ⚖ the maintainer 2026-12-10/11 (liaison uuids 3822ab60, cbab8746, a6381ff3, fb863981 Q2, ebb14898 + 5c0d5f63, 5ec189a4,
// 79813004): groups and order by ↑ ↓ ← →, the × option (off by default), Reset after a confirm, edited from the
// desktop too. Each row boots its own child app and sets the saved arrangement itself (`prepare`); withChildApp puts
// both storages back.
const ML_TYPE = 'mobileLayoutPanel';
const mlRoot = (w) => w.document.querySelector(`.mobile-layout-panel`);
const mlItem = (w, type) => mlRoot(w)?.querySelector(`.mlp-item[data-component-type="${type}"]`) ?? null;
const mlButton = (w, cls) => mlRoot(w)?.querySelector(`.${cls}`) ?? null;
const mlGroups = (w) => [...(mlRoot(w)?.querySelectorAll('.mlp-group') ?? [])]
    .map((g) => [...g.querySelectorAll('.mlp-item')].map((i) => i.dataset.componentType));
const anyClose = (w) => Boolean(w.document.querySelector('.mobile-tab-bar .mobile-tab-close'));
const openColumns = (m) => [...Array(m.columnCount).keys()].map((i) => m.openPanelsOf(i));

/** Open the Mobile Layout panel through Quick Launch and wait for its groups to be drawn. */
async function openMobileLayoutPanel(tc, w, m) {
    qlPanelButton(w, ML_TYPE).click();
    const shown = await tc.pollForCondition(() => m.activePanel === ML_TYPE && mlItem(w, 'quickLaunchPanel'),
        'Quick Launch to show the Mobile Layout panel with its groups', ACTION_TIMEOUT_MS, POLL_MS);
    tc.reportCondition('Quick Launch showed the Mobile Layout panel, its groups drawn', Boolean(shown));
    return Boolean(shown);
}

async function mobileLayoutPanelOpens(tc) {
    hostIsFullAnyLayout(tc);
    await withChildApp(tc, MOBILE_QUERY, (w) => Boolean(mobileOf(w)?.activePanel && qlPanelButton(w, ML_TYPE)),
        async (w) => {
            const m = mobileOf(w);
            tc.reportCondition('Mobile Layout has a tab at boot: the last of the first group',
                m.isPanelOpen(ML_TYPE) && m.columnOf(ML_TYPE) === 0 && m.openPanelsOf(0).at(-1) === ML_TYPE);
            if (!await openMobileLayoutPanel(tc, w, m)) return;
            tc.log(`panel groups: ${JSON.stringify(mlGroups(w))}`);
            tc.reportCondition('it shows the small default\'s three groups, in order',
                JSON.stringify(mlGroups(w)) === JSON.stringify(SMALL_DEFAULT_TYPES));
            tc.reportCondition('its help line and no desktop note (a phone)',
                mlButton(w, 'mlp-help')?.textContent === 'Select a panel, then move it with the arrows.'
                && mlButton(w, 'mlp-desktop')?.hidden === true);
            tc.reportCondition('Groups: 3; the × option off; the arrows off with nothing selected',
                mlButton(w, 'mlp-count-select')?.value === '3' && mlButton(w, 'mlp-show-close-input')?.checked === false
                && [...mlRoot(w).querySelectorAll('.mlp-move')].every((b) => b.disabled));
            tc.reportCondition('nothing was saved by opening it', w.localStorage.getItem(ARRANGEMENT_KEY) === null);
        }, { ...PHONE, prepare: clearArrangement });
    return tc.getOverallResult();
}

async function mobileLayoutMoveReflected(tc) {
    hostIsFullAnyLayout(tc);
    await withChildApp(tc, MOBILE_QUERY, (w) => Boolean(mobileOf(w)?.activePanel && qlPanelButton(w, ML_TYPE)),
        async (w) => {
            const m = mobileOf(w);
            if (!await openMobileLayoutPanel(tc, w, m)) return;
            const instances = new Map([...m.panels].map(([t, p]) => [t, p.instance]));
            // Inventory → the next group (its end), at once.
            mlItem(w, 'inventoryPanel').click();
            mlButton(w, 'mlp-move-right').click();
            const moved = await tc.pollForCondition(() => m.columnOf('inventoryPanel') === 1,
                'the live layout to put Inventory in group 2', ACTION_TIMEOUT_MS, POLL_MS);
            tc.log(`open per group: ${JSON.stringify(openColumns(m))}`);
            tc.reportCondition('→ moved Inventory to the end of group 2 on the live tabs, no reload',
                moved && m.openPanelsOf(1).at(-1) === 'inventoryPanel' && !m.openPanelsOf(0).includes('inventoryPanel'));
            tc.reportCondition('the saved arrangement has it there',
                JSON.stringify(storedArrangement(w)?.groups?.[1]?.slice(-1)) === '["inventoryPanel"]');
            tc.reportCondition('the Mobile Layout panel is still the one showing, its group\'s tabs in the bar',
                m.activePanel === ML_TYPE && JSON.stringify(mobileTabs(w)) === JSON.stringify(m.openPanelsOf(0)));
            // The panel itself → the next group: the bar follows it.
            mlItem(w, ML_TYPE).click();
            mlButton(w, 'mlp-move-right').click();
            const followed = await tc.pollForCondition(() => m.columnOf(ML_TYPE) === 1 && m.currentColumn === 1,
                'the tab bar to follow the panel to group 2', ACTION_TIMEOUT_MS, POLL_MS);
            const bar = mobileTabs(w);
            tc.log(`tab bar: ${bar.join(', ')}`);
            tc.reportCondition('the tab bar shows group 2, ending Inventory, Mobile Layout; the panel still showing',
                followed && m.activePanel === ML_TYPE && JSON.stringify(bar.slice(-2)) === JSON.stringify(['inventoryPanel', ML_TYPE])
                && mobileTab(w, ML_TYPE)?.classList.contains('active'));
            tc.reportCondition('no panel was created or destroyed by the moves',
                [...m.panels].every(([t, p]) => p.instance === instances.get(t)));
        }, { ...PHONE, prepare: clearArrangement });
    return tc.getOverallResult();
}

async function mobileLayoutCloseOption(tc) {
    hostIsFullAnyLayout(tc);
    await withChildApp(tc, MOBILE_QUERY, (w) => Boolean(mobileOf(w)?.activePanel && qlPanelButton(w, ML_TYPE)),
        async (w) => {
            const m = mobileOf(w);
            tc.reportCondition('the × is hidden by default (no tab renders one)', mobileTabs(w).length > 0 && !anyClose(w));
            if (!await openMobileLayoutPanel(tc, w, m)) return;
            const box = mlButton(w, 'mlp-show-close-input');
            tc.reportCondition('the option reads "Show close (×) on tabs", off',
                box?.parentNode?.textContent?.trim() === 'Show close (×) on tabs' && box.checked === false);
            box.click();
            const on = await tc.pollForCondition(() => mobileTabs(w).every((t) => mobileTab(w, t)?.querySelector('.mobile-tab-close')),
                'every tab to show its ×', ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition('on: every tab has its × ("Close <title>") at once', on && mobileTabs(w).every((t) => {
                const x = mobileTab(w, t).querySelector('.mobile-tab-close');
                return x.textContent === '×' && x.title === `Close ${m.panels.get(t).title}`;
            }));
            tc.reportCondition('saved: the × on, no groups saved (the default keeps deciding)',
                storedArrangement(w)?.showClose === true && storedArrangement(w)?.groups === null);
            box.click();
            const off = await tc.pollForCondition(() => !anyClose(w), 'the × to go again', ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition('off again: no ×', off && storedArrangement(w)?.showClose === false);
        }, { ...PHONE, prepare: clearArrangement });
    return tc.getOverallResult();
}

const RESET_ROW_GROUPS = [['clientPanel', 'quickLaunchPanel', ML_TYPE], ['regionsPanel', 'inventoryPanel']];
/**
 * The default panels that save does not list, per group of the two: each joins its declared column's group (⚖ the
 * maintainer 2026-12-15), and the small default lists every panel in its declared column. Left → the first group;
 * middle and right → the second (of two groups, the middle is the last).
 */
const RESET_ROW_UNLISTED = [SMALL_DEFAULT_TYPES[0], [...SMALL_DEFAULT_TYPES[1], ...SMALL_DEFAULT_TYPES[2]]]
    .map((types) => types.filter((t) => !RESET_ROW_GROUPS.flat().includes(t)));

async function mobileLayoutReset(tc) {
    hostIsFullAnyLayout(tc);
    await withChildApp(tc, MOBILE_QUERY, (w) => Boolean(mobileOf(w)?.activePanel && qlPanelButton(w, ML_TYPE)),
        async (w) => {
            const m = mobileOf(w);
            tc.log(`boot groups: ${JSON.stringify(openColumns(m))}`);
            const booted = openColumns(m);
            tc.reportCondition('the boot took the saved two groups: the saved panels first in each, in the saved order',
                m.columnCount === 2 && RESET_ROW_GROUPS.every((g, i) => JSON.stringify(booted[i].slice(0, g.length)) === JSON.stringify(g)));
            tc.reportCondition('each open panel the save does not list is after them, in its declared column\'s group',
                RESET_ROW_UNLISTED.every((types) => types.length > 0)
                && RESET_ROW_GROUPS.every((g, i) => JSON.stringify(booted[i].slice(g.length).sort())
                    === JSON.stringify([...RESET_ROW_UNLISTED[i]].sort())));
            if (!await openMobileLayoutPanel(tc, w, m)) return;
            const before = w.localStorage.getItem(ARRANGEMENT_KEY);
            mlButton(w, 'mlp-reset').click();
            const confirm = mlButton(w, 'mlp-reset-confirm');
            tc.reportCondition('Reset asks first, with the approved text; nothing changed yet',
                confirm && !confirm.hidden && confirm.querySelector('.mlp-reset-confirm-text')?.textContent
                === 'Reset the mobile arrangement and the mini panels to the default? Your changes will be lost. The close (×) setting is kept.'
                && w.localStorage.getItem(ARRANGEMENT_KEY) === before && m.columnCount === 2);
            mlButton(w, 'mlp-reset-no').click();
            tc.reportCondition('Cancel changes nothing', confirm.hidden && w.localStorage.getItem(ARRANGEMENT_KEY) === before
                && m.columnCount === 2);
            mlButton(w, 'mlp-reset').click();
            mlButton(w, 'mlp-reset-yes').click();
            const reset = await tc.pollForCondition(() => m.columnCount === 3, 'the live layout to take the default groups',
                ACTION_TIMEOUT_MS, POLL_MS);
            tc.log(`after reset: ${JSON.stringify(openColumns(m))}`);
            tc.reportCondition('Reset: the small default\'s groups and order on the live tabs',
                reset && JSON.stringify(openColumns(m)) === JSON.stringify(SMALL_DEFAULT_TYPES));
            tc.reportCondition('saved: no groups, the × setting kept (on)',
                storedArrangement(w)?.groups === null && storedArrangement(w)?.showClose === true);
            tc.reportCondition('the panel shows the default groups, the confirm gone',
                JSON.stringify(mlGroups(w)) === JSON.stringify(SMALL_DEFAULT_TYPES) && confirm.hidden);
        }, { ...PHONE, prepare: (storage) => storeArrangement(storage, { groups: RESET_ROW_GROUPS, showClose: true }) });
    return tc.getOverallResult();
}

async function mobileLayoutDesktopEdit(tc) {
    hostIsFullAnyLayout(tc);
    const desktopQuery = 'mode=default&reset=true&layoutPreset=default';
    await withChildApp(tc, desktopQuery,
        (w) => Boolean(w.goldenLayoutInstance && mlItem(w, 'inventoryPanel')),
        async (w) => {
            const shapeBefore = JSON.stringify(layoutShape(w.goldenLayoutInstance));
            tc.reportCondition('the desktop small default has Mobile Layout last in its first column',
                layoutShape(w.goldenLayoutInstance).stacks[0]?.at(-1) === ML_TYPE);
            const note = mlButton(w, 'mlp-desktop');
            tc.reportCondition('the desktop note shows (this browser only)', note && !note.hidden
                && note.textContent.startsWith('You are using the desktop layout. Changes are saved in this browser only'));
            mlItem(w, 'inventoryPanel').click();
            mlButton(w, 'mlp-move-right').click();
            const saved = storedArrangement(w);
            tc.log(`saved: ${JSON.stringify(saved)}`);
            tc.reportCondition('a move edits the saved arrangement',
                saved?.groups?.[1]?.at(-1) === 'inventoryPanel' && !saved.groups[0].includes('inventoryPanel'));
            tc.reportCondition('nothing on the desktop layout moved', JSON.stringify(layoutShape(w.goldenLayoutInstance)) === shapeBefore);
            const link = mlButton(w, 'mlp-open-mobile');
            const url = link ? new URL(link.href) : null;
            tc.reportCondition('"Open mobile view": a new tab, layout=mobile, the other parameters kept',
                link?.textContent === 'Open mobile view' && link.target === '_blank' && url?.searchParams.get('layout') === 'mobile'
                && url.searchParams.get('mode') === 'default' && url.searchParams.get('layoutPreset') === 'default');
            // The link's address, booted: the mobile layout with the arrangement just saved.
            const linkQuery = url ? url.search.replace(/^\?/, '').replace(/&?bundled=[^&]*/, '') : '';
            await withChildApp(tc, linkQuery, (w2) => Boolean(mobileOf(w2)?.activePanel),
                async (w2) => {
                    const m2 = mobileOf(w2);
                    tc.log(`mobile view groups: ${JSON.stringify(openColumns(m2))}`);
                    tc.reportCondition('the link opens the mobile view, with Inventory where the desktop put it',
                        w2.document.body.classList.contains('mobile-layout-active') && m2.columnOf('inventoryPanel') === 1
                        && m2.openPanelsOf(1).at(-1) === 'inventoryPanel');
                }, PHONE);
        }, { prepare: clearArrangement });
    return tc.getOverallResult();
}

// ---- procgen-lab-split: the two Procgen Labs on a phone --------------------------------------------------------------
// ⚖ the maintainer 2026-12-14 (uuids e5d08213, 6452452f): "Seedling Procgen Lab" and "Maze Procgen Lab" as two panels,
// both available in the mobile layout. Before the split they were ONE panel type: the phone had one "Procgen Lab" tab
// (the maze), Quick Launch one card, and a Seedling room's Edit ▸ could not open its lab on a phone at all.
const PROCGEN_LABS = Object.freeze([
    { type: 'mazeProcgenLabPanel', title: 'Maze Procgen Lab', substrate: 'maze', page: 'modules/mazeRoom/lab.html' },
    { type: 'seedlingProcgenLabPanel', title: 'Seedling Procgen Lab', substrate: 'seedling', page: 'modules/seedlingDemo/watch.html' },
]);
const labRootOf = (m, type) => m.panels.get(type)?.element?.querySelector?.('.procgen-lab-root') ?? null;

async function mobileProcgenLabsTwoEntries(tc) {
    hostIsFullAnyLayout(tc);
    await withChildApp(tc, MOBILE_QUERY,
        (w) => Boolean(mobileOf(w)?.activePanel && PROCGEN_LABS.every((l) => qlPanelButton(w, l.type))),
        async (w) => {
            const m = mobileOf(w);
            tc.reportCondition('neither lab has a tab at boot (the small default has none)',
                PROCGEN_LABS.every((l) => !m.isPanelOpen(l.type)));
            tc.reportCondition('⛔ there is no single "procgenLabPanel" any more', !childModuleOf(w, 'procgenLabPanel'));
            // Quick Launch: one card per lab, under its own name, and each opens ITS lab.
            for (const lab of PROCGEN_LABS) {
                const card = qlPanelButton(w, lab.type);
                tc.reportCondition(`Quick Launch has a "${lab.title}" card`, (card?.textContent ?? '').includes(lab.title));
                card.click();
                const opened = await tc.pollForCondition(
                    () => m.activePanel === lab.type && labRootOf(m, lab.type),
                    `Quick Launch to open the ${lab.title} on the phone`, ACTION_TIMEOUT_MS, POLL_MS);
                const root = labRootOf(m, lab.type);
                const src = root?.querySelector('iframe')?.getAttribute('src') ?? '';
                tc.log(`${lab.type}: substrate=${root?.dataset?.substrate} src=${src}`);
                tc.reportCondition(`…it opened the ${lab.title}, showing the ${lab.substrate} page (${src.split('?')[0]})`,
                    Boolean(opened) && root.dataset.substrate === lab.substrate && src.includes(lab.page));
                tc.reportCondition(`…its tab is labelled "${lab.title}"`,
                    (mobileTab(w, lab.type)?.querySelector('.mobile-tab-label')?.textContent ?? '') === lab.title);
            }
            tc.reportCondition('two lab tabs, in the right group (their declared column), each once',
                PROCGEN_LABS.every((l) => m.columnOf(l.type) === m.columnCount - 1
                    && m.openPanelsOf(m.columnOf(l.type)).filter((t) => t === l.type).length === 1));
            // Mobile Layout lists both, under their names.
            if (!await openMobileLayoutPanel(tc, w, m)) return;
            for (const lab of PROCGEN_LABS) {
                const row = mlItem(w, lab.type)?.querySelector('.mlp-item-title')?.textContent ?? null;
                tc.reportCondition(`Mobile Layout lists the ${lab.title} (${JSON.stringify(row)})`, row === lab.title);
            }
            // A Seedling room's Edit ▸: `regionEditors.ensureRoomEditorHost` calls enableModule on THAT page's lab
            // module (unit-pinned in regionEditors.test.js). The same call here, on a phone, with the lab's tab closed.
            const seedling = PROCGEN_LABS[1];
            const first = m.panels.get(seedling.type)?.instance;
            m.closePanel(seedling.type); // what the tab's × does
            tc.reportCondition('premise: the Seedling lab has no tab', !m.isPanelOpen(seedling.type));
            await w.moduleManagerApi.enableModule(childModuleOf(w, seedling.type));
            const back = await tc.pollForCondition(
                () => m.isPanelOpen(seedling.type) && m.activePanel === seedling.type
                    && labRootOf(m, seedling.type)?.dataset?.substrate === 'seedling',
                'the Edit ▸ call to show the Seedling lab on the phone', ACTION_TIMEOUT_MS, POLL_MS);
            tc.reportCondition('⛓ the Edit ▸ call opened the SEEDLING lab on the phone, and it is the panel showing',
                Boolean(back));
            tc.log(`same instance as before the close: ${m.panels.get(seedling.type)?.instance === first}`);
        }, { ...PHONE, prepare: clearArrangement });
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
    ['firstload-loops-mode-plain-default', 'First load: ?mode=loops on the plain default opens Loops and enters loop mode',
        'Boots ?mode=loops&layoutPreset=default (no Loops tab) in an off-screen iframe: the loops module opens the Loops '
        + 'tab, and only it, and isLoopModeActive becomes true. Host layout and storages unchanged.',
        loopsModePlainDefaultBoot],
    ['firstload-dungeons-follow-world', 'First load: the Dungeons tab follows the world (ALttP only)',
        'Boots ?layoutPreset=default in an off-screen iframe and loads Adventure (no Dungeons tab), A Link to the Past '
        + '(Dungeons opens, the visible tabs unchanged) and Adventure again (Dungeons closed, the module still on). Host '
        + 'layout and storages unchanged.',
        dungeonsFollowWorld],
    ['mobile-small-default-boot', 'Mobile: the phone opens the default panels; Quick Launch adds one late',
        'Boots ?layout=mobile&layoutPreset=default in a phone-sized off-screen iframe: exactly the default panels have a '
        + 'tab (and an instance), per column and in order, the Console shows first, each tab has its ×. Quick Launch '
        + 'opens Events: its tab at the end of the left group, shown, its boot setup replayed once; then the '
        + 'Flash Panel: its tab at the end of the right group. Host layout and '
        + 'storages unchanged.',
        mobileSmallDefaultBoot],
    ['mobile-close-reopen-modules-off', 'Mobile: × closes a tab, Quick Launch reopens it, Modules off takes it away',
        'On a phone-sized mobile iframe: × on Path Analyzer hides it (same instance, module enabled, ui:panelManuallyClosed '
        + 'once, Quick Launch dot "running (no tab)"); Quick Launch reopens the same instance; the Modules checkbox off '
        + 'destroys it and removes the tab (a plain request is refused); on adds a new instance with as many bus '
        + 'subscriptions as before. '
        + 'Host layout and storages unchanged.',
        mobileCloseReopenModulesOff],
    ['mobile-layout-panel-opens', 'Mobile Layout: Quick Launch shows the panel with the default groups',
        'On a phone-sized mobile iframe with no saved arrangement: Mobile Layout is the last tab of the first group; '
        + 'Quick Launch shows it with the small default\'s three groups, Groups 3, the × option off, the arrows off. '
        + 'Host layout and storages unchanged.',
        mobileLayoutPanelOpens],
    ['mobile-layout-move-reflected', 'Mobile Layout: a move re-groups the live tabs at once',
        'On a phone-sized mobile iframe: → moves Inventory to the end of group 2 on the live tabs and in the saved '
        + 'arrangement; moving the panel itself, the tab bar follows it and it stays shown; no panel created or destroyed. '
        + 'Host layout and storages unchanged.',
        mobileLayoutMoveReflected],
    ['mobile-layout-close-option', 'Mobile Layout: the × on tabs is hidden by default and shown when the option is on',
        'On a phone-sized mobile iframe: no tab has a × at boot; "Show close (×) on tabs" on puts one on every tab at once '
        + '(saved, no groups saved); off removes them. Host layout and storages unchanged.',
        mobileLayoutCloseOption],
    ['mobile-layout-reset', 'Mobile Layout: Reset asks first, then restores the default groups',
        'On a phone-sized mobile iframe booted with a saved two-group arrangement: Reset shows the confirm and changes '
        + 'nothing; Cancel changes nothing; the confirm\'s Reset puts the small default\'s groups on the live tabs and '
        + 'keeps the × setting. Host layout and storages unchanged.',
        mobileLayoutReset],
    ['mobile-layout-desktop-edit', 'Mobile Layout: on the desktop it edits the saved arrangement; the link opens the mobile view',
        'On a desktop iframe (small default): the panel is last in the first column; a move saves the arrangement and '
        + 'moves nothing on the desktop layout; "Open mobile view" is a new-tab link with layout=mobile and the other '
        + 'parameters; booted, that address shows the mobile layout with the move. Host layout and storages unchanged.',
        mobileLayoutDesktopEdit],
    ['mobile-procgen-labs-two-entries', 'Mobile: the Maze and Seedling Procgen Labs are two panels, each with its own entry',
        'On a phone-sized mobile iframe (small default): Quick Launch has a "Maze Procgen Lab" and a "Seedling Procgen '
        + 'Lab" card and each opens its own lab page under a tab of that name; Mobile Layout lists both; with the '
        + 'Seedling lab\'s tab closed, the Edit ▸ call (enable that lab\'s module) shows the Seedling lab. Host layout '
        + 'and storages unchanged.',
        mobileProcgenLabsTwoEntries],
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
