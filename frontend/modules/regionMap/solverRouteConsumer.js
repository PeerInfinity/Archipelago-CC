/**
 * regionMap/solverRouteConsumer — **A MAP PANEL'S SIDE OF THE SOLVER ROUTES** (slice `region-tiles-solver-path`; ⚖ the
 * user 2026-11-30T02:26:21.441Z). Shared by the Region Map (`regionMapUI.js`) and the Region Graph's map look
 * (`regionGraph/mapLookLayer.js`), so both panels ask for, hear and draw the routes the same way.
 *
 * The routes come from the substrates: every `compositeMap.solverRoutes` the registry declares (`{want(owner), event}`;
 * Seedling: `flashPanel/seedlingCompositeMap.js` `SEEDLING_SOLVER_ROUTES`). This module imports no substrate.
 *
 *   - ENABLED (the panel exists and its "Show solver routes on tiles" toggle is on): it holds one `want` per source (the
 *     source's store is fed only while some panel wants it) and listens to each source's event.
 *   - DISABLED: no want, no listener; the panel draws no route (`enabled` false: zero cost on the tile).
 *   - An event on a SHOWN panel asks the panel for one paint (the panel's own rAF coalescing: ≤ 1 per frame). On a
 *     HIDDEN panel it is only remembered; `onShow()` asks for that one paint then. The store keeps being fed while
 *     hidden, so the routes solved meanwhile are there on show.
 */
import { solverRouteSources } from './regionMapCellDraw.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

/** The toggle's label, the same words in both panels. */
export const SHOW_SOLVER_ROUTES_LABEL = 'Show solver routes on tiles';
/** The toggle's schema entry (each panel declares it under its own key); its `default` is the ONLY default. */
export const SHOW_SOLVER_ROUTES_SCHEMA = Object.freeze({
    type: 'boolean', default: true,
    label: SHOW_SOLVER_ROUTES_LABEL,
    description: "Draw the Seedling solver's route on each room's tile, as the Seedling panel's Solver section draws it: "
        + 'a solid white line for a room whose route is final, white dashes for the room being solved now, a gold ◆ at '
        + 'each sword-dash, ✕ at the goal. Only the rooms solved while a map panel is open have a route.',
});

/** A stored value as the schema says it (anything but a boolean reads as the default). */
export function normaliseShowSolverRoutes(v) {
    return typeof v === 'boolean' ? v : SHOW_SOLVER_ROUTES_SCHEMA.default;
}

export class SolverRouteConsumer {
    /**
     * @param {object} o
     * @param {string} o.owner                     who wants (a label: diagnostics)
     * @param {object} o.eventBus                  `{subscribe(event, fn, owner) → unsubscribe?, unsubscribe?}`
     * @param {() => boolean} o.isShown            is the panel shown now?
     * @param {() => void} o.requestPaint          the panel's coalesced paint request
     * @param {object} [o.registry]
     */
    constructor({ owner, eventBus, isShown, requestPaint, registry = substrateRegistry }) {
        this.owner = owner;
        this.eventBus = eventBus;
        this.isShown = isShown;
        this.requestPaint = requestPaint;
        this.registry = registry;
        this.enabled = false;
        this._releases = [];
        this._unsubs = [];
        this._pendingWhileHidden = false;
        this.stats = { events: 0, paintsAsked: 0, deferred: 0, wants: 0 };
        this._onEvent = () => this._changed();
    }

    /** Turn the routes on (want + listen + paint) or off (release + stop + paint the tiles clean). */
    setEnabled(on) {
        const want = on === true;
        if (want === this.enabled) return;
        this.enabled = want;
        if (want) {
            for (const src of solverRouteSources(this.registry)) {
                try { this._releases.push(src.want(this.owner)); this.stats.wants += 1; } catch (e) { console.warn(`${this.owner}: a route source refused`, e); }
                if (typeof src.event === 'string' && this.eventBus?.subscribe) {
                    const u = this.eventBus.subscribe(src.event, this._onEvent, this.owner);
                    const event = src.event;
                    this._unsubs.push(typeof u === 'function' ? u : () => this.eventBus.unsubscribe?.(event, this._onEvent, this.owner));
                }
            }
        } else {
            this._stop();
        }
        this._changed();
    }

    _stop() {
        for (const r of this._releases.splice(0)) { try { r?.(); } catch { /* gone */ } }
        for (const u of this._unsubs.splice(0)) { try { u(); } catch { /* gone */ } }
        this._pendingWhileHidden = false;
    }

    _changed() {
        this.stats.events += 1;
        let shown = false;
        try { shown = this.isShown() === true; } catch { shown = false; }
        if (!shown) {
            this._pendingWhileHidden = true;
            this.stats.deferred += 1;
            return;
        }
        this.stats.paintsAsked += 1;
        this.requestPaint();
    }

    /** The panel was shown: one paint for what changed while it was hidden. */
    onShow() {
        if (!this._pendingWhileHidden) return false;
        this._pendingWhileHidden = false;
        this.stats.paintsAsked += 1;
        this.requestPaint();
        return true;
    }

    dispose() {
        this.enabled = false;
        this._stop();
    }
}
