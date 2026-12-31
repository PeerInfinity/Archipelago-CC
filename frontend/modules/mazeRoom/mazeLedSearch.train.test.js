/** The two levels that `mazeLedSearch.slow.test.js` asks with a limit, in full: every question, with everything held, with the items only, and with nothing. */
import { expect, it } from 'vitest';
import { HOLDS, questions, wrong } from './mazeLedSearch.testkit.js';

it.each(['level_16', 'level_40'].flatMap((level) => Object.keys(HOLDS).map((hold) => [level, hold])))('%s, held: %s', (level, hold) => {
    const faults = [];
    let asked = 0;
    for (const q of questions(level, [hold])) {
        asked += 1;
        const fault = wrong(q);
        if (fault) faults.push(fault);
    }
    expect(faults).toEqual([]);
    expect(asked).toBeGreaterThan(0);
}, 600000);
