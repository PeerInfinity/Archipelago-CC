/**
 * MYSTERY-MODE-1: `?mode=mystery&case=<id>`, one link per hosted mystery case (in-app rows).
 *
 * ⚖ the maintainer 2026-12-14 (f143f13d-3de1-42a3-8d07-b31c0f9cfdb4): the link shape `?mode=mystery&case=<game case
 * id>`; the panels Mystery Game, Action Nodes, Loops, Inventory, Locations, Console, Playback Bot and Region Graph, and
 * no other; Loop mode on for the cases played on Action Nodes, off for Custom House Fire (from the world: an
 * Action Nodes preset carries loop_costs, and the Loops module enters loop mode on such rules and leaves it on rules
 * without).
 *
 * MYSTERY-MODE-2 (⚖ the maintainer 2026-12-15, 57e95a4f-6f14-446f-b23f-33031e7ab1c6): the Playback Bot plays in these
 * links. Its steps are the world's sphere log, which the `sphereState` module loads (no panel of its own).
 *
 * Each row boots the app in off-screen iframes, as the player's link does (no `reset=true`), and puts both storages
 * and the host layout back at the end. The case table is app/mode/mysteryCases.js (pinned against the presets by
 * mysteryCases.test.js). Runs in the `mystery` batch of test-substrates (testBatches.js).
 */
import { resolveQueueBlocks } from '../../loops/blockIdentity.js';
import { registerTest } from '../testRegistry.js';
import { MYSTERY_CASE_PRESETS } from '../../../app/mode/mysteryCases.js';
import { ROOT_CLASS as WELCOME_ROOT_CLASS } from '../../welcome/welcomeOverlay.js';
import { BOT_SOLVE_PACE_SETTING } from '../../mysteryArchipelago/mysteryPage.js';
import { layoutShape, snapshotStorage, restoreStorage } from './panelOpenOnDemandTests.js';

const CATEGORY = 'Mystery mode';
const CHILD_BOOT_TIMEOUT_MS = 45000;
const SETTLE_TIMEOUT_MS = 20000;
const POLL_MS = 100;
/** How long Loop mode is watched for staying OFF (the world without loop_costs). */
const LOOP_OFF_QUIET_MS = 1500;
/** How long the bot has, after Play, to make its first check (measured: about 0.6 s). */
const BOT_FIRST_STEP_MS = 20000;
/** How long the bot has, with Instant, to play Custom House Fire to its end on the game's page (measured: about 35 s). */
const BOT_WHOLE_CASE_MS = 120000;
/** How long the bot has, with Instant, to play The Same Monday to its end (the whole row is about 4 s; 60 s without Instant). */
const BOT_WHOLE_DAY_MS = 180000;
const DEFAULT_CASE = 'custom-house-fire';

/** The ruled panels: their tabs are the layout, exactly. */
const MYSTERY_PANELS = Object.freeze([
    'inventoryPanel', 'regionGraphPanel', 'actionNodesPanel', 'clientPanel', 'playbackBotPanel',
    'mysteryPanel', 'loopsPanel', 'locationsPanel',
]);
/**
 * Modules the ruled panels need that register a panel of their own, never opened here: the framed page's iframe
 * panel, the mana ledger, the Menu module (Loops and procgenPlayer read its "skip the menu" setting, default on), and
 * the cost debugger (the Loops panel's Generate Costs runs its planner; ⚖ the maintainer 2026-12-16).
 */
const HELPER_PANEL_MODULES = Object.freeze(['iframePanel', 'resourceChannels', 'menuPanel', 'loopsCostDebugger',
    'manaPanel']); // the Mana line above the right column: a mini strip, no tab
/** centralRegistry's line for a public function of a module that is not on. */
const MISSING_MODULE_RE = /not found for module/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const panelTypes = (w) => layoutShape(w.goldenLayoutInstance).stacks.flat();
const staticData = (w) => w.stateManagerProxy?.getStaticData?.() ?? null;
const storyOf = (w) => {
    const sd = staticData(w);
    return sd?.world?.[String(sd?.playerId ?? '1')]?.slot_data?.mystery ?? null;
};
const loopModeOf = (w) => w.centralRegistry?.getPublicFunction?.('loops', 'isLoopModeActive')?.() === true;
const anRuntime = (w) => w.centralRegistry?.getPublicFunction?.('actionNodes', 'getRuntime')?.() ?? null;
const mysteryPanel = (w) => w.document.querySelector('.mystery-panel-container')?.mysteryPanelUI ?? null;
const isActionNodesCase = (id) => MYSTERY_CASE_PRESETS[id]?.startsWith('action_nodes_') === true;

/**
 * Run `body(boot)` with both storages snapshotted and put back after; `boot(query)` opens one child app at
 * `./index.html?<query>` (plus the host's `bundled` flag), waits for its layout and its rules, and returns its window.
 * The frames are removed at the end (each boot removes the previous one first: one child app at a time).
 */
async function withChildApps(tc, body) {
    const hostBefore = JSON.stringify(layoutShape(window.goldenLayoutInstance));
    const local = snapshotStorage(localStorage);
    const session = snapshotStorage(sessionStorage);
    const bundled = new URLSearchParams(window.location.search).get('bundled');
    let frame = null;
    const boot = async (query) => {
        frame?.remove();
        frame = document.createElement('iframe');
        frame.title = 'Mystery mode probe';
        frame.style.cssText = 'position:fixed;left:-20000px;top:0;width:1400px;height:900px;border:0;';
        const q = [query, bundled ? `bundled=${encodeURIComponent(bundled)}` : ''].filter(Boolean).join('&');
        frame.src = `./index.html${q ? `?${q}` : ''}`;
        document.body.appendChild(frame);
        const booted = await tc.pollForCondition(() => {
            const w = frame.contentWindow;
            return Boolean(w?.G_layoutPresetChoice && w.goldenLayoutInstance && w.stateManagerProxy?.getGameName?.()
                && staticData(w)?.world);
        }, `the iframe app (?${query}) to boot its layout and rules`, CHILD_BOOT_TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`the iframe app booted (?${query})`, booted);
        if (!booted) return null;
        // From here on, every console error naming a module that is not on (a panel asking a module this mode left
        // off) is collected; checkCase reports them.
        const w = frame.contentWindow;
        w.__missingModuleCalls = [];
        const original = w.console.error.bind(w.console);
        w.console.error = (...args) => {
            const text = args.map(String).join(' ');
            if (MISSING_MODULE_RE.test(text)) w.__missingModuleCalls.push(text);
            return original(...args);
        };
        return w;
    };
    try {
        await body(boot);
    } finally {
        frame?.remove();
        const fixedLocal = restoreStorage(localStorage, local);
        const fixedSession = restoreStorage(sessionStorage, session);
        tc.log(`storage put back: local [${fixedLocal.join(', ')}] session [${fixedSession.join(', ')}]`);
        tc.reportCondition('both storages are as they were', snapshotStorage(localStorage).size === local.size
            && [...local].every(([k, v]) => localStorage.getItem(k) === v)
            && [...session].every(([k, v]) => sessionStorage.getItem(k) === v));
        tc.reportCondition('the host layout is unchanged',
            JSON.stringify(layoutShape(window.goldenLayoutInstance)) === hostBefore);
    }
}

/**
 * Everything a case link must show: the mode, the case's world, exactly the ruled panels (and no other panel module
 * on), Loop mode as ruled, the Mystery Game panel framing the case. Returns true when all held.
 */
async function checkCase(tc, w, id) {
    let ok = true;
    const report = (what, pass) => { tc.reportCondition(`[${id}] ${what}`, pass); ok = ok && !!pass; };
    report(`the mode is mystery (${w.G_currentActiveMode})`, w.G_currentActiveMode === 'mystery');
    report(`the layout preset is "mystery" (${JSON.stringify(w.G_layoutPresetChoice)})`, w.G_layoutPresetChoice?.id === 'mystery');
    const mystery = storyOf(w);
    const game = w.stateManagerProxy.getGameName();
    report(`the world is the case's (game "${game}", story ${mystery?.story})`, mystery?.story === id);
    report(`the game is ${isActionNodesCase(id) ? 'Action Nodes' : 'the mystery world'} ("${game}")`,
        isActionNodesCase(id) ? game === 'Action Nodes' : game !== 'Action Nodes' && /Mystery/.test(game));

    const types = panelTypes(w);
    report(`the tabs are exactly the ruled panels (${types.join(', ')})`,
        JSON.stringify([...types].sort()) === JSON.stringify([...MYSTERY_PANELS].sort()));
    const states = w.moduleManagerApi?.getAllModuleStates?.() ?? {};
    const panelModulesOn = [...(w.centralRegistry?.getAllPanelComponents?.() ?? new Map()).values()]
        .map((c) => c.moduleId).filter((m) => states[m]?.enabled === true);
    const ruledModules = new Set(MYSTERY_PANELS.map((t) => w.centralRegistry.getAllPanelComponents().get(t)?.moduleId));
    const extra = [...new Set(panelModulesOn)].filter((m) => !ruledModules.has(m) && !HELPER_PANEL_MODULES.includes(m));
    report(`no other panel module is on (extra: [${extra.join(', ')}])`, extra.length === 0);
    report('no welcome card', !w.document.querySelector(`.${WELCOME_ROOT_CLASS}`)
        && states.welcome?.enabled !== true);

    if (isActionNodesCase(id)) {
        const on = await tc.pollForCondition(() => loopModeOf(w), `[${id}] Loop mode to turn on`, SETTLE_TIMEOUT_MS, POLL_MS);
        report('Loop mode is on (an Action Nodes world)', on);
        const rt = anRuntime(w);
        report(`the Action Nodes runtime holds the case's graph (${rt?.model?.block?.graph_id})`,
            rt?.isLoaded?.() === true);
    } else {
        await sleep(LOOP_OFF_QUIET_MS);
        report('Loop mode is off (the mystery world)', !loopModeOf(w));
    }
    const framed = await tc.pollForCondition(
        () => String(mysteryPanel(w)?.wantedUrl ?? '').includes(`case=${mystery?.case}`),
        `[${id}] the Mystery Game panel to frame the case`, SETTLE_TIMEOUT_MS, POLL_MS);
    report(`the Mystery Game panel frames ${mystery?.case} (${mysteryPanel(w)?.wantedUrl})`, framed);
    const missing = [...new Set(w.__missingModuleCalls ?? [])];
    report(`no call to a module that is off ([${missing.join(' | ')}])`, missing.length === 0);
    return ok;
}

/**
 * The played step of an Action Nodes case: perform one node that can be performed now, through the runtime (results
 * into the ledger, the first clear's discovery, its check). Returns the node id, or null.
 */
function playOneNode(tc, w, id) {
    const rt = anRuntime(w);
    const nodes = rt?.snapshot?.()?.nodes ?? [];
    const node = nodes.find((n) => !rt.whyNotAct(n.id));
    tc.reportCondition(`[${id}] a node can be performed at the start (${node?.id})`, !!node);
    if (!node) return null;
    const before = node.count;
    const res = rt.perform(node.id, { fromLoop: true });
    const after = rt.snapshot().nodes.find((n) => n.id === node.id)?.count;
    tc.reportCondition(`[${id}] performing ${node.id} counts it (${before} → ${after}; ${JSON.stringify(res)})`,
        res?.ok === true && after === before + 1);
    return node.id;
}

// ─── 1. Every case link ─────────────────────────────────────────────────────

async function everyCase(tc) {
    await withChildApps(tc, async (boot) => {
        for (const id of Object.keys(MYSTERY_CASE_PRESETS)) {
            const w = await boot(`mode=mystery&case=${id}`);
            if (!w) continue;
            tc.reportCondition(`[${id}] the boot read the case (${JSON.stringify(w.G_mysteryCaseChoice)})`,
                w.G_mysteryCaseChoice?.id === id && w.G_mysteryCaseChoice?.preset === MYSTERY_CASE_PRESETS[id]);
            if (await checkCase(tc, w, id) && isActionNodesCase(id)) {
                playOneNode(tc, w, id);
                await sleep(500);
                const missing = [...new Set(w.__missingModuleCalls ?? [])];
                tc.reportCondition(`[${id}] after the played node, still no call to a module that is off ([${missing.join(' | ')}])`,
                    missing.length === 0);
            }
        }
    });
    return tc.getOverallResult();
}

// ─── 2. Switching cases in one session; re-opening a case; the plain address after ───

async function switchAndLeave(tc) {
    await withChildApps(tc, async (boot) => {
        // An Action Nodes case, then another, then the mystery world: each explicit case= beats whatever the
        // previous boot left (the restored last world, the mode's saved data).
        let w = await boot('mode=mystery&case=noon-bell');
        let played = null;
        if (w && await checkCase(tc, w, 'noon-bell')) played = playOneNode(tc, w, 'noon-bell');
        const firstLoop = w ? anRuntime(w)?.snapshot?.() : null;
        w = await boot('mode=mystery&case=last-tide');
        if (w) await checkCase(tc, w, 'last-tide');
        w = await boot('mode=mystery&case=custom-house-fire');
        if (w) await checkCase(tc, w, 'custom-house-fire');
        // Re-opening the first case: what the player meets (logged, not ruled: resume or a fresh start).
        w = await boot('mode=mystery&case=noon-bell');
        if (w && await checkCase(tc, w, 'noon-bell')) {
            const again = anRuntime(w)?.snapshot?.();
            const node = again?.nodes?.find((n) => n.id === played);
            tc.log(`re-opened noon-bell: loop ${firstLoop?.loop} → ${again?.loop}; ${played} count ${
                firstLoop?.nodes?.find((n) => n.id === played)?.count} → ${node?.count}; completedBefore ${
                JSON.stringify(again?.completedBefore)}; sentChecks ${JSON.stringify(again?.sentChecks)}; checked locations ${
                w.stateManagerProxy?.getSnapshot?.()?.checkedLocations?.length ?? '?'}`);
        }
        // No trap: the plain address afterwards opens the default mode, with Quick Launch and Modules.
        w = await boot('');
        if (w) {
            tc.reportCondition(`the plain address opens the default mode (${w.G_currentActiveMode})`, w.G_currentActiveMode === 'default');
            const states = w.moduleManagerApi?.getAllModuleStates?.() ?? {};
            tc.reportCondition('… with Quick Launch and Modules on', states.quickLaunch?.enabled === true && states.modules?.enabled === true);
            tc.reportCondition(`… and a Quick Launch tab (${JSON.stringify(w.G_layoutPresetChoice)})`, panelTypes(w).includes('quickLaunchPanel'));
            tc.reportCondition(`no mode was saved as the last active one (${localStorage.getItem('archipelagoToolSuite_lastActiveMode')})`,
                localStorage.getItem('archipelagoToolSuite_lastActiveMode') !== 'mystery');
        }
    });
    return tc.getOverallResult();
}

// ─── 3. No case, and a case the table does not know ─────────────────────────

async function defaultAndUnknown(tc) {
    await withChildApps(tc, async (boot) => {
        // After another case, so the restored last world is there to be (wrongly) picked.
        let w = await boot('mode=mystery&case=last-tide');
        if (w) await checkCase(tc, w, 'last-tide');
        w = await boot('mode=mystery&case=no-such-case');
        if (w) {
            tc.reportCondition(`an unknown case maps to nothing (${JSON.stringify(w.G_mysteryCaseChoice)})`,
                w.G_mysteryCaseChoice?.id === 'no-such-case' && w.G_mysteryCaseChoice?.preset === null);
            await checkCase(tc, w, DEFAULT_CASE);
        }
        w = await boot('mode=mystery&reset=true');
        if (w) {
            tc.reportCondition(`no case= reads none (${JSON.stringify(w.G_mysteryCaseChoice ?? null)})`, w.G_mysteryCaseChoice === undefined);
            await checkCase(tc, w, DEFAULT_CASE);
        }
    });
    return tc.getOverallResult();
}

// ─── 4. The Playback Bot plays through a case link ──────────────────────────

const checkedOf = (w) => [...(w.stateManagerProxy?.getLatestStateSnapshot?.()?.checkedLocations ?? [])];
const nodeCounts = (w) => new Map((anRuntime(w)?.snapshot?.()?.nodes ?? []).map((n) => [n.id, n.count]));
const botText = (w, part) => w.document.querySelector(`.playback-bot-${part}`)?.textContent ?? '(none)';

/** Is Instant on in the app `w`, for what a time-loop case plays with: the Loops queue and the page's solver? */
const instantOn = (w) => w.centralRegistry.getPublicFunction('loops', 'getLoopState')?.()?.instantMode === true
    && w.centralRegistry.getPublicFunction('mysteryArchipelago', 'getBotSolvePace')?.() === 'instant';

/**
 * Instant for a case played in Loop mode, where the bot's own Instant box has no effect: the Loops queue's Instant, and
 * the pace the page solves at (⚖ the maintainer 2026-12-21, 9f20feaf). Both live in the app `w` only: neither is saved.
 */
async function setLoopInstant(tc, w, id) {
    w.centralRegistry.getPublicFunction('loops', 'getLoopState')().setInstantMode(true);
    await w.settingsManager.updateSetting(BOT_SOLVE_PACE_SETTING, 'instant', { persist: false });
    const on = await tc.pollForCondition(() => instantOn(w), `[${id}] Instant to be on`, SETTLE_TIMEOUT_MS, POLL_MS);
    tc.reportCondition(`[${id}] Instant is on before Play (the Loops queue and the page's solver)`, on);
}

/**
 * Open the case's link with empty storages (no bot setting, mode save or page save left by an earlier row), press the
 * bot's own ▶ Play, and require a step that changed the world: a location checked that was not checked just before
 * Play and, in an Action Nodes case, a node performed more times than just before Play. `then(w, {play})` takes over
 * after Play is pressed, in place of that first step (`botPlaysOnThePage`); `prepare(w)` runs just before Play. An Action
 * Nodes case plays at Instant from Play on (`setLoopInstant`), so what `prepare` does still meets the player's pace.
 */
async function botPlays(tc, id, { prepare = null, then = null } = {}) {
    await withChildApps(tc, async (boot) => {
        localStorage.clear();
        sessionStorage.clear();
        const w = await boot(`mode=mystery&case=${id}`);
        if (!w || !await checkCase(tc, w, id)) return;
        w.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' }, 'tests');
        const play = await tc.pollForValue(() => w.document.querySelector('.playback-bot .playback-control-bar-button-play'),
            `[${id}] the bot's Play button`, SETTLE_TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`[${id}] the bot has a Play button`, !!play);
        if (!play) return;
        const loaded = await tc.pollForCondition(() => /^Sphere log loaded: [1-9]/.test(botText(w, 'status')),
            `[${id}] the bot to have its steps`, SETTLE_TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`[${id}] the bot has its steps ("${botText(w, 'status')}")`, loaded);

        const checkedBefore = new Set(checkedOf(w));
        const countsBefore = nodeCounts(w);
        const newChecks = () => checkedOf(w).filter((n) => !checkedBefore.has(n));
        const performed = new Set();
        const watchNodes = () => {
            for (const [node, count] of nodeCounts(w)) if (count > (countsBefore.get(node) ?? 0)) performed.add(node);
            return performed.size > 0;
        };
        await prepare?.(w);
        if (isActionNodesCase(id)) await setLoopInstant(tc, w, id);
        play.click();
        if (then) {
            await then(w);
            return;
        }
        const needsNode = isActionNodesCase(id);
        await tc.pollForCondition(() => { watchNodes(); return newChecks().length > 0 && (!needsNode || performed.size > 0); },
            `[${id}] the bot's first step`, BOT_FIRST_STEP_MS, POLL_MS);
        tc.reportCondition(`[${id}] Play checked a location (${checkedBefore.size} checked before; new: [${
            newChecks().slice(0, 3).join(' | ')}]; the bot says "${botText(w, 'status')}")`, newChecks().length > 0);
        if (needsNode) {
            tc.reportCondition(`[${id}] Play performed a node ([${[...performed].join(', ')}])`, performed.size > 0);
            tc.reportCondition(`[${id}] Instant is still on after the step`, instantOn(w));
        }
        w.document.querySelector('.playback-bot .playback-control-bar-button-stop')?.click();
        const missing = [...new Set(w.__missingModuleCalls ?? [])];
        tc.reportCondition(`[${id}] while the bot played, no call to a module that is off ([${missing.join(' | ')}])`,
            missing.length === 0);
    });
    return tc.getOverallResult();
}

/** The game's page in the app `w`, or null. */
const gamePage = (w) => {
    const frame = [...w.document.querySelectorAll('.mystery-panel-container iframe')]
        .find((f) => /mystery-clue-game/.test(f.src));
    return frame?.contentDocument ?? null;
};

/**
 * MYSTERY-BOT-PAGE-2 (⚖ the maintainer 2026-12-16, 1062cedc-c180-4350-a41c-8d97496495a2): in a case whose questions
 * are a plain region's locations the bot plays the game's PAGE, and then has it finish the case. Judged by what the
 * page shows, which no check can make it show: each of the case's questions it lists with its own "solved" mark, the story with nothing left to
 * read on, papers read. And by the requests on the bus: no question is asked for twice.
 */
async function botPlaysOnThePage(tc, id) {
    const asked = [];
    await botPlays(tc, id, {
        prepare: (w) => {
            w.eventBus.subscribe('mystery:autoSolve', (d) => { if (!d?.stop) asked.push(d?.question ?? '(the rest of the case)'); }, 'tests');
            w.document.querySelector('.playback-bot-instant-checkbox')?.click();
        },
        then: async (w) => {
            const ended = await tc.pollForCondition(() => /^(finished|error|stopped)/.test(botText(w, 'status')),
                `[${id}] the bot to finish`, BOT_WHOLE_CASE_MS, POLL_MS);
            tc.reportCondition(`[${id}] the bot finished ("${botText(w, 'status')}")`, ended && /^finished — [1-9]\d* locations visited$/.test(botText(w, 'status')));
            const page = gamePage(w);
            // The case's own questions (the page lists small ones of its own making too), as far as the page lists them: it
            // lists one once a paper it has opened raises it, and its reader may solve one it never lists.
            const questions = new Set(Object.values(storyOf(w)?.locations ?? {}));
            const rows = [...(page?.querySelectorAll('#q-box [data-q-row]') ?? [])].filter((row) => questions.has(row.dataset.qRow));
            const open = rows.filter((row) => !row.querySelector('.solved-mark')).map((row) => row.dataset.qRow);
            const goalShown = rows.some((row) => row.dataset.qRow === storyOf(w)?.goal);
            tc.reportCondition(`[${id}] the page lists ${rows.length} of the case's questions, its goal among them (${goalShown}), and shows each one solved (open: [${open.join(', ')}])`,
                rows.length > 1 && goalShown && open.length === 0);
            const left = page?.querySelector('#left-box summary')?.textContent ?? '(no page)';
            tc.reportCondition(`[${id}] the page shows the story read to its end ("${left}")`,
                /^Left to try:/.test(left) && !/the story to read on/.test(left));
            const tabs = [...(page?.querySelectorAll('.story-tab') ?? [])];
            const opened = tabs.filter((t) => !t.classList.contains('unread')).length;
            tc.reportCondition(`[${id}] the page shows papers read (${opened} of its ${tabs.length} tabs opened)`, opened > 1);
            const twice = asked.filter((q, i) => asked.indexOf(q) !== i);
            tc.reportCondition(`[${id}] the page was asked for questions (${asked.length} requests), none twice ([${twice.join(', ')}])`,
                asked.length > 1 && twice.length === 0);
            const unchecked = [...w.stateManagerProxy.getStaticData().locations.keys()].filter((n) => !checkedOf(w).includes(n));
            tc.reportCondition(`[${id}] every location is checked (open: [${unchecked.join(', ')}])`, unchecked.length === 0);
        },
    });
    return tc.getOverallResult();
}

/**
 * LOOPBOT-INTERCEPT-1 (⚖ the maintainer 2026-12-16, 44f09dae-d082-4be1-a331-389af0d5f582 and
 * 80a6b2ca-82e1-42f6-b5e8-5d2cc1c439b5), since PANEL-CLICKS-1 for the panel's own setting: with the Locations panel set to
 * "Send the bot" BEFORE Play the bot finishes a time-loop case. Judged by the state manager's own list of checked locations
 * against the world's: every check a visit makes counts. A click on a location, made first, checks nothing itself.
 */
async function botPlaysWithPanelOnSendBot(tc, id) {
    const sent = [];
    const asks = [];
    let clicked = null;
    await botPlays(tc, id, {
        prepare: async (w) => {
            w.eventBus.subscribe('mystery:autoSolve', (d) => { if (!d?.stop) asks.push(d); }, 'tests');
            w.eventBus.publish('ui:activatePanel', { panelId: 'locationsPanel' }, 'tests');
            const strip = await tc.pollForValue(() => w.document.querySelector('[data-panel-id="locations"]'),
                `[${id}] the Locations panel's "On click" strip`, SETTLE_TIMEOUT_MS, POLL_MS);
            const line = () => strip?.querySelector('.click-actions-strip-summary')?.textContent ?? '(no strip)';
            tc.reportCondition(`[${id}] the panel starts at "Check it now" ("${line()}")`, line() === 'On click: check');
            strip?.querySelector('.click-actions-strip-toggle')?.click();
            const menu = strip?.querySelector('select[data-action-id="path.check"]');
            if (menu) {
                menu.value = 'bot';
                menu.dispatchEvent(new w.Event('change', { bubbles: true }));
            }
            tc.reportCondition(`[${id}] the panel is set to "Send the bot" before Play ("${line()}")`, line() === 'On click: send the bot');
            // What the visits send, counted where they send it (the runtime's own record is not asked).
            const rt = anRuntime(w);
            const dispatch = rt.env.dispatch;
            rt.env.dispatch = (event, data, opts) => {
                if (event === 'user:locationCheck') sent.push(data?.locationName);
                return dispatch(event, data, opts);
            };
            // A card its own state calls available (reachable and not checked), wherever it is in the list.
            const card = await tc.pollForValue(() => w.document.querySelector('.location-card.fully-reachable[data-location]'),
                `[${id}] an available location in the Locations panel`, SETTLE_TIMEOUT_MS, POLL_MS);
            clicked = card ? JSON.parse(decodeURIComponent(card.dataset.location)).name : null;
            const before = botText(w, 'status');
            card?.click();
            // The click reached the bot: its line has left what it said before.
            const reached = await tc.pollForCondition(() => botText(w, 'status') !== before && !/^Sphere log loaded/.test(botText(w, 'status')),
                `[${id}] the bot to answer the click`, SETTLE_TIMEOUT_MS, POLL_MS);
            tc.reportCondition(`[${id}] the click reached the bot ("${before}" → "${botText(w, 'status')}")`, reached);
            tc.reportCondition(`[${id}] the click on "${clicked}" checked nothing itself`,
                clicked !== null && !checkedOf(w).includes(clicked) && !w.document.querySelector('.location-card.pending'));
        },
        then: async (w) => {
            const all = [...w.stateManagerProxy.getStaticData().locations.keys()];
            const started = performance.now();
            const ended = await tc.pollForCondition(() => /^(finished|failed|error)/.test(botText(w, 'status'))
                && all.every((n) => checkedOf(w).includes(n)), `[${id}] the bot to finish the case`, BOT_WHOLE_DAY_MS, POLL_MS);
            const open = all.filter((n) => !checkedOf(w).includes(n));
            tc.log(`[${id}] played for ${Math.round((performance.now() - started) / 1000)} s; visits sent [${sent.join(' | ')}]`);
            tc.reportCondition(`[${id}] the bot finished ("${botText(w, 'status')}")`, ended && /^finished/.test(botText(w, 'status')));
            tc.reportCondition(`[${id}] every location of the world is checked (${all.length - open.length} of ${all.length}; open: [${open.join(' | ')}])`,
                all.length > 1 && open.length === 0);
            const twice = sent.filter((n, i) => sent.indexOf(n) !== i);
            tc.reportCondition(`[${id}] the visits sent ${sent.length} checks, none twice ([${twice.join(' | ')}])`,
                sent.length > 1 && twice.length === 0);
            const slow = asks.filter((d) => d?.instant !== true).map((d) => d?.question);
            tc.reportCondition(`[${id}] it played at Instant: the queue to the end, and each of the ${asks.length} questions asked of the page (not: [${slow.join(', ')}])`,
                instantOn(w) && asks.length > 0 && slow.length === 0);
        },
    });
    return tc.getOverallResult();
}

// ─── 5. Generate Costs in the case whose world has no loop_costs ─────────────

async function generateCosts(tc) {
    const id = DEFAULT_CASE;
    await withChildApps(tc, async (boot) => {
        localStorage.clear();
        sessionStorage.clear();
        const w = await boot(`mode=mystery&case=${id}`);
        if (!w || !await checkCase(tc, w, id)) return;
        const alerts = [];
        w.alert = (text) => { alerts.push(String(text)); };
        w.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'tests');
        const button = await tc.pollForValue(() => w.document.querySelector('#loop-ui-generate-costs-inline'),
            `[${id}] the Generate Costs button`, SETTLE_TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`[${id}] the Loops panel offers Generate Costs`, !!button);
        if (!button) return;
        const hasLog = await tc.pollForCondition(
            () => (w.centralRegistry.getPublicFunction('sphereState', 'getSphereData')?.() ?? []).length > 0,
            `[${id}] the sphere log to load`, SETTLE_TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`[${id}] the world's sphere log is loaded`, hasLog);
        button.click();
        await tc.pollForCondition(() => loopModeOf(w) || alerts.length > 0, `[${id}] the costs to be generated`, SETTLE_TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`[${id}] no message refused it ([${alerts.join(' | ')}])`, alerts.length === 0);
        tc.reportCondition(`[${id}] the costs are in: Loop mode is on`, loopModeOf(w));
        tc.reportCondition(`[${id}] the panel no longer says there is no cost data`, !w.document.querySelector('.loop-no-costs-message'));
        const costs = w.centralRegistry.getPublicFunction('loops', 'getCostDataManager')?.()?.getCostData?.();
        tc.reportCondition(`[${id}] the costs come from the planner (${costs?.generatedFrom ?? 'no source'})`, !!costs && JSON.stringify(costs).includes('Question 01'));
    });
    return tc.getOverallResult();
}

// ─── 6. A question solved on the page counts at once in Loop mode ───────────

/**
 * PANEL-CLICKS-2 (⚖ the maintainer 2026-12-20, 6cbdbfed): with every panel's "In Loop mode" row on a queue choice, a question
 * solved in the game counts at its FIRST send. The page sends a check again when it stays open, so the sends are counted.
 */
async function questionCountsInLoopMode(tc) {
    const id = DEFAULT_CASE;
    await withChildApps(tc, async (boot) => {
        localStorage.clear();
        sessionStorage.clear();
        const w = await boot(`mode=mystery&case=${id}`);
        if (!w || !await checkCase(tc, w, id)) return;
        w.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'tests');
        const button = await tc.pollForValue(() => w.document.querySelector('#loop-ui-generate-costs-inline'),
            `[${id}] the Generate Costs button`, SETTLE_TIMEOUT_MS, POLL_MS);
        await tc.pollForCondition(() => (w.centralRegistry.getPublicFunction('sphereState', 'getSphereData')?.() ?? []).length > 0,
            `[${id}] the sphere log to load`, SETTLE_TIMEOUT_MS, POLL_MS);
        button?.click();
        tc.reportCondition(`[${id}] Loop mode is on`, await tc.pollForCondition(() => loopModeOf(w), 'loop mode on', SETTLE_TIMEOUT_MS, POLL_MS));
        const loops = w.centralRegistry.getPublicFunction('loops', 'getLoopState')();
        const names = storyOf(w).locations;
        const open = Object.entries(names).filter(([name]) => !checkedOf(w).includes(name));
        tc.reportCondition(`[${id}] questions of the case are open (${open.length})`, open.length > 2);
        // The page counts a question while the queue is parked for the player on the case: a check queued there, its block on Manual.
        const region = [...staticData(w).locations.values()].find((l) => l.name === open[0]?.[0])?.region;
        const gs = (name, ...args) => w.centralRegistry.getPublicFunction('gameState', name)?.(...args);
        loops.clearQueue();
        const from = gs('getCurrentRegion');
        const way = (staticData(w).regions.get(from)?.exits ?? []).find((e) => e.connected_region === region);
        if (from !== region) gs('updatePath', region, way?.name ?? null, from);
        gs('addLocationCheck', open.pop()[0], region);
        for (const v of resolveQueueBlocks(loops.getActionQueue()).visits) if (v.name === region) loops.setBlockMode(region, v.instance, 'manual');
        loops.setInstantMode(true);
        loops.startProcessing();
        tc.reportCondition(`[${id}] the queue is parked for the player in "${region}"`,
            await tc.pollForCondition(() => loops.livePlayRegion?.() === region, `[${id}] the park`, SETTLE_TIMEOUT_MS, POLL_MS));
        w.eventBus.publish('ui:activatePanel', { panelId: 'mysteryPanel' }, 'tests');
        for (const choice of ['append', 'rebuild']) {
            // The Locations panel's row, by its own menu (its question answered yes).
            w.confirm = () => true;
            w.eventBus.publish('ui:activatePanel', { panelId: 'locationsPanel' }, 'tests');
            const strip = await tc.pollForValue(() => w.document.querySelector('[data-panel-id="locations"]'), 'the Locations strip', SETTLE_TIMEOUT_MS, POLL_MS);
            if (!strip.querySelector('select[data-action-id]')) strip.querySelector('.click-actions-strip-toggle').click();
            const menu = await tc.pollForValue(() => strip.querySelector('select[data-action-id="loops.queueLocation"]'), 'the row "In Loop mode"', SETTLE_TIMEOUT_MS, POLL_MS);
            menu.value = choice;
            menu.dispatchEvent(new w.Event('change', { bubbles: true }));
            const [name, questionId] = open.shift();
            const sends = [];
            const d = w.eventDispatcher;
            const { publish } = d;
            d.publish = function record(...args) {
                const at = args.indexOf('user:locationCheck');
                if (at >= 0 && args[at + 1]?.locationName === name) sends.push({ ...args[at + 1] });
                return publish.apply(this, args);
            };
            const queued = () => loops.getActionQueue().filter((a) => a.locationName === name).length;
            try {
                // The framed page solves it and reports it itself. A page still loading loses the request: asked again every 3 s.
                let asked = 0;
                const counted = await tc.pollForCondition(() => {
                    if (!sends.length && Date.now() - asked > 3000) {
                        asked = Date.now();
                        w.eventBus.publish('mystery:autoSolve', { story: id, question: questionId, instant: true }, 'mysteryArchipelago');
                    }
                    return checkedOf(w).includes(name);
                }, `[${id}] "${name}" to count`, SETTLE_TIMEOUT_MS, 10);
                tc.reportCondition(`[${id}] the row on "${choice}": "${name}" (${questionId}) counts at its first send (${sends.length}), not queued (${queued()})`,
                    counted && sends.length === 1 && queued() === 0 && !('loopQueue' in sends[0]));
            } finally { delete d.publish; if (d.publish !== publish) d.publish = publish; }
        }
    });
    return tc.getOverallResult();
}

// ─── 6. The names a mystery keeps back (AN-REVEAL-1) ─────────────────────────

/** Panels read for names, each brought to the front first (the mystery page is a document of its own, not read). */
const READ_PANELS = Object.freeze(['locationsPanel', 'inventoryPanel', 'loopsPanel', 'actionNodesPanel', 'playbackBotPanel', 'clientPanel', 'regionGraphPanel']);

/** What this world may not name now, as `[what, name]`: `what` is a kind and a number, so no report names it either. */
function heldNames(rt) {
    const m = rt.model;
    const out = [];
    m.nodes.forEach((n, i) => { if (!rt.isNodeShown(n.id)) out.push([`visit ${i}`, n.name], ...(n.location ? [[`check of visit ${i}`, n.location]] : [])); });
    m.questions.forEach((q, i) => { if (!rt.shown.questions.has(q.id)) out.push([`question ${i}`, q.name], [`check of question ${i}`, q.location]); });
    m.boons.forEach((b, i) => { if (rt.paperOfItem.has(b.name) && !(rt.held.get(b.name) > 0)) out.push([`paper ${i}`, b.name]); });
    return out;
}

/** The names this world may show now that hold a held one as a part (a paper titled "Hill House"), longest first. */
function freeNames(rt) {
    const m = rt.model;
    const held = heldNames(rt).map(([, name]) => name);
    return [...m.nodes.flatMap((n) => [n.name, n.location]), ...m.questions.flatMap((q) => [q.name, q.location]), ...m.boons.map((b) => b.name)]
        .filter((name) => name && !held.includes(name) && held.some((h) => name.includes(h))).sort((a, b) => b.length - a.length);
}

/** Every text a player can read in the front panels: the drawn text, the hover titles, the pick lists, the graph's labels. */
function readableTexts(w) {
    const doc = w.document;
    const cy = doc.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy ?? null;
    return [
        doc.body.innerText,
        ...[...doc.querySelectorAll('[title]')].filter((e) => e.getClientRects().length).map((e) => e.title),
        ...[...doc.querySelectorAll('datalist option')].map((e) => e.value),
        ...(cy ? cy.elements().map((e) => String(e.style('label') ?? '')) : []),
    ].filter(Boolean);
}

async function heldNamesNowhere(tc) {
    let maskedLines = 0;
    await withChildApps(tc, async (boot) => {
        for (const id of Object.keys(MYSTERY_CASE_PRESETS).filter(isActionNodesCase)) {
            localStorage.clear();
            sessionStorage.clear();
            const w = await boot(`mode=mystery&case=${id}`);
            const rt = w && anRuntime(w);
            if (!rt) continue;
            await tc.pollForCondition(() => loopModeOf(w) && rt.isLoaded(), `[${id}] Loop mode and the world`, SETTLE_TIMEOUT_MS, POLL_MS);
            const discovery = w.centralRegistry.getPublicFunction('discovery', 'refreshReveals');
            tc.reportCondition(`[${id}] discovery offers refreshReveals`, typeof discovery === 'function');
            const look = async (when) => {
                tc.reportCondition(`[${id}] ${when}: something is held back (${heldNames(rt).length} names)`, heldNames(rt).length > 0);
                for (const panelId of READ_PANELS) {
                    w.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
                    const leaks = () => {
                        // Read afresh each time: a paper the visit earned arrives a moment after it.
                        const held = heldNames(rt);
                        const ids = new Set(rt.model.nodes.filter((n) => !rt.isNodeShown(n.id)).map((n) => n.id));
                        const free = freeNames(rt);
                        const texts = readableTexts(w).map((t) => free.reduce((left, name) => left.split(name).join('·'), t));
                        return [
                            ...held.filter(([, name]) => texts.some((t) => t.includes(name))).map(([what]) => what),
                            ...(texts.some((t) => t.split('\n').some((l) => ids.has(l.trim()))) ? ['a region id'] : []),
                        ];
                    };
                    await sleep(400);
                    const clean = await tc.pollForCondition(() => leaks().length === 0, `[${id}] ${when}: ${panelId} to name nothing held`, 3000, POLL_MS);
                    tc.reportCondition(`[${id}] ${when}: ${panelId} names nothing held (${leaks().join(', ') || 'none'})`, clean);
                }
            };
            await look('at load');
            const said = [...w.document.querySelectorAll('.an-card__placeholder')].map((e) => e.textContent);
            tc.reportCondition(`[${id}] a card says what kind of thing is missing (${[...new Set(said)].join(' | ')})`,
                said.some((t) => /^\?\?\? needs /.test(t)));
            tc.reportCondition(`[${id}] a visit is named at load`, rt.model.nodes.some((n, i) => i !== rt.model.startIndex && rt.isNodeShown(n.id)));
            // With "Show unowned items" on, the papers are listed by name; a hidden question still is not. Not every question
            // has a "Solved: ..." item (only one that something needs solved), so the world's items say how many lines to expect.
            w.eventBus.publish('ui:activatePanel', { panelId: 'inventoryPanel' }, 'tests');
            const box = await tc.pollForValue(() => w.document.querySelector('#show-unowned'), `[${id}] "Show unowned items"`, SETTLE_TIMEOUT_MS, POLL_MS);
            if (!box.checked) box.click();
            const lines = () => [...w.document.querySelectorAll('.item-button')].filter((e) => e.getClientRects().length);
            await tc.pollForCondition(() => lines().length > 0, `[${id}] the unowned items to be listed`, SETTLE_TIMEOUT_MS, POLL_MS);
            const hidden = rt.model.questions.filter((q) => !rt.shown.questions.has(q.id));
            const ofHidden = lines().filter((e) => hidden.some((q) => e.dataset.item === `Solved: ${q.location}`));
            const named = lines().filter((e) => hidden.some((q) => `${e.textContent} ${e.title}`.includes(q.location)));
            const items = staticData(w)?.items ?? {};
            const due = hidden.filter((q) => `Solved: ${q.location}` in items).length;
            maskedLines += ofHidden.length;
            tc.reportCondition(`[${id}] "Show unowned items" names no hidden question (${named.length} named; ${ofHidden.length} of ${due} lines masked, ${hidden.length} hidden)`,
                named.length === 0 && ofHidden.length === due && ofHidden.every((e) => e.textContent === 'a question solved' && e.title === 'a question solved'));
            box.click();
            if (playOneNode(tc, w, id)) await look('after one visit');
        }
    });
    tc.reportCondition(`over the cases, a hidden question's line was there to mask (${maskedLines})`, maskedLines > 0);
    return tc.getOverallResult();
}

const TESTS = [
    ['mystery-mode-held-names', 'Mystery mode: no panel names a visit, a question or a paper the case still keeps back',
        'Opens each Action Nodes case link with empty storages and reads the Locations, Inventory, Loops, Action Nodes, Playback '
        + 'Bot, Console and Region Graph panels (text, hover titles, pick lists, graph labels) at load and after one visit: no held name in '
        + 'any of them; a "???" card says what kind of thing is missing; "Show unowned items" lists a hidden question as "a question solved". Storages and host layout put back.',
        heldNamesNowhere],
    ['mystery-mode-question-loop-mode', 'Mystery mode: a question solved in Loop mode counts at once, whatever the panels\' click settings',
        'Opens ?mode=mystery&case=custom-house-fire with empty storages, turns Loop mode on by Generate Costs, sets the Locations '
        + 'panel\'s "In Loop mode" row to "Add it" and then "Rebuild": a solved question is checked at its first send and is not '
        + 'put into the queue. Storages and host layout put back.',
        questionCountsInLoopMode],
    ['mystery-mode-cases', 'Mystery mode: each case link opens its world, the ruled panels, its Loop state and its case',
        'Boots ?mode=mystery&case=<id> for each of the 7 cases in an off-screen iframe: mode mystery, layout "mystery", the '
        + 'case\'s world, exactly the 8 ruled tabs and no other panel module, no welcome card, Loop mode on for the Action '
        + 'Nodes cases and off for Custom House Fire, the Mystery Game panel framing the case; an Action Nodes case '
        + 'performs one node. Storages and host layout put back.',
        everyCase],
    ['mystery-mode-switch-cases', 'Mystery mode: switching cases in one session, re-opening one, and the plain address after',
        'In one storage session: noon-bell (one node performed), last-tide, custom-house-fire (Loop off), noon-bell again '
        + '(what it kept is logged), each the case its link names; then the plain address opens the default mode with '
        + 'Quick Launch and Modules. Storages and host layout put back.',
        switchAndLeave],
    ['mystery-mode-default-and-unknown', 'Mystery mode: no case and an unknown case open Custom House Fire',
        'After last-tide: ?case=no-such-case maps to nothing and opens Custom House Fire (not the restored world); '
        + '?mode=mystery alone opens it too. Storages and host layout put back.',
        defaultAndUnknown],
    ['mystery-mode-bot-custom-house-fire', 'Mystery mode: the Playback Bot plays the Custom House Fire link on the game\'s page',
        'Opens ?mode=mystery&case=custom-house-fire with empty storages, ticks the bot\'s Instant and presses Play: at the end '
        + 'the game\'s page shows every question of the case it lists solved, the story read to its end and papers read, no question was asked '
        + 'for twice, and every location is checked. Storages and host layout put back.',
        (tc) => botPlaysOnThePage(tc, 'custom-house-fire')],
    ['mystery-mode-bot-same-monday', 'Mystery mode: the Playback Bot plays a time-loop case link (The Same Monday)',
        'Opens ?mode=mystery&case=same-monday with empty storages and presses the bot\'s Play: a location that was not '
        + 'checked just before Play is checked, and a node is performed, with Loop mode\'s Instant on. Storages and host layout put back.',
        (tc) => botPlays(tc, 'same-monday')],
    ['mystery-mode-bot-route-clicks', 'Mystery mode: with the Locations panel on "Send the bot", the Playback Bot finishes a time-loop case (The Same Monday)',
        'Opens ?mode=mystery&case=same-monday with empty storages, sets the Locations panel\'s "On click" strip to "Send the '
        + 'bot to check it", clicks a location there (it checks nothing itself), turns Loop mode\'s Instant on and presses the bot\'s Play: the bot finishes, '
        + 'every location is checked and no visit sent a check twice. Storages and host layout put back.',
        (tc) => botPlaysWithPanelOnSendBot(tc, 'same-monday')],
    ['mystery-mode-generate-costs', 'Mystery mode: Generate Costs works in Custom House Fire',
        'Opens ?mode=mystery&case=custom-house-fire with empty storages and presses the Loops panel\'s Generate Costs: no '
        + 'message refuses it, the case\'s locations get costs and Loop mode turns on. Storages and host layout put back.',
        generateCosts],
];

for (const [id, name, description, testFunction] of TESTS) {
    registerTest({
        id,
        name,
        description,
        testFunction,
        category: CATEGORY,
        enabled: false, // enrolled by the substrates config (mystery batch)
    });
}
