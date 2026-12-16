/**
 * AN-UNITS-1: a substrate's `loopSupport.pool()` may name its own printer of an amount (`amount(n)`); poolName passes
 * it through and the Resources panel / queue texts use it. Without one, every text is the old "<n> <unit>" / "<n> mana".
 */
import { describe, it, expect } from 'vitest';
import { poolOfWorld, poolAmount, queueProgressText, DEFAULT_POOL } from './poolName.js';
import { describeGives } from './resourcesPanel.js';

const regOf = (pool) => new Map([['s', { label: 'S', loopSupport: { pool } }]]);

describe('poolName: the substrate\'s own amount printer, passed through', () => {
    it('passes `amount` through poolOfWorld, and only a function', () => {
        const amount = (n) => `${n * 30} min`;
        expect(poolOfWorld(['s'], regOf(() => ({ name: 'Time', unit: 'h', amount }))).amount).toBe(amount);
        expect(poolOfWorld(['s'], regOf(() => ({ name: 'Time', unit: 'h', amount: 'x' })))).toEqual({ name: 'Time', unit: 'h' });
        expect(poolOfWorld(['s'], regOf(() => ({ name: 'Time', unit: 'h' })))).toEqual({ name: 'Time', unit: 'h' });
    });
    it('poolAmount and describeGives print with it', () => {
        const pool = { name: 'Time', unit: 'h', amount: (n) => (n === 1 ? '30 min' : `${n / 2} h`) };
        expect(poolAmount(1, pool)).toBe('30 min');
        expect(describeGives({ mana: 2 }, undefined, pool)).toBe('+1 h');
    });
    it('without it — or when it throws or answers nothing — the old forms', () => {
        expect(poolAmount(3, { name: 'Time', unit: 'h' })).toBe('3 h');
        expect(poolAmount(3, DEFAULT_POOL)).toBe('3 mana');
        expect(poolAmount(3, { name: 'Time', unit: 'h', amount: () => { throw new Error('no'); } })).toBe('3 h');
        expect(poolAmount(3, { name: 'Focus', unit: '', amount: () => '' })).toBe('3 focus');
    });
});

describe('queueProgressText (AN-PROGRESS-1): the queue row\'s "Progress: <done> of <total>"', () => {
    // A clock of 30 minutes a unit, as the ActionNodes hook hands it (AN-FRACPROGRESS-1: a minute a step, "0 min" at zero).
    const clock30 = (n) => { const m = Math.round(n * 30); const h = Math.floor(m / 60); const r = m % 60; return r === 0 ? `${h} h` : h ? `${h} h ${r} min` : `${r} min`; };
    const half = { name: 'Time', unit: 'h', amount: clock30, progressSteps: 30, progressZero: '0 min' };
    it('a pool with a unit prints both numbers through its amount', () => {
        expect(queueProgressText(1, 2, half)).toBe('Progress: 30 min of 1 h');
        expect(queueProgressText(1, 2, { name: 'Time', unit: 'h' })).toBe('Progress: 1 h of 2 h');
    });
    // AN-FRACPROGRESS-1 (⚖ the maintainer 2026-12-09, "Every Loops world, no switch"): the bare count is to the TENTH (1.7 was "1").
    it('no unit (the default pool, a named one): the bare count, to the tenth', () => {
        expect(queueProgressText(1.7, 2, DEFAULT_POOL)).toBe('Progress: 1.7 of 2 mana');
        expect(queueProgressText(0, 2.25, { name: 'Focus', unit: '', amount: () => 'NEVER' })).toBe('Progress: 0 of NEVER');
        expect(queueProgressText(3, 4, { name: 'Focus', unit: '' })).toBe('Progress: 3 of 4 focus');
        // AN-PROGRESS-2: a hair under a whole step (the (progress / 100) × cost round trip of 1 of 3) counts as that
        // step; a step genuinely part-done still floors down.
        expect(queueProgressText(0.9999999999999998, 3, DEFAULT_POOL)).toBe('Progress: 1 of 3 mana');
        expect(queueProgressText(0.9999999999999998, 3, half)).toBe('Progress: 30 min of 1 h 30 min');
        expect(queueProgressText(0.999, 3, DEFAULT_POOL)).toBe('Progress: 0.9 of 3 mana');
        expect(queueProgressText(0.5, 3, half)).toBe('Progress: 15 min of 1 h 30 min');
        expect(queueProgressText(0, 3, half)).toBe('Progress: 0 min of 1 h 30 min');
    });
    it('a hook that throws: the old "<n> <unit>" for both', () => {
        expect(queueProgressText(1, 2, { name: 'Time', unit: 'h', amount: () => { throw new Error('no'); } })).toBe('Progress: 1 h of 2 h');
    });
});
