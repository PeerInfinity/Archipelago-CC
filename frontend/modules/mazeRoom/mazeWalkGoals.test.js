/** Where a walk goes for a queue entry (`mazeWalkGoals.js`), and that the maze panel answers by it. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { sharedWorldOwnerAt } from './mazeRoomEngine.js';
import { check, HELD, move, run, visit, worldOf } from './mazeWalkForecast.testkit.js';
import { cellOfPlace, cellsOutside, cheapestSavedExit, exitsTo, nearestExit } from './mazeWalkGoals.js';
import { staticDataOf } from './botInMaze.testkit.js';
import { PARTS, doorInto, regions, rules } from './playthroughMaze.testkit.js';

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

describe('which exit', () => {
    const [A, B, C] = ['a', 'b', 'c'].map((exit_id) => ({ exit_id, targetRegion: 'R' }));
    const q = (departureExitId, manaAtEntry, manaMin, arrivalExitId = 'in') => ({ departureExitId, arrivalExitId, manaAtEntry, manaMin });
    it('of the saved queues with this way in, the exit of the cheapest; the first of equals; none, null', () => {
        expect(cheapestSavedExit([A, B, C], [q('a', 100, 40), q('b', 100, 70), q('b', 100, 10), q('c', 100, 95, 'elsewhere')], 'in')).toBe(B);
        expect(cheapestSavedExit([A, B], [q('b', 50, 20), q('a', 90, 60)], 'in')).toBe(A);
        expect(cheapestSavedExit([A, B], [q('b', 50), q('a', 90, 60)], 'in')).toBe(B); // nothing spent
        for (const queues of [[], [q(null, 9, 1)], [q('z', 9, 1)]]) expect(cheapestSavedExit([A, B], queues, 'in')).toBeNull();
    });
    it('the one with the shortest way; the first of equals; no way at all, null', () => {
        const ways = (...lengths) => [A, B, C].map((exit, i) => ({ exit, way: lengths[i] === null ? null : { length: lengths[i] } }));
        expect([ways(5, 3, 4), ways(null, 4, 4), ways(0, 1, 2)].map((w) => nearestExit(w).exit)).toEqual([B, B, A]);
        expect([nearestExit(ways(null, null, null)), nearestExit([])]).toEqual([null, null]);
    });
    it('every exit to a region, in the room\'s order', () => {
        const world = worldOf('level_84__r2c4');
        expect(exitsTo(world, 'level_85')).toEqual([...world.exits.values()].filter((e) => e.targetRegion === 'level_85'));
        expect(exitsTo(world, 'level_85').length).toBeGreaterThan(1);
    });
});

it('a place is its item\'s cell, or the obstacle whose event it is; a part\'s cells are its own', () => {
    for (const region of PARTS) {
        const world = worldOf(region);
        for (const [key, name] of world.itemLocationNames ?? []) expect(cellOfPlace(name, world)).toEqual({ x: +key.split(',')[0], y: +key.split(',')[1] });
        const outside = cellsOutside(world, region);
        for (const [x, y] of [[0, 0], [1, 1], [3, 5], [7, 7]]) expect(outside.has(`${x},${y}`)).toBe(sharedWorldOwnerAt(world, x, y) !== region);
    }
    const events = PARTS.flatMap((r) => regions[r].locations.filter((l) => l.event_kind === 'game_state').map((l) => cellOfPlace(l.name, worldOf(r))));
    expect([events.length > 0, events.some(Boolean), cellOfPlace('nowhere', worldOf(PARTS[0]))]).toEqual([true, true, null]);
});

it('the panel goes where the forecast goes, for every exit, part and check of the maze', async () => {
    const R = await makeRig(rules, { start: PARTS[0], held: HELD }), STATIC = staticDataOf(rules);
    vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
    const LONG = 'level_16'; // the panel looks for its exits without the forecast's limit: up to 18 s for one
    let compared = 0;
    for (const region of PARTS.filter((r) => !r.startsWith(LONG))) {
        const door = doorInto(region);
        if (!door) continue;
        await R.enter(door.sourceRegion);
        R.move(door);
        await R.run(100);
        const from = R.p.state.player_pos;
        const entries = [...new Set(regions[region].exits.map((e) => e.connected_region))].filter((r) => r !== 'Menu').map((to) => move(region, to))
            .concat(regions[region].locations.map((l) => check(l.name)));
        for (const entry of entries) {
            const to = R.p._resolveLoopsActionTarget(entry), { rows: [steps], end } = run(visit(door, region, [entry]));
            if (!steps) continue; // over the forecast's limit, or no way
            compared += 1;
            const name = entry.destinationRegion ?? entry.locationName;
            expect([region, name, !!to]).toEqual([region, name, true]);
            // on the goal already: an exit is left and entered again, and a neighbour can be the exit that is taken
            if (to.x !== from.x || to.y !== from.y) expect([region, name, end]).toEqual([region, name, { x: to.x, y: to.y }]);
        }
    }
    expect(compared).toBeGreaterThan(100);
}, 60000);
