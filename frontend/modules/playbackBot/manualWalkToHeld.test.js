/**
 * The Manual walk-to pick list and the names a world keeps back (discovery/nameGate.js). ⚖ the maintainer 2026-12-24,
 * 11bdc014: visits stay unnamed until the player can know about them. The list named every region of the world.
 *
 * Mutants (red): the `toldPlaceName` filter dropped → the held rows; the panel's `discovery:changed` subscription
 * dropped → the panel row.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

for (const m of ['log', 'info', 'warn', 'debug']) vi.spyOn(console, m).mockImplementation(() => {});

const bus = vi.hoisted(() => {
    const subs = new Map();
    return {
        subs,
        subscribe: (e, cb) => subs.set(e, [...(subs.get(e) ?? []), cb]),
        unsubscribe: (e, cb) => subs.set(e, (subs.get(e) ?? []).filter((x) => x !== cb)),
        publish: (e, data) => (subs.get(e) ?? []).forEach((cb) => cb(data)),
    };
});
vi.mock('../../app/core/eventBus.js', () => ({ default: bus }));
vi.mock('./index.js', () => ({ setActivePanel: () => {} }));
vi.mock('../sphereState/singleton.js', () => ({ getSphereStateSingleton: () => null }));
vi.mock('../stateManager/index.js', () => ({ stateManagerProxySingleton: {}, getLastRawJsonData: () => null }));
vi.mock('../shared/pathfinder.js', () => ({ PathFinder: class {} }));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d } }));

const { PlaybackBotUI } = await import('./playbackBotUI.js');
const { PlaybackBotPanel } = await import('./playbackBotPanel.js');
const { setNameGate } = await import('../discovery/nameGate.js');

/** A select as the browser has it: emptying it empties the options, and a value with no option reads ''. */
class FakeSelect {
    constructor() { this.options = []; this._value = ''; }
    set innerHTML(_) { this.options = []; this._value = ''; }
    appendChild(o) { this.options.push(o); if (this.options.length === 1) this._value = o.value; return o; }
    get value() { return this._value; }
    set value(v) { this._value = this.options.some((o) => o.value === v) ? v : ''; }
}

const REGIONS = new Map(['Menu', 'visit_b', 'visit_a'].map((r) => [r, {}]));

function mounted() {
    globalThis.document = { createElement: () => ({}) };
    const bot = Object.assign(Object.create(PlaybackBotUI.prototype), {
        _manualWalkToRegionSelect: new FakeSelect(), _getStaticData: () => ({ regions: REGIONS }),
    });
    return { bot, select: bot._manualWalkToRegionSelect, names: () => bot._manualWalkToRegionSelect.options.map((o) => o.textContent) };
}
const gate = (held, on = () => true) => setNameGate({
    isOn: on, holdsRegion: (r) => held.has(r), holdsLocation: () => false, holdsExit: () => false, itemText: (i) => i, earnedExits: () => [],
});

describe('Manual walk-to: the regions it offers', () => {
    afterEach(() => { setNameGate(null); bus.subs.clear(); delete globalThis.document; });

    it('no gate, or a gate that is off: every region', () => {
        const { bot, names } = mounted();
        bot.refreshRegionList();
        expect(names()).toEqual(['Menu', 'visit_a', 'visit_b']);
        gate(new Set(['visit_a']), () => false);
        bot.refreshRegionList();
        expect(names()).toEqual(['Menu', 'visit_a', 'visit_b']);
    });

    it('a held region is left out, joins the list once it is let go, and the selection stays', () => {
        const { bot, select, names } = mounted();
        const held = new Set(['visit_a']);
        gate(held);
        bot.refreshRegionList();
        expect(names()).toEqual(['Menu', 'visit_b']);
        select.value = 'visit_b';
        held.delete('visit_a');
        bot.refreshRegionList();
        expect(names()).toEqual(['Menu', 'visit_a', 'visit_b']);
        expect(select.value).toBe('visit_b');
    });

    it('a selected region that is held now is not kept selected', () => {
        const { bot, select } = mounted();
        bot.refreshRegionList();
        select.value = 'visit_a';
        gate(new Set(['visit_a']));
        bot.refreshRegionList();
        expect(select.value).toBe('Menu');
    });

    it('the panel follows discovery: one refresh per burst, none after it is destroyed', async () => {
        globalThis.document = { createElement: () => ({}) };
        const refreshRegionList = vi.fn();
        const panel = Object.assign(Object.create(PlaybackBotPanel.prototype), {
            _sphereDataSubscriptions: [], rootElement: null, _render() {}, _placeMiniExtras() {},
            _mountBot() { this._bot = { refreshRegionList, destroy() {} }; },
        });
        panel._initialize();
        for (const ev of ['discovery:changed', 'discovery:changed', 'discovery:modeChanged']) bus.publish(ev, {});
        await Promise.resolve();
        expect(refreshRegionList).toHaveBeenCalledTimes(1);
        bus.publish('discovery:changed', {});
        await Promise.resolve();
        expect(refreshRegionList).toHaveBeenCalledTimes(2);
        panel.destroy();
        bus.publish('discovery:changed', {});
        await Promise.resolve();
        expect(refreshRegionList).toHaveBeenCalledTimes(2);
    });
});
