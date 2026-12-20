/**
 * hammerRungStallShare — the rung's stall search, sharing its stall prefix (`HAMMER_RUNG_STALL_SHARE`, ON by default since the speed-pit flip).
 *
 * The switch is a pure speed change: ON must give the SAME answer as OFF, byte for byte, with fewer walks. The rows:
 *   - the search's contract on a synthetic walk (the original loop, written out here, is the reference): the same
 *     `{fired, corner, stall, end, tried}` over every shape of end, and fewer walked ticks;
 *   - the state key is exact or absent;
 *   - the witness: F1c's residue-42 staging of `r9-solve-18` (escape and strike-ETA floor OFF by their switches, the
 *     question F1c asked), where the rung FIRES and a stall solves — the plan and its stall records are identical ON vs
 *     OFF, and ON walked fewer ticks; and the rebound residue, which the rung refuses, refuses in the same words.
 * The L40 chest request (seed 1 entry 19, 19:2) is the measured witness in the slice's report; it is not a row (its
 * capture lives in the history repo, and it runs minutes).
 *
 * ── THE MUTATION LIST (run during development, each row's catcher named) ──
 *   m1 a corner inside the shared stall answers the hold that met it, not the longer ones (`ticks > cut` → `>=`)
 *        -> the synthetic contract row red
 *   m2 a remembered corner is used past the tail's own horizon (`c >= limit` dropped)
 *        -> the synthetic contract row red
 *   m3 `exactStateKey` keys -0 as 0
 *        -> the key row red
 */
import { describe, expect, it } from 'vitest';

import { loadTape } from './fixtures/index.js';
import { atlasLevelSource } from './levelSource.js';
import { createRunForStaging, stagingFromTape } from './tapeRunner.js';
import { HAMMER_SAFETY, withHammerEscape, withStrikeEtaFloor } from './solverBot.js';
import { twoPassSolve } from './twoPassSolve.js';
import { SPINNER } from './spinner.js';
import {
    HAMMER_RUNG_STALL_SHARE, HAMMER_RUNG_STALL_SHARE_COUNTS, HAMMER_RUNG_STALL_SHARE_DEFAULT, exactStateKey,
    resetHammerRungStallShareCounts, stallShareSearch, withHammerRungStallShare,
} from './hammerRungStallShare.js';

/**
 * A synthetic preview walk with `previewPressApproach`'s shape: a state is an integer, a stall tick holds it (+0), a
 * walking tick moves it by `move(o)`; `end(o, st, stalling)` names a terminal end at a tick (or null). `ticks` counts
 * every tick the walk evaluated, `trail`/`known` behave as the real walk's.
 */
function syntheticWalk(world, count) {
    return ({ stall, limit, from = 0, st0, trail = null, known = null }) => {
        let st = st0;
        for (let o = from; o < limit; o += 1) {
            if (trail) trail[o] = st;
            if (known) { const c = known(o, st); if (c !== null) return { end: 'corner', at: c }; }
            count.ticks += 1;
            const stalling = stall && o >= stall.at && o < stall.at + stall.ticks;
            const e = world.end(o, st.v, stalling);
            if (e !== null) return { end: e, at: o };
            st = { v: stalling ? st.v : st.v + world.move(o, st.v) };
        }
        if (trail) trail[limit] = st; // as `previewPressApproach` does: the state the horizon was reached in
        return { end: 'horizon', at: limit };
    };
}

/** `hammerPhaseRung`'s own loop, verbatim in its order, as the reference. */
function referenceSearch({ walk, start, corner, rung }) {
    let tried = 0;
    for (let at = corner - 1; at >= 0; at -= rung.step) {
        for (let ticks = 1; ticks <= rung.maxTicks; ticks += 1) {
            tried += 1;
            const w = walk({ stall: { at, ticks }, limit: at + ticks + rung.horizon, from: at, st0: start(at) });
            if (w.end === 'corner') continue;
            return { fired: true, corner, stall: { at, ticks }, end: w.end, tried };
        }
    }
    return { fired: true, corner, stall: null, tried };
}

/** A deterministic small PRNG (mulberry32) for the world family. */
function prng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A world family: corners on a band of (tick, state), a few reach/lapse/unknown cells, walking converges on a wall. */
function worldOf(seed) {
    const r = prng(seed);
    const wall = 3 + Math.floor(r() * 6);
    const cells = new Map();
    for (let i = 0; i < 60; i += 1) {
        const o = Math.floor(r() * 40);
        const v = Math.floor(r() * (wall + 1));
        const kinds = ['corner', 'corner', 'corner', 'reach', 'lapse', 'unknown'];
        cells.set(`${o}|${v}`, kinds[Math.floor(r() * kinds.length)]);
    }
    const stallCorner = r() < 0.3 ? { o: Math.floor(r() * 20), v: null } : null;
    return {
        move: (o, v) => (v < wall ? 1 : 0),
        end: (o, v, stalling) => {
            if (stalling && stallCorner && o === stallCorner.o) return 'corner';
            return cells.get(`${o}|${v}`) ?? (o > 35 && v === wall && o % 7 === 0 ? 'corner' : null);
        },
    };
}

describe('HAMMER_RUNG_STALL_SHARE — the switch', () => {
    it('⛓ ON by default (the speed-pit flip), one name in the env channel, a with-wrapper that restores', async () => {
        expect(HAMMER_RUNG_STALL_SHARE_DEFAULT).toBe(true);
        expect(HAMMER_RUNG_STALL_SHARE.enabled).toBe(process.env.SEEDLING_HAMMER_RUNG_STALL_SHARE !== '0');
        const { SOLVER_ENV_NAMES } = await import('./solverEnvChannel.js');
        expect([...SOLVER_ENV_NAMES].filter((n) => n === 'SEEDLING_HAMMER_RUNG_STALL_SHARE')).toHaveLength(1);
        const was = HAMMER_RUNG_STALL_SHARE.enabled;
        expect(withHammerRungStallShare(!was, () => HAMMER_RUNG_STALL_SHARE.enabled)).toBe(!was);
        expect(HAMMER_RUNG_STALL_SHARE.enabled).toBe(was);
    });
});

describe('HAMMER_RUNG_STALL_SHARE — the search\'s contract (a synthetic walk, the original loop as reference)', () => {
    it('⛓⛓ over 400 worlds the answer is the reference\'s, field for field, `tried` included; and fewer ticks are walked', () => {
        const rung = { step: 1, maxTicks: 9, horizon: 10 };
        let refTicks = 0;
        let shareTicks = 0;
        const ends = new Set();
        for (let seed = 1; seed <= 400; seed += 1) {
            const world = worldOf(seed);
            const corner = 2 + (seed % 12);
            const start = (at) => ({ v: Math.min(at, 2) });
            const a = { ticks: 0 };
            const b = { ticks: 0 };
            const ref = referenceSearch({ walk: syntheticWalk(world, a), start, corner, rung });
            const got = stallShareSearch({ walk: syntheticWalk(world, b), start, corner, rung });
            expect(got, `world ${seed}`).toEqual(ref);
            ends.add(ref.stall === null ? 'none' : ref.end);
            refTicks += a.ticks;
            shareTicks += b.ticks;
        }
        // the family reaches every kind of answer the rung can give
        expect([...ends].sort()).toEqual(['horizon', 'lapse', 'none', 'reach', 'unknown']);
        expect(shareTicks).toBeLessThan(refTicks);
    });
});

describe('HAMMER_RUNG_STALL_SHARE — the state key is exact or absent', () => {
    it('⛓ -0, NaN, ±∞, undefined and a missing field are told apart; a symbol key counts; an instance gives no key', () => {
        const k = exactStateKey;
        expect(k({ x: 1, y: 2 })).toBe(k({ x: 1, y: 2 }));
        expect(k({ x: 0 })).not.toBe(k({ x: -0 }));
        expect(k({ x: NaN })).not.toBe(k({ x: null }));
        expect(k({ x: Infinity })).not.toBe(k({ x: -Infinity }));
        expect(k({ x: undefined })).not.toBe(k({}));
        expect(k({ x: 1, y: 2 })).not.toBe(k({ y: 2, x: 1 })); // field order: a miss, never a false hit
        expect(k({ x: 0.1 + 0.2 })).not.toBe(k({ x: 0.3 }));
        expect(k({ a: { b: [1, 2] } })).not.toBe(k({ a: { b: [1, 3] } }));
        const s1 = Symbol('damage');
        const s2 = Symbol('damage');
        expect(k({ x: 1, [s1]: { t: 1 } })).not.toBe(k({ x: 1, [s1]: { t: 2 } }));
        expect(k({ x: 1, [s1]: { t: 1 } })).not.toBe(k({ x: 1, [s2]: { t: 1 } }));
        expect(k({ x: 1, [s1]: { t: 1 } })).toBe(k({ x: 1, [s1]: { t: 1 } }));
        expect(k({ x: new (class P { constructor() { this.a = 1; } })() })).toBeNull();
        expect(k({ x: () => 1 })).toBeNull();
        const hidden = { x: 1 };
        Object.defineProperty(hidden, 'y', { value: 2, enumerable: false });
        expect(k(hidden)).toBeNull();
        expect(k({ m: new Map([[1, 2]]) })).not.toBe(k({ m: new Map([[1, 3]]) }));
    });
});

// ── the witness: F1c's r9-solve-18 staging, where the rung fires ──
const NAME = 'r9-solve-18';
const TAPE = loadTape(NAME);
const STAGING = stagingFromTape(TAPE);
const PERIOD = SPINNER.hammerPeriod;
const RESIDUE = ((STAGING.seam.time % PERIOD) + PERIOD) % PERIOD;
const shiftTo = (r) => ((((r - RESIDUE) % PERIOD) + PERIOD) % PERIOD) - PERIOD;
/** fidelityF1c's residues: 42 (a corner forms and a stall solves), 18 (a landing's rebound: the rung refuses). */
const WITNESS_RESIDUE = 42;
const REBOUND_RESIDUE = 18;
const TELEPORTER = { x: 176, y: 112 };

/** `twoPassSolve` as fidelityF1c asks it (escape and strike-ETA floor OFF by their switches): `{out, error}`. */
async function solveOffAt(shift) {
    const seam = { ...STAGING.seam, time: STAGING.seam.time + shift };
    const makeRun = (persistence) => createRunForStaging({ ...STAGING, seam, persistence, equips: [] }, atlasLevelSource());
    try {
        const r = await withStrikeEtaFloor(false, () => withHammerEscape(false, () => twoPassSolve({
            makeRun,
            goals: [{ kind: 'reach-exit', exit: TELEPORTER }],
            name: NAME,
            boot: STAGING.boot,
            persistence: STAGING.persistence.filter((c) => c.at === undefined),
            gameTick: async () => { throw new Error('no game oracle here'); },
        })));
        return { out: r.out, error: null };
    } catch (e) {
        return { out: null, error: { code: e.code ?? null, message: String(e.message) } };
    }
}

const stallsOf = (out) => (out.records ?? []).filter((r) => r.arm === 'press').flatMap((p) => p.phaseStalls ?? []);

describe('HAMMER_RUNG_STALL_SHARE — the witness (F1c\'s r9-solve-18 staging, escape and floor OFF)', () => {
    it('⛓⛓⛓ residue 42: the rung fires and a stall solves; ON the plan and its stall records are OFF\'s, byte for byte', async () => {
        const off = await withHammerRungStallShare(false, () => solveOffAt(shiftTo(WITNESS_RESIDUE)));
        resetHammerRungStallShareCounts();
        const on = await withHammerRungStallShare(true, () => solveOffAt(shiftTo(WITNESS_RESIDUE)));
        const counts = { ...HAMMER_RUNG_STALL_SHARE_COUNTS };
        expect(off.error).toBeNull();
        expect(on.error).toBeNull();
        expect(stallsOf(off.out).length).toBeGreaterThan(0);
        expect(JSON.stringify(on.out.perTick.map((k) => [...k]))).toBe(JSON.stringify(off.out.perTick.map((k) => [...k])));
        expect(stallsOf(on.out)).toEqual(stallsOf(off.out));
        expect(counts.asks).toBeGreaterThan(0);
        // ON never walked a hold the shared stall or a remembered corner answered
        expect(counts.skipped + counts.known).toBeGreaterThan(0);
    }, 300_000);

    it('⛓⛓ residue 18 (the rebound): the rung refuses, and ON refuses in OFF\'s words', async () => {
        const off = await withHammerRungStallShare(false, () => solveOffAt(shiftTo(REBOUND_RESIDUE)));
        resetHammerRungStallShareCounts();
        const on = await withHammerRungStallShare(true, () => solveOffAt(shiftTo(REBOUND_RESIDUE)));
        expect(off.error?.code).toBe(HAMMER_SAFETY);
        expect(off.error.message).toMatch(/HAMMER_PHASE_RUNG/);
        expect(on.error).toEqual(off.error);
        expect(HAMMER_RUNG_STALL_SHARE_COUNTS.asks).toBeGreaterThan(0);
    }, 300_000);
});
