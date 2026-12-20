/**
 * ⛓ seedling-js-held-retry-full-first (⚖ the maintainer 2026-12-15: "P1 now, P2 measured later (Recommended)") — the
 * contract of `HELD_RETRY_FULL_FIRST` (OFF): the JS page's held retry asks the fullest pass first when the budget cut
 * the first attempt in its first pass.
 *   (a) the switch, and `heldRetryPasses` (pure): OFF the same array; ON reversed only for a first-pass budget cut;
 *   (b) the page: what `retryHeld` SENDS, with a scripted solve service (as `jsRuntimeHeldRetry.test.js`), turned on
 *       both by the switch and by the page URL alone (the main thread has no `process`);
 *   (c) `cheapestPass` / `widestPass`: on every list in the ladder's order, exactly its first / last entry.
 *
 * ── THE MUTATION LIST (measured; each red, the rest green) ──
 *   m1 `heldRetryPasses` reverses with the switch OFF too   -> (a) "OFF …", (a) "the page URL …", (b) "OFF …"
 *   m2 ON reverses whatever cut the attempt                 -> (a) "ON: only …" (the page rows stay green: a dashless
 *        pass that answered is not sent again, so its retry holds one pass and has no order to change)
 *   m3 the page-URL read removed                            -> (a) "the page URL …", (b) "the page URL alone …"
 *   m4 `cheapestPass` answers `passes[0]`                   -> (c) "a reversed list …"
 */
import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it } from 'vitest';

import { createJsRuntime } from './jsRuntimeCore.js';
import {
    ANYTIME_PASSES, cheapestPass, HELD_RETRY_FULL_FIRST, HELD_RETRY_FULL_FIRST_DEFAULT, heldRetryPasses, widestPass,
    withHeldRetryFullFirst,
} from './jsRuntimeSolver.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const MAP = JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'));
const DOOR = { kind: 'exit', level: 86, tiles: [[3, 4]], name: 'stub door' };
const NAME = 'SEEDLING_HELD_RETRY_FULL_FIRST';
const [dashless, full] = ANYTIME_PASSES;

const refusal = (rows) => ({ ok: false, kind: 'refusal', message: 'cut (stub)', pass: 'full', passes: rows,
    deadline: { tripped: true, first: 'walk' } });
/** The L63 shape: the budget ended in the dashless pass, so the full pass got nothing. */
const firstPassCut = () => refusal([{ pass: 'dashless', ok: false, kind: 'refusal', limit: 'budget', deadline: 'axe-dodge' },
    { pass: 'full', ok: false, kind: 'refusal', limit: 'budget', deadline: 'walk' }]);
/** The dashless pass refused by name; the budget ended in the full pass. */
const laterPassCut = () => refusal([{ pass: 'dashless', ok: false, kind: 'refusal' },
    { pass: 'full', ok: false, kind: 'refusal', limit: 'budget', deadline: 'sword-dash' }]);

describe('⛓ (a) HELD_RETRY_FULL_FIRST — the switch and the order', () => {
    it('ships OFF, its env name is in the one table, and its wrapper restores the value, also on a throw', () => {
        expect(HELD_RETRY_FULL_FIRST_DEFAULT).toBe(false);
        expect(HELD_RETRY_FULL_FIRST.enabled).toBe(process.env[NAME] === '1');
        expect(SOLVER_ENV_NAMES).toContain(NAME);
        const was = HELD_RETRY_FULL_FIRST.enabled;
        expect(withHeldRetryFullFirst(!was, () => HELD_RETRY_FULL_FIRST.enabled)).toBe(!was);
        expect(() => withHeldRetryFullFirst(!was, () => { throw new Error('x'); })).toThrow('x');
        expect(HELD_RETRY_FULL_FIRST.enabled).toBe(was);
    });

    it('OFF: the same array, whatever the cut', () => {
        withHeldRetryFullFirst(false, () => {
            for (const cut of [firstPassCut(), laterPassCut(), null]) expect(heldRetryPasses(ANYTIME_PASSES, cut, {})).toBe(ANYTIME_PASSES);
        });
    });

    it('ON: only a budget cut in the FIRST pass reverses; the input is not touched', () => {
        withHeldRetryFullFirst(true, () => {
            expect(heldRetryPasses(ANYTIME_PASSES, firstPassCut(), {})).toEqual([full, dashless]);
            expect(ANYTIME_PASSES.map((p) => p.pass)).toEqual(['dashless', 'full']);
            expect(heldRetryPasses(ANYTIME_PASSES, laterPassCut(), {})).toBe(ANYTIME_PASSES);
            expect(heldRetryPasses(ANYTIME_PASSES, refusal([{ pass: 'dashless', limit: 'window' }]), {})).toBe(ANYTIME_PASSES);
            expect(heldRetryPasses(ANYTIME_PASSES, null, {})).toBe(ANYTIME_PASSES);
            expect(heldRetryPasses([full], firstPassCut(), {})).toEqual([full]);
        });
    });

    it('the page URL turns it on by itself; another switch, a 0 or no URL does not', () => {
        const at = (search) => heldRetryPasses(ANYTIME_PASSES, firstPassCut(), { location: { search } });
        withHeldRetryFullFirst(false, () => {
            expect(at(`?seedlingSolverEnv=${NAME}=1`)).toEqual([full, dashless]);
            for (const s of ['', `?seedlingSolverEnv=${NAME}=0`, '?seedlingSolverEnv=SEEDLING_HIT_PLAN_RETRY=1']) expect(at(s)).toBe(ANYTIME_PASSES);
        });
    });
});

/** The page in the Starting House with a service that answers `cut` at 640 and refuses by name after; what it was sent. */
function sent(cut, { budget = null } = {}) {
    const asked = [];
    const service = { kind: 'stub', warm() {}, dispose() {}, start(request) {
        asked.push({ budgetWork: request.budgetWork, passes: request.passes, json: JSON.stringify(request) });
        const result = asked.length === 1 ? cut() : { ok: false, kind: 'refusal', message: 'no corridor (stub)', passes: [] };
        const at = result.passes.findIndex((r) => r.limit === 'budget');
        return { settled: true, started: true, result, answered: at === -1 ? result.passes.length : at, passes: result.passes, cancel() {} };
    } };
    const rt = createJsRuntime({ solveService: service });
    rt.setVanilla(MAP);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [86, 48, 48] }]);
    rt.tick();
    rt.playback.setSolverWalk(true);
    if (budget !== null) rt.playback.setSolverBudgetWork(budget);
    rt.playback.walkTo(DOOR);
    rt.playback.play();
    rt.tick();
    rt.tick();
    return asked;
}

describe('⛓ (b) what the page\'s held retry sends', () => {
    const was = Object.getOwnPropertyDescriptor(globalThis, 'location');
    afterEach(() => { if (was) Object.defineProperty(globalThis, 'location', was); else delete globalThis.location; });

    it('OFF: today\'s request — both passes, the dashless one first, at 4×', () => {
        const asked = withHeldRetryFullFirst(false, () => sent(firstPassCut));
        expect(asked.map((a) => a.budgetWork)).toEqual([640, 2560]);
        expect(asked[0].passes).toBeUndefined();
        // ⛓ seedling-held-retry-continue — the first ask's `continueBudgetWork` is not sent again
        const { continueBudgetWork, ...first } = JSON.parse(asked[0].json);
        expect(continueBudgetWork).toBe(2560);
        expect(JSON.parse(asked[1].json)).toEqual({ ...first, passes: JSON.parse(JSON.stringify(ANYTIME_PASSES)), budgetWork: 2560 });
    });

    it('ON, the cut was in the first pass: the full pass first; the first ask and the rest of the retry are unchanged', () => {
        const off = withHeldRetryFullFirst(false, () => sent(firstPassCut));
        const on = withHeldRetryFullFirst(true, () => sent(firstPassCut));
        expect(on).toHaveLength(2);
        expect(on[0].json).toBe(off[0].json);
        expect(on[1].passes).toEqual([full, dashless]);
        const rest = (a) => { const { passes, ...o } = JSON.parse(a.json); return o; };
        expect(rest(on[1])).toEqual(rest(off[1]));
    });

    it('ON, the cut was in a later pass, or there is no budget: exactly what OFF sends', () => {
        const pair = (cut, o) => [false, true].map((on) => withHeldRetryFullFirst(on, () => sent(cut, o).map((a) => a.json)));
        const [off, on] = pair(laterPassCut);
        expect(on).toEqual(off);
        expect(on).toHaveLength(2);
        const [off0, on0] = pair(firstPassCut, { budget: 0 });
        expect(on0).toEqual(off0);
        expect(on0).toHaveLength(1);
    });

    it('the page URL alone turns it on (the main thread has no `process`)', () => {
        Object.defineProperty(globalThis, 'location', { configurable: true, value: { search: `?seedlingSolverEnv=${NAME}=1` } });
        expect(withHeldRetryFullFirst(false, () => sent(firstPassCut))[1].passes).toEqual([full, dashless]);
    });
});

describe('⛓ (c) the pass the tries after the ladder ask', () => {
    it('a list in the ladder\'s order (both, each alone): exactly passes[0] / the last pass', () => {
        for (const list of [ANYTIME_PASSES, [dashless], [full], ANYTIME_PASSES.map((p) => ({ ...p }))]) {
            expect(cheapestPass(list)).toBe(list[0]);
            expect(widestPass(list)).toBe(list[list.length - 1]);
        }
    });

    it('a reversed list: still the dashless pass and the full pass; a list with an unknown pass goes by position', () => {
        expect(cheapestPass([full, dashless])).toBe(dashless);
        expect(widestPass([full, dashless])).toBe(full);
        const other = { pass: 'other' };
        expect(cheapestPass([other, dashless])).toBe(other);
        expect(widestPass([other, dashless])).toBe(dashless);
    });
});
