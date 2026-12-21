/**
 * seedlingDemo/axeDoorstepKeep.test — ⛓ SEEDLING HAMMER L102 AXE RESIDUE: `AXE_DOORSTEP_KEEP`'s pure parts (ON by default).
 * Report `seedling-hammer-l102-axe2.md`. The leg witness is `hammerAxeDoorstepKeep.train.test.js` (train tier).
 * The geometry here is made up (one axe, a hub and the model's blade length); no level is read.
 */
import { afterEach, describe, expect, it } from 'vitest';

import {
    AXE_DOORSTEP_KEEP, AXE_DOORSTEP_KEEP_COUNTS, AXE_DOORSTEP_KEEP_DEFAULT, axeDoorstepCut, corridorPrefixOutOfReach,
    resetAxeDoorstepKeepCounts, withAxeDoorstepKeep, withCorridorPrefix,
} from './axeDoorstepKeep.js';
import { SPINNING_AXE } from './solverView.js';

const AXE = { cx: 100, cy: 100 };
const REACH = SPINNING_AXE.length + AXE_DOORSTEP_KEEP.reachMargin;
const P = (x, y) => ({ x, y });

afterEach(() => resetAxeDoorstepKeepCounts());

describe('AXE_DOORSTEP_KEEP — the switch', () => {
    it('is ON by default and the wrapper restores it (also on a throw)', () => {
        expect(AXE_DOORSTEP_KEEP_DEFAULT).toBe(true);
        const was = AXE_DOORSTEP_KEEP.enabled;
        expect(withAxeDoorstepKeep(true, () => AXE_DOORSTEP_KEEP.enabled)).toBe(true);
        expect(AXE_DOORSTEP_KEEP.enabled).toBe(was);
        expect(() => withAxeDoorstepKeep(true, () => { throw new Error('x'); })).toThrow('x');
        expect(AXE_DOORSTEP_KEEP.enabled).toBe(was);
    });
});

describe('corridorPrefixOutOfReach — (1) the corridor\'s own waypoints before the reach', () => {
    it('keeps the leading legs that stay outside the reach and stops at the first leg that enters it', () => {
        const from = P(300, 200);
        const corridor = [P(300, 220), P(100, 220), P(100, 100 + REACH - 10), P(200, 40)];
        expect(corridorPrefixOutOfReach(from, corridor, [AXE])).toEqual([P(300, 220), P(100, 220)]);
    });

    it('a leg that only CROSSES the reach (both ends outside) is not kept', () => {
        const corridor = [P(100 - REACH - 5, 100), P(100 + REACH + 5, 100), P(300, 300)];
        expect(corridorPrefixOutOfReach(P(100 - REACH - 5, 300), corridor, [AXE])).toEqual([P(100 - REACH - 5, 100)]);
    });

    it('never keeps the aim; a stance already inside the reach keeps nothing', () => {
        const far = [P(400, 400), P(500, 400)];
        expect(corridorPrefixOutOfReach(P(400, 300), far, [AXE])).toEqual([P(400, 400)]);
        expect(corridorPrefixOutOfReach(P(100, 100 + REACH - 1), far, [AXE])).toEqual([]);
    });
});

describe('withCorridorPrefix — (1) the far-side ask from the kept prefix', () => {
    const corridor = [P(300, 220), P(100, 220), P(100, 120), P(200, 40)];

    it('asks from the prefix\'s last waypoint with the rest, and puts the prefix in front of every candidate', () => {
        const calls = [];
        const ask = (from, rest) => { calls.push({ from, rest }); return [{ wps: [P(120, 150), P(200, 40)], via: P(120, 150) }]; };
        const out = withCorridorPrefix(P(300, 200), corridor, [AXE], ask);
        expect(calls).toEqual([{ from: P(100, 220), rest: [P(100, 120), P(200, 40)] }]);
        expect(out).toEqual([{ wps: [P(300, 220), P(100, 220), P(120, 150), P(200, 40)], via: P(120, 150) }]);
        expect(AXE_DOORSTEP_KEEP_COUNTS.kept).toBe(1);
        expect(AXE_DOORSTEP_KEEP_COUNTS.keptWps).toBe(2);
    });

    it('no prefix: the ask as it stands (the stance, the whole corridor), nothing counted', () => {
        const calls = [];
        const ask = (from, rest) => { calls.push({ from, rest }); return []; };
        const stance = P(100, 100 + REACH - 2);
        expect(withCorridorPrefix(stance, corridor, [AXE], ask)).toEqual([]);
        expect(calls).toEqual([{ from: stance, rest: corridor }]);
        expect(AXE_DOORSTEP_KEEP_COUNTS.kept).toBe(0);
    });
});

describe('axeDoorstepCut — (2) a progress cut at an axe stops short of its doorstep', () => {
    // a walk straight up toward the hub, 1 px a tick, from y = 200
    const samples = Array.from({ length: 80 }, (_, i) => ({ x: 100, y: 200 - i }));
    const canReach = (sm, a) => Math.hypot(sm.x - a.cx, sm.y - a.cy) <= REACH;
    const axeSrc = [{ id: 'axe', axe: AXE }];
    const door = samples.findIndex((sm) => canReach(sm, AXE)); // the first sample in reach: drive `door` samples

    it('a cut inside the reach moves back to the doorstep, then `back` samples more', () => {
        expect(door).toBeGreaterThan(10);
        expect(axeDoorstepCut(samples, 70, axeSrc, canReach, 0)).toBe(door);
        expect(axeDoorstepCut(samples, 70, axeSrc, canReach, 4)).toBe(door - 4);
        expect(AXE_DOORSTEP_KEEP_COUNTS.cut).toBe(2);
        expect(AXE_DOORSTEP_KEEP_COUNTS.cutBack).toBe((70 - door) + (70 - door + 4));
        expect(canReach(samples[door - 4 - 1], AXE)).toBe(false);
    });

    it('a cut already outside the reach still steps `back`; never below 0 (counted as emptied)', () => {
        expect(axeDoorstepCut(samples, 6, axeSrc, canReach, 4)).toBe(2);
        expect(axeDoorstepCut(samples, 3, axeSrc, canReach, 4)).toBe(0);
        expect(AXE_DOORSTEP_KEEP_COUNTS.emptied).toBe(1);
    });

    it('a danger that names no axe, or a cut of 0, is left as it is', () => {
        expect(axeDoorstepCut(samples, 70, [{ id: 'beam', phase: {} }], canReach, 4)).toBe(70);
        expect(axeDoorstepCut(samples, 70, null, canReach, 4)).toBe(70);
        expect(axeDoorstepCut(samples, 0, axeSrc, canReach, 4)).toBe(0);
        expect(AXE_DOORSTEP_KEEP_COUNTS.cut).toBe(0);
    });
});
