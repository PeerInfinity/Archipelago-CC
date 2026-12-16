/**
 * ⛓ an-boxes-followups (B): a world with ActionNodes boxes gets the Direction-aware layout by the AUTOMATIC choice, even
 * with no exit directions (`autoLayout.js` `automaticLayoutChoice`'s `alwaysBoxed`, counted in `layoutControlsManager.js`
 * `automaticChoice`). ⚖ the maintainer, session 84c8ab35, 2026-12-08T00:25:50.612Z: "Yes, I want to do these follow ups." (the
 * second: "World with only ActionNodes: its boxes still overlap badly, because it uses a different layout"); the fix that
 * changes WHICH layout such a world gets (archipelago-cc-23), so it reuses the landed block step (`boxedDirectionLayout`).
 * Through the panel's real `runLayout` on a headless Cytoscape (as `defaultsAutolayout.test.js` loads a world):
 *   · the pure rule: grid (used) > Direction-aware (exit directions OR an always-boxed box; not picked) > today's;
 *   · the ActionNodes toy alone, fresh load at the defaults: ONE automatic Direction-aware run; the boxes exist when the
 *     choice is made; its drawn positions 0 box overlaps / 0 intruders / 0 node overlaps; the status line names the boxes;
 *     Re-layout re-runs the choice and still picks it; a pick → today's; grid positions (used) → the grid; determinism;
 *   · EVERY committed preset world: its choice is the rule without boxes (an independent oracle), unless it has an
 *     always-boxed box (none today; the count is printed). At the base (9585939d35) the 209 rules files' choices were
 *     measured equal to the tip's (the packet quotes it); this row holds the rule, not a table of live presets.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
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
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d, updateSetting: async () => {} } }));
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({
    default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: (rule) => JSON.stringify(rule).length % 3 !== 0 }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
// The libraries whose sidecars give a world exit directions or boxes (the app registers them all).
await import('../actionNodes/actionNodesLibrary.js');
await import('../flashPanel/flashSeedlingLibrary.js');
await import('../flashPanel/flashSeedlingGenLibrary.js');
await import('../mazeRoom/mazeRoomLibrary.js');
await import('../mazeRoom/mazeLibrary.js');
await import('../mazeRoom/mazeRoomBiomeLibrary.js');
await import('../mysteryArchipelago/mysterySubstrateLibrary.js');
await import('../noiz2saSubstrate/noiz2saSubstrateLibrary.js');
await import('../omsiSubstrateWrapper/omsiSubstrateWrapperLibrary.js');
await import('../jtaSubstrateWrapper/jtaSubstrateWrapperLibrary.js');
await import('../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js');
await import('../flashSubstrate/flashSubstrateLibrary.js');
const { GraphDataManager } = await import('./graphDataManager.js');
const { LayoutControlsManager } = await import('./layoutControlsManager.js');
const { MapLookLayer } = await import('./mapLookLayer.js');
const { RegionGraphUI } = await import('./regionGraphUI.js');
const S = await import('./subRegionGroups.js');
const N = await import('./nodeLook.js');
const D = await import('./directionLayout.js');
const F = await import('./floorGroups.js');
const A = await import('./autoLayout.js');
const kit = await import('./regionGraphElements.testkit.js');

const HERE = dirname(fileURLToPath(import.meta.url));
const PRESETS = join(HERE, '..', '..', 'presets');
const cytoscape = kit.loadCytoscape();
const NODE_STYLE = [{ selector: 'node', style: { width: 60, height: 45, 'border-width': 2, shape: 'ellipse' } }, ...S.GROUP_STYLES];
const digest = (positions) => createHash('sha256').update(D.positionsKey(positions)).digest('hex').slice(0, 16);
const TOY = JSON.parse(readFileSync(join(HERE, '../actionNodes/fixtures/regions-toy.rules.json'), 'utf8'));

/**
 * The panel's graph for `rules` at the defaults, laid out by its real `runLayout` (a spied `runDirectionLayout`, placed
 * at once) → { ui, lcm, calls, status }. `layout: false`: built, not laid out (the preset sweep reads the choice only).
 */
function load(rules, { layout = true } = {}) {
    const regions = kit.regionsOf(rules);
    sm.rules = rules;
    sm.staticData = { regions, exits: null };
    sm.snapshot = kit.threeStates(rules, regions).find((s) => s.name === 'mid').snapshot;
    const status = { lines: [], panel: { textContent: '' } };
    const ui = kit.makeUi(cytoscape, {
        cy: cytoscape({ headless: true, styleEnabled: true, style: NODE_STYLE }),
        subRegionView: S.normaliseSubRegionView(undefined), nodeLook: N.normaliseNodeLook(undefined),
        overlayManager: { presizeNodes() {} },
        controlPanel: { querySelector: (sel) => (sel === '#directionLayoutStatus' ? status.panel : null) },
        updateStatus(t) { status.lines.push(t); },
        runLayout(force) { return layout ? ui.layoutControlsManager.runLayout(force) : undefined; },
    });
    ui.graphContainer = null;
    ui.mapLook = new MapLookLayer(ui);
    ui.dataManager = new GraphDataManager(ui);
    ui.layoutControlsManager = new LayoutControlsManager(ui);
    const lcm = ui.layoutControlsManager;
    const calls = [];
    const real = lcm.runDirectionLayout.bind(lcm);
    lcm.runDirectionLayout = (o = {}) => {
        // (c) the boxes exist when the automatic choice runs it
        calls.push({ ...o, boxesDrawn: ui.cy.nodes().filter((n) => S.isAlwaysBoxedNode(n)).length });
        return real({ ...o, animate: false });
    };
    RegionGraphUI.prototype.captureGridLayoutFromRules.call(ui, { rawJsonData: rules, selectedPlayerInfo: { playerId: '1' } });
    ui.dataManager.buildGraphFromRegions(regions, null);
    ui.graphInitialized = true;
    return { ui, lcm, calls, status };
}
const drawn = (ui) => new Map(ui.cy.nodes().filter((n) => !n.hasClass('player') && !n.hasClass('location-node') && !n.isParent())
    .map((n) => [n.id(), { ...n.position() }]));

beforeEach(() => { A.resetLayoutPicked(); });

describe('the automatic choice (pure): an always-boxed box picks the Direction-aware layout too', () => {
    it('grid (when used) > Direction-aware (exit directions OR a box; not picked) > today\'s', () => {
        const c = (o) => A.automaticLayoutChoice(o);
        expect(c({ supported: false, alwaysBoxed: 3 })).toBe('direction-aware');
        expect(c({ supported: false, alwaysBoxed: 3, picked: true })).toBe('auto');
        expect(c({ hasGrid: true, useGrid: true, supported: false, alwaysBoxed: 3 })).toBe('procgen-grid');
        expect(c({ hasGrid: true, useGrid: false, supported: false, alwaysBoxed: 1 })).toBe('direction-aware');
        expect(c({ supported: false, alwaysBoxed: 0 })).toBe('auto'); // no box: the rule as before
        expect(c({ supported: false })).toBe('auto');
        expect(c({ supported: true, alwaysBoxed: 0 })).toBe('direction-aware');
    });
});

describe('the ActionNodes toy alone (no exit directions, three boxes)', () => {
    it('fresh load: ONE automatic Direction-aware run, its boxes 0 overlaps / 0 intruders, the status names the boxes', () => {
        const { ui, lcm, calls, status } = load(TOY);
        expect(calls).toEqual([{ auto: true, boxesDrawn: 3 }]);
        expect(ui.lastAutoLayout).toMatchObject({ choice: 'direction-aware', hasGrid: false, supported: false, alwaysBoxed: 3, picked: null });
        expect(ui.currentLayoutPreset).toBe('direction-aware');
        const r = ui.lastDirectionLayout;
        expect(r.auto).toBe(true);
        expect(r.stats.anBlocks.blocks).toBe(3);
        expect([r.overlaps, r.anBoxOverlaps, r.anIntruders]).toEqual([0, 0, 0]);
        // the DRAWN positions (not only the report's): every node the layout placed, checked again
        const pos = drawn(ui);
        const nodes = lcm.directionLayoutInputs().nodes;
        expect(F.anBoxCheck(nodes, pos)).toEqual({ anBoxOverlaps: 0, anIntruders: 0 });
        expect(status.lines).toContain('Running layout (Direction-aware, automatically: this world has ActionNodes boxes)...');
        expect(status.lines.join('\n')).not.toMatch(/this world has exit directions/);
        expect(status.panel.textContent).toMatch(/^Ran automatically \(this world has 3 ActionNodes boxes\): \d+ nodes in \d+ ms, 0 overlaps, no exit directions in this world/);
        // eslint-disable-next-line no-console
        console.log(`[an-auto] toy nodes=${r.nodes} status="${status.panel.textContent}" digest=${digest(pos)}`);
    });
    it('Re-layout re-runs the automatic choice and still picks Direction-aware; a pick then stops it', () => {
        const { ui, lcm, calls } = load(TOY);
        lcm.runLayout(true); // Re-layout (graphInteractionManager's #relayout) is not a pick
        expect(calls.length).toBe(2);
        expect(calls[1]).toEqual({ auto: true, boxesDrawn: 3 });
        expect(ui.lastAutoLayout).toMatchObject({ choice: 'direction-aware', alwaysBoxed: 3 });
        A.markLayoutPicked('apply');
        lcm.runLayout(true);
        expect(calls.length).toBe(2);
        expect(ui.lastAutoLayout).toMatchObject({ choice: 'auto', alwaysBoxed: 3, picked: 'apply' });
    });
    it('a pick before the load → today\'s choice; grid positions (used) → the grid, as before', () => {
        A.markLayoutPicked('preset:cose');
        const picked = load(TOY);
        expect(picked.calls).toEqual([]);
        expect(picked.ui.lastAutoLayout).toMatchObject({ choice: 'auto', alwaysBoxed: 3, picked: 'preset:cose' });
        A.resetLayoutPicked();
        const { ui, lcm } = load(TOY, { layout: false });
        ui.gridLayout = new Map([['letter', { x: 0, y: 0 }]]);
        ui.useGridPositions = true;
        expect(lcm.automaticChoice()).toMatchObject({ choice: 'procgen-grid', alwaysBoxed: 3 });
        ui.useGridPositions = false;
        expect(lcm.automaticChoice()).toMatchObject({ choice: 'direction-aware', alwaysBoxed: 3 });
    });
    it('determinism: two loads draw the same positions', () => {
        expect(digest(drawn(load(TOY).ui))).toBe(digest(drawn(load(TOY).ui)));
    });
});

describe('every committed preset world: the choice is the rule without boxes unless it has an always-boxed box', () => {
    it('all the committed rules files', () => {
        const oracle = (c) => (c.hasGrid && c.useGrid ? 'procgen-grid' : c.supported ? 'direction-aware' : 'auto');
        let worlds = 0; let boxed = 0;
        for (const g of readdirSync(PRESETS).sort()) {
            let subs;
            try { subs = readdirSync(join(PRESETS, g)).filter((d) => d.startsWith('AP_')).sort(); } catch { continue; }
            for (const s of subs) {
                const f = join(PRESETS, g, s, `${s}_rules.json`);
                if (!existsSync(f)) continue;
                const { ui, lcm } = load(JSON.parse(readFileSync(f, 'utf8')), { layout: false });
                const c = lcm.automaticChoice();
                worlds += 1;
                if (c.alwaysBoxed > 0) { boxed += 1; expect(c.choice, `${g}/${s}`).toBe(c.hasGrid && c.useGrid ? 'procgen-grid' : 'direction-aware'); }
                else expect(c.choice, `${g}/${s}`).toBe(oracle(c));
                ui.mapLook.dispose();
            }
        }
        expect(worlds).toBeGreaterThan(100);
        // eslint-disable-next-line no-console
        console.log(`[an-auto] committed preset worlds=${worlds} with an always-boxed box=${boxed}`);
    }, 60000);
});
