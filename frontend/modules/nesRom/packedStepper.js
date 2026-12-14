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
 *
 * ⛓ ITEM ACTIONS (S7, data format 3; the maze's `step` is the reference: TURN_<dir>, USE:<id>, `strikeTargets`).
 * A room with item actions gives the state a `facing` (0 N, 1 E, 2 S, 3 W; NO_FACING in a room without) and a
 * `broken` bit set (Uint8Array(4), bit i = the room's rock i, struck this visit). Both are per visit: ARRIVE sets
 * the room's start facing and clears `broken`.
 *   N/E/S/W → as above; a GATE entry on a cell whose ROCK entry is broken is open; the move turns the player.
 *   TURN_<d> (IN_TURN + d) → facing = d, turn + 1 (refused in a room without facing).
 *   USE k (IN_USE + k, k = the room's action index) → refused without facing, for k past the room's actions, or when
 *     the action's needed items (its bytecode) are not held; else turn + 1, and every rock not yet broken is broken
 *     that the action strikes through a footprint cell (the rock's through-mask has bit k) or from this stance
 *     (cell, facing, k). A use that hits nothing is still a step (⚖ "use at air" is legal).
 *   A REFUSED move still turns the player (the maze's `facingAfterBump`, which its queue executor applies): the
 *   engine loop does that, the step stays refused.
 */
import { evalBytecode } from './ruleBytecode.js';
import { KIND_EXIT, KIND_GATE, KIND_LOCATION, KIND_ROCK, NO_FACING } from './dataFormat.js';

export const IN_N = 0;
export const IN_E = 1;
export const IN_S = 2;
export const IN_W = 3;
export const IN_WAIT = 4;
/** v3: TURN_<d> = IN_TURN + d (d: 0 N .. 3 W). */
export const IN_TURN = 5;
/** v3: USE of the room's action k = IN_USE + k (k < 8). */
export const IN_USE = 9;
export { NO_FACING };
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

/** ARRIVE(entrance): the state the player starts in on that entrance's cell (a fresh visit: start facing, nothing broken). */
export function arrive(t, entranceId, turn = 0) {
    const room = t.entranceRoom[entranceId];
    return { room, x: t.entranceX[entranceId], y: t.entranceY[entranceId], turn,
        facing: t.rooms[room - 1]?.startFacing ?? NO_FACING, broken: new Uint8Array(4) };
}

function brokenBit(broken, i) {
    return broken !== undefined && broken !== null && ((broken[i >> 3] >> (i & 7)) & 1) === 1;
}

/** True when the cell carries a ROCK entry whose rock is broken (this visit). */
function rockBrokenAt(room, cell, broken) {
    const ov = room.overlay;
    for (let i = 0; i < ov.n; i++) {
        if (ov.cell[i] === cell && ov.kind[i] === KIND_ROCK && brokenBit(broken, ov.arg[i])) return true;
    }
    return false;
}

/** USE of the room's action k from (x, y, facing): the new broken bits (a copy), or null when refused. */
function usePacked(t, room, s, k, counts) {
    if (s.facing === NO_FACING || s.facing === undefined || k >= room.actions.length) return null;
    const a = room.actions[k];
    if (!evalBytecode(t.data, a.offCode, counts)) return null;
    const broken = new Uint8Array(4);
    if (s.broken) broken.set(s.broken);
    const fp = a.footprint[s.facing];
    const ov = room.overlay;
    for (let j = 0; j < fp.length; j++) {
        const cx = s.x + fp[j][0];
        const cy = s.y + fp[j][1];
        if (cx < 0 || cy < 0 || cx >= room.width || cy >= room.height) continue;
        const cell = cy * room.width + cx;
        for (let i = 0; i < ov.n; i++) {
            if (ov.cell[i] !== cell || ov.kind[i] !== KIND_ROCK) continue;
            const r = ov.arg[i];
            if ((room.rocks[r].throughMask >> k) & 1) broken[r >> 3] |= 1 << (r & 7);
        }
    }
    const here = s.y * room.width + s.x;
    for (let r = 0; r < room.rocks.length; r++) {
        const st = room.rocks[r].stances;
        for (let j = 0; j < st.length; j++) {
            if (st[j].cell === here && st[j].facing === s.facing && st[j].k === k) broken[r >> 3] |= 1 << (r & 7);
        }
    }
    return broken;
}

/**
 * One step. Returns `null` when refused, else
 * `{ room, x, y, turn, loc, locItem, exit, exitEntrance }` (`locItem` = the
 * location's vanilla item id, overlay arg2; 0 = none or another player's).
 */
export function stepPacked(t, s, input, counts, gateMode = GATE_MODE_ROM_RULES, gateBits = null) {
    const facing = s.facing ?? NO_FACING;
    const room = t.rooms[s.room - 1];
    if (input === IN_WAIT) {
        return { room: s.room, x: s.x, y: s.y, turn: s.turn + 1, facing, broken: s.broken, loc: 0, locItem: 0, exit: 0, exitEntrance: 0 };
    }
    if (input >= IN_TURN && input < IN_TURN + 4) {
        if (facing === NO_FACING) return null;
        return { room: s.room, x: s.x, y: s.y, turn: s.turn + 1, facing: input - IN_TURN, broken: s.broken, loc: 0, locItem: 0, exit: 0, exitEntrance: 0 };
    }
    if (input >= IN_USE && input < IN_USE + 8) {
        const broken = usePacked(t, room, s, input - IN_USE, counts);
        if (broken === null) return null;
        return { room: s.room, x: s.x, y: s.y, turn: s.turn + 1, facing, broken, loc: 0, locItem: 0, exit: 0, exitEntrance: 0 };
    }
    if (input < 0 || input > 3) return null;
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
            if (!gateOpen(t, ov.arg[i], counts, gateMode, gateBits) && !rockBrokenAt(room, cell, s.broken)) return null;
        } else if (kind === KIND_LOCATION) {
            loc = ov.arg[i];
            locItem = ov.arg2[i];
        } else if (kind === KIND_EXIT) {
            exit = ov.arg[i];
            exitEntrance = ov.arg2[i];
        }
    }
    return { room: s.room, x: nx, y: ny, turn: s.turn + 1, facing: facing === NO_FACING ? NO_FACING : input, broken: s.broken,
        loc, locItem, exit, exitEntrance };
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
        facing: NO_FACING, broken: new Uint8Array(4),
        sel: 0, // the selected action (S7 pad layer): its name index, 0 = none chosen yet; world-wide, kept across rooms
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
    e.facing = s.facing;
    e.broken = s.broken;
    e.pendingExit = 0;
    e.romState = e.vanilla ? RS_VANILLA : RS_PLAYING;
    engineSelectOnArrive(t, e); // S7: the selection at a room load (the pad layer, below)
    return 1;
}

/**
 * One input in a playable state. Returns stepPacked's result (null = refused, nothing
 * changes and no step is counted, spec §10).
 */
export function engineInput(t, e, input, gateMode = GATE_MODE_ROM_RULES, gateBits = null) {
    const mode = e.vanilla ? GATE_MODE_ROM_RULES : gateMode; // spec §8: VANILLA is ROM_RULES
    const r = stepPacked(t, { room: e.room, x: e.x, y: e.y, turn: e.turn, facing: e.facing, broken: e.broken }, input, e.counts, mode, gateBits);
    if (r === null) {
        // the maze's facingAfterBump: a refused move still turns a player who has a facing
        if (input >= IN_N && input <= IN_W && e.facing !== NO_FACING) e.facing = input;
        return null;
    }
    e.fromX = e.x;
    e.fromY = e.y;
    e.x = r.x;
    e.y = r.y;
    e.turn = r.turn;
    e.facing = r.facing;
    e.broken = r.broken;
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

/*
 * ── THE PAD LAYER AND THE SELECTION (S7): which input a press makes in a room with item actions ──
 *
 * ⚠ PLAYER-VISIBLE (⚖ the maintainer 2026-12-14 4f7f35ae, bdd7c58b, 58f0a8b1, c99a6f27). The step above takes
 * TURN_<d> / USE k / WAIT whatever the buttons are; this layer and the C's handle_input / menu_input map the pad.
 * In a room WITHOUT item actions nothing changes from 0.6.0 (the d-pad moves, A = WAIT).
 *   The ENTRIES (`engineEntries`): the actions this room has and can use now, in name order, then Wait (name n+1),
 *   always usable. `e.sel` is the selected entry's name (0 = none yet), world-wide.
 *   Room load (`engineArrive`): the selection stays if it is still an entry, else it becomes the first entry.
 *   d-pad           → move (a refused move still turns: engineInput)
 *   B held + d-pad  → TURN_<d>
 *   A               → the selected entry: Wait → WAIT; an action of this room → USE k (refused if it cannot be used);
 *                     anything else (none selected yet) → the first entry is selected and used.
 *   Select          → the next entry (cyclic). Never an input.
 *   The pause menu (`engineMenuMove`): the d-pad moves the marker over the entries, and moving it IS the selection
 *   (left/up = previous, right/down = next, cyclic); Select = next; A does nothing; Start closes.
 */

/** The Wait entry's name: one past the world's actions. */
export const waitName = (t) => t.actionNames + 1;

/** The room's action index of name `name`, or -1. */
function roomActionIndex(room, name) {
    for (let k = 0; k < room.actions.length; k++) if (room.actions[k].name === name) return k;
    return -1;
}

function actionUsable(t, room, k, counts) {
    return evalBytecode(t.data, room.actions[k].offCode, counts);
}

/** The selectable entries now (names): this room's usable actions in name order, then Wait. [] without facing. */
export function engineEntries(t, e) {
    const room = t.rooms[e.room - 1];
    if (!room || e.facing === NO_FACING) return [];
    const out = [];
    for (let name = 1; name <= t.actionNames; name++) {
        const k = roomActionIndex(room, name);
        if (k >= 0 && actionUsable(t, room, k, e.counts)) out.push(name);
    }
    out.push(waitName(t));
    return out;
}

/** Room load: keep the selection if it is still an entry, else the first entry. */
export function engineSelectOnArrive(t, e) {
    const list = engineEntries(t, e);
    if (list.length && !list.includes(e.sel)) e.sel = list[0];
}

/** Move the selection `delta` entries (cyclic); a selection not listed moves from before the first. */
export function engineSelectStep(t, e, delta) {
    const list = engineEntries(t, e);
    if (!list.length) return;
    const i = list.indexOf(e.sel);
    const at = i < 0 ? (delta > 0 ? -1 : 0) : i;
    e.sel = list[(((at + delta) % list.length) + list.length) % list.length];
}
export const engineSelectNext = (t, e) => engineSelectStep(t, e, 1);

/** A: the input for the selected entry, or -1 = no input. */
export function enginePadA(t, e) {
    const room = t.rooms[e.room - 1];
    if (!room || e.facing === NO_FACING) return IN_WAIT;
    if (e.sel === waitName(t)) return IN_WAIT;
    let k = e.sel === 0 ? -1 : roomActionIndex(room, e.sel);
    if (k < 0) {
        const list = engineEntries(t, e);
        e.sel = list[0];
        if (e.sel === waitName(t)) return IN_WAIT;
        k = roomActionIndex(room, e.sel);
    }
    return IN_USE + k;
}

/** The input a pad press makes: `dir` 0..3 or -1, `a`, `select` (new presses), `bHeld`. -1 = no input. */
export function enginePad(t, e, { dir = -1, a = false, select = false, bHeld = false }) {
    if (e.facing === NO_FACING) {
        if (dir >= 0) return dir;
        return a ? IN_WAIT : -1;
    }
    if (select) { engineSelectNext(t, e); return -1; }
    if (dir >= 0) return bHeld ? IN_TURN + dir : dir;
    if (a) return enginePadA(t, e);
    return -1;
}

/** A press while the pause menu is open (never an input): the d-pad / Select move the selection. */
export function engineMenuMove(t, e, { dir = -1, select = false }) {
    if (select) engineSelectStep(t, e, 1);
    else if (dir === IN_N || dir === IN_W) engineSelectStep(t, e, -1);
    else if (dir === IN_E || dir === IN_S) engineSelectStep(t, e, 1);
}
