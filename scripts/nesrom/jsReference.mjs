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
 *
 * S9, a SHARED LEVEL WORLD: the walker's `room` is the AP region; its world is the carrier's (`carrier`). A move onto
 * a cell another region owns is a crossing, as the maze panel's `_executeCrossAction` makes it: the crossing is asked
 * of `sharedWorldCrossing` for the cell the step ends on (S17: a move's or a reeled WAIT's); VANILLA switches the region; a host answers it (`jsCross` / `jsStay`).
 * S11, OPENED OBSTACLES: the events a step opened are `obstacleEventsOpened`'s (the maze's own answer; S14 `stepOpens` adds a remembered chest), checked once each
 * as the panel's collector does; VANILLA holds the event's item at once. A host answers a crossing first, and a
 * refused one (`jsStay`) is no step: it latched and opened nothing (as `executeMazeEntry` when its gate refuses).
 * S12, a REFUSED EXIT is no step either (⚖ the maintainer 2026-12-16 691fd225): `jsStay` puts back the state before it and
 * takes back the checks the step made. The app's panel asks first and makes none; here they are made and taken back, as
 * the ROM does it, so that a check told before the answer shows as a difference (`rig.compare`'s `told`).
 * An exit lands where the panel's `mazeSpawn` (over procgenPlayer's `arrivedFromFor`) puts the player.
 */
import {
    createState, latchCells, facingAfterBump, getExitAt, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT, posKey, step,
    TURN_PREFIX, USE_PREFIX, sharedWorldCrossing,
} from '../../frontend/modules/mazeRoom/mazeRoomEngine.js';
import { stepOpens } from '../../frontend/modules/nesRom/rememberedPlaces.js';
import { mazeSpawn } from '../../frontend/modules/mazeRoom/mazeArrival.js';
import { arrivedFromFor } from '../../frontend/modules/procgenPlayer/procgenPlayerEngine.js';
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

/** The world a region plays in (`carrier`: region → the name its world is under; absent = its own). */
export const worldOfRegion = (rooms, carrier, region) => rooms.get(carrier?.get(region) ?? region);

/** Where an exit tile of `room` lands: `{ room, x, y, entrance }` (entrance = the manifest's entrance NAME). */
export function exitArrival(rooms, room, exitEntry, carrier = null) {
    const target = exitEntry.targetRegion;
    const into = worldOfRegion(rooms, carrier, target);
    if (!into) throw new Error(`jsReference: exit of ${room} leads to ${target}, not a maze room`);
    const warehouse = { get: (r) => { const w = worldOfRegion(rooms, carrier, r); return w ? { world: w } : undefined; } };
    const arrivedFrom = arrivedFromFor(warehouse, { exitName: exitEntry.exitName ?? exitEntry.exit_id, sourceRegion: room });
    const cell = mazeSpawn(into, arrivedFrom, target).spawnAt ?? into.entrance;
    return { room: target, x: cell.x, y: cell.y, entrance: entranceName(target, cell.x, cell.y) };
}

/**
 * A fresh visit with the player put on (x, y): a latching button there is pressed at once, as at any start (`createState`), but
 * not recorded while its event is carried (the maze's `noteLatches`; S22: level 40 has a region that begins on one).
 */
function stateAt(world, x, y, held = new Map()) {
    const state = createState({ ...world, entrance: { ...world.entrance, x, y } });
    if (state.latched?.length) {
        const carried = new Set(latchCells(world).filter(({ entry }) => entry.latch.event && held.has(entry.latch.event)).map(({ key }) => key));
        state.latched = state.latched.filter((key) => !carried.has(key));
    }
    return state;
}

/**
 * A walker over the JS worlds. `vanilla` = the maze's own pickups (no override).
 * `startRoom` / `x` / `y`: where it starts (the start entrance). `startItems` (S22): the names a `vanilla` one begins with.
 */
export function createJsWalker(rooms, { vanilla, room, x, y, carrier = null, startItems = [] }) {
    const w = {
        rooms, carrier, vanilla: !!vanilla, room,
        state: null,
        override: new Map(), // host mode: the ring's counts (count ≥ 1 only)
        checked: new Set(), // location names stepped on (the ROM's loc_checked)
    };
    w.state = stateAt(worldOfRegion(rooms, carrier, room), x, y);
    if (vanilla && startItems.length) {
        w.state.inventory = new Map(); // counted: a rule may ask for more than one
        for (const n of startItems) w.state.inventory.set(n, (w.state.inventory.get(n) ?? 0) + 1);
    }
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
    const world = worldOfRegion(w.rooms, w.carrier, w.room);
    const mi = mazeInput(world, input);
    const next = mi === null ? null : step(world, w.state, mi, w.vanilla ? undefined : w.override);
    const at = next?.player_pos;
    const moved = !!at && (at.x !== w.state.player_pos.x || at.y !== w.state.player_pos.y);
    // the crossing is the one of the cell the step ENDS on: a pull's reel can end elsewhere, on a WAIT too (S17,
    // ⚖ the maintainer 2026-12-20 a8132c46 "Where they land")
    const crossing = moved && world.sharedWorld ? sharedWorldCrossing(world, w.room, at.x, at.y) : null;
    if (next === null) {
        // the maze's facingAfterBump (mazeQueueExecutor): a refused MOVE still turns a player who has a facing
        if (input < INPUT_OF.WAIT) w.state = facingAfterBump(w.state, mi) ?? w.state;
        return null;
    }
    const opened = stepOpens(world, w.state, next);
    const before = w.state;
    w.state = next;
    w.before = before; // what a refusal puts back
    w.made = []; // the checks this step made
    w.asked = crossing && !w.vanilla ? { opened } : null;
    if (!w.asked) jsOpen(w, opened);
    if (!moved) return { loc: null, exit: null, cross: null, opened };
    let cross = null;
    if (crossing) {
        cross = { sourceRegion: crossing.sourceRegion, targetRegion: crossing.targetRegion, exitName: crossing.exitName };
        if (w.vanilla) w.room = crossing.targetRegion;
    }
    // the region the step's exit belongs to: the one crossed into (its answer comes first)
    const region = crossing ? crossing.targetRegion : w.room;
    const p = next.player_pos;
    const locName = world.itemLocationNames?.get(posKey(p.x, p.y)) ?? null;
    let loc = null;
    if (locName && !w.checked.has(locName)) {
        // a host answers a crossing first: its check waits for jsCross
        if (cross && !w.vanilla) cross.loc = locName; else { jsCheck(w, locName); loc = locName; }
    }
    const e = getExitAt(world, p.x, p.y);
    let exit = null;
    if (e) {
        exit = { name: exitName(region, e.exitName ?? e.exit_id), arrival: exitArrival(w.rooms, region, e, w.carrier) };
        if (w.vanilla) jsArrive(w, exit.arrival);
    }
    return { loc, exit, cross, opened };
}

function jsCheck(w, name) {
    w.checked.add(name);
    w.made.push(name);
}

/** S11: the events a step opened, each checked once (the panel's collector); VANILLA holds its item. */
function jsOpen(w, names) {
    for (const name of names) {
        if (w.checked.has(name)) continue;
        jsCheck(w, name);
        if (!w.vanilla) continue;
        const inv = w.state.inventory; // counted when the world has starting items
        w.state = { ...w.state, inventory: inv instanceof Map ? new Map(inv).set(name, (inv.get(name) ?? 0) + 1) : new Set([...inv, name]) };
    }
}

/** S9: a host answered the crossing ARRIVE: the region is the one crossed into, and the step's location is checked. */
export function jsCross(w, targetRegion, loc = null) {
    w.room = targetRegion;
    jsOpen(w, w.asked?.opened ?? []);
    w.asked = null;
    if (loc && !w.checked.has(loc)) jsCheck(w, loc); // the crossing step's location (jsInput's `cross.loc`)
}

/** ARRIVE: the walker lands on `{room, x, y}`; the turn and (vanilla) inventory carry over. */
export function jsArrive(w, at) {
    const turn = w.state.turn;
    const inv = w.state.inventory;
    w.room = at.room;
    w.state = stateAt(worldOfRegion(w.rooms, w.carrier, at.room), at.x, at.y, jsHeld(w));
    w.state.turn = turn;
    w.state.inventory = inv;
}

/**
 * STAY: the refused step did not happen (a crossing S11, an exit S12): the state before it, with what is held now, and
 * without the checks it made. The region stays what it is: a crossing the step made and the host accepted stands.
 */
export function jsStay(w) {
    w.state = { ...w.before, inventory: w.state.inventory };
    for (const name of w.made) w.checked.delete(name);
    w.made = [];
    w.asked = null;
}
