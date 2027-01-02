/**
 * The Bot opens the panel of a room's game before its first walk there (⚖ the maintainer 2027-01-02), and that game stays behind
 * the panel in front while the Bot walks. Real: the bot, its module's receivers, the gameState module, the Loops module's answer
 * to a game that asks for the front, on the app's event bus. The games and the panels are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { setPanelOpener } from '../../app/core/panelOpener.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { register as registerLoops } from '../loops/index.js';
import loopState from '../loops/loopStateSingleton.js';
import { initialize, register, setActivePanel } from './index.js';
import { PlaybackBotUI } from './playbackBotUI.js';

// A room's game: `hall` has its controller from its module's start and plays in its panel's page; `cave` makes one with its panel.
const ROOMS = { One: 'cave', Two: 'cave', Three: 'hall', Four: 'cave' };
const WAYS = { One: 'Two', Two: 'Three', Three: 'Four' };
const TYPE = { cave: 'cavePanel', hall: 'hallPanel' };

let bot, here, orders, opened, tabs, live, answer, front, phone, loop, checked, receivers, offs, cleanup;
const tick = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
const publish = (event, data) => { eventBus.registerPublisher(event, 'test'); eventBus.publish(event, data, 'test'); };

/** A panel as the two layouts give it: Golden Layout's container has `on`, the phone's is the element. */
function makePanel(type) {
    const shown = [];
    const panel = { show: () => { front = type; for (const fn of [...shown]) fn(); } };
    if (phone) panel.addEventListener = (event, fn) => { if (event === 'show') shown.push(fn); };
    else panel.on = (event, fn) => { if (event === 'show') shown.push(fn); };
    live.set(type, panel);
    tabs.add(type);
    return panel;
}
/** As the two layouts open one without focus: it is shown for a moment, then the panel in front is put back. */
function openPanel(type, { focus = true } = {}) {
    const before = front, panel = live.get(type) ?? makePanel(type);
    tabs.add(type);
    panel.show();
    publish('ui:panelReady', { panelId: type });
    if (!focus) front = before;
    return panel;
}
const byHand = (type) => openPanel(type);
const close = (type) => { tabs.delete(type); if (!phone) live.delete(type); publish('ui:panelManuallyClosed', { moduleId: type.replace('Panel', '') }); };
const open = { ok: async (type, opts) => { await Promise.resolve(); return openPanel(type, opts); }, never: () => new Promise(() => {}), refused: async () => { throw new Error('switched off'); } };

/** `user:regionMove` as the app plays it: the bot's receiver first, which passes it on; the region; the room's game asks for the front. */
const move = (to) => receivers.get('user:regionMove')({ sourceRegion: here, targetRegion: to, exitName: `to ${to}` });
const check = (name) => { checked.push(name); receivers.get('user:locationCheck')({ locationName: name }); };
const land = async (to) => { move(to); await tick(); };

beforeEach(async () => {
    vi.stubGlobal('Worker', class { postMessage() {} terminate() {} addEventListener() {} });
    for (const m of ['log', 'info', 'warn', 'error']) vi.spyOn(console, m).mockImplementation(() => {});
    [here, orders, opened, tabs, live, answer, front, phone, loop, checked, receivers, offs] = ['One', [], [], new Set(), new Map(), 'ok', 'botPanel', false, false, [], new Map(), []];
    substrateRegistry.clear();
    for (const id of ['cave', 'hall']) {
        const controller = { walkTo: (t) => { orders.push(`${id}: ${t.name}`); }, play: () => orders.push('play'), instant: () => orders.push('instant'),
            stop() {}, step: () => orders.push('step'), reset() {}, setRate() {}, ...(id === 'hall' ? { needsPanel: () => true } : {}) };
        substrateRegistry.register({ id, label: id, panelComponentType: TYPE[id], loadRegionEvent: `${id}:load`, getPlaybackController: () => (id === 'hall' || live.has(TYPE[id]) ? controller : null) });
        centralRegistry.panelComponents.set(TYPE[id], { moduleId: id, moduleInfo: { title: id } });
    }
    vi.spyOn(centralRegistry, 'getComponentTypeForModule').mockImplementation((id) => TYPE[id] ?? null);
    setPanelOpener({
        hasPanel: (t) => tabs.has(t), hasPanelInstance: (t) => live.has(t),
        ensurePanel: (t, opts) => { opened.push(opts?.focus === false ? t : `${t} (focused)`); return open[answer](t, opts); },
    });
    const fns = (module, name, fn) => { centralRegistry.publicFunctions.get(module)?.delete(name); centralRegistry.registerPublicFunction(module, name, fn); };
    const api = { registerPublicFunction: fns, registerDispatcherReceiver: (_m, event, fn) => receivers.set(event, fn) };
    const any = new Proxy(api, { get: (t, k) => t[k] ?? (() => {}) });
    vi.stubGlobal('document', { createElement: () => ({}), head: { appendChild() {} } });   // their style sheets
    registerLoops(any);
    receivers.clear();
    register(any);
    vi.stubGlobal('document', undefined);
    loopState.autoOpenGames = true;
    cleanup = await initialize('playbackBot', 0, {
        getEventBus: () => ({ publish, subscribe: (e, fn) => { eventBus.subscribe(e, fn, 'test'); offs.push([e, fn]); }, unsubscribe: (e, fn) => eventBus.unsubscribe(e, fn, 'test') }),
        getDispatcher: () => ({ publishToNextModule: (_m, event, data) => {
            if (event !== 'user:regionMove') return;
            here = data.targetRegion;
            const type = TYPE[ROOMS[here]];   // the room loads at once, inside the move
            if (!centralRegistry.getPublicFunction('loops', 'isFocusLocked')() && tabs.has(type)) live.get(type).show();
        } }),
    });
    const regions = new Map(Object.keys(ROOMS).map((name) => [name, { name, locations: [{ name: `${name} chest`, id: 1 }], exits: WAYS[name] ? [{ name: `to ${WAYS[name]}`, connected_region: WAYS[name] }] : [] }]));
    const names = Object.keys(ROOMS);
    bot = new PlaybackBotUI({
        getSphereData: () => names.map((r, i) => ({ sphereIndex: 0, fractionalIndex: i + 1, locations: [`${r} chest`] })),
        getStaticData: () => ({ regions, playerId: '1' }),
        getRulesJson: () => ({ preset_sidecars: { 1: Object.fromEntries(names.map((r) => [r, { substrate: ROOMS[r] }])) } }),
        pathFinder: { findPathWithExits: (from, to) => { const steps = [{ region: from, exitUsed: null }]; for (let at = from; at !== to && WAYS[at]; at = WAYS[at]) steps.push({ region: WAYS[at], exitUsed: `to ${WAYS[at]}` }); return { steps, length: steps.length - 1 }; }, findPath: () => [] },
        stateManagerProxy: { pingWorker: async () => {}, getLatestStateSnapshot: () => ({ inventory: {}, checkedLocations: [...checked], regionReachability: {} }) },
        getCurrentRegion: () => here, isLoopModeActive: () => loop, loopRunnerDeps: {},
    });
    setActivePanel({ getBot: () => bot });
    bot.onRegionMove({ targetRegion: here });
});
afterEach(() => {
    cleanup?.();
    for (const [e, fn] of offs) eventBus.unsubscribe(e, fn, 'test');
    setActivePanel(null);
    setPanelOpener(null);
    substrateRegistry.clear();
    for (const type of Object.values(TYPE)) centralRegistry.panelComponents.delete(type);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});
const play = async () => { void bot.play(); await tick(); };

describe('the panel is opened before the first walk', () => {
    it.each([['Play', () => bot.play(), ['cave: One chest', 'play']], ['Instant', () => bot.instant(), ['cave: One chest', 'instant']], ['a Step', () => bot.step(), ['cave: One chest', 'play']]])(
        '%s: opened without focus, and the walk goes out once, with its clock', async (_way, start, expected) => {
            void start();
            await tick();
            expect([opened, orders, front]).toEqual([['cavePanel'], expected, 'botPanel']);
        });

    it('each kind of room opens its own, at its first room; a game whose controller is there without its panel too', async () => {
        await play();
        check('One chest'); await tick();
        await land('Two');
        check('Two chest'); await tick();
        await land('Three');
        expect(opened).toEqual(['cavePanel', 'hallPanel']);
        expect(orders.at(-2)).toBe('hall: Three chest');
    });

    it('an open panel, one without a tab whose game lives on, and Loop mode: nothing is opened', async () => {
        byHand('cavePanel');
        await play();
        bot.stop();
        tabs.clear();
        bot.reset();
        orders.length = 0;
        bot.onRegionMove({ targetRegion: here });
        await play();
        expect([opened, orders[0]]).toEqual([[], 'cave: One chest']);
        bot.stop();
        live.clear();
        vi.spyOn(bot, '_playLoops').mockImplementation(() => {});
        loop = true;
        await play();
        expect(opened).toEqual([]);
    });

    it('closed by the player: not opened again; opened by hand, the walk goes out', async () => {
        byHand('cavePanel');
        close('cavePanel');
        await play();
        expect([opened, orders]).toEqual([[], []]);
        byHand('cavePanel');
        await tick();
        expect([opened, orders]).toEqual([[], ['cave: One chest', 'play']]);
    });

    it('refused: asked once; the bot goes on once the panel is there', async () => {
        answer = 'refused';
        await play();
        bot.stop();
        await play();
        expect([opened, orders]).toEqual([['cavePanel'], []]);
        byHand('cavePanel');
        await tick();
        expect(orders).toEqual(['cave: One chest', 'play']);
    });

    it.each([['Stop', () => bot.stop()], ['a new world', () => bot.reset()], ['a move by hand', () => move('Three')]])('%s while it opens: that walk does not go out', async (_what, meanwhile) => {
        let ready;
        open.later = (type, opts) => new Promise((done) => { ready = () => done(openPanel(type, opts)); });
        answer = 'later';
        void bot.play();
        await tick();
        meanwhile();
        answer = 'never';
        ready();
        await tick();
        expect(orders.filter((o) => o.startsWith('cave'))).toEqual([]);
    });

    it('Stop and Play while it opens: the walk goes out once', async () => {
        // As Golden Layout's: the tab is there at once, the game in it (and with it the controller) only later.
        answer = 'later';
        let ready;
        open.later = (type, opts) => { tabs.add(type); return new Promise((done) => { ready = () => done(openPanel(type, opts)); }); };
        await play();
        bot.stop();
        await play();
        expect(orders).toEqual([]);
        ready();
        await tick();
        expect([opened, orders, front]).toEqual([['cavePanel'], ['cave: One chest', 'play'], 'botPanel']);
    });
});

describe.each([['desktop', false], ['phone', true]])('the game the bot opened stays behind while the bot walks (%s)', (_layout, onPhone) => {
    beforeEach(() => { phone = onPhone; });
    const opens = async () => { await play(); check('One chest'); await tick(); };

    it('at the first room load and at a later one', async () => {
        await opens();
        await land('Two');
        expect(front).toBe('botPanel');
        check('Two chest'); await tick();
        await land('Three');
        check('Three chest'); await tick();
        await land('Four');
        expect([opened, front]).toEqual([['cavePanel', 'hallPanel'], 'botPanel']);
    });

    it('shown by the player: from then on it comes forward', async () => {
        await opens();
        live.get('cavePanel').show();
        front = 'botPanel';
        await land('Two');
        expect(front).toBe('cavePanel');
    });

    it('closed and opened by the player, or open before Play: it comes forward', async () => {
        await opens();
        close('cavePanel');
        byHand('cavePanel');
        front = 'botPanel';
        await land('Two');
        expect(front).toBe('cavePanel');
    });

    it('open before Play: it comes forward', async () => {
        byHand('cavePanel');
        front = 'botPanel';
        await opens();
        await land('Two');
        expect([opened, front]).toEqual([[], 'cavePanel']);
    });

    it('a move by hand after Stop: it comes forward', async () => {
        await opens();
        bot.stop();
        await land('Two');
        expect(front).toBe('cavePanel');
    });

    it('a Step holds it back until its own check is made', async () => {
        void bot.step();
        await tick();
        expect(bot.holdsGameBack()).toBe(true);
        check('One chest');
        expect(bot.holdsGameBack()).toBe(false);
    });

    it('at the end of the run a move by hand brings it forward', async () => {
        checked.push('Two chest', 'Three chest', 'Four chest');
        await opens();
        expect(bot.getStatus()).toMatch(/^finished/);
        await land('Two');
        expect(front).toBe('cavePanel');
    });

    it('Loop mode: the bot says nothing; "Auto-open games" off: nothing comes forward, as before', async () => {
        await opens();
        loop = true;
        expect(bot.holdsGameBack()).toBe(false);
        loop = false;
        bot.stop();
        loopState.autoOpenGames = false;
        await land('Two');
        expect(front).toBe('botPanel');
    });
});
