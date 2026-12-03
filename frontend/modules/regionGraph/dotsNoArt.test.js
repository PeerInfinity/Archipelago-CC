/**
 * ⛓ region-graph-dots-no-art — Region Map cells only where there is art.
 *
 * ⚖ The user, session 84c8ab35, 2026-11-30T03:58:42.039Z (AskUserQuestion), "Dots where no art": *"Use the old graph dots
 * for worlds that have no Region Map art, and Region Map cells only where there is art. The setting still says Region Map
 * cells."* The planner (archipelago-cc-23, 2026-11-30): mixed worlds PER NODE (the ruling's "only where there is art").
 *
 * Over FROZEN fixtures (`regionGraphElements.testkit.js`), through the panel's own builder on a headless Cytoscape:
 *   · an all-art world (seedling_playthrough): every node that has a cell still gets it (coverage `all`, no hint);
 *   · a world with no art (alttp): the layer stays OFF, every node and bypass is exactly the `graph` look's, the Region Map
 *     model is never built (not for the art check, not for the automatic layout's support check), the setting still
 *     reads `map`, and the no-art hint shows;
 *   · a mixed world (omsi_substrate_test: two maze levels with art, one omsi level without): cells on the art nodes only,
 *     the rest exactly the `graph` look's node; the mixed hint shows;
 *   · the hint never shows in an all-art world, and the "needs Merged" hint still wins outside `merged`.
 */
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
vi.mock('../flashPanel/atlases/seedling-playthrough.json', async () => ({ default: (await import('./regionGraphElements.testkit.js')).loadFrozenAtlas('seedling-playthrough') }));
vi.mock('../flashPanel/atlases/seedling.json', async () => ({ default: (await import('./regionGraphElements.testkit.js')).loadFrozenAtlas('seedling') }));
await import('../flashPanel/flashSeedlingLibrary.js');
await import('../mazeRoom/mazeRoomLibrary.js');
const { GraphDataManager } = await import('./graphDataManager.js');
const { LayoutControlsManager } = await import('./layoutControlsManager.js');
const M = await import('./mapLookLayer.js');
const N = await import('./nodeLook.js');
const kit = await import('./regionGraphElements.testkit.js');

const cytoscape = kit.loadCytoscape();

/** A stand-in for the Controls: the Node look select and its hint, as `syncNodeLookControl` reads them. */
function fakeControls() {
    const el = (id) => ({ id, value: '', disabled: false, title: '', textContent: N.NODE_LOOK_HINT, dataset: {}, style: { display: 'none' } });
    const els = { '#nodeLook': el('nodeLook'), '#nodeLookHint': el('nodeLookHint') };
    return { querySelector: (q) => els[q] ?? null, els };
}

/** The graph for frozen `preset`, with or without the map look layer; → { ui, layer }. */
function build(preset, { layer = true, ...extra } = {}) {
    const rules = kit.loadFrozenRules(preset);
    const regions = kit.regionsOf(rules);
    sm.rules = rules;
    sm.staticData = { regions, exits: null };
    sm.snapshot = kit.threeStates(rules, regions).find((s) => s.name === 'mid').snapshot;
    const ui = kit.makeUi(cytoscape, { cy: cytoscape({ headless: true, styleEnabled: true }), controlPanel: fakeControls(), ...extra });
    ui.graphContainer = { clientWidth: 1600, clientHeight: 1000, style: {}, appendChild() {} };
    if (layer) ui.mapLook = new M.MapLookLayer(ui);
    new GraphDataManager(ui).buildGraphFromRegions(regions, null);
    return { ui, layer: ui.mapLook ?? null };
}

/** Elements (ids, data, classes) + every node's style bypass and drawn size. */
function capture(ui) {
    const nodes = ui.cy.nodes().map((n) => [n.id(), M.MAP_NODE_STYLE_KEYS.map((k) => (n.pstyle?.(k)?.bypass ? n.style(k) : null)),
        n.outerWidth(), n.outerHeight()]);
    return { elements: kit.serialiseElements(ui.cy), nodes };
}
const graphLook = (preset) => capture(build(preset, { subRegionView: 'merged', nodeLook: 'graph', layer: false }).ui);

const layers = [];
afterEach(() => { for (const l of layers.splice(0)) l.dispose(); });

describe('⛓ cells only where there is art', () => {
    it('an all-art world (seedling_playthrough): every node with a cell keeps it; no hint', () => {
        const { ui, layer } = build('seedling_playthrough', { subRegionView: 'merged', nodeLook: 'map' });
        layers.push(layer);
        expect(layer.on).toBe(true);
        expect(layer.artCoverage()).toBe('all');
        // Every node the pre-slice layer gave a cell (a key with a frame) still has one: the art filter drops none.
        const framed = ui.cy.nodes().filter((n) => {
            const k = M.cellKeyOfNode(n, layer.keyOfRegion);
            return k != null && layer.frames.has(k);
        });
        expect(layer.stats.nodes).toBe(framed.length);
        expect(layer.stats.nodes).toBeGreaterThanOrEqual(115);
        const hint = ui.controlPanel.els['#nodeLookHint'];
        expect(hint.style.display).toBe('none');
        expect(ui.controlPanel.els['#nodeLook'].value).toBe('map');
    });

    it('a world with no art (alttp): the graph look exactly, the model never built, the setting still map, the hint shown', () => {
        const base = graphLook('alttp');
        const { ui, layer } = build('alttp', { subRegionView: 'merged', nodeLook: 'map' });
        layers.push(layer);
        expect(layer.wanted).toBe(true);
        expect(layer.on).toBe(false);
        expect(layer.artCoverage()).toBe('none');
        expect(layer.canvas).toBe(null);
        expect(layer.modelBuilds).toBe(0);
        expect(layer.getDebugState()).toMatchObject({ on: false, artCoverage: 'none', artCells: 0, nodes: 0, modelBuilds: 0 });
        // Every node, its bypass and its drawn size are the graph look's: 0 node pairs overlap that did not at `graph`.
        expect(capture(ui)).toEqual(base);
        // The automatic layout's support check answers without building the model either.
        expect(new LayoutControlsManager(ui).directionSupport().supported).toBe(false);
        expect(layer.modelBuilds).toBe(0);
        // The setting and the control still say Region Map cells; the hint says why the dots.
        expect(ui.nodeLook).toBe('map');
        const select = ui.controlPanel.els['#nodeLook'];
        const hint = ui.controlPanel.els['#nodeLookHint'];
        expect([select.value, select.disabled]).toEqual(['map', false]);
        expect([hint.style.display, hint.textContent]).toEqual(['block', N.NODE_LOOK_NO_ART_HINT]);
        expect(N.NODE_LOOK_NO_ART_HINT).toBe('This world has no Region Map art: drawing graph nodes');
    });

    it('a mixed world (omsi_substrate_test): cells on the art nodes only, graph nodes elsewhere; the mixed hint', () => {
        const base = graphLook('omsi_substrate_test');
        const { ui, layer } = build('omsi_substrate_test', { subRegionView: 'merged', nodeLook: 'map' });
        layers.push(layer);
        expect(layer.on).toBe(true);
        expect(layer.artCoverage()).toBe('mixed');
        expect([...layer._art.keys].sort()).toEqual(['region_0_0', 'region_1_0']);
        const keyed = Object.fromEntries(layer.getDebugState().nodeKeys);
        expect(Object.values(keyed).sort()).toEqual(['region_0_0', 'region_1_0']);
        // The omsi level (no painter) and Menu draw exactly as at `graph`; the two maze levels are cells.
        const now = capture(ui);
        const baseOf = new Map(base.nodes.map((r) => [r[0], r]));
        for (const row of now.nodes) {
            if (keyed[row[0]]) expect(row[1][0]).toBe('rectangle');
            else expect(row).toEqual(baseOf.get(row[0]));
        }
        expect(now.elements).toEqual(base.elements);
        const hint = ui.controlPanel.els['#nodeLookHint'];
        expect([hint.style.display, hint.textContent]).toEqual(['block', N.NODE_LOOK_MIXED_HINT]);
    });

    it('outside merged, the "needs Merged" hint wins; back to graph, no hint at all', () => {
        const { ui, layer } = build('alttp', { subRegionView: 'separate', nodeLook: 'map' });
        layers.push(layer);
        const hint = ui.controlPanel.els['#nodeLookHint'];
        layer.sync();
        expect([hint.style.display, hint.textContent, ui.controlPanel.els['#nodeLook'].disabled]).toEqual(['block', N.NODE_LOOK_HINT, true]);
        ui.subRegionView = 'merged';
        ui.nodeLook = 'graph';
        layer.sync();
        expect(hint.style.display).toBe('none');
        ui.nodeLook = 'map';
        layer.sync();
        expect([hint.style.display, hint.textContent]).toEqual(['block', N.NODE_LOOK_NO_ART_HINT]);
    });

    it('the cheap check: no sidecar naming a painter → no art; a painter substrate → maybe', () => {
        expect(M.sidecarsMayHaveArt(null)).toBe(false);
        expect(M.sidecarsMayHaveArt({ a: { substrate: 'omsi', playable_payload: {} } })).toBe(false);
        expect(M.sidecarsMayHaveArt({ a: { substrate: 'maze', render_hint: 'maze' } })).toBe(false); // no payload
        expect(M.sidecarsMayHaveArt({ a: { substrate: 'maze', render_hint: 'maze', playable_payload: {} } })).toBe(true);
        expect([M.coverageOf(3, 0), M.coverageOf(3, 2), M.coverageOf(3, 3)]).toEqual(['none', 'mixed', 'all']);
        expect([N.artCoverageHint('none'), N.artCoverageHint('mixed'), N.artCoverageHint('all'), N.artCoverageHint(null)])
            .toEqual([N.NODE_LOOK_NO_ART_HINT, N.NODE_LOOK_MIXED_HINT, null, null]);
    });
});
