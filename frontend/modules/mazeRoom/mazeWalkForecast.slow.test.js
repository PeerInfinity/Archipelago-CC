/**
 * `mazeWalkForecast` against the real panel on every route of the committed Seedling playthrough maze: the shortest way of regions from the
 * start to each check, in Bot blocks of the Loops queue, with every item held.
 *
 * A queue can stand still today where a step into a part of a level takes an exit there, and at a check with no way to it. Then what was
 * paid until there is compared; a queue that gets to its end is compared to the end, so a repair of the first needs no change here.
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, expect, it, vi } from 'vitest';
import { closeRigs, keepRowsInsideLevels } from '../nesMaze/loopModeRig.testkit.js';
import { NOT_PLANNED, plan, playedAndPlanned, routeTo } from './mazeWalkForecast.testkit.js';
import { regions } from './playthroughMaze.testkit.js';

keepRowsInsideLevels();

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });
const GOALS = Object.values(regions).flatMap((r) => r.locations ?? []).filter((l) => l.id != null && l.event_kind !== 'game_state' && routeTo(l.name)).map((l) => l.name);

it('the routes', () => { expect(GOALS.length).toBeGreaterThan(40); });

it.each(GOALS)('%s', async (goal) => {
    const entries = routeTo(goal), { played, planned, done } = await playedAndPlanned(entries);
    const gap = planned.indexOf(NOT_PLANNED), known = gap < 0 ? planned : planned.slice(0, gap);
    if (done && gap < 0) expect(played).toEqual(planned);
    else {
        const throughADoorway = plan(entries).some(({ steps }, i) => entries[i].type === 'regionMove' && steps?.length === 0);
        expect([throughADoorway || gap >= 0, played.length > 0]).toEqual([true, true]);
        expect(played.slice(0, known.length)).toEqual(known.slice(0, played.length));
        if (gap >= 0 && !throughADoorway) expect(played.length).toBeGreaterThanOrEqual(known.length);
    }
}, 60000);
