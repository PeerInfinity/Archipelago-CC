/**
 * nesRom/packedStepper — THE C ENGINE'S ALGORITHM, IN JS, OVER THE PACKED
 * TABLES (plan §5 leg 2; approved by Robert, 2026-12-07, Q7).
 *
 * This is the executable spec the C engine is transcribed from, so it is
 * written C-shaped on purpose: integers, typed arrays, fixed loops; no Map, no
 * Set, no closures in the core. It reads only `unpackWorld`'s tables, never a
 * maze world object. The vitest beside it holds it equal to
 * `mazeRoomEngine.step` over every reachable (state, input, inventory) of every
 * room of the test worlds.
 *
 * State: `{ room, x, y, turn }` (room = region id, 1-based; turn = accepted
 * steps, the mailbox's `step`, spec §10). Inventory: `counts[itemId]`, the
 * held count of each local item (index 0 unused), which is exactly the items
 * the ring has applied (spec §6.3). A location cell grants nothing here: in
 * host mode the check is reported and the server sends the item back.
 *
 * One step (`stepPacked`):
 *   WAIT  → turn + 1, nothing else.
 *   N/E/S/W → the target cell must be on the grid and not a wall, and every
 *     GATE entry on it must be open (`gateOpen`); else REFUSED (null) and no
 *     step is counted. Otherwise the player moves, turn + 1, and the result
 *     reports the target cell's LOCATION id (`loc`, 0 = none) and EXIT id
 *     (`exit`, 0 = none) with that exit's vanilla entrance (`exitEntrance`).
 *   The caller (the engine's main loop) sets the location bit and raises
 *   EXIT_TAKEN from those (spec §6.2, §6.4); the stepper only reports them.
 */
import { evalBytecode } from './ruleBytecode.js';
import { KIND_EXIT, KIND_GATE, KIND_LOCATION } from './dataFormat.js';

export const IN_N = 0;
export const IN_E = 1;
export const IN_S = 2;
export const IN_W = 3;
export const IN_WAIT = 4;
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

export const GATE_MODE_ROM_RULES = 0;
export const GATE_MODE_HOST_GATES = 1;

/**
 * gate_open(id): ROM_RULES evaluates the gate's bytecode over `counts`;
 * HOST_GATES reads bit id-1 of `gateBits` (spec §5 `gates`, LSB first).
 */
export function gateOpen(t, gateId, counts, gateMode = GATE_MODE_ROM_RULES, gateBits = null) {
    if (gateMode === GATE_MODE_HOST_GATES) {
        const i = gateId - 1;
        return ((gateBits[i >> 3] >> (i & 7)) & 1) === 1;
    }
    return evalBytecode(t.bytecode, t.gateOffset[gateId], counts);
}

/** ARRIVE(entrance): the state the player starts in on that entrance's cell. */
export function arrive(t, entranceId, turn = 0) {
    return { room: t.entranceRoom[entranceId], x: t.entranceX[entranceId], y: t.entranceY[entranceId], turn };
}

/**
 * One step. Returns `null` when refused, else
 * `{ room, x, y, turn, loc, exit, exitEntrance }`.
 */
export function stepPacked(t, s, input, counts, gateMode = GATE_MODE_ROM_RULES, gateBits = null) {
    if (input === IN_WAIT) {
        return { room: s.room, x: s.x, y: s.y, turn: s.turn + 1, loc: 0, exit: 0, exitEntrance: 0 };
    }
    if (input < 0 || input > 3) return null;
    const room = t.rooms[s.room - 1];
    const nx = s.x + DX[input];
    const ny = s.y + DY[input];
    if (nx < 0 || ny < 0 || nx >= room.width || ny >= room.height) return null;
    const cell = ny * room.width + nx;
    if (room.walls[cell] !== 0) return null;
    const ov = room.overlay;
    let loc = 0;
    let exit = 0;
    let exitEntrance = 0;
    for (let i = 0; i < ov.n; i++) {
        if (ov.cell[i] !== cell) continue;
        const kind = ov.kind[i];
        if (kind === KIND_GATE) {
            if (!gateOpen(t, ov.arg[i], counts, gateMode, gateBits)) return null;
        } else if (kind === KIND_LOCATION) {
            loc = ov.arg[i];
        } else if (kind === KIND_EXIT) {
            exit = ov.arg[i];
            exitEntrance = ov.arg2[i];
        }
    }
    return { room: s.room, x: nx, y: ny, turn: s.turn + 1, loc, exit, exitEntrance };
}
