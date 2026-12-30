/**
 * WHAT A FINISHED WORLD'S FILE WOULD LOSE OF A ROOM THAT IS ALREADY IN THE WORLD (pipeline-edit-lost-parts, ⚖ the
 * maintainer 2026-12-19). `mazeLostParts.js` compares; this file gives it the pair that writes and loads the file. The
 * registry entry takes the pair from here, and so does the maze lab's page, which can't import the registry entry.
 */
import { tileGridDeserializer, tileGridSerializer } from '../shared/procgen/adapterPrimitives.js';
import { captureSerialize, namesOnlyExtraction } from './mazeLabCapture.js';
import { exitIdsDeserializer } from './mazeExitWords.js';
import { mazePlacementLoss } from './mazeLostParts.js';
import { thingsDeserializer, thingsSerializer, thingsWithoutCell } from './mazeThings.js';
import { tileKindsDeserializer } from './mazeTileKinds.js';
import { tileKindsSerializer } from './mazeTileKindsGen.js';

/** The engine's serializer, then each thing given its tile. */
export const seatThings = thingsSerializer(tileGridSerializer);

/**
 * ⛓ CONTENT SETS S2 — the engine's serializer, then each thing given a free floor cell and written as `things`.
 * ⛓ CONTENT SETS GEN-1 — OUTERMOST: with a plan, the kinds placed under the law after the things are seated.
 */
export const writeMazeWorld = tileKindsSerializer(seatThings);
/** The engine's deserializer, then the region's `things` and placed tile kinds copied back, and what its exits are noted. */
export const readMazeWorld = exitIdsDeserializer(tileKindsDeserializer(thingsDeserializer(tileGridDeserializer)));

/** The room goes into the file as it is, so it is read the way the file's rooms are, not as a placed copy. */
const FILE = Object.freeze({ place: readMazeWorld, write: writeMazeWorld, read: readMazeWorld });

/**
 * Registry field `regionLoss`: a live region of the world. The lab's capture writes everything a room holds, so what the
 * file's writer leaves out shows.
 */
export function mazeRegionLoss(region) {
    const world = { ...region.playable_payload, exits: region.exits ?? region.playable_payload?.exits };
    if (!(world.exits instanceof Map)) throw new Error(`mazeRegionLoss: region "${region.region_id}" is no maze region of a live world (its exits are no Map)`);
    const full = captureSerialize(world, namesOnlyExtraction(world, { regionId: region.region_id }));
    return mazePlacementLoss(JSON.parse(JSON.stringify(full)), FILE);
}

/** For an edited room: the parts added or changed since `opened`. A part that is as it was then doesn't count. */
export const addedPartsLoss = (payload, opened) => mazePlacementLoss(payload, FILE,
    (field) => JSON.stringify(payload[field]) !== JSON.stringify(opened[field]));

/**
 * What an edited room would lose in the world `opened` came from; null for nothing (⚖ the maintainer 2026-12-22, 639edeb2,
 * question 2 = A). `{noTileFor: name}`: an object or note that a wall or a special tile took the last free tile from.
 * It is asked first and for every world, because no world's file has a place for it. Otherwise the parts, for a world
 * the pipeline writes. A view-only room (`viewOnly`) loses nothing: its save is the original, and nobody can free a tile in it.
 * @param {{destination: string, payload: object}} opened  `labProtocol.LAB_DESTINATIONS`, and the room as the host sent it
 */
export function closedRoomLoss(payload, opened, { viewOnly = false } = {}) {
    const waiting = viewOnly ? undefined : thingsWithoutCell(payload)[0];
    if (waiting) return { noTileFor: waiting.name ?? 'something' };
    return opened.destination === 'pipeline' ? addedPartsLoss(payload, opened.payload) : null;
}
