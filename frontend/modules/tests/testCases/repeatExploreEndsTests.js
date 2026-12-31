/**
 * In-app: "Repeat" on an Explore ends when an Explore has nothing left to do (⚖ the maintainer 2026-12-31, 31b752aa).
 *
 *   queue-repeat-explore-ends — a maze room in Loop mode, "Auto-remove completed" off. "Explore Region" is clicked and "Repeat" ticked in
 *     the room's block, then Start: Explores follow each other while one costs mana or finds something; the first that does neither is the
 *     last, the tick is off, and those done stay in the list. Before, about 31 more came every second.
 *
 * It loads its own world and sets the view, the discovery mode, the fog, what is seen in the room, the mana, both queue settings and the
 * queue itself; it puts them back.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { loopWorld, ROOM } from './mazeLeaveEndsWalkTests.js';

/** More Explores than the room could ever need: it has gone on without end. */
const TOO_MANY = 40;

async function repeatExploreEnds(tc) {
    const gs = getGameStateSingleton();
    const ctx = buildContext({ eventBus: tc.eventBus });
    const p = () => getPanelInstance();
    const loops = () => centralRegistry.getPublicFunction('loops', 'getLoopState')?.();
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        return tc.pollForCondition(() => gs.isLoopModeActive === on, `Loop mode ${on ? 'on' : 'off'}`, 10000, 25);
    };
    const block = () => document.querySelector(`.loop-region-block[data-region="${ROOM}"]`);
    const box = () => block()?.querySelector('.repeat-explore-checkbox') ?? null;
    const found = async (what, find) => {
        const el = await tc.pollForValue(find, what, 10000, 25);
        tc.reportCondition(what, !!el);
        return el;
    };
    const done = [];
    let [spends, known] = [0, 0];
    const onDone = ({ action }) => {
        if (action?.actionName !== 'explore') return;
        done.push({ paid: gs.manaSpends > spends, found: discoveryStateSingleton.countDiscovered() > known });
        [spends, known] = [gs.manaSpends, discoveryStateSingleton.countDiscovered()];
        if (done.length === TOO_MANY) loops().setRepeatExplore(ROOM, false);
    };
    let [autoRestart, autoRemove, fog] = [null, null, null];

    tc.eventBus.subscribe('loopState:actionCompleted', onDone, 'tests');
    try {
        await ctx.setSetting(MAZE_VIEW_SETTING, 'js');
        await loopMode(false); // so that Loop mode on says the load is through
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: await loopWorld(), selectedPlayerId: '1', sourceName: 'queue-repeat-explore-ends' }, 'tests');
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        const ready = await tc.pollForCondition(() => gs.isLoopModeActive, 'the load is through, Loop mode is on', 15000, 25);
        tc.reportCondition('the load is through, Loop mode is on', !!ready);
        if (!ready) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', true);
        for (const panelId of ['mazeRoomPanel', 'loopsPanel']) tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
        await tc.pollForCondition(() => !!p()?.world && !!document.querySelector('#loop-ui-toggle-pause'), 'the panels are there', 15000, 25);
        const L = loops();
        [autoRestart, autoRemove, fog] = [L.autoRestartQueue, L.autoRemoveCompleted, p().fogEnabled];
        L.setAutoRestartQueue(false);
        L.setAutoRemoveCompleted(false);
        gs.maxMana = gs.currentMana = 5000; // no walk here runs out
        L.clearQueue();
        await found(`the player is in ${ROOM}`, () => p()?.currentRegionId === ROOM && gs.getCurrentRegion() === ROOM && p().externalInventory !== null);
        p().fogEnabled = true;
        p().seenTilesByRegion.delete(ROOM);
        p()._expandFogVisibility(p()._computeVisibleAt(p().state.player_pos));

        gs.updatePath(ROOM, 'GameStart', 'Menu'); // free, and the first entry of the queue
        if (!await found('the room has a block', block)) return tc.getOverallResult();
        if (!box()) block()?.querySelector('.loop-region-header')?.click();
        (await found('its "Repeat" is shown', box))?.click();
        tc.assertEqual('"Repeat" is ticked', true, L.getRepeatExplore(ROOM));
        block()?.querySelector('.explore-btn')?.click();
        await found('one Explore is queued', () => L.getActionQueue().length === 2);
        L.setBlockMode(ROOM, 1, 'bot');
        [spends, known] = [gs.manaSpends, discoveryStateSingleton.countDiscovered()];
        done.length = 0;
        (await found('Start can be pressed', () => { const b = document.querySelector('#loop-ui-toggle-pause'); return b && !b.disabled && b.textContent === 'Start' ? b : null; }))?.click();
        await tc.pollForCondition(() => !!p()._loopsDrivenAction, 'the walk is handed over', 15000, 5);
        p()._visualizer.setRate(20);
        await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the queue ends', 30000, 25);

        tc.assertEqual('the first Explore costs mana', true, done[0]?.paid);
        tc.assertEqual('the first one that is free and finds nothing is the last', done.length - 1, done.findIndex((e) => !e.paid && !e.found));
        tc.assertEqual('each one done is still in the list after the way in, and no other', done.length + 1, L.getActionQueue().length);
        tc.assertEqual('the queue is complete', 'completed', L.getProcessingState());
        await found('the tick is off in the panel', () => box()?.checked === false);
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        tc.eventBus.unsubscribe?.('loopState:actionCompleted', onDone, 'tests');
        const L = loops();
        L?.setRepeatExplore(ROOM, false);
        if (autoRestart !== null) L.setAutoRestartQueue(autoRestart);
        L?.clearQueue();
        if (autoRemove !== null) L.setAutoRemoveCompleted(autoRemove);
        p()?._visualizer?.stop(); // the next start sets the speed
        if (fog !== null) p().fogEnabled = fog;
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'queue-repeat-explore-ends',
    name: 'Loops: "Repeat" on an Explore ends when there is nothing left to do',
    description: 'A generated maze world in Loop mode, "Auto-remove completed" off. "Explore Region" and "Repeat" in the room\'s block, then Start: '
        + 'the first Explore that costs nothing and finds nothing is the last, and the tick is off.',
    testFunction: repeatExploreEnds,
    category: 'Loops queue in the panels',
    enabled: false,
});
