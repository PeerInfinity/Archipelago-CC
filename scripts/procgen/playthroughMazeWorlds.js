/**
 * playthroughMazeWorlds — the Seedling MAZE worlds the whole-game player plays: a seed's items put into one, and which mode a world is
 * (slice playthrough-results1; a module of its own since playthrough-both1). `play-seedling-maze-whole-game.mjs` plays them,
 * `build-both-shuffled-maze.mjs` makes them. No browser in here: a script that imports the player counts as a browser driver
 * (`gateRoster.js`'s `machineDrivers`) and would owe the box lock.
 */
import { join } from 'node:path';

import { generateSphereLog } from '../../frontend/modules/shared/procgen/forwardSimulator.js';
import { REPO } from './reference/lib.mjs';
import { ruleDifferences } from './sweep-seedling-apworld-shuffle.mjs';

export const MAZE_RULES = join(REPO, 'frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json');

const locationsOf = (rules) => Object.values(rules.regions['1']).flatMap((r) => r.locations ?? []);
/** The places of a world (its events left out): name → the location row. */
export const placesByName = (rules) => new Map(locationsOf(rules).filter((l) => l.id !== null && l.id !== undefined).map((l) => [l.name, l]));
const waysOf = (rules) => Object.entries(rules.regions['1'])
    .flatMap(([from, r]) => (r.exits ?? []).map((e) => `${from} → ${e.connected_region}`)).sort();

/**
 * The maze world `maze` with every place holding what it holds in `from`. Refused when the places are not the same ones, when
 * the pools differ, or when a rule of a way or a place differs (the shuffle was filled against `from`'s rules): compared by
 * what they allow, because a generated seed spells some of them another way. The sphere log is the
 * bot's list, so it is walked anew.
 */
export function mazeWithItemsOf(maze, from) {
    const world = structuredClone(maze);
    const [here, there] = [placesByName(world), placesByName(from)];
    const off = [...here.keys()].filter((n) => !there.has(n)).concat([...there.keys()].filter((n) => !here.has(n)));
    if (off.length) throw new Error(`the seed's items: not the same places (${off.slice(0, 3).join(', ')}${off.length > 3 ? ', …' : ''})`);
    const pool = (m) => [...m.values()].map((l) => l.item?.name).sort().join('\n');
    if (pool(here) !== pool(there)) throw new Error('the seed\'s items: not the same items in the pool');
    const rules = ruleDifferences(from, maze).problems;
    if (rules.length) throw new Error(`the seed's items: not the same rules (${rules[0]})`);
    for (const [name, row] of here) {
        row.item = structuredClone(there.get(name).item);
    }
    world.sphere_log = generateSphereLog(world, { playerId: 1 });
    return world;
}

/** The mode a world is, against the committed maze world. */
export function mazeModeOf(world, committed) {
    const base = placesByName(committed);
    const items = [...placesByName(world)].some(([n, l]) => l.item?.name !== base.get(n)?.item?.name);
    const ways = JSON.stringify(waysOf(world)) !== JSON.stringify(waysOf(committed));
    return items && ways ? 'maze-items-er' : items ? 'maze-items' : ways ? 'maze-er' : 'maze';
}
