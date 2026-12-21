/**
 * End-to-end tests for the omsi (Idle Loops) substrate wrapper — the
 * R2 mana-channel contract, mirroring the jta substrate suite:
 *
 *   1. omsi-out-of-mana-loop-reset — a game-side budget drain mirrors
 *      into the shared pool via substrate:resourceDelta; pool
 *      depletion triggers a loop reset + teleport, and the catch-up
 *      re-pins the game's budget to the refilled pool.
 *   2. omsi-loop-exhaustion-single-reset — a REAL queued run
 *      (Wander × many, host-driven clock) exhausts the loop budget;
 *      the game's natural restart coincides with the pool hitting 0,
 *      and the router's race guard collapses the two into exactly ONE
 *      loop reset (no ping-pong).
 *   3. omsi-clock-runs-only-in-region — strict clock ownership: the
 *      bridge's host-driven clock runs only while an omsi region is
 *      active.
 *   3b. omsi-step-gate-parks-the-clock — arc D1 slice 2: WITHIN an active
 *      region the clock advances the game only while the loops queue is
 *      parked on its block (or a replay is in flight). Unparked is
 *      frozen — the clock still ticks, but it withholds the steps, so
 *      the mana mirror can no longer drain the shared pool for play
 *      nobody is watching.
 *   4. omsi-budget-mirrors-pool-both-ways — drains deduct the pool,
 *      gains add to it; entry pins the budget to the pool.
 *   5. omsi-native-budget-raises-pool — the game's native per-loop
 *      budget (250) is reported as a substrate:resourceBonus and lands
 *      in gameState's per-substrate max-mana accumulator.
 *   3c. omsi-play-pause-controls-the-clock — ⚖ 2026-09-06: within a PARKED
 *      live-play region the host clock additionally honours the GAME's own
 *      start/pause control. A fresh boot is stopped, so a parked region with
 *      a runnable plan still does not advance; the player's Play press is the
 *      cold start (unreported — the no-progress guard), Pause freezes the
 *      clock again and Play resumes it. Standalone by construction: it
 *      reloads the fork first, so it inherits no started game from the row
 *      before it.
 *   6. omsi-victory-start-journey — completing Start Journey (town 1
 *      unlocked, simulated via the game's own unlockTown(1) — the
 *      exact call Start Journey's completion makes; a real playthrough
 *      is a multi-hundred-loop event) checks the victory location and
 *      the Victory item arrives in the AP inventory. Driven from a
 *      PARKED MANUAL BLOCK since arc D1: omsi declares record +
 *      playback, which arms the M3b strict action gate, and an
 *      unparked location check is swallowed whole (award included).
 *
 * All tests load the omsi_substrate_test preset (2 maze regions + 1
 * omsi Beginnersville region, manaEnabled sidecars, loop_costs
 * embedded) and drive the REAL iframe + bridge; game state is
 * manipulated through the iframe's own eval (the fork's engine surface
 * is global lexical bindings, not window properties — see
 * test-helpers.js).
 */

import { registerTest } from '../testRegistry.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import {
    OMSI_TEST_PRESET_PATH,
    OMSI_TEST_REGION,
    OMSI_TEST_MAZE_REGION,
    OMSI_TEST_VICTORY_LOCATION,
    OMSI_TEST_EXIT,
    OMSI_TEST_EXIT_TARGET,
    OMSI_NATIVE_BUDGET,
    parkManualBlocks,
    unparkManualBlocks,
    pressPlay,
    pressPause,
    isGameStopped,
    resetOmsiSaveAndReload,
    waitForOmsiActive,
    moveToRegion,
    readManaLeft,
    omsiAddMana,
    omsiQueueAction,
    omsiClearQueue,
    omsiEval,
    isBridgeClockRunning,
    bridgeState,
    readPool,
    readLoopResetCount,
    readCurrentRegion,
    readOmsiBudgetBonus,
    readExpectedResetTarget,
    eventually,
} from '../../omsiSubstrateWrapper/test-helpers.js';

/** True if the snapshot lists `name` among its checked locations. */
function snapshotHasLocation(snapshot, name) {
    const checked = snapshot?.checkedLocations;
    if (Array.isArray(checked)) return checked.includes(name);
    if (checked && typeof checked === 'object') return !!checked[name];
    return false;
}

/** Shared setup: load the preset, enter the omsi region, wait for the bridge. */
async function enterOmsiRegion(testController) {
    testController.log('Loading omsi_substrate_test preset…');
    await testController.loadRulesFromFile(OMSI_TEST_PRESET_PATH);
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    testController.reportCondition('rules loaded', true);

    // Mount the wrapper panel; the host module also activates it on
    // omsi:loadRegion, but the iframe must exist first.
    testController.eventBus.publish('ui:activatePanel', {
        panelId: 'omsiSubstrateWrapperPanel',
    });

    testController.log(`Moving into omsi region ${OMSI_TEST_REGION}…`);
    moveToRegion(OMSI_TEST_REGION, OMSI_TEST_MAZE_REGION);

    const win = await waitForOmsiActive(testController);
    testController.reportCondition('omsi bridge active in region', !!win);
    if (win) {
        // Leftover plan entries from an earlier test would let the clock
        // step (and drain) in the background of assertions that assume
        // an idle game.
        omsiClearQueue();
    }
    return win;
}

async function omsiOutOfManaLoopReset(testController) {
    const win = await enterOmsiRegion(testController);
    if (!win) return testController.getOverallResult();

    const resetsBefore = readLoopResetCount();
    const poolBefore = readPool();
    testController.log(`pool=${poolBefore}, loopResets=${resetsBefore}`);
    testController.assertEqual('pool starts above zero', true, poolBefore > 0);

    const resetTarget = readExpectedResetTarget();
    testController.log(`expected reset target: ${resetTarget}`);

    // Zero the game's remaining budget through its own addMana hook (a
    // game-side change, same surface Buy Mana rides). The bridge's next
    // sample mirrors the full drain into the pool; the router fires the
    // loop reset at pool <= 0.
    const left = readManaLeft();
    testController.assertEqual('budget pinned to pool on entry', true,
        Math.abs(left - poolBefore) < 0.5);
    omsiAddMana(-left);

    // Cold-boot race guard (the historical "cold-start flake", long
    // misattributed to the jta suite via the test-registry functionName
    // collision): on the iframe's first-ever boot, a late budget re-pin
    // catch-up can land AFTER the drain above and restore the game's
    // budget — the depletion then never registers (signature: no reset,
    // no teleport, pool still positive, budget still pinned). If the
    // drain visibly vanished, apply it once more; a genuinely broken
    // depletion path still fails the assertions below, and the re-drain
    // is skipped whenever a reset already fired so 'exactly one' stays
    // meaningful.
    const drainRegistered = await eventually(
        testController,
        () => readLoopResetCount() === resetsBefore + 1 || readPool() <= 0,
        'depletion registered on the first drain',
        4000,
    );
    if (!drainRegistered
            && readLoopResetCount() === resetsBefore
            && readManaLeft() > 0.5) {
        testController.log('first drain was clobbered (cold-boot budget re-pin race) — re-draining once');
        omsiAddMana(-readManaLeft());
    }

    const resetHappened = await eventually(
        testController,
        () => readLoopResetCount() === resetsBefore + 1,
        'loop reset fired after pool depletion',
        10000,
    );
    testController.assertEqual('exactly one loop reset fired', true, resetHappened);

    const teleported = await eventually(
        testController,
        () => readCurrentRegion() === resetTarget,
        `teleported to reset target ${resetTarget}`,
        8000,
    );
    testController.assertEqual('teleported to reset target', true, teleported);

    testController.assertEqual('pool refilled', true, readPool() > 0);

    if (resetTarget !== OMSI_TEST_REGION) {
        const stopped = await eventually(
            testController,
            () => !isBridgeClockRunning(),
            'bridge clock stopped after leaving omsi region',
            8000,
        );
        testController.assertEqual('bridge clock stopped after teleport away', true, stopped);
    }

    // The catch-up applied the reset to the game and re-pinned its
    // budget to the refilled pool.
    const repinned = await eventually(
        testController,
        () => Math.abs(readManaLeft() - readPool()) < 0.5,
        'game budget re-pinned to refilled pool',
        8000,
    );
    testController.assertEqual('game budget re-pinned to refilled pool', true, repinned);

    return testController.getOverallResult();
}

registerTest({
    id: 'omsi-out-of-mana-loop-reset',
    name: 'Omsi: out-of-mana triggers loop reset and teleport',
    description: 'Zeroes the game\'s remaining loop budget via its addMana hook; the '
               + 'bridge mirrors the drain into the shared pool, the host fires a '
               + 'loop reset at 0, the player teleports to the start region, and the '
               + 'catch-up re-pins the game\'s budget to the refilled pool.',
    testFunction: omsiOutOfManaLoopReset,
    category: 'Omsi substrate',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


async function loopExhaustionSingleReset(testController) {
    const win = await enterOmsiRegion(testController);
    if (!win) return testController.getOverallResult();

    const resetsBefore = readLoopResetCount();
    const poolBefore = readPool();
    testController.log(`pool=${poolBefore}, loopResets=${resetsBefore}`);

    // Arc D1 slice 2 park-gates the bridge clock: an UNPARKED omsi region
    // is frozen, so a real run only happens while the queue is parked on
    // its block. This leg is the one test that genuinely depended on
    // background stepping (the others drive the engine by direct eval), and
    // parking is simply what a real run now is — the same live play whose
    // drains this leg is about.
    const park = await parkManualBlocks(testController,
        [{ from: OMSI_TEST_REGION, to: OMSI_TEST_EXIT_TARGET, exit: OMSI_TEST_EXIT }]);
    testController.assertEqual('parked a Manual block in the omsi region', true, !!park);
    if (!park) return testController.getOverallResult();

    // A real run: queue far more Wander reps than the budget can pay
    // for. The host-driven clock steps the engine at 50 ticks/s and
    // each tick drains 1 mana; the budget is pinned to the pool, so
    // the game's natural timer >= timeNeeded restart coincides with
    // the pool hitting 0 through the mirrored drains.
    omsiQueueAction('Wander', 9999);

    // ⚖ 2026-09-06: the park opens the step gate, the PLAYER starts the game.
    // The fork boots stopped and holding the boundary its empty compiled list
    // left; one Play press clears both (pauseGame() calls restart() when it
    // unpauses at a loop end), and the no-progress guard keeps that restart
    // from costing a loop reset. Pressed AFTER the plan is written — a
    // recompile before the plan exists compiles nothing.
    testController.assertEqual('the game is running after the Play press', true, pressPlay());
    testController.log('queued Wander x9999, pressed Play; waiting for budget exhaustion…');

    const drained = await eventually(
        testController,
        () => readPool() < poolBefore - 5,
        'pool draining under the host-driven clock',
        15000,
    );
    testController.assertEqual('pool drains while the queue runs', true, drained);

    // Budget ≈ pool mana at 50/s ⇒ exhaustion within (pool/50 + slack) s.
    const exhaustTimeout = Math.max(20000, (poolBefore / 50) * 1000 + 15000);
    const resetHappened = await eventually(
        testController,
        () => readLoopResetCount() >= resetsBefore + 1,
        'loop reset fired at exhaustion',
        exhaustTimeout,
    );
    testController.assertEqual('loop reset fired at exhaustion', true, resetHappened);

    // The race guard must collapse the coincident game restart and
    // pool depletion into exactly ONE loop reset — give the pipeline a
    // beat and confirm no second reset arrives.
    await new Promise((r) => setTimeout(r, 2000));
    testController.assertEqual(
        'exactly one loop reset (race guard, no ping-pong)',
        resetsBefore + 1,
        readLoopResetCount(),
    );

    unparkManualBlocks(park);
    return testController.getOverallResult();
}

registerTest({
    id: 'omsi-loop-exhaustion-single-reset',
    name: 'Omsi: natural loop exhaustion causes exactly one loop reset',
    description: 'Queues a long Wander run under the bridge\'s host-driven clock; '
               + 'budget exhaustion (timer >= timeNeeded) coincides with the shared '
               + 'pool hitting 0, and the reset-count race guard collapses the two '
               + 'paths into exactly one loop reset.',
    testFunction: loopExhaustionSingleReset,
    category: 'Omsi substrate',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


async function stepGateParksTheClock(testController) {
    const win = await enterOmsiRegion(testController);
    if (!win) return testController.getOverallResult();

    // WITNESSES. The gate decides whether the bridge calls `m.step()`, so
    // the bridge's own step counter is the direct one, and the pool is the
    // effect that matters (an unparked region must not drain the shared
    // pool). The fork's effective time (`totalTicks`) is deliberately NOT a
    // witness: a fork left mid-restart-loop by an earlier suite leg burns
    // budget — 400 mana in one observed run — while accruing ZERO effective
    // time, so it reads as "frozen" when the bridge is stepping it hard. It
    // is logged for diagnosis only.
    const readSteps = () => Number(bridgeState()?.clockStats?.ticksStepped ?? 0);
    const gatedSkips = () => Number(bridgeState()?.clockStats?.skippedGated ?? 0);
    const readForkTime = () => Number(omsiEval('IdleLoopsManaged.getFullState().totalTicks'));

    // A REAL runnable plan, so "the game didn't advance" can never be
    // "there was nothing to advance" (the bridge's own no-queue skip).
    omsiQueueAction('Wander', 9999);

    // ── Phase 1: unparked ⇒ FROZEN ──────────────────────────────────────
    // The preset carries loop_costs, so loop mode is on and — since omsi
    // declares record + playback — the gate is enforced. Nothing is parked.
    const closed = await eventually(
        testController,
        () => bridgeState()?.mayStep === false,
        'step gate closed while unparked',
    );
    testController.assertEqual('step gate closed while unparked', true, closed);
    testController.assertEqual('gate is ENFORCED (loop mode on, omsi is gated)',
        true, bridgeState()?.stepGate?.enforced);

    const steps0 = readSteps();
    const pool0 = readPool();
    const skips0 = gatedSkips();
    testController.log(`frozen baseline: steps=${steps0}, pool=${pool0}, `
        + `gatedSkips=${skips0}, forkTime=${readForkTime()}`);
    await new Promise((r) => setTimeout(r, 1500));

    // Attribute the freeze: the clock must still be RUNNING and the gate
    // must be visibly skipping steps. Without these two, a stopped clock or
    // an empty plan would make the frozen-tick assertion vacuous.
    testController.assertEqual('the bridge clock is still running', true, isBridgeClockRunning());
    testController.assertEqual('bridge still active in the region', true, bridgeState()?.isActive);
    testController.assertEqual('the GATE is what withheld the steps',
        true, gatedSkips() > skips0);
    testController.assertEqual('the bridge stepped the game ZERO times while unparked',
        steps0, readSteps());
    testController.assertEqual('pool did not drain while unparked',
        true, Math.abs(readPool() - pool0) < 0.5);

    // ── Phase 2: parked ⇒ the game RUNS ─────────────────────────────────
    // Buy headroom first. Parked play drains 1 mana/tick at 50 t/s, and the
    // pool this leg inherits can be as low as ~50 — a second of running
    // would empty it, fire the depletion reset and teleport the player out
    // of the region, which would then look like "the game stopped" in
    // phase 3. The gain mirrors into the pool through the same addMana hook
    // the mana legs use (sampling is ungated, so it lands while frozen).
    omsiAddMana(500);
    const toppedUp = await eventually(
        testController,
        () => readPool() > pool0 + 400,
        'the budget top-up mirrored into the pool (drain headroom)',
    );
    testController.assertEqual('drain headroom in place', true, toppedUp);

    const park = await parkManualBlocks(testController,
        [{ from: OMSI_TEST_REGION, to: OMSI_TEST_EXIT_TARGET, exit: OMSI_TEST_EXIT }]);
    testController.assertEqual('parked a Manual block in the omsi region', true, !!park);
    if (!park) return testController.getOverallResult();
    // Read once parked: the way there from the loop start is not this region's drain.
    const poolAtPark = readPool();

    const opened = await eventually(
        testController,
        () => bridgeState()?.mayStep === true,
        'step gate opened for the parked block',
    );
    testController.assertEqual('step gate opened for the parked block', true, opened);

    // ⚖ 2026-09-06: an OPEN gate is necessary and no longer SUFFICIENT for
    // live play — the game itself must be started, and the fork boots
    // stopped. This row's subject is still the PARK, so it just presses Play;
    // the refusal itself is pinned by omsi-play-pause-controls-the-clock,
    // which reloads the fork so it can assert from a state it owns. (This row
    // inherits whatever the row before it left running, which is exactly why
    // it must not assert on the flag's value here.)
    testController.assertEqual('the game is running after the Play press', true, pressPlay());

    const stepped = await eventually(
        testController,
        () => readSteps() > steps0,
        'the bridge stepped the game once parked',
    );
    testController.assertEqual('the bridge stepped the game once parked', true, stepped);
    // …and the steps reach the shared economy: the mirrored drain lands in
    // the pool. Measured against the POST-TOP-UP baseline, since the top-up
    // itself moved the pool.
    const drained = await eventually(
        testController,
        () => readPool() < poolAtPark - 20,
        'the mirrored drain reached the pool while parked',
    );
    testController.assertEqual('parked play drains the shared pool', true, drained);
    testController.log(`parked: steps=${readSteps()}, pool=${readPool()}, forkTime=${readForkTime()}`);

    // ── Phase 3: park ends, loop mode STAYS ON ⇒ frozen again ───────────
    // Pausing the queue (not disabling loop mode) is what proves the gate
    // tracks the PARK rather than merely "loop mode is active".
    //
    // Pause AS SOON AS the drain is visible: parked play burns the pool at
    // 50/s, and a long window would exhaust the (topped-up) budget, fire
    // the depletion reset and TELEPORT the player out of the region —
    // after which "the game stopped" would be true for the wrong reason.
    park.loopStateSingleton.setPaused(true);
    const reclosed = await eventually(
        testController,
        () => bridgeState()?.mayStep === false,
        'step gate closed again when the park ended',
    );
    testController.assertEqual('step gate closed again when the park ended', true, reclosed);
    const steps1 = readSteps();
    const skips1 = gatedSkips();
    await new Promise((r) => setTimeout(r, 1000));
    testController.assertEqual('gate still enforced (loop mode never went off)',
        true, bridgeState()?.stepGate?.enforced);
    testController.assertEqual('the bridge clock is still running', true, isBridgeClockRunning());
    testController.assertEqual('bridge still active in the region (no reset teleport)',
        true, bridgeState()?.isActive);
    testController.assertEqual('the GATE is what withheld the steps',
        true, gatedSkips() > skips1);
    testController.assertEqual('the bridge stepped the game ZERO times once nothing was parked',
        steps1, readSteps());

    omsiClearQueue();
    park.loopStateSingleton.setPaused(false);
    unparkManualBlocks(park);
    return testController.getOverallResult();
}

registerTest({
    id: 'omsi-step-gate-parks-the-clock',
    name: 'Omsi: the bridge clock advances the game only while the block is parked',
    description: 'Arc D1 slice 2 (park-gated stepping): with a runnable plan queued, an '
               + 'UNPARKED omsi region is stepped ZERO times and drains nothing from the '
               + 'shared pool — while the clock still runs and the gate visibly skips the '
               + 'steps, so the freeze is attributable. Parking a Manual block starts the '
               + 'stepping and the mirrored drain; pausing the queue (loop mode still on) '
               + 'freezes it again.',
    testFunction: stepGateParksTheClock,
    category: 'Omsi substrate',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


async function clockRunsOnlyInRegion(testController) {
    const win = await enterOmsiRegion(testController);
    if (!win) return testController.getOverallResult();

    testController.assertEqual('clock running while in omsi region', true, isBridgeClockRunning());

    testController.log(`Moving away to ${OMSI_TEST_MAZE_REGION}…`);
    moveToRegion(OMSI_TEST_MAZE_REGION, OMSI_TEST_REGION);
    const stoppedAway = await eventually(
        testController,
        () => !isBridgeClockRunning(),
        'clock stopped after moving away',
    );
    testController.assertEqual('clock stopped after moving away', true, stoppedAway);

    testController.log(`Moving back into ${OMSI_TEST_REGION}…`);
    moveToRegion(OMSI_TEST_REGION, OMSI_TEST_MAZE_REGION);
    const resumed = await eventually(
        testController,
        () => isBridgeClockRunning(),
        'clock resumed after re-entry',
    );
    testController.assertEqual('clock resumed after re-entry', true, resumed);

    return testController.getOverallResult();
}

/**
 * ⚖ 2026-09-06 — THE GAME'S OWN START/PAUSE CONTROLS THE HOST CLOCK.
 *
 * ⛔ STANDALONE BY CONSTRUCTION. This row reloads the fork (a genuine fresh
 * managed boot) before it asserts anything, because its whole subject is a
 * state an earlier row can hand it: `omsi-loop-exhaustion-single-reset`
 * presses Play, and a row that inherited a RUNNING game would find its
 * "does not step" phase vacuous — green for the wrong reason, exactly the way
 * `omsi-loop-exhaustion-single-reset` was itself green only because
 * `omsi-out-of-mana-loop-reset` had cold-started the fork ahead of it.
 *
 * The witness for every refusal is `skippedStopped`, never a flat tick count
 * on its own: flat ticks are equally consistent with a stalled clock, an empty
 * plan or a closed gate, so each phase asserts the counter that names the
 * reason AND the effect.
 */
async function playPauseControlsTheClock(testController) {
    const win = await enterOmsiRegion(testController);
    if (!win) return testController.getOverallResult();

    // A FRESH fork: stopped, holding the boundary its empty compiled list
    // left, with no inherited plan or progress. The reload needs an omsi
    // region already active (the bridge clock only runs in one), which is why
    // it happens after the entry above rather than before it.
    const fresh = await resetOmsiSaveAndReload(testController);
    testController.assertEqual('fresh omsi game active after the save reset', true, !!fresh);
    if (!fresh) return testController.getOverallResult();
    omsiClearQueue();
    testController.assertEqual('a fresh managed boot is STOPPED', true, isGameStopped());

    const readSteps = () => Number(bridgeState()?.clockStats?.ticksStepped ?? 0);
    const stoppedSkips = () => Number(bridgeState()?.clockStats?.skippedStopped ?? 0);
    const heldSkips = () => Number(bridgeState()?.clockStats?.skippedHeldBoundary ?? 0);
    const loopEnd = () => omsiEval('({ shouldRestart, timer, timeNeeded, '
        + 'currentLen: (actions.current || []).length })');

    // Drain headroom. Play runs the game at 50 ticks/s × 1 mana, and this row
    // runs the game twice; without headroom the pool this row inherits can
    // empty mid-phase, fire the depletion reset and TELEPORT the player out —
    // after which "the clock stopped" would be true for the wrong reason.
    const pool0 = readPool();
    omsiAddMana(500);
    const toppedUp = await eventually(testController, () => readPool() > pool0 + 400,
        'the budget top-up mirrored into the pool (drain headroom)');
    testController.assertEqual('drain headroom in place', true, toppedUp);

    const park = await parkManualBlocks(testController,
        [{ from: OMSI_TEST_REGION, to: OMSI_TEST_EXIT_TARGET, exit: OMSI_TEST_EXIT }]);
    testController.assertEqual('parked a Manual block in the omsi region', true, !!park);
    if (!park) return testController.getOverallResult();
    try {
        const opened = await eventually(testController,
            () => bridgeState()?.mayStep === true, 'step gate opened for the parked block');
        testController.assertEqual('step gate opened for the parked block', true, opened);
        testController.assertEqual('the LIVE arm is the one that opened it',
            'live', bridgeState()?.stepGateArm);

        // ── Phase 1: parked, a runnable plan, STOPPED ⇒ nothing advances ───
        omsiQueueAction('Wander', 9999);
        const steps0 = readSteps();
        const skips0 = stoppedSkips();
        const resets0 = readLoopResetCount();
        const poolAtQueue = readPool();
        const heldSkips0 = heldSkips();
        const held0 = loopEnd();
        testController.log(`stopped baseline: steps=${steps0}, skippedStopped=${skips0}, `
            + `pool=${poolAtQueue}, loopEnd=${JSON.stringify(held0)}`);

        const withheld = await eventually(testController,
            () => stoppedSkips() > skips0,
            'the parked, runnable, STOPPED game is refused as `stopped`');
        testController.assertEqual('the STOPPED game is what withheld the steps', true, withheld);
        testController.assertEqual('the bridge stepped the game ZERO times while stopped',
            steps0, readSteps());
        testController.assertEqual('the boundary the fork booted on is still held',
            true, loopEnd()?.shouldRestart === true);
        testController.assertEqual('the pool did not drain while stopped',
            true, Math.abs(readPool() - poolAtQueue) < 0.5);
        testController.assertEqual('no loop reset while stopped', resets0, readLoopResetCount());
        // Attribution, not inference: the boundary IS held here too, and the
        // gate's ordering must report the player's reason rather than that
        // one — otherwise `skippedStopped` would read 0 on the exact state
        // this row exists to describe.
        testController.assertEqual('the refusal is `stopped`, not `heldBoundary`',
            heldSkips0, heldSkips());

        // ── Phase 2: PLAY is the cold start ───────────────────────────────
        testController.assertEqual('Play started the game', true, pressPlay());
        testController.assertEqual('Play released the held boundary in the same press',
            false, loopEnd()?.shouldRestart);
        const ran = await eventually(testController,
            () => readSteps() > steps0, 'the bridge steps the game once the player pressed Play');
        testController.assertEqual('Play started the host clock', true, ran);
        // The cold-start restart is UNREPORTED — `_handleGameRestart`'s
        // no-progress guard drops it (effectiveTime 0 at boot), which is why
        // pressing Play costs the player nothing.
        testController.assertEqual('the cold start cost no loop reset',
            resets0, readLoopResetCount());

        // ── Phase 3: PAUSE freezes it again ───────────────────────────────
        testController.assertEqual('Pause stopped the game', true, pressPause());
        const skipsAtPause = stoppedSkips();
        // ≥ 2 clock callbacks (CLOCK_INTERVAL_MS is 100 ms): the callback that
        // reads the flag may already have been scheduled when the press landed.
        await new Promise((r) => setTimeout(r, 400));
        const stepsAtPause = readSteps();
        const poolAtPause = readPool();
        await new Promise((r) => setTimeout(r, 800));
        testController.assertEqual('the clock stepped ZERO times while paused',
            stepsAtPause, readSteps());
        testController.assertEqual('the pool did not drain while paused',
            true, Math.abs(readPool() - poolAtPause) < 0.5);
        testController.assertEqual('the PAUSE is what withheld the steps',
            true, stoppedSkips() > skipsAtPause);
        testController.assertEqual('the bridge clock is still running (frozen, not stopped)',
            true, isBridgeClockRunning());
        testController.assertEqual('pausing cost no loop reset', resets0, readLoopResetCount());

        // ── Phase 4: PLAY resumes ─────────────────────────────────────────
        testController.assertEqual('Play restarted the game', true, pressPlay());
        const resumed = await eventually(testController,
            () => readSteps() > stepsAtPause, 'the clock steps again after Play');
        testController.assertEqual('Play resumed the host clock', true, resumed);
        testController.log(`resumed: steps=${readSteps()}, pool=${readPool()}, `
            + `skippedStopped=${stoppedSkips()}`);
    } finally {
        // Leave the fork the way it boots — stopped, with no plan — so the
        // next row inherits nothing this one turned on.
        omsiClearQueue();
        pressPause();
        unparkManualBlocks(park);
    }

    return testController.getOverallResult();
}

registerTest({
    id: 'omsi-play-pause-controls-the-clock',
    name: "Omsi: the game's own Start/Pause controls the host clock",
    description: '⚖ 2026-09-06: within a parked live-play region the host clock also '
               + 'honours the game\'s own start/pause control. A fresh boot is stopped, '
               + 'so a parked region with a runnable plan still does not advance '
               + '(skippedStopped rises, ticks flat, boundary held, no reset); the '
               + 'player\'s Play press is the cold start and costs no loop reset; Pause '
               + 'freezes the clock again and Play resumes it. Reloads the fork first, '
               + 'so it inherits no started game from the row before it.',
    testFunction: playPauseControlsTheClock,
    category: 'Omsi substrate',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


registerTest({
    id: 'omsi-clock-runs-only-in-region',
    name: 'Omsi: host-driven clock runs only while an omsi region is active',
    description: 'The bridge owns time in managed mode: its clock starts on '
               + 'omsi:loadRegion, stops when the player leaves for a non-omsi '
               + 'region, and resumes on re-entry.',
    testFunction: clockRunsOnlyInRegion,
    category: 'Omsi substrate',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


async function budgetMirrorsPoolBothWays(testController) {
    const win = await enterOmsiRegion(testController);
    if (!win) return testController.getOverallResult();

    const pool0 = readPool();
    const left0 = readManaLeft();
    testController.log(`pool=${pool0}, manaLeft=${left0}`);
    testController.assertEqual(
        'budget pinned to pool on entry',
        true,
        Math.abs(pool0 - left0) < 0.5,
    );

    // Cold-boot re-pin clobber guard (same race outOfManaLoopReset
    // guards against): a bridge re-pin (_syncBudgetFromPool — fired by
    // any manaChanged that fails the echo check, e.g. a late maxMana
    // recompute on a cold first boot) landing within one 20ms clock
    // tick of our addMana erases the change before the mirror samples
    // it — budget restored, pool untouched, and since we only wrote
    // once the whole poll times out. Retry once when the evidence
    // matches that signature exactly (pool unmoved AND budget back at
    // the pre-write value); a genuinely broken mirror fails both
    // attempts.
    async function nudgeBudgetExpectingPool(amount, expectedPool, label) {
        const before = readManaLeft(); // budget value pre-write
        omsiAddMana(amount);
        let ok = await eventually(
            testController,
            () => Math.abs(readPool() - expectedPool) < 0.5,
            label,
        );
        if (!ok
                && Math.abs(readPool() - (expectedPool - amount)) < 0.5
                && Math.abs(readManaLeft() - before) < 0.5) {
            testController.log(`'${label}' was clobbered (cold-boot budget re-pin race) — retrying once`);
            omsiAddMana(amount);
            ok = await eventually(
                testController,
                () => Math.abs(readPool() - expectedPool) < 0.5,
                `${label} (retry)`,
            );
        }
        return ok;
    }

    // Drain: shrink the budget by 10 → pool must follow down.
    const drained = await nudgeBudgetExpectingPool(
        -10, pool0 - 10, 'pool followed a 10-point budget drain');
    testController.assertEqual('pool followed the drain', true, drained);

    // Gain: extend the budget by 5 (Buy Mana, in real play) → pool
    // must follow up (substrate:resourceDelta amount>0 → gainMana).
    const gained = await nudgeBudgetExpectingPool(
        5, pool0 - 5, 'pool followed a 5-point budget gain');
    testController.assertEqual('pool followed the gain', true, gained);

    return testController.getOverallResult();
}

registerTest({
    id: 'omsi-budget-mirrors-pool-both-ways',
    name: 'Omsi: loop budget mirrors the shared pool both ways',
    description: 'Shrinks and extends the game\'s remaining loop budget via its '
               + 'addMana hook; the bridge mirrors both directions into the shared '
               + 'pool through substrate:resourceDelta, and entry pins the budget '
               + 'to the pool.',
    testFunction: budgetMirrorsPoolBothWays,
    category: 'Omsi substrate',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


async function nativeBudgetRaisesPool(testController) {
    const win = await enterOmsiRegion(testController);
    if (!win) return testController.getOverallResult();

    // The bridge reports the game's native per-loop starting budget
    // (timeNeededInitial = 250) as substrate:resourceBonus on region
    // entry; the router folds it into gameState's per-substrate
    // accumulator, raising maxMana.
    const bonusLanded = await eventually(
        testController,
        () => readOmsiBudgetBonus() === OMSI_NATIVE_BUDGET,
        `omsi budget bonus ${OMSI_NATIVE_BUDGET} in the per-substrate accumulator`,
    );
    testController.assertEqual(
        'native budget landed in the per-substrate max-mana accumulator',
        true,
        bonusLanded,
    );

    return testController.getOverallResult();
}

async function victoryStartJourney(testController) {
    const win = await enterOmsiRegion(testController);
    if (!win) return testController.getOverallResult();

    testController.assertEqual(
        'victory location not yet checked',
        false,
        snapshotHasLocation(testController.stateManager.getSnapshot(), OMSI_TEST_VICTORY_LOCATION),
    );

    // Arc D1 arms the strict action gate for omsi (loopSupport declares
    // record + playback) and this preset's loop_costs auto-enables loop
    // mode — so the victory check needs a parked Manual block to reach AP
    // (a blocked check isn't merely uncaptured: loops swallows the event,
    // and the award never propagates). Park, then drive the milestone
    // in-place: parked-Manual LIVE PLAY, the honest post-gate shape for an
    // AP-integration test.
    const park = await parkManualBlocks(testController,
        [{ from: OMSI_TEST_REGION, to: OMSI_TEST_EXIT_TARGET, exit: OMSI_TEST_EXIT }]);
    testController.assertEqual('parked a Manual block in the omsi region', true, !!park);
    if (!park) return testController.getOverallResult();

    try {
        // Complete Start Journey: its finish handler calls unlockTown(1) —
        // call the same engine function directly (a real playthrough is a
        // multi-hundred-loop event; townsUnlocked is the persistent
        // milestone the victory location is defined on).
        testController.log('Simulating Start Journey completion via unlockTown(1)…');
        omsiEval('unlockTown(1)');

        const checked = await eventually(
            testController,
            () => snapshotHasLocation(testController.stateManager.getSnapshot(), OMSI_TEST_VICTORY_LOCATION),
            'victory location checked',
            10000,
        );
        testController.assertEqual('victory location checked', true, checked);

        const victoryReceived = await eventually(
            testController,
            () => Number(testController.stateManager.getSnapshot()?.inventory?.Victory ?? 0) > 0,
            "'Victory' item in the AP inventory",
            10000,
        );
        testController.assertEqual("'Victory' item received", true, victoryReceived);
    } finally {
        // The re-entry leg below is a synthetic exit-less hop, not queue
        // execution — leave the park (and loop mode) behind for it.
        unparkManualBlocks(park);
    }

    // The check is once-only: town 1 stays unlocked, the dedupe (and
    // the reseed on region reload) must not re-dispatch it. Re-enter
    // the region and confirm no error and the location stays checked.
    moveToRegion(OMSI_TEST_MAZE_REGION, OMSI_TEST_REGION);
    await eventually(testController, () => !isBridgeClockRunning(), 'clock stopped after leaving');
    moveToRegion(OMSI_TEST_REGION, OMSI_TEST_MAZE_REGION);
    await eventually(testController, () => isBridgeClockRunning(), 'clock resumed on re-entry');
    testController.assertEqual(
        'victory location still checked after re-entry',
        true,
        snapshotHasLocation(testController.stateManager.getSnapshot(), OMSI_TEST_VICTORY_LOCATION),
    );

    return testController.getOverallResult();
}

registerTest({
    id: 'omsi-victory-start-journey',
    name: 'Omsi: completing Start Journey checks the victory location',
    description: 'Simulates Start Journey completion (unlockTown(1), the exact '
               + 'call its finish handler makes); the bridge reports the victory '
               + 'location as an AP check, the Victory item arrives, and the '
               + 'check is not re-dispatched on region re-entry.',
    testFunction: victoryStartJourney,
    category: 'Omsi substrate',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


registerTest({
    id: 'omsi-native-budget-raises-pool',
    name: 'Omsi: native starting budget raises the shared pool',
    description: 'On omsi region entry the bridge reports the game\'s native '
               + 'per-loop budget (250) as substrate:resourceBonus; asserts it '
               + 'lands in gameState\'s per-substrate max-mana accumulator.',
    testFunction: nativeBudgetRaisesPool,
    category: 'Omsi substrate',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});


async function omsiCrossSubstrateItemGrant(testController) {
    const win = await enterOmsiRegion(testController);
    if (!win) return testController.getOverallResult();

    const grantFn = centralRegistry.getPublicFunction?.('resourceChannels', 'grantItem');
    testController.assertEqual('resourceChannels grantItem public fn present', true,
        typeof grantFn === 'function');
    if (typeof grantFn !== 'function') return testController.getOverallResult();

    // Declaration ↔ engine cross-check (the drift guard): the static
    // registry list must equal the NUMERIC entries of the live engine's
    // resourcesTemplate.
    const declared = [...(substrateRegistry.get('omsi')?.sharing?.items?.types ?? [])];
    const liveNumerics = omsiEval(
        'Object.keys(resourcesTemplate).filter((k) => typeof resourcesTemplate[k] === "number")');
    testController.assertEqual('declared types match the engine\'s numeric resources bag',
        JSON.stringify([...liveNumerics].sort()), JSON.stringify(declared.sort()));

    const goldBefore = omsiEval('resources.gold');
    testController.log(`resources.gold before grants: ${goldBefore}`);

    // Grants from the host and from a fellow substrate both deposit
    // through the engine's own addResource.
    testController.assertEqual('grant from host accepted', true,
        grantFn({ to: 'omsi', from: 'host', itemType: 'gold', count: 5 }));
    const hostLanded = await eventually(testController,
        () => omsiEval('resources.gold') === goldBefore + 5,
        `resources.gold reached ${goldBefore + 5} after the host grant`);
    testController.assertEqual('host grant landed in the resources bag', true, hostLanded);

    testController.assertEqual('grant from jta accepted', true,
        grantFn({ to: 'omsi', from: 'jta', itemType: 'gold', count: 2 }));
    const jtaLanded = await eventually(testController,
        () => omsiEval('resources.gold') === goldBefore + 7,
        `resources.gold reached ${goldBefore + 7} after the jta grant`);
    testController.assertEqual('cross-substrate grant landed in the resources bag', true, jtaLanded);

    // Rejections: boolean bag entries are unlock flags (undeclared),
    // unknown types and non-positive counts are refused by the bus.
    testController.assertEqual('bus rejects a boolean-flag grant', false,
        grantFn({ to: 'omsi', from: 'host', itemType: 'glasses', count: 1 }));
    testController.assertEqual('bus rejects an unknown resource', false,
        grantFn({ to: 'omsi', from: 'host', itemType: 'noSuchResource', count: 1 }));
    testController.assertEqual('bus rejects a non-positive count', false,
        grantFn({ to: 'omsi', from: 'host', itemType: 'gold', count: 0 }));
    testController.assertEqual('rejections left the bag unchanged',
        goldBefore + 7, omsiEval('resources.gold'));
    testController.assertEqual('boolean flag untouched', false, omsiEval('resources.glasses'));

    // D4 made visible: the game's OWN loop reset wipes the per-loop
    // resources bag — granted consumables evaporate with it, by design.
    // restartLoop → restart() → resetResources(); the bridge's
    // no-progress guard keeps this idle restart from ping-ponging a
    // host loop reset.
    testController.log('Restarting the loop via IdleLoopsManaged.restartLoop()…');
    omsiEval('IdleLoopsManaged.restartLoop()');
    const wiped = await eventually(testController,
        () => omsiEval('resources.gold') === 0,
        'granted gold wiped by the native loop reset');
    testController.assertEqual('granted items live by the native reset semantics', true, wiped);

    return testController.getOverallResult();
}

registerTest({
    id: 'omsi-cross-substrate-item-grant',
    name: 'Omsi: cross-substrate item grants land in the resources bag',
    description: 'Grants gold to \'omsi\' over the resourceChannels bus (from '
               + '\'host\' and from \'jta\'); the bridge deposits via the engine\'s '
               + 'own addResource. Asserts the declared type list matches the '
               + 'engine\'s numeric resourcesTemplate entries, boolean/unknown '
               + 'grants are rejected, and the game\'s own loop reset wipes the '
               + 'granted resources (D4 native clearing).',
    testFunction: omsiCrossSubstrateItemGrant,
    category: 'Omsi substrate',
    enabled: false, // off by default — runs only in the test-substrates mode (full module config)
});
