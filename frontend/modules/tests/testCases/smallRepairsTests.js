/**
 * In-app: "Show All" and "Trim Path" in the Regions panel, an exit of the Menu panel in Loop mode, cards and XP bar on the phone
 * (⚖ the maintainer 2026-12-27, b37e1c0e, 66f8cdf6, 79e0d346, fbb00432). Real clicks.
 *
 *   show-all-stays — a click on a region's link ticks the box, the region is marked and in view, and the next setting changed in the
 *     panel leaves the box ticked. No block has "Trim Path" while it is ticked, with Loop mode on and off; unticked, all have it.
 *     Loop mode off before anything is done: the queue is gone from the panel too, which then shows the player's room alone.
 *   show-all-exit-goes-through — a second copy of the app: "Show All" ticked by a link, an exit card still takes the player through, and
 *     the exit in the Regions panel shows the room and moves nobody. After a reload the box is ticked and the card works the same.
 *   menu-exit-into-the-queue — Loop mode: two exits pressed at once are both in the queue, nobody moves; the queue takes the player there.
 *   menu-only-when-called-menu — a second copy of the app, twice: a world that begins in a region with another name has no menu.
 *   phone-cards-and-bar — 390 px wide: no card is lower than its text or wider than the list, also with a word longer than a line
 *     and a rule of many parts; the columns' "- 2 +" isn't shown; no XP bar is outside its box.
 *   gift-in-a-dataset-world — a second copy of the app with a world of its own item names, loaded from its file: an item another
 *     game sends to Journey to Ascension is in its bag once, given before the first entry and in the zone. The row sends it itself.
 *   late-report-of-the-old-loop — a second copy of the app, Idle Loops and Journey to Ascension: what the game says is held back
 *     across a press of Restart. The new loop keeps its full pool; with Loop mode off the same late report is paid.
 *   normal-world-after-own-content — a second copy of the app: a normal world after one with its own Journey to Ascension content has
 *     the normal content, in both orders, with a gift given before the entry; content imported by hand stays.
 *   tablet-cards — 1024 x 768: no text of Locations and Exits leaves its card. The test browser has a mouse, so the row makes the
 *     style sheet's "(pointer: coarse)" true in its own copy: it does not measure that a real tablet matches that condition.
 */
import { registerTest } from '../testRegistry.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { isSkipMenuEnabled, setSkipMenuEnabled } from '../../menuPanel/index.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { ROOM, loopWorld } from './mazeLeaveEndsWalkTests.js';
import { EAST, SOUTH, WAY, rowsOf } from './mazeQueueSkipTests.js';
import { JTA_DATASETTEST_PRESET_PATH } from './jtaDatasetTests.js';
import { withChildApp } from './panelOpenOnDemandTests.js';
import { entries } from './removedWayTests.js';

const CATEGORY = 'Small repairs';
const TWO_EXITS = './presets/action_nodes_noon_bell/AP_1/AP_1_rules.json';
const quiet = (ms) => new Promise((r) => { setTimeout(r, ms); });

rowsOf(CATEGORY)('show-all-stays', 'Regions panel: a link to another region ticks "Show All", which stays; no "Trim Path" with it',
    'A generated maze world. A click on the link of a region not in the path ticks "Show All" and marks the region; another setting changed after it leaves the box ticked. "Trim Path" is gone while it is ticked, and comes back. Loop mode off before anything is done leaves the player\'s room alone.',
    async (tc, { gs, L, queue, open, loopMode, rows }) => {
        queue([WAY.toEast, WAY.fromEast], 'manual');
        open('regionsPanel');
        const box = document.querySelector('#show-all-regions');
        const blocks = () => [...document.querySelectorAll('.regions-panel-container .region-block')];
        const trims = () => blocks().filter((b) => b.querySelector('.trim-path-btn')).length;
        const expand = () => document.querySelector('#expand-collapse-all')?.textContent.includes('Expand') && document.querySelector('#expand-collapse-all').click();
        const stored = () => settingsManager.getSetting('moduleSettings.regions.showAll', null);
        const shows = (what, want) => tc.pollForCondition(want, what, 5000, 25).then((ok) => tc.reportCondition(`${what} (${blocks().length} blocks, ${trims()} with "Trim Path")`, !!ok));
        await shows('not ticked: every visit has its "Trim Path"', () => { expand(); return blocks().length === 3 && trims() === 3; });

        const link = await tc.pollForValue(() => blocks().flatMap((b) => [...b.querySelectorAll('.region-link')]).find((l) => l.dataset.region === SOUTH && l.offsetParent), `the link to ${SOUTH}`, 5000, 25);
        tc.reportCondition(`the link to ${SOUTH} is shown`, !!link);
        link?.click();
        await quiet(700); // any redraw after the click is through, the mark lasts 1.5 s
        const target = blocks().find((b) => b.dataset.region === SOUTH);
        const [r, view] = [target?.getBoundingClientRect(), target?.closest('.regions-panel-container').getBoundingClientRect()];
        tc.assertEqual('the box is ticked, the region is marked, open and in view', 'true true true true',
            `${box.checked} ${!!target?.classList.contains('highlight-region')} ${!!target?.classList.contains('expanded')} ${!!r && r.top < view.bottom && r.bottom > view.top}`);
        const other = document.querySelector('#show-logic-trees');
        for (const turn of ['changed', 'changed back']) {
            other.click();
            await quiet(300);
            tc.assertEqual(`another setting ${turn}: still ticked, still every region, and stored`, 'true true true', `${box.checked} ${blocks().length > 3} ${await stored()}`);
        }
        await shows('ticked, Loop mode on: no "Trim Path"', () => { expand(); return blocks().length > 3 && trims() === 0; });
        box.click();
        await shows('unticked: every visit has it again', () => { expand(); return blocks().length === 3 && trims() === 3; });
        tc.assertEqual('nothing of the queue has changed', `${EAST} ${ROOM} 0`, `${entries(gs)} ${L.getActionQueue().filter((e) => e.completed).length}`);

        // Loop mode off takes what wasn't done (⚖ the maintainer 2026-12-30, b870473e): the panel follows, though no move is left
        await loopMode(false);
        const alone = () => { expand(); return blocks().map((b) => b.dataset.region).join() === gs.getCurrentRegion() && trims() === 1; };
        await shows('unticked, Loop mode off with nothing done: only the room the player is in, with its "Trim Path"', alone);
        tc.assertEqual('and the path is empty', '', entries(gs));
        box.click();
        await shows('ticked, Loop mode off: no "Trim Path"', () => blocks().length > 3 && trims() === 0);
        box.click();
        await shows('unticked again: only the room the player is in', alone);
        await loopMode(true);
        await shows('Loop mode on again: still that room alone', alone);
        tc.assertEqual('and nothing is queued, in Loops and in its panel', '0, rows: ', `${L.getActionQueue().length}, rows: ${rows()}`);
    });

async function menuExit(tc) {
    const [gs, L, ctx] = [getGameStateSingleton(), loopStateSingleton, buildContext({ eventBus: tc.eventBus })];
    const [skip, autoRestart, speed] = [isSkipMenuEnabled(), L.autoRestartQueue, L.gameSpeed];
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        return tc.pollForCondition(() => gs.isLoopModeActive === on, `Loop mode ${on ? 'on' : 'off'}`, 10000, 25);
    };
    try {
        await setSkipMenuEnabled(false);
        await loopMode(false); // so that Loop mode on says the load is through
        await tc.loadRulesFromFile(TWO_EXITS);
        tc.reportCondition('the world turned Loop mode on', !!await tc.pollForCondition(() => gs.isLoopModeActive, 'Loop mode on', 15000, 25));
        L.setAutoRestartQueue(false);
        L.setGameSpeed(10000);
        L.clearQueue({ newLoop: false });
        for (const panelId of ['loopsPanel', 'menuPanel']) tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
        const buttons = () => [...document.querySelectorAll('.menu-panel-exit-button')];
        const told = () => document.querySelector('.menu-panel-told')?.textContent ?? '';
        const start = gs.getCurrentRegion();
        tc.reportCondition('the start has two exits or more', !!await tc.pollForCondition(() => buttons().length > 1, 'the exit buttons', 10000, 25));
        if (buttons().length < 2) return tc.getOverallResult();
        const [first, second] = buttons().map((b) => b.dataset.targetRegion);
        tc.assertEqual('the panel says what a press does',
            `In Loop mode, each button adds the way there to the queue in the Loops panel. You go there when the queue runs. | Add the way to ${first} to the Loops queue`,
            `${document.querySelector('.menu-panel-instructions')?.textContent} | ${buttons()[0].title}`);
        const [mana, loops] = [gs.getCurrentMana(), gs.loopResetCount];
        buttons()[0].click();
        tc.assertEqual('one press: in the queue, and the panel says so', `${first} | Added 1 region(s) to path`, `${entries(gs)} | ${told()}`);
        buttons()[1].click(); // at once: the first press has redrawn the panel
        const ways = entries(gs).split(' ');
        tc.reportCondition(`a second press at once is not lost: the queue goes on to its region, or the panel says that no way leads there ("${told()}")`,
            (ways.length > 1 && ways.at(-1) === second && told().startsWith('Added ')) || (ways.length === 1 && told() === `No path from ${first} to ${second}`));
        await quiet(500);
        tc.assertEqual('nobody has moved, nothing is paid, no new loop', `${start} ${mana} ${loops}`, `${gs.getCurrentRegion()} ${gs.getCurrentMana()} ${gs.loopResetCount}`);
        tc.reportCondition('the line goes after 2 seconds', !!await tc.pollForCondition(() => told() === '', 'the line is gone', 4000, 50));
        const end = entries(gs).split(' ').at(-1);
        document.querySelector('#loop-ui-toggle-pause')?.click();
        await tc.pollForCondition(() => L.getProcessingState() === 'completed', 'the queue ends', 15000, 25);
        tc.assertEqual('Start: the queue takes the player there', `completed ${end}`, `${L.getProcessingState()} ${gs.getCurrentRegion()}`);

        // The control: Loop mode off, the press takes the player there.
        L.clearQueue();
        await loopMode(false);
        const button = await tc.pollForValue(() => buttons()[0], 'the exit buttons again', 8000, 25);
        tc.assertEqual('Loop mode off: the words are as before', `Move to ${first}`, button?.title);
        button?.click();
        tc.reportCondition('Loop mode off: the press takes the player there', !!await tc.pollForCondition(() => gs.getCurrentRegion() === first, 'the player is there', 5000, 25));
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        L.clearQueue();
        L.setAutoRestartQueue(autoRestart);
        L.setGameSpeed(speed);
        await loopMode(false);
        await setSkipMenuEnabled(skip);
        await ctx.restoreSettings();
        ctx.dispose();
    }
    return tc.getOverallResult();
}

async function exitGoesThrough(tc) {
    // The app's own first world is loaded too: a load before it would be replaced by it.
    const ready = (w) => Boolean(w.goldenLayoutInstance && w.moduleManagerApi && w.settingsManager && w.eventBus?.getStickyRecord?.('stateManager:rulesLoaded') && w.stateManagerProxy?.getStaticData?.());
    const QUERY = 'mode=default&layoutPreset=full';
    await withChildApp(tc, `${QUERY}&reset=true`, ready, async (w) => {
        const wait = async (what, cond) => { const ok = !!await tc.pollForCondition(cond, what, 20000, 50); tc.reportCondition(what, ok); return ok; };
        const $ = (sel) => [...w.document.querySelectorAll(sel)];
        const box = () => $('#show-all-regions')[0];
        const here = () => w.centralRegistry.getPublicFunction('gameState', 'getState')().getCurrentRegion();
        const rules = await loopWorld();
        const [, , TO_EAST] = WAY.toEast;
        const card = () => $('.exit-card[data-exit]').find((el) => { const e = JSON.parse(decodeURIComponent(el.dataset.exit)); return e.name === TO_EAST && e.parentRegion === ROOM; });
        const inRoom = async () => {
            for (const event of ['files:jsonLoaded', 'ui:activatePanel', 'loops:setLoopMode']) w.eventBus.registerPublisher(event, 'tests');
            const loopMode = () => w.centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.();
            // Off first, so that Loop mode on says the load is through; the app's own world turns it on by itself.
            await tc.pollForCondition(() => loopMode() === true, 'the first world has turned Loop mode on', 5000, 50);
            w.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
            await wait('Loop mode is off before the load', () => loopMode() === false);
            w.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'show-all-exit-goes-through' }, 'tests');
            await wait('the world is loaded, Loop mode is on', () => w.stateManagerProxy.getStaticData()?.regions?.has(ROOM) && loopMode() === true);
            w.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
            await wait('Loop mode is off', () => loopMode() === false);
            await w.settingsManager.updateSetting('moduleSettings.discovery.enableDiscoveryMode', false, { persist: false });
            for (const panelId of ['regionsPanel', 'exitsPanel']) w.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
            return wait(`the player is in ${ROOM}, the panels are there`, () => here() === ROOM && !!box() && !!card());
        };
        const through = async (when) => {
            tc.assertEqual(`${when}: "Show All" is ticked, the player is in ${ROOM}`, `true ${ROOM}`, `${box()?.checked} ${here()}`);
            card()?.click();
            await wait(`${when}: a click on the exit card takes the player to ${EAST}`, () => here() === EAST);
        };
        if (!await inRoom()) return;
        tc.assertEqual('"Show All" is off at first', false, box().checked);
        const block = (region) => $('.regions-panel-container .region-block').find((b) => b.dataset.region === region);
        const unfold = () => { if (block(ROOM) && !block(ROOM).classList.contains('expanded')) block(ROOM).querySelector('.region-header')?.click(); };
        const link = await tc.pollForValue(() => $('.regions-panel-container .region-link').find((l) => !block(l.dataset.region)), 'a link to a region that is not in the path', 5000, 50);
        tc.reportCondition(`a link to a region that is not in the path is shown (${link?.dataset.region})`, !!link);
        if (!link) return;
        link.click();
        await wait('a click on the link ticks "Show All"', () => box().checked);
        const line = () => [...(block(ROOM)?.querySelectorAll('.exit-wrapper') ?? [])].find((el) => el.textContent.includes(TO_EAST));
        await wait(`the exit to ${EAST} is shown in the Regions panel`, () => {
            unfold();
            return !!line();
        });
        line()?.click();
        await wait(`the Regions panel's exit shows ${EAST}`, () => block(EAST)?.classList.contains('highlight-region'));
        await quiet(500);
        await through('after the link');

        await wait('the tick is saved', () => { for (let i = 0; i < w.localStorage.length; i += 1) { if (/"showAll":\s*true/.test(w.localStorage.getItem(w.localStorage.key(i)))) return true; } return false; });
        const bundled = new URLSearchParams(window.location.search).get('bundled');
        const old = w.document;
        w.location.replace(`./index.html?${QUERY}${bundled ? `&bundled=${encodeURIComponent(bundled)}` : ''}`);
        if (!await wait('the app is loaded again', () => w.document !== old && ready(w))) return;
        if (await inRoom()) await through('after a reload');
    });
    return tc.getOverallResult();
}

async function phone(tc) {
    const ready = (w) => Boolean(w.panelManager?.mobileLayout?.activePanel && w.moduleManagerApi && w.stateManagerProxy?.getStaticData?.());
    await withChildApp(tc, 'layout=mobile&mode=default&reset=true&layoutPreset=default', ready, async (w) => {
        const wait = async (what, cond) => tc.reportCondition(what, !!await tc.pollForCondition(cond, what, 20000, 50));
        const rules = await loopWorld();
        // Cards of more than one line: names as long as in many games.
        const room = rules.regions['1'][ROOM];
        const long = 'with a name as long as the names of places are in a good many of the games';
        for (const exit of room.exits) exit.name = `${exit.name} ${long}`;
        // And a word no line can hold, at the bottom of a rule of many parts.
        const word = 'a_name_without_a_space_that_is_longer_than_a_line_of_the_phone';
        let rule = { rule: 'Has', args: { item_name: word } };
        for (let i = 0; i < 5; i += 1) rule = { rule: 'And', children: [rule, { rule: 'True_' }] };
        for (const place of [room.exits[0], Object.values(rules.regions['1']).flatMap((r) => r.locations ?? [])[0]]) place.access_rule = rule;
        w.eventBus.registerPublisher('files:jsonLoaded', 'tests');
        w.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'phone-cards-and-bar' }, 'tests');
        const loops = (name, ...args) => w.centralRegistry.getPublicFunction('loops', name)?.(...args);
        await wait('the world is loaded, Loop mode is on', () => w.stateManagerProxy.getStaticData()?.regions?.has(ROOM) && loops('isLoopModeActive') === true);
        await w.settingsManager?.updateSetting('moduleSettings.discovery.enableDiscoveryMode', false, { persist: false });
        for (const [panel, grid] of [['exitsPanel', '#exits-grid'], ['locationsPanel', '#locations-grid']]) {
            w.panelManager.ensurePanel(panel);
            const cards = () => [...w.document.querySelectorAll(`${grid} > *`)].filter((c) => c.offsetHeight > 0);
            await wait(`${panel}: cards are shown`, () => cards().length > 3);
            const under = cards().map((card) => {
                const text = w.document.createRange();
                text.selectNodeContents(card);
                return Math.round(text.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom);
            });
            tc.reportCondition(`${panel}: ${cards().length} cards, the text of ${under.filter((n) => n > 0).length} goes out of the card (by up to ${Math.max(0, ...under)} px)`, under.every((n) => n <= 0));
            const list = w.document.querySelector(grid);
            const edge = list.getBoundingClientRect().left + list.clientLeft + list.clientWidth;
            const past = [...cards(), ...list.querySelectorAll('.logic-node')].map((el) => Math.round(el.getBoundingClientRect().right - edge));
            const wide = cards().map((card) => { const text = w.document.createRange(); text.selectNodeContents(card); return Math.round(text.getBoundingClientRect().right - card.getBoundingClientRect().right); });
            tc.reportCondition(`${panel}: the long word is in a card`, list.textContent.includes(word));
            tc.reportCondition(`${panel}: every card ends inside the list (${Math.max(...past)} px past its edge)`, past.every((n) => n <= 0));
            tc.reportCondition(`${panel}: no text goes out of its card at the right (${Math.max(...wide)} px)`, wide.every((n) => n <= 0));
            const columns = ['decrease-columns', 'column-count', 'increase-columns'].map((id) => w.document.getElementById(panel === 'exitsPanel' ? `exit-${id}` : id));
            tc.reportCondition(`${panel}: "- 2 +" is not shown`, columns.every((el) => el && el.offsetWidth === 0));
        }
        const gs = w.centralRegistry.getPublicFunction('gameState', 'getState')();
        gs.updatePath(EAST, room.exits.find((e) => e.connected_region === EAST).name, ROOM);
        w.panelManager.ensurePanel('loopsPanel');
        const compact = await tc.pollForValue(() => w.document.querySelector('#loop-ui-compact-view'), 'the view button', 8000, 50);
        if (compact?.textContent === 'Normal View') compact.click();
        const bars = () => [...w.document.querySelectorAll('.loop-region-block')].filter((b) => b.offsetHeight > 0)
            .map((b) => [b.getBoundingClientRect(), b.querySelector('.region-header-xp-bar-container')?.getBoundingClientRect()]).filter(([, bar]) => bar?.width > 0);
        await wait('the Loops panel shows a region with its XP bar', () => bars().length > 0);
        const out = bars().map(([block, bar]) => Math.round(bar.right - block.right));
        tc.reportCondition(`no XP bar goes out of its box (${out.join(', ')} px past its right edge)`, out.every((n) => n <= 0));
    }, { width: 390, height: 844, mobile: true });
    return tc.getOverallResult();
}

async function giftInADatasetWorld(tc) {
    // The app's own first world is loaded too: a load before it would be replaced by it.
    const ready = (w) => Boolean(w.moduleManagerApi && w.panelManager && w.eventBus?.getStickyRecord?.('stateManager:rulesLoaded') && w.stateManagerProxy?.getStaticData?.());
    await withChildApp(tc, 'mode=default&reset=true&layoutPreset=full', ready, async (w) => {
        const wait = async (what, cond) => { const ok = !!await tc.pollForCondition(cond, what, 20000, 50); tc.reportCondition(what, ok); return ok; };
        const rules = await (await fetch(JTA_DATASETTEST_PRESET_PATH)).json();
        const zones = Object.entries(rules.preset_sidecars['1']);
        const item = zones.map(([, e]) => e.playable_payload.jta_dataset).find(Boolean).items.find((it) => it.behavior == null).name;
        // A second way out of Menu: the player waits there, outside the zone.
        const menu = rules.regions['1'].Menu.exits;
        menu.push({ ...menu[0], name: 'Second', connected_region: zones.at(-1)[0] });
        for (const name of ['files:jsonLoaded', 'substrate:itemGrant']) w.eventBus.registerPublisher(name, 'tests');
        w.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'gift-in-a-dataset-world' }, 'tests');
        const game = () => w.document.querySelector('iframe.jtasw-iframe')?.contentWindow;
        // The game hears a gift only once its page has told the app it is there.
        let hears = false;
        w.eventBus.subscribe('iframe:appReady', (d) => { hears ||= d?.iframeId === 'jtaSubstrateWrapper'; }, 'tests');
        w.panelManager.ensurePanel('jtaSubstrateWrapperPanel');
        const at = () => w.centralRegistry.getPublicFunction('gameState', 'getState')().getCurrentRegion();
        if (!await wait('the world is loaded, the player is outside, the game is there', () => w.stateManagerProxy.getStaticData()?.regions?.has(menu[0].connected_region)
            && at() === 'Menu' && hears && typeof game()?.grantItem === 'function')) return;
        await quiet(500);
        const bag = () => { const type = game().getAllItems().find((i) => i.name === item)?.type; return type === undefined ? null : game().getFullState().items.find((i) => i.type === type)?.count ?? 0; };
        const give = () => w.eventBus.publish('substrate:itemGrant', { to: 'jta', from: 'maze', itemType: item, count: 3 }, 'tests');
        tc.reportCondition('outside: the game does not know the item yet', bag() === null);
        give();
        await quiet(300);
        w.eventDispatcher.publish('tests', 'user:regionMove', { sourceRegion: 'Menu', targetRegion: menu[0].connected_region, exitName: menu[0].name, fromLoop: true }, { initialTarget: 'bottom' });
        await wait('the player is in the zone, the game has the world\'s items', () => at() === menu[0].connected_region && bag() !== null);
        await wait('the item given before the entry is in the bag', () => bag() === 3);
        await quiet(500);
        tc.reportCondition(`it came once (${bag()} of 3)`, bag() === 3);
        give();
        await wait('the item given in the zone is in the bag too', () => bag() === 6);
        await quiet(500);
        tc.reportCondition(`it came once (${bag()} of 6)`, bag() === 6);
    }, {
        // The game keeps a run of each dataset: this one starts with an empty bag.
        prepare: (store) => Object.keys(store).filter((k) => k.startsWith('incrementalGameSave_substrate')).forEach((k) => store.removeItem(k)),
    });
    return tc.getOverallResult();
}

const PRESET = (game, id = 'AP_14089154938208861744') => `./presets/${game}/${id}/${id}_rules.json`;
const fetched = async (path) => (await fetch(path)).json();
/** A second copy of the app that is through with its own first world: a load before it would be replaced by it. */
const settled = (w) => Boolean(w.moduleManagerApi && w.panelManager && w.settingsManager && w.eventBus?.getStickyRecord?.('stateManager:rulesLoaded') && w.stateManagerProxy?.getStaticData?.());
const emptyRuns = (store) => Object.keys(store).filter((k) => k.startsWith('incrementalGameSave_substrate')).forEach((k) => store.removeItem(k));

const LATE = {
    'Idle Loops': {
        world: PRESET('omsi_substrate_test'), panel: 'omsiSubstrateWrapperPanel', frame: 'iframe.omsisw-iframe', substrate: 'omsi',
        up: (g) => !!g.document.querySelector('#containerWander'),
        play: (g) => g.eval("actions.addActionRecord({ name: 'Wander', loops: 50, disabled: false, loopsType: 'actions' }, -1, false); if (gameIsStopped) pauseGame()"),
    },
    'Journey to Ascension': {
        world: PRESET('jta_substrate_test'), panel: 'jtaSubstrateWrapperPanel', frame: 'iframe.jtasw-iframe', substrate: 'jta',
        up: (g) => typeof g.performTask === 'function',
        play: (g) => g.performTask(g.getFullState().tasks.filter((t) => !t.completed && t.enabled !== false && t.name !== 'Read Noticeboard' && t.id < 10000)[1].id),
    },
};

async function lateReport(tc) {
    await withChildApp(tc, 'mode=default&reset=true&layoutPreset=full', settled, async (w) => {
        const wait = async (what, cond) => { const ok = !!await tc.pollForCondition(cond, what, 20000, 25); tc.reportCondition(what, ok); return ok; };
        for (const name of ['files:jsonLoaded', 'loops:setLoopMode', 'ui:activatePanel']) w.eventBus.registerPublisher(name, 'tests');
        const gs = w.centralRegistry.getPublicFunction('gameState', 'getState')();
        const L = w.centralRegistry.getPublicFunction('loops', 'getLoopState')();
        await w.settingsManager.updateSetting('moduleSettings.menuPanel.skipMenu', false, { persist: false });
        // While `held` is a list, what a game's page says waits in it.
        let held = null;
        w.addEventListener('message', (e) => {
            if (!held || !e.source || e.source === w) return;
            e.stopImmediatePropagation();
            held.push({ data: e.data, origin: e.origin, source: e.source });
        }, true);
        const letGo = () => { const all = held; held = null; for (const m of all) w.dispatchEvent(new w.MessageEvent('message', m)); };
        let told = [];
        w.eventBus.subscribe('substrate:resourceDelta', (d) => told.push(d), 'tests');

        for (const [name, game] of Object.entries(LATE)) {
            const rules = await fetched(game.world);
            const room = Object.entries(rules.preset_sidecars['1']).find(([, e]) => e.substrate === game.substrate)[0];
            for (const from of ['Menu', 'region_0_0']) if (from !== room) rules.regions['1'][from]?.exits?.push({ name: 'Direct', connected_region: room, access_rule: { rule: 'True_' } });
            const [out] = rules.regions['1'][room].exits;
            w.eventBus.publish('files:jsonLoaded', { jsonData: rules, selectedPlayerId: '1', sourceName: 'late-report-of-the-old-loop' }, 'tests');
            w.panelManager.ensurePanel(game.panel);
            const page = () => w.document.querySelector(game.frame)?.contentWindow;
            if (!await wait(`${name}: the world and the game are there`, () => w.stateManagerProxy.getStaticData()?.regions?.get(room)?.exits && page()?.document && game.up(page()))) return;
            await quiet(1500);
            for (const on of [true, false]) {
                const when = `${name}, Loop mode ${on ? 'on' : 'off'}`;
                gs.setLoopModeActive(on);
                await quiet(300);
                L.stopProcessing();
                L.clearQueue({ newLoop: false });
                if (on) {
                    const start = gs.getCurrentRegion();
                    if (start !== room) gs.updatePath(room, 'Direct', start);
                    gs.updatePath(out.connected_region, out.name, room); // the room is played only when the queue leaves it again
                    L.setAllBlockModes('manual');
                    L._resetLoop();
                    await quiet(300);
                    L.startProcessing();
                    await quiet(500);
                }
                if (gs.getCurrentRegion() !== room) w.eventDispatcher.publish('tests', 'user:regionMove', { sourceRegion: gs.getCurrentRegion(), targetRegion: room, exitName: 'Direct', source: 'tests' }, { initialTarget: 'bottom' });
                if (!await wait(`${when}: the player is in the game's room`, () => gs.getCurrentRegion() === room)) return;
                await quiet(1000);
                gs.gainMana(5000);
                w.eventBus.publish('ui:activatePanel', { panelId: game.panel }, 'tests');
                told = [];
                game.play(page());
                if (!await wait(`${when}: the game plays and its mana is paid`, () => told.some((d) => d.amount < 0))) return;
                w.panelManager.ensurePanel('menuPanel');
                const button = await tc.pollForValue(() => w.document.querySelector('#menu-panel-restart'), 'Restart', 8000, 25);
                held = [];
                await tc.pollForCondition(() => held.some((m) => JSON.stringify(m.data).includes('substrate:resourceDelta')), 'a report waits', 8000, 10);
                told = [];
                const loop = gs.getLoopResetCount();
                button.click();
                const full = gs.getCurrentMana();
                await quiet(300);
                letGo();
                const late = told.filter((d) => Number(d.hostResetCount) === loop && d.amount < 0);
                const sum = late.reduce((n, d) => n + d.amount, 0);
                tc.reportCondition(`${when}: reports came late, over ${sum} mana`, sum < 0);
                if (on) {
                    tc.assertEqual(`${when}: Restart began a loop, its pool is full`, `${loop + 1} ${gs.maxMana}`, `${gs.getLoopResetCount()} ${full}`);
                    tc.assertEqual(`${when}: the late reports are not charged to it`, full, gs.getCurrentMana());
                } else {
                    tc.assertEqual(`${when}: no new loop`, loop, gs.getLoopResetCount());
                    tc.reportCondition(`${when}: the late reports are paid (${full} to ${gs.getCurrentMana()})`, Math.abs(gs.getCurrentMana() - full - told.reduce((n, d) => n + d.amount, 0)) < 1e-6);
                }
            }
        }
    }, { prepare: emptyRuns });
    return tc.getOverallResult();
}

async function normalAfterOwn(tc) {
    await withChildApp(tc, 'mode=default&reset=true&layoutPreset=full', settled, async (w) => {
        const wait = async (what, cond) => { const ok = !!await tc.pollForCondition(cond, what, 20000, 50); tc.reportCondition(what, ok); return ok; };
        for (const name of ['files:jsonLoaded', 'substrate:itemGrant']) w.eventBus.registerPublisher(name, 'tests');
        await w.settingsManager.updateSetting('moduleSettings.menuPanel.skipMenu', false, { persist: false });
        const [own, other, normal] = await Promise.all([JTA_DATASETTEST_PRESET_PATH, PRESET('jta_schedule_test'), PRESET('jta_locations_test')].map(fetched));
        // A second way out of Menu: the player waits there, outside the zone.
        for (const rules of [own, other, normal]) { const exits = rules.regions['1'].Menu.exits; exits.push({ ...exits[0], name: 'Second', connected_region: Object.keys(rules.preset_sidecars['1']).at(-1) }); }
        const contentOf = (rules) => Object.values(rules.preset_sidecars['1']).map((e) => e.playable_payload?.jta_dataset).find(Boolean) ?? null;
        const game = () => w.document.querySelector('iframe.jtasw-iframe')?.contentWindow;
        const at = () => w.centralRegistry.getPublicFunction('gameState', 'getState')().getCurrentRegion();
        let hears = false;
        w.eventBus.subscribe('iframe:appReady', (d) => { hears ||= d?.iframeId === 'jtaSubstrateWrapper'; }, 'tests');
        let loads = 0;
        w.eventBus.subscribe('stateManager:rulesLoaded', () => { loads += 1; }, 'tests');
        w.panelManager.ensurePanel('jtaSubstrateWrapperPanel');
        if (!await wait('the game is there', () => hears && typeof game()?.getLoadedDatasetId === 'function')) return;
        const has = () => game().getLoadedDatasetId() ?? 'normal';
        const tasks = () => game().getFullState().tasks.filter((t) => t.id < 10000).map((t) => t.name).join(', ');
        const bag = (item) => { const type = game().getAllItems().find((i) => i.name === item)?.type; return type === undefined ? null : game().getFullState().items.find((i) => i.type === type)?.count ?? 0; };
        const enter = async (rules, before = () => {}) => {
            const seen = loads;
            w.eventBus.publish('files:jsonLoaded', { jsonData: structuredClone(rules), selectedPlayerId: '1', sourceName: 'normal-world-after-own-content' }, 'tests');
            const zone = Object.entries(rules.preset_sidecars['1']).find(([, e]) => e.substrate === 'jta')[0];
            await wait('the world is loaded, the player is outside', () => loads > seen && w.stateManagerProxy.getStaticData()?.regions?.has(zone) && at() === 'Menu');
            await quiet(700);
            before();
            await quiet(300);
            w.eventDispatcher.publish('tests', 'user:regionMove', { sourceRegion: at(), targetRegion: zone, exitName: rules.regions['1'].Menu.exits[0].name, fromLoop: true }, { initialTarget: 'bottom' });
            await wait(`the player is in ${zone}`, () => at() === zone);
            await quiet(700);
        };
        const NORMAL = 'normal';
        await enter(normal);
        const [first, food] = [tasks(), bag('Food')];
        tc.assertEqual('a normal world: the normal content', NORMAL, has());
        for (const [what, rules] of [['own content', own], ['other own content', other]]) {
            await enter(rules);
            tc.assertEqual(`a world with ${what}: the game has it`, contentOf(rules).dataset_id, has());
            tc.reportCondition(`its tasks are not the normal ones (${tasks().slice(0, 60)})`, tasks() !== first);
            const had = bag('Food');
            await enter(normal, () => w.eventBus.publish('substrate:itemGrant', { to: 'jta', from: 'maze', itemType: 'Food', count: 3 }, 'tests'));
            tc.assertEqual(`the normal world after ${what}: the normal content and tasks`, `${NORMAL} | ${first}`, `${has()} | ${tasks()}`);
            tc.log(`Food: ${food} at first, ${had} in the world before, ${bag('Food')} now`);
            tc.reportCondition('the gift given before the entry is in the bag', bag('Food') >= 3);
        }
        // By hand: the panel's own button opens a file dialog, which a row can't answer; the game's own import is called.
        tc.assertEqual('content is imported by hand', true, game().loadGameData(contentOf(other)).ok === true);
        await enter(normal);
        tc.assertEqual('it stays in the next normal world', contentOf(other).dataset_id, has());
    }, { prepare: emptyRuns });
    return tc.getOverallResult();
}

async function tabletCards(tc) {
    const ready = (w) => Boolean(w.panelManager?.mobileLayout?.activePanel && settled(w));
    await withChildApp(tc, `layout=mobile&mode=default&reset=true&layoutPreset=default&rules=${encodeURIComponent(PRESET('alttp'))}`, ready, async (w) => {
        const wait = async (what, cond) => tc.reportCondition(what, !!await tc.pollForCondition(cond, what, 20000, 50));
        let switched = 0;
        const touch = (rules) => { for (const rule of rules) { if (rule.media?.mediaText.includes('(pointer: coarse)')) { rule.media.mediaText = rule.media.mediaText.replace(/ and \(pointer: coarse\)/, ''); switched += 1; } if (rule.styleSheet) touch(rule.styleSheet.cssRules); } };
        for (const sheet of w.document.styleSheets) { try { touch(sheet.cssRules); } catch { /* a sheet of another origin */ } }
        tc.reportCondition(`the tablet's rules hold in this copy (${switched})`, switched > 0);
        await w.settingsManager.updateSetting('moduleSettings.discovery.enableDiscoveryMode', false, { persist: false });
        for (const [panel, grid] of [['exitsPanel', '#exits-grid'], ['locationsPanel', '#locations-grid']]) {
            w.panelManager.ensurePanel(panel);
            const cards = () => [...w.document.querySelectorAll(`${grid} > *`)].filter((c) => c.offsetHeight > 0);
            await wait(`${panel}: cards with nested rules are shown`, () => cards().length > 50 && !!w.document.querySelector(`${grid} .logic-node .logic-node`));
            const out = cards().map((card) => {
                const [edge, text] = [card.getBoundingClientRect(), w.document.createRange()];
                text.selectNodeContents(card);
                return Math.max(...[...text.getClientRects()].map((q) => Math.round(Math.max(q.right - edge.right, q.bottom - edge.bottom))));
            });
            tc.assertEqual(`${panel}: four columns`, 4, w.getComputedStyle(w.document.querySelector(grid)).gridTemplateColumns.split(' ').length);
            tc.reportCondition(`${panel}: ${out.length} cards, the text of ${out.filter((n) => n > 0).length} goes out of the card (by up to ${Math.max(...out)} px)`, out.every((n) => n <= 0));
        }
    }, { width: 1024, height: 768, mobile: true });
    return tc.getOverallResult();
}

/** Two worlds that begin in a place of their own, with many ways out and with one. (Worlds that begin in "Menu": `menu-exit-into-the-queue`, `apworld-menu-hub-restart-...`.) */
async function menuOnlyByName(tc) {
    for (const game of ['witness', 'cvcotm']) {
        const ready = (w) => Boolean(settled(w) && w.centralRegistry?.getPublicFunction('gameState', 'getState')?.()?.getCurrentRegion() && w.document.querySelector('.menu-panel-title'));
        await withChildApp(tc, `mode=default&reset=true&layoutPreset=full&rules=${encodeURIComponent(PRESET(game))}`, ready, async (w) => {
            const fn = (module, name) => w.centralRegistry.getPublicFunction(module, name)();
            const [gs, L] = [fn('gameState', 'getState'), fn('loops', 'getLoopState')];
            const start = (await fetched(PRESET(game))).start_regions['1'].default[0];
            const texts = (selector) => [...w.document.querySelectorAll(selector)].map((x) => x.textContent.trim());
            const inFront = () => texts('.lm_tab.lm_active').includes('Menu');
            await tc.pollForCondition(() => gs.getCurrentRegion() !== null && w.stateManagerProxy.getStaticData()?.regions?.has(start), `${game} is loaded`, 20000, 50);
            await quiet(1000); // the hop and the panel's own raise come with the load
            tc.reportCondition(`${game}: premise, the start is "${start}", not "Menu"`, start !== 'Menu');
            tc.assertEqual(`${game}: the player is at the start, the Menu panel is not in front`, `${start} false`, `${gs.getCurrentRegion()} ${inFront()}`);
            tc.assertEqual(`${game}: the panel says there is no menu, and lists no way out`, `This game has no menu. It begins in ${start}. Restart takes you back there. | 0`,
                `${texts('.menu-panel-instructions').join()} | ${texts('.menu-panel-exit-button').length}`);

            w.panelManager.ensurePanel('loopsPanel');
            const accept = await tc.pollForValue(() => w.document.querySelector('#loop-ui-accept-defaults'), 'Accept Defaults', 8000, 25);
            accept?.click();
            tc.reportCondition(`${game}: Loop mode is on`, !!await tc.pollForCondition(() => gs.isLoopModeActive, 'Loop mode on', 10000, 25));
            const price = L.costDataManager.getCostData().defaultRegionCost;
            const label = await tc.pollForValue(() => texts('.region-exits-list .compact-item-cost')[0], 'the price of an exit', 8000, 25);
            tc.assertEqual(`${game}: the Loops panel's price for leaving the start`, price.toFixed(1), label);
            const exit = w.stateManagerProxy.getStaticData().regions.get(start).exits.find((e) => e.connected_region);
            L.setAutoRestartQueue(false);
            L.setGameSpeed(1000);
            const full = gs.getCurrentMana();
            gs.updatePath(exit.connected_region, exit.name, start);
            L.startProcessing();
            await tc.pollForCondition(() => gs.getCurrentRegion() === exit.connected_region, 'the queue leaves the start', 8000, 25);
            tc.assertEqual(`${game}: leaving it is paid`, `${exit.connected_region} ${price}`, `${gs.getCurrentRegion()} ${Math.round((full - gs.getCurrentMana()) * 1e6) / 1e6}`);
            L.stopProcessing();
            w.panelManager.ensurePanel('menuPanel');
            w.document.querySelector('#menu-panel-restart')?.click();
            tc.reportCondition(`${game}: Restart goes to ${start}`, !!await tc.pollForCondition(() => gs.getCurrentRegion() === start, 'back at the start', 5000, 25));
        });
    }
    return tc.getOverallResult();
}

const row = (id, name, description, testFunction) => registerTest({ id, name, description, testFunction, category: CATEGORY, enabled: false });
row('show-all-exit-goes-through', 'Exits panel: "Go through it now" goes through with "Show All" ticked, also after a reload',
    'A second copy of the app with a generated maze world, Loop mode off. A link ticks "Show All". The exit in the Regions panel then shows the room and moves nobody; the card in the Exits panel takes the player through, before and after a reload.', exitGoesThrough);
row('menu-exit-into-the-queue', 'Menu panel in Loop mode: an exit goes into the queue, and nobody moves',
    'A committed world with two exits out of the start. Each press adds the way to the Loops queue and says so; Start takes the player there. With Loop mode off a press takes the player there at once.', menuExit);
row('menu-only-when-called-menu', 'Menu panel: a game that begins in a place of its own has no menu',
    'A second copy of the app with The Witness, then Circle of the Moon: the player stays in the game\'s first place, the Menu panel stays behind and says that there is no menu, and in Loop mode leaving that place costs mana.', menuOnlyByName);
row('gift-in-a-dataset-world', 'Journey to Ascension: a gift arrives in a world with its own item names',
    'A second copy of the app with a committed world of its own item names, loaded from its file. An item another game sends is in the game\'s bag once, given before the first entry and in the zone.', giftInADatasetWorld);
row('phone-cards-and-bar', 'Phone: cards fit the list and their text, the XP bar stays in its box',
    'A second copy of the app, 390 px wide, with a generated maze world whose exits have long names: every card of Exits and Locations holds its text and fits the list, the columns\' control isn\'t shown, and the XP bar in the Loops panel ends inside its region.', phone);
row('late-report-of-the-old-loop', 'Restart: mana the game reports late is not charged to the new loop',
    'A second copy of the app with Idle Loops, then Journey to Ascension. What the game says is held back across a press of Restart. The new loop keeps its full pool; with Loop mode off no loop begins and the late report is paid.', lateReport);
row('normal-world-after-own-content', 'Journey to Ascension: a normal world after one with its own content has the normal content',
    'A second copy of the app. Two worlds with content of their own, each followed by a normal world: tasks and items are the normal ones and a gift given before the entry arrives. Content imported by hand stays.', normalAfterOwn);
row('tablet-cards', 'Tablet held sideways: the text of Locations and Exits stays in its cards',
    'A second copy of the app, 1024 x 768, with A Link to the Past. Four columns, and no text goes out of its card. The row turns the touch screen condition of the style sheet on by itself.', tabletCards);
