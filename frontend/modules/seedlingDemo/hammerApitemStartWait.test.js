/**
 * ⛓ hammer-phase L40 TOTEM — the default-tier rows of `APITEM_START_WAIT`: the switch, and the schedule
 * (`apitemStartWaitSchedule`) over stub asks — which ask is deferred, when the idles run, when the OFF ask is the last
 * word. The captured witness (two solves, ~90 s) is `hammerApitemStartWait.train.test.js`.
 */
import { describe, expect, it } from 'vitest';

import {
    APITEM_START_WAIT, APITEM_START_WAIT_COUNTS, APITEM_START_WAIT_DEFAULT, SolverRefusal, apitemStartWaitDefersForcedHit,
    apitemStartWaitSchedule, resetApitemStartWaitCounts, withApitemStartWait,
} from './solverBot.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

/**
 * A stub segment: `answers` is what each ask does in turn (`'ok'`, `'refuse'`, `'throw'`, `'deadline'`). With `budget`
 * (a pass deadline's units), ask k spends `prices[k]` of it and `unitsLeft` reads what is left; `later`: a later pass
 * follows. `'ok-hit'`: solves with a player hit on the run (`harm`; a rewind takes it back).
 */
function stub(answers, { idleWhy = () => null, canRewind = true, budget = null, prices = [], later = false } = {}) {
    const log = [];
    let stop = false;
    let k = 0;
    let harm = 3; // hits from before the walk: never the walk's
    let left = budget;
    const ask = () => {
        if (left !== null) left -= prices[k] ?? 0;
        const a = answers[k++];
        // `named`: a refusal reached without entering rung 6 (the deferral is never consulted), not EXHAUSTED
        if (a === 'named') { log.push('ask:unconsulted'); throw new SolverRefusal(`named ${k}`); }
        if (a === 'exhausted') { log.push('ask:unconsulted'); throw new SolverRefusal(`x: the combat ladder is EXHAUSTED (${k})`); }
        const deferred = apitemStartWaitDefersForcedHit();
        log.push(`ask:${deferred ? 'deferred' : 'open'}`);
        if (a === 'ok') return `plan${k}`;
        if (a === 'ok-hit') { harm += 1; return `plan${k}`; }
        if (a === 'deadline') { stop = true; throw new SolverRefusal('deadline'); }
        if (a === 'throw') throw new TypeError('bug');
        throw new SolverRefusal(`refused ${k}`);
    };
    const out = { log };
    out.run = () => apitemStartWaitSchedule({ t0: 7, ask, canRewind, stopped: () => stop, later,
        unitsLeft: () => (left === null ? null : Math.max(0, left)),
        harm: () => harm, rewindTo: (t) => { harm = 3; log.push(`rewind:${t}`); }, idle: (w) => { log.push(`idle:${w}`); return idleWhy(w); } });
    return out;
}

describe('APITEM_START_WAIT — the switch', () => {
    it('is ON by default, read from SEEDLING_APITEM_START_WAIT, a solver env name', () => {
        expect(APITEM_START_WAIT_DEFAULT).toBe(true);
        expect(APITEM_START_WAIT.enabled).toBe(process.env.SEEDLING_APITEM_START_WAIT !== '0');
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_APITEM_START_WAIT');
        expect(APITEM_START_WAIT.waits).toEqual([25, 50, 100, 200, 400, 800]);
    });

    it('withApitemStartWait sets and restores', () => {
        const was = APITEM_START_WAIT.enabled;
        expect(withApitemStartWait(true, () => APITEM_START_WAIT.enabled)).toBe(true);
        expect(withApitemStartWait(false, () => APITEM_START_WAIT.enabled)).toBe(false);
        expect(APITEM_START_WAIT.enabled).toBe(was);
    });

    it('outside a schedule the forced-hit rung is never deferred (the OFF path)', () => {
        resetApitemStartWaitCounts();
        expect(apitemStartWaitDefersForcedHit()).toBe(false);
        expect(APITEM_START_WAIT_COUNTS.deferred).toBe(0);
    });
});

describe('APITEM_START_WAIT — the schedule', () => {
    it('a first ask that solves is kept: one deferred ask, no rewind, no idle', () => {
        resetApitemStartWaitCounts();
        const s = stub(['ok']);
        expect(s.run()).toBe('plan1');
        expect(s.log).toEqual(['ask:deferred']);
        expect(APITEM_START_WAIT_COUNTS).toMatchObject({ asked: 1, deferred: 1, tries: [], fallbacks: 0 });
    });

    it('a refused first ask is rewound, idled 25 and asked again (still deferred); the first wait that solves is kept', () => {
        resetApitemStartWaitCounts();
        const s = stub(['refuse', 'refuse', 'ok']);
        expect(s.run()).toBe('plan3');
        expect(s.log).toEqual(['ask:deferred', 'rewind:7', 'idle:25', 'ask:deferred', 'rewind:7', 'idle:50', 'ask:deferred']);
        expect(APITEM_START_WAIT_COUNTS.tries.map((t) => [t.t, t.wait, t.ok])).toEqual([[7, 25, false], [7, 50, true]]);
        expect(APITEM_START_WAIT_COUNTS.fallbacks).toBe(0);
    });

    it('every wait refused → the OFF ask (rung 6 allowed) from the rewound first tick is the answer', () => {
        resetApitemStartWaitCounts();
        const n = APITEM_START_WAIT.waits.length;
        const s = stub([...Array(n + 1).fill('refuse'), 'ok']);
        expect(s.run()).toBe(`plan${n + 2}`);
        expect(s.log.at(-2)).toBe('rewind:7');
        expect(s.log.at(-1)).toBe('ask:open');
        expect(s.log.filter((l) => l === 'ask:deferred').length).toBe(n + 1);
        expect(APITEM_START_WAIT_COUNTS.fallbacks).toBe(1);
    });

    it('an idle that is hit ends the schedule: no later wait, then the OFF ask', () => {
        resetApitemStartWaitCounts();
        const s = stub(['refuse', 'refuse'], { idleWhy: (w) => (w === 50 ? 'the idle is hit at its tick 30' : null) });
        expect(() => s.run()).toThrow('refused 3');
        expect(s.log).toEqual(['ask:deferred', 'rewind:7', 'idle:25', 'ask:deferred', 'rewind:7', 'idle:50', 'rewind:7',
            'ask:open']);
        expect(APITEM_START_WAIT_COUNTS.tries.at(-1)).toMatchObject({ wait: 50, ok: false, why: 'the idle is hit at its tick 30' });
    });

    it('a first refusal the deferral never shaped and that is not EXHAUSTED is OFF\'s own: re-thrown, no idle', () => {
        resetApitemStartWaitCounts();
        const s = stub(['named', 'ok']);
        expect(() => s.run()).toThrow('named 1');
        expect(s.log).toEqual(['ask:unconsulted']);
        expect(APITEM_START_WAIT_COUNTS).toMatchObject({ asked: 1, deferred: 0, tries: [], fallbacks: 0 });
        const x = stub(['exhausted', 'ok']);
        expect(x.run()).toBe('plan2');
        expect(x.log).toEqual(['ask:unconsulted', 'rewind:7', 'idle:25', 'ask:deferred']);
    });

    it('a deadline ends it with the deadline\'s refusal; a non-refusal error is re-thrown; no rewind → the plain ask', () => {
        resetApitemStartWaitCounts();
        const d = stub(['deadline']);
        expect(() => d.run()).toThrow('deadline');
        expect(d.log).toEqual(['ask:deferred']);
        const b = stub(['throw']);
        expect(() => b.run()).toThrow(TypeError);
        const p = stub(['ok'], { canRewind: false });
        expect(p.run()).toBe('plan1');
        expect(p.log).toEqual(['ask:open']);
    });
});

describe('APITEM_START_WAIT — the hit refusal (a route found only by waiting is kept only when it takes no hit)', () => {
    it('a wait that solves with a hit is a refused try: rewound, and the next wait is asked', () => {
        resetApitemStartWaitCounts();
        const s = stub(['refuse', 'ok-hit', 'ok']);
        expect(s.run()).toBe('plan3');
        expect(s.log).toEqual(['ask:deferred', 'rewind:7', 'idle:25', 'ask:deferred', 'rewind:7', 'idle:50', 'ask:deferred']);
        expect(APITEM_START_WAIT_COUNTS.tries.map((t) => [t.wait, t.ok, t.hit ?? false])).toEqual([[25, false, true], [50, true, false]]);
    });

    it('every wait hit → the OFF ask is the last word, hit or not (it is not found by waiting)', () => {
        const n = APITEM_START_WAIT.waits.length;
        for (const end of ['ok', 'ok-hit']) {
            resetApitemStartWaitCounts();
            const s = stub(['refuse', ...Array(n).fill('ok-hit'), end]);
            expect(s.run()).toBe(`plan${n + 2}`);
            expect(s.log.slice(-2)).toEqual(['rewind:7', 'ask:open']);
            expect(APITEM_START_WAIT_COUNTS.fallbacks).toBe(1);
        }
    });

    it('a first ask that solves with a hit is kept (no wait found it); with the bound short, a hit route ends on the FIRST refusal', () => {
        expect(stub(['ok-hit']).run()).toBe('plan1');
        resetApitemStartWaitCounts();
        const s = stub(['refuse', 'ok-hit', 'ok'], { budget: 250, prices: [100, 100], later: true });
        expect(() => s.run()).toThrow('refused 1');
        expect(APITEM_START_WAIT_COUNTS.capped).toEqual([{ t: 7, at: 50, price: 100, left: 50 }]);
    });
});

describe('APITEM_START_WAIT — the bound (a later pass keeps what one more ask would spend)', () => {
    const n = APITEM_START_WAIT.waits.length;
    const refuseAll = () => [...Array(n + 1).fill('refuse'), 'ok'];

    it('a later pass follows and the pass has less than the first ask\'s price left: the FIRST refusal, no idle', () => {
        resetApitemStartWaitCounts();
        // the L71 Chest shape: the first ask spends 2253 of 2560, 307 left < 2253
        const s = stub(refuseAll(), { budget: 2560, prices: [2253, 307], later: true });
        expect(() => s.run()).toThrow('refused 1');
        expect(s.log).toEqual(['ask:deferred']);
        expect(APITEM_START_WAIT_COUNTS.capped).toEqual([{ t: 7, at: 25, price: 2253, left: 307 }]);
        expect(APITEM_START_WAIT_COUNTS.units).toEqual([{ t: 7, left: 2560, steps: [['first', 2253]] }]);
        expect(APITEM_START_WAIT_COUNTS).toMatchObject({ tries: [], fallbacks: 0 });
    });

    it('the bound is read before EVERY ask: waits run while the price is left, then the first refusal', () => {
        resetApitemStartWaitCounts();
        // price 100 of 350: 250 left → wait 25 (100) → 150 left → wait 50 (100) → 50 left < 100: stop
        const s = stub(refuseAll(), { budget: 350, prices: [100, 100, 100], later: true });
        expect(() => s.run()).toThrow('refused 1');
        expect(s.log).toEqual(['ask:deferred', 'rewind:7', 'idle:25', 'ask:deferred', 'rewind:7', 'idle:50', 'ask:deferred']);
        expect(APITEM_START_WAIT_COUNTS.capped).toEqual([{ t: 7, at: 100, price: 100, left: 50 }]);
        expect(APITEM_START_WAIT_COUNTS.units[0].steps).toEqual([['first', 100], ['wait 25', 100], ['wait 50', 100]]);
    });

    it('the closing OFF ask is bounded the same way', () => {
        resetApitemStartWaitCounts();
        const prices = [10, ...Array(n).fill(10)];
        const s = stub(refuseAll(), { budget: 10 * (n + 1) + 5, prices, later: true });
        expect(() => s.run()).toThrow('refused 1');
        expect(s.log.at(-1)).toBe('ask:deferred');
        expect(APITEM_START_WAIT_COUNTS.capped).toEqual([{ t: 7, at: 'closing', price: 10, left: 5 }]);
        expect(APITEM_START_WAIT_COUNTS.fallbacks).toBe(0);
    });

    it('the price left: the waits run as before (the train witness shape: 1094, then 1466 left, the wait solves)', () => {
        resetApitemStartWaitCounts();
        const s = stub(['refuse', 'ok'], { budget: 2560, prices: [1094, 929], later: true });
        expect(s.run()).toBe('plan2');
        expect(APITEM_START_WAIT_COUNTS.capped).toEqual([]);
        expect(APITEM_START_WAIT_COUNTS.units[0].steps).toEqual([['first', 1094], ['wait 25', 929]]);
    });

    it('the last pass, or no deadline that says what is left: unbounded, exactly as before', () => {
        resetApitemStartWaitCounts();
        const last = stub(refuseAll(), { budget: 2560, prices: [2253, 307], later: false });
        expect(last.run()).toBe(`plan${n + 2}`);
        expect(APITEM_START_WAIT_COUNTS.capped).toEqual([]);
        expect(APITEM_START_WAIT_COUNTS.fallbacks).toBe(1);
        resetApitemStartWaitCounts();
        const none = stub(refuseAll(), { later: true });
        expect(none.run()).toBe(`plan${n + 2}`);
        expect(APITEM_START_WAIT_COUNTS.capped).toEqual([]);
        expect(APITEM_START_WAIT_COUNTS.units[0]).toEqual({ t: 7, left: null, steps: expect.any(Array) });
        expect(APITEM_START_WAIT_COUNTS.units[0].steps[0]).toEqual(['first', null]);
    });
});
