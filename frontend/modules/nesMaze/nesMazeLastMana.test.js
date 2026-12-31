/**
 * nes-maze-rom S24 (⚖ the maintainer 2026-12-23 105c8f91): the step that takes the last mana, in the NES view and in the JS view: the same
 * step, the same check still given, the same exit or crossing lost, the same new loop. The walks of `loopModeRig.testkit.js`.
 *
 * Mutants, each red here: a move told although its step began a new loop; the walker's list of done checks marked for a step by
 * hand. (That a new loop ends the old loop's walk: mazeNewLoop.test.js.)
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { both, byHand, byQueue, closeRigs, HAND, keepRowsInsideLevels, ON, paid, plain, QUEUES, seq } from './loopModeRig.testkit.js';

keepRowsInsideLevels();

afterEach(closeRigs);

/** The pools that end on each step of a walk, in order. */
const poolsOf = (o) => { let sum = 0; return [...new Set(paid(o).map((l) => (sum += Number(l.split(' ')[1]))))]; };

/** The pool ends on each step in turn: a tile, a check, an exit, a crossing, a crossing with a check, a crossing with an exit. */
describe('the last mana, on each step of a walk', () => {
    const HANDS = ['a check, a bump, a wait, an exit', 'an exit with a check on it', 'an opening, a push, a check and an exit in one step', 'the same in a step over a line',
        'over a line onto a check, back, a turn'];
    it.each(HANDS)('by hand: %s', async (n) => {
        const [rules, inputs, path] = HAND[n];
        const [js] = await both(rules, byHand(inputs, path));
        for (const mana of poolsOf(js)) {
            const [a, b] = await both(rules, byHand(inputs, path, mana));
            expect([mana, b]).toEqual([mana, a]);
            expect(a.way).toContain('NEW LOOP');
        }
    }, 60000);
    it.each(['a check, then the way on', 'an exit with a check on it', 'a check over the line, then an exit', 'an opening, a check and an exit in one step'])('a Bot block: %s', async (n) => {
        const [rules, path] = QUEUES[n];
        const [js] = await both(rules, byQueue(path));
        const pools = poolsOf(js);
        // three more loops of a queue that never gets on say no more than the first
        for (const mana of pools) {
            const [a, b] = await both(rules, byQueue(path, mana, 4500));
            expect([mana, b]).toEqual([mana, a]);
            expect(a.way).toContain('NEW LOOP');
        }
    }, 60000);
    it('with "no reset at zero mana" the walk goes on below zero', async () => {
        const [rules, inputs, path] = HAND['a check, a bump, a wait, an exit'];
        const [js, nes] = await both(rules, byHand(inputs, path, 20), { noReset: true });
        expect(nes).toEqual(js);
        expect([js.end[3] < 0, js.end[4]]).toEqual([true, 0]);
    });
    it('by hand onto a check: it counts, and the walker still has it among its targets, as in the JS view', async () => {
        const targets = [];
        await both(plain, async (r) => {
            r.queue(ON, 'manual', { mana: 25 });
            await r.run(400);
            for (const i of seq('N E E')) await r.key(i);
            await r.run(1500);
            expect([r.log.includes('NEW LOOP'), r.snap.checkedLocations]).toEqual([true, ['Spot in A']]);
            targets.push([[...r.p._visualizer._checkedLocations], r.p._visualizer._enumerateTargets().map((t) => t.name)]);
        });
        expect(targets[1]).toEqual(targets[0]);
        expect(targets[0][1]).toContain('Spot in A');
    });
});
