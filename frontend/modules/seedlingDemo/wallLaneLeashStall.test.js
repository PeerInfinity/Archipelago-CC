/**
 * seedlingDemo/wallLaneLeashStall.test — ⛓ SEEDLING HAMMER L102 FLYER: the PHASE arm's wall-lane wait at a leash-safe
 * stance (`WALL_LANE_LEASH_STALL`, OFF), its switch and its pure pieces (`leashSafe`, `doorstepOf`, `gatedSteer`).
 * The leg witness is `hammerWallLaneLeashStall.test.js`.
 */
import { describe, expect, it } from 'vitest';

import { WALL_LANE_LEASH_STALL, WALL_LANE_LEASH_STALL_COUNTS, WALL_LANE_LEASH_STALL_DEFAULT,
    WALL_LANE_LEASH_STALL_RUNG, doorstepOf, gatedSteer, leashSafe, noteWallLaneLeashStall,
    resetWallLaneLeashStallCounts, withWallLaneLeashStall } from './wallLaneLeashStall.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

describe('WALL_LANE_LEASH_STALL — the switch', () => {
    it('is OFF by default and named once in SOLVER_ENV_NAMES (beside BEAM_WALL_LANE, whose arm it follows)', () => {
        expect(WALL_LANE_LEASH_STALL_DEFAULT).toBe(false);
        expect(WALL_LANE_LEASH_STALL.enabled).toBe(process.env.SEEDLING_WALL_LANE_LEASH_STALL === '1');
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
        expect(WALL_LANE_LEASH_STALL_COUNTS).toEqual({ asked: 0, unsafe: 0, previews: 0, kept: 0, driven: 0, rows: [] });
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
