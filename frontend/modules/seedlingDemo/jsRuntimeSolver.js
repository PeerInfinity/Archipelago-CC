/**
 * seedlingDemo/jsRuntimeSolver — **THE PLAYBACK BOT'S SOLVER MODE ON THE
 * SEEDLING JS RUNTIME** (solver-walk S1).
 *
 * Opt-in (`flashPanel.seedlingSolverWalk`, default OFF — ⚖ Q3: the solve is
 * SYNCHRONOUS on the page's main thread until S2's Worker lands). With it on,
 * the walker asks this module for each tick's keys before walking itself:
 *
 *   1. MAP the goal (every room: the vanilla map, ⛓ §5.18 a delivered set
 *      of real rooms, ⛓ §5.36 a mounted GENERATED set). A walker `exit` →
 *      `reach-exit {exit}` at the live teleporter the walker resolved (its
 *      OEL x, y), or ⛓ S4 `reach-pit {pit}` when it resolved a PIT tile
 *      (`out_pit_*`); a `location` → `collect-placement {placement}` at the
 *      entity's OEL x, y (a chest, a pickup, or an `apitem` — F2's strategy
 *      `apitem`). Only a `tile` goal stays on the J2 walker (the solver has
 *      no tile goal kind).
 *   2. SHADOW. `createRunForStaging(session.staging)` replayed through the
 *      session's own `perTick`. Its digest MUST equal the live run's (§1.5):
 *      a mismatch is a PAGE bug and fails the walk by name — never a solve
 *      from a state the live page is not in.
 *   3. SOLVE. `solveSegment({prefix: session.perTick, boot: staging.boot})`
 *      over a RECORDING Proxy of the shadow: every `advance` the solver makes
 *      is a row of the EXPECTED trajectory, every `equipNow` an equip at
 *      that row. (The solver searches no run futures — `solverBot.js` header,
 *      "NO SEARCH OVER RUN FUTURES" — so the advances ARE the solution;
 *      ⛓ FF-HARNESS: the advances of the run the segment ENDED on — a
 *      rewound segment's is a recorded fork, `solveFromTape`.)
 *   4. PLAY one key set per page tick (the page's clock stays the only clock;
 *      `jsRuntimeCore` passes `autoAdvanceText: false` while the solver
 *      drives — the solver already pressed every ceremony X), each equip on
 *      the tick the solver made it.
 *   5. CHECK every tick: the live (run, level, x, y, deaths) against the
 *      expected row. A mismatch (an item re-boot, a host teleport, a death the
 *      solver did not predict) REFUTES the plan and re-solves from the live
 *      state; the `MAX_REFUTATIONS`th refutation of one goal FAILS it by name.
 *   6. A REFUSAL (the solver's own, or the model's inside the solve) DECLINES:
 *      the walker walks that goal instead, carrying the solver's reason in
 *      its status — never silently.
 *   7. `instant` is the core's burst over the planned keys (a page tick each).
 *
 * ⛓ S2 — THE WORKER AND THE BUDGET. Steps 2–3 run behind a SOLVE SERVICE
 * (`solveService`): the page's is a module Worker
 * (`jsRuntimeSolveService.createWorkerSolveService` →
 * `jsRuntimeSolveWorker.js`), so the page never freezes; with none (node, and
 * every S1 row) the solve runs in place, exactly as S1 did. While a solve is
 * in flight `keysFor` answers `{solving}` and the page HOLDS the model — its
 * frame clock, paint, queue drain and reports keep running, but the run does
 * not step — so a plan is always played from the very state it was solved
 * from (an idle tick would move the enemies under it). A solve whose run was
 * replaced (a re-boot) or whose session moved meanwhile is STALE: refuted,
 * never played. ⛓ DETERMINISTIC BUDGET: the solve is bounded in WORK units
 * (`SOLVER_BUDGET_WORK`, `passShouldStop`) inside the worker, so its answer —
 * a plan, or a refusal that DECLINES by name (the walker walks and may RETRY,
 * `jsRuntimeWalker`, `SOLVER_RETRY_*`) — is the same on every machine; the
 * page only WAITS for it. A solve past the wall-clock backstop
 * (`SOLVE_BACKSTOP_MS`) FAILS the goal by name — never a different answer.
 *
 * ⛔ DOM-FREE AND CLOCK-FREE, like the walker. ⛔ It changes nothing in the
 * solver or the model: `prefix` (S0) is the only admission it uses.
 */

import { createFerryMarks, ferryUnwatched, ferryWatched } from './lavaTrapFerry.js';
import { createRunForStaging } from './tapeRunner.js';
import {
    AXE_DODGE_ASK_PER_PREVIEW, DEFAULT_DASH_MODE, OBSTACLE_STRATEGIES, STRATEGY_EXECUTORS, WAND_TARGET_TAGS, WAND_VERB,
    ROCKLOCK_KILL, clearTagTalkArmOf, solveSegment, withRockLockKill,
    GOAL_START_WAIT, withGoalStartWaitLaterPass,
    FORCED_HIT_LAST, FORCED_HIT_LAST_COUNTS, withForcedHitLaterPass,
    PRESS_KILL_STRIKE_BOMBS, withPressKillStrikeBombs,
    armStrikeStandLobber, disarmStrikeStandLobber,
    DASH_WINDOW_REFILL, dashWindowAcceptCount,
    FRONTIER_DOOR_RETRY, frontierDoorRetryOpen, frontierDoorWatchNew, frontierDoorWayRound, withFrontierDoorShut, withFrontierDoorWatch,
} from './solverBot.js';
import { openSecondTries } from './solverSecondTry.js';
import { pageSolverEnvSwitchOff, pageSolverEnvSwitchOn } from './solverEnvChannel.js';
import { declineIdleReaskOn, firstIdleHit, IDLE_REASK_OFFSETS, outOfWork, reaskOffsets, roomRefusal } from './declineIdleReask.js';
import { levelSourceFromAtlas } from './atlasSource.js';
import { TILE_SIZE, combatPlacementOf } from './levelWorld.js';
import { killLocksIn } from './combat.js';
// ⛓ PANEL-ROUTE — read once per recorder: is a progress hook installed (the worker's tap)? Never written here.
import { activeProgress } from './solveProgress.js';
// ⛓ LIGHTS WIRING — the fight's exit, as the model's world build makes it (a leaf module: no imports).
import { lightsWorldRows } from './lightBossWorld.js';
// ⛓ BOSS WIRING — the Tentacled Beast's ctor and mouth offsets (`TentacleBeast.as`), so its fight exit is the model's.
import { TENTACLE_BEAST } from './tentacleBeast.js';
import { KILLLOCK_BODIES, killLockBodiesStamp, normalizeKillLockBodies, withKillLockBodies } from './killLockBodies.js';
import { CONTACT_FIDELITY, contactFidelityStamp, normalizeContactFidelity, withContactFidelity } from './contactFidelity.js';
import { axeDodgeAskStamp, withAxeDodgeAsk } from './axeDodgeAskHook.js';
import { DASH_ONLY_WINDOW, dashOnlyWindowStamp, withDashOnlyWindow } from './dashOnlyWindowHook.js';
import { dashShapeRead, dashShapeStamp, withDashShape } from './dashShapeHook.js';
// ⛓ hammer-phase L102 CLOCK (`WALL_LANE_LEASH_STALL`, OFF ⇒ not read): the arm's cut series
import { WALL_LANE_LEASH_STALL, WALL_LANE_LEASH_STALL_COUNTS, WALL_LANE_LEASH_STALL_RUNG, WALL_LANE_LEASH_STALL_SELECT,
    leashCutBudget, leashSeriesAsks, withWallLaneLeashSelect } from './wallLaneLeashStall.js';
// ⛓ seedling-js-held-retry — the wasm page's held-retry policy, IMPORTED (never copied): the factor, the "once" bound
// (`expiryAction` reads `MAX_SOLVE_RETRIES`) and the named failure. ⚠ An import CYCLE (wasmPlayback → wasmArrival →
// this module): every name below is read inside `createRuntimeSolver`'s closures only, never at module top level.
import { expiryAction, expiryFailure, SOLVE_RETRY_BUDGET_FACTOR } from './wasmPlayback.js';
import { takeHeldRetry } from './solveAheadCore.js';
// ⛓ PIT HITLESS COST (inside `PIT_LANDING_PICK`, ON by default): a pass whose pit rung was starved by its share is a budget cut
import { PIT_LANDING_PICK, PIT_LANDING_PICK_COUNTS } from './pitLandingPick.js';
import { BULB_SHOVE_COUNTS } from './bulbShove.js';
import { HELD_RETRY_CONTINUE } from './heldRetryContinue.js';

/** Refutations of one goal's plans before the goal FAILS, by name (§2.2 step 5). */
export const MAX_REFUTATIONS = 3;

/**
 * ⛓ S2 — a worker that has not STARTED a solve this long after it was asked (a module load that hangs).
 * ⛓ DETERMINISTIC BUDGET: a backstop like `SOLVE_BACKSTOP_MS` — it FAILS the goal by name, never walks it.
 */
export const LOAD_BUDGET_MS = 30000;
/**
 * ⛓ S2 — the decline-retry policy (S1 residue): a declined goal is walked,
 * and the solver is asked AGAIN after a death, a crossing, or this many
 * walker ticks — §1.6: from W=60 the solver refused the L6 leg (W=71 since swim R4), from W=150 it
 * solved it — at most `SOLVER_RETRY_MAX` times per goal, each retry named.
 */
export const SOLVER_RETRY_AFTER_TICKS = 90;
export const SOLVER_RETRY_MAX = 3;

const seconds = (ms) => `${Math.round(ms / 100) / 10} s`;

/**
 * The state a shadow must reproduce: §1.5's digest, plus the selected slot
 * (`primary`) — an equip rides on no key, so a shadow that missed one would
 * otherwise match until the next X press.
 */
export function runDigest(run) {
    return JSON.stringify({
        L: run.level, s: run.state, t: run.ticksCompleted, d: run.playerDeaths.length, p: run.primary,
        tr: run.transitions.length, c: run.entities('chasers'), sb: run.entities('strikeBodies'),
    });
}

/** The per-tick check's row: what the live run must be at, tick by tick. */
const rowOf = (run) => ({ level: run.level, x: run.state.x, y: run.state.y, deaths: run.playerDeaths.length });
const sameRow = (a, b) => a.level === b.level && a.x === b.x && a.y === b.y && a.deaths === b.deaths;
const showRow = (r) => `level ${r.level} (${r.x}, ${r.y}) deaths ${r.deaths}`;

/** A shadow that is not the live run: a PAGE bug (step 2), never a solver verdict. */
export class ShadowDivergence extends Error {
    constructor(message) { super(message); this.name = 'ShadowDivergence'; }
}

/** ⛓ ANYTIME — a pass that would only repeat the one before it (its added strategy is unusable): not run, named. */
export class PassSkipped extends Error {
    constructor(message) { super(message); this.name = 'PassSkipped'; }
}

/**
 * ⛓ ANYTIME — the optional strategies a later pass ADDS, each with its
 * availability on the shadow at the solve's start: a reason it is unusable,
 * or null. Unusable → the pass would search exactly what the pass before it
 * searched, so it is skipped (a door-only L14 decline would otherwise be
 * paid twice, 4.9–8.2 s each, measured by slice `seedling-js-l16-budget`).
 * `sword-dash`: `planSwordDash` and `strikePolicyFor` act only with a sword
 * in hand (`solverBot.js`: `hasSword || hasGhostSword`), so without one
 * `dashMode` changes nothing.
 */
export const PASS_STRATEGIES = Object.freeze({
    'sword-dash': (run) => {
        const inv = run.progress('inventory') ?? {};
        return inv.hasSword || inv.hasGhostSword ? null : 'the run holds no sword';
    },
});

/**
 * ⛓ ANYTIME (the user, 2026-10-04: *"first search for solutions that don't
 * involve sword dashes, then if it finds a dashless solution, and runs out of
 * time while searching the dash options, it falls back on the solution it
 * already found. This same pattern might work for other expensive and
 * optional strategies."*) — the passes one solve runs, CHEAPEST FIRST. Each
 * later pass ADDS one expensive optional strategy (`adds`, `PASS_STRATEGIES`)
 * and keeps everything the passes before it had; its plan replaces the one in
 * hand only when it is BETTER (`betterAnswer`). Only what `solveSegment`
 * already exposes is a pass: today that is `dashMode` (R9 12i). Measured
 * (slice `seedling-js-l16-budget`, captured live arrivals): dash planning is 62–99 % of the
 * slow solves (L16, B L14, L71 kit) and in the plan on 9 of 24 legs, each
 * saving 8–95 ticks; dashless, 23 of 24 captured legs solve in ≤ 1.4 s.
 * `full` is `DEFAULT_DASH_MODE` — the one search every solve made before.
 */
export const ANYTIME_PASSES = Object.freeze([
    Object.freeze({ pass: 'dashless', dashMode: 'none', stop: 'all' }),
    Object.freeze({ pass: 'full', dashMode: DEFAULT_DASH_MODE, adds: 'sword-dash', stop: 'window' }),
]);

/**
 * ⛓ DETERMINISTIC BUDGET (⚖ the user, 2026-10-05: *"Yes, I want plans to be
 * identical on every machine. And we can increase the limit above one second
 * if necessary. It used to be at 5 seconds."*) — **A SOLVE'S BUDGETS ARE
 * WORK, NOT MILLISECONDS.** One WORK UNIT is one call of `solveSegment`'s
 * `shouldStop(site)` hook (fidelity SF2): the solver asks it before each
 * optional scan (`DEADLINE_SITES`), the solver reads no clock, so the call
 * sequence is a pure function of the request (measured by slice
 * `seedling-js-deterministic-budget`: identical per-site counts and sequence
 * hashes beside a 12-process CPU hog at 3–5× the wall time). A slow machine
 * takes LONGER to reach the same answer; it never reaches a different one.
 *
 * ⛓ RECALIBRATE — the unit is FINE (`FINE_CHECKPOINTS`, fidelity CHECKPOINTS):
 * the solver also asks inside its once-silent phases (the TIME rung, the core
 * `walk`, DETOUR's via set), so a pass that consults no optional scan still
 * spends units. The ms one unit costs on one box are in `flash.md` "Pass
 * deadlines".
 *
 * `SOLVER_BUDGET_WORK` — every pass of one solve attempt trips every site
 * once the attempt has spent this many units (the dashless pass's lossy
 * bound, so a slow refusal refuses by name; the full pass's, which a page
 * once cut by the wall clock). `SOLVER_UPGRADE_WINDOW_WORK` — once a plan is
 * in hand, EVERY site of the full pass trips at this many units from the
 * attempt's start: "upgrade briefly, then ship" (⛓ WINDOW WHOLE PASS).
 *
 * ⛓ RECALIBRATED in fine units (slice `seedling-js-recalibrate`, node, the
 * captured B/D arrivals, the divergence sweep's legs and fidelity CHECKPOINTS'
 * D3 legs, re-measured on wave 7; was 500 / 40 coarse): 640 lets the slowest
 * SHIPPING dashless pass measured (swordless L14's DETOUR: 624 fine units,
 * 492 coarse) ship on its first attempt; 80 is the smallest window that keeps
 * every leg that upgraded inside the old 1000 ms window upgrading — the
 * largest, L40 (480,896) → its stairs, makes its last dash ask at unit 80
 * (28 dashless + 52); L30 (240,80) at 50. Pinned by
 * `jsRuntimeSolverCalibration.slow.test.js`.
 *
 * ⛓ WINDOW WHOLE PASS — the window now bounds the WHOLE full pass (every
 * site), so an upgrade ships only when the full pass FINISHES inside it.
 * Measured over 64 legs (the captured B/D arrivals, the sweep's legs, D3's
 * legs, the sphere-2.2 leg): ONE shipped plan moved at 80 — L40 (480,896),
 * whose full pass ends at unit 85 (28 + 57): 172 → 417 t; every other
 * upgrader finishes by unit 76.
 *
 * ⛓ WINDOW 85 (⚖ the user, 2026-10-07: "raise the window 80 → 85") — the
 * calibration rule is now: W = the units the WHOLE full pass needs on the
 * worst upgrading leg (L40, 85), no longer its last dash ask. At 85 L40
 * upgrades again (417 → 172 t) and, re-measured over the same 64 legs, no
 * other shipped plan moves.
 */
export const SOLVER_BUDGET_WORK = 640;
export const SOLVER_UPGRADE_WINDOW_WORK = 85;
/**
 * ⛓ RECALIBRATE (fidelity CHECKPOINTS) — every budgeted pass opts in to the solver's FINE checkpoints
 * (`solveSegment`'s `fineCheckpoints`): the `time` rung, the core `walk` (a trip there REFUSES the segment
 * by name) and the `detour` via set are asked too, so no stretch of the search runs unasked for long. The
 * work constants above are counted in these fine units. In place (no budget) nothing is asked at all.
 */
export const FINE_CHECKPOINTS = true;
/**
 * ⛓ DETERMINISTIC BUDGET — the WALL-CLOCK BACKSTOP of one solve attempt, from
 * the worker's start. It never decides an answer: when it fires the solve is
 * terminated and the goal FAILS BY NAME ("the solve exceeded the backstop on
 * this machine"); a plan in hand is NOT played. ~5× the calibrated worst
 * SHIPPING attempt (an L40 leg, 62 s on the calibration box; flash.md "Pass
 * deadlines"). A solve with a longer stretch the units cannot see ends here,
 * by name — measured: the sphere-2.2 leg L12 (16,80) → its pit, whose
 * kill-chaser stance scan ran 663 s with no ask on a loaded box (fidelity's to checkpoint).
 */
export const SOLVE_BACKSTOP_MS = 300000;

/**
 * ⛓ SOLVER LIMIT OFF (⚖ the user 2026-11-10: the option to turn the solver's limits off, in the Flash panel, with a
 * manual stop button; "Which limit should off turn off?" → "Both") — the ENGINE value of "no work limit": a budget of 0. Every runtime reads it the same way (the JS page's
 * `?solverBudgetWork=0` / `setSolverBudgetWork(0)`, the wasm engine's `getBudgetWork` → 0); a person never types
 * it — the Flash panel's "No work limit" checkbox (`flashPanel.seedlingSolverNoWorkLimit`) writes it.
 * What it does: the request's `budgetWork` is 0, so `passShouldStop` installs NO deadline — no budget AND no upgrade
 * window (`windowAt` is computed only under a finite budget) — and every pass runs to its own end (the committed
 * solves' path: acceptance, the survey and the frontier pass no `shouldStop` either). No pass is ever cut by a
 * budget, so the held retry (×`SOLVE_RETRY_BUDGET_FACTOR`) never fires. ⚠ The plan is still the same on every
 * machine (nothing reads a clock), but where the upgrade window cuts the full pass at the defaults the plan may
 * differ from the default's. Only Stop (or the backstop, when on) ends a solve that does not end by itself.
 */
export const SOLVER_BUDGET_NO_LIMIT = 0;
/** ⛓ SOLVER LIMIT OFF — the ENGINE value of "backstop off": 0 ms (the Flash panel's "Backstop off" checkbox writes it). */
export const SOLVE_BACKSTOP_OFF = 0;
/** ⛓ SOLVER LIMIT OFF — the named failure Stop gives the goal (the worker is terminated; nothing is played). */
export const SOLVE_STOPPED_BY_PLAYER = 'the solve was stopped by the player';

/**
 * ⛓ SOLVER LIMIT OFF — read a budget KNOB: a positive finite number is that budget, 0
 * (`SOLVER_BUDGET_NO_LIMIT`) is "no limit", anything else (null, '', negative, NaN) is `fallback` (the
 * runtime's own budget). One rule for every runtime.
 */
export function budgetKnob(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback;
    const n = Number(v);
    if (n === SOLVER_BUDGET_NO_LIMIT) return SOLVER_BUDGET_NO_LIMIT;
    return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** ⛓ SOLVER LIMIT OFF — read a backstop KNOB (ms): positive finite = that, 0 = off, anything else = `fallback`. */
export function backstopKnob(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback;
    const n = Number(v);
    if (n === SOLVE_BACKSTOP_OFF) return SOLVE_BACKSTOP_OFF;
    return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** ⛓ SOLVER LIMIT OFF — is this budget a limit (a positive finite number)? */
export const budgetLimited = (b) => Number.isFinite(b) && b > 0;
/** ⛓ SOLVER LIMIT OFF — has this backstop (ms) passed? Off (0) never passes. */
export const backstopPassed = (backstopMs, elapsedMs) => backstopMs > 0 && elapsedMs > backstopMs;
/** ⛓ SOLVER LIMIT OFF — how a budget reads in a message: `640 work units`, or `no work limit`. */
export const budgetText = (b) => (budgetLimited(b) ? `${b} work units` : 'no work limit');
/** ⛓ SOLVER LIMIT OFF — a failure's budget clause: `the solve's own budget is 640 work units` / `the solve had no work limit`. */
export const ownBudgetClause = (b) => (budgetLimited(b) ? `the solve's own budget is ${b} work units` : 'the solve had no work limit');

/**
 * ⛓ SHOULD-STOP → DETERMINISTIC BUDGET — the upgrade window a solve gives its
 * later passes, in work units from the attempt's start: a non-positive /
 * non-finite / absent window is the WHOLE budget, and a window is never
 * longer than the budget it runs under. The knob is
 * `flashPanel.seedlingSolverUpgradeWindowWork` (the JS page's
 * `?solverUpgradeWindowWork=`).
 */
export function upgradeWindowWork(budgetWork, windowWork = null) {
    const w = Number(windowWork);
    return windowWork !== null && Number.isFinite(w) && w > 0 ? Math.min(w, budgetWork) : budgetWork;
}

/**
 * ⛓ DETERMINISTIC BUDGET — one attempt's work clock: the hook calls its passes have made. ⛓ seedling-held-retry-continue
 * — `rebase(n)` takes `n` units off the count (a continued attempt starts its pass's count again, as a held retry's
 * fresh clock would), and answers the new count.
 */
export function createWorkClock() {
    let units = 0;
    return { tick() { units += 1; return units; }, rebase(n) { units -= n; return units; }, get units() { return units; } };
}

/**
 * ⛓ SHOULD-STOP → DETERMINISTIC BUDGET — one pass's `solveSegment` deadline
 * (`shouldStop`), or null (today's search exactly). It counts every call on
 * the attempt's `work` clock and answers from the count alone — ⛔ NO CLOCK:
 *   every pass        every site trips once the attempt has spent `budgetWork`
 *                     units — LOSSY (a slow refusal refuses by name, the ⏱
 *                     clause); with a plan in hand nothing a later pass says
 *                     can replace it but a shorter plan (`betterAnswer`);
 *   `stop: 'window'` (the full pass) with a plan IN HAND, EVERY site at the
 *                     UPGRADE WINDOW too (⛓ WINDOW WHOLE PASS, ⚖ the user,
 *                     2026-10-06: *"Yes, stop the whole pass"*). A trip at
 *                     `sword-dash` still returns a partial dash schedule; a
 *                     trip anywhere else refuses the pass by name — and a
 *                     refusal never replaces the plan in hand (`betterAnswer`),
 *                     so the cut is LOSSLESS for that plan. What it gives up is
 *                     an upgrade the pass would have found after the window.
 *                     With NO plan in hand the full pass is the only search:
 *                     no window, the whole budget (as before).
 *   `dashOnly`        ⛓ DASH-ONLY WINDOW (`dashOnlyWindowHook.js`, default
 *                     OFF; DS's shape (c)) — the window counts ONLY the pass's
 *                     `sword-dash` asks (one dash preview = one unit) and trips
 *                     only there; every other site runs on the whole budget.
 *                     The budget still counts every ask. OFF = the rule above.
 *   `refill`          ⛓ L12-DASH (`DASH_WINDOW_REFILL`'s `dash-refill` pass only; with `dashOnly`): the dash
 *                     asks are counted since the scan's last ACCEPTED window, so a scan still certifying windows
 *                     is not cut. Absent = the rules above exactly.
 *   `extend`          ⛓ seedling-held-retry-continue (`solveAnytime`'s continue): `(site) => newBudget | null`, asked
 *                     ONCE, at the ask that would first trip the budget; a number is the budget from then on (the
 *                     callee has rebased `work`, so the ask is counted again on the new count), null trips as before.
 *                     Absent = the rules above exactly.
 * `limit` records which bound tripped first ('window' / 'budget'), for the
 * pass row. No budget (the in-place service) → no deadline at all.
 */
export function passShouldStop(p, { budgetWork = null, windowWork = null, planInHand = false, work, limit = {}, dashOnly = false,
    refill = false, extend = null }) {
    if (!(Number.isFinite(budgetWork) && budgetWork > 0)) return null;
    const windowAt = p.stop === 'window' && planInHand ? upgradeWindowWork(budgetWork, windowWork) : null;
    if (dashOnly && windowAt !== null) {
        let dashAsks = 0;
        // ⛓ L12-DASH — the `dash-refill` pass only (`refill`; `DASH_WINDOW_REFILL`, `=0` ⇒ never asked): an accepted
        // dash window refills the window
        let accepts = refill ? dashWindowAcceptCount() : null;
        const dashStop = withUnitsLeft((site) => {
            let n = work.tick();
            if (n > budgetWork && extend !== null && limit.first === undefined) {
                const next = extend(site);
                extend = null; // asked once
                if (next !== null) { budgetWork = next; n = work.units; }
            }
            if (n > budgetWork) { limit.first ??= 'budget'; return true; }
            if (site !== 'sword-dash') return false;
            if (accepts !== null && dashWindowAcceptCount() !== accepts) { accepts = dashWindowAcceptCount(); dashAsks = 0; }
            dashAsks += 1;
            if (dashAsks > windowAt) { limit.first ??= 'window'; return true; }
            return false;
        }, () => budgetWork - work.units, work);
        // ⛓ L12-DASH-2 — the window's size (a read), for the scan `planSwordDash` keeps off this pass's books
        Object.defineProperty(dashStop, 'dashWindow', { value: windowAt });
        return dashStop;
    }
    return withUnitsLeft((site) => {
        let n = work.tick();
        if (n > budgetWork && extend !== null && limit.first === undefined) {
            const next = extend(site);
            extend = null; // asked once
            if (next !== null) { budgetWork = next; n = work.units; }
        }
        if (n > budgetWork) { limit.first ??= 'budget'; return true; }
        if (windowAt !== null && n > windowAt) { limit.first ??= 'window'; return true; }
        return false;
    }, () => Math.min(budgetWork, windowAt ?? budgetWork) - work.units, work);
}

/**
 * ⛓ hammer-phase PIT RUNG BUDGET (slice `seedling-hammer-pit-budget`) — a pass deadline's READ of what it has left:
 * `shouldStop.unitsLeft()` = the units before its nearest work bound trips (the budget, or the window when it counts
 * every ask). Asking it spends nothing and decides nothing here; the solver reads it only inside `PIT_LANDING_PICK`
 * (OFF) to give each sibling pit attempt a share (`pitLandingPick.pitSiblingShare`).
 */
function withUnitsLeft(shouldStop, left, work) {
    Object.defineProperty(shouldStop, 'unitsLeft', { value: () => Math.max(0, left()) });
    // ⛓ hammer-phase SHOVE BOUND — the work clock every pass of this request ticks (a read: the solver keys the shove
    // rung's pool on it, so one request's passes share one pool; `bulbShove.bulbShovePool`)
    Object.defineProperty(shouldStop, 'workClock', { value: work });
    return shouldStop;
}

/** ⛓ SHOULD-STOP — the deadline a pass's answer tripped (`solveSegment`'s `deadline`), or null. */
export const deadlineOf = (answer) => (answer?.ok ? answer.plan?.deadline : answer?.deadline) ?? null;

/**
 * ⛓ ANYTIME — does the answer `next` (a later pass) replace `best` (the one in
 * hand)? A PLAN beats no plan; between two plans the later replaces the
 * earlier only with STRICTLY FEWER TICKS (`solution.length` = game ticks to
 * the goal) — a tie keeps the plan found first, which is the cheaper search's
 * (L71 kit: both passes the same 527 ticks, the dashless one is kept). With
 * no plan in hand, a later REFUSAL is the fuller search's word and replaces
 * an earlier one; a skipped pass never replaces anything.
 */
export function betterAnswer(best, next) {
    if (!next || next.kind === 'skipped') return false;
    if (!best || best.kind === 'skipped') return true;
    if (best.ok) {
        // ⛓ HIT-AWARE ANSWER (OFF) — between two plans with DIFFERENT model hit verdicts, the hitless one wins.
        const verdict = HIT_AWARE_ANSWER.enabled && next.ok === true ? hitVerdictOrder(best.plan, next.plan) : null;
        if (verdict !== null) return verdict;
        // ⛓ FEWER-HITS RANK (OFF) — between two plans that BOTH take a hit: fewer hits, then fewer deaths, then ticks.
        const fewer = FEWER_HITS_RANK.enabled && next.ok === true ? fewerHitsOrder(best.plan, next.plan) : null;
        if (fewer !== null) return fewer;
        return next.ok === true && next.plan.solution.length < best.plan.solution.length;
    }
    // ⛓ DETERMINISTIC BUDGET — a refusal cut by its deadline is not the fuller search's word: it never
    // replaces a refusal that was not cut (the dashless decline leads, as when a page cut the full pass).
    if (!next.ok && next.deadline && !best.deadline) return false;
    return true;
}

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE HIT-TIEBREAK — **THE ANYTIME RANKING READS THE MODEL'S OWN HIT VERDICT**
 * (`HIT_AWARE_ANSWER`, ON by default since the HIT-FLIP; `SEEDLING_HIT_AWARE_ANSWER=0` opts out). ⚖ The user,
 * 2026-11-17: *"Slice it now (Recommended)"* (`CC/docs/cloud-reports/seedling-hammer-hit-tiebreak.md`); the flip,
 * 2026-11-18T04:33Z: *"Flip ON, 3 sweeps (Recommended)"*.
 *
 * MEASURED: `betterAnswer` kept the later pass's plan on length alone, so a shorter plan the MODEL plays into a hit
 * beat a longer one it plays hitless (L30 `bosslock@64,32` from L31: dashless 255 t hitless, full 191 t three hits and
 * a death; L12 `bosslock@416,240` from L95 under FADE_MOVE: dashless 680 t hitless, full 632 t two punches). Both
 * verdicts are the model's: the run each pass's segment ENDED on (the shadow, or the fork a rewind adopted) holds the
 * hits in its `playerHits` ledger and the deaths in its rows — nothing the game alone sees.
 *
 * ON: `solveFromTape` stamps each plan with `modelHits` (`{hits, deaths}`: the ledger rows and deaths the plan's own
 * ticks added, the prefix excluded), and `betterAnswer` ranks two plans whose verdicts differ by the verdict alone — a
 * plan the model predicts hitless beats one it predicts takes a hit, whatever their lengths. Same verdict (or a plan
 * with no stamp) → today's rule (strictly fewer ticks; a tie keeps the first). Refusals and skipped passes: unchanged.
 * OFF: no stamp, no read — byte-identical.
 *
 * ⛓ THE THREAD: `betterAnswer` runs inside `solveAnytime`, i.e. in the page's SOLVE WORKER (and in node); no
 * main-thread mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_HIT_AWARE_ANSWER=0`) is the
 * whole page wiring. `withHitAwareAnswer(enabled, fn)` for a row.
 */
export const HIT_AWARE_ANSWER = { enabled: globalThis.process?.env?.SEEDLING_HIT_AWARE_ANSWER !== '0' };
export const HIT_AWARE_ANSWER_DEFAULT = true;

/** Run `fn` with `HIT_AWARE_ANSWER` set to `enabled`, restoring the previous value. */
export function withHitAwareAnswer(enabled, fn) {
    const was = HIT_AWARE_ANSWER.enabled;
    HIT_AWARE_ANSWER.enabled = enabled === true;
    try { return fn(); } finally { HIT_AWARE_ANSWER.enabled = was; }
}

/** ⛓ HIT-AWARE ANSWER — does the model predict `plan` takes a hit (or dies)? null = the plan carries no verdict. */
export function planTakesHit(plan) {
    const m = plan?.modelHits;
    if (!m || typeof m !== 'object') return null;
    return (m.hits ?? 0) > 0 || (m.deaths ?? 0) > 0;
}

/**
 * ⛓ HIT-AWARE ANSWER — the verdict order of two plans: true = `next` (hitless) beats `best` (hit), false = `best`
 * (hitless) beats `next` (hit), null = the same verdict, or either plan unknown (today's length rule decides).
 */
export function hitVerdictOrder(bestPlan, nextPlan) {
    const b = planTakesHit(bestPlan);
    const n = planTakesHit(nextPlan);
    if (b === null || n === null || b === n) return null;
    return b && !n;
}

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE FEWER-HITS — **A THIRD, HIT-AVOIDING PASS** (`HIT_AVOID_PASS`, ON by default since the FH flip,
 * 2026-11-20: *"Flip it after landing (Recommended)"*; `SEEDLING_HIT_AVOID_PASS=0` opts out)
 * and **FEWER HITS FIRST BETWEEN TWO HIT PLANS** (`FEWER_HITS_RANK`, OFF; `SEEDLING_FEWER_HITS_RANK=1`). ⚖ The user,
 * 2026-11-19: *"Fewer-hits ranking (Recommended)"* (`CC/docs/cloud-reports/seedling-hammer-fewer-hits.md`).
 *
 * MEASURED (page, seed 1, L30 `bosslock@64,32` from L28): the leg's hit is a CONTINUATION's — an item delivery replans
 * the walk at t57 or t58 (the page's timing), and from t57 BOTH passes of the replan take a hit (dashless 103 t, full
 * 101 t, one hit each) while from t58 the full pass is hitless (98 t). The same request with ONE idle tick first gives
 * a hitless dashless plan (96 t + 1). The hit is a PHASE question: the bodies' motion against the start tick.
 *
 * HIT_AVOID_PASS ON: when the passes are done and the plan in hand still takes a model hit (`planTakesHit`; it needs
 * the `modelHits` stamp, i.e. `HIT_AWARE_ANSWER` ON), the FIRST pass's search is re-run from a start `delay` ticks
 * later (`delay` = 1 … `HIT_AVOID_MAX_DELAY`, the player standing still — empty key sets — for those ticks), and the
 * first plan the model plays hitless over the idle ticks AND its own is the pass's answer (`pass: 'hit-avoid'`, its
 * `delay`). Its ticks are counted from the original start (the idle ticks are the plan's first ticks), so the ranking
 * compares like with like; a hitless plan beats the hit one by `betterAnswer`'s verdict rule. It runs on the attempt's
 * work clock: the budget still binds, and the pass itself stops after `upgradeWindowWork` units of its own (the
 * "upgrade briefly, then ship" rule). It costs nothing on a leg whose plan is hitless — it never runs there.
 * ⚖ No-hit logic: the pass only ever ADDS a hitless candidate; it never makes a hit plan acceptable.
 *
 * FEWER_HITS_RANK ON: between two plans with the SAME verdict and both taking a hit, fewer model hits wins, then
 * fewer deaths, then strictly fewer ticks (a tie keeps the first). A fallback improvement only.
 *
 * OFF (both): the pass never runs and `betterAnswer` never reads the counts — byte-identical.
 * ⛓ THE THREAD: both run inside `solveAnytime`, i.e. the page's SOLVE WORKER (and node); the worker's env channel
 * (`?seedlingSolverEnv=SEEDLING_HIT_AVOID_PASS=1`) is the whole page wiring. The pass does not post an `onPass`.
 */
export const HIT_AVOID_PASS = { enabled: globalThis.process?.env?.SEEDLING_HIT_AVOID_PASS !== '0' };
export const HIT_AVOID_PASS_DEFAULT = true;
export const FEWER_HITS_RANK = { enabled: globalThis.process?.env?.SEEDLING_FEWER_HITS_RANK === '1' };
export const FEWER_HITS_RANK_DEFAULT = false;
/** ⛓ HIT-AVOID PASS — the latest start (idle ticks before the search) the pass tries. A search bound, not a game value. */
export const HIT_AVOID_MAX_DELAY = 16;

/** Run `fn` with `HIT_AVOID_PASS` set to `enabled`, restoring the previous value. */
export function withHitAvoidPass(enabled, fn) {
    const was = HIT_AVOID_PASS.enabled;
    HIT_AVOID_PASS.enabled = enabled === true;
    try { return fn(); } finally { HIT_AVOID_PASS.enabled = was; }
}

/** Run `fn` with `FEWER_HITS_RANK` set to `enabled`, restoring the previous value. */
export function withFewerHitsRank(enabled, fn) {
    const was = FEWER_HITS_RANK.enabled;
    FEWER_HITS_RANK.enabled = enabled === true;
    try { return fn(); } finally { FEWER_HITS_RANK.enabled = was; }
}

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE STEP152 — **THE HIT-AVOID PASS ASKS THE SEARCH THE HIT PLAN CAME FROM**
 * (`HIT_AVOID_PLAN_PASS`, OFF; `SEEDLING_HIT_AVOID_PLAN_PASS=1`, `withHitAvoidPlanPass`). ⚖ The user, 2026-12-07:
 * *"Step 152 hitless (Recommended)"* (`CC/docs/cloud-reports/seedling-hammer-step152.md`).
 *
 * MEASURED (survey step 152, L40 "Totem Part 64,144", `SEEDLING_WALK_BLADE_ARM=1`): the ladder ships the FULL pass's
 * 2043-tick plan with one bomb hit; the hit-avoid pass then re-asks `passes[0]` — the DASHLESS search — and that
 * search refuses from every start 1 … `HIT_AVOID_MAX_DELAY` (16 tries, none hitless). The full pass's own search from
 * a later start inside the same 16 ticks plays hitless (2041 ticks counted from the original start). The pass the
 * hit-avoid asked was the wrong one, not the delays too few.
 *
 * ON: when the plan in hand takes a model hit and came from a pass other than `passes[0]`, the hit-avoid pass asks
 * THAT pass's search first (the search known to solve from this start), and `passes[0]`'s only if that found nothing
 * hitless — the same delays, the same work clock and window per try-set, the same `betterAnswer` rule (a hitless plan
 * only ever replaces a hit one). Its row and plan carry `of` (the pass asked). A plan whose pass is `passes[0]`, or a
 * hitless plan: nothing changes. OFF: never read — byte-identical. ⚖ No-hit logic: it only ever ADDS a hitless
 * candidate. ⛓ THE THREAD: inside `solveAnytime`, i.e. the page's SOLVE WORKER (and node); no main-thread mapper reads
 * it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_HIT_AVOID_PLAN_PASS=1`) is the whole page wiring.
 */
export const HIT_AVOID_PLAN_PASS = { enabled: globalThis.process?.env?.SEEDLING_HIT_AVOID_PLAN_PASS === '1' };
export const HIT_AVOID_PLAN_PASS_DEFAULT = false;

/** Run `fn` with `HIT_AVOID_PLAN_PASS` set to `enabled`, restoring the previous value. */
export function withHitAvoidPlanPass(enabled, fn) {
    const was = HIT_AVOID_PLAN_PASS.enabled;
    HIT_AVOID_PLAN_PASS.enabled = enabled === true;
    try { return fn(); } finally { HIT_AVOID_PLAN_PASS.enabled = was; }
}

/**
 * ⛓ STEP152 — the passes the hit-avoid pass asks, in order (pure): `[passes[0]]` OFF, or when the plan in hand came
 * from `passes[0]` (or names no pass of the list); ON otherwise `[the plan's pass, passes[0]]`.
 */
export function hitAvoidPassesFor(passes, plan, enabled = HIT_AVOID_PLAN_PASS.enabled) {
    const first = cheapestPass(passes);
    if (!enabled) return [first];
    const own = passes.find((p) => p.pass === plan?.pass) ?? null;
    return own === null || own === first ? [first] : [own, first];
}

/**
 * ⛓ FEWER-HITS RANK — the order of two plans that BOTH take a model hit: true = `next` wins, false = `best` wins,
 * null = not both hit, either unstamped, or equal hits and deaths (the length rule decides).
 */
export function fewerHitsOrder(bestPlan, nextPlan) {
    if (planTakesHit(bestPlan) !== true || planTakesHit(nextPlan) !== true) return null;
    const b = bestPlan.modelHits;
    const n = nextPlan.modelHits;
    if ((n.hits ?? 0) !== (b.hits ?? 0)) return (n.hits ?? 0) < (b.hits ?? 0);
    if ((n.deaths ?? 0) !== (b.deaths ?? 0)) return (n.deaths ?? 0) < (b.deaths ?? 0);
    return null;
}

/**
 * ⛓ HIT-AVOID PASS — `plan` (solved from a start `delay` idle ticks after the tape's end) re-based on the tape's end:
 * the idle ticks become its first ticks (`idleRows`: the row after each), its equips and dash ticks move `delay`
 * later, and `modelHits` adds the idle ticks' own (`idle`: `{hits, deaths}`).
 */
export function delayedPlan(plan, { delay, idleRows, idle, prefixLength }) {
    const shift = (m) => new Map([...m].map(([k, v]) => [k + delay, v]));
    const out = { ...plan, solution: [...Array.from({ length: delay }, () => new Set()), ...plan.solution],
        expected: [...idleRows, ...plan.expected.slice(1)], equipsAt: shift(plan.equipsAt), equipItems: shift(plan.equipItems),
        prefixLength, hitAvoidDelay: delay,
        ...(plan.trailingEquip ? { trailingEquip: plan.trailingEquip + delay } : {}),
        ...(plan.modelHits ? { modelHits: { hits: plan.modelHits.hits + idle.hits, deaths: plan.modelHits.deaths + idle.deaths } } : {}) };
    const dash = PLAN_DASH_TICKS.get(plan);
    if (dash) PLAN_DASH_TICKS.set(out, Object.freeze(dash.map((t) => t + delay)));
    return out;
}

/**
 * ⛓ HIT-AVOID PASS — the pass itself: `pass`'s search (`dashMode`) from each later start in turn, on the attempt's
 * `work` clock (the budget binds; the pass stops `windowWork` units after its own start, or the budget's when there is
 * no window). Returns `{answer, row}`: `answer` the first hitless plan (`pass: 'hit-avoid'`), or null; `row` the pass
 * row (`tries`, `delay`, `work`, `cut`: what ended it without a plan — never `limit`/`deadline`, which name a cut of
 * the shipped passes to a held retry).
 */
export function hitAvoidPass({ tape, pass, budgetWork = null, windowWork = null, work = createWorkClock(), clock = () => Date.now(),
    maxDelay = HIT_AVOID_MAX_DELAY }) {
    const t0 = clock();
    const w0 = work.units;
    const budgeted = Number.isFinite(budgetWork) && budgetWork > 0;
    const stopAt = budgeted ? Math.min(budgetWork, w0 + upgradeWindowWork(budgetWork, windowWork)) : null;
    let cut = null;
    const shouldStop = budgeted ? withUnitsLeft(() => { const n = work.tick(); if (n > stopAt) { cut ??= n > budgetWork ? 'budget' : 'window'; return true; } return false; },
        () => stopAt - work.units, work) : null;
    const { live: _live, ...rest } = tape;
    const run = replayTape({ staging: rest.staging, perTick: rest.perTick, levelSource: rest.levelSource,
        scratchPersistence: rest.scratchPersistence ?? false, equips: rest.equips ?? null, holds: rest.holds ?? null,
        capabilities: rest.capabilities ?? null });
    const hits0 = modelHitCount(run);
    const deaths0 = run.playerDeaths.length;
    const idleRows = [rowOf(run)];
    let answer = null;
    let tries = 0;
    for (let delay = 1; delay <= maxDelay && cut === null && answer === null; delay += 1) {
        run.advance(new Set());
        idleRows.push(rowOf(run));
        const idle = { hits: modelHitCount(run) - hits0, deaths: run.playerDeaths.length - deaths0 };
        if (idle.hits > 0 || idle.deaths > 0) break; // standing still is hit: a later start only adds that hit
        const perTick = [...rest.perTick, ...Array.from({ length: delay }, () => new Set())];
        tries += 1;
        const one = settleSolve(() => solveFromTape({ ...rest, perTick, live: liveOf(run), clock, dashMode: pass.dashMode,
            adds: pass.adds ?? null, shouldStop, fineCheckpoints: shouldStop !== null && FINE_CHECKPOINTS }));
        if (!one.ok || one.plan.deadline) continue;
        const plan = delayedPlan(one.plan, { delay, idleRows: [...idleRows], idle, prefixLength: rest.perTick.length });
        if (planTakesHit(plan) === false) answer = { ...one, pass: 'hit-avoid', plan: { ...plan, pass: 'hit-avoid' } };
    }
    const row = { pass: 'hit-avoid', ok: answer !== null, kind: null, ticks: answer ? answer.plan.solution.length : null,
        ms: Math.round(clock() - t0), ...(budgeted ? { work: work.units - w0 } : {}), tries,
        ...(answer ? { delay: answer.plan.hitAvoidDelay, modelHits: { ...answer.plan.modelHits } } : {}), ...(cut ? { cut } : {}) };
    return { answer, row };
}

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE L12-DASH — **A FULL PASS THE DASH-ONLY WINDOW CUT IS ASKED ONCE MORE, WITH A WINDOW THAT
 * REFILLS** (`DASH_WINDOW_REFILL`, solverBot, ON by default; `SEEDLING_DASH_WINDOW_REFILL=0` opts out, `withDashWindowRefill`). ⚖ The user,
 * 2026-12-05: *"Investigate why the solver gives up on finding dash opportunities in L12."* (the JS runtime page).
 *
 * MEASURED (`Archipelago-CC-history:CC/docs/cloud-reports/seedling-hammer-l12-dash.md`): the long L12 corridors' full pass is cut by the
 * dash-only window (85 `sword-dash` asks) while its scan is still certifying windows — four previews a start tick, so
 * the cut lands ~20 rejected start ticks in — and only the windows accepted before it ship (`DASH_KEEP_PARTIAL`).
 * A window refilled INSIDE that pass was measured and rejected: the fuller dash plan can make the pass refuse later
 * (its walk leaves the room at another time), which loses the partial the cut pass had kept.
 *
 * ON: when the passes are done, the plan in hand came through, and a `stop: 'window'` pass was cut by the window
 * (`limit: 'window'`) under the dash-only window, that pass's search runs once more on the attempt's work clock to the
 * BUDGET, its window counting the `sword-dash` asks since the scan's last accepted window (`passShouldStop`'s
 * `refill`). Its plan replaces the one in hand only when `betterAnswer` prefers it (strictly fewer ticks; a hitless
 * plan over a hit one under `HIT_AWARE_ANSWER`), so it only ever ADDS a candidate: never a longer plan, never a hit
 * over a hitless one. Its row is `{pass: 'dash-refill', …, cut}` (never `limit`/`deadline`, which name a cut of the
 * shipped passes to a held retry). OFF (`=0`): never runs. ⛓ THE THREAD: inside `solveAnytime`, i.e. the
 * page's SOLVE WORKER (and node); the worker's env channel is the whole page wiring. It posts no `onPass`.
 */
export function dashRefillPass({ tape, pass, budgetWork = null, windowWork = null, work = createWorkClock(), clock = () => Date.now() }) {
    const t0 = clock();
    const w0 = work.units;
    const limit = {};
    const shouldStop = passShouldStop(pass, { budgetWork, windowWork, planInHand: true, work, limit, dashOnly: true, refill: true });
    const one = settleSolve(() => solveFromTape({ ...tape, clock, dashMode: pass.dashMode, adds: pass.adds ?? null,
        shouldStop, fineCheckpoints: shouldStop !== null && FINE_CHECKPOINTS }));
    const answer = one.ok ? { ...one, pass: 'dash-refill', plan: { ...one.plan, pass: 'dash-refill' } } : null;
    const cut = deadlineOf(one) ? (limit.first ?? 'deadline') : null;
    const row = { pass: 'dash-refill', ok: one.ok === true, kind: one.kind ?? null, ticks: answer ? answer.plan.solution.length : null,
        ms: Math.round(clock() - t0), work: work.units - w0, ...(cut ? { cut } : {}),
        ...(answer && answer.plan.modelHits ? { modelHits: { ...answer.plan.modelHits } } : {}) };
    return { answer, row };
}

/** ⛓ L12-DASH — does `DASH_WINDOW_REFILL` ask its pass of these rows? (a `window` pass cut by the dash-only window) */
export const dashRefillAsks = (rows, best) => best?.ok === true && best.kind !== 'divergence'
    && rows.some((r) => r.limit === 'window' && r.deadline === 'sword-dash');

/**
 * ⛓ L12-DASH — the pass `DASH_WINDOW_REFILL` asks once more: the `stop: 'window'` pass of `passes` whose row the window
 * cut, or null when none of `passes` matches (the caller's list no longer holds it, or names it otherwise). Null ⇒ no
 * refill: before this guard `dashRefillPass` was handed `undefined` and threw out of `solveAnytime` (`p.stop`).
 */
export const dashRefillPassOf = (passes, rows) => (passes ?? [])
    .find((q) => q?.stop === 'window' && rows.some((r) => r.pass === q.pass && r.limit === 'window')) ?? null;

/** ⛓⛓ hammer-phase L39-ARRIVAL-HIT (`HIT_PLAN_RETRY`, ON by default): the switch lives in `hitPlanRetry.js` (read on the page's main thread). */
export { HIT_PLAN_RETRY, HIT_PLAN_RETRY_DEFAULT, hitPlanHeldOpen, hitPlanRetryAsks, withHitPlanRetry } from './hitPlanRetry.js';

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE CHASER-STAND — **A PLAN THAT STILL BILLS A HIT ASKS THE STRIKE'S STAND OF THE LOBBER, ONCE**
 * (`HIT_AVOID_STAND_BOMBS`, OFF; `SEEDLING_HIT_AVOID_STAND_BOMBS=1`, `withHitAvoidStandBombs(enabled, fn)`). ⚖ The user,
 * 2026-11-26: *"Chaser-stand fix (Recommended)"* (`CC/docs/cloud-reports/seedling-hammer-chaser-stand.md`).
 *
 * MEASURED (re-measure-8's P1 32:10 swept over 16 arrival clocks, under all4): `PRESS_KILL_STRIKE_BOMBS` ON everywhere
 * removes the strike-stand bomb (seam +7: 719 t 1 h → 582 t 0 h) but refuses three clocks all4 solves hitless — its
 * stand question prices a stand the drive, re-deriving, never makes (seam −60: the refused cell is never reached and
 * the bomb lands elsewhere). Asked only AFTER the ladder, and only of a plan that still bills a hit, it cannot cost a
 * hitless plan: ON, when the passes and the hit-avoid pass are done and the plan in hand still takes a model hit
 * (`planTakesHit`), the FIRST pass's search runs once more with `PRESS_KILL_STRIKE_BOMBS` ON, on the attempt's work
 * clock to the attempt's budget (no window: the plan in hand is shipped if the try is cut); its plan replaces the one
 * in hand only when the model plays it hitless and `betterAnswer` prefers it. ⚖ No-hit logic: it only ever ADDS a
 * hitless candidate. Where the room holds no lobber the stand question reads nothing and the try repeats the first
 * pass. Already ON (`PRESS_KILL_STRIKE_BOMBS`), it does not run. OFF: never runs — byte-identical.
 * ⛓ THE THREAD: inside `solveAnytime`, i.e. the page's SOLVE WORKER (and node). It posts no `onPass`.
 */
export const HIT_AVOID_STAND_BOMBS = { enabled: globalThis.process?.env?.SEEDLING_HIT_AVOID_STAND_BOMBS === '1' };
export const HIT_AVOID_STAND_BOMBS_DEFAULT = false;
/** ON only: tries made / tries whose hitless plan replaced the one in hand (an instrument; nothing that decides reads it). */
export const HIT_AVOID_STAND_BOMBS_COUNTS = { tried: 0, replaced: 0 };

/** Run `fn` with `HIT_AVOID_STAND_BOMBS` set to `enabled`, restoring the previous value. */
export function withHitAvoidStandBombs(enabled, fn) {
    const was = HIT_AVOID_STAND_BOMBS.enabled;
    HIT_AVOID_STAND_BOMBS.enabled = enabled === true;
    try { return fn(); } finally { HIT_AVOID_STAND_BOMBS.enabled = was; }
}

/**
 * ⛓ `HIT_AVOID_STAND_BOMBS` — the try itself: `pass`'s search under `PRESS_KILL_STRIKE_BOMBS`, on `work` to `budgetWork`.
 * `{answer, row}`: `answer` a hitless plan (`pass: 'stand-bombs'`) or null; `row` the pass row (`cut` when the budget
 * ended it — never `limit`/`deadline`, which name a cut of the shipped passes to a held retry). Already ON ⇒ no try.
 */
export function standBombsPass({ tape, pass, budgetWork = null, work = createWorkClock(), clock = () => Date.now() }) {
    const t0 = clock();
    const w0 = work.units;
    const budgeted = Number.isFinite(budgetWork) && budgetWork > 0;
    if (PRESS_KILL_STRIKE_BOMBS.enabled) return { answer: null, row: { pass: 'stand-bombs', ok: false, kind: 'skipped', ticks: null, ms: 0 } };
    let cut = null;
    const shouldStop = budgeted ? withUnitsLeft(() => { if (work.tick() > budgetWork) { cut ??= 'budget'; return true; } return false; },
        () => budgetWork - work.units, work) : null;
    const one = withPressKillStrikeBombs(true, () => settleSolve(() => solveFromTape({ ...tape, clock, dashMode: pass.dashMode,
        adds: pass.adds ?? null, shouldStop, fineCheckpoints: shouldStop !== null && FINE_CHECKPOINTS })));
    const hitless = one.ok && !one.plan.deadline && planTakesHit(one.plan) === false;
    const answer = hitless ? { ...one, pass: 'stand-bombs', plan: { ...one.plan, pass: 'stand-bombs' } } : null;
    const row = { pass: 'stand-bombs', ok: answer !== null, kind: one.ok ? null : (one.kind ?? null),
        ticks: one.ok ? one.plan.solution.length : null, ms: Math.round(clock() - t0), ...(budgeted ? { work: work.units - w0 } : {}),
        ...(one.ok && one.plan.modelHits ? { modelHits: { ...one.plan.modelHits } } : {}), ...(cut ? { cut } : {}) };
    return { answer, row };
}

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE F1-REFUSAL — **A LADDER THAT REFUSES IN A LOBBER ROOM ASKS ITS WIDEST PASS AGAIN, THE STRIKE'S
 * STAND ASKING THE LOBBER, ONCE** (`REFUSAL_STAND_BOMBS`, OFF; `SEEDLING_REFUSAL_STAND_BOMBS=1`,
 * `withRefusalStandBombs(enabled, fn)`). ⚖ The user, 2026-11-26: *"F1 refusal follow-up"*
 * (`CC/docs/cloud-reports/seedling-hammer-f1-refusal.md`).
 *
 * MEASURED (re-measure-9's F1 32:10, under PKSW+PKRB+DSS+OAC+HSB): every pass refuses — the dashless pass on the
 * latched hold after the kill (a bomb in flight lands on every walk out at its 16th tick; LATCHED_HOLD_MOVE is asked and
 * finds no cell), the full pass on a death by a strike-stand bomb (the stand `PRESS_KILL_STRIKE_BOMBS` prices). HSB asks
 * only a plan that bills a hit, so a refusal never reaches it. ON, when the ladder (and hit-avoid, and HSB) leaves a
 * REFUSAL, no pass was cut by the budget (that is the held retry's), and a press kill of this attempt derived a strike
 * with bombs in play (`STRIKE_STAND_LOBBER`, so the stand question reads something), the LAST pass — the ladder's widest
 * search — runs once more under `PRESS_KILL_STRIKE_BOMBS` (`standBombsPass`, on the attempt's work clock to the attempt's
 * budget, no window, a cut is the row's `cut`, never `limit`). Its plan is kept only when the model plays it hitless.
 * ⚖ No-hit logic: it only ever replaces a refusal with a hitless plan; a solve never reaches it. OFF: never armed,
 * never runs — byte-identical. ⛓ THE THREAD: inside `solveAnytime`, i.e. the page's SOLVE WORKER (and node).
 */
export const REFUSAL_STAND_BOMBS = { enabled: globalThis.process?.env?.SEEDLING_REFUSAL_STAND_BOMBS === '1' };
export const REFUSAL_STAND_BOMBS_DEFAULT = false;
/** ON only: attempts that ended in a refusal / of those, the lobber read nothing / tries made / tries that replaced it. */
export const REFUSAL_STAND_BOMBS_COUNTS = { refusals: 0, noLobber: 0, tried: 0, replaced: 0 };

/** Run `fn` with `REFUSAL_STAND_BOMBS` set to `enabled`, restoring the previous value. */
export function withRefusalStandBombs(enabled, fn) {
    const was = REFUSAL_STAND_BOMBS.enabled;
    REFUSAL_STAND_BOMBS.enabled = enabled === true;
    try { return fn(); } finally { REFUSAL_STAND_BOMBS.enabled = was; }
}

/**
 * ⛓ `REFUSAL_STAND_BOMBS` — the decision: should a ladder that ended in `best`, with pass rows `rows`, ask the try?
 * `lobberSeen` is `STRIKE_STAND_LOBBER`'s count over the ladder. Pure.
 */
export function refusalStandBombsAsks(best, rows, lobberSeen) {
    if (best?.ok !== false || best.kind !== 'refusal') return false;
    if ((rows ?? []).some((r) => r.limit === 'budget')) return false;
    return lobberSeen > 0;
}

/**
 * ⛓ `REFUSAL_STAND_BOMBS` — the try: `standBombsPass` of `pass`, its row and answer named `refusal-stand-bombs`.
 */
export function refusalStandBombsPass({ tape, pass, budgetWork = null, work = createWorkClock(), clock = () => Date.now() }) {
    const { answer, row } = standBombsPass({ tape, pass, budgetWork, work, clock });
    const named = answer ? { ...answer, pass: 'refusal-stand-bombs', plan: { ...answer.plan, pass: 'refusal-stand-bombs' } } : null;
    return { answer: named, row: { ...row, pass: 'refusal-stand-bombs', from: pass?.pass ?? null } };
}

/** ⛓ HIT-AWARE ANSWER — the model's `playerHits` ledger length of `run` (0 when the run keeps none). */
function modelHitCount(run) {
    if (typeof run?.ledger === 'function') return run.ledger('playerHits').length;
    return Array.isArray(run?.playerHits) ? run.playerHits.length : 0;
}

/**
 * ⛓ ANYTIME — run `passes` in order, each a `solveFromTape` of the same tape,
 * and answer with the best (`betterAnswer`). `onPass(answer, best, index)`
 * hears every pass as it lands (the worker posts it: the page keeps `best` as
 * its PROVISIONAL plan, so a budget expiry in a later pass plays it). A
 * divergence ends at once (the page's bug — every later pass replays the same
 * shadow). Every answer is stamped with its `pass`, and the result carries
 * `passes`: one `{pass, ok, kind, ticks, ms}` row per pass that ran.
 */
export function solveAnytime(request, { passes = ANYTIME_PASSES, onPass = () => {}, clock = request.clock ?? (() => Date.now()) } = {}) {
    // ⛓ DASH-SHAPE STAMP — the DASH-ONLY WINDOW arm below, for solverBot's three SEEDLING DB switches (`dashShape`,
    // the off-default keys only, `dashShapeHook.js`): solved inside their `with…` scopes in whichever module instance
    // runs it, and every answer carries the shape (all three keys) the switches READ.
    if (request.dashShape && typeof request.dashShape === 'object') {
        const { dashShape, ...rest } = request;
        let ran = null;
        const stamp = (a) => {
            if (!a || ran === null) return a;
            a.dashShape = { ...ran };
            if (a.ok && a.plan) a.plan.dashShape = { ...ran };
            return a;
        };
        const out = withDashShape(dashShape, () => {
            ran = dashShapeRead();
            return solveAnytime(rest, { passes, clock, onPass: (one, best, index) => onPass(stamp(one), stamp(best), index) });
        });
        return stamp(out);
    }
    // ⛓ DASH-ONLY WINDOW — the AXE_DODGE arm below, for `DASH_ONLY_WINDOW` (`dashOnlyWindow`, a boolean, off-default
    // only): solved under it in whichever module instance runs it, and every answer says so.
    if (typeof request.dashOnlyWindow === 'boolean') {
        const { dashOnlyWindow, ...rest } = request;
        // The stamp is the value this instance's switch READ while it solved, not the request's echo.
        let ran = null;
        const stamp = (a) => {
            if (!a || ran === null) return a;
            a.dashOnlyWindow = ran;
            if (a.ok && a.plan) a.plan.dashOnlyWindow = ran;
            return a;
        };
        const out = withDashOnlyWindow(dashOnlyWindow, () => {
            ran = DASH_ONLY_WINDOW.enabled;
            return solveAnytime(rest, { passes, clock, onPass: (one, best, index) => onPass(stamp(one), stamp(best), index) });
        });
        return stamp(out);
    }
    // ⛓ AXE_DODGE HOOK — the CONTACT arm below, for fidelity's `AXE_DODGE_ASK_PER_PREVIEW` (`axeDodgeAskPerPreview`,
    // a boolean, off-default only): solved under it in whichever module instance runs it, and every answer says so.
    if (typeof request.axeDodgeAskPerPreview === 'boolean') {
        const { axeDodgeAskPerPreview, ...rest } = request;
        // The stamp is the value this instance's switch READ while it solved, not the request's echo.
        let ran = null;
        const stamp = (a) => {
            if (!a || ran === null) return a;
            a.axeDodgeAskPerPreview = ran;
            if (a.ok && a.plan) a.plan.axeDodgeAskPerPreview = ran;
            return a;
        };
        const out = withAxeDodgeAsk(axeDodgeAskPerPreview, () => {
            ran = AXE_DODGE_ASK_PER_PREVIEW.enabled;
            return solveAnytime(rest, { passes, clock, onPass: (one, best, index) => onPass(stamp(one), stamp(best), index) });
        });
        return stamp(out);
    }
    // ⛓ CONTACT HOOK — the KILLLOCK arm below, for the model's contact switches (`contactFidelity`, off-default
    // only): solved under the stamped set in whichever module instance runs it, and every answer says so.
    if (request.contactFidelity) {
        const { contactFidelity, ...rest } = request;
        // The stamp is the set this instance's switches READ while it solved, not the request's echo.
        let ran = null;
        const stamp = (a) => {
            if (!a || !ran) return a;
            a.contactFidelity = { ...ran };
            if (a.ok && a.plan) a.plan.contactFidelity = { ...ran };
            return a;
        };
        const out = withContactFidelity(normalizeContactFidelity(contactFidelity), () => {
            ran = { ...CONTACT_FIDELITY };
            return solveAnytime(rest, { passes, clock, onPass: (one, best, index) => onPass(stamp(one), stamp(best), index) });
        });
        return stamp(out);
    }
    // ⛓ KILLLOCK HOOK — a request stamped with a switch set (`killLockBodies`, off-default only) is solved under
    // it, in whichever module instance runs it (a worker's own copy included), and every answer says so.
    if (request.killLockBodies) {
        const { killLockBodies, ...rest } = request;
        // The stamp is the set this instance's switches READ while it solved, not the request's echo.
        let ran = null;
        const stamp = (a) => {
            if (!a || !ran) return a;
            a.killLockBodies = { ...ran };
            if (a.ok && a.plan) a.plan.killLockBodies = { ...ran };
            return a;
        };
        const out = withKillLockBodies(normalizeKillLockBodies(killLockBodies), () => {
            ran = { ...KILLLOCK_BODIES };
            return solveAnytime(rest, { passes, clock, onPass: (one, best, index) => onPass(stamp(one), stamp(best), index) });
        });
        return stamp(out);
    }
    // ⛓ hammer-phase (`CORNER_SMOOTH` and the six L40-COMBAT rules, all OFF ⇒ not reached): a refusal is solved once more without the switch
    const [secondTry] = openSecondTries();
    if (secondTry) return solveWithSecondTry(secondTry, request, { passes, onPass, clock });
    // ⛓ hammer-firewand (`LAVATRAP_FERRY`, OFF ⇒ not reached): the ride's cap — `ferryTried` in, `ferryRode` out
    if (ferryUnwatched()) return ferryWatched(request, budgetCut, (r) => solveAnytime(r, { passes, onPass, clock }));
    // ⛓ hammer-phase L102 CLOCK (`WALL_LANE_LEASH_STALL`, OFF ⇒ not reached): the ladder without the arm, then its cuts
    if (WALL_LANE_LEASH_STALL.enabled && !WALL_LANE_LEASH_STALL_SELECT.nested) {
        return leashCutSeries(request, { passes, onPass, clock });
    }
    // ⛓ hammer-firewand D3 (`FRONTIER_DOOR_RETRY`) — a refusal is solved once more starting with the other door
    if (request.laterAsk !== true && frontierDoorRetryOpen()) return frontierDoorRetry(request, { passes, onPass, clock });
    let best = null;
    let last = null;
    const rows = [];
    // ⛓ DETERMINISTIC BUDGET — the request's budget and upgrade window, in WORK units (absent in place), on
    // ONE work clock from this attempt's start. `clock` only times the rows (`ms`); it decides nothing.
    // ⛓ seedling-held-retry-continue: `let` — a continued attempt raises `budgetWork`
    let { budgetWork = null, upgradeWindowWork: windowWork = null, continueBudgetWork = null, ...tape } = request;
    const work = createWorkClock();
    // ⛓ seedling-held-retry-continue (`HELD_RETRY_CONTINUE`, ON; heldRetryContinue.js): a request that carries
    // `continueBudgetWork` (the JS page's first ask) continues into the held retry instead of stopping: `continued` is
    // `{pass, site, kept, budget}` once it has (the pass, the site that would have tripped, the units it had spent
    // there, the budget it continued on).
    const mayContinue = HELD_RETRY_CONTINUE.enabled && budgetLimited(budgetWork) && Number.isFinite(continueBudgetWork)
        && continueBudgetWork > budgetWork;
    let continued = null;
    let continuedAt = 0;
    // ⛓ seedling-held-retry-continue, THE SHARES: a rung share sized once per request from the units then left (the bulb
    // shove's pool, the pit siblings' share) that already ran out in this request would stay that small in a continued
    // pass, where the held retry's fresh request sizes it from its own 4× budget: such a trip does not continue
    const shareStops0 = BULB_SHOVE_COUNTS.shareStops;
    const starvedAll0 = PIT_LANDING_PICK_COUNTS.starved;
    // ⛓ hammer-phase F1-REFUSAL (`REFUSAL_STAND_BOMBS`, OFF ⇒ never armed): watch the ladder's strikes for a lobber
    const lobberWatch = REFUSAL_STAND_BOMBS.enabled ? armStrikeStandLobber() : null;
    // ⛓ L40-COMBAT rule 19 (`FORCED_HIT_LAST`, OFF ⇒ null throughout): the first pass whose forced-hit rung was put off
    let forcedHitOwed = null;
    for (let i = 0; i < passes.length; i += 1) {
        const p = passes[i];
        const t0 = clock();
        let w0 = work.units;
        const limit = {};
        // ⛓ seedling-held-retry-continue — with no plan in hand the held retry would run this pass again from its start
        // with `passesAfter`, a fresh clock and `continueBudgetWork`: so here, at the would-be trip, this pass becomes that
        // retry's first. A `sword-dash` trip keeps its rule (the pass may still return a partial dash plan the page plays).
        const extend = mayContinue && continued === null && best?.ok !== true ? (site) => {
            if (site === 'sword-dash' || continued !== null) return null;
            if (BULB_SHOVE_COUNTS.shareStops !== shareStops0 || PIT_LANDING_PICK_COUNTS.starved !== starvedAll0) return null;
            continued = { pass: p.pass, site, kept: work.units - w0 - 1, budget: continueBudgetWork };
            continuedAt = i;
            work.rebase(w0);
            w0 = 0;
            budgetWork = continueBudgetWork;
            return budgetWork;
        } : null;
        const shouldStop = passShouldStop(p, { budgetWork, windowWork, planInHand: best?.ok === true, work, limit,
            ...(DASH_ONLY_WINDOW.enabled ? { dashOnly: true } : {}), ...(extend ? { extend } : {}) });
        // ⛓ seedling-held-retry-continue, THE MARK: only a request that may continue asks for it, so a request without
        // `continueBudgetWork` (the wasm page's, a held retry's) answers as before the slice
        if (mayContinue) shouldStop.marksErrors = true;
        // ⛓ RECALIBRATE — a budgeted pass always asks the FINE checkpoints (`FINE_CHECKPOINTS`): the constants
        // above are counted in fine units, so every production path (JS page, wasm arrival, continuation,
        // held retry — all of them requests to this function) spends the unit they were calibrated in.
        const solvePass = () => settleSolve(() => solveFromTape({ ...tape, clock, dashMode: p.dashMode, adds: p.adds ?? null,
            shouldStop, fineCheckpoints: shouldStop !== null && FINE_CHECKPOINTS }));
        // ⛓ hammer-phase FLIPBLOCK (`GOAL_START_WAIT`, OFF ⇒ not reached): a pass a later pass follows asks no wait
        const starved0 = PIT_LANDING_PICK_COUNTS.starved;
        const askPass = () => (GOAL_START_WAIT.enabled ? withGoalStartWaitLaterPass(i < passes.length - 1, solvePass) : solvePass());
        const deferred0 = FORCED_HIT_LAST_COUNTS.deferred;
        const answer = FORCED_HIT_LAST.enabled ? withForcedHitLaterPass(i < passes.length - 1, askPass) : askPass();
        if (FORCED_HIT_LAST_COUNTS.deferred !== deferred0 && !answer.ok) {
            forcedHitOwed ??= p;
            // the rung's own spend would have carried this request into `continueBudgetWork`: the later passes get it at once
            if (mayContinue && continued === null) {
                continued = { pass: p.pass, site: 'forced-hit', kept: work.units - w0, budget: continueBudgetWork };
                continuedAt = i;
                budgetWork = continueBudgetWork;
            }
        }
        answer.pass = p.pass;
        // ⛓ PIT HITLESS COST (`PIT_LANDING_PICK` ON, `starvedRetry`; the rung counts `starved` only then): a plan whose
        // pit rung ran a sibling over its budget share is what the BUDGET left — the pass is cut at the budget
        // (`budgetCut`), and the answer says why (`pitStarved`: the page's held retry runs this pass again).
        const pitStarved = shouldStop !== null && answer.ok && PIT_LANDING_PICK.enabled
            && PIT_LANDING_PICK_COUNTS.starved !== starved0;
        if (pitStarved) {
            answer.pitStarved = true;
            limit.first ??= 'budget';
        }
        if (answer.ok) answer.plan.pass = p.pass;
        const tripped = deadlineOf(answer);
        rows.push({ pass: p.pass, ok: answer.ok, kind: answer.kind ?? null, ticks: answer.ok ? answer.plan.solution.length : null,
            ms: Math.round(clock() - t0), ...(shouldStop ? { work: work.units - w0 } : {}),
            ...(tripped ? { deadline: tripped.first, limit: limit.first ?? null } : {}),
            ...(pitStarved ? { pitStarved: true, limit: limit.first } : {}),
            ...(answer.ok && answer.plan.modelHits ? { modelHits: { ...answer.plan.modelHits } } : {}) });
        last = answer;
        if (betterAnswer(best, answer)) best = answer;
        try { onPass(answer, best, i); } catch { /* a listener's bug is not the solve's */ }
        if (answer.kind === 'divergence') { best = answer; break; }
    }
    // ⛓ L40-COMBAT rule 19 (`FORCED_HIT_LAST`, OFF ⇒ never owed): no pass solved, so the pass that put its forced-hit rung
    // off is asked again with it, on a budget of its own (`forcedHitLast` on its row)
    let forcedHitSpent = 0;
    if (forcedHitOwed !== null && best?.ok !== true && best?.kind !== 'divergence') {
        forcedHitSpent = work.units;
        work.rebase(work.units);
        const again = forcedHitLastPass({ tape, pass: forcedHitOwed, budgetWork, windowWork, work, clock });
        rows.push(again.row);
        if (betterAnswer(best, again.answer)) best = again.answer;
    }
    // ⛓ seedling-held-retry-continue — the tries after the ladder ask the passes the held retry would have held
    if (continued !== null) passes = passes.slice(continuedAt);
    // ⛓ HIT-AVOID PASS (OFF) — every pass's plan takes a hit: try the first pass's search from a later start.
    if (HIT_AVOID_PASS.enabled && best?.ok === true && best.kind !== 'divergence' && planTakesHit(best.plan) === true) {
        if (HIT_AVOID_PLAN_PASS.enabled) {
            // ⛓ STEP152 (`HIT_AVOID_PLAN_PASS`, OFF): the hit plan's own pass first, then `passes[0]`
            for (const p of hitAvoidPassesFor(passes, best.plan, true)) {
                if (planTakesHit(best.plan) !== true) break;
                const avoid = hitAvoidPass({ tape, pass: p, budgetWork, windowWork, work, clock });
                rows.push({ ...avoid.row, of: p.pass });
                if (avoid.answer && betterAnswer(best, avoid.answer)) {
                    best = { ...avoid.answer, plan: { ...avoid.answer.plan, hitAvoidOf: p.pass } };
                }
            }
        } else {
            const avoid = hitAvoidPass({ tape, pass: cheapestPass(passes), budgetWork, windowWork, work, clock });
            rows.push(avoid.row);
            if (avoid.answer && betterAnswer(best, avoid.answer)) best = avoid.answer;
        }
    }
    // ⛓ hammer-phase CHASER-STAND (`HIT_AVOID_STAND_BOMBS`, OFF): the plan still bills a hit — the first pass again,
    // the strike's stand asking the lobber.
    if (HIT_AVOID_STAND_BOMBS.enabled && best?.ok === true && best.kind !== 'divergence' && planTakesHit(best.plan) === true) {
        const sb = standBombsPass({ tape, pass: cheapestPass(passes), budgetWork, work, clock });
        rows.push(sb.row);
        HIT_AVOID_STAND_BOMBS_COUNTS.tried += 1;
        if (sb.answer && betterAnswer(best, sb.answer)) {
            best = sb.answer;
            HIT_AVOID_STAND_BOMBS_COUNTS.replaced += 1;
        }
    }
    // ⛓ hammer-phase F1-REFUSAL (`REFUSAL_STAND_BOMBS`, OFF): the ladder refused where a strike's stand had a lobber to
    // ask — the widest pass again, the stand asking it.
    if (lobberWatch !== null) {
        const lobberSeen = disarmStrikeStandLobber(lobberWatch);
        if (best?.ok === false && best.kind === 'refusal') REFUSAL_STAND_BOMBS_COUNTS.refusals += 1;
        if (best?.ok === false && best.kind === 'refusal' && lobberSeen === 0) REFUSAL_STAND_BOMBS_COUNTS.noLobber += 1;
        if (refusalStandBombsAsks(best, rows, lobberSeen)) {
            const rb = refusalStandBombsPass({ tape, pass: widestPass(passes), budgetWork, work, clock });
            rows.push(rb.row);
            REFUSAL_STAND_BOMBS_COUNTS.tried += 1;
            if (rb.answer && betterAnswer(best, rb.answer)) {
                best = rb.answer;
                REFUSAL_STAND_BOMBS_COUNTS.replaced += 1;
            }
        }
    }
    // ⛓ L12-DASH (`DASH_WINDOW_REFILL`, ON by default): the window cut a full pass's dash scan — that pass once more, the window refilling.
    // No pass in `passes` matches the cut row (`dashRefillPassOf` → null): the refill is skipped, the plan in hand stands.
    const refillPass = DASH_WINDOW_REFILL.enabled && DASH_ONLY_WINDOW.enabled && budgetLimited(budgetWork)
        && dashRefillAsks(rows, best) ? dashRefillPassOf(passes, rows) : null;
    if (refillPass) {
        const rf = dashRefillPass({ tape, pass: refillPass, budgetWork, windowWork, work, clock });
        rows.push(rf.row);
        if (rf.answer && betterAnswer(best, rf.answer)) best = rf.answer;
    }
    // Every pass skipped (a held retry resumed at a pass the run cannot use): the skip itself is the
    // answer — `betterAnswer` never lets it replace what an earlier attempt's passes said.
    best ??= last ?? { ok: false, kind: 'refusal', message: 'no solver pass ran' };
    const spent = budgetLimited(budgetWork) ? { work: work.units + forcedHitSpent } : {};
    if (continued !== null) best = { ...best, continued, ...(best.ok ? { plan: { ...best.plan, continued } } : {}) };
    return { ...best, passes: rows, ...spent, ...(best.ok ? { plan: { ...best.plan, passes: rows, ...spent } } : {}) };
}

/**
 * ⛓ hammer-phase L40-COMBAT, rule 19 — one pass asked again with its forced-hit rung (`solverBot.FORCED_HIT_LAST`). Its row
 * keeps `limit`: a proof cut at the budget is cut with the switch OFF too, and the held retry answers it.
 */
function forcedHitLastPass({ tape, pass, budgetWork, windowWork, work, clock }) {
    FORCED_HIT_LAST_COUNTS.asked += 1;
    const t0 = clock();
    const limit = {};
    const shouldStop = passShouldStop(pass, { budgetWork, windowWork, planInHand: false, work, limit });
    const answer = settleSolve(() => solveFromTape({ ...tape, clock, dashMode: pass.dashMode, adds: pass.adds ?? null,
        shouldStop, fineCheckpoints: shouldStop !== null && FINE_CHECKPOINTS }));
    answer.pass = pass.pass;
    if (answer.ok) {
        answer.plan.pass = pass.pass;
        FORCED_HIT_LAST_COUNTS.solved += 1;
    }
    const tripped = deadlineOf(answer);
    return { answer, row: { pass: pass.pass, forcedHitLast: true, ok: answer.ok, kind: answer.kind ?? null,
        ticks: answer.ok ? answer.plan.solution.length : null, ms: Math.round(clock() - t0), ...(shouldStop ? { work: work.units } : {}),
        ...(tripped ? { deadline: tripped.first, limit: limit.first ?? null } : {}),
        ...(answer.ok && answer.plan.modelHits ? { modelHits: { ...answer.plan.modelHits } } : {}) } };
}

/**
 * ⛓ hammer-phase — THE SECOND TRY WITHOUT A NEW SWITCH (`solverSecondTry.js`, a row of its list): the request solved with the
 * switch; a refusal is solved once more with it OFF, on a budget of the request's own size. Two refusals answer with the
 * first. The second try's rows carry the row's `mark` (`corners: 'square'`, `combatRules: 'off'`), and `<key>Limit` for
 * `limit` (`budgetCut` reads the first solve's rows alone); `onPass` hears the first solve only, as in `leashCutSeries`.
 */
function solveWithSecondTry({ withTry, counts, mark: [key, value] }, request, { passes, onPass, clock }) {
    const first = withTry(true, () => solveAnytime(request, { passes, onPass, clock }));
    if (first.ok || first.kind === 'divergence') return first;
    counts.retried += 1;
    const second = withTry(false, () => solveAnytime(request, { passes, clock }));
    const rows = [...(first.passes ?? []), ...(second.passes ?? []).map(({ limit, ...r }) => ({ ...r, [key]: value,
        ...(limit !== undefined ? { [`${key}Limit`]: limit } : {}) }))];
    const work = budgetLimited(request.budgetWork ?? null) ? { work: (first.work ?? 0) + (second.work ?? 0) } : {};
    if (!second.ok) return { ...first, passes: rows, ...work };
    counts.solved += 1;
    return { ...second, passes: rows, ...work, plan: { ...second.plan, passes: rows, ...work, [key]: value } };
}

/**
 * ⛓ hammer-firewand D3 — THE SECOND TRY WITH THE OTHER DOOR (`solverBot.FRONTIER_DOOR_RETRY`): the request solved as asked;
 * a refusal at something in the way it can't open (`held: false`: the item is missing, or its shot isn't in the model), with a
 * way round it, is solved once more in the fewest-doors
 * order, on the work units the first solve left (none left: the refusal stands). Two refusals answer with the first. The
 * second try's rows carry `doorRoute`, and so does its plan; `onPass` hears the first solve only, as in `leashCutSeries`. A
 * second try cut at the budget is its own (`doorRouteLimit`), not the ladder's: `budgetCut` reads the first solve's rows
 * alone, so a refusal the budget did not cut stays an ordinary decline.
 */
function frontierDoorRetry(request, { passes, onPass, clock }) {
    const watch = frontierDoorWatchNew();
    const first = withFrontierDoorWatch(() => solveAnytime(request, { passes, onPass, clock }), watch);
    if (first.ok || first.kind !== 'refusal' || !frontierDoorWayRound(watch)) return first;
    const { continueBudgetWork = null, ...again } = request;
    const limited = budgetLimited(request.budgetWork ?? null);
    const left = limited ? (first.continued ? continueBudgetWork : request.budgetWork) - (first.work ?? 0) : null;
    if (left !== null && left <= 0) return first;
    const second = withFrontierDoorShut(watch.unheld,
        () => solveAnytime({ ...again, ...(limited ? { budgetWork: left } : {}) }, { passes, clock }));
    const rows = [...(first.passes ?? []), ...(second.passes ?? []).map(({ limit, ...r }) => ({ ...r, doorRoute: true,
        ...(limit !== undefined ? { doorRouteLimit: limit } : {}) }))];
    const work = limited ? { work: (first.work ?? 0) + (second.work ?? 0) } : {};
    if (!second.ok) return { ...first, passes: rows, ...work };
    return { ...second, passes: rows, ...work, plan: { ...second.plan, passes: rows, ...work, doorRoute: true } };
}

/**
 * ⛓ hammer-firewand D3 — a request's `laterAsk` mark, as fields to spread: its page still has something to try after it
 * (re-asks, a forced re-arrival), so a refusal gets no second try with the other door. With the switch OFF: no field at all.
 */
export const laterAskMark = (later) => (FRONTIER_DOOR_RETRY.enabled && later ? { laterAsk: true } : {});

/**
 * ⛓ hammer-phase L102 CLOCK (`WALL_LANE_LEASH_STALL`, ON only; `wallLaneLeashStall.js` § L102 CLOCK) — the request
 * solved with the arm disarmed; a refusal whose ladder reached the arm then asks the arm's cuts in order (`skip` 0, 1,
 * … `cuts`-1), each a whole `solveAnytime` of the request, all on one more budget the request's size
 * (`leashCutBudget`). The first plan is the answer; a try whose arm kept no cut ends the series. Every row carries `leash` (`off`, or the cut's index); `onPass` hears the first solve
 * only (the page's provisional plan and its held-retry pass count are that solve's).
 */
function leashCutSeries(request, { passes, onPass, clock }) {
    const counts = WALL_LANE_LEASH_STALL_COUNTS;
    const reachable0 = counts.reachable;
    const off = withWallLaneLeashSelect({ armed: false }, () => solveAnytime(request, { passes, onPass, clock }));
    counts.solves += 1;
    if (!leashSeriesAsks(off, counts.reachable - reachable0)) return off;
    const rows = (off.passes ?? []).map((r) => ({ ...r, leash: 'off' }));
    const budgetWork = request.budgetWork ?? null;
    let spent = 0;
    for (let skip = 0; skip < WALL_LANE_LEASH_STALL_RUNG.cuts; skip += 1) {
        const left = leashCutBudget(budgetWork, spent, skip, WALL_LANE_LEASH_STALL_RUNG.cuts);
        if (left === 0) break;
        const kept0 = counts.kept;
        const on = withWallLaneLeashSelect({ armed: true, skip },
            () => solveAnytime(left === null ? request : { ...request, budgetWork: left }, { passes, clock }));
        counts.solves += 1;
        const work = on.work ?? on.plan?.work ?? 0;
        spent += work;
        counts.work += work;
        // a try's budget cut is the series' own (`leashLimit`), not the ladder's: the held retry reads the ladder's alone
        rows.push(...(on.passes ?? on.plan?.passes ?? []).map(({ limit, ...r }) => ({ ...r, leash: skip,
            ...(limit !== undefined ? { leashLimit: limit } : {}) })));
        if (counts.kept === kept0) break; // the arm kept no cut: there is no next one
        counts.cutTried += 1;
        if (on.ok) {
            counts.cutSolved += 1;
            const total = (off.work ?? 0) + spent;
            return { ...on, passes: rows, ...(budgetWork !== null ? { work: total } : {}),
                plan: { ...on.plan, passes: rows, leashCut: skip, ...(budgetWork !== null ? { work: total } : {}) } };
        }
    }
    return { ...off, passes: rows, ...(budgetWork !== null ? { work: (off.work ?? 0) + spent } : {}) };
}

/**
 * ⛓ DETERMINISTIC BUDGET — did any pass of this answer's attempt trip its work BUDGET (not the window)?
 * The deterministic successor of "a page expiry cut the later pass": a plan from an earlier pass is played
 * with `expired`; a refusal leaves the cut pass unanswered for a held retry.
 */
export const budgetCut = (answer) => (answer?.passes ?? answer?.plan?.passes ?? []).some((r) => r.limit === 'budget');

/** ⛓ ANYTIME — the passes not yet answered when a solve was cut (`answered` = how many landed). */
export const passesAfter = (passes, answered) => passes.slice(Math.max(0, answered | 0));

/**
 * ⛓⛓ seedling-js-held-retry-full-first — **THE HELD RETRY RUNS THE FULL PASS FIRST WHEN THE CHEAP ONE ATE THE BUDGET**
 * (`HELD_RETRY_FULL_FIRST`, OFF; `SEEDLING_HELD_RETRY_FULL_FIRST=1`, `withHeldRetryFullFirst(enabled, fn)`). ⚖ The
 * maintainer, 2026-12-15: *"P1 now, P2 measured later (Recommended)"*.
 *
 * MEASURED (L63's exit, S1's captured arrival after 54, 60 or 66 idle ticks): the 640 ask is cut in its dashless pass;
 * the 2560 retry runs that pass first again, spends the whole budget on its refusal, and leaves the full pass 1 unit of
 * the 288 it solves in (497 t, hitless).
 *
 * ON: when the cut attempt's FIRST pass is the one the budget cut (its row's `limit` is 'budget'), `retryHeld` sends the
 * same passes in reverse order, the fullest first, at the same budget. Every other retry keeps today's order. What a
 * reversed list changes inside `solveAnytime`: the full pass has no plan in hand, so no upgrade window; a tie on ticks
 * keeps the full pass's plan; with a plan in hand the dashless pass still runs (to its end or the budget) before the
 * page plays; `GOAL_START_WAIT`'s waits stay the LAST pass's (now the dashless one); two uncut refusals leave the
 * dashless one's text and obstacle. The hit-avoid try still asks the cheapest pass (`cheapestPass`). ⚠ A full pass that
 * spends the whole retry leaves the dashless pass nothing. OFF: today's request, byte for byte.
 *
 * ⛓ THE THREAD: `retryHeld` runs on the page's MAIN thread, which has no `process`, so the read also asks the page URL's
 * own `?seedlingSolverEnv=` (`pageSolverEnvSwitchOn`), as `pitLandingPickMapperOn` does. The JS page only: the wasm
 * page's `retrySolve` does not read it.
 */
export const HELD_RETRY_FULL_FIRST = { enabled: globalThis.process?.env?.SEEDLING_HELD_RETRY_FULL_FIRST === '1' };
export const HELD_RETRY_FULL_FIRST_DEFAULT = false;

/** Run `fn` with `HELD_RETRY_FULL_FIRST` set to `enabled`, restoring the previous value. */
export function withHeldRetryFullFirst(enabled, fn) {
    const was = HELD_RETRY_FULL_FIRST.enabled;
    HELD_RETRY_FULL_FIRST.enabled = enabled === true;
    try { return fn(); } finally { HELD_RETRY_FULL_FIRST.enabled = was; }
}

/**
 * ⛓ `HELD_RETRY_FULL_FIRST` — the order a held retry asks `passes` in after the attempt that answered `cut`: the same
 * list (the same array) unless the switch is ON and the budget cut that attempt's first pass.
 */
export function heldRetryPasses(passes, cut, scope = globalThis) {
    if (!HELD_RETRY_FULL_FIRST.enabled && !pageSolverEnvSwitchOn('SEEDLING_HELD_RETRY_FULL_FIRST', scope)) return passes;
    const first = (cut?.passes ?? cut?.plan?.passes ?? [])[0];
    return first?.limit === 'budget' ? [...passes].reverse() : passes;
}

/**
 * ⛓ seedling-js-held-retry-full-first — the CHEAPEST and the WIDEST pass of a request's list by `ANYTIME_PASSES`' own
 * order, so the tries after the ladder ask the same search whichever order the passes ran in. A list in the ladder's
 * order answers its first / last entry, as does a list holding a pass the ladder does not name.
 */
export const cheapestPass = (passes) => ladderOrder(passes)[0];
export const widestPass = (passes) => ladderOrder(passes).at(-1);
function ladderOrder(passes) {
    const rank = (p) => ANYTIME_PASSES.findIndex((q) => q.pass === p?.pass);
    return passes.some((p) => rank(p) === -1) ? passes : [...passes].sort((a, b) => rank(a) - rank(b));
}

/** ⛓ ANYTIME — how a plan's pass reads in a note: `dashless` / `full`, and why when it was not the last word. */
export function passNote(plan, { expired = false } = {}) {
    if (!plan?.pass) return '';
    const stopped = (plan.passes ?? []).filter((r) => r.deadline).map((r) => `${r.pass} stopped at its deadline (${r.deadline})`);
    return [`pass ${plan.pass}`, ...stopped, ...(expired ? ['the later pass ran out of its work budget'] : [])].join(', ');
}

/**
 * Step 1 — the solver goal for a walker goal, or `{walker: why}` when the
 * goal stays on the J2 walker.
 *
 * @param {object} goal      the walker's goal (`{kind, level, …}`)
 * @param {object} ctx
 * @param {object} ctx.run       the live run
 * @param {object} ctx.resolved  the walker's resolution (`{target, allowTeleporter}`; ⛓ S5 `latched`
 *   while the run stands latched on the goal's teleporter — still the door's `reach-exit`: the solver
 *   steps off a latched door itself, fidelity STEP-OFF)
 * @param {object|null} ctx.placement  the location's entity (`{x, y}`, OEL)
 * @param {Function|null} [ctx.levelSource]  ⛓ BOSS WIRING — `(level) => record`, the room source the run was built
 *   from: a `FIGHT_EXITS` row whose fight view carries no tag reads it off the room's placement (null = no such row binds)
 *
 * ⛓ §5.36 (⚖ the user: the SOLVER for everything) — a mounted GENERATED set's
 * goals are mapped here too, exactly as a real room's: the old "a generated
 * level set keeps the J2 walker" arm is gone (measured: the solver solves
 * every committed generated leg the walker did, and the swim apitem the
 * walker never reached).
 */
export function solverGoalFor(goal, { run, resolved, placement = null, levelSource = null }) {
    if (goal?.kind === 'exit' && resolved?.pit) {
        // ⛓ S4 — a pit exit → `reach-pit` at the pit TILE the walker resolved (its rect origin = tile·16).
        const { tx, ty } = resolved.pit;
        // ⛓ PIT PIN SOURCE GUARD (`PIT_LANDING_PICK` ON only): the mapper's `pitSiblings` rides along; OFF it is absent.
        return { goal: { kind: 'reach-pit', pit: { tx, ty, x: tx * TILE_SIZE, y: ty * TILE_SIZE },
            ...(Array.isArray(goal.pitSiblings) ? { pitSiblings: goal.pitSiblings } : {}) } };
    }
    if (goal?.kind === 'exit') {
        // ⛓ S5 → STEP-OFF RETIRE — latched ON the goal's teleporter (an arrival on the door) is the
        // door's `reach-exit` too: `solveSegment` steps off a latched door and walks back (a `step-off`
        // verb), or refuses a closed pocket by name (`closed — the run stands LATCHED …`).
        const tp = run?.world?.teleporters?.[resolved?.allowTeleporter];
        if (!tp) {
            // ⛓ LIGHTS WIRING — an exit a boss FIGHT adds (L69's endState Teleporter): the fight, then the exit.
            const fight = fightExitOf(run, goal, levelSource);
            // ⛓ BOSS WIRING — a fight already won whose exit is not in the arrival's world yet (the beast's mouth: the
            // model builds the dead fight, and so the mouth, when the fight is first asked) is the door's plain reach-exit.
            if (fight?.standing) return { goal: { kind: 'reach-exit', exit: { x: fight.exit.x, y: fight.exit.y } } };
            if (fight) return fightExitGoal(goal, run, fight);
            return { walker: 'no live teleporter resolved for the exit' };
        }
        return { goal: { kind: 'reach-exit', exit: { x: tp.x, y: tp.y } } };
    }
    if (goal?.kind === 'location' && goal.encounter) {
        // ⛓ ENCOUNTERS — an encounter location (L32's Bob Boss, L12's Witch) has no pickup entity: it is the solver's
        // `encounter` goal (swim U5), anchored at the location's atlas tile, its `drop` the game's own grant.
        // `then` is read off the room. With `apReportBosses` OFF, an ARENA (a `fallthrough` room whose boss rock
        // seals the door behind the player — `levelWorld.arenaRockOf`, the row's `thirdBoss`) asks the encounter
        // for its own 'reach-pit' (L32: the burn with the Fire the drop granted, then the pit to L30).
        // ⛓ R7 (the p4g rebuild + the L32 rock move): with `apReportBosses` ON the kill {32,3} and the Fire drop
        // {32,4} are plain location REPORTS (the drop grants nothing; Fire is an ordinary received item), and the
        // moved rock no longer seals the stairs — the arena is NOT "left only by its pit" any more. So the encounter
        // ends at the drop and its report (null), and the route's NEXT goal leaves the room: the stairs, or the pit
        // when the run already holds Fire. (⚖ the user 2026-10-20: no special case for granting Fire.) (The same
        // terminal rule as `survey-seedling-route.mjs`'s encounter, rules-l32-rock-move e068041a27.)
        // Any other room is left by the route's NEXT goal (null) — ⚠ a `fallthrough` alone is not enough: L12 has
        // a control block too, and the Witch's room is left by a door (the survey's step 140 got null from its
        // door crossing, not from the room).
        const { at, drop } = goal.encounter;
        const arena = !!run?.world?.fallthrough && (run.world.fallRocks ?? []).some((r) => r.thirdBoss);
        return { goal: { kind: 'encounter', at: { x: at.x, y: at.y }, drop: { item: drop.item },
            then: arena && CONTACT_FIDELITY.apReportBosses !== true ? 'reach-pit' : null } };
    }
    if (goal?.kind === 'location' && goal.event) return eventSolverGoal(goal, run, levelSource);
    if (goal?.kind === 'location') {
        if (!placement) return { walker: 'the location names no entity of the room' };
        return { goal: { kind: 'collect-placement', placement: { x: placement.x, y: placement.y } } };
    }
    return { walker: `a ${goal?.kind ?? 'missing'} goal has no solver goal kind` };
}

/**
 * ⛓ LIGHTS WIRING (slice `seedling-js-lights-wiring`) — **AN EXIT THAT ONLY A FIGHT OPENS.** A boss whose death adds
 * the room's exit (L69: `LightBossController.endState()`'s `Teleporter`, appended mid-visit by `lightBoss.withLightsExit`)
 * has no live teleporter on the exit's cells at the arrival. Each row names the WORLD list the model builds for the
 * fight's controllers (present only while the fight's switch is ON, so OFF nothing here is reached) and the exit the
 * model's own world build makes once the controller's tag is cleared (`lightBossWorld.lightsWorldRows`' exit arm).
 * Nothing is typed: the obstacle, its tag and the exit are the controller row's and the model's.
 * ⚠ One row per fight SHAPE. Each row is `fightsOf(run, levelSource)` → the uncleared-or-cleared fight rows
 * `{id, x, y, tag, cleared}` (empty while the switch is OFF) and `exitOf(row)` → the exit the fight's end adds.
 *
 * ⛓ BOSS WIRING (slice `seedling-js-boss-wiring`) — L57's TENTACLED BEAST: its mouth `Teleporter` is added at the end of
 * "dying" (`TentacleBeast.createMouthEntrance`, `levelWorld.withRuntimeTeleporters`). The fight is the run's
 * (`run.entities('tentacleBeastFight')`, null while `CONTACT_FIDELITY.tentacleBeastFight` is OFF or the room holds
 * none); its view names the body (`tentaclebeast@<x>,<y>`, the `.oel` placement) but not the tag, so the tag is the
 * placement's in the room source. The mouth is the model's ctor and mouth offsets from that placement.
 */
export const FIGHT_EXITS = Object.freeze([
    Object.freeze({
        fightsOf: (run) => run?.world?.lightsControllers ?? [],
        exitOf: (c) => lightsWorldRows({ attrs: { fliernum: String(c.flierNum) } }, c.x, c.y, c.tag, new Set([c.tag])).exit,
    }),
    Object.freeze({
        fightsOf: (run, levelSource) => {
            const view = typeof run?.entities === 'function' ? run.entities('tentacleBeastFight') : null;
            if (!view || typeof levelSource !== 'function') return [];
            const p = (levelSource(run.level)?.entities ?? []).filter((e) => `${e.type}@${e.x},${e.y}` === view.id);
            if (p.length !== 1 || !Number.isInteger(Number(p[0].attrs?.tag))) return [];
            return [{ id: view.id, x: p[0].x, y: p[0].y, tag: Number(p[0].attrs.tag), cleared: view.beast.dead === true }];
        },
        // A cleared {57,0} builds the beast dead WITH its mouth (`TentacleBeast.as:52-60`): the exit stands.
        standsWhenCleared: true,
        exitOf: (c) => ({ x: c.x + TENTACLE_BEAST.ctorDx + TENTACLE_BEAST.mouthDx,
            y: c.y + TENTACLE_BEAST.ctorDy + TENTACLE_BEAST.mouthDy }),
    }),
]);

/**
 * ⛓ LIGHTS WIRING — `{controller, exit}`: an uncleared fight whose exit lands on one of the goal's cells, or null.
 * ⛓ BOSS WIRING — a row that lists a CLEARED fight (`standing`: the row says the exit already stands in the game) is
 * answered `{controller, exit, standing: true}`; a row that lists only uncleared ones (Lights') is never asked that.
 */
export function fightExitOf(run, goal, levelSource = null) {
    const tiles = Array.isArray(goal?.tiles) && goal.tiles.length ? goal.tiles : Array.isArray(goal?.tile) ? [goal.tile] : [];
    for (const row of FIGHT_EXITS) {
        for (const controller of row.fightsOf(run, levelSource)) {
            if (controller.cleared && row.standsWhenCleared !== true) continue;
            const exit = row.exitOf(controller);
            if (exit && tiles.some(([tx, ty]) => Math.floor(exit.x / TILE_SIZE) === tx && Math.floor(exit.y / TILE_SIZE) === ty)) {
                return controller.cleared ? { controller, exit, standing: true } : { controller, exit };
            }
        }
    }
    return null;
}

/**
 * ⛓ LIGHTS WIRING — the fight's goal: a `sequence` (the JS side's own shape, `solverGoalsOf`) of the solver's
 * `clear-tag` on the controller (its flag `{level, tag}`; the verb is the solver's own `OBSTACLE_STRATEGIES` row,
 * `lights`) and then `reach-exit` onto the Teleporter the fight's end adds. A verb the tables do not register is
 * refused BY THE SOLVER'S REASON (`no-verb`), like an event goal.
 */
export function fightExitGoal(goal, run, { controller: c, exit }) {
    const flag = { level: run.level, tag: c.tag };
    const key = `solid:${c.id.split('@')[0]}`;
    const { verb, registered } = clearTagVerbOf(key);
    if (!registered) {
        const reason = 'no-verb';
        return { walker: `the exit "${goal?.name ?? 'the exit'}" is opened by a fight (${c.id}, its flag {${flag.level},${flag.tag}}): `
            + `the solver's clear-tag refuses it — ${reason}: ${verb ? `${key} selects '${verb}', which no clear-tag executor is `
                + 'registered for' : `no strategy row exists for ${key}`}`,
        refusal: { kind: 'clear-tag', reason, flag, id: c.id } };
    }
    return { goal: { kind: 'sequence', goals: [
        { kind: 'clear-tag', tag: flag, at: { x: c.x, y: c.y }, obstacle: c.id },
        { kind: 'reach-exit', exit: { x: exit.x, y: exit.y } },
    ] } };
}

/** ⛓ LIGHTS WIRING — the solver goals a mapped goal names: a `sequence`'s, in order, else the one goal. */
export const solverGoalsOf = (solverGoal) => (solverGoal?.kind === 'sequence' ? solverGoal.goals : [solverGoal]);

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE YETI-TALK — **THE MAPPER PASSES A TALK-CLEARED EVENT.** The solver's clear-tag already
 * talks a Solid talker to its `doneTalking()` write (the Yeti: `{58,1}` / `{58,0}`, behind `CONTACT_FIDELITY.yetiTalk`,
 * ON since the fidelity flip), but `clearTagVerbOf` reads only the strategy tables, which hold no `solid:yeti` row, so
 * this page-side mapper refused the event `no-verb` BEFORE the solver ran ("the solver has no goal for L58 flag 1").
 * ON, `clearTagVerbOf` asks the solver's own arm (`solverBot.clearTagTalkArmOf`): a class it drives selects `talk` (a
 * `STRATEGY_EXECUTORS` row, so registered) and the goal goes to the solver, whose clear-tag answers every state by its
 * own reason (`already-clear`, `cannot-act`, or the talk). A Solid with no arm (a non-talker; a talker whose clear-tag
 * arm is off) still refuses `no-verb`. OFF: byte-identical.
 *
 * ⛓ THE SWITCH: **ON by default since the TALK flip** (⚖ the user 2026-11-17: *"Flip; sweeps now"* — re-measure-4's
 * first wall, the whole-game walk's L58 stop). `SEEDLING_TALK_CLEAR_GOAL=0` in a node process or the worker, and —
 * this switch alone, because the mapper runs on the page's MAIN thread — the page URL's
 * `?seedlingSolverEnv=SEEDLING_TALK_CLEAR_GOAL=0` (`solverEnvChannel.pageSolverEnvSwitchOff`), opts out.
 * `withTalkClearGoal(enabled, fn)` for a row.
 */
export const TALK_CLEAR_GOAL = {
    enabled: globalThis.process?.env?.SEEDLING_TALK_CLEAR_GOAL !== '0' && !pageSolverEnvSwitchOff('SEEDLING_TALK_CLEAR_GOAL'),
};
export const TALK_CLEAR_GOAL_DEFAULT = true;

/** Run `fn` with `TALK_CLEAR_GOAL` set to `enabled`, restoring the previous value. */
export function withTalkClearGoal(enabled, fn) {
    const was = TALK_CLEAR_GOAL.enabled;
    TALK_CLEAR_GOAL.enabled = enabled === true;
    try { return fn(); } finally { TALK_CLEAR_GOAL.enabled = was; }
}

/**
 * ⛓⛓ SEEDLING HAMMER-PHASE ROCKLOCK-MAPPER — **THE MAPPER READS THE ROCKLOCK ROW THE WORKER WILL READ.** NEW-LOCKS'
 * `solverBot.ROCKLOCK_KILL` (`SEEDLING_ROCKLOCK_KILL`, OFF) adds the switch-gated `solid:rocklock` row (`hold`, which
 * the solver refines per instance: a kill-lock is `kill`). The page sets it through `?seedlingSolverEnv=`, which reaches
 * the WORKER only; this mapper runs on the page's MAIN thread, where `ROCKLOCK_KILL` keeps its default, so it found no
 * row and refused L26's rocklock events `no-verb` before any worker was asked.
 *
 * ⛓ NO NEW SWITCH: the same name, read page-side (`pageSolverEnvSwitchOn`, YETI-TALK's pattern). One URL entry then
 * turns both sides on together; a separate mapper name could map a goal for a worker that refuses it `no-verb`. ON, the
 * row is the solver's own (`withRockLockKill(true, …)` over `OBSTACLE_STRATEGIES`) — nothing typed here. Read only
 * where the table has no row and the module's own switch is off (a node process / the worker already reads it).
 * OFF (no param, `=0`, malformed, no `location`): byte-identical.
 */
function rowOfPageSwitch(key) {
    if (ROCKLOCK_KILL.enabled || !pageSolverEnvSwitchOn('SEEDLING_ROCKLOCK_KILL')) return null;
    return withRockLockKill(true, () => OBSTACLE_STRATEGIES[key]) ?? null;
}

/**
 * ⛓ EVENT GOALS — the verb the solver's `clear-tag` executor would select for an obstacle key, and whether it is
 * REGISTERED there: `OBSTACLE_STRATEGIES[key]`, refined by the wand rows `refineStrategy` asks first
 * (`WAND_VERB`: a `WAND_TARGET_TAGS` solid is the wand's; a `wandlock` is a `Lock`, so `hold`), looked up as
 * `clearTagExecutor` looks it up (`STRATEGY_EXECUTORS`, plus `wand` while `WAND_VERB` is on — `bait` is NOT the
 * clear-tag path's). Every later refinement of `hold` (skirt / pulse / kill / weigh) is a registered verb, so it
 * cannot turn a registered row into a refusal. Read off the solver's own tables, nothing typed;
 * `jsRuntimeSolverEventGoal.test.js` pins it against the solver's real `no-verb` refusals.
 */
export function clearTagVerbOf(key) {
    const tag = key.slice(key.indexOf(':') + 1);
    let verb = OBSTACLE_STRATEGIES[key] ?? null;
    // ⛓⛓ ROCKLOCK-MAPPER: the worker's switch-gated row, when the page URL turns its switch on (`rowOfPageSwitch`).
    if (verb === null && key.startsWith('solid:')) verb = rowOfPageSwitch(key);
    // ⛓⛓ YETI-TALK (`TALK_CLEAR_GOAL`): a Solid whose clear-tag the solver's TALK ARM drives (`clearTagTalkArmOf`, the
    // arm's own answer) selects `talk`; OFF, or no arm for the class, the table's (none → `no-verb`, byte-identical).
    if (TALK_CLEAR_GOAL.enabled && key.startsWith('solid:') && verb === null && clearTagTalkArmOf(tag)) {
        verb = clearTagTalkArmOf(tag);
    }
    if (WAND_VERB.enabled && key.startsWith('solid:')) {
        if (WAND_TARGET_TAGS.includes(tag)) verb = 'wand';
        else if (verb === 'wand' && tag === 'wandlock') verb = 'hold';
    }
    // ⛓ fidelity SEALDOOR (`CONTACT_FIDELITY.sealDoorApproach`): the FinalDoor's verb is `approach`, the same answer as
    // `solverBot.refineStrategy` and its `clearTagExecutor`; OFF the table's (none). Carried in fidelity's flip (js-7 OK).
    if (CONTACT_FIDELITY.sealDoorApproach && key === 'solid:finaldoor') verb = 'approach';
    // ⛓ fidelity WATCHERTALK (`CONTACT_FIDELITY.watcherTalkVerb`): the Watcher's verb is `talk`, the same answer as
    // `solverBot.refineStrategy` and its clear-tag arm; OFF the table's (none). `talk` is a `STRATEGY_EXECUTORS` row.
    // Carried in fidelity's flip (js-7 OK).
    if (CONTACT_FIDELITY.watcherTalkVerb && key === 'solid:watcher') verb = 'talk';
    const registered = verb !== null && (Object.prototype.hasOwnProperty.call(STRATEGY_EXECUTORS, verb)
        || (verb === 'wand' && WAND_VERB.enabled) || (verb === 'approach' && CONTACT_FIDELITY.sealDoorApproach));
    return { verb, registered };
}

/**
 * ⛓ EVENT GOALS — why an event goal gets no solver goal, BY THE SOLVER'S OWN REASON (`execClearTag`'s refusal
 * vocabulary: `wrong-level`, `no-verb`): the location's check stays the game's flag, which nothing here writes.
 */
export const EVENT_CLEAR_TAG_REFUSAL = (goal, reason, why) => `"${goal.name ?? goal.event?.eventId ?? 'the event'}" is `
    + `a saved-obstacle EVENT (clear-tag {${goal.event?.tag?.level},${goal.event?.tag?.tag}} ${goal.event?.obstacle}): `
    + `the solver's clear-tag refuses it — ${reason}: ${why}. Its check stays the game's persistence flag `
    + `{${goal.event?.tag?.level},${goal.event?.tag?.tag}} turning set, which nothing but the game writes`;

/**
 * ⛓ EVENT GOALS — an event location (`seedlingPlaybackController.atlasEventGoal`) → the solver's `clear-tag`
 * (fidelity CLEARTAG + CROSSROOM D3): `{kind: 'clear-tag', tag: {level, tag}, at: {x, y}, obstacle, presser?}`.
 * Refused here, BY NAME, only where the solver's executor would refuse before its first tick and the tables say so:
 *   · `wrong-level` — the run stands in another level than the flag's and the goal names no presser of this level;
 *   · `no-verb` — the verb the obstacle (or, cross-room, the presser) selects is not registered (`clearTagVerbOf`).
 * Everything else (`cannot-act`, `unresolved`, `prerequisite`, `not-written`, `cross-room-presser`) is the SOLVE's
 * answer, refused by the solver with its own `obstacle: {kind: 'clear-tag', reason}`. The completion is the game's:
 * the run's flag is checked by the runtime's collector, never written here (⚖ flags flow game → AP only).
 *
 * @returns {{goal: object}|{walker: string, refusal: {kind: 'clear-tag', reason: string, flag: object, id: string}}}
 */
function eventSolverGoal(goal, run, levelSource = null) {
    const ev = goal.event;
    const flag = { level: ev.tag.level, tag: ev.tag.tag };
    const out = { kind: 'clear-tag', tag: flag, at: { x: ev.at.x, y: ev.at.y },
        ...(ev.obstacle ? { obstacle: ev.obstacle } : {}), ...(ev.presser ? { presser: { ...ev.presser } } : {}) };
    const id = ev.obstacle ?? `?@${ev.at.x},${ev.at.y}`;
    const refused = (reason, why) => ({ walker: EVENT_CLEAR_TAG_REFUSAL(goal, reason, why),
        refusal: { kind: 'clear-tag', reason, flag: { ...flag }, id } });
    const here = Number.isInteger(run?.level) ? run.level : goal.level;
    const crossRoom = here !== flag.level;
    if (crossRoom && ev.presser?.level !== here) {
        return refused('wrong-level', `the run stands in level ${here}; the flag is level ${flag.level}'s, and `
            + (ev.presser ? `its presser ${ev.presser.class}@${ev.presser.x},${ev.presser.y} is in level ${ev.presser.level}`
                : 'the event names no presser') + ' — only the flag\'s own level holds the obstacle');
    }
    const key = crossRoom ? `proximity-hazard:${ev.presser.class}` : `solid:${String(ev.obstacle ?? '').split('@')[0]}`;
    const { verb, registered } = clearTagVerbOf(key);
    if (!registered) {
        return refused('no-verb', verb ? `${key} selects '${verb}', which no clear-tag executor is registered for`
            : `no strategy row exists for ${key} — the catalogue names no verb that clears it`);
    }
    // ⛓ ROCKLOCK + FADE flip: `solid:rocklock`'s row is `hold`, which the solver refines PER INSTANCE
    // (`refineStrategy`: a `tset == -1` kill-lock is `kill`; any other rocklock has no verb). The pre-check asks the
    // same question of the level record when the caller has one, so it never maps a goal the worker refuses `no-verb`.
    if (key === 'solid:rocklock' && !crossRoom && !rockLockIsKillLock(ev.obstacle, flag.level, levelSource)
        && !rockLockIsTheOwls(flag.level, levelSource)) {
        return refused('no-verb', `no strategy row exists for ${key} — the catalogue names no verb that clears it`
            + ' (this rocklock is not a kill-lock: its opener is its activation group)');
    }
    return { goal: out };
}

/** ⛓ hammer-owl: does level `level` hold the Owl, whose death opens its group rocklock (`solverBot.refineStrategy`: `owl`)? */
function rockLockIsTheOwls(level, levelSource) {
    return CONTACT_FIDELITY.owlBossFight === true
        && (levelSource(level)?.entities ?? []).some((e) => e.type === 'finalboss');
}

/** Is `id` (`rocklock@x,y`) one of level `level`'s kill-locks? Unknown (no level source / record) answers true: the
 *  worker's own refinement then decides, as before. */
function rockLockIsKillLock(id, level, levelSource) {
    if (typeof levelSource !== 'function' || typeof id !== 'string') return true;
    const record = levelSource(level);
    if (!record) return true;
    return killLocksIn(record, { placementOf: combatPlacementOf }).some((l) => `${l.tag}@${l.x},${l.y}` === id);
}

/**
 * The session's tape replayed into a fresh run — a shadow, NOT yet checked against anything.
 * ⛓ seedling-p4h-capability-plumbing — `capabilities`: the BUILD the run models (`modelBuild.js`), passed through to
 * `createRunForStaging` untouched; null (every caller that names none) = the default build's (p4g's) answer.
 */
export function replayTape({ staging, perTick, levelSource, scratchPersistence = false, equips = null, holds = null, capabilities = null }) {
    const shadow = createRunForStaging(staging, levelSource, { scratchPersistence, capabilities });
    perTick.forEach((h, i) => {
        // ⛓ HOLD SEAM — the engine frames a hold ran BEFORE tick i (the game held, its swim channel stepping).
        if (holds?.get(i)) shadow.stepHeldFrames(holds.get(i));
        // ⛓ An equip the PLAY made on the live run is not in the session's
        // keys (a tape carries an equip as a field) — re-made at its tick.
        const slot = equips?.get(i);
        if (slot !== undefined) shadow.equipNow(slot);
        shadow.advance(h);
    });
    // ⛓ HOLD SEAM — a hold at the tape's END (the continuation's own seam: the solve starts after it).
    if (holds?.get(perTick.length)) shadow.stepHeldFrames(holds.get(perTick.length));
    return shadow;
}

/**
 * ⛓⛓ CRUSHER FORK — `solveSegment`'s `forkRun` for a solve from a tape: a FRESH run at the staging's boot,
 * built the way the shadow is (`createRunForStaging`, the same persistence mode), on which the solver replays
 * the segment's ticks — the prefix included — before trying a choreography there (`execBait`). The solver
 * re-makes only its OWN equips on the fork; the PLAY's equips (`equips`, perTick index → slot) are re-made
 * here, at their index, on the first `prefixLength` advances — the same fold `replayTape` makes. Each call is
 * a new run: nothing mutable is shared with the shadow or with another fork.
 */
export function forkRunFor({ staging, levelSource, scratchPersistence = false, equips = null, prefixLength = 0, holds = null,
    capabilities = null }) {
    return () => {
        // ⛓ seedling-p4h-capability-plumbing — every fork models the shadow's build (`replayTape`'s `capabilities`).
        const run = createRunForStaging(staging, levelSource, { scratchPersistence, capabilities });
        if (!(equips?.size > 0) && !(holds?.size > 0)) return run;
        let advanced = 0;
        return new Proxy(run, {
            get(target, prop) {
                const v = Reflect.get(target, prop);
                if (prop === 'advance') {
                    return (...args) => {
                        // ⛓ HOLD SEAM — the play's held frames, at their index (`replayTape`'s fold; the prefix's end included).
                        const held = advanced <= prefixLength ? holds?.get(advanced) : undefined;
                        if (held) target.stepHeldFrames(held);
                        const slot = advanced < prefixLength ? equips?.get(advanced) : undefined;
                        if (slot !== undefined) target.equipNow(slot);
                        advanced += 1;
                        return v.apply(target, args);
                    };
                }
                return typeof v === 'function' ? v.bind(target) : v;
            },
        });
    };
}

/** A shadow whose digest is not the live one: the page's bug, by name. */
function assertShadow(shadow, live, ticks) {
    if (runDigest(shadow) !== live.digest) {
        throw new ShadowDivergence('the shadow replay of the page\'s own session does not reproduce the live run — '
            + `a page bug, not a solver verdict (${ticks} tick(s) replayed; `
            + `live ${showRow(live.row)}, shadow ${showRow(rowOf(shadow))})`);
    }
    return shadow;
}

/** What the shadow must reproduce, off the live run: its digest and its row. */
export const liveOf = (run) => ({ digest: runDigest(run), row: rowOf(run) });

/** Step 2 — the session's own tape replayed into a fresh run, asserted equal to the live run. */
export function replayShadow(session, levelSource, {
    // ⛓ S3 — by default the shadow carries the session's own persistence mode.
    scratchPersistence = session.run?.scratchPersistence === true, equips = null,
    // ⛓ P2 JS-RUNTIME PIN — by default the shadow models the session's own build.
    capabilities = session.capabilities ?? null,
} = {}) {
    const shadow = replayTape({ staging: session.staging, perTick: session.perTick, levelSource, scratchPersistence, equips,
        capabilities });
    return assertShadow(shadow, liveOf(session.run), session.perTick.length);
}

/**
 * ⛓⛓ FF-HARNESS — the RECORDER `solveFromTape` reads its plan's rows off: `run` wrapped so every `advance` pushes the
 * row it ended on (`expected`) and every `equipNow` records the slot and the inventory at the row it was made on
 * (`equipsAt`, `equipItems`). The first `skip` advances (a fork's replay of the caller's prefix, from boot) are not
 * rows: a row's index is the count of advances PAST the prefix, so a fork's rows and the shadow's are on one index.
 * One function for the shadow and every fork, so the two recordings cannot differ.
 */
function recordingRun(run, { skip = 0, expected = [] } = {}) {
    const rec = { expected, equipsAt: new Map(), equipItems: new Map() };
    // ⛓ PANEL-ROUTE — with a progress hook installed (and only then), the ticks whose advance made a sword-dash press
    // (`slashDashed` false → true across the advance: `solveSegment`'s own `dashesPressed` test), on the rows' index.
    // A read of the run after the solver's own advance; the solver reads nothing of it (`planDashTicks`).
    const dashSeen = activeProgress !== null && typeof run.progress === 'function';
    const dashed = () => run.progress('slashInfo')?.state?.slashDashed === true;
    if (dashSeen) rec.dashTicks = [];
    let advanced = 0;
    const recording = new Proxy(run, {
        get(target, prop) {
            const v = Reflect.get(target, prop);
            if (prop === 'advance') {
                return (...args) => {
                    const before = dashSeen && advanced >= skip ? dashed() : null;
                    const out = v.apply(target, args);
                    advanced += 1;
                    if (advanced > skip) rec.expected.push(rowOf(target));
                    if (before === false && dashed()) rec.dashTicks.push(advanced - skip);
                    return out;
                };
            }
            if (prop === 'equipNow') {
                return (slot) => {
                    const out = v.call(target, slot);
                    if (advanced >= skip) {
                        rec.equipsAt.set(advanced - skip, slot);
                        rec.equipItems.set(advanced - skip, { ...target.inventory });
                    }
                    return out;
                };
            }
            return typeof v === 'function' ? v.bind(target) : v;
        },
    });
    return { run: recording, rec };
}

/**
 * ⛓ S2 — steps 2–3 from a TAPE (staging + the session's keys + the live
 * digest), the form a worker receives: nothing in it is the live run. The
 * plan it returns is structured-cloneable (Sets, a Map, plain rows).
 *
 * ⛓⛓ FF-HARNESS (⛓ FF: `CC/docs/cloud-reports/seedling-hammer-fight-fallback-shadow.md`, class (c)) — THE PLAN'S
 * ROWS ARE READ OFF THE RUN THE SEGMENT ENDED ON. `HAMMER_FIGHT_FALLBACK`'s rewind (`solveSegment`'s `rewind.to`, B3)
 * moves the segment onto a FRESH fork, and a segment that ends there says so: B3's contract is that a rewound
 * result carries `liveRun` (not enumerable), the run it ended on, and a caller that reads the run after the solve
 * takes it (`watchSolve.solveForPage` does). This recorder honours the same contract: every fork is recorded as
 * the shadow is (`recordingRun`), and with `liveRun` set, `expected` / `equipsAt` / `equipItems` (and the
 * trailing equip's idle tick) are that fork's. Before it, the shadow's recording stopped at the refused kill's
 * last tick, and "the solve returned N key set(s) but the shadow advanced M" read M = the rewind's `refusedAt`
 * (371's 5251 / 5264 / 5265 / 5266) — a plan that replays, thrown away as a page bug. Every `rewind.to` is covered
 * by the same lookup, the admission arms' (`resolveKillStrategy`, the kill rung: a failed fight-on kill is rewound
 * and NOT undone) included: whichever fork the segment ends on, its recording is the one read. No `liveRun` (every
 * solve with the switch OFF) = the shadow's recording, exactly as before.
 */
export function solveFromTape({ staging, perTick, live, levelSource, solverGoal, name = 'js-runtime-solve',
    scratchPersistence = false, equips = null, clock = () => Date.now(), dashMode = DEFAULT_DASH_MODE, adds = null,
    shouldStop = null, fineCheckpoints = false, holds = null, capabilities = null }) {
    const t0 = clock();
    // ⛓ seedling-p4h-capability-plumbing — `capabilities` is the request's (the page's running build; absent on every
    // request made before this slice and on every non-wasm caller → null → p4g). The shadow and every fork model it.
    const shadow = assertShadow(replayTape({ staging, perTick, levelSource, scratchPersistence, equips, holds, capabilities }), live, perTick.length);
    const replayMs = clock() - t0;
    // ⛓ ANYTIME — a pass whose added strategy the run cannot use would replay the pass before it exactly.
    const available = adds ? PASS_STRATEGIES[adds] : null;
    const unusable = !adds ? null : available ? available(shadow) : `no strategy is named ${adds}`;
    if (unusable) throw new PassSkipped(`${adds} is not available here: ${unusable}`);
    // ⛓ WASM EQUIPS — `equipItems`: the model's inventory at each equip: a host that ships the equip checks the GAME's
    // slot at that index holds the same item (`wasmDelivery.equipSlotRefusal`; the game appends a late slot).
    const { run, rec: shadowRec } = recordingRun(shadow, { expected: [rowOf(shadow)] });
    // ⛓⛓ FF-HARNESS — every fork records too (its own rows, past the prefix it replays from boot), so the run a
    // rewound segment ends on (`out.liveRun`) has its recording to hand.
    const forkRecs = new WeakMap();
    const forkOf = forkRunFor({ staging, levelSource, scratchPersistence, equips, prefixLength: perTick.length, holds, capabilities });
    const forkRun = () => {
        const { run: fork, rec } = recordingRun(forkOf(), { skip: perTick.length });
        forkRecs.set(fork, rec);
        return fork;
    };
    // ⛓ HIT-AWARE ANSWER — the model's hits before the segment (the prefix's), ON only.
    const hitsBefore = HIT_AWARE_ANSWER.enabled ? modelHitCount(shadow) : null;
    const t1 = clock();
    // ⛓ SHOULD-STOP — the pass's deadline (`passShouldStop`; null = today's search exactly).
    // ⛓ RECALIBRATE — and whether it also asks the fine sites (`time`, `walk`, the via-set `detour`; only with a hook).
    // ⛓⛓ CRUSHER — and a fork of the run (`forkRunFor`): `bait` tries a choreography there before committing it.
    const out = solveSegment({ run, goals: solverGoalsOf(solverGoal), name, boot: staging.boot, prefix: perTick, dashMode, shouldStop,
        forkRun, ...(shouldStop ? { fineCheckpoints: fineCheckpoints === true } : {}) });
    const solveMs = clock() - t1;
    // ⛓⛓ FF-HARNESS — the run the segment ENDED on: the shadow, or the fork a rewind adopted (`liveRun`, B3).
    const liveRec = out.liveRun === undefined ? shadowRec : forkRecs.get(out.liveRun);
    if (liveRec === undefined) {
        throw new ShadowDivergence('the solve ended on a run this tape\'s harness did not build (`liveRun` is none of '
            + 'its forks) — the expected trajectory cannot be checked');
    }
    const ended = out.liveRun ?? run;
    const advanced = () => liveRec.expected.length - (liveRec === shadowRec ? 1 : 0);
    const solution = out.perTick.slice(perTick.length).map((h) => new Set(h));
    if (solution.length !== advanced()) {
        // The recording and the tape disagree — the plan cannot be checked tick by tick.
        throw new ShadowDivergence(`the solve returned ${solution.length} key set(s) but the `
            + `${liveRec === shadowRec ? 'shadow' : 'rewound run'} advanced ${advanced()} time(s) — the expected `
            + 'trajectory cannot be checked');
    }
    const { equipsAt, equipItems } = liveRec;
    // ⛓ TRAILING EQUIP — a selection AFTER the last tick (BURN's sword re-select when the burn is the whole goal:
    // L24:0's clear-tag, equips [60,1],[114,0] over 114 ticks) is made on an observation no tick follows, so a
    // tape never fires it and the game would end on the wrong slot. The PLAN gets one idle tick the model plays
    // (its row checked like any other), so the wasm tape and the JS page play the same plan and both end on the
    // planned slot. `trailingEquip` names the tick for the JS walker, which settles a done goal before asking.
    const trailingEquip = equipsAt.has(solution.length);
    if (trailingEquip) {
        ended.advance(new Set());
        solution.push(new Set());
    }
    // ⛓⛓ FF-HARNESS — a fork's rows start past the prefix; its first row is the shadow's (both are the handed-over state)
    const expected = liveRec === shadowRec ? shadowRec.expected : [shadowRec.expected[0], ...liveRec.expected];
    const verbs = [...new Set((out.trace?.rows ?? []).map((r) => r.strategy?.verb).filter(Boolean))].sort();
    const plan = { solution, expected, equipsAt, equipItems, verbs, replayMs, solveMs, prefixLength: perTick.length, dashMode,
        ...(trailingEquip ? { trailingEquip } : {}),
        // ⛓ SHOULD-STOP — `{tripped, first, sites}` when the pass's deadline tripped (named in the history), else null
        deadline: out.deadline ?? null,
        ...forcedHitFieldsOf(out),
        // ⛓ HIT-AWARE ANSWER — the model's verdict on the plan's own ticks (the run it ended on), ON only.
        ...(hitsBefore === null ? {} : { modelHits: { hits: modelHitCount(ended) - hitsBefore,
            deaths: expected[expected.length - 1].deaths - expected[0].deaths } }) };
    // ⛓ PANEL-ROUTE — beside the plan, never on it (the plan's bytes and its structured clone are unchanged).
    if (liveRec.dashTicks) PLAN_DASH_TICKS.set(plan, Object.freeze([...liveRec.dashTicks]));
    return plan;
}

/**
 * ⛓ PANEL-ROUTE — the plan's sword-dash presses, recorded by `recordingRun` only while a progress hook was installed
 * (the worker's tap): a WeakMap keyed by the plan object, so the plan itself (its fields, its JSON, the clone the
 * worker posts) is byte-identical with progress on or off.
 */
const PLAN_DASH_TICKS = new WeakMap();

/**
 * ⛓ PANEL-ROUTE — the ticks of `plan` that pressed a sword-dash, on `plan.expected`'s index (tick `t` is the advance
 * that made row `t`; the press was made from row `t - 1`), ascending; `null` when none were recorded (no progress hook,
 * or a plan this module did not build). `[]` = recorded, and the plan presses no dash.
 * @returns {?ReadonlyArray<number>}
 */
export const planDashTicks = (plan) => (plan && typeof plan === 'object' ? PLAN_DASH_TICKS.get(plan) ?? null : null);

/**
 * ⛓ FORCED-HIT CONSUMER — `solveSegment`'s two optional FORCEDHIT fields, as a plan carries them (plain rows: the
 * worker posts the plan structured-cloned): `forcedHits` (one row per billed crossing `{tick, what, proof, billed,
 * candidate, ticks, damage}`) and `damage` (the player's `{hits, lastHitAt, id}` in the world the segment ends in).
 * Present only when the solver billed a crossing; absent = today's plan, byte for byte.
 */
export function forcedHitFieldsOf(out) {
    return out?.forcedHits?.length ? { forcedHits: out.forcedHits, damage: out.damage ?? null } : {};
}

/** ⛓ FORCED-HIT CONSUMER — the hits a plan's forced crossings billed (the sum of each row's `billed`), or 0. */
export const billedHitsOf = (plan) => (plan?.forcedHits ?? []).reduce((n, f) => n + (f.billed?.length ?? 0), 0);

/** ⛓ FORCED-HIT CONSUMER — the note's tail for a plan that billed a forced crossing ('' for any other plan). */
export function forcedHitNote(plan) {
    if (!plan?.forcedHits?.length) return '';
    const d = plan.damage;
    return `; forced hit: ${billedHitsOf(plan)} hit(s) billed over ${plan.forcedHits.length} crossing(s)`
        + `${d ? `, the player ends on ${d.hits} hit(s)${d.id ? ` (last ${d.id} at t${d.lastHitAt})` : ''}` : ''}`;
}

/**
 * Steps 2–3 — solve `solverGoal` from the session's live state. Returns the
 * plan: `solution[i]` is the key set for the i-th tick after the solve,
 * `expected[i]` the row the live run must be at BEFORE that tick
 * (`expected[solution.length]` = where the solve ended), `equipsAt` maps a
 * tick index to the slot to equip before it. Throws the solver's refusal.
 */
export function solveFromLive({ session, levelSource, solverGoal, name = 'js-runtime-solve', scratchPersistence = false,
    equips = null, clock = () => Date.now() }) {
    return solveFromTape({ staging: session.staging, perTick: session.perTick, live: liveOf(session.run), levelSource,
        solverGoal, name, scratchPersistence, equips, clock, capabilities: session.capabilities ?? null });
}

/**
 * ⛓ S2 — the answer a solve service settles with: `{ok: true, plan}`, or
 * `{ok: false, kind, message}` where `kind` is `'divergence'` (the page's
 * bug — the walk fails), `'refusal'` (the solver's own — declines), or
 * `'budget'` (terminated — declines). A worker cannot throw a class across
 * the boundary, so the kind travels as data.
 */
export function settleSolve(fn) {
    try {
        return { ok: true, plan: fn() };
    } catch (err) {
        if (err instanceof ShadowDivergence) return { ok: false, kind: 'divergence', message: String(err.message) };
        if (err instanceof PassSkipped) return { ok: false, kind: 'skipped', message: String(err.message) };
        const pending = err?.name === 'PendingDeclaration' ? err.pending ?? null : null;
        if (pending) return { ok: false, kind: 'refusal', declaration: { ...pending, phases: undefined }, message: declarationRefusal(pending, err) };
        // ⛓ SHOULD-STOP — a refusal raised after the pass's deadline tripped carries it (and its ⏱ clause).
        // ⛓ SLOTS CONSUMER (fidelity STEPOFF2) — and the refusal's `obstacle` (`{kind, id, floors?, solids?}`: `closed` /
        // `hazard-floor` / `inside-solid` …), as plain data, so a consumer reads the NAME rather than the words.
        return { ok: false, kind: 'refusal', message: String(err?.message ?? err), ...(err?.deadline ? { deadline: err.deadline } : {}),
            ...(err?.obstacle ? { obstacle: plainObstacle(err.obstacle) } : {}) };
    }
}

/** A refusal's obstacle as data that crosses a worker boundary (its own fields; nothing it does not carry). */
function plainObstacle(o) {
    try { return JSON.parse(JSON.stringify(o)); } catch { return { kind: o?.kind ?? null, id: o?.id ?? null }; }
}

/**
 * ⛓ S3 — a `PendingDeclaration` the page cannot discharge, said by name.
 *
 * The page's runs are SCRATCH (`jsRuntimeCore`, ⚖ Q4), so a kill lock's
 * clear — the `model`-sourced declaration `twoPassSolve`'s discovery arm
 * exists for — is written by the run itself and never reaches here. What
 * does is `source: 'game'`: a static `"Enemy"` body whose death §11.4 refuses
 * to compute, so only the RUNNING GAME's `persistence_cleared` may name its
 * tick (`twoPassSolve`'s `gameTick` oracle). (L8's sandtrap was the one case
 * until fidelity F5 lifted §11.4 for the SandTrap; no committed room raises
 * one now.) The JS page has no game to ask, and a tick the page invented
 * would be the second writer of that slot — so it declines, and the walker
 * walks. A `model`-sourced one here would be a scratch run that did not
 * write its own clear: named as the defect it is.
 */
export function declarationRefusal(pending, err = null) {
    const what = `{${pending.level},${pending.tag}}${pending.body ? ` (${pending.body})` : pending.lock ? ` (${pending.lock})` : ''}`;
    if (pending.source === 'game') {
        return `the goal waits on a GAME-sourced declaration ${what}: §11.4 refuses to compute that body's `
            + 'death, so only the running game may name its tick, and the JS page has no game oracle';
    }
    return `the solver raised a ${pending.source}-sourced declaration ${what} on a scratch run, which should `
        + `have written that clear itself — ${String(err?.message ?? '').split('\n')[0]}`;
}

/**
 * ⛓ S2 — the in-place service (no worker): `start` solves synchronously and
 * returns an already-settled handle. S1's behaviour exactly; the node rows'
 * default. `request.levelSource` may be given directly here.
 */
export function createInPlaceSolveService({ clock = () => Date.now() } = {}) {
    return {
        kind: 'in-place',
        start(request) {
            const levelSource = request.levelSource ?? levelSourceFromAtlas(request.source.records);
            // ⛓ ANYTIME — no budget in place: every pass runs, the best answer is the result.
            // ⛓ SHOULD-STOP — so no deadline either (`passShouldStop` answers null without a budget).
            const { passes = ANYTIME_PASSES, budgetWork, upgradeWindowWork: windowWork, ...rest } = request;
            // ⛓ KILLLOCK HOOK — an off-default set of this instance is stamped here too, so the plan is labelled.
            const killLock = rest.killLockBodies ?? killLockBodiesStamp();
            // ⛓ CONTACT HOOK — and the contact switches' set, the same way.
            const contact = rest.contactFidelity ?? contactFidelityStamp();
            // ⛓ AXE_DODGE HOOK — and an off-default `AXE_DODGE_ASK_PER_PREVIEW`, the same way.
            const axe = rest.axeDodgeAskPerPreview ?? axeDodgeAskStamp();
            // ⛓ DASH-ONLY WINDOW — and an off-default `DASH_ONLY_WINDOW` (inert here: no budget, no window).
            const dashOnly = rest.dashOnlyWindow ?? dashOnlyWindowStamp();
            // ⛓ DASH-SHAPE STAMP — and an off-default dash shape (inert here unless a deadline trips `sword-dash`).
            const dashShape = rest.dashShape ?? dashShapeStamp();
            const result = solveAnytime({ ...rest, ...(killLock ? { killLockBodies: killLock } : {}),
                ...(contact ? { contactFidelity: contact } : {}), ...(axe !== null ? { axeDodgeAskPerPreview: axe } : {}),
                ...(dashOnly !== null ? { dashOnlyWindow: dashOnly } : {}),
                ...(dashShape ? { dashShape } : {}),
                levelSource, clock }, { passes, clock });
            return { settled: true, started: true, result, cancel() {} };
        },
        warm() {},
        dispose() {},
    };
}

/**
 * The solver mode the walker consults (`createRuntimeWalker`'s `solver` dep).
 *
 * @param {object} deps
 * @param {() => object|null} deps.getSession   the page's live session
 * @param {() => object|null} deps.getLevelSource  the room source the session was booted from
 * @param {() => Map|null} [deps.getRecords]  ⛓ S2 — that source's records (level → record), what a worker is sent
 * @param {object|null} [deps.solveService]  ⛓ S2 — where steps 2–3 run (`createWorkerSolveService`); null = in place (S1)
 * @param {number} [deps.budgetWork]  ⛓ DETERMINISTIC BUDGET — one solve's budget in WORK units (`SOLVER_BUDGET_WORK`)
 * @param {number|null} [deps.upgradeWindowWork]  the full pass's dash deadline in work units from the solve's
 *   start (`upgradeWindowWork`); null = the whole budget
 * @param {number} [deps.backstopMs]  the wall-clock backstop (`SOLVE_BACKSTOP_MS`): past it the goal FAILS by name
 * @param {(goal:object) => ({x:number, y:number}|null)} deps.placementOf  a location's entity (OEL)
 * @param {(e:object) => void} [deps.onEvent]  `{type, message, …}` per solve / refutation / decline
 * @param {((why:string) => boolean)|null} [deps.reArrive]  ⛓ seedling-js-held-retry (W7) — ask the page for a FORCED
 *   RE-ARRIVAL: re-boot the room at its arrival, so the next solve is a FRESH one. true = queued. null (the default,
 *   every caller but `jsRuntimeCore`) = no fallback: a refused continuation is declined, as before.
 *
 * ⛓⛓ seedling-js-held-retry (⚖ the maintainer 2026-11-27: "Fix the retry only" → "Include the fallback") — the wasm page's
 * two solve policies (`seedlingWasmPlayback.js` `pollSolve` / `retrySolve` / `fallback`), on the JS page:
 *  1. THE HELD RETRY — an answer CUT at its work budget (`budgetCut`) is handed to `wasmPlayback.expiryAction`:
 *     `provisional` (a plan) plays; `retry` (a refusal, a pass the cut left unanswered, `MAX_SOLVE_RETRIES` not
 *     spent) asks AGAIN, the room still held (the session has not ticked), with the SAME request at
 *     `budget × SOLVE_RETRY_BUDGET_FACTOR` and `passes: passesAfter(passes, answered)` (a pass that answered is not
 *     paid again); `give-up` (a second cut) FAILS the goal by `expiryFailure`'s name — or, on a continuation, falls
 *     back (2). A retry's answer is kept only when `betterAnswer` says it beats what the cut attempt had.
 *  2. CONTINUATION → FRESH SOLVE (W7) — a CONTINUATION (this goal's first ask, on the same run and in the same level
 *     where an earlier goal's plan was played: the wasm page's "solving on from the held room") that cannot be served
 *     (declined, a divergence, or cut twice) is never a failure on its own: ONE forced re-arrival (`reArrive`) per
 *     goal, then a fresh solve from the new arrival, named (`fallback` event) and counted (`stats.fallbacks`). The
 *     fresh solve is not a continuation: its refusal takes the existing path (a decline).
 * WHERE THE JS FRAME DIFFERS (named): there is no `botStatus` and no host teleport — the re-arrival is the page's
 * own `boot(arrival)` (`jsRuntimeCore`), in page; the "held room" is the session not ticking while `solving`; and a
 * refusal that is NOT a cut stays a decline on a fresh solve (the JS walker's decline policy), where wasm fails it.
 *
 * ⛓⛓ seedling-js-decline-idle-reask (`declineIdleReask.js` has the rule; `DECLINE_IDLE_REASK`, ON by default) — ON, a ROOM REFUSAL
 * (`refused`, the one place `take` ends one) may open a SCHEDULE (`reask`) before its outcome: `keysFor` answers idle key
 * sets and asks the goal again at each offset (a pending solve carrying `reask`), and `endReask` runs the first
 * refusal's kept `outcome`. A re-ask is never a continuation and never sets `lastPlayed`.
 */
export function createRuntimeSolver({
    getSession, getLevelSource, getRecords = () => null, placementOf = () => null,
    onEvent = () => {}, maxRefutations = MAX_REFUTATIONS, clock = () => Date.now(), solveService = null,
    budgetWork = SOLVER_BUDGET_WORK, loadBudgetMs = LOAD_BUDGET_MS, upgradeWindowWork: windowWork = SOLVER_UPGRADE_WINDOW_WORK,
    backstopMs = SOLVE_BACKSTOP_MS, reArrive = null,
} = {}) {
    let enabled = false;
    let plan = null;
    /**
     * ⛓ S2 — the solve in flight: `{handle, run, session, prefixLength, goal, solverGoal, askedAt}`, or null.
     * ⛓ seedling-js-held-retry — and its held-retry state: the `request` it sent (a retry re-sends it), the `budget`
     * it ran under, every `budgets` spent, the `retries` spent, the `best` answer a cut attempt had, and whether it
     * is a `continuation`.
     */
    let pending = null;
    /** ⛓ seedling-js-held-retry — the goal (a `clear()` is a new one), its solve asks, and its forced re-arrivals. */
    let goalSeq = 0;
    let asks = 0;
    let fallbacks = 0;
    /** ⛓ W7 — the session a forced re-arrival was asked FROM: the solver holds until the page has replaced it. */
    let awaiting = null;
    /**
     * ⛓ seedling-js-decline-idle-reask — the schedule in hand, or null: `{run, session, goal, solverGoal, outcome (the
     * first refusal's), from (the session's length at the refused ask), length (what it must be now), offsets (still
     * to ask), asked (the last offset asked), hits, deaths, deliveries, stopped, row (its `stats.idleReasks` row)}`.
     */
    let reask = null;
    /** ⛓ …which of the goal's two schedules are spent (`continuation`, `fresh`), and session -> its length after the last plan tick. */
    let reaskSpent = {};
    /** ⛓ hammer-firewand D3 — has a second try with the other door been refused for this goal? */
    let doorTried = false;
    /** ⛓ hammer-firewand — the goals refused after a ride on a lava trap in this room (`LAVATRAP_FERRY` OFF: never one). */
    const ferryMarks = createFerryMarks();
    const planTickEnd = new WeakMap();
    /** ⛓ W7 — where a plan was last played: `{run, level, goalSeq}` (what makes the next goal's solve a continuation). */
    let lastPlayed = null;
    let refutations = 0;
    let lastRefutation = null;
    let budget = budgetKnob(budgetWork, SOLVER_BUDGET_WORK);
    let upgradeWindow = windowWork;
    /** ⛓ SOLVER LIMIT OFF — the construction's backstop (a `null` set restores it); 0 = off. */
    const ownBackstopMs = backstopKnob(backstopMs, SOLVE_BACKSTOP_MS);
    backstopMs = ownBackstopMs;
    let service = solveService;
    const inPlace = createInPlaceSolveService({ clock });
    /** session -> Map(perTick index -> slot): the equips the play made on each live session. */
    const playedEquips = new WeakMap();
    const stats = { solves: 0, refutations: 0, declines: 0, played: 0, lastSolve: null, lastDecline: null, lastDeclineObstacle: null,
        expiries: 0, stale: 0, solving: false, lastWaitMs: null, provisionalPlays: 0, backstops: 0, stops: 0,
        // ⛓ seedling-js-held-retry — the held retries asked, the continuations asked, and each W7 fallback (named)
        retries: 0, continuations: 0, fallbacks: [],
        // ⛓ seedling-held-retry-continue — the cut answers whose first ask had already run on into its held retry
        continues: 0 };

    const emit = (e) => { try { onEvent(e); } catch { /* a listener's bug is not the solve's */ } };

    function refute(why) {
        refutations += 1;
        stats.refutations += 1;
        lastRefutation = why;
        plan = null;
        emit({ type: 'refuted', message: `[js runtime] solver plan refuted (${refutations}/${maxRefutations}) — ${why}` });
    }

    /** ⛓ S2 — drop the solve in flight: its worker is TERMINATED, its answer can never be played. */
    function cancel(why = null) {
        reask = null;
        if (!pending) return;
        const p = pending;
        pending = null;
        stats.solving = false;
        try { p.handle.cancel(); } catch { /* a dead worker is already cancelled */ }
        if (why) emit({ type: 'cancelled', message: `[js runtime] solve cancelled — ${why}` });
    }

    function decline(why, obstacle = null) {
        stats.declines += 1;
        stats.lastDecline = why;
        stats.lastDeclineObstacle = obstacle;
        emit({ type: 'declined', message: `[js runtime] the solver declined — ${why}` });
        // ⛓ WAVE-6 CONSUMER — the refusal's obstacle rides with the decline, so the walker reads the NAME
        // (`arrival-inside-solid` fails the goal at once: walking instead from inside a solid is a stall).
        return obstacle ? { declined: why, obstacle } : { declined: why };
    }

    /** Start a solve of `solverGoal` from the session's live state (steps 2–3, behind the service). */
    function start(run, goal, solverGoal, schedule = null) {
        const session = getSession();
        if (!session || session.run !== run) throw new ShadowDivergence('the walker\'s run is not the page session\'s run');
        // ⛓ W7 — a CONTINUATION: this goal's first ask, on the run and in the level where an EARLIER goal's plan was
        // played (the wasm page's "solving on from the held room"). Every other ask (a re-solve after a refutation, a
        // decline-retry, the fresh solve after a fallback) is not one.
        const continuation = schedule === null && asks === 0 && lastPlayed !== null && lastPlayed.run === run && lastPlayed.level === goal.level
            && lastPlayed.goalSeq !== goalSeq;
        const request = {
            staging: session.staging, perTick: session.perTick, live: liveOf(run), solverGoal,
            // ⛓ hammer-firewand D3 — after a continuation or a re-ask the page has more to try; and one refused second try
            // per goal is enough (the walker's own retries)
            ...laterAskMark(continuation || schedule !== null || doorTried),
            ...ferryMarks.fields(solverGoal),
            // ⛓ P2 JS-RUNTIME PIN — the session's build (jsRuntimeCore: p4g), only when it names one, as a copy.
            ...(Array.isArray(session.capabilities) ? { capabilities: [...session.capabilities] } : {}),
            name: `js-runtime-L${goal.level}-${goal.kind}`,
            // ⛓ S3 — the shadow carries the LIVE run's own persistence mode, never a second answer.
            scratchPersistence: run.scratchPersistence === true,
            equips: playedEquips.get(session) ?? null,
            // ⛓ DETERMINISTIC BUDGET — the worker's pass deadlines, in work units (the in-place service drops both).
            budgetWork: budget, upgradeWindowWork: upgradeWindow,
            // ⛓ seedling-held-retry-continue (`HELD_RETRY_CONTINUE`, ON): the first ask may run on into what its held
            // retry would ask (`solveAnytime`'s continue); `retryHeld` takes it off again
            ...(HELD_RETRY_CONTINUE.enabled && budgetLimited(budget) ? { continueBudgetWork: budget * SOLVE_RETRY_BUDGET_FACTOR } : {}),
        };
        asks += 1;
        if (continuation) stats.continuations += 1;
        const records = getRecords();
        const budgets = budgetLimited(budget) ? [budget] : [];
        const handle = send(request, records, { retry: 0, budgets });
        pending = { handle, run, session, prefixLength: session.perTick.length, goal, solverGoal, askedAt: clock(), startedAt: null,
            request, records, budget, budgets, retries: 0, best: null, continuation, ...(schedule ? { reask: schedule } : {}) };
        stats.solving = true;
        if (!handle.settled) {
            emit({ type: 'solving', continuation, message: `[js runtime] solving ${solverGoal.kind} in level ${goal.level} `
                + `(budget ${budgetText(budget)}) — the room is held while the solver thinks` });
        }
    }

    /** One request to the service (or in place). ⛓ RETRY ATTEMPT — the service is TOLD which attempt it is. */
    function send(request, records, attempt) {
        return service
            ? service.start({ ...request, source: { records } }, { attempt: { retry: attempt.retry, budgets: [...attempt.budgets] } })
            : inPlace.start({ ...request, levelSource: getLevelSource() });
    }

    /**
     * ⛓ seedling-js-held-retry (O2, `seedlingWasmPlayback.retrySolve`) — THE HELD RETRY: the session has not ticked
     * (the room is held), so the SAME request is sent again with `SOLVE_RETRY_BUDGET_FACTOR`× the budget, resuming at
     * the first pass the cut left unanswered (`passesAfter`). What the cut attempt answered is kept (`best`).
     * false = nothing to retry (no work limit, or no pass left).
     */
    function retryHeld(p, cut) {
        if (!budgetLimited(p.budget)) return false;
        // ⛓ seedling-js-held-retry-full-first (`HELD_RETRY_FULL_FIRST`, OFF ⇒ the same list): the fullest pass first
        const passes = heldRetryPasses(passesAfter(p.request.passes ?? ANYTIME_PASSES, p.handle.answered ?? 0), cut);
        if (passes.length === 0) return false;
        const next = p.budget * SOLVE_RETRY_BUDGET_FACTOR;
        // ⛓ seedling-held-retry-continue: the retry is not continued again
        const { continueBudgetWork: _continue, ...asked } = p.request;
        const request = { ...asked, passes, budgetWork: next };
        const budgets = [...p.budgets, next];
        const retries = p.retries + 1;
        stats.retries += 1;
        const handle = send(request, p.records, { retry: retries, budgets });
        pending = { ...p, handle, request, budget: next, budgets, retries, best: betterAnswer(p.best, cut) ? cut : p.best,
            askedAt: clock(), startedAt: null };
        stats.solving = true;
        emit({ type: 'retry', message: `[js runtime] ${p.goal.name ?? p.goal.kind}: the solver ran out of ${p.budget} work units `
            + `in level ${p.goal.level} — asking again with ${next}, the room held (retry ${retries})` });
        return true;
    }

    /**
     * ⛓ seedling-js-held-retry (W7, `seedlingWasmPlayback.fallback`) — a continuation that cannot be served falls back
     * to a FORCED RE-ARRIVAL, named, never a failure on its own: ONE per goal. The page re-boots the room at its
     * arrival (`reArrive`); until the session is replaced the room stays held, then the next ask is a fresh solve.
     * false = no fallback here (no `reArrive`, or this goal's is spent): the caller takes the existing path.
     */
    function fallback(p, why, kind) {
        if (typeof reArrive !== 'function' || fallbacks >= 1) return false;
        const g = p.goal;
        if (reArrive(`re-entering level ${g.level} (forced re-arrival: ${why.split('\n')[0]})`) !== true) return false;
        fallbacks += 1;
        awaiting = p.session;
        ferryMarks.reArrived(); // ⛓ hammer-firewand — at most once a goal (`fallbacks`): the fresh solve may ride again
        stats.fallbacks.push({ goal: g.name ?? g.kind, level: g.level, kind, why });
        emit({ type: 'fallback', kind, message: `[js runtime] ${g.name ?? g.kind}: ${why} — falling back to a forced re-arrival` });
        return true;
    }

    /**
     * ⛓ seedling-js-decline-idle-reask — an ask ended in `answer`, whose outcome is `outcome()` (a fallback, a decline, a
     * failure). OFF, or not a room refusal: that outcome. ON: the goal's schedule first (`declineIdleReask.js`).
     */
    function refused(p, answer, outcome) {
        if (p.reask && answer?.kind === 'divergence') return reaskBroke(p.reask, `a divergence: ${answer.message}`);
        if (p.reask) return nextReask(p.reask, `refused: ${String(answer?.message ?? '').split('\n')[0]}`);
        if (!roomRefusal(answer) || !declineIdleReaskOn()) return outcome();
        return openReask(p, outcome);
    }

    /** The goal's schedule after `p`'s ask, once per kind of ask; `outcome()` when it is spent, has no open offset, or ships nothing. */
    function openReask(p, outcome) {
        const kind = p.continuation ? 'continuation' : 'fresh';
        if (reaskSpent[kind]) return outcome();
        reaskSpent[kind] = true;
        const { run, session } = p;
        const from = session.perTick.length;
        const row = { goal: p.goal.name ?? p.goal.kind, level: p.goal.level, kind, unheld: from - (planTickEnd.get(session) ?? 0),
            hitAt: null, tried: [], end: null };
        (stats.idleReasks ??= []).push(row);
        reask = { run, session, goal: p.goal, solverGoal: p.solverGoal, outcome, from, length: from, offsets: [], asked: 0,
            hits: modelHitCount(run), deaths: run.playerDeaths.length, deliveries: -1, stopped: false, row };
        if (!aimReask(reask)) return endReask('no later moment is open');
        emit({ type: 'idle-reask', message: `[js runtime] ${row.goal}: refused in level ${row.level} — standing still and asking `
            + `again after ${reask.offsets.join(', ')} idle tick(s)` });
        return idleReask();
    }

    /**
     * The offsets still open from where the schedule stands: a FORK (the session's tape replayed, the live run's digest
     * or nothing) stands still first. Again after a delivery, which changes the world the fork was built in.
     */
    function aimReask(s) {
        const done = s.length - s.from;
        s.deliveries = (s.session.staging.deliveries ?? []).length;
        const open = (hitAt) => reaskOffsets({ unheld: s.row.unheld, hitAt, asked: s.asked });
        if (open(null).length === 0) { s.offsets = []; return false; } // the cap alone closes it: no fork to pay for
        let hit;
        try {
            const fork = replayTape({ staging: s.session.staging, perTick: s.session.perTick, levelSource: getLevelSource(),
                scratchPersistence: s.run.scratchPersistence === true, equips: playedEquips.get(s.session) ?? null,
                capabilities: s.session.capabilities ?? null });
            if (runDigest(fork) !== runDigest(s.run)) { s.offsets = []; return false; }
            hit = firstIdleHit(fork, IDLE_REASK_OFFSETS.at(-1) - done, modelHitCount);
        } catch { s.offsets = []; return false; }
        s.row.hitAt = hit === null ? null : done + hit;
        s.offsets = open(s.row.hitAt);
        return s.offsets.length > 0;
    }

    /** This re-ask shipped nothing (`why`): stand on to the next offset, or end. */
    function nextReask(s, why) {
        s.row.tried.push({ at: s.length - s.from, why });
        emit({ type: 'idle-reask', message: `[js runtime] ${s.row.goal}: asked again after ${s.length - s.from} idle tick(s) — ${why}` });
        reask = s;
        return s.offsets.length > 0 ? idleReask() : endReask('nothing shipped');
    }

    /** One idle tick: the player stands still. */
    function idleReask() {
        reask.length += 1;
        return { held: new Set() };
    }

    /** The schedule is over with nothing to play: the first refusal's own outcome. */
    function endReask(why) {
        const s = reask;
        reask = null;
        s.row.end = why;
        emit({ type: 'idle-reask', message: `[js runtime] ${s.row.goal}: no idle re-ask helped — ${why}` });
        return s.outcome();
    }

    /**
     * The schedule's tick, with no solve in flight: idle on, ask, or end. null = the session was replaced (the
     * schedule is dropped and the caller asks from the new one).
     */
    function stepReask(run) {
        const s = reask;
        if (s.stopped) { reask = null; s.row.end = 'stopped'; return { failed: stoppedText(s) }; }
        if (s.run !== run || s.session !== getSession()) { reask = null; s.row.end = 'a new session'; return null; }
        if (modelHitCount(run) > s.hits || run.playerDeaths.length > s.deaths) return endReask('the player was hit');
        if (s.session.perTick.length !== s.length) return endReask('the session ran ticks of its own');
        if ((s.session.staging.deliveries ?? []).length !== s.deliveries && !aimReask(s)) return endReask('no later moment is open');
        if (s.length - s.from < s.offsets[0]) return idleReask();
        s.asked = s.offsets.shift();
        reask = null;
        start(run, s.goal, s.solverGoal, s);
        return take(run);
    }

    /** ⛓ SOLVER LIMIT OFF — the goal's failure after the player's Stop. */
    const stoppedText = ({ goal, solverGoal }) => `${SOLVE_STOPPED_BY_PLAYER} on ${solverGoal.kind} in level ${goal.level} (terminated; `
        + `${ownBudgetClause(budget)})`;

    /** ⛓ seedling-js-decline-idle-reask — a re-ask that ended otherwise than by an answer: its schedule ends. */
    function reaskBroke(s, why) {
        s.row.tried.push({ at: s.length - s.from, why });
        reask = s;
        return endReask(why);
    }

    /** The answer in hand → a plan, a decline or a failure (null = keep waiting). */
    function take(run) {
        const p = pending;
        const now = clock();
        // ⛓ SOLVER LIMIT OFF — Stop: the worker is already terminated (`stop`); the goal FAILS by that name, at once,
        // and the room is no longer held. A plan the solve had in hand is NOT played.
        if (p.stopped) {
            pending = null;
            stats.solving = false;
            stats.lastWaitMs = now - p.askedAt;
            return { failed: stoppedText(p) };
        }
        // ⛔ A plan is played only from the state it was solved from: a run
        // replaced while the solver thinks makes its answer STALE at once.
        if (p.run !== run || p.session !== getSession()) {
            cancel();
            stats.stale += 1;
            if (p.reask) p.reask.row.end = 'a new session';
            refute('the run was re-booted while the solver thought (an item flag or a host teleport) — its answer is stale');
            return null;
        }
        const settled = p.handle.settled;
        // ⛓ SOLVE AHEAD, RETRY — an adopted ahead solve may have sent its held retry already: this solve is that retry
        if (takeHeldRetry(p, p.handle)) { p.askedAt = now; p.startedAt = null; }
        if (!settled) {
            // ⛓ DETERMINISTIC BUDGET — the page WAITS for the worker's answer: its budget is work, bounded in
            // the worker (`passShouldStop`). The wall clock is only a BACKSTOP, and it never picks an answer —
            // past it the goal FAILS by name, and a plan already in hand is NOT played.
            if (p.startedAt === null && p.handle.started) p.startedAt = now;
            const startedAt = p.startedAt;
            if (startedAt !== null && backstopPassed(backstopMs, now - startedAt)) {
                cancel();
                stats.backstops += 1;
                stats.lastWaitMs = now - p.askedAt;
                if (p.reask) return reaskBroke(p.reask, 'the re-ask exceeded the backstop');
                return { failed: `the solve exceeded the backstop on this machine (${seconds(backstopMs)}) on `
                    + `${p.solverGoal.kind} in level ${p.goal.level} (terminated; ${ownBudgetClause(budget)})`, cause: 'noWay' };
            }
            if (startedAt === null && now - p.askedAt > loadBudgetMs) {
                cancel();
                stats.backstops += 1;
                if (p.reask) return reaskBroke(p.reask, 'the re-ask never started');
                return { failed: `the solver did not start within ${seconds(loadBudgetMs)} on this machine (its worker never loaded)` };
            }
            return { solving: true };
        }
        pending = null;
        stats.solving = false;
        stats.lastWaitMs = now - p.askedAt;
        const r = p.handle.result;
        // ⛓ SOLVER LIMIT OFF — a solve STOPPED at its service (`handle.stop`, the panel's Stop): the goal FAILS by
        // name — never a decline the walker would walk instead, never a plan.
        if (r?.kind === 'stopped') {
            stats.stops += 1;
            return { failed: stoppedText(p) };
        }
        if (r?.ok === false && r.passes?.some((row) => row.doorRoute)) doorTried = true; // ⛓ hammer-firewand D3
        ferryMarks.note(p.solverGoal, r);
        // ⛓ DETERMINISTIC BUDGET — a later pass cut at the work budget (the successor of a page expiry).
        const expired = budgetCut(r);
        if (expired) stats.expiries += 1;
        // ⛔ A plan is played only from the state it was solved from.
        if (p.session.perTick.length !== p.prefixLength) {
            stats.stale += 1;
            if (p.reask) return reaskBroke(p.reask, 'the session ran ticks of its own');
            refute(`the session ticked while the solver thought (${p.prefixLength} → ${p.session.perTick.length} `
                + 'tick(s)) — its answer is stale');
            return null;
        }
        let res = r;
        // ⛓ seedling-js-held-retry (O2) — a CUT answer goes to the wasm page's own policy (`expiryAction`): a plan plays
        // (provisional), a refusal with a pass left is asked again HELD at 4×, a second cut ends the goal by name
        // (`expiryFailure`) — or, on a continuation, falls back (W7). `seedlingWasmPlayback.pollSolve` :1544-1562.
        if (expired) {
            const unanswered = (p.handle.answered ?? 0) < (p.request.passes ?? ANYTIME_PASSES).length;
            // ⛓ seedling-held-retry-continue — a continued answer has had its held retry (`continued`): the policy reads it so
            const ran = r.continued ? 1 : 0;
            if (ran) stats.continues += 1;
            const action = expiryAction({ provisional: r, retries: p.retries + ran, unanswered });
            if (action === 'retry' && retryHeld(p, r)) return { solving: true };
            if (action !== 'provisional') {
                const refusal = betterAnswer(p.best, r) ? r : p.best;
                const why = expiryFailure({ goal: p.goal, budgets: ran ? [...p.budgets, r.continued.budget]
                    : p.budgets, refusal });
                return refused(p, refusal, () => {
                    if (p.continuation && fallback(p, why, 'continuation-budget')) return { solving: true };
                    // ⛓ ask again: the goal fails here. An answer that only ran out of work is asked again first
                    return outOfWork(refusal) && declineIdleReaskOn() ? openReask(p, () => ({ failed: why, cause: 'noWay' })) : { failed: why, cause: 'noWay' };
                });
            }
        }
        // ⛓ O2 — a retry's answer against what the cut attempt's passes had answered.
        if (p.best && !betterAnswer(p.best, res)) res = p.best;
        if (!res.ok) return refused(p, res, () => {
            // ⛓ W7 — a continuation the solver cannot serve (any refusal kind, as on the wasm page) falls back.
            if (p.continuation && fallback(p, `the solver declined ${p.goal.name ?? p.goal.kind} in level ${p.goal.level} `
                + `(${res.kind}): ${res.message}`, 'continuation-declined')) return { solving: true };
            if (res.kind === 'divergence') return { failed: res.message };
            return decline(String(res.message), res.obstacle ?? null);
        });
        // ⛓ seedling-js-decline-idle-reask — a re-ask's plan is played only when the model calls it hitless.
        if (p.reask) {
            if (planTakesHit(res.plan) !== false) return nextReask(p.reask, 'solved, but its plan is not hitless: not played');
            p.reask.row.tried.push({ at: p.reask.length - p.reask.from, why: null, ticks: res.plan.solution.length });
            p.reask.row.end = 'solved';
        }
        return played(p, res, budgetCut(res));
    }

    /** A plan in hand (`r`) → the plan this solver plays (`take`'s last step, unchanged but for the hoist). */
    function played(p, r, expired) {
        const plan0 = r.plan;
        stats.solves += 1;
        if (expired) stats.provisionalPlays += 1;
        stats.lastSolve = { level: p.goal.level, goal: p.solverGoal, keys: plan0.solution.length, verbs: plan0.verbs,
            replayMs: plan0.replayMs, solveMs: plan0.solveMs, prefix: plan0.prefixLength, waitMs: stats.lastWaitMs,
            where: service ? service.kind : inPlace.kind,
            // ⛓ ANYTIME — which pass made the plan, whether a later pass was cut at the budget, and every pass's row
            pass: plan0.pass ?? null, expired, passes: plan0.passes ?? p.handle.passes ?? null,
            /** Where the solved shadow ended — the live run must end there too. */
            end: { ...plan0.expected[plan0.expected.length - 1] },
            // ⛓ FORCED-HIT CONSUMER — the billed crossings and the damage the plan ends on (absent = none billed)
            ...forcedHitFieldsOf(plan0) };
        emit({ type: 'solved', message: `[js runtime] solved ${p.solverGoal.kind} in level ${p.goal.level}: `
            + `${plan0.solution.length} tick(s), verbs ${plan0.verbs.join(', ') || '—'} (replay ${plan0.replayMs} ms over `
            + `${plan0.prefixLength} tick(s), solve ${plan0.solveMs} ms${service ? `, ${service.kind}` : ''}`
            + `${plan0.pass ? `; ${passNote(plan0, { expired })}` : ''}${forcedHitNote(plan0)})` });
        plan = { ...plan0, run: p.run, i: 0 };
        return null;
    }

    return {
        get enabled() { return enabled; },
        set enabled(v) {
            enabled = Boolean(v);
            if (!enabled) { plan = null; cancel(); } else service?.warm?.();
        },
        /** True while a plan is being played (the core's burst and `autoAdvanceText` read it). */
        get planning() { return plan !== null; },
        /** ⛓ S2 — true while a solve is in flight (the page holds the model). */
        // ⛓ W7 — and while a forced re-arrival is pending (the room is held until the page re-boots it).
        get solving() { return (pending !== null && !pending.stopped) || awaiting !== null; },
        /**
         * ⛓ SHOW THE HOLD (slice `seedling-js-show-the-hold`) — READ-ONLY, for the status: while the room is held,
         * `{elapsedMs, limitMs}` — the time since the solve in flight STARTED on this solver's clock (its worker's
         * start, the backstop's own origin; its ask until the worker has started; null while a W7 re-arrival is
         * awaited, no solve in flight) and the effective backstop (`backstopMs`; 0 = off). null = not held. It
         * decides nothing: `take` still reads the clock and the backstop itself.
         */
        get hold() {
            if (pending !== null && !pending.stopped) {
                return { elapsedMs: Math.max(0, clock() - (pending.startedAt ?? pending.askedAt)), limitMs: backstopMs };
            }
            return awaiting !== null ? { elapsedMs: null, limitMs: backstopMs } : null;
        },
        /** Planned keys not yet played. */
        get remaining() { return plan ? plan.solution.length - plan.i : 0; },
        /**
         * ⛓ TRAILING EQUIP — true while `run`'s plan still owes its trailing equip tick (the idle tick
         * `solveFromTape` appends for a selection after the last one): the walker plays it before settling
         * a goal that is already done, so the page ends on the planned slot, as the wasm tape does.
         */
        owesTrailingTick(run) {
            return Boolean(plan?.trailingEquip && plan.run === run && plan.i === plan.solution.length - 1);
        },
        get stats() {
            return { ...stats, fallbacks: stats.fallbacks.map((f) => ({ ...f })), refutations: stats.refutations, current: refutations,
                lastRefutation, budgetWork: budget };
        },
        /** ⛓ DETERMINISTIC BUDGET — one solve's budget, in work units (a test knob and the page's `?solverBudgetWork=`). */
        get budgetWork() { return budget; },
        /**
         * ⛓ SOLVER LIMIT OFF — `budgetKnob`'s rule: a positive number is the budget, 0 = no work limit, null /
         * undefined = the construction's own budget again; anything else leaves the budget as it is.
         */
        set budgetWork(n) { budget = n === null || n === undefined ? budgetKnob(budgetWork, SOLVER_BUDGET_WORK) : budgetKnob(n, budget); },
        /** The upgrade window in work units (`upgradeWindowWork`; null / non-positive = the whole budget). */
        get upgradeWindowWork() { return upgradeWindow; },
        set upgradeWindowWork(n) { const v = Number(n); upgradeWindow = n !== null && Number.isFinite(v) && v > 0 ? v : null; },
        /** The wall-clock backstop, in ms (a test knob; it only ever FAILS a goal by name). */
        get backstopMs() { return backstopMs; },
        /** ⛓ SOLVER LIMIT OFF — positive = that many ms, 0 = off, null / undefined = the construction's own. */
        set backstopMs(ms) { backstopMs = ms === null || ms === undefined ? ownBackstopMs : backstopKnob(ms, backstopMs); },
        /**
         * ⛓ SOLVER LIMIT OFF — Stop: TERMINATE the solve in flight (its worker goes; the next solve gets a fresh
         * one) and fail the goal by name at the next tick (`SOLVE_STOPPED_BY_PLAYER`). false = no solve in flight.
         */
        stop() {
            const p = pending;
            if (!p && reask && !reask.stopped) {
                // ⛓ seedling-js-decline-idle-reask — between two re-asks nothing is in flight: the goal still fails by name
                reask.stopped = true;
                stats.stops += 1;
                emit({ type: 'stopped', message: `[js runtime] ${SOLVE_STOPPED_BY_PLAYER} on ${reask.solverGoal.kind} in level ${reask.goal.level}` });
                return true;
            }
            if (!p || p.stopped) return false;
            p.stopped = true;
            stats.stops += 1;
            // `take` fails the goal at the next tick (`p.stopped`), whatever the handle settles to
            try { p.handle.stop ? p.handle.stop(SOLVE_STOPPED_BY_PLAYER) : p.handle.cancel(); } catch { /* already gone */ }
            emit({ type: 'stopped', message: `[js runtime] ${SOLVE_STOPPED_BY_PLAYER} on ${p.solverGoal.kind} in level ${p.goal.level}` });
            return true;
        },
        /** ⛓ S2 — swap the solve service (the page's worker; null = in place). Cancels a solve in flight. */
        setSolveService(next) { cancel(); service = next ?? null; if (enabled) service?.warm?.(); },
        get solveService() { return service; },
        /** A new goal (or none): forget the plan, the solve in flight and the refutation count. */
        clear() {
            plan = null; cancel(); refutations = 0; lastRefutation = null;
            // ⛓ seedling-js-held-retry — a new goal: its asks and its one fallback start again (a re-arrival asked for
            // the old goal is the page's to land; the new goal does not wait on it).
            goalSeq += 1; asks = 0; fallbacks = 0; awaiting = null; reaskSpent = {}; doorTried = false;
        },
        /** ⛓ S2 — the walk left this goal's room or settled: a solve in flight is dropped (named). */
        cancel(why) { cancel(why); },
        /**
         * This tick's keys: `{held}`; `{solving}` (⛓ S2 — hold the room, a
         * solve is in flight); `{declined: why}` (walk instead); `{failed:
         * why, cause?}` (the goal fails; `cause` 'noWay' when it looked and ran out of work or time); or null (not the solver's goal — the walker
         * walks, nothing said).
         */
        keysFor(run, goal, resolved) {
            if (!enabled) return null;
            ferryMarks.inRoom(run.level);
            const mapped = solverGoalFor(goal, {
                run, resolved, placement: goal?.kind === 'location' ? placementOf(goal) : null, levelSource: getLevelSource(),
            });
            // ⛓ EVENT GOALS — an event's refusal (`wrong-level`, `no-verb`) FAILS the goal by that name: no walk sets a flag.
            if (mapped.walker && goal?.event && mapped.refusal) { cancel(); return { failed: mapped.walker }; }
            if (mapped.walker) { cancel(); return null; }
            // ⛓ W7 — a forced re-arrival is pending: HOLD until the page has replaced the session, then solve fresh.
            if (awaiting !== null) {
                if (getSession() === awaiting) return { solving: true };
                awaiting = null;
            }
            if (plan) {
                if (plan.run !== run) refute('the run was re-booted (an item flag or a host teleport) — a new session');
                else if (plan.i >= plan.solution.length) refute('the plan played out and the goal is not complete');
                else if (!sameRow(rowOf(run), plan.expected[plan.i])) {
                    refute(`tick ${plan.i} of the plan: live ${showRow(rowOf(run))}, expected ${showRow(plan.expected[plan.i])}`);
                }
            }
            if (!plan && pending) {
                const out = take(run);
                if (out) return out;
            }
            if (!plan && reask) {
                const out = stepReask(run);
                if (out) return out;
            }
            if (!plan) {
                if (refutations >= maxRefutations) {
                    return { failed: `the solver's plan was refuted ${refutations} time(s) — last: ${lastRefutation}` };
                }
                try {
                    start(run, goal, mapped.goal);
                } catch (err) {
                    if (err instanceof ShadowDivergence) return { failed: err.message };
                    throw err;
                }
                const out = take(run);
                if (out) return out;
                if (!plan) {
                    // A stale in-place answer cannot happen (nothing moves inside a synchronous solve).
                    return { failed: `the solver's plan was refuted ${refutations} time(s) — last: ${lastRefutation}` };
                }
            }
            const slot = plan.equipsAt.get(plan.i);
            if (slot !== undefined) {
                run.equipNow(slot);
                const session = getSession();
                if (!playedEquips.has(session)) playedEquips.set(session, new Map());
                playedEquips.get(session).set(session.perTick.length, slot);
            }
            const held = new Set(plan.solution[plan.i]);
            plan.i += 1;
            stats.played += 1;
            // ⛓ W7 — where a plan was played: the next goal's first solve on this run, in this level, is a continuation.
            lastPlayed = { run, level: run.level, goalSeq };
            planTickEnd.set(getSession(), getSession().perTick.length + 1);
            return { held };
        },
    };
}
