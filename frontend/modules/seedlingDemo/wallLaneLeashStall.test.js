/**
 * seedlingDemo/wallLaneLeashStall.test — ⛓ SEEDLING HAMMER L102 FLYER: the PHASE arm's wall-lane wait at a leash-safe
 * stance (`WALL_LANE_LEASH_STALL`, ON by default), its switch and its pure pieces (`leashSafe`, `doorstepOf`, `gatedSteer`);
 * ⛓ L102 CLOCK — the selection's pieces (`withWallLaneLeashSelect`, `leashCutKey`, `leashCutPassed`,
 * `leashSeriesAsks`, `leashCutBudget`). The leg witness is `hammerWallLaneLeashStall.train.test.js` (train tier).
 */
import { describe, expect, it } from 'vitest';

import { WALL_LANE_LEASH_STALL, WALL_LANE_LEASH_STALL_COUNTS, WALL_LANE_LEASH_STALL_DEFAULT,
    WALL_LANE_LEASH_STALL_RUNG, WALL_LANE_LEASH_STALL_SELECT, doorstepOf, gatedSteer, leashCutBudget, leashCutKey,
    leashCutPassed, leashSafe, leashSeriesAsks, noteWallLaneLeashStall, resetWallLaneLeashStallCounts,
    withWallLaneLeashSelect, withWallLaneLeashStall } from './wallLaneLeashStall.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

describe('WALL_LANE_LEASH_STALL — the switch', () => {
    it('is ON by default and named once in SOLVER_ENV_NAMES (beside BEAM_WALL_LANE, whose arm it follows)', () => {
        expect(WALL_LANE_LEASH_STALL_DEFAULT).toBe(true);
        expect(WALL_LANE_LEASH_STALL.enabled).toBe(process.env.SEEDLING_WALL_LANE_LEASH_STALL !== '0');
        expect(SOLVER_ENV_NAMES.filter((n) => n === 'SEEDLING_WALL_LANE_LEASH_STALL')).toHaveLength(1);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_BEAM_WALL_LANE');
    });

    it('withWallLaneLeashStall sets and restores, also on a throw', () => {
        const was = WALL_LANE_LEASH_STALL.enabled;
        expect(withWallLaneLeashStall(true, () => WALL_LANE_LEASH_STALL.enabled)).toBe(true);
        expect(WALL_LANE_LEASH_STALL.enabled).toBe(was);
        expect(() => withWallLaneLeashStall(true, () => { throw new Error('x'); })).toThrow('x');
        expect(WALL_LANE_LEASH_STALL.enabled).toBe(was);
    });

    const ROW_CAP = 32;
    it(`the counts reset and keep the last ${ROW_CAP} rows`, () => {
        resetWallLaneLeashStallCounts();
        const notes = 40;
        for (let i = 0; i < notes; i += 1) noteWallLaneLeashStall({ i });
        expect(WALL_LANE_LEASH_STALL_COUNTS.rows.length).toBe(ROW_CAP);
        expect(WALL_LANE_LEASH_STALL_COUNTS.rows[0]).toEqual({ i: notes - ROW_CAP });
        resetWallLaneLeashStallCounts();
        expect(WALL_LANE_LEASH_STALL_COUNTS).toEqual({ asked: 0, unsafe: 0, previews: 0, kept: 0, driven: 0, reachable: 0,
            passed: 0, solves: 0, cutTried: 0, cutSolved: 0, work: 0, rows: [] });
    });

    it('the stall grid spans more than one PHASE period (the band\'s side follows Game.time)', () => {
        expect(WALL_LANE_LEASH_STALL_RUNG.periods).toBeGreaterThan(1);
        expect(WALL_LANE_LEASH_STALL_RUNG.step).toBe(1);
    });
});

describe('leashSafe — is the stance outside every live chaser\'s leash', () => {
    const leashOf = (tag) => ({ flyer: 80 }[tag] ?? null);

    it('is safe past the leash, centre to centre', () => {
        expect(leashSafe([{ id: 'a', tag: 'flyer', x: 0, y: 0 }], { x: 81, y: 0 }, leashOf)).toEqual({ safe: true, by: null });
    });

    it('names the first body whose leash holds the stance', () => {
        expect(leashSafe([{ id: 'a', tag: 'flyer', x: 0, y: 0 }], { x: 60, y: 0 }, leashOf)).toEqual({ safe: false, by: 'a' });
    });

    it('ignores a dying or destroyed body, and a tag with no leash', () => {
        const at = { x: 1, y: 0 };
        expect(leashSafe([{ id: 'a', tag: 'flyer', x: 0, y: 0, dying: true }], at, leashOf).safe).toBe(true);
        expect(leashSafe([{ id: 'b', tag: 'flyer', x: 0, y: 0, destroy: true }], at, leashOf).safe).toBe(true);
        expect(leashSafe([{ id: 'c', tag: 'rock', x: 0, y: 0 }], at, leashOf).safe).toBe(true);
        expect(leashSafe(null, at, leashOf).safe).toBe(true);
    });
});

describe('doorstepOf — the last sample before the hit\'s reach', () => {
    const samples = [0, 1, 2, 3, 4].map((y) => ({ x: 0, y }));
    const inReach = (sm) => sm.y >= 3;

    it('is the sample before the first one in reach', () => {
        expect(doorstepOf(samples, inReach)).toBe(2);
    });

    it('is null when nothing is in reach, or the walk starts in it', () => {
        expect(doorstepOf(samples, () => false)).toBe(null);
        expect(doorstepOf(samples, () => true)).toBe(null);
    });
});

describe('gatedSteer — plain up to the doorstep, steered after', () => {
    const a = { x: 0, y: 0 };
    const door = { x: 10, y: 0 };
    const b = { x: 20, y: 0 };
    const steer = () => ({ x: 99, y: 99 });
    const g = gatedSteer(steer, [a, door], 1);

    it('walks a gated waypoint plainly (its own aim, true once reached)', () => {
        expect(g({ x: 5, y: 0 }, door, 1, true)).toBe(door);
        expect(g({ x: 10, y: 0, vx: 0, vy: 0 }, door, 1, true)).toBe(true);
    });

    it('asks the steer past the doorstep', () => {
        expect(g({ x: 12, y: 0 }, b, 2, false)).toEqual({ x: 99, y: 99 });
    });
});

describe('L102 CLOCK — the selection state (`WALL_LANE_LEASH_STALL_SELECT`)', () => {
    it('is armed, skips nothing and is not nested by default', () => {
        expect(WALL_LANE_LEASH_STALL_SELECT).toEqual({ armed: true, skip: 0, nested: false });
    });

    it('withWallLaneLeashSelect sets {armed, skip, nested} and restores, also on a throw', () => {
        const seen = withWallLaneLeashSelect({ armed: false, skip: 2 }, () => ({ ...WALL_LANE_LEASH_STALL_SELECT }));
        expect(seen).toEqual({ armed: false, skip: 2, nested: true });
        expect(WALL_LANE_LEASH_STALL_SELECT).toEqual({ armed: true, skip: 0, nested: false });
        expect(() => withWallLaneLeashSelect({ skip: 1 }, () => { throw new Error('y'); })).toThrow('y');
        expect(WALL_LANE_LEASH_STALL_SELECT).toEqual({ armed: true, skip: 0, nested: false });
    });

    it('the series tries more than one cut, and merges cuts a few ticks apart', () => {
        expect(WALL_LANE_LEASH_STALL_RUNG.cuts).toBeGreaterThan(1);
        expect(WALL_LANE_LEASH_STALL_RUNG.near).toBeGreaterThan(0);
    });
});

describe('leashCutKey / leashCutPassed — a cut is a kind and the tick the walk is driven to', () => {
    const walk = { samples: [10, 11, 12, 13].map((tick) => ({ tick })) };

    it('the key is the kind and the tick of the last sample driven', () => {
        expect(leashCutKey('past', walk, 3)).toEqual({ kind: 'past', tick: 12 });
        expect(leashCutKey('clean', walk, 4)).toEqual({ kind: 'clean', tick: 13 });
    });

    it('skip 0 passes nothing over', () => {
        const seen = [];
        expect(leashCutPassed(seen, { kind: 'past', tick: 300 }, 0, 4)).toBe(false);
    });

    it('the first `skip` DISTINCT cuts are passed over, and the next is kept', () => {
        const seen = [];
        expect(leashCutPassed(seen, { kind: 'past', tick: 316 }, 1, 4)).toBe(true);
        // one tick on is the same cut: passed over again, not counted
        expect(leashCutPassed(seen, { kind: 'past', tick: 317 }, 1, 4)).toBe(true);
        expect(leashCutPassed(seen, { kind: 'past', tick: 299 }, 1, 4)).toBe(false);
        expect(seen).toHaveLength(2);
    });

    it('a cut of another kind at the same tick is another cut', () => {
        const seen = [];
        expect(leashCutPassed(seen, { kind: 'past', tick: 300 }, 1, 4)).toBe(true);
        expect(leashCutPassed(seen, { kind: 'clean', tick: 300 }, 1, 4)).toBe(false);
    });

    it('a cut met again keeps the answer it had (a kept cut stays kept)', () => {
        const seen = [];
        expect(leashCutPassed(seen, { kind: 'past', tick: 100 }, 1, 0)).toBe(true);
        expect(leashCutPassed(seen, { kind: 'past', tick: 200 }, 1, 0)).toBe(false);
        expect(leashCutPassed(seen, { kind: 'past', tick: 200 }, 1, 0)).toBe(false);
        expect(leashCutPassed(seen, { kind: 'past', tick: 100 }, 1, 0)).toBe(true);
    });
});

describe('leashSeriesAsks — only a refusal whose ladder reached the arm asks the cut series', () => {
    it('a refusal that reached the arm asks; a plan, a divergence, a skipped pass or nothing does not', () => {
        expect(leashSeriesAsks({ ok: false, kind: 'refusal' }, 1)).toBe(true);
        expect(leashSeriesAsks({ ok: true, plan: {} }, 1)).toBe(false);
        expect(leashSeriesAsks({ ok: false, kind: 'divergence' }, 1)).toBe(false);
        expect(leashSeriesAsks({ ok: false, kind: 'skipped' }, 1)).toBe(false);
        expect(leashSeriesAsks(null, 1)).toBe(false);
    });

    it('a refusal whose ladder never reached the arm at a leash-safe stance does not (the armed solve is the same)', () => {
        expect(leashSeriesAsks({ ok: false, kind: 'refusal' }, 0)).toBe(false);
    });
});

describe('leashCutBudget — one more budget the request\'s size, shared by the tries still to run', () => {
    it('no budget (in place) is no budget', () => {
        expect(leashCutBudget(null, 0, 0, 4)).toBe(null);
        expect(leashCutBudget(0, 0, 0, 4)).toBe(null);
    });

    it('splits evenly, and a try that spends less leaves the rest to the next', () => {
        expect(leashCutBudget(640, 0, 0, 4)).toBe(160);
        expect(leashCutBudget(640, 60, 1, 4)).toBe(193);
        expect(leashCutBudget(640, 160, 1, 4)).toBe(160);
        expect(leashCutBudget(640, 480, 3, 4)).toBe(160);
    });

    it('is 0 once the series has spent the budget', () => {
        expect(leashCutBudget(640, 640, 2, 4)).toBe(0);
        expect(leashCutBudget(640, 700, 3, 4)).toBe(0);
    });
});
