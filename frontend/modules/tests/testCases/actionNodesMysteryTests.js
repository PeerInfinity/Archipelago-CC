/**
 * In-app rows for the mystery page's bridge in an ActionNodes world (AN-MYST-1): the committed The Same Monday preset,
 * whose `slot_data.mystery` the ActionNodes compiler writes from the graph's mystery link.
 *
 * Every row SETS the state it expects and puts it back: it sets the Mystery Game page address (a session-only
 * setting), enables the module (its panel opens) and loads the preset, which the panel then frames; it closes the
 * panel it opened. They run with no server, so they read the HOST's side of the protocol (what the page is sent); the
 * real page waits for a connected state before it shows anything. Every name and id comes from the loaded world.
 *
 * - `an-mystery-bridge-papers-loop` frames the REAL page (this app's copy of the game): it asks with the world's
 *   version (the pin holds in the running app), and each state carries `loop` (the runtime's loop number) and the
 *   papers held (a visit's item, by `items`).
 * - `an-mystery-goal-by-page` (AN-MYST-2; renamed from AN-MYST-1's `an-mystery-goal-pending`; ⚖ Robert 2026-11-26
 *   Q1 "Page questions only", Q2 the bot uses the page's own solver) frames the REAL page and lets the Playback Bot
 *   play the world in Loop mode: the bot's glue asks the page's careful reader for the goal question once its papers
 *   are held (`botSolvePace` instant, set and restored by the row), the page solves it in its own save, its
 *   `questionSolved` checks the goal question's location, and Victory is reached ONLY through it — the goal location is
 *   never checked before the page's questionSolved.
 * The page keeps a save of its own per game (`-world-ap-` keys, on this origin): a row starts with none and puts back
 * what was there (as mysteryPlaybackBotTests.js does), so a rerun never starts on a solved timeline.
 */

import { registerTest } from '../testRegistry.js';
import stateManagerProxySingleton from '../../stateManager/stateManagerProxySingleton.js';
import settingsManager from '../../../app/core/settingsManager.js';
import panelManager from '../../../app/core/panelManager.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getActionNodesRuntime } from '../../actionNodes/actionNodesRuntime.js';
import { HISTORY_STORAGE_PREFIX } from '../../actionNodes/historyStore.js';
import { BOT_SOLVE_PACE_SETTING, DEFAULT_PAGE_URL, PAGE_URL_SETTING } from '../../mysteryArchipelago/mysteryPage.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { getSphereStateSingleton } from '../../sphereState/singleton.js';
import { startAppBotTestSpeed } from '../botTestSpeed.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';


const RULES = './presets/action_nodes_same_monday/AP_1/AP_1_rules.json';
const MODULE_ID = 'mysteryArchipelago';
const PANEL_COMPONENT = 'mysteryPanel';
const P = '1';
const TIMEOUT_MS = 15000;
const POLL_MS = 50;

const gs = () => getGameStateSingleton();
const runtime = () => getActionNodesRuntime();
const last = (list) => list[list.length - 1];
const panelIsOpen = () => !!document.querySelector('.mystery-panel-container');
const checkedNow = () => new Set(stateManagerProxySingleton.getSnapshot()?.checkedLocations ?? []);
/** Remove the mystery page's per-game saves from localStorage, and return what they held (mysteryPlaybackBotTests.js). */
function takePageSaves() {
    const taken = [];
    try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.includes('-world-ap-')) { taken.push([k, localStorage.getItem(k)]); localStorage.removeItem(k); }
        }
    } catch { /* no storage: nothing saved */ }
    return taken;
}
const pageSolveStatus = () => centralRegistry.getPublicFunction?.('actionNodes', 'getPageSolveStatus')?.() ?? { failed: [], asking: [] };
const clearHistory = (graphId) => {
    try {
        for (const key of Object.keys(localStorage)) {
            if (key.startsWith(HISTORY_STORAGE_PREFIX) && key.includes(graphId)) localStorage.removeItem(key);
        }
    } catch { /* no storage */ }
};

/** The loop state this row sets: Instant, no auto restart, an empty queue at the loop's start. Returns the restore. */
function freshQueue() {
    const ls = loopStateSingleton;
    const saved = { instant: ls.instantMode, autoRestart: ls.autoRestartQueue, noReset: gs().noManaDepletionReset };
    ls.clearQueue();
    ls.instantMode = true;
    ls.setAutoRestartQueue?.(false);
    gs().noManaDepletionReset = false;
    ls._resetLoop();
    return () => {
        ls.stopProcessing?.();
        ls.instantMode = saved.instant;
        ls.setAutoRestartQueue?.(saved.autoRestart);
        gs().noManaDepletionReset = saved.noReset;
        gs().clearPath();
        gs().setLoopModeActive(false);
    };
}

/**
 * Point the page address, enable the module, load the preset; resolve to `{rules, block, mystery, panel}` or null
 * (a failed condition is already reported). `seen` collects the bus's mystery events.
 */
async function openOnSameMonday(tc, pageUrl) {
    const rules = await (await fetch(RULES, { cache: 'no-store' })).json();
    const block = rules.action_nodes[P];
    clearHistory(block.graph_id);
    await settingsManager.updateSetting(PAGE_URL_SETTING, pageUrl, { persist: false });
    await window.moduleManagerApi.enableModule(MODULE_ID);
    const panel = await tc.pollForValue(() => document.querySelector('.mystery-panel-container')?.mysteryPanelUI ?? null,
        'the Mystery Game panel', TIMEOUT_MS, POLL_MS);
    tc.reportCondition('enabling the module opens the Mystery Game panel', !!panel);
    if (!panel) return null;
    await tc.loadRulesFromFile(RULES);
    await tc.stateManager.pingWorker('after-rules-load', TIMEOUT_MS);
    const loaded = await tc.pollForCondition(
        () => runtime().isLoaded() && runtime().model.block.graph_id === block.graph_id && gs()?.isLoopModeActive === true,
        `the runtime holds ${block.graph_id} and loop mode is on`, 8000, 100);
    tc.reportCondition(`the runtime holds ${block.graph_id} and loop mode is on`, !!loaded);
    const staticData = stateManagerProxySingleton.getStaticData();
    const mystery = staticData?.world?.[String(staticData?.playerId ?? P)]?.slot_data?.mystery;
    tc.reportCondition('the loaded ActionNodes world carries slot_data.mystery', typeof mystery?.story === 'string');
    if (!loaded || !mystery) return null;
    const framed = await tc.pollForCondition(() => String(panel.wantedUrl ?? '').includes(`case=${mystery.case}`),
        'the panel frames the world\'s case', TIMEOUT_MS, POLL_MS);
    tc.reportCondition(`the panel framed ${panel.wantedUrl}`, framed);
    return framed ? { rules, block, mystery, panel } : null;
}

async function closeUp(panelWasOpen, pageBefore, graphId) {
    await settingsManager.updateSetting(PAGE_URL_SETTING, pageBefore, { persist: false });
    if (!panelWasOpen) await panelManager.destroyPanelByComponentType(PANEL_COMPONENT);
    if (graphId) clearHistory(graphId);
}

function subscribeMystery(tc) {
    const seen = { requests: [], states: [], refusals: [], solved: [] };
    const handlers = {
        'mystery:questionSolved': (data) => seen.solved.push(data),
        'mystery:requestState': (data) => seen.requests.push(data),
        'mystery:state': (data) => seen.states.push(data),
        'mystery:refused': (data) => seen.refusals.push(data),
    };
    for (const [event, handler] of Object.entries(handlers)) tc.eventBus.subscribe(event, handler);
    seen.stop = () => { for (const [event, handler] of Object.entries(handlers)) tc.eventBus.unsubscribe?.(event, handler); };
    return seen;
}

// ─── 1. The framed real page gets papers and loop ───────────────────────────

async function papersAndLoop(tc) {
    const panelWasOpen = panelIsOpen();
    const pageBefore = await settingsManager.getSetting(PAGE_URL_SETTING);
    const seen = subscribeMystery(tc);
    let graphId = null;
    let restore = () => {};
    try {
        const opened = await openOnSameMonday(tc, DEFAULT_PAGE_URL);
        if (!opened) return tc.getOverallResult();
        const { rules, block, mystery } = opened;
        graphId = block.graph_id;
        const asked = await tc.pollForCondition(() => seen.requests.length > 0 && seen.states.length > 0,
            'the game\'s page asked and a state went back', TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the game\'s page asked for the state and was answered', asked);
        if (!asked) return tc.getOverallResult();
        tc.assertEqual('the page asked for the world\'s story', mystery.story, seen.requests[0].story);
        tc.assertEqual('the page\'s version of the case is the world\'s (the pin holds)', mystery.version, seen.requests[0].version);
        tc.assertEqual('nothing was refused', 0, seen.refusals.length);
        tc.assertEqual('the first state is loop 1', 1, last(seen.states).loop);
        tc.assertEqual('no paper is held at the start', '[]', JSON.stringify(last(seen.states).papers));

        // One visit from the start: its check brings the item placed there; when that item is a paper, the state holds it.
        restore = freshQueue();
        const payloads = Object.fromEntries(Object.entries(rules.preset_sidecars[P]).map(([k, v]) => [k, v.playable_payload]));
        const locations = Object.values(rules.regions[P]).flatMap((r) => r.locations);
        const itemAt = (locationName) => locations.find((l) => l.name === locationName)?.item?.name;
        const [visitId, visit] = Object.entries(payloads).find(([, p]) => p.kind === 'check'
            && !Object.keys(p.requires?.stats ?? {}).length && p.after.some((s) => s.includes(block.start))
            && mystery.items[itemAt(p.location)] !== undefined);
        const paper = mystery.items[itemAt(visit.location)];
        tc.reportCondition(`a visit one hop from the start holds a paper (${visit.name} → ${paper})`, !!paper);
        gs().updatePath(visitId, `${block.start} -> ${visitId}`, block.start);
        gs().addCustomAction('act', { nodeId: visitId, label: visit.name, regionName: visitId });
        loopStateSingleton.startProcessing();
        const ran = await tc.pollForCondition(() => !loopStateSingleton.isProcessing, 'the queue ran', TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the queue ran to its end', !!ran);
        const held = await tc.pollForCondition(() => (last(seen.states)?.papers ?? []).includes(paper),
            `the state holds the paper ${paper}`, TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`after ${visit.name} the page is sent the paper ${paper} (by slot_data.mystery.items)`, held);
        tc.assertEqual('still loop 1 after the visit', 1, last(seen.states).loop);

        // A loop reset after a loop with progress: the runtime numbers the next loop, and the state says so.
        loopStateSingleton._resetLoop();
        const day2 = await tc.pollForCondition(() => last(seen.states)?.loop === 2, 'the state says loop 2', TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`after a loop reset the state carries loop 2 (runtime loopNumber ${runtime().loopNumber})`, day2);
        tc.reportCondition('the paper is still held on day 2', (last(seen.states)?.papers ?? []).includes(paper));
        tc.reportCondition(`every state carried an integer loop ≥ 1 (${seen.states.length} states)`,
            seen.states.every((s) => Number.isInteger(s.loop) && s.loop >= 1));
        tc.assertEqual('nothing was refused at the end', 0, seen.refusals.length);
    } finally {
        restore();
        seen.stop();
        await closeUp(panelWasOpen, pageBefore, graphId);
    }
    return tc.getOverallResult();
}

// ─── 2. The goal is the page's question: the bot plays to Victory through the page ─────

async function goalByPage(tc) {
    // A page framed by a row before holds its timeline in memory: start with the panel closed.
    const panelWasOpen = panelIsOpen();
    if (panelWasOpen) await panelManager.destroyPanelByComponentType(PANEL_COMPONENT);
    const savesBefore = takePageSaves();
    const pageBefore = await settingsManager.getSetting(PAGE_URL_SETTING);
    const paceBefore = await settingsManager.getSetting(BOT_SOLVE_PACE_SETTING, 'visible');
    const seen = subscribeMystery(tc);
    const asks = [];
    const statuses = [];
    const onAsk = (d) => asks.push(d);
    const onStatus = (d) => statuses.push(d);
    tc.eventBus.subscribe('mystery:autoSolve', onAsk);
    tc.eventBus.subscribe('mystery:autoSolveStatus', onStatus);
    let graphId = null;
    let restore = () => {};
    let bot = null;
    let restoreSpeed = async () => {};
    let early = null;
    let onSnap = null;
    try {
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        const botPanel = await tc.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
        bot = botPanel?.getBot?.() ?? null;
        tc.reportCondition('bot reachable', !!bot);
        if (!bot) return tc.getOverallResult();
        bot.reset();
        // The CI pace: the page solves in one burst (the walk keeps the default, visible).
        await settingsManager.updateSetting(BOT_SOLVE_PACE_SETTING, 'instant', { persist: false });
        const opened = await openOnSameMonday(tc, DEFAULT_PAGE_URL);
        if (!opened) return tc.getOverallResult();
        const { rules, block, mystery } = opened;
        graphId = block.graph_id;
        const [goalLocation] = Object.entries(mystery.locations).find(([, q]) => q === mystery.goal) ?? [];
        tc.reportCondition(`the world names the goal question's location (${goalLocation})`, !!goalLocation);
        const asked = await tc.pollForCondition(() => seen.requests.length > 0 && seen.states.length > 0,
            'the game\'s page asked and a state went back', TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the game\'s page asked for the state and was answered', asked);
        if (!asked || !goalLocation) return tc.getOverallResult();
        tc.assertEqual(`the goal (${goalLocation}) is unchecked at the start`, false, checkedNow().has(goalLocation));

        // ⛔ The goal may be checked ONLY after the page's questionSolved: watch every snapshot.
        onSnap = () => {
            if (!early && checkedNow().has(goalLocation) && !seen.solved.some((x) => x.questionId === mystery.goal)) {
                early = `the goal was checked with no questionSolved from the page (${seen.solved.length} received)`;
            }
        };
        tc.eventBus.subscribe('stateManager:snapshotUpdated', onSnap);

        await getSphereStateSingleton().loadSphereLog('embedded:actionNodesSameMonday',
            (rules.sphere_log ?? []).map((e) => JSON.stringify(e)).join('\n'));
        bot.refresh();
        restore = freshQueue();
        gs().setLoopModeActive(true);
        restoreSpeed = await startAppBotTestSpeed();
        await bot.play();
        // Bounded: finished, or a named failure of the page's solve, or the timeout.
        const ended = await tc.pollForCondition(
            () => (bot.getStatus() || '').startsWith('finished') || pageSolveStatus().failed.length > 0,
            'the bot finishes the world, or the page\'s solve fails by name', 120000, 200);
        const failed = pageSolveStatus().failed;
        tc.reportCondition(`the page's solve did not fail (${JSON.stringify(failed)})`, failed.length === 0);
        tc.reportCondition(`the bot finished (status: "${bot.getStatus()}")`, !!ended && (bot.getStatus() || '').startsWith('finished'));
        tc.reportCondition(`the page sent questionSolved for ${mystery.goal}`, seen.solved.some((x) => x.questionId === mystery.goal && x.story === mystery.story));
        tc.assertEqual(`the goal (${goalLocation}) is checked`, true, checkedNow().has(goalLocation));
        tc.reportCondition(`⛔ the goal was reached only through the page${early ? `: ${early}` : ''}`, !early);
        const inventory = stateManagerProxySingleton.getSnapshot()?.inventory ?? {};
        tc.reportCondition(`Victory is held (${inventory.Victory ?? 0})`, (inventory.Victory ?? 0) > 0);
        tc.reportCondition(`the bot asked the page for ${mystery.goal} by name, in one burst (${JSON.stringify(asks)})`,
            asks.some((a) => a.question === mystery.goal && a.story === mystery.story && a.instant === true));
        tc.reportCondition(`the page said running, then done (${statuses.map((x) => x.state).join(',')})`,
            statuses.some((x) => x.state === 'running') && statuses.some((x) => x.state === 'done'));
        const solved = await tc.pollForCondition(() => (last(seen.states)?.solved ?? []).includes(mystery.goal),
            `the state lists ${mystery.goal} as solved`, TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`the state lists ${mystery.goal} as solved (so the page stops re-sending it)`, solved);
        tc.assertEqual('nothing was refused', 0, seen.refusals.length);
        tc.log(`loops run: ${bot.getLoopRunner?.()?.getLoopCount?.() ?? '?'}`);
    } finally {
        bot?.stop();
        await restoreSpeed();
        restore();
        if (onSnap) tc.eventBus.unsubscribe?.('stateManager:snapshotUpdated', onSnap);
        tc.eventBus.unsubscribe?.('mystery:autoSolve', onAsk);
        tc.eventBus.unsubscribe?.('mystery:autoSolveStatus', onStatus);
        seen.stop();
        await settingsManager.updateSetting(BOT_SOLVE_PACE_SETTING, paceBefore, { persist: false });
        await closeUp(false, pageBefore, graphId);
        if (panelIsOpen()) await panelManager.destroyPanelByComponentType(PANEL_COMPONENT);
        takePageSaves();
        try { for (const [k, v] of savesBefore) localStorage.setItem(k, v); } catch { /* no storage */ }
        if (panelWasOpen) await window.moduleManagerApi?.enableModule?.(MODULE_ID);
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'an-mystery-bridge-papers-loop',
    name: 'ActionNodes mystery bridge: The Same Monday\'s page gets the papers held and the loop',
    description: 'AN-MYST-1: enables the Mystery Game module at its default address (this app\'s copy of the game) and loads '
        + 'the committed The Same Monday preset: the game\'s page asks with the world\'s version, every state carries loop 1, a '
        + 'visit\'s paper arrives in the state by slot_data.mystery.items, and after a loop reset the state says loop 2.',
    testFunction: papersAndLoop,
    category: 'ActionNodes',
    enabled: false,
});

registerTest({
    id: 'an-mystery-goal-by-page',
    name: 'ActionNodes mystery goal: the Playback Bot plays The Same Monday to Victory through the page\'s own solver',
    description: 'AN-MYST-2 (renamed from an-mystery-goal-pending): with the real Mystery Game page framed, the Playback Bot '
        + 'plays The Same Monday in Loop mode; once the goal question\'s papers are held it asks the page\'s careful reader '
        + 'for it by name (botSolvePace instant), the page\'s questionSolved checks the goal question\'s location, and '
        + 'Victory is reached only through the page.',
    testFunction: goalByPage,
    category: 'Playback Bot',
    enabled: false,
});
