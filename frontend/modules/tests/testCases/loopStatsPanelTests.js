/**
 * In-app: the Loop Stats panel beside the Loops panel (⚖ the maintainer 2026-12-27, 6d573d5c, 57d4ab57).
 *
 *   loop-stats-saved-queue — two maze rooms are recorded by real key presses and set to Playback. Each is one row with the cost and the
 *     word the Loops panel has for it, and the rows add up to the total. With too little mana the first one is red. The two boxes. Played in
 *     two loops, the row whose recording plays has the blue edge each time, also on Pause, and none has it at the end. A mode
 *     changed in Loops; a move taken out in Loops: what no longer fits stands there, grey.
 *   loop-stats-opened-late — the panel is closed, the queue is built, Quick Launch opens the panel: it shows the queue. After two loops
 *     Prev has numbers; an Explore added by its button comes at once (grey: the room is left before it) and leaves them, the same queue with an Explore in front has none.
 *
 * Real clicks otherwise. Each loads its own world, sets the panel's boxes, and puts them, the queue, Loop mode and the saved queues back.
 */
import { registerTest } from '../testRegistry.js';
import { restoresSavedQueues } from '../savedQueueIsolation.js';
import { getSavedQueues } from '../../loops/savedQueueStore.js';
import { QUEUE_END, ROOM, WANTED } from './mazeLeaveEndsWalkTests.js';
import { inLoopWorld, WAY } from './mazeRecordLeftByPanelTests.js';

const PANEL = 'loopStatsPanel';
const BOXES = { cost: true, remaining: true, headings: true, extra: true };
const shownNumber = (n) => Math.round(n * 10) / 10;
const box = (id) => document.querySelector(`#loop-stats-show-${id}`);
const tick = (id, on) => { if (box(id) && box(id).checked !== on) box(id).click(); };
const words = (el) => el?.textContent.replace(/\s+/g, ' ').trim() ?? '';
/** The list from top to bottom: `[Room]`, or an entry's text, Prev, Curr and classes. */
const shown = () => [...document.querySelectorAll('#loop-stats-list .loop-stats-room, #loop-stats-list .loop-stats-row')].map((el) => (el.matches('.loop-stats-room') ? { room: words(el) } : {
    text: words(el.querySelector('.loop-stats-action')).replace(/^[▸▾] /, ''), prev: words(el.querySelector('.loop-stats-prev')), curr: words(el.querySelector('.loop-stats-curr')),
    saved: el.matches('.loop-stats-saved'), red: el.matches('.insufficient-mana'), grey: el.matches('.loop-stats-passed'), runs: el.matches('.in-progress'), more: el.querySelectorAll('.loop-stats-more').length }));
const rows = () => shown().filter((r) => !r.room);
const layout = () => shown().map((r) => (r.room ? `[${r.room}]` : `${r.saved ? 'saved' : r.grey ? 'grey' : 'entry'}${r.red ? ' red' : ''}`)).join(' ');
const block = (room) => document.querySelector(`.loop-region-block[data-region="${room}"]`);

/** Waits until `read()` says `wanted`, and compares. */
async function says(tc, what, wanted, read) {
    await tc.pollForCondition(() => read() === wanted, what, 5000, 25);
    tc.assertEqual(what, wanted, read());
}

/** `play` with every box of the panel ticked, then the boxes as they were. */
async function withBoxes(tc, play) {
    tc.eventBus.publish('ui:activatePanel', { panelId: PANEL }, 'tests');
    const there = await tc.pollForCondition(() => !!box('extra'), 'Loop Stats is open', 8000, 25);
    tc.reportCondition('Loop Stats is open', !!there);
    if (!there) return;
    const were = Object.fromEntries(Object.keys(BOXES).map((id) => [id, box(id).checked]));
    for (const [id, on] of Object.entries(BOXES)) tick(id, on);
    try { await play(); } finally { for (const [id, on] of Object.entries(were)) tick(id, on); }
}

const savedQueue = (tc) => inLoopWorld(tc, 'loop-stats-saved-queue', async ({ gs, p, loops, press, start }) => {
    const L = loops(), next = WANTED.to;
    if (!await start('the recordings', ['record', 'record'], ROOM)) return;
    press(WAY[ROOM]);
    const second = await tc.pollForCondition(() => L.livePlayRegion() === next && p().currentRegionId === next, 'the second room waits for the player', 15000, 25);
    tc.reportCondition('the second room waits for the player', !!second);
    if (!second) return;
    press(WAY[next]);
    const need = -(getSavedQueues(L._rulesHash(), ROOM, 'maze').at(-1)?.annotations?.mana?.min ?? NaN);
    tc.reportCondition(`the first recording needs mana (${need})`, need > 0);
    L.stopProcessing();
    L.restartFromStart({ autoStart: false, newLoop: true });
    for (const room of [ROOM, next]) L.setBlockMode(room, 1, 'playback');
    await withBoxes(tc, async () => {
        const both = `[${ROOM}] saved [${next}] saved`;
        await says(tc, 'a heading for each room, one row for each saved queue', both, layout);
        const inLoops = (room) => parseFloat(words(block(room)?.querySelector('.saved-queue-changes')).replace(/^\D*−/, ''));
        await tc.pollForCondition(() => inLoops(next) > 0, 'both blocks say their cost in the Loops panel', 5000, 25);
        const costs = rows().map((r) => parseFloat(r.curr));
        tc.assertEqual('the cost is the one the Loops panel says', `${inLoops(ROOM)}, ${inLoops(next)}`, costs.join(', '));
        tc.assertEqual('the first row says where it leads', `Saved queue, leaves to ${next}`, rows()[0]?.text);
        tc.reportCondition('the rows add up to the total', Math.abs(costs[0] + costs[1] - parseFloat(words(document.querySelector('#loop-stats-total-cost')))) < 0.11);

        const mana = gs.maxMana;
        try {
            gs.maxMana = need / 2;
            tick('cost', false);
            tc.assertEqual('with less mana than it needs the first row is red and says so', `true, Saved queue, leaves to ${next}needs ${shownNumber(need)}`, `${rows()[0].red}, ${rows()[0].text}`);
            tick('extra', false);
            tc.assertEqual('without the extra lines it is red all the same', `true, Saved queue, leaves to ${next}`, `${rows()[0].red}, ${rows()[0].text}`);
        } finally { gs.maxMana = mana; }
        tick('extra', true);
        tick('headings', false);
        tc.assertEqual('without the headings', 'saved saved', layout());
        tick('headings', true);
        tc.assertEqual('and with them again', both, layout());

        // the queue itself stands while the game plays a recording; each look draws the list anew
        const edges = () => rows().map((r) => (r.runs ? 'edge' : 'none')).join(', ');
        const drawn = () => { tick('cost', !box('cost').checked); return edges(); };
        const plays = (i) => L.currentActionIndex === i && !L.isProcessing && L._playingRegion() === [ROOM, next][i];
        const pause = () => document.querySelector('#loop-ui-toggle-pause')?.click();
        for (const loop of ['first', 'later']) {
            L.restartFromStart({ newLoop: true });
            tc.assertEqual(`${loop} loop: the first recording plays, its row has the edge`, 'edge, none', await tc.pollForValue(() => plays(0) && drawn(), 'the first recording plays', 15000, 10));
            tc.assertEqual(`${loop} loop: then the second one`, 'none, edge', await tc.pollForValue(() => plays(1) && drawn(), 'the second recording plays', 15000, 10));
            pause();
            tc.assertEqual(`${loop} loop: on Pause it stays`, 'none, edge', await tc.pollForValue(() => L.getProcessingState() === 'paused' && drawn(), 'the recording is held', 5000, 10));
            pause();
            tc.assertEqual(`${loop} loop: and it plays on with it`, 'none, edge', await tc.pollForValue(() => !L.isPaused && plays(1) && drawn(), 'the recording goes on', 5000, 10));
            await tc.pollForCondition(() => L.getActionQueue().every((a) => a.completed), 'the queue has played', 20000, 25);
            await says(tc, `${loop} loop: none at the end`, 'none, none', edges);
        }
        L.restartFromStart({ autoStart: false, newLoop: true });
        tick('cost', true);

        tc.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'tests');
        for (const room of [ROOM, next]) if (!block(room)?.querySelector('input[type="radio"][value="manual"]')) block(room)?.querySelector('.loop-region-header')?.click();
        const radio = (mode) => tc.pollForValue(() => block(ROOM)?.querySelector(`input[type="radio"][value="${mode}"]`), `"${mode}" can be chosen`, 5000, 25);
        (await radio('manual'))?.click();
        await says(tc, 'on Manual the room has its entry again', `[${ROOM}] entry [${next}] saved`, layout);
        (await radio('playback'))?.click();
        await says(tc, 'and on Playback the saved queue', both, layout);

        const remove = await tc.pollForValue(() => [...(block(ROOM)?.querySelectorAll('button') ?? [])].find((b) => b.textContent === '✕ Remove'), 'the move can be taken out', 5000, 25);
        remove?.click();
        await says(tc, 'the first room is not in the queue any more, the second one no longer fits', `[${next}] grey`, layout);
        tc.assertEqual('it says so, without numbers', "true, –, –", `${/\(doesn't fit\)$/.test(rows()[0].text)}, ${rows()[0].prev}, ${rows()[0].curr}`);
        tick('extra', false);
        tc.assertEqual('without the extra lines it is gone', 'No actions in queue', words(document.querySelector('#loop-stats-list')));
    });
});

const tabItem = () => (window.goldenLayoutInstance?.getAllContentItems?.() ?? []).find((it) => it.isComponent && it.componentType === PANEL) ?? null;

const openedLate = (tc) => inLoopWorld(tc, 'loop-stats-opened-late', async ({ gs, loops }) => {
    const L = loops();
    tabItem()?.tab?.element?.querySelector('.lm_close_tab')?.click();
    const closed = await tc.pollForCondition(() => tabItem() === null && !document.querySelector('#loop-stats-list'), 'the × closes Loop Stats', 5000, 25);
    tc.reportCondition('the × closes Loop Stats', !!closed);
    L.clearQueue();
    gs.updatePath(WANTED.to, WANTED.name, ROOM);
    gs.updatePath(QUEUE_END.to, QUEUE_END.name, WANTED.to);
    for (const room of [ROOM, WANTED.to]) L.setBlockMode(room, 1, 'manual');
    await new Promise((r) => { setTimeout(r, 1500); }); // nothing more comes of the queue
    const launch = await tc.pollForValue(() => document.querySelector(`.quick-launch-panel .ql-panel[data-component-type="${PANEL}"]`), 'Quick Launch has Loop Stats', 8000, 50);
    launch?.click();
    await says(tc, 'opened now, it shows the queue', `[${ROOM}] entry [${WANTED.to}] entry`, layout);
    await withBoxes(tc, async () => {
        const total = parseFloat(words(document.querySelector('#loop-stats-total-cost')));
        tc.assertEqual('and its sum', shownNumber(rows().reduce((n, r) => n + parseFloat(r.curr), 0)), total);
        for (let i = 0; i < 2; i++) L.restartFromStart({ autoStart: false, newLoop: true });
        await says(tc, 'after two loops Prev has a number for each', 'true, true', () => rows().map((r) => r.prev !== '—').join(', '));

        const has = () => rows().map((r) => `${r.text.split(' ')[0]} ${r.grey ? 'grey' : r.prev !== '—'}`).join(', ');
        tc.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'tests');
        await tc.pollForCondition(() => !!block(ROOM), 'the room is in the Loops panel', 5000, 25);
        if (!block(ROOM)?.querySelector('.explore-btn')) block(ROOM)?.querySelector('.loop-region-header')?.click();
        const explore = await tc.pollForValue(() => block(ROOM)?.querySelector('.explore-btn'), '"Explore Region" is shown', 5000, 25);
        explore?.click();
        await says(tc, 'an Explore added by its button is there at once, before the move out of its room: no Prev, another action stood at each place', 'Explore: false, Move: false, Move: false', has);

        L.clearQueue({ newLoop: false });
        gs.addCustomAction('explore', { regionName: ROOM });
        gs.updatePath(WANTED.to, WANTED.name, ROOM);
        gs.updatePath(QUEUE_END.to, QUEUE_END.name, WANTED.to);
        await says(tc, 'the queue with an Explore in front: no Prev, another action stood at each place', 'Explore: false, Move: false, Move: false', has);
    });
});

for (const [id, name, testFunction, description] of [
    ['loop-stats-saved-queue', 'Loop Stats: a saved queue is one row with its real cost', savedQueue,
        'Two recorded rooms: the costs of the Loops panel, a heading each, red with too little mana, the blue edge while one plays, grey when one no longer fits, and the two boxes.'],
    ['loop-stats-opened-late', 'Loop Stats: opened after the queue was built, and Prev for the same action only', openedLate,
        'Closed and opened again from Quick Launch it shows the queue. Prev has numbers after two loops, and none when an entry stands in front.'],
]) registerTest({ id, name, description, testFunction: restoresSavedQueues(testFunction), category: 'Saved queue numbers', enabled: false });
