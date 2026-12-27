/**
 * In-app: the Seedling playthrough maze costs mana in Loop mode, and only there (⚖ the maintainer 2026-12-23,
 * bf71e608-f61e-48cc-999f-2f3be28f16e5; 2026-12-24, 18a1da41-b4b0-42c9-b8b6-de9c7dd7ee71).
 *
 *   seedling-maze-steps-cost-in-loop-mode — the committed preset, which stores no prices. Loop mode off: key presses are free. Loop
 *     mode on: two Bot blocks walk through the first two levels, and key presses in the third, a Manual block: each step costs
 *     the level's price shared over the room's `longestShortestPath`. Loop mode off again: free again. Before the queue starts, the
 *     Loops list shows for the two walks what they then pay, and "–" for an Explore at the end (⚖ the maintainer 2026-12-26, "Price
 *     every walk by its steps"; 2026-12-27, 0b3baa54, ea6068ff).
 *
 * The row loads its own world, sets the view, the discovery mode, the queue and the mana itself, and puts back what it changed.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { INPUT_N, INPUT_S, INPUT_E, INPUT_W, getExitAt, step } from '../../mazeRoom/mazeRoomEngine.js';
import { moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';
import { buildContext } from '../../tutorials/tutorialContext.js';

const PRESET_PATH = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
/** The queue: out of the level the game starts in, one step from its exit, then NEXT, HAND, LAST. Every exit is open without an item. */
const [NEXT, HAND, LAST] = ['level_2', 'level_3__r0c4', 'level_4'];
const KEYS = { [INPUT_N]: 'ArrowUp', [INPUT_S]: 'ArrowDown', [INPUT_E]: 'ArrowRight', [INPUT_W]: 'ArrowLeft' };
const round = (n) => Math.round(n * 1000) / 1000;

async function stepsCostInLoopMode(tc) {
    const gs = getGameStateSingleton();
    const ctx = buildContext({ eventBus: tc.eventBus });
    const p = () => getPanelInstance();
    const loops = () => centralRegistry.getPublicFunction('loops', 'getLoopState')?.();
    const costs = () => centralRegistry.getPublicFunction('loops', 'getCostDataManager')?.();
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        // Measured in the whole fast batch (ES modules, 2026-12-24): on 8.4 s, of which Generate Costs 3.4 s; off 4.5 s.
        const ok = await tc.pollForCondition(() => gs.isLoopModeActive === on && (!p() || p()._isLoopModeActive === on), `Loop mode ${on ? 'on' : 'off'}`, 30000, 25);
        tc.reportCondition(`Loop mode ${on ? 'on' : 'off'}`, !!ok);
        return !!ok;
    };
    const inRoom = async (room, ms = 15000) => {
        const there = await tc.pollForCondition(() => p()?.currentRegionId === room && gs.getCurrentRegion() === room && !!p().state && p().externalInventory !== null,
            `the player is in ${room}`, ms, 25);
        tc.reportCondition(`the player is in ${room}`, !!there);
        return !!there;
    };
    const exitTo = (from, to) => tc.stateManager.getStaticData().regions.get(from)?.exits?.find((e) => (e.connected_region ?? e.connectedRegion) === to)?.name;

    /** Every payment since the last look: how much, in which room, and what a step should cost there. */
    let pays = [];
    const perStep = () => costs().getRegionCost(gs.getCurrentRegion()) / p().world.longestShortestPath;
    const deduct = gs.deductMana;
    gs.deductMana = function (amount, ...rest) {
        pays.push({ amount, room: p().currentRegionId, want: perStep() });
        return deduct.call(this, amount, ...rest);
    };
    const taken = () => { const all = pays; pays = []; return all; };

    /** `count` real key presses, each onto a free cell that is no exit; how many of them moved the player. */
    const press = (count) => {
        let moved = 0;
        for (let i = 0; i < count; i++) {
            const { world, state, externalInventory, rootElement } = p();
            const input = Object.keys(KEYS).find((k) => {
                const c = step(world, state, k, externalInventory)?.player_pos;
                return c && (c.x !== state.player_pos.x || c.y !== state.player_pos.y) && !getExitAt(world, c.x, c.y);
            });
            const { x, y } = state.player_pos;
            rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: KEYS[input], bubbles: true }));
            if (p().state.player_pos.x !== x || p().state.player_pos.y !== y) moved += 1;
        }
        return moved;
    };

    try {
        await ctx.setSetting(MAZE_VIEW_SETTING, 'js');
        if (!await loopMode(false)) return tc.getOverallResult();
        // Loops ends its rules cycle late (it fetches the file again for `loop_costs`): until then the prices an earlier row left
        // still read as loaded, and its auto-exit turns Loop mode off after it. Its last step, `resetForNewRules`, says so.
        let settled = false;
        const onReset = (d) => { if (d?.paused === true) settled = true; };
        tc.eventBus.subscribe('loopState:loopReset', onReset, 'tests');
        try {
            await tc.loadRulesFromFile(PRESET_PATH);
            const done = await tc.pollForCondition(() => settled && costs()?.isLoaded?.() === false, 'Loops is through with the new rules', 15000, 25);
            tc.reportCondition('Loops is through with the new rules, and no prices are left', !!done);
            if (!done) return tc.getOverallResult();
        } finally {
            tc.eventBus.unsubscribe('loopState:loopReset', onReset, 'tests');
        }
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });

        moveToRegion(NEXT, gs.getCurrentRegion());
        if (!await inRoom(NEXT)) return tc.getOverallResult();
        tc.assertEqual('Loop mode off: the keys move the player, for free', '3 steps, 0 payments', `${press(3)} steps, ${taken().length} payments`);

        if (!await loopMode(true)) return tc.getOverallResult();
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        for (const [region, data] of tc.stateManager.getStaticData().regions) {
            discoveryStateSingleton.discoverRegion(region);
            for (const exit of data.exits ?? []) discoveryStateSingleton.discoverExit(region, exit.name);
        }
        const L = loops();
        L.clearQueue();
        const home = centralRegistry.getPublicFunction('procgenPlayer', 'getResolvedStartRegion')?.();
        if (!await inRoom(home)) return tc.getOverallResult();
        gs.updatePath(NEXT, exitTo(home, NEXT), home);
        gs.updatePath(HAND, exitTo(NEXT, HAND), NEXT);
        gs.updatePath(LAST, exitTo(HAND, LAST), HAND);
        gs.addCustomAction('explore');
        for (const [room, mode] of [[home, 'bot'], [NEXT, 'bot'], [HAND, 'manual']]) L.setBlockMode(L.blockNameOf(room), 1, mode);
        gs.regionXP.clear();
        gs.maxMana = gs.currentMana = 5000; // no walk here runs out
        taken();
        tc.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' });
        const row = (i, part) => document.querySelector(`[data-action-index="${i}"] .loop-action-${part}`)?.textContent.trim() ?? null;
        for (const block of document.querySelectorAll('.loop-region-block')) if (!block.querySelector('.loop-action-cost')) block.querySelector('.loop-region-header')?.click();
        const at = (room) => L.getActionQueue().findIndex((a) => a.sourceRegion === room && a.type === 'regionMove');
        const last = L.getActionQueue().length - 1;
        // The list is drawn again a turn after the last walk is planned: until then a row has the level's plain price.
        const drawn = () => { const priceOf = L.walkPrices(); return [home, NEXT].every((room) => { const price = priceOf(L.getActionQueue()[at(room)]); return price && row(at(room), 'cost') === `-${price.cost.toFixed(1)}`; }); };
        const priced = await tc.pollForCondition(drawn, 'the Loops list shows the prices of the walks', 15000, 25);
        tc.reportCondition('the Loops list shows the prices of the walks', !!priced);
        const shown = Object.fromEntries([home, NEXT].map((room) => [room, row(at(room), 'cost')]));
        tc.log(`shown before the start: ${JSON.stringify(shown)}`);
        tc.assertEqual('nothing was paid for the prices', 0, taken().length);
        tc.assertEqual('the Explore at the end shows no cost', '–', row(last, 'cost'));
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        L.startProcessing();
        if (!await inRoom(HAND, 40000)) return tc.getOverallResult();
        const walk = taken();
        // leaving the level the game starts in is free: its price is 0
        const wrong = (list) => list.filter(({ room, amount, want }) => (room !== home && !(amount > 0)) || Math.abs(amount - want) > 0.001)
            .map(({ room, amount, want }) => `${room}: ${round(amount)} for ${round(want)}`).join(', ');
        tc.log(`the walk paid ${walk.map(({ room, amount }) => `${room} ${round(amount)}`).join(', ')}`);
        tc.assertEqual('the Bot blocks walked through both levels and paid there', `${home}, ${NEXT}`, [...new Set(walk.map((x) => x.room))].join(', '));
        tc.reportCondition(`more than one step in ${NEXT}`, walk.filter((x) => x.room === NEXT).length > 1);
        tc.assertEqual('each step: the level\'s price, shared over the steps of the room\'s longest way', '', wrong(walk));
        const cost = (room) => walk.filter((x) => x.room === room).reduce((sum, x) => sum + x.amount, 0);
        for (const room of [home, NEXT]) tc.assertEqual(`${room}: paid what the Loops list showed before`, shown[room], `-${cost(room).toFixed(1)}`);
        const waits = await tc.pollForCondition(() => L.livePlayRegion() === HAND, 'the Manual block waits for the player', 10000, 25);
        tc.reportCondition('the Manual block waits for the player', !!waits);

        const steps = press(3);
        const byHand = taken();
        tc.assertEqual('Loop mode on: each step by a key is paid', '3 steps, 3 payments', `${steps} steps, ${byHand.length} payments`);
        tc.assertEqual('at the price of this room', '', wrong(byHand));

        L.clearQueue();
        if (!await loopMode(false)) return tc.getOverallResult();
        moveToRegion(NEXT, gs.getCurrentRegion());
        if (!await inRoom(NEXT)) return tc.getOverallResult();
        taken();
        tc.assertEqual('Loop mode off again: free again', '3 steps, 0 payments', `${press(3)} steps, ${taken().length} payments`);
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        delete gs.deductMana; // the class's own is back
        loops()?.clearQueue();
        p()?._visualizer?.stop();
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'seedling-maze-steps-cost-in-loop-mode',
    name: 'Seedling maze: steps cost mana in Loop mode, and only there',
    description: 'The committed Seedling playthrough maze. Key presses are free with Loop mode off. With it on, two Bot blocks walk '
        + 'through the first two levels and key presses in the third are paid, each step the level\'s price shared over the steps of the room\'s longest way. '
        + 'With Loop mode off again they are free again.',
    testFunction: stepsCostInLoopMode,
    category: 'Maze crossing gate',
    enabled: false,
});
