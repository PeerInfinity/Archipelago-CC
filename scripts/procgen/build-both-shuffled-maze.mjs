#!/usr/bin/env node
/**
 * build-both-shuffled-maze — the Seedling MAZE world of a seed whose items AND staircases are shuffled, for
 * `play-seedling-maze-whole-game.mjs --rules=` (mode `maze-items-er`; slice playthrough-both1, ⚖ the maintainer 2026-12-30).
 *
 * The seeds are the ones `sweep-seedling-apworld-shuffle.mjs --out=<dir>` generated and checked: `<dir>/seed-N/` holds each
 * one's rules and spoiler. Per seed: the spoiler's staircase pairs are compiled as a layout (`compileMatching`), projected into the
 * maze (`buildPlaythroughMaze`), and the seed's items are put at the places (`mazeWithItemsOf`, which refuses other places,
 * another pool or other rules). "Entrances" are the staircases only: pits, level edges and the pinned pair stay.
 *
 * Writes `<out>/seed-N-maze_rules.json`, one line per seed. Exit 0: every world written. 1: a seed with a problem, named, and
 * no file for it. 2: a wrong argument or a missing seed. Nothing is written into the presets. No browser.
 *
 * Run: node scripts/procgen/sweep-seedling-apworld-shuffle.mjs --seeds=3 --first=2 --certify=0 --out=<dir>
 *      node scripts/procgen/build-both-shuffled-maze.mjs --from=<dir> --seeds=2,3,4 --out=<dir>
 *      node scripts/procgen/play-seedling-maze-whole-game.mjs --rules=<out>/seed-2-maze_rules.json --seed=2
 *   --from=   the sweep's `--out=` folder
 *   --seeds=  the seeds to build, comma-separated
 *   --out=    where the worlds go (made when missing)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { apExitNamesByEndpoint } from '../../frontend/modules/procgenPipeline/entranceRandomizationReach.js';
import { beatability } from '../../frontend/modules/procgenPipeline/entranceShuffleSteps.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { buildPlaythroughMaze } from './make-seedling-playthrough-maze.mjs';
import { mazeWithItemsOf, placesByName } from './playthroughMazeWorlds.js';
import { REPO, arg } from './reference/lib.mjs';
import { compileMatching, staircaseContext } from './seedlingErStaircaseRules.js';
import {
    connectionProblems, doorwaysOf, layoutOf, matchingOf, shuffleEffectOf, spoilerPairs,
} from './sweep-seedling-apworld-shuffle.mjs';

argvHelp(import.meta.url);

const AP1 = join(REPO, 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');

/**
 * The Maze world of one seed: `{world, problems}`, `world` null when there is a problem.
 *
 * @param {object} o
 * @param {object} o.ctx      `staircaseContext()`
 * @param {object} o.vanilla  the original `seedling_playthrough` rules
 * @param {object} o.rules    the seed's exported rules
 * @param {string} o.spoiler  the seed's spoiler text
 */
export function shuffledMazeOf({ ctx, vanilla, rules, spoiler }) {
    const { partner, problems } = layoutOf(spoilerPairs(spoiler), shuffleEffectOf(vanilla));
    if (!problems.length) problems.push(...connectionProblems(rules, vanilla, partner));
    if (problems.length) return { world: null, problems };
    const doorway = doorwaysOf(ctx, apExitNamesByEndpoint(vanilla));
    const { doc, unsealed } = compileMatching(ctx, matchingOf(ctx, doorway, partner));
    if (unsealed.length) return { world: null, problems: [...unsealed] };
    const maze = JSON.parse(buildPlaythroughMaze({ source: { atlas: doc, roomsAtlas: ctx.atlas }, embedSphereLog: false }).text);
    try {
        return { world: mazeWithItemsOf(maze, rules), problems };
    } catch (e) {
        return { world: null, problems: [e.message] };
    }
}

/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
    const refuse = (why) => { console.error(`ERROR: ${why}`); process.exit(2); };
    if (!arg('from', '')) refuse('--from= is needed (see --help)');
    if (!arg('seeds', '')) refuse('--seeds= is needed (see --help)');
    if (!arg('out', '')) refuse('--out= is needed (see --help)');
    const [from, out] = [resolve(arg('from', '')), resolve(arg('out', ''))];
    const seeds = arg('seeds', '').split(',');
    /** The seed's one file with this ending. */
    const fileOf = (seed, ending) => {
        const dir = join(from, `seed-${seed}`);
        const file = existsSync(dir) ? readdirSync(dir).find((f) => f.endsWith(ending)) : null;
        return file ? readFileSync(join(dir, file), 'utf8') : refuse(`no *${ending} in ${dir}: generate it with sweep-seedling-apworld-shuffle.mjs --out=`);
    };
    const read = seeds.map((seed) => {
        if (!/^[1-9]\d*$/.test(seed)) refuse(`--seeds takes whole numbers above 0, comma-separated, got ${arg('seeds', '')}`);
        return { seed, rules: JSON.parse(fileOf(seed, '_rules.json')), spoiler: fileOf(seed, '_Spoiler.txt') };
    });
    const vanilla = JSON.parse(readFileSync(AP1, 'utf8'));
    const ctx = await staircaseContext();
    mkdirSync(out, { recursive: true });
    for (const { seed, rules, spoiler } of read) {
        const { world, problems } = shuffledMazeOf({ ctx, vanilla, rules, spoiler });
        const walk = world ? beatability(world) : null;
        if (walk && !walk.ok) problems.push(`not beatable: ${walk.why}`);
        if (problems.length) {
            process.exitCode = 1;
            console.log(`FAIL seed ${seed}: no world written`);
            for (const p of problems) console.log(`  PROBLEM ${p}`);
        } else {
            const file = join(out, `seed-${seed}-maze_rules.json`);
            writeFileSync(file, `${JSON.stringify(world)}\n`);
            console.log(`OK   seed ${seed}: ${placesByName(world).size} places, ${file}`);
        }
    }
}
