/**
 * The mana runs out in the middle of a maze Bot block (⚖ the maintainer 2026-12-26): with "Auto-restart when queue complete" on, the
 * queue goes on by itself after the new loop; off, it stays stopped. In both views, for a queued move and for Explore.
 */
import { afterEach, expect, it } from 'vitest';
import { ON, both, closeRigs, plain } from './loopModeRig.testkit.js';

afterEach(closeRigs);

/** The pool pays four of the first room's steps; from the new loop on it is full. */
const runsOut = (path, auto) => async (r) => {
    if (path.some((q) => q.explore)) r.p.fogEnabled = true;
    r.ls.setAutoRestartQueue(auto);
    r.queue(path, 'bot', { mana: 30 });
    for (let i = 0; i < 400 && !r.log.includes('NEW LOOP'); i++) await r.run(16);
    r.setMana(1e6);
    if (auto) r.ls.setAutoRestartQueue(false); // so the queue ends at its end
    await r.run(14000);
};

it.each([
    ['a move', ON],
    ['Explore, then a move', [{ explore: 'A' }, ['A', 'B']]],
])('%s, Auto-restart on: the queue goes on to its end, in both views', async (_name, path) => {
    for (const { way, end, errors } of await both(plain, runsOut(path, true))) {
        const at = way.indexOf('NEW LOOP'), moves = way.slice(at + 1).filter((l) => l.startsWith('MOVE') && !l.includes('reset'));
        expect(at).toBeGreaterThan(0);
        expect(moves).toEqual(path.filter(Array.isArray).map(([a, b]) => `MOVE ${a}>${b}`));
        expect([way.filter((l) => l === 'NEW LOOP').length, end[5], errors]).toEqual([1, 'completed', []]);
    }
});

it.each([
    ['a move', ON],
    ['Explore, then a move', [{ explore: 'A' }, ['A', 'B']]],
])('%s, Auto-restart off: the queue stays stopped at the start, in both views', async (_name, path) => {
    for (const { way, end } of await both(plain, runsOut(path, false))) {
        expect(way.slice(way.indexOf('NEW LOOP') + 1).filter((l) => !l.includes('reset'))).toEqual([]);
        expect([end[0], end[5]]).toEqual(['A', 'idle']);
    }
});
