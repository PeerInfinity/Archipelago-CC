/**
 * The lines at the top of the phone's screen, on the REAL phone layout (mobileLayoutManager.js) in a page made of plain
 * objects (fakePage.js; nothing is laid out there: the heights and real presses are for the in-app rows).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mobileLayoutManager from '../../app/core/mobileLayoutManager.js';
import eventBus from '../../app/core/eventBus.js';
import panelManager from '../../app/core/panelManager.js';
import {
    loadArrangement, saveArrangement, setLiveMobileLayout, updateArrangement, withMiniLine,
} from '../../app/layout/mobileArrangement.js';
import { installFakePage, page } from './fakePage.js';
import { STATE_KEY, moduleInfo } from './index.js';
import { PhoneLines, phoneLineStates } from './phoneLines.js';

const PRESETS = { default: { root: { content: [['a', 'a2'], ['b', 'playbackBotPanel'], ['c']]
    .map((types) => ({ content: types.map((componentType) => ({ componentType })) })) } } };

class FakePanel {
    constructor() { this.root = document.createElement('div'); }
    getRootElement() { return this.root; }
}
class FakeBot extends FakePanel {
    static made = [];
    constructor() { super(); FakeBot.made.push(this); this.mini = false; }
    setMiniMode(on, { onExpand } = {}) { this.mini = on; if (onExpand) this.expand = onExpand; }
}
class FakeMana extends FakePanel {
    static live = 0;
    constructor() { super(); FakeMana.live += 1; }
    destroy() { FakeMana.live -= 1; }
}

let restore; let m; let lines; let world; let closed; let enabled; let subs; const saved = {};
const checks = () => {
    subs += 1;
    return (element) => ({ element, dispose() { subs -= 1; } });
};

function boot({ manaDefault = true, modules = ['manaPanel', 'checksPanel', 'playbackBot'] } = {}) {
    m = new mobileLayoutManager.constructor();
    for (const t of ['a', 'a2', 'b', 'c']) m.registerPanel(t, FakePanel, t);
    m.registerPanel('playbackBotPanel', FakeBot, 'Playback Bot');
    m.initialize(document.createElement('div'), PRESETS, 'default');
    lines = new PhoneLines({
        layout: m, bus: eventBus, worldHasMana: () => world, manaOnByDefault: () => manaDefault,
        hasModule: (id) => modules.includes(id), enableModule: async (id) => { enabled.push(id); },
        mountChecks: (element) => checks()(element), Mana: FakeMana,
    });
    lines.refresh();
}
const settle = () => new Promise((r) => { setTimeout(r, 0); });
const shown = () => Object.entries(lines.lines).filter(([, { box }]) => !box.hidden).map(([line]) => line);
const set = async (line, change) => { updateArrangement({ mini: withMiniLine(loadArrangement().mini, line, change) }); await settle(); };
const ownGroupOnly = () => updateArrangement({ mini: { ...loadArrangement().mini, ownGroupOnly: true } });
const isOn = (line) => phoneLineStates(loadArrangement(), true).find((s) => s.line === line).on;

beforeEach(() => {
    restore = installFakePage();
    saved.localStorage = globalThis.localStorage;
    const map = new Map();
    globalThis.localStorage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
    Object.assign(saved, { mobileLayout: panelManager.mobileLayout, goldenLayout: panelManager.goldenLayout });
    panelManager.goldenLayout = null;
    closed = vi.spyOn(panelManager, 'publishPanelClosed').mockImplementation(() => {});
    [world, enabled, subs, FakeBot.made, FakeMana.live] = [true, [], 0, [], 0];
});
afterEach(() => {
    lines.off();
    m.unsubscribeArrangement();
    closed.mockRestore();
    setLiveMobileLayout(null);
    panelManager.mobileLayout = saved.mobileLayout;
    panelManager.goldenLayout = saved.goldenLayout;
    globalThis.localStorage = saved.localStorage;
    restore();
});

describe('which lines show', () => {
    it('at first Mana only, and only in a world with mana; the strip is above the panels, which never move', () => {
        world = false;
        boot();
        expect(m.container.children.slice(0, 2)).toEqual([lines.strip, m.contentArea]);
        expect(shown()).toEqual([]);
        page.moved = [];
        world = true;
        lines.refresh();
        expect(shown()).toEqual(['mana']);
        for (const t of ['a', 'a2', 'c', 'b']) { m.showPanel(t); expect(shown()).toEqual(['mana']); }
        expect(page.moved.includes(m.contentArea)).toBe(false);
    });
    it('Mana starts off where the caller says so (tests and automation on `full`), and a tick still shows it', async () => {
        boot({ manaDefault: false });
        expect(shown()).toEqual([]);
        await set('mana', { on: true });
        expect(shown()).toEqual(['mana']);
    });
    it('the ticks: all three, in the fixed order; off again, each one is taken down', async () => {
        boot();
        await set('bot', { on: true });
        await set('checks', { on: true });
        expect(shown()).toEqual(['mana', 'checks', 'bot']);
        expect(lines.strip.children.map((box) => box.dataset.line)).toEqual(['mana', 'checks', 'bot']);
        for (const line of ['mana', 'checks', 'bot']) await set(line, { on: false });
        expect(shown()).toEqual([]);
        expect([subs, FakeMana.live, lines.strip.all().length]).toEqual([0, 0, 3]);
    });
    it('a line whose module this mode does not have never shows', async () => {
        boot({ modules: ['manaPanel'] });
        await set('bot', { on: true });
        await set('checks', { on: true });
        expect(shown()).toEqual(['mana']);
        expect(m.isPanelOpen('playbackBotPanel')).toBe(true);
    });
    it('only in their own group: they follow ◀ ▶; the bot line hidden is still the same running panel', async () => {
        boot();
        await set('bot', { on: true });
        ownGroupOnly();
        m.showPanel('c');
        expect(shown()).toEqual(['mana']);
        m.navigateColumn(-1);
        expect(shown()).toEqual(['bot']);
        m.navigateColumn(-1);
        expect(shown()).toEqual([]);
        expect([FakeBot.made.length, FakeBot.made[0].mini]).toEqual([1, true]);
    });
    it('its own group loses its last tab: the line is in the last group with tabs, nothing is stored, and it comes back', () => {
        boot();
        ownGroupOnly();
        m.showPanel('b');
        const before = JSON.stringify(loadArrangement());
        m.closePanel('c');
        expect(shown()).toEqual(['mana']);
        m.addPanel('c', { focus: false });
        expect(shown()).toEqual([]);
        expect(JSON.stringify(loadArrangement())).toBe(before);
    });
    it('refreshing with nothing changed touches no element (a mana change moves nothing else)', () => {
        boot();
        page.moved = [];
        for (let i = 0; i < 100; i += 1) lines.refresh();
        expect(page.moved).toEqual([]);
        expect(FakeMana.live).toBe(1);
    });
    it('a press on the strip is refused its default action: the focus stays where it is', () => {
        boot();
        const prevented = vi.fn();
        for (const handler of lines.strip.listeners.mousedown) handler({ preventDefault: prevented });
        expect(prevented).toHaveBeenCalledTimes(1);
    });
});

describe('the Playback Bot as a line', () => {
    const bot = () => FakeBot.made[0];
    const inStrip = () => lines.strip.contains(bot().root);

    it('takes its tab away without a "closed by hand" event, and the panel in front stays there', async () => {
        boot();
        m.showPanel('a');
        await set('bot', { on: true });
        expect([m.isPanelOpen('playbackBotPanel'), inStrip(), bot().mini, m.activePanel]).toEqual([false, true, true, 'a']);
        expect(closed).not.toHaveBeenCalled();
        expect(enabled).toEqual(['playbackBot']);
    });
    it('was the tab in front: a neighbour is shown', async () => {
        boot();
        m.showPanel('playbackBotPanel');
        await set('bot', { on: true });
        expect(m.activePanel).toBe('b');
    });
    it.each([
        ['⤢', () => bot().expand()],
        ['opened from elsewhere', () => m.addPanel('playbackBotPanel')],
    ])('%s: the tick is off, the tab is open and in front, the same panel in it', async (_name, open) => {
        boot();
        await set('bot', { on: true });
        open();
        await settle();
        expect([isOn('bot'), m.activePanel, inStrip(), bot().mini, FakeBot.made.length]).toEqual([false, 'playbackBotPanel', false, false, 1]);
        expect(m.panels.get('playbackBotPanel').element.contains(bot().root)).toBe(true);
        expect(shown()).toEqual(['mana']);
        expect(closed).not.toHaveBeenCalled();
    });
    it('the tick taken off, or Reset: its tab is back, and does not come to the front', async () => {
        boot();
        m.showPanel('a');
        for (const off of [() => set('bot', { on: false }), () => saveArrangement({ groups: null })]) {
            await set('bot', { on: true });
            expect(m.isPanelOpen('playbackBotPanel')).toBe(false);
            await off();
            expect([m.isPanelOpen('playbackBotPanel'), m.activePanel, inStrip(), bot().mini]).toEqual([true, 'a', false, false]);
        }
        expect(FakeBot.made).toHaveLength(1);
    });
    it('its module switched off: the tick is off, and no line comes back with the next panel', async () => {
        boot();
        await set('bot', { on: true });
        m.destroyPanelInstance('playbackBotPanel');
        await settle();
        expect([isOn('bot'), shown().join()]).toEqual([false, 'mana']);
        m.addPanel('playbackBotPanel');
        expect(FakeBot.made).toHaveLength(2);
        expect(FakeBot.made[1].mini).toBe(false);
    });
    it('ticked in the saved arrangement: a line from the start', async () => {
        updateArrangement({ mini: withMiniLine(null, 'bot', { on: true }) });
        boot();
        await settle();
        expect([m.isPanelOpen('playbackBotPanel'), inStrip(), shown().join()]).toEqual([false, true, 'mana,bot']);
    });
});

it('the phone\'s switches are apart from the desktop\'s', async () => {
    boot();
    await set('mana', { on: false });
    await set('bot', { on: true });
    expect(localStorage.getItem(STATE_KEY)).toBeNull();
    expect(moduleInfo.storage.map((s) => s.key)).toEqual([STATE_KEY]);
});
