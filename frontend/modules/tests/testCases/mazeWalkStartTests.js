/**
 * In-app: automatic walking starts from where the player stands (⚖ the maintainer 2026-12-21).
 *
 *   maze-play-starts-where-you-stand — a room of the committed Seedling playthrough maze, in the real Maze panel: some cells by
 *     real key presses, then the real ▶ button. The player walks on from there and never moves more than one cell between two
 *     draws; more keys, then ⏹: the player stays.
 *
 * The room has no traps that pull (a reel moves several cells at once). The row loads its own world and puts back the view
 * setting and the Play section's fold.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { INPUT_N, INPUT_S, INPUT_E, INPUT_W, getExitAt, step } from '../../mazeRoom/mazeRoomEngine.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';

const PRESET_PATH = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const ROOM = 'level_36';
/** A room with item actions, so with item buttons (level 36 has none). */
const ITEM_ROOM = 'level_3__r0c4';
const KEYS = { [INPUT_N]: 'ArrowUp', [INPUT_S]: 'ArrowDown', [INPUT_E]: 'ArrowRight', [INPUT_W]: 'ArrowLeft' };

async function playStartsHere(tc) {
    const gs = getGameStateSingleton();
    const panel = () => getPanelInstance();
    const at = () => { const { x, y } = panel().state.player_pos; return `${x},${y}`; };
    const seen = new Set();
    /** `count` real key presses, each onto a cell not stood on yet, no exit. */
    const byHand = (count) => {
        for (let i = 0; i < count; i++) {
            const p = panel();
            seen.add(at());
            const input = Object.keys(KEYS).find((k) => {
                const next = step(p.world, p.state, k, p.externalInventory);
                const c = next?.player_pos;
                return c && !seen.has(`${c.x},${c.y}`) && !getExitAt(p.world, c.x, c.y);
            });
            if (!input) break;
            p.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: KEYS[input], bubbles: true }));
        }
        return at();
    };
    const click = (name) => {
        const button = panel().rootElement.querySelector(`.playback-control-bar-button-${name}`);
        tc.reportCondition(`the ${name} button is on the page and enabled`, !!button && !button.disabled);
        button?.click();
    };

    let view = 'js';
    let playWasOpen = true;
    let watched = null;
    try { view = await settingsManager.getSetting(MAZE_VIEW_SETTING, 'js'); } catch { /* keep js */ }
    try {
        await settingsManager.updateSetting(MAZE_VIEW_SETTING, 'js', { persist: false });
        if (gs.isLoopModeActive) gs.setLoopModeActive(false);
        await tc.loadRulesFromFile(PRESET_PATH);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        moveToRegion(ROOM, gs.getCurrentRegion());
        const up = await tc.pollForCondition(() => {
            const p = panel();
            return !!p?.world && !!p.state && p.externalInventory !== null && p.currentRegionId === ROOM && gs.getCurrentRegion() === ROOM;
        }, `the player is in ${ROOM}`, 15000, 50);
        tc.reportCondition(`the player is in ${ROOM}`, !!up);
        if (!up) return tc.getOverallResult();
        const p = panel();
        tc.reportCondition('the room has no trap that pulls', !(p.world.pulls?.length > 0));
        playWasOpen = p.expandedSections.has('play');
        p.expandedSections.add('play');
        p.render();

        const entrance = at();
        const hand = byHand(5);
        tc.reportCondition(`the keys moved the player (${entrance} to ${hand})`, hand !== entrance);

        // every draw while the walk runs in this room
        const cells = [hand];
        const render = p.render;
        watched = () => { p.render = render; };
        p.render = (...args) => { if (p.currentRegionId === ROOM && p.state) cells.push(at()); return render.apply(p, args); };
        click('play');
        await tc.pollForCondition(() => new Set(cells).size >= 4 || p.currentRegionId !== ROOM, 'the walk makes three steps', 10000, 20);
        const far = cells.slice(1).filter((c, i) => {
            const [[a, b], [x, y]] = [cells[i], c].map((t) => t.split(',').map(Number));
            return Math.abs(a - x) + Math.abs(b - y) > 1;
        });
        tc.reportCondition(`the walk moved the player (${[...new Set(cells)].join(' ')})`, new Set(cells).size > 1);
        tc.assertEqual('no jump: one cell at most between two draws', '', far.join(' '));
        if (p.currentRegionId !== ROOM) { tc.reportCondition('the walk is still in the room', false); return tc.getOverallResult(); }

        const queued = p._mazeQueue.length;
        const before = at();
        const walking = p._visualizer.isRunning();
        for (const key of Object.values(KEYS)) p.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        tc.reportCondition('the keys were pressed during the walk', walking);
        tc.assertEqual('keys during the walk do nothing', `${before}, ${queued} in the queue`, `${at()}, ${p._mazeQueue.length} in the queue`);

        click('stop');
        const moved = byHand(2);
        p._visualizer.stop();
        tc.assertEqual('after Stop and more keys, a second Stop moves nobody', moved, at());

        moveToRegion(ITEM_ROOM, gs.getCurrentRegion());
        const there = await tc.pollForCondition(() => p.currentRegionId === ITEM_ROOM && gs.getCurrentRegion() === ITEM_ROOM,
            `the player is in ${ITEM_ROOM}`, 15000, 50);
        tc.reportCondition(`the player is in ${ITEM_ROOM}`, !!there);
        if (!there) return tc.getOverallResult();
        const greyed = () => [...p.rootElement.querySelectorAll('button.maze-room-item-action')].map((b) => b.disabled);
        const all = greyed().length;
        tc.reportCondition(`the room has item buttons (${all}), and they work`, all > 0 && !greyed().some(Boolean));
        click('play');
        tc.assertEqual('the walk greys every item button', `${all} of ${all}`, `${greyed().filter(Boolean).length} of ${greyed().length}`);
        click('stop');
        tc.assertEqual('after Stop every item button works again', `0 of ${all}`, `${greyed().filter(Boolean).length} of ${greyed().length}`);
    } finally {
        watched?.();
        panel()?._visualizer?.stop();
        if (!playWasOpen && panel()) { panel().expandedSections.delete('play'); panel().render(); }
        try { await settingsManager.updateSetting(MAZE_VIEW_SETTING, view, { persist: false }); } catch { /* best effort */ }
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-play-starts-where-you-stand',
    name: 'Maze: the play button walks on from where you stand',
    description: 'Seedling level 36 in the Maze panel: some cells by real key presses, then the real play button. The player walks on from '
        + 'there, one cell at a time, keys during the walk do nothing, and Stop after more keys leaves the player where they are. In a room with item '
        + 'buttons, they are greyed out during the walk and work again after Stop.',
    testFunction: playStartsHere,
    category: 'Maze crossing gate',
    enabled: false,
});
