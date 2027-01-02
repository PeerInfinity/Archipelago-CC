/**
 * The Bot's walk to an exit (`planToExit`) in the committed Seedling playthrough maze, every level where walks are planned over states:
 * where the plain search finds the exit it is the same walk. The two levels with by far the most states: `mazeExitLedSearch.train.test.js`.
 */
import { expect, it } from 'vitest';
import { exitWalks, wrongExitWalk } from './mazeExitLedSearch.testkit.js';
import { HOLDS, LEVELS } from './mazeLedSearch.testkit.js';

it.each(LEVELS.filter((l) => !['level_16', 'level_40'].includes(l)))('%s', (level) => {
    const faults = Object.keys(HOLDS).flatMap((hold) => [...exitWalks(level, hold)]).map((w) => wrongExitWalk(w)).filter(Boolean);
    expect(faults).toEqual([]);
}, 300000);
