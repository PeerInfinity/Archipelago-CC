/**
 * seedlingDemo/axeTurnSide.test — the `AXE_TURN_SIDE` switch (ON by default) and its pure pieces on synthetic geometry. The
 * witness solve (the L101 leg's captured request) is `hammerAxeTurnSide.test.js`.
 */
import { describe, expect, it } from 'vitest';

import {
    AXE_TURN_SIDE, AXE_TURN_SIDE_DEFAULT, axeTurn, bladeTurnSign, turnSideCandidates, turnsAgainst, turnsWith, viasNear,
    withAxeTurnSide,
} from './axeTurnSide.js';
import { axeLine } from './spinningAxe.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';
import { SPINNING_AXE } from './solverView.js';

// a hub at (100,100); its blade turns toward +screen-angle when `rate` is negative (`axeLine` draws −rate·u degrees)
const NEG = { cx: 100, cy: 100, rate: -5 };
const POS = { cx: 100, cy: 100, rate: 5 };
// two Us from the east doorstep (140,116) to the west exit (84,60): over the top of the hub, and under it
const from = { x: 140, y: 116 };
const over = [{ x: 116, y: 116 }, { x: 116, y: 84 }, { x: 84, y: 84 }, { x: 84, y: 60 }];
const under = [{ x: 116, y: 116 }, { x: 84, y: 116 }, { x: 84, y: 84 }, { x: 84, y: 60 }];

describe('AXE_TURN_SIDE switch', () => {
    it('is ON by default and named once in the worker env channel', () => {
        expect(AXE_TURN_SIDE_DEFAULT).toBe(true);
        expect(AXE_TURN_SIDE.enabled).toBe(globalThis.process?.env?.SEEDLING_AXE_TURN_SIDE !== '0');
        expect(SOLVER_ENV_NAMES.filter((n) => n === 'SEEDLING_AXE_TURN_SIDE')).toHaveLength(1);
    });

    it('withAxeTurnSide sets and restores, also on a throw', () => {
        const was = AXE_TURN_SIDE.enabled;
        expect(withAxeTurnSide(true, () => AXE_TURN_SIDE.enabled)).toBe(true);
        expect(AXE_TURN_SIDE.enabled).toBe(was);
        expect(() => withAxeTurnSide(true, () => { throw new Error('x'); })).toThrow('x');
        expect(AXE_TURN_SIDE.enabled).toBe(was);
    });
});

describe('the turn', () => {
    it('bladeTurnSign agrees with the blade axeLine draws', () => {
        for (const axe of [NEG, POS]) {
            const a0 = axeLine(axe, 1).angle;
            const a1 = axeLine(axe, 2).angle;
            expect(Math.sign(a1 - a0)).toBe(bladeTurnSign(axe));
        }
        expect(bladeTurnSign({ cx: 0, cy: 0, rate: 0 })).toBe(0);
    });

    it('measures the walk round the hub with opposite signs for the over-U and the under-U, counting only the reach', () => {
        const a = axeTurn(from, over, NEG);
        const b = axeTurn(from, under, NEG);
        expect(a).toBeLessThan(-Math.PI / 2);
        expect(b).toBeGreaterThan(Math.PI / 2);
        // a corridor that never enters the reach does not turn
        const far = SPINNING_AXE.length + AXE_TURN_SIDE.reachMargin + 20;
        expect(axeTurn({ x: 100 + far, y: 100 - far }, [{ x: 100 - far, y: 100 - far }], NEG)).toBe(0);
    });

    it('turnsAgainst / turnsWith read the blade\'s sense', () => {
        expect(turnsAgainst(from, over, [NEG])).toBe(true);
        expect(turnsWith(from, under, [NEG])).toBe(true);
        expect(turnsAgainst(from, under, [POS])).toBe(true);
        expect(turnsWith(from, over, [POS])).toBe(true);
        expect(turnsAgainst(from, over, [{ ...NEG, rate: 0 }])).toBe(false);
    });
});

describe('the candidates', () => {
    it('viasNear keeps the lattice cells within the reach', () => {
        const vias = viasNear([NEG], 16, 20, 20);
        const reach = SPINNING_AXE.length + AXE_TURN_SIDE.reachMargin;
        expect(vias.length).toBeGreaterThan(0);
        expect(vias.every((v) => Math.hypot(v.x - 100, v.y - 100) <= reach)).toBe(true);
        expect(vias).toContainEqual({ x: 88, y: 120 });
    });

    // a fake planner: a leg to a via below the hub's row goes along that row, every other leg is the `over` U's
    const aim = over.at(-1);
    const plan = (a, b, last) => {
        if (!last) return b.y > 100 ? [{ x: b.x, y: 116 }] : [{ x: 116, y: 116 }, { x: 116, y: b.y }, { x: b.x, y: b.y }];
        return a.y > 100 ? [{ x: 84, y: 116 }, { x: 84, y: 84 }, aim] : [{ x: 84, y: 84 }, aim];
    };

    it('keeps the corridors that turn with the blade, drops the planner\'s own and repeats, shortest first', () => {
        const vias = viasNear([NEG], 16, 20, 20);
        const got = turnSideCandidates({ from, aim, corridor: over, axes: [NEG], vias, plan });
        expect(got.length).toBeGreaterThan(0);
        expect(got.length).toBeLessThanOrEqual(AXE_TURN_SIDE.maxCandidates);
        for (const c of got) expect(turnsWith(from, c.wps, [NEG])).toBe(true);
        const keys = got.map((c) => c.wps.map((w) => `${w.x},${w.y}`).join(' '));
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys).not.toContain(over.map((w) => `${w.x},${w.y}`).join(' '));
        for (let i = 1; i < got.length; i += 1) expect(got[i].length).toBeGreaterThanOrEqual(got[i - 1].length);
    });

    it('keeps only the over-the-top corridors when the blade turns the other way', () => {
        const vias = viasNear([POS], 16, 20, 20);
        const got = turnSideCandidates({ from, aim, corridor: over, axes: [POS], vias, plan });
        for (const c of got) expect(turnsWith(from, c.wps, [POS])).toBe(true);
        expect(got.every((c) => c.wps.some((w) => w.y < 100))).toBe(true);
    });
});
