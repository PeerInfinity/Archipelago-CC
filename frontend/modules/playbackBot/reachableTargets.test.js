import { describe, it, expect } from 'vitest';
import { isAutoCollectedEvent, nearestReachable } from './reachableTargets.js';

const EXITS = { Menu: ['Hall'], Hall: ['Menu', 'Cave', 'Tower'], Cave: ['Deep'], Tower: [], Deep: [] };
const exitsOf = (r) => (EXITS[r] ?? []).map((to) => ({ name: `${r} to ${to}`, to }));
const at = (name, region) => ({ name, region });
const pick = (locations, extra = {}) => nearestReachable({ startRegion: 'Menu', locations, exitsOf, ...extra })?.locationName ?? null;

describe('nearestReachable', () => {
    it('takes the fewest region changes from the start, whatever the listed order', () => {
        expect(pick([at('deep', 'Deep'), at('tower', 'Tower'), at('hall', 'Hall')])).toBe('hall');
        expect(pick([at('deep', 'Deep'), at('tower', 'Tower')])).toBe('tower');
    });

    it('breaks a tie by the listed order', () => {
        expect(pick([at('tower', 'Tower'), at('cave', 'Cave')])).toBe('tower');
        expect(pick([at('cave', 'Cave'), at('tower', 'Tower')])).toBe('cave');
    });

    it('keeps the goal for last, however near', () => {
        const isGoal = (n) => n === 'goal';
        expect(pick([at('goal', 'Menu'), at('deep', 'Deep')], { isGoal })).toBe('deep');
        expect(pick([at('goal', 'Menu')], { isGoal })).toBe('goal');
    });

    it('names a location no exit leads to only when nothing has a route', () => {
        expect(pick([at('island', 'Island'), at('deep', 'Deep')])).toBe('deep');
        expect(nearestReachable({ startRegion: 'Menu', locations: [at('island', 'Island')], exitsOf }))
            .toEqual({ locationName: 'island', regionName: 'Island' });
    });

    it('answers null for nothing', () => {
        expect(pick([])).toBeNull();
    });
});

describe('isAutoCollectedEvent', () => {
    const items = new Map([['Boss Defeated', { event: true }], ['Coin', { event: false }]]);

    it('reads the item\'s event flag, not a missing id', () => {
        expect(isAutoCollectedEvent({ id: null, item: { name: 'Boss Defeated' } }, items)).toBe(true);
        expect(isAutoCollectedEvent({ id: null, item: { name: 'Coin' } }, items)).toBe(false);
        expect(isAutoCollectedEvent({ id: 3 }, items)).toBe(false);
    });

    it('leaves an event the player checks to the player', () => {
        expect(isAutoCollectedEvent({ event_kind: 'goal', item: { name: 'Boss Defeated' } }, items)).toBe(false);
    });
});
