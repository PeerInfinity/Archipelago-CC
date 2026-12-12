/**
 * nesRom/packedStepper — THE C ENGINE'S ALGORITHM, IN JS, OVER THE PACKED
 * TABLES (plan §5 leg 2; approved by the maintainer, 2026-12-07, Q7).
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
 * `{ room, x, y, turn, loc, locItem, exit, exitEntrance }` (`locItem` = the
 * location's vanilla item id, overlay arg2; 0 = none or another player's).
 */
export function stepPacked(t, s, input, counts, gateMode = GATE_MODE_ROM_RULES, gateBits = null) {
    if (input === IN_WAIT) {
        return { room: s.room, x: s.x, y: s.y, turn: s.turn + 1, loc: 0, locItem: 0, exit: 0, exitEntrance: 0 };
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
    let locItem = 0;
    let exit = 0;
    let exitEntrance = 0;
    for (let i = 0; i < ov.n; i++) {
        if (ov.cell[i] !== cell) continue;
        const kind = ov.kind[i];
        if (kind === KIND_GATE) {
            if (!gateOpen(t, ov.arg[i], counts, gateMode, gateBits)) return null;
        } else if (kind === KIND_LOCATION) {
            loc = ov.arg[i];
            locItem = ov.arg2[i];
        } else if (kind === KIND_EXIT) {
            exit = ov.arg[i];
            exitEntrance = ov.arg2[i];
        }
    }
    return { room: s.room, x: nx, y: ny, turn: s.turn + 1, loc, locItem, exit, exitEntrance };
}

/*
 * ── THE ENGINE LOOP (nes-maze-rom S3b): what the C main loop does around stepPacked ──
 *
 * Still C-shaped: one plain record `e`, integers and typed arrays, no closures. The C
 * engine (ap-nes-maze-engine src/engine.c) transcribes these functions; the ROM
 * differential (scripts/nesrom/nesMazeDiff.mjs) holds the ROM's mailbox and debug mirror
 * equal to this record after every step, and packedStepper.test.js holds this record
 * equal to `mazeRoomEngine.step` (host mode: the ring's counts as `inventoryOverride`;
 * vanilla mode: `step`'s own pickups, no override).
 *
 *   engineArrive   ARRIVE(entrance), spec §6.2 step 4 (vanilla: the §8 start / exits).
 *   engineInput    one input in PLAYING or VANILLA (the caller checks `enginePlayable`):
 *                  stepPacked, then §6.4 (loc_checked unless loc_checked|loc_known has
 *                  it; VANILLA also grants the location's vanilla item, §8), then §6.2
 *                  (host: EXIT_TAKEN + EXIT_PENDING; VANILLA: ARRIVE(vanilla_entrance)).
 *   engineCommand  ARRIVE / PARK / STAY (§6.2); a command the state does not take is
 *                  ignored (the C still acks it). VANILLA takes none: there is no host.
 *   engineApplyItem one ring slot applied (§6.3): +1, saturating at 255; an unknown id
 *                  (0, above item_count, the reserved 0x8000+) grants nothing but counts.
 *   goal           1 once the data header's goal item is held (count ≥ 1); never cleared.
 *                  goal_item 0 (no item goal) → the ROM never sets it (S3b spec delta §4).
 */
export const RS_BOOTING = 0;
export const RS_BOOT_WAIT = 1;
export const RS_AWAIT_ARRIVAL = 2;
export const RS_PLAYING = 3;
export const RS_EXIT_PENDING = 4;
export const RS_PARKED = 5;
export const RS_VANILLA = 7;
export const CMD_ARRIVE = 1;
export const CMD_PARK = 2;
export const CMD_STAY = 3;
export const EVENT_EXIT_TAKEN = 1;
export const COUNT_MAX = 255;

/** A fresh engine record: host mode starts in AWAIT_ARRIVAL, vanilla in VANILLA (not yet arrived). */
export function createEngine(t, vanilla = false) {
    const locBytes = Math.max(1, (t.locationCount + 7) >> 3);
    return {
        vanilla: vanilla ? 1 : 0,
        romState: vanilla ? RS_VANILLA : RS_AWAIT_ARRIVAL,
        room: 0, x: 0, y: 0, turn: 0,
        fromX: 0, fromY: 0,
        counts: new Uint8Array(t.itemCount + 1),
        locChecked: new Uint8Array(locBytes),
        locKnown: new Uint8Array(locBytes),
        locSeq: 0,
        eventSeq: 0, eventType: 0, eventArg: 0,
        pendingExit: 0,
        itemsProcessed: 0,
        goal: 0,
        vanillaGrants: 0,
    };
}

/** True when an input is taken (PLAYING, or VANILLA once arrived). */
export function enginePlayable(e) {
    return e.romState === RS_PLAYING || (e.romState === RS_VANILLA && e.room !== 0);
}

function engineCheckGoal(t, e) {
    if (t.goalItem !== 0 && t.goalItem <= t.itemCount && e.counts[t.goalItem] >= 1) e.goal = 1;
}

function engineGrant(t, e, itemId) {
    if (itemId >= 1 && itemId <= t.itemCount && e.counts[itemId] < COUNT_MAX) e.counts[itemId] += 1;
    engineCheckGoal(t, e);
}

/** One ring slot applied (spec §6.3). */
export function engineApplyItem(t, e, itemId) {
    engineGrant(t, e, itemId);
    e.itemsProcessed = (e.itemsProcessed + 1) & 0xFFFF;
}

/** ARRIVE(entrance): place the player; the turn is kept. Refuses (0) an id outside 1..entrance_count. */
export function engineArrive(t, e, entranceId) {
    if (entranceId < 1 || entranceId > t.entranceCount) return 0;
    const s = arrive(t, entranceId, e.turn);
    e.room = s.room;
    e.x = s.x;
    e.y = s.y;
    e.pendingExit = 0;
    e.romState = e.vanilla ? RS_VANILLA : RS_PLAYING;
    return 1;
}

/**
 * One input in a playable state. Returns stepPacked's result (null = refused, nothing
 * changes and no step is counted, spec §10).
 */
export function engineInput(t, e, input, gateMode = GATE_MODE_ROM_RULES, gateBits = null) {
    const mode = e.vanilla ? GATE_MODE_ROM_RULES : gateMode; // spec §8: VANILLA is ROM_RULES
    const r = stepPacked(t, { room: e.room, x: e.x, y: e.y, turn: e.turn }, input, e.counts, mode, gateBits);
    if (r === null) return null;
    e.fromX = e.x;
    e.fromY = e.y;
    e.x = r.x;
    e.y = r.y;
    e.turn = r.turn;
    if (r.loc !== 0) {
        const i = r.loc - 1;
        const b = i >> 3;
        const m = 1 << (i & 7);
        if (((e.locChecked[b] | e.locKnown[b]) & m) === 0) {
            e.locChecked[b] |= m;
            e.locSeq = (e.locSeq + 1) & 0xFF;
            if (e.vanilla && r.locItem !== 0) {
                engineGrant(t, e, r.locItem);
                e.vanillaGrants += 1;
            }
        }
    }
    if (r.exit !== 0) {
        if (e.vanilla) {
            if (r.exitEntrance !== 0) engineArrive(t, e, r.exitEntrance);
        } else {
            e.eventType = EVENT_EXIT_TAKEN;
            e.eventArg = r.exit;
            e.eventSeq = (e.eventSeq + 1) & 0xFF;
            e.pendingExit = r.exit;
            e.romState = RS_EXIT_PENDING;
        }
    }
    return r;
}

/** A host command (spec §6.2). Returns 1 when carried out, 0 when ignored (the C acks both). */
export function engineCommand(t, e, cmd, arg) {
    if (e.vanilla) return 0;
    const st = e.romState;
    if (cmd === CMD_ARRIVE) {
        if (st !== RS_AWAIT_ARRIVAL && st !== RS_PLAYING && st !== RS_EXIT_PENDING && st !== RS_PARKED) return 0;
        return engineArrive(t, e, arg);
    }
    if (cmd === CMD_PARK) {
        if (st !== RS_PLAYING && st !== RS_EXIT_PENDING) return 0;
        e.pendingExit = 0;
        e.romState = RS_PARKED;
        return 1;
    }
    if (cmd === CMD_STAY) {
        if (st !== RS_EXIT_PENDING) return 0;
        e.x = e.fromX;
        e.y = e.fromY;
        e.pendingExit = 0;
        e.romState = RS_PLAYING;
        return 1;
    }
    return 0;
}
