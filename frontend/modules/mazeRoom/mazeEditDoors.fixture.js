/**
 * The two ways an Edit button opens a maze room in the lab, for tests: the Maze Room panel's (it names the lab's capture)
 * and the one the APWorld Editor and the pipeline share (it names none, and gets the same). The close is the lab page's own.
 */
import { createEditSession } from '../procgenCore/editCore.js';
import { mazeSetRoomEditAdapter } from './mazeEditAdapter.js';
import { LAB_CAPTURE_DEPS } from './mazeLabCapture.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';

export const EDIT_DOORS = Object.freeze({
    'the Maze Room panel': Object.freeze({ captureDeps: LAB_CAPTURE_DEPS }),
    'the APWorld Editor and the pipeline': Object.freeze({}),
});

/**
 * One visit: open `payload`, run `edit(session)`, CLOSE.
 * @returns {{given: object, closed: object, saved: object}} the room the lab got, the room its close wrote, the room saved
 */
export function visitRoom(regionId, payload, door, edit = null) {
    const ctx = { regionId, payload, ...EDIT_DOORS[door] };
    const { record } = mazeRegionRoundTrip.open(ctx, EDIT_DOORS[door]).session;
    const given = record.entries[0].payload;
    const set = createSetSession(createMazeSetAdapter(), { library: record, overlay: {} });
    const room = createEditSession(mazeSetRoomEditAdapter, deserializeMazeWorldWithKinds(set.record().library.entries[0].payload));
    edit?.(room);
    closeRoomSession(set, room, 0);
    const closed = set.record().library.entries[0].payload;
    return { given, closed, saved: mazeRegionRoundTrip.savePayload(set.record(), ctx).payload };
}

/** What an unedited visit lost of a room: the fields the lab got and its close left out, and those the save changed. */
export function lostUnedited(regionId, payload, door) {
    const { given, closed, saved } = visitRoom(regionId, payload, door);
    const moved = [...new Set([...Object.keys(payload), ...Object.keys(saved)])]
        .filter((k) => JSON.stringify(saved[k]) !== JSON.stringify(payload[k]));
    return [
        ...Object.keys(given).filter((k) => !(k in closed)).map((k) => `${k}: the lab got it and its close leaves it out`),
        ...moved.map((k) => `${k}: the save changed it`),
        ...(moved.length === 0 && JSON.stringify(saved) !== JSON.stringify(payload) ? ['the save changed the order of its fields'] : []),
    ];
}
