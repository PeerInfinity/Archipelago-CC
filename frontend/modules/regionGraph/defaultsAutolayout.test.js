/**
 * ⛓ region-graph-defaults-autolayout — the four new defaults, and the Direction-aware layout running by itself.
 *
 * ⚖ The user, 2026-11-30T02:26:21.441Z: Draw as = "Merged into one node per region", Node look = "Region map cells",
 * Exits used = "All doors", Floor grouping = "Soft pull together"; "Run Direction-aware layout" runs automatically when
 * the loaded data has what it needs. 2026-11-30T02:39:23.575Z: "On load, unless I chose". 2026-11-30T02:51:17.038Z: an
 * option for using a world's grid positions, default on.
 *
 * Over FROZEN fixtures only (`regionGraphElements.testkit.js`: rules AND the Seedling atlases they were cut against; the
 * maze one is `mazeRoom/fixtures/region-map-hooks/`). The panel's `runLayout` is the real one; `runDirectionLayout` is
 * the real one, spied on and placed at once (`animate: false`).
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach } from 'vitest';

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
const store = vi.hoisted(() => new Map());
vi.mock('../../app/core/settingsManager.js', () => ({ default: {
    getSetting: async (k, d) => (store.has(k) ? store.get(k) : d),
    updateSetting: async (k, v) => { store.set(k, v); },
} }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({
    default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: (rule) => JSON.stringify(rule).length % 3 !== 0 }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
vi.mock('../flashPanel/atlases/seedling-playthrough.json', async () => ({ default: (await import('./regionGraphElements.testkit.js')).loadFrozenAtlas('seedling-playthrough') }));
vi.mock('../flashPanel/atlases/seedling.json', async () => ({ default: (await import('./regionGraphElements.testkit.js')).loadFrozenAtlas('seedling') }));
await import('../flashPanel/flashSeedlingLibrary.js');
await import('../mazeRoom/mazeRoomLibrary.js');
const { GraphDataManager } = await import('./graphDataManager.js');
const { LayoutControlsManager } = await import('./layoutControlsManager.js');
const { MapLookLayer } = await import('./mapLookLayer.js');
const { RegionGraphUI } = await import('./regionGraphUI.js');
const G = await import('./subRegionGroups.js');
const N = await import('./nodeLook.js');
const F = await import('./floorGroups.js');
const D = await import('./directionLayout.js');
const A = await import('./autoLayout.js');
const { exitTileOf } = await import('../regionMap/regionMapModel.js');
const kit = await import('./regionGraphElements.testkit.js');

const HERE = dirname(fileURLToPath(import.meta.url));
const cytoscape = kit.loadCytoscape();
const NODE_STYLE = [{ selector: 'node', style: { width: 60, height: 45, 'border-width': 2, shape: 'ellipse' } }];
const digest = (positions) => createHash('sha256').update(D.positionsKey(positions)).digest('hex').slice(0, 16);
const mazeFrozen = (name) => JSON.parse(gunzipSync(readFileSync(join(HERE, '..', 'mazeRoom', 'fixtures', 'region-map-hooks', `${name}.rules.json.gz`))).toString('utf8'));

/** The fixtures: name → frozen rules. */
const WORLDS = {
    seedling_playthrough: () => kit.loadFrozenRules('seedling_playthrough'),
    seedling_playthrough_maze: () => mazeFrozen('seedling_playthrough_maze.layout'),
    seedling_generated_room: () => kit.loadFrozenRules('seedling_generated_room'),
    procgen_maze: () => kit.loadFrozenRules('procgen_maze'),
    alttp: () => kit.loadFrozenRules('alttp'),
    noiz2sa_substrate_test: () => kit.loadFrozenRules('noiz2sa_substrate_test'),
};

/**
 * The panel's graph for `world` at the NEW defaults (no view / look given: the ui reads them as the panel does, from
 * the schema), with the panel's real `runLayout` and a spied `runDirectionLayout` → { ui, lcm, calls }. `ui` reused:
 * a second world loaded into the SAME panel (the rules-load path: rebuild, then the forced re-layout).
 */
function load(world, { ui = null, useGrid } = {}) {
    const rules = WORLDS[world]();
    const regions = kit.regionsOf(rules);
    sm.rules = rules;
    sm.staticData = { regions, exits: null };
    sm.snapshot = kit.threeStates(rules, regions).find((s) => s.name === 'mid').snapshot;
    let fresh = false;
    if (!ui) {
        fresh = true;
        ui = kit.makeUi(cytoscape, {
            cy: cytoscape({ headless: true, styleEnabled: true, style: NODE_STYLE }),
            subRegionView: G.normaliseSubRegionView(undefined), nodeLook: N.normaliseNodeLook(undefined),
            overlayManager: { presizeNodes() {} },
            runLayout(force) { return ui.layoutControlsManager.runLayout(force); },
        });
        ui.graphContainer = null;
        ui.mapLook = new MapLookLayer(ui);
        ui.dataManager = new GraphDataManager(ui);
        ui.layoutControlsManager = new LayoutControlsManager(ui);
        ui.calls = [];
        const lcm = ui.layoutControlsManager;
        const real = lcm.runDirectionLayout.bind(lcm);
        lcm.runDirectionLayout = (o = {}) => { ui.calls.push(o); return real({ ...o, animate: false }); };
    }
    if (useGrid !== undefined) ui.useGridPositions = useGrid;
    ui.mapLook.model = null; // a new world: the map model is rebuilt from the new rules
    ui.mapLook.source = null;
    RegionGraphUI.prototype.captureGridLayoutFromRules.call(ui, { rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } });
    // The build lays out (merged's own store is empty here: `runLayout(false)`), as the panel's does on a load. (On a
    // RELOAD the panel also calls `runLayout(true)`, a no-op while that layout animates; placed at once here, it would
    // be a second run the app never makes.)
    ui.dataManager.buildGraphFromRegions(regions, null);
    ui.graphInitialized = true;
    return { ui, lcm: ui.layoutControlsManager, calls: ui.calls, fresh };
}

const laidPositions = (ui) => new Map(ui.cy.nodes().filter((n) => !n.hasClass('player') && !n.hasClass('location-node'))
    .map((n) => [n.id(), { ...n.position() }]));

beforeEach(() => { A.resetLayoutPicked(); store.clear(); });

describe('⛓ 1. the four new defaults (schema only)', () => {
    it('Draw as = merged, Node look = map, Exits used = all, Floor grouping = soft; Use grid positions = on', () => {
        expect(G.SUB_REGION_VIEW_SCHEMA.default).toBe('merged');
        expect(G.SUB_REGION_VIEW_LABELS[G.SUB_REGION_VIEW_SCHEMA.default]).toBe('Merged into one node per region');
        expect(N.NODE_LOOK_SCHEMA.default).toBe('map');
        expect(N.NODE_LOOK_LABELS[N.NODE_LOOK_SCHEMA.default]).toBe('Region Map cells');
        expect(D.DIRECTION_EXITS_SCHEMA.default).toBe('all');
        expect(D.DIRECTION_EXITS_LABELS[D.DIRECTION_EXITS_SCHEMA.default]).toBe('All doors');
        expect(F.FLOOR_GROUPING_SCHEMA.default).toBe('soft');
        expect(F.FLOOR_GROUPING_LABELS[F.FLOOR_GROUPING_SCHEMA.default]).toBe('Soft pull together');
        expect(A.USE_GRID_POSITIONS_SCHEMA).toMatchObject({ type: 'boolean', default: true });
        expect([A.normaliseUseGridPositions(undefined), A.normaliseUseGridPositions('no'), A.normaliseUseGridPositions(false)])
            .toEqual([true, true, false]);
    });
    it('the panel registers Use grid positions; no settings file sets any of the five keys', () => {
        const src = readFileSync(join(HERE, 'index.js'), 'utf8');
        expect(src).toMatch(/useGridPositions: \{ \.\.\.USE_GRID_POSITIONS_SCHEMA \}/);
        for (const f of ['settings.json', 'settings.default.json']) {
            let text = '';
            try { text = readFileSync(join(HERE, '..', '..', 'settings', f), 'utf8'); } catch { continue; }
            for (const k of ['subRegionView', 'nodeLook', 'directionExits', 'floorGrouping', 'useGridPositions']) expect(text, `${f} ${k}`).not.toMatch(new RegExp(`"${k}"`));
        }
    });
    it('a fresh panel reads them with no call-site default', async () => {
        const { ui, lcm } = load('alttp');
        expect([ui.subRegionView, ui.nodeLook]).toEqual(['merged', 'map']);
        await lcm.loadDirectionSettings();
        expect(ui.directionSettings.exits).toBe('all');
        expect(ui.groupingSettings.grouping).toBe('soft');
        expect(ui.useGridPositions).toBe(true);
    });
});

describe('⛓ 2. directionLayoutSupported: does the loaded world give the layout anything to work with?', () => {
    // [world, supported with `all`, with `border`, grid positions] — measured over the frozen fixtures.
    const WANT = [
        ['seedling_playthrough', true, true, false],
        ['seedling_playthrough_maze', true, true, false],
        ['seedling_generated_room', true, true, true],
        ['procgen_maze', true, true, true],
        ['alttp', false, false, false],
        ['noiz2sa_substrate_test', false, false, true],
    ];
    for (const [world, all, border, grid] of WANT) {
        it(`${world}: all ${all}, border ${border}, grid ${grid}`, () => {
            const { ui, lcm } = load(world);
            const got = ui.mapLook.regionMapModel();
            const sidecars = got?.rules?.preset_sidecars?.['1'] ?? null;
            const counts = (exits) => (got?.model && sidecars ? D.exitDirections({ sidecars, model: got.model, tileOf: exitTileOf, exits }).counts : null);
            expect(D.directionLayoutSupported({ sidecars, model: got?.model, tileOf: exitTileOf, exits: 'all' })).toBe(all);
            expect(D.directionLayoutSupported({ sidecars, model: got?.model, tileOf: exitTileOf, exits: 'border' })).toBe(border);
            expect(lcm.directionSupport().supported).toBe(all); // the panel's, at the default Exits used = all
            expect(!!ui.gridLayout?.size).toBe(grid);
            // eslint-disable-next-line no-console
            console.log(`[supported] ${world} regions=${sm.staticData.regions.size} grid=${ui.gridLayout?.size ?? 0} `
                + `all=${all} (${counts('all')?.withDirection ?? 0}/${counts('all')?.exits ?? 0}) border=${border} (${counts('border')?.withDirection ?? 0})`);
        });
    }
    it('the threshold is one exit with a direction; no model, no sidecars or no tileOf → false', () => {
        const model = { cells: new Map([['A', { members: ['A'], extent: { w: 20, h: 10 } }], ['B', { members: ['B'], extent: { w: 20, h: 10 } }]]) };
        const tileOf = (e) => (Number.isFinite(e.x) ? [e.x, e.y] : null);
        const one = { A: { playable_payload: { exits: [{ targetRegion: 'B', x: 19, y: 5 }] } }, B: { playable_payload: { exits: [] } } };
        const interior = { A: { playable_payload: { exits: [{ targetRegion: 'B', x: 15, y: 5 }] } }, B: { playable_payload: { exits: [] } } };
        const none = { A: { playable_payload: { exits: [{ targetRegion: 'B' }] } }, B: { playable_payload: { exits: [] } } };
        expect(D.directionLayoutSupported({ sidecars: one, model, tileOf, exits: 'border' })).toBe(true);
        expect(D.directionLayoutSupported({ sidecars: interior, model, tileOf, exits: 'border' })).toBe(false);
        expect(D.directionLayoutSupported({ sidecars: interior, model, tileOf, exits: 'all' })).toBe(true);
        expect(D.directionLayoutSupported({ sidecars: interior, model, tileOf })).toBe(true); // the default: all
        expect(D.directionLayoutSupported({ sidecars: none, model, tileOf })).toBe(false);
        expect(D.directionLayoutSupported({ sidecars: one, model: null, tileOf })).toBe(false);
        expect(D.directionLayoutSupported({ sidecars: null, model, tileOf })).toBe(false);
        expect(D.directionLayoutSupported({ sidecars: one, model })).toBe(false);
        expect(D.directionLayoutSupported()).toBe(false);
    });
});

describe('⛓ 3. the automatic choice (pure)', () => {
    it('grid (when used) > Direction-aware (supported, not picked) > today\'s', () => {
        const c = (o) => A.automaticLayoutChoice(o);
        expect(c({ hasGrid: true, useGrid: true, supported: true })).toBe('procgen-grid');
        expect(c({ hasGrid: true, useGrid: true, supported: false })).toBe('procgen-grid');
        expect(c({ hasGrid: true, useGrid: false, supported: true })).toBe('direction-aware');
        expect(c({ hasGrid: true, useGrid: false, supported: false })).toBe('auto');
        expect(c({ hasGrid: false, supported: true })).toBe('direction-aware');
        expect(c({ hasGrid: false, supported: true, picked: true })).toBe('auto');
        expect(c({ hasGrid: true, useGrid: true, supported: true, picked: true })).toBe('procgen-grid');
        expect(c({ hasGrid: false, supported: false })).toBe('auto');
        expect(c()).toBe('auto');
    });
    it('the pick is held once per page session, never persisted', () => {
        expect(A.layoutPicked()).toBe(null);
        A.markLayoutPicked('preset:cose');
        A.markLayoutPicked('apply');
        expect(A.layoutPicked().how).toBe('preset:cose'); // the first pick
        const src = readFileSync(join(HERE, 'autoLayout.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        expect(src).not.toMatch(/settingsManager|localStorage|sessionStorage|updateSetting/);
    });
    it('only the DOM listeners mark a pick: the Layout Preset change, Apply, Run Direction-aware layout', () => {
        const editor = readFileSync(join(HERE, 'regionGraphLayoutEditor.js'), 'utf8');
        const lcmSrc = readFileSync(join(HERE, 'layoutControlsManager.js'), 'utf8');
        expect(editor.match(/markLayoutPicked\(/g)?.length).toBe(2);
        expect(editor).toMatch(/layoutPreset\.addEventListener\('change', \(e\) => \{\n\s+const preset = e\.target\.value;\n(?:\s+\/\/.*\n)?\s+markLayoutPicked\(/);
        expect(editor).toMatch(/applyLayout\.addEventListener\('click', \(\) => \{\n\s+markLayoutPicked\('apply'\)/);
        expect(lcmSrc.match(/markLayoutPicked\(/g)?.length).toBe(1);
        expect(lcmSrc).toMatch(/#runDirectionLayout'\)\?\.addEventListener\('click', \(\) => \{\n\s+markLayoutPicked\('run-direction-layout'\)/);
    });
});

describe('⛓ 4. it runs by itself: once on a supported load, never on an unsupported one, not after a pick', () => {
    it('seedling_playthrough (fresh load, new defaults): ONE automatic Direction-aware run, the status line says so', () => {
        const { ui, lcm, calls } = load('seedling_playthrough');
        expect(calls).toEqual([{ auto: true }]);
        expect(ui.lastAutoLayout).toMatchObject({ choice: 'direction-aware', hasGrid: false, supported: true, picked: null });
        expect(ui.currentLayoutPreset).toBe('direction-aware');
        expect(ui.lastDirectionLayout.auto).toBe(true);
        expect(ui.lastDirectionLayout.settings.exits).toBe('all');
        expect(ui.lastDirectionLayout.grouping.grouping).toBe('soft');
        expect(ui.lastDirectionLayout.view).toBe('merged');
        expect(ui.lastDirectionLayout.nodeLook).toBe('map');
        expect(ui.lastDirectionLayout.overlaps).toBe(0);
        // The positions drawn are the Direction-aware layout's (a fresh build of the same inputs), not a spring layout's.
        const drawn = digest(laidPositions(ui));
        const again = load('seedling_playthrough');
        expect(digest(laidPositions(again.ui))).toBe(drawn); // determinism: same digest twice
        const built = lcm.buildDirectionLayout();
        const want = new Map([...laidPositions(ui)].map(([id, p]) => [id, built.positions.get(id) ?? p]));
        expect(drawn).toBe(digest(want));
        // eslint-disable-next-line no-console
        console.log(`[autorun] seedling_playthrough nodes=${ui.lastDirectionLayout.nodes} withDirection=${ui.lastAutoLayout.withDirection} `
            + `decide=${ui.lastAutoLayout.decideMs.toFixed(1)}ms layout=${ui.lastAutoLayout.totalMs.toFixed(0)}ms digest=${drawn}`);
    });
    it('alttp: no automatic run; today\'s choice exactly (the preset reads as before)', () => {
        const { ui, calls } = load('alttp');
        expect(calls).toEqual([]);
        expect(ui.lastAutoLayout).toMatchObject({ choice: 'auto', supported: false });
        expect(['cose', 'hierarchical-auto']).toContain(ui.currentLayoutPreset);
    });
    it('after a user pick: no automatic run on the next load (today\'s choice)', () => {
        A.markLayoutPicked('preset:cose');
        const { ui, calls } = load('seedling_playthrough');
        expect(calls).toEqual([]);
        expect(ui.lastAutoLayout).toMatchObject({ choice: 'auto', supported: true, picked: 'preset:cose' });
        expect(ui.currentLayoutPreset).not.toBe('direction-aware');
    });
    it('a second load (another world) runs again; Re-layout re-runs the automatic choice; a pick then stops it', () => {
        const first = load('seedling_playthrough');
        expect(first.calls.length).toBe(1);
        load('alttp', { ui: first.ui });
        expect(first.calls.length).toBe(1); // unsupported: not run
        expect(first.ui.lastAutoLayout.choice).toBe('auto');
        load('seedling_playthrough_maze', { ui: first.ui });
        expect(first.calls.length).toBe(2);
        expect(first.calls[1]).toEqual({ auto: true });
        first.lcm.runLayout(true); // Re-layout (graphInteractionManager's #relayout: runLayout(true)) is not a pick
        expect(first.calls.length).toBe(3);
        A.markLayoutPicked('apply');
        load('seedling_playthrough', { ui: first.ui });
        expect(first.calls.length).toBe(3);
        expect(first.ui.lastAutoLayout.picked).toBe('apply');
    });
});

describe('⛓ 5. Use grid positions', () => {
    it('grid + directions (seedling_generated_room, procgen_maze): on → Procgen Grid, no automatic run; off → Direction-aware', () => {
        for (const world of ['seedling_generated_room', 'procgen_maze']) {
            const on = load(world);
            expect(on.ui.useGridPositions ?? true).toBe(true);
            expect(on.calls, world).toEqual([]);
            expect(on.ui.lastAutoLayout).toMatchObject({ choice: 'procgen-grid', hasGrid: true });
            expect(on.ui.currentLayoutPreset).toBe('procgen-grid');
            const off = load(world, { useGrid: false });
            expect(off.ui.lastAutoLayout).toMatchObject({ choice: 'direction-aware', hasGrid: true, useGrid: false, supported: true });
            expect(off.calls, world).toEqual([{ auto: true }]);
            expect(off.ui.currentLayoutPreset).toBe('direction-aware');
        }
    });
    it('grid only (noiz2sa_substrate_test): on → Procgen Grid; off → today\'s non-grid choice', () => {
        const on = load('noiz2sa_substrate_test');
        expect(on.ui.lastAutoLayout).toMatchObject({ choice: 'procgen-grid' });
        expect(on.ui.currentLayoutPreset).toBe('procgen-grid');
        const off = load('noiz2sa_substrate_test', { useGrid: false });
        expect(off.calls).toEqual([]);
        expect(off.ui.lastAutoLayout).toMatchObject({ choice: 'auto', hasGrid: true, useGrid: false, supported: false });
        expect(['cose', 'hierarchical-auto']).toContain(off.ui.currentLayoutPreset);
    });
    it('changing it re-runs the automatic choice (not a pick); after a pick it changes the setting only', async () => {
        const { ui, lcm, calls } = load('seedling_generated_room');
        expect(ui.currentLayoutPreset).toBe('procgen-grid');
        store.set(A.USE_GRID_POSITIONS_KEY, false);
        expect(await lcm.onUseGridPositionsChanged()).toBe(true);
        expect(ui.useGridPositions).toBe(false);
        expect(calls).toEqual([{ auto: true }]);
        expect(ui.currentLayoutPreset).toBe('direction-aware');
        expect(A.layoutPicked()).toBe(null);
        store.set(A.USE_GRID_POSITIONS_KEY, true);
        await lcm.onUseGridPositionsChanged();
        expect(ui.currentLayoutPreset).toBe('procgen-grid');
        A.markLayoutPicked('preset:cose');
        store.set(A.USE_GRID_POSITIONS_KEY, false);
        expect(await lcm.onUseGridPositionsChanged()).toBe(false);
        expect(ui.useGridPositions).toBe(false);
        expect(ui.currentLayoutPreset).toBe('procgen-grid'); // nothing re-ran
    });
});

describe('⛓ 6. a HIDDEN panel puts its work off to the next show (⚖ js-25 / archipelago-cc-23, 2026-11-30)', () => {
    const P = RegionGraphUI.prototype;
    const panel = (w, h) => ({ graphContainer: { getBoundingClientRect: () => ({ width: w, height: h }) }, isPanelVisible: P.isPanelVisible, onDeferredRebuildSettled() {} });
    it('visible: the work runs now; hidden: it is recorded, not run', () => {
        const ui = panel(800, 600);
        let n = 0;
        P.whenVisible.call(ui, 'rebuild', () => { n += 1; });
        expect([n, ui.hiddenWork]).toEqual([1, undefined]);
        const h = panel(0, 0);
        expect(P.isPanelVisible.call(h)).toBe(false);
        P.whenVisible.call(h, 'rebuild', () => { n += 1; });
        P.whenVisible.call(h, 'rebuild', () => { n += 1; }); // a second world load: still ONE rebuild owed
        expect(n).toBe(1);
        expect(h.hiddenWork.deferred).toBe(2);
        expect(h.hiddenWork.pending.size).toBe(1);
    });
    it('the show runs it once: a rebuild supersedes the look / re-layout kinds; else each kind once, in order', () => {
        const h = panel(0, 0);
        const ran = [];
        for (const k of ['look', 'rebuild', 'direction', 'useGrid']) P.whenVisible.call(h, k, () => ran.push(k));
        expect(P.flushHiddenWork.call(h)).toBe(true);
        expect(ran).toEqual(['rebuild']);
        expect(P.flushHiddenWork.call(h)).toBe(false); // nothing left: a second show does nothing
        for (const k of ['useGrid', 'direction', 'look']) P.whenVisible.call(h, k, () => ran.push(k));
        P.flushHiddenWork.call(h);
        expect(ran).toEqual(['rebuild', 'look', 'direction', 'useGrid']);
        expect(h.hiddenWork.flushed).toBe(2);
    });
    it('a world load, a rebuilding setting, the node look and the layout settings all go through it; the show flushes', () => {
        const src = readFileSync(join(HERE, 'regionGraphUI.js'), 'utf8');
        expect(src).toMatch(/stateManager:rulesLoaded[\s\S]{0,400}this\.whenVisible\('rebuild', \(\) => this\.loadGraphData\(\)\)/);
        expect(src).toMatch(/graphInitialized\) \{\n\s+this\.whenVisible\('rebuild', \(\) => this\.loadGraphData\(\)\);/);
        expect(src).toMatch(/this\.whenVisible\('look', \(\) => this\.mapLook\?\.sync\(\)\)/);
        expect(src).toMatch(/this\.whenVisible\('direction', /);
        expect(src).toMatch(/this\.whenVisible\('useGrid', /);
        expect(src).toMatch(/onPanelShow\(\) \{[\s\S]{0,400}const flushed = this\.flushHiddenWork\(\);/);
    });
});
