/**
 * AN-FRACPROGRESS-1 (⚖ the maintainer 2026-12-09: "Every Loops world, no switch", "Every minute", "'0 min' on all clock
 * worlds"): the Loops panel's "Progress: <done> of <total>" line shows the amount done below a whole unit in every
 * Loops world — to the MINUTE in a clocked world (the step from the world's own `clock.minutesPerUnit`; "24 min of 1 h"),
 * to the TENTH in any other ("1.4 of 3 mana", the default "Mana" pool of every other substrate included) — and nothing
 * done in a clocked world reads "0 min". Always a floor after AN-PROGRESS-2's lift: never the full total early.
 *
 * Each row reads the pool through the real registry hook (`loadedWorldPool`), as the app's two call sites do. No graph
 * or preset carries anything new: the step is derived at runtime.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadedWorldPool } from './fixtures/unitStrings.js';
import { committedActionPresets } from '../../../scripts/procgen/action-nodes-compile.mjs';
import { progressStepsOf, progressZeroOf } from './actionModel.js';
import { queueProgressText, poolOfWorld, DEFAULT_POOL, DONE_EPSILON, PROGRESS_STEPS_PER_UNIT } from '../resourceChannels/poolName.js';
import { proposedLinearFinalCost } from '../shared/procgen/xpFormulas.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const P = '1';
const presetOf = (graph) => join(REPO, committedActionPresets().find((r) => r.graph.endsWith(`/${graph}`)).out);
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

/** The amount done each line is handed for `soFar` of `cost`: the app's percent round trip (AN-PROGRESS-2). */
const roundTrip = (soFar, cost) => (((soFar / cost) * 100) / 100) * cost;
/** The line for each [soFar, cost], printed with the world's pool read through the registry hook. */
const linesOf = (rulesFile, pairs) => {
    const pool = loadedWorldPool(rulesFile);
    return pairs.map(([a, c]) => queueProgressText(a, c, pool));
};

describe('every committed world: the step comes from its own clock, nothing new in its data', () => {
    // The line restated apart from poolName.js: minutes floored after the lift, printed h / min, in a clocked world;
    // tenths floored after the lift, printed bare, in any other.
    const minutesText = (m) => { const h = Math.floor(m / 60); const r = m % 60; return r === 0 ? `${h} h` : h ? `${h} h ${r} min` : `${r} min`; };
    const restated = (soFar, cost, block) => {
        const mpu = block.pool?.unit ? block.clock?.minutesPerUnit : 0;
        if (mpu > 0) {
            const m = Math.floor((soFar + DONE_EPSILON) * mpu);
            return `Progress: ${m === 0 ? '0 min' : minutesText(m)} of ${minutesText(Math.round(parseFloat(cost.toFixed(1)) * mpu))}`;
        }
        const word = (block.pool?.name ?? 'Mana').toLowerCase();
        return `Progress: ${Math.floor((soFar + DONE_EPSILON) * 10) / 10} of ${parseFloat(cost.toFixed(1))} ${word}`;
    };
    const PAIRS = [[0, 1], [0.4, 1], [0.7, 1], [1 - 1e-8, 1], [1, 1], [roundTrip(1, 3), 3], [0.999, 3], [1.4, 3],
        [16.8, 42], [1.5, 2], [2.99, 3]];

    const roster = committedActionPresets();
    it('the roster is the committed presets (derived, not listed)', () => {
        expect(roster.length).toBeGreaterThan(0);
    });
    for (const { graph, out } of roster) {
        it(`${graph.split('/').pop()}`, () => {
            const block = readJson(join(REPO, out)).action_nodes[P];
            expect(Object.keys(block.pool ?? {}).sort(), 'no new pool field').toEqual(block.pool ? (block.pool.unit ? ['name', 'unit'] : ['name']) : []);
            const clocked = Boolean(block.pool?.unit && block.clock?.minutesPerUnit > 0);
            const pool = loadedWorldPool(join(REPO, out));
            expect(pool.progressSteps).toBe(clocked ? block.clock.minutesPerUnit : undefined);
            expect(pool.progressZero).toBe(clocked ? '0 min' : undefined);
            for (const [a, c] of PAIRS) expect(queueProgressText(a, c, pool), `${a} of ${c}`).toBe(restated(a, c, block));
        });
    }
});

describe('the agreed form, per kind of pool', () => {
    it('60 min a unit (The Noon Bell): to the minute', () => {
        expect(linesOf(presetOf('noon-bell.json'), [[0.4, 1], [0.7, 1], [0.8, 2], [1.4, 2]])).toEqual([
            'Progress: 24 min of 1 h', 'Progress: 42 min of 1 h', 'Progress: 48 min of 2 h', 'Progress: 1 h 24 min of 2 h',
        ]);
    });
    it('30 min a unit (Count at Ten): to the minute', () => {
        expect(linesOf(presetOf('count-at-ten.json'), [[0.4, 1], [1.5, 3]])).toEqual(['Progress: 12 min of 30 min', 'Progress: 45 min of 1 h 30 min']);
    });
    it('a mana world (example-village): one decimal; a whole number prints bare, like the total', () => {
        expect(linesOf(presetOf('example-village.json'), [[16.8, 42], [0.5, 3], [0.35, 3], [2, 3], [8.6, 20]])).toEqual([
            'Progress: 16.8 of 42 mana', 'Progress: 0.5 of 3 mana', 'Progress: 0.3 of 3 mana', 'Progress: 2 of 3 mana',
            'Progress: 8.6 of 20 mana',
        ]);
    });
    it('the default "Mana" pool of every other substrate (no pool hook answers): tenths', () => {
        const pool = poolOfWorld([], new Map());
        expect(pool).toEqual(DEFAULT_POOL);
        expect(PROGRESS_STEPS_PER_UNIT).toBe(10);
        expect([[1.4, 3], [0, 7], [roundTrip(1, 3), 3], [49.99, 50]].map(([a, c]) => queueProgressText(a, c, pool))).toEqual([
            'Progress: 1.4 of 3 mana', 'Progress: 0 of 7 mana', 'Progress: 1 of 3 mana', 'Progress: 49.9 of 50 mana',
        ]);
    });
});

describe('never the full total before the end; the residue prints as the whole step', () => {
    // "Before the end" is anything more than DONE_EPSILON (1e-9 of a unit, ~6e-8 min) short of it: `cost - 1e-8` is the
    // last tick; `cost - 1e-10` is the end's own float residue and prints the total.
    it('the residue inputs really land under their step (else the rows prove nothing)', () => {
        expect(roundTrip(1, 3)).toBeLessThan(1);
        expect(roundTrip(0.5, 3) * 10).toBeLessThan(5);
        expect(roundTrip(89 / 30, 3) * 30).toBeLessThan(89);
        expect(1e-8).toBeGreaterThan(DONE_EPSILON);
        expect(1e-10).toBeLessThan(DONE_EPSILON);
    });
    it('60 min a unit: the last tick "59 min of 1 h"; the end "1 h of 1 h"; 1 of 3 → "1 h of 3 h"', () => {
        expect(linesOf(presetOf('noon-bell.json'), [[1 - 1e-8, 1], [0.9999, 1], [1 - 1e-10, 1], [1, 1], [roundTrip(1, 3), 3], [3 - 1e-8, 3]])).toEqual([
            'Progress: 59 min of 1 h', 'Progress: 59 min of 1 h', 'Progress: 1 h of 1 h', 'Progress: 1 h of 1 h',
            'Progress: 1 h of 3 h', 'Progress: 2 h 59 min of 3 h',
        ]);
    });
    it('30 min a unit: the last tick "29 min of 30 min"; the end "30 min of 30 min"', () => {
        expect(linesOf(presetOf('count-at-ten.json'), [[1 - 1e-8, 1], [1 - 1e-10, 1], [1, 1], [roundTrip(89 / 30, 3), 3], [roundTrip(1, 3), 3]])).toEqual([
            'Progress: 29 min of 30 min', 'Progress: 30 min of 30 min', 'Progress: 30 min of 30 min',
            'Progress: 1 h 29 min of 1 h 30 min', 'Progress: 30 min of 1 h 30 min',
        ]);
    });
    it('unit-less: the last tick "2.9 of 3 mana"; the end "3 of 3 mana"; 1 of 3 → "1", never "0.9" or "1.0"', () => {
        expect(linesOf(presetOf('example-village.json'), [[3 - 1e-8, 3], [2.99, 3], [3 - 1e-10, 3], [3, 3], [roundTrip(1, 3), 3], [roundTrip(0.5, 3), 3], [0.999, 3]])).toEqual([
            'Progress: 2.9 of 3 mana', 'Progress: 2.9 of 3 mana', 'Progress: 3 of 3 mana', 'Progress: 3 of 3 mana',
            'Progress: 1 of 3 mana', 'Progress: 0.5 of 3 mana', 'Progress: 0.9 of 3 mana',
        ]);
    });
});

describe('"0 min" for nothing done, on every clocked pool', () => {
    it('clocked: "0 min of 1 h" / "0 min of 30 min", until the first minute', () => {
        expect(linesOf(presetOf('noon-bell.json'), [[0, 1], [0.01, 1], [1 / 60, 1]])).toEqual([
            'Progress: 0 min of 1 h', 'Progress: 0 min of 1 h', 'Progress: 1 min of 1 h',
        ]);
        expect(linesOf(presetOf('count-at-ten.json'), [[0, 1]])).toEqual(['Progress: 0 min of 30 min']);
    });
    it('unit-less: zero is the bare "0"', () => {
        expect(linesOf(presetOf('example-village.json'), [[0, 3], [0.05, 3]])).toEqual(['Progress: 0 of 3 mana', 'Progress: 0 of 3 mana']);
    });
    it('a pool with a unit but no clock keeps "0 <unit>"', () => {
        expect(queueProgressText(0, 2, { name: 'Time', unit: 'h' })).toBe('Progress: 0 h of 2 h');
    });
});

describe('progressStepsOf / progressZeroOf: from the world\'s own clock', () => {
    const clock = (m) => ({ start: '09:00', minutesPerUnit: m });
    it('clocked (a clock and a pool unit): minutesPerUnit steps, "0 min"', () => {
        for (const m of [60, 30]) {
            expect(progressStepsOf({ pool: { name: 'Time', unit: 'h' }, clock: clock(m) })).toBe(m);
            expect(progressZeroOf({ pool: { name: 'Time', unit: 'h' }, clock: clock(m) })).toBe('0 min');
        }
    });
    it('any other world: null (the line\'s tenth, the old zero)', () => {
        for (const model of [null, { pool: null, clock: clock(60) }, { pool: { name: 'Time' }, clock: clock(60) }, { pool: { name: 'Time', unit: 'h' }, clock: null }]) {
            expect(progressStepsOf(model), JSON.stringify(model)).toBeNull();
            expect(progressZeroOf(model), JSON.stringify(model)).toBeNull();
        }
    });
});

describe('a cost between tenths (the region-XP discount): the line ends at "<total> of <total>", never earlier', () => {
    const c3 = proposedLinearFinalCost(3, 1);   // 2.857…: its total prints rounded UP, "2.9"
    const c10 = proposedLinearFinalCost(10, 1); // 9.523…: its total prints rounded DOWN, "9.5"
    it('the costs really are between tenths, one rounding each way (else the rows prove nothing)', () => {
        expect(c3).toBeCloseTo(2.857, 3);
        expect(c10).toBeCloseTo(9.524, 3);
        expect(parseFloat(c3.toFixed(1))).toBeGreaterThan(c3);
        expect(parseFloat(c10.toFixed(1))).toBeLessThan(c10);
    });
    it('(a) rounded up: the last tick "2.8 of 2.9 mana", the end "2.9 of 2.9 mana" (the floor alone never got there)', () => {
        expect(linesOf(presetOf('example-village.json'), [[c3 - 1e-8, c3], [2.85, c3], [c3, c3], [roundTrip(c3, c3), c3]])).toEqual([
            'Progress: 2.8 of 2.9 mana', 'Progress: 2.8 of 2.9 mana', 'Progress: 2.9 of 2.9 mana', 'Progress: 2.9 of 2.9 mana',
        ]);
    });
    it('(b) rounded down: "9.4 of 9.5 mana" up to the end (the floor alone read "9.5 of 9.5" early), the end "9.5 of 9.5 mana"', () => {
        expect(linesOf(presetOf('example-village.json'), [[9.3, c10], [9.49, c10], [9.5, c10], [c10 - 1e-8, c10], [c10, c10]])).toEqual([
            'Progress: 9.3 of 9.5 mana', 'Progress: 9.4 of 9.5 mana', 'Progress: 9.4 of 9.5 mana', 'Progress: 9.4 of 9.5 mana',
            'Progress: 9.5 of 9.5 mana',
        ]);
    });
    // ⚖ the maintainer 2026-12-09 ("Hold under, then show total"): the same clamp at a clocked pool's minute step. A cost the
    // one-decimal total rounds (1.04 h → "1 h", 0.96 h → "1 h"; 1.04 half hours → "30 min") is a fixture cost: no
    // committed clocked world discounts (their regions' xpEffect is "none").
    it('clocked, 60 min a unit: "59 min of 1 h" up to the end of a 1.04 h cost, "57 min" for 0.96 h; the end "1 h of 1 h"', () => {
        expect(linesOf(presetOf('noon-bell.json'), [[1, 1.04], [1.03, 1.04], [1.04, 1.04], [0.96 - 1e-8, 0.96], [0.96, 0.96]])).toEqual([
            'Progress: 59 min of 1 h', 'Progress: 59 min of 1 h', 'Progress: 1 h of 1 h', 'Progress: 57 min of 1 h', 'Progress: 1 h of 1 h',
        ]);
    });
    it('clocked, 30 min a unit: "29 min of 30 min" up to the end of a 1.04-unit cost; the end "30 min of 30 min"', () => {
        expect(linesOf(presetOf('count-at-ten.json'), [[1, 1.04], [1.04 - 1e-8, 1.04], [1.04, 1.04]])).toEqual([
            'Progress: 29 min of 30 min', 'Progress: 29 min of 30 min', 'Progress: 30 min of 30 min',
        ]);
    });
    it('every XP-discounted cost of bases 3–100 at levels 0–10: the total text only at the end, at every 0.1% of the way', () => {
        const pool = DEFAULT_POOL;
        let checked = 0;
        for (const base of [3, 5, 10, 13, 42, 50, 100]) {
            for (let level = 0; level <= 10; level++) {
                const cost = proposedLinearFinalCost(base, level);
                const totalText = queueProgressText(cost, cost, pool).replace(/^Progress: /, '');
                expect(totalText, `${base} L${level}`).toMatch(/^(\S+) of \1 mana$/);
                for (let pm = 0; pm < 1000; pm++) {
                    const soFar = ((pm / 10) / 100) * cost; // the app's percent round trip
                    const [done, total] = queueProgressText(soFar, cost, pool).replace(/^Progress: /, '').split(' of ');
                    expect(done === total.replace(/ mana$/, '') && cost > 0, `${base} L${level} at ${pm / 10}%`).toBe(false);
                    checked++;
                }
            }
        }
        expect(checked).toBe(7 * 11 * 1000);
    });
});

describe('every committed STORED cost is a whole tenth (the runtime XP discount is not: see above)', () => {
    const tenth = (n) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-9;
    it('loop_costs of every committed preset, and every ActionNodes graph\'s node times', () => {
        const presets = join(REPO, 'frontend/presets');
        let count = 0;
        for (const game of readdirSync(presets, { withFileTypes: true }).filter((d) => d.isDirectory())) {
            for (const seed of readdirSync(join(presets, game.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
                const f = join(presets, game.name, seed.name, `${seed.name}_rules.json`);
                if (!existsSync(f)) continue;
                const rules = readJson(f);
                for (const block of Object.values(rules.loop_costs ?? {})) {
                    for (const [rn, reg] of Object.entries(block?.regions ?? {})) {
                        const nums = [reg.moveCost, ...Object.values(reg.actions ?? {}), ...Object.values(reg.locations ?? {})]
                            .map((v) => (typeof v === 'object' && v !== null ? v.cost : v)).filter((v) => typeof v === 'number');
                        for (const n of nums) { expect(tenth(n), `${game.name} ${rn} ${n}`).toBe(true); count++; }
                    }
                }
            }
        }
        for (const { graph } of committedActionPresets()) {
            const g = readJson(join(REPO, graph));
            for (const node of Array.isArray(g.nodes) ? g.nodes : Object.values(g.nodes)) {
                if (typeof node.time === 'number') { expect(tenth(node.time), `${graph} ${node.id}`).toBe(true); count++; }
            }
        }
        expect(count).toBeGreaterThan(100);
    });
});
