/**
 * Host-side PlaybackController proxy for the wrapper. Implements the
 * substrate-neutral PlaybackController contract by publishing the
 * method invocation as an eventBus event; the in-iframe
 * playbackBridge.js subscribes and executes the call.
 *
 * Why this instead of routing through panel methods (as mazeRoom and
 * the existing textAdventureSubstrate do): the panel UI lives inside
 * the iframe, so there's no host-side panel object to call into. The
 * eventBus is already plumbed through iframeAdapter, so we reuse it
 * rather than adding new MessageTypes to the iframe protocol.
 *
 * Methods are fire-and-forget. The bot's `_dispatch` doesn't await,
 * and `eventBus.publish` is synchronous on the host side anyway —
 * what's async is the postMessage delivery to the iframe, which the
 * bot doesn't need to wait for.
 *
 * See docs/json/developer/procgen/playback-and-debugging.md for the
 * broader design.
 */

const CONTROL_EVENT = 'textAdventureSubstrateWrapper:control';

export class PlaybackProxy {
    /**
     * @param {object} deps
     * @param {object} deps.eventBus
     * @param {string} [deps.controlEvent] — which eventBus event carries
     *   the commands. Defaults to this wrapper's own channel; other
     *   iframe substrates reuse the proxy with their own event (e.g.
     *   bounceDemo's 'bounce:playbackControl', received by the shared
     *   flash bridge's playback receiver).
     */
    constructor({ eventBus, controlEvent = CONTROL_EVENT, resendWalkOnAppReady = true, frameListens = adapterFrameListens }) {
        if (!eventBus || typeof eventBus.publish !== 'function') {
            throw new Error('PlaybackProxy: eventBus.publish is required');
        }
        this._eventBus = eventBus;
        this._controlEvent = controlEvent;
        // ⛓ THE WALK IN PROGRESS, sent again when its frame (re)loads (⚖ the maintainer 2026-11-30: "when a game's frame
        // connects or reconnects, the bot's pending walk is sent again, so it is never lost").
        // A walkTo is fire-and-forget: published while the game's frame is not connected yet (a bundled boot starts
        // the bot ~2 s after load, before the frames have) or while that frame reloads, it reaches nobody
        // (iframeHandshake.js: such a publish is not queued) and the walk never runs. So the proxy keeps the walk in
        // progress, with the pacing it was sent under (the latest instant(on), and play(rate) while playing), and when
        // a frame that listens on THIS proxy's control event announces appReady it sends that frame the pacing and
        // then the walk. An instant(on) that was sent after the walk goes out after it once more: where instant is no mode but
        // one act on the walk asked for (the text adventure), the first one finds nothing to act on.
        // - NO DOUBLE SEND: appReady comes once per page load, after that page's subscriptions (every bridge
        //   subscribes before notifyAppReady), and a freshly loaded page holds no walk, so a frame that got the walk
        //   only gets it again after a reload lost it. Other frames' appReady are not this proxy's.
        // - THE WALK ENDS (nothing is sent again) on: stop, reset, a newer walkTo (it replaces), its own completion
        //   (an exit walk: a real region move, i.e. one with an old region, which the re-publish of the current
        //   region has not; a location walk: the snapshot holds the location checked), or a playback:walkFailed for
        //   its target. A target with no completion the host can see (a tile) is not held: it stays lost, as before.
        // - ONE LIVE PROXY PER CONTROL EVENT: a module re-initialised in the page (disabled, then enabled) builds a
        //   new proxy; the new one disposes the previous one on the same event, so a stale walk cannot go out.
        this._walk = null;
        this._walkMethod = 'walkTo'; // how it was sent: the text adventure's `perform` is held and sent again as one
        this._instant = undefined;   // the latest instant(on) argument, or undefined when none was sent
        this._instantOnWalk = false; // whether instant(on) was the last clock command since the walk was sent
        this._playRate = undefined;  // the play rate while playing (play → setRate updates it; stop/reset end it)
        this._frameListens = frameListens;
        this._unsubscribers = [];
        if (resendWalkOnAppReady && typeof eventBus.subscribe === 'function') {
            const on = (event, cb) => {
                const off = eventBus.subscribe(event, cb, PROXY_SUBSCRIBER);
                this._unsubscribers.push(typeof off === 'function'
                    ? off : () => eventBus.unsubscribe?.(event, cb, PROXY_SUBSCRIBER));
            };
            on('iframe:appReady', (data) => this._onFrameAppReady(data));
            // A real move ends either kind: an exit walk crossed its exit; a location walk is inside one region.
            on('gameState:regionChanged', (data) => {
                if (data?.oldRegion && data.newRegion !== data.oldRegion) this._walk = null;
            });
            on('stateManager:snapshotUpdated', (data) => {
                const target = this._walk?.[0];
                if (target?.kind !== 'location') return;
                const checked = data?.snapshot?.checkedLocations;
                if (Array.isArray(checked) && checked.includes(target.name)) this._walk = null;
            });
            on('playback:walkFailed', (data) => {
                const target = this._walk?.[0];
                if (target && data?.target?.kind === target.kind && data.target.name === target.name) this._walk = null;
            });
            LIVE_PROXIES.get(controlEvent)?.dispose();
            LIVE_PROXIES.set(controlEvent, this);
        }
    }

    /** Stop listening: this proxy sends nothing again. Called on the previous proxy when a new one takes its event. */
    dispose() {
        for (const off of this._unsubscribers.splice(0)) {
            try { off(); } catch { /* a bus that is gone keeps nothing */ }
        }
        this._walk = null;
        if (LIVE_PROXIES.get(this._controlEvent) === this) LIVE_PROXIES.delete(this._controlEvent);
    }

    play(rateHz)    { this._send('play', [rateHz]); }
    stop()          { this._send('stop', []); }
    step()          { this._send('step', []); }
    // `on` is forwarded so a substrate whose instant is a persistent MODE
    // (jta's setInstantMode) can be turned back off — a per-block pacing
    // choice must not leak into the next block. Substrates whose instant is
    // a one-shot action (the text adventure drains its pending target)
    // ignore the argument, and the no-arg call keeps its old meaning.
    instant(on = true)  { this._send('instant', [on]); }
    reset()         { this._send('reset', []); }
    setRate(rateHz) { this._send('setRate', [rateHz]); }
    /** The registry's `standStill`, for a page behind the shared flash bridge. */
    standStill(on)  { this._send('standStill', [on]); }
    /** The game is a page in its panel: with the panel closed, nothing plays (Loops asks). */
    needsPanel()    { return true; }
    // options (optional): passed to the game page's botWalkTo untouched (the flash bridge's walkTo second argument);
    // without it the message is the one-argument walkTo it always was.
    walkTo(target, options) { this._send('walkTo', options === undefined ? [target] : [target, options]); }

    // M3b: no replayActions. The text adventure is a coarse-only
    // substrate — loops runs a Playback block's own interior through the
    // generic executor host-side, so nothing crosses the iframe for
    // replay. The absence of replayActions here is also what routes
    // loopState's fine-grained replay path away from this substrate.

    _send(method, args) {
        if (method !== 'setRate' && method !== 'standStill') this._instantOnWalk = method === 'instant' && args[0] !== false;
        if (method === 'walkTo' || method === 'perform') {
            this._walkMethod = method;
            const kind = Array.isArray(args) ? args[0]?.kind : undefined;
            this._walk = kind === 'exit' || kind === 'location' ? [...args] : null;
        } else if (method === 'stop' || method === 'reset') {
            this._walk = null;
            this._playRate = undefined;
        } else if (method === 'instant') {
            this._instant = args[0];
        } else if (method === 'play') {
            this._playRate = args[0];
        } else if (method === 'setRate' && this._playRate !== undefined) {
            this._playRate = args[0];
        }
        this._eventBus.publish(this._controlEvent, { method, args });
    }

    /**
     * A frame announced appReady: send it the pacing and the walk in progress, if it listens on this proxy's control
     * event. DEFERRED by a microtask, so it goes out after every other handler of the same appReady: procgenPlayer
     * re-publishes the frame's region on it, and a bridge drops a walk that arrives before its region (measured on
     * the bundled boot: "[jta-bridge] walkTo ignored — no active jta region", then "loaded region region_1_0", when the
     * walk went first because this proxy subscribed before procgenPlayer). The deferral makes the order independent
     * of who subscribed first. It rests on two things, both pinned in playbackProxy.test.js:
     *  - the eventBus dispatches ALL handlers of one publish synchronously, inside that publish (app/core/eventBus.js
     *    `publish`: a forEach over the subscribers), so a microtask queued by one handler runs after the others;
     *  - procgenPlayer's region re-publish is synchronous within its handler (procgenPlayer/index.js
     *    `publishLoadRegion` → `eventBus.publish`), so the region is on the wire before this microtask runs. The
     *    adapter posts both in publish order, and the bridge's _handleLoadRegion sets its region synchronously.
     */
    _onFrameAppReady(data) {
        if (!this._walk || !data?.iframeId) return;
        let listens = false;
        try { listens = this._frameListens(data.iframeId, this._controlEvent) === true; } catch { listens = false; }
        if (!listens) return;
        queueMicrotask(() => {
            if (!this._walk) return;   // ended (or disposed) in the meantime
            console.log(`[playbackProxy] ${data.iframeId} is up: sending the walk in progress again on ${this._controlEvent} (${JSON.stringify(this._walk[0])})`);
            if (this._instant !== undefined) this._eventBus.publish(this._controlEvent, { method: 'instant', args: [this._instant] });
            if (this._playRate !== undefined) this._eventBus.publish(this._controlEvent, { method: 'play', args: [this._playRate] });
            this._eventBus.publish(this._controlEvent, { method: this._walkMethod, args: [...this._walk] });
            if (this._instantOnWalk) this._eventBus.publish(this._controlEvent, { method: 'instant', args: [true] });
        });
    }
}

const PROXY_SUBSCRIBER = 'playbackProxy';
// controlEvent → the proxy that re-sends on it (the latest constructed).
const LIVE_PROXIES = new Map();

/**
 * Does the frame `iframeId` listen on `eventName`, by the iframe adapter's own record (the same subscriptions its
 * forwarder reads)? False when there is no adapter.
 */
function adapterFrameListens(iframeId, eventName) {
    const frames = globalThis.iframeAdapterCore?.getConnectedIframes?.() ?? [];
    return frames.some((f) => f.iframeId === iframeId && f.connected
        && Array.isArray(f.eventBusSubscriptions) && f.eventBusSubscriptions.includes(eventName));
}

/**
 * The text adventure's own proxy: the shared methods plus `perform(target)`,
 * which the iframe bridge acts on at once (`walkTo` only queues the target
 * for the bridge's clock). The loops Bot block prefers `perform` where a
 * controller has it — it drives one action at a time and calls no
 * play/step — and only a `perform` controller takes an explore. The other
 * iframe substrates reuse the base class, whose receivers do not know the
 * method, so it lives here and not there.
 */
export class TextAdventurePlaybackProxy extends PlaybackProxy {
    perform(target) { this._send('perform', [target]); }
}

export const PLAYBACK_CONTROL_EVENT = CONTROL_EVENT;
