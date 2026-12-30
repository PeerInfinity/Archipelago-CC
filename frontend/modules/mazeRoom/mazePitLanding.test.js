/**
 * ⚖ (the maintainer 2026-12-30, 7118a745, 4db32134) Whoever lands on a pit falls on at once, without a step: which exit that is, and which
 * exits of the level nobody can take because of it. Played: `mazePitLandingJs.test.js`, `mazePitLandingNes.test.js`. Trim Path and the order
 * of the two moves: `procgenPlayer/index.test.js`.
 */
import { describe, expect, it } from 'vitest';
import { arrivedFromFor } from '../procgenPlayer/procgenPlayerEngine.js';
import { mazeExitWord } from './mazeExitWords.js';
import { exitTakenOnLanding, mazeExitNeverTaken, mazeExitOnArrival, mazeExitPassedBy } from './mazePitLanding.js';
import { ABOVE, FALL, HOLE, IN, OTHERS, PITS, asMove } from './mazePitLanding.testkit.js';
import { RULES, WAREHOUSE, roomsOf, worldOf } from './mazeWalkForecast.testkit.js';
import { PARTS, doorInto, regions, staysOnLanding } from './playthroughMaze.testkit.js';

describe('which exit', () => {
    it('of all the ways through the maze, exactly those that land on a pit go on, and only by it; the doors that land on a door stay', () => {
        const onPits = [], onDoors = [];
        for (const [from, room] of WAREHOUSE.regions) {
            if (room.sharedWorld && room.world.sharedWorld.regions[0] !== from) continue;
            for (const e of room.world.exits.values()) {
                const to = WAREHOUSE.get(e.targetRegion);
                if (!to || to.world === room.world || !e.arrivalTile) continue;
                const { x, y } = e.arrivalTile, under = [...to.world.exits.values()].find((o) => o.x === x && o.y === y) ?? null;
                const next = mazeExitOnArrival(to.world, arrivedFromFor(WAREHOUSE, { sourceRegion: from, exitName: e.exitName }), e.targetRegion);
                const pit = under && mazeExitWord(to.world, under) === 'pit';
                expect([e.exitName, next]).toEqual([e.exitName, pit ? { exitName: under.exitName, targetRegion: under.targetRegion } : null]);
                if (under) (pit ? onPits : onDoors).push(e.exitName);
            }
        }
        expect([onPits, onDoors.length > 0]).toEqual([[IN], true]);
    });

    it('the other eight are grey and passed by, the one that is fallen through is neither; no other exit of the maze is passed by', () => {
        expect(OTHERS.length).toBe(PITS.length - 1);
        const world = worldOf(HOLE);
        for (const p of OTHERS) expect([mazeExitNeverTaken(world, asMove(p), WAREHOUSE), mazeExitPassedBy(world, asMove(p), WAREHOUSE)]).toEqual(['can\'t be reached: you fall into the pit r2 c2 as soon as you arrive', true]);
        const fall = { region: HOLE, name: FALL };
        expect([mazeExitNeverTaken(world, asMove(fall), WAREHOUSE), mazeExitPassedBy(world, asMove(fall), WAREHOUSE)]).toEqual([null, false]);
        const passed = PARTS.flatMap((r) => regions[r].exits.filter((e) => mazeExitPassedBy(worldOf(r), { sourceRegion: r, destinationRegion: e.connected_region, exitUsed: e.name }, WAREHOUSE)).map((e) => e.name));
        expect(passed.sort()).toEqual(OTHERS.map((p) => p.name).sort());
        expect([mazeExitPassedBy(world, asMove({ region: HOLE, name: 'nowhere' }), WAREHOUSE), mazeExitPassedBy(world, asMove(OTHERS[0]), null)]).toEqual([false, false]);
    });

    it('a level that has one way in beside the pit: every exit can be taken again; no landing, no exit', () => {
        const other = structuredClone(RULES), { exits } = other.preset_sidecars['1'][ABOVE].playable_payload;
        exits.push({ ...exits.find((e) => e.exitName === IN), exit_id: 'ladder', exitName: 'ladder', x: 0, y: 0, arrivalTile: { x: 0, y: 0 } });
        const rooms = roomsOf(other), { world } = rooms.get(HOLE);
        for (const p of PITS) expect(mazeExitPassedBy(world, asMove(p), rooms)).toBe(false);
        const stays = roomsOf(staysOnLanding(RULES, HOLE));
        for (const p of PITS) expect(mazeExitPassedBy(stays.get(HOLE).world, asMove(p), stays)).toBe(false);
        expect([exitTakenOnLanding(world, null), exitTakenOnLanding(world, { x: 0, y: 0 })]).toEqual([null, null]);
    });
});

it('the door of the rows is the one way into Level 84', () => { expect(doorInto(HOLE)).toEqual({ sourceRegion: ABOVE, targetRegion: HOLE, exitName: IN }); });
