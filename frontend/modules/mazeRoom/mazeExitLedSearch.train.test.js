/** The two levels that `mazeExitLedSearch.slow.test.js` leaves out. With items held, exits are found there that the plain search gives up on. */
import { expect, it } from 'vitest';
import { EXIT_WALK_STATES, planToExit, stateWalkPlanner } from './mazeAutopather.js';
import { exitWalks, wrongExitWalk } from './mazeExitLedSearch.testkit.js';
import { HOLDS } from './mazeLedSearch.testkit.js';

it.each(['level_16', 'level_40'].flatMap((level) => Object.keys(HOLDS).map((hold) => [level, hold])))('%s, held: %s', (level, hold) => {
    const walks = [...exitWalks(level, hold)];
    expect(walks.map((w) => wrongExitWalk(w)).filter(Boolean)).toEqual([]);
    const more = walks.filter(({ world, state, named, opts }) => planToExit(world, state, named, [], opts)
        && !stateWalkPlanner(world, state, { ...opts, cap: EXIT_WALK_STATES })({ kind: 'tile', x: named.x, y: named.y }));
    expect(more.length > 0).toBe(hold !== 'none');
}, 600000);
