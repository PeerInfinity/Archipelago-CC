import { describe, it, expect, beforeEach } from 'vitest';
import { createPlayClock } from './playClock.js';
import { PROFILES } from './physics.js';

describe('the Bounce play clock', () => {
    let said, clock;
    const steps = (n) => { for (let i = 0; i < n; i++) clock.step(); };
    beforeEach(() => {
        said = [];
        clock = createPlayClock((running, { gameSeconds }) => said.push([running, gameSeconds]));
    });

    it('says nothing before a visit; a visit begins at 0', () => {
        expect(said).toEqual([]);
        clock.start(60);
        expect(said).toEqual([[true, 0]]);
    });

    it.each(Object.entries(PROFILES).map(([id, p]) => [id, p.TICK_HZ ?? 60]))('profile %s: one report per whole second of its own %i steps', (_id, rate) => {
        clock.start(rate);
        steps(3 * rate - 1);
        expect(said).toEqual([[true, 0], [true, 1], [true, 2]]);
        steps(1);
        expect(said.at(-1)).toEqual([true, 3]);
    });

    it('stopped before a check with the part of a second played, running again at the next step', () => {
        clock.start(20);
        steps(30);
        said.length = 0;
        clock.settle();
        steps(2);
        expect(said).toEqual([[false, 1.5], [true, 1.55]]);
    });

    it('the next visit starts over', () => {
        clock.start(20);
        steps(50);
        clock.start(60);
        expect(said.at(-1)).toEqual([true, 0]);
        steps(60);
        expect(said.at(-1)).toEqual([true, 1]);
    });
});
