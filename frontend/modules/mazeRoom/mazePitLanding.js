/**
 * A PIT IS TAKEN ON ARRIVAL (⚖ the maintainer 2026-12-30, 7118a745, 4db32134): whoever lands on a pit falls on at once, without a step.
 * This file says which exit that is, and which other exits of a level nobody can take because of it. The move itself is `procgenPlayer`'s
 * (`moveOnArrival`). What a pit is, the game's own words say (`mazeExitWords.js`); a room without them has none.
 */
import { arrivedFromFor } from '../procgenPlayer/procgenPlayerEngine.js';
import { mazeSpawn } from './mazeArrival.js';
import { mazeExitShut, mazeExitWord } from './mazeExitWords.js';
import { getExitAt } from './mazeRoomEngine.js';
import { namedExit } from './mazeWalkGoals.js';

/** The exit that a player who lands on `at` takes at once: a pit; else null. */
export function exitTakenOnLanding(world, at) {
    const exit = at ? getExitAt(world, at.x, at.y) : null;
    return exit?.targetRegion && mazeExitWord(world, exit) === 'pit' ? exit : null;
}

const landingOf = (world, arrivedFrom, region) => exitTakenOnLanding(world, mazeSpawn(world, arrivedFrom, region).spawnAt ?? world.entrance);

/** The registry's `exitOnArrival`: the exit that an arrival in `region` goes on by at once, `{exitName, targetRegion}`, or null. */
export function mazeExitOnArrival(world, arrivedFrom, region) {
    const exit = landingOf(world, arrivedFrom, region);
    return exit ? { exitName: exit.exitName ?? exit.exit_id, targetRegion: exit.targetRegion } : null;
}

const landedOn = new WeakMap(); // warehouse → the live room → Set of exits | null

/** The pits that the ways into the level `world` land on, when every one of them does; else null. Then nobody ever takes another exit there. */
function pitsLandedOn(world, warehouse) {
    if (!warehouse) return null;
    if (!landedOn.has(warehouse)) landedOn.set(warehouse, new WeakMap());
    const kept = landedOn.get(warehouse);
    if (!kept.has(world)) {
        const pits = [];
        for (const [from, room] of warehouse.regions) {
            // a level of several regions is one room: its exits are read once
            if (!room.world || room.world === world || (room.sharedWorld && room.world.sharedWorld?.regions[0] !== from)) continue;
            for (const e of room.world.exits?.values?.() ?? []) {
                if (!e.targetRegion || warehouse.get(e.targetRegion)?.world !== world) continue;
                pits.push(landingOf(world, arrivedFromFor(warehouse, { sourceRegion: from, exitName: e.exitName ?? e.exit_id }), e.targetRegion));
            }
        }
        kept.set(world, pits.length > 0 && pits.every(Boolean) ? new Set(pits) : null);
    }
    return kept.get(world);
}

/** The registry's `loopSupport.exitPassedBy`: does everybody who comes into the level fall past the exit that `move` names? */
export function mazeExitPassedBy(world, move, warehouse) {
    const pits = pitsLandedOn(world, warehouse), exit = pits && namedExit(world, move);
    return !!exit && !pits.has(exit);
}

/** The registry's `loopSupport.exitShut`: why nobody ever takes the exit that `move` names, or null: the fall on arrival, else the room's shape. */
export function mazeExitNeverTaken(world, move, warehouse) {
    const pits = pitsLandedOn(world, warehouse), exit = pits && namedExit(world, move);
    if (!exit) return mazeExitShut(world, move);
    return pits.has(exit) ? null : `can't be reached: you fall into the ${[...pits].map((e) => `pit r${e.y} c${e.x}`).join(' or ')} as soon as you arrive`;
}
