/**
 * What of the Loops queue does not fit, on the Region Graph (QUEUE-GREY-1): the panel's own builder, `onPathUpdate` and
 * `highlightPathEdges` on a headless Cytoscape. The world: Menu > A > B, C, D; the level L has the parts L__x and L__y.
 *
 * Mutants (each red): a grey mark on what the way draws; two grey moves joined; an unknown room marked; a mark kept when the entry fits
 * again; a line inside a level's node; grey visits counted in the label.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sm = { staticData: null, snapshot: null, rules: null };
const gs = vi.hoisted(() => ({ current: null, unknown: [] }));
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
    default: { isRegionDiscovered: (r) => !gs.unknown.includes(r), isExitDiscovered: () => true, isLocationDiscovered: () => true },
}));
vi.mock('../shared/ruleEngine.js', () => ({ evaluateRule: () => true }));
vi.mock('../shared/snapshotInterface.js', () => ({ createSnapshotInterface: () => ({}) }));
vi.mock('../shared/procgen/substrateRegistry.js', () => ({
    substrateRegistry: { get: (id) => (id === 'levels' ? { compositeMap: { displayRegionOf: (n) => n.split('__')[0] } } : null) },
}));

const { GraphDataManager } = await import('./graphDataManager.js');
const { GraphInteractionManager } = await import('./graphInteractionManager.js');
const { NavigationManager } = await import('./navigationManager.js');
const { GROUP_STYLES, MERGED_CLASS, QUEUE_GREY } = await import('./subRegionGroups.js');
const kit = await import('./regionGraphElements.testkit.js');

const WAYS = { Menu: ['A'], A: ['B', 'D'], B: ['C', 'D', 'A'], C: ['D', 'L__x'], D: ['B'], L__x: ['L__y'], L__y: ['L__x', 'C'] };
const move = (text) => { const [sourceRegion, destinationRegion] = text.split('>'); return { type: 'regionMove', sourceRegion, destinationRegion, exitUsed: text, instanceNumber: 1 }; };
let ui, gim;

function build(view = 'separate') {
    const regions = new Map(Object.entries(WAYS).map(([name, to]) => [name, { name, locations: [], exits: to.map((t) => ({ name: `${name}>${t}`, connected_region: t })) }]));
    sm.rules = { preset_sidecars: { 1: Object.keys(WAYS).filter((n) => n.startsWith('L')).map((region_id) => ({ region_id, substrate: 'levels' })) } };
    sm.staticData = { regions, exits: null };
    sm.snapshot = { regionReachability: Object.fromEntries([...regions.keys()].map((n) => [n, 'reachable'])), checkedLocations: [], startRegions: { default: ['Menu'] } };
    ui = kit.makeUi(kit.loadCytoscape());
    Object.assign(ui, { subRegionView: view, currentPath: [], isLayoutRunning: true, highlightCurrentRegion() {} });
    ui.dataManager = new GraphDataManager(ui);
    ui.dataManager.buildGraphFromRegions(regions, null);
    gim = new GraphInteractionManager(ui);
    ui.highlightPathEdges = () => gim.highlightPathEdges();
}
/** `way` and `grey`: moves, 'A>B B>C'. */
async function draw(way, grey) {
    const [path, unfit] = [way, grey].map((t) => (t ? t.split(' ').map(move) : []));
    const regionCounts = new Map();
    for (const e of path) regionCounts.set(e.destinationRegion, (regionCounts.get(e.destinationRegion) ?? 0) + 1);
    const drawn = { path, grey: unfit, regionCounts };
    gs.current = { getDrawnPath: () => drawn, getPath: () => [...path, ...unfit], getCurrentRegion: () => 'Menu' };
    new NavigationManager(ui).onPathUpdate(drawn);
    await new Promise((r) => { setTimeout(r, 20); });
}
const nodes = (cls) => ui.cy.nodes(`.${cls}`).map((n) => n.id()).sort().join(' ');
const lines = (cls) => ui.cy.edges(`.${cls}`).map((e) => [e.data('source'), e.data('target')].sort().join('-')).sort().join(' ');
const marks = () => [nodes(QUEUE_GREY), lines(QUEUE_GREY)];

beforeEach(() => { gs.unknown = []; });

describe('grey entries of the queue on the Region Graph', () => {
    it('B leaves to D: C and its line are grey, D and the way are not', async () => {
        build();
        await draw('Menu>A A>B B>D', 'C>D');
        expect(marks()).toEqual(['C', 'C-D']);
        expect([nodes('in-path'), lines('in-path')]).toEqual(['A B D', 'A-B A-Menu B-D']);
        expect(ui.cy.getElementById('D').data('label')).toContain('(1)');
        expect(ui.cy.getElementById('C').data('label')).not.toContain('(');
    });

    it('a line that both use is drawn as the way; two grey moves are joined by no line', async () => {
        build();
        await draw('Menu>A A>B', 'B>A C>D');
        expect(marks()).toEqual(['C D', 'C-D']);
    });

    it('the room the way begins in is no grey one', async () => {
        build();
        await draw('Menu>A', 'Menu>A B>C');
        expect(marks()).toEqual(['B C', 'B-C']);
    });

    it('all is grey, then it fits again: no mark is left', async () => {
        build();
        await draw('', 'A>B');
        expect(marks()).toEqual(['A B', 'A-B']);
        await draw('Menu>A A>B', '');
        expect(marks()).toEqual(['', '']);
    });

    it('an unknown room has no mark', async () => {
        build();
        ui.isDiscoveryModeActive = true;
        gs.unknown = ['C'];
        await draw('Menu>A', 'B>C');
        expect(nodes(QUEUE_GREY)).toBe('B');
    });

    it('a merged level is one node: grey without a part on the way, and a step inside it draws nothing', async () => {
        build('merged');
        const level = ui.cy.nodes(`.${MERGED_CLASS}`)[0].id();
        await draw('Menu>A', 'C>L__x L__x>L__y');
        expect(marks()).toEqual([['C', level].sort().join(' '), ['C', level].sort().join('-')]);
        await draw('Menu>A A>B B>C C>L__x', 'L__y>C');
        expect(marks()).toEqual(['', '']);
    });

    it('a merged node\'s double border gives way to the dashed one, and that to the one of the way and of the player', () => {
        const at = (cls) => GROUP_STYLES.findIndex((s) => s.selector === `node.${MERGED_CLASS}.${cls}`);
        expect(at(QUEUE_GREY)).toBeGreaterThan(GROUP_STYLES.findIndex((s) => s.selector === `node.${MERGED_CLASS}`));
        expect([at('in-path') > at(QUEUE_GREY), at('current') > at(QUEUE_GREY)]).toEqual([true, true]);
    });
});
