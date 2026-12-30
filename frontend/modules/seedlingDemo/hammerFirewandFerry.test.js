/**
 * hammer-firewand (⚖ the maintainer 2026-12-27, "I choose B"): `LAVATRAP_FERRY` (ON since 2026-12-30), the pit crossed on a lava trap's tongue.
 *
 * The staging is made up: L108's arrival from level 107 (16,32) and its exit to level 109. The way crosses two pits, each with a
 * lava trap behind it; with the Dark Suit the tongue pulls the player over and lets go, without it the pull kills.
 *
 * MUTANTS, each red on the row named: see the row titles; the list with its results is in the slice's as-built.
 */
import { describe, expect, it } from 'vitest';

import { withContactFidelity } from './contactFidelity.js';
import { dangerAt } from './dangerMap.js';
import { arrivalStaging } from './fidelityArrival.js';
import {
    createFerryMarks, ferryBarredBy, ferryWatched, LAVATRAP_FERRY, LAVATRAP_FERRY_COUNTS, LAVATRAP_FERRY_DEFAULT, lavaTrapReachAt,
    lavaTrapFerryRode as rodeNow, withLavaTrapFerry, withLavaTrapFerryWatch,
} from './lavaTrapFerry.js';
import { withDeclineIdleReask } from './declineIdleReask.js';
import { createRuntimeSolver } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { createManualSession } from './watchManual.js';
import { playerBoxAt } from './playerPhysicsV2.js';
import { frontierExecutor, obstacleGateFor, solveSegment, SolverRefusal, withLavaTrapWand } from './solverBot.js';
import { createRunForStaging } from './tapeRunner.js';

const SRC = atlasLevelSource();
const BOOT = { level: 108, x: 16, y: 32 };
const SUIT = ['hasSword', 'hasSpear', 'hasGhostSword', 'hasDarkSuit'];
const NO_SUIT = SUIT.filter((i) => i !== 'hasDarkSuit');
const EXIT = { kind: 'reach-exit', exit: { x: 224, y: 224 } };
const fresh = (items = SUIT) => createRunForStaging(arrivalStaging(BOOT, { items, cleared: [] }), SRC);

function solve({ on = true, items = SUIT, fork = true, barred = false, fidelity = {}, forked = (r) => r } = {}) {
    return withLavaTrapFerry(on, () => withContactFidelity(fidelity, () => {
        const run = fresh(items);
        LAVATRAP_FERRY_COUNTS.rows = [];
        let err = null;
        const { rode } = withLavaTrapFerryWatch(barred, () => {
            try {
                return solveSegment({ run, goals: [EXIT], name: 'l108-exit', boot: BOOT, dashMode: 'none', ...(fork ? { forkRun: () => forked(fresh(items)) } : {}) });
            } catch (e) {
                if (!(e instanceof SolverRefusal)) throw e;
                err = e;
                return null;
            }
        });
        return { run, err, rode, rides: [...LAVATRAP_FERRY_COUNTS.rows], hits: run.ledger('playerHits').length, deaths: run.ledger('playerDeaths').length };
    }));
}

describe('level 108 from level 107\'s stairs to the exit to level 109', () => {
    it.skipIf(process.env.SEEDLING_LAVATRAP_FERRY)('`LAVATRAP_FERRY` ships ON, and OFF there is no verb', () => {
        expect(LAVATRAP_FERRY_DEFAULT).toBe(true);
        expect(LAVATRAP_FERRY.enabled).toBe(true);
        expect(typeof frontierExecutor('ferry')).toBe('function');
        expect(withLavaTrapFerry(false, () => frontierExecutor('ferry'))).toBeUndefined();
    });

    it('OFF: refused at a lava trap, no ride', () => {
        const { err, rides } = solve({ on: false });
        expect(err?.message).toMatch(/lavatrap/);
        expect(err?.message).not.toMatch(/LAVATRAP_FERRY/);
        expect(rides).toEqual([]);
    }, 60_000);

    it('ON, with the Dark Suit: ridden through with no hit and no death', () => {
        const { run, err, rides, rode, hits, deaths } = solve();
        expect(err?.message ?? null).toBeNull();
        expect(run.level).toBe(109);
        expect([hits, deaths]).toEqual([0, 0]);
        expect(rides.length).toBeGreaterThan(1);
        expect(new Set(rides.map((r) => r.trap)).size).toBe(rides.length);
        expect(rode).toBe(true);
    }, 60_000);

    it('no suit: no ride', () => {
        const { err, rides, deaths } = solve({ items: NO_SUIT });
        expect(err).toBeInstanceOf(SolverRefusal);
        expect(rides).toEqual([]);
        expect(deaths).toBe(0);
    }, 60_000);

    it('no suit, and the wand verb (which takes such a trap first) switched off: the ride is not even asked', () => withLavaTrapWand(false, () => {
        const { err, rides } = solve({ items: NO_SUIT });
        expect(err).toBeInstanceOf(SolverRefusal);
        expect(err.message).not.toMatch(/LAVATRAP_FERRY/);
        expect(rides).toEqual([]);
    }), 60_000);

    it('the tongue not in the model: refused by name, no ride', () => {
        const { err, rides } = solve({ fidelity: { lavaTrapTongue: false } });
        expect(err?.message).toMatch(/tongue is not in the model/);
        expect(rides).toEqual([]);
    }, 60_000);

    it('without a `forkRun`: no ride', () => {
        const { err, rides } = solve({ fork: false });
        expect(err?.message).toMatch(/chosen on a fork/);
        expect(rides).toEqual([]);
    }, 60_000);

    it('a beam that hits during the pull: that try is never played, with the suit too', () => {
        // a fork whose ledger holds one more hit from the moment a tongue has the player
        const forked = (r) => {
            const ledger = r.ledger.bind(r);
            let held = false;
            r.ledger = (k) => {
                held ||= r.entities('lavaTraps').some((t) => t.holds);
                return k === 'playerHits' && held ? [...ledger(k), { t: r.ticksCompleted, source: 'beamtower', id: 'staged' }] : ledger(k);
            };
            return r;
        };
        const { err, rides, hits } = solve({ forked });
        expect(err?.message).toMatch(/no hitless ride .*hit by beamtower/);
        expect([rides, hits]).toEqual([[], 0]);
    }, 60_000);

    it('the cap: a goal refused after a ride before gets none', () => {
        const { err, rides, rode } = solve({ barred: true });
        expect(err?.message).toMatch(/refused after it/);
        expect([rides, rode]).toEqual([[], false]);
    }, 60_000);

    it('off the ground: refused by name', () => withLavaTrapFerry(true, () => {
        const run = fresh();
        const [trap] = run.world.proximityHazards.filter((h) => h.tag === 'lavatrap');
        const o = { kind: 'proximity-hazard', tag: 'lavatrap', id: `lavatrap@${trap.x},${trap.y}` };
        const held = Object.create(run, { offGroundSince: { value: 7 } });
        expect(obstacleGateFor(held, o)?.why).toMatch(/off the ground/);
        expect(obstacleGateFor(run, o)?.why ?? '').not.toMatch(/off the ground/);
    }));
});

describe('the traps a ride may be near', () => {
    const traps = [{ id: 'a', disc: { x: 0, y: 0, r: 33 } }, { id: 'b', disc: { x: 40, y: 0, r: 33 } }];
    const at = { x: 20, y: 0 };
    it('the ridden one only', () => {
        expect(ferryBarredBy(traps, [], 'a', at, { x: -20, y: 0 })).toBeNull();
        expect(ferryBarredBy(traps, [{ id: 'b', waits: false }], 'a', { x: -20, y: 0 }, at)).toBe('b');
    });
    it('and one the ride began in the reach of, while it waits: both halves are needed', () => {
        expect(ferryBarredBy(traps, [{ id: 'b', waits: true }], 'a', at, at)).toBeNull();
        expect(ferryBarredBy(traps, [{ id: 'b', waits: false }], 'a', at, at)).toBe('b'); // it no longer waits
        expect(ferryBarredBy(traps, [{ id: 'b', waits: true }], 'a', { x: -20, y: 0 }, at)).toBe('b'); // entered on the way
    });
});

describe('a trap\'s reach over a player without the suit', () => {
    const reach = (run) => {
        const { disc, x, y } = run.world.proximityHazards.find((h) => h.tag === 'lavatrap');
        const kinds = (px, py) => dangerAt(run, run.ticksCompleted, playerBoxAt(px, py)).sources.filter((s) => s.kind === 'lavatrap').map((s) => s.id);
        const d = disc.r * 0.9;
        return { id: `lavatrap@${x},${y}`, inside: kinds(disc.x + d, disc.y), corner: lavaTrapReachAt(run, { x: disc.x + d, y: disc.y + d })
            .filter((i) => i === `lavatrap@${x},${y}`) };
    };
    it('is a danger inside the disc, and the corner of its square is not', () => withLavaTrapFerry(true, () => {
        const { id, inside, corner } = reach(fresh(NO_SUIT));
        expect(inside).toContain(id);
        expect(corner).toEqual([]);
    }));
    it('is none with the suit, and none with the switch OFF', () => {
        expect(withLavaTrapFerry(true, () => reach(fresh()).inside)).toEqual([]);
        expect(withLavaTrapFerry(false, () => reach(fresh(NO_SUIT)).inside)).toEqual([]);
    });
});

describe('the cap\'s mark', () => {
    const refusal = { ok: false, kind: 'refusal' };
    it('is on a refusal after a ride; not on a plan, a cut, or a refusal without one', () => withLavaTrapFerry(true, () => {
        const ride = (out) => () => { rodeNow(); return out; };
        expect(ferryWatched({}, () => false, ride(refusal)).ferryRode).toBe(true);
        expect(ferryWatched({}, () => true, ride(refusal)).ferryRode).toBeUndefined();
        expect(ferryWatched({}, () => false, ride({ ok: true })).ferryRode).toBeUndefined();
        expect(ferryWatched({}, () => false, () => refusal)).toEqual(refusal);
    }));
    it('is the goal\'s: another goal has its own ride, another room forgets it, a death in this room does not', () => {
        const marks = createFerryMarks();
        const [a, b] = [{ kind: 'x', n: 1 }, { kind: 'x', n: 2 }];
        marks.inRoom(108);
        marks.note(a, { ...refusal, ferryRode: true });
        marks.note(b, refusal);
        expect([marks.fields({ ...a }), marks.fields(b)]).toEqual([{ ferryTried: true }, {}]);
        marks.inRoom(108); // the same room again: after a death too
        expect(marks.fields(a)).toEqual({ ferryTried: true });
        marks.inRoom(107);
        marks.inRoom(108);
        expect(marks.fields(a)).toEqual({});
    });
});

describe('the JS page keeps the mark', () => {
    const REFUSED = { ok: false, kind: 'refusal', message: 'no way on', ferryRode: true, passes: [{ pass: 'dashless', ok: false }] };
    /** The page's solver in L108 with a service that refuses every ask after a ride; `marks()`: `ferryTried` per ask. */
    const page = ({ items = SUIT, continuation = false } = {}) => {
        const open = () => createManualSession({ levelSource: SRC, staging: arrivalStaging(BOOT, { items, cleared: [] }), name: 'js-runtime', scratchPersistence: true });
        const asked = [];
        const row = (run) => ({ level: run.level, x: run.state.x, y: run.state.y, deaths: run.playerDeaths.length });
        let session = open();
        let rebuilt = 0;
        const plan = () => {
            const shadow = open();
            const expected = [row(shadow.run)];
            shadow.step(new Set());
            expected.push(row(shadow.run));
            return { ok: true, plan: { solution: [new Set()], expected, equipsAt: new Map(), verbs: ['walk'], replayMs: 0, solveMs: 0, prefixLength: 0 } };
        };
        const service = { kind: 'settled', warm() {}, dispose() {}, start(request) {
            const first = continuation && asked.length === 0;
            asked.push(request.ferryTried === true);
            const result = first ? plan() : REFUSED;
            return { settled: true, started: true, result, answered: 1, passes: result.passes ?? [], cancel() {} };
        } };
        const solver = createRuntimeSolver({ getSession: () => session, getLevelSource: () => SRC, solveService: service, placementOf: (g) => g.at,
            onEvent() {}, reArrive: () => { session = open(); rebuilt += 1; return true; } });
        solver.enabled = true;
        const goalAt = (name, x) => ({ kind: 'location', level: 108, name, at: { x, y: 32 } });
        const tick = (goal) => {
            const out = solver.keysFor(session.run, goal, {});
            if (out?.held) session.step(out.held);
            return out;
        };
        return { solver, tick, goalAt, step: (k) => session.step(k), get run() { return session.run; }, reEnter() { session = open(); }, marks: () => asked, rebuilt: () => rebuilt };
    };

    it('after a forced re-arrival a ride may be tried again, once a goal', () => withDeclineIdleReask(false, () => {
        const p = page({ continuation: true });
        p.tick(p.goalAt('earlier', 48));
        p.solver.clear();
        const goal = p.goalAt('the goal', 64);
        for (let i = 0; i < 12; i += 1) p.tick(goal);
        expect(p.rebuilt()).toBe(1);
        const [, refused, fresh, ...later] = p.marks();
        expect([refused, fresh]).toEqual([false, false]); // the refused continuation, then the solve from the rebuilt room
        expect(later.length).toBeGreaterThan(0);
        expect(later.every(Boolean)).toBe(true); // that one was refused after a ride too
    }));

    it('after a way through another room it may be tried again', () => withDeclineIdleReask(false, () => {
        const p = page();
        const goal = p.goalAt('the goal', 64);
        p.tick(goal);
        p.solver.clear();
        p.tick(goal);
        expect(p.marks()).toEqual([false, true]); // the same visit
        p.solver.clear();
        const next = createRunForStaging(arrivalStaging({ level: 107, x: 16, y: 48 }, { items: SUIT, cleared: [] }), SRC);
        p.solver.keysFor(next, { kind: 'exit', level: 108, name: 'elsewhere', tiles: [[0, 0]] }, {}); // the page asks in the room between
        p.solver.clear();
        p.reEnter();
        p.tick(goal);
        expect(p.marks().at(-1)).toBe(false);
    }));

    it('after a death in the room it may not', () => withDeclineIdleReask(false, () => {
        const p = page({ items: NO_SUIT });
        const goal = p.goalAt('the goal', 64);
        for (let i = 0; i < 3 && p.marks().length === 0; i += 1) p.tick(goal);
        while (p.solver.stats.solving) p.tick(goal);
        for (let t = 0; t < 600 && p.run.playerDeaths.length === 0; t += 1) p.step(new Set([p.run.state.x < 135 ? 'right' : 'down']));
        for (let t = 0; t < 30; t += 1) p.step(new Set());
        expect(p.run.playerDeaths.length).toBe(1);
        expect(p.run.level).toBe(108);
        p.solver.clear();
        const before = p.marks().length;
        for (let i = 0; i < 3 && p.marks().length === before; i += 1) p.tick(goal);
        expect(p.marks()[before]).toBe(true);
    }));
});
