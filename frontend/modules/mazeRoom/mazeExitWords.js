/**
 * What an exit of a maze room is, in one word, and on which tile: for the names that the Loops panel shows (`loops/exitNames.js`; ⚖ the
 * maintainer 2026-12-30, 3b634186). For display only: no walk, rule or saved thing reads it.
 *
 * A room cut from a game's map keeps in its payload the exit's name there (`atlas_exit_id`), which says what it is, by that game's own
 * words. The live room leaves it out, so it is noted here when the room is read. A room without it (a generated one) has no word.
 */
import { seedlingExitWord } from '../flashPanel/seedlingExitKind.js';
import { mazeExitLayout, mazeRegionExtent } from './mazeRegionMapHooks.js';
import { getExitAt } from './mazeRoomEngine.js';
import { isShutIn, namedExit } from './mazeWalkGoals.js';

const atlasIds = new WeakMap(); // the live room → {level, ids: exit_id → atlas_exit_id}

/** `read`, a room's deserializer, that also notes what the room's exits are called in the map they come from. */
export const exitIdsDeserializer = (read) => (payload, ...more) => {
    const world = read(payload, ...more);
    const ids = new Map((payload?.exits ?? []).filter((e) => typeof e?.atlas_exit_id === 'string').map((e) => [e.exit_id, e.atlas_exit_id]));
    if (ids.size > 0) atlasIds.set(world, { level: payload.atlas_region, ids });
    return world;
};

/**
 * The word for `exit` of the live room `world`, or null. `into`: the room it leads to, for telling the level's edge from a door; where that is
 * a part of the same level, the way there is neither.
 */
export function mazeExitWord(world, exit, into = null) {
    const { ids, level } = atlasIds.get(world) ?? {}, id = ids?.get(exit.exit_id), word = id ? seedlingExitWord(id) : null;
    if (!id || word) return word;
    if (level && into && atlasIds.get(into)?.level === level) return null;
    const extent = (room) => mazeRegionExtent({ playable_payload: room });
    return (mazeExitLayout({ ...exit, atlas_exit_id: id }, extent(world), { targetExtent: extent(into) }).dir ? 'edge' : 'door');
}

/** The registry's `loopSupport.exitMark`: `{word, tile: {x, y}}` of the exit that `move` names, or null where nothing is known of it. */
export function mazeExitMark(world, move, roomOf = () => null) {
    const exit = namedExit(world, move), word = exit ? mazeExitWord(world, exit, roomOf(move.destinationRegion)) : null;
    return word ? { word, tile: { x: exit.x, y: exit.y } } : null;
}

/** Why the room's shape lets nobody ever walk to the exit that `move` names, or null. Part of `loopSupport.exitShut` (`mazePitLanding.js`). */
export function mazeExitShut(world, move) {
    const exit = namedExit(world, move);
    if (!exit || !isShutIn(world, exit)) return null;
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => getExitAt(world, exit.x + dx, exit.y + dy)).filter(Boolean);
    const others = around.every((e) => mazeExitWord(world, e) === 'pit') ? 'pits' : 'other exits';
    return `can't be reached: only ${around.length > 0 ? `${others} and ` : ''}walls around it`;
}
