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
 *
 * ⛓ BLOCKS, SINKS AND BUTTONS (S8, data format 4; the maze's `step`, `blocksAfterPush`, `strikePushes`, `heldTokens`,
 * `noteLatches` are the reference). The state gains `blocks` (Uint8Array(MAX_ROOM_BLOCKS): the cell of the room's block
 * i, NO_CELL = sunk this visit or no such block; a block keeps its index, so its kind moves with it) and `latched`
 * (Uint8Array(4): bit i = the room's button i latched this visit). Both per visit: ARRIVE sets the room's own layout and
 * then latches what stands on a latch.
 *   TOKENS: the effective inventory (`effective`) is the carried counts plus, at id item_count + token, 1 for every
 *     token a button derives now: the player or a block on it, or (a latch) latched this visit. Recomputed from the
 *     state before every step, never stored (the maze's hold). A gate whose rule names a token (t.tokenGate) is
 *     evaluated over it in both gate modes.
 *   N/E/S/W → as above (the target's gates asked of the effective inventory); then a block on the target: refused unless
 *     it is walk-pushed and the cell beyond is on the grid, floor or a sink, holds no block, and (unless it sinks there)
 *     no shut gate; else the block moves there, or is gone when that cell sinks it.
 *   USE k → as above; then every block on a footprint cell (farthest along the facing first, then y, then x) whose
 *     push mask has bit k moves one cell the way the player faces, when that cell is on the grid, floor or a sink, holds
 *     no block (as moved so far) and not the player, and (unless it sinks) no gate shut for the state BEFORE the use.
 *   Every accepted step then latches each latch button the player or a block stands on.
 *
 * ⛓ PULLS (S17, the room record's pull table; the maze's `checkPulls` and the pull half of its `step` are the reference). The state gains
 * `armed` (bit i = the room's trap i), per visit: ARRIVE clears it. `pullStep` has the rule. A room with pulls has no block,
 * button or item action (features.js `pullLimits`).
 *
 * ⛓ SHARED LEVEL WORLDS, ENTRY GATES, DOORS AND LATCH EVENTS (S9, data format 5; the maze's `step`, `shutEntryAt`,
 * `hasEntryGate`, `sharedWorldCrossing` and the panel's `_executeCrossAction` are the reference).
 *   N/E/S/W → an ENTRY entry on the target whose mask has the move's bit refuses it unless its gate is open (gate 0:
 *     always). A block is never pushed (walked or struck) onto a cell by a move its ENTRY entries name, open or not.
 *   A step that lands on a cell another member of the room's shared world owns reports `cross` = that member's region
 *     id (0 = none); the engine loop raises CROSS_TAKEN (host) or switches the region itself (VANILLA). The room's
 *     per-visit state (rocks, blocks, latches, facing) is one world's: a crossing keeps it all.
 *   A latch whose event item is carried is down whatever stands on it, and is never recorded as latched (the maze's
 *     `noteLatches` skip: the record would only split the state).
 *   A door (`kind: 'door'`) is a gate like any other: nothing here reads a kind.
 *
 * ⛓ OPENED OBSTACLES (S11, data format 7; the maze's `obstacleEventsOpened`, `sidedOpeners` and `noteLatches` are the
 * reference). An accepted step reports `opens`: the checks (location ids) of what it opened, held or not:
 *   a rock it broke; a latching button it latched; a KEY-SIDE LOCK it opened (the step ended on, or left, the lock's
 *   stand cell with its gate open: the lock's bit, n_buttons + its index, joins `latched`, and its token is held for the
 *   visit); and the OPEN entry of the cell a move entered (a chest, a lock, a tree: it could only be entered open).
 *   ARRIVE reports nothing and opens no lock (it is not a step), though a latch stood on then is latched, as in the maze.
 *   A lock or a latch whose event item is carried is open already and is not recorded.
 *   The engine loop checks them as locations, before the step's own location, exit or crossing is told. A step a host must
 *   answer as a crossing reports nothing until ARRIVE(0): a refused crossing (STAY) is no step, so it opened nothing, and
 *   what it latched is put back ("The answer" below).
 *   VANILLA (no host): the check's event item is granted at once (t.checkItem), as the maze's state manager gives it.
 *
 * ⛓ ARROW TRAPS (S15, data format 7; the maze's `armedTrapAt` and the two places `step` asks it are the reference).
 *   A LANE entry (arg = the token of the room's trap group, + LANE_UNLESS) is armed while the token is held, or while it
 *   is not. The LAST test of a step, on the state AFTER it and before anything latches: N/E/S/W that would end on an
 *   armed lane cell, and a USE that moved a block while the player stands on one, are refused. So the block a push or a
 *   use moves counts where it goes, and stepping off a button counts as off. TURN, WAIT and a USE that moves no block are
 *   never refused by a lane; neither is an ARRIVE.
 *
 * ⛓ ROPES AND LIGHT POLES (S20, data format 7; the maze's `ropeTokens` and `strikeTargets` are the reference). Each is a rock.
 *   One whose token something else reads has a STRUCK button too (`BUTTON_STRUCK`): it is down, so its token is held, while
 *   its rock is broken or its event item is carried. Nothing presses it by standing on it, and it never latches. A USE
 *   pushes its blocks on the state before it and breaks its rocks; the lane test sees the state after both, so a use that
 *   cuts the rope and moves a block is judged by the lanes as the cut leaves them.
 */
import { evalBytecode } from './ruleBytecode.js';
import { KIND_ENTRY, KIND_EXIT, KIND_GATE, KIND_LANE, KIND_LOCATION, KIND_OPEN, KIND_ROCK, LANE_UNLESS, MAX_ROOM_BLOCKS, NO_CELL, NO_FACING } from './dataFormat.js';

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
    if (gateMode === GATE_MODE_HOST_GATES && !t.tokenGate?.[gateId]) {
        const i = gateId - 1;
        return ((gateBits[i >> 3] >> (i & 7)) & 1) === 1;
    }
    return evalBytecode(t.bytecode, t.gateOffset[gateId], counts);
}

/**
 * ARRIVE(entrance): the state the player starts in on that entrance's cell (a fresh visit: start facing, nothing
 * broken, the blocks where the room lays them, nothing latched but what stands on a latch now).
 */
export function arrive(t, entranceId, turn = 0, counts = null) {
    const room = t.entranceRoom[entranceId];
    const r = t.rooms[room - 1];
    const s = { room, x: t.entranceX[entranceId], y: t.entranceY[entranceId], turn,
        facing: r?.startFacing ?? NO_FACING, broken: new Uint8Array(4),
        blocks: new Uint16Array(MAX_ROOM_BLOCKS).fill(NO_CELL), latched: new Uint8Array(4) };
    if (r) for (let i = 0; i < r.blocks.length; i++) s.blocks[i] = r.blocks[i].cell;
    if (r) noteLatches(t, r, s, counts);
    return s;
}

/** The index of the block standing on `cell`, or -1. */
export function blockAt(blocks, cell) {
    if (!blocks) return -1;
    for (let i = 0; i < blocks.length; i++) if (blocks[i] === cell) return i;
    return -1;
}

function latchedBit(latched, i) {
    return latched !== undefined && latched !== null && ((latched[i >> 3] >> (i & 7)) & 1) === 1;
}

/** Is button `b` of `room` pressed now: the player or a block on its cell; a struck button (S20): its rock is broken. */
function pressedNow(room, s, b) {
    if (room.buttons[b].rock >= 0) return brokenBit(s.broken, room.buttons[b].rock);
    const cell = room.buttons[b].cell;
    return cell === s.y * room.width + s.x || blockAt(s.blocks, cell) >= 0;
}

/**
 * The effective counts: `counts` (the carried items, ids 1..item_count) and every token a button derives from the
 * state (id item_count + token = 1). A new array of item_count + token_count + 1 (the C writes the token slots of inv[]
 * in place). `counts` itself when the world has no token.
 */
export function effective(t, room, s, counts) {
    if (!t.tokenCount) return counts;
    const eff = new Uint8Array(t.itemCount + t.tokenCount + 1);
    eff.set(counts.subarray(0, t.itemCount + 1));
    for (let b = 0; b < room.buttons.length; b++) {
        const bt = room.buttons[b];
        if (bt.token === 0) continue;
        const stays = bt.latch || bt.rock >= 0;
        if (pressedNow(room, s, b) || (stays && (latchedBit(s.latched, b) || (bt.event !== 0 && counts[bt.event] >= 1)))) {
            eff[t.itemCount + bt.token] = 1;
        }
    }
    for (let i = 0; i < room.openers.length; i++) {
        if (latchedBit(s.latched, room.buttons.length + i)) eff[t.itemCount + room.openers[i].token] = 1;
    }
    return eff;
}

/**
 * The maze's `noteLatches` on a fresh state (mutated): every latch button the player or a block stands on is latched,
 * unless its event item is carried (S9: it is down already; the maze skips it). S11: after a STEP (`step` = { from, opens,
 * gateMode, gateBits }; null at ARRIVE) the key-side locks too: `from` is the cell the step left; the check of everything
 * newly latched is pushed on `opens`.
 */
function noteLatches(t, room, s, counts = null, step = null) {
    for (let b = 0; b < room.buttons.length; b++) {
        if (!room.buttons[b].latch || latchedBit(s.latched, b)) continue;
        const ev = room.buttons[b].event;
        if (ev !== 0 && counts !== null && counts[ev] >= 1) continue;
        if (!pressedNow(room, s, b)) continue;
        s.latched[b >> 3] |= 1 << (b & 7);
        if (step !== null && room.buttons[b].check !== 0) step.opens.push(room.buttons[b].check);
    }
    if (step === null) return;
    const here = s.y * room.width + s.x;
    for (let i = 0; i < room.openers.length; i++) {
        const o = room.openers[i], bit = room.buttons.length + i;
        if ((o.stand !== here && o.stand !== step.from) || latchedBit(s.latched, bit) || counts[o.event] >= 1) continue;
        if (!gateOpen(t, o.gate, effective(t, room, s, counts), step.gateMode, step.gateBits)) continue;
        s.latched[bit >> 3] |= 1 << (bit & 7);
        step.opens.push(o.check);
    }
}

/** Is any gate on `cell` shut (not open for `eff`, and no broken rock opening it)? */
function cellShut(t, room, cell, eff, gateMode, gateBits, broken) {
    const ov = room.overlay;
    for (let i = 0; i < ov.n; i++) {
        if (ov.cell[i] !== cell || ov.kind[i] !== KIND_GATE) continue;
        if (!gateOpen(t, ov.arg[i], eff, gateMode, gateBits) && !rockBrokenAt(room, cell, broken)) return true;
    }
    return false;
}

/** v5: does an ENTRY entry on `cell` stand on a move `dir` (open or not: a pushed block carries nothing)? */
function hasEntry(room, cell, dir) {
    const ov = room.overlay;
    for (let i = 0; i < ov.n; i++) if (ov.cell[i] === cell && ov.kind[i] === KIND_ENTRY && ((ov.arg2[i] >> dir) & 1)) return true;
    return false;
}

/**
 * May a block move onto (x, y), moving `dir`: on the grid, floor or a sink, no block there (`blocks`), not the player,
 * no shut gate unless it sinks, no entry gate on that move (v5).
 */
function blockMayEnter(t, room, s, blocks, x, y, dir, eff, gateMode, gateBits) {
    if (x < 0 || y < 0 || x >= room.width || y >= room.height) return false;
    const c = y * room.width + x;
    const sink = room.sinks !== null && room.sinks[c] === 1;
    if (room.walls[c] !== 0 && !sink) return false;
    if (blockAt(blocks, c) >= 0) return false;
    if (s.x === x && s.y === y) return false;
    if (!sink && cellShut(t, room, c, eff, gateMode, gateBits, s.broken)) return false;
    return !hasEntry(room, c, dir);
}

/** Block i moves to cell `c`, or is gone when `c` sinks it (blocks mutated). */
function moveBlock(room, blocks, i, c) {
    blocks[i] = room.sinks !== null && room.sinks[c] === 1 ? NO_CELL : c;
}

/** The S8 state after an accepted step (copied so a refused step changes nothing). */
function copyBlocks(s) {
    return s.blocks ? Uint16Array.from(s.blocks) : new Uint16Array(MAX_ROOM_BLOCKS).fill(NO_CELL);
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
    if (!evalBytecode(t.data, a.offCode, counts)) return null; // counts = the effective inventory (the maze's `inv`)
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
 * USE k's block pushes from `s` (the blocks after them, a copy): the footprint cells farthest along the facing first
 * (then y, then x); a block there that action k pushes moves one cell the way the player faces when `blockMayEnter`.
 */
function strikePushes(t, room, s, k, eff, gateMode, gateBits) {
    const blocks = copyBlocks(s);
    if (room.blocks.length === 0) return blocks;
    const fp = room.actions[k].footprint[s.facing];
    const dx = DX[s.facing], dy = DY[s.facing];
    // the footprint's in-grid cells, sorted (a footprint is at most a few cells: an insertion sort, as the C)
    const cx = [], cy = [];
    for (let j = 0; j < fp.length; j++) {
        const x = s.x + fp[j][0], y = s.y + fp[j][1];
        if (x < 0 || y < 0 || x >= room.width || y >= room.height) continue;
        let at = cx.length;
        const far = (x - s.x) * dx + (y - s.y) * dy;
        while (at > 0) {
            const pf = (cx[at - 1] - s.x) * dx + (cy[at - 1] - s.y) * dy;
            if (pf > far || (pf === far && (cy[at - 1] < y || (cy[at - 1] === y && cx[at - 1] < x)))) break;
            at--;
        }
        cx.splice(at, 0, x);
        cy.splice(at, 0, y);
    }
    for (let j = 0; j < cx.length; j++) {
        const i = blockAt(blocks, cy[j] * room.width + cx[j]);
        if (i < 0 || ((room.blocks[i].pushMask >> k) & 1) === 0) continue;
        const nx = cx[j] + dx, ny = cy[j] + dy;
        if (!blockMayEnter(t, room, s, blocks, nx, ny, s.facing, eff, gateMode, gateBits)) continue;
        moveBlock(room, blocks, i, ny * room.width + nx);
    }
    return blocks;
}

const hasCell = (bits, c) => ((bits[c >> 3] >> (c & 7)) & 1) !== 0;
/**
 * S17: what the room's pulls make of one step: `dir` 0..3 = the move `from` → `to`, IN_WAIT = a wait on `to` (the maze's
 * `pullsTaking`, `pullArmedAt`, `pullAfterMove` and `armedAfter`). A trap takes a move into its disc from outside it, or while it
 * is armed, unless it yields that move; it takes a wait in its disc while it is armed and its gate is open. Two takers: null, the
 * step is refused. One taker with its gate open: a move that passes arms it, any other step is reeled onto its cell. After that
 * a trap whose range does not hold the player's cell disarms. Returns { armed, x, y } (x = -1: not reeled).
 */
function pullStep(t, room, armed, from, to, dir, eff, gateMode, gateBits) {
    let taker = -1;
    let pass = false;
    for (let i = 0; i < room.pulls.length; i++) {
        const p = room.pulls[i];
        const a = (armed >> i) & 1;
        if (!hasCell(p.disc, to)) continue;
        if (dir === IN_WAIT) {
            if (!a || p.cell === to || !gateOpen(t, p.gate, eff, gateMode, gateBits)) continue;
        } else {
            if (!a && hasCell(p.disc, from)) continue;
            let m = 0;
            for (let j = 0; j < p.steps.length; j++) if (p.steps[j].cell === to) m = p.steps[j].mask;
            if ((m >> (4 + dir)) & 1) continue;
            if (taker < 0) pass = ((m >> dir) & 1) !== 0;
        }
        if (taker >= 0) return null;
        taker = i;
    }
    let x = -1;
    let y = -1;
    let land = to;
    let add = 0;
    if (taker >= 0 && (dir === IN_WAIT || gateOpen(t, room.pulls[taker].gate, eff, gateMode, gateBits))) {
        if (dir !== IN_WAIT && pass) add = 1 << taker;
        else { ({ x, y, cell: land } = room.pulls[taker]); armed &= ~(1 << taker); }
    }
    for (let i = 0; i < room.pulls.length; i++) if (!hasCell(room.pulls[i].range, land)) armed &= ~(1 << i);
    return { armed: armed | add, x, y };
}

const laneArmed = (t, arg, eff) => (eff[t.itemCount + arg % LANE_UNLESS] >= 1) !== (arg >= LANE_UNLESS);
/** S15: does the player of state `s` stand on a lane cell that is armed for it? */
function inArmedLane(t, room, s, counts) {
    const ov = room.overlay, cell = s.y * room.width + s.x;
    for (let i = 0; i < ov.n; i++) {
        if (ov.kind[i] !== KIND_LANE || ov.cell[i] !== cell) continue;
        return laneArmed(t, ov.arg[i], effective(t, room, s, counts)); // one group a room
    }
    return false;
}

/** S15: are the lanes of the room `s` is in armed? (false for a room without a trap) */
export function lanesArmed(t, s, counts) {
    const room = t.rooms[s.room - 1], i = room.overlay.kind.indexOf(KIND_LANE);
    return i >= 0 && laneArmed(t, room.overlay.arg[i], effective(t, room, s, counts));
}

/** S15: did the step from `s` to `r` move a block? */
function blocksMoved(s, r) {
    if (!s.blocks || !r.blocks) return false;
    for (let i = 0; i < r.blocks.length; i++) if (r.blocks[i] !== s.blocks[i]) return true;
    return false;
}

/**
 * One step. Returns `null` when refused, else
 * `{ room, x, y, turn, loc, locItem, exit, exitEntrance, opens }` (`locItem` = the
 * location's vanilla item id, overlay arg2; 0 = none or another player's; `opens` (S11) = the checks of what it opened).
 */
export function stepPacked(t, s, input, counts, gateMode = GATE_MODE_ROM_RULES, gateBits = null) {
    const r = stepCore(t, s, input, counts, gateMode, gateBits);
    if (r === null) return null;
    const room = t.rooms[s.room - 1];
    if ((input <= IN_W || (input >= IN_USE && blocksMoved(s, r))) && inArmedLane(t, room, r, counts)) return null;
    r.opens = [];
    if (r.broken !== undefined) for (let i = 0; i < room.rocks.length; i++) {
        if (room.rocks[i].check !== 0 && brokenBit(r.broken, i) && !brokenBit(s.broken, i)) r.opens.push(room.rocks[i].check);
    }
    if (r.latched !== undefined) noteLatches(t, room, r, counts, { from: s.y * room.width + s.x, opens: r.opens, gateMode, gateBits });
    if (r.open !== 0 && !r.opens.includes(r.open)) r.opens.push(r.open);
    r.armed ??= s.armed ?? 0;
    // the cell the step ENDS on (S17: a reel's too, so a wait can cross)
    r.cross = r.x !== s.x || r.y !== s.y ? crossAt(t, s.room, r.y * room.width + r.x) : 0;
    return r;
}

/**
 * v5: the region a step onto `cell` crosses into: the member of `room`'s shared world that owns the cell, when it is
 * not `room` itself; 0 = no crossing (no shared world, a cell with no news, or the room's own cell).
 */
export function crossAt(t, room, cell) {
    const w = t.roomWorld?.[room] ?? 0;
    if (w === 0) return 0;
    const m = t.worlds[w].owner[cell];
    if (m === 0) return 0;
    const target = t.worlds[w].members[m];
    return target === room ? 0 : target;
}

function stepCore(t, s, input, counts, gateMode, gateBits) {
    const facing = s.facing ?? NO_FACING;
    const room = t.rooms[s.room - 1];
    const latched = s.latched ? Uint8Array.from(s.latched) : undefined;
    const eff = effective(t, room, s, counts);
    if (input === IN_WAIT) {
        const waited = { room: s.room, x: s.x, y: s.y, turn: s.turn + 1, facing, broken: s.broken, blocks: s.blocks, latched,
            loc: 0, locItem: 0, exit: 0, exitEntrance: 0, open: 0 };
        if (room.pulls.length === 0) return waited;
        const here = s.y * room.width + s.x;
        const p = pullStep(t, room, s.armed ?? 0, here, here, IN_WAIT, eff, gateMode, gateBits);
        if (p === null) return null;
        if (p.x >= 0) { waited.x = p.x; waited.y = p.y; }
        waited.armed = p.armed;
        return waited;
    }
    if (input >= IN_TURN && input < IN_TURN + 4) {
        if (facing === NO_FACING) return null;
        return { room: s.room, x: s.x, y: s.y, turn: s.turn + 1, facing: input - IN_TURN, broken: s.broken, blocks: s.blocks,
            latched, loc: 0, locItem: 0, exit: 0, exitEntrance: 0, open: 0 };
    }
    if (input >= IN_USE && input < IN_USE + 8) {
        const broken = usePacked(t, room, s, input - IN_USE, eff);
        if (broken === null) return null;
        const blocks = strikePushes(t, room, s, input - IN_USE, eff, gateMode, gateBits);
        return { room: s.room, x: s.x, y: s.y, turn: s.turn + 1, facing, broken, blocks, latched,
            loc: 0, locItem: 0, exit: 0, exitEntrance: 0, open: 0 };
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
    let open = 0;
    for (let i = 0; i < ov.n; i++) {
        if (ov.cell[i] !== cell) continue;
        const kind = ov.kind[i];
        if (kind === KIND_GATE) {
            if (!gateOpen(t, ov.arg[i], eff, gateMode, gateBits) && !rockBrokenAt(room, cell, s.broken)) return null;
        } else if (kind === KIND_LOCATION) {
            loc = ov.arg[i];
            locItem = ov.arg2[i];
        } else if (kind === KIND_EXIT) {
            exit = ov.arg[i];
            exitEntrance = ov.arg2[i];
        } else if (kind === KIND_OPEN) {
            open = ov.arg[i];
        } else if (kind === KIND_ENTRY) {
            // v5: the maze's shutEntryAt (gate 0 = no entry that way)
            if ((ov.arg2[i] >> input) & 1 && (ov.arg[i] === 0 || !gateOpen(t, ov.arg[i], eff, gateMode, gateBits))) return null;
        }
    }
    if (room.pulls.length) {
        const p = pullStep(t, room, s.armed ?? 0, s.y * room.width + s.x, cell, input, eff, gateMode, gateBits);
        if (p === null) return null;
        const moved = { room: s.room, x: nx, y: ny, turn: s.turn + 1, facing: facing === NO_FACING ? NO_FACING : input, broken: s.broken,
            blocks: s.blocks, latched, loc, locItem, exit, exitEntrance, open, armed: p.armed };
        // reeled: the player ends on the trap's cell, which holds nothing (features.js `pullLimits`)
        return p.x < 0 ? moved : { ...moved, x: p.x, y: p.y, loc: 0, locItem: 0, exit: 0, exitEntrance: 0, open: 0 };
    }
    let blocks = s.blocks;
    const b = blockAt(s.blocks, cell);
    if (b >= 0) {
        if (!room.blocks[b].walk) return null;
        const bx = nx + DX[input], by = ny + DY[input];
        if (bx < 0 || by < 0 || bx >= room.width || by >= room.height) return null;
        const beyond = by * room.width + bx;
        const sink = room.sinks !== null && room.sinks[beyond] === 1;
        if (room.walls[beyond] !== 0 && !sink) return null;
        if (blockAt(s.blocks, beyond) >= 0) return null;
        if (!sink && cellShut(t, room, beyond, eff, gateMode, gateBits, s.broken)) return null;
        if (hasEntry(room, beyond, input)) return null; // v5: the maze's hasEntryGate
        blocks = copyBlocks(s);
        moveBlock(room, blocks, b, beyond);
    }
    return { room: s.room, x: nx, y: ny, turn: s.turn + 1, facing: facing === NO_FACING ? NO_FACING : input, broken: s.broken,
        blocks, latched, loc, locItem, exit, exitEntrance, open };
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
 *
 * ⛓ S9, a CROSSING inside a shared level world (planner ruling 2026-12-14 Q1 (a), under ⚖ the maintainer bc3ffd02):
 *   the step is taken (location bit included), then host: CROSS_TAKEN (event type 2, arg = the region crossed into),
 *   EXIT_PENDING, `pendingCross` = that region; VANILLA: the region is switched at once. A step that both crosses and
 *   lands on an exit tile (the tile belongs to the region crossed into) keeps the exit (`exitAfterCross`) and raises
 *   it once the crossing is answered (VANILLA: takes it).
 *   The answer: ARRIVE (any arg; the host sends 0) = the region is the crossed-into one, the player stays on the cell,
 *   every per-visit state is kept; STAY = back on the from-cell, the region unchanged, the exit dropped, and (S11)
 *   the step undone: blocks, latches, facing and the count are as before it; PARK parks. The maze does the same when its
 *   gate refuses a crossing (`executeMazeEntry`), and so does the app's JS panel.
 *
 * ⛓ S12, a REFUSED EXIT (engine 0.12.0): a refused exit changes nothing (⚖ the maintainer 2026-12-16 691fd225), so STAY
 *   undoes the step as it does a crossing's (`undoStep`), and takes back exactly the checks the step set (`marked`: not
 *   one that was set before it, not one in loc_known). A host sees those checks with the event and must not pass them on
 *   before it has answered (apnesHost.js holds them). After an ACCEPTED crossing in the same step only the region stays
 *   the new one (⚖ the maintainer 2026-12-17 452d67bc).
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
export const EVENT_CROSS_TAKEN = 2;
export const COUNT_MAX = 255;

/** A fresh engine record: host mode starts in AWAIT_ARRIVAL, vanilla in VANILLA (not yet arrived), with the world's starting items. */
export function createEngine(t, vanilla = false) {
    const locBytes = Math.max(1, (t.locationCount + 7) >> 3);
    const e = {
        vanilla: vanilla ? 1 : 0,
        romState: vanilla ? RS_VANILLA : RS_AWAIT_ARRIVAL,
        room: 0, x: 0, y: 0, turn: 0,
        facing: NO_FACING, broken: new Uint8Array(4),
        blocks: new Uint16Array(MAX_ROOM_BLOCKS).fill(NO_CELL), latched: new Uint8Array(4), // S8, per visit
        armed: 0, // S17, per visit: bit i = the room's trap i
        sel: 0, // the selected action (S7 pad layer): its name index, 0 = none chosen yet; world-wide, kept across rooms
        fromX: 0, fromY: 0,
        counts: new Uint8Array(t.itemCount + 1),
        locChecked: new Uint8Array(locBytes),
        locKnown: new Uint8Array(locBytes),
        locSeq: 0,
        eventSeq: 0, eventType: 0, eventArg: 0,
        pendingExit: 0,
        pendingCross: 0, exitAfterCross: 0, exitAfterCrossEntrance: 0, locAfterCross: 0, // S9
        opensAfterCross: [], // S11: what the crossing step opened, told once it is accepted
        before: null, marked: [], // S12: what a refusal puts back (a step a host must answer), and the checks that step set
        itemsProcessed: 0,
        goal: 0,
        vanillaGrants: 0,
    };
    if (vanilla) for (const id of t.startItems) engineGrant(t, e, id);
    return e;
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
    const s = arrive(t, entranceId, e.turn, e.counts);
    e.room = s.room;
    e.x = s.x;
    e.y = s.y;
    e.facing = s.facing;
    e.broken = s.broken;
    e.blocks = s.blocks;
    e.latched = s.latched;
    e.armed = 0;
    e.pendingExit = 0;
    e.pendingCross = 0;
    e.exitAfterCross = 0;
    e.locAfterCross = 0;
    dropOpens(e);
    e.romState = e.vanilla ? RS_VANILLA : RS_PLAYING;
    engineSelectOnArrive(t, e); // S7: the selection at a room load (the pad layer, below)
    return 1;
}

/** S11: nothing is waiting on a crossing's answer any more. */
function dropOpens(e) {
    e.opensAfterCross = [];
}

/** S12: the step a host refused did not happen: everything but the region is as before it, its own checks included. */
function undoStep(e) {
    e.x = e.fromX;
    e.y = e.fromY;
    if (e.before === null) return;
    e.blocks = e.before.blocks;
    e.latched = e.before.latched;
    e.armed = e.before.armed;
    e.facing = e.before.facing;
    e.turn -= 1;
    for (let i = 0; i < e.marked.length; i++) e.locChecked[(e.marked[i] - 1) >> 3] &= ~(1 << ((e.marked[i] - 1) & 7));
    if (e.marked.length !== 0) e.locSeq = (e.locSeq + 1) & 0xFF; // the bits changed: the host reads them again
    e.before = null;
    e.marked = [];
}

/** The exit a step landed on (spec §6.2): VANILLA takes it, a host is told (EXIT_TAKEN + EXIT_PENDING). */
function engineTakeExit(t, e, exit, exitEntrance) {
    if (e.vanilla) {
        if (exitEntrance !== 0) engineArrive(t, e, exitEntrance);
        return;
    }
    e.eventType = EVENT_EXIT_TAKEN;
    e.eventArg = exit;
    e.eventSeq = (e.eventSeq + 1) & 0xFF;
    e.pendingExit = exit;
    e.romState = RS_EXIT_PENDING;
}

/**
 * One input in a playable state. Returns stepPacked's result (null = refused, nothing
 * changes and no step is counted, spec §10).
 */
export function engineInput(t, e, input, gateMode = GATE_MODE_ROM_RULES, gateBits = null) {
    const mode = e.vanilla ? GATE_MODE_ROM_RULES : gateMode; // spec §8: VANILLA is ROM_RULES
    const r = stepPacked(t, { room: e.room, x: e.x, y: e.y, turn: e.turn, facing: e.facing, broken: e.broken, blocks: e.blocks,
        latched: e.latched, armed: e.armed }, input, e.counts, mode, gateBits);
    if (r === null) {
        // the maze's facingAfterBump: a refused move still turns a player who has a facing
        if (input >= IN_N && input <= IN_W && e.facing !== NO_FACING) e.facing = input;
        return null;
    }
    e.before = { blocks: e.blocks, latched: e.latched, facing: e.facing, armed: e.armed };
    e.marked = [];
    e.fromX = e.x;
    e.fromY = e.y;
    e.x = r.x;
    e.y = r.y;
    e.turn = r.turn;
    e.facing = r.facing;
    e.broken = r.broken;
    e.blocks = r.blocks;
    e.latched = r.latched;
    e.armed = r.armed;
    // S11: what a crossing step opened is told only once a host accepts it (a refused one opened nothing)
    if (r.cross === 0 || e.vanilla) engineCheckOpens(t, e, r.opens);
    // S9: a crossing is answered first: the location the step
    // landed on is checked on ARRIVE(0), never on STAY (planner ruling 2026-12-14 Q1 (a): a refused crossing is no step)
    if (r.cross !== 0) {
        if (e.vanilla) {
            e.room = r.cross; // S9: no host, the ROM crosses itself
        } else {
            e.eventType = EVENT_CROSS_TAKEN;
            e.eventArg = r.cross;
            e.eventSeq = (e.eventSeq + 1) & 0xFF;
            e.pendingCross = r.cross;
            e.exitAfterCross = r.exit;
            e.exitAfterCrossEntrance = r.exitEntrance;
            e.locAfterCross = r.loc;
            e.opensAfterCross = r.opens;
            e.romState = RS_EXIT_PENDING;
            return r;
        }
    }
    engineCheckLoc(t, e, r.loc, r.locItem);
    if (r.exit !== 0) engineTakeExit(t, e, r.exit, r.exitEntrance);
    return r;
}

/** S11: the checks of what a step opened (one already known or checked is done); VANILLA gives each its event item. */
function engineCheckOpens(t, e, opens) {
    for (let i = 0; i < opens.length; i++) engineCheckLoc(t, e, opens[i], t.checkItem[opens[i]]);
}

/** Spec §6.4: the location's bit (one loc_checked or loc_known already has is done); VANILLA grants its item. */
function engineCheckLoc(t, e, loc, locItem) {
    if (loc === 0) return;
    const i = loc - 1;
    const b = i >> 3;
    const m = 1 << (i & 7);
    if (((e.locChecked[b] | e.locKnown[b]) & m) !== 0) return;
    e.locChecked[b] |= m;
    e.marked.push(loc);
    e.locSeq = (e.locSeq + 1) & 0xFF;
    if (e.vanilla && locItem !== 0) {
        engineGrant(t, e, locItem);
        e.vanillaGrants += 1;
    }
}

/** A host command (spec §6.2). Returns 1 when carried out, 0 when ignored (the C acks both). */
export function engineCommand(t, e, cmd, arg) {
    if (e.vanilla) return 0;
    const st = e.romState;
    if (cmd === CMD_ARRIVE) {
        if (st !== RS_AWAIT_ARRIVAL && st !== RS_PLAYING && st !== RS_EXIT_PENDING && st !== RS_PARKED) return 0;
        if (st === RS_EXIT_PENDING && e.pendingCross !== 0) {
            // S9: the crossing is answered: the region changes, nothing else does; then the exit the step landed on
            e.room = e.pendingCross;
            e.pendingCross = 0;
            e.romState = RS_PLAYING;
            engineCheckOpens(t, e, e.opensAfterCross);
            dropOpens(e);
            engineCheckLoc(t, e, e.locAfterCross, 0); // the step's location, filed under the region arrived in
            e.locAfterCross = 0;
            const x = e.exitAfterCross;
            e.exitAfterCross = 0;
            if (x !== 0) engineTakeExit(t, e, x, e.exitAfterCrossEntrance);
            return 1;
        }
        return engineArrive(t, e, arg);
    }
    if (cmd === CMD_PARK) {
        if (st !== RS_PLAYING && st !== RS_EXIT_PENDING) return 0;
        e.pendingExit = 0;
        e.pendingCross = 0;
        e.exitAfterCross = 0;
        e.locAfterCross = 0;
        dropOpens(e);
        e.romState = RS_PARKED;
        return 1;
    }
    if (cmd === CMD_STAY) {
        if (st !== RS_EXIT_PENDING) return 0;
        undoStep(e);
        e.pendingExit = 0;
        e.pendingCross = 0;
        e.exitAfterCross = 0;
        e.locAfterCross = 0;
        dropOpens(e);
        e.romState = RS_PLAYING;
        return 1; // the stance changed, so its tokens do; nothing new is latched (not a step)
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

/** The engine record's effective counts (its carried counts and the tokens its state derives). */
export function engineEffective(t, e) {
    const room = t.rooms[e.room - 1];
    return room ? effective(t, room, e, e.counts) : e.counts;
}

/** The selectable entries now (names): this room's usable actions in name order, then Wait. [] without facing. */
export function engineEntries(t, e) {
    const room = t.rooms[e.room - 1];
    if (!room || e.facing === NO_FACING) return [];
    const out = [];
    for (let name = 1; name <= t.actionNames; name++) {
        const k = roomActionIndex(room, name);
        if (k >= 0 && actionUsable(t, room, k, engineEffective(t, e))) out.push(name);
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
