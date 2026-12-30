/**
 * hammer-firewand (⚖ the maintainer 2026-12-27, "I choose B"): `LAVATRAP_FERRY` (OFF), the pit crossed on a lava trap's tongue.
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
import { atlasLevelSource } from './levelSource.js';
import { playerBoxAt } from './playerPhysicsV2.js';
import { frontierExecutor, obstacleGateFor, solveSegment, SolverRefusal } from './solverBot.js';
import { createRunForStaging } from './tapeRunner.js';

const SRC = atlasLevelSource();
const BOOT = { level: 108, x: 16, y: 32 };
const SUIT = ['hasSword', 'hasSpear', 'hasGhostSword', 'hasDarkSuit'];
const NO_SUIT = SUIT.filter((i) => i !== 'hasDarkSuit');
const EXIT = { kind: 'reach-exit', exit: { x: 224, y: 224 } };
const fresh = (items = SUIT) => createRunForStaging(arrivalStaging(BOOT, { items, cleared: [] }), SRC);

function solve({ on = true, items = SUIT, fork = true, barred = false, fidelity = {} } = {}) {
    return withLavaTrapFerry(on, () => withContactFidelity(fidelity, () => {
        const run = fresh(items);
        LAVATRAP_FERRY_COUNTS.rows = [];
        let err = null;
        const { rode } = withLavaTrapFerryWatch(barred, () => {
            try {
                return solveSegment({ run, goals: [EXIT], name: 'l108-exit', boot: BOOT, dashMode: 'none', ...(fork ? { forkRun: () => fresh(items) } : {}) });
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
    it.skipIf(process.env.SEEDLING_LAVATRAP_FERRY)('`LAVATRAP_FERRY` ships OFF, and OFF there is no verb', () => {
        expect(LAVATRAP_FERRY_DEFAULT).toBe(false);
        expect(LAVATRAP_FERRY.enabled).toBe(false);
        expect(frontierExecutor('ferry')).toBeUndefined();
        expect(withLavaTrapFerry(true, () => typeof frontierExecutor('ferry'))).toBe('function');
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
