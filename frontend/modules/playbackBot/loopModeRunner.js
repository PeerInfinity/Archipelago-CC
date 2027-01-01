/**
 * Loop-mode runner — the glue between the Playback Bot, the live game and `loopDriver.js` (loop-mode-bot S3).
 *
 * Each loop: read the live state into a `LoopView`, plan ONE loop (`planNextLoop`), write it as the Loops queue
 * (`gameState.setPath`), restart the queue from the start (`loopState.restartFromStart`) and wait for the loop to
 * end — the queue completing (`loopState:queueCompleted`) or the mana running out (`loopState:loopReset`). Then
 * plan the next. The bot acts ONLY through the Loops queue, so the loop-mode gate never meets a bot action.
 *
 * ⚖ The user's rulings (2026-10-11): one target per loop; the Loops speed settings stay the user's; it never
 * gives up (a loop that cannot run waits and retries; the user stops it); no costs → it says "Generate Costs
 * first" and waits. Auto-restart is the runner's to drive while it plays (it decides every loop), and the user's
 * own choice is put back when it stops.
 *
 * ⛓ SUBSTRATE REGIONS (⚖ the user, 2026-10-11): the queue is the only actor, and each substrate block gets the
 * mode that lets the queue's OWN entries be played there — a substrate with a Bot solver (maze delegation, the
 * walkTo solvers, Seedling) runs them under Bot; a COARSE substrate without one (text adventure: its actions ARE the
 * Loops actions) runs them under Playback. A substrate with neither cannot be played by the queue yet: the runner waits, naming the region.
 * The modes it set are put back on Stop (the user's explicit ones, or none).
 *
 * ⛓ A SUBSTRATE'S OWN LOOP PLAN (ActionNodes design §7, AN-3a). When every region of the loaded world belongs to a
 * substrate whose registry entry declares `loopBot.planLoop(context)` (`substrateLoopPlanner.js`, handed in as
 * `deps.substrateLoopPlanner`), the runner asks IT for the whole loop instead of `planNextLoop`; the rest of the
 * glue is the same (write the path, restart, wait). Its reasoning lines go to `deps.onReasoning`. AN-3b: when its
 * queue ends with mana left and an item arrived during the loop, the runner asks it for the REST of the loop
 * (`context.continueFrom`) and appends that to the queue (`_continuation`). Every other world plans exactly as before.
 *
 * ⛓ A TERMINAL FAILURE (AN-MYST-3). ⚖ The user, 2026-10-11: "it never gives up (a loop that cannot run waits and
 * retries; the user stops it)". ⚖ the maintainer, 2026-11-28 (the AN-MYST-3 launch): "a real 'failed' state when the page's
 * solve fails (today the bot waits, showing a named reason)". So a plan of kind `failed` (its `reason` names what
 * failed) ENDS the run: the status reads `failed — <reason>`, the runner stops, and `deps.onFailed(plan)` is told.
 * Only a substrate's own plan produces it (today ActionNodes' mystery page glue, once waiting on a page solve that
 * failed is all that is left); a plan that merely waits stays `unreachable`, retried as before — never final.
 * A Bot block that stopped with `retry: false` (its substrate says trying again cannot help) ends the run the same way,
 * after its one try (⚖ the maintainer 2026-12-21); without it the block is tried again, as before.
 *
 * ⛓ AN EXIT PUT ASIDE (⚖ the maintainer 2026-12-30, 3b634186): a walk to the exit that an entry names can find no way there, or give
 * up (`noWay` in the answer). The runner then leaves that exit out until what is held or met has changed, and plans anew: another way,
 * else anything else that can be done (`planOtherLoop`). With nothing left it finishes and names the exits that bar the way. The list
 * is this runner's own (Discovery has another) and is forgotten at Play, at Stop, with another target source and in another world.
 *
 * Every dependency is injected, so the runner is exercised in vitest without the app.
 */
import { stepIdOf } from '../gameState/pathEntry.js';
import { isPanelMove } from '../loops/loopModeExemptions.js';
import { DEFAULT_MANA_STRATEGY, availableTasks, pathCost, planNextLoop, planOtherLoop } from './loopDriver.js';
import { SetAside, asideWords } from './setAside.js';

const RETRY_MS = 1000;

/**
 * ⛓ AN ANSWER OWED (MYSTERY-BOT-WAITS; ⚖ the maintainer 2026-12-22, 71e1527d, "A: bot waits"). A substrate that asked
 * its game for something outside the queue (`loopBot.owesAnswer`: the mystery page solving a question) may get the
 * answer just as a loop ends; planned at once, the next loop was played after the case was already won (CI: 8 of 60
 * Count at Ten runs). So when a loop ends, the runner waits while the answer is owed, `ANSWER_WAIT_MS` at most (then
 * plans as before), asking again every `ANSWER_POLL_MS` after a flush of the worker's snapshot.
 */
export const ANSWER_WAIT_MS = 5000;
const ANSWER_POLL_MS = 100;

/**
 * A region's TOTAL XP from gameState's `{level, xp}` (`xp` is the progress inside the level): the XP that level
 * takes (`xpFormulas.levelFromXP`'s inverse, 10·L² + 90·L) plus the progress.
 */
export function totalRegionXp(xpData) {
    const level = Number(xpData?.level) || 0;
    return 10 * level * level + 90 * level + (Number(xpData?.xp) || 0);
}
// A loop whose actions keep completing without spending any mana never ends by itself (a substrate explore with
// nothing left to find can be free — maze; Repeat ends by itself then, a wrap or another action may not). After this many
// free completions in a row the runner ends the loop and stops exploring that region for XP.
const FREE_SPIN_LIMIT = 200;
// How often a running loop's status line is refreshed. ⚖ (user, 2026-10-14, "I choose b"): the line shows the loop's
// live progress — the queue action it is on and the mana left — so a "same status for N s" check (the tutorials')
// sees a loop that is really running move, and a stuck one stay still. The text changes ONLY when one of those
// moves: no clock, no counter of its own.
const PROGRESS_MS = 2000;

/** Published by the bot's panel when a loop run ENDS as failed (AN-MYST-3): `{reason, substrate, loops, pageFailure?}`. */
export const LOOP_RUN_FAILED_EVENT = 'playbackBot:loopRunFailed';

/** Thrown out of a plan: the walks of `path` have no price yet (`loopState.costOfPath`). `nextPlan` catches it. */
class WalksNotPriced extends Error {
    constructor(path) { super('the walks of the planned path have no price yet (LoopModeRunner.nextPlan waits for them)'); this.path = path; }
}

/**
 * What `path` costs, each walk by its steps where a room is paid by the step. `path` has its moves between the parts of a level, which the
 * queue does not keep: where the whole walk can't be planned, its first parts often can, and their steps are paid too.
 */
function costOfPath(loopState, path) {
    const cost = loopState.costOfPath?.(path);
    if (cost === null) throw new WalksNotPriced(path);
    return cost ?? pathCost(path, (entry) => loopState._calculateActionCost(entry));
}

/**
 * What a way can depend on besides the room, as one string: the items held, the events met, and `opened`, how many places the room's game
 * keeps open without an event (a broken rock). Never mana, XP or the loop's number.
 */
export function heldState(snapshot, opened = 0) {
    const held = Object.entries(snapshot?.inventory ?? {}).filter(([, count]) => count > 0).sort(([a], [b]) => (a < b ? -1 : 1));
    return JSON.stringify([held, snapshot?.events ?? null, snapshot?.flags ?? null, opened]);
}

export class LoopModeRunner {
    /**
     * @param {Object} deps
     * @param {() => Object|null} deps.getLoopState        loops' LoopState
     * @param {() => Object|null} deps.getGameState        gameState's state (setPath, getMaxMana / maxMana)
     * @param {() => string|null} deps.getStartRegion      the loop start region
     * @param {() => {locationName: string, regionName: string}|null} deps.nextTarget
     * @param {(target: Object) => Object|null} [deps.eventBefore]   the game-state event to break first on the way
     * @param {() => Object|null} [deps.openingEvent]                with no target: the event to break to get one
     * @param {() => {wait?: string, note?: string}|null} [deps.whenNoTarget]  no target now: wait for one (`wait`), or
     *   end and add `note` to the finished line; null = every target is checked
     * @param {(region: string) => Array<{name: string, to: string}>} deps.exitsOf    ACCESSIBLE exits now
     * @param {(region: string) => string[]} deps.locationsOf
     * @param {(location: string) => boolean} deps.isLocationCheckable              accessible and unchecked
     * @param {Object} deps.discovery                      {isExitDiscovered, isLocationDiscovered}
     * @param {() => boolean} deps.isDiscoveryActive       false → everything counts as discovered
     * @param {(region: string) => boolean} deps.isSubstrateRegion
     * @param {(event: string, handler: Function) => (() => void)} deps.subscribe
     * @param {() => string} [deps.getStrategy]
     * @param {(text: string) => void} [deps.onStatus]
     * @param {() => void} [deps.onFinished]
     * @param {(plan: {reason: string}) => void} [deps.onFailed]   a `failed` plan ended the run (AN-MYST-3)
     * @param {() => number} [deps.random]
     * @param {() => Promise|null} [deps.flush]           settle the worker's snapshot before the next plan
     * @param {() => Array<{name: string, instance: number}>} [deps.queueBlocks]  the queue's blocks (resolveQueueBlocks)
     * @param {(region: string, instance: number) => string} [deps.blockKeyOf]
     * @param {(region: string, actionType: string) => boolean} [deps.supportsQueueAction]  the region's queueActions
     * @param {(location: string) => string|null} [deps.regionOfLocation]
     * @param {() => {substrateId: string, planLoop: Function}|null} [deps.substrateLoopPlanner]  a substrate's own plan
     * @param {() => object|null} [deps.getSnapshot]       the latest state snapshot (inventory, checkedLocations)
     * @param {(lines: string[], plan: object) => void} [deps.onReasoning]   a substrate plan's reasoning lines
     * @param {() => number} [deps.now]                    the clock of the answer wait (default Date.now)
     */
    constructor(deps) {
        this._d = deps;
        this._active = false;
        this._once = false;
        this._timer = null;
        this._progressTimer = null;
        this._unsubs = [];
        this._loops = 0;
        // The mana a new loop began with, while nothing has been played in it (null: none, or something was): the next
        // plan begins no second one when the player is still at the start with that mana (a mana-out, a refused walk).
        this._freshLoopMana = null;
        this._lastKey = null;
        this._savedAutoRestart = null;
        this._savedRepeat = new Map();
        // block key → {region, instance, prior} for every block mode the runner set (prior: the explicit mode, or
        // undefined when the block had none).
        this._savedBlockModes = new Map();
        // Regions where exploring measurably yields nothing (free spins): never explored for XP again this run.
        this._noYield = new Set();
        this._lastPlan = null;
        this._replans = 0;
        // ⛓ THE RUN (BOT-STOP-START; ⚖ the maintainer 2026-12-23, bd61fad4: "Build it now"). Every start and stop begins a new
        // run number; a step deferred behind a flush (a promise: not cancellable like the timer) goes on only in the run
        // that made it. A Stop and a new Start while one was pending left two plan chains running.
        this._run = 0;
        // The random numbers of a plan that had to wait for prices: the next try draws the same ones.
        this._draws = [];
        this._aside = new SetAside();
    }

    /** The exits of `region` that are open now, without those put aside. */
    exitsOf(region) {
        const exits = this._d.exitsOf(region) ?? [];
        if (this._aside.isEmpty()) return exits;
        const state = this._stateIn(region);
        return exits.filter((e) => !this._aside.exitWaits(region, e.name, state));
    }

    _stateIn(region) { return heldState(this._d.getSnapshot?.(), this._d.openedIn?.(region)); }

    /** The exits put aside in this run, in order, `{region, name, why, state}`, also those that worked later. */
    getPutAside() { return this._aside.list(); }

    forgetPutAside() { this._aside.clear(); }

    /** The walk of a Bot block found no way to the exit its entry names: is that exit put aside now? */
    _putAside({ action, noWay, reason }) {
        if (!noWay || action?.type !== 'regionMove' || !action.exitUsed) return false;
        this._aside.put({ kind: 'exit', region: action.sourceRegion, name: action.exitUsed, why: reason, state: this._stateIn(action.sourceRegion) });
        return true;
    }

    /** The exits put aside whose places nothing else leads to now, by name, for the run's last line. */
    _barredBy() {
        if (this._aside.isEmpty()) return [];
        const reached = new Set([this._d.getStartRegion()]), barred = [];
        for (const region of reached) for (const { to } of this.exitsOf(region)) if (to) reached.add(to);
        for (const region of reached) {
            const open = this.exitsOf(region);
            for (const e of this._d.exitsOf(region) ?? []) if (!reached.has(e.to) && !open.some((o) => o.name === e.name)) barred.push(this._d.getLoopState?.()?.exitLabel?.({ sourceRegion: region, name: e.name, to: e.to }) ?? e.name);
        }
        return barred;
    }

    /** `fn`, to be called later, wrapped so it runs only while this same run is active (see `_run`). */
    _inThisRun(fn) {
        const run = this._run;
        return (...args) => { if (this._active && this._run === run) fn(...args); };
    }

    isActive() { return this._active; }
    getLoopCount() { return this._loops; }
    /** Mid-loop replans so far (AN-3b): continuations of a substrate plan whose state diverged. */
    getReplanCount() { return this._replans; }
    getLastPlan() { return this._lastPlan; }

    /** Start playing loops; `{once: true}` plays exactly one (the bot's Step). */
    start({ once = false } = {}) {
        if (this._active) return;
        this._run += 1;
        this._active = true;
        this._freshLoopMana = null;
        this._draws = [];
        if (!once) this.forgetPutAside(); // a Step goes on with the last Step's
        this._once = once;
        const loopState = this._d.getLoopState?.();
        if (loopState && this._savedAutoRestart === null) {
            this._savedAutoRestart = !!loopState.autoRestartQueue;
            loopState.setAutoRestartQueue?.(false);
        }
        this._runLoop();
    }

    /** Stop: the queue pauses where it is, and the user's auto-restart and repeat-explore choices come back. */
    stop() {
        const wasActive = this._active;
        this._active = false;
        this._run += 1;
        this._clearWait();
        if (this._timer) clearTimeout(this._timer);
        this._timer = null;
        const loopState = this._d.getLoopState?.();
        if (wasActive) {
            this.forgetPutAside();
            loopState?.stopProcessing?.();
        }
        if (loopState && this._savedAutoRestart !== null) loopState.setAutoRestartQueue?.(this._savedAutoRestart);
        this._savedAutoRestart = null;
        for (const [region, repeat] of this._savedRepeat) loopState?.setRepeatExplore?.(region, repeat);
        this._savedRepeat.clear();
        for (const [key, { region, instance, prior }] of this._savedBlockModes) {
            if (prior === undefined) loopState?.blockModeStates?.delete?.(key);
            else loopState?.setBlockMode?.(region, instance, prior);
        }
        this._savedBlockModes.clear();
        // AN-MYST-2: a substrate that asked its game for something outside the queue ends it (`loopBot.onStop`). Last,
        // so the stop's own order is unchanged; a throwing hook is logged, never thrown through.
        if (wasActive) {
            try {
                this._d.substrateLoopPlanner?.()?.onStop?.();
            } catch (e) {
                try { console.warn('[playbackBot] loopBot.onStop threw', e); } catch { /* no console */ }
            }
        }
    }

    _status(text) { this._d.onStatus?.(text); }

    /**
     * `then()` once the substrate's game owes no answer (`owesAnswer`), or after `ANSWER_WAIT_MS`: see the constant.
     * A substrate without the hook, or one owing nothing, goes on at once (synchronously).
     */
    _whenAnswered(then) {
        const d = this._d;
        const substrate = d.substrateLoopPlanner?.() ?? null;
        if (typeof substrate?.owesAnswer !== 'function') { then(); return; }
        const now = d.now ?? Date.now;
        const owes = () => {
            try {
                return substrate.owesAnswer({ checkedLocations: d.getSnapshot?.()?.checkedLocations ?? [] }) === true;
            } catch {
                return false;
            }
        };
        const until = now() + ANSWER_WAIT_MS;
        const step = this._inThisRun(() => {
            if (!owes() || now() >= until) { then(); return; }
            this._timer = setTimeout(() => {
                this._timer = null;
                const flush = d.flush?.();
                if (flush && typeof flush.then === 'function') flush.then(step, step);
                else step();
            }, ANSWER_POLL_MS);
        });
        step();
    }

    /**
     * How the queue plays a region: 'plain' (no substrate — the queue's entries run as they are), 'playback' (a
     * coarse substrate runs the entries), 'bot' (the substrate's Bot solver plays them), or null (no way yet).
     */
    _modeFor(loopState, region) {
        if (!this._d.isSubstrateRegion(region)) return 'plain';
        // A Bot solver WINS over the coarse shape: a coarse substrate whose game can play the action (Seedling) must
        // play it — Playback would complete the entry on the generic timer with the game not participating.
        if (loopState.regionSolver?.(region)) return 'bot';
        if (loopState.getRegionCaptureShape?.(region) === 'coarse') return 'playback';
        return null;
    }

    _applyBlockModes(loopState) {
        const keyOf = this._d.blockKeyOf ?? ((region, instance) => `${region}#${instance}`);
        for (const { name, instance } of this._d.queueBlocks?.() ?? []) {
            const mode = this._modeFor(loopState, loopState.levels?.().partsOf(name)[0] ?? name);
            if (mode !== 'playback' && mode !== 'bot') continue;
            const key = keyOf(name, instance);
            if (!this._savedBlockModes.has(key)) {
                const states = loopState.blockModeStates;
                this._savedBlockModes.set(key, { region: name, instance, prior: states?.has?.(key) ? states.get(key) : undefined });
            }
            loopState.setBlockMode(name, instance, mode);
        }
    }

    _retry(text) {
        this._status(text);
        this._timer = setTimeout(() => { this._timer = null; this._runLoop(); }, RETRY_MS);
    }

    /** A plan's random numbers: those of its last try first (`_draws`). */
    _drawAgain() {
        let n = 0;
        return () => (this._draws[n++] ??= (this._d.random ?? Math.random)());
    }

    _clearWait() {
        for (const off of this._unsubs) { try { off?.(); } catch { /* already gone */ } }
        this._unsubs = [];
        if (this._progressTimer) clearInterval(this._progressTimer);
        this._progressTimer = null;
    }

    /**
     * A running loop's status: its plan, the queue action it is on and the mana left. Rounded to whole mana, so a
     * line changes only when at least one mana moved — a loop whose game is not spending stays word for word the same.
     */
    _progressText(plan, loopState, gameState) {
        const parts = [];
        const total = loopState.getActionQueue?.()?.length ?? plan.path.length;
        const index = loopState.currentActionIndex;
        if (Number.isInteger(index) && total > 1) parts.push(`action ${Math.min(index + 1, total)} of ${total}`);
        const mana = Number(gameState.currentMana);
        if (Number.isFinite(mana)) parts.push(`mana ${Math.round(mana)} left`);
        return `loop ${this._loops}: ${plan.reason}${parts.length ? ` (${parts.join(', ')})` : ''}`;
    }

    _view() {
        const d = this._d;
        const loopState = d.getLoopState();
        const gameState = d.getGameState?.();
        const discoveryOn = d.isDiscoveryActive?.() ?? true;
        const startRegion = d.getStartRegion();
        // ⛓ A substrate whose queue takes no explore (bounce, runner) cannot be explored by the queue: what it
        // holds is found by PLAYING it (its Bot walks to the target; a landed check discovers the location). For
        // planning, its exits and locations count as discovered — planned explores there parked for live play.
        const canExplore = (region) => !region || d.supportsQueueAction?.(region, 'explore') !== false;
        const isExitDiscovered = (r, e) => !discoveryOn || !canExplore(r) || !!d.discovery?.isExitDiscovered?.(r, e);
        const isLocationDiscovered = (l) => !discoveryOn || !canExplore(d.regionOfLocation?.(l))
            || !!d.discovery?.isLocationDiscovered?.(l);
        const hides = (region) => (d.locationsOf(region) ?? []).some((l) => !isLocationDiscovered(l))
            || this.exitsOf(region).some((e) => !isExitDiscovered(region, e.name));
        // One Explore is for the whole level: it finds what any part in reach hides.
        const hasHidden = (region) => discoveryOn && canExplore(region) && !this._noYield.has(region) && (loopState.partsInReach?.(region) ?? [region]).some(hides);
        return {
            nameOf: (region) => loopState.blockNameOf?.(region) ?? region,
            hasHidden,
            canCheck: (region) => d.supportsQueueAction?.(region, 'locationCheck') !== false,
            startRegion,
            target: d.nextTarget(),
            eventBefore: (target) => d.eventBefore?.(target) ?? null,
            openingEvent: () => d.openingEvent?.() ?? null,
            exitsOf: (region) => this.exitsOf(region),
            isExitDiscovered,
            isLocationDiscovered,
            costOfPath: (path) => costOfPath(loopState, path),
            exploreHasNoPrice: (region) => loopState.hasNoPrice?.({ type: 'customAction', actionName: 'explore', sourceRegion: region }) === true,
            maxMana: gameState?.getMaxMana?.() ?? gameState?.maxMana ?? 100,
            strategy: d.getStrategy?.() ?? DEFAULT_MANA_STRATEGY,
            lastTaskKey: this._lastKey,
            random: this._drawAgain(),
            availableTasks: () => availableTasks({
                startRegion,
                exitsOf: (region) => this.exitsOf(region),
                isExitDiscovered,
                locationsOf: d.locationsOf,
                isLocationDiscovered,
                isLocationCheckable: d.isLocationCheckable,
                hasHidden,
            }),
        };
    }

    /**
     * The loop plan of a substrate that declares `loopBot.planLoop` (`substrateLoopPlanner.js`): its context is the
     * live pool, inventory, checks and region XP. Its reasoning lines go to `onReasoning`.
     */
    _substratePlan(substrate, gameState, { continueFrom = null } = {}) {
        const d = this._d;
        const snapshot = d.getSnapshot?.() ?? null;
        const context = {
            startRegion: d.getStartRegion(),
            maxMana: gameState.getMaxMana?.() ?? gameState.maxMana,
            inventory: snapshot?.inventory ?? {},
            checkedLocations: snapshot?.checkedLocations ?? [],
            regionXp: (region) => totalRegionXp(gameState.getRegionXP?.(region)),
            ...(continueFrom ? { continueFrom } : {}),
        };
        const plan = substrate.planLoop(context) ?? { kind: 'unreachable', reason: 'no plan' };
        const lines = Array.isArray(plan.lines) ? plan.lines : [];
        const tag = continueFrom ? `loop ${this._loops} (replan)` : `loop ${this._loops + 1}`;
        if (lines.length) d.onReasoning?.(lines.map((l) => `${tag}: ${l}`), plan);
        return { ...plan, path: plan.path ?? [], reason: plan.reason ?? lines[0] ?? plan.kind, substrate: substrate.substrateId,
            inventory: { ...context.inventory } };
    }

    /**
     * ⛓ THE MID-LOOP REPLAN (AN-3b, limit (b)). A substrate plan's queue has run to its end with mana left: when the
     * state DIVERGED from the plan — an item arrived during it (a check's own item, applied at once, A4), the one
     * thing the plan could not foresee — ask the substrate's `planLoop` again for the REST of this loop
     * (`context.continueFrom`: the player's region and the mana left; the substrate reads its own live counts) and
     * APPEND that route to the queue, which resumes where it stopped: no reset, no refill. Without a divergence the
     * plan already was the planner's answer for this state, so the loop ends as before. → the continuation plan, or
     * null (end the loop).
     */
    _continuation(substrate, gameState, plan) {
        const d = this._d;
        const mana = Number(gameState.currentMana ?? gameState.getCurrentMana?.());
        if (!(mana > 1e-9)) return null;
        const now = d.getSnapshot?.()?.inventory ?? {};
        const before = plan.inventory ?? {};
        const diverged = Object.entries(now).some(([item, n]) => (Number(n) || 0) > (Number(before[item]) || 0));
        if (!diverged) return null;
        const region = gameState.getCurrentRegion?.() ?? gameState.currentRegion ?? null;
        const next = this._substratePlan(substrate, gameState, { continueFrom: { region, mana } });
        // A continuation that is done, waits, or (AN-MYST-3) failed ends this loop; the next plan says what follows.
        if (next.kind === 'done' || next.kind === 'unreachable' || next.kind === 'failed' || !next.path.length) return null;
        return next;
    }

    /**
     * The next loop as `planNextLoop` plans it: `{plan}`; or `{wait}`, a promise, while walks that it needs have no price: ask again after it
     * (⚖ the maintainer 2026-12-27, 0b3baa54: the bot waits for the prices, then decides by them). `more` goes over the view.
     */
    nextPlan(more = {}) {
        try {
            const view = { ...this._view(), ...more };
            let plan = planNextLoop(view);
            if (plan.kind === 'unreachable' && this._barredBy().length > 0) plan = planOtherLoop(view) ?? { ...plan, kind: 'done' };
            this._draws = [];
            return { plan };
        } catch (e) {
            if (!(e instanceof WalksNotPriced)) throw e;
            return { wait: this._d.getLoopState().whenPathPlanned(e.path) };
        }
    }

    _runLoop() {
        if (!this._active) return;
        const d = this._d;
        const loopState = d.getLoopState?.();
        const gameState = d.getGameState?.();
        if (!loopState || !gameState) return this._retry('waiting: the Loops module is not ready');
        if (!gameState.isLoopModeActive) return this._retry('waiting: loop mode is off');
        if (!loopState.costDataManager?.isLoaded?.()) {
            return this._retry('waiting: Generate Costs first (Loops panel)');
        }
        if (!d.getStartRegion()) return this._retry('waiting: no loop start region');
        const substrate = d.substrateLoopPlanner?.() ?? null;
        let plan;
        if (substrate) {
            try {
                plan = this._substratePlan(substrate, gameState);
            } catch (e) {
                return this._retry(`waiting: the ${substrate.substrateId} loop plan failed — ${e?.message ?? e}`);
            }
        } else {
            const next = this.nextPlan();
            if (next.wait) {
                next.wait.then(this._inThisRun(() => this._runLoop()));
                return undefined;
            }
            plan = next.plan;
        }
        this._lastPlan = plan;
        if (plan.kind === 'done') {
            const end = d.whenNoTarget?.() ?? null;
            // A Step never waits: it plays one loop or says why there is none.
            if (end?.wait && !this._once) return this._retry(`waiting: ${end.wait}`);
            const why = end?.wait ?? end?.note ?? null;
            this._status(`finished — ${this._loops} loop${this._loops === 1 ? '' : 's'}${why ? `; ${why}` : ''}${asideWords(this._barredBy(), 0)}`);
            this.stop();
            d.onFinished?.();
            return undefined;
        }
        if (plan.kind === 'failed') {
            // AN-MYST-3: terminal, by name. Not `done` (nothing reads it as finished) and not a wait.
            this._status(`failed — ${plan.reason}`);
            this.stop();
            d.onFailed?.(plan);
            return undefined;
        }
        if (plan.kind === 'unreachable') return this._retry(`waiting: ${plan.reason}`);
        const regions = new Set(plan.path.flatMap((e) => [e.sourceRegion, e.destinationRegion]).filter(Boolean));
        // A substrate's own plan is made of its own queue verbs, which the Loops queue plays as they are.
        const unplayable = substrate ? null : [...regions].find((r) => this._modeFor(loopState, r) === null);
        if (unplayable) {
            return this._retry(`waiting: ${unplayable} is a substrate region the Loops queue cannot play yet (no Bot player)`);
        }

        if (plan.kind === 'explore') {
            if (!this._savedRepeat.has(plan.region)) this._savedRepeat.set(plan.region, !!loopState.getRepeatExplore?.(plan.region));
            loopState.setRepeatExplore?.(plan.region, true);
        }
        this._lastKey = plan.key;
        this._loops += 1;
        // The queue is emptied (`newLoop: false`: no more than that) and the plan written. Every loop is ONE new loop,
        // in which every game starts its run again and the player is sent to the start, so a substrate panel loads it:
        // the restart below begins it, unless the last loop ended with one (mana-out) that nothing was played in yet. The path must not name a region here: `setPath` would move the player SILENTLY, and a maze
        // panel left showing the last loop's region then ignored the next loop's delegated move (measured on a mixed
        // world, CI 0/3).
        loopState.clearQueue?.({ newLoop: false });
        // Nothing played since that loop began: no mana spent, and the player still at the start.
        const isNew = this._freshLoopMana !== null && this._freshLoopMana === gameState.currentMana
            && gameState.getCurrentRegion?.() === d.getStartRegion();
        gameState.setPath(plan.path);
        const stepIds = () => (gameState.getPath?.() ?? []).map(stepIdOf);
        const own = new Set(stepIds()); // the steps the Bot planned; the player may put others beside them
        this._applyBlockModes(loopState);
        loopState.restartFromStart({ autoStart: true, newLoop: !isNew });
        this._freshLoopMana = gameState.currentMana;
        let shown = this._progressText(plan, loopState, gameState);
        this._status(shown);
        this._progressTimer = setInterval(() => {
            if (!this._active) return;
            const text = this._progressText(plan, loopState, gameState);
            if (text === shown) return;
            shown = text;
            this._status(text);
        }, PROGRESS_MS);
        // Subscribed AFTER the restart: restartFromStart publishes its own loopState:loopReset.
        // ⛓ An explore loop ends when it has done its work: the region hides nothing more (its repeating explore
        // would otherwise run on — as long as it costs mana). The runner ends it by
        // Loops' own Restart path on the next plan.
        let freeSpins = 0;
        let manaSeen = gameState.currentMana;
        // ⛓ OFF PLAN: the player reached a region this loop never planned (a substrate's walk crossed an exit it
        // was not asked to — a maze explore, a bounce leg). The queue would follow it with blocks the runner never
        // set; end the loop instead and plan again from the start.
        const blockOf = (region) => loopState.blockNameOf?.(region) ?? region;
        const roomOf = (region) => (region ? blockOf(region) : '?'); // for a text: a level by its own name
        const planned = new Set([...regions].map(blockOf));
        const leftPlan = (to) => {
            this._freshLoopMana = null;
            loopState.stopProcessing?.();
            ended(`left the plan for ${roomOf(to)}`);
        };
        // ⛓ A PLANNED region, but not the one the queue wanted (⚖ the maintainer 2026-12-22, f53204c9): the queue has left
        // its plan, and the runner begins a new loop, when a PANEL's click moved the player there. Not every time the
        // plan is left: the bot's own walk can end in a wrong planned region too, and a new loop would do the same again for
        // ever. The two events come in one dispatch, in either order; neither is kept for a later one.
        let seen = {};
        const note = (part) => {
            Object.assign(seen, part);
            if (seen.clicked && seen.clicked === seen.paused) leftPlan(seen.clicked);
            else queueMicrotask(() => { seen = {}; });
        };
        const onRegionChanged = (data) => {
            if (!this._active || data?.fromReset) return;
            const to = data?.newRegion;
            if (!to) return;
            if (planned.has(blockOf(to))) note({ clicked: isPanelMove(data) ? to : null });
            else leftPlan(to);
        };
        // ⛓ THE END OF THE PLAN (⚖ the maintainer 2027-01-01, 75c05ccd): an entry of the player's that does not fit can stand behind it, and
        // the player can take its last entry out. The queue then waits for the player, without `queueCompleted`, and the plan has ended all the
        // same. Not while an entry of the plan is still to be done: it no longer fits, and the next plan could be the same one, again and again.
        const planHasEnded = () => {
            const steps = stepIds(), unfit = loopState.unfitEntries?.();
            return !loopState.getActionQueue().some((a, i) => own.has(steps[a.pathIndex]) && !a.completed && unfit?.get(i) !== 'skipped');
        };
        const onQueuePaused = (data) => {
            if (this._active && data?.reason === 'noEntryLeft' && planHasEnded()) {
                onQueueCompleted();
                return;
            }
            if (this._active && planned.has(blockOf(data?.actualRegion))) note({ paused: data.actualRegion });
        };
        const onActionCompleted = () => {
            if (!this._active) return;
            this._freshLoopMana = null; // an action done is play: the next plan begins a new loop
            const mana = gameState.currentMana;
            freeSpins = mana === manaSeen ? freeSpins + 1 : 0;
            manaSeen = mana;
            let why = null;
            if (plan.kind === 'explore' && !this._view().hasHidden(plan.region)) why = 'explored';
            else if (freeSpins >= FREE_SPIN_LIMIT) {
                this._noYield.add(plan.region);
                why = `${FREE_SPIN_LIMIT} actions spent no mana`;
            }
            if (!why) return;
            loopState.stopProcessing?.();
            ended(why);
        };
        const ended = (why = null) => {
            this._clearWait();
            if (!this._active) return;
            if (this._once) {
                this._status(`stepped one loop (${plan.reason})`);
                this._active = false;
                this.stop();
                d.onFinished?.();
                return;
            }
            if (why) this._status(`loop ${this._loops} ended early (${why}): ${plan.reason}`);
            // Deferred: the out-of-mana reset publishes BEFORE loops pauses itself. And planned only once the
            // worker's snapshot holds this loop's check — planned at once, the same check came round again.
            const next = this._inThisRun(() => { this._timer = setTimeout(() => { this._timer = null; this._runLoop(); }, 0); });
            const flush = d.flush?.();
            const answered = this._inThisRun(() => this._whenAnswered(next));
            if (flush && typeof flush.then === 'function') flush.then(answered, answered);
            else answered();
        };
        // A substrate plan whose queue ends with mana left may CONTINUE the loop (`_continuation`), after the worker's
        // snapshot has settled (the last act's item arrives a moment after its check). Every other plan ends here.
        let deciding = false; // an edit in the meantime can bring the queue to a second end
        const onQueueCompleted = () => {
            if (!this._active || deciding) return;
            deciding = true;
            this._freshLoopMana = null; // a queue that ran to its end was played
            if (!substrate) { ended(); return; }
            const decide = this._inThisRun(() => {
                let next = null;
                try {
                    next = this._continuation(substrate, gameState, plan);
                } catch (e) {
                    this._status(`loop ${this._loops}: the replan failed — ${e?.message ?? e}`);
                }
                if (!next) { ended(); return; }
                this._replans += 1;
                deciding = false;
                const before = new Set(stepIds());
                gameState.appendToPath(next.path); // a queue that waits for the player goes on by itself when an entry fits
                for (const id of stepIds()) if (!before.has(id)) own.add(id);
                for (const r of next.path.flatMap((e) => [e.sourceRegion, e.destinationRegion]).filter(Boolean)) planned.add(r);
                plan = { ...next, reason: `${next.reason} (replanned mid-loop)` };
                this._lastPlan = plan;
                shown = this._progressText(plan, loopState, gameState);
                this._status(shown);
                loopState.resumeProcessing?.();
            });
            const flush = d.flush?.();
            if (flush && typeof flush.then === 'function') flush.then(decide, decide);
            else decide();
        };
        this._unsubs.push(d.subscribe('loopState:queueCompleted', onQueueCompleted));
        // A new loop, whoever started it (Loops, or a substrate that charges mana itself): one event at its end.
        // The queue of the old plan does not go on in it.
        this._unsubs.push(d.subscribe('loopState:loopReset', (data) => {
            if (!this._active) return;
            loopState.stopProcessing?.();
            this._freshLoopMana = data?.paused === true ? null : gameState.currentMana;
            ended();
        }));
        this._unsubs.push(d.subscribe('loopState:actionCompleted', onActionCompleted));
        this._unsubs.push(d.subscribe('gameState:regionChanged', onRegionChanged));
        this._unsubs.push(d.subscribe('loopState:queueLeftPlan', onQueuePaused));
        // Loops' named stop for a Bot block whose walk cannot happen: say why, and try again next loop.
        this._unsubs.push(d.subscribe('loopState:botWalkFailed', (data) => {
            if (this._active && this._putAside(data ?? {})) {
                ended(data.reason ?? 'its walk failed');
                return;
            }
            this._clearWait();
            if (!this._active) return;
            if (data?.retry === false) {
                this._status(`stopped — the Bot block in ${roomOf(data.region)}: ${data.reason}`);
                this.stop();
                d.onFailed?.({ kind: 'failed', reason: data.reason });
                return;
            }
            this._retry(`waiting: the Bot block in ${roomOf(data?.region)} stopped — ${data?.reason ?? 'its walk failed'}`);
        }));
        // ⛓ A GAME-STATE EVENT is checked by the game's own flag: no `user:locationCheck` completes the queue's entry, only
        // the snapshot shows it. It may be there before the queue gets to the entry; the loop has done its work either way.
        // Last, because it asks once now: a snapshot may have come since the plan was made.
        if (plan.event) {
            const onSnapshot = () => {
                if (!this._active || !d.getSnapshot?.()?.checkedLocations?.includes(plan.event)) return;
                this._freshLoopMana = null; // breaking it was play
                loopState.stopProcessing?.();
                ended();
            };
            this._unsubs.push(d.subscribe('stateManager:snapshotUpdated', onSnapshot));
            onSnapshot();
        }
        return undefined;
    }
}
