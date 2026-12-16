/**
 * ⛓ ACTIONNODES BOXES AS BLOCKS (an-boxes-tight; `floorGroups.js` `boxedDirectionLayout`, glue in
 * `layoutControlsManager.js`). ⚖ the maintainer, session 84c8ab35: 2026-12-07T05:59:10.491Z "Yes please." (check first whether
 * existing code prevents the overlap) and 2026-12-07T18:16:22.149Z "Yes please." (plan the follow-up that treats each
 * ActionNodes box as one block so the boxes don't overlap). Through the panel's own builder on a headless Cytoscape:
 *   · the MIXED world (frozen seedling_playthrough + the ActionNodes regions toy, as `subRegionView.boxed.test.js`
 *     builds it) in separate / nested / merged × grouping none / soft / twoStep: 0 ActionNodes-box × any-box overlaps,
 *     0 foreign nodes inside an ActionNodes box, report.overlaps 0; the one-member box (the yard) is a block too;
 *   · BYTE-IDENTITY: a world with no always-boxed group lays out exactly as at the base (03813d65f1), the FULL positions'
 *     digests, seedling_playthrough / alttp / procgen_maze × the three views × none / soft / twoStep;
 *   · determinism: two runs → the same positions; no block id ever leaves the layout.
 * SIZES: the node box the direction pins use (60 × 45, border 2 → Cytoscape `outerWidth` 62 × 47; a merged node 72 × 52
 * + its 5 px border); a box (an ActionNodes box, a Seedling nested box) = its members' node boxes + `BOX_PAD` (the group
 * style's 14 px padding + 2 px border), labels not counted.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi } from 'vitest';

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
// ⛓ The shipped Seedling atlases → the FROZEN ones the frozen rules were cut against (as floorGroups.test.js).
vi.mock('../flashPanel/atlases/seedling-playthrough.json', async () => ({ default: (await import('./regionGraphElements.testkit.js')).loadFrozenAtlas('seedling-playthrough') }));
vi.mock('../flashPanel/atlases/seedling.json', async () => ({ default: (await import('./regionGraphElements.testkit.js')).loadFrozenAtlas('seedling') }));
await import('../flashPanel/flashSeedlingLibrary.js');
await import('../actionNodes/actionNodesLibrary.js'); // registers the REAL ActionNodes entry (`compositeMap.alwaysBoxed`)
const { GraphDataManager } = await import('./graphDataManager.js');
const { LayoutControlsManager } = await import('./layoutControlsManager.js');
const { MapLookLayer } = await import('./mapLookLayer.js');
const S = await import('./subRegionGroups.js');
const D = await import('./directionLayout.js');
const G = await import('./floorGroups.js');
const kit = await import('./regionGraphElements.testkit.js');

const HERE = dirname(fileURLToPath(import.meta.url));
const cytoscape = kit.loadCytoscape();
const digest = (positions) => createHash('sha256').update(D.positionsKey(positions)).digest('hex').slice(0, 16);
const NODE_STYLE = [{ selector: 'node', style: { width: 60, height: 45, 'border-width': 2, shape: 'ellipse' } }, ...S.GROUP_STYLES];
const AS_BUILT = D.normaliseDirectionSettings({ exits: 'border' });
const VIEWS = ['separate', 'nested', 'merged'];
const GROUPINGS = ['none', 'soft', 'twoStep'];
/** A drawn box's reach beyond its members' node boxes: the group style's padding (14) + border (2). */
const BOX_PAD = 16;

const TOY = JSON.parse(readFileSync(join(HERE, '../actionNodes/fixtures/regions-toy.rules.json'), 'utf8'));
// AN-EXITS-1: each exit node sits in the box of the region it leaves.
const AN_BOXES = {
    'the town': ['go_town_quay', 'go_town_yard', 'letter', 'square'], 'the quay': ['ferry', 'go_quay_town', 'go_quay_yard', 'notice'],
    'the yard': ['boathouse', 'go_yard_quay', 'go_yard_town'],
};

/** A world that mixes the frozen Seedling preset with the ActionNodes toy (the toy's own `Menu` dropped). */
function mixedRules() {
    const s = kit.loadFrozenRules('seedling_playthrough');
    const toyRegions = Object.fromEntries(Object.entries(TOY.regions['1']).filter(([n]) => n !== 'Menu'));
    return {
        ...s,
        regions: { ...s.regions, 1: { ...s.regions['1'], ...toyRegions } },
        preset_sidecars: { ...s.preset_sidecars, 1: { ...s.preset_sidecars['1'], ...TOY.preset_sidecars['1'] } },
    };
}

function build(rules, view) {
    const regions = kit.regionsOf(rules);
    sm.rules = rules;
    sm.staticData = { regions, exits: null };
    sm.snapshot = kit.threeStates(rules, regions).find((s) => s.name === 'mid').snapshot;
    const ui = kit.makeUi(cytoscape, { cy: cytoscape({ headless: true, styleEnabled: true, style: NODE_STYLE }), subRegionView: view, nodeLook: 'graph' });
    ui.graphContainer = null;
    ui.mapLook = new MapLookLayer(ui);
    const dm = new GraphDataManager(ui);
    ui.dataManager = dm;
    dm.buildGraphFromRegions(regions, null);
    const lcm = new LayoutControlsManager(ui);
    ui.layoutControlsManager = lcm;
    return { ui, lcm };
}
const run = (lcm, grouping) => lcm.buildDirectionLayout(AS_BUILT, { grouping, groupStrength: G.FLOOR_GROUP_STRENGTH_SCHEMA.default });

/** Every drawn box (always-boxed or a nested box) at `positions`: its members' node boxes + BOX_PAD. */
function boxesAt(ui, nodes, positions) {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    return ui.cy.nodes().filter((n) => S.isRegionGroupNode(n, 'box')).map((b) => {
        const members = b.children().map((c) => c.id());
        let x1 = Infinity; let y1 = Infinity; let x2 = -Infinity; let y2 = -Infinity;
        for (const id of members) {
            const n = byId.get(id); const p = positions.get(id);
            x1 = Math.min(x1, p.x - n.w / 2); x2 = Math.max(x2, p.x + n.w / 2);
            y1 = Math.min(y1, p.y - n.h / 2); y2 = Math.max(y2, p.y + n.h / 2);
        }
        return { id: b.id(), label: b.data('label'), always: S.isAlwaysBoxedNode(b), members, x1: x1 - BOX_PAD, y1: y1 - BOX_PAD, x2: x2 + BOX_PAD, y2: y2 + BOX_PAD };
    });
}
const hit = (a, b) => a.x1 < b.x2 - 1e-6 && b.x1 < a.x2 - 1e-6 && a.y1 < b.y2 - 1e-6 && b.y1 < a.y2 - 1e-6;
/** The pins' measures: AN box × any box overlaps (named), foreign nodes inside an AN box (named). */
function anChecks(ui, nodes, positions) {
    const boxes = boxesAt(ui, nodes, positions);
    const overlaps = [];
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
        if ((boxes[i].always || boxes[j].always) && hit(boxes[i], boxes[j])) overlaps.push(`${boxes[i].label} × ${boxes[j].label}`);
    }
    const intruders = [];
    for (const b of boxes.filter((x) => x.always)) {
        for (const n of nodes) {
            if (b.members.includes(n.id)) continue;
            const p = positions.get(n.id);
            if (hit({ x1: p.x - n.w / 2, y1: p.y - n.h / 2, x2: p.x + n.w / 2, y2: p.y + n.h / 2 }, b)) intruders.push(`${n.id} in ${b.label}`);
        }
    }
    return { overlaps, intruders, boxes };
}

describe('the mixed world: every ActionNodes box is one solid block', () => {
    const rules = mixedRules();
    for (const view of VIEWS) {
        for (const grouping of GROUPINGS) {
            it(`${view} · ${grouping}`, () => {
                const { ui, lcm } = build(rules, view);
                const inputs = lcm.directionLayoutInputs(AS_BUILT);
                const { positions, report } = run(lcm, grouping);
                const { overlaps, intruders, boxes } = anChecks(ui, inputs.nodes, positions);
                const an = Object.fromEntries(boxes.filter((b) => b.always).map((b) => [b.label, [...b.members].sort()]));
                expect(an).toEqual(AN_BOXES); // the one-member box (the yard → boathouse) included
                expect({ overlaps, intruders }).toEqual({ overlaps: [], intruders: [] });
                expect(report.overlaps).toBe(0);
                expect(report.anBoxOverlaps).toBe(0);
                expect(report.anIntruders).toBe(0);
                expect(report.stats.anBlocks.blocks).toBe(3);
                // No block id leaves the layout (cc-23 note a): the positions are exactly the laid nodes'.
                expect([...positions.keys()].sort()).toEqual(inputs.nodes.map((n) => n.id).sort());
                for (const b of report.stats.blocks ?? []) for (const m of b.members) expect(m.startsWith(G.AN_BLOCK_PREFIX)).toBe(false);
                ui.mapLook.dispose();
            });
        }
    }
    it('determinism: two runs give the same positions', () => {
        const a = build(rules, 'merged');
        const b = build(rules, 'merged');
        for (const grouping of GROUPINGS) expect(digest(run(a.lcm, grouping).positions)).toBe(digest(run(b.lcm, grouping).positions));
    });
});

describe('⛓ an-boxes-followups (A): a box\'s UNLINKED members packed tight (the quay)', () => {
    // ⚖ the maintainer, session 84c8ab35, 2026-12-08T00:25:50.612Z ("Yes, I want to do these follow ups.": keep a box's unlinked
    // regions closer together). The quay (ferry, notice: no edge between them) measured with this file's harness: at the
    // base (9585939d35, the members' components shelf-packed 1.5 · Lref apart) 309 × 79, side by side.
    const BASE_QUAY = { w: 309, h: 79 };
    const rules = mixedRules();
    for (const view of VIEWS) {
        it(`${view}: the quay is narrower than at the base, its members still apart`, () => {
            const { ui, lcm } = build(rules, view);
            const inputs = lcm.directionLayoutInputs(AS_BUILT);
            const { positions } = run(lcm, 'soft');
            const quay = anChecks(ui, inputs.nodes, positions).boxes.find((b) => b.label === 'the quay');
            const size = { w: Math.round(quay.x2 - quay.x1), h: Math.round(quay.y2 - quay.y1) };
            expect(size.w).toBeLessThan(BASE_QUAY.w);
            // AN-EXITS-1, measured 2026-12-12: the quay now holds its two exit nodes as well (four members, two
            // stacked pairs), so the area is no longer comparable with the two-member base; was 94 × 167.
            expect(size).toEqual({ w: 197, h: 167 });
            // its members: 0 overlaps, every pair (their node boxes apart by more than the final overlap margin)
            const byId = new Map(inputs.nodes.map((n) => [n.id, n]));
            const members = quay.members.map((id) => ({ n: byId.get(id), p: positions.get(id) }));
            expect(members.length).toBe(4);
            for (const [k, a] of members.entries()) {
                for (const b of members.slice(k + 1)) {
                    const apart = Math.max(Math.abs(a.p.x - b.p.x) - (a.n.w + b.n.w) / 2, Math.abs(a.p.y - b.p.y) - (a.n.h + b.n.h) / 2);
                    expect(apart).toBeGreaterThan(4);
                }
            }
            ui.mapLook.dispose();
        });
    }
    it('the tight gap is the block step\'s alone: directionLayout\'s own default is unchanged', () => {
        expect(G.AN_BLOCK_COMPONENT_GAP).toBe(0.4);
        expect(D.DIRECTION_LAYOUT_TUNING.componentGap).toBe(1.5);
    });
});

it('AN_BOX_PAD is the group style\'s padding + border', () => {
    const st = S.GROUP_STYLES[0].style;
    expect(parseFloat(st.padding) + st['border-width']).toBe(G.AN_BOX_PAD);
    expect(BOX_PAD).toBe(G.AN_BOX_PAD);
});

describe('the pure ActionNodes world (the toy alone): measured, not changed', () => {
    it('the boxes still never overlap under the Direction-aware layout', () => {
        const { ui, lcm } = build(TOY, 'separate');
        const inputs = lcm.directionLayoutInputs(AS_BUILT);
        const { positions, report } = run(lcm, 'soft');
        const { overlaps, intruders } = anChecks(ui, inputs.nodes, positions);
        expect([overlaps, intruders, report.overlaps]).toEqual([[], [], 0]);
    });
});

describe('BYTE-IDENTITY: a world with no always-boxed group lays out as at the base (03813d65f1)', () => {
    // Measured at the base with this file's harness (`PRINT_AN_BASE=1`), the FULL positions' sha256 (16 hex).
    const BASE = {
        'seedling_playthrough|separate|none': 'da15dea78ba5526c',
        'seedling_playthrough|separate|soft': 'a910c31693a7a238',
        'seedling_playthrough|separate|twoStep': '9083803537abb94c',
        'seedling_playthrough|nested|none': 'aef1e2df01b4c3c3',
        'seedling_playthrough|nested|soft': '48206cd66f15c8d4',
        'seedling_playthrough|nested|twoStep': 'f4f09d7601dfef07',
        'seedling_playthrough|merged|none': 'f24155112e1204fa',
        'seedling_playthrough|merged|soft': '9447a98200613b90',
        'seedling_playthrough|merged|twoStep': 'bc76fdc2085c313d',
    };
    // alttp and the maze: no drawn edge joins two floor groups and no box, so every view and value is one layout.
    for (const v of VIEWS) for (const g of GROUPINGS) { BASE[`alttp|${v}|${g}`] = '64fd43393961d213'; BASE[`procgen_maze|${v}|${g}`] = 'f6866e94f5279b9e'; }
    const rows = [];
    for (const preset of ['seedling_playthrough', 'alttp', 'procgen_maze']) {
        for (const view of VIEWS) for (const grouping of GROUPINGS) rows.push([preset, view, grouping]);
    }
    it.each(rows)('%s · %s · %s', (preset, view, grouping) => {
        const { ui, lcm } = build(kit.loadFrozenRules(preset), view);
        const { positions, report } = run(lcm, grouping);
        const d = digest(positions);
        if (process.env.PRINT_AN_BASE) console.log(`BASE ${preset}|${view}|${grouping} ${d}`);
        else expect(d).toBe(BASE[`${preset}|${view}|${grouping}`]);
        expect(report.anBoxOverlaps).toBe(null);
        // ⛔ the early return: no always-boxed group → the very same groupedDirectionLayout call, its stats untouched.
        expect(report.stats.anBlocks).toBeUndefined();
        expect(report.stats.nodes).toBe(report.nodes);
        ui.mapLook.dispose();
    });
});
