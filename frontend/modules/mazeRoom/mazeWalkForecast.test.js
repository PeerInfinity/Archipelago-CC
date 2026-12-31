/**
 * The walks of a level visit planned beforehand (⚖ the maintainer 2026-12-26, "Price every walk by its steps"), against the walks the
 * real panel makes and pays for in Bot blocks of the Loops queue. Every route of the maze: `mazeWalkForecast.slow.test.js`.
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { closeRigs, keepRowsInsideLevels } from '../nesMaze/loopModeRig.testkit.js';
import { allItems, regionOf } from './botInMaze.testkit.js';
import { SWORD, itemActionPicture } from './mazeItemActions.fixtures.js';
import { SLICE_STATES } from './mazeAutopather.js';
import { createWorld } from './mazeRoomEngine.js';
import { HELD, RULES, START, check, move, outer, plan, playedAndPlanned, roomsOf, routeTo, run, visit, worldOf, anyExit } from './mazeWalkForecast.testkit.js';
import { doorInto, regions, staysOnLanding } from './playthroughMaze.testkit.js';

keepRowsInsideLevels();

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

describe('the steps the queue pays for are the steps planned beforehand, each in its region and with its location', () => {
    it.each([
        ['Level 032 - Bob Boss', 'over other open checks, and through two parts of Level 12'], ['Level 012 - Witch', 'item actions, and a part of the level after another'],
        ['Level 038 - Chest', 'the long way round'], ['Level 064 - Ghostspear', 'the next level begins behind the exit that was taken'],
        ['Level 071 - Chest', 'and so does the one after the hole of nine exits'],
    ])('%s: %s', async (goal) => {
        const { played, planned, done } = await playedAndPlanned(routeTo(goal));
        expect(played).toEqual(planned);
        expect(done).toBe(true);
        expect(planned.length).toBeGreaterThan(50);
    }, 60000);
});

describe('without the moves between the parts of a level, as the queue is kept, the maze walks from part to part by itself', () => {
    it.each(['Level 032 - Bob Boss', 'Level 012 - Witch', 'Level 038 - Chest', 'Level 064 - Ghostspear', 'Level 071 - Chest'])('%s', async (goal) => {
        const all = routeTo(goal), kept = outer(all);
        expect(kept.length).toBeLessThan(all.length);
        const { played, planned, done } = await playedAndPlanned(kept, START);
        expect(done).toBe(true);
        expect(played).toEqual(planned);
        expect(planned.length).toBeGreaterThan(50);
    }, 60000);
});

describe('one visit', () => {
    const BOB = 'Level 032 - Bob Boss', L32 = regionOf(BOB), IN32 = doorInto(L32);
    const others = regions[L32].locations.map((l) => l.name).filter((n) => n !== BOB);

    it('names the location of every step onto one, open or not: who pays for it is the reader\'s question', () => {
        const { rows } = run(visit(IN32, L32, [check(BOB)]));
        const met = rows[0].map((s) => s.location).filter(Boolean);
        expect([met.at(-1), met.length > 1, met.slice(0, -1).every((n) => others.includes(n))]).toEqual([BOB, true, true]);
    });

    it('a later entry goes on from where the one before it ended, and a check stood on costs no step', () => {
        const chest = 'Level 038 - Chest', room = regionOf(chest), door = doorInto(room), out = regions[room].exits.map((e) => e.connected_region).find((r) => worldOf(r) !== worldOf(room));
        const n = (entries) => run(visit(door, room, entries)).rows.map((steps) => steps.length);
        const [there, again, back] = n([check(chest), check(chest), move(room, out)]), [straight] = n([move(room, out)]);
        expect([there > 5, again, back > straight]).toEqual([true, 0, true]);
    });

    it('a step into a part that takes an exit there leaves no step for the entry of that exit', () => {
        const part = 'level_93__r5c7', from = Object.keys(regions).find((r) => r !== part && worldOf(r) === worldOf(part) && regions[r].exits.some((e) => e.connected_region === part));
        const to = regions[part].exits.map((e) => e.connected_region).find((r) => worldOf(r) !== worldOf(part));
        const { rows: [into, out], exit } = run(visit(null, from, [move(from, part), move(part, to)]));
        expect([into.at(-1).region, out, exit.targetRegion]).toEqual([part, [], to]);
        const whole = run(visit(null, from, [anyExit(part, to)])); // as the queue has it, one row; with no exit named it goes part by part
        expect([whole.rows, whole.exit.targetRegion]).toEqual([[into], to]);
    });

    it('from an exit cell inside a part, an entry that leads elsewhere is an ordinary walk', () => {
        const part = 'level_93__r5c7', from = Object.keys(regions).find((r) => r !== part && worldOf(r) === worldOf(part) && regions[r].exits.some((e) => e.connected_region === part));
        const { rows: [into, back] } = run(visit(null, from, [move(from, part), move(part, from)]));
        expect([into.at(-1).region, back?.length > 0, back?.at(-1).region]).toEqual([part, true, from]);
    });

    it('nothing is touched or told: not the world, not the visit, no event', () => {
        const v = visit(IN32, L32, [check(BOB), move(L32, IN32.sourceRegion)], { checked: Object.freeze([]) });
        const text = (x) => JSON.stringify(x, (_, y) => (y instanceof Map ? [...y] : y instanceof Set ? [...y] : y)), before = [text(v.world), text(v.entries), text(v.inventory)];
        const publish = vi.spyOn(eventBus, 'publish');
        run(v);
        expect([text(v.world), text(v.entries), text(v.inventory), publish.mock.calls]).toEqual([...before, []]);
    });

    it('it stops after every search, so that the page can go on in between', () => {
        expect(run(visit(IN32, L32, [check(BOB)])).stops).toBe(1);
        expect(run(visit(IN32, L32, [check(BOB), move(L32, 'level_30__r8c13')])).stops).toBe(2);
        // the player stands on the middle of the nine; where it is a pit they have fallen on, and nothing is searched
        const many = 'level_84__r2c4', world = roomsOf(staysOnLanding(RULES, many)).get(many).world;
        const stops = (entry, more) => run(visit(doorInto(many), many, [entry], more)).stops;
        expect([stops(move(many, 'level_85')), stops(anyExit(many, 'level_85'))]).toEqual([0, 0]);
        expect(stops(move(many, 'level_85'), { world })).toBe(1);
        expect(stops(anyExit(many, 'level_85'), { world })).toBe([...worldOf(many).exits.values()].filter((e) => e.targetRegion === 'level_85').length);
    });

    it('and within a long one, after a few hundred states, also where it finds no way', () => {
        const into = (from, to, entry, more) => run(visit({ sourceRegion: from, targetRegion: to, exitName: move(from, to).exitUsed }, to, [entry], more));
        const found = into('level_17', 'level_16__r1c1', move('level_16__r1c9', 'level_17'));
        const none = into('level_42', 'level_40__r0c53', move('level_40__r35c20', 'level_39__r0c9'), { held: allItems({ events: false }) });
        expect([found.rows[0]?.length > 0, none.rows]).toEqual([true, [null]]);
        for (const { within } of [found, none]) expect(within).toBeGreaterThan(1000 / SLICE_STATES);
    });
});

describe('not planned', () => {
    const BOB = 'Level 032 - Bob Boss', L32 = regionOf(BOB), IN32 = doorInto(L32), OUT = move(L32, IN32.sourceRegion);
    const explore = { type: 'customAction', actionName: 'explore', sourceRegion: L32 };
    const made = (r) => r.rows.map((s) => s !== null);

    it('an Explore, and what follows it in the visit; what comes before it is', () => {
        const r = run(visit(IN32, L32, [check(BOB), explore, OUT]));
        expect([made(r), r.exit]).toEqual([[true, false, false], null]);
    });
    it('a goal with no walk to it with what is held now', () => {
        const goal = 'Level 067 - Boss Key 4', part = regionOf(goal), from = Object.keys(regions).find((r) => r !== part && regions[r].exits.some((e) => e.connected_region === part));
        // by the shortest way into its part the chest is out of reach: so where another entry comes between; the check next, and the move leads there
        expect(made(run(visit(null, from, [move(from, part), move(from, part), check(goal)])))).toEqual([true, true, false]);
        expect(made(run(visit(null, from, [move(from, part), check(goal)])))).toEqual([true, true]);
        const witch = 'Level 012 - Witch', IN = doorInto(regionOf(witch));
        expect([HELD, {}].map((held) => made(run(visit(IN, regionOf(witch), [check(witch)], { held }))))).toEqual([[true], [false]]);
    });
    it('a location or a region the room does not have, and an entry of another kind', () => {
        for (const e of [check('Level 010 - Sword'), { type: 'regionMove', sourceRegion: L32, destinationRegion: 'nowhere' }, { type: 'other' }]) expect(made(run(visit(IN32, L32, [e])))).toEqual([false]);
    });
    it('a walk not found within the limit: that entry alone, and the next level is planned again from its door', () => {
        const entries = routeTo('Level 042 - Totem Part 184,152'), none = plan(entries).flatMap(({ steps }, i) => (steps ? [] : [i]));
        expect(none.map((i) => [entries[i].sourceRegion, entries[i].destinationRegion])).toEqual([['level_40__r0c53', 'level_42']]);
        expect(none[0]).toBeLessThan(entries.length - 1);
    });
    it('the guess of a search that gave up is no walk', () => {
        const wide = (blocks) => Object.assign(createWorld(14, 14, { entrance: { x: 1, y: 1 }, exits: [{ exit_id: 'E', exitName: 'E', x: 13, y: 13, side: 'E', targetRegion: 'B' }] }), { blocks: new Map(blocks.map((k) => [k, 'block'])) });
        const out = (world) => run({ world, region: 'A', arrivedFrom: null, entries: [{ type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' }], inventory: new Map(), evaluateRule: () => true }).rows[0]?.length ?? null;
        expect([out(wide([])), out(wide(['4,4', '6,6', '8,3']))]).toEqual([24, null]);
    });
    it('a room with moving hazards, and no room at all', () => {
        const v = visit(IN32, L32, [check(BOB)]);
        expect(made(run({ ...v, world: { ...v.world, hazards: [{ id: 'h' }] } }))).toEqual([false]);
        expect(made(run({ ...v, world: null }))).toEqual([false]);
    });
});

describe('what the caller knows', () => {
    const TO_B = { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' };
    const alone = (world, more = {}) => run({ world, region: 'A', arrivedFrom: null, entries: [TO_B], inventory: new Map([[SWORD, 1]]), evaluateRule: () => true, ...more });

    it('of several exits to one region the one that is named; without a name the nearest, unless the walker prefers one', () => {
        const world = createWorld(9, 3, { entrance: { x: 3, y: 1 }, exits: [[0, 'far'], [5, 'near'], [8, 'behind it']].map(([x, id]) => ({ exit_id: id, exitName: id, x, y: 1, side: 'E', targetRegion: 'B' })) });
        const out = (more) => { const { rows, exit } = alone(world, more); return [rows[0].length, exit.exitName]; };
        const asked = [];
        for (const exitUsed of ['far', 'behind it']) expect(out({ entries: [{ ...TO_B, exitUsed }] })[1]).toBe(exitUsed);
        expect(out()).toEqual([2, 'near']);
        expect(out({ preferredExit: (exits) => { asked.push(exits.map((e) => e.exitName)); return exits[0]; } })).toEqual([3, 'far']);
        expect(asked).toEqual([['far', 'near', 'behind it']]);
    });
    it('a rock that the obstacle memory holds for broken: no turn and no use', () => {
        const world = itemActionPicture(['######', '#P.r.X', '######']);
        Object.assign(world.exits.get('exit'), { targetRegion: 'B', exitName: 'to B', side: 'E' });
        const [rock, id] = [...world.obstacles][0];
        world.obstacleLib = { ...world.obstacleLib, [id]: { ...world.obstacleLib[id], memory: true } };
        const steps = (remembers) => alone(world, { remembers }).rows[0].length;
        expect(steps((place) => place === `A|${rock}`)).toBe(4);
        expect(steps(() => false)).toBeGreaterThan(4);
    });
});
