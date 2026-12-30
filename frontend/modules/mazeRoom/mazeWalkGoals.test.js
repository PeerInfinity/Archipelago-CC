/** Where a walk goes for a queue entry (`mazeWalkGoals.js`), and that the maze panel answers by it. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { createState, sharedWorldOwnerAt, step } from './mazeRoomEngine.js';
import { check, HELD, move, run, visit, worldOf } from './mazeWalkForecast.testkit.js';
import { cellOfPlace, cellsOutside, checkBehindMove, cheapestSavedExit, exitsTo, nearestExit, wayTowardsCheck } from './mazeWalkGoals.js';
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

describe('towards the check behind a move', () => {
    const CHECK = { type: 'locationCheck', sourceRegion: 'P', locationName: 'c' };
    it('only a location of that part, not checked yet, as the very next entry', () => {
        expect(checkBehindMove(CHECK, 'P', new Set())).toBe('c');
        for (const [next, region, checked] of [[CHECK, 'Q', []], [CHECK, 'P', ['c']], [{ ...CHECK, type: 'customAction' }, 'P', []], [null, 'P', []], [undefined, 'P', []]]) {
            expect(checkBehindMove(next, region, new Set(checked))).toBeNull();
        }
    });
    it('no way there, a guess, a place the level does not have, a step the engine refuses: null; and the way ends with its first step into the part', () => {
        const chest = 'Level 067 - Boss Key 4', part = PARTS.find((r) => regions[r].locations.some((l) => l.name === chest)), world = worldOf(part), state = createState(world);
        const by = (plan, name = chest) => wayTowardsCheck(world, state, part, name, plan);
        expect([by(() => null), by(() => ({ inputs: ['N'], capped: true })), by(() => { throw new Error('asked'); }, 'nowhere')]).toEqual([null, null, null]);
        const blocked = ['N', 'E', 'S', 'W'].find((d) => !step(world, state, d));
        if (blocked) expect(by(() => ({ inputs: [blocked] }))).toBeNull();
        const { x, y } = state.player_pos, free = ['N', 'E', 'S', 'W'].find((d) => step(world, state, d)), to = step(world, state, free).player_pos;
        const own = sharedWorldOwnerAt(world, to.x, to.y);
        // a wait on a cell of the part is no step into it
        expect(wayTowardsCheck(world, state, own, chest, () => ({ inputs: ['WAIT', free, free] }))).toEqual({ ...to, inputs: ['WAIT', free] });
        expect([x, y]).not.toEqual([to.x, to.y]);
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
    let compared = 0, led = 0;
    const fell = [];
    for (const region of PARTS) {
        const door = doorInto(region);
        if (!door) continue;
        await R.enter(door.sourceRegion);
        R.move(door);
        await R.run(100);
        if (R.gs.getCurrentRegion() !== region) { fell.push(region); continue; } // on at once: there is no visit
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
        // into another part, towards each check there
        for (const { destinationRegion: part } of entries) {
            for (const { name } of worldOf(region).sharedWorld?.regions.includes(part) ? regions[part].locations : []) {
                const rows = [move(region, part), check(name)], to = R.p._resolveLoopsActionTarget(...rows);
                const [towards, alone] = [rows, rows.slice(0, 1)].map((e) => run(visit(door, region, e)).rows[0]?.length);
                expect([region, name, towards]).toEqual([region, name, to?.inputs?.length ?? alone]);
                if (to?.inputs) led += 1;
            }
        }
    }
    expect([compared > 100, led > 5, fell.length < 5]).toEqual([true, true, true]);
}, 60000);
