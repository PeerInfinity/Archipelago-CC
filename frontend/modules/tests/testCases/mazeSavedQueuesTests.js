/**
 * In-app: a room keeps every recording, and "Change queue…" picks one (⚖ the maintainer 2026-12-25, 619abbdd, 70998c7d,
 * 26868368). A committed generated maze world in Loop mode, real key presses in the maze and real clicks in the Loops panel.
 *
 *   maze-saved-queues — three recordings of the first room: two by the planned exit, one by another. All are kept, and
 *     the block plays the last one, whose way out it names beside the planned one. In the list: the filter by exit, "Use" of the one by the other exit (the plan
 *     and the player leave by it), and ✕, which asks.
 *
 * `inLoopWorld` loads the world and puts everything back.
 */
import { registerTest } from '../testRegistry.js';
import { findPath, stepsToActions } from '../../mazeRoom/mazeAutopather.js';
import { ROOM, WANTED, OTHER } from './mazeLeaveEndsWalkTests.js';
import { inLoopWorld, WAY } from './mazeRecordLeftByPanelTests.js';

const block = () => document.querySelector(`.loop-region-block[data-region="${ROOM}"]`);
const texts = (selector, root = block()) => [...(root?.querySelectorAll(selector) ?? [])].map((el) => el.textContent);
const button = (text, root = block()) => [...(root?.querySelectorAll('button') ?? [])].find((b) => b.textContent === text);
const rows = () => [...(block()?.querySelectorAll('.saved-queue-row') ?? [])];

const savedQueues = (tc) => inLoopWorld(tc, 'maze-saved-queues', async ({ gs, p, loops, open, press, saved, said, start }) => {
    const L = loops();
    const ask = document.querySelector('#loop-ui-ask-before-delete');
    const compact = document.querySelector('#loop-ui-compact-view');
    const set = (box, on) => { if (box && box.checked !== on) { box.checked = on; box.dispatchEvent(new Event('change', { bubbles: true })); } };
    const had = [ask?.checked, compact?.checked];
    const steps = (q) => q.actions.reduce((n, a) => n + (a.loops ?? 1), 0);
    const click = async (what, find) => {
        const el = await tc.pollForValue(find, `${what} is shown`, 5000, 25);
        tc.reportCondition(`${what} is shown`, !!el);
        el?.click();
        return !!el;
    };
    const opened = async () => {
        open('loopsPanel');
        await tc.pollForCondition(() => !!block(), 'the block is in the Loops panel', 5000, 25);
        if (!button('Change queue…')) block()?.querySelector('.loop-region-header')?.click();
        return click('"Change queue…"', () => button('Change queue…'));
    };
    try {
        set(ask, true);
        set(compact, false);
        // Three visits, each in a new loop.
        if (!await start('the first visit', ['record', 'manual'], ROOM)) return;
        press(WAY[ROOM]);
        if (!await start('with a detour', ['record', 'manual'], ROOM)) return;
        press(`${WAY[ROOM].slice(0, 2)}U${WAY[ROOM].slice(1)}`);
        tc.assertEqual('both are kept, the second one plays', `5 steps, out by ${WANTED.name}; 7 steps, out by ${WANTED.name} | 7 playback`,
            `${saved(ROOM)} | ${steps(L.savedQueuesOf(ROOM, 1).played ?? { actions: [] })} ${L.getBlockMode(ROOM, 1)}`);
        if (!await start('by another exit', ['record', 'manual'], ROOM)) return;
        const way = findPath(p().world, p().state.player_pos, { kind: 'exit', exit_id: OTHER.name, exitId: OTHER.name }, { excludeOtherExits: true, inventory: p().externalInventory });
        const keys = stepsToActions(way?.steps ?? []).map((a) => ({ N: 'U', S: 'D', E: 'R', W: 'L' })[a.actionId ?? a.params?.direction]);
        press(keys);
        tc.assertEqual('by another exit: kept too, the block is on Playback', `${OTHER.to}, 3 saved, playback`, `${gs.getCurrentRegion()}, ${saved(ROOM).split('; ').length} saved, ${L.getBlockMode(ROOM, 1)}`);
        open('loopsPanel');
        const planned = `→ to ${OTHER.to} (planned: ${WANTED.to})`;
        const told = await tc.pollForCondition(() => texts('.saved-queue-way').some((t) => t.endsWith(planned)), 'the block names both ways out', 5000, 25);
        tc.assertEqual('the block names both ways out', true, !!told);
        tc.assertEqual('no line about it', false, said().includes('Recording'));

        // The list, while the room waits for the player.
        if (!await start('the list', ['manual', 'manual'], ROOM) || !await opened()) return;
        await tc.pollForCondition(() => rows().length === 3, 'the list has the three', 5000, 25);
        tc.assertEqual('the list has the three, the newest first', `to ${OTHER.to}, to ${WANTED.to}, to ${WANTED.to}`, texts('.saved-queue-row .saved-queue-way').join(', '));
        const exit = block().querySelector('.saved-queue-exit');
        exit.value = [...exit.options].find((o) => o.textContent === OTHER.to)?.value ?? '';
        exit.dispatchEvent(new Event('change', { bubbles: true }));
        tc.assertEqual('the filter by exit leaves one', `to ${OTHER.to}`, texts('.saved-queue-row .saved-queue-way').join(', '));
        if (!await click('"Use"', () => button('Use', rows()[0]))) return;
        tc.assertEqual('the plan leaves by its exit, the block is on Playback', `${OTHER.to}, playback`, `${L.savedQueuesOf(ROOM, 1).planned?.pathEntry.destinationRegion}, ${L.getBlockMode(ROOM, 1)}`);
        tc.assertEqual('the block says so', true, texts('.saved-queue-way').some((t) => t.endsWith(`→ to ${OTHER.to}`)));
        L.restartFromStart({ autoStart: true, newLoop: true });
        tc.reportCondition(`played on its own, it leads to ${OTHER.to}`,
            !!await tc.pollForCondition(() => gs.getCurrentRegion() === OTHER.to && p().currentRegionId === OTHER.to, `the player is in ${OTHER.to}`, 20000, 25));

        // ✕ asks.
        if (!await opened()) return;
        const last = () => rows().at(-1);
        if (!await click('✕', () => button('✕', last())) || !await click('"Cancel"', () => button('Cancel', last()))) return;
        tc.assertEqual('Cancel keeps it', 3, saved(ROOM).split('; ').length);
        if (!await click('✕', () => button('✕', last())) || !await click('"Delete"', () => button('Delete', last()))) return;
        tc.assertEqual('Delete takes that one', `7 steps, out by ${WANTED.name}; ${keys.length} steps, out by ${OTHER.name}`, saved(ROOM));
        tc.assertEqual('the list has two', 2, rows().length);
        button('Close')?.click();
        tc.assertEqual('Close closes the list', 0, rows().length);
    } finally {
        button('Close')?.click();
        if (had[0] !== undefined) set(ask, had[0]);
        if (had[1] !== undefined) set(compact, had[1]);
    }
});

registerTest({
    id: 'maze-saved-queues',
    name: 'Maze: every recording of a room is kept, and "Change queue…" picks one',
    description: 'A generated maze world in Loop mode. Three recordings of the first room, one of them by an exit the plan did not expect: all are '
        + 'kept. In the Loops panel the list filters by exit, "Use" makes the plan leave as the recording does, and ✕ asks before it deletes.',
    testFunction: savedQueues,
    category: 'Loops saved queues',
    enabled: false,
});
