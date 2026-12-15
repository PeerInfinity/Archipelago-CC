/**
 * seedlingDemo/beamWallLane.test — ⛓ SEEDLING HAMMER L104 LANE WALK: the PHASE arm's wall lane (`BEAM_WALL_LANE`,
 * OFF), its switch and its pure pieces (`floorIntervalAt`, `wallSideOf`). The leg witness is
 * `hammerBeamWallLane.test.js`.
 */
import { describe, expect, it } from 'vitest';

import { BEAM_WALL_LANE, BEAM_WALL_LANE_COUNTS, BEAM_WALL_LANE_DEFAULT, BEAM_WALL_LANE_RUNG, beamWallLaneSteer,
    floorIntervalAt, noteBeamWallLane, resetBeamWallLaneCounts, wallSideOf, withBeamWallLane } from './beamWallLane.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

describe('BEAM_WALL_LANE — the switch', () => {
    it('is OFF by default and named once in SOLVER_ENV_NAMES (beside, not instead of, BEAMLANE\'s own switch)', () => {
        expect(BEAM_WALL_LANE_DEFAULT).toBe(false);
        expect(BEAM_WALL_LANE.enabled).toBe(process.env.SEEDLING_BEAM_WALL_LANE === '1');
        expect(SOLVER_ENV_NAMES.filter((n) => n === 'SEEDLING_BEAM_WALL_LANE')).toHaveLength(1);
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_BEAM_LANE_WALK');
    });

    it('withBeamWallLane sets and restores, also on a throw', () => {
        const was = BEAM_WALL_LANE.enabled;
        expect(withBeamWallLane(true, () => BEAM_WALL_LANE.enabled)).toBe(true);
        expect(BEAM_WALL_LANE.enabled).toBe(was);
        expect(() => withBeamWallLane(true, () => { throw new Error('x'); })).toThrow('x');
        expect(BEAM_WALL_LANE.enabled).toBe(was);
    });

    // the instrument's row cap is the module's own (`noteBeamWallLane` keeps the last ROW_CAP); 40 notes overflow it
    const ROW_CAP = 32;
    it(`the counts reset and keep the last ${ROW_CAP} rows`, () => {
        resetBeamWallLaneCounts();
        const notes = 40;
        for (let i = 0; i < notes; i += 1) noteBeamWallLane({ i });
        expect(BEAM_WALL_LANE_COUNTS.rows.length).toBe(ROW_CAP);
        expect(BEAM_WALL_LANE_COUNTS.rows[0]).toEqual({ i: notes - ROW_CAP });
        resetBeamWallLaneCounts();
        expect(BEAM_WALL_LANE_COUNTS).toEqual({ asked: 0, kept: 0, driven: 0, rows: [] });
    });

    it('the rung reuses BEAMLANE\'s crossing price and bounds its look-ahead by the floor read', () => {
        expect(BEAM_WALL_LANE_RUNG).toMatchObject({ speed: 0.6, slack: 2 });
        expect(BEAM_WALL_LANE_RUNG.lookAhead)
            .toBe(Math.ceil((2 * BEAM_WALL_LANE_RUNG.reach) / BEAM_WALL_LANE_RUNG.speed) + BEAM_WALL_LANE_RUNG.slack);
    });
});

describe('floorIntervalAt — the walkable centre-y interval of a column', () => {
    // a row of walkable centre-y 241..252 in every column, open upward in column 104 (a doorway to 200)
    const floorFree = (x, y) => (y >= 241 && y <= 252) || (x === 104 && y >= 200 && y <= 252);

    it('reads the row\'s interval around y, every quarter px', () => {
        expect(floorIntervalAt(floorFree, 150, 246)).toEqual({ lo: 241, hi: 252 });
        expect(floorIntervalAt(floorFree, 150.4, 246.1)).toEqual({ lo: 241, hi: 252 });
    });

    it('stops at `reach` px (the doorway column is read only so far up)', () => {
        expect(floorIntervalAt(floorFree, 104, 246)).toEqual({ lo: 246 - BEAM_WALL_LANE_RUNG.reach, hi: 252 });
    });

    it('is null where y itself is not walkable', () => {
        expect(floorIntervalAt(floorFree, 150, 230)).toBeNull();
    });
});

describe('wallSideOf — the floor edge a firing\'s zone never reaches', () => {
    const floor = { lo: 241, hi: 252 };

    it('the low edge when the zone sits high, the high edge when it sits low', () => {
        expect(wallSideOf(floor, { lo: 238, hi: 249 }, 246)).toBe(252);
        expect(wallSideOf(floor, { lo: 244, hi: 255 }, 246)).toBe(241);
    });

    it('both edges free: the player\'s side of the zone\'s middle', () => {
        expect(wallSideOf(floor, { lo: 244, hi: 249 }, 248)).toBe(252);
        expect(wallSideOf(floor, { lo: 244, hi: 249 }, 245)).toBe(241);
    });

    it('null when the zone covers the whole floor (no lane)', () => {
        expect(wallSideOf(floor, { lo: 240, hi: 253 }, 246)).toBeNull();
        expect(wallSideOf(floor, { lo: 241, hi: 252 }, 246)).toBeNull();
    });
});

describe('beamWallLaneSteer — no clock, no lane', () => {
    it('is null when a tower\'s live y is unknown (no visit clock)', () => {
        const run = { ticksCompleted: 10, gameTime: 5 };
        const tower = { tag: 'beamtower', x: 0, y: 0, attrs: { direction: '2', rate: '4' } };
        expect(beamWallLaneSteer(run, [tower], { v: null }, 1, [], () => true)).toBeNull();
    });
});
