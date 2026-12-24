/**
 * ⛓ lab-maze-pull-edits — **AN EDIT THAT MAKES A ROOM THE LAB CAN'T OPEN AGAIN IS REFUSED WHEN IT IS MADE**
 * (⚖ the maintainer 2026-12-20, 77eb540a: the five sentences, exactly as written).
 *
 * ⛔ THE LOADER OF THE PLACE THE ROOM BELONGS TO DECIDES, over the room's own save: the single-room page's LOAD
 *   (`roomLoadError`), or a set's open and close (`setRoomLoadError`). No list of checks here, so a rule the engine learns
 *   later is covered the day it lands, and a pack's placed tile kinds count. They are two because they differ: a set opens a
 *   room with no exit yet (ADD ROOM's), the single-room page does not.
 * ⛔ ONLY A NEW FAILURE REFUSES: a room that already did not load takes every press, so a person can repair it. The old
 *   room is loaded only when the new one fails, so an ordinary press pays for one load.
 * ⛓ THE SENTENCE IS DECIDED BY THE CAUSE, read off the two rooms, never off the loader's message. A cause is named only
 *   when the press made it, and only when its sentence is true; everything else says `unopenable`.
 * ⛓ `editCore`'s session asks this on the finished press (the adapter's `pressRefusal`); undo, redo and every replay do not.
 */
import { pathRefusal } from './mazeMovingHazards.js';
import { getTile, isFloor, pullMoveContested, TILE_WALL } from './mazeRoomEngine.js';
import { captureSerialize } from './mazeLabCapture.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { deserializeMazeLevel, serializeMazeLevel } from './procgenMaze.js';

export const PRESS_REFUSAL_TEXTS = Object.freeze({
    trapsWithPulls: () => "An arrow trap can't be in the same room as a trap that pulls you in.",
    wallOnPull: (x, y) => `The trap at (${x},${y}) pulls you in, so its tile can't become a wall.`,
    exitInReach: (x, y) => `The trap at (${x},${y}) pulls you in from this tile, so it can't be an exit.`,
    twoPulls: (x, y) => `Two traps would pull you in from the same step onto (${x},${y}).`,
    unopenable: () => 'The lab could not open this room again after this edit, so the edit was refused.',
});

const refuse = (reason, description) => Object.freeze({ reason, description });
const cellOf = (key) => { const [x, y] = key.split(',').map(Number); return { x, y }; };
const MOVES = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0]]);

/**
 * ⛓ An armed set that names no trap: `pullMoveContested` answers only for a non-empty one, and with no trap of the room in
 * it the answer is the load's own question — do two traps take this step from outside both? So the engine's rule is
 * asked, not copied (`pullsTaking` is not exported).
 */
const NO_TRAP_ARMED = Object.freeze(['']);

const trapsWithPulls = (w) => (w.pulls?.length ?? 0) > 0 && (w.traps?.length ?? 0) > 0;
/** ⛔ A pack's blocked tile lowers to a wall too, and is not one: the sentence says "wall". */
const plainWall = (w, x, y) => getTile(w, x, y) === TILE_WALL && !w.tileKinds?.has(`${x},${y}`);
/** ⛔ Not `getExitAt`: that one writes its cache onto the room, and a check may change nothing. */
const hasExit = (w, x, y) => [...w.exits.values()].some((e) => e.x === x && e.y === y);
/** The cells a trap pulls from: its disc without its own cell. */
const reachOf = (p) => [...p.disc].map(cellOf).filter((c) => c.x !== p.x || c.y !== p.y);

/** The first step onto a FLOOR tile that two traps take (onto a wall nobody steps), as `{from, to}`; or null. */
function contestedStep(w, isOld) {
    for (const p of w.pulls ?? []) {
        for (const to of reachOf(p)) {
            if (!isFloor(w, to.x, to.y)) continue;
            for (const [dx, dy] of MOVES) {
                const from = { x: to.x - dx, y: to.y - dy };
                if (isFloor(w, from.x, from.y) && pullMoveContested(w, from, to, NO_TRAP_ARMED) && !isOld(from, to)) return { from, to };
            }
        }
    }
    return null;
}

/**
 * ⛓ WHY `after` does not load where `before` did: the first cause the press made, in the order the maintainer was shown; or null
 * for a cause that has no sentence of its own.
 */
export function pullCauseOf(before, after) {
    if (trapsWithPulls(after) && !trapsWithPulls(before)) return refuse('traps-with-pulls', PRESS_REFUSAL_TEXTS.trapsWithPulls());
    const pulls = after.pulls ?? [];
    const walled = pulls.find((p) => plainWall(after, p.x, p.y) && !plainWall(before, p.x, p.y));
    if (walled) return refuse('wall-on-pull', PRESS_REFUSAL_TEXTS.wallOnPull(walled.x, walled.y));
    const exited = pulls.find((p) => reachOf(p).some((c) => hasExit(after, c.x, c.y) && !hasExit(before, c.x, c.y)));
    if (exited) return refuse('exit-in-pull', PRESS_REFUSAL_TEXTS.exitInReach(exited.x, exited.y));
    const step = contestedStep(after, (from, to) => isFloor(before, from.x, from.y) && isFloor(before, to.x, to.y)
        && pullMoveContested(before, from, to, NO_TRAP_ARMED));
    if (step) return refuse('two-pulls', PRESS_REFUSAL_TEXTS.twoPulls(step.to.x, step.to.y));
    return null;
}

/** ⛔ A save that throws counts too: a room that can't be written can't be opened again. The save is text, so it goes through text. */
const loadErrorBy = (save, load) => (world) => {
    try {
        load(JSON.parse(JSON.stringify(save(world))));
        return null;
    } catch (e) { return e; }
};
/** Why the single-room page would not open this room again from its own save, or null when it does. */
export const roomLoadError = loadErrorBy(serializeMazeLevel, deserializeMazeLevel);
/**
 * The same question for a room of a set: the bytes a CLOSE writes, less the names its rules would put on them (no loader
 * reads a name, and the extraction that makes them can search every block position), read as a set opens a room.
 */
export const setRoomLoadError = loadErrorBy((world) => captureSerialize(world, null), deserializeMazeWorldWithKinds);

/**
 * The adapter's `pressRefusal`, by `loadError` (one of the two above): null, or `{reason, description}` when the press
 * put something on a moving hazard's path, or turned a room that opens into one that doesn't.
 */
export const pressRefusalBy = (loadError) => function mazePressRefusal(before, after) {
    // ⛓ lab-moving-hazards — nothing on a moving hazard's path, whatever tool put it there
    const onPath = pathRefusal(before, after);
    if (onPath) return onPath;
    const error = loadError(after);
    if (error === null || loadError(before) !== null) return null;
    const cause = pullCauseOf(before, after);
    if (cause) return cause;
    // ⛓ this sentence names no reason, so the loader's own goes to the console rather than nowhere
    console.warn(`mazePressRefusal: the edit was refused because the room would not load — ${error?.message ?? error}`);
    return refuse('room-unopenable', PRESS_REFUSAL_TEXTS.unopenable());
};
