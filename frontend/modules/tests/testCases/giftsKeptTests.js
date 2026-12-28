/**
 * In-app: an item that one game gives another is kept until the game's page is there (⚖ the maintainer 2026-12-28). A second copy
 * of the app in the small layout, whose games have no page until their panel is opened. A maze world whose third room is Idle
 * Loops or Journey to Ascension; the row sends the gifts by the event a maze's item tile and a game's award use.
 *
 *   gift-while-the-page-is-away — never opened: two givers, three gifts, in the bag once each after the entry. Then the panel's tab
 *     is closed by a click, a gift comes, the panel is opened: it is there once, and so is one given outside just before a closing.
 *     Journey to Ascension has saved it by the next closing. After a new loop with the panel closed only that loop's gift is there.
 *   gift-in-a-new-loop — the page is there, the room closed: the gift of each new loop is in the bag once. One that waits at a new
 *     loop is lost.
 */
import { registerTest } from '../testRegistry.js';
import { withChildApp } from './panelOpenOnDemandTests.js';

const WORLD = './presets/omsi_substrate_test/AP_14089154938208861744/AP_14089154938208861744_rules.json';
const ROOM = 'region_1_1';
const OUTSIDE = 'region_0_0';
const JTA_ROOM = { jtaZone: 0, manaEnabled: true, fogEnabled: true };
const GAMES = {
    'Idle Loops': {
        to: 'omsi', item: 'gold', other: 'herbs', panel: 'omsiSubstrateWrapperPanel', frame: 'iframe.omsisw-iframe', page: 'omsiSubstrateWrapper',
        bag: (g, name) => g.eval(`resources.${name}`),
    },
    'Journey to Ascension': {
        to: 'jta', item: 'Food', other: 'Food', panel: 'jtaSubstrateWrapperPanel', frame: 'iframe.jtasw-iframe', page: 'jtaSubstrateWrapper', saves: true,
        bag: (g, name) => { const { type } = g.getAllItems().find((i) => i.name === name); return g.getFullState().items.find((i) => i.type === type)?.count ?? 0; },
    },
};
const quiet = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Through with its own first world: a load before it would be replaced by it. */
const settled = (w) => Boolean(w.moduleManagerApi && w.panelManager && w.settingsManager && w.eventBus?.getStickyRecord?.('stateManager:rulesLoaded') && w.stateManagerProxy?.getStaticData?.());
const noRuns = (store) => Object.keys(store).filter((k) => k.startsWith('incrementalGameSave_substrate') || k === 'idleLoops_substrate').forEach((k) => store.removeItem(k));

/** `play(name, rig)` for each of the two games, in one copy of the app. */
const inSmallApp = (play) => async (tc) => {
    await withChildApp(tc, 'mode=default&reset=true&layoutPreset=default', settled, async (w) => {
        const wait = async (what, cond) => { const ok = !!await tc.pollForCondition(cond, what, 20000, 25); tc.reportCondition(what, ok); return ok; };
        for (const name of ['files:jsonLoaded', 'substrate:itemGrant']) w.eventBus.registerPublisher(name, 'tests');
        await w.settingsManager.updateSetting('moduleSettings.menuPanel.skipMenu', false, { persist: false });
        const gs = w.centralRegistry.getPublicFunction('gameState', 'getState')();
        const L = w.centralRegistry.getPublicFunction('loops', 'getLoopState')();
        const ready = {};
        let loads = 0;
        w.eventBus.subscribe('iframe:appReady', (d) => { ready[d?.iframeId] = (ready[d?.iframeId] ?? 0) + 1; }, 'tests');
        w.eventBus.subscribe('stateManager:rulesLoaded', () => { loads += 1; }, 'tests');
        const rules = await (await fetch(WORLD)).json();
        for (const [name, game] of Object.entries(GAMES)) {
            const world = structuredClone(rules);
            const rooms = world.preset_sidecars['1'];
            if (game.to === 'jta') rooms[ROOM] = { ...rooms[ROOM], substrate: 'jta', playable_payload: { ...JTA_ROOM, exits: rooms[ROOM].playable_payload.exits } };
            for (const from of ['Menu', OUTSIDE]) world.regions['1'][from]?.exits?.push({ name: 'Direct', connected_region: ROOM, access_rule: { rule: 'True_' } });
            const page = () => w.document.querySelector(game.frame)?.contentWindow;
            const go = (to) => w.eventDispatcher.publish('tests', 'user:regionMove', { sourceRegion: gs.getCurrentRegion(), targetRegion: to, exitName: 'Direct', fromLoop: true, source: 'tests' }, { initialTarget: 'bottom' });
            const rig = {
                tc, wait, game, page,
                bag: (item = game.item) => { try { return game.bag(page(), item); } catch { return null; } },
                give: (count, item = game.item, from = 'maze') => w.eventBus.publish('substrate:itemGrant', { to: game.to, from, itemType: item, count }, 'tests'),
                load: async () => {
                    const seen = loads;
                    w.eventBus.publish('files:jsonLoaded', { jsonData: structuredClone(world), selectedPlayerId: '1', sourceName: 'gifts-kept' }, 'tests');
                    await wait(`${name}: the world is loaded, the player is outside`, () => loads > seen && w.stateManagerProxy.getStaticData()?.regions?.get(ROOM) && gs.getCurrentRegion() !== ROOM);
                    await quiet(700);
                    gs.setLoopModeActive(true);
                    L.setAutoRestartQueue(false);
                },
                open: async () => {
                    const seen = ready[game.page] ?? 0;
                    w.panelManager.ensurePanel(game.panel);
                    await wait(`${name}: the panel is opened and its page is up`, () => (ready[game.page] ?? 0) > seen);
                    await quiet(700);
                },
                close: async () => {
                    const stack = page().frameElement.closest('.lm_stack');
                    stack.querySelector('.lm_tab.lm_active .lm_close_tab').click();
                    await wait(`${name}: a click on the tab's x closes the panel, the page is gone`, () => !page());
                },
                enter: async () => { go(ROOM); await wait(`${name}: the player is in the room`, () => gs.getCurrentRegion() === ROOM); },
                leave: async () => { go(OUTSIDE); await wait(`${name}: the player is outside`, () => gs.getCurrentRegion() === OUTSIDE); await quiet(200); },
                newLoop: async () => { const loop = gs.getLoopResetCount(); L._resetLoop(); await wait(`${name}: a new loop`, () => gs.getLoopResetCount() === loop + 1 && gs.getCurrentRegion() !== ROOM); await quiet(200); },
                /** It gets there, and it stays at that. */
                holds: async (what, count, item) => { await tc.pollForCondition(() => rig.bag(item) === count, what, 8000, 25); await quiet(500); tc.assertEqual(`${name}: ${what}`, count, rig.bag(item)); },
            };
            await rig.load();
            await play(name, rig);
        }
    }, { prepare: noRuns });
    return tc.getOverallResult();
};

const away = inSmallApp(async (name, { tc, game, page, give, open, close, enter, leave, newLoop, holds }) => {
    tc.reportCondition(`${name}: its panel was never opened`, !page());
    give(1); give(2, game.other, 'action_nodes'); give(4);
    await enter();
    if (!page()) await open();
    if (game.other === game.item) await holds('three gifts of two givers are in the bag once each', 7);
    else { await holds('two gifts of one giver are in the bag once each', 5); await holds('and the one of the other', 2, game.other); }

    await leave();
    await newLoop();
    await close();
    give(3);
    await open();
    await enter();
    await holds('given while the panel was closed: there once', 3);
    await leave();
    await newLoop();
    give(2);
    await close();
    await open();
    await enter();
    await holds('given outside, then closed and opened: there once', 2);
    if (game.saves) {
        await close();
        await open();
        await holds('received in the room, then closed and opened: the game had saved it', 2);
    }
    await leave();
    await close();
    await newLoop();
    give(3);
    await open();
    await enter();
    await holds('a new loop while the panel was closed: only the gift of that loop is there', 3);
});

const newLoops = inSmallApp(async (name, { load, open, enter, leave, newLoop, give, holds }) => {
    await open();
    await load(); // the page is there before the world
    give(3);
    await enter();
    await holds('the first room of a world: the gift given before is there', 3);
    for (const count of [2, 5]) {
        await leave();
        await newLoop();
        give(count);
        await enter();
        await holds(`a new loop: only its own gift of ${count} is there`, count);
    }
    await leave();
    await newLoop();
    give(4);
    await newLoop();
    await enter();
    await holds('one that waited at a new loop is lost', 0);
});

const row = (id, name, description, testFunction) => registerTest({ id, name, description, testFunction, category: 'Small repairs', enabled: false });
row('gift-while-the-page-is-away', 'A gift between games waits until the game\'s page is there',
    'A second copy of the app in the small layout, Idle Loops and then Journey to Ascension. Gifts of two givers before the panel was ever opened, one while it is closed again and one just before a closing: each is in the game\'s bag once, and none of them in the next loop.', away);
row('gift-in-a-new-loop', 'A gift between games given before the room is entered, in every loop',
    'A second copy of the app, Idle Loops and then Journey to Ascension, their page there from before the world. The gift given outside is in the bag once after the entry, in the first loop and in later ones; one that waited at a new loop is lost.', newLoops);
