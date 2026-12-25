/**
 * A world with its own costs starts Loop mode also when there is no Loops tab, and one without ends it (⚖ the maintainer
 * 2026-12-25). The Loops module's own handlers, a real EventCoordinator and LoopUI's own Loop mode reading and switch, on
 * the app's bus. A "panel" is made when the module opens its tab; its own start never comes, as in the first moments of a
 * real one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { setPanelOpener } from '../../app/core/panelOpener.js';
import { stateManagerProxySingleton as stateManager } from '../stateManager/index.js';
import loopState from './loopStateSingleton.js';
import { initialize } from './index.js';
import { EventCoordinator } from './eventCoordinator.js';
import { LoopUI } from './loopUI.js';

const COSTS = { version: '1.0', regions: { Menu: { moveCost: 1 } }, locations: {}, defaultRegionCost: 1, defaultLocationCost: 1 };
const bus = {
    publish: (event, data) => { eventBus.registerPublisher(event, 'test'); eventBus.publish(event, data, 'test'); },
    subscribe: (event, handler) => { eventBus.subscribe(event, handler, 'test'); return () => eventBus.unsubscribe(event, handler, 'test'); },
    unsubscribe: (event, handler) => eventBus.unsubscribe(event, handler, 'test'),
};
const settle = () => new Promise((resolve) => { setTimeout(resolve, 5); });

let gs, panel, opened, discovery, asked, stop, letOpen, uncount;

function makePanel() {
    const ui = Object.create(LoopUI.prototype);
    Object.assign(ui, { eventBus: bus, gameStateAPI: null, expansionState: { expandedRegions: new Set(), setRegionExpanded() {} },
        pickInitialExpandedRegion: () => null, _updatePauseButtonState() {}, renderLoopPanel() {}, getPanelManager: () => null });
    const coordinator = new EventCoordinator(bus, ui);
    coordinator.subscribeToEvents();
    return coordinator;
}
const closeTab = () => { panel.unsubscribeAll(); panel = null; };

/** What the app publishes for a load, up to the point where Loops has read the costs. */
const announce = (costs) => {
    bus.publish('files:jsonLoaded', { jsonData: costs ? { loop_costs: { 1: costs } } : {}, selectedPlayerId: '1' });
    bus.publish('stateManager:rulesLoaded', { source: null, playerId: '1' });
};
const load = async (costs) => { announce(costs); await settle(); };
const now = () => ({ loopMode: gs.isLoopModeActive, tab: panel !== null, discovery });

beforeEach(async () => {
    for (const m of ['log', 'info', 'warn', 'error']) vi.spyOn(console, m).mockImplementation(() => {});
    gs = { isLoopModeActive: false, setLoopModeActive(on) { this.isLoopModeActive = on; } };
    [panel, opened, discovery, asked, letOpen] = [null, [], false, 0, null];
    vi.spyOn(stateManager, 'getStaticData').mockReturnValue({ startRegions: ['Menu'], regions: new Map() });
    vi.spyOn(loopState, 'resetForNewRules').mockImplementation(() => {});
    centralRegistry.publicFunctions.get('discovery')?.delete('syncDiscoveryOverrides');
    centralRegistry.registerPublicFunction('discovery', 'syncDiscoveryOverrides', ({ loopActive }) => { discovery = loopActive; });
    setPanelOpener({
        hasPanel: () => panel !== null,
        ensurePanel: async (id, options) => {
            opened.push([id, options]);
            if (letOpen) await letOpen;
            panel ??= makePanel();
        },
    });
    stop = await initialize('loops', 0, {
        getEventBus: () => bus, getDispatcher: () => ({ publish() {} }), getModuleSettings: async () => ({}),
        getModuleFunction: (_module, name) => (name === 'getState' ? () => gs : name === 'getPath' ? () => [] : undefined),
    });
    uncount = bus.subscribe('loops:setLoopMode', () => { asked += 1; });
});
afterEach(() => {
    if (panel) closeTab();
    uncount();
    stop?.();
    setPanelOpener(null);
    centralRegistry.publicFunctions.get('discovery')?.delete('syncDiscoveryOverrides');
    vi.restoreAllMocks();
});

describe('a world with its own costs, no Loops tab', () => {
    it('opens the tab, not in front, and Loop mode and Discovery are on', async () => {
        await load(COSTS);
        expect(opened).toEqual([['loopsPanel', { focus: false }]]);
        expect(now()).toEqual({ loopMode: true, tab: true, discovery: true });
    });

    it('a second one with the tab closed: the tab is back and Loop mode stays on', async () => {
        await load(COSTS);
        closeTab();
        await load(COSTS);
        expect(opened).toHaveLength(2);
        expect(now()).toEqual({ loopMode: true, tab: true, discovery: true });
    });

    it('asks once more only where Loop mode is off', async () => {
        await load(COSTS);
        closeTab();
        asked = 0;
        await load(COSTS);
        expect(asked).toBe(1);
    });

    it('with the tab there, it opens nothing', async () => {
        panel = makePanel();
        await load(COSTS);
        expect(opened).toEqual([]);
        expect(now()).toEqual({ loopMode: true, tab: true, discovery: true });
    });

    it.each([['without costs', null], ['whose costs are not read yet', COSTS]])('a world %s that comes while the tab opens answers for itself', async (_what, costs) => {
        let release;
        letOpen = new Promise((resolve) => { release = resolve; });
        await load(COSTS);
        asked = 0;
        bus.publish('files:jsonLoaded', { jsonData: costs ? { loop_costs: { 1: costs } } : {}, selectedPlayerId: '1' });
        release();
        await settle();
        expect([asked, gs.isLoopModeActive]).toEqual([0, false]);
        bus.publish('stateManager:rulesLoaded', { source: null, playerId: '1' });
        await settle();
        expect(gs.isLoopModeActive).toBe(costs !== null);
    });

    it('a world without costs that says nothing before its rules are there: no start either', async () => {
        let release;
        letOpen = new Promise((resolve) => { release = resolve; });
        await load(COSTS);
        bus.publish('stateManager:rulesLoaded', { source: null, playerId: '1' });
        await settle();
        asked = 0;
        release();
        await settle();
        expect([asked, gs.isLoopModeActive]).toEqual([0, false]);
    });
});

describe('a world without costs', () => {
    it('opens no tab', async () => {
        await load(null);
        expect(opened).toEqual([]);
        expect(now()).toEqual({ loopMode: false, tab: false, discovery: false });
    });

    it.each([['open', false], ['closed', true]])('ends Loop mode and its discovery settings, the tab %s', async (_what, close) => {
        await load(COSTS);
        if (close) closeTab();
        await load(null);
        expect(now()).toEqual({ loopMode: false, tab: !close, discovery: false });
    });
});

describe('a Loops panel made after the world was loaded', () => {
    it('turns Discovery on with Loop mode', () => {
        panel = makePanel();
        bus.publish('loops:setLoopMode', { action: 'enable' });
        // no costs here: the request waits for a sphere log, so Loop mode is switched by hand
        expect(gs.isLoopModeActive).toBe(false);
        bus.publish('loops:setLoopMode', { action: 'toggle' });
        expect(now()).toEqual({ loopMode: true, tab: true, discovery: true });
    });

    it('waits for the world where there is none yet', () => {
        stateManager.getStaticData.mockReturnValue({});
        panel = makePanel();
        bus.publish('loops:setLoopMode', { action: 'toggle' });
        expect(now()).toEqual({ loopMode: true, tab: true, discovery: false });
        bus.publish('stateManager:ready', {});
        expect(discovery).toBe(true);
    });

    it('knows that Loop mode is on before its own start is done', async () => {
        await load(COSTS);
        closeTab();
        panel = makePanel();
        bus.publish('loops:setLoopMode', { action: 'enable' });
        expect(gs.isLoopModeActive).toBe(true);
    });
});
