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

/** A stub segment: `answers` is what each ask does in turn (`'ok'`, `'refuse'`, `'throw'`, `'deadline'`). */
function stub(answers, { idleWhy = () => null, canRewind = true } = {}) {
    const log = [];
    let stop = false;
    let k = 0;
    const ask = () => {
        const a = answers[k++];
        // `named`: a refusal reached without entering rung 6 (the deferral is never consulted), not EXHAUSTED
        if (a === 'named') { log.push('ask:unconsulted'); throw new SolverRefusal(`named ${k}`); }
        if (a === 'exhausted') { log.push('ask:unconsulted'); throw new SolverRefusal(`x: the combat ladder is EXHAUSTED (${k})`); }
        const deferred = apitemStartWaitDefersForcedHit();
        log.push(`ask:${deferred ? 'deferred' : 'open'}`);
        if (a === 'ok') return `plan${k}`;
        if (a === 'deadline') { stop = true; throw new SolverRefusal('deadline'); }
        if (a === 'throw') throw new TypeError('bug');
        throw new SolverRefusal(`refused ${k}`);
    };
    const out = { log };
    out.run = () => apitemStartWaitSchedule({ t0: 7, ask, canRewind, stopped: () => stop,
        rewindTo: (t) => log.push(`rewind:${t}`), idle: (w) => { log.push(`idle:${w}`); return idleWhy(w); } });
    return out;
}

describe('APITEM_START_WAIT — the switch', () => {
    it('is ON by default (the speed-pit flip), read from SEEDLING_APITEM_START_WAIT, a solver env name', () => {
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
