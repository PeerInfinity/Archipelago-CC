/**
 * seedlingDemo/arrowLaneWalls — **AN ARROW TRAP'S LANE ENDS WHERE ITS ARROWS STOP** (hammer-phase ARROWLANE-WALLS).
 *
 * ⚖ the maintainer 2026-12-23: *"Land it, then fix the bot"* — the solver learns that walls stop arrows. Without this
 * the lane is one rect from the trap to the level's floor (`arrowTrap.arrowLaneRect`), so L16's arrival from L17, which
 * stands under three walls, was refused as if it stood in the volley.
 *
 * `Arrow.as:42-58`: an arrow moves 5 px, THEN tests its 4x4 box against Player, Enemy, Tree, Solid and Shield, hurts
 * what it touches on that update, and stops. So a column ends at the box's bottom on the update it stops, up to 5 px
 * past the solid's top. That row is not computed here: `stepArrow`, the step the run itself takes, walks the column
 * against `world.collidesArrowCover`, the question the run asks. A volley is three arrows in three 4 px columns, and
 * each ends on its own: a solid over one column does not cover the others. A solid above the spawn row is never met.
 *
 * A LANE IS READ TWO WAYS, and they are safe in opposite directions:
 *   · as a DANGER (`dangerLaneRects`): may the player walk or stand here? Too long only refuses; too short is a hit.
 *     So only a WALL TILE ends it. Every placed solid (rock, lock, door, block, chest, tree, bridge, building, fallen
 *     rock) is ignored: many can break, open, burn or be pushed during the very walk being planned, and a cell that is
 *     safe only while one stands is not safe. Some of them never go away; ignoring those too is only stricter. No code
 *     path in the game takes a wall tile out (`levelWorld.withTileWrites` refuses to write one).
 *   · as a WEAPON (`weaponLaneRects`): will this trap shoot a body here? Too long plans a kill that never lands. So it
 *     ends at whatever stands there NOW, by the run's own cover query.
 * Bodies (Player, Enemy) stop arrows too but move: never counted.
 *
 * ON by default; `SEEDLING_ARROW_LANE_WALLS=0` / `withArrowLaneWalls(false, fn)`: the one rect to the floor for every
 * reader, as before. ⛔ No dodge and no hit-taking. ⛔ The rules and the atlas read `arrowTrap.arrowLane`, never this.
 */
import {
    ARROW, ARROW_TRAP, arrowLaneForPlacement, arrowLaneRect, arrowRect, createArrow, stepArrow,
} from './solverView.js';

export const ARROW_LANE_WALLS = { enabled: globalThis.process?.env?.SEEDLING_ARROW_LANE_WALLS !== '0' };
export const ARROW_LANE_WALLS_DEFAULT = true;

/** Run `fn` with `ARROW_LANE_WALLS` set to `enabled`, restoring it (also on a throw). */
export function withArrowLaneWalls(enabled, fn) {
    const before = ARROW_LANE_WALLS.enabled;
    ARROW_LANE_WALLS.enabled = enabled === true;
    try {
        return fn();
    } finally {
        ARROW_LANE_WALLS.enabled = before;
    }
}

/** Is this cover hit a wall tile? (`levelWorld`: a tile solid has no class; a bridge is one that a spear opens.) */
const isWallTile = (hit) => hit.cls === null && !hit.bridgeId;

/** The row the arrow spawned at `dx` ends on: its box's bottom on the update `coverAt` stops it, else the floor. */
function columnEnd(placement, dx, floor, coverAt) {
    const arrow = createArrow(placement.id, placement.ex + dx, placement.ey + ARROW_TRAP.spawnDY,
        ARROW_TRAP.velocity.x, ARROW_TRAP.velocity.y);
    while (arrowRect(arrow).bottom < floor) {
        if (stepArrow(arrow, { coverAt }).hits.length > 0) return Math.min(arrowRect(arrow).bottom, floor);
    }
    return floor;
}

/**
 * The lane as rects, left to right; neighbouring columns that end alike are one rect, so a lane nothing covers is
 * exactly `[arrowLaneRect]`. ⚠ One trap can give several: a reader that counts traps must count ids.
 */
export function arrowLaneRectsUnder(placement, floor, coverAt) {
    const lane = arrowLaneForPlacement(placement);
    const columns = [];
    for (const dx of ARROW_TRAP.spawnOffsetsX) {
        const x0 = placement.ex + dx - ARROW.hitbox.originX;
        const x1 = x0 + ARROW.hitbox.w;
        const end = columnEnd(placement, dx, floor, coverAt);
        const last = columns.at(-1);
        if (last && last.end === end && last.x1 === x0) last.x1 = x1;
        else columns.push({ x0, x1, end });
    }
    // `arrowLaneRect` owns the shape (and its 1 px floor); a column is a lane that is narrower and ends sooner
    return columns.map(({ x0, x1, end }) => arrowLaneRect({ ...lane, x0, x1 }, end));
}

/**
 * Per world OBJECT, per trap. A world's walls never change under it: an edited level is a new record and so a new
 * `buildLevelWorld`, and a tile write is a new overlay (`withTileWrites`), which cannot write a wall.
 */
const dangerLanes = new WeakMap();

/** Where this trap's arrows can ever reach, for a question about the PLAYER's safety. */
export function dangerLaneRects(world, placement) {
    const floor = world.world.height;
    if (!ARROW_LANE_WALLS.enabled) return [arrowLaneRect(arrowLaneForPlacement(placement), floor)];
    let lanes = dangerLanes.get(world);
    if (!lanes) dangerLanes.set(world, lanes = new Map());
    let rects = lanes.get(placement.id);
    if (!rects) {
        rects = Object.freeze(arrowLaneRectsUnder(placement, floor, (box) => {
            // the world as BUILT; a placed solid that hides a wall in the same box only makes the lane longer
            const hit = world.collidesArrowCover(box);
            return hit && isWallTile(hit) ? hit : null;
        }));
        lanes.set(placement.id, rects);
    }
    return rects;
}

/** Where this trap's arrows reach NOW, for a question about killing a BODY. */
export function weaponLaneRects(run, placement) {
    const floor = run.world.world.height;
    if (!ARROW_LANE_WALLS.enabled) return [arrowLaneRect(arrowLaneForPlacement(placement), floor)];
    const coverAt = run.arrowCoverAt;
    if (typeof coverAt !== 'function') {
        throw new Error(`arrowLaneWalls: the run in level ${run.level} offers no \`arrowCoverAt\`, so where `
            + `${placement.id}'s arrows stop is unknown (a \`noclip\` run steps no arrow and has none)`);
    }
    return arrowLaneRectsUnder(placement, floor, coverAt);
}
