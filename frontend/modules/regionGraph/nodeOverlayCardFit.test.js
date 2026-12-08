/**
 * ⛓ an-cards-fit: a provider with `sizeNodesByCard` (the ActionNodes node card) sizes each carded node by the card —
 * the layout's input is the measured card (LAYOUT 120 × 80 while there is none), the node keeps that size after the
 * layout so its compound box encloses the card, and a card that changes size resizes its node without moving anything.
 * A provider without the flag (vibeCodingSim's callback) keeps the fixed pre-size and the shrink after the layout, and
 * with no provider the nodes are never touched. On a headless Cytoscape with the panel's node + group styles.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../app/core/universalLogger.js', () => ({ createUniversalLogger: () => ({ debug() {}, info() {}, warn() {}, error() {} }) }));
const { NodeOverlayManager, cardSizeOf } = await import('./nodeOverlayManager.js');
const { LAYOUT_SETTLED_EVENT } = await import('./layoutRun.js');
const S = await import('./subRegionGroups.js');
const kit = await import('./regionGraphElements.testkit.js');
const { createNodeCardProvider } = await import('../actionNodes/nodeCard.js');

const cytoscape = kit.loadCytoscape();
const NODE_STYLE = [{ selector: 'node', style: { width: 60, height: 45, 'border-width': 2, shape: 'ellipse' } }, ...S.GROUP_STYLES];
globalThis.requestAnimationFrame ??= (f) => f();

/** A fake card element: offset size, style, dataset (the manager's only reads). */
const card = (w, h) => ({ offsetWidth: w, offsetHeight: h, style: {}, dataset: {}, addEventListener() {} });

/** A box `town` holding `a` and `b`, and a loose `c`; a fake overlay container under `rootElement`. */
function setup() {
    const cy = cytoscape({ headless: true, styleEnabled: true, style: NODE_STYLE });
    cy.add([
        { group: 'nodes', data: { id: 'town', label: 'town' }, classes: 'region-group' },
        { group: 'nodes', data: { id: 'a', regionName: 'a', parent: 'town' }, classes: 'region', position: { x: 0, y: 0 } },
        { group: 'nodes', data: { id: 'b', regionName: 'b', parent: 'town' }, classes: 'region', position: { x: 200, y: 0 } },
        { group: 'nodes', data: { id: 'c', regionName: 'c' }, classes: 'region', position: { x: 0, y: 300 } },
    ]);
    const container = { innerHTML: '', children: [], appendChild(el) { this.children.push(el); }, style: {} };
    const ui = { cy, graphInitialized: true, rootElement: { querySelector: () => container, appendChild() {} }, graphContainer: null };
    return { cy, ui, container, mgr: new NodeOverlayManager(ui) };
}
const sizeOf = (n) => ({ w: n.numericStyle('width'), h: n.numericStyle('height') });
const encloses = (box, n, { w, h }) => {
    const bb = box.boundingBox({ includeLabels: false });
    const p = n.position();
    return bb.x1 <= p.x - w / 2 && bb.x2 >= p.x + w / 2 && bb.y1 <= p.y - h / 2 && bb.y2 >= p.y + h / 2;
};

afterEach(() => { delete globalThis.ResizeObserver; });

describe('cardSizeOf', () => {
    it('the measured card; LAYOUT 120 × 80 for no card or an unlaid one', () => {
        expect(cardSizeOf(card(120, 131))).toEqual({ width: 120, height: 131 });
        expect(cardSizeOf(null)).toEqual({ width: 120, height: 80 });
        expect(cardSizeOf(card(0, 0))).toEqual({ width: 120, height: 80 });
        expect(cardSizeOf(card(120, 0))).toEqual({ width: 120, height: 80 });
    });
});

describe('sizeNodesByCard provider (ActionNodes)', () => {
    const cards = { a: card(120, 140), b: card(120, 96) };
    const provider = { sizeNodesByCard: true, create: (id) => cards[id] ?? null };

    it('the ActionNodes node-card provider asks for it', () => {
        expect(createNodeCardProvider({ getView: () => ({ loaded: false }), document: {} }).sizeNodesByCard).toBe(true);
    });

    it('presize: the fixed size before the cards exist, the measured card once they do; uncarded nodes keep 120 × 80', () => {
        const { cy, mgr } = setup();
        mgr.provider = provider;
        mgr.presizeNodes();
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 120, h: 80 });
        mgr.rebuild();
        mgr.presizeNodes();
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 120, h: 140 });
        expect(sizeOf(cy.$id('b'))).toEqual({ w: 120, h: 96 });
        expect(sizeOf(cy.$id('c'))).toEqual({ w: 120, h: 80 });
    });

    it('after the layout settles a carded node keeps its card size, and its box encloses every card', () => {
        const { cy, mgr } = setup();
        mgr.registerProvider(provider);
        mgr.presizeNodes();
        cy.emit(LAYOUT_SETTLED_EVENT);
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 120, h: 140 });
        expect(sizeOf(cy.$id('b'))).toEqual({ w: 120, h: 96 });
        expect(encloses(cy.$id('town'), cy.$id('a'), { w: 120, h: 140 })).toBe(true);
        expect(encloses(cy.$id('town'), cy.$id('b'), { w: 120, h: 96 })).toBe(true);
    });

    it('a card that grows resizes its node and its box, and moves nothing', () => {
        const { cy, mgr } = setup();
        const grow = { a: card(120, 100), b: card(120, 96) };
        mgr.registerProvider({ sizeNodesByCard: true, create: (id) => grow[id] ?? null });
        cy.emit(LAYOUT_SETTLED_EVENT);
        const before = cy.nodes().map((n) => [n.id(), { ...n.position() }]);
        grow.a.offsetHeight = 230; // the record box opened
        expect(encloses(cy.$id('town'), cy.$id('a'), { w: 120, h: 230 })).toBe(false);
        mgr._onCardsResized([mgr._overlayElements.get('a')]);
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 120, h: 230 });
        expect(encloses(cy.$id('town'), cy.$id('a'), { w: 120, h: 230 })).toBe(true);
        expect(cy.nodes().map((n) => [n.id(), { ...n.position() }])).toEqual(before);
        // …and the next layout run reads the new size.
        mgr.presizeNodes();
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 120, h: 230 });
    });

    it('every card is observed for size changes (ResizeObserver), and the observer goes with the provider', () => {
        const seen = []; let disconnected = 0;
        globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe(el) { seen.push(el); } disconnect() { disconnected += 1; } };
        const { mgr } = setup();
        mgr.registerProvider(provider);
        expect(seen).toEqual([cards.a, cards.b]);
        mgr.unregisterProvider();
        expect(disconnected).toBeGreaterThan(0);
        expect(mgr._resizeObserver).toBe(null);
    });

    it('unregistering returns the card-sized nodes to the stylesheet size', () => {
        const { cy, mgr } = setup();
        mgr.registerProvider(provider);
        cy.emit(LAYOUT_SETTLED_EVENT);
        mgr.unregisterProvider();
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 60, h: 45 });
        expect(cy.$id('a').hasClass('has-overlay')).toBe(false);
    });
});

describe('a provider WITHOUT sizeNodesByCard (vibeCodingSim) and no provider: unchanged', () => {
    it('presize is the fixed 120 × 80 whatever the card, and the settled layout shrinks to the stylesheet 60 × 45', () => {
        const { cy, mgr } = setup();
        const big = { a: card(150, 200) };
        mgr.registerProvider((id) => big[id] ?? null);
        mgr.presizeNodes();
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 120, h: 80 });
        expect(sizeOf(cy.$id('c'))).toEqual({ w: 120, h: 80 });
        cy.emit(LAYOUT_SETTLED_EVENT);
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 60, h: 45 });
        // c has no card: never tagged, so it keeps the pre-size (as before this slice).
        expect(sizeOf(cy.$id('c'))).toEqual({ w: 120, h: 80 });
        mgr._onCardsResized([big.a]);
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 60, h: 45 });
    });

    it('with no provider, presize touches nothing', () => {
        const { cy, mgr } = setup();
        const before = cy.nodes('.region').map((n) => [n.id(), n.style('width'), n.style('height'), n.style('shape')]);
        mgr.presizeNodes();
        mgr._shrinkNodes();
        mgr._onCardsResized([card(1, 1)]);
        expect(cy.nodes('.region').map((n) => [n.id(), n.style('width'), n.style('height'), n.style('shape')])).toEqual(before);
        expect(sizeOf(cy.$id('a'))).toEqual({ w: 60, h: 45 });
    });
});
