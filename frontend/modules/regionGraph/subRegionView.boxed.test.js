/**
 * ⛓ ALWAYS BOXED (AN-REGIONS-1; ⚖ the maintainer 2026-12-07: "in worlds that mix Action Nodes with other substrates, I want
 * just the Action Nodes regions to be displayed as boxes"; cc-23's binding notes A–D, each pinned here). Through the
 * panel's own builder on a headless Cytoscape, with the REAL ActionNodes registry entry (`compositeMap.alwaysBoxed`):
 *   · an ActionNodes world with regions: one labelled box per region in EVERY view (a one-node region too);
 *   · a MIXED world (a frozen Seedling preset + the ActionNodes toy): the AN regions boxed, Seedling's groups as the
 *     setting says (merged nodes in merged, boxes in nested, nothing in separate, closed + badges in collapsible);
 *   · (A) `multiMemberGroups` is untouched, and with no flagged entry `boxedGroupsOf`'s `rest` IS its input;
 *   · (B) a merged save holds no box id; an old box id in a store is never read;
 *   · (C) collapsible: an AN key never opens or closes, never enters the open set, and gets no badge;
 *   · (D) the map look: a box is no cell, and an AN member has no art (it stays a graph node);
 *   · (E) the bot plan ring lands on the AN member nodes (never their box); Seedling's members still map to their
 *     merged node, so the cells its solver routes draw on are the ones they were.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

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
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => null }));
vi.mock('../discovery/singleton.js', () => ({
    default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: (rule) => JSON.stringify(rule).length % 3 !== 0 }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
// The registry as the app fills it: Seedling's displayRegionOf hook, a maze painter, and ActionNodes' REAL entry
// (its library registers it on import; bound after the imports, as the nested pins bind Seedling's hook).
const hooks = vi.hoisted(() => ({ seedling: null, entries: {} }));
vi.mock('../shared/procgen/substrateRegistry.js', () => {
    hooks.entries.flash_seedling = { compositeMap: { displayRegionOf: (...a) => hooks.seedling(...a) } };
    hooks.entries.maze = { compositeMap: { drawRegion() {} } };
    return {
        substrateRegistry: {
            get: (id) => hooks.entries[id] ?? null,
            has: (id) => id in hooks.entries,
            register: (e) => { hooks.entries[e.id] = e; },
            getAll: () => Object.values(hooks.entries),
        },
    };
});
vi.mock('../../app/core/settingsManager.js', () => ({ default: { getSetting: async (_k, d) => d, updateSetting: async () => {} } }));

const { GraphDataManager } = await import('./graphDataManager.js');
const { LayoutControlsManager } = await import('./layoutControlsManager.js');
const { GroupBadgeLayer } = await import('./groupBadgeLayer.js');
const { cellKeyOfNode } = await import('./mapLookLayer.js');
const { botPlanMarks, BOT_PLAN_CLASSES } = await import('./botPlanLayer.js');
const G = await import('./subRegionGroups.js');
const kit = await import('./regionGraphElements.testkit.js');
hooks.seedling = (await import('../flashPanel/seedlingCompositeMap.js')).seedlingDisplayRegionOf;
const { substrateRegistryEntry: AN } = await import('../actionNodes/actionNodesLibrary.js');
hooks.entries[AN.id] = AN;
const { compositeMapPainterFor } = await import('../procgenCore/compositeMapRenderer.js');
const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');

const HERE = dirname(fileURLToPath(import.meta.url));
// The toy's compiled rules (actionRegions.test.js holds them equal to a fresh compile).
const TOY = JSON.parse(readFileSync(join(HERE, '../actionNodes/fixtures/regions-toy.rules.json'), 'utf8'));
// AN-EXITS-1: each exit node sits in the box of the region it leaves.
const AN_BOXES = {
    'the town': ['square', 'letter', 'go_town_quay', 'go_town_yard'], 'the quay': ['notice', 'ferry', 'go_quay_town', 'go_quay_yard'],
    'the yard': ['boathouse', 'go_yard_quay', 'go_yard_town'],
};
const SEEDLING = 'seedling_playthrough';

/** A world that mixes a frozen Seedling preset with the ActionNodes toy (the toy's own `Menu` dropped). */
function mixedRules() {
    const s = kit.loadFrozenRules(SEEDLING);
    const toyRegions = Object.fromEntries(Object.entries(TOY.regions['1']).filter(([n]) => n !== 'Menu'));
    return {
        ...s,
        regions: { ...s.regions, 1: { ...s.regions['1'], ...toyRegions } },
        preset_sidecars: { ...s.preset_sidecars, 1: { ...s.preset_sidecars['1'], ...TOY.preset_sidecars['1'] } },
    };
}
function fakeDoc() {
    const make = (tagName) => ({
        tagName, style: {}, dataset: {}, attrs: {}, children: [], listeners: {}, parent: null,
        setAttribute(k, v) { this.attrs[k] = v; },
        appendChild(c) { c.parent = this; this.children.push(c); return c; },
        addEventListener(t, f) { (this.listeners[t] ??= []).push(f); },
        remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; },
    });
    return { createElement: make, root: make('div') };
}
function build(rules, view, ui = kit.makeUi(kit.loadCytoscape())) {
    const regions = kit.regionsOf(rules);
    sm.rules = rules;
    sm.staticData = { regions, exits: null };
    sm.snapshot = kit.threeStates(rules, regions).find((s) => s.name === 'mid').snapshot;
    ui.subRegionView = view;
    const dm = ui.dataManager ?? new GraphDataManager(ui);
    ui.dataManager = dm;
    dm.buildGraphFromRegions(regions, null);
    return { ui, dm, regions };
}
const boxesOf = (cy, { always }) => Object.fromEntries(cy.nodes().filter((n) => G.isRegionGroupNode(n, 'box') && G.isAlwaysBoxedNode(n) === always)
    .map((p) => [p.data('label'), p.children().map((c) => c.id())]));
const mergedKeys = (cy) => cy.nodes().filter((n) => G.isRegionGroupNode(n, 'merged')).map((n) => n.data('groupKey')).sort();
const sorted = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v].sort()]).sort());

describe('an ActionNodes world with regions: a labelled box per region in every view', () => {
    it.each(['separate', 'nested', 'merged', 'collapsible'])('%s', (view) => {
        const { ui } = build(TOY, view);
        expect(sorted(boxesOf(ui.cy, { always: true }))).toEqual(sorted(AN_BOXES));
        expect(boxesOf(ui.cy, { always: false })).toEqual({});
        expect(mergedKeys(ui.cy)).toEqual([]);
        expect(ui.subRegionView).toBe(view); // the setting is never overridden
    });
});

describe('a MIXED world: only the ActionNodes regions are always boxed; Seedling follows the setting', () => {
    const rules = mixedRules();
    const seedlingGroups = [...G.multiMemberGroups(kit.regionsOf(kit.loadFrozenRules(SEEDLING)).keys(),
        { rules: kit.loadFrozenRules(SEEDLING), playerId: '1', registry: substrateRegistry }).keys()].sort();
    it('the Seedling preset has groups to show it', () => expect(seedlingGroups.length).toBeGreaterThan(1));
    it('separate: AN boxes only', () => {
        const { ui } = build(rules, 'separate');
        expect(sorted(boxesOf(ui.cy, { always: true }))).toEqual(sorted(AN_BOXES));
        expect(Object.keys(boxesOf(ui.cy, { always: false }))).toEqual([]);
        expect(mergedKeys(ui.cy)).toEqual([]);
    });
    it('nested: AN boxes (always) + Seedling\'s boxes (the setting\'s)', () => {
        const { ui } = build(rules, 'nested');
        expect(sorted(boxesOf(ui.cy, { always: true }))).toEqual(sorted(AN_BOXES));
        expect(Object.keys(boxesOf(ui.cy, { always: false })).sort()).toEqual(seedlingGroups);
    });
    it('merged: AN boxes beside Seedling\'s merged nodes', () => {
        const { ui } = build(rules, 'merged');
        expect(sorted(boxesOf(ui.cy, { always: true }))).toEqual(sorted(AN_BOXES));
        expect(mergedKeys(ui.cy)).toEqual(seedlingGroups);
        for (const m of Object.values(AN_BOXES).flat()) expect(ui.mergedNodeOf.has(m)).toBe(false);
    });
    it('(C) collapsible: Seedling\'s groups closed with a + badge each; AN boxes open, no badge, never toggled', () => {
        const ui = kit.makeUi(kit.loadCytoscape());
        const doc = fakeDoc();
        ui.rootElement = doc.root;
        ui.zoomLevels = { showRegionNames: 0.5 };
        ui.groupBadges = new GroupBadgeLayer(ui, { doc });
        const { dm } = build(rules, 'collapsible', ui);
        ui.groupBadges.rebuild();
        expect(mergedKeys(ui.cy)).toEqual(seedlingGroups);
        expect(sorted(boxesOf(ui.cy, { always: true }))).toEqual(sorted(AN_BOXES));
        const badgeKeys = [...ui.groupBadges.badges.values()].map((b) => b.dataset.groupKey).sort();
        expect(badgeKeys).toEqual(seedlingGroups);
        for (const key of Object.keys(AN_BOXES)) {
            expect(dm.setSubRegionGroupOpen(key, true)).toEqual({ changed: false, ms: 0 });
            expect(dm.setSubRegionGroupOpen(key, false)).toEqual({ changed: false, ms: 0 });
            expect(dm.openGroupKeys().has(key)).toBe(false);
        }
        expect(dm.setSubRegionGroupOpen(seedlingGroups[0], true).changed).toBe(true); // a Seedling group still opens
        expect(sorted(boxesOf(ui.cy, { always: true }))).toEqual(sorted(AN_BOXES));
    });
    it('(B) a merged save holds no box id; a box id left in a store is never read', () => {
        const { ui } = build(rules, 'merged');
        const lcm = new LayoutControlsManager(ui);
        lcm.saveNodePositions();
        const boxIds = Object.keys(AN_BOXES).map(G.groupNodeId);
        for (const id of boxIds) expect(ui.mergedNodePositions.has(id)).toBe(false);
        expect(ui.mergedNodePositions.has('notice')).toBe(true);
        // an old store with a box id: the rebuild places only real nodes from it, the box by its members
        ui.mergedNodePositions.set(boxIds[0], { x: 99999, y: 99999 });
        build(rules, 'merged', ui);
        expect(ui.cy.getElementById(boxIds[0]).position().x).not.toBe(99999);
        lcm.saveNodePositions();
        expect(ui.mergedNodePositions.has(boxIds[0])).toBe(false);
    });
    it('(D) map look: a box is no cell; an ActionNodes member has no painter (it stays a graph node)', () => {
        const { ui } = build(rules, 'merged');
        const keyOfRegion = new Map([...kit.regionsOf(rules).keys()].map((r) => [r, r]));
        for (const id of Object.keys(AN_BOXES).map(G.groupNodeId)) expect(cellKeyOfNode(ui.cy.getElementById(id), keyOfRegion)).toBeNull();
        expect(compositeMapPainterFor(TOY.preset_sidecars['1'].notice, substrateRegistry)).toBeNull();
    });
});

describe('(E) the bot plan and the Seedling cells, in a mixed merged world', () => {
    it('the plan ring marks the AN member nodes themselves; a Seedling member still maps to its merged node', () => {
        const rules = mixedRules();
        const { ui } = build(rules, 'merged');
        const plan = { goal: { kind: 'region', region: 'boathouse' }, currentRegion: 'square',
            path: [{ type: 'regionMove', sourceRegion: 'square', destinationRegion: 'notice' },
                { type: 'regionMove', sourceRegion: 'notice', destinationRegion: 'boathouse' }] };
        const marks = botPlanMarks(plan, { nodeOf: (r) => G.graphNodeIdOf(ui, r), has: (id) => ui.cy.getElementById(id).length > 0 });
        expect([...marks.nodes.keys()].sort()).toEqual(['boathouse', 'notice', 'square']);
        for (const id of marks.nodes.keys()) expect(marks.nodes.get(id).has(BOT_PLAN_CLASSES.node)).toBe(true);
        // Seedling: every member of every merged group still maps to its merged node (as without the toy).
        const alone = build(kit.loadFrozenRules(SEEDLING), 'merged').ui.mergedNodeOf;
        const mixed = build(rules, 'merged').ui.mergedNodeOf;
        expect([...mixed]).toEqual([...alone]);
    });
});

describe('(A) no flagged entry: nothing changes', () => {
    it.each(['seedling_playthrough', 'alttp', 'procgen_maze'])('%s: `rest` IS the groups, nothing boxed, no box marked', (name) => {
        const rules = kit.loadFrozenRules(name);
        const regions = kit.regionsOf(rules);
        const opts = { rules, playerId: '1', registry: substrateRegistry };
        const groups = G.multiMemberGroups(regions.keys(), opts);
        const { boxed, rest } = G.boxedGroupsOf(groups, regions.keys(), opts);
        expect(rest).toBe(groups);
        expect(boxed.size).toBe(0);
        for (const view of ['separate', 'nested', 'merged', 'collapsible']) {
            const { ui } = build(rules, view);
            expect(ui.cy.nodes().filter((n) => n.data('alwaysBoxed') !== undefined).length).toBe(0);
        }
    });
    it('groupNodeElements without the option writes the same data as before (no `alwaysBoxed` key)', () => {
        const { nodes } = G.groupNodeElements(new Map([['k', ['a', 'b']]]));
        expect(nodes).toEqual([{ data: { id: G.groupNodeId('k'), label: 'k', groupKey: 'k', members: ['a', 'b'] }, classes: G.GROUP_CLASS }]);
    });
    it('a flagged group that folds to itself is never a box; a flagged group of one under another key is', () => {
        const registry = { get: (id) => (id === 'f' ? { compositeMap: { alwaysBoxed: true, displayRegionOf: (n) => (n === 'a' ? 'A' : n) } } : null) };
        const rules = { preset_sidecars: { 1: { a: { substrate: 'f' }, b: { substrate: 'f' }, c: { substrate: 'x' } } } };
        const { boxed, rest } = G.boxedGroupsOf(new Map(), ['a', 'b', 'c'], { rules, playerId: '1', registry });
        expect([...boxed]).toEqual([['A', ['a']]]);
        expect(rest.size).toBe(0);
    });
});
