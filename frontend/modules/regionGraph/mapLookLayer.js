/**
 * ⛓ THE MAP NODE LOOK (region-graph-map-look; `nodeLook.js`). With `nodeLook` = `map` and `subRegionView` = `merged`,
 * each region node of the Region Graph draws as its Region Map cell: the level art, the location squares coloured by
 * state, and the label. Node POSITIONS are the Graph's own layouts', untouched.
 *
 * ⛓ SHARED CODE, NOT A COPY. The cells are the Region Map's model (`regionMap/regionMapModel.js` `buildRegionMapModel`:
 * each display region's region object, extent and location tiles), its frames (`regionMap/regionMapFrames.js`
 * `cellFrames`, one per cell, in the Map's `level` mode) and its drawing (`regionMap/regionMapCellDraw.js`: the art, the
 * squares, the label, the fog placeholder), coloured by the shared region view (`regionView/regionViewState.js`).
 * Nothing in this file draws a pixel of its own.
 *
 * ⛓ HOW IT IS ATTACHED. One canvas UNDER Cytoscape's own (`z-index: -1` in the cy container, made a stacking context
 * while the layer is on), the size of the container, redrawn on every Cytoscape `render` (pan, zoom, drag, a class
 * change), on each region-view recompute (a snapshot: the squares re-colour, nothing is rebuilt) and when a painter's
 * bake lands. Each map node gets a STYLE BYPASS: a rectangle at its cell's aspect ratio (`MAP_NODE_LONG_PX` on its
 * long side), its body and label transparent. So Cytoscape still draws the node's BORDER (accessible, current, path,
 * selected) and every edge, location node and the player marker ABOVE the cell; edges end on the rectangle's border.
 * A cell is drawn under its node's rendered box through a camera onto that box (`cameraOntoBox`), so the art, squares
 * and label are drawn at SCREEN resolution at every zoom: no bake of our own, no re-bake thresholds (the painter's
 * bakes are its own, at the art's 16 px per tile, shared with the Region Map).
 *
 * Off (any other `nodeLook` / `subRegionView`): no canvas, no view, no bypass, no listener. `graph` is byte-identical.
 *
 * ⛓ CELLS ONLY WHERE THERE IS ART (region-graph-dots-no-art; ⚖ the user, session 84c8ab35, 2026-11-30T03:58:42.039Z,
 * "Dots where no art"). A cell HAS ART when the Region Map would paint it with a substrate painter: its model cell has a
 * `region` and `compositeMapPainterFor` names a painter (the same test `drawCellArt` counts as `stats.art`). Only those
 * nodes get a bypass and a cell; every other node draws as the graph's own node, untouched. A world with no art at all
 * leaves the layer OFF (no canvas, no view, no listener: byte-identical to `graph`), and is told apart CHEAPLY: when no
 * sidecar of the player names a painter substrate, the Region Map model is never built for it (`artCoverage`).
 */
import eventBus from '../../app/core/eventBus.js';
import settingsManager from '../../app/core/settingsManager.js';
import { stateManagerProxySingleton as stateManager, getLastRawJsonData } from '../stateManager/index.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { createRegionViewState } from '../regionView/regionViewState.js';
import { regionOfCell } from '../regionView/regionViewModel.js';
import { hookCtxFor } from '../procgenCore/atlasCache.js';
import { compositeMapPainterFor } from '../procgenCore/compositeMapRenderer.js';
import { buildRegionMapModel } from '../regionMap/regionMapModel.js';
import { cellFrames } from '../regionMap/regionMapFrames.js';
import { MIN_SQUARE_PX, squareAt } from '../regionMap/regionMapOverlay.js';
import {
    cameraOntoBox, drawCellArt, drawCellLabel, drawCellRoute, drawCellSquares, drawPlaceholderCell,
} from '../regionMap/regionMapCellDraw.js';
import { SHOW_SOLVER_ROUTES_SCHEMA, SolverRouteConsumer } from '../regionMap/solverRouteConsumer.js';
import { nodeLookApplies, syncNodeLookControl } from './nodeLook.js';
import { isRegionGroupNode } from './subRegionGroups.js';

/** A map node's long side (model px): the merged node's width, so the graph's spacing still fits it. */
export const MAP_NODE_LONG_PX = 72;
/** A map node's short side never goes under this (model px), however thin its level. */
export const MAP_NODE_MIN_PX = 16;
/** The style bypass a map node carries (and loses when the layer turns off). */
export const MAP_NODE_STYLE_KEYS = Object.freeze(['shape', 'width', 'height', 'background-opacity', 'text-opacity']);
const SCRATCH_KEY = '_rgMapKey';
/** The scratch key a map node carries (read by `botPlanLayer.js` to tell a map node, whose label the look hides). */
export const MAP_SCRATCH_KEY = SCRATCH_KEY;
const OWNER = 'regionGraph:mapLook';
/** ⛓ region-tiles-solver-path: the Region Graph's "Show solver routes on tiles" (its schema: `SHOW_SOLVER_ROUTES_SCHEMA`). */
export const SHOW_SOLVER_ROUTES_KEY = 'moduleSettings.regionGraph.showSolverRoutes';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** A map node's size (model px) for a frame: the cell's aspect ratio, `MAP_NODE_LONG_PX` on its long side. */
export function mapNodeSize(frame) {
    const ar = frame.cell.w / frame.cell.h;
    const w = ar >= 1 ? MAP_NODE_LONG_PX : Math.max(MAP_NODE_MIN_PX, MAP_NODE_LONG_PX * ar);
    const h = ar >= 1 ? Math.max(MAP_NODE_MIN_PX, MAP_NODE_LONG_PX / ar) : MAP_NODE_LONG_PX;
    return { w, h };
}

/**
 * The Region Map cell a Region Graph node draws as: a merged node → its display key; a region node → the cell its
 * region folds into; anything else (the player marker, a location node, a nested box) → null.
 */
export function cellKeyOfNode(node, keyOfRegion) {
    if (!node || node.hasClass('player') || node.hasClass('location-node') || isRegionGroupNode(node, 'box')) return null;
    if (isRegionGroupNode(node, 'merged')) return node.data('groupKey') ?? null;
    return keyOfRegion.get(node.data('regionName') ?? node.id()) ?? null;
}

/**
 * Could any region of these sidecars (`preset_sidecars[player]`) draw art? True when one has a `playable_payload` and its
 * substrate (`render_hint`, else `substrate`, as `compositeMapIdOf` reads it) registers a painter. False → the world has no
 * art, and the model need not be built to know it. True only says "maybe": a payload can still be refused (drawn generic).
 */
export function sidecarsMayHaveArt(sidecars, registry = substrateRegistry) {
    for (const sc of Object.values(sidecars ?? {})) {
        if (sc?.playable_payload && compositeMapPainterFor({ render_hint: sc.render_hint, substrate: sc.substrate }, registry)) return true;
    }
    return false;
}

/** The keys of the model's cells that draw art (a `region` its substrate paints). */
export function artKeysOfModel(model, registry = substrateRegistry) {
    const keys = new Set();
    for (const [key, cell] of model?.cells ?? []) if (cell.region && compositeMapPainterFor(cell.region, registry)) keys.add(key);
    return keys;
}

/** `'none'` | `'mixed'` | `'all'` for a model's cells and its art keys. */
export function coverageOf(cellCount, artCount) {
    if (artCount === 0) return 'none';
    return artCount < cellCount ? 'mixed' : 'all';
}

/** One frame per cell, each in the Region Map's `level` mode on its own (so its cell is exactly its level). */
export function framesOfModel(model) {
    const frames = new Map();
    for (const [key, cell] of model.cells) {
        const one = cellFrames(new Map([[key, { gx: 0, gy: 0 }]]), new Map([[key, cell.extent]]), 'level');
        frames.set(key, one.get(key));
    }
    return frames;
}

export class MapLookLayer {
    /** @param {object} ui - the RegionGraphUI (cy, graphContainer, nodeLook, subRegionView) */
    constructor(ui, { registry = substrateRegistry } = {}) {
        this.ui = ui;
        this.registry = registry;
        this.on = false;
        this.model = null;
        this.frames = new Map();
        this.keyOfRegion = new Map();
        this._modelRules = null;
        this.modelBuilds = 0;
        /** `{ rules, playerId, coverage, keys }`: the loaded world's art, once per rules document (`artCoverage`). */
        this._art = null;
        this.source = null;
        this.canvas = null;
        this.view = null;
        this.vp = { w: 0, h: 0 };
        this.dpr = 1;
        this._nodes = [];
        this._squares = [];
        this._paintHandle = null;
        this._onRender = () => this.paint();
        this._onArt = () => { if (this.on) this.requestPaint(); };
        this.stats = this._freshStats();
        // ⛓ SOLVER ROUTES (slice region-tiles-solver-path): wanted while the look is ON and the toggle is on (a node
        // draws a tile only then); an update repaints a SHOWN panel (≤ 1 per frame), a hidden one paints once on show.
        this.solverRoutesToggle = SHOW_SOLVER_ROUTES_SCHEMA.default;
        this.solverRoutes = new SolverRouteConsumer({
            owner: OWNER, eventBus, registry: this.registry,
            isShown: () => this.ui.isPanelVisible?.() === true, requestPaint: () => this.requestPaint(),
        });
    }

    /** The toggle (`regionGraphUI.loadSolverRoutesSetting`). */
    setSolverRoutes(on) {
        this.solverRoutesToggle = on === true;
        this._syncSolverRoutes();
    }

    _syncSolverRoutes() {
        this.solverRoutes.setEnabled(this.on && this.solverRoutesToggle);
    }

    _freshStats() {
        return {
            nodes: 0, cells: 0, art: 0, generic: 0, fogged: 0, squares: 0, paints: 0, lastPaintMs: null, maxPaintMs: 0,
            modelMs: null, applyMs: null, recolours: 0, lastRecolourMs: null, maxRecolourMs: 0, firstPaintMs: null,
        };
    }

    /** Does the map look draw now? */
    get wanted() {
        return !!this.ui.cy && nodeLookApplies(this.ui.nodeLook, this.ui.subRegionView);
    }

    /** Turn the layer on or off to match the settings, and (on) re-apply it to the nodes the graph holds now. */
    sync() {
        const on = this._sync();
        syncNodeLookControl(this.ui);
        return on;
    }

    _sync() {
        if (!this.wanted) {
            if (this.on) this._off();
            return false;
        }
        const t0 = now();
        // A world with no art draws the graph's own nodes: the layer stays off (and the model unbuilt when cheap to tell).
        if (this.artCoverage() === 'none' || !this._ensureModel()) {
            if (this.on) this._off();
            return false;
        }
        if (!this.on) this._turnOn(t0);
        this._applyNodes();
        this.paint();
        return true;
    }

    /**
     * The loaded world's Region Map art → `'none'` | `'mixed'` | `'all'`, or null (no rules loaded, or the model could not
     * be built). Once per rules document and player. No sidecar naming a painter → `'none'` WITHOUT building the model.
     */
    artCoverage() {
        const got = this._rules();
        if (!got) return null;
        if (this._art && this._art.rules === got.rules && this._art.playerId === got.playerId) return this._art.coverage;
        const sidecars = got.rules?.preset_sidecars?.[got.playerId] ?? null;
        let keys = new Set();
        let coverage = 'none';
        if (sidecarsMayHaveArt(sidecars, this.registry)) {
            if (!this._ensureModel()) return null;
            keys = artKeysOfModel(this.model, this.registry);
            coverage = coverageOf(this.model.cells.size, keys.size);
        }
        this._art = { rules: got.rules, playerId: got.playerId, coverage, keys };
        return coverage;
    }

    /** After the graph rebuilt its elements (the old nodes, and their bypasses, are gone). */
    onGraphBuilt() {
        if (this.on || this.wanted) this.sync();
    }

    _rules() {
        const last = getLastRawJsonData();
        if (!last?.rawJsonData) return null;
        return { rules: last.rawJsonData, playerId: String(last.selectedPlayerInfo?.playerId ?? '1') };
    }

    /** The Region Map's model for the loaded rules (rebuilt only when the rules document changes). */
    _ensureModel() {
        const got = this._rules();
        if (!got) return false;
        if (this.model && this._modelRules === got.rules && this.source?.playerId === got.playerId) return true;
        const t0 = now();
        this.modelBuilds += 1;
        try {
            this.model = buildRegionMapModel({
                rules: got.rules, player: got.playerId, registry: this.registry, hookCtx: hookCtxFor(got.rules, got.playerId),
            });
        } catch (e) {
            console.warn('regionGraph: the map look could not build the Region Map model', e);
            this.model = null;
            return false;
        }
        this._modelRules = got.rules;
        this.source = { rules: got.rules, playerId: got.playerId };
        this.frames = framesOfModel(this.model);
        this.keyOfRegion = new Map();
        for (const [key, cell] of this.model.cells) for (const m of cell.members) this.keyOfRegion.set(m, key);
        this.stats.modelMs = now() - t0;
        return true;
    }

    /** The loaded rules' `preset_sidecars[player]` (read without building the model), or null. */
    loadedSidecars() {
        const got = this._rules();
        return got?.rules?.preset_sidecars?.[got.playerId] ?? null;
    }

    /**
     * ⛓ region-graph-direction-layout: the Region Map model for the loaded rules, built (and cached) whether or not the
     * look is on → `{ model, rules, playerId }`, or null (no rules, or the model could not be built).
     */
    regionMapModel() {
        if (!this._ensureModel()) return null;
        return { model: this.model, rules: this.source.rules, playerId: this.source.playerId, frames: this.frames };
    }

    _turnOn(t0) {
        this.on = true;
        this._onAt = t0;
        this.stats = { ...this._freshStats(), modelMs: this.stats.modelMs };
        const host = this.ui.graphContainer;
        if (host && typeof document !== 'undefined') {
            this.canvas = document.createElement('canvas');
            this.canvas.className = 'rg-map-look-canvas';
            // The in-app rows and the probes read the layer through its canvas (`.rg-map-look-canvas`).
            this.canvas.mapLook = this;
            Object.assign(this.canvas.style, {
                position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '-1',
            });
            this._hostIsolation = host.style.isolation;
            host.style.isolation = 'isolate';
            host.appendChild(this.canvas);
        }
        // ⛓ The squares' colours: the shared region view, as the Region Map reads it. A recompute (≤ 1 per frame)
        // re-colours by repainting; the time from the recompute's start to the end of that paint is `lastRecolourMs`.
        this.view = createRegionViewState({
            stateManager, eventBus, discovery: discoveryStateSingleton, gameState: safeGameState(),
            registry: this.registry, settings: settingsManager,
            getRules: () => this._rules(),
            showUndiscovered: () => this.ui.controlPanel?.querySelector?.('#graph-show-undiscovered')?.checked ?? true,
            owner: OWNER,
            schedule: (fn) => {
                const run = () => {
                    const s = now();
                    fn();
                    const ms = now() - s;
                    this.stats.recolours += 1;
                    this.stats.lastRecolourMs = ms;
                    this.stats.maxRecolourMs = Math.max(this.stats.maxRecolourMs, ms);
                };
                return typeof requestAnimationFrame === 'function' ? { raf: requestAnimationFrame(run) } : { timeout: setTimeout(run, 16) };
            },
        });
        this._unsubView = this.view.subscribe(() => this.paint());
        this.ui.cy.on('render', this._onRender);
        this._syncSolverRoutes();
    }

    _off() {
        this.on = false;
        this._syncSolverRoutes();
        const cy = this.ui.cy;
        cy?.off?.('render', this._onRender);
        cy?.batch?.(() => {
            for (const n of this._nodes) {
                if (n.removed?.()) continue;
                n.removeStyle(MAP_NODE_STYLE_KEYS.join(' '));
                n.removeScratch(SCRATCH_KEY);
            }
        });
        this._nodes = [];
        this._squares = [];
        try { this._unsubView?.(); } catch { /* gone */ }
        this.view?.dispose();
        this.view = null;
        if (this._paintHandle != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._paintHandle);
        this._paintHandle = null;
        if (this.canvas) {
            this.canvas.remove();
            this.canvas = null;
            if (this.ui.graphContainer) this.ui.graphContainer.style.isolation = this._hostIsolation ?? '';
        }
    }

    /** Give every node that draws a cell its bypass (rectangle, cell aspect, transparent body and label). */
    _applyNodes() {
        const t0 = now();
        const cy = this.ui.cy;
        this._nodes = [];
        const artKeys = this._art?.keys ?? null;
        cy.batch(() => {
            cy.nodes().forEach((n) => {
                const key = cellKeyOfNode(n, this.keyOfRegion);
                // ⛓ region-graph-dots-no-art: a cell without art leaves its node the graph's own.
                const f = key != null && artKeys?.has(key) ? this.frames.get(key) : null;
                if (!f) return;
                const { w, h } = mapNodeSize(f);
                n.style({ shape: 'rectangle', width: w, height: h, 'background-opacity': 0, 'text-opacity': 0 });
                n.scratch(SCRATCH_KEY, key);
                this._nodes.push(n);
            });
        });
        this.stats.nodes = this._nodes.length;
        this.stats.applyMs = now() - t0;
    }

    requestPaint() {
        if (!this.on || this._paintHandle != null) return;
        if (typeof requestAnimationFrame !== 'function') { this.paint(); return; }
        this._paintHandle = requestAnimationFrame(() => { this._paintHandle = null; this.paint(); });
    }

    _resize() {
        const host = this.ui.graphContainer;
        const w = Math.max(0, Math.round(host?.clientWidth ?? 0));
        const h = Math.max(0, Math.round(host?.clientHeight ?? 0));
        const dpr = globalThis.devicePixelRatio || 1;
        if (w === this.vp.w && h === this.vp.h && dpr === this.dpr) return;
        this.vp = { w, h };
        this.dpr = dpr;
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
    }

    /** Draw every visible map node's cell under its rendered box: art (or fog), then squares, then labels. */
    paint() {
        if (!this.on || !this.canvas || !this.model) return;
        const t0 = now();
        if (!this.canvas.isConnected && this.ui.graphContainer) this.ui.graphContainer.appendChild(this.canvas);
        this._resize();
        const ctx = this.canvas.getContext('2d');
        if (!ctx) return;
        const { dpr, vp } = this;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, vp.w, vp.h);
        const view = this.view?.get();
        const stats = { cells: 0, art: 0, generic: 0, fogged: 0 };
        const shown = [];
        this._squares = [];
        for (const n of this._nodes) {
            if (n.removed() || !n.visible()) continue;
            const key = n.scratch(SCRATCH_KEY);
            const f = this.frames.get(key);
            const p = n.renderedPosition();
            const w = n.renderedWidth();
            const h = n.renderedHeight();
            const box = { x: p.x - w / 2, y: p.y - h / 2, w, h };
            if (!(w > 0) || box.x > vp.w || box.y > vp.h || box.x + w < 0 || box.y + h < 0) continue;
            const camera = cameraOntoBox(f, box, vp);
            stats.cells += 1;
            if (n.hasClass('undiscovered-placeholder') || n.hasClass('group-placeholder')) {
                stats.fogged += 1;
                drawPlaceholderCell(ctx, { frame: f, camera, vp });
                continue;
            }
            const cell = this.model.cells.get(key);
            drawCellArt(ctx, {
                frame: f, cell, camera, vp, dpr, source: this.source, onArt: this._onArt, registry: this.registry, stats,
                warnTag: 'regionGraph',
            });
            shown.push({ f, cell, camera });
        }
        for (const s of shown) {
            drawCellSquares(ctx, { frame: s.f, cell: s.cell, camera: s.camera, vp, minSquarePx: MIN_SQUARE_PX, view, out: this._squares });
        }
        // ⛓ SOLVER ROUTES: over the art and the squares, under the labels; nothing at all when off.
        stats.routes = 0;
        stats.liveRoutes = 0;
        stats.routeKeys = [];
        if (this.solverRoutes.enabled) {
            for (const s of shown) {
                const drew = drawCellRoute(ctx, { frame: s.f, cell: s.cell, camera: s.camera, vp, dpr, source: this.source,
                    registry: this.registry, warnTag: 'regionGraph' });
                if (drew) { stats.routes += 1; stats.routeKeys.push(s.f.key); }
                if (drew === 'live') stats.liveRoutes += 1;
            }
        }
        for (const s of shown) drawCellLabel(ctx, { frame: s.f, cell: s.cell, camera: s.camera, vp });
        const ms = now() - t0;
        Object.assign(this.stats, stats, { squares: this._squares.length, paints: this.stats.paints + 1, lastPaintMs: ms,
            maxPaintMs: Math.max(this.stats.maxPaintMs, ms) });
        if (this.stats.firstPaintMs == null && stats.cells > 0) this.stats.firstPaintMs = now() - this._onAt;
        if (this.canvas.dataset) {
            this.canvas.dataset.cells = String(stats.cells);
            this.canvas.dataset.squares = String(this._squares.length);
        }
    }

    /**
     * The location square of map node `node` under the rendered point `pos` (the last drawn wins), or null.
     * → `{ location, region }`: the region is the location's rules region (as the Region Map's square click picks it).
     */
    squareAtNode(node, pos) {
        if (!this.on || !pos) return null;
        const key = node?.scratch?.(SCRATCH_KEY);
        if (key == null) return null;
        const q = squareAt(this._squares.filter((s) => s.key === key), pos.x, pos.y);
        if (!q) return null;
        const view = this.view?.get();
        const members = this.model?.cells.get(key)?.members ?? [];
        return { location: q.location, region: view?.locations?.get(q.location)?.region ?? regionOfCell(key, members) };
    }

    /** A plain snapshot for the in-app rows and the probes. */
    getDebugState() {
        return {
            on: this.on,
            wanted: this.wanted,
            artCoverage: this._art?.coverage ?? null,
            artCells: this._art?.keys.size ?? null,
            modelBuilds: this.modelBuilds,
            nodes: this._nodes.length,
            stats: { ...this.stats },
            squares: this._squares.map((q) => ({ location: q.location, key: q.key, color: q.color, sx: q.sx, sy: q.sy, side: q.side })),
            nodeKeys: this._nodes.map((n) => [n.id(), n.scratch(SCRATCH_KEY)]),
            canvas: !!this.canvas?.isConnected,
            solverRoutes: { enabled: this.solverRoutes.enabled, toggle: this.solverRoutesToggle, ...this.solverRoutes.stats },
        };
    }

    dispose() {
        if (this.on) this._off();
        this.solverRoutes.dispose();
    }
}

function safeGameState() {
    try { return getGameStateSingleton(); } catch { return null; }
}
