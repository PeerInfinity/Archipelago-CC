/**
 * In-app tests for the Mana line above the right column (modules/manaPanel, placed by modules/miniPanels;
 * ⚖ the maintainer 2026-12-24).
 *
 * ⚖ Every row SETS its own start (its world, Loop mode, the mana, the switch) and puts the switch, the lock, the mana
 * and Loop mode back. Loops enters Loop mode by itself some time after a world with costs is loaded, so a row waits for
 * that before it switches Loop mode.
 *
 * ⛓ The rows that close every tab of a column, or load another layout, do it in a second copy of the app
 * (withChildApp): in this one that would destroy panels the rows after them need.
 *
 * ⛔ A press made by a script cannot prove that a real one leaves the focus alone; that is checked with real clicks
 * outside this file. The focus row holds what a script can see: the press is refused its default action.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { isMiniStack } from '../../../app/core/miniStacks.js';
import { getPanelUi } from '../../../app/core/panelUiRegistry.js';
import { transformLayoutConfigSizes } from '../../../utils/dataApplicator.js';
import { STATE_KEY } from '../../miniPanels/index.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { MAZE_VIEW_SETTING } from '../../mazeRoom/mazeRoomUI.js';
import { INPUT_E, INPUT_N, INPUT_S, INPUT_W, getExitAt, step } from '../../mazeRoom/mazeRoomEngine.js';
import { OMSI_TEST_MAZE_REGION, OMSI_TEST_PRESET_PATH, moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { withChildApp } from './panelOpenOnDemandTests.js';

const CATEGORY = 'Mana strip';
/** A world with no costs. */
const PLAIN_PRESET_PATH = './presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';
/** A maze without stored prices, whose steps cost mana in Loop mode only; NEXT is one open exit from its start. */
const LOOP_MAZE_PRESET_PATH = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const [NEXT, LAST] = ['level_2', 'level_3__r0c4'];
const TIMEOUT_MS = 20000;
const POLL_MS = 50;
/** The line and its row of buttons with their padding (54 px): more is a strip that was not fitted, or one with a tab. */
const FITTED_MAX_PX = 60;

const mini = (name) => centralRegistry.getPublicFunction('miniPanels', name);
const loops = (name) => centralRegistry.getPublicFunction('loops', name)?.();
const gs = () => getGameStateSingleton();
const itemIn = (gl, type) => gl?.getAllContentItems?.().find((it) => it.isComponent && it.componentType === type) ?? null;
const strip = (gl = window.goldenLayoutInstance) => itemIn(gl, 'manaPanel')?.parentItem ?? null;
const stripHeight = () => strip()?.element?.offsetHeight ?? null;
const line = () => document.querySelector('.mana-line');
const text = (name) => line()?.querySelector(`.mana-line-${name}`)?.textContent;
const costsLoaded = () => loops('getCostDataManager')?.isLoaded?.() === true;
const rightTabs = () => strip().parent.contentItems.find((it) => it.isStack && !isMiniStack(it));
const nextFrames = () => new Promise((r) => setTimeout(r, 120));

async function setLoopMode(tc, on) {
    if ((gs().isLoopModeActive === true) !== on) {
        tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
    }
    const done = await tc.pollForCondition(() => (gs().isLoopModeActive === true) === on, `Loop mode ${on ? 'on' : 'off'}`, 30000, POLL_MS);
    tc.reportCondition(`Loop mode ${on ? 'on' : 'off'}`, done);
    return done;
}

/** Load a world and wait until Loops is through with it: its last step is the reset for the new rules. */
async function loadWorld(tc, path, withCosts) {
    let settled = false;
    const off = tc.eventBus.subscribe('loopState:loopReset', (d) => { if (d?.paused === true) settled = true; }, 'tests');
    try {
        await tc.loadRulesFromFile(path);
        const done = await tc.pollForCondition(() => settled && costsLoaded() === withCosts, 'Loops is through with the new rules', TIMEOUT_MS, POLL_MS);
        tc.reportCondition(`the world is loaded ${withCosts ? 'with its costs' : 'and has no costs'}`, done);
        if (!done) return false;
    } finally { off?.(); }
    if (withCosts) await tc.pollForCondition(() => gs().isLoopModeActive === true, 'Loop mode entered by itself (or not)', 3000, POLL_MS);
    return true;
}

/** Run a row with the strip on and locked, and put everything it can have changed back. */
function row(run) {
    return async (tc) => {
        const before = { max: gs().maxMana, flag: gs().noManaDepletionReset, locked: mini('getState')().locked, stored: localStorage.getItem(STATE_KEY) };
        try {
            tc.reportCondition('the strip has its place before it is switched on', strip() !== null);
            await mini('setLocked')(true);
            await mini('setManaOn')(true);
            await run(tc);
        } catch (error) {
            tc.reportCondition(`error-free: ${error.message}`, false);
        } finally {
            gs().noManaDepletionReset = before.flag;
            gs().maxMana = before.max;
            gs().refillMana();
            await setLoopMode(tc, false);
            await mini('setLocked')(before.locked);
            // The switch as it was, "never switched" (null) too; then the stored value itself, which the calls above wrote.
            await mini('setManaOn')(JSON.parse(before.stored ?? '{}').manaOn ?? null);
            if (before.stored === null) localStorage.removeItem(STATE_KEY); else localStorage.setItem(STATE_KEY, before.stored);
            await nextFrames();
            tc.assertEqual('the stored mini-panel setting is as before the row', before.stored, localStorage.getItem(STATE_KEY));
        }
        return tc.getOverallResult();
    };
}

const shown = (tc, what) => tc.pollForCondition(() => stripHeight() > 0 && stripHeight() <= FITTED_MAX_PX, `the line to show: ${what}`, TIMEOUT_MS, POLL_MS)
    .then((ok) => tc.reportCondition(`the line shows, fitted to its content (${stripHeight()} px): ${what}`, ok));

/** Not shown: no height, and the right column's tabs lose none (as high as the left column's). */
async function gone(tc, what) {
    const left = window.goldenLayoutInstance.rootItem.contentItems[0];
    const ok = await tc.pollForCondition(() => stripHeight() === 0 && rightTabs().element.offsetHeight === left.element.offsetHeight,
        `the line to be gone: ${what}`, TIMEOUT_MS, POLL_MS);
    tc.reportCondition(`no line, and no px lost (strip ${stripHeight()}, tabs ${rightTabs().element.offsetHeight} of ${left.element.offsetHeight}): ${what}`, ok);
}

const showsAndHides = row(async (tc) => {
    if (!await loadWorld(tc, PLAIN_PRESET_PATH, false) || !await setLoopMode(tc, false)) return;
    await gone(tc, 'a world without mana costs');
    tc.assertEqual('its state', 'waiting', mini('getState')().mana);

    // A page of its own in the right column: moving the column in the page would load it again.
    const frame = document.createElement('iframe');
    let loads = 0;
    frame.srcdoc = '<p>a game</p>';
    frame.addEventListener('load', () => { loads += 1; });
    rightTabs().getActiveComponentItem().container.element.append(frame);
    try {
        await tc.pollForCondition(() => loads > 0, 'the page in the right column', TIMEOUT_MS, POLL_MS);
        const first = loads;
        if (!await loadWorld(tc, OMSI_TEST_PRESET_PATH, true) || !await setLoopMode(tc, true)) return;
        await shown(tc, 'Loop mode on');
        await nextFrames();
        tc.reportCondition(`the name, the number and the loop: ${line().textContent}`,
            text('name') === 'Mana' && /^\d+\/\d+$/.test(text('text')) && /^Loop \d+$/.test(text('loop')));

        if (!await setLoopMode(tc, false)) return;
        await nextFrames();
        tc.reportCondition('Loop mode left, the world has costs: the line stays', stripHeight() > 0);
        tc.assertEqual('grey, and it says so', 'Loop mode off, true', `${text('loop')}, ${line().classList.contains('is-off')}`);

        await mini('setManaOn')(false);
        await gone(tc, 'switched off');
        await mini('setManaOn')(true);
        await shown(tc, 'switched on again');
        tc.assertEqual('the page in the right column was not loaded again', first, loads);
    } finally { frame.remove(); }
});

const keepsTheFocus = row(async (tc) => {
    if (!await loadWorld(tc, OMSI_TEST_PRESET_PATH, true) || !await setLoopMode(tc, false)) return;
    tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
    moveToRegion(OMSI_TEST_MAZE_REGION, null);
    const maze = await tc.pollForValue(() => {
        const p = getPanelInstance();
        return p?.world && p.currentRegionId === OMSI_TEST_MAZE_REGION && p.state?.player_pos ? p : null;
    }, 'the maze', TIMEOUT_MS, POLL_MS);
    tc.reportCondition('the maze is up', Boolean(maze));
    if (!maze) return;
    await shown(tc, 'a maze whose steps cost mana');
    gs().noManaDepletionReset = true;
    maze.rootElement.focus();
    const root = maze.rootElement;
    const ui = getPanelUi(itemIn(window.goldenLayoutInstance, 'manaPanel').container);
    await nextFrames();

    const draws = ui.draws;
    for (let i = 0; i < 50; i += 1) gs().deductMana(0.1);
    await nextFrames();
    tc.reportCondition(`50 changes in a row: ${ui.draws - draws} redraw(s) of the line`, ui.draws > draws && ui.draws - draws <= 2);
    tc.reportCondition('the maze keeps the focus and its element', document.activeElement === root && getPanelInstance().rootElement === root && root.isConnected);

    for (const target of [line(), strip().element, strip().element.nextElementSibling]) {
        const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        target.dispatchEvent(press);
        tc.reportCondition(`a press on ${target.className.split(' ')[0]} may not take the focus`, press.defaultPrevented);
    }
    // The next key still walks, and the line follows the step's price.
    const mana = text('text');
    const at = () => `${maze.state.player_pos.x},${maze.state.player_pos.y}`;
    const start = at();
    const exits = new Set([...maze.world.exits.values()].map((e) => `${e.x},${e.y}`));
    for (const [key, dx, dy] of [['ArrowRight', 1, 0], ['ArrowLeft', -1, 0], ['ArrowDown', 0, 1], ['ArrowUp', 0, -1]]) {
        const { x, y } = maze.state.player_pos;
        if (exits.has(`${x + dx},${y + dy}`) || maze.world.itemLocationNames?.has?.(`${x + dx},${y + dy}`)) continue;
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        if (at() !== start) break;
    }
    tc.reportCondition(`the next key walks (${start} to ${at()})`, at() !== start);
    await nextFrames();
    tc.reportCondition(`and the line shows what the step cost (${mana} to ${text('text')})`, text('text') !== mana);
});

const newLoopAndDebt = row(async (tc) => {
    if (!await loadWorld(tc, OMSI_TEST_PRESET_PATH, true) || !await setLoopMode(tc, true)) return;
    await nextFrames();
    const loop = () => Number(/^Loop (\d+)$/.exec(text('loop'))?.[1]);
    const before = loop();
    gs().triggerLoopReset();
    await nextFrames();
    tc.assertEqual('a new loop: the next number', before + 1, loop());
    tc.reportCondition('marked as new (yellow number, the bar flashes)', line().classList.contains('is-new-loop'));
    const calm = await tc.pollForCondition(() => !line().classList.contains('is-new-loop'), 'the mark to go after 3 seconds', 6000, POLL_MS);
    tc.reportCondition('the mark goes, the number stays', calm && loop() === before + 1);

    const loopsBar = () => document.querySelector('.mana-container .mana-bar-fill');
    gs().noManaDepletionReset = true;
    gs().deductMana(gs().currentMana + 20);
    await nextFrames();
    tc.assertEqual('below zero: the number is negative', `-20/${Math.floor(gs().maxMana)}`, text('text'));
    tc.reportCondition('and the bar is red', line().classList.contains('is-debt'));
    if (loopsBar()) tc.assertEqual('the Loops panel\'s own bar is empty', '0%', loopsBar().style.width);
    gs().gainMana(gs().maxMana + 80);
    await nextFrames();
    tc.assertEqual('above the maximum: a full bar', '100%', line().querySelector('.mana-line-fill').style.width);
    tc.reportCondition('no longer red', !line().classList.contains('is-debt'));
});

const quickLaunchSwitches = row(async (tc) => {
    if (!await loadWorld(tc, PLAIN_PRESET_PATH, false) || !await setLoopMode(tc, false)) return;
    const entry = (key) => document.querySelector(`.quick-launch-panel .ql-mini-row[data-mini="${key}"]`);
    const press = (key) => entry(key).querySelector('.ql-mini-toggle').click();
    const says = async (key, value) => tc.reportCondition(`Quick Launch, ${key}: ${value}`,
        await tc.pollForCondition(() => entry(key)?.dataset.state === value, `the ${key} row to say ${value}`, TIMEOUT_MS, POLL_MS));
    await says('mana', 'waiting');
    press('mana');
    await says('mana', 'off');
    press('mana');
    await says('mana', 'waiting');
    if (!await loadWorld(tc, OMSI_TEST_PRESET_PATH, true)) return;
    await says('mana', 'mini');
    await shown(tc, 'locked');
    const item = itemIn(window.goldenLayoutInstance, 'manaPanel');
    press('locked');
    await says('locked', 'false');
    const tab = await tc.pollForCondition(() => strip().headerShow !== false && stripHeight() > FITTED_MAX_PX, 'the strip with its tab', TIMEOUT_MS, POLL_MS);
    tc.reportCondition(`draggable: the strip has a tab (${stripHeight()} px)`, tab);
    press('locked');
    await says('locked', 'true');
    await shown(tc, 'locked again');
    tc.reportCondition('it is the same panel', itemIn(window.goldenLayoutInstance, 'manaPanel') === item);
    tc.reportCondition('"All panels" does not list it', document.querySelector('.quick-launch-panel .ql-panel[data-component-type="manaPanel"]') === null);
});

const mazeSteps = row(async (tc) => {
    const ctx = buildContext({ eventBus: tc.eventBus });
    const p = () => getPanelInstance();
    const L = () => loops('getLoopState');
    try {
        await ctx.setSetting(MAZE_VIEW_SETTING, 'js');
        if (!await setLoopMode(tc, false) || !await loadWorld(tc, LOOP_MAZE_PRESET_PATH, false) || !await setLoopMode(tc, false)) return;
        await gone(tc, 'steps are free with Loop mode off');
        tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
        if (!await setLoopMode(tc, true)) return;
        await shown(tc, 'Loop mode on');

        // A Bot block out of the start, then a Manual block: the player's own steps are paid there.
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        for (const [region, data] of tc.stateManager.getStaticData().regions) {
            discoveryStateSingleton.discoverRegion(region);
            for (const exit of data.exits ?? []) discoveryStateSingleton.discoverExit(region, exit.name);
        }
        const exitTo = (from, to) => tc.stateManager.getStaticData().regions.get(from)?.exits
            ?.find((e) => (e.connected_region ?? e.connectedRegion) === to)?.name;
        const home = centralRegistry.getPublicFunction('procgenPlayer', 'getResolvedStartRegion')?.();
        L().clearQueue();
        await tc.pollForCondition(() => gs().getCurrentRegion() === home && p()?.currentRegionId === home, 'the player at the start', TIMEOUT_MS, POLL_MS);
        gs().updatePath(NEXT, exitTo(home, NEXT), home);
        gs().updatePath(LAST, exitTo(NEXT, LAST), NEXT);
        for (const [room, mode] of [[home, 'bot'], [NEXT, 'manual']]) L().setBlockMode(L().blockNameOf(room), 1, mode);
        gs().maxMana = gs().currentMana = 5000; // no step here runs out
        L().startProcessing();
        const waits = await tc.pollForCondition(() => L().livePlayRegion() === NEXT && p()?.currentRegionId === NEXT && Boolean(p().state)
            && p().externalInventory !== null, 'the Manual block to wait for the player', 40000, POLL_MS);
        tc.reportCondition('the Manual block waits for the player', waits);
        if (!waits) return;

        const root = p().rootElement;
        root.focus();
        await nextFrames();
        const ui = getPanelUi(itemIn(window.goldenLayoutInstance, 'manaPanel').container);
        const shownMana = () => Number(text('text').split('/')[0]);
        const keys = { [INPUT_N]: 'ArrowUp', [INPUT_S]: 'ArrowDown', [INPUT_E]: 'ArrowRight', [INPUT_W]: 'ArrowLeft' };
        for (let i = 1; i <= 3; i += 1) {
            const { world, state, externalInventory } = p();
            const input = Object.keys(keys).find((k) => {
                const to = step(world, state, k, externalInventory)?.player_pos;
                return to && (to.x !== state.player_pos.x || to.y !== state.player_pos.y) && !getExitAt(world, to.x, to.y);
            });
            const [mana, draws] = [gs().currentMana, ui.draws];
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: keys[input], bubbles: true, cancelable: true }));
            await nextFrames();
            tc.reportCondition(`step ${i} is paid, and the line shows what is left (${mana.toFixed(1)} to ${text('text')})`,
                gs().currentMana < mana && shownMana() === Math.floor(gs().currentMana));
            tc.reportCondition(`step ${i}: the line was redrawn, at most twice (${ui.draws - draws})`, ui.draws > draws && ui.draws - draws <= 2);
            tc.reportCondition(`step ${i}: the maze keeps its element and the focus`, p().rootElement === root && root.isConnected && document.activeElement === root);
        }
        L().clearQueue();
        if (!await setLoopMode(tc, false)) return;
        await nextFrames();
        tc.assertEqual('Loop mode left: the line stays, grey (the prices made for Loop mode are there)', 'true, Loop mode off',
            `${stripHeight() > 0}, ${text('loop')}`);
    } finally {
        L()?.clearQueue();
        p()?._visualizer?.stop();
        await ctx.restoreSettings();
        ctx.dispose();
    }
});

// ── in a second copy of the app ──────────────────────────────────────────

const CHILD_QUERY = 'mode=default&reset=true&layoutPreset=default';
/** The copy shares this page's storage, where a row may have stored the switch: it starts as a player's first visit (put back after). */
const AS_FIRST_VISIT = { prepare: (storage) => storage.removeItem(STATE_KEY) };
const childReady = (w) => strip(w.goldenLayoutInstance) !== null && Boolean(w.panelManager && w.moduleManagerApi);
const columns = (w) => w.goldenLayoutInstance.rootItem.contentItems;

async function closedColumns(tc) {
    await withChildApp(tc, CHILD_QUERY, childReady, async (w) => {
        const wait = (cond, what) => tc.pollForCondition(cond, what, TIMEOUT_MS, POLL_MS);
        const widths = () => columns(w).map((c) => Math.round(c.size));
        const start = widths();
        const right = () => columns(w)[columns(w).length - 1];
        for (const type of ['regionsPanel', 'locationsPanel', 'exitsPanel']) await w.panelManager.closePanel(type);
        tc.reportCondition('every right tab closed: the column goes away', await wait(() => right().size === 0 && right().element.offsetWidth === 0, 'the right column without width'));
        await w.panelManager.ensurePanel('exitsPanel');
        const home = itemIn(w.goldenLayoutInstance, 'exitsPanel').parentItem;
        tc.reportCondition('one opened again: in a stack with tabs, not in the strip', !isMiniStack(home) && home.headerShow !== false);
        tc.reportCondition(`the columns are as wide as before (${start})`, await wait(() => String(widths()) === String(start), 'the old widths'));
        tc.reportCondition('a press on the new gap under the strip may not take the focus', await wait(() => {
            const press = new w.MouseEvent('mousedown', { bubbles: true, cancelable: true });
            strip(w.goldenLayoutInstance).element.nextElementSibling.dispatchEvent(press);
            return press.defaultPrevented;
        }, 'the guard on the new gap'));
        await w.panelManager.ensurePanel('regionsPanel');
        tc.reportCondition('the next one joins it', itemIn(w.goldenLayoutInstance, 'regionsPanel').parentItem === home);

        // The middle column with the Checks line above it.
        await w.centralRegistry.getPublicFunction('miniPanels', 'setChecksOn')(true);
        for (const type of ['clientPanel', 'regionGraphPanel', 'presetsPanel', 'optionsPanel']) await w.panelManager.closePanel(type);
        await w.panelManager.ensurePanel('presetsPanel');
        const middle = itemIn(w.goldenLayoutInstance, 'presetsPanel').parentItem;
        tc.reportCondition('middle column: the opened panel gets a stack with tabs under the Checks line',
            !isMiniStack(middle) && middle.headerShow !== false
            && middle.parent === itemIn(w.goldenLayoutInstance, 'checksPanel').parentItem.parent && columns(w)[1] === middle.parent);
    }, AS_FIRST_VISIT);
    return tc.getOverallResult();
}

async function savedLayout(tc) {
    await withChildApp(tc, CHILD_QUERY, childReady, async (w) => {
        const gl = w.goldenLayoutInstance;
        const isOn = () => w.centralRegistry.getPublicFunction('miniPanels', 'getState')().mana !== 'off';
        tc.reportCondition('a player who never switched it has it on', isOn());
        const widths = () => columns(w).map((c) => Math.round(c.size));
        const start = widths();
        const load = (config) => {
            w.panelManager.withLayoutSwap(() => gl.loadLayout(transformLayoutConfigSizes(JSON.parse(JSON.stringify(config)))));
        };
        load(gl.saveLayout());
        tc.assertEqual('saved and loaded: the columns keep their widths', String(start), String(widths()));

        // A layout saved without the strip: its right column is a plain stack.
        const old = JSON.parse(JSON.stringify(gl.saveLayout()));
        const kids = old.root.content;
        const column = kids[kids.length - 1];
        kids[kids.length - 1] = { ...column.content[column.content.length - 1], size: column.size, sizeUnit: column.sizeUnit };
        load(old);
        tc.reportCondition('that layout has no strip', strip(gl) === null);
        w.eventBus.publish('app:readyForUiDataLoad', { getModuleManager: () => w.moduleManagerApi }, 'core');
        const back = await tc.pollForCondition(() => strip(gl) !== null, 'the strip to be back', TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the strip is put back above the right column', back && isMiniStack(strip(gl)) && columns(w)[2] === strip(gl).parent);
        tc.assertEqual('and the widths stay', String(start), String(widths()));
        tc.reportCondition('it is still on after both layouts', isOn());
    }, AS_FIRST_VISIT);
    return tc.getOverallResult();
}

const TESTS = [
    ['mana-strip-shows-and-hides', 'Mana strip: when it shows',
        'No line in a world without costs, and no height lost. A world with costs: the line. Loop mode left: it stays, grey, "Loop mode off". Switched off and on. '
        + 'A page in the right column is not loaded again by any of it.', showsAndHides],
    ['mana-strip-keeps-the-focus', 'Mana strip: the keys stay with the maze',
        'Many mana changes redraw only the line; the maze keeps its element and the focus. A press on the strip or the gap under it is refused. The next key walks, and the line shows the price.', keepsTheFocus],
    ['mana-strip-maze-steps', 'Mana strip: steps in a maze that cost mana in Loop mode only',
        'The Seedling maze, which stores no prices. Loop mode off: no line. Loop mode on: the line; three key presses in a Manual block are paid, the line shows what is '
        + 'left after each, and the maze keeps its element and the focus.', mazeSteps],
    ['mana-strip-new-loop-and-debt', 'Mana strip: a new loop, below zero, above the maximum',
        'A new loop: the next number, marked for 3 seconds. Below zero: a negative number and a red bar, and an empty bar in Loops. Above the maximum: a full bar.', newLoopAndDebt],
    ['mana-strip-quick-launch', 'Mana strip: its Quick Launch switch, locked and draggable',
        'The Mana row switches the line and says "no mana here" in a world without costs. Draggable gives the strip a tab, locked takes it away; it is the same panel.', quickLaunchSwitches],
    ['mini-strips-closed-columns', 'Mini strips: every tab of a column closed, one opened again',
        'In a second copy of the app: the right column goes away with its strip and comes back at its width; a panel opened there, or in the middle column under the Checks line, gets a stack with tabs.', closedColumns],
    ['mana-strip-saved-layout', 'Mana strip: a saved layout',
        'In a second copy of the app: a layout saved and loaded keeps the widths of the columns; one without the strip gets it back.', savedLayout],
];

for (const [id, name, description, testFunction] of TESTS) {
    registerTest({ id, name, description, testFunction, category: CATEGORY, enabled: false }); // enrolled in the substrates config
}
