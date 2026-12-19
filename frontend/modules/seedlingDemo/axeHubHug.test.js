/**
 * seedlingDemo/axeHubHug.test — the `AXE_HUB_HUG` switch (ON by default since 2026-12-16) and its pure pieces on synthetic geometry. The witness
 * solve (request A1 40:2, L75) is the train row `hammerAxeHubHug.train.test.js`.
 */
import { describe, expect, it } from 'vitest';

import {
    AXE_HUB_HUG, AXE_HUB_HUG_DEFAULT, entryShifts, hubHugCorridor, passThroughSteer, withAxeHubHug,
} from './axeHubHug.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { SPINNING_AXE } from './solverView.js';

const always = () => true;
const AXE = { cx: 100, cy: 100 };

describe('AXE_HUB_HUG switch', () => {
    it('is ON by default (`SEEDLING_AXE_HUB_HUG=0` turns it off) and named once in the worker env channel', () => {
        expect(AXE_HUB_HUG_DEFAULT).toBe(true);
        expect(AXE_HUB_HUG.enabled).toBe(globalThis.process?.env?.SEEDLING_AXE_HUB_HUG !== '0');
        expect(SOLVER_ENV_NAMES.filter((n) => n === 'SEEDLING_AXE_HUB_HUG')).toHaveLength(1);
    });

    it('withAxeHubHug sets and restores, also on a throw', () => {
        const was = AXE_HUB_HUG.enabled;
        expect(withAxeHubHug(true, () => AXE_HUB_HUG.enabled)).toBe(true);
        expect(AXE_HUB_HUG.enabled).toBe(was);
        expect(() => withAxeHubHug(true, () => { throw new Error('x'); })).toThrow('x');
        expect(AXE_HUB_HUG.enabled).toBe(was);
    });
});

describe('hubHugCorridor', () => {
    // A U round the hub, every point inside reach (blade 32 + margin): only the two interior bends may move.
    const from = { x: 76, y: 76 };
    const u = [{ x: 76, y: 124 }, { x: 124, y: 124 }, { x: 124, y: 76 }];

    it('pulls interior bends toward the hub, never the last point', () => {
        expect(Math.hypot(76 - 100, 124 - 100)).toBeLessThanOrEqual(SPINNING_AXE.length + AXE_HUB_HUG.hubMargin);
        const got = hubHugCorridor(u, from, [AXE], always);
        expect(got).not.toBeNull();
        expect(got.moved).toBe(2);
        const d = (p) => Math.hypot(p.x - AXE.cx, p.y - AXE.cy);
        expect(d(got.wps[0])).toBeLessThan(d(u[0]));
        expect(d(got.wps[1])).toBeLessThan(d(u[1]));
        expect(got.wps[2]).toEqual(u[2]);
    });

    it('keeps the hub clearance', () => {
        const h = SPINNING_AXE.endRectSide / 2 + AXE_HUB_HUG.hubMargin;
        for (const p of hubHugCorridor(u, from, [AXE], always).wps.slice(0, 2)) {
            expect(Math.abs(p.x - AXE.cx) > h || Math.abs(p.y - AXE.cy) > h).toBe(true);
        }
    });

    it('moves nothing when every leg is refused, or no point is an interior bend', () => {
        expect(hubHugCorridor(u, from, [AXE], () => false)).toBeNull();
        expect(hubHugCorridor(u, { x: 0, y: 0 }, [{ cx: 400, cy: 400 }], always)).toBeNull();
    });
});

describe('entryShifts', () => {
    it('shifts the first in-reach waypoint across its approach leg, unshifted first', () => {
        const wps = [{ x: 40, y: 100 }, { x: 76, y: 100 }, { x: 124, y: 100 }];
        const got = entryShifts(wps, { x: 0, y: 100 }, [AXE], always);
        expect(got[0]).toEqual({ wps, entry: 0 });
        expect(got.map((c) => c.entry)).toEqual(AXE_HUB_HUG.entryShifts);
        for (const c of got) {
            expect(c.wps[1].x).toBe(76);
            expect(c.wps[1].y).toBe(100 + c.entry);
        }
    });

    it('drops a shift whose leg is refused', () => {
        const wps = [{ x: 40, y: 100 }, { x: 76, y: 100 }, { x: 124, y: 100 }];
        const got = entryShifts(wps, { x: 0, y: 100 }, [AXE], (a, b) => a.y === b.y);
        expect(got.map((c) => c.entry)).toEqual([0]);
    });
});

describe('passThroughSteer', () => {
    const steer = passThroughSteer(2, (st) => st.vx === 0 && st.vy === 0);
    it('an intermediate waypoint is reached within tolerance, moving or not', () => {
        expect(steer({ x: 10, y: 10, vx: 3, vy: 0 }, { x: 11, y: 11 }, 0, true)).toBe(true);
        expect(steer({ x: 10, y: 10, vx: 3, vy: 0 }, { x: 14, y: 10 }, 0, true)).toEqual({ x: 14, y: 10 });
    });
    it('the last waypoint keeps the caller\'s full stop', () => {
        expect(steer({ x: 10, y: 10, vx: 3, vy: 0 }, { x: 10, y: 10 }, 0, false)).toEqual({ x: 10, y: 10 });
        expect(steer({ x: 10, y: 10, vx: 0, vy: 0 }, { x: 10, y: 10 }, 0, false)).toBe(true);
    });
});
