/**
 * Iframe-side playback bridge — receives PlaybackController commands
 * from the host (published as eventBus events) and drives the same
 * sphere-log walk that the in-process TextAdventurePlaybackController
 * drives, except the resulting AP actions are dispatched via
 * client.publishEventDispatcher instead of via panel click handlers
 * (which don't exist on this side — there's no host-side panel UI to
 * click into; the engine renders inside the iframe).
 *
 * Protocol: host publishes one of:
 *   eventBus 'textAdventureSubstrateWrapper:control'
 *   payload  { method: 'play' | 'stop' | 'step' | 'instant' | 'reset'
 *                     | 'setRate' | 'walkTo' | 'perform',
 *              args:   array of method arguments }
 *
 * The bridge owns its own clock (setInterval). Same semantics as the
 * in-process controller: replace-on-walkTo (last write wins); step()
 * drains the queued target. `perform(target)` acts at once instead — the
 * loops Bot block's call, which has no clock to wait for (see
 * TextAdventurePlaybackProxy).
 */

const DEFAULT_RATE_HZ = 4;
const CONTROL_EVENT = 'textAdventureSubstrateWrapper:control';

export class PlaybackBridge {
    /**
     * @param {object} deps
     * @param {object} deps.client          IframeClient (for subscribe + publishEventDispatcher)
     * @param {() => object|null} deps.getWorld   returns the bridge-built engine world (with rooms)
     * @param {() => string|null} deps.getCurrentRegion   returns lastSeenRegion (engine's roomId === AP region name)
     * @param {(level: string, ...args: any[]) => void} [deps.log]   optional logger
     * @param {(text: string, kind: string) => void} [deps.showMessage]   prints to the engine (an explore's line)
     */
    constructor({ client, getWorld, getCurrentRegion, log, showMessage }) {
        this._client = client;
        this._getWorld = getWorld;
        this._getCurrentRegion = getCurrentRegion;
        this._log = log ?? (() => {});
        this._showMessage = showMessage ?? (() => {});
        this._clock = null;
        this._rateHz = DEFAULT_RATE_HZ;
        this._target = null;          // queued walkTo target
        this._early = null;           // the order that came before the world was built
        this._unsubscribe = null;

        this._subscribe();
    }

    destroy() {
        this.stop();
        this._target = null;
        // IframeClient.subscribeEventBus has no unsubscribe primitive
        // exposed; rely on the iframe being torn down with the panel.
        this._unsubscribe = null;
    }

    _subscribe() {
        this._client.subscribeEventBus(CONTROL_EVENT, (payload) => {
            this._handleCommand(payload);
        });
    }

    _handleCommand(payload) {
        const method = payload?.method;
        const args = Array.isArray(payload?.args) ? payload.args : [];
        if (!method) {
            this._log('warn', 'playbackBridge: control event without method', payload);
            return;
        }
        switch (method) {
            case 'play':    this.play(args[0]); return;
            case 'stop':    this.stop(); return;
            case 'step':    this.step(); return;
            case 'instant': this.instant(); return;
            case 'reset':   this.reset(); return;
            case 'setRate': this.setRate(args[0]); return;
            case 'walkTo':  this.walkTo(args[0]); return;
            case 'perform': this.perform(args[0]); return;
            default:
                this._log('warn', 'playbackBridge: unknown control method', method);
        }
    }

    play(rateHz) {
        if (Number.isFinite(rateHz) && rateHz > 0) this._rateHz = rateHz;
        if (this._clock) return;
        const intervalMs = Math.max(1, Math.round(1000 / this._rateHz));
        this._clock = setInterval(() => this.step(), intervalMs);
    }

    stop() {
        this._early = null;
        if (this._clock) {
            clearInterval(this._clock);
            this._clock = null;
        }
    }

    step() {
        if (!this._target) return;
        const target = this._target;
        this._target = null;
        this._performAction(target);
    }

    instant() {
        if (!this._target) return;
        const target = this._target;
        this._target = null;
        this._performAction(target);
    }

    reset() {
        this.stop();
        this._target = null;
    }

    setRate(rateHz) {
        if (!Number.isFinite(rateHz) || rateHz <= 0) return;
        this._rateHz = rateHz;
        if (this._clock) {
            clearInterval(this._clock);
            const intervalMs = Math.max(1, Math.round(1000 / rateHz));
            this._clock = setInterval(() => this.step(), intervalMs);
        }
    }

    walkTo(target) {
        // Last write wins — mirrors TextAdventurePlaybackController.
        this._target = target;
        this._early = null;
    }

    /**
     * Act on `target` now, dropping any queued walkTo: the loops Bot block
     * drives one action at a time and waits for its event, so there is no
     * clock to drain a queue. Also takes `{kind: 'explore'}`.
     */
    perform(target) {
        this._target = null;
        this._performAction(target);
    }

    /** Another world is loaded: the order that waits was for the one before. */
    worldChanges() { this._early = null; }

    /** The page has built its world: act on the order that came too early for it. */
    worldBuilt() {
        const target = this._early;
        this._early = null;
        if (target) this._performAction(target);
    }

    // M3b: the recorded-visit replay half (replayActions / _replayTick /
    // _replayOne / _issueDeparture) was removed. The text adventure is a
    // coarse-only substrate — a Playback block's interior is executed by
    // the loops generic executor host-side, which dispatches the same
    // events with fromLoop:true. Only the walkTo/play/step bot half
    // below remains (the playback bot rides it).

    _performAction(target) {
        if (!target || typeof target !== 'object') return;
        const world = this._getWorld();
        const currentRegion = this._getCurrentRegion();
        if (!world) {
            // The page announces itself before its world is built, and the walk in progress is sent at that moment.
            this._early = target;
            return;
        }
        if (target.kind === 'location') {
            this._client.publishEventDispatcher('user:locationCheck', {
                locationName: target.name,
                regionName: currentRegion ?? null,
                originator: 'textAdventureSubstrateWrapper',
            });
            return;
        }
        if (target.kind === 'exit') {
            // The bot may pass either the exit's AP name or its engine
            // id. In this engine they're the same (the bridge maps
            // AP exit name → engine exit id 1:1 in buildWorldFromStaticData).
            const exitInfo = this._resolveExit(world, currentRegion, target.name);
            if (!exitInfo) {
                this._log('warn', 'playbackBridge: exit not found', target.name, 'in', currentRegion);
                return;
            }
            this._client.publishEventDispatcher('user:regionMove', {
                sourceRegion: currentRegion ?? null,
                targetRegion: exitInfo.targetRoomId,
                exitName: exitInfo.id,
            });
            return;
        }
        if (target.kind === 'explore') {
            // ⚖ The engine SHOWS the explore and nothing else: loops completes
            // the action and its loop:exploreCompleted (fromLoop) is what
            // reveals, so publishing one here would reveal twice.
            const label = world.rooms?.[currentRegion]?.title ?? currentRegion ?? 'the area';
            this._showMessage(`You explore ${label}.`, 'system');
            return;
        }
        if (target.kind === 'tile') {
            // No tile semantics here. The bot only emits tile walkTos
            // from manual UI input, which is never aimed at a text-
            // adventure region under normal use.
            this._log('warn', 'playbackBridge: tile walkTo not supported', target);
            return;
        }
        this._log('warn', 'playbackBridge: unknown walkTo kind', target);
    }

    _resolveExit(world, currentRegion, exitNameOrId) {
        if (!world?.rooms || !currentRegion) return null;
        const room = world.rooms[currentRegion];
        if (!room) return null;
        for (const e of room.exits ?? []) {
            if (e.id === exitNameOrId) return e;
        }
        return null;
    }
}

/**
 * Convenience factory matching how bridge.js installs other helpers.
 */
export function installPlaybackBridge(deps) {
    return new PlaybackBridge(deps);
}
