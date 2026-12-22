/**
 * HOW A LIBRARY ROOM IS READ WHEN IT IS PLACED IN A WORLD, AND WHAT IT WOULD LOSE THERE (⚖ the maintainer 2026-12-20: "Keep
 * rugs, pillars and characters: such rooms can be used, and keep their look and their characters.").
 *
 * A placed copy keeps the special tiles that are only a look on a plain floor or a plain wall, and the characters. A tile
 * that asks for an item or lets you in from some sides only, an object and a note are not kept, so a room with one is
 * refused for it.
 *
 * ⛔ The room's rules are asked first, with the check the maze lab's export uses (`exportVerdictsOf`). A room it refuses is
 * read as before, with none of these parts, and so is refused for them. Only a room that holds such a part is asked: the
 * check is stricter than placement for a few rooms that hold none, and those are used today.
 */
import { tileGridDeserializer } from '../shared/procgen/adapterPrimitives.js';
import { exportVerdictsOf } from './mazeAtlasDerivation.js';
import { placedRoomPayload } from './mazeLibraryEntry.js';
import { mazePlacementLoss } from './mazeLostParts.js';
import { isCharacter, thingsDeserializer } from './mazeThings.js';
import { BLOCKED_PASS, DEFAULT_TERRAIN_PASS, TILE_KINDS_FIELD, tileKindsDeserializer } from './mazeTileKinds.js';
import { readMazeWorld, writeMazeWorld } from './mazeWorldLoss.js';

const ONLY_A_LOOK = Object.freeze([DEFAULT_TERRAIN_PASS, BLOCKED_PASS]);
/** May a placed copy keep a special tile with this `pass`? A room with one it can't keep is refused. */
export const isOnlyALook = (kind) => ONLY_A_LOOK.includes(kind?.pass ?? DEFAULT_TERRAIN_PASS);

const readWithParts = tileKindsDeserializer(thingsDeserializer(tileGridDeserializer, isCharacter));

/** The deserializer of a placed copy. A room without special tiles and things is read exactly as the engine reads it. */
export function readPlacedRoom(payload, ...rest) {
    const kinds = payload?.[TILE_KINDS_FIELD];
    if (!Array.isArray(kinds) || kinds.every(isOnlyALook)) return readWithParts(payload, ...rest);
    // the tiles that are more than a look own a lock or one-way steps, which only the reader of all of them can check
    const { [TILE_KINDS_FIELD]: _refused, ...others } = payload;
    return readWithParts(others, ...rest);
}

const holds = (list) => Array.isArray(list) && list.length > 0;

/** May a placed copy of the room keep its special tiles and characters? */
function mayKeepParts(payload) {
    if (!holds(payload[TILE_KINDS_FIELD]) && !holds(payload.things)) return false;
    try {
        const placed = placedRoomPayload(payload);
        if (exportVerdictsOf(placed).refusals.length > 0) return false;
        readPlacedRoom(placed);
        return true;
    } catch {
        return false; // tiles that don't fit the room: refused for them, as before
    }
}

/** What a placed copy of the room would lose, or null (`mazePlacementLoss`). */
export const placedRoomLoss = (payload) => mazePlacementLoss(payload, {
    place: mayKeepParts(payload) ? readPlacedRoom : tileGridDeserializer,
    write: writeMazeWorld,
    read: readMazeWorld,
});
