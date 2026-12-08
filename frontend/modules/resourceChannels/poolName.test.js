/**
 * AN-UNITS-1: a substrate's `loopSupport.pool()` may name its own printer of an amount (`amount(n)`); poolName passes
 * it through and the Resources panel / queue texts use it. Without one, every text is the old "<n> <unit>" / "<n> mana".
 */
import { describe, it, expect } from 'vitest';
import { poolOfWorld, poolAmount, DEFAULT_POOL } from './poolName.js';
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
