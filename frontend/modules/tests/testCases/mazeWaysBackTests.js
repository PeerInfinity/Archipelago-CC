/**
 * In-app: a maze room entered two ways, in a world the top-down pipeline makes here (⚖ the maintainer 2026-12-23: "You always
 * return to the room you came from").
 *
 *   topdown-way-back — `twoWaysIn` (procgenPipeline/waysBack.fixture.js): the Cellar is entered from the Yard (Red Key) and from
 *     the Shed (Blue Key). The Playback Bot walks in from the Shed without the Red Key. The exit to the Yard is locked, for the
 *     Bot and for the real Explore button; after the real Reset Player button the player is on the
 *     way back to the Shed, where they came in, not at the entrance; it leads to the Shed, at the hatch. With
 *     the Red Key the exit to the Yard opens. Then Loop mode: the real Start button, a queue into the Cellar and back, twice. The
 *     second time the Cellar's block is on Manual: Reset Player puts the player back at the hatch, and the block stays parked.
 *
 * It sets the view, the discovery mode, the mana and the queue itself and puts them back.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { INPUT_N, INPUT_S, INPUT_E, INPUT_W, step } from '../../mazeRoom/mazeRoomEngine.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';
import { getActivePanel as getBotPanel } from '../../playbackBot/index.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { preloadDefaultContent } from '../../procgenPipeline/worldContent.js';
import { topDownWorld, twoWaysIn } from '../../procgenPipeline/waysBack.fixture.js';

/** Steps a second (a walk starts at 4). */
const QUICK = 20;
const STEPS = [[INPUT_N, 0, -1], [INPUT_S, 0, 1], [INPUT_E, 1, 0], [INPUT_W, -1, 0]];
const KEY_OF = new Map([[INPUT_N, 'ArrowUp'], [INPUT_S, 'ArrowDown'], [INPUT_E, 'ArrowRight'], [INPUT_W, 'ArrowLeft']]);

async function wayBack(tc) {
    const gs = getGameStateSingleton();
    const ctx = buildContext({ eventBus: tc.eventBus });
    const p = () => getPanelInstance();
    const loops = () => centralRegistry.getPublicFunction('loops', 'getLoopState')?.();
    const open = (panelId) => tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        return tc.pollForCondition(() => gs.isLoopModeActive === on, `Loop mode ${on ? 'on' : 'off'}`, 10000, 25);
    };
    const inRoom = (name) => tc.pollForCondition(() => !!p()?.world && p().externalInventory !== null && p().currentRegionId === name
        && gs.getCurrentRegion() === name, `the player is in ${name}`, 20000, 10);
    const held = (item) => (tc.stateManager.getLatestStateSnapshot()?.inventory?.[item] ?? 0) > 0;
    const exitTo = (region) => [...p().world.exits.values()].find((e) => e.targetRegion === region);
    const cell = ({ x, y }) => `${x},${y}`;
    const click = async (what, selector) => {
        const button = await tc.pollForValue(() => { const b = document.querySelector(selector); return b && !b.disabled ? b : null; }, `${what} can be pressed`, 10000, 25);
        tc.reportCondition(`${what} can be pressed`, !!button);
        button?.click();
    };
    const press = (input) => p().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: KEY_OF.get(input), bubbles: true, cancelable: true }));
    /** A step by hand from where the player stands that leads to no exit. */
    const stepOff = () => {
        const { player_pos: at } = p().state;
        const [input] = STEPS.find(([way, dx, dy]) => step(p().world, p().state, way, p().externalInventory, p()._planningClearanceOpts())
            && ![...p().world.exits.values()].some((e) => cell(e) === cell({ x: at.x + dx, y: at.y + dy }))) ?? [];
        press(input);
        return input;
    };
    const moves = [];
    const onMove = (d) => { if (!d?.resync) moves.push(d.newRegion); };
    let [bot, autoRestart, playWasOpen] = [null, null, true];

    /** The Bot is sent to a place or an exit of the room; `there` tells when it has done it. */
    const send = async (kind, name, regionName, what, there) => {
        const sent = bot.sendByClick({ kind, name, regionName });
        tc.reportCondition(`${what}: the Bot goes (${JSON.stringify(sent)})`, sent.ok);
        p()._visualizer?.setRate(QUICK);
        const done = sent.ok && await there();
        tc.reportCondition(what, !!done);
        return !!done;
    };
    const take = (item, place, region) => send('location', place, region, `the Bot takes the ${item}`, () => tc.pollForCondition(() => held(item), `the ${item} is held`, 20000, 25));
    const leave = (exit, from, to) => send('exit', exit, from, `from the ${from} into the ${to}`, () => inRoom(to));
    /** The steps onto the cell of an exit, from each side, with what the player holds. */
    const stepsOnto = (exit) => STEPS.filter(([input, dx, dy]) => {
        const next = step(p().world, { ...p().state, player_pos: { x: exit.x - dx, y: exit.y - dy } }, input, p().externalInventory, p()._planningClearanceOpts());
        return next && cell(next.player_pos) === cell(exit);
    }).length;

    try {
        await ctx.setSetting(MAZE_VIEW_SETTING, 'js');
        await preloadDefaultContent();
        await loopMode(false); // so that Loop mode on says the load is through
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 10000);
        tc.eventBus.publish('files:jsonLoaded', { jsonData: topDownWorld(twoWaysIn(), {}, { enableLoopMode: true }), selectedPlayerId: '1', sourceName: 'topdown-way-back' }, 'tests');
        await loaded;
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        const ready = await tc.pollForCondition(() => gs.isLoopModeActive, 'the load is through, Loop mode is on', 15000, 25);
        tc.reportCondition('the load is through, Loop mode is on', !!ready);
        if (!ready) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        await loopMode(false);
        for (const id of ['playbackBotPanel', 'mazeRoomPanel']) open(id);
        bot = (await tc.pollForValue(() => getBotPanel(), 'the Playback Bot panel', 5000, 100))?.getBot?.();
        tc.reportCondition('the Playback Bot is there', !!bot);
        if (!bot) return tc.getOverallResult();
        bot.reset();
        if (gs.getCurrentRegion() !== 'Yard') moveToRegion('Yard', gs.getCurrentRegion());
        if (!await inRoom('Yard')) { tc.reportCondition('the player is in the Yard', false); return tc.getOverallResult(); }
        bot.refresh();
        playWasOpen = p().expandedSections.has('play');
        p().expandedSections.add('play');
        p().render();
        tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');

        if (!await take('Blue Key', 'Yard chest', 'Yard') || !await leave('path', 'Yard', 'Shed') || !await leave('hatch', 'Shed', 'Cellar')) return tc.getOverallResult();
        tc.assertEqual('in the Cellar the player stands on the way back to the Shed', cell(exitTo('Shed')), cell(p().state.player_pos));
        tc.reportCondition('no Red Key is held', !held('Red Key'));
        const refused = bot.sendByClick({ kind: 'exit', name: exitTo('Yard').exitName, regionName: 'Cellar' });
        tc.reportCondition(`the Bot does not go to the locked exit (${JSON.stringify(refused)})`, refused.ok === false);
        tc.assertEqual('no step leads onto the locked exit', 0, stepsOnto(exitTo('Yard')));

        moves.length = 0;
        await click('Explore', '.maze-room-explore-btn');
        p()._visualizer.setRate(QUICK);
        await tc.pollForCondition(() => !p()._directExploreActive && !p()._visualizer.isWalking(), 'Explore ends', 20000, 25);
        tc.reportCondition(`Explore never goes to the Yard (${moves.join(' ') || 'it stays'})`, !moves.includes('Yard'));
        if (gs.getCurrentRegion() !== 'Cellar' && !await leave('hatch', 'Shed', 'Cellar')) return tc.getOverallResult();

        const door = cell(exitTo('Shed')), pathNow = () => JSON.stringify(gs.getPath().filter((e) => e.type === 'regionMove'));
        if (cell(p().state.player_pos) === door) stepOff();
        tc.reportCondition(`before Reset Player: off the way in (${cell(p().state.player_pos)}), which is not the entrance`, cell(p().state.player_pos) !== door && cell(p().world.entrance) !== door);
        const path = pathNow();
        await click('Reset Player', '.maze-room-reset-player-btn');
        tc.assertEqual('Reset Player: the player is where they came in, on the way back to the Shed', door, cell(p().state.player_pos));
        tc.assertEqual('and the path still ends with the step through the hatch', `Cellar ${path}`, `${gs.getLastRegionInPath()} ${pathNow()}`);
        if (!await leave(exitTo('Shed').exitName, 'Cellar', 'Shed')) return tc.getOverallResult();
        tc.assertEqual('back in the Shed, at the hatch', cell(exitTo('Cellar')), cell(p().state.player_pos));

        if (!await take('Red Key', 'Shed chest', 'Shed') || !await leave('hatch', 'Shed', 'Cellar')) return tc.getOverallResult();
        await leave(exitTo('Yard').exitName, 'Cellar', 'Yard');

        bot.stop?.();
        open('loopsPanel');
        await loopMode(true);
        const L = loops();
        autoRestart = L.autoRestartQueue;
        L.setAutoRestartQueue(false);
        gs.maxMana = gs.currentMana = 5000; // no walk here runs out
        L.clearQueue();
        const home = gs.getCurrentRegion();
        for (const [from, exit, to] of [['Menu', 'start', 'Yard'], ['Yard', 'path', 'Shed'], ['Shed', 'hatch', 'Cellar'], ['Cellar', 'Shed', 'Shed'], ['Shed', 'hatch', 'Cellar'], ['Cellar', 'Shed', 'Shed']]) {
            if (from !== 'Menu' || home === 'Menu') gs.updatePath(to, exit, from);
        }
        for (const v of L.queueBlocks().visits) L.setBlockMode(v.name, v.instance, v.name === 'Cellar' && v.instance === 2 ? 'manual' : 'bot');
        const asked = L.getActionQueue().length;
        const from = moves.length;
        await click('Start', '#loop-ui-toggle-pause');
        const speed = setInterval(() => p()?._visualizer?.setRate(QUICK), 100);
        const parked = await tc.pollForCondition(() => L.livePlayRegion() === 'Cellar' && p().currentRegionId === 'Cellar', 'the queue waits in the Cellar for the player', 20000, 25);
        tc.reportCondition('the queue waits in the Cellar for the player', !!parked);
        if (parked) {
            const queueNow = () => JSON.stringify([L.livePlayRegion(), L.currentActionIndex, L.getActionQueue().map((e) => !!e.completed), gs.getPath().length, moves.length]);
            const cameIn = cell(exitTo('Shed')), off = stepOff(), before = queueNow();
            tc.reportCondition(`Loop mode, before Reset Player: off the way in (${cell(p().state.player_pos)})`, cell(p().state.player_pos) !== cameIn);
            await click('Reset Player', '.maze-room-reset-player-btn');
            tc.assertEqual('Loop mode, Reset Player: the player is where they came in, and the queue is as it was', `${cameIn} ${before}`, `${cell(p().state.player_pos)} ${queueNow()}`);
            press(off);
            press({ [INPUT_N]: INPUT_S, [INPUT_S]: INPUT_N, [INPUT_E]: INPUT_W, [INPUT_W]: INPUT_E }[off]);
        }
        // by its rows: after a last block played by hand the queue is through without saying 'completed'
        const through = await tc.pollForCondition(() => L.currentActionIndex >= asked && gs.getCurrentRegion() === 'Shed', 'the queue ends', 20000, 25);
        tc.reportCondition('the queue ends', !!through);
        clearInterval(speed);
        tc.assertEqual('Loop mode: the queue goes into the Cellar and back to the Shed, twice', `Shed, entry ${asked} of ${asked}, by the Cellar: true`,
            `${gs.getCurrentRegion()}, entry ${L.currentActionIndex} of ${L.getActionQueue().length}, by the Cellar: ${moves.slice(from).join(' ').endsWith('Cellar Shed Cellar Shed')}`);
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        tc.eventBus.unsubscribe?.('gameState:regionChanged', onMove, 'tests');
        bot?.stop?.();
        if (autoRestart !== null) loops()?.setAutoRestartQueue(autoRestart);
        loops()?.clearQueue();
        p()?._visualizer?.stop(); // the next start sets the speed
        if (!playWasOpen && p()) { p().expandedSections.delete('play'); p().render(); }
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'topdown-way-back',
    name: 'Maze: a room entered two ways has a lock on each exit back, and a way back to where you came from',
    description: 'A small world made by the top-down pipeline. Bot, Explore, Reset Player and the Loops queue in a room entered without the key of its other '
        + 'entrance: the exit there is locked, the way back is open, and with the key the lock opens.',
    testFunction: wayBack,
    category: 'Maze crossing gate',
    enabled: false,
});
