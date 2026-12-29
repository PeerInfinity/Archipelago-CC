/**
 * A HIDDEN Region Graph redraws nothing when Loop mode starts (⚖ the maintainer 2026-12-25): what it missed is drawn once,
 * from the state of that moment, when its tab is opened. The panel's own methods, over a fake builder that records.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const sm = vi.hoisted(() => ({ staticData: null, snapshot: null }));
const game = vi.hoisted(() => ({ path: [] }));
const settings = vi.hoisted(() => new Map());
vi.mock('./index.js', () => ({
    getNodeLabelProvider: () => null,
    getEdgeVisibilityFilter: () => null,
    getAccessibilityVisibilityFilter: () => null,
    getModuleEventBus: () => ({ publish() {} }),
    moduleDispatcher: null,
}));
vi.mock('../stateManager/index.js', () => ({
    stateManagerProxySingleton: { getStaticData: () => sm.staticData, getLatestStateSnapshot: () => sm.snapshot, getStartRegions: () => [] },
    getLastRawJsonData: () => null,
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (k, d) => (settings.has(k) ? settings.get(k) : d) } }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => ({ getDrawnPath: () => ({ path: game.path, regionCounts: new Map() }) }) }));
vi.mock('../discovery/singleton.js', () => ({ default: { isRegionDiscovered: () => true } }));

const { RegionGraphUI } = await import('./regionGraphUI.js');
const { GraphInteractionManager } = await import('./graphInteractionManager.js');

const MODE = 'moduleSettings.discovery.enableDiscoveryMode';
const DISPLAY = 'moduleSettings.discovery.undiscoveredDisplay';
const world = (...names) => ({ regions: new Map(names.map((n) => [n, { name: n }])) });
const drain = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/** A panel on a graph of `drawn` regions. `log` records what reached the graph; a build draws the loaded world. */
function panel({ drawn = ['Menu', 'Town'], built = true, visible = false, outcome = 'layout' } = {}) {
    const ui = Object.create(RegionGraphUI.prototype);
    const nodes = new Set(drawn);
    const log = [];
    Object.assign(ui, {
        log, nodes, visible,
        graphContainer: { getBoundingClientRect: () => (ui.visible ? { width: 800, height: 600 } : { width: 0, height: 0 }) },
        cy: {
            resize() {}, fit: () => log.push('fit'), width: () => (ui.visible ? 800 : 0), zoom: () => 1,
            animate: ({ center }) => log.push(`centre ${center.eles.id}`),
            getElementById: (id) => (nodes.has(id) ? { id, length: 1, empty: () => false } : { length: 0, empty: () => true }),
        },
        graphInitialized: built, lastBuiltStaticData: built ? sm.staticData : null,
        discoverySettings: {}, isDiscoveryModeActive: false, currentPath: [], regionPathCounts: new Map(),
        layoutControlsManager: { updateDiscoveryControlsVisibility() {} },
        botPlanLayer: { onLabelsRewritten() {}, onShow() {} },
        navigationManager: { onPathUpdate: (d) => log.push(`path ${d.path.length}`), updatePlayerLocation: (r) => log.push(`player ${r}`) },
        saveNodePositions() {}, updateStatus() {}, getCurrentPlayerLocation: () => null,
        dataManager: {
            onStateUpdate: () => log.push('recolour'), reseatLocationNodes() {},
            async loadGraphData() {
                await ui.loadDiscoverySettings();
                if (outcome === 'fails') return; // as the real one: caught and logged
                nodes.clear();
                for (const n of sm.staticData.regions.keys()) nodes.add(n);
                ui.graphInitialized = true;
                ui.lastBuiltStaticData = sm.staticData;
                ui.isLayoutRunning = outcome === 'layout';
                log.push(`build ${[...nodes].join('+')} discovery ${ui.isDiscoveryModeActive} ${ui.discoverySettings.undiscoveredDisplay}`);
            },
        },
    });
    ui.interactionManager = new GraphInteractionManager(ui);
    return ui;
}
const show = async (ui) => { ui.visible = true; ui.onPanelShow(); await drain(); };
const settle = (ui) => { ui.isLayoutRunning = false; ui.interactionManager.onLayoutSettled(); };
const builds = (ui) => ui.log.filter((l) => l.startsWith('build'));

beforeEach(() => {
    settings.clear();
    game.path = [];
    sm.staticData = world('Menu', 'Town');
    sm.snapshot = { checked: 0 };
});

describe('a hidden Region Graph waits for its tab', () => {
    it('Loop mode\'s start (the mode, eight settings, a discovery) draws nothing; the show builds once, with the settings of then', async () => {
        const ui = panel();
        settings.set(MODE, true);
        ui.onDiscoveryModeChanged({ active: true });
        for (let i = 0; i < 8; i += 1) ui.onDiscoverySettingsChanged({ settings: { enableDiscoveryMode: true } });
        await ui.onDiscoveryChanged();
        await drain();
        expect(ui.log).toEqual([]);
        settings.set(DISPLAY, 'placeholder');
        await show(ui);
        expect(ui.log).toEqual(['build Menu+Town discovery true placeholder']);
        ui.log.length = 0;
        await show(ui);
        expect(builds(ui)).toEqual([]);
    });
    it('the mode alone and a setting alone each owe one build', async () => {
        for (const event of [(ui) => ui.onDiscoveryModeChanged({ active: true }), (ui) => ui.onDiscoverySettingsChanged({ settings: {} })]) {
            const ui = panel();
            event(ui);
            await drain();
            expect(ui.log).toEqual([]);
            await show(ui);
            expect(builds(ui)).toHaveLength(1);
        }
    });
    it('on and off again while hidden: one build, discovery off', async () => {
        const ui = panel();
        ui.onDiscoveryModeChanged({ active: true });
        ui.onDiscoveryModeChanged({ active: false });
        await show(ui);
        expect(builds(ui)).toEqual(['build Menu+Town discovery false hidden']);
    });
    it('discoveries alone: one recolour on the show, and the view is fitted as on any show', async () => {
        settings.set(MODE, true);
        const ui = panel();
        ui.isDiscoveryModeActive = true;
        for (let i = 0; i < 20; i += 1) await ui.onDiscoveryChanged();
        expect(ui.log).toEqual([]);
        await show(ui);
        expect(ui.log.sort()).toEqual(['fit', 'recolour']);
    });
    it('a visible panel draws at once, as before', async () => {
        const ui = panel({ visible: true });
        ui.onDiscoveryModeChanged({ active: true });
        ui.onDiscoverySettingsChanged({ settings: {} });
        await drain();
        expect(builds(ui)).toHaveLength(2);
    });
});

describe('a world loaded into a hidden panel', () => {
    it('its first snapshot builds nothing, and nothing of it reaches the old nodes, a region of the same name included', async () => {
        const ui = panel();
        ui.whenVisible('rebuild', () => ui.loadGraphData()); // stateManager:rulesLoaded
        sm.staticData = world('Menu', 'Cave');
        for (let i = 0; i < 3; i += 1) ui.onStateUpdate({ snapshot: sm.snapshot });
        ui.updatePlayerLocation('Menu');
        ui.updatePlayerLocation('Cave');
        ui.onPathUpdate({ path: [1, 2] });
        await ui.onDiscoveryChanged();
        await drain();
        expect(ui.log).toEqual([]);
        await show(ui);
        expect(builds(ui)).toEqual(['build Menu+Cave discovery false hidden']);
        ui.updatePlayerLocation('Cave');
        expect(ui.log.at(-1)).toBe('player Cave');
    });
    it('the catch-up alone (no waiting rebuild, no graph yet): nothing hidden, the first show builds', async () => {
        const ui = panel({ drawn: [], built: false });
        ui.onStateUpdate({ snapshot: sm.snapshot });
        ui.onStateUpdate({ snapshot: sm.snapshot });
        await drain();
        expect(ui.log).toEqual([]);
        await show(ui);
        expect(builds(ui)).toHaveLength(1);
    });
    it('the same world with a rebuild waiting: checks and moves are drawn at once, as before', () => {
        const ui = panel();
        ui.onDiscoveryModeChanged({ active: true });
        ui.onStateUpdate({ snapshot: sm.snapshot });
        ui.updatePlayerLocation('Town');
        expect(ui.log).toEqual(['recolour', 'player Town']);
    });
});

describe('after the rebuild that waited', () => {
    it('a centring asked for while hidden is made when the layout has ended, not before it', async () => {
        const ui = panel();
        ui.pendingCentreOn = 'Town';
        ui.onDiscoveryModeChanged({ active: true });
        await show(ui);
        expect(ui.log.filter((l) => l.startsWith('centre'))).toEqual([]);
        settle(ui);
        settle(ui);
        expect(ui.log.filter((l) => l.startsWith('centre'))).toHaveLength(1);
    });
    it('without a rebuild the centring is made on the show', async () => {
        const ui = panel();
        ui.pendingCentreOn = 'Town';
        await show(ui);
        expect(ui.log).toEqual(['centre Town']);
    });
    it('the path is marked again once, and the labels written after it', async () => {
        const ui = panel();
        game.path = [1, 2, 3];
        ui.onDiscoveryModeChanged({ active: true });
        await show(ui);
        ui.log.length = 0;
        settle(ui);
        expect(ui.log).toEqual(['path 3', 'recolour']);
        settle(ui);
        expect(ui.log).toHaveLength(2);
    });
    it('a world loaded meanwhile: its own path is marked, not the one before, though both have a Menu', async () => {
        const ui = panel();
        game.path = [1, 2, 3];
        ui.onPathUpdate({ path: game.path });
        sm.staticData = world('Menu', 'Cave');
        ui.onStateUpdate({ snapshot: sm.snapshot });
        game.path = [];
        await show(ui);
        ui.log.length = 0;
        settle(ui);
        expect(ui.log).toEqual(['path 0', 'recolour']);
    });
    it('a rebuild without a layout: the centring and the path at once, and nothing left for a later layout', async () => {
        const ui = panel({ outcome: 'no layout' });
        ui.pendingCentreOn = 'Town';
        ui.onDiscoveryModeChanged({ active: true });
        await show(ui);
        expect(ui.log.slice(1)).toEqual(['centre Town', 'path 0', 'recolour']);
        ui.log.length = 0;
        settle(ui);
        ui.pendingCentreOn = 'Menu';
        await show(ui);
        expect(ui.log).toEqual(['centre Menu']);
    });
    it('a rebuild that fails marks no path on the old nodes, and the next show is an ordinary one', async () => {
        const ui = panel({ outcome: 'fails' });
        sm.staticData = world('Menu', 'Cave');
        ui.onStateUpdate({ snapshot: sm.snapshot });
        await show(ui);
        expect(ui.log).toEqual([]);
        await show(ui);
        expect(ui.log).toEqual(['fit']);
    });
    it('a layout that was replaced and never ended does not hold back a later centring', async () => {
        const ui = panel();
        ui.onDiscoveryModeChanged({ active: true });
        await show(ui);
        ui.isLayoutRunning = false; // superseded, no settle
        ui.pendingCentreOn = 'Town';
        await show(ui);
        expect(ui.log.at(-1)).toBe('centre Town');
    });
});
