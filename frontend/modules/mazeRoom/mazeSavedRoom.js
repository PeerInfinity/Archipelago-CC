/**
 * A ROOM OF A NEW WORLD, AS "SAVE TO LIBRARY" KEEPS IT (⚖ the maintainer 2026-12-22: "The saved room gets the same rugs and
 * pillars it has in the finished world"). Until its file is written such a room holds only a plan for its special tiles
 * (`mazeTileKindsGen.js`). It is saved as the file would hold it now, less the special tiles a placed copy can't keep: with
 * one of those the room couldn't be used in a generated world. What is left out is said in the panel's line.
 *
 * A room without a plan (loaded from a file, or edited) is saved as it stands, special tiles included.
 */
import { tileGridSerializer } from '../shared/procgen/adapterPrimitives.js';
import { isOnlyALook } from './mazePlacedRoom.js';
import { savedThingsSerializer } from './mazeThings.js';
import { NEEDS_PASS, ONE_WAY_PASS, liftTileKind } from './mazeTileKinds.js';
import { TILE_KIND_PLAN_FIELD, finishedRoom } from './mazeTileKindsGen.js';
import { seatThings } from './mazeWorldLoss.js';

/** The words for a pass, in the order the line names them. */
const LEFT_OUT_NAMES = Object.freeze({ [ONE_WAY_PASS]: 'one-way steps', [NEEDS_PASS]: 'tiles that need an item' });

/** `{room, leftOut}`: the world to serialize, and the passes of the special tiles taken out of it. */
function savedRoom(world, extractedRules) {
    const { room } = finishedRoom(seatThings)(world, extractedRules);
    const leftOut = new Set();
    if (room === world) return { room, leftOut };
    const planned = new Map(world[TILE_KIND_PLAN_FIELD].kinds.map((d) => [d.kind, d]));
    for (const [cell, id] of [...room.tileKinds]) {
        const kind = planned.get(id);
        if (isOnlyALook(kind)) continue;
        const [x, y] = cell.split(',').map(Number);
        liftTileKind(room, x, y);
        room.tileKinds.delete(cell);
        leftOut.add(kind.pass);
    }
    return { room, leftOut };
}

/** The serializer of the capture. Its things are kept as a room saved on its own keeps them. */
export const writeSavedMazeRoom = (world, extractedRules) => savedThingsSerializer(tileGridSerializer)(
    savedRoom(world, extractedRules).room, extractedRules);

/** Registry field `librarySaveLeavesOut`: what a save of this live region leaves out, in plain words; empty for nothing. */
export function mazeSaveLeavesOut(region) {
    const { leftOut } = savedRoom(region.playable_payload, region.extracted_rules ?? { region_id: region.region_id });
    return Object.keys(LEFT_OUT_NAMES).filter((pass) => leftOut.has(pass)).map((pass) => LEFT_OUT_NAMES[pass]);
}
