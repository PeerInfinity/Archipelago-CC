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
 * - `an-mystery-goal-by-page` (AN-MYST-2; renamed from AN-MYST-1's `an-mystery-goal-pending`; ⚖ the maintainer 2026-11-26
 *   Q1 "Page questions only", Q2 the bot uses the page's own solver) frames the REAL page and lets the Playback Bot
 *   play the world in Loop mode: the bot's glue asks the page's careful reader for the goal question once its papers
 *   are held (`botSolvePace` instant, set and restored by the row), the page solves it in its own save, its
 *   `questionSolved` checks the goal question's location, and Victory is reached ONLY through it — the goal location is
 *   never checked before the page's questionSolved.
 * - `an-mystery-question-by-page` and `an-mystery-solve-failed-ends-run` (AN-MYST-3; ⚖ the maintainer 2026-11-28, the pool
 *   decision "Real item + hidden marker" and "a real 'failed' state when the page's solve fails") load a FIXTURE world
 *   compiled in the page (actionNodes/fixtures/mysteryQuestionCases.js; no committed visits case has a second
 *   question): The Same Monday's graph, with the case's real question declared as a question OTHER than the goal, and
 *   a fixture goal that requires it — a question the case does not have, so the real page answers it `failed`, the
 *   host's one honest way to force a page failure (mystery-template-forms; mpa-2's form (a)). The first row's two
 *   halves are named apart: the page solves the real question, which checks its location and brings the POOL item
 *   the fill put there and its `Solved:` event; then the bot asks for the fixture goal (never before), the page fails it
 *   by name, and the Loops run ENDS as failed (`failed — …`, `playbackBot:loopRunFailed`). The second row's fixture goal
 *   needs nothing, so it is asked at once and the run ends failed once the visits are done.
 * The page keeps a save of its own per game (`-world-ap-` keys, on this origin): a row starts with none and puts back
 * what was there (as mysteryPlaybackBotTests.js does), so a rerun never starts on a solved timeline.
 */

import { registerTest } from '../testRegistry.js';
import stateManagerProxySingleton from '../../stateManager/stateManagerProxySingleton.js';
import { getLastRawJsonData } from '../../stateManager/index.js';
import settingsManager from '../../../app/core/settingsManager.js';
import panelManager from '../../../app/core/panelManager.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getActionNodesRuntime } from '../../actionNodes/actionNodesRuntime.js';
import { HISTORY_STORAGE_PREFIXES } from '../../actionNodes/historyStore.js';
import { BOT_SOLVE_PACE_SETTING, DEFAULT_PAGE_URL, PAGE_URL_SETTING } from '../../mysteryArchipelago/mysteryPage.js';
import { getActivePanel } from '../../playbackBot/index.js';
import { getSphereStateSingleton } from '../../sphereState/singleton.js';
import { startAppBotTestSpeed } from '../botTestSpeed.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { compileActionGraph } from '../../actionNodes/actionGraphCompiler.js';
import { caseLogicOf } from '../../actionNodes/mysteryCaseLogic.js';
import { MYSTERY_CASE_REGION, mysterySolvedNameOf } from '../../actionNodes/actionGraph.js';
import { FIXTURE_GOAL_ID, failingGoalCase, pageQuestionCase } from '../../actionNodes/fixtures/mysteryQuestionCases.js';
import { LOOP_RUN_FAILED_EVENT } from '../../playbackBot/loopModeRunner.js';
import { planHasNothingToEarn } from '../../actionNodes/actionNodesLibrary.js';
import { ACTION_COMPLETED_EVENT, ACT_ACTION, WAIT_ACTION } from '../../shared/procgen/loopCustomActions.js';
import { caseDataForHost, firstLoopMismatches, firstLoopsFromBus, foreignStates, pageForHost } from '../../actionNodes/fixtures/mysteryFirstLoops.js';
import { exitPath } from '../../actionNodes/fixtures/exitPath.js';
import { exemptObservations, skippedVisitsVerdict } from '../../actionNodes/fixtures/skippedVisits.js';
import { whereYouAreText } from '../../actionNodes/regionWords.js';
import { poolAmountOf } from '../../actionNodes/actionModel.js';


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
            if (HISTORY_STORAGE_PREFIXES.some((p) => key.startsWith(p)) && key.includes(graphId)) localStorage.removeItem(key);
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
async function openOnSameMonday(tc, pageUrl, { fixtureRules = null, rulesPath = RULES, asThePicker = false } = {}) {
    const rules = fixtureRules ?? await (await fetch(rulesPath, { cache: 'no-store' })).json();
    const block = rules.action_nodes[P];
    clearHistory(block.graph_id);
    await settingsManager.updateSetting(PAGE_URL_SETTING, pageUrl, { persist: false });
    await window.moduleManagerApi.enableModule(MODULE_ID);
    const panel = await tc.pollForValue(() => document.querySelector('.mystery-panel-container')?.mysteryPanelUI ?? null,
        'the Mystery Game panel', TIMEOUT_MS, POLL_MS);
    tc.reportCondition('enabling the module opens the Mystery Game panel', !!panel);
    if (!panel) return null;
    if (fixtureRules) {
        // The in-memory load (actionNodesTests.js loadFixture): a fixture compiled in the page, not a preset.
        const loadedEvt = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: fixtureRules, selectedPlayerId: P, sourceName: `an-mystery-fixture-${block.graph_id}` }, 'tests');
        await loadedEvt;
    } else if (asThePicker) {
        // AN-REGIONS-2: a committed preset loaded as the preset picker loads it (`files:jsonLoaded`), so the raw rules
        // every raw-only reader takes (`getLastRawJsonData`: the sidecars the Region Graph boxes regions by) are this
        // world's; `loadRulesFromFile` moves the static data only, leaving them the boot world's.
        const loadedEvt = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: P, sourceName: rulesPath }, 'presets');
        await loadedEvt;
        tc.reportCondition(`the raw rules are this world's (getLastRawJsonData: ${getLastRawJsonData()?.rawJsonData?.action_nodes?.[P]?.graph_id})`,
            getLastRawJsonData()?.rawJsonData === rules);
    } else {
        await tc.loadRulesFromFile(rulesPath);
    }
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

/**
 * AN-NOONBELL-1: the page of `story` asked, and the last state went back about it. A row subscribes before it frames its
 * page, so `seen` can also hold the previous case's requests and states (the page drops another story's state:
 * mystery-clue-game ui/bridge.js); a bare "anything arrived" gate is met by those.
 */
const askedAbout = (seen, story) => seen.requests.some((r) => r?.story === story)
    && seen.states.length > 0 && foreignStates([last(seen.states)], story).length === 0;

/** A NON-failing log line naming the states of another story that `seen` collected (dropped by the page and the pin). */
function logForeignStates(t, seen, story, where) {
    const foreign = foreignStates(seen.states, story);
    if (foreign.length) {
        t.log(`${where}: ${foreign.length} state(s) of another story dropped (the page drops them too): ${
            foreign.map((x) => `${x.story} L${x.loop} papers [${(x.papers ?? []).join(',')}]`).join('; ')}`);
    }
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
        const asked = await tc.pollForCondition(() => askedAbout(seen, mystery.story),
            `the game's page asked about ${mystery.story} and a state of it went back`, TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the game\'s page asked for the state and was answered', asked);
        if (!asked) return tc.getOverallResult();
        logForeignStates(tc, seen, mystery.story, 'papers and loop');
        tc.assertEqual('the page asked for the world\'s story', mystery.story, last(seen.requests).story);
        tc.assertEqual('the page\'s version of the case is the world\'s (the pin holds)', mystery.version, last(seen.requests).version);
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
        // The queue begins at the declared start (the Menu), as every Loops queue does.
        const menu = gs().startRegions[0];
        gs().updatePath(block.start, `${menu} -> ${block.start}`, menu);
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
        const asked = await tc.pollForCondition(() => askedAbout(seen, mystery.story),
            `the game's page asked about ${mystery.story} and a state of it went back`, TIMEOUT_MS, POLL_MS);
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

// ─── 3. AN-MYST-3: a question other than the goal, solved by the page; then a forced page failure ends the run ──

const SAME_MONDAY_GRAPH = './modules/actionNodes/graphs/same-monday.json';

/** Compile a fixture of fixtures/mysteryQuestionCases.js over The Same Monday and the case's pinned export. */
async function compileFixture(make) {
    const graph = await (await fetch(SAME_MONDAY_GRAPH, { cache: 'no-store' })).json();
    const visits = await (await fetch(`./modules/mystery-clue-game/${graph.mystery.case}/visits.json`, { cache: 'no-store' })).json();
    const fixture = make(graph, visits);
    return { ...fixture, rules: compileActionGraph(fixture.graph, { seed: 1, caseLogic: caseLogicOf(fixture.visits) }).rules };
}

/**
 * Frame the real page, load the fixture world (`make`, a fixture of mysteryQuestionCases.js) or a committed preset
 * (`{preset: <rules path>}`, AN-MYST-4), let the bot play it in Loop mode until its run ends; `check` reads the record.
 * Sets and puts back what goalByPage does. The snapshot watcher records, besides each question's check order:
 * ⛔ a question checked with no questionSolved (`early`), and (AN-MYST-4) ⛔ a node gated on a solved question
 * (`requires.solved`) checked while that question's `Solved:` event was not held (`gatedEarly`).
 * AN-REC-6: with `{preset, afterOneLoop}`, the bot first plays ONE loop (its Step) and stops; `afterOneLoop` reads the
 * page while no loop can move; then the bot plays on to the end as without it.
 */
async function botPlaysFixture(tc, make, check) {
    const panelWasOpen = panelIsOpen();
    if (panelWasOpen) await panelManager.destroyPanelByComponentType(PANEL_COMPONENT);
    const savesBefore = takePageSaves();
    const pageBefore = await settingsManager.getSetting(PAGE_URL_SETTING);
    const paceBefore = await settingsManager.getSetting(BOT_SOLVE_PACE_SETTING, 'visible');
    const seen = subscribeMystery(tc);
    const record = { asks: [], statuses: [], runFailed: [], checkedAt: new Map(), early: [], events: [], gatedAt: new Map(), gatedEarly: [], rolls: [] };
    let n = 0;
    const onAsk = (d) => { record.asks.push({ ...d, at: n += 1 }); };
    const onStatus = (d) => { record.statuses.push(d); };
    const onRunFailed = (d) => { record.runFailed.push(d); };
    tc.eventBus.subscribe('mystery:autoSolve', onAsk);
    tc.eventBus.subscribe('mystery:autoSolveStatus', onStatus);
    tc.eventBus.subscribe(LOOP_RUN_FAILED_EVENT, onRunFailed);
    let graphId = null;
    let restore = () => {};
    let bot = null;
    let restoreSpeed = async () => {};
    let onSnap = null;
    let unwrapRoll = () => {};
    try {
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        const botPanel = await tc.pollForValue(() => getActivePanel(), 'playback bot panel instance', 5000, 100);
        bot = botPanel?.getBot?.() ?? null;
        tc.reportCondition('bot reachable', !!bot);
        if (!bot) return tc.getOverallResult();
        bot.reset();
        await settingsManager.updateSetting(BOT_SOLVE_PACE_SETTING, 'instant', { persist: false });
        const preset = typeof make === 'object' && make?.preset ? make.preset : null;
        const { rules } = preset ? { rules: await (await fetch(preset, { cache: 'no-store' })).json() } : await compileFixture(make);
        graphId = rules.action_nodes[P].graph_id;
        const opened = await openOnSameMonday(tc, DEFAULT_PAGE_URL, preset ? { rulesPath: preset, asThePicker: !!make.asThePicker } : { fixtureRules: rules });
        if (!opened) return tc.getOverallResult();
        const { mystery } = opened;
        const asked = await tc.pollForCondition(() => askedAbout(seen, mystery.story),
            `the game's page asked about ${mystery.story} and a state of it went back`, TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the game\'s page asked for the state and was answered', asked);
        if (!asked) return tc.getOverallResult();
        // ⛔ A question's location may be checked ONLY after the page's questionSolved for it: watch every snapshot.
        const questionOf = new Map(Object.entries(mystery.locations));
        // AN-MYST-4: each node location gated on a solved question → the `Solved:` event names it waits on (world data).
        const gates = new Map(Object.values(rules.preset_sidecars[P]).map((sc) => sc.playable_payload)
            .filter((pl) => pl?.location && pl.requires?.solved)
            .map((pl) => [pl.location, Object.values(pl.requires.solved).map((q) => mysterySolvedNameOf(q.name))]));
        onSnap = () => {
            const snap = stateManagerProxySingleton.getSnapshot();
            for (const loc of checkedNow()) {
                if (gates.has(loc) && !record.gatedAt.has(loc)) {
                    record.gatedAt.set(loc, n += 1);
                    const missing = gates.get(loc).filter((ev) => !((snap?.inventory?.[ev] ?? 0) > 0));
                    if (missing.length) record.gatedEarly.push(`${loc} (without ${missing.join(', ')})`);
                }
                if (!questionOf.has(loc) || record.checkedAt.has(loc)) continue;
                record.checkedAt.set(loc, n += 1);
                if (!seen.solved.some((x) => x.questionId === questionOf.get(loc))) record.early.push(loc);
            }
        };
        tc.eventBus.subscribe('stateManager:snapshotUpdated', onSnap);
        await getSphereStateSingleton().loadSphereLog(`embedded:${graphId}`, (rules.sphere_log ?? []).map((e) => JSON.stringify(e)).join('\n'));
        bot.refresh();
        restore = freshQueue();
        // AN-MYST-5: every loop the runner ROLLS, read at the roll itself (it restarts the queue from the start; the
        // plan it rolls is its last plan): the plan's kind, what it earns, and the page requests in flight when it was
        // made (`pageAsking`, stamped by withPageGlue). Exact, not timed.
        const ls = loopStateSingleton;
        const restartFromStart = ls.restartFromStart;
        ls.restartFromStart = function wrapped(...args) {
            const runner = bot.getLoopRunner?.();
            const plan = runner?.getLastPlan?.();
            if (plan) {
                record.rolls.push({ loop: runner.getLoopCount?.(), kind: plan.kind, earns: [...(plan.earns ?? [])],
                    nothing: planHasNothingToEarn(plan), asking: [...(plan.pageAsking ?? [])] });
            }
            return restartFromStart.apply(this, args);
        };
        unwrapRoll = () => { if (ls.restartFromStart.name === 'wrapped') ls.restartFromStart = restartFromStart; };
        gs().setLoopModeActive(true);
        restoreSpeed = await startAppBotTestSpeed();
        if (typeof make?.afterOneLoop === 'function') {
            await bot.step();
            const stepped = await tc.pollForCondition(() => !bot.getLoopRunner?.()?.isActive?.(),
                'the bot\'s one stepped loop ends', 60000, 100);
            tc.reportCondition(`the bot stepped one loop and stopped (status: "${bot.getStatus()}")`, !!stepped);
            await make.afterOneLoop({ tc, rules, mystery, seen });
        }
        await bot.play();
        const ended = await tc.pollForCondition(() => /^(finished|failed)/.test(bot.getStatus() || ''),
            'the bot\'s run ends (finished or failed)', 120000, 200);
        tc.reportCondition(`the bot's run ended (status: "${bot.getStatus()}")`, !!ended);
        onSnap();
        await check({ tc, rules, mystery, seen, record, bot, inventory: stateManagerProxySingleton.getSnapshot()?.inventory ?? {} });
        tc.reportCondition(`⛔ no question was checked without the page's questionSolved${record.early.length ? `: ${record.early.join(', ')}` : ''}`,
            record.early.length === 0);
        tc.reportCondition(`⛔ no node waiting on a solved question was visited before its "Solved:" event${record.gatedEarly.length ? `: ${record.gatedEarly.join('; ')}` : ''}`,
            record.gatedEarly.length === 0);
        tc.assertEqual('nothing was refused', 0, seen.refusals.length);
    } finally {
        bot?.stop();
        unwrapRoll();
        await restoreSpeed();
        restore();
        if (onSnap) tc.eventBus.unsubscribe?.('stateManager:snapshotUpdated', onSnap);
        tc.eventBus.unsubscribe?.('mystery:autoSolve', onAsk);
        tc.eventBus.unsubscribe?.('mystery:autoSolveStatus', onStatus);
        tc.eventBus.unsubscribe?.(LOOP_RUN_FAILED_EVENT, onRunFailed);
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

/** The run ended as failed, by name, on the fixture goal: status, the run-failed event, nothing more asked. */
function reportForcedFailure(tc, { rules, mystery, record, bot, inventory }, half) {
    const goalLocation = Object.entries(mystery.locations).find(([, q]) => q === FIXTURE_GOAL_ID)?.[0];
    const status = bot.getStatus() || '';
    const pageWhy = `no question ${FIXTURE_GOAL_ID} in this case`;
    tc.reportCondition(`${half}: the bot asked the page for the fixture goal by name (${JSON.stringify(record.asks.map((a) => a.question))})`,
        record.asks.some((a) => a.question === FIXTURE_GOAL_ID && a.story === mystery.story));
    tc.reportCondition(`${half}: the page answered it failed ("${pageWhy}")`,
        record.statuses.some((x) => x.question === FIXTURE_GOAL_ID && x.state === 'failed' && x.failed?.why === pageWhy));
    tc.reportCondition(`${half}: the run ENDED as failed, naming the question and the page's why (status: "${status}")`,
        status.startsWith('failed — ') && status.includes(goalLocation) && status.includes(pageWhy));
    tc.reportCondition(`${half}: not read as finished, and the bot is no longer running`, !status.startsWith('finished') && !bot.getLoopRunner?.()?.isActive?.());
    tc.reportCondition(`${half}: ${LOOP_RUN_FAILED_EVENT} reported it once, by name (${JSON.stringify(record.runFailed)})`,
        record.runFailed.length === 1 && String(record.runFailed[0].reason).includes(pageWhy)
        && record.runFailed[0].pageFailure?.question === FIXTURE_GOAL_ID);
    tc.reportCondition(`${half}: the failed question was asked once, never again`, record.asks.filter((a) => a.question === FIXTURE_GOAL_ID).length === 1);
    tc.assertEqual(`${half}: the fixture goal (${goalLocation}) is unchecked`, false, checkedNow().has(goalLocation));
    tc.reportCondition(`${half}: Victory is not held`, !(inventory.Victory > 0));
    tc.log(`loops run: ${bot.getLoopRunner?.()?.getLoopCount?.() ?? '?'}; status: ${status}; rules goal ${rules.action_nodes[P].goal}`);
}

async function questionByPage(tc) {
    return botPlaysFixture(tc, pageQuestionCase, async ({ tc: t, rules, mystery, seen, record, bot, inventory }) => {
        const realQ = Object.values(mystery.locations).find((q) => q !== FIXTURE_GOAL_ID);
        const realLoc = Object.entries(mystery.locations).find(([, q]) => q === realQ)?.[0];
        const goalLocation = Object.entries(mystery.locations).find(([, q]) => q === FIXTURE_GOAL_ID)?.[0];
        const caseLocs = rules.regions[P][MYSTERY_CASE_REGION].locations;
        const poolItem = caseLocs.find((l) => l.name === realLoc)?.item?.name;
        // Half 1: the page solves a question OTHER than the goal, and it is a real check.
        const H1 = 'non-goal half';
        t.reportCondition(`${H1}: the world's real question (${realQ}) is not the goal, and its location holds a pool item (${poolItem})`,
            !!realQ && mystery.goal === FIXTURE_GOAL_ID && !!poolItem && poolItem !== 'Victory');
        t.reportCondition(`${H1}: the bot asked the page for ${realQ} by name, in one burst`,
            record.asks.some((a) => a.question === realQ && a.story === mystery.story && a.instant === true));
        t.reportCondition(`${H1}: the page sent questionSolved for ${realQ}`, seen.solved.some((x) => x.questionId === realQ && x.story === mystery.story));
        t.assertEqual(`${H1}: its location (${realLoc}) is checked`, true, checkedNow().has(realLoc));
        const holding = Object.values(rules.regions[P]).flatMap((r) => r.locations)
            .filter((l) => l.item?.name === poolItem && checkedNow().has(l.name)).length;
        t.reportCondition(`${H1}: its pool item ${poolItem} was received (held ${inventory[poolItem] ?? 0}, ${holding} checked location(s) hold it)`,
            (inventory[poolItem] ?? 0) >= holding && holding >= 1);
        const solvedName = mysterySolvedNameOf(realLoc);
        t.reportCondition(`${H1}: its "${solvedName}" event was collected`, (inventory[solvedName] ?? 0) === 1);
        // ⛔ The negative: the question that requires it was never asked before its check arrived.
        const firstGoalAsk = record.asks.find((a) => a.question === FIXTURE_GOAL_ID)?.at ?? Infinity;
        t.reportCondition(`${H1}: ⛔ the goal (which requires ${realQ}) was not asked before ${realQ}'s check (ask #${firstGoalAsk}, check #${record.checkedAt.get(realLoc)})`,
            record.checkedAt.has(realLoc) && firstGoalAsk > record.checkedAt.get(realLoc));
        t.reportCondition(`${H1}: the state lists ${realQ} as solved`, (last(seen.states)?.solved ?? []).includes(realQ));
        // Half 2: the fixture goal is a question the case does not have — the page fails it, and the run ends failed.
        reportForcedFailure(t, { rules, mystery, record, bot, inventory }, 'forced-failure half');
        t.log(`goal location ${goalLocation}`);
    });
}

async function solveFailedEndsRun(tc) {
    return botPlaysFixture(tc, (graph) => failingGoalCase(graph), async (ctx) => {
        reportForcedFailure(ctx.tc, ctx, 'failed end');
    });
}

// ─── 4. AN-MYST-4: a real case with a `requires` chain, played to Victory through the page ──────────────

const POLL_RULES = './presets/action_nodes_before_the_poll/AP_1/AP_1_rules.json';

/**
 * The committed Before the Poll preset, played by the bot through the real page: every question is solved by the page
 * in `requires` order (each asked only once the questions it requires are checked; each checked only after the
 * questions it requires), each question other than the goal brings its pool item, and Victory comes only through the
 * page. Every id and name comes from the loaded world (the Case payload's questions and their `requires`).
 */
async function pollByPage(tc) {
    return botPlaysFixture(tc, { preset: POLL_RULES }, async ({ tc: t, rules, mystery, seen, record, bot, inventory }) => {
        const caseQs = Object.values(rules.preset_sidecars[P]).map((sc) => sc.playable_payload)
            .find((pl) => pl?.kind === 'case')?.questions ?? [];
        const locOf = new Map(caseQs.map((q) => [q.question, q.location]));
        const status = bot.getStatus() || '';
        t.reportCondition(`the world has a question that requires another (${caseQs.map((q) => `${q.question}←[${q.ways.flatMap((w) => w.requires).join(',')}]`).join(' ')})`,
            caseQs.some((q) => q.ways.some((w) => w.requires.length)));
        t.reportCondition(`the bot finished (status: "${status}")`, status.startsWith('finished'));
        for (const q of caseQs) {
            const loc = q.location;
            t.reportCondition(`the page sent questionSolved for ${q.question}`, seen.solved.some((x) => x.questionId === q.question && x.story === mystery.story));
            t.assertEqual(`${q.question}'s location (${loc}) is checked`, true, checkedNow().has(loc));
            for (const r of new Set(q.ways.flatMap((w) => w.requires))) {
                // ⛔ never checked before what it requires, and never asked before what it requires was checked.
                const mine = record.checkedAt.get(loc);
                const theirs = record.checkedAt.get(locOf.get(r));
                t.reportCondition(`⛔ ${q.question} was checked after ${r} (check #${theirs} < #${mine})`, theirs !== undefined && mine > theirs);
                const firstAsk = record.asks.find((a) => a.question === q.question)?.at;
                t.reportCondition(`⛔ ${q.question} was not asked before ${r}'s check (ask #${firstAsk ?? '—'}, check #${theirs})`,
                    firstAsk === undefined || firstAsk > theirs);
            }
            if (q.goal) continue;
            const poolItem = rules.regions[P][MYSTERY_CASE_REGION].locations.find((l) => l.name === loc)?.item?.name;
            t.reportCondition(`${q.question}'s pool item ${poolItem} was received (held ${inventory[poolItem] ?? 0})`,
                !!poolItem && poolItem !== 'Victory' && (inventory[poolItem] ?? 0) >= 1);
        }
        const goalLoc = locOf.get(mystery.goal);
        t.reportCondition(`Victory is held (${inventory.Victory ?? 0}), its question ${mystery.goal} checked through the page`,
            (inventory.Victory ?? 0) > 0 && checkedNow().has(goalLoc));
        t.reportCondition(`every gated node was visited (${[...record.gatedAt.keys()].join(', ')})`, record.gatedAt.size > 0);
        t.reportCondition(`nothing failed on the page (${JSON.stringify(pageSolveStatus().failed)})`, pageSolveStatus().failed.length === 0);
        t.reportCondition(`the state lists every question as solved`, caseQs.every((q) => (last(seen.states)?.solved ?? []).includes(q.question)));
        // ⛔ AN-MYST-5: no loop that earns nothing was rolled while a page request was in flight (the hold), and every
        // roll was seen (one per loop run).
        const loopsRun = bot.getLoopRunner?.()?.getLoopCount?.() ?? -1;
        const rolledWhileAsking = record.rolls.filter((r) => r.nothing && r.asking.length);
        t.reportCondition(`⛔ no loop with nothing to earn rolled while the page was asked${rolledWhileAsking.length
            ? `: ${rolledWhileAsking.map((r) => `loop ${r.loop} (${r.kind}, asking ${r.asking.join(',')})`).join('; ')}` : ''}`,
        rolledWhileAsking.length === 0);
        t.reportCondition(`every loop roll was seen (${record.rolls.length} rolls, ${loopsRun} loops run)`, record.rolls.length === loopsRun);
        t.log(`rolls: ${record.rolls.map((r) => `${r.loop}:${r.kind}${r.earns.length ? `+${r.earns.length}` : ''}${r.asking.length ? `[asking ${r.asking.join(',')}]` : ''}`).join(' ')}`);
        t.log(`loops run: ${bot.getLoopRunner?.()?.getLoopCount?.() ?? '?'}; asks: ${record.asks.map((a) => `${a.question}#${a.at}`).join(' ')}; `
            + `checks: ${[...record.checkedAt].map(([l, k]) => `${l}#${k}`).join(' ')}`);
    });
}

// ─── 5. AN-REC-3: a typed world — the record of every loop, as the page reads it ──────────────

const NOON_BELL_RULES = './presets/action_nodes_noon_bell/AP_1/AP_1_rules.json';
// AN-REC-5: the second typed world, the same row over its own preset.
const CLOSING_FILM_RULES = './presets/action_nodes_closing_film/AP_1/AP_1_rules.json';
// AN-REGIONS-2: the third, the first with regions.
const LAST_TIDE_RULES = './presets/action_nodes_last_tide/AP_1/AP_1_rules.json';
// AN-COUNTTEN-1: the fourth, timed in half hours, with effects and a learnt box, and no regions.
const COUNT_AT_TEN_RULES = './presets/action_nodes_count_at_ten/AP_1/AP_1_rules.json';
const RESET_EVENTS = ['gameState:loopReset', 'loopState:loopReset'];
const pageWindow = () => {
    for (const frame of document.querySelectorAll('.mystery-panel-container iframe')) {
        try { if (frame.contentWindow?.__loops) return frame.contentWindow; } catch { /* another origin: not ours */ }
    }
    return null;
};

/**
 * The loops as this row saw them on the bus, apart from the runtime: each `loop:actionCompleted` (an act, or a wait
 * with its units) in the loop it came in, a loop ending at a reset that follows something done (the runtime's own
 * numbering: a reset with nothing done starts no new loop). Each act's `at` is then worked out from the WORLD: the
 * time spent this loop (waits and the node times of the acts before it).
 */
function watchLoops(tc) {
    const loops = [[]];
    const onDone = (d) => {
        // AN-EXITS-1: a move is an act on its exit node (`params.exit`), kept apart from the visits.
        if (d?.actionName === ACT_ACTION && d.params?.exit) last(loops).push({ move: d.params.exit, maxMana: gs()?.getMaxMana?.() });
        else if (d?.actionName === ACT_ACTION) last(loops).push({ act: d.params?.nodeId ?? d.regionName, maxMana: gs()?.getMaxMana?.() });
        else if (d?.actionName === WAIT_ACTION) last(loops).push({ wait: Number(d.params?.units ?? 0) });
    };
    const onReset = () => { if (last(loops).length) loops.push([]); };
    // AN-REC-6: the host's loop when each question was first asked of the page, and when its questionSolved came.
    const askedIn = new Map();
    const solvedIn = new Map();
    const onAsk = (d) => { if (d?.question && !askedIn.has(d.question)) askedIn.set(d.question, runtime().loopNumber); };
    const onSolved = (d) => { if (d?.questionId && !solvedIn.has(d.questionId)) solvedIn.set(d.questionId, runtime().loopNumber); };
    tc.eventBus.subscribe(ACTION_COMPLETED_EVENT, onDone);
    for (const e of RESET_EVENTS) tc.eventBus.subscribe(e, onReset);
    tc.eventBus.subscribe('mystery:autoSolve', onAsk);
    tc.eventBus.subscribe('mystery:questionSolved', onSolved);
    return {
        loops,
        askedIn,
        solvedIn,
        stop: () => {
            tc.eventBus.unsubscribe?.(ACTION_COMPLETED_EVENT, onDone);
            for (const e of RESET_EVENTS) tc.eventBus.unsubscribe?.(e, onReset);
            tc.eventBus.unsubscribe?.('mystery:autoSolve', onAsk);
            tc.eventBus.unsubscribe?.('mystery:questionSolved', onSolved);
        },
    };
}

/**
 * The record the world says those loops make: `[{loop, actions: [{visit, at} | {move, at}]}]`, from the nodes' `time`
 * and (AN-EXITS-1) each move the bot made, an act of its own on its exit node: recorded `{move: <its region>, at}` as
 * the game records one, for the exit's cost. No travel: as before.
 */
function expectedRecordOf(loops, payloadOf) {
    return loops.map((steps, i) => {
        let spent = 0;
        const actions = [];
        for (const st of steps) {
            if (st.wait !== undefined) { spent += st.wait; continue; }
            if (st.move !== undefined) {
                const x = payloadOf.get(st.move);
                actions.push({ move: x?.to, at: spent });
                spent += x?.time ?? NaN;
                continue;
            }
            actions.push({ visit: st.act, at: spent });
            spent += payloadOf.get(st.act)?.time ?? NaN;
        }
        return { loop: i + 1, actions };
    });
}

/**
 * AN-EXITS-1: every move of the record is a move of the cheapest path to the next visit's region (`fixtures/exitPath.js`,
 * the game's rule restated): the bot goes nowhere else. → the moves that are not, as text (none: []).
 */
function strayMoves(record, payloadOf, travel) {
    const stray = [];
    for (const r of record ?? []) {
        let at = travel.start;
        let pending = [];
        for (const a of r.actions) {
            if (a.move !== undefined) { pending.push(a.move); continue; }
            const region = payloadOf.get(a.visit)?.region;
            const want = (exitPath(travel, at, region) ?? []).map((m) => m.to);
            if (JSON.stringify(pending) !== JSON.stringify(want)) stray.push(`L${r.loop} before ${a.visit}: ${pending.join('>') || '-'} (want ${want.join('>') || '-'})`);
            if (region !== undefined) at = region;
            pending = [];
        }
    }
    return stray;
}

/**
 * AN-REGIONS-2: what AN-REGIONS-1 built, on a hosted world with regions, after the run: the Resources panel says where
 * the loop stands (AN-EXITS-1: where the present loop's last move left it, else `travel.start`); a node's card in
 * another region gives its own price and no way there, and an exit node's card is its label and its cost; and the
 * Region Graph draws each AN region as a box holding its nodes and the exit nodes that leave it (per group). Every
 * word is regionWords.js's, every name and count the world's.
 */
async function regionsOnThePage(t, { block, payloadOf, record }) {
    const regionName = (id) => block.regions?.[id]?.name;
    const present = last(record ?? [])?.actions ?? [];
    // AN-EXITS-1: where the last move left the loop (a visit does not move it)
    const lastMove = last(present.filter((a) => a.move !== undefined));
    const here = lastMove ? lastMove.move : block.travel.start;
    t.reportCondition(`the world has regions (${Object.keys(block.regions).length}) and the loop stands in one (${here})`, !!regionName(here));

    // Resources: "You are at …". The panel is opened for the check when the layout has none, and closed again.
    const RESOURCES = 'resourcesPanel';
    const madeResources = !panelManager.getPanelByComponentType?.(RESOURCES);
    if (madeResources) await panelManager.createPanelForComponent(RESOURCES, 'Resources', 1);
    else t.eventBus.publish('ui:activatePanel', { panelId: RESOURCES });
    const wantPlace = whereYouAreText(regionName(here));
    const placeText = () => document.querySelector('[data-testid="resources-place"]')?.textContent ?? null;
    try {
        await t.pollForCondition(() => placeText() === wantPlace, 'the Resources panel says where the loop stands', TIMEOUT_MS, POLL_MS);
        t.reportCondition(`Resources: "${placeText() ?? '(no line)'}" is "${wantPlace}"`, placeText() === wantPlace);
    } finally {
        if (madeResources) await panelManager.destroyPanelByComponentType(RESOURCES);
    }

    // The Region Graph: one box per AN region, holding exactly its nodes.
    t.eventBus.publish('ui:activatePanel', { panelId: 'regionGraphPanel' });
    const cy = await t.pollForValue(() => document.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy ?? null,
        'the Region Graph panel and its graph', TIMEOUT_MS, POLL_MS);
    const wantBoxes = new Map();
    for (const pl of payloadOf.values()) {
        if (pl.region_name === undefined) continue;
        if (!wantBoxes.has(pl.region_name)) wantBoxes.set(pl.region_name, []);
        wantBoxes.get(pl.region_name).push(pl.node_id);
    }
    const boxesNow = () => (cy ? cy.nodes().filter((n) => n.data('alwaysBoxed') === true).map((n) => ({
        label: n.data('label'), id: n.id(),
        members: cy.nodes().filter((m) => m.data('parent') === n.id()).map((m) => m.id()).sort(),
    })) : []);
    const same = (boxes) => boxes.length === wantBoxes.size && boxes.every((b) => JSON.stringify(b.members) === JSON.stringify([...(wantBoxes.get(b.label) ?? [])].sort()));
    await t.pollForCondition(() => same(boxesNow()), 'the Region Graph boxes the AN regions', TIMEOUT_MS, POLL_MS);
    const boxes = boxesNow();
    t.reportCondition(`Region Graph: ${boxes.length} AN region box(es) for ${wantBoxes.size} region(s) of the world, each holding its nodes (${
        boxes.map((b) => `${b.label}: ${b.members.join(', ')}`).join('; ')})`, wantBoxes.size === Object.keys(block.regions).length && same(boxes));

    if (!block.travel.exits.length) return; // one region: no other to go to, no exit node
    // AN-EXITS-1: a card in another region gives its own price only (no way there: no price includes a move); an
    // exit node's card is its label and its cost.
    const cardOf = (id) => [...document.querySelectorAll('.region-graph-overlay-container .an-node-card')].find((c) => c.dataset.nodeId === id) ?? null;
    const elsewhere = [...payloadOf.values()].find((pl) => pl.kind !== 'start' && pl.kind !== 'exit' && pl.region !== undefined && pl.region !== here);
    t.reportCondition(`some node is in another region than ${here} (${elsewhere?.node_id})`, !!elsewhere);
    if (!elsewhere) return;
    const wantPrice = poolAmountOf(block, elsewhere.time);
    const priceOf = (id) => cardOf(id)?.querySelector('.an-card__mana')?.textContent ?? null;
    await t.pollForCondition(() => priceOf(elsewhere.node_id) === wantPrice, `${elsewhere.node_id}'s card gives its own price`, TIMEOUT_MS, POLL_MS);
    t.reportCondition(`the card of ${elsewhere.node_id} says "${priceOf(elsewhere.node_id)}" (want "${wantPrice}") and no way there (${
        cardOf(elsewhere.node_id)?.querySelector('.an-card__travel') ? 'a travel line' : 'none'})`,
    priceOf(elsewhere.node_id) === wantPrice && !cardOf(elsewhere.node_id)?.querySelector('.an-card__travel'));
    const exit = [...payloadOf.values()].find((pl) => pl.kind === 'exit');
    t.reportCondition(`the world has exit nodes (${[...payloadOf.values()].filter((pl) => pl.kind === 'exit').length})`, !!exit);
    if (!exit) return;
    const titleOf = (id) => cardOf(id)?.querySelector('.an-card__title')?.textContent ?? null;
    const wantExit = [exit.name, poolAmountOf(block, exit.time)];
    await t.pollForCondition(() => JSON.stringify([titleOf(exit.node_id), priceOf(exit.node_id)]) === JSON.stringify(wantExit),
        `${exit.node_id}'s card is its label and its cost`, TIMEOUT_MS, POLL_MS);
    t.reportCondition(`the exit card ${exit.node_id}: ${JSON.stringify([titleOf(exit.node_id), priceOf(exit.node_id)])} (want ${JSON.stringify(wantExit)})`,
        JSON.stringify([titleOf(exit.node_id), priceOf(exit.node_id)]) === JSON.stringify(wantExit));
}

/**
 * The loop the page solved each question in, as a bracket: the page's day when it judged q (game ui/world.js l.2723),
 * which is the loop of the last host state it had. It cannot be before the host's loop when q was first asked of it,
 * nor after the host's loop when its questionSolved came; the bot plays loops on its own clock, so where those two
 * differ nothing in between is known (the game's planner, AN-REC-6: "[ask..arrival] is sound"). A question asked whose
 * questionSolved has not come is `pending`: null, or from its ask to the host's loop now.
 */
const solvedBrackets = (watch) => new Map([
    ...[...watch.solvedIn].map(([q, to]) => {
        const from = watch.askedIn.get(q) ?? to;
        return [q, { from, to, how: `asked L${from}, questionSolved L${to}` }];
    }),
    // Asked, and no questionSolved yet: the page may already have judged it (its answer on its way; AN-REC-6's first CI
    // run saw noon-bell's q.how judged in L1 while the bot was stopped) or not.
    ...[...watch.askedIn].filter(([q]) => !watch.solvedIn.has(q))
        .map(([q, from]) => [q, { from, to: runtime().loopNumber, pending: true }]),
]);

/**
 * The data the first loops are derived from, in the HOST's ids (AN-ROLES-1): the case's own world/ files and the game's
 * own present entries, read at run time from the game, each id taken out through the case's export forms
 * (`caseDataForHost`; the game's `engine/export-ids.js`). `forHost` carries those forms, for the page's answers, which
 * are in the case's own ids (`pageForHost`).
 */
async function caseDataOf(mystery) {
    const W = `./modules/mystery-clue-game/${mystery?.case}/world`;
    const get = (f) => fetch(`${W}/${f}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [header, facts, obs, entities, exportIds] = await Promise.all(['case.json', 'facts.json', 'observations.json', 'entities.json', 'export-ids.json'].map(get));
    const appUrl = (rel) => new URL(rel, document.baseURI).href;
    const { presentEntries } = await import(/* @vite-ignore */ appUrl('./modules/mystery-clue-game/engine/present.js'));
    const { makeExport, hostPresent, bridgeIds } = await import(/* @vite-ignore */ appUrl('./modules/mystery-clue-game/engine/export-ids.js'));
    const X = makeExport(entities?.entities ?? [], exportIds);
    const own = {
        caseFiles: header?.files ?? [],
        facts: facts?.facts ?? [],
        presentFacts: header ? presentEntries(header, facts?.facts ?? []).facts : [],
        observations: obs?.observations ?? [],
    };
    return { ...caseDataForHost(own, X, hostPresent), forHost: { X, bridgeIds } };
}

/** The page's `__loops`, its answers in the host's ids (`pageForHost`). */
const pageLoops = (caseData) => pageForHost(pageWindow()?.__loops, caseData?.forHost?.X ?? null, caseData?.forHost?.bridgeIds);

/**
 * AN-REC-6: the page's `__loops.visit(id)` for every visit the case has, and `__loops.observations()` for every
 * observation, are the loops derived from the host's record (`expectedFirstLoops`, the game's rule). Waits for the page
 * to hold the host's record; a mismatch names the id, the loop wanted, the page's and where the wanted one came from.
 * Returns the expected values it judged against.
 *
 * AN-FIRSTLOOPS-RACE-1: `seen` (subscribeMystery) and `watch` (watchLoops) are LIVE, and the expected is rebuilt on every
 * poll from what the host holds then: its record, the states it has sent (`seen.states`), the questions asked and solved
 * (`watch`). A state or a questionSolved that reaches the host after the poll began moves the page on, and a one-shot
 * expected never did (count-at-ten, run 48557156191: STUCK on `found` and `q.who`, both on the host 14 ms too late).
 * Nothing here is read from the page but the answers judged, so a paper or a solve the host never sent still fails.
 */
async function pinFirstLoops(t, label, { caseData, seen, watch, story }) {
    const fromHost = () => {
        const record = runtime().mysteryRecord();
        const solvedLoops = solvedBrackets(watch);
        return { record, solvedLoops, states: seen.states.length,
            expected: firstLoopsFromBus({ caseData, record, states: seen.states, story, solvedLoops }) };
    };
    let judged = fromHost();
    const read = () => {
        judged = fromHost();
        const page = pageLoops(caseData);
        if (!page || JSON.stringify(page.record()) !== JSON.stringify(judged.record)) return null;
        return firstLoopMismatches(judged.expected, page);
    };
    await t.pollForCondition(() => read()?.length === 0, `${label}: the page's first loops are the record's`, TIMEOUT_MS, POLL_MS);
    const bad = read();
    // AN-NOONBELL-1: only this story's states, as the page reads them (the previous row's case can share a visit id).
    logForeignStates(t, seen, story, label);
    const { expected, record, solvedLoops, states } = judged;
    const brackets = [...solvedLoops].map(([q, b]) => `${q} L${b.from}..L${b.to}${b.pending ? ' pending' : ''}`).join(', ') || 'none';
    t.reportCondition(`⛔ ${label}: the page's first loop of each of ${expected.visits.size} visits and ${expected.observations.size} observations is the one derived from the record${
        bad == null ? ': the page never held the host\'s record' : bad.length ? `: ${bad.join('; ')}` : ''} (judged against the host's ${
        record?.length ?? 0}-loop record, ${states} state(s) sent, solved ${brackets})`, bad?.length === 0);
    t.log(`${label}: ${[...expected.visits].map(([id, v]) => `${id}@${v.loop}`).join(' ')} | ${[...expected.observations].map(([id, v]) => `${id}@${v.loop}`).join(' ')}`);
    return expected;
}

/**
 * A committed preset whose case has a TYPED present (`mystery.present`: The Noon Bell, AN-REC-3; The Closing Film,
 * AN-REC-5), played by the bot through the real page. The record the host sends holds EVERY loop played, in order;
 * each act's `at` is the hour it began (the time spent this loop, waits included, inside its window); the page's own
 * `__loops.record()` is that record; its loop tabs are the loops where some visit was first made, and the present one;
 * each observation it can place has its first loop. Everything checked comes from the world data and the bus, none of
 * it from literals. Loaded as the preset picker loads it, so the Region Graph reads this world's raw rules (its boxes).
 */
async function typedRecordByPage(tc, preset) {
    const watch = watchLoops(tc);
    let caseData = null;
    // AN-REC-6, the null case: after ONE loop (the bot stopped, no loop can move) a visit not made in it, whose paper is
    // not held, has no loop (null, not 1), nor has an observation resting on it; every other is the record's.
    const afterOneLoop = async ({ tc: t, mystery, seen }) => {
        caseData = await caseDataOf(mystery);
        t.assertEqual('one loop played before the null pin', 1, runtime().loopNumber);
        const want = await pinFirstLoops(t, 'after loop 1', { caseData, seen, watch, story: mystery.story });
        t.log(`after loop 1, solved brackets: ${[...solvedBrackets(watch)].map(([q, b]) => `${q} L${b.from}..L${b.to}${b.pending ? ' (pending: null allowed)' : ''}`).join('; ') || 'none'}`);
        const nullVisits = [...want.visits].filter(([, v]) => v.loop == null).map(([id]) => id);
        const nullObs = [...want.observations].filter(([, v]) => v.loop == null).map(([id]) => id);
        t.reportCondition(`not vacuous: after loop 1 some visit and some observation read null (visits ${nullVisits.join(', ') || 'none'}; observations ${nullObs.join(', ') || 'none'})`,
            nullVisits.length > 0 && nullObs.length > 0);
    };
    try {
        return await botPlaysFixture(tc, { preset, afterOneLoop, asThePicker: true }, async ({ tc: t, rules, mystery, seen, bot, inventory }) => {
            const block = rules.action_nodes[P];
            const payloadOf = new Map(Object.values(rules.preset_sidecars[P]).map((sc) => sc.playable_payload)
                .filter((pl) => pl?.node_id).map((pl) => [pl.node_id, pl]));
            const status = bot.getStatus() || '';
            t.reportCondition(`the world is typed (action_nodes.mystery.present ${JSON.stringify(block.mystery?.present)})`,
                Number.isInteger(block.mystery?.present?.day));
            t.reportCondition(`the bot finished (status: "${status}")`, status.startsWith('finished'));
            t.reportCondition(`Victory is held (${inventory.Victory ?? 0})`, (inventory.Victory ?? 0) > 0);

            // The record: every loop played, 1..present, ascending, each act at its start.
            const rt = runtime();
            const record = rt.mysteryRecord();
            const want = expectedRecordOf(watch.loops, payloadOf);
            t.reportCondition(`at least two loops were played (${rt.loopNumber})`, rt.loopNumber >= 2);
            t.reportCondition(`the runtime's record has every loop, 1..${rt.loopNumber}, in order (${JSON.stringify(record?.map((r) => r.loop))})`,
                Array.isArray(record) && record.length === rt.loopNumber && record.every((r, i) => r.loop === i + 1));
            t.assertEqual('the record is the loops seen on the bus, each act at the time spent before it', JSON.stringify(want), JSON.stringify(record));
            const outside = (record ?? []).flatMap((r) => r.actions.filter((a) => {
                const w = payloadOf.get(a.visit)?.window;
                return w && (a.at < (w.from ?? 0) || (w.until !== undefined && a.at > w.until));
            }).map((a) => `loop ${r.loop} ${a.visit}@${a.at}`));
            // ⛔ The typed day is the world's: no act starts at or after its end, and no item received (a `Solved:`
            // event included) lengthens it — the loop's starting mana stays the day (AN-REC-3, the AN-MYST-3 fix).
            const day = block.mystery?.present?.day;
            const late = want.flatMap((r) => r.actions.filter((a) => !(a.at < day)).map((a) => `loop ${r.loop} ${a.visit ?? `>${a.move}`}@${a.at}`));
            t.reportCondition(`⛔ no act began at or after the end of the ${day}-unit day${late.length ? `: ${late.join(', ')}` : ''}`, late.length === 0);
            const pools = watch.loops.map((steps) => steps.filter((st) => st.act || st.move).map((st) => st.maxMana));
            t.reportCondition(`⛔ the loop's starting mana stayed ${block.loop?.mana} at every act (${pools.map((l) => `[${l.join(',')}]`).join(' ')})`,
                pools.flat().length > 0 && pools.flat().every((m) => m === block.loop?.mana));
            t.reportCondition(`⛔ every act began inside its window${outside.length ? `: ${outside.join(', ')}` : ''}`, outside.length === 0);
            // Not vacuous: some act began after the loop's first unit (the bot orders its acts into their windows, and
            // waits only when it must; a wait is pinned in actionNoonBell.test.js).
            t.reportCondition(`some act began after the first unit (waits seen: ${JSON.stringify(watch.loops.flat().filter((st) => st.wait))})`,
                (record ?? []).some((r) => r.actions.some((a) => a.at > 0)));
            // AN-EXITS-1, not vacuous: in a world with travel, some loop made a move; each move is one of the cheapest
            // path to the next visit's region; and no move is a visit (the page's papers and first loops are visits only).
            if (block.travel && !block.travel.exits.length) {
                // One parent region (⚖ the maintainer 2026-12-23): nowhere to go.
                const moves = (record ?? []).flatMap((r) => r.actions.filter((a) => a.move !== undefined));
                t.assertEqual('one region with no exits: no loop made a move', 0, moves.length);
            } else if (block.travel) {
                const moves = (record ?? []).flatMap((r) => r.actions.filter((a) => a.move !== undefined).map((a) => `L${r.loop} >${a.move}@${a.at}`));
                t.reportCondition(`some loop made a move (${moves.join(', ') || 'none'})`, moves.length > 0);
                const stray = strayMoves(record, payloadOf, block.travel);
                t.reportCondition(`⛔ every move is on the cheapest path to the next visit${stray.length ? `: ${stray.join('; ')}` : ''}`, stray.length === 0);
                const asVisit = (record ?? []).flatMap((r) => r.actions.filter((a) => a.move !== undefined && a.visit !== undefined));
                t.reportCondition(`⛔ no move is recorded as a visit (${asVisit.length})`, asVisit.length === 0);
            }
            const sent = last(seen.states)?.record;
            t.assertEqual('the last state sent the page that record', JSON.stringify(record), JSON.stringify(sent));

            // The page: its record is the host's; its tabs; its observations' first loops.
            caseData = caseData ?? await caseDataOf(mystery);
            const pageRecord = await t.pollForValue(() => {
                const got = pageLoops(caseData)?.record();
                return got && JSON.stringify(got) === JSON.stringify(record) ? got : null;
            }, 'the page\'s __loops.record() is the record sent', TIMEOUT_MS, POLL_MS);
            t.reportCondition(`the page's __loops.record() is the record sent (${JSON.stringify(pageLoops(caseData)?.record())})`, !!pageRecord);
            const w = pageWindow();
            const kept = w?.__loops?.kept?.() ?? [];
            const firsts = new Map();
            for (const r of record ?? []) for (const a of r.actions) if (a.visit !== undefined && !firsts.has(a.visit)) firsts.set(a.visit, r.loop);
            const firstLoops = [...new Set([...firsts.values()].filter((l) => l < rt.loopNumber))];
            t.reportCondition(`the page's tabs ${JSON.stringify(kept)}: ascending, end at the present loop ${rt.loopNumber}, and hold each loop a visit was first made in ${JSON.stringify(firstLoops)}`,
                kept.length >= 1 && kept.every((l, i) => i === 0 || l > kept[i - 1]) && last(kept) === rt.loopNumber
                && firstLoops.every((l) => kept.includes(l)));
            const tabs = [...(w?.document?.querySelectorAll('.loop-tabs [data-loop]') ?? [])].map((b) => Number(b.dataset.loop));
            t.assertEqual('the loop tabs drawn are the kept loops', JSON.stringify(kept.length >= 2 ? kept : []), JSON.stringify(tabs));
            const obs = pageLoops(caseData)?.observations ?? {};
            const placed = Object.entries(obs).filter(([, l]) => l != null);
            t.reportCondition(`the page places observations in a loop (${placed.length} of ${Object.keys(obs).length}: ${placed.map(([id, l]) => `${id}@${l}`).join(' ')})`,
                placed.length > 0 && placed.every(([, l]) => Number.isInteger(l) && l >= 1 && l <= rt.loopNumber));
            // AN-REC-4: EVERY observation the case declares is placed once the run is over (the count is the case's
            // world/observations.json, read apart from the page by caseDataOf and taken into the host's ids; a doubted
            // statement's observation takes the loop the statement was heard in — game pin ≥ 94bbfca, the maintainer's finding
            // 185: trust decisions carry no loop).
            const declared = (caseData?.observations ?? []).map((o) => o.id);
            t.reportCondition(`the case declares observations (${declared.length} in ${mystery?.case}/world/observations.json)`, declared.length > 0);
            t.assertEqual('the page\'s observations are the case\'s, by id', JSON.stringify([...declared].sort()), JSON.stringify(Object.keys(obs).sort()));
            // AN-REC-6: each in its EXACT first loop (a `{solved}` source in its bracket, solvedBrackets); judged first,
            // with the skipped-visit verdict, since the placed count below takes its exemptions from both (AN-SKIPOBS-1).
            const pinned = await pinFirstLoops(t, 'at the end', { caseData, seen, watch, story: mystery.story });
            // Not vacuous: how wide each {solved} bracket is in this run (1 = exact).
            t.log(`solved brackets: ${[...solvedBrackets(watch)].map(([q, b]) => `${q} L${b.from}..L${b.to} (width ${b.to - b.from + 1}${b.pending ? ', pending' : ''})`).join('; ')}; `
                + `observations bracketed: ${[...pinned.observations].filter(([, v]) => v.min != null).map(([id, v]) => `${id} ${v.min}..${v.loop}`).join(', ') || 'none'}`);
            // AN-COUNTTEN-1 (the maintainer 20abbdf8): a visit not made is allowed only when the case was won in the last loop
            // played (the goal's questionSolved, the run's own won-at loop); fixtures/skippedVisits.js.
            // MYSTERY-BOT-WAITS: a visit not made is one known only from its paper (`byPaper`) or not at all (null: never
            // made, its paper not held). Once the bot stopped playing past the win, The Noon Bell was won without one.
            const byPaper = [...pinned.visits].filter(([, v]) => v.byPaper || v.loop == null).map(([id]) => id);
            const skipped = skippedVisitsVerdict({ notMade: byPaper, wonLoop: watch.solvedIn.get(mystery.goal), lastLoop: rt.loopNumber });
            t.reportCondition(`every visit the run made is the record's, and a visit not made waits on the win (${skipped.why})`, skipped.ok);
            // AN-SKIPOBS-1 (⚖ the maintainer 2026-12-13, 489f1789): an observation resting only on visits the verdict
            // allowed to go unmade, and that the rule itself leaves null, need not be placed; fixtures/skippedVisits.js.
            const exempt = new Set(exemptObservations({ observations: pinned.observations, observationVisits: pinned.observationVisits, notMade: byPaper, ok: skipped.ok }));
            const isPlaced = (id) => Number.isInteger(obs[id]) && obs[id] >= 1 && obs[id] <= rt.loopNumber;
            const unplaced = declared.filter((id) => !exempt.has(id) && !isPlaced(id));
            t.reportCondition(`⛔ every observation the case declares is placed in 1..${rt.loopNumber} (${declared.filter(isPlaced).length} of ${declared.length}${exempt.size ? ` placed; exempt, only from skipped visits: ${[...exempt].join(', ')}` : ''}${unplaced.length ? `; not: ${unplaced.map((id) => `${id}=${obs[id]}`).join(', ')}` : ''})`,
                declared.length > 0 && unplaced.length === 0);
            const unasked = [...watch.solvedIn.keys()].filter((q) => !watch.askedIn.has(q));
            t.reportCondition(`every question the page solved was asked first (${[...watch.solvedIn].map(([q, l]) => `${q}: asked L${watch.askedIn.get(q)}, questionSolved L${l}`).join('; ')})`,
                watch.solvedIn.size > 0 && unasked.length === 0);
            const hourOf = (at) => {
                const [h, m] = String(block.clock?.start ?? '00:00').split(':').map(Number);
                const mins = h * 60 + m + at * (block.clock?.minutesPerUnit ?? 60);
                return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
            };
            t.log(`record: ${(record ?? []).map((r) => `L${r.loop}[${r.actions.map((a) => `${a.visit ?? `>${a.move}`}@${hourOf(a.at)}`).join(' ')}]`).join(' ')}; tabs ${JSON.stringify(kept)}; story ${mystery.story}`);
            if (block.regions) await regionsOnThePage(t, { block, payloadOf, record });
        });
    } finally {
        watch.stop();
    }
}
// One named function per row: the registry keys consumers by function name (getAllTestFunctions).
const noonBellRecordByPage = (tc) => typedRecordByPage(tc, NOON_BELL_RULES);
const closingFilmRecordByPage = (tc) => typedRecordByPage(tc, CLOSING_FILM_RULES);
const lastTideRecordByPage = (tc) => typedRecordByPage(tc, LAST_TIDE_RULES);
const countAtTenRecordByPage = (tc) => typedRecordByPage(tc, COUNT_AT_TEN_RULES);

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

registerTest({
    id: 'an-mystery-question-by-page',
    name: 'ActionNodes mystery questions: the page solves a question other than the goal (a real pool item), then a forced page failure ends the run',
    description: 'AN-MYST-3: a fixture world compiled in the page (The Same Monday, its real question declared as a question '
        + 'OTHER than the goal, and a fixture goal that requires it). With the real page framed, the Playback Bot plays it in '
        + 'Loop mode: half 1, the page solves the real question, its location is checked and brings the pool item the fill put '
        + 'there plus its "Solved:" event, and the goal is never asked before that check; half 2, the fixture goal is a '
        + 'question the case does not have, so the page fails it ("no question … in this case") and the run ENDS as failed '
        + 'by name (status and playbackBot:loopRunFailed), never read as finished.',
    testFunction: questionByPage,
    category: 'Playback Bot',
    enabled: false,
});

registerTest({
    id: 'an-mystery-solve-failed-ends-run',
    name: 'ActionNodes mystery: a failed page solve ends the Playback Bot\'s Loops run as failed, by name',
    description: 'AN-MYST-3: a fixture world whose only question is a fixture goal that needs nothing, a question the case '
        + 'does not have. The bot asks the real page for it at once, the page answers failed, the question is not asked again, '
        + 'and once the visits are done the run ENDS as failed (status "failed — …", playbackBot:loopRunFailed), not finished.',
    testFunction: solveFailedEndsRun,
    category: 'Playback Bot',
    enabled: false,
});

registerTest({
    id: 'an-mystery-poll-by-page',
    name: 'ActionNodes mystery chain: the Playback Bot plays Before the Poll to Victory, the page solving each question in requires order',
    description: 'AN-MYST-4: the committed Before the Poll preset (three questions in a requires chain, a visit gated on the '
        + 'first being solved). With the real Mystery Game page framed, the Playback Bot plays it in Loop mode '
        + '(botSolvePace instant): the page solves each question, each asked and checked only after the questions it '
        + 'requires, each non-goal question brings its pool item, the gated visit is never made before its "Solved:" event, '
        + 'and Victory comes only through the page.',
    testFunction: pollByPage,
    category: 'Playback Bot',
    enabled: false,
});

registerTest({
    id: 'an-mystery-noon-bell-record',
    name: 'ActionNodes mystery record: the Playback Bot plays The Noon Bell, and the page holds the record of every loop',
    description: 'AN-REC-3: the committed The Noon Bell preset (a case with a typed present: mystery.present). With the '
        + 'real Mystery Game page framed, the Playback Bot plays it in Loop mode to Victory (botSolvePace instant). The record '
        + 'the host sends holds every loop played, in order; each act\'s `at` is the time spent before it that loop (waits '
        + 'included, as seen on the bus) and lies in its window; the page\'s __loops.record() is that record; its loop tabs '
        + 'are the loops a visit was first made in and the present one; it places its observations in a loop, and (AN-REC-4) '
        + 'every observation the case declares (its world/observations.json) is placed, in 1..present. AN-REC-6: each visit\'s '
        + 'and observation\'s first loop on the page (__loops.visit, __loops.observations) is the one derived from the record '
        + 'and the case\'s data (a {solved} source within [ask loop .. questionSolved loop]), after one stepped loop (nulls '
        + 'for what was not made) and at the end.',
    testFunction: noonBellRecordByPage,
    category: 'Playback Bot',
    enabled: false,
});

registerTest({
    id: 'an-mystery-closing-film-record',
    name: 'ActionNodes mystery record: the Playback Bot plays The Closing Film, and the page holds the record of every loop',
    description: 'AN-REC-5: the committed The Closing Film preset, the second case with a typed present (mystery.present), '
        + 'played as an-mystery-noon-bell-record plays The Noon Bell. With the real Mystery Game page framed, the Playback Bot '
        + 'plays it in Loop mode to Victory (botSolvePace instant). The record the host sends holds every loop played, in '
        + 'order; each act\'s `at` is the time spent before it that loop and lies in its window; the page\'s __loops.record() '
        + 'is that record; its loop tabs follow from it; and every observation the case declares (its world/observations.json) '
        + 'is placed, in 1..present. AN-REC-6: each first loop is the one derived from the record, as for The Noon Bell.',
    testFunction: closingFilmRecordByPage,
    category: 'Playback Bot',
    enabled: false,
});

registerTest({
    id: 'an-mystery-last-tide-record',
    name: 'ActionNodes mystery record: the Playback Bot plays The Last Tide (regions), and the page holds the record of every loop',
    description: 'AN-REGIONS-2: the committed The Last Tide preset, the third case with a typed present (mystery.present) and '
        + 'the first with regions, played as an-mystery-closing-film-record plays The Closing Film. With the real Mystery Game '
        + 'page framed, the Playback Bot plays it in Loop mode to Victory (botSolvePace instant). The record the host sends '
        + 'holds every loop played, in order; each act\'s `at` is the time spent before it that loop, the way to its region '
        + 'included, and lies in its window; some act paid a way; the page\'s __loops.record() is that record; and every '
        + 'observation the case declares is placed, in 1..present. Then what AN-REGIONS-1 built, on this world: the Resources '
        + 'panel\'s "You are at …", a card\'s way to another region, and the Region Graph\'s AN region boxes (per group).',
    testFunction: lastTideRecordByPage,
    category: 'Playback Bot',
    enabled: false,
});

registerTest({
    id: 'an-mystery-count-at-ten-record',
    name: 'ActionNodes mystery record: the Playback Bot plays Count at Ten, and the page holds the record of every loop',
    description: 'AN-COUNTTEN-1: the committed Count at Ten preset, the fourth case with a typed present (mystery.present), '
        + 'counted in half hours, with effects (causes, needs.caused, shuts) and a learnt box, and no regions, played as '
        + 'an-mystery-closing-film-record plays The Closing Film. With the real Mystery Game page framed, the Playback Bot '
        + 'plays it in Loop mode to Victory (botSolvePace instant). The record the host sends holds every loop played, in '
        + 'order; each act\'s `at` is the time spent before it that loop and lies in its window; the page\'s __loops.record() '
        + 'is that record; its loop tabs follow from it; and every observation the case declares (its world/observations.json) '
        + 'is placed, in 1..present. AN-REC-6: each first loop is the one derived from the record, as for The Noon Bell.',
    testFunction: countAtTenRecordByPage,
    category: 'Playback Bot',
    enabled: false,
});
