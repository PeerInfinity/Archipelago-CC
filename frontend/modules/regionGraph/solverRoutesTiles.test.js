/**
 * ⛓ SOLVER ROUTES ON THE TILES (slice `region-tiles-solver-path`; ⚖ the user 2026-11-30T02:26:21.441Z) — the panels'
 * side, over the frozen seedling_playthrough graph (the harness of `nodeLook.test.js`):
 *   - the toggle: ON (the schema default) = the map look wants the routes and draws `drawCellRoute` per shown cell;
 *     OFF = no want, no listener, and NOT ONE `drawCellRoute` call in a paint (zero cost on the tile);
 *   - the map look wants only while it is ON (graph look: no want even with the toggle on);
 *   - an update on a HIDDEN panel asks no paint; showing it asks exactly one; on a shown panel one per update;
 *   - the Region Map's `_drawRoute` goes through the same shared call; both keys are in their panel's schema.
 * Mutants (run during development): the `enabled` guard dropped from mapLookLayer.paint -> 'OFF …' reds; the hidden check
 * dropped from the consumer -> 'HIDDEN …' reds; `_syncSolverRoutes` ignoring `this.on` -> 'graph look …' reds.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, afterEach } from 'vitest';

const sm = { staticData: null, snapshot: null, rules: null };
vi.mock('./index.js', () => ({
    getNodeLabelProvider: () => null,
    getEdgeVisibilityFilter: () => null,
    getAccessibilityVisibilityFilter: () => null,
    getModuleEventBus: () => ({ publish() {} }),
    moduleDispatcher: null,
}));
vi.mock('../stateManager/index.js', () => ({
    stateManagerProxySingleton: {
        getStaticData: () => sm.staticData,
        getLatestStateSnapshot: () => sm.snapshot,
        getStartRegions: () => sm.snapshot?.startRegions?.default ?? [],
    },
    getLastRawJsonData: () => (sm.rules ? { rawJsonData: sm.rules, selectedPlayerInfo: { playerId: '1' } } : null),
}));
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d, updateSetting: async () => {} } }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({
    default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: (rule) => JSON.stringify(rule).length % 3 !== 0 }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
// The shared cell drawing, spied (the real functions run).
const calls = vi.hoisted(() => ({ art: [], squares: [], label: [], placeholder: [], route: [] }));
vi.mock('../regionMap/regionMapCellDraw.js', async (orig) => {
    const real = await orig();
    const spy = (name, fn) => (ctx, p) => { calls[name].push(p.frame?.key); return fn(ctx, p); };
    return {
        ...real,
        drawCellArt: spy('art', real.drawCellArt),
        drawCellSquares: spy('squares', real.drawCellSquares),
        drawCellLabel: spy('label', real.drawCellLabel),
        drawPlaceholderCell: spy('placeholder', real.drawPlaceholderCell),
        drawCellRoute: spy('route', real.drawCellRoute),
    };
});

// ⛓ The shipped Seedling atlases → the FROZEN ones the frozen rules were cut against (regionGraphElements.testkit.js
// `FROZEN_ATLASES`): a live restamp (L25) would otherwise leave every frozen `atlas_ref` resolving to nothing.
vi.mock('../flashPanel/atlases/seedling-playthrough.json', async () => ({ default: (await import('./regionGraphElements.testkit.js')).loadFrozenAtlas('seedling-playthrough') }));
vi.mock('../flashPanel/atlases/seedling.json', async () => ({ default: (await import('./regionGraphElements.testkit.js')).loadFrozenAtlas('seedling') }));
await import('../flashPanel/flashSeedlingLibrary.js');
const { GraphDataManager } = await import('./graphDataManager.js');
const { GraphInteractionManager } = await import('./graphInteractionManager.js');
const { MapLookLayer } = await import('./mapLookLayer.js');
const { RegionMapUI } = await import('../regionMap/regionMapUI.js');
const { solveRoutes } = await import('../flashPanel/seedlingSolveRoutes.js');
const { SHOW_SOLVER_ROUTES_KEY } = await import('./mapLookLayer.js');
const kit = await import('./regionGraphElements.testkit.js');

const HERE = dirname(fileURLToPath(import.meta.url));
const cytoscape = kit.loadCytoscape();

/** A no-op 2D context that answers what the drawing reads. */
const fakeCtx = () => new Proxy({ measureText: (t) => ({ width: String(t).length * 6 }) },
    { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
const fakeCanvas = () => ({ isConnected: true, width: 0, height: 0, dataset: {}, getContext: () => fakeCtx(), remove() {} });

/** Build the frozen graph with the map look on; → { ui, layer }. */
function build({ visible = true } = {}) {
    const rules = kit.loadFrozenRules('seedling_playthrough');
    const regions = kit.regionsOf(rules);
    sm.rules = rules;
    sm.staticData = { regions, exits: null };
    sm.snapshot = kit.threeStates(rules, regions).find((s) => s.name === 'mid').snapshot;
    const ui = kit.makeUi(cytoscape, { cy: cytoscape({ headless: true, styleEnabled: true }), subRegionView: 'merged', nodeLook: 'map',
        isPanelVisible: () => visible });
    ui.graphContainer = { clientWidth: 1600, clientHeight: 1000, style: {}, appendChild() {} };
    ui.mapLook = new MapLookLayer(ui);
    new GraphDataManager(ui).buildGraphFromRegions(regions, null);
    const layer = ui.mapLook;
    layer.canvas = fakeCanvas();
    ui.cy.nodes().forEach((n, i) => { n.position({ x: 50 + (i % 15) * 100, y: 50 + Math.floor(i / 15) * 100 }); });
    return { ui, layer, setVisible: (v) => { visible = v; } };
}

const layers = [];
afterEach(() => { for (const l of layers.splice(0)) l.dispose(); for (const k of Object.keys(calls)) calls[k].length = 0; });

describe('⛓ SOLVER ROUTES — the Region Graph map look', () => {
    it('ON (default): wants the routes while the look is on; each shown cell gets ONE drawCellRoute', () => {
        const { layer } = build();
        layers.push(layer);
        expect(layer.solverRoutesToggle).toBe(true);
        expect(layer.on).toBe(true);
        expect(layer.solverRoutes.enabled).toBe(true);
        expect(solveRoutes.owners).toContain('regionGraph:mapLook');
        for (const k of Object.keys(calls)) calls[k].length = 0;
        layer.paint();
        expect(calls.route.length).toBe(calls.art.length);
        expect(calls.route.length).toBeGreaterThan(0);
        expect(layer.stats.routes).toBe(0); // no solve ran: nothing drawn, honestly
    });

    it('OFF: no want, and NOT ONE drawCellRoute call in a paint; back ON wants again', () => {
        const { layer } = build();
        layers.push(layer);
        layer.setSolverRoutes(false);
        expect(layer.solverRoutes.enabled).toBe(false);
        expect(solveRoutes.owners).not.toContain('regionGraph:mapLook');
        for (const k of Object.keys(calls)) calls[k].length = 0;
        layer.paint();
        expect(calls.art.length).toBeGreaterThan(0);
        expect(calls.route).toEqual([]);
        layer.setSolverRoutes(true);
        expect(solveRoutes.owners).toContain('regionGraph:mapLook');
    });

    it('graph look: no want even with the toggle on (no tile to draw on); disposed: released', () => {
        const { ui, layer } = build();
        ui.nodeLook = 'graph';
        layer.sync();
        expect(layer.on).toBe(false);
        expect(layer.solverRoutes.enabled).toBe(false);
        expect(solveRoutes.wants).toBe(0);
        ui.nodeLook = 'map';
        layer.sync();
        expect(solveRoutes.wants).toBe(1);
        layer.dispose();
        expect(solveRoutes.wants).toBe(0);
        expect(solveRoutes.isOpen).toBe(false);
    });

    it('HIDDEN: an update asks no paint (the store keeps being fed); showing it asks exactly ONE; shown: one per update', () => {
        const { layer, setVisible } = build({ visible: false });
        layers.push(layer);
        const asked = [];
        layer.solverRoutes.requestPaint = () => asked.push(1);
        expect(solveRoutes.isOpen).toBe(true); // fed while hidden
        layer.solverRoutes._onEvent({ level: 12, final: false });
        layer.solverRoutes._onEvent({ level: 12, final: true });
        expect(asked).toEqual([]);
        setVisible(true);
        expect(layer.solverRoutes.onShow()).toBe(true);
        expect(asked).toEqual([1]);
        expect(layer.solverRoutes.onShow()).toBe(false); // nothing more pending
        layer.solverRoutes._onEvent({ level: 12, final: false });
        expect(asked).toEqual([1, 1]);
    });

    it('the key and its schema: moduleSettings.regionGraph.showSolverRoutes, default true, in the panel\'s schema', () => {
        expect(SHOW_SOLVER_ROUTES_KEY).toBe('moduleSettings.regionGraph.showSolverRoutes');
        const src = readFileSync(join(HERE, 'index.js'), 'utf8');
        expect(src).toMatch(/showSolverRoutes: \{ \.\.\.SHOW_SOLVER_ROUTES_SCHEMA \}/);
    });
});

describe('⛓ SOLVER ROUTES — the Region Map', () => {
    it('_drawRoute goes through the shared drawCellRoute; its key is in the schema, default true', async () => {
        const { layer } = build();
        layers.push(layer);
        const key = [...layer.model.cells.keys()].find((k) => layer.model.cells.get(k).region);
        const map = Object.create(RegionMapUI.prototype);
        Object.assign(map, { model: layer.model, camera: { x: 0, y: 0, zoom: 1 }, vp: { w: 800, h: 600 }, dpr: 1, source: null });
        const stats = { routes: 0, liveRoutes: 0 };
        calls.route.length = 0;
        map._drawRoute(fakeCtx(), layer.frames.get(key), stats);
        expect(calls.route).toEqual([key]);
        expect(stats.routes).toBe(0);
        const { REGION_MAP_SETTINGS_SCHEMA, REGION_MAP_SETTING_DEFAULTS } = await import('../regionMap/regionMapSettings.js');
        expect(REGION_MAP_SETTINGS_SCHEMA.properties.showSolverRoutes.default).toBe(true);
        expect(REGION_MAP_SETTING_DEFAULTS.showSolverRoutes).toBe(true);
    });
});
