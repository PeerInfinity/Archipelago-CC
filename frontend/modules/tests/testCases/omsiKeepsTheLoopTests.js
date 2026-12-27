/**
 * In-app: Idle Loops rooms keep their state until the next loop, and each queue entry has its own list (⚖ the maintainer
 * 2026-12-27, 2642d1fe).
 *
 *   omsi-rooms-keep-their-state — A, B, A, B on Playback in one loop: the pots pay once, the gold goes along, no new loop, and
 *     in the next loop the first visit costs what it did before.
 *   omsi-list-per-entry — A, B, A by hand: each entry its own list, an empty one stops the game; the lists are there again after
 *     a recording, after the Bot, after a new loop and after the queue was cleared and built again.
 *
 * Both count the errors the game's page throws: there may be none. Each loads its own world, and puts the queue, Loop mode, the
 * speed, the saved queues and the game's progress back.
 */
import { registerTest } from '../testRegistry.js';
import { restoresSavedQueues } from '../savedQueueIsolation.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getSavedQueues, saveQueue } from '../../loops/savedQueueStore.js';
import { analyzeFittingQueue } from '../../loopStats/fittingAnalysis.js';
import * as omsi from '../../omsiSubstrateWrapper/test-helpers.js';

const A = omsi.OMSI_REGION_SPLIT_R0;
const B = omsi.OMSI_REGION_SPLIT_R1;
const MAZE = omsi.OMSI_REGION_SPLIT_MAZE;
const A_TO_B = { from: A, to: B, exit: omsi.OMSI_REGION_SPLIT_R0_TO_R1 };
const B_TO_A = { from: B, to: A, exit: omsi.OMSI_REGION_SPLIT_R1_TO_R0 };
const POOL = 5000;
const POTS = 'Smash Pots', LOCKS = 'Pick Locks';
const round = (n) => Math.round(n * 1000) / 1000;
const read = (code) => omsi.omsiEval(code);
const list = () => omsi.omsiReadQueue().map((e) => `${e.name} x${e.loops}`).join(', ');
const pots = () => Number(read('towns[0].goodTempPots'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const door = () => omsi.bridgeState().syntheticExits.find((e) => [A, B].includes(e.targetRegion))?.name;
/** The room explored to its end, with five good pots and one good lock found. */
const explore = () => read(`Object.assign(towns[0], { expWander: 5500 }); adjustAll(); Object.assign(towns[0], { checkedPots: towns[0].totalPots,
    checkedLocks: towns[0].totalLocks, goodPots: 5, goodTempPots: 5, goodLocks: 1, goodTempLocks: 1 }); 1`);

/** Both rooms explored, the player in the first; `work` gets what it needs, and everything is put back after it. */
async function inTheTwoRooms(tc, work) {
    const L = (await import('../../loops/loopStateSingleton.js')).default;
    const gs = getGameStateSingleton();
    const check = (what, ok) => { tc.reportCondition(what, !!ok); return !!ok; };
    const must = (what, ok) => { if (!check(what, ok)) throw new Error(`cannot go on: ${what}`); };
    const until = (f, what, ms = 10000) => omsi.eventually(tc, f, what, ms, 50);
    await tc.loadRulesFromFile(omsi.OMSI_REGION_SPLIT_PRESET_PATH);
    await tc.stateManager.pingWorker('after-rules-load', 3000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'omsiSubstrateWrapperPanel' });
    if (!check('omsi bridge booted', await omsi.waitForOmsiBridge(tc))) return tc.getOverallResult();
    const [noReset, speed] = [gs.noManaDepletionReset, L.gameSpeed];
    const errors = [];
    const page = omsi.getOmsiIframe().contentWindow;
    const onError = (e) => errors.push(e.message);
    page.addEventListener('error', onError);
    const parks = [];
    const t = {
        L, gs, check, must, until,
        async park(hops, mode) {
            const park = await omsi.parkManualBlocks(tc, hops, mode);
            must(`the queue is built, ${mode}`, park);
            parks.push(park);
        },
        waitsIn: async (room, visit) => must(`the queue waits in ${room}, visit ${visit}`, await until(() => L._manualActionEntered
            && L.entryInPlay() === `${room}#${visit}` && omsi.bridgeState().activeRegionId === room
            && omsi.bridgeState().entry === `${room}#${visit}`, `${room} visit ${visit}`)),
        async newLoop() {
            L.restartFromStart();
            must('a new loop waits in the maze', await until(() => L._manualRegionName === MAZE && gs.getCurrentRegion() === MAZE, 'the maze'));
        },
        async fillThePool() {
            gs.gainMana(POOL);
            must('the pool is filled', await until(() => omsi.readPool() >= POOL, 'the pool is filled'));
        },
        intoA: () => omsi.moveToRegion(A, MAZE, omsi.OMSI_REGION_SPLIT_MAZE_TO_R0),
        write(...steps) { omsi.omsiClearQueue(); for (const [name, loops] of steps) omsi.omsiAppendAction(name, loops); },
        takeTheExit: () => read(`getActionPrototype(${JSON.stringify(door())}).finish()`),
    };
    try {
        omsi.resetOmsiEngineProgress(['Wander']);
        for (const room of [A, B, A]) {
            omsi.moveToRegion(room);
            must(`in ${room}`, await until(() => omsi.bridgeState()?.activeRegionId === room, room, 20000));
            explore();
        }
        await work(t);
        tc.assertEqual('no error in the game\'s page', '', errors.join(' | '));
    } catch (e) {
        check(`the test went through: ${e.message}`, false);
    } finally {
        page.removeEventListener('error', onError);
        omsi.pressPause();
        gs.noManaDepletionReset = noReset;
        for (const park of parks) for (const [room] of park.instances) for (const visit of [1, 2]) L.setBlockInstant(room, visit, false);
        L.clearQueue();
        for (const park of parks.reverse()) omsi.unparkManualBlocks(park);
        L.setGameSpeed(speed);
        omsi.omsiClearQueue();
        omsi.resetOmsiEngineProgress(['Wander']);
    }
    return tc.getOverallResult();
}

const roomsKeepTheirState = (tc) => inTheTwoRooms(tc, async ({ L, gs, must, until, park, waitsIn, newLoop, fillThePool, intoA, write, takeTheExit }) => {
    const visits = [[A, 1], [B, 1], [A, 2], [B, 2]];
    gs.noManaDepletionReset = true;
    await park([A_TO_B, B_TO_A, A_TO_B, B_TO_A], 'record');
    for (const [room, visit] of visits) { // recorded without playing: the plan is the recording
        await waitsIn(room, visit);
        write([POTS, 5], [LOCKS, 1]);
        takeTheExit();
    }
    const kept = (room, n) => getSavedQueues(L._rulesHash(), room, 'omsi').length >= n;
    must('the recordings are kept', await until(() => kept(A, 2) && kept(B, 1), 'the recordings are kept'));
    gs.noManaDepletionReset = false;
    for (const [room, visit] of visits) {
        L.setBlockMode(room, visit, 'playback');
        L.setBlockInstant(room, visit, true);
    }

    /** One loop: what each visit cost, counted by its move, and the gold at that move. */
    const oneLoop = async () => {
        await newLoop();
        await fillThePool();
        const [loops, had] = [gs.getLoopResetCount(), gs.getLoopMana()];
        const cost = [0];
        const gold = [];
        const stop = [
            tc.eventBus.subscribe('substrate:visitMana', (d) => { if (d.substrateId === 'omsi') cost[cost.length - 1] -= d.net; }, 'tests'),
            tc.eventBus.subscribe('substrate:resourceDelta', (d) => { if (d.substrateId === 'omsi' && !d.uncounted) cost[cost.length - 1] -= d.amount; }, 'tests'),
        ];
        const watcher = omsi.watchRegionMoves();
        const seen = () => watcher.moves.filter((m) => [A, B].includes(m.sourceRegion));
        const onMove = tc.eventBus.subscribe('gameState:regionChanged', (d) => {
            if (![A, B].includes(d.oldRegion)) return;
            gold.push(Number(read('resources.gold')));
            cost.push(0);
        }, 'tests');
        try {
            intoA();
            const through = await until(() => seen().length >= 4, 'four visits were played', 20000);
            await until(() => round(had - gs.getLoopMana()) === round(cost.reduce((a, b) => a + b, 0)), 'the pool has paid', 3000);
            await pause(300);
            must('four visits were played', through);
            tc.assertEqual('in this order', 'A B A B', seen().map((m) => (m.sourceRegion === A ? 'A' : 'B')).join(' '));
            tc.assertEqual('no new loop', loops, gs.getLoopResetCount());
            tc.assertEqual('the pool has lost what the visits cost', round(cost.reduce((a, b) => a + b, 0)), round(had - gs.getLoopMana()));
        } finally {
            watcher.stop();
            for (const f of [...stop, onMove]) f?.();
        }
        return { cost: cost.slice(0, 4).map(round), gold: gold.slice(0, 4) };
    };
    const first = await oneLoop();
    tc.log(`cost ${first.cost.join(' ')}, gold ${first.gold.join(' ')}`);
    tc.reportCondition(`B costs a little less than A, for the levels came along: ${first.cost[1]} and ${first.cost[0]}`,
        first.cost[1] < first.cost[0] && first.cost[1] > 0.9 * first.cost[0]);
    tc.reportCondition(`with nothing left in the rooms the second visits cost much more: ${first.cost[2]} and ${first.cost[3]}`,
        Math.min(first.cost[2], first.cost[3]) > 3 * first.cost[0]);
    tc.assertEqual('the gold goes along and is found once in each room', JSON.stringify([1, 2, 2, 2].map((n) => n * first.gold[0])), JSON.stringify(first.gold));
    // "May not finish" goes by this: nothing at the first room, in the second what the recording of the first brings. No item is
    // known behind a room played by hand, so the maze before them gets a measured recording for the moment.
    const block = (room) => L.taggedBlocks().find((v) => v.name === room && v.instance === 1);
    const goldAt = (room) => L.expectedAtBlock(block(room), analyzeFittingQueue(L.getActionQueue(), L, gs)).itemCount('omsi/gold');
    tc.assertEqual('behind the maze by hand Loops knows no items', JSON.stringify([null, null]), JSON.stringify([goldAt(A), goldAt(B)]));
    const door = omsi.OMSI_REGION_SPLIT_MAZE_TO_R0;
    saveQueue(L._rulesHash(), { regionName: MAZE, substrate: 'maze', arrivalExitId: block(MAZE).arrivalKey, ordinal: block(MAZE).ordinal, leftBy: door, departureExitId: door,
        actions: [{ substrate: 'maze', actionType: 'move', actionId: 'E', loops: 1 }], annotations: { mana: { net: -1, min: -1 }, items: {} } });
    L.setBlockMode(MAZE, 1, 'playback');
    tc.assertEqual('Loops expects the gold of the first room in the second', JSON.stringify([0, first.gold[0]]), JSON.stringify([goldAt(A), goldAt(B)]));
    L.setBlockMode(MAZE, 1, 'manual');
    const second = await oneLoop();
    tc.assertEqual('the next loop is the same again', JSON.stringify(first), JSON.stringify(second));
});

const listPerEntry = (tc) => inTheTwoRooms(tc, async ({ L, gs, must, check, until, park, waitsIn, newLoop, fillThePool, intoA, write, takeTheExit }) => {
    const queue = [A_TO_B, B_TO_A, A_TO_B];
    await park(queue, 'manual');
    await fillThePool();
    await waitsIn(A, 1);
    const loops = gs.getLoopResetCount();
    const exitStep = door();
    write([POTS, 2], [exitStep, 1]);
    omsi.pressPlay();

    await waitsIn(B, 1);
    tc.assertEqual('a new entry begins with an empty list', '', list());
    check('an empty list stops the game', await until(() => omsi.isGameStopped(), 'the game is stopped'));
    const had = gs.getLoopMana();
    omsi.omsiAppendAction(POTS, 1);
    await pause(500);
    omsi.omsiAppendAction(LOCKS, 1);
    await pause(500);
    tc.assertEqual('steps added one after the other cost nothing before Play', had, gs.getLoopMana());
    takeTheExit();

    await waitsIn(A, 2);
    tc.assertEqual('the second visit of the room has a list of its own', '', list());
    tc.assertEqual('and the pots of the first are gone', 3, pots());
    write([POTS, 3]);
    tc.assertEqual('no new loop in all this', loops, gs.getLoopResetCount());

    /** Through all three visits by hand; each has to show the list written for it. */
    const lists = async (when) => {
        await waitsIn(A, 1);
        const found = [list()];
        takeTheExit();
        await waitsIn(B, 1);
        found.push(list());
        takeTheExit();
        await waitsIn(A, 2);
        found.push(list());
        tc.assertEqual(`${when}: each entry has its own list`, JSON.stringify([`${POTS} x2, ${exitStep} x1`, `${POTS} x1, ${LOCKS} x1`, `${POTS} x3`]), JSON.stringify(found));
    };
    await newLoop();
    intoA();
    await lists('after a new loop');
    await newLoop();
    intoA();
    await waitsIn(A, 1);
    tc.assertEqual('a new loop: all pots are there again', 5, pots());
    omsi.pressPlay();
    await waitsIn(B, 1); // the list leaves the room by itself
    omsi.pressPause();

    // The Bot goes through the first room; its exit is open, for the room is explored.
    L.setBlockMode(A, 1, 'bot');
    await newLoop();
    intoA();
    await waitsIn(B, 1);
    L.setBlockMode(A, 1, 'manual');
    await newLoop();
    intoA();
    await lists('after the Bot');

    // A recording with other steps plays in the first room.
    L.setBlockMode(A, 1, 'record');
    await newLoop();
    intoA();
    await waitsIn(A, 1);
    write([LOCKS, 1]);
    takeTheExit();
    must('the recording is kept', await until(() => getSavedQueues(L._rulesHash(), A, 'omsi').length > 0, 'the recording'));
    L.setBlockMode(A, 1, 'manual');
    await newLoop();
    intoA();
    await waitsIn(A, 1);
    write([POTS, 2], [exitStep, 1]);
    L.setBlockMode(A, 1, 'playback');
    L.setBlockInstant(A, 1, true);
    await newLoop();
    await fillThePool();
    intoA();
    await waitsIn(B, 1);
    takeTheExit();
    await waitsIn(A, 2);
    tc.assertEqual('the recording was played in the first room: the lock is used, the pots are not', '5 pots, 0 locks', `${pots()} pots, ${read('towns[0].goodTempLocks')} locks`);
    L.setBlockMode(A, 1, 'manual');
    await newLoop();
    intoA();
    await lists('after a playback');

    L.clearQueue();
    await park(queue, 'manual');
    await lists('after the queue was cleared and built again');

    // The queue now wants another exit: the list leaves by its own, and the queue stays as it is.
    const other = { from: A, to: MAZE };
    await newLoop();
    intoA();
    await waitsIn(A, 1);
    other.exit = omsi.bridgeState().syntheticExits.find((e) => e.targetRegion === MAZE)?.exitName;
    must('the room has an exit back to the maze', other.exit);
    L.clearQueue();
    await park([other], 'manual');
    await waitsIn(A, 1);
    const plan = JSON.stringify(L.getActionQueue().map((e) => e.pathEntry ?? e));
    omsi.pressPlay();
    check('the list leaves by its own exit', await until(() => gs.getCurrentRegion() === B, 'the player is in the second room'));
    check('nothing in the queue fits there: the player plays on by hand', await until(() => L._offQueue?.region === B, 'off the queue'));
    tc.assertEqual('the queue is as it was', plan, JSON.stringify(L.getActionQueue().map((e) => e.pathEntry ?? e)));
});

const row = (id, name, description, work) => registerTest({
    id, name, description, testFunction: restoresSavedQueues(work), category: 'Idle Loops exits', enabled: false,
});
row('omsi-rooms-keep-their-state', 'Idle Loops: a room stays as it was left until the next loop',
    'Two Idle Loops rooms are played twice each in one loop: what was taken is gone, gold and levels go along, no new loop; the next loop is the same again.', roomsKeepTheirState);
row('omsi-list-per-entry', 'Idle Loops: each queue entry has its own action list',
    'Three visits by hand, each with its own list; the lists are found again after the Bot, a playback, a new loop and a rebuilt queue. An empty list stops the game.', listPerEntry);
