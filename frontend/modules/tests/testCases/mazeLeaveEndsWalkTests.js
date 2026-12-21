/**
 * In-app: leaving a room ends its walk (⚖ the maintainer 2026-12-21).
 *
 *   maze-restart-ends-the-walk — a committed generated maze world that starts at Menu, Loop mode off. The real ▶ button, then the
 *     real Restart button of the Menu panel: the player stays at Menu until the real exit button there is clicked. Then ▶ again,
 *     left alone: the walk that goes out through an exit itself goes on in the next room. Then the real Explore button and Restart,
 *     as with ▶. Explore comes last: once it has run, ▶ picks no goal of its own until a reset.
 *
 * The row loads its own world and puts back the view setting and the Play section's fold.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';

const PRESET_PATH = './presets/procgen_maze/AP_3/AP_3_rules.json';
const ROOM = 'region_2_2';
/** Longer than the walk needed to take the player out of Menu before (about 1.5 s at 4 steps a second). */
const STAY_MS = 4000;

async function restartEndsTheWalk(tc) {
    const gs = getGameStateSingleton();
    const p = () => getPanelInstance();
    const at = () => `${p().state.player_pos.x},${p().state.player_pos.y}`;
    const inRoom = (name) => tc.pollForCondition(() => !!p()?.world && p().externalInventory !== null && p().currentRegionId === name
        && gs.getCurrentRegion() === name, `the player is in ${name}`, 15000, 50);
    const click = async (what, find) => {
        const button = await tc.pollForValue(find, what, 5000, 50);
        tc.reportCondition(`${what} is on the page and enabled`, !!button && !button.disabled);
        button?.click();
        return !!button;
    };
    const PLAY = ['the play button', () => p().rootElement.querySelector('.playback-control-bar-button-play')];
    const EXPLORE = ['the Explore button', () => p().rootElement.querySelector('.maze-room-explore-btn')];

    let view = 'js';
    let playWasOpen = true;
    const moves = [];
    const onMove = (d) => { if (!d?.resync) moves.push(d.newRegion); };
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        await tc.loadRulesFromFile(PRESET_PATH);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        tc.eventBus.publish('ui:activatePanel', { panelId: 'menuPanel' });
        if (gs.getCurrentRegion() !== ROOM) moveToRegion(ROOM, gs.getCurrentRegion());
        if (!await inRoom(ROOM)) { tc.reportCondition(`the player is in ${ROOM}`, false); return tc.getOverallResult(); }
        playWasOpen = p().expandedSections.has('play');
        p().expandedSections.add('play');
        p().render();
        tc.eventBus.subscribe('gameState:regionChanged', onMove);

        const restart = () => click('the Restart button', () => document.querySelector('#menu-panel-restart'));
        const backIn = async (name) => {
            await click('the exit button of the menu', () => document.querySelector('.menu-panel-exit-button'));
            tc.reportCondition(`${name}: the exit of the menu leads into ${ROOM}`, !!await inRoom(ROOM));
        };
        const entrance = at();
        const leaveUnder = async ([name, find]) => {
            await click(name, find);
            const walked = await tc.pollForCondition(() => at() !== entrance && p()._visualizer.isWalking(), `${name}: a step is walked`, 5000, 5);
            tc.reportCondition(`${name}: a step is walked, and the walk goes on`, !!walked);
            await restart();
            tc.assertEqual(`${name}, Restart: the player is at Menu`, 'Menu', gs.getCurrentRegion());
            moves.length = 0;
            await new Promise((resolve) => { setTimeout(resolve, STAY_MS); });
            tc.assertEqual(`${name}, Restart, nothing for ${STAY_MS} ms: still at Menu, no walk`, 'Menu, moves: , walking: false, clock: false',
                `${gs.getCurrentRegion()}, moves: ${moves.join(' ')}, walking: ${p()._visualizer.isWalking()}, clock: ${p()._visualizer.isRunning()}`);
            await backIn(name);
            tc.assertEqual(`${name}: back at the entrance`, entrance, at());
        };

        await leaveUnder(PLAY);
        moves.length = 0;
        await click(...PLAY);
        await tc.pollForCondition(() => moves.length >= 2, 'a walk left alone goes on through two exits', 20000, 20);
        tc.reportCondition(`a walk left alone goes on through its own exits (${moves.join(' ')})`, moves.length >= 2 && !moves.includes('Menu'));
        await restart();
        await backIn('the walk through the rooms');
        await leaveUnder(EXPLORE);
    } finally {
        tc.eventBus.unsubscribe?.('gameState:regionChanged', onMove);
        p()?._visualizer?.stop();
        if (!playWasOpen && p()) { p().expandedSections.delete('play'); p().render(); }
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-restart-ends-the-walk',
    name: 'Maze: Restart ends the walk of the room you leave',
    description: 'A generated maze world that starts at Menu. The real play button, then the real Restart button: the player stays at Menu until the '
        + 'exit there is clicked. The same with Explore. A walk that goes out through an exit by itself goes on in the next room.',
    testFunction: restartEndsTheWalk,
    category: 'Maze crossing gate',
    enabled: false,
});
