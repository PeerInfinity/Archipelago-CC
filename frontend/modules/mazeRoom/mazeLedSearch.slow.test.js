/**
 * The search that looks towards the goal (`guidedSearch`) against today's, in the committed Seedling playthrough maze: every question of
 * every level where walks are planned over states. The two levels with by far the most states are asked with a limit here, where only
 * today's answers count; in full in `mazeLedSearch.train.test.js`.
 */
import { expect, it } from 'vitest';
import { LEVELS, questions, wrong } from './mazeLedSearch.testkit.js';
import { WHOLE_WALK_STATES } from './mazeAutopather.js';

/** More than nine tenths of the time of all of them. */
const LONG = ['level_16', 'level_40'];

it('the levels', () => { expect([LEVELS.length > 20, LONG.every((l) => LEVELS.includes(l))]).toEqual([true, true]); });

it.each(LEVELS)('%s: the same walks, the same no', (level) => {
    const long = LONG.includes(level), faults = [];
    let asked = 0;
    for (const q of questions(level, long ? ['none'] : undefined)) {
        asked += 1;
        const fault = wrong(q, long ? WHOLE_WALK_STATES : undefined);
        if (fault) faults.push(fault);
    }
    expect(faults).toEqual([]);
    expect(asked).toBeGreaterThan(0);
}, 300000);
