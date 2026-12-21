/**
 * seedlingDemo/fidelityLevelTiles — **ONE DERIVATION OF THE LEVELTILES ARMS** (seedling fidelity LEVELTILES), shared
 * by the game probe (`scripts/procgen/probe-seedling-leveltiles.mjs`) and the node rows (`fidelityLevelTiles.test.js`),
 * so the tape the game played and the tape the rows replay are one tape.
 *
 * ⚖ the maintainer 2026-12-20: the delivered set re-tiles L3 and L37 (`seedlingSetPatches.L3_EXIT_TILES`,
 * `L37_STAIRS_TILES`) so an arrival that lands ON its exit can step off it and leave. The arms:
 *   · `L3-exit` / `L37-stairs` — the SOLVER's own `reach-exit` from the arrival (bare inventory), on the DELIVERED
 *     rooms: a step-off onto the new floor, then back onto the door (`fidelityStepOff.stepOffSolverArm`'s shape);
 *   · `L37-suit-{west,east,south}` — with the Dark Suit, from the stairs: the lava ways off the stairs that do not
 *     touch the new cells stay open (each one held direction, onto the ground it reaches);
 *   · `L37-dash` — the Sword dash from L37's north ground toward the stairs (the planner's model search's keying:
 *     `down` held, `primary` pressed, a short `right` hold; `DASH_KEYING`), a way onto the stairs from the north that
 *     the new walls must shut.
 * Each arm names its boot (the arrival's own attribute + 8 spawn, as every boot) and its items.
 */

import { parseTape } from './tapeFormat.js';
import { buildStagedTape } from './botDriverV1.js';
import { createRunForStaging } from './tapeRunner.js';
import { solveSegment } from './solverBot.js';
import { levelSourceFromAtlas } from './levelSource.js';
import { L37_STAIRS_TILES, SEEDLING_SET_PATCHES, patchedMapDocument } from './seedlingSetPatches.js';
import { stepOffStagingAt } from './fidelityStepOff.js';

/** The two arrivals that land ON their exit (the door's own placement; the L11 door's playerx/playery). */
export const LEVELTILES_DOORS = Object.freeze([
    Object.freeze({ door: 'L3-exit', boot: { level: 3, x: 96, y: 128 }, exit: { x: 96, y: 128 }, to: 11, from: 'L11' }),
    Object.freeze({ door: 'L37-stairs', boot: { level: 37, x: 576, y: 144 }, exit: { x: 576, y: 144 }, to: 97, from: 'L97' }),
]);

/** The DELIVERED rooms' map document (the table), and today's room without L37's rows (the dash control). */
export const deliveredMap = (mapDoc) => patchedMapDocument(mapDoc);
export const withoutL37Tiles = (mapDoc) => patchedMapDocument(mapDoc,
    SEEDLING_SET_PATCHES.filter((p) => !L37_STAIRS_TILES.includes(p)));
export const sourceOf = (mapDoc) => levelSourceFromAtlas(mapDoc);

const tapeOf = (name, staging, tickCount, inputs) => parseTape({
    tape_version: 8, game: 'seedling', name, ...staging, tick_count: tickCount, inputs,
});

/** The solver's `reach-exit` from the arrival, as a tape the game plays (`out` is the solve). */
export function levelTilesSolverArm(door, levelSource) {
    const staging = stepOffStagingAt(door.boot, door.items ?? []);
    const run = createRunForStaging(staging, levelSource);
    const out = solveSegment({
        run, goals: [{ kind: 'reach-exit', exit: { ...door.exit } }],
        name: `leveltiles-solver-${door.door}`, boot: { ...door.boot },
    });
    const tape = parseTape(buildStagedTape({ staging, perTick: out.perTick, name: `leveltiles-solver-${door.door}` }));
    return { arm: `SOLVER-${door.door}`, door, tape, out, run };
}

const STAIRS = LEVELTILES_DOORS[1].boot;
/**
 * The Dark Suit arms: from the stairs, `dir` held for `n` ticks (the Suit swims lava at its own slow pace). Measured
 * on the model (`fidelityLevelTiles.test.js`), each ends on ground, no death, with margin past the first ground tick:
 *   west  — row 9 runs lava from (35,9) to (33,9); (32,9) is tx 80 ground (t96 on the model);
 *   east  — row 9 runs lava to the Igneous Stone at (39,9) (t64);
 *   south — column 36 runs lava to the Igneous Stone at (36,12) (t64).
 * None of them touches the four re-tiled cells: the stairs' west, east and south neighbours are vanilla's lava.
 */
export const SUIT_ARMS = Object.freeze({
    west: Object.freeze({ dir: 'left', n: 104 }),
    east: Object.freeze({ dir: 'right', n: 72 }),
    south: Object.freeze({ dir: 'down', n: 72 }),
});

export function suitArmTape(side) {
    const a = SUIT_ARMS[side];
    return tapeOf(`leveltiles-suit-${side}`, stepOffStagingAt(STAIRS, ['hasDarkSuit']), a.n,
        [{ key: a.dir, from: 0, to: a.n }]);
}

/** The Sword dash's boot: L37's north ground (`level_37__r5c33`). */
export const DASH_BOOT = Object.freeze({ level: 37, x: 544, y: 80 });
export const DASH_TICKS = 60;
/**
 * The planner's model-search keying, as it crosses on the MODEL in today's L37 (the table without L37's rows):
 * `down` held, `primary` at t6, t8 and then every 5 ticks, `right` held t12–t27 — the brief's "about t7, t9 …
 * t13–t27" one tick earlier (measured: the brief's literal ticks sink in the lava at (576.8,137.8) on the model,
 * this keying crosses to L97 at t26).
 */
export const DASH_KEYING = Object.freeze({ presses: Object.freeze([6, 8]), every: 5, right: Object.freeze([12, 27]) });
export function dashTape() {
    const presses = [...DASH_KEYING.presses];
    for (let t = presses.at(-1) + DASH_KEYING.every; t < DASH_TICKS; t += DASH_KEYING.every) presses.push(t);
    const inputs = [
        { key: 'down', from: 0, to: DASH_TICKS },
        { key: 'right', from: DASH_KEYING.right[0], to: DASH_KEYING.right[1] },
        ...presses.map((t) => ({ key: 'primary', from: t, to: t + 1 })),
    ];
    return tapeOf('leveltiles-dash', stepOffStagingAt(DASH_BOOT, ['hasSword']), DASH_TICKS, inputs);
}

/** A stream as compact rows `[t, level, x, y]` (the step-off oracle's shape). */
export const compactTicks = (ticks) => ticks.map((o) => [o.t, o.level, o.x, o.y]);
