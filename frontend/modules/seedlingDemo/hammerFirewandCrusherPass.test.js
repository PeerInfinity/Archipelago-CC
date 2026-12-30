/**
 * hammer-firewand (⚖ the maintainer 2026-12-27, "I choose B"): `CRUSHER_PASS` (ON since 2026-12-30), the walk ahead of a resting crusher.
 *
 * The staging is made up: L107's arrival from level 102 (16,48) with the four items the way needs, and the exit to level 108.
 * The crusher charges at 1 px a tick when it sees the player; the way goes down past it, between two beams and out.
 *
 * MUTANTS, each red on the row named:
 *   n1 OFF by default                                       -> 'ships ON'
 *   n2 the fork's hits not read                             -> 'a fork that is hit'
 *   n3 asked beside another danger                          -> 'only crushers'
 *   n4 asked without a fork                                 -> 'without a `forkRun`' (it dies there)
 *   n5 the rung's gate not asked                            -> 'switched off by name'
 *   n6 no wait tried                                        -> 'every start clock'
 *   n7 not stood out until the crusher rests                -> 'every start clock'
 *   (n9, the rung's own `crushersParked` gone, stays green: the danger map refuses a walk beside a moving crusher before the
 *   ladder is asked. 'while a crusher still moves' holds the behaviour, the rung's check is a second guard.)
 */
import { describe, expect, it } from 'vitest';

import { atlasLevelSource } from './levelSource.js';
import { arrivalStaging } from './fidelityArrival.js';
import { createRunForStaging } from './tapeRunner.js';
import {
    CRUSHER_PASS, CRUSHER_PASS_COUNTS, CRUSHER_PASS_DEFAULT, DISABLE_RUNGS, onlyCrushers, PHASE_DODGE_RUNG, solveSegment, SolverRefusal, withCrusherPass,
} from './solverBot.js';
import { STRATEGY_SWITCH } from './strategySwitch.js';

const SRC = atlasLevelSource();
const BOOT = { level: 107, x: 16, y: 48 };
const ITEMS = ['hasSword', 'hasSpear', 'hasGhostSword', 'hasDarkSuit'];
const EXIT = { kind: 'reach-exit', exit: { x: 304, y: 176 } };

/** The room solved after `idle` ticks of standing where it is entered. */
function solve({ on = true, idle = 0, fork = true, disable, forked = (r) => r, live = (r) => r } = {}) {
    const prefix = Array.from({ length: idle }, () => new Set());
    const fresh = () => {
        const run = createRunForStaging(arrivalStaging(BOOT, { items: ITEMS, cleared: [] }), SRC);
        return run;
    };
    const run = live(fresh());
    for (const k of prefix) run.advance(k);
    CRUSHER_PASS_COUNTS.tries = [];
    const at = { hits: run.ledger('playerHits').length };
    let out = null;
    let err = null;
    try {
        out = withCrusherPass(on, () => solveSegment({ run, goals: [EXIT], name: 'l107-exit', boot: BOOT, dashMode: 'none',
            ...(fork ? { forkRun: () => forked(fresh()) } : {}), ...(idle ? { prefix } : {}), ...(disable ? { disable } : {}) }));
    } catch (e) {
        if (!(e instanceof SolverRefusal)) throw e;
        err = e;
    }
    return { run, out, err, hits: run.ledger('playerHits').length - at.hits, tries: [...CRUSHER_PASS_COUNTS.tries] };
}

describe('level 107 from level 102\'s stairs to the exit to level 108', () => {
    it.skipIf(process.env.SEEDLING_CRUSHER_PASS)('`CRUSHER_PASS` ships ON', () => {
        expect(CRUSHER_PASS_DEFAULT).toBe(true);
        expect(CRUSHER_PASS.enabled).toBe(true);
    });

    it('OFF: refused at the crusher, and the rung is not asked', () => {
        const { err, tries } = solve({ on: false });
        expect(err?.message).toMatch(/crusher/);
        expect(err?.message).not.toMatch(/walk ahead of the crusher/);
        expect(tries).toEqual([]);
    }, 60_000);

    it.each([0, 35, 91, 154])('every start clock: %i ticks after arriving it goes through with no hit, and the crusher rests after the pass', (idle) => {
        const { run, err, hits, tries } = solve({ idle });
        expect(err?.message ?? null).toBeNull();
        expect(run.level).toBe(108);
        expect(hits).toBe(0);
        expect(run.ledger('playerDeaths')).toHaveLength(0);
        expect(tries.some((t) => t.ok)).toBe(true);
    }, 60_000);

    it('a fork that is hit is never kept', () => {
        const forked = (r) => {
            const ledger = r.ledger.bind(r);
            r.ledger = (k) => (k === 'playerHits' && r.ticksCompleted > 12 ? [...ledger(k), { t: 12, source: 'staged', id: 'staged' }] : ledger(k));
            return r;
        };
        const { err, tries } = solve({ forked });
        expect(err).toBeInstanceOf(SolverRefusal);
        expect(tries.length).toBeGreaterThan(0);
        expect(tries.filter((t) => t.ok)).toEqual([]);
        expect(tries.map((t) => t.why).join()).toMatch(/hit by staged/);
    }, 60_000);

    it('a corridor the crusher catches is given up at once, not walked again after every wait', () => {
        const kept = solve().tries.find((t) => t.ok);
        expect(kept.previews).toBeLessThan(PHASE_DODGE_RUNG.period / PHASE_DODGE_RUNG.step);
    }, 60_000);

    it('without a `forkRun` it is never asked', () => {
        const { err, tries } = solve({ fork: false });
        expect(err).toBeInstanceOf(SolverRefusal);
        expect(tries).toEqual([]);
    }, 60_000);

    it('while a crusher still moves it is not asked', () => {
        const live = (r) => {
            const entities = r.entities.bind(r);
            r.entities = (k) => (k === 'crushersParked' ? false : entities(k));
            return r;
        };
        const { err, tries } = solve({ live });
        expect(err).toBeInstanceOf(SolverRefusal);
        expect(tries).toEqual([]);
    }, 60_000);

    it('switched off by name (`rung:crusher-pass`) it is not asked', () => {
        expect(DISABLE_RUNGS).toContain('crusher-pass');
        const was = STRATEGY_SWITCH.enabled;
        STRATEGY_SWITCH.enabled = true;
        try {
            const { err, tries } = solve({ disable: ['rung:crusher-pass'] });
            expect(err).toBeInstanceOf(SolverRefusal);
            expect(tries).toEqual([]);
        } finally { STRATEGY_SWITCH.enabled = was; }
    }, 60_000);

    it('only crushers: another danger beside the crusher is not this rung\'s', () => {
        const crusher = { kind: 'crusher', id: 'crusher@1,1' };
        expect(onlyCrushers([crusher, { ...crusher, id: 'crusher@2,2' }])).toBe(true);
        expect(onlyCrushers([crusher, { kind: 'chaser', id: 'bob@1,1' }])).toBe(false);
        expect(onlyCrushers([])).toBe(false);
    });
});
