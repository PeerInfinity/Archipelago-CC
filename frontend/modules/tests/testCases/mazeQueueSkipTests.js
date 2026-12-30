/**
 * In-app: the Loops queue goes on at the next entry that fits (⚖ the maintainer 2026-12-25, 4773b4b5, ae1ba0d8), whichever way
 * the player came into its room (⚖ the maintainer 2026-12-28). A committed
 * generated maze world in Loop mode; every way out is walked by real key presses.
 *
 *   maze-queue-skip-by-hand — rooms played by hand. An exit no later entry fits: the player plays on by hand, also in the next
 *     room, until one is entered that an entry fits, the room that was left too. The Loops panel says so, and greys what is passed over.
 *   maze-queue-skip-while-walking — Bot blocks. During the first walk the maze itself sends an exit that leads to a later entry:
 *     its block walks on. No player can do that: in Loop mode no panel takes them out (⚖ the maintainer 2026-12-27, 688475b1).
 *   maze-queue-skip-after-edit — ✕ on a move in the middle while the first room is played: only that move goes, and it counts when
 *     the room ends.
 *   maze-queue-way-back-taken-out — ✕ on the move back to the first room: the room before it stays the player's.
 *   maze-queue-repaired — after ✕ on two moves an exit is clicked in the second room's block: that block is left by it, and the queue
 *     plays through.
 *   maze-queue-planned-exit-names — another world, whose document names an exit `region_1_1__exit_1` where the maze reports `exit_1`:
 *     the planned exits count as planned, and the room on Record is saved and found again.
 *
 *   maze-queue-bot-wrong-exit — a Bot block whose walk ends in a room no entry fits: no further walk until the player is back.
 *   maze-queue-detour — a move put in between two entries of the first room, then the way back.
 *   maze-queue-recording-other-entrance — a room on Playback whose recording starts from another entrance: the queue waits.
 *   maze-queue-trim-visit — "Trim Path" in the Regions panel cuts at its own visit, though an earlier one does not fit.
 *
 * `inLoopWorld` loads the world and puts everything back.
 */
import { registerTest } from '../testRegistry.js';
import { inLoopWorld, keysOut } from './mazeRecordLeftByPanelTests.js';
import { mazeSendsExit, ROOM } from './mazeLeaveEndsWalkTests.js';
import { clearForRegion, saveQueue } from '../../loops/savedQueueStore.js';

export const [EAST, SOUTH, WEST, FAR] = ['region_3_2', 'region_2_3', 'region_1_2', 'region_3_3'];
/** Each way of the world used here: [from, to, exit]. */
export const WAY = {
    toEast: [ROOM, EAST, 'exit_0'], toSouth: [ROOM, SOUTH, 'exit_2'], toWest: [ROOM, WEST, 'exit_3'], toFar: [EAST, FAR, 'exit'],
    fromFar: [FAR, EAST, 'region_3_2'], fromEast: [EAST, ROOM, 'region_2_2'], fromSouth: [SOUTH, ROOM, 'region_2_2'], fromWest: [WEST, ROOM, 'region_2_2'],
};
const NO_ENTRY = 'No later queue entry fits here.';

/** The rooms used here without items and doors: only steps. */
const stepsOnly = (rules) => {
    for (const room of [ROOM, EAST, SOUTH, WEST, FAR]) Object.assign(rules.preset_sidecars['1'][room].playable_payload, { items: [], obstacles: [] });
};

/** Registers a row of `category`; its `play(tc, tools)` has the world loaded, the queue's table shown and the ways out as `tools`. */
export const rowsOf = (category) => (id, name, description, play) => registerTest({
    id, name, description, category, enabled: false,
    testFunction: (tc) => inLoopWorld(tc, id, async (rig) => {
        const { gs, p, loops, press, said } = rig;
        const L = loops();
        const at = (region, what) => tc.pollForCondition(() => gs.getCurrentRegion() === region && p()?.currentRegionId === region, what, 8000, 20);
        const ui = document.querySelector('#loop-ui-compact-view');
        const shown = (el) => (el && el.style.display !== 'none' ? el.textContent : '');
        /** Out of the room by its exit, by real key presses. */
        const leave = async (way) => {
            tc.assertEqual(`the player is in ${way[0]}`, way[0], p().currentRegionId);
            const keys = keysOut(p(), way[2]);
            press(keys);
            tc.reportCondition(`the keys ${keys} through ${way[2]} take the player to ${way[1]}`, !!await at(way[1], `the player is in ${way[1]}`));
        };
        const tools = {
            ...rig, L, ui, at, leave,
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
    }, { prepare: stepsOnly }),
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
        await rowsAre("doesn't fit, doesn't fit, doesn't fit, doesn't fit");
        await leave(WAY.fromSouth);
        await waits(ROOM);
        tc.assertEqual('back in the first room the queue goes on at the entry it stood at', '0, false', `${L.currentActionIndex}, ${L.isOffQueue()}`);
        tc.assertEqual('and the line is gone', false, banner().startsWith(NO_ENTRY));
        await rowsAre('expected, expected, expected, expected');
        await leave(WAY.toWest);
        await waits(WEST);
        tc.assertEqual('told once it goes on', `The queue skipped to ${WEST}: you left by another exit.`, told());
        tc.assertEqual('the queue is at its fourth entry', 3, L.currentActionIndex);
        await rowsAre('skipped, skipped, skipped, expected');
    });

row('maze-queue-skip-while-walking', 'Loops: the maze sends another exit during a Bot block\'s walk: the queue skips to the entry that fits',
    'A generated maze world in Loop mode, every room a Bot block. While the queue walks the first room, the maze itself sends an exit (no panel can in Loop mode): the queue goes on in the room behind it and plays to its end.',
    async (tc, { gs, p, L, queue, begin, at, rowsAre, told }) => {
        queue([WAY.toEast, WAY.fromEast, WAY.toWest, WAY.fromWest], 'bot');
        await begin();
        const walks = await tc.pollForCondition(() => !!L._delegatedAction && p()._visualizer.isWalking(), 'the queue walks', 8000, 5);
        p()._visualizer.setRate(1);
        tc.reportCondition('the queue walks the first room', !!walks && gs.getCurrentRegion() === ROOM);
        mazeSendsExit(p(), WAY.toWest[2]);
        tc.reportCondition(`the player is in ${WEST}`, !!await at(WEST, `the player is in ${WEST}`));
        p()._visualizer.setRate(20);
        tc.assertEqual('told', `The queue skipped to ${WEST}: the bot left by another exit.`, told());
        await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the queue ends', 15000, 25);
        tc.assertEqual('the queue went on from there to its end', `completed, ${ROOM}`, `${L.getProcessingState()}, ${gs.getCurrentRegion()}`);
        await rowsAre('skipped, skipped, skipped, completed');
    });

const movesOf = (gs) => gs.getPath().map((e) => `${e.sourceRegion}>${e.destinationRegion}`);
/** What `find(block)` finds in the first block of `region` in the Loops panel, opened if need be. */
export async function inBlock(tc, region, find) {
    const block = () => document.querySelector(`.loop-region-block[data-region="${region}"][data-region-instance="1"]`);
    await tc.pollForCondition(() => !!block(), `${region} has its block`, 4000, 50);
    if (block() && !find(block())) block().querySelector('.loop-region-header')?.click();
    const found = await tc.pollForValue(() => block() && find(block()), `the block of ${region} shows it`, 4000, 50);
    tc.reportCondition(`the block of ${region} shows what is clicked`, !!found);
    return found;
}
export const byExit = ([, , exit]) => (block) => [...block.querySelectorAll('li.compact-item')].find((el) => el.textContent.includes(`${exit} →`));

const LONG = [WAY.toEast, WAY.toFar, WAY.fromFar, WAY.fromEast, WAY.toWest, WAY.fromWest];

row('maze-queue-skip-after-edit', 'Loops: ✕ on a move in the middle takes out that move, and the queue skips what no longer fits',
    'A generated maze world in Loop mode, rooms played by hand. ✕ on the second move while the first room is played: only the way back from the room it led to is grey, and the queue passes over it.',
    async (tc, { L, queue, begin, leave, waits, rowsAre, remove }) => {
        queue(LONG, 'manual');
        await begin();
        await waits(ROOM);
        await remove(2);
        await rowsAre("expected, doesn't fit, expected, expected, expected");
        tc.assertEqual('the room is still the player\'s', ROOM, L.livePlayRegion());
        await leave(WAY.toEast);
        await waits(EAST);
        await rowsAre('completed, skipped, expected, expected, expected');
        await leave(WAY.fromEast);
        await waits(ROOM);
        await rowsAre('completed, skipped, completed, expected, expected');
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
    'A generated maze world in Loop mode, every room a Bot block. ✕ on the second move and on the way out of the second room, then an exit is clicked in the second room\'s block in the Loops panel: the block is left by it from then on, and the queue plays through.',
    async (tc, { gs, p, L, ui, queue, begin, rowsAre, remove }) => {
        queue(LONG, 'bot');
        await remove(2);
        await rowsAre("pending, doesn't fit, pending, pending, pending");
        await remove(3);
        await rowsAre("pending, doesn't fit, doesn't fit, doesn't fit");
        ui.click(); // to the blocks
        (await inBlock(tc, EAST, byExit(WAY.fromEast)))?.click();
        ui.click(); // and back
        tc.assertEqual('the way out is the second entry', `${EAST}>${ROOM}`, movesOf(gs)[1]);
        await rowsAre("pending, pending, doesn't fit, pending, pending");
        await begin();
        await tc.pollForCondition(() => !!p()._visualizer?.isWalking(), 'the queue walks', 8000, 5);
        p()._visualizer.setRate(20);
        await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the queue ends', 15000, 25);
        tc.assertEqual('the queue ended as usual', `completed, ${ROOM}`, `${L.getProcessingState()}, ${gs.getCurrentRegion()}`);
        await rowsAre('completed, completed, skipped, completed, completed');
    });

row('maze-queue-bot-wrong-exit', 'Loops: a Bot that leaves by a wrong exit can\'t go round by itself',
    'A generated maze world in Loop mode, the first room a Bot block. During its walk the maze sends an exit that no entry fits: the queue waits for the player there, no further walk begins and no mana goes. Back by key presses, the Bot walks once more and gets there.',
    async (tc, { gs, p, L, queue, begin, at, leave, waits, rowsAre }) => {
        queue([WAY.toEast], 'bot');
        L.setBlockMode(EAST, 1, 'manual');
        await begin();
        const walks = await tc.pollForCondition(() => !!L._delegatedAction && p()._visualizer.isWalking(), 'the queue walks', 8000, 5);
        p()._visualizer.setRate(1);
        tc.reportCondition('the queue walks the first room', !!walks && gs.getCurrentRegion() === ROOM);
        mazeSendsExit(p(), WAY.toSouth[2]);
        await waits(SOUTH);
        p()._visualizer.setRate(20);
        const now = () => `${gs.getCurrentRegion()}, ${gs.getCurrentMana()} mana, off the queue ${L.isOffQueue()}, a walk ${p()._visualizer.isRunning()}`;
        const before = now();
        await rowsAre("doesn't fit");
        await new Promise((resolve) => { setTimeout(resolve, 1500); }); // at this speed several walks would be through
        tc.assertEqual('nothing more happens until the player goes on', before, now());
        tc.assertEqual('no walk is left', false, p()._visualizer.isRunning());
        await leave(WAY.fromSouth);
        tc.reportCondition('back in the first room the Bot walks again and gets there', !!await at(EAST, `the player is in ${EAST}`));
        await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the queue ends', 8000, 25);
        await rowsAre('completed');
    });

row('maze-queue-detour', 'Loops: a detour put in between two checks of a room; with the way back the rest fits again',
    'A generated maze world in Loop mode, rooms played by hand. A move is put in between two entries of the first room: what stands behind it is grey, and not part of the way that the panels draw. The way back is put in: all of it fits, and the queue plays through.',
    async (tc, { gs, L, queue, begin, leave, waits, rowsAre }) => {
        const drawn = () => gs.getDrawnPath().path.filter((e) => e.type === 'regionMove').map((e) => e.destinationRegion).join(', ');
        queue([], 'manual');
        for (const name of ['first', 'second']) gs.addLocationCheck(name, ROOM);
        gs.updatePath(WEST, WAY.toWest[2], ROOM);
        await rowsAre('expected, expected, expected');
        const put = (index, [from, to, exit], visit) => gs.insertMoveAt(index, { sourceRegion: from, sourceInstance: visit }, { destinationRegion: to, exitUsed: exit });
        put(1, WAY.toSouth, 1);
        await rowsAre("expected, expected, doesn't fit, doesn't fit");
        tc.assertEqual('only the detour is drawn', SOUTH, drawn());
        put(2, WAY.fromSouth, 1);
        await rowsAre('expected, expected, expected, expected, expected');
        tc.assertEqual('all of the way is drawn', [SOUTH, ROOM, WEST].join(', '), drawn());
        tc.assertEqual('what stands behind the detour is a visit of its own', `${ROOM}#1, ${SOUTH}#1, ${ROOM}#2, ${WEST}#1`, L.queueBlocks().visits.map((v) => v.key).join(', '));
        await begin();
        await waits(ROOM);
        await leave(WAY.toSouth);
        await waits(SOUTH);
        await leave(WAY.fromSouth);
        await waits(ROOM);
        tc.assertEqual('the queue is at the second check', '3, false', `${L.currentActionIndex}, ${L.isOffQueue()}`);
        await leave(WAY.toWest);
        await tc.pollForCondition(() => gs.getCurrentRegion() === WEST, 'the player is in the last room', 4000, 20);
        await rowsAre('completed, completed, completed, completed, completed');
    });

row('maze-queue-recording-other-entrance', 'Loops: a recording from another entrance is not played; the queue waits for the player',
    'A generated maze world in Loop mode. The second room is on Playback, and its only recording starts from another entrance: its block says so beforehand, the queue waits there, and goes on when the player leaves.',
    async (tc, { L, ui, queue, begin, leave, waits, rowsAre, banner }) => {
        const hash = L._rulesHash();
        clearForRegion(hash, SOUTH, 'maze');
        try {
            queue([WAY.toSouth, WAY.fromSouth, WAY.toWest], 'manual');
            saveQueue(hash, { regionName: SOUTH, substrate: 'maze', actions: [{ actionType: 'move', actionId: 'N', substrate: 'maze' }],
                arrivalExitId: 'another door', departureExitId: WAY.fromSouth[2], leftBy: WAY.fromSouth[2], ordinal: 0 });
            L.setBlockMode(SOUTH, 1, 'playback');
            ui.click(); // to the blocks
            const line = () => document.querySelector(`.loop-region-block[data-region="${SOUTH}"] .block-no-recording-here`)?.textContent ?? '';
            await tc.pollForCondition(() => line() !== '', 'the block of the second room has a warning', 4000, 50);
            tc.assertEqual('the block says that the queue will wait', '⚠ No recording starts from this entrance. The queue will wait here for you to play the room.', line());
            ui.click(); // and back
            await begin();
            await waits(ROOM);
            await leave(WAY.toSouth);
            await waits(SOUTH);
            tc.assertEqual('the line says why the queue waits', `No recording starts from the entrance you came in by. Play ${SOUTH} yourself; the queue goes on when you leave.`, banner());
            await leave(WAY.fromSouth);
            await waits(ROOM);
            tc.assertEqual('the queue has gone on', '2, false', `${L.currentActionIndex}, ${L.isOffQueue()}`);
            await rowsAre('completed, completed, expected');
        } finally { clearForRegion(hash, SOUTH, 'maze'); }
    });

row('maze-queue-trim-visit', 'Regions panel: "Trim Path" cuts at its own visit, also when entries before it do not fit',
    'A generated maze world in Loop mode. The first way to a room does not fit any more, a later one does: the Regions panel draws the first in grey, and "Trim Path" of the later one cuts the queue behind that one.',
    async (tc, { gs, queue, remove, rowsAre }) => {
        await window.panelManager.ensurePanel('regionsPanel');
        queue([WAY.toEast, WAY.toFar, WAY.fromFar, WAY.fromEast, WAY.toWest, WAY.fromWest, WAY.toEast, WAY.fromEast], 'manual');
        await remove(1); // the way to the east: what the queue does there does not fit
        await rowsAre("doesn't fit, doesn't fit, doesn't fit, expected, expected, expected, expected");
        const block = () => [...document.querySelectorAll(`.region-block[data-region="${EAST}"]:not(.state-unfit)`)];
        const grey = () => document.querySelectorAll(`.region-block[data-region="${EAST}"].state-unfit`).length;
        await tc.pollForCondition(() => block().length === 1 && grey() > 0, 'the Regions panel draws the room in grey, and once on the way', 4000, 50);
        tc.assertEqual('the Regions panel draws the room in grey, and once on the way', 'true 1', `${grey() > 0} ${block().length}`);
        const button = () => block()[0]?.querySelector('.trim-path-btn');
        if (!button()) block()[0]?.querySelector('.region-header')?.click();
        (await tc.pollForValue(button, 'the block has "Trim Path"', 4000, 50))?.click();
        await tc.pollForCondition(() => gs.getPath().length === 6, 'the queue is cut', 4000, 50);
        tc.assertEqual('cut behind the later way there, the third in the plan', `6, ${EAST}, 3`, `${gs.getPath().length}, ${gs.getPath().at(-1).destinationRegion}, ${gs.getPath().at(-1).instanceNumber}`);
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
