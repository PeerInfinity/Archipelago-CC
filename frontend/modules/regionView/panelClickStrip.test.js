/**
 * PANEL-CLICKS-1: the Locations and Exits panels' own click settings, over the REAL panels' click handlers. Untouched, a
 * click sends exactly the event it always sent (the whole payload is compared).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FakeElement } from '../procgenCore/fakeEditorDom.testkit.js';

const sent = [];
const dispatcher = { publish: (...args) => sent.push(args) };
const bus = { publish: (...a) => sent.push(['bus', ...a]), subscribe: () => () => {} };
vi.mock('../locations/index.js', () => ({ getDispatcher: () => dispatcher, getModuleEventBus: () => bus }));
vi.mock('../exits/index.js', () => ({ getExitsModuleDispatcher: () => dispatcher, getModuleEventBus: () => bus }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: { getLatestStateSnapshot: async () => ({}), getStaticData: () => null } }));

const CA = await import('./clickActions.js');
const UI = await import('./clickActionsUI.js');
const { mountPanelClickStrip, clickActionsKeyOf, defaultListClickActions } = await import('./panelClickStrip.js');
const { LocationUI } = await import('../locations/locationUI.js');
const { ExitUI } = await import('../exits/exitUI.js');
const { REGIONS_SCROLL_TO_ACTION } = await import('../regions/regionsClickActions.js');
const { STRIP } = UI;

/** The kit's element, with what a mount at the TOP of a panel needs. */
class El extends FakeElement {
    get firstChild() { return this.children[0] ?? null; }
    insertBefore(c, before) { c.parentNode = this; this.children.splice(this.children.indexOf(before), 0, c); return c; }
}
const doc = { createElement: (t) => new El(t) };
const press = (el) => el.dispatch('click');
const mounted = [];
const all = (n) => n.children.flatMap((c) => [c, ...all(c)]);
const one = (n, cls) => all(n).find((c) => c.className.split(' ').includes(cls));

function settingsOf(values = {}) {
    const stored = new Map(Object.entries(values));
    return { stored, getSetting: async (k, d) => (stored.has(k) ? stored.get(k) : d), updateSetting: async (k, v) => { stored.set(k, v); }, hasOverride: () => false };
}
async function mount(panelId, { settings = settingsOf(), queued = () => false } = {}) {
    const host = new El('div');
    host.appendChild(new El('p'));
    const handlers = {};
    const clicks = mountPanelClickStrip({ panelId, host, doc, settings, isQueued: queued,
        eventBus: { subscribe: (e, fn) => { handlers[e] = fn; return () => { delete handlers[e]; }; } } });
    mounted.push(clicks);
    await clicks.ready;
    return { clicks, host, settings, handlers, line: () => one(host, STRIP.summary).textContent, botLine: () => one(host, STRIP.bot) };
}
function locationsPanel(clicks, { discovery = false } = {}) {
    const p = Object.create(LocationUI.prototype);
    return Object.assign(p, { clicks, pendingLocations: new Set(), dispatcher, updateLocationDisplay() {}, isDiscoveryModeActive: discovery,
        discoverySettings: { disableLocationCheckUI: discovery } });
}
const exitsPanel = (clicks) => Object.assign(Object.create(ExitUI.prototype), { clicks });
const CARD = { name: 'Loc A', region: 'R' };
const EXIT = { name: 'x', region: 'R', connected_region: 'S', access_rule: { type: 'constant', value: true } };
const LOCATION_EVENT = ['user:locationCheck', { locationName: 'Loc A', regionName: 'R', originator: 'LocationCardClick', originalDOMEvent: true,
    isLocationDiscovered: true, isRegionDiscovered: true }, { initialTarget: 'bottom' }];
const EXIT_EVENT = ['user:exitClicked', { exitName: 'x', sourceRegion: 'R', destinationRegion: 'S', accessRule: EXIT.access_rule, isDiscovered: false }];

/** A bot that records what it is asked and can speak. */
function fakeBot() {
    const b = { asked: [], says: null, fns: new Set(), send(t) { b.asked.push(t); return { ok: true }; }, status: () => b.says,
        onStatusChanged(fn) { b.fns.add(fn); return () => b.fns.delete(fn); }, say(t) { b.says = t; for (const f of b.fns) f(); } };
    return b;
}

beforeEach(() => { CA.resetClickActionsForTests(); sent.length = 0; });
afterEach(() => { for (const c of mounted.splice(0)) c.destroy(); CA.resetClickActionsForTests(); });

describe('untouched, the panels do what they always did', () => {
    it('Locations: the same event, the whole payload; the card is pending', async () => {
        const { clicks, line, host } = await mount('locations');
        expect(host.children[0].children[0]).toBe(clicks.strip.element);          // at the very top
        expect(line()).toBe('On click: check');
        const p = locationsPanel(clicks);
        await p.handleLocationClick(CARD);
        expect(sent).toEqual([LOCATION_EVENT]);
        expect([...p.pendingLocations]).toEqual(['Loc A']);
    });

    it('Exits: the same event, the whole payload', async () => {
        const { clicks, line } = await mount('exits');
        expect(line()).toBe('On click: go through');
        exitsPanel(clicks).handleExitClick(EXIT);
        await vi.waitFor(() => expect(sent).toEqual([EXIT_EVENT]));
    });
});

describe('the panel\'s own setting decides', () => {
    const botSettings = (id) => ({ [clickActionsKeyOf(id)]: { enabled: true, location: { 'path.check': 'bot' }, exit: { 'path.takeExit': 'bot' } } });

    it('"Send the bot": the bot is asked, no event goes out, no card is pending', async () => {
        const bot = fakeBot();
        CA.setBotSender(bot);
        const L = await mount('locations', { settings: settingsOf(botSettings('locations')) });
        const E = await mount('exits', { settings: settingsOf(botSettings('exits')) });
        const p = locationsPanel(L.clicks);
        await p.handleLocationClick(CARD);
        exitsPanel(E.clicks).handleExitClick(EXIT);
        await Promise.resolve();
        expect(bot.asked).toEqual([{ kind: 'location', name: 'Loc A', regionName: 'R' }, { kind: 'exit', name: 'x', regionName: 'R' }]);
        expect(sent).toEqual([]);
        expect(p.pendingLocations.size).toBe(0);
        expect([L.line(), E.line()]).toEqual(['On click: send the bot', 'On click: send the bot']);
    });

    it('one panel\'s choice is not the other\'s', async () => {
        CA.setBotSender(fakeBot());
        const settings = settingsOf({ [clickActionsKeyOf('locations')]: botSettings('locations')[clickActionsKeyOf('locations')] });
        const E = await mount('exits', { settings });
        exitsPanel(E.clicks).handleExitClick(EXIT);
        await vi.waitFor(() => expect(sent).toEqual([EXIT_EVENT]));
    });

    it('paused: a click does nothing, and the line says so; ▶ brings the choice back', async () => {
        const { clicks, host, line, settings } = await mount('locations');
        press(one(host, STRIP.master));
        expect(line()).toBe('On click: ⏸ paused');
        await locationsPanel(clicks).handleLocationClick(CARD);
        expect(sent).toEqual([]);
        expect(settings.stored.get(clickActionsKeyOf('locations')).enabled).toBe(false);
        press(one(host, STRIP.master));
        expect(line()).toBe('On click: check');
    });

    it('the line follows a setting changed elsewhere', async () => {
        CA.setBotSender(fakeBot());
        const { handlers, line, settings } = await mount('locations');
        settings.stored.set(clickActionsKeyOf('locations'), { enabled: true, location: { 'path.check': 'bot' } });
        handlers['settings:changed']({ key: clickActionsKeyOf('locations') });
        await vi.waitFor(() => expect(line()).toBe('On click: send the bot'));
    });

    it('the Discovery gate stays in front of every action', async () => {
        const bot = fakeBot();
        CA.setBotSender(bot);
        const { clicks } = await mount('locations', { settings: settingsOf(botSettings('locations')) });
        await locationsPanel(clicks, { discovery: true }).handleLocationClick(CARD);     // its region is not discovered
        expect(bot.asked).toEqual([]);
    });

    it('"Scroll the Regions panel to it" comes along, off at first, beside the check', async () => {
        CA.registerClickAction(REGIONS_SCROLL_TO_ACTION);
        const { clicks, line, settings } = await mount('locations');
        expect(line()).toBe('On click: check');
        const s = { enabled: true, location: { 'path.check': 'now', 'regions.scrollTo': true } };
        settings.stored.set(clickActionsKeyOf('locations'), s);
        const again = await mount('locations', { settings });
        expect(again.line()).toBe('On click: check · Regions');
        const p = locationsPanel(again.clicks);
        Object.defineProperty(p, 'eventBus', { value: bus });
        await p.handleLocationClick(CARD);
        expect(sent.map((e) => (e[0] === 'bus' ? e[1] : e[0]))).toEqual(['ui:activatePanel', 'ui:navigateToLocation', 'user:locationCheck']);
        clicks.destroy();
    });
});

describe('the strip\'s menu and lines', () => {
    const options = (host) => {
        const sel = all(host).find((n) => n.tagName === 'select');
        return sel.children.map((o) => o.textContent);
    };
    it('Locations: no "Add the check to the path"; one list per panel', async () => {
        CA.setBotSender(fakeBot());
        const L = await mount('locations');
        const E = await mount('exits');
        for (const m of [L, E]) m.clicks.strip.setExpanded(true);
        expect(options(L.host)).toEqual(['off', 'Check it now', 'Send the bot to check it']);
        expect(options(E.host)).toEqual(['off', 'Go through it now', 'Send the bot through it']);
        const lists = (m) => all(m.host).filter((n) => n.className === STRIP.list).map((n) => n.dataset.target);
        expect([lists(L), lists(E)]).toEqual([['location'], ['exit']]);
    });

    it('no bot on this page: not offered; a stored choice stays, shown as not loaded, and a click does nothing', async () => {
        const plain = await mount('exits');
        plain.clicks.strip.setExpanded(true);
        expect(options(plain.host)).toEqual(['off', 'Go through it now']);
        const { clicks, host, line } = await mount('exits', { settings: settingsOf({ [clickActionsKeyOf('exits')]: { enabled: true, exit: { 'path.takeExit': 'bot' } } }) });
        clicks.strip.setExpanded(true);
        expect(line()).toBe('On click: send the bot (not loaded)');
        expect(options(host)).toEqual(['off', 'Go through it now', 'Send the bot through it (not loaded)']);
        const run = exitsPanel(clicks).handleExitClick(EXIT);
        expect(run.results[0].result).toEqual({ ok: false, reason: 'bot-not-loaded' });
        await Promise.resolve();
        expect(sent).toEqual([]);
        CA.setBotSender(fakeBot());                       // the module is switched on: the strip follows
        expect(line()).toBe('On click: send the bot');
    });

    it('the bot\'s line: only while this panel sends the bot and the bot says something; it follows the bot', async () => {
        const bot = fakeBot();
        CA.setBotSender(bot);
        const L = await mount('locations', { settings: settingsOf({ [clickActionsKeyOf('locations')]: { enabled: true, location: { 'path.check': 'bot' } } }) });
        const E = await mount('exits');
        expect(L.botLine().style.display).toBe('none');
        bot.say('error: no path from A to B');
        expect([L.botLine().textContent, L.botLine().style.display]).toEqual(['Bot: error: no path from A to B', 'block']);
        expect(E.botLine().textContent).toBe('');
        bot.say(null);
        expect(L.botLine().style.display).toBe('none');
        L.clicks.destroy();
        E.clicks.destroy();
        expect(bot.fns.size).toBe(0);
    });

    it('Click-to-queue in Loop mode: the line says where the clicks go, until it is off', async () => {
        let queued = true;
        const { handlers, line, clicks, host } = await mount('exits', { queued: () => queued });
        expect(line()).toBe('On click: add to the Loops queue (set in the Loops panel: Click-to-queue)');
        queued = false;
        handlers['loopUI:clickToQueueChanged']({ mode: 'off' });
        await Promise.resolve();
        expect(line()).toBe('On click: go through');
        queued = true;
        press(one(host, STRIP.master));
        expect(line()).toBe('On click: ⏸ paused');
        expect(clicks.getSettings().enabled).toBe(false);
    });

    it('the defaults are fresh objects', () => {
        expect(defaultListClickActions('locations')).not.toBe(defaultListClickActions('locations'));
    });
});
