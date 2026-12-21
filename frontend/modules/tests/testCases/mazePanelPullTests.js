/**
 * In-app: the traps that pull, in the real Maze panel with the items held by the app (⚖ the maintainer 2026-11-21, "waiting
 * pulls you").
 *
 *   maze-pull-ferry-by-hand — level 108 of the committed Seedling playthrough maze. Its lava is crossed only by waiting beside
 *     each of three armed traps. Without the Dark Suit a WAIT moves nobody; with it the player crosses with real key presses, and
 *     the panel and the app are told each part of the level the player lands in, over an exit the world has.
 *
 * The row loads its own world, and puts the view setting back.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { sharedWorldOwnerAt } from '../../mazeRoom/mazeRoomEngine.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';

const PRESET_PATH = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const ROOM = 'level_108__r2c0';
const AWAY = 'level_0__r7c6';
const TO_THE_FERRY = ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown'];
const WAIT = ' ';
const SUIT = 'Dark Suit';

async function ferryByHand(tc) {
    const gs = getGameStateSingleton();
    const press = (key) => getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    const at = () => { const { x, y } = getPanelInstance().state.player_pos; return `${x},${y}`; };
    const where = () => `${at()} ${getPanelInstance().currentRegionId} ${gs.getCurrentRegion()}`;
    const enter = async (region) => {
        moveToRegion(region, gs.getCurrentRegion());
        const up = await tc.pollForCondition(() => {
            const p = getPanelInstance();
            return !!p?.world && !!p.state && p.externalInventory !== null && p.currentRegionId === region && gs.getCurrentRegion() === region;
        }, `the player is in ${region}`, 15000, 50);
        if (!up) tc.reportCondition(`the player is in ${region}`, false);
        return !!up;
    };

    let view = 'js';
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        await tc.loadRulesFromFile(PRESET_PATH);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });

        const { items } = await (await fetch(PRESET_PATH)).json();
        const give = async (list) => {
            for (const i of list) await tc.stateManager.addItemToInventory(i.name, i.max_count ?? 1);
            await tc.stateManager.pingWorker('after-items', 5000);
            const last = list.at(-1).name;
            const held = await tc.pollForCondition(() => getPanelInstance()?.externalInventory?.has(last), `the panel holds "${last}"`, 10000, 50);
            tc.reportCondition(`the app holds the items, and the panel reads them there ("${last}")`, !!held);
            return !!held;
        };
        const all = Object.values(items['1']).filter((x) => !x.event);

        // everything but the suit: the lava's first cell opens to the Ghost Spear too, the traps to the suit alone
        if (!await enter(ROOM) || !await give(all.filter((i) => i.name !== SUIT))) return tc.getOverallResult();
        for (const key of TO_THE_FERRY) press(key);
        const beside = at();
        tc.reportCondition(`the player stands beside a trap (${beside})`, getPanelInstance().world.pulls.some((p) => p.disc.has(beside)));
        press(WAIT);
        tc.assertEqual('without the suit, a wait beside the first trap moves nobody', beside, at());

        // a fresh visit: the step into a trap's reach arms it only while the suit is held
        if (!await give(all.filter((i) => i.name === SUIT)) || !await enter(AWAY) || !await enter(ROOM)) return tc.getOverallResult();

        for (const key of TO_THE_FERRY) press(key);
        tc.assertEqual('beside the first trap, at the lava', `${beside} ${ROOM} ${ROOM}`, where());
        const { world } = getPanelInstance();
        const traps = [...world.pulls].sort((a, b) => a.y - b.y);
        const told = [ROOM];
        for (const [i, trap] of traps.entries()) {
            const region = sharedWorldOwnerAt(world, trap.x, trap.y);
            tc.reportCondition(`trap ${i + 1} is in another part of the level, with an exit into it`,
                region !== told.at(-1) && !!world.sharedWorld.links[`${told.at(-1)}>${region}`]);
            press(WAIT);
            tc.assertEqual(`a wait beside trap ${i + 1} pulls the player onto it, and the panel and the app are told its region`,
                `${trap.x},${trap.y} ${region} ${region}`, where());
            told.push(region);
            press('ArrowDown');
        }
        tc.reportCondition(`the player is over the lava (${at()})`, getPanelInstance().state.player_pos.y > traps.at(-1).y);
        tc.assertEqual('no press on the way was refused', null, getPanelInstance()._queueRefusal);
    } finally {
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-pull-ferry-by-hand',
    name: 'Maze: waiting beside a trap that pulls you crosses level 108\'s lava',
    description: 'Seedling level 108 in the Maze panel, by real key presses: without the Dark Suit a wait moves nobody; with it held by the app each '
        + 'wait pulls the player onto the next trap, and the panel and the app follow into that part of the level.',
    testFunction: ferryByHand,
    category: 'Maze crossing gate',
    enabled: false,
});
