/**
 * In-app: an Explore block of the Loops queue stays in its maze room (⚖ the maintainer 2026-12-22).
 *
 *   maze-queue-explore-stays — Loop mode, a maze room with an unseen exit three steps away. An Explore and then a second one; then an
 *     Explore and then a move out: the real Start button of the Loops panel, and the queue runs to its end each time. Before, the
 *     Explore went out through the exit, and the block after it stood still for good.
 *
 * It loads the world of `maze-queue-walk-exit-click` and sets the view, the discovery mode, the fog, the tiles seen in the room, the
 * mana and the queue itself; the settings, the fog and the queue are put back.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { loopWorld, ROOM, WANTED } from './mazeLeaveEndsWalkTests.js';

/** Steps a second (a walk starts at 4). */
const QUICK = 20;

async function queueExploreStays(tc) {
    const gs = getGameStateSingleton();
    const ctx = buildContext({ eventBus: tc.eventBus });
    const p = () => getPanelInstance();
    const loops = () => centralRegistry.getPublicFunction('loops', 'getLoopState')?.();
    const open = (panelId) => tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        return tc.pollForCondition(() => gs.isLoopModeActive === on, `Loop mode ${on ? 'on' : 'off'}`, 10000, 25);
    };
    const answers = [];
    const onAnswer = (d) => answers.push(d.completed);
    let [autoRestart, fog] = [null, null];

    /** A new loop with an Explore of ROOM and `next` after it, nothing seen there but from the entrance; Start is pressed; how it ended. */
    const run = async (what, next) => {
        const L = loops();
        L.clearQueue();
        const home = await tc.pollForCondition(() => p()?.currentRegionId === ROOM && gs.getCurrentRegion() === ROOM && p().externalInventory !== null, `${what}: the player is in ${ROOM}`, 15000, 25);
        tc.reportCondition(`${what}: the player is in ${ROOM}`, !!home);
        if (!home) return;
        p().fogEnabled = true;
        p().seenTilesByRegion.delete(ROOM);
        p()._expandFogVisibility(p()._computeVisibleAt(p().state.player_pos));
        gs.addCustomAction('explore', {});
        next();
        L.setBlockMode(ROOM, 1, 'bot');
        answers.length = 0;
        open('loopsPanel');
        const start = await tc.pollForValue(() => { const b = document.querySelector('#loop-ui-toggle-pause'); return b && !b.disabled && b.textContent === 'Start' ? b : null; }, `${what}: Start can be pressed`, 10000, 25);
        tc.reportCondition(`${what}: Start can be pressed`, !!start);
        start?.click();
        await tc.pollForCondition(() => !!p()._loopsDrivenAction, `${what}: the walk is handed over`, 15000, 5);
        p()._visualizer.setRate(QUICK);
        await tc.pollForCondition(() => L.getProcessingState() === 'completed', `${what}: the queue ends`, 20000, 25);
        const line = document.querySelector('#current-action-container')?.textContent.trim();
        return `in ${gs.getCurrentRegion()}, entry ${L.currentActionIndex} of ${L.getActionQueue().length}, answers: ${answers.join(' ')}, "${line}"`;
    };

    tc.eventBus.subscribe('loops:substrateActionCompleted', onAnswer, 'tests');
    try {
        await ctx.setSetting(MAZE_VIEW_SETTING, 'js');
        await loopMode(false); // so that Loop mode on says the load is through
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: await loopWorld(), selectedPlayerId: '1', sourceName: 'maze-queue-explore-stays' }, 'tests');
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        const ready = await tc.pollForCondition(() => gs.isLoopModeActive, 'the load is through, Loop mode is on', 15000, 25);
        tc.reportCondition('the load is through, Loop mode is on', !!ready);
        if (!ready) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        for (const id of ['mazeRoomPanel', 'loopsPanel']) open(id);
        await tc.pollForCondition(() => !!p()?.world && !!document.querySelector('#loop-ui-toggle-pause'), 'the panels are there', 15000, 25);
        fog = p().fogEnabled;
        autoRestart = loops().autoRestartQueue;
        loops().setAutoRestartQueue(false);
        gs.maxMana = gs.currentMana = 5000; // no walk here runs out

        tc.assertEqual('Explore, then a second Explore: the queue runs to its end, and the player is still in the room',
            `in ${ROOM}, entry 2 of 2, answers: true true, "Queue complete"`, await run('two Explores', () => gs.addCustomAction('explore', {})));
        tc.assertEqual('Explore, then a move out: the queue runs to its end, through the exit of the move',
            `in ${WANTED.to}, entry 2 of 2, answers: true true, "Queue complete"`, await run('Explore and a move', () => gs.updatePath(WANTED.to, WANTED.name, ROOM)));
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        tc.eventBus.unsubscribe?.('loops:substrateActionCompleted', onAnswer, 'tests');
        if (autoRestart !== null) loops()?.setAutoRestartQueue(autoRestart);
        loops()?.clearQueue();
        p()?._visualizer?.stop(); // the next start sets the speed
        if (fog !== null) p().fogEnabled = fog;
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-queue-explore-stays',
    name: 'Maze: an Explore block of the Loops queue stays in its room, and the next block runs',
    description: 'A generated maze world in Loop mode, an unseen exit near the entrance. Explore and a second Explore, then Explore and a move out, '
        + 'by the Start button of the Loops panel: the queue runs to its end each time.',
    testFunction: queueExploreStays,
    category: 'Maze crossing gate',
    enabled: false,
});
