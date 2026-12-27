/**
 * In-app: the numbers of a saved queue are those of its newest visit, counted in order (⚖ the maintainer 2026-12-26, eb0b63e9).
 *
 *   queue-numbers-maze — a committed generated maze world in Loop mode. A room is recorded by real key presses. The numbers
 *     are taken away again, as in a recording from before they were kept; the queue plays it, and they are there: what the pool lost.
 *   queue-numbers-omsi — Idle Loops. A recording with a wrong number is played: pots for mana, locks for gold. Then its block is
 *     opened: the game's pictures have loaded, the switched-off step is pale, and a click on a picture writes its name under the row,
 *     a second one takes it away.
 *   queue-numbers-jta — Journey to Ascension. A recording that eats something and then does the zone's required tasks is played: one item
 *     less, which it needed, and the energy it won and spent.
 *
 * Each compares with its own reading of the pool or, for Idle Loops, of the game's budget (the pool pays the last amount only
 * after the move, and on Instant that is the whole visit), and of the game's bag, and with the words in the Loops panel. Each loads its
 * own world, and puts the queue, Loop mode, the speed and the saved queues back.
 */
import { registerTest } from '../testRegistry.js';
import { restoresSavedQueues } from '../savedQueueIsolation.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { getSavedQueues, saveQueue } from '../../loops/savedQueueStore.js';
import * as omsi from '../../omsiSubstrateWrapper/test-helpers.js';
import * as jta from '../../jtaSubstrateWrapper/test-helpers.js';
import { ROOM, WANTED } from './mazeLeaveEndsWalkTests.js';
import { inLoopWorld, WAY } from './mazeRecordLeftByPanelTests.js';

const loops = async () => (await import('../../loops/loopStateSingleton.js')).default;
const round = (n) => Math.round(n * 1000) / 1000;
const entryOf = (L, room, substrate) => getSavedQueues(L._rulesHash(), room, substrate).at(-1) ?? null;
/** The same queue as an earlier version of the app kept it, with `annotations` or none. */
const asBefore = (L, entry, annotations = null) => saveQueue(L._rulesHash(), {
    ...entry, annotations, manaAtEntry: undefined, manaAtExit: undefined, manaMin: undefined });
const shown = (room) => document.querySelector(`.loop-region-block[data-region="${room}"] .saved-queue-changes`)?.textContent ?? '';

/** The pool where a replay of `substrate` begins and where the player leaves `room`; the replay waits for `begins`, if there is one. */
function watchVisit(tc, substrate, room, begins = null) {
    const gs = getGameStateSingleton();
    const controller = substrateRegistry.get(substrate).getPlaybackController();
    const own = controller.replayActions;
    const seen = { from: null, to: null };
    const play = (args) => { seen.from = gs.getLoopMana(); return own.apply(controller, args); };
    controller.replayActions = (...args) => (begins ? Promise.resolve(begins()).then(() => play(args)) : play(args));
    const onMove = (d) => { if (seen.from !== null && seen.to === null && d?.oldRegion === room) seen.to = gs.getLoopMana(); };
    tc.eventBus.subscribe('gameState:regionChanged', onMove, 'tests');
    seen.off = () => { controller.replayActions = own; tc.eventBus.unsubscribe('gameState:regionChanged', onMove, 'tests'); };
    return seen;
}

async function showsNumbers(tc, room, words) {
    tc.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'tests');
    const there = await tc.pollForCondition(() => words.every((w) => shown(room).includes(w)), `the block says ${words.join(', ')}`, 5000, 50);
    tc.reportCondition(`the block says ${words.join(', ')} (it says: ${shown(room)})`, !!there);
}

const maze = (tc) => inLoopWorld(tc, 'queue-numbers-maze', async ({ gs, loops: loopState, press, start }) => {
    const L = loopState();
    if (!await start('the recording', ['record', 'manual'], ROOM)) return;
    const before = gs.getLoopMana();
    press(WAY[ROOM]);
    const recorded = entryOf(L, ROOM, 'maze');
    tc.assertEqual('recorded: what the pool lost', round(gs.getLoopMana() - before), round(recorded?.annotations?.mana?.net ?? NaN));
    asBefore(L, recorded);
    tc.assertEqual('an older recording has none', null, entryOf(L, ROOM, 'maze').annotations);
    await showsNumbers(tc, ROOM, ['not measured']);
    const visit = watchVisit(tc, 'maze', ROOM);
    try {
        L.setBlockInstant(ROOM, 1, true);
        L.restartFromStart({ autoStart: true, newLoop: true });
        const through = await tc.pollForCondition(() => visit.to !== null && gs.getCurrentRegion() === WANTED.to, 'played to its end', 15000, 25);
        tc.reportCondition('played to its end', !!through);
        if (!through) return;
        const { mana } = entryOf(L, ROOM, 'maze').annotations ?? {};
        const lost = round(visit.to - visit.from);
        tc.assertEqual('played: the numbers of this visit', JSON.stringify([lost, lost]), JSON.stringify([round(mana?.net), round(mana?.min)]));
        tc.reportCondition('it cost something', lost < 0);
    } finally {
        visit.off();
        L.setBlockInstant(ROOM, 1, false);
    }
    await tc.pollForCondition(() => !shown(ROOM).includes('not measured'), 'the block has numbers', 5000, 50);
    tc.assertEqual('the block has numbers', false, shown(ROOM).includes('not measured'));
});

/** The recording of `room` in its opened block: pictures, and a click on one. Clicks only; the block is folded again. */
async function showsPictures(tc, room) {
    const block = () => document.querySelector(`.loop-region-block[data-region="${room}"]`);
    const boxes = () => [...(block()?.querySelectorAll('.saved-queue-actions .loop-queue-action') ?? [])];
    const pictures = () => boxes().map((b) => b.querySelector('img')).filter(Boolean);
    const folded = !boxes().length;
    if (folded) block()?.querySelector('.loop-region-header')?.click();
    try {
        await tc.pollForCondition(() => pictures().length === 3 && pictures().every((i) => i.complete && i.naturalWidth > 0), 'the pictures have loaded', 5000, 50);
        tc.assertEqual('a picture for each step, all loaded, and the exit', 'Smash Pots ×4, Pick Locks ×3, Wander ×2 (switched off) | 3 loaded | leaves this room',
            `${boxes().slice(0, 3).map((b) => b.title).join(', ')} | ${pictures().filter((i) => i.naturalWidth > 0).length} loaded | ${boxes().slice(3).map((b) => b.title).join(', ')}`);
        tc.assertEqual('only the switched-off step is pale', 'false, false, true', pictures().map((i) => Number(getComputedStyle(i.parentElement).opacity) < 1).join(', '));
        for (const [what, at, name] of [['a click writes the name', 1, 'Pick Locks ×3'], ['one on another picture writes that one', 0, 'Smash Pots ×4'], ['a second one takes it away', 0, '']]) {
            pictures()[at]?.click();
            tc.assertEqual(`${what}; the block stays open`, `${name} | 4`,
                `${[...(block()?.querySelectorAll('.saved-queue-told') ?? [])].map((el) => el.textContent).join(' + ')} | ${boxes().length}`);
        }
    } finally {
        if (folded && boxes().length) block()?.querySelector('.loop-region-header')?.click();
    }
}

async function idleLoops(tc) {
    const L = await loops();
    const gs = getGameStateSingleton();
    const R0 = omsi.OMSI_REGION_SPLIT_R0;
    const R1 = omsi.OMSI_REGION_SPLIT_R1;
    const EXIT = omsi.OMSI_REGION_SPLIT_R0_TO_R1;
    const hop = (instant) => [{ from: R0, to: R1, exit: EXIT, instant }];
    await tc.loadRulesFromFile(omsi.OMSI_REGION_SPLIT_PRESET_PATH);
    await tc.stateManager.pingWorker('after-rules-load', 3000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'omsiSubstrateWrapperPanel' });
    const booted = await omsi.waitForOmsiBridge(tc);
    tc.reportCondition('omsi bridge booted', !!booted);
    if (!booted) return tc.getOverallResult();
    omsi.resetOmsiEngineProgress(['Wander']);
    omsi.moveToRegion(R0);
    const win = await omsi.waitForOmsiActive(tc);
    tc.reportCondition('in the room', !!win);
    if (!win) return tc.getOverallResult();
    const noReset = gs.noManaDepletionReset;
    const speed = L.gameSpeed;
    let visit = null;
    let park = null;
    try {
        gs.noManaDepletionReset = true;
        // Recorded without playing: the plan is the recording.
        park = await omsi.parkManualBlocks(tc, hop(false), 'record');
        tc.assertEqual('the room is on Record', true, !!park);
        if (!park) return tc.getOverallResult();
        omsi.omsiClearQueue();
        omsi.omsiAppendAction('Smash Pots', 4);
        omsi.omsiAppendAction('Pick Locks', 3);
        omsi.omsiAppendAction('Wander', 2, true);
        const door = omsi.bridgeState().syntheticExits.find((e) => e.targetRegion === R1)?.name;
        omsi.omsiEval(`towns[0].expWander = 5500; adjustAll(); getActionPrototype(${JSON.stringify(door)}).finish()`);
        const kept = await omsi.eventually(tc, () => entryOf(L, R0, 'omsi'), 'the recording is kept');
        tc.reportCondition('the recording is kept', !!kept);
        if (!kept) return tc.getOverallResult();
        asBefore(L, entryOf(L, R0, 'omsi'), { items: { 'omsi/herbs': { net: 9, min: -9 } }, xp: { net: 0 } });

        omsi.moveToRegion(R0, R1);
        if (!await omsi.waitForOmsiActive(tc)) return tc.getOverallResult();
        // The row's own count of the gold, one sum for each filling of the bag.
        omsi.omsiEval(`window.__gold = { sums: [], now: 0, add: addResource, wipe: resetResources };
            addResource = (k, n) => { if (k === 'gold') __gold.now += n; return __gold.add(k, n); };
            resetResources = () => { __gold.sums.push(__gold.now); __gold.now = 0; return __gold.wipe(); }; 1`);
        // And of the mana: the game's budget before its first step (a step takes its tick before it acts) and at the exit.
        omsi.omsiEval(`window.__budget = { from: null, to: null, step: actions.tick };
            actions.tick = function (...a) {
                __budget.from ??= timeNeeded - timer + 1;
                const spent = __budget.step.apply(this, a);
                if (this.current.some((e) => e.name === ${JSON.stringify(door)} && e.loopsLeft === 0)) __budget.to ??= timeNeeded - timer;
                return spent;
            }; 1`);
        visit = watchVisit(tc, 'omsi', R0, () => omsi.omsiEval('__budget.from = __budget.to = null; __gold.sums = []; __gold.now = 0; Object.assign(towns[0], { expWander: 5500, totalPots: 5000, checkedPots: 5000, '
            + 'goodPots: 500, goodTempPots: 500, totalLocks: 5000, checkedLocks: 5000, goodLocks: 400, goodTempLocks: 400 }); adjustAll(); 1'));
        gs.gainMana(5000);
        park = await omsi.parkManualBlocks(tc, hop(true), 'playback') ?? park;
        const through = await omsi.eventually(tc, () => visit.to !== null, 'played to its end', 20000, 50);
        tc.reportCondition('played to its end', !!through);
        if (!through) return tc.getOverallResult();
        const { mana, items } = entryOf(L, R0, 'omsi').annotations ?? {};
        const gold = JSON.parse(omsi.omsiEval('JSON.stringify([...__gold.sums, __gold.now])')).reduce((a, b) => Math.max(a, b), 0);
        const budget = JSON.parse(omsi.omsiEval('JSON.stringify({ from: __budget.from, to: __budget.to })'));
        tc.reportCondition(`the game's budget was read at both ends (${budget.from}, ${budget.to})`, budget.from !== null && budget.to !== null);
        tc.assertEqual('the mana of this visit', round(budget.to - budget.from), round(mana?.net ?? NaN));
        tc.assertEqual('counted, not paid early: the pool is as it was when the player leaves', round(visit.from), round(visit.to));
        tc.reportCondition(`it went below where it began before the first pot (${mana?.min})`, mana?.min < 0 && mana.min <= mana.net);
        tc.assertEqual('the items of this visit, and the wrong number is gone', JSON.stringify({ 'omsi/gold': { net: gold, min: 0 } }), JSON.stringify(items));
        tc.reportCondition('there was gold', gold > 0);
        await showsNumbers(tc, R0, [`gold +${gold}`]);
        await showsPictures(tc, R0);
    } finally {
        visit?.off();
        omsi.omsiEval('if (window.__budget) { actions.tick = __budget.step; delete window.__budget; } if (window.__gold) { addResource = __gold.add; resetResources = __gold.wipe; delete window.__gold; } 1');
        gs.noManaDepletionReset = noReset;
        if (park) for (const [room, instance] of park.instances) L.setBlockInstant(room, instance, false);
        L.clearQueue();
        omsi.unparkManualBlocks(park);
        L.setGameSpeed(speed);
        omsi.omsiClearQueue();
        omsi.resetOmsiEngineProgress(['Wander']);
    }
    return tc.getOverallResult();
}

async function ascension(tc) {
    const L = await loops();
    const gs = getGameStateSingleton();
    const Z = jta.JTA_TEST_REGION;
    await tc.loadRulesFromFile(jta.JTA_TEST_PRESET_PATH);
    await tc.stateManager.pingWorker('after-rules-load', 3000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'jtaSubstrateWrapperPanel' });
    jta.moveToRegion(Z, jta.JTA_TEST_START_REGION);
    let win = await jta.waitForJtaActive(tc);
    if (win) win = await jta.resetJtaSaveAndReload(tc); // a fresh game; its bag is another one than at the start of the page
    tc.reportCondition('in the zone, with a fresh game', !!win);
    if (!win) return tc.getOverallResult();
    const noReset = gs.noManaDepletionReset;
    const speed = L.gameSpeed;
    // The bus drops what a publisher sends that isn't registered for it.
    for (const event of ['jta:visitRecording', 'jta:playbackControl']) window.eventBus.registerPublisher(event, 'tests');
    let visit = null;
    try {
        const looped = await jta.eventually(tc, () => gs.isLoopModeActive === true, 'Loop mode is on', 5000, 50);
        tc.reportCondition('Loop mode is on', !!looped);
        if (!looped) return tc.getOverallResult();
        gs.noManaDepletionReset = true;
        const exit = jta.readRegionExits(Z)[0];
        const door = exit.exitName ?? exit.exit_id;
        // Something to eat that gives energy, tried out.
        const energy = () => win.getFullState().currentEnergy;
        const food = win.getAllItems().filter((i) => !i.isArtifact).find((i) => {
            win.grantItem(i.type, 1);
            const had = energy();
            win.useItem(i.type, false);
            return energy() > had;
        });
        // The zone's required tasks come first; without them a playback can't do Travel and leave.
        const open = win.getAvailableTasks();
        const tasks = open.filter((t) => t.type === open[0].type);
        tc.reportCondition('something to eat and the required tasks', !!food && tasks.length > 0);
        if (!food || !tasks.length) return tc.getOverallResult();

        // The recording of a visit, handed in as the game hands it in.
        const wait = (mode) => {
            L.clearQueue();
            gs.updatePath(exit.targetRegion, door, Z);
            L.setBlockMode(Z, 1, mode);
            L.setGameSpeed(10000);
        };
        const enter = async () => {
            if (jta.readCurrentRegion() !== Z) jta.moveToRegion(Z, jta.readCurrentRegion());
            return jta.waitForJtaActive(tc);
        };
        await enter();
        wait('record');
        L.startProcessing();
        await jta.eventually(tc, () => L.livePlayRegion() === Z, 'the zone waits for the player', 8000, 50);
        tc.eventBus.publish('jta:visitRecording', { region: Z, departureExitId: door, actions: [
            { type: 'item', item: food.type, count: 1, name: food.name }, ...tasks.map((t) => ({ type: 'task', task_id: t.id, reps: 1, name: t.name }))] }, 'tests');
        omsi.moveToRegion(exit.targetRegion, Z, door);
        const kept = await jta.eventually(tc, () => entryOf(L, Z, 'jta'), 'the recording is kept', 5000, 50);
        tc.reportCondition('the recording is kept', !!kept);
        if (!kept) return tc.getOverallResult();

        win = await enter();
        wait('playback');
        L.setBlockInstant(Z, 1, true);
        // The queue starts with a new loop, and that empties the bag. The item comes once it has: it goes in now as the mark.
        const held = () => win.getGamestate.items.get(food.type) ?? 0;
        win.grantItem(food.type, 1);
        visit = watchVisit(tc, 'jta', Z, async () => {
            tc.reportCondition('the new loop has emptied the bag', !!await jta.eventually(tc, () => held() === 0, 'the bag is empty', 5000, 25));
            // The visit has begun by now, so an item given here would count as won in it. This one was there before: past the watch.
            Map.prototype.set.call(win.getGamestate.items, food.type, 1);
        });
        L.startProcessing();
        const through = await jta.eventually(tc, () => visit.to !== null, 'played to its end', 25000, 50);
        tc.reportCondition('played to its end', !!through);
        if (!through) return tc.getOverallResult();
        const { mana, items } = entryOf(L, Z, 'jta').annotations ?? {};
        tc.assertEqual('one item less, and it was needed', JSON.stringify({ net: -1, min: -1 }), JSON.stringify(items?.[`jta/${food.name}`] ?? null));
        tc.assertEqual('the energy of this visit', round(visit.to - visit.from), round(mana?.net ?? NaN));
        await showsNumbers(tc, Z, [`${food.name} −1`]); // no "needs 1" beside it: the change says so
    } finally {
        visit?.off();
        tc.eventBus.publish('jta:playbackControl', { method: 'stopInstantPump' }, 'tests');
        L.setBlockInstant(Z, 1, false);
        L.clearQueue();
        L.setGameSpeed(speed);
        gs.noManaDepletionReset = noReset;
        gs.setLoopModeActive(false);
    }
    return tc.getOverallResult();
}

for (const [id, name, testFunction, description] of [
    ['queue-numbers-maze', 'Saved queue: a maze recording has the numbers of its newest visit', maze,
        'A room is recorded and played; the mana it says is what the pool lost, and an older recording gets it when it is played to its end.'],
    ['queue-numbers-omsi', 'Saved queue: an Idle Loops recording has the numbers of its newest visit', idleLoops,
        'A recording is played: its mana and its gold are those of this visit, counted in order, and its old numbers are gone. Its block shows the game\'s pictures; a click writes the name, a second one takes it away.'],
    ['queue-numbers-jta', 'Saved queue: a Journey to Ascension recording has the numbers of its newest visit', ascension,
        'A recording that uses an item and does the required tasks is played: the item is needed, and the energy is what the visit won and spent.'],
]) registerTest({ id, name, description, testFunction: restoresSavedQueues(testFunction), category: 'Saved queue numbers', enabled: false });
