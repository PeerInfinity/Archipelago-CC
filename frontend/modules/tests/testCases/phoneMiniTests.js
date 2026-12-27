/**
 * In-app tests for the mini lines on the phone (modules/miniPanels/phoneLines.js, set in the Mobile Layout panel;
 * ⚖ the maintainer 2026-12-24).
 *
 * The runner boots `full`, so each row boots a phone-sized second copy of the app with the small layout
 * (withChildApp, which puts both storages back) and sets that copy's saved arrangement and world itself.
 *
 * ⛔ A press made by a script cannot prove that a real one leaves the focus alone; that is checked with real taps
 * outside this file. The focus row holds what a script can see: the press is refused its default action.
 */
import { registerTest } from '../testRegistry.js';
import { ARRANGEMENT_STORAGE_KEY } from '../../../app/layout/mobileArrangement.js';
import { OMSI_TEST_PRESET_PATH } from '../../omsiSubstrateWrapper/test-helpers.js';
import { withChildApp } from './panelOpenOnDemandTests.js';

const CATEGORY = 'Mini lines on the phone';
const query = (mode) => `layout=mobile&mode=${mode}&reset=true&layoutPreset=default`;
/** A world with no costs, whose Loop mode stays off. */
const PLAIN_PRESET_PATH = './presets/adventure/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const PANEL = 'mobileLayoutPanel';
const BOT = 'playbackBotPanel';
const DESKTOP_KEY = 'miniPanels_state';
const TIMEOUT_MS = 20000;
const POLL_MS = 50;

const mobile = (w) => w.panelManager?.mobileLayout ?? null;
const find = (w, selector) => w.document.querySelector(selector);
const strip = (w) => find(w, '.mini-lines');
const height = (w) => strip(w).offsetHeight;
const shown = (w) => [...w.document.querySelectorAll('.mini-line')].filter((el) => el.offsetHeight > 0).map((el) => el.dataset.line);
const stored = (w) => JSON.parse(w.localStorage.getItem(ARRANGEMENT_STORAGE_KEY));
const row = (w, line) => find(w, `.mlp-mini-row[data-line="${line}"]`);
const tick = (w, line) => row(w, line).querySelector('input');
const group = (w, line) => row(w, line).querySelector('.mlp-mini-group').textContent;
const [left, right] = [0, 1].map((i) => (w, line) => row(w, line).querySelectorAll('.mlp-mini-move')[i]);
const ownGroup = (w) => find(w, '.mlp-mini-own-group-input');
/** The panel showing, from its top edge to where the panels end. */
const panelBox = (w) => find(w, '.mobile-panel-content').getBoundingClientRect();
const loops = (w, name) => w.centralRegistry.getPublicFunction('loops', name)?.();
const ready = (w) => Boolean(mobile(w)?.activePanel && strip(w) && w.moduleManagerApi && w.stateManagerProxy?.getStaticData?.());

/** Boot the copy with `arrangement` saved (null: nothing saved, a first visit) and run `check`. */
function phone(check, arrangement = null, mode = 'default') {
    return async (tc) => {
        const wait = async (w, what, cond) => {
            const ok = await tc.pollForCondition(cond, what, TIMEOUT_MS, POLL_MS);
            tc.reportCondition(what, ok);
            return ok;
        };
        const lines = (w, expected, what) => wait(w, `${what}: ${expected.join(', ') || 'no line'}`, () => shown(w).join() === expected.join());
        const load = async (w, path, withCosts) => {
            const rules = await (await fetch(path)).json();
            const player = { playerId: '1', playerName: 'Player1' };
            await w.stateManagerProxy.loadRules(rules, player, path);
            // As the app's own loading does (testController.js loadRulesFromFile): Loops reads the costs from this event.
            w.eventBus.publish('stateManager:rawJsonDataLoaded', { source: path, rawJsonData: rules, selectedPlayerInfo: player }, 'stateManager');
            await wait(w, `the world is loaded ${withCosts ? 'with its costs' : 'and has no costs'}`,
                () => w.stateManagerProxy.getStaticData()?.game_name === rules.game_name
                    && loops(w, 'getCostDataManager')?.isLoaded?.() === withCosts);
        };
        const openPanel = async (w) => {
            w.panelManager.ensurePanel(PANEL);
            await wait(w, 'the Mobile Layout panel shows its controls', () => mobile(w).activePanel === PANEL && tick(w, 'checks')?.disabled === false);
        };
        await withChildApp(tc, query(mode), ready, (w) => check(tc, w, { wait: (what, cond) => wait(w, what, cond),
            lines: (expected, what) => lines(w, expected, what), load: (path, costs) => load(w, path, costs), openPanel: () => openPanel(w) }), {
            width: 390, height: 844, mobile: true,
            prepare: (storage) => {
                storage.removeItem(DESKTOP_KEY);
                if (arrangement) storage.setItem(ARRANGEMENT_STORAGE_KEY, JSON.stringify({ version: 1, ...arrangement }));
                else storage.removeItem(ARRANGEMENT_STORAGE_KEY);
            },
        });
        return tc.getOverallResult();
    };
}

const atDefault = phone(async (tc, w, { wait, lines, load, openPanel }) => {
    const m = mobile(w);
    await load(PLAIN_PRESET_PATH, false);
    await lines([], 'a world without mana');
    const full = panelBox(w);
    tc.reportCondition(`the strip has no height and the panels start at the top (${height(w)}, ${full.top})`, height(w) === 0 && full.top === 0);
    await load(OMSI_TEST_PRESET_PATH, true);
    await lines(['mana'], 'a world with mana costs, nothing ever set');
    const line = height(w);
    tc.log(`the Mana line is ${line} px high`);
    tc.reportCondition('one line with its row of buttons, at the top; the panels are lower by its height and end where they did',
        line > 0 && line < 60 && strip(w).getBoundingClientRect().top === 0
        && panelBox(w).height === full.height - line && panelBox(w).bottom === full.bottom);
    for (let i = 0; i < m.columnCount; i += 1) {
        for (const type of m.openPanelsOf(i).slice(0, 2)) {
            m.showPanel(type);
            tc.reportCondition(`it stays over ${type}, group ${i + 1}`, shown(w).join() === 'mana');
        }
    }
    await openPanel();
    tc.reportCondition('the ticks: Mana on, Checks and Playback Bot off; the option off',
        ['mana', 'checks', 'bot'].map((l) => tick(w, l).checked).join() === 'true,false,false' && ownGroup(w).checked === false);
    tick(w, 'checks').click();
    await lines(['mana', 'checks'], 'Checks ticked, under Mana');
    await wait('the Checks line counts the checks', () => /^Checked: \d+\/\d+/.test(find(w, '.mini-line-checks').textContent));
    tick(w, 'mana').click();
    tick(w, 'checks').click();
    await lines([], 'both ticks off');
    tc.reportCondition('no height again', height(w) === 0 && panelBox(w).height === full.height);
    tc.reportCondition('the desktop\'s switches were not written', JSON.parse(w.localStorage.getItem(DESKTOP_KEY) ?? '{}').manaOn == null);
});

const onlyOwnGroup = phone(async (tc, w, { lines, load, openPanel }) => {
    const m = mobile(w);
    await load(OMSI_TEST_PRESET_PATH, true);
    await openPanel();
    const select = find(w, '.mlp-count-select');
    const groups = (n) => { select.value = String(n); select.dispatchEvent(new w.Event('change')); };
    const at = async (g, expected, what) => { m.showPanel(m.openPanelsOf(g - 1)[0]); await lines(expected, `${what}, group ${g} in view`); };
    tc.reportCondition('Mana\'s own group is the last one', group(w, 'mana') === 'Group 3');
    ownGroup(w).click();
    await lines([], 'the option ticked, group 1 in view');
    find(w, '.mobile-nav-right').click();
    await lines([], 'after ▶');
    find(w, '.mobile-nav-right').click();
    await lines(['mana'], 'after ▶ again');
    find(w, '.mobile-nav-left').click();
    await lines([], 'after ◀');
    left(w, 'mana').click();
    await lines(['mana'], '← moves its own group to the one in view');
    right(w, 'mana').click();
    await lines([], '→ moves it back');

    // Reset, the option on again: Mana's group is the last one by rule, not by number.
    find(w, '.mlp-reset').click();
    find(w, '.mlp-reset-yes').click();
    ownGroup(w).click();
    groups(4);
    tc.reportCondition('a 4th, empty group: it is Mana\'s own', group(w, 'mana') === 'Group 4' && m.openPanelsOf(3).length === 0);
    await at(3, ['mana'], 'group 4 has no tab, so the last group with tabs');
    await at(2, [], 'and only there');
    const moving = m.openPanelsOf(2)[0];
    const item = () => find(w, `.mlp-item[data-component-type="${moving}"]`);
    m.showPanel(PANEL);
    item().click();
    find(w, '.mlp-move-right').click();
    await at(4, ['mana'], 'a panel moved into group 4');
    await at(3, [], 'and gone from group 3');
    const before = JSON.stringify(stored(w).mini);
    m.showPanel(PANEL);
    find(w, '.mlp-move-left').click();
    await at(3, ['mana'], 'group 4 emptied by moving its panel away');
    tc.assertEqual('nothing about the lines was stored by that', before, JSON.stringify(stored(w).mini));
    m.showPanel(PANEL);
    find(w, '.mlp-move-right').click();
    await at(4, ['mana'], 'the panel is back in group 4');
    groups(1);
    await at(1, ['mana'], 'one group');
});

const theBot = phone(async (tc, w, { wait, lines, load, openPanel }) => {
    const m = mobile(w);
    await load(PLAIN_PRESET_PATH, false);
    w.panelManager.ensurePanel(BOT);
    await wait('the Playback Bot has a tab', () => m.isPanelOpen(BOT) && Boolean(m.panels.get(BOT).instance?.getBot?.()));
    const { instance } = m.panels.get(BOT);
    const bot = instance.getBot();
    let closed = 0;
    w.eventBus.subscribe('ui:panelManuallyClosed', () => { closed += 1; }, 'tests');
    const asLine = async () => {
        await openPanel();
        if (!tick(w, 'bot').checked) tick(w, 'bot').click();
        await lines(['bot'], 'Playback Bot ticked');
        tc.reportCondition('it has no tab, and Mobile Layout stays in front', !m.isPanelOpen(BOT) && m.activePanel === PANEL);
    };
    const asTab = (what) => wait(`${what}: the line is gone, its tab is in front with the same bot in it`, () => m.activePanel === BOT
        && shown(w).length === 0 && height(w) === 0 && m.panels.get(BOT).instance === instance && instance.getBot() === bot
        && m.panels.get(BOT).element.contains(instance.getRootElement()) && !instance.isMiniMode()
        && stored(w).mini.bot.on === false);
    await asLine();
    tc.log(`the bot's line is ${height(w)} px high`);
    const buttons = [...strip(w).querySelectorAll('.playback-control-bar-button')].filter((b) => b.offsetHeight > 0);
    tc.reportCondition(`the line has the bot's buttons (${buttons.length}) and ⤢, inside the screen`, buttons.length > 0
        && [...buttons, find(w, '.mini-lines .pb-mini-expand')].every((b) => b.getBoundingClientRect().right <= 390));
    find(w, '.mini-lines .pb-mini-expand').click();
    await asTab('⤢');
    await asLine();
    m.showPanel('quickLaunchPanel');
    find(w, `.quick-launch-panel .ql-panel[data-component-type="${BOT}"]`).click();
    await asTab('Quick Launch');
    await asLine();
    tick(w, 'bot').click();
    await wait('unticked: the tab is back, behind Mobile Layout', () => m.isPanelOpen(BOT) && m.activePanel === PANEL && shown(w).length === 0);
    tc.assertEqual('no "closed by hand" event', 0, closed);
});

const resetAndOldSave = phone(async (tc, w, { lines, load, openPanel }) => {
    const m = mobile(w);
    await load(OMSI_TEST_PRESET_PATH, true);
    await lines(['mana'], 'a save from before the lines existed');
    await openPanel();
    tc.reportCondition('that save is read: its two groups and the ×, no notice',
        m.columnCount === 2 && find(w, '.mlp-show-close-input').checked && find(w, '.mlp-unreadable').hidden);
    tick(w, 'checks').click();
    tick(w, 'bot').click();
    ownGroup(w).click();
    left(w, 'checks').click();
    left(w, 'bot').click();
    await lines(['checks', 'bot'], 'Checks and the bot in group 1, Mana in group 2');
    find(w, '.mlp-item[data-component-type="inventoryPanel"]').click();
    find(w, '.mlp-move-right').click();
    tc.reportCondition('a moved panel leaves the lines as they were', shown(w).join() === 'checks,bot'
        && tick(w, 'checks').checked && tick(w, 'bot').checked && ownGroup(w).checked && group(w, 'checks') === 'Group 1');
    find(w, '.mlp-reset').click();
    tc.assertEqual('Reset asks with the new text', 'Reset the mobile arrangement and the mini panels to the default? Your changes will be lost. The close (×) setting is kept.',
        find(w, '.mlp-reset-confirm-text').textContent);
    find(w, '.mlp-reset-yes').click();
    await lines(['mana'], 'after Reset');
    tc.reportCondition('Reset: Mana only, the option off, three groups, the bot a tab again behind this panel; the × kept',
        ['mana', 'checks', 'bot'].map((l) => tick(w, l).checked).join() === 'true,false,false' && !ownGroup(w).checked
        && m.columnCount === 3 && m.isPanelOpen(BOT) && m.activePanel === PANEL && stored(w).showClose === true);
}, { groups: [['quickLaunchPanel', 'inventoryPanel', PANEL], ['clientPanel', 'regionsPanel']], showClose: true });

const keepTheFocus = phone(async (tc, w, { wait, lines, load, openPanel }) => {
    await load(OMSI_TEST_PRESET_PATH, true);
    await openPanel();
    tick(w, 'checks').click();
    await lines(['mana', 'checks'], 'Mana and Checks');
    const focused = find(w, '.mlp-count-select');
    focused.focus();
    const content = find(w, '.mobile-panel-content');
    const elements = [...strip(w).querySelectorAll('*')];
    let changedElsewhere = 0;
    const watch = new w.MutationObserver((records) => { changedElsewhere += records.length; });
    watch.observe(mobile(w).panels.get(PANEL).element, { childList: true, subtree: true, attributes: true, characterData: true });
    const gs = w.centralRegistry.getPublicFunction('gameState', 'getState')();
    const text = () => find(w, '.mana-line-text').textContent;
    const before = text();
    for (let i = 0; i < 100; i += 1) gs.deductMana(0.1);
    await wait('100 mana changes: the line shows the new number', () => text() !== before);
    watch.disconnect();
    tc.reportCondition('they changed nothing in the panel under it, and no element of the lines was replaced', changedElsewhere === 0
        && [...strip(w).querySelectorAll('*')].every((el, i) => el === elements[i]) && find(w, '.mobile-panel-content') === content);
    const presses = [...strip(w).querySelectorAll('.mini-line')].filter((el) => el.offsetHeight > 0)
        .map((el) => !el.firstElementChild.dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true, cancelable: true })));
    tc.reportCondition('a press on each line is refused its default action', presses.length === 2 && presses.every(Boolean));
    tc.reportCondition('the focus never moved', w.document.activeElement === focused);
});

/** Text Adventure mode loads neither the Mana nor the Playback Bot module. */
const modeWithout = phone(async (tc, w, { lines, openPanel }) => {
    const modules = w.moduleManagerApi.getAllModuleStates();
    tc.reportCondition('this mode has the checks module, and neither the Mana nor the Playback Bot one',
        modules.checksPanel !== undefined && modules.manaPanel === undefined && modules.playbackBot === undefined);
    await openPanel();
    const seen = [...w.document.querySelectorAll('.mlp-mini-row')].filter((el) => el.offsetHeight > 0).map((el) => el.dataset.line);
    tc.assertEqual('the Mobile Layout panel shows a row for Checks only', 'checks', seen.join());
    tick(w, 'checks').click();
    await lines(['checks'], 'Checks ticked');
}, null, 'textadventure');

const TESTS = [
    ['phone-lines-default', 'Mini lines on the phone: as they start, and the ticks',
        'No line and no height in a world without mana; the Mana line at the top of every group in one with costs, the panels lower by its height. Checks on and all off by their ticks.', atDefault],
    ['phone-lines-own-group', 'Mini lines on the phone: only in their own group',
        'With the option on, the Mana line comes and goes with ◀ ▶, follows ← →, and shows in the last group with tabs while its own has none. One group: always.', onlyOwnGroup],
    ['phone-lines-bot', 'Mini lines on the phone: the Playback Bot',
        'Ticked, the bot is a line and has no tab. ⤢ and Quick Launch both turn the line off and open the tab with the same running bot; unticked, the tab is back behind.', theBot],
    ['phone-lines-reset-and-old-save', 'Mini lines on the phone: Reset, and a save from before',
        'A saved arrangement without the lines loads. The lines stay when a panel is moved. Reset puts the lines, the option and the groups back and keeps the × setting.', resetAndOldSave],
    ['phone-lines-mode-without', 'Mini lines on the phone: a mode without Mana and the Playback Bot',
        'In Text Adventure mode the Mobile Layout panel shows the Checks row alone, and its tick works.', modeWithout],
    ['phone-lines-keep-the-focus', 'Mini lines on the phone: the focus stays where it is',
        'Many mana changes redraw only the line. A press on a line is refused its default action, and the focused control keeps the focus.', keepTheFocus],
];

for (const [id, name, description, testFunction] of TESTS) {
    registerTest({ id, name, description, testFunction, category: CATEGORY, enabled: false }); // enrolled in the substrates config
}
