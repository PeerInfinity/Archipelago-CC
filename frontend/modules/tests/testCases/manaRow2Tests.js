/**
 * In-app: row 2 of the Mana line and "Auto-open games" (modules/manaPanel/manaRow2.js, modules/loops/queueButtons.js;
 * ⚖ the maintainer 2026-12-26). A committed generated maze world in Loop mode (`inLoopWorld`, which loads it and puts
 * everything back); the buttons are clicked where a pointer would hit them.
 *
 *   mana-row2-buttons-as-loops   — Start/Pause/Resume and Step say, do and grey out as the Loops panel's own, in every state.
 *   mana-row2-pause-first-press  — while the Bot plays and its game comes to the front, Pause takes the first press.
 *   mana-row2-auto-open-off      — off: a new room and a block played by hand leave Loops in front, and the box in Loops says
 *     so; on: the game comes, also one whose panel was never opened, in its first room.
 *   mana-row2-without-loops-panel — the Loops panel closed: Start and Pause work, and the two panel buttons open closed panels.
 *   mana-row2-arrow              — the arrow hides and shows the row; a page beside it is not loaded again; it is remembered.
 *   mana-row2-phone-360          — a phone 360 px wide: one line, not higher than on the desktop, a finger's height; off holds.
 *
 * Each row sets the strip, the arrow and the switch itself, and puts them back.
 */
import { registerTest } from '../testRegistry.js';
import { inLoopWorld } from './mazeRecordLeftByPanelTests.js';
import { loopWorld, ROOM, WANTED, QUEUE_END } from './mazeLeaveEndsWalkTests.js';
import { withChildApp } from './panelOpenOnDemandTests.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getPanelOpener } from '../../../app/core/panelOpener.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { isMiniStack } from '../../../app/core/miniStacks.js';
import { ROW2_SETTING } from '../../manaPanel/manaPanelUI.js';
import { AUTO_OPEN_SETTING } from '../../manaPanel/manaRow2.js';
import { STATE_KEY } from '../../miniPanels/index.js';
import { ARRANGEMENT_STORAGE_KEY } from '../../../app/layout/mobileArrangement.js';

const CATEGORY = 'Mana row 2';
const [LOOPS, MAZE] = ['loopsPanel', 'mazeRoomPanel'];
/** The Mana line and row 2 together, on the desktop and on the phone (54 px measured; the fonts differ a little). */
const TWO_LINES_MAX_PX = 58;

/** The strip is left alone while it is within a quarter of a percent of its column (miniRow.js setSizes). */
const FIT_SLACK_PX = 3;

const mini = (name) => centralRegistry.getPublicFunction('miniPanels', name);
const button = (name, doc = document) => doc.querySelector(`.mana-row2-${name}`);
const says = (b) => (b ? `${b.textContent}${b.disabled ? ' (grey)' : ''}` : 'none');
const queueWords = () => `${says(button('pause'))}, ${says(button('step'))}`;
const itemOf = (type) => (window.goldenLayoutInstance?.getAllContentItems?.() ?? []).find((it) => it.isComponent && it.componentType === type) ?? null;
const inFront = (type) => { const item = itemOf(type); return Boolean(item) && item.parentItem.getActiveComponentItem() === item; };

/** Click `el` where a pointer would: what lies over its middle gets the click. */
function hit(tc, el, what) {
    const r = el?.getBoundingClientRect();
    const target = r && el.ownerDocument.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const reached = Boolean(target && el.contains(target));
    tc.reportCondition(`${what} can be pressed`, reached && !el.disabled);
    if (reached) target.click();
}

/** The strip on, row 2 shown, auto-open on; then `run` in the maze world; then the three as they were. */
function row(name, run) {
    return async (tc) => {
        const strip = localStorage.getItem(STATE_KEY);
        const settings = [];
        for (const key of [ROW2_SETTING, AUTO_OPEN_SETTING]) settings.push([key, await settingsManager.getSetting(key, true)]);
        try {
            await mini('setManaOn')(true);
            for (const [key] of settings) await settingsManager.updateSetting(key, true);
            await inLoopWorld(tc, name, async (rig) => {
                const until = async (what, cond, ms = 15000) => {
                    const ok = await tc.pollForCondition(cond, what, ms, 25);
                    tc.reportCondition(what, !!ok);
                    return !!ok;
                };
                await until('row 2 shows', () => button('pause')?.offsetHeight > 0);
                await run(tc, { ...rig, until, press: (n) => hit(tc, button(n), `"${button(n)?.textContent}" in row 2`),
                    /** The queue of two rooms anew, the player at the start; nothing runs. */
                    queue: async (...modes) => {
                        rig.loops().clearQueue();
                        await until('the player is at the start', () => rig.gs.getCurrentRegion() === ROOM && rig.p()?.currentRegionId === ROOM);
                        rig.gs.updatePath(WANTED.to, WANTED.name, ROOM);
                        rig.gs.updatePath(QUEUE_END.to, QUEUE_END.name, WANTED.to);
                        [ROOM, WANTED.to].forEach((room, i) => rig.loops().setBlockMode(room, 1, modes[i]));
                    } });
            });
        } catch (error) {
            tc.reportCondition(`error-free: ${error.message}`, false);
        } finally {
            for (const [key, value] of settings) await settingsManager.updateSetting(key, value);
            await mini('setManaOn')(JSON.parse(strip ?? '{}').manaOn ?? null);
            if (strip === null) localStorage.removeItem(STATE_KEY); else localStorage.setItem(STATE_KEY, strip);
        }
        return tc.getOverallResult();
    };
}

const buttonsAsLoops = row('mana-row2-buttons-as-loops', async (tc, { loops, gs, queue, press, until }) => {
    const own = () => ['#loop-ui-toggle-pause', '#loop-ui-step'].map((id) => document.querySelector(id));
    const facts = (b) => `${says(b)} — ${b?.title}`;
    const same = async (what, words, ms) => {
        await until(`${what}: ${words}`, () => queueWords() === words, ms);
        await until(`${what}: the Loops panel's buttons say the same`, () => own().map(facts).join() === [button('pause'), button('step')].map(facts).join(), 3000);
    };
    loops().clearQueue();
    await same('no entry', 'Start, Step (grey)');
    await queue('bot', 'bot');
    await same('two entries', 'Start, Step');
    press('pause');
    await same('started here', 'Pause, Step (grey)');
    press('pause');
    await same('paused here', 'Resume, Step');
    await queue('bot', 'bot');
    loops().restartFromStart({ autoStart: true });
    await same('at the end of the queue', 'Restart, Reset', 40000);
    press('step');
    await until('Reset: at the start again, and nothing runs', () => loops().currentActionIndex === 0 && gs.getCurrentRegion() === ROOM && loops().getProcessingState() !== 'running');
    tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    await until('Loop mode off: both are grey', () => button('pause').disabled && button('step').disabled);
    await until('and the Loops panel\'s too', () => own().every((b) => b.disabled));
    tc.assertEqual('the other three can be pressed', 'false,false', ['loops', 'auto'].map((n) => button(n).disabled).join());
});

const pauseFirstPress = row('mana-row2-pause-first-press', async (tc, { loops, gs, queue, press, until }) => {
    await queue('bot', 'bot');
    press('loops');
    tc.assertEqual('Loops is in front', true, inFront(LOOPS));
    press('pause');
    if (!await until('the Bot is in the next room, and its game came to the front', () => gs.getCurrentRegion() === WANTED.to && inFront(MAZE), 20000)) return;
    tc.assertEqual('it plays', 'Pause', button('pause').textContent);
    press('pause');
    tc.assertEqual('one press: the queue is paused', 'paused', loops().getProcessingState());
    await until('the button says Resume', () => button('pause').textContent === 'Resume', 2000);
});

const autoOpenOff = row('mana-row2-auto-open-off', async (tc, { loops, gs, queue, press, until }) => {
    const box = () => document.querySelector('#loop-ui-toggle-auto-open');
    press('auto');
    await until('the button says off, and the box in Loops has no tick', () => button('auto').textContent === 'Auto-open: off' && box()?.checked === false, 3000);
    await queue('bot', 'manual');
    press('loops');
    let left = 0; // how often the tab in front changed away from Loops
    const watch = setInterval(() => { if (!inFront(LOOPS)) left += 1; }, 25);
    try {
        press('pause');
        await until('the Bot walks on, and the next room waits for the player', () => gs.getCurrentRegion() === WANTED.to && loops().livePlayRegion() === WANTED.to, 20000);
        await new Promise((r) => setTimeout(r, 500));
    } finally { clearInterval(watch); }
    tc.assertEqual('Loops stayed in front all the time', '0, true', `${left}, ${inFront(LOOPS)}`);

    box().click();
    await until('the box in Loops ticked: the button says on', () => button('auto').textContent === 'Auto-open: on', 3000);
    // A panel that is not there when its first room begins, in that same room.
    await queue('bot', 'bot');
    await getPanelOpener().closePanel(MAZE);
    press('loops');
    loops()._closedPanels.clear(); // as if it had never been open: one the player closed stays closed
    tc.assertEqual('no Maze Room panel; Loops is in front', 'true, true', `${itemOf(MAZE) === null}, ${inFront(LOOPS)}`);
    press('pause');
    await until('on: the game is made and comes to the front in its first room', () => inFront(MAZE) && gs.getCurrentRegion() === ROOM, 10000);
});

const withoutLoopsPanel = row('mana-row2-without-loops-panel', async (tc, { loops, gs, queue, press, until }) => {
    await queue('bot', 'bot');
    await getPanelOpener().closePanel(LOOPS);
    tc.assertEqual('the Loops panel is closed', null, itemOf(LOOPS));
    try {
        press('pause');
        await until('Start: the queue runs', () => loops().getProcessingState() === 'running' && button('pause').textContent === 'Pause');
        press('pause');
        await until('Pause: it is paused', () => loops().getProcessingState() === 'paused' && button('pause').textContent === 'Resume');
        press('auto');
        await until('auto-open off', () => button('auto').textContent === 'Auto-open: off', 3000);
        press('loops');
        await until('Loops: the closed panel opens, in front, also with auto-open off', () => inFront(LOOPS));
        await getPanelOpener().closePanel(MAZE);
        await until('the game\'s button carries its panel\'s title', () => button('game').textContent === centralRegistry.panelComponents.get(MAZE).moduleInfo.title, 3000);
        press('game');
        await until('the game: the closed panel opens, in front', () => inFront(MAZE));
        tc.assertEqual('nobody moved the player meanwhile', true, [ROOM, WANTED.to].includes(gs.getCurrentRegion()));
    } finally {
        await getPanelOpener().ensurePanel(LOOPS);
        await getPanelOpener().ensurePanel(MAZE);
    }
});

const arrow = row('mana-row2-arrow', async (tc, { until }) => {
    const strip = () => itemOf('manaPanel').parentItem;
    const height = () => strip().element.offsetHeight;
    const tabs = strip().parent.contentItems.find((it) => it.isStack && !isMiniStack(it));
    const frame = document.createElement('iframe');
    let loads = 0;
    frame.srcdoc = '<p>a game</p>';
    frame.addEventListener('load', () => { loads += 1; });
    tabs.getActiveComponentItem().container.element.append(frame);
    const click = () => hit(tc, document.querySelector('.mana-line-arrow'), 'the arrow');
    try {
        await until('a page of its own in the right column', () => loads > 0);
        const [first, open] = [loads, height()];
        tc.reportCondition(`the line and its row are ${open} px high`, open > 0 && open <= TWO_LINES_MAX_PX);
        click();
        await until('the arrow: the row is gone, and the strip is lower by it', () => button('pause').offsetHeight === 0 && height() > 0 && height() < open - 20, 3000);
        tc.assertEqual('it is remembered', false, await settingsManager.getSetting(ROW2_SETTING, true));
        click();
        await until('the arrow again: as before', () => button('pause').offsetHeight > 0 && Math.abs(height() - open) <= FIT_SLACK_PX, 3000);
        tc.log(`the strip: ${open} px at first, ${height()} px now`);
        tc.assertEqual('it is remembered', true, await settingsManager.getSetting(ROW2_SETTING, true));
        tc.assertEqual('the page was not loaded again', first, loads);
        const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        button('loops').dispatchEvent(press);
        tc.reportCondition('a press on a button of the row may not take the focus', press.defaultPrevented);
    } finally { frame.remove(); }
});

/** A second copy of the app, on a phone's screen; it shares this page's storage, which `withChildApp` puts back. */
async function phone360(tc) {
    const ready = (w) => Boolean(w.panelManager?.mobileLayout?.activePanel && w.moduleManagerApi && w.stateManagerProxy?.getStaticData?.());
    await withChildApp(tc, 'layout=mobile&mode=default&reset=true&layoutPreset=default', ready, async (w) => {
        const until = async (what, cond, ms = 20000) => { const ok = await tc.pollForCondition(cond, what, ms, 50); tc.reportCondition(what, !!ok); return !!ok; };
        const gs = w.centralRegistry.getPublicFunction('gameState', 'getState')();
        const L = w.centralRegistry.getPublicFunction('loops', 'getLoopState')();
        const layout = w.panelManager.mobileLayout;
        const rules = await loopWorld();
        w.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'mana-row2-phone-360' }, 'tests');
        if (!await until('the world is loaded, Loop mode is on', () => gs.isLoopModeActive && gs.getCurrentRegion() === ROOM)) return;
        const b = (name) => button(name, w.document);
        if (!await until('row 2 shows', () => b('pause')?.offsetHeight > 0)) return;

        const all = [...w.document.querySelectorAll('.mana-row2-button')].map((x) => ({ x, r: x.getBoundingClientRect() }));
        tc.assertEqual('five buttons in one line', '5, 1', `${all.length}, ${new Set(all.map(({ r }) => Math.round(r.top))).size}`);
        tc.reportCondition('inside the 360 px', w.innerWidth === 360 && all.every(({ r }) => r.left >= 0 && r.right <= 360) && w.document.documentElement.scrollWidth <= 360);
        const height = w.document.querySelector('.mini-lines').offsetHeight;
        tc.reportCondition(`the line and its row are ${height} px high`, height <= TWO_LINES_MAX_PX);
        const reach = all.map(({ x, r }) => {
            let n = 0;
            for (let y = Math.floor(r.top) - 20; y < r.bottom + 20; y += 1) if (x.contains(w.document.elementFromPoint(r.left + 10, y))) n += 1;
            return n;
        });
        tc.reportCondition(`each takes a finger on more than it shows (${reach.join(', ')} px of height)`, reach.every((n) => n >= 36));

        hit(tc, b('auto'), 'Auto-open');
        await until('auto-open off', () => b('auto').textContent === 'Auto-open: off', 3000);
        gs.maxMana = gs.currentMana = 5000;
        gs.updatePath(WANTED.to, WANTED.name, ROOM);
        L.setBlockMode(ROOM, 1, 'bot');
        hit(tc, b('loops'), 'Loops');
        await until('Loops shows', () => layout.activePanel === LOOPS, 3000);
        hit(tc, b('pause'), 'Start');
        await until('the Bot is in the next room', () => gs.getCurrentRegion() === WANTED.to);
        tc.assertEqual('off: Loops still shows', LOOPS, layout.activePanel);
        hit(tc, b('game'), 'the game');
        await until('the game\'s button brings it', () => layout.activePanel === MAZE, 5000);
    }, { width: 360, height: 740, mobile: true, prepare: (storage) => { storage.removeItem(ARRANGEMENT_STORAGE_KEY); } });
    return tc.getOverallResult();
}

for (const [id, name, description, testFunction] of [
    ['mana-row2-buttons-as-loops', 'Mana row 2: Start and Step are the Loops panel\'s own',
        'A generated maze world in Loop mode. With no entry, two entries, running, paused, at the end and with Loop mode off, the two buttons in row 2 have the words, tooltips and greying of the Loops panel\'s, and a press does the same.', buttonsAsLoops],
    ['mana-row2-pause-first-press', 'Mana row 2: Pause at the first press while games come to the front',
        'A generated maze world in Loop mode, two Bot blocks, auto-open on. The Bot enters the next room and the maze comes in front of Loops; one press on Pause in row 2 pauses the queue.', pauseFirstPress],
    ['mana-row2-auto-open-off', 'Auto-open games off: your panel stays; on: the game comes',
        'A generated maze world in Loop mode. Off: the Bot enters a new room and a block waits to be played by hand, and Loops never leaves the front. The box in Loops and the button follow each other. On: a game whose panel was not there comes to the front in its first room.', autoOpenOff],
    ['mana-row2-without-loops-panel', 'Mana row 2: it works while the Loops panel is closed',
        'The Loops panel closed: Start and Pause work. With auto-open off, the buttons Loops and the game still open their closed panels, in front.', withoutLoopsPanel],
    ['mana-row2-arrow', 'Mana row 2: the arrow hides and shows it',
        'The arrow at the end of the Mana line hides and shows row 2, the strip fits itself, the choice is a setting, and a page in the right column is not loaded again.', arrow],
    ['mana-row2-phone-360', 'Mana row 2 on a phone 360 px wide',
        'A second copy of the app on a small phone: five buttons in one line, no higher than on the desktop, each taking a finger on at least 36 px of height; with auto-open off a new room leaves Loops showing.', phone360],
]) registerTest({ id, name, description, category: CATEGORY, enabled: false, testFunction });
