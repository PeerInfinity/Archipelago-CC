/**
 * NEW-LOOP-RESETS-1 (⚖ the maintainer 2026-12-21, 0abe1df1 and 6dbfdb3c): at every new loop, however it is started, every
 * game starts its own run again, once. These rows press the real buttons over the real games.
 *
 * Each row loads its preset, so its state is its own: Loops' settings are put back and the queue is emptied at the end.
 */

import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { resolveQueueBlocks } from '../../loops/blockIdentity.js';
import { getPanelInstance as getMazePanel } from '../../mazeRoom/index.js';
import {
    JTA_TEST_PRESET_PATH, moveToRegion, waitForJtaActive, getJtaIframe,
} from '../../jtaSubstrateWrapper/test-helpers.js';
import {
    OMSI_TEST_PRESET_PATH, OMSI_TEST_REGION, waitForOmsiActive, omsiEval, omsiClearQueue, bridgeState, readManaLeft,
} from '../../omsiSubstrateWrapper/test-helpers.js';

const WAIT = 15000;
const gs = () => getGameStateSingleton();
const L = loopStateSingleton;
const startRegion = () => centralRegistry.getPublicFunction('loops', 'getLoopStartRegion')();
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** The buttons that start a new loop. Hard Reset asks first; the row says yes. */
const BUTTONS = [
    ['Clear Queue', '#loop-ui-clear-queue'],
    ['Restart', '#loop-ui-toggle-restart'],
    ['Hard Reset', '#loop-ui-hard-reset'],
];

async function press(tc, selector) {
    const button = await tc.pollForValue(() => document.querySelector(selector), selector, WAIT, 50);
    const realConfirm = window.confirm;
    window.confirm = () => true;
    try { button?.click(); } finally { window.confirm = realConfirm; }
}

/** Load a preset with its games' panels and Loops open; `run` gets a counter of both reset events and of panels coming forward. */
async function withLoops(tc, { preset, panels }, run) {
    await tc.loadRulesFromFile(preset);
    await tc.stateManager.pingWorker('after-rules-load', 5000);
    for (const panelId of [...panels, 'loopsPanel']) tc.eventBus.publish('ui:activatePanel', { panelId });
    const saved = { autoRestart: L.autoRestartQueue, instant: L.instantMode };
    L.setAutoRestartQueue(false);
    const seen = { games: 0, loops: 0, fronts: [] };
    const onGames = () => { seen.games += 1; };
    const onLoops = () => { seen.loops += 1; };
    const onFront = (d) => { seen.fronts.push(d?.panelId); };
    tc.eventBus.subscribe('gameState:loopReset', onGames, 'tests');
    tc.eventBus.subscribe('loopState:loopReset', onLoops, 'tests');
    tc.eventBus.subscribe('ui:activatePanel', onFront, 'tests');
    const count = () => { Object.assign(seen, { games: 0, loops: 0, fronts: [] }); return seen; };
    try {
        await tc.pollForCondition(() => gs().isLoopModeActive === true && !!startRegion(), 'loop mode on, with a start region', WAIT, 50);
        await run({ seen, count });
    } finally {
        tc.eventBus.unsubscribe('gameState:loopReset', onGames, 'tests');
        tc.eventBus.unsubscribe('loopState:loopReset', onLoops, 'tests');
        tc.eventBus.unsubscribe('ui:activatePanel', onFront, 'tests');
        L.stopProcessing();
        L.setAutoRestartQueue(saved.autoRestart);
        L.instantMode = saved.instant;
        gs().clearPath();
        // Left the way the app leaves it: the flag alone would keep Loop mode's discovery settings on for the next row's world.
        tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
        await centralRegistry.getPublicFunction('discovery', 'syncDiscoveryOverrides')({ loopActive: false });
        tc.assertEqual('cleanup: Loop mode is off', false, gs().isLoopModeActive);
    }
    return tc.getOverallResult();
}

/**
 * Every button, with the player at the start and somewhere else. `game` reads one game: `enter(region)` puts the player in
 * a region of it and waits until it runs, `dirty()` marks its run, `runs()` counts the runs it has started, and `fresh()`
 * says that nothing of the marked run is left.
 */
async function everyButton(tc, game, { seen, count }) {
    const start = startRegion();
    for (const [name, selector] of BUTTONS) {
        for (const from of [game.region, start]) {
            await game.enter();
            game.dirty();
            tc.assertEqual(`${name} in ${from}: the run is marked`, false, game.fresh());
            const runs = game.runs();
            if (from !== game.region) {
                moveToRegion(from, game.region);
                await tc.pollForCondition(() => gs().currentRegion === from, `the player in ${from}`, WAIT, 20);
            }
            await pause(300); // what the arrival itself brings to the front
            count();
            await press(tc, selector);
            tc.assertEqual(`${name} in ${from}: every game told once, then Loops once`, '1/1', `${seen.games}/${seen.loops}`);
            tc.assertEqual(`${name} in ${from}: the player is at the start at once`, start, gs().currentRegion);
            if (from === start) {
                await pause(300);
                tc.assertEqual(`${name} at the start brings no panel to the front`, '[]', JSON.stringify(seen.fronts));
            }
            await game.enter();
            tc.assertEqual(`${name} in ${from}: the game started its run again, once`, runs + 1, game.runs());
            tc.assertEqual(`${name} in ${from}: nothing of the old run is left`, true, game.fresh());
        }
    }
    // An empty queue plays nothing: the new loop's mana stays full.
    await press(tc, '#loop-ui-clear-queue');
    await pause(3000);
    tc.assertEqual('3 s after Clear Queue the mana is still full', gs().getMaxMana(), gs().getCurrentMana());
}

async function jtaEveryButton(tc) {
    return withLoops(tc, { preset: JTA_TEST_PRESET_PATH, panels: ['jtaSubstrateWrapperPanel'] }, async (t) => {
        const state = () => getJtaIframe().contentWindow.getFullState();
        const region = gs().currentRegion === 'The Village Watch' ? 'The Village' : 'The Village Watch';
        await everyButton(tc, {
            region,
            async enter() {
                if (gs().currentRegion !== region) moveToRegion(region, gs().currentRegion);
                await tc.pollForCondition(() => gs().currentRegion === region, `the player in ${region}`, WAIT, 20);
                await waitForJtaActive(tc);
                // The host's mana reaches the game a message later than the region does.
                await tc.pollForCondition(() => Math.abs(state().currentEnergy - gs().getCurrentMana()) < 0.5, 'the game\'s energy is the pool', WAIT, 20);
            },
            dirty() {
                tc.log(`before the mark: energy ${state().currentEnergy}, pool ${gs().getCurrentMana()} of ${gs().getMaxMana()}`);
                // Half the pool's maximum, not "20 less": the pool may stand above its maximum.
                getJtaIframe().contentWindow.setEnergy(gs().getMaxMana() / 2);
            },
            runs: () => state().energyResetCount,
            fresh: () => state().currentEnergy > gs().getMaxMana() - 10,
        }, t);
    });
}

async function omsiEveryButton(tc) {
    return withLoops(tc, { preset: OMSI_TEST_PRESET_PATH, panels: ['omsiSubstrateWrapperPanel', 'mazeRoomPanel'] }, async (t) => {
        const game = {
            region: OMSI_TEST_REGION,
            async enter() {
                if (gs().currentRegion !== OMSI_TEST_REGION) moveToRegion(OMSI_TEST_REGION, gs().currentRegion);
                await tc.pollForCondition(() => gs().currentRegion === OMSI_TEST_REGION, `the player in ${OMSI_TEST_REGION}`, WAIT, 20);
                await waitForOmsiActive(tc);
                omsiClearQueue();
            },
            dirty: () => omsiEval('resources.gold = 7'),
            runs: () => bridgeState().lastAppliedResetCount,
            fresh: () => omsiEval('resources.gold') === 0,
        };
        await everyButton(tc, game, t);
        tc.assertEqual('the game\'s mana is the full pool again', true, Math.abs(readManaLeft() - gs().getCurrentMana()) < 0.5);

        // The end of an auto-restarting queue, which walks the maze at the start while omsi is out of sight.
        await game.enter();
        game.dirty();
        const runs = game.runs();
        const start = startRegion();
        await press(tc, '#loop-ui-clear-queue');
        await game.enter();
        game.dirty();
        moveToRegion(start, OMSI_TEST_REGION);
        await tc.pollForCondition(() => gs().currentRegion === start, `the player in ${start}`, WAIT, 20);
        const exit = [...(getMazePanel()?.world?.exits?.values() ?? [])].find((e) => e.targetRegion && e.targetRegion !== start);
        const exitName = exit?.exitName ?? exit?.name;
        tc.reportCondition(`an exit out of ${start} (${exitName})`, !!exitName);
        gs().updatePath(exit.targetRegion, exitName, start);
        for (const v of resolveQueueBlocks(L.getActionQueue()).visits) if (v.name === start) L.setBlockMode(start, v.instance, 'bot');
        t.count();
        const once = () => { L.setAutoRestartQueue(false); };
        L.setAutoRestartQueue(true);
        tc.eventBus.subscribe('loopState:loopReset', once, 'tests');
        L.startProcessing();
        const ended = await tc.pollForCondition(() => t.seen.loops > 0 && L.getProcessingState() !== 'running' && gs().currentRegion !== start,
            'the queue ran, a new loop started, and it ran again', WAIT * 2, 20);
        tc.eventBus.unsubscribe('loopState:loopReset', once, 'tests');
        tc.assertEqual(`Auto-restart at the queue's end (${ended}): every game told once, then Loops once`, '1/1', `${t.seen.games}/${t.seen.loops}`);
        await game.enter();
        tc.assertEqual('Auto-restart: the game started its run again, once', runs + 2, game.runs());
        tc.assertEqual('Auto-restart: nothing of the old run is left', true, game.fresh());
    });
}

/** The maze: a collected mana tile is there again after every button and after the mana ran out on a step. */
async function mazeEveryWayIn(tc) {
    return withLoops(tc, { preset: OMSI_TEST_PRESET_PATH, panels: ['mazeRoomPanel'] }, async (t) => {
        const start = startRegion();
        const room = () => getMazePanel();
        const ready = await tc.pollForCondition(() => gs().currentRegion === start && room()?.world?.width > 0, `the maze room of ${start}`, WAIT, 50);
        tc.reportCondition(`the maze room of ${start} is loaded`, !!ready);
        if (!ready) return;
        const at = (p) => room().state?.player_pos?.x === p.x && room().state?.player_pos?.y === p.y;
        const home = { ...room().world.entrance };
        /** A free floor cell beside the entrance: one step away. */
        const cell = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dy]) => ({ x: home.x + dx, y: home.y + dy })).find(({ x, y }) => {
            const w = room().world;
            return x >= 0 && y >= 0 && x < w.width && y < w.height && w.tiles[y * w.width + x] === 0 && !w.items?.has(`${x},${y}`)
                && !w.obstacles?.has(`${x},${y}`) && ![...w.exits.values()].some((e) => e.x === x && e.y === y);
        });
        tc.reportCondition(`a free cell beside the entrance (${JSON.stringify(cell)})`, !!cell);
        if (!cell) return;
        const key = `${cell.x},${cell.y}`;
        const tileThere = () => { room().world.manaTiles.set(key, 5); };
        const taken = () => room()._visualizer._collectedConsumables.size;
        const step = async (to) => {
            const c = room().getPlaybackController();
            c.walkTo({ kind: 'tile', x: to.x, y: to.y });
            c.instant?.();
            return tc.pollForCondition(() => at(to), `the player on ${to.x},${to.y}`, WAIT, 20);
        };
        const ways = [...BUTTONS.map(([name, selector]) => [name, () => press(tc, selector)]),
            ['the mana running out on a step by hand in a Manual block', async () => {
                const exit = [...room().world.exits.values()].find((e) => e.targetRegion && e.targetRegion !== start);
                gs().updatePath(exit.targetRegion, exit.exitName ?? exit.name, start);
                for (const v of resolveQueueBlocks(L.getActionQueue()).visits) if (v.name === start) L.setBlockMode(start, v.instance, 'manual');
                L.startProcessing();
                const parked = await tc.pollForCondition(() => L.livePlayRegion() === start, `the queue waiting for the player in ${start}`, WAIT, 20);
                tc.assertEqual('a step by hand is paid for: the Manual block waits', true, !!parked);
                gs().deductMana(gs().getCurrentMana() - 0.001);
                const back = `${Math.sign(home.x - cell.x)},${Math.sign(home.y - cell.y)}`;
                const key = { '1,0': 'ArrowRight', '-1,0': 'ArrowLeft', '0,1': 'ArrowDown', '0,-1': 'ArrowUp' }[back];
                room().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
                await tc.pollForCondition(() => t.seen.loops > 0, 'the new loop', 5000, 20);
            }]];
        for (const [name, go] of ways) {
            tileThere();
            await step(cell);
            tc.assertEqual(`${name}: the mana tile was collected`, 1, taken());
            t.count();
            await go();
            tc.assertEqual(`${name}: every game told once, then Loops once`, '1/1', `${t.seen.games}/${t.seen.loops}`);
            tc.assertEqual(`${name}: the tile is there again`, 0, taken());
            tc.assertEqual(`${name}: the player is on the entrance of ${start}`, `${start} true`, `${gs().currentRegion} ${at(home)}`);
            tc.assertEqual(`${name}: the mana is full`, gs().getMaxMana(), gs().getCurrentMana());
        }
    });
}

for (const [id, name, category, testFunction, description] of [
    ['jta-new-loop-every-button', 'JtA: every button that starts a new loop starts its run again', 'JtA substrate', jtaEveryButton,
        'Clear Queue, Restart and Hard Reset, pressed in a JtA zone and at the start region: one gameState:loopReset, one loopState:loopReset, '
        + 'one more energy reset in the game, and at the start no panel comes to the front.'],
    ['omsi-new-loop-every-button', 'Omsi: every button that starts a new loop starts its run again', 'Omsi substrate', omsiEveryButton,
        'The same for Idle Loops, also while its panel is out of sight, plus an auto-restarting queue that ends.'],
    ['maze-new-loop-every-way-in', 'Maze: a collected mana tile is there again after every new loop', 'Maze consumable tiles', mazeEveryWayIn,
        'Clear Queue, Restart, Hard Reset and the mana running out on a step, each at the start region: the tile is back, the player is on the entrance, the mana is full.'],
]) registerTest({ id, name, description, testFunction, category, enabled: false }); // off by default: the test-substrates mode runs them
