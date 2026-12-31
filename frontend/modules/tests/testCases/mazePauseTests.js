/**
 * In-app: Pause in the maze (⚖ the maintainer 2026-12-26, 6a3f81b5, d019cca8, 09108ef6). A small level made in memory whose steps cost
 * mana, in Loop mode; Pause, Resume and Step are clicked in row 2 of the Mana line, where a pointer would hit them.
 *
 *   maze-pause-bot-walk      — the Bot's walk stands after the step, and goes on for the price of a walk without a pause.
 *   maze-pause-recording     — the same for a recording; a key does nothing while it is held.
 *   maze-pause-then-clear    — Clear Queue while a recording is held: nothing plays on, and the keys are the player's.
 *   nes-maze-pause           — the NES view: "Pausing…" until the ROM's step has ended, then as above.
 *   loops-step-one-recording — one Step plays one recording, then the queue is paused with an entry left.
 *   maze-walked-row-removed  — ✕ on the row the player is walked for: the walk ends there and pays no more; the row again, and Start walks it.
 *   nes-maze-walked-row-removed — the same in the NES view.
 *
 * World, queue, mana and recordings are put back by `inLoopMode` and `withRecording`; the Mana line's strip here.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { ROW2_SETTING } from '../../manaPanel/manaPanelUI.js';
import { STATE_KEY } from '../../miniPanels/index.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { withRecording } from './mazeNesRecordingTests.js';
import { inLoopMode, listed, manaWorld } from './nesMazeLoopModeTests.js';
import { placeIn } from './nesMazePanelTests.js';

const ROOMS = ['A', 'B', 'Out'];
/** Longer than several steps of a walk or a recording. */
const STILL_MS = 1500;
const button = (name) => document.querySelector(`.mana-row2-${name}`);
const says = (b) => (b ? `${b.textContent}${b.disabled ? ' (grey)' : ''}` : 'none');
const words = () => `${says(button('pause'))}, ${says(button('step'))}`;
const where = () => `${getPanelInstance()?.currentRegionId} ${placeIn(getPanelInstance())}`;

/** Row 2 shown while `run` runs, then the strip and its setting as they were. */
async function withRow2(tc, run) {
    const strip = localStorage.getItem(STATE_KEY), shown = await settingsManager.getSetting(ROW2_SETTING, true);
    const setManaOn = centralRegistry.getPublicFunction('miniPanels', 'setManaOn');
    try {
        await setManaOn(true);
        await settingsManager.updateSetting(ROW2_SETTING, true);
        await run();
    } finally {
        await settingsManager.updateSetting(ROW2_SETTING, shown);
        await setManaOn(JSON.parse(strip ?? '{}').manaOn ?? null);
        if (strip === null) localStorage.removeItem(STATE_KEY); else localStorage.setItem(STATE_KEY, strip);
    }
    return tc.getOverallResult();
}

const tools = (tc, W) => {
    const until = async (what, cond, ms = 15000) => {
        const ok = await tc.pollForCondition(cond, what, ms, 10);
        tc.reportCondition(what, !!ok);
        return !!ok;
    };
    let steps = 0;
    W.eachPay(() => { steps += 1; });
    const press = (name) => {
        const el = button(name), r = el?.getBoundingClientRect();
        const target = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const reached = Boolean(target && el.contains(target)) && !el.disabled;
        tc.reportCondition(`"${el?.textContent}" in row 2 can be pressed`, reached);
        if (reached) target.click();
    };
    return {
        until, press, steps: () => steps,
        /**
         * Pause once `n` steps are paid (and `when` holds): the player stands, `idle` is tried on them, and nothing moves.
         * `keepStep`: the step under way does not end before the button has said so. Returns what lets it end.
         */
        pauseAfter: async (n, { when = () => true, idle = () => {}, keepStep = null } = {}) => {
            await until(`${n} steps are played`, () => steps >= n && when(), 40000);
            tc.assertEqual('it plays: the buttons', 'Pause, Step (grey)', words());
            const seen = [], watch = new MutationObserver(() => seen.push(words()));
            watch.observe(button('pause').parentElement, { subtree: true, childList: true, characterData: true, attributes: true });
            const letEnd = keepStep?.();
            try {
                press('pause');
                seen.push(words());
                if (letEnd) await until('the button says Pausing…, grey, while the step is under way', () => words() === 'Pausing… (grey), Step (grey)', 5000);
            } finally { letEnd?.(); }
            const stands = await until('the button says Resume', () => words() === 'Resume, Step', 5000);
            watch.disconnect();
            const at = `${where()}, ${steps} steps`;
            idle();
            await new Promise((r) => setTimeout(r, STILL_MS));
            tc.assertEqual('the player stands', at, `${where()}, ${steps} steps`);
            return stands ? seen : [];
        },
        key: (name) => getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })),
        out: () => until('the player leaves the level', () => W.gs.getCurrentRegion() === 'Out', 40000),
    };
};

const botWalk = (tc) => withRow2(tc, () => inLoopMode(tc, 'js', manaWorld(), 'maze-pause-bot-walk', async (W) => {
    const t = tools(tc, W);
    if (!await W.start(ROOMS, [['A', 'bot']]) || !await t.out()) return;
    const free = listed(W.taken()), all = t.steps();
    if (!await W.start(ROOMS, [['A', 'bot']])) return;
    await t.pauseAfter(all + 2);
    t.press('pause');
    await t.out();
    // the check was given in the first loop, so its cell costs what any other does
    tc.assertEqual('it costs what a walk without a pause costs', free.replace('B 11', 'B 3'), listed(W.taken()));
    W.eachPay(null);
}));

/** The recording of the level is held after two steps; `body` goes on from there. */
const heldRecording = (id, view, body, opts) => (tc) => withRow2(tc, () => withRecording(tc, id, async (W, R) => {
    const t = tools(tc, W);
    if (!await W.start(ROOMS, [['A', 'playback']])) return;
    const seen = await t.pauseAfter(2, { ...opts, idle: () => t.key('ArrowDown') });
    await body(tc, W, R, t, seen);
    W.eachPay(null);
}, view));

const goesOn = async (tc, W, { hand }, t) => {
    t.press('pause');
    await t.out();
    // the check was given in the first loop, so its cell costs what any other does
    tc.assertEqual('it costs what the visit by hand cost', hand.replace('B 11', 'B 3'), listed(W.taken()));
};

const recording = heldRecording('maze-pause-recording', 'js', goesOn);

const thenClear = heldRecording('maze-pause-then-clear', 'js', async (tc, W, _R, t) => {
    document.querySelector('#loop-ui-clear-queue')?.click();
    await t.until('the player is back at the start', () => getPanelInstance().currentRegionId === W.home && W.loops().getActionQueue().length === 0);
    const at = where();
    await new Promise((r) => setTimeout(r, STILL_MS));
    tc.assertEqual('nothing plays on, and no pause is left', `${at}, Start, Step (grey)`, `${where()}, ${words()}`);
    tc.assertEqual('the maze is not held', false, getPanelInstance()._heldByLoops());
});

/** A step of the ROM lasts one frame, and the button is drawn a timer after the press: which comes first is chance. So no frame until it is drawn. */
const keepRomStep = () => {
    const { session } = getPanelInstance()._nesView, { frame } = session;
    session.frame = () => {};
    return () => { session.frame = frame; };
};
const nes = heldRecording('nes-maze-pause', 'nes', async (tc, W, R, t, seen) => {
    tc.reportCondition(`"Pausing…", grey, until the step has ended (${seen.join(' | ')})`, seen.includes('Pausing… (grey), Step (grey)'));
    await goesOn(tc, W, R, t);
}, { when: () => !!getPanelInstance()._romReplay?.flight, keepStep: keepRomStep });

const oneStep = (tc) => withRow2(tc, () => withRecording(tc, 'loops-step-one-recording', async (W) => {
    const t = tools(tc, W), L = W.loops();
    if (!await W.start([...ROOMS, 'B'], [['A', 'playback'], ['Out', 'bot']])) return;
    L.restartFromStart({ autoStart: false });
    await t.until('at the start, and nothing runs', () => W.gs.getCurrentRegion() === W.home && !button('step').disabled);
    t.press('step');
    await t.out();
    await t.until('the queue is paused', () => words() === 'Resume, Step', 3000);
    await new Promise((r) => setTimeout(r, STILL_MS));
    tc.assertEqual('one recording was played, and nothing after it', 'Out paused', `${W.gs.getCurrentRegion()} ${L.getProcessingState()}`);
    W.eachPay(null);
}, 'js'));

/** ✕ in the Loops panel on the one row of the queue, which the Bot is walking, without a pause before it. */
const rowRemoved = (view, id) => (tc) => withRow2(tc, () => inLoopMode(tc, view, manaWorld(), id, async (W) => {
    const t = tools(tc, W), L = W.loops();
    if (!await W.start(ROOMS, [['A', 'bot']])) return;
    const cross = () => [...document.querySelectorAll('.loop-action-entry .loop-action-cancel')].find((b) => b.getClientRects().length > 0);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'loopsPanel' }, 'tests');
    if (!await t.until('the queue has one row, with its ✕', () => !!cross() && L.getActionQueue().length === 1)) return;
    // the walk of the level is over by now, or not: it begins anew, with the row in sight
    if (!await W.start(ROOMS, [['A', 'bot']])) return;
    const from = t.steps();
    await t.until('three steps are walked', () => t.steps() >= from + 3 && !!cross(), 40000);
    cross().click();
    const cut = t.steps();
    await new Promise((r) => setTimeout(r, STILL_MS / 3)); // the step that was under way
    const at = `${where()}, ${t.steps()} steps`;
    await new Promise((r) => setTimeout(r, STILL_MS));
    tc.assertEqual('the player stands, and pays no more', at, `${where()}, ${t.steps()} steps`);
    tc.reportCondition(`at most the step under way was still made (${t.steps() - cut})`, t.steps() - cut <= 1);
    tc.assertEqual('nothing walks, the queue is empty, and nobody has left the level', 'false 0 false',
        `${!!getPanelInstance()._loopsDrivenAction} ${L.getActionQueue().length} ${W.gs.getCurrentRegion() === 'Out'}`);
    tc.assertEqual('the buttons', 'Start, Step (grey)', words());
    if (!await W.start(ROOMS, [['A', 'bot']])) return;
    await t.out();
    W.eachPay(null);
}));

for (const [id, name, testFunction, description] of [
    ['maze-pause-bot-walk', 'Maze, Loop mode: Pause stops the Bot at the next step', botWalk,
        'The Bot walks a small level; Pause in row 2 stops the player, Resume goes on from there, and the walk costs no more than one without a pause.'],
    ['maze-pause-recording', 'Maze, Loop mode: Pause stops a recording at the next step', recording,
        'A recording plays; Pause stops the player, a key does nothing, Resume plays the rest for the same mana.'],
    ['maze-pause-then-clear', 'Maze, Loop mode: Clear Queue while a recording is paused', thenClear,
        'A recording is paused in the middle of the level, then the queue is cleared: the player is back at the start and nothing plays on.'],
    ['nes-maze-pause', 'Maze NES view, Loop mode: "Pausing…" until the step has ended', nes,
        'The same recording in the NES view: the button says Pausing… until the ROM has ended the step, then Resume.'],
    ['loops-step-one-recording', 'Loops: one Step plays one recording', oneStep,
        'Two blocks in the queue; one press of Step plays the recording of the first, and the queue is paused in the next room.'],
    ['maze-walked-row-removed', 'Maze, Loop mode: ✕ on the row being walked ends the walk', rowRemoved('js', 'maze-walked-row-removed'),
        'The Bot walks a small level for the one row of the queue; ✕ on that row: the player stands where they are and pays nothing more. The same queue again is walked to its end.'],
    ['nes-maze-walked-row-removed', 'Maze NES view, Loop mode: ✕ on the row being walked ends the walk', rowRemoved('nes', 'nes-maze-walked-row-removed'),
        'The same in the NES view; the step the game is making may still end.'],
]) registerTest({ id, name, description, testFunction, category: 'Maze pause', enabled: false });
