/**
 * In-app: whatever removes the queue entries that brought the player here starts a new loop at once (⚖ the maintainer 2026-12-27,
 * 78d66532). Real clicks; each row counts the new loops and reads the mana. The question before it is answered by its real
 * buttons: Escape and Cancel, and nothing has changed; then "Start a new loop".
 *
 *   removed-way-cross — ✕ on a done check in a room the queue has been through (⚖ the maintainer 2026-12-28, 9b317dbc), then on a done move:
 *     each starts one new loop, and the queue runs from its first entry.
 *   maze-queue-click-in-block — clicks in the blocks of the Loops panel (⚖ the maintainer 2026-12-28, 9b317dbc, b5f433af): an exit in the
 *     second room's block replaces its way out, what no longer fits is grey; "Explore Region" in the room being played goes before its
 *     way out, not asked; both in a room the queue has been through ask, and then a new loop starts.
 *   removed-way-trim — "Trim Path" at an earlier room, in the Regions panel.
 *   removed-way-paused-step — paused, ✕ on the first move, then Step: nothing is played from a room the player isn't in.
 *   removed-way-ascension — Journey to Ascension: "Trim Path" at the zone the player came through.
 *
 * The maze rows load and restore their world as `mazeQueueSkipTests.js` does; the last one puts its own things back.
 */
import { registerTest } from '../testRegistry.js';
import { restoresSavedQueues } from '../savedQueueIsolation.js';
import { showAllOff } from '../showAllBox.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { ALREADY_THROUGH, NEW_LOOP_NO, NEW_LOOP_YES } from '../../loops/askNewLoop.js';
import { ROOT_CLASS } from '../../commonUI/questionWindow.js';
import * as jta from '../../jtaSubstrateWrapper/test-helpers.js';
import { ROOM } from './mazeLeaveEndsWalkTests.js';
import { EAST, FAR, WAY, byExit, inBlock, rowsOf } from './mazeQueueSkipTests.js';

const CATEGORY = 'Way here removed';
const row = rowsOf(CATEGORY);

/** A click that would start a new loop: answered by Escape and by Cancel, which change nothing, then "Start a new loop". */
export async function asked(tc, gs, L, what, click, says = 'a new loop starts now') {
    const windows = () => [...document.querySelectorAll(`.${ROOT_CLASS}`)];
    const now = () => JSON.stringify([gs.getPath(), gs.getCurrentRegion(), gs.loopResetCount, L.currentActionIndex, L.livePlayRegion(), L.isPaused]);
    const was = now();
    const heard = [];
    const hear = (e) => heard.push(e.key);
    document.addEventListener('keydown', hear);
    try {
        for (const label of ['Escape', NEW_LOOP_NO, NEW_LOOP_YES]) {
            await click();
            const shown = await tc.pollForValue(() => windows()[0], `${what}: the question`, 4000, 10);
            if (!shown) return;
            const box = shown.querySelector('[role="alertdialog"]').getBoundingClientRect();
            tc.assertEqual(`${what}: one window, over everything, the keys on ${NEW_LOOP_NO}`, `1 true ${NEW_LOOP_NO}`,
                `${windows().length} ${shown.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))} ${document.activeElement?.textContent}`);
            tc.reportCondition(`${what}: it says that a new loop starts`, shown.textContent.includes(says));
            const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
            press('c');
            if (label === 'Escape') press(label);
            else [...shown.querySelectorAll('button')].find((b) => b.textContent === label)?.click();
            tc.assertEqual(`${what}, ${label}: the window is gone`, 0, windows().length);
            if (label !== NEW_LOOP_YES) {
                await new Promise((r) => { setTimeout(r, 150); });
                tc.assertEqual(`${what}, ${label}: nothing has changed`, was, now());
            }
        }
        tc.assertEqual(`${what}: no key pressed in the window reaches the page`, '', heard.join());
    } finally { document.removeEventListener('keydown', hear); L._closeQuestion(); }
}

/** What is told of new loops, and the mana paid between now and the first of them. */
export function watch(tc, gs) {
    const mana = gs.getCurrentMana();
    const seen = { told: [], paid: null, loops: gs.loopResetCount };
    const reset = gs.triggerLoopReset;
    gs.triggerLoopReset = (...args) => { seen.paid ??= mana - gs.getCurrentMana(); return reset.apply(gs, args); };
    const on = (name) => { const f = () => seen.told.push(name); tc.eventBus.subscribe(name, f, 'tests'); return () => tc.eventBus.unsubscribe(name, f, 'tests'); };
    const offs = ['gameState:loopReset', 'loopState:loopReset'].map(on);
    seen.off = () => { offs.forEach((f) => f()); delete gs.triggerLoopReset; };
    seen.isOne = (what) => tc.assertEqual(`${what}: one new loop, told once, nothing paid on the way to it`, '1 gameState:loopReset,loopState:loopReset 0',
        `${gs.loopResetCount - seen.loops} ${seen.told.join()} ${seen.paid}`);
    seen.isNone = (what) => tc.assertEqual(`${what}: no new loop`, '0 ', `${gs.loopResetCount - seen.loops} ${seen.told.join()}`);
    return seen;
}

/** The button "Trim Path" of the block of the FIRST visit to `region` in the Regions panel: of its blocks the one with the lowest number. */
async function trimAt(tc, gs, region) {
    tc.eventBus.publish('ui:activatePanel', { panelId: 'regionsPanel' }, 'tests');
    tc.eventBus.publish('ui:navigateToRegion', { regionName: region }, 'commonUI');
    const visits = gs.getPath().filter((e) => e.type === 'regionMove' && e.destinationRegion === region).length;
    const blocks = () => [...document.querySelectorAll('.regions-panel-container .region-block')].filter((b) => b.dataset.region === region);
    const eachItsOwn = () => blocks().length === visits && blocks().every((b) => Number(b.dataset.uid) > 0); // `all_<name>` with Show All
    await tc.pollForCondition(eachItsOwn, `${region} has a block for each visit`, 10000, 50);
    tc.reportCondition(`${region} has a block for each of its ${visits} visits`, eachItsOwn());
    if (!eachItsOwn()) return;
    const first = () => blocks().sort((a, b) => a.dataset.uid - b.dataset.uid)[0]?.querySelector('.trim-path-btn');
    const button = await tc.pollForValue(first, `the first visit to ${region} has its Trim Path button`, 10000, 50);
    tc.reportCondition(`the first visit to ${region} has its Trim Path button`, !!button);
    button?.click();
}
export const entries = (gs) => gs.getPath().map((e) => e.destinationRegion ?? e.locationName).join(' ');

row('removed-way-cross', 'Loops: ✕ on a move already made starts a new loop',
    'A generated maze world in Loop mode, rooms played by hand. ✕ on a done check in the first room, the player in the second, and then ✕ on a done move: each starts one new loop, and the queue runs from its first entry.',
    async (tc, { gs, L, queue, begin, leave, waits, remove }) => {
        const check = [...tc.stateManager.getStaticData().regions].flatMap(([, r]) => r.locations ?? [])[0]?.name;
        tc.reportCondition('the world has a check to queue', !!check);
        queue([], 'manual');
        gs.addLocationCheck(check, ROOM);
        for (const [from, to, exit] of [WAY.toEast, WAY.toFar, WAY.fromFar]) gs.updatePath(to, exit, from);
        await begin();
        await waits(ROOM);
        await leave(WAY.toEast);
        await waits(EAST);
        let seen = watch(tc, gs);
        try {
            await asked(tc, gs, L, '✕ on a done check', () => remove(1), ALREADY_THROUGH);
            await waits(ROOM);
            seen.isOne('✕ on a done check');
            tc.assertEqual('the check is gone, the rest of the queue stays', `${EAST} ${FAR} ${EAST}`, entries(gs));
        } finally { seen.off(); }
        await leave(WAY.toEast);
        await waits(EAST);
        await leave(WAY.toFar);
        await waits(FAR);
        seen = watch(tc, gs);
        try {
            await asked(tc, gs, L, '✕ on a done move', () => remove(2));
            await waits(ROOM);
            seen.isOne('✕ on a done move');
            tc.assertEqual('the rest of the queue stays', `${EAST} ${EAST}`, entries(gs));
            tc.assertEqual('nothing is done yet, and the pool is full', '0 0 full', `${L.currentActionIndex} ${L.getActionQueue().filter((e) => e.completed).length} ${gs.getCurrentMana() === gs.getMaxMana() ? 'full' : gs.getCurrentMana()}`);
        } finally { seen.off(); }
    });

row('maze-queue-click-in-block', 'Loops: a click in a block acts at that block; in one the queue has been through it asks first',
    'A generated maze world in Loop mode, rooms played by hand. An exit clicked in the second room\'s block replaces its way out. "Explore Region" in the room being played goes before its way out. An exit and "Explore Region" in the first room, which the queue has been through: the app asks, and then one new loop starts.',
    async (tc, { gs, L, ui, queue, begin, leave, waits, rowsAre }) => {
        const plan = () => gs.getPath().map((e) => (e.type === 'regionMove' ? `${e.sourceRegion}>${e.destinationRegion}` : `${e.actionName}@${e.sourceRegion}`)).join(' ');
        const said = (...ways) => ways.map((w) => (typeof w === 'string' ? w : `${w[0]}>${w[1]}`)).join(' ');
        const explore = (el) => el.querySelector('.explore-btn');
        const windows = () => document.querySelectorAll(`.${ROOT_CLASS}`).length;
        const { toEast, toFar, fromFar, fromEast, toWest } = WAY;
        queue([toEast, toFar, fromFar, fromEast], 'manual');
        ui.click(); // to the blocks
        (await inBlock(tc, EAST, byExit(fromEast)))?.click();
        tc.assertEqual('the second room is left by the clicked exit, the rest stays', said(toEast, fromEast, fromFar, fromEast), plan());
        ui.click();
        await rowsAre("expected, expected, doesn't fit, doesn't fit");
        await begin();
        await waits(ROOM);
        await leave(toEast);
        await waits(EAST);
        ui.click();
        const loops = gs.loopResetCount;
        (await inBlock(tc, EAST, explore))?.click();
        tc.assertEqual('in the room being played: before its way out, not asked, no new loop, and the queue is at it',
            `${said(toEast, `explore@${EAST}`, fromEast, fromFar, fromEast)}; 0 windows, 0 loops, entry 1, ${EAST}`,
            `${plan()}; ${windows()} windows, ${gs.loopResetCount - loops} loops, entry ${L.currentActionIndex}, ${L.livePlayRegion()}`);
        await asked(tc, gs, L, 'Explore in the first room', async () => (await inBlock(tc, ROOM, explore))?.click(), ALREADY_THROUGH);
        await waits(ROOM);
        tc.assertEqual('it is there, before the way out, after one new loop', `${said(`explore@${ROOM}`, toEast, `explore@${EAST}`, fromEast, fromFar, fromEast)}, 1`, `${plan()}, ${gs.loopResetCount - loops}`);
        await leave(toEast);
        await waits(EAST);
        await asked(tc, gs, L, 'another exit in the first room', async () => (await inBlock(tc, ROOM, byExit(toWest)))?.click(), 'This changes a move that brought you here');
        await waits(ROOM);
        tc.assertEqual('its way out is changed, everything else stays, after one new loop', `${said(`explore@${ROOM}`, toWest, `explore@${EAST}`, fromEast, fromFar, fromEast)}, 2`, `${plan()}, ${gs.loopResetCount - loops}`);
    });

row('removed-way-trim', 'Loops: Trim Path at an earlier room starts a new loop',
    'A generated maze world in Loop mode, rooms played by hand. "Trim Path" at the second room while the player is in the third: one new loop, nothing paid, and the queue plays up to the second room again.',
    async (tc, { gs, L, queue, begin, leave, waits }) => {
        queue([WAY.toEast, WAY.toFar, WAY.fromFar], 'manual');
        await begin();
        await waits(ROOM);
        await leave(WAY.toEast);
        await waits(EAST);
        await leave(WAY.toFar);
        await waits(FAR);
        const seen = watch(tc, gs);
        const putBack = showAllOff();
        try {
            await asked(tc, gs, L, 'Trim Path', () => trimAt(tc, gs, EAST));
            await waits(ROOM);
            seen.isOne('Trim Path');
            tc.assertEqual('the queue ends at the room', EAST, entries(gs));
            tc.assertEqual('nothing is done yet', 0, L.getActionQueue().filter((e) => e.completed).length);
        } finally { seen.off(); putBack(); }
    });

row('removed-way-paused-step', 'Loops: paused, the first move taken out, then Step',
    'A generated maze world in Loop mode, every room a Bot block. A Step walks into the second room and pauses there, and ✕ takes out the first move: the player is back at the start, still paused. Step plays nothing from a room the player is not in.',
    async (tc, { gs, p, L, queue, remove }) => {
        queue([WAY.toEast, WAY.toFar], 'bot');
        await tc.pollForCondition(() => gs.getCurrentRegion() === ROOM && p()?.currentRegionId === ROOM, 'the player is at the start', 8000, 20);
        document.querySelector('#loop-ui-step')?.click();
        await tc.pollForCondition(() => !!p()._visualizer?.isWalking(), 'the Step walks', 8000, 5);
        p()._visualizer.setRate(20);
        const stopped = await tc.pollForCondition(() => L.getProcessingState() === 'paused' && gs.getCurrentRegion() === EAST, 'the Step ends paused in the second room', 15000, 25);
        tc.reportCondition(`the Step ends paused in the second room (${L.getProcessingState()} in ${gs.getCurrentRegion()})`, !!stopped);
        if (!stopped) return;
        const seen = watch(tc, gs);
        try {
            await asked(tc, gs, L, '✕ while paused', () => remove(1));
            await tc.pollForCondition(() => gs.getCurrentRegion() === ROOM, 'the player is back at the start', 5000, 25);
            seen.isOne('✕ while paused');
            tc.assertEqual('back at the start, still paused', `${ROOM} paused`, `${gs.getCurrentRegion()} ${L.getProcessingState()}`);
            const mana = gs.getCurrentMana();
            document.querySelector('#loop-ui-step')?.click();
            await new Promise((r) => { setTimeout(r, 700); });
            tc.assertEqual('Step: the player stays, nothing is done or paid', `${ROOM} 0 0`,
                `${gs.getCurrentRegion()} ${L.getActionQueue().filter((e) => e.completed).length} ${mana - gs.getCurrentMana()}`);
        } finally { seen.off(); L.setPaused(false); }
    });

async function ascension(tc) {
    const L = (await import('../../loops/loopStateSingleton.js')).default;
    const gs = getGameStateSingleton();
    const [START, ZONE] = [jta.JTA_TEST_START_REGION, jta.JTA_TEST_REGION];
    const said = (what, ok) => { tc.reportCondition(what, !!ok); return !!ok; };
    await tc.loadRulesFromFile(jta.JTA_TEST_PRESET_PATH);
    await tc.stateManager.pingWorker('after-rules-load', 3000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'jtaSubstrateWrapperPanel' });
    jta.moveToRegion(ZONE, START);
    let win = await jta.waitForJtaActive(tc);
    if (win) win = await jta.resetJtaSaveAndReload(tc);
    if (!said('in the zone, with a fresh game', win)) return tc.getOverallResult();
    const [noReset, speed] = [gs.noManaDepletionReset, L.gameSpeed];
    let seen = null;
    let putBack = null;
    try {
        if (!said('Loop mode is on', await jta.eventually(tc, () => gs.isLoopModeActive === true, 'Loop mode is on', 5000, 50))) return tc.getOverallResult();
        gs.noManaDepletionReset = true;
        L.setGameSpeed(10000);
        const out = jta.readRegionExits(ZONE)[0];
        const door = out.exitName ?? out.exit_id;
        const way = tc.stateManager.getStaticData().regions.get(START).exits.find((e) => e.connected_region === ZONE)?.name;
        L.clearQueue();
        gs.updatePath(ZONE, way, START);
        gs.updatePath(out.targetRegion, door, ZONE);
        for (const region of [ZONE, out.targetRegion]) L.setBlockMode(region, 1, 'manual');
        L.startProcessing();
        if (!said('the zone waits for the player', await jta.eventually(tc, () => L.livePlayRegion() === ZONE, 'the zone waits for the player', 8000, 50))) return tc.getOverallResult();
        window.eventDispatcher?.publish('test', 'user:regionMove', { sourceRegion: ZONE, targetRegion: out.targetRegion, exitName: door }, { initialTarget: 'bottom' });
        if (!said('the player is in the next zone', await jta.eventually(tc, () => gs.getCurrentRegion() === out.targetRegion, 'the next zone', 8000, 50))) return tc.getOverallResult();
        seen = watch(tc, gs);
        putBack = showAllOff();
        await asked(tc, gs, L, 'Trim Path', () => trimAt(tc, gs, ZONE));
        said('the queue brings the player to the first zone again', await jta.eventually(tc, () => gs.loopResetCount > seen.loops && L.livePlayRegion() === ZONE || gs.getCurrentRegion() === ZONE, 'the first zone', 8000, 50));
        seen.isOne('Trim Path out of a zone');
        tc.assertEqual('the queue ends at the zone', ZONE, entries(gs));
    } finally {
        seen?.off();
        putBack?.();
        L.clearQueue();
        L.setGameSpeed(speed);
        gs.noManaDepletionReset = noReset;
        gs.setLoopModeActive(false);
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'removed-way-ascension', category: 'Way here removed', enabled: false,
    name: 'Loops: Trim Path out of a zone of Journey to Ascension starts a new loop',
    description: 'The queue brings the player into a zone and on into the next. "Trim Path" at the first zone: one new loop, nothing paid before it, and the queue plays up to that zone again.',
    testFunction: restoresSavedQueues(ascension),
});
