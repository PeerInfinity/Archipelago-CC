/**
 * flashPanel/seedlingSolveRoutes — **THE SOLVER'S ROUTES, PER ROOM** (slice `region-tiles-solver-path`; ⚖ the user
 * 2026-11-30T02:26:21.441Z: "update the region graph and region map to show the solver path on the tiles in the nodes,
 * in the same way that it shows the solver path in the Seedling panel … the path for all of the regions whose path is
 * already computed, and if possible … a live view of the path currently being processed by the solver").
 *
 * A READ-ONLY TAP on the solver's existing progress stream — the same notes the Seedling panel's Solver section reads
 * (`seedlingSolveProgress.createSolveProgressFeed` → `applyProgress`, and `seedlingSolveWatch.mapRoutesOf` /
 * `goalTileOf` for the route it draws). Nothing here changes what the solver, the walker, the worker or the panel's own
 * view do: it only LISTENS (`jsRuntimeSolveService.subscribeProgress`, which never changes a request or a plan).
 *
 *   - `createSolveRouteStore()` — pure: per level (room), the last FINAL route; plus the solve in flight (`live`).
 *   - `createSolveRouteTap(...)` — the store fed on demand: the first `want(owner)` opens ONE progress feed, the last
 *     release closes it (every service unsubscribed). No want = no listener on any solve service.
 *   - the page's instance (`solveRoutes`), wired by `flashPanel/index.js` (`configureSolveRoutes`), read by the
 *     Seedling painter's `drawRoute` (`seedlingCompositeMap.js`), wanted by the Region Map / Region Graph panels while
 *     they exist with their "Show solver routes on tiles" toggle on.
 *
 * ⛓ THE RATE: the tap asks the SLOWEST progress rate there is (`SOLVE_PROGRESS_INTERVALS_MS`' largest). A service
 * asks its worker for the FASTEST rate any listener asked (`askedInterval`), so this tap never makes the stream faster
 * than the Seedling panel alone asks for (the panel keeps its own subscription in `listen` mode whenever it is
 * mounted); with the panel gone, it is the lightest stream there is.
 *
 * ⛓ WHAT A ROOM SHOWS: a route exists only while someone listens (the worker's tap builds it, `solveProgressTap.js`
 * `planRoute`), and a listener made mid-solve hears only the NEXT solve. A room solved before any listener existed
 * shows nothing; the walker keeps no route per room, and this slice adds no retention to it.
 *
 * ⛓ CLEARED on a new world (rules loaded) and on a runtime swap (a service the tap listened to is gone).
 *
 * ⛓ SOLVE AHEAD (slice `seedling-solve-ahead`) — a note from an ahead chain's service (`ahead: true`, the feed's tag
 * for a service marked `isAhead`) is an AHEAD route: a room the bot has not reached yet, solved from a predicted
 * arrival. Its final route is kept per level APART (`aheadFor(level)`, `aheadLevels()`), and the change it publishes
 * says so (`{level, final, ahead: true}`). `finalFor` / `liveFor` / `levels` / `live` never see an ahead note (an
 * ADDITIVE field: their behaviour is byte-unchanged). A live final route for a level supersedes its ahead route.
 *
 * ⛔ DATA-SAFE: nothing here touches a DOM or a timer at load (the Seedling libraries import the painter, which imports
 * this, in node's generated matrix).
 */
import { applyProgress, createSolveProgressFeed, emptyProgress } from './seedlingSolveProgress.js';
import { goalTileOf, mapRoutesOf } from './seedlingSolveWatch.js';
import { SOLVE_PROGRESS_INTERVALS_MS } from '../seedlingDemo/solveProgressTap.js';

/** The event a store change publishes: `{level, final}`. Consumers read the store (`solveRoutes.store`). */
export const ROUTES_UPDATED_EVENT = 'seedlingSolve:routesUpdated';

/** The rate this tap asks for: the slowest there is (never faster than the panel's own; see the header). */
export const SOLVE_ROUTES_INTERVAL_MS = Math.max(...SOLVE_PROGRESS_INTERVALS_MS);

/** The route a note's snapshot draws on its own level, or null: `{level, cells, dashes, thinned, others, goal}`. */
export function routeOfSnapshot(snapshot) {
    const level = snapshot?.best?.route?.level;
    if (!Number.isInteger(level)) return null;
    const { route, others } = mapRoutesOf(snapshot, level);
    if (!route || route.cells.length < 1) return null;
    // the goal ✕ is drawn only on the route's own level: the tile map's level (`tiles.level`), when the snapshot says
    const tilesLevel = snapshot?.tiles?.level;
    const goal = tilesLevel === undefined || tilesLevel === null || tilesLevel === level ? goalTileOf(snapshot) : null;
    return { ...route, others, goal };
}

/**
 * The store. `apply(note)` takes a feed note (`{service, solveId, snapshot, final}`) and returns the change
 * `{level, final}`, or null when nothing a tile draws changed.
 *  - a FINAL note with a route: that level's final route (a newer final replaces it); the live state ends;
 *  - a final note with no route (a refusal, a cut solve): no final is kept or lost; the live state ends;
 *  - a running note with a route: the live state `{level, …route, solveId}`.
 * Notes are ordered (stale / out-of-order dropped, the panel's own `applyProgress`) per SERVICE (`note.service`, the
 * feed's tag): the JS page's and a wasm engine's solves never drop each other's notes.
 */
export function createSolveRouteStore() {
    /** service tag -> its `applyProgress` state: each service's notes are ordered against its OWN only (js-28's item 1) */
    let progress = new Map();
    /** level -> final route */
    let finals = new Map();
    let live = null;
    /** ⛓ SOLVE AHEAD — level -> the ahead chain's final route there */
    let aheadFinals = new Map();
    let version = 0;
    const bump = (level, final) => { version += 1; return { level, final }; };

    return {
        get version() { return version; },
        get live() { return live; },
        /** The level's last final route, or null. */
        finalFor(level) { return finals.get(level) ?? null; },
        /** The live route when it is on `level`, else null. */
        liveFor(level) { return live && live.level === level ? live : null; },
        /** The levels with a final route, ascending. */
        levels() { return [...finals.keys()].sort((a, b) => a - b); },
        /** ⛓ SOLVE AHEAD — the ahead chain's final route on `level` (a room the bot has not reached), or null. */
        aheadFor(level) { return aheadFinals.get(level) ?? null; },
        /** ⛓ SOLVE AHEAD — the levels with an ahead route, ascending. */
        aheadLevels() { return [...aheadFinals.keys()].sort((a, b) => a - b); },
        apply(note, now = 0) {
            const key = note?.service ?? null;
            const prev = progress.get(key) ?? emptyProgress();
            const next = applyProgress(prev, note, now);
            if (next === prev) return null; // dropped (stale / out of order within its service) or not a note
            progress.set(key, next);
            const route = routeOfSnapshot(next.snapshot);
            if (note?.ahead === true) {
                // ⛓ SOLVE AHEAD — kept apart; only a FINAL route is kept (a running ahead solve draws nothing yet)
                if (!next.final || !route) return null;
                aheadFinals.set(route.level, { ...route, solveId: next.solveId, ahead: true });
                version += 1;
                return { level: route.level, final: true, ahead: true };
            }
            if (next.final) {
                const was = live;
                live = null;
                if (route) {
                    finals.set(route.level, { ...route, solveId: next.solveId });
                    aheadFinals.delete(route.level);
                    return bump(route.level, true);
                }
                return was ? bump(was.level, true) : null;
            }
            if (!route) {
                if (!live) return null;
                const was = live;
                live = null;
                return bump(was.level, false);
            }
            live = { ...route, solveId: next.solveId };
            return bump(route.level, false);
        },
        /** Forget everything (a new world, a runtime swap). True when there was something to forget. */
        clear() {
            const had = finals.size > 0 || live !== null || aheadFinals.size > 0;
            progress = new Map();
            finals = new Map();
            aheadFinals = new Map();
            live = null;
            if (had) version += 1;
            return had;
        },
    };
}

/**
 * The store, fed on demand.
 * @param {object} o
 * @param {() => object[]} o.getServices  the solve services the page can reach now (the panel's own list)
 * @param {(event: string, data: object) => void} [o.publish]  the event bus's publish
 * @param {Function} [o.feedFactory]  `createSolveProgressFeed` (a test passes a fake)
 * @param {object} [o.timers]  the feed's timers
 * @param {() => number} [o.now]
 */
export function createSolveRouteTap({ getServices = () => [], publish = () => {}, feedFactory = createSolveProgressFeed,
    timers, now = () => Date.now() } = {}) {
    const store = createSolveRouteStore();
    const owners = new Set();
    let feed = null;
    /** the services the open feed has been handed (a runtime swap = one of them gone) */
    let seen = new Set();

    const emit = (change) => { if (change) { try { publish(ROUTES_UPDATED_EVENT, change); } catch { /* a bad subscriber */ } } };
    const clear = () => { if (store.clear()) emit({ level: null, final: true }); };

    /** The services, watched for a swap: a service seen before and gone now clears the store. */
    function services() {
        let list = [];
        try { list = (getServices() ?? []).filter(Boolean); } catch { list = []; }
        const now = new Set(list);
        let gone = false;
        for (const s of seen) if (!now.has(s)) gone = true;
        seen = now;
        if (gone) clear();
        return list;
    }

    function open() {
        if (feed) return;
        seen = new Set();
        const opts = {
            getServices: services,
            onNote: (note) => emit(store.apply(note, now())),
            intervalMs: SOLVE_ROUTES_INTERVAL_MS,
        };
        if (timers) opts.timers = timers;
        feed = feedFactory(opts);
        feed.open();
    }
    function close() {
        if (!feed) return;
        feed.close();
        feed = null;
        seen = new Set();
    }

    return {
        store,
        /**
         * Ask for the routes (a panel that exists with its toggle on). Returns the release (idempotent). Every call is
         * its own want (one owner asking twice holds two; each release drops one).
         */
        want(owner = null) {
            const token = { owner };
            owners.add(token);
            if (owners.size === 1) open();
            let released = false;
            return () => {
                if (released) return;
                released = true;
                owners.delete(token);
                if (owners.size === 0) close();
            };
        },
        get wants() { return owners.size; },
        /** Who wants it now (their `owner` labels; diagnostics and rows). */
        get owners() { return [...owners].map((t) => t.owner); },
        get isOpen() { return feed !== null; },
        /** How many solve services the tap listens to now (0 with no want). */
        get subscribed() { return feed?.subscribed ?? 0; },
        /** Re-resolve the services now (a runtime that just came up). */
        refresh() { feed?.refresh?.(); },
        clear,
    };
}

/* ── THE PAGE'S INSTANCE ─────────────────────────────────────────────── */

const wiring = { getServices: () => [], publish: () => {} };

/** The page's tap. Its seams read `wiring`, so `configureSolveRoutes` can arrive after a panel already wanted it. */
export const solveRoutes = createSolveRouteTap({
    getServices: () => wiring.getServices(),
    publish: (event, data) => wiring.publish(event, data),
});

/**
 * Wire the page's tap (`flashPanel/index.js`): where the solve services are, and the bus its event goes out on.
 * A tap already open re-resolves at once.
 */
export function configureSolveRoutes({ getServices, publish } = {}) {
    if (typeof getServices === 'function') wiring.getServices = getServices;
    if (typeof publish === 'function') wiring.publish = publish;
    solveRoutes.refresh();
}
