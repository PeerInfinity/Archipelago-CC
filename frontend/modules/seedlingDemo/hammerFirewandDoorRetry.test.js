/**
 * hammer-firewand D3 (⚖ the maintainer 2026-12-27, "I choose B"): the way through level 101, `FRONTIER_DOOR_RETRY` (ON since 2026-12-30).
 *
 * The staging is made up: the level's own arrival (288,240) with an inventory that holds the Ghost Sword, whose swing is
 * the one press that breaks the ghost rock and lights the pole. The exit is the stairs at (144,96) to level 102.
 *   1. The nearest-first order refuses at the fire lock beside the aim (`held: false`), a way round it exists, and the second
 *      try, in the fewest-doors order, starts at the ghost rock. A request its page can still follow up gets no second try.
 *   2. The light arm lights the pole with the ghost swing, by the `pole` verb's own stance and executor, from a stance
 *      whose way there does not cross the trap the light is for. With the switch OFF it refuses as before.
 *
 * MUTANTS, each red on the row named:
 *   m1 `FRONTIER_DOOR_RETRY` OFF by default                      -> 'ships ON'
 *   m2 the light arm's ghost branch deleted                      -> 'the whole way'
 *   m3 the trap's volume not handed to the stance's corridor     -> 'the whole way', 'the way to the stance'
 *   m4 the arm presses a pole a dash on the way has lit          -> 'a dash on the way lit the pole'
 *   m5 `laterAsk` not read in `solveAnytime`                     -> 'a request marked `laterAsk`'
 *   m6 the watch never notes the door (`unheld`)                 -> 'the page\'s solve', 'the survey\'s solve'
 *   m7 the second try on the whole budget, not on what is left   -> 'the second try spends what the first left'
 *   m8 the second try's cut kept as the row's `limit`            -> 'the page: a second try cut at the budget'
 *   m9 the second try asked with no way round the door (`way` not read) -> 'no way round'
 *   m10 `doorTried` never set                                    -> 'the page: one refused second try per goal'
 *   m11 the light arm's branch not behind the switch             -> 'OFF: the light arm'
 *   m12 `laterAskMark` not behind the switch                     -> 'OFF: no `laterAsk` field'
 *   m13 the refused door is no wall for the second try's route   -> 'the refused door is a wall'
 *   m14 `held: false` not asked                                  -> 'a door the run has the item for'
 */
import { describe, expect, it } from 'vitest';

import { atlasLevelSource } from './levelSource.js';
import { createRunForStaging } from './tapeRunner.js';
import { arrivalStaging } from './fidelityArrival.js';
import { playerBoxAt } from './playerPhysicsV2.js';
import { withDeclineIdleReask } from './declineIdleReask.js';
import { budgetedAnswer, totemRig } from './declineIdleReaskRig.js';
import { laterAskMark, liveOf, replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { twoPassSolve } from './twoPassSolve.js';
import {
    FRONTIER_DOOR_RETRY, FRONTIER_DOOR_RETRY_DEFAULT, frontierDoorWatchNew, frontierDoorWayRound, solveSegment, SolverRefusal, withFrontierDoorRetry,
    withFrontierDoorRoute, withFrontierDoorShut, withFrontierDoorWatch,
} from './solverBot.js';

const SRC = atlasLevelSource();
const BOOT = { level: 101, x: 288, y: 240 };
const GHOST = ['hasSword', 'hasShield', 'hasFire', 'canSwim', 'hasSpear', 'hasGhostSword'];
const EXIT = { kind: 'reach-exit', exit: { x: 144, y: 96 } };
const POLE = 'lightpole@144,64';
const TRAP = 'darktrap@160,80';

/** The exit solved on a fresh run in the fewest-doors order (`route: false`: nearest first); `flips` = the pole's lit states as they changed. */
function solveExit({ items = GHOST, cleared = [], dashMode = 'none', route = true, on = true } = {}) {
    const run = createRunForStaging(arrivalStaging(BOOT, { items, cleared }), SRC);
    const flips = [];
    let was = run.lightPolesNow.find((p) => p.id === POLE)?.activate ?? null;
    const advance = run.advance.bind(run);
    run.advance = (...a) => {
        const r = advance(...a);
        const now = run.level === BOOT.level ? run.lightPolesNow.find((p) => p.id === POLE)?.activate ?? was : was;
        if (now !== was) { flips.push(now); was = now; }
        return r;
    };
    let err = null;
    let out = null;
    try { out = withFrontierDoorRetry(on, () => withFrontierDoorRoute(route,
        () => solveSegment({ run, goals: [EXIT], name: 'l101-exit', boot: BOOT, dashMode }))); } catch (e) {
        if (!(e instanceof SolverRefusal)) throw e;
        err = e;
    }
    return { run, out, err, flips, light: (out?.records ?? []).filter((r) => r.arm === 'light') };
}

/** The whole way, solved once for the rows that read it. */
let whole = null;
const wholeWay = () => (whole ??= solveExit());

describe('level 101 with the Ghost Sword, from its arrival to the exit to level 102', () => {
    it.skipIf(process.env.SEEDLING_FRONTIER_DOOR_RETRY)('`FRONTIER_DOOR_RETRY` ships ON', () => {
        expect(FRONTIER_DOOR_RETRY_DEFAULT).toBe(true);
        expect(FRONTIER_DOOR_RETRY.enabled).toBe(true);
    });

    /** The page's request for the exit from the arrival, dashless pass only. */
    const askNow = (more = {}) => {
        const staging = arrivalStaging(BOOT, { items: GHOST, cleared: [] });
        const run = replayTape({ staging: structuredClone(staging), perTick: [], levelSource: SRC, scratchPersistence: true });
        return solveAnytime({ staging, perTick: [], levelSource: SRC, scratchPersistence: true, live: liveOf(run), solverGoal: EXIT,
            budgetWork: 640, ...more }, { passes: [{ pass: 'dashless', dashMode: 'none' }] });
    };
    const ask = (more) => withFrontierDoorRetry(true, () => askNow(more));
    const askOff = (more) => withFrontierDoorRetry(false, () => askNow(more));

    it('the page\'s solve: refused nearest first, solved by the second try', () => {
        const a = ask();
        expect(a.ok).toBe(true);
        expect(a.plan.doorRoute).toBe(true);
        expect(a.passes.map((p) => [p.ok, p.doorRoute === true])).toEqual([[false, false], [true, true]]);
        expect(a.work).toBe(a.passes[0].work + a.passes[1].work);
        const off = askOff();
        expect(off.ok).toBe(false);
        expect(off.message).toMatch(/magicallockfire/);
        expect(off.work).toBe(a.passes[0].work);
    }, 60_000);

    it('a request marked `laterAsk` gets no second try: the refusal of the nearest-first order, at its own cost', () => {
        const a = ask({ laterAsk: true });
        const off = askOff();
        expect([a.ok, a.message, a.work]).toEqual([false, off.message, off.work]);
    }, 60_000);

    it('the second try spends what the first left', () => {
        const spent = askOff().work;
        const { passes } = ask({ budgetWork: spent + 5 });
        expect(passes).toHaveLength(2);
        expect(passes[1]).toMatchObject({ ok: false, doorRoute: true, doorRouteLimit: 'budget' });
        expect(passes[1].work).toBe(5 + 1); // five units were left: the ask after the fifth trips
        expect(ask({ budgetWork: spent }).passes).toHaveLength(1);
    }, 60_000);

    it('the page: a second try cut at the budget leaves the first refusal an ordinary decline', () => withDeclineIdleReask(false, () => {
        const goal = { kind: 'exit', level: 101, name: 'the stairs to level 102', tiles: [[EXIT.exit.x / 16, EXIT.exit.y / 16]] };
        const play = (retry) => withFrontierDoorRetry(retry, () => {
            let result = null;
            const rig = totemRig({ ask: { staging: arrivalStaging(BOOT, { items: GHOST, cleared: [] }), perTick: [], planTicks: 0, equips: new Map() },
                levelSource: SRC, goal, idle: 0, answer: ({ continueBudgetWork: _c, ...request }) => {
                    const out = budgetedAnswer({ ...request, budgetWork: 60 }, SRC);
                    result = out.result;
                    return out;
                } });
            return { said: rig.settle(), expiries: rig.solver.stats.expiries, passes: result.passes };
        });
        const on = play(true);
        const off = play(false);
        expect(on.passes.some((r) => r.doorRoute && r.deadline)).toBe(true); // the second try ran and was cut
        expect(off.said.declined).toMatch(/magicallockfire/);
        expect([on.said, on.expiries]).toEqual([off.said, off.expiries]);
    }), 60_000);

    it('the page: one refused second try per goal, then the next goal has its own', () => withDeclineIdleReask(false, () => withFrontierDoorRetry(true, () => {
        const goal = { kind: 'exit', level: 101, name: 'the stairs to level 102', tiles: [[EXIT.exit.x / 16, EXIT.exit.y / 16]] };
        const marks = [];
        const rig = totemRig({ ask: { staging: arrivalStaging(BOOT, { items: GHOST, cleared: [] }), perTick: [], planTicks: 0, equips: new Map() },
            levelSource: SRC, goal, idle: 0, answer: ({ continueBudgetWork: _c, ...request }) => {
                marks.push(request.laterAsk === true);
                return budgetedAnswer({ ...request, budgetWork: 60 }, SRC);
            } });
        rig.settle();
        rig.settle();
        rig.solver.clear();
        rig.settle();
        expect(marks).toEqual([false, true, false]);
    })), 60_000);

    /** One dashless solve, nearest first unless `around` sets the order, with a watch on it: `{watch, message}`. */
    const watched = (boot, items, exit, around = (fn) => fn()) => {
        const watch = frontierDoorWatchNew();
        const run = createRunForStaging(arrivalStaging(boot, { items, cleared: [] }), SRC);
        let message = null;
        try {
            withFrontierDoorRetry(true, () => withFrontierDoorWatch(() => around(() => solveSegment({ run, name: 'watched', boot, dashMode: 'none',
                goals: [{ kind: 'reach-exit', exit }] })), watch));
        } catch (e) {
            if (!(e instanceof SolverRefusal)) throw e;
            message = e.message;
        }
        return { watch, message };
    };

    it('the refused door is a wall for the second try\'s route: with the ghost rock shut it does not lead', () => {
        const first = watched(BOOT, GHOST, EXIT.exit);
        expect(first.watch).toEqual({ unheld: expect.stringMatching(/^magicallockfire@/), way: expect.stringMatching(/^breakablerockghost@/) });
        expect(watched(BOOT, GHOST, EXIT.exit, (fn) => withFrontierDoorShut(first.watch.unheld, fn)).message).toBeNull();
        expect(watched(BOOT, GHOST, EXIT.exit, (fn) => withFrontierDoorShut(first.watch.way, fn)).message).toMatch(/magicallockfire/);
    }, 60_000);

    it('a door the run has the item for calls for no second try, though a way round it exists', () => {
        // level 40, from the lower west to the exit to level 42: refused on the way to a wand lock, with the Wand held
        const { watch, message } = watched({ level: 40, x: 320, y: 592 }, [...GHOST, 'hasWand', 'hasFeather'], { x: 848, y: 0 });
        expect(message).toMatch(/weigh/);
        expect(watch).toEqual({ unheld: null, way: null });
    }, 60_000);

    it('no way round the door, or no door the run lacks the item for: no second try', () => {
        expect(frontierDoorWayRound({ unheld: 'a', way: 'b' })).toBe(true);
        expect(frontierDoorWayRound({ unheld: 'a', way: null })).toBe(false);
        expect(frontierDoorWayRound({ unheld: null, way: 'b' })).toBe(false);
    });

    it('OFF: no `laterAsk` field in a request at all', () => {
        expect(withFrontierDoorRetry(false, () => laterAskMark(true))).toEqual({});
        expect(withFrontierDoorRetry(true, () => [laterAskMark(true), laterAskMark(false)])).toEqual([{ laterAsk: true }, {}]);
    });

    it('OFF: the light arm names the Ghost Sword and presses nothing, whatever door leads', () => {
        const { err, flips } = solveExit({ on: false });
        expect(err?.message).toMatch(/GHOST SWORD \(whose swing passes "Spear"/);
        expect(flips).toEqual([]);
    }, 60_000);

    it('the survey\'s solve: `twoPassSolve` has the same second try', async () => {
        const solve = () => twoPassSolve({ makeRun: () => createRunForStaging(arrivalStaging(BOOT, { items: GHOST, cleared: [] }), SRC),
            goals: [EXIT], name: 'l101-exit', boot: BOOT, dashMode: 'none' });
        // the solve is async: the switch is held across its awaits
        const at = async (enabled) => {
            const was = FRONTIER_DOOR_RETRY.enabled;
            FRONTIER_DOOR_RETRY.enabled = enabled;
            try { return await solve(); } finally { FRONTIER_DOOR_RETRY.enabled = was; }
        };
        const { out, doorRoute } = await at(true);
        expect(doorRoute).toBe(true);
        expect(out.perTick.length).toBeGreaterThan(0);
        await expect(at(false)).rejects.toThrow(/magicallockfire/);
    }, 60_000);

    it('the whole way: the pole lit once by the ghost swing, the trap dead, the exit crossed, no hit', () => {
        const { run, err, flips, light } = wholeWay();
        expect(err).toBeNull();
        expect(run.level).toBe(102);
        expect(run.ledger('playerHits')).toHaveLength(0);
        expect(light).toEqual([expect.objectContaining({ target: TRAP, pole: POLE, wait: false })]);
        expect(light[0].pressTick).toBeGreaterThan(light[0].from);
        expect(flips).toEqual([true]);
    }, 60_000);

    it('the way to the stance keeps clear of the trap the light is for', () => {
        const { err, out, light } = wholeWay();
        expect(err).toBeNull();
        const run = createRunForStaging(arrivalStaging(BOOT, { items: GHOST, cleared: [] }), SRC);
        const trap = run.entities('darkTraps').find((b) => b.id === TRAP).rect;
        let met = 0;
        for (const [t, keys] of out.perTick.slice(0, light[0].pressTick).entries()) {
            for (const e of out.equips.filter((q) => q.t === t)) run.equipNow(e.slot);
            run.advance(keys);
            const b = playerBoxAt(run.state.x, run.state.y);
            if (b.x < trap.right && trap.x < b.right && b.y < trap.bottom && trap.y < b.bottom) met += 1;
        }
        expect(Math.hypot(run.state.x - light[0].stance.x, run.state.y - light[0].stance.y)).toBeLessThan(4);
        expect(met).toBe(0);
    }, 60_000);

    it('a dash on the way lit the pole (its swing is a ghost swing too): it is not pressed again', () => {
        const { run, err, flips, light } = solveExit({ dashMode: 'all' });
        expect(err).toBeNull();
        expect(run.level).toBe(102);
        expect(run.ledger('playerHits')).toHaveLength(0);
        expect(flips[0]).toBe(true);
        expect(light).toEqual([expect.objectContaining({ target: TRAP, pole: POLE, pressTick: null })]);
    }, 60_000);

    it('nearest first it refuses at the fire lock beside the exit', () => {
        const { err } = solveExit({ route: false });
        expect(err?.message).toMatch(/magicallockfire/);
    }, 60_000);

    it('the lit pole\'s kill is saved about 74 ticks into a visit: the next visit has no trap, the pole out or not', () => {
        const run = replayTape({ staging: arrivalStaging(BOOT, { items: GHOST, cleared: [0] }), levelSource: SRC, scratchPersistence: true,
            perTick: Array.from({ length: 120 }, () => new Set()) });
        const saved = run.scratchClears.find((c) => c.by === TRAP);
        expect(saved).toBeTruthy();
        // the next visit, the pole out (its flag not staged): the trap is not there
        const next = createRunForStaging(arrivalStaging(BOOT, { items: GHOST, cleared: [saved.tag] }), SRC);
        expect(next.entities('darkTraps').filter((b) => b.id === TRAP && !b.removed)).toEqual([]);
    }, 60_000);

    it('control: the pole already lit is not pressed again', () => {
        const { run, err, flips, light } = solveExit({ cleared: [0] });
        expect(err).toBeNull();
        expect(run.level).toBe(102);
        expect(flips).toEqual([]);
        expect(light.filter((r) => r.pressTick !== null)).toEqual([]);
    }, 60_000);

    it('control: without the Ghost Sword it still refuses at the ghost rock', () => {
        const { err } = solveExit({ items: GHOST.filter((i) => i !== 'hasGhostSword') });
        expect(err?.message).toMatch(/breakablerockghost.*NO ghost sword/s);
    }, 60_000);
});
