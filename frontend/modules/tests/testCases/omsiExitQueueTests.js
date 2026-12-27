/**
 * In-app: after an exit out of an Idle Loops room the queue goes on in the next room (⚖ the maintainer 2026-12-27, 49659990,
 * "Repair it"). It used to start a new loop, and the next entry was never played.
 *
 *   omsi-exit-queue-goes-on — two Idle Loops rooms are recorded, each with steps, and the queue plays both on Instant: both
 *     recordings are played to their exits in one loop, and the pool has lost exactly what the two say.
 *
 * It loads its own world, and puts the queue, Loop mode, the speed, the saved queues and the game's progress back.
 */
import { registerTest } from '../testRegistry.js';
import { restoresSavedQueues } from '../savedQueueIsolation.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getSavedQueues } from '../../loops/savedQueueStore.js';
import * as omsi from '../../omsiSubstrateWrapper/test-helpers.js';

const R0 = omsi.OMSI_REGION_SPLIT_R0;
const R1 = omsi.OMSI_REGION_SPLIT_R1;
const HOPS = [{ from: R0, to: R1, exit: omsi.OMSI_REGION_SPLIT_R0_TO_R1 }, { from: R1, to: R0, exit: omsi.OMSI_REGION_SPLIT_R1_TO_R0 }];
/** How often the plan of each room smashes a pot. */
const POTS = { [R0]: 3, [R1]: 5 };
const round = (n) => Math.round(n * 1000) / 1000;

async function queueGoesOn(tc) {
    const L = (await import('../../loops/loopStateSingleton.js')).default;
    const gs = getGameStateSingleton();
    const netOf = (room) => getSavedQueues(L._rulesHash(), room, 'omsi').at(-1)?.annotations?.mana?.net ?? NaN;
    const check = (what, ok) => { tc.reportCondition(what, !!ok); return !!ok; };
    await tc.loadRulesFromFile(omsi.OMSI_REGION_SPLIT_PRESET_PATH);
    await tc.stateManager.pingWorker('after-rules-load', 3000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'omsiSubstrateWrapperPanel' });
    if (!check('omsi bridge booted', await omsi.waitForOmsiBridge(tc))) return tc.getOverallResult();
    omsi.resetOmsiEngineProgress(['Wander']);
    omsi.moveToRegion(R0);
    if (!check('in the first room', await omsi.waitForOmsiActive(tc))) return tc.getOverallResult();
    const [noReset, speed] = [gs.noManaDepletionReset, L.gameSpeed];
    const watcher = omsi.watchRegionMoves();
    let park = null;
    try {
        // Recorded without playing: the plan is the recording, and the exit is taken at once.
        gs.noManaDepletionReset = true;
        park = await omsi.parkManualBlocks(tc, HOPS, 'record');
        if (!check('both rooms are on Record', park)) return tc.getOverallResult();
        for (const { from, to } of HOPS) {
            const here = await omsi.eventually(tc, () => omsi.bridgeState()?.activeRegionId === from
                && L._manualActionEntered && L._manualRegionName === from, `the queue waits in ${from}`);
            if (!check(`the queue waits in ${from}`, here)) return tc.getOverallResult();
            omsi.omsiClearQueue();
            omsi.omsiAppendAction('Smash Pots', POTS[from]);
            const door = omsi.bridgeState().syntheticExits.find((e) => e.targetRegion === to)?.name;
            omsi.omsiEval(`Object.assign(towns[0], { expWander: 5500, totalPots: 5000, checkedPots: 5000 }); adjustAll();
                getActionPrototype(${JSON.stringify(door)}).finish()`);
        }
        const kept = await omsi.eventually(tc, () => HOPS.every((h) => getSavedQueues(L._rulesHash(), h.from, 'omsi').length > 0), 'both recordings are kept');
        if (!check('both recordings are kept', kept)) return tc.getOverallResult();

        gs.noManaDepletionReset = false;
        gs.gainMana(5000);
        await tc.pollForCondition(() => omsi.readPool() > 4000, 'the pool is filled', 3000, 50);
        const [pool, loops, moves, smashed] = [gs.getLoopMana(), gs.getLoopResetCount(), watcher.moves.length, Number(omsi.omsiEval('totals.actions'))];
        park = await omsi.parkManualBlocks(tc, HOPS.map((h) => ({ ...h, instant: true })), 'playback') ?? park;
        const newMoves = () => watcher.moves.slice(moves).filter((m) => HOPS.some((h) => h.exit === m.exitName && h.from === m.sourceRegion));
        const through = await omsi.eventually(tc, () => newMoves().length >= 2, 'the second room was played to its exit too', 15000, 50);
        check('the second room was played to its exit too', through);
        // A new loop would come right after an exit; the last payment comes after its move.
        await tc.pollForCondition(() => round(gs.getLoopMana() - pool) === round(netOf(R0) + netOf(R1)), 'the pool has paid', 3000, 50);
        await new Promise((r) => setTimeout(r, 500));
        tc.assertEqual('no new loop', loops, gs.getLoopResetCount());
        tc.assertEqual('each exit once, in order', JSON.stringify([[R0, R1], [R1, R0]]), JSON.stringify(newMoves().map((m) => [m.sourceRegion, m.targetRegion])));
        tc.assertEqual('the player is where the last exit leads', R0, gs.getCurrentRegion());
        tc.assertEqual('the pool has lost what the two recordings say', round(netOf(R0) + netOf(R1)), round(gs.getLoopMana() - pool));
        tc.assertEqual('every step was done once', POTS[R0] + POTS[R1] + HOPS.length, Number(omsi.omsiEval('totals.actions')) - smashed);
    } finally {
        watcher.stop();
        gs.noManaDepletionReset = noReset;
        if (park) for (const [room, instance] of park.instances) L.setBlockInstant(room, instance, false);
        L.clearQueue();
        omsi.unparkManualBlocks(park);
        L.setGameSpeed(speed);
        omsi.omsiClearQueue();
        omsi.resetOmsiEngineProgress(['Wander']);
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'omsi-exit-queue-goes-on',
    name: 'Idle Loops: after an exit the queue goes on in the next room',
    description: 'Two Idle Loops rooms are recorded and played on Instant, one after the other: no new loop, each exit once, and the pool pays each visit once.',
    testFunction: restoresSavedQueues(queueGoesOn),
    category: 'Idle Loops exits',
    enabled: false,
});
