import { createUniversalLogger } from '../../app/core/universalLogger.js';
import { LAYOUT_SETTLED_EVENT } from './layoutRun.js';
import { QUEUE_GREY, QUEUE_GREY_COLOR } from './subRegionGroups.js';

const logger = createUniversalLogger('regionGraph:overlays');

// Dimensions used for pre-sizing nodes before layout runs.  These should
// match the largest expected overlay card (two-line title + meta + badges)
// so the layout algorithm allocates enough space between nodes.
// After layout completes, nodes are shrunk back so edge lines terminate
// well inside the overlay rather than at or past its boundary.
const LAYOUT_WIDTH = 120;
const LAYOUT_HEIGHT = 80;

/**
 * ⛓ an-cards-fit: a provider that sets `sizeNodesByCard: true` (the ActionNodes node card) has its carded nodes sized
 * by the card itself: the layout spaces the REAL card (`offsetWidth` × `offsetHeight`; LAYOUT_WIDTH × LAYOUT_HEIGHT
 * while the card is not in the DOM or not laid out), the node KEEPS that size after the layout (so a compound box drawn
 * around it encloses the card, and edges end at the card's border), and a card that changes size (a record box opened,
 * an answer line) resizes its node, so its box follows. The layout is NOT re-run: the next run reads the new size.
 * Any other provider (vibeCodingSim's callback) keeps the fixed pre-size and the shrink after the layout, unchanged.
 */
export const cardSizeOf = (el) => {
  const w = el?.offsetWidth ?? 0;
  const h = el?.offsetHeight ?? 0;
  return w > 0 && h > 0 ? { width: w, height: h } : { width: LAYOUT_WIDTH, height: LAYOUT_HEIGHT };
};

/**
 * Manages DOM overlays rendered on top of Cytoscape graph nodes.
 *
 * Overlay providers are registered by external modules (e.g. vibeCodingSim)
 * via the regionGraph public API.  The provider interface is:
 *
 *   { create(nodeId, nodeData): HTMLElement | null,
 *     update?(nodeId, nodeData, existingEl): void }
 *
 * If the provider supplies `update`, refreshes will patch existing elements
 * in-place instead of tearing everything down.
 *
 * A simpler callback form `(nodeId, nodeData) => HTMLElement | null` is also
 * accepted and auto-wrapped (update = full rebuild).
 */
export class NodeOverlayManager {
  constructor(ui) {
    this.ui = ui;
    this.provider = null;          // { create, update? }
    this._overlayElements = new Map(); // nodeId → DOM element
    this._cyListeners = null;      // stored so we can remove them
    this._overlayStyleApplied = false;
    this._cardSized = false;       // the last rebuild sized its nodes by card (teardown restores them)
    this._resizeObserver = null;   // sizeNodesByCard only: card element → its node's size
  }

  /** Whether the provider asks for its carded nodes to be sized by the card (an-cards-fit). */
  get sizesByCard() { return !!this.provider?.sizeNodesByCard; }

  // --- Public API (called from index.js public functions) ---

  /**
   * Register an overlay provider.  Accepts either:
   *   - a plain callback  (nodeId, nodeData) => HTMLElement | null
   *   - an object { create(nodeId, nodeData): HTMLElement|null, update?(nodeId, nodeData, el): void }
   */
  registerProvider(providerOrCallback) {
    if (typeof providerOrCallback === 'function') {
      this.provider = { create: providerOrCallback };
    } else {
      this.provider = providerOrCallback;
    }
    this._ensureContainer();
    this._bindCyEvents();
    if (this.ui.cy && this.ui.graphInitialized) {
      this.presizeNodes();
      this.rebuild();
    }
  }

  /**
   * Remove the current overlay provider and tear down all overlay DOM/state.
   */
  unregisterProvider() {
    this.provider = null;
    this._teardownOverlays();
    this._unbindCyEvents();
  }

  /**
   * Refresh overlays after external state changes.
   * Uses `provider.update()` for in-place patching when available.
   */
  refresh() {
    if (!this.provider || !this.ui.cy) return;
    if (this.provider.update && this._overlayElements.size > 0) {
      this._updateInPlace();
    } else {
      this.rebuild();
    }
  }

  /**
   * Full rebuild — called when graph data changes (new rules loaded, etc).
   */
  rebuild() {
    if (!this.provider || !this.ui.cy) return;
    const container = this._getContainer();
    if (!container) return;

    container.innerHTML = '';
    this._overlayElements.clear();
    this._resizeObserver?.disconnect();

    this.ui.cy.nodes('.region').forEach(node => {
      if (node.hasClass('player')) return;
      const nodeId = node.data('regionName') || node.id();
      const el = this.provider.create(nodeId, node.data());
      if (!el) return;

      el.style.position = 'absolute';
      el.dataset.nodeId = nodeId;
      this._attachInteractionHandlers(el, nodeId, node);
      container.appendChild(el);
      this._overlayElements.set(nodeId, el);
      if (this.sizesByCard) this._observeCard(el);
    });
    this._cardSized = this.sizesByCard;

    this._syncViewport();
    this._applyStyleOverrides();
    this._shrinkNodes();
    // Defer position sync until browser has laid out the elements
    requestAnimationFrame(() => this._syncPositions());
  }

  /**
   * Called after graph data is (re-)built by GraphDataManager.
   */
  onGraphRebuilt() {
    if (this.provider) this.rebuild();
  }

  // --- Layout integration ---

  /** Whether a provider is currently active. */
  get active() { return !!this.provider; }

  /**
   * Pre-size region nodes so layout algorithms allocate enough space.
   * Called before layout runs.  After layout completes, _shrinkNodes()
   * removes these inline overrides so edge lines terminate inside overlays.
   */
  presizeNodes() {
    if (!this.ui.cy || !this.provider) return;
    const byCard = this.sizesByCard;
    this.ui.cy.nodes('.region').forEach(node => {
      if (node.hasClass('player')) return;
      // Start regions (e.g. Menu) carry their own smaller class-based
      // size and don't get overlay cards. Pre-sizing them here would
      // override the class style with an inline bypass and leave them
      // at LAYOUT_WIDTH/HEIGHT after layout, since _shrinkNodes only
      // restores nodes tagged .has-overlay.
      if (node.hasClass('start-region')) return;
      if (byCard) {
        // ⛓ an-cards-fit: the card's measured size (the fixed size while it has no laid-out card).
        const { width, height } = cardSizeOf(this._overlayElements.get(node.data('regionName') || node.id()));
        node.style({ width, height, shape: 'rectangle' });
        return;
      }
      node.style({ width: LAYOUT_WIDTH, height: LAYOUT_HEIGHT, shape: 'rectangle' });
    });
  }

  /**
   * Remove inline width/height set by presizeNodes(), letting nodes fall back
   * to the base stylesheet dimensions (60x45).  This ensures edge lines
   * terminate well inside any overlay card rather than at or past its boundary.
   */
  _shrinkNodes() {
    if (!this.ui.cy) return;
    if (this.sizesByCard) {
      // ⛓ an-cards-fit: a carded node keeps its card's size (its box encloses the card); never the stylesheet's 60×45.
      this._fitNodesToCards();
    } else {
      this.ui.cy.nodes('.has-overlay').removeStyle('width height');
    }
    // Defensive: if a previous presizeNodes pass ran before
    // start-region nodes were tagged (e.g. provider registered before
    // graph rebuild added the class), strip their inline sizing too
    // so the class-based smaller dimensions take effect.
    this.ui.cy.nodes('.start-region').removeStyle('width height shape');
  }


  /** sizeNodesByCard: each carded node (`.has-overlay`) at its card's current size. */
  _fitNodesToCards() {
    if (!this.ui.cy) return;
    this.ui.cy.startBatch();
    this.ui.cy.nodes('.has-overlay').forEach(node => this._fitNodeToCard(node));
    this.ui.cy.endBatch();
  }

  _fitNodeToCard(node) {
    const el = this._overlayElements.get(node.data('regionName') || node.id());
    if (!el) return;
    const { width, height } = cardSizeOf(el);
    if (node.numericStyle?.('width') === width && node.numericStyle?.('height') === height) return;
    node.style({ width, height });
  }

  /** sizeNodesByCard: a card that changes size resizes its node (no layout run), then re-centres the cards. */
  _observeCard(el) {
    if (typeof ResizeObserver === 'undefined') return;
    if (!this._resizeObserver) {
      this._resizeObserver = new ResizeObserver((entries) => this._onCardsResized(entries.map(e => e.target)));
    }
    this._resizeObserver.observe(el);
  }

  /** The nodes of the given card elements take the cards' sizes (tests call this directly: node has no ResizeObserver). */
  _onCardsResized(elements) {
    if (!this.ui.cy || !this.sizesByCard) return;
    let changed = false;
    this.ui.cy.startBatch();
    for (const el of elements) {
      const nodeId = el?.dataset?.nodeId;
      if (!nodeId || this._overlayElements.get(nodeId) !== el) continue;
      const node = this.ui.cy.getElementById(nodeId);
      if (!node || node.length === 0 || !node.hasClass('has-overlay')) continue;
      this._fitNodeToCard(node);
      changed = true;
    }
    this.ui.cy.endBatch();
    if (changed) this._syncPositions();
  }

  // --- Container management ---

  _ensureContainer() {
    if (this._getContainer()) return;
    const div = document.createElement('div');
    div.className = 'region-graph-overlay-container';
    div.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:5';
    this.ui.rootElement.appendChild(div);
  }

  _getContainer() {
    return this.ui.rootElement.querySelector('.region-graph-overlay-container');
  }

  // --- Cytoscape event binding (lazy) ---

  _bindCyEvents() {
    if (this._cyListeners || !this.ui.cy) return;
    const onViewport = () => this._syncViewport();
    const onLayoutStop = () => { this._shrinkNodes(); this._syncPositions(); this._syncViewport(); };
    const onPosition = () => this._syncPositions();

    this.ui.cy.on('viewport', onViewport);
    // ⛓ after a panel layout run SETTLES (layoutRun.js), not on any layoutstop: a superseded layout's stop would shrink
    // the nodes the next run pre-sized while it is still moving.
    this.ui.cy.on(LAYOUT_SETTLED_EVENT, onLayoutStop);
    this.ui.cy.on('position', 'node', onPosition);

    this._cyListeners = { onViewport, onLayoutStop, onPosition };
  }

  _unbindCyEvents() {
    if (!this._cyListeners || !this.ui.cy) return;
    this.ui.cy.off('viewport', this._cyListeners.onViewport);
    this.ui.cy.off(LAYOUT_SETTLED_EVENT, this._cyListeners.onLayoutStop);
    this.ui.cy.off('position', 'node', this._cyListeners.onPosition);
    this._cyListeners = null;
  }

  /**
   * Must be called after Cytoscape is (re-)created so we can re-bind.
   */
  onCyCreated() {
    this._cyListeners = null;    // old cy destroyed, references invalid
    this._overlayStyleApplied = false;
    if (this.provider) this._bindCyEvents();
  }

  // --- Viewport / position sync ---

  _syncViewport() {
    const container = this._getContainer();
    if (!this.ui.cy || !container) return;
    const zoom = this.ui.cy.zoom();
    const pan = this.ui.cy.pan();
    container.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
  }

  _syncPositions() {
    if (!this.ui.cy || this._overlayElements.size === 0) return;
    this.ui.cy.startBatch();
    this._overlayElements.forEach((el, nodeId) => {
      const node = this.ui.cy.getElementById(nodeId);
      if (!node || node.length === 0) return;
      const pos = node.position();
      const w = el.offsetWidth || LAYOUT_WIDTH;
      const h = el.offsetHeight || LAYOUT_HEIGHT;
      el.style.left = `${pos.x - w / 2}px`;
      el.style.top = `${pos.y - h / 2}px`;
    });
    this.ui.cy.endBatch();
  }

  // --- In-place update ---

  _updateInPlace() {
    this.ui.cy.nodes('.region').forEach(node => {
      if (node.hasClass('player')) return;
      const nodeId = node.data('regionName') || node.id();
      const existing = this._overlayElements.get(nodeId);
      if (existing) {
        this.provider.update(nodeId, node.data(), existing);
      }
    });
    // Sync positions in case overlay sizes changed
    requestAnimationFrame(() => this._syncPositions());
  }

  // --- Style overrides ---

  _applyStyleOverrides() {
    if (!this.ui.cy || this._overlayElements.size === 0) return;

    if (!this._overlayStyleApplied) {
      this._overlayStyleApplied = true;

      // Build all overlay style overrides in one batch
      let s = this.ui.cy.style();

      // Hide native node rendering behind overlays.
      // No width/height here — the pre-sized dimensions from presizeNodes()
      // are intentionally smaller than the overlay card so edge lines always
      // reach behind the card rather than terminating visibly outside it.
      s = s.selector('node.has-overlay').style({
        'text-opacity': 0,
        'background-opacity': 0,
        'border-width': 0,
        'shape': 'rectangle',
      });

      // Move arrows from endpoints (hidden behind overlays) to mid-edge.
      // Each selector mirrors the base stylesheet's arrow color assignments.
      s = s
        .selector('edge').style({
          'target-arrow-shape': 'none',
          'mid-target-arrow-shape': 'triangle',
          'mid-target-arrow-color': '#666',
        })
        .selector('edge.bidirectional').style({
          'source-arrow-shape': 'none',
          'mid-source-arrow-shape': 'triangle',
          'mid-source-arrow-color': '#666',
        })
        .selector('edge.inaccessible').style({
          'mid-target-arrow-color': '#8e8e8e',
        })
        .selector('edge.inaccessible.bidirectional').style({
          'mid-source-arrow-color': '#8e8e8e',
        })
        .selector('edge.accessible').style({
          'mid-target-arrow-color': '#52b845',
        })
        .selector('edge.accessible.bidirectional').style({
          'mid-source-arrow-color': '#52b845',
        })
        .selector(`edge.${QUEUE_GREY}`).style({
          'mid-target-arrow-color': QUEUE_GREY_COLOR,
        })
        .selector(`edge.${QUEUE_GREY}.bidirectional`).style({
          'mid-source-arrow-color': QUEUE_GREY_COLOR,
        })
        .selector('edge.in-path').style({
          'mid-target-arrow-color': '#6c5ce7',
        })
        .selector('edge.in-path.bidirectional').style({
          'mid-source-arrow-color': '#6c5ce7',
        })
        .selector('edge.undiscovered').style({
          'mid-target-arrow-color': '#444',
        })
        .selector('edge.undiscovered.bidirectional').style({
          'mid-source-arrow-color': '#444',
        })
        // Region-location edges should remain arrow-free
        .selector('.region-location-edge').style({
          'mid-target-arrow-shape': 'none',
        });

      s.update();
    }

    this.ui.cy.nodes('.region').forEach(node => {
      if (this._overlayElements.has(node.data('regionName') || node.id())) {
        node.addClass('has-overlay');
      }
    });
  }

  // --- Interaction handlers ---

  _attachInteractionHandlers(el, nodeId, cyNode) {
    // Forward drag to Cytoscape: disable overlay pointer events then
    // re-dispatch mousedown to the canvas so Cytoscape picks up the drag
    el.addEventListener('mousedown', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      const container = this._getContainer();
      if (container) container.style.pointerEvents = 'none';
      const canvas = this.ui.graphContainer.querySelector('canvas');
      if (canvas) {
        canvas.dispatchEvent(new MouseEvent('mousedown', {
          clientX: e.clientX, clientY: e.clientY,
          button: e.button, bubbles: true,
        }));
      }
      const onUp = () => {
        if (container) container.style.pointerEvents = '';
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mouseup', onUp);
    });

    // Click on overlay body → click the region node, exactly like a bare node: `handleRegionNodeClick` selects it,
    // publishes `regionView:regionClicked` ({ panelId: 'regionGraph', regionName }, once) and runs the panel's click
    // actions (CA-S5 retired the `regionGraph:nodeSelected` it published first).
    // ⚖ overlay card click → runClickActions (planner ruling 2026-11-20, archipelago-cc-23's option 1; slice AN-3b).
    // Until then a card's body click published nodeSelected only, so the "On click" strip never ran for an overlaid
    // node.
    el.addEventListener('click', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      this.ui.interactionManager.handleRegionNodeClick(cyNode);
    });
  }

  // --- Teardown ---

  _teardownOverlays() {
    const container = this._getContainer();
    if (container) container.innerHTML = '';
    this._overlayElements.clear();
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    const cardSized = this._cardSized;
    this._cardSized = false;

    if (this.ui.cy) {
      // ⛓ an-cards-fit: a card-sized node goes back to the stylesheet's size with its card (another provider's nodes
      // are left as they were).
      if (cardSized) this.ui.cy.nodes('.has-overlay').removeStyle('width height');
      this.ui.cy.nodes('.has-overlay').removeClass('has-overlay');

      // Restore endpoint arrows and remove mid-edge arrows
      if (this._overlayStyleApplied) {
        this._overlayStyleApplied = false;
        this.ui.cy.style()
          .selector('edge').style({
            'target-arrow-shape': 'triangle',
            'mid-target-arrow-shape': 'none',
          })
          .selector('edge.bidirectional').style({
            'source-arrow-shape': 'triangle',
            'mid-source-arrow-shape': 'none',
          })
          .selector('.region-location-edge').style({
            'target-arrow-shape': 'none',
          })
          .update();
      }
    }
  }

  destroy() {
    this._teardownOverlays();
    this._unbindCyEvents();
    const container = this._getContainer();
    if (container) container.remove();
  }
}
