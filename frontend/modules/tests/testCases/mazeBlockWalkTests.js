/**
 * In-app: automatic walks get past the blocks of a room (⚖ the maintainer 2026-12-24, "repair it").
 *
 *   maze-block-walk-level-8 — Level 8 of the committed Seedling playthrough maze, outside Loop mode, no items, entered from Level 7.
 *     The real ▶ button walks to Level 9, past two blocks that can be pushed. Then the real Explore button looks at all there is, and
 *     the Playback Bot, sent to Level 9 in the same visit, says there is no way (Explore pushed a block into it); entered again,
 *     Explore has nothing left to see and the Bot goes through.
 *
 * The row loads its own world, forgets what was seen of the room, and puts back the view setting, the fog and the Play section's fold.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';
import { getActivePanel as getBotPanel } from '../../playbackBot/index.js';

const PRESET_PATH = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
// Level 8 is two parts in one room: ROOM is the one Level 7 leads to, SOUTH the one with the way to Level 9
const [FROM, ROOM, SOUTH, TO] = ['level_7', 'level_8__r1c6', 'level_8__r6c6', 'level_9'];
const inLevel = (region) => region === ROOM || region === SOUTH;
const COMPLETE = 'Explore complete: no reachable un-seen tiles.';

async function blockWalkLevel8(tc) {
    const gs = getGameStateSingleton();
    const p = () => getPanelInstance();
    const at = () => `${p().currentRegionId} ${p().state.player_pos.x},${p().state.player_pos.y}`;
    const blocks = () => [...p().state.blocks].sort().join(' ');
    const click = async (what, selector) => {
        const button = await tc.pollForValue(() => { const b = p().rootElement.querySelector(selector); return b && !b.disabled ? b : null; }, `${what} can be pressed`, 5000, 50);
        tc.reportCondition(`${what} can be pressed`, !!button);
        button?.click();
    };
    const bar = (name) => `.maze-room-play .playback-control-bar-button-${name}`;
    const inRoom = (name) => tc.pollForCondition(() => !!p()?.world && !!p().state && p().externalInventory !== null && p().currentRegionId === name
        && gs.getCurrentRegion() === name, `the player is in ${name}`, 15000, 50);
    const enter = async () => {
        for (const name of [FROM, ROOM]) {
            if (gs.getCurrentRegion() !== name) moveToRegion(name, gs.getCurrentRegion());
            tc.reportCondition(`the player is in ${name}`, !!await inRoom(name));
        }
        tc.assertEqual('the blocks are where the level has them', [...p().world.blocks.keys()].sort().join(' '), blocks());
    };

    let view = 'js', playWasOpen = true, fog = null, bot = null;
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        tc.eventBus.publish('ui:activatePanel', { panelId: 'playbackBotPanel' });
        bot = (await tc.pollForValue(() => getBotPanel(), 'the Playback Bot panel', 5000, 100))?.getBot?.();
        tc.reportCondition('the Playback Bot is there', !!bot);
        if (!bot) return tc.getOverallResult();
        bot.reset();
        await tc.loadRulesFromFile(PRESET_PATH);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        await tc.pollForCondition(() => !!p()?.world, 'a maze room is loaded', 15000, 50);
        playWasOpen = p().expandedSections.has('play');
        p().expandedSections.add('play');
        fog = p().fogEnabled;
        p().fogEnabled = true;
        bot.refresh();

        // ▶ takes the exits in the order of their names, each once: the way back to Level 7 comes first
        let went = null;
        for (let i = 0; i < 2 && went !== TO; i++) {
            await enter();
            p().render();
            const cells = new Set();
            await click('▶', bar('play'));
            await tc.pollForCondition(() => { if (inLevel(p().currentRegionId)) cells.add(at()); return !inLevel(p().currentRegionId) || p()._visualizer.isStuck(); }, '▶ goes out of Level 8', 20000, 10);
            went = p().currentRegionId;
            tc.reportCondition(`▶ goes out (into ${went}; ${cells.size} cells)`, !inLevel(went));
            p()._visualizer.stop();
        }
        tc.assertEqual('▶ reaches Level 9', TO, went);

        for (const part of [ROOM, SOUTH]) p().seenTilesByRegion.delete(part);
        await enter();
        p()._seenByLevel.delete(p().world);
        p().render();
        const start = at();
        const explore = async (visit) => {
            await click('Explore', '.maze-room-explore-btn');
            await tc.pollForCondition(() => !p()._directExploreActive, `${visit}: Explore ends`, 60000, 20);
            tc.assertEqual(`${visit}: Explore`, `${COMPLETE} true`, `${p().message} ${inLevel(p().currentRegionId)}`);
        };
        // the Bot takes an exit of the part it is in
        const send = (from, to) => bot.sendByClick({ kind: 'exit', regionName: from,
            name: tc.stateManager.getStaticData().regions.get(from).exits.find((e) => e.connected_region === to).name });
        await explore('first visit');
        tc.reportCondition(`Explore walked (${start} to ${at()})`, at() !== start);
        tc.reportCondition('the Bot takes the walk to Level 9', send(SOUTH, TO).ok);
        await tc.pollForCondition(() => bot.getStatusText()?.startsWith('error') || !inLevel(p().currentRegionId), 'the Bot ends its walk', 15000, 20);
        tc.reportCondition(`after Explore the Bot says there is no way ("${bot.getStatusText()}")`, inLevel(p().currentRegionId) && /^error: .*no path/.test(bot.getStatusText() ?? ''));

        await enter();
        p().render();
        const again = at();
        await explore('second visit');
        tc.assertEqual('nothing is left to see: the player stays', again, at());
        tc.reportCondition('the Bot takes the walk to the south part', send(ROOM, SOUTH).ok);
        tc.reportCondition('the Bot gets there', !!await inRoom(SOUTH));
        tc.reportCondition('the Bot takes the walk to Level 9 again', send(SOUTH, TO).ok);
        tc.reportCondition('entered again, the Bot goes through to Level 9', !!await inRoom(TO));
    } finally {
        bot?.stop?.();
        const panel = p();
        panel?._visualizer?.stop();
        if (panel && fog !== null) panel.fogEnabled = fog;
        if (!playWasOpen && panel) panel.expandedSections.delete('play');
        panel?.render?.();
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-block-walk-level-8',
    name: 'Maze: automatic walks get past the blocks of Level 8',
    description: 'Seedling level 8 in the Maze panel, outside Loop mode: the real play button walks to level 9 past two blocks that can be pushed. '
        + 'After an Explore the Playback Bot says there is no way there; once the level is entered again it goes through.',
    testFunction: blockWalkLevel8,
    category: 'Maze crossing gate',
    enabled: false,
});
