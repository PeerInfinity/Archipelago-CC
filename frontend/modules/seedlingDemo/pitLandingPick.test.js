/**
 * seedlingDemo/pitLandingPick.test — ⛓⛓⛓ SEEDLING HAMMER-PHASE L16 PIT: the fast rows of `PIT_LANDING_PICK` (OFF).
 * The switch's defaults and the three pure helpers, on a synthetic world. The solves are `pitLandingPick.slow.test.js`.
 * Report: `CC/docs/cloud-reports/seedling-hammer-l16-pit.md`.
 */
import { describe, expect, it } from 'vitest';

import {
    PIT_LANDING_PICK, PIT_LANDING_PICK_DEFAULT, landingHits, pickPitLanding, pitLandingSiblings, withPitLandingPick,
} from './pitLandingPick.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const ENV = globalThis.process?.env ?? {};
const pitAt = (tx, ty) => ({ tx, ty, rect: { x: tx * 16, y: ty * 16, w: 16, h: 16 } });

describe('hammer-phase L16 PIT — PIT_LANDING_PICK, the fast rows', () => {
    it('ships OFF, the env alone turns it on, and the worker channel knows its name', () => {
        expect(PIT_LANDING_PICK_DEFAULT).toBe(false);
        expect(PIT_LANDING_PICK.enabled).toBe(ENV.SEEDLING_PIT_LANDING_PICK === '1');
        withPitLandingPick(true, () => expect(PIT_LANDING_PICK.enabled).toBe(true));
        withPitLandingPick(false, () => expect(PIT_LANDING_PICK.enabled).toBe(false));
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_PIT_LANDING_PICK');
    });

    it('withPitLandingPick restores the previous value after a throw', () => {
        const was = PIT_LANDING_PICK.enabled;
        expect(() => withPitLandingPick(!was, () => { throw new Error('x'); })).toThrow('x');
        expect(PIT_LANDING_PICK.enabled).toBe(was);
    });

    it('pitLandingSiblings: the other pits that fall to the goal pit\'s level, nearest first, a lethal pit skipped', () => {
        const world = { pitTiles: [pitAt(2, 2), pitAt(3, 2), pitAt(2, 3), pitAt(4, 2), pitAt(9, 9), pitAt(3, 3)] };
        // (9,9) falls elsewhere; (4,2) is lethal (its fall throws)
        const fallTo = ({ x, y }) => {
            if (x === 9 * 16 + 8 && y === 9 * 16 + 8) return 7;
            if (x === 4 * 16 + 8) throw new Error('lethal');
            return 5;
        };
        expect(pitLandingSiblings(world, { tx: 2, ty: 2 }, fallTo).map((p) => [p.tx, p.ty])).toEqual([[3, 2], [2, 3], [3, 3]]);
        expect(pitLandingSiblings(world, { tx: 2, ty: 2 }, fallTo, 2).map((p) => [p.tx, p.ty])).toEqual([[3, 2], [2, 3]]);
        expect(pitLandingSiblings(world, { tx: 2, ty: 2 }, fallTo)[0]).toEqual({ tx: 3, ty: 2, cx: 56, cy: 40 });
        // the goal's own pit absent, or lethal: no sibling is a crossing to compare against
        expect(pitLandingSiblings(world, { tx: 0, ty: 0 }, fallTo)).toEqual([]);
        expect(pitLandingSiblings(world, { tx: 4, ty: 2 }, fallTo)).toEqual([]);
    });

    it('landingHits: only the hits from the index on, in the destination level', () => {
        const hits = [{ t: 3, level: 16, source: 'chaser', id: 'a' }, { t: 9, level: 16, source: 'chaser', id: 'b' },
            { t: 12, level: 17, source: 'chaser', id: 'c', extra: 1 }];
        expect(landingHits(hits, 1, 17)).toEqual([{ t: 12, level: 17, source: 'chaser', id: 'c' }]);
        expect(landingHits(hits, 1, 16)).toEqual([{ t: 9, level: 16, source: 'chaser', id: 'b' }]);
        expect(landingHits(null, 0, 17)).toEqual([]);
    });

    it('pickPitLanding: acceptable only; a clear look-ahead first; then the fewest ticks; then the first', () => {
        const r = (tile, ok, ticks, settleHits) => ({ tile, ok, ticks, settleHits });
        expect(pickPitLanding([r('a', false, 10, 0)])).toBeNull();
        expect(pickPitLanding([r('a', true, 120, 0), r('b', true, 109, 1), r('c', true, 110, 0)]).tile).toBe('c');
        expect(pickPitLanding([r('a', true, 120, 2), r('b', true, 109, 1)]).tile).toBe('b');
        expect(pickPitLanding([r('a', true, 110, 0), r('b', true, 110, 0)]).tile).toBe('a');
    });
});
