/**
 * In-app tests of the maze's Loops blocks.
 *
 * `maze-bot-block-check-again`: a Bot block in the start room begins with a check. In the second and third loop the check is given
 * already, and the block ends all the same. Its own world: cloudberry_maze_mix_worldgen, generated with mana in the start room.
 *
 * `maze-record-playback-crosses-exit`: a recording whose last step goes onto the exit is replayed through the real substrate
 * controller, and the region changes through the real dispatcher, gameState and procgen region load.
 *
 * `maze-playback-leaves-into-another-game`: the exit leads to an Omsi room, which loads nothing in the maze panel. The playback
 * ends with the room all the same: by its last step, and by a step in the middle, whose rest is dropped.
 *
 * `maze-recording-keeps-a-hazard-trap`: a visit in which a moving hazard traps the player, played by keys, replays through the
 * trap and out by the same exit.
 *
 * Reuses the omsi_substrate_test preset (two maze regions + omsi) — the
 * same fixture the maze consumable-tile suite stands in. region_0_0's
 * single exit `'exit'` → region_1_0 is ungated (access_rule True_), so the
 * visualizer can always route to it.
 */

import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { findPath, stepsToActions } from '../../mazeRoom/mazeAutopather.js';
import { TILE_FLOOR, TILE_WALL } from '../../mazeRoom/mazeRoomEngine.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import {
    OMSI_TEST_PRESET_PATH,
    OMSI_TEST_MAZE_REGION,
    OMSI_TEST_REGION,
    moveToRegion,
    readCurrentRegion,
    eventually,
} from '../../omsiSubstrateWrapper/test-helpers.js';

/** Load the preset and stand in a maze region with a live panel + world. */
async function enterMazeRegion(testController, region = OMSI_TEST_MAZE_REGION) {
    testController.log('Loading omsi_substrate_test preset (2 maze regions + omsi)…');
    await testController.loadRulesFromFile(OMSI_TEST_PRESET_PATH);
    await testController.stateManager.pingWorker('after-rules-load', 3000);
    testController.reportCondition('rules loaded', true);

    testController.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
    moveToRegion(region, null);

    const panel = await testController.pollForValue(
        () => {
            const p = getPanelInstance();
            return (p?.world && p.currentRegionId === region) ? p : null;
        },
        `maze panel mounted with a world in ${region}`,
        15000, 250);
    testController.reportCondition('maze panel active with a world', !!panel?.world);
    return panel?.world ? panel : null;
}

/** Top up mana so the short replay/departure walk can't loop-reset mid-cross. */
function refillMana() {
    try { getGameStateSingleton()?.refillMana?.(); } catch { /* best-effort */ }
}

/** Pick a real exit of the loaded world that carries a targetRegion + id. */
function pickExit(world) {
    for (const e of world.exits.values()) {
        const id = e.exit_id ?? e.exitName ?? null;
        if (id && e.targetRegion) return { id, targetRegion: e.targetRegion, exit: e };
    }
    return null;
}

async function playbackCrossesRecordedExit(testController) {
    const panel = await enterMazeRegion(testController);
    if (!panel) return testController.getOverallResult();

    const startRegion = panel.currentRegionId;
    const exit = pickExit(panel.world);
    testController.assertEqual('the maze region has a usable exit', true, !!exit);
    if (!exit) return testController.getOverallResult();
    const pos = panel.state?.player_pos;
    testController.log(`in '${startRegion}' at (${pos?.x},${pos?.y}); exit '${exit.id}' `
        + `at (${exit.exit.x},${exit.exit.y}) → '${exit.targetRegion}'`);
    testController.assertEqual('start in the recorded region', startRegion, readCurrentRegion());

    // The steps from here onto the exit, as a visit by hand would have been recorded.
    const way = stepsToActions(findPath(panel.world, pos, { kind: 'tile', x: exit.exit.x, y: exit.exit.y }, { inventory: new Set() })?.steps);
    testController.assertEqual('there is a way to the exit', true, way.length > 0);
    if (!way.length) return testController.getOverallResult();
    refillMana();
    const controller = panel.getPlaybackController();
    const started = controller.replayActions(way, { departureExitId: exit.id });
    testController.assertEqual('replayActions accepted the recording', true, !!started);

    const crossed = await eventually(testController,
        () => readCurrentRegion() === exit.targetRegion,
        `the replay crossed exit '${exit.id}' into '${exit.targetRegion}'`,
        15000);
    if (!crossed) {
        testController.log(`DIAG: current region '${readCurrentRegion()}', expected '${exit.targetRegion}'`);
    }
    testController.assertEqual(
        'the last recorded step crossed the exit, so the region changed', true, !!crossed);

    return testController.getOverallResult();
}

registerTest({
    id: 'maze-record-playback-crosses-exit',
    name: 'Maze: replaying a recording crosses its recorded exit',
    description: 'Replays a recording whose last step goes onto the exit of a maze region and asserts that the region '
               + 'changes through the real substrate controller / dispatcher / gameState.',
    testFunction: playbackCrossesRecordedExit,
    category: 'Maze block modes',
    enabled: false, // off by default — runs only in the test-substrates mode
});

// ─── M3b: parked live play drains natively (per tile) ─────────────

/**
 * Take one hand-played step through the REAL keyboard path
 * (panel._handleKeydown → maze queue → executor, which is where the
 * per-tile mana deduction lives). Picks a direction whose target tile
 * is plain floor — not an exit (crossing would leave the region /
 * trip the strict gate) and not an item tile (a pickup would fire a
 * locationCheck alongside the move). Returns true if the player moved.
 */
function stepOneSafeTile(testController, panel) {
    const DIRS = [
        { key: 'ArrowRight', dx: 1, dy: 0 },
        { key: 'ArrowLeft', dx: -1, dy: 0 },
        { key: 'ArrowDown', dx: 0, dy: 1 },
        { key: 'ArrowUp', dx: 0, dy: -1 },
    ];
    const world = panel.world;
    const exitTiles = new Set([...world.exits.values()].map(e => `${e.x},${e.y}`));
    for (const d of DIRS) {
        const pos = panel.state?.player_pos;
        if (!pos) return false;
        const tx = pos.x + d.dx, ty = pos.y + d.dy;
        const key = `${tx},${ty}`;
        if (exitTiles.has(key)) continue;
        if (world.itemLocationNames?.has?.(key)) continue;
        panel._handleKeydown({ key: d.key, preventDefault: () => {} });
        const after = panel.state?.player_pos;
        if (after && (after.x !== pos.x || after.y !== pos.y)) {
            testController.log(`stepped ${d.key} to (${after.x},${after.y})`);
            return true;
        }
    }
    return false;
}

async function parkedLivePlayDrains(testController) {
    const loopStateSingleton = (await import('../../loops/loopStateSingleton.js')).default;
    const { resolveQueueBlocks } = await import('../../loops/blockIdentity.js');

    let panel = await enterMazeRegion(testController);
    if (!panel) return testController.getOverallResult();
    const region = panel.currentRegionId;
    const gs = getGameStateSingleton();

    // The omsi preset carries loop_costs → loops auto-enters loop mode.
    const loopOn = await testController.pollForCondition(
        () => gs.isLoopModeActive === true,
        'loop mode active (auto-enabled by loop_costs)',
        5000, 100);
    testController.assertEqual('loop mode active (auto-enabled by loop_costs)', true, !!loopOn);
    if (!loopOn) return testController.getOverallResult();

    const savedNoReset = gs.noManaDepletionReset;
    const savedSpeed = loopStateSingleton.gameSpeed;
    try {
        gs.noManaDepletionReset = true;

        // ── Half 1: NOT parked → interior steps are free. The strict
        // gate blocks any coarse effect of unparked hand play, so
        // bleeding mana on tile moves would punish a player who can't
        // accomplish anything with them.
        refillMana();
        const manaUnparked = gs.getCurrentMana();
        const steppedFree = stepOneSafeTile(testController, panel);
        testController.assertEqual('took an unparked interior step', true, steppedFree);
        testController.assertEqual(
            'unparked hand-play step did not drain mana',
            manaUnparked, gs.getCurrentMana());

        // ── Half 2: park a Manual block in this region → the same step
        // drains natively per tile (rule 2: Manual/Record live play
        // drains; the maze — fine-grained — owns its per-tile economy).
        const exit = pickExit(panel.world);
        testController.assertEqual('the maze region has a usable exit', true, !!exit);
        if (!exit) return testController.getOverallResult();
        gs.updatePath(exit.targetRegion, exit.id, region);
        const { visits } = resolveQueueBlocks(loopStateSingleton.getActionQueue());
        const visit = [...visits].reverse().find(v => v.name === region);
        testController.assertEqual(`resolved a queue block for ${region}`, true, !!visit);
        if (!visit) return testController.getOverallResult();
        loopStateSingleton.setBlockMode(region, visit.instance, 'manual');
        loopStateSingleton.setGameSpeed(10000); // hurry the arrival move to the park
        loopStateSingleton.startProcessing();
        const parked = await testController.pollForCondition(
            () => loopStateSingleton._manualActionEntered === true,
            'queue parked on the Manual block',
            8000, 100);
        testController.assertEqual('queue parked on the Manual block', true, !!parked);
        if (!parked) return testController.getOverallResult();

        // The arrival move re-publishes the region load — re-resolve the
        // panel so the step reads fresh engine state.
        panel = getPanelInstance();
        testController.assertEqual('maze panel still live after parking', true,
            !!panel?.world && panel.currentRegionId === region);
        if (!panel?.world) return testController.getOverallResult();

        refillMana();
        const manaParked = gs.getCurrentMana();
        const steppedParked = stepOneSafeTile(testController, panel);
        testController.assertEqual('took a parked interior step', true, steppedParked);
        const drained = manaParked - gs.getCurrentMana();
        testController.log(`parked step drained ${drained.toFixed(2)} mana`);
        testController.assertEqual(
            'parked hand-play step drained mana natively (per-tile)',
            true, drained > 0);
    } finally {
        gs.noManaDepletionReset = savedNoReset;
        loopStateSingleton.setGameSpeed(savedSpeed);
        // Leave loop mode OFF so the flag can't leak into later tests'
        // non-loop presets.
        gs.setLoopModeActive(false);
    }

    return testController.getOverallResult();
}

registerTest({
    id: 'maze-parked-live-drain',
    name: 'Maze: parked hand play drains mana per tile; unparked steps are free',
    description: 'M3b rule 2 on the fine-grained reference substrate: an interior '
               + 'keyboard step with nothing parked costs nothing (unparked hand '
               + 'play is gate-blocked from all coarse effects), and the same step '
               + 'while parked on a Manual block drains the shared pool through the '
               + "maze's own per-tile charging (loops' livePlayRegion() consult).",
    testFunction: parkedLivePlayDrains,
    category: 'Maze block modes',
    enabled: false, // off by default — runs only in the test-substrates mode
});

const MANA_MAZE_PRESET = './presets/cloudberry_maze_mix_worldgen/AP_14089154938208861744/AP_14089154938208861744_rules.json';

async function botBlockCheckAgain(tc) {
    const L = (await import('../../loops/loopStateSingleton.js')).default;
    const gs = getGameStateSingleton();
    const ctx = buildContext({ eventBus: tc.eventBus });
    const [autoRestart, speed] = [L.autoRestartQueue, L.gameSpeed];
    let ends = 0;
    const ended = (d) => { if (d?.reason === 'queueEnd') ends += 1; };
    const p = () => getPanelInstance();
    try {
        await ctx.setSetting(MAZE_VIEW_SETTING, 'js');
        if (gs.isLoopModeActive) gs.setLoopModeActive(false); // so that Loop mode on says the load is through
        await tc.loadRulesFromFile(MANA_MAZE_PRESET);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        const loopOn = await tc.pollForCondition(() => gs.isLoopModeActive === true, 'the world turns Loop mode on', 15000, 50);
        tc.reportCondition('the world turns Loop mode on', !!loopOn);
        if (!loopOn) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        for (const [region, data] of tc.stateManager.getStaticData().regions) {
            discoveryStateSingleton.discoverRegion(region);
            for (const exit of data.exits ?? []) discoveryStateSingleton.discoverExit(region, exit.name);
        }
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        const { centralRegistry } = await import('../../../app/core/centralRegistry.js');
        const start = centralRegistry.getPublicFunction('procgenPlayer', 'getResolvedStartRegion')?.();
        const home = await tc.pollForCondition(() => !!p()?.world && p().currentRegionId === start && gs.getCurrentRegion() === start && p().externalInventory !== null, `the player is in the start room ${start}`, 15000, 50);
        tc.reportCondition(`the player is in the start room ${start}`, !!home);
        if (!home) return tc.getOverallResult();
        tc.assertEqual('the room was generated with mana, so its solver is the maze', 'true delegation', `${p().world.manaEnabled} ${L.regionSolver(start)}`);
        const exit = pickExit(p().world);
        const check = [...(p().world.itemLocationNames ?? [])].map(([key, name]) => ({ name, x: Number(key.split(',')[0]), y: Number(key.split(',')[1]) }))
            .find((c) => findPath(p().world, p().state.player_pos, { kind: 'tile', x: c.x, y: c.y }, { inventory: new Set() })?.steps?.length > 0);
        tc.reportCondition(`the room holds a check in reach (${check?.name}) and leads to another maze (${exit?.targetRegion})`, !!check && !!exit);
        if (!check || !exit) return tc.getOverallResult();
        const given = () => (tc.stateManager.getLatestStateSnapshot()?.checkedLocations ?? []).includes(check.name);
        tc.assertEqual('nobody has given the check yet', false, given());

        L.setAutoRestartQueue(false);
        L.setGameSpeed(100);
        L.clearQueue();
        gs.maxMana = gs.currentMana = 5000; // no walk here runs out
        gs.addLocationCheck(check.name, start);
        gs.updatePath(exit.targetRegion, exit.id, start);
        L.setBlockMode(start, 1, 'bot');
        tc.assertEqual('the queue begins with the check, on Bot', 'locationCheck bot', `${L.getActionQueue().find((a) => a.type !== 'regionMove' || a.sourceRegion)?.type} ${L.getBlockMode(start, 1)}`);
        tc.eventBus.subscribe('loopState:queueCompleted', ended, 'tests');
        for (let loop = 1; loop <= 3; loop++) {
            const before = ends;
            if (loop === 1) L.startProcessing(); else L.restartFromStart({ autoStart: true });
            const done = await tc.pollForCondition(() => ends > before && gs.getCurrentRegion() === exit.targetRegion, `loop ${loop}: the queue is done`, 15000, 25);
            tc.reportCondition(`loop ${loop}: the queue is done, the player is in ${exit.targetRegion}${done ? '' : ` (at ${gs.getCurrentRegion()} ${p().state?.player_pos?.x},${p().state?.player_pos?.y}, step ${L.currentActionIndex})`}`, !!done);
            await tc.stateManager.pingWorker(`loop-${loop}`, 3000);
            tc.assertEqual(`loop ${loop}: the check is given, no step is left open`, 'true false', `${given()} ${!!p()._loopsDrivenAction}`);
            if (!done) break;
        }
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        tc.eventBus.unsubscribe('loopState:queueCompleted', ended);
        L.stopProcessing();
        L.setAutoRestartQueue(autoRestart);
        L.setGameSpeed(speed);
        L.clearQueue();
        p()?._visualizer?.stop();
        gs.setLoopModeActive(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-bot-block-check-again',
    name: 'Maze: a Bot block that begins with a check ends in every loop',
    description: 'A committed world generated with mana. The start room\'s Bot block begins with a check and goes on to the next room. In the '
               + 'second and third loop the check is given already: the walk goes to its cell, the block ends, and the queue is done.',
    testFunction: botBlockCheckAgain,
    category: 'Maze block modes',
    enabled: false, // off by default — runs only in the test-substrates mode
});

async function playbackIntoAnotherGame(testController) {
    const room = 'region_1_0'; // its exit_0 leads to the Omsi room
    for (const [how, instant, more] of [['by the last step', false, []], ['in the middle', false, ['back']], ['in the middle, Instant', true, ['back']]]) {
        const panel = await enterMazeRegion(testController, room);
        if (!panel) return testController.getOverallResult();
        const exit = [...panel.world.exits.values()].find((e) => e.targetRegion === OMSI_TEST_REGION);
        const steps = findPath(panel.world, panel.state.player_pos, { kind: 'tile', x: exit.x, y: exit.y }, { inventory: new Set() })?.steps ?? [];
        const back = more.length ? stepsToActions([...steps].reverse()) : [];
        testController.reportCondition(`${how}: there is a way to the exit (${steps.length} cells)`, steps.length > 1);
        if (steps.length < 2) return testController.getOverallResult();
        refillMana();
        const moves = [];
        // A `resync` is no move: each embedded game that gets ready has the player's room announced again.
        let announced = 0;
        const heard = (d) => { if (d?.resync) announced += 1; else moves.push(d?.newRegion); };
        testController.eventBus.subscribe('gameState:regionChanged', heard);
        let stops = 0;
        try {
            const actions = [...stepsToActions(steps), ...back];
            panel.getPlaybackController().replayActions(actions, { departureExitId: exit.exit_id, instant, onStopped: () => { stops += 1; } });
            // One such announcement on purpose, so that every run has it: at normal speed it comes while the recording plays.
            testController.eventBus.publishAs('iframe:appReady', { iframeId: 'another-game-is-ready', timestamp: Date.now() }, 'iframeAdapter');
            testController.reportCondition(`${how}: premise, the room was announced again`, announced > 0);
            const out = await eventually(testController, () => readCurrentRegion() === OMSI_TEST_REGION && !panel._replayDriver, `${how}: out, and the playback is over`, 15000);
            testController.assertEqual(`${how}: out, and the playback is over`, true, !!out);
            await new Promise((r) => { setTimeout(r, 1000); }); // the rest would play in this time
            testController.assertEqual(`${how}: one move, nothing left to play`, `${OMSI_TEST_REGION}, 0`,
                `${moves.join(' ')}, ${panel._mazeQueue.length - panel._mazeQueue.cursor}`);
            testController.reportCondition(`${how}: no word of a stop (${panel.message})`, stops === 0 && !/Replay stopped/.test(panel.message ?? ''));
        } finally {
            testController.eventBus.unsubscribe('gameState:regionChanged', heard);
        }
    }
    return testController.getOverallResult();
}

registerTest({
    id: 'maze-playback-leaves-into-another-game',
    name: 'Maze: a playback that leaves into another game\'s room is over there',
    description: 'Plays a recording out of a maze whose exit leads to an Omsi room: by its last step, and by a step in the middle (normal and '
               + 'Instant). The player moves once, the rest is dropped, and the maze says nothing of a playback that stopped.',
    testFunction: playbackIntoAnotherGame,
    category: 'Maze block modes',
    enabled: false, // off by default — runs only in the test-substrates mode
});

const KEY_OF = { N: 'ArrowUp', S: 'ArrowDown', E: 'ArrowRight', W: 'ArrowLeft' };

/** Two wall cells in a row beside the player's cell, `[the farther, the nearer]`: a side pocket off every way through the room. */
function pocketBeside(world, { x, y }) {
    const wall = (c) => c.x >= 0 && c.y >= 0 && c.x < world.width && c.y < world.height && world.tiles[c.y * world.width + c.x] === TILE_WALL;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const [near, far] = [{ x: x + dx, y: y + dy }, { x: x + 2 * dx, y: y + 2 * dy }];
        if (wall(near) && wall(far)) return [far, near];
    }
    return null;
}

async function recordingKeepsAHazardTrap(testController) {
    const gs = getGameStateSingleton();
    gs.setLoopModeActive(false); // so that the wait below sees this world's own switch
    let panel = await enterMazeRegion(testController);
    if (!panel) return testController.getOverallResult();
    // Loops reads the preset's `loop_costs` again and then turns Loop mode on, any time after the rules are there. Turned off
    // before that, it came on in the middle of the row, and its gate refused the exit to every key.
    const loopOn = await testController.pollForCondition(() => gs.isLoopModeActive === true, 'Loops has turned Loop mode on for this world', 15000, 50);
    testController.reportCondition('premise: Loops has turned Loop mode on for this world', !!loopOn);
    if (!loopOn) return testController.getOverallResult();
    const { world, currentRegionId: room } = panel;
    const [hazardsBefore, tilesBefore] = [world.hazards, [...world.tiles]];
    const traps = (recording) => (recording?.actions ?? []).filter((a) => a.params?.trapped).length;
    try {
        const exit = pickExit(world);
        const cells = pocketBeside(world, panel.state.player_pos);
        testController.reportCondition('premise: an exit, and room for a side pocket at the arrival', !!exit && !!cells);
        if (!exit || !cells) return testController.getOverallResult();
        for (const c of cells) world.tiles[c.y * world.width + c.x] = TILE_FLOOR;
        world.hazards = [{ shape: 'linear', length: 2, tiles: cells, cycleLength: 2, phase: 0 }];
        for (const instant of [false, true]) {
            const how = instant ? 'Instant' : 'normal';
            // The visit by keys: onto the hazard's way until it traps, then out.
            gs.setLoopModeActive(false); // the exit is taken by hand, with no queue
            moveToRegion(room, null);
            panel = getPanelInstance();
            panel._takeLastRecording(); // an earlier visit's
            refillMana();
            const press = (step) => panel._handleKeydown({ key: KEY_OF[step] ?? ' ', preventDefault: () => {} });
            const near = stepsToActions(findPath(world, panel.state.player_pos, { kind: 'tile', ...cells[1] }, { inventory: new Set() }).steps)[0].actionId;
            const trapped = () => /Hazard-trapped/.test(panel.message ?? '');
            panel.message = '';
            for (let n = 0; n < 8 && !trapped(); n++) press(panel.state.player_pos.x === cells[1].x && panel.state.player_pos.y === cells[1].y ? 'WAIT' : near);
            testController.reportCondition(`${how}: premise, the hazard trapped the player`, trapped());
            for (let n = 0; n < 200 && readCurrentRegion() === room; n++) {
                const [next] = stepsToActions(findPath(world, panel.state.player_pos, { kind: 'tile', x: exit.exit.x, y: exit.exit.y },
                    { inventory: new Set(), hazards: world.hazards, allowWait: true })?.steps ?? []);
                if (!next) break;
                press(next.actionId ?? 'WAIT');
            }
            testController.assertEqual(`${how}: premise, out by the exit`, exit.targetRegion, readCurrentRegion());
            const recording = panel._takeLastRecording();
            testController.assertEqual(`${how}: the recording has the trap`, 1, traps(recording));
            if (!recording) return testController.getOverallResult();

            moveToRegion(room, null);
            refillMana();
            let stops = 0;
            panel.getPlaybackController().replayActions(recording.actions, { departureExitId: recording.departureExitId, recording, instant, onStopped: () => { stops += 1; } });
            const out = await eventually(testController, () => readCurrentRegion() === exit.targetRegion, `${how}: the replay is out by the same exit`, 20000);
            testController.assertEqual(`${how}: the replay is out by the same exit`, true, !!out);
            testController.assertEqual(`${how}: it was not stopped`, 0, stops);
            testController.assertEqual(`${how}: the replay went through the trap`, 1, traps(panel._takeLastRecording()));
        }
    } finally {
        world.hazards = hazardsBefore;
        tilesBefore.forEach((t, i) => { world.tiles[i] = t; });
        gs.setLoopModeActive(false); // as the row above leaves it
    }
    return testController.getOverallResult();
}

registerTest({
    id: 'maze-recording-keeps-a-hazard-trap',
    name: 'Maze: a visit with a hazard trap in it replays through the trap and out',
    description: 'Puts a moving hazard into a side pocket at the arrival, plays the room by keys into the trap and out, and replays that recording at normal '
               + 'speed and Instant: it goes through the trap and leaves by the same exit, with no word of a stop.',
    testFunction: recordingKeepsAHazardTrap,
    category: 'Maze block modes',
    enabled: false, // off by default — runs only in the test-substrates mode
});
