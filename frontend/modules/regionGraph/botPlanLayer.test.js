/**
 * ⛓ BOT PLAN on the Region Graph (slice bot-plan-path) — `botPlanLayer.js` through the panel's own builder on a
 * headless Cytoscape (`regionGraphElements.testkit.js`), over a FROZEN copy of Adventure seed 1's regions
 * (`fixtures/bot-plan/adventure.regions.json`):
 *   · a plan's nodes, edges, goal and label suffixes; a location goal; an exit goal;
 *   · THE `???` CASE: an unknown destination marks only the region it leaves — no class and no label names the real
 *     destination, though the graph's data knows it (the discovery slice's no-peeking ruling);
 *   · LOOP MODE'S PATH IS UNTOUCHED: its classes and labels on a pinned fixture (`fixtures/bot-plan/loop-path.pin.json`)
 *     are the same with no plan, with a plan drawn beside it, and after the plan is cleared — byte-identical;
 *   · a hidden panel does no Cytoscape work (it stores the plan and draws it once on show); the toggle; no plan = no work;
 *   · the merged view (frozen seedling_playthrough): a plan through group nodes marks no self-loop.
 *   · determinism: the same plan twice gives the same element set.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sm = { staticData: null, snapshot: null, rules: null };
const gs = vi.hoisted(() => ({ current: null }));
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
vi.mock('../gameState/singleton.js', () => ({ getGameStateSingleton: () => gs.current }));
vi.mock('../discovery/singleton.js', () => ({
    default: { isRegionDiscovered: () => true, isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: () => true }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
const hooks = vi.hoisted(() => ({ seedling: null }));
vi.mock('../shared/procgen/substrateRegistry.js', () => {
    const entries = { flash_seedling: { compositeMap: { displayRegionOf: (...a) => hooks.seedling(...a) } } };
    return { substrateRegistry: { get: (id) => entries[id] ?? null } };
});

const { GraphDataManager } = await import('./graphDataManager.js');
const { GraphInteractionManager } = await import('./graphInteractionManager.js');
const { NavigationManager } = await import('./navigationManager.js');
const L = await import('./botPlanLayer.js');
const G = await import('./subRegionGroups.js');
const kit = await import('./regionGraphElements.testkit.js');
const { planFromDiscoveryGoal } = await import('../playbackBot/botPlan.js');
hooks.seedling = (await import('../flashPanel/seedlingCompositeMap.js')).seedlingDisplayRegionOf;

const HERE = dirname(fileURLToPath(import.meta.url));
const ADVENTURE = join(HERE, 'fixtures', 'bot-plan', 'adventure.regions.json');
const LOOP_PIN = join(HERE, 'fixtures', 'bot-plan', 'loop-path.pin.json');

function loadAdventure() {
    const rules = JSON.parse(readFileSync(ADVENTURE, 'utf8'));
    const regions = kit.regionsOf(rules);
    sm.rules = rules;
    sm.staticData = { regions, exits: null };
    sm.snapshot = kit.threeStates(rules, regions).find((s) => s.name === 'end').snapshot;
    return { rules, regions };
}

function build(regions, view = 'separate', { visible = true } = {}) {
    const ui = kit.makeUi(kit.loadCytoscape());
    ui.subRegionView = view;
    const dm = new GraphDataManager(ui);
    ui.dataManager = dm;
    ui.visible = visible;
    ui.isPanelVisible = () => ui.visible;
    ui.botPlanLayer = new L.BotPlanLayer(ui);
    dm.buildGraphFromRegions(regions, null);
    return ui;
}

const hops = (...h) => h.map(([from, exit, to]) => ({ from, exit, to }));
const BOT_CLASSES = ['bot-plan', 'bot-plan-goal', 'bot-plan-unknown', 'bot-plan-label'];
/** Every element carrying a bot-plan class: id → its bot-plan classes (sorted). */
function marked(cy) {
    const out = {};
    cy.elements().forEach((e) => {
        const cls = [...e.classes()].filter((c) => BOT_CLASSES.includes(c)).sort();
        if (cls.length) out[e.isEdge() ? `${e.source().id()}->${e.target().id()}` : e.id()] = cls;
    });
    return out;
}

beforeEach(() => { gs.current = null; });

describe('bot plan — the setting and the style', () => {
    it('showBotPlan: boolean, default ON (the only default), its label', () => {
        expect(L.SHOW_BOT_PLAN_KEY).toBe('moduleSettings.regionGraph.showBotPlan');
        expect(L.SHOW_BOT_PLAN_SCHEMA.type).toBe('boolean');
        expect(L.SHOW_BOT_PLAN_SCHEMA.default).toBe(true);
        expect(L.SHOW_BOT_PLAN_SCHEMA.label).toBe("Show the Playback Bot's planned path");
        expect(L.normaliseShowBotPlan(undefined)).toBe(true);
        expect(L.normaliseShowBotPlan('no')).toBe(true);
        expect(L.normaliseShowBotPlan(false)).toBe(false);
    });

    it('magenta, distinct from Loop\'s purple; on a shared edge Loop\'s solid purple line is restored', () => {
        const styles = L.botPlanStyles();
        const by = Object.fromEntries(styles.map((s) => [s.selector, s.style]));
        expect(L.BOT_PLAN_COLOR).toBe('#ff4dd2');
        expect(by['edge.bot-plan']['line-style']).toBe('dashed');
        expect(by['node.bot-plan']['outline-color']).toBe('#ff4dd2');
        // A node mark is a ring OUTSIDE the node: never an underlay (it would tint the map look's cell art).
        for (const sel of ['node.bot-plan', 'node.bot-plan-goal']) {
            expect(Object.keys(by[sel]).some((k) => k.startsWith('underlay') || k.startsWith('background'))).toBe(false);
            expect(by[sel]['outline-offset']).toBeGreaterThanOrEqual(0);
        }
        expect(by['edge.in-path.bot-plan']).toMatchObject({ 'line-color': '#6c5ce7', 'line-style': 'solid' });
        expect(styles.every((s) => !/border-color/.test(JSON.stringify(s.style)))).toBe(true);   // never Loop's border
        // The shared-edge rule comes after the bot's own, so it wins.
        expect(styles.findIndex((s) => s.selector === 'edge.in-path.bot-plan'))
            .toBeGreaterThan(styles.findIndex((s) => s.selector === 'edge.bot-plan'));
    });
});

describe('bot plan — what the Region Graph marks (Adventure, frozen)', () => {
    it('a location goal two hops away: the regions, the hops\' edges, the goal region ◎', () => {
        const { regions } = loadAdventure();
        const ui = build(regions);
        const plan = planFromDiscoveryGoal({
            kind: 'location', regionName: 'WhiteCastle', locationName: regions.get('WhiteCastle').locations[0].name, reason: '',
            hops: hops(['YellowCastle', 'YellowCastleExit', 'Overworld'], ['Overworld', 'WhiteCastlePort', 'WhiteCastle']),
        }, 'YellowCastle');
        ui.botPlanLayer.onPlanUpdated(plan);
        expect(marked(ui.cy)).toEqual({
            YellowCastle: ['bot-plan'],
            Overworld: ['bot-plan'],
            WhiteCastle: ['bot-plan', 'bot-plan-goal', 'bot-plan-label'],
            'Overworld->YellowCastle': ['bot-plan'],
            'Overworld->WhiteCastle': ['bot-plan'],
        });
        const wc = ui.cy.getElementById('WhiteCastle');
        expect(wc.data('botPlanLabel')).toBe(`${wc.data('label')} ◎`);
    });

    it('an exit goal to a KNOWN region: the exit\'s edge is the goal edge, its destination the goal node', () => {
        const { regions } = loadAdventure();
        const ui = build(regions);
        ui.botPlanLayer.onPlanUpdated(planFromDiscoveryGoal({
            kind: 'exit', regionName: 'BlackCastle', exitName: 'BlackCastleVaultEntrance', to: 'BlackCastleVault', toKnown: true, reason: '',
            hops: hops(['BlackCastle', 'BlackCastleVaultEntrance', 'BlackCastleVault']),
        }, 'BlackCastle'));
        expect(marked(ui.cy)).toEqual({
            BlackCastle: ['bot-plan'],
            BlackCastleVault: ['bot-plan', 'bot-plan-goal', 'bot-plan-label'],
            'BlackCastle->BlackCastleVault': ['bot-plan', 'bot-plan-goal'],
        });
    });

    it('⛔ the ??? case never names the real destination, although the graph data knows it', () => {
        const { regions } = loadAdventure();
        const ui = build(regions);
        // The data knows: Menu's GameStart leads to Overworld, and the graph draws that edge.
        expect(ui.cy.edges('[source="Menu"][target="Overworld"], [source="Overworld"][target="Menu"]').length).toBe(1);
        ui.botPlanLayer.onPlanUpdated(planFromDiscoveryGoal({
            kind: 'exit', regionName: 'Menu', exitName: 'GameStart', to: null, toKnown: false, reason: '',
            hops: hops(['Menu', 'GameStart', null]),
        }, 'Menu'));
        expect(marked(ui.cy)).toEqual({ Menu: ['bot-plan', 'bot-plan-goal', 'bot-plan-label', 'bot-plan-unknown'] });
        const menu = ui.cy.getElementById('Menu');
        expect(menu.data('botPlanLabel')).toBe(`${menu.data('label')} → ??? ◎`);
        const text = JSON.stringify(kit.serialiseElements(ui.cy).filter((e) => e.classes.some((c) => BOT_CLASSES.includes(c))));
        expect(text).not.toMatch(/Overworld/);
        // Deeper: an unknown hop two regions in (a known hop, then ???) marks nothing beyond its source either.
        ui.botPlanLayer.onPlanUpdated(planFromDiscoveryGoal({
            kind: 'exit', regionName: 'CreditsRoom', exitName: 'CreditsToFarSide', to: null, toKnown: false, reason: '',
            hops: hops(['Overworld', 'CreditsWall', 'CreditsRoom'], ['CreditsRoom', 'CreditsToFarSide', null]),
        }, 'Overworld'));
        const m = marked(ui.cy);
        expect(m.CreditsRoomFarSide).toBeUndefined();
        expect(Object.keys(m).some((k) => k.includes('CreditsRoomFarSide'))).toBe(false);
        expect(m.CreditsRoom).toEqual(['bot-plan', 'bot-plan-goal', 'bot-plan-label', 'bot-plan-unknown']);
        expect(ui.cy.getElementById('CreditsRoom').data('botPlanLabel')).not.toMatch(/FarSide/);
    });

    it('a cleared plan leaves the graph byte-identical to one that never drew a plan', () => {
        const { regions } = loadAdventure();
        const ui = build(regions);
        const before = JSON.stringify(kit.serialiseElements(ui.cy));
        ui.botPlanLayer.onPlanUpdated(planFromDiscoveryGoal({
            kind: 'exit', regionName: 'Menu', exitName: 'GameStart', to: null, toKnown: false, reason: '', hops: hops(['Menu', 'GameStart', null]),
        }, 'Menu'));
        expect(JSON.stringify(kit.serialiseElements(ui.cy))).not.toBe(before);
        ui.botPlanLayer.onPlanUpdated({ source: 'discovery', currentRegion: 'Overworld', reason: '', goal: null, path: [] });
        expect(JSON.stringify(kit.serialiseElements(ui.cy))).toBe(before);
    });

    it('is deterministic', () => {
        const { regions } = loadAdventure();
        const plan = planFromDiscoveryGoal({
            kind: 'location', regionName: 'CreditsRoomFarSide', locationName: regions.get('CreditsRoomFarSide').locations[0].name, reason: '',
            hops: hops(['Overworld', 'CreditsWall', 'CreditsRoom'], ['CreditsRoom', 'CreditsToFarSide', 'CreditsRoomFarSide']),
        }, 'Overworld');
        const a = build(regions);
        a.botPlanLayer.onPlanUpdated(plan);
        const b = build(regions);
        b.botPlanLayer.onPlanUpdated(JSON.parse(JSON.stringify(plan)));
        expect(kit.serialiseElements(b.cy)).toEqual(kit.serialiseElements(a.cy));
    });
});

describe('bot plan — Loop mode\'s path drawing is untouched (pinned)', () => {
    /** Loop mode's path, drawn the panel's way (navigationManager.onPathUpdate + highlightPathEdges). */
    async function drawLoopPath(ui, path) {
        const gim = new GraphInteractionManager(ui);
        ui.highlightPathEdges = () => gim.highlightPathEdges();
        ui.isLayoutRunning = true;      // no player marker in a headless test
        ui.currentPath = [];
        gs.current = { getPath: () => path, getCurrentRegion: () => 'Overworld' };
        const counts = new Map();
        for (const e of path) if (e.type === 'regionMove') counts.set(e.destinationRegion, (counts.get(e.destinationRegion) ?? 0) + 1);
        new NavigationManager(ui).onPathUpdate({ path, regionCounts: counts });
        await new Promise((r) => setTimeout(r, 20));
    }
    /** Loop's own marks: every element's Loop path classes, and every region node's label. */
    const loopView = (cy) => {
        const out = {};
        cy.elements().forEach((e) => {
            const cls = [...e.classes()].filter((c) => ['in-path', 'path-single', 'path-multiple'].includes(c)).sort();
            const key = e.isEdge() ? `edge ${e.source().id()}->${e.target().id()}` : `node ${e.id()}`;
            out[key] = { cls, ...(e.isNode() ? { label: e.data('label') } : {}) };
        });
        return out;
    };
    const LOOP_PATH = [
        { type: 'regionMove', sourceRegion: 'Menu', destinationRegion: 'Overworld', exitUsed: 'GameStart', instanceNumber: 1 },
        { type: 'regionMove', sourceRegion: 'Overworld', destinationRegion: 'BlackCastle', exitUsed: 'BlackCastlePort', instanceNumber: 1 },
        { type: 'regionMove', sourceRegion: 'BlackCastle', destinationRegion: 'Overworld', exitUsed: 'BlackCastleExit', instanceNumber: 2 },
        { type: 'regionMove', sourceRegion: 'Overworld', destinationRegion: 'WhiteCastle', exitUsed: 'WhiteCastlePort', instanceNumber: 1 },
    ];

    it('the same Loop classes and labels with no plan, with a plan beside it, and after the plan clears', async () => {
        const { regions } = loadAdventure();
        const ui = build(regions);
        await drawLoopPath(ui, LOOP_PATH);
        const alone = loopView(ui.cy);
        const fullAlone = JSON.stringify(kit.serialiseElements(ui.cy));
        if (process.env.UPDATE_BOT_PLAN_LOOP_PIN === '1' || !existsSync(LOOP_PIN)) {
            if (process.env.UPDATE_BOT_PLAN_LOOP_PIN !== '1') throw new Error(`pin missing: ${LOOP_PIN}`);
            writeFileSync(LOOP_PIN, `${JSON.stringify(alone, null, 1)}\n`);
        }
        expect(alone).toEqual(JSON.parse(readFileSync(LOOP_PIN, 'utf8')));
        // Both on screen: the bot's plan overlaps Loop's path on Overworld, BlackCastle and their edge.
        ui.botPlanLayer.onPlanUpdated(planFromDiscoveryGoal({
            kind: 'exit', regionName: 'BlackCastle', exitName: 'BlackCastleVaultEntrance', to: null, toKnown: false, reason: '',
            hops: hops(['Overworld', 'BlackCastlePort', 'BlackCastle'], ['BlackCastle', 'BlackCastleVaultEntrance', null]),
        }, 'Overworld'));
        expect(loopView(ui.cy)).toEqual(alone);
        const shared = ui.cy.edges('.in-path.bot-plan');
        expect(shared.length).toBe(1);
        // Loop's path re-drawn while the plan is on screen (its labels rewritten): Loop's view still identical,
        // and the plan's suffix follows the new label.
        await drawLoopPath(ui, LOOP_PATH);
        ui.botPlanLayer.onLabelsRewritten();
        expect(loopView(ui.cy)).toEqual(alone);
        const bc = ui.cy.getElementById('BlackCastle');
        expect(bc.data('botPlanLabel')).toBe(`${bc.data('label')} → ??? ◎`);
        ui.botPlanLayer.onPlanUpdated({ source: 'discovery', currentRegion: 'Overworld', reason: '', goal: null, path: [] });
        expect(JSON.stringify(kit.serialiseElements(ui.cy))).toBe(fullAlone);
    });
});

describe('bot plan — work only where it is seen', () => {
    const PLAN = () => planFromDiscoveryGoal({
        kind: 'exit', regionName: 'Menu', exitName: 'GameStart', to: null, toKnown: false, reason: '', hops: hops(['Menu', 'GameStart', null]),
    }, 'Menu');

    it('a HIDDEN panel does no Cytoscape work: it stores the plan, and draws it once on show', () => {
        const { regions } = loadAdventure();
        const ui = build(regions, 'separate', { visible: false });
        const batch = vi.spyOn(ui.cy, 'batch');
        const els = vi.spyOn(ui.cy, 'elements');
        ui.botPlanLayer.onPlanUpdated(PLAN());
        ui.botPlanLayer.onPlanUpdated({ ...PLAN(), reason: 'again' });
        expect(batch).not.toHaveBeenCalled();
        expect(els).not.toHaveBeenCalled();
        expect(marked(ui.cy)).toEqual({});
        expect(ui.botPlanLayer.stats).toMatchObject({ applied: 0, deferred: 2 });
        ui.visible = true;
        ui.botPlanLayer.onShow();
        ui.botPlanLayer.onShow();       // a second show with nothing new: no work
        expect(ui.botPlanLayer.stats.applied).toBe(1);
        expect(marked(ui.cy).Menu).toContain('bot-plan-unknown');
    });

    it('no plan and nothing drawn: an empty payload does nothing at all', () => {
        const { regions } = loadAdventure();
        const ui = build(regions);
        const els = vi.spyOn(ui.cy, 'elements');
        ui.botPlanLayer.onPlanUpdated({ source: 'sphere', currentRegion: 'Menu', reason: '', goal: null, path: [] });
        ui.botPlanLayer.onPlanUpdated(null);
        expect(els).not.toHaveBeenCalled();
        expect(ui.botPlanLayer.stats).toEqual({ applied: 0, deferred: 0, cleared: 0 });
    });

    it('the toggle: off clears, the plan is kept, on draws it again', () => {
        const { regions } = loadAdventure();
        const ui = build(regions);
        ui.botPlanLayer.onPlanUpdated(PLAN());
        expect(Object.keys(marked(ui.cy))).toEqual(['Menu']);
        ui.botPlanLayer.setEnabled(false);
        expect(marked(ui.cy)).toEqual({});
        ui.botPlanLayer.onPlanUpdated({ ...PLAN(), reason: 'while off' });
        expect(marked(ui.cy)).toEqual({});
        ui.botPlanLayer.setEnabled(true);
        expect(Object.keys(marked(ui.cy))).toEqual(['Menu']);
    });

    it('a rebuilt graph redraws the plan it holds', () => {
        const { regions } = loadAdventure();
        const ui = build(regions);
        ui.botPlanLayer.onPlanUpdated(PLAN());
        ui.dataManager.buildGraphFromRegions(regions, null);
        expect(Object.keys(marked(ui.cy))).toEqual(['Menu']);
    });
});

describe('bot plan — the map node look hides labels', () => {
    it('a map node on the plan shows its suffix alone, visible; cleared, the look\'s hidden label returns', async () => {
        const { MAP_SCRATCH_KEY } = await import('./mapLookLayer.js');
        const { regions } = loadAdventure();
        const ui = build(regions);
        ui.mapLook = { on: true };
        const menu = ui.cy.getElementById('Menu');
        menu.scratch(MAP_SCRATCH_KEY, 'Menu');
        // (a headless Cytoscape has no style to read back: the bypass calls are recorded)
        const bypass = [];
        const nodeProto = Object.getPrototypeOf(menu);
        const spy = vi.spyOn(nodeProto, 'style').mockImplementation(function style(k, v) {
            if (this.id() === 'Menu' && typeof k === 'string' && v !== undefined) bypass.push([k, v]);
            return this;
        });
        ui.botPlanLayer.onPlanUpdated(planFromDiscoveryGoal({
            kind: 'exit', regionName: 'Menu', exitName: 'GameStart', to: null, toKnown: false, reason: '', hops: hops(['Menu', 'GameStart', null]),
        }, 'Menu'));
        expect(menu.data('botPlanLabel')).toBe('→ ??? ◎');
        expect(bypass).toEqual([['text-opacity', 1], ['label', '→ ??? ◎']]);
        // A snapshot rewrites the labels: the map node keeps its suffix alone.
        menu.data('label', 'Menu\n0, 0, 0 / 0');
        ui.botPlanLayer.onLabelsRewritten();
        expect(menu.data('botPlanLabel')).toBe('→ ??? ◎');
        ui.botPlanLayer.onPlanUpdated({ source: 'discovery', currentRegion: 'Overworld', reason: '', goal: null, path: [] });
        expect(bypass).toEqual([['text-opacity', 1], ['label', '→ ??? ◎'], ['text-opacity', 0]]);
        spy.mockRestore();
        expect(menu.data('botPlanLabel')).toBeUndefined();
        expect(menu.data('botPlanMap')).toBeUndefined();
    });
});

describe('bot plan — the merged view (frozen seedling_playthrough)', () => {
    it('a plan through group nodes marks the group nodes, and no edge inside one group', () => {
        const rules = kit.loadFrozenRules('seedling_playthrough');
        const regions = kit.regionsOf(rules);
        sm.rules = rules;
        sm.staticData = { regions, exits: null };
        sm.snapshot = kit.threeStates(rules, regions).find((s) => s.name === 'end').snapshot;
        const ui = build(regions, 'merged');
        expect(ui.mergedNodeOf?.size).toBeGreaterThan(0);
        // A member of a group, then a hop to a region drawn by ANOTHER node, then one inside the same group.
        const [region, group] = [...ui.mergedNodeOf].find(([r]) => (regions.get(r)?.exits ?? []).some((e) => {
            const other = G.graphNodeIdOf(ui, e.connected_region);
            return other !== G.graphNodeIdOf(ui, r);
        }));
        const out = regions.get(region).exits.find((e) => G.graphNodeIdOf(ui, e.connected_region) !== group);
        const inner = (regions.get(region).exits ?? []).find((e) => G.graphNodeIdOf(ui, e.connected_region) === group);
        const h = [];
        if (inner) h.push([region, inner.name, inner.connected_region]);
        h.push([inner ? inner.connected_region : region, out.name, out.connected_region]);
        // (the second hop's source must be the region the exit leaves)
        h[h.length - 1][0] = region;
        ui.botPlanLayer.onPlanUpdated(planFromDiscoveryGoal({
            kind: 'exit', regionName: region, exitName: out.name, to: out.connected_region, toKnown: true, reason: '', hops: hops(...h),
        }, region));
        const m = marked(ui.cy);
        expect(m[group]).toContain('bot-plan');
        expect(Object.keys(m).filter((k) => k === `${group}->${group}`)).toEqual([]);
        expect(ui.cy.edges('.bot-plan').filter((e) => e.source().id() === e.target().id()).length).toBe(0);
        expect(m[G.graphNodeIdOf(ui, out.connected_region)]).toContain('bot-plan-goal');
    });
});
