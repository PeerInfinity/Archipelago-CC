/**
 * Host-side glue between procgen and the real Seedling game
 * (CC/docs/plans/region-atlas-plan.md, Phase 4 — projection 3).
 *
 * It subscribes `flashSeedling:loadRegion`, feeds the game's property reports
 * into `SeedlingRegionBinding` (the pure state machine — traps and rulings
 * documented there), and applies the effects it returns:
 *
 *   teleport   -> the flashPanel adapter's existing invocation queue, i.e. the
 *                 `teleport` recipe in games/seedling.json — one shipped
 *                 AP<->game translation, not a second one (ruling 2)
 *   regionMove -> `user:regionMove` on the dispatcher with
 *                 `initialTarget: 'bottom'`, the dialect every substrate bridge
 *                 uses; procgenPlayer receives it, loads the target region and
 *                 forwards up the chain so gameState follows
 *   warn       -> LOUD: console.warn AND the panel's own log
 *   bounce     -> (G4) a teleport home: a refused door's swap is REVERSED
 *   locked     -> (G4) a panel line + `flashSeedling:doorLocked` on the bus
 *
 * ⛓⛓ **LOGICAL LINKS** (§5.17): it also READS THE PLAYER'S POSITION (`botStatus`, every
 * `POSITION_POLL_MS`) while the binding `wantsPosition()` — a level with sub-regions — and no bot walk is in
 * flight (`isBotWalking`: the bot's route credits its links itself, `creditLogicalLink`). The first read
 * after a bot walk is a BASELINE (where the player stands, no move). A logical `regionMove` is the same
 * `user:regionMove`, carrying `logical: true`.
 *
 * ⛓⛓ **AND IT SUBSCRIBES `procgen:activeSubstrateChanged`** (EDITOR INTEGRATION
 * W6, H2; plan §11.1 A2 / §11.6 item 2). flashPanel is not procgen-only, so it
 * deliberately has no `SubstrateInactiveOverlay` and the game keeps running
 * while a maze region owns the player. That is fine for the PANEL and wrong for
 * the BINDING: without this, a still-live game's level change resolved a
 * crossing out of a region that was no longer current. The bounce bridge has
 * had the same guard since it shipped (`flashSubstrate/bridge.js:204-207`).
 *
 * ⛔ THE SUBSCRIPTION IS THE PANEL'S ONLY STAKE, AND IT IS NOT THE PANEL'S. The
 * park is a fact about what the binding may read, so it is wired here — the one
 * place that already holds the event bus and the binding — and `flashPanelUI`
 * is untouched.
 *
 * It lives here rather than in flashSubstrate because it drives flashPanel's
 * `WasmBridgeAdapter`. Note that flashSubstrate's in-iframe bridge DROPS
 * `arrivedFrom` today; this consumes it host-side instead, which is what makes
 * "arrive at the exit you came through" work at all.
 */

import { FLASH_SEEDLING_SUBSTRATE_ID } from './flashSeedlingLibrary.js';
import { FLASH_SEEDLING_GEN_SUBSTRATE_ID } from './flashSeedlingGenLibrary.js';
import { SeedlingRegionBinding } from './seedlingRegionBinding.js';
import { RESTARTED_EVENT, restartTargetOf } from '../menuPanel/menuPanelEngine.js';
import { SeedlingEventCollector } from './seedlingEventCollector.js';
import { levelHasSubRegions, subRegionAt } from './seedlingSubRegions.js';

/** procgenPlayer's own broadcast of "which substrate owns the player now". */
export const ACTIVE_SUBSTRATE_EVENT = 'procgen:activeSubstrateChanged';

/**
 * ⛓ The panel readout M1 owes the user: *"found X for Player Y"*, the instant
 * the check fires, off the host's own placement table rather than a round trip
 * to the server. Published on the module event bus so the panel can render it
 * without this file knowing what a panel is.
 */
export const AP_ITEM_FOUND_EVENT = 'flashSeedling:apItemFound';
/** The `source` of the AP move a Tools teleport makes (`teleportTool`). */
export const TELEPORT_TOOL_SOURCE = 'flashPanel-teleport';
/** ⛓ seedling-checkpoint-resume — the `source` of the AP move a checkpoint resume makes (`resumeArrival`). */
export const CHECKPOINT_RESUME_SOURCE = 'flashPanel-checkpoint-resume';

/**
 * ⛓ RESTART — the `stopBotWalks` the panel hands the glue: stop every Playback Bot controller with a walk in flight,
 * and every wasm engine that is idle but still DRIVING (its mid-room delivery gate stays installed, and a tape may stay
 * frozen, until `stop()`, which releases the hold and lets the held delivery through).
 * ⛔ Only the controllers that were `busy()` are COUNTED as stopped walks. The count gates the arrival watch
 * (`handleMenuRestart`, `teleportTool`), and an idle engine has no next goal coming to release a hold: one left driving
 * by earlier work counted once, and the hand walk after a Restart was held (CI, seedling-wasm batch: 1 stopped, 2 watching).
 */
export function stopBotWalksOf(controllers) {
    let walks = 0;
    for (const c of controllers) {
        if (c?.busy?.() === true) {
            walks += 1;
            c.stop();
            continue;
        }
        const w = c?.status?.()?.wasm ?? null;
        if (w && (w.driving || w.gate || w.frozen)) c.stop();
    }
    return walks;
}

/**
 * ⛓ WALK IDENTITY — the `expectBotArrivals` the panel hands the glue: the wasm engine that walks the TARGET region's kind of
 * room (`substrate`: generated rooms, real rooms) watches for the landing, and answers how many do (0 or 1).
 * ⛔ Never both: one landing comes, and the first engine to see it HOLDS it, which clears the game's begin record, so the
 * bot's own engine never saw it, waited 15 s and re-entered, or gave up. An unknown kind, and an engine not built yet, arm nothing:
 * the goal then finds the teleport under way itself (`awaitedTeleports`).
 */
export function expectBotArrivalsOf(controllers, substrate) {
    return controllers.filter((c) => c?.substrate === substrate && c.expectArrival?.() === true).length;
}

/** The player's centre (what a position read reports) from its constructor position (`new Game(level, x, y)`). */
const PLAYER_CENTRE_PX = 8;
/** How many tiles out a spot on crossing material looks for its sub-region. */
const SPOT_SEARCH_TILES = 2;

/**
 * ⛓ SEEDLING GENERATED G4 — a door the HOST refused: `{sourceRegion, region,
 * exit, exitId, needs, message}`. Published on the module event bus beside the
 * panel line, so a readout can show it without this file knowing what a panel is.
 */
export const DOOR_LOCKED_EVENT = 'flashSeedling:doorLocked';

/**
 * ⛓ LOGICAL LINKS — how often the player's position is read on a level with sub-regions. A wasm
 * `botStatus` costs 14–16 ms of the page's main thread (measured at W1, `flash.md` § Wasm playback: "read
 * it once per arrival, never per frame"), so four reads a second are ~6 % of it, and only on a level with
 * sub-regions and no bot walk in flight. The JS runtime's read is a property access.
 */
export const POSITION_POLL_MS = 250;

/**
 * ⛓ LOOP-MODE RESTART — the loops' reset (`loopState._resetLoop` and every caller: the Loops panel's Restart, the Menu
 * panel's Restart in loop mode, an out-of-mana reset): mana refilled, the queue rewound. The event itself moves
 * nobody; loops moves the player to the loop start right after it.
 */
export const LOOP_RESET_EVENT = 'loopState:loopReset';

/** The `source` of the move the loop-reset fallback publishes (`handleLoopReset`). */
export const LOOP_RESET_MOVE_SOURCE = 'flashSeedling-loopReset';

/**
 * ⛓ RE1 (reconnect) — the client APPLIED a `Connected` packet's state (`messageHandler._handleConnected`, published
 * right after `applyRuntimeStateData`). ⛔ Not `game:connected`: that one is published BEFORE the reset, so a
 * re-collect made on it would be wiped by the reset. The state manager's worker runs its commands in order, so a
 * check sent on this event lands after the reset.
 */
export const CONNECTED_STATE_APPLIED_EVENT = 'client:connectedStateApplied';

/**
 * ⛓ RE1 — the loaded rules changed and the panel re-mounted NOTHING (`flashPanelUI._onRulesLoaded`'s same-wiring
 * branch): the state manager was rebuilt from scratch under a game that kept its flags.
 */
export const RULES_RELOADED_IN_PLACE_EVENT = 'flashSeedling:rulesReloadedInPlace';

/** Rules were loaded: published in the turn of the load, before `stateManager:rulesLoaded` (the start hop, the panel's re-mount). */
export const RAW_RULES_LOADED_EVENT = 'stateManager:rawJsonDataLoaded';

/** ⛓ RE1 — the state manager's snapshot (its `checkedLocations` feed the collector's record). */
export const SNAPSHOT_UPDATED_EVENT = 'stateManager:snapshotUpdated';

export class SeedlingRegionGlue {
    /**
     * @param {object} deps
     * @param {object} deps.eventBus         module event bus (subscribe/unsubscribe)
     * @param {function} deps.getDispatcher  resolves the module dispatcher lazily
     * @param {string} deps.loadRegionEvent  the substrate's loadRegion event name
     * @param {string|string[]} [deps.substrateId]  which substrate id(s) are OURS;
     *   defaults to BOTH entries that play in this panel (`flash_seedling` and,
     *   seedling generated G1, `flash_seedling_gen` — one load event, one glue),
     *   their registry constants, never a literal spelled here
     * @param {function} [deps.getPanel]     resolves the active flashPanel instance
     * @param {function} [deps.now]          injectable clock (tests)
     * @param {function} [deps.canPass]      G4 — the door predicate
     *   (`seedlingDoorGate.createDoorGate` over the state manager); absent =
     *   every door passes, today's behaviour
     */
    constructor({ eventBus, getDispatcher, loadRegionEvent, substrateId, getPanel, now, canPass, isBotWalking,
        timers, getProcgen, stopBotWalks, expectBotArrivals, getEvents, collectEvent, getLoop, getRulesIdentity, roomsKeyOf } = {}) {
        this.eventBus = eventBus ?? null;
        this.getDispatcher = getDispatcher ?? (() => null);
        this.loadRegionEvent = loadRegionEvent;
        const ours = substrateId ?? [FLASH_SEEDLING_SUBSTRATE_ID, FLASH_SEEDLING_GEN_SUBSTRATE_ID];
        this.substrateIds = new Set(Array.isArray(ours) ? ours : [ours]);
        this.getPanel = getPanel ?? (() => null);
        this.binding = new SeedlingRegionBinding({ now, canPass });
        this.adapter = null;
        this.delivery = null;
        /** H6 — the AP check binding. Set from outside, like the delivery. */
        this.checkBinding = null;
        /**
         * ⛓ OBSTACLE EVENTS — the runtime collector (`seedlingEventCollector.js`): a game-state event is collected when
         * the GAME's persistence flag turns set (live: a `pendingCheck` clear; at load: `botStatus.persistence_cleared`).
         * `getEvents()` = the slot's game-state events; `collectEvent(location)` = a LOCAL event check (never a server
         * check: the location has no id). Absent = no collector (today's behaviour).
         */
        this.collectEvent = typeof collectEvent === 'function' ? collectEvent : null;
        this.eventCollector = typeof getEvents === 'function' && this.collectEvent
            ? new SeedlingEventCollector({ getEvents, insideHostStart: (seq) => this.checkBinding?.insideHostStart?.(seq) ?? false })
            : null;
        /** Whether this adapter's game has had its load-time read (`syncEventsFromGame`). */
        this._eventsSynced = false;
        /**
         * ⛓ RE1 — the loaded rules' identity (`stateManager:rawJsonDataLoaded`'s `source` + slot: a server build's
         * source is `server:<seed>:P<slot>`). The collector's records are kept across a reset of the SAME rules and
         * forgotten when it changes (`_checkRulesIdentity`). Absent = one identity forever.
         */
        this.getRulesIdentity = typeof getRulesIdentity === 'function' ? getRulesIdentity : () => null;
        this._rulesIdentity = undefined;
        this._connectedAppliedHandler = () => this.rederiveEvents('connected');
        this._rulesReloadedHandler = () => this.rederiveEvents('rules-reload');
        this._snapshotHandler = (payload) => this.noteSnapshot(payload?.snapshot);
        /** `roomsKeyOf(payload)` — the rooms a raw rules load plays, as one string (`handleRawRulesLoaded`). Absent = never another world. */
        this.roomsKeyOf = typeof roomsKeyOf === 'function' ? roomsKeyOf : () => null;
        this._roomsKey = undefined;
        this._rawRulesHandler = (payload) => this.handleRawRulesLoaded(payload);
        this._unsubs = [];
        this._handler = (payload) => this.handleLoadRegion(payload);
        this._activeHandler = (payload) => this.handleActiveSubstrateChanged(payload);
        this._restartHandler = (payload) => this.handleMenuRestart(payload);
        this._loopResetHandler = (payload) => this.handleLoopReset(payload);
        /**
         * ⛓ LOOP-MODE RESTART — `{isLoopModeActive, getCurrentRegion, getStartRegions, getActionQueue}`, resolved at
         * CALL time (gameState's and loops' public functions). Absent = the fallback never fires.
         */
        this.getLoop = getLoop ?? (() => null);
        this.lastLoopReset = null;
        /**
         * ⛓ RESTART — procgenPlayer's public functions (`getResolvedStartRegion`, `getRegionInfo`,
         * `retakeStartHop`), resolved at CALL time; and the Playback Bot controllers' stop.
         */
        this.getProcgen = getProcgen ?? (() => null);
        this.stopBotWalks = stopBotWalks ?? (() => 0);
        this.expectBotArrivals = expectBotArrivals ?? (() => 0);
        this.lastRestart = null;
        /** ⛓ RE1 — the last re-derive: `{reason, flags (null = no game readout), events}`. */
        this.lastRederive = null;
        /** ⛓ TELEPORT TOOL — the last Tools teleport's decision (`teleportTool`), and its spot awaiting the region load. */
        this.lastTeleport = null;
        this._toolSpot = null;
        /** ⛓ seedling-checkpoint-resume — the resume awaiting its region load (`resumeArrival`), and how the last one landed. */
        this._resume = null;
        this.lastResume = null;
        // Diagnostics — the verify script reads these rather than inferring
        // behaviour from console text.
        this.stats = { loads: 0, teleports: 0, arrivalPushes: 0, regionMoves: 0, warnings: 0, parks: 0,
            resumes: 0, setDeliveries: 0, locationChecks: 0, itemsFound: 0, doorsLocked: 0, bounces: 0,
            logicalMoves: 0, positionReads: 0, restarts: 0, eventsCollected: 0, loopResets: 0, toolTeleports: 0, rederives: 0,
            checkpointResumes: 0,
            // ⛓ WALK IDENTITY — a Restart's start-hop teleport pushed in the turn it was queued (`at`: the site)
            restartPushes: [] };
        /** ⛓ LOGICAL LINKS — is a Playback Bot walk in flight (its route credits its own links)? */
        this.isBotWalking = isBotWalking ?? (() => false);
        this._timers = timers ?? { setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (h) => clearInterval(h) };
        this._positionTimer = null;
        /** The next position read is a BASELINE (set while a bot walk is in flight). */
        this._baselineNext = false;
        /** ⛓ §5.19 — why no position is read now (the randomized load's mount + reset window), or null. */
        this._positionHold = null;
    }

    /**
     * ⛓ §5.19 — THE RESET WINDOW. While the randomized load mounts the set and resets the player
     * (`seedlingRandomizerWiring.runSeedlingRandomizerLoad`), the player stands at TRANSIENT positions: the
     * page's pre-reset boot (`Main.as:51`), the mount, then the explicit start. A logical move credited off
     * one of them is a move nobody made (the reset sends no swap the binding marks, so `wantsPosition` cannot
     * see the window). No position is read while held.
     */
    holdPositionWatch(why) {
        this._positionHold = why || 'held';
    }

    /**
     * ⛓ §5.19 — the reset LANDED (or the load ended): the edge is RE-ARMED (`binding.rearmPosition`), so the
     * first read after it is judged where the player now stands — a human the reset put in another sub-region
     * than the AP region is moved there, through the gate, exactly as a step would.
     */
    releasePositionWatch() {
        if (!this._positionHold) return;
        this._positionHold = null;
        this.binding.rearmPosition();
    }

    /** ⛓ LOGICAL LINKS — the sub-region map (`seedlingSubRegions.buildSubRegionMap`), or null. */
    setSubRegions(map) {
        this.binding.setSubRegions(map);
        this._baselineNext = false;
        return this;
    }

    /**
     * ⛓ LOGICAL LINKS — the Playback Bot's route names a link: the binding credits it, and the move is
     * PUBLISHED on the next turn (the bot's `walkTo` is still on the stack, and the move re-enters the bot).
     * `{ok}` or `{ok: false, reason}`.
     */
    creditLogicalLink(name) {
        const r = this.binding.creditLink(name);
        if (!r.ok) return r;
        Promise.resolve().then(() => this.apply(r.effects));
        return { ok: true };
    }

    /** One position read: the game's `botStatus` (live player), handed to the binding. */
    readPosition() {
        if (!this.adapter || !this.binding.wantsPosition()) return;
        if (this._positionHold) return;
        if (this.isBotWalking()) { this._baselineNext = true; return; }
        const live = this._livePosition();
        if (!live) return;
        this.stats.positionReads += 1;
        const baseline = this._baselineNext;
        this._baselineNext = false;
        this.apply(this.binding.onPlayerPosition(live, { baseline }));
    }

    /** Where the game says the player stands now (`botStatus`): `{level, x, y}`, or null when no room is up. */
    _livePosition() {
        let st = null;
        try {
            const raw = this.adapter?._getFlash?.()?.botStatus?.();
            st = typeof raw === 'string' ? JSON.parse(raw) : raw;
        } catch { st = null; }
        if (!st || !Number.isInteger(st.level) || st.level < 0) return null;
        return { level: st.level, x: Number(st.x), y: Number(st.y) };
    }

    _startPositionWatch() {
        if (this._positionTimer) return;
        this._positionTimer = this._timers.setInterval(() => this.readPosition(), POSITION_POLL_MS);
    }

    _stopPositionWatch() {
        if (!this._positionTimer) return;
        this._timers.clearInterval(this._positionTimer);
        this._positionTimer = null;
    }

    start() {
        if (this._unsubs.length > 0 || !this.eventBus?.subscribe) return;
        /**
         * ⛔ BOTH SUBSCRIPTIONS OR NEITHER. A glue that heard `loadRegion` but
         * not the active-substrate broadcast is exactly the pre-W6 state, and it
         * is the one shape that reads as "wired" while doing the wrong thing.
         */
        this._unsubs.push(this._subscribe(this.loadRegionEvent, this._handler));
        this._unsubs.push(this._subscribe(ACTIVE_SUBSTRATE_EVENT, this._activeHandler));
        this._unsubs.push(this._subscribe(RAW_RULES_LOADED_EVENT, this._rawRulesHandler));
        // ⛓ RESTART — the Menu panel's Restart (see handleMenuRestart).
        this._unsubs.push(this._subscribe(RESTARTED_EVENT, this._restartHandler));
        // ⛓ LOOP-MODE RESTART — the loops' reset (see handleLoopReset).
        this._unsubs.push(this._subscribe(LOOP_RESET_EVENT, this._loopResetHandler));
        // ⛓ RE1 — the resets that empty the state manager's checked set while the game keeps its flags.
        if (this.eventCollector) {
            this._unsubs.push(this._subscribe(CONNECTED_STATE_APPLIED_EVENT, this._connectedAppliedHandler));
            this._unsubs.push(this._subscribe(RULES_RELOADED_IN_PLACE_EVENT, this._rulesReloadedHandler));
            this._unsubs.push(this._subscribe(SNAPSHOT_UPDATED_EVENT, this._snapshotHandler));
        }
        this._startPositionWatch();
    }

    /** eventBus.subscribe returns an unsubscribe fn in some hosts and nothing
     *  in others; fall back to the explicit call. */
    _subscribe(event, handler) {
        const off = this.eventBus.subscribe(event, handler);
        return typeof off === 'function' ? off : () => this.eventBus.unsubscribe?.(event, handler);
    }

    stop() {
        for (const off of this._unsubs) off();
        this._unsubs = [];
        this._stopPositionWatch();
        this.detachAdapter();
    }

    /**
     * The panel built an adapter. Everything the binding knows about the game's
     * state came from the previous one, so restart its view — which also
     * re-arms the arrival teleport for the region we are already in.
     */
    attachAdapter(adapter) {
        if (!adapter || adapter === this.adapter) return;
        this.detachAdapter();
        this.adapter = adapter;
        adapter.onStateReport = (property, value) => {
            /**
             * ⛔ BOTH BINDINGS SEE EVERY REPORT, AND THE ADAPTER HAS ONE HOOK.
             * `onStateReport` is a single slot, so a second consumer that
             * assigned it would silently REPLACE the first. Fanning out here
             * keeps the two state machines pure and independent — neither
             * knows the other exists, and each ignores every property but its
             * own.
             */
            this.apply(this.binding.onStateReport(property, value));
            // ⛓ R4b part 2 / EVENT GOALS — a live clear (either reader's count moved): re-read the game's table once,
            // for both (a same-frame second write hid the first: the Owl's (112,0), L38's ButtonRoom).
            const checkClears = this.checkBinding?.liveClears;
            if (this.checkBinding) this.apply(this.checkBinding.onStateReport(property, value));
            // ⛓ OBSTACLE EVENTS — the third reader of the same reports (a cleared event flag).
            const eventClears = this.eventCollector?.liveClears;
            if (this.eventCollector) this.apply(this.eventCollector.onStateReport(property, value));
            if ((this.checkBinding && this.checkBinding.liveClears !== checkClears)
                || (this.eventCollector && this.eventCollector.liveClears !== eventClears)) this.reconcileEventsFromGame();
        };
        /**
         * ⛔ WHAT WAS DELIVERED INTO THE OLD PAGE IS DROPPED WITH IT. The delivery, the check binding and the
         * delivered set's `start` all describe rooms mounted in the PREVIOUS adapter's game; a fresh page has
         * none mounted, and its own AP load sets all three again (`runSeedlingRandomizerLoad`). Kept, they
         * outlived a preset switch: the generated preset's `start` (level 0 at its first door's entrance)
         * placed the NEXT preset's start-hop arrival — an atlas preset, which delivers nothing, teleported to
         * level 0 (128, 32) instead of the starting house (main CI, fast batch, two atlas rows red since the
         * generated rows ran before them). Cleared BEFORE `onGameRestart`, which re-derives the queued arrival.
         */
        this.delivery = null;
        this.checkBinding = null;
        this.binding.setStartSet(null);
        this._standDownAdapter();
        this.binding.onGameRestart();
        this.checkBinding?.onGameRestart();
        this.eventCollector?.onGameRestart();
        this._eventsSynced = false;
    }

    /**
     * ⛓ OBSTACLE EVENTS — THE LOAD-TIME READ: the game's cleared persistence slots as they stand
     * (`botStatus().persistence_cleared`, both runtimes), so a save where the rock is already broken collects its
     * event. One `botStatus` per adapter (wasm: 14–16 ms), at the first region load and again once an AP load has
     * bound its checks. Returns the effects applied, or null when the game gave no readout.
     */
    syncEventsFromGame() {
        if (!this.eventCollector || !this.adapter) return null;
        let st = null;
        try {
            const raw = this.adapter._getFlash?.()?.botStatus?.();
            st = typeof raw === 'string' ? JSON.parse(raw) : raw;
        } catch { st = null; }
        if (!Array.isArray(st?.persistence_cleared)) return null;
        this._eventsSynced = true;
        const effects = this.eventCollector.onLoad(st.persistence_cleared);
        this.apply(effects);
        return effects;
    }

    /**
     * ⛓ RE1 — the rules' identity moved (another document or slot over the same rooms): forget the records made
     * under the old rules (js-18's review: re-collecting what the OLD state manager had checked would invent checks).
     */
    _checkRulesIdentity() {
        let id = null;
        try { id = this.getRulesIdentity() ?? null; } catch { id = null; }
        if (this._rulesIdentity === undefined) { this._rulesIdentity = id; return; }
        if (id === this._rulesIdentity) return;
        this._rulesIdentity = id;
        this.eventCollector?.forgetRecords();
    }

    /** ⛓ RE1 — a state-manager snapshot: its checked game-state events join the collector's record. */
    noteSnapshot(snapshot) {
        if (!this.eventCollector || !snapshot) return;
        this._checkRulesIdentity();
        this.eventCollector.noteStateManagerChecked(snapshot.checkedLocations);
    }

    /**
     * ⛓⛓ RE1 — RE-DERIVE THE GAME-STATE EVENTS AFTER A RESET (⚖ the maintainer 2026-11-14; design-reconnect-events.md §5).
     * Runs on `CONNECTED_STATE_APPLIED_EVENT` (a reconnect's `Connected` reset has been applied) and on
     * `RULES_RELOADED_IN_PLACE_EVENT` (the state manager was rebuilt, the game was not). Re-applies the game's flags ∪
     * what was collected ∪ what the state manager had checked (`SeedlingEventCollector.onRederive`), each through the
     * SAME local event check as the live collect (`collectEvent`: forced, the location's event item). The state
     * manager dedupes: one it still has is `already_checked`, nothing added. JS, wasm and Flash alike (`botStatus`).
     * With no game readout, the records alone are re-applied. Returns the effects, or null with no collector.
     */
    rederiveEvents(reason = 'connected') {
        if (!this.eventCollector) return null;
        this._checkRulesIdentity();
        let st = null;
        if (this.adapter) {
            try {
                const raw = this.adapter._getFlash?.()?.botStatus?.();
                st = typeof raw === 'string' ? JSON.parse(raw) : raw;
            } catch { st = null; }
        }
        const cleared = Array.isArray(st?.persistence_cleared) ? st.persistence_cleared : null;
        const effects = this.eventCollector.onRederive(cleared);
        this.stats.rederives += 1;
        this.lastRederive = { reason, flags: cleared ? cleared.length : null, events: effects.map((e) => e.location) };
        this.apply(effects);
        return effects;
    }

    /**
     * ⛓ EVENT GOALS — the RECONCILE read (`SeedlingEventCollector.onReconcile`): the game's cleared table after a live
     * clear, so an event flag whose report a same-frame write overwrote is still collected. One `botStatus` per live
     * persistence clear (they are rare: a pickup, a broken obstacle, a press). Returns the effects, or null.
     * ⛓ R4b part 2 — the SAME read feeds the check binding's reconcile (`SeedlingCheckBinding.onReconcile`): a
     * location whose clear was overwritten in its frame (the Owl's (112,0) under (112,1)) is still checked.
     */
    reconcileEventsFromGame() {
        if ((!this.eventCollector && !this.checkBinding) || !this.adapter) return null;
        let st = null;
        try {
            const raw = this.adapter._getFlash?.()?.botStatus?.();
            st = typeof raw === 'string' ? JSON.parse(raw) : raw;
        } catch { st = null; }
        if (!Array.isArray(st?.persistence_cleared)) return null;
        const effects = [...(this.checkBinding?.onReconcile?.(st.persistence_cleared) ?? []),
            ...(this.eventCollector?.onReconcile(st.persistence_cleared) ?? [])];
        this.apply(effects);
        return effects;
    }

    detachAdapter() {
        if (this.adapter && this.adapter.onStateReport) this.adapter.onStateReport = null;
        this.adapter = null;
    }

    /**
     * ⛓⛓ **H8 — THE AP LEVEL SET GOES IN BEFORE THE FIRST REGION LOAD**
     * (EDITOR INTEGRATION §17.1.4). A region load teleports the player into a
     * room; delivering the rewritten rooms afterwards would replace the room
     * under the player and hand them a different game than the one AP
     * generated. So the gate runs FIRST, and a delivery that refuses is LOUD.
     *
     * ⛔ THE DELIVERY IS SET FROM OUTSIDE, NEVER CONSTRUCTED HERE. It needs
     * `planLevelSetChunks`, and a static import of the level-set graph from
     * this file would add 794 KB of source to the shipped bundle (measured —
     * `seedlingLevelSetDelivery.js`'s header carries the four figures). The
     * glue owns the ORDERING and nothing else.
     */
    setDelivery(delivery) {
        this.delivery = delivery ?? null;
        return this;
    }

    /**
     * ⛓⛓ **H6 — THE CHECK BINDING**, set from outside for the same reason the
     * delivery is: it holds the PLACEMENT TABLE, and a static import of
     * `apPlacementRewriter.js` from this file would add 87 files / 4,868,066 B
     * to the shipped bundle. The glue owns the WIRING and nothing else.
     */
    setCheckBinding(checkBinding) {
        this.checkBinding = checkBinding ?? null;
        this._standDownAdapter();
        // ⛓ OBSTACLE EVENTS — an AP load just landed: read the game's cleared flags once more.
        this.syncEventsFromGame();
        return this;
    }

    /**
     * ⛔⛔ **RETIRING THE UNDO QUEUE, FOR THE COVERED LOCATIONS ONLY.**
     *
     * The adapter's property path answers a location by watching a `Main.*`
     * flag go true, then queues an UNDO that writes it back to false so AP's
     * own item can arrive clean (`flashBridgeAdapter.js:466-476`). With AP
     * placement in the room that path is not merely redundant, it is WRONG:
     * an `APItem` (or p4h `APChest`) grants nothing, so the only writer of those flags is the
     * bridge itself, and an echo the suppression happens to miss would be read
     * as a player pickup — dispatching the location a second time and taking
     * the granted item straight back. The gate that catches it is *"the flag
     * flips EXACTLY ONCE"*.
     *
     * ⛓ IT IS A SET, NOT A DELETE: the adapter is handed the names H6 owns
     * and stands down on exactly those. With no check binding the set is empty
     * and the adapter behaves as it always has. (⛓ R4b part 2: the two
     * encounters are table rows now, and their property-path names are in the
     * set — `SeedlingCheckBinding.propertyLocations`.)
     */
    _standDownAdapter() {
        this.adapter?.setHostOwnedLocations?.(
            this.checkBinding ? this.checkBinding.hostOwnedLocations() : new Set());
    }

    /**
     * ⛓⛓ **RESTART** (⚖ the user, 2026-10-05: *"We already have a menu panel with a button to return to
     * the start region. We might just need to listen for this and use the existing teleport tool"*).
     *
     * The Menu panel's Restart moves the AP player to the DECLARED start (`Menu`), which no substrate
     * owns, so this binding PARKS and the game — which keeps its own position — stays where the player
     * was. When the start region the load hops into is OURS (a Seedling room), the same hop is re-taken
     * (`procgenPlayer.retakeStartHop`, which refuses by name where the load would not have skipped the
     * menu): its region load is a `startHop` arrival, so the binding teleports to `seedlingStartSpawn`
     * through the ordinary arrival — the existing `adapter.teleport` / `new Game(level, x, y)` — exactly
     * where a new game starts. It is a WARP, not a new game: the game's persistence stays as it is.
     *
     * `{mode, target, from}` → the decision, kept on `lastRestart` for a gate.
     */
    handleMenuRestart(payload) {
        const decide = (taken, why, extra = {}) => {
            this.lastRestart = { taken, why, ...extra, at: Date.now() };
            if (why) this._log(`[region atlas] Restart: the Seedling player was NOT moved — ${why}`);
            return this.lastRestart;
        };
        if (payload?.mode !== 'world') return decide(false, `a ${payload?.mode ?? 'unknown'}-mode restart is not ours`);
        const procgen = this.getProcgen() ?? null;
        const start = procgen?.getResolvedStartRegion?.() ?? null;
        const substrate = start ? (procgen?.getRegionInfo?.(start)?.substrate ?? null) : null;
        if (!start || !this.substrateIds.has(substrate)) {
            // Not a defect: the start is a maze (or nothing procgen owns). The binding is parked at the
            // menu like any excursion, and re-entering a Seedling region teleports as always.
            this.lastRestart = { taken: false, why: null, start, substrate, at: Date.now() };
            return this.lastRestart;
        }
        // ⛓ A walk in flight is STOPPED before the warp: its tape belongs to the room it was solving. So is a wasm
        // engine still driving between goals: `stop()` releases a held room and lifts the mid-room delivery gate,
        // so nothing the gate held back waits on a room the player has left. The Playback Bot re-plans from the
        // start on the region move that follows.
        const stopped = this.stopBotWalks();
        // ⛓ WALK IDENTITY — the stopped engines watch for the hop's arrival BEFORE it is queued (its landing is held).
        // ⛔ Only behind a stopped walk, as in `teleportTool`: the watch HOLDS the landing until the bot's next goal, and
        // with no walk stopped none is coming, so a player who then walks by hand is stranded (wasm: `held: true`, 0 ticks).
        const watching = stopped > 0 ? this.expectBotArrivals(substrate) : 0;
        const r = procgen?.retakeStartHop?.() ?? { taken: false, why: 'procgenPlayer has no retakeStartHop' };
        if (r.taken) this.stats.restarts += 1;
        // ⛓ WALK IDENTITY — the stop above released the room BEFORE the hop queued its teleport, so nothing pushed it:
        // the released room ran on until the adapter's 100 ms tick (measured: the start hop's arrival clock 0–1 tick
        // apart run to run). Pushed in this turn, as at every other site the room is let go (arrival jitter).
        const pushed = r.taken ? this.pushQueuedTeleports() : false;
        if (pushed) this.stats.restartPushes.push({ at: 'restart' });
        return decide(r.taken, r.taken ? null : r.why, { start, substrate, stoppedWalks: stopped, watching, pushed });
    }

    /**
     * ⛓⛓ **THE TELEPORT TOOL THROUGH THE ARRIVAL PATH** (⚖ the user, 2026-10-28: *"check if the teleport tool is
     * missing any of the updates that would happen if the player manually walked through an exit"*).
     *
     * The panel's Tools teleports (Go, Location, and a click in another panel) used to call `adapter.teleport` alone. The game
     * moved; nothing else did. Its level report then reached the binding as a crossing nobody walked: into a level
     * the AP region had an exit to, it was read as THAT DOOR (a "came from" the player never used, and the door's
     * arrival teleport overrode the spot asked for); into any other level it warned and the AP region stayed
     * behind, so every later door resolved against the wrong room. A walking bot kept walking a room the player had
     * left.
     *
     * Routed now the way Restart is: a walk in flight is stopped, then the AP player is MOVED to the region that owns
     * the spot (`user:regionMove`, procgenPlayer's load → the binding's ordinary arrival, which arms its own echo
     * mark). ⚖ A teleport has no door, so the move names none (`exitName: null`): procgenPlayer hands the binding
     * no `arrivedFrom`, and the binding lands a no-door arrival at the region's FIRST declared exit's spawn
     * (`resolveArrivalSpawn(world, null)`, the rule a load with no "came from" has always had). A spot asked for
     * (Go / Location) is then the second teleport, inside that level, once the load arrives (`handleLoadRegion`).
     * The move has the WARP's shape the Menu's Restart uses (`fromReset: true, updatePath: false`): no path entry,
     * not a performed action.
     *
     * DECLINED BY NAME (the caller then teleports the game alone, as before): no game; this substrate parked;
     * loop mode (a teleport there skips the queue and its price — not decided here); the spot in no region of ours.
     * `{region}` or `{level, x, y}` (+ `region` to name which) → the decision, kept on `lastTeleport`.
     */
    teleportTool({ region = null, level = null, x = null, y = null } = {}) {
        const decide = (taken, why, extra = {}) => {
            this.lastTeleport = { taken, why, ...extra, at: Date.now() };
            return this.lastTeleport;
        };
        const spot = Number.isInteger(level) && Number.isFinite(x) && Number.isFinite(y) ? { level, x, y } : null;
        if (!this.adapter?.teleport) return decide(false, 'no game is attached');
        if (!this.binding.active) return decide(false, 'another substrate owns the region (the binding is parked)');
        if (!this.binding.baselineSeen) return decide(false, 'the game is not reporting yet');
        if (this.getLoop()?.isLoopModeActive?.() === true) {
            return decide(false, 'loop mode is on — a Tools teleport there is not routed through the queue (an open question)');
        }
        const procgen = this.getProcgen() ?? null;
        const target = region ?? (spot ? this._regionAtSpot(spot, procgen) : null);
        if (typeof target !== 'string') return decide(false, typeof target?.why === 'string' ? target.why : 'no target region');
        const substrate = procgen?.getRegionInfo?.(target)?.substrate ?? null;
        if (!this.substrateIds.has(substrate)) return decide(false, `"${target}" is not a Seedling region of this preset`);
        const dispatcher = this.getDispatcher();
        if (!dispatcher?.publish) return decide(false, 'no dispatcher');
        const stopped = this.stopBotWalks();
        // ⛔ the wasm engine's arrival watch HOLDS the landing until the bot's next goal: only a stopped walk has one
        // coming (the bot re-plans). With no walk, a hold would strand a player who walks by hand (CI, seedling-js batch:
        // `held: true`, 0 ticks through a held key)
        const watching = stopped > 0 ? this.expectBotArrivals(substrate) : 0;
        const from = this.getLoop()?.getCurrentRegion?.() ?? this.binding.region;
        this._toolSpot = spot ? { region: target, ...spot } : null;
        this.stats.toolTeleports += 1;
        dispatcher.publish('user:regionMove', {
            sourceRegion: from,
            targetRegion: target,
            exitName: null,
            source: TELEPORT_TOOL_SOURCE,
            fromReset: true,
            updatePath: false,
        }, { initialTarget: 'bottom' });
        const pushed = this.pushQueuedTeleports();
        this._log(`[teleport] the AP player moved "${from}" -> "${target}" (no door)${spot ? `; the spot: level ${spot.level} (${spot.x}, ${spot.y})` : ''}`);
        return decide(true, null, { from, region: target, spot, stoppedWalks: stopped, watching, pushed });
    }

    /**
     * ⛓⛓ seedling-checkpoint-resume — **THE AP REGION FOLLOWS A CHECKPOINT'S ARRIVAL, WITH NO START HOP.**
     *
     * The resume (`seedlingCheckpointResume.js`) has already put the AP state back; this moves the AP player to the
     * checkpoint's region and lands the game there by RESTORING the checkpoint, in one turn of the region load:
     *   1. `user:regionMove` into `region` with the warp's shape (`fromReset: true, updatePath: false`, no door — the
     *      Tools teleport's), so procgenPlayer loads it as an ordinary no-door load, never the start hop;
     *   2. at that load (`handleLoadRegion` → `_landResume`), the binding is handed `arrival` = the checkpoint's
     *      constructor, so the arrival it arms (`pendingArrival` for a level change, the landing mark inside one level)
     *      is THAT spot — not `seedlingStartSpawn`, not a door's spawn;
     *   3. its teleport effect is carried out by `boot()` (the runtime's `restoreCheckpoint`, a synchronous boot AT the
     *      constructor) instead of `adapter.teleport`: a host teleport would be a second boot (a second rng step);
     *   4. the game's cleared table is read again at once (`syncEventsFromGame`), so restored clears collect their events.
     * DECLINED BY NAME (nothing published): no game; the binding parked or not reporting; a swap of ours in flight; loop
     * mode; a region not ours; no dispatcher. `{taken, why, …}` → the decision; the landing lands on `lastResume`.
     */
    resumeArrival({ region = null, arrival = null, arrivedFrom = null, boot = null, token = null } = {}) {
        const decide = (taken, why, extra = {}) => ({ taken, why, ...extra, at: Date.now() });
        if (!this.adapter) return decide(false, 'no game is attached');
        if (!this.binding.active) return decide(false, 'another substrate owns the region (the binding is parked)');
        if (!this.binding.baselineSeen) return decide(false, 'the game is not reporting yet');
        const marks = this.swapState().marks;
        if (marks.length) return decide(false, `a swap of the region binding is in flight (${marks.join(', ')})`);
        if (this.getLoop()?.isLoopModeActive?.() === true) return decide(false, 'loop mode is on — a resume there is not routed through the queue');
        if (typeof region !== 'string') return decide(false, 'no target region');
        if (!arrival || ![arrival.level, arrival.x, arrival.y].every(Number.isInteger)) return decide(false, 'no integer arrival {level, x, y}');
        if (typeof boot !== 'function') return decide(false, 'no boot for the arrival');
        const procgen = this.getProcgen() ?? null;
        const substrate = procgen?.getRegionInfo?.(region)?.substrate ?? null;
        if (!this.substrateIds.has(substrate)) return decide(false, `"${region}" is not a Seedling region of this preset`);
        const dispatcher = this.getDispatcher();
        if (!dispatcher?.publish) return decide(false, 'no dispatcher');
        const from = this.getLoop()?.getCurrentRegion?.() ?? this.binding.region;
        // ⛔ A logical move INTO THIS REGION still pending (its load not in yet) would SWALLOW the resume's load as
        // "entered by a logical link" (`onLoadRegion`'s first branch) and nothing would boot: the resume replaces it.
        // Only that one: a pending move into ANOTHER region keeps its mark, so its own load is still swallowed (no
        // teleport) and ends the resume by name (rules-15's review).
        this.binding.pendingLogical = this.binding.pendingLogical.filter((m) => m.region !== region);
        this._resume = { region, arrival: { level: arrival.level, x: arrival.x, y: arrival.y }, arrivedFrom, boot, token };
        this.lastResume = null;
        dispatcher.publish('user:regionMove', {
            sourceRegion: from,
            targetRegion: region,
            exitName: null,
            source: CHECKPOINT_RESUME_SOURCE,
            fromReset: true,
            updatePath: false,
        }, { initialTarget: 'bottom' });
        this._log(`[checkpoint] the AP player moved "${from}" -> "${region}" (a checkpoint's arrival: level ${arrival.level} `
            + `(${arrival.x}, ${arrival.y}))`);
        return decide(true, null, { from, region, token });
    }

    /** ⛓ seedling-checkpoint-resume — the resume's region load: the binding armed for the checkpoint's arrival, then the boot. */
    _landResume(resume, payload) {
        const effects = this.binding.onLoadRegion({ ...payload, arrivedFrom: resume.arrivedFrom ?? payload?.arrivedFrom ?? null,
            arrival: resume.arrival });
        let landing = null;
        let booted = null;
        for (const effect of effects) {
            if (effect.type !== 'teleport' || landing) { this.apply([effect]); continue; }
            landing = { level: effect.level, x: effect.x, y: effect.y };
            try { booted = resume.boot(landing); } catch (e) { booted = { ok: false, reason: `the boot threw: ${e?.message ?? e}` }; }
        }
        const events = booted?.ok ? this.syncEventsFromGame() : null;
        this.stats.checkpointResumes += 1;
        this.lastResume = {
            token: resume.token, region: resume.region, arrival: resume.arrival, landing,
            booted: booted ?? { ok: false, reason: 'the binding armed no arrival teleport (parked, or the game not reporting)' },
            pendingArrival: this.binding.pendingArrival ? { ...this.binding.pendingArrival } : null,
            events: events ? events.filter((e) => e.type === 'eventCollect').map((e) => e.location) : null,
            at: Date.now(),
        };
        if (!booted?.ok) this._warn(`[checkpoint] the resume into "${resume.region}" did NOT boot — ${this.lastResume.booted.reason}`);
        return this.lastResume;
    }

    /**
     * The region of ours that holds `spot` (a CONSTRUCTOR position, `new Game(level, x, y)`: the player's centre, which
     * a position read reports, is 8 px further). A level with sub-regions: the one under the centre, else the nearest
     * ring of tiles that holds any (a door's approach cell is crossing material, in none), when that ring agrees.
     * Otherwise the one region on that level. `{why}` when there is no single answer.
     */
    _regionAtSpot({ level, x, y }, procgen) {
        const map = this.binding.subRegions;
        if (levelHasSubRegions(map, level)) {
            const cx = x + PLAYER_CENTRE_PX;
            const cy = y + PLAYER_CENTRE_PX;
            const t = map.tileSize;
            for (let ring = 0; ring <= SPOT_SEARCH_TILES; ring += 1) {
                const hits = new Set();
                for (let dy = -ring; dy <= ring; dy += 1) {
                    for (let dx = -ring; dx <= ring; dx += 1) {
                        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
                        const sub = subRegionAt(map, level, cx + dx * t, cy + dy * t);
                        if (sub) hits.add(sub);
                    }
                }
                if (hits.size === 1) return [...hits][0];
                if (hits.size > 1) {
                    return { why: `level ${level} (${x}, ${y}) is between sub-regions (${[...hits].sort().join(', ')})` };
                }
            }
            return { why: `level ${level} (${x}, ${y}) stands in no sub-region (a wall, or a pocket no region holds)` };
        }
        const warehouse = procgen?.getWarehouse?.() ?? null;
        const found = [];
        for (const [name, entry] of warehouse?.entries?.() ?? []) {
            if (this.substrateIds.has(entry?.substrate) && entry?.world?.level === level) found.push(name);
        }
        if (found.length === 1) return found[0];
        return { why: found.length === 0 ? `no Seedling region of this preset is level ${level}`
            : `level ${level} is ${found.length} regions (${found.join(', ')}) and has no partition to tell them apart` };
    }

    /**
     * ⛓⛓ **LOOP-MODE RESTART — THE FALLBACK** (⚖ the user, 2026-10-06: *"The start region should always be menu, not a
     * Seedling region. But we can go ahead and set up code to handle the case where it is a Seedling region, if that
     * would be cheap and safe to implement."*).
     *
     * With the declared start = `Menu` (every committed preset) loops itself moves the player to the start region
     * before this event, marked as the start arrival, so the binding teleports to `seedlingStartSpawn` — and this
     * DECLINES (silently, `why: null`: nothing is wrong). The queue's own `Menu` → start hop sends no second teleport
     * while the player still stands there (`_startHopAnswered`). When the declared start is itself one of OUR rooms
     * there is no such hop: the queue's first action happens IN that room, wherever the player stood. Then the player is moved there with the reset's own shape (`fromReset`, `updatePath: false`) and
     * `restart: true`, which procgenPlayer marks `startHop` on a warehoused start — so the arrival is the binding's
     * start-hop arrival (§5.25's path: `seedlingStartSpawn`, `new Game(level, x, y)`, persistence untouched).
     *
     * Declined BY NAME: loop mode off; a new-rules reset (`paused: true` — the load re-takes the start itself); the
     * player not in one of our regions (another substrate's reset is not ours to move); the queue's first move
     * entering the start room itself (it teleports there — a second warp would be a double teleport). Mana stays the
     * loops'. A loop whose move Loops has sent already (`moved: true`, every new loop) is declined silently.
     * `{mana, moved?, paused?}` → the decision, kept on `lastLoopReset` for a gate.
     */
    handleLoopReset(payload) {
        const decide = (taken, why, extra = {}) => {
            this.lastLoopReset = { taken, why, ...extra, at: Date.now() };
            if (why) this._log(`[region atlas] loop reset: the Seedling player was NOT moved — ${why}`);
            return this.lastLoopReset;
        };
        const loop = this.getLoop() ?? null;
        if (payload?.paused === true) return decide(false, 'a new-rules reset (the load takes the start itself)');
        // Loops sent the player to the start for this very loop, as the start arrival: a second move would load it twice.
        if (payload?.moved === true) {
            this.lastLoopReset = { taken: false, why: null, moved: true, at: Date.now() };
            return this.lastLoopReset;
        }
        if (loop?.isLoopModeActive?.() !== true) return decide(false, 'loop mode is off');
        const procgen = this.getProcgen() ?? null;
        const start = restartTargetOf(loop.getStartRegions?.() ?? []);
        const substrate = start ? (procgen?.getRegionInfo?.(start)?.substrate ?? null) : null;
        if (!start || !this.substrateIds.has(substrate)) {
            // The hypothesis case (start = Menu): the replay's first move is the start hop, and its arrival teleports.
            this.lastLoopReset = { taken: false, why: null, start, substrate, at: Date.now() };
            return this.lastLoopReset;
        }
        const here = loop.getCurrentRegion?.() ?? null;
        const hereSubstrate = here ? (procgen?.getRegionInfo?.(here)?.substrate ?? null) : null;
        if (!this.substrateIds.has(hereSubstrate)) {
            return decide(false, `the player is in "${here}", not a Seedling region`, { start, substrate, here });
        }
        const first = (loop.getActionQueue?.() ?? [])[0] ?? null;
        if (first?.type === 'regionMove' && first.destinationRegion === start) {
            return decide(false, `the queue's first move enters "${start}" itself (its arrival teleports)`, { start, substrate, here });
        }
        const dispatcher = this.getDispatcher();
        if (!dispatcher?.publish) return decide(false, 'no dispatcher', { start, substrate, here });
        const stopped = this.stopBotWalks();
        // ⛓ RESTART HOLD — the same handshake as the Menu's Restart: the stopped engines watch for the hop's arrival
        // BEFORE the move queues it (its teleport is pushed at the start-hop load, `restartPushes` `at: 'start-hop'`).
        const watching = this.expectBotArrivals(substrate);
        dispatcher.publish('user:regionMove', {
            sourceRegion: here,
            targetRegion: start,
            exitName: null,
            fromReset: true,
            updatePath: false,
            restart: true,
            source: LOOP_RESET_MOVE_SOURCE,
        }, { initialTarget: 'bottom' });
        this.stats.loopResets += 1;
        return decide(true, null, { start, substrate, here, stoppedWalks: stopped, watching });
    }

    /** ⛓ RESTART — the set a randomized load delivered; `seedlingStartSpawn` reads its `start`. */
    setStartSet(set) {
        this.binding.setStartSet(set);
        return this;
    }

    /**
     * ANOTHER WORLD: the binding lets go of the old one's region (`letGo`). ⛔ Compared by the ROOMS, never by the load or its
     * source: the same world loaded again, rules reloaded in place and a Connect keep the game's rooms, and the player's place in them.
     */
    handleRawRulesLoaded(payload) {
        const was = this._roomsKey;
        this._roomsKey = this.roomsKeyOf(payload);
        if (was !== undefined && was !== this._roomsKey) this.binding.letGo();
    }

    handleLoadRegion(payload) {
        this.stats.loads += 1;
        if (this.delivery) {
            const gate = this.delivery.gateLoadRegion();
            if (gate.sent) this.stats.setDeliveries += 1;
            if (!gate.proceed) {
                this._warn('[ap placement] the AP level set did NOT mount, so this region load '
                    + `would run on the vanilla rooms — ${gate.why}`);
                return;
            }
        }
        // ⛓ seedling-checkpoint-resume — the resume's own load lands the checkpoint; ANY load ends a pending resume (a
        // move a gate swallowed must not leave one for a later ordinary arrival into that region).
        const resume = this._resume;
        this._resume = null;
        if (resume && resume.region === payload?.region_id) {
            this._toolSpot = null;
            this._landResume(resume, payload);
            return;
        }
        if (resume) {
            this.lastResume = { token: resume.token, region: resume.region, landing: null,
                booted: { ok: false, reason: `the region load was "${payload?.region_id ?? null}", not "${resume.region}"` }, at: Date.now() };
        }
        this.apply(this.binding.onLoadRegion(payload ?? {}, { readLive: () => this._livePosition() }));
        // ⛓ TELEPORT TOOL — the spot asked for, inside the level the arrival just entered.
        // ⛔ ANY load ends it: a move that produced no load (a gate swallowed it) must not leave a spot for a later
        // ordinary arrival into that region (a walk, a Restart) to land on. Only the move's own load lands it.
        const spot = this._toolSpot;
        this._toolSpot = null;
        if (spot && spot.region === payload?.region_id) {
            this._teleport(spot);
            this.pushQueuedTeleports();
        }
        // ⛓ WALK IDENTITY — a Restart's start hop reaches this load through the dispatcher, after the Restart's own
        // turn: the room was released (the bot walks' stop) and its teleport was queued just now — push it now.
        if (payload?.startHop && payload?.restart && this.pushQueuedTeleports()) this.stats.restartPushes.push({ at: 'start-hop' });
        if (!this._eventsSynced) this.syncEventsFromGame();
    }

    /**
     * ⛓ `payload` is `{substrate, componentType, label, regionId}` or **null**
     * (procgenPlayer publishes null when nothing is active) — and null parks,
     * which is the correct reading of "no substrate owns the player".
     *
     * ⛔ Compared on the SUBSTRATE id, not on `componentType`: `flashPanel` is
     * the component type of every flash-family entry, so a bounce region in the
     * same panel would read as ours.
     */
    handleActiveSubstrateChanged(payload) {
        const mine = this.substrateIds.has(payload?.substrate);
        const was = this.binding.active;
        const effects = this.binding.setActive(mine);
        if (was !== this.binding.active) this.stats[mine ? 'resumes' : 'parks'] += 1;
        /**
         * ⛓ T2b F3 — A PARK RELEASES THE GAME'S HELD KEYS. The door that parks
         * us fires mid-hold, and the key's release goes to whatever takes the
         * page's focus next, never to the game. The panel also releases on the
         * game's blur; this is the substrate-level twin, for a park that does
         * not move focus.
         */
        if (was && !this.binding.active) {
            try { this.getPanel()?.releaseHeldKeys?.('the flash substrate parked'); } catch { /* the panel may be mid-teardown */ }
        }
        this.apply(effects);
    }

    /**
     * ⛓ W7 — THE GLUE QUERY the seedling wasm playback asks before it HOLDS an
     * arrival (`wasmPlayback.arrivalHoldBlocker` reads it): a hold blocks every
     * world swap, this glue's redirects included (W0 i.11). `marks` = the
     * binding's swaps in flight (or the park), `queued` = teleports waiting in
     * the adapter's invoke queue, `pushedOn` = the begin record a pushed
     * teleport was stamped with (`WasmBridgeAdapter.lastInvocationPush`), `pushes` =
     * how many teleports were pushed so far (a held room's guard: a push after
     * the hold is a swap the hold would block), `toLevel` = the level the newest of those teleports goes to
     * (queued first, else the last pushed; null = none or unknown).
     * Read-only; a glue with no adapter answers an empty queue.
     */
    swapState() {
        const b = this.binding;
        const marks = [];
        if (!b.active) marks.push('parked');
        if (b.pendingArrival) marks.push(`arrival teleport to level ${b.pendingArrival.level}`);
        if (b.pendingBounce) marks.push(`bounce from level ${b.pendingBounce.level}`);
        if (b.pendingDeparture) marks.push(`external door to level ${b.pendingDeparture.level}`);
        const queued = (this.adapter?.invokeQueue ?? []).filter((i) => i?.invocation).length;
        return { marks, queued, pushedOn: this.adapter?.lastInvocationPush?.begin ?? null,
            pushes: this.adapter?.invocationPushes ?? 0,
            toLevel: (queued > 0 ? this.adapter?.queuedSwapLevel?.() : this.adapter?.lastInvocationPush?.level) ?? null };
    }

    /** ⛓ ARRIVAL JITTER — push the adapter's queued teleport(s) now (`WasmBridgeAdapter.pushNow`); false = none went. */
    pushQueuedTeleports() {
        return this.adapter?.pushNow?.() ?? false;
    }

    apply(effects) {
        for (const effect of effects ?? []) {
            switch (effect.type) {
                case 'teleport': this._teleport(effect); break;
                case 'regionMove': this._regionMove(effect); break;
                case 'locationCheck': this._locationCheck(effect); break;
                case 'apItemFound': this._itemFound(effect); break;
                case 'eventCollect': this._eventCollect(effect); break;
                case 'locked': this._doorLocked(effect); break;
                case 'bounce': this._bounce(effect); break;
                case 'warn': this._warn(effect.message); break;
                default: this._log(effect.message);
            }
        }
    }

    _teleport({ level, x, y, region }) {
        if (!this.adapter?.teleport) {
            this._warn(`[region atlas] no flash adapter to teleport into "${region}" — `
                + 'is the Flash Panel open and the game started?');
            return;
        }
        this.adapter.teleport({ level, x, y });
        this._pushArrival();
        this.stats.teleports += 1;
        this._log(`[region atlas] arrival in "${region}": teleport to level ${level} (${x}, ${y})`);
    }

    /** ⛓ FIXED RESTART DELAY — the adapter pushes the queued teleport now where its transport asks (the JS page). */
    _pushArrival() {
        try { if (this.adapter.pushArrival?.() === true) this.stats.arrivalPushes += 1; } catch { /* the timer still pushes it */ }
    }

    /**
     * ⛓ G4 — the refused door's answer, as a teleport through the same recipe
     * an arrival uses. The binding sends it only once the game's own swap has
     * landed (the swap is swallowed), and marks its echo.
     */
    _bounce({ level, x, y, exit, region }) {
        if (!this.adapter?.teleport) {
            this._warn(`[door gate] no flash adapter to bounce the player back into "${region}" — `
                + 'is the Flash Panel open and the game started?');
            return;
        }
        this.adapter.teleport({ level, x, y });
        this._pushArrival();
        this.stats.bounces += 1;
        this._log(`[door gate] back into "${region}" at "${exit}"'s approach: teleport to level ${level} (${x}, ${y})`);
    }

    /** ⛓ G4 — the sentence the refused door says, on the panel and on the bus. */
    _doorLocked({ sourceRegion, region, exit, exitId, needs, message, fallback }) {
        this.stats.doorsLocked += 1;
        // ⛓ G6 — a rule read off the room's payload (static data had no such exit) says so.
        const line = `[door gate] ${message}${fallback ? ` (${fallback})` : ''}`;
        if (typeof console !== 'undefined') console.info(line);
        this._panelLog(line, 'warn');
        try {
            this.eventBus?.publish?.(DOOR_LOCKED_EVENT,
                { sourceRegion, region, exit, exitId, needs: [...(needs ?? [])], message });
        } catch { /* a bus that refuses an unknown event is not a gate failure */ }
    }

    _regionMove({ sourceRegion, targetRegion, exitName, fromLevel, toLevel, logical = false, why = null }) {
        const dispatcher = this.getDispatcher();
        if (!dispatcher?.publish) {
            this._warn('[region atlas] no dispatcher — the boundary crossing was detected but not published');
            return;
        }
        dispatcher.publish('user:regionMove', {
            sourceRegion,
            targetRegion,
            exitName,
            source: 'seedlingRegionGlue',
            // ⛓ LOGICAL LINKS — additive: a move inside one level, no door crossed.
            ...(logical ? { logical: true } : {}),
        }, { initialTarget: 'bottom' });
        this.stats.regionMoves += 1;
        if (logical) {
            this.stats.logicalMoves += 1;
            this._log(`[region atlas] level ${fromLevel}: logical link "${exitName}" -> region "${targetRegion}"`
                + `${why ? ` (${why})` : ''}`);
            return;
        }
        this._log(`[region atlas] level ${fromLevel} -> ${toLevel}: crossing "${exitName}" `
            + `-> region "${targetRegion}"`);
    }

    /**
     * ⛓ THE SAME EVENT AND THE SAME DIALECT the adapter's own location path
     * publishes (`flashBridgeAdapter._dispatchLocationCheck`) — one AP
     * vocabulary, not a second one for placements.
     */
    _locationCheck({ location, ledgerId }) {
        const dispatcher = this.getDispatcher();
        if (!dispatcher?.publish) {
            this._warn(`[ap placement] no dispatcher — the check for "${location}" was detected `
                + 'but not published');
            return;
        }
        dispatcher.publish('user:locationCheck', {
            locationName: location,
            originator: 'FlashPanel',
            originalDOMEvent: false,
            reportedByGame: true, // the game's pendingCheck: physical, never logic-gated (client/core/checkGate.js)
        }, { initialTarget: 'bottom' });
        this.stats.locationChecks += 1;
        this._log(`[ap placement] checked "${location}" (${ledgerId})`);
    }

    /**
     * ⛓ OBSTACLE EVENTS — the game's flag for a game-state event is set: collect the event as a LOCAL event check
     * (`collectEvent`, the state manager's FORCED check with the location's event item: the game already did it) —
     * not `user:locationCheck`, which a connected client also applies locally for an ID-less location
     * (sdc-connected-events) but through the logic guard. Connected, the event item comes from the server-sent
     * document, whose event locations keep their items since sdc-connected-events.
     */
    _eventCollect({ location, eventId, level, tag, at }) {
        try {
            const r = this.collectEvent?.(location);
            if (r && typeof r.catch === 'function') r.catch((e) => this._warn(`[obstacle event] collecting "${location}" failed — ${e?.message ?? e}`));
        } catch (e) {
            this._warn(`[obstacle event] collecting "${location}" failed — ${e?.message ?? e}`);
            return;
        }
        this.stats.eventsCollected += 1;
        if (at === 'rederive') {
            this._log(`[obstacle event] re-applied after a reset (the game's flag {${level},${tag}} or this session's record) — `
                + `"${location}" (${eventId ?? 'no event_id'})`);
            return;
        }
        this._log(`[obstacle event] the game's flag {${level},${tag}} is set (${at === 'load' ? 'at load' : 'live'}) — `
            + `collected "${location}" (${eventId ?? 'no event_id'})`);
    }

    /** *"found X for Player Y"* — the panel readout, off the placement table. */
    _itemFound({ location, item, player, forSelf }) {
        this.stats.itemsFound += 1;
        const who = forSelf ? 'you' : `Player ${player}`;
        const line = `[ap placement] found ${item} for ${who} at "${location}"`;
        this._log(line);
        try {
            this.eventBus?.publish?.(AP_ITEM_FOUND_EVENT,
                { location, item, player, forSelf, message: line });
        } catch { /* a bus that refuses an unknown event is not a check failure */ }
    }

    _warn(message) {
        this.stats.warnings += 1;
        // Loud on BOTH surfaces: the console is where a developer looks, the
        // panel log is where the person actually playing looks.
        if (typeof console !== 'undefined') console.warn(message);
        if (typeof window !== 'undefined' && window.logger?.warn) {
            window.logger.warn('flashPanelSeedlingGlue', message);
        }
        this._panelLog(message, 'error');
    }

    _log(message) {
        if (!message) return;
        this._panelLog(message);
    }

    _panelLog(message, cls) {
        try {
            this.getPanel()?._panelLog?.(message, cls);
        } catch { /* the panel may be mid-teardown */ }
    }
}
