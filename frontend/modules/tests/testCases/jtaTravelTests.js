/**
 * In-app: the way out of a Journey to Ascension zone (⚖ the maintainer 2026-12-27). The first exit in a loop needs the zone's Travel
 * task, which locks the rest of the zone until the next loop.
 *
 *   jta-travel-playback-twice — Loops plays one recording, which has no Travel task in it, twice in one loop. The first visit does
 *     Travel, pays, and leaves; the second pays and wins nothing.
 *   jta-travel-playback-stopped — a recording that misses a required task. The playback stops in the zone and Loops says so; the task
 *     and Travel by hand, and the queue goes on.
 *   jta-travel-panel-exit — a click on the exit in the Exits panel does nothing in Loop mode and the panel says so, before Travel and in
 *     the finished zone; set to the Loops queue it is added; with Loop mode off it goes through (⚖ the maintainer 2026-12-27, 688475b1).
 *
 * All on the committed two-zone world, with a way back put in, and a fresh game. They set Loop mode, discovery, the queue, the speed and
 * the click settings themselves and put them back.
 */
import { registerTest } from '../testRegistry.js';
import { restoresSavedQueues } from '../savedQueueIsolation.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import { saveQueue, getSavedQueues } from '../../loops/savedQueueStore.js';
import { PANEL_ACTION_IDS } from '../../regionView/clickActions.js';
import { NOTHING_HERE, refusalOf } from './mazeLeaveEndsWalkTests.js';
import * as jta from '../../jtaSubstrateWrapper/test-helpers.js';

const ZONE = jta.JTA_TEST_REGION;
const NEXT = 'The Village Watch';
const DOOR = `${ZONE} -> ${NEXT}`;
const BACK = 'way back';
const START = 'Start Journey';
const TRAVEL = jta.JTA_LOCTEST_TRAVEL_TASK_ID;
const REQUIRED = [11, 12];
const MANA = 5000;

/** The world, Loop mode on, a fresh game, the panels open; `play(rig)`; then everything back as it was. */
async function inZone(tc, name, play) {
    const gs = getGameStateSingleton();
    const ctx = buildContext({ eventBus: tc.eventBus });
    const L = centralRegistry.getPublicFunction('loops', 'getLoopState')();
    const was = { speed: L.gameSpeed, restart: L.autoRestartQueue, noReset: gs.noManaDepletionReset };
    const until = async (what, cond, ms = 15000) => {
        const ok = await tc.pollForCondition(cond, what, ms, 25);
        tc.reportCondition(what, !!ok);
        return !!ok;
    };
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', auto: true, activatePanel: false }, 'tests');
        return tc.pollForCondition(() => gs.isLoopModeActive === on, `Loop mode ${on ? 'on' : 'off'}`, 10000, 25);
    };
    const showAll = (on) => { const box = document.querySelector('#show-all-regions'); if (box && box.checked !== on) { box.checked = on; box.dispatchEvent(new Event('change')); } };
    let allShown = false;
    const line = (id) => { const el = document.querySelector(id); return el && el.style.display !== 'none' ? el.textContent : ''; };
    const rig = {
        gs, L, ctx, until, loopMode,
        win: () => jta.getJtaIframe().contentWindow,
        open: () => rig.win().getAvailableTasks().map((t) => t.id),
        waits: (room, what) => until(`${what}: the queue waits for the player in ${room}`, () => L.livePlayRegion() === room && gs.getCurrentRegion() === room),
        said: () => line('#loop-feedback-banner'),
        stopped: () => line('#loop-playback-stopped'),
        /** The queue: into the zone, out, and `visits - 1` times back and out again; `modes` of the zone's visits. */
        queue: (modes) => {
            L.clearQueue();
            gs.updatePath(ZONE, START, 'Menu');
            modes.forEach((mode, i) => {
                if (i) gs.updatePath(ZONE, BACK, NEXT);
                gs.updatePath(NEXT, DOOR, ZONE);
                L.setBlockMode(ZONE, i + 1, mode);
                L.setBlockMode(NEXT, i + 1, 'manual');
            });
        },
        /** A recording of `tasks` for the zone's visit `instance`. */
        record: (instance, tasks) => saveQueue(L._rulesHash(), { regionName: ZONE, substrate: 'jta', ordinal: 0, departureExitId: DOOR,
            arrivalExitId: L._recordingTagForBlock(ZONE, instance).arrivalKey,
            actions: tasks.map((actionId) => ({ substrate: 'jta', actionType: 'clickTask', actionId, loops: 1, disabled: false })) }),
        saved: (instance) => getSavedQueues(L._rulesHash(), ZONE, 'jta')
            .filter((q) => q.arrivalExitId === L._recordingTagForBlock(ZONE, instance).arrivalKey).at(-1)?.annotations?.mana?.net,
        /** One task by hand, on the fast clock. */
        task: async (id) => {
            tc.assertEqual(`task ${id} begins`, true, rig.win().performTask(id)?.success === true);
            return until(`task ${id} is done`, () => {
                for (let i = 0; i < 200 && rig.win().getFullState().activeTaskId === id; i++) rig.win().stepTick();
                return rig.win().getFullState().activeTaskId !== id;
            });
        },
    };
    try {
        await loopMode(false); // so that Loop mode on says the load is through
        const rules = await (await fetch(jta.JTA_TEST_PRESET_PATH)).json();
        const rooms = rules.preset_sidecars['1'];
        const out = rooms[ZONE].playable_payload.exits;
        rooms[NEXT].playable_payload.exits.push({ ...out[0], exit_id: BACK, exitName: BACK, targetRegion: ZONE, side: 'W' });
        rules.regions['1'][NEXT].exits.push({ name: BACK, connected_region: ZONE, access_rule: { rule: 'True_' } });
        rules.regions['1'][ZONE].exits.find((e) => e.name === DOOR).access_rule = { rule: 'True_' }; // it asks for an item: a panel's click would do nothing
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: name }, 'tests');
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        if (!await until('the load is through, Loop mode is on', () => gs.isLoopModeActive)) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        for (const [region, data] of tc.stateManager.getStaticData().regions) {
            discoveryStateSingleton.discoverRegion(region);
            for (const exit of data.exits ?? []) discoveryStateSingleton.discoverExit(region, exit.name);
        }
        for (const panelId of ['regionsPanel', 'jtaSubstrateWrapperPanel', 'exitsPanel', 'loopsPanel']) tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
        if (!await until('the panels are there', () => !!document.querySelector('#show-all-regions') && !!document.querySelector('#loop-feedback-banner'))) return tc.getOverallResult();
        allShown = document.querySelector('#show-all-regions').checked;
        showAll(false); // ticked, a click on an exit shows the region behind it
        if (gs.getCurrentRegion() !== ZONE) jta.moveToRegion(ZONE, gs.getCurrentRegion());
        if (!await jta.waitForJtaActive(tc) || !await jta.resetJtaSaveAndReload(tc)) {
            tc.reportCondition('in the zone, with a fresh game', false);
            return tc.getOverallResult();
        }
        L.setAutoRestartQueue(false);
        L.setGameSpeed(10000);
        gs.noManaDepletionReset = false;
        gs.maxMana = gs.currentMana = MANA; // no visit here runs out
        await play(rig);
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        showAll(allShown);
        for (const i of [1, 2]) L.setBlockInstant(ZONE, i, false);
        L.setAutoRestartQueue(was.restart);
        L.setGameSpeed(was.speed);
        L.clearQueue();
        gs.noManaDepletionReset = was.noReset;
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

const start = (L) => L.restartFromStart({ autoStart: true, newLoop: true });

const twice = (tc) => inZone(tc, 'jta-travel-playback-twice', async ({ gs, L, until, waits, queue, record, saved, win }) => {
    queue(['playback', 'playback']);
    for (const visit of [1, 2]) { record(visit, REQUIRED); L.setBlockInstant(ZONE, visit, true); }
    const visits = [];
    // A visit begins with its playback: a new loop does not move a player who stands in the zone already.
    const controller = substrateRegistry.get('jta').getPlaybackController();
    const own = controller.replayActions;
    controller.replayActions = (...args) => {
        visits.push({ came: gs.getCurrentMana(), loop: gs.getLoopResetCount() });
        return own.apply(controller, args);
    };
    const onMove = ({ oldRegion, newRegion }) => {
        if (oldRegion === ZONE && newRegion === NEXT && visits.length) Object.assign(visits.at(-1), { paid: visits.at(-1).came - gs.getCurrentMana(), left: gs.getLoopResetCount() });
    };
    tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');
    try {
        start(L);
        if (!await waits(NEXT, 'the first visit')) return;
        const first = visits.at(-1);
        const done = () => win().getCurrentRunActions().filter((a) => a.type === 'task' && a.zone_id === 0).map((a) => a.task_id);
        tc.assertEqual('the first visit did the recorded tasks and then Travel', JSON.stringify([...REQUIRED, TRAVEL]), JSON.stringify(done()));
        tc.reportCondition(`it paid for them (${first.paid})`, first.paid > 0);
        tc.assertEqual('the recording says what it paid, Travel too', Math.round(-first.paid), Math.round(saved(1)));
        const items = JSON.stringify(win().getFullState().items);
        window.eventDispatcher.publish('test', 'user:regionMove', { sourceRegion: NEXT, targetRegion: ZONE, exitName: BACK }, { initialTarget: 'bottom' });
        if (!await until('the second visit leaves', () => visits.at(-1) !== first && visits.at(-1).paid !== undefined)) return;
        tc.assertEqual('the second visit, in the same loop, paid nothing', `0, ${first.loop}`, `${Math.round(visits.at(-1).paid)}, ${visits.at(-1).left}`);
        tc.assertEqual('nothing was done or won in it', `${JSON.stringify([...REQUIRED, TRAVEL])} ${items}`, `${JSON.stringify(done())} ${JSON.stringify(win().getFullState().items)}`);
    } finally {
        controller.replayActions = own;
        tc.eventBus.unsubscribe('gameState:regionChanged', onMove, 'tests');
    }
});

const stopped = (tc) => inZone(tc, 'jta-travel-playback-stopped', async ({ gs, L, until, queue, record, open, task, stopped: line }) => {
    queue(['playback']);
    record(1, REQUIRED.slice(0, 1));
    L.setBlockInstant(ZONE, 1, true);
    start(L);
    if (!await until('the playback has stopped, and Loops says so', () => line().includes(`The recording of ${ZONE} stopped before the exit.`))) return;
    tc.assertEqual('the zone is the player\'s, its missed task is open, Travel is not', `${ZONE} ${ZONE} true false`,
        `${gs.getCurrentRegion()} ${L.livePlayRegion()} ${open().includes(REQUIRED[1])} ${open().includes(TRAVEL)}`);
    if (!await task(REQUIRED[1]) || !await task(TRAVEL)) return;
    await until('left by hand, and the line is gone', () => gs.getCurrentRegion() === NEXT && line() === '');
});

const panelExit = (tc) => inZone(tc, 'jta-travel-panel-exit', async ({ gs, L, ctx, until, loopMode, waits, queue, task }) => {
    const card = () => [...document.querySelectorAll('.exit-card[data-exit]')].find((el) => JSON.parse(decodeURIComponent(el.dataset.exit)).name === DOOR);
    const click = async (what) => {
        tc.eventBus.publish('ui:activatePanel', { panelId: 'exitsPanel' }, 'tests');
        const shown = await tc.pollForValue(card, `${what}: the exit is shown`, 15000, 50);
        tc.reportCondition(`${what}: the exit is shown`, !!shown);
        shown?.click();
        return !!shown;
    };
    const path = () => gs.getPath().map((e) => e.destinationRegion).join(', ');
    await ctx.setSetting('moduleSettings.exits.clickActions', { enabled: true, exit: { 'path.takeExit': 'now' } });
    queue(['manual']);
    start(L);
    if (!await waits(ZONE, 'the visit')) return;
    const nothing = async (what) => {
        await new Promise((r) => { setTimeout(r, 300); });
        tc.assertEqual(`${what}: the click does nothing, and the panel says so`, `${ZONE} ${path0} ${NOTHING_HERE}`, `${gs.getCurrentRegion()} ${path()} ${refusalOf('exits')}`);
    };
    let path0 = path();

    if (!await click('before Travel')) return;
    await nothing('before Travel');

    // The same click, set to the Loops queue, while the queue does not wait for the player here.
    queue(['manual']);
    gs.updatePath(ZONE, BACK, NEXT);
    await ctx.setSetting('moduleSettings.exits.clickActions', { enabled: true, exit: { 'path.takeExit': 'now', [PANEL_ACTION_IDS.queueExit]: 'append' } });
    const before = path();
    if (!await click('set to the queue')) return;
    await until('set to the queue: the way out is added, the player stays', () => path() === `${before}, ${NEXT}` && gs.getCurrentRegion() === ZONE, 5000);
    await ctx.setSetting('moduleSettings.exits.clickActions', { enabled: true, exit: { 'path.takeExit': 'now' } });
    L.setBlockMode(ZONE, 2, 'manual');
    start(L);
    if (!await waits(ZONE, 'the next loop')) return;

    // Travel itself leaves a zone with one exit; the click is tried at the second visit.
    for (const id of REQUIRED) if (!await task(id)) return;
    if (!await task(TRAVEL)) return;
    if (!await waits(NEXT, 'after Travel')) return;
    window.eventDispatcher.publish('test', 'user:regionMove', { sourceRegion: NEXT, targetRegion: ZONE, exitName: BACK }, { initialTarget: 'bottom' });
    if (!await waits(ZONE, 'back in the finished zone')) return;
    path0 = path();
    if (!await click('after Travel')) return;
    await nothing('after Travel');

    // The control: Loop mode off.
    if (!await loopMode(false)) return;
    tc.assertEqual('Loop mode off: the player is still in the zone', ZONE, gs.getCurrentRegion());
    if (!await click('Loop mode off')) return;
    await until('Loop mode off: the click goes through', () => gs.getCurrentRegion() === NEXT, 5000);
});

for (const [id, name, testFunction, description] of [
    ['jta-travel-playback-twice', 'JtA: a playback does the zone\'s Travel task before it leaves, once per loop', twice,
        'Loops plays a recording without Travel twice in one loop: the first visit does Travel and pays, the second pays and wins nothing.'],
    ['jta-travel-playback-stopped', 'JtA: a playback that missed a required task stops in the zone', stopped,
        'Loops says that the recording stopped before the exit; the rest by hand, and the queue goes on.'],
    ['jta-travel-panel-exit', 'JtA: a click on an exit in a panel does nothing in Loop mode', panelExit,
        'The panel says so, before Travel and after it; set to the Loops queue it is added; with Loop mode off it goes through.'],
]) registerTest({ id, name, description, testFunction: restoresSavedQueues(testFunction), category: 'JtA travel', enabled: false });
