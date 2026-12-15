/**
 * jsReference.mjs — the JS maze engine as the ROM's reference (nes-maze-rom S3b, plan §5).
 *
 * The ROM differential and packedStepper's own pins walk a whole multi-room world with
 * `mazeRoomEngine.step`, one room world at a time, exactly as procgenPlayer would:
 *   - host mode: `step(world, state, input, inventoryOverride)` with the counts the ring
 *     has applied (a location cell grants nothing locally, spec §6.3);
 *   - vanilla mode: `step(world, state, input)` with no override, so the maze's own
 *     pickup (`getItem`) fills `state.inventory` (spec §8);
 *   - an exit tile: `getExitAt` names the exit, and `resolveMazeArrival` (the maze's own
 *     answer, asked as procgenPlayer asks it) names where it lands; null → the target
 *     room's `entrance`.
 * Nothing here reads the packed bytes: names and cells come from the maze worlds, so the
 * comparison against packedStepper / the ROM is between two independent derivations.
 */
import {
    createState, facingAfterBump, getExitAt, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT, posKey, step,
    TURN_PREFIX, USE_PREFIX,
} from '../../frontend/modules/mazeRoom/mazeRoomEngine.js';
import { resolveMazeArrival } from '../../frontend/modules/mazeRoom/mazeArrival.js';
import { entranceName, exitName } from '../../frontend/modules/nesRom/exitTable.js';

/** packedStepper input number → the maze's input. */
export const JS_INPUTS = [INPUT_N, INPUT_E, INPUT_S, INPUT_W, INPUT_WAIT];
export const INPUT_NAMES = ['N', 'E', 'S', 'W', 'WAIT'];
export const INPUT_OF = { N: 0, E: 1, S: 2, W: 3, WAIT: 4 };
/** S7: packedStepper's TURN_<d> = 5 + d and USE k = 9 + k (k = the room's action, in id order). */
export const IN_TURN = 5;
export const IN_USE = 9;
const DIR_NAMES = ['N', 'E', 'S', 'W'];
/** A name for any packed input (S7's TURN/USE included). */
export function inputName(input) {
    if (input < IN_TURN) return INPUT_NAMES[input];
    if (input < IN_USE) return `TURN_${DIR_NAMES[input - IN_TURN]}`;
    return `USE ${input - IN_USE}`;
}

/** The maze's input for packed input `input` in room world `world` (USE k: the room's k-th action id, sorted). */
function mazeInput(world, input) {
    if (input < IN_TURN) return JS_INPUTS[input];
    if (input < IN_USE) return `${TURN_PREFIX}${JS_INPUTS[input - IN_TURN]}`;
    const ids = Object.keys(world.actionLib ?? {}).sort();
    const id = ids[input - IN_USE];
    return id === undefined ? null : `${USE_PREFIX}${id}`;
}

/** Where an exit tile of `room` lands: `{ room, x, y, entrance }` (entrance = the manifest's entrance NAME). */
export function exitArrival(rooms, room, exitEntry) {
    const target = exitEntry.targetRegion;
    const into = rooms.get(target);
    if (!into) throw new Error(`jsReference: exit of ${room} leads to ${target}, not a maze room`);
    const ap = exitEntry.exitName ?? exitEntry.exit_id;
    const a = resolveMazeArrival(into, { exit_id: exitEntry.targetExitId ?? ap, source_region: room });
    const cell = a ?? into.entrance;
    return { room: target, x: cell.x, y: cell.y, entrance: entranceName(target, cell.x, cell.y) };
}

/**
 * A walker over the JS worlds. `vanilla` = the maze's own pickups (no override).
 * `startRoom` / `x` / `y`: where it starts (the start entrance).
 */
export function createJsWalker(rooms, { vanilla, room, x, y }) {
    const w = {
        rooms, vanilla: !!vanilla, room,
        state: null,
        override: new Map(), // host mode: the ring's counts (count ≥ 1 only)
        checked: new Set(), // location names stepped on (the ROM's loc_checked)
    };
    w.state = createState(rooms.get(room));
    w.state.player_pos = { x, y };
    return w;
}

/** Host mode: the ring applied one more of `item`. */
export function jsGrant(w, item) {
    w.override.set(item, (w.override.get(item) ?? 0) + 1);
}

/** The held inventory as `Map<name, count>`: host = the override, vanilla = step's own Set (count 1). */
export function jsHeld(w) {
    if (!w.vanilla) return new Map(w.override);
    const inv = w.state.inventory;
    if (inv instanceof Map) return new Map(inv);
    return new Map([...inv].map((n) => [n, 1]));
}

/**
 * One input. Returns `null` when `step` refuses, else `{ loc, exit }`: the location name
 * newly landed on (or null) and the exit tile landed on (`{ name, arrival }` or null).
 * In vanilla mode the exit is taken here (the walker moves to the arrival); in host
 * mode the caller decides (`jsArrive` / `jsStay`).
 */
export function jsInput(w, input) {
    const world = w.rooms.get(w.room);
    const mi = mazeInput(world, input);
    const next = mi === null ? null : step(world, w.state, mi, w.vanilla ? undefined : w.override);
    if (next === null) {
        // the maze's facingAfterBump (mazeQueueExecutor): a refused MOVE still turns a player who has a facing
        if (input < INPUT_OF.WAIT) w.state = facingAfterBump(w.state, mi) ?? w.state;
        return null;
    }
    const prev = w.state.player_pos;
    w.prev = { x: prev.x, y: prev.y };
    w.state = next;
    if (input >= INPUT_OF.WAIT) return { loc: null, exit: null };
    const p = next.player_pos;
    const locName = world.itemLocationNames?.get(posKey(p.x, p.y)) ?? null;
    let loc = null;
    if (locName && !w.checked.has(locName)) { w.checked.add(locName); loc = locName; }
    const e = getExitAt(world, p.x, p.y);
    let exit = null;
    if (e) {
        exit = { name: exitName(w.room, e.exitName ?? e.exit_id), arrival: exitArrival(w.rooms, w.room, e) };
        if (w.vanilla) jsArrive(w, exit.arrival);
    }
    return { loc, exit };
}

/** ARRIVE: the walker lands on `{room, x, y}`; the turn and (vanilla) inventory carry over. */
export function jsArrive(w, at) {
    const turn = w.state.turn;
    const inv = w.state.inventory;
    w.room = at.room;
    w.state = createState(w.rooms.get(at.room));
    w.state.player_pos = { x: at.x, y: at.y };
    w.state.turn = turn;
    w.state.inventory = inv;
}

/** STAY: back on the cell the exit was stepped onto from; the step stays counted. */
export function jsStay(w) {
    w.state = { ...w.state, player_pos: { x: w.prev.x, y: w.prev.y } };
}
