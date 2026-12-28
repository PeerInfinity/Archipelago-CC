/**
 * In-app: a room keeps every recording, and "Change queue…" picks one (⚖ the maintainer 2026-12-25, 619abbdd, 70998c7d,
 * 26868368). A committed generated maze world in Loop mode, real key presses in the maze and real clicks in the Loops panel.
 *
 *   maze-saved-queues — three recordings of the first room: two by the planned exit, one by another. All are kept, and
 *     the block plays the last one, whose way out it names beside the planned one. In the list: the filter by exit, "Use" of the one by the other exit (the plan
 *     and the player leave by it), and ✕, which asks. A click on a step in the list writes its words under
 *     the row and does nothing else; they stay when the list is drawn again, and go
 *     by a second click and when another recording is used.
 *   loops-press-holds-redraw — new loops play the first room again and again, and each redraws the Loops panel. A pointer down on a block
 *     keeps that block where it is until the release, and the click counts; then the panel is drawn again. An entry taken out of the plan
 *     meanwhile is drawn at once, so the ✕ that was pressed is gone and takes no other entry out.
 *
 * `inLoopWorld` loads the world and puts everything back.
 */
import { registerTest } from '../testRegistry.js';
import { findPath, stepsToActions } from '../../mazeRoom/mazeAutopather.js';
import { ROOM, WANTED, OTHER, QUEUE_END } from './mazeLeaveEndsWalkTests.js';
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
        const hint = () => texts('.saved-queue-told').join(' + ');
        if (!await click('▸', () => button('▸', rows()[1]))) return;
        const step = rows()[1].querySelector('.loop-queue-action');
        const words = step?.title;
        step?.click();
        tc.assertEqual('a click on a step writes its words, and the list stays as it is', `true, ${words}, 3 rows, manual`, `${!!words}, ${hint()}, ${rows().length} rows, ${L.getBlockMode(ROOM, 1)}`);
        if (!await click('▸', () => button('▸', rows()[0]))) return;
        tc.assertEqual('drawn again, the words still stand', `false, ${words}`, `${step.isConnected}, ${hint()}`);
        const again = () => { rows()[1].querySelector('.loop-queue-action')?.click(); return hint(); };
        tc.assertEqual('a second click takes them away, a third one brings them back', ` | ${words}`, `${again()} | ${again()}`);
        const exit = block().querySelector('.saved-queue-exit');
        exit.value = [...exit.options].find((o) => o.textContent === OTHER.to)?.value ?? '';
        exit.dispatchEvent(new Event('change', { bubbles: true }));
        tc.assertEqual('the filter by exit leaves one', `to ${OTHER.to}`, texts('.saved-queue-row .saved-queue-way').join(', '));
        if (!await click('"Use"', () => button('Use', rows()[0]))) return;
        tc.assertEqual('the plan leaves by its exit, the block is on Playback', `${OTHER.to}, playback`, `${L.savedQueuesOf(ROOM, 1).planned?.pathEntry.destinationRegion}, ${L.getBlockMode(ROOM, 1)}`);
        tc.assertEqual('the words went with the other recording', '', hint());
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

const pressHolds = (tc) => inLoopWorld(tc, 'loops-press-holds-redraw', async ({ gs, p, loops, open, press, start }) => {
    const L = loops();
    const compact = document.querySelector('#loop-ui-compact-view');
    const pointer = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, isPrimary: true }));
    const header = () => block()?.querySelector('.loop-region-header');
    const drawnAnew = (el, what) => tc.pollForCondition(() => !!block() && !el.isConnected, what, 5000, 25);
    /** One more loop: the first room plays, and the plan stops in the second one, which waits for the player. */
    const loop = async (what) => {
        L.restartFromStart({ autoStart: true, newLoop: true });
        const there = await tc.pollForCondition(() => L.livePlayRegion() === WANTED.to && p().currentRegionId === WANTED.to, what, 15000, 25);
        tc.reportCondition(what, !!there);
        await new Promise((r) => setTimeout(r, 200)); // the frame a redraw would come in, and one more try
        return !!there;
    };
    let pressed = null;
    try {
        if (compact?.textContent === 'Normal View') compact.click();
        if (!await start('the recording', ['record', 'manual'], ROOM)) return;
        press(WAY[ROOM]);
        L.setBlockInstant(ROOM, 1, true);
        open('loopsPanel');
        tc.reportCondition('the block is in the Loops panel', !!await tc.pollForCondition(() => !!header(), 'the block is in the Loops panel', 5000, 25));

        const before = header();
        if (!await loop('a loop with nothing pressed')) return;
        tc.assertEqual('with nothing pressed it draws the block anew', false, before.isConnected);

        pressed = header();
        const collapsed = block().classList.contains('collapsed');
        pointer(pressed, 'pointerdown');
        if (!await loop('a loop while the header is pressed')) return;
        tc.assertEqual('the pressed header is still the one in the panel', true, pressed.isConnected);
        pointer(pressed, 'pointerup');
        pressed.click();
        tc.assertEqual('the click opens or closes the block', !collapsed, block().classList.contains('collapsed'));
        const after = header();
        if (!await loop('a loop after the release')) return;
        tc.reportCondition('the panel is drawn again', !!await drawnAnew(after, 'the panel is drawn again'));

        // Three moves. The ✕ of the second one is pressed when the first one goes: at that ✕'s place now stands the third one.
        gs.updatePath(WANTED.to, WANTED.to, QUEUE_END.to);
        const second = () => document.querySelector(`.loop-region-block[data-region="${WANTED.to}"]`);
        const cross = () => second()?.querySelector('.loop-action-cancel');
        await tc.pollForCondition(() => document.querySelector(`.loop-region-block[data-region="${QUEUE_END.to}"]`), 'the third move is drawn', 5000, 25);
        if (!cross()) second()?.querySelector('.loop-region-header')?.click();
        const moves = () => gs.getPath().filter((e) => e.type === 'regionMove').map((e) => e.sourceRegion).join(', ');
        tc.assertEqual('three moves in the plan, the second one with its ✕', `${ROOM}, ${WANTED.to}, ${QUEUE_END.to}; true`, `${moves()}; ${!!cross()}`);
        pressed = cross();
        if (!pressed) return;
        pointer(pressed, 'pointerdown');
        gs.removeMoveAt(0);
        tc.reportCondition('a changed plan is drawn at once, pressed or not', !!await tc.pollForCondition(() => !pressed.isConnected, 'a changed plan is drawn at once', 1000, 25));
        pointer(pressed.isConnected ? pressed : document.body, 'pointerup');
        if (pressed.isConnected) pressed.click(); // as the browser does: only on the element that was pressed
        tc.assertEqual('no other entry is taken out', `${WANTED.to}, ${QUEUE_END.to}`, moves());
    } finally {
        if (pressed) pointer(document.body, 'pointerup');
    }
});

registerTest({
    id: 'loops-press-holds-redraw',
    name: 'Loops: a click counts while the queue runs',
    description: 'New loops redraw the Loops panel. While a pointer is down on a block the redraw waits, the click counts, and the panel is drawn again '
        + 'after it. A change of the plan is drawn at once all the same.',
    testFunction: pressHolds,
    category: 'Loops saved queues',
    enabled: false,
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
