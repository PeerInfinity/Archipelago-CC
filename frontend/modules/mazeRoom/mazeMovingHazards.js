/**
 * mazeRoom/mazeMovingHazards — **MOVING HAZARDS, PLACED AND ERASED IN THE MAZE LAB** (lab-moving-hazards; ⚖ the maintainer
 * 2026-12-24, a76df6fc). The room's `hazards`: a tile path each, walked back and forth or round. Not the places where blocks
 * sink and the traps that pull you in (`mazeHazardFeatures.js`).
 *
 * ⛔ THE PATH IS BUILT HERE, from a shape, a length and a direction or width, so it is always one `hazardPathGen` makes: no
 *   op carries tiles, and the export's reader takes a broken path without a word.
 * ⛔ A PATH STAYS EMPTY: `pathRefusal` is asked on every finished press (`mazePressRefusal`), whatever tool made it. Otherwise
 *   the exported rules can count on a check that is only reached by being hit. It compares before and after, so a room that
 *   already has something on a path stays editable.
 * ⛔ COPY-ON-WRITE: `world.hazards` is replaced, and goes with its last hazard.
 * ⛔ TEXTS: approved exactly as written (⚖ the maintainer 2026-12-24).
 */
import {
    getBlock, getButton, getItem, getObstacle, isEntrance, isExit, isFloor, sinksBlock,
} from './mazeRoomEngine.js';
import { pullAt } from './mazeHazardFeatures.js';
import { trapAt } from './mazeMechanisms.js';
import { HAZARD_SHAPE_LINEAR, HAZARD_SHAPE_LOOP, computeCycleLength } from '../shared/procgen/contentModules/hazardPathGen.js';

export const MOVING_HAZARD_OPS = Object.freeze(['setMovingHazard']);

const at = (t) => `(${t.x},${t.y})`;

export const MOVING_HAZARD_TEXTS = Object.freeze({
    placedLine: (from, to) => `Placed a moving hazard at ${at(from)}. It goes to ${at(to)} and back.`,
    placedLoop: (from, length) => `Placed a moving hazard at ${at(from)}. It goes round ${length} tiles.`,
    doesNotFit: (t) => `A moving hazard needs open, empty tiles on its whole path. ${at(t)} isn't free.`,
    onPath: (t, from) => `${at(t)} is on the path of the moving hazard at ${at(from)}, so nothing can be put there.`,
});

/** How Erase names one ("Erased moving hazard at (3,1)."), as the ⚠ line does. */
export const MOVING_HAZARD_SAID = 'moving hazard';

const STEP = Object.freeze({ N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] });
export const HAZARD_DIRS = Object.freeze(Object.keys(STEP));

/** The height of a circle of `length` tiles that is `width` wide: its tiles are the edge of that rectangle. */
export const loopHeight = (length, width) => length / 2 + 2 - width;

/**
 * The path from (x, y): `{shape: 'linear', dir}` straight on, `{shape: 'loop', width}` clockwise with (x, y) its top left
 * corner. Null when it is not one the generator makes.
 */
export function hazardPath({ x, y, shape, length, dir, width }) {
    try { computeCycleLength(shape, length); } catch { return null; }
    if (shape === HAZARD_SHAPE_LINEAR) {
        if (!Object.hasOwn(STEP, dir)) return null;
        const [dx, dy] = STEP[dir];
        return Array.from({ length }, (_, i) => ({ x: x + i * dx, y: y + i * dy }));
    }
    const [w, h] = [width - 1, loopHeight(length, width) - 1];
    if (!Number.isInteger(width) || w < 1 || h < 1) return null;
    const sides = [[w, STEP.E], [h, STEP.S], [w, STEP.W], [h, STEP.N]];
    const tiles = [];
    let [cx, cy] = [x, y];
    for (const [n, [dx, dy]] of sides) for (let i = 0; i < n; i += 1) { tiles.push({ x: cx, y: cy }); cx += dx; cy += dy; }
    return tiles;
}

/** The hazard whose path holds (x, y), or null. */
export const movingHazardAt = (world, x, y) => world?.hazards?.find((h) => h.tiles.some((t) => t.x === x && t.y === y)) ?? null;

/** What is on (x, y), as the names of its parts; `[]` for an open, empty tile. A hazard's own path is not a part. */
function partsOn(world, x, y) {
    const gated = [...(world.entryGates?.keys() ?? [])].some((k) => k.startsWith(`${x},${y},`));
    const parts = {
        wall: !isFloor(world, x, y), entrance: isEntrance(world, x, y), exit: isExit(world, x, y), item: getItem(world, x, y),
        obstacle: getObstacle(world, x, y), block: getBlock(world, x, y), button: getButton(world, x, y), kind: world.tileKinds?.has(`${x},${y}`),
        trap: trapAt(world, x, y), pull: pullAt(world, x, y), sink: sinksBlock(world, x, y), gate: gated,
    };
    return Object.keys(parts).filter((k) => parts[k]);
}

const notOk = (reason, description) => ({ ok: false, type: 'noop', reason, description, op: null });

/** `{op: 'setMovingHazard', x, y, shape, length, dir | width}` on `world`. */
export function applyMovingHazardOp(world, op) {
    const tiles = hazardPath(op);
    if (!tiles) return notOk('bad-path', `setMovingHazard names a path no moving hazard has: ${JSON.stringify(op)}.`);
    const stuck = tiles.find((t) => partsOn(world, t.x, t.y).length > 0 || movingHazardAt(world, t.x, t.y));
    if (stuck) return notOk('path-not-free', MOVING_HAZARD_TEXTS.doesNotFit(stuck));
    const { x, y, shape, length } = op;
    world.hazards = [...(world.hazards ?? []), { shape, length, tiles, cycleLength: computeCycleLength(shape, length), phase: 0 }];
    return {
        ok: true, type: 'hazard',
        description: shape === HAZARD_SHAPE_LOOP ? MOVING_HAZARD_TEXTS.placedLoop(tiles[0], length) : MOVING_HAZARD_TEXTS.placedLine(tiles[0], tiles.at(-1)),
        op: Object.freeze({ op: 'setMovingHazard', x, y, shape, length, ...(shape === HAZARD_SHAPE_LOOP ? { width: op.width } : { dir: op.dir }) }),
    };
}

/** Take the hazard whose path holds (x, y) out of the room: its name for Erase's sentence, or null when there is none. */
export function releaseMovingHazard(world, x, y) {
    const gone = movingHazardAt(world, x, y);
    if (!gone) return null;
    const left = world.hazards.filter((h) => h !== gone);
    if (left.length > 0) world.hazards = left; else delete world.hazards;
    return `${MOVING_HAZARD_SAID} at ${at(gone.tiles[0])}`;
}

/** Why a press that made `after` out of `before` is refused: it put something on a hazard's path. Null when it did not. */
export function pathRefusal(before, after) {
    for (const h of after.hazards ?? []) {
        for (const t of h.tiles) {
            const was = partsOn(before, t.x, t.y);
            if (partsOn(after, t.x, t.y).some((p) => !was.includes(p))) {
                return Object.freeze({ reason: 'on-hazard-path', description: MOVING_HAZARD_TEXTS.onPath(t, h.tiles[0]) });
            }
        }
    }
    return null;
}
