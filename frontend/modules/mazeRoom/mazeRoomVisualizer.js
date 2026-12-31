/**
 * Maze playthrough visualizer — drives an automated tile-walk
 * through the loaded maze region, surfacing each step's outcome
 * (move, pickup, exit-cross, blocked) with rule-evaluation context
 * when blocked.
 *
 * Owns:
 *   - PlaybackClock (Phase 1.2)
 *   - Per-region simulated state: player position, inventory,
 *     checkedLocations. Where Archipelago decides (`apState`), the
 *     inventory is Archipelago's and a pickup adds nothing to it;
 *     on its own, the cell's item counts. Either way the
 *     visualizer publishes `playback:snapshotUpdated` (Phase 1.1)
 *     for opt-in subscribers, NOT `stateManager:snapshotUpdated`.
 *   - A target source: for v1, the alphabetically-first
 *     uncollected item / unvisited exit in the current region.
 *     v1.1 will swap this for `pickNextTarget` from the forward
 *     simulator (or sphere-log replay when one is loaded).
 *
 * See docs/json/developer/procgen/playback-and-debugging.md.
 */

import {
    INPUT_N, INPUT_S, INPUT_E, INPUT_W,
    step,
    detectStepEvents,
    getObstacle,
    getExitAt,
    isFloor,
    createState,
    sharedWorldCrossing,
    sharedWorldOwnerAt,
    whyBlocked,
} from './mazeRoomEngine.js';
import { PlaybackClock } from '../shared/playbackClock.js';
import { findPath, stepsToInputs, planOffAndOn, plansByStates, stateWalkPlanner, planToExit, planToStep, DIRECT_WALK_STATES, EXIT_WALK_STATES, WHOLE_WALK_STATES } from './mazeAutopather.js';
import { obstacleEventsOpened } from './mazeObstacleEvents.js';
import { RomWalk } from './mazeRomWalk.js';
import { stepsOnAnother, wayTowardsCheck } from './mazeWalkGoals.js';
import { isOtherPlayersItemId, placedItemName } from '../procgenCore/placedMazeItems.js';

const STEP_DELTAS = {
    [INPUT_N]: { dx: 0,  dy: -1 },
    [INPUT_S]: { dx: 0,  dy: 1 },
    [INPUT_E]: { dx: 1,  dy: 0 },
    [INPUT_W]: { dx: -1, dy: 0 },
};

const DEFAULT_RATE_HZ = 4;

/** So many steps the direct way into the next part of a level may be longer (⚖ the maintainer 2026-12-30, d88f2199). */
const DIRECT_WAY_LONGER = 4;
/** Why a walk out by the exit the player stands on stops (⚖ the maintainer 2026-12-22); the Bot's status line ends with it. */
export const CANT_STEP_OFF = "the player stands on that exit and can't step off it and on again.";

/** The exit gate's answer when nothing refuses the exit, but the walk ends in front of it: the next walk may take it (`takeLeftExit`). */
export const EXIT_LEFT = 'left for the next walk';

// The fields of an engine state that stay the walker's own; every other one is the ROOM's (cell, facing, blocks, …), a
// field the engine gains later included.
const WALKER_OWN_FIELDS = ['turn', 'inventory'];

/** The room's part of an engine state as text, to compare two by value. */
export function roomKeyOf(state) {
    const plain = (k, v) => {
        if (v instanceof Map) return [...v].sort();
        if (v instanceof Set) return [...v].sort();
        return v && typeof v === 'object' && !Array.isArray(v)
            ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;
    };
    return JSON.stringify(Object.fromEntries(Object.entries(state).filter(([k]) => !WALKER_OWN_FIELDS.includes(k))), plain);
}

/** A deep copy of the room's part of an engine state. */
export function roomPartOf(state) {
    return structuredClone(Object.fromEntries(Object.entries(state).filter(([k]) => !WALKER_OWN_FIELDS.includes(k))));
}

export class MazeRoomVisualizer {
    constructor({
        eventBus = null, onStateChange = null, onExitCross = null, onLocationCheck = null,
        // X1: symmetric to _onLocationCheck but for the two consumable
        // tile types, which are NOT AP locations and so must never go
        // through the locationCheck path.
        onConsumableGrant = null, onManaGrant = null,
        // ⛓ SHARED LEVEL WORLD: called with `{boundary, sourceRegion,
        // targetRegion, exitName}` when a walk steps onto a cell another AP
        // region of the same level world owns. The walk does NOT pause — the
        // world, and so the walk's state, is the same on both sides.
        onRegionCross = null,
        // The loop-mode gate of that crossing, asked BEFORE the step: `true`,
        // or the reason it is refused (the walk then stops where it stands).
        crossGate = null,
        // The same for an EXIT: `() => ask | null`, where `ask(exit, regionId)` answers `true` or the reason. Null: nothing
        // can refuse an exit now (loop mode off, or the loop queue drives this walk).
        exitGate = null,
        // OBSTACLE EVENTS: called with (world, stateBefore, stateAfter) right after every accepted step, BEFORE the
        // region-cross / exit / pickup callbacks, so what the step opened is reported before the room is left.
        onStep = null,
        // OBSTACLE MEMORY: the state a room starts in; the panel's has the remembered obstacles already open.
        freshState = createState,
        // ARCHIPELAGO DECIDES: `() => {inventory, checked}` (its latest word) or null when nobody does. While it answers,
        // the walker's inventory is that one, and `onApSnapshot()` must be called each time it changes.
        apState = null,
        // HAND PLAY: called before anything that plans or moves. The panel hands over the room (`adoptRoomState`) when the
        // player changed it by hand since this walker last spoke, and answers true.
        takeHandPlay = null,
        // THE NES VIEW: `() => the view | null`. While it answers one, the ROM makes the steps (`mazeRomWalk.js`).
        romDrive = null,
        // True while the host may still build a console for that view, or give the view up: a walk waits meanwhile.
        romComing = null,
        // Called with (roomState, regionId) when the ROM's room was another one than this walker's, and is taken over.
        onRoomRead = null,
        // An Instant walk is run through this: the host draws once, at its end.
        drawOnce = (run) => run(),
    } = {}) {
        this._drawOnce = drawOnce;
        this._romDrive = romDrive;
        this._romComing = romComing;
        this._onRoomRead = onRoomRead;
        this._romWalk = new RomWalk(this);
        this._room = {}; // another object after every load, restart and reset
        this._takeHandPlay = takeHandPlay;
        this._apState = apState;
        // Checks this walker sent that Archipelago has not answered yet, oldest first.
        this._openChecks = new Set();
        // Null, or what waits for Archipelago's next word: `{resume?, ended?, instant?}` (`waitForAp`).
        this._waiting = null;
        // Null, or `{onStill}`: the walk is held (`hold`), goal and plan kept.
        this._held = null;
        this._freshState = freshState;
        this._eventBus = eventBus;
        this._onRegionCross = onRegionCross;
        this._crossGate = crossGate;
        this._exitGate = exitGate;
        this._onStep = onStep;
        this._onStateChange = onStateChange;
        // Called when the visualizer steps onto an exit tile that has
        // a targetRegion. Caller (the panel) translates this into a
        // user:regionMove dispatcher publish so the procgen player
        // loads the next region — same flow as keyboard exit-cross.
        // The visualizer pauses its clock until setWorld arrives with
        // the new region; see _awaitingRegionLoad below.
        this._onExitCross = onExitCross;
        // Symmetric to _onExitCross but for pickups: called when the
        // visualizer steps onto an item tile and the item has a
        // locationName. The panel converts this into a
        // user:locationCheck dispatcher publish — without it, bot-
        // driven pickups never reach stateManager (which means the
        // bot's onLocationCheck handler never fires either, and the
        // bot's queue cursor stalls). Keyboard play handles this
        // through _publishPlaybackEvents in the panel; the visualizer
        // ticks bypass that path so this callback is the bot-mode
        // equivalent.
        this._onLocationCheck = onLocationCheck;
        this._clock = new PlaybackClock({ onTick: () => this._tick() });
        this._world = null;
        this._regionId = null;
        // Cross-region pause: set when an exit_cross event with a
        // targetRegion fires and onExitCross was called. Cleared by
        // setWorld when the new region's world arrives. While true,
        // _tick early-returns so the visualizer doesn't keep ticking
        // (and accidentally hit "no targets → completed") during the
        // async region-load gap.
        this._awaitingRegionLoad = false;

        this._state = null;            // { player_pos: {x,y}, turn }
        // Map<itemId, count>, never a Set. Counts are load-bearing: a
        // `Has(item, count: 2)` gate opens at one copy if the shape collapses,
        // and the planner and the renderer would then disagree with the
        // engine. One shape, one evaluator, both paths — see setInventory.
        this._inventory = new Map();
        // Forwarded to isObstacleCleared by BOTH the tile planner and step(),
        // so a rule-typed gate is judged the same way whichever path moves the
        // player. Null = fall back to the procgen-local subset evaluator.
        this._clearanceOpts = null;
        this._checkedLocations = new Set(); // Set<locationName>
        this._visitedItemPositions = new Set(); // Set<"region|x,y"> picked up
        this._visitedExits = new Set(); // Set<exit_id> already crossed
        // X1 consumable tiles. Keyed by REGION + posKey rather than by
        // AP location name, because these tiles deliberately have no
        // location name to hang off stateManager's checkedLocations
        // (D10). Region-qualified so the same coordinates in two regions
        // stay independent: the set survives cross-region continuations.
        //
        // Cleared wholesale on a loop reset (X1-R1: collected tiles are
        // always available again in the next loop). Outside loop mode
        // nothing clears it, which is exactly the ruled one-shot-per-
        // world behaviour — non-loop worlds have no resets by
        // construction.
        this._collectedConsumables = new Set(); // Set<"region|x,y">
        this._loop = 0; // counts the loop resets
        this._brokenOff = false; // `breakOff` ends the Instant under way
        this._onConsumableGrant = onConsumableGrant ?? null;
        this._onManaGrant = onManaGrant ?? null;
        this._target = null;           // { x, y, kind, name }
        this._plan = [];               // remaining inputs to reach target
        this._planIdx = 0;
        this._log = [];                // step entries
        this._completed = false;
        this._stuck = false;
        // When an outer controller (e.g. the playback bot) is driving
        // via walkToTile, we suppress the greedy _pickAndPlan fallback
        // so the visualizer sits idle between legs instead of wandering
        // off to whatever's alphabetically next. Cleared on
        // reset/freshStart and by `pickOwnGoals`; intentionally persists across setWorld
        // continuations so a cross-region bot run stays in control.
        this._externallyControlled = false;
        this._leftExitAt = null; // this walker's state on an exit it reached and left (`EXIT_LEFT`)
        // Who started the walk under way, as its start said (`by`): 'bot', or null for the player or nobody.
        this._startedBy = null;
    }

    /**
     * Adopt a new region's world. By default preserves play state
     * (inventory, checkedLocations, log, running clock) so a
     * cross-region playthrough triggered by an exit-cross can
     * continue seamlessly. Pass `freshStart: true` (or call
     * `freshStart()`) when starting from scratch — e.g., the panel's
     * Generate button.
     *
     * `spawnAt` overrides the default entrance-tile spawn. The panel
     * uses this on cross-region transitions: arrivedFrom resolves to
     * an exit tile that isn't the geometric-center entrance, and we
     * need both the panel's state and the visualizer's state to land
     * there. Without it, the visualizer notifies the panel back with
     * world.entrance and the arrival position is silently clobbered.
     */
    /**
     * ⛓ SHARED LEVEL WORLD: the player crossed into another AP region of the
     * SAME world. Only the region changes — no state reset, no notify (the
     * panel is the one telling us).
     */
    setRegion(regionId) {
        this._regionId = regionId ?? null;
    }

    /**
     * Take over the room as `roomState` (an engine state of the SAME world object) has it, and the region: every field
     * but the walker's own turn count and inventory, copied. Only that: no report, event or log row, and a walk's plan
     * and target stay (a caller whose room no longer fits them ends or replans the walk). False, and nothing done,
     * without a state on either side or on another world.
     */
    adoptRoomState(world, regionId, roomState) {
        if (!this._state || !roomState || world !== this._world) return false;
        const own = Object.fromEntries(WALKER_OWN_FIELDS.filter((k) => k in this._state).map((k) => [k, this._state[k]]));
        this._state = { ...roomPartOf(roomState), ...own };
        this._regionId = regionId ?? null;
        return true;
    }

    /**
     * Reset Player: this visit starts over at `at`, in `regionId`, on a fresh level. The walk's
     * plan is dropped (the caller sets a new one going); the log, the inventory, the checks, the clock and a wait for
     * Archipelago stay.
     */
    restartAt(regionId, at) {
        this._room = {};
        this._regionId = regionId ?? null;
        this._state = this._world ? this._freshState(this._world, this._regionId) : null;
        if (this._state) this._state.player_pos = { x: at.x, y: at.y };
        this._target = null;
        this._plan = [];
        this._planIdx = 0;
        this._completed = false;
        this._stuck = false;
    }

    /** The AP region the visualizer's world is bound to (null with no world). */
    get regionId() {
        return this._regionId;
    }

    /** The room's part of this walker's state, copied; null without a state. */
    getRoomState() {
        return this._state ? roomPartOf(this._state) : null;
    }

    /**
     * Go on from what the player did by hand. The plan was made for the old place, so it goes; the target stays, and the
     * next tick plans to it again. "Stuck" was about the old room.
     */
    _catchUp() {
        const rom = this._romDrive?.() ?? null;
        if (rom) { this._romWalk.look(rom); return; }
        if (!this._takeHandPlay?.()) return;
        this._plan = [];
        this._planIdx = 0;
        this._stuck = false;
    }

    setWorld(world, regionId, { freshStart = false, spawnAt = null } = {}) {
        const same = this._world === world && this._regionId === regionId;
        this._room = {};
        this._world = world ?? null;
        this._regionId = regionId ?? null;
        this._endWaiting();
        // `_openChecks` stays: the answer to a check from the room before may be the key to a door in this one.
        if (freshStart && !same) {
            this.reset({ silent: false });
            return;
        }

        // Continuation: keep inventory + checkedLocations + visited
        // sets + log; reset position to new entrance and clear the
        // pending region-load gate. The room is always new, also when it is the one the walker was in (⚖ the maintainer
        // 2026-12-21); there the turn count goes on, or a loop block would pay for the load as a wait. If the clock was running, it
        // keeps ticking — the next tick re-plans against the new
        // world and (usually) finds a new target there.
        const turn = same ? this._state?.turn : undefined;
        this._state = this._world ? this._freshState(this._world, this._regionId) : null;
        if (this._state && turn !== undefined) this._state.turn = turn;
        if (this._state && spawnAt) {
            this._state.player_pos = { x: spawnAt.x, y: spawnAt.y };
        }
        this._target = null;
        this._plan = [];
        this._planIdx = 0;
        this._completed = false;
        this._stuck = false;
        this._awaitingRegionLoad = false;
        if (!same) this._publishSnapshot();
        this._notifyChange();
    }

    /**
     * Full reset entry point — clears everything including inventory.
     * Used by the Playback Bot's controller and by panel-Generate
     * (where we want a clean session). The playback bar's ↺ is
     * `forgetPlayed`, which leaves the room and the player alone.
     */
    freshStart() {
        this.reset({ silent: false });
    }

    reset({ silent = false } = {}) {
        this._room = {};
        this._halt();
        this._endWaiting();
        this._openChecks.clear();
        this._state = this._world ? this._freshState(this._world, this._regionId) : null;
        this._inventory = new Map();
        this.takeApInventory();
        this._checkedLocations = new Set();
        this._visitedItemPositions = new Set();
        this._visitedExits = new Set();
        // X1: a full reset starts a clean session, so collected
        // consumable / mana tiles come back too — same reasoning as
        // _checkedLocations above. Without this the set would leak
        // across preset loads (the panel instance outlives them),
        // silently suppressing grants in a freshly loaded world.
        this._collectedConsumables = new Set();
        this._target = null;
        this._plan = [];
        this._planIdx = 0;
        this._log = [];
        this._completed = false;
        this._stuck = false;
        this._awaitingRegionLoad = false;
        this._externallyControlled = false;
        this._publishSnapshot();
        if (!silent) this._notifyChange();
    }

    /**
     * The playback bar's ↺ (⚖ the maintainer 2026-12-26): forget which exits were used, whether the walk was done or stuck, and
     * the log, so ▶ plays the room from where the player stands. The room, the player, the checks made, the inventory and the
     * mana tiles taken stay. So does a goal somebody else gave, unless the walk was stuck on it: a paused walk still goes on.
     */
    forgetPlayed() {
        if (this._stuck || !this._externallyControlled) {
            this._target = null;
            this._plan = [];
            this._planIdx = 0;
        }
        this._visitedItemPositions = new Set();
        this._visitedExits = new Set();
        this._log = [];
        this._completed = false;
        this._stuck = false;
        this._notifyChange();
    }

    /** Other rules are loaded: the checks made were another world's. */
    forgetChecks() { this._checkedLocations = new Set(); }

    /** The clock stops and the walk is nobody's any more: every new start says who it is for (`by`). */
    _halt() {
        this._clock.stop();
        this._startedBy = null;
        this.unhold();
        this._romWalk.halt();
    }

    /**
     * Loops is paused: the walk stands after the step under way, with its goal, its plan and what it waits for. `onStill` is
     * called once it stands: at once in the JS view, after the ROM's answer in the NES view, whose pad it keeps.
     */
    hold(onStill) {
        this._clock.stop();
        this._held = { onStill };
        this._romWalk.hold();
        this._notifyChange();
    }

    /** The held walk goes on, at the speed it had. */
    goOn() {
        this._held = null;
        this.play(this._clock.getRate(), { by: this._startedBy });
    }

    isHeld() { return this._held !== null; }

    /** It is held no more, and stands: whoever ends the walk goes on from there. */
    unhold() {
        const held = this._held;
        this._held = null;
        held?.onStill?.();
    }

    /** Who started the walk under way: 'bot', or null. */
    startedBy() { return this._startedBy; }

    play(rateHz = DEFAULT_RATE_HZ, { by = null } = {}) {
        this._romWalk.startOver();
        this._catchUp();
        if (this._completed || this._stuck) return;
        this._startedBy = by;
        if (this._waiting) this._waiting.instant = false;
        this._clock.start(rateHz);
        this._notifyChange();
    }

    stop() {
        this._halt();
        this._endWaiting();
        this._notifyChange();
    }

    /** The walk pauses where it is, on Instant too: a hazard caught the player. The next command goes on. */
    breakOff() {
        this._brokenOff = true;
        this.stop();
    }

    /** Stop, and the walk is over: no goal and no plan stay that a later load or press could take up again. */
    endWalk() {
        this._target = null;
        this._plan = [];
        this._planIdx = 0;
        this.stop();
    }

    /**
     * The walker chooses where to go again, after somebody else did (`walkToTile`): their goal and plan go, and so does a
     * "stuck" they left. Its own "stuck" and "Done." stay.
     */
    pickOwnGoals() {
        if (!this._externallyControlled) return;
        this._externallyControlled = false;
        this._target = null;
        this._plan = [];
        this._planIdx = 0;
        this._stuck = false;
    }

    /** "Done." was about the walker's own goals: somebody else has one more (the Explore button). */
    leaveDone() {
        this._completed = false;
    }

    /** The other way round: whoever the walker walks for tells it where to go next. True when that is new. */
    awaitGoal() {
        if (this._externallyControlled || this._stuck || this._completed) return false;
        this._externallyControlled = true;
        this.endWalk();
        return true;
    }

    step({ by = null } = {}) {
        // Single-step regardless of clock state.
        this._romWalk.startOver();
        this._startedBy = by;
        this._tick();
    }

    setRate(rateHz) {
        this._clock.setRate(rateHz);
    }

    instant(opts) { this._drawOnce(() => this._instantNow(opts)); }

    _instantNow({ by = null } = {}) {
        this._romWalk.startOver();
        this._catchUp();
        if (this._completed || this._stuck) return;
        this._startedBy = by;
        this._brokenOff = false;
        const SAFETY = 5000;
        let i = 0;
        const wasRunning = this._clock.isRunning();
        if (wasRunning) this._clock.stop();
        const rom = this._romDrive?.() ?? null;
        if (rom) this._romWalk.instant(rom);
        else while (!this._completed && !this._stuck && !this._waiting && !this._brokenOff && i++ < SAFETY) {
            this._tick();
        }
        // It goes on, at once, when Archipelago answers.
        if (this._waiting) this._waiting.instant = true;
        this._notifyChange();
    }

    /**
     * Replace the visualizer's internal inventory with an externally
     * supplied set (typically stateManager's snapshot inventory in
     * playback mode). Used by the panel before issuing a walkToTile
     * so the tile pathfinder + step's obstacle checks evaluate against
     * the same inventory the renderer is already showing — without
     * this, starting items live in stateManager but not in the
     * visualizer, and gated exits look passable on screen yet the
     * pathfinder refuses to plan through them.
     */
    setInventory(inventory) {
        if (inventory instanceof Map) {
            this._inventory = new Map(inventory);
        } else if (inventory instanceof Set
            || (inventory && typeof inventory[Symbol.iterator] === 'function')) {
            // A count-collapsed source (a Set, or an array of ids). Every id
            // counts once — the best that shape can say.
            this._inventory = new Map();
            for (const id of inventory) {
                this._inventory.set(id, (this._inventory.get(id) ?? 0) + 1);
            }
        } else if (inventory && typeof inventory === 'object') {
            this._inventory = new Map(Object.entries(inventory));
        }
    }

    /** Hold what Archipelago says is held. False when nobody decides (the walker then keeps its own). */
    takeApInventory() {
        const ap = this._apState?.() ?? null;
        if (!ap) return false;
        this.setInventory(ap.inventory);
        return true;
    }

    /**
     * Archipelago spoke: take its inventory, and go on if the walk was waiting for it. A snapshot answers the open checks
     * it holds, or else the oldest one (refused), so no refusal leaves the walk waiting. A walk that is "Done." does not
     * start again by itself: new items only lift the "Done.", and the player presses.
     */
    onApSnapshot() {
        const before = this._inventory;
        if (!this.takeApInventory()) return;
        const { checked } = this._apState();
        const accepted = [...this._openChecks].filter((name) => checked?.has(name));
        for (const name of accepted.length > 0 ? accepted : [...this._openChecks].slice(0, 1)) this._openChecks.delete(name);
        if (this._waiting) {
            this._goOn();
        } else if (this._completed && !sameCounts(before, this._inventory)) {
            this._completed = false;
            this._notifyChange();
        }
    }

    /** The waiting is over: plan again, and walk on the way the player (or the bot) had it walk. */
    _goOn() {
        const { resume, instant } = this._waiting;
        this._waiting = null;
        resume?.();
        if (instant && !this.isHeld()) this.instant({ by: this._startedBy });
        else this._notifyChange();
    }

    /** No answer to this check will come any more: a waiting walk plans again without it. */
    settleCheck(name) {
        if (this._openChecks.delete(name) && this._waiting) this._goOn();
    }

    /** The same for every open check (the connection to the server is gone). */
    settleAllChecks() {
        for (const name of [...this._openChecks]) this.settleCheck(name);
    }

    /** True while a check this walker sent has no answer from Archipelago: what is out of reach now may open with it. */
    hasOpenCheck() { return this._openChecks.size > 0; }

    /**
     * Wait for Archipelago's next word. `resume` is called with it; `ended` instead when Stop, Reset or leaving the room
     * ends the waiting first. With neither, the walker just picks its next target.
     */
    waitForAp({ resume = null, ended = null } = {}) {
        this._waiting = { resume, ended, instant: false };
        this._notifyChange();
    }

    _endWaiting() {
        const waiting = this._waiting;
        this._waiting = null;
        waiting?.ended?.();
    }

    /**
     * OBSTACLE EVENTS: the panel collected an event, so the walk in flight holds it.
     */
    noteHeldEvent(name) {
        if (!this._inventory.has(name)) this._inventory.set(name, 1);
    }

    /**
     * Install the clearance-options bag (typically
     * `{ evaluateRule: <stateManager-backed Rule Builder evaluator> }`) used
     * for `clear_set_type: 'rule'` obstacles.
     *
     * The panel's keyboard / queue path has always passed this to `step`; the
     * walkTo path planned and stepped WITHOUT it, so the two disagreed on
     * every rule the local subset evaluator cannot express. Setting it here
     * makes _planTilePath and _tick use the caller's evaluator too.
     */
    setClearanceOpts(opts) {
        this._clearanceOpts = opts ?? null;
    }

    /** THE NES VIEW: have the ROM's room here before somebody plans from it. Nothing in the JS view. */
    lookAtRom() {
        const rom = this._romDrive?.() ?? null;
        if (rom) this._romWalk.look(rom);
    }

    /**
     * THE NES VIEW: a console was built, or the panel has given up building one. A walk that waited for it begins: on the
     * ROM, on the JS engine when the view is JS again; with no console in the NES view it ends and says why.
     */
    consoleBuilt() {
        const rom = this._romDrive?.() ?? null;
        if (!this._romWalk.comes(rom)) this._romWalk.consoleBuilt(rom);
    }

    /** THE NES VIEW: a step is being made on the ROM, or waits for it: a single Step too, with no clock running. */
    isPlayingRom() { return this._romWalk.isBusy(); }

    /** THE NES VIEW: the ROM has not answered the step under way yet. */
    isMidStep() { return this._romWalk.flight !== null; }

    /** The queue that drove the walks here goes on no more, or Loop mode is off (⚖ the maintainer 2026-12-27, 3e27abec). */
    noneFollows() { if (!this._target) this._romWalk.rest({ over: true }); }

    isRunning() { return this._clock.isRunning(); }
    isCompleted() { return this._completed; }
    isStuck() { return this._stuck; }
    isWaiting() { return this._waiting !== null; }
    /**
     * Is a walk under way? It waits for Archipelago, or the clock runs and there is somewhere to go: a goal, or the walker
     * picks its own. Not between two presses of Step, and not once the walker is out through an exit.
     */
    isWalking() {
        if (this._awaitingRegionLoad) return false;
        if (this._waiting) return true;
        return this._clock.isRunning() && (!!this._target || !this._externallyControlled);
    }
    /** True from the step out through an exit until a room is loaded. */
    isAwaitingRegionLoad() { return this._awaitingRegionLoad; }
    isExternallyControlled() { return this._externallyControlled; }

    /**
     * External-controller entry point: aim the visualizer at a specific
     * tile, planning a tile-level path through the current world's
     * walls and inventory-cleared obstacles. Bypasses _enumerateTargets
     * so the controller (the playback bot) decides what's next without
     * fighting the greedy fallback.
     *
     * Side effects:
     *   - Sets _externallyControlled so subsequent ticks won't fall
     *     back to greedy enumeration when this leg completes.
     *   - Does NOT start the clock — the caller is expected to issue
     *     play()/step() separately. Lets the bot pre-stage the next
     *     leg without unintended ticks.
     *
     * No-op when the world or state isn't ready (silent return), or
     * when (x, y) equals the current position (target cleared so the
     * caller's "we're already there" check sees a null target), except
     * on an exit: that walk steps off and on again (`planOffAndOn`). Sets
     * _stuck when the tile is unreachable under the current inventory.
     *
     * `again()`: for a goal of more than one cell, the cell to go to when the walk is planned anew (null: the same cell).
     * `inputs`: the walk itself, planned from here (`wayToOpen`, `directInto`); it may end on the cell it began on.
     */
    walkToTile({ x, y, name = null, by = null, again = null, inputs = null } = {}) {
        this._externallyControlled = true;
        this._startedBy = by;
        this._again = again;
        if (!this._world || !this._state) return;
        const plannedFrom = this._state;
        this._catchUp();
        if (this._state !== plannedFrom) inputs = null; // the player was moved since they were planned
        this._endWaiting();
        // "Stuck" was about the last walk: a new one plans again (and is stuck again when the level still refuses it).
        this._stuck = false;
        this._noWay = null;
        if (this._romDrive?.() && !this._romWalk.knowsRoom()) {
            // The ROM is on its way somewhere: the goal stays, and the next tick plans to it from the room as it is then.
            this._target = { x, y, kind: 'walkTo', name };
            this._plan = [];
            this._planIdx = 0;
            this._notifyChange();
            return;
        }
        if (inputs) {
            this._takePlan({ x, y, name, by }, inputs, '');
            return;
        }
        if (x === this._state.player_pos.x && y === this._state.player_pos.y) {
            // Already on the target tile. Two cases:
            //   - It's a regular floor / location tile: nothing to do.
            //     Clear the target so the caller's "we're already
            //     there" check sees null and moves on.
            //   - It's an exit tile with a targetRegion: the caller
            //     (typically the bot) wants us to *cross*. The procgen
            //     pipeline mirrors back-exit tiles to the entrance, so
            //     this happens every time somebody leaves a region the
            //     way they came. An exit is taken by stepping onto it,
            //     so the walk is one step off and one back on, as by
            //     hand: ordinary planned steps, and the target stays
            //     until the exit is taken. Where the player can't do
            //     that, the walk is stuck and says so.
            const exit = getExitAt(this._world, x, y);
            if (exit?.targetRegion && this._onExitCross) {
                const verdict = this._exitGate?.()?.(exit, this._regionId) ?? true;
                if (verdict !== true) {
                    this._stopGated(null, { x, y }, { x, y }, exit.targetRegion, verdict);
                    this._notifyChange();
                    return;
                }
                this._searchGaveUp = false;
                this._takePlan({ x, y, name, by }, this._offAndOn(), CANT_STEP_OFF);
                return;
            }
            this._target = null;
            this._plan = [];
            this._planIdx = 0;
            this._notifyChange();
            return;
        }
        this._takePlan({ x, y, name, by }, this._planTilePath({ x, y, kind: 'walkTo', name }),
            `walkToTile: no path from (${this._state.player_pos.x},${this._state.player_pos.y}) to (${x},${y}) under current inventory.`);
    }

    /**
     * Take the exit on (x, y) that the last step reached and left (`EXIT_LEFT`), without another step. False, and nothing done,
     * unless the player has stood there since.
     */
    takeLeftExit({ x, y }) {
        if (!this._state || !this._leftExitAt) return false;
        this._catchUp();
        // a ROM has the player beside the exit, and makes that step
        const left = !this._romDrive?.() && this._leftExitAt === this._state && this._state.player_pos.x === x && this._state.player_pos.y === y;
        this._leftExitAt = null;
        const exit = left ? getExitAt(this._world, x, y) : null;
        if (!exit?.targetRegion) return false;
        this._handleEvent({ type: 'exit_cross', exit_id: exit.exit_id, position: { x, y } });
        this._notifyChange();
        return true;
    }

    /**
     * Is there a walk from here to (x, y) now, by the search `walkToTile` makes, but over `WHOLE_WALK_STATES` states at
     * most? Nothing is begun. A guess (`capped`) is none. A yes is always the walk `walkToTile` makes from here: both search in the same
     * order and take the first way found, and `walkToTile`'s limit is the higher one. The plan is kept for it (`_keepWay`).
     */
    hasWayTo({ x, y }) {
        if (!this._world || !this._state) return false;
        this._catchUp();
        const way = this._findWay({ x, y }, this._stateWalkPlanner(WHOLE_WALK_STATES));
        if (!way || way.capped) return false;
        this._keepWay({ x, y }, way.inputs);
        return true;
    }

    /**
     * Where the walk to the check `name` steps into the part `region` of this level (`wayTowardsCheck`), or null; over
     * `WHOLE_WALK_STATES` states at most, and only where walks are planned over states. Nothing is begun; its steps are kept for a
     * `walkToTile` in this turn, because other steps to the same cell can leave the check out of reach.
     */
    wayTowards(region, name) {
        if (!this._world || !this._state) return null;
        this._catchUp();
        const plan = this._stateWalkPlanner(WHOLE_WALK_STATES);
        const way = plan && wayTowardsCheck(this._world, this._state, region, name, plan, {
            inventory: this._inventory, clearanceOpts: this._clearanceOpts ?? undefined,
        });
        if (way) this._keepWay(way, way.inputs);
        return way;
    }

    /**
     * The walk whose last step opens the obstacle of the event `name`, `{x, y, inputs}`, where its own cell `cell` can't be walked to
     * (Seedling's Level 101, a pole struck over a pit; `cell` null: not looked for). Null: `cell` is the way, or there is none.
     * Nothing is begun (the way to `cell` is kept for a `walkToTile` in this turn), and nothing is opened: what opens an obstacle is the engine's to say (`obstacleEventsOpened`).
     */
    wayToOpen(name, cell) {
        if (!this._world || !this._state) return null;
        this._catchUp();
        const own = cell && this._findWay(cell);
        if (cell) this._keepWay(cell, own?.inputs ?? null);
        if (own && !own.capped) return null;
        const way = planToStep(this._world, this._state, (a, b) => obstacleEventsOpened(this._world, a, b).includes(name), this._stepOpts());
        return way && !way.capped ? { ...way.end, inputs: way.inputs } : null;
    }

    /**
     * The walk into the part `region` that enters no third part, `{x, y, inputs}`, where the walk to `cell` would and is at most
     * `DIRECT_WAY_LONGER` steps shorter: a walker who enters a third part is planned for anew there, and can be sent back for ever. Else null,
     * and the way to `cell`, where one was found, is kept for a `walkToTile` in this turn.
     */
    directInto(region, cell) {
        if (!this._world || !this._state) return null;
        this._catchUp();
        const own = this._findWay(cell, this._stateWalkPlanner(DIRECT_WALK_STATES));
        if (!own || own.capped) return null; // none, or gave up: `walkToTile` looks further, so this is no answer to keep
        this._keepWay(cell, own.inputs);
        const at = (p) => sharedWorldOwnerAt(this._world, p.x, p.y), from = this._regionId;
        const other = this._partsOf(own.inputs)?.find((part) => part !== from);
        if (other === undefined || other === region) return null;
        const way = planToStep(this._world, this._state, (_a, b) => at(b.player_pos) === region, {
            ...this._stepOpts(), cap: DIRECT_WALK_STATES, allow: (p) => [null, from, region].includes(at(p)),
        });
        return way && !way.capped && way.length <= own.inputs.length + DIRECT_WAY_LONGER ? { ...way.end, inputs: way.inputs } : null;
    }

    /**
     * The inputs of the walk to (x, y), null when there is none, undefined when `cap` states were too few to tell. An answer is kept for a
     * `walkToTile` in this turn; not while the ROM still loads the room, when that plans anew from the room the ROM has then. The player
     * stands at the same place in both then: measured at every way into a level of several parts (195, Seedling, 2026-12-30).
     */
    askWay({ x, y }, cap = WHOLE_WALK_STATES) {
        if (!this._world || !this._state) return undefined;
        this._catchUp();
        const loads = !!this._romDrive?.() && !this._romWalk.knowsRoom();
        if (loads && this._romWalk.flight) return undefined; // a step is under way: from where, nobody knows
        // `led`, as the walk itself: it answers more within `cap`. The price's question (`mazeWalkForecast.js`) keeps the search it had, so no price changes by it.
        const way = this._findWay({ x, y }, this._stateWalkPlanner(cap, { led: true }));
        if (way?.capped || (!way && this._searchGaveUp)) return undefined;
        if (loads) return way?.inputs ?? null;
        this._keepWay({ x, y }, way?.inputs ?? null);
        return way?.inputs ?? null;
    }

    /** `stepsOnAnother` for a walk just found by `askWay`; a walk that does is not kept. */
    stepsOnAnother(inputs, goal, checked) {
        const does = stepsOnAnother(this._world, this._state, inputs, goal, new Set([...checked ?? [], ...this._checkedLocations]), this._stepOpts());
        if (does) this._foundWay = null;
        return does;
    }

    /** The parts of the level that the walk goes through that `hasWayTo` has just found, from the one the player is in; null without one. */
    partsOfFoundWay() { return this._foundWay?.inputs ? this._partsOf(this._foundWay.inputs) : null; }

    /** The parts that `inputs` lead through from here, in order; null where the engine refuses one of them. */
    _partsOf(inputs) {
        const parts = [this._regionId];
        let at = this._state;
        for (const input of inputs) {
            at = step(this._world, at, input, this._inventory, this._clearanceOpts ?? undefined);
            if (!at) return null;
            const part = sharedWorldOwnerAt(this._world, at.player_pos.x, at.player_pos.y);
            if (part !== null && part !== parts.at(-1)) parts.push(part);
        }
        return parts;
    }

    _stepOpts() { return { inventory: this._inventory, clearanceOpts: this._clearanceOpts ?? undefined }; }

    /**
     * The inputs of the walk to (x, y), by the search `walkToTile` makes, or null. Nothing is begun; the answer, a null too, is kept for a
     * `walkToTile` in this turn, so the room is searched once. Undefined, and no search, while the ROM is on its way somewhere:
     * `walkToTile` plans only when it has arrived.
     */
    wayFor({ x, y }) {
        if (!this._world || !this._state) return undefined;
        this._catchUp();
        if (this._romDrive?.() && !this._romWalk.knowsRoom()) return undefined;
        const inputs = this._findWay({ x, y })?.inputs ?? null;
        this._keepWay({ x, y }, inputs);
        return inputs;
    }

    /** Why the walker is stuck, when it has no way to its goal: `none`, or `gaveUp`, the search was too long to say. Else null. */
    noWay() { return this._stuck ? this._noWay : null; }

    /** The answer for (x, y), a plan or null, for a `walkToTile` in the same turn: asking first doesn't search a large level twice. */
    _keepWay({ x, y }, inputs) {
        const found = { state: this._state, x, y, inputs };
        this._foundWay = found;
        Promise.resolve().then(() => { if (this._foundWay === found) this._foundWay = null; });
    }

    /** One step off the exit the player stands on, and one back on; null where that can't be done. */
    _offAndOn() {
        return planOffAndOn(this._world, this._state, {
            inventory: this._inventory,
            clearanceOpts: this._clearanceOpts ?? undefined,
            checked: this._checkedLocations,
            region: this._regionId,
        });
    }

    /**
     * ⚖ (the maintainer 2026-12-26, 0c3a66a1) The exit to walk to for `named`: itself where there is a way now; else the nearest of
     * `others`, exits that lead to the same place, that has one; with no way to any, `named` again, and the walk there says so.
     * The search looks at `EXIT_WALK_STATES` states at most. Nothing is begun; the answer is kept for a `walkToTile` in this turn.
     */
    exitInReach(named, others) {
        if (!this._world || !this._state) return named;
        this._catchUp();
        const { x, y } = this._state.player_pos;
        const onIt = named.x === x && named.y === y;
        if (onIt && this._offAndOn()) return named;
        const way = planToExit(this._world, this._state, named, others.filter((e) => e.x !== x || e.y !== y), {
            ...this._planOpts(), cap: EXIT_WALK_STATES,
        });
        // standing on it with no other to go to: `walkToTile` says that the player can't step off
        if (onIt && !way) return named;
        const goal = way ? { x: way.x, y: way.y } : named;
        this._keepWay(goal, way?.inputs ?? null);
        return goal;
    }

    /** Walk by `plan`; with none, wait for Archipelago's open answers, or be stuck, and say `why`. */
    _takePlan({ x, y, name, by }, plan, why) {
        const target = { x, y, kind: 'walkTo', name };
        if (plan === null) {
            this._target = target;
            this._plan = [];
            this._planIdx = 0;
            if (this.hasOpenCheck()) {
                const forget = () => { this._target = null; };
                this.waitForAp({ resume: () => this.walkAgain({ x, y, name }, by), ended: forget });
                return;
            }
            this._stuck = true;
            this._noWay = this._searchGaveUp ? 'gaveUp' : 'none';
            this._halt();
            this._log.push({
                type: 'blocked',
                from: { ...this._state.player_pos },
                attempted: { x, y },
                obstacleId: null,
                obstacleRule: null,
                inventory: [...this._inventory.keys()],
                reason: 'unreachable',
                description: why,
            });
            this._notifyChange();
            return;
        }
        this._target = target;
        this._plan = plan;
        this._planIdx = 0;
        this._notifyChange();
    }

    getState() {
        return {
            player_pos: this._state ? { ...this._state.player_pos } : null,
            // ⚠ S2a found this MISSING. The maze panel's `_onVisualizerChange`
            // has always read `vState.turn` to spot a WAIT — a tick where the
            // player did not move but a turn passed — and drive the
            // `waitHappened` branch (mana, bestPath, queue mirror, hazard
            // tick) off it. `turn` was never in this bag, so `typeof
            // vState.turn === 'number'` was false on every tick and that whole
            // branch was DEAD: a wait in a loops-delegated plan advanced no
            // queue icon and ticked no hazard. Exposing it arms the reader
            // that was already written for it.
            turn: this._state ? this._state.turn : null,
            // ⛓ ITEM ACTIONS: present only when the state carries them (an
            // item-action world), so every other getState() bag is unchanged.
            ...(this._state?.facing !== undefined ? { facing: this._state.facing } : {}),
            ...(this._state?.broken !== undefined ? { broken: this._state.broken.slice() } : {}),
            // ⛓ LATCHING BUTTONS: present only on a world that places one (session tile-mechanisms-m4-latch).
            ...(this._state?.latched !== undefined ? { latched: this._state.latched.slice() } : {}),
            // ⛓ PULLS: present, empty or not, only on a world where a trap can be passed armed.
            ...(this._state?.pullArmed !== undefined ? { pullArmed: this._state.pullArmed.slice() } : {}),
            inventory: new Map(this._inventory),
            checkedLocations: new Set(this._checkedLocations),
            target: this._target ? { ...this._target } : null,
            log: this._log.slice(),
            completed: this._completed,
            stuck: this._stuck,
            waiting: this.isWaiting(),
            running: this._clock.isRunning(),
        };
    }

    // --- per-tick logic ---

    _tick() {
        if (this._awaitingRegionLoad) {
            // Region load is in flight — wait for setWorld to clear
            // the gate. The clock keeps running so we resume
            // automatically once the new region arrives.
            return;
        }
        const rom = this._romDrive?.() ?? null;
        if (rom) { this._romWalk.tick(rom); return; }
        this._catchUp();
        if (!this._world || !this._state || this._completed || this._stuck) {
            this._clock.stop();
            return;
        }
        if (this._waiting) return; // Archipelago's next word ends it (`onApSnapshot`)

        const input = this._nextInput();
        if (input === null) return;
        const oldPos = { ...this._state.player_pos };
        // ⛓ S2a: a WAIT takes the SAME path as every other input. The
        // private branch that used to sit here (turn += 1, its own log row,
        // its own notify) is gone — `step` returns a clone with `turn + 1`
        // and the player where they were, `detectStepEvents` emits nothing
        // when the position did not change, and the log row below writes
        // `from === to` off the returned state. Same behaviour, one author.
        const next = step(this._world, this._state, input, this._inventory,
            this._clearanceOpts ?? undefined);

        if (next === null) {
            // Blocked — log with rule eval, then halt and let the
            // user inspect or reset.
            this._logBlockedStep(oldPos, input);
            this._stuck = true;
            this._halt();
            this._notifyChange();
            return;
        }

        // ⛓ SHARED LEVEL WORLD: arriving on a cell another AP region owns is
        // a crossing. The loop-mode gate is asked before anything moves.
        const crossing = sharedWorldCrossing(this._world, this._regionId, next.player_pos.x, next.player_pos.y);
        const verdict = crossing && this._crossGate ? this._crossGate(crossing) : true;
        if (verdict !== true) {
            this._stopGated(input, oldPos, next.player_pos, crossing.targetRegion, verdict);
            this._notifyChange();
            return;
        }

        // An exit the gate refuses does not move the walker. A crossing in the same step is told first, then the exit
        // is asked about, once (`mazeRoomUI._executeMoveAction` does the same for a key press).
        const exit = this._exitTakenBy(oldPos, next.player_pos);
        const askExit = exit ? this._exitGate?.() ?? null : null;
        if (askExit) {
            if (crossing) {
                const { _world: world, _state: state, _plan: plan } = this;
                this._crossInto(crossing);
                // whoever heard it may have loaded a world or planned a new walk: this step belongs to the old one
                if (this._world !== world || this._state !== state || this._plan !== plan) return;
            }
            const answer = askExit(exit, this._regionId);
            if (answer !== true) {
                this._stopGated(input, oldPos, next.player_pos, exit.targetRegion, answer);
                this._notifyChange();
                return;
            }
        }

        const before = this._state;
        const loop = this._loop;
        this._state = next;
        this._planIdx += 1;
        const check = this._openCheckAt(oldPos, next.player_pos);
        if (this._onStep) this._onStep(this._world, before, next, { input, crossing, check, exit });
        // It took the last mana: nothing more of it is told here. The panel told the check, so it is taken.
        if (this._loop !== loop) {
            if (check) this._checkedLocations.add(check);
            return;
        }

        // Region first, so the step's own events (a pickup on the boundary
        // cell) are filed under the region the player is now in.
        if (crossing && !askExit) this._crossInto(crossing);
        // Telling a crossing or a check can finish the Loops queue, and its next loop is a new one: the walk is over and
        // the room new, so nothing more of this step happens there.
        if (this._loop !== loop) return;

        const events = detectStepEvents(this._world, oldPos, next.player_pos, this._inventory);
        const eventDescriptions = [];
        for (const ev of events) {
            const desc = this._handleEvent(ev);
            if (desc) eventDescriptions.push(desc);
            if (this._loop !== loop) break;
        }

        this._log.push({
            type: 'step',
            input,
            from: oldPos,
            to: { ...next.player_pos },
            turn: next.turn,
            events: eventDescriptions,
            target: this._target ? { ...this._target } : null,
        });
        if (this._loop !== loop) return;

        if (this._planIdx >= this._plan.length) {
            // Reached current target; drop it so the next tick replans.
            this._target = null;
        }

        this._publishSnapshot();
        this._notifyChange();
    }

    /** The input the walk makes next, planned first where there is no plan left; null when there is none now. */
    _nextInput() {
        // A target with nothing planned to it: the player played by hand meanwhile (`_catchUp`).
        if (this._target && this._planIdx >= this._plan.length) {
            this._planAgain();
            if (this._stuck || this._waiting || this._awaitingRegionLoad) return null;
        }
        if (!this._target || this._planIdx >= this._plan.length) {
            // Externally-controlled mode: an outer controller owns
            // target selection. When the current leg is done we sit
            // idle and let it issue the next walkToTile — no greedy
            // fallback, no premature "completed" state.
            if (this._externallyControlled) return null;
            this._pickAndPlan();
            if (!this._target && this.hasOpenCheck()) {
                this.waitForAp();
                return null;
            }
            if (!this._target) {
                this._completed = true;
                this._halt();
                this._log.push({
                    type: 'done',
                    description: 'No further reachable targets in this region.',
                });
                this._notifyChange();
                return null;
            }
        }
        return this._plan[this._planIdx];
    }

    /** The same walk from here, to the cell its goal has now (`walkToTile`'s `again`). */
    walkAgain({ x, y, name }, by) {
        this.walkToTile({ x, y, name, by, again: this._again, ...this._again?.() });
    }

    /** Plan to the same target from here. A controller's leg answers as `walkToTile` does; the walker's own picks another. */
    _planAgain() {
        if (this._externallyControlled) {
            this.walkAgain(this._target, this._startedBy);
            return;
        }
        this._plan = this._planTilePath(this._target) ?? [];
        this._planIdx = 0;
        if (this._plan.length === 0) this._target = null;
    }

    /** The walk is in the crossing's target region now; the world, and so the walker's state, is the same. */
    _crossInto(crossing) {
        this._regionId = crossing.targetRegion;
        this._log.push({
            type: 'region_cross',
            ...crossing,
            description: `Crossed into ${crossing.targetRegion} at (${crossing.boundary}).`,
        });
        if (this._onRegionCross) this._onRegionCross(crossing);
    }

    /** The open check a step arrives on, by name, or `null`. */
    _openCheckAt(from, to) {
        if (from.x === to.x && from.y === to.y) return null;
        const name = this._world.itemLocationNames?.get(`${to.x},${to.y}`);
        return name && !this._checkedLocations.has(name) ? name : null;
    }

    /** The exit with a region behind it that a step takes, or `null`. */
    _exitTakenBy(from, to) {
        const ev = detectStepEvents(this._world, from, to, this._inventory).find((e) => e.type === 'exit_cross');
        const exit = ev ? this._world.exits?.get(ev.exit_id) : null;
        return exit?.targetRegion && this._onExitCross ? exit : null;
    }

    /** The loop-mode gate refused where this step leads: the walk stops where it stands and says why. */
    _stopGated(input, from, attempted, target, why) {
        if (why === EXIT_LEFT) { // not refused: the walk is over here, and the exit is for the next one
            this._leftExitAt = this._state;
            this._target = null;
            this._plan = [];
            this._planIdx = 0;
            return;
        }
        this._log.push({
            type: 'blocked',
            input,
            from,
            attempted: { ...attempted },
            obstacleId: null,
            obstacleRule: null,
            inventory: [...this._inventory.keys()],
            reason: 'gated',
            description: input === null
                ? `Stopped at (${from.x},${from.y}), not into ${target} — ${why}.`
                : `Tried ${input} from (${from.x},${from.y}) into ${target} — ${why}.`,
        });
        this._stuck = true;
        this._halt();
    }

    /**
     * Clear collected-consumable state so every consumable and mana tile
     * is available again (X1-R1). Called by the panel on
     * gameState:loopReset. Deliberately does NOT touch _checkedLocations
     * — AP location checks persist across loops (D10 notes them as
     * unaffected), and the maze never compensates for what a receiving
     * substrate does with the items it was granted (each substrate owns
     * its own inventory reset).
     */
    resetCollectedConsumables() {
        this._collectedConsumables.clear();
        this._loop += 1; // a step under way sees that its room is over (`_tick`)
        if (this._state) this._state.turn = 0; // a load of the same room keeps the count (`setWorld`)
    }

    /** Renderer query: has this consumable / mana tile been collected? */
    isConsumableCollected(regionId, x, y) {
        return this._collectedConsumables.has(`${regionId ?? '?'}|${x},${y}`);
    }

    /**
     * Claim a consumable / mana tile, returning true only on the FIRST
     * claim within the current loop.
     *
     * This set is the single source of truth for both play surfaces:
     * the visualizer's own tick path (bot play) and the panel's
     * _publishPlaybackEvents (keyboard play) both funnel through here,
     * so walking back and forth over a tile cannot re-grant regardless
     * of who is driving. The panel calls it with an explicit regionId
     * because keyboard play can outrun the visualizer's _regionId.
     */
    claimConsumable(regionId, x, y) {
        const key = `${regionId ?? '?'}|${x},${y}`;
        if (this._collectedConsumables.has(key)) return false;
        this._collectedConsumables.add(key);
        return true;
    }

    _handleEvent(ev) {
        if (ev.type === 'pickup') {
            const itemId = ev.itemId;
            const key = `${ev.position.x},${ev.position.y}`;
            const locationName = this._world.itemLocationNames?.get(key);
            // Repeat visit: the player already collected this location
            // (either earlier in this run or via the panel-side
            // _adoptLoadedRegion seeding from stateManager). Suppress
            // the log entry, the onLocationCheck callback, and the
            // step description's pickup tag — we want the trace to
            // read like a plain step, matching keyboard-play behavior
            // (_publishPlaybackEvents has the same checkedLocations
            // guard). Mirroring this here also keeps stateManager from
            // logging a "rejected" entry every time the bot walks back
            // through an already-checked tile.
            const alreadyChecked = locationName && this._checkedLocations.has(locationName);
            // Where Archipelago decides, the cell's item is only what the cell shows: what it gives comes with the next
            // snapshot. With nobody to ask, the cell's item counts, once.
            const visited = `${this._regionId ?? '?'}|${key}`;
            const ap = this._apState?.() ?? null;
            if (!ap && !this._visitedItemPositions.has(visited)) {
                this._inventory.set(itemId, (this._inventory.get(itemId) ?? 0) + 1);
            }
            this._visitedItemPositions.add(visited);
            if (locationName) this._checkedLocations.add(locationName);
            if (alreadyChecked) return null;
            const itemName = placedItemName(itemId);
            this._log.push({
                type: 'pickup',
                itemId: itemName,
                locationName: locationName ?? null,
                position: { ...ev.position },
                description: `Picked up ${itemName}${locationName ? ` at "${locationName}"` : ''}${isOtherPlayersItemId(itemId) ? ' (another player\'s item)' : ''}.`,
            });
            // Notify the panel so it can publish user:locationCheck on
            // the dispatcher. Skipped on repeats above so the bot's
            // cursor doesn't process the same location twice.
            if (locationName && this._onLocationCheck) {
                // Open before it is sent, so an answer during the sending counts. A place Archipelago already has gets no
                // answer from a server, so it is not waited for.
                if (ap && !ap.checked?.has(locationName)) this._openChecks.add(locationName);
                if (this._onLocationCheck(locationName, itemName, this._regionId) === false) this._openChecks.delete(locationName);
            }
            return `pickup ${itemName}`;
        }
        if (ev.type === 'consumable_pickup') {
            // One-shot within a loop; the whole set clears on loop reset
            // (X1-R1). No stateManager involvement — these are not AP
            // locations (D10), so there is no checkedLocations entry and
            // nothing to seed from a snapshot.
            if (!this.claimConsumable(this._regionId, ev.position.x, ev.position.y)) return null;
            const { substrate, type, count } = ev.grant;
            this._log.push({
                type: 'consumable_pickup',
                grant: { substrate, type, count },
                position: { ...ev.position },
                description: `Collected ${count}x ${substrate}/${type}.`,
            });
            if (this._onConsumableGrant) {
                this._onConsumableGrant(ev.grant, this._regionId);
            }
            return `consumable ${substrate}/${type}`;
        }
        if (ev.type === 'mana_pickup') {
            if (!this.claimConsumable(this._regionId, ev.position.x, ev.position.y)) return null;
            this._log.push({
                type: 'mana_pickup',
                amount: ev.amount,
                position: { ...ev.position },
                description: `Refilled ${ev.amount} mana.`,
            });
            if (this._onManaGrant) this._onManaGrant(ev.amount, this._regionId);
            return `mana +${ev.amount}`;
        }
        if (ev.type === 'exit_cross') {
            const exit = this._world.exits?.get(ev.exit_id);
            // A Bot block whose action is the check on this very cell: the check ended the action, so the exit is no
            // longer the queue's own and can be refused. The check counts and the walker stays here, waiting for no load.
            const verdict = exit?.targetRegion && this._onExitCross
                ? this._exitGate?.()?.(exit, this._regionId) ?? true : true;
            if (verdict !== true) {
                const { x, y } = this._state.player_pos;
                this._stopGated(null, { x, y }, { x, y }, exit.targetRegion, verdict);
                return null;
            }
            this._visitedExits.add(ev.exit_id);
            this._log.push({
                type: 'exit_cross',
                exit_id: ev.exit_id,
                exitName: exit?.exitName ?? null,
                targetRegion: exit?.targetRegion ?? null,
                description: `Crossed exit ${exit?.exitName ?? ev.exit_id}${exit?.targetRegion ? ` → ${exit.targetRegion}` : ''}.`,
            });
            // If this exit connects to another region, fire the
            // cross-region callback (panel publishes user:regionMove).
            // Pause the visualizer until setWorld arrives with the
            // new region's world so we don't tick into a "no targets"
            // completion during the async load.
            if (exit?.targetRegion && this._onExitCross) {
                this._awaitingRegionLoad = true;
                this._onExitCross(exit, this._regionId);
            }
            return `exit ${exit?.exitName ?? ev.exit_id}`;
        }
        return null;
    }

    _logBlockedStep(pos, input) {
        const delta = STEP_DELTAS[input] ?? { dx: 0, dy: 0 }; // a WAIT, a turn and a use aim at no other cell
        const nx = pos.x + delta.dx;
        const ny = pos.y + delta.dy;
        let reason = 'unknown';
        let detail = '';
        const obstacleId = getObstacle(this._world, nx, ny);
        if (!STEP_DELTAS[input]) {
            reason = 'refused';
            detail = `${whyBlocked(this._world, this._state, input, this._inventory, this._clearanceOpts ?? undefined)}.`;
        } else if (!isFloor(this._world, nx, ny)) {
            reason = 'wall';
            detail = `Tile (${nx},${ny}) is a wall or out-of-bounds.`;
        } else if (obstacleId) {
            const obstacle = this._world.obstacleLib?.[obstacleId];
            const ruleStr = obstacle?.clear_rule ? describeRule(obstacle.clear_rule) : '(no clear_rule)';
            const inventoryList = [...this._inventory.keys()].sort().join(', ') || '(empty)';
            reason = 'obstacle';
            detail = `Blocked by ${obstacleId} — clear_rule: ${ruleStr}; inventory: {${inventoryList}}`;
        } else {
            detail = `Tile (${nx},${ny}) is floor but step refused (engine returned null).`;
        }
        this._log.push({
            type: 'blocked',
            input,
            from: { ...pos },
            attempted: { x: nx, y: ny },
            obstacleId: obstacleId ?? null,
            obstacleRule: obstacleId ? this._world.obstacleLib?.[obstacleId]?.clear_rule ?? null : null,
            inventory: [...this._inventory.keys()],
            reason,
            description: `Tried ${input} from (${pos.x},${pos.y}) — ${detail}`,
        });
    }

    // --- target picking + tile-level path planning ---

    _pickAndPlan() {
        const candidates = this._enumerateTargets();
        const planner = this._stateWalkPlanner(undefined, { led: false }); // one for them all: it searches the room once
        for (const target of candidates) {
            const plan = this._planTilePath(target, planner);
            // Skip targets we're already standing on (empty plan) — they
            // have nothing to advance via step(). Locations clear via
            // checkedLocations on pickup; visited exits clear via
            // _visitedExits in _handleEvent.
            if (plan && plan.length > 0) {
                this._target = target;
                this._plan = plan;
                this._planIdx = 0;
                return;
            }
        }
        this._target = null;
        this._plan = [];
        this._planIdx = 0;
    }

    _enumerateTargets() {
        if (!this._world) return [];
        const items = [];
        for (const [posKey, itemId] of this._world.items ?? []) {
            if (this._visitedItemPositions.has(`${this._regionId ?? '?'}|${posKey}`)) continue;
            const [xs, ys] = posKey.split(',');
            const x = Number.parseInt(xs, 10);
            const y = Number.parseInt(ys, 10);
            const locationName = this._world.itemLocationNames?.get(posKey) ?? null;
            if (locationName && this._checkedLocations.has(locationName)) continue;
            items.push({
                x, y,
                kind: 'item',
                name: locationName ?? placedItemName(itemId),
                itemId: placedItemName(itemId),
                locationName,
            });
        }
        items.sort((a, b) => String(a.name).localeCompare(String(b.name)));

        const exits = [];
        for (const exit of this._world.exits?.values() ?? []) {
            if (this._visitedExits.has(exit.exit_id)) continue;
            exits.push({
                x: exit.x,
                y: exit.y,
                kind: 'exit',
                name: exit.exitName ?? exit.exit_id ?? '?',
                exit_id: exit.exit_id,
            });
        }
        exits.sort((a, b) => String(a.name).localeCompare(String(b.name)));

        return [...items, ...exits];
    }

    /** The planner of a world planned over the engine's states, from where the walker stands, looking at `cap` states at most
     *  (without it: the planner's own limit); null on any other world. `led`: look towards the goal first, as the walk itself does; a
     *  question with a limit of its own does not, because that search answers more of them; `askWay`, which is about the walk, says so itself. */
    _stateWalkPlanner(cap = undefined, { led = cap === undefined } = {}) {
        return plansByStates(this._world) ? stateWalkPlanner(this._world, this._state, {
            inventory: this._inventory,
            obstacleLib: this._world.obstacleLib,
            clearanceOpts: this._clearanceOpts ?? undefined,
            excludeOtherExits: true,
            cap,
            led,
            gaveUp: () => { this._searchGaveUp = true; },
        }) : null;
    }

    _planTilePath(target, planner = undefined) {
        const found = this._foundWay;
        this._foundWay = null;
        if (found && found.state === this._state && found.x === target.x && found.y === target.y) return found.inputs;
        return this._findWay(target, planner)?.inputs ?? null;
    }

    /** `{ inputs, capped? }` from where the walker stands, or null. */
    _findWay(target, planner = this._stateWalkPlanner()) {
        this._searchGaveUp = false;
        // ⛓ ITEM ACTIONS (⚖ "Plan strikes"), PULLS: on such a world without
        // hazards the plan is made over the ENGINE's own states, so it may
        // turn and strike a rock on the way, or be reeled by a trap; every
        // other world keeps the tile planner below, unchanged.
        if (planner) return planner({ kind: 'tile', x: target.x, y: target.y });
        // Delegates to the shared autopather. Inventory + obstacleLib
        // give it the same locked-door-aware behavior as the previous
        // inline BFS. excludeOtherExits matches the prior heuristic of
        // treating off-route exit tiles as walls so the visualizer
        // doesn't silently teleport through them mid-walk (apcalc's
        // hub-spoke layouts make this happen otherwise).
        const result = findPath(this._world, this._state.player_pos, { kind: 'tile', x: target.x, y: target.y }, this._planOpts());
        return result ? { inputs: stepsToInputs(result.steps) } : null;
    }

    /** `findPath`'s options for a walk from here. */
    _planOpts() {
        return {
            inventory: this._inventory,
            obstacleLib: this._world?.obstacleLib,
            // The SAME bag _tick hands to step(). One evaluator, both
            // paths — a route the planner allows is a route the engine
            // will walk, and vice versa.
            clearanceOpts: this._clearanceOpts ?? undefined,
            excludeOtherExits: true,
            // Hazard-aware planning: when world.hazards is set,
            // findPath uses time-expanded BFS to route around the
            // hazards. Null/empty hazards falls back to the plain
            // (faster) BFS path.
            hazards: this._world?.hazards,
            // Allow waiting in the plan — a WAIT is an engine input
            // (S2a), so _tick steps it like any other and the turn
            // advances with the player still; the substrate's
            // `onStep` moves the hazards on every step, a wait too.
            allowWait: true,
        };
    }

    // --- snapshot publishing ---

    _publishSnapshot() {
        if (!this._eventBus?.publish) return;
        this._eventBus.publish('playback:snapshotUpdated', {
            snapshot: {
                inventory: Object.fromEntries(this._inventory),
                checkedLocations: [...this._checkedLocations],
            },
            source: 'mazeRoomVisualizer',
        }, 'mazeRoom');
    }

    _notifyChange() {
        if (this._onStateChange) this._onStateChange();
    }
}

function sameCounts(a, b) {
    return a.size === b.size && [...a].every(([id, n]) => b.get(id) === n);
}

function describeRule(rule) {
    if (!rule) return '(none)';
    if (rule.rule === 'True_') return 'True_';
    if (rule.rule === 'False_') return 'False_';
    if (rule.rule === 'Has') return `Has(${rule.args?.item_name ?? '?'})`;
    if (rule.rule === 'HasAll') return `HasAll(${(rule.args?.item_names ?? rule.args?.items ?? []).join(', ')})`;
    if (rule.rule === 'HasAny') return `HasAny(${(rule.args?.item_names ?? rule.args?.items ?? []).join(', ')})`;
    if (rule.rule === 'And') return `And(${(rule.children ?? []).map(describeRule).join(', ')})`;
    if (rule.rule === 'Or') return `Or(${(rule.children ?? []).map(describeRule).join(', ')})`;
    return rule.rule ?? JSON.stringify(rule);
}
