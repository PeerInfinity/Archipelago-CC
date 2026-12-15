/**
 * seedlingDemo/hitAvoidPlanPass.test — ⛓ hammer-phase STEP152: the contract of `HIT_AVOID_PLAN_PASS` (OFF).
 * ON, the hit-avoid pass asks the search the hit plan came from first, then `passes[0]`; OFF it asks `passes[0]` only,
 * by the very code it always ran. The request witness (survey step 152 under `SEEDLING_WALK_BLADE_ARM=1`) is measured
 * in `CC/docs/cloud-reports/seedling-hammer-step152.md` (a whole-route survey step, not a default-tier row).
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
    ANYTIME_PASSES, HIT_AVOID_PLAN_PASS, HIT_AVOID_PLAN_PASS_DEFAULT, hitAvoidPassesFor, withHitAvoidPlanPass,
} from './jsRuntimeSolver.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const JSRS = readFileSync(new URL('./jsRuntimeSolver.js', import.meta.url), 'utf8');
const SINGLE_GAME = /level\s*===\s*\d|@\d+,\d+|spinner@|bombpusher|bob@/;

describe('HIT_AVOID_PLAN_PASS — the switch', () => {
    it('ships OFF, and its env name is in the worker\'s table', () => {
        expect(HIT_AVOID_PLAN_PASS_DEFAULT).toBe(false);
        expect(HIT_AVOID_PLAN_PASS.enabled).toBe(globalThis.process?.env?.SEEDLING_HIT_AVOID_PLAN_PASS === '1');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_HIT_AVOID_PLAN_PASS');
    });

    it('its with-wrapper sets the switch inside and restores it after, also on a throw', () => {
        const was = HIT_AVOID_PLAN_PASS.enabled;
        expect(withHitAvoidPlanPass(!was, () => HIT_AVOID_PLAN_PASS.enabled)).toBe(!was);
        expect(HIT_AVOID_PLAN_PASS.enabled).toBe(was);
        expect(() => withHitAvoidPlanPass(!was, () => { throw new Error('x'); })).toThrow('x');
        expect(HIT_AVOID_PLAN_PASS.enabled).toBe(was);
    });
});

describe('hitAvoidPassesFor — which searches the hit-avoid pass asks', () => {
    const [dashless, full] = ANYTIME_PASSES;

    it('OFF: passes[0] only, whatever pass the plan came from', () => {
        expect(hitAvoidPassesFor(ANYTIME_PASSES, { pass: 'full' }, false)).toEqual([dashless]);
        expect(hitAvoidPassesFor(ANYTIME_PASSES, { pass: 'dashless' }, false)).toEqual([dashless]);
    });

    it('ON: the plan\'s own pass first, then passes[0]; a passes[0] plan, or a pass not in the list, asks passes[0] only', () => {
        expect(hitAvoidPassesFor(ANYTIME_PASSES, { pass: 'full' }, true)).toEqual([full, dashless]);
        expect(hitAvoidPassesFor(ANYTIME_PASSES, { pass: 'dashless' }, true)).toEqual([dashless]);
        expect(hitAvoidPassesFor(ANYTIME_PASSES, { pass: 'hit-avoid' }, true)).toEqual([dashless]);
        expect(hitAvoidPassesFor(ANYTIME_PASSES, null, true)).toEqual([dashless]);
        expect(hitAvoidPassesFor([full], { pass: 'full' }, true)).toEqual([full]);
    });

    it('defaults to the switch', () => {
        expect(withHitAvoidPlanPass(true, () => hitAvoidPassesFor(ANYTIME_PASSES, { pass: 'full' }))).toEqual([full, dashless]);
        expect(withHitAvoidPlanPass(false, () => hitAvoidPassesFor(ANYTIME_PASSES, { pass: 'full' }))).toEqual([dashless]);
    });
});

describe('HIT_AVOID_PLAN_PASS — solveAnytime\'s one reader', () => {
    it('source: read once, inside the hit-avoid guard; OFF runs the pass it always ran, on the cheapest pass of the list (passes[0] in the ladder\'s order)', () => {
        expect((JSRS.match(/if \(HIT_AVOID_PLAN_PASS\.enabled\)/g) ?? [])).toHaveLength(1);
        const guard = JSRS.indexOf('if (HIT_AVOID_PASS.enabled && best?.ok === true && best.kind !== \'divergence\' '
            + '&& planTakesHit(best.plan) === true) {');
        const on = JSRS.indexOf('        if (HIT_AVOID_PLAN_PASS.enabled) {', guard);
        const off = JSRS.indexOf('            const avoid = hitAvoidPass({ tape, pass: cheapestPass(passes), budgetWork, windowWork, work, clock });\n'
            + '            rows.push(avoid.row);\n'
            + '            if (avoid.answer && betterAnswer(best, avoid.answer)) best = avoid.answer;', on);
        expect(guard).toBeGreaterThan(-1);
        expect(on).toBeGreaterThan(guard);
        expect(off).toBeGreaterThan(on);
        // ON: each try-set stops once the plan in hand is hitless; only `betterAnswer` replaces it
        const block = JSRS.slice(on, off);
        expect(block).toContain('if (planTakesHit(best.plan) !== true) break;');
        expect(block).toContain('if (avoid.answer && betterAnswer(best, avoid.answer)) {');
        expect(block).not.toMatch(SINGLE_GAME);
    });
});
