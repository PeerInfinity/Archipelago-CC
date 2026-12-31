/**
 * PANEL-CLICKS-1: the Locations and Exits panels' own click settings, over the REAL panels' click handlers. Untouched, a
 * click sends exactly the event it always sent (the whole payload is compared).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FakeElement } from '../procgenCore/fakeEditorDom.testkit.js';

const sent = [];
const dispatcher = { publish: (...args) => sent.push(args) };
const bus = { publish: (...a) => sent.push(['bus', ...a]), subscribe: () => () => {} };
vi.mock('../locations/index.js', () => ({ getDispatcher: () => dispatcher, getModuleEventBus: () => bus }));
vi.mock('../exits/index.js', () => ({ getExitsModuleDispatcher: () => dispatcher, getModuleEventBus: () => bus }));
vi.mock('../regions/index.js', () => ({ moduleDispatcher: dispatcher, getModuleEventBus: () => bus }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: { getLatestStateSnapshot: async () => ({}), getStaticData: () => null } }));
const path = [];
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => ({ addLocationCheck: (...a) => path.push(a) }) }));

const CA = await import('./clickActions.js');
const UI = await import('./clickActionsUI.js');
const { mountPanelClickStrip, clickActionsKeyOf, defaultListClickActions } = await import('./panelClickStrip.js');
const { LocationUI } = await import('../locations/locationUI.js');
const { ExitUI } = await import('../exits/exitUI.js');
const { REGIONS_SCROLL_TO_ACTION } = await import('../regions/regionsClickActions.js');
const { RegionUI } = await import('../regions/regionUI.js');
const { REGIONS_OPEN_ACTION } = await import('../regions/regionsClickActions.js');
const { makeLoopClickActions, REBUILD_QUESTION } = await import('../loops/loopClickActions.js');
const { makeFlashTeleportActions } = await import('../flashPanel/flashClickActions.js');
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
async function mount(panelId, { settings = settingsOf(), ask, onChange } = {}) {
    const host = new El('div');
    host.appendChild(new El('p'));
    const handlers = {};
    const clicks = mountPanelClickStrip({ panelId, host, doc, settings, ask, onChange,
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
const regionsPanel = (clicks) => Object.assign(Object.create(RegionUI.prototype), { clicks });
const CARD = { name: 'Loc A', region: 'R' };
const EXIT = { name: 'x', region: 'R', connected_region: 'S', access_rule: { type: 'constant', value: true } };
const LOCATION_EVENT = ['user:locationCheck', { locationName: 'Loc A', regionName: 'R', originator: 'LocationCardClick', originalDOMEvent: true,
    isLocationDiscovered: true, isRegionDiscovered: true }, { initialTarget: 'bottom' }];
const EXIT_EVENT = ['user:exitClicked', { exitName: 'x', sourceRegion: 'R', destinationRegion: 'S', accessRule: EXIT.access_rule, isDiscovered: false }];

const REGION_PANEL_EVENT = ['user:locationCheck', { locationName: 'Loc A', regionName: 'R', originator: 'RegionPanelCheck', originalDOMEvent: true },
    { initialTarget: 'bottom' }];

/** A bot that records what it is asked and can speak. */
function fakeBot() {
    const b = { asked: [], says: null, fns: new Set(), send(t) { b.asked.push(t); return { ok: true }; }, status: () => b.says,
        onStatusChanged(fn) { b.fns.add(fn); return () => b.fns.delete(fn); }, say(t) { b.says = t; for (const f of b.fns) f(); } };
    return b;
}

beforeEach(() => { CA.resetClickActionsForTests(); sent.length = 0; path.length = 0; });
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

    it('the defaults are fresh objects', () => {
        expect(defaultListClickActions('locations')).not.toBe(defaultListClickActions('locations'));
    });
});

describe('the Regions panel\'s own strip', () => {
    const at = (value, extra = {}) => settingsOf({ [clickActionsKeyOf('regions')]: { enabled: true, location: { 'path.check': value, ...extra } } });

    it('untouched: the same event, the whole payload; the location\'s own region wins over the block\'s', async () => {
        const { clicks, line } = await mount('regions');
        expect(line()).toBe('On click: check — exit: go through');
        regionsPanel(clicks).handleLocationClick(CARD, 'block');
        regionsPanel(clicks).handleLocationClick({ name: 'Loc A' }, 'R');
        expect(sent).toEqual([REGION_PANEL_EVENT, REGION_PANEL_EVENT]);
        expect(path).toEqual([]);
    });

    it('⛓ the Region Graph\'s "Add the check to the path" is the Region Graph\'s', async () => {
        const settings = settingsOf({ 'moduleSettings.regionGraph.clickActions': { enabled: true, location: { 'path.check': 'addToPath' } },
            'moduleSettings.regionGraph.addLocationsToPath': true });
        const { clicks } = await mount('regions', { settings });
        regionsPanel(clicks).handleLocationClick(CARD, 'R');
        expect([sent, path]).toEqual([[REGION_PANEL_EVENT], []]);
        expect(clicks.putsChecksInQueue()).toBe(false);
    });

    it('its own "Add the check to the path" adds only the check: no event, no route', async () => {
        const { clicks, line } = await mount('regions', { settings: at('addToPath') });
        expect(line()).toBe('On click: add check to path — exit: go through');
        regionsPanel(clicks).handleLocationClick(CARD, 'R');
        expect([sent, path]).toEqual([[], [['Loc A', 'R']]]);
        expect(clicks.putsChecksInQueue()).toBe(true);
    });

    it('"Send the bot": the bot is asked, no event; paused: nothing', async () => {
        const bot = fakeBot();
        CA.setBotSender(bot);
        const { clicks, host } = await mount('regions', { settings: at('bot') });
        regionsPanel(clicks).handleLocationClick(CARD, 'R');
        press(one(host, STRIP.master));
        regionsPanel(clicks).handleLocationClick(CARD, 'R');
        expect(bot.asked).toEqual([{ kind: 'location', name: 'Loc A', regionName: 'R' }]);
        expect(sent).toEqual([]);
    });

    it('its menu: the approved options; nothing scrolls the panel to itself', async () => {
        CA.setBotSender(fakeBot());
        CA.registerClickAction(REGIONS_SCROLL_TO_ACTION);
        CA.registerClickAction(REGIONS_OPEN_ACTION);
        const { clicks, host } = await mount('regions');
        clicks.strip.setExpanded(true);
        expect(all(host).filter((n) => n.tagName === 'select').map((n) => n.children.map((o) => o.textContent)))
            .toEqual([['off', 'Check it now', 'Send the bot to check it', 'Add the check to the path'],
                ['off', 'Go through it now', 'Send the bot through it']]);
        expect(CA.listClickActions('location', 'regions').map((d) => d.id)).toEqual(['path.check']);
    });

    it('⛓ "Teleport to it in Flash": only with its box on', async () => {
        const calls = [];
        for (const d of makeFlashTeleportActions(() => ({ adapter: {}, _teleportToLocation: (l) => calls.push(l) }))) CA.registerClickAction(d);
        const off = await mount('regions');
        regionsPanel(off.clicks).handleLocationClick(CARD, 'R');
        expect(calls).toEqual([]);
        const on = await mount('regions', { settings: at('now', { 'flash.teleportLocation': true }) });
        regionsPanel(on.clicks).handleLocationClick(CARD, 'R');
        expect(calls).toEqual(['Loc A']);
        expect(sent).toEqual([REGION_PANEL_EVENT, REGION_PANEL_EVENT]);
    });

    it('⛓ under a teleport option that is on: that the path no longer fits (⚖ the maintainer 2026-12-30, b870473e); not when it is off, nor in Loop mode', async () => {
        let loop = false;
        CA.setLoopRules({ isOn: () => loop, exitIsFree: () => false, hasFreeExits: () => false });
        for (const d of makeFlashTeleportActions(() => null)) CA.registerClickAction(d);
        const notes = async (settings) => {
            const { host, clicks } = await mount('regions', { settings });
            clicks.strip.setExpanded(true);
            return all(host).filter((c) => c.className === STRIP.note).map((c) => c.textContent);
        };
        expect(await notes(settingsOf())).toEqual([]);
        const on = await notes(at('now', { 'flash.teleportLocation': true }));
        expect(on).toHaveLength(1);
        expect(on[0]).toMatch(/testing.*path/);
        loop = true;
        expect(await notes(at('now', { 'flash.teleportLocation': true }))).toEqual([]);
        CA.setLoopRules(null);
    });

    it('a choice made in the strip is told to the panel (its "Queued" labels)', async () => {
        let told = 0;
        const { host, clicks } = await mount('regions', { onChange: () => { told += 1; } });
        clicks.strip.setExpanded(true);
        expect(told).toBe(0);
        const sel = all(host).find((n) => n.tagName === 'select');
        sel.value = 'addToPath';
        sel.dispatch('change');
        expect(told).toBe(1);
        expect(clicks.putsChecksInQueue()).toBe(true);
    });
});

describe('"In Loop mode"', () => {
    let on;
    const loop = (v) => { on = v; CA.clickActionsChanged(); };
    beforeEach(() => { on = true; for (const d of makeLoopClickActions(() => on)) CA.registerClickAction(d); });

    const PANELS = {
        locations: { list: 'location', base: 'path.check', row: 'loops.queueLocation', event: LOCATION_EVENT, does: 'check',
            click: (c) => locationsPanel(c).handleLocationClick(CARD) },
        exits: { list: 'exit', base: 'path.takeExit', row: 'loops.queueExit', event: EXIT_EVENT, does: 'go through',
            click: (c) => exitsPanel(c).handleExitClick(EXIT) },
        regions: { list: 'location', base: 'path.check', row: 'loops.queueLocation', event: REGION_PANEL_EVENT, does: 'check',
            tail: ' — exit: go through', click: (c) => regionsPanel(c).handleLocationClick(CARD, 'R') },
    };
    const settingsWith = (panel, base, value) => settingsOf({ [clickActionsKeyOf(panel)]: { enabled: true,
        [PANELS[panel].list]: { [PANELS[panel].base]: base, [PANELS[panel].row]: value } } });
    const settle = () => new Promise((r) => setTimeout(r, 20));
    const queuedEvent = (event, loopQueue) => [event[0], { ...event[1], loopQueue }, ...event.slice(2)];

    for (const [panel, P] of Object.entries(PANELS)) {
        it(`${panel}, "Same as above": the same event as ever, Loop mode on or off`, async () => {
            const { clicks, line } = await mount(panel);
            expect(line()).toBe(`On click: ${P.does}${P.tail ?? ''}`);
            for (const mode of [true, false]) { loop(mode); P.click(clicks); await settle(); }
            expect(sent).toEqual([P.event, P.event]);
        });

        for (const base of ['now', 'bot', false]) {
            it(`${panel}, the row above at ${base}: a queue choice sends ONE event for the queue and asks no bot; out of Loop mode the row above counts`, async () => {
                const bot = fakeBot();
                bot.says = 'idle';
                CA.setBotSender(bot);
                for (const [value, text] of [['append', 'add to the Loops queue'], ['rebuild', 'rebuild the Loops queue']]) {
                    sent.length = 0;
                    loop(true);
                    const { clicks, line, botLine } = await mount(panel, { settings: settingsWith(panel, base, value) });
                    expect(line()).toBe(`On click: ${text}${P.tail ?? ''}`);
                    expect(botLine().style.display).toBe('none');
                    P.click(clicks);
                    await settle();
                    expect(sent).toEqual([queuedEvent(P.event, value)]);
                    expect(bot.asked).toEqual([]);
                    loop(false);
                    expect(line()).toBe({ now: `On click: ${P.does}`, bot: 'On click: send the bot', false: 'On click: nothing' }[base] + (P.tail ?? ''));
                    sent.length = 0;
                    P.click(clicks);
                    await settle();
                    expect(sent).toEqual(base === 'now' ? [P.event] : []);
                    expect(bot.asked.splice(0)).toHaveLength(base === 'bot' ? 1 : 0);
                }
            });
        }

        it(`${panel}: paused, a click does nothing in Loop mode either`, async () => {
            const { clicks, host, line } = await mount(panel, { settings: settingsWith(panel, 'now', 'append') });
            press(one(host, STRIP.master));
            expect(line()).toBe('On click: ⏸ paused');
            P.click(clicks);
            await settle();
            expect(sent).toEqual([]);
        });

        it(`⛓ ${panel}: another panel's choice does not steer it`, async () => {
            const others = Object.fromEntries(['locations', 'exits', 'regions', 'regionGraph', 'regionMap'].filter((p) => p !== panel)
                .map((p) => [clickActionsKeyOf(p), { enabled: true, location: { 'loops.queueLocation': 'rebuild' }, exit: { 'loops.queueExit': 'rebuild' } }]));
            const { clicks } = await mount(panel, { settings: settingsOf(others) });
            P.click(clicks);
            await settle();
            expect(sent).toEqual([P.event]);
        });
    }

    it('a queued click leaves no card pending', async () => {
        const { clicks } = await mount('locations', { settings: settingsWith('locations', 'now', 'append') });
        const p = locationsPanel(clicks);
        await p.handleLocationClick(CARD);
        expect(p.pendingLocations.size).toBe(0);
    });

    it('the row: the approved words, last in its list, there only in Loop mode', async () => {
        const { clicks, host } = await mount('locations');
        clicks.strip.setExpanded(true);
        const row = () => all(host).filter((n) => n.className === STRIP.row).at(-1);
        expect(row().dataset.actionId).toBe('loops.queueLocation');
        expect(all(row()).map((n) => n.textContent).join('|')).toMatch(/In Loop mode/);
        expect(all(row()).filter((n) => n.tagName === 'option').map((o) => o.textContent))
            .toEqual(['Same as above', 'Add it to the Loops queue', 'Rebuild the Loops queue up to it']);
        loop(false);
        expect(row().dataset.actionId).toBe('path.check');
    });

    it('"Rebuild" asks when it is chosen; "no" keeps the old choice, "Add it" asks nothing', async () => {
        const asked = [];
        let answer = false;
        const { clicks, host, settings } = await mount('locations', { ask: (t) => { asked.push(t); return answer; } });
        clicks.strip.setExpanded(true);
        const select = () => all(host).filter((n) => n.tagName === 'select').at(-1);
        const choose = (v) => { const s = select(); s.value = v; s.dispatch('change'); };
        const stored = () => settings.stored.get(clickActionsKeyOf('locations'))?.location?.['loops.queueLocation'];
        choose('append');
        expect([asked, stored()]).toEqual([[], 'append']);
        choose('rebuild');
        expect([asked, stored(), select().value]).toEqual([[REBUILD_QUESTION], 'append', 'append']);
        answer = true;
        choose('rebuild');
        expect([stored(), select().value]).toEqual(['rebuild', 'rebuild']);
        expect(REBUILD_QUESTION).toBe('"Rebuild" clears your Loops queue at every click, starts a new loop and puts a path to the clicked place there. Use it?');
    });

    it('the Regions panel\'s "Queued" label: either queue choice counts, only in Loop mode', async () => {
        for (const value of ['append', 'rebuild']) {
            const { clicks } = await mount('regions', { settings: settingsWith('regions', 'now', value) });
            loop(true);
            expect(clicks.putsChecksInQueue()).toBe(true);
            loop(false);
            expect(clicks.putsChecksInQueue()).toBe(false);
        }
    });

    it('the maps: a location click has it, with the map\'s own mark; a region click does not', () => {
        for (const panelId of ['regionGraph', 'regionMap']) {
            expect(CA.listClickActions('region', panelId).some((d) => d.owner === 'loops')).toBe(false);
            sent.length = 0;
            CA.runClickActions(panelId, 'location', { regionName: 'R', locationName: 'Loc A' },
                { enabled: true, location: { 'path.check': 'now', 'loops.queueLocation': 'append' } },
                { dispatcher, originators: { check: `${panelId}Mark` } });
            expect(sent).toEqual([['user:locationCheck', { locationName: 'Loc A', regionName: 'R', originator: `${panelId}Mark`,
                originalDOMEvent: true, loopQueue: 'append' }, { initialTarget: 'bottom' }]]);
        }
    });

    it('⛓ no other sender can carry the mark: only the strip\'s code and the Loops handlers name it', () => {
        const root = new URL('../', import.meta.url);
        const files = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.js') && !/\.test\.js$|testkit|node_modules|^tests[\\/]/.test(f));
        const naming = files.filter((f) => readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8').includes('loopQueue'));
        expect(files.length).toBeGreaterThan(500);
        expect(naming.map((f) => f.replaceAll('\\', '/')).sort()).toEqual(['exits/exitUI.js', 'locations/locationUI.js', 'loops/loopClickActions.js',
            'loops/loopEvents.js', 'regionView/clickActions.js', 'regionView/regionActions.js', 'regions/regionUI.js']);
    });
});

describe('the Regions panel\'s exits', () => {
    const KEY = clickActionsKeyOf('regions');
    const go = vi.fn();
    const click = (c) => regionsPanel(c).handleExitClick(EXIT, go);
    beforeEach(() => go.mockClear());

    it('⛓ settings stored before the panel had an exit list: a click still goes through', async () => {
        const { clicks } = await mount('regions', { settings: settingsOf({ [KEY]: { enabled: true, location: { 'path.check': 'bot' } } }) });
        click(clicks);
        expect(go).toHaveBeenCalledTimes(1);
        expect(sent).toEqual([]);
    });

    it('no way to the exit: the panel says what came of it, and the next click takes the sentence away', async () => {
        const { clicks, host } = await mount('regions');
        const refusal = () => { const n = one(host, STRIP.refusal); return n.style.display === 'none' ? null : n.textContent; };
        go.mockReturnValueOnce({ ok: false, reason: 'no-path', text: 'no way there' });
        click(clicks);
        expect(refusal()).toBe('no way there');
        click(clicks);
        expect(refusal()).toBeNull();
    });

    it('off, paused, or the bot: not gone through; the bot is asked', async () => {
        const bot = fakeBot();
        CA.setBotSender(bot);
        for (const stored of [{ enabled: true, exit: { 'path.takeExit': false } }, { enabled: false }, { enabled: true, exit: { 'path.takeExit': 'bot' } }]) {
            click((await mount('regions', { settings: settingsOf({ [KEY]: stored }) })).clicks);
        }
        expect(go).not.toHaveBeenCalled();
        expect(bot.asked).toEqual([{ kind: 'exit', name: 'x', regionName: 'R' }]);
    });

    it('"Add it to the Loops queue": one event for the queue, no move', async () => {
        for (const d of makeLoopClickActions(() => true)) CA.registerClickAction(d);
        const { clicks } = await mount('regions', { settings: settingsOf({ [KEY]: { enabled: true, exit: { 'loops.queueExit': 'append' } } }) });
        click(clicks);
        expect(go).not.toHaveBeenCalled();
        expect(sent).toEqual([['user:exitClicked', { ...EXIT_EVENT[1], loopQueue: 'append' }]]);
    });

    it('... and where the panel draws the queue it names the block clicked in, a location\'s click too', async () => {
        for (const d of makeLoopClickActions(() => true)) CA.registerClickAction(d);
        const { clicks } = await mount('regions', { settings: settingsOf({ [KEY]: { enabled: true, exit: { 'loops.queueExit': 'append' }, location: { 'loops.queueLocation': 'append' } } }) });
        const loopBlock = { region: 'R', instance: 2 };
        const panel = Object.assign(regionsPanel(clicks), { showAll: false, visitedRegions: [{ name: 'R', uid: 1, block: { region: 'R', instance: 1 } }, { name: 'R', uid: 2, block: loopBlock }] });
        panel.handleExitClick(EXIT, go, 2);
        panel.handleLocationClick(CARD, 'R', '2');
        expect(sent.map(([name, data]) => [name, data.loopQueue, data.loopBlock])).toEqual([['user:exitClicked', 'append', loopBlock], ['user:locationCheck', 'append', loopBlock]]);
    });
});

describe('Loop mode switches off what goes past the queue', () => {
    let on, free, asAction;
    const loop = (v) => { on = v; CA.clickActionsChanged(); };
    beforeEach(() => {
        on = true; free = new Set();
        for (const d of makeLoopClickActions(() => on)) CA.registerClickAction(d);
        asAction = undefined;
        CA.setLoopRules({ isOn: () => on, exitIsFree: (r, x) => free.has(`${r}:${x}`), hasFreeExits: () => free.size > 0, queueCheck: () => asAction });
    });
    const settle = () => new Promise((r) => setTimeout(r, 20));
    const refusal = (host) => { const n = one(host, STRIP.refusal); return n.style.display === 'none' ? null : n.textContent; };
    const options = (host) => all(host).filter((n) => n.tagName === 'option').map((o) => [o.textContent, !!o.disabled]);
    const CLICKS = {
        locations: (c) => locationsPanel(c).handleLocationClick(CARD),
        exits: (c) => exitsPanel(c).handleExitClick(EXIT),
        regions: (c) => regionsPanel(c).handleExitClick(EXIT, () => sent.push('went')),
    };

    for (const [panel, click] of Object.entries(CLICKS)) {
        it(`${panel}: nothing happens and the panel says so; out of Loop mode the click counts`, async () => {
            const { clicks, host } = await mount(panel);
            click(clicks);
            await settle();
            expect([sent, refusal(host)]).toEqual([[], CA.CHOOSE_THE_QUEUE]);
            loop(false);
            expect(refusal(host)).toBeNull();
            click(clicks);
            await settle();
            expect([sent.length, refusal(host)]).toEqual([1, null]);
        });
    }

    it('⛓ an exit that is free is gone through, no other; a location never', async () => {
        free.add('R:x');
        for (const panel of ['exits', 'regions', 'locations']) {
            CLICKS[panel]((await mount(panel)).clicks);
            await settle();
        }
        expect(sent).toEqual([EXIT_EVENT, 'went']);
        free = new Set(['R:other']);
        for (const panel of ['exits', 'regions']) CLICKS[panel]((await mount(panel)).clicks);
        await settle();
        expect(sent).toHaveLength(2);
    });

    it('the menu: grey, in a world with free moves not; the choice is kept', async () => {
        const { clicks, host, line, settings } = await mount('exits');
        clicks.strip.setExpanded(true);
        expect(options(host).slice(0, 2)).toEqual([['off', false], ['Go through it now (not in Loop mode)', true]]);
        expect(line()).toBe('On click: go through (not in Loop mode)');
        const locations = await mount('locations');
        locations.clicks.strip.setExpanded(true);
        for (const world of [['elsewhere:y'], []]) {
            free = new Set(world); CA.clickActionsChanged();
            expect(options(host)[1]).toEqual(world.length ? ['Go through it now', false] : ['Go through it now (not in Loop mode)', true]);
            expect(options(locations.host)[1]).toEqual(['Check it now (not in Loop mode)', true]);
        }
        loop(false);
        expect(options(host)[1]).toEqual(['Go through it now', false]);
        expect(settings.stored.size).toBe(0);
    });

    it('a chosen "Add it to the Loops queue" is not switched off', async () => {
        const { clicks, host } = await mount('exits', { settings: settingsOf({ [clickActionsKeyOf('exits')]: { enabled: true, exit: { 'path.takeExit': 'now', 'loops.queueExit': 'append' } } }) });
        CLICKS.exits(clicks);
        await settle();
        expect(sent).toEqual([['user:exitClicked', { ...EXIT_EVENT[1], loopQueue: 'append' }]]);
        expect(refusal(host)).toBeNull();
    });

    it('the maps: "Check all accessible locations there" checks nothing, and says so', () => {
        const run = () => CA.runClickActions('regionMap', 'region', { regionName: 'R' }, { enabled: true, region: { 'path.checkAll': true } },
            { stateManager: { getStaticData: () => ({ regions: new Map() }) } }).results[0];
        expect(run()).toEqual({ id: 'path.checkAll', owner: 'path', result: { ok: false, reason: 'off-in-loop-mode' }, refusal: CA.CHECKS_BY_THE_QUEUE });
        expect(CA.whyNoCheckNow()).toBe(CA.CHECKS_BY_THE_QUEUE);
        on = false;
        expect(run().result).toEqual({ ok: true, checked: 0 });
        expect(CA.whyNoCheckNow()).toBeNull();
    });

    it('the maps: every route runs, and a check that goes by it', () => {
        const offOf = (from) => CA.activeActions('region', 'regionMap', { 'path.route': { from } })[0].off ?? null;
        expect([offOf('pathEnd'), offOf('start')]).toEqual([null, null]);
        expect(CA.activeActions('location', 'regionMap', { 'path.check': 'addToPath' })[0].off ?? null).toBeNull();
    });

    it('a game that queues an action for the check: no check is sent, and its refusal is the panel\'s sentence', async () => {
        const { clicks, host } = await mount('locations', { settings: settingsOf({ [clickActionsKeyOf('locations')]: { enabled: true, location: { 'loops.queueLocation': 'append' } } }) });
        asAction = { ok: false, text: 'not yet' };
        await CLICKS.locations(clicks);
        expect([sent, refusal(host)]).toEqual([[], 'not yet']);
        asAction = { ok: false, text: 'asked', dialog: {} };
        await CLICKS.locations(clicks);
        asAction = { ok: true };
        await CLICKS.locations(clicks);
        expect([sent, refusal(host)]).toEqual([[], null]);
        asAction = undefined;
        await CLICKS.locations(clicks);
        expect(sent).toHaveLength(1);
    });

    it('the sentence goes when another choice is made, in the strip or in the settings', async () => {
        const settings = settingsOf({ [clickActionsKeyOf('locations')]: { enabled: true, location: { 'path.check': 'now', 'loops.queueLocation': 'append' } } });
        const { clicks, host, handlers } = await mount('locations', { settings });
        asAction = { ok: false, text: 'not yet' };
        await CLICKS.locations(clicks);
        expect(refusal(host)).toBe('not yet');
        clicks.strip.setExpanded(true);
        press(one(host, STRIP.master));
        expect(refusal(host)).toBeNull();
        press(one(host, STRIP.master));
        await CLICKS.locations(clicks);
        expect(refusal(host)).toBe('not yet');
        handlers['settings:changed']({ key: clickActionsKeyOf('locations') });
        await settle();
        expect(refusal(host)).toBeNull();
    });

    it('⛓ "Add the check to the path" where the game queues its own action: that, in Loop mode only, and it says why not', () => {
        const asked = [];
        const added = [];
        CA.setLoopRules({ isOn: () => on, queueCheck: (c) => { asked.push(c); return asAction; } });
        const h = { gameState: { get isLoopModeActive() { return on; }, addLocationCheck: (...a) => { added.push(a); }, getPath: () => [], getLastRegionInPath: () => 'R' } };
        const run = (panel, region = {}) => CA.runClickActions(panel, 'location', { regionName: 'R', locationName: 'L' }, { enabled: true, region, location: { 'path.check': 'addToPath' } }, h).results[0];
        asAction = { ok: false, text: 'not yet' };
        expect(run('regions').refusal).toBe('not yet');
        expect(run('regionMap', { 'path.route': { from: 'pathEnd' } }).refusal).toBe('not yet');
        expect(asked).toEqual([1, 2].map(() => ({ regionName: 'R', locationName: 'L', how: 'append' })));
        expect(added).toEqual([]);
        on = false;
        expect(run('regions').result.ok).toBe(true);
        expect([asked.length, added]).toEqual([2, [['L', 'R']]]);
        on = true; asAction = undefined;
        run('regions');
        expect(added).toHaveLength(2);
    });

    it('⛓ the maps: Discovery\'s "Disable Location Check UI" stops checks, not "Add it to the Loops queue"', () => {
        const discovery = { active: true, settings: { disableLocationCheckUI: true } };
        const run = (location) => CA.runClickActions('regionMap', 'location', { regionName: 'R', locationName: 'L', discovery }, { enabled: true, location }, { dispatcher, originators: { check: 'm' } });
        run({ 'path.check': 'now' });
        expect(sent).toEqual([]);
        run({ 'path.check': 'now', 'loops.queueLocation': 'append' });
        expect(sent.map(([n, d]) => [n, d.loopQueue])).toEqual([['user:locationCheck', 'append']]);
    });
});
