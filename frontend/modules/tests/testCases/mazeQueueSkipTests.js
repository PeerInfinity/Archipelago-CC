/**
 * In-app: the Loops queue goes on at the next entry that fits (⚖ the maintainer 2026-12-25, 4773b4b5, ae1ba0d8). A committed
 * generated maze world in Loop mode; every way out is a real click on an exit's line in the Regions panel, or on its
 * card in the Exits panel (the Regions panel lists only the regions the queue visits).
 *
 *   maze-queue-skip-by-hand — rooms played by hand. An exit no later entry fits: the player plays on by hand, also in the next
 *     room, until one is entered that a later entry fits. The Loops panel says so, and greys what is passed over.
 *   maze-queue-skip-while-walking — Bot blocks. An exit clicked during the first walk leads to a later entry: its block walks on.
 *   maze-queue-skip-after-edit — ✕ on a move in the middle while the first room is played: only that move goes, and it counts when
 *     the room ends.
 *   maze-queue-way-back-taken-out — ✕ on the move back to the first room: the room before it stays the player's.
 *   maze-queue-repaired — after the same ✕ an exit is clicked in the second room's block: the queue ends there, and plays through.
 *   maze-queue-planned-exit-names — another world, whose document names an exit `region_1_1__exit_1` where the maze reports `exit_1`:
 *     the planned exits count as planned, and the room on Record is saved and found again.
 *
 * `inLoopWorld` loads the world and puts everything back.
 */
import { registerTest } from '../testRegistry.js';
import { inLoopWorld } from './mazeRecordLeftByPanelTests.js';
import { ROOM } from './mazeLeaveEndsWalkTests.js';
import { clearForRegion } from '../../loops/savedQueueStore.js';

export const [EAST, SOUTH, WEST, FAR] = ['region_3_2', 'region_2_3', 'region_1_2', 'region_3_3'];
/** Each way of the world used here: [from, to, exit]. */
export const WAY = {
    toEast: [ROOM, EAST, 'exit_0'], toSouth: [ROOM, SOUTH, 'exit_2'], toWest: [ROOM, WEST, 'exit_3'], toFar: [EAST, FAR, 'exit'],
    fromFar: [FAR, EAST, 'region_3_2'], fromEast: [EAST, ROOM, 'region_2_2'], fromSouth: [SOUTH, ROOM, 'region_2_2'], fromWest: [WEST, ROOM, 'region_2_2'],
};
const NO_ENTRY = 'No later queue entry fits here.';

/** Registers a row of `category`; its `play(tc, tools)` has the world loaded, the queue's table shown and the clicks as `tools`. */
export const rowsOf = (category) => (id, name, description, play) => registerTest({
    id, name, description, category, enabled: false,
    testFunction: (tc) => inLoopWorld(tc, id, async (rig) => {
        const { gs, p, loops, open, said } = rig;
        const L = loops();
        const at = (region, what) => tc.pollForCondition(() => gs.getCurrentRegion() === region && p()?.currentRegionId === region, what, 8000, 20);
        const ui = document.querySelector('#loop-ui-compact-view');
        const shown = (el) => (el && el.style.display !== 'none' ? el.textContent : '');
        const card = (from, exit) => [...document.querySelectorAll('.exit-card[data-exit]')].find((el) => {
            const e = JSON.parse(decodeURIComponent(el.dataset.exit));
            return e.name === exit && (e.region || e.parentRegion) === from;
        });
        /** The way clicked on its line in the Regions panel, or on its card in the Exits panel. */
        const click = async (way, inExits = false) => {
            const [from, , exit] = way;
            open(inExits ? 'exitsPanel' : 'regionsPanel');
            if (!inExits) tc.eventBus.publish('ui:navigateToRegion', { regionName: from }, 'commonUI'); // a registered publisher of it
            const line = await tc.pollForValue(() => (inExits ? card(from, exit) : [...document.querySelectorAll('.regions-panel-container .region-block')].filter((b) => b.dataset.region === from)
                .flatMap((b) => [...b.querySelectorAll('.exit-wrapper')]).find((el) => el.textContent.includes(`${exit} `))), `${exit} of ${from} is shown`, 10000, 50);
            tc.reportCondition(`${exit} of ${from} is shown`, !!line);
            line?.click();
        };
        const leave = async (way, inExits) => {
            await click(way, inExits);
            tc.reportCondition(`the click on ${way[2]} takes the player to ${way[1]}`, !!await at(way[1], `the player is in ${way[1]}`));
        };
        const tools = {
            ...rig, L, ui, click, leave,
            queue: (ways, mode) => {
                L.clearQueue();
                for (const [from, to, exit] of ways) gs.updatePath(to, exit, from);
                for (const region of [ROOM, EAST, SOUTH, WEST, FAR]) for (const n of [1, 2, 3]) L.setBlockMode(region, n, mode);
            },
            begin: async () => {
                tc.reportCondition('the player is at the start', !!await at(ROOM, 'the player is at the start'));
                L.startProcessing();
            },
            waits: async (region) => tc.reportCondition(`the player plays ${region}`, !!await tc.pollForCondition(() => L.livePlayRegion() === region, `the player plays ${region}`, 8000, 20)),
            /** Each queue row's status word. The row the queue is at reads active or expected, by the frame it was drawn in: here expected. */
            rows: () => [...document.querySelectorAll('.loop-compact-table .loop-action-entry .loop-action-status')].map((el) => el.textContent.replace('active', 'expected')).join(', '),
            rowsAre: async (want) => {
                await tc.pollForCondition(() => tools.rows() === want, `the rows read: ${want}`, 4000, 50);
                tc.assertEqual('the rows of the Loops panel', want, tools.rows());
            },
            banner: () => shown(document.querySelector('#loop-state-banner')),
            told: said,
            /** ✕ on the queue's row `n`, 1 for the first. */
            remove: async (n) => {
                const button = await tc.pollForValue(() => document.querySelectorAll('.loop-compact-table .loop-action-entry .loop-action-cancel')[n - 1], `row ${n} has its ✕`, 4000, 50);
                button?.click();
            },
        };
        const compact = () => ui.textContent === 'Normal View';
        const was = compact();
        if (!was) ui.click();
        try { await play(tc, tools); } finally { if (compact() !== was) ui.click(); }
    }),
});

const row = rowsOf('Loops queue skips');

row('maze-queue-skip-by-hand', 'Loops: another exit by hand skips to the entry that fits',
    'A generated maze world in Loop mode, rooms played by hand. An exit that no later entry fits: the player plays on by hand until they reach a room that a later entry fits.',
    async (tc, { L, queue, begin, leave, waits, rowsAre, banner, told }) => {
        queue([WAY.toEast, WAY.fromEast, WAY.toWest, WAY.fromWest], 'manual');
        await begin();
        await waits(ROOM);
        await rowsAre('expected, expected, expected, expected');
        await leave(WAY.toSouth);
        await waits(SOUTH);
        tc.assertEqual('the line says that nothing fits, and what to do', `${NO_ENTRY} Play ${SOUTH} by hand; the queue continues when you reach a room that fits a later entry. Restart begins a new loop.`, banner());
        await rowsAre("skipped, doesn't fit, doesn't fit, doesn't fit");
        await leave(WAY.fromSouth, true);
        await waits(ROOM);
        tc.assertEqual('back in the first room, by a door no entry comes in by: still by hand', true, banner().startsWith(NO_ENTRY));
        await leave(WAY.toWest);
        await waits(WEST);
        tc.assertEqual('told once it goes on', `The queue skipped to ${WEST}: you left by another exit.`, told());
        tc.assertEqual('the queue is at its fourth entry', 3, L.currentActionIndex);
        await rowsAre('skipped, skipped, skipped, expected');
    });

row('maze-queue-skip-while-walking', 'Loops: another exit during a Bot block\'s walk skips to the entry that fits',
    'A generated maze world in Loop mode, every room a Bot block. An exit is clicked while the queue walks the first room: the queue goes on in the room behind it and plays to its end.',
    async (tc, { gs, p, L, queue, begin, leave, rowsAre, told }) => {
        queue([WAY.toEast, WAY.fromEast, WAY.toWest, WAY.fromWest], 'bot');
        await begin();
        const walks = await tc.pollForCondition(() => !!L._delegatedAction && p()._visualizer.isWalking(), 'the queue walks', 8000, 5);
        p()._visualizer.setRate(1);
        tc.reportCondition('the queue walks the first room', !!walks && gs.getCurrentRegion() === ROOM);
        await leave(WAY.toWest);
        p()._visualizer.setRate(20);
        tc.assertEqual('told', `The queue skipped to ${WEST}: the bot left by another exit.`, told());
        await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the queue ends', 15000, 25);
        tc.assertEqual('the queue went on from there to its end', `completed, ${ROOM}`, `${L.getProcessingState()}, ${gs.getCurrentRegion()}`);
        await rowsAre('skipped, skipped, skipped, completed');
    });

const LONG = [WAY.toEast, WAY.toFar, WAY.fromFar, WAY.fromEast, WAY.toWest, WAY.fromWest];

row('maze-queue-skip-after-edit', 'Loops: ✕ on a move in the middle takes out that move, and the queue skips what no longer fits',
    'A generated maze world in Loop mode, rooms played by hand. ✕ on the second move while the first room is played: the rest stays, grey. The room ends, and the queue goes on where an entry fits.',
    async (tc, { L, queue, begin, leave, waits, rowsAre, remove, banner }) => {
        queue(LONG, 'manual');
        await begin();
        await waits(ROOM);
        await remove(2);
        await rowsAre("expected, doesn't fit, doesn't fit, doesn't fit, doesn't fit");
        tc.assertEqual('the room is still the player\'s', ROOM, L.livePlayRegion());
        await leave(WAY.toEast);
        await waits(EAST);
        tc.assertEqual('nothing fits behind the move that was taken out', true, banner().startsWith(NO_ENTRY));
        await leave(WAY.fromEast);
        await waits(ROOM);
        await rowsAre('completed, skipped, skipped, expected, expected');
    });

row('maze-queue-way-back-taken-out', 'Loops: ✕ on the move back to the first room leaves the player in the room before it',
    'A generated maze world in Loop mode, rooms played by hand. ✕ on the way back to the first room: what followed it is grey, the player plays the second room, and back in the first the queue goes on.',
    async (tc, { L, queue, begin, leave, waits, rowsAre, remove, banner }) => {
        queue([WAY.toSouth, WAY.fromSouth, WAY.toWest], 'manual');
        await remove(2);
        await rowsAre("expected, doesn't fit");
        await begin();
        await waits(ROOM);
        await leave(WAY.toSouth);
        await waits(SOUTH);
        tc.assertEqual('nothing fits in the second room, and it is the one to play', `${NO_ENTRY} Play ${SOUTH} by hand; the queue continues when you reach a room that fits a later entry. Restart begins a new loop.`, banner());
        await rowsAre("completed, doesn't fit");
        await leave(WAY.fromSouth);
        await waits(ROOM);
        tc.assertEqual('the queue is at its second entry', 1, L.currentActionIndex);
        await rowsAre('completed, expected');
    });

row('maze-queue-repaired', 'Loops: after ✕ on a move the queue is built on from where it still fits',
    'A generated maze world in Loop mode, every room a Bot block. ✕ on the second move, then an exit is clicked in the second room\'s block in the Loops panel: the queue plays through to it and ends as usual.',
    async (tc, { gs, p, L, ui, queue, begin, rowsAre, remove }) => {
        queue(LONG, 'bot');
        await remove(2);
        await rowsAre("pending, doesn't fit, doesn't fit, doesn't fit, doesn't fit");
        ui.click(); // to the blocks
        const block = () => document.querySelector(`.loop-region-block[data-region="${EAST}"][data-region-instance="1"]`);
        const exit = () => [...(block()?.querySelectorAll('li.compact-item') ?? [])].find((el) => el.textContent.includes(`${WAY.fromEast[2]} →`));
        await tc.pollForCondition(() => !!block(), 'the second room has its block', 4000, 50);
        if (!exit()) block()?.querySelector('.loop-region-header')?.click();
        const line = await tc.pollForValue(exit, 'the block lists its exits', 4000, 50);
        tc.reportCondition('the block of the second room lists its exits', !!line);
        line?.click();
        ui.click(); // and back
        await rowsAre("pending, doesn't fit, doesn't fit, doesn't fit, doesn't fit, pending");
        await begin();
        await tc.pollForCondition(() => !!p()._visualizer?.isWalking(), 'the queue walks', 8000, 5);
        p()._visualizer.setRate(20);
        await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the queue ends', 15000, 25);
        tc.assertEqual('the queue ended as usual', `completed, ${ROOM}`, `${L.getProcessingState()}, ${gs.getCurrentRegion()}`);
        await rowsAre('completed, skipped, skipped, skipped, skipped, completed');
    });

/** The multiworld sample's first maze world, with a way to pay for steps. Its rooms: 1_1 (the start) → 1_0 → 2_0. */
async function namesWorld() {
    const rules = await (await fetch('./presets/multiworld/AP_05594871498841892311/AP_05594871498841892311_P1_rules.json')).json();
    for (const room of Object.values(rules.preset_sidecars['1'])) if (room.playable_payload) room.playable_payload.manaEnabled = true;
    const regions = Object.fromEntries(Object.keys(rules.regions['1']).map((name) => [name, { moveCost: 1, xpEffect: 'cost' }]));
    rules.loop_costs = { 1: { version: '1.0', generatedFrom: 'maze-queue-planned-exit-names', regions, locations: {}, defaultRegionCost: 1, defaultLocationCost: 1 } };
    return rules;
}

registerTest({
    id: 'maze-queue-planned-exit-names', category: 'Loops queue skips', enabled: false,
    name: 'Loops: the planned exit is the planned one, whichever of its two names is used',
    description: 'The multiworld sample\'s maze in Loop mode. The queue holds the exits as the document names them; the player walks through them by key presses. The queue goes on both times, and the second room\'s recording is saved and found.',
    testFunction: (tc) => inLoopWorld(tc, 'maze-queue-planned-exit-names', async ({ gs, p, loops, press, saved }) => {
        const L = loops();
        const [FIRST, SECOND, THIRD] = ['region_1_1', 'region_1_0', 'region_2_0'];
        const hash = L._rulesHash();
        const exitTo = (from, to) => tc.stateManager.getStaticData().regions.get(from).exits.find((e) => e.connected_region === to).name;
        const waits = async (region) => tc.reportCondition(`the player plays ${region}`, !!await tc.pollForCondition(
            () => L.livePlayRegion() === region && p()?.currentRegionId === region && gs.getCurrentRegion() === region, `the player plays ${region}`, 8000, 20));
        clearForRegion(hash, SECOND, 'maze');
        const left = [];
        const off = tc.eventBus.subscribe('loopState:queueLeftPlan', (d) => left.push(d.actualRegion), 'tests');
        try {
            L.clearQueue();
            for (const [from, to] of [[FIRST, SECOND], [SECOND, THIRD], [THIRD, SECOND]]) gs.updatePath(to, exitTo(from, to), from);
            tc.assertEqual('the queue holds the document\'s name of the exit', `${FIRST}__exit_1`, L.getActionQueue()[0]?.exitUsed);
            for (const region of [FIRST, SECOND, THIRD]) for (const n of [1, 2]) L.setBlockMode(region, n, region === SECOND && n === 1 ? 'record' : 'manual');
            L.startProcessing();
            await waits(FIRST);
            press('RRUUU');
            await waits(SECOND);
            tc.assertEqual('through the planned exit: the queue is at its second entry', '1, false', `${L.currentActionIndex}, ${L.isOffQueue()}`);
            press('LULUUURRR');
            await waits(THIRD);
            tc.assertEqual('and at its third', '2, false', `${L.currentActionIndex}, ${L.isOffQueue()}`);
            tc.assertEqual('never told that the queue was left', '', left.join());
            tc.assertEqual('the second room is saved, and its block finds it', 'saved, playback, true',
                `${saved(SECOND) === 'nothing' ? 'nothing' : 'saved'}, ${L.getBlockMode(SECOND, 1)}, ${L.hasBoundRecording(SECOND, 1)}`);
        } finally {
            off?.();
            clearForRegion(hash, SECOND, 'maze');
        }
    }, { world: namesWorld }),
});
