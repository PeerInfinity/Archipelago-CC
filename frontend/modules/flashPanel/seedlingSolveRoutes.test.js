/**
 * flashPanel/seedlingSolveRoutes — ⛓ SOLVER ROUTES (slice `region-tiles-solver-path`; ⚖ the user
 * 2026-11-30T02:26:21.441Z): the solver's route per room, a read-only tap on the progress stream, and its drawing on a
 * Region Map / Region Graph tile through the painter's own letterbox. Pinned in node over frozen fixtures:
 *
 *   1. THE STORE — a final route per level kept, replaced by a newer final, untouched by a refusal; the live state;
 *      cleared; stale / out-of-order notes dropped (the panel's own `applyProgress`).
 *   2. THE TAP — 0 wants = 0 listeners on a REAL `createWorkerSolveService`; the first want subscribes, the last release
 *      unsubscribes; the panel's watcher at its default rate + this tap asks the worker for EXACTLY the panel's rate
 *      (the tap never makes the stream faster); a runtime swap (a service gone) clears the store.
 *   3. THE TRANSFORM — a route tile lands on the art's tile: `levelFrameOf` uses the bake's letterbox; `drawRegion`'s
 *      output is byte-identical to the base's (digest pinned); a route tile's pixel through `drawCellRoute` equals the
 *      tile centre `drawCellArt` paints it at.
 *   4. THE WATCHER VIEW is byte-identical (its ops digest on the routed L12 stream, pinned at the slice's base).
 *
 * ── MUTATION LIST (run during development; each row's catcher named) ──
 *   s1 a final with no route forgets the level's final         -> '1. … a refusal keeps …' reds
 *   s2 the tap subscribes at construction (no want)              -> '2. … 0 wants = 0 listeners …' reds
 *   s3 the tap asks the panel's default rate (100 ms)            -> '2. … never faster …' reds (alone: 100, not 1000)
 *   s4 the swap check skipped                                    -> '2. … a runtime swap clears …' reds
 *   s5 `levelFrameOf` ignores the letterbox's centring           -> '3. … route tile → the art tile …' reds
 *   s6 one `progress` across services (the old shape)           -> '1. two SERVICES interleaved …' reds
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    ROUTES_UPDATED_EVENT, SOLVE_ROUTES_INTERVAL_MS, createSolveRouteStore, createSolveRouteTap, routeOfSnapshot,
} from './seedlingSolveRoutes.js';
import { createSolveProgressFeed } from './seedlingSolveProgress.js';
import { createWorkerSolveService } from '../seedlingDemo/jsRuntimeSolveService.js';
import { SOLVE_PROGRESS_INTERVAL_MS } from '../seedlingDemo/solveProgressTap.js';
import { COLORS, TILE_PX } from '../procgenCore/compositeMapRenderer.js';
import {
    ROUTE_STYLE, createSeedlingCompositePainter, drawRouteOnLevel, letterboxOf, routeTileCentre,
} from './seedlingCompositeMap.js';
import { SolveWatchView } from './seedlingSolveWatchView.js';
import { BAKE_TILE_PX, drawCellRoute } from '../regionMap/regionMapCellDraw.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const MAP = JSON.parse(readFileSync(join(HERE, 'atlases/seedling-map.json'), 'utf8'));
const rulesOf = (preset) => JSON.parse(readFileSync(join(ROOT, `frontend/presets/${preset}/AP_1/AP_1_rules.json`), 'utf8'));
const PLAYTHROUGH = rulesOf('seedling_playthrough');
const GENERATED = rulesOf('seedling_generated_room');
const seedlingSidecars = (rules) => Object.entries(rules.preset_sidecars['1'])
    .filter(([, sc]) => String(sc.substrate).startsWith('flash_seedling'));
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);

/* ── fixtures: the watcher tests' L12 stream (seedlingSolveWatch.test.js), as feed notes ── */

const goalTree = (active = true) => ({ key: 'segment', role: 'segment', label: 'L12', attempts: 1, successes: 0, active,
    children: [{ key: 'segment/goal#0', role: 'goal', label: 'reach-exit (432,352)', attempts: 1, successes: 0, active, children: [] }] });
const L12_WALK = { level: 12, cells: [[1, 5], [2, 5], [2, 6], [3, 6], [4, 6]], dashes: [] };
const L12_ROUTE = { level: 12, cells: [[1, 5], [2, 5], [3, 6], [4, 6]], dashes: [[2, 5], [3, 6]] };
const snap = (seq, { outcome = 'running', best, level = 12, tiles = { level, tile: 16, cols: 40, rows: 60, cells: [] } } = {}) => ({
    v: 2, seq, segment: { name: 'L', index: 0, level, pass: 'full', outcome }, tree: goalTree(outcome === 'running'), tiles,
    budget: { spent: { shouldStop: seq }, limit: { shouldStop: 640 } }, ...(best ? { best } : {}) });
const note = (solveId, s, final = false, service = 1) => ({ service, solveId, snapshot: s, final });

describe('1. THE STORE — a final route per level, the live one, cleared', () => {
    it('routeOfSnapshot: the route on its own level, its presses, the other pass faint, the goal ✕ (432,352 → 27,22)', () => {
        const r = routeOfSnapshot(snap(3, { best: { ok: true, pass: 'full', route: L12_ROUTE, passRoutes: { dashless: L12_WALK } } }));
        expect(r).toEqual({ level: 12, cells: L12_ROUTE.cells, dashes: L12_ROUTE.dashes, thinned: null,
            others: [{ pass: 'dashless', label: 'Plain walk', cells: L12_WALK.cells }], goal: [27, 22] });
        expect(routeOfSnapshot(snap(1))).toBe(null); // no plan in hand
        // the goal ✕ only when the tile map is the route's level (else it belongs to another room)
        expect(routeOfSnapshot(snap(2, { best: { ok: true, route: L12_ROUTE }, tiles: { level: 13, cells: [] } })).goal).toBe(null);
    });

    it('live while running; FINAL kept per level; a newer final replaces it; a refusal keeps the old final', () => {
        const st = createSolveRouteStore();
        expect(st.apply(note(1, snap(1)))).toBe(null); // nothing in hand: nothing a tile draws
        expect(st.apply(note(1, snap(2, { best: { ok: true, route: L12_WALK } })))).toEqual({ level: 12, final: false });
        expect(st.live).toMatchObject({ level: 12, cells: L12_WALK.cells, solveId: 1 });
        expect(st.liveFor(12)).toBe(st.live);
        expect(st.liveFor(13)).toBe(null);
        expect(st.finalFor(12)).toBe(null);
        expect(st.apply(note(1, snap(3, { outcome: 'solved', best: { ok: true, route: L12_ROUTE } }), true))).toEqual({ level: 12, final: true });
        expect(st.live).toBe(null);
        expect(st.finalFor(12)).toMatchObject({ level: 12, cells: L12_ROUTE.cells, dashes: L12_ROUTE.dashes, solveId: 1 });
        // another room
        st.apply(note(2, snap(1, { level: 7, best: { ok: true, route: { level: 7, cells: [[0, 0], [1, 0]], dashes: null } } }), true));
        expect(st.levels()).toEqual([7, 12]);
        // a newer final on level 12 replaces it
        st.apply(note(3, snap(1, { best: { ok: true, route: L12_WALK } }), true));
        expect(st.finalFor(12).cells).toEqual(L12_WALK.cells);
        expect(st.finalFor(12).solveId).toBe(3);
        // a refusal (a final with no route): the live state ends, the old final stays
        st.apply(note(4, snap(1, { best: { ok: true, route: L12_ROUTE } })));
        expect(st.liveFor(12)).toBeTruthy();
        expect(st.apply(note(4, snap(2, { outcome: 'refused' }), true))).toEqual({ level: 12, final: true });
        expect(st.live).toBe(null);
        expect(st.finalFor(12).solveId).toBe(3);
    });

    it('a stale or out-of-order note is dropped (the panel\'s applyProgress): no change', () => {
        const st = createSolveRouteStore();
        st.apply(note(5, snap(4, { best: { ok: true, route: L12_ROUTE } })));
        const v = st.version;
        expect(st.apply(note(4, snap(9, { best: { ok: true, route: L12_WALK } })))).toBe(null); // an older solve
        expect(st.apply(note(5, snap(3, { best: { ok: true, route: L12_WALK } })))).toBe(null); // an older seq
        expect(st.version).toBe(v);
        expect(st.live.cells).toEqual(L12_ROUTE.cells);
    });

    it('two SERVICES interleaved (different solve ids, both running): neither drops the other\'s notes (js-28 item 1)', () => {
        const st = createSolveRouteStore();
        const r7 = { level: 7, cells: [[0, 0], [1, 0]], dashes: [] };
        // service 1 at solve 5, service 2 at solve 1 (a lower id): both kept, in order within each service
        expect(st.apply(note(5, snap(1, { best: { ok: true, route: L12_ROUTE } }), false, 1))).toEqual({ level: 12, final: false });
        expect(st.apply(note(1, snap(1, { level: 7, best: { ok: true, route: r7 } }), false, 2))).toEqual({ level: 7, final: false });
        expect(st.apply(note(5, snap(2, { best: { ok: true, route: L12_WALK } }), true, 1))).toEqual({ level: 12, final: true });
        expect(st.apply(note(1, snap(2, { level: 7, best: { ok: true, route: r7 } }), true, 2))).toEqual({ level: 7, final: true });
        expect(st.levels()).toEqual([7, 12]);
        // within one service a stale note is still dropped
        expect(st.apply(note(4, snap(9, { best: { ok: true, route: L12_ROUTE } }), true, 1))).toBe(null);
        expect(st.finalFor(12).cells).toEqual(L12_WALK.cells);
    });

    it('clear forgets every final and the live one (a new world)', () => {
        const st = createSolveRouteStore();
        st.apply(note(1, snap(1, { best: { ok: true, route: L12_ROUTE } }), true));
        st.apply(note(2, snap(1, { level: 3, best: { ok: true, route: { level: 3, cells: [[1, 1], [2, 1]] } } })));
        expect(st.clear()).toBe(true);
        expect(st.levels()).toEqual([]);
        expect(st.live).toBe(null);
        expect(st.clear()).toBe(false);
        // and solve ids start over (a new runtime numbers from 1 again)
        expect(st.apply(note(1, snap(1, { best: { ok: true, route: L12_ROUTE } }), true))).toEqual({ level: 12, final: true });
    });
});

/* ── 2. the tap over REAL solve services (a worker double that says `started` and never answers) ── */

function silentService() {
    const workers = [];
    const service = createWorkerSolveService({ createWorker: () => {
        const w = { onmessage: null, onerror: null, posted: [], postMessage(m) { w.posted.push(m); }, terminate() {} };
        workers.push(w);
        return w;
    } });
    const solves = () => workers.flatMap((w) => w.posted).filter((m) => m.type === 'solve');
    return { service, workers, solves };
}
const manualTimers = () => {
    const ticks = [];
    return { ticks, timers: { setInterval: (fn) => { ticks.push(fn); return ticks.length; }, clearInterval: () => {} },
        tick() { for (const fn of ticks) fn(); } };
};

describe('2. THE TAP — fed only while wanted; never faster than the panel; cleared on a swap', () => {
    it('0 wants = 0 listeners on the service; the first want subscribes; the last release unsubscribes', () => {
        const { service, solves } = silentService();
        const t = manualTimers();
        const tap = createSolveRouteTap({ getServices: () => [service], timers: t.timers });
        expect(service.progressSubscribed).toBe(false);
        expect(tap.subscribed).toBe(0);
        service.start({ source: { records: null } });
        expect(solves()[0].progress).toBeUndefined(); // the envelope is today's: no stream asked
        const a = tap.want('regionMap');
        const b = tap.want('regionGraph:mapLook');
        expect(service.progressSubscribed).toBe(true);
        expect(tap.subscribed).toBe(1);
        expect(tap.wants).toBe(2);
        a();
        a(); // idempotent
        expect(service.progressSubscribed).toBe(true);
        b();
        expect(tap.wants).toBe(0);
        expect(tap.isOpen).toBe(false);
        expect(service.progressSubscribed).toBe(false);
        service.dispose();
    });

    it('the panel\'s watcher at its DEFAULT rate + this tap: the worker is asked EXACTLY the panel\'s rate (never faster); the tap alone asks the slowest', () => {
        expect(SOLVE_ROUTES_INTERVAL_MS).toBe(1000);
        const ask = (withPanel, withTap) => {
            const { service, solves } = silentService();
            const t = manualTimers();
            const offs = [];
            if (withPanel) {
                // the Seedling panel's own feed, as `SolveProgressView` builds it (`intervalMs: () => this.intervalMs`)
                const feed = createSolveProgressFeed({ getServices: () => [service], onNote: () => {}, intervalMs: () => SOLVE_PROGRESS_INTERVAL_MS, timers: t.timers });
                feed.open();
                offs.push(() => feed.close());
            }
            if (withTap) offs.push(createSolveRouteTap({ getServices: () => [service], timers: t.timers }).want('regionMap'));
            service.start({ source: { records: null } });
            const m = solves()[0];
            for (const off of offs) off();
            service.dispose();
            return m.progress ? m.progressIntervalMs : null;
        };
        expect(ask(false, false)).toBe(null);
        expect(ask(true, false)).toBe(SOLVE_PROGRESS_INTERVAL_MS);
        expect(ask(true, true)).toBe(ask(true, false));
        expect(ask(false, true)).toBe(1000);
    });

    it('notes reach the store and publish routesUpdated {level, final}; a runtime swap (a service gone) clears it', () => {
        const svcA = silentService();
        const svcB = silentService();
        let list = [svcA.service];
        const t = manualTimers();
        const events = [];
        const tap = createSolveRouteTap({ getServices: () => list, timers: t.timers, publish: (e, d) => events.push([e, d]) });
        const off = tap.want('regionMap');
        const h = svcA.service.start({ source: { records: null } });
        const post = (s, final) => svcA.workers[0].onmessage({ data: { type: 'solve-progress', id: h.id, snapshot: s, final } });
        post(snap(1, { best: { ok: true, route: L12_WALK } }), false);
        post(snap(2, { outcome: 'solved', best: { ok: true, route: L12_ROUTE } }), true);
        expect(events).toEqual([[ROUTES_UPDATED_EVENT, { level: 12, final: false }], [ROUTES_UPDATED_EVENT, { level: 12, final: true }]]);
        expect(tap.store.finalFor(12).cells).toEqual(L12_ROUTE.cells);
        // the runtime swapped: A is gone, B is up → the store forgets A's rooms
        list = [svcB.service];
        t.tick();
        expect(tap.store.levels()).toEqual([]);
        expect(events.at(-1)).toEqual([ROUTES_UPDATED_EVENT, { level: null, final: true }]);
        expect(svcA.service.progressSubscribed).toBe(false);
        expect(svcB.service.progressSubscribed).toBe(true);
        off();
        expect(svcB.service.progressSubscribed).toBe(false);
        svcA.service.dispose();
        svcB.service.dispose();
    });
});

/* ── 3. the transform: the painter's letterbox, node seams ── */

function recorder(width = 0, height = 0) {
    const ops = [];
    const ctx = {
        fillStyle: null, strokeStyle: null, lineWidth: null, imageSmoothingEnabled: true, globalAlpha: 1, lineCap: null, lineJoin: null,
        fillRect: (...a) => ops.push({ op: 'fillRect', style: ctx.fillStyle, a }),
        strokeRect: (...a) => ops.push({ op: 'strokeRect', a }),
        fillText: (...a) => ops.push({ op: 'fillText', a }), measureText: (t) => ({ width: String(t ?? '').length }),
        font: null, textAlign: null, textBaseline: null,
        drawImage: (img, ...a) => ops.push({ op: 'drawImage', w: img.width, h: img.height, a }),
        save: () => ops.push({ op: 'save' }), restore: () => ops.push({ op: 'restore' }),
        setTransform: (...a) => ops.push({ op: 'setTransform', a }),
        beginPath: () => ops.push({ op: 'beginPath' }), closePath: () => ops.push({ op: 'closePath' }),
        moveTo: (...a) => ops.push({ op: 'moveTo', a }), lineTo: (...a) => ops.push({ op: 'lineTo', a }),
        stroke: () => ops.push({ op: 'stroke', style: ctx.strokeStyle, w: ctx.lineWidth }),
        fill: () => ops.push({ op: 'fill', style: ctx.fillStyle }),
        setLineDash: (d) => ops.push({ op: 'setLineDash', d }),
        getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData: () => {},
    };
    return { width, height, ops, ctx, getContext: () => ctx };
}
function seams() {
    const macro = [];
    const painter = createSeedlingCompositePainter({
        loadArt: async () => ({ art: null, images: new Map() }),
        loadMapDocument: async () => MAP,
        newCanvas: (w, h) => recorder(w, h),
        schedule: (fn) => macro.push(fn),
        frame: () => {},
    });
    const settle = async () => {
        for (let i = 0; i < 50 && macro.length; i++) { macro.shift()(); await new Promise((r) => setTimeout(r, 0)); }
    };
    return { painter, settle };
}
const regionOf = (rules, pick) => {
    const [region_id, sc] = seedlingSidecars(rules).find(pick ?? (() => true));
    return { region_id, playable_payload: sc.playable_payload, exits: sc.playable_payload.exits };
};
/** The cells the pins draw: an atlas level (wide), a sub-region cell, a generated room, in a square and a wide cell. */
const CASES = [
    ['playthrough level 0', PLAYTHROUGH, ([, sc]) => sc.playable_payload.level === 0],
    ['playthrough level 12', PLAYTHROUGH, ([, sc]) => sc.playable_payload.level === 12],
    ['generated room 1', GENERATED, ([, sc]) => sc.playable_payload.level === 1],
];
const SIZES = [{ width: 10, height: 10 }, { width: 40, height: 15 }];

/**
 * ⛓ drawRegion BYTE-IDENTICAL — the digest of every op `drawRegion` issues for CASES × SIZES, once each bake is ready,
 * measured at the slice's base (722dbe6322, before `letterboxOf` was factored out) and pinned here.
 */
const DRAW_REGION_BASE_DIGEST = '58a926b6645ba9a2';

describe('3. THE TRANSFORM — a route tile lands on the art\'s tile', () => {
    it('letterboxOf is drawRegion\'s old arithmetic (scaled to fit, rounded, centred, floored)', () => {
        expect(letterboxOf(320, 160, 160, 160)).toEqual({ x: 0, y: 40, w: 160, h: 80 });
        expect(letterboxOf(100, 300, 160, 160)).toEqual({ x: 53, y: 0, w: 53, h: 160 });
    });

    it('drawRegion\'s ops are byte-identical to the base\'s (digest pinned)', async () => {
        const s = seams();
        const all = [];
        const draw = () => {
            const out = [];
            for (const [, rules, pick] of CASES) {
                for (const size of SIZES) {
                    const r = recorder();
                    s.painter.drawRegion(r.ctx, regionOf(rules, pick), { offX: 3, offY: 5, regionSize: size, tilePx: TILE_PX, colors: COLORS,
                        source: { rules, playerId: '1' }, requestRedraw: () => {} });
                    out.push(r.ops);
                }
            }
            return out;
        };
        draw();
        await s.settle();
        all.push(...draw());
        expect(all.flat().some((o) => o.op === 'drawImage')).toBe(true);
        expect(digest(all)).toBe(DRAW_REGION_BASE_DIGEST);
    });

    it('route tile → the art tile: levelFrameOf places the level where drawRegion drew the bake', async () => {
        const s = seams();
        for (const [name, rules, pick] of CASES) {
            for (const size of SIZES) {
                const region = regionOf(rules, pick);
                const geom = { offX: 3, offY: 5, regionSize: size, tilePx: TILE_PX, colors: COLORS, source: { rules, playerId: '1' } };
                expect(s.painter.levelFrameOf(region, geom), `${name} before the bake`).toBe(null);
                s.painter.drawRegion(recorder().ctx, region, geom);
                await s.settle();
                const r = recorder();
                s.painter.drawRegion(r.ctx, region, geom);
                const img = r.ops.find((o) => o.op === 'drawImage');
                const f = s.painter.levelFrameOf(region, geom);
                expect(f.level).toBe(region.playable_payload.level);
                // the level's box IS the image's box
                expect([f.x, f.y, f.tileW * f.cols, f.tileH * f.rows]).toEqual(img.a);
                // tile (0,0)'s centre and the last tile's centre sit half a tile inside the image's corners
                expect(routeTileCentre(f, [0, 0])).toEqual({ x: img.a[0] + f.tileW / 2, y: img.a[1] + f.tileH / 2 });
                expect(routeTileCentre(f, [f.cols - 1, f.rows - 1]).x).toBeCloseTo(img.a[0] + img.a[2] - f.tileW / 2, 9);
            }
        }
    });

    it('drawRoute: nothing before the bake or without a route; the final solid, the live dashed with the final faint under it', async () => {
        const s = seams();
        const region = regionOf(PLAYTHROUGH, ([, sc]) => sc.playable_payload.level === 12);
        const st = createSolveRouteStore();
        const geom = { offX: 0, offY: 0, regionSize: { width: 40, height: 15 }, tilePx: TILE_PX, colors: COLORS,
            source: { rules: PLAYTHROUGH, playerId: '1' }, routes: st };
        st.apply(note(1, snap(9, { best: { ok: true, route: L12_ROUTE } }), true));
        expect(s.painter.drawRoute(recorder().ctx, region, geom)).toBe(null); // the bake is not ready: the art is generic
        s.painter.drawRegion(recorder().ctx, region, geom);
        await s.settle();
        let r = recorder();
        expect(s.painter.drawRoute(r.ctx, region, { ...geom, routes: createSolveRouteStore() })).toBe(null);
        expect(r.ops).toEqual([]);
        r = recorder();
        expect(s.painter.drawRoute(r.ctx, region, geom)).toBe('final');
        const strokes = (ops) => ops.filter((o) => o.op === 'setLineDash' || o.op === 'stroke' || o.op === 'fill');
        expect(strokes(r.ops).slice(0, 3).map((o) => o.d ?? o.style)).toEqual([[], ROUTE_STYLE.route, []]);
        expect(r.ops.filter((o) => o.op === 'fill')).toHaveLength(2); // a ◆ per press
        const f = s.painter.levelFrameOf(region, geom);
        const first = r.ops.find((o) => o.op === 'moveTo');
        expect(first.a).toEqual([routeTileCentre(f, [1, 5]).x, routeTileCentre(f, [1, 5]).y]);
        // the next solve of the same room runs: dashed white over the faint final
        st.apply(note(2, snap(1, { best: { ok: true, route: L12_WALK } })));
        r = recorder();
        expect(s.painter.drawRoute(r.ctx, region, geom)).toBe('live');
        const s2 = strokes(r.ops);
        expect(s2[1].style).toBe(ROUTE_STYLE.under);
        expect(s2[3].d.length).toBe(2); // dashed
        expect(s2[4].style).toBe(ROUTE_STYLE.route);
        // another level's route is never drawn here
        const other = createSolveRouteStore();
        other.apply(note(1, snap(1, { level: 13, best: { ok: true, route: { ...L12_ROUTE, level: 13 } } }), true));
        expect(s.painter.drawRoute(recorder().ctx, region, { ...geom, routes: other })).toBe(null);
    });

    it('drawCellRoute: the painter is called in drawCellArt\'s transform (screen = world→screen, scaled by tilePx·zoom/16)', () => {
        const calls = [];
        const registry = { get: (id) => (id === 'flash_seedling' ? { compositeMap: { drawRoute: (ctx, region, geom) => { calls.push(geom); return 'final'; } } } : null) };
        const r = recorder();
        const frame = { key: 'k', x: 100, y: 50, w: 40, h: 30, tilePx: 4, ext: { w: 10, h: 7 }, cell: { x: 100, y: 50, w: 40, h: 30 } };
        const camera = { x: 100, y: 50, zoom: 2 };
        const vp = { w: 200, h: 100 };
        expect(drawCellRoute(r.ctx, { frame, cell: { region: { substrate: 'flash_seedling' } }, camera, vp, dpr: 1.5, registry })).toBe('final');
        const k = (frame.tilePx * camera.zoom) / BAKE_TILE_PX;
        // worldToScreen(camera, vp, 100, 50) = ((100-100)·2 + 100, (50-50)·2 + 50)
        expect(r.ops.find((o) => o.op === 'setTransform').a).toEqual([1.5 * k, 0, 0, 1.5 * k, 1.5 * 100, 1.5 * 50]);
        expect(calls[0]).toMatchObject({ offX: 0, offY: 0, regionSize: { width: 10, height: 7 }, tilePx: BAKE_TILE_PX, screenPx: k });
        // a painter without drawRoute (any other substrate) draws nothing
        const none = recorder();
        expect(drawCellRoute(none.ctx, { frame, cell: { region: { substrate: 'maze' } }, camera, vp, dpr: 1, registry })).toBe(null);
        expect(none.ops).toEqual([]);
    });

    it('drawRouteOnLevel keeps one screen px at the smallest cell (a 2 px tile)', () => {
        const r = recorder();
        drawRouteOnLevel(r.ctx, { x: 0, y: 0, tileW: 2, tileH: 2, cols: 10, rows: 10 }, { final: { cells: [[0, 0], [5, 0]], dashes: [] } }, 0.5);
        expect(r.ops.find((o) => o.op === 'stroke').w).toBe(3); // 1.5 screen px at 0.5 screen px per frame px
    });
});

/* ── 4. the watcher view, byte-identical ── */

function recordingDocument() {
    const node = (tag) => {
        let own = '';
        const n = { tagName: tag, style: { cssText: '' }, dataset: {}, children: [], className: '', parentNode: null, listeners: {},
            get textContent() { return own + n.children.map((c) => c.data ?? c.textContent).join(''); },
            set textContent(v) { for (const c of n.children) c.parentNode = null; n.children = []; own = String(v); },
            append(...cs) { for (const c of cs) { if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1); c.parentNode = n; n.children.push(c); } },
            addEventListener(type, fn) { (n.listeners[type] ??= []).push(fn); } };
        if (tag === 'canvas') {
            const ops = [];
            const ctx = { ops, fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, font: '', textAlign: '', textBaseline: '' };
            for (const f of ['fillRect', 'clearRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fillText', 'fill',
                'closePath', 'setLineDash']) {
                ctx[f] = (...a) => ops.push([f, ...a, f.startsWith('fill') ? ctx.fillStyle : ctx.strokeStyle, ctx.lineWidth]);
            }
            n.width = 0;
            n.height = 0;
            n.getContext = () => ctx;
        }
        return n;
    };
    return { createElement: node, createTextNode: (data) => ({ data, parentNode: null }) };
}

/** ⛓ The watcher view's overlay + legend ops on the routed L12 stream, measured at the slice's base and pinned. */
const WATCHER_BASE_DIGEST = '94fac6b7bc3db55b';

describe('4. THE WATCHER VIEW is byte-identical', () => {
    it('its ops on the routed L12 stream digest to the base\'s', () => {
        const prev = globalThis.document;
        globalThis.document = recordingDocument();
        try {
            const frames = [];
            const details = document.createElement('div');
            const view = new SolveWatchView({ details, now: () => 0, frame: (fn) => frames.push(fn) });
            view.setVisible(true);
            const tiles = { level: 12, tile: 16, cols: 40, rows: 60, cells: [[1, 5, 3, 0], [2, 5, 1, 9]] };
            const stream = [
                note(1, snap(1, { tiles })),
                note(1, snap(2, { tiles, best: { ok: true, ticks: 561, pass: 'dashless', route: L12_WALK } })),
                note(1, snap(3, { tiles, outcome: 'solved', best: { ok: true, ticks: 328, pass: 'full', route: L12_ROUTE, passRoutes: { dashless: L12_WALK } } }), true),
            ].map((n) => ({ ...n, seq: n.snapshot.seq, request: null }));
            const out = [];
            for (const st of stream) {
                view.update(st);
                while (frames.length) frames.shift()();
                out.push(view.overlay.getContext().ops.slice(), view.legend.textContent);
            }
            expect(out.flat().some((o) => Array.isArray(o) && o[0] === 'lineTo')).toBe(true);
            expect(digest(out)).toBe(WATCHER_BASE_DIGEST);
        } finally { globalThis.document = prev; }
    });
});
