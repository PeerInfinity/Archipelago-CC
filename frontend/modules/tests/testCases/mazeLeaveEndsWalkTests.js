/**
 * In-app: leaving a room ends its walk (⚖ the maintainer 2026-12-21).
 *
 *   maze-restart-ends-the-walk — a committed generated maze world that starts at Menu, Loop mode off. The real ▶ button, then the
 *     real Restart button of the Menu panel: the player stays at Menu until the real exit button there is clicked. Then ▶ again,
 *     left alone: the walk that goes out through an exit itself goes on in the next room. Then the real Explore button and Restart,
 *     as with ▶.
 *   maze-play-after-explore — the same world, the real buttons. Explore and Stop; Explore until nothing is left; the Playback Bot's
 *     Play and Stop: each time Explore and ▶ can be pressed, nothing runs, and ▶ walks the room and goes out.
 *
 * Each row loads its own world and puts back the view setting and the Play section's fold.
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

async function playAfterExplore(tc) {
    const gs = getGameStateSingleton();
    const p = () => getPanelInstance();
    const at = () => `${p().currentRegionId} ${p().state.player_pos.x},${p().state.player_pos.y}`;
    const inMaze = (sel) => p().rootElement.querySelector(sel);
    const bar = (name) => inMaze(`.maze-room-play .playback-control-bar-button-${name}`);
    const click = async (what, find) => {
        const button = await tc.pollForValue(() => { const b = find(); return b && !b.disabled ? b : null; }, `${what} can be pressed`, 5000, 50);
        tc.reportCondition(`${what} can be pressed`, !!button);
        button?.click();
    };
    const EXPLORE = ['Explore', () => inMaze('.maze-room-explore-btn')];
    const moves = [];
    const onMove = (d) => { if (!d?.resync) moves.push(d.newRegion); };

    let view = 'js';
    let playWasOpen = true;
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        await tc.loadRulesFromFile(PRESET_PATH);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        await tc.pollForCondition(() => !!p()?.world && p().externalInventory !== null, 'a maze room is loaded', 15000, 50);
        playWasOpen = p().expandedSections.has('play');
        p().expandedSections.add('play');
        tc.eventBus.subscribe('gameState:regionChanged', onMove);

        /** Into `room` as if for the first time: nothing seen there, and a walker that has done nothing. */
        const enter = async (room) => {
            p().seenTilesByRegion.delete(room);
            moveToRegion(room, gs.getCurrentRegion());
            const there = await tc.pollForCondition(() => p().currentRegionId === room && gs.getCurrentRegion() === room, `the player is in ${room}`, 15000, 50);
            tc.reportCondition(`the player is in ${room}`, !!there);
            await click('↺', () => bar('reset'));
        };
        const stepWalked = async (who, from) => tc.reportCondition(`${who}: a step is walked`,
            !!await tc.pollForCondition(() => at() !== from && p()._visualizer.isWalking(), `${who}: a step is walked`, 8000, 5));
        const thenPlay = async (after) => {
            const status = inMaze('.maze-room-play .playback-control-bar-status')?.textContent ?? '';
            tc.assertEqual(`${after}: Explore and ▶ can be pressed, Stop cannot, not "Running…"`, 'false false true false',
                `${EXPLORE[1]().disabled} ${bar('play').disabled} ${bar('stop').disabled} ${status.includes('Running')}`);
            moves.length = 0;
            await click(`${after}: ▶`, () => bar('play'));
            tc.reportCondition(`${after}: ▶ walks the room and goes out`,
                !!await tc.pollForCondition(() => moves.length > 0, `${after}: ▶ goes out`, 20000, 20));
            await click('Stop', () => bar('stop'));
        };

        await enter(ROOM);
        let from = at();
        await click(...EXPLORE);
        await stepWalked('Explore', from);
        await click('Stop', () => bar('stop'));
        await thenPlay('Explore, Stop');

        // everything there can be seen without going out
        await enter('region_3_2');
        await click(...EXPLORE);
        const ended = await tc.pollForCondition(() => !p()._directExploreActive, 'Explore ends', 15000, 20);
        tc.assertEqual('Explore ends in its room', 'true region_3_2', `${!!ended} ${gs.getCurrentRegion()}`);
        await thenPlay('Explore to its end');

        await enter(ROOM);
        from = at();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        const botBar = (name) => document.querySelector(`.playback-bot .playback-control-bar-button-${name}`);
        await click("the Bot's Play", () => botBar('play'));
        await stepWalked('the Bot', from);
        await click("the Bot's Stop", () => botBar('stop'));
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        await thenPlay('the Bot, Stop');
        await click("the Bot's ↺", () => botBar('reset'));
    } finally {
        tc.eventBus.unsubscribe?.('gameState:regionChanged', onMove);
        p()?._visualizer?.stop();
        if (!playWasOpen && p()) { p().expandedSections.delete('play'); p().render(); }
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-play-after-explore',
    name: 'Maze: Explore and Play work again after an Explore or a Bot walk',
    description: 'A generated maze world, the real buttons: Explore and Stop, Explore until nothing is left, and the Playback Bot\'s Play and Stop. '
        + 'Each time Explore and Play can be pressed again, nothing runs, and Play walks the room and goes out.',
    testFunction: playAfterExplore,
    category: 'Maze crossing gate',
    enabled: false,
});
