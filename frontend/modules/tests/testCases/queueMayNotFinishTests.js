/**
 * In-app: the part "May not finish" of a block's saved queues (⚖ the maintainer 2026-12-26, eb0b63e9; 2026-12-27, 8ce0e1c5).
 *
 *   queue-may-not-finish-maze — a committed generated maze world in Loop mode. The first room plays its recording, the second waits for the
 *     player: what its list expects, and what its rows go on from, is what the pool really holds there. A queue that needs more
 *     stands below, "Use" takes it all the same, and in the plan it keeps its place and its line.
 *   queue-may-not-finish-jta — Journey to Ascension, with the perk that keeps half of the items. The list expects of an item what the
 *     game's bag really holds in the next loop.
 *
 * Real clicks in the Loops panel. Each loads its own world, and puts the queue, Loop mode and the saved queues back.
 */
import { registerTest } from '../testRegistry.js';
import { restoresSavedQueues } from '../savedQueueIsolation.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { getSavedQueues, saveQueue } from '../../loops/savedQueueStore.js';
import * as jta from '../../jtaSubstrateWrapper/test-helpers.js';
import { ROOM, WANTED } from './mazeLeaveEndsWalkTests.js';
import { inLoopWorld, WAY } from './mazeRecordLeftByPanelTests.js';

const shownNumber = (n) => Math.round(n * 10) / 10;

/** The list of one block's saved queues, by hand. */
function listOf(tc, room) {
    const block = () => document.querySelector(`.loop-region-block[data-region="${room}"]`);
    const buttons = (root) => [...(root?.querySelectorAll('button') ?? [])];
    const click = async (text, root = block) => {
        const el = await tc.pollForValue(() => buttons(root()).find((b) => b.textContent === text), `"${text}" is shown`, 5000, 25);
        tc.reportCondition(`"${text}" is shown`, !!el);
        el?.click();
        return !!el;
    };
    return {
        block, click,
        async open() {
            const compact = document.querySelector('#loop-ui-compact-view');
            if (compact?.textContent === 'Normal View') compact.click();
            tc.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'tests');
            await tc.pollForCondition(() => !!block(), 'the block is in the Loops panel', 5000, 25);
            if (!buttons(block()).some((b) => b.textContent === 'Change queue…')) block()?.querySelector('.loop-region-header')?.click();
            return click('Change queue…');
        },
        close: () => buttons(block()).find((b) => b.textContent === 'Close')?.click(),
        row: (id) => block()?.querySelector(`.saved-queue-row[data-queue-id="${id}"]`),
        /** The list from top to bottom: the queues by `names` (id → name), each with its reasons, and the heading. */
        says: (names) => [...(block()?.querySelectorAll('.saved-queue-row, .saved-queue-short') ?? [])].map((el) => (el.matches('.saved-queue-short') ? `[${el.textContent}]`
            : [names[el.dataset.queueId], el.querySelector('.saved-queue-tag') ? 'in the plan' : null, ...[...el.querySelectorAll('.saved-queue-reason')].map((r) => r.textContent)].filter(Boolean).join(': '))).join(' | '),
    };
}

/** Another queue like `entry`, with one action less and these numbers. */
function another(hash, entry, drop, annotations) {
    return saveQueue(hash, { ...entry, recordedAt: undefined, actions: entry.actions.slice(0, -drop), annotations,
        manaAtEntry: undefined, manaAtExit: undefined, manaMin: undefined }).entry.recordedAt;
}

const maze = (tc) => inLoopWorld(tc, 'queue-may-not-finish-maze', async ({ gs, p, loops, press, start }) => {
    const L = loops(), hash = L._rulesHash(), room = WANTED.to, list = listOf(tc, room);
    if (!await start('the recordings', ['record', 'record'], ROOM)) return;
    press(WAY[ROOM]);
    const second = await tc.pollForCondition(() => L.livePlayRegion() === room && p().currentRegionId === room, 'the second room waits for the player', 15000, 25);
    tc.reportCondition('the second room waits for the player', !!second);
    if (!second) return;
    press(WAY[room]);
    const real = getSavedQueues(hash, room, 'maze').at(-1);
    tc.reportCondition('both rooms have a recording that cost something', real?.annotations?.mana?.net < 0
        && getSavedQueues(hash, ROOM, 'maze').at(-1)?.annotations?.mana?.net < 0);
    if (!real) return;
    const much = 9000;
    const dear = another(hash, real, 1, { mana: { net: -much, min: -much }, items: {} });
    const names = { [real.recordedAt]: 'real', [dear]: 'dear' };

    L.setBlockInstant(ROOM, 1, true);
    try {
        if (!await start('the first room plays', ['playback', 'manual'], room)) return;
        const pool = gs.getLoopMana(), reason = `needs ${much} mana, ${shownNumber(pool)} expected`;
        tc.reportCondition('the first room cost something', pool < gs.maxMana);
        if (!await list.open()) return;
        const [cost, left] = ['cost', 'remaining'].map((c) => Math.abs(parseFloat(list.block().querySelector(`.loop-region-content .loop-action-${c}`)?.textContent)));
        tc.assertEqual('its rows go on from what the pool holds', shownNumber(pool), shownNumber(cost + left));
        const below = `real | [May not finish (1)] | dear: ${reason}`;
        await tc.pollForCondition(() => list.says(names) === below, 'the dear one stands below', 5000, 25);
        tc.assertEqual('the dear one stands below, with the reason', below, list.says(names));

        if (!await list.click('Use', () => list.row(dear))) return;
        tc.assertEqual('"Use" takes it all the same', `${dear}, playback`, `${L.savedQueuesOf(room, 1).played?.recordedAt}, ${L.getBlockMode(room, 1)}`);
        L.stopProcessing();
        if (!await list.open()) return;
        tc.assertEqual('in the plan it keeps its place and its line', `dear: in the plan: ${reason} | real`, list.says(names));
    } finally {
        list.close();
        L.setBlockInstant(ROOM, 1, false);
    }
});

async function ascension(tc) {
    const L = (await import('../../loops/loopStateSingleton.js')).default;
    const gs = getGameStateSingleton();
    const Z = jta.JTA_TEST_REGION, list = listOf(tc, Z);
    await tc.loadRulesFromFile(jta.JTA_TEST_PRESET_PATH);
    await tc.stateManager.pingWorker('after-rules-load', 3000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'jtaSubstrateWrapperPanel' });
    jta.moveToRegion(Z, jta.JTA_TEST_START_REGION);
    let win = await jta.waitForJtaActive(tc);
    if (win) win = await jta.resetJtaSaveAndReload(tc);
    tc.reportCondition('in the zone, with a fresh game', !!win);
    if (!win) return tc.getOverallResult();
    // Every change of the item's count goes into the log, and every new loop with what began it.
    let watch = null, seen = null;
    const loopBegins = ({ resetCount } = {}) => tc.log(`new loop ${resetCount}, begun by ${(new Error().stack ?? '').split('\n').slice(1)
        .map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:.*\/([^/]+)\)?$/, '$1')).filter((l) => !/eventBus/i.test(l)).slice(1, 6).join(' < ')}`);
    tc.eventBus.subscribe('gameState:loopReset', loopBegins, 'tests');
    try {
        const looped = await jta.eventually(tc, () => gs.isLoopModeActive === true, 'Loop mode is on', 5000, 50);
        tc.reportCondition('Loop mode is on', !!looped);
        if (!looped) return tc.getOverallResult();
        const food = win.getAllItems().find((i) => !i.isArtifact), held = () => win.getGamestate.items.get(food.type) ?? 0;
        const look = () => { const n = held(); if (n !== seen) tc.log(`${food.name}: ${seen} -> ${n}, in loop ${gs.getLoopResetCount()}`); seen = n; };
        look();
        watch = setInterval(look, 10);
        const newLoop = async () => {
            L.restartFromStart({ autoStart: false, newLoop: true });
            if (jta.readCurrentRegion() !== Z) jta.moveToRegion(Z, jta.readCurrentRegion());
            win = await jta.waitForJtaActive(tc);
        };
        // Loop mode begins with a new loop, and the game hears of it later: an item put in as a mark is gone once it has.
        win.grantItem(food.type, 1);
        await newLoop();
        const emptied = await jta.eventually(tc, () => held() === 0, 'the game has begun the new loop', 5000, 25);
        tc.reportCondition('the game has begun the new loop', !!emptied);
        if (!emptied) return tc.getOverallResult();
        win.grantPerk('Understanding of the Reset'); // half of each item is kept, rounded up
        win.grantItem(food.type, 5);

        // The plan: out of the zone. Two queues for it, of which one needs an item more than is kept.
        const exit = jta.readRegionExits(Z)[0], door = exit.exitName ?? exit.exit_id;
        L.clearQueue({ newLoop: false }); // a new loop would halve the items now
        gs.updatePath(exit.targetRegion, door, Z);
        L.setBlockMode(Z, 1, 'manual');
        const block = L.taggedBlocks().find((v) => v.name === Z);
        const needs = (n) => saveQueue(L._rulesHash(), { regionName: Z, substrate: 'jta', arrivalExitId: block.arrivalKey, ordinal: block.ordinal, leftBy: door, departureExitId: door,
            actions: [{ substrate: 'jta', actionType: 'useItem', actionId: food.type, loops: n }], annotations: { mana: { net: 0, min: 0 }, items: { [`jta/${food.name}`]: { net: -n, min: -n } } } }).entry.recordedAt;
        const names = { [needs(3)]: 'three', [needs(4)]: 'four' };
        if (!await list.open()) return tc.getOverallResult();
        const says = async (what, want) => {
            await jta.eventually(tc, () => list.says(names) === want, what, 5000, 50);
            tc.assertEqual(what, want, list.says(names));
        };
        await says('5 held: 3 are expected in the next loop', `three | [May not finish (1)] | four: needs 4 ${food.name}, 3 expected`);

        await newLoop();
        await jta.eventually(tc, () => held() === 3, 'the bag of the next loop', 5000, 50);
        tc.assertEqual('and that is what the game holds then', 3, held());
        await says('the loop after that one begins with 2', `[May not finish (2)] | four: needs 4 ${food.name}, 2 expected | three: needs 3 ${food.name}, 2 expected`);
    } finally {
        clearInterval(watch);
        tc.eventBus.unsubscribe('gameState:loopReset', loopBegins, 'tests');
        list.close();
        L.clearQueue();
        gs.setLoopModeActive(false);
        await jta.resetJtaSaveAndReload(tc); // the perk and the items are gone
    }
    return tc.getOverallResult();
}

for (const [id, name, testFunction, description] of [
    ['queue-may-not-finish-maze', 'Saved queue: "May not finish" goes by what the pool will hold', maze,
        'A recorded room is played; the next room expects what the pool then holds, and a queue that needs more stands below with the reason and can be used.'],
    ['queue-may-not-finish-jta', 'Saved queue: "May not finish" goes by the items the next loop begins with', ascension,
        'With the perk that keeps half of the items, the list expects what the game really holds in the next loop.'],
]) registerTest({ id, name, description, testFunction: restoresSavedQueues(testFunction), category: 'Saved queue numbers', enabled: false });
