/**
 * ⛓⛓ F6 lab-maze-hazards — **THE HAZARD OPS**: places where blocks sink (the payload's `block_sinks`, the engine's
 * `world.blockSinks`). A block pushed onto such a tile is gone until the player leaves the room or restarts it.
 *
 * One op, `{op: 'toggleSink', x, y}`: it makes the tile a place where blocks sink, or takes that back. A paste and a replay say
 * which they mean (`on`), so neither depends on what the tile was; the op that is recorded always carries it.
 * A sink is a fact of the TILE: it can lie under a floor, a wall or an obstacle (water, lava, a door), and other things placed
 * later stand on it. It is not placed on a tile that already holds an exit, the entrance, an item, a button, a block or a trap.
 *
 * ⛔ COPY-ON-WRITE: `world.blockSinks` is REPLACED, never written into (`cloneWorld` shares it by reference), and it goes with
 *   its last tile, so a room that never had one and a room that lost it are the same bytes.
 * ⛔ TEXTS: approved exactly as written (⚖ the maintainer 2817a95a-9384-4f98-9d63-3d677888d48c, 2026-12-20); the refusal is F4's T21.
 */
import { getBlock, getButton, getItem, isExit, sinksBlock } from './mazeRoomEngine.js';
import { pulserAt, trapAt } from './mazeMechanisms.js';
import { STRIKE_TEXTS } from './mazeStrikeFeatures.js';

export const HAZARD_OPS = Object.freeze(['toggleSink']);

export const HAZARD_TEXTS = Object.freeze({
    sinks: (x, y) => `Blocks now sink at (${x},${y}).`,
    sinksNoMore: (x, y) => `Blocks no longer sink at (${x},${y}).`,
});

const ok = (description, op) => ({ ok: true, type: 'sink', description, op: Object.freeze({ ...op }) });

/** Does (x, y) hold something a new sink may not lie under? */
const taken = (world, x, y) => isExit(world, x, y) || (world.entrance.x === x && world.entrance.y === y)
    || Boolean(getItem(world, x, y) || getButton(world, x, y) || getBlock(world, x, y))
    || trapAt(world, x, y) !== null || pulserAt(world, x, y) !== null || (world.pulls ?? []).some((p) => p.x === x && p.y === y);

/** Make (x, y) a place where blocks sink, or take it back. */
export function setSink(world, x, y, on) {
    const sinks = new Set(world.blockSinks ?? []);
    if (on) sinks.add(`${x},${y}`); else sinks.delete(`${x},${y}`);
    if (sinks.size > 0) world.blockSinks = sinks; else delete world.blockSinks;
}

/** ⛓ ONE HAZARD OP on `world`. A press that changes nothing says nothing. */
export function applyHazardOp(world, { x, y, on }) {
    const was = sinksBlock(world, x, y);
    const want = on ?? !was;
    const op = { op: 'toggleSink', x, y, on: want };
    if (want === was) return ok('', op);
    if (want && taken(world, x, y)) return { ok: false, type: 'noop', reason: 'occupied', description: STRIKE_TEXTS.occupied(), op: null };
    setSink(world, x, y, want);
    return ok(HAZARD_TEXTS[want ? 'sinks' : 'sinksNoMore'](x, y), op);
}
