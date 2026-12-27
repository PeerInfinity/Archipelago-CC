/**
 * In-app: a queue on Bot goes on through a part of a level that is only a doorway (⚖ the maintainer 2026-12-27, 5bb89df1).
 *
 *   maze-doorway-row — the committed Seedling playthrough maze in Loop mode, in both views: out of the start level into level 1. The
 *     last step in the start level enters its small part on the way out and lands on the exit: two rows of the queue, one step. The queue
 *     ends in level 1, and each view pays the same.
 *
 *     Then a small world in the NES view: a queue whose last move goes into another part of the level has ended, and a key moves the
 *     player at once (3e27abec).
 *
 * The world, the view, the queue and the mana are set and put back by `inLoopMode`. The prices come with the world: it stores none.
 */
import { registerTest } from '../testRegistry.js';
import { inLoopMode, listed, manaWorld } from './nesMazeLoopModeTests.js';
import { SEEDLING_WORLD, walkKeys } from './nesMazePanelTests.js';

const [START, DOORWAY, NEXT] = ['level_0__r7c6', 'level_0__r6c5', 'level_1'];

async function doorwayRow(tc) {
    const world = await (await fetch(SEEDLING_WORLD)).json();
    world.loop_costs = { 1: { version: '1.0', generatedFrom: 'maze-doorway-row', regions: { level_0: { moveCost: 30 }, level_1: { moveCost: 20 } }, locations: {}, defaultRegionCost: 10, defaultLocationCost: 10 } };
    world.starting_items = { 1: ['Progressive Sword'] }; // a rock on the way is broken with it
    const paid = {};
    for (const view of ['js', 'nes']) {
        await inLoopMode(tc, view, world, `maze-doorway-row-${view}`, async (W) => {
            tc.assertEqual(`⛓ premise, ${view}: the game starts in the start level's large part`, START, W.home);
            if (!await W.start([START, DOORWAY, NEXT], [[START, 'bot']])) return;
            const ended = await tc.pollForCondition(() => W.loops().getProcessingState() === 'completed', `${view}: the queue has ended`, 12000, 20);
            tc.reportCondition(`${view}: the queue plays to its end (${W.loops().getProcessingState()}, row ${W.loops().currentActionIndex + 1}, in ${W.gs.getCurrentRegion()})`, !!ended);
            if (!ended || !await W.inRoom(NEXT)) return;
            paid[view] = listed(W.taken());
        });
    }
    tc.reportCondition(`the same mana in both views (js ${paid.js}; nes ${paid.nes})`, !!paid.js && paid.js === paid.nes);
    await inLoopMode(tc, 'nes', manaWorld(), 'maze-doorway-row-keys', async (W) => {
        if (!await W.start(['A', 'B'], [['A', 'bot']])) return;
        const ended = await tc.pollForCondition(() => W.loops().getProcessingState() === 'completed', 'nes: the queue has ended over the line', 12000, 20);
        tc.reportCondition('nes: the queue has ended over the line', !!ended);
        if (ended && await W.inRoom('B')) await walkKeys(tc, 'nes', 'the queue has ended: the keys move the player', [['ArrowRight', '6,1']]);
    });
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-doorway-row',
    name: 'Maze, Loop mode: the queue goes on through a doorway',
    description: 'The Seedling maze in both views. One step enters a part of the start level and takes its exit to level 1: the queue\'s two moves are done, and it ends there. After a queue that ends in another part of a level, the keys work in the NES view.',
    testFunction: doorwayRow,
    category: 'Maze doorway',
    enabled: false,
});
